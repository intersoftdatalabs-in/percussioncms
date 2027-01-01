/*
 * Copyright 1999-2026 Percussion Software, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.apibridge;

import com.percussion.design.objectstore.PSExtensionParamDef;
import com.percussion.error.PSNonUniqueException;
import com.percussion.error.PSNotFoundException;
import com.percussion.extension.IPSExtensionDef;
import com.percussion.extension.IPSExtensionHandler;
import com.percussion.extension.PSExtensionDef;
import com.percussion.extension.PSExtensionException;
import com.percussion.extension.PSExtensionMethod;
import com.percussion.extension.PSExtensionMethodParam;
import com.percussion.extension.PSExtensionRef;
import com.percussion.extensions.IPSExtensionService;
import com.percussion.rest.extensions.Extension;
import com.percussion.rest.extensions.ExtensionFilterOptions;
import com.percussion.rest.extensions.ExtensionMethod;
import com.percussion.rest.extensions.ExtensionParameter;
import com.percussion.rest.extensions.IExtensionAdaptor;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.net.MalformedURLException;
import java.net.URI;
import java.net.URL;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Adaptor for Extension catalog and Admin user-extension write (SY-01) over {@link
 * IPSExtensionService}. System ({@code global/percussion/...}) and handler-owned extensions are
 * never mutated. New registrations are forced under context {@code user/}.
 */
@PSSiteManageBean
public class ExtensionAdaptor implements IExtensionAdaptor {

  private static final Logger log = LogManager.getLogger(ExtensionAdaptor.class);

  static final String ADMIN_REQUIRED =
      "Admin role required to register, update, or delete user extensions";

  static final String IMMUTABLE_EXTENSION =
      "System or handler-owned extensions cannot be updated or deleted";

  /** Canonical context for Admin-registered user extensions (Workbench convention). */
  static final String USER_CONTEXT = "user/";

  static final String DEFAULT_HANDLER = "Java";

  /** Default method return type when the wire omits {@code returnType}. */
  static final String DEFAULT_METHOD_RETURN_TYPE = "java.lang.Object";

  /** Max registration category length accepted from Admin REST create. */
  static final int MAX_CATEGORY_LENGTH = 100;

  /** Registration category token: letters, digits, underscore, or hyphen (blank = uncategorized). */
  private static final Pattern CATEGORY_PATTERN = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$");

  private final IPSExtensionService extensionService;
  private final BooleanSupplier adminChecker;

  /** Injected by Spring in production; unused when {@link #adminChecker} is overridden in tests. */
  @Autowired(required = false)
  private IPSUserService userService;

  @Autowired
  public ExtensionAdaptor(IPSExtensionService extensionService) {
    this(extensionService, null);
  }

  /** Package-visible for unit tests. */
  ExtensionAdaptor(IPSExtensionService extensionService, BooleanSupplier adminChecker) {
    this.extensionService = extensionService;
    this.adminChecker = adminChecker != null ? adminChecker : this::isCurrentUserAdmin;
  }

  private Extension copyExtensionRef(PSExtensionRef ref) {
    var ret = new Extension();
    ret.setCategory(ref.getCategory());
    ret.setContext(ref.getContext());
    ret.setExtensionName(ref.getExtensionName());
    ret.setHandlerName(ref.getHandlerName());
    ret.setFqn(ref.getFQN());

    try {
      var def = extensionService.getExtensionDef(ref);

      ret.setDeprecated(def.isDeprecated());
      // #9806: read-only and server-derived (PSExtensionDef exact-matches
      // IPSJexlExpression in the interfaces); register/update never read the
      // wire flag, so supportedInterfaces is the only write path.
      ret.setJexlExtension(def.isJexlExtension());
      ret.setVersion(def.getVersion());
      ret.setRestoreRequestParamsOnError(def.isRestoreRequestParamsOnError());

      // Copy interfaces
      var interfaces = new ArrayList<String>();
      def.getInterfaces().forEachRemaining(interfaces::add);
      ret.setSupportedInterfaces(interfaces);

      // Init params
      var initParams = new HashMap<String, String>();
      def.getInitParameterNames()
          .forEachRemaining(name -> initParams.put(name, def.getInitParameter(name)));
      ret.setInitParameters(initParams);

      ret.setMethods(copyMethodList(def));

      // Required applications
      var apps = new ArrayList<String>();
      def.getRequiredApplications().forEachRemaining(app -> apps.add(app.toString()));
      ret.setRequiredApplications(apps);

      // Resource locations
      var resources = new ArrayList<String>();
      def.getResourceLocations().forEachRemaining(res -> resources.add(res.toString()));
      ret.setResourceLocations(resources);

      // Supplied resources
      var supplied = new ArrayList<String>();
      Iterator<URL> suppliedIt = def.getSuppliedResources();
      if (suppliedIt != null) {
        suppliedIt.forEachRemaining(res -> supplied.add(res.toString()));
      }
      ret.setSuppliedResources(supplied);

      // Runtime parameters
      var runParams = new ArrayList<ExtensionParameter>();
      def.getRuntimeParameterNames()
          .forEachRemaining(
              name -> {
                var runP = new ExtensionParameter();
                var defParam = def.getRuntimeParameter(name);
                runP.setName(defParam.getName());
                runP.setDescription(defParam.getDescription());
                runP.setDataType(defParam.getDataType());
                runParams.add(runP);
              });
      ret.setRuntimeParameters(runParams);

    } catch (PSExtensionException | PSNotFoundException e) {
      log.error("Error copying extension ref {}", ref, e);
    }
    return ret;
  }

  /** Gets all extensions based on the specified ExtensionFilterOptions. */
  @Override
  public List<Extension> getExtensions(URI baseURI, ExtensionFilterOptions filter) {
    var response = new ArrayList<Extension>();
    try {
      var it =
          extensionService.getExtensionNames(
              filter.getHandlerNamePattern(),
              filter.getContext(),
              filter.getInterfacePattern(),
              filter.getExtensionNamePattern());
      while (it.hasNext()) {
        var ref = it.next();
        response.add(copyExtensionRef(ref));
      }
    } catch (PSExtensionException e) {
      log.error("Error getting getExtensionNames", e);
    }
    return response;
  }

  @Override
  public List<Extension> listExtensions(URI baseURI) {
    return getExtensions(baseURI, new ExtensionFilterOptions());
  }

  @Override
  public Extension findExtensionByKey(URI baseURI, String idOrName) {
    if (!isSafeExtensionKey(idOrName)) {
      return null;
    }
    String key = idOrName.trim();
    Extension direct = resolveExistingForWrite(baseURI, key);
    if (direct != null) {
      return direct;
    }
    return null;
  }

  /**
   * Prefer {@link IPSExtensionService#getExtensionDef} (O(1)) over catalog enumeration. Tries FQN
   * first, then {@code Java/user/&lt;name&gt;} for Admin/SPA short names, then scans the catalog.
   */
  private Extension resolveExistingForWrite(URI baseURI, String idOrName) {
    String key = idOrName.trim();
    Extension direct = tryLoadByExtensionRef(key);
    if (direct != null) {
      return direct;
    }
    if (key.indexOf('/') < 0) {
      // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #8261, precedent #6325/#5898/#5910/#5927)
      // — "/" joins the CMS extension FQN (PSExtensionRef handler/context/name), not an OS filesystem path.
      Extension userGuess = tryLoadByExtensionRef(DEFAULT_HANDLER + "/" + USER_CONTEXT + key);
      if (userGuess != null) {
        return userGuess;
      }
    }
    List<Extension> all = listExtensions(baseURI);
    if (all == null) {
      return null;
    }
    for (Extension e : all) {
      if (e == null) {
        continue;
      }
      if (key.equalsIgnoreCase(e.getFqn()) || key.equalsIgnoreCase(e.getExtensionName())) {
        return e;
      }
    }
    return null;
  }

  private Extension tryLoadByExtensionRef(String fqnOrFull) {
    if (StringUtils.isBlank(fqnOrFull) || fqnOrFull.indexOf('/') < 0) {
      return null;
    }
    final PSExtensionRef ref;
    try {
      ref = new PSExtensionRef(fqnOrFull);
    } catch (IllegalArgumentException e) {
      return null;
    }
    final PSExtensionRef resolved;
    try {
      // Probe existence — copyExtensionRef swallows not-found and would return a skeleton.
      // Use the loaded definition's ref so attributes absent from the FQN (category, #9588)
      // survive a detail lookup by FQN.
      IPSExtensionDef def = extensionService.getExtensionDef(ref);
      resolved = def != null && def.getRef() != null ? def.getRef() : ref;
    } catch (PSNotFoundException e) {
      return null;
    } catch (PSExtensionException e) {
      log.debug("Direct extension def lookup failed for {}: {}", fqnOrFull, e.getMessage());
      return null;
    }
    return copyExtensionRef(resolved);
  }

  @Override
  public Extension registerExtension(URI baseURI, Extension body) {
    requireAdmin();
    if (body == null) {
      throw new IllegalArgumentException("body is required");
    }
    String extensionName = requireValidExtensionName(body.getExtensionName());
    String handlerName = resolveHandlerName(body.getHandlerName());
    String category = resolveRegistrationCategory(body.getCategory());
    List<String> interfaces = requireInterfaces(body.getSupportedInterfaces());
    rejectImmutableRegistrationContext(body.getContext());

    PSExtensionRef ref = new PSExtensionRef(category, handlerName, USER_CONTEXT, extensionName);
    assertRefAvailable(ref);
    requireHandlerInitParams(handlerName, body.getInitParameters());

    PSExtensionDef def =
        buildDef(
            ref,
            interfaces,
            body.getInitParameters(),
            body.getRuntimeParameters(),
            body.getResourceLocations(),
            body.getSuppliedResources(),
            body.getRequiredApplications(),
            requireMethods(body.getMethods()),
            body.isDeprecated(),
            body.isRestoreRequestParamsOnError(),
            body.getVersion());

    try {
      extensionService.installExtension(def, Collections.emptyIterator());
    } catch (PSNonUniqueException e) {
      throw new WebApplicationException("Extension already exists: " + ref.getFQN(), 409);
    } catch (PSNotFoundException e) {
      throw new IllegalArgumentException("Extension handler not found: " + handlerName, e);
    } catch (PSExtensionException e) {
      throw new IllegalStateException("Failed to register extension: " + e.getMessage(), e);
    }

    Extension created = findExtensionByKey(baseURI, ref.getFQN());
    if (created == null) {
      created = copyExtensionRef(ref);
    }
    return created;
  }

  @Override
  public Extension updateExtension(URI baseURI, String idOrName, Extension body) {
    requireAdmin();
    if (body == null) {
      throw new IllegalArgumentException("body is required");
    }
    if (!isSafeExtensionKey(idOrName)) {
      return null;
    }
    Extension existing = resolveExistingForWrite(baseURI, idOrName);
    if (existing == null) {
      return null;
    }
    rejectImmutableMutation(existing);

    PSExtensionRef ref = refFromExtension(existing);
    IPSExtensionDef current;
    try {
      current = extensionService.getExtensionDef(ref);
    } catch (PSNotFoundException e) {
      return null;
    } catch (PSExtensionException e) {
      throw new IllegalStateException("Failed to load extension: " + e.getMessage(), e);
    }

    List<String> interfaces;
    if (body.getSupportedInterfaces() == null) {
      interfaces = collectInterfaces(current);
    } else if (body.getSupportedInterfaces().isEmpty()) {
      throw new IllegalArgumentException(
          "supportedInterfaces must not be empty on update (omit the field to keep current)");
    } else {
      interfaces = requireInterfaces(body.getSupportedInterfaces());
    }
    Map<String, String> initParams =
        mergeInitParams(current, body.getInitParameters());
    requireHandlerInitParams(ref.getHandlerName(), initParams);
    List<ExtensionParameter> runtimeParams =
        body.getRuntimeParameters() != null
            ? body.getRuntimeParameters()
            : copyRuntimeParams(current);
    List<String> resourceLocations =
        body.getResourceLocations() != null
            ? body.getResourceLocations()
            : copyUrlList(current.getResourceLocations());
    List<String> suppliedResources =
        body.getSuppliedResources() != null
            ? body.getSuppliedResources()
            : copyUrlList(current.getSuppliedResources());
    List<String> requiredApps =
        body.getRequiredApplications() != null
            ? body.getRequiredApplications()
            : copyRequiredApps(current);
    Map<String, ExtensionMethod> methods =
        body.getMethods() != null ? requireMethods(body.getMethods()) : copyMethods(current);

    // Wire booleans/version are primitives — clients should round-trip GET then PUT.
    // version<=0 means "omit / keep current" (Jackson cannot distinguish omitted from 0).
    // restoreRequestParamsOnError carries a *Specified marker (#9408) so a partial PUT that
    // omits the flag preserves the stored value instead of resetting it to false.
    boolean deprecated = body.isDeprecated();
    boolean restoreOnError =
        body.isRestoreRequestParamsOnErrorSpecified()
            ? body.isRestoreRequestParamsOnError()
            : current.isRestoreRequestParamsOnError();
    long version = body.getVersion() > 0 ? body.getVersion() : current.getVersion();

    PSExtensionDef def =
        buildDef(
            ref,
            interfaces,
            initParams,
            runtimeParams,
            resourceLocations,
            suppliedResources,
            requiredApps,
            methods,
            deprecated,
            restoreOnError,
            version);

    try {
      extensionService.updateExtension(def, Collections.emptyIterator());
    } catch (PSNotFoundException e) {
      return null;
    } catch (PSExtensionException e) {
      throw new IllegalStateException("Failed to update extension: " + e.getMessage(), e);
    }

    Extension updated = findExtensionByKey(baseURI, ref.getFQN());
    if (updated == null) {
      updated = copyExtensionRef(ref);
    }
    return updated;
  }

  @Override
  public boolean deleteExtension(URI baseURI, String idOrName) {
    requireAdmin();
    if (!isSafeExtensionKey(idOrName)) {
      return false;
    }
    Extension existing = findExtensionByKey(baseURI, idOrName);
    if (existing == null) {
      return false;
    }
    rejectImmutableMutation(existing);
    PSExtensionRef ref = refFromExtension(existing);
    try {
      extensionService.removeExtension(ref);
      return true;
    } catch (PSNotFoundException e) {
      return false;
    } catch (PSExtensionException e) {
      throw new IllegalStateException("Failed to delete extension: " + e.getMessage(), e);
    }
  }

  private PSExtensionDef buildDef(
      PSExtensionRef ref,
      List<String> interfaces,
      Map<String, String> initParameters,
      List<ExtensionParameter> runtimeParameters,
      List<String> resourceLocations,
      List<String> suppliedResources,
      List<String> requiredApplications,
      Map<String, ExtensionMethod> methods,
      boolean deprecated,
      boolean restoreRequestParamsOnError,
      long version) {
    Properties initProps = new Properties();
    if (initParameters != null) {
      for (Map.Entry<String, String> e : initParameters.entrySet()) {
        if (e.getKey() != null && e.getValue() != null) {
          initProps.setProperty(e.getKey(), e.getValue());
        }
      }
    }
    if (version > 0) {
      initProps.setProperty(IPSExtensionDef.INIT_PARAM_VERSION, Long.toString(version));
    }

    List<PSExtensionParamDef> runtime = new ArrayList<>();
    if (runtimeParameters != null) {
      for (ExtensionParameter p : runtimeParameters) {
        if (p == null || StringUtils.isBlank(p.getName())) {
          continue;
        }
        PSExtensionParamDef pd =
            new PSExtensionParamDef(
                p.getName().trim(),
                StringUtils.defaultIfBlank(p.getDataType(), "java.lang.String"));
        if (p.getDescription() != null) {
          pd.setDescription(p.getDescription());
        }
        runtime.add(pd);
      }
    }

    List<URL> resourceUrls = toUrls(resourceLocations, "resourceLocations");
    List<URL> suppliedUrls = toUrls(suppliedResources, "suppliedResources");

    PSExtensionDef def =
        new PSExtensionDef(
            ref,
            interfaces.iterator(),
            resourceUrls.iterator(),
            initProps,
            runtime.iterator(),
            null,
            deprecated,
            restoreRequestParamsOnError);
    if (suppliedResources != null) {
      // Explicit REST value (including an explicit clear) is pinned so the extension handler
      // does not re-derive suppliedResources from resourceLocations on install/update (#9408).
      def.setSuppliedResourcesExplicit(suppliedUrls.iterator());
    }

    if (requiredApplications != null && !requiredApplications.isEmpty()) {
      List<PSExtensionRef> apps = new ArrayList<>();
      for (String app : requiredApplications) {
        if (StringUtils.isBlank(app)) {
          continue;
        }
        try {
          apps.add(new PSExtensionRef(app.trim()));
        } catch (IllegalArgumentException e) {
          throw new IllegalArgumentException("invalid requiredApplications entry: " + app, e);
        }
      }
      def.setRequiredApplications(apps.iterator());
    }
    applyMethods(def, methods);
    return def;
  }

  private void assertRefAvailable(PSExtensionRef ref) {
    try {
      if (extensionService.exists(ref)) {
        throw new WebApplicationException("Extension already exists: " + ref.getFQN(), 409);
      }
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSExtensionException e) {
      throw new IllegalStateException("Failed to check extension existence: " + e.getMessage(), e);
    }
  }

  private static void rejectImmutableRegistrationContext(String context) {
    if (StringUtils.isBlank(context)) {
      return;
    }
    String normalized = PSExtensionRef.canonicalizeContext(context.trim());
    if (isImmutableContext(normalized)) {
      throw new WebApplicationException(
          "Cannot register extensions under system or handler context", 409);
    }
    // Non-user contexts are rejected for Admin REST create; force user/.
    if (!USER_CONTEXT.equalsIgnoreCase(normalized)
        && !"user".equalsIgnoreCase(context.trim())) {
      throw new IllegalArgumentException(
          "context must be user/ for Admin registration (got " + context + ")");
    }
  }

  private void rejectImmutableMutation(Extension existing) {
    if (isImmutableExtension(existing)) {
      throw new WebApplicationException(IMMUTABLE_EXTENSION, 409);
    }
  }

  static boolean isImmutableExtension(Extension e) {
    if (e == null) {
      return false;
    }
    String handler = StringUtils.trimToEmpty(e.getHandlerName());
    // Fail closed: blank handler on a catalog row — treat as immutable (SPA mirrors this).
    if (handler.isEmpty()) {
      return true;
    }
    if (IPSExtensionHandler.HANDLER_HANDLER.equalsIgnoreCase(handler)) {
      return true;
    }
    // Also covers handlers/... and global/percussion/... via context prefix.
    return isImmutableContext(e.getContext());
  }

  static boolean isImmutableContext(String context) {
    if (context == null || context.isBlank()) {
      return false;
    }
    String c = context.trim().toLowerCase(Locale.ROOT);
    if (!c.endsWith("/")) {
      c = c + "/";
    }
    if (c.startsWith("handlers/")) {
      return true;
    }
    return c.startsWith("global/percussion/");
  }

  /**
   * Normalize and validate the optional registration category (SY-01). Blank registers
   * uncategorized ({@code ""}) for backward compatibility. Non-blank must be a single token up to
   * {@link #MAX_CATEGORY_LENGTH} characters; whitespace, control characters, and path separators
   * are 400.
   */
  static String resolveRegistrationCategory(String raw) {
    if (StringUtils.isBlank(raw)) {
      return "";
    }
    String category = raw.trim();
    if (category.length() > MAX_CATEGORY_LENGTH
        || !CATEGORY_PATTERN.matcher(category).matches()) {
      throw new IllegalArgumentException(
          "invalid category: use letters, digits, '_' or '-' (max "
              + MAX_CATEGORY_LENGTH
              + " characters)");
    }
    return category;
  }

  static String requireValidExtensionName(String raw) {
    if (StringUtils.isBlank(raw)) {
      throw new IllegalArgumentException("extensionName is required");
    }
    String name = raw.trim();
    if (!PSExtensionRef.isValidExtensionName(name)) {
      throw new IllegalArgumentException("invalid extensionName");
    }
    return name;
  }

  static String resolveHandlerName(String raw) {
    if (StringUtils.isBlank(raw)) {
      return DEFAULT_HANDLER;
    }
    String handler = raw.trim();
    if (!PSExtensionRef.isValidExtensionName(handler)) {
      throw new IllegalArgumentException("invalid handlerName");
    }
    if (IPSExtensionHandler.HANDLER_HANDLER.equalsIgnoreCase(handler)) {
      throw new WebApplicationException("Cannot register handler-owned extensions", 409);
    }
    return handler;
  }

  static List<String> requireInterfaces(List<String> interfaces) {
    if (interfaces == null || interfaces.isEmpty()) {
      throw new IllegalArgumentException("supportedInterfaces is required");
    }
    List<String> out = new ArrayList<>();
    for (String iface : interfaces) {
      if (StringUtils.isBlank(iface)) {
        continue;
      }
      out.add(iface.trim());
    }
    if (out.isEmpty()) {
      throw new IllegalArgumentException("supportedInterfaces is required");
    }
    return out;
  }

  static void requireJavaClassName(Map<String, String> initParams) {
    if (initParams == null
        || StringUtils.isBlank(initParams.get(IPSExtensionDef.INIT_PARAM_CLASSNAME))) {
      throw new IllegalArgumentException(
          "initParameters.className is required for Java extensions");
    }
  }

  static void requireJavaScriptBody(Map<String, String> initParams) {
    if (initParams == null
        || StringUtils.isBlank(initParams.get(IPSExtensionDef.INIT_PARAM_SCRIPT_BODY))) {
      throw new IllegalArgumentException(
          "initParameters.scriptBody is required for JavaScript extensions");
    }
  }

  /**
   * Handler-aware init-param validation for Admin REST write (SY-01, issue #8181). {@code Java}
   * extensions require {@code className}; {@code JavaScript} extensions require {@code scriptBody}
   * (the executable body, Workbench {@code Extensions.xml} convention) and do not require {@code
   * className}. Other (custom) handlers keep the historical behavior of no init-param requirement.
   */
  static void requireHandlerInitParams(String handlerName, Map<String, String> initParams) {
    if ("Java".equalsIgnoreCase(handlerName)) {
      requireJavaClassName(initParams);
    } else if ("JavaScript".equalsIgnoreCase(handlerName)) {
      requireJavaScriptBody(initParams);
    }
  }

  private static PSExtensionRef refFromExtension(Extension e) {
    String category = StringUtils.defaultString(e.getCategory());
    String handler = e.getHandlerName();
    String context = e.getContext();
    String name = e.getExtensionName();
    if (StringUtils.isAnyBlank(handler, context, name)) {
      if (StringUtils.isNotBlank(e.getFqn())) {
        return new PSExtensionRef(e.getFqn());
      }
      throw new IllegalArgumentException("extension identity incomplete");
    }
    return new PSExtensionRef(category, handler, context, name);
  }

  private static List<String> collectInterfaces(IPSExtensionDef def) {
    List<String> out = new ArrayList<>();
    def.getInterfaces().forEachRemaining(out::add);
    return out;
  }

  /**
   * Merge body init params onto the current def. A {@code null} value for a key removes that key
   * (explicit delete). SPA round-trips the full map from GET so unrelated keys are preserved.
   */
  private static Map<String, String> mergeInitParams(
      IPSExtensionDef current, Map<String, String> bodyParams) {
    Map<String, String> currentMap = new HashMap<>();
    current
        .getInitParameterNames()
        .forEachRemaining(name -> currentMap.put(name, current.getInitParameter(name)));
    if (bodyParams == null) {
      return currentMap;
    }
    // Body present: replace the map (Workbench dialog can drop keys). Null values
    // still delete. Keys omitted from the body are dropped except version, which
    // is also owned by the dedicated version field.
    Map<String, String> merged = new HashMap<>();
    for (Map.Entry<String, String> e : bodyParams.entrySet()) {
      if (e.getKey() == null) {
        continue;
      }
      if (e.getValue() != null) {
        merged.put(e.getKey(), e.getValue());
      }
    }
    if (!merged.containsKey(IPSExtensionDef.INIT_PARAM_VERSION)
        && currentMap.containsKey(IPSExtensionDef.INIT_PARAM_VERSION)) {
      merged.put(
          IPSExtensionDef.INIT_PARAM_VERSION, currentMap.get(IPSExtensionDef.INIT_PARAM_VERSION));
    }
    return merged;
  }

  private static List<ExtensionParameter> copyRuntimeParams(IPSExtensionDef def) {
    List<ExtensionParameter> out = new ArrayList<>();
    def.getRuntimeParameterNames()
        .forEachRemaining(
            name -> {
              var p = def.getRuntimeParameter(name);
              ExtensionParameter ep = new ExtensionParameter();
              ep.setName(p.getName());
              ep.setDescription(p.getDescription());
              ep.setDataType(p.getDataType());
              out.add(ep);
            });
    return out;
  }

  private static List<String> copyUrlList(Iterator<URL> it) {
    List<String> out = new ArrayList<>();
    if (it == null) {
      return out;
    }
    it.forEachRemaining(u -> out.add(u.toString()));
    return out;
  }

  private static List<String> copyRequiredApps(IPSExtensionDef def) {
    List<String> out = new ArrayList<>();
    def.getRequiredApplications().forEachRemaining(app -> out.add(app.toString()));
    return out;
  }

  static Map<String, ExtensionMethod> copyMethods(IPSExtensionDef def) {
    Map<String, ExtensionMethod> methods = new LinkedHashMap<>();
    if (def == null) {
      return methods;
    }
    def.getMethods()
        .forEachRemaining(
            defMethod -> {
              if (defMethod == null || StringUtils.isBlank(defMethod.getName())) {
                return;
              }
              methods.put(defMethod.getName(), toWireMethod(defMethod));
            });
    return methods;
  }

  static List<ExtensionMethod> copyMethodList(IPSExtensionDef def) {
    return new ArrayList<>(copyMethods(def).values());
  }

  static ExtensionMethod toWireMethod(PSExtensionMethod defMethod) {
    var meth = new ExtensionMethod();
    meth.setName(defMethod.getName());
    meth.setDescription(defMethod.getDescription());
    meth.setReturnType(
        StringUtils.defaultIfBlank(defMethod.getReturnType(), DEFAULT_METHOD_RETURN_TYPE));
    var methParams = new ArrayList<ExtensionParameter>();
    defMethod
        .getParameters()
        .forEachRemaining(
            emp -> {
              var ep = new ExtensionParameter();
              ep.setDataType(emp.getType());
              ep.setDescription(emp.getDescription());
              ep.setName(emp.getName());
              methParams.add(ep);
            });
    meth.setParameters(methParams);
    return meth;
  }

  /**
   * Normalize a write payload method list. {@code null} means omit (caller keeps current). Empty
   * list is a valid clear. Blank names and duplicate names (case-insensitive) are 400.
   */
  static Map<String, ExtensionMethod> requireMethods(List<ExtensionMethod> raw) {
    if (raw == null) {
      return null;
    }
    Map<String, ExtensionMethod> out = new LinkedHashMap<>();
    Set<String> seen = new HashSet<>();
    for (ExtensionMethod src : raw) {
      String name = src != null ? src.getName() : null;
      if (StringUtils.isBlank(name)) {
        // Allow [{name:""}] as a JAXB-friendly clear (empty [] is dropped on the wire).
        continue;
      }
      name = name.trim();
      if (!seen.add(name.toLowerCase(Locale.ROOT))) {
        throw new IllegalArgumentException("duplicate method name: " + name);
      }
      ExtensionMethod dest = new ExtensionMethod();
      dest.setName(name);
      dest.setDescription(src.getDescription());
      dest.setReturnType(
          StringUtils.defaultIfBlank(src.getReturnType(), DEFAULT_METHOD_RETURN_TYPE));
      dest.setParameters(sanitizeMethodParams(src.getParameters()));
      out.put(name, dest);
    }
    return out;
  }

  static List<ExtensionParameter> sanitizeMethodParams(List<ExtensionParameter> raw) {
    if (raw == null || raw.isEmpty()) {
      return List.of();
    }
    List<ExtensionParameter> out = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    for (ExtensionParameter p : raw) {
      if (p == null || StringUtils.isBlank(p.getName())) {
        continue;
      }
      String pname = p.getName().trim();
      if (!seen.add(pname.toLowerCase(Locale.ROOT))) {
        throw new IllegalArgumentException("duplicate method parameter name: " + pname);
      }
      ExtensionParameter ep = new ExtensionParameter();
      ep.setName(pname);
      ep.setDescription(p.getDescription());
      ep.setDataType(StringUtils.defaultIfBlank(p.getDataType(), "java.lang.String"));
      out.add(ep);
    }
    return out;
  }

  static void applyMethods(PSExtensionDef def, Map<String, ExtensionMethod> methods) {
    if (def == null || methods == null || methods.isEmpty()) {
      return;
    }
    for (ExtensionMethod meth : methods.values()) {
      if (meth == null || StringUtils.isBlank(meth.getName())) {
        continue;
      }
      String returnType =
          StringUtils.defaultIfBlank(meth.getReturnType(), DEFAULT_METHOD_RETURN_TYPE);
      PSExtensionMethod ps =
          new PSExtensionMethod(meth.getName().trim(), returnType, meth.getDescription());
      if (meth.getParameters() != null) {
        for (ExtensionParameter p : meth.getParameters()) {
          if (p == null || StringUtils.isBlank(p.getName())) {
            continue;
          }
          ps.addParameter(
              new PSExtensionMethodParam(
                  p.getName().trim(),
                  StringUtils.defaultIfBlank(p.getDataType(), "java.lang.String"),
                  p.getDescription()));
        }
      }
      def.addExtensionMethod(ps);
    }
  }

  private static String firstNonBlank(String a, String b) {
    if (StringUtils.isNotBlank(a)) {
      return a;
    }
    return b;
  }

  private static List<URL> toUrls(List<String> locations, String field) {
    List<URL> out = new ArrayList<>();
    if (locations == null) {
      return out;
    }
    for (String loc : locations) {
      if (StringUtils.isBlank(loc)) {
        continue;
      }
      try {
        out.add(URI.create(loc.trim()).toURL());
      } catch (IllegalArgumentException | MalformedURLException e) {
        throw new IllegalArgumentException("invalid " + field + " URL: " + loc, e);
      }
    }
    return out;
  }

  private void requireAdmin() {
    boolean allowed;
    try {
      allowed = adminChecker.getAsBoolean();
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      // Do not mask unexpected failures (NPE / wiring bugs) as 403.
      log.error("Admin check failed unexpectedly", e);
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
    if (!allowed) {
      throw new WebApplicationException(ADMIN_REQUIRED, Response.Status.FORBIDDEN);
    }
  }

  boolean isCurrentUserAdmin() {
    if (userService == null) {
      return false;
    }
    try {
      PSCurrentUser current = userService.getCurrentUser();
      if (current == null || StringUtils.isBlank(current.getName())) {
        return false;
      }
      return userService.isAdminUser(current.getName());
    } catch (PSDataServiceException e) {
      log.debug("Unable to resolve current user for Admin check: {}", e.getMessage());
      return false;
    }
  }

  /** Allow FQN-style keys (may contain '/'). Reject traversal and backslash/null. */
  static boolean isSafeExtensionKey(String key) {
    if (key == null || key.isBlank()) {
      return false;
    }
    if (key.contains("..")) {
      return false;
    }
    return key.indexOf('\\') < 0 && key.indexOf('\0') < 0;
  }
}
