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
package com.percussion.foldermanagement.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.server.PSItemDefManager;
import com.percussion.foldermanagement.data.PSFolderItem;
import com.percussion.foldermanagement.data.PSGetAssignedFoldersJobStatus;
import com.percussion.foldermanagement.data.PSWorkflowAssignment;
import com.percussion.foldermanagement.service.impl.PSFolderService;
import com.percussion.pathmanagement.data.PSFolderProperties;
import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.services.content.data.PSItemSummary;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.PSGuidUtils;
import com.percussion.services.legacy.IPSCmsObjectMgr;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.share.async.IPSAsyncJobService;
import com.percussion.share.async.PSAsyncJobStatus;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.workflow.service.IPSSteppedWorkflowMetadata;
import java.lang.reflect.Field;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.mockito.MockitoAnnotations;

/**
 * Behavioral tests for {@link PSFolderService}: workflow assignment validation, folder tree
 * filtering by workflow, folder property persistence, and async job status mapping.
 *
 * <p>Replaces the disabled placeholder left when the original live-server REST tests were stubbed.
 */
class PSFolderServiceTest {

  private static final String STANDARD_WORKFLOW = "Standard Workflow";
  private static final String DEFAULT_WORKFLOW = "Default Workflow";

  @Mock private IPSFolderHelper folderHelper;
  @Mock private IPSPathService pathService;
  @Mock private IPSSiteManager siteMgr;
  @Mock private IPSWorkflowService workflowService;
  @Mock private IPSCmsObjectMgr cmsObjectManager;
  @Mock private IPSContentWs contentWs;
  @Mock private IPSSteppedWorkflowMetadata steppedWfMetadata;
  @Mock private IPSIdMapper idMapper;
  @Mock private IPSAsyncJobService asyncJobService;
  @Mock private PSItemDefManager itemDefManager;

  private PSFolderService service;

  @BeforeEach
  void setUp() throws Exception {
    MockitoAnnotations.openMocks(this);
    resetAssignmentOperationCount();
    service =
        new PSFolderService(
            folderHelper,
            pathService,
            siteMgr,
            workflowService,
            cmsObjectManager,
            contentWs,
            steppedWfMetadata,
            idMapper,
            asyncJobService,
            itemDefManager);
  }

  @AfterEach
  void tearDown() throws Exception {
    resetAssignmentOperationCount();
  }

  @Test
  void validateWorkflowRejectsBlankNameWithoutLookup() {
    assertThrows(
        IPSFolderService.PSWorkflowNotFoundException.class, () -> service.validateWorkflow("  "));
    verifyNoInteractions(workflowService);
  }

  @Test
  void validateWorkflowReturnsFirstMatchOrThrows() throws Exception {
    PSWorkflow workflow = mock(PSWorkflow.class);
    when(workflowService.findWorkflowsByName(STANDARD_WORKFLOW)).thenReturn(List.of(workflow));

    assertSame(workflow, service.validateWorkflow(STANDARD_WORKFLOW));

    when(workflowService.findWorkflowsByName("Missing Workflow")).thenReturn(List.of());
    IPSFolderService.PSWorkflowNotFoundException error =
        assertThrows(
            IPSFolderService.PSWorkflowNotFoundException.class,
            () -> service.validateWorkflow("Missing Workflow"));
    assertNotNull(error);
  }

  @Test
  void getAssignedFoldersFiltersByWorkflowAndKeepsMatchingSubtree() throws Exception {
    PSWorkflow standardWorkflow = mock(PSWorkflow.class);
    when(standardWorkflow.getName()).thenReturn(STANDARD_WORKFLOW);
    PSWorkflow defaultWorkflow = mock(PSWorkflow.class);
    when(defaultWorkflow.getName()).thenReturn(DEFAULT_WORKFLOW);
    when(workflowService.findWorkflowsByName(STANDARD_WORKFLOW))
        .thenReturn(List.of(standardWorkflow));
    when(workflowService.loadWorkflow(any(IPSGuid.class)))
        .thenAnswer(
            invocation -> {
              IPSGuid id = invocation.getArgument(0);
              return id.getUUID() == 100 ? standardWorkflow : defaultWorkflow;
            });

    IPSGuid standardWorkflowGuid = guid("wf-100");
    IPSGuid defaultWorkflowGuid = guid("wf-200");
    when(standardWorkflowGuid.getUUID()).thenReturn(100);
    when(defaultWorkflowGuid.getUUID()).thenReturn(200);

    IPSGuid folderAGuid = guid("1-101-1");
    IPSGuid folderA1Guid = guid("1-101-2");
    IPSGuid folderBGuid = guid("1-202-1");
    when(idMapper.getGuid("1-101-1")).thenReturn(folderAGuid);
    when(idMapper.getGuid("1-101-2")).thenReturn(folderA1Guid);
    when(idMapper.getGuid("1-202-1")).thenReturn(folderBGuid);

    when(pathService.findChildren("/Sites/root"))
        .thenReturn(
            List.of(
                pathItem("1-101-1", "folderA", "Folder"),
                pathItem("1-202-1", "folderB", "Folder")));
    when(folderHelper.findFolderProperties("1-101-1")).thenReturn(folderProperties(100));
    when(folderHelper.findFolderProperties("1-101-2")).thenReturn(folderProperties(100));
    when(folderHelper.findFolderProperties("1-202-1")).thenReturn(folderProperties(200));

    PSItemSummary childA1 = folderSummary("folderA1", folderA1Guid);
    when(contentWs.findFolderChildren(folderAGuid, false)).thenReturn(List.of(childA1));
    when(contentWs.findFolderChildren(folderA1Guid, false)).thenReturn(List.of());
    when(contentWs.findFolderChildren(folderBGuid, false)).thenReturn(List.of());

    try (MockedStatic<PSGuidUtils> guidUtils = Mockito.mockStatic(PSGuidUtils.class)) {
      guidUtils
          .when(() -> PSGuidUtils.makeGuid(100L, PSTypeEnum.WORKFLOW))
          .thenReturn(standardWorkflowGuid);
      guidUtils
          .when(() -> PSGuidUtils.makeGuid(200L, PSTypeEnum.WORKFLOW))
          .thenReturn(defaultWorkflowGuid);

      List<PSFolderItem> onlyMatching =
          service.getAssignedFolders(STANDARD_WORKFLOW, "/Sites/root", false);

      assertEquals(1, onlyMatching.size());
      assertEquals("folderA", onlyMatching.get(0).getName());
      assertEquals(STANDARD_WORKFLOW, onlyMatching.get(0).getWorkflowName());
      assertEquals(Boolean.TRUE, onlyMatching.get(0).getAllChildrenAssociatedWithWorkflow());
      assertEquals(1, onlyMatching.get(0).getChildren().size());
      assertEquals("folderA1", onlyMatching.get(0).getChildren().get(0).getName());
      assertEquals(
          STANDARD_WORKFLOW, onlyMatching.get(0).getChildren().get(0).getWorkflowName());

      List<PSFolderItem> includingDifferent =
          service.getAssignedFolders(STANDARD_WORKFLOW, "/Sites/root", true);

      assertEquals(2, includingDifferent.size());
      PSFolderItem itemB =
          includingDifferent.stream()
              .filter(item -> "folderB".equals(item.getName()))
              .findFirst()
              .orElseThrow();
      assertEquals(DEFAULT_WORKFLOW, itemB.getWorkflowName());
      assertEquals(Boolean.FALSE, itemB.getAllChildrenAssociatedWithWorkflow());
    }
  }

  @Test
  void getAssignedFoldersRejectsEmptyWorkflowNameAndPath() {
    assertThrows(
        IllegalArgumentException.class, () -> service.getAssignedFolders("", "/Sites/root", false));
    assertThrows(
        IllegalArgumentException.class,
        () -> service.getAssignedFolders(STANDARD_WORKFLOW, "", false));
    verifyNoInteractions(folderHelper, pathService);
  }

  @Test
  void assignFoldersToWorkflowSavesAssignedAndUnassignedFolderWorkflowIds() throws Exception {
    PSWorkflow workflow = mock(PSWorkflow.class);
    when(workflow.getName()).thenReturn(STANDARD_WORKFLOW);
    IPSGuid workflowGuid = guid("workflow-guid");
    when(workflow.getGUID()).thenReturn(workflowGuid);
    when(workflowGuid.getUUID()).thenReturn(55);
    when(workflowService.findWorkflowsByName(STANDARD_WORKFLOW)).thenReturn(List.of(workflow));

    PSFolderProperties assigned = folderProperties(9);
    PSFolderProperties unassigned = folderProperties(55);
    when(folderHelper.findFolderProperties("1-101-1")).thenReturn(assigned);
    when(folderHelper.findFolderProperties("1-202-1")).thenReturn(unassigned);

    PSWorkflowAssignment assignment = new PSWorkflowAssignment();
    assignment.setWorkflowName(STANDARD_WORKFLOW);
    assignment.setAssignedFolders(new String[] {"1-101-1"});
    assignment.setUnassignedFolders(new String[] {"1-202-1"});
    assignment.setAppliedFolders(new String[] {});

    service.assignFoldersToWorkflow(assignment);

    assertEquals(55, assigned.getWorkflowId());
    assertEquals(Integer.MIN_VALUE, unassigned.getWorkflowId());
    verify(folderHelper).saveFolderProperties(assigned);
    verify(folderHelper).saveFolderProperties(unassigned);
    assertFalse(service.isContentWorkflowAssignmentInProgress());
  }

  @Test
  void assignFoldersToWorkflowMissingWorkflowLeavesFoldersUntouched() {
    when(workflowService.findWorkflowsByName("Missing Workflow")).thenReturn(List.of());
    PSWorkflowAssignment assignment = new PSWorkflowAssignment();
    assignment.setWorkflowName("Missing Workflow");

    assertThrows(
        IPSFolderService.PSWorkflowNotFoundException.class,
        () -> service.assignFoldersToWorkflow(assignment));

    verifyNoInteractions(folderHelper);
    assertFalse(service.isContentWorkflowAssignmentInProgress());
  }

  @Test
  void assignFoldersToWorkflowRejectsWhenAnotherAssignmentIsInProgress() throws Exception {
    setAssignmentOperationCount(1);
    PSWorkflow workflow = mock(PSWorkflow.class);
    when(workflowService.findWorkflowsByName(STANDARD_WORKFLOW)).thenReturn(List.of(workflow));
    PSWorkflowAssignment assignment = new PSWorkflowAssignment();
    assignment.setWorkflowName(STANDARD_WORKFLOW);

    assertTrue(service.isContentWorkflowAssignmentInProgress());
    assertThrows(
        IPSFolderService.PSWorkflowAssignmentInProgressException.class,
        () -> service.assignFoldersToWorkflow(assignment));

    assertTrue(service.isContentWorkflowAssignmentInProgress());
    verifyNoInteractions(folderHelper);
  }

  @Test
  void getAssignedFoldersJobStatusRejectsNonNumericJobId() {
    assertThrows(
        IllegalArgumentException.class, () -> service.getAssignedFoldersJobStatus("abc"));
    assertThrows(IllegalArgumentException.class, () -> service.cancelAssignedFoldersJob("abc"));
    verifyNoInteractions(asyncJobService);
  }

  @Test
  void getAssignedFoldersJobStatusUsesCompletedJobResult() {
    PSGetAssignedFoldersJobStatus result = new PSGetAssignedFoldersJobStatus();
    result.setStatus("100");
    result.setFolderItems(List.of(new PSFolderItem()));
    when(asyncJobService.getJobStatus(5L)).thenReturn(new PSAsyncJobStatus(5L, 100, "done"));
    when(asyncJobService.getJobResult(5L)).thenReturn(result);

    PSGetAssignedFoldersJobStatus status = service.getAssignedFoldersJobStatus("5");

    assertSame(result, status);
    assertEquals(5L, status.getJobId());
    assertEquals("100", status.getStatus());
    assertEquals("done", status.getMessage());
    assertEquals(1, status.getFolderItems().size());
    verify(asyncJobService, never()).cancelJob(anyLong());
  }

  @Test
  void getAssignedFoldersJobStatusCancelsTerminatedJob() {
    PSGetAssignedFoldersJobStatus result = new PSGetAssignedFoldersJobStatus();
    result.setStatus("-1");
    when(asyncJobService.getJobStatus(6L)).thenReturn(new PSAsyncJobStatus(6L, -1, "failed"));
    when(asyncJobService.getJobResult(6L)).thenReturn(result);

    PSGetAssignedFoldersJobStatus status = service.getAssignedFoldersJobStatus("6");

    assertEquals(6L, status.getJobId());
    assertEquals("terminated", status.getMessage());
    verify(asyncJobService).cancelJob(6L);
  }

  @Test
  void getAssignedFoldersJobStatusFallsBackToAsyncJobStatus() {
    when(asyncJobService.getJobStatus(7L)).thenReturn(new PSAsyncJobStatus(7L, 25, "running"));
    when(asyncJobService.getJobResult(7L)).thenReturn(null);

    PSGetAssignedFoldersJobStatus status = service.getAssignedFoldersJobStatus("7");

    assertEquals(7L, status.getJobId());
    assertEquals("25", status.getStatus());
    assertEquals("running", status.getMessage());
  }

  @Test
  void cancelAssignedFoldersJobCancelsThenReadsStatus() {
    when(asyncJobService.getJobStatus(8L)).thenReturn(new PSAsyncJobStatus(8L, 100, "done"));
    when(asyncJobService.getJobResult(8L)).thenReturn(null);

    PSGetAssignedFoldersJobStatus status = service.cancelAssignedFoldersJob("8");

    assertEquals(8L, status.getJobId());
    verify(asyncJobService).cancelJob(8L);
  }

  @Test
  void startGetAssignedFoldersJobReturnsAsyncJobId() throws Exception {
    when(asyncJobService.startJob(eq("getAssignedFoldersJob"), any()))
        .thenReturn(31L);

    assertEquals(
        "31", service.startGetAssignedFoldersJob(STANDARD_WORKFLOW, "/Sites/root", true));
  }

  private static PSPathItem pathItem(String id, String name, String type) {
    PSPathItem item = new PSPathItem();
    item.setId(id);
    item.setName(name);
    item.setType(type);
    return item;
  }

  private static PSFolderProperties folderProperties(int workflowId) {
    PSFolderProperties properties = new PSFolderProperties();
    properties.setWorkflowId(workflowId);
    return properties;
  }

  private static IPSGuid guid(String raw) {
    IPSGuid guid = mock(IPSGuid.class);
    when(guid.toString()).thenReturn(raw);
    return guid;
  }

  private static PSItemSummary folderSummary(String name, IPSGuid guid) {
    PSItemSummary summary = mock(PSItemSummary.class);
    when(summary.getName()).thenReturn(name);
    when(summary.getContentTypeName()).thenReturn("Folder");
    when(summary.getObjectType()).thenReturn(PSItemSummary.ObjectTypeEnum.FOLDER);
    when(summary.getGUID()).thenReturn(guid);
    return summary;
  }

  private void setAssignmentOperationCount(int value) throws Exception {
    Field field = PSFolderService.class.getDeclaredField("assignmentOperationCount");
    field.setAccessible(true);
    ((AtomicInteger) field.get(null)).set(value);
  }

  private void resetAssignmentOperationCount() throws Exception {
    setAssignmentOperationCount(0);
  }
}
