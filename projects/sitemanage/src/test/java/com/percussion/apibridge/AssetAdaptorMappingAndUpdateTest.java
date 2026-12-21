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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.data.PSAsset;
import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.itemmanagement.data.PSItemStateTransition;
import com.percussion.itemmanagement.data.PSItemUserInfo;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pathmanagement.data.PSMoveFolderItem;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.redirect.service.IPSRedirectService;
import com.percussion.rest.assets.Asset;
import com.percussion.rest.assets.AssetField;
import com.percussion.rest.errors.BackendException;
import com.percussion.rest.pages.WorkflowInfo;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.share.dao.PSDateUtils;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.sitemanage.service.IPSSiteDataService;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.util.PSPurgableTempFile;
import com.percussion.widgets.image.services.ImageCacheManager;
import com.percussion.widgets.image.services.ImageResizeManager;
import java.net.URI;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.MockedStatic;

/**
 * Characterization tests pinning the behavior of {@link AssetAdaptor#psAssetToAsset} and {@link
 * AssetAdaptor#updateSharedAsset} from their complexity decomposition (issue #8796), including
 * the corrected {@code moveAssetToRequestedFolder} normalization (issue #8807).
 */
@Tag("UnitTest")
class AssetAdaptorMappingAndUpdateTest {

  private static final URI BASE = URI.create("http://localhost/rest");
  private static final String ASSET_ID = "1-101-100";
  private static final int CONTENT_ID = 42;

  @TempDir private Path tempDir;

  private IPSAssetDao assetDao;
  private IPSAssetService assetService;
  private IPSWorkflowHelper workflowHelper;
  private IPSItemWorkflowService itemWorkflowService;
  private IPSIdMapper idMapper;
  private IPSPathService pathService;
  private PSState workflowState;
  private PSItemStateTransition transitions;
  private String[] currentTransitionState;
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
    idMapper = mock(IPSIdMapper.class);
    pathService = mock(IPSPathService.class);

    PSCurrentUser admin = new PSCurrentUser();
    admin.setName("admin1");
    when(userService.getCurrentUser()).thenReturn(admin);
    when(userService.isAdminUser("admin1")).thenReturn(true);

    PSComponentSummary summary = mock(PSComponentSummary.class);
    when(summary.getCheckoutUserName()).thenReturn("admin1");
    when(workflowHelper.getComponentSummary(anyString())).thenReturn(summary);
    when(idMapper.getContentId(ASSET_ID)).thenReturn(CONTENT_ID);

    workflowState = mock(PSState.class);
    when(workflowState.getName()).thenReturn("Draft");
    PSWorkflow workflow = mock(PSWorkflow.class);
    when(workflow.getName()).thenReturn("Default");
    when(workflow.findState(any())).thenReturn(workflowState);
    when(workflowService.loadWorkflow(any())).thenReturn(workflow);

    currentTransitionState = new String[] {"Draft"};
    transitions = mock(PSItemStateTransition.class);
    when(transitions.getStateName()).thenAnswer(invocation -> currentTransitionState[0]);
    when(transitions.getTransitionTriggers()).thenReturn(new ArrayList<>());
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

  private static PSAsset storedAsset(String id, String name, String type, String internalFolder) {
    PSAsset asset = new PSAsset();
    asset.setId(id);
    asset.setName(name);
    asset.setType(type);
    asset.setFolderPaths(new ArrayList<>(List.of(internalFolder)));
    asset.getFields().put("sys_workflowid", "5");
    asset.getFields().put("sys_contentstateid", "7");
    asset.getFields().put("sys_contentlastmodifieddate", "2026-01-15 10:30:00.0");
    asset.getFields().put("sys_contentcreateddate", "2026-01-15 10:30:00.0");
    asset.getFields().put("jcr:isCheckedOut", "false");
    return asset;
  }

  private static PSAsset fileAsset(String id, String name, String internalFolder) {
    return storedAsset(id, name, "percFileAsset", internalFolder);
  }

  private static AssetField fieldNamed(Asset asset, String name) {
    return asset.getFields().stream()
        .filter(field -> name.equals(field.getName()))
        .findFirst()
        .orElse(null);
  }

  // ---------------------------------------------------------------------------------------
  // psAssetToAsset mapping (exercised through getSharedAsset)
  // ---------------------------------------------------------------------------------------

  @Test
  void getSharedAsset_fileAsset_mapsDatesWorkflowFolderFileAndGenericFields() throws Exception {
    PSAsset stored = fileAsset(ASSET_ID, "report.txt", "//Assets/folder");
    stored.getFields().put("item_file_attachment_filename", "report.txt");
    stored.getFields().put("item_file_attachment_size", "2048");
    stored.getFields().put("item_file_attachment_type", "application/pdf");
    stored.getFields().put("item_file_attachment_ext", "pdf");
    stored.getFields().put("displaytitle", "Quarterly Report");
    stored.getFields().put("text", "hello");
    stored.getFields().put("emptycustom", null);
    stored.getFields().put("jcr:ignored", "x");
    stored.getFields().put("sys_ignored", "x");
    stored.getFields().put("img_ignored", "x");
    stored.getFields().put("img2_ignored", "x");
    stored.getFields().put("item_file_attachment_ignored", "x");
    stored.getFields().put("usage", "ignored-local-handled");
    when(assetDao.find(ASSET_ID)).thenReturn(stored);

    Asset result = adaptor.getSharedAsset(BASE, ASSET_ID);

    assertEquals(ASSET_ID, result.getId());
    assertEquals("report.txt", result.getName());
    assertEquals("percFileAsset", result.getType());
    assertEquals("Assets/folder", result.getFolderPath());
    assertEquals(
        PSDateUtils.parseSystemDateString("2026-01-15 10:30:00.0"), result.getLastModifiedDate());
    assertEquals(
        PSDateUtils.parseSystemDateString("2026-01-15 10:30:00.0"), result.getCreatedDate());

    WorkflowInfo workflow = result.getWorkflow();
    assertNotNull(workflow);
    assertEquals("Default", workflow.getName());
    assertEquals("Draft", workflow.getState());
    assertEquals(Boolean.FALSE, workflow.getCheckedOut());
    assertEquals("admin1", workflow.getCheckedOutUser());

    assertNotNull(result.getFile());
    assertEquals("report.txt", result.getFile().getFilename());
    assertEquals(2048L, result.getFile().getSize());
    assertEquals("application/pdf", result.getFile().getType());
    assertEquals("pdf", result.getFile().getExtension());

    assertEquals("Quarterly Report", fieldNamed(result, "displaytitle").getValue());
    assertEquals("hello", fieldNamed(result, "text").getValue());
    assertNotNull(fieldNamed(result, "emptycustom"));
    assertNull(fieldNamed(result, "emptycustom").getValue());
    assertNull(fieldNamed(result, "jcr:ignored"));
    assertNull(fieldNamed(result, "sys_ignored"));
    assertNull(fieldNamed(result, "img_ignored"));
    assertNull(fieldNamed(result, "img2_ignored"));
    assertNull(fieldNamed(result, "item_file_attachment_ignored"));
    assertNull(fieldNamed(result, "usage"));
    assertNull(fieldNamed(result, "item_file_attachment_filename"));
  }

  @Test
  void getSharedAsset_fileAssetWithoutOptionalFileFields_keepsEmptyFileInfo() throws Exception {
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "plain.bin", "//Assets/folder"));

    Asset result = adaptor.getSharedAsset(BASE, ASSET_ID);

    assertNotNull(result.getFile());
    assertNull(result.getFile().getFilename());
    assertNull(result.getFile().getExtension());
    assertNull(result.getFile().getType());
    assertEquals(0L, result.getFile().getSize());
    assertNull(result.getImage());
    assertNull(result.getThumbnail());
  }

  @Test
  void getSharedAsset_imageAsset_mapsImageAndThumbnailAndDropsReservedFields()
      throws Exception {
    PSAsset stored =
        storedAsset(
            ASSET_ID, "photo.png", "percImageAsset", "//Folders/$System$/Assets/pics");
    Map<String, Object> fields = stored.getFields();
    fields.put("img_filename", "photo.png");
    fields.put("img_ext", "png");
    fields.put("img_type", "image/png");
    fields.put("img_width", "640");
    fields.put("img_height", "480");
    fields.put("img_size", "12345");
    fields.put("thumbprefix", "thumb_");
    fields.put("filename", "photo.png");
    fields.put("img2_ext", "png");
    fields.put("img2_type", "image/png");
    fields.put("img2_width", "64");
    fields.put("img2_height", "48");
    fields.put("img2_size", "678");
    fields.put("img", "not-mapped");
    fields.put("displaytitle", "Photo");
    when(assetDao.find(ASSET_ID)).thenReturn(stored);

    Asset result = adaptor.getSharedAsset(BASE, ASSET_ID);

    assertEquals("Assets/pics", result.getFolderPath());
    assertEquals("photo.png", result.getImage().getFilename());
    assertEquals("png", result.getImage().getExtension());
    assertEquals("image/png", result.getImage().getType());
    assertEquals(640, result.getImage().getWidth());
    assertEquals(480, result.getImage().getHeight());
    assertEquals(12345L, result.getImage().getSize());

    assertEquals("thumb_photo.png", result.getThumbnail().getFilename());
    assertEquals("png", result.getThumbnail().getExtension());
    assertEquals("image/png", result.getThumbnail().getType());
    assertEquals(64, result.getThumbnail().getWidth());
    assertEquals(48, result.getThumbnail().getHeight());
    assertEquals(678L, result.getThumbnail().getSize());

    assertEquals("Photo", fieldNamed(result, "displaytitle").getValue());
    // "filename" is not in the reserved prefix/localHandled filter, so it still maps.
    assertEquals("photo.png", fieldNamed(result, "filename").getValue());
    assertNull(fieldNamed(result, "img"));
    assertNull(fieldNamed(result, "thumbprefix"));
    assertNull(fieldNamed(result, "img_ext"));
    assertNull(fieldNamed(result, "img2_ext"));
    assertNull(result.getFile());
  }

  @Test
  void getSharedAsset_imageAssetWithoutImgFilename_leavesImageFilenameNull() throws Exception {
    PSAsset stored = storedAsset(ASSET_ID, "photo.png", "percImageAsset", "//Assets/pics");
    Map<String, Object> fields = stored.getFields();
    fields.put("img_ext", "png");
    fields.put("img_type", "image/png");
    fields.put("img_width", "640");
    fields.put("img_height", "480");
    fields.put("img_size", "12345");
    fields.put("thumbprefix", "thumb_");
    fields.put("filename", "photo.png");
    fields.put("img2_ext", "png");
    fields.put("img2_type", "image/png");
    fields.put("img2_width", "64");
    fields.put("img2_height", "48");
    fields.put("img2_size", "678");
    when(assetDao.find(ASSET_ID)).thenReturn(stored);

    Asset result = adaptor.getSharedAsset(BASE, ASSET_ID);

    assertNull(result.getImage().getFilename());
    assertEquals("png", result.getImage().getExtension());
    assertEquals("thumb_photo.png", result.getThumbnail().getFilename());
  }

  @Test
  void getSharedAsset_multiValuedField_throwsRuntimeException() throws Exception {
    PSAsset stored = fileAsset(ASSET_ID, "report.txt", "//Assets/folder");
    stored.getFields().put("categories", List.of("a", "b"));
    when(assetDao.find(ASSET_ID)).thenReturn(stored);

    RuntimeException thrown =
        assertThrows(RuntimeException.class, () -> adaptor.getSharedAsset(BASE, ASSET_ID));
    assertEquals(
        "Multi-valued asset fields not currently supported in API, field =categories",
        thrown.getMessage());
  }

  @Test
  void getSharedAsset_tempFileField_throwsRuntimeException() throws Exception {
    PSAsset stored = fileAsset(ASSET_ID, "report.txt", "//Assets/folder");
    stored
        .getFields()
        .put("binaryfile", new PSPurgableTempFile("asset8796", ".tmp", tempDir.toFile()));
    when(assetDao.find(ASSET_ID)).thenReturn(stored);

    RuntimeException thrown =
        assertThrows(RuntimeException.class, () -> adaptor.getSharedAsset(BASE, ASSET_ID));
    assertEquals("Found unknown binary field binaryfile in asset", thrown.getMessage());
  }

  @Test
  void getSharedAsset_unknownFieldType_throwsRuntimeException() throws Exception {
    PSAsset stored = fileAsset(ASSET_ID, "report.txt", "//Assets/folder");
    stored.getFields().put("count", Integer.valueOf(7));
    when(assetDao.find(ASSET_ID)).thenReturn(stored);

    RuntimeException thrown =
        assertThrows(RuntimeException.class, () -> adaptor.getSharedAsset(BASE, ASSET_ID));
    assertEquals(
        "Found unknown field type java.lang.Integer field=count", thrown.getMessage());
  }

  // ---------------------------------------------------------------------------------------
  // updateSharedAsset behavior
  // ---------------------------------------------------------------------------------------

  @Test
  void updateSharedAsset_mergesNameFieldsAndLastModifiedAndChecksIn() throws Exception {
    PSAsset current = fileAsset(ASSET_ID, "report.txt", "//Assets/old");
    current.getFields().put("text", "old");
    current.getFields().put("summary", "keep");
    when(assetService.load(ASSET_ID)).thenReturn(current);
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "renamed.txt", "//Assets/old"));
    when(workflowHelper.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);
    when(itemWorkflowService.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);

    Asset body = new Asset();
    body.setName("renamed.txt");
    body.getFields().add(new AssetField("text", "new"));
    body.getFields().add(new AssetField("extra", "added"));

    Asset result = adaptor.updateSharedAsset(BASE, ASSET_ID, body);

    assertEquals(ASSET_ID, result.getId());
    ArgumentCaptor<PSAsset> captor = ArgumentCaptor.forClass(PSAsset.class);
    InOrder order = inOrder(assetDao, itemWorkflowService);
    order.verify(assetDao).save(captor.capture());
    order.verify(itemWorkflowService).checkIn(ASSET_ID);
    PSAsset saved = captor.getValue();
    assertEquals("renamed.txt", saved.getName());
    assertEquals("new", saved.getFields().get("text"));
    assertEquals("added", saved.getFields().get("extra"));
    assertEquals("keep", saved.getFields().get("summary"));
    assertTrue(saved.getFields().get("sys_contentlastmodifieddate") instanceof Date);
    assertEquals(List.of("//Assets/old"), saved.getFolderPaths());
    verify(pathService, never()).addFolder(anyString());
    verify(pathService, never()).moveItem(any());
  }

  @Test
  void updateSharedAsset_transitionsToQuickEditAndForcesCheckoutBeforeSave() throws Exception {
    when(transitions.getTransitionTriggers()).thenReturn(List.of("Quick Edit"));
    doAnswer(
            invocation -> {
              currentTransitionState[0] = "Quick Edit";
              return null;
            })
        .when(itemWorkflowService)
        .transition(ASSET_ID, "Quick Edit");
    when(workflowHelper.isItemInApproveState(CONTENT_ID)).thenReturn(true);
    PSItemUserInfo userInfo = new PSItemUserInfo();
    userInfo.setCurrentUser("admin1");
    when(workflowHelper.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(false);
    when(itemWorkflowService.forceCheckOut(ASSET_ID)).thenReturn(userInfo);
    when(itemWorkflowService.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);
    when(assetService.load(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/old"));
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/old"));

    Asset body = new Asset();
    body.setName("report.txt");
    WorkflowInfo workflow = new WorkflowInfo();
    workflow.setState("Quick Edit");
    body.setWorkflow(workflow);

    adaptor.updateSharedAsset(BASE, ASSET_ID, body);

    verify(workflowHelper).isItemInApproveState(CONTENT_ID);
    InOrder order = inOrder(itemWorkflowService, assetDao);
    order.verify(itemWorkflowService).transition(ASSET_ID, "Quick Edit");
    order.verify(itemWorkflowService).forceCheckOut(ASSET_ID);
    order.verify(assetDao).save(any(PSAsset.class));
    order.verify(itemWorkflowService).checkIn(ASSET_ID);
  }

  @Test
  void updateSharedAsset_usesRequestedWorkflowStateOverLoadedState() throws Exception {
    currentTransitionState[0] = "Live";
    when(assetService.load(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/old"));
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/old"));
    when(workflowHelper.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);
    when(itemWorkflowService.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);

    Asset body = new Asset();
    body.setName("report.txt");
    WorkflowInfo workflow = new WorkflowInfo();
    workflow.setState("Live");
    body.setWorkflow(workflow);

    adaptor.updateSharedAsset(BASE, ASSET_ID, body);

    verify(itemWorkflowService, never()).transition(anyString(), anyString());
  }

  @Test
  void updateSharedAsset_blankWorkflowStateKeepsLoadedState() throws Exception {
    currentTransitionState[0] = "Draft";
    when(assetService.load(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/old"));
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/old"));
    when(workflowHelper.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);
    when(itemWorkflowService.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);

    Asset body = new Asset();
    body.setName("report.txt");
    WorkflowInfo workflow = new WorkflowInfo();
    workflow.setState("   ");
    body.setWorkflow(workflow);

    adaptor.updateSharedAsset(BASE, ASSET_ID, body);

    verify(itemWorkflowService, never()).transition(anyString(), anyString());
  }

  @Test
  void updateSharedAsset_skipsCheckInWhenNotCheckedOutToCurrentUser() throws Exception {
    when(assetService.load(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/old"));
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/old"));
    when(workflowHelper.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);
    when(itemWorkflowService.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(false);

    Asset body = new Asset();
    body.setName("report.txt");

    adaptor.updateSharedAsset(BASE, ASSET_ID, body);

    verify(itemWorkflowService, never()).forceCheckOut(anyString());
    verify(itemWorkflowService, never()).checkIn(anyString());
  }

  @Test
  void updateSharedAsset_blankBodyNameKeepsStoredName() throws Exception {
    when(assetService.load(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/old"));
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/old"));
    when(workflowHelper.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);
    when(itemWorkflowService.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);

    Asset body = new Asset();
    body.setName("   ");

    adaptor.updateSharedAsset(BASE, ASSET_ID, body);

    ArgumentCaptor<PSAsset> captor = ArgumentCaptor.forClass(PSAsset.class);
    verify(assetDao).save(captor.capture());
    assertEquals("report.txt", captor.getValue().getName());
  }

  @Test
  void updateSharedAsset_differentFolder_movesAssetAndNormalizesPaths() throws Exception {
    when(assetService.load(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/old"));
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/new"));
    when(workflowHelper.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);
    when(itemWorkflowService.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);

    Asset body = new Asset();
    body.setName("report.txt");
    body.setFolderPath("/Assets/new/");

    adaptor.updateSharedAsset(BASE, ASSET_ID, body);

    assertEquals("/Assets/new", body.getFolderPath());
    verify(pathService).addFolder("/Assets/new/");
    ArgumentCaptor<PSMoveFolderItem> move = ArgumentCaptor.forClass(PSMoveFolderItem.class);
    verify(pathService).moveItem(move.capture());
    assertEquals("/Assets/old/report.txt", move.getValue().getItemPath());
    assertEquals("/Assets/new/", move.getValue().getTargetFolderPath());
    ArgumentCaptor<PSAsset> saved = ArgumentCaptor.forClass(PSAsset.class);
    verify(assetDao).save(saved.capture());
    assertEquals(List.of("////Folders/$System$/Assets/new"), saved.getValue().getFolderPaths());
  }

  @Test
  void updateSharedAsset_sameFolderIgnoringCase_doesNotMove() throws Exception {
    when(assetService.load(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/Old"));
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/Old"));
    when(workflowHelper.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);
    when(itemWorkflowService.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);

    Asset body = new Asset();
    body.setName("report.txt");
    body.setFolderPath("/assets/old/");

    adaptor.updateSharedAsset(BASE, ASSET_ID, body);

    assertEquals("/assets/old", body.getFolderPath());
    verify(pathService, never()).addFolder(anyString());
    verify(pathService, never()).moveItem(any());
    ArgumentCaptor<PSAsset> saved = ArgumentCaptor.forClass(PSAsset.class);
    verify(assetDao).save(saved.capture());
    assertEquals(List.of("//Assets/Old"), saved.getValue().getFolderPaths());
  }

  @Test
  void updateSharedAsset_folderWithoutLeadingSlash_normalizesLocalAndDtoForMove()
      throws Exception {
    when(assetService.load(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/old"));
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "Assets/new"));
    when(workflowHelper.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);
    when(itemWorkflowService.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);

    Asset body = new Asset();
    body.setName("report.txt");
    body.setFolderPath("Assets/new");

    adaptor.updateSharedAsset(BASE, ASSET_ID, body);

    assertEquals("/Assets/new", body.getFolderPath());
    verify(pathService).addFolder("/Assets/new/");
    ArgumentCaptor<PSMoveFolderItem> move = ArgumentCaptor.forClass(PSMoveFolderItem.class);
    verify(pathService).moveItem(move.capture());
    assertEquals("/Assets/old/report.txt", move.getValue().getItemPath());
    assertEquals("/Assets/new/", move.getValue().getTargetFolderPath());
    ArgumentCaptor<PSAsset> saved = ArgumentCaptor.forClass(PSAsset.class);
    verify(assetDao).save(saved.capture());
    assertEquals(List.of("////Folders/$System$/Assets/new"), saved.getValue().getFolderPaths());
  }

  @Test
  void updateSharedAsset_folderWithoutLeadingSlashMatchingCurrent_doesNotMove()
      throws Exception {
    when(assetService.load(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/old"));
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/old"));
    when(workflowHelper.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);
    when(itemWorkflowService.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);

    Asset body = new Asset();
    body.setName("report.txt");
    body.setFolderPath("Assets/old");

    adaptor.updateSharedAsset(BASE, ASSET_ID, body);

    assertEquals("/Assets/old", body.getFolderPath());
    verify(pathService, never()).addFolder(anyString());
    verify(pathService, never()).moveItem(any());
  }

  @Test
  void updateSharedAsset_doubleSlashFolder_normalizesForMove() throws Exception {
    when(assetService.load(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/old"));
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/new"));
    when(workflowHelper.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);
    when(itemWorkflowService.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);

    Asset body = new Asset();
    body.setName("report.txt");
    body.setFolderPath("//Assets/new");

    adaptor.updateSharedAsset(BASE, ASSET_ID, body);

    assertEquals("/Assets/new", body.getFolderPath());
    verify(pathService).addFolder("/Assets/new/");
    ArgumentCaptor<PSMoveFolderItem> move = ArgumentCaptor.forClass(PSMoveFolderItem.class);
    verify(pathService).moveItem(move.capture());
    assertEquals("/Assets/new/", move.getValue().getTargetFolderPath());
  }

  @Test
  void updateSharedAsset_blankFolder_skipsMoveNormalization() throws Exception {
    when(assetService.load(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/old"));
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/old"));
    when(workflowHelper.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);
    when(itemWorkflowService.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);

    Asset body = new Asset();
    body.setName("report.txt");
    body.setFolderPath("   ");

    adaptor.updateSharedAsset(BASE, ASSET_ID, body);

    assertEquals("   ", body.getFolderPath());
    verify(pathService, never()).addFolder(anyString());
    verify(pathService, never()).moveItem(any());
  }

  @Test
  void updateSharedAsset_trailingSlashOnStoredFolder_stripsTrailingSlashOnly()
      throws Exception {
    when(assetService.load(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//x/"));
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//x/"));
    when(workflowHelper.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);
    when(itemWorkflowService.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);

    Asset body = new Asset();
    body.setName("report.txt");
    body.setFolderPath("/x");

    adaptor.updateSharedAsset(BASE, ASSET_ID, body);

    assertEquals("/x", body.getFolderPath());
    verify(pathService, never()).addFolder(anyString());
    verify(pathService, never()).moveItem(any());
  }

  @Test
  void updateSharedAsset_rootStoredFolder_sameRootFolder_doesNotThrowOrMove()
      throws Exception {
    // Stored "/" yields the length-1 finder path "/" — the previous
    // substring(1, length-1) threw StringIndexOutOfBoundsException (#8807).
    when(assetService.load(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "/"));
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "/"));
    when(workflowHelper.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);
    when(itemWorkflowService.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);

    Asset body = new Asset();
    body.setName("report.txt");
    body.setFolderPath("/");

    adaptor.updateSharedAsset(BASE, ASSET_ID, body);

    assertEquals("/", body.getFolderPath());
    verify(pathService, never()).addFolder(anyString());
    verify(pathService, never()).moveItem(any());
  }

  @Test
  void updateSharedAsset_rootStoredFolder_differentFolder_movesFromRoot() throws Exception {
    when(assetService.load(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "/"));
    when(assetDao.find(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/new"));
    when(workflowHelper.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);
    when(itemWorkflowService.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);

    Asset body = new Asset();
    body.setName("report.txt");
    body.setFolderPath("/Assets/new");

    adaptor.updateSharedAsset(BASE, ASSET_ID, body);

    verify(pathService).addFolder("/Assets/new/");
    ArgumentCaptor<PSMoveFolderItem> move = ArgumentCaptor.forClass(PSMoveFolderItem.class);
    verify(pathService).moveItem(move.capture());
    assertEquals("//report.txt", move.getValue().getItemPath());
    assertEquals("/Assets/new/", move.getValue().getTargetFolderPath());
    ArgumentCaptor<PSAsset> saved = ArgumentCaptor.forClass(PSAsset.class);
    verify(assetDao).save(saved.capture());
    assertEquals(List.of("////Folders/$System$/Assets/new"), saved.getValue().getFolderPaths());
  }

  @Test
  void updateSharedAsset_wrapsDataServiceFailureInBackendException() throws Exception {
    when(assetService.load(ASSET_ID)).thenThrow(new PSDataServiceException("load failed"));

    Asset body = new Asset();
    body.setName("report.txt");

    BackendException thrown =
        assertThrows(BackendException.class, () -> adaptor.updateSharedAsset(BASE, ASSET_ID, body));
    assertTrue(thrown.getCause() instanceof PSDataServiceException);
  }

  @Test
  void updateSharedAsset_wrapsPathServiceFailureInBackendException() throws Exception {
    when(assetService.load(ASSET_ID)).thenReturn(fileAsset(ASSET_ID, "report.txt", "//Assets/old"));
    when(workflowHelper.isCheckedOutToCurrentUser(ASSET_ID)).thenReturn(true);
    when(pathService.addFolder("/Assets/new/"))
        .thenThrow(new IPSPathService.PSPathServiceException("addFolder failed"));

    Asset body = new Asset();
    body.setName("report.txt");
    body.setFolderPath("/Assets/new/");

    BackendException thrown =
        assertThrows(BackendException.class, () -> adaptor.updateSharedAsset(BASE, ASSET_ID, body));
    assertTrue(thrown.getCause() instanceof IPSPathService.PSPathServiceException);
  }
}
