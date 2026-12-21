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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.data.PSAsset;
import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.itemmanagement.data.PSItemStateTransition;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pathmanagement.data.PSMoveFolderItem;
import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.redirect.service.IPSRedirectService;
import com.percussion.rest.assets.Asset;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.sitemanage.service.IPSSiteDataService;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.util.PSPurgableTempFile;
import com.percussion.widgets.image.services.ImageCacheManager;
import com.percussion.widgets.image.services.ImageResizeManager;
import jakarta.ws.rs.core.StreamingOutput;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;

/**
 * Behavioral proof for the CMS logical-path joins in {@link AssetAdaptor} adjudicated in issue
 * #8758. Every path handed to {@link IPSPathService} is a CMS repository (finder-form) path, never
 * an OS filesystem path, so the '/' joins are intentional and must remain unchanged.
 */
@Tag("UnitTest")
class AssetAdaptorLogicalPathsTest {

  private static final URI BASE = URI.create("http://localhost/rest");
  private static final String ASSET_ID = "1-101-100";
  private static final String CHILD_A = "1-101-201";
  private static final String CHILD_B = "1-101-202";

  @TempDir private Path tempDir;

  private IPSAssetDao assetDao;
  private IPSAssetService assetService;
  private IPSWorkflowHelper workflowHelper;
  private IPSItemWorkflowService itemWorkflowService;
  private IPSPathService pathService;
  private AssetAdaptor adaptor;
  private MockedStatic<PSGuidManagerLocator> guidManagerLocator;

  @BeforeEach
  void setUp() throws Exception {
    assetDao = mock(IPSAssetDao.class);
    IPSWorkflowService workflowService = mock(IPSWorkflowService.class);
    workflowHelper = mock(IPSWorkflowHelper.class);
    assetService = mock(IPSAssetService.class);
    IPSUserService userService = mock(IPSUserService.class);
    itemWorkflowService = mock(IPSItemWorkflowService.class);
    IPSIdMapper idMapper = mock(IPSIdMapper.class);
    pathService = mock(IPSPathService.class);

    PSCurrentUser admin = new PSCurrentUser();
    admin.setName("admin1");
    when(userService.getCurrentUser()).thenReturn(admin);
    when(userService.isAdminUser("admin1")).thenReturn(true);

    PSComponentSummary summary = mock(PSComponentSummary.class);
    when(summary.getCheckoutUserName()).thenReturn("admin1");
    when(workflowHelper.getComponentSummary(anyString())).thenReturn(summary);

    PSState state = mock(PSState.class);
    when(state.getName()).thenReturn("Draft");
    PSWorkflow workflow = mock(PSWorkflow.class);
    when(workflow.getName()).thenReturn("Default");
    when(workflow.findState(any())).thenReturn(state);
    when(workflowService.loadWorkflow(any())).thenReturn(workflow);

    PSItemStateTransition transitions = mock(PSItemStateTransition.class);
    when(transitions.getStateName()).thenReturn("Draft");
    when(itemWorkflowService.getTransitions(anyString())).thenReturn(transitions);

    adaptor =
        new AssetAdaptor(
            assetDao,
            workflowService,
            workflowHelper,
            assetService,
            userService,
            itemWorkflowService,
            idMapper,
            mock(ImageCacheManager.class),
            mock(ImageResizeManager.class),
            mock(IPSRedirectService.class),
            mock(IPSSiteDataService.class));
    adaptor.setPathService(pathService);

    // getWorkflowInfo (via psAssetToAsset) resolves GUIDs through the static locator,
    // which needs a Spring context; stub it with real PSGuid values (same pattern as
    // TemplateAdaptorFilterTest).
    IPSGuidManager guidManager = mock(IPSGuidManager.class);
    when(guidManager.makeGuid(anyLong(), any(PSTypeEnum.class)))
        .thenAnswer(
            invocation ->
                new PSGuid(invocation.getArgument(1), invocation.getArgument(0, Long.class)));
    guidManagerLocator = mockStatic(PSGuidManagerLocator.class);
    guidManagerLocator.when(PSGuidManagerLocator::getGuidMgr).thenReturn(guidManager);
  }

  @AfterEach
  void tearDown() {
    if (guidManagerLocator != null) {
      guidManagerLocator.close();
    }
  }

  private static PSAsset fileAsset(String id, String name, String internalFolderPath) {
    PSAsset asset = new PSAsset();
    asset.setId(id);
    asset.setName(name);
    asset.setType("percFileAsset");
    asset.setFolderPaths(new ArrayList<>(List.of(internalFolderPath)));
    asset.getFields().put("sys_workflowid", "5");
    asset.getFields().put("sys_contentstateid", "7");
    asset.getFields().put("sys_contentlastmodifieddate", "2026-01-15 10:30:00.0");
    asset.getFields().put("sys_contentcreateddate", "2026-01-15 10:30:00.0");
    asset.getFields().put("jcr:isCheckedOut", "false");
    return asset;
  }

  private static PSPathItem pathItem(String id, String name, String type) {
    PSPathItem item = new PSPathItem();
    item.setId(id);
    item.setName(name);
    item.setType(type);
    return item;
  }

  private PSPurgableTempFile tempFileWithContent(String content) throws Exception {
    PSPurgableTempFile file =
        new PSPurgableTempFile("asset8758", ".tmp", tempDir.toFile());
    Files.writeString(file.toPath(), content);
    return file;
  }

  @Test
  void getSharedAssetByPath_joinsFolderAndFilenameAsCmsLogicalPath() throws Exception {
    when(pathService.find("/Assets/folder/report.txt"))
        .thenReturn(pathItem(ASSET_ID, "report.txt", "percFileAsset"));
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/folder"));

    Asset result = adaptor.getSharedAssetByPath(BASE, "/Assets/folder/report.txt");

    assertEquals(ASSET_ID, result.getId());
    assertEquals("report.txt", result.getName());
    verify(pathService).find("/Assets/folder/report.txt");
  }

  @Test
  void getSharedAssetByPath_stripsThumbPrefixBeforeLogicalLookup() throws Exception {
    when(pathService.find("/Assets/folder/report.txt"))
        .thenReturn(pathItem(ASSET_ID, "report.txt", "percFileAsset"));
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/folder"));

    Asset result = adaptor.getSharedAssetByPath(BASE, "/Assets/folder/thumb_report.txt");

    assertEquals(ASSET_ID, result.getId());
    verify(pathService).find("/Assets/folder/report.txt");
    verify(pathService, never()).find("/Assets/folder/thumb_report.txt");
  }

  @Test
  void getBinary_joinsFolderAndFilenameAsCmsLogicalPath() throws Exception {
    PSAsset asset = fileAsset(ASSET_ID, "report.txt", "//Assets/folder");
    asset.getFields().put("item_file_attachment", tempFileWithContent("hello"));
    when(pathService.find("/Assets/folder/report.txt"))
        .thenReturn(pathItem(ASSET_ID, "report.txt", "percFileAsset"));
    when(assetDao.find(ASSET_ID)).thenReturn(asset);

    StreamingOutput out = adaptor.getBinary("/Assets/folder/report.txt");

    assertNotNull(out);
    verify(pathService).find("/Assets/folder/report.txt");
  }

  @Test
  void getBinary_stripsThumbPrefixBeforeLogicalLookup() throws Exception {
    PSAsset asset = new PSAsset();
    asset.setId(ASSET_ID);
    asset.setName("report.txt");
    asset.setType("percImageAsset");
    asset.getFields().put("img2", tempFileWithContent("thumb-bytes"));
    when(pathService.find("/Assets/folder/report.txt"))
        .thenReturn(pathItem(ASSET_ID, "report.txt", "percImageAsset"));
    when(assetDao.find(ASSET_ID)).thenReturn(asset);

    StreamingOutput out = adaptor.getBinary("/Assets/folder/thumb_report.txt");

    assertNotNull(out);
    verify(pathService).find("/Assets/folder/report.txt");
    verify(pathService, never()).find("/Assets/folder/thumb_report.txt");
  }

  @Test
  void updateSharedAsset_moveItemUsesCmsLogicalItemAndTargetPaths() throws Exception {
    PSAsset old = fileAsset(ASSET_ID, "report.txt", "//Assets/old");
    when(assetService.load(ASSET_ID)).thenReturn(old);
    // Fresh instance for the final getSharedAsset read-back (String-typed system dates).
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/new"));
    when(workflowHelper.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);
    when(itemWorkflowService.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);

    Asset body = new Asset();
    body.setName("report.txt");
    body.setFolderPath("/Assets/new/");

    Asset result = adaptor.updateSharedAsset(BASE, ASSET_ID, body);

    assertEquals(ASSET_ID, result.getId());
    verify(pathService).addFolder("/Assets/new/");
    ArgumentCaptor<PSMoveFolderItem> captor = ArgumentCaptor.forClass(PSMoveFolderItem.class);
    verify(pathService).moveItem(captor.capture());
    assertEquals("/Assets/old/report.txt", captor.getValue().getItemPath());
    assertEquals("/Assets/new/", captor.getValue().getTargetFolderPath());
    verify(itemWorkflowService).checkIn(ASSET_ID);
  }

  @Test
  void archiveAllAsets_trimsTrailingSlashAndRecursesWithCmsLogicalJoins() throws Exception {
    PSPathItem folderChild = pathItem("folder-sub", "sub", "Folder");
    PSPathItem assetChildA = pathItem(CHILD_A, "a.txt", "percFileAsset");
    PSPathItem assetChildB = pathItem(CHILD_B, "b.txt", "percFileAsset");

    when(pathService.find("/Assets/folder"))
        .thenReturn(pathItem("folder-root", "folder", "Folder"));
    when(pathService.find("/Assets/folder/sub")).thenReturn(folderChild);
    when(pathService.findChildren("/Assets/folder")).thenReturn(List.of(folderChild, assetChildA));
    when(pathService.findChildren("/Assets/folder/sub")).thenReturn(List.of(assetChildB));
    when(workflowHelper.isAsset(CHILD_A)).thenReturn(true);
    when(workflowHelper.isAsset(CHILD_B)).thenReturn(true);
    when(workflowHelper.isArchived(CHILD_A)).thenReturn(false);
    when(workflowHelper.isArchived(CHILD_B)).thenReturn(false);

    int count = adaptor.archiveAllAsets(BASE, "/Assets/folder/");

    assertEquals(2, count);
    // Trailing slash of the CMS logical folder path is trimmed before lookup.
    verify(pathService).find("/Assets/folder");
    verify(pathService, never()).find("/Assets/folder/");
    // Recursion joins parent and child name with the CMS logical separator.
    verify(pathService).find("/Assets/folder/sub");
    verify(itemWorkflowService).checkIn(CHILD_A);
    verify(itemWorkflowService).checkIn(CHILD_B);
    verify(workflowHelper, times(2)).transitionToArchive(any());
  }

  @Test
  void archiveAllAsets_assetBeforeSubfolder_countsEachAssetOnce() throws Exception {
    String assetAfterId = "1-101-205";
    PSPathItem assetBefore = pathItem(CHILD_A, "a.txt", "percFileAsset");
    PSPathItem subFolder = pathItem("folder-sub", "sub", "Folder");
    PSPathItem nestedAsset = pathItem(CHILD_B, "b.txt", "percFileAsset");
    PSPathItem assetAfter = pathItem(assetAfterId, "c.txt", "percFileAsset");

    when(pathService.find("/Assets/folder"))
        .thenReturn(pathItem("folder-root", "folder", "Folder"));
    when(pathService.find("/Assets/folder/sub")).thenReturn(subFolder);
    when(pathService.findChildren("/Assets/folder"))
        .thenReturn(List.of(assetBefore, subFolder, assetAfter));
    when(pathService.findChildren("/Assets/folder/sub")).thenReturn(List.of(nestedAsset));
    when(workflowHelper.isAsset(CHILD_A)).thenReturn(true);
    when(workflowHelper.isAsset(CHILD_B)).thenReturn(true);
    when(workflowHelper.isAsset(assetAfterId)).thenReturn(true);
    when(workflowHelper.isArchived(CHILD_A)).thenReturn(false);
    when(workflowHelper.isArchived(CHILD_B)).thenReturn(false);
    when(workflowHelper.isArchived(assetAfterId)).thenReturn(false);

    int count = adaptor.archiveAllAsets(BASE, "/Assets/folder/");

    assertEquals(3, count);
    verify(itemWorkflowService).checkIn(CHILD_A);
    verify(itemWorkflowService).checkIn(CHILD_B);
    verify(itemWorkflowService).checkIn(assetAfterId);
  }

  @Test
  void approveAllAssets_nestedFoldersInAnyOrder_countsEachAssetOnce() throws Exception {
    String deepAssetId = "1-101-206";
    PSPathItem assetBefore = pathItem(CHILD_A, "a.txt", "percFileAsset");
    PSPathItem subFolder = pathItem("folder-sub", "sub", "Folder");
    PSPathItem deepFolder = pathItem("folder-deep", "deep", "Folder");
    PSPathItem nestedAsset = pathItem(CHILD_B, "b.txt", "percFileAsset");
    PSPathItem deepAsset = pathItem(deepAssetId, "d.txt", "percFileAsset");

    when(pathService.find("/Assets/folder"))
        .thenReturn(pathItem("folder-root", "folder", "Folder"));
    when(pathService.find("/Assets/folder/sub")).thenReturn(subFolder);
    when(pathService.find("/Assets/folder/sub/deep")).thenReturn(deepFolder);
    when(pathService.findChildren("/Assets/folder")).thenReturn(List.of(assetBefore, subFolder));
    when(pathService.findChildren("/Assets/folder/sub"))
        .thenReturn(List.of(nestedAsset, deepFolder));
    when(pathService.findChildren("/Assets/folder/sub/deep")).thenReturn(List.of(deepAsset));
    when(workflowHelper.isAsset(CHILD_A)).thenReturn(true);
    when(workflowHelper.isAsset(CHILD_B)).thenReturn(true);
    when(workflowHelper.isAsset(deepAssetId)).thenReturn(true);
    when(workflowHelper.isArchived(CHILD_A)).thenReturn(false);
    when(workflowHelper.isArchived(CHILD_B)).thenReturn(false);
    when(workflowHelper.isArchived(deepAssetId)).thenReturn(false);

    int count = adaptor.approveAllAssets(BASE, "/Assets/folder/asset.txt");

    assertEquals(3, count);
    verify(itemWorkflowService).checkIn(CHILD_A);
    verify(itemWorkflowService).checkIn(CHILD_B);
    verify(itemWorkflowService).checkIn(deepAssetId);
    verify(workflowHelper, times(3)).transitionToPending(any());
  }

  @Test
  void submitForReviewAllAsets_trimsTrailingSlashBeforeLogicalLookup() throws Exception {
    PSPathItem assetChildA = pathItem(CHILD_A, "a.txt", "percFileAsset");

    when(pathService.find("/Assets/folder"))
        .thenReturn(pathItem("folder-root", "folder", "Folder"));
    when(pathService.findChildren("/Assets/folder")).thenReturn(List.of(assetChildA));
    when(workflowHelper.isAsset(CHILD_A)).thenReturn(true);
    when(workflowHelper.isArchived(CHILD_A)).thenReturn(false);

    int count = adaptor.submitForReviewAllAsets(BASE, "/Assets/folder/");

    assertEquals(1, count);
    verify(pathService).find("/Assets/folder");
    verify(pathService, never()).find("/Assets/folder/");
    verify(workflowHelper).transitionToReview(any());
  }

  @Test
  void approveAllAssets_skipsArchivedAndNonAssetsAndTransitionsPending() throws Exception {
    String archivedId = "1-101-203";
    String nonAssetId = "1-101-204";
    PSPathItem activeChild = pathItem(CHILD_A, "a.txt", "percFileAsset");
    PSPathItem archivedChild = pathItem(archivedId, "old.txt", "percFileAsset");
    PSPathItem nonAssetChild = pathItem(nonAssetId, "note.txt", "percPageAsset");

    when(pathService.find("/Assets/folder"))
        .thenReturn(pathItem("folder-root", "folder", "Folder"));
    when(pathService.findChildren("/Assets/folder"))
        .thenReturn(List.of(activeChild, archivedChild, nonAssetChild));
    when(workflowHelper.isAsset(CHILD_A)).thenReturn(true);
    when(workflowHelper.isArchived(CHILD_A)).thenReturn(false);
    when(workflowHelper.isAsset(archivedId)).thenReturn(true);
    when(workflowHelper.isArchived(archivedId)).thenReturn(true);
    when(workflowHelper.isAsset(nonAssetId)).thenReturn(false);

    int count = adaptor.approveAllAssets(BASE, "/Assets/folder/asset.txt");

    assertEquals(1, count);
    verify(itemWorkflowService).checkIn(CHILD_A);
    verify(itemWorkflowService, never()).checkIn(archivedId);
    verify(itemWorkflowService, never()).checkIn(nonAssetId);
    // isArchived is short-circuited for non-assets, as before the extraction.
    verify(workflowHelper, never()).isArchived(nonAssetId);
    @SuppressWarnings("unchecked")
    ArgumentCaptor<Set<String>> captor = ArgumentCaptor.forClass(Set.class);
    verify(workflowHelper).transitionToPending(captor.capture());
    assertEquals(Set.of(CHILD_A), captor.getValue());
  }

  @Test
  void approveAllAssets_missingPathItem_returnsZeroAndSkipsTransition() throws Exception {
    when(pathService.find("/Assets/missing")).thenReturn(null);

    int count = adaptor.approveAllAssets(BASE, "/Assets/missing/file.txt");

    assertEquals(0, count);
    verify(pathService, never()).findChildren(anyString());
    verify(workflowHelper, never()).transitionToPending(any());
  }
}
