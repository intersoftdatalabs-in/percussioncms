// REFACTORED: CP-JAVA11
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
package com.percussion.pathmanagement.service.impl;

import static com.percussion.share.service.exception.PSParameterValidationUtils.validateParameters;

import com.intsof.percussioncms.auditlog.AuditOutcome;
import com.percussion.services.audit.PSSystemAuditLogger;
import com.percussion.i18n.ui.PSI18NTranslationKeyValues;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.pathmanagement.data.PSDeleteFolderCriteria;
import com.percussion.pathmanagement.data.PSFolderAllowedSitesCatalog;
import com.percussion.pathmanagement.data.PSFolderCommunityCatalog;
import com.percussion.pathmanagement.data.PSFolderDisplayFormatCatalog;
import com.percussion.pathmanagement.data.PSFolderLocaleCatalog;
import com.percussion.pathmanagement.data.PSFolderPermission;
import com.percussion.pathmanagement.data.PSFolderProperties;
import com.percussion.pathmanagement.data.PSFolderWorkflowCatalog;
import com.percussion.pathmanagement.data.PSItemByWfStateRequest;
import com.percussion.pathmanagement.data.PSMoveFolderItem;
import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.pathmanagement.data.PSPathItemList;
import com.percussion.pathmanagement.data.PSRenameFolderItem;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.security.PSOperationContext;
import com.percussion.security.SecureStringUtils;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.server.PSServer;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.servlets.PSSecurityFilter;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.dao.impl.FolderAllowedSitesCatalogRules;
import com.percussion.share.dao.impl.FolderDisplayFormatCatalogRules;
import com.percussion.share.dao.impl.FolderLocaleCatalogRules;
import com.percussion.share.data.IPSItemSummary;
import com.percussion.share.data.PSItemProperties;
import com.percussion.share.data.PSItemPropertiesList;
import com.percussion.share.data.PSNoContent;
import com.percussion.share.data.PSPagedItemList;
import com.percussion.share.rx.PSLegacyExtensionUtils;
import com.percussion.share.service.IPSDataService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.PSSiteCopyUtils;
import com.percussion.share.service.exception.PSBeanValidationException;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.exception.PSParametersValidationException;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.ui.service.IPSUiService;
import com.percussion.ui.service.impl.PSCm1ListViewHelper;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.publishing.IPSPublishingWs;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.List;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.ApplicationContext;
import org.springframework.context.ApplicationContextAware;

/**
 * The unified path service loader will delegate to other path services.
 *
 * @author adamgent
 * @see PSDispatchingPathService
 */
@Path("/path")
public class PSPathService extends PSDispatchingPathService
    implements IPSPathService, ApplicationContextAware, InitializingBean {


  private final IPSFolderHelper folderHelper;

  private final IPSPublishingWs publishingWs;

  private final IPSIdMapper idMapper;

  private final IPSRecycleService recycleService;

  private PSPathOptions pathOptions;
  private ApplicationContext applicationContext;

  @Autowired
  public PSPathService(
      IPSFolderHelper folderHelper,
      IPSPublishingWs publishingWs,
      IPSIdMapper idMapper,
      IPSUiService uiService,
      IPSUserService userService,
      @Qualifier("cm1ListViewHelper") PSCm1ListViewHelper listViewHelper,
      IPSRecycleService recycleService) {
    super(uiService, userService, listViewHelper, recycleService, folderHelper);
    this.folderHelper = folderHelper;
    this.publishingWs = publishingWs;
    this.idMapper = idMapper;
    this.recycleService = recycleService;

    // hold instance for static access
    pathOptions = new PSPathOptions();
  }

  @Override
  @GET
  @Path("/item/{path:.*}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSPathItem find(@PathParam("path") String path)
      throws PSPathNotFoundServiceException, PSPathServiceException {
    try {
      if (!SecureStringUtils.isValidCMSPathString(path, PSOperationContext.SEARCH)) {
        throw new PSPathServiceException("Invalid path.");
      }
      log.debug("Attempting to find item for path: {}", path);
      var item = super.find(path);
      return folderHelper.setFolderAccessLevel(item);
    } catch (PSDataServiceException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new PSPathServiceException(e);
    } catch (PSNotFoundException e) {
      throw new PSPathNotFoundServiceException(e);
    }
  }

  @GET
  @Path("/item/id/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSPathItem findById(@PathParam("id") String id)
      throws PSPathServiceException, PSParametersValidationException {
    try {
      String guid = PSLegacyExtensionUtils.getGUID(id);
      if (!SecureStringUtils.isValidGuidId(guid)) throw new PSPathServiceException("Invalid id.");

      return folderHelper.findItemById(guid);
    } catch (PSParametersValidationException pve) {
      log.debug(pve.getMessage(), pve);
      throw pve;
    } catch (IPSDataService.DataServiceLoadException
        | PSValidationException
        | PSNotFoundException e) {
      log.error("Error: {} Id: {}", e.getMessage(), id);
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new PSPathServiceException(e);
    }
  }

  @Override
  @GET
  @Path("/itemProperties/{path:.*}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSItemProperties findItemProperties(@PathParam("path") String path)
      throws PSPathServiceException {
    try {
      if (!SecureStringUtils.isValidCMSPathString(path, PSOperationContext.SEARCH))
        throw new PSPathServiceException("Invalid path.");

      log.debug("Attempting to find item properties for path: {}", path);
      return super.findItemProperties(path);
    } catch (PSPathServiceException pse) {
      log.debug(pse.getMessage(), pse);
      throw pse;
    } catch (PSDataServiceException e) {
      log.error("Error: {} Path: {}", e.getMessage(), path);
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new PSPathServiceException(e);
    }
  }

  @GET
  @Path("/folderProperties/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSFolderProperties findFolderProperties(@PathParam("id") String id)
      throws PSPathServiceException {
    try {
      if (!SecureStringUtils.isValidGuidId(id)) {
        throw new PSPathServiceException("Invalid id.");
      }
      return folderHelper.findFolderProperties(id);
    } catch (PSValidationException e) {
      log.error("Error: {} Id: {}", PSExceptionUtils.getMessageForLog(e), id);
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      if (isMissingFolderValidation(e)) {
        throw new WebApplicationException("Folder not found", Response.Status.NOT_FOUND);
      }
      throw new PSPathServiceException(e);
    }
  }

  /**
   * Workflow id and name catalog for Explorer folder assignment (#5104). Not the content-type
   * allow-list used by item Set workflow.
   */
  @GET
  @Path("/folderWorkflowCatalog")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSFolderWorkflowCatalog folderWorkflowCatalog() {
    PSFolderWorkflowCatalog catalog = folderHelper.listFolderWorkflowCatalog();
    return catalog == null ? new PSFolderWorkflowCatalog() : catalog;
  }

  /**
   * Community id and name catalog for Explorer folder assignment (#5105). Not the item allow-list
   * used by Set community on a page or asset.
   */
  @GET
  @Path("/folderCommunityCatalog")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSFolderCommunityCatalog folderCommunityCatalog() {
    PSFolderCommunityCatalog catalog = folderHelper.listFolderCommunityCatalog();
    return catalog == null ? new PSFolderCommunityCatalog() : catalog;
  }

  /**
   * Locale code and name catalog for Explorer folder assignment (#5106). Not an item translation
   * variant list and not a free-text Folder Security locale.
   */
  @GET
  @Path("/folderLocaleCatalog")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSFolderLocaleCatalog folderLocaleCatalog() {
    PSFolderLocaleCatalog catalog = folderHelper.listFolderLocaleCatalog();
    return catalog == null ? new PSFolderLocaleCatalog() : catalog;
  }

  /**
   * Display-format id and name catalog for Explorer folder assignment (#5131). The id is what
   * {@code sys_displayformat} stores. Not the list-column chooser and not a page or asset format.
   */
  @GET
  @Path("/folderDisplayFormatCatalog")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSFolderDisplayFormatCatalog folderDisplayFormatCatalog() {
    PSFolderDisplayFormatCatalog catalog = folderHelper.listFolderDisplayFormatCatalog();
    return catalog == null ? new PSFolderDisplayFormatCatalog() : catalog;
  }

  /**
   * Publish site id and name catalog for Explorer folder assignment (#5132). Ids are what {@code
   * sys_allowed_sites} stores. Not an item publish target and not a site name.
   */
  @GET
  @Path("/folderAllowedSitesCatalog")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSFolderAllowedSitesCatalog folderAllowedSitesCatalog() {
    PSFolderAllowedSitesCatalog catalog = folderHelper.listFolderAllowedSitesCatalog();
    return catalog == null ? new PSFolderAllowedSitesCatalog() : catalog;
  }

  @POST
  @Path("/saveFolderProperties")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSNoContent saveFolderProperties(PSFolderProperties props) throws PSValidationException {
    // Validate body/id *before* idMapper.getGuid — a missing Jackson root wrap
    // (UNWRAP_ROOT_VALUE) or flat null id previously became
    // Validate.notNull → "The validated object is null" (#2749).
    if (props == null || StringUtils.isBlank(props.getId())) {
      validateParameters("saveFolderProperties")
          .rejectIfNull("folderProps", props)
          .rejectIfBlank("id", props == null ? null : props.getId())
          .throwIfInvalid();
    }

    PSFolderProperties existing;
    try {
      existing = folderHelper.findFolderProperties(props.getId());
    } catch (PSValidationException e) {
      if (isMissingFolderValidation(e)) {
        throw new WebApplicationException("Folder not found", Response.Status.NOT_FOUND);
      }
      throw e;
    } catch (RuntimeException e) {
      String msg = e.getMessage();
      if (msg != null && msg.toLowerCase().contains("cannot find folder")) {
        throw new WebApplicationException("Folder not found", Response.Status.NOT_FOUND);
      }
      throw e;
    }

    if (!folderHelper.hasFolderPermission(props.getId(), PSFolderPermission.Access.ADMIN)) {
      throw new WebApplicationException(
          "Not authorized to save folder ACL", Response.Status.FORBIDDEN);
    }

    // workflowId <= 0 leaves the stored workflow alone (including the clear sentinel). A positive
    // id that is not in the catalog must not be written (#5104).
    if (props.getWorkflowId() > 0
        && !folderHelper.isAssignableFolderWorkflow(props.getWorkflowId())) {
      throw new WebApplicationException(
          "Workflow is not in the folder workflow catalog", Response.Status.BAD_REQUEST);
    }

    // communityId <= 0 leaves callers that omit a community alone. A positive id that is not in
    // the folder community catalog must not be written (#5105).
    if (props.getCommunityId() > 0
        && !folderHelper.isAssignableFolderCommunity(props.getCommunityId())) {
      throw new WebApplicationException(
          "Community is not in the folder community catalog", Response.Status.BAD_REQUEST);
    }

    // A blank locale leaves the stored locale alone. A different non-blank code that is not in
    // the folder locale catalog must not be written (#5106). Unchanged codes (including case)
    // stay valid for workflow and community saves that resend the current locale.
    if (StringUtils.isNotBlank(props.getLocale())
        && !FolderLocaleCatalogRules.sameCode(
            existing == null ? null : existing.getLocale(), props.getLocale())
        && !folderHelper.isAssignableFolderLocale(props.getLocale())) {
      throw new WebApplicationException(
          "Locale is not in the folder locale catalog", Response.Status.BAD_REQUEST);
    }

    // A blank, zero, or negative display-format id leaves the stored id alone. A name is not an
    // id. A different positive id that is not in the catalog must not be written (#5131). The
    // same id (including leading zeros) stays valid for other property saves.
    FolderDisplayFormatCatalogRules.ParsedId requestedFormat =
        FolderDisplayFormatCatalogRules.parseId(props.getDisplayFormatId());
    if (requestedFormat.kind() == FolderDisplayFormatCatalogRules.IdKind.INVALID) {
      throw new WebApplicationException(
          "Display format id is not a catalog id", Response.Status.BAD_REQUEST);
    }
    if (requestedFormat.kind() == FolderDisplayFormatCatalogRules.IdKind.POSITIVE
        && !FolderDisplayFormatCatalogRules.sameId(
            existing == null ? null : existing.getDisplayFormatId(), props.getDisplayFormatId())
        && !folderHelper.isAssignableFolderDisplayFormat(requestedFormat.canonical())) {
      throw new WebApplicationException(
          "Display format is not in the folder display format catalog",
          Response.Status.BAD_REQUEST);
    }

    // Null leaves sys_allowed_sites alone (other property saves). Empty clears it so assets may
    // publish to all sites. A different list must be catalog site ids. The same set, including a
    // reordered or zero-padded resend, stays valid (#5132).
    if (props.getAllowedSites() != null) {
      FolderAllowedSitesCatalogRules.Parsed requestedSites =
          FolderAllowedSitesCatalogRules.parse(props.getAllowedSites());
      String existingSites = existing == null ? null : existing.getAllowedSites();
      if (requestedSites.kind() == FolderAllowedSitesCatalogRules.Kind.INVALID
          && !FolderAllowedSitesCatalogRules.sameRaw(props.getAllowedSites(), existingSites)) {
        throw new WebApplicationException(
            "Allowed publish sites are not a list of site ids", Response.Status.BAD_REQUEST);
      }
      if (requestedSites.kind() == FolderAllowedSitesCatalogRules.Kind.LIST
          && !FolderAllowedSitesCatalogRules.sameList(requestedSites.canonical(), existingSites)
          && !folderHelper.isAssignableFolderAllowedSites(requestedSites.canonical())) {
        throw new WebApplicationException(
            "Allowed publish site is not in the folder allowed sites catalog",
            Response.Status.BAD_REQUEST);
      }
      if (requestedSites.kind() == FolderAllowedSitesCatalogRules.Kind.LIST
          && !FolderAllowedSitesCatalogRules.sameList(requestedSites.canonical(), existingSites)) {
        props.setAllowedSites(requestedSites.canonical());
      }
      if (requestedSites.kind() == FolderAllowedSitesCatalogRules.Kind.CLEAR) {
        props.setAllowedSites("");
      }
    }

    List<IPSSite> sites = publishingWs.getItemSites(idMapper.getGuid(props.getId()));
    if ((sites != null) && (!sites.isEmpty())) {
      PSSiteCopyUtils.throwCopySiteMessageIfNotAllowed(
          sites.get(0).getName(),
          "saveFolderProperties",
          PSI18NTranslationKeyValues.getInstance()
              .getTranslationValue(
                  PSSiteCopyUtils.class.getName()
                      + PSSiteCopyUtils.CAN_NOT_UPDATE_FOLDER_PROPERTIES));
    }
    try {
      folderHelper.saveFolderProperties(props);
    } catch (PSValidationException e) {
      if (isMissingFolderValidation(e)) {
        throw new WebApplicationException("Folder not found", Response.Status.NOT_FOUND);
      }
      throw e;
    }
    return new PSNoContent("saveFolderProperties");
  }

  /** Missing folder id is HTTP 404, not a 400 validation success-path (#4672). */
  static boolean isMissingFolderValidation(PSValidationException e) {
    if (e == null) {
      return false;
    }
    if (messageLooksLikeMissingFolder(e.getMessage())) {
      return true;
    }
    if (e.getValidationErrors() == null) {
      return false;
    }
    if (e.getValidationErrors().getGlobalError() != null) {
      String def = e.getValidationErrors().getGlobalError().getDefaultMessage();
      if (messageLooksLikeMissingFolder(def)) {
        return true;
      }
    }
    if (e.getValidationErrors().getFieldErrors() != null) {
      for (var fe : e.getValidationErrors().getFieldErrors()) {
        if (fe != null && messageLooksLikeMissingFolder(fe.getDefaultMessage())) {
          return true;
        }
      }
    }
    return false;
  }

  static boolean messageLooksLikeMissingFolder(String msg) {
    if (msg == null) {
      return false;
    }
    String lower = msg.toLowerCase();
    return lower.contains("cannot find folder")
        || lower.contains("cannot find its parent folder")
        || lower.contains("invalid.folder.id");
  }

  /**
   * It returns a list of children for the specified path. It allows to paginate results also.
   * 'startIndex' and 'maxResults' are used to ask for a particular page of data. 'child' and
   * 'maxResults' are used to return the page of data where 'child' is contained.
   *
   * <p>According to the given parameters, different functions are called, in this order:
   *
   * <ul>
   *   <li>If 'child' and 'maxResults' are not null, then those two parameters are used to look for
   *       a page containing the 'child' entry.
   *   <li>If 'startIndex' is not null, then it's used to look for the page starting with that
   *       entry. If 'maxResults' was specified, then the page will have, at maximum, 'maxResults'
   *       entries. If it wasn't, all entries starting from 'startIndex' are returned.
   *   <li>In this case, no paging is done. All children for the specified path are returned.
   * </ul>
   *
   * @param path The path to look for its children.
   * @param startIndex The starting index. It can be <code>null</code>, in that case it won't be
   *     used.
   * @param maxResults The maximum amount of results. It can be <code>null</code>, in that case it
   *     won't be used.
   * @param sortColumn The column name to sort the path items by. For example: sys_title,
   *     sys_contentcreatedby. See {@link PSCm1ListViewHelper} for all supported column names. May
   *     be empty <code>null</code> or empty, in that case no sorting is done (both sortColumn and
   *     sortOrder are necessary to carry out any sorting).
   * @param sortOrder The order to sort the path items by. It accepts two possible values: 'asc'
   *     (ascendant) and 'desc' (descendant); case is ignored. May be empty <code>null</code> or
   *     empty, in that case no sorting is done (both sortColumn and sortOrder are necessary to
   *     carry out any sorting).
   * @param child The child name to look for, for example: page1. It can be <code>null</code>, in
   *     that case it won't be used.
   * @param displayFormatId The display format id to use to format the results, may be <code>null
   *     </code>.
   * @param category Optional category to filter the resulting items by, the string value of one or
   *     more of the {@link IPSItemSummary.Category} values, may be <code>null</code>,
   *     comma-separated list if multiple are supplied. Only used if startIndex is supplied.
   * @param type Optional type to filter the resulting items by, one or more of the possible values
   *     returned by {@link IPSItemSummary#getType()}, may be <code>null</code>, comma-separated
   *     list if multiple are supplied. Only used if startIndex is supplied.
   * @param mustExist Optional. Set to true to require the path to be valid and existing.
   * @return An @{link PSPagedItemList} with information about a {@link PSPathItem} (specified, like
   *     a list of children for a specified page of data and the total count of items that it has.
   *     The child item will be present, if found, in the children list. If not found, the first
   *     page is returned. Never <code>null</code>. Child items will not have valid settings for
   *     {@link PSPathItem#hasFolderChildren()}, {@link PSPathItem#hasItemChildren()}, and {@link
   *     PSPathItem#hasSectionChildren()} - they will all return <code>false</code> irrespective of
   *     actual data.
   * @throws PSPathNotFoundServiceException
   * @throws PSPathServiceException
   */
  @GET
  @Path("/paginatedFolder/{path:.*}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSPagedItemList findChildren(
      @PathParam("path") String path,
      @QueryParam("startIndex") Integer startIndex,
      @QueryParam("maxResults") Integer maxResults,
      @QueryParam("sortColumn") String sortColumn,
      @QueryParam("sortOrder") String sortOrder,
      @QueryParam("child") String child,
      @QueryParam("displayFormatId") Integer displayFormatId,
      @QueryParam("category") String category,
      @QueryParam("type") String type,
      @QueryParam("mustExist") boolean mustExist)
      throws PSPathNotFoundServiceException, PSPathServiceException {

    try {
      if (!SecureStringUtils.isValidCMSPathString(path, PSOperationContext.SEARCH)) {
        log.warn("Invalid path provided: {}", path);
        throw new PSPathServiceException("Invalid path provided");
      }

      log.debug("Attempting to find children for path: {}", path);
      log.debug(
          "Parameters set for find children: startIndex={}; maxResults={}; child={}",
          startIndex,
          maxResults,
          child);

      PSPathItem psPathItem;

      // CMS-5620 - Handle file not there.
      if (mustExist) {
        try {
          psPathItem = find(path);
        } catch (Exception e) {
          throw new WebApplicationException(e, 404);
        }
        if (psPathItem == null) {
          throw new WebApplicationException("Folder not found.", 404);
        }
      }

      /*
       * Depending on the parameters sent by the client, call different methods in
       * the super class.
       */
      PSPagedItemList extendedPathItem = null;
      if (child != null && maxResults != null)
        extendedPathItem = super.findChildren(path, maxResults, child, displayFormatId);
      else if (startIndex != null)
        extendedPathItem =
            super.findChildren(
                path,
                startIndex,
                maxResults,
                displayFormatId,
                sortColumn,
                sortOrder,
                category,
                type);
      else {
        List<PSPathItem> allItems =
            super.findChildren(path, displayFormatId, sortColumn, sortOrder);
        extendedPathItem = new PSPagedItemList(allItems, allItems.size(), 1);
      }

      extendedPathItem.setChildrenInPage(
          folderHelper.setFolderAccessLevel(extendedPathItem.getChildrenInPage()));

      return extendedPathItem;
    } catch (PSDataServiceException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new PSPathServiceException(e);
    }
  }

  /**
   * Internal + polymorphic {@link IPSPathService#findChildren(String)}: validates path, enables
   * child-type checks, and returns a {@link PSPathItemList}. REST exposes the same list via {@link
   * #findFolderPathChildren(String)} as Jackson JSON ({@code {"PathItem":[...]}}) so non-empty Sites
   * listings avoid JAXB IllegalAnnotationExceptions on bare List returns (#2989).
   */
  @Override
  public List<PSPathItem> findChildren(String path) throws PSPathServiceException {
    try {
      if (!SecureStringUtils.isValidCMSPathString(path, PSOperationContext.SEARCH))
        throw new PSPathServiceException("Invalid path.");

      PSPathOptions.setShouldCheckChildTypes(true);
      return new PSPathItemList(
          findChildren(path, null, null, null, null, null, null, null, null, false)
              .getChildrenInPage());
    } catch (PSPathServiceException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    } finally {
      PSPathOptions.setShouldCheckChildTypes(false);
    }
  }

  /**
   * REST path/folder children. Delegates to {@link #findChildren(String)} then wraps as
   * {@code Response} with explicit JSON so Jackson writes {@code {"PathItem":[...]}}.
   */
  @GET
  @Path("/folder/{path:.*}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public jakarta.ws.rs.core.Response findFolderPathChildren(@PathParam("path") String path)
      throws PSPathServiceException {
    return jakarta.ws.rs.core.Response.ok(findChildren(path))
        .type(MediaType.APPLICATION_JSON)
        .build();
  }

  @GET
  @Path("/childFolders/{path:.*}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public jakarta.ws.rs.core.Response findChildFolders(@PathParam("path") String path)
      throws PSPathServiceException {
    try {
      if (!SecureStringUtils.isValidCMSPathString(path, PSOperationContext.SEARCH))
        throw new PSPathServiceException("Invalid path.");

      PSPathOptions.setFolderChildrenOnly(true);
      return jakarta.ws.rs.core.Response.ok(findChildren(path))
          .type(MediaType.APPLICATION_JSON)
          .build();
    } catch (PSPathServiceException e) {
      throw e;
    } finally {
      PSPathOptions.setFolderChildrenOnly(false);
    }
  }

  @Override
  @GET
  @Path("/addFolder/{path:.*}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSPathItem addFolder(@PathParam("path") String path)
      throws PSValidationException, WebApplicationException, PSPathServiceException {
    try {
      if (!SecureStringUtils.isValidCMSPathString(path, PSOperationContext.EDIT))
        throw new PSPathServiceException("Invalid path.");

      log.debug("Attempting to add folder: {}", path);
      PSPathItem folder = super.addFolder(path);
      return folderHelper.setFolderAccessLevel(folder);
    } catch (PSPathServiceException
        | IPSDataService.DataServiceNotFoundException
        | IPSDataService.DataServiceLoadException
        | PSNotFoundException e) {
      log.error("Path: {} Error: {}", path, e.getMessage());
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new PSPathServiceException(e);
    }
  }

  @Override
  @GET
  @Path("/addNewFolder/{path:.*}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSPathItem addNewFolder(@PathParam("path") String path) throws PSPathServiceException {
    try {
      if (!SecureStringUtils.isValidCMSPathString(path, PSOperationContext.CREATE)) {
        throw new PSPathServiceException("Invalid path");
      }

      log.debug("Attempting to add new folder to: {}", path);
      PSPathItem folder = super.addNewFolder(path);
      return folderHelper.setFolderAccessLevel(folder);
    } catch (PSPathServiceException | PSDataServiceException | PSNotFoundException e) {
      log.error("Path: {} Error: {}", path, e.getMessage());
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new PSPathServiceException(e);
    }
  }

  @Override
  @POST
  @Path("/renameFolder")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSPathItem renameFolder(PSRenameFolderItem item)
      throws PSPathNotFoundServiceException, PSPathServiceException, PSBeanValidationException {

    try {
      log.debug("Attempting to rename folder: {} to: {}", item.getPath(), item.getName());
      PSSiteCopyUtils.throwCopySiteMessageIfNotAllowed(
          getSiteNameFromFolderPath(item.getPath()),
          "renameFolder",
          PSSiteCopyUtils.CAN_NOT_EDIT_FOLDER_NAME);
      PSPathItem folder = super.renameFolder(item);
      return folderHelper.setFolderAccessLevel(folder);
    } catch (PSBeanValidationException bve) {
      throw bve;
    } catch (PSDataServiceException | PSNotFoundException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage());
    }
  }

  @Override
  @POST
  @Path("/moveItem")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSNoContent moveItem(PSMoveFolderItem request) {
    try {
      PSSiteCopyUtils.throwCopySiteMessageIfNotAllowed(
          getSiteNameFromFolderPath(request.getItemPath()),
          "moveItem",
          PSSiteCopyUtils.CAN_NOT_MOVE_FOLDER);
      stripLeadingSlashForPaths(request);
      return super.moveItem(request);
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSPathServiceException
        | PSDataServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | PSErrorException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      if (isMoveConflictException(e)) {
        throw new WebApplicationException(e.getMessage(), Response.Status.CONFLICT);
      }
      throw new WebApplicationException(e.getMessage());
    }
  }

  private static boolean isMoveConflictException(Throwable error) {
    Throwable t = error;
    for (int i = 0; t != null && i < 16; i++) {
      String msg = t.getMessage();
      if (msg != null && msg.toLowerCase().contains("already exists")) {
        return true;
      }
      Throwable next = t.getCause();
      if (next == t) {
        break;
      }
      t = next;
    }
    return false;
  }

  @GET
  @Path("/lastExisting/{path:.*}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML, MediaType.TEXT_PLAIN})
  public String findLastExistingPath(@PathParam("path") String path) throws PSPathServiceException {

    if (!SecureStringUtils.isValidCMSPathString(path, PSOperationContext.SEARCH))
      throw new PSPathServiceException("Invalid path.");

    log.debug("Attempting to find last existing path: {}", path);
    return super.findLastExistingPath(path);
  }

  @GET
  @Path("/validate/{path:.*}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML, MediaType.TEXT_PLAIN})
  public String validateEnteredPath(@PathParam("path") String path) throws PSPathServiceException {

    if (!SecureStringUtils.isValidCMSPathString(path, PSOperationContext.SEARCH))
      throw new PSPathServiceException("Invalid path.");

    log.debug("Attempting to find existing path: {}", path);
    try {
      return super.validateEnteredPath(path);
    } catch (PSPathServiceException pse) {
      log.debug(pse.getMessage(), pse);
      throw pse;
    }
  }

  @GET
  @Path("/getAssetPaginationConfig")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML, MediaType.TEXT_PLAIN})
  public String getAssetPaginationConfig() {
    return PSServer.getProperty("enablePagination", "false");
  }

  /**
   * Deletes a folder accordingly as specified by a given {@link PSDeleteFolderCriteria}.
   *
   * @param criteria never <code>null</code>.
   * @return the number of items cannot be deleted in String format.
   * @throws PSPathServiceException If the folder could not be deleted or other system failure.
   */
  @POST
  @Path("/deleteFolder")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML, MediaType.TEXT_PLAIN})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public String deleteFolderService(PSDeleteFolderCriteria criteria)
      throws PSValidationException,
          PSPathServiceException,
          PSDataServiceException,
          PSNotFoundException {
    if (log.isDebugEnabled()) log.debug("Attempting to delete folder: " + criteria.getPath());

    String currentUser = (String) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_USER);
    log.info(criteria.getPath() + " has been deleted by: " + currentUser);

    // CMS-7920 : finding item to get its type for next check.
    PSPathItem item = super.find(criteria.getPath());

    // CMS-7920 : The system folder delete was failing as they are file system files.
    // Applied this check to not to send system folders to recycle bin.
    if (item != null
        && item.getType() != null
        && !item.getType().equalsIgnoreCase(IPSPathService.FOLDER_TYPE_FILESYSTEM)) {
      int iGuid = 0;
      if (!criteria.getGuid().isEmpty()) {
        iGuid = idMapper.getContentId(criteria.getGuid());
      }

      PSSiteCopyUtils.throwCopySiteMessageIfNotAllowed(
          getSiteNameFromFolderPath(criteria.getPath()),
          "deleteFolderService",
          PSSiteCopyUtils.CAN_NOT_DELETE_FOLDER);
      try {
        var current = PSSecurityFilter.getCurrentRequest();
        var servletRequest = current != null ? current.getServletRequest() : null;
        PSSystemAuditLogger.contentDelete(
            servletRequest,
            AuditOutcome.SUCCESS,
            criteria.getGuid(),
            String.valueOf(iGuid),
            criteria.getPath());
      } catch (Exception auditEx) {
        // audit must not mask primary path delete
      }
    }

    return String.valueOf(super.deleteFolder(criteria));
  }

  @PUT
  @Path("/restoreFolder/{id}")
  @Override
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSNoContent restoreFolder(
      @PathParam("id") String id, @QueryParam("targetFolderPath") String targetFolderPath)
      throws PSPathServiceException {

    if (!SecureStringUtils.isValidGuidId(id)) throw new PSPathServiceException("Invalid id.");

    if (targetFolderPath != null
        && !targetFolderPath.trim().isEmpty()
        && !SecureStringUtils.isValidCMSPathString(
            targetFolderPath.trim(), PSOperationContext.READ)) {
      throw new PSPathServiceException("Invalid target folder path.");
    }

    return super.restoreFolder(id, targetFolderPath);
  }

  @Override
  public PSNoContent restoreFolder(String id) throws PSPathServiceException {
    if (!SecureStringUtils.isValidGuidId(id)) throw new PSPathServiceException("Invalid id.");

    // Super (dispatching) single-arg restore; routing through the two-arg REST
    // overload here would recurse via the dispatcher's blank-target delegation.
    return super.restoreFolder(id);
  }

  @Override
  @GET
  @Path("/validateFolderDelete/{path:.*}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML, MediaType.TEXT_PLAIN})
  public String validateFolderDelete(@PathParam("path") String path)
      throws PSValidationException, PSPathNotFoundServiceException, PSPathServiceException {
    try {
      if (!SecureStringUtils.isValidCMSPathString(path, PSOperationContext.DELETE))
        throw new PSPathServiceException("Invalid path.");

      log.debug("Attempting to validate folder: {} for delete", path);
      return super.validateFolderDelete(path);
    } catch (IPSDataService.DataServiceNotFoundException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | IPSDataService.DataServiceLoadException
        | PSNotFoundException e) {
      throw new PSPathServiceException(e);
    }
  }

  @Override
  @POST
  @Path("/item/wfState")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public List<PSItemProperties> findItemProperties(PSItemByWfStateRequest request)
      throws PSValidationException, WebApplicationException, PSPathServiceException {
    try {
      log.debug(
          "Attempting to find item properties for: "
              + request.getPath()
              + ", "
              + request.getWorkflow()
              + ", "
              + request.getState());

      return new PSItemPropertiesList(super.findItemProperties(request));
    } catch (IPSDataService.DataServiceNotFoundException e) {
      throw new WebApplicationException(e);
    }
  }

  /**
   * The "path"s of the request are assumed from the "path" property of the {@link
   * com.percussion.pathmanagement.data.PSPathItem} object. The path looks like:
   * "/site/<site-name>/..." for a site item/folder "/Assets/<folder-name>/... for an item/folder
   * under assets However, the path-service is expecting path without leading "/"
   * "site/<site-name>/..." for a site item/folder "Assets/<folder-name>/... for an item/folder
   * under assets
   *
   * @param request
   */
  private void stripLeadingSlashForPaths(PSMoveFolderItem request) {
    String path = request.getTargetFolderPath();
    if (path.length() > 0 && path.charAt(0) == '/') request.setTargetFolderPath(path.substring(1));

    path = request.getItemPath();
    if (path.length() > 0 && path.charAt(0) == '/') request.setItemPath(path.substring(1));
  }

  /**
   * @param path path of the folder or section
   * @return returns the site name from the path
   */
  private String getSiteNameFromFolderPath(String path) {
    String[] items = StringUtils.split(path, "/");
    return items[1];
  }

  /** The log instance to use for this class, never <code>null</code>. */
  private static final Logger log = LogManager.getLogger(PSPathService.class);

  @Override
  public void setApplicationContext(ApplicationContext applicationContext) {
    this.applicationContext = applicationContext;
  }

  @Override
  // Break loop
  public void afterPropertiesSet() throws Exception {
    /*
    HashMap<String, IPSPathService> map = new HashMap<String, IPSPathService>();
    PSSitePathItemService site = applicationContext.getBean(PSSitePathItemService.class);
    PSAssetPathItemService assets = applicationContext.getBean(PSAssetPathItemService.class);
    PSDesignPathItemService design = applicationContext.getBean(PSDesignPathItemService.class);
    PSSearchPathItemService search = applicationContext.getBean(PSSearchPathItemService.class);
    map.put(site.getRootName(), site);
    map.put(assets.getRootName(), assets);
    map.put(design.getRootName(),design);
    map.put(search.getRootName(),search);
    setRegistry(map);
    */
  }
}
