/*
 * Copyright 1999-2025 Percussion Software, Inc.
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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.pathmanagement.service.impl.PSDispatchingPathService;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.ui.service.IPSListViewHelper;
import com.percussion.ui.service.IPSUiService;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import java.util.ArrayList;
import java.util.List;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for {@link PSDispatchingPathService} dispatch, root handling, and role
 * guard. Restored (#9201): the previous version of this file was a disabled JMock placeholder
 * with no assertions. Path normalization/matching internals are covered by {@link
 * PSDispatchingPathServicePathParsingTest}.
 */
class PSDispatchingPathServiceTest {

  private IPSUserService userService;
  private IPSListViewHelper defaultListViewHelper;
  private PSDispatchingPathService service;

  @BeforeEach
  void setUp() throws Exception {
    userService = mock(IPSUserService.class);
    var currentUser = mock(PSCurrentUser.class);
    when(currentUser.getRoles()).thenReturn(new ArrayList<>(List.of("Editor")));
    when(userService.getCurrentUser()).thenReturn(currentUser);
    defaultListViewHelper = mock(IPSListViewHelper.class);
    service =
        new PSDispatchingPathService(
            mock(IPSUiService.class),
            userService,
            defaultListViewHelper,
            mock(IPSRecycleService.class),
            mock(IPSFolderHelper.class));
  }

  @Test
  void findRejectsNullPath() {
    IPSPathService.PSPathNotFoundServiceException ex =
        assertThrows(
            IPSPathService.PSPathNotFoundServiceException.class, () -> service.find(null));
    assertEquals("Path cannot be null", ex.getMessage());
  }

  @Test
  void rolesAllowedRoundTrip() {
    service.setRolesAllowed(List.of("Admin", "Editor"));
    assertEquals(List.of("Admin", "Editor"), service.getRolesAllowed());
    assertSame(defaultListViewHelper, service.getListViewHelper());
  }

  @Test
  void unauthorizedRoleIsRejectedBeforeDispatch() {
    service.setRolesAllowed(List.of("Admin"));
    IPSPathService.PSPathServiceException ex =
        assertThrows(IPSPathService.PSPathServiceException.class, () -> service.find("/"));
    assertTrue(ex.getMessage().contains("not authorized"), ex.getMessage());
  }

  @Test
  void rootPathResolvesToRootItem() throws Exception {
    service.setRegistry(new LinkedHashMap<>());
    var item = service.find("/");
    assertEquals("/", item.getPath());
    assertEquals("root", item.getName());
  }

  @Test
  void registeredPathServiceReceivesRelativePathAndPathIsRewritten() throws Exception {
    var sitesService = mock(IPSPathService.class);
    var sitesItem = new PSPathItem();
    sitesItem.setPath("/x/");
    sitesItem.setName("x");
    when(sitesService.find("/x/")).thenReturn(sitesItem);
    service.setRegistry(new LinkedHashMap<>(Map.of("/Sites/", sitesService)));

    var item = service.find("/Sites/x");

    verify(sitesService).find("/x/");
    assertEquals("/Sites/x/", item.getPath());
    assertEquals("x", item.getName());
  }

  @Test
  void unregisteredSectionBeyondRootIsRejectedByRootService() {
    service.setRegistry(new LinkedHashMap<>(Map.of("/Design/", mock(IPSPathService.class))));
    // setRegistry always registers "/" root; the root service accepts only "/" itself,
    // so children of an unregistered section are rejected during dispatch.
    assertThrows(
        IPSPathService.PSPathServiceException.class,
        () -> service.findChildren("/Missing/section", 1, 10, null, null, null, null, null));
  }
}
