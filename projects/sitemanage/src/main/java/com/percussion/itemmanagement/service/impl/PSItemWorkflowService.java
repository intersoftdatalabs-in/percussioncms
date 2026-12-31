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
package com.percussion.itemmanagement.service.impl;

import static com.percussion.share.service.exception.PSParameterValidationUtils.rejectIfBlank;
import static com.percussion.share.service.exception.PSParameterValidationUtils.rejectIfNull;
import static com.percussion.webservices.PSWebserviceUtils.getItemSummary;
import static com.percussion.webservices.PSWebserviceUtils.getUserName;
import static com.percussion.webservices.PSWebserviceUtils.getUserRoles;
import static com.percussion.webservices.PSWebserviceUtils.getWorkflow;
import static com.percussion.webservices.PSWebserviceUtils.isItemCheckedOutToUser;
import static com.percussion.webservices.PSWebserviceUtils.transitionItem;
import static java.util.Arrays.asList;
import static org.apache.commons.lang3.StringUtils.isEmpty;
import static org.apache.commons.lang3.Validate.notEmpty;
import static org.apache.commons.lang3.Validate.notNull;

import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.data.PSAsset;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.assetmanagement.service.impl.PSWidgetAssetRelationshipService;
import com.intsof.percussioncms.auditlog.codes.WebserviceErrorCodes;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.cms.objectstore.PSRelationshipFilter;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.design.objectstore.PSRelationship;
import com.percussion.foldermanagement.service.IPSFolderService;
import com.percussion.itemmanagement.data.PSApprovableItems;
import com.percussion.itemmanagement.data.PSBulkApprovalJobStatus;
import com.percussion.itemmanagement.data.PSItemAssignees;
import com.percussion.itemmanagement.data.PSItemStateTransition;
import com.percussion.itemmanagement.data.PSItemTransitionResults;
import com.percussion.itemmanagement.data.PSItemUserInfo;
import com.percussion.itemmanagement.data.PSItemWorkflowChoice;
import com.percussion.itemmanagement.data.PSItemWorkflowChoices;
import com.percussion.itemmanagement.workflow.EditorWorkflowAdhocRules;
import com.percussion.itemmanagement.workflow.EditorWorkflowAdhocRules.DelegationClassification;
import com.percussion.itemmanagement.workflow.EditorWorkflowAdhocRules.DelegationPlacement;
import com.percussion.itemmanagement.workflow.EditorWorkflowAdhocRules.DelegationRole;
import com.percussion.itemmanagement.workflow.EditorWorkflowAdhocRules.DelegationTargets;
import com.percussion.itemmanagement.workflow.ItemWorkflowAssignmentRules;
import com.percussion.itemmanagement.workflow.ItemWorkflowAssignmentRules.Reason;
import com.percussion.itemmanagement.service.CheckoutOwnerInfo;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pathmanagement.data.PSFolderPermission;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.security.PSThreadRequestUtils;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.security.PSSecurityCatalogException;
import com.percussion.server.IPSRequestContext;
import com.percussion.services.catalog.data.PSObjectSummary;
import com.percussion.services.contentmgr.data.PSContentTypeWorkflow;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.legacy.IPSCmsObjectMgr;
import com.percussion.services.legacy.PSCmsObjectMgrLocator;
import com.percussion.services.content.data.PSItemStatus;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.services.security.IPSRoleMgr;
import com.percussion.services.security.PSRoleMgrLocator;
import com.percussion.services.security.PSTypedPrincipal;
import com.percussion.services.system.IPSSystemService;
import com.percussion.services.system.PSAssignmentTypeHelper;
import com.percussion.services.system.PSSystemException;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.data.PSAdhocTypeEnum;
import com.percussion.services.workflow.data.PSAssignedRole;
import com.percussion.services.workflow.data.PSAssignmentTypeEnum;
import com.percussion.services.workflow.data.PSContentAdhocUser;
import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSTransition;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.services.workflow.data.PSWorkflowRole;
import com.percussion.share.async.IPSAsyncJob;
import com.percussion.share.async.IPSAsyncJobService;
import com.percussion.share.async.PSAsyncJobStatus;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.dao.IPSGenericDao;
import com.percussion.share.data.PSDataItemSummary;
import com.percussion.share.data.PSNoContent;
import com.percussion.share.service.IPSDataItemSummaryService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.sitemanage.dao.IPSiteDao;
import com.percussion.sitemanage.data.PSSiteSummary;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.utils.exceptions.PSORMException;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSErrorsException;
import com.percussion.webservices.PSWebserviceUtils;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.content.PSContentWsLocator;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.security.IPSSecurityWs;
import com.percussion.webservices.system.IPSSystemWs;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.http.MediaType;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * @author peterfrontiero
 */
@Path("/workflow")
// @Component("workflowRestService")
@PSSiteManageBean("workflowRestService")
@Lazy
public class PSItemWorkflowService implements IPSItemWorkflowService {
  IPSContentWs contentWs;
  IPSIdMapper idMapper;
  IPSSecurityWs securityWs;
  IPSWidgetAssetRelationshipService widgetAssetRelationshipService;
  IPSPageDao pageDao;
  IPSSystemService systemService;
  IPSWorkflowHelper workflowHelper;
  IPSAssetDao assetDao;
  IPSDataItemSummaryService dataItemSummaryService;
  IPSFolderHelper folderHelper;
  IPSWorkflowService workflowService;
  IPSiteDao siteDao;
  // pageService field intentionally omitted — was an unused reverse edge into the rank-1 hub
  // (see #2514 / PSPageServiceCycleWiringTest). Use IPSPageService.PAGE_CONTENT_TYPE only.
  IPSSiteManager siteMgr;
  IPSSystemWs systemWs;
  private IPSRecycleService recycleService;
  private IPSAsyncJobService asyncJobService;

  /** Optional so existing constructor tests stay valid; production Spring injects the design WS. */
  @Autowired(required = false)
  private IPSContentDesignWs contentDesignWs;
  private static final String BULK_APPROVAL_JOB_BEAN = "bulkApprovalJob";

  @Autowired
  public PSItemWorkflowService(
      IPSContentWs contentWs,
      IPSIdMapper idMapper,
      IPSSecurityWs securityWs,
      // Belt-and-braces (#2515 / #2463): class-level @Lazy does not break constructor edges when an
      // eager consumer forces creation. Param @Lazy injects cycle-peer proxies so a future reverse
      // edge (or multi-hop eager path through the folderHelper→…→contentItemDao chain) cannot form
      // BeanCurrentlyInCreationException independent of the contentItemDao @Lazy break (#2478 hub).
      // All four peers are used only post-construction (field assign in ctor; never method-called
      // during construction). See PSItemWorkflowServiceCycleLazyWiringTest.
      @Lazy IPSWidgetAssetRelationshipService widgetAssetRelationshipService,
      IPSPageDao pageDao,
      IPSSystemService systemService,
      IPSWorkflowHelper workflowHelper,
      @Lazy IPSAssetDao assetDao,
      IPSDataItemSummaryService dataItemSummaryService,
      @Lazy IPSFolderHelper folderHelper,
      IPSWorkflowService workflowService,
      IPSiteDao siteDao,
      IPSSiteManager siteMgr,
      IPSSystemWs systemWs,
      IPSAsyncJobService asyncJobService,
      @Lazy IPSRecycleService recycleService) {
    super();
    this.contentWs = contentWs;
    this.idMapper = idMapper;
    this.securityWs = securityWs;
    this.widgetAssetRelationshipService = widgetAssetRelationshipService;
    this.pageDao = pageDao;
    this.systemService = systemService;
    this.workflowHelper = workflowHelper;
    this.assetDao = assetDao;
    this.dataItemSummaryService = dataItemSummaryService;
    this.folderHelper = folderHelper;
    this.workflowService = workflowService;
    this.siteDao = siteDao;
    this.siteMgr = siteMgr;
    this.systemWs = systemWs;
    this.asyncJobService = asyncJobService;
    this.recycleService = recycleService;
  }

  @Override
  public PSNoContent checkIn(String id) {
    return checkInRest(id, null);
  }

  @Override
  public PSNoContent checkIn(String id, String comment) {
    return checkInRest(id, comment);
  }

  @GET
  @Path("checkIn/{id}")
  public PSNoContent checkInRest(
      @PathParam("id") String id, @QueryParam("comment") String comment) {
    try {
      rejectIfBlank("checkIn", "id", id);

      return checkIn(id, false, comment);
    } catch (PSItemWorkflowServiceException | PSDataServiceException e) {
      if (isUndeterminedGuidType(e)) {
        log.warn("checkIn skipping id {} with undetermined GUID type: {}", id, e.getMessage());
        return new PSNoContent("checkIn");
      }
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage(), Response.Status.CONFLICT);
    } catch (RuntimeException e) {
      if (isUndeterminedGuidType(e)) {
        log.warn("checkIn skipping id {} with undetermined GUID type: {}", id, e.getMessage());
        return new PSNoContent("checkIn");
      }
      throw e;
    }
  }

  /**
   * Explorer Preview {@code GET .../checkIn/{id}} must not HTTP 500 when a bare
   * numeric content id hits untyped {@code PSGuid.assemble} (#3722 / #3688).
   */
  static boolean isUndeterminedGuidType(Throwable error) {
    for (Throwable t = error; t != null; t = t.getCause()) {
      String msg = t.getMessage();
      if (msg != null && msg.contains("Type is undetermined")) {
        return true;
      }
    }
    return false;
  }

  /**
   * Checks in the content, if ignoreRevisionCheck is <code>true</code> the underlying server code
   * doesn't check whether the content'e revision is checked out to the current user or not. Pass
   * <code>true</code> for this method only in case of force checkin.
   *
   * @param id item id assumed to be a valid guid.
   * @param ignoreRevisionCheck flag to ignore revisions while checking in or not.
   * @return PSNoContent
   */
  public PSNoContent checkIn(String id, boolean ignoreRevisionCheck)
      throws PSItemWorkflowServiceException, PSDataServiceException {
    return checkIn(id, ignoreRevisionCheck, null);
  }

  /**
   * @param comment optional revision comment; blank is stored as {@code null}
   */
  public PSNoContent checkIn(String id, boolean ignoreRevisionCheck, String comment)
      throws PSItemWorkflowServiceException, PSDataServiceException {
    var ids = new ArrayList<String>();
    ids.add(id);

    PSDataItemSummary sum;
    try {
      sum = dataItemSummaryService.find(id);
    } catch (PSDataServiceException e) {
      if (isUndeterminedGuidType(e)) {
        log.warn("checkIn treating unloadable numeric id {} as missing: {}", id, e.getMessage());
        return new PSNoContent("checkIn");
      }
      throw e;
    }
    if (sum == null) {
      return new PSNoContent("checkIn");
    }

    if (sum.getType().equals(IPSPageService.PAGE_CONTENT_TYPE)) {
      ids.addAll(getLocalAssetIdsForCheckin(id));
    }

    try {
      contentWs.checkinItems(
          idMapper.getGuids(ids), org.apache.commons.lang3.StringUtils.trimToNull(comment), ignoreRevisionCheck);
      return new PSNoContent("checkIn");
    } catch (PSErrorsException e) {
      Object errObj = e.getErrors() == null ? null : e.getErrors().get(ids.get(0));
      String errMsg =
          errObj instanceof PSErrorException pe
              ? pe.getErrorMessage()
              : String.valueOf(e.getMessage() == null ? "check-in conflict" : e.getMessage());
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new PSItemWorkflowServiceException(
          "Failed to check-in item: "
              + (sum != null ? sum.getName() : "no summary ")
              + "id= "
              + id
              + " , Error: "
              + errMsg,
          e);
    }
  }

  private List<String> getLocalAssetIdsForCheckin(String pageId) {
    var ids = new ArrayList<String>();
    var rels = widgetAssetRelationshipService.getLocalAssetRelationships(pageId, null, null);
    for (var rel : rels) {
      var dep = rel.getDependent();
      var summary = PSWebserviceUtils.getItemSummary(dep.getId());
      int tipRev = summary.getTipLocator().getRevision();
      var currentUser = (String) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_USER);

      if (currentUser != null
          && StringUtils.isNotEmpty(summary.getCheckoutUserName())
          && !currentUser.equals(summary.getCheckoutUserName())) {
        forceCheckInLocalContent(dep, currentUser);
      }

      if (dep.getRevision() != tipRev) {
        dep.setRevision(tipRev);
        systemWs.saveRelationships(Collections.singletonList(rel));
      }
      var guid = new PSLegacyGuid(dep);
      ids.add(guid.toString());
    }
    return ids;
  }

  private void forceCheckInLocalContent(PSLocator dep, String currentUser) {
    try {
      log.debug(
          "Attempting to force checkin for local content with content id: {} and current user: {}",
          dep.getId(),
          currentUser);
      PSThreadRequestUtils.changeToInternalRequest(true);
      IPSGuid guid = idMapper.getGuid(dep);
      contentWs.checkinItems(Collections.singletonList(guid), null, true);
    } catch (PSErrorsException e) {
      PSErrorException ex = (PSErrorException) e.getErrors().get(dep.getId());
      log.error(
          "Error checking in local content with id: {} and error: {}",
          dep.getId(),
          ex.getErrorMessage());
      log.debug(ex.getMessage(), ex);
    } finally {
      PSThreadRequestUtils.restoreOriginalRequest();
    }
  }

  @Override
  @GET
  @Path("getTransitions/{id}")
  public PSItemStateTransition getTransitions(@PathParam("id") String id) {
    try {
      rejectIfBlank("getTransitions", "id", id);

      // Unknown ids (deleted/stale rows, fixture probes) surface as
      // OBJECT_NOT_FOUND from the summary loader, not PSValidationException;
      // answer 404 like the delegation lookups below instead of letting the
      // runtime mapper turn a missing item into HTTP 500 (#9724).
      PSComponentSummary sum = componentSummaryOrNull(id);
      if (sum == null) {
        throw new WebApplicationException("Item not found: " + id, Response.Status.NOT_FOUND);
      }
      int wfId = sum.getWorkflowAppId();

      List<String> userRoles = getUserRoles();
      PSWorkflow wf = getWorkflow(wfId);
      Set<Integer> userRoleIds = wf.getRoleIds(userRoles);

      int stateId = sum.getContentStateId();
      List<String> triggers = new ArrayList<>();
      List<String> commentRequired = new ArrayList<>();
      List<String> assigneeRequired = new ArrayList<>();
      String defTrigger = null;
      PSState state = workflowHelper.getState(id);
      for (PSTransition t : state.getTransitions()) {
        if (isAllowedTransition(t, userRoleIds)) {
          if (t.isDefaultTransition()) {
            defTrigger = t.getTrigger();
          } else {
            triggers.add(t.getTrigger());
          }
          if (t.getRequiresComment() == PSTransition.PSWorkflowCommentEnum.REQUIRED
              && t.getTrigger() != null
              && !t.getTrigger().isBlank()) {
            commentRequired.add(t.getTrigger());
          }
          if (EditorWorkflowAdhocRules.triggerRequiresAssignees(wf, t)) {
            assigneeRequired.add(t.getTrigger());
          }
        }
      }
      if (defTrigger != null) {
        triggers.add(0, defTrigger);
      }
      PSItemStateTransition trans = new PSItemStateTransition();
      trans.setItemId(id);
      trans.setStateId("" + stateId);
      trans.setStateName(state.getName());
      trans.setWorkflowId("" + wfId);
      trans.setTransitionTriggers(triggers);
      trans.setCommentRequiredTriggers(commentRequired);
      trans.setAssigneeRequiredTriggers(assigneeRequired);

      return trans;
    } catch (PSValidationException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage());
    }
  }

  @Override
  @GET
  @Path("allowedWorkflows/{id}")
  public PSItemWorkflowChoices allowedWorkflows(@PathParam("id") String id) {
    try {
      rejectIfBlank("allowedWorkflows", "id", id);
      IPSContentDesignWs designWs = contentDesignWs;
      if (designWs == null) {
        designWs = PSContentWsLocator.getContentDesignWebservice();
      }
      if (designWs == null) {
        throw new WebApplicationException(
            "Workflow catalog is not available", Response.Status.INTERNAL_SERVER_ERROR);
      }
      PSComponentSummary sum = workflowHelper.getComponentSummary(id);
      int current = sum.getWorkflowAppId();
      List<PSContentTypeWorkflow> associated =
          designWs.loadAssociatedWorkflows(sum.getContentTypeGUID(), false, false);
      List<PSItemWorkflowChoice> choices = new ArrayList<>();
      if (associated != null) {
        for (PSContentTypeWorkflow row : associated) {
          if (row == null || row.getWorkflowId() == null) {
            continue;
          }
          int wfId = (int) row.getWorkflowId().longValue();
          if (wfId <= 0) {
            continue;
          }
          PSItemWorkflowChoice choice = new PSItemWorkflowChoice();
          choice.setId(Integer.toString(wfId));
          PSWorkflow wf = workflowService.loadWorkflow(row.getWorkflowId());
          choice.setName(wf != null && wf.getName() != null ? wf.getName() : choice.getId());
          choices.add(choice);
        }
      }
      PSItemWorkflowChoices out = new PSItemWorkflowChoices();
      out.setItemId(id);
      out.setCurrentWorkflowId(Integer.toString(current));
      out.setChoices(choices);
      return out;
    } catch (PSValidationException | PSErrorResultsException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    }
  }

  @Override
  @POST
  @Path("changeWorkflow/{id}/{workflowId}")
  public PSItemStateTransition changeWorkflow(
      @PathParam("id") String id, @PathParam("workflowId") String workflowId) {
    try {
      rejectIfBlank("changeWorkflow", "id", id);
      PSItemWorkflowChoices catalog = allowedWorkflows(id);
      int targetId =
          resolveWorkflowChangeTarget(
              workflowId,
              Integer.parseInt(catalog.getCurrentWorkflowId()),
              collectAllowedWorkflowIds(catalog));
      ensureCheckedInForWorkflowChange(id, workflowHelper.getComponentSummary(id));
      List<String> stateNames = loadTargetWorkflowStateNames(targetId);
      int contentId = ((PSLegacyGuid) idMapper.getGuid(id)).getContentId();
      applyWorkflowChangeAndRelock(id, contentId, targetId, stateNames);
      return getTransitions(id);
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSORMException | PSValidationException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      throw new WebApplicationException(e.getMessage(), Response.Status.CONFLICT);
    } catch (RuntimeException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      throw new WebApplicationException(e.getMessage(), Response.Status.CONFLICT);
    }
  }

  /**
   * Collects the content type's associated workflow ids from the catalog, skipping rows that are
   * not numeric ids (#7818).
   */
  private static Set<Integer> collectAllowedWorkflowIds(PSItemWorkflowChoices catalog) {
    Set<Integer> allowed = new HashSet<>();
    if (catalog.getChoices() == null) {
      return allowed;
    }
    for (PSItemWorkflowChoice choice : catalog.getChoices()) {
      if (choice == null || choice.getId() == null) {
        continue;
      }
      try {
        allowed.add(Integer.valueOf(choice.getId().trim()));
      } catch (NumberFormatException ignored) {
        // skip a catalog row that is not an id
      }
    }
    return allowed;
  }

  /**
   * Validates the requested workflow against the assignment rules and returns the parsed target
   * id, rejecting anything else with the matching HTTP status (#7818).
   */
  private static int resolveWorkflowChangeTarget(
      String workflowId, int current, Set<Integer> allowed) {
    Reason reason = ItemWorkflowAssignmentRules.decide(workflowId, current, allowed);
    if (reason != Reason.OK) {
      Response.Status status =
          reason == Reason.FORBIDDEN || reason == Reason.UNCHANGED
              ? Response.Status.FORBIDDEN
              : Response.Status.BAD_REQUEST;
      throw new WebApplicationException("Workflow change rejected: " + reason.name(), status);
    }
    return Integer.parseInt(workflowId.trim());
  }

  /**
   * Checks the item back in when the caller holds the checkout, so the workflow reassignment runs
   * on a checked-in item. Another user's checkout and a failed check-in are both 409 (#7818).
   */
  private void ensureCheckedInForWorkflowChange(String id, PSComponentSummary sum) {
    String holder = sum.getCheckoutUserName();
    if (holder == null || holder.isBlank()) {
      return;
    }
    String me = getUserName();
    if (me == null || !holder.equals(me)) {
      throw new WebApplicationException(
          "Item is checked out to another user", Response.Status.CONFLICT);
    }
    try {
      checkIn(id, false);
    } catch (PSItemWorkflowServiceException | PSDataServiceException checkInError) {
      log.error(PSExceptionUtils.getMessageForLog(checkInError));
      throw new WebApplicationException(
          "Could not check in the item before changing its workflow",
          Response.Status.CONFLICT);
    }
  }

  /**
   * Loads the target workflow and returns its non-blank state names; a missing workflow or one
   * without states is 400 (#7818).
   */
  private List<String> loadTargetWorkflowStateNames(int targetId) {
    PSWorkflow target = workflowService.loadWorkflow(new PSGuid(PSTypeEnum.WORKFLOW, targetId));
    if (target == null || target.getStates() == null || target.getStates().isEmpty()) {
      throw new WebApplicationException(
          "Workflow has no states", Response.Status.BAD_REQUEST);
    }
    List<String> stateNames = new ArrayList<>();
    for (PSState state : target.getStates()) {
      if (state != null && state.getName() != null && !state.getName().isBlank()) {
        stateNames.add(state.getName());
      }
    }
    if (stateNames.isEmpty()) {
      throw new WebApplicationException(
          "Workflow has no states", Response.Status.BAD_REQUEST);
    }
    return stateNames;
  }

  /**
   * Applies the workflow reassignment and restores the caller's checkout; a failed relock only
   * warns because the reassignment itself already succeeded (#7818).
   */
  private void applyWorkflowChangeAndRelock(
      String id, int contentId, int targetId, List<String> stateNames) throws PSORMException {
    IPSCmsObjectMgr objMgr = PSCmsObjectMgrLocator.getObjectManager();
    objMgr.changeWorkflowForItem(contentId, targetId, stateNames);
    try {
      checkOut(id);
    } catch (RuntimeException relock) {
      log.warn("Workflow changed but check-out was not restored: {}", relock.getMessage());
    }
  }

  /**
   * Current ad-hoc assignees (delegation) for the item (#7811 / parent #4532).
   *
   * <p>Read-only: distinct delegated user names for the item, empty when nobody is delegated to.
   * A blank id is 400, an unknown id is 404. Anything else that fails is not success.</p>
   */
  @Override
  @GET
  @Path("assignees/{id}")
  public PSItemAssignees getAssignees(@PathParam("id") String id) {
    try {
      if (StringUtils.isBlank(id)) {
        throw new WebApplicationException("Item id is required", Response.Status.BAD_REQUEST);
      }
      PSComponentSummary sum = componentSummaryOrNull(id);
      if (sum == null) {
        throw new WebApplicationException("Item not found: " + id, Response.Status.NOT_FOUND);
      }
      if (!hasItemAssignment(id)) {
        throw new WebApplicationException(
            "Assignee, admin, or reader assignment is required to view this item's delegation",
            Response.Status.FORBIDDEN);
      }
      return assigneesFor(id);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      throw new WebApplicationException(e.getMessage(), Response.Status.CONFLICT);
    }
  }

  /**
   * Replace the item's ad-hoc assignees (delegate, #7811 / parent #4532).
   *
   * <p>Blank ids and NUL names are 400, unknown ids are 404. The caller must hold assignee or
   * admin assignment on the item (403 otherwise, same bar as {@code forceCheckIn} /
   * {@code isModifiableByUser}). The item's current state must have an ad-hoc-enabled role
   * (409 otherwise — nothing to delegate to). Another user's checkout blocks the write (409,
   * same message as {@code changeWorkflow}). Requested names are classified onto eligible roles
   * like the transition write ({@code PSWorkflowRoleInfoStatic.classifyAdhocUsers}): a name
   * lands on every normal role it is a member of, otherwise on every anonymous role, otherwise
   * the call is 400 naming the users with no eligible role. An empty list clears the
   * delegation. A failed write restores the previously stored rows before reporting the
   * failure, so a failed save never silently clears the delegation.</p>
   */
  @Override
  @POST
  @Path("assignees/{id}")
  @Consumes({MediaType.APPLICATION_JSON_VALUE, MediaType.APPLICATION_XML_VALUE})
  public PSItemAssignees delegateAssignees(
      @PathParam("id") String id, PSItemAssignees body) {
    boolean idPresent = StringUtils.isNotBlank(id);
    // NUL is checked on the raw names: normalization trims (which drops NUL) and drops
    // blanks, so a NUL-only entry would otherwise vanish into an empty clear.
    List<String> rawNames = body == null ? null : body.getAssignees();
    boolean namesClean = rawNames == null;
    if (rawNames != null) {
      namesClean = true;
      for (String name : rawNames) {
        if (PSItemDelegationGate.containsNul(name)) {
          namesClean = false;
          break;
        }
      }
    }
    if (!idPresent) {
      throw new WebApplicationException("Item id is required", Response.Status.BAD_REQUEST);
    }
    if (!namesClean) {
      throw new WebApplicationException(
          "Assignee name contains a character that cannot be saved",
          Response.Status.BAD_REQUEST);
    }
    List<String> names = EditorWorkflowAdhocRules.normalizeAssigneeNames(rawNames);
    // Every server read and the write run inside one transaction held under the write
    // lock, so the assignment check, the eligibility snapshot, and the replacement all
    // see one consistent state and commit atomically.
    delegationWriteLock.lock();
    try {
      if (transactionManager == null) {
        // Non-managed use (plain unit tests): run inline without a transaction.
        return delegateInTransaction(id, names);
      }
      return new TransactionTemplate(transactionManager)
          .execute(status -> delegateInTransaction(id, names));
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      throw new WebApplicationException(e.getMessage(), Response.Status.CONFLICT);
    } finally {
      delegationWriteLock.unlock();
    }
  }

  /**
   * Read, validate, and replace the delegation inside the endpoint transaction (#7811).
   * May only be called with a blank-free id and NUL-free names (checked above).
   */
  private PSItemAssignees delegateInTransaction(String id, List<String> names) {
    PSComponentSummary sum = componentSummaryOrNull(id);
    if (sum == null) {
      throw new WebApplicationException("Item not found: " + id, Response.Status.NOT_FOUND);
    }
    boolean mayDelegate = isAssigneeOrAdmin(id);
    DelegationTargets targets;
    try {
      targets = resolveDelegationTargets(id);
    } catch (PSValidationException stateError) {
      throw new WebApplicationException(
          "Item not found: " + id, Response.Status.NOT_FOUND);
    }
    rejectUnlessDelegationAllowed(
        PSItemDelegationGate.httpStatus(true, true, mayDelegate, targets.hasTargets()), true);
    String holder = sum.getCheckoutUserName();
    if (StringUtils.isNotBlank(holder) && !holder.equals(getUserName())) {
      throw new WebApplicationException(
          "Item is checked out to another user", Response.Status.CONFLICT);
    }
    DelegationClassification classification =
        EditorWorkflowAdhocRules.classifyDelegationAssignees(
            names, targets, rolesByUserFor(names));
    if (!classification.unplaced().isEmpty()) {
      throw new WebApplicationException(
          "These users cannot be delegated this item: "
              + String.join(", ", classification.unplaced()),
          Response.Status.BAD_REQUEST);
    }
    return persistDelegation(id, classification.placements(), targets.stateId());
  }

  /**
   * Throw the mapped rejection for a non-allowed delegation gate status (#7811). The 404
   * (unknown id) and the checkout conflict stay on their own explicit checks; the gate owns
   * assignment and the no-target conflict here (blank id and NUL names are rejected before
   * the transaction).
   */
  private static void rejectUnlessDelegationAllowed(int status, boolean idPresent) {
    if (status == PSItemDelegationGate.ALLOWED) {
      return;
    }
    throw new WebApplicationException(
        delegationRejectionMessage(status, idPresent),
        Response.Status.fromStatusCode(status));
  }

  private static String delegationRejectionMessage(int status, boolean idPresent) {
    if (status == PSItemDelegationGate.FORBIDDEN) {
      return "Assignee or admin assignment is required to delegate this item";
    }
    if (status == PSItemDelegationGate.NO_DELEGATE_TARGET) {
      return "The item's current workflow state does not allow delegation";
    }
    if (!idPresent) {
      return "Item id is required";
    }
    return "Assignee name contains a character that cannot be saved";
  }

  /**
   * True when the caller holds any assignment on the item. Fail closed: no assignment (or a
   * lookup failure) reads as no access.
   */
  private boolean hasItemAssignment(String id) {
    PSAssignmentTypeEnum assignment = null;
    try {
      assignment = getAssignmentType(id);
    } catch (PSItemWorkflowServiceException assignmentError) {
      log.error(PSExceptionUtils.getMessageForLog(assignmentError));
    }
    return assignment != null && assignment != PSAssignmentTypeEnum.NONE;
  }

  /**
   * Lower-cased effective role names per requested user for classification. Built up front so
   * the classifier sees one consistent membership snapshot.
   */
  private Map<String, Set<String>> rolesByUserFor(List<String> names) {
    Map<String, Set<String>> rolesByUser = new HashMap<>();
    for (String name : names) {
      rolesByUser.put(name.toLowerCase(Locale.ROOT), lowerUserRoleNames(name));
    }
    return rolesByUser;
  }

  /** True when the caller holds assignee or admin assignment on the item. Fail closed. */
  private boolean isAssigneeOrAdmin(String id) {
    PSAssignmentTypeEnum assignment = null;
    try {
      assignment = getAssignmentType(id);
    } catch (PSItemWorkflowServiceException assignmentError) {
      log.error(PSExceptionUtils.getMessageForLog(assignmentError));
    }
    return assignment == PSAssignmentTypeEnum.ASSIGNEE
        || assignment == PSAssignmentTypeEnum.ADMIN;
  }

  /**
   * Ad-hoc-enabled roles of the item's current state for classification (#7811).
   *
   * <p>Normal roles accept members matched by effective role name; anonymous roles accept any
   * name. Candidate normal roles are filtered by the item's community first, mirroring
   * the legacy transition write. Separated for tests: unit tests override this seam instead of
   * the static role-manager and community lookups.</p>
   */
  protected DelegationTargets resolveDelegationTargets(String id)
      throws PSValidationException {
    PSState state = workflowHelper.getState(id);
    List<DelegationRole> normal = new ArrayList<>();
    List<DelegationRole> anonymous = new ArrayList<>();
    if (state == null || state.getAssignedRoles() == null) {
      return new DelegationTargets(
          normal, anonymous, state == null ? -1 : state.getStateId());
    }
    PSComponentSummary sum = workflowHelper.getComponentSummary(id);
    Map<Integer, String> roleNames =
        sum == null ? Map.of() : workflowRoleNames(sum.getWorkflowAppId());
    StateRolePartition partition = partitionStateRoles(state, roleNames);
    anonymous.addAll(partition.anonymous());
    List<Integer> communityRoles = new ArrayList<>(partition.normalById().keySet());
    if (!communityRoles.isEmpty()) {
      int contentId = ((PSLegacyGuid) idMapper.getGuid(id)).getContentId();
      PSAssignmentTypeHelper.filterAssignedRolesByCommunity(contentId, communityRoles);
    }
    for (int roleId : communityRoles) {
      DelegationRole role = partition.normalById().get(roleId);
      if (role != null) {
        normal.add(role);
      }
    }
    return new DelegationTargets(normal, anonymous, state.getStateId());
  }

  /**
   * Lower-cased effective role names of one user for classification (#7811).
   *
   * <p>Mirrors the legacy transition write ({@code PSWorkflowRoleInfoStatic.getSubjectRoles}):
   * the back end expands group memberships server-side, so group-nested users match their normal
   * roles instead of falling back to anonymous roles or being rejected. Fail closed: an
   * unavailable role manager or a failed lookup yields no roles. Separated for tests.</p>
   */
  protected Set<String> lowerUserRoleNames(String user) {
    Set<String> roles = new HashSet<>();
    if (StringUtils.isBlank(user)) {
      return roles;
    }
    Optional<IPSRoleMgr> manager = PSRoleMgrLocator.getRoleManagerSafely();
    if (manager.isEmpty()) {
      return roles;
    }
    try {
      for (String role :
          manager.get().getUserRoles(PSTypedPrincipal.createSubject(user.trim()))) {
        if (role != null) {
          roles.add(role.toLowerCase(Locale.ROOT));
        }
      }
    } catch (RuntimeException | PSSecurityCatalogException lookupError) {
      log.warn(
          "Delegation role lookup failed for user {}: {}",
          user,
          lookupError.getMessage());
    }
    return roles;
  }

  /** Ad-hoc-enabled roles of one state, split into anonymous and normal-by-id. */
  private record StateRolePartition(
      Map<Integer, DelegationRole> normalById, List<DelegationRole> anonymous) {}

  /** Partition the state's assigned roles into anonymous and normal ad-hoc targets. */
  private static StateRolePartition partitionStateRoles(
      PSState state, Map<Integer, String> roleNames) {
    Map<Integer, DelegationRole> normalById = new HashMap<>();
    List<DelegationRole> anonymous = new ArrayList<>();
    for (PSAssignedRole role : state.getAssignedRoles()) {
      if (!isDelegableRole(role)) {
        continue;
      }
      int roleId = role.getGUID().getUUID();
      DelegationRole target =
          new DelegationRole(
              roleId, roleNames.getOrDefault(roleId, ""), role.getAdhocType().getValue());
      if (role.getAdhocType() == PSAdhocTypeEnum.ANONYMOUS) {
        anonymous.add(target);
      } else {
        normalById.put(roleId, target);
      }
    }
    return new StateRolePartition(normalById, anonymous);
  }

  /** True when the assigned role can receive delegated users. */
  private static boolean isDelegableRole(PSAssignedRole role) {
    if (role == null
        || role.getAdhocType() == null
        || role.getAdhocType() == PSAdhocTypeEnum.DISABLED
        || role.getGUID() == null) {
      return false;
    }
    return role.getGUID().getUUID() > 0;
  }

  /** Workflow role names by role id for membership checks. */
  private Map<Integer, String> workflowRoleNames(int workflowId) {
    Map<Integer, String> names = new HashMap<>();
    if (workflowId <= 0) {
      return names;
    }
    PSWorkflow workflow = getWorkflow(workflowId);
    if (workflow == null || workflow.getRoles() == null) {
      return names;
    }
    for (PSWorkflowRole workflowRole : workflow.getRoles()) {
      if (workflowRole == null || workflowRole.getName() == null) {
        continue;
      }
      int roleId =
          workflowRole.getGUID() == null ? 0 : workflowRole.getGUID().getUUID();
      if (roleId > 0) {
        names.put(roleId, workflowRole.getName().trim());
      }
    }
    return names;
  }

  /**
   * Replace the stored ad-hoc rows for the item and return the fresh read.
   *
   * <p>Runs inside the endpoint transaction and touches only the diff: unchanged rows are never
   * rewritten, new rows are merged in, and removed rows are deleted through the managed entities
   * read in this transaction. That last point matters: the assignment check above already loaded
   * these rows into the persistence context, and a bulk HQL delete would bypass them — merging
   * retained rows back afterwards would silently drop them. The transaction commits the whole
   * replacement atomically, so concurrent readers never observe an empty delegation and a
   * failed write rolls everything back. The replacement runs inside one programmatic
   * transaction committed while the write lock is held, so two simultaneous replacements on
   * this node cannot interleave into a union.</p>
   */
  /**
   * Serializes delegation replacements on this node. The lock is held through the transaction
   * commit (see {@link #persistDelegation}), so two concurrent replacements cannot interleave
   * their read/diff/write sequences into a union.
   */
  private final java.util.concurrent.locks.ReentrantLock delegationWriteLock =
      new java.util.concurrent.locks.ReentrantLock();

  /**
   * Transaction manager for the delegation replacement. Field-injected: the constructor is
   * frozen by the cycle-wiring contract, and a setter would widen the construction surface
   * the cycle test inventories.
   */
  @Autowired private PlatformTransactionManager transactionManager;

  /**
   * Current workflow state id of the item, or -1 when it cannot be loaded. Used to reject a
   * replacement computed for a state the item has already left (for example a transition that
   * committed after the eligibility check).
   */
  private long currentStateId(String id) {
    try {
      PSState state = workflowHelper.getState(id);
      return state == null ? -1 : state.getStateId();
    } catch (PSValidationException stateError) {
      return -1;
    }
  }

  private PSItemAssignees persistDelegation(
      String id, List<DelegationPlacement> placements, long expectedStateId) {
    if (expectedStateId < 0 || currentStateId(id) != expectedStateId) {
      throw new WebApplicationException(
          "The item's workflow state changed while saving; reload and try again",
          Response.Status.CONFLICT);
    }
    IPSGuid guid = idMapper.getGuid(id);
    int contentId = ((PSLegacyGuid) guid).getContentId();
    List<PSContentAdhocUser> previous = workflowService.findAdhocInfoByItem(guid);
    DelegationDiff diff = diffDelegation(contentId, placements, previous);
    for (DelegationTypeChange change : diff.toUpdate()) {
      // In-place update of the managed row: merging a replacement and then deleting the
      // stored row would drop the delegate, since merge copies onto the same managed
      // instance that delete then removes.
      change.row().setAdhocType(change.adhocType());
    }
    systemService.saveContentAdhocUsers(diff.toAdd());
    for (PSContentAdhocUser stale : diff.toRemove()) {
      workflowService.deleteContentAdhocUser(stale);
    }
    return assigneesFor(id);
  }

  /** New rows to insert, stale rows to delete, and stored rows whose type changed. */
  private record DelegationDiff(
      List<PSContentAdhocUser> toAdd,
      List<PSContentAdhocUser> toRemove,
      List<DelegationTypeChange> toUpdate) {}

  /** Stored row plus the ad-hoc type the current workflow design requires. */
  private record DelegationTypeChange(PSContentAdhocUser row, int adhocType) {}

  /**
   * Diff the requested placements against the stored rows. Unchanged rows are never rewritten
   * (see {@link #persistDelegation}).
   */
  private static DelegationDiff diffDelegation(
      int contentId,
      List<DelegationPlacement> placements,
      List<PSContentAdhocUser> previous) {
    Map<DelegationKey, PSContentAdhocUser> storedByKey = storedRowsByKey(previous);
    Set<DelegationKey> wanted = placementKeys(placements);
    List<PSContentAdhocUser> toAdd = new ArrayList<>();
    List<PSContentAdhocUser> toRemove = new ArrayList<>();
    List<DelegationTypeChange> toUpdate = new ArrayList<>();
    for (DelegationPlacement placement : placements) {
      DelegationKey key = new DelegationKey(placement.roleId(), placement.user());
      PSContentAdhocUser stored = storedByKey.get(key);
      if (stored == null) {
        toAdd.add(
            new PSContentAdhocUser(
                contentId, placement.roleId(), placement.user(), placement.adhocType()));
      } else if (stored.getAdhocType() != placement.adhocType()) {
        // The role's ad-hoc type changed since the row was stored: update the managed row
        // in place so the stored type keeps matching the workflow design.
        toUpdate.add(new DelegationTypeChange(stored, placement.adhocType()));
      }
    }
    if (previous != null) {
      for (PSContentAdhocUser row : previous) {
        if (row != null && !wanted.contains(new DelegationKey(row.getRoleId(), row.getUser()))) {
          toRemove.add(row);
        }
      }
    }
    return new DelegationDiff(toAdd, toRemove, toUpdate);
  }

  /** Key set of the requested placements. */
  private static Set<DelegationKey> placementKeys(List<DelegationPlacement> placements) {
    Set<DelegationKey> keys = new HashSet<>();
    for (DelegationPlacement placement : placements) {
      keys.add(new DelegationKey(placement.roleId(), placement.user()));
    }
    return keys;
  }

  /** Stored rows by identity key. */
  private static Map<DelegationKey, PSContentAdhocUser> storedRowsByKey(
      List<PSContentAdhocUser> previous) {
    Map<DelegationKey, PSContentAdhocUser> rows = new HashMap<>();
    if (previous != null) {
      for (PSContentAdhocUser row : previous) {
        if (row != null) {
          rows.put(new DelegationKey(row.getRoleId(), row.getUser()), row);
        }
      }
    }
    return rows;
  }

  /** Identity of one stored delegation row (user matched case-insensitively). */
  private record DelegationKey(int roleId, String user) {
    DelegationKey {
      user = user == null ? "" : user.toLowerCase(Locale.ROOT);
    }
  }
  /**
   * Component summary for the item, or {@code null} when the id does not resolve. A validation
   * failure (unknown id shape) also resolves to {@code null} so callers can answer 404.
   */
  private PSComponentSummary componentSummaryOrNull(String id) {
    try {
      return workflowHelper.getComponentSummary(id);
    } catch (PSValidationException e) {
      log.debug("Delegation lookup treating unloadable id as missing: {}", id);
      return null;
    } catch (PSErrorException missing) {
      // Well-formed ids for deleted or nonexistent items surface as
      // OBJECT_NOT_FOUND rather than a null summary: answer 404 like above.
      if (missing.getCode() == WebserviceErrorCodes.OBJECT_NOT_FOUND.numericCode()) {
        log.debug("Delegation lookup treating unknown id as missing: {}", id);
        return null;
      }
      throw missing;
    }
  }

  /**
   * Distinct delegated user names currently stored for the item, in first-seen order.
   */
  private PSItemAssignees assigneesFor(String id) {
    IPSGuid guid = idMapper.getGuid(id);
    List<PSContentAdhocUser> stored = workflowService.findAdhocInfoByItem(guid);
    List<String> names = new ArrayList<>();
    if (stored != null) {
      for (PSContentAdhocUser row : stored) {
        if (row != null && StringUtils.isNotBlank(row.getUser())) {
          String name = row.getUser().trim();
          if (!name.isEmpty() && !names.contains(name)) {
            names.add(name);
          }
        }
      }
    }
    PSItemAssignees out = new PSItemAssignees();
    out.setItemId(id);
    out.setAssignees(names);
    return out;
  }

  /**
   * Determines if the specified transition is allowed for the given user roles.
   *
   * @param t the specified transition, assumed not <code>null</code>.
   * @param userRoleIds a set of (workflow) role IDs the current user is a member of.
   * @return <code>true</code> if the transition is allowed for the specified roles; otherwise the
   *     transition is not allowed for the user that is a member of the specified roles.
   */
  private boolean isAllowedTransition(PSTransition t, Set<Integer> userRoleIds) {
    if (t.isAllowAllRoles()) {
      return true;
    }
    for (var tranRole : t.getTransitionRoles()) {
      Integer tranRoleId = (int) tranRole.getRoleId();
      if (userRoleIds.contains(tranRoleId)) {
        return true;
      }
    }
    return false;
  }

  @Override
  @GET
  @Path("transition/{id}/{trigger}")
  public PSItemTransitionResults transition(
      @PathParam("id") String id, @PathParam("trigger") String trigger) {
    return transitionWithComments(id, trigger, null, null);
  }

  @Override
  public PSItemTransitionResults transitionWithComments(
      String id, String trigger, String comment) {
    return transitionWithComments(id, trigger, comment, null);
  }

  @Override
  @GET
  @Path("transitionWithComments/{id}/{trigger}")
  public PSItemTransitionResults transitionWithComments(
      @PathParam("id") String id,
      @PathParam("trigger") String trigger,
      @QueryParam("comment") String comment,
      @QueryParam("adhocAssignees") String adhocAssignees) {
    try {
      rejectIfBlank("transition", "id", id);
      rejectDisallowedTransition(id, trigger, comment);
      List<String> adhocUsers = EditorWorkflowAdhocRules.parseAdhocAssignees(adhocAssignees);
      List<String> adhocArg = adhocUsers.isEmpty() ? null : adhocUsers;
      PSItemTransitionResults results = new PSItemTransitionResults();
      // Make sure user has permission for publish transition while he is approving the content
      // When the scheduled date is on
      if (trigger.equalsIgnoreCase(TRANSITION_TRIGGER_APPROVE)) {
        results = performApproveTransition(id, true, comment, adhocArg);
      } else {
        IPSGuid guid = idMapper.getGuid(id);
        // transition the item
        checkIn(id);
        transitionItem(((PSLegacyGuid) guid).getContentId(), trigger, comment, adhocArg);
        results.setItemId(id);
      }
      return results;
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSItemWorkflowServiceException | PSDataServiceException | PSNotFoundException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage());
    }
  }

  /**
   * Explorer toolbar transitions (#4723): a trigger outside the allowlist is 403;
   * a required comment that is blank is 409. Allowed optional comments stay 200.
   */
  private void rejectDisallowedTransition(String id, String trigger, String comment) {
    PSItemStateTransition allowed = getTransitions(id);
    boolean triggerAllowed = false;
    if (allowed.getTransitionTriggers() != null && trigger != null) {
      for (String name : allowed.getTransitionTriggers()) {
        if (name != null && name.equalsIgnoreCase(trigger.trim())) {
          triggerAllowed = true;
          break;
        }
      }
    }
    boolean commentRequired = false;
    if (allowed.getCommentRequiredTriggers() != null && trigger != null) {
      for (String name : allowed.getCommentRequiredTriggers()) {
        if (name != null && name.equalsIgnoreCase(trigger.trim())) {
          commentRequired = true;
          break;
        }
      }
    }
    int status = PSItemWorkflowTransitionGate.httpStatus(triggerAllowed, commentRequired, comment);
    if (status == PSItemWorkflowTransitionGate.FORBIDDEN) {
      throw new WebApplicationException(
          "Workflow transition is not allowed: " + trigger, Response.Status.FORBIDDEN);
    }
    if (status == PSItemWorkflowTransitionGate.COMMENT_REQUIRED) {
      throw new WebApplicationException(
          "A comment is required for workflow transition: " + trigger, Response.Status.CONFLICT);
    }
  }

  /**
   * Checks whether the page has shared assets or managed links to resources, that are included in a
   * folder with the current site as not allowed. If so, an error message will display to the user
   * stating he cannot approve the page.
   *
   * @author federicoromanelli
   * @param id - the ID of the page to check the information. Never <code> null </code>
   * @return true if no assets or managed links are found that are unallowed for the current site,
   *     false otherwise.
   */
  private boolean isPublishablePage(String id) throws PSDataServiceException, PSNotFoundException {
    rejectIfBlank("isPublishablePage", "id", id);

    try {
      PSPage page = pageDao.find(id);
      if (page == null) {
        return true;
      }
    } catch (IPSGenericDao.LoadException e) {
      // Returning true as earlier the find was returning null if the content types did not match
      // but now LoadException is being thrown.
      // Based on null it was returning true so returning true if LoadException is caught. CMS-7973
      return true;
    }

    IPSGuid guid = idMapper.getGuid(id);
    List<IPSSite> sites = siteMgr.getItemSites(guid);
    if (sites == null || sites.size() == 0) {
      return true;
    }
    Long siteId = sites.get(0).getSiteId();

    // Create a set with shared and linked assets
    Set<String> sharedAssets = widgetAssetRelationshipService.getSharedAssets(id);
    log.debug("The shared assets to check for approval are: {}", sharedAssets);
    Set<String> linkedAssets = widgetAssetRelationshipService.getLinkedAssets(id);
    log.debug("The linked assets to check for approval are: {}", linkedAssets);
    Set<String> allAssets = new HashSet<>(sharedAssets);
    allAssets.addAll(linkedAssets);

    // Iterate over the shared and linked assets
    Iterator<String> assetsIterator = allAssets.iterator();
    while (assetsIterator.hasNext()) {
      String currentAssetId = assetsIterator.next();
      log.debug("The asset being transitioned is: {}", currentAssetId);
      String rootLevelFolderAllowedSites =
          folderHelper.getRootLevelFolderAllowedSitesPropertyValue(currentAssetId);
      log.debug("The root level folder being checked is: {}", rootLevelFolderAllowedSites);
      if (rootLevelFolderAllowedSites != null) {
        if (!rootLevelFolderAllowedSites.contains(String.valueOf(siteId))) {
          return false;
        }
      }
    }

    return true;
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.itemmanagement.service.IPSItemWorkflowService#performApproveTransition(java.lang.String, boolean)
   */
  @Override
  public PSItemTransitionResults performApproveTransition(
      String id, boolean preventIfStartDate, String comment)
      throws PSItemWorkflowServiceException, PSDataServiceException, PSNotFoundException {
    return performApproveTransition(id, preventIfStartDate, comment, null);
  }

  private PSItemTransitionResults performApproveTransition(
      String id, boolean preventIfStartDate, String comment, List<String> adhocUsers)
      throws PSItemWorkflowServiceException, PSDataServiceException, PSNotFoundException {
    rejectIfBlank("transition", "id", id);

    // Make sure user has permission for publish transition while he is approving the content
    // When the scheduled date is on
    if (!isTriggerAvailable(id, TRANSITION_TRIGGER_PUBLISH) && preventIfStartDate) {
      PSComponentSummary sum = workflowHelper.getComponentSummary(id);
      if (sum.getContentStartDate() != null) {
        throw new PSItemWorkflowServiceException(
            "When there is a publish date, you must have publishing permissions to Approve an"
                + " item.");
      }
    }

    if (!isPublishablePage(id)) {
      throw new PSItemWorkflowServiceException(
          "This page contains assets that are under another site. Before this page can be approved"
              + " or published, the assets which are no longer appropriate must be removed.");
    }

    // Transition shared assets if the trigger is approve, collect all the assets that are not
    // transitionable.
    List<PSDataItemSummary> failedAssets = new ArrayList<>();
    failedAssets = approveSharedAssets(id);

    // If there are any failed assets then don't transition the page prepare PSItemTransitionResults
    // and send it back.
    if (failedAssets.isEmpty()) {
      IPSGuid guid = idMapper.getGuid(id);
      workflowHelper.transitionRelatedNavigationItem(
          guid, IPSItemWorkflowService.TRANSITION_TRIGGER_APPROVE);
      // transition the item
      checkIn(id);
      transitionItem(
          ((PSLegacyGuid) guid).getContentId(),
          IPSItemWorkflowService.TRANSITION_TRIGGER_APPROVE,
          comment,
          adhocUsers);
    }

    PSItemTransitionResults results = new PSItemTransitionResults();
    results.setItemId(id);
    results.setFailedAssets(failedAssets);

    return results;
  }

  @Override
  @GET
  @Path("checkOut/{id}")
  public PSItemUserInfo checkOut(@PathParam("id") String id) {
    try {
      rejectIfBlank("checkOut", "id", id);

      IPSGuid guid = idMapper.getGuid(id);

      try {
        // Check out the item only if the user has assignee access or admin access.
        if (isModifiableByUser(id)) {
          PSComponentSummary summ = workflowHelper.getComponentSummary(id);
          PSLocator loc = idMapper.getLocator(guid);
          String currentUser = (String) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_USER);

          if (StringUtils.isNotEmpty(summ.getCheckoutUserName())
              && !summ.getCheckoutUserName().equals(currentUser)
              && isLocalContent(id)) {
            // need to force check in here. CMS-773.
            forceCheckInLocalContent(loc, currentUser);
          }

          PSItemStatus status = contentWs.prepareForEdit(guid);
          if (status.isDidCheckout()) {
            // Need to update the parent relationship's dependent revision for the asset
            widgetAssetRelationshipService.updateLocalRelationshipAsset(id);
          }
        }
      } catch (PSErrorException e) {
        PSDataItemSummary sum = dataItemSummaryService.find(id);

        // It's ok if the check-out failed.  The check-out user name of the returned item user info
        // will be different
        // than the current user, which will indicate that the current user cannot check the item
        // out.
        log.warn("Failed to check-out item: {}", sum.getName(), e);
      }

      IPSRequestContext ctx = securityWs.getRequestContext();
      if (ctx == null) {
        throw new PSItemWorkflowServiceException("Invalid request context for current user thread");
      }

      String currentUser = getUserName();
      int contentId = ((PSLegacyGuid) guid).getContentId();
      PSComponentSummary summary = getItemSummary(contentId);

      return new PSItemUserInfo(
          summary.getName(),
          summary.getCheckoutUserName(),
          currentUser,
          getAssignmentType(id).getLabel());
    } catch (PSItemWorkflowServiceException | PSDataServiceException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage(), Response.Status.FORBIDDEN);
    }
  }

  @Override
  @GET
  @Path("forceCheckOut/{id}")
  public PSItemUserInfo forceCheckOut(@PathParam("id") String id) {
    try {
      rejectIfBlank("forceCheckOut", "id", id);

      checkIn(id, true);
      return checkOut(id);
    } catch (PSItemWorkflowServiceException | PSDataServiceException e) {
      throw new WebApplicationException(e.getMessage());
    }
  }

  @Override
  @GET
  @Path("forceCheckIn/{id}")
  public PSNoContent forceCheckIn(@PathParam("id") String id) {
    try {
      rejectIfBlank("forceCheckIn", "id", id);

      PSDataItemSummary sum;
      try {
        sum = dataItemSummaryService.find(id);
      } catch (PSDataServiceException e) {
        if (isUndeterminedGuidType(e)) {
          throw new WebApplicationException(
              "Item not found: " + id, Response.Status.NOT_FOUND);
        }
        throw e;
      }
      if (sum == null) {
        throw new WebApplicationException("Item not found: " + id, Response.Status.NOT_FOUND);
      }

      PSAssignmentTypeEnum assignment = getAssignmentType(id);
      if (assignment != PSAssignmentTypeEnum.ADMIN) {
        throw new WebApplicationException(
            "Admin assignment is required to force check-in", Response.Status.FORBIDDEN);
      }

      PSComponentSummary component = workflowHelper.getComponentSummary(id);
      if (component == null
          || StringUtils.isBlank(component.getCheckoutUserName())) {
        throw new WebApplicationException(
            "Item is not checked out", Response.Status.CONFLICT);
      }

      return checkIn(id, true);
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSItemWorkflowServiceException | PSDataServiceException e) {
      if (isUndeterminedGuidType(e)) {
        throw new WebApplicationException("Item not found: " + id, Response.Status.NOT_FOUND);
      }
      throw new WebApplicationException(e.getMessage());
    }
  }

  @Override
  public boolean isModifiableByUser(String id)
      throws PSValidationException, PSItemWorkflowServiceException {
    rejectIfBlank("isModifiableByUser", "id", id);

    PSAssignmentTypeEnum asmtType = getAssignmentType(id);
    return asmtType == PSAssignmentTypeEnum.ASSIGNEE || asmtType == PSAssignmentTypeEnum.ADMIN;
  }

  @Override
  public Set<String> getApprovedPages(String id) throws PSValidationException, PSNotFoundException {
    rejectIfBlank("getApprovedPages", "id", id);

    return getApprovedPages(id, null);
  }

  @Override
  public Set<String> getApprovedPages(String id, String folderPath)
      throws PSValidationException, PSNotFoundException {
    rejectIfBlank("getApprovedPages", "id", id);

    PSSiteSummary resourceSiteSum = null;
    if (folderPath != null) {
      notEmpty(folderPath, "folderPath must not be empty");

      resourceSiteSum = siteDao.findByPath(folderPath);
      if (resourceSiteSum == null) {
        throw new IllegalArgumentException("folderPath must represent a valid site folder path");
      }
    }

    Set<String> pages = new HashSet<>();
    Set<String> owners = widgetAssetRelationshipService.getRelationshipOwners(id);
    for (String owner : owners) {
      if (workflowHelper.isPage(owner) && workflowHelper.isApproved(owner)) {
        if (workflowHelper.isTipRevision(owner) || workflowHelper.isQuickEdit(owner)) {
          if (folderPath != null) {
            try {
              PSPage page = pageDao.find(owner);

              // check to see if the page is in the same site as the resource
              PSSiteSummary pageSiteSum = siteDao.findByPath(page.getFolderPath());
              if (pageSiteSum.equals(resourceSiteSum)) {
                pages.add(owner);
              }
            } catch (PSDataServiceException e) {
              log.error(PSExceptionUtils.getMessageForLog(e));
              log.debug(PSExceptionUtils.getDebugMessageForLog(e));
              // continue loop so one bad entry doesn't stop all processing
            }

          } else {
            pages.add(owner);
          }
        }
      } else if (workflowHelper.isAsset(owner)) {
        pages.addAll(getApprovedPages(owner, folderPath));
      }
    }

    return pages;
  }

  @GET
  @Path("isCheckedOutToCurrentUser/{id}")
  @Produces(MediaType.TEXT_PLAIN_VALUE)
  public boolean isCheckedOutToCurrentUser(@PathParam("id") String id) {
    try {
      rejectIfBlank("isCheckedOutToCurrentUser", "id", id);

      return workflowHelper.isCheckedOutToCurrentUser(id);
    } catch (PSValidationException e) {
      throw new WebApplicationException(e.getMessage());
    }
  }

  @Override
  public PSItemUserInfo lookupCheckoutOwner(String id)
      throws PSValidationException, PSItemWorkflowServiceException {
    rejectIfBlank("lookupCheckoutOwner", "id", id);
    PSComponentSummary summary = workflowHelper.getComponentSummary(id);
    if (summary == null) {
      throw new PSItemWorkflowServiceException("Item not found");
    }
    return CheckoutOwnerInfo.fromSummary(
        id, summary.getName(), summary.getCheckoutUserName(), getUserName());
  }

  @GET
  @Path("isApproveAvailableToCurrentUser/{path:.*}")
  public boolean isApproveAvailableToCurrentUser(@PathParam("path") String path) {
    try {
      int workflowId;
      if (StringUtils.isEmpty(path)) {
        workflowId = getWorkflowId(workflowService.getDefaultWorkflowName());
      } else {
        // Normalize the JAX-RS @PathParam into a CMS logical folder path for the
        // folderHelper lookups below (same convention PSFolderHelper.getFolderPath
        // applies itself); the leading slash is a logical-path separator, not an
        // OS filesystem join, so NIO Path / File.separator do not apply (#7817).
        if (!StringUtils.startsWith(path, "/")) {
          // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7817,
          // same as #5898/#5910/#5927/#6325/#6354) — CMS logical folder path, not an OS path.
          path = "/" + path;
        }
        try {
          String folderPath = folderHelper.getFolderPath(path);
          workflowId =
              folderHelper.getValidWorkflowId(
                  folderHelper.findFolderProperties(folderHelper.findFolder(folderPath).getId()));
        } catch (Exception e) {
          log.error(PSExceptionUtils.getMessageForLog(e));
          log.debug(PSExceptionUtils.getDebugMessageForLog(e));
          throw new PSItemWorkflowServiceException(
              "Cannot determine workflow for folder: " + path, e);
        }
      }
      return workflowHelper.isApproveAvailableToCurrentUser(workflowId);
    } catch (PSItemWorkflowServiceException | PSValidationException e) {
      throw new WebApplicationException(e.getMessage());
    }
  }

  public int getWorkflowId(String workflowName)
      throws PSItemWorkflowServiceException, PSValidationException {
    rejectIfNull("getWorkflowId", "workflowName", workflowName);

    PSWorkflow workflow = getWorkflowFromName(workflowName);
    if (workflow == null) {
      throw new PSItemWorkflowServiceException("Invalid workflow: " + workflowName);
    }

    return workflow.getGUID().getUUID();
  }

  public int getStateId(String workflowName, String stateName)
      throws PSItemWorkflowServiceException {
    PSWorkflow workflow = getWorkflowFromName(workflowName);
    if (workflow == null) {
      throw new PSItemWorkflowServiceException("Invalid workflow:" + workflowName);
    }

    long stateId = -1;
    if (!StringUtils.isBlank(stateName)) {
      for (PSState state : workflow.getStates()) {
        if (state.getName().equalsIgnoreCase(stateName)) {
          stateId = state.getStateId();
          break;
        }
      }
    }

    return (int) stateId;
  }

  public boolean isTriggerAvailable(String id, String trigger) throws PSValidationException {
    rejectIfBlank("isTriggerAvailable", "id", id);
    rejectIfBlank("isTriggerAvailable", "trigger", trigger);
    return getTransitions(id).getTransitionTriggers().contains(trigger);
  }

  @Override
  public int getLocalContentWorkflowId() throws PSItemWorkflowServiceException {
    if (localContentWorkflowId > 0) {
      return localContentWorkflowId;
    }

    List<PSObjectSummary> wfs = workflowService.findWorkflowSummariesByName("LocalContent");
    if (wfs.isEmpty()) {
      throw new PSItemWorkflowServiceException(
          "Failed to find the workflow with name LocalContent");
    }
    return (int) wfs.get(0).getGUID().longValue();
  }

  /* (non-Javadoc)
   * @see com.percussion.itemmanagement.service.IPSWorkflowHelper#isModifyAllowed(java.lang.String)
   */
  @Override
  public boolean isModifyAllowed(String id)
      throws PSValidationException, PSItemWorkflowServiceException {
    notNull(id);

    PSComponentSummary sum = workflowHelper.getComponentSummary(id);

    if (isEmpty(sum.getCheckoutUserName())) {
      return isModifiableByUser(id);
    }

    return isItemCheckedOutToUser(sum);
  }

  /* (non-Javadoc)
   * @see com.percussion.itemmanagement.service.IPSItemWorkflowService#isCheckedOutToSomeoneElse(java.lang.String)
   */
  @Override
  public boolean isCheckedOutToSomeoneElse(String id) throws PSValidationException {
    rejectIfBlank("isCheckedOutToSomeoneElse", "id", id);

    return workflowHelper.isCheckedOutToSomeoneElse(id);
  }

  /**
   * Gets the workflow for the specified workflow name.
   *
   * @param workflowName assumed not <code>null</code>.
   * @return the workflow object, may be <code>null</code> if the workflow could not be found.
   */
  private PSWorkflow getWorkflowFromName(String workflowName) {
    PSWorkflow workflow = null;

    List<PSWorkflow> workflows = workflowService.findWorkflowsByName(workflowName);
    if (!workflows.isEmpty()) {
      workflow = workflows.get(0);
    }

    return workflow;
  }

  /**
   * Gets the highest assignment type of the current user for the specified item in its current
   * state.
   *
   * @param id the ID of the item, assumed not blank.
   * @return the assignment type value, never <code>null</code>.
   */
  private PSAssignmentTypeEnum getAssignmentType(String id) throws PSItemWorkflowServiceException {
    PSAssignmentTypeEnum psAssignmentTypeEnum = null;
    try {
      List<PSAssignmentTypeEnum> atypes =
          systemService.getContentAssignmentTypes(asList(idMapper.getGuid(id)));
      if (!atypes.isEmpty()) {
        psAssignmentTypeEnum = atypes.get(0);
      }
    } catch (PSSystemException e) {
      String msg = "Failed to get assignment type for item id = " + id;
      log.error("{}, Error: {}", msg, PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new PSItemWorkflowServiceException(msg, e);
    }
    return psAssignmentTypeEnum;
  }

  /**
   * Checks if the current item is local content to a page.
   *
   * @param id the ID of the item to check.
   * @return <code>true</code> if item is local content.
   */
  private boolean isLocalContent(String id) {
    try {
      log.debug("Determing if item is local content with id: {}", id);
      PSRelationshipFilter filter = new PSRelationshipFilter();
      filter.setName(PSWidgetAssetRelationshipService.LOCAL_ASSET_WIDGET_REL_FILTER);
      filter.limitToOwnerRevision(true);
      filter.setDependentId((new PSLegacyGuid(id)).getContentId());
      List<PSRelationship> rels = systemWs.loadRelationships(filter);
      return !rels.isEmpty();
    } catch (PSErrorException e) {
      // if there is an error determining if content is local, we return false
      // and fall back to previous behavior prior to force checking in local content.
      log.error(
          "Error checking if content with id: {} is local content. Error: {}",
          id,
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      return false;
    }
  }

  /**
   * Transitions all shared, shared linked assets of the specified item, according to the specified
   * trigger.
   *
   * @param id assumed not blank.
   * @return list of {@link PSAsset} objects representing assets which could not be transitioned
   *     either due to an error or if the items are checked out to a different user. Never <code>
   *     null</code>, may be empty.
   */
  private List<PSDataItemSummary> approveSharedAssets(String id)
      throws PSDataServiceException, PSNotFoundException {
    Set<String> sharedAssetIds = new HashSet<>();
    sharedAssetIds.addAll(widgetAssetRelationshipService.getSharedAssets(id));
    sharedAssetIds.addAll(widgetAssetRelationshipService.getLinkedAssets(id));
    // build a list of assets which could not be transitioned
    List<PSDataItemSummary> failedAssets = new ArrayList<>();
    Map<String, List<String>> wfStatesMap = getApprovalWorkflowStates();

    // transition the shared items
    for (String tid : sharedAssetIds) {
      PSDataItemSummary asset = null;
      PSComponentSummary sum = workflowHelper.getComponentSummary(tid);
      List<String> stateIds = wfStatesMap.get(sum.getWorkflowAppId() + "");
      // Skip the assets that don't have approve transition from the state they are in.
      if (!stateIds.contains(sum.getContentStateId() + "")) {
        continue;
      }

      if (recycleService.isInRecycler(tid)) {
        continue;
      }

      if (isAssetTransitionable(tid)) {
        try {
          PSLegacyGuid guid = (PSLegacyGuid) idMapper.getGuid(tid);
          transitionItem(guid.getContentId(), TRANSITION_TRIGGER_APPROVE, null, null);
        } catch (PSErrorException e) {
          asset = dataItemSummaryService.find(tid);
        }
      } else {
        asset = dataItemSummaryService.find(tid);
      }

      if (asset != null) {
        failedAssets.add(asset);
      }
    }

    return failedAssets;
  }

  /**
   * Determines if the specified asset can be transitioned or not. Returns false if user doesn't
   * have the write permissions to the folder. Returns false if the user does not have permission to
   * approval transition from content's current state.
   *
   * @param id the ID of the asset, assumed not blank
   * @return <code>false</code> if it can be transitioned.
   */
  private boolean isAssetTransitionable(String id) throws PSValidationException {
    // does current user have at least WRITE access to its parent folder?
    IPSGuid folderId = folderHelper.getParentFolderId(idMapper.getGuid(id), false);
    if (folderId != null) {
      PSFolderPermission.Access access =
          folderHelper.getFolderAccessLevel(idMapper.getString(folderId));
      if (access == PSFolderPermission.Access.READ) {
        return false;
      }
    }

    PSComponentSummary sum = workflowHelper.getComponentSummary(id);

    // Check whether the user through his roles has permission to approve the asset
    if (!isTriggerAvailable(id, IPSItemWorkflowService.TRANSITION_TRIGGER_APPROVE)) {
      return false;
    }

    // is the item checked out?
    if (isEmpty(sum.getCheckoutUserName())) {
      return true;
    }

    // check in the item before transition (next call) if item is checked out by current user
    if (isItemCheckedOutToUser(sum)) {
      try {
        checkIn(id);
        return true;
      } catch (Exception e) {
        log.warn("Cannot checkin item {}", id);
      }
    }
    // the item must be checked out by other user or failed to checkin
    return false;
  }

  /**
   * Helper method to get a map of workflow ids and list of state ids that have approve transition.
   *
   * @return Map workflow id and list of state id map nver <code>null</code> may be empty.
   */
  private Map<String, List<String>> getApprovalWorkflowStates() {
    Map<String, List<String>> wfMap = new HashMap<>();
    List<PSWorkflow> workflows = workflowService.findWorkflowsByName("");
    for (PSWorkflow psWorkflow : workflows) {
      List<String> statesList = new ArrayList<>();
      wfMap.put(psWorkflow.getGUID().getUUID() + "", statesList);
      for (PSState psState : psWorkflow.getStates()) {
        List<PSTransition> trans = psState.getTransitions();
        for (PSTransition psTransition : trans) {
          if (psTransition.getName().equalsIgnoreCase(TRANSITION_TRIGGER_APPROVE)) {
            statesList.add(psState.getGUID().getUUID() + "");
            break;
          }
        }
      }
    }
    return wfMap;
  }

  /** Logger for this service. */
  public static final Logger log = LogManager.getLogger(PSItemWorkflowService.class);

  /**
   * Member variable that stores the local content workflow id initialized in the first call to
   * method getLocalContentWorkflowId.
   */
  private int localContentWorkflowId = -1;

  @Override
  @POST
  @Consumes(MediaType.APPLICATION_JSON_VALUE)
  @Produces(MediaType.APPLICATION_JSON_VALUE)
  @Path("/bulkApprove")
  public String bulkApprove(PSApprovableItems items) {
    try {
      // Execute import job
      long jobId = asyncJobService.startJob(BULK_APPROVAL_JOB_BEAN, items);
      return "" + jobId;
    } catch (IPSFolderService.PSWorkflowNotFoundException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage());
    }
  }

  @Override
  @GET
  @Consumes(MediaType.APPLICATION_JSON_VALUE)
  @Produces(MediaType.APPLICATION_JSON_VALUE)
  @Path("/bulkApprove/status/full/{jobId}")
  public PSBulkApprovalJobStatus getApprovalStatusFull(@PathParam("jobId") String jobId) {
    return getBulkApproveStatus(jobId, true);
  }

  @Override
  @GET
  @Consumes(MediaType.APPLICATION_JSON_VALUE)
  @Produces(MediaType.APPLICATION_JSON_VALUE)
  @Path("/bulkApprove/status/processed/{jobId}")
  public PSBulkApprovalJobStatus getApprovalStatusProcessed(@PathParam("jobId") String jobId) {
    return getBulkApproveStatus(jobId, false);
  }

  /**
   * Gets the status of the bulk approval job, recognized by the supplied jobId.
   *
   * @param jobId must not be <code>null</code>
   * @param isFull whether returned result requires all items or only processed items, if <code>true
   *     </code> returned object will have all items set, if false only processed items set.
   * @return approval job status never <code>null</code>
   */
  public PSBulkApprovalJobStatus getBulkApproveStatus(String jobId, boolean isFull) {
    PSBulkApprovalJobStatus approvalJob = new PSBulkApprovalJobStatus();
    if (!StringUtils.isNumeric(jobId)) {
      throw new IllegalArgumentException("jobId must be a number.");
    }
    long job = Long.parseLong(jobId);
    approvalJob.setJobId(job);

    PSAsyncJobStatus jobStatus = asyncJobService.getJobStatus(job);
    if (jobStatus == null) {
      approvalJob.setStatus("JOBNOTFOUND");
    } else {
      PSApprovableItems jobResult = (PSApprovableItems) asyncJobService.getJobResult(job);

      PSApprovableItems items = new PSApprovableItems();

      if (isFull) {
        items.setApprovableItems(jobResult.getApprovableItems());
      } else {
        items.setProcessedItems(jobResult.getProcessedItems());
      }

      items.setErrors(jobResult.getErrors());

      approvalJob.setItems(items);
      approvalJob.setJobId(job);

      if (jobStatus.getStatus().equals(IPSAsyncJob.COMPLETE_STATUS)) {
        approvalJob.setStatus("COMPLETED");
      } else if (jobStatus.getStatus().equals(IPSAsyncJob.ABORT_STATUS)) {
        approvalJob.setStatus("FAILED");
      } else {
        approvalJob.setStatus("PROCESSING");
      }
    }
    return approvalJob;
  }

  @Override
  public boolean isStagingOptionAvailable(String id)
      throws PSValidationException, IPSGenericDao.LoadException {
    boolean result = false;
    PSComponentSummary sum = workflowHelper.getComponentSummary(id);
    if (workflowHelper.isItemInStagingState(sum.getContentId())) {
      int wfId = sum.getWorkflowAppId();
      List<String> stgRoles = workflowHelper.getStagingRoles(wfId);
      List<String> userRoles = getUserRoles();
      stgRoles.retainAll(userRoles);
      result = !stgRoles.isEmpty();
    }
    return result;
  }

  @Override
  public boolean isRemoveFromStagingOptionAvailable(String id)
      throws PSValidationException, IPSGenericDao.LoadException {
    boolean result = false;
    PSComponentSummary sum = workflowHelper.getComponentSummary(id);
    if (workflowHelper.isArchived(id)) {
      int wfId = sum.getWorkflowAppId();
      List<String> stgRoles = workflowHelper.getStagingRoles(wfId);
      List<String> userRoles = getUserRoles();
      stgRoles.retainAll(userRoles);
      result = !stgRoles.isEmpty();
    }
    return result;
  }

  @Override
  public boolean isQuickEditTriggerAvailableForPendingOrLivePage(
      String id, String trigger, String currentState) throws PSValidationException {

    boolean isQuickEditTriggerAvailableForPendingOrLivePage = false;
    rejectIfBlank("isTriggerAvailable", "id", id);
    rejectIfBlank("isTriggerAvailable", "trigger", trigger);
    var state = workflowHelper.getState(id);
    if (state.getName().equalsIgnoreCase(currentState)) {
      var transitionTriggerList = getTransitions(id).getTransitionTriggers();
      isQuickEditTriggerAvailableForPendingOrLivePage =
          transitionTriggerList.stream()
              .anyMatch(transitionTrigger -> transitionTrigger.equalsIgnoreCase(trigger));
    }

    return isQuickEditTriggerAvailableForPendingOrLivePage;
  }
}
