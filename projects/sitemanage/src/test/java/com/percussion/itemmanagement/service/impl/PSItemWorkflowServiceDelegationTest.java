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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.webservices.PSErrorException;
import com.intsof.percussioncms.auditlog.codes.WebserviceErrorCodes;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.services.workflow.data.PSState;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.itemmanagement.workflow.EditorWorkflowAdhocRules.DelegationRole;
import com.percussion.itemmanagement.workflow.EditorWorkflowAdhocRules.DelegationTargets;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.services.system.IPSSystemService;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.data.PSAdhocTypeEnum;
import com.percussion.services.workflow.data.PSAssignmentTypeEnum;
import com.percussion.services.workflow.data.PSContentAdhocUser;
import com.percussion.share.async.IPSAsyncJobService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.service.IPSDataItemSummaryService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.sitemanage.dao.IPSiteDao;
import com.percussion.webservices.PSWebserviceUtils;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.security.IPSSecurityWs;
import com.percussion.webservices.system.IPSSystemWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.lang.reflect.Field;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionStatus;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;
import org.mockito.Mockito;

/**
 * Behavioral delegation tests for {@code GET/POST .../workflow/assignees/{id}} (#7811).
 *
 * <p>Role-target resolution ({@code resolveDelegationTargets}) is overridden so no static
 * role-manager or community lookups run; the tests prove the endpoint gates, the write set,
 * and the failed-write restore through mocked collaborators.</p>
 */
class PSItemWorkflowServiceDelegationTest {

  private IPSIdMapper idMapper;
  private IPSSystemService systemService;
  private IPSWorkflowHelper workflowHelper;
  private IPSWorkflowService workflowService;

  private PSLegacyGuidHolder guids;
  private PSComponentSummary summary;
  private DelegationTargets targets;
  private PSItemWorkflowService service;

  /** Mutable holder so the guid mock can be shared across stubs. */
  private static class PSLegacyGuidHolder {
    com.percussion.services.guidmgr.data.PSLegacyGuid guid;
  }

  @BeforeEach
  void setUp() throws Exception {
    IPSContentWs contentWs = mock(IPSContentWs.class);
    idMapper = mock(IPSIdMapper.class);
    IPSSecurityWs securityWs = mock(IPSSecurityWs.class);
    IPSWidgetAssetRelationshipService widgetAssetRelationshipService =
        mock(IPSWidgetAssetRelationshipService.class);
    IPSPageDao pageDao = mock(IPSPageDao.class);
    systemService = mock(IPSSystemService.class);
    workflowHelper = mock(IPSWorkflowHelper.class);
    IPSAssetDao assetDao = mock(IPSAssetDao.class);
    IPSDataItemSummaryService dataItemSummaryService = mock(IPSDataItemSummaryService.class);
    IPSFolderHelper folderHelper = mock(IPSFolderHelper.class);
    workflowService = mock(IPSWorkflowService.class);
    IPSiteDao siteDao = mock(IPSiteDao.class);
    IPSSiteManager siteMgr = mock(IPSSiteManager.class);
    IPSSystemWs systemWs = mock(IPSSystemWs.class);
    IPSAsyncJobService asyncJobService = mock(IPSAsyncJobService.class);
    IPSRecycleService recycleService = mock(IPSRecycleService.class);

    guids = new PSLegacyGuidHolder();
    guids.guid = mock(com.percussion.services.guidmgr.data.PSLegacyGuid.class);
    when(guids.guid.getContentId()).thenReturn(42);
    summary = mock(PSComponentSummary.class);
    when(summary.getCheckoutUserName()).thenReturn("");

    targets = new DelegationTargets(List.of(), List.of(), 5);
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
            recycleService) {
          @Override
          protected DelegationTargets resolveDelegationTargets(String id) {
            return targets;
          }

          @Override
          protected Set<String> lowerUserRoleNames(String user) {
            return user != null
                    && (user.equalsIgnoreCase("alice") || user.equalsIgnoreCase("bob"))
                ? Set.of("reviewers")
                : Set.of();
          }
        };
  }

  private void givenItemExists() throws Exception {
    when(idMapper.getGuid("42")).thenReturn(guids.guid);
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary);
    PSState state5 = new PSState();
    state5.setStateId(5);
    when(workflowHelper.getState("42")).thenReturn(state5);
  }

  private void givenAssignment(PSAssignmentTypeEnum type) throws Exception {
    when(systemService.getContentAssignmentTypes(anyList()))
        .thenReturn(type == null ? List.of() : List.of(type));
  }

  private void givenStoredAdhoc(List<PSContentAdhocUser> stored) {
    when(workflowService.findAdhocInfoByItem(any())).thenReturn(stored);
  }

  private void givenStoredAdhoc(
      List<PSContentAdhocUser> first, List<PSContentAdhocUser> second) {
    when(workflowService.findAdhocInfoByItem(any())).thenReturn(first, second);
  }

  private static PSContentAdhocUser row(int contentId, int roleId, String user) {
    return new PSContentAdhocUser(
        contentId, roleId, user, PSAdhocTypeEnum.ENABLED.getValue());
  }

  private static int statusOf(WebApplicationException e) {
    return e.getResponse().getStatus();
  }

  private void givenNormalTarget() {
    DelegationRole reviewers =
        new DelegationRole(7, "Reviewers", PSAdhocTypeEnum.ENABLED.getValue());
    targets = new DelegationTargets(List.of(reviewers), List.of(), 5);
  }

  @Test
  void getAssigneesReturnsStoredNamesDistinct() throws Exception {
    givenItemExists();
    givenAssignment(PSAssignmentTypeEnum.READER);
    givenStoredAdhoc(List.of(row(42, 7, "alice"), row(42, 7, " bob "), row(42, 8, "alice")));
    assertEquals(List.of("alice", "bob"), service.getAssignees("42").getAssignees());
  }

  @Test
  void getAssigneesBlankIdIsBadRequest() throws Exception {
    WebApplicationException e =
        assertThrows(WebApplicationException.class, () -> service.getAssignees("  "));
    assertEquals(400, statusOf(e));
  }

  @Test
  void getAssigneesWithoutAssignmentIsForbidden() throws Exception {
    givenItemExists();
    givenAssignment(null);
    WebApplicationException e =
        assertThrows(WebApplicationException.class, () -> service.getAssignees("42"));
    assertEquals(403, statusOf(e));
    verify(workflowService, never()).findAdhocInfoByItem(any());
  }

  @Test
  void getAssigneesWellFormedUnknownIdIsNotFound() throws Exception {
    when(idMapper.getGuid("42")).thenReturn(guids.guid);
    when(workflowHelper.getComponentSummary("42"))
        .thenThrow(
            new PSErrorException(
                WebserviceErrorCodes.OBJECT_NOT_FOUND, "The requested design object", "test"));
    WebApplicationException e =
        assertThrows(WebApplicationException.class, () -> service.getAssignees("42"));
    assertEquals(404, statusOf(e));
    verify(workflowService, never()).findAdhocInfoByItem(any());
  }

  @Test
  void getAssigneesUnknownIdIsNotFound() throws Exception {
    when(idMapper.getGuid("42")).thenReturn(guids.guid);
    when(workflowHelper.getComponentSummary("42")).thenReturn(null);
    WebApplicationException e =
        assertThrows(WebApplicationException.class, () -> service.getAssignees("42"));
    assertEquals(404, statusOf(e));
  }

  @Test
  void delegateReaderIsForbiddenWithoutWrites() throws Exception {
    givenItemExists();
    givenAssignment(PSAssignmentTypeEnum.READER);
    givenNormalTarget();
    WebApplicationException e =
        assertThrows(
            WebApplicationException.class,
            () ->
                service.delegateAssignees(
                    "42", assigneesBody("alice")));
    assertEquals(403, statusOf(e));
    verify(systemService, never()).saveContentAdhocUsers(anyList());
    verify(workflowService, never()).deleteContentAdhocUser(any());
  }

  @Test
  void delegateWithoutTargetsIsConflictWithoutWrites() throws Exception {
    givenItemExists();
    givenAssignment(PSAssignmentTypeEnum.ASSIGNEE);
    WebApplicationException e =
        assertThrows(
            WebApplicationException.class,
            () -> service.delegateAssignees("42", assigneesBody("alice")));
    assertEquals(409, statusOf(e));
    verify(systemService, never()).saveContentAdhocUsers(anyList());
    verify(workflowService, never()).deleteContentAdhocUser(any());
  }

  @Test
  void delegateNulNameIsBadRequestWithoutWrites() throws Exception {
    givenItemExists();
    givenAssignment(PSAssignmentTypeEnum.ASSIGNEE);
    givenNormalTarget();
    WebApplicationException e =
        assertThrows(
            WebApplicationException.class,
            () -> service.delegateAssignees("42", assigneesBody("a\0b")));
    assertEquals(400, statusOf(e));
    verify(systemService, never()).saveContentAdhocUsers(anyList());
    verify(workflowService, never()).deleteContentAdhocUser(any());
  }

  @Test
  void delegateNulOnlyNameIsBadRequestInsteadOfClearing() throws Exception {
    givenItemExists();
    givenAssignment(PSAssignmentTypeEnum.ASSIGNEE);
    givenNormalTarget();
    givenStoredAdhoc(List.of(row(42, 7, "old")));

    WebApplicationException e =
        assertThrows(
            WebApplicationException.class,
            () -> service.delegateAssignees("42", assigneesBody("\0")));
    assertEquals(400, statusOf(e));
    verify(systemService, never()).saveContentAdhocUsers(anyList());
    verify(workflowService, never()).deleteContentAdhocUser(any());
    verify(workflowService, never()).findAdhocInfoByItem(any());
  }

  @Test
  void delegateUnplacedNameIsBadRequestNamingTheUser() throws Exception {
    givenItemExists();
    givenAssignment(PSAssignmentTypeEnum.ASSIGNEE);
    givenNormalTarget();
    WebApplicationException e =
        assertThrows(
            WebApplicationException.class,
            () -> service.delegateAssignees("42", assigneesBody("ghost")));
    assertEquals(400, statusOf(e));
    assertTrue(String.valueOf(e.getMessage()).contains("ghost"));
    verify(systemService, never()).saveContentAdhocUsers(anyList());
    verify(workflowService, never()).deleteContentAdhocUser(any());
  }

  @Test
  void delegateCheckoutConflictIsConflictWithoutWrites() throws Exception {
    givenItemExists();
    givenAssignment(PSAssignmentTypeEnum.ASSIGNEE);
    givenNormalTarget();
    when(summary.getCheckoutUserName()).thenReturn("other");
    try (MockedStatic<PSWebserviceUtils> mocked =
        Mockito.mockStatic(PSWebserviceUtils.class)) {
      mocked.when(PSWebserviceUtils::getUserName).thenReturn("me");
      WebApplicationException e =
          assertThrows(
              WebApplicationException.class,
              () -> service.delegateAssignees("42", assigneesBody("alice")));
      assertEquals(409, statusOf(e));
      assertTrue(String.valueOf(e.getMessage()).contains("checked out"));
    }
    verify(systemService, never()).saveContentAdhocUsers(anyList());
    verify(workflowService, never()).deleteContentAdhocUser(any());
  }

  @Test
  void delegateSuccessWritesOnlyNewRowsAndRemovesStaleOnes() throws Exception {
    givenItemExists();
    givenAssignment(PSAssignmentTypeEnum.ASSIGNEE);
    givenNormalTarget();
    PSContentAdhocUser stale = row(42, 7, "old");
    givenStoredAdhoc(List.of(stale), List.of(row(42, 7, "alice")));

    assertEquals(
        List.of("alice"), service.delegateAssignees("42", assigneesBody("alice")).getAssignees());

    ArgumentCaptor<List<PSContentAdhocUser>> added = ArgumentCaptor.forClass(List.class);
    verify(systemService).saveContentAdhocUsers(added.capture());
    assertEquals(1, added.getValue().size());
    assertEquals(42, added.getValue().get(0).getContentId());
    assertEquals(7, added.getValue().get(0).getRoleId());
    assertEquals("alice", added.getValue().get(0).getUser());
    assertEquals(
        PSAdhocTypeEnum.ENABLED.getValue(), added.getValue().get(0).getAdhocType());
    ArgumentCaptor<PSContentAdhocUser> removed = ArgumentCaptor.forClass(PSContentAdhocUser.class);
    verify(workflowService).deleteContentAdhocUser(removed.capture());
    assertEquals("old", removed.getValue().getUser());
  }

  @Test
  void delegateRetainsExistingAssigneesWithoutRewritingThem() throws Exception {
    givenItemExists();
    givenAssignment(PSAssignmentTypeEnum.ASSIGNEE);
    givenNormalTarget();
    PSContentAdhocUser retained = row(42, 7, "alice");
    PSContentAdhocUser stale = row(42, 7, "old");
    givenStoredAdhoc(
        List.of(retained, stale),
        List.of(row(42, 7, "alice"), row(42, 7, "bob")));

    assertEquals(
        List.of("alice", "bob"),
        service.delegateAssignees("42", assigneesBody("alice", "bob")).getAssignees());

    // Only the genuinely new row is merged; the retained row is never
    // rewritten and the stale row is deleted through its managed entity.
    ArgumentCaptor<List<PSContentAdhocUser>> added = ArgumentCaptor.forClass(List.class);
    verify(systemService).saveContentAdhocUsers(added.capture());
    assertEquals(1, added.getValue().size());
    assertEquals("bob", added.getValue().get(0).getUser());
    ArgumentCaptor<PSContentAdhocUser> removed = ArgumentCaptor.forClass(PSContentAdhocUser.class);
    verify(workflowService).deleteContentAdhocUser(removed.capture());
    assertEquals("old", removed.getValue().getUser());
  }

  @Test
  void delegateUpdatesRetainedRowTypeInPlaceWithoutReinserting() throws Exception {
    givenItemExists();
    givenAssignment(PSAssignmentTypeEnum.ASSIGNEE);
    DelegationRole anyone =
        new DelegationRole(9, "Anyone", PSAdhocTypeEnum.ANONYMOUS.getValue());
    targets = new DelegationTargets(List.of(), List.of(anyone), 5);
    PSContentAdhocUser stored = row(42, 9, "alice");
    givenStoredAdhoc(List.of(stored), List.of(stored));

    assertEquals(List.of("alice"), service.delegateAssignees("42", assigneesBody("alice")).getAssignees());

    // Same user and role, but the stored ENABLED row is updated in place to the ANONYMOUS
    // placement the current design requires: nothing is re-inserted and nothing is deleted.
    assertEquals(PSAdhocTypeEnum.ANONYMOUS.getValue(), stored.getAdhocType());
    ArgumentCaptor<List<PSContentAdhocUser>> added = ArgumentCaptor.forClass(List.class);
    verify(systemService).saveContentAdhocUsers(added.capture());
    assertEquals(List.of(), added.getValue());
    verify(workflowService, never()).deleteContentAdhocUser(any());
  }

  @Test
  void delegateStateChangeMidFlightIsConflictWithoutWrites() throws Exception {
    givenItemExists();
    givenAssignment(PSAssignmentTypeEnum.ASSIGNEE);
    givenNormalTarget();
    givenStoredAdhoc(List.of(row(42, 7, "old")));
    PSState moved = new PSState();
    moved.setStateId(9);
    when(workflowHelper.getState("42")).thenReturn(moved);

    WebApplicationException e =
        assertThrows(
            WebApplicationException.class,
            () -> service.delegateAssignees("42", assigneesBody("alice")));
    assertEquals(409, statusOf(e));
    assertTrue(String.valueOf(e.getMessage()).contains("state changed"));
    verify(workflowService, never()).findAdhocInfoByItem(any());
    verify(systemService, never()).saveContentAdhocUsers(anyList());
    verify(workflowService, never()).deleteContentAdhocUser(any());
  }

  @Test
  void delegateEmptyClearsTheDelegation() throws Exception {
    givenItemExists();
    givenAssignment(PSAssignmentTypeEnum.ADMIN);
    givenNormalTarget();
    PSContentAdhocUser stale = row(42, 7, "old");
    givenStoredAdhoc(List.of(stale), List.of());

    assertEquals(List.of(), service.delegateAssignees("42", assigneesBody()).getAssignees());

    ArgumentCaptor<List<PSContentAdhocUser>> added = ArgumentCaptor.forClass(List.class);
    verify(systemService).saveContentAdhocUsers(added.capture());
    assertEquals(List.of(), added.getValue());
    ArgumentCaptor<PSContentAdhocUser> removed = ArgumentCaptor.forClass(PSContentAdhocUser.class);
    verify(workflowService).deleteContentAdhocUser(removed.capture());
    assertEquals("old", removed.getValue().getUser());
  }

  @Test
  void delegateWriteFailureReportsConflictAfterSingleWriteAttempt() throws Exception {
    givenItemExists();
    givenAssignment(PSAssignmentTypeEnum.ASSIGNEE);
    givenNormalTarget();
    givenStoredAdhoc(List.of(row(42, 7, "old")));
    doThrow(new RuntimeException("db"))
        .when(systemService)
        .saveContentAdhocUsers(anyList());

    WebApplicationException e =
        assertThrows(
            WebApplicationException.class,
            () -> service.delegateAssignees("42", assigneesBody("alice")));
    assertEquals(409, statusOf(e));

    // The endpoint runs inside one transaction (see @Transactional on
    // delegateAssignees), so the failed insert rolls everything back: stale
    // rows are never touched after the failure and no second write is issued.
    verify(systemService, times(1)).saveContentAdhocUsers(anyList());
    verify(workflowService, never()).deleteContentAdhocUser(any());
  }

  @Test
  void delegateRunsReplacementInsideATransactionHeldThroughCommit() throws Exception {
    givenItemExists();
    givenAssignment(PSAssignmentTypeEnum.ASSIGNEE);
    givenNormalTarget();
    givenStoredAdhoc(List.of(row(42, 7, "old")), List.of(row(42, 7, "alice")));

    PlatformTransactionManager txManager = mock(PlatformTransactionManager.class);
    TransactionStatus txStatus = mock(TransactionStatus.class);
    doReturn(txStatus).when(txManager).getTransaction(any());
    setTransactionManager(txManager);

    assertEquals(
        List.of("alice"),
        service.delegateAssignees("42", assigneesBody("alice")).getAssignees());

    // The template may query the manager more than once; exactly one commit with no
    // rollback proves the single-transaction boundary.
    verify(txManager, atLeastOnce()).getTransaction(any());
    verify(txManager, times(1)).commit(txStatus);
    verify(txManager, never()).rollback(any());
  }

  @Test
  void delegateWriteFailureRollsBackInsteadOfWriting() throws Exception {
    givenItemExists();
    givenAssignment(PSAssignmentTypeEnum.ASSIGNEE);
    givenNormalTarget();
    givenStoredAdhoc(List.of(row(42, 7, "old")));
    doThrow(new RuntimeException("db"))
        .when(systemService)
        .saveContentAdhocUsers(anyList());

    PlatformTransactionManager txManager = mock(PlatformTransactionManager.class);
    TransactionStatus txStatus = mock(TransactionStatus.class);
    doReturn(txStatus).when(txManager).getTransaction(any());
    setTransactionManager(txManager);

    WebApplicationException e =
        assertThrows(
            WebApplicationException.class,
            () -> service.delegateAssignees("42", assigneesBody("alice")));
    assertEquals(409, statusOf(e));

    verify(txManager, atLeastOnce()).getTransaction(any());
    verify(txManager, times(1)).rollback(txStatus);
    verify(txManager, never()).commit(any());
    verify(workflowService, never()).deleteContentAdhocUser(any());
  }

  private void setTransactionManager(PlatformTransactionManager txManager) throws Exception {
    Field field = PSItemWorkflowService.class.getDeclaredField("transactionManager");
    field.setAccessible(true);
    field.set(service, txManager);
  }

  private static com.percussion.itemmanagement.data.PSItemAssignees assigneesBody(
      String... names) {
    com.percussion.itemmanagement.data.PSItemAssignees body =
        new com.percussion.itemmanagement.data.PSItemAssignees();
    body.setItemId("42");
    body.setAssignees(names == null ? null : List.of(names));
    return body;
  }
}
