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
package com.percussion.pathmanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import com.percussion.pathmanagement.data.PSMoveFolderItem;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.ui.service.IPSUiService;
import com.percussion.ui.service.impl.PSCm1ListViewHelper;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.publishing.IPSPublishingWs;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Unit tests for {@link PSPathService#moveItem(PSMoveFolderItem)} HTTP 409 Conflict mapping
 * (#8070).
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class PSPathServiceMoveConflictTest {

  @Mock IPSFolderHelper folderHelper;
  @Mock IPSIdMapper idMapper;
  @Mock IPSPublishingWs publishingWs;
  @Mock IPSUiService uiService;
  @Mock IPSUserService userService;
  @Mock PSCm1ListViewHelper listViewHelper;
  @Mock IPSRecycleService recycleService;
  @Mock IPSPathService delegatePathService;

  private PSPathService service;

  @BeforeEach
  void setUp() throws Exception {
    PSCurrentUser admin = new PSCurrentUser();
    admin.setAdminUser(true);
    admin.setRoles(List.of("Admin"));
    when(userService.getCurrentUser()).thenReturn(admin);
    service =
        new PSPathService(
            folderHelper,
            publishingWs,
            idMapper,
            uiService,
            userService,
            listViewHelper,
            recycleService);
    service.setRegistry(new HashMap<>(Map.of("/Assets/", delegatePathService)));
  }

  @Test
  void moveItemPropagatesConflict409FromDelegate() throws Exception {
    when(delegatePathService.moveItem(any(PSMoveFolderItem.class)))
        .thenThrow(new WebApplicationException("already exists", Response.Status.CONFLICT));

    PSMoveFolderItem request = new PSMoveFolderItem();
    request.setItemPath("/Assets/src/page");
    request.setTargetFolderPath("/Assets/dst");

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.moveItem(request));
    assertEquals(Response.Status.CONFLICT.getStatusCode(), ex.getResponse().getStatus());
  }

  @Test
  void moveItemMapsAlreadyExistsErrorExceptionToConflict409() throws Exception {
    when(delegatePathService.moveItem(any(PSMoveFolderItem.class)))
        .thenThrow(
            new PSErrorException(
                "Cannot move item (id=1, name=page) to folder (path=//Folders/$System$/Assets/dst, id=2)"
                    + " because a child item with the same name already exists in the folder."));

    PSMoveFolderItem request = new PSMoveFolderItem();
    request.setItemPath("/Assets/src/page");
    request.setTargetFolderPath("/Assets/dst");

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.moveItem(request));
    assertEquals(Response.Status.CONFLICT.getStatusCode(), ex.getResponse().getStatus());
  }

  @Test
  void moveItemMapsNonConflictPathServiceExceptionTo500() throws Exception {
    when(delegatePathService.moveItem(any(PSMoveFolderItem.class)))
        .thenThrow(new IPSPathService.PSPathServiceException("unexpected failure"));

    PSMoveFolderItem request = new PSMoveFolderItem();
    request.setItemPath("/Assets/src/page");
    request.setTargetFolderPath("/Assets/dst");

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.moveItem(request));
    assertEquals(
        Response.Status.INTERNAL_SERVER_ERROR.getStatusCode(), ex.getResponse().getStatus());
  }
}
