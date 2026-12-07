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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pathmanagement.data.PSFolderProperties;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.services.system.IPSSystemService;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.IPSItemSummary;
import com.percussion.share.service.IPSDataItemSummaryService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.sitemanage.dao.IPSiteDao;
import com.percussion.share.async.IPSAsyncJobService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.security.IPSSecurityWs;
import com.percussion.webservices.system.IPSSystemWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * Behavioral tests for {@code isApproveAvailableToCurrentUser} (#7817).
 *
 * <p>The endpoint normalizes the JAX-RS {@code @PathParam} into a CMS logical
 * folder path (leading {@code "/"}), not an OS filesystem path — the same
 * convention {@code PSFolderHelper.getFolderPath} applies itself — so the
 * slash prefix is intentional and must survive on every platform. These tests
 * lock that contract: a bare path gains exactly one leading slash, an
 * already-slashed path passes through unchanged, and a platform join using
 * {@code File.separator} would fail the capture assertions on Windows.</p>
 */
class PSItemWorkflowServiceApproveAvailableTest {

  private IPSWorkflowHelper workflowHelper;
  private IPSFolderHelper folderHelper;
  private IPSWorkflowService workflowService;

  private PSItemWorkflowService service;

  @BeforeEach
  void setUp() {
    workflowHelper = mock(IPSWorkflowHelper.class);
    folderHelper = mock(IPSFolderHelper.class);
    workflowService = mock(IPSWorkflowService.class);

    service =
        new PSItemWorkflowService(
            mock(IPSContentWs.class),
            mock(IPSIdMapper.class),
            mock(IPSSecurityWs.class),
            mock(IPSWidgetAssetRelationshipService.class),
            mock(IPSPageDao.class),
            mock(IPSSystemService.class),
            workflowHelper,
            mock(IPSAssetDao.class),
            mock(IPSDataItemSummaryService.class),
            folderHelper,
            workflowService,
            mock(IPSiteDao.class),
            mock(IPSSiteManager.class),
            mock(IPSSystemWs.class),
            mock(IPSAsyncJobService.class),
            mock(IPSRecycleService.class));
  }

  private void givenFolderResolvesToWorkflow(int workflowId, boolean approveAvailable)
      throws Exception {
    when(folderHelper.getFolderPath(any())).thenAnswer(inv -> inv.getArgument(0));
    IPSItemSummary folder = mock(IPSItemSummary.class);
    when(folder.getId()).thenReturn("folder1");
    when(folderHelper.findFolder("/Sites/site1")).thenReturn(folder);
    PSFolderProperties props = mock(PSFolderProperties.class);
    when(folderHelper.findFolderProperties("folder1")).thenReturn(props);
    when(folderHelper.getValidWorkflowId(props)).thenReturn(workflowId);
    when(workflowHelper.isApproveAvailableToCurrentUser(workflowId))
        .thenReturn(approveAvailable);
  }

  @Test
  void barePathGainsExactlyOneLeadingSlash() throws Exception {
    givenFolderResolvesToWorkflow(7, true);

    assertTrue(service.isApproveAvailableToCurrentUser("Sites/site1"));

    ArgumentCaptor<String> path = ArgumentCaptor.forClass(String.class);
    verify(folderHelper).getFolderPath(path.capture());
    assertEquals("/Sites/site1", path.getValue());
  }

  @Test
  void leadingSlashPathPassesThroughUnchanged() throws Exception {
    givenFolderResolvesToWorkflow(7, true);

    assertTrue(service.isApproveAvailableToCurrentUser("/Sites/site1"));

    ArgumentCaptor<String> path = ArgumentCaptor.forClass(String.class);
    verify(folderHelper).getFolderPath(path.capture());
    assertEquals("/Sites/site1", path.getValue());
  }

  @Test
  void blankPathFallsBackToDefaultWorkflowWithoutFolderLookup() throws Exception {
    when(workflowService.getDefaultWorkflowName()).thenReturn("Default");
    PSWorkflow workflow = mock(PSWorkflow.class);
    IPSGuid guid = mock(IPSGuid.class);
    when(guid.getUUID()).thenReturn(9);
    when(workflow.getGUID()).thenReturn(guid);
    when(workflowService.findWorkflowsByName("Default")).thenReturn(List.of(workflow));
    when(workflowHelper.isApproveAvailableToCurrentUser(9)).thenReturn(false);

    assertFalse(service.isApproveAvailableToCurrentUser(""));

    verify(folderHelper, never()).getFolderPath(any());
    verify(workflowService).getDefaultWorkflowName();
  }

  @Test
  void folderLookupFailureSurfacesAsServerError() throws Exception {
    when(folderHelper.getFolderPath(any())).thenAnswer(inv -> inv.getArgument(0));
    when(folderHelper.findFolder("/Sites/missing"))
        .thenThrow(new IllegalArgumentException("no such folder"));

    WebApplicationException e =
        assertThrows(
            WebApplicationException.class,
            () -> service.isApproveAvailableToCurrentUser("Sites/missing"));
    assertTrue(String.valueOf(e.getMessage()).contains("/Sites/missing"));
  }
}
