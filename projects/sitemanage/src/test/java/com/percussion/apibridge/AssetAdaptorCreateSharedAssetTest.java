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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.data.PSAsset;
import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.redirect.service.IPSRedirectService;
import com.percussion.rest.assets.Asset;
import com.percussion.rest.assets.AssetField;
import com.percussion.rest.assets.ImageInfo;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.sitemanage.service.IPSSiteDataService;
import com.percussion.user.service.IPSUserService;
import com.percussion.util.PSPurgableTempFile;
import com.percussion.widgets.image.services.ImageCacheManager;
import com.percussion.widgets.image.services.ImageResizeManager;
import java.net.URI;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

@Tag("UnitTest")
class AssetAdaptorCreateSharedAssetTest {

  @Test
  void createSharedAsset_initializesDefaultWorkflowIdBeforeSave() throws Exception {
    IPSAssetDao assetDao = mock(IPSAssetDao.class);
    IPSWorkflowService workflowService = mock(IPSWorkflowService.class);
    IPSWorkflowHelper workflowHelper = mock(IPSWorkflowHelper.class);
    IPSAssetService assetService = mock(IPSAssetService.class);
    IPSUserService userService = mock(IPSUserService.class);
    IPSItemWorkflowService itemWorkflowService = mock(IPSItemWorkflowService.class);
    IPSIdMapper idMapper = mock(IPSIdMapper.class);

    when(workflowService.getDefaultWorkflowId())
        .thenReturn(new PSGuid(PSTypeEnum.WORKFLOW, 5));
    IllegalStateException stopBeforePersist = new IllegalStateException("stop before persist");
    when(assetService.validate(any(PSAsset.class))).thenThrow(stopBeforePersist);

    AssetAdaptor adaptor =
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

    Asset body = new Asset();
    body.setName("myAsset");
    body.setType("percSimpleTextAsset");
    body.setFolderPath("/Assets/myfolder");
    body.getFields().add(new AssetField("text", "hello"));

    IllegalStateException thrown =
        assertThrows(
            IllegalStateException.class,
            () ->
                adaptor.createSharedAsset(
                    URI.create("http://localhost/rest"), "/Assets/myfolder/myAsset", body));

    assertEquals(stopBeforePersist, thrown);
    ArgumentCaptor<PSAsset> assetCaptor = ArgumentCaptor.forClass(PSAsset.class);
    verify(assetService).validate(assetCaptor.capture());
    assertEquals("5", assetCaptor.getValue().getFields().get("sys_workflowid"));
    verify(assetDao, never()).save(any());
  }

  private static AssetAdaptor adaptorWith(
      IPSAssetDao assetDao, IPSAssetService assetService, IPSItemWorkflowService itemWorkflowService)
      throws Exception {
    IPSWorkflowService workflowService = mock(IPSWorkflowService.class);
    return new AssetAdaptor(
        assetDao,
        workflowService,
        mock(IPSWorkflowHelper.class),
        assetService,
        mock(IPSUserService.class),
        itemWorkflowService,
        mock(IPSIdMapper.class),
        mock(ImageCacheManager.class),
        mock(ImageResizeManager.class),
        mock(IPSRedirectService.class),
        mock(IPSSiteDataService.class));
  }

  @Test
  void createSharedAsset_binaryFileAsset_addsPlaceholderFieldsBeforeValidate() throws Exception {
    IPSAssetDao assetDao = mock(IPSAssetDao.class);
    IPSAssetService assetService = mock(IPSAssetService.class);
    IllegalStateException stopBeforePersist = new IllegalStateException("stop before persist");
    when(assetService.validate(any(PSAsset.class))).thenThrow(stopBeforePersist);
    AssetAdaptor adaptor =
        adaptorWith(assetDao, assetService, mock(IPSItemWorkflowService.class));

    Asset body = new Asset();
    body.setName("report.txt");
    body.setType("percFileAsset");
    body.setFolderPath("/Assets/files");

    IllegalStateException thrown =
        assertThrows(
            IllegalStateException.class,
            () ->
                adaptor.createSharedAsset(
                    URI.create("http://localhost/rest"), "/Assets/files/report.txt", body));

    assertEquals(stopBeforePersist, thrown);
    ArgumentCaptor<PSAsset> assetCaptor = ArgumentCaptor.forClass(PSAsset.class);
    verify(assetService).validate(assetCaptor.capture());
    Object attachment = assetCaptor.getValue().getFields().get("item_file_attachment");
    assertTrue(attachment instanceof PSPurgableTempFile);
    assertTrue(((PSPurgableTempFile) attachment).length() > 0);
    assertEquals("report.txt", assetCaptor.getValue().getFields().get("filename"));
    assertEquals(
        "image/gif", assetCaptor.getValue().getFields().get("item_file_attachment_type"));
    assertEquals(
        "report.txt", assetCaptor.getValue().getFields().get("item_file_attachment_filename"));
    assertEquals("report.txt", assetCaptor.getValue().getFields().get("displaytitle"));
    verify(assetDao, never()).save(any());
  }

  @Test
  void createSharedAsset_binaryAssetWithDisplayTitle_doesNotDuplicateDisplayTitle()
      throws Exception {
    IPSAssetDao assetDao = mock(IPSAssetDao.class);
    IPSAssetService assetService = mock(IPSAssetService.class);
    when(assetService.validate(any(PSAsset.class)))
        .thenThrow(new IllegalStateException("stop before persist"));
    AssetAdaptor adaptor =
        adaptorWith(assetDao, assetService, mock(IPSItemWorkflowService.class));

    Asset body = new Asset();
    body.setName("report.txt");
    body.setType("percFileAsset");
    body.setFolderPath("/Assets/files");
    body.getFields().add(new AssetField("DISPLAYTITLE", "Existing Title"));

    assertThrows(
        IllegalStateException.class,
        () ->
            adaptor.createSharedAsset(
                    URI.create("http://localhost/rest"), "/Assets/files/report.txt", body));

    long displayTitleCount =
        body.getFields().stream()
            .filter(field -> "displaytitle".equalsIgnoreCase(field.getName()))
            .count();
    assertEquals(1, displayTitleCount);
    ArgumentCaptor<PSAsset> assetCaptor = ArgumentCaptor.forClass(PSAsset.class);
    verify(assetService).validate(assetCaptor.capture());
    assertEquals("Existing Title", assetCaptor.getValue().getFields().get("DISPLAYTITLE"));
  }

  @Test
  void createSharedAsset_imageAssetWithThumbnail_appliesDimensionsAndResaves() throws Exception {
    IPSAssetDao assetDao = mock(IPSAssetDao.class);
    IPSAssetService assetService = mock(IPSAssetService.class);
    IPSItemWorkflowService itemWorkflowService = mock(IPSItemWorkflowService.class);
    when(assetDao.save(any(PSAsset.class)))
        .thenAnswer(invocation -> invocation.getArgument(0, PSAsset.class));
    IllegalStateException stopAfterThumbnail =
        new IllegalStateException("stop after thumbnail");
    when(itemWorkflowService.isCheckedOutToCurrentUser(any())).thenThrow(stopAfterThumbnail);
    AssetAdaptor adaptor = adaptorWith(assetDao, assetService, itemWorkflowService);

    Asset body = new Asset();
    body.setName("photo.gif");
    body.setType("percImageAsset");
    body.setFolderPath("/Assets/images");
    ImageInfo thumb = new ImageInfo();
    thumb.setWidth(7);
    thumb.setHeight(9);
    body.setThumbnail(thumb);

    IllegalStateException thrown =
        assertThrows(
            IllegalStateException.class,
            () ->
                adaptor.createSharedAsset(
                    URI.create("http://localhost/rest"), "/Assets/images/photo.gif", body));

    assertEquals(stopAfterThumbnail, thrown);
    ArgumentCaptor<PSAsset> assetCaptor = ArgumentCaptor.forClass(PSAsset.class);
    verify(assetDao, times(2)).save(assetCaptor.capture());
    PSAsset saved = assetCaptor.getValue();
    assertEquals(7, saved.getFields().get("img2_width"));
    assertEquals(9, saved.getFields().get("img2_height"));
  }
}
