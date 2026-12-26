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
package com.percussion.itemmanagement.web.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.foldermanagement.service.IPSFolderService;
import com.percussion.itemmanagement.data.PSApprovableItem;
import com.percussion.itemmanagement.data.PSApprovableItems;
import com.percussion.itemmanagement.data.PSBulkApprovalJobStatus;
import com.percussion.itemmanagement.data.PSItemStateTransition;
import com.percussion.itemmanagement.data.PSItemTransitionResults;
import com.percussion.itemmanagement.data.PSItemUserInfo;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.itemmanagement.service.impl.PSItemWorkflowService;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.services.system.IPSSystemService;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.data.PSAssignmentTypeEnum;
import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSTransition;
import com.percussion.services.workflow.data.PSTransitionRole;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.share.async.IPSAsyncJobService;
import com.percussion.share.async.PSAsyncJobStatus;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.PSNoContent;
import com.percussion.share.service.IPSDataItemSummaryService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.sitemanage.dao.IPSiteDao;
import com.percussion.webservices.PSWebserviceUtils;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.security.IPSSecurityWs;
import com.percussion.webservices.system.IPSSystemWs;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.mockito.MockitoAnnotations;

/**
 * Behavioral tests for the item workflow REST contract exposed by {@link PSItemWorkflowService}:
 * transition listing/allowed-trigger gating, force check-out ordering, and bulk approval job
 * start/status endpoints.
 *
 * <p>Replaces the disabled placeholder left when the original live-server REST tests were stubbed.
 */
class PSItemWorkflowRestServiceTest {

  @Mock private IPSContentWs contentWs;
  @Mock private IPSIdMapper idMapper;
  @Mock private IPSSecurityWs securityWs;
  @Mock private IPSWidgetAssetRelationshipService widgetAssetRelationshipService;
  @Mock private IPSPageDao pageDao;
  @Mock private IPSSystemService systemService;
  @Mock private IPSWorkflowHelper workflowHelper;
  @Mock private IPSAssetDao assetDao;
  @Mock private IPSDataItemSummaryService dataItemSummaryService;
  @Mock private IPSFolderHelper folderHelper;
  @Mock private IPSWorkflowService workflowService;
  @Mock private IPSiteDao siteDao;
  @Mock private IPSSiteManager siteMgr;
  @Mock private IPSSystemWs systemWs;
  @Mock private IPSAsyncJobService asyncJobService;
  @Mock private IPSRecycleService recycleService;

  private PSItemWorkflowService service;

  @BeforeEach
  void setUp() {
    MockitoAnnotations.openMocks(this);
    service =
        new PSItemWorkflowService(
            contentWs,
            idMapper,
            securityWs,
            widgetAssetRelationshipService,
            pageDao,
            systemService,
            workflowHelper,
            assetDao,
            dataItemSummaryService,
            folderHelper,
            workflowService,
            siteDao,
            siteMgr,
            systemWs,
            asyncJobService,
            recycleService);
  }

  @Test
  void getTransitionsOrdersDefaultFirstAndClassifiesRequirements() throws Exception {
    PSComponentSummary summary = mock(PSComponentSummary.class);
    when(summary.getWorkflowAppId()).thenReturn(7);
    when(summary.getContentStateId()).thenReturn(3);
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary);

    PSTransition defaultTransition = transition("Approve", 2L, true, true, null);
    PSTransition review = transition("Review", 2L, false, false, 11L);
    PSTransition denied = transition("Denied", 2L, false, false, 99L);
    PSTransition commentRequired = transition("Submit", 2L, false, true, null);
    commentRequired.setRequiresComment(PSTransition.PSWorkflowCommentEnum.REQUIRED);
    PSTransition adhoc = transition("Delegate", 4L, false, true, null);

    PSState currentState = mock(PSState.class);
    when(currentState.getName()).thenReturn("Draft");
    when(currentState.getTransitions())
        .thenReturn(List.of(defaultTransition, review, denied, commentRequired, adhoc));
    when(workflowHelper.getState("42")).thenReturn(currentState);

    PSState plainDestination = mock(PSState.class);
    when(plainDestination.getStateId()).thenReturn(2L);
    when(plainDestination.getAssignedRoles()).thenReturn(List.of());
    when(plainDestination.isAdhocEnabled()).thenReturn(false);
    PSState adhocDestination = mock(PSState.class);
    when(adhocDestination.getStateId()).thenReturn(4L);
    when(adhocDestination.getAssignedRoles()).thenReturn(List.of());
    when(adhocDestination.isAdhocEnabled()).thenReturn(true);

    PSWorkflow workflow = mock(PSWorkflow.class);
    when(workflow.getRoleIds(anyList())).thenReturn(Set.of(11));
    when(workflow.getStates()).thenReturn(List.of(plainDestination, adhocDestination));

    try (MockedStatic<PSWebserviceUtils> mocked = Mockito.mockStatic(PSWebserviceUtils.class)) {
      mocked.when(PSWebserviceUtils::getUserRoles).thenReturn(List.of("Editor"));
      mocked.when(() -> PSWebserviceUtils.getWorkflow(7)).thenReturn(workflow);

      PSItemStateTransition result = service.getTransitions("42");

      assertEquals("42", result.getItemId());
      assertEquals("3", result.getStateId());
      assertEquals("Draft", result.getStateName());
      assertEquals("7", result.getWorkflowId());
      assertEquals(
          List.of("Approve", "Review", "Submit", "Delegate"),
          result.getTransitionTriggers());
      assertEquals(List.of("Submit"), result.getCommentRequiredTriggers());
      assertEquals(List.of("Delegate"), result.getAssigneeRequiredTriggers());
    }
  }

  @Test
  void transitionRejectsTriggerOutsideAllowListAsForbidden() {
    PSItemWorkflowService spyService = spy(service);
    doReturn(allowedTransitions()).when(spyService).getTransitions("42");

    WebApplicationException error =
        assertThrows(WebApplicationException.class, () -> spyService.transition("42", "Remove"));

    assertEquals(Response.Status.FORBIDDEN.getStatusCode(), error.getResponse().getStatus());
    assertTrue(String.valueOf(error.getMessage()).contains("Remove"));
  }

  @Test
  void transitionRequiresCommentWhenTriggerMarksItRequired() {
    PSItemWorkflowService spyService = spy(service);
    doReturn(allowedTransitions()).when(spyService).getTransitions("42");

    WebApplicationException error =
        assertThrows(WebApplicationException.class, () -> spyService.transition("42", "Approve"));

    assertEquals(Response.Status.CONFLICT.getStatusCode(), error.getResponse().getStatus());
    assertTrue(String.valueOf(error.getMessage()).contains("comment is required"));
  }

  @Test
  void transitionChecksInAndTransitionsAllowedItem() throws Exception {
    PSItemWorkflowService spyService = spy(service);
    doReturn(allowedTransitions()).when(spyService).getTransitions("42");
    when(idMapper.getGuid("42")).thenReturn(new PSLegacyGuid(42, 1));
    when(dataItemSummaryService.find("42")).thenReturn(null);

    try (MockedStatic<PSWebserviceUtils> mocked = Mockito.mockStatic(PSWebserviceUtils.class)) {
      PSItemTransitionResults results = spyService.transition("42", "Submit");

      assertEquals("42", results.getItemId());
      mocked.verify(() -> PSWebserviceUtils.transitionItem(42, "Submit", null, null));
    }
  }

  @Test
  void forceCheckOutChecksInIgnoringRevisionThenChecksOut() throws Exception {
    PSItemWorkflowService spyService = spy(service);
    PSItemUserInfo expected =
        new PSItemUserInfo("Home", "admin1", "admin1", PSAssignmentTypeEnum.ADMIN.getLabel());
    doReturn(new PSNoContent("checkIn")).when(spyService).checkIn("42", true);
    doReturn(expected).when(spyService).checkOut("42");

    PSItemUserInfo result = spyService.forceCheckOut("42");

    assertSame(expected, result);
    verify(spyService).checkIn("42", true);
    verify(spyService).checkOut("42");
  }

  @Test
  void forceCheckOutRejectsBlankId() {
    assertThrows(WebApplicationException.class, () -> service.forceCheckOut("   "));
  }

  @Test
  void bulkApproveStartsAsyncJobAndReturnsJobId() throws Exception {
    PSApprovableItems items = new PSApprovableItems();
    when(asyncJobService.startJob("bulkApprovalJob", items)).thenReturn(123L);

    assertEquals("123", service.bulkApprove(items));
    verify(asyncJobService).startJob("bulkApprovalJob", items);
  }

  @Test
  void bulkApproveMapsWorkflowNotFoundToWebApplicationException() throws Exception {
    PSApprovableItems items = new PSApprovableItems();
    when(asyncJobService.startJob(eq("bulkApprovalJob"), any()))
        .thenThrow(new IPSFolderService.PSWorkflowNotFoundException("workflow text"));

    WebApplicationException error =
        assertThrows(WebApplicationException.class, () -> service.bulkApprove(items));

    verify(asyncJobService).startJob(eq("bulkApprovalJob"), any());
    assertNotNull(error);
  }

  @Test
  void bulkApprovalStatusRejectsNonNumericJobId() {
    assertThrows(IllegalArgumentException.class, () -> service.getApprovalStatusFull("abc"));
    assertThrows(IllegalArgumentException.class, () -> service.getApprovalStatusProcessed("abc"));
  }

  @Test
  void bulkApprovalStatusReportsMissingJob() {
    PSBulkApprovalJobStatus status = service.getApprovalStatusFull("12");

    assertEquals(12L, status.getJobId());
    assertEquals("JOBNOTFOUND", status.getStatus());
    assertNull(status.getItems());
  }

  @Test
  void bulkApprovalStatusCopiesCompletedAndFailedResults() throws Exception {
    PSApprovableItem approvable = mock(PSApprovableItem.class);
    PSApprovableItem processed = mock(PSApprovableItem.class);
    PSApprovableItems jobResult = new PSApprovableItems();
    jobResult.setApprovableItems(List.of(approvable));
    jobResult.setProcessedItems(List.of(processed));
    jobResult.setErrors(Map.of("item-1", "failed"));

    when(asyncJobService.getJobStatus(5L)).thenReturn(new PSAsyncJobStatus(5L, 100, "done"));
    when(asyncJobService.getJobResult(5L)).thenReturn(jobResult);

    PSBulkApprovalJobStatus full = service.getApprovalStatusFull("5");
    assertEquals("COMPLETED", full.getStatus());
    assertEquals(5L, full.getJobId());
    assertEquals(List.of(approvable), full.getItems().getApprovableItems());
    assertEquals(Map.of("item-1", "failed"), full.getItems().getErrors());

    PSBulkApprovalJobStatus processedStatus = service.getApprovalStatusProcessed("5");
    assertEquals("COMPLETED", processedStatus.getStatus());
    assertEquals(List.of(processed), processedStatus.getItems().getProcessedItems());
    assertNull(processedStatus.getItems().getApprovableItems());

    when(asyncJobService.getJobStatus(6L)).thenReturn(new PSAsyncJobStatus(6L, -1, "aborted"));
    when(asyncJobService.getJobResult(6L)).thenReturn(jobResult);
    assertEquals("FAILED", service.getApprovalStatusFull("6").getStatus());

    when(asyncJobService.getJobStatus(7L)).thenReturn(new PSAsyncJobStatus(7L, 40, "running"));
    when(asyncJobService.getJobResult(7L)).thenReturn(jobResult);
    assertEquals("PROCESSING", service.getApprovalStatusFull("7").getStatus());
  }

  private static PSItemStateTransition allowedTransitions() {
    PSItemStateTransition transitions = new PSItemStateTransition();
    transitions.setTransitionTriggers(List.of("Approve", "Submit"));
    transitions.setCommentRequiredTriggers(List.of("Approve"));
    return transitions;
  }

  private static PSTransition transition(
      String trigger, long toState, boolean isDefault, boolean allowAllRoles, Long roleId) {
    PSTransition transition = new PSTransition();
    transition.setTrigger(trigger);
    transition.setToState(toState);
    transition.setDefaultTransition(isDefault);
    transition.setAllowAllRoles(allowAllRoles);
    if (roleId != null) {
      PSTransitionRole role = new PSTransitionRole();
      role.setRoleId(roleId);
      transition.setTransitionRoles(List.of(role));
    }
    return transition;
  }
}
