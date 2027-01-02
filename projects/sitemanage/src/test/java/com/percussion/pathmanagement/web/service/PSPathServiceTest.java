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
package com.percussion.pathmanagement.web.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.pathmanagement.service.impl.PSPathService;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.server.PSServer;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.ui.service.IPSUiService;
import com.percussion.ui.service.impl.PSCm1ListViewHelper;
import com.percussion.user.service.IPSUserService;
import com.percussion.webservices.publishing.IPSPublishingWs;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Behavioral tests for {@link PSPathService} (restored #9326 from a disabled placeholder): invalid
 * path/id input rejection across the REST entry points, guid-based item lookup and the asset
 * pagination property lookup using mocked collaborators only.
 */
class PSPathServiceTest {

  private static final String INVALID_PATH = "/Assets/<script>alert(1)</script>";

  private IPSFolderHelper folderHelper;
  private PSPathService service;

  @BeforeEach
  void setUp() throws Exception {
    folderHelper = mock(IPSFolderHelper.class);
    service =
        new PSPathService(
            folderHelper,
            mock(IPSPublishingWs.class),
            mock(IPSIdMapper.class),
            mock(IPSUiService.class),
            mock(IPSUserService.class),
            mock(PSCm1ListViewHelper.class),
            mock(IPSRecycleService.class));
  }

  @Test
  void findRejectsXssPath() throws Exception {
    assertThrows(IPSPathService.PSPathServiceException.class, () -> service.find(INVALID_PATH));
  }

  @Test
  void validateEnteredPathRejectsXssPath() throws Exception {
    assertThrows(
        IPSPathService.PSPathServiceException.class,
        () -> service.validateEnteredPath(INVALID_PATH));
  }

  @Test
  void findLastExistingPathRejectsXssPath() throws Exception {
    assertThrows(
        IPSPathService.PSPathServiceException.class,
        () -> service.findLastExistingPath(INVALID_PATH));
  }

  @Test
  void findChildrenRejectsXssPath() throws Exception {
    assertThrows(
        IPSPathService.PSPathServiceException.class, () -> service.findChildren(INVALID_PATH));
  }

  @Test
  void addFolderRejectsXssPath() throws Exception {
    assertThrows(
        IPSPathService.PSPathServiceException.class, () -> service.addFolder(INVALID_PATH));
  }

  @Test
  void addNewFolderRejectsXssPath() throws Exception {
    assertThrows(
        IPSPathService.PSPathServiceException.class, () -> service.addNewFolder(INVALID_PATH));
  }

  @Test
  void validateFolderDeleteRejectsXssPath() throws Exception {
    assertThrows(
        IPSPathService.PSPathServiceException.class,
        () -> service.validateFolderDelete(INVALID_PATH));
  }

  @Test
  void findByIdRejectsInvalidGuid() throws Exception {
    assertThrows(
        IPSPathService.PSPathServiceException.class, () -> service.findById("not-a-guid"));
  }

  @Test
  void restoreFolderRejectsInvalidGuid() throws Exception {
    assertThrows(
        IPSPathService.PSPathServiceException.class, () -> service.restoreFolder("bad-id"));
  }

  @Test
  void restoreFolderRejectsXssTargetFolderPath() throws Exception {
    IPSPathService.PSPathServiceException thrown =
        assertThrows(
            IPSPathService.PSPathServiceException.class,
            () -> service.restoreFolder("1-101-8", INVALID_PATH));
    assertEquals("Invalid target folder path.", thrown.getMessage());
  }

  @Test
  void restoreFolderWithBlankTargetDelegatesToOriginalParentRestore() throws Exception {
    // The mocked folder helper cannot load the recycled folder, so the dispatcher
    // reports its generic restore error — proving a blank target reaches the
    // original-parent path instead of target validation.
    IPSPathService.PSPathServiceException thrown =
        assertThrows(
            IPSPathService.PSPathServiceException.class,
            () -> service.restoreFolder("1-101-8", "  "));
    assertEquals("Error restoring folder. See log for details.", thrown.getMessage());
  }

  @Test
  void findByIdDelegatesToFolderHelperForValidGuid() throws Exception {
    PSPathItem item = new PSPathItem();
    when(folderHelper.findItemById("1-1-1")).thenReturn(item);

    assertSame(item, service.findById("1-1-1"));
  }

  @Test
  void getAssetPaginationConfigReadsServerPropertyWithDefault() throws Exception {
    try (MockedStatic<PSServer> server = mockStatic(PSServer.class)) {
      server
          .when(() -> PSServer.getProperty("enablePagination", "false"))
          .thenReturn("false");
      assertEquals("false", service.getAssetPaginationConfig());

      server
          .when(() -> PSServer.getProperty("enablePagination", "false"))
          .thenReturn("true");
      assertEquals("true", service.getAssetPaginationConfig());
    }
  }
}
