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
import static org.mockito.Mockito.never;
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

    Response response = resource.listUsers(null, null, 1, 100, null, null, null, null);

    assertEquals(401, response.getStatus());
    assertEquals("Bearer", response.getHeaderString("WWW-Authenticate"));
    assertNull(response.getHeaderString("Retry-After"));
    Object entity = response.getEntity();
    assertTrue(entity instanceof ScimError);
    ScimError error = (ScimError) entity;
    assertEquals("401", error.getStatus());
    assertEquals(ScimError.SCHEMA, error.getSchemas().get(0));
  }

  @Test
  public void rateLimitedReturnsScim429WithRetryAfter() {
    doThrow(ScimException.rateLimited(60, "Too many failed SCIM authentication attempts"))
        .when(adaptor)
        .authenticate("Bearer tok");

    Response response = resource.listUsers("Bearer tok", null, 1, 100, null, null, null, null);

    assertEquals(429, response.getStatus());
    assertEquals("60", response.getHeaderString("Retry-After"));
    Object entity = response.getEntity();
    assertTrue(entity instanceof ScimError);
    ScimError error = (ScimError) entity;
    assertEquals("429", error.getStatus());
    assertEquals(ScimError.SCHEMA, error.getSchemas().get(0));
    assertEquals("Too many failed SCIM authentication attempts", error.getDetail());
    verify(adaptor).authenticate("Bearer tok");
  }

  @Test
  public void readEndpointsRequireUsersReadScope() {
    ScimTokenPrincipal readOnly =
        new ScimTokenPrincipal("tok", "Directory auditor", List.of(ScimScopes.USERS_READ));
    when(adaptor.authenticate("Bearer tok")).thenReturn(readOnly);
    ScimUserListResponse expected = new ScimUserListResponse();
    expected.setResources(List.of(user("alice")));
    when(adaptor.listUsers(null, 1, 100, null, null)).thenReturn(expected);

    Response response = resource.listUsers("Bearer tok", null, 1, 100, null, null, null, null);

    assertEquals(200, response.getStatus());
    verify(adaptor).requireScope(readOnly, ScimScopes.USERS_READ);
  }

  @Test
  public void writeEndpointsRequireUsersWriteScopeAndReturn403WhenMissing() {
    ScimTokenPrincipal readOnly =
        new ScimTokenPrincipal("tok", "Directory auditor", List.of(ScimScopes.USERS_READ));
    when(adaptor.authenticate("Bearer tok")).thenReturn(readOnly);
    doThrow(ScimException.forbiddenScope(ScimScopes.USERS_WRITE))
        .when(adaptor)
        .requireScope(readOnly, ScimScopes.USERS_WRITE);

    Response response = resource.createUser("Bearer tok", null, null, user("alice"));

    assertEquals(403, response.getStatus());
    assertTrue(response.getEntity() instanceof ScimError);
    assertEquals("403", ((ScimError) response.getEntity()).getStatus());
    verify(adaptor).requireScope(readOnly, ScimScopes.USERS_WRITE);
    verify(adaptor, never()).createUser(any(ScimUser.class));
  }

  @Test
  public void listUsersDelegatesFilterAndPagination() {
    ScimUserListResponse expected = new ScimUserListResponse();
    expected.setTotalResults(1);
    expected.setResources(List.of(user("alice")));
    when(adaptor.listUsers("userName eq \"alice\"", 1, 25, "userName", "descending")).thenReturn(expected);

    Response response =
        resource.listUsers(
            "Bearer tok", "userName eq \"alice\"", 1, 25, "userName", "descending", null, null);

    assertEquals(200, response.getStatus());
    assertEquals(expected, response.getEntity());
    verify(adaptor).authenticate("Bearer tok");
    verify(adaptor).listUsers("userName eq \"alice\"", 1, 25, "userName", "descending");
  }

  @Test
  public void getUserNotFoundReturnsScim404() {
    doThrow(ScimException.notFound("User not found: bob")).when(adaptor).getUser("bob");

    Response response = resource.getUser("Bearer tok", null, "bob", null, null);

    assertEquals(404, response.getStatus());
    assertEquals("404", ((ScimError) response.getEntity()).getStatus());
  }

  @Test
  public void getUserEtagHeaderMatchesMetaVersion() {
    ScimUser alice = user("alice");
    when(adaptor.getUser("alice")).thenReturn(alice);

    Response response = resource.getUser("Bearer tok", null, "alice", null, null);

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

    Response response = resource.createUser("Bearer tok", null, null, user("alice"));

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

    Response response = resource.listUsers("Bearer tok", null, 1, 100, null, null, null, null);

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

    Response response = resource.createUser("Bearer tok", null, null, user("alice"));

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
    assertEquals(
        200, resource.patchUser("Bearer tok", null, "alice", null, null, patchBody).getStatus());
    assertEquals(
        200,
        resource
            .replaceUser("Bearer tok", null, "alice", null, null, user("alice"))
            .getStatus());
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

    Response ok = resource.patchUser("Bearer tok", "\"v1\"", "alice", null, null, patchBody);
    assertEquals(200, ok.getStatus());
    verify(adaptor).patchUser("alice", List.of(op), "\"v1\"");

    doThrow(ScimException.preconditionFailed("stale"))
        .when(adaptor)
        .replaceUser(eq("alice"), any(ScimUser.class), eq("\"old\""));
    Response stalePut =
        resource.replaceUser("Bearer tok", "\"old\"", "alice", null, null, user("alice"));
    assertEquals(412, stalePut.getStatus());
    assertEquals("412", ((ScimError) stalePut.getEntity()).getStatus());

    doThrow(ScimException.preconditionFailed("stale")).when(adaptor).deleteUser("alice", "\"old\"");
    Response staleDelete = resource.deleteUser("Bearer tok", "\"old\"", "alice");
    assertEquals(412, staleDelete.getStatus());
    assertEquals("412", ((ScimError) staleDelete.getEntity()).getStatus());
  }

  private static ScimUser fullUser(String name) {
    ScimUser full = user(name);
    full.setDisplayName("Display " + name);
    full.setExternalId("ext-" + name);
    full.setPassword("secret");
    full.setEmails(List.of(new ScimEmail(name + "@example.com", "work", Boolean.TRUE)));
    full.setGroups(List.of(new ScimGroupRef("Editors")));
    return full;
  }

  @Test
  public void listUsersAppliesAttributesProjectionAfterMetaAnnotation() {
    ScimUserListResponse expected = new ScimUserListResponse();
    expected.setTotalResults(1);
    expected.setResources(List.of(fullUser("alice")));
    when(adaptor.listUsers(null, 1, 100, null, null)).thenReturn(expected);

    Response response =
        resource.listUsers("Bearer tok", null, 1, 100, null, null, "userName,emails.value", null);

    assertEquals(200, response.getStatus());
    ScimUser projected = ((ScimUserListResponse) response.getEntity()).getResources().get(0);
    assertEquals(List.of(ScimUser.SCHEMA), projected.getSchemas());
    assertEquals("alice", projected.getId());
    assertEquals("alice", projected.getUserName());
    assertEquals("alice@example.com", projected.getEmails().get(0).getValue());
    assertNull(projected.getEmails().get(0).getType());
    assertNull(projected.getDisplayName());
    assertNull(projected.getExternalId());
    assertNull(projected.getActive());
    assertTrue(projected.getGroups().isEmpty());
    assertNull(projected.getPassword());
    // meta was not requested, so the projected body carries none.
    assertNull(projected.getMeta());
  }

  @Test
  public void getUserProjectionKeepsPreProjectionEtag() {
    ScimUser alice = fullUser("alice");
    String expectedEtag = ScimEtag.forUser(alice);
    when(adaptor.getUser("alice")).thenReturn(alice);

    Response response = resource.getUser("Bearer tok", null, "alice", "userName", null);

    assertEquals(200, response.getStatus());
    // The ETag header is derived from the full resource, so it does not vary with projection.
    assertEquals(expectedEtag, response.getHeaderString("ETag"));
    ScimUser projected = (ScimUser) response.getEntity();
    assertEquals("alice", projected.getUserName());
    assertTrue(projected.getEmails().isEmpty());
    assertTrue(projected.getGroups().isEmpty());
    assertNull(projected.getMeta());
  }

  @Test
  public void getUserExcludedAttributesKeepsMetaVersionAndEtag() {
    ScimUser alice = fullUser("alice");
    when(adaptor.getUser("alice")).thenReturn(alice);

    Response response = resource.getUser("Bearer tok", null, "alice", null, "emails,groups");

    assertEquals(200, response.getStatus());
    ScimUser projected = (ScimUser) response.getEntity();
    assertEquals("alice", projected.getUserName());
    assertEquals("Display alice", projected.getDisplayName());
    assertTrue(projected.getEmails().isEmpty());
    assertTrue(projected.getGroups().isEmpty());
    assertNotNull(projected.getMeta());
    assertEquals(response.getHeaderString("ETag"), projected.getMeta().getVersion());
  }

  @Test
  public void invalidProjectionReturns400WithoutCallingAdaptor() {
    Response listResponse =
        resource.listUsers("Bearer tok", null, 1, 100, null, null, "userName,,emails", null);
    assertEquals(400, listResponse.getStatus());
    assertEquals("invalidValue", ((ScimError) listResponse.getEntity()).getScimType());
    verify(adaptor, never()).listUsers(any(), eq(1), eq(100), isNull(), isNull());

    Response getResponse = resource.getUser("Bearer tok", null, "alice", null, "emails..value");
    assertEquals(400, getResponse.getStatus());
    assertEquals("invalidValue", ((ScimError) getResponse.getEntity()).getScimType());
    verify(adaptor, never()).getUser(any(String.class));
  }

  @Test
  public void missingAdaptorReturns503ScimError() {
    Response response = new ScimUsersResource().getUser("Bearer tok", null, "alice", null, null);

    assertEquals(503, response.getStatus());
    assertTrue(response.getEntity() instanceof ScimError);
  }

  // ---------------------------------------------------------------------------------------------
  // POST /.search (#9365, RFC 7644 section 3.4.3)
  // ---------------------------------------------------------------------------------------------

  private static ScimSearchRequest searchRequest() {
    ScimSearchRequest request = new ScimSearchRequest();
    request.setSchemas(List.of(ScimSearchRequest.SCHEMA));
    request.setFilter("userName eq \"alice\"");
    request.setStartIndex(2);
    request.setCount(25);
    request.setSortBy("userName");
    request.setSortOrder("descending");
    request.setAttributes(List.of("userName"));
    return request;
  }

  @Test
  public void searchUsersDelegatesToAdaptorAndProjectsAfterMeta() {
    ScimUserListResponse expected = new ScimUserListResponse();
    expected.setTotalResults(1);
    expected.setResources(List.of(fullUser("alice")));
    ScimSearchRequest request = searchRequest();
    when(adaptor.searchUsers(request)).thenReturn(expected);

    Response response = resource.searchUsers("Bearer tok", request);

    assertEquals(200, response.getStatus());
    verify(adaptor).authenticate("Bearer tok");
    verify(adaptor).searchUsers(request);
    ScimUser projected = ((ScimUserListResponse) response.getEntity()).getResources().get(0);
    assertEquals("alice", projected.getUserName());
    assertEquals("alice", projected.getId());
    assertNull(projected.getDisplayName());
    assertNull(projected.getEnterpriseUser());
    // meta was not requested: projected out, but the ETag derivation ran before projection.
    assertNull(projected.getMeta());
  }

  @Test
  public void searchUsersDefaultsPaginationAndToleratesAbsentSchemas() {
    ScimUserListResponse expected = new ScimUserListResponse();
    expected.setResources(List.of());
    ScimSearchRequest request = new ScimSearchRequest();
    when(adaptor.searchUsers(request)).thenReturn(expected);

    Response response = resource.searchUsers("Bearer tok", request);

    assertEquals(200, response.getStatus());
    verify(adaptor).searchUsers(request);
  }

  @Test
  public void searchUsersInvalidRequestsReturn400WithoutCallingAdaptorSearch() {
    // Missing body.
    Response nullBody = resource.searchUsers("Bearer tok", null);
    assertEquals(400, nullBody.getStatus());
    assertEquals("invalidValue", ((ScimError) nullBody.getEntity()).getScimType());

    // Wrong schemas URN.
    ScimSearchRequest wrongSchema = searchRequest();
    wrongSchema.setSchemas(List.of("urn:example:not-a-search-request"));
    Response wrong = resource.searchUsers("Bearer tok", wrongSchema);
    assertEquals(400, wrong.getStatus());
    assertEquals("invalidValue", ((ScimError) wrong.getEntity()).getScimType());

    // Out-of-range pagination.
    ScimSearchRequest badStart = searchRequest();
    badStart.setStartIndex(0);
    assertEquals(400, resource.searchUsers("Bearer tok", badStart).getStatus());
    ScimSearchRequest badCount = searchRequest();
    badCount.setCount(-1);
    assertEquals(400, resource.searchUsers("Bearer tok", badCount).getStatus());

    // Malformed projection attribute name.
    ScimSearchRequest badAttributes = searchRequest();
    badAttributes.setAttributes(List.of("userName", ""));
    assertEquals(400, resource.searchUsers("Bearer tok", badAttributes).getStatus());

    verify(adaptor, never()).searchUsers(any(ScimSearchRequest.class));
  }

  @Test
  public void searchUsersInvalidFilterAndUnauthenticatedMapToScimErrors() {
    ScimSearchRequest request = searchRequest();
    doThrow(ScimException.invalidFilter("bad filter"))
        .when(adaptor)
        .searchUsers(request);
    Response badFilter = resource.searchUsers("Bearer tok", request);
    assertEquals(400, badFilter.getStatus());
    assertEquals("invalidFilter", ((ScimError) badFilter.getEntity()).getScimType());

    doThrow(ScimException.unauthenticated()).when(adaptor).authenticate("Bearer bad");
    Response unauthenticated = resource.searchUsers("Bearer bad", request);
    assertEquals(401, unauthenticated.getStatus());
    assertEquals("401", ((ScimError) unauthenticated.getEntity()).getStatus());
  }

  // ---------------------------------------------------------------------------------------------
  // If-None-Match conditional GET and mutation response projection (#9486)
  // ---------------------------------------------------------------------------------------------

  @Test
  public void getUserIfNoneMatchStrongMatchReturns304WithEtagAndNoBody() {
    ScimUser alice = fullUser("alice");
    String etag = ScimEtag.forUser(alice);
    when(adaptor.getUser("alice")).thenReturn(alice);

    Response response = resource.getUser("Bearer tok", etag, "alice", null, null);

    assertEquals(304, response.getStatus());
    assertEquals(etag, response.getHeaderString("ETag"));
    assertNull(response.getEntity());
  }

  @Test
  public void getUserIfNoneMatchWeakListAndWildcardMatch() {
    ScimUser alice = fullUser("alice");
    String etag = ScimEtag.forUser(alice);
    when(adaptor.getUser("alice")).thenReturn(alice);

    Response weak = resource.getUser("Bearer tok", "W/" + etag, "alice", null, null);
    assertEquals(304, weak.getStatus());
    assertEquals(etag, weak.getHeaderString("ETag"));

    Response list =
        resource.getUser(
            "Bearer tok", "\"other\", W/" + etag + ", \"third\"", "alice", null, null);
    assertEquals(304, list.getStatus());
    assertEquals(etag, list.getHeaderString("ETag"));

    Response wildcard = resource.getUser("Bearer tok", "*", "alice", null, null);
    assertEquals(304, wildcard.getStatus());
    assertEquals(etag, wildcard.getHeaderString("ETag"));
  }

  @Test
  public void getUserIfNoneMatchMismatchReturns200WithProjectedBodyAndEtag() {
    ScimUser alice = fullUser("alice");
    String etag = ScimEtag.forUser(alice);
    when(adaptor.getUser("alice")).thenReturn(alice);

    Response response =
        resource.getUser("Bearer tok", "\"stale\"", "alice", "userName", null);

    assertEquals(200, response.getStatus());
    assertEquals(etag, response.getHeaderString("ETag"));
    ScimUser projected = (ScimUser) response.getEntity();
    assertEquals("alice", projected.getUserName());
    assertNull(projected.getDisplayName());
    assertTrue(projected.getEmails().isEmpty());
  }

  @Test
  public void createUserAppliesProjectionKeepingPreProjectionEtag() {
    ScimUser created = fullUser("alice");
    String expectedEtag = ScimEtag.forUser(created);
    when(adaptor.createUser(any(ScimUser.class))).thenReturn(created);

    Response response = resource.createUser("Bearer tok", "userName", null, user("alice"));

    assertEquals(201, response.getStatus());
    assertEquals(expectedEtag, response.getHeaderString("ETag"));
    ScimUser projected = (ScimUser) response.getEntity();
    assertEquals("alice", projected.getUserName());
    assertNull(projected.getDisplayName());
    assertTrue(projected.getEmails().isEmpty());
    assertTrue(projected.getGroups().isEmpty());
  }

  @Test
  public void replaceUserAppliesExcludedAttributesKeepingPreProjectionEtag() {
    ScimUser replaced = fullUser("alice");
    String expectedEtag = ScimEtag.forUser(replaced);
    when(adaptor.replaceUser(eq("alice"), any(ScimUser.class), isNull())).thenReturn(replaced);

    Response response =
        resource.replaceUser(
            "Bearer tok", null, "alice", null, "emails,groups", user("alice"));

    assertEquals(200, response.getStatus());
    assertEquals(expectedEtag, response.getHeaderString("ETag"));
    ScimUser projected = (ScimUser) response.getEntity();
    assertEquals("alice", projected.getUserName());
    assertTrue(projected.getEmails().isEmpty());
    assertTrue(projected.getGroups().isEmpty());
  }

  @Test
  public void patchUserAppliesProjectionKeepingPreProjectionEtag() {
    ScimUser patched = fullUser("alice");
    String expectedEtag = ScimEtag.forUser(patched);
    when(adaptor.patchUser(eq("alice"), any(), isNull())).thenReturn(patched);

    Response response =
        resource.patchUser("Bearer tok", null, "alice", null, "groups", new ScimPatchRequest());

    assertEquals(200, response.getStatus());
    assertEquals(expectedEtag, response.getHeaderString("ETag"));
    ScimUser projected = (ScimUser) response.getEntity();
    assertEquals("alice", projected.getUserName());
    assertTrue(projected.getGroups().isEmpty());
    assertEquals("alice@example.com", projected.getEmails().get(0).getValue());
  }

  @Test
  public void invalidProjectionOnUserMutationsReturns400WithoutCallingAdaptor() {
    Response create =
        resource.createUser("Bearer tok", "userName,,emails", null, user("alice"));
    assertEquals(400, create.getStatus());
    assertEquals("invalidValue", ((ScimError) create.getEntity()).getScimType());

    Response replace =
        resource.replaceUser("Bearer tok", null, "alice", null, "groups..value", user("alice"));
    assertEquals(400, replace.getStatus());
    assertEquals("invalidValue", ((ScimError) replace.getEntity()).getScimType());

    Response patch =
        resource.patchUser("Bearer tok", null, "alice", "userName,", null, new ScimPatchRequest());
    assertEquals(400, patch.getStatus());
    assertEquals("invalidValue", ((ScimError) patch.getEntity()).getScimType());

    verify(adaptor, never()).createUser(any(ScimUser.class));
    verify(adaptor, never()).replaceUser(any(), any(), any());
    verify(adaptor, never()).patchUser(any(), any(), any());
  }
}
