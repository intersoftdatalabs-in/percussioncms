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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pagemanagement.service.IPSWidgetService;
import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.rest.assets.IAssetAdaptor;
import com.percussion.share.dao.IPSContentItemDao;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.IPSNameGenerator;
import com.percussion.sitemanage.service.IPSSiteSectionService;
import com.percussion.user.service.IPSUserService;
import java.net.URI;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * Behavioral proof for the {@code recursivelyWorkflowAllPages} decomposition (issue #9091):
 * the guard-clause recursion, per-child handling, and per-state transition dispatch extracted
 * from the formerly cognitive-complexity-25 method must preserve the approve / archive / review
 * workflow behavior pinned here and in {@link PageAdaptorLogicalPathsTest}.
 */
@Tag("UnitTest")
class PageAdaptorWorkflowAllPagesTest {

  private static final URI BASE = URI.create("http://localhost/rest");
  private static final String ROOT = "//Sites/mysite/folder";
  private static final String SUB = ROOT + "/sub";
  private static final String PAGE_A = "1-101-201";
  private static final String PAGE_B = "1-101-202";
  private static final String ARCHIVED_PAGE = "1-101-203";

  private IPSPathService pathService;
  private IPSWorkflowHelper wfHelper;
  private IPSItemWorkflowService itemWorkflowService;
  private PageAdaptor adaptor;

  @BeforeEach
  void setUp() {
    pathService = mock(IPSPathService.class);
    wfHelper = mock(IPSWorkflowHelper.class);
    itemWorkflowService = mock(IPSItemWorkflowService.class);
    adaptor =
        new PageAdaptor(
            pathService,
            mock(IPSFolderHelper.class),
            mock(IPSSiteSectionService.class),
            mock(IPSIdMapper.class),
            mock(IPSPageService.class),
            mock(IPSTemplateService.class),
            wfHelper,
            mock(IPSContentItemDao.class),
            mock(IPSWidgetService.class),
            mock(IPSWidgetAssetRelationshipService.class),
            mock(IPSNameGenerator.class),
            itemWorkflowService,
            mock(IPSAssetService.class),
            mock(IPSUserService.class),
            mock(IAssetAdaptor.class));
  }

  private static PSPathItem pathItem(String id, String name, String type) {
    PSPathItem item = new PSPathItem();
    item.setId(id);
    item.setName(name);
    item.setType(type);
    return item;
  }

  @Test
  void approveAllPages_folderAfterPage_countsEachPageOnce() throws Exception {
    // Regression pin for the refactor: the recursive call returns the running total, so a
    // folder visited after a page must not re-add the pages already counted (the pre-refactor
    // `ctr += recursivelyWorkflowAllPages(state, ctr, ...)` double-counted them, cf. the
    // AssetAdaptor twin fixed in #8803).
    PSPathItem subFolder = pathItem("folder-sub", "sub", "Folder");
    PSPathItem pageA = pathItem(PAGE_A, "home", "percPage");
    PSPathItem pageB = pathItem(PAGE_B, "landing", "percPage");

    when(pathService.find(ROOT)).thenReturn(pathItem("folder-root", "folder", "Folder"));
    when(pathService.find(SUB)).thenReturn(subFolder);
    when(pathService.findChildren(ROOT)).thenReturn(List.of(pageA, subFolder));
    when(pathService.findChildren(SUB)).thenReturn(List.of(pageB));
    when(wfHelper.isArchived(PAGE_A)).thenReturn(false);
    when(wfHelper.isArchived(PAGE_B)).thenReturn(false);

    int count = adaptor.approveAllPages(BASE, ROOT);

    assertEquals(2, count);
    verify(itemWorkflowService).checkIn(PAGE_A);
    verify(itemWorkflowService).checkIn(PAGE_B);
    @SuppressWarnings("unchecked")
    ArgumentCaptor<Set<String>> captor = ArgumentCaptor.forClass(Set.class);
    verify(wfHelper, times(2)).transitionToPending(captor.capture());
    assertEquals(Set.of(PAGE_B), captor.getAllValues().get(0));
    assertEquals(Set.of(PAGE_A), captor.getAllValues().get(1));
  }

  @Test
  void archiveAllPages_transitionsOnlyNonArchivedPages() throws Exception {
    PSPathItem pageA = pathItem(PAGE_A, "home", "percPage");
    PSPathItem archived = pathItem(ARCHIVED_PAGE, "old", "percPage");
    PSPathItem asset = pathItem("1-101-55", "hero.png", "percImageAsset");

    when(pathService.find(ROOT)).thenReturn(pathItem("folder-root", "folder", "Folder"));
    when(pathService.findChildren(ROOT)).thenReturn(List.of(pageA, archived, asset));
    when(wfHelper.isArchived(PAGE_A)).thenReturn(false);
    when(wfHelper.isArchived(ARCHIVED_PAGE)).thenReturn(true);

    int count = adaptor.archiveAllPages(BASE, ROOT);

    assertEquals(1, count);
    verify(itemWorkflowService).checkIn(PAGE_A);
    verify(itemWorkflowService, never()).checkIn(ARCHIVED_PAGE);
    verify(itemWorkflowService, never()).checkIn("1-101-55");
    @SuppressWarnings("unchecked")
    ArgumentCaptor<Set<String>> captor = ArgumentCaptor.forClass(Set.class);
    verify(wfHelper).transitionToArchive(captor.capture());
    assertEquals(Set.of(PAGE_A), captor.getValue());
    verify(wfHelper, never()).transitionToPending(any());
    verify(wfHelper, never()).transitionToReview(any());
  }

  @Test
  void submitForReviewAllPages_transitionsToReview() throws Exception {
    PSPathItem pageA = pathItem(PAGE_A, "home", "percPage");

    when(pathService.find(ROOT)).thenReturn(pathItem("folder-root", "folder", "Folder"));
    when(pathService.findChildren(ROOT)).thenReturn(List.of(pageA));
    when(wfHelper.isArchived(PAGE_A)).thenReturn(false);

    int count = adaptor.submitForReviewAllPages(BASE, ROOT);

    assertEquals(1, count);
    verify(itemWorkflowService).checkIn(PAGE_A);
    @SuppressWarnings("unchecked")
    ArgumentCaptor<Set<String>> captor = ArgumentCaptor.forClass(Set.class);
    verify(wfHelper).transitionToReview(captor.capture());
    assertEquals(Set.of(PAGE_A), captor.getValue());
    verify(wfHelper, never()).transitionToPending(any());
    verify(wfHelper, never()).transitionToArchive(any());
  }

  @Test
  void approveAllPages_missingPathReturnsZeroWithoutTransitions() throws Exception {
    when(pathService.find(ROOT)).thenReturn(null);

    int count = adaptor.approveAllPages(BASE, ROOT);

    assertEquals(0, count);
    verify(pathService, never()).findChildren(anyString());
    verify(wfHelper, never()).transitionToPending(any());
    verify(wfHelper, never()).transitionToArchive(any());
    verify(wfHelper, never()).transitionToReview(any());
    verify(itemWorkflowService, never()).checkIn(anyString());
  }

  @Test
  void approveAllPages_nullFolderPathNormalizesToEmptyPath() throws Exception {
    when(pathService.find("")).thenReturn(null);

    int count = adaptor.approveAllPages(BASE, null);

    assertEquals(0, count);
    verify(pathService).find("");
    verify(pathService, never()).findChildren(anyString());
  }
}
