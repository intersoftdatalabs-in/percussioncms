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
package com.percussion.workflow.service.impl;

import static com.percussion.workflow.service.impl.PSSteppedWorkflowMetadata.ARCHIVE_STATE;
import static com.percussion.workflow.service.impl.PSSteppedWorkflowMetadata.LIVE_STATE;
import static com.percussion.workflow.service.impl.PSSteppedWorkflowMetadata.PENDING_STATE;
import static com.percussion.workflow.service.impl.PSSteppedWorkflowMetadata.QUICK_EDIT_STATE;
import static com.percussion.workflow.service.impl.PSSteppedWorkflowMetadata.TRANSITION_NAME_APPROVE;
import static com.percussion.workflow.service.impl.PSSteppedWorkflowMetadata.TRANSITION_NAME_EDIT;
import static com.percussion.workflow.service.impl.PSSteppedWorkflowMetadata.TRANSITION_NAME_LIVE;
import static com.percussion.workflow.service.impl.PSSteppedWorkflowMetadata.TRANSITION_NAME_PUBLISH;
import static com.percussion.workflow.service.impl.PSSteppedWorkflowMetadata.TRANSITION_NAME_REJECT;
import static com.percussion.workflow.service.impl.PSSteppedWorkflowMetadata.TRANSITION_NAME_REMOVE;
import static com.percussion.workflow.service.impl.PSSteppedWorkflowMetadata.TRANSITION_NAME_SUBMIT;
import static com.percussion.workflow.service.impl.PSSteppedWorkflowMetadata.excludedStates;
import static com.percussion.workflow.service.impl.PSSteppedWorkflowMetadata.excludedWorkflows;
import static com.percussion.workflow.service.impl.PSSteppedWorkflowMetadata.orderedTransitions;

import com.percussion.foldermanagement.service.IPSFolderService;
import com.percussion.maintenance.service.IPSMaintenanceManager;
import com.percussion.metadata.data.PSMetadata;
import com.percussion.metadata.service.IPSMetadataService;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.catalog.data.PSObjectSummary;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.legacy.IPSCmsObjectMgr;
import com.percussion.services.legacy.PSCmsObjectMgrLocator;
import com.percussion.services.notification.IPSNotificationListener;
import com.percussion.services.notification.IPSNotificationService;
import com.percussion.services.notification.PSNotificationEvent;
import com.percussion.services.notification.PSNotificationEvent.EventType;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.data.PSAgingTransition;
import com.percussion.services.workflow.data.PSAssignedRole;
import com.percussion.services.workflow.data.PSAssignmentTypeEnum;
import com.percussion.services.workflow.data.PSNotification;
import com.percussion.services.workflow.data.PSNotificationDef;
import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSTransition;
import com.percussion.services.workflow.data.PSTransitionRole;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.services.workflow.data.PSWorkflowRole;
import com.percussion.share.dao.IPSGenericDao;
import com.percussion.share.data.PSEnumVals;
import com.percussion.share.data.PSEnumVals.EnumVal;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSRoleList;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.PSNamedLockManager;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.workflow.PSWorkFlowUtils;
import com.percussion.workflow.data.PSUiWorkflow;
import com.percussion.workflow.data.PSUiWorkflowStep;
import com.percussion.workflow.data.PSUiWorkflowStepRole;
import com.percussion.workflow.data.PSUiWorkflowStepRoleTransition;
import com.percussion.workflow.service.IPSSteppedWorkflowService;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.text.MessageFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Map.Entry;
import java.util.Set;
import java.util.function.Supplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.xml.sax.SAXException;

/**
 * See the interface for documentation.
 *
 * @author leonardohildt
 * @author rafaelsalis
 */
@PSSiteManageBean("steppedWorkflowService")
@Lazy
public class PSSteppedWorkflowService
    implements IPSSteppedWorkflowService, IPSNotificationListener {
  @Autowired
  public PSSteppedWorkflowService(
      IPSWorkflowService workflowService,
      IPSUserService userService,
      IPSFolderService folderService,
      IPSMaintenanceManager maintenanceManager,
      IPSMetadataService metadataService) {
    this.workflowService = workflowService;
    this.userService = userService;
    this.folderService = folderService;
    this.maintenanceManager = maintenanceManager;
    this.metadataService = metadataService;
    lockMgr = new PSNamedLockManager(5000);
  }

  /*
   * (non-Javadoc)
   *
   * @see
   * com.percussion.user.service.IPSWorkflowEditorService#getWorkflow(java.
   * lang.String)
   */
  @Override
  public PSUiWorkflow getWorkflow(String workflowName) throws PSWorkflowEditorServiceException {
    if (StringUtils.isBlank(workflowName)) {
      throw new IllegalArgumentException("workflowName cannot be blank.");
    }

    PSUiWorkflow defaultWorkflow = new PSUiWorkflow();
    try {
      PSWorkflow workflow = getWorkflowFromName(workflowName);
      if (workflow == null) {
        throw new PSWorkflowEditorServiceException("Invalid workflow: " + workflowName);
      }

      defaultWorkflow = toPSUiWorkflow(workflow);
    } catch (Exception ex) {
      String msg = "Failed to get workflow for name = " + workflowName + ".";
      log.error("{}, Error: {}", msg, ex.getMessage());
      log.debug(ex.getMessage(), ex);
      throw new PSWorkflowEditorServiceException(msg, ex);
    }
    return defaultWorkflow;
  }

  /*
   * (non-Javadoc)
   *
   * @see
   * com.percussion.user.service.IPSWorkflowEditorService#getWorfklowList()
   */
  @Override
  public PSEnumVals getWorkflowList() throws PSWorkflowEditorServiceException {
    var workflowList = new PSEnumVals();
    try {
      var workflows = workflowService.findWorkflowSummariesByName("");
      if (workflows == null) {
        throw new PSWorkflowEditorServiceException("No workflows in the system.");
      } else {
        workflows.sort(new WorkFlowNameComparator());
        workflows.stream()
            .filter(workflow -> !excludedWorkflows.contains(workflow.getLabel()))
            .forEach(
                workflow ->
                    workflowList.addEntry(
                        workflow.getLabel(), String.valueOf(workflow.getGUID().longValue())));
      }
    } catch (Exception ex) {
      var msg = "Failed to get the list of workflows";
      log.error("{}, Error: {}", msg, ex.getMessage());
      log.debug(ex.getMessage(), ex);
      throw new PSWorkflowEditorServiceException(msg, ex);
    }
    return workflowList;
  }

  /*
   * (non-Javadoc)
   *
   * @see
   * com.percussion.user.service.IPSWorkflowEditorService#getWorkflowMetadataList()
   */
  @Override
  public List<PSUiWorkflow> getWorkflowMetadataList() throws PSWorkflowEditorServiceException {
    var workflowList = new ArrayList<PSUiWorkflow>();
    try {
      var sums = workflowService.findWorkflowSummariesByName(null);
      if (sums.isEmpty()) {
        throw new PSWorkflowEditorServiceException("No workflows found in the system.");
      }
      sums.sort(new WorkFlowNameComparator());
      for (var sum : sums) {
        if (!excludedWorkflows.contains(sum.getLabel())) {
          var uiWorkflow = new PSUiWorkflow();
          uiWorkflow.setWorkflowName(sum.getLabel());
          uiWorkflow.setWorkflowDescription(sum.getDescription());
          uiWorkflow.setDefaultWorkflow(
              sum.getLabel().equalsIgnoreCase(workflowService.getDefaultWorkflowName()));
          uiWorkflow.setStagingRoleNames(getStagingRoles(sum.getGUID().longValue()));
          workflowList.add(uiWorkflow);
        }
      }
    } catch (Exception ex) {
      var msg = "Failed to get the list of workflows";
      log.error("{}, Error: {}", msg, ex.getMessage());
      log.debug(ex.getMessage(), ex);
      throw new PSWorkflowEditorServiceException(msg, ex);
    }
    return workflowList;
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.workflow.service.IPSSteppedWorkflowService#getDefaultWorkflowMetadata()
   */
  public PSEnumVals getDefaultWorkflowMetadata() {
    PSWorkflow workflow = workflowService.loadWorkflow(workflowService.getDefaultWorkflowId());
    PSEnumVals workflowList = new PSEnumVals();
    workflowList.addEntry(workflow.getLabel(), String.valueOf(workflow.getGUID().longValue()));
    return workflowList;
  }

  /*
   * (non-Javadoc)
   *
   * @see com.percussion.user.service.IPSWorkflowEditorService#createWorkflow(java.lang.String, com.percussion.workflowmanagement.data.PSUiWorkflow))
   *
   * This method is synchronized until the entire process to create a new workflow is completed, as the validation regarding the existent workflows
   * on the system needs to be performed using an updated list of workflow names.
   *
   */
  @Override
  public synchronized PSUiWorkflow createWorkflow(String workflowName, PSUiWorkflow uiWorkflow)
      throws PSWorkflowEditorServiceException {
    if (!uiWorkflow.getWorkflowName().equalsIgnoreCase(workflowName)) {
      throw new PSWorkflowEditorServiceException(
          "Parameters values are inconsistent with the values passed in the object");
    }

    String name = trimOrEmpty(uiWorkflow.getWorkflowName());

    boolean locked = tryToLockWorkflow(name);

    try {
      // Validate the workflow name
      validateWorkflowName(name, "");

      IPSGuidManager gmgr = PSGuidManagerLocator.getGuidMgr();
      IPSGuid wfguid = gmgr.createGuid(PSTypeEnum.WORKFLOW);
      long wfId = wfguid.getUUID();
      PSWorkflow newWorkflow = buildNewWorkflow(name, wfguid);
      configureNewWorkflow(newWorkflow, wfguid, wfId);
      persistNewWorkflow(newWorkflow, wfId, uiWorkflow, name);

      // Return the workflow from the DB
      return getWorkflow(name);
    } catch (Exception ex) {
      log.error(ex.getMessage());
      log.debug(ex.getMessage(), ex);
      throw new PSWorkflowEditorServiceException(ex.getMessage(), ex);
    } finally {
      if (locked) tryToUnlockWorkflow(name);
    }
  }

  /**
   * Builds the new workflow object from the base workflow definition, assigns the supplied GUID
   * and (trimmed) name, and ensures the system roles are present as workflow roles.
   */
  private PSWorkflow buildNewWorkflow(String name, IPSGuid wfguid)
      throws IOException, SAXException, PSDataServiceException {
    PSWorkflow newWorkflow = new PSWorkflow();

    // Get the base workflow definition from the xml file
    String validStringXml = loadBaseWorkflow();

    // Restore the workflow definition into the new workflow
    newWorkflow.fromXML(validStringXml);
    newWorkflow.setGUID(wfguid);
    newWorkflow.setName(name);

    correctWorkflowRoles(newWorkflow);
    return newWorkflow;
  }

  /**
   * Retargets every nested object of the base workflow definition (states, transitions, aging
   * transitions, assigned roles, workflow roles, and notification definitions) to the new
   * workflow id, ensuring each transition carries a notification.
   */
  private void configureNewWorkflow(PSWorkflow newWorkflow, IPSGuid wfguid, long wfId) {
    for (PSState psState : newWorkflow.getStates()) {
      configureStateForNewWorkflow(psState, newWorkflow, wfguid, wfId);
    }
    retargetWorkflowRoles(newWorkflow, wfId);
    retargetNotificationDefs(newWorkflow, wfId);
  }

  private void configureStateForNewWorkflow(
      PSState psState, PSWorkflow newWorkflow, IPSGuid wfguid, long wfId) {
    psState.setWorkflowId(wfId);
    applyNewWorkflowContentValidValue(psState);
    retargetStateTransitions(psState, newWorkflow, wfguid, wfId);
    retargetAgingTransitions(psState, wfId);

    // Set the new workflow ID to the assigned roles for the current state
    int roleAdminId = getRoleIdByName(newWorkflow.getRoles(), "Admin");
    int roleDesignerId = getRoleIdByName(newWorkflow.getRoles(), "Designer");
    retargetAssignedRoles(psState, wfId, roleAdminId, roleDesignerId);
  }

  /** Saves the new workflow and its staging roles, applying it as default when requested. */
  private void persistNewWorkflow(
      PSWorkflow newWorkflow, long wfId, PSUiWorkflow uiWorkflow, String name)
      throws IPSGenericDao.LoadException, IPSGenericDao.SaveException {
    // Save the workflow
    workflowService.saveWorkflow(newWorkflow);
    // Save the staging roles
    saveStagingRoles(wfId, uiWorkflow.getStagingRoleNames());
    if (uiWorkflow.isDefaultWorkflow()) {
      PSWorkFlowUtils.setDefaultWorkflowName(name);
      folderService.applyWorkflowToContent(null);
    }
  }

  private void retargetStateTransitions(
      PSState psState, PSWorkflow newWorkflow, IPSGuid wfguid, long wfId) {
    // Set the new workflow ID to the transitions for the current state
    List<PSTransition> trans = psState.getTransitions();
    for (PSTransition psTransition : trans) {
      retargetTransition(psTransition, newWorkflow, wfguid, wfId);
    }
    // Assign the list of modified transitions for the current state
    // This is important to avoid issues when saving
    psState.setTransitions(trans);
  }

  private void retargetTransition(
      PSTransition psTransition, PSWorkflow newWorkflow, IPSGuid wfguid, long wfId) {
    psTransition.setWorkflowId(wfId);
    retargetNotifications(psTransition.getNotifications(), wfId);
    // ensure all transitions have the notification message set on them
    ensureTransitionHasNotification(psTransition, newWorkflow, wfguid);
    retargetTransitionRoles(psTransition, wfId);
  }

  private void ensureTransitionHasNotification(
      PSTransition psTransition, PSWorkflow newWorkflow, IPSGuid wfguid) {
    ensureNotificationPresent(
        psTransition,
        () -> createNotification(psTransition.getGUID(), wfguid, getNotificationId(newWorkflow)));
  }

  /**
   * Adds the supplied notification to the transition when it carries none. The supplier is
   * invoked only in that case, so callers can defer notification creation (and its workflow
   * lookup) until a notification is actually missing.
   */
  static void ensureNotificationPresent(
      PSTransition psTransition, Supplier<PSNotification> notificationSupplier) {
    List<PSNotification> notifications = psTransition.getNotifications();
    if (notifications.isEmpty()) {
      notifications.add(notificationSupplier.get());
      psTransition.setNotifications(notifications);
    }
  }

  /** Sets the new workflow id on the supplied notifications. */
  static void retargetNotifications(List<PSNotification> notifications, long wfId) {
    for (PSNotification psNotification : notifications) {
      psNotification.setWorkflowId(wfId);
    }
  }

  /** Sets the new workflow id on every transition role of the supplied transition. */
  static void retargetTransitionRoles(PSTransition psTransition, long wfId) {
    for (PSTransitionRole psTransitionRole : psTransition.getTransitionRoles()) {
      psTransitionRole.setWorkflowId(wfId);
    }
  }

  /** Quick Edit and Archive states keep their special content-valid values on a new workflow. */
  static void applyNewWorkflowContentValidValue(PSState psState) {
    if (psState.getName().equals(QUICK_EDIT_STATE)) {
      psState.setContentValidValue("i");
    } else if (psState.getName().equals(ARCHIVE_STATE)) {
      psState.setContentValidValue("u");
    }
  }

  /** Sets the new workflow id on the aging transitions of a state and their notifications. */
  static void retargetAgingTransitions(PSState psState, long wfId) {
    List<PSAgingTransition> agtrans = psState.getAgingTransitions();
    for (PSAgingTransition psAgingTransition : agtrans) {
      psAgingTransition.setWorkflowId(wfId);
      retargetNotifications(psAgingTransition.getNotifications(), wfId);
    }
    psState.setAgingTransitions(agtrans);
  }

  /** Admin and Designer assigned roles are assignees; every other assigned role is a reader. */
  static PSAssignmentTypeEnum assignmentTypeForRoleId(
      int roleId, int roleAdminId, int roleDesignerId) {
    return (roleId == roleAdminId || roleId == roleDesignerId)
        ? PSAssignmentTypeEnum.ASSIGNEE
        : PSAssignmentTypeEnum.READER;
  }

  /** Sets workflow id and assignment type on every assigned role of a state. */
  static void retargetAssignedRoles(
      PSState psState, long wfId, int roleAdminId, int roleDesignerId) {
    for (PSAssignedRole psAssignedRole : psState.getAssignedRoles()) {
      psAssignedRole.setWorkflowId(wfId);
      int roleId = psAssignedRole.getGUID().getUUID();
      psAssignedRole.setAssignmentType(
          assignmentTypeForRoleId(roleId, roleAdminId, roleDesignerId));
    }
  }

  /** Sets the new workflow id on all workflow roles. */
  static void retargetWorkflowRoles(PSWorkflow newWorkflow, long wfId) {
    for (PSWorkflowRole psWorkflowRole : newWorkflow.getRoles()) {
      psWorkflowRole.setWorkflowId(wfId);
    }
  }

  /** Sets the new workflow id on all workflow notification definitions. */
  static void retargetNotificationDefs(PSWorkflow newWorkflow, long wfId) {
    for (PSNotificationDef psNotificationDef : newWorkflow.getNotificationDefs()) {
      psNotificationDef.setWorkflowId(wfId);
    }
  }

  /**
   * Ensures the workflow has all system roles as workflow roles
   *
   * @param workflow
   */
  private void correctWorkflowRoles(PSWorkflow workflow) throws PSDataServiceException {
    List<PSWorkflowRole> workflowRoles = workflow.getRoles();
    PSRoleList roleList = userService.getRoles();
    for (String roleName : roleList.getRoles()) {
      int roleId = getRoleIdByName(workflowRoles, roleName);
      if (roleId == 0) {
        workflowService.addRoleToWorkflow(null, roleName, workflow);
      }
    }
  }

  /*
   * (non-Javadoc)
   *
   * @see com.percussion.user.service.IPSWorkflowEditorService#updateWorkflow(java.lang.String, com.percussion.workflowmanagement.data.PSUiWorkflow)
   */
  @Override
  public PSUiWorkflow updateWorkflow(String workflowName, PSUiWorkflow uiWorkflow)
      throws PSWorkflowEditorServiceException,
          PSNotFoundException,
          IPSGenericDao.LoadException,
          IPSGenericDao.SaveException {
    if (!uiWorkflow.getPreviousWorkflowName().equalsIgnoreCase(workflowName)) {
      throw new PSWorkflowEditorServiceException(
          "Parameters values are inconsistent with the values passed in the object");
    }

    String workflowEditedName = uiWorkflow.getWorkflowName();
    workflowEditedName = (workflowEditedName != null) ? workflowEditedName.trim() : "";

    String previousWorkflowName = uiWorkflow.getPreviousWorkflowName();
    previousWorkflowName = (previousWorkflowName != null) ? previousWorkflowName.trim() : "";

    // Do the workflow name validation
    try {
      // As is a modify step, have previous workflow name
      validateWorkflowName(workflowEditedName, previousWorkflowName);
    } catch (PSWorkflowEditorServiceException e) {
      // Validation rejections (duplicate/restricted/invalid names) are expected
      // client conflicts, not server failures; log at WARN so a 409/400 does not
      // emit a server.log ERROR.
      log.warn(PSExceptionUtils.getMessageForLog(e));
      throw e;
    }

    boolean locked = tryToLockWorkflow(previousWorkflowName);
    try {
      // Obtain the workflow from the DB
      PSWorkflow workflow = getWorkflowFromName(previousWorkflowName);
      if (workflow == null) {
        throw new PSWorkflowEditorServiceException("Invalid workflow: " + previousWorkflowName);
      }

      workflow = workflowService.loadWorkflow(workflow.getGUID());
      // Update the workflow name
      workflow.setName(workflowEditedName);
      // Save the workflow
      workflowService.saveWorkflow(workflow);

      // Save the staging roles
      saveStagingRoles(workflow.getGUID().longValue(), uiWorkflow.getStagingRoleNames());

      // Set the default workflow if correspond
      if (uiWorkflow.isDefaultWorkflow()) {
        String previousDefault = PSWorkFlowUtils.getDefaultWorkflowProperty();
        PSWorkFlowUtils.setDefaultWorkflowName(workflowEditedName);
        if (!previousWorkflowName.equals(previousDefault))
          folderService.applyWorkflowToContent(null);
      }

      // Return the workflow from the DB
      return getWorkflow(workflowEditedName);
    } finally {
      if (locked) tryToUnlockWorkflow(previousWorkflowName);
    }
  }

  /*
   * (non-Javadoc)
   *
   * @see com.percussion.user.service.IPSWorkflowEditorService#deletWorkflow(java.lang.String)
   */
  public void deleteWorkflow(String workflowName) throws PSWorkflowEditorServiceException {
    String workflowEditedName = workflowName.trim();

    boolean locked = tryToLockWorkflow(workflowEditedName);
    try {
      // Check if it is a system workflow name
      List<String> systemWorkflows = Arrays.asList("LocalContent", "Local Content");
      String returnedName = findName(systemWorkflows, workflowEditedName);
      if (!StringUtils.isBlank(returnedName)) {
        throw new PSWorkflowEditorServiceException(
            MessageFormat.format(WORKFLOW_IS_A_SYSTEM_WORKFLOW, workflowEditedName));
      }
      // Obtain the workflow from the DB
      PSWorkflow workflow = getWorkflowFromName(workflowEditedName);
      if (workflow == null)
        throw new PSWorkflowEditorServiceException(
            "Can't find the workflow by given name '" + workflowName + "'.");
      // Check whether there are any items in this workflow
      Collection<Integer> cids = null;
      try {
        cids =
            cmsObjectMgr
                .findContentIdsByWorkflow(workflow.getGUID().getUUID())
                .collect(Collectors.toList());
      } catch (Exception e) {
        log.debug("Failed to find the items by workflow while deleting the workflow:", e);
        throw new PSWorkflowEditorServiceException(
            "Unexpected error occurred while deleting the workflow. "
                + "Please see the log for more details.");
      }
      if (cids.size() > 0) {
        throw new PSWorkflowEditorServiceException(
            MessageFormat.format(PSSteppedWorkflowService.WORKFLOW_HAVE_ITEMS, workflowEditedName));
      }
      try {
        // Delete the workflow
        workflowService.deleteWorkflow(workflow.getGUID());
        // Delete staging roles
        deleteStagingRoles(workflow.getGUID().longValue());
      } catch (Exception ex) {
        String msg = ex.getMessage();
        log.error("Error: {}", ex.getMessage());
        log.debug(ex.getMessage(), ex);
        throw new PSWorkflowEditorServiceException(msg, ex);
      }
    } finally {
      if (locked) {
        tryToUnlockWorkflow(workflowEditedName);
      }
    }
  }

  /*
   * (non-Javadoc)
   *
   * @see com.percussion.user.service.IPSWorkflowEditorService#createStep(java.lang.String, java.lang.String, com.percussion.workflowmanagement.data.PSUiWorkflow)
   *
   * This method is synchronized until the entire process to create a new step is completed, as the validation regarding the existent steps
   * on the system for the edited worklfow, needs to be performed using an updated list of step names.
   *
   */
  @Override
  public synchronized PSUiWorkflow createStep(
      String workflowName, String stepName, PSUiWorkflow uiWorkflow)
      throws PSWorkflowEditorServiceException {
    if (!uiWorkflow.getWorkflowName().equalsIgnoreCase(workflowName)
        || !uiWorkflow.getWorkflowSteps().get(0).getStepName().equalsIgnoreCase(stepName)) {
      throw new PSWorkflowEditorServiceException(
          "Parameters values are inconsistent with the values passed in the object");
    }

    String name = uiWorkflow.getWorkflowSteps().get(0).getStepName();
    name = (name != null) ? name.trim() : "";

    try {
      // As is a new step, don't have previous step name
      validateStateName(workflowName, name, "");
    } catch (PSWorkflowEditorServiceException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      throw e;
    }

    PSWorkflow workflow;
    boolean locked = tryToLockWorkflow(workflowName);
    try {
      workflow = createStepInWorkflow(workflowName, uiWorkflow);
    } finally {
      if (locked) {
        tryToUnlockWorkflow(workflowName);
      }
    }

    // Return the workflow from the DB
    return getWorkflow(workflow.getName());
  }

  private boolean tryToLockWorkflow(String workflowName) {
    if (StringUtils.isBlank(workflowName)) {
      return false;
    }

    boolean locked = lockMgr.getLock(workflowName);
    if (!locked) {
      log.error("Timeout attempting to lock workflow for modification: " + workflowName);
      throw new RuntimeException(
          "Timeout attempting to lock workflow for modification, please try again later.");
    }
    return locked;
  }

  private void tryToUnlockWorkflow(String workflowName) {
    boolean unlocked = lockMgr.releaseLock(workflowName);
    if (!unlocked) {
      log.warn("Unabled to release lock for workflow: " + workflowName);
    }
  }

  /**
   * Applies the #8401 step fields to a newly created state. An explicit non-blank description wins;
   * omitted/blank keeps the legacy default of the step name. An explicit {@code contentValidValue}
   * wins; omitted keeps the {@code createState} default ("n" Draft). An explicit {@code sortOrder}
   * wins; omitted uses {@code defaultSortOrder} (the stepped insertion order).
   */
  static void applyStepCreateFields(
      PSState newState, PSUiWorkflowStep step, Integer defaultSortOrder) {
    String requestedDescription = step.getDescription();
    newState.setDescription(
        requestedDescription != null && !requestedDescription.isBlank()
            ? requestedDescription
            : step.getStepName());
    if (step.getContentValidValue() != null) {
      newState.setContentValidValue(step.getContentValidValue());
    }
    newState.setSortOrder(step.getSortOrder() != null ? step.getSortOrder() : defaultSortOrder);
  }

  /**
   * Applies the #8401 step fields to an existing state on update. {@code null} means "leave
   * unchanged" so legacy editor payloads that never carried these fields keep the stored values; an
   * empty description clears the stored description.
   */
  static void applyStepUpdateFields(PSState currentState, PSUiWorkflowStep editedStep) {
    if (editedStep.getDescription() != null) {
      currentState.setDescription(editedStep.getDescription());
    }
    if (editedStep.getContentValidValue() != null) {
      currentState.setContentValidValue(editedStep.getContentValidValue());
    }
    if (editedStep.getSortOrder() != null) {
      currentState.setSortOrder(editedStep.getSortOrder());
    }
  }

  /** Copies the stored #8401 step fields from {@code state} onto its UI projection. */
  static void copyStepFields(PSState state, PSUiWorkflowStep uiStep) {
    uiStep.setDescription(state.getDescription());
    uiStep.setContentValidValue(state.getContentValidValue());
    uiStep.setSortOrder(state.getSortOrder());
  }

  /** All step role names plus the subset with notifications enabled, in encounter order. */
  record StepRoleNames(List<String> names, List<String> notifiedNames) {}

  static StepRoleNames stepRoleNames(List<PSUiWorkflowStepRole> stepRoles) {
    List<String> names = new ArrayList<>();
    List<String> notifiedNames = new ArrayList<>();
    for (PSUiWorkflowStepRole stepRole : stepRoles) {
      names.add(stepRole.getRoleName());
      if (stepRole.isEnableNotification()) {
        notifiedNames.add(stepRole.getRoleName());
      }
    }
    return new StepRoleNames(names, notifiedNames);
  }

  private PSWorkflow loadWorkflowOrThrow(String workflowName, String notFoundMessage) {
    PSWorkflow workflow = getWorkflowFromName(workflowName);
    if (workflow == null) {
      throw new PSWorkflowEditorServiceException(notFoundMessage);
    }
    return workflowService.loadWorkflow(workflow.getGUID());
  }

  private PSState findPreviousState(PSWorkflow workflow, String previousStateName) {
    for (PSState psState : workflow.getStates()) {
      if (psState.getLabel().equalsIgnoreCase(previousStateName)) {
        return psState;
      }
    }
    throw new IllegalArgumentException(
        MessageFormat.format(PSSteppedWorkflowService.STATE_NOT_FOUND, previousStateName));
  }

  private PSState requireNextState(
      PSWorkflow workflow, PSState previousState, String previousStateName) {
    PSState nextState = getToStateByTransition(workflow, previousState, TRANSITION_NAME_SUBMIT);
    if (nextState == null) {
      throw new IllegalArgumentException(
          "The target step for " + previousStateName + " was not found in the workflow.");
    }
    return nextState;
  }

  static void bumpSortOrdersAfter(List<PSState> states, Integer previousSortOrder) {
    for (PSState stateUpdate : states) {
      if (stateUpdate.getSortOrder() > previousSortOrder) {
        stateUpdate.setSortOrder(stateUpdate.getSortOrder() + 10);
      }
    }
  }

  private void addNewStepToWorkflow(
      PSWorkflow workflow,
      PSUiWorkflowStep workflowUiStep,
      PSState previousState,
      PSState nextState,
      PSState pendingState) {
    List<PSState> states = workflow.getStates();

    IPSGuid guid = workflow.getGUID();
    PSState newState = workflowService.createState(guid);
    newState.setName(workflowUiStep.getStepName());
    applyStepCreateFields(newState, workflowUiStep, previousState.getSortOrder() + 10);

    bumpSortOrdersAfter(states, previousState.getSortOrder());

    StepRoleNames roleNames = stepRoleNames(workflowUiStep.getStepRoles());
    addWorkflowRolesToState(workflow, newState, roleNames.names(), roleNames.notifiedNames());

    states.add(newState);

    // Repoint the previous and next state submit and reject transitions to point to the newly
    // created state.
    repointTransitions(previousState, nextState, newState.getStateId());

    Map<String, List<String>> transRoles =
        convertStepRolesToTransitionRoles(workflowUiStep.getStepRoles());

    addTransitionsToState(workflow, newState, previousState, nextState, pendingState, transRoles);
  }

  private PSWorkflow createStepInWorkflow(String workflowName, PSUiWorkflow uiWorkflow) {
    PSWorkflow workflow =
        loadWorkflowOrThrow(workflowName, "Invalid workflow: " + workflowName);

    String previousStateName = uiWorkflow.getPreviousStepName();
    PSState previousState = findPreviousState(workflow, previousStateName);
    PSState nextState = requireNextState(workflow, previousState, previousStateName);
    PSState pendingState = workflowService.loadWorkflowStateByName("Pending", workflow.getGUID());

    // Using the object passed from the client to create the new step
    for (PSUiWorkflowStep workflowUiStep : uiWorkflow.getWorkflowSteps()) {
      addNewStepToWorkflow(workflow, workflowUiStep, previousState, nextState, pendingState);
    }

    workflowService.saveWorkflow(workflow);
    return workflow;
  }

  /** Edited and previous step names after trimming and the locked-state Approved remap. */
  record EditedStepNames(String editedName, String previousName) {}

  static String trimOrEmpty(String value) {
    return value != null ? value.trim() : "";
  }

  static EditedStepNames editedStepNames(PSUiWorkflow uiWorkflow) {
    String editedName = trimOrEmpty(uiWorkflow.getWorkflowSteps().get(0).getStepName());
    String previousName = trimOrEmpty(uiWorkflow.getPreviousStepName());

    // If the step name is Approved, change the names to update the Quick Edit state
    // The names for locked steps are not editable
    if (editedName.equals("Approved")) {
      return new EditedStepNames(QUICK_EDIT_STATE, QUICK_EDIT_STATE);
    }
    return new EditedStepNames(editedName, previousName);
  }

  private PSState findAndRenameState(PSWorkflow workflow, String previousName, String editedName)
      throws PSWorkflowEditorServiceException {
    for (PSState state : workflow.getStates()) {
      if (state.getName().equals(previousName)) {
        state.setName(editedName);
        return state;
      }
    }
    throw new PSWorkflowEditorServiceException(
        MessageFormat.format(PSSteppedWorkflowService.STATE_NOT_FOUND, previousName));
  }

  static boolean isQuickEditPublish(PSState currentState, String transitionName) {
    return currentState.getName().equals(QUICK_EDIT_STATE)
        && transitionName.contentEquals(TRANSITION_NAME_PUBLISH);
  }

  private List<PSTransition> updateTransitionRoles(
      PSWorkflow workflow,
      PSState currentState,
      List<PSUiWorkflowStepRole> stepRoles,
      List<String> stepRoleNamesWithEnableNotification)
      throws PSWorkflowEditorServiceException {
    Map<String, List<String>> transRoles = convertStepRolesToTransitionRoles(stepRoles);
    List<PSTransition> transitions = new ArrayList<>();

    for (Entry<String, List<String>> entry : transRoles.entrySet()) {
      PSTransition transition = getTransitionByName(currentState, entry.getKey());
      if (transition == null) {
        throw new PSWorkflowEditorServiceException(
            "Can't find the transition by given name " + entry.getKey());
      }
      List<PSTransitionRole> transitionRoles = new ArrayList<>();
      List<PSTransitionRole> tempRoles =
          createTransitionRoles(workflow, transition, entry.getValue());
      transitionRoles.addAll(tempRoles);
      transition.setTransitionRoles(transitionRoles);
      transitions.add(transition);

      if (isQuickEditPublish(currentState, entry.getKey())) {
        PSTransition updatedRemoveTransition =
            updateRemoveTransition(
                workflow, currentState, entry.getValue(), stepRoleNamesWithEnableNotification);
        transitions.add(updatedRemoveTransition);
      }
    }
    return transitions;
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.workflowmanagement.service.IPSWorkflowEditorService#updateStep(java.lang.String, java.lang.String, com.percussion.workflowmanagement.data.PSUiWorkflow)
   */
  @Override
  public PSUiWorkflow updateStep(String workflowName, String stepName, PSUiWorkflow uiWorkflow)
      throws PSWorkflowEditorServiceException {
    if (!uiWorkflow.getWorkflowName().equalsIgnoreCase(workflowName)
        || !uiWorkflow.getPreviousStepName().equalsIgnoreCase(stepName)) {
      throw new PSWorkflowEditorServiceException(
          "Parameters values are inconsistent with the values passed in the object");
    }

    EditedStepNames editedNames = editedStepNames(uiWorkflow);

    try {
      validateStateName(
          uiWorkflow.getWorkflowName(), editedNames.editedName(), editedNames.previousName());
    } catch (PSWorkflowEditorServiceException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      throw e;
    }

    boolean locked = tryToLockWorkflow(workflowName);

    try {
      PSWorkflow workflow =
          loadWorkflowOrThrow(
              uiWorkflow.getWorkflowName(),
              "Can't find the workflow by given name '" + uiWorkflow.getWorkflowName() + "'.");
      PSState currentState =
          findAndRenameState(workflow, editedNames.previousName(), editedNames.editedName());

      // Update step description / publishing eligibility / sort order when supplied (#8401).
      PSUiWorkflowStep editedStep = uiWorkflow.getWorkflowSteps().get(0);
      applyStepUpdateFields(currentState, editedStep);

      StepRoleNames roleNames = stepRoleNames(editedStep.getStepRoles());
      currentState.setAssignedRoles(new ArrayList<>());
      addWorkflowRolesToState(
          workflow, currentState, roleNames.names(), roleNames.notifiedNames());

      currentState.setTransitions(
          updateTransitionRoles(
              workflow, currentState, editedStep.getStepRoles(), roleNames.notifiedNames()));

      // Add those roles to Edit transition of Pending and Live states
      if (currentState.getName().equals(QUICK_EDIT_STATE)) {
        updateApprovedState(workflow, roleNames.names(), roleNames.notifiedNames());
      }

      workflowService.saveWorkflow(workflow);
      return getWorkflow(workflow.getName());
    } finally {
      if (locked) {
        tryToUnlockWorkflow(workflowName);
      }
    }
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.workflowmanagement.service.IPSWorkflowEditorService#deleteStep(java.lang.String, java.lang.String, com.percussion.workflowmanagement.data.PSUiWorkflow)
   */
  @Override
  public PSUiWorkflow deleteStep(String workflowName, String stepName)
      throws PSWorkflowEditorServiceException {
    boolean locked = tryToLockWorkflow(workflowName);
    try {
      String name = stepName.trim();
      PSWorkflow workflow = getWorkflowFromName(workflowName);

      if (workflow == null) {
        throw new PSWorkflowEditorServiceException(
            "Can't find the workflow by given name '" + workflowName + "'.");
      }
      workflow = workflowService.loadWorkflow(workflow.getGUID());
      List<PSState> states = workflow.getStates();
      PSState currentState = null;
      for (PSState state : states) {
        if (state.getName().equalsIgnoreCase(name)) {
          currentState = state;
          break;
        }
      }
      if (currentState == null) {
        throw new PSWorkflowEditorServiceException(
            MessageFormat.format(PSSteppedWorkflowService.STATE_NOT_FOUND, name));
      }

      // Check if it is a system state
      List<String> systemStates = Arrays.asList("Draft", "Review", "Approved", "Archive");
      String returnedName = findName(systemStates, name);
      if (!returnedName.isEmpty()) {
        throw new PSWorkflowEditorServiceException(STATE_IS_A_SYSTEM_STATE);
      }
      // Check whether there are any items in this state
      Collection<Integer> cids = null;
      try {
        cids =
            cmsObjectMgr
                .findContentIdsByWorkflowStatus(
                    workflow.getGUID().getUUID(), currentState.getGUID().getUUID())
                .collect(Collectors.toList());
      } catch (Exception e) {
        log.error(
            "Failed to find the items by workflow and state while deleteing the step, Error: {}",
            PSExceptionUtils.getMessageForLog(e));
        log.debug(PSExceptionUtils.getDebugMessageForLog(e));
        throw new PSWorkflowEditorServiceException(
            "Unexpected error occurred while deleting the step. "
                + "Please see the log for more details.");
      }
      if (cids.size() > 0) {
        throw new PSWorkflowEditorServiceException(
            MessageFormat.format(PSSteppedWorkflowService.STATE_HAVE_ITEMS, name));
      }
      PSState prevState = getToStateByTransition(workflow, currentState, TRANSITION_NAME_REJECT);
      PSState nextState = getToStateByTransition(workflow, currentState, TRANSITION_NAME_SUBMIT);
      repointTransitions(prevState, nextState);

      // Reset the sort order of the steps
      long currStateSortOrder = currentState.getSortOrder();
      for (PSState state : states) {
        if (state.getSortOrder() > currStateSortOrder) {
          state.setSortOrder(state.getSortOrder() - 10);
        }
      }

      states.remove(currentState);
      workflowService.saveWorkflow(workflow);
      return getWorkflow(workflowName);
    } finally {
      if (locked) {
        tryToUnlockWorkflow(workflowName);
      }
    }
  }

  /*
   * (non-Javadoc)
   *
   * @see
   * com.percussion.user.service.IPSWorkflowEditorService#getStatesChoices
   * (java.lang.String)
   */
  @Override
  public List<PSState> getStates(String workflowName) {
    if (!StringUtils.isEmpty(workflowName)) {
      PSWorkflow workflow = getWorkflowFromName(workflowName);
      if (workflow != null) {
        return workflow.getStates();
      }
    }
    // if the workflow name is null return null
    return null;
  }

  /**
   * Helper method that will create and add transitions to the supplied currentState. Loops through
   * the transRoles map keys and creates the transition for each key. See {@link
   * #createTransition(PSWorkflow, IPSGuid, String, long)} for details. The to state id is set based
   * on the transition name. TRANSITION_NAME_REJECT -> previous state id, TRANSITION_NAME_SUBMIT ->
   * next state id and TRANSITION_NAME_APPROVE or TRANSITION_NAME_PUBLISH -> pending state id.
   *
   * @param workflow assumed not <code>null</code>
   * @param currentState assumed not <code>null</code>
   * @param previousState assumed not <code>null</code>
   * @param nextState assumed not <code>null</code>
   * @param pendingState assumed not <code>null</code>
   * @param transRoles assumed not <code>null</code>
   */
  private void addTransitionsToState(
      PSWorkflow workflow,
      PSState currentState,
      PSState previousState,
      PSState nextState,
      PSState pendingState,
      Map<String, List<String>> transRoles) {
    // Add transitions to state
    List<PSTransition> transitions = currentState.getTransitions();

    for (Entry<String, List<String>> entry : transRoles.entrySet()) {
      String transitionName = entry.getKey();
      long toStateId = 0;
      if (transitionName.equalsIgnoreCase(TRANSITION_NAME_APPROVE)
          || transitionName.equalsIgnoreCase(TRANSITION_NAME_PUBLISH)) {
        toStateId = pendingState.getStateId();
      } else if (transitionName.equalsIgnoreCase(TRANSITION_NAME_SUBMIT)) {
        toStateId = nextState.getStateId();
      } else if (transitionName.equalsIgnoreCase(TRANSITION_NAME_REJECT)) {
        toStateId = previousState.getStateId();
      }

      PSTransition transition =
          createTransition(workflow, currentState.getGUID(), transitionName, toStateId);
      List<PSTransitionRole> transitionRoles = transition.getTransitionRoles();
      List<PSTransitionRole> tempRoles =
          createTransitionRoles(workflow, transition, entry.getValue());
      transitionRoles.addAll(tempRoles);
      transition.setTransitionRoles(transitionRoles);

      // Add the new transition to the worflow transitions
      transitions.add(transition);
    }
    currentState.setTransitions(transitions);
  }

  /**
   * Sets the to state id of the submit transition of the supplied prevState to the state of the
   * supplied nextState and sets the to state id of the reject transition of the supplied prevState
   * to the state of the supplied nextState
   *
   * @param prevState assumed not <code>null</code>
   * @param nextState assumed not <code>null</code>
   */
  private void repointTransitions(PSState prevState, PSState nextState) {
    List<PSTransition> prevTrans = prevState.getTransitions();
    for (PSTransition psTransition : prevTrans) {
      if (psTransition.getLabel().equalsIgnoreCase(TRANSITION_NAME_SUBMIT)) {
        psTransition.setToState(nextState.getStateId());
        break;
      }
    }
    prevState.setTransitions(prevTrans);
    List<PSTransition> nextTrans = nextState.getTransitions();
    for (PSTransition psTransition : nextTrans) {
      if (psTransition.getLabel().equalsIgnoreCase(TRANSITION_NAME_REJECT)) {
        psTransition.setToState(prevState.getStateId());
        break;
      }
    }
    nextState.setTransitions(nextTrans);
  }

  /**
   * Retrieves a list of all workflow names existing.
   *
   * @return a list of workflows name. Maybe empty but never <code>null</code>
   */
  private List<String> getWorkflowArrayList() {
    PSEnumVals workflows = getWorkflowList();

    List<String> workflowsList = new ArrayList<>();
    for (EnumVal workflow : workflows.getEntries()) {
      workflowsList.add(workflow.getValue());
    }

    return workflowsList;
  }

  /**
   * Finds all the states that belong to the workflow named as the parameter. If no workflow with
   * that name is found, it returns <code>null</code>
   *
   * @param workflowName the name of the workflow of which we are going to retrieve the states from.
   *     Maybe empty or <code>null</code>
   * @return a <code>Set<String></code> object. Maybe empty or <code>null</code>
   */
  private List<String> getStateList(String workflowName) {
    List<PSState> workflowStates = getStates(workflowName);

    List<String> workflowStatesArray = new ArrayList<>();
    for (PSState state : workflowStates) {
      workflowStatesArray.add(state.getLabel());
    }

    return workflowStatesArray;
  }

  /**
   * Helper method to create list of transition role objects for the supplied list of role names.
   *
   * @param workflow The workflow object under which the transition exists. Assumed not <code>null
   *     </code>.
   * @param transition The transition object for which the role is needs to be created, assumed not
   *     <code>null</code>
   * @param roleNames The list of role names assumed not <code>null</code>.
   * @return List of transition roles, never <code>null</code>, may be empty.
   */
  private List<PSTransitionRole> createTransitionRoles(
      PSWorkflow workflow, PSTransition transition, List<String> roleNames) {
    List<PSTransitionRole> tranRoles = new ArrayList<>();
    for (String roleName : roleNames) {
      int roleId = getRoleIdByName(workflow.getRoles(), roleName);
      if (roleId == 0) {
        // This should not happen as all roles must be in the workflow at this point.
        log.debug("Skipping adding role " + roleName + " as it is not assigned to the workflow.");
        continue;
      }
      PSTransitionRole transRole = new PSTransitionRole();
      transRole.setRoleId(roleId);
      transRole.setTransitionId(transition.getGUID().getUUID());
      transRole.setWorkflowId(workflow.getGUID().getUUID());
      // Don't add duplicates
      if (!tranRoles.contains(transRole)) {
        tranRoles.add(transRole);
      }
    }
    return tranRoles;
  }

  /**
   * Helper method to add all the workflow roles to the supplied state, if the role is in the list
   * supplied state role names, then the role's assignment type is set to
   * PSAssignmentTypeEnum.ASSIGNEE otherwise PSAssignmentTypeEnum.READER. For Quick Edit and Live
   * notify setting is ignored (only set on Pending state).
   *
   * @param workflow The workflow object of the supplied state, assumed not <code>null</code>.
   * @param state The state object for which the roles needs to be added, assumed not <code>null
   *     </code>
   * @param stateRoleNames The list of state roles names, assumed not <code>null</code>
   */
  private void addWorkflowRolesToState(
      PSWorkflow workflow,
      PSState state,
      List<String> stateRoleNames,
      List<String> stateRoleNamesWithNotification) {
    List<PSAssignedRole> assignedRoles = state.getAssignedRoles();
    for (PSWorkflowRole workflowRole : workflow.getRoles()) {
      IPSGuid roleGuid = workflowRole.getGUID();
      PSAssignedRole newAssignedRole = new PSAssignedRole();
      newAssignedRole.setGUID(roleGuid);
      newAssignedRole.setStateId(state.getGUID().getUUID());
      newAssignedRole.setWorkflowId(workflow.getGUID().getUUID());
      PSAssignmentTypeEnum asType =
          stateRoleNames.contains(workflowRole.getName())
              ? PSAssignmentTypeEnum.ASSIGNEE
              : PSAssignmentTypeEnum.READER;
      newAssignedRole.setAssignmentType(asType);
      // Check if the notification is enabled for the role
      newAssignedRole.setDoNotify(false);
      if (stateRoleNamesWithNotification.contains(workflowRole.getName())
          && !(state.getName().equals(QUICK_EDIT_STATE) || state.getName().equals(LIVE_STATE))) {
        newAssignedRole.setDoNotify(true);
      }
      assignedRoles.add(newAssignedRole);
    }
    state.setAssignedRoles(assignedRoles);
  }

  /**
   * Helper method that converts the supplied step roles (role name and available transitions) to a
   * map of transition and list of role names.
   *
   * @param stepRoles assumed not <code>null</code>.
   * @return Map never <code>null</code> may be empty.
   */
  private Map<String, List<String>> convertStepRolesToTransitionRoles(
      List<PSUiWorkflowStepRole> stepRoles) {
    Map<String, List<String>> transitionAndRoles = new HashMap<>();
    for (PSUiWorkflowStepRole stepRole : stepRoles) {
      for (PSUiWorkflowStepRoleTransition stepTrans : stepRole.getRoleTransitions()) {
        String transition = stepTrans.getTransitionPermission();
        List<String> roles = transitionAndRoles.get(transition);
        if (roles == null) {
          roles = new ArrayList<>();
          transitionAndRoles.put(transition, roles);
        }
        roles.add(stepRole.getRoleName());
      }
    }
    return transitionAndRoles;
  }

  /**
   * Creates a transition object with supplied name and workflow and state guids, set the to state
   * of the transition to the supplied toStateId.
   *
   * @param workflow The new transition is created with this workflow id, assumed not <code>null
   *     </code>
   * @param stateGuid used as the from state id of the transition, assumed not <code>null</code>
   * @param transitionName New transiton's label, description and name are set this string, assumed
   *     not <code>blank</code>
   * @param toStateId assumed a valid state id, transtions to state id is set to this id.
   */
  private PSTransition createTransition(
      PSWorkflow workflow, IPSGuid stateGuid, String transitionName, long toStateId) {
    IPSGuid workflowGuid = workflow.getGUID();
    PSTransition transition = workflowService.createTransition(workflowGuid, stateGuid);
    transition.setAllowAllRoles(false);
    transition.setLabel(transitionName);
    transition.setDescription(transitionName);
    transition.setTrigger(transitionName);
    transition.setToState(toStateId);
    if (transitionName.equalsIgnoreCase(TRANSITION_NAME_APPROVE)) {
      transition.setTransitionAction(
          "Java/global/percussion/extensions/general/perc_LockLocalContent");
    }
    if (transitionName.equalsIgnoreCase(TRANSITION_NAME_SUBMIT)) {
      transition.setDefaultTransition(true);
    }
    long notificationId = getNotificationId(workflow);
    PSNotification notif = createNotification(transition.getGUID(), workflowGuid, notificationId);
    List<PSNotification> notifications = transition.getNotifications();
    notifications.add(notif);
    transition.setNotifications(notifications);
    return transition;
  }

  /**
   * Creates a notification object with supplied name and workflow and transition guids.
   *
   * @param transitionGuid used as the transition id of the transition, assumed not <code>null
   *     </code>
   * @param workflowGuid The new transition is created with this workflow id, assumed not <code>null
   *     </code>
   */
  private PSNotification createNotification(
      IPSGuid transitionGuid, IPSGuid workflowGuid, long notificationId) {
    PSNotification notification = workflowService.createNotification(workflowGuid, transitionGuid);
    notification.setNotificationId(notificationId);
    return notification;
  }

  /**
   * Helper method that will repoint the previous state submit transition to the current state and
   * next state reject transition to current state.
   *
   * @param prevState assumed not <code>null</code>
   * @param nextState assumed not <code>null</code>
   * @param currentStateId id of the current state.
   */
  private void repointTransitions(PSState prevState, PSState nextState, long currentStateId) {
    List<PSTransition> prevTrans = prevState.getTransitions();

    for (PSTransition psTransition : prevTrans) {
      if (psTransition.getLabel().equalsIgnoreCase(TRANSITION_NAME_SUBMIT)) {
        psTransition.setToState(currentStateId);
        break;
      }
    }
    prevState.setTransitions(prevTrans);
    List<PSTransition> nextTrans = nextState.getTransitions();
    for (PSTransition psTransition : nextTrans) {
      if (psTransition.getLabel().equalsIgnoreCase(TRANSITION_NAME_REJECT)) {
        psTransition.setToState(currentStateId);
        break;
      }
    }
    nextState.setTransitions(nextTrans);
  }

  /**
   * Helper method to find the to state id of the given transition and return the state object from
   * the supplied workflow.
   *
   * @param workflow assumed not <code>null</code>.
   * @param fromState assumed not <code>null</code>
   * @param transitionName assumed not <code>null</code>
   * @return PSState object of to state or <code>null</code> if not found.
   */
  private PSState getToStateByTransition(
      PSWorkflow workflow, PSState fromState, String transitionName) {
    PSState toState = null;
    List<PSTransition> prevTrans = fromState.getTransitions();
    long toStateId = -1;
    for (PSTransition psTransition : prevTrans) {
      if (psTransition.getLabel().equalsIgnoreCase(transitionName)) {
        toStateId = psTransition.getToState();
        break;
      }
    }
    for (PSState psState : workflow.getStates()) {
      if (psState.getGUID().getUUID() == toStateId) {
        toState = psState;
        break;
      }
    }
    return toState;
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

      // Order the states list
      List<PSState> workflowStatesList = new ArrayList<>();
      workflowStatesList = workflow.getStates();
      WorkFlowStatesComparator comp = new WorkFlowStatesComparator();
      Collections.sort(workflowStatesList, comp);
      workflow.setStates(workflowStatesList);
    }

    return workflow;
  }

  /**
   * Gets the role name for the specified workflow and role id
   *
   * @param workflow the workflow that contains the roles assumed not <code>null</code>.
   * @param roleId the role Id assumed not <code>null</code>.
   * @return the role name, may be empty never<code>null</code> if the role could not be found.
   */
  private String getRoleName(PSWorkflow workflow, Integer roleId) {
    String roleName = "";

    for (PSWorkflowRole role : workflow.getRoles()) {
      if (roleId == role.getGUID().getUUID()) {
        roleName = role.getName();
      }
    }
    return roleName;
  }

  /**
   * Helper method to get the transition object from a state given the transition name
   *
   * @param currentState the state that contains the transitions assumed not <code>null</code>.
   * @param transitionName the transition name to find assumed not <code>null</code>. * @return the
   *     transition object, may be <code>null</code> if the transition could not be found.
   */
  private PSTransition getTransitionByName(PSState currentState, String transitionName) {
    PSTransition transition = null;
    for (PSTransition trans : currentState.getTransitions()) {
      if (trans.getName().equalsIgnoreCase(transitionName)) {
        transition = trans;
        break;
      }
    }
    return transition;
  }

  private long getNotificationId(PSWorkflow workflow) {
    long notificationId = 0;
    List<PSNotificationDef> notifsDef = workflow.getNotificationDefs();
    notificationId = notifsDef.get(0).getGUID().getUUID();
    return notificationId;
  }

  static List<String> permissionNames(PSState state, boolean excludeRemoveTransition) {
    List<String> permissionNames = new ArrayList<>();
    for (PSTransition transition : state.getTransitions()) {
      // The Remove transition permission is handled by the Publish transition, so it is not
      // needed when excludeRemoveTransition is set (Approved projection).
      if (!excludeRemoveTransition || !transition.getName().equals(TRANSITION_NAME_REMOVE)) {
        permissionNames.add(transition.getLabel());
      }
    }
    return permissionNames;
  }

  static boolean isAdminOrAssignee(PSAssignedRole assignedRole) {
    PSAssignmentTypeEnum assignmentRoleType = assignedRole.getAssignmentType();
    return assignmentRoleType == PSAssignmentTypeEnum.ADMIN
        || assignmentRoleType == PSAssignmentTypeEnum.ASSIGNEE;
  }

  static List<PSUiWorkflowStepRoleTransition> roleTransitionsForRole(
      PSState state, int roleId, boolean excludeRemoveTransition) {
    List<PSUiWorkflowStepRoleTransition> transitions = new ArrayList<>();
    for (PSTransition transition : state.getTransitions()) {
      if (excludeRemoveTransition && transition.getName().equals(TRANSITION_NAME_REMOVE)) {
        continue;
      }
      for (PSTransitionRole tranRole : transition.getTransitionRoles()) {
        if (tranRole.getRoleId() == roleId) {
          PSUiWorkflowStepRoleTransition stepRoleTransition =
              new PSUiWorkflowStepRoleTransition();
          stepRoleTransition.setTransitionPermission(transition.getLabel());
          transitions.add(stepRoleTransition);
        }
      }
    }
    return transitions;
  }

  /**
   * Builds the sorted ADMIN/ASSIGNEE step roles for {@code state}. When {@code
   * notificationRoleIds} is non-null it decides notification (Approved projection, sourced from
   * Pending); otherwise each assigned role's own notify flag is used.
   */
  private List<PSUiWorkflowStepRole> buildStepRoles(
      PSWorkflow workflow,
      PSState state,
      boolean excludeRemoveTransition,
      Set<Integer> notificationRoleIds) {
    List<PSUiWorkflowStepRole> stepRoles = new ArrayList<>();
    for (PSAssignedRole assignedRole : state.getAssignedRoles()) {
      if (!isAdminOrAssignee(assignedRole)) {
        continue;
      }
      int roleId = assignedRole.getGUID().getUUID();
      String roleName = getRoleName(workflow, roleId);
      boolean isNotified =
          notificationRoleIds != null
              ? notificationRoleIds.contains(roleId)
              : assignedRole.isDoNotify();
      PSUiWorkflowStepRole stepRole = new PSUiWorkflowStepRole(roleName, roleId, isNotified);
      stepRole.setRoleTransitions(roleTransitionsForRole(state, roleId, excludeRemoveTransition));
      stepRoles.add(stepRole);
    }
    Collections.sort(stepRoles, new WorkFlowRolesComparator());
    return stepRoles;
  }

  private PSUiWorkflowStep toUiStep(PSWorkflow workflow, PSState state) {
    PSUiWorkflowStep uiWorkflowStep = new PSUiWorkflowStep();
    uiWorkflowStep.setStepName(state.getName());
    copyStepFields(state, uiWorkflowStep);
    uiWorkflowStep.setPermissionNames(permissionNames(state, false));
    uiWorkflowStep.setStepRoles(buildStepRoles(workflow, state, false, null));
    return uiWorkflowStep;
  }

  static boolean isApprovedCandidate(PSState state, boolean addApprovedRole) {
    return excludedStates.contains(state.getName())
        && addApprovedRole
        && state.getName().equals(QUICK_EDIT_STATE);
  }

  private PSUiWorkflowStep toApprovedStep(PSWorkflow workflow, PSState state) {
    PSUiWorkflowStep approvedState = getApprovedState(workflow, state);
    approvedState.setPermissionNames(permissionNames(state, true));
    return approvedState;
  }

  /**
   * Converts an <code>PSWorkflow</code> object to <code>PSUiWorkflow</code>
   *
   * @param workflow The <code>PSWorkflow</code> object to convert
   * @return a <code>PSUiWorkflow</code> object
   */
  private PSUiWorkflow toPSUiWorkflow(PSWorkflow workflow) throws IPSGenericDao.LoadException {
    PSUiWorkflow uiWorkflow = new PSUiWorkflow();

    uiWorkflow.setWorkflowName(workflow.getName());
    uiWorkflow.setDefaultWorkflow(
        workflow.getName().equalsIgnoreCase(workflowService.getDefaultWorkflowName()));
    List<PSUiWorkflowStep> uiWorkflowSteps = new ArrayList<>();

    // Flag for Approved state
    boolean addApprovedRole = true;

    for (PSState state : workflow.getStates()) {
      if (!excludedStates.contains(state.getName())) {
        uiWorkflowSteps.add(toUiStep(workflow, state));
      }
      if (isApprovedCandidate(state, addApprovedRole)) {
        uiWorkflowSteps.add(toApprovedStep(workflow, state));
        addApprovedRole = false;
      }
    }
    uiWorkflow.setWorkflowSteps(uiWorkflowSteps);
    // Set staging roles
    uiWorkflow.setStagingRoleNames(getStagingRoles(workflow.getGUID().longValue()));
    return orderStepPermissions(uiWorkflow);
  }

  /**
   * Create a workflow state for the Approved state including Admin and Editor roles
   *
   * @param workflow
   * @param state
   * @return the workflow step object, never<code>null</code>
   */
  private PSUiWorkflowStep getApprovedState(PSWorkflow workflow, PSState state) {
    // Consolidate Approved state: assigned roles come from the Quick Edit state, but
    // notifications come from the Pending state, and the Remove transition is folded into
    // Publish. (The former trailing defaultTransitions list was built and never attached to
    // the step, so it is dropped as dead code with no observable effect.)
    PSUiWorkflowStep workflowApprovedStep = new PSUiWorkflowStep();
    workflowApprovedStep.setStepName("Approved");
    copyStepFields(state, workflowApprovedStep);

    Set<Integer> notificationRoles = getNotificationRoleIds(workflow, PENDING_STATE);
    workflowApprovedStep.setStepRoles(buildStepRoles(workflow, state, true, notificationRoles));

    return workflowApprovedStep;
  }

  /**
   * Get the roles ids for roles with notify enabled in the specified state.
   *
   * @param workflow The workflow object containing the state, assumed not <code>null</code>.
   * @param stateName The name of the state to find, assumed not empty and to be in the supplied
   *     workflow object.
   * @return The list of role ids from the specified state that have notify enabled, not <code>null
   *     </code>, may be empty.
   */
  private Set<Integer> getNotificationRoleIds(PSWorkflow workflow, String stateName) {
    Set<Integer> result = new HashSet<>();
    PSState pendingState = getWorkflowStateByName(workflow, stateName);
    if (pendingState == null) {
      return result;
    }

    List<PSAssignedRole> roles = pendingState.getAssignedRoles();
    for (PSAssignedRole role : roles) {
      if (role.isDoNotify()) {
        result.add(role.getGUID().getUUID());
      }
    }

    return result;
  }

  /**
   * Find a workflow state by name in the workflow passed as parameter roles
   *
   * @param workflow the workflow object
   * @param stateName the name of the state to find
   * @return the workflow state object, can be<code>null</code> if it is not found
   */
  private PSState getWorkflowStateByName(PSWorkflow workflow, String stateName) {
    PSState stateFound = null;
    for (PSState state : workflow.getStates()) {
      if (state.getName().equals(stateName)) {
        stateFound = state;
        break;
      }
    }
    return stateFound;
  }

  /**
   * Validate the workflow name. Cannot be empty, a reserved state {LocalContent, Local Content},
   * must be unique and only contain valid characters a-z, -, _ and <space>, strip leading and
   * trailing spaces.
   *
   * @param workflowName the name for the new workflow, may not <code>null</code>
   * @param previousWorkflowName if is an update the name that has before, can be empty but not
   *     <code>null</code>
   */
  private void validateWorkflowName(String workflowName, String previousWorkflowName)
      throws PSWorkflowEditorServiceException {
    // Make sure both workflowName and previousWorkflowName are not blank
    if (StringUtils.isBlank(workflowName)) {
      throw new PSWorkflowEditorServiceException(WORKFLOW_NAME_IS_EMPTY);
    }

    // System workflow name
    List<String> systemWorkflows = Arrays.asList("LocalContent", "Local Content");
    String returnedName = findName(systemWorkflows, workflowName);
    if (!returnedName.isEmpty()) {
      // If is creating a new workfow the previous name came empty here
      if (previousWorkflowName.isEmpty()) {
        throw new PSWorkflowEditorServiceException(
            MessageFormat.format(
                PSSteppedWorkflowService.WORKFLOW_NAME_CREATE_IS_A_SYSTEM_WORKFLOW, workflowName));
      } else {
        throw new PSWorkflowEditorServiceException(
            MessageFormat.format(
                PSSteppedWorkflowService.WORKFLOW_NAME_UPDATE_IS_A_SYSTEM_WORKFLOW,
                previousWorkflowName,
                workflowName));
      }
    }

    // Unique workflow name
    List<String> workflows = getWorkflowArrayList();
    // If is an update and the name did not change, remove the name from the list
    if (previousWorkflowName.equalsIgnoreCase(workflowName)) {
      workflows.remove(previousWorkflowName);
    }
    String uniqueName = findName(workflows, workflowName);
    if (!uniqueName.isEmpty()) {
      // If is creating a new workflow the previous name came empty here
      if (previousWorkflowName.isEmpty()) {
        throw new PSWorkflowEditorServiceException(
            MessageFormat.format(
                PSSteppedWorkflowService.WORKFLOW_NAME_CREATE_IS_NOT_UNIQUE,
                workflowName,
                uniqueName));
      } else {
        throw new PSWorkflowEditorServiceException(
            MessageFormat.format(
                PSSteppedWorkflowService.WORKFLOW_NAME_UPDATE_IS_NOT_UNIQUE,
                previousWorkflowName,
                workflowName,
                uniqueName));
      }
    }

    // Too long state name
    if (workflowName.length() > NAME_MAX_LENGHT) {
      throw new PSWorkflowEditorServiceException(WORKFLOW_NAME_IS_TOO_LONG);
    }

    // Validate characters
    Pattern pattern = Pattern.compile("[\\s\\w-]+");
    Matcher matcher = pattern.matcher(workflowName);
    if (!matcher.matches()) {
      throw new PSWorkflowEditorServiceException(PSSteppedWorkflowService.WORKFLOW_NAME_IS_INVALID);
    }
  }

  /**
   * Validate the state name. Cannot be empty, a reserved state {Pending, Live, EditLive, Approved},
   * must be unique and only contain valid characters a-z, -, _ and <space>, strip leading and
   * trailing spaces.
   *
   * @param workflowName the name of the workflow, may not <code>null</code>
   * @param stateName the name for the new state, may not <code>null</code>
   * @param previousStateName if is an update the name that has before, can be empty but not <code>
   *     null</code>
   */
  private void validateStateName(String workflowName, String stateName, String previousStateName)
      throws PSWorkflowEditorServiceException {
    // Empty state name
    if (stateName.isEmpty()) {
      throw new PSWorkflowEditorServiceException(STATE_NAME_IS_EMPTY);
    }

    // System state name
    List<String> systemStates = Arrays.asList("Pending", "Live", "EditLive", "Approved");
    String returnedName = findName(systemStates, stateName);
    if (!returnedName.isEmpty()) {
      // If is creating a new state the previous name came empty here
      if (previousStateName.isEmpty()) {
        throw new PSWorkflowEditorServiceException(
            MessageFormat.format(
                PSSteppedWorkflowService.STATE_NAME_CREATE_IS_A_SYSTEM_STATE, stateName));
      } else {
        throw new PSWorkflowEditorServiceException(
            MessageFormat.format(
                PSSteppedWorkflowService.STATE_NAME_UPDATE_IS_A_SYSTEM_STATE,
                previousStateName,
                stateName));
      }
    }

    // Unique state name
    List<String> workflowStates = getStateList(workflowName);
    // If is an update and the name did not change, remove the name from the list
    if (previousStateName.equalsIgnoreCase(stateName)) {
      workflowStates.remove(previousStateName);
    }
    String uniqueName = findName(workflowStates, stateName);
    if (!uniqueName.isEmpty()) {
      // If is creating a new state the previous name came empty here
      if (previousStateName.isEmpty()) {
        throw new PSWorkflowEditorServiceException(
            MessageFormat.format(
                PSSteppedWorkflowService.STATE_NAME_CREATE_IS_NOT_UNIQUE, stateName, uniqueName));
      } else {
        throw new PSWorkflowEditorServiceException(
            MessageFormat.format(
                PSSteppedWorkflowService.STATE_NAME_UPDATE_IS_NOT_UNIQUE,
                previousStateName,
                stateName,
                uniqueName));
      }
    }

    // Too long state name
    if (stateName.length() > NAME_MAX_LENGHT) {
      throw new PSWorkflowEditorServiceException(STATE_NAME_IS_TOO_LONG);
    }

    // Validate characters
    Pattern pattern = Pattern.compile("[\\s\\w-]+");
    Matcher matcher = pattern.matcher(stateName);
    if (!matcher.matches()) {
      throw new PSWorkflowEditorServiceException(PSSteppedWorkflowService.STATE_NAME_IS_INVALID);
    }
  }

  /**
   * Helper method to update Pending and Live states, when the 'Approved' state is updated. All
   * roles that have at least one permission (Either Approve or Archive) are added to Edit
   * transition of Pending and Live states. Only sets notification for Pending state, not Live.
   *
   * @param workflow The workflow object, assumed not <code>null</code>.
   * @param stepRoleNames The list of role names to in order to update the roles for each state,
   *     assumed not <code>null</code>
   * @param stepRoleNamesWithEnableNotification The list of roles names with the notification
   *     enabled, assumed not <code>null</code>
   */
  private void updateApprovedState(
      PSWorkflow workflow,
      List<String> stepRoleNames,
      List<String> stepRoleNamesWithEnableNotification) {
    // Assign the same roles for Edit transition of Pending and Live states
    List<PSTransition> editTransitions = new ArrayList<>();
    PSState pendingState = getWorkflowStateByName(workflow, PENDING_STATE);

    // Assign the roles to the step
    pendingState.setAssignedRoles(new ArrayList<>());
    addWorkflowRolesToState(
        workflow, pendingState, stepRoleNames, stepRoleNamesWithEnableNotification);

    // Update the transition roles
    PSTransition liveTransition = getTransitionByName(pendingState, TRANSITION_NAME_LIVE);
    if (liveTransition == null) {
      throw new PSWorkflowEditorServiceException(
          "Can't find the transition by given name " + TRANSITION_NAME_LIVE);
    }

    editTransitions.add(liveTransition);

    PSTransition transition = getTransitionByName(pendingState, TRANSITION_NAME_EDIT);
    if (transition == null) {
      throw new PSWorkflowEditorServiceException(
          "Can't find the transition by given name " + TRANSITION_NAME_EDIT);
    }

    List<PSTransitionRole> transitionRoles = new ArrayList<>();
    List<PSTransitionRole> tempRoles = createTransitionRoles(workflow, transition, stepRoleNames);
    transitionRoles.addAll(tempRoles);
    transition.setTransitionRoles(transitionRoles);
    if (!editTransitions.contains(transition)) {
      editTransitions.add(transition);
    }

    pendingState.setTransitions(editTransitions);

    // Live state
    List<PSTransition> liveTransitions = new ArrayList<>();
    PSState liveState = getWorkflowStateByName(workflow, LIVE_STATE);

    // Assign the roles to the step, do not set notification for Live
    if (liveState != null) {
      liveState.setAssignedRoles(new ArrayList<>());
    }
    addWorkflowRolesToState(
        workflow, liveState, stepRoleNames, stepRoleNamesWithEnableNotification);

    // Update the transition roles
    PSTransition editTransition = getTransitionByName(liveState, TRANSITION_NAME_EDIT);
    if (editTransition == null) {
      throw new PSWorkflowEditorServiceException(
          "Can't find the transition by given name " + TRANSITION_NAME_EDIT);
    }

    transitionRoles = new ArrayList<>();
    tempRoles = createTransitionRoles(workflow, editTransition, stepRoleNames);
    transitionRoles.addAll(tempRoles);
    editTransition.setTransitionRoles(transitionRoles);
    if (!liveTransitions.contains(editTransition)) {
      liveTransitions.add(editTransition);
    }

    liveState.setTransitions(liveTransitions);
  }

  /**
   * Helper method to update Remove transition for Quick Edit state given the permissions set for Publish transition.
   * @param workflow The workflow object, assumed not <code>null</code>.
   * @param currentState The current state being edited, assumed not <code>null</code>.
   * @param stepRoleNames The list of role names to in order to update the roles for each state, assumed not <code>null</code>
   * @param stepRoleNamesWithEnableNotification The list of roles names with the notification enabled, assumed not <code>null</code>
   *
   * @return <code>PSTransition<code> object for the updated Remove Transition, never <code>null</code>
   * @throws PSWorkflowEditorServiceException if the Remove transition is not found in the current state.
   */
  private PSTransition updateRemoveTransition(
      PSWorkflow workflow,
      PSState currentState,
      List<String> stepRoleNames,
      List<String> stepRoleNamesWithEnableNotification) {
    PSTransition removeTransition = getTransitionByName(currentState, TRANSITION_NAME_REMOVE);
    if (removeTransition == null) {
      throw new PSWorkflowEditorServiceException(
          "Can't find the transition by given name " + TRANSITION_NAME_REMOVE);
    }

    List<PSTransitionRole> transitionRoles = new ArrayList<>();
    List<PSTransitionRole> tempRoles =
        createTransitionRoles(workflow, removeTransition, stepRoleNames);
    transitionRoles.addAll(tempRoles);
    removeTransition.setTransitionRoles(transitionRoles);

    return removeTransition;
  }

  /**
   * Check if a list passed as parameter contains a string ignoring case.
   *
   * @param aList the list to iterate
   * @param aString the string to find
   * @return <code>true<code> if the string exists in the list
   */
  private String findName(List<String> aList, String aString) {
    for (String listElement : aList) {
      if (listElement.equalsIgnoreCase(aString)) {
        return listElement;
      }
    }
    return "";
  }

  /**
   * Get the role Id based on the role name
   *
   * @param roles the list of roles of the workflow
   * @param roleName the name of the role to find
   *
   * @return <code>long<code> the state id to be assigned
   */
  private int getRoleIdByName(List<PSWorkflowRole> roles, String roleName) {
    int roleId = 0;
    for (PSWorkflowRole workflowRole : roles) {
      if (workflowRole.getName().equalsIgnoreCase(roleName)) {
        roleId = workflowRole.getGUID().getUUID();
        break;
      }
    }
    return roleId;
  }

  /**
   * Load the workflow definition from a xml file that contains the serialized workflow object.
   *
   * @return the workflow definition, or <code>empty</code> if the file is not found.
   * @throws IOException if the workflow definition file is not found.
   */
  private String loadBaseWorkflow() throws IOException {
    String validStringXml = "";

    InputStream in = null;
    BufferedReader br = null;

    in =
        this.getClass()
            .getClassLoader()
            .getResourceAsStream("com/percussion/services/workflow/data/DefaultWorkflow.xml");

    if (in == null) {
      return "";
    }

    br = new BufferedReader(new InputStreamReader(in));

    StringBuilder sb = new StringBuilder();
    String line = null;
    while ((line = br.readLine()) != null) {
      sb.append(line).append("\n");
    }
    br.close();

    validStringXml = sb.toString();
    validStringXml = validStringXml.trim().replaceFirst("^([\\W]+)<", "<");

    return validStringXml;
  }

  /**
   * Helper method to order the list of permission names of each step, so the client will display
   * the permissions in the right order for each step.
   *
   * @param workflow The <code>PSUiWorkflow</code> object to order
   * @return a <code>PSUiWorkflow</code> object
   */
  private PSUiWorkflow orderStepPermissions(PSUiWorkflow workflow) {
    for (PSUiWorkflowStep step : workflow.getWorkflowSteps()) {
      // Order the permissions for the step
      List<String> orderedPermissionNames = new ArrayList<>();

      for (String permissionName : orderedTransitions) {
        if (step.getPermissionNames().contains(permissionName)) {
          orderedPermissionNames.add(permissionName);
        }
      }
      step.setPermissionNames(orderedPermissionNames);
    }
    return workflow;
  }

  @Autowired
  public void setNotificationService(IPSNotificationService notificationService) {
    notificationService.addListener(EventType.SAVE_ASSETS_PROCESS_COMPLETE, this);
  }

  @Override
  public void notifyEvent(PSNotificationEvent notification) {
    if (!EventType.SAVE_ASSETS_PROCESS_COMPLETE.equals(notification.getType())) {
      return;
    }

    // start background process to cache all workflows
    PSWorkflowCacheBuilder cacheBuilder =
        new PSWorkflowCacheBuilder(workflowService, maintenanceManager);
    cacheBuilder.buildWorkflowCache();
  }

  /**
   * Saves the staging roles to metadata.
   *
   * @param workflowId
   * @param stagingRoles
   */
  private void saveStagingRoles(long workflowId, String stagingRoles)
      throws IPSGenericDao.LoadException, IPSGenericDao.SaveException {
    PSMetadata md =
        new PSMetadata(
            METADATA_STAGING_ROLES_KEY_PREFIX + workflowId,
            StringUtils.defaultString(stagingRoles));
    metadataService.save(md);
  }

  /**
   * Deletes the staging roles from metadata for the supplied workflow id
   *
   * @param workflowId
   */
  private void deleteStagingRoles(long workflowId)
      throws IPSGenericDao.LoadException, IPSGenericDao.DeleteException {
    metadataService.delete(METADATA_STAGING_ROLES_KEY_PREFIX + workflowId);
  }

  /**
   * Get the staging roles from metadata for the supplied workflow id
   *
   * @param workflowId assumed to be a valid workflow id
   * @return staging role names corresponding to the supplied workflow, may be empty never <code>
   *     null</code>.
   */
  private String getStagingRoles(long workflowId) throws IPSGenericDao.LoadException {
    String stagingRoleNames = "";
    PSMetadata md = metadataService.find(METADATA_STAGING_ROLES_KEY_PREFIX + workflowId);
    if (md != null) {
      stagingRoleNames = md.getData();
    }
    return stagingRoleNames;
  }

  /** Comparator class that implements the states sorting according the sort order of each state. */
  class WorkFlowStatesComparator implements Comparator<PSState> {
    public int compare(PSState o1, PSState o2) {
      return o1.getSortOrder().compareTo(o2.getSortOrder());
    }
  }

  /** Comparator class that implements the roles sorting according their name. */
  class WorkFlowRolesComparator implements Comparator<PSUiWorkflowStepRole> {
    public int compare(PSUiWorkflowStepRole o1, PSUiWorkflowStepRole o2) {
      return o1.getRoleName().compareToIgnoreCase(o2.getRoleName());
    }
  }

  /** Comparator class that implements the workflow sorting according their name. */
  class WorkFlowNameComparator implements Comparator<PSObjectSummary> {
    public int compare(PSObjectSummary o1, PSObjectSummary o2) {
      return o1.getLabel().compareToIgnoreCase(o2.getLabel());
    }
  }

  /** Comparator class that implements the workflow sorting according their name. */
  class WorkFlowMetadataNameComparator implements Comparator<PSWorkflow> {
    public int compare(PSWorkflow o1, PSWorkflow o2) {
      return o1.getLabel().compareToIgnoreCase(o2.getLabel());
    }
  }

  IPSWorkflowService workflowService;
  private IPSUserService userService;
  private PSNamedLockManager lockMgr;
  private IPSFolderService folderService;
  IPSCmsObjectMgr cmsObjectMgr = PSCmsObjectMgrLocator.getObjectManager();
  private IPSMaintenanceManager maintenanceManager;
  private IPSMetadataService metadataService;

  // Logger for this service.
  public static final Logger log = LogManager.getLogger(PSSteppedWorkflowService.class);

  // Maximum name lenght when creating/updating a step/workflow
  private static final Integer NAME_MAX_LENGHT = 50;

  // Workflow error messages
  private static final String WORKFLOW_NAME_IS_EMPTY = "Workflow name cannot be blank.";
  private static final String WORKFLOW_NAME_IS_INVALID =
      "Invalid character in workflow name. Characters allowed are: a-z, 0-9, -, _ and [space].";
  private static final String WORKFLOW_NAME_IS_TOO_LONG =
      "Workflow name cannot have more than " + NAME_MAX_LENGHT + " characters.";

  // Workflow creating error messages
  private static final String WORKFLOW_NAME_CREATE_IS_A_SYSTEM_WORKFLOW =
      "Cannot create workflow ''{0}'' because it is a restricted workflow name.";
  private static String WORKFLOW_NAME_CREATE_IS_NOT_UNIQUE =
      "Cannot create workflow ''{0}'' because a workflow named ''{1}'' already exists.";

  // Workflow updating error messages
  private static final String WORKFLOW_NAME_UPDATE_IS_A_SYSTEM_WORKFLOW =
      "Cannot rename workflow ''{0}'' to ''{1}'' because it is a restricted workflow name.";
  private static String WORKFLOW_NAME_UPDATE_IS_NOT_UNIQUE =
      "Cannot rename workflow ''{0}'' to ''{1}'' because a workflow named ''{2}'' already exists.";

  // Workflow deleting error messages
  private static final String WORKFLOW_IS_A_SYSTEM_WORKFLOW =
      "The workflow ''{0}'' cannot be deleted because is a system workflow.";
  private static String WORKFLOW_HAVE_ITEMS =
      "Cannot delete: ''{0}'' because this workflow has items assigned to it.";

  // Step error messages
  private static final String STATE_NAME_IS_EMPTY = "Step name cannot be blank.";
  private static final String STATE_NAME_IS_INVALID =
      "Invalid character in step name. Characters allowed are: a-z, 0-9, -, _ and [space].";
  private static final String STATE_NAME_IS_TOO_LONG =
      "Step name cannot have more than " + NAME_MAX_LENGHT + " characters.";

  // Step creating error messages
  private static final String STATE_NAME_CREATE_IS_A_SYSTEM_STATE =
      "Cannot create step ''{0}'' because it is a special system step.";
  private static String STATE_NAME_CREATE_IS_NOT_UNIQUE =
      "Cannot create step ''{0}'' because a step named ''{1}'' already exists.";

  // Step updating error messages
  private static final String STATE_NAME_UPDATE_IS_A_SYSTEM_STATE =
      "Cannot rename step ''{0}'' to ''{1}'' because it is a special system step.";
  private static String STATE_NAME_UPDATE_IS_NOT_UNIQUE =
      "Cannot rename step ''{0}'' to ''{1}'' because a step named ''{2}'' already exists.";

  // Step deleting error messages
  private static final String STATE_IS_A_SYSTEM_STATE =
      "The step cannot be deleted because is a system state.";
  private static String STATE_HAVE_ITEMS =
      "Cannot delete step ''{0}'' because there are items associated to this step.";

  // Step not found
  private static String STATE_NOT_FOUND =
      "The step ''{0}'' has been removed and no longer exists in the workflow. Please refresh and"
          + " try again.";
}
