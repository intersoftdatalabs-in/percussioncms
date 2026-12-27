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

package com.percussion.rest.scim;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.ws.rs.core.Response;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * SCIM Users resource: bearer delegation, SCIM error schema mapping (401/404/409/412), ETag +
 * meta.version consistency, and create/list/patch/delete status contracts (#9124, #9194).
 */
@Tag("UnitTest")
public class ScimUsersResourceTest {

  private IScimProvisioningAdaptor adaptor;
  private ScimUsersResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IScimProvisioningAdaptor.class);
    resource = new ScimUsersResource(adaptor);
  }

  private static ScimUser user(String name) {
    ScimUser user = new ScimUser();
    user.setId(name);
    user.setUserName(name);
    user.setActive(Boolean.TRUE);
    return user;
  }

  @Test
  public void unauthenticatedReturnsScim401() {
    doThrow(ScimException.unauthenticated()).when(adaptor).authenticate(null);

    Response response = resource.listUsers(null, null, 1, 100, null, null);

    assertEquals(401, response.getStatus());
    assertEquals("Bearer", response.getHeaderString("WWW-Authenticate"));
    Object entity = response.getEntity();
    assertTrue(entity instanceof ScimError);
    ScimError error = (ScimError) entity;
    assertEquals("401", error.getStatus());
    assertEquals(ScimError.SCHEMA, error.getSchemas().get(0));
  }

  @Test
  public void listUsersDelegatesFilterAndPagination() {
    ScimUserListResponse expected = new ScimUserListResponse();
    expected.setTotalResults(1);
    expected.setResources(List.of(user("alice")));
    when(adaptor.listUsers("userName eq \"alice\"", 1, 25, "userName", "descending")).thenReturn(expected);

    Response response =
        resource.listUsers("Bearer tok", "userName eq \"alice\"", 1, 25, "userName", "descending");

    assertEquals(200, response.getStatus());
    assertEquals(expected, response.getEntity());
    verify(adaptor).authenticate("Bearer tok");
    verify(adaptor).listUsers("userName eq \"alice\"", 1, 25, "userName", "descending");
  }

  @Test
  public void getUserNotFoundReturnsScim404() {
    doThrow(ScimException.notFound("User not found: bob")).when(adaptor).getUser("bob");

    Response response = resource.getUser("Bearer tok", "bob");

    assertEquals(404, response.getStatus());
    assertEquals("404", ((ScimError) response.getEntity()).getStatus());
  }

  @Test
  public void getUserEtagHeaderMatchesMetaVersion() {
    ScimUser alice = user("alice");
    when(adaptor.getUser("alice")).thenReturn(alice);

    Response response = resource.getUser("Bearer tok", "alice");

    assertEquals(200, response.getStatus());
    String etag = response.getHeaderString("ETag");
    assertNotNull(etag);
    assertTrue(etag.startsWith("\"") && etag.endsWith("\""), "strong quoted ETag: " + etag);
    assertNotNull(alice.getMeta());
    assertEquals(etag, alice.getMeta().getVersion());
    assertEquals("User", alice.getMeta().getResourceType());
  }

  @Test
  public void createReturns201WithoutPasswordEchoAndWithEtag() {
    ScimUser created = user("alice");
    when(adaptor.createUser(any(ScimUser.class))).thenReturn(created);

    Response response = resource.createUser("Bearer tok", user("alice"));

    assertEquals(201, response.getStatus());
    assertNotNull(response.getEntity());
    assertNull(((ScimUser) response.getEntity()).getPassword());
    assertEquals(created.getMeta().getVersion(), response.getHeaderString("ETag"));
  }

  @Test
  public void listUsersAnnotatesEachResourceWithMetaVersion() {
    ScimUserListResponse expected = new ScimUserListResponse();
    expected.setTotalResults(2);
    expected.setResources(List.of(user("alice"), user("bob")));
    when(adaptor.listUsers(null, 1, 100, null, null)).thenReturn(expected);

    Response response = resource.listUsers("Bearer tok", null, 1, 100, null, null);

    assertEquals(200, response.getStatus());
    ScimUserListResponse body = (ScimUserListResponse) response.getEntity();
    for (ScimUser item : body.getResources()) {
      assertNotNull(item.getMeta());
      assertEquals(ScimEtag.forUser(item), item.getMeta().getVersion());
      assertEquals("User", item.getMeta().getResourceType());
    }
  }

  @Test
  public void createDuplicateReturns409Uniqueness() {
    doThrow(ScimException.uniqueness("User already exists: alice"))
        .when(adaptor)
        .createUser(any(ScimUser.class));

    Response response = resource.createUser("Bearer tok", user("alice"));

    assertEquals(409, response.getStatus());
    assertEquals("uniqueness", ((ScimError) response.getEntity()).getScimType());
  }

  @Test
  public void patchReplaceAndDeleteDelegate() {
    ScimPatchOp op = new ScimPatchOp();
    op.setOp("replace");
    op.setPath("active");
    op.setValue(Boolean.FALSE);
    when(adaptor.patchUser("alice", List.of(op), null)).thenReturn(user("alice"));
    when(adaptor.replaceUser(eq("alice"), any(ScimUser.class), isNull()))
        .thenReturn(user("alice"));

    ScimPatchRequest patchBody = new ScimPatchRequest();
    patchBody.setOperations(List.of(op));
    assertEquals(200, resource.patchUser("Bearer tok", null, "alice", patchBody).getStatus());
    assertEquals(200, resource.replaceUser("Bearer tok", null, "alice", user("alice")).getStatus());
    assertEquals(204, resource.deleteUser("Bearer tok", null, "alice").getStatus());

    verify(adaptor).patchUser("alice", List.of(op), null);
    verify(adaptor).deleteUser("alice", null);
  }

  @Test
  public void ifMatchHeaderIsDelegatedAndMismatchReturns412() {
    ScimPatchOp op = new ScimPatchOp();
    op.setOp("replace");
    op.setPath("active");
    op.setValue(Boolean.FALSE);
    when(adaptor.patchUser("alice", List.of(op), "\"v1\"")).thenReturn(user("alice"));
    ScimPatchRequest patchBody = new ScimPatchRequest();
    patchBody.setOperations(List.of(op));

    Response ok = resource.patchUser("Bearer tok", "\"v1\"", "alice", patchBody);
    assertEquals(200, ok.getStatus());
    verify(adaptor).patchUser("alice", List.of(op), "\"v1\"");

    doThrow(ScimException.preconditionFailed("stale"))
        .when(adaptor)
        .replaceUser(eq("alice"), any(ScimUser.class), eq("\"old\""));
    Response stalePut = resource.replaceUser("Bearer tok", "\"old\"", "alice", user("alice"));
    assertEquals(412, stalePut.getStatus());
    assertEquals("412", ((ScimError) stalePut.getEntity()).getStatus());

    doThrow(ScimException.preconditionFailed("stale")).when(adaptor).deleteUser("alice", "\"old\"");
    Response staleDelete = resource.deleteUser("Bearer tok", "\"old\"", "alice");
    assertEquals(412, staleDelete.getStatus());
    assertEquals("412", ((ScimError) staleDelete.getEntity()).getStatus());
  }

  @Test
  public void missingAdaptorReturns503ScimError() {
    Response response = new ScimUsersResource().getUser("Bearer tok", "alice");

    assertEquals(503, response.getStatus());
    assertTrue(response.getEntity() instanceof ScimError);
  }
}
