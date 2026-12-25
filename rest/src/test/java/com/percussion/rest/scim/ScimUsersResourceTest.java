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
 * SCIM Users resource: bearer delegation, SCIM error schema mapping (401/404/409), and
 * create/list/patch/delete status contracts (#9124).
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

    Response response = resource.listUsers(null, null, 1, 100);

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
    when(adaptor.listUsers("userName eq \"alice\"", 1, 25)).thenReturn(expected);

    Response response = resource.listUsers("Bearer tok", "userName eq \"alice\"", 1, 25);

    assertEquals(200, response.getStatus());
    assertEquals(expected, response.getEntity());
    verify(adaptor).authenticate("Bearer tok");
    verify(adaptor).listUsers("userName eq \"alice\"", 1, 25);
  }

  @Test
  public void getUserNotFoundReturnsScim404() {
    doThrow(ScimException.notFound("User not found: bob")).when(adaptor).getUser("bob");

    Response response = resource.getUser("Bearer tok", "bob");

    assertEquals(404, response.getStatus());
    assertEquals("404", ((ScimError) response.getEntity()).getStatus());
  }

  @Test
  public void createUserReturns201WithoutPasswordEcho() {
    ScimUser created = user("alice");
    when(adaptor.createUser(org.mockito.ArgumentMatchers.any(ScimUser.class))).thenReturn(created);

    Response response = resource.createUser("Bearer tok", user("alice"));

    assertEquals(201, response.getStatus());
    assertNotNull(response.getEntity());
    assertNull(((ScimUser) response.getEntity()).getPassword());
  }

  @Test
  public void createDuplicateReturns409Uniqueness() {
    doThrow(ScimException.uniqueness("User already exists: alice"))
        .when(adaptor)
        .createUser(org.mockito.ArgumentMatchers.any(ScimUser.class));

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
    when(adaptor.patchUser("alice", List.of(op))).thenReturn(user("alice"));
    when(adaptor.replaceUser(
            org.mockito.ArgumentMatchers.eq("alice"),
            org.mockito.ArgumentMatchers.any(ScimUser.class)))
        .thenReturn(user("alice"));

    ScimPatchRequest patchBody = new ScimPatchRequest();
    patchBody.setOperations(List.of(op));
    assertEquals(200, resource.patchUser("Bearer tok", "alice", patchBody).getStatus());
    assertEquals(200, resource.replaceUser("Bearer tok", "alice", user("alice")).getStatus());
    assertEquals(204, resource.deleteUser("Bearer tok", "alice").getStatus());

    verify(adaptor).patchUser("alice", List.of(op));
    verify(adaptor).deleteUser("alice");
  }

  @Test
  public void missingAdaptorReturns503ScimError() {
    Response response = new ScimUsersResource().getUser("Bearer tok", "alice");

    assertEquals(503, response.getStatus());
    assertTrue(response.getEntity() instanceof ScimError);
  }
}
