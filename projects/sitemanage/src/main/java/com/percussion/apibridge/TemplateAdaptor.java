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

// REFACTORED: CP-JAVA11

package com.percussion.apibridge;

import com.intsof.percussioncms.auditlog.codes.AssemblyErrorCodes;
import com.percussion.extension.IPSExtension;
import com.percussion.rest.DesignGap;
import com.percussion.rest.Guid;
import com.percussion.rest.ObjectLockSummary;
import com.percussion.rest.contenttypes.NamedObjectRef;
import com.percussion.rest.templates.ITemplatesAdaptor;
import com.percussion.rest.templates.TemplateBindingSummary;
import com.percussion.rest.templates.TemplateDetail;
import com.percussion.rest.templates.TemplateExport;
import com.percussion.rest.templates.TemplateFilter;
import com.percussion.rest.templates.TemplateSlotSummary;
import com.percussion.rest.templates.TemplateSummary;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.IPSTemplateSlot;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.assembly.PSAssemblyServiceLocator;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.assembly.data.PSTemplateBinding;
import com.percussion.services.catalog.IPSCatalogItem;
import com.percussion.services.catalog.IPSCatalogSummary;
import com.percussion.services.catalog.PSCatalogException;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.catalog.data.PSObjectSummary;
import com.percussion.services.contentmgr.data.PSContentTemplateDesc;
import com.percussion.services.locking.data.PSObjectLock;
import com.percussion.services.locking.data.PSObjectLockSummary;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.contentmgr.IPSContentMgr;
import com.percussion.services.contentmgr.IPSNodeDefinition;
import com.percussion.services.contentmgr.PSContentMgrLocator;
import com.percussion.services.security.IPSAclService;
import com.percussion.services.security.IPSBackEndRoleMgr;
import com.percussion.services.security.PSAclServiceLocator;
import com.percussion.services.security.PSRoleMgrLocator;
import com.percussion.services.security.PSServiceSecurityException;
import com.percussion.services.security.data.PSCommunity;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.services.sitemgr.PSSiteManagerLocator;
import com.percussion.services.utils.xml.PSXmlSerializationHelper;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.utils.types.PSPair;
import com.percussion.utils.xml.PSInvalidXmlException;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.PSErrorsException;
import com.percussion.webservices.assembly.IPSAssemblyDesignWs;
import com.percussion.webservices.assembly.PSAssemblyWsLocator;
import com.percussion.webservices.assembly.data.PSAssemblyTemplateWs;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.content.PSContentWsLocator;
import com.percussion.webservices.system.IPSSystemDesignWs;
import com.percussion.webservices.system.PSSystemWsLocator;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.io.IOException;
import java.net.URI;
import javax.jcr.RepositoryException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.stream.Collectors;

import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.xml.sax.SAXException;

/** Adaptor for managing templates in Percussion CMS. */
@PSSiteManageBean
public class TemplateAdaptor implements ITemplatesAdaptor {

  private static final Logger log = LogManager.getLogger(TemplateAdaptor.class);

  /** Default assembler for Design SPA / REST create (HTML-first, no Widget XML). */
  public static final String DEFAULT_CREATE_ASSEMBLER =
      "Java/global/percussion/assembly/htmlAssembler";

  /**
   * API capability notes shared by every detail payload (not per-template data). Empty after
   * TPL_CONTENT_TYPE_ASSOC shipped (#4461). Slot association names remain a slot-detail gap.
   */
  static final List<DesignGap> TEMPLATE_DESIGN_GAPS = List.of();

  /**
   * Runtime GET gap when {@link IPSContentDesignWs} association load fails. Distinguishes
   * "none" from "errored" (empty list + this code). Not a static capability gap.
   */
  static final String TPL_CT_ASSOC_LOAD = "TPL_CT_ASSOC_LOAD";

  /**
   * Runtime GET gap when site/template publishing-association load fails. Distinguishes
   * "none" from "errored" (empty list + this code). Not a static capability gap.
   */
  static final String TPL_SITE_ASSOC_LOAD = "TPL_SITE_ASSOC_LOAD";

  static final String ADMIN_REQUIRED =
      "Admin role required to lock, save, export, or import assembly templates";

  /** Typical design-session lock duration in minutes ({@link PSObjectLock#LOCK_INTERVAL}). */
  static final long DESIGN_LOCK_MINUTES = PSObjectLock.LOCK_INTERVAL / 60_000L;

  private final IPSAssemblyService asmSvc;
  private final IPSContentWs contentwsService;
  private final IPSAssemblyDesignWs designWs;
  private final IPSSystemDesignWs systemDesign;
  private final IPSContentDesignWs contentDesign;
  private final IPSSiteManager siteManager;
  private final BooleanSupplier adminChecker;

  /**
   * Optional injectable collaborators for {@link #listTemplateSummaries}. Production resolves them
   * lazily through the standard service locators; tests inject mocks through the package-visible
   * setters below.
   */
  private IPSAclService aclService;
  private IPSBackEndRoleMgr roleManager;
  private IPSContentMgr contentManager;

  void setAclService(IPSAclService aclService) {
    this.aclService = aclService;
  }

  void setRoleManager(IPSBackEndRoleMgr roleManager) {
    this.roleManager = roleManager;
  }

  void setContentManager(IPSContentMgr contentManager) {
    this.contentManager = contentManager;
  }

  /**
   * Injected by Spring in production ({@code required} so a missing bean fails at context load).
   * Unused when {@link #adminChecker} is overridden in tests.
   */
  @Autowired
  private IPSUserService userService;

  public TemplateAdaptor() {
    this(
        PSAssemblyServiceLocator.getAssemblyService(),
        PSContentWsLocator.getContentWebservice(),
        PSAssemblyWsLocator.getAssemblyDesignWebservice(),
        PSSystemWsLocator.getSystemDesignWebservice(),
        PSContentWsLocator.getContentDesignWebservice(),
        PSSiteManagerLocator.getSiteManager(),
        null);
  }

  /** Package-visible for unit tests that inject a fake assembly service. */
  TemplateAdaptor(IPSAssemblyService asmSvc, IPSContentWs contentwsService) {
    this(asmSvc, contentwsService, null, null, () -> true);
  }

  /**
   * Package-visible for export and import tests that inject assembly design WS and an Admin gate.
   * {@code null} adminChecker uses {@link #isCurrentUserAdmin()}.
   */
  TemplateAdaptor(
      IPSAssemblyService asmSvc,
      IPSContentWs contentwsService,
      IPSAssemblyDesignWs designWs,
      BooleanSupplier adminChecker) {
    this(asmSvc, contentwsService, designWs, null, adminChecker);
  }

  /**
   * Package-visible for lock / PUT tests that inject design WS, lock service, and an Admin gate.
   */
  TemplateAdaptor(
      IPSAssemblyService asmSvc,
      IPSContentWs contentwsService,
      IPSAssemblyDesignWs designWs,
      IPSSystemDesignWs systemDesign,
      BooleanSupplier adminChecker) {
    this(asmSvc, contentwsService, designWs, systemDesign, null, adminChecker);
  }

  /**
   * Package-visible for content-type association tests that inject {@link IPSContentDesignWs}.
   */
  TemplateAdaptor(
      IPSAssemblyService asmSvc,
      IPSContentWs contentwsService,
      IPSAssemblyDesignWs designWs,
      IPSSystemDesignWs systemDesign,
      IPSContentDesignWs contentDesign,
      BooleanSupplier adminChecker) {
    this(asmSvc, contentwsService, designWs, systemDesign, contentDesign, null, adminChecker);
  }

  /**
   * Package-visible for site-association tests that inject {@link IPSSiteManager}.
   * A {@code null} siteManager disables site lookup (empty list, no gap) so existing
   * content-type-only tests keep their wiring.
   */
  TemplateAdaptor(
      IPSAssemblyService asmSvc,
      IPSContentWs contentwsService,
      IPSAssemblyDesignWs designWs,
      IPSSystemDesignWs systemDesign,
      IPSContentDesignWs contentDesign,
      IPSSiteManager siteManager,
      BooleanSupplier adminChecker) {
    this.asmSvc = asmSvc;
    this.contentwsService = contentwsService;
    this.designWs = designWs;
    this.systemDesign = systemDesign;
    this.contentDesign = contentDesign;
    this.siteManager = siteManager;
    this.adminChecker = adminChecker != null ? adminChecker : this::isCurrentUserAdmin;
  }

  @Override
  public List<TemplateSummary> listAllTemplateSummaries(URI baseUri) {
    try {
      var summaries = asmSvc.getSummaries(PSTypeEnum.TEMPLATE);
      return summaries.stream().map(ApiUtils::convertTemplateSummary).collect(Collectors.toList());
    } catch (PSCatalogException e) {
      throw new WebApplicationException(e, 500);
    } catch (PSNotFoundException e) {
      throw new WebApplicationException("Not Found", 404);
    }
  }

  /**
   * AS-10 legacy-variant read surface (#7494, parent #1690).
   *
   * <p>Full-template search (not catalog summaries — {@code IPSCatalogSummary} carries no
   * variant state), filtered to {@code IPSAssemblyTemplate#isVariant}. Row converter stamps
   * {@code variant=true} on every summary.
   */
  @Override
  public List<TemplateSummary> listVariantTemplateSummaries(URI baseUri) {
    try {
      var templates = asmSvc.findTemplates(null, null, null, null, null, null, null);
      if (templates == null) {
        return List.of();
      }
      return templates.stream()
          .filter(IPSAssemblyTemplate::isVariant)
          .map(ApiUtils::convertTemplateSummary)
          .collect(Collectors.toList());
    } catch (PSAssemblyException e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @Override
  public TemplateDetail getTemplate(URI baseUri, String idOrName) {
    // baseUri reserved for HATEOAS link building
    if (StringUtils.isBlank(idOrName)) {
      return null;
    }
    try {
      IPSAssemblyTemplate t = resolveTemplate(idOrName.trim());
      if (t == null) {
        return null;
      }
      return toDetail(t);
    } catch (PSNotFoundException e) {
      return null;
    } catch (IllegalArgumentException e) {
      // Bad id form — surface as 400 via resource mapping if desired; treat as not found for now
      log.debug("Invalid template idOrName {}: {}", idOrName, e.getMessage());
      return null;
    } catch (Exception e) {
      log.error(
          "Failed to load template {} ({}): {}",
          idOrName,
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @Override
  public TemplateDetail updateTemplate(URI baseUri, String idOrName, TemplateDetail body) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    if (body == null) {
      throw new IllegalArgumentException("body is required");
    }
    requireSessionUserForDesignWrite();
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    try {
      IPSAssemblyTemplate current = resolveTemplate(trimmed);
      if (current == null || current.getGUID() == null) {
        return null;
      }
      requireHeldLock(current.getGUID(), "Could not save template");
      List<NamedObjectRef> assoc = body.getAssociatedContentTypes();
      if (assoc != null) {
        // Validate names/guids before mutating or saveTemplate so a 400 unknown
        // type is a no-op (label/source/bindings/slots must not persist).
        validateAssociatedContentTypes(assoc);
      }
      List<NamedObjectRef> sites = body.getAssociatedSites();
      if (sites != null) {
        // Validate site refs before mutating so a 404 unknown site is a no-op
        // (same atomicity contract as unknown content types above).
        validateAssociatedSites(sites);
      }
      applyMutableTemplateUpdates(current, body);
      // Persist through the assembly catalog (same path as pre-lock PUT). Design-WS
      // save replaces Hibernate orphan collections. Lock is checked above and not
      // released here — clients call POST .../unlock.
      asmSvc.saveTemplate(current);
      if (assoc != null) {
        replaceAssociatedContentTypes(current.getGUID(), assoc);
      }
      if (sites != null) {
        replaceAssociatedSites(current, sites);
      }
      IPSAssemblyTemplate reloaded = resolveTemplate(trimmed);
      return reloaded != null ? toDetail(reloaded) : toDetail(current);
    } catch (IllegalArgumentException | IllegalStateException | WebApplicationException e) {
      throw e;
    } catch (PSErrorResultsException e) {
      throw new WebApplicationException(
          "Could not save template; design lock required or held by another user", 409);
    } catch (PSErrorsException e) {
      if (isLockFailure(e)) {
        throw new WebApplicationException(
            "Could not save template; design lock required or held by another user", 409);
      }
      log.error("Failed to save template {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to save template", e);
    } catch (PSAssemblyException e) {
      log.error("Failed to save template {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to save template", e);
    } catch (Exception e) {
      log.error(
          "Failed to update template {} ({}): {}",
          idOrName,
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new IllegalStateException("Failed to update template", e);
    }
  }

  @Override
  public ObjectLockSummary lockTemplate(URI baseUri, String idOrName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    requireSessionUserForDesignWrite();
    if (designWs == null) {
      throw new IllegalStateException("assembly design WS is not configured");
    }
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    try {
      IPSAssemblyTemplate current = resolveTemplate(trimmed);
      if (current == null || current.getGUID() == null) {
        return null;
      }
      if (isLockedByOtherUser(current.getGUID())) {
        throw new WebApplicationException(
            "Could not acquire design lock for template; locked by another user", 409);
      }
      boolean overrideOwn = isHeldByCurrentUser(current.getGUID());
      List<PSAssemblyTemplateWs> lockedList =
          designWs.loadAssemblyTemplates(
              List.of(current.getGUID()),
              true,
              overrideOwn,
              currentSession(),
              currentUser());
      PSAssemblyTemplateWs locked =
          lockedList == null || lockedList.isEmpty() ? null : lockedList.get(0);
      if (locked == null || locked.getTemplate() == null || locked.getGUID() == null) {
        throw new WebApplicationException(
            "Could not acquire design lock for template; locked by another user", 409);
      }
      return toLockSummary(
          currentSession(), currentUser(), remainingLockMinutes(locked.getGUID()));
    } catch (IllegalArgumentException | IllegalStateException | WebApplicationException e) {
      throw e;
    } catch (PSErrorResultsException e) {
      throw new WebApplicationException(
          "Could not acquire design lock for template; locked by another user", 409);
    } catch (Exception e) {
      log.error("Failed to lock template {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to lock template", e);
    }
  }

  @Override
  public Boolean unlockTemplate(URI baseUri, String idOrName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    requireSessionUserForDesignWrite();
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    if (systemDesign == null) {
      throw new IllegalStateException(
          "Could not release template design session; design service unavailable");
    }
    try {
      IPSAssemblyTemplate current = resolveTemplate(trimmed);
      if (current == null || current.getGUID() == null) {
        return null;
      }
      requireNotLockedByOther(current.getGUID(), "Could not release design lock for template");
      systemDesign.releaseLocks(
          Collections.singletonList(current.getGUID()), currentSession(), currentUser());
      return Boolean.TRUE;
    } catch (IllegalArgumentException | IllegalStateException | WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to unlock template {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to unlock template", e);
    }
  }

  @Override
  public TemplateDetail createTemplate(URI baseUri, TemplateDetail body) {
    if (body == null) {
      throw new IllegalArgumentException("body is required");
    }
    String name = validateCreateName(body.getName());
    if (templateNameExists(name)) {
      throw new IllegalArgumentException("template name already exists: " + name);
    }
    String assembler = resolveCreateAssembler(body.getAssembler());
    String label = resolveCreateLabel(body.getLabel(), name);
    List<NamedObjectRef> associatedContentTypes = body.getAssociatedContentTypes();
    try {
      // Validate property enums/GUIDs and association refs before creating the template.
      AssemblyPropertyValues props = parseAssemblyProperties(body);
      if (associatedContentTypes != null) {
        validateAssociatedContentTypes(associatedContentTypes);
      }
      IPSAssemblyTemplate t = asmSvc.createTemplate();
      populateNewTemplate(t, body, name, label, assembler, props);
      asmSvc.saveTemplate(t);
      saveAssociatedContentTypesOrRollback(t, name, associatedContentTypes);
      IPSAssemblyTemplate reloaded = resolveTemplate(name);
      return reloaded != null ? toDetail(reloaded) : toDetail(t);
    } catch (IllegalArgumentException | IllegalStateException | WebApplicationException e) {
      throw e;
    } catch (PSAssemblyException e) {
      throw mapCreateAssemblyFailure(name, e);
    } catch (Exception e) {
      log.error(
          "Failed to create template {} ({}): {}",
          name,
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new IllegalStateException("Failed to create template", e);
    }
  }

  @Override
  public TemplateDetail copyTemplate(URI baseUri, String idOrName, String newName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    String name = validateCreateName(newName);
    requireSessionUserForDesignWrite();
    try {
      IPSAssemblyTemplate source = resolveTemplate(trimmed);
      if (source == null) {
        return null;
      }
      if (templateNameExists(name)) {
        throw new WebApplicationException("Template already exists: " + name, 409);
      }
      IPSAssemblyTemplate copy = asmSvc.createTemplate();
      copyTemplateFields(source, copy, name);
      asmSvc.saveTemplate(copy);
      try {
        copyAssociatedContentTypes(source, copy);
      } catch (RuntimeException assocErr) {
        rollbackCopiedTemplate(copy, name, assocErr);
        throw assocErr;
      }
      IPSAssemblyTemplate reloaded = null;
      try {
        reloaded = resolveTemplate(name);
      } catch (Exception reloadErr) {
        log.warn(
            "Copied template {} from {} but reload failed; returning in-hand detail: {}",
            name,
            trimmed,
            reloadErr.getMessage());
      }
      return reloaded != null ? toDetail(reloaded) : toDetail(copy);
    } catch (WebApplicationException | IllegalArgumentException | IllegalStateException e) {
      throw e;
    } catch (PSAssemblyException e) {
      if (templatePresent(name)) {
        throw new WebApplicationException("Template already exists: " + name, 409);
      }
      log.error("Failed to copy template {} to {}: {}", idOrName, name, e.getMessage(), e);
      throw new IllegalStateException("Failed to copy template", e);
    } catch (Exception e) {
      log.error(
          "Failed to copy template {} to {} ({}): {}",
          idOrName,
          name,
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new IllegalStateException("Failed to copy template", e);
    }
  }

  /**
   * Copy every design field from the source template onto the newly created template. Vectors,
   * bindings, and slots are copied into fresh instances so the source is never mutated.
   */
  private static void copyTemplateFields(
      IPSAssemblyTemplate source, IPSAssemblyTemplate copy, String newName) {
    copy.setName(newName);
    String sourceName = StringUtils.defaultString(source.getName());
    String sourceLabel = StringUtils.defaultString(source.getLabel());
    if (StringUtils.isBlank(sourceLabel) || sourceLabel.equalsIgnoreCase(sourceName)) {
      copy.setLabel(newName);
    } else {
      copy.setLabel(source.getLabel());
    }
    copy.setDescription(source.getDescription());
    String sourceAssembler = source.getAssembler();
    if (StringUtils.isNotBlank(sourceAssembler)) {
      copy.setAssembler(sourceAssembler.trim());
    } else {
      copy.setAssembler(
          source.isVariant() ? IPSExtension.LEGACY_ASSEMBLER : DEFAULT_CREATE_ASSEMBLER);
    }
    copy.setAssemblyUrl(source.getAssemblyUrl());
    copy.setStyleSheetPath(source.getStyleSheetPath());
    copy.setTemplate(source.getTemplate());
    if (source.getTemplateType() != null) {
      copy.setTemplateType(source.getTemplateType());
    }
    if (source.getOutputFormat() != null) {
      copy.setOutputFormat(source.getOutputFormat());
    }
    if (source.getActiveAssemblyType() != null) {
      copy.setActiveAssemblyType(source.getActiveAssemblyType());
    }
    if (source.getPublishWhen() != null) {
      copy.setPublishWhen(source.getPublishWhen());
    }
    if (source.getGlobalTemplateUsage() != null) {
      copy.setGlobalTemplateUsage(source.getGlobalTemplateUsage());
    }
    copy.setGlobalTemplate(source.getGlobalTemplate());
    copy.setMimeType(source.getMimeType());
    copy.setCharset(source.getCharset());
    copy.setLocationPrefix(source.getLocationPrefix());
    copy.setLocationSuffix(source.getLocationSuffix());
    copy.setBindings(copyBindings(source.getBindings()));
    Set<IPSTemplateSlot> sourceSlots = source.getSlots();
    copy.setSlots(sourceSlots == null ? new HashSet<>() : new HashSet<>(sourceSlots));
  }

  private static List<PSTemplateBinding> copyBindings(List<PSTemplateBinding> source) {
    List<PSTemplateBinding> copies = new ArrayList<>();
    if (source == null) {
      return copies;
    }
    for (PSTemplateBinding binding : source) {
      if (binding == null) {
        continue;
      }
      copies.add(
          new PSTemplateBinding(
              binding.getExecutionOrder(), binding.getVariable(), binding.getExpression()));
    }
    return copies;
  }

  /**
   * Best-effort rollback for a failed association copy: unlink any content types already linked to
   * the freshly saved copy (so deleteTemplate is not blocked and no dangling references remain),
   * then delete the copy so it does not linger half-created and block a retry with the same name.
   */
  private void rollbackCopiedTemplate(
      IPSAssemblyTemplate copy, String name, RuntimeException assocErr) {
    if (copy == null || copy.getGUID() == null) {
      return;
    }
    unlinkCopiedContentTypes(copy.getGUID(), name);
    try {
      asmSvc.deleteTemplate(copy.getGUID());
    } catch (Exception rollbackErr) {
      log.error(
          "Failed to roll back copied template {} after association save failure ({}): {}",
          name,
          assocErr.getMessage(),
          rollbackErr.getMessage(),
          rollbackErr);
    }
  }

  /**
   * Best-effort unlink of content-type associations added to a partially copied template. Each
   * content type is isolated so one locked/unresolvable type cannot skip cleanup of the others.
   */
  private void unlinkCopiedContentTypes(IPSGuid copyGuid, String name) {
    if (contentDesign == null || copyGuid == null) {
      return;
    }
    Map<Integer, IPSGuid> linked;
    try {
      linked = associatedContentTypeGuids(copyGuid);
    } catch (Exception loadErr) {
      log.warn(
          "Failed to load content-type associations while rolling back copied template {}: {}",
          name,
          loadErr.getMessage());
      return;
    }
    for (IPSGuid ctGuid : linked.values()) {
      if (ctGuid == null) {
        continue;
      }
      try {
        removeTemplateFromContentType(ctGuid, copyGuid);
      } catch (Exception unlinkErr) {
        log.warn(
            "Failed to unlink copied template {} from content type {} during rollback: {}",
            name,
            ctGuid,
            unlinkErr.getMessage());
      }
    }
  }

  /**
   * Copy source content-type associations (when the content design service is wired) onto the new
   * template. Works on catalog/persistable content-type GUIDs directly so copy never round-trips
   * through REST Guid parsing. Associated sites are publishing usage and are deliberately not
   * copied.
   */
  private void copyAssociatedContentTypes(IPSAssemblyTemplate source, IPSAssemblyTemplate copy) {
    if (contentDesign == null
        || source == null
        || copy == null
        || source.getGUID() == null
        || copy.getGUID() == null) {
      return;
    }
    Map<Integer, IPSGuid> sourceAssociations = associatedContentTypeGuids(source.getGUID());
    if (sourceAssociations.isEmpty()) {
      return;
    }
    Set<Integer> existing = associatedContentTypeGuids(copy.getGUID()).keySet();
    for (Map.Entry<Integer, IPSGuid> assoc : sourceAssociations.entrySet()) {
      if (!existing.contains(assoc.getKey())) {
        addTemplateToContentType(assoc.getValue(), copy.getGUID());
      }
    }
  }

  /**
   * Resolves the assembler for a new template: the trimmed request value when provided, otherwise
   * {@link #DEFAULT_CREATE_ASSEMBLER}. Package-visible for unit tests of the extracted logic.
   */
  static String resolveCreateAssembler(String rawAssembler) {
    String assembler =
        StringUtils.isNotBlank(rawAssembler) ? rawAssembler.trim() : DEFAULT_CREATE_ASSEMBLER;
    if (StringUtils.isBlank(assembler)) {
      throw new IllegalArgumentException("assembler must not be blank when provided");
    }
    return assembler;
  }

  /**
   * Resolves the label for a new template: the trimmed request value when provided, otherwise the
   * validated template {@code name}. Package-visible for unit tests of the extracted logic.
   */
  static String resolveCreateLabel(String rawLabel, String name) {
    return StringUtils.isNotBlank(rawLabel) ? rawLabel.trim() : name;
  }

  /** Applies the create-time field defaults and request values to a freshly created template. */
  private void populateNewTemplate(
      IPSAssemblyTemplate t,
      TemplateDetail body,
      String name,
      String label,
      String assembler,
      AssemblyPropertyValues props)
      throws PSAssemblyException {
    t.setName(name);
    t.setLabel(label);
    if (body.getDescription() != null) {
      t.setDescription(body.getDescription());
    }
    t.setAssembler(assembler);
    t.setMimeType("text/html");
    t.setOutputFormat(IPSAssemblyTemplate.OutputFormat.Snippet);
    t.setTemplateType(IPSAssemblyTemplate.TemplateType.Shared);
    applyAssemblyProperties(t, props, true);
    if (body.getTemplateSource() != null) {
      t.setTemplate(body.getTemplateSource());
    } else {
      t.setTemplate("");
    }
    if (body.getBindings() != null) {
      t.setBindings(toBindings(body.getBindings()));
    }
    if (body.getSlots() != null) {
      t.setSlots(toSlots(body.getSlots()));
    }
  }

  /**
   * Persists content-type associations for a just-saved template. On failure, rolls back any links
   * already written and deletes the saved template so a failed association write never leaves an
   * orphan that blocks a create retry, then rethrows the association failure.
   */
  private void saveAssociatedContentTypesOrRollback(
      IPSAssemblyTemplate t, String name, List<NamedObjectRef> associatedContentTypes) {
    if (associatedContentTypes == null || associatedContentTypes.isEmpty()) {
      return;
    }
    try {
      replaceAssociatedContentTypes(t.getGUID(), associatedContentTypes);
    } catch (RuntimeException assocErr) {
      rollbackAssociatedContentTypes(t.getGUID(), associatedContentTypes);
      try {
        asmSvc.deleteTemplate(t.getGUID());
      } catch (Exception rollbackErr) {
        log.error(
            "Failed to roll back template {} after association save failure: {}",
            name,
            rollbackErr.getMessage(),
            rollbackErr);
      }
      throw assocErr;
    }
  }

  /**
   * Maps a create-time {@link PSAssemblyException}: a name that became loadable during the failed
   * save is a concurrent duplicate (400); anything else is a generic create failure.
   */
  private RuntimeException mapCreateAssemblyFailure(String name, PSAssemblyException e) {
    if (templatePresent(name)) {
      return new IllegalArgumentException("template name already exists: " + name, e);
    }
    log.error("Failed to create template {}: {}", name, e.getMessage(), e);
    return new IllegalStateException("Failed to create template", e);
  }

  @Override
  public boolean deleteTemplate(URI baseUri, String idOrName) {
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    try {
      IPSAssemblyTemplate t = resolveTemplate(idOrName.trim());
      if (t == null) {
        return false;
      }
      if (t.getGUID() == null) {
        log.error(
            "Template '{}' loaded without a GUID; refusing delete (corrupt identifier).",
            idOrName);
        throw new IllegalStateException(
            "Template '" + idOrName + "' has no GUID (corrupt identifier); cannot delete");
      }
      asmSvc.deleteTemplate(t.getGUID());
      return true;
    } catch (IllegalArgumentException e) {
      throw e;
    } catch (IllegalStateException e) {
      throw e;
    } catch (PSAssemblyException e) {
      if (e.getErrorCode() == AssemblyErrorCodes.TEMPLATE_MISSING.numericCode()) {
        return false;
      }
      log.error("Failed to delete template {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to delete template", e);
    } catch (Exception e) {
      log.error(
          "Failed to delete template {} ({}): {}",
          idOrName,
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new IllegalStateException("Failed to delete template", e);
    }
  }

  @Override
  public TemplateExport exportTemplate(URI baseUri, String idOrName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      return null;
    }
    if (designWs == null) {
      throw new IllegalStateException("assembly design WS is not configured");
    }
    try {
      PSAssemblyTemplateWs loaded = loadTemplateWsReadOnly(idOrName.trim());
      if (loaded == null || loaded.getTemplate() == null) {
        return null;
      }
      IPSAssemblyTemplate template = loaded.getTemplate();
      TemplateExport exported = new TemplateExport();
      exported.setName(template.getName());
      exported.setXml(toDesignXml(template));
      return exported;
    } catch (PSErrorResultsException e) {
      log.debug("Template export not found {}: {}", idOrName, e.getMessage());
      return null;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalStateException e) {
      throw e;
    } catch (Exception e) {
      log.error(
          "Failed to export template {} ({}): {}",
          idOrName,
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new IllegalStateException("Failed to export template", e);
    }
  }

  @Override
  public TemplateDetail importTemplate(URI baseUri, String xml) {
    requireAdmin();
    requireSessionUserForDesignWrite();
    if (designWs == null) {
      throw new IllegalStateException("assembly design WS is not configured");
    }
    PSAssemblyTemplate parsed = parseDesignXml(xml);
    String name = validateCreateName(parsed.getName());
    assertImportNameUnique(name);
    String session = currentSession();
    String user = currentUser();
    try {
      List<PSAssemblyTemplateWs> created =
          designWs.createAssemblyTemplates(List.of(name), session, user);
      if (created == null || created.isEmpty() || created.get(0) == null) {
        throw new IllegalStateException("Design WS createAssemblyTemplates returned empty");
      }
      PSAssemblyTemplateWs createdWs = created.get(0);
      IPSAssemblyTemplate dest = createdWs.getTemplate();
      if (dest == null || dest.getGUID() == null) {
        throw new IllegalStateException("Design WS createAssemblyTemplates returned no GUID");
      }
      IPSGuid keepGuid = dest.getGUID();
      applyDesignXml(dest, xml, keepGuid);
      dest.setName(name);
      // New object lock is ours; release=true so import does not leave a held lock.
      designWs.saveAssemblyTemplates(List.of(createdWs), true, session, user);
      IPSAssemblyTemplate reloaded = loadImportedReadOnly(name, keepGuid, session, user);
      return reloaded != null ? toDetail(reloaded) : toDetail(dest);
    } catch (WebApplicationException | IllegalStateException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      if (isAlreadyExistsFailure(e)) {
        throw new WebApplicationException("Template already exists: " + name, 409);
      }
      throw e;
    } catch (PSErrorsException e) {
      throw mapImportPersistFailure(name, e);
    } catch (Exception e) {
      if (isAlreadyExistsFailure(e)) {
        throw new WebApplicationException("Template already exists: " + name, 409);
      }
      log.error(
          "Failed to import template {} ({}): {}",
          name,
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new IllegalStateException("Failed to import template", e);
    }
  }

  /**
   * Load one template through {@link IPSAssemblyDesignWs}. Export uses {@code lock=false} so it
   * never steals a Workbench lock. Lock/save uses {@code lock=true}, {@code overrideLock=false}.
   */
  private PSAssemblyTemplateWs loadTemplateWsReadOnly(String idOrName)
      throws PSErrorResultsException {
    return loadTemplateWs(idOrName, false);
  }

  private PSAssemblyTemplateWs loadTemplateWs(String idOrName, boolean lock)
      throws PSErrorResultsException {
    String session = currentSession();
    String user = currentUser();
    IPSGuid guid = parseTemplateGuid(idOrName);
    if (guid != null) {
      List<PSAssemblyTemplateWs> loaded =
          designWs.loadAssemblyTemplates(List.of(guid), lock, false, session, user);
      if (loaded == null || loaded.isEmpty()) {
        return null;
      }
      return loaded.get(0);
    }
    List<IPSCatalogSummary> found =
        designWs.findAssemblyTemplates(idOrName, null, null, null, null, null, null);
    if (found == null || found.isEmpty()) {
      return null;
    }
    for (IPSCatalogSummary sum : found) {
      if (sum == null || sum.getGUID() == null) {
        continue;
      }
      if (idOrName.equalsIgnoreCase(sum.getName()) || idOrName.equalsIgnoreCase(sum.getLabel())) {
        List<PSAssemblyTemplateWs> loaded =
            designWs.loadAssemblyTemplates(List.of(sum.getGUID()), lock, false, session, user);
        if (loaded != null && !loaded.isEmpty()) {
          return loaded.get(0);
        }
      }
    }
    if (found.size() == 1 && found.get(0) != null && found.get(0).getGUID() != null) {
      List<PSAssemblyTemplateWs> loaded =
          designWs.loadAssemblyTemplates(
              List.of(found.get(0).getGUID()), lock, false, session, user);
      if (loaded != null && !loaded.isEmpty()) {
        return loaded.get(0);
      }
    }
    return null;
  }

  private void applyMutableTemplateUpdates(IPSAssemblyTemplate t, TemplateDetail body)
      throws PSAssemblyException {
    // Validate/parse all property inputs before mutating the loaded template so a
    // 400 bad enum/GUID leaves every field untouched (same atomicity as associations).
    AssemblyPropertyValues props = parseAssemblyProperties(body);
    if (body.getLabel() != null) {
      t.setLabel(body.getLabel());
    }
    if (body.getDescription() != null) {
      t.setDescription(body.getDescription());
    }
    if (body.getTemplateSource() != null) {
      t.setTemplate(body.getTemplateSource());
    }
    if (body.getAssemblyUrl() != null) {
      t.setAssemblyUrl(normalizeOptional(body.getAssemblyUrl()));
    }
    if (body.getStyleSheet() != null) {
      t.setStyleSheetPath(normalizeOptional(body.getStyleSheet()));
    }
    if (body.getAssembler() != null) {
      String assembler = body.getAssembler().trim();
      if (StringUtils.isBlank(assembler)) {
        throw new IllegalArgumentException("assembler must not be blank when provided");
      }
      t.setAssembler(assembler);
    }
    applyAssemblyProperties(t, props, false);
    if (body.getBindings() != null) {
      t.setBindings(toBindings(body.getBindings()));
    }
    if (body.getSlots() != null) {
      t.setSlots(toSlots(body.getSlots()));
    }
  }

  /** Parsed, validated assembly/publishing property inputs for create and update. */
  private static final class AssemblyPropertyValues {
    IPSAssemblyTemplate.TemplateType templateType;
    IPSAssemblyTemplate.OutputFormat outputFormat;
    IPSAssemblyTemplate.AAType aaType;
    IPSAssemblyTemplate.PublishWhen publishWhen;
    IPSAssemblyTemplate.GlobalTemplateUsage globalTemplateUsage;
    boolean globalTemplateProvided;
    IPSGuid globalTemplate;
    boolean mimeTypeProvided;
    String mimeType;
    boolean charsetProvided;
    String charset;
    boolean locationPrefixProvided;
    String locationPrefix;
    boolean locationSuffixProvided;
    String locationSuffix;
  }

  /**
   * Validates and parses the mutable assembly/publishing properties without mutating the target
   * template. Unknown enum strings, a non-template or unresolvable {@code globalTemplate} GUID,
   * and blank required enum strings are 400 ({@link IllegalArgumentException}).
   */
  private AssemblyPropertyValues parseAssemblyProperties(TemplateDetail body) {
    AssemblyPropertyValues v = new AssemblyPropertyValues();
    if (body == null) {
      return v;
    }
    if (body.getTemplateType() != null) {
      v.templateType =
          parseEnum(
              IPSAssemblyTemplate.TemplateType.class, body.getTemplateType(), "templateType");
    }
    if (body.getOutputFormat() != null) {
      v.outputFormat =
          parseEnum(
              IPSAssemblyTemplate.OutputFormat.class, body.getOutputFormat(), "outputFormat");
    }
    if (body.getAaType() != null) {
      v.aaType = parseEnum(IPSAssemblyTemplate.AAType.class, body.getAaType(), "aaType");
    }
    if (body.getPublishWhen() != null) {
      v.publishWhen =
          parseEnum(
              IPSAssemblyTemplate.PublishWhen.class, body.getPublishWhen(), "publishWhen");
    }
    if (body.getGlobalTemplateUsage() != null) {
      v.globalTemplateUsage =
          parseEnum(
              IPSAssemblyTemplate.GlobalTemplateUsage.class,
              body.getGlobalTemplateUsage(),
              "globalTemplateUsage");
    }
    if (body.getGlobalTemplate() != null) {
      v.globalTemplateProvided = true;
      v.globalTemplate = resolveGlobalTemplateGuid(body.getGlobalTemplate());
    }
    if (body.getMimeType() != null) {
      v.mimeTypeProvided = true;
      v.mimeType = normalizeOptional(body.getMimeType());
    }
    if (body.getCharset() != null) {
      v.charsetProvided = true;
      v.charset = normalizeOptional(body.getCharset());
    }
    if (body.getLocationPrefix() != null) {
      v.locationPrefixProvided = true;
      v.locationPrefix = normalizeOptional(body.getLocationPrefix());
    }
    if (body.getLocationSuffix() != null) {
      v.locationSuffixProvided = true;
      v.locationSuffix = normalizeOptional(body.getLocationSuffix());
    }
    return v;
  }

  private static <E extends Enum<E>> E parseEnum(Class<E> type, String raw, String field) {
    String value = raw == null ? "" : raw.trim();
    E[] constants = type.getEnumConstants();
    for (E candidate : constants) {
      if (candidate.name().equalsIgnoreCase(value)) {
        return candidate;
      }
    }
    StringBuilder allowed = new StringBuilder();
    for (int i = 0; i < constants.length; i++) {
      if (i > 0) {
        allowed.append(", ");
      }
      allowed.append(constants[i].name());
    }
    throw new IllegalArgumentException(field + " must be one of: " + allowed);
  }

  private static String normalizeOptional(String raw) {
    String trimmed = raw == null ? "" : raw.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }

  /**
   * Resolve the REST {@code globalTemplate} Guid to a template GUID. An empty Guid ({@code {}} or
   * blank {@code stringValue} with no uuid) clears the reference. The GUID must be type TEMPLATE
   * and resolve to an existing template; otherwise 400.
   */
  private IPSGuid resolveGlobalTemplateGuid(Guid guid) {
    if (guid == null) {
      return null;
    }
    String raw = guid.getStringValue();
    if (StringUtils.isBlank(raw) && guid.getUuid() <= 0) {
      return null;
    }
    IPSGuid parsed;
    if (StringUtils.isNotBlank(raw)) {
      try {
        parsed = new PSGuid(raw.trim());
      } catch (RuntimeException e) {
        throw new IllegalArgumentException("globalTemplate invalid guid", e);
      }
    } else {
      int type = guid.getType() > 0 ? guid.getType() : PSTypeEnum.TEMPLATE.getOrdinal();
      if (type != PSTypeEnum.TEMPLATE.getOrdinal()) {
        throw new IllegalArgumentException("globalTemplate must be a template GUID");
      }
      parsed = new PSGuid(guid.getHostId(), PSTypeEnum.TEMPLATE, guid.getUuid());
    }
    if (parsed.getType() != PSTypeEnum.TEMPLATE.getOrdinal()) {
      throw new IllegalArgumentException("globalTemplate must be a template GUID");
    }
    try {
      if (asmSvc.loadTemplate(parsed, false) == null) {
        throw new IllegalArgumentException("globalTemplate not found: " + parsed);
      }
    } catch (PSNotFoundException e) {
      throw new IllegalArgumentException("globalTemplate not found: " + parsed, e);
    } catch (PSAssemblyException e) {
      if (isTemplateMissing(e)) {
        throw new IllegalArgumentException("globalTemplate not found: " + parsed, e);
      }
      throw new IllegalStateException("Failed to load globalTemplate", e);
    }
    return parsed;
  }

  private static void applyAssemblyProperties(
      IPSAssemblyTemplate t, AssemblyPropertyValues v, boolean create) {
    if (v.templateType != null) {
      t.setTemplateType(v.templateType);
    }
    if (v.outputFormat != null) {
      t.setOutputFormat(v.outputFormat);
    }
    if (v.aaType != null) {
      t.setActiveAssemblyType(v.aaType);
    }
    if (v.publishWhen != null) {
      t.setPublishWhen(v.publishWhen);
    }
    if (v.globalTemplateUsage != null) {
      t.setGlobalTemplateUsage(v.globalTemplateUsage);
    }
    if (v.globalTemplateProvided) {
      t.setGlobalTemplate(v.globalTemplate);
    }
    if (v.mimeTypeProvided) {
      t.setMimeType(v.mimeType != null ? v.mimeType : (create ? "text/html" : null));
    }
    if (v.charsetProvided) {
      t.setCharset(v.charset);
    }
    if (v.locationPrefixProvided) {
      t.setLocationPrefix(v.locationPrefix);
    }
    if (v.locationSuffixProvided) {
      t.setLocationSuffix(v.locationSuffix);
    }
  }

  private void requireHeldLock(IPSGuid templateGuid, String prefix) {
    if (systemDesign == null) {
      throw new IllegalStateException(prefix + "; design service unavailable");
    }
    List<PSObjectSummary> locked;
    try {
      locked = systemDesign.isLocked(Collections.singletonList(templateGuid), currentUser());
    } catch (PSErrorResultsException e) {
      throw new WebApplicationException(prefix + "; design lock required", 409);
    }
    PSObjectSummary summary = locked == null || locked.isEmpty() ? null : locked.get(0);
    if (summary == null || !summary.isLocked()) {
      throw new WebApplicationException(prefix + "; design lock required", 409);
    }
    String user = currentUser();
    if (!summary.isLockedBy(user)) {
      PSObjectLockSummary info = summary.getLocked();
      String locker = info != null ? info.getLocker() : null;
      throw new WebApplicationException(
          locker != null ? prefix + "; locked by " + locker : prefix + "; design lock required",
          409);
    }
  }

  private boolean isHeldByCurrentUser(IPSGuid templateGuid) {
    PSObjectSummary summary = lockSummary(templateGuid);
    return summary != null && summary.isLocked() && summary.isLockedBy(currentUser());
  }

  private boolean isLockedByOtherUser(IPSGuid templateGuid) {
    PSObjectSummary summary = lockSummary(templateGuid);
    return summary != null && summary.isLocked() && !summary.isLockedBy(currentUser());
  }

  private PSObjectSummary lockSummary(IPSGuid templateGuid) {
    if (systemDesign == null || templateGuid == null) {
      return null;
    }
    try {
      List<PSObjectSummary> locked =
          systemDesign.isLocked(Collections.singletonList(templateGuid), currentUser());
      return locked == null || locked.isEmpty() ? null : locked.get(0);
    } catch (PSErrorResultsException e) {
      return null;
    }
  }

  private void requireNotLockedByOther(IPSGuid templateGuid, String prefix) {
    List<PSObjectSummary> locked;
    try {
      locked = systemDesign.isLocked(Collections.singletonList(templateGuid), currentUser());
    } catch (PSErrorResultsException e) {
      throw new WebApplicationException(prefix, 409);
    }
    PSObjectSummary summary = locked == null || locked.isEmpty() ? null : locked.get(0);
    if (summary != null && summary.isLocked() && !summary.isLockedBy(currentUser())) {
      PSObjectLockSummary info = summary.getLocked();
      String locker = info != null ? info.getLocker() : null;
      throw new WebApplicationException(
          locker != null ? prefix + "; locked by " + locker : prefix, 409);
    }
  }

  private long remainingLockMinutes(IPSGuid templateGuid) {
    if (systemDesign == null || templateGuid == null) {
      return DESIGN_LOCK_MINUTES;
    }
    try {
      List<PSObjectSummary> locked =
          systemDesign.isLocked(Collections.singletonList(templateGuid), currentUser());
      if (locked != null && !locked.isEmpty() && locked.get(0) != null) {
        PSObjectLockSummary info = locked.get(0).getLocked();
        if (info != null && info.getRemainingTime() > 0) {
          return info.getRemainingTime();
        }
      }
    } catch (Exception e) {
      log.debug("Could not read remaining lock time: {}", e.getMessage());
    }
    return DESIGN_LOCK_MINUTES;
  }

  static ObjectLockSummary toLockSummary(String session, String user, long remainingMinutes) {
    ObjectLockSummary summary = new ObjectLockSummary();
    summary.setSession(session);
    summary.setLocker(user);
    summary.setRemainingTime(remainingMinutes);
    summary.setLockAcquiredTime(java.time.Instant.now().toString());
    return summary;
  }

  static String toDesignXml(IPSAssemblyTemplate template) {
    if (template == null) {
      throw new IllegalArgumentException("template is required");
    }
    try {
      if (template instanceof IPSCatalogItem item) {
        return item.toXML();
      }
      return PSXmlSerializationHelper.writeToXml(template);
    } catch (IOException | SAXException e) {
      throw new IllegalStateException("Failed to serialize template design XML", e);
    }
  }

  private void requireAdmin() {
    boolean allowed;
    try {
      allowed = adminChecker.getAsBoolean();
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      log.debug("Admin check failed: {}", e.getMessage());
      throw new WebApplicationException(ADMIN_REQUIRED, Response.Status.FORBIDDEN);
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

  private static String currentSession() {
    return (String) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_JSESSIONID);
  }

  private static String currentUser() {
    return (String) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_USER);
  }

  private static IPSGuid parseTemplateGuid(String idOrName) {
    try {
      if (StringUtils.isNumeric(idOrName)) {
        return new PSGuid(PSTypeEnum.TEMPLATE, Long.parseLong(idOrName));
      }
      if (idOrName.matches("\\d+-\\d+(-\\d+)?")) {
        PSGuid g = new PSGuid(idOrName);
        if (g.getType() == 0) {
          g = new PSGuid(PSTypeEnum.TEMPLATE, g.getUUID());
        }
        return g;
      }
    } catch (RuntimeException e) {
      log.debug("Not a template GUID: {}", idOrName);
    }
    return null;
  }

  /**
   * Parse Workbench / REST-export {@code assembly-template} design XML. Invalid or non-template XML
   * is 400 via {@link IllegalArgumentException}.
   */
  static PSAssemblyTemplate parseDesignXml(String xml) {
    if (StringUtils.isBlank(xml)) {
      throw new IllegalArgumentException("assembly-template XML is required");
    }
    String trimmed = xml.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      throw new IllegalArgumentException("expected assembly-template XML");
    }
    PSAssemblyTemplate parsed = new PSAssemblyTemplate();
    try {
      parsed.fromXML(trimmed);
    } catch (IOException | SAXException | PSInvalidXmlException | RuntimeException e) {
      throw new IllegalArgumentException("invalid assembly-template XML", e);
    }
    if (StringUtils.isBlank(parsed.getName())) {
      throw new IllegalArgumentException("assembly-template XML is missing name");
    }
    return parsed;
  }

  /**
   * Apply exported design XML onto the newly created template, keeping the GUID assigned by {@code
   * createAssemblyTemplates} so we never steal an existing object's identity or lock.
   */
  private static void applyDesignXml(IPSAssemblyTemplate dest, String xml, IPSGuid keepGuid)
      throws IOException, SAXException, PSInvalidXmlException {
    if (!(dest instanceof IPSCatalogItem item)) {
      throw new IllegalStateException("created template is not a catalog item");
    }
    item.fromXML(xml);
    dest.setGUID(keepGuid);
  }

  private void assertImportNameUnique(String name) {
    List<IPSCatalogSummary> existing =
        designWs.findAssemblyTemplates(name, null, null, null, null, null, null);
    if (existing == null) {
      return;
    }
    for (IPSCatalogSummary summary : existing) {
      if (summary != null && name.equalsIgnoreCase(StringUtils.defaultString(summary.getName()))) {
        throw new WebApplicationException("Template already exists: " + name, 409);
      }
    }
  }

  /**
   * Reload the imported template without locking ({@code lock=false}, {@code overrideLock=false}).
   */
  private IPSAssemblyTemplate loadImportedReadOnly(
      String name, IPSGuid guid, String session, String user) {
    try {
      if (guid != null) {
        List<PSAssemblyTemplateWs> loaded =
            designWs.loadAssemblyTemplates(List.of(guid), false, false, session, user);
        if (loaded != null && !loaded.isEmpty() && loaded.get(0) != null) {
          return loaded.get(0).getTemplate();
        }
      }
      List<IPSCatalogSummary> found =
          designWs.findAssemblyTemplates(name, null, null, null, null, null, null);
      if (found == null) {
        return null;
      }
      for (IPSCatalogSummary sum : found) {
        if (sum == null || sum.getGUID() == null) {
          continue;
        }
        if (name.equalsIgnoreCase(sum.getName())) {
          List<PSAssemblyTemplateWs> loaded =
              designWs.loadAssemblyTemplates(List.of(sum.getGUID()), false, false, session, user);
          if (loaded != null && !loaded.isEmpty() && loaded.get(0) != null) {
            return loaded.get(0).getTemplate();
          }
        }
      }
    } catch (PSErrorResultsException e) {
      log.debug("Imported template reload skipped for {}: {}", name, e.getMessage());
    }
    return null;
  }

  private RuntimeException mapImportPersistFailure(String name, PSErrorsException e) {
    if (isAlreadyExistsFailure(e)) {
      return new WebApplicationException("Template already exists: " + name, 409);
    }
    if (isLockFailure(e)) {
      return new WebApplicationException(
          "Could not import template; design lock required or held by another user", 409);
    }
    log.error("Failed to save imported template {}: {}", name, e.getMessage(), e);
    return new IllegalStateException("Failed to import template", e);
  }

  static boolean isAlreadyExistsFailure(Throwable t) {
    for (Throwable cur = t; cur != null && cur != cur.getCause(); cur = cur.getCause()) {
      String msg = cur.getMessage();
      if (cur instanceof PSErrorException pe && StringUtils.isNotBlank(pe.getErrorMessage())) {
        msg = pe.getErrorMessage();
      }
      if (msg != null && msg.toLowerCase().contains("already exists")) {
        return true;
      }
    }
    return false;
  }

  private static boolean isLockFailure(PSErrorsException e) {
    if (e == null || e.getErrors() == null) {
      return false;
    }
    for (Object err : e.getErrors().values()) {
      if (err == null) {
        continue;
      }
      String msg = err instanceof PSErrorException pe ? pe.getErrorMessage() : String.valueOf(err);
      if (msg != null) {
        String lower = msg.toLowerCase();
        if (lower.contains("lock") || lower.contains("locked")) {
          return true;
        }
      }
    }
    return false;
  }

  private static void requireSessionUserForDesignWrite() {
    if (StringUtils.isBlank(currentSession()) || StringUtils.isBlank(currentUser())) {
      throw new WebApplicationException(
          "Request session/user required for template design write", Response.Status.FORBIDDEN);
    }
  }

  /**
   * Unique assembly-template name: required, trimmed, no whitespace. Starts with a letter; then
   * letters, digits, {@code .}, {@code _}, or {@code -}.
   */
  static String validateCreateName(String raw) {
    if (StringUtils.isBlank(raw)) {
      throw new IllegalArgumentException("name is required");
    }
    String name = raw.trim();
    if (name.chars().anyMatch(Character::isWhitespace)) {
      throw new IllegalArgumentException("name cannot contain spaces");
    }
    if (!name.matches("[A-Za-z][A-Za-z0-9._-]*")) {
      throw new IllegalArgumentException(
          "name must start with a letter and contain only letters, digits, '.', '_' or '-'");
    }
    return name;
  }

  private boolean templateNameExists(String name) {
    try {
      return asmSvc.findTemplateByName(name) != null;
    } catch (PSAssemblyException e) {
      if (e.getErrorCode() == AssemblyErrorCodes.TEMPLATE_MISSING.numericCode()) {
        return false;
      }
      throw new IllegalStateException("Failed to look up template name: " + name, e);
    } catch (PSNotFoundException e) {
      return false;
    }
  }

  /** True when the name is loadable after a failed save (concurrent duplicate). */
  private boolean templatePresent(String name) {
    try {
      return asmSvc.findTemplateByName(name) != null;
    } catch (PSAssemblyException e) {
      return false;
    } catch (PSNotFoundException e) {
      return false;
    }
  }

  private List<PSTemplateBinding> toBindings(List<TemplateBindingSummary> summaries) {
    List<PSTemplateBinding> out = new ArrayList<>();
    if (summaries == null) {
      return out;
    }
    int i = 0;
    for (TemplateBindingSummary s : summaries) {
      i++;
      if (s == null) {
        throw new IllegalArgumentException("bindings[" + (i - 1) + "] is null");
      }
      if (StringUtils.isBlank(s.getVariable())) {
        throw new IllegalArgumentException("bindings[" + (i - 1) + "].variable is required");
      }
      if (StringUtils.isBlank(s.getExpression())) {
        throw new IllegalArgumentException("bindings[" + (i - 1) + "].expression is required");
      }
      int order =
          s.getExecutionOrder() != null && s.getExecutionOrder() > 0 ? s.getExecutionOrder() : i;
      out.add(new PSTemplateBinding(order, s.getVariable().trim(), s.getExpression().trim()));
    }
    return out;
  }

  private Set<IPSTemplateSlot> toSlots(List<TemplateSlotSummary> summaries)
      throws PSAssemblyException {
    Set<IPSTemplateSlot> out = new HashSet<>();
    if (summaries == null) {
      return out;
    }
    int i = 0;
    for (TemplateSlotSummary s : summaries) {
      i++;
      if (s == null) {
        throw new IllegalArgumentException("slots[" + (i - 1) + "] is null");
      }
      IPSTemplateSlot slot = resolveSlotRef(s);
      if (slot == null) {
        String key =
            s.getName() != null
                ? s.getName()
                : (s.getGuid() != null && s.getGuid().getStringValue() != null
                    ? s.getGuid().getStringValue()
                    : "?");
        throw new IllegalArgumentException("slots[" + (i - 1) + "] not found: " + key);
      }
      out.add(slot);
    }
    return out;
  }

  private IPSTemplateSlot resolveSlotRef(TemplateSlotSummary s) throws PSAssemblyException {
    if (s.getGuid() != null && s.getGuid().getStringValue() != null) {
      String sv = s.getGuid().getStringValue();
      if (StringUtils.isNotBlank(sv)) {
        try {
          return asmSvc.loadSlot(ApiUtils.convertGuid(s.getGuid()));
        } catch (Exception e) {
          log.debug("Slot GUID load failed for {}: {}", sv, e.getMessage());
        }
      }
    }
    if (StringUtils.isNotBlank(s.getName())) {
      try {
        return asmSvc.findSlotByName(s.getName().trim());
      } catch (PSAssemblyException e) {
        return null;
      }
    }
    return null;
  }

  /**
   * Resolve by: pure numeric uuid → typed GUID string (digits and dashes only) → name. Names that
   * contain dashes but are not pure GUID digit/dash forms fall through to name lookup.
   */
  private IPSAssemblyTemplate resolveTemplate(String idOrName) throws Exception {
    if (StringUtils.isNumeric(idOrName)) {
      long uuid = Long.parseLong(idOrName);
      return loadTemplateOrNull(new PSGuid(PSTypeEnum.TEMPLATE, uuid), idOrName);
    }
    // GUID-shaped only (e.g. 0-10-347), not arbitrary names with dashes
    if (idOrName.matches("\\d+-\\d+(-\\d+)?")) {
      try {
        PSGuid g = new PSGuid(idOrName);
        if (g.getType() == 0) {
          g = new PSGuid(PSTypeEnum.TEMPLATE, g.getUUID());
        }
        return loadTemplateOrNull(g, idOrName);
      } catch (IllegalArgumentException e) {
        log.debug("Not a template GUID, trying name: {}", idOrName);
      }
    }
    return findTemplateOrNullByName(idOrName);
  }

  private IPSAssemblyTemplate loadTemplateOrNull(IPSGuid guid, String idOrName) throws Exception {
    try {
      return asmSvc.loadTemplate(guid, true);
    } catch (PSNotFoundException e) {
      return null;
    } catch (PSAssemblyException e) {
      if (isTemplateMissing(e)) {
        log.debug("Template not found for id: {}", idOrName);
        return null;
      }
      throw e;
    }
  }

  private IPSAssemblyTemplate findTemplateOrNullByName(String idOrName) throws Exception {
    try {
      return asmSvc.findTemplateByName(idOrName);
    } catch (PSNotFoundException e) {
      return null;
    } catch (PSAssemblyException e) {
      // findTemplateByName throws TEMPLATE_MISSING (never null) for unknown
      // names; map it to not-found so detail GETs return 404, not 500 (#7581).
      if (isTemplateMissing(e)) {
        log.debug("Template not found for name: {}", idOrName);
        return null;
      }
      throw e;
    }
  }

  /**
   * True when the assembly failure is "template does not exist" ({@code
   * TEMPLATE_MISSING}), which REST maps to 404 instead of 500. All other assembly failures
   * propagate to the generic 500 path.
   */
  private static boolean isTemplateMissing(PSAssemblyException e) {
    return e != null && e.getErrorCode() == AssemblyErrorCodes.TEMPLATE_MISSING.numericCode();
  }

  private TemplateDetail toDetail(IPSAssemblyTemplate t) {
    TemplateDetail d = new TemplateDetail();
    mapScalarFields(d, t);
    d.setBindings(mapBindings(t));
    d.setSlots(mapSlots(t));
    List<DesignGap> gaps = new ArrayList<>(TEMPLATE_DESIGN_GAPS);
    loadAssociationRefs(d, t.getGUID(), gaps);
    d.setDesignGaps(gaps);
    return d;
  }

  /** Scalar + enum field mapping for {@link #toDetail}; association loading stays with callers. */
  private static void mapScalarFields(TemplateDetail d, IPSAssemblyTemplate t) {
    if (t.getGUID() != null) {
      d.setGuid(ApiUtils.convertGuid(t.getGUID()));
      d.setTemplateId(t.getGUID().getUUID());
    }
    d.setName(t.getName());
    d.setLabel(t.getLabel());
    d.setDescription(t.getDescription());
    d.setAssembler(t.getAssembler());
    d.setAssemblyUrl(t.getAssemblyUrl());
    d.setStyleSheet(t.getStyleSheetPath());
    d.setMimeType(t.getMimeType());
    d.setCharset(t.getCharset());
    d.setLocationPrefix(t.getLocationPrefix());
    d.setLocationSuffix(t.getLocationSuffix());
    if (t.getOutputFormat() != null) {
      d.setOutputFormat(t.getOutputFormat().name());
    }
    if (t.getActiveAssemblyType() != null) {
      d.setAaType(t.getActiveAssemblyType().name());
    }
    if (t.getPublishWhen() != null) {
      d.setPublishWhen(t.getPublishWhen().name());
    }
    if (t.getTemplateType() != null) {
      d.setTemplateType(t.getTemplateType().name());
    }
    if (t.getGlobalTemplateUsage() != null) {
      d.setGlobalTemplateUsage(t.getGlobalTemplateUsage().name());
    }
    if (t.getGlobalTemplate() != null) {
      d.setGlobalTemplate(ApiUtils.convertGuid(t.getGlobalTemplate()));
    }
    d.setVariant(t.isVariant());
    d.setTemplateSource(t.getTemplate());
  }

  /** Binding rows for {@link #toDetail}, ordered by execution order (nulls last). */
  private static List<TemplateBindingSummary> mapBindings(IPSAssemblyTemplate t) {
    List<TemplateBindingSummary> bindings = new ArrayList<>();
    List<PSTemplateBinding> rawBindings = t.getBindings();
    if (rawBindings != null) {
      for (PSTemplateBinding b : rawBindings) {
        if (b == null) continue;
        TemplateBindingSummary s = new TemplateBindingSummary();
        s.setExecutionOrder(b.getExecutionOrder());
        s.setVariable(b.getVariable());
        s.setExpression(b.getExpression());
        bindings.add(s);
      }
      bindings.sort(
          Comparator.comparing(
              TemplateBindingSummary::getExecutionOrder, Comparator.nullsLast(Integer::compareTo)));
    }
    return bindings;
  }

  /** Slot rows for {@link #toDetail}, ordered by label (case-insensitive, nulls last). */
  private static List<TemplateSlotSummary> mapSlots(IPSAssemblyTemplate t) {
    List<TemplateSlotSummary> slots = new ArrayList<>();
    if (t.getSlots() != null) {
      for (IPSTemplateSlot slot : t.getSlots()) {
        if (slot == null) continue;
        TemplateSlotSummary s = new TemplateSlotSummary();
        try {
          if (slot.getGUID() != null) {
            s.setGuid(ApiUtils.convertGuid(slot.getGUID()));
          }
        } catch (Exception e) {
          log.warn("Could not convert slot GUID for {}: {}", slot.getName(), e.getMessage(), e);
        }
        s.setName(slot.getName());
        s.setLabel(StringUtils.defaultIfBlank(slot.getLabel(), slot.getName()));
        s.setDescription(slot.getDescription());
        slots.add(s);
      }
      slots.sort(
          Comparator.comparing(
              TemplateSlotSummary::getLabel, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)));
    }
    return slots;
  }

  /**
   * Association-loading block for {@link #toDetail}: content-type and site loaders share one gap
   * list so load failures surface as design gaps instead of failing the detail readback.
   */
  private void loadAssociationRefs(TemplateDetail d, IPSGuid templateGuid, List<DesignGap> gaps) {
    d.setAssociatedContentTypes(loadAssociatedContentTypes(templateGuid, gaps));
    d.setAssociatedSites(loadAssociatedSites(templateGuid, gaps));
  }

  private List<NamedObjectRef> loadAssociatedContentTypes(
      IPSGuid templateGuid, List<DesignGap> gaps) {
    List<NamedObjectRef> out = new ArrayList<>();
    if (templateGuid == null || contentDesign == null) {
      return out;
    }
    try {
      List<PSContentTemplateDesc> descs =
          contentDesign.loadAssociatedTemplates(null, false, false, currentSession(), currentUser());
      if (descs == null) {
        return out;
      }
      Map<Integer, IPSCatalogSummary> byUuid = contentTypeSummariesByUuid();
      for (PSContentTemplateDesc desc : descs) {
        if (desc == null || !sameTemplate(desc.getTemplateId(), templateGuid)) {
          continue;
        }
        IPSGuid ctGuid = desc.getContentTypeId();
        if (ctGuid == null) {
          continue;
        }
        IPSCatalogSummary sum = byUuid.get(ctGuid.getUUID());
        out.add(toContentTypeRef(ctGuid, sum));
      }
    } catch (Exception e) {
      log.warn(
          "Could not load content-type associations for template {}", templateGuid, e);
      if (gaps != null) {
        gaps.add(
            DesignGap.of(
                TPL_CT_ASSOC_LOAD,
                "Could not load content-type associations; listed types may be incomplete"));
      }
    }
    out.sort(
        Comparator.comparing(
            r -> r.getLabel() != null ? r.getLabel() : "", String.CASE_INSENSITIVE_ORDER));
    return out;
  }

  /**
   * Reverse lookup of site/template publishing associations ({@code
   * IPSSiteManager.findSiteTemplatesAssociations}) for one template. PUT replaces the set via
   * {@link #replaceAssociatedSites}. A {@code null} siteManager (unit-test wiring) yields an
   * empty list with no gap; a load failure yields an empty list plus {@link #TPL_SITE_ASSOC_LOAD}.
   */
  private List<NamedObjectRef> loadAssociatedSites(
      IPSGuid templateGuid, List<DesignGap> gaps) {
    List<NamedObjectRef> out = new ArrayList<>();
    if (templateGuid == null || siteManager == null) {
      return out;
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
        if (templateUsedBySite(entry.getValue(), templateGuid)) {
          out.add(toSiteRef(entry.getKey()));
        }
      }
    } catch (Exception e) {
      log.warn("Could not load site associations for template {}", templateGuid, e);
      if (gaps != null) {
        gaps.add(
            DesignGap.of(
                TPL_SITE_ASSOC_LOAD,
                "Could not load site associations; listed sites may be incomplete"));
      }
    }
    out.sort(
        Comparator.comparing(
            r -> r.getLabel() != null ? r.getLabel() : "", String.CASE_INSENSITIVE_ORDER));
    return out;
  }

  private static boolean templateUsedBySite(
      Collection<IPSGuid> templateIds, IPSGuid templateGuid) {
    if (templateIds == null || templateGuid == null) {
      return false;
    }
    for (IPSGuid templateId : templateIds) {
      if (sameTemplate(templateId, templateGuid)) {
        return true;
      }
    }
    return false;
  }

  private static NamedObjectRef toSiteRef(PSPair<IPSGuid, String> siteKey) {
    NamedObjectRef ref = new NamedObjectRef();
    IPSGuid siteGuid = siteKey.getFirst();
    String siteName = siteKey.getSecond();
    try {
      if (siteGuid != null) {
        ref.setGuid(ApiUtils.convertGuid(siteGuid));
      }
    } catch (Exception ignore) {
      // optional
    }
    ref.setName(siteName);
    ref.setLabel(StringUtils.defaultIfBlank(siteName, siteName));
    return ref;
  }

  private Map<Integer, IPSCatalogSummary> contentTypeSummariesByUuid() {
    Map<Integer, IPSCatalogSummary> out = new LinkedHashMap<>();
    if (contentDesign == null) {
      return out;
    }
    List<IPSCatalogSummary> found = contentDesign.findContentTypes(null);
    if (found == null) {
      return out;
    }
    for (IPSCatalogSummary sum : found) {
      if (sum != null && sum.getGUID() != null) {
        out.put(sum.getGUID().getUUID(), sum);
      }
    }
    return out;
  }

  private static NamedObjectRef toContentTypeRef(IPSGuid ctGuid, IPSCatalogSummary sum) {
    NamedObjectRef ref = new NamedObjectRef();
    try {
      ref.setGuid(ApiUtils.convertGuid(sum != null && sum.getGUID() != null ? sum.getGUID() : ctGuid));
    } catch (Exception ignore) {
      // optional
    }
    String name = sum != null ? catalogWireName(sum.getName()) : String.valueOf(ctGuid.getUUID());
    ref.setName(name);
    String label = sum != null ? sum.getLabel() : name;
    ref.setLabel(StringUtils.defaultIfBlank(label, name));
    return ref;
  }

  private static String catalogWireName(String name) {
    if (name != null && name.startsWith("rx:")) {
      return name.substring(3);
    }
    return name;
  }

  /**
   * Replace template→content-type rows via {@link IPSContentDesignWs} (same lock/save as
   * content-type allowed-templates). Empty list clears; caller must omit the field to preserve.
   *
   * <p>Diff keys are content-type {@link IPSGuid#getUUID() UUID}s. Add/remove pass the catalog or
   * descriptor GUID (host+type+uuid), never a host-0 reconstruction from REST {@code Guid.uuid}.
   * REST uuid and {@link IPSGuid#longValue()} diverge when hostId != 0, which made add succeed
   * (desired longValue not in current uuid set) and remove miss the row (current uuid not in
   * desired longValues, then {@code new PSGuid(NODEDEF, uuid)} failed to lock/load the CT).
   */
  private void validateAssociatedContentTypes(List<NamedObjectRef> refs) {
    int i = 0;
    for (NamedObjectRef ref : refs) {
      if (ref == null) {
        throw new IllegalArgumentException("associatedContentTypes[" + i + "] is null");
      }
      resolveContentTypeSummary(ref, "associatedContentTypes[" + i + "]");
      i++;
    }
  }

  /**
   * Best-effort rollback for a failed template create: unlink the saved template from any
   * content types it was already associated with before deleting it. Each ref is isolated so one
   * locked/unresolvable content type cannot skip cleanup of the others.
   */
  private void rollbackAssociatedContentTypes(IPSGuid templateGuid, List<NamedObjectRef> refs) {
    if (contentDesign == null || templateGuid == null || refs == null) {
      return;
    }
    // Read-only membership check: only lock/release content types actually linked to this
    // (newly created) template during the failed association write. A batch load failure is
    // logged here and must still let the caller delete the template.
    Map<Integer, IPSGuid> linkedCts;
    try {
      linkedCts = associatedContentTypeGuids(templateGuid);
    } catch (Exception loadErr) {
      log.warn(
          "Failed to load content-type associations while rolling back template {}: {}",
          templateGuid,
          loadErr.getMessage());
      return;
    }
    if (linkedCts.isEmpty()) {
      return;
    }
    for (NamedObjectRef ref : refs) {
      if (ref == null) {
        continue;
      }
      try {
        IPSCatalogSummary sum = resolveContentTypeSummary(ref, "associatedContentTypes");
        if (sum == null || sum.getGUID() == null) {
          continue;
        }
        IPSGuid ctGuid = persistableContentTypeGuid(sum.getGUID());
        if (ctGuid == null || !linkedCts.containsKey(ctGuid.getUUID())) {
          continue;
        }
        removeTemplateFromContentType(ctGuid, templateGuid);
        linkedCts.remove(ctGuid.getUUID());
      } catch (Exception rollbackErr) {
        log.warn(
            "Failed to roll back content-type association for template {}: {}",
            templateGuid,
            rollbackErr.getMessage());
      }
    }
  }

  private void replaceAssociatedContentTypes(IPSGuid templateGuid, List<NamedObjectRef> refs) {
    if (contentDesign == null) {
      throw new IllegalStateException(
          "Could not save content-type associations; content design service unavailable");
    }
    if (templateGuid == null) {
      throw new IllegalStateException("Could not save content-type associations; template GUID missing");
    }
    Map<Integer, IPSGuid> current = associatedContentTypeGuids(templateGuid);
    Map<Integer, IPSGuid> desired = new LinkedHashMap<>();
    int i = 0;
    for (NamedObjectRef ref : refs) {
      if (ref == null) {
        throw new IllegalArgumentException("associatedContentTypes[" + i + "] is null");
      }
      IPSCatalogSummary sum = resolveContentTypeSummary(ref, "associatedContentTypes[" + i + "]");
      IPSGuid ctGuid = persistableContentTypeGuid(sum.getGUID());
      desired.put(ctGuid.getUUID(), ctGuid);
      i++;
    }
    for (Map.Entry<Integer, IPSGuid> e : desired.entrySet()) {
      if (!current.containsKey(e.getKey())) {
        addTemplateToContentType(e.getValue(), templateGuid);
      }
    }
    for (Map.Entry<Integer, IPSGuid> e : current.entrySet()) {
      if (!desired.containsKey(e.getKey())) {
        removeTemplateFromContentType(e.getValue(), templateGuid);
      }
    }
  }

  /**
   * Workbench {@link PSContentTemplateDesc#getContentTypeId()} rebuilds {@code new PSGuid(NODEDEF,
   * storedLong)}. Stored values are often UUID-only, so the rebuilt GUID is host-0 while {@code
   * findContentTypes} returns the catalog/host GUID. Lock/load/save must use the catalog GUID
   * (same as add); host-0 save is a no-op on the real node and PUT still lists the type.
   */
  private IPSGuid persistableContentTypeGuid(IPSGuid fromDescOrCatalog) {
    if (fromDescOrCatalog == null) {
      return null;
    }
    IPSCatalogSummary sum = contentTypeSummariesByUuid().get(fromDescOrCatalog.getUUID());
    if (sum != null && sum.getGUID() != null) {
      return sum.getGUID();
    }
    return fromDescOrCatalog;
  }

  /**
   * Content types currently associated with {@code templateGuid}, keyed by UUID. Persist GUIDs are
   * {@code findContentTypes} catalog GUIDs (same as add). Descriptor {@code getContentTypeId()} is
   * remapped; a host-0 NODEDEF rebuild is never passed to lock/load/save.
   */
  private Map<Integer, IPSGuid> associatedContentTypeGuids(IPSGuid templateGuid) {
    Map<Integer, IPSGuid> out = new LinkedHashMap<>();
    if (templateGuid == null || contentDesign == null) {
      return out;
    }
    try {
      List<PSContentTemplateDesc> descs =
          contentDesign.loadAssociatedTemplates(null, false, false, currentSession(), currentUser());
      if (descs == null) {
        return out;
      }
      for (PSContentTemplateDesc desc : descs) {
        if (desc == null || !sameTemplate(desc.getTemplateId(), templateGuid)) {
          continue;
        }
        IPSGuid ctGuid = persistableContentTypeGuid(desc.getContentTypeId());
        if (ctGuid != null) {
          out.put(ctGuid.getUUID(), ctGuid);
        }
      }
    } catch (PSErrorResultsException e) {
      throw new WebApplicationException(
          "Could not save content-type associations; design lock required or held by another user",
          409);
    } catch (RuntimeException e) {
      throw e;
    } catch (Exception e) {
      throw new IllegalStateException("Could not load content-type associations", e);
    }
    return out;
  }

  private void addTemplateToContentType(IPSGuid ctGuid, IPSGuid templateGuid) {
    List<IPSGuid> next = new ArrayList<>(templateGuidsForContentType(ctGuid));
    if (!containsGuid(next, templateGuid)) {
      next.add(templateGuid);
    }
    saveTemplateGuids(ctGuid, next);
  }

  private void removeTemplateFromContentType(IPSGuid ctGuid, IPSGuid templateGuid) {
    List<IPSGuid> loaded = templateGuidsForContentType(ctGuid);
    List<IPSGuid> next = new ArrayList<>();
    for (IPSGuid g : loaded) {
      if (g != null && !sameTemplate(g, templateGuid)) {
        next.add(g);
      }
    }
    saveTemplateGuids(ctGuid, next);
  }

  private List<IPSGuid> templateGuidsForContentType(IPSGuid ctGuid) {
    try {
      List<PSContentTemplateDesc> descs =
          contentDesign.loadAssociatedTemplates(
              ctGuid, true, true, currentSession(), currentUser());
      List<IPSGuid> out = new ArrayList<>();
      if (descs != null) {
        for (PSContentTemplateDesc desc : descs) {
          if (desc != null && desc.getTemplateId() != null) {
            out.add(desc.getTemplateId());
          }
        }
      }
      return out;
    } catch (PSErrorResultsException e) {
      throw new WebApplicationException(
          "Could not save content-type associations; design lock required or held by another user",
          409);
    }
  }

  private void saveTemplateGuids(IPSGuid ctGuid, List<IPSGuid> templateIds) {
    try {
      contentDesign.saveAssociatedTemplates(
          ctGuid, templateIds, true, currentSession(), currentUser());
    } catch (PSErrorsException e) {
      if (isLockFailure(e)) {
        throw new WebApplicationException(
            "Could not save content-type associations; design lock required or held by another user",
            409);
      }
      log.error("Failed to save content-type associations: {}", e.getMessage(), e);
      throw new IllegalStateException("Failed to save content-type associations", e);
    }
  }

  /**
   * Site refs on PUT must all resolve before any mutation so an unknown site is a no-op 404
   * (same atomicity contract as unknown content types). GUID refs resolve by GUID, otherwise by
   * name. A {@code null} siteManager cannot persist associations.
   */
  private void validateAssociatedSites(List<NamedObjectRef> refs) {
    if (siteManager == null) {
      throw new WebApplicationException(
          "Could not save site associations; site manager is not configured", 503);
    }
    int i = 0;
    for (NamedObjectRef ref : refs) {
      if (ref == null) {
        throw new IllegalArgumentException("associatedSites[" + i + "] is null");
      }
      resolveAssociatedSite(ref, "associatedSites[" + i + "]");
      i++;
    }
  }

  /**
   * Replace the template's site/publishing associations (AS-04). Mirrors the Workbench save path
   * in {@code PSAssemblyDesignWs.saveTemplateWs}: add the template to desired sites missing it,
   * remove it from current sites no longer desired, persisting each touched site through {@code
   * IPSSiteManager}. The template design lock is already held (checked before mutation); a
   * missing site mid-replace is 404, a lock failure is 409.
   */
  private void replaceAssociatedSites(IPSAssemblyTemplate template, List<NamedObjectRef> refs) {
    if (siteManager == null) {
      throw new WebApplicationException(
          "Could not save site associations; site manager is not configured", 503);
    }
    if (template == null || template.getGUID() == null) {
      throw new IllegalStateException("Could not save site associations; template GUID missing");
    }
    Map<Integer, IPSSite> current = new LinkedHashMap<>();
    Map<Integer, Set<IPSGuid>> currentGuids = new LinkedHashMap<>();
    sitesUsingTemplate(template.getGUID(), current, currentGuids);
    Map<Integer, IPSSite> desired = new LinkedHashMap<>();
    int i = 0;
    for (NamedObjectRef ref : refs) {
      if (ref == null) {
        throw new IllegalArgumentException("associatedSites[" + i + "] is null");
      }
      IPSSite site = resolveAssociatedSite(ref, "associatedSites[" + i + "]");
      if (site.getGUID() != null) {
        desired.put(site.getGUID().getUUID(), site);
      }
      i++;
    }
    for (Map.Entry<Integer, IPSSite> e : desired.entrySet()) {
      if (!current.containsKey(e.getKey())) {
        addTemplateToSite(
            e.getValue().getGUID(),
            e.getValue().getName(),
            template,
            currentGuids.getOrDefault(e.getKey(), Set.of()));
      }
    }
    for (Map.Entry<Integer, IPSSite> e : current.entrySet()) {
      if (!desired.containsKey(e.getKey())) {
        removeTemplateFromSite(
            e.getValue().getGUID(),
            e.getValue().getName(),
            template.getGUID(),
            currentGuids.getOrDefault(e.getKey(), Set.of()));
      }
    }
  }

  /**
   * Sites currently publishing {@code templateGuid}, keyed by site UUID, from {@code
   * IPSSiteManager.findSiteTemplatesAssociations} (the same source as the GET read path). Fills
   * {@code currentGuids} with the association's template GUIDs per site so writers never read
   * the lazily-loaded site collection.
   */
  private void sitesUsingTemplate(
      IPSGuid templateGuid, Map<Integer, IPSSite> out, Map<Integer, Set<IPSGuid>> currentGuids) {
    if (templateGuid == null || siteManager == null) {
      return;
    }
    try {
      Map<PSPair<IPSGuid, String>, Collection<IPSGuid>> assoc =
          siteManager.findSiteTemplatesAssociations();
      if (assoc == null) {
        return;
      }
      for (Map.Entry<PSPair<IPSGuid, String>, Collection<IPSGuid>> entry : assoc.entrySet()) {
        collectSiteIfUsing(templateGuid, entry, out, currentGuids);
      }
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new IllegalStateException("Could not load site associations", e);
    }
  }

  private void collectSiteIfUsing(
      IPSGuid templateGuid,
      Map.Entry<PSPair<IPSGuid, String>, Collection<IPSGuid>> entry,
      Map<Integer, IPSSite> out,
      Map<Integer, Set<IPSGuid>> currentGuids) {
    if (entry == null || entry.getKey() == null || entry.getValue() == null) {
      return;
    }
    if (!templateUsedBySite(entry.getValue(), templateGuid)) {
      return;
    }
    IPSGuid siteGuid = entry.getKey().getFirst();
    if (siteGuid == null) {
      return;
    }
    try {
      IPSSite site = siteManager.loadSite(siteGuid);
      if (site == null || site.getGUID() == null) {
        return;
      }
      int uuid = site.getGUID().getUUID();
      out.put(uuid, site);
      Set<IPSGuid> guids = new LinkedHashSet<>();
      for (IPSGuid tg : entry.getValue()) {
        if (tg != null) {
          guids.add(tg);
        }
      }
      currentGuids.put(uuid, guids);
    } catch (PSNotFoundException e) {
      log.warn("Site association points at missing site {}", siteGuid, e);
    }
  }

  private IPSSite resolveAssociatedSite(NamedObjectRef ref, String field) {
    if (siteManager == null) {
      throw new WebApplicationException(
          "Could not save site associations; site manager is not configured", 503);
    }
    if (ref.getGuid() != null) {
      IPSGuid guid = siteGuidFromRestGuid(ref.getGuid(), field);
      if (guid != null) {
        try {
          return siteManager.loadSite(guid);
        } catch (PSNotFoundException e) {
          throw new WebApplicationException(field + " site not found", 404);
        }
      }
    }
    if (StringUtils.isNotBlank(ref.getName())) {
      String want = ref.getName().trim();
      if (want.contains("*")) {
        throw new IllegalArgumentException(field + " must not contain wildcards");
      }
      try {
        return siteManager.loadSite(want);
      } catch (PSNotFoundException e) {
        throw new WebApplicationException(field + " site not found: " + want, 404);
      }
    }
    throw new IllegalArgumentException(field + " requires name or guid");
  }

  private static IPSGuid siteGuidFromRestGuid(Guid guid, String field) {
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
      return new PSGuid(PSTypeEnum.SITE, guid.getUuid());
    }
    return null;
  }

  private void addTemplateToSite(
      IPSGuid siteGuid, String siteName, IPSAssemblyTemplate template, Set<IPSGuid> currentGuids) {
    Set<IPSGuid> next = new LinkedHashSet<>();
    if (currentGuids != null) {
      for (IPSGuid g : currentGuids) {
        if (g != null) {
          next.add(g);
        }
      }
    }
    next.add(template.getGUID());
    writeSiteTemplateSet(siteGuid, siteName, next);
  }

  private void removeTemplateFromSite(
      IPSGuid siteGuid, String siteName, IPSGuid templateGuid, Set<IPSGuid> currentGuids) {
    Set<IPSGuid> next = new LinkedHashSet<>();
    if (currentGuids != null) {
      for (IPSGuid g : currentGuids) {
        if (g != null && !sameTemplate(g, templateGuid)) {
          next.add(g);
        }
      }
    }
    writeSiteTemplateSet(siteGuid, siteName, next);
  }

  /**
   * Writes a site's full template set through the site manager (managed entity, in-session
   * mutation — detached read-modify-write cannot synchronize the lazily-loaded collection).
   */
  private void writeSiteTemplateSet(IPSGuid siteGuid, String siteName, Set<IPSGuid> templateGuids) {
    try {
      siteManager.saveSiteTemplateAssociations(siteGuid, templateGuids);
    } catch (PSNotFoundException e) {
      throw new WebApplicationException("Site not found: " + siteName, 404);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to save site associations for site {}: {}", siteName, e.getMessage(), e);
      throw new IllegalStateException("Failed to save site associations", e);
    }
  }

  private static boolean containsGuid(List<IPSGuid> guids, IPSGuid want) {
    for (IPSGuid g : guids) {
      if (sameTemplate(g, want)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Template identity: {@link IPSGuid#equals} (Workbench save path), then {@code longValue}, then
   * UUID. Host-0 longValue is UUID-only while equals uses packed m_guid.
   */
  private static boolean sameTemplate(IPSGuid a, IPSGuid b) {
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

  private IPSCatalogSummary resolveContentTypeSummary(NamedObjectRef ref, String field) {
    Map<Integer, IPSCatalogSummary> byUuid = contentTypeSummariesByUuid();
    if (ref.getGuid() != null) {
      int uuid = contentTypeUuidFromRestGuid(ref.getGuid());
      if (uuid > 0) {
        IPSCatalogSummary sum = byUuid.get(uuid);
        if (sum != null) {
          return sum;
        }
        throw new IllegalArgumentException(field + " content type not found: " + uuid);
      }
    }
    if (StringUtils.isNotBlank(ref.getName())) {
      String want = ref.getName().trim();
      if (want.contains("*")) {
        throw new IllegalArgumentException(field + " must not contain wildcards");
      }
      for (IPSCatalogSummary sum : byUuid.values()) {
        if (sum == null) {
          continue;
        }
        String wire = catalogWireName(sum.getName());
        if (want.equalsIgnoreCase(StringUtils.defaultString(wire))
            || want.equalsIgnoreCase(StringUtils.defaultString(sum.getName()))
            || want.equalsIgnoreCase(StringUtils.defaultString(sum.getLabel()))) {
          return sum;
        }
      }
      throw new IllegalArgumentException(field + " content type not found: " + want);
    }
    throw new IllegalArgumentException(field + " requires name or guid");
  }

  private static int contentTypeUuidFromRestGuid(Guid guid) {
    if (guid == null) {
      return 0;
    }
    if (StringUtils.isNotBlank(guid.getStringValue())) {
      try {
        IPSGuid g = ApiUtils.convertGuid(guid);
        return g != null ? g.getUUID() : 0;
      } catch (RuntimeException e) {
        throw new IllegalArgumentException("associatedContentTypes invalid guid", e);
      }
    }
    return guid.getUuid() > 0 ? guid.getUuid() : 0;
  }

  /**
   * Returns template summaries matching the supplied filter. Every populated filter is applied
   * (intersection): {@code contentId} (templates for that item's content type), {@code
   * contentTypeId}, {@code siteId} (site-template associations), {@code communityId} (templates
   * visible to the community through ACLs) and {@code workflowId} (templates for content types
   * allowed in the workflow). Zero/negative values are ignored; when no filter is populated all
   * templates are returned. An unknown content item or community is HTTP 404.
   */
  @Override
  public List<TemplateSummary> listTemplateSummaries(URI baseUri, TemplateFilter filter) {
    if (filter == null) {
      throw new IllegalArgumentException("TemplateFilter cannot be null");
    }
    try {
      var templates = resolveTemplateFilter(filter);
      return templates.stream()
          .map(ApiUtils::convertTemplateSummary)
          .collect(Collectors.toList());
    } catch (PSAssemblyException | PSErrorResultsException | RepositoryException e) {
      throw new WebApplicationException(e, 500);
    } catch (PSNotFoundException | PSServiceSecurityException e) {
      throw new WebApplicationException("Not Found", 404);
    }
  }

  private List<IPSAssemblyTemplate> resolveTemplateFilter(TemplateFilter filter)
      throws PSAssemblyException,
          PSErrorResultsException,
          PSNotFoundException,
          PSServiceSecurityException,
          RepositoryException {
    Set<Long> allowedUuids = null;
    if (filter.getContentId() > 0) {
      allowedUuids = intersect(allowedUuids, templateUuidsForContentId(filter.getContentId()));
    }
    if (filter.getContentTypeId() > 0) {
      allowedUuids =
          intersect(allowedUuids, templateUuidsForContentType(filter.getContentTypeId()));
    }
    if (filter.getSiteId() > 0) {
      allowedUuids = intersect(allowedUuids, templateUuidsForSite(filter.getSiteId()));
    }
    if (filter.getCommunityId() > 0) {
      allowedUuids = intersect(allowedUuids, templateUuidsForCommunity(filter.getCommunityId()));
    }
    if (filter.getWorkflowId() > 0) {
      allowedUuids = intersect(allowedUuids, templateUuidsForWorkflow(filter.getWorkflowId()));
    }
    List<IPSAssemblyTemplate> all = asmSvc.findTemplates(null, null, null, null, null, null, null);
    if (all == null || all.isEmpty()) {
      return List.of();
    }
    if (allowedUuids == null) {
      return all;
    }
    if (allowedUuids.isEmpty()) {
      return List.of();
    }
    Set<Long> allowed = allowedUuids;
    return all.stream()
        .filter(t -> t != null && t.getGUID() != null)
        .filter(t -> allowed.contains(templateUuid(t.getGUID())))
        .collect(Collectors.toList());
  }

  private Set<Long> templateUuidsForContentId(int contentId)
      throws PSAssemblyException, PSErrorResultsException, PSNotFoundException {
    var guids = new ArrayList<IPSGuid>();
    guids.add(PSGuidManagerLocator.getGuidMgr().makeGuid(contentId, PSTypeEnum.LEGACY_CONTENT));
    var items = contentwsService.loadItems(guids, false, false, false, false);
    if (items == null || items.isEmpty()) {
      throw new PSNotFoundException("Content Id: " + contentId + " not found.");
    }
    long contentTypeId = items.get(0).getContentTypeId();
    IPSGuid ctypeGuid = PSGuidManagerLocator.getGuidMgr().makeGuid(contentTypeId, PSTypeEnum.NODEDEF);
    return toUuidSet(asmSvc.findTemplatesByContentType(ctypeGuid));
  }

  private Set<Long> templateUuidsForContentType(int contentTypeId) throws PSAssemblyException {
    IPSGuid ctypeGuid = new PSGuid(PSTypeEnum.NODEDEF, contentTypeId);
    return toUuidSet(asmSvc.findTemplatesByContentType(ctypeGuid));
  }

  private Set<Long> templateUuidsForSite(int siteId) {
    Set<Long> out = new HashSet<>();
    if (siteManager == null) {
      return out;
    }
    Map<PSPair<IPSGuid, String>, Collection<IPSGuid>> assoc =
        siteManager.findSiteTemplatesAssociations();
    if (assoc == null) {
      return out;
    }
    for (var entry : assoc.entrySet()) {
      if (entry == null || entry.getKey() == null || entry.getValue() == null) {
        continue;
      }
      IPSGuid siteGuid = entry.getKey().getFirst();
      if (siteGuid == null || siteGuid.getUUID() != siteId) {
        continue;
      }
      for (IPSGuid templateGuid : entry.getValue()) {
        if (templateGuid != null) {
          out.add(templateUuid(templateGuid));
        }
      }
    }
    return out;
  }

  private Set<Long> templateUuidsForCommunity(int communityId)
      throws PSServiceSecurityException, PSNotFoundException {
    IPSBackEndRoleMgr roles = roleManager != null ? roleManager : PSRoleMgrLocator.getBackEndRoleManager();
    PSCommunity community =
        roles == null ? null : roles.loadCommunity(new PSGuid(PSTypeEnum.COMMUNITY_DEF, communityId));
    if (community == null || StringUtils.isBlank(community.getName())) {
      throw new PSNotFoundException("Community Id: " + communityId + " not found.");
    }
    IPSAclService acl = aclService != null ? aclService : PSAclServiceLocator.getAclService();
    Collection<IPSGuid> visible =
        acl.findObjectsVisibleToCommunities(List.of(community.getName()), PSTypeEnum.TEMPLATE);
    return toUuidSet(visible);
  }

  private Set<Long> templateUuidsForWorkflow(int workflowId)
      throws PSAssemblyException, RepositoryException {
    IPSContentMgr mgr = contentManager != null ? contentManager : PSContentMgrLocator.getContentMgr();
    List<IPSNodeDefinition> defs =
        mgr.findNodeDefinitionsByWorkflow(new PSGuid(PSTypeEnum.WORKFLOW, workflowId));
    Set<Long> out = new HashSet<>();
    if (defs == null) {
      return out;
    }
    for (IPSNodeDefinition def : defs) {
      if (def != null && def.getGUID() != null) {
        out.addAll(toUuidSet(asmSvc.findTemplatesByContentType(def.getGUID())));
      }
    }
    return out;
  }

  private static Set<Long> intersect(Set<Long> current, Set<Long> next) {
    if (current == null) {
      return new HashSet<>(next == null ? Set.of() : next);
    }
    if (next == null || next.isEmpty()) {
      current.clear();
      return current;
    }
    current.retainAll(next);
    return current;
  }

  private static Set<Long> toUuidSet(Collection<IPSAssemblyTemplate> templates) {
    Set<Long> out = new HashSet<>();
    if (templates == null) {
      return out;
    }
    for (IPSAssemblyTemplate template : templates) {
      if (template != null && template.getGUID() != null) {
        out.add(templateUuid(template.getGUID()));
      }
    }
    return out;
  }

  private static Set<Long> toUuidSet(Iterable<IPSGuid> guids) {
    Set<Long> out = new HashSet<>();
    if (guids == null) {
      return out;
    }
    for (IPSGuid guid : guids) {
      if (guid != null) {
        out.add(templateUuid(guid));
      }
    }
    return out;
  }

  private static long templateUuid(IPSGuid guid) {
    return (long) guid.getUUID();
  }
}
