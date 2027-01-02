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
package com.percussion.pathmanagement.service;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.design.objectstore.PSRelationshipConfig;
import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.pathmanagement.service.impl.PSDispatchingPathService;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.share.data.IPSItemSummary;
import com.percussion.share.data.PSNoContent;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.ui.service.IPSUiService;
import com.percussion.ui.service.impl.PSCm1ListViewHelper;
import com.percussion.user.service.IPSUserService;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Alternate-target folder restore at the pathmanagement dispatch layer (#9919): a live target
 * folder is required, a destination name-in-use rejects, and a blank target keeps the
 * original-parent restore unchanged.
 */
class PSDispatchingPathServiceRestoreTest {

  private static final String GUID = "1-101-8";
  private static final String TARGET = "/Assets/archive";
  // findFolderSummary converts the finder target to repository form before lookup (#9919).
  private static final String REPO_TARGET = "//Folders/$System$/Assets/archive";

  private IPSFolderHelper folderHelper;
  private IPSRecycleService recycleService;
  private PSDispatchingPathService service;

  @BeforeEach
  void setUp() {
    folderHelper = mock(IPSFolderHelper.class);
    recycleService = mock(IPSRecycleService.class);
    service =
        new PSDispatchingPathService(
            mock(IPSUiService.class),
            mock(IPSUserService.class),
            mock(PSCm1ListViewHelper.class),
            recycleService,
            folderHelper);
  }

  private PSPathItem recycledFolder() {
    PSPathItem item = new PSPathItem();
    item.setName("qa9919fld");
    item.setId(GUID);
    item.setType("Folder");
    item.setLeaf(false);
    item.setFolderPaths(
        List.of("//Folders/$System$/Recycling/Assets/qa9919fld"));
    return item;
  }

  private IPSItemSummary summary(String id) {
    IPSItemSummary summary = mock(IPSItemSummary.class);
    when(summary.getId()).thenReturn(id);
    return summary;
  }

  @Test
  void restoreFolderToTargetDelegatesToRecycleServiceAlternateOverload() throws Exception {
    IPSItemSummary targetSummary = summary("1-301-1");
    when(folderHelper.findItemById(GUID, PSRelationshipConfig.TYPE_RECYCLED_CONTENT))
        .thenReturn(recycledFolder());
    when(folderHelper.findFolder(REPO_TARGET)).thenReturn(targetSummary);
    when(folderHelper.findFolder(REPO_TARGET + "/qa9919fld")).thenReturn(null);

    PSNoContent result =
        assertDoesNotThrow(() -> service.restoreFolder(GUID, TARGET + "/"));

    assertTrue(result.getOperation().contains(TARGET));
    verify(recycleService).restoreFolder(GUID, TARGET);
    verify(recycleService, never()).restoreFolder(anyString());
  }

  @Test
  void restoreFolderToMissingTargetRejectsWithoutCallingRecycleService() throws Exception {
    when(folderHelper.findItemById(GUID, PSRelationshipConfig.TYPE_RECYCLED_CONTENT))
        .thenReturn(recycledFolder());
    when(folderHelper.findFolder(REPO_TARGET)).thenReturn(null);

    IPSPathService.PSPathServiceException thrown =
        assertThrows(
            IPSPathService.PSPathServiceException.class,
            () -> service.restoreFolder(GUID, TARGET));
    assertTrue(thrown.getMessage().contains("Target folder not found"));
    verify(recycleService, never()).restoreFolder(anyString(), any());
    verify(recycleService, never()).restoreFolder(anyString());
  }

  @Test
  void restoreFolderToOccupiedTargetRejectsWithoutCallingRecycleService() throws Exception {
    IPSItemSummary targetSummary = summary("1-301-1");
    IPSItemSummary collidingSummary = summary("1-999-1");
    when(folderHelper.findItemById(GUID, PSRelationshipConfig.TYPE_RECYCLED_CONTENT))
        .thenReturn(recycledFolder());
    when(folderHelper.findFolder(REPO_TARGET)).thenReturn(targetSummary);
    when(folderHelper.findFolder(REPO_TARGET + "/qa9919fld")).thenReturn(collidingSummary);

    IPSPathService.PSPathServiceException thrown =
        assertThrows(
            IPSPathService.PSPathServiceException.class,
            () -> service.restoreFolder(GUID, TARGET));
    assertTrue(thrown.getMessage().contains("same name"));
    verify(recycleService, never()).restoreFolder(anyString(), any());
  }

  @Test
  void restoreFolderWithBlankTargetKeepsOriginalParentRestore() throws Exception {
    when(folderHelper.findItemById(GUID, PSRelationshipConfig.TYPE_RECYCLED_CONTENT))
        .thenReturn(recycledFolder());
    when(folderHelper.isFolderValidForRecycleOrRestore(
            anyString(),
            anyString(),
            eq(PSRelationshipConfig.TYPE_FOLDER_CONTENT),
            eq(PSRelationshipConfig.TYPE_RECYCLED_CONTENT)))
        .thenReturn(true);

    assertDoesNotThrow(() -> service.restoreFolder(GUID, "  "));

    verify(recycleService).restoreFolder(GUID);
    verify(recycleService, never()).restoreFolder(anyString(), any());
  }
}
