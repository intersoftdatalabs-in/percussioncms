/*
 * Copyright 1999-2025 Percussion Software, Inc.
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

// REFACTORED: CP-JAVA11

package com.percussion.apibridge;

import com.percussion.cms.IPSConstants;
import com.percussion.rest.Guid;
import com.percussion.rest.contenttypes.NamedObjectRef;
import com.percussion.rest.sites.ISiteAdaptor;
import com.percussion.rest.sites.Site;
import com.percussion.rest.sites.SiteList;
import com.percussion.rest.sites.VirtualSiteBuildRequest;
import com.percussion.rest.sites.VirtualSiteBuildResult;
import com.percussion.rest.sites.VirtualSitePreviewFile;
import com.percussion.rest.sites.VirtualSitePreviewStatus;
import com.percussion.rest.sites.VirtualSiteProperties;
import com.percussion.rest.sites.VirtualSitePublishResult;
import com.percussion.server.PSServer;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.PSAssemblyServiceLocator;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.sitemgr.IPSPublishingContext;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.services.sitemgr.PSSiteManagerLocator;
import com.percussion.services.sitemgr.data.PSSite;
import com.percussion.services.virtualsite.PSGitRemoteCheckout;
import com.percussion.services.virtualsite.PSInMemoryVirtualParticipantService;
import com.percussion.services.virtualsite.PSVirtualSiteBuildResult;
import com.percussion.services.virtualsite.PSVirtualSiteBuildService;
import com.percussion.services.virtualsite.PSVirtualSiteFilesystemPublisher;
import com.percussion.services.virtualsite.PSManagedNavSiteHelper;
import com.percussion.services.virtualsite.PSVirtualSiteHelper;
import com.percussion.services.virtualsite.VirtualSiteConfig;
import com.percussion.services.virtualsite.VirtualSiteConfigLoader;
import com.percussion.services.virtualsite.VirtualSiteException;
import com.percussion.services.virtualsite.VirtualSiteSourceType;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.sitemanage.service.IPSSiteDataService;
import com.percussion.sitemanage.service.IPSSiteSectionService;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.types.PSPair;
import com.percussion.webservices.publishing.IPSPublishingWs;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;

/** Adaptor for managing sites in Percussion CMS, including Virtual Site properties and build. */
@PSSiteManageBean
@Lazy
public class SitesAdaptor implements ISiteAdaptor {
  private static final Logger log = LogManager.getLogger(IPSConstants.API_LOG);

  /** Preferred default context name when creating new virtual.* properties. */
  static final String DEFAULT_PROPERTY_CONTEXT = "Preview";

  /** Max link-problem / written-file lines returned on the wire (full report is on disk). */
  static final int MAX_RESULT_LINES = 200;

  /** Sidecar under default output {@code _meta} pointing at the last successful build root. */
  static final String LAST_OUTPUT_POINTER_FILE = "last-output-root.txt";

  static final String MISSING_PREVIEW_MESSAGE =
      "No assembled Virtual Site to preview. Run Build Virtual Site first.";

  static final long MAX_PREVIEW_FILE_BYTES = 20L * 1024 * 1024;

  /** Catalog create/update name: letter first, then letters/digits/space/hyphen/underscore. */
  static final Pattern SITE_NAME_PATTERN = Pattern.compile("^[A-Za-z][A-Za-z0-9_ \\-]{0,49}$");

  static final int SITE_NAME_MAX = 50;

  @Autowired private IPSPublishingWs publishingWs;

  @Autowired private IPSSiteDataService siteDataService;

  @Autowired private IPSSiteSectionService siteSectionService;

  /** Injected by Spring in production; unused when {@link #adminChecker} is overridden in tests. */
  @Autowired private IPSUserService userService;

  private final IPSSiteManager siteManager;

  /** Admin gate; production uses {@link #isCurrentUserAdmin()}, tests inject allow/deny. */
  private final BooleanSupplier adminChecker;

  /** Maps siteKey → default output Path when the request omits outputRoot. */
  private final Function<String, Path> defaultOutputRootResolver;

  /**
   * Optional build runner for unit tests. When null, production constructs {@link
   * PSVirtualSiteBuildService} with a participant meta directory under the output root.
   */
  private final BuildRunner buildRunner;

  /** Git remote checkout before discover; tests may inject a stub. */
  private final PSGitRemoteCheckout gitRemoteCheckout;

  /**
   * Site-folder workflow association. Null in unit tests that do not set it; Spring injects the
   * production bean.
   */
  private SiteFolderWorkflowAssociation siteWorkflow;

  /** Functional hook for the static build (production or test double). */
  @FunctionalInterface
  interface BuildRunner {
    PSVirtualSiteBuildResult build(VirtualSiteConfig config, Path outputRoot) throws Exception;
  }

  /**
   * Default constructor (Spring / locator). Admin checks use {@link #isCurrentUserAdmin()} after
   * {@link IPSUserService} field injection.
   */
  public SitesAdaptor() {
    this(
        PSSiteManagerLocator.getSiteManager(),
        null,
        SitesAdaptor::defaultOutputRootForSiteKey,
        null);
  }

  /**
   * Test-friendly constructor (Admin allowed for non-build tests; production default output /
   * build).
   *
   * @param siteManager site manager, not null
   */
  public SitesAdaptor(IPSSiteManager siteManager) {
    this(siteManager, () -> true, SitesAdaptor::defaultOutputRootForSiteKey, null);
  }

  /**
   * Fully injectable constructor for unit tests.
   *
   * @param siteManager site manager
   * @param adminChecker returns true when caller is Admin; null uses {@link #isCurrentUserAdmin()}
   * @param defaultOutputRootResolver maps siteKey → default output Path
   * @param buildRunner optional override for the build step; null uses production service
   */
  SitesAdaptor(
      IPSSiteManager siteManager,
      BooleanSupplier adminChecker,
      Function<String, Path> defaultOutputRootResolver,
      BuildRunner buildRunner) {
    this(siteManager, adminChecker, defaultOutputRootResolver, buildRunner, null);
  }

  /**
   * Fully injectable constructor including Git remote checkout.
   *
   * @param gitRemoteCheckout null uses the production {@link PSGitRemoteCheckout}
   */
  SitesAdaptor(
      IPSSiteManager siteManager,
      BooleanSupplier adminChecker,
      Function<String, Path> defaultOutputRootResolver,
      BuildRunner buildRunner,
      PSGitRemoteCheckout gitRemoteCheckout) {
    this.siteManager = siteManager != null ? siteManager : PSSiteManagerLocator.getSiteManager();
    this.adminChecker = adminChecker != null ? adminChecker : this::isCurrentUserAdmin;
    this.defaultOutputRootResolver =
        defaultOutputRootResolver != null
            ? defaultOutputRootResolver
            : SitesAdaptor::defaultOutputRootForSiteKey;
    this.buildRunner = buildRunner;
    this.gitRemoteCheckout =
        gitRemoteCheckout != null ? gitRemoteCheckout : new PSGitRemoteCheckout();
  }

  /** Spring injects the production association. Tests may call this directly. */
  @Autowired(required = false)
  void setSiteWorkflowAssociation(SiteFolderWorkflowAssociation siteWorkflow) {
    this.siteWorkflow = siteWorkflow;
  }

  /**
   * Assembly service for template-association resolution. Null in unit tests that do not set it;
   * production resolves through {@link PSAssemblyServiceLocator}.
   */
  private IPSAssemblyService asmSvc;

  /** Test hook (and optional Spring override) for template-association resolution. */
  void setAssemblyService(IPSAssemblyService asmSvc) {
    this.asmSvc = asmSvc;
  }

  private IPSAssemblyService assemblyService() {
    if (asmSvc != null) {
      return asmSvc;
    }
    try {
      return PSAssemblyServiceLocator.getAssemblyService();
    } catch (RuntimeException e) {
      throw new WebApplicationException(
          "Could not save template associations; template catalog is not configured", 503);
    }
  }

  @Override
  public SiteList findAllSites() {
    var sites = siteDataService.findAll();
    SiteList list = ApiUtils.convertSiteSummaryList(sites);
    if (list != null && siteWorkflow != null) {
      for (Site row : list) {
        if (row == null || StringUtils.isBlank(row.getName())) {
          continue;
        }
        IPSSite domain = siteManager.findSite(row.getName().trim());
        if (domain != null) {
          row.setWorkflowName(siteWorkflow.readName(domain));
        }
      }
    }
    return list;
  }

  @Override
  public void saveSite(Site site) {
    if (site == null) {
      throw new WebApplicationException("Site body is required", Response.Status.BAD_REQUEST);
    }
    updateSite(site.getName(), site);
  }

  @Override
  public Site createSiteFromRequest(Site request) {
    requireAdmin();
    if (request == null) {
      throw new WebApplicationException("Site body is required", Response.Status.BAD_REQUEST);
    }
    String name = normalizeSiteName(request.getName());
    if (siteManager.findSite(name) != null) {
      throw new WebApplicationException("Site already exists: " + name, Response.Status.CONFLICT);
    }
    IPSSite created = siteManager.createSite();
    created.setName(name);
    applyWritableFields(created, request, true);
    siteManager.saveSite(created);
    return toDetailSite(created);
  }

  @Override
  public Site updateSite(String nameOrId, Site request) {
    requireAdmin();
    if (request == null) {
      throw new WebApplicationException("Site body is required", Response.Status.BAD_REQUEST);
    }
    IPSSite found = requireSite(nameOrId);
    String bodyName = request.getName();
    if (StringUtils.isNotBlank(bodyName)) {
      String normalized = bodyName.trim();
      if (!normalized.equalsIgnoreCase(found.getName())
          && (found.getGUID() == null
              || !normalized.equalsIgnoreCase(String.valueOf(found.getGUID())))) {
        throw new WebApplicationException(
            "Site name must match the path (renames are not supported)",
            Response.Status.BAD_REQUEST);
      }
    }
    if (request.getFolderRoot() != null) {
      rejectFolderRootConflict(found, normalizeFolderRoot(request.getFolderRoot()));
    }
    SiteFolderWorkflowAssociation.Assignment pendingWorkflow = null;
    if (StringUtils.isNotBlank(request.getWorkflowName())) {
      if (siteWorkflow == null) {
        throw new WebApplicationException(
            "Site workflow association is not available", Response.Status.SERVICE_UNAVAILABLE);
      }
      // Reject unknown workflows and a missing site folder before the site row is saved.
      pendingWorkflow = siteWorkflow.prepare(found, request.getWorkflowName());
    }
    List<NamedObjectRef> templateRefs = request.getAssociatedTemplates();
    Map<Integer, IPSAssemblyTemplate> desiredTemplates = null;
    if (templateRefs != null) {
      // Validate template refs before any write so a 404 unknown template is a no-op.
      desiredTemplates = resolveDesiredTemplates(assemblyService(), templateRefs);
    }
    try {
      IPSSite modifiable = loadModifiable(found);
      applyWritableFields(modifiable, request, false);
      siteManager.saveSite(modifiable);
      replaceAssociatedTemplates(modifiable, desiredTemplates);
      if (pendingWorkflow != null) {
        siteWorkflow.commit(pendingWorkflow);
      }
      if (StringUtils.isBlank(modifiable.getFolderRoot())
          && StringUtils.isNotBlank(found.getFolderRoot())) {
        modifiable.setFolderRoot(found.getFolderRoot());
      }
      return toDetailSite(modifiable);
    } catch (PSNotFoundException e) {
      throw new WebApplicationException("Site not found: " + nameOrId, Response.Status.NOT_FOUND);
    }
  }

  /**
   * Replace the site/template publishing associations after the scalar save. Both writes bump
   * the row version, so the association replace must run on a fresh read (its own transaction)
   * rather than merging the now-stale modifiable instance.
   */
  private void replaceAssociatedTemplates(
      IPSSite modifiable, Map<Integer, IPSAssemblyTemplate> desiredTemplates) {
    if (desiredTemplates == null) {
      return;
    }
    Set<IPSGuid> next = new LinkedHashSet<>();
    for (IPSAssemblyTemplate t : desiredTemplates.values()) {
      if (t != null && t.getGUID() != null) {
        next.add(t.getGUID());
      }
    }
    try {
      siteManager.saveSiteTemplateAssociations(modifiable.getGUID(), next);
    } catch (PSNotFoundException e) {
      throw new WebApplicationException(
          "Site not found: " + modifiable.getName(), Response.Status.NOT_FOUND);
    }
  }

  @Override
  public Site renameSite(String nameOrId, String newName) {
    requireAdmin();
    String normalized = normalizeSiteName(newName);
    IPSSite found = requireSite(nameOrId);
    if (normalized.equalsIgnoreCase(found.getName())) {
      return toDetailSite(found);
    }
    if (siteManager.findSite(normalized) != null) {
      throw new WebApplicationException(
          "Cannot rename site '"
              + found.getName()
              + "' to an existing site name: '"
              + normalized
              + "'.",
          Response.Status.CONFLICT);
    }
    // A site created from the Publishing shell has no folder root yet. The full
    // site-data rename looks up a navon from that folder and NPEs. Persist the
    // name on the site row until a folder exists.
    if (siteDataService == null || StringUtils.isBlank(found.getFolderRoot())) {
      try {
        IPSSite modifiable = loadModifiable(found);
        modifiable.setName(normalized);
        siteManager.saveSite(modifiable);
        return toDetailSite(modifiable);
      } catch (PSNotFoundException e) {
        throw new WebApplicationException("Site not found: " + nameOrId, Response.Status.NOT_FOUND);
      }
    }
    try {
      var props = siteDataService.getSiteProperties(found.getName());
      if (props == null) {
        throw new WebApplicationException("Site not found: " + nameOrId, Response.Status.NOT_FOUND);
      }
      props.setName(normalized);
      siteDataService.updateSiteProperties(props);
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSNotFoundException e) {
      throw new WebApplicationException("Site not found: " + nameOrId, Response.Status.NOT_FOUND);
    } catch (PSDataServiceException e) {
      throw mapRenameFailure(found.getName(), normalized, e);
    } catch (RuntimeException e) {
      if (isUnexpectedRollback(e)) {
        IPSSite renamed = siteManager.findSite(normalized);
        if (renamed != null) {
          log.warn(
              "Site rename to '{}' persisted but the request transaction was rollback-only."
                  + " Returning the saved site.",
              normalized);
          return toDetailSite(renamed);
        }
      }
      throw e;
    }
    IPSSite renamed = siteManager.findSite(normalized);
    return renamed != null ? toDetailSite(renamed) : toDetailSite(found);
  }

  /** Package-visible so unit tests can inject the rename persistence service. */
  void setSiteDataService(IPSSiteDataService service) {
    this.siteDataService = service;
  }

  private static boolean isUnexpectedRollback(Throwable error) {
    Throwable current = error;
    while (current != null) {
      if (current instanceof org.springframework.transaction.UnexpectedRollbackException) {
        return true;
      }
      current = current.getCause();
    }
    return false;
  }

  private static WebApplicationException mapRenameFailure(String from, String to, Exception e) {
    String msg = e.getMessage() == null ? "" : e.getMessage();
    if (msg.toLowerCase(Locale.ROOT).contains("existing")) {
      return new WebApplicationException(
          msg.isBlank()
              ? "Cannot rename site '" + from + "' to '" + to + "'."
              : msg,
          Response.Status.CONFLICT);
    }
    return new WebApplicationException(
        msg.isBlank() ? "Invalid site name" : msg, Response.Status.BAD_REQUEST);
  }

  @Override
  public void deleteSiteByNameOrId(String nameOrId) {
    requireAdmin();
    IPSSite found = requireSite(nameOrId);
    siteManager.deleteSite(found);
  }

  @Override
  public Site findByName(String name) {
    if (StringUtils.isBlank(name)) {
      return null;
    }
    IPSSite site = siteManager.findSite(name.trim());
    return site == null ? null : toDetailSite(site);
  }

  @Override
  public Site findByGuid(String guid) {
    if (StringUtils.isBlank(guid)) {
      return null;
    }
    try {
      IPSGuid id = new PSGuid(guid.trim());
      IPSSite site = siteManager.findSite(id);
      return site == null ? null : toDetailSite(site);
    } catch (RuntimeException e) {
      log.debug("findByGuid: not a valid site guid '{}': {}", guid, e.getMessage());
      return null;
    }
  }

  @Override
  public void deleteSite(Site site) {
    if (site == null || StringUtils.isBlank(site.getName())) {
      throw new WebApplicationException("Site name is required", Response.Status.BAD_REQUEST);
    }
    deleteSiteByNameOrId(site.getName());
  }

  @Override
  public Site createSite() {
    requireAdmin();
    Site empty = new Site();
    empty.setName("");
    return empty;
  }

  @Override
  public VirtualSiteProperties getVirtualSiteProperties(String nameOrId) {
    IPSSite site = requireSite(nameOrId);
    return readVirtual(site);
  }

  @Override
  public VirtualSiteProperties updateVirtualSiteProperties(
      String nameOrId, VirtualSiteProperties props) {
    if (props == null) {
      throw new WebApplicationException(
          "VirtualSiteProperties body is required", Response.Status.BAD_REQUEST);
    }
    IPSSite found = requireSite(nameOrId);
    try {
      IPSSite modifiable = loadModifiable(found);
      if (!(modifiable instanceof PSSite psSite)) {
        throw new WebApplicationException(
            "Site entity does not support property bag", Response.Status.INTERNAL_SERVER_ERROR);
      }

      IPSGuid contextId = resolvePropertyContext(psSite);
      String sourceKind = blankToNull(props.getSourceKind());
      String rootPath = blankToNull(props.getRootPath());
      String configFile = blankToNull(props.getConfigFile());
      String siteKey = blankToNull(props.getSiteKey());

      // Clear virtual config when sourceKind is blank or explicit repository.
      if (sourceKind == null
          || PSVirtualSiteHelper.SOURCE_KIND_REPOSITORY.equalsIgnoreCase(sourceKind)) {
        PSVirtualSiteHelper.putProperty(
            psSite, contextId, PSVirtualSiteHelper.PROP_SOURCE_KIND, null);
        PSVirtualSiteHelper.putProperty(
            psSite, contextId, PSVirtualSiteHelper.PROP_ROOT_PATH, null);
        PSVirtualSiteHelper.putProperty(
            psSite, contextId, PSVirtualSiteHelper.PROP_CONFIG_FILE, null);
        PSVirtualSiteHelper.putProperty(psSite, contextId, PSVirtualSiteHelper.PROP_SITE_KEY, null);
        PSVirtualSiteHelper.putProperty(
            psSite, contextId, PSVirtualSiteHelper.PROP_REMOTE_URL, null);
        PSVirtualSiteHelper.putProperty(psSite, contextId, PSVirtualSiteHelper.PROP_BRANCH, null);
      } else {
        PSVirtualSiteHelper.putProperty(
            psSite, contextId, PSVirtualSiteHelper.PROP_SOURCE_KIND, sourceKind);
        PSVirtualSiteHelper.putProperty(
            psSite, contextId, PSVirtualSiteHelper.PROP_ROOT_PATH, rootPath);
        PSVirtualSiteHelper.putProperty(
            psSite, contextId, PSVirtualSiteHelper.PROP_CONFIG_FILE, configFile);
        PSVirtualSiteHelper.putProperty(
            psSite, contextId, PSVirtualSiteHelper.PROP_SITE_KEY, siteKey);
        // Null (omitted on the wire) keeps an existing remote so older UIs do not wipe it.
        if (props.getRemoteUrl() != null) {
          PSVirtualSiteHelper.putProperty(
              psSite, contextId, PSVirtualSiteHelper.PROP_REMOTE_URL, blankToNull(props.getRemoteUrl()));
        }
        if (props.getBranch() != null) {
          PSVirtualSiteHelper.putProperty(
              psSite, contextId, PSVirtualSiteHelper.PROP_BRANCH, blankToNull(props.getBranch()));
        }
      }

      try {
        // Allow-list includes git-filesystem, csv-filesystem, sql-database, http-json,
        // object-storage, rss-atom, icalendar, sitemap-xml, robots-txt, llms-txt,
        // openapi-yaml, asyncapi-yaml, graphql-sdl, and json-schema. object-storage, rss-atom, icalendar, sitemap-xml,
        // robots-txt, llms-txt, openapi-yaml, asyncapi-yaml, graphql-sdl, and json-schema are local-root only (NIO Path;
        // no remaining '..'); cloud URLs and credential properties fail closed (400). rss-atom
        // persist is local/loopback only (no live feed credentials). icalendar persist is a
        // local RFC 5545 fixture only (no CalDAV). sitemap-xml persist is a local sitemap.xml
        // fixture only (no live crawl). robots-txt persist is a local robots.txt fixture only
        // (no live crawl). llms-txt persist is a local llms.txt fixture only (no live HTTP
        // fetch). openapi-yaml persist is a local OpenAPI 3 YAML fixture only (no live spec
        // fetch). asyncapi-yaml persist is a local AsyncAPI 2/3 YAML fixture only (no live spec
        // fetch). graphql-sdl persist is a local GraphQL SDL fixture only (no live GraphQL HTTP
        // or introspection; leftover graphql.url is 400). json-schema persist is a local JSON Schema
        // fixture only (no live HTTP schema fetch; leftover jsonschema.url is 400).
        PSVirtualSiteHelper.validate(psSite);
      } catch (VirtualSiteException e) {
        throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
      }

      siteManager.saveSite(psSite);
      return readVirtual(psSite);
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSNotFoundException e) {
      throw new WebApplicationException("Site not found: " + nameOrId, Response.Status.NOT_FOUND);
    } catch (Exception e) {
      log.error(
          "Failed to update virtual site properties for '{}' ({}): {}",
          nameOrId,
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  @Override
  public VirtualSiteBuildResult buildVirtualSite(
      String nameOrId, VirtualSiteBuildRequest request) {
    requireAdmin();
    IPSSite site = requireSite(nameOrId);

    if (!PSVirtualSiteHelper.isVirtual(site)) {
      throw new WebApplicationException(
          "Site '"
              + site.getName()
              + "' is not a Virtual Site (virtual.sourceKind is blank or '"
              + PSVirtualSiteHelper.SOURCE_KIND_REPOSITORY
              + "'). Configure virtual.* properties before building.",
          Response.Status.BAD_REQUEST);
    }

    try {
      PSVirtualSiteHelper.validate(site);
    } catch (VirtualSiteException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    }

    VirtualSiteSourceType type =
        PSVirtualSiteHelper.virtualSourceType(site)
            .orElseThrow(
                () ->
                    new WebApplicationException(
                        "Unsupported virtual.sourceKind for build. Allowed: "
                            + String.join(", ", PSVirtualSiteHelper.allowedSourceKindWireNames()),
                        Response.Status.BAD_REQUEST));

    Path siteRoot;
    try {
      siteRoot = resolveDiscoverRoot(site);
    } catch (VirtualSiteException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    } catch (IOException e) {
      boolean remote = PSVirtualSiteHelper.hasRemote(site);
      log.error(
          "Virtual Site {} I/O failed for '{}' ({}): {}",
          remote ? "Git checkout" : "root path",
          nameOrId,
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(
          (remote ? "Virtual Site Git checkout failed: " : "Virtual Site root path failed: ")
              + PSGitRemoteCheckout.redact(e.getMessage()),
          Response.Status.INTERNAL_SERVER_ERROR);
    }
    if (!Files.isDirectory(siteRoot)) {
      String which =
          PSVirtualSiteHelper.hasRemote(site)
              ? "Git checkout / relative rootPath"
              : PSVirtualSiteHelper.PROP_ROOT_PATH;
      throw new WebApplicationException(
          which + " is not an existing directory: '" + siteRoot + "'",
          Response.Status.BAD_REQUEST);
    }

    String siteKey = PSVirtualSiteHelper.siteKey(site);
    String configFile = PSVirtualSiteHelper.configFile(site);
    // Barrier: only paths that pass requireSafeOutputRoot reach NIO create/resolve sinks.
    Path outputRoot = requireSafeOutputRoot(resolveOutputRoot(request, siteKey));

    try {
      // Barrier already applied: requireSafeOutputRoot → isSafeRootPath (no empty / '..').
      // Admin-only. Model: SitesAdaptor.requireSafeOutputRoot. See suppressions.md #1961.
      Files.createDirectories(outputRoot); // codeql[java/path-injection]
      Path metaDir = outputRoot.resolve("_meta"); // codeql[java/path-injection]
      Files.createDirectories(metaDir); // codeql[java/path-injection]

      VirtualSiteConfig config = loadBuildConfig(type, siteRoot, configFile, siteKey);
      PSVirtualSiteBuildResult built = runBuild(type, config, outputRoot, metaDir);
      recordLastOutputRoot(siteKey, outputRoot);
      return toWireResult(site.getName(), siteKey, built);
    } catch (VirtualSiteException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    } catch (IOException e) {
      log.error(
          "Virtual Site build I/O failed for '{}' ({}): {}",
          nameOrId,
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(
          "Virtual Site build failed: " + e.getMessage(), Response.Status.INTERNAL_SERVER_ERROR);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error(
          "Virtual Site build failed for '{}' ({}): {}",
          nameOrId,
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(
          "Virtual Site build failed: " + e.getMessage(), Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * Build then NIO-copy assembled files to {@link IPSSite#getRoot()} for git-filesystem,
   * csv-filesystem, sql-database, http-json, object-storage, rss-atom, icalendar, sitemap-xml,
   * robots-txt, llms-txt, openapi-yaml, asyncapi-yaml, graphql-sdl, and json-schema Virtual Sites. Fail-closed on
   * blank/unsafe/overlapping
   * publish roots. {@code
   * http-json} uses a local JSON fixture (or loopback catalog from {@code _config.yaml}); leftover
   * {@code virtual.remoteUrl} is 400. {@code object-storage} uses a portable-safe local object-key
   * {@code rootPath}; leftover {@code virtual.remoteUrl} is 400 (no cloud URLs, IAM, or access
   * keys). {@code rss-atom} uses a local RSS 2.0 / Atom fixture or loopback feed; leftover
   * {@code virtual.remoteUrl} and credential properties are 400 (no live feeds). {@code
   * icalendar} uses a local RFC 5545 fixture ({@code calendar.ics} / {@code icalendar.file});
   * leftover {@code virtual.remoteUrl} and credential properties are 400 (no CalDAV). {@code
   * sitemap-xml} uses a local sitemap.xml fixture ({@code sitemap.xml} / {@code sitemap.file});
   * leftover {@code virtual.remoteUrl}, credential properties, and cloud URL {@code rootPath} are
   * 400 (no live crawl). {@code robots-txt} uses a local robots.txt fixture ({@code robots.txt} /
   * {@code robots.file}); leftover {@code virtual.remoteUrl}, credential properties, and cloud URL
   * {@code rootPath} are 400 (no live crawl). {@code llms-txt} uses a local llms.txt fixture
   * ({@code llms.txt} / {@code llms.file}); leftover {@code virtual.remoteUrl}, credential
   * properties, and cloud URL {@code rootPath} are 400 (no live HTTP fetch). {@code openapi-yaml}
   * uses a local OpenAPI 3 YAML fixture ({@code openapi.yaml} / {@code openapi.file}); leftover
   * {@code virtual.remoteUrl}, credential properties, and cloud URL {@code rootPath} are 400 (no
   * live spec fetch). {@code asyncapi-yaml} uses a local AsyncAPI 2/3 YAML fixture ({@code
   * asyncapi.yaml} / {@code asyncapi.file}); leftover {@code virtual.remoteUrl}, credential
   * properties, and cloud URL {@code rootPath} are 400 (no live spec fetch). {@code graphql-sdl}
   * uses a local GraphQL SDL fixture ({@code schema.graphql} / {@code graphql.file}); leftover
   * {@code virtual.remoteUrl}, credential properties, cloud URL {@code rootPath}, and {@code
   * graphql.url} are 400 (no live GraphQL HTTP or introspection). {@code json-schema}
   * uses a local JSON Schema fixture ({@code schema.json} / {@code jsonschema.file}); leftover
   * {@code virtual.remoteUrl}, credential properties, cloud URL {@code rootPath}, {@code
   * jsonschema.url}, and remote {@code $ref}/{@code $id} HTTP are 400 (no live HTTP schema fetch).
   * Missing fixture or failed assemble is 400 (do not invent pages).
   */
  @Override
  public VirtualSitePublishResult publishVirtualSite(String nameOrId) {
    requireAdmin();
    IPSSite site = requireSite(nameOrId);

    if (!PSVirtualSiteHelper.isVirtual(site)) {
      throw new WebApplicationException(
          "Site '"
              + site.getName()
              + "' is not a Virtual Site (virtual.sourceKind is blank or '"
              + PSVirtualSiteHelper.SOURCE_KIND_REPOSITORY
              + "'). Configure virtual.* properties before publishing.",
          Response.Status.BAD_REQUEST);
    }

    try {
      // Fail closed on leftover remoteUrl / credentials / cloud URL rootPath before NIO Path.of
      // (Windows InvalidPathException on https://… would otherwise leak past HTTP 400).
      PSVirtualSiteHelper.validate(site);
    } catch (VirtualSiteException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    }

    Path publishRoot;
    try {
      publishRoot = PSVirtualSiteFilesystemPublisher.selectFilesystemTarget(site);
    } catch (VirtualSiteException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    }
    Path safePublishRoot = requireSafeOutputRoot(publishRoot);

    VirtualSiteBuildResult built = buildVirtualSite(nameOrId, null);
    String outputPath = built.getOutputPath();
    if (StringUtils.isBlank(outputPath)) {
      throw new WebApplicationException(
          "Virtual Site build did not report an output path.",
          Response.Status.INTERNAL_SERVER_ERROR);
    }
    Path buildOutput = Path.of(outputPath);

    try {
      // Do not mention PSVirtualSitePublishCopyResult here: Spring lookup-method
      // resolution loads every declared parameter type while creating sitesAdaptor.
      int filesCopied =
          PSVirtualSiteFilesystemPublisher.copyBuildFileCountToTarget(
              buildOutput, safePublishRoot);
      return toWirePublishResult(
          site.getName(),
          PSVirtualSiteHelper.siteKey(site),
          built,
          safePublishRoot,
          filesCopied);
    } catch (VirtualSiteException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    } catch (IOException e) {
      log.error(
          "Virtual Site publish I/O failed for '{}' ({}): {}",
          nameOrId,
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(
          "Virtual Site publish failed: " + e.getMessage(), Response.Status.INTERNAL_SERVER_ERROR);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error(
          "Virtual Site publish failed for '{}' ({}): {}",
          nameOrId,
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(
          "Virtual Site publish failed: " + e.getMessage(), Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * Load {@code _config.yaml} (required for git-filesystem, sql-database, http-json,
   * object-storage, rss-atom, icalendar, sitemap-xml, robots-txt, llms-txt, openapi-yaml,
   * asyncapi-yaml, and graphql-sdl). CSV trees may omit the file and infer
   * versions from child directories. HTTP JSON catalog URL/file live in the yaml ({@code http.url}
   * / {@code http.file} or default {@code pages.json}). Object-storage optional {@code
   * objects.keys} live in the yaml. RSS / Atom optional {@code rss.file} / {@code rss.url} live
   * in the yaml (default {@code feed.xml} then {@code atom.xml}). iCalendar optional {@code
   * icalendar.file} lives in the yaml (default {@code calendar.ics}). Sitemap XML optional {@code
   * sitemap.file} lives in the yaml (default {@code sitemap.xml}; no live crawl). robots-txt
   * optional {@code robots.file} lives in the yaml (default {@code robots.txt}; no live crawl).
   * llms-txt optional {@code llms.file} lives in the yaml (default {@code llms.txt}; no live HTTP
   * fetch). openapi-yaml optional {@code openapi.file} lives in the yaml (default {@code
   * openapi.yaml}; no live spec fetch). asyncapi-yaml optional {@code asyncapi.file} lives in the
   * yaml (default {@code asyncapi.yaml}; no live spec fetch). graphql-sdl optional {@code
   * graphql.file} lives in the yaml (default {@code schema.graphql}; no live GraphQL HTTP).
   * json-schema optional {@code jsonschema.file} lives in the yaml (default {@code schema.json};
   * no live HTTP schema fetch).
   */
  static VirtualSiteConfig loadBuildConfig(
      VirtualSiteSourceType type, Path siteRoot, String configFile, String siteKey)
      throws IOException, VirtualSiteException {
    if (type == VirtualSiteSourceType.CSV_FILESYSTEM) {
      return VirtualSiteConfigLoader.loadOrDefault(siteRoot, configFile, siteKey);
    }
    return VirtualSiteConfigLoader.load(siteRoot, configFile, siteKey);
  }

  private PSVirtualSiteBuildResult runBuild(
      VirtualSiteSourceType type, VirtualSiteConfig config, Path outputRoot, Path metaDir)
      throws Exception {
    if (buildRunner != null) {
      return buildRunner.build(config, outputRoot);
    }
    PSVirtualSiteBuildService service =
        PSVirtualSiteBuildService.forSourceType(
            type, new PSInMemoryVirtualParticipantService(metaDir));
    return service.build(config, outputRoot);
  }

  /**
   * Map domain site to rest detail DTO including virtual properties.
   *
   * @param site domain site, not null
   * @return rest site
   */
  Site toDetailSite(IPSSite site) {
    Site ret = new Site();
    ret.setName(site.getName());
    ret.setDescription(site.getDescription());
    ret.setBaseUrl(site.getBaseUrl());
    ret.setDefaultFileExtention(site.getDefaultFileExtension());
    ret.setCanonical(site.isCanonical());
    ret.setCanonicalDist(site.getCanonicalDist());
    ret.setCanonicalReplace(site.isCanonicalReplace());
    ret.setPageBasedSite(site.isPageBased());
    ret.setDefaultDocument(site.getDefaultDocument());
    ret.setFolderRoot(site.getFolderRoot());
    ret.setSiteProtocol(site.getSiteProtocol());
    ret.setOverrideSystemJQuery(site.isOverrideSystemJQuery());
    ret.setOverrideSystemJQueryUI(site.isOverrideSystemJQueryUI());
    ret.setSiteAdditionalHeadContent(site.getSiteAdditionalHeadContent());
    ret.setSiteAfterBodyOpenContent(site.getSiteAfterBodyOpenContent());
    ret.setSiteBeforeBodyCloseContent(site.getSiteBeforeBodyCloseContent());
    if (site.getGUID() != null) {
      ret.setGuid(ApiUtils.convertGuid(site.getGUID()));
    }
    ret.setVirtual(readVirtual(site));
    ret.setManagedNavigation(PSManagedNavSiteHelper.flagForNonVirtual(site));
    if (siteWorkflow != null) {
      ret.setWorkflowName(siteWorkflow.readName(site));
    }
    List<String> assocGaps = new ArrayList<>();
    ret.setAssociatedTemplates(templatesForSite(site, assocGaps));
    if (!assocGaps.isEmpty()) {
      ret.setAssociatedTemplatesGap(assocGaps.get(0));
    }
    return ret;
  }

  /**
   * Read virtual.* into the wire DTO.
   *
   * @param site domain site
   * @return never null
   */
  static VirtualSiteProperties readVirtual(IPSSite site) {
    VirtualSiteProperties v = new VirtualSiteProperties();
    PSVirtualSiteHelper.findProperty(site, PSVirtualSiteHelper.PROP_SOURCE_KIND)
        .ifPresent(v::setSourceKind);
    PSVirtualSiteHelper.findProperty(site, PSVirtualSiteHelper.PROP_ROOT_PATH)
        .ifPresent(v::setRootPath);
    // configFile: expose stored value only (not default) so clients see "unset" vs override
    PSVirtualSiteHelper.findProperty(site, PSVirtualSiteHelper.PROP_CONFIG_FILE)
        .ifPresent(v::setConfigFile);
    PSVirtualSiteHelper.findProperty(site, PSVirtualSiteHelper.PROP_SITE_KEY)
        .ifPresent(v::setSiteKey);
    PSVirtualSiteHelper.findProperty(site, PSVirtualSiteHelper.PROP_REMOTE_URL)
        .ifPresent(v::setRemoteUrl);
    PSVirtualSiteHelper.findProperty(site, PSVirtualSiteHelper.PROP_BRANCH)
        .ifPresent(v::setBranch);
    v.setVirtual(PSVirtualSiteHelper.isVirtual(site));
    return v;
  }

  @Override
  public VirtualSitePreviewStatus getVirtualSitePreviewStatus(String nameOrId) {
    IPSSite site = requireVirtualAdminSite(nameOrId);
    String siteKey = PSVirtualSiteHelper.siteKey(site);
    Path outputRoot = resolveLastOutputRoot(siteKey);
    VirtualSitePreviewStatus status = new VirtualSitePreviewStatus();
    if (outputRoot != null) {
      status.setOutputPath(outputRoot.toAbsolutePath().normalize().toString());
    }
    String home = outputRoot == null ? null : findHomeRelativePath(outputRoot);
    if (home == null) {
      status.setAvailable(false);
      status.setMessage(MISSING_PREVIEW_MESSAGE);
      return status;
    }
    status.setAvailable(true);
    status.setHomePath(home);
    return status;
  }

  @Override
  public VirtualSitePreviewFile previewVirtualSiteFile(String nameOrId, String relativePath) {
    IPSSite site = requireVirtualAdminSite(nameOrId);
    String siteKey = PSVirtualSiteHelper.siteKey(site);
    Path outputRoot = resolveLastOutputRoot(siteKey);
    if (outputRoot == null || !Files.isDirectory(outputRoot)) {
      throw new WebApplicationException(MISSING_PREVIEW_MESSAGE, Response.Status.NOT_FOUND);
    }
    String rel = blankToNull(relativePath);
    if (rel == null) {
      String home = findHomeRelativePath(outputRoot);
      if (home == null) {
        throw new WebApplicationException(MISSING_PREVIEW_MESSAGE, Response.Status.NOT_FOUND);
      }
      rel = home;
    }
    Path file = resolvePreviewFile(outputRoot, rel);
    if (file == null) {
      throw new WebApplicationException(
          "Preview file not found: " + rel, Response.Status.NOT_FOUND);
    }
    try {
      long size = Files.size(file); // codeql[java/path-injection]
      if (size > MAX_PREVIEW_FILE_BYTES) {
        throw new WebApplicationException(
            "Preview file is too large to stream", Response.Status.BAD_REQUEST);
      }
      byte[] bytes = Files.readAllBytes(file); // codeql[java/path-injection]
      return new VirtualSitePreviewFile(mediaTypeFor(file), toWirePath(outputRoot, file), bytes);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IOException e) {
      throw new WebApplicationException(
          "Could not read preview file", Response.Status.NOT_FOUND);
    }
  }

  /**
   * Admin + Virtual Site gate shared by preview status/file (missing output is handled by callers).
   *
   * <p>Preview is last-output based and applies to allow-listed Virtual kinds ({@code
   * git-filesystem}, {@code csv-filesystem}, {@code sql-database}, {@code http-json}, {@code
   * object-storage}, {@code rss-atom}, {@code icalendar}, {@code sitemap-xml}, {@code
   * robots-txt}, {@code llms-txt}, {@code openapi-yaml}, {@code asyncapi-yaml}, {@code
   * graphql-sdl}, and {@code json-schema}), not git-only.
   * {@code rss-atom} streams last-build HTML from a local RSS 2.0 / Atom fixture (or loopback
   * feed); leftover {@code virtual.remoteUrl} is 400. {@code icalendar} streams last-build HTML
   * from a local RFC 5545 fixture; leftover {@code virtual.remoteUrl} is 400 (no CalDAV). {@code
   * sitemap-xml} streams last-build local HTML from a {@code sitemap.xml} fixture; leftover
   * {@code virtual.remoteUrl} and credential properties are 400 (no live crawl). {@code
   * robots-txt} streams last-build local HTML from a {@code robots.txt} fixture; leftover
   * {@code virtual.remoteUrl} and credential properties are 400 (no live crawl). {@code
   * llms-txt} streams last-build local HTML from a {@code llms.txt} fixture; leftover
   * {@code virtual.remoteUrl} and credential properties are 400 (no live HTTP fetch). {@code
   * openapi-yaml} streams last-build local HTML from an OpenAPI 3 YAML fixture; leftover
   * {@code virtual.remoteUrl} and credential properties are 400 (no live spec fetch). {@code
   * asyncapi-yaml} streams last-build local HTML from an AsyncAPI 2/3 YAML fixture; leftover
   * {@code virtual.remoteUrl} and credential properties are 400 (no live spec fetch). {@code
   * graphql-sdl} streams last-build local HTML from a GraphQL SDL fixture; leftover
   * {@code virtual.remoteUrl}, credential properties, and {@code graphql.url} are 400 (no live
   * GraphQL HTTP or introspection). {@code json-schema} streams last-build local HTML from a JSON
   * Schema fixture; leftover {@code virtual.remoteUrl}, credential properties, {@code
   * jsonschema.url}, and remote {@code $ref}/{@code $id} HTTP are 400 (no live HTTP schema fetch).
   * Traditional
   * {@code repository} Sites and unknown {@code virtual.sourceKind} values return 400 via
   * {@link PSVirtualSiteHelper#validate}.
   */
  IPSSite requireVirtualAdminSite(String nameOrId) {
    requireAdmin();
    IPSSite site = requireSite(nameOrId);
    if (!PSVirtualSiteHelper.isVirtual(site)) {
      throw new WebApplicationException(
          "Site '"
              + site.getName()
              + "' is not a Virtual Site (virtual.sourceKind is blank or '"
              + PSVirtualSiteHelper.SOURCE_KIND_REPOSITORY
              + "'). Configure virtual.* properties before previewing.",
          Response.Status.BAD_REQUEST);
    }
    try {
      PSVirtualSiteHelper.validate(site);
    } catch (VirtualSiteException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    }
    return site;
  }

  /**
   * Persist the last successful build output root so preview can reuse {@code result.outputPath}
   * (including custom {@code outputRoot}).
   */
  void recordLastOutputRoot(String siteKey, Path outputRoot) {
    Path pointerDir =
        defaultOutputRootResolver.apply(safePathSegment(siteKey)).resolve("_meta");
    try {
      Path safeOut = requireSafeOutputRoot(outputRoot.toAbsolutePath().normalize());
      Files.createDirectories(pointerDir); // codeql[java/path-injection]
      Files.writeString(
          pointerDir.resolve(LAST_OUTPUT_POINTER_FILE),
          safeOut.toString(),
          StandardCharsets.UTF_8); // codeql[java/path-injection]
    } catch (RuntimeException | IOException e) {
      log.warn(
          "Could not record last Virtual Site output path for site '{}': {}",
          siteKey,
          e.getMessage());
    }
  }

  /**
   * Last recorded output root when the pointer is a safe existing directory; otherwise the default
   * output directory when it exists.
   */
  Path resolveLastOutputRoot(String siteKey) {
    Path defaultRoot =
        requireSafeOutputRoot(defaultOutputRootResolver.apply(safePathSegment(siteKey)));
    Path pointer = defaultRoot.resolve("_meta").resolve(LAST_OUTPUT_POINTER_FILE);
    if (Files.isRegularFile(pointer)) {
      try {
        String raw = Files.readString(pointer, StandardCharsets.UTF_8).trim(); // codeql[java/path-injection]
        if (!raw.isEmpty()) {
          Path candidate = Path.of(raw).toAbsolutePath().normalize();
          if (PSVirtualSiteHelper.isSafeRootPath(candidate) && Files.isDirectory(candidate)) {
            return candidate;
          }
        }
      } catch (RuntimeException | IOException e) {
        log.debug("Ignoring invalid last-output pointer: {}", e.getMessage());
      }
    }
    if (Files.isDirectory(defaultRoot)) {
      return defaultRoot;
    }
    return null;
  }

  static String findHomeRelativePath(Path outputRoot) {
    if (outputRoot == null || !Files.isDirectory(outputRoot)) {
      return null;
    }
    Path root = outputRoot.toAbsolutePath().normalize();
    if (Files.isRegularFile(root.resolve("index.html"))) {
      return "index.html";
    }
    if (Files.isRegularFile(root.resolve("8.2").resolve("index.html"))) {
      return "8.2/index.html";
    }
    try (DirectoryStream<Path> stream = Files.newDirectoryStream(root)) {
      List<Path> dirs = new ArrayList<>();
      for (Path p : stream) {
        if (Files.isDirectory(p)) {
          dirs.add(p);
        }
      }
      dirs.sort(SitesAdaptor::compareHomeCandidateDirectories);
      for (Path dir : dirs) {
        if (isSkippedHomeDirectory(dir)) {
          continue;
        }
        Path idx = dir.resolve("index.html");
        if (Files.isRegularFile(idx)) {
          return toWirePath(root, idx);
        }
      }
      // robots-txt User-agent groups assemble to {version}/{slug}.html (for example
      // 8.2/star-1.html), not index.html. llms-txt markdown list links assemble to
      // {version}/{title}-{order}.html (for example 8.2/Quickstart-1.html). openapi-yaml
      // operations assemble to {version}/{operationId}-{order}.html (for example
      // 8.2/listPets-1.html). asyncapi-yaml operations assemble to
      // {version}/{operationId}-{order}.html (for example 8.2/onLightMeasured-1.html). graphql-sdl
      // Query/Mutation fields assemble to {version}/{field}-{order}.html (for example
      // 8.2/user-1.html). json-schema properties assemble to {version}/{property}-{order}.html
      // (for example 8.2/sku-1.html). A sole HTML page
      // in a version dir is still a last-build home so Preview available=true after Build.
      for (Path dir : dirs) {
        if (isSkippedHomeDirectory(dir)) {
          continue;
        }
        Path sole = soleHtmlFile(dir);
        if (sole != null) {
          return toWirePath(root, sole);
        }
      }
    } catch (IOException e) {
      return null;
    }
    Path soleRoot = soleHtmlFile(root);
    return soleRoot == null ? null : toWirePath(root, soleRoot);
  }

  /**
   * Single {@code *.html} file under {@code dir}, or {@code null} when none or more than one.
   * Portable NIO glob (filename pattern, not a filesystem path join).
   */
  static Path soleHtmlFile(Path dir) {
    if (dir == null || !Files.isDirectory(dir)) {
      return null;
    }
    Path found = null;
    try (DirectoryStream<Path> stream = Files.newDirectoryStream(dir, "*.html")) {
      for (Path p : stream) {
        if (!Files.isRegularFile(p)) {
          continue;
        }
        if (found != null) {
          return null;
        }
        found = p;
      }
    } catch (IOException e) {
      return null;
    }
    return found;
  }

  /** Skip assembler sidecar dirs that are never a product-docs home. */
  static boolean isSkippedHomeDirectory(Path dir) {
    Path name = dir == null ? null : dir.getFileName();
    return name != null && "_meta".equals(name.toString());
  }

  /**
   * Version directories ({@code 8.2}, {@code 10.0}) newest-first; other names last,
   * alphabetically. Avoids lexical {@code 10.0} before {@code 9.0}.
   */
  static int compareHomeCandidateDirectories(Path left, Path right) {
    String a = fileNameOrEmpty(left);
    String b = fileNameOrEmpty(right);
    int[] va = parseDottedVersionParts(a);
    int[] vb = parseDottedVersionParts(b);
    if (va != null && vb != null) {
      int n = Math.max(va.length, vb.length);
      for (int i = 0; i < n; i++) {
        int ai = i < va.length ? va[i] : 0;
        int bi = i < vb.length ? vb[i] : 0;
        int cmp = Integer.compare(bi, ai);
        if (cmp != 0) {
          return cmp;
        }
      }
      return 0;
    }
    if (va != null) {
      return -1;
    }
    if (vb != null) {
      return 1;
    }
    return a.compareTo(b);
  }

  static int[] parseDottedVersionParts(String name) {
    if (name == null || name.isEmpty()) {
      return null;
    }
    String[] bits = name.split("\\.", -1);
    int[] parts = new int[bits.length];
    for (int i = 0; i < bits.length; i++) {
      String bit = bits[i];
      if (bit.isEmpty()) {
        return null;
      }
      for (int c = 0; c < bit.length(); c++) {
        if (!Character.isDigit(bit.charAt(c))) {
          return null;
        }
      }
      try {
        parts[i] = Integer.parseInt(bit);
      } catch (NumberFormatException e) {
        return null;
      }
    }
    return parts;
  }

  private static String fileNameOrEmpty(Path path) {
    if (path == null || path.getFileName() == null) {
      return "";
    }
    return path.getFileName().toString();
  }

  static Path resolvePreviewFile(Path outputRoot, String relativePath) {
    Path root = requireSafeOutputRoot(outputRoot.toAbsolutePath().normalize());
    Path rel = requireSafeRelativePreviewPath(relativePath);
    Path resolved = root.resolve(rel).normalize(); // codeql[java/path-injection]
    if (!resolved.startsWith(root)) {
      throw new WebApplicationException(
          "Preview path is outside the build output", Response.Status.BAD_REQUEST);
    }
    if (Files.isDirectory(resolved)) {
      Path index = resolved.resolve("index.html").normalize(); // codeql[java/path-injection]
      if (!index.startsWith(root) || !Files.isRegularFile(index)) {
        return null;
      }
      return index;
    }
    if (!Files.isRegularFile(resolved)) {
      return null;
    }
    return resolved;
  }

  static Path requireSafeRelativePreviewPath(String relativePath) {
    if (relativePath == null || relativePath.isBlank() || relativePath.indexOf('\0') >= 0) {
      throw new WebApplicationException("Preview path is required", Response.Status.BAD_REQUEST);
    }
    String cleaned = relativePath.trim().replace('\\', '/');
    while (cleaned.startsWith("/")) {
      cleaned = cleaned.substring(1);
    }
    Path path;
    try {
      path = Path.of(cleaned).normalize();
    } catch (InvalidPathException e) {
      throw new WebApplicationException("Preview path is not valid", Response.Status.BAD_REQUEST);
    }
    if (path.isAbsolute()) {
      throw new WebApplicationException(
          "Preview path must be relative", Response.Status.BAD_REQUEST);
    }
    for (Path part : path) {
      String name = part.toString();
      if ("..".equals(name) || name.isEmpty()) {
        throw new WebApplicationException(
            "Preview path must not contain '..'", Response.Status.BAD_REQUEST);
      }
    }
    return path;
  }

  static String toWirePath(Path outputRoot, Path file) {
    Path root = outputRoot.toAbsolutePath().normalize();
    Path resolved = file.toAbsolutePath().normalize();
    Path rel = root.relativize(resolved);
    return rel.toString().replace('\\', '/');
  }

  static String mediaTypeFor(Path file) {
    String name = file.getFileName() != null ? file.getFileName().toString() : "";
    String lower = name.toLowerCase(Locale.ROOT);
    if (lower.endsWith(".html") || lower.endsWith(".htm")) {
      return "text/html; charset=UTF-8";
    }
    if (lower.endsWith(".css")) {
      return "text/css; charset=UTF-8";
    }
    if (lower.endsWith(".js")) {
      return "application/javascript; charset=UTF-8";
    }
    if (lower.endsWith(".json")) {
      return "application/json; charset=UTF-8";
    }
    if (lower.endsWith(".svg")) {
      return "image/svg+xml";
    }
    if (lower.endsWith(".png")) {
      return "image/png";
    }
    if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
      return "image/jpeg";
    }
    if (lower.endsWith(".gif")) {
      return "image/gif";
    }
    if (lower.endsWith(".woff2")) {
      return "font/woff2";
    }
    if (lower.endsWith(".woff")) {
      return "font/woff";
    }
    if (lower.endsWith(".txt")) {
      return "text/plain; charset=UTF-8";
    }
    return "application/octet-stream";
  }

  private void requireAdmin() {
    boolean allowed;
    try {
      allowed = adminChecker.getAsBoolean();
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      log.debug("Admin check failed: {}", e.getMessage());
      throw new WebApplicationException(
          "Admin role required for site write operations", Response.Status.FORBIDDEN);
    }
    if (!allowed) {
      throw new WebApplicationException(
          "Admin role required for site write operations", Response.Status.FORBIDDEN);
    }
  }

  static String normalizeSiteName(String raw) {
    if (StringUtils.isBlank(raw)) {
      throw new WebApplicationException("Site name is required", Response.Status.BAD_REQUEST);
    }
    String name = raw.trim();
    if (name.length() > SITE_NAME_MAX || !SITE_NAME_PATTERN.matcher(name).matches()) {
      throw new WebApplicationException(
          "Invalid site name (letters, digits, space, hyphen, underscore; max 50; start with a letter)",
          Response.Status.BAD_REQUEST);
    }
    return name;
  }

  /**
   * Apply Developer-catalog writable fields. On create, missing optionals stay unset; on update,
   * a non-null field replaces the stored value (empty string clears description, baseUrl, and
   * the additional/after-body-open/before-body-close head/body content fields). Omitted body
   * content is left unchanged so a description or base URL PUT does not wipe it. The jQuery
   * override flags and {@code siteProtocol}/{@code defaultDocument}/{@code defaultFileExtention}
   * apply on update only when the client actually sent them ({@code *Specified} markers, #9407);
   * on create an omitted property keeps the DTO default ({@code https} / {@code index.html}),
   * matching the pre-#9407 create semantics. An explicit blank {@code defaultFileExtention}
   * clears it. The canonical rendering flag applies on update only when the client sent
   * {@code canonical} ({@code canonicalSpecified}, #9851); on create an omitted property keeps
   * the DTO default ({@code true}), matching the other boolean site flags. Markup is stored as
   * text and is not executed here.
   */
  static void applyWritableFields(IPSSite target, Site request, boolean create) {
    if (request.getDescription() != null) {
      target.setDescription(request.getDescription().trim());
    } else if (create) {
      target.setDescription(null);
    }
    if (request.getBaseUrl() != null) {
      target.setBaseUrl(request.getBaseUrl().trim());
    }
    applyBodyContentFields(target, request);
    applyJQueryOverrideFields(target, request, create);
    applyProtocolAndDocumentFields(target, request, create);
    if (request.getFolderRoot() != null) {
      target.setFolderRoot(normalizeFolderRoot(request.getFolderRoot()));
    }
    if (request.isCanonicalSpecified() || create) {
      target.setCanonical(request.isCanonical());
    }
    if (request.isCanonicalDistSpecified()) {
      target.setCanonicalDist(normalizeCanonicalDist(request.getCanonicalDist()));
    }
    if (request.isCanonicalReplaceSpecified()) {
      target.setCanonicalReplace(request.isCanonicalReplace());
    }
    if (request.isPageBasedSiteSpecified()) {
      target.setPageBased(request.isPageBasedSite());
    }
  }

  /** Non-null body-content fields replace the stored markup (trimmed); omitted preserves. */
  private static void applyBodyContentFields(IPSSite target, Site request) {
    if (request.getSiteAdditionalHeadContent() != null) {
      target.setSiteAdditionalHeadContent(request.getSiteAdditionalHeadContent().trim());
    }
    if (request.getSiteAfterBodyOpenContent() != null) {
      target.setSiteAfterBodyOpenContent(request.getSiteAfterBodyOpenContent().trim());
    }
    if (request.getSiteBeforeBodyCloseContent() != null) {
      target.setSiteBeforeBodyCloseContent(request.getSiteBeforeBodyCloseContent().trim());
    }
  }

  /** jQuery override flags apply when specified; on create the DTO default (false) applies. */
  private static void applyJQueryOverrideFields(IPSSite target, Site request, boolean create) {
    if (request.isOverrideSystemJQuerySpecified() || create) {
      target.setOverrideSystemJQuery(request.isOverrideSystemJQuery());
    }
    if (request.isOverrideSystemJQueryUISpecified() || create) {
      target.setOverrideSystemJQueryUI(request.isOverrideSystemJQueryUI());
    }
  }

  /**
   * Protocol/default-document/extension apply when specified (validated); on create an omitted
   * property keeps the DTO default ({@code https} / {@code index.html}), matching the pre-#9407
   * create semantics, while update omission preserves the stored value.
   */
  private static void applyProtocolAndDocumentFields(
      IPSSite target, Site request, boolean create) {
    if (request.isSiteProtocolSpecified()) {
      target.setSiteProtocol(normalizeSiteProtocol(request.getSiteProtocol()));
    } else if (create) {
      target.setSiteProtocol(request.getSiteProtocol());
    }
    if (request.isDefaultDocumentSpecified()) {
      target.setDefaultDocument(normalizeDefaultDocument(request.getDefaultDocument()));
    } else if (create) {
      target.setDefaultDocument(request.getDefaultDocument());
    }
    if (request.isDefaultFileExtentionSpecified()) {
      target.setDefaultFileExtension(
          normalizeDefaultFileExtention(request.getDefaultFileExtention()));
    } else if (create) {
      target.setDefaultFileExtension(request.getDefaultFileExtention());
    }
  }

  /**
   * CMS folder path stored on the site row. Backslashes become {@code /}. The value must start
   * with {@code /} (a leading {@code //} is kept), contain at least one name, and must not contain
   * empty, {@code .}, or {@code ..} segments. This does not create or move the folder.
   */
  static String normalizeFolderRoot(String raw) {
    if (raw == null) {
      throw new WebApplicationException("Folder root is required", Response.Status.BAD_REQUEST);
    }
    String path = raw.trim().replace('\\', '/');
    if (path.isEmpty()) {
      throw new WebApplicationException("Folder root is required", Response.Status.BAD_REQUEST);
    }
    if (path.length() > 1024 || !isSafeFolderRoot(path)) {
      throw new WebApplicationException(
          "Folder root must be a CMS path starting with / and must not contain '.' or '..'"
              + " segments",
          Response.Status.BAD_REQUEST);
    }
    return path;
  }

  private static boolean isSafeFolderRoot(String path) {
    for (int i = 0; i < path.length(); i++) {
      char c = path.charAt(i);
      if (c < 0x20 || c == 0x7f) {
        return false;
      }
    }
    if (!path.startsWith("/")) {
      return false;
    }
    boolean doubled = path.startsWith("//");
    String rest = doubled ? path.substring(2) : path.substring(1);
    if (rest.isEmpty() || rest.endsWith("/")) {
      return false;
    }
    for (String part : rest.split("/", -1)) {
      if (part.isEmpty() || ".".equals(part) || "..".equals(part)) {
        return false;
      }
    }
    return true;
  }

  private void rejectFolderRootConflict(IPSSite found, String normalized) {
    List<IPSSite> all;
    try {
      all = siteManager.findAllSites();
    } catch (RuntimeException e) {
      log.warn("Could not list sites to check folder root: {}", e.getMessage());
      throw new WebApplicationException(
          "Could not verify that the folder root is unique",
          Response.Status.SERVICE_UNAVAILABLE);
    }
    if (all == null) {
      log.warn("Site list was null; refusing to save an unverified folder root");
      throw new WebApplicationException(
          "Could not verify that the folder root is unique",
          Response.Status.SERVICE_UNAVAILABLE);
    }
    for (IPSSite other : all) {
      if (other == null || sameSite(found, other) || StringUtils.isBlank(other.getFolderRoot())) {
        continue;
      }
      String otherPath;
      try {
        otherPath = normalizeFolderRoot(other.getFolderRoot());
      } catch (WebApplicationException ignored) {
        continue;
      }
      if (otherPath.equalsIgnoreCase(normalized)) {
        throw new WebApplicationException(
            "Folder root is already used by another site", Response.Status.CONFLICT);
      }
    }
  }

  private static boolean sameSite(IPSSite left, IPSSite right) {
    if (left.getGUID() != null && left.getGUID().equals(right.getGUID())) {
      return true;
    }
    return left.getName() != null && left.getName().equalsIgnoreCase(right.getName());
  }

  /**
   * Canonical URL destination is only {@code pages} or {@code sections}. Blank and any other value
   * are rejected; the stored value is the lowercase token.
   */
  static String normalizeCanonicalDist(String raw) {
    if (StringUtils.isBlank(raw)) {
      throw new WebApplicationException(
          "canonicalDist must be pages or sections", Response.Status.BAD_REQUEST);
    }
    String value = raw.trim().toLowerCase(Locale.ROOT);
    if (!"pages".equals(value) && !"sections".equals(value)) {
      throw new WebApplicationException(
          "canonicalDist must be pages or sections", Response.Status.BAD_REQUEST);
    }
    return value;
  }

  /**
   * Site protocol is only {@code http} or {@code https} (the documented canonical-tag values).
   * Blank and any other value are rejected; the stored value is the lowercase token (#9407).
   */
  static String normalizeSiteProtocol(String raw) {
    if (StringUtils.isBlank(raw)) {
      throw new WebApplicationException(
          "siteProtocol must be http or https", Response.Status.BAD_REQUEST);
    }
    String value = raw.trim().toLowerCase(Locale.ROOT);
    if (!"http".equals(value) && !"https".equals(value)) {
      throw new WebApplicationException(
          "siteProtocol must be http or https", Response.Status.BAD_REQUEST);
    }
    return value;
  }

  /**
   * Default document is a single file name such as {@code index.html}. Blank values, path
   * separators, control characters, and dot-only names are rejected so the stored value can
   * never turn into a path when canonical/section URLs are rendered (#9407).
   */
  static String normalizeDefaultDocument(String raw) {
    if (StringUtils.isBlank(raw)) {
      throw new WebApplicationException(
          "defaultDocument must be a file name such as index.html", Response.Status.BAD_REQUEST);
    }
    String value = raw.trim();
    if (value.length() > 1024
        || value.indexOf('/') >= 0
        || value.indexOf('\\') >= 0
        || ".".equals(value)
        || "..".equals(value)
        || value.startsWith(".")
        || hasControlChar(value)) {
      throw new WebApplicationException(
          "defaultDocument must be a file name such as index.html without path separators",
          Response.Status.BAD_REQUEST);
    }
    return value;
  }

  /**
   * Default file extension is a single alphanumeric token appended after a dot by consumers
   * (for example {@code html}). An explicit blank clears it; a leading dot, separators,
   * whitespace, or any other character is rejected (#9407).
   */
  static String normalizeDefaultFileExtention(String raw) {
    if (raw == null || raw.trim().isEmpty()) {
      return "";
    }
    String value = raw.trim();
    if (!value.matches("[A-Za-z0-9]+")) {
      throw new WebApplicationException(
          "defaultFileExtention must be letters or digits without a leading dot, or blank",
          Response.Status.BAD_REQUEST);
    }
    return value;
  }

  private static boolean hasControlChar(String value) {
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      if (c < 0x20 || c == 0x7f) {
        return true;
      }
    }
    return false;
  }

  /**
   * Production Admin check via {@link IPSUserService}. Used when Spring wires the no-arg ctor and
   * {@link #adminChecker} is the instance method reference.
   */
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

  Path resolveOutputRoot(VirtualSiteBuildRequest request, String siteKey) {
    String override =
        request != null ? blankToNull(request.getOutputRoot()) : null;
    if (override != null) {
      Path path;
      try {
        path = Path.of(override).normalize();
      } catch (InvalidPathException e) {
        throw new WebApplicationException(
            "outputRoot is not a valid filesystem path: '" + override + "'",
            Response.Status.BAD_REQUEST);
      }
      return requireSafeOutputRoot(path);
    }
    return requireSafeOutputRoot(defaultOutputRootResolver.apply(safePathSegment(siteKey)));
  }

  /**
   * Path-injection barrier for Virtual Site build output roots.
   *
   * <p>Rejects empty / {@code .} / remaining {@code ..} name elements after normalize (delegates to
   * {@link PSVirtualSiteHelper#isSafeRootPath(Path)}). Modeled for CodeQL as a {@code
   * path-injection} barrier; callers must not use the input path after a failed check.
   *
   * @param path candidate output root (already normalized preferred)
   * @return the same path after validation
   * @throws WebApplicationException 400 when the path is unsafe
   */
  static Path requireSafeOutputRoot(Path path) {
    if (!PSVirtualSiteHelper.isSafeRootPath(path)) {
      throw new WebApplicationException(
          "outputRoot must be a non-empty path with no '..' segments after normalize. Rejected: '"
              + path
              + "'",
          Response.Status.BAD_REQUEST);
    }
    return path.normalize();
  }

  /**
   * Local discover root, or a Git checkout work tree when {@code virtual.remoteUrl} is set.
   *
   * @param site validated virtual site
   * @return existing or newly fetched tree
   */
  Path resolveDiscoverRoot(IPSSite site) throws VirtualSiteException, IOException {
    if (!PSVirtualSiteHelper.hasRemote(site)) {
      return PSVirtualSiteHelper.resolveDiscoverRoot(site, null);
    }
    Path workBase = defaultCheckoutWorkBase();
    return gitRemoteCheckout.ensureCurrent(site, workBase);
  }

  /**
   * Contained checkout parent: {@code {rxDir}/tmp/virtual-site-checkouts} when the install root is
   * known, else {@code {java.io.tmpdir}/percussion-virtual-site-checkouts}.
   */
  static Path defaultCheckoutWorkBase() {
    try {
      File rx = PSServer.getRxDir();
      if (rx != null) {
        Path base = rx.toPath().normalize();
        if (PSVirtualSiteHelper.isSafeRootPath(base)) {
          return base.resolve("tmp").resolve("virtual-site-checkouts");
        }
      }
    } catch (RuntimeException e) {
      log.debug("PSServer.getRxDir unavailable for virtual checkout work base: {}", e.getMessage());
    }
    return Path.of(System.getProperty("java.io.tmpdir"), "percussion-virtual-site-checkouts");
  }

  /**
   * Default output: {@code {rxDir}/tmp/virtual-sites/{siteKey}} when install root is known, else
   * {@code {java.io.tmpdir}/percussion-virtual-sites/{siteKey}}. Uses portable NIO {@link Path}.
   */
  static Path defaultOutputRootForSiteKey(String siteKey) {
    String key = safePathSegment(siteKey);
    try {
      File rx = PSServer.getRxDir();
      if (rx != null) {
        Path base = rx.toPath().normalize();
        if (PSVirtualSiteHelper.isSafeRootPath(base)) {
          return base.resolve("tmp").resolve("virtual-sites").resolve(key);
        }
      }
    } catch (RuntimeException e) {
      // Fall through to JVM temp — unit tests / early boot may lack install root.
      log.debug("PSServer.getRxDir unavailable for virtual build output: {}", e.getMessage());
    }
    return Path.of(System.getProperty("java.io.tmpdir"), "percussion-virtual-sites", key);
  }

  static VirtualSiteBuildResult toWireResult(
      String siteName, String siteKey, PSVirtualSiteBuildResult built) {
    VirtualSiteBuildResult dto = new VirtualSiteBuildResult();
    dto.setSiteName(siteName);
    dto.setSiteKey(siteKey);
    if (built.outputRoot() != null) {
      dto.setOutputPath(built.outputRoot().toAbsolutePath().normalize().toString());
    }
    dto.setPagesWritten(built.pageCount());
    List<String> problems = built.linkProblems();
    dto.setLinkProblemCount(problems.size());
    dto.setHasLinkProblems(!problems.isEmpty());
    dto.setLinkProblems(truncate(problems, MAX_RESULT_LINES));
    dto.setWrittenFiles(truncate(built.writtenFiles(), MAX_RESULT_LINES));
    return dto;
  }

  static VirtualSitePublishResult toWirePublishResult(
      String siteName,
      String siteKey,
      VirtualSiteBuildResult built,
      Path publishRoot,
      int filesCopied) {
    VirtualSitePublishResult dto = new VirtualSitePublishResult();
    dto.setSiteName(siteName);
    dto.setSiteKey(siteKey);
    if (publishRoot != null) {
      dto.setPublishPath(publishRoot.toAbsolutePath().normalize().toString());
    }
    if (built != null) {
      if (built.getOutputPath() != null) {
        dto.setBuildOutputPath(built.getOutputPath());
      }
      dto.setPagesWritten(built.getPagesWritten());
      dto.setLinkProblemCount(built.getLinkProblemCount());
      dto.setHasLinkProblems(built.getHasLinkProblems());
      dto.setLinkProblems(built.getLinkProblems());
    }
    dto.setFilesCopied(Math.max(filesCopied, 0));
    return dto;
  }

  private static List<String> truncate(List<String> lines, int max) {
    if (lines == null || lines.isEmpty()) {
      return new ArrayList<>();
    }
    if (lines.size() <= max) {
      return new ArrayList<>(lines);
    }
    List<String> out = new ArrayList<>(lines.subList(0, max));
    out.add("… truncated " + (lines.size() - max) + " more line(s); see link-report.txt / output");
    return out;
  }

  /** Sanitize siteKey for use as a single path segment (no separators / traversal). */
  static String safePathSegment(String siteKey) {
    String raw = StringUtils.isBlank(siteKey) ? "default" : siteKey.trim();
    StringBuilder sb = new StringBuilder(raw.length());
    for (int i = 0; i < raw.length(); i++) {
      char c = raw.charAt(i);
      if (c == '/' || c == '\\' || c == ':' || c == 0) {
        sb.append('_');
      } else {
        sb.append(c);
      }
    }
    String cleaned = sb.toString();
    if ("..".equals(cleaned) || ".".equals(cleaned) || cleaned.isEmpty()) {
      return "default";
    }
    return cleaned;
  }

  /**
   * Templates publishing through {@code site}, from {@code
   * IPSSiteManager.findSiteTemplatesAssociations} (same source as the template-side read path).
   * A {@code null} siteManager or load failure yields an empty list so detail reads stay green.
   */
  private List<NamedObjectRef> templatesForSite(IPSSite site, List<String> gaps) {
    List<NamedObjectRef> out = new ArrayList<>();
    if (site == null || site.getGUID() == null || siteManager == null) {
      return out;
    }
    IPSAssemblyService asm = null;
    try {
      asm = assemblyService();
    } catch (WebApplicationException e) {
      log.debug("Template catalog unavailable; site associations list guids only");
    }
    try {
      Map<PSPair<IPSGuid, String>, Collection<IPSGuid>> assoc =
          siteManager.findSiteTemplatesAssociations();
      if (assoc == null) {
        return out;
      }
      for (Map.Entry<PSPair<IPSGuid, String>, Collection<IPSGuid>> entry : assoc.entrySet()) {
        if (entry == null || entry.getKey() == null || entry.getValue() == null) {
          continue;
        }
        if (!sameSiteGuid(entry.getKey().getFirst(), site.getGUID())) {
          continue;
        }
        for (IPSGuid templateGuid : entry.getValue()) {
          if (templateGuid != null) {
            out.add(toTemplateRef(templateGuid, asm));
          }
        }
      }
    } catch (Exception e) {
      log.warn("Could not load template associations for site {}", site.getName(), e);
      if (gaps != null) {
        gaps.add(
            "Could not load template associations; listed templates may be incomplete");
      }
    }
    return out;
  }

  /**
   * Replace the site's template/publishing associations (AS-04, site side). Present list fully
   * replaces (empty clears). Unknown template refs are 404; every ref is resolved before the
   * site's set is touched so a 404 is a no-op. The caller persists the modifiable site.
   */
  private static Map<Integer, IPSAssemblyTemplate> resolveDesiredTemplates(
      IPSAssemblyService asm, List<NamedObjectRef> refs) {
    Map<Integer, IPSAssemblyTemplate> desired = new LinkedHashMap<>();
    int i = 0;
    for (NamedObjectRef ref : refs) {
      if (ref == null) {
        throw new IllegalArgumentException("associatedTemplates[" + i + "] is null");
      }
      IPSAssemblyTemplate template =
          resolveAssociatedTemplate(asm, ref, "associatedTemplates[" + i + "]");
      if (template != null && template.getGUID() != null) {
        desired.put(template.getGUID().getUUID(), template);
      }
      i++;
    }
    return desired;
  }

  private static IPSAssemblyTemplate resolveAssociatedTemplate(
      IPSAssemblyService asm, NamedObjectRef ref, String field) {
    if (ref.getGuid() != null) {
      IPSGuid guid = templateGuidFromRestGuid(ref.getGuid(), field);
      if (guid != null) {
        try {
          return asm.loadTemplate(guid, true);
        } catch (Exception e) {
          throw new WebApplicationException(field + " template not found", 404);
        }
      }
    }
    if (StringUtils.isNotBlank(ref.getName())) {
      String want = ref.getName().trim();
      if (want.contains("*")) {
        throw new IllegalArgumentException(field + " must not contain wildcards");
      }
      try {
        IPSAssemblyTemplate found = asm.findTemplateByName(want);
        if (found == null) {
          throw new WebApplicationException(field + " template not found: " + want, 404);
        }
        return found;
      } catch (WebApplicationException e) {
        throw e;
      } catch (Exception e) {
        throw new WebApplicationException(field + " template not found: " + want, 404);
      }
    }
    throw new IllegalArgumentException(field + " requires name or guid");
  }

  private static IPSGuid templateGuidFromRestGuid(Guid guid, String field) {
    if (guid == null) {
      return null;
    }
    if (StringUtils.isNotBlank(guid.getStringValue())) {
      try {
        return ApiUtils.convertGuid(guid);
      } catch (RuntimeException e) {
        throw new IllegalArgumentException(field + " invalid guid", e);
      }
    }
    if (guid.getUuid() > 0) {
      return new PSGuid(PSTypeEnum.TEMPLATE, guid.getUuid());
    }
    return null;
  }

  private static NamedObjectRef toTemplateRef(IPSGuid templateGuid, IPSAssemblyService asm) {
    NamedObjectRef ref = new NamedObjectRef();
    String name = null;
    if (asm != null && templateGuid != null) {
      try {
        IPSAssemblyTemplate template = asm.loadTemplate(templateGuid, false);
        if (template != null) {
          name = template.getName();
        }
      } catch (Exception e) {
        log.debug("Could not resolve template name for {}", templateGuid);
      }
    }
    if (StringUtils.isBlank(name)) {
      name = templateGuid != null ? String.valueOf(templateGuid.getUUID()) : null;
    }
    try {
      ref.setGuid(ApiUtils.convertGuid(templateGuid));
    } catch (Exception ignore) {
      // optional
    }
    ref.setName(name);
    return ref;
  }

  private static boolean sameSiteGuid(IPSGuid a, IPSGuid b) {
    if (a == null || b == null) {
      return false;
    }
    if (a.equals(b)) {
      return true;
    }
    if (a.longValue() == b.longValue()) {
      return true;
    }
    return a.getUUID() == b.getUUID();
  }

  private IPSSite requireSite(String nameOrId) {
    if (StringUtils.isBlank(nameOrId)) {
      throw new WebApplicationException("nameOrId is required", Response.Status.BAD_REQUEST);
    }
    String key = nameOrId.trim();
    IPSSite site = siteManager.findSite(key);
    if (site != null) {
      return site;
    }
    try {
      site = siteManager.findSite(new PSGuid(key));
    } catch (RuntimeException e) {
      site = null;
    }
    if (site == null) {
      throw new WebApplicationException("Site not found: " + nameOrId, Response.Status.NOT_FOUND);
    }
    return site;
  }

  private IPSSite loadModifiable(IPSSite found) throws PSNotFoundException {
    if (found.getGUID() != null) {
      return siteManager.loadSiteModifiable(found.getGUID());
    }
    return siteManager.loadSiteModifiable(found.getName());
  }

  /**
   * Resolve context for new virtual.* properties: reuse existing property context when present,
   * else Preview (or first available publishing context).
   */
  IPSGuid resolvePropertyContext(PSSite site) throws PSNotFoundException {
    Optional<IPSGuid> existing =
        PSVirtualSiteHelper.findPropertyContext(site, PSVirtualSiteHelper.PROP_SOURCE_KIND);
    if (existing.isEmpty()) {
      existing =
          PSVirtualSiteHelper.findPropertyContext(site, PSVirtualSiteHelper.PROP_ROOT_PATH);
    }
    if (existing.isPresent()) {
      return existing.get();
    }
    try {
      IPSPublishingContext preview = siteManager.loadContext(DEFAULT_PROPERTY_CONTEXT);
      if (preview != null && preview.getGUID() != null) {
        return preview.getGUID();
      }
    } catch (PSNotFoundException e) {
      log.debug("Preview publishing context not found; falling back to first context");
    }
    List<IPSPublishingContext> contexts = siteManager.findAllContexts();
    if (contexts == null || contexts.isEmpty()) {
      throw new WebApplicationException(
          "No publishing context available to store virtual site properties",
          Response.Status.INTERNAL_SERVER_ERROR);
    }
    return contexts.get(0).getGUID();
  }

  private static String blankToNull(String value) {
    return StringUtils.isBlank(value) ? null : value.trim();
  }
}
