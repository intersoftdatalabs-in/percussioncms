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
package com.percussion.itemmanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.itemmanagement.data.PSItemStateTransition;
import com.percussion.itemmanagement.data.PSItemWorkflowChoice;
import com.percussion.itemmanagement.data.PSItemWorkflowChoices;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.services.legacy.IPSCmsObjectMgr;
import com.percussion.services.legacy.PSCmsObjectMgrLocator;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.services.system.IPSSystemService;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.share.async.IPSAsyncJobService;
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
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Behavioral tests for {@code changeWorkflow} orchestration (#7818).
 *
 * <p>Locks the validation, checkout, reassignment, and relock contract after the
 * complexity refactor extracted helpers from the endpoint method: catalog rejections keep their
 * HTTP statuses, another user's checkout is 409 without touching the object manager, and the
 * success path applies the reassignment with the target workflow's state names before restoring
 * the checkout.</p>
 */
@ExtendWith(MockitoExtension.class)
class PSItemWorkflowServiceChangeWorkflowTest {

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
  @Mock private IPSCmsObjectMgr objMgr;

  private PSItemWorkflowService service;

  @BeforeEach
  void setUp() {
    service =
        spy(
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
                recycleService));
  }

  private static PSItemWorkflowChoices catalog(String current, String... ids) {
    PSItemWorkflowChoices choices = new PSItemWorkflowChoices();
    choices.setCurrentWorkflowId(current);
    choices.setChoices(
        ids.length == 0
            ? List.of()
            : java.util.Arrays.stream(ids)
                .map(
                    id -> {
                      PSItemWorkflowChoice choice = new PSItemWorkflowChoice();
                      choice.setId(id);
                      return choice;
                    })
                .toList());
    return choices;
  }

  private static PSComponentSummary summaryCheckedOutTo(String holder) {
    PSComponentSummary sum = new PSComponentSummary();
    sum.setCheckoutUserName(holder);
    return sum;
  }

  private static PSWorkflow workflowWithStates(String... names) {
    PSWorkflow workflow = new PSWorkflow();
    workflow.setStates(
        java.util.Arrays.stream(names)
            .map(
                name -> {
                  PSState state = new PSState();
                  state.setName(name);
                  return state;
                })
            .toList());
    return workflow;
  }

  private static int statusOf(WebApplicationException e) {
    return e.getResponse().getStatus();
  }

  @Test
  void unchangedWorkflowIsForbiddenWithoutReassignment() throws Exception {
    doReturn(catalog("5", "5", "7")).when(service).allowedWorkflows("42");

    WebApplicationException e =
        assertThrows(WebApplicationException.class, () -> service.changeWorkflow("42", "5"));

    assertEquals(403, statusOf(e));
    verify(workflowService, never()).loadWorkflow(any());
  }

  @Test
  void unassociatedWorkflowIsForbiddenWithoutReassignment() throws Exception {
    doReturn(catalog("5", "5", "7")).when(service).allowedWorkflows("42");

    WebApplicationException e =
        assertThrows(WebApplicationException.class, () -> service.changeWorkflow("42", "9"));

    assertEquals(403, statusOf(e));
    verify(workflowService, never()).loadWorkflow(any());
  }

  @Test
  void malformedWorkflowIdIsBadRequest() throws Exception {
    doReturn(catalog("5", "5", "7")).when(service).allowedWorkflows("42");

    WebApplicationException e =
        assertThrows(WebApplicationException.class, () -> service.changeWorkflow("42", "nope"));

    assertEquals(400, statusOf(e));
    verify(workflowService, never()).loadWorkflow(any());
  }

  @Test
  void checkoutByAnotherUserIsConflictWithoutReassignment() throws Exception {
    doReturn(catalog("5", "5", "7")).when(service).allowedWorkflows("42");
    when(workflowHelper.getComponentSummary("42")).thenReturn(summaryCheckedOutTo("other"));
    try (MockedStatic<PSWebserviceUtils> mocked = Mockito.mockStatic(PSWebserviceUtils.class)) {
      mocked.when(PSWebserviceUtils::getUserName).thenReturn("me");

      WebApplicationException e =
          assertThrows(WebApplicationException.class, () -> service.changeWorkflow("42", "7"));

      assertEquals(409, statusOf(e));
      assertTrue(String.valueOf(e.getMessage()).contains("checked out"));
    }
    verify(workflowService, never()).loadWorkflow(any());
  }

  @Test
  void statelessTargetWorkflowIsBadRequest() throws Exception {
    doReturn(catalog("5", "5", "7")).when(service).allowedWorkflows("42");
    when(workflowHelper.getComponentSummary("42")).thenReturn(summaryCheckedOutTo(null));
    when(workflowService.loadWorkflow(any())).thenReturn(new PSWorkflow());

    WebApplicationException e =
        assertThrows(WebApplicationException.class, () -> service.changeWorkflow("42", "7"));

    assertEquals(400, statusOf(e));
    assertTrue(String.valueOf(e.getMessage()).contains("no states"));
  }

  @Test
  void successReassignsWithStateNamesAndRestoresCheckout() throws Exception {
    doReturn(catalog("5", "5", "7", "not-an-id", null)).when(service).allowedWorkflows("42");
    when(workflowHelper.getComponentSummary("42")).thenReturn(summaryCheckedOutTo(null));
    when(workflowService.loadWorkflow(any())).thenReturn(workflowWithStates("Draft", "Review"));
    when(idMapper.getGuid("42")).thenReturn(new PSLegacyGuid(42, 1));
    PSItemStateTransition expected = new PSItemStateTransition();
    doReturn(expected).when(service).getTransitions("42");
    doReturn(null).when(service).checkOut("42");
    try (MockedStatic<PSCmsObjectMgrLocator> located =
        Mockito.mockStatic(PSCmsObjectMgrLocator.class)) {
      located.when(PSCmsObjectMgrLocator::getObjectManager).thenReturn(objMgr);

      assertSame(expected, service.changeWorkflow("42", "7"));
    }
    verify(objMgr).changeWorkflowForItem(eq(42), eq(7), eq(List.of("Draft", "Review")));
    verify(service).checkOut("42");
    verify(service).getTransitions("42");
  }

  @Test
  void successChecksInOwnCheckoutBeforeReassignment() throws Exception {
    doReturn(catalog("5", "5", "7")).when(service).allowedWorkflows("42");
    when(workflowHelper.getComponentSummary("42")).thenReturn(summaryCheckedOutTo("me"));
    when(workflowService.loadWorkflow(any())).thenReturn(workflowWithStates("Live"));
    when(idMapper.getGuid("42")).thenReturn(new PSLegacyGuid(42, 1));
    doReturn(new PSItemStateTransition()).when(service).getTransitions("42");
    doReturn(null).when(service).checkOut("42");
    doReturn(new PSNoContent("checkIn")).when(service).checkIn("42", false);
    try (MockedStatic<PSWebserviceUtils> mocked = Mockito.mockStatic(PSWebserviceUtils.class);
        MockedStatic<PSCmsObjectMgrLocator> located =
            Mockito.mockStatic(PSCmsObjectMgrLocator.class)) {
      mocked.when(PSWebserviceUtils::getUserName).thenReturn("me");
      located.when(PSCmsObjectMgrLocator::getObjectManager).thenReturn(objMgr);

      service.changeWorkflow("42", "7");
    }
    verify(service).checkIn("42", false);
    verify(objMgr).changeWorkflowForItem(eq(42), eq(7), anyList());
  }
}
