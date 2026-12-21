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
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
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
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.sitemanage.service.IPSSiteDataService;
import com.percussion.user.service.IPSUserService;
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
}
