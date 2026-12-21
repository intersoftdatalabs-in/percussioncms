/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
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

package com.percussion.services.pipeline;

import com.percussion.data.PSConversionException;
import com.percussion.error.PSNotFoundException;
import com.percussion.extension.IPSExtension;
import com.percussion.extension.IPSExtensionDef;
import com.percussion.extension.IPSExtensionManager;
import com.percussion.extension.IPSUdfProcessor;
import com.percussion.extension.PSExtensionException;
import com.percussion.extension.PSExtensionRef;
import com.percussion.server.IPSRequestContext;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import java.lang.reflect.Array;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.Enumeration;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Registry of custom mapper UDFs for {@link PSPipelineMappingEvaluator} (FN-02, parent #1690).
 *
 * <p>Two registration paths are supported:
 *
 * <ul>
 *   <li><b>In-code / integration registration</b> — {@link #register(UdfDescriptor, UdfFunction)}
 *       adds a named function with a fail-closed descriptor (logical name, description, arity).
 *   <li><b>Extension-backed registration</b> — {@link #discover(IPSExtensionManager)} lists
 *       installed {@link IPSUdfProcessor} extensions and registers each one under its extension
 *       name (for example {@code dateAdjust}). Invocation prepares the extension through the
 *       manager and calls {@code processUdf(Object[], IPSRequestContext)} with the mapping value
 *       as parameter 0 followed by the resolved function arguments. A lightweight request-context
 *       proxy exposes the execute request's params, headers, cookies, and user context.
 * </ul>
 *
 * <p>The registry is process-wide (classic Java exits have the same deployment model). Extension
 * entries are reconciled on every discovery pass; explicitly registered entries are left intact.
 * Built-in transform names from {@link PSPipelineMappingEvaluator#SUPPORTED_TRANSFORMS} can never
 * be shadowed by a registered UDF.
 */
public final class PSPipelineUdfRegistry {

  /** Invocation callback for a registered UDF. */
  public interface UdfFunction {
    /**
     * @param value backend value being mapped (may be {@code null})
     * @param args resolved argument values in authored order (never {@code null})
     * @param context source-row alias context for the current mapping (never {@code null})
     * @param request execute request carrying trusted context maps (never {@code null})
     * @return transformed value
     */
    Object apply(
        Object value,
        List<Object> args,
        Map<String, Object> context,
        PipelineExecuteRequest request);
  }

  /** Catalog entry for one registered UDF (FN-02). */
  public record UdfDescriptor(
      String name,
      String extensionName,
      String description,
      int minArgs,
      int maxArgs,
      boolean extensionBacked) {}

  private record Registered(UdfDescriptor descriptor, UdfFunction function) {}

  private static final Map<String, Registered> REGISTRY = new ConcurrentHashMap<>();

  /** Throttle window for lazy server-extension discovery on unknown transform validation. */
  private static final long AUTO_DISCOVERY_WINDOW_MS = 30_000L;

  private static volatile long lastAutoDiscoveryMs = Long.MIN_VALUE;

  private PSPipelineUdfRegistry() {}

  /**
   * Lazily discover installed UDF extensions from the running server's extension manager (if
   * one is initialized). Throttled to one scan per 30 seconds; a headless test JVM with no
   * extension manager is a silent no-op. Called when transform validation meets a name that is
   * not yet registered, so a deployed {@code IPSUdfProcessor} extension can be referenced by
   * name before the catalog endpoint has been hit.
   */
  public static void ensureServerExtensionDiscovery() {
    long now = System.currentTimeMillis();
    if (lastAutoDiscoveryMs != Long.MIN_VALUE && now - lastAutoDiscoveryMs < AUTO_DISCOVERY_WINDOW_MS) {
      return;
    }
    synchronized (PSPipelineUdfRegistry.class) {
      if (lastAutoDiscoveryMs != Long.MIN_VALUE
          && System.currentTimeMillis() - lastAutoDiscoveryMs < AUTO_DISCOVERY_WINDOW_MS) {
        return;
      }
      lastAutoDiscoveryMs = System.currentTimeMillis();
      try {
        IPSExtensionManager manager =
            com.percussion.server.PSServer.getExtensionManager(null);
        if (manager != null) {
          discover(manager);
        }
      } catch (RuntimeException | LinkageError ignored) {
        // Headless / partially initialized server: no extension catalog is available.
      }
    }
  }

  /** Transform-name prefix that unambiguously selects a custom UDF over built-in names. */
  public static final String PREFIX = "udf:";

  /**
   * Normalized logical UDF name (trimmed, lower case, optional {@code udf:} prefix removed). The
   * prefix lets custom UDFs whose names collide with built-in transforms (for example the classic
   * {@code add} UDF) stay addressable as {@code udf:add}.
   */
  public static String normalizeName(String name) {
    if (name == null) {
      return "";
    }
    String normalized = name.trim().toLowerCase(Locale.ROOT);
    if (normalized.startsWith(PREFIX)) {
      normalized = normalized.substring(PREFIX.length()).trim();
    }
    return normalized;
  }

  /** True when a built-in transform already owns this name (UDFs may not shadow built-ins). */
  private static boolean reservedName(String normalized) {
    return PSPipelineMappingEvaluator.SUPPORTED_TRANSFORMS.contains(normalized);
  }

  /**
   * Register (or replace) a custom UDF.
   *
   * @throws IllegalArgumentException when the name is blank, shadows a built-in transform, or
   *     the arity range is invalid
   */
  public static void register(UdfDescriptor descriptor, UdfFunction function) {
    if (descriptor == null) {
      throw new IllegalArgumentException("UDF descriptor is required");
    }
    String key = normalizeName(descriptor.name());
    if (key.isEmpty()) {
      throw new IllegalArgumentException("UDF name is required");
    }
    if (!key.matches("^[a-z_][a-z0-9_]*$")) {
      throw new IllegalArgumentException(
          "UDF name must start with a letter or underscore and use letters, digits, or underscores: "
              + descriptor.name());
    }
    if (reservedName(key)) {
      throw new IllegalArgumentException("UDF name conflicts with a built-in transform: " + key);
    }
    if (function == null) {
      throw new IllegalArgumentException("UDF function is required");
    }
    if (descriptor.minArgs() < 0
        || descriptor.maxArgs() < descriptor.minArgs()
        || descriptor.maxArgs() > PSPipelineMappingEvaluator.MAX_TRANSFORM_ARGS) {
      throw new IllegalArgumentException(
          "UDF '" + key + "' arity must satisfy 0 <= minArgs <= maxArgs <= "
              + PSPipelineMappingEvaluator.MAX_TRANSFORM_ARGS);
    }
    REGISTRY.put(key, new Registered(withName(descriptor, key), function));
  }

  private static UdfDescriptor withName(UdfDescriptor d, String key) {
    return new UdfDescriptor(
        key, d.extensionName(), d.description(), d.minArgs(), d.maxArgs(), d.extensionBacked());
  }

  /** Remove a registered UDF; returns true when one was removed. */
  public static boolean unregister(String name) {
    return REGISTRY.remove(normalizeName(name)) != null;
  }

  /** Clear all registrations (test cleanup and re-discovery). */
  public static void clear() {
    REGISTRY.clear();
    lastAutoDiscoveryMs = Long.MIN_VALUE;
  }

  /** Registered descriptors sorted by name. */
  public static List<UdfDescriptor> list() {
    return REGISTRY.values().stream()
        .map(Registered::descriptor)
        .sorted(Comparator.comparing(UdfDescriptor::name))
        .toList();
  }

  /** Look up a registered UDF descriptor by logical name (case-insensitive); {@code null} if none. */
  public static UdfDescriptor find(String name) {
    Registered registered = REGISTRY.get(normalizeName(name));
    return registered != null ? registered.descriptor() : null;
  }

  /**
   * Validate a registered UDF call against its declared arity.
   *
   * @throws IllegalArgumentException when the name is not registered or the argument count is out
   *     of range
   */
  public static UdfDescriptor validate(String name, List<String> args) {
    String key = normalizeName(name);
    Registered registered = REGISTRY.get(key);
    if (registered == null) {
      throw new IllegalArgumentException("Unsupported mapping transform '" + name + "'");
    }
    int count = args != null ? args.size() : 0;
    UdfDescriptor descriptor = registered.descriptor();
    if (count < descriptor.minArgs() || count > descriptor.maxArgs()) {
      throw new IllegalArgumentException(
          "Mapping UDF '" + key + "' requires "
              + descriptor.minArgs()
              + ".."
              + descriptor.maxArgs()
              + " argument(s), got "
              + count);
    }
    return descriptor;
  }

  /**
   * Invoke a registered UDF.
   *
   * @throws IllegalArgumentException when unregistered, wrong arity, or the UDF fails
   */
  public static Object invoke(
      String name,
      Object value,
      List<Object> resolvedArgs,
      Map<String, Object> context,
      PipelineExecuteRequest request) {
    List<Object> args = resolvedArgs != null ? resolvedArgs : List.of();
    Registered registered = REGISTRY.get(normalizeName(name));
    if (registered == null) {
      throw new IllegalArgumentException("Unsupported mapping transform '" + name + "'");
    }
    UdfDescriptor descriptor = registered.descriptor();
    if (args.size() < descriptor.minArgs() || args.size() > descriptor.maxArgs()) {
      throw new IllegalArgumentException(
          "Mapping UDF '"
              + descriptor.name()
              + "' requires "
              + descriptor.minArgs()
              + ".."
              + descriptor.maxArgs()
              + " argument(s), got "
              + args.size());
    }
    try {
      return registered.function().apply(
          value,
          Collections.unmodifiableList(args),
          context != null ? context : Map.of(),
          request != null ? request : PipelineExecuteRequest.empty());
    } catch (IllegalArgumentException e) {
      throw e;
    } catch (RuntimeException e) {
      throw new IllegalArgumentException(
          "Mapping UDF '" + descriptor.name() + "' failed: " + e.getMessage(), e);
    }
  }

  /**
   * Discover installed {@link IPSUdfProcessor} extensions and register (or refresh) each as an
   * extension-backed UDF under its extension name. Stale extension-backed entries that are no
   * longer installed are removed. Returns the number of discovered extensions.
   *
   * <p>Safe to call repeatedly; a {@code null} manager is a no-op returning {@code 0}.
   */
  public static int discover(IPSExtensionManager manager) {
    if (manager == null) {
      return 0;
    }
    Set<String> present = new LinkedHashSet<>();
    int count = 0;
    try {
      Iterator<PSExtensionRef> refs =
          manager.getExtensionNames(null, null, IPSUdfProcessor.class.getName(), null);
      while (refs != null && refs.hasNext()) {
        PSExtensionRef ref = refs.next();
        if (ref == null || ref.getExtensionName() == null) {
          continue;
        }
        String key = normalizeName(ref.getExtensionName());
        if (key.isEmpty() || !key.matches("^[a-z_][a-z0-9_]*$")) {
          continue;
        }
        present.add(key);
        count++;
        Registered existing = REGISTRY.get(key);
        if (existing != null && !existing.descriptor().extensionBacked()) {
          // Never overwrite an explicitly registered (in-code) UDF with an extension entry.
          continue;
        }
        registerExtensionEntry(manager, ref, key);
      }
    } catch (PSExtensionException e) {
      throw new IllegalArgumentException(
          "Could not list pipeline UDF extensions: " + e.getMessage(), e);
    }
    // Drop extension-backed entries whose extension is no longer installed.
    REGISTRY.entrySet().removeIf(
        e -> e.getValue().descriptor().extensionBacked() && !present.contains(e.getKey()));
    return count;
  }

  private static void registerExtensionEntry(
      IPSExtensionManager manager, PSExtensionRef ref, String key) {
    IPSExtensionDef def = readExtensionDef(manager, ref);
    String description = "Extension UDF " + ref.getFQN();
    int minArgs = 0;
    int maxArgs = PSPipelineMappingEvaluator.MAX_TRANSFORM_ARGS;
    int declaredParams = 0;
    if (def != null) {
      String init = def.getInitParameter("com.percussion.user.description");
      if (init != null && !init.isBlank()) {
        description = init.trim();
      }
      int params = 0;
      Iterator<String> names = def.getRuntimeParameterNames();
      while (names != null && names.hasNext()) {
        if (names.next() != null) {
          params++;
        }
      }
      declaredParams = params;
      if (params > 0) {
        // Parameter 0 receives the mapping value; remaining declared parameters are arguments.
        maxArgs = Math.max(0, Math.min(PSPipelineMappingEvaluator.MAX_TRANSFORM_ARGS, params - 1));
      }
    }
    UdfDescriptor descriptor =
        new UdfDescriptor(key, ref.getFQN(), description, minArgs, maxArgs, true);
    final int declaredParamSlots = declaredParams;
    UdfFunction function =
        (value, args, context, request) ->
            invokeExtension(manager, ref, value, args, context, request, declaredParamSlots);
    REGISTRY.put(key, new Registered(descriptor, function));
  }

  private static IPSExtensionDef readExtensionDef(IPSExtensionManager manager, PSExtensionRef ref) {
    try {
      return manager.getExtensionDef(ref);
    } catch (PSExtensionException | PSNotFoundException | RuntimeException ignored) {
      return null;
    }
  }

  private static Object invokeExtension(
      IPSExtensionManager manager,
      PSExtensionRef ref,
      Object value,
      List<Object> args,
      Map<String, Object> context,
      PipelineExecuteRequest request,
      int declaredParamSlots) {
    try {
      IPSExtension extension = manager.prepareExtension(ref, null);
      if (!(extension instanceof IPSUdfProcessor processor)) {
        throw new IllegalArgumentException(
            "Extension " + ref.getFQN() + " does not implement IPSUdfProcessor");
      }
      // Always supply the extension's declared parameter slots, padding omitted optional
      // arguments with null so implementations that read later slots stay safe.
      int length = Math.max(1 + args.size(), declaredParamSlots);
      Object[] params = new Object[length];
      params[0] = value;
      for (int i = 0; i < args.size(); i++) {
        params[i + 1] = args.get(i);
      }
      IPSRequestContext ctx = requestContextProxy(request, context);
      return processor.processUdf(params, ctx);
    } catch (PSConversionException e) {
      throw new IllegalArgumentException(
          "UDF extension " + ref.getFQN() + " failed: " + e.getMessage(), e);
    } catch (PSExtensionException | PSNotFoundException e) {
      throw new IllegalArgumentException(
          "Could not prepare UDF extension " + ref.getFQN() + ": " + e.getMessage(), e);
    }
  }

  /**
   * Lightweight {@link IPSRequestContext} proxy for extension UDF invocation: exposes the execute
   * request's params, cookies, and user context (via {@code getParameter*} / {@code
   * getRequestCookie} / {@code getUserName} / {@code getRoles}), never a live servlet request.
   */
  private static IPSRequestContext requestContextProxy(
      PipelineExecuteRequest request, Map<String, Object> context) {
    PipelineExecuteRequest req = request != null ? request : PipelineExecuteRequest.empty();
    return (IPSRequestContext)
        Proxy.newProxyInstance(
            IPSRequestContext.class.getClassLoader(),
            new Class<?>[] {IPSRequestContext.class},
            (proxy, method, args) -> dispatchRequestContext(proxy, method, args, req));
  }

  /** Dispatch one proxy call for parameter accessors (request params only). */
  private static Object dispatchRequestContext(
      Object proxy, Method method, Object[] args, PipelineExecuteRequest req) {
    String name = method.getName();
    Object[] params = args != null ? args : new Object[0];
    switch (name) {
      case "getParameter":
        return stringParameter(req, params);
      case "getParameterObject":
        return objectParameter(req, params);
      case "getParameters":
        return new LinkedHashMap<>(req.getParams());
      case "getParameterList":
        return parameterList(req, params);
      default:
        return dispatchRequestContextRequest(proxy, method, params, req);
    }
  }

  /** Dispatch one proxy call for cookie, header, user-context, and role accessors. */
  private static Object dispatchRequestContextRequest(
      Object proxy, Method method, Object[] params, PipelineExecuteRequest req) {
    switch (method.getName()) {
      case "getRequestCookie":
        return cookie(req, params);
      case "getHeaders":
        return headersEnumeration(req);
      case "getCgiVariable":
        return params.length > 0
            ? stringValue(
                PSPipelineValueCoercion.lookupHeader(req.getHeaders(), asString(params[0])))
            : null;
      case "getUserName":
        return stringValue(
            PSPipelineValueCoercion.lookupIgnoreCase(req.getUserContext(), "name"));
      case "getUserLocale":
        return "en-us";
      case "getRoles":
        return roles(req);
      case "isTraceEnabled":
        return Boolean.FALSE;
      default:
        return dispatchRequestContextObject(proxy, method, params);
    }
  }

  /** Dispatch one proxy call for Object methods and unsupported-interface defaults. */
  private static Object dispatchRequestContextObject(
      Object proxy, Method method, Object[] params) {
    switch (method.getName()) {
      case "toString":
        return "PSPipelineRequestMappingContext";
      case "hashCode":
        return System.identityHashCode(proxy);
      case "equals":
        return proxy == params[0];
      default:
        return defaultValue(method.getReturnType());
    }
  }

  private static Object stringParameter(PipelineExecuteRequest req, Object[] params) {
    Object raw =
        params.length > 0
            ? PSPipelineValueCoercion.lookupIgnoreCase(req.getParams(), asString(params[0]))
            : null;
    if (raw == null) {
      if (params.length > 1) {
        return params[1] != null ? String.valueOf(params[1]) : null;
      }
      return null;
    }
    return stringValue(raw);
  }

  private static Object objectParameter(PipelineExecuteRequest req, Object[] params) {
    Object raw =
        params.length > 0
            ? PSPipelineValueCoercion.lookupIgnoreCase(req.getParams(), asString(params[0]))
            : null;
    if (raw == null && params.length > 1) {
      return params[1];
    }
    return raw;
  }

  private static Object parameterList(PipelineExecuteRequest req, Object[] params) {
    Object raw =
        params.length > 0
            ? PSPipelineValueCoercion.lookupIgnoreCase(req.getParams(), asString(params[0]))
            : null;
    if (raw == null) {
      return null;
    }
    if (raw instanceof Collection<?> c) {
      return c.toArray();
    }
    if (raw.getClass().isArray()) {
      int len = Array.getLength(raw);
      Object[] out = new Object[len];
      for (int i = 0; i < len; i++) {
        out[i] = Array.get(raw, i);
      }
      return out;
    }
    return new Object[] {raw};
  }

  private static Object cookie(PipelineExecuteRequest req, Object[] params) {
    Object raw =
        params.length > 0
            ? PSPipelineValueCoercion.lookupIgnoreCase(req.getCookies(), asString(params[0]))
            : null;
    if (raw == null) {
      return params.length > 1 ? params[1] : null;
    }
    return stringValue(raw);
  }

  private static Enumeration<String> headersEnumeration(PipelineExecuteRequest req) {
    return Collections.enumeration(new ArrayList<>(req.getHeaders().keySet()));
  }

  private static List<String> roles(PipelineExecuteRequest req) {
    Object raw = PSPipelineValueCoercion.lookupIgnoreCase(req.getUserContext(), "roles");
    if (raw == null) {
      return List.of();
    }
    if (raw instanceof Collection<?> c) {
      List<String> out = new ArrayList<>();
      for (Object o : c) {
        if (o != null) {
          out.add(String.valueOf(o));
        }
      }
      return out;
    }
    return List.of(String.valueOf(raw));
  }

  private static String asString(Object value) {
    return value != null ? String.valueOf(value) : null;
  }

  private static String stringValue(Object raw) {
    return raw != null ? String.valueOf(raw) : null;
  }

  private static Object defaultValue(Class<?> type) {
    if (!type.isPrimitive()) {
      return null;
    }
    if (type == boolean.class) {
      return Boolean.FALSE;
    }
    if (type == int.class) {
      return 0;
    }
    if (type == long.class) {
      return 0L;
    }
    if (type == short.class) {
      return (short) 0;
    }
    if (type == byte.class) {
      return (byte) 0;
    }
    if (type == double.class) {
      return 0d;
    }
    if (type == float.class) {
      return 0f;
    }
    if (type == char.class) {
      return '\0';
    }
    return null;
  }
}
