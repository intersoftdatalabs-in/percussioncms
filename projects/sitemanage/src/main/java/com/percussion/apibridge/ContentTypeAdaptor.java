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

package com.percussion.apibridge;

import com.percussion.cms.objectstore.PSFolder;
import com.percussion.cms.objectstore.PSInvalidContentTypeException;
import com.percussion.cms.objectstore.PSItemDefinition;
import com.percussion.cms.objectstore.PSNavNameAliases;
import com.percussion.cms.objectstore.server.PSItemDefManager;
import com.percussion.design.objectstore.PSApplyWhen;
import com.percussion.design.objectstore.PSBackEndColumn;
import com.percussion.design.objectstore.PSBackEndTable;
import com.percussion.design.objectstore.PSChoiceFilter;
import com.percussion.design.objectstore.PSChoiceTableInfo;
import com.percussion.design.objectstore.PSChoices;
import com.percussion.design.objectstore.PSDefaultSelected;
import com.percussion.design.objectstore.PSConditional;
import com.percussion.design.objectstore.PSConditionalExit;
import com.percussion.design.objectstore.PSContentEditor;
import com.percussion.design.objectstore.PSContentEditorMapper;
import com.percussion.design.objectstore.PSContentEditorPipe;
import com.percussion.design.objectstore.PSContentEditorSharedDef;
import com.percussion.design.objectstore.PSContentEditorSystemDef;
import com.percussion.design.objectstore.PSContentTypeHelper;
import com.percussion.design.objectstore.PSControlRef;
import com.percussion.design.objectstore.PSDisplayMapper;
import com.percussion.design.objectstore.PSDisplayMapping;
import com.percussion.design.objectstore.PSDisplayText;
import com.percussion.design.objectstore.PSEntry;
import com.percussion.design.objectstore.PSExtensionCall;
import com.percussion.design.objectstore.PSExtensionCallSet;
import com.percussion.design.objectstore.PSExtensionParamValue;
import com.percussion.design.objectstore.PSField;
import com.percussion.design.objectstore.PSFieldSet;
import com.percussion.design.objectstore.PSNullEntry;
import com.percussion.design.objectstore.PSFieldTranslation;
import com.percussion.design.objectstore.PSFieldValidationRules;
import com.percussion.design.objectstore.IPSReplacementValue;
import com.percussion.design.objectstore.PSInputTranslations;
import com.percussion.design.objectstore.PSOutputTranslations;
import com.percussion.design.objectstore.PSParam;
import com.percussion.design.objectstore.PSPipe;
import com.percussion.design.objectstore.PSRule;
import com.percussion.design.objectstore.PSSearchProperties;
import com.percussion.design.objectstore.PSSharedFieldGroup;
import com.percussion.design.objectstore.PSSystemValidationException;
import com.percussion.design.objectstore.PSTableRef;
import com.percussion.design.objectstore.PSTableSet;
import com.percussion.design.objectstore.PSTextLiteral;
import com.percussion.design.objectstore.PSUnknownNodeTypeException;
import com.percussion.design.objectstore.PSUIDefinition;
import com.percussion.design.objectstore.PSUISet;
import com.percussion.design.objectstore.PSUrlRequest;
import com.percussion.design.objectstore.PSValidationRules;
import com.percussion.design.objectstore.PSVisibilityRules;
import com.percussion.design.objectstore.PSWorkflowInfo;
import com.percussion.extension.PSExtensionRef;
import com.percussion.rest.DesignGap;
import com.percussion.rest.Guid;
import com.percussion.rest.ObjectLockSummary;
import com.percussion.rest.contenttypes.ContentType;
import com.percussion.rest.contenttypes.ContentTypeChoiceCatalog;
import com.percussion.rest.contenttypes.ContentTypeChoiceDefaultSelected;
import com.percussion.rest.contenttypes.ContentTypeChoiceEntry;
import com.percussion.rest.contenttypes.ContentTypeChoiceFilter;
import com.percussion.rest.contenttypes.ContentTypeChoiceFilterField;
import com.percussion.rest.contenttypes.ContentTypeChoiceLookupParam;
import com.percussion.rest.contenttypes.ContentTypeChoiceNullEntry;
import com.percussion.rest.contenttypes.ContentTypeChoiceTable;
import com.percussion.rest.contenttypes.ContentTypeControlProperty;
import com.percussion.rest.contenttypes.ContentTypeDetail;
import com.percussion.rest.contenttypes.ContentTypeDesignLockException;
import com.percussion.rest.contenttypes.ContentTypeExport;
import com.percussion.rest.contenttypes.ContentTypeField;
import com.percussion.rest.contenttypes.ContentTypeFieldConditional;
import com.percussion.rest.contenttypes.ContentTypeFieldControlProperties;
import com.percussion.rest.contenttypes.ContentTypeFieldRule;
import com.percussion.rest.contenttypes.ContentTypeFieldRuleExpressions;
import com.percussion.rest.contenttypes.ContentTypeFieldSet;
import com.percussion.rest.contenttypes.ContentTypeFilter;
import com.percussion.rest.contenttypes.ContentTypeIcon;
import com.percussion.rest.contenttypes.ContentTypeItemExit;
import com.percussion.rest.contenttypes.ContentTypeItemExitParam;
import com.percussion.rest.contenttypes.ContentTypeItemExits;
import com.percussion.rest.contenttypes.ContentTypeSearchIndexing;
import com.percussion.rest.contenttypes.IContentTypesAdaptor;
import com.percussion.rest.contenttypes.NamedObjectRef;
import com.percussion.server.PSServer;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.assembly.PSAssemblyServiceLocator;
import com.percussion.services.catalog.IPSCatalogSummary;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.catalog.data.PSObjectSummary;
import com.percussion.services.locking.data.PSObjectLock;
import com.percussion.services.locking.data.PSObjectLockSummary;
import com.percussion.services.contentmgr.IPSContentMgr;
import com.percussion.services.contentmgr.PSContentMgrLocator;
import com.percussion.services.contentmgr.data.PSContentTypeWorkflow;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.PSWorkflowServiceLocator;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.util.PSCollection;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.xml.PSXmlDocumentBuilder;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.utils.string.PSStringUtils;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.PSErrorsException;
import com.percussion.webservices.PSLockErrorException;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.content.PSContentWsLocator;
import com.percussion.webservices.system.IPSSystemDesignWs;
import com.percussion.webservices.system.PSSystemWsLocator;
import com.percussion.xml.PSXmlDocumentBuilder;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.StringReader;
import java.net.URI;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.xml.sax.SAXException;

@PSSiteManageBean
public class ContentTypeAdaptor implements IContentTypesAdaptor {

  private static final Logger log = LogManager.getLogger(ContentTypeAdaptor.class);

  /** Typical design-session lock duration in minutes ({@link PSObjectLock#LOCK_INTERVAL}). */
  static final long DESIGN_LOCK_MINUTES = PSObjectLock.LOCK_INTERVAL / 60_000L;

  static final String DEFAULT_TEXT_CONTROL = "sys_EditBox";
  /**
   * Container control for a complex-child display mapping. Workbench authors {@code sys_Table}
   * on the set container (see {@code rxs_cetest3.xml}: {@code <FieldRef>child_1</FieldRef>} →
   * {@code sys_Table} + nested {@code DisplayMapper}); editor-app init
   * ({@code PSDisplayFieldBuilder}) NPEs when the container control is null, so REST-created
   * child sets must carry it or design save fails.
   */
  static final String COMPLEX_CHILD_CONTAINER_CONTROL = "sys_Table";

  private static final int MAX_FIELD_NAME_LENGTH = 50;
  private static final int MAX_ICON_BYTES = 1024 * 1024;
  private static final Set<String> ALLOWED_ICON_EXTENSIONS =
      Set.of(".png", ".gif", ".jpg", ".jpeg", ".ico");

  private final IPSContentDesignWs designSvc;
  private final PSItemDefManager itemDefManager;
  private final IPSSystemDesignWs systemDesign;
  private final BooleanSupplier adminChecker;
  private final IPSAssemblyService assemblyService;
  private final IPSWorkflowService workflowService;
  private final ContentTypeLocalFieldColumnSchema localFieldColumnSchema;
  private Supplier<Path> rxDirSupplier =
      () -> {
        File rx = PSServer.getRxDir();
        return rx != null ? rx.toPath() : null;
      };

  /** Injected by Spring in production; unused when {@link #adminChecker} is overridden in tests. */
  @Autowired(required = false)
  private IPSUserService userService;

  public ContentTypeAdaptor() {
    this(
        PSContentWsLocator.getContentDesignWebservice(),
        PSItemDefManager.getInstance(),
        PSSystemWsLocator.getSystemDesignWebservice(),
        null,
        null,
        null,
        new JdbcContentTypeLocalFieldColumnSchema());
  }

  /** Package-visible test hook for overriding CMS root directory during icon upload tests. */
  void setRxDirSupplier(Supplier<Path> rxDirSupplier) {
    this.rxDirSupplier =
        rxDirSupplier != null
            ? rxDirSupplier
            : () -> {
              File rx = PSServer.getRxDir();
              return rx != null ? rx.toPath() : null;
            };
  }

  /** Package-visible for unit tests that inject design web services and Admin gate. */
  ContentTypeAdaptor(
      IPSContentDesignWs designSvc,
      PSItemDefManager itemDefManager,
      IPSSystemDesignWs systemDesign,
      BooleanSupplier adminChecker) {
    this(designSvc, itemDefManager, systemDesign, adminChecker, null, null);
  }

  /**
   * Package-visible for unit tests that inject design web services and the assembly service (no
   * Admin gate). Defaults to an always-allow Admin check so tests can focus on the lock / template
   * save flow without wiring a user service.
   */
  ContentTypeAdaptor(
      IPSContentDesignWs designSvc,
      PSItemDefManager itemDefManager,
      IPSSystemDesignWs systemDesign,
      IPSAssemblyService assemblyService) {
    this(designSvc, itemDefManager, systemDesign, () -> true, assemblyService, null);
  }

  /**
   * Package-visible for unit tests that inject design web services, Admin gate, and a workflow
   * service mock. Assembly service falls back to the locator.
   */
  ContentTypeAdaptor(
      IPSContentDesignWs designSvc,
      PSItemDefManager itemDefManager,
      IPSSystemDesignWs systemDesign,
      BooleanSupplier adminChecker,
      IPSWorkflowService workflowService) {
    this(designSvc, itemDefManager, systemDesign, adminChecker, null, workflowService);
  }

  ContentTypeAdaptor(
      IPSContentDesignWs designSvc,
      PSItemDefManager itemDefManager,
      IPSSystemDesignWs systemDesign,
      BooleanSupplier adminChecker,
      IPSAssemblyService assemblyService,
      IPSWorkflowService workflowService) {
    this(
        designSvc,
        itemDefManager,
        systemDesign,
        adminChecker,
        assemblyService,
        workflowService,
        ContentTypeLocalFieldColumnSchema.noop());
  }

  /**
   * Package-visible for unit tests that inject design web services, Admin gate, and a local-field
   * column schema (must not stub past the ALTER on persist tests).
   */
  ContentTypeAdaptor(
      IPSContentDesignWs designSvc,
      PSItemDefManager itemDefManager,
      IPSSystemDesignWs systemDesign,
      BooleanSupplier adminChecker,
      ContentTypeLocalFieldColumnSchema localFieldColumnSchema) {
    this(
        designSvc,
        itemDefManager,
        systemDesign,
        adminChecker,
        null,
        null,
        localFieldColumnSchema);
  }

  ContentTypeAdaptor(
      IPSContentDesignWs designSvc,
      PSItemDefManager itemDefManager,
      IPSSystemDesignWs systemDesign,
      BooleanSupplier adminChecker,
      IPSAssemblyService assemblyService,
      IPSWorkflowService workflowService,
      ContentTypeLocalFieldColumnSchema localFieldColumnSchema) {
    this.designSvc = designSvc;
    this.itemDefManager = itemDefManager;
    this.systemDesign = systemDesign;
    this.adminChecker = adminChecker != null ? adminChecker : this::isCurrentUserAdmin;
    this.assemblyService = assemblyService;
    this.workflowService = workflowService;
    this.localFieldColumnSchema =
        localFieldColumnSchema != null
            ? localFieldColumnSchema
            : ContentTypeLocalFieldColumnSchema.noop();
  }

  /***
   * List all content types available to the System
   * @param baseUri Requesting URI
   * @return A list of all available Content Types
   */
  @Override
  public List<ContentType> listContentTypes(URI baseUri) {
    var ret = new ArrayList<ContentType>();
    var types = designSvc.findContentTypes("*");
    for (var s : types) {
      ret.add(ApiUtils.convertContentType(s));
    }
    return ret;
  }

  /***
   * List ContentTypes available for the specified Site
   * @param baseUri Originating URI
   * @param siteId Site Id for Site to filter Types by
   * @return An array of ContentTypes
   */
  @Override
  public List<ContentType> listContentTypes(URI baseUri, int siteId) {
    return null;
  }

  /***
   * List ContentTypes available for the specified Site
   * @param baseUri Originating URI
   * @param filter A ContentTypeFilter that can be used to filter content types.
   * @return An array of ContentTypes
   */
  @Override
  public List<ContentType> listContentTypesByFilter(URI baseUri, ContentTypeFilter filter) {
    return null;
  }

  @Override
  public ContentTypeDetail createContentType(URI baseUri, ContentTypeDetail body) {
    requireAdmin();
    if (body == null || StringUtils.isBlank(body.getName())) {
      throw new IllegalArgumentException("name is required");
    }
    String name = body.getName().trim();
    if (containsWhitespace(name)) {
      throw new IllegalArgumentException("name cannot contain spaces");
    }
    if (name.contains("*")) {
      throw new IllegalArgumentException("name must not contain wildcards");
    }
    requireSessionUserForLock();
    String session = currentSession();
    String user = currentUser();
    assertNameUnique(name);
    // #8348: resolve initial workflow refs before createContentTypes allocates identity/lock,
    // so an unknown workflow is a 400 with nothing created (no leaked lock or burned GUID).
    validateInitialWorkflows(body);
    try {
      List<PSItemDefinition> created =
          designSvc.createContentTypes(Collections.singletonList(name), session, user);
      if (created == null || created.isEmpty() || created.get(0) == null) {
        throw new IllegalStateException("Design WS createContentTypes returned empty");
      }
      PSItemDefinition def = created.get(0);
      // Identity assigned by createContentTypes; never steal an existing typeId/lock.
      int keepTypeId = def.getTypeId();
      // Design-WS default is enabled=true; set it explicitly so omitted JSON is usable.
      if (body.getEnabled() == null) {
        def.setEnabled(true);
      }
      applyMetaUpdates(def, body);
      // #8348: initial workflows chain into the same create flow (applied before the first
      // save below) so the create wizard's Communities & Workflows step persists atomically
      // with the new type instead of requiring a follow-up locked PUT.
      applyWorkflowUpdates(def, body);
      if (keepTypeId > 0) {
        def.setTypeId(keepTypeId);
        def.setId(keepTypeId);
        if (def.getContentEditor() != null) {
          def.getContentEditor().setContentType(keepTypeId);
        }
      }
      // Empty default template cannot start: main_editor needs one local mapping (#4905).
      ensureNewContentTypeHasLocalField(def);
      PSField seeded = findField(def, NEW_CONTENT_TYPE_TITLE_FIELD);
      if (seeded != null) {
        localFieldColumnSchema.ensureNewContentTypeTable(
            physicalTableName(tableForLocalField(def, seeded)), columnNameOf(seeded));
      }
      // Workbench Finish: persist the new type and release the create lock.
      designSvc.saveContentTypes(Collections.singletonList(def), true, session, user);
      PSItemDefinition reloaded = reloadItemDef(name);
      return reloaded != null ? toDetail(reloaded) : toDetail(def);
    } catch (WebApplicationException | IllegalStateException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw mapCreateNameCollision(name, e);
    } catch (PSErrorException e) {
      throw mapCreatePersistFailure(name, e, "Failed to create content type");
    } catch (PSErrorsException e) {
      throw mapCreatePersistFailure(name, e, "Failed to save new content type");
    } catch (Exception e) {
      log.error("Failed to create content type {}: {}", name, e.getMessage(), e);
      throw new IllegalStateException("Failed to create content type", e);
    }
  }

  @Override
  public ContentTypeDetail importContentType(URI baseUri, String xml) {
    requireAdmin();
    requireSessionUserForLock();
    PSItemDefinition parsed = parseDesignXml(xml);
    String name = validateNewContentTypeName(parsed.getName());
    assertNameUnique(name);
    String session = currentSession();
    String user = currentUser();
    try {
      List<PSItemDefinition> created =
          designSvc.createContentTypes(Collections.singletonList(name), session, user);
      if (created == null || created.isEmpty() || created.get(0) == null) {
        throw new IllegalStateException("Design WS createContentTypes returned empty");
      }
      PSItemDefinition dest = created.get(0);
      int keepTypeId = dest.getTypeId();
      String keepAppName = dest.getAppName();
      String keepEditorUrl = dest.getEditorUrl();
      applyDesignXml(dest, xml, keepTypeId, keepAppName, keepEditorUrl, name);
      dest.setName(name);
      dest.setTypeId(keepTypeId);
      dest.setId(keepTypeId);
      if (dest.getContentEditor() != null) {
        dest.getContentEditor().setContentType(keepTypeId);
      }
      // New object lock is ours; release=true so import does not leave a held lock.
      designSvc.saveContentTypes(Collections.singletonList(dest), true, session, user);
      PSItemDefinition reloaded = reloadItemDef(name);
      return reloaded != null ? toDetail(reloaded) : toDetail(dest);
    } catch (WebApplicationException | IllegalStateException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw mapCreateNameCollision(name, e);
    } catch (PSErrorException e) {
      throw mapCreatePersistFailure(name, e, "Failed to import content type");
    } catch (PSErrorsException e) {
      if (hasLockError(e.getErrors())) {
        throw lockConflict(e, "Could not import content type");
      }
      throw mapCreatePersistFailure(name, e, "Failed to save imported content type");
    } catch (PSUnknownNodeTypeException e) {
      throw new IllegalArgumentException("invalid content-type design XML", e);
    } catch (Exception e) {
      if (isAlreadyExistsFailure(e)) {
        throw new WebApplicationException("Content type already exists: " + name, 409);
      }
      log.error(
          "Failed to import content type {} ({}): {}",
          name,
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new IllegalStateException("Failed to import content type", e);
    }
  }

  @Override
  public ContentTypeDetail copyContentType(URI baseUri, String idOrName, String newName) {
    requireAdmin();
    String target = validateNewContentTypeName(newName);
    assertNameUnique(target);
    if (StringUtils.isBlank(idOrName)) {
      return null;
    }
    try {
      IPSGuid guid = resolveExistingContentTypeGuid(idOrName.trim());
      if (guid == null) {
        return null;
      }
      List<PSItemDefinition> loaded;
      try {
        loaded =
            designSvc.loadContentTypes(
                Collections.singletonList(guid), false, false, currentSession(), currentUser());
      } catch (PSErrorResultsException e) {
        if (isNotFoundError(e)) {
          return null;
        }
        throw new IllegalStateException("Failed to copy content type", e);
      }
      if (loaded == null || loaded.isEmpty() || loaded.get(0) == null) {
        return null;
      }
      PSItemDefinition source = loaded.get(0);
      if (isUncopyableSystemContentType(source)) {
        throw new IllegalArgumentException(
            "System content type cannot be copied: " + source.getName());
      }
      String xml = renameDesignXmlName(toDesignXml(source), target, source.getName());
      return importContentType(baseUri, xml);
    } catch (WebApplicationException | IllegalArgumentException | IllegalStateException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to copy content type {} -> {}: {}", idOrName, target, e.getMessage(), e);
      throw new IllegalStateException("Failed to copy content type", e);
    }
  }

  /**
   * Folder and Managed Navigation types share product tables and must not be cloned as a new type.
   */
  static boolean isUncopyableSystemContentType(PSItemDefinition def) {
    if (def == null) {
      return false;
    }
    String name = StringUtils.defaultString(def.getName());
    if ("Folder".equalsIgnoreCase(name)
        || def.getTypeId() == PSFolder.FOLDER_CONTENT_TYPE_ID
        || PSNavNameAliases.isNavTypeName(name)
        || PSNavNameAliases.isWellKnownNavTypeId(def.getTypeId())) {
      return true;
    }
    return false;
  }

  /**
   * Rewrite the summary name and any design tokens that embed {@code sourceName} (table refs,
   * field-set names) so the copy does not reuse the source type's tables.
   */
  static String renameDesignXmlName(String xml, String newName, String sourceName) {
    Element root = parseItemDefRoot(xml);
    boolean found = false;
    for (Node child = root.getFirstChild(); child != null; child = child.getNextSibling()) {
      if (child instanceof Element el && "PSXItemDefSummary".equals(el.getNodeName())) {
        el.setAttribute("name", newName);
        found = true;
      }
    }
    if (!found) {
      throw new IllegalArgumentException("content-type design XML is missing name");
    }
    if (StringUtils.isNotBlank(sourceName) && !sourceName.equals(newName)) {
      rewriteEmbeddedTypeName(root, sourceName, newName);
    }
    return PSXmlDocumentBuilder.toString(root.getOwnerDocument());
  }

  private static void rewriteEmbeddedTypeName(Node node, String sourceName, String newName) {
    if (node instanceof Element el) {
      var attrs = el.getAttributes();
      for (int i = 0; i < attrs.getLength(); i++) {
        Node attr = attrs.item(i);
        String value = attr.getNodeValue();
        if (value != null && value.contains(sourceName)) {
          attr.setNodeValue(value.replace(sourceName, newName));
        }
      }
    }
    for (Node child = node.getFirstChild(); child != null; child = child.getNextSibling()) {
      if (child.getNodeType() == Node.TEXT_NODE) {
        String value = child.getNodeValue();
        if (value != null && value.contains(sourceName)) {
          child.setNodeValue(value.replace(sourceName, newName));
        }
      } else {
        rewriteEmbeddedTypeName(child, sourceName, newName);
      }
    }
  }

  @Override
  public ContentTypeDetail getContentType(URI baseUri, String idOrName) {
    if (StringUtils.isBlank(idOrName)) {
      return null;
    }
    try {
      PSItemDefinition def = resolveItemDef(idOrName.trim(), true);
      if (def == null) {
        return null;
      }
      return toDetail(def);
    } catch (PSInvalidContentTypeException e) {
      log.debug("Content type not found: {}", idOrName);
      return null;
    } catch (Exception e) {
      log.error("Failed to load content type {}: {}", idOrName, e.getMessage(), e);
      throw new RuntimeException(
          "Failed to load content type (" + e.getClass().getName() + "): " + e.getMessage(), e);
    }
  }

  @Override
  public ContentTypeExport exportContentType(URI baseUri, String idOrName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      return null;
    }
    try {
      IPSGuid guid = resolveExistingContentTypeGuid(idOrName.trim());
      if (guid == null) {
        return null;
      }
      List<PSItemDefinition> loaded;
      try {
        loaded =
            designSvc.loadContentTypes(
                Collections.singletonList(guid), false, false, currentSession(), currentUser());
      } catch (PSErrorResultsException e) {
        if (isNotFoundError(e)) {
          log.debug("Content type export not found {}: {}", idOrName, e.getMessage());
          return null;
        }
        throw new IllegalStateException("Failed to export content type", e);
      }
      if (loaded == null || loaded.isEmpty() || loaded.get(0) == null) {
        return null;
      }
      PSItemDefinition def = loaded.get(0);
      ContentTypeExport exported = new ContentTypeExport();
      exported.setName(def.getName());
      exported.setXml(toDesignXml(def));
      return exported;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalStateException e) {
      throw e;
    } catch (Exception e) {
      log.error(
          "Failed to export content type {} ({}): {}",
          idOrName,
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new IllegalStateException("Failed to export content type", e);
    }
  }

  /**
   * Workbench-equivalent design XML for a loaded item definition ({@link PSItemDefinition#toXml}).
   */
  static String toDesignXml(PSItemDefinition def) {
    if (def == null) {
      throw new IllegalArgumentException("content type is required");
    }
    try {
      var xml = def.toXml(PSXmlDocumentBuilder.createXmlDocument());
      if (xml == null) {
        throw new IllegalStateException("Failed to serialize content type design XML");
      }
      return PSXmlDocumentBuilder.toString(xml);
    } catch (IllegalStateException e) {
      throw e;
    } catch (RuntimeException e) {
      throw new IllegalStateException("Failed to serialize content type design XML", e);
    }
  }

  private PSItemDefinition resolveItemDef(String idOrName) throws PSInvalidContentTypeException {
    return resolveItemDef(idOrName, false);
  }

  /**
   * Resolve a content type from the running item-def cache.
   *
   * @param includeDisabledFromStore when {@code true}, a cache miss falls back to the
   *     object store so disabled types (unregistered from the editor cache) still load.
   *     GET detail, enable/disable (CD-13), search indexing (CD-10), GET/PUT icon (CD-11), and
   *     DELETE pass {@code true}; other callers keep the pre-CD-13 cache-only 404 for disabled
   *     types.
   */
  private PSItemDefinition resolveItemDef(String idOrName, boolean includeDisabledFromStore)
      throws PSInvalidContentTypeException {
    try {
      // Prefer numeric uuid
      if (StringUtils.isNumeric(idOrName)) {
        long uuid = Long.parseLong(idOrName);
        return itemDefManager.getItemDef(uuid, PSItemDefManager.COMMUNITY_ANY);
      }
      // Guid string forms: 0-2-301 or 0-301
      if (idOrName.contains("-")) {
        try {
          PSGuid g = new PSGuid(idOrName);
          if (g.getType() == 0) {
            g = new PSGuid(PSTypeEnum.NODEDEF, g.getUUID());
          }
          return itemDefManager.getItemDef(g.getUUID(), PSItemDefManager.COMMUNITY_ANY);
        } catch (PSInvalidContentTypeException e) {
          throw e;
        } catch (Exception ignore) {
          // fall through to name
        }
      }
      return itemDefManager.getItemDef(idOrName, PSItemDefManager.COMMUNITY_ANY);
    } catch (PSInvalidContentTypeException e) {
      if (includeDisabledFromStore) {
        PSItemDefinition fromStore = loadItemDefFromObjectStore(idOrName);
        if (fromStore != null) {
          return fromStore;
        }
      }
      throw e;
    }
  }

  /**
   * Object-store load when the item-def cache no longer has a running editor
   * (disabled content types unregister). Used so GET {@code enabled} still
   * reflects the saved application flag (CD-13). Package-visible for tests.
   */
  PSItemDefinition loadItemDefFromObjectStore(String idOrName) {
    try {
      IPSGuid guid = resolveExistingContentTypeGuid(idOrName);
      if (guid == null) {
        return null;
      }
      return PSContentTypeHelper.loadItemDef(guid);
    } catch (Exception e) {
      log.debug(
          "Object-store content type load after cache miss {}: {}: {}",
          idOrName,
          e.getClass().getName(),
          e.getMessage(),
          e);
      return null;
    }
  }

  private ContentTypeDetail toDetail(PSItemDefinition def) {
    ContentTypeDetail detail = new ContentTypeDetail();
    detail.setName(def.getName());
    detail.setLabel(def.getLabel());
    detail.setDescription(def.getDescription());
    detail.setEnabled(def.isEnabled());
    detail.setHideFromMenu(def.isHidden());
    detail.setAppName(def.getAppName());
    detail.setEditorUrl(def.getEditorUrl());
    detail.setGuid(ApiUtils.convertGuid(new PSGuid(PSTypeEnum.NODEDEF, def.getTypeId())));

    Map<String, String> controlByField = new HashMap<>();
    Map<String, List<ContentTypeControlProperty>> controlPropsByField = new HashMap<>();
    boolean controlsResolved = mapControls(def, controlByField, controlPropsByField);
    List<ContentTypeField> fields = new ArrayList<>();

    PSFieldSet parentFs = def.getFieldSet();
    if (parentFs != null) {
      addDirectFieldsFromSet(parentFs, null, controlByField, controlPropsByField, fields);
      addNestedSimpleChildFields(def, parentFs, controlByField, controlPropsByField, fields);
      for (PSFieldSet child : def.getComplexChildren()) {
        if (child != null && StringUtils.isNotBlank(child.getName())) {
          addFieldsFromSet(child, child.getName(), controlByField, controlPropsByField, fields);
        }
      }
    }
    // Shared/system gap-fill only when the parent mapper walked (#7873):
    // without a content editor the detail is already degraded, and the
    // owning-definition lookup belongs to the include flow, not the read.
    if (controlsResolved) {
      fillSharedAndSystemControlGaps(def, controlByField, fields);
    }
    assignParentFieldSequences(displayMapperOfStatic(def), fields);
    assignChildFieldSequences(def, fields);
    detail.setFields(fields);
    List<ContentTypeFieldSet> fieldSetDetails = toFieldSets(def);
    detail.setFieldSets(fieldSetDetails);
    detail.setChildFieldSets(fieldSetNames(fieldSetDetails));

    IPSGuid ctGuid = new PSGuid(PSTypeEnum.NODEDEF, def.getTypeId());
    int defaultWfId = def.getContentEditor() != null ? def.getContentEditor().getWorkflowId() : -1;
    // Always set non-null lists on GET so wire shape stays [] not omitted (NON_NULL include).
    detail.setAllowedWorkflows(loadWorkflows(ctGuid, defaultWfId, def.getContentEditor()));
    if (defaultWfId > 0) {
      detail.setDefaultWorkflow(toWorkflowRef(defaultWfId, true));
    }
    detail.setAllowedTemplates(loadTemplates(ctGuid));

    detail.setDesignGaps(contentTypeDesignGaps(controlsResolved));
    return detail;
  }

  /**
   * Root mapper field-set {@code isUserSearchable} (CD-10). Workbench default is on when the
   * field-set is absent.
   */
  private static ContentTypeSearchIndexing toSearchIndexing(PSItemDefinition def) {
    PSFieldSet fs = def.getFieldSet();
    boolean searchable = fs == null || fs.isUserSearchable();
    return new ContentTypeSearchIndexing(searchable);
  }

  /** Persist Workbench type-level search indexing on the mapper root field-set. */
  private static void applyRootFieldSetSearchable(PSItemDefinition def, boolean searchable) {
    PSFieldSet fs = def.getFieldSet();
    if (fs == null) {
      throw new IllegalStateException("Content type has no mapper field-set");
    }
    fs.setUserSearchable(searchable);
  }

  /**
   * Structured designGaps for content-type detail (REST-GAPS-01). Package-visible for unit tests.
   */
  static List<DesignGap> contentTypeDesignGaps(boolean controlsResolved) {
    List<DesignGap> gaps = new ArrayList<>();
    gaps.add(
        DesignGap.of(
              "CT_FIELD_RULE_EXPR",
              "Field rule expressions: GET/PUT .../fields/{fieldName}/ruleExpressions"
                  + " (held lock for write). Detail field rows remain summary strings."
                  + " Field-validation apply-when is writable on PUT (empty clears, omit"
                  + " preserves) and editable in the Developer editor Field rule expressions"
                  + " section after lock. Control property values:"
                  + " GET/PUT .../fields/{fieldName}/controlProperties"));
    gaps.add(
        DesignGap.of(
            "CT_ITEM_EXITS",
            "Item-level exits/validations: GET/PUT /contenttypes/{idOrName}/itemExits"
                + " (held lock for write). Apply-when on translations/validations is writable"));
    gaps.add(
        DesignGap.of(
            "CT_CREATE_DELETE",
            "Create via POST /contenttypes. Rename via PUT /contenttypes/{idOrName}/name"
                + " (held lock). Hide from menu via PUT /contenttypes/{idOrName}/hideFromMenu"
                + " (held lock; also accepted on bulk PUT detail). DELETE"
                + " /contenttypes/{idOrName} requires a held"
                + " design lock. PUT save requires a held design lock for"
                + " label/description/enabled, field searchable/occurrence, workflows (+ default),"
                + " and templates"));
    gaps.add(
        DesignGap.of(
            "CT_FIELD_CREATE_DELETE",
            "Local field create/delete: POST/DELETE /contenttypes/{idOrName}/fields"
                + " (held lock). Optional fieldSet names an existing child or creates a named"
                + " complex child. Include system/shared: POST .../fields/include (CD-04)."
                + " Parent field order: fields[].sequence on PUT detail (held lock). Child"
                + " field-set order: fields[].sequence plus fieldSet on PUT detail (held lock);"
                + " the Developer editor Fields table ships per-set Move up / Move down plus"
                + " save."));
    gaps.add(
        DesignGap.of(
            "CT_SHARED_FIELD_INCLUSION",
            "Include system/shared fields: POST /contenttypes/{idOrName}/fields/include"
                + " (held lock, Admin). Origin stays system/shared. The Developer editor"
                + " ships the include picker plus shared-field detach"
                + " (DELETE .../fields/include/{fieldName})"));
    gaps.add(
        DesignGap.of(
            "CT_WF_TEMPLATE_ASSOC_SEMANTICS",
            "Workflow/template associations: full replace when lists are supplied on PUT; omit"
                + " lists to leave unchanged; empty allowedWorkflows clears associations"));
    gaps.add(
        DesignGap.of(
            "CT_TEMPLATE_ASSOC_SAVE_ORDER",
            "Template association save is a separate design write after content-type save; if it"
                + " fails, meta/field/workflow changes may already be committed"));
    gaps.add(
        DesignGap.of(
            "CT_ICON_STRATEGY",
            "Icon strategy: GET/PUT /contenttypes/{idOrName}/icon (held lock for write)."
                + " source none|specified|fromFileField. none clears value. The Developer"
                + " editor ships the SPA picker, PUT save, and binary upload"
                + " (POST .../icon/upload)"));
    gaps.add(
        DesignGap.of(
            "CT_SEARCH_INDEXING",
            "Type-level search indexing: GET/PUT /contenttypes/{idOrName}/searchIndexing"
                + " (held lock for write). Default is on. Per-field searchable is a separate PUT"
                + " detail flag. The Developer editor Properties section exposes the toggle"));
    gaps.add(
        DesignGap.of(
            "CT_IMPORT_EXPORT",
            "Import: POST /contenttypes/import (Admin, create-only, 409 on name collision)."
                + " Export: GET /contenttypes/{idOrName}/export (no lock steal). The Developer"
                + " editor ships export download plus the import wizard"));
    if (!controlsResolved) {
      gaps.add(
          DesignGap.of(
              "CT_CONTROL_RESOLUTION",
              "Display control/label resolution failed for this content type"));
    }
    return gaps;
  }

  @Override
  public ContentTypeDetail updateContentType(URI baseUri, String idOrName, ContentTypeDetail body) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    if (body == null) {
      throw new IllegalArgumentException("body is required");
    }
    requireSessionUserForLock();
    String session = currentSession();
    String user = currentUser();

    try {
      String trimmed = idOrName.trim();
      IPSGuid ctGuid = resolveExistingContentTypeGuid(trimmed);
      if (ctGuid == null) {
        return null;
      }
      requireHeldLock(ctGuid);
      List<PSItemDefinition> locked;
      try {
        locked =
            designSvc.loadContentTypes(
                Collections.singletonList(ctGuid), true, false, session, user);
      } catch (PSErrorResultsException e) {
        throwLockOrNotFound(e, idOrName, true);
        return null;
      }
      if (locked == null || locked.isEmpty() || locked.get(0) == null) {
        return null;
      }
      PSItemDefinition def = locked.get(0);
      applyMetaUpdates(def, body);
      applyFieldUpdates(def, trimmed, body.getFields());
      applyWorkflowUpdates(def, body);
      boolean needTemplates = body.getAllowedTemplates() != null;
      // Pre-validate template refs before the content-type save so an unknown
      // name/guid fails fast (400) with nothing persisted. The two design writes
      // still share no rollback — a failure inside saveAssociatedTemplates itself
      // remains partial success (see error text below).
      List<IPSGuid> templateGuids =
          needTemplates ? resolveTemplateGuids(body.getAllowedTemplates()) : List.of();
      try {
        // Keep the held design lock after save; clients release via POST .../unlock.
        designSvc.saveContentTypes(Collections.singletonList(def), false, session, user);
      } catch (PSErrorsException e) {
        log.error("Failed to save content type {}: {}", idOrName, e.getMessage(), e);
        throw new IllegalStateException("Failed to save content type", e);
      }
      if (needTemplates) {
        try {
          designSvc.saveAssociatedTemplates(ctGuid, templateGuids, false, session, user);
        } catch (PSErrorsException e) {
          log.error(
              "Failed to save template associations for {} (content type already saved): {}",
              idOrName,
              e.getMessage(),
              e);
          throw new IllegalStateException(
              "Content type meta/fields/workflows saved, but template associations failed —"
                  + " retry template update",
              e);
        }
      }
      PSItemDefinition reloaded = reloadItemDef(idOrName.trim());
      return reloaded != null ? toDetail(reloaded) : toDetail(def);
    } catch (IllegalArgumentException | IllegalStateException | WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to update content type {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to update content type", e);
    }
  }

  @Override
  public ObjectLockSummary lockContentType(URI baseUri, String idOrName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      return null;
    }
    String session = currentSession();
    String user = currentUser();
    requireSessionUserForLock();
    IPSGuid ctGuid = resolveExistingContentTypeGuid(idOrName.trim());
    if (ctGuid == null) {
      return null;
    }
    try {
      List<PSItemDefinition> locked =
          designSvc.loadContentTypes(Collections.singletonList(ctGuid), true, false, session, user);
      if (locked == null || locked.isEmpty() || locked.get(0) == null) {
        return null;
      }
      return toLockSummary(session, user, remainingLockMinutes(ctGuid));
    } catch (PSErrorResultsException e) {
      throwLockOrNotFound(e, idOrName, true);
      return null;
    }
  }

  @Override
  public Boolean unlockContentType(URI baseUri, String idOrName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      return null;
    }
    String session = currentSession();
    String user = currentUser();
    requireSessionUserForLock();
    IPSGuid ctGuid = resolveExistingContentTypeGuid(idOrName.trim());
    if (ctGuid == null) {
      return null;
    }
    if (systemDesign == null) {
      throw new IllegalStateException(
          "Could not release content type design session; design service unavailable");
    }
    List<PSObjectSummary> locked;
    try {
      locked = systemDesign.isLocked(Collections.singletonList(ctGuid), user);
    } catch (PSErrorResultsException e) {
      throwLockOrNotFound(e, idOrName, false);
      return null;
    }
    PSObjectSummary summary = locked == null || locked.isEmpty() ? null : locked.get(0);
    if (summary != null && summary.isLocked() && !summary.isLockedBy(user)) {
      PSObjectLockSummary info = summary.getLocked();
      String locker = info != null ? info.getLocker() : null;
      throw new ContentTypeDesignLockException(
          locker != null
              ? "Could not release design lock for content type; locked by " + locker
              : "Could not release design lock for content type");
    }
    systemDesign.releaseLocks(Collections.singletonList(ctGuid), session, user);
    return Boolean.TRUE;
  }

  @Override
  public Boolean deleteContentType(URI baseUri, String idOrName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      return null;
    }
    requireSessionUserForLock();
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    String session = currentSession();
    String user = currentUser();
    try {
      PSItemDefinition current = resolveItemDef(trimmed, true);
      if (current == null) {
        return null;
      }
      IPSGuid ctGuid = new PSGuid(PSTypeEnum.NODEDEF, current.getTypeId());
      requireHeldLock(ctGuid, "Could not delete content type");
      try {
        designSvc.deleteContentTypes(Collections.singletonList(ctGuid), false, session, user);
      } catch (PSErrorsException e) {
        if (isNotLockedError(e) || hasLockError(e.getErrors())) {
          throw lockConflict(e, "Could not delete content type");
        }
        String details = formatSaveErrors(e);
        if (isDeleteDependencyFailure(e)) {
          throw new IllegalArgumentException("Could not delete content type: " + details, e);
        }
        log.error("Failed to delete content type {}: {}", idOrName, e.getMessage(), e);
        throw new IllegalStateException("Failed to delete content type: " + details, e);
      }
      return Boolean.TRUE;
    } catch (IllegalArgumentException | IllegalStateException | WebApplicationException e) {
      throw e;
    } catch (PSInvalidContentTypeException e) {
      log.debug("Content type not found for delete: {}", idOrName);
      return null;
    } catch (Exception e) {
      log.error("Failed to delete content type {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to delete content type", e);
    }
  }

  @Override
  public ContentTypeDetail setContentTypeEnabled(URI baseUri, String idOrName, boolean enabled) {
    requireAdmin();
    requireSessionUserForLock();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    String session = currentSession();
    String user = currentUser();
    try {
      PSItemDefinition current = resolveItemDef(trimmed, true);
      if (current == null) {
        return null;
      }
      IPSGuid ctGuid = new PSGuid(PSTypeEnum.NODEDEF, current.getTypeId());
      requireHeldLock(ctGuid);
      List<PSItemDefinition> locked;
      try {
        locked =
            designSvc.loadContentTypes(
                Collections.singletonList(ctGuid), true, false, session, user);
      } catch (PSErrorResultsException e) {
        throw lockConflict(e, "Could not enable/disable content type");
      }
      if (locked == null || locked.isEmpty() || locked.get(0) == null) {
        return null;
      }
      PSItemDefinition def = locked.get(0);
      def.setEnabled(enabled);
      try {
        designSvc.saveContentTypes(Collections.singletonList(def), false, session, user);
      } catch (PSErrorsException e) {
        if (hasLockError(e.getErrors())) {
          throw lockConflict(e, "Could not enable/disable content type");
        }
        log.error("Failed to save content type enabled flag {}: {}", idOrName, e.getMessage(), e);
        throw new IllegalStateException("Failed to save content type enabled flag", e);
      }
      PSItemDefinition reloaded = reloadItemDef(trimmed);
      if (reloaded != null && reloaded != def) {
        reloaded.setEnabled(enabled);
        return toDetail(reloaded);
      }
      return toDetail(def);
    } catch (ContentTypeDesignLockException
        | IllegalArgumentException
        | WebApplicationException e) {
      throw e;
    } catch (PSInvalidContentTypeException e) {
      log.debug("Content type not found for enable/disable: {}", idOrName);
      return null;
    } catch (Exception e) {
      log.error("Failed to enable/disable content type {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to enable/disable content type", e);
    }
  }

  @Override
  public ContentTypeDetail setContentTypeHideFromMenu(
      URI baseUri, String idOrName, boolean hideFromMenu) {
    requireAdmin();
    requireSessionUserForLock();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    String session = currentSession();
    String user = currentUser();
    try {
      PSItemDefinition current = resolveItemDef(trimmed, true);
      if (current == null) {
        return null;
      }
      IPSGuid ctGuid = new PSGuid(PSTypeEnum.NODEDEF, current.getTypeId());
      requireHeldLock(ctGuid);
      List<PSItemDefinition> locked;
      try {
        locked =
            designSvc.loadContentTypes(
                Collections.singletonList(ctGuid), true, false, session, user);
      } catch (PSErrorResultsException e) {
        throw lockConflict(e, "Could not hide/show content type in menus");
      }
      if (locked == null || locked.isEmpty() || locked.get(0) == null) {
        return null;
      }
      PSItemDefinition def = locked.get(0);
      def.setHidden(hideFromMenu);
      try {
        designSvc.saveContentTypes(Collections.singletonList(def), false, session, user);
      } catch (PSErrorsException e) {
        if (hasLockError(e.getErrors())) {
          throw lockConflict(e, "Could not hide/show content type in menus");
        }
        log.error(
            "Failed to save content type hide-from-menu flag {}: {}", idOrName, e.getMessage(), e);
        throw new IllegalStateException("Failed to save content type hide-from-menu flag", e);
      }
      PSItemDefinition reloaded = reloadItemDef(trimmed);
      if (reloaded != null && reloaded != def) {
        reloaded.setHidden(hideFromMenu);
        return toDetail(reloaded);
      }
      return toDetail(def);
    } catch (ContentTypeDesignLockException
        | IllegalArgumentException
        | WebApplicationException e) {
      throw e;
    } catch (PSInvalidContentTypeException e) {
      log.debug("Content type not found for hide-from-menu: {}", idOrName);
      return null;
    } catch (Exception e) {
      log.error("Failed to hide/show content type in menus {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to hide/show content type in menus", e);
    }
  }

  @Override
  public ContentTypeSearchIndexing getContentTypeSearchIndexing(URI baseUri, String idOrName) {
    if (StringUtils.isBlank(idOrName)) {
      return null;
    }
    try {
      PSItemDefinition def = resolveItemDef(idOrName.trim(), true);
      if (def == null) {
        return null;
      }
      return toSearchIndexing(def);
    } catch (PSInvalidContentTypeException e) {
      log.debug("Content type not found for search indexing: {}", idOrName);
      return null;
    } catch (Exception e) {
      log.error("Failed to load content type search indexing {}: {}", idOrName, e.getMessage(), e);
      throw new RuntimeException(
          "Failed to load content type search indexing ("
              + e.getClass().getName()
              + "): "
              + e.getMessage(),
          e);
    }
  }

  @Override
  public ContentTypeIcon getContentTypeIcon(URI baseUri, String idOrName) {
    if (StringUtils.isBlank(idOrName)) {
      return null;
    }
    try {
      PSItemDefinition def = resolveItemDef(idOrName.trim(), true);
      if (def == null) {
        return null;
      }
      return toIcon(def.getContentEditor());
    } catch (PSInvalidContentTypeException e) {
      log.debug("Content type not found for icon: {}", idOrName);
      return null;
    } catch (Exception e) {
      log.error("Failed to load content type icon {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to load content type icon", e);
    }
  }

  @Override
  public ContentTypeSearchIndexing setContentTypeSearchIndexing(
      URI baseUri, String idOrName, boolean searchIndexing) {
    requireAdmin();
    requireSessionUserForLock();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    String session = currentSession();
    String user = currentUser();
    try {
      PSItemDefinition current = resolveItemDef(trimmed, true);
      if (current == null) {
        return null;
      }
      IPSGuid ctGuid = new PSGuid(PSTypeEnum.NODEDEF, current.getTypeId());
      requireHeldLock(ctGuid);
      List<PSItemDefinition> locked;
      try {
        locked =
            designSvc.loadContentTypes(
                Collections.singletonList(ctGuid), true, false, session, user);
      } catch (PSErrorResultsException e) {
        throw lockConflict(e, "Could not update content type search indexing");
      }
      if (locked == null || locked.isEmpty() || locked.get(0) == null) {
        return null;
      }
      PSItemDefinition def = locked.get(0);
      applyRootFieldSetSearchable(def, searchIndexing);
      try {
        designSvc.saveContentTypes(Collections.singletonList(def), false, session, user);
      } catch (PSErrorsException e) {
        if (hasLockError(e.getErrors())) {
          throw lockConflict(e, "Could not update content type search indexing");
        }
        log.error(
            "Failed to save content type search indexing {}: {}", idOrName, e.getMessage(), e);
        throw new IllegalStateException("Failed to save content type search indexing", e);
      }
      PSItemDefinition reloaded = reloadItemDef(trimmed);
      if (reloaded != null && reloaded != def) {
        applyRootFieldSetSearchable(reloaded, searchIndexing);
        return toSearchIndexing(reloaded);
      }
      return toSearchIndexing(def);
    } catch (ContentTypeDesignLockException
        | IllegalArgumentException
        | WebApplicationException e) {
      throw e;
    } catch (PSInvalidContentTypeException e) {
      log.debug("Content type not found for search indexing: {}", idOrName);
      return null;
    } catch (IllegalStateException e) {
      throw e;
    } catch (Exception e) {
      log.error(
          "Failed to update content type search indexing {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to update content type search indexing", e);
    }
  }

  @Override
  public ContentTypeIcon setContentTypeIcon(
      URI baseUri, String idOrName, String source, String value) {
    requireAdmin();
    requireSessionUserForLock();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    String soapSource = toSoapIconSource(source);
    String persistValue =
        PSContentEditor.ICON_SOURCE_NONE.equals(soapSource) ? "" : StringUtils.trimToEmpty(value);
    if (!PSContentEditor.ICON_SOURCE_NONE.equals(soapSource) && StringUtils.isBlank(persistValue)) {
      throw new IllegalArgumentException("value is required when source is not none");
    }
    String session = currentSession();
    String user = currentUser();
    try {
      PSItemDefinition current = resolveItemDef(trimmed, true);
      if (current == null) {
        return null;
      }
      IPSGuid ctGuid = new PSGuid(PSTypeEnum.NODEDEF, current.getTypeId());
      requireHeldLock(ctGuid, "Could not set content type icon");
      List<PSItemDefinition> locked;
      try {
        locked =
            designSvc.loadContentTypes(
                Collections.singletonList(ctGuid), true, false, session, user);
      } catch (PSErrorResultsException e) {
        throw lockConflict(e, "Could not set content type icon");
      }
      if (locked == null || locked.isEmpty() || locked.get(0) == null) {
        return null;
      }
      PSItemDefinition def = locked.get(0);
      PSContentEditor editor = def.getContentEditor();
      if (editor == null) {
        throw new IllegalArgumentException("content type has no content editor");
      }
      editor.setContentTypeIcon(soapSource, persistValue);
      try {
        designSvc.saveContentTypes(Collections.singletonList(def), false, session, user);
      } catch (PSErrorsException e) {
        if (hasLockError(e.getErrors())) {
          throw lockConflict(e, "Could not set content type icon");
        }
        log.error("Failed to save content type icon {}: {}", idOrName, e.getMessage(), e);
        throw new IllegalStateException("Failed to save content type icon", e);
      }
      PSItemDefinition reloaded = reloadItemDef(trimmed);
      if (reloaded != null && reloaded.getContentEditor() != null) {
        return toIcon(reloaded.getContentEditor());
      }
      return toIcon(editor);
    } catch (ContentTypeDesignLockException
        | IllegalArgumentException
        | WebApplicationException e) {
      throw e;
    } catch (PSInvalidContentTypeException e) {
      log.debug("Content type not found for icon: {}", idOrName);
      return null;
    } catch (Exception e) {
      log.error("Failed to set content type icon {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to set content type icon", e);
    }
  }

  /**
   * Maps a REST icon source to the object-store {@link PSContentEditor} codes.
   *
   * @param source {@code none}, {@code specified}, or {@code fromFileField}
   * @return SOAP {@code ICON_SOURCE_*} value
   */
  static String toSoapIconSource(String source) {
    if (StringUtils.isBlank(source)) {
      throw new IllegalArgumentException("source is required");
    }
    String trimmed = source.trim();
    if (ContentTypeIcon.SOURCE_NONE.equalsIgnoreCase(trimmed)) {
      return PSContentEditor.ICON_SOURCE_NONE;
    }
    if (ContentTypeIcon.SOURCE_SPECIFIED.equalsIgnoreCase(trimmed)) {
      return PSContentEditor.ICON_SOURCE_SPECIFIED;
    }
    if (ContentTypeIcon.SOURCE_FROM_FILE_FIELD.equalsIgnoreCase(trimmed)) {
      return PSContentEditor.ICON_SOURCE_FROMFILEEXT;
    }
    throw new IllegalArgumentException("source must be none, specified, or fromFileField");
  }

  /**
   * Maps a content editor icon to the REST envelope. Missing editor is {@code none}.
   *
   * @param editor may be {@code null}
   * @return envelope, never {@code null}
   */
  static ContentTypeIcon toIcon(PSContentEditor editor) {
    if (editor == null) {
      return new ContentTypeIcon(ContentTypeIcon.SOURCE_NONE, null);
    }
    String soap = editor.getIconSource();
    if (PSContentEditor.ICON_SOURCE_SPECIFIED.equals(soap)) {
      return new ContentTypeIcon(
          ContentTypeIcon.SOURCE_SPECIFIED, StringUtils.trimToNull(editor.getIconValue()));
    }
    if (PSContentEditor.ICON_SOURCE_FROMFILEEXT.equals(soap)) {
      return new ContentTypeIcon(
          ContentTypeIcon.SOURCE_FROM_FILE_FIELD, StringUtils.trimToNull(editor.getIconValue()));
    }
    return new ContentTypeIcon(ContentTypeIcon.SOURCE_NONE, null);
  }

  @Override
  public ContentTypeIcon uploadContentTypeIcon(
      URI baseUri, String idOrName, String filename, InputStream content) {
    requireAdmin();
    requireSessionUserForLock();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    String safeFilename = sanitizeIconFilename(filename);
    if (content == null) {
      throw new IllegalArgumentException("Icon file content is required");
    }
    byte[] bytes = readBoundedIconBytes(content);
    Path rxDir = rxDirSupplier.get();
    if (rxDir == null) {
      throw new IllegalStateException("CMS root directory is unavailable");
    }
    Path iconDir =
        rxDir.resolve("rx_resources").resolve("images").resolve("ContentTypeIcons").normalize();
    Path initialTarget = iconDir.resolve(safeFilename).normalize();
    if (!initialTarget.startsWith(iconDir) || !initialTarget.getParent().equals(iconDir)) {
      throw new IllegalArgumentException("Invalid icon filename: " + filename);
    }

    String session = currentSession();
    String user = currentUser();
    try {
      PSItemDefinition current = resolveItemDef(trimmed, true);
      if (current == null) {
        return null;
      }
      IPSGuid ctGuid = new PSGuid(PSTypeEnum.NODEDEF, current.getTypeId());
      requireHeldLock(ctGuid, "Could not upload content type icon");
      List<PSItemDefinition> locked;
      try {
        locked =
            designSvc.loadContentTypes(
                Collections.singletonList(ctGuid), true, false, session, user);
      } catch (PSErrorResultsException e) {
        throw lockConflict(e, "Could not upload content type icon");
      }
      if (locked == null || locked.isEmpty() || locked.get(0) == null) {
        return null;
      }
      PSItemDefinition def = locked.get(0);
      PSContentEditor editor = def.getContentEditor();
      if (editor == null) {
        throw new IllegalArgumentException("content type has no content editor");
      }
      Files.createDirectories(iconDir);
      String storedFilename = writeUniqueIconFile(iconDir, safeFilename, bytes);
      editor.setContentTypeIcon(PSContentEditor.ICON_SOURCE_SPECIFIED, storedFilename);
      try {
        designSvc.saveContentTypes(Collections.singletonList(def), false, session, user);
      } catch (PSErrorsException e) {
        if (hasLockError(e.getErrors())) {
          throw lockConflict(e, "Could not upload content type icon");
        }
        log.error("Failed to save uploaded content type icon {}: {}", idOrName, e.getMessage(), e);
        throw new IllegalStateException("Failed to save uploaded content type icon", e);
      }
      PSItemDefinition reloaded = reloadItemDef(trimmed);
      if (reloaded != null && reloaded.getContentEditor() != null) {
        return toIcon(reloaded.getContentEditor());
      }
      return toIcon(editor);
    } catch (ContentTypeDesignLockException
        | IllegalArgumentException
        | WebApplicationException e) {
      throw e;
    } catch (PSInvalidContentTypeException e) {
      log.debug("Content type not found for icon upload: {}", idOrName);
      return null;
    } catch (Exception e) {
      log.error("Failed to upload content type icon {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to upload content type icon", e);
    }
  }

  static String sanitizeIconFilename(String rawFilename) {
    if (StringUtils.isBlank(rawFilename)) {
      throw new IllegalArgumentException("Icon filename is required");
    }
    String normalized = rawFilename.trim().replace('\\', '/');
    if (normalized.contains("..")) {
      throw new IllegalArgumentException("Invalid icon filename: " + rawFilename);
    }
    Path leafPath = Path.of(normalized).getFileName();
    String leaf = leafPath != null ? leafPath.toString().trim() : "";
    if (leaf.isEmpty() || leaf.startsWith(".") || !leaf.matches("^[A-Za-z0-9._-]+$")) {
      throw new IllegalArgumentException(
          "Icon filename must use letters, digits, dots, underscores, or hyphens");
    }
    int dot = leaf.lastIndexOf('.');
    String ext = dot >= 0 ? leaf.substring(dot).toLowerCase(Locale.ROOT) : "";
    if (!ALLOWED_ICON_EXTENSIONS.contains(ext)) {
      throw new IllegalArgumentException(
          "Unsupported icon file type. Allowed: .png, .gif, .jpg, .jpeg, .ico");
    }
    return leaf;
  }

  static String writeUniqueIconFile(Path iconDir, String safeFilename, byte[] bytes)
      throws IOException {
    int dot = safeFilename.lastIndexOf('.');
    String stem = dot > 0 ? safeFilename.substring(0, dot) : safeFilename;
    String ext = dot > 0 ? safeFilename.substring(dot) : "";
    for (int i = 0; i <= 1000; i++) {
      String candidate = i == 0 ? safeFilename : stem + "-" + i + ext;
      Path target = iconDir.resolve(candidate).normalize();
      if (!target.startsWith(iconDir) || !target.getParent().equals(iconDir)) {
        throw new IllegalArgumentException("Invalid icon filename: " + safeFilename);
      }
      try {
        Files.write(target, bytes, StandardOpenOption.CREATE_NEW);
        return candidate;
      } catch (FileAlreadyExistsException e) {
        // Retry with next numeric suffix
      }
    }
    throw new IllegalStateException("Could not allocate unique icon filename for " + safeFilename);
  }

  private static byte[] readBoundedIconBytes(InputStream in) {
    try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
      byte[] buf = new byte[8192];
      int total = 0;
      int read;
      while ((read = in.read(buf)) != -1) {
        total += read;
        if (total > MAX_ICON_BYTES) {
          throw new IllegalArgumentException("Icon file exceeds maximum size of 1 MB");
        }
        out.write(buf, 0, read);
      }
      byte[] bytes = out.toByteArray();
      if (bytes.length == 0) {
        throw new IllegalArgumentException("Icon file is empty");
      }
      return bytes;
    } catch (IOException e) {
      throw new IllegalStateException("Failed to read uploaded icon file", e);
    }
  }

  @Override
  public ContentTypeDetail renameContentType(URI baseUri, String idOrName, String newName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    requireSessionUserForLock();
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    String validatedName = validateNewContentTypeName(newName);
    String session = currentSession();
    String user = currentUser();
    try {
      PSItemDefinition current = resolveItemDef(trimmed, true);
      if (current == null) {
        return null;
      }
      IPSGuid ctGuid = new PSGuid(PSTypeEnum.NODEDEF, current.getTypeId());
      requireUniqueContentTypeName(validatedName, current.getTypeId());
      requireHeldLock(ctGuid);
      if (validatedName.equals(current.getName())) {
        return toDetail(current);
      }
      List<PSItemDefinition> locked;
      try {
        locked =
            designSvc.loadContentTypes(
                Collections.singletonList(ctGuid), true, false, session, user);
      } catch (PSErrorResultsException e) {
        throw lockConflict(e, "Could not rename content type");
      }
      if (locked == null || locked.isEmpty() || locked.get(0) == null) {
        return null;
      }
      PSItemDefinition def = locked.get(0);
      def.setName(validatedName);
      try {
        designSvc.saveContentTypes(Collections.singletonList(def), false, session, user);
      } catch (PSErrorsException e) {
        if (hasLockError(e.getErrors())) {
          throw lockConflict(e, "Could not rename content type");
        }
        log.error("Failed to save content type name {}: {}", idOrName, e.getMessage(), e);
        throw new IllegalStateException("Failed to save content type name", e);
      }
      PSItemDefinition reloaded = reloadItemDef(String.valueOf(def.getTypeId()));
      if (reloaded != null) {
        return toDetail(reloaded);
      }
      return toDetail(def);
    } catch (ContentTypeDesignLockException
        | IllegalArgumentException
        | WebApplicationException e) {
      throw e;
    } catch (PSInvalidContentTypeException e) {
      log.debug("Content type not found for rename: {}", idOrName);
      return null;
    } catch (Exception e) {
      log.error("Failed to rename content type {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to rename content type", e);
    }
  }

  @Override
  public List<NamedObjectRef> getAllowedTemplates(URI baseUri, String idOrName) {
    if (StringUtils.isBlank(idOrName)) {
      return null;
    }
    try {
      PSItemDefinition def = resolveItemDef(idOrName.trim());
      if (def == null) {
        return null;
      }
      return loadTemplates(new PSGuid(PSTypeEnum.NODEDEF, def.getTypeId()));
    } catch (PSInvalidContentTypeException e) {
      log.debug("Content type not found for allowed templates: {}", idOrName);
      return null;
    }
  }

  @Override
  public List<NamedObjectRef> replaceAllowedTemplates(
      URI baseUri, String idOrName, List<NamedObjectRef> templates) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    if (templates == null) {
      throw new IllegalArgumentException("allowedTemplates body is required");
    }
    requireSessionUserForLock();
    String session = currentSession();
    String user = currentUser();
    try {
      IPSGuid ctGuid = resolveExistingContentTypeGuid(idOrName.trim());
      if (ctGuid == null) {
        return null;
      }
      requireHeldLock(ctGuid);
      List<IPSGuid> templateGuids = resolveTemplateGuids(templates);
      try {
        designSvc.saveAssociatedTemplates(ctGuid, templateGuids, false, session, user);
      } catch (PSErrorsException e) {
        if (isNotLockedError(e) || hasLockError(e.getErrors())) {
          throw lockConflict(e, "Could not save template associations");
        }
        log.error(
            "Failed to save template associations for {}: {}", idOrName, e.getMessage(), e);
        throw new IllegalStateException("Failed to save template associations", e);
      }
      return loadTemplates(ctGuid);
    } catch (ContentTypeDesignLockException
        | IllegalArgumentException
        | WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error(
          "Failed to replace template associations for {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to replace template associations", e);
    }
  }

  @Override
  public ContentTypeDetail setAllowedWorkflows(
      URI baseUri,
      String idOrName,
      List<NamedObjectRef> allowedWorkflows,
      NamedObjectRef defaultWorkflow) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    if (allowedWorkflows == null) {
      throw new IllegalArgumentException("allowedWorkflows is required");
    }
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    requireSessionUserForLock();
    String session = currentSession();
    String user = currentUser();
    try {
      // Peer setContentTypeEnabled: item-def existence so unknown ids 404 before lock.
      PSItemDefinition current = resolveItemDef(trimmed);
      if (current == null) {
        return null;
      }
      IPSGuid ctGuid = new PSGuid(PSTypeEnum.NODEDEF, current.getTypeId());
      requireHeldLock(ctGuid);
      List<PSItemDefinition> locked;
      try {
        locked =
            designSvc.loadContentTypes(
                Collections.singletonList(ctGuid), true, false, session, user);
      } catch (PSErrorResultsException e) {
        throw lockConflict(e, "Could not update content type workflow associations");
      }
      if (locked == null || locked.isEmpty() || locked.get(0) == null) {
        return null;
      }
      PSItemDefinition def = locked.get(0);
      if (def.getContentEditor() == null) {
        throw new IllegalStateException(
            "Could not update content type workflow associations; content editor missing");
      }
      ContentTypeDetail patch = new ContentTypeDetail();
      patch.setAllowedWorkflows(allowedWorkflows);
      patch.setDefaultWorkflow(defaultWorkflow);
      applyWorkflowUpdates(def, patch);
      try {
        designSvc.saveContentTypes(Collections.singletonList(def), false, session, user);
      } catch (PSErrorsException e) {
        if (hasLockError(e.getErrors())) {
          throw lockConflict(e, "Could not update content type workflow associations");
        }
        log.error(
            "Failed to save content type workflow associations {}: {}", idOrName, e.getMessage(), e);
        throw new IllegalStateException("Failed to save content type workflow associations", e);
      }
      // Cache miss after save must not 404 a successful persist (CD-07 peer).
      PSItemDefinition reloaded = reloadItemDef(trimmed);
      return reloaded != null ? toDetail(reloaded) : toDetail(def);
    } catch (ContentTypeDesignLockException
        | IllegalArgumentException
        | WebApplicationException e) {
      throw e;
    } catch (PSInvalidContentTypeException e) {
      log.debug("Content type not found for workflow associations: {}", idOrName);
      return null;
    } catch (Exception e) {
      log.error(
          "Failed to update content type workflow associations {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to update content type workflow associations", e);
    }
  }

  @Override
  public ContentTypeItemExits getItemExits(URI baseUri, String idOrName) {
    if (StringUtils.isBlank(idOrName)) {
      return null;
    }
    try {
      PSItemDefinition def = resolveItemDef(idOrName.trim());
      if (def == null) {
        return null;
      }
      return toItemExits(def);
    } catch (PSInvalidContentTypeException e) {
      log.debug("Content type not found for item exits: {}", idOrName);
      return null;
    } catch (Exception e) {
      log.error("Failed to load item exits for {}: {}", idOrName, e.getMessage(), e);
      throw new RuntimeException(
          "Failed to load item-level exits (" + e.getClass().getName() + "): " + e.getMessage(),
          e);
    }
  }

  @Override
  public ContentTypeItemExits replaceItemExits(
      URI baseUri, String idOrName, ContentTypeItemExits body) {
    requireAdmin();
    String trimmed = validateReplaceItemExitsArgs(idOrName, body);
    requireSessionUserForLock();
    String session = currentSession();
    String user = currentUser();
    try {
      IPSGuid ctGuid = resolveExistingContentTypeGuid(trimmed);
      if (ctGuid == null) {
        return null;
      }
      requireHeldLock(ctGuid);
      PSItemDefinition def = loadLockedItemDefForExits(ctGuid, session, user);
      if (def == null) {
        return null;
      }
      applyItemExits(def, body);
      saveItemExitsDefinition(def, idOrName, session, user);
      PSItemDefinition reloaded = reloadItemDef(trimmed);
      return reloaded != null ? toItemExits(reloaded) : toItemExits(def);
    } catch (IllegalStateException | IllegalArgumentException | WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to replace item-level exits for {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to replace content type item-level exits", e);
    }
  }

  static String validateReplaceItemExitsArgs(String idOrName, ContentTypeItemExits body) {
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    if (body == null
        || body.getInputTranslations() == null
        || body.getOutputTranslations() == null
        || body.getValidations() == null) {
      throw new IllegalArgumentException(
          "inputTranslations, outputTranslations, and validations are required");
    }
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    return trimmed;
  }

  private PSItemDefinition loadLockedItemDefForExits(
      IPSGuid ctGuid, String session, String user) throws PSErrorException {
    List<PSItemDefinition> locked;
    try {
      locked =
          designSvc.loadContentTypes(
              Collections.singletonList(ctGuid), true, false, session, user);
    } catch (PSErrorResultsException e) {
      throw lockConflict(e, "Could not update content type item-level exits");
    }
    if (locked == null || locked.isEmpty()) {
      return null;
    }
    return locked.get(0);
  }

  private void saveItemExitsDefinition(
      PSItemDefinition def, String idOrName, String session, String user) {
    try {
      designSvc.saveContentTypes(Collections.singletonList(def), false, session, user);
    } catch (PSErrorsException e) {
      if (hasLockError(e.getErrors())) {
        throw lockConflict(e, "Could not update content type item-level exits");
      }
      String detail = formatSaveErrors(e);
      log.error("Failed to save content type item-level exits {}: {}", idOrName, detail, e);
      for (Object err : e.getErrors().values()) {
        if (err instanceof PSErrorException pe && StringUtils.isNotBlank(pe.getStack())) {
          log.error("saveContentTypes error map stack: {}", pe.getStack());
        }
      }
      String message = "Failed to save content type item-level exits: " + detail;
      if (isValidationSaveFailure(e)) {
        throw new IllegalArgumentException(message, e);
      }
      throw new IllegalStateException(message, e);
    }
  }

  @Override
  public ContentTypeFieldControlProperties getFieldControlProperties(
      URI baseUri, String idOrName, String fieldName) {
    if (StringUtils.isBlank(idOrName) || StringUtils.isBlank(fieldName)) {
      return null;
    }
    try {
      PSItemDefinition def = resolveItemDef(idOrName.trim());
      if (def == null) {
        return null;
      }
      return loadFieldControlProperties(def, fieldName.trim());
    } catch (PSInvalidContentTypeException e) {
      log.debug("Content type not found for control properties: {}", idOrName);
      return null;
    }
  }

  @Override
  public ContentTypeFieldControlProperties replaceFieldControlProperties(
      URI baseUri, String idOrName, String fieldName, ContentTypeFieldControlProperties body) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    if (StringUtils.isBlank(fieldName)) {
      throw new IllegalArgumentException("fieldName is required");
    }
    if (body == null || body.getProperties() == null) {
      throw new IllegalArgumentException("properties is required");
    }
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    String field = fieldName.trim();
    String session = currentSession();
    String user = currentUser();
    requireSessionUserForLock();
    try {
      IPSGuid ctGuid = resolveExistingContentTypeGuid(trimmed);
      if (ctGuid == null) {
        return null;
      }
      requireHeldLock(ctGuid);
      List<PSItemDefinition> locked;
      try {
        locked =
            designSvc.loadContentTypes(
                Collections.singletonList(ctGuid), true, false, session, user);
      } catch (PSErrorResultsException e) {
        throw lockConflict(e, "Could not save control properties");
      }
      if (locked == null || locked.isEmpty() || locked.get(0) == null) {
        return null;
      }
      PSItemDefinition def = locked.get(0);
      PSDisplayMapping mapping = requireFieldMapping(def, field);
      applyControlPropertyUpdates(mapping, body);
      try {
        designSvc.saveContentTypes(Collections.singletonList(def), false, session, user);
      } catch (PSErrorsException e) {
        if (hasLockError(e.getErrors())) {
          throw lockConflict(e, "Could not save control properties");
        }
        log.error("Failed to save control properties for {}: {}", idOrName, e.getMessage(), e);
        throw new IllegalStateException("Failed to save control properties", e);
      }
      PSItemDefinition reloaded = reloadItemDef(trimmed);
      return loadFieldControlProperties(reloaded != null ? reloaded : def, field);
    } catch (ContentTypeDesignLockException
        | IllegalArgumentException
        | WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to replace control properties for {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to replace control properties", e);
    }
  }

  @Override
  public ContentTypeFieldRuleExpressions getFieldRuleExpressions(
      URI baseUri, String idOrName, String fieldName) {
    if (StringUtils.isBlank(idOrName) || StringUtils.isBlank(fieldName)) {
      return null;
    }
    try {
      PSItemDefinition def = resolveItemDef(idOrName.trim());
      if (def == null) {
        return null;
      }
      return loadFieldRuleExpressions(def, fieldName.trim(), true);
    } catch (PSInvalidContentTypeException e) {
      log.debug("Content type not found for field rule expressions: {}", idOrName);
      return null;
    }
  }

  @Override
  public ContentTypeFieldRuleExpressions replaceFieldRuleExpressions(
      URI baseUri, String idOrName, String fieldName, ContentTypeFieldRuleExpressions body) {
    requireAdmin();
    String trimmed = requireRuleTypeName(idOrName);
    String field = requireRuleFieldName(fieldName);
    requireRuleBody(body);
    String session = currentSession();
    String user = currentUser();
    requireSessionUserForLock();
    try {
      PSItemDefinition def = loadLockedRuleDefinition(trimmed, session, user);
      if (def == null) {
        return null;
      }
      PSField target = resolveRuleTargetField(def, trimmed, field);
      applyFieldRuleExpressions(def, trimmed, field, target, body);
      saveRuleDefinition(def, idOrName, session, user);
      PSField savedField = savedRuleField(target, trimmed, field);
      PSItemDefinition responseDef = def;
      if (ruleUiSet(def, field) == null) {
        PSItemDefinition reloaded = reloadItemDef(trimmed);
        if (reloaded != null) {
          responseDef = reloaded;
        }
      }
      return toFieldRuleExpressions(responseDef, field, savedField);
    } catch (ContentTypeDesignLockException
        | IllegalArgumentException
        | WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to replace field rule expressions for {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to replace field rule expressions", e);
    }
  }

  /**
   * Validate the content-type reference for a field-rule PUT. Returns the trimmed name.
   * Extracted from {@link #replaceFieldRuleExpressions} (#6504 complexity budget).
   */
  private static String requireRuleTypeName(String idOrName) {
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    return trimmed;
  }

  /**
   * Validate the field name for a field-rule PUT. Returns the trimmed name. Extracted from
   * {@link #replaceFieldRuleExpressions} (#6504 complexity budget).
   */
  private static String requireRuleFieldName(String fieldName) {
    if (StringUtils.isBlank(fieldName)) {
      throw new IllegalArgumentException("fieldName is required");
    }
    return fieldName.trim();
  }

  /**
   * Validate the rule-expression body for a field-rule PUT. All four sections are required;
   * empty lists clear the corresponding rules. Extracted from
   * {@link #replaceFieldRuleExpressions} (#6504 complexity budget).
   */
  private static void requireRuleBody(ContentTypeFieldRuleExpressions body) {
    if (body == null
        || body.getValidation() == null
        || body.getVisibility() == null
        || body.getInputTranslation() == null
        || body.getOutputTranslation() == null) {
      throw new IllegalArgumentException(
          "validation, visibility, inputTranslation, and outputTranslation are required");
    }
  }

  /**
   * Load the locked stored definition for a field-rule PUT, or {@code null} when the content
   * type does not resolve. Lock conflicts surface as {@link ContentTypeDesignLockException}.
   * Extracted from {@link #replaceFieldRuleExpressions} (#6504 complexity budget).
   */
  private PSItemDefinition loadLockedRuleDefinition(String trimmed, String session, String user) {
    IPSGuid ctGuid = resolveExistingContentTypeGuid(trimmed);
    if (ctGuid == null) {
      return null;
    }
    requireHeldLock(ctGuid);
    List<PSItemDefinition> locked;
    try {
      locked =
          designSvc.loadContentTypes(
              Collections.singletonList(ctGuid), true, false, session, user);
    } catch (PSErrorResultsException e) {
      throw lockConflict(e, "Could not save field rule expressions");
    }
    if (locked == null || locked.isEmpty() || locked.get(0) == null) {
      return null;
    }
    return locked.get(0);
  }

  /**
   * Resolve the rule target on the locked definition, materializing runtime-merged system/shared
   * fields (e.g. {@code sys_title}, #6460) so PUT writes to the same field GET reads. Unknown
   * fields are 404. Extracted from {@link #replaceFieldRuleExpressions} (#6504 complexity
   * budget).
   */
  private PSField resolveRuleTargetField(PSItemDefinition def, String trimmed, String field) {
    PSField target = findField(def, field);
    if (target == null) {
      // System/shared fields are exposed by GET (merged from the SystemDef/shared group
      // into the running definition) but the locked stored definition may not carry a
      // field entry for them (e.g. sys_title, #6460). Materialize a per-type entry from
      // the running definition so the PUT writes to the same field GET reads.
      target = materializeRuntimeField(def, trimmed, field);
    }
    if (target == null) {
      throw new WebApplicationException("Unknown field: " + field, 404);
    }
    return target;
  }

  /**
   * Persist a locked definition mutated by a field-rule PUT. Lock errors surface as {@link
   * ContentTypeDesignLockException}; other save failures keep the original log + {@link
   * IllegalStateException} mapping. Extracted from {@link #replaceFieldRuleExpressions} (#6504
   * complexity budget).
   */
  private void saveRuleDefinition(
      PSItemDefinition def, String idOrName, String session, String user) {
    try {
      designSvc.saveContentTypes(Collections.singletonList(def), false, session, user);
    } catch (PSErrorsException e) {
      if (hasLockError(e.getErrors())) {
        throw lockConflict(e, "Could not save field rule expressions");
      }
      log.error("Failed to save field rule expressions for {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to save field rule expressions", e);
    }
  }

  /**
   * Re-read the saved field for a field-rule PUT response, falling back to the locked target
   * when the item-def cache has not caught up yet. Extracted from {@link
   * #replaceFieldRuleExpressions} (#6504 complexity budget).
   */
  private PSField savedRuleField(PSField target, String trimmed, String field) {
    PSItemDefinition reloaded = reloadItemDef(trimmed);
    PSField after = reloaded != null ? findField(reloaded, field) : null;
    if (after == null) {
      after = target;
    }
    return after;
  }

  @Override
  public ContentTypeDetail addLocalField(URI baseUri, String idOrName, ContentTypeField body) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    if (body == null) {
      throw new IllegalArgumentException("body is required");
    }
    String fieldName = requireLocalFieldName(body);
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    requireSessionUserForLock();
    String session = currentSession();
    String user = currentUser();
    try {
      PSItemDefinition def =
          loadLockedDefinitionOrNull(trimmed, "Could not add content type field", session, user);
      if (def == null) {
        return null;
      }
      requireNoLocalFieldConflict(def, fieldName);
      createLocalField(def, body);
      try {
        saveLockedDefinition(def, "Could not add content type field", session, user);
      } catch (PSErrorsException e) {
        throwAddLocalFieldSaveFailure(e, idOrName);
      }
      PSItemDefinition reloaded = reloadItemDef(trimmed);
      return reloaded != null ? toDetail(reloaded) : toDetail(def);
    } catch (ContentTypeDesignLockException
        | IllegalArgumentException
        | WebApplicationException e) {
      throw e;
    } catch (IllegalStateException e) {
      // Already carries an actionable detail (for example the enriched
      // save-failure message below); do not blanket-rewrap it.
      throw e;
    } catch (Exception e) {
      log.error("Failed to add local field for {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to add local field", e);
    }
  }

  /**
   * Validate the requested local-field name and kind. Extracted from {@link #addLocalField}
   * (#6520 complexity budget).
   */
  private static String requireLocalFieldName(ContentTypeField body) {
    String fieldName = validateFieldName(body.getName());
    if (StringUtils.isNotBlank(body.getFieldType())
        && !"local".equalsIgnoreCase(body.getFieldType().trim())) {
      throw new IllegalArgumentException("Only local fields can be created");
    }
    return fieldName;
  }

  /**
   * Reject a duplicate local-field name with 409. Extracted from {@link #addLocalField} (#6520
   * complexity budget).
   */
  private void requireNoLocalFieldConflict(PSItemDefinition def, String fieldName) {
    if (findField(def, fieldName) != null) {
      throw new WebApplicationException("Field already exists: " + fieldName, 409);
    }
  }

  /**
   * Append the persistable field and ensure its backend column before save. Extracted from
   * {@link #addLocalField} (#6520 complexity budget).
   */
  private void createLocalField(PSItemDefinition def, ContentTypeField body) {
    PSField created = addPersistableLocalField(def, body);
    // ALTER before CE re-init: saveContentTypes → PSContentTypeHelper.saveContentType
    // starts the editor app, which catalogs backend columns.
    ensureLocalFieldBackendColumn(def, created);
  }

  /**
   * Log and translate a failed local-field save: validation failures are 400, the rest 500.
   * Never returns normally. Extracted from {@link #addLocalField} (#6520 complexity budget).
   */
  private void throwAddLocalFieldSaveFailure(PSErrorsException e, String idOrName) {
    String details = formatSaveErrors(e);
    log.error("Failed to save new local field for {}: {}", idOrName, details, e);
    if (isValidationSaveFailure(e)) {
      throw new IllegalArgumentException("Could not add local field: " + details, e);
    }
    throw new IllegalStateException("Failed to save new local field: " + details, e);
  }

  @Override
  public Boolean deleteLocalField(URI baseUri, String idOrName, String fieldName) {
    requireAdmin();
    String trimmed = requireDeleteTarget(idOrName);
    String field = requireDeleteFieldName(fieldName);
    requireSessionUserForLock();
    String session = currentSession();
    String user = currentUser();
    try {
      PSItemDefinition def =
          loadLockedDefinitionOrNull(
              trimmed, "Could not delete content type field", session, user);
      if (def == null) {
        return null;
      }
      if (!removeLocalFieldAndMapping(def, field)) {
        throw new WebApplicationException("Unknown field: " + field, 404);
      }
      try {
        saveLockedDefinition(def, "Could not delete content type field", session, user);
      } catch (PSErrorsException e) {
        throwDeleteLocalFieldSaveFailure(e, idOrName);
      }
      return Boolean.TRUE;
    } catch (IllegalStateException
        | IllegalArgumentException
        | WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to delete local field for {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to delete local field", e);
    }
  }

  @Override
  public ContentTypeDetail createChildFieldSet(
      URI baseUri, String idOrName, ContentTypeFieldSet body) {
    requireAdmin();
    String trimmed = requireDeleteTarget(idOrName);
    if (body == null) {
      throw new IllegalArgumentException("body is required");
    }
    requireSessionUserForLock();
    String session = currentSession();
    String user = currentUser();
    try {
      PSItemDefinition def =
          loadLockedDefinitionOrNull(
              trimmed, "Could not create child field set", session, user);
      if (def == null) {
        return null;
      }
      PSFieldSet created = createChildFieldSetOnDef(def, body);
      PSField[] seedFields = created.getAllFields();
      if (seedFields != null) {
        for (PSField seed : seedFields) {
          if (seed != null && seed.getType() == PSField.TYPE_LOCAL) {
            ensureLocalFieldBackendColumn(def, seed);
          }
        }
      }
      try {
        saveLockedDefinition(def, "Could not create child field set", session, user);
      } catch (PSErrorsException e) {
        throwChildFieldSetSaveFailure(e, idOrName, "create");
      }
      PSItemDefinition reloaded = reloadItemDef(trimmed);
      return reloaded != null ? toDetail(reloaded) : toDetail(def);
    } catch (ContentTypeDesignLockException
        | IllegalArgumentException
        | WebApplicationException e) {
      throw e;
    } catch (IllegalStateException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to create child field set for {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to create child field set", e);
    }
  }

  @Override
  public ContentTypeDetail updateChildFieldSet(
      URI baseUri, String idOrName, String fieldSetName, ContentTypeFieldSet body) {
    requireAdmin();
    String trimmed = requireDeleteTarget(idOrName);
    String setName = requireChildFieldSetName(fieldSetName);
    if (body == null) {
      throw new IllegalArgumentException("body is required");
    }
    requireSessionUserForLock();
    String session = currentSession();
    String user = currentUser();
    try {
      PSItemDefinition def =
          loadLockedDefinitionOrNull(
              trimmed, "Could not update child field set", session, user);
      if (def == null) {
        return null;
      }
      PSFieldSet child = resolveComplexChild(def, setName);
      if (child == null) {
        throw new WebApplicationException("Unknown child field set: " + setName, 404);
      }
      applyChildFieldSetMetadata(def, child, body);
      try {
        saveLockedDefinition(def, "Could not update child field set", session, user);
      } catch (PSErrorsException e) {
        throwChildFieldSetSaveFailure(e, idOrName, "update");
      }
      PSItemDefinition reloaded = reloadItemDef(trimmed);
      return reloaded != null ? toDetail(reloaded) : toDetail(def);
    } catch (ContentTypeDesignLockException
        | IllegalArgumentException
        | WebApplicationException e) {
      throw e;
    } catch (IllegalStateException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to update child field set for {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to update child field set", e);
    }
  }

  @Override
  public ContentTypeDetail renameChildFieldSet(
      URI baseUri, String idOrName, String fieldSetName, String newName) {
    requireAdmin();
    String trimmed = requireDeleteTarget(idOrName);
    String setName = requireChildFieldSetName(fieldSetName);
    String validatedNew = validateFieldName(newName);
    requireSessionUserForLock();
    String session = currentSession();
    String user = currentUser();
    try {
      PSItemDefinition def =
          loadLockedDefinitionOrNull(
              trimmed, "Could not rename child field set", session, user);
      if (def == null) {
        return null;
      }
      renameChildFieldSetOnDef(def, setName, validatedNew);
      try {
        saveLockedDefinition(def, "Could not rename child field set", session, user);
      } catch (PSErrorsException e) {
        throwChildFieldSetSaveFailure(e, idOrName, "rename");
      }
      PSItemDefinition reloaded = reloadItemDef(trimmed);
      return reloaded != null ? toDetail(reloaded) : toDetail(def);
    } catch (ContentTypeDesignLockException
        | IllegalArgumentException
        | WebApplicationException e) {
      throw e;
    } catch (IllegalStateException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to rename child field set for {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to rename child field set", e);
    }
  }

  @Override
  public Boolean deleteChildFieldSet(URI baseUri, String idOrName, String fieldSetName) {
    requireAdmin();
    String trimmed = requireDeleteTarget(idOrName);
    String setName = requireChildFieldSetName(fieldSetName);
    requireSessionUserForLock();
    String session = currentSession();
    String user = currentUser();
    try {
      PSItemDefinition def =
          loadLockedDefinitionOrNull(
              trimmed, "Could not delete child field set", session, user);
      if (def == null) {
        return null;
      }
      if (!deleteChildFieldSetOnDef(def, setName)) {
        throw new WebApplicationException("Unknown child field set: " + setName, 404);
      }
      try {
        saveLockedDefinition(def, "Could not delete child field set", session, user);
      } catch (PSErrorsException e) {
        throwChildFieldSetSaveFailure(e, idOrName, "delete");
      }
      return Boolean.TRUE;
    } catch (ContentTypeDesignLockException
        | IllegalArgumentException
        | WebApplicationException e) {
      throw e;
    } catch (IllegalStateException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to delete child field set for {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to delete child field set", e);
    }
  }

  private static String requireChildFieldSetName(String fieldSetName) {
    if (StringUtils.isBlank(fieldSetName)) {
      throw new IllegalArgumentException("fieldSetName is required");
    }
    String name = fieldSetName.trim();
    if (name.contains("..") || name.indexOf('/') >= 0 || name.indexOf('\\') >= 0) {
      throw new WebApplicationException("Unknown child field set: " + name, 404);
    }
    return name;
  }

  private void throwChildFieldSetSaveFailure(
      PSErrorsException e, String idOrName, String action) {
    String details = formatSaveErrors(e);
    log.error("Failed to {} child field set for {}: {}", action, idOrName, details, e);
    if (isValidationSaveFailure(e)) {
      throw new IllegalArgumentException("Could not " + action + " child field set: " + details, e);
    }
    throw new IllegalStateException("Failed to " + action + " child field set: " + details, e);
  }

  /** Package-visible for unit tests: create one complex child set on a locked definition. */
  static PSFieldSet createChildFieldSetOnDef(PSItemDefinition def, ContentTypeFieldSet body) {
    if (def == null || def.getFieldSet() == null) {
      throw new IllegalArgumentException("Content type has no field set");
    }
    if (body == null) {
      throw new IllegalArgumentException("body is required");
    }
    String name = validateFieldName(body.getName());
    if (fieldSetNameConflict(def, name, null)) {
      throw new WebApplicationException("Child field set already exists: " + name, 409);
    }
    PSDisplayMapper parentMapper = displayMapperOfStatic(def);
    if (parentMapper == null) {
      throw new IllegalArgumentException("Content type has no display mapper");
    }
    validateChildFieldSetCreate(def, body, parentMapper);
    PSFieldSet child = new PSFieldSet(name);
    child.setType(PSFieldSet.TYPE_COMPLEX_CHILD);
    child.setSourceType(PSField.TYPE_LOCAL);
    def.getFieldSet().add(child);
    appendChildDisplayMapper(parentMapper, name);
    applyChildFieldSetMetadata(def, child, body);
    addInitialChildSetField(def, child, name, body);
    return child;
  }

  /**
   * Seed the child set with one persistable local field: a mapped complex-child field set with
   * zero field mappings fails the content editor builder ({@code CE_MISSING_MAPPINGS}), so an
   * empty complex child set cannot be saved. Callers may supply {@code initialFieldName};
   * otherwise a unique {@code rx_<setName>} field is created.
   */
  static PSField addInitialChildSetField(
      PSItemDefinition def, PSFieldSet child, String setName, ContentTypeFieldSet body) {
    String fieldName = resolveInitialChildFieldName(def, setName, body);
    ContentTypeField seed = new ContentTypeField();
    seed.setName(fieldName);
    seed.setFieldSet(child.getName());
    seed.setLabel(fieldName);
    return addPersistableLocalField(def, seed);
  }

  static String resolveInitialChildFieldName(
      PSItemDefinition def, String setName, ContentTypeFieldSet body) {
    if (body != null && StringUtils.isNotBlank(body.getInitialFieldName())) {
      String explicit = validateFieldName(body.getInitialFieldName());
      if (fieldSetNameConflict(def, explicit, null)) {
        throw new WebApplicationException("Field or field set already exists: " + explicit, 409);
      }
      return explicit;
    }
    String base = "rx_" + setName;
    if (base.length() > MAX_FIELD_NAME_LENGTH) {
      base = base.substring(0, MAX_FIELD_NAME_LENGTH);
    }
    String candidate = base;
    int suffix = 1;
    while (fieldSetNameConflict(def, candidate, null)) {
      String tag = "_" + suffix++;
      String prefix = base;
      if (prefix.length() + tag.length() > MAX_FIELD_NAME_LENGTH) {
        prefix = prefix.substring(0, MAX_FIELD_NAME_LENGTH - tag.length());
      }
      candidate = prefix + tag;
    }
    return validateFieldName(candidate);
  }

  private static void validateChildFieldSetCreate(
      PSItemDefinition def, ContentTypeFieldSet body, PSDisplayMapper parentMapper) {
    if (body.getLabel() != null) {
      normalizeChildFieldSetLabel(body.getLabel());
    }
    validateInitialFieldNameForCreate(def, body);
    validateRepeatabilityInput(body, null);
    if (body.getSequence() != null) {
      if (body.getSequence() < 0) {
        throw new IllegalArgumentException("Field set sequence must be >= 0");
      }
      int afterAddCount = childSetContainers(def, parentMapper).size() + 1;
      if (body.getSequence() >= afterAddCount) {
        throw new IllegalArgumentException("Field set sequence out of range: " + body.getSequence());
      }
    }
  }

  private static void validateInitialFieldNameForCreate(
      PSItemDefinition def, ContentTypeFieldSet body) {
    if (body == null || StringUtils.isBlank(body.getInitialFieldName())) {
      return;
    }
    String explicit = validateFieldName(body.getInitialFieldName());
    String setName = validateFieldName(body.getName());
    if (explicit.equalsIgnoreCase(setName)) {
      throw new IllegalArgumentException(
          "initialFieldName must differ from field set name: " + explicit);
    }
    if (fieldSetNameConflict(def, explicit, null)) {
      throw new WebApplicationException("Field or field set already exists: " + explicit, 409);
    }
  }

  /** Package-visible for unit tests: apply label/error/repeatability/sequence metadata. */
  static void applyChildFieldSetMetadata(
      PSItemDefinition def, PSFieldSet child, ContentTypeFieldSet body) {
    if (child == null || body == null) {
      return;
    }
    PSDisplayMapper parentMapper = displayMapperOfStatic(def);
    PSDisplayMapping container =
        parentMapper != null
            ? findParentContainerMapping(parentMapper, child.getName())
            : null;
    boolean touchesContainer = body.getLabel() != null || body.getErrorLabel() != null;
    if (touchesContainer && container == null) {
      throw new IllegalArgumentException(
          "Child field set has no container mapping: " + child.getName());
    }
    String normalizedLabel =
        body.getLabel() != null ? normalizeChildFieldSetLabel(body.getLabel()) : null;
    validateRepeatabilityInput(body, child);
    if (body.getSequence() != null) {
      validateChildFieldSetSequence(def, child, body.getSequence());
    }
    if (normalizedLabel != null) {
      ensureDisplayUiSet(container).setLabel(new PSDisplayText(normalizedLabel));
    }
    if (body.getErrorLabel() != null) {
      applyChildFieldSetErrorLabel(container, body.getErrorLabel());
    }
    applyChildFieldSetRepeatability(child, body);
    if (body.getSequence() != null) {
      applyChildFieldSetSequence(def, child, body.getSequence());
    }
  }

  static String normalizeChildFieldSetLabel(String rawLabel) {
    String label = rawLabel == null ? "" : rawLabel.replaceAll("[\\r\\n]+", " ").trim();
    if (label.isEmpty()) {
      throw new IllegalArgumentException("label cannot be blank");
    }
    return label.endsWith(":") ? label : label + ":";
  }

  static void applyChildFieldSetLabel(PSDisplayMapping container, String rawLabel) {
    PSUISet ui = ensureDisplayUiSet(container);
    ui.setLabel(new PSDisplayText(normalizeChildFieldSetLabel(rawLabel)));
  }

  static void applyChildFieldSetErrorLabel(PSDisplayMapping container, String rawErrorLabel) {
    String trimmed = rawErrorLabel == null ? "" : rawErrorLabel.trim();
    PSUISet ui = ensureDisplayUiSet(container);
    ui.setErrorLabel(trimmed.isEmpty() ? null : new PSDisplayText(trimmed));
  }

  private static PSUISet ensureDisplayUiSet(PSDisplayMapping mapping) {
    PSUISet ui = mapping.getUISet();
    if (ui == null) {
      ui = new PSUISet();
      mapping.setUISet(ui);
    }
    return ui;
  }

  private static void validateRepeatabilityInput(ContentTypeFieldSet body, PSFieldSet existing) {
    if (body.getRepeatability() != null) {
      int repeatability = parseFieldSetRepeatability(body.getRepeatability());
      if (repeatability == PSFieldSet.REPEATABILITY_COUNT && body.getCount() == null) {
        boolean alreadyCount =
            existing != null && existing.getRepeatability() == PSFieldSet.REPEATABILITY_COUNT;
        if (!alreadyCount) {
          throw new IllegalArgumentException("count is required when repeatability is count");
        }
      }
    }
    if (body.getCount() != null && body.getCount() <= 0) {
      throw new IllegalArgumentException("count must be greater than 0");
    }
  }

  private static void validateChildFieldSetSequence(
      PSItemDefinition def, PSFieldSet child, int rawSequence) {
    if (rawSequence < 0) {
      throw new IllegalArgumentException("Field set sequence must be >= 0");
    }
    PSDisplayMapper parentMapper = displayMapperOfStatic(def);
    if (parentMapper == null) {
      throw new IllegalArgumentException("Content type has no display mapper");
    }
    List<PSDisplayMapping> containers = childSetContainers(def, parentMapper);
    int fromIndex = indexOfContainer(containers, child.getName());
    if (fromIndex < 0) {
      throw new IllegalArgumentException(
          "Child field set has no container mapping: " + child.getName());
    }
    if (rawSequence >= containers.size()) {
      throw new IllegalArgumentException("Field set sequence out of range: " + rawSequence);
    }
  }

  static void applyChildFieldSetRepeatability(PSFieldSet child, ContentTypeFieldSet body) {
    if (body.getRepeatability() != null) {
      int repeatability = parseFieldSetRepeatability(body.getRepeatability());
      if (repeatability == PSFieldSet.REPEATABILITY_COUNT) {
        applyCountRepeatability(child, body.getCount());
        return;
      }
      child.setRepeatability(repeatability);
      return;
    }
    if (body.getCount() != null) {
      applyCountRepeatability(child, body.getCount());
    }
  }

  private static void applyCountRepeatability(PSFieldSet child, Integer count) {
    if (count == null) {
      if (child.getRepeatability() == PSFieldSet.REPEATABILITY_COUNT) {
        return;
      }
      throw new IllegalArgumentException("count is required when repeatability is count");
    }
    if (count <= 0) {
      throw new IllegalArgumentException("count must be greater than 0");
    }
    child.setCount(count);
  }

  static int parseFieldSetRepeatability(String raw) {
    String value = raw == null ? "" : raw.trim();
    if ("zeroOrMore".equalsIgnoreCase(value)) {
      return PSFieldSet.REPEATABILITY_ZERO_OR_MORE;
    }
    if ("oneOrMore".equalsIgnoreCase(value)) {
      return PSFieldSet.REPEATABILITY_ONE_OR_MORE;
    }
    if ("count".equalsIgnoreCase(value)) {
      return PSFieldSet.REPEATABILITY_COUNT;
    }
    throw new IllegalArgumentException("Invalid repeatability: " + raw);
  }

  static String mapFieldSetRepeatability(int repeatability) {
    return switch (repeatability) {
      case PSFieldSet.REPEATABILITY_ONE_OR_MORE -> "oneOrMore";
      case PSFieldSet.REPEATABILITY_COUNT -> "count";
      default -> "zeroOrMore";
    };
  }

  static void applyChildFieldSetSequence(
      PSItemDefinition def, PSFieldSet child, int rawSequence) {
    if (rawSequence < 0) {
      throw new IllegalArgumentException("Field set sequence must be >= 0");
    }
    PSDisplayMapper parentMapper = displayMapperOfStatic(def);
    if (parentMapper == null) {
      throw new IllegalArgumentException("Content type has no display mapper");
    }
    List<PSDisplayMapping> containers = childSetContainers(def, parentMapper);
    int fromIndex = indexOfContainer(containers, child.getName());
    if (fromIndex < 0) {
      throw new IllegalArgumentException(
          "Child field set has no container mapping: " + child.getName());
    }
    if (rawSequence >= containers.size()) {
      throw new IllegalArgumentException("Field set sequence out of range: " + rawSequence);
    }
    if (fromIndex == rawSequence) {
      return;
    }
    List<Integer> slots = containerSlots(parentMapper, containers);
    PSDisplayMapping moved = containers.remove(fromIndex);
    containers.add(rawSequence, moved);
    for (int i = 0; i < slots.size(); i++) {
      parentMapper.setElementAt(containers.get(i), slots.get(i));
    }
  }

  private static int indexOfContainer(List<PSDisplayMapping> containers, String name) {
    for (int i = 0; i < containers.size(); i++) {
      if (name.equalsIgnoreCase(containers.get(i).getFieldRef())) {
        return i;
      }
    }
    return -1;
  }

  private static List<Integer> containerSlots(
      PSDisplayMapper parentMapper, List<PSDisplayMapping> containers) {
    List<Integer> slots = new ArrayList<>();
    for (int i = 0; i < parentMapper.size(); i++) {
      Object entry = parentMapper.get(i);
      if (entry instanceof PSDisplayMapping mapping && containsSameInstance(containers, mapping)) {
        slots.add(i);
      }
    }
    return slots;
  }

  private static boolean containsSameInstance(
      List<PSDisplayMapping> mappings, PSDisplayMapping target) {
    for (PSDisplayMapping mapping : mappings) {
      if (mapping == target) {
        return true;
      }
    }
    return false;
  }

  static List<PSDisplayMapping> childSetContainers(
      PSItemDefinition def, PSDisplayMapper parentMapper) {
    List<PSDisplayMapping> out = new ArrayList<>();
    if (def == null || parentMapper == null) {
      return out;
    }
    for (int i = 0; i < parentMapper.size(); i++) {
      Object entry = parentMapper.get(i);
      if (!(entry instanceof PSDisplayMapping mapping) || mapping.getDisplayMapper() == null) {
        continue;
      }
      if (resolveComplexChild(def, mapping.getFieldRef()) != null) {
        out.add(mapping);
      }
    }
    return out;
  }

  static PSDisplayMapping findParentContainerMapping(
      PSDisplayMapper mapper, String fieldRef) {
    if (mapper == null || StringUtils.isBlank(fieldRef)) {
      return null;
    }
    for (int i = 0; i < mapper.size(); i++) {
      Object entry = mapper.get(i);
      if (entry instanceof PSDisplayMapping mapping
          && fieldRef.equalsIgnoreCase(mapping.getFieldRef())) {
        return mapping;
      }
    }
    return null;
  }

  /** Package-visible for unit tests: rename one complex child set and its mapper refs. */
  static void renameChildFieldSetOnDef(PSItemDefinition def, String oldName, String newName) {
    if (def == null || def.getFieldSet() == null) {
      throw new IllegalArgumentException("Content type has no field set");
    }
    PSFieldSet child = resolveComplexChild(def, StringUtils.trimToEmpty(oldName));
    if (child == null) {
      throw new WebApplicationException("Unknown child field set: " + oldName, 404);
    }
    String canonicalOld = child.getName();
    String validatedNew = validateFieldName(newName);
    if (validatedNew.equals(canonicalOld)) {
      return;
    }
    if (fieldSetNameConflict(def, validatedNew, canonicalOld)) {
      throw new WebApplicationException(
          "Child field set already exists: " + validatedNew, 409);
    }
    PSFieldSet parent = def.getFieldSet();
    parent.remove(canonicalOld);
    child.setName(validatedNew);
    parent.add(child);
    PSDisplayMapper parentMapper = displayMapperOfStatic(def);
    if (parentMapper == null) {
      return;
    }
    PSDisplayMapping container = findParentContainerMapping(parentMapper, canonicalOld);
    if (container == null) {
      appendChildDisplayMapper(parentMapper, validatedNew);
      return;
    }
    container.setFieldRef(validatedNew);
    PSDisplayMapper nested = container.getDisplayMapper();
    if (nested != null) {
      nested.setFieldSetRef(validatedNew);
    }
    applyDefaultChildLabelRename(container, canonicalOld, validatedNew);
  }

  private static void applyDefaultChildLabelRename(
      PSDisplayMapping container, String oldName, String newName) {
    PSUISet ui = container.getUISet();
    if (ui == null) {
      return;
    }
    String oldDefault = oldName + ":";
    if (ui.getLabel() != null && oldDefault.equals(ui.getLabel().getText())) {
      ui.setLabel(new PSDisplayText(newName + ":"));
    }
    if (ui.getErrorLabel() != null && oldDefault.equals(ui.getErrorLabel().getText())) {
      ui.setErrorLabel(new PSDisplayText(newName + ":"));
    }
  }

  /** Package-visible for unit tests: delete one complex child set and its member mappings. */
  static boolean deleteChildFieldSetOnDef(PSItemDefinition def, String fieldSetName) {
    if (def == null
        || def.getFieldSet() == null
        || StringUtils.isBlank(fieldSetName)) {
      return false;
    }
    PSFieldSet child = resolveComplexChild(def, fieldSetName.trim());
    if (child == null) {
      return false;
    }
    String canonical = child.getName();
    List<String> memberNames = new ArrayList<>();
    PSField[] members = child.getAllFields();
    if (members != null) {
      for (PSField field : members) {
        if (field != null && StringUtils.isNotBlank(field.getSubmitName())) {
          memberNames.add(field.getSubmitName());
        }
      }
    }
    PSDisplayMapper parentMapper = displayMapperOfStatic(def);
    if (parentMapper != null) {
      removeTopLevelDisplayMapping(parentMapper, canonical);
      for (String memberName : memberNames) {
        removeTopLevelDisplayMapping(parentMapper, memberName);
      }
    }
    def.getFieldSet().remove(canonical);
    return true;
  }

  static boolean removeTopLevelDisplayMapping(PSDisplayMapper mapper, String fieldRef) {
    if (mapper == null || StringUtils.isBlank(fieldRef)) {
      return false;
    }
    for (int i = 0; i < mapper.size(); i++) {
      Object entry = mapper.get(i);
      if (entry instanceof PSDisplayMapping mapping
          && fieldRef.equalsIgnoreCase(mapping.getFieldRef())) {
        mapper.remove(i);
        return true;
      }
    }
    return false;
  }

  /** Package-visible for unit tests: detailed child field sets ordered by parent mapper. */
  static List<ContentTypeFieldSet> toFieldSets(PSItemDefinition def) {
    List<ContentTypeFieldSet> out = new ArrayList<>();
    if (def == null || def.getFieldSet() == null) {
      return out;
    }
    PSDisplayMapper parentMapper = displayMapperOfStatic(def);
    Set<String> seen = new HashSet<>();
    appendMapperFieldSets(def, parentMapper, seen, out);
    appendRemainingFieldSets(def, parentMapper, seen, out);
    return out;
  }

  /** Ordered child field-set names matching {@code fieldSets}. */
  static List<String> toChildFieldSetNames(PSItemDefinition def) {
    return fieldSetNames(toFieldSets(def));
  }

  private static List<String> fieldSetNames(List<ContentTypeFieldSet> fieldSets) {
    List<String> names = new ArrayList<>();
    for (ContentTypeFieldSet fieldSet : fieldSets) {
      if (fieldSet != null && StringUtils.isNotBlank(fieldSet.getName())) {
        names.add(fieldSet.getName());
      }
    }
    return names;
  }

  private static void appendMapperFieldSets(
      PSItemDefinition def,
      PSDisplayMapper parentMapper,
      Set<String> seen,
      List<ContentTypeFieldSet> out) {
    if (parentMapper == null) {
      return;
    }
    for (int i = 0; i < parentMapper.size(); i++) {
      Object entry = parentMapper.get(i);
      if (!(entry instanceof PSDisplayMapping mapping) || mapping.getDisplayMapper() == null) {
        continue;
      }
      PSFieldSet child = resolveComplexChild(def, mapping.getFieldRef());
      if (!markSeenChild(child, seen)) {
        continue;
      }
      out.add(toFieldSet(child, mapping, out.size()));
    }
  }

  private static void appendRemainingFieldSets(
      PSItemDefinition def,
      PSDisplayMapper parentMapper,
      Set<String> seen,
      List<ContentTypeFieldSet> out) {
    List<PSFieldSet> children = def.getComplexChildren();
    if (children == null) {
      return;
    }
    for (PSFieldSet child : children) {
      if (!markSeenChild(child, seen)) {
        continue;
      }
      out.add(
          toFieldSet(
              child, findParentContainerMapping(parentMapper, child.getName()), out.size()));
    }
  }

  private static boolean markSeenChild(PSFieldSet child, Set<String> seen) {
    if (child == null || StringUtils.isBlank(child.getName())) {
      return false;
    }
    return seen.add(child.getName().toLowerCase(Locale.ROOT));
  }

  static ContentTypeFieldSet toFieldSet(
      PSFieldSet child, PSDisplayMapping container, int sequence) {
    ContentTypeFieldSet out = new ContentTypeFieldSet();
    out.setName(child.getName());
    out.setRepeatability(mapFieldSetRepeatability(child.getRepeatability()));
    if (child.getRepeatability() == PSFieldSet.REPEATABILITY_COUNT) {
      out.setCount(child.getCount());
    }
    out.setSequence(sequence);
    if (container != null && container.getUISet() != null) {
      PSUISet ui = container.getUISet();
      if (ui.getLabel() != null) {
        out.setLabel(ui.getLabel().getText());
      }
      if (ui.getErrorLabel() != null) {
        out.setErrorLabel(ui.getErrorLabel().getText());
      }
    }
    return out;
  }

  /** Complex child set lookup from the parent map first, then the content-editor mapper. */
  static PSFieldSet resolveComplexChild(PSItemDefinition def, String name) {
    if (def == null || StringUtils.isBlank(name)) {
      return null;
    }
    PSFieldSet parent = def.getFieldSet();
    if (parent != null) {
      PSFieldSet direct = directComplexChild(parent, name);
      if (direct != null) {
        return direct;
      }
    }
    return findComplexChild(def, name);
  }

  private static PSFieldSet directComplexChild(PSFieldSet parent, String name) {
    Object exact = parent.get(name);
    if (exact instanceof PSFieldSet fs && fs.getType() == PSFieldSet.TYPE_COMPLEX_CHILD) {
      return fs;
    }
    Iterator<?> members = parent.getAll();
    while (members != null && members.hasNext()) {
      Object member = members.next();
      if (member instanceof PSFieldSet fs
          && fs.getType() == PSFieldSet.TYPE_COMPLEX_CHILD
          && name.equalsIgnoreCase(fs.getName())) {
        return fs;
      }
    }
    return null;
  }

  /** True when the candidate name collides with any parent/child/field name on the type. */
  static boolean fieldSetNameConflict(
      PSItemDefinition def, String candidate, String exceptName) {
    if (def == null || StringUtils.isBlank(candidate)) {
      return false;
    }
    for (String existing : collectInUseFieldSetNames(def)) {
      if (!candidate.equalsIgnoreCase(existing)) {
        continue;
      }
      if (exceptName != null && existing.equalsIgnoreCase(exceptName)) {
        continue;
      }
      return true;
    }
    return false;
  }

  private static List<String> collectInUseFieldSetNames(PSItemDefinition def) {
    List<String> names = new ArrayList<>();
    PSFieldSet parent = def.getFieldSet();
    if (parent != null) {
      addIfNotBlank(names, parent.getName());
      addParentMemberNames(parent, names);
    }
    List<PSFieldSet> children = def.getComplexChildren();
    if (children != null) {
      for (PSFieldSet child : children) {
        if (child != null) {
          addIfNotBlank(names, child.getName());
        }
      }
    }
    return names;
  }

  /**
   * Direct parent members (fields and nested sets) plus recursive member fields. Avoids {@link
   * PSFieldSet#getNames()} which casts nested field sets to {@code PSField} and throws.
   */
  private static void addParentMemberNames(PSFieldSet parent, List<String> names) {
    Iterator<?> members = parent.getAll();
    while (members != null && members.hasNext()) {
      Object member = members.next();
      if (member instanceof PSField fs) {
        addIfNotBlank(names, fs.getSubmitName());
      } else if (member instanceof PSFieldSet set) {
        addIfNotBlank(names, set.getName());
      }
    }
    PSField[] all = parent.getAllFields();
    if (all != null) {
      for (PSField field : all) {
        if (field != null) {
          addIfNotBlank(names, field.getSubmitName());
        }
      }
    }
  }

  private static void addIfNotBlank(List<String> names, String name) {
    if (StringUtils.isNotBlank(name)) {
      names.add(name);
    }
  }

  /**
   * Validate the delete target id. Extracted from {@link #deleteLocalField} (#6542 complexity
   * budget).
   */
  private static String requireDeleteTarget(String idOrName) {
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    return trimmed;
  }

  /**
   * Validate the delete field name, rejecting path traversal with 404. Extracted from {@link
   * #deleteLocalField} (#6542 complexity budget).
   */
  private static String requireDeleteFieldName(String fieldName) {
    if (StringUtils.isBlank(fieldName)) {
      throw new IllegalArgumentException("fieldName is required");
    }
    String field = fieldName.trim();
    if (field.contains("..") || field.indexOf('/') >= 0 || field.indexOf('\\') >= 0) {
      throw new WebApplicationException("Unknown field: " + field, 404);
    }
    return field;
  }

  /**
   * Log and translate a failed local-field delete save: validation failures are 400, the rest
   * 500. Lock errors are already mapped by {@link #saveLockedDefinition}. Never returns normally.
   * Extracted from {@link #deleteLocalField} (#6542 complexity budget).
   */
  private void throwDeleteLocalFieldSaveFailure(PSErrorsException e, String idOrName) {
    String details = formatSaveErrors(e);
    log.error("Failed to save local field delete for {}: {}", idOrName, details, e);
    if (isValidationSaveFailure(e)) {
      throw new IllegalArgumentException("Could not delete local field: " + details, e);
    }
    throw new IllegalStateException("Failed to save local field delete: " + details, e);
  }

  @Override
  public ContentTypeDetail includeField(URI baseUri, String idOrName, ContentTypeField body) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    if (body == null) {
      throw new IllegalArgumentException("body is required");
    }
    String origin = requireIncludeOrigin(body.getFieldType());
    String requestedName = validateIncludeFieldName(body.getName());
    String simpleName = simpleIncludeFieldName(requestedName);
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    requireSessionUserForLock();
    String session = currentSession();
    String user = currentUser();
    try {
      PSItemDefinition def =
          loadLockedDefinitionOrNull(
              trimmed, "Could not include content type field", session, user);
      if (def == null) {
        return null;
      }
      if (findField(def, simpleName) != null
          || findDisplayMapping(displayMapperOfStatic(def), simpleName) != null) {
        throw new WebApplicationException("Field already included: " + simpleName, 409);
      }
      PSContentEditorMapper editorMapper = contentEditorMapperOf(def);
      ArrayList<String> includesBefore = copyStringList(editorMapper.getSharedFieldIncludes());
      ArrayList<String> sharedExcludesBefore =
          copyStringList(editorMapper.getSharedFieldExcludes());
      ArrayList<String> systemExcludesBefore =
          copyStringList(editorMapper.getSystemFieldExcludes());
      includeRequestedField(def, origin, requestedName, simpleName, body, session, user);
      try {
        saveLockedDefinition(def, "Could not include content type field", session, user);
      } catch (PSErrorsException e) {
        rollbackFailedInclude(
            def,
            simpleName,
            includesBefore,
            sharedExcludesBefore,
            systemExcludesBefore,
            session,
            user);
        throwIncludeSaveFailure(e, idOrName);
      }
      PSItemDefinition reloaded = reloadItemDef(trimmed);
      return reloaded != null ? toDetail(reloaded) : toDetail(def);
    } catch (ContentTypeDesignLockException
        | IllegalArgumentException
        | WebApplicationException e) {
      throw e;
    } catch (IllegalStateException e) {
      // Already carries an actionable detail (for example the enriched
      // save-failure message above); do not blanket-rewrap it.
      throw e;
    } catch (Exception e) {
      log.error("Failed to include field for {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to include field", e);
    }
  }

  /**
   * Load the locked editable definition for a field mutation, or {@code null} when the content
   * type does not resolve. Lock conflicts surface as {@link ContentTypeDesignLockException}.
   */
  private PSItemDefinition loadLockedDefinitionOrNull(
      String trimmed, String action, String session, String user) {
    IPSGuid ctGuid = resolveExistingContentTypeGuid(trimmed);
    if (ctGuid == null) {
      return null;
    }
    requireHeldLock(ctGuid, action);
    List<PSItemDefinition> locked;
    try {
      locked =
          designSvc.loadContentTypes(
              Collections.singletonList(ctGuid), true, false, session, user);
    } catch (PSErrorResultsException e) {
      throw lockConflict(e, action);
    }
    if (locked == null || locked.isEmpty() || locked.get(0) == null) {
      return null;
    }
    return locked.get(0);
  }

  /**
   * Persist a locked definition. Lock errors surface as {@link ContentTypeDesignLockException};
   * any other {@link PSErrorsException} is rethrown for caller-specific mapping.
   */
  private void saveLockedDefinition(
      PSItemDefinition def, String action, String session, String user)
      throws PSErrorsException {
    try {
      designSvc.saveContentTypes(Collections.singletonList(def), false, session, user);
    } catch (PSErrorsException e) {
      if (hasLockError(e.getErrors())) {
        throw lockConflict(e, action);
      }
      throw e;
    }
  }

  /** Include one system or shared field on the locked definition, by origin. */
  private void includeRequestedField(
      PSItemDefinition def,
      String origin,
      String requestedName,
      String simpleName,
      ContentTypeField body,
      String session,
      String user)
      throws Exception {
    if ("system".equals(origin)) {
      PSDisplayMapping mapping = loadSystemFieldMapping(simpleName, session, user);
      if (mapping == null) {
        throw new WebApplicationException("Unknown system field: " + simpleName, 404);
      }
      includeSystemOrSharedField(def, simpleName, PSField.TYPE_SYSTEM, mapping, null, body);
      return;
    }
    PSSharedFieldGroup group = loadSharedGroupForInclude(requestedName, session, user);
    if (group == null) {
      throw new WebApplicationException("Unknown shared field: " + requestedName, 404);
    }
    PSDisplayMapping mapping = mappingFromSharedGroup(group, simpleName);
    includeSystemOrSharedField(def, simpleName, PSField.TYPE_SHARED, mapping, group, body);
  }

  /** Log and translate a failed include save. Never returns normally. */
  private void throwIncludeSaveFailure(PSErrorsException e, String idOrName) {
    String saveDetail = firstSaveErrorMessage(e.getErrors());
    log.error(
        "Failed to save included field for {}: {}",
        idOrName,
        saveDetail != null ? saveDetail : e.getMessage(),
        e);
    throw new IllegalStateException(
        saveDetail != null
            ? "Failed to save included field: " + saveDetail
            : "Failed to save included field",
        e);
  }

  /**
   * Best-effort rollback of a failed include (#6536). A failed application save can still leave
   * the group include persisted on the saved content editor, orphaning later type saves; restore
   * the pre-include mapper lists, drop the appended display mapping (and the typed field entry
   * the system path adds), and re-save. A failed rollback only warns — the caller still reports
   * the original save error.
   */
  private void rollbackFailedInclude(
      PSItemDefinition def,
      String fieldName,
      ArrayList<String> includesBefore,
      ArrayList<String> sharedExcludesBefore,
      ArrayList<String> systemExcludesBefore,
      String session,
      String user) {
    try {
      PSContentEditorMapper mapper = contentEditorMapperOf(def);
      mapper.setSharedFieldIncludes(new ArrayList<>(includesBefore));
      mapper.setSharedFieldExcludes(new ArrayList<>(sharedExcludesBefore));
      mapper.setSystemFieldExcludes(new ArrayList<>(systemExcludesBefore));
      PSDisplayMapper display = displayMapperOfStatic(def);
      if (display != null) {
        removeDisplayMapping(display, fieldName);
      }
      if (findField(def, fieldName) != null) {
        removeFieldFromSet(def, fieldName);
      }
      saveLockedDefinition(
          def, "Could not roll back failed content type field include", session, user);
    } catch (Exception rollbackErr) {
      log.warn(
          "Failed to roll back failed content type field include for {}", fieldName, rollbackErr);
    }
  }

  @Override
  public Boolean detachSharedField(URI baseUri, String idOrName, String fieldName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    if (StringUtils.isBlank(fieldName)) {
      throw new IllegalArgumentException("fieldName is required");
    }
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    String field = validateDetachFieldName(fieldName);
    requireSessionUserForLock();
    String session = currentSession();
    String user = currentUser();
    try {
      PSItemDefinition def =
          loadLockedDefinitionOrNull(
              trimmed, "Could not detach shared content type field", session, user);
      if (def == null) {
        return null;
      }
      if (!detachSharedFieldAndMapping(def, field)) {
        throw new WebApplicationException("Unknown field: " + field, 404);
      }
      try {
        saveLockedDefinition(def, "Could not detach shared content type field", session, user);
      } catch (PSErrorsException e) {
        throwDetachSaveFailure(e, idOrName);
      }
      return Boolean.TRUE;
    } catch (IllegalStateException
        | IllegalArgumentException
        | WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to detach shared field for {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to detach shared field", e);
    }
  }

  /** Validate the detach target name: trimmed, with no path traversal segments. */
  private static String validateDetachFieldName(String fieldName) {
    String field = fieldName.trim();
    if (field.contains("..") || field.indexOf('/') >= 0 || field.indexOf('\\') >= 0) {
      throw new WebApplicationException("Unknown field: " + field, 404);
    }
    return field;
  }

  /** Log and translate a failed detach save. Never returns normally. */
  private void throwDetachSaveFailure(PSErrorsException e, String idOrName) {
    String details = formatSaveErrors(e);
    log.error("Failed to save shared field detach for {}: {}", idOrName, details, e);
    if (isValidationSaveFailure(e)) {
      throw new IllegalArgumentException("Could not detach shared field: " + details, e);
    }
    throw new IllegalStateException("Failed to save shared field detach: " + details, e);
  }

  /**
   * Detach one included shared field: the field returns to the shared-field excludes and loses
   * its display mapping. The shared group stays included so other shared fields on the type are
   * untouched. Package-visible for unit tests.
   */
  static boolean detachSharedFieldAndMapping(PSItemDefinition def, String fieldName) {
    if (def == null || StringUtils.isBlank(fieldName)) {
      return false;
    }
    String simple = simpleIncludeFieldName(validateIncludeFieldName(fieldName));
    PSContentEditorMapper mapper = contentEditorMapperOf(def);
    PSDisplayMapper display = displayMapperOfStatic(def);
    PSField field = findField(def, simple);
    if (field != null) {
      simple = requireDetachableSharedSubmitName(field);
      // Shared includes leave no type-fieldset entry, but drop a stale one when present
      // (a leftover entry collides with the group child set at save).
      removeFieldFromSet(def, simple);
    } else if (isUnknownOrAlreadyDetached(display, mapper, simple)) {
      // Shared includes materialize from the group, so the type fieldset carries no entry:
      // present means display-mapped and not excluded. Anything else is unknown (or already
      // detached).
      return false;
    }
    addSharedFieldExclude(mapper, simple);
    removeDisplayMapping(display, simple);
    return true;
  }

  /**
   * Resolve the submit name for a detach candidate. Only shared fields can be detached: local
   * fields use DELETE .../fields and any other type is rejected. Package-visible for unit tests.
   */
  static String requireDetachableSharedSubmitName(PSField field) {
    if (field.getType() == PSField.TYPE_LOCAL) {
      throw new IllegalArgumentException(
          "Only shared fields can be detached (local fields use DELETE .../fields)");
    }
    if (field.getType() != PSField.TYPE_SHARED) {
      throw new IllegalArgumentException("Only shared fields can be detached");
    }
    return field.getSubmitName();
  }

  /**
   * True when the shared include is unknown or already detached: shared includes materialize
   * from the group, so the type fieldset carries no entry — present means display-mapped and not
   * excluded. Package-visible for unit tests.
   */
  static boolean isUnknownOrAlreadyDetached(
      PSDisplayMapper display, PSContentEditorMapper mapper, String simple) {
    return findDisplayMapping(display, simple) == null || isSharedFieldExcluded(mapper, simple);
  }

  /** Package-visible for unit tests. True when the field is in the shared-field excludes. */
  static boolean isSharedFieldExcluded(PSContentEditorMapper mapper, String fieldName) {
    if (mapper == null || StringUtils.isBlank(fieldName)) {
      return false;
    }
    return copyStringList(mapper.getSharedFieldExcludes()).stream()
        .anyMatch(n -> n != null && n.equalsIgnoreCase(fieldName));
  }

  /** Package-visible for unit tests. Adds a field back to the shared-field excludes. */
  static void addSharedFieldExclude(PSContentEditorMapper mapper, String fieldName) {
    if (mapper == null || StringUtils.isBlank(fieldName)) {
      throw new IllegalArgumentException("content type editor mapper and field name are required");
    }
    ArrayList<String> names = copyStringList(mapper.getSharedFieldExcludes());
    boolean present = isSharedFieldExcluded(mapper, fieldName);
    if (!present) {
      names.add(fieldName.trim());
    }
    mapper.setSharedFieldExcludes(names);
  }

  /**
   * Resolve initial create-time workflow refs without mutating anything (#8348). Runs before
   * {@code createContentTypes} so an unknown ref fails 400 before identity/lock allocation;
   * {@link #applyWorkflowUpdates} re-resolves when applying onto the created definition.
   */
  private void validateInitialWorkflows(ContentTypeDetail body) {
    if (body.getDefaultWorkflow() != null) {
      resolveWorkflowUuid(body.getDefaultWorkflow(), "defaultWorkflow");
    }
    if (body.getAllowedWorkflows() != null) {
      collectAllowedWorkflowIds(body.getAllowedWorkflows());
    }
  }

  /**
   * Apply default workflow id and/or allowed-workflow inclusion list.
   *
   * <p>{@code allowedWorkflows == null} leaves associations unchanged. Non-null list is a full
   * replace — empty list clears associations (does not re-inject the previous default). When both
   * {@code defaultWorkflow} and a non-empty allowed list are supplied, the default is ensured to
   * appear in the inclusion list.
   */
  private void applyWorkflowUpdates(PSItemDefinition def, ContentTypeDetail body) {
    if (body.getDefaultWorkflow() != null) {
      int wfId = resolveWorkflowUuid(body.getDefaultWorkflow(), "defaultWorkflow");
      def.getContentEditor().setWorkflowId(wfId);
    }
    if (body.getAllowedWorkflows() == null) {
      return;
    }
    List<Integer> wfIds = collectAllowedWorkflowIds(body.getAllowedWorkflows());
    reconcileDefaultWorkflow(def.getContentEditor(), body, wfIds);
    def.getContentEditor()
        .setWorkflowInfo(
            new PSWorkflowInfo(PSWorkflowInfo.TYPE_INCLUSIONARY, new ArrayList<>(wfIds)));
  }

  /**
   * Resolve each allowed-workflow ref to its workflow id, rejecting null rows with their index
   * and dropping duplicates (issue #7890: extracted from {@link #applyWorkflowUpdates} to cut
   * cognitive complexity).
   */
  private List<Integer> collectAllowedWorkflowIds(List<NamedObjectRef> refs) {
    List<Integer> wfIds = new ArrayList<>();
    int i = 0;
    for (NamedObjectRef ref : refs) {
      if (ref == null) {
        throw new IllegalArgumentException("allowedWorkflows[" + i + "] is null");
      }
      int id = resolveWorkflowUuid(ref, "allowedWorkflows[" + i + "]");
      if (!wfIds.contains(id)) {
        wfIds.add(id);
      }
      i++;
    }
    return wfIds;
  }

  /**
   * Keep the editor default consistent with a replaced allowed-workflow set (issue #7890:
   * extracted from {@link #applyWorkflowUpdates} to cut cognitive complexity): force-include
   * the default when the client also set {@code defaultWorkflow} this request (an empty list
   * is a true clear and re-injects nothing); otherwise retarget an orphaned default to the
   * first allowed workflow.
   */
  private void reconcileDefaultWorkflow(
      PSContentEditor editor, ContentTypeDetail body, List<Integer> wfIds) {
    // Only force-include default when the client also set defaultWorkflow this request.
    // Empty list = true clear (do not re-inject prior default).
    if (body.getDefaultWorkflow() != null && !wfIds.isEmpty()) {
      int defaultId = editor.getWorkflowId();
      if (defaultId > 0 && !wfIds.contains(defaultId)) {
        wfIds.add(defaultId);
      }
    } else if (!wfIds.isEmpty()) {
      // Non-empty replace without explicit default: retarget default if orphaned
      int defaultId = editor.getWorkflowId();
      if (defaultId <= 0 || !wfIds.contains(defaultId)) {
        editor.setWorkflowId(wfIds.get(0));
      }
    }
  }

  private int resolveWorkflowUuid(NamedObjectRef ref, String field) {
    if (ref.getGuid() != null) {
      int fromGuid = uuidFromRestGuid(ref.getGuid(), PSTypeEnum.WORKFLOW, field);
      if (fromGuid > 0) {
        requireWorkflowExists(fromGuid, field);
        return fromGuid;
      }
    }
    if (StringUtils.isNotBlank(ref.getName())) {
      IPSWorkflowService wfSvc =
          workflowService != null ? workflowService : PSWorkflowServiceLocator.getWorkflowService();
      List<PSWorkflow> found = wfSvc.findWorkflowsByName(ref.getName().trim());
      if (found == null || found.isEmpty()) {
        throw new IllegalArgumentException(field + " workflow not found: " + ref.getName());
      }
      return found.get(0).getGUID().getUUID();
    }
    throw new IllegalArgumentException(field + " requires name or guid");
  }

  private void requireWorkflowExists(int workflowUuid, String field) {
    IPSWorkflowService wfSvc =
        workflowService != null ? workflowService : PSWorkflowServiceLocator.getWorkflowService();
    IPSGuid g = new PSGuid(PSTypeEnum.WORKFLOW, workflowUuid);
    if (wfSvc.findWorkflow(g).isEmpty()) {
      throw new IllegalArgumentException(field + " workflow not found: " + workflowUuid);
    }
  }

  List<IPSGuid> resolveTemplateGuids(List<NamedObjectRef> refs) {
    List<IPSGuid> out = new ArrayList<>();
    if (refs == null) {
      return out;
    }
    int i = 0;
    for (NamedObjectRef ref : refs) {
      if (ref == null) {
        throw new IllegalArgumentException("allowedTemplates[" + i + "] is null");
      }
      out.add(resolveTemplateGuid(ref, "allowedTemplates[" + i + "]"));
      i++;
    }
    return out;
  }

  private IPSGuid resolveTemplateGuid(NamedObjectRef ref, String field) {
    IPSAssemblyService asm =
        assemblyService != null
            ? assemblyService
            : PSAssemblyServiceLocator.getAssemblyService();
    if (ref.getGuid() != null) {
      String sv = ref.getGuid().getStringValue();
      if (StringUtils.isNotBlank(sv)) {
        try {
          IPSGuid g = ApiUtils.convertGuid(ref.getGuid());
          // Normalize type if untyped numeric guid
          if (g.getType() == 0) {
            g = new PSGuid(PSTypeEnum.TEMPLATE, g.getUUID());
          }
          try {
            asm.loadTemplate(g, false);
          } catch (PSAssemblyException e) {
            throw new IllegalArgumentException(field + " template not found: " + sv, e);
          }
          return g;
        } catch (IllegalArgumentException e) {
          throw e;
        } catch (Exception e) {
          throw new IllegalArgumentException(field + " invalid template guid: " + sv, e);
        }
      }
      int uuid = ref.getGuid().getUuid();
      if (uuid > 0) {
        IPSGuid g = new PSGuid(PSTypeEnum.TEMPLATE, uuid);
        try {
          asm.loadTemplate(g, false);
        } catch (PSAssemblyException e) {
          throw new IllegalArgumentException(field + " template not found uuid=" + uuid, e);
        }
        return g;
      }
    }
    if (StringUtils.isNotBlank(ref.getName())) {
      try {
        IPSAssemblyTemplate t = asm.findTemplateByName(ref.getName().trim());
        if (t == null || t.getGUID() == null) {
          throw new IllegalArgumentException(field + " template not found: " + ref.getName());
        }
        return t.getGUID();
      } catch (PSAssemblyException e) {
        throw new IllegalArgumentException(field + " template not found: " + ref.getName(), e);
      }
    }
    throw new IllegalArgumentException(field + " requires name or guid");
  }

  /**
   * Prefer stringValue guid form, then uuid field. Returns 0 when guid cannot contribute a positive
   * uuid (caller may fall through to name).
   */
  private int uuidFromRestGuid(Guid guid, PSTypeEnum expectedType, String field) {
    if (guid == null) {
      return 0;
    }
    String sv = guid.getStringValue();
    if (StringUtils.isNotBlank(sv)) {
      try {
        IPSGuid g = ApiUtils.convertGuid(guid);
        if (g.getType() == 0) {
          g = new PSGuid(expectedType, g.getUUID());
        }
        return g.getUUID();
      } catch (Exception e) {
        throw new IllegalArgumentException(field + " invalid guid: " + sv, e);
      }
    }
    int uuid = guid.getUuid();
    return uuid > 0 ? uuid : 0;
  }

  private void applyMetaUpdates(PSItemDefinition def, ContentTypeDetail body) {
    // Name is not applied here; CD-01 rename uses renameContentType / PUT .../name.
    if (body.getLabel() != null) {
      applyContentTypeLabel(def, body.getLabel());
    }
    if (body.getDescription() != null) {
      def.setDescription(body.getDescription());
    }
    if (body.getEnabled() != null) {
      def.setEnabled(body.getEnabled());
    }
    if (body.getHideFromMenu() != null) {
      def.setHidden(body.getHideFromMenu());
    }
  }

  /**
   * Apply a content-type label. A non-blank label replaces the stored label after surrounding
   * space and line breaks are removed. An explicit blank label does not clear the internal name:
   * the name is stored as the label so the catalog shows the name. Description and enabled are not
   * changed.
   */
  static void applyContentTypeLabel(PSItemDefinition def, String rawLabel) {
    if (def == null || rawLabel == null) {
      return;
    }
    String label = rawLabel.replaceAll("[\\r\\n]+", " ").trim();
    if (!label.isEmpty()) {
      def.setLabel(label);
      return;
    }
    String name = StringUtils.trimToEmpty(def.getName());
    if (!name.isEmpty()) {
      def.setLabel(name);
    }
  }

  /**
   * Apply writable field patches ({@code searchable}, occurrence / required, local display {@code
   * label}, parent {@code sequence}). A required flag that does not change the current occurrence
   * is a no-op, including on system and shared fields. Changing required is local-only. Rule
   * expressions use {@link #replaceFieldRuleExpressions}; control property names/values use {@link
   * #replaceFieldControlProperties}.
   */
  private void applyFieldUpdates(
      PSItemDefinition def, String idOrName, List<ContentTypeField> fields) {
    if (fields == null || fields.isEmpty()) {
      return;
    }
    for (ContentTypeField patch : fields) {
      applySingleFieldUpdate(def, idOrName, patch);
    }
    applyFieldOrder(def, fields);
  }

  /**
   * Apply one PUT detail field patch (label, searchable, occurrence/required). Unknown fields
   * are 404 unless the patch only sets display {@code sequence}.
   */
  private void applySingleFieldUpdate(
      PSItemDefinition def, String idOrName, ContentTypeField patch) {
    if (patch == null || StringUtils.isBlank(patch.getName())) {
      return;
    }
    PSField field = findField(def, patch.getName());
    if (field == null && def.getFieldSet() != null) {
      field = def.getFieldSet().findFieldByName(patch.getName(), true);
    }
    if (field == null) {
      // System-mod fields are listed on GET (getAllFields) but findFieldByName(false)
      // skips them. Sequence-only patches still reorder the display mapping.
      if (isSequenceOnlyPatch(patch)) {
        return;
      }
      // Runtime-merged system/shared fields may not be materialized in the locked definition yet;
      // materialize a per-type entry before failing 404 (matching resolveRuleTargetField).
      field = materializeRuntimeField(def, idOrName, patch.getName());
    }
    if (field == null) {
      throw new WebApplicationException("Unknown field: " + patch.getName(), 404);
    }
    if (patch.getLabel() != null) {
      applyLocalFieldDisplayLabel(def, field, patch.getLabel());
    }
    if (patch.getSearchable() != null) {
      field.setUserSearchable(patch.getSearchable());
    }
    applySearchPropertyFlags(field, patch);
    applyLocalFieldWorkbenchProperties(def, field, patch);
    applyFieldOccurrenceOrRequired(field, patch);
  }

  /**
   * Apply the {@code PSSearchProperties} FTS flags from a PUT detail patch (#8348). Omitted
   * (null) flags leave the stored value unchanged. {@code visibleToGlobalQuery} mirrors the
   * legacy {@code includeInMultiFieldQuery} name (same stored flag); when both are supplied the
   * explicit {@code visibleToGlobalQuery} wins. Enable-transformation is applied first because
   * its setter also marks the field visible to the global query — an explicit visible flag in the
   * same patch then applies on top.
   */
  private static void applySearchPropertyFlags(PSField field, ContentTypeField patch) {
    if (patch.getEnableTransformation() == null
        && patch.getTokenizeSearchContent() == null
        && patch.getUserCustomizable() == null
        && patch.getVisibleToGlobalQuery() == null
        && patch.getIncludeInMultiFieldQuery() == null) {
      return;
    }
    PSSearchProperties searchProps = field.getSearchProperties();
    if (patch.getEnableTransformation() != null) {
      applyEnableTransformation(field, searchProps, patch.getEnableTransformation());
    }
    if (patch.getTokenizeSearchContent() != null) {
      searchProps.setTokenizeSearchContent(patch.getTokenizeSearchContent());
    }
    if (patch.getUserCustomizable() != null) {
      searchProps.setUserCustomizable(patch.getUserCustomizable());
    }
    Boolean visible =
        patch.getVisibleToGlobalQuery() != null
            ? patch.getVisibleToGlobalQuery()
            : patch.getIncludeInMultiFieldQuery();
    if (visible != null) {
      searchProps.setVisibleToGlobalQuery(visible);
    }
    field.setSearchProperties(searchProps);
  }

  /**
   * Apply enable-transformation, honoring the data-type lock: a locked flag (binary types) is a
   * 400 when the patch would change it, and a no-op when it already matches.
   */
  static void applyEnableTransformation(
      PSField field, PSSearchProperties searchProps, boolean enableTransformation) {
    if (searchProps.isEnableTransformationLocked()) {
      if (searchProps.isEnableTransformation() != enableTransformation) {
        throw new IllegalArgumentException(
            "enableTransformation is locked for field "
                + field.getSubmitName()
                + " by its data type");
      }
      return;
    }
    searchProps.setEnableTransformation(enableTransformation);
  }

  /** Occurrence wins when present; otherwise a required flag patch applies on its own. */
  private static void applyFieldOccurrenceOrRequired(PSField field, ContentTypeField patch) {
    if (StringUtils.isNotBlank(patch.getOccurrence())) {
      applyFieldOccurrence(field, patch);
    } else if (patch.getRequired() != null) {
      applyLocalFieldRequired(field, patch.getRequired());
    }
  }

  /** Parse an occurrence patch and store its dimension. Unparseable values are 400. */
  private static void applyFieldOccurrence(PSField field, ContentTypeField patch) {
    Integer dim = occurrenceFromApi(patch.getOccurrence());
    if (dim == null) {
      throw new IllegalArgumentException(
          "Invalid occurrence for field " + patch.getName() + ": " + patch.getOccurrence());
    }
    try {
      field.setOccurrenceDimension(dim, null);
    } catch (PSSystemValidationException e) {
      throw new IllegalArgumentException(
          "Invalid occurrence for field " + patch.getName() + ": " + patch.getOccurrence(), e);
    }
  }

  /** True when the patch only sets display {@code sequence} (parent or child set). */
  static boolean isSequenceOnlyPatch(ContentTypeField patch) {
    return patch != null
        && patch.getSequence() != null
        && patch.getLabel() == null
        && patch.getSearchable() == null
        && patch.getRequired() == null
        && StringUtils.isBlank(patch.getOccurrence())
        && patch.getStorageSize() == null
        && patch.getDefaultValue() == null
        && patch.getMimeTypeMode() == null
        && patch.getMimeTypeValue() == null
        && patch.getMnemonic() == null
        && patch.getErrorLabel() == null
        && patch.getShowInSummary() == null
        && patch.getShowInPreview() == null
        && patch.getShowClearBinary() == null
        && patch.getIncludeInMultiFieldQuery() == null
        && patch.getVisibleToGlobalQuery() == null
        && patch.getEnableTransformation() == null
        && patch.getTokenizeSearchContent() == null
        && patch.getUserCustomizable() == null;
  }

  /**
   * Reorder display mappings from PUT detail {@code sequence} patches. {@code sequence} is the
   * zero-based index among the field's own set: blank {@code fieldSet} (or the parent set name)
   * reorders the root mapper; a named complex child {@code fieldSet} reorders that child's nested
   * display mapper. Omitted sequence leaves order unchanged. Unknown child field set is 400;
   * fields without a mapping in the target set are 400.
   */
  static void applyFieldOrder(PSItemDefinition def, List<ContentTypeField> fields) {
    if (fields == null || fields.isEmpty()) {
      return;
    }
    Map<String, Map<String, Integer>> wantedBySet = collectOrderGroups(def, fields);
    if (wantedBySet.isEmpty()) {
      return;
    }
    PSDisplayMapper parentMapper = displayMapperOfStatic(def);
    if (parentMapper == null) {
      throw new IllegalArgumentException("Content type has no display mapper");
    }
    for (Map.Entry<String, Map<String, Integer>> group : wantedBySet.entrySet()) {
      PSDisplayMapper mapper =
          group.getKey().isEmpty()
              ? parentMapper
              : mapperForOrderGroup(def, parentMapper, group.getKey());
      reorderMappings(mapper, group.getValue());
    }
  }

  /**
   * Nested mapper for an order group, falling back to the parent mapper for simple-child sets
   * (e.g. the {@code shared} shared-group set, #7873 residual) whose field mappings live as
   * top-level placeholders in the parent mapper. Unknown sets still 400 via {@link
   * #nestedMapperForChildSet}. Groups keep separate sequence maps, so sequential slot-swaps on
   * the same parent mapper compose without colliding.
   */
  static PSDisplayMapper mapperForOrderGroup(
      PSItemDefinition def, PSDisplayMapper parentMapper, String setName) {
    try {
      return nestedMapperForChildSet(def, parentMapper, setName);
    } catch (IllegalArgumentException noNestedMapper) {
      if (isParentNestedSimpleSet(def, setName)) {
        if (parentMapper == null) {
          throw new IllegalArgumentException("Content type has no display mapper");
        }
        return parentMapper;
      }
      throw noNestedMapper;
    }
  }

  /** True when the parent field set directly contains a non-complex child set with this name. */
  static boolean isParentNestedSimpleSet(PSItemDefinition def, String setName) {
    return nestedSimpleChildName(def, setName) != null;
  }

  /** Canonical name of a directly nested non-complex child set, or {@code null} when absent. */
  static String nestedSimpleChildName(PSItemDefinition def, String setName) {
    PSFieldSet parent = def != null ? def.getFieldSet() : null;
    if (parent == null || StringUtils.isBlank(setName)) {
      return null;
    }
    Iterator<?> members = parent.getAll();
    if (members == null) {
      return null;
    }
    for (Iterator<?> it = members; it.hasNext(); ) {
      Object member = it.next();
      if (member instanceof PSFieldSet set
          && setName.equalsIgnoreCase(set.getName())
          && set.getType() != PSFieldSet.TYPE_COMPLEX_CHILD) {
        return set.getName();
      }
    }
    return null;
  }

  /**
   * Group sequence patches by set ({@code ""} = parent, otherwise the canonical complex-child
   * set name), validating names, signs, and duplicates. Package-visible for unit tests.
   */
  static Map<String, Map<String, Integer>> collectOrderGroups(
      PSItemDefinition def, List<ContentTypeField> fields) {
    // "" key = parent group; otherwise the canonical complex-child set name.
    Map<String, Map<String, Integer>> wantedBySet = new LinkedHashMap<>();
    for (ContentTypeField patch : fields) {
      if (patch == null || patch.getSequence() == null) {
        continue;
      }
      if (StringUtils.isBlank(patch.getName())) {
        continue;
      }
      if (patch.getSequence() < 0) {
        throw new IllegalArgumentException("Field sequence must be >= 0: " + patch.getName());
      }
      String setKey = orderGroupKey(def, patch.getFieldSet(), patch.getName());
      Map<String, Integer> wanted = wantedBySet.computeIfAbsent(setKey, key -> new HashMap<>());
      if (wanted.put(patch.getName(), patch.getSequence()) != null) {
        throw new IllegalArgumentException("Duplicate field in order: " + patch.getName());
      }
    }
    return wantedBySet;
  }

  /**
   * Resolve the order group for one sequence patch: {@code ""} for the parent set (blank {@code
   * fieldSet} or the parent set name), otherwise the canonical complex-child set name. Unknown
   * child set is 400.
   */
  static String orderGroupKey(PSItemDefinition def, String fieldSet, String fieldName) {
    if (StringUtils.isBlank(fieldSet)) {
      return "";
    }
    PSFieldSet parent = def != null ? def.getFieldSet() : null;
    if (parent != null
        && (fieldSet.equalsIgnoreCase(parent.getName()) || "parent".equalsIgnoreCase(fieldSet))) {
      return "";
    }
    PSFieldSet child = findComplexChild(def, fieldSet);
    if (child != null) {
      return child.getName();
    }
    // Simple-child shared/system sets (e.g. {@code shared}, #7873 residual) order against the
    // parent mapper; the mapper fallback lives in {@link #mapperForOrderGroup}.
    String simple = nestedSimpleChildName(def, fieldSet);
    if (simple != null) {
      return simple;
    }
    throw new IllegalArgumentException(
        "Unknown child field set for field order: " + fieldSet + " (" + fieldName + ")");
  }

  /**
   * Resolve the nested display mapper holding one complex child's field mappings. No silent
   * fallback to the parent mapper: reordering against the wrong mapper would scramble parent
   * order, so a child set without a nested mapper is 400.
   */
  static PSDisplayMapper nestedMapperForChildSet(
      PSItemDefinition def, PSDisplayMapper parentMapper, String childSetName) {
    try {
      PSDisplayMapper named =
          def != null ? def.getDisplayMapper(childSetName) : null;
      if (named != null) {
        return named;
      }
    } catch (RuntimeException ignore) {
      // mocked defs may not implement getDisplayMapper
    }
    if (parentMapper != null) {
      PSDisplayMapping container = findDisplayMapping(parentMapper, childSetName);
      if (container != null && container.getDisplayMapper() != null) {
        return container.getDisplayMapper();
      }
    }
    throw new IllegalArgumentException(
        "Child field set has no display mapper: " + childSetName);
  }

  /** Slot-swap reorder of one display mapper for one order group. */
  @SuppressWarnings("unchecked")
  static void reorderMappings(PSDisplayMapper mapper, Map<String, Integer> wanted) {
    java.util.Set<Integer> seen = new HashSet<>();
    for (Integer sequence : wanted.values()) {
      if (!seen.add(sequence)) {
        throw new IllegalArgumentException("Duplicate field sequence: " + sequence);
      }
    }
    List<Integer> slots = new ArrayList<>();
    List<PSDisplayMapping> mappings = new ArrayList<>();
    for (int i = 0; i < mapper.size(); i++) {
      Object entry = mapper.get(i);
      if (!(entry instanceof PSDisplayMapping mapping)) {
        continue;
      }
      if (mapping.getFieldRef() != null && wanted.containsKey(mapping.getFieldRef())) {
        slots.add(i);
        mappings.add(mapping);
      }
    }
    if (mappings.isEmpty()) {
      throw new IllegalArgumentException("Field has no display mapping for the requested order");
    }
    // Rows without a mapping in this set (unmapped or nested elsewhere) are not reorderable.
    Map<String, Integer> order = wanted;
    if (mappings.size() != wanted.size()) {
      order = new HashMap<>();
      for (PSDisplayMapping mapping : mappings) {
        order.put(mapping.getFieldRef(), wanted.get(mapping.getFieldRef()));
      }
    }
    Map<String, Integer> sortOrder = order;
    mappings.sort(Comparator.comparingInt(m -> sortOrder.get(m.getFieldRef())));
    for (int i = 0; i < slots.size(); i++) {
      mapper.setElementAt(mappings.get(i), slots.get(i));
    }
  }

  /** Stamp parent-field {@code sequence} from display-mapper order and sort those rows. */
  static void assignParentFieldSequences(PSDisplayMapper mapper, List<ContentTypeField> fields) {
    if (mapper == null || fields == null || fields.isEmpty()) {
      return;
    }
    Map<String, ContentTypeField> parents = collectParentRows(fields);
    if (!stampParentSequences(mapper, parents)) {
      return;
    }
    reorderParentRowsBySequence(fields);
  }

  /** Parent-set rows (blank {@code fieldSet}) keyed by name. */
  private static Map<String, ContentTypeField> collectParentRows(List<ContentTypeField> fields) {
    Map<String, ContentTypeField> parents = new HashMap<>();
    for (ContentTypeField field : fields) {
      if (field == null
          || StringUtils.isBlank(field.getName())
          || StringUtils.isNotBlank(field.getFieldSet())) {
        continue;
      }
      parents.put(field.getName(), field);
    }
    return parents;
  }

  /**
   * Stamp {@code sequence} on parent rows from display-mapper order. Returns whether any row
   * was stamped.
   */
  private static boolean stampParentSequences(
      PSDisplayMapper mapper, Map<String, ContentTypeField> parents) {
    int sequence = 0;
    boolean any = false;
    for (int i = 0; i < mapper.size(); i++) {
      Object entry = mapper.get(i);
      if (!(entry instanceof PSDisplayMapping mapping)) {
        continue;
      }
      ContentTypeField field = parents.get(mapping.getFieldRef());
      if (field == null) {
        continue;
      }
      field.setSequence(sequence++);
      any = true;
    }
    return any;
  }

  /**
   * Re-sort rows in place: stamped parents by sequence, then unstamped parents, then the
   * remaining (child-set) rows.
   */
  private static void reorderParentRowsBySequence(List<ContentTypeField> fields) {
    List<ContentTypeField> ordered = new ArrayList<>();
    List<ContentTypeField> unmappedParents = new ArrayList<>();
    List<ContentTypeField> others = new ArrayList<>();
    for (ContentTypeField field : fields) {
      if (field != null
          && StringUtils.isBlank(field.getFieldSet())
          && field.getSequence() != null) {
        ordered.add(field);
      } else if (field != null && StringUtils.isBlank(field.getFieldSet())) {
        unmappedParents.add(field);
      } else {
        others.add(field);
      }
    }
    ordered.sort(Comparator.comparingInt(ContentTypeField::getSequence));
    fields.clear();
    fields.addAll(ordered);
    fields.addAll(unmappedParents);
    fields.addAll(others);
  }

  /**
   * Stamp child-field {@code sequence} from each complex child's nested display-mapper order and
   * sort child rows by set then sequence (unmapped rows last within their set). Lenient: a child
   * set without a resolvable nested mapper keeps its rows unstamped rather than failing GET.
   * Package-visible for unit tests.
   */
  static void assignChildFieldSequences(PSItemDefinition def, List<ContentTypeField> fields) {
    if (def == null || fields == null || fields.isEmpty()) {
      return;
    }
    PSDisplayMapper parentMapper = displayMapperOfStatic(def);
    if (parentMapper == null) {
      return;
    }
    Map<String, PSDisplayMapper> mappersBySet = childNestedMappers(def, parentMapper);
    if (mappersBySet.isEmpty()) {
      return;
    }
    if (!stampChildSequences(def, mappersBySet, fields)) {
      return;
    }
    sortChildRowsBySet(fields);
  }

  /**
   * Nested display mappers keyed by canonical complex-child set name. Lenient: a child set
   * without a resolvable nested mapper is skipped so GET never fails on mapper resolution.
   * Package-visible for unit tests.
   */
  static Map<String, PSDisplayMapper> childNestedMappers(
      PSItemDefinition def, PSDisplayMapper parentMapper) {
    Map<String, PSDisplayMapper> mappersBySet = new LinkedHashMap<>();
    List<PSFieldSet> children = def != null ? def.getComplexChildren() : null;
    if (children == null || children.isEmpty()) {
      return mappersBySet;
    }
    for (PSFieldSet child : children) {
      if (child == null || StringUtils.isBlank(child.getName())) {
        continue;
      }
      try {
        mappersBySet.put(
            child.getName(), nestedMapperForChildSet(def, parentMapper, child.getName()));
      } catch (IllegalArgumentException skip) {
        // GET stays lenient: unstamped rows sort last within their set.
      }
    }
    return mappersBySet;
  }

  /**
   * Stamp child-row {@code sequence} from nested display-mapper order. Rows whose set name
   * differs in case from the canonical child name still match. Returns whether any row was
   * stamped. Package-visible for unit tests.
   */
  static boolean stampChildSequences(
      PSItemDefinition def,
      Map<String, PSDisplayMapper> mappersBySet,
      List<ContentTypeField> fields) {
    Map<String, List<ContentTypeField>> rowsBySet = groupChildRowsBySet(fields);
    boolean any = false;
    for (Map.Entry<String, List<ContentTypeField>> rows : rowsBySet.entrySet()) {
      PSDisplayMapper nested = resolveNestedMapper(def, mappersBySet, rows.getKey());
      if (nested == null) {
        continue;
      }
      if (stampRowsFromMapper(nested, rows.getValue())) {
        any = true;
      }
    }
    return any;
  }

  /** Child rows grouped by their {@code fieldSet} name (case preserved for lookup). */
  private static Map<String, List<ContentTypeField>> groupChildRowsBySet(
      List<ContentTypeField> fields) {
    Map<String, List<ContentTypeField>> rowsBySet = new LinkedHashMap<>();
    for (ContentTypeField field : fields) {
      if (field == null
          || StringUtils.isBlank(field.getName())
          || StringUtils.isBlank(field.getFieldSet())) {
        continue;
      }
      rowsBySet.computeIfAbsent(field.getFieldSet(), key -> new ArrayList<>()).add(field);
    }
    return rowsBySet;
  }

  /**
   * Nested mapper for a set name: exact match first, then a case-insensitive fallback against
   * the canonical child names. {@code null} when the set has no resolvable nested mapper.
   */
  private static PSDisplayMapper resolveNestedMapper(
      PSItemDefinition def, Map<String, PSDisplayMapper> mappersBySet, String setName) {
    PSDisplayMapper nested = mappersBySet.get(setName);
    if (nested == null && def != null) {
      nested = findNestedMapperIgnoreCase(def, mappersBySet, setName);
    }
    return nested;
  }

  /**
   * Stamp {@code sequence} on rows from nested display-mapper order. Returns whether any row
   * was stamped.
   */
  private static boolean stampRowsFromMapper(
      PSDisplayMapper nested, List<ContentTypeField> rows) {
    Map<String, ContentTypeField> byName = new HashMap<>();
    for (ContentTypeField row : rows) {
      byName.put(row.getName(), row);
    }
    int sequence = 0;
    boolean any = false;
    for (int i = 0; i < nested.size(); i++) {
      Object entry = nested.get(i);
      if (!(entry instanceof PSDisplayMapping mapping)) {
        continue;
      }
      ContentTypeField row = byName.get(mapping.getFieldRef());
      if (row == null) {
        continue;
      }
      row.setSequence(sequence++);
      any = true;
    }
    return any;
  }

  /** Nested mapper for a set name that differs in case from the canonical child name. */
  static PSDisplayMapper findNestedMapperIgnoreCase(
      PSItemDefinition def, Map<String, PSDisplayMapper> mappersBySet, String setName) {
    List<PSFieldSet> children = def.getComplexChildren();
    if (children == null) {
      return null;
    }
    for (PSFieldSet child : children) {
      if (child != null && setName.equalsIgnoreCase(child.getName())) {
        return mappersBySet.get(child.getName());
      }
    }
    return null;
  }

  /** Sort child rows after the non-child rows by set then sequence (unstamped last). */
  static void sortChildRowsBySet(List<ContentTypeField> fields) {
    List<ContentTypeField> nonChild = new ArrayList<>();
    List<ContentTypeField> childRows = new ArrayList<>();
    for (ContentTypeField field : fields) {
      if (field != null && StringUtils.isNotBlank(field.getFieldSet())) {
        childRows.add(field);
      } else {
        nonChild.add(field);
      }
    }
    childRows.sort(
        Comparator.comparing(
                (ContentTypeField f) ->
                    f.getFieldSet() != null ? f.getFieldSet().toLowerCase() : "",
                String.CASE_INSENSITIVE_ORDER)
            .thenComparing(
                f -> f.getSequence() == null ? Integer.MAX_VALUE : f.getSequence()));
    fields.clear();
    fields.addAll(nonChild);
    fields.addAll(childRows);
  }

  /**
   * Write a local field's display mapping label (Workbench UI set). Blank is 400. System and
   * shared fields are 400 — origin stays catalog-owned. Missing display mapping is created.
   * Stored text matches local-field create (trailing colon).
   */
  static void applyLocalFieldDisplayLabel(PSItemDefinition def, PSField field, String rawLabel) {
    if (field == null || StringUtils.isBlank(field.getSubmitName())) {
      throw new WebApplicationException("Unknown field", 404);
    }
    if (field.getType() != PSField.TYPE_LOCAL) {
      throw new IllegalArgumentException(
          "Field display label is writable only for local fields: " + field.getSubmitName());
    }
    if (StringUtils.isBlank(rawLabel)) {
      throw new IllegalArgumentException(
          "Field display label is required for field " + field.getSubmitName());
    }
    String label = rawLabel.trim();
    if (!label.endsWith(":")) {
      label = label + ":";
    }
    PSDisplayMapper mapper = displayMapperOfStatic(def);
    if (mapper == null) {
      throw new IllegalArgumentException("Content type has no display mapper");
    }
    PSDisplayMapping mapping = findDisplayMapping(mapper, field.getSubmitName());
    if (mapping == null) {
      ContentTypeField body = new ContentTypeField();
      body.setName(field.getSubmitName());
      body.setLabel(label);
      appendDefaultDisplayMapping(mapper, field.getSubmitName(), body);
      return;
    }
    PSUISet ui = mapping.getUISet();
    if (ui == null) {
      ui = new PSUISet();
      mapping.setUISet(ui);
    }
    PSDisplayText text = new PSDisplayText(label);
    ui.setLabel(text);
    ui.setErrorLabel(text);
  }

  /**
   * Apply CD-05 Workbench field properties on local fields. Non-local fields reject edits to
   * local-only properties with 400.
   */
  static void applyLocalFieldWorkbenchProperties(
      PSItemDefinition def, PSField field, ContentTypeField patch) {
    if (!hasLocalFieldWorkbenchEdit(patch)) {
      return;
    }
    requireLocalFieldForWorkbenchProperties(field);
    validateStorageSizeUnchanged(field, patch);
    applyLocalFieldWorkbenchValues(def, field, patch);
  }

  /** True when the patch sets any CD-05 local-only Workbench property. */
  private static boolean hasLocalFieldWorkbenchEdit(ContentTypeField patch) {
    return patch.getStorageSize() != null
        || patch.getDefaultValue() != null
        || patch.getMimeTypeMode() != null
        || patch.getMimeTypeValue() != null
        || patch.getMnemonic() != null
        || patch.getErrorLabel() != null
        || patch.getShowInSummary() != null
        || patch.getShowInPreview() != null
        || patch.getShowClearBinary() != null;
  }

  /** CD-05 Workbench properties are writable only on local fields. */
  private static void requireLocalFieldForWorkbenchProperties(PSField field) {
    if (field.getType() != PSField.TYPE_LOCAL) {
      throw new IllegalArgumentException(
          "Field properties are writable only for local fields: " + field.getSubmitName());
    }
  }

  /**
   * Reject a storage-size change on an existing field (schema migration owns resizing). Runs
   * before any other property is applied, so a rejected patch leaves the field untouched.
   */
  private static void validateStorageSizeUnchanged(PSField field, ContentTypeField patch) {
    if (patch.getStorageSize() == null) {
      return;
    }
    String currentSize = StringUtils.trimToNull(field.getDataFormat());
    String requestedSize = StringUtils.trimToNull(patch.getStorageSize());
    if (!Objects.equals(currentSize, requestedSize)) {
      throw new IllegalArgumentException(
          "storageSize cannot be modified on an existing field without schema migration: "
              + field.getSubmitName());
    }
  }

  /** Apply the CD-05 values (default, mime type, display flags, UI mnemonic/error label). */
  private static void applyLocalFieldWorkbenchValues(
      PSItemDefinition def, PSField field, ContentTypeField patch) {
    if (patch.getDefaultValue() != null) {
      String dv = patch.getDefaultValue();
      field.setDefault(dv.isEmpty() ? null : new PSTextLiteral(dv));
    }
    if (patch.getMimeTypeMode() != null || patch.getMimeTypeValue() != null) {
      applyMimeTypeProperties(field, patch.getMimeTypeMode(), patch.getMimeTypeValue());
    }
    if (patch.getShowInSummary() != null) {
      field.setShowInSummary(patch.getShowInSummary());
    }
    if (patch.getShowInPreview() != null) {
      field.setShowInPreview(patch.getShowInPreview());
    }
    if (patch.getShowClearBinary() != null) {
      field.setClearBinaryParam(patch.getShowClearBinary());
    }
    if (patch.getMnemonic() != null || patch.getErrorLabel() != null) {
      applyDisplayUiProperties(def, field, patch.getMnemonic(), patch.getErrorLabel());
    }
  }

  static void applyMimeTypeProperties(
      PSField field, String rawMode, String rawValue) {
    String modeStr = StringUtils.trimToEmpty(rawMode);
    if (modeStr.isEmpty()) {
      PSField.PSMimeTypeModeEnum existing = field.getMimeTypeMode();
      if (existing == null || existing == PSField.PSMimeTypeModeEnum.DEFAULT) {
        field.clearMimeTypeProperty();
        return;
      }
      String val = StringUtils.trimToNull(rawValue);
      if (val == null) {
        throw new IllegalArgumentException(
            "mimeTypeValue is required for mimeTypeMode " + mapMimeTypeMode(existing));
      }
      field.setMimeType(existing, val);
      return;
    }
    PSField.PSMimeTypeModeEnum mode = parseMimeTypeMode(modeStr);
    if (mode == PSField.PSMimeTypeModeEnum.DEFAULT) {
      field.clearMimeTypeProperty();
      return;
    }
    String val = StringUtils.trimToNull(rawValue);
    if (val == null) {
      throw new IllegalArgumentException(
          "mimeTypeValue is required for mimeTypeMode " + mapMimeTypeMode(mode));
    }
    field.setMimeType(mode, val);
  }

  static PSField.PSMimeTypeModeEnum parseMimeTypeMode(String rawMode) {
    String normalized = rawMode.trim();
    if ("default".equalsIgnoreCase(normalized)) {
      return PSField.PSMimeTypeModeEnum.DEFAULT;
    }
    if ("fromSelection".equalsIgnoreCase(normalized)
        || "from_selection".equalsIgnoreCase(normalized)
        || "From Selection".equalsIgnoreCase(normalized)) {
      return PSField.PSMimeTypeModeEnum.FROM_SELECTION;
    }
    if ("fromExtField".equalsIgnoreCase(normalized)
        || "from_ext_field".equalsIgnoreCase(normalized)
        || "From Extension Field".equalsIgnoreCase(normalized)) {
      return PSField.PSMimeTypeModeEnum.FROM_EXT_FIELD;
    }
    if ("fromMimeTypeField".equalsIgnoreCase(normalized)
        || "from_mimetype_field".equalsIgnoreCase(normalized)
        || "From Mime Type Field".equalsIgnoreCase(normalized)) {
      return PSField.PSMimeTypeModeEnum.FROM_MIMETYPE_FIELD;
    }
    throw new IllegalArgumentException("Invalid mimeTypeMode: " + rawMode);
  }

  static String mapMimeTypeMode(PSField.PSMimeTypeModeEnum mode) {
    if (mode == null) {
      return null;
    }
    return switch (mode) {
      case DEFAULT -> "default";
      case FROM_SELECTION -> "fromSelection";
      case FROM_EXT_FIELD -> "fromExtField";
      case FROM_MIMETYPE_FIELD -> "fromMimeTypeField";
    };
  }

  private static void applyDisplayUiProperties(
      PSItemDefinition def, PSField field, String mnemonic, String errorLabel) {
    PSDisplayMapper mapper = displayMapperOfStatic(def);
    if (mapper == null) {
      throw new IllegalArgumentException("Content type has no display mapper");
    }
    PSDisplayMapping mapping = findDisplayMapping(mapper, field.getSubmitName());
    if (mapping == null) {
      ContentTypeField body = new ContentTypeField();
      body.setName(field.getSubmitName());
      body.setLabel(field.getSubmitName());
      appendDefaultDisplayMapping(mapper, field.getSubmitName(), body);
      mapping = findDisplayMapping(mapper, field.getSubmitName());
    }
    if (mapping == null) {
      return;
    }
    PSUISet ui = mapping.getUISet();
    if (ui == null) {
      ui = new PSUISet();
      mapping.setUISet(ui);
    }
    if (mnemonic != null) {
      String trimmedMnemonic = mnemonic.trim();
      if (trimmedMnemonic.length() > 1) {
        throw new IllegalArgumentException(
            "Mnemonic must be at most 1 character for field " + field.getSubmitName());
      }
      ui.setAccessKey(trimmedMnemonic);
    }
    if (errorLabel != null) {
      String trimmedErrorLabel = errorLabel.trim();
      ui.setErrorLabel(trimmedErrorLabel.isEmpty() ? null : new PSDisplayText(trimmedErrorLabel));
    }
  }

  /**
   * Set or clear the required flag on one field. An unchanged flag does not rewrite occurrence, so
   * a one-or-more field stays one-or-more and a system or shared field can be saved with its
   * current flag. Changing the flag is local-only: required stores {@code required}, and clearing
   * it stores {@code optional}. System and shared fields are 400.
   */
  static void applyLocalFieldRequired(PSField field, Boolean required) {
    if (field == null || required == null) {
      return;
    }
    boolean next = Boolean.TRUE.equals(required);
    boolean current = occurrenceImpliesRequired(field.getOccurrenceDimension(null));
    if (next == current) {
      return;
    }
    if (field.getType() != PSField.TYPE_LOCAL) {
      throw new IllegalArgumentException(
          "Field required is writable only for local fields: " + field.getSubmitName());
    }
    int dim =
        next ? PSField.OCCURRENCE_DIMENSION_REQUIRED : PSField.OCCURRENCE_DIMENSION_OPTIONAL;
    try {
      field.setOccurrenceDimension(dim, null);
    } catch (PSSystemValidationException e) {
      throw new IllegalArgumentException(
          "Invalid required flag for field " + field.getSubmitName(), e);
    }
  }

  /** Map API occurrence string back to PSField dimension, or null if unknown. */
  static Integer occurrenceFromApi(String occurrence) {
    if (occurrence == null) return null;
    return switch (occurrence) {
      case "optional" -> PSField.OCCURRENCE_DIMENSION_OPTIONAL;
      case "required" -> PSField.OCCURRENCE_DIMENSION_REQUIRED;
      case "oneOrMore" -> PSField.OCCURRENCE_DIMENSION_ONE_OR_MORE;
      case "zeroOrMore" -> PSField.OCCURRENCE_DIMENSION_ZERO_OR_MORE;
      case "count" -> PSField.OCCURRENCE_DIMENSION_COUNT;
      default -> null;
    };
  }

  private List<NamedObjectRef> loadWorkflows(
      IPSGuid ctGuid, int defaultWfId, PSContentEditor editor) {
    List<NamedObjectRef> out = new ArrayList<>(collectMgrWorkflowRefs(ctGuid, defaultWfId));
    if (out.isEmpty()) {
      out.addAll(collectEditorWorkflowRefs(editor, defaultWfId));
    }
    sortWorkflowRefsByLabel(out);
    return out;
  }

  /**
   * Workflow refs from the content-manager type associations (issue #7890: extracted from {@link
   * #loadWorkflows} to cut cognitive complexity). Degrades to empty when no server content
   * manager is available; the editor fallback below covers that path.
   */
  List<NamedObjectRef> collectMgrWorkflowRefs(IPSGuid ctGuid, int defaultWfId) {
    List<NamedObjectRef> out = new ArrayList<>();
    try {
      IPSContentMgr mgr = PSContentMgrLocator.getContentMgr();
      List<PSContentTypeWorkflow> rels = mgr.findContentTypeWorkflowAssociations(ctGuid);
      if (rels != null) {
        for (PSContentTypeWorkflow rel : rels) {
          if (rel == null || rel.getWorkflowId() == null) continue;
          // IPSGuid.getUUID() is the 32-bit object id (int); do not cast longValue()
          int wfUuid = rel.getWorkflowId().getUUID();
          out.add(toWorkflowRef(wfUuid, wfUuid == defaultWfId));
        }
      }
    } catch (Exception e) {
      log.debug("Could not load workflows for content type {}: {}", ctGuid, e.getMessage());
    }
    return out;
  }

  /**
   * Workflow refs from the editor inclusionary list, used when the manager returned nothing
   * (issue #7890: extracted from {@link #loadWorkflows} to cut cognitive complexity). Null rows
   * and non-positive ids are dropped.
   */
  List<NamedObjectRef> collectEditorWorkflowRefs(PSContentEditor editor, int defaultWfId) {
    List<NamedObjectRef> out = new ArrayList<>();
    if (editor == null || editor.getWorkflowInfo() == null) {
      return out;
    }
    Iterator<Integer> values = editor.getWorkflowInfo().getValues();
    if (values == null) {
      return out;
    }
    while (values.hasNext()) {
      Integer id = values.next();
      if (id != null && id > 0) {
        out.add(toWorkflowRef(id, id == defaultWfId));
      }
    }
    return out;
  }

  /**
   * Case-insensitive label sort for workflow refs, null labels first (issue #7890: extracted
   * from {@link #loadWorkflows} to cut cognitive complexity).
   */
  static void sortWorkflowRefsByLabel(List<NamedObjectRef> refs) {
    refs.sort(
        Comparator.comparing(
            r -> r.getLabel() != null ? r.getLabel() : "", String.CASE_INSENSITIVE_ORDER));
  }

  private NamedObjectRef toWorkflowRef(int workflowUuid, boolean isDefault) {
    NamedObjectRef ref = new NamedObjectRef();
    IPSGuid g = new PSGuid(PSTypeEnum.WORKFLOW, workflowUuid);
    ref.setGuid(ApiUtils.convertGuid(g));
    ref.setIsDefault(isDefault);
    try {
      IPSWorkflowService wfSvc =
          workflowService != null ? workflowService : PSWorkflowServiceLocator.getWorkflowService();
      PSWorkflow wf = wfSvc.findWorkflow(g).orElse(null);
      if (wf != null) {
        ref.setName(wf.getName());
        ref.setLabel(StringUtils.defaultIfBlank(wf.getLabel(), wf.getName()));
      } else {
        ref.setName(String.valueOf(workflowUuid));
        ref.setLabel(String.valueOf(workflowUuid));
      }
    } catch (Exception e) {
      ref.setName(String.valueOf(workflowUuid));
      ref.setLabel(String.valueOf(workflowUuid));
    }
    return ref;
  }

  private List<NamedObjectRef> loadTemplates(IPSGuid ctGuid) {
    List<NamedObjectRef> out = new ArrayList<>();
    try {
      IPSAssemblyService asm =
          assemblyService != null
              ? assemblyService
              : PSAssemblyServiceLocator.getAssemblyService();
      List<IPSAssemblyTemplate> templates = asm.findTemplatesByContentType(ctGuid);
      if (templates != null) {
        for (IPSAssemblyTemplate t : templates) {
          if (t == null) continue;
          NamedObjectRef ref = new NamedObjectRef();
          try {
            if (t.getGUID() != null) {
              ref.setGuid(ApiUtils.convertGuid(t.getGUID()));
            }
          } catch (Exception ignore) {
            // optional
          }
          ref.setName(t.getName());
          ref.setLabel(StringUtils.defaultIfBlank(t.getLabel(), t.getName()));
          out.add(ref);
        }
      }
    } catch (Exception e) {
      log.debug("Could not load templates for content type {}: {}", ctGuid, e.getMessage());
    }
    out.sort(
        Comparator.comparing(
            r -> r.getLabel() != null ? r.getLabel() : "", String.CASE_INSENSITIVE_ORDER));
    return out;
  }

  private void addFieldsFromSet(
      PSFieldSet fieldSet,
      String fieldSetName,
      Map<String, String> controlByField,
      Map<String, List<ContentTypeControlProperty>> controlPropsByField,
      List<ContentTypeField> out) {
    if (fieldSet == null) {
      return;
    }
    PSField[] all = fieldSet.getAllFields();
    if (all == null) {
      return;
    }
    for (PSField field : all) {
      addField(field, fieldSetName, controlByField, controlPropsByField, out);
    }
  }

  /**
   * Parent-pass field rows for {@link #toDetail}: only the direct {@code PSField} members of the
   * parent set. {@link PSFieldSet#getAllFields()} recurses into contained complex-child sets, so
   * using it for the parent pass lists every child field twice (once parent-flat, once with the
   * set name from the child loop). The child loop stays the single source of child rows (#6600).
   */
  private void addDirectFieldsFromSet(
      PSFieldSet fieldSet,
      String fieldSetName,
      Map<String, String> controlByField,
      Map<String, List<ContentTypeControlProperty>> controlPropsByField,
      List<ContentTypeField> out) {
    if (fieldSet == null) {
      return;
    }
    Iterator<?> direct = fieldSet.getAll();
    if (direct == null) {
      return;
    }
    for (Iterator<?> it = direct; it.hasNext(); ) {
      Object member = it.next();
      if (member instanceof PSField field) {
        addField(field, fieldSetName, controlByField, controlPropsByField, out);
      }
    }
  }

  /**
   * Field rows for nested non-complex child sets of the parent set (#7873 residual).
   *
   * <p>Real content types nest shared fields in a {@code shared} simple-child set (e.g.
   * FastForward {@code rffGeneric} nests {@code body}/{@code callout} in a {@code
   * multiPropertySimpleChild} set) instead of carrying them as direct parent fields. The parent
   * pass only lists direct {@code PSField} members and the child loop only covers complex
   * children, so those rows were absent from GET detail entirely: the React editor fell back to
   * plain single-line text inputs showing raw XHTML and the shared/system control gap-fill had no
   * row to fill. Complex children (and unused complex sets) stay on the existing path; rows
   * already listed (direct parent fields) win over same-named nested rows.
   *
   * <p>Rows are emitted in parent display-mapper placeholder order with per-set sequences, so the
   * Developer editor's saved order round-trips through GET instead of snapping back to field-set
   * declaration order on reload. Rows without a parent placeholder keep field-set order and a
   * null sequence (sorted last within their set, like unstamped complex rows).
   */
  private void addNestedSimpleChildFields(
      PSItemDefinition def,
      PSFieldSet parentFs,
      Map<String, String> controlByField,
      Map<String, List<ContentTypeControlProperty>> controlPropsByField,
      List<ContentTypeField> out) {
    List<String> complexNames = complexChildNames(def);
    List<String> listed = listedFieldNames(out);
    List<ContentTypeField> nested = collectNestedSimpleChildRows(def, parentFs, complexNames,
        listed, controlByField, controlPropsByField);
    if (nested.isEmpty()) {
      return;
    }
    emitNestedRowsInMapperOrder(def, nested, out);
  }

  /** Collect nested simple-child set rows, skipping complex sets and already-listed names. */
  private List<ContentTypeField> collectNestedSimpleChildRows(
      PSItemDefinition def,
      PSFieldSet parentFs,
      List<String> complexNames,
      List<String> listed,
      Map<String, String> controlByField,
      Map<String, List<ContentTypeControlProperty>> controlPropsByField) {
    List<ContentTypeField> nested = new ArrayList<>();
    Iterator<?> members = parentFs.getAll();
    if (members == null) {
      return nested;
    }
    while (members.hasNext()) {
      Object member = members.next();
      if (!(member instanceof PSFieldSet set)) {
        continue;
      }
      if (StringUtils.isBlank(set.getName())) {
        continue;
      }
      if (set.getType() == PSFieldSet.TYPE_COMPLEX_CHILD) {
        continue;
      }
      if (containsIgnoreCase(complexNames, set.getName())) {
        continue;
      }
      List<ContentTypeField> candidates = new ArrayList<>();
      addFieldsFromSet(set, set.getName(), controlByField, controlPropsByField, candidates);
      for (ContentTypeField field : candidates) {
        if (field == null || StringUtils.isBlank(field.getName())) {
          continue;
        }
        if (containsIgnoreCase(listed, field.getName())) {
          continue;
        }
        nested.add(field);
        listed.add(field.getName());
      }
    }
    return nested;
  }

  /**
   * Emit nested rows in parent display-mapper placeholder order with per-set sequences.
   * Placeholders live at the parent level (the same mapper the order PUT rewrites), so GET
   * mirrors the saved display order.
   */
  private void emitNestedRowsInMapperOrder(
      PSItemDefinition def, List<ContentTypeField> nested, List<ContentTypeField> out) {
    Map<String, ContentTypeField> pending = new LinkedHashMap<>();
    for (ContentTypeField field : nested) {
      pending.putIfAbsent(field.getName(), field);
    }
    PSDisplayMapper parentMapper = displayMapperOfStatic(def);
    Map<String, Integer> nextBySet = new HashMap<>();
    if (parentMapper != null) {
      for (int i = 0; i < parentMapper.size(); i++) {
        Object entry = parentMapper.get(i);
        if (!(entry instanceof PSDisplayMapping mapping)) {
          continue;
        }
        ContentTypeField row = pending.remove(mapping.getFieldRef());
        if (row == null) {
          continue;
        }
        row.setSequence(nextBySet.getOrDefault(row.getFieldSet(), 0));
        nextBySet.put(row.getFieldSet(), row.getSequence() + 1);
        out.add(row);
      }
    }
    for (ContentTypeField row : pending.values()) {
      out.add(row);
    }
  }

  /** Canonical complex-child set names (case-insensitive matching via {@code containsIgnoreCase}). */
  private static List<String> complexChildNames(PSItemDefinition def) {
    List<String> names = new ArrayList<>();
    List<PSFieldSet> children = def != null ? def.getComplexChildren() : null;
    if (children == null) {
      return names;
    }
    for (PSFieldSet child : children) {
      if (child != null && StringUtils.isNotBlank(child.getName())) {
        names.add(child.getName());
      }
    }
    return names;
  }

  /** Submit names already listed on the detail (dedupe guard for nested rows). */
  private static List<String> listedFieldNames(List<ContentTypeField> fields) {
    List<String> names = new ArrayList<>();
    if (fields == null) {
      return names;
    }
    for (ContentTypeField field : fields) {
      if (field != null && StringUtils.isNotBlank(field.getName())) {
        names.add(field.getName());
      }
    }
    return names;
  }

  private void addField(
      PSField field,
      String fieldSetName,
      Map<String, String> controlByField,
      Map<String, List<ContentTypeControlProperty>> controlPropsByField,
      List<ContentTypeField> out) {
    if (field == null || StringUtils.isBlank(field.getSubmitName())) {
      return;
    }
    ContentTypeField f = new ContentTypeField();
    f.setName(field.getSubmitName());
    f.setDataType(field.getDataType());
    f.setFieldType(mapFieldOrigin(field.getType()));
    f.setSearchable(field.isUserSearchable());
    f.setFieldSet(fieldSetName);
    f.setControl(controlByField.get(field.getSubmitName()));
    // label: fall back to name when display mapping label not resolved
    f.setLabel(
        controlByField.containsKey(field.getSubmitName() + ":label")
            ? controlByField.get(field.getSubmitName() + ":label")
            : field.getSubmitName());
    f.setStorageSize(StringUtils.trimToNull(field.getDataFormat()));
    f.setDefaultValue(
        field.getDefault() != null
            ? field.getDefault().getValueText()
            : null);
    PSField.PSMimeTypeModeEnum mimeMode = field.getMimeTypeMode();
    f.setMimeTypeMode(mimeMode != null ? mapMimeTypeMode(mimeMode) : "default");
    f.setMimeTypeValue(StringUtils.trimToNull(field.getMimeTypeValue()));
    f.setMnemonic(StringUtils.trimToNull(controlByField.get(field.getSubmitName() + ":mnemonic")));
    f.setErrorLabel(
        StringUtils.trimToNull(controlByField.get(field.getSubmitName() + ":errorLabel")));
    f.setShowInSummary(field.isShowInSummary());
    f.setShowInPreview(field.isShowInPreview());
    f.setShowClearBinary(field.getClearBinaryParam() != null);
    // getSearchProperties() clones on every call; read the flags from one snapshot.
    PSSearchProperties searchProps = field.getSearchProperties();
    f.setIncludeInMultiFieldQuery(searchProps.isVisibleToGlobalQuery());
    // #8348: remaining PSSearchProperties FTS flags. visibleToGlobalQuery mirrors
    // includeInMultiFieldQuery (same stored flag, explicit API name).
    f.setVisibleToGlobalQuery(searchProps.isVisibleToGlobalQuery());
    f.setEnableTransformation(searchProps.isEnableTransformation());
    f.setTokenizeSearchContent(searchProps.isTokenizeSearchContent());
    f.setUserCustomizable(searchProps.isUserCustomizable());
    int occurrence = field.getOccurrenceDimension(null);
    f.setRequired(
        occurrence == PSField.OCCURRENCE_DIMENSION_REQUIRED
            || occurrence == PSField.OCCURRENCE_DIMENSION_ONE_OR_MORE);
    f.setOccurrence(mapOccurrence(occurrence));
    f.setReadOnly(field.isReadOnly());
    f.setHasValidation(field.hasValidationRules());
    f.setHasVisibilityRules(
        field.getVisibilityRules() != null && !field.getVisibilityRules().isEmpty());
    f.setHasInputTranslation(hasTranslation(field.getInputTranslation()));
    f.setHasOutputTranslation(hasTranslation(field.getOutputTranslation()));
    f.setValidationExpression(summarizeValidationRules(field.getValidationRules()));
    f.setVisibilityExpression(summarizeVisibilityRules(field.getVisibilityRules()));
    f.setInputTranslationExpression(summarizeTranslation(field.getInputTranslation()));
    f.setOutputTranslationExpression(summarizeTranslation(field.getOutputTranslation()));
    List<ContentTypeControlProperty> props = controlPropsByField.get(field.getSubmitName());
    if (props != null && !props.isEmpty()) {
      f.setControlProperties(List.copyOf(props));
      List<String> names = new ArrayList<>(props.size());
      for (ContentTypeControlProperty p : props) {
        if (p != null && StringUtils.isNotBlank(p.getName())) {
          names.add(p.getName());
        }
      }
      f.setControlPropertyNames(names);
    }
    out.add(f);
  }

  private static String mapFieldOrigin(int type) {
    return switch (type) {
      case PSField.TYPE_SYSTEM -> "system";
      case PSField.TYPE_SHARED -> "shared";
      case PSField.TYPE_LOCAL -> "local";
      default -> "unknown";
    };
  }

  /** Package-visible for unit tests. Maps PSField occurrence dimension to API string. */
  static String mapOccurrence(int dimension) {
    return switch (dimension) {
      case PSField.OCCURRENCE_DIMENSION_OPTIONAL -> "optional";
      case PSField.OCCURRENCE_DIMENSION_REQUIRED -> "required";
      case PSField.OCCURRENCE_DIMENSION_ONE_OR_MORE -> "oneOrMore";
      case PSField.OCCURRENCE_DIMENSION_ZERO_OR_MORE -> "zeroOrMore";
      case PSField.OCCURRENCE_DIMENSION_COUNT -> "count";
      default -> "unknown";
    };
  }

  /** Package-visible for unit tests. True when a field translation has a non-empty call set. */
  static boolean hasTranslation(PSFieldTranslation translation) {
    return translation != null
        && translation.getTranslations() != null
        && !translation.getTranslations().isEmpty();
  }

  /**
   * Package-visible for unit tests. Summarizes validation rules as a human-readable expression
   * string, or {@code null} when empty.
   */
  static String summarizeValidationRules(PSFieldValidationRules rules) {
    if (rules == null) {
      return null;
    }
    List<String> parts = new ArrayList<>();
    for (Iterator<?> it = rules.getRules(); it.hasNext(); ) {
      Object o = it.next();
      if (o instanceof PSRule rule) {
        String s = summarizeRule(rule);
        if (StringUtils.isNotBlank(s)) {
          parts.add(s);
        }
      }
    }
    for (Iterator<?> it = rules.getRuleReferences(); it.hasNext(); ) {
      Object ref = it.next();
      if (ref != null && StringUtils.isNotBlank(ref.toString())) {
        parts.add("ref:" + ref.toString().trim());
      }
    }
    if (parts.isEmpty()) {
      return null;
    }
    return String.join("; ", parts);
  }

  /**
   * Package-visible for unit tests. Summarizes visibility rules, or {@code null} when empty.
   */
  static String summarizeVisibilityRules(PSVisibilityRules rules) {
    if (rules == null || rules.isEmpty()) {
      return null;
    }
    List<String> parts = new ArrayList<>();
    for (Object o : rules) {
      if (o instanceof PSRule rule) {
        String s = summarizeRule(rule);
        if (StringUtils.isNotBlank(s)) {
          parts.add(s);
        }
      }
    }
    if (parts.isEmpty()) {
      return null;
    }
    return String.join("; ", parts);
  }

  /**
   * Package-visible for unit tests. Summarizes translation extension calls, or {@code null} when
   * empty.
   */
  static String summarizeTranslation(PSFieldTranslation translation) {
    if (!hasTranslation(translation)) {
      return null;
    }
    return summarizeExtensionCalls(translation.getTranslations());
  }

  /**
   * Package-visible for unit tests. Summarizes a single design rule (conditionals or extension
   * set).
   */
  static String summarizeRule(PSRule rule) {
    if (rule == null) {
      return null;
    }
    if (rule.isExtensionSetRule()) {
      return summarizeExtensionCalls(rule.getExtensionRules());
    }
    List<String> conds = new ArrayList<>();
    for (Iterator<?> it = rule.getConditionalRules(); it.hasNext(); ) {
      Object o = it.next();
      if (o instanceof PSConditional conditional) {
        String text = conditional.toString();
        if (StringUtils.isNotBlank(text)) {
          conds.add(text.trim());
        }
      }
    }
    if (conds.isEmpty()) {
      return null;
    }
    return String.join(" ", conds);
  }

  /** Package-visible for unit tests. Summarizes extension calls as {@code name(args)}. */
  static String summarizeExtensionCalls(PSExtensionCallSet callSet) {
    if (callSet == null || callSet.isEmpty()) {
      return null;
    }
    List<String> calls = new ArrayList<>();
    for (Object o : callSet) {
      if (o instanceof PSExtensionCall call) {
        String text = call.toString();
        if (StringUtils.isNotBlank(text)) {
          calls.add(text.trim());
        }
      }
    }
    if (calls.isEmpty()) {
      return null;
    }
    return String.join("; ", calls);
  }

  /**
   * Structured gaps for the item-exits envelope. Apply-when write shipped (#4447); envelope
   * {@code designGaps} is empty.
   */
  static List<DesignGap> itemExitDesignGaps() {
    return List.of();
  }

  /** Package-visible for unit tests. Maps item def exits onto the CD-09 envelope. */
  static ContentTypeItemExits toItemExits(PSItemDefinition def) {
    ContentTypeItemExits out = new ContentTypeItemExits();
    out.setDesignGaps(itemExitDesignGaps());
    PSContentEditor editor = def != null ? def.getContentEditor() : null;
    if (editor == null) {
      out.setInputTranslations(List.of());
      out.setOutputTranslations(List.of());
      out.setValidations(List.of());
      out.setPreExits(List.of());
      out.setPostExits(List.of());
      out.setMaxErrorsToStopValidation(10);
      return out;
    }
    out.setInputTranslations(mapConditionalExits(editor.getInputTranslations()));
    out.setOutputTranslations(mapConditionalExits(editor.getOutputTranslations()));
    out.setValidations(mapConditionalExits(editor.getValidationRules()));
    out.setMaxErrorsToStopValidation(editor.getMaxErrorsToStopValidation());
    PSPipe pipe = editor.getPipe();
    out.setPreExits(
        pipe != null ? mapExtensionCalls(pipe.getInputDataExtensions()) : List.of());
    out.setPostExits(
        pipe != null ? mapExtensionCalls(pipe.getResultDataExtensions()) : List.of());
    return out;
  }

  /** Package-visible for unit tests. One DTO per extension call in each conditional exit. */
  static List<ContentTypeItemExit> mapConditionalExits(Iterator<?> exits) {
    List<ContentTypeItemExit> out = new ArrayList<>();
    if (exits == null) {
      return out;
    }
    while (exits.hasNext()) {
      Object o = exits.next();
      if (!(o instanceof PSConditionalExit conditional)) {
        continue;
      }
      String condition = summarizeApplyWhen(conditional.getCondition());
      Integer maxErrors = conditional.getMaxErrorsToStop();
      PSExtensionCallSet calls = conditional.getRules();
      if (calls == null || calls.isEmpty()) {
        continue;
      }
      for (Object callObj : calls) {
        if (callObj instanceof PSExtensionCall call) {
          ContentTypeItemExit dto = toExitDto(call);
          dto.setApplyWhen(toApplyWhenFieldRules(conditional.getCondition()));
          dto.setCondition(condition);
          dto.setMaxErrorsToStop(maxErrors);
          out.add(dto);
        }
      }
    }
    return out;
  }

  /** Package-visible for unit tests. Maps a raw pipe extension-call set. */
  static List<ContentTypeItemExit> mapExtensionCalls(PSExtensionCallSet callSet) {
    List<ContentTypeItemExit> out = new ArrayList<>();
    if (callSet == null || callSet.isEmpty()) {
      return out;
    }
    for (Object o : callSet) {
      if (o instanceof PSExtensionCall call) {
        out.add(toExitDto(call));
      }
    }
    return out;
  }

  static ContentTypeItemExit toExitDto(PSExtensionCall call) {
    ContentTypeItemExit dto = new ContentTypeItemExit();
    if (call.getExtensionRef() != null) {
      dto.setExtension(call.getExtensionRef().getFQN());
      dto.setName(call.getExtensionRef().getExtensionName());
    }
    List<ContentTypeItemExitParam> params = new ArrayList<>();
    PSExtensionParamValue[] values = call.getParamValues();
    if (values != null) {
      for (PSExtensionParamValue value : values) {
        String text = null;
        if (value != null && value.getValue() != null) {
          text = value.getValue().getValueDisplayText();
        }
        params.add(new ContentTypeItemExitParam(null, text != null ? text : ""));
      }
    }
    dto.setParameters(params);
    String summary = call.toString();
    dto.setSummary(StringUtils.isNotBlank(summary) ? summary.trim() : null);
    return dto;
  }

  /** Package-visible for unit tests. Summarizes apply-when rules, or {@code null} when empty. */
  static String summarizeApplyWhen(PSApplyWhen when) {
    if (when == null || when.isEmpty()) {
      return null;
    }
    List<String> parts = new ArrayList<>();
    for (Object o : when) {
      if (o instanceof PSRule rule) {
        String s = summarizeRule(rule);
        if (StringUtils.isNotBlank(s)) {
          parts.add(s);
        }
      }
    }
    if (parts.isEmpty()) {
      return null;
    }
    return String.join("; ", parts);
  }

  private void applyItemExits(PSItemDefinition def, ContentTypeItemExits body) {
    PSContentEditor editor = def.getContentEditor();
    if (editor == null) {
      throw new IllegalStateException(
          "Could not update content type item-level exits; content editor missing");
    }
    List<PSConditionalExit> existingInput =
        copyConditionalExits(editor.getInputTranslations());
    List<PSConditionalExit> existingOutput =
        copyConditionalExits(editor.getOutputTranslations());
    editor.setInputTranslation(
        toInputTranslations(body.getInputTranslations(), existingInput, "inputTranslations"));
    editor.setOutputTranslation(
        toOutputTranslations(
            body.getOutputTranslations(), existingOutput, "outputTranslations"));
    applyItemValidationRules(editor, body);
    applyPipeExits(editor, body);
  }

  static void applyItemValidationRules(PSContentEditor editor, ContentTypeItemExits body) {
    List<PSConditionalExit> existingValidations =
        copyConditionalExits(editor.getValidationRules());
    PSValidationRules validations =
        toValidationRules(body.getValidations(), existingValidations, "validations");
    if (body.getMaxErrorsToStopValidation() != null) {
      int max = body.getMaxErrorsToStopValidation();
      if (max <= 0) {
        throw new IllegalArgumentException("maxErrorsToStopValidation must be greater than 0");
      }
      validations.setMaxErrorsToStop(max);
    }
    editor.setValidationRules(validations);
  }

  static void applyPipeExits(PSContentEditor editor, ContentTypeItemExits body) {
    if (body.getPreExits() == null && body.getPostExits() == null) {
      return;
    }
    PSPipe pipe = editor.getPipe();
    if (pipe == null) {
      boolean hasPre = body.getPreExits() != null && !body.getPreExits().isEmpty();
      boolean hasPost = body.getPostExits() != null && !body.getPostExits().isEmpty();
      if (hasPre || hasPost) {
        throw new IllegalStateException(
            "Could not update pipe pre/post exits; content editor pipe missing");
      }
      return;
    }
    if (body.getPreExits() != null) {
      setPipeInputDataExtensions(pipe, toCallSet(body.getPreExits(), "preExits"));
    }
    if (body.getPostExits() != null) {
      pipe.setResultDataExtensions(toCallSet(body.getPostExits(), "postExits"));
    }
  }

  /**
   * Content-editor pipes throw {@link UnsupportedOperationException} from {@link
   * PSPipe#setInputDataExtensions}; use the CE-specific setter so percPage PUT can omit-or-replace
   * pre-exits without SAVE_FAILED / UOE.
   */
  static void setPipeInputDataExtensions(PSPipe pipe, PSExtensionCallSet calls) {
    if (pipe instanceof PSContentEditorPipe cePipe) {
      cePipe.setContentEditorInputDataExtensions(calls);
    } else {
      pipe.setInputDataExtensions(calls);
    }
  }

  @SuppressWarnings("unchecked")
  private static PSInputTranslations toInputTranslations(
      List<ContentTypeItemExit> items, List<PSConditionalExit> existing, String field) {
    PSInputTranslations col = new PSInputTranslations();
    int i = 0;
    for (ContentTypeItemExit item : items) {
      col.add(reuseOrCreateConditionalExit(item, existing, field + "[" + i + "]"));
      i++;
    }
    return col;
  }

  @SuppressWarnings("unchecked")
  private static PSOutputTranslations toOutputTranslations(
      List<ContentTypeItemExit> items, List<PSConditionalExit> existing, String field) {
    PSOutputTranslations col = new PSOutputTranslations();
    int i = 0;
    for (ContentTypeItemExit item : items) {
      col.add(reuseOrCreateConditionalExit(item, existing, field + "[" + i + "]"));
      i++;
    }
    return col;
  }

  @SuppressWarnings("unchecked")
  private static PSValidationRules toValidationRules(
      List<ContentTypeItemExit> items, List<PSConditionalExit> existing, String field) {
    PSValidationRules col = new PSValidationRules();
    int i = 0;
    for (ContentTypeItemExit item : items) {
      col.add(reuseOrCreateConditionalExit(item, existing, field + "[" + i + "]"));
      i++;
    }
    return col;
  }

  /**
   * Keep the original {@link PSConditionalExit} (apply-when, extra rules, ids, param value types)
   * when GET→PUT reconstructs a matching row. Match is the first extension-ref FQN plus ordered
   * param display texts, regardless of how many rules the original has. New FQN/param rows are
   * created from the DTO. When {@code applyWhen} is present (including empty), it replaces the
   * cloned or created condition; omit preserves the original apply-when.
   */
  static PSConditionalExit reuseOrCreateConditionalExit(
      ContentTypeItemExit item, List<PSConditionalExit> existing, String field) {
    PSConditionalExit created = toConditionalExit(item, field);
    if (existing == null || existing.isEmpty()) {
      return created;
    }
    PSExtensionCall createdCall = firstCall(created);
    if (createdCall == null) {
      return created;
    }
    for (int i = 0; i < existing.size(); i++) {
      PSConditionalExit orig = existing.get(i);
      if (orig == null) {
        continue;
      }
      if (sameExitCall(createdCall, firstCall(orig))) {
        existing.remove(i);
        PSConditionalExit clone = (PSConditionalExit) orig.clone();
        if (item != null && item.getMaxErrorsToStop() != null) {
          int max = item.getMaxErrorsToStop();
          if (max <= 0) {
            throw new IllegalArgumentException(field + ".maxErrorsToStop must be greater than 0");
          }
          clone.setMaxErrorsToStop(max);
        }
        applyItemExitApplyWhen(clone, item, field);
        return clone;
      }
    }
    return created;
  }

  static List<PSConditionalExit> copyConditionalExits(Iterator<?> exits) {
    List<PSConditionalExit> out = new ArrayList<>();
    if (exits == null) {
      return out;
    }
    while (exits.hasNext()) {
      Object o = exits.next();
      if (o instanceof PSConditionalExit conditional) {
        out.add(conditional);
      }
    }
    return out;
  }

  static PSExtensionCall firstCall(PSConditionalExit exit) {
    if (exit == null || exit.getRules() == null || exit.getRules().isEmpty()) {
      return null;
    }
    Object o = exit.getRules().get(0);
    return o instanceof PSExtensionCall call ? call : null;
  }

  /**
   * Structural equality of an extension call: FQN plus ordered param display texts. Used instead of
   * a delimiter-joined string so a NUL (or any other character) inside a param cannot collide with
   * a split between params.
   */
  static boolean sameExitCall(PSExtensionCall left, PSExtensionCall right) {
    if (left == right) {
      return true;
    }
    if (left == null || right == null) {
      return false;
    }
    if (left.getExtensionRef() == null || right.getExtensionRef() == null) {
      return false;
    }
    if (!Objects.equals(left.getExtensionRef().getFQN(), right.getExtensionRef().getFQN())) {
      return false;
    }
    PSExtensionParamValue[] leftValues = left.getParamValues();
    PSExtensionParamValue[] rightValues = right.getParamValues();
    int leftLen = leftValues == null ? 0 : leftValues.length;
    int rightLen = rightValues == null ? 0 : rightValues.length;
    if (leftLen != rightLen) {
      return false;
    }
    for (int i = 0; i < leftLen; i++) {
      if (!Objects.equals(paramDisplayText(leftValues[i]), paramDisplayText(rightValues[i]))) {
        return false;
      }
    }
    return true;
  }

  static String paramDisplayText(PSExtensionParamValue value) {
    if (value == null || value.getValue() == null) {
      return "";
    }
    String text = value.getValue().getValueDisplayText();
    return text != null ? text : "";
  }

  @SuppressWarnings("unchecked")
  static PSConditionalExit toConditionalExit(ContentTypeItemExit item, String field) {
    PSExtensionCallSet set = new PSExtensionCallSet();
    set.add(toExtensionCall(item, field));
    PSConditionalExit exit = new PSConditionalExit(set);
    if (item != null && item.getMaxErrorsToStop() != null) {
      int max = item.getMaxErrorsToStop();
      if (max <= 0) {
        throw new IllegalArgumentException(field + ".maxErrorsToStop must be greater than 0");
      }
      exit.setMaxErrorsToStop(max);
    }
    applyItemExitApplyWhen(exit, item, field);
    return exit;
  }

  /**
   * Write {@code applyWhen} onto a conditional exit. {@code null} list omits (preserve or none);
   * empty list clears.
   */
  static void applyItemExitApplyWhen(
      PSConditionalExit exit, ContentTypeItemExit item, String field) {
    if (exit == null || item == null || item.getApplyWhen() == null) {
      return;
    }
    exit.setCondition(toItemExitApplyWhen(item.getApplyWhen(), field + ".applyWhen"));
  }

  @SuppressWarnings("unchecked")
  static PSApplyWhen toItemExitApplyWhen(List<ContentTypeFieldRule> items, String field) {
    if (items == null || items.isEmpty()) {
      return null;
    }
    PSApplyWhen out = new PSApplyWhen();
    int i = 0;
    for (ContentTypeFieldRule item : items) {
      String path = field + "[" + i + "]";
      String type = ruleType(item, path);
      if (ContentTypeFieldRule.TYPE_REFERENCE.equals(type)) {
        throw new IllegalArgumentException(path + " type=reference is not allowed on applyWhen");
      }
      out.add(toPsRule(item, path));
      i++;
    }
    return out;
  }

  static PSExtensionCall toExtensionCall(ContentTypeItemExit item, String field) {
    if (item == null) {
      throw new IllegalArgumentException(field + " is null");
    }
    String fqn = StringUtils.trimToNull(item.getExtension());
    if (fqn == null) {
      fqn = StringUtils.trimToNull(item.getName());
    }
    if (fqn == null) {
      throw new IllegalArgumentException(field + ".extension is required");
    }
    PSExtensionRef ref;
    try {
      ref = new PSExtensionRef(fqn);
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException(field + " invalid extension FQN: " + fqn, e);
    }
    List<ContentTypeItemExitParam> params =
        item.getParameters() != null ? item.getParameters() : List.of();
    PSExtensionParamValue[] values = new PSExtensionParamValue[params.size()];
    for (int i = 0; i < params.size(); i++) {
      ContentTypeItemExitParam p = params.get(i);
      String text = p != null && p.getValue() != null ? p.getValue() : "";
      values[i] = new PSExtensionParamValue(new PSTextLiteral(text));
    }
    return new PSExtensionCall(ref, values);
  }

  @SuppressWarnings("unchecked")
  static PSExtensionCallSet toCallSet(List<ContentTypeItemExit> items, String field) {
    PSExtensionCallSet set = new PSExtensionCallSet();
    int i = 0;
    for (ContentTypeItemExit item : items) {
      set.add(toExtensionCall(item, field + "[" + i + "]"));
      i++;
    }
    return set;
  }

  /**
   * Package-visible for unit tests. Collects control parameter names (not values) from a control
   * ref.
   */
  static List<String> controlPropertyNames(PSControlRef control) {
    List<String> names = new ArrayList<>();
    for (ContentTypeControlProperty p : controlProperties(control)) {
      names.add(p.getName());
    }
    return names;
  }

  /** Package-visible for unit tests. Collects control parameter name/value pairs. */
  static List<ContentTypeControlProperty> controlProperties(PSControlRef control) {
    if (control == null) {
      return List.of();
    }
    List<ContentTypeControlProperty> out = new ArrayList<>();
    for (Iterator<?> it = control.getParameters(); it.hasNext(); ) {
      Object o = it.next();
      if (o instanceof PSParam param && StringUtils.isNotBlank(param.getName())) {
        String value = param.getValue() != null ? param.getValue().getValueText() : null;
        out.add(new ContentTypeControlProperty(param.getName(), value));
      }
    }
    return out;
  }

  static List<DesignGap> controlPropertyDesignGaps() {
    return List.of();
  }

  static String choiceTypeName(int type) {
    return switch (type) {
      case PSChoices.TYPE_GLOBAL -> "global";
      case PSChoices.TYPE_LOCAL -> "local";
      case PSChoices.TYPE_LOOKUP -> "lookup";
      case PSChoices.TYPE_INTERNAL_LOOKUP -> "internalLookup";
      case PSChoices.TYPE_TABLE_INFO -> "tableinfo";
      default -> "unknown";
    };
  }

  static String sortOrderName(int sortOrder) {
    return switch (sortOrder) {
      case PSChoices.SORT_ORDER_ASCENDING -> "ascending";
      case PSChoices.SORT_ORDER_DESCENDING -> "descending";
      case PSChoices.SORT_ORDER_USER -> "user";
      default -> "ascending";
    };
  }

  static int parseSortOrder(String sortOrder) {
    if (StringUtils.isBlank(sortOrder) || "ascending".equalsIgnoreCase(sortOrder)) {
      return PSChoices.SORT_ORDER_ASCENDING;
    }
    if ("descending".equalsIgnoreCase(sortOrder)) {
      return PSChoices.SORT_ORDER_DESCENDING;
    }
    if ("user".equalsIgnoreCase(sortOrder)) {
      return PSChoices.SORT_ORDER_USER;
    }
    throw new IllegalArgumentException("choices.sortOrder must be ascending, descending, or user");
  }

  static ContentTypeChoiceCatalog toChoiceCatalog(PSChoices choices) {
    if (choices == null) {
      return null;
    }
    ContentTypeChoiceCatalog cat = new ContentTypeChoiceCatalog();
    cat.setType(choiceTypeName(choices.getType()));
    cat.setSortOrder(sortOrderName(choices.getSortOrder()));
    populateChoiceCatalogByType(cat, choices);
    cat.setNullEntry(toNullEntry(choices.getNullEntry()));
    cat.setDefaultSelected(toDefaultSelected(choices));
    cat.setFilter(toChoiceFilter(choices.getChoiceFilter()));
    return cat;
  }

  static void populateChoiceCatalogByType(ContentTypeChoiceCatalog cat, PSChoices choices) {
    if (choices.getType() == PSChoices.TYPE_GLOBAL) {
      populateGlobalChoiceCatalog(cat, choices);
    } else if (choices.getType() == PSChoices.TYPE_LOCAL) {
      populateLocalChoiceCatalog(cat, choices);
    } else if (choices.getType() == PSChoices.TYPE_LOOKUP
        || choices.getType() == PSChoices.TYPE_INTERNAL_LOOKUP) {
      populateLookupChoiceCatalog(cat, choices);
    } else if (choices.getType() == PSChoices.TYPE_TABLE_INFO) {
      populateTableInfoChoiceCatalog(cat, choices);
    }
  }

  static void populateGlobalChoiceCatalog(ContentTypeChoiceCatalog cat, PSChoices choices) {
    if (choices.getGlobal() >= 0) {
      cat.setGlobalId(choices.getGlobal());
    }
  }

  static void populateLocalChoiceCatalog(ContentTypeChoiceCatalog cat, PSChoices choices) {
    List<ContentTypeChoiceEntry> entries = new ArrayList<>();
    for (Iterator<?> it = choices.getLocal(); it.hasNext(); ) {
      Object o = it.next();
      if (o instanceof PSEntry e) {
        String label = e.getLabel() != null ? e.getLabel().getText() : null;
        entries.add(new ContentTypeChoiceEntry(e.getValue(), label));
      }
    }
    cat.setEntries(entries);
  }

  static void populateLookupChoiceCatalog(ContentTypeChoiceCatalog cat, PSChoices choices) {
    if (choices.getLookup() != null) {
      cat.setLookupHref(choices.getLookup().getHref());
      cat.setLookupName(choices.getLookup().getName());
      cat.setLookupParams(toLookupParams(choices.getLookup()));
    }
  }

  static void populateTableInfoChoiceCatalog(ContentTypeChoiceCatalog cat, PSChoices choices) {
    PSChoiceTableInfo ti = choices.getTableInfo();
    if (ti != null) {
      ContentTypeChoiceTable table = new ContentTypeChoiceTable();
      table.setDataSource(ti.getDataSource());
      table.setTableName(ti.getTableName());
      table.setLabelColumn(ti.getLableColumn());
      table.setValueColumn(ti.getValueColumn());
      cat.setTable(table);
    }
  }

  static PSChoices fromChoiceCatalog(ContentTypeChoiceCatalog catalog) {
    if (catalog == null) {
      return null;
    }
    String type = catalog.getType() == null ? "" : catalog.getType().trim();
    if (type.isEmpty() || "none".equalsIgnoreCase(type)) {
      return null;
    }
    PSChoices choices = newChoicesForCatalogType(catalog, type);
    applyChoiceCatalogOptions(choices, catalog);
    return choices;
  }

  static PSChoices newChoicesForCatalogType(ContentTypeChoiceCatalog catalog, String type) {
    if ("global".equalsIgnoreCase(type)) {
      return newGlobalChoices(catalog);
    }
    if ("local".equalsIgnoreCase(type)) {
      return newLocalChoices(catalog);
    }
    if ("lookup".equalsIgnoreCase(type) || "internalLookup".equalsIgnoreCase(type)) {
      return newLookupChoices(catalog, type);
    }
    if ("tableinfo".equalsIgnoreCase(type)) {
      return newTableInfoChoices(catalog);
    }
    throw new IllegalArgumentException(
        "choices.type must be global, local, lookup, internalLookup, tableinfo, or none");
  }

  static PSChoices newGlobalChoices(ContentTypeChoiceCatalog catalog) {
    if (catalog.getGlobalId() == null || catalog.getGlobalId() < 0) {
      throw new IllegalArgumentException("choices.globalId is required for type global");
    }
    return new PSChoices(catalog.getGlobalId());
  }

  static PSChoices newLocalChoices(ContentTypeChoiceCatalog catalog) {
    List<ContentTypeChoiceEntry> entries = catalog.getEntries();
    if (entries == null || entries.isEmpty()) {
      throw new IllegalArgumentException("choices.entries is required for type local");
    }
    PSCollection<PSEntry> local = new PSCollection<>(PSEntry.class);
    for (int i = 0; i < entries.size(); i++) {
      local.add(newLocalEntry(entries.get(i), i));
    }
    return new PSChoices(local);
  }

  static PSEntry newLocalEntry(ContentTypeChoiceEntry e, int index) {
    if (e == null || e.getValue() == null) {
      throw new IllegalArgumentException("choices.entries[" + index + "] value is required");
    }
    String label = e.getLabel() != null ? e.getLabel() : e.getValue();
    return new PSEntry(e.getValue(), new PSDisplayText(label));
  }

  static PSChoices newLookupChoices(ContentTypeChoiceCatalog catalog, String type) {
    if (StringUtils.isBlank(catalog.getLookupHref())) {
      throw new IllegalArgumentException("choices.lookupHref is required for type " + type);
    }
    int lookupType =
        "internalLookup".equalsIgnoreCase(type)
            ? PSChoices.TYPE_INTERNAL_LOOKUP
            : PSChoices.TYPE_LOOKUP;
    String lookupName =
        StringUtils.isBlank(catalog.getLookupName()) ? null : catalog.getLookupName().trim();
    return new PSChoices(
        new PSUrlRequest(
            lookupName,
            catalog.getLookupHref(),
            toParamCollection(catalog.getLookupParams(), "choices.lookupParams")),
        lookupType);
  }

  static PSChoices newTableInfoChoices(ContentTypeChoiceCatalog catalog) {
    ContentTypeChoiceTable table = catalog.getTable();
    if (table == null
        || StringUtils.isBlank(table.getTableName())
        || StringUtils.isBlank(table.getLabelColumn())
        || StringUtils.isBlank(table.getValueColumn())) {
      throw new IllegalArgumentException(
          "choices.table tableName, labelColumn, and valueColumn are required for type tableinfo");
    }
    String ds = table.getDataSource() != null ? table.getDataSource() : "";
    return new PSChoices(
        new PSChoiceTableInfo(ds, table.getTableName(), table.getLabelColumn(), table.getValueColumn()));
  }

  static void applyChoiceCatalogOptions(PSChoices choices, ContentTypeChoiceCatalog catalog) {
    if (StringUtils.isNotBlank(catalog.getSortOrder())) {
      choices.setSortOrder(parseSortOrder(catalog.getSortOrder()));
    }
    choices.setNullEntry(fromNullEntry(catalog.getNullEntry()));
    choices.setDefaultSelected(fromDefaultSelected(catalog.getDefaultSelected()));
    choices.setChoiceFilter(fromChoiceFilter(catalog.getFilter()));
  }

  static ContentTypeChoiceNullEntry toNullEntry(PSNullEntry entry) {
    if (entry == null) {
      return null;
    }
    ContentTypeChoiceNullEntry out = new ContentTypeChoiceNullEntry();
    out.setValue(entry.getValue());
    if (entry.getLabel() != null) {
      out.setLabel(entry.getLabel().getText());
    }
    out.setIncludeWhen(
        entry.getIncludeWhen() == PSNullEntry.INCLUDE_WHEN_ALWAYS ? "always" : "onlyIfNull");
    out.setSortOrder(
        switch (entry.getSortOrder()) {
          case PSNullEntry.SORT_ORDER_LAST -> "last";
          case PSNullEntry.SORT_ORDER_SORTED -> "sorted";
          default -> "first";
        });
    return out;
  }

  static PSNullEntry fromNullEntry(ContentTypeChoiceNullEntry body) {
    if (body == null) {
      return null;
    }
    String value = body.getValue() != null ? body.getValue() : "";
    String label = StringUtils.isNotBlank(body.getLabel()) ? body.getLabel() : value;
    PSNullEntry entry = new PSNullEntry(value, new PSDisplayText(label));
    if (StringUtils.isNotBlank(body.getIncludeWhen())) {
      entry.setIncludeWhen(parseNullEntryIncludeWhen(body.getIncludeWhen()));
    }
    if (StringUtils.isNotBlank(body.getSortOrder())) {
      entry.setSortOrder(parseNullEntrySortOrder(body.getSortOrder()));
    }
    return entry;
  }

  static int parseNullEntryIncludeWhen(String includeWhen) {
    if ("always".equalsIgnoreCase(includeWhen)) {
      return PSNullEntry.INCLUDE_WHEN_ALWAYS;
    }
    if ("onlyIfNull".equalsIgnoreCase(includeWhen)) {
      return PSNullEntry.INCLUDE_WHEN_ONLY_IF_NULL;
    }
    throw new IllegalArgumentException("choices.nullEntry.includeWhen must be always or onlyIfNull");
  }

  static int parseNullEntrySortOrder(String sortOrder) {
    if ("first".equalsIgnoreCase(sortOrder)) {
      return PSNullEntry.SORT_ORDER_FIRST;
    }
    if ("last".equalsIgnoreCase(sortOrder)) {
      return PSNullEntry.SORT_ORDER_LAST;
    }
    if ("sorted".equalsIgnoreCase(sortOrder)) {
      return PSNullEntry.SORT_ORDER_SORTED;
    }
    throw new IllegalArgumentException("choices.nullEntry.sortOrder must be first, last, or sorted");
  }

  static List<ContentTypeChoiceDefaultSelected> toDefaultSelected(PSChoices choices) {
    if (choices == null) {
      return null;
    }
    List<ContentTypeChoiceDefaultSelected> out = new ArrayList<>();
    for (Iterator<?> it = choices.getDefaultSelected(); it.hasNext(); ) {
      Object o = it.next();
      if (o instanceof PSDefaultSelected selected) {
        ContentTypeChoiceDefaultSelected item = new ContentTypeChoiceDefaultSelected();
        switch (selected.getType()) {
          case PSDefaultSelected.TYPE_SEQUENCE -> {
            item.setType("sequence");
            item.setSequence(selected.getSequence());
          }
          case PSDefaultSelected.TYPE_TEXT -> {
            item.setType("text");
            item.setText(selected.getText());
          }
          default -> item.setType("nullEntry");
        }
        out.add(item);
      }
    }
    return out.isEmpty() ? null : out;
  }

  static PSCollection<PSDefaultSelected> fromDefaultSelected(
      List<ContentTypeChoiceDefaultSelected> items) {
    if (items == null || items.isEmpty()) {
      return null;
    }
    PSCollection<PSDefaultSelected> col = new PSCollection<>(PSDefaultSelected.class);
    for (int i = 0; i < items.size(); i++) {
      col.add(fromDefaultSelectedItem(items.get(i), i));
    }
    return col;
  }

  static PSDefaultSelected fromDefaultSelectedItem(
      ContentTypeChoiceDefaultSelected item, int index) {
    if (item == null) {
      throw new IllegalArgumentException("choices.defaultSelected[" + index + "] is required");
    }
    String type = item.getType() == null ? "" : item.getType().trim();
    if (type.isEmpty() || "nullEntry".equalsIgnoreCase(type)) {
      return new PSDefaultSelected();
    }
    if ("sequence".equalsIgnoreCase(type)) {
      if (item.getSequence() == null || item.getSequence() < 0) {
        throw new IllegalArgumentException(
            "choices.defaultSelected[" + index + "].sequence is required for type sequence");
      }
      return new PSDefaultSelected(item.getSequence());
    }
    if ("text".equalsIgnoreCase(type)) {
      if (StringUtils.isBlank(item.getText())) {
        throw new IllegalArgumentException(
            "choices.defaultSelected[" + index + "].text is required for type text");
      }
      return new PSDefaultSelected(item.getText().trim());
    }
    throw new IllegalArgumentException(
        "choices.defaultSelected[" + index + "].type must be nullEntry, sequence, or text");
  }

  static ContentTypeChoiceFilter toChoiceFilter(PSChoiceFilter filter) {
    if (filter == null) {
      return null;
    }
    ContentTypeChoiceFilter out = new ContentTypeChoiceFilter();
    List<ContentTypeChoiceFilterField> deps = new ArrayList<>();
    if (filter.getDependentFields() != null) {
      for (Iterator<?> it = filter.getDependentFields().iterator(); it.hasNext(); ) {
        Object o = it.next();
        if (o instanceof PSChoiceFilter.DependentField field) {
          deps.add(new ContentTypeChoiceFilterField(field.getFieldRef(), field.getDependencyType()));
        }
      }
    }
    out.setDependentFields(deps);
    if (filter.getLookup() != null) {
      out.setLookupHref(filter.getLookup().getHref());
      out.setLookupName(filter.getLookup().getName());
      out.setLookupParams(toLookupParams(filter.getLookup()));
    }
    return out;
  }

  static PSChoiceFilter fromChoiceFilter(ContentTypeChoiceFilter filter) {
    if (filter == null) {
      return null;
    }
    List<ContentTypeChoiceFilterField> deps = filter.getDependentFields();
    if (deps == null || deps.isEmpty()) {
      throw new IllegalArgumentException("choices.filter.dependentFields is required");
    }
    if (StringUtils.isBlank(filter.getLookupHref())) {
      throw new IllegalArgumentException("choices.filter.lookupHref is required");
    }
    PSCollection<PSChoiceFilter.DependentField> fields =
        new PSCollection<>(PSChoiceFilter.DependentField.class);
    for (int i = 0; i < deps.size(); i++) {
      ContentTypeChoiceFilterField dep = deps.get(i);
      if (dep == null || StringUtils.isBlank(dep.getFieldRef())) {
        throw new IllegalArgumentException(
            "choices.filter.dependentFields[" + i + "].fieldRef is required");
      }
      if (StringUtils.isBlank(dep.getDependencyType())) {
        throw new IllegalArgumentException(
            "choices.filter.dependentFields[" + i + "].dependencyType is required");
      }
      String depType = dep.getDependencyType().trim();
      if (!PSChoiceFilter.DependentField.TYPE_OPTIONAL.equalsIgnoreCase(depType)
          && !PSChoiceFilter.DependentField.TYPE_REQUIRED.equalsIgnoreCase(depType)) {
        throw new IllegalArgumentException(
            "choices.filter.dependentFields["
                + i
                + "].dependencyType must be optional or required");
      }
      String canonical =
          PSChoiceFilter.DependentField.TYPE_REQUIRED.equalsIgnoreCase(depType)
              ? PSChoiceFilter.DependentField.TYPE_REQUIRED
              : PSChoiceFilter.DependentField.TYPE_OPTIONAL;
      fields.add(new PSChoiceFilter.DependentField(dep.getFieldRef().trim(), canonical));
    }
    String lookupName =
        StringUtils.isBlank(filter.getLookupName()) ? null : filter.getLookupName().trim();
    return new PSChoiceFilter(
        fields,
        new PSUrlRequest(
            lookupName,
            filter.getLookupHref().trim(),
            toParamCollection(filter.getLookupParams(), "choices.filter.lookupParams")));
  }

  /**
   * Package-visible for unit tests. Reads the {@code PSParam} query parameters of a lookup URL
   * request as DTO name/value pairs (#8348). Returns {@code null} when the request carries no
   * parameters so GET omits {@code lookupParams} entirely.
   */
  static List<ContentTypeChoiceLookupParam> toLookupParams(PSUrlRequest request) {
    if (request == null) {
      return null;
    }
    List<ContentTypeChoiceLookupParam> out = new ArrayList<>();
    for (Iterator<?> it = request.getQueryParameters(); it.hasNext(); ) {
      Object o = it.next();
      if (o instanceof PSParam param && StringUtils.isNotBlank(param.getName())) {
        String value = param.getValue() != null ? param.getValue().getValueText() : null;
        out.add(new ContentTypeChoiceLookupParam(param.getName(), value));
      }
    }
    return out.isEmpty() ? null : out;
  }

  /**
   * Package-visible for unit tests. Converts lookup-param DTOs to a {@code PSParam} collection;
   * a blank name is a 400 with the wire path in the message.
   */
  static PSCollection<PSParam> toParamCollection(
      List<ContentTypeChoiceLookupParam> params, String wirePath) {
    PSCollection<PSParam> out = new PSCollection<>(PSParam.class);
    if (params == null) {
      return out;
    }
    for (int i = 0; i < params.size(); i++) {
      ContentTypeChoiceLookupParam p = params.get(i);
      if (p == null || StringUtils.isBlank(p.getName())) {
        throw new IllegalArgumentException(wirePath + "[" + i + "] name is required");
      }
      String value = p.getValue() != null ? p.getValue() : "";
      out.add(new PSParam(p.getName().trim(), new PSTextLiteral(value)));
    }
    return out;
  }

  static PSCollection<PSParam> toParamCollection(List<ContentTypeControlProperty> properties) {
    PSCollection<PSParam> params = new PSCollection<>(PSParam.class);
    if (properties == null) {
      return params;
    }
    for (int i = 0; i < properties.size(); i++) {
      ContentTypeControlProperty p = properties.get(i);
      if (p == null || StringUtils.isBlank(p.getName())) {
        throw new IllegalArgumentException("properties[" + i + "] name is required");
      }
      String value = p.getValue() != null ? p.getValue() : "";
      params.add(new PSParam(p.getName().trim(), new PSTextLiteral(value)));
    }
    return params;
  }

  static PSDisplayMapping findDisplayMapping(PSDisplayMapper dmapper, String fieldName) {
    if (dmapper == null || StringUtils.isBlank(fieldName)) {
      return null;
    }
    for (Iterator<?> it = dmapper.iterator(); it.hasNext(); ) {
      Object o = it.next();
      if (!(o instanceof PSDisplayMapping entry)) {
        continue;
      }
      if (fieldName.equals(entry.getFieldRef())) {
        return entry;
      }
      if (entry.getDisplayMapper() != null) {
        PSDisplayMapping nested = findDisplayMapping(entry.getDisplayMapper(), fieldName);
        if (nested != null) {
          return nested;
        }
      }
    }
    return null;
  }

  private PSDisplayMapper displayMapperOf(PSItemDefinition def) {
    try {
      if (def == null || def.getContentEditor() == null) {
        return null;
      }
      Object pipeObj = def.getContentEditor().getPipe();
      if (!(pipeObj instanceof PSContentEditorPipe pipe)) {
        return null;
      }
      if (pipe.getMapper() == null || pipe.getMapper().getUIDefinition() == null) {
        return null;
      }
      return pipe.getMapper().getUIDefinition().getDisplayMapper();
    } catch (Exception e) {
      log.warn(
          "Could not resolve display mapper for {}: {}",
          def != null ? def.getName() : "?",
          e.getMessage(),
          e);
      return null;
    }
  }

  private ContentTypeFieldControlProperties loadFieldControlProperties(
      PSItemDefinition def, String fieldName) {
    PSDisplayMapping mapping = requireFieldMapping(def, fieldName);
    return toFieldControlProperties(fieldName, mapping);
  }

  private PSDisplayMapping requireFieldMapping(PSItemDefinition def, String fieldName) {
    PSDisplayMapping mapping = findDisplayMapping(displayMapperOf(def), fieldName);
    if (mapping == null) {
      throw new WebApplicationException("Field not found: " + fieldName, 404);
    }
    return mapping;
  }

  /**
   * Locate a field by submit name on the parent field set and complex children.
   *
   * @param notFoundIsBadRequest {@code true} throws {@link IllegalArgumentException};
   *     {@code false} throws HTTP 404 (GET and field-rule PUT)
   */
  private PSField requireField(
      PSItemDefinition def, String fieldName, boolean notFoundIsBadRequest) {
    PSField field = findField(def, fieldName);
    if (field == null) {
      String msg = "Unknown field: " + fieldName;
      if (notFoundIsBadRequest) {
        throw new IllegalArgumentException(msg);
      }
      throw new WebApplicationException(msg, 404);
    }
    return field;
  }

  static PSField findField(PSItemDefinition def, String fieldName) {
    if (def == null || StringUtils.isBlank(fieldName)) {
      return null;
    }
    PSFieldSet parentFs = def.getFieldSet();
    if (parentFs != null) {
      PSField field = parentFs.findFieldByName(fieldName, false);
      if (field != null) {
        return field;
      }
    }
    List<PSFieldSet> children = def.getComplexChildren();
    if (children != null) {
      for (PSFieldSet child : children) {
        if (child == null) {
          continue;
        }
        PSField field = child.findFieldByName(fieldName, false);
        if (field != null) {
          return field;
        }
      }
    }
    return null;
  }

  /**
   * Materialize a runtime-merged field (system/shared, e.g. {@code sys_title}) into a locked
   * stored definition so field-rule PUT writes to the same field GET reads (#6460).
   *
   * <p>The running definition ({@link #resolveItemDef}) merges SystemDef/shared-group fields
   * that the stored definition does not carry, so detail GET and rule-expression GET expose
   * them while the locked definition used by PUT does not. The materialized entry is a copy
   * of the running field (same type and rules baseline); saving the locked definition then
   * persists a per-type override, matching Workbench semantics.
   *
   * @param lockedDef the locked stored definition being saved, never {@code null}
   * @param idOrName content-type name used to resolve the running definition
   * @param fieldName field to materialize
   * @return the existing or materialized field, or {@code null} when the running definition
   *     does not know the field either (caller maps to 404)
   */
  private PSField materializeRuntimeField(
      PSItemDefinition lockedDef, String idOrName, String fieldName) {
    if (lockedDef == null
        || itemDefManager == null
        || StringUtils.isBlank(idOrName)
        || StringUtils.isBlank(fieldName)) {
      return null;
    }
    PSItemDefinition cached;
    try {
      cached = resolveItemDef(idOrName);
    } catch (PSInvalidContentTypeException e) {
      log.debug("Content type not found for field materialization: {}", idOrName);
      return null;
    }
    if (cached == null || findField(cached, fieldName) == null) {
      return null;
    }
    PSFieldSet lockedParent = lockedDef.getFieldSet();
    if (lockedParent == null) {
      return null;
    }
    PSFieldSet targetSet = findMaterializationSlot(cached, lockedDef, lockedParent, fieldName);
    if (targetSet == null) {
      return null;
    }
    PSField existing = directMember(targetSet, fieldName);
    if (existing != null) {
      // A stored entry exists but findFieldByName(false) skips it (system-mod-only flags);
      // use it as-is instead of duplicating the slot.
      return existing;
    }
    PSField source = findField(cached, fieldName);
    PSField copy = new PSField(source.getType(), fieldName, null);
    copy.copyFrom(source);
    targetSet.add(copy);
    return copy;
  }

  /** True when {@code set} directly contains a field with the given submit name. */
  private static boolean isDirectMember(PSFieldSet set, String fieldName) {
    return directMember(set, fieldName) != null;
  }

  /**
   * Pick the locked-definition slot mirroring the running definition's layout: a direct
   * parent member stays on the parent; a direct member of a complex child goes to the
   * same-named locked child. Deeper nesting has no exact slot — returns {@code null}
   * (caller leaves it unknown, 404).
   */
  private static PSFieldSet findMaterializationSlot(
      PSItemDefinition cached, PSItemDefinition lockedDef, PSFieldSet lockedParent,
      String fieldName) {
    if (cached == null || lockedDef == null || lockedParent == null) {
      return null;
    }
    if (isDirectMember(cached.getFieldSet(), fieldName)) {
      return lockedParent;
    }
    if (cached.getComplexChildren() == null) {
      return null;
    }
    for (PSFieldSet cachedChild : cached.getComplexChildren()) {
      if (cachedChild == null
          || StringUtils.isBlank(cachedChild.getName())
          || !isDirectMember(cachedChild, fieldName)) {
        continue;
      }
      return findComplexChild(lockedDef, cachedChild.getName());
    }
    return null;
  }

  /** Direct (non-recursive) member lookup, case-insensitive like findFieldByName. */
  private static PSField directMember(PSFieldSet set, String fieldName) {
    if (set == null || StringUtils.isBlank(fieldName)) {
      return null;
    }
    for (Iterator<?> it = set.getEveryField(); it.hasNext(); ) {
      Object member = it.next();
      if (member instanceof PSField candidate
          && fieldName.equalsIgnoreCase(candidate.getSubmitName())) {
        return candidate;
      }
    }
    return null;
  }

  /** Find a locked complex child by name, or {@code null} when the stored def lacks it. */
  private static PSFieldSet findComplexChild(PSItemDefinition def, String childName) {
    if (def == null
        || StringUtils.isBlank(childName)
        || def.getComplexChildren() == null) {
      return null;
    }
    for (PSFieldSet child : def.getComplexChildren()) {
      if (child != null && childName.equalsIgnoreCase(child.getName())) {
        return child;
      }
    }
    return null;
  }

  /**
   * Persistable TYPE_LOCAL field with backend column locator, default text mapping, and display
   * mapping ({@code sys_EditBox}). Optional {@code fieldSet} targets or creates a named complex
   * child. Package-visible for unit tests.
   */
  /** Default local field seeded so a new content type's editor can start (#4905). */
  static final String NEW_CONTENT_TYPE_TITLE_FIELD = "title";

  /**
   * The stock {@code sys_Default.xml} editor has an empty {@code main_editor}. Saving it fails
   * validation ({@code No mappings were supplied}). Point the dummy table at a per-type table and
   * add one text field before the first save. No-op when the definition already has a local field
   * or is a test double without an editor.
   */
  static void ensureNewContentTypeHasLocalField(PSItemDefinition def) {
    if (def == null || def.getContentEditor() == null || def.getFieldSet() == null) {
      return;
    }
    PSField[] existing = def.getFieldSet().getAllFields();
    if (existing != null) {
      for (PSField field : existing) {
        if (field != null && field.getType() == PSField.TYPE_LOCAL) {
          return;
        }
      }
    }
    String tableName = columnNameForField(StringUtils.defaultIfBlank(def.getName(), "CONTENTTYPE"));
    retargetDummyContentTable(def, tableName);
    ContentTypeField body = new ContentTypeField();
    body.setName(NEW_CONTENT_TYPE_TITLE_FIELD);
    body.setLabel("Title");
    addPersistableLocalField(def, body);
  }

  static void retargetDummyContentTable(PSItemDefinition def, String tableName) {
    if (def == null
        || def.getContentEditor() == null
        || !(def.getContentEditor().getPipe() instanceof PSContentEditorPipe pipe)
        || pipe.getLocator() == null) {
      return;
    }
    java.util.Iterator<?> sets = pipe.getLocator().getTableSets();
    while (sets.hasNext()) {
      Object next = sets.next();
      if (!(next instanceof PSTableSet set)) {
        continue;
      }
      java.util.Iterator<?> refs = set.getTableRefs();
      while (refs.hasNext()) {
        Object refObj = refs.next();
        if (!(refObj instanceof PSTableRef ref)) {
          continue;
        }
        if ("psx_dummy".equalsIgnoreCase(ref.getName())) {
          ref.setName(tableName);
          ref.setAlias(tableName);
        }
      }
    }
  }

  static PSField addPersistableLocalField(PSItemDefinition def, ContentTypeField body) {
    if (def == null) {
      throw new IllegalArgumentException("content type is required");
    }
    if (body == null) {
      throw new IllegalArgumentException("body is required");
    }
    String fieldName = validateFieldName(body.getName());
    PSFieldSet parent = def.getFieldSet();
    if (parent == null) {
      throw new IllegalArgumentException("Content type has no field set");
    }
    PSDisplayMapper parentMapper = displayMapperOfStatic(def);
    PSFieldSet target = ensureChildFieldSet(def, parent, parentMapper, body.getFieldSet());
    PSBackEndTable table = tableForTargetFieldSet(def, parent, target);
    PSField field = newPersistableLocalField(table, fieldName, body);
    target.add(field);
    applyOccurrenceOrRequired(field, body);
    appendDefaultDisplayMapping(mapperForFieldSet(def, parentMapper, target), fieldName, body);
    return field;
  }

  /**
   * Create the backend column for a persistable local field. Must run before {@code
   * saveContentTypes} re-inits the content editor application.
   */
  void ensureLocalFieldBackendColumn(PSItemDefinition def, PSField field) {
    if (field == null) {
      throw new IllegalArgumentException("field is required");
    }
    String tableName = physicalTableName(tableForLocalField(def, field));
    String column = columnNameOf(field);
    String dataType = StringUtils.defaultIfBlank(field.getDataType(), PSField.DT_TEXT);
    String dataFormat = field.getDataFormat();
    if (isComplexChildField(def, field)) {
      // Child table (CONTENTID/REVISIONID parent link + SYSID/SORTRANK keys) must exist
      // before saveContentTypes re-inits the content editor application (#6509).
      localFieldColumnSchema.ensureChildTable(tableName, column, dataType, dataFormat);
      return;
    }
    localFieldColumnSchema.ensureColumn(tableName, column, dataType, dataFormat);
  }

  /**
   * {@code true} when the field lives in a complex-child set. Package-visible for unit tests.
   */
  static boolean isComplexChildField(PSItemDefinition def, PSField field) {
    if (def == null || field == null || StringUtils.isBlank(field.getSubmitName())) {
      return false;
    }
    PSFieldSet containing = findContainingFieldSet(def, field.getSubmitName());
    return containing != null && containing.getType() == PSFieldSet.TYPE_COMPLEX_CHILD;
  }

  static PSBackEndTable tableForLocalField(PSItemDefinition def, PSField field) {
    if (field != null
        && field.getLocator() instanceof PSBackEndColumn col
        && col.getTable() != null
        && StringUtils.isNotBlank(col.getTable().getAlias())) {
      return col.getTable();
    }
    return tableForLocalFields(def);
  }

  static String physicalTableName(PSBackEndTable table) {
    if (table == null) {
      throw new IllegalArgumentException("content type has no backend table");
    }
    if (StringUtils.isNotBlank(table.getTable())) {
      return table.getTable();
    }
    if (StringUtils.isNotBlank(table.getAlias())) {
      return table.getAlias();
    }
    throw new IllegalArgumentException("content type has no backend table");
  }

  static String columnNameOf(PSField field) {
    if (field != null
        && field.getLocator() instanceof PSBackEndColumn col
        && StringUtils.isNotBlank(col.getColumn())) {
      return col.getColumn();
    }
    if (field == null || StringUtils.isBlank(field.getSubmitName())) {
      throw new IllegalArgumentException("field is required");
    }
    return columnNameForField(field.getSubmitName());
  }

  static PSField newPersistableLocalField(
      PSBackEndTable table, String fieldName, ContentTypeField body) {
    if (table == null || StringUtils.isBlank(table.getAlias())) {
      throw new IllegalArgumentException("content type has no backend table");
    }
    PSField field =
        new PSField(
            PSField.TYPE_LOCAL, fieldName, new PSBackEndColumn(table, columnNameForField(fieldName)));
    String dataType =
        body == null || StringUtils.isBlank(body.getDataType())
            ? PSField.DT_TEXT
            : body.getDataType().trim();
    try {
      field.setDataType(dataType);
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException(
          "Invalid dataType for field " + fieldName + ": " + dataType, e);
    }
    if (PSField.DT_TEXT.equals(field.getDataType())) {
      field.setMimeType("text/plain");
      field.setDataFormat("50");
    }
    boolean searchable =
        body == null || body.getSearchable() == null || Boolean.TRUE.equals(body.getSearchable());
    PSSearchProperties searchProps = new PSSearchProperties(searchable);
    if (body != null) {
      // #8348: same FTS flags as PUT detail, applied before the visible flag (enabling
      // transformation also marks the field visible to the global query).
      if (body.getEnableTransformation() != null) {
        searchProps.setEnableTransformation(body.getEnableTransformation());
      }
      if (body.getTokenizeSearchContent() != null) {
        searchProps.setTokenizeSearchContent(body.getTokenizeSearchContent());
      }
      if (body.getUserCustomizable() != null) {
        searchProps.setUserCustomizable(body.getUserCustomizable());
      }
      Boolean visible =
          body.getVisibleToGlobalQuery() != null
              ? body.getVisibleToGlobalQuery()
              : body.getIncludeInMultiFieldQuery();
      if (visible != null) {
        searchProps.setVisibleToGlobalQuery(visible);
      }
    }
    field.setSearchProperties(searchProps);
    try {
      field.setOccurrenceDimension(PSField.OCCURRENCE_DIMENSION_OPTIONAL, null);
    } catch (PSSystemValidationException e) {
      throw new IllegalArgumentException("Invalid occurrence for field " + fieldName, e);
    }
    return field;
  }

  static boolean removeLocalFieldAndMapping(PSItemDefinition def, String fieldName) {
    if (def == null || StringUtils.isBlank(fieldName)) {
      return false;
    }
    PSField field = findField(def, fieldName);
    if (field == null) {
      return false;
    }
    if (field.getType() != PSField.TYPE_LOCAL) {
      throw new IllegalArgumentException("Only local fields can be deleted");
    }
    String actual = field.getSubmitName();
    PSFieldSet containing = fieldSetContaining(def.getFieldSet(), actual);
    if (containing == null) {
      List<PSFieldSet> children = def.getComplexChildren();
      if (children != null) {
        for (PSFieldSet child : children) {
          containing = fieldSetContaining(child, actual);
          if (containing != null) {
            break;
          }
        }
      }
    }
    if (containing == null) {
      return false;
    }
    containing.remove(actual);
    removeDisplayMapping(displayMapperOfStatic(def), actual);
    return true;
  }

  /**
   * Remove a fieldset entry by submit name from the parent set or complex children. No-op when
   * absent. Package-visible for unit tests.
   */
  static void removeFieldFromSet(PSItemDefinition def, String submitName) {
    if (def == null || StringUtils.isBlank(submitName)) {
      return;
    }
    PSFieldSet containing = findContainingFieldSet(def, submitName);
    if (containing != null) {
      containing.remove(submitName);
    }
  }

  /**
   * Locate the fieldset holding the named submit entry: the parent set first, then complex
   * children. {@code null} when absent. Package-visible for unit tests.
   */
  static PSFieldSet findContainingFieldSet(PSItemDefinition def, String submitName) {
    PSFieldSet parent = def.getFieldSet();
    PSFieldSet containing = parent != null ? fieldSetContaining(parent, submitName) : null;
    if (containing != null) {
      return containing;
    }
    List<PSFieldSet> children = def.getComplexChildren();
    if (children == null) {
      return null;
    }
    for (PSFieldSet child : children) {
      if (child == null) {
        continue;
      }
      PSFieldSet found = fieldSetContaining(child, submitName);
      if (found != null) {
        return found;
      }
    }
    return null;
  }

  static PSFieldSet fieldSetContaining(PSFieldSet root, String fieldName) {
    if (root == null || StringUtils.isBlank(fieldName)) {
      return null;
    }
    var it = root.getAll();
    while (it.hasNext()) {
      Object o = it.next();
      if (o instanceof PSFieldSet nested) {
        PSFieldSet found = fieldSetContaining(nested, fieldName);
        if (found != null) {
          return found;
        }
      } else if (o instanceof PSField field
          && fieldName.equalsIgnoreCase(field.getSubmitName())) {
        return root;
      }
    }
    return null;
  }

  static PSFieldSet ensureChildFieldSet(
      PSItemDefinition def,
      PSFieldSet parent,
      PSDisplayMapper parentMapper,
      String fieldSetName) {
    if (StringUtils.isBlank(fieldSetName) || fieldSetName.equalsIgnoreCase(parent.getName())) {
      return parent;
    }
    String name = validateFieldName(fieldSetName);
    Object existing = parent.get(name);
    if (existing instanceof PSFieldSet fs) {
      backfillChildContainerControl(parentMapper, fs.getName());
      return fs;
    }
    Iterator<?> names = parent.getNames();
    while (names != null && names.hasNext()) {
      Object n = names.next();
      if (n instanceof String key
          && name.equalsIgnoreCase(key)
          && parent.get(key) instanceof PSFieldSet fs) {
        backfillChildContainerControl(parentMapper, fs.getName());
        return fs;
      }
    }
    List<PSFieldSet> children = def.getComplexChildren();
    if (children != null) {
      for (PSFieldSet child : children) {
        if (child != null && name.equalsIgnoreCase(child.getName())) {
          backfillChildContainerControl(parentMapper, child.getName());
          return child;
        }
      }
    }
    PSFieldSet child = new PSFieldSet(name);
    child.setType(PSFieldSet.TYPE_COMPLEX_CHILD);
    child.setSourceType(PSField.TYPE_LOCAL);
    parent.add(child);
    appendChildDisplayMapper(parentMapper, name);
    return child;
  }

  /**
   * Null-tolerant container-control backfill for already-materialized child sets. Creation still
   * requires a mapper (see {@link #appendChildDisplayMapper}).
   */
  static void backfillChildContainerControl(
      PSDisplayMapper parentMapper, String fieldSetName) {
    if (parentMapper == null || StringUtils.isBlank(fieldSetName)) {
      return;
    }
    PSDisplayMapping container = findDisplayMapping(parentMapper, fieldSetName);
    if (container != null && container.getDisplayMapper() != null) {
      ensureChildContainerControl(container);
    }
  }

  static void appendChildDisplayMapper(PSDisplayMapper parentMapper, String fieldSetName) {
    if (parentMapper == null) {
      throw new IllegalArgumentException("Content type has no display mapper");
    }
    PSDisplayMapping existing = findDisplayMapping(parentMapper, fieldSetName);
    if (existing != null) {
      if (existing.getDisplayMapper() == null) {
        existing.setDisplayMapper(newChildDisplayMapper(parentMapper, fieldSetName));
      }
      ensureChildContainerControl(existing);
      return;
    }
    PSUISet uiSet = new PSUISet();
    uiSet.setLabel(new PSDisplayText(fieldSetName + ":"));
    uiSet.setErrorLabel(new PSDisplayText(fieldSetName + ":"));
    uiSet.setControl(new PSControlRef(COMPLEX_CHILD_CONTAINER_CONTROL));
    PSDisplayMapping mapping = new PSDisplayMapping(fieldSetName, uiSet);
    mapping.setDisplayMapper(newChildDisplayMapper(parentMapper, fieldSetName));
    parentMapper.add(mapping);
  }

  /**
   * New nested display mapper for a complex-child set with a unique id. The default id collides
   * with the root mapper ({@code sys_Default.xml} roots at {@code id="0"}), which breaks
   * id-based nested lookup at editor-app init ("Found invalid fieldset &lt;main_editor&gt;").
   * Package-visible for unit tests.
   */
  static PSDisplayMapper newChildDisplayMapper(
      PSDisplayMapper parentMapper, String fieldSetName) {
    PSDisplayMapper nested = new PSDisplayMapper(fieldSetName);
    nested.setId(nextDisplayMapperId(parentMapper));
    return nested;
  }

  /** One past the highest display-mapper id in the tree (root + nested). Minimum 1. */
  static int nextDisplayMapperId(PSDisplayMapper root) {
    return Math.max(highestDisplayMapperId(root), 0) + 1;
  }

  /** Highest display-mapper id in the tree (root + nested). Package-visible for unit tests. */
  static int highestDisplayMapperId(PSDisplayMapper root) {
    if (root == null) {
      return 0;
    }
    int high = root.getId();
    for (Iterator<?> it = root.iterator(); it.hasNext(); ) {
      Object entry = it.next();
      if (entry instanceof PSDisplayMapping mapping && mapping.getDisplayMapper() != null) {
        int childHigh = highestDisplayMapperId(mapping.getDisplayMapper());
        high = Math.max(high, childHigh);
      }
    }
    return high;
  }

  /**
   * Backfill the {@code sys_Table} container control on a complex-child mapping whose UI set
   * has none (e.g. child sets created by older REST before the container control shipped).
   * Package-visible for unit tests.
   */
  static void ensureChildContainerControl(PSDisplayMapping container) {
    if (container == null) {
      return;
    }
    PSUISet uiSet = container.getUISet();
    if (uiSet == null) {
      return;
    }
    if (uiSet.getControl() == null
        || StringUtils.isBlank(uiSet.getControl().getName())) {
      uiSet.setControl(new PSControlRef(COMPLEX_CHILD_CONTAINER_CONTROL));
    }
  }

  static PSDisplayMapper mapperForFieldSet(
      PSItemDefinition def, PSDisplayMapper parentMapper, PSFieldSet fieldSet) {
    if (fieldSet == null || parentMapper == null) {
      return parentMapper;
    }
    try {
      PSDisplayMapper named = def.getDisplayMapper(fieldSet.getName());
      if (named != null) {
        return named;
      }
    } catch (RuntimeException ignore) {
      // mocked defs may not implement getDisplayMapper
    }
    PSDisplayMapping mapping = findDisplayMapping(parentMapper, fieldSet.getName());
    if (mapping != null && mapping.getDisplayMapper() != null) {
      return mapping.getDisplayMapper();
    }
    return parentMapper;
  }

  static void appendDefaultDisplayMapping(
      PSDisplayMapper mapper, String fieldName, ContentTypeField body) {
    if (mapper == null) {
      throw new IllegalArgumentException("Content type has no display mapper");
    }
    if (findDisplayMapping(mapper, fieldName) != null) {
      return;
    }
    String label =
        body != null && StringUtils.isNotBlank(body.getLabel())
            ? body.getLabel().trim()
            : fieldName;
    if (!label.endsWith(":")) {
      label = label + ":";
    }
    String control =
        body != null && StringUtils.isNotBlank(body.getControl())
            ? body.getControl().trim()
            : DEFAULT_TEXT_CONTROL;
    PSUISet uiSet = new PSUISet();
    uiSet.setLabel(new PSDisplayText(label));
    uiSet.setErrorLabel(new PSDisplayText(label));
    uiSet.setControl(new PSControlRef(control));
    mapper.add(new PSDisplayMapping(fieldName, uiSet));
  }

  /**
   * Index-based mapping removal. {@link PSDisplayMapper#removeMapping} uses {@code
   * Iterator.remove()}, which {@code PSConcurrentIterator} rejects.
   */
  static boolean removeDisplayMapping(PSDisplayMapper mapper, String fieldRef) {
    if (mapper == null || StringUtils.isBlank(fieldRef)) {
      return false;
    }
    for (int i = 0; i < mapper.size(); i++) {
      Object o = mapper.get(i);
      if (!(o instanceof PSDisplayMapping mapping)) {
        continue;
      }
      if (fieldRef.equalsIgnoreCase(mapping.getFieldRef())) {
        mapper.remove(i);
        return true;
      }
      if (mapping.getDisplayMapper() != null
          && removeDisplayMapping(mapping.getDisplayMapper(), fieldRef)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Backend table for a field target. A named complex child keeps its own table ({@code
   * <parent>_<child>}, Folder {@code acl} → {@code PSX_OBJECTACL} style); a brand-new set with
   * no local fields yet has none, so provision one and wire the CE pipe {@code PSTableRef}
   * before {@code saveContentTypes} catalogs {@code SYSID}/{@code SORTRANK} (#6509).
   * Package-visible for unit tests.
   */
  static PSBackEndTable tableForTargetFieldSet(
      PSItemDefinition def, PSFieldSet parent, PSFieldSet target) {
    if (target != null
        && parent != null
        && target != parent
        && target.getType() == PSFieldSet.TYPE_COMPLEX_CHILD) {
      PSBackEndTable existing = firstLocalFieldTable(target);
      if (existing != null) {
        return existing;
      }
      return provisionChildBackendTable(def, parent, target);
    }
    return tableForFieldSet(def, target);
  }

  /**
   * Provision the backend table for a brand-new complex-child set ({@code <parent>_<child>}),
   * reusing the CE pipe {@code TableRef} name when the pipe already references the table, and
   * wiring a {@code PSTableRef} into each pipe {@code TableSet} otherwise. The physical DDL runs
   * later in {@link #ensureLocalFieldBackendColumn} before design save. Package-visible for unit
   * tests.
   */
  static PSBackEndTable provisionChildBackendTable(
      PSItemDefinition def, PSFieldSet parent, PSFieldSet child) {
    String parentAlias = parentTableAlias(def, parent);
    String tableName = childTableNameFor(parentAlias, child.getName());
    String canonical = existingChildTableRefName(def, tableName);
    ensureChildTableRef(def, canonical);
    PSBackEndTable table = new PSBackEndTable(canonical);
    table.setTable(canonical);
    return table;
  }

  /**
   * Parent table alias for child-table naming; falls back to the upper-cased content-type name
   * when the definition has no local table yet. Package-visible for unit tests.
   */
  static String parentTableAlias(PSItemDefinition def, PSFieldSet parent) {
    PSBackEndTable table = tableForLocalFields(def);
    if (table != null && StringUtils.isNotBlank(table.getAlias())) {
      return table.getAlias();
    }
    String name = parent != null ? parent.getName() : (def != null ? def.getName() : null);
    return columnNameForField(StringUtils.defaultIfBlank(name, "CONTENTTYPE"));
  }

  /**
   * Child table naming convention ({@code CT_TESTWEBSERVICES} + {@code child_1} → {@code
   * CT_TESTWEBSERVICES_CHILD_1}). Package-visible for unit tests.
   */
  static String childTableNameFor(String parentTableAlias, String childSetName) {
    if (StringUtils.isBlank(parentTableAlias)) {
      throw new IllegalArgumentException("parent table is required");
    }
    if (StringUtils.isBlank(childSetName)) {
      throw new IllegalArgumentException("child field set is required");
    }
    return columnNameForField(parentTableAlias.trim() + "_" + childSetName.trim());
  }

  /**
   * Pipe {@code TableRef} physical name matching the child table (case-insensitive on name or
   * alias); the requested name when the pipe references nothing yet. Null-safe for unit-test
   * doubles without a content editor. Package-visible for unit tests.
   */
  static String existingChildTableRefName(PSItemDefinition def, String tableName) {
    for (PSTableSet set : pipeTableSets(def)) {
      java.util.Iterator<?> refs = set.getTableRefs();
      while (refs.hasNext()) {
        Object next = refs.next();
        if (next instanceof PSTableRef ref
            && (tableName.equalsIgnoreCase(ref.getName())
                || tableName.equalsIgnoreCase(ref.getAlias()))) {
          return ref.getName();
        }
      }
    }
    return tableName;
  }

  /**
   * Wire the child table into each CE pipe {@code TableSet} unless already referenced
   * (case-insensitive on name or alias). The in-memory pipe locator is saved as the CE dataset,
   * so this is what persists the child table into the design. No-op without a pipe locator
   * (unit-test doubles). Package-visible for unit tests.
   */
  static void ensureChildTableRef(PSItemDefinition def, String tableName) {
    if (StringUtils.isBlank(tableName)) {
      throw new IllegalArgumentException("child table is required");
    }
    for (PSTableSet set : pipeTableSets(def)) {
      boolean present = false;
      java.util.Iterator<?> refs = set.getTableRefs();
      while (refs.hasNext()) {
        Object next = refs.next();
        if (next instanceof PSTableRef ref
            && (tableName.equalsIgnoreCase(ref.getName())
                || tableName.equalsIgnoreCase(ref.getAlias()))) {
          present = true;
          break;
        }
      }
      if (!present) {
        set.addTableRef(new PSTableRef(tableName, tableName));
      }
    }
  }

  /**
   * CE pipe {@code TableSet}s of the definition; empty when there is no content editor, pipe, or
   * locator (unit-test doubles). Package-visible for unit tests.
   */
  static List<PSTableSet> pipeTableSets(PSItemDefinition def) {
    List<PSTableSet> sets = new ArrayList<>();
    if (def == null
        || def.getContentEditor() == null
        || !(def.getContentEditor().getPipe() instanceof PSContentEditorPipe pipe)
        || pipe.getLocator() == null) {
      return sets;
    }
    java.util.Iterator<?> it = pipe.getLocator().getTableSets();
    while (it.hasNext()) {
      Object next = it.next();
      if (next instanceof PSTableSet set) {
        sets.add(set);
      }
    }
    return sets;
  }

  static PSBackEndTable tableForFieldSet(PSItemDefinition def, PSFieldSet fieldSet) {
    PSBackEndTable table = firstLocalFieldTable(fieldSet);
    if (table != null) {
      return table;
    }
    return tableForLocalFields(def);
  }

  /**
   * First backend table referenced by a local field locator in the set; {@code null} when the
   * set has no persistable local fields yet (brand-new child set). Package-visible for unit
   * tests.
   */
  static PSBackEndTable firstLocalFieldTable(PSFieldSet fieldSet) {
    if (fieldSet != null) {
      PSField[] all = fieldSet.getAllFields();
      if (all != null) {
        for (PSField f : all) {
          if (f != null
              && f.getType() == PSField.TYPE_LOCAL
              && f.getLocator() instanceof PSBackEndColumn col
              && col.getTable() != null
              && StringUtils.isNotBlank(col.getTable().getAlias())) {
            return col.getTable();
          }
        }
      }
    }
    return null;
  }

  /**
   * First aliased backend table declared on the definition; {@code null} when the definition
   * exposes no typed tables yet. Tolerates stubs that do not implement {@code getTypeTables}
   * (issue #7890: extracted from {@link #tableForLocalFields} to cut cognitive complexity).
   * Package-visible for unit tests.
   */
  static PSBackEndTable firstAliasedTypeTable(PSItemDefinition def) {
    try {
      List<PSBackEndTable> tables = def.getTypeTables();
      if (tables != null) {
        for (PSBackEndTable t : tables) {
          if (t != null && StringUtils.isNotBlank(t.getAlias())) {
            return t;
          }
        }
      }
    } catch (RuntimeException ignore) {
      // mocked defs may not implement getTypeTables
    }
    return null;
  }

  static PSBackEndTable tableForLocalFields(PSItemDefinition def) {
    if (def == null) {
      throw new IllegalArgumentException("content type is required");
    }
    PSBackEndTable typed = firstAliasedTypeTable(def);
    if (typed != null) {
      return typed;
    }
    PSBackEndTable located = firstLocalFieldTable(def.getFieldSet());
    if (located != null) {
      return located;
    }
    String name = StringUtils.defaultIfBlank(def.getName(), "CONTENTTYPE");
    return new PSBackEndTable(columnNameForField(name));
  }

  static String requireIncludeOrigin(String fieldType) {
    if (StringUtils.isBlank(fieldType)) {
      throw new IllegalArgumentException("fieldType is required (system or shared)");
    }
    String origin = fieldType.trim().toLowerCase();
    if ("local".equals(origin)) {
      throw new IllegalArgumentException("Use POST .../fields to create a local field");
    }
    if (!"system".equals(origin) && !"shared".equals(origin)) {
      throw new IllegalArgumentException("fieldType must be system or shared");
    }
    return origin;
  }

  static String validateIncludeFieldName(String name) {
    if (StringUtils.isBlank(name)) {
      throw new IllegalArgumentException("name is required");
    }
    String trimmed = name.trim();
    if (containsWhitespace(trimmed)) {
      throw new IllegalArgumentException("name cannot contain spaces");
    }
    if (trimmed.contains("..")
        || trimmed.indexOf('/') >= 0
        || trimmed.indexOf('\\') >= 0
        || trimmed.indexOf('\0') >= 0) {
      throw new IllegalArgumentException("name contains invalid path characters");
    }
    String[] parts;
    try {
      parts = PSContentTypeHelper.getSharedFieldName(trimmed);
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException("name must be a field or group.field", e);
    }
    for (String part : parts) {
      validateFieldName(part);
    }
    return trimmed;
  }

  static String simpleIncludeFieldName(String name) {
    return PSContentTypeHelper.getSharedFieldName(name)[0];
  }

  /**
   * Workbench include: drop the field from system/shared excludes, include the shared group when
   * needed, append a display mapping, and keep a typed (non-local) field on the parent set so GET
   * detail reports origin system/shared.
   */
  static PSField includeSystemOrSharedField(
      PSItemDefinition def,
      String fieldName,
      int type,
      PSDisplayMapping sourceMapping,
      PSSharedFieldGroup sharedGroup,
      ContentTypeField body) {
    if (def == null) {
      throw new IllegalArgumentException("content type is required");
    }
    if (type != PSField.TYPE_SYSTEM && type != PSField.TYPE_SHARED) {
      throw new IllegalArgumentException("include type must be system or shared");
    }
    PSContentEditorMapper mapper = contentEditorMapperOf(def);
    if (type == PSField.TYPE_SHARED) {
      if (sharedGroup == null) {
        throw new IllegalArgumentException("shared field group is required");
      }
      requireIncludeReadyGroup(sharedGroup);
      ensureSharedGroupIncluded(mapper, sharedGroup);
    }
    removeFieldFromExcludes(mapper, fieldName, type);
    appendIncludeDisplayMapping(displayMapperOfStatic(def), fieldName, sourceMapping, body);
    if (type == PSField.TYPE_SHARED) {
      return ensureSharedIncludedField(def, fieldName, sharedGroup);
    }
    return ensureTypedIncludedField(def, fieldName, type);
  }

  static PSContentEditorMapper contentEditorMapperOf(PSItemDefinition def) {
    if (def == null) {
      throw new IllegalArgumentException("content type is required");
    }
    try {
      PSContentEditorMapper mapper = def.getContentEditorMapper();
      if (mapper == null) {
        throw new IllegalArgumentException("Content type has no editor mapper");
      }
      return mapper;
    } catch (RuntimeException e) {
      throw new IllegalArgumentException("Content type has no editor mapper", e);
    }
  }

  /**
   * Reject includes of groups the content-type save validator would refuse. The merged-mapper
   * validation ({@code CE_INVALID_SHARED_FIELDSET_TYPE}) throws on groups whose field set is a
   * parent fieldset, and the failed save leaves the group include persisted on the saved
   * application (#6536). REST-created groups are include-ready (child field set); this guard names
   * the shape problem for older or foreign groups instead of 500ing. Package-visible for unit
   * tests.
   */
  static void requireIncludeReadyGroup(PSSharedFieldGroup group) {
    PSFieldSet set = group != null ? group.getFieldSet() : null;
    if (set == null || set.getType() == PSFieldSet.TYPE_PARENT) {
      String name = group != null ? group.getName() : null;
      throw new IllegalArgumentException(
          "Shared field group '"
              + name
              + "' cannot be included: its field set is a parent fieldset, but included"
              + " groups must use a child field set."
              + " Recreate the group (POST /services/sharedfields) to repair it");
    }
  }

  static void ensureSharedGroupIncluded(
      PSContentEditorMapper mapper, PSSharedFieldGroup group) {
    ArrayList<String> includes = copyStringList(mapper.getSharedFieldIncludes());
    boolean already =
        includes.stream().anyMatch(n -> n.equalsIgnoreCase(group.getName()));
    if (already) {
      return;
    }
    includes.add(group.getName());
    mapper.setSharedFieldIncludes(includes);
    ArrayList<String> excludes = copyStringList(mapper.getSharedFieldExcludes());
    if (group.getFieldSet() != null) {
      for (PSField f : group.getFieldSet().getAllFields()) {
        if (f == null || StringUtils.isBlank(f.getSubmitName())) {
          continue;
        }
        boolean present =
            excludes.stream().anyMatch(n -> n.equalsIgnoreCase(f.getSubmitName()));
        if (!present) {
          excludes.add(f.getSubmitName());
        }
      }
    }
    mapper.setSharedFieldExcludes(excludes);
  }

  static void removeFieldFromExcludes(
      PSContentEditorMapper mapper, String fieldName, int type) {
    ArrayList<String> names =
        type == PSField.TYPE_SYSTEM
            ? copyStringList(mapper.getSystemFieldExcludes())
            : copyStringList(mapper.getSharedFieldExcludes());
    names.removeIf(n -> n != null && n.equalsIgnoreCase(fieldName));
    if (type == PSField.TYPE_SYSTEM) {
      mapper.setSystemFieldExcludes(names);
    } else {
      mapper.setSharedFieldExcludes(names);
    }
  }

  static ArrayList<String> copyStringList(Iterator<?> it) {
    ArrayList<String> names = new ArrayList<>();
    if (it == null) {
      return names;
    }
    while (it.hasNext()) {
      Object o = it.next();
      if (o != null) {
        names.add(o.toString());
      }
    }
    return names;
  }

  static void appendIncludeDisplayMapping(
      PSDisplayMapper mapper,
      String fieldName,
      PSDisplayMapping source,
      ContentTypeField body) {
    if (mapper == null) {
      throw new IllegalArgumentException("Content type has no display mapper");
    }
    ContentTypeField labelBody = new ContentTypeField();
    labelBody.setName(fieldName);
    if (body != null && StringUtils.isNotBlank(body.getLabel())) {
      labelBody.setLabel(body.getLabel().trim());
    } else if (source != null
        && source.getUISet() != null
        && source.getUISet().getLabel() != null
        && StringUtils.isNotBlank(source.getUISet().getLabel().getText())) {
      labelBody.setLabel(source.getUISet().getLabel().getText());
    }
    if (body != null && StringUtils.isNotBlank(body.getControl())) {
      labelBody.setControl(body.getControl().trim());
    } else if (source != null
        && source.getUISet() != null
        && source.getUISet().getControl() != null
        && StringUtils.isNotBlank(source.getUISet().getControl().getName())) {
      labelBody.setControl(source.getUISet().getControl().getName());
    }
    appendDefaultDisplayMapping(mapper, fieldName, labelBody);
  }

  static PSField ensureTypedIncludedField(PSItemDefinition def, String fieldName, int type) {
    PSField existing = findField(def, fieldName);
    if (existing != null) {
      return existing;
    }
    PSFieldSet parent = def.getFieldSet();
    if (parent == null) {
      throw new IllegalArgumentException("Content type has no field set");
    }
    PSField field = new PSField(type, fieldName, null);
    parent.add(field);
    return field;
  }

  /**
   * Adds the type-local entry for an included shared field.
   *
   * <p>Shared fields materialize at save/load time from the included shared group, so unlike
   * system fields the type fieldset gets no extra entry: adding one collides with the group
   * child set at save (duplicate field name). Returns the catalog field for origin callers.
   */
  static PSField ensureSharedIncludedField(
      PSItemDefinition def, String fieldName, PSSharedFieldGroup group) {
    if (group == null || group.getFieldSet() == null) {
      return null;
    }
    return group.getFieldSet().findFieldByName(fieldName);
  }

  static PSDisplayMapping findSystemFieldMapping(
      PSContentEditorSystemDef sysDef, String fieldName) {
    if (sysDef == null || StringUtils.isBlank(fieldName)) {
      return null;
    }
    PSUIDefinition ui = sysDef.getUIDefinition();
    if (ui == null) {
      return null;
    }
    PSDisplayMapping exact = ui.getMapping(fieldName);
    if (exact != null) {
      return exact;
    }
    return findDisplayMapping(ui.getDisplayMapper(), fieldName);
  }

  static PSSharedFieldGroup findSharedGroup(
      PSContentEditorSharedDef sharedDef, String fieldName) {
    if (sharedDef == null || StringUtils.isBlank(fieldName)) {
      return null;
    }
    String[] parts = PSContentTypeHelper.getSharedFieldName(fieldName);
    String simple = parts[0];
    String grpName = parts.length == 2 ? parts[1] : null;
    Iterator<?> groups = sharedDef.getFieldGroups();
    if (groups == null) {
      return null;
    }
    while (groups.hasNext()) {
      Object o = groups.next();
      if (!(o instanceof PSSharedFieldGroup group)) {
        continue;
      }
      if (grpName != null && !group.getName().equalsIgnoreCase(grpName)) {
        continue;
      }
      if (group.getFieldSet() != null && group.getFieldSet().findFieldByName(simple) != null) {
        return group;
      }
    }
    return null;
  }

  static PSDisplayMapping mappingFromSharedGroup(PSSharedFieldGroup group, String fieldName) {
    if (group == null || group.getUIDefinition() == null) {
      return null;
    }
    PSDisplayMapping exact = group.getUIDefinition().getMapping(fieldName);
    if (exact != null) {
      return exact;
    }
    return findDisplayMapping(group.getUIDefinition().getDisplayMapper(), fieldName);
  }

  private PSDisplayMapping loadSystemFieldMapping(String fieldName, String session, String user)
      throws Exception {
    PSContentEditorSystemDef sysDef =
        designSvc.loadContentEditorSystemDef(false, false, session, user);
    return findSystemFieldMapping(sysDef, fieldName);
  }

  private PSSharedFieldGroup loadSharedGroupForInclude(
      String fieldName, String session, String user) throws Exception {
    PSContentEditorSharedDef sharedDef =
        designSvc.loadContentEditorSharedDef(false, false, session, user);
    return findSharedGroup(sharedDef, fieldName);
  }

  static String validateFieldName(String name) {
    if (StringUtils.isBlank(name)) {
      throw new IllegalArgumentException("name is required");
    }
    String trimmed = name.trim();
    if (containsWhitespace(trimmed)) {
      throw new IllegalArgumentException("name cannot contain spaces");
    }
    if (trimmed.length() > MAX_FIELD_NAME_LENGTH) {
      throw new IllegalArgumentException("name exceeds maximum length");
    }
    if (trimmed.contains("..")
        || trimmed.indexOf('/') >= 0
        || trimmed.indexOf('\\') >= 0
        || trimmed.indexOf('\0') >= 0) {
      throw new IllegalArgumentException("name contains invalid path characters");
    }
    char first = trimmed.charAt(0);
    if (!Character.isLetter(first)) {
      throw new IllegalArgumentException("name must start with a letter");
    }
    for (int i = 1; i < trimmed.length(); i++) {
      char c = trimmed.charAt(i);
      if (!Character.isLetterOrDigit(c) && c != '_') {
        throw new IllegalArgumentException("name must be letters, digits, or underscore");
      }
    }
    return trimmed;
  }

  static String columnNameForField(String fieldName) {
    StringBuilder sb = new StringBuilder();
    for (int i = 0; i < fieldName.length(); i++) {
      char c = fieldName.charAt(i);
      if (Character.isLetterOrDigit(c) || c == '_') {
        sb.append(Character.toUpperCase(c));
      }
    }
    if (sb.length() == 0) {
      throw new IllegalArgumentException("name does not yield a valid column");
    }
    return sb.toString();
  }

  static void applyOccurrenceOrRequired(PSField field, ContentTypeField patch) {
    if (field == null || patch == null) {
      return;
    }
    boolean hasOccurrence = StringUtils.isNotBlank(patch.getOccurrence());
    boolean hasRequired = patch.getRequired() != null;
    if (hasOccurrence) {
      Integer dim = occurrenceFromApi(patch.getOccurrence());
      if (dim == null) {
        throw new IllegalArgumentException(
            "Invalid occurrence for field " + patch.getName() + ": " + patch.getOccurrence());
      }
      if (hasRequired
          && Boolean.TRUE.equals(patch.getRequired()) != occurrenceImpliesRequired(dim)) {
        throw new IllegalArgumentException(
            "occurrence and required conflict for field " + patch.getName());
      }
      try {
        field.setOccurrenceDimension(dim, null);
      } catch (PSSystemValidationException e) {
        throw new IllegalArgumentException(
            "Invalid occurrence for field " + patch.getName() + ": " + patch.getOccurrence(), e);
      }
    } else if (hasRequired) {
      int dim =
          Boolean.TRUE.equals(patch.getRequired())
              ? PSField.OCCURRENCE_DIMENSION_REQUIRED
              : PSField.OCCURRENCE_DIMENSION_OPTIONAL;
      try {
        field.setOccurrenceDimension(dim, null);
      } catch (PSSystemValidationException e) {
        throw new IllegalArgumentException(
            "Invalid required flag for field " + patch.getName(), e);
      }
    }
  }

  static boolean occurrenceImpliesRequired(int dimension) {
    return dimension == PSField.OCCURRENCE_DIMENSION_REQUIRED
        || dimension == PSField.OCCURRENCE_DIMENSION_ONE_OR_MORE;
  }

  /**
   * Package-visible so tests can stub a real display mapper without walking a mocked pipe.
   */
  static PSDisplayMapper displayMapperOfStatic(PSItemDefinition def) {
    if (def == null) {
      return null;
    }
    try {
      PSDisplayMapper named =
          def.getFieldSet() != null ? def.getDisplayMapper(def.getFieldSet().getName()) : null;
      if (named != null) {
        return named;
      }
    } catch (RuntimeException ignore) {
      // fall through to pipe walk
    }
    try {
      if (def.getContentEditor() == null) {
        return null;
      }
      Object pipeObj = def.getContentEditor().getPipe();
      if (!(pipeObj instanceof PSContentEditorPipe pipe)) {
        return null;
      }
      if (pipe.getMapper() == null || pipe.getMapper().getUIDefinition() == null) {
        return null;
      }
      return pipe.getMapper().getUIDefinition().getDisplayMapper();
    } catch (RuntimeException e) {
      return null;
    }
  }

  private ContentTypeFieldRuleExpressions loadFieldRuleExpressions(
      PSItemDefinition def, String fieldName, boolean missingFieldIs404) {
    PSField field = requireField(def, fieldName, !missingFieldIs404);
    return toFieldRuleExpressions(def, fieldName, field);
  }

  static ContentTypeFieldRuleExpressions toFieldRuleExpressions(String fieldName, PSField field) {
    return toFieldRuleExpressions(fieldName, field, (PSUISet) null);
  }

  static ContentTypeFieldRuleExpressions toFieldRuleExpressions(
      PSItemDefinition def, String fieldName, PSField field) {
    return toFieldRuleExpressions(fieldName, field, ruleUiSet(def, fieldName));
  }

  /**
   * Shared field-rule mapper used by content types, shared fields, and the system definition. The
   * {@code uiSet} carries the field's display-mapping read-only (editability) rules and may be
   * {@code null} when the definition has no mapping for the field.
   */
  static ContentTypeFieldRuleExpressions toFieldRuleExpressions(
      String fieldName, PSField field, PSUISet uiSet) {
    ContentTypeFieldRuleExpressions out = new ContentTypeFieldRuleExpressions();
    out.setFieldName(fieldName);
    out.setDesignGaps(new ArrayList<>(fieldRuleDesignGaps()));
    if (field == null) {
      out.setValidation(List.of());
      out.setVisibility(List.of());
      out.setInputTranslation(List.of());
      out.setOutputTranslation(List.of());
      out.setApplyWhen(List.of());
      out.setApplyWhenIfFieldEmpty(false);
      out.setReadOnlyRules(toReadOnlyFieldRules(uiSet));
      out.setReadOnlyRulesExpression(summarizeReadOnlyRules(uiSet));
      return out;
    }
    PSFieldValidationRules validation = field.getValidationRules();
    out.setValidation(toValidationFieldRules(validation));
    out.setVisibility(toVisibilityFieldRules(field.getVisibilityRules()));
    out.setInputTranslation(mapExtensionCalls(translationCalls(field.getInputTranslation())));
    out.setOutputTranslation(mapExtensionCalls(translationCalls(field.getOutputTranslation())));
    PSApplyWhen applyWhen = validation != null ? validation.getApplyWhen() : null;
    out.setApplyWhen(toApplyWhenFieldRules(applyWhen));
    out.setApplyWhenIfFieldEmpty(applyWhen != null && applyWhen.ifFieldEmpty());
    out.setApplyWhenExpression(summarizeApplyWhen(applyWhen));
    out.setReadOnlyRules(toReadOnlyFieldRules(uiSet));
    out.setReadOnlyRulesExpression(summarizeReadOnlyRules(uiSet));
    out.setValidationExpression(summarizeValidationRules(validation));
    out.setVisibilityExpression(summarizeVisibilityRules(field.getVisibilityRules()));
    out.setInputTranslationExpression(summarizeTranslation(field.getInputTranslation()));
    out.setOutputTranslationExpression(summarizeTranslation(field.getOutputTranslation()));
    if (validation != null) {
      out.setMaxErrorsToStop(validation.getMaxErrorsToStop());
      if (validation.getErrorMessage() != null
          && StringUtils.isNotBlank(validation.getErrorMessage().getText())) {
        out.setErrorMessage(validation.getErrorMessage().getText());
      }
    }
    return out;
  }

  static List<DesignGap> fieldRuleDesignGaps() {
    return List.of();
  }

  static List<ContentTypeFieldRule> toApplyWhenFieldRules(PSApplyWhen when) {
    List<ContentTypeFieldRule> out = new ArrayList<>();
    if (when == null || when.isEmpty()) {
      return out;
    }
    for (Object o : when) {
      if (o instanceof PSRule rule) {
        out.addAll(toFieldRules(rule));
      }
    }
    return out;
  }

  static List<ContentTypeFieldRule> toValidationFieldRules(PSFieldValidationRules rules) {
    List<ContentTypeFieldRule> out = new ArrayList<>();
    if (rules == null) {
      return out;
    }
    for (Iterator<?> it = rules.getRules(); it.hasNext(); ) {
      Object o = it.next();
      if (o instanceof PSRule rule) {
        out.addAll(toFieldRules(rule));
      }
    }
    for (Iterator<?> it = rules.getRuleReferences(); it.hasNext(); ) {
      Object ref = it.next();
      if (ref != null && StringUtils.isNotBlank(ref.toString())) {
        ContentTypeFieldRule dto = new ContentTypeFieldRule();
        dto.setType(ContentTypeFieldRule.TYPE_REFERENCE);
        dto.setReference(ref.toString().trim());
        dto.setSummary("ref:" + ref.toString().trim());
        out.add(dto);
      }
    }
    return out;
  }

  static List<ContentTypeFieldRule> toVisibilityFieldRules(PSVisibilityRules rules) {
    List<ContentTypeFieldRule> out = new ArrayList<>();
    if (rules == null || rules.isEmpty()) {
      return out;
    }
    for (Object o : rules) {
      if (o instanceof PSRule rule) {
        out.addAll(toFieldRules(rule));
      }
    }
    return out;
  }

  /** Package-visible for unit tests. Maps read-only rules stored on a field's PSUISet. */
  static List<ContentTypeFieldRule> toReadOnlyFieldRules(PSUISet uiSet) {
    List<ContentTypeFieldRule> out = new ArrayList<>();
    if (uiSet == null) {
      return out;
    }
    for (Iterator<?> it = uiSet.getReadOnlyRules(); it.hasNext(); ) {
      Object o = it.next();
      if (o instanceof PSRule rule) {
        out.addAll(toFieldRules(rule));
      }
    }
    return out;
  }

  /** Package-visible for unit tests. Summarizes read-only rules, or {@code null} when empty. */
  static String summarizeReadOnlyRules(PSUISet uiSet) {
    if (uiSet == null) {
      return null;
    }
    List<String> parts = new ArrayList<>();
    for (Iterator<?> it = uiSet.getReadOnlyRules(); it.hasNext(); ) {
      Object o = it.next();
      if (o instanceof PSRule rule) {
        String s = summarizeRule(rule);
        if (StringUtils.isNotBlank(s)) {
          parts.add(s);
        }
      }
    }
    if (parts.isEmpty()) {
      return null;
    }
    return String.join("; ", parts);
  }

  /**
   * Resolve the display-mapping UI set that holds the field's read-only rules, or {@code null}
   * when the field has no mapping on the definition.
   */
  static PSUISet ruleUiSet(PSItemDefinition def, String fieldName) {
    PSDisplayMapping mapping = findDisplayMapping(displayMapperOfStatic(def), fieldName);
    return mapping != null ? mapping.getUISet() : null;
  }

  static List<ContentTypeFieldRule> toFieldRules(PSRule rule) {
    if (rule == null) {
      return List.of();
    }
    if (rule.isExtensionSetRule()) {
      List<ContentTypeFieldRule> out = new ArrayList<>();
      PSExtensionCallSet set = rule.getExtensionRules();
      if (set == null || set.isEmpty()) {
        return out;
      }
      for (Object o : set) {
        if (o instanceof PSExtensionCall call) {
          ContentTypeItemExit exit = toExitDto(call);
          ContentTypeFieldRule dto = new ContentTypeFieldRule();
          dto.setType(ContentTypeFieldRule.TYPE_EXTENSION);
          dto.setExtension(exit.getExtension());
          dto.setName(exit.getName());
          dto.setParameters(exit.getParameters());
          dto.setSummary(exit.getSummary());
          out.add(dto);
        }
      }
      return out;
    }
    ContentTypeFieldRule dto = new ContentTypeFieldRule();
    dto.setType(ContentTypeFieldRule.TYPE_CONDITIONAL);
    List<ContentTypeFieldConditional> conds = new ArrayList<>();
    for (Iterator<?> it = rule.getConditionalRules(); it.hasNext(); ) {
      Object o = it.next();
      if (o instanceof PSConditional conditional) {
        ContentTypeFieldConditional cond = new ContentTypeFieldConditional();
        cond.setVariable(replacementText(conditional.getVariable()));
        cond.setOperator(conditional.getOperator());
        cond.setValue(replacementText(conditional.getValue()));
        cond.setBooleanOperator(conditional.getBoolean());
        conds.add(cond);
      }
    }
    dto.setConditionals(conds);
    dto.setSummary(summarizeRule(rule));
    return List.of(dto);
  }

  static String replacementText(IPSReplacementValue value) {
    if (value == null) {
      return null;
    }
    String text = value.getValueText();
    if (StringUtils.isNotBlank(text)) {
      return text;
    }
    String display = value.getValueDisplayText();
    return StringUtils.isNotBlank(display) ? display : null;
  }

  private static PSExtensionCallSet translationCalls(PSFieldTranslation translation) {
    return translation != null ? translation.getTranslations() : null;
  }

  void applyFieldRuleExpressions(
      PSItemDefinition def,
      String idOrName,
      String fieldName,
      PSField field,
      ContentTypeFieldRuleExpressions body) {
    applyFieldLogicRules(field, body);
    applyReadOnlyRules(def, idOrName, fieldName, body);
  }

  /**
   * Validate the required field-rule PUT lists shared by content types, shared fields, and the
   * system definition. Empty lists clear; missing lists are rejected.
   */
  static void requireFieldRuleLists(ContentTypeFieldRuleExpressions body) {
    if (body == null
        || body.getValidation() == null
        || body.getVisibility() == null
        || body.getInputTranslation() == null
        || body.getOutputTranslation() == null) {
      throw new IllegalArgumentException(
          "validation, visibility, inputTranslation, and outputTranslation are required");
    }
  }

  /**
   * Validate and convert a field-rule PUT body without mutating the design objects. Used by shared
   * fields and the system definition so an invalid rule cannot leave a partially mutated locked
   * definition that is then saved to release the lock.
   */
  static void requireValidFieldRules(PSField field, ContentTypeFieldRuleExpressions body) {
    requireFieldRuleLists(body);
    PSApplyWhen previous =
        field.getValidationRules() != null ? field.getValidationRules().getApplyWhen() : null;
    toFieldValidationRules(body, previous);
    toVisibilityRules(body.getVisibility(), "visibility");
    toFieldTranslation(body.getInputTranslation(), "inputTranslation");
    toFieldTranslation(body.getOutputTranslation(), "outputTranslation");
    if (body.getReadOnlyRules() != null) {
      toReadOnlyRuleCollection(body.getReadOnlyRules());
    }
  }

  /**
   * Apply the field-level validation, visibility, and input/output translation expressions shared
   * by content types, shared fields, and the system definition. Read-only rules live on the display
   * mapping's {@link PSUISet} and are applied separately.
   */
  static void applyFieldLogicRules(PSField field, ContentTypeFieldRuleExpressions body) {
    PSApplyWhen previous =
        field.getValidationRules() != null ? field.getValidationRules().getApplyWhen() : null;
    field.setValidationRules(toFieldValidationRules(body, previous));
    field.setVisibilityRules(toVisibilityRules(body.getVisibility(), "visibility"));
    field.setInputTranslation(
        toFieldTranslation(body.getInputTranslation(), "inputTranslation"));
    field.setOutputTranslation(
        toFieldTranslation(body.getOutputTranslation(), "outputTranslation"));
  }

  /**
   * Pre-check that a non-empty read-only rules list can be applied to the definition's display
   * mapper before any field mutation happens.
   */
  static void requireReadOnlyMapper(
      PSUIDefinition uiDef, List<ContentTypeFieldRule> readOnlyRules, String noMapperMessage) {
    if (readOnlyRules == null || readOnlyRules.isEmpty()) {
      return;
    }
    if (uiDef == null || uiDef.getDisplayMapper() == null) {
      throw new IllegalArgumentException(noMapperMessage);
    }
  }

  /**
   * Resolve or create a display mapping holding read-only (editability) rules for shared fields and
   * the system definition. Omitted ({@code null}) leaves the mapping untouched; an empty list clears
   * rules on an existing mapping. A missing mapping is created only when rules are present, matching
   * the content-type sparse-mapping behavior.
   */
  static void applyReadOnlyRulesToDefinition(
      PSUIDefinition uiDef,
      String fieldName,
      List<ContentTypeFieldRule> readOnlyRules,
      String noMapperMessage) {
    if (readOnlyRules == null) {
      return;
    }
    PSCollection<PSRule> rules = toReadOnlyRuleCollection(readOnlyRules);
    PSDisplayMapper mapper = uiDef != null ? uiDef.getDisplayMapper() : null;
    PSDisplayMapping mapping = findDisplayMapping(mapper, fieldName);
    if (mapping == null) {
      if (rules.isEmpty()) {
        return;
      }
      if (uiDef == null || mapper == null) {
        throw new IllegalArgumentException(noMapperMessage);
      }
      mapping = new PSDisplayMapping(fieldName, new PSUISet());
      uiDef.appendMapping(mapper, mapping);
    }
    applyReadOnlyRulesToMapping(mapping, rules);
  }

  /** Set converted read-only (editability) rules on a display mapping's UI set. */
  private static void applyReadOnlyRulesToMapping(
      PSDisplayMapping mapping, PSCollection<PSRule> rules) {
    if (mapping == null || rules == null) {
      return;
    }
    PSUISet ui = mapping.getUISet();
    if (ui == null) {
      ui = new PSUISet();
      mapping.setUISet(ui);
    }
    ui.setReadOnlyRules(rules);
  }

  /**
   * Apply optional read-only (editability) rules to the field's display-mapping UI set. Omitted
   * ({@code null}) preserves the current rules; an empty list clears them. {@code type=reference}
   * and invalid operators are rejected before the design save.
   */
  void applyReadOnlyRules(
      PSItemDefinition def, String idOrName, String fieldName, ContentTypeFieldRuleExpressions body) {
    if (body.getReadOnlyRules() == null) {
      return;
    }
    PSCollection<PSRule> rules = toReadOnlyRuleCollection(body.getReadOnlyRules());
    PSDisplayMapping mapping = findDisplayMapping(displayMapperOfStatic(def), fieldName);
    if (mapping == null) {
      if (rules.isEmpty()) {
        return;
      }
      mapping = materializeReadOnlyDisplayMapping(def, idOrName, fieldName);
      if (mapping == null) {
        throw new IllegalArgumentException("Content type has no display mapper");
      }
    }
    PSUISet ui = mapping.getUISet();
    if (ui == null) {
      ui = new PSUISet();
      mapping.setUISet(ui);
    }
    ui.setReadOnlyRules(rules);
  }

  /**
   * Create a display mapping able to hold read-only rules for a field whose locked definition has
   * no mapping yet (commonly a merged system/shared field). Prefer copying the runtime mapping so
   * control/label/errorLabel are preserved; otherwise add a sparse {@link PSUISet} whose null
   * control/label/errorLabel inherit from SystemDef/shared merge instead of clobbering them.
   */
  private PSDisplayMapping materializeReadOnlyDisplayMapping(
      PSItemDefinition def, String idOrName, String fieldName) {
    PSDisplayMapper rootMapper = displayMapperOfStatic(def);
    if (rootMapper == null) {
      return null;
    }
    PSFieldSet owner = findContainingFieldSet(def, fieldName);
    PSDisplayMapper targetMapper = mapperForFieldSet(def, rootMapper, owner);
    if (targetMapper == null) {
      targetMapper = rootMapper;
    }
    PSDisplayMapping runtime = runtimeFieldMapping(idOrName, fieldName);
    PSUISet uiSet;
    if (runtime != null && runtime.getUISet() != null) {
      uiSet = (PSUISet) runtime.getUISet().clone();
    } else {
      uiSet = new PSUISet();
    }
    PSDisplayMapping mapping = new PSDisplayMapping(fieldName, uiSet);
    targetMapper.add(mapping);
    return mapping;
  }

  private PSDisplayMapping runtimeFieldMapping(String idOrName, String fieldName) {
    try {
      PSItemDefinition cached = resolveItemDef(idOrName);
      if (cached == null) {
        return null;
      }
      return findDisplayMapping(displayMapperOfStatic(cached), fieldName);
    } catch (PSInvalidContentTypeException e) {
      return null;
    }
  }

  @SuppressWarnings("unchecked")
  static PSCollection<PSRule> toReadOnlyRuleCollection(List<ContentTypeFieldRule> items) {
    PSCollection<PSRule> out = new PSCollection<>(PSRule.class);
    if (items == null) {
      return out;
    }
    int i = 0;
    for (ContentTypeFieldRule item : items) {
      String path = "readOnlyRules[" + i + "]";
      String type = ruleType(item, path);
      if (ContentTypeFieldRule.TYPE_REFERENCE.equals(type)) {
        throw new IllegalArgumentException(
            path + " type=reference is not allowed on readOnlyRules");
      }
      out.add(toPsRule(item, path));
      i++;
    }
    return out;
  }

  static PSFieldValidationRules toFieldValidationRules(ContentTypeFieldRuleExpressions body) {
    return toFieldValidationRules(body, null);
  }

  @SuppressWarnings("unchecked")
  static PSFieldValidationRules toFieldValidationRules(
      ContentTypeFieldRuleExpressions body, PSApplyWhen previousApplyWhen) {
    List<ContentTypeFieldRule> items = body.getValidation();
    PSApplyWhen applyWhen = toApplyWhen(body, previousApplyWhen);
    if (items.isEmpty()
        && body.getMaxErrorsToStop() == null
        && body.getErrorMessage() == null
        && applyWhen == null) {
      return null;
    }
    PSCollection<PSRule> rules = new PSCollection<>(PSRule.class);
    PSCollection<String> refs = new PSCollection<>(String.class);
    partitionValidationItems(items, rules, refs);
    if (rules.isEmpty() && refs.isEmpty() && applyWhen == null) {
      return null;
    }
    PSFieldValidationRules out = newValidationRules(rules, refs, applyWhen);
    applyValidationMaxErrors(out, body.getMaxErrorsToStop());
    applyValidationErrorMessage(out, body.getErrorMessage());
    return out;
  }

  /**
   * Splits validation items into inline rules and named rule references.
   *
   * @param items field validation DTOs with {@code validation[<i>]} error paths
   * @param rules collects converted inline rules
   * @param refs collects trimmed named rule references
   */
  static void partitionValidationItems(
      List<ContentTypeFieldRule> items, PSCollection<PSRule> rules, PSCollection<String> refs) {
    int i = 0;
    for (ContentTypeFieldRule item : items) {
      String field = "validation[" + i + "]";
      String type = ruleType(item, field);
      if (ContentTypeFieldRule.TYPE_REFERENCE.equals(type)) {
        if (item == null || StringUtils.isBlank(item.getReference())) {
          throw new IllegalArgumentException(field + ".reference is required");
        }
        refs.add(item.getReference().trim());
      } else {
        rules.add(toPsRule(item, field));
      }
      i++;
    }
  }

  /** Assembles converted rules, references, and apply-when into field validation rules. */
  static PSFieldValidationRules newValidationRules(
      PSCollection<PSRule> rules, PSCollection<String> refs, PSApplyWhen applyWhen) {
    PSFieldValidationRules out = new PSFieldValidationRules();
    out.setRules(rules);
    out.setRuleReferences(refs);
    out.setApplyWhen(applyWhen);
    return out;
  }

  /** Applies the optional max-errors stop; non-positive values are rejected. */
  static void applyValidationMaxErrors(PSFieldValidationRules out, Integer maxErrorsToStop) {
    if (maxErrorsToStop != null) {
      if (maxErrorsToStop <= 0) {
        throw new IllegalArgumentException("maxErrorsToStop must be greater than 0");
      }
      out.setMaxErrorsToStop(maxErrorsToStop);
    }
  }

  /**
   * Applies the optional validation error message; blank clears a previously set message and
   * non-blank values are trimmed.
   */
  static void applyValidationErrorMessage(PSFieldValidationRules out, String errorMessage) {
    if (errorMessage != null) {
      if (StringUtils.isBlank(errorMessage)) {
        out.setErrorMessage(null);
      } else {
        out.setErrorMessage(new PSDisplayText(errorMessage.trim()));
      }
    }
  }

  @SuppressWarnings("unchecked")
  static PSApplyWhen toApplyWhen(ContentTypeFieldRuleExpressions body, PSApplyWhen previous) {
    boolean rulesSpecified = body.getApplyWhen() != null;
    boolean flagSpecified = body.getApplyWhenIfFieldEmpty() != null;
    if (!rulesSpecified && !flagSpecified) {
      return previous;
    }
    List<ContentTypeFieldRule> items =
        rulesSpecified ? body.getApplyWhen() : toApplyWhenFieldRules(previous);
    boolean ifFieldEmpty =
        flagSpecified
            ? Boolean.TRUE.equals(body.getApplyWhenIfFieldEmpty())
            : previous != null && previous.ifFieldEmpty();
    if ((items == null || items.isEmpty()) && !ifFieldEmpty) {
      return null;
    }
    PSApplyWhen out = new PSApplyWhen();
    if (items != null) {
      int i = 0;
      for (ContentTypeFieldRule item : items) {
        String path = "applyWhen[" + i + "]";
        String type = ruleType(item, path);
        if (ContentTypeFieldRule.TYPE_REFERENCE.equals(type)) {
          throw new IllegalArgumentException(path + " type=reference is not allowed on applyWhen");
        }
        out.add(toPsRule(item, path));
        i++;
      }
    }
    out.setIfFieldEmpty(ifFieldEmpty);
    return out;
  }

  @SuppressWarnings("unchecked")
  static PSVisibilityRules toVisibilityRules(List<ContentTypeFieldRule> items, String field) {
    if (items.isEmpty()) {
      return null;
    }
    PSVisibilityRules out = new PSVisibilityRules();
    int i = 0;
    for (ContentTypeFieldRule item : items) {
      String path = field + "[" + i + "]";
      String type = ruleType(item, path);
      if (ContentTypeFieldRule.TYPE_REFERENCE.equals(type)) {
        throw new IllegalArgumentException(path + " type=reference is not allowed on visibility");
      }
      out.add(toPsRule(item, path));
      i++;
    }
    return out;
  }

  static PSFieldTranslation toFieldTranslation(List<ContentTypeItemExit> items, String field) {
    if (items.isEmpty()) {
      return null;
    }
    return new PSFieldTranslation(toCallSet(items, field));
  }

  static String ruleType(ContentTypeFieldRule item, String field) {
    if (item == null) {
      throw new IllegalArgumentException(field + " is null");
    }
    String type = StringUtils.trimToNull(item.getType());
    if (type == null) {
      throw new IllegalArgumentException(field + ".type is required");
    }
    String lower = type.toLowerCase();
    if (ContentTypeFieldRule.TYPE_CONDITIONAL.equals(lower)
        || ContentTypeFieldRule.TYPE_EXTENSION.equals(lower)
        || ContentTypeFieldRule.TYPE_REFERENCE.equals(lower)) {
      return lower;
    }
    throw new IllegalArgumentException(
        field + ".type must be conditional, extension, or reference");
  }

  @SuppressWarnings("unchecked")
  static PSRule toPsRule(ContentTypeFieldRule item, String field) {
    String type = ruleType(item, field);
    if (ContentTypeFieldRule.TYPE_EXTENSION.equals(type)) {
      ContentTypeItemExit exit = new ContentTypeItemExit();
      exit.setExtension(item.getExtension());
      exit.setName(item.getName());
      exit.setParameters(item.getParameters());
      PSExtensionCallSet set = new PSExtensionCallSet();
      set.add(toExtensionCall(exit, field));
      return new PSRule(set);
    }
    if (!ContentTypeFieldRule.TYPE_CONDITIONAL.equals(type)) {
      throw new IllegalArgumentException(field + ".type must be conditional or extension");
    }
    if (item.getConditionals() == null || item.getConditionals().isEmpty()) {
      throw new IllegalArgumentException(field + ".conditionals is required");
    }
    PSCollection<PSConditional> conds = new PSCollection<>(PSConditional.class);
    int i = 0;
    for (ContentTypeFieldConditional conditional : item.getConditionals()) {
      conds.add(toPsConditional(conditional, field + ".conditionals[" + i + "]"));
      i++;
    }
    return new PSRule(conds);
  }

  static PSConditional toPsConditional(ContentTypeFieldConditional item, String field) {
    if (item == null) {
      throw new IllegalArgumentException(field + " is null");
    }
    if (StringUtils.isBlank(item.getVariable())) {
      throw new IllegalArgumentException(field + ".variable is required");
    }
    if (StringUtils.isBlank(item.getOperator())) {
      throw new IllegalArgumentException(field + ".operator is required");
    }
    String op = normalizeOperator(item.getOperator());
    boolean nullOp =
        PSConditional.OPTYPE_ISNULL.equalsIgnoreCase(op)
            || PSConditional.OPTYPE_ISNOTNULL.equalsIgnoreCase(op);
    IPSReplacementValue value =
        item.getValue() != null
            ? new PSTextLiteral(item.getValue())
            : (nullOp ? null : new PSTextLiteral(""));
    try {
      return new PSConditional(
          new PSTextLiteral(item.getVariable().trim()),
          op,
          value,
          StringUtils.trimToNull(item.getBooleanOperator()));
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException(field + " invalid conditional: " + e.getMessage(), e);
    }
  }

  static String normalizeOperator(String operator) {
    String op = operator.trim();
    if ("!=".equals(op)) {
      return PSConditional.OPTYPE_NOTEQUALS;
    }
    if ("==".equals(op)) {
      return PSConditional.OPTYPE_EQUALS;
    }
    return op;
  }

  private static ContentTypeFieldControlProperties toFieldControlProperties(
      String fieldName, PSDisplayMapping mapping) {
    ContentTypeFieldControlProperties out = new ContentTypeFieldControlProperties();
    out.setFieldName(fieldName);
    PSUISet ui = mapping != null ? mapping.getUISet() : null;
    PSControlRef control = ui != null ? ui.getControl() : null;
    if (control != null && StringUtils.isNotBlank(control.getName())) {
      out.setControl(control.getName());
    }
    out.setProperties(new ArrayList<>(controlProperties(control)));
    if (ui != null) {
      out.setChoices(toChoiceCatalog(ui.getChoices()));
    }
    out.setDesignGaps(new ArrayList<>(controlPropertyDesignGaps()));
    return out;
  }

  private static void applyControlPropertyUpdates(
      PSDisplayMapping mapping, ContentTypeFieldControlProperties body) {
    PSUISet ui = mapping.getUISet();
    if (ui == null) {
      ui = new PSUISet();
      mapping.setUISet(ui);
    }
    List<ContentTypeControlProperty> properties = body.getProperties();
    PSControlRef control = ui.getControl();
    if (control == null) {
      if (!properties.isEmpty()) {
        throw new IllegalArgumentException("field has no display control");
      }
    } else {
      control.setParameters(toParamCollection(properties));
    }
    if (body.getChoices() != null) {
      ui.setChoices(fromChoiceCatalog(body.getChoices()));
    }
  }

  /**
   * Walk parent display mapper for control names and labels keyed by field ref.
   *
   * @return {@code true} when the display mapper was walked successfully; {@code false} when
   *     resolution failed (caller should surface a design gap).
   */
  private boolean mapControls(
      PSItemDefinition def,
      Map<String, String> map,
      Map<String, List<ContentTypeControlProperty>> controlPropsByField) {
    try {
      if (def == null || def.getContentEditor() == null) {
        return false;
      }
      PSContentEditorPipe pipe = (PSContentEditorPipe) def.getContentEditor().getPipe();
      if (pipe == null || pipe.getMapper() == null || pipe.getMapper().getUIDefinition() == null) {
        return false;
      }
      PSDisplayMapper dmapper = pipe.getMapper().getUIDefinition().getDisplayMapper();
      walkDisplayMapper(dmapper, map, controlPropsByField);
      return true;
    } catch (Exception e) {
      log.warn("Could not resolve display controls for {}: {}", def.getName(), e.getMessage(), e);
      return false;
    }
  }

  /**
   * Walk parent display mapper for control names and labels keyed by field ref.
   *
   * <p>Decomposed into per-entry helpers (issue #7885) to keep cognitive complexity
   * within limits; behavior is unchanged.
   */
  private void walkDisplayMapper(
      PSDisplayMapper dmapper,
      Map<String, String> map,
      Map<String, List<ContentTypeControlProperty>> controlPropsByField) {
    if (dmapper == null) {
      return;
    }
    for (Iterator<?> it = dmapper.iterator(); it.hasNext(); ) {
      Object o = it.next();
      if (!(o instanceof PSDisplayMapping entry)) {
        continue;
      }
      mapDisplayEntry(entry, map, controlPropsByField);
    }
  }

  /** Map one display-mapping row, then recurse into its nested mapper if present. */
  private void mapDisplayEntry(
      PSDisplayMapping entry,
      Map<String, String> map,
      Map<String, List<ContentTypeControlProperty>> controlPropsByField) {
    String fieldRef = entry.getFieldRef();
    if (StringUtils.isNotBlank(fieldRef)) {
      mapEntryControl(entry, fieldRef, map, controlPropsByField);
    }
    if (entry.getDisplayMapper() != null) {
      walkDisplayMapper(entry.getDisplayMapper(), map, controlPropsByField);
    }
  }

  /** Map the label and control of one row; no-op when the row carries no UI set. */
  private void mapEntryControl(
      PSDisplayMapping entry,
      String fieldRef,
      Map<String, String> map,
      Map<String, List<ContentTypeControlProperty>> controlPropsByField) {
    PSUISet ui = entry.getUISet();
    if (ui == null) {
      return;
    }
    mapEntryLabel(fieldRef, ui, map);
    if (StringUtils.isNotBlank(ui.getAccessKey())) {
      map.put(fieldRef + ":mnemonic", ui.getAccessKey().trim());
    }
    if (ui.getErrorLabel() != null && StringUtils.isNotBlank(ui.getErrorLabel().getText())) {
      map.put(fieldRef + ":errorLabel", ui.getErrorLabel().getText().trim());
    }
    mapEntryControlRef(fieldRef, ui, map, controlPropsByField);
  }

  /** Record the {@code <fieldRef>:label} entry when the UI set carries label text. */
  private static void mapEntryLabel(String fieldRef, PSUISet ui, Map<String, String> map) {
    if (ui.getLabel() == null) {
      return;
    }
    String text = ui.getLabel().getText();
    if (StringUtils.isBlank(text)) {
      return;
    }
    map.put(fieldRef + ":label", text);
  }

  /** Record the control name and its parameters when the UI set names a control. */
  private static void mapEntryControlRef(
      String fieldRef,
      PSUISet ui,
      Map<String, String> map,
      Map<String, List<ContentTypeControlProperty>> controlPropsByField) {
    PSControlRef control = ui.getControl();
    if (control == null || StringUtils.isBlank(control.getName())) {
      return;
    }
    map.put(fieldRef, control.getName());
    List<ContentTypeControlProperty> props = controlProperties(control);
    if (!props.isEmpty()) {
      controlPropsByField.put(fieldRef, props);
    }
  }

  /**
   * Gap-fill controls/labels for shared + system rows from their owning definitions (#7873).
   *
   * <p>The parent display mapper often carries shared/system rows with an access-key-only {@code
   * PSUISet} — e.g. FastForward {@code body}/{@code callout}, whose real {@code
   * sys_default_richtext_editor} control and {@code Body:}/{@code Callout:} labels live in the
   * shared-group mapper and are merged only by the legacy editor handler ({@code
   * PSContentEditorHandler}). Without this fill, GET detail reports a null control and a raw
   * field-name label, so the React editor classifies rich-text shared fields as plain single-line
   * text and shows raw XHTML.
   *
   * <p>Best-effort and lazy: no shared/system definition is loaded when no shared/system row has
   * a gap, and a load failure only warns (the parent-mapper values stand).
   */
  private void fillSharedAndSystemControlGaps(
      PSItemDefinition def, Map<String, String> controlByField, List<ContentTypeField> fields) {
    if (def == null || controlByField == null || fields == null) {
      return;
    }
    boolean needsShared = hasGapForOrigin(fields, "shared", controlByField);
    boolean needsSystem = hasGapForOrigin(fields, "system", controlByField);
    if (!needsShared && !needsSystem) {
      return;
    }
    String session = currentSession();
    String user = currentUser();
    PSContentEditorSharedDef sharedDef = needsShared ? loadSharedDef(session, user) : null;
    PSContentEditorSystemDef sysDef = needsSystem ? loadSystemDef(session, user) : null;
    if (sharedDef == null && sysDef == null) {
      return;
    }
    List<String> includedGroups = includedSharedGroupNames(def);
    for (ContentTypeField field : fields) {
      PSDisplayMapping mapping = gapMappingFor(field, sharedDef, sysDef, includedGroups);
      if (mapping == null || mapping.getUISet() == null) {
        continue;
      }
      applyGapMapping(field, mapping.getUISet(), controlByField);
    }
  }

  /** True when any row of the given origin still needs its control or parent-mapper label. */
  private static boolean hasGapForOrigin(
      List<ContentTypeField> fields, String origin, Map<String, String> controlByField) {
    return fields.stream().anyMatch(f -> isGapRow(f, origin, controlByField));
  }

  /** True when a shared/system row still needs its control or parent-mapper label. */
  private static boolean isGapRow(
      ContentTypeField field, String origin, Map<String, String> controlByField) {
    return field != null
        && origin.equals(field.getFieldType())
        && (StringUtils.isBlank(field.getControl())
            || !controlByField.containsKey(field.getName() + ":label"));
  }

  /** Best-effort shared-definition load for the gap-fill; null when unavailable. */
  private PSContentEditorSharedDef loadSharedDef(String session, String user) {
    try {
      return designSvc.loadContentEditorSharedDef(false, false, session, user);
    } catch (Exception e) {
      log.warn("Could not load shared editor definitions for control gap-fill: {}",
          e.getMessage());
      return null;
    }
  }

  /** Best-effort system-definition load for the gap-fill; null when unavailable. */
  private PSContentEditorSystemDef loadSystemDef(String session, String user) {
    try {
      return designSvc.loadContentEditorSystemDef(false, false, session, user);
    } catch (Exception e) {
      log.warn("Could not load system editor definition for control gap-fill: {}",
          e.getMessage());
      return null;
    }
  }

  /** Owning-definition mapping for a shared/system gap row; null when none applies. */
  private static PSDisplayMapping gapMappingFor(
      ContentTypeField field,
      PSContentEditorSharedDef sharedDef,
      PSContentEditorSystemDef sysDef,
      List<String> includedGroups) {
    if (field == null || StringUtils.isBlank(field.getName())) {
      return null;
    }
    if ("shared".equals(field.getFieldType()) && sharedDef != null) {
      return sharedMappingFor(sharedDef, field.getName(), includedGroups);
    }
    if ("system".equals(field.getFieldType()) && sysDef != null) {
      return findSystemFieldMapping(sysDef, field.getName());
    }
    return null;
  }

  /** Shared-group mapping by simple field name; null when the group or mapping is absent. */
  private static PSDisplayMapping sharedMappingFor(
      PSContentEditorSharedDef sharedDef, String fieldName, List<String> includedGroups) {
    PSSharedFieldGroup group;
    if (includedGroups == null || includedGroups.isEmpty()) {
      group = findSharedGroup(sharedDef, fieldName);
    } else {
      group = findIncludedSharedGroup(sharedDef, fieldName, includedGroups);
    }
    if (group == null) {
      return null;
    }
    String simple = PSContentTypeHelper.getSharedFieldName(fieldName)[0];
    return mappingFromSharedGroup(group, simple);
  }

  /**
   * First shared group that both defines the field and is included by the content type. The
   * legacy merge only resolves included groups, so an excluded group that happens to define the
   * same name must never win (Codex review on #7873).
   */
  private static PSSharedFieldGroup findIncludedSharedGroup(
      PSContentEditorSharedDef sharedDef, String fieldName, List<String> includedGroups) {
    String simple = PSContentTypeHelper.getSharedFieldName(fieldName)[0];
    Iterator<?> groups = sharedDef.getFieldGroups();
    if (groups == null) {
      return null;
    }
    while (groups.hasNext()) {
      Object o = groups.next();
      if (!(o instanceof PSSharedFieldGroup group)) {
        continue;
      }
      if (!containsIgnoreCase(includedGroups, group.getName())) {
        continue;
      }
      if (group.getFieldSet() != null && group.getFieldSet().findFieldByName(simple) != null) {
        return group;
      }
    }
    return null;
  }

  /** Shared-group names the content type includes; empty when unknown (mapper absent). */
  private static List<String> includedSharedGroupNames(PSItemDefinition def) {
    List<String> names = new ArrayList<>();
    try {
      if (def == null || def.getContentEditor() == null) {
        return names;
      }
      Object pipe = def.getContentEditor().getPipe();
      if (!(pipe instanceof PSContentEditorPipe cePipe) || cePipe.getMapper() == null) {
        return names;
      }
      Iterator<?> includes = cePipe.getMapper().getSharedFieldIncludes();
      if (includes == null) {
        return names;
      }
      while (includes.hasNext()) {
        Object o = includes.next();
        if (o != null && StringUtils.isNotBlank(o.toString())) {
          names.add(o.toString());
        }
      }
    } catch (RuntimeException e) {
      log.debug("Could not read shared-group includes: {}", e.getMessage());
    }
    return names;
  }

  /** Case-insensitive name lookup over a string list. */
  private static boolean containsIgnoreCase(List<String> names, String value) {
    if (names == null || value == null) {
      return false;
    }
    for (String name : names) {
      if (value.equalsIgnoreCase(name)) {
        return true;
      }
    }
    return false;
  }

  /** Copy a gap-fill control (+ params) and label onto the detail row. */
  private void applyGapMapping(
      ContentTypeField field, PSUISet ui, Map<String, String> controlByField) {
    if (StringUtils.isBlank(field.getControl())
        && ui.getControl() != null
        && StringUtils.isNotBlank(ui.getControl().getName())) {
      field.setControl(ui.getControl().getName().trim());
      setGapControlProperties(field, controlProperties(ui.getControl()));
    }
    if (!controlByField.containsKey(field.getName() + ":label")
        && ui.getLabel() != null
        && StringUtils.isNotBlank(ui.getLabel().getText())) {
      field.setLabel(ui.getLabel().getText().trim());
    }
    if (StringUtils.isBlank(field.getMnemonic()) && StringUtils.isNotBlank(ui.getAccessKey())) {
      field.setMnemonic(ui.getAccessKey().trim());
    }
    if (StringUtils.isBlank(field.getErrorLabel())
        && ui.getErrorLabel() != null
        && StringUtils.isNotBlank(ui.getErrorLabel().getText())) {
      field.setErrorLabel(ui.getErrorLabel().getText().trim());
    }
  }

  /** Copy gap-fill control params onto the detail row when the owning control defines any. */
  private static void setGapControlProperties(
      ContentTypeField field, List<ContentTypeControlProperty> props) {
    if (props.isEmpty()) {
      return;
    }
    field.setControlProperties(List.copyOf(props));
    List<String> names = new ArrayList<>(props.size());
    for (ContentTypeControlProperty prop : props) {
      if (prop != null && StringUtils.isNotBlank(prop.getName())) {
        names.add(prop.getName());
      }
    }
    field.setControlPropertyNames(names);
  }

  /**
   * PUT save requires a lock already held by this user. Does not acquire a lock.
   *
   * <p>Session equality is not compared against {@code KEY_JSESSIONID}: lock session ids may be the
   * clientId. A foreign session is rejected by {@code loadContentTypes(..., lock=true,
   * overrideLock=false)}.
   *
   * @throws ContentTypeDesignLockException when unlocked or locked by another user (HTTP 409)
   */
  /**
   * Validates a CD-01 rename target. Names must be non-blank, have no spaces or wildcards, and
   * use only characters allowed for content type names.
   */
  static String validateNewContentTypeName(String newName) {
    if (StringUtils.isBlank(newName)) {
      throw new IllegalArgumentException("name is required");
    }
    String trimmed = newName.trim();
    if (trimmed.indexOf('*') >= 0 || trimmed.indexOf('%') >= 0) {
      throw new IllegalArgumentException("Content type name must not contain wildcards");
    }
    for (int i = 0; i < trimmed.length(); i++) {
      if (Character.isWhitespace(trimmed.charAt(i))) {
        throw new IllegalArgumentException("Content type name must not contain spaces");
      }
    }
    Character invalid = PSStringUtils.validateContentTypeName(trimmed);
    if (invalid != null) {
      throw new IllegalArgumentException(
          "Content type name contains invalid character: " + invalid);
    }
    return trimmed;
  }

  /**
   * Case-insensitive uniqueness against the design catalog. The current type id is excluded so a
   * no-op or case-only rename of the same type is allowed.
   */
  private void requireUniqueContentTypeName(String newName, int currentTypeId) {
    List<IPSCatalogSummary> found = designSvc.findContentTypes("*");
    if (found == null) {
      return;
    }
    for (IPSCatalogSummary sum : found) {
      if (sum == null || !newName.equalsIgnoreCase(sum.getName())) {
        continue;
      }
      IPSGuid guid = sum.getGUID();
      int uuid = guid != null ? guid.getUUID() : -1;
      if (uuid != currentTypeId) {
        throw new IllegalArgumentException("Content type name already exists: " + newName);
      }
    }
  }

  private void requireHeldLock(IPSGuid ctGuid) {
    requireHeldLock(ctGuid, "Could not save content type");
  }

  private void requireHeldLock(IPSGuid ctGuid, String prefix) {
    if (systemDesign == null) {
      throw new IllegalStateException(prefix + "; design service unavailable");
    }
    List<PSObjectSummary> locked;
    try {
      locked = systemDesign.isLocked(Collections.singletonList(ctGuid), currentUser());
    } catch (PSErrorResultsException e) {
      if (isNotFoundError(e)) {
        throw new ContentTypeDesignLockException(prefix + "; design lock required", e);
      }
      if (hasLockError(e)) {
        String locker = firstLockLocker(e);
        throw new ContentTypeDesignLockException(
            locker != null ? prefix + "; locked by " + locker : prefix + "; design lock required",
            e);
      }
      throw new IllegalStateException(prefix + "; design service error", e);
    }
    PSObjectSummary summary =
        locked == null || locked.isEmpty() ? null : locked.get(0);
    if (summary == null || !summary.isLocked()) {
      throw new ContentTypeDesignLockException(prefix + "; design lock required");
    }
    String user = currentUser();
    PSObjectLockSummary info = summary.getLocked();
    if (!summary.isLockedBy(user)) {
      String locker = info != null ? info.getLocker() : null;
      throw new ContentTypeDesignLockException(
          locker != null ? prefix + "; locked by " + locker : prefix + "; design lock required");
    }
  }

  private PSItemDefinition reloadItemDef(String idOrName) {
    if (itemDefManager == null) {
      return null;
    }
    try {
      return resolveItemDef(idOrName);
    } catch (PSInvalidContentTypeException e) {
      log.debug("Content type not in item-def cache after save: {}", idOrName);
      return null;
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
      throw new WebApplicationException(
          "Admin role required to create, lock, unlock, save, rename, delete, or export content types",
          Response.Status.FORBIDDEN);
    }
    if (!allowed) {
      throw new WebApplicationException(
          "Admin role required to create, lock, unlock, save, rename, delete, or export content types",
          Response.Status.FORBIDDEN);
    }
  }

  /**
   * Case-insensitive uniqueness against the design catalog. Duplicate names are 409 so clients
   * can distinguish them from 400 invalid-name failures.
   */
  private void assertNameUnique(String name) {
    List<IPSCatalogSummary> existing = designSvc.findContentTypes("*");
    if (existing == null) {
      return;
    }
    for (IPSCatalogSummary summary : existing) {
      if (summary != null
          && name.equalsIgnoreCase(StringUtils.defaultString(summary.getName()))) {
        throw new WebApplicationException("Content type already exists: " + name, 409);
      }
    }
  }

  /**
   * Persist-time duplicate ({@code PSContentTypeHelper.validateUniqueName}) is 409, not 400/500.
   */
  private static RuntimeException mapCreateNameCollision(String name, IllegalArgumentException e) {
    if (isAlreadyExistsFailure(e)) {
      return new WebApplicationException("Content type already exists: " + name, 409);
    }
    return e;
  }

  private RuntimeException mapCreatePersistFailure(String name, Exception e, String fallback) {
    if (isAlreadyExistsFailure(e)) {
      return new WebApplicationException("Content type already exists: " + name, 409);
    }
    if (e instanceof PSErrorsException errors) {
      log.error("{} {}: {} errors={}", fallback, name, e.getMessage(), errors.getErrors(), e);
    } else {
      log.error("{} {}: {}", fallback, name, e.getMessage(), e);
    }
    return new IllegalStateException(fallback, e);
  }

  /** Design-WS unique-name failures use OBJECT_ALREADY_EXISTS ("… already exists."). */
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

  private static boolean containsWhitespace(String name) {
    for (int i = 0; i < name.length(); i++) {
      if (Character.isWhitespace(name.charAt(i))) {
        return true;
      }
    }
    return false;
  }

  private IPSAssemblyService requireAssemblyService() {
    if (assemblyService == null) {
      throw new IllegalStateException("Assembly service is not available");
    }
    return assemblyService;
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

  private static void requireSessionUserForLock() {
    if (StringUtils.isBlank(currentSession()) || StringUtils.isBlank(currentUser())) {
      throw new WebApplicationException(
          "Request session/user required for content type design session",
          Response.Status.FORBIDDEN);
    }
  }

  /**
   * Parse Workbench / REST-export {@code ItemDefData} design XML. Invalid or non-content-type XML
   * is 400 via {@link IllegalArgumentException}.
   */
  static PSItemDefinition parseDesignXml(String xml) {
    Element root = parseItemDefRoot(xml);
    try {
      PSItemDefinition parsed = new PSItemDefinition(root);
      if (StringUtils.isBlank(parsed.getName())) {
        throw new IllegalArgumentException("content-type design XML is missing name");
      }
      return parsed;
    } catch (IllegalArgumentException e) {
      throw e;
    } catch (PSUnknownNodeTypeException | RuntimeException e) {
      throw new IllegalArgumentException("invalid content-type design XML", e);
    }
  }

  /**
   * Apply exported design XML onto the newly created content type, keeping the type id / app name
   * assigned by {@code createContentTypes} so we never steal an existing object's identity or lock.
   */
  static void applyDesignXml(
      PSItemDefinition dest,
      String xml,
      int keepTypeId,
      String keepAppName,
      String keepEditorUrl,
      String name)
      throws PSUnknownNodeTypeException {
    if (dest == null) {
      throw new IllegalStateException("created content type is required");
    }
    Element root = parseItemDefRoot(xml);
    if (StringUtils.isNotBlank(keepAppName)) {
      root.setAttribute("appName", keepAppName);
    }
    rewriteImportIdentity(root, keepTypeId, keepEditorUrl, name);
    dest.fromXml(root, null, null);
  }

  private static Element parseItemDefRoot(String xml) {
    if (StringUtils.isBlank(xml)) {
      throw new IllegalArgumentException("content-type design XML is required");
    }
    String trimmed = xml.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      throw new IllegalArgumentException("expected content-type design XML");
    }
    Document doc;
    try (StringReader reader = new StringReader(trimmed)) {
      doc = PSXmlDocumentBuilder.createXmlDocument(reader, false);
    } catch (IOException | SAXException | RuntimeException e) {
      throw new IllegalArgumentException("invalid content-type design XML", e);
    }
    Element root = doc == null ? null : doc.getDocumentElement();
    if (root == null || !"ItemDefData".equals(root.getNodeName())) {
      throw new IllegalArgumentException("invalid content-type design XML");
    }
    return root;
  }

  /**
   * Remap summary / editor identity onto the GUID allocated by create so save uses the new lock,
   * not the source type's id.
   */
  static void rewriteImportIdentity(Element root, int typeId, String editorUrl, String name) {
    String id = String.valueOf(typeId);
    for (Node child = root.getFirstChild(); child != null; child = child.getNextSibling()) {
      if (!(child instanceof Element el)) {
        continue;
      }
      String nodeName = el.getNodeName();
      if ("PSXItemDefSummary".equals(nodeName)) {
        el.setAttribute("id", id);
        el.setAttribute("typeId", id);
        if (StringUtils.isNotBlank(name)) {
          el.setAttribute("name", name);
        }
        if (StringUtils.isNotBlank(editorUrl)) {
          el.setAttribute("editorUrl", editorUrl);
        }
      } else if ("PSXContentEditor".equals(nodeName)) {
        el.setAttribute("contentType", id);
      }
    }
  }

  /**
   * Resolve a content type GUID from uuid, guid string, or unique name via content design find.
   *
   * @return guid or {@code null} when not found
   */
  IPSGuid resolveContentTypeGuid(String idOrName) {
    if (StringUtils.isBlank(idOrName)) {
      return null;
    }
    if (StringUtils.isNumeric(idOrName)) {
      try {
        return new PSGuid(PSTypeEnum.NODEDEF, Long.parseLong(idOrName));
      } catch (NumberFormatException e) {
        throw new IllegalArgumentException("Invalid content type id: " + idOrName, e);
      }
    }
    if (idOrName.contains("-")) {
      try {
        PSGuid g = new PSGuid(idOrName);
        if (g.getType() == 0) {
          g = new PSGuid(PSTypeEnum.NODEDEF, g.getUUID());
        }
        return g;
      } catch (RuntimeException ignore) {
        // fall through to name lookup
      }
    }
    if (idOrName.indexOf('*') >= 0 || idOrName.indexOf('%') >= 0) {
      throw new IllegalArgumentException("Content type name must not contain wildcards");
    }
    List<IPSCatalogSummary> found = designSvc.findContentTypes(idOrName);
    if (found == null || found.isEmpty()) {
      return null;
    }
    for (IPSCatalogSummary sum : found) {
      if (sum != null
          && sum.getGUID() != null
          && (idOrName.equalsIgnoreCase(sum.getName())
              || idOrName.equalsIgnoreCase(sum.getLabel()))) {
        return sum.getGUID();
      }
    }
    return null;
  }

  /**
   * Resolve a guid and, for numeric/guid-string ids, confirm the content type exists (read-only
   * load) so unknown ids 404 instead of 409.
   */
  private IPSGuid resolveExistingContentTypeGuid(String idOrName) {
    IPSGuid guid = resolveContentTypeGuid(idOrName);
    if (guid == null) {
      return null;
    }
    if (StringUtils.isNumeric(idOrName) || idOrName.contains("-")) {
      if (!contentTypeGuidExists(guid)) {
        return null;
      }
    }
    return guid;
  }

  private boolean contentTypeGuidExists(IPSGuid guid) {
    try {
      List<PSItemDefinition> defs =
          designSvc.loadContentTypes(
              Collections.singletonList(guid), false, false, currentSession(), currentUser());
      return defs != null && !defs.isEmpty() && defs.get(0) != null;
    } catch (PSErrorResultsException e) {
      if (isNotFoundError(e)) {
        return false;
      }
      throw new IllegalStateException("Failed to resolve content type", e);
    }
  }

  private long remainingLockMinutes(IPSGuid ctGuid) {
    if (systemDesign == null || ctGuid == null) {
      return DESIGN_LOCK_MINUTES;
    }
    try {
      List<PSObjectSummary> locked =
          systemDesign.isLocked(Collections.singletonList(ctGuid), currentUser());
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

  private void throwLockOrNotFound(PSErrorResultsException e, String idOrName, boolean acquiring) {
    if (hasLockError(e)) {
      String locker = firstLockLocker(e);
      String verb = acquiring ? "acquire" : "release";
      String msg =
          locker != null
              ? "Could not " + verb + " design lock for content type; locked by " + locker
              : "Could not " + verb + " design lock for content type";
      throw new ContentTypeDesignLockException(msg, e);
    }
    if (isNotFoundError(e)) {
      return;
    }
    throw new IllegalStateException(
        "Failed to "
            + (acquiring ? "open" : "close")
            + " content type design session: "
            + idOrName,
        e);
  }

  /** Package-visible for unit tests. True when any collected error is a lock failure. */
  static boolean hasLockError(PSErrorResultsException e) {
    if (e == null || e.getErrors() == null) {
      return false;
    }
    for (Object err : e.getErrors().values()) {
      if (err instanceof PSLockErrorException) {
        return true;
      }
    }
    return false;
  }

  /**
   * Concatenate {@link PSErrorsException} error-map messages so REST 400/500 can surface the
   * design-save failure (PSSystemValidationException, extension interface, etc.) instead of a
   * bare SAVE_FAILED 500.
   */
  static String formatSaveErrors(PSErrorsException e) {
    if (e == null) {
      return "unknown error";
    }
    if (e.getErrors() == null || e.getErrors().isEmpty()) {
      return fallbackSaveErrorMessage(e);
    }
    List<String> parts = collectSaveErrorParts(e.getErrors().values());
    if (parts.isEmpty()) {
      return fallbackSaveErrorMessage(e);
    }
    return String.join("; ", parts);
  }

  /** Package-visible for unit tests. Fallback detail when no per-error message survives. */
  static String fallbackSaveErrorMessage(PSErrorsException e) {
    return StringUtils.isNotBlank(e.getMessage()) ? e.getMessage() : "unknown error";
  }

  /** Package-visible for unit tests. One trimmed message per error-map value, blanks dropped. */
  static List<String> collectSaveErrorParts(Collection<Object> errors) {
    List<String> parts = new ArrayList<>();
    for (Object err : errors) {
      String msg = formatSingleSaveError(err);
      if (StringUtils.isNotBlank(msg)) {
        parts.add(msg.trim());
      }
    }
    return parts;
  }

  /** Package-visible for unit tests. Best message for one error-map value, never blank. */
  static String formatSingleSaveError(Object err) {
    if (err instanceof PSErrorException pe) {
      String msg = pe.getErrorMessage();
      if (StringUtils.isBlank(msg)) {
        msg = pe.getMessage();
      }
      return StringUtils.isNotBlank(msg) ? msg.trim() : "";
    }
    if (err == null) {
      return "";
    }
    return String.valueOf(err).trim();
  }

  /**
   * True when a batched {@code saveContentTypes} SAVE_FAILED looks like a design validation /
   * extension-interface problem (HTTP 400) rather than an unexpected server failure (HTTP 500).
   */
  static boolean isValidationSaveFailure(PSErrorsException e) {
    String text = formatSaveErrors(e);
    if (StringUtils.isBlank(text)) {
      return false;
    }
    String lower = text.toLowerCase();
    return lower.contains("validation")
        || lower.contains("does not implement")
        || lower.contains("invalid extension")
        || lower.contains("pssystemvalidation")
        || lower.contains("psextensionexception")
        || lower.contains("extension type")
        || lower.contains("invalid_ext");
  }

  /**
   * True when a batched {@code deleteContentTypes} error is a dependents / in-use rejection rather
   * than an unexpected server failure.
   */
  static boolean isDeleteDependencyFailure(PSErrorsException e) {
    String text = formatSaveErrors(e);
    if (StringUtils.isBlank(text)) {
      return false;
    }
    String lower = text.toLowerCase();
    return lower.contains("depend") || lower.contains("in use") || lower.contains("in-use");
  }

  /** Map-keyed overload for {@code PSErrorsException} batched save errors. */
  static boolean hasLockError(Map<IPSGuid, Object> errors) {
    if (errors == null || errors.isEmpty()) {
      return false;
    }
    for (Object err : errors.values()) {
      if (err instanceof PSLockErrorException) {
        return true;
      }
    }
    return false;
  }

  /**
   * Package-visible for unit tests. First non-blank nested save-error message from a batched
   * {@code saveContentTypes} failure (for example the {@code SAVE_FAILED} root cause), so an
   * otherwise opaque save failure surfaces an actionable detail. Returns {@code null} when there
   * is no nested message.
   */
  static String firstSaveErrorMessage(Map<IPSGuid, Object> errors) {
    if (errors == null || errors.isEmpty()) {
      return null;
    }
    for (Object err : errors.values()) {
      String text = firstSaveErrorText(err);
      if (text != null) {
        return text;
      }
    }
    return null;
  }

  /** Package-visible for unit tests. First non-blank message for one batched save error. */
  static String firstSaveErrorText(Object err) {
    if (err instanceof Throwable t) {
      return StringUtils.isNotBlank(t.getMessage()) ? t.getMessage().trim() : null;
    }
    if (err == null) {
      return null;
    }
    String text = err.toString().trim();
    return text.isEmpty() ? null : text;
  }

  /**
   * Package-visible for unit tests. True when a batched save error reports the design lock as
   * missing — typed {@link PSLockErrorException}, or a {@link PSErrorException} whose message
   * contains "is not locked" (lowercase substring). Returns {@code false} for {@code null} or
   * unparseable inputs.
   */
  static boolean isNotLockedError(PSErrorsException e) {
    if (e == null || e.getErrors() == null) {
      return false;
    }
    for (Object err : e.getErrors().values()) {
      if (err instanceof PSLockErrorException) {
        return true;
      }
      if (err instanceof PSErrorException pe) {
        String msg = pe.getErrorMessage() != null ? pe.getErrorMessage() : pe.getMessage();
        if (StringUtils.containsIgnoreCase(msg, "is not locked")) {
          return true;
        }
      }
    }
    return false;
  }

  private ContentTypeDesignLockException lockConflict(Exception cause, String prefix) {
    String locker = firstLockLockerForMap(cause);
    if (locker != null) {
      return new ContentTypeDesignLockException(prefix + "; locked by " + locker, cause);
    }
    return new ContentTypeDesignLockException(prefix + "; design lock required", cause);
  }

  private static String firstLockLockerForMap(Exception e) {
    Map<IPSGuid, Object> errors = null;
    if (e instanceof PSErrorResultsException re && re.getErrors() != null) {
      errors = re.getErrors();
    } else if (e instanceof PSErrorsException se && se.getErrors() != null) {
      errors = se.getErrors();
    }
    if (errors == null) {
      return null;
    }
    for (Object err : errors.values()) {
      if (err instanceof PSLockErrorException lockErr
          && StringUtils.isNotBlank(lockErr.getLocker())) {
        return lockErr.getLocker();
      }
    }
    return null;
  }

  static String firstLockLocker(PSErrorResultsException e) {
    if (e == null || e.getErrors() == null) {
      return null;
    }
    for (Object err : e.getErrors().values()) {
      if (err instanceof PSLockErrorException lockErr
          && StringUtils.isNotBlank(lockErr.getLocker())) {
        return lockErr.getLocker();
      }
    }
    return null;
  }

  static boolean isNotFoundError(PSErrorResultsException e) {
    if (e == null || e.getErrors() == null || e.getErrors().isEmpty()) {
      return false;
    }
    if (hasLockError(e)) {
      return false;
    }
    for (Object err : e.getErrors().values()) {
      if (err != null && StringUtils.containsIgnoreCase(String.valueOf(err), "not found")) {
        return true;
      }
    }
    return false;
  }

  static ObjectLockSummary toLockSummary(String session, String user, long remainingMinutes) {
    ObjectLockSummary summary = new ObjectLockSummary();
    summary.setSession(session);
    summary.setLocker(user);
    summary.setRemainingTime(remainingMinutes);
    summary.setLockAcquiredTime(java.time.Instant.now().toString());
    return summary;
  }
}
