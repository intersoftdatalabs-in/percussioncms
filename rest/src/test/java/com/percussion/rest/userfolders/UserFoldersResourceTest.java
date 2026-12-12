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

package com.percussion.rest.userfolders;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Unit tests for {@link UserFoldersResource}. */
public class UserFoldersResourceTest {

  private IUserFoldersAdaptor adaptor;
  private UserFoldersResource resource;

  @BeforeEach
  void setUp() {
    adaptor = mock(IUserFoldersAdaptor.class);
    resource = new UserFoldersResource(adaptor);
  }

  @Test
  void listNodesReturnsWrappedList() {
    UserFolderNode node =
        new UserFolderNode("0-130-1", null, "Editorial", "FOLDER", "content-types", null, null);
    when(adaptor.listNodes("content-types")).thenReturn(List.of(node));

    UserFolderNodeList out = resource.listNodes("content-types");
    assertEquals(1, out.size());
    assertSame(node, out.get(0));
  }

  @Test
  void listNodesMapsIllegalArgumentTo400() {
    when(adaptor.listNodes("bad")).thenThrow(new IllegalArgumentException("unsupported domain"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listNodes("bad"));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  void createFolderRequiresBody() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.createFolder("templates", null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  void createFolderDelegatesToAdaptor() {
    CreateUserFolderRequest req = new CreateUserFolderRequest("Landing Pages", null);
    UserFolderNode created =
        new UserFolderNode("0-130-2", null, "Landing Pages", "FOLDER", "templates", null, null);
    when(adaptor.createFolder(eq("templates"), any())).thenReturn(created);

    assertSame(created, resource.createFolder("templates", req));
    verify(adaptor).createFolder("templates", req);
  }

  @Test
  void renameFolderMissingReturns404() {
    when(adaptor.renameFolder(eq("slots"), eq("0-130-99"), any())).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.renameFolder("slots", "0-130-99", new RenameUserFolderRequest("New")));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  void deleteFolderReturns204() {
    Response resp = resource.deleteFolder("slots", "0-130-5");
    assertEquals(204, resp.getStatus());
    verify(adaptor).deleteFolder("slots", "0-130-5");
  }

  @Test
  void deleteFolderPropagatesWebAppException() {
    doThrow(new WebApplicationException(Response.Status.NOT_FOUND))
        .when(adaptor)
        .deleteFolder("slots", "0-130-99");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.deleteFolder("slots", "0-130-99"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  void assignItemReturns200WhenAssignedAnd204WhenUnfiled() {
    AssignUserFolderItemRequest assignReq =
        new AssignUserFolderItemRequest("percPage", "0-6-311", "Page", "0-130-1");
    UserFolderNode node =
        new UserFolderNode(
            "0-130-10", "0-130-1", "Page", "PLACEHOLDER", "content-types", "percPage", "0-6-311");
    when(adaptor.assignItem("content-types", assignReq)).thenReturn(node);

    Response okResp = resource.assignItem("content-types", assignReq);
    assertEquals(200, okResp.getStatus());
    assertSame(node, okResp.getEntity());

    AssignUserFolderItemRequest unfileReq =
        new AssignUserFolderItemRequest("percPage", "0-6-311", "Page", null);
    when(adaptor.assignItem("content-types", unfileReq)).thenReturn(null);
    Response noContent = resource.assignItem("content-types", unfileReq);
    assertEquals(204, noContent.getStatus());
  }

  @Test
  void uninjectedAdaptorReturns503() {
    UserFoldersResource bare = new UserFoldersResource();
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> bare.listNodes("slots"));
    assertEquals(503, ex.getResponse().getStatus());
    assertTrue(true);
  }
}
