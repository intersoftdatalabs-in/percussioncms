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

package com.percussion.apibridge;

import com.percussion.extension.IPSWorkflowAction;
import com.percussion.extension.PSExtensionException;
import com.percussion.extension.PSExtensionRef;
import com.percussion.extensions.IPSExtensionService;
import com.percussion.rest.Guid;
import com.percussion.rest.contenttypes.NamedObjectRef;
import com.percussion.rest.workflows.IWorkflowsAdaptor;
import com.percussion.rest.workflows.WorkflowContentTypesDesignLockException;
import com.percussion.rest.workflows.WorkflowAgingIntervalWrite;
import com.percussion.rest.workflows.WorkflowAgingSystemFieldWrite;
import com.percussion.rest.workflows.WorkflowAgingTransitionWrite;
import com.percussion.rest.workflows.WorkflowCreate;
import com.percussion.rest.workflows.WorkflowGraph;
import com.percussion.rest.workflows.WorkflowNotificationDef;
import com.percussion.rest.workflows.WorkflowNotificationDefList;
import com.percussion.rest.workflows.WorkflowNotificationDefWrite;
import com.percussion.rest.workflows.WorkflowRename;
import com.percussion.rest.workflows.WorkflowStepRoleAdd;
import com.percussion.rest.workflows.WorkflowStepRoleAssignment;
import com.percussion.rest.workflows.WorkflowStepRoleAssignmentList;
import com.percussion.rest.workflows.WorkflowStepRoleAssignmentWrite;
import com.percussion.rest.workflows.WorkflowStepRoleAdhocWrite;
import com.percussion.rest.workflows.WorkflowStepRoleInboxWrite;
import com.percussion.rest.workflows.WorkflowStepRoleNotifyWrite;
import com.percussion.rest.workflows.WorkflowStepWrite;
import com.percussion.rest.workflows.WorkflowSummary;
import com.percussion.rest.workflows.WorkflowTransitionNotification;
import com.percussion.rest.workflows.WorkflowTransitionNotificationList;
import com.percussion.rest.workflows.WorkflowTransitionNotificationWrite;
import com.percussion.rest.workflows.WorkflowTransitionWrite;
import com.percussion.rest.workflows.WorkflowUpdate;
import com.percussion.services.catalog.IPSCatalogSummary;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.contentmgr.IPSContentMgr;
import com.percussion.services.contentmgr.IPSNodeDefinition;
import com.percussion.services.contentmgr.PSContentMgrLocator;
import com.percussion.services.contentmgr.data.PSContentTypeWorkflow;
import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.PSWorkflowServiceLocator;
import com.percussion.services.workflow.data.PSAgingTransition;
import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSNotification;
import com.percussion.services.workflow.data.PSNotificationDef;
import com.percussion.services.workflow.data.PSTransition;
import com.percussion.services.workflow.data.PSTransitionBase;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.services.workflow.data.PSWorkflowRole;
import com.percussion.share.dao.IPSGenericDao;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.PSErrorsException;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.content.PSContentWsLocator;
import com.percussion.workflow.data.PSUiWorkflow;
import com.percussion.workflow.data.PSUiWorkflowStep;
import com.percussion.workflow.data.PSUiWorkflowStepRole;
import com.percussion.workflow.data.PSUiWorkflowStepRoleTransition;
import com.percussion.workflow.PSWorkFlowUtils;
import com.percussion.workflow.service.IPSSteppedWorkflowService;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.net.URI;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import java.util.function.LongSupplier;
import javax.jcr.RepositoryException;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * SY-06 workflow → content-type associations for public REST.
 *
 * <p>GET lists content types linked to a workflow via {@link
 * IPSContentMgr#findNodeDefinitionsByWorkflow}. PUT full-replaces that set using {@link
 * IPSContentDesignWs#loadAssociatedWorkflows} / {@link
 * IPSContentDesignWs#saveAssociatedWorkflows} (same association API Workbench uses when deleting a
 * workflow). Unlike CD-08 ({@code PUT .../contenttypes/{id}/allowedWorkflows}), this path acquires
 * a design lock on each affected content type and releases it on save.
 */
@PSSiteManageBean
public class WorkflowsAdaptor implements IWorkflowsAdaptor {

  private static final Logger log = LogManager.getLogger(WorkflowsAdaptor.class);

  static final String ADMIN_REQUIRED = "Admin role required to read or write workflow associations";

  /** Max workflow name length enforced by the stepped workflow editor. */
  static final int WORKFLOW_NAME_MAX_LENGTH = 50;

  /** {@code NOTIFICATIONS.SUBJECT} column size (cmsTableDef.xml). */
  static final int NOTIFICATION_SUBJECT_MAX_LENGTH = 998;

  /** {@code NOTIFICATIONS.DESCRIPTION} column size (cmsTableDef.xml). */
  static final int NOTIFICATION_DESCRIPTION_MAX_LENGTH = 255;

  /**
   * {@code TRANSITIONNOTIFICATIONS.ADDITIONALRECIPIENTLIST} and {@code CCLIST} column size
   * (cmsTableDef.xml). Addresses are stored comma-joined, so the joined length is what fits.
   */
  static final int NOTIFICATION_ADDRESS_LIST_MAX_LENGTH = 1024;

  static final String PACKAGED_WORKFLOW_FORBIDDEN =
      "Packaged or default workflows cannot be modified from this surface";

  private final IPSContentDesignWs designWs;
  private final IPSWorkflowService workflowService;
  private final IPSContentMgr contentMgr;
  private final BooleanSupplier adminChecker;

  @Autowired(required = false)
  private IPSUserService userService;

  /**
   * Optional Spring bean used to list and validate registered {@code IPSWorkflowAction}
   * extensions for transition actions.
   */
  @Autowired(required = false)
  private IPSExtensionService extensionService;

  /** Package-visible so tests can supply a stub registry of workflow actions. */
  void setExtensionService(IPSExtensionService extensionService) {
    this.extensionService = extensionService;
  }

  /**
   * Stepped editor service (same backend the workflow-admin editor uses for create). Field-injected
   * optional so unit tests can install a mock via the 5-arg constructor; production Spring always
   * provides the {@code steppedWorkflowService} bean in the Rhythmyx webapp.
   */
  @Autowired(required = false)
  private IPSSteppedWorkflowService steppedWorkflowService;

  /**
   * Writes the single system default-workflow name. Production uses {@link
   * PSWorkFlowUtils#setDefaultWorkflowName}; tests install an in-memory writer.
   */
  private Consumer<String> defaultWorkflowWriter = PSWorkFlowUtils::setDefaultWorkflowName;

  /** Package-visible so unit tests do not touch rxworkflow.properties. */
  void setDefaultWorkflowWriter(Consumer<String> defaultWorkflowWriter) {
    this.defaultWorkflowWriter =
        defaultWorkflowWriter != null
            ? defaultWorkflowWriter
            : PSWorkFlowUtils::setDefaultWorkflowName;
  }

  /** New workflow guids for copy. Production uses the guid manager; tests inject a fixed guid. */
  private final WorkflowGuidFactory guidFactory;

  /**
   * Allocates notification-definition ids. Production uses the guid manager; unit tests inject a
   * deterministic supplier so they do not touch the guid manager.
   */
  private LongSupplier notificationIdFactory =
      () ->
          PSGuidManagerLocator.getGuidMgr()
              .createGuid(PSTypeEnum.WORKFLOW_NOTIFICATION)
              .longValue();

  /** Package-visible so unit tests can pin notification ids. */
  void setNotificationIdFactory(LongSupplier notificationIdFactory) {
    this.notificationIdFactory =
        notificationIdFactory != null
            ? notificationIdFactory
            : () ->
                PSGuidManagerLocator.getGuidMgr()
                    .createGuid(PSTypeEnum.WORKFLOW_NOTIFICATION)
                    .longValue();
  }

  public WorkflowsAdaptor() {
    this(
        PSContentWsLocator.getContentDesignWebservice(),
        PSWorkflowServiceLocator.getWorkflowService(),
        PSContentMgrLocator.getContentMgr(),
        null);
  }

  /** Package-visible for unit tests. {@code null} adminChecker uses {@link #isCurrentUserAdmin()}. */
  WorkflowsAdaptor(
      IPSContentDesignWs designWs,
      IPSWorkflowService workflowService,
      IPSContentMgr contentMgr,
      BooleanSupplier adminChecker) {
    this(designWs, workflowService, contentMgr, adminChecker, null);
  }

  /** Package-visible for unit tests covering create. {@code null} stepped service fails create. */
  WorkflowsAdaptor(
      IPSContentDesignWs designWs,
      IPSWorkflowService workflowService,
      IPSContentMgr contentMgr,
      BooleanSupplier adminChecker,
      IPSSteppedWorkflowService steppedWorkflowService) {
    this(
        designWs,
        workflowService,
        contentMgr,
        adminChecker,
        steppedWorkflowService,
        () -> PSGuidManagerLocator.getGuidMgr().createGuid(PSTypeEnum.WORKFLOW));
  }

  /** Package-visible for copy tests that must not touch the guid manager. */
  WorkflowsAdaptor(
      IPSContentDesignWs designWs,
      IPSWorkflowService workflowService,
      IPSContentMgr contentMgr,
      BooleanSupplier adminChecker,
      IPSSteppedWorkflowService steppedWorkflowService,
      WorkflowGuidFactory guidFactory) {
    this.designWs = designWs;
    this.workflowService = workflowService;
    this.contentMgr = contentMgr;
    this.adminChecker = adminChecker != null ? adminChecker : this::isCurrentUserAdmin;
    this.steppedWorkflowService = steppedWorkflowService;
    this.guidFactory =
        guidFactory != null
            ? guidFactory
            : () -> PSGuidManagerLocator.getGuidMgr().createGuid(PSTypeEnum.WORKFLOW);
  }

  /** Supplies a fresh workflow guid when copying. */
  @FunctionalInterface
  interface WorkflowGuidFactory {
    IPSGuid newWorkflowGuid();
  }

  @Override
  public List<NamedObjectRef> getAllowedContentTypes(URI baseUri, String idOrName) {
    requireAdmin();
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      return null;
    }
    return listAssociatedContentTypes(workflow.getGUID());
  }

  @Override
  public List<NamedObjectRef> setAllowedContentTypes(
      URI baseUri, String idOrName, List<NamedObjectRef> allowedContentTypes) {
    requireAdmin();
    requireSessionUserForWrite();
    if (allowedContentTypes == null) {
      throw new IllegalArgumentException("allowedContentTypes is required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      return null;
    }
    IPSGuid wfGuid = workflow.getGUID();
    Set<Long> desiredCtUuids = resolveDesiredContentTypeUuids(allowedContentTypes);
    Set<Long> currentCtUuids = currentAssociatedContentTypeUuids(wfGuid);

    Set<Long> toAdd = new LinkedHashSet<>(desiredCtUuids);
    toAdd.removeAll(currentCtUuids);
    Set<Long> toRemove = new LinkedHashSet<>(currentCtUuids);
    toRemove.removeAll(desiredCtUuids);

    for (Long ctUuid : toAdd) {
      addWorkflowAssociation(ctUuid, wfGuid);
    }
    for (Long ctUuid : toRemove) {
      removeWorkflowAssociation(ctUuid, wfGuid);
    }
    return listAssociatedContentTypes(wfGuid);
  }

  @Override
  public WorkflowSummary createWorkflow(URI baseUri, WorkflowCreate body) {
    requireAdmin();
    requireSessionUserForWrite();
    String name = validateWorkflowCreateName(body);
    IPSSteppedWorkflowService stepped = requireSteppedService();
    requireWorkflowNameUnique(stepped, name);
    PSUiWorkflow created = saveNewWorkflow(stepped, name, body);
    return toWorkflowSummary(created, body);
  }

  @Override
  public WorkflowSummary copyWorkflow(URI baseUri, String idOrName, WorkflowCreate body) {
    requireAdmin();
    requireSessionUserForWrite();
    String name = validateWorkflowCreateName(body);
    IPSSteppedWorkflowService stepped = requireSteppedService();
    requireWorkflowNameUnique(stepped, name);
    PSWorkflow source = resolveWorkflow(idOrName);
    if (source == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    String description = body.getDescription() != null ? body.getDescription().trim() : null;
    PSWorkflow copy =
        WorkflowCopier.copy(source, name, guidFactory.newWorkflowGuid(), description);
    workflowService.saveWorkflow(copy);
    PSUiWorkflow ui = lookupUiWorkflowOptional(name);
    WorkflowSummary summary = new WorkflowSummary();
    summary.setWorkflowName(name);
    summary.setWorkflowDescription(copy.getDescription() != null ? copy.getDescription() : "");
    summary.setDefaultWorkflow(ui != null && ui.isDefaultWorkflow());
    return summary;
  }

  @Override
  public WorkflowSummary updateWorkflow(URI baseUri, String idOrName, WorkflowUpdate body) {
    requireAdmin();
    requireSessionUserForWrite();
    if (body == null) {
      throw new IllegalArgumentException("Workflow update body is required");
    }
    String requestedName = body.getName() != null ? body.getName().trim() : "";
    if (requestedName.isEmpty()) {
      throw new IllegalArgumentException("Workflow update body name is required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    String resolvedName = workflow.getName();
    if (!requestedName.equalsIgnoreCase(resolvedName)) {
      throw new IllegalArgumentException(
          "Workflow update body name does not match path idOrName: "
              + requestedName
              + " != "
              + resolvedName);
    }
    applyDescriptionAllowClear(resolvedName, body.getDescription());
    PSUiWorkflow refreshed = lookupUiWorkflow(resolvedName);
    return toWorkflowSummary(refreshed, resolvedName, body.getDescription());
  }

  @Override
  public WorkflowSummary renameWorkflow(URI baseUri, String idOrName, WorkflowRename body) {
    requireAdmin();
    requireSessionUserForWrite();
    String newName = validateRenameName(body);
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    String resolvedName = workflow.getName();
    PSUiWorkflow existing = lookupUiWorkflow(resolvedName);
    if (existing == null) {
      throw new IllegalStateException("Could not load workflow for rename: " + resolvedName);
    }
    if (newName.equals(resolvedName)) {
      return toWorkflowSummary(existing, resolvedName, null);
    }
    PSUiWorkflow payload = new PSUiWorkflow();
    payload.setWorkflowName(newName);
    payload.setPreviousWorkflowName(resolvedName);
    payload.setDefaultWorkflow(false);
    payload.setStagingRoleNames(existing.getStagingRoleNames());
    IPSSteppedWorkflowService stepped = requireSteppedService();
    try {
      PSUiWorkflow saved = stepped.updateWorkflow(resolvedName, payload);
      String savedName =
          saved != null && StringUtils.isNotBlank(saved.getWorkflowName())
              ? saved.getWorkflowName()
              : newName;
      return toWorkflowSummary(saved != null ? saved : existing, savedName, null);
    } catch (IPSSteppedWorkflowService.PSWorkflowEditorServiceException e) {
      throw mapRenameException(e);
    } catch (IPSGenericDao.LoadException | IPSGenericDao.SaveException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Could not rename workflow";
      throw new WebApplicationException(msg, e, 500);
    }
  }

  @Override
  public WorkflowSummary setDefaultWorkflow(URI baseUri, String idOrName) {
    requireAdmin();
    requireSessionUserForWrite();
    if (idOrName == null || idOrName.trim().isEmpty()) {
      throw new IllegalArgumentException("idOrName is required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    String resolvedName = workflow.getName();
    defaultWorkflowWriter.accept(resolvedName);
    PSUiWorkflow refreshed = lookupUiWorkflow(resolvedName);
    WorkflowSummary summary = toWorkflowSummary(refreshed, resolvedName, null);
    // The property write is the source of truth; the stepped lookup may still
    // report the previous name until the workflow service re-reads it.
    summary.setDefaultWorkflow(true);
    return summary;
  }

  @Override
  public void deleteWorkflow(URI baseUri, String idOrName) {
    requireAdmin();
    requireSessionUserForWrite();
    if (idOrName == null || idOrName.trim().isEmpty()) {
      throw new IllegalArgumentException("idOrName is required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    String resolvedName = workflow.getName();
    IPSSteppedWorkflowService stepped = requireSteppedService();
    try {
      // Stepped delete looks up by name only; resolve uuid/guid first (same as PUT).
      stepped.deleteWorkflow(resolvedName);
    } catch (IPSSteppedWorkflowService.PSWorkflowEditorServiceException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "";
      if (msg.toLowerCase().contains("system workflow")) {
        throw new WebApplicationException(
            msg.isEmpty() ? "Workflow is a system workflow" : msg, 409);
      }
      if (msg.toLowerCase().contains("contains associated items")
          || msg.toLowerCase().contains("still have items")) {
        throw new WebApplicationException(
            msg.isEmpty() ? "Workflow still has associated items" : msg, 409);
      }
      if (msg.toLowerCase().contains("can't find the workflow")
          || msg.toLowerCase().contains("invalid workflow")) {
        throw new WebApplicationException(
            msg.isEmpty() ? "Workflow not found: " + idOrName : msg, 404);
      }
      throw new WebApplicationException(
          msg.isEmpty() ? "Could not delete workflow" : msg, 500);
    }
  }

  @Override
  public WorkflowSummary createWorkflowStep(URI baseUri, String idOrName, WorkflowStepWrite body) {
    requireAdmin();
    requireSessionUserForWrite();
    String stepName = validateStepName(body);
    validateStepFields(body);
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    String resolvedName = workflow.getName();
    PSUiWorkflow existing = lookupUiWorkflow(resolvedName);
    String after = resolveAfterStep(body, existing);
    IPSSteppedWorkflowService stepped = requireSteppedService();
    PSUiWorkflow payload = buildStepPayload(resolvedName, stepName, after, body);
    try {
      PSUiWorkflow saved = stepped.createStep(resolvedName, stepName, payload);
      return toWorkflowSummary(saved, resolvedName, null);
    } catch (IPSSteppedWorkflowService.PSWorkflowEditorServiceException e) {
      throw mapStepEditorException(e, true);
    }
  }

  @Override
  public WorkflowSummary updateWorkflowStep(
      URI baseUri, String idOrName, String stepName, WorkflowStepWrite body) {
    requireAdmin();
    requireSessionUserForWrite();
    String newName = validateStepName(body);
    validateStepFields(body);
    if (stepName == null || stepName.trim().isEmpty()) {
      throw new IllegalArgumentException("Step name is required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    String resolvedName = workflow.getName();
    String current = stepName.trim();
    IPSSteppedWorkflowService stepped = requireSteppedService();
    // The stepped update replaces the step's whole transition list with the
    // payload's, so retained roles must carry their existing transitions
    // (Submit/Reject/custom) forward instead of a Submit-only rebuild —
    // otherwise any metadata edit destroys the step's transition config
    // (#8544 Erlang BLOCK). New roles still default to Submit.
    Map<String, PSUiWorkflowStepRole> preservedRoles =
        preservedStepRoles(lookupUiWorkflow(resolvedName), current);
    PSUiWorkflow payload = buildStepPayload(resolvedName, newName, current, body, preservedRoles);
    try {
      PSUiWorkflow saved = stepped.updateStep(resolvedName, current, payload);
      return toWorkflowSummary(saved, resolvedName, null);
    } catch (IPSSteppedWorkflowService.PSWorkflowEditorServiceException e) {
      throw mapStepEditorException(e, false);
    }
  }

  @Override
  public WorkflowGraph getWorkflowGraph(URI baseUri, String idOrName) {
    requireAdmin();
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    String name = workflow.getName() != null ? workflow.getName() : "";
    boolean packaged = isPackagedWorkflowName(name);
    boolean defaultWorkflow = false;
    PSUiWorkflow ui = lookupUiWorkflowOptional(name);
    if (ui != null && ui.isDefaultWorkflow()) {
      defaultWorkflow = true;
      packaged = true;
    }
    WorkflowGraph graph =
        WorkflowGraphProjector.project(
            name, packaged, defaultWorkflow, workflow.getStates(), workflow.getRoles());
    IPSGuid wfGuid = workflow.getGUID();
    graph.setGuid(wfGuid == null ? null : ApiUtils.convertGuid(wfGuid));
    graph.setTransitionActions(listWorkflowActions());
    return graph;
  }

  /**
   * Registered {@code IPSWorkflowAction} extension FQNs that may be assigned to a transition.
   * Returns an empty list when no extension service is configured or the registry cannot be read.
   */
  List<String> listWorkflowActions() {
    if (extensionService == null) {
      return new ArrayList<>();
    }
    Set<String> actions = new LinkedHashSet<>();
    try {
      Iterator<PSExtensionRef> refs =
          extensionService.getExtensionNames(
              "Java", null, IPSWorkflowAction.class.getName(), null);
      while (refs != null && refs.hasNext()) {
        PSExtensionRef ref = refs.next();
        if (ref != null && StringUtils.isNotBlank(ref.getFQN())) {
          actions.add(ref.getFQN().trim());
        }
      }
    } catch (PSExtensionException | RuntimeException e) {
      log.warn("Could not list registered workflow actions: {}", e.getMessage());
    }
    return new ArrayList<>(actions);
  }

  /**
   * Canonical action FQN or {@code null} when blank. Rejects a non-blank value that does not match
   * a registered {@code IPSWorkflowAction} extension.
   */
  private String normalizeTransitionAction(String raw) {
    String action = StringUtils.trimToNull(raw);
    if (action == null) {
      return null;
    }
    if (!listWorkflowActions().contains(action)) {
      throw new IllegalArgumentException("Unknown workflow transition action: " + action);
    }
    return action;
  }

  @Override
  public WorkflowGraph deleteWorkflowTransition(
      URI baseUri, String idOrName, String fromStep, String label, String toStep) {
    requireAdmin();
    requireSessionUserForWrite();
    if (StringUtils.isBlank(fromStep) || StringUtils.isBlank(label)) {
      throw new IllegalArgumentException("from and label are required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> before = workflow.getStates() != null ? workflow.getStates() : List.of();
    int stepCount = before.size();
    WorkflowTransitionRemover.removeOne(before, fromStep, label, toStep);
    if (workflow.getStates() == null || workflow.getStates().size() != stepCount) {
      throw new IllegalStateException("Deleting a transition must not delete steps");
    }
    workflowService.saveWorkflow(workflow);
    return getWorkflowGraph(baseUri, idOrName);
  }

  @Override
  public WorkflowGraph updateTransitionCommentRequired(
      URI baseUri,
      String idOrName,
      String fromStep,
      String label,
      String toStep,
      boolean commentRequired) {
    requireAdmin();
    requireSessionUserForWrite();
    if (StringUtils.isBlank(fromStep) || StringUtils.isBlank(label)) {
      throw new IllegalArgumentException("from and label are required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    int stepCount = states.size();
    WorkflowTransitionCommentFlag.apply(states, fromStep, label, toStep, commentRequired);
    if (workflow.getStates() == null || workflow.getStates().size() != stepCount) {
      throw new IllegalStateException("Updating a comment flag must not delete steps");
    }
    workflowService.saveWorkflow(workflow);
    return getWorkflowGraph(baseUri, idOrName);
  }

  @Override
  public WorkflowGraph updateTransitionAction(
      URI baseUri,
      String idOrName,
      String fromStep,
      String label,
      String toStep,
      String transitionAction) {
    requireAdmin();
    requireSessionUserForWrite();
    if (StringUtils.isBlank(fromStep) || StringUtils.isBlank(label)) {
      throw new IllegalArgumentException("from and label are required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    int stepCount = states.size();
    int transitionCount = countTransitions(states);
    String action = normalizeTransitionAction(transitionAction);
    WorkflowTransitionActionWriter.apply(states, fromStep, label, toStep, action);
    if (workflow.getStates() == null || workflow.getStates().size() != stepCount) {
      throw new IllegalStateException("Updating a transition action must not delete steps");
    }
    if (countTransitions(workflow.getStates()) != transitionCount) {
      throw new IllegalStateException(
          "Updating a transition action must not add or delete transitions");
    }
    workflowService.saveWorkflow(workflow);
    return getWorkflowGraph(baseUri, idOrName);
  }

  @Override
  public WorkflowGraph updateTransitionApprovalsRequired(
      URI baseUri,
      String idOrName,
      String fromStep,
      String label,
      String toStep,
      int approvalsRequired) {
    requireAdmin();
    requireSessionUserForWrite();
    if (StringUtils.isBlank(fromStep) || StringUtils.isBlank(label)) {
      throw new IllegalArgumentException("from and label are required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    int stepCount = states.size();
    WorkflowTransitionApprovalCount.apply(states, fromStep, label, toStep, approvalsRequired);
    if (workflow.getStates() == null || workflow.getStates().size() != stepCount) {
      throw new IllegalStateException("Updating approvals required must not delete steps");
    }
    workflowService.saveWorkflow(workflow);
    return getWorkflowGraph(baseUri, idOrName);
  }

  @Override
  public WorkflowGraph updateTransitionDefault(
      URI baseUri,
      String idOrName,
      String fromStep,
      String label,
      String toStep,
      boolean defaultTransition) {
    requireAdmin();
    requireSessionUserForWrite();
    if (StringUtils.isBlank(fromStep) || StringUtils.isBlank(label)) {
      throw new IllegalArgumentException("from and label are required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    int stepCount = states.size();
    WorkflowTransitionDefaultFlag.apply(states, fromStep, label, toStep, defaultTransition);
    if (workflow.getStates() == null || workflow.getStates().size() != stepCount) {
      throw new IllegalStateException("Marking a default transition must not delete steps");
    }
    workflowService.saveWorkflow(workflow);
    return getWorkflowGraph(baseUri, idOrName);
  }

  @Override
  public WorkflowGraph restrictTransitionToOneRole(
      URI baseUri,
      String idOrName,
      String fromStep,
      String label,
      String toStep,
      String roleName) {
    requireAdmin();
    requireSessionUserForWrite();
    if (StringUtils.isBlank(fromStep) || StringUtils.isBlank(label)) {
      throw new IllegalArgumentException("from and label are required");
    }
    if (StringUtils.isBlank(roleName)) {
      throw new IllegalArgumentException("role name is required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    int stepCount = states.size();
    int transitionCount = countTransitions(states);
    WorkflowTransitionAllowedRoleLimiter.apply(workflow, fromStep, label, toStep, roleName);
    if (workflow.getStates() == null || workflow.getStates().size() != stepCount) {
      throw new IllegalStateException("Restricting a transition must not delete steps");
    }
    if (countTransitions(workflow.getStates()) != transitionCount) {
      throw new IllegalStateException("Restricting a transition must not add or delete transitions");
    }
    workflowService.saveWorkflow(workflow);
    return getWorkflowGraph(baseUri, idOrName);
  }

  @Override
  public WorkflowGraph addTransitionAllowedRole(
      URI baseUri,
      String idOrName,
      String fromStep,
      String label,
      String toStep,
      String roleName) {
    requireAdmin();
    requireSessionUserForWrite();
    if (StringUtils.isBlank(fromStep) || StringUtils.isBlank(label)) {
      throw new IllegalArgumentException("from and label are required");
    }
    if (StringUtils.isBlank(roleName)) {
      throw new IllegalArgumentException("role name is required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    int stepCount = states.size();
    int transitionCount = countTransitions(states);
    WorkflowTransitionAllowedRoleLimiter.addOne(workflow, fromStep, label, toStep, roleName);
    if (workflow.getStates() == null || workflow.getStates().size() != stepCount) {
      throw new IllegalStateException("Adding a transition role must not delete steps");
    }
    if (countTransitions(workflow.getStates()) != transitionCount) {
      throw new IllegalStateException("Adding a transition role must not add or delete transitions");
    }
    workflowService.saveWorkflow(workflow);
    return getWorkflowGraph(baseUri, idOrName);
  }

  @Override
  public WorkflowGraph clearTransitionAllowedRoles(
      URI baseUri, String idOrName, String fromStep, String label, String toStep) {
    requireAdmin();
    requireSessionUserForWrite();
    if (StringUtils.isBlank(fromStep) || StringUtils.isBlank(label)) {
      throw new IllegalArgumentException("from and label are required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    int stepCount = states.size();
    int transitionCount = countTransitions(states);
    WorkflowTransitionAllowedRoleLimiter.clear(workflow, fromStep, label, toStep);
    if (workflow.getStates() == null || workflow.getStates().size() != stepCount) {
      throw new IllegalStateException("Clearing a transition role list must not delete steps");
    }
    if (countTransitions(workflow.getStates()) != transitionCount) {
      throw new IllegalStateException(
          "Clearing a transition role list must not add or delete transitions");
    }
    workflowService.saveWorkflow(workflow);
    return getWorkflowGraph(baseUri, idOrName);
  }

  @Override
  public WorkflowGraph removeTransitionAllowedRole(
      URI baseUri,
      String idOrName,
      String fromStep,
      String label,
      String toStep,
      String roleName) {
    requireAdmin();
    requireSessionUserForWrite();
    if (StringUtils.isBlank(fromStep) || StringUtils.isBlank(label)) {
      throw new IllegalArgumentException("from and label are required");
    }
    if (StringUtils.isBlank(roleName)) {
      throw new IllegalArgumentException("role name is required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    int stepCount = states.size();
    int transitionCount = countTransitions(states);
    WorkflowTransitionAllowedRoleLimiter.removeOne(workflow, fromStep, label, toStep, roleName);
    if (workflow.getStates() == null || workflow.getStates().size() != stepCount) {
      throw new IllegalStateException("Removing a transition role must not delete steps");
    }
    if (countTransitions(workflow.getStates()) != transitionCount) {
      throw new IllegalStateException(
          "Removing a transition role must not add or delete transitions");
    }
    workflowService.saveWorkflow(workflow);
    return getWorkflowGraph(baseUri, idOrName);
  }

  @Override
  public WorkflowGraph createWorkflowTransition(
      URI baseUri, String idOrName, WorkflowTransitionWrite body) {
    requireAdmin();
    requireSessionUserForWrite();
    if (body == null) {
      throw new IllegalArgumentException("Workflow transition body is required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    int stepCount = states.size();
    String transitionAction = normalizeTransitionAction(body.getTransitionAction());
    WorkflowTransitionWriter.create(
        states,
        body.getFrom(),
        body.getTo(),
        body.getLabel(),
        transitionAction,
        source -> allocateTransition(workflow, source));
    int after = workflow.getStates() == null ? 0 : workflow.getStates().size();
    if (after != stepCount) {
      throw new IllegalStateException("Creating a transition must not add or delete steps");
    }
    workflowService.saveWorkflow(workflow);
    return getWorkflowGraph(baseUri, idOrName);
  }

  @Override
  public WorkflowGraph createAbsoluteAgingTransition(
      URI baseUri, String idOrName, WorkflowAgingTransitionWrite body) {
    requireAdmin();
    requireSessionUserForWrite();
    if (body == null) {
      throw new IllegalArgumentException("Workflow aging transition body is required");
    }
    WorkflowAgingTransitionWrite.Kind kind = body.kind();
    if (kind != WorkflowAgingTransitionWrite.Kind.SYSTEM_FIELD && body.getIntervalMinutes() <= 0) {
      throw new IllegalArgumentException("interval must be a positive number of minutes");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    int stepCount = states.size();
    String transitionAction = normalizeTransitionAction(body.getTransitionAction());
    if (kind == WorkflowAgingTransitionWrite.Kind.SYSTEM_FIELD) {
      WorkflowTransitionWriter.createSystemFieldAging(
          states,
          body.getFrom(),
          body.getTo(),
          body.getSystemField(),
          transitionAction,
          source -> allocateTransition(workflow, source));
    } else if (kind == WorkflowAgingTransitionWrite.Kind.REPEATED) {
      WorkflowTransitionWriter.createRepeatedAging(
          states,
          body.getFrom(),
          body.getTo(),
          body.getIntervalMinutes(),
          transitionAction,
          source -> allocateTransition(workflow, source));
    } else {
      WorkflowTransitionWriter.createAbsoluteAging(
          states,
          body.getFrom(),
          body.getTo(),
          body.getIntervalMinutes(),
          transitionAction,
          source -> allocateTransition(workflow, source));
    }
    int after = workflow.getStates() == null ? 0 : workflow.getStates().size();
    if (after != stepCount) {
      throw new IllegalStateException("Creating an aging transition must not add or delete steps");
    }
    workflowService.saveWorkflow(workflow);
    return getWorkflowGraph(baseUri, idOrName);
  }

  @Override
  public WorkflowGraph changeAbsoluteAgingInterval(
      URI baseUri, String idOrName, WorkflowAgingIntervalWrite body) {
    requireAdmin();
    requireSessionUserForWrite();
    if (body == null) {
      throw new IllegalArgumentException("Workflow aging interval body is required");
    }
    if (body.getIntervalMinutes() <= 0 || body.getNewIntervalMinutes() <= 0) {
      throw new IllegalArgumentException("interval must be a positive number of minutes");
    }
    if (body.getIntervalMinutes() == body.getNewIntervalMinutes()) {
      throw new IllegalArgumentException("new interval must differ from the current interval");
    }
    WorkflowAgingTransitionWrite.Kind kind = body.intervalKind();
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    int stepCount = states.size();
    if (kind == WorkflowAgingTransitionWrite.Kind.REPEATED) {
      WorkflowTransitionWriter.changeRepeatedInterval(
          states,
          body.getFrom(),
          body.getTo(),
          body.getIntervalMinutes(),
          body.getNewIntervalMinutes());
    } else {
      WorkflowTransitionWriter.changeAbsoluteInterval(
          states,
          body.getFrom(),
          body.getTo(),
          body.getIntervalMinutes(),
          body.getNewIntervalMinutes());
    }
    int after = workflow.getStates() == null ? 0 : workflow.getStates().size();
    if (after != stepCount) {
      throw new IllegalStateException("Changing an aging interval must not add or delete steps");
    }
    workflowService.saveWorkflow(workflow);
    return getWorkflowGraph(baseUri, idOrName);
  }

  @Override
  public WorkflowGraph changeSystemFieldAging(
      URI baseUri, String idOrName, WorkflowAgingSystemFieldWrite body) {
    requireAdmin();
    requireSessionUserForWrite();
    if (body == null) {
      throw new IllegalArgumentException("Workflow aging system field body is required");
    }
    String current = body.canonicalSystemField();
    String next = body.canonicalNewSystemField();
    if (current.equals(next)) {
      throw new IllegalArgumentException(
          "new system field must differ from the current system field");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    int stepCount = states.size();
    WorkflowTransitionWriter.changeSystemField(
        states, body.getFrom(), body.getTo(), current, next);
    int after = workflow.getStates() == null ? 0 : workflow.getStates().size();
    if (after != stepCount) {
      throw new IllegalStateException(
          "Changing a system-field aging column must not add or delete steps");
    }
    workflowService.saveWorkflow(workflow);
    return getWorkflowGraph(baseUri, idOrName);
  }

  @Override
  public WorkflowGraph deleteAbsoluteAgingTransition(
      URI baseUri, String idOrName, String fromStep, String toStep, long intervalMinutes) {
    return deleteTypedAgingTransition(
        baseUri, idOrName, fromStep, toStep, intervalMinutes, null, null);
  }

  @Override
  public WorkflowGraph deleteTypedAgingTransition(
      URI baseUri,
      String idOrName,
      String fromStep,
      String toStep,
      Long intervalMinutes,
      String agingType,
      String systemField) {
    requireAdmin();
    requireSessionUserForWrite();
    if (StringUtils.isBlank(fromStep) || StringUtils.isBlank(toStep)) {
      throw new IllegalArgumentException("from and to are required");
    }
    WorkflowAgingTransitionWrite.Kind kind = agingDeleteKind(agingType);
    String field = null;
    if (kind == WorkflowAgingTransitionWrite.Kind.SYSTEM_FIELD) {
      WorkflowAgingTransitionWrite probe = new WorkflowAgingTransitionWrite();
      probe.setSystemField(systemField);
      field = probe.canonicalSystemField();
    } else if (intervalMinutes == null || intervalMinutes <= 0) {
      throw new IllegalArgumentException("interval must be a positive number of minutes");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    int stepCount = states.size();
    if (kind == WorkflowAgingTransitionWrite.Kind.SYSTEM_FIELD) {
      WorkflowTransitionRemover.removeSystemFieldAging(states, fromStep, toStep, field);
    } else if (kind == WorkflowAgingTransitionWrite.Kind.REPEATED) {
      WorkflowTransitionRemover.removeRepeatedAging(
          states, fromStep, toStep, intervalMinutes.longValue());
    } else {
      WorkflowTransitionRemover.removeAbsoluteAging(
          states, fromStep, toStep, intervalMinutes.longValue());
    }
    int after = workflow.getStates() == null ? 0 : workflow.getStates().size();
    if (after != stepCount) {
      throw new IllegalStateException("Deleting an aging transition must not delete steps");
    }
    workflowService.saveWorkflow(workflow);
    return getWorkflowGraph(baseUri, idOrName);
  }

  private static WorkflowAgingTransitionWrite.Kind agingDeleteKind(String agingType) {
    if (agingType == null || agingType.isBlank()) {
      return WorkflowAgingTransitionWrite.Kind.ABSOLUTE;
    }
    String normalized = agingType.trim();
    if ("ABSOLUTE".equalsIgnoreCase(normalized)) {
      return WorkflowAgingTransitionWrite.Kind.ABSOLUTE;
    }
    if ("REPEATED".equalsIgnoreCase(normalized)) {
      return WorkflowAgingTransitionWrite.Kind.REPEATED;
    }
    if ("SYSTEM_FIELD".equalsIgnoreCase(normalized)) {
      return WorkflowAgingTransitionWrite.Kind.SYSTEM_FIELD;
    }
    throw new IllegalArgumentException("aging type must be ABSOLUTE, REPEATED, or SYSTEM_FIELD");
  }

  @Override
  public WorkflowGraph updateWorkflowTransition(
      URI baseUri,
      String idOrName,
      String fromStep,
      String label,
      String toStep,
      WorkflowTransitionWrite body) {
    requireAdmin();
    requireSessionUserForWrite();
    if (body == null) {
      throw new IllegalArgumentException("Workflow transition body is required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    int stepCount = states.size();
    String transitionAction =
        body.getTransitionAction() != null
            ? normalizeTransitionAction(body.getTransitionAction())
            : null;
    WorkflowTransitionWriter.update(
        states, fromStep, label, toStep, body.getLabel(), body.getTo());
    if (body.getTransitionAction() != null) {
      WorkflowTransitionActionWriter.apply(
          states, fromStep, body.getLabel(), body.getTo(), transitionAction);
    }
    int after = workflow.getStates() == null ? 0 : workflow.getStates().size();
    if (after != stepCount) {
      throw new IllegalStateException("Updating a transition must not add or delete steps");
    }
    workflowService.saveWorkflow(workflow);
    return getWorkflowGraph(baseUri, idOrName);
  }

  private PSTransition allocateTransition(PSWorkflow workflow, PSState source) {
    IPSGuid wfGuid = workflow.getGUID();
    if (wfGuid == null) {
      throw new IllegalStateException("Workflow has no id");
    }
    PSTransition created = workflowService.createTransition(wfGuid, source.getGUID());
    if (created == null) {
      throw new IllegalStateException("Could not allocate a workflow transition id");
    }
    return created;
  }

  @Override
  public WorkflowGraph deleteWorkflowStep(URI baseUri, String idOrName, String stepName) {
    requireAdmin();
    requireSessionUserForWrite();
    validateStepPathName(stepName);
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates();
    if (states == null) {
      throw new WebApplicationException("Workflow step not found: " + stepName.trim(), 404);
    }
    int before = states.size();
    WorkflowStepRemover.removeUnreferenced(states, stepName);
    if (states.size() != before - 1) {
      throw new IllegalStateException("Deleting a step must remove exactly one state");
    }
    workflowService.saveWorkflow(workflow);
    return getWorkflowGraph(baseUri, idOrName);
  }

  @Override
  public WorkflowStepRoleAssignmentList listStepRoleAssignments(URI baseUri, String idOrName) {
    requireAdmin();
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    return toAssignmentList(workflow);
  }

  @Override
  public WorkflowStepRoleAssignmentList setStepRoleAssignment(
      URI baseUri, String idOrName, String stepName, WorkflowStepRoleAssignmentWrite body) {
    requireAdmin();
    requireSessionUserForWrite();
    if (body == null) {
      throw new IllegalArgumentException("Workflow step role assignment body is required");
    }
    if (stepName == null || stepName.isBlank()) {
      throw new IllegalArgumentException("Step name is required");
    }
    if (body.getRoleName() == null || body.getRoleName().isBlank()) {
      throw new IllegalArgumentException("Role name is required");
    }
    if (body.getAssignmentType() == null || body.getAssignmentType().isBlank()) {
      throw new IllegalArgumentException("assignment type must be READER or ASSIGNEE");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    List<String> namesBefore = stepNames(states);
    int rolesBefore = assignedRoleCount(states);
    WorkflowStepRoleAssignmentWriter.setType(
        states,
        workflow.getRoles(),
        stepName,
        body.getRoleName(),
        body.getAssignmentType());
    if (!namesBefore.equals(stepNames(states)) || assignedRoleCount(states) != rolesBefore) {
      throw new IllegalStateException(
          "Setting an assignment type must not rename the step or change the role list");
    }
    workflowService.saveWorkflow(workflow);
    return toAssignmentList(workflow);
  }

  @Override
  public WorkflowStepRoleAssignmentList setStepRoleNotify(
      URI baseUri, String idOrName, String stepName, WorkflowStepRoleNotifyWrite body) {
    requireAdmin();
    requireSessionUserForWrite();
    if (body == null) {
      throw new IllegalArgumentException("Workflow step role notify body is required");
    }
    if (stepName == null || stepName.isBlank()) {
      throw new IllegalArgumentException("Step name is required");
    }
    if (body.getRoleName() == null || body.getRoleName().isBlank()) {
      throw new IllegalArgumentException("Role name is required");
    }
    if (body.getNotify() == null) {
      throw new IllegalArgumentException("notify is required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    List<String> namesBefore = stepNames(states);
    int rolesBefore = assignedRoleCount(states);
    WorkflowStepRoleAssignmentWriter.setNotify(
        states, workflow.getRoles(), stepName, body.getRoleName(), body.getNotify());
    if (!namesBefore.equals(stepNames(states)) || assignedRoleCount(states) != rolesBefore) {
      throw new IllegalStateException(
          "Setting notify must not rename the step or change the role list");
    }
    workflowService.saveWorkflow(workflow);
    return toAssignmentList(workflow);
  }

  @Override
  public WorkflowStepRoleAssignmentList setStepRoleInbox(
      URI baseUri, String idOrName, String stepName, WorkflowStepRoleInboxWrite body) {
    requireAdmin();
    requireSessionUserForWrite();
    if (body == null) {
      throw new IllegalArgumentException("Workflow step role inbox body is required");
    }
    if (stepName == null || stepName.isBlank()) {
      throw new IllegalArgumentException("Step name is required");
    }
    if (body.getRoleName() == null || body.getRoleName().isBlank()) {
      throw new IllegalArgumentException("Role name is required");
    }
    if (body.getInbox() == null) {
      throw new IllegalArgumentException("inbox is required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    List<String> namesBefore = stepNames(states);
    int rolesBefore = assignedRoleCount(states);
    WorkflowStepRoleAssignmentWriter.setInbox(
        states, workflow.getRoles(), stepName, body.getRoleName(), body.getInbox());
    if (!namesBefore.equals(stepNames(states)) || assignedRoleCount(states) != rolesBefore) {
      throw new IllegalStateException(
          "Setting inbox must not rename the step or change the role list");
    }
    workflowService.saveWorkflow(workflow);
    return toAssignmentList(workflow);
  }

  @Override
  public WorkflowStepRoleAssignmentList setStepRoleAdhoc(
      URI baseUri, String idOrName, String stepName, WorkflowStepRoleAdhocWrite body) {
    requireAdmin();
    requireSessionUserForWrite();
    if (body == null) {
      throw new IllegalArgumentException("Workflow step role adhoc body is required");
    }
    if (stepName == null || stepName.isBlank()) {
      throw new IllegalArgumentException("Step name is required");
    }
    if (body.getRoleName() == null || body.getRoleName().isBlank()) {
      throw new IllegalArgumentException("Role name is required");
    }
    if (body.getAdhocType() == null || body.getAdhocType().isBlank()) {
      throw new IllegalArgumentException("adhoc type must be disabled, enabled, or anonymous");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    List<String> namesBefore = stepNames(states);
    int rolesBefore = assignedRoleCount(states);
    WorkflowStepRoleAssignmentWriter.setAdhoc(
        states, workflow.getRoles(), stepName, body.getRoleName(), body.getAdhocType());
    if (!namesBefore.equals(stepNames(states)) || assignedRoleCount(states) != rolesBefore) {
      throw new IllegalStateException(
          "Setting adhoc type must not rename the step or change the role list");
    }
    workflowService.saveWorkflow(workflow);
    return toAssignmentList(workflow);
  }

  @Override
  public WorkflowStepRoleAssignmentList addStepRole(
      URI baseUri, String idOrName, String stepName, WorkflowStepRoleAdd body) {
    requireAdmin();
    requireSessionUserForWrite();
    if (body == null) {
      throw new IllegalArgumentException("Workflow step role body is required");
    }
    if (stepName == null || stepName.isBlank()) {
      throw new IllegalArgumentException("Step name is required");
    }
    if (body.getRoleName() == null || body.getRoleName().isBlank()) {
      throw new IllegalArgumentException("Role name is required");
    }
    if (body.getAssignmentType() == null || body.getAssignmentType().isBlank()) {
      throw new IllegalArgumentException("assignment type must be READER or ASSIGNEE");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    List<String> namesBefore = stepNames(states);
    int rolesBefore = assignedRoleCount(states);
    WorkflowStepRoleAdder.add(
        states, workflow.getRoles(), stepName, body.getRoleName(), body.getAssignmentType());
    if (!namesBefore.equals(stepNames(states)) || assignedRoleCount(states) != rolesBefore + 1) {
      throw new IllegalStateException(
          "Adding a step role must add exactly one assignment and must not rename steps");
    }
    workflowService.saveWorkflow(workflow);
    return toAssignmentList(workflow);
  }

  @Override
  public WorkflowStepRoleAssignmentList removeStepRole(
      URI baseUri, String idOrName, String stepName, String roleName) {
    requireAdmin();
    requireSessionUserForWrite();
    if (stepName == null || stepName.isBlank()) {
      throw new IllegalArgumentException("Step name is required");
    }
    if (roleName == null || roleName.isBlank()) {
      throw new IllegalArgumentException("Role name is required");
    }
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    rejectPackagedWorkflow(workflow);
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    List<String> namesBefore = stepNames(states);
    int rolesBefore = assignedRoleCount(states);
    WorkflowStepRoleRemover.remove(states, workflow.getRoles(), stepName, roleName);
    if (!namesBefore.equals(stepNames(states)) || assignedRoleCount(states) != rolesBefore - 1) {
      throw new IllegalStateException(
          "Removing a step role must remove exactly one assignment and must not rename steps");
    }
    workflowService.saveWorkflow(workflow);
    return toAssignmentList(workflow);
  }

  @Override
  public WorkflowNotificationDefList listNotificationDefs(URI baseUri, String idOrName) {
    requireAdmin();
    PSWorkflow workflow = resolveWorkflowOrThrow(idOrName);
    return toNotificationDefList(workflow);
  }

  @Override
  public WorkflowNotificationDef createNotificationDef(
      URI baseUri, String idOrName, WorkflowNotificationDefWrite body) {
    requireAdmin();
    requireSessionUserForWrite();
    String subject = requireNotificationSubject(body);
    String description = requireNotificationDescription(body.getDescription());
    String text = trimToNull(body.getBody());
    PSWorkflow workflow = resolveWorkflowOrThrow(idOrName);
    rejectPackagedWorkflow(workflow);
    long notificationId = notificationIdFactory.getAsLong();
    if (findNotificationDef(workflow, notificationId) != null) {
      throw new WebApplicationException(
          "Notification definition already exists: " + notificationId, 409);
    }
    PSNotificationDef created = new PSNotificationDef();
    created.setWorkflowId(workflow.getGUID().longValue());
    created.setGUID(new PSGuid(PSTypeEnum.WORKFLOW_NOTIFICATION, notificationId));
    created.setSubject(subject);
    created.setBody(text);
    created.setDescription(description);
    workflow.addNotificationDef(created);
    workflowService.saveWorkflow(workflow);
    return toNotificationDef(created);
  }

  @Override
  public WorkflowNotificationDef updateNotificationDef(
      URI baseUri, String idOrName, long notificationId, WorkflowNotificationDefWrite body) {
    requireAdmin();
    requireSessionUserForWrite();
    String subject = requireNotificationSubject(body);
    String description =
        body.getDescription() != null
            ? requireNotificationDescription(body.getDescription())
            : null;
    PSWorkflow workflow = resolveWorkflowOrThrow(idOrName);
    rejectPackagedWorkflow(workflow);
    PSNotificationDef existing = findNotificationDef(workflow, notificationId);
    if (existing == null) {
      throw new WebApplicationException(
          "Notification definition not found: " + notificationId, 404);
    }
    existing.setSubject(subject);
    if (body.getBody() != null) {
      existing.setBody(trimToNull(body.getBody()));
    }
    if (body.getDescription() != null) {
      existing.setDescription(description);
    }
    workflowService.saveWorkflow(workflow);
    return toNotificationDef(existing);
  }

  @Override
  public void deleteNotificationDef(URI baseUri, String idOrName, long notificationId) {
    requireAdmin();
    requireSessionUserForWrite();
    PSWorkflow workflow = resolveWorkflowOrThrow(idOrName);
    rejectPackagedWorkflow(workflow);
    PSNotificationDef existing = findNotificationDef(workflow, notificationId);
    if (existing == null) {
      throw new WebApplicationException(
          "Notification definition not found: " + notificationId, 404);
    }
    workflow.getNotificationDefs().remove(existing);
    detachNotificationDefEverywhere(workflow, notificationId);
    workflowService.saveWorkflow(workflow);
  }

  /**
   * Removes every {@code TRANSITIONNOTIFICATIONS} link to one deleted definition from regular and
   * aging transitions so no transition is left pointing at a missing row.
   */
  private static void detachNotificationDefEverywhere(PSWorkflow workflow, long notificationId) {
    for (PSState state : safeStates(workflow)) {
      if (state == null) {
        continue;
      }
      List<PSTransition> regular =
          state.getTransitions() != null
              ? new ArrayList<>(state.getTransitions())
              : new ArrayList<>();
      if (detachDefinition(regular, notificationId)) {
        state.setTransitions(regular);
      }
      List<PSAgingTransition> aging;
      try {
        aging = state.getAgingTransitions();
      } catch (RuntimeException ex) {
        aging = null;
      }
      if (aging != null) {
        List<PSAgingTransition> agingCopy = new ArrayList<>(aging);
        if (detachDefinition(agingCopy, notificationId)) {
          state.setAgingTransitions(agingCopy);
        }
      }
    }
  }

  /**
   * Drops one definition from a transition list and reports whether any transition changed.
   * Only the transition that actually holds the definition is rewritten.
   */
  private static <T extends PSTransitionBase> boolean detachDefinition(
      List<T> transitions, long notificationId) {
    boolean removedAny = false;
    for (T transition : transitions) {
      if (transition == null || transition.getNotifications() == null) {
        continue;
      }
      List<PSNotification> kept = new ArrayList<>();
      boolean removedHere = false;
      for (PSNotification notification : transition.getNotifications()) {
        if (notification != null && notification.getNotificationId() == notificationId) {
          removedHere = true;
        } else {
          kept.add(notification);
        }
      }
      if (removedHere) {
        transition.setNotifications(kept);
        removedAny = true;
      }
    }
    return removedAny;
  }

  @Override
  public WorkflowTransitionNotificationList listTransitionNotifications(
      URI baseUri, String idOrName, String fromStep, String label, String toStep) {
    requireAdmin();
    PSWorkflow workflow = resolveWorkflowOrThrow(idOrName);
    WorkflowTransitionLocator.Located located =
        WorkflowTransitionLocator.locate(safeStates(workflow), fromStep, label, toStep);
    return toTransitionNotificationList(workflow, located);
  }

  @Override
  public WorkflowTransitionNotificationList setTransitionNotification(
      URI baseUri,
      String idOrName,
      String fromStep,
      String label,
      String toStep,
      WorkflowTransitionNotificationWrite body) {
    requireAdmin();
    requireSessionUserForWrite();
    if (body == null || body.getNotificationId() == null || body.getNotificationId() <= 0) {
      throw new IllegalArgumentException("notificationId is required");
    }
    PSWorkflow workflow = resolveWorkflowOrThrow(idOrName);
    rejectPackagedWorkflow(workflow);
    WorkflowTransitionLocator.Located located =
        WorkflowTransitionLocator.locate(safeStates(workflow), fromStep, label, toStep);
    long notificationId = body.getNotificationId();
    PSNotificationDef def = findNotificationDef(workflow, notificationId);
    if (def == null) {
      throw new WebApplicationException(
          "Notification definition not found: " + notificationId, 404);
    }
    // Validate the recipient settings before any list mutation so a bad body writes nothing.
    PSNotification.PSStateRoleRecipientTypeEnum recipientType =
        parseRecipientType(body.getStateRoleRecipientType());
    List<String> recipients = cleanEmails(body.getRecipients());
    List<String> ccRecipients = cleanEmails(body.getCcRecipients());
    requireAddressListFits(String.join(",", recipients), "recipients");
    requireAddressListFits(String.join(",", ccRecipients), "ccRecipients");
    PSTransition transition = located.transition();
    List<PSNotification> attachments = new ArrayList<>();
    if (transition.getNotifications() != null) {
      attachments.addAll(transition.getNotifications());
    }
    PSNotification attachment = null;
    for (PSNotification candidate : attachments) {
      if (candidate != null && candidate.getNotificationId() == notificationId) {
        attachment = candidate;
        break;
      }
    }
    if (attachment == null) {
      attachment = workflowService.createNotification(workflow.getGUID(), transition.getGUID());
      if (attachment == null) {
        throw new IllegalStateException("Could not allocate a transition notification id");
      }
      attachment.setNotificationId(notificationId);
      attachments.add(attachment);
    }
    attachment.setStateRoleRecipientType(recipientType);
    attachment.setRecipients(recipients);
    attachment.setCCRecipients(ccRecipients);
    transition.setNotifications(attachments);
    located.state().setTransitions(located.regularTransitions());
    workflowService.saveWorkflow(workflow);
    return toTransitionNotificationList(workflow, located);
  }

  @Override
  public WorkflowTransitionNotificationList removeTransitionNotification(
      URI baseUri,
      String idOrName,
      String fromStep,
      String label,
      String toStep,
      long notificationId) {
    requireAdmin();
    requireSessionUserForWrite();
    if (notificationId <= 0) {
      throw new IllegalArgumentException("notificationId is required");
    }
    PSWorkflow workflow = resolveWorkflowOrThrow(idOrName);
    rejectPackagedWorkflow(workflow);
    WorkflowTransitionLocator.Located located =
        WorkflowTransitionLocator.locate(safeStates(workflow), fromStep, label, toStep);
    PSTransition transition = located.transition();
    List<PSNotification> kept = new ArrayList<>();
    boolean removed = false;
    if (transition.getNotifications() != null) {
      for (PSNotification candidate : transition.getNotifications()) {
        if (candidate == null) {
          continue;
        }
        if (candidate.getNotificationId() == notificationId) {
          removed = true;
          continue;
        }
        kept.add(candidate);
      }
    }
    if (!removed) {
      throw new WebApplicationException(
          "Transition notification not found: " + notificationId, 404);
    }
    transition.setNotifications(kept);
    located.state().setTransitions(located.regularTransitions());
    workflowService.saveWorkflow(workflow);
    return toTransitionNotificationList(workflow, located);
  }

  private static WorkflowStepRoleAssignmentList toAssignmentList(PSWorkflow workflow) {
    List<PSState> states = workflow.getStates() != null ? workflow.getStates() : List.of();
    List<PSWorkflowRole> roles = workflow.getRoles() != null ? workflow.getRoles() : List.of();
    WorkflowStepRoleAssignmentList list = new WorkflowStepRoleAssignmentList();
    List<WorkflowStepRoleAssignment> items = new ArrayList<>();
    for (WorkflowStepRoleAssignmentWriter.StepRoleAssignment row :
        WorkflowStepRoleAssignmentWriter.list(states, roles)) {
      WorkflowStepRoleAssignment item = new WorkflowStepRoleAssignment();
      item.setStepName(row.stepName());
      item.setRoleName(row.roleName());
      item.setAssignmentType(row.assignmentType());
      item.setNotify(row.notifyOn());
      item.setInbox(row.showInInbox());
      item.setAdhocType(row.adhocType());
      items.add(item);
    }
    list.setAssignments(items);
    return list;
  }

  private static List<String> stepNames(List<PSState> states) {
    List<String> names = new ArrayList<>();
    if (states == null) {
      return names;
    }
    for (PSState state : states) {
      names.add(state == null ? null : state.getName());
    }
    return names;
  }

  private static int assignedRoleCount(List<PSState> states) {
    int count = 0;
    if (states == null) {
      return 0;
    }
    for (PSState state : states) {
      if (state != null && state.getAssignedRoles() != null) {
        count += state.getAssignedRoles().size();
      }
    }
    return count;
  }

  private static void validateStepPathName(String stepName) {
    if (stepName == null || stepName.trim().isEmpty()) {
      throw new IllegalArgumentException("Step name is required");
    }
    String name = stepName.trim();
    if (name.contains("*") || name.contains("%")) {
      throw new IllegalArgumentException("Step name must not contain wildcards: " + name);
    }
    if (!name.matches("[\\s\\w-]+")) {
      throw new IllegalArgumentException(
          "Invalid character in step name. Characters allowed are: a-z, 0-9, -, _ and [space].");
    }
  }

  static boolean isPackagedWorkflowName(String name) {
    String n = name != null ? name : "";
    return n.equalsIgnoreCase("Default Workflow")
        || n.equalsIgnoreCase("Simple Workflow")
        || n.equalsIgnoreCase("Local Content")
        || n.equalsIgnoreCase("LocalContent");
  }

  private PSUiWorkflow lookupUiWorkflowOptional(String name) {
    if (steppedWorkflowService == null || StringUtils.isBlank(name)) {
      return null;
    }
    try {
      return steppedWorkflowService.getWorkflow(name);
    } catch (IPSSteppedWorkflowService.PSWorkflowEditorServiceException e) {
      log.debug("Could not load PSUiWorkflow for graph {}: {}", name, e.getMessage());
      return null;
    } catch (RuntimeException e) {
      log.debug("Could not load PSUiWorkflow for graph {}: {}", name, e.getMessage());
      return null;
    }
  }

  private static int countTransitions(List<PSState> states) {
    int count = 0;
    if (states == null) {
      return 0;
    }
    for (PSState state : states) {
      if (state == null) {
        continue;
      }
      if (state.getTransitions() != null) {
        count += state.getTransitions().size();
      }
      try {
        if (state.getAgingTransitions() != null) {
          count += state.getAgingTransitions().size();
        }
      } catch (RuntimeException ex) {
        // Aging is optional on a partial state; a missing list is not a new transition.
      }
    }
    return count;
  }

  private void rejectPackagedWorkflow(PSWorkflow workflow) {
    String n = workflow.getName() != null ? workflow.getName() : "";
    if (isPackagedWorkflowName(n)) {
      throw new WebApplicationException(PACKAGED_WORKFLOW_FORBIDDEN, 403);
    }
    PSUiWorkflow ui = lookupUiWorkflow(n);
    if (ui != null && ui.isDefaultWorkflow()) {
      throw new WebApplicationException(PACKAGED_WORKFLOW_FORBIDDEN, 403);
    }
  }

  private static String validateStepName(WorkflowStepWrite body) {
    if (body == null) {
      throw new IllegalArgumentException("Workflow step body is required");
    }
    String name = body.getName() != null ? body.getName().trim() : "";
    if (name.isEmpty()) {
      throw new IllegalArgumentException("Step name is required");
    }
    if (name.contains("*") || name.contains("%")) {
      throw new IllegalArgumentException("Step name must not contain wildcards: " + name);
    }
    if (name.length() > WORKFLOW_NAME_MAX_LENGTH) {
      throw new IllegalArgumentException(
          "Step name cannot have more than " + WORKFLOW_NAME_MAX_LENGTH + " characters");
    }
    if (!name.matches("[\\s\\w-]+")) {
      throw new IllegalArgumentException(
          "Invalid character in step name. Characters allowed are: a-z, 0-9, -, _ and [space].");
    }
    return name;
  }

  /**
   * Validates the optional step fields that are stored on {@code PSState}: a present {@code
   * contentValidValue} must be {@code y}/{@code n}/{@code i}/{@code u}/{@code x} (case-insensitive)
   * and a present {@code sortOrder} must be non-negative. The resource layer rejects the same values
   * with 400; this adaptor guard keeps direct callers honest (surfaced as 400 by the resource).
   */
  private static void validateStepFields(WorkflowStepWrite body) {
    String contentValidValue = body.getContentValidValue();
    if (contentValidValue != null) {
      String normalized = contentValidValue.trim().toLowerCase(Locale.ROOT);
      if (!normalized.equals("y")
          && !normalized.equals("n")
          && !normalized.equals("i")
          && !normalized.equals("u")
          && !normalized.equals("x")) {
        throw new IllegalArgumentException(
            "Invalid contentValidValue '"
                + contentValidValue
                + "': expected one of y (Public), n (Draft), i (Ignore), u (Unpublish), x (Archive)");
      }
    }
    if (body.getSortOrder() != null && body.getSortOrder() < 0) {
      throw new IllegalArgumentException(
          "Invalid sortOrder " + body.getSortOrder() + ": must be a whole number >= 0");
    }
  }

  private static String resolveAfterStep(WorkflowStepWrite body, PSUiWorkflow existing) {
    String requested = body.getAfterStep() != null ? body.getAfterStep().trim() : "";
    if (!requested.isEmpty()) {
      return requested;
    }
    if (existing != null && existing.getWorkflowSteps() != null) {
      for (PSUiWorkflowStep step : existing.getWorkflowSteps()) {
        if (step != null && StringUtils.isNotBlank(step.getStepName())) {
          return step.getStepName();
        }
      }
    }
    throw new IllegalArgumentException("afterStep is required when the workflow has no steps");
  }

  private static PSUiWorkflow buildStepPayload(
      String workflowName, String stepName, String previousStepName, WorkflowStepWrite body) {
    return buildStepPayload(workflowName, stepName, previousStepName, body, Map.of());
  }

  private static PSUiWorkflow buildStepPayload(
      String workflowName,
      String stepName,
      String previousStepName,
      WorkflowStepWrite body,
      Map<String, PSUiWorkflowStepRole> preservedRoles) {
    PSUiWorkflow ui = new PSUiWorkflow();
    ui.setWorkflowName(workflowName);
    ui.setPreviousStepName(previousStepName);
    PSUiWorkflowStep step = new PSUiWorkflowStep();
    step.setStepName(stepName);
    step.setDescription(body.getDescription());
    String contentValidValue = body.getContentValidValue();
    step.setContentValidValue(
        contentValidValue == null
            ? null
            : contentValidValue.trim().toLowerCase(Locale.ROOT));
    step.setSortOrder(body.getSortOrder());
    List<String> roles = body.getRoleNames();
    if (roles == null || roles.isEmpty()) {
      step.getStepRoles().add(roleWithSubmit("Admin", preservedRoles));
    } else {
      for (String role : roles) {
        if (role != null && !role.isBlank()) {
          step.getStepRoles().add(roleWithSubmit(role.trim(), preservedRoles));
        }
      }
      if (step.getStepRoles().isEmpty()) {
        step.getStepRoles().add(roleWithSubmit("Admin", preservedRoles));
      }
    }
    ui.getWorkflowSteps().add(step);
    return ui;
  }

  /**
   * Existing role assignments (with their full transition lists and notify
   * flags) for one step of a loaded {@link PSUiWorkflow}, keyed by lowercase
   * role name. Empty when the workflow or step cannot be located; callers
   * then fall back to the Submit-only default per role.
   */
  private static Map<String, PSUiWorkflowStepRole> preservedStepRoles(
      PSUiWorkflow existing, String stepName) {
    Map<String, PSUiWorkflowStepRole> preserved = new HashMap<>();
    if (existing == null || existing.getWorkflowSteps() == null || stepName == null) {
      return preserved;
    }
    for (PSUiWorkflowStep step : existing.getWorkflowSteps()) {
      if (step == null || step.getStepName() == null) {
        continue;
      }
      if (!step.getStepName().trim().equalsIgnoreCase(stepName.trim())) {
        continue;
      }
      if (step.getStepRoles() != null) {
        for (PSUiWorkflowStepRole role : step.getStepRoles()) {
          if (role != null && role.getRoleName() != null && !role.getRoleName().isBlank()) {
            preserved.put(role.getRoleName().trim().toLowerCase(Locale.ROOT), role);
          }
        }
      }
      break;
    }
    return preserved;
  }

  private static PSUiWorkflowStepRole roleWithSubmit(
      String roleName, Map<String, PSUiWorkflowStepRole> preservedRoles) {
    PSUiWorkflowStepRole role = new PSUiWorkflowStepRole(roleName, 0);
    PSUiWorkflowStepRole preserved =
        preservedRoles == null
            ? null
            : preservedRoles.get(roleName.trim().toLowerCase(Locale.ROOT));
    if (preserved != null) {
      // Carry the role's existing transitions (Reject/custom included) and
      // notify flag into the update payload; a role with no recorded
      // transitions keeps the Submit default below.
      for (PSUiWorkflowStepRoleTransition transition : preserved.getRoleTransitions()) {
        if (transition != null && transition.getTransitionPermission() != null) {
          role.getRoleTransitions()
              .add(new PSUiWorkflowStepRoleTransition(transition.getTransitionPermission()));
        }
      }
      if (Boolean.TRUE.equals(preserved.isEnableNotification())) {
        role.setEnableNotification(Boolean.TRUE);
      }
    }
    if (role.getRoleTransitions().isEmpty()) {
      role.getRoleTransitions().add(new PSUiWorkflowStepRoleTransition("Submit"));
    }
    return role;
  }

  private static RuntimeException mapStepEditorException(
      IPSSteppedWorkflowService.PSWorkflowEditorServiceException e, boolean create) {
    String msg = e.getMessage() != null ? e.getMessage() : "";
    String lower = msg.toLowerCase();
    if (lower.contains("already exist") || lower.contains("already exists")) {
      return new WebApplicationException(msg.isEmpty() ? "Step already exists" : msg, 409);
    }
    if (lower.contains("can't find")
        || lower.contains("invalid workflow")
        || lower.contains("not found")) {
      return new WebApplicationException(msg.isEmpty() ? "Workflow or step not found" : msg, 404);
    }
    if (lower.contains("system")) {
      return new WebApplicationException(msg.isEmpty() ? PACKAGED_WORKFLOW_FORBIDDEN : msg, 403);
    }
    return new IllegalArgumentException(
        msg.isEmpty() ? (create ? "Invalid workflow step" : "Invalid step update") : msg, e);
  }

  private static String validateWorkflowCreateName(WorkflowCreate body) {
    if (body == null) {
      throw new IllegalArgumentException("Workflow name is required");
    }
    return validateWorkflowNameText(body.getName());
  }

  private static String validateRenameName(WorkflowRename body) {
    if (body == null) {
      throw new IllegalArgumentException("Workflow name is required");
    }
    return validateWorkflowNameText(body.getName());
  }

  private static String validateWorkflowNameText(String raw) {
    String name = raw != null ? raw.trim() : "";
    if (name.isEmpty()) {
      throw new IllegalArgumentException("Workflow name is required");
    }
    if (name.contains("*") || name.contains("%")) {
      throw new IllegalArgumentException("Workflow name must not contain wildcards: " + name);
    }
    if (name.length() > WORKFLOW_NAME_MAX_LENGTH) {
      throw new IllegalArgumentException(
          "Workflow name cannot have more than " + WORKFLOW_NAME_MAX_LENGTH + " characters");
    }
    if (!name.matches("[\\s\\w-]+")) {
      throw new IllegalArgumentException(
          "Invalid character in workflow name. Characters allowed are: a-z, 0-9, -, _ and"
              + " [space].");
    }
    return name;
  }

  private static RuntimeException mapRenameException(
      IPSSteppedWorkflowService.PSWorkflowEditorServiceException e) {
    String msg = e.getMessage() != null ? e.getMessage() : "";
    String lower = msg.toLowerCase();
    if (lower.contains("already exists")) {
      return new WebApplicationException(msg.isEmpty() ? "Workflow already exists" : msg, 409);
    }
    if (lower.contains("can't find")
        || lower.contains("invalid workflow")
        || lower.contains("not found")) {
      return new WebApplicationException(msg.isEmpty() ? "Workflow not found" : msg, 404);
    }
    return new IllegalArgumentException(msg.isEmpty() ? "Invalid workflow name" : msg, e);
  }

  private IPSSteppedWorkflowService requireSteppedService() {
    if (steppedWorkflowService == null) {
      throw new IllegalStateException("Stepped workflow service not configured");
    }
    return steppedWorkflowService;
  }

  /**
   * Case-insensitive uniqueness against the stepped catalog (same rule the workflow-admin editor
   * enforces). Duplicate names are 409 so clients can surface "already exists".
   */
  private static void requireWorkflowNameUnique(IPSSteppedWorkflowService stepped, String name) {
    List<String> existing = listWorkflowNames(stepped);
    for (String other : existing) {
      if (other != null && other.equalsIgnoreCase(name)) {
        throw new WebApplicationException("Workflow already exists: " + name, 409);
      }
    }
  }

  private static List<String> listWorkflowNames(IPSSteppedWorkflowService stepped) {
    List<String> out = new ArrayList<>();
    try {
      com.percussion.share.data.PSEnumVals list = stepped.getWorkflowList();
      if (list != null && list.getEntries() != null) {
        for (com.percussion.share.data.PSEnumVals.EnumVal entry : list.getEntries()) {
          if (entry != null && entry.getValue() != null) {
            out.add(entry.getValue());
          }
        }
      }
    } catch (IPSSteppedWorkflowService.PSWorkflowEditorServiceException e) {
      // Empty system catalog ("No workflows in the system") means no collision.
      log.debug("Workflow list unavailable for uniqueness check: {}", e.getMessage());
    }
    return out;
  }

  private PSUiWorkflow saveNewWorkflow(
      IPSSteppedWorkflowService stepped, String name, WorkflowCreate body) {
    PSUiWorkflow uiWorkflow = new PSUiWorkflow();
    uiWorkflow.setWorkflowName(name);
    uiWorkflow.setWorkflowDescription(
        body.getDescription() != null ? body.getDescription().trim() : "");
    uiWorkflow.setStagingRoleNames("");
    uiWorkflow.setDefaultWorkflow(false);
    try {
      PSUiWorkflow created = stepped.createWorkflow(name, uiWorkflow);
      applyDescription(name, uiWorkflow.getWorkflowDescription());
      return created;
    } catch (IPSSteppedWorkflowService.PSWorkflowEditorServiceException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "";
      if (msg.contains("already exists")) {
        // Create/create-step race: catalog check passed but persist collided.
        throw new WebApplicationException("Workflow already exists: " + name, 409);
      }
      throw new IllegalArgumentException(msg.isEmpty() ? "Invalid workflow: " + name : msg, e);
    }
  }

  /**
   * The stepped editor builds new workflows from the base template and does not persist {@code
   * PSUiWorkflow} descriptions, so the create path stores a non-blank description with a follow-up
   * save (same {@code IPSWorkflowService#saveWorkflow} the editor uses for renames). Blank or
   * null descriptions are a no-op on the create path.
   */
  private void applyDescription(String name, String description) {
    if (description == null || description.isBlank()) {
      return;
    }
    List<PSWorkflow> found = workflowService.findWorkflowsByName(name);
    if (found == null) {
      return;
    }
    for (PSWorkflow wf : found) {
      if (wf != null && name.equalsIgnoreCase(wf.getName())) {
        wf.setDescription(description);
        workflowService.saveWorkflow(wf);
        return;
      }
    }
  }

  /**
   * Update path: always persist {@code description} when non-null so callers can clear the
   * description by sending the empty string. A null {@code description} is a no-op.
   */
  private void applyDescriptionAllowClear(String name, String description) {
    if (description == null) {
      return;
    }
    List<PSWorkflow> found = workflowService.findWorkflowsByName(name);
    if (found == null) {
      return;
    }
    for (PSWorkflow wf : found) {
      if (wf != null && name.equalsIgnoreCase(wf.getName())) {
        wf.setDescription(description);
        workflowService.saveWorkflow(wf);
        return;
      }
    }
  }

  /** Look up the stepped {@code PSUiWorkflow} for a stored workflow (may be {@code null}). */
  private PSUiWorkflow lookupUiWorkflow(String name) {
    IPSSteppedWorkflowService stepped = requireSteppedService();
    try {
      return stepped.getWorkflow(name);
    } catch (IPSSteppedWorkflowService.PSWorkflowEditorServiceException e) {
      log.debug("Could not load PSUiWorkflow for {}: {}", name, e.getMessage());
      return null;
    }
  }

  /** Build a summary from a {@link PSUiWorkflow} and a requested description (post-update). */
  private static WorkflowSummary toWorkflowSummary(
      PSUiWorkflow ui, String name, String requestedDescription) {
    WorkflowSummary summary = new WorkflowSummary();
    summary.setWorkflowName(name);
    String requested = requestedDescription != null ? requestedDescription.trim() : "";
    if (ui != null) {
      summary.setDefaultWorkflow(ui.isDefaultWorkflow());
    } else {
      summary.setDefaultWorkflow(false);
    }
    // Non-null requested description (including "") is authoritative so PUT empty
    // string clears stored text instead of copying the prior PSUiWorkflow value.
    if (requestedDescription != null) {
      summary.setWorkflowDescription(requested);
    } else if (ui != null) {
      summary.setWorkflowDescription(ui.getWorkflowDescription());
    }
    return summary;
  }

  private static WorkflowSummary toWorkflowSummary(PSUiWorkflow created, WorkflowCreate body) {
    if (created == null) {
      throw new IllegalStateException("Stepped workflow create returned empty");
    }
    WorkflowSummary summary = new WorkflowSummary();
    summary.setWorkflowName(created.getWorkflowName());
    String requested = body != null && body.getDescription() != null
        ? body.getDescription().trim()
        : "";
    // The editor result carries the template description; prefer the stored request value.
    summary.setWorkflowDescription(
        !requested.isEmpty() ? requested : created.getWorkflowDescription());
    summary.setDefaultWorkflow(created.isDefaultWorkflow());
    return summary;
  }

  private List<NamedObjectRef> listAssociatedContentTypes(IPSGuid wfGuid) {
    List<NamedObjectRef> out = new ArrayList<>();
    try {
      List<IPSNodeDefinition> defs = contentMgr.findNodeDefinitionsByWorkflow(wfGuid);
      if (defs != null) {
        for (IPSNodeDefinition def : defs) {
          if (def == null || def.getGUID() == null) {
            continue;
          }
          out.add(toContentTypeRef(def));
        }
      }
    } catch (RepositoryException e) {
      log.error(
          "Failed to list content types for workflow {}: {}", wfGuid, e.getMessage(), e);
      throw new IllegalStateException("Failed to list workflow content-type associations", e);
    }
    out.sort(
        Comparator.comparing(
            r -> r.getLabel() != null ? r.getLabel() : "", String.CASE_INSENSITIVE_ORDER));
    return out;
  }

  private Set<Long> currentAssociatedContentTypeUuids(IPSGuid wfGuid) {
    Set<Long> out = new HashSet<>();
    try {
      List<IPSNodeDefinition> defs = contentMgr.findNodeDefinitionsByWorkflow(wfGuid);
      if (defs != null) {
        for (IPSNodeDefinition def : defs) {
          if (def != null && def.getGUID() != null) {
            out.add((long) def.getGUID().getUUID());
          }
        }
      }
    } catch (RepositoryException e) {
      throw new IllegalStateException("Failed to load current workflow content-type associations", e);
    }
    return out;
  }

  private void addWorkflowAssociation(long ctUuid, IPSGuid wfGuid) {
    IPSGuid ctGuid = new PSGuid(PSTypeEnum.NODEDEF, ctUuid);
    List<IPSGuid> workflows = loadWorkflowGuidsLocked(ctGuid);
    if (containsGuid(workflows, wfGuid)) {
      // Already associated; release the lock we just acquired.
      saveWorkflowGuids(ctGuid, workflows);
      return;
    }
    List<IPSGuid> next = new ArrayList<>(workflows);
    next.add(wfGuid);
    saveWorkflowGuids(ctGuid, next);
  }

  private void removeWorkflowAssociation(long ctUuid, IPSGuid wfGuid) {
    IPSGuid ctGuid = new PSGuid(PSTypeEnum.NODEDEF, ctUuid);
    List<IPSGuid> workflows = loadWorkflowGuidsLocked(ctGuid);
    List<IPSGuid> next = new ArrayList<>();
    for (IPSGuid g : workflows) {
      if (g != null && !sameWorkflow(g, wfGuid)) {
        next.add(g);
      }
    }
    saveWorkflowGuids(ctGuid, next);
  }

  private List<IPSGuid> loadWorkflowGuidsLocked(IPSGuid ctGuid) {
    try {
      // overrideLock=true steals leftover same-user locks (H2 / crashed PUT).
      List<PSContentTypeWorkflow> rels = designWs.loadAssociatedWorkflows(ctGuid, true, true);
      List<IPSGuid> out = new ArrayList<>();
      if (rels != null) {
        for (PSContentTypeWorkflow rel : rels) {
          if (rel != null && rel.getWorkflowId() != null) {
            out.add(rel.getWorkflowId());
          }
        }
      }
      return out;
    } catch (PSErrorResultsException e) {
      throw mapLoadLockConflict(e, ctGuid);
    }
  }

  private void saveWorkflowGuids(IPSGuid ctGuid, List<IPSGuid> workflowIds) {
    try {
      designWs.saveAssociatedWorkflows(ctGuid, workflowIds, true);
    } catch (PSErrorsException e) {
      throw mapSaveLockConflict(e, ctGuid);
    }
  }

  private Set<Long> resolveDesiredContentTypeUuids(List<NamedObjectRef> refs) {
    Set<Long> out = new LinkedHashSet<>();
    int i = 0;
    for (NamedObjectRef ref : refs) {
      if (ref == null) {
        throw new IllegalArgumentException("allowedContentTypes[" + i + "] is null");
      }
      out.add((long) resolveContentTypeUuid(ref, "allowedContentTypes[" + i + "]"));
      i++;
    }
    return out;
  }

  private int resolveContentTypeUuid(NamedObjectRef ref, String field) {
    if (ref.getGuid() != null) {
      int fromGuid = uuidFromRestGuid(ref.getGuid(), PSTypeEnum.NODEDEF, field);
      if (fromGuid > 0) {
        requireContentTypeExists(fromGuid, field);
        return fromGuid;
      }
    }
    if (StringUtils.isNotBlank(ref.getName())) {
      String want = ref.getName().trim();
      if (want.contains("*")) {
        throw new IllegalArgumentException(field + " must not contain wildcards");
      }
      List<IPSCatalogSummary> found = designWs.findContentTypes(want);
      if (found != null) {
        for (IPSCatalogSummary sum : found) {
          if (sum != null
              && sum.getGUID() != null
              && want.equalsIgnoreCase(StringUtils.defaultString(sum.getName()))) {
            return sum.getGUID().getUUID();
          }
        }
      }
      throw new IllegalArgumentException(field + " content type not found: " + want);
    }
    throw new IllegalArgumentException(field + " requires name or guid");
  }

  private void requireContentTypeExists(int ctUuid, String field) {
    List<IPSCatalogSummary> found = designWs.findContentTypes("*");
    if (found != null) {
      for (IPSCatalogSummary sum : found) {
        if (sum != null && sum.getGUID() != null && sum.getGUID().getUUID() == ctUuid) {
          return;
        }
      }
    }
    throw new IllegalArgumentException(field + " content type not found: " + ctUuid);
  }

  private PSWorkflow resolveWorkflowOrThrow(String idOrName) {
    PSWorkflow workflow = resolveWorkflow(idOrName);
    if (workflow == null) {
      throw new WebApplicationException("Workflow not found: " + idOrName, 404);
    }
    return workflow;
  }

  private static List<PSState> safeStates(PSWorkflow workflow) {
    return workflow.getStates() != null ? workflow.getStates() : List.of();
  }

  private static PSNotificationDef findNotificationDef(PSWorkflow workflow, long notificationId) {
    List<PSNotificationDef> defs = workflow.getNotificationDefs();
    if (defs == null) {
      return null;
    }
    for (PSNotificationDef def : defs) {
      if (def != null && def.getGUID().longValue() == notificationId) {
        return def;
      }
    }
    return null;
  }

  private static WorkflowNotificationDef toNotificationDef(PSNotificationDef def) {
    WorkflowNotificationDef dto = new WorkflowNotificationDef();
    dto.setNotificationId(def.getGUID().longValue());
    dto.setDescription(def.getDescription());
    dto.setSubject(def.getSubject());
    dto.setBody(def.getBody());
    return dto;
  }

  private static WorkflowNotificationDefList toNotificationDefList(PSWorkflow workflow) {
    List<WorkflowNotificationDef> items = new ArrayList<>();
    List<PSNotificationDef> defs =
        workflow.getNotificationDefs() != null ? workflow.getNotificationDefs() : List.of();
    for (PSNotificationDef def : defs) {
      if (def == null) {
        continue;
      }
      items.add(toNotificationDef(def));
    }
    items.sort(
        Comparator.comparing(
                (WorkflowNotificationDef d) -> StringUtils.defaultString(d.getDescription()),
                String.CASE_INSENSITIVE_ORDER)
            .thenComparing(
                d -> d.getNotificationId() == null ? 0L : d.getNotificationId()));
    WorkflowNotificationDefList list = new WorkflowNotificationDefList();
    list.setNotifications(items);
    return list;
  }

  private static WorkflowTransitionNotificationList toTransitionNotificationList(
      PSWorkflow workflow, WorkflowTransitionLocator.Located located) {
    PSTransition transition = located.transition();
    WorkflowTransitionNotificationList list = new WorkflowTransitionNotificationList();
    list.setFrom(StringUtils.defaultString(located.state().getName()).trim());
    list.setLabel(StringUtils.defaultString(transition.getLabel()));
    list.setTo(stateNameById(safeStates(workflow), transition.getToState()));
    List<WorkflowTransitionNotification> rows = new ArrayList<>();
    if (transition.getNotifications() != null) {
      for (PSNotification notification : transition.getNotifications()) {
        if (notification == null) {
          continue;
        }
        WorkflowTransitionNotification row = new WorkflowTransitionNotification();
        row.setNotificationId(notification.getNotificationId());
        PSNotificationDef def = findNotificationDef(workflow, notification.getNotificationId());
        if (def != null) {
          row.setDescription(def.getDescription());
          row.setSubject(def.getSubject());
        }
        row.setStateRoleRecipientType(notification.getStateRoleRecipientType().name());
        row.setRecipients(notification.getRecipients());
        row.setCcRecipients(notification.getCCRecipients());
        rows.add(row);
      }
    }
    rows.sort(
        Comparator.comparing(
                (WorkflowTransitionNotification r) -> StringUtils.defaultString(r.getDescription()),
                String.CASE_INSENSITIVE_ORDER)
            .thenComparing(r -> r.getNotificationId() == null ? 0L : r.getNotificationId()));
    list.setNotifications(rows);
    return list;
  }

  private static String stateNameById(List<PSState> states, long stateId) {
    for (PSState state : states) {
      if (state != null && state.getStateId() == stateId && state.getName() != null) {
        return state.getName().trim();
      }
    }
    return "";
  }

  private static String requireNotificationSubject(WorkflowNotificationDefWrite body) {
    if (body == null) {
      throw new IllegalArgumentException("Notification definition body is required");
    }
    String subject = body.getSubject() != null ? body.getSubject().trim() : "";
    if (subject.isEmpty()) {
      throw new IllegalArgumentException("Notification subject is required");
    }
    if (subject.length() > NOTIFICATION_SUBJECT_MAX_LENGTH) {
      throw new IllegalArgumentException(
          "Notification subject must be " + NOTIFICATION_SUBJECT_MAX_LENGTH
              + " characters or fewer");
    }
    return subject;
  }

  private static String trimToNull(String value) {
    return StringUtils.trimToNull(value);
  }

  private static String requireNotificationDescription(String raw) {
    String description = trimToNull(raw);
    if (description != null && description.length() > NOTIFICATION_DESCRIPTION_MAX_LENGTH) {
      throw new IllegalArgumentException(
          "Notification description must be "
              + NOTIFICATION_DESCRIPTION_MAX_LENGTH
              + " characters or fewer");
    }
    return description;
  }

  private static void requireAddressListFits(String joined, String field) {
    if (joined.length() > NOTIFICATION_ADDRESS_LIST_MAX_LENGTH) {
      throw new IllegalArgumentException(
          "Notification "
              + field
              + " list must be "
              + NOTIFICATION_ADDRESS_LIST_MAX_LENGTH
              + " characters or fewer");
    }
  }

  private static PSNotification.PSStateRoleRecipientTypeEnum parseRecipientType(String raw) {
    if (StringUtils.isBlank(raw)) {
      return PSNotification.PSStateRoleRecipientTypeEnum.NO_STATE_RECIPIENTS;
    }
    String normalized = raw.trim().toUpperCase(Locale.ROOT).replace('-', '_').replace(' ', '_');
    try {
      return PSNotification.PSStateRoleRecipientTypeEnum.valueOf(normalized);
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException("Unknown stateRoleRecipientType: " + raw);
    }
  }

  private static List<String> cleanEmails(List<String> raw) {
    List<String> out = new ArrayList<>();
    if (raw == null) {
      return out;
    }
    Set<String> seen = new LinkedHashSet<>();
    for (String value : raw) {
      if (StringUtils.isBlank(value)) {
        continue;
      }
      String trimmed = value.trim();
      if (seen.add(trimmed.toLowerCase(Locale.ROOT))) {
        out.add(trimmed);
      }
    }
    return out;
  }

  private PSWorkflow resolveWorkflow(String idOrName) {
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    // Numeric uuid
    if (StringUtils.isNumeric(trimmed)) {
      int uuid = Integer.parseInt(trimmed);
      Optional<PSWorkflow> byId =
          workflowService.findWorkflow(new PSGuid(PSTypeEnum.WORKFLOW, uuid));
      return byId.orElse(null);
    }
    // Rest guid string e.g. 0-23-4
    if (trimmed.contains("-")) {
      try {
        IPSGuid g = new PSGuid(trimmed);
        if (g.getType() == PSTypeEnum.WORKFLOW.getOrdinal() || g.getType() == 0) {
          IPSGuid typed =
              g.getType() == 0 ? new PSGuid(PSTypeEnum.WORKFLOW, g.getUUID()) : g;
          Optional<PSWorkflow> byGuid = workflowService.findWorkflow(typed);
          if (byGuid.isPresent()) {
            return byGuid.get();
          }
        }
      } catch (RuntimeException e) {
        log.debug("idOrName not a workflow guid: {}", trimmed);
      }
    }
    List<PSWorkflow> byName = workflowService.findWorkflowsByName(trimmed);
    if (byName == null || byName.isEmpty()) {
      return null;
    }
    return byName.get(0);
  }

  private static NamedObjectRef toContentTypeRef(IPSNodeDefinition def) {
    NamedObjectRef ref = new NamedObjectRef();
    ref.setGuid(ApiUtils.convertGuid(def.getGUID()));
    String name = def.getName();
    ref.setName(name);
    ref.setLabel(StringUtils.defaultIfBlank(def.getLabel(), name));
    return ref;
  }

  private static int uuidFromRestGuid(Guid guid, PSTypeEnum expectedType, String field) {
    if (guid == null) {
      return 0;
    }
    String sv = guid.getStringValue();
    if (StringUtils.isNotBlank(sv)) {
      try {
        IPSGuid g = ApiUtils.convertGuid(guid);
        if (g == null) {
          return 0;
        }
        if (g.getType() == 0) {
          g = new PSGuid(expectedType, g.getUUID());
        }
        if (g.getType() != expectedType.getOrdinal()) {
          throw new IllegalArgumentException(
              field + " guid type mismatch: expected " + expectedType + " got " + g.getType());
        }
        return g.getUUID();
      } catch (IllegalArgumentException e) {
        throw e;
      } catch (RuntimeException e) {
        throw new IllegalArgumentException(field + " invalid guid: " + sv, e);
      }
    }
    int uuid = guid.getUuid();
    if (uuid > 0
        && guid.getType() != 0
        && guid.getType() != expectedType.getOrdinal()) {
      throw new IllegalArgumentException(
          field + " guid type mismatch: expected " + expectedType + " got " + guid.getType());
    }
    return uuid > 0 ? uuid : 0;
  }

  private static boolean containsGuid(List<IPSGuid> guids, IPSGuid want) {
    for (IPSGuid g : guids) {
      if (sameWorkflow(g, want)) {
        return true;
      }
    }
    return false;
  }

  private static boolean sameWorkflow(IPSGuid a, IPSGuid b) {
    if (a == null || b == null) {
      return false;
    }
    return a.getUUID() == b.getUUID();
  }

  private static WorkflowContentTypesDesignLockException mapLoadLockConflict(
      PSErrorResultsException e, IPSGuid ctGuid) {
    String msg =
        "Could not update content type workflow associations; design lock conflict on content"
            + " type "
            + (ctGuid != null ? ctGuid.getUUID() : "?");
    return new WorkflowContentTypesDesignLockException(msg, e);
  }

  private static WorkflowContentTypesDesignLockException mapSaveLockConflict(
      PSErrorsException e, IPSGuid ctGuid) {
    String msg =
        "Could not save content type workflow associations; design lock conflict on content type "
            + (ctGuid != null ? ctGuid.getUUID() : "?");
    return new WorkflowContentTypesDesignLockException(msg, e);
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

  private static void requireSessionUserForWrite() {
    if (StringUtils.isBlank(currentSession()) || StringUtils.isBlank(currentUser())) {
      throw new WebApplicationException(
          "Request session/user required for workflow association write",
          Response.Status.FORBIDDEN);
    }
  }

  private static String currentSession() {
    return (String) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_JSESSIONID);
  }

  private static String currentUser() {
    return (String) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_USER);
  }
}
