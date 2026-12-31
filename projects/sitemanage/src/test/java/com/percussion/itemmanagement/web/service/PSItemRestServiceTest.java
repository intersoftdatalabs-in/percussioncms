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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.itemmanagement.data.PSComment;
import com.percussion.itemmanagement.data.PSRevision;
import com.percussion.itemmanagement.data.PSRevisionsSummary;
import com.percussion.itemmanagement.service.IPSItemService.PSItemServiceException;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.itemmanagement.service.impl.PSItemService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pathmanagement.data.PSFolderPermission;
import com.percussion.services.linkmanagement.IPSManagedLinkDao;
import com.percussion.services.notification.IPSNotificationService;
import com.percussion.services.publisher.IPSPublisherService;
import com.percussion.services.system.IPSSystemService;
import com.percussion.services.system.data.PSContentStatusHistory;
import com.percussion.services.useritems.IPSUserItemsDao;
import com.percussion.services.workflow.data.PSAssignmentTypeEnum;
import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.share.dao.IPSContentItemDao;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.PSNoContent;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.PSWebserviceUtils;
import com.percussion.webservices.content.IPSContentWs;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.mockito.MockitoAnnotations;

/**
 * Behavioral tests for the item REST contract exposed by {@link PSItemService} ({@code
 * /item/revisions} and {@code /item/restoreRevision}): revision summaries built from content status
 * history, checked-out head revision inclusion, comment filtering/sorting, missing-summary error
 * mapping, and restore promotion with local-asset relationship adjustment.
 *
 * <p>Replaces the disabled placeholder left when the original live-server REST tests were stubbed.
 */
class PSItemRestServiceTest {

  private static final String ITEM_ID = "1-1-1";

  @Mock private IPSIdMapper idMapper;
  @Mock private IPSSystemService systemService;
  @Mock private IPSWorkflowHelper workflowHelper;
  @Mock private IPSContentWs contentWs;
  @Mock private IPSWidgetAssetRelationshipService waRelService;
  @Mock private IPSItemWorkflowService itemWfService;
  @Mock private IPSFolderHelper folderHelper;
  @Mock private IPSContentItemDao contentItemDao;
  @Mock private IPSAssetDao assetDao;
  @Mock private IPSTemplateService templateService;
  @Mock private IPSUserItemsDao userItemDao;
  @Mock private IPSNotificationService notificationService;
  @Mock private IPSPublisherService pubService;
  @Mock private IPSManagedLinkDao linkService;

  private PSItemService service;

  @BeforeEach
  void setUp() {
    MockitoAnnotations.openMocks(this);
    service =
        new PSItemService(
            idMapper,
            systemService,
            workflowHelper,
            contentWs,
            waRelService,
            itemWfService,
            folderHelper,
            contentItemDao,
            assetDao,
            templateService,
            userItemDao,
            notificationService,
            pubService,
            linkService);
  }

  @Test
  void getRevisionsReturnsSingleDraftRevisionForNewItem() throws Exception {
    IPSGuid guid = guid(ITEM_ID);
    PSComponentSummary summary = summaryMock(42, 301, 42, 1, "admin", "");
    when(idMapper.getGuid(ITEM_ID)).thenReturn(guid);
    when(workflowHelper.getComponentSummary(ITEM_ID)).thenReturn(summary);
    when(workflowHelper.isPage(ITEM_ID)).thenReturn(true);
    when(systemService.getContentAssignmentTypes(anyList()))
        .thenReturn(List.of(PSAssignmentTypeEnum.ASSIGNEE));
    when(folderHelper.getParentFolderId(guid)).thenReturn(guid);
    when(folderHelper.getFolderAccessLevel(ITEM_ID)).thenReturn(PSFolderPermission.Access.WRITE);
    when(systemService.findContentStatusHistory(guid)).thenReturn(List.of());

    PSWorkflow workflow = mock(PSWorkflow.class);
    PSState state = mock(PSState.class);
    when(state.getName()).thenReturn("Draft");

    try (MockedStatic<PSWebserviceUtils> mocked = Mockito.mockStatic(PSWebserviceUtils.class)) {
      mocked.when(() -> PSWebserviceUtils.getWorkflow(301)).thenReturn(workflow);
      mocked.when(() -> PSWebserviceUtils.getStateById(workflow, 42L)).thenReturn(state);

      PSRevisionsSummary result = service.getRevisions(ITEM_ID);

      assertTrue(result.isRestorable());
      assertEquals(1, result.getRevisions().size());
      PSRevision revision = result.getRevisions().get(0);
      assertEquals(1, revision.getRevId());
      assertEquals("Draft", revision.getStatus());
      assertEquals("admin", revision.getLastModifier());
      assertEquals(1, result.getCurrentRevision());
      assertEquals(0, result.getPublishedRevision(), "never published reports no public revision");
      assertTrue(result.getComments().isEmpty());
    }
  }

  @Test
  void getRevisionsReportsTheDistinctPublishedRevision() throws Exception {
    IPSGuid guid = guid(ITEM_ID);
    PSComponentSummary summary = summaryMock(42, 301, 42, 3, "admin", "");
    when(summary.getPublicRevision()).thenReturn(2);
    when(idMapper.getGuid(ITEM_ID)).thenReturn(guid);
    when(workflowHelper.getComponentSummary(ITEM_ID)).thenReturn(summary);
    when(workflowHelper.isPage(ITEM_ID)).thenReturn(true);
    when(systemService.getContentAssignmentTypes(anyList()))
        .thenReturn(List.of(PSAssignmentTypeEnum.ASSIGNEE));
    when(folderHelper.getParentFolderId(guid)).thenReturn(guid);
    when(folderHelper.getFolderAccessLevel(ITEM_ID)).thenReturn(PSFolderPermission.Access.WRITE);

    Date first = new Date(1_700_000_000_000L);
    Date live = new Date(1_700_000_060_000L);
    Date draft = new Date(1_700_000_120_000L);
    PSContentStatusHistory published = history(101L, 2, "Live", "Approve", live, "admin", "");
    PSContentStatusHistory working =
        history(102L, 3, "Draft", "CheckOut", draft, "admin", "");
    when(systemService.findContentStatusHistory(guid))
        .thenReturn(List.of(published, working));

    PSRevisionsSummary result = service.getRevisions(ITEM_ID);

    assertEquals(3, result.getCurrentRevision());
    assertEquals(2, result.getPublishedRevision());
  }

  @Test
  void getRevisionsHistoryBuildsRevisionsSortedCommentsAndRestorableFlag() throws Exception {
    IPSGuid guid = guid(ITEM_ID);
    PSComponentSummary summary = summaryMock(42, 301, 42, 2, "admin", "");
    when(idMapper.getGuid(ITEM_ID)).thenReturn(guid);
    when(workflowHelper.getComponentSummary(ITEM_ID)).thenReturn(summary);
    when(workflowHelper.isPage(ITEM_ID)).thenReturn(true);
    when(systemService.getContentAssignmentTypes(anyList()))
        .thenReturn(List.of(PSAssignmentTypeEnum.READER));
    when(folderHelper.getParentFolderId(guid)).thenReturn(guid);
    when(folderHelper.getFolderAccessLevel(ITEM_ID)).thenReturn(PSFolderPermission.Access.WRITE);

    Date first = new Date(1_700_000_000_000L);
    Date second = new Date(1_700_000_060_000L);
    Date third = new Date(1_700_000_120_000L);
    PSContentStatusHistory draft =
        history(101L, 1, "Draft", "CheckIn", first, "admin", "first comment");
    PSContentStatusHistory blankComment =
        history(102L, 2, "Pending", "CheckOut", second, "admin", "   ");
    PSContentStatusHistory approved =
        history(103L, 2, "Pending", "Approve", third, "admin", "approved");
    when(systemService.findContentStatusHistory(guid))
        .thenReturn(List.of(draft, blankComment, approved));

    PSRevisionsSummary result = service.getRevisions(ITEM_ID);

    assertFalse(result.isRestorable(), "non-assignee must not be marked restorable");
    assertEquals(2, result.getRevisions().size());
    Map<Integer, String> statusByRevision =
        result.getRevisions().stream()
            .collect(Collectors.toMap(PSRevision::getRevId, PSRevision::getStatus));
    assertEquals("Draft", statusByRevision.get(1));
    assertEquals("Pending", statusByRevision.get(2));
    assertEquals(2, result.getCurrentRevision());

    List<PSComment> comments = result.getComments();
    assertNotNull(comments);
    assertEquals(2, comments.size());
    assertEquals("approved", comments.get(0).getComment());
    assertEquals("Approve", comments.get(0).getCommentType());
    assertEquals("admin", comments.get(0).getCommenter());
    assertEquals("first comment", comments.get(1).getComment());
    assertEquals(first, comments.get(1).getCommentDate());
  }

  @Test
  void getRevisionsAddsCheckedOutHeadRevisionWhenHistoryStopsEarlier() throws Exception {
    IPSGuid guid = guid(ITEM_ID);
    PSComponentSummary summary = summaryMock(42, 301, 42, 2, "admin", "");
    when(idMapper.getGuid(ITEM_ID)).thenReturn(guid);
    when(workflowHelper.getComponentSummary(ITEM_ID)).thenReturn(summary);
    when(workflowHelper.isPage(ITEM_ID)).thenReturn(true);
    when(systemService.getContentAssignmentTypes(anyList()))
        .thenReturn(List.of(PSAssignmentTypeEnum.ASSIGNEE));
    when(folderHelper.getParentFolderId(guid)).thenReturn(guid);
    when(folderHelper.getFolderAccessLevel(ITEM_ID)).thenReturn(PSFolderPermission.Access.WRITE);

    Date first = new Date(1_700_000_000_000L);
    PSContentStatusHistory draft =
        history(101L, 1, "Draft", "CheckIn", first, "admin", null);
    when(systemService.findContentStatusHistory(guid)).thenReturn(List.of(draft));
    when(workflowHelper.isCheckedOutToCurrentUser(guid.toString())).thenReturn(true);

    PSWorkflow workflow = mock(PSWorkflow.class);
    PSState state = mock(PSState.class);
    when(state.getName()).thenReturn("Quick Edit");

    try (MockedStatic<PSWebserviceUtils> mocked = Mockito.mockStatic(PSWebserviceUtils.class)) {
      mocked.when(() -> PSWebserviceUtils.getWorkflow(301)).thenReturn(workflow);
      mocked.when(() -> PSWebserviceUtils.getStateById(workflow, 42L)).thenReturn(state);

      PSRevisionsSummary result = service.getRevisions(ITEM_ID);

      assertEquals(2, result.getRevisions().size());
      Map<Integer, String> statusByRevision =
          result.getRevisions().stream()
              .collect(Collectors.toMap(PSRevision::getRevId, PSRevision::getStatus));
      assertEquals("Draft", statusByRevision.get(1));
      assertEquals("Quick Edit", statusByRevision.get(2));
      assertEquals(2, result.getCurrentRevision());
    }
  }

  @Test
  void getRevisionsMissingComponentSummaryThrowsItemServiceException() throws Exception {
    IPSGuid guid = guid(ITEM_ID);
    PSComponentSummary summary = summaryMock(42, 301, 42, 2, "admin", "");
    when(idMapper.getGuid(ITEM_ID)).thenReturn(guid);
    when(workflowHelper.getComponentSummary(ITEM_ID))
        .thenReturn(summary)
        .thenThrow(new RuntimeException("row vanished"));
    when(workflowHelper.isPage(ITEM_ID)).thenReturn(true);
    when(systemService.getContentAssignmentTypes(anyList()))
        .thenReturn(List.of(PSAssignmentTypeEnum.READER));
    when(folderHelper.getParentFolderId(guid)).thenReturn(guid);
    when(folderHelper.getFolderAccessLevel(ITEM_ID)).thenReturn(PSFolderPermission.Access.WRITE);
    when(systemService.findContentStatusHistory(guid)).thenReturn(List.of());

    PSItemServiceException error =
        assertThrows(PSItemServiceException.class, () -> service.getRevisions(ITEM_ID));
    assertEquals(
        "The page you are trying to act on no longer exists in the system.", error.getMessage());
  }

  @Test
  void restoreRevisionPromotesRevisionsAndAdjustsLocalRelationships() throws Exception {
    IPSGuid guid = guid(ITEM_ID);
    IPSGuid headGuid = guid("1-42-2");
    PSComponentSummary summary = summaryMock(42, 301, 42, 2, "admin", "");
    when(idMapper.getGuid(ITEM_ID)).thenReturn(guid);
    when(workflowHelper.getComponentSummary(ITEM_ID)).thenReturn(summary);
    when(workflowHelper.isPage(ITEM_ID)).thenReturn(true);
    when(systemService.getContentAssignmentTypes(anyList()))
        .thenReturn(List.of(PSAssignmentTypeEnum.ADMIN));
    when(folderHelper.getParentFolderId(guid)).thenReturn(guid);
    when(folderHelper.getFolderAccessLevel(ITEM_ID)).thenReturn(PSFolderPermission.Access.WRITE);
    when(waRelService.getLocalAssets(ITEM_ID)).thenReturn(Set.of("local-1"));
    when(idMapper.getGuid(summary.getHeadLocator())).thenReturn(headGuid);
    when(workflowHelper.isCheckedOutToCurrentUser(headGuid.toString())).thenReturn(false);
    when(workflowHelper.isPending(headGuid.toString())).thenReturn(false);
    when(workflowHelper.isLive(headGuid.toString())).thenReturn(true);
    List<IPSGuid> guidsToPromote = List.of(guid, guid("1-99-1"));
    when(idMapper.getGuids(List.of(ITEM_ID, "local-1"))).thenReturn(guidsToPromote);

    PSNoContent result = service.restoreRevision(ITEM_ID);

    assertEquals("Item with id " + ITEM_ID + " has been restored.", result.getOperation());
    verify(itemWfService).transition(headGuid.toString(), "Quick Edit");
    verify(contentWs).promoteRevisions(guidsToPromote);
    verify(waRelService).adjustLocalContentRelationships(headGuid.toString());
  }

  private static IPSGuid guid(String raw) {
    IPSGuid guid = mock(IPSGuid.class);
    when(guid.toString()).thenReturn(raw);
    return guid;
  }

  private static PSComponentSummary summaryMock(
      int contentId,
      int workflowId,
      int stateId,
      int revision,
      String lastModifier,
      String checkoutUser) {
    PSComponentSummary summary = mock(PSComponentSummary.class);
    when(summary.getContentId()).thenReturn(contentId);
    when(summary.getWorkflowAppId()).thenReturn(workflowId);
    when(summary.getContentStateId()).thenReturn(stateId);
    when(summary.getCurrentLocator()).thenReturn(new PSLocator(contentId, revision));
    when(summary.getHeadLocator()).thenReturn(new PSLocator(contentId, revision));
    when(summary.getContentLastModifiedDate()).thenReturn(new Date(1_700_000_000_000L));
    when(summary.getContentLastModifier()).thenReturn(lastModifier);
    when(summary.getCheckoutUserName()).thenReturn(checkoutUser);
    when(summary.getName()).thenReturn("Home");
    return summary;
  }

  private static PSContentStatusHistory history(
      long id,
      int revision,
      String stateName,
      String transitionLabel,
      Date eventTime,
      String lastModifier,
      String comment) {
    PSContentStatusHistory entry = new PSContentStatusHistory();
    entry.setId(id);
    entry.setRevision(revision);
    entry.setStateName(stateName);
    entry.setTransitionLabel(transitionLabel);
    entry.setLastModifiedDate(eventTime);
    entry.setEventTime(eventTime);
    entry.setLastModifierName(lastModifier);
    entry.setActor(lastModifier);
    entry.setTransitionComment(comment);
    return entry;
  }
}
