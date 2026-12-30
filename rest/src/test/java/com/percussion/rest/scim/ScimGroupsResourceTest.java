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

/** SCIM Groups resource: bearer delegation, ETag/meta.version, If-Match 412, and status contracts (#9124, #9194). */
@Tag("UnitTest")
public class ScimGroupsResourceTest {

  private IScimProvisioningAdaptor adaptor;
  private ScimGroupsResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IScimProvisioningAdaptor.class);
    resource = new ScimGroupsResource(adaptor);
  }

  private static ScimGroup group(String name) {
    ScimGroup group = new ScimGroup();
    group.setId(name);
    group.setDisplayName(name);
    return group;
  }

  @Test
  public void unauthenticatedReturnsScim401() {
    doThrow(ScimException.unauthenticated()).when(adaptor).authenticate("Bearer bad");

    Response response = resource.getGroup("Bearer bad", null, "Editors", null, null);

    assertEquals(401, response.getStatus());
    assertTrue(response.getEntity() instanceof ScimError);
  }

  @Test
  public void readAndWriteEndpointsEnforceGroupScopes() {
    ScimTokenPrincipal reader =
        new ScimTokenPrincipal("tok", "Group auditor", List.of(ScimScopes.GROUPS_READ));
    when(adaptor.authenticate("Bearer tok")).thenReturn(reader);
    when(adaptor.getGroup("Editors")).thenReturn(group("Editors"));

    Response read = resource.getGroup("Bearer tok", null, "Editors", null, null);
    assertEquals(200, read.getStatus());
    verify(adaptor).requireScope(reader, ScimScopes.GROUPS_READ);

    doThrow(ScimException.forbiddenScope(ScimScopes.GROUPS_WRITE))
        .when(adaptor)
        .requireScope(reader, ScimScopes.GROUPS_WRITE);
    Response denied = resource.deleteGroup("Bearer tok", null, "Editors");
    assertEquals(403, denied.getStatus());
    assertTrue(denied.getEntity() instanceof ScimError);
    verify(adaptor).requireScope(reader, ScimScopes.GROUPS_WRITE);
    verify(adaptor, never()).deleteGroup("Editors", null);
  }

  @Test
  public void createGroupReturns201AndDelete204() {
    when(adaptor.createGroup(any(ScimGroup.class))).thenReturn(group("Editors"));

    assertEquals(
        201, resource.createGroup("Bearer tok", null, null, group("Editors")).getStatus());
    assertEquals(204, resource.deleteGroup("Bearer tok", null, "Editors").getStatus());

    verify(adaptor).createGroup(any(ScimGroup.class));
    verify(adaptor).deleteGroup("Editors", null);
  }

  @Test
  public void listAndPatchDelegate() {
    ScimGroupListResponse expected = new ScimGroupListResponse();
    expected.setResources(List.of(group("Editors")));
    when(adaptor.listGroups(null, 1, 100, "displayName", "ascending")).thenReturn(expected);
    ScimPatchOp op = new ScimPatchOp();
    op.setOp("add");
    op.setPath("members");
    when(adaptor.patchGroup("Editors", List.of(op), null)).thenReturn(group("Editors"));

    assertEquals(
        200,
        resource.listGroups("Bearer tok", null, 1, 100, "displayName", "ascending", null, null)
            .getStatus());
    ScimPatchRequest patchBody = new ScimPatchRequest();
    patchBody.setOperations(List.of(op));
    assertEquals(
        200,
        resource.patchGroup("Bearer tok", null, "Editors", null, null, patchBody).getStatus());
    verify(adaptor).listGroups(null, 1, 100, "displayName", "ascending");
    verify(adaptor).patchGroup("Editors", List.of(op), null);
  }

  @Test
  public void getGroupEtagHeaderMatchesMetaVersion() {
    ScimGroup editors = group("Editors");
    when(adaptor.getGroup("Editors")).thenReturn(editors);

    Response response = resource.getGroup("Bearer tok", null, "Editors", null, null);

    assertEquals(200, response.getStatus());
    String etag = response.getHeaderString("ETag");
    assertNotNull(etag);
    assertTrue(etag.startsWith("\"") && etag.endsWith("\""), "strong quoted ETag: " + etag);
    assertNotNull(editors.getMeta());
    assertEquals(etag, editors.getMeta().getVersion());
    assertEquals("Group", editors.getMeta().getResourceType());
  }

  @Test
  public void listGroupsAnnotatesEachResourceWithMetaVersion() {
    ScimGroupListResponse expected = new ScimGroupListResponse();
    expected.setResources(List.of(group("Editors"), group("Authors")));
    when(adaptor.listGroups(null, 1, 100, "displayName", "ascending")).thenReturn(expected);

    Response response = resource.listGroups("Bearer tok", null, 1, 100, "displayName", "ascending", null, null);

    assertEquals(200, response.getStatus());
    ScimGroupListResponse body = (ScimGroupListResponse) response.getEntity();
    for (ScimGroup item : body.getResources()) {
      assertNotNull(item.getMeta());
      assertEquals(ScimEtag.forGroup(item), item.getMeta().getVersion());
      assertEquals("Group", item.getMeta().getResourceType());
    }
  }

  @Test
  public void ifMatchHeaderIsDelegatedAndMismatchReturns412() {
    ScimGroup body = group("Editors");
    when(adaptor.replaceGroup("Editors", body, "\"g1\"")).thenReturn(group("Editors"));

    Response ok = resource.replaceGroup("Bearer tok", "\"g1\"", "Editors", null, null, body);
    assertEquals(200, ok.getStatus());
    verify(adaptor).replaceGroup("Editors", body, "\"g1\"");

    doThrow(ScimException.preconditionFailed("stale"))
        .when(adaptor)
        .patchGroup(eq("Editors"), any(), eq("\"old\""));
    ScimPatchRequest patchBody = new ScimPatchRequest();
    Response stalePatch =
        resource.patchGroup("Bearer tok", "\"old\"", "Editors", null, null, patchBody);
    assertEquals(412, stalePatch.getStatus());

    doThrow(ScimException.preconditionFailed("stale")).when(adaptor).deleteGroup("Editors", "\"old\"");
    Response staleDelete = resource.deleteGroup("Bearer tok", "\"old\"", "Editors");
    assertEquals(412, staleDelete.getStatus());
    assertEquals("412", ((ScimError) staleDelete.getEntity()).getStatus());
  }

  private static ScimGroup fullGroup(String name) {
    ScimGroup full = group(name);
    full.setExternalId("ext-" + name);
    ScimGroupRef member = new ScimGroupRef("alice");
    member.setRef("https://example.com/scim/v2/Users/alice");
    full.setMembers(List.of(member));
    return full;
  }

  @Test
  public void listGroupsAppliesAttributesProjection() {
    ScimGroupListResponse expected = new ScimGroupListResponse();
    expected.setResources(List.of(fullGroup("Editors")));
    when(adaptor.listGroups(null, 1, 100, null, null)).thenReturn(expected);

    Response response =
        resource.listGroups("Bearer tok", null, 1, 100, null, null, "displayName,members.value", null);

    assertEquals(200, response.getStatus());
    ScimGroup projected = ((ScimGroupListResponse) response.getEntity()).getResources().get(0);
    assertEquals(List.of(ScimGroup.SCHEMA), projected.getSchemas());
    assertEquals("Editors", projected.getId());
    assertEquals("Editors", projected.getDisplayName());
    assertEquals("alice", projected.getMembers().get(0).getValue());
    assertNull(projected.getMembers().get(0).getDisplay());
    assertNull(projected.getMembers().get(0).getRef());
    assertNull(projected.getExternalId());
  }

  @Test
  public void getGroupExcludedAttributesKeepsPreProjectionEtagAndMeta() {
    ScimGroup editors = fullGroup("Editors");
    String expectedEtag = ScimEtag.forGroup(editors);
    when(adaptor.getGroup("Editors")).thenReturn(editors);

    Response response =
        resource.getGroup("Bearer tok", null, "Editors", null, "members.$ref");

    assertEquals(200, response.getStatus());
    assertEquals(expectedEtag, response.getHeaderString("ETag"));
    ScimGroup projected = (ScimGroup) response.getEntity();
    assertEquals("Editors", projected.getDisplayName());
    assertEquals("alice", projected.getMembers().get(0).getValue());
    assertNull(projected.getMembers().get(0).getRef());
    assertNotNull(projected.getMeta());
    assertEquals(expectedEtag, projected.getMeta().getVersion());
  }

  @Test
  public void invalidProjectionReturns400WithoutCallingAdaptor() {
    Response response = resource.getGroup("Bearer tok", null, "Editors", "members..value", null);

    assertEquals(400, response.getStatus());
    assertEquals("invalidValue", ((ScimError) response.getEntity()).getScimType());
    verify(adaptor, never()).getGroup(any(String.class));

    Response listResponse =
        resource.listGroups("Bearer tok", null, 1, 100, null, null, null, "members,");
    assertEquals(400, listResponse.getStatus());
    verify(adaptor, never()).listGroups(any(), eq(1), eq(100), isNull(), isNull());
  }

  // ---------------------------------------------------------------------------------------------
  // POST /.search (#9365, RFC 7644 section 3.4.3)
  // ---------------------------------------------------------------------------------------------

  @Test
  public void searchGroupsDelegatesAndProjects() {
    ScimGroupListResponse expected = new ScimGroupListResponse();
    expected.setTotalResults(1);
    ScimGroup editors = fullGroup("Editors");
    expected.setResources(List.of(editors));
    ScimSearchRequest request = new ScimSearchRequest();
    request.setSchemas(List.of(ScimSearchRequest.SCHEMA));
    request.setFilter("displayName sw \"Ed\"");
    request.setStartIndex(1);
    request.setCount(10);
    request.setExcludedAttributes(List.of("members"));
    when(adaptor.searchGroups(request)).thenReturn(expected);

    Response response = resource.searchGroups("Bearer tok", request);

    assertEquals(200, response.getStatus());
    verify(adaptor).authenticate("Bearer tok");
    verify(adaptor).searchGroups(request);
    ScimGroup projected = ((ScimGroupListResponse) response.getEntity()).getResources().get(0);
    assertEquals("Editors", projected.getDisplayName());
    assertTrue(projected.getMembers().isEmpty());
    assertNotNull(projected.getMeta());
  }

  @Test
  public void searchGroupsInvalidBodyAndFilterReturn400() {
    assertEquals(400, resource.searchGroups("Bearer tok", null).getStatus());

    ScimSearchRequest request = new ScimSearchRequest();
    request.setCount(-5);
    assertEquals(400, resource.searchGroups("Bearer tok", request).getStatus());

    ScimSearchRequest badFilter = new ScimSearchRequest();
    badFilter.setFilter("bogus eq \"x\"");
    doThrow(ScimException.invalidFilter("unsupported"))
        .when(adaptor)
        .searchGroups(badFilter);
    Response response = resource.searchGroups("Bearer tok", badFilter);
    assertEquals(400, response.getStatus());
    assertEquals("invalidFilter", ((ScimError) response.getEntity()).getScimType());
    verify(adaptor).searchGroups(badFilter);
  }

  @Test
  public void searchGroupsUnauthenticatedReturns401() {
    doThrow(ScimException.unauthenticated()).when(adaptor).authenticate("Bearer bad");

    Response response = resource.searchGroups("Bearer bad", new ScimSearchRequest());

    assertEquals(401, response.getStatus());
    assertTrue(response.getEntity() instanceof ScimError);
  }

  @Test
  public void systemGroupDeleteReturns400() {
    doThrow(ScimException.invalidValue("System groups cannot be deleted: System"))
        .when(adaptor)
        .deleteGroup("System", null);

    Response response = resource.deleteGroup("Bearer tok", null, "System");

    assertEquals(400, response.getStatus());
    assertEquals("invalidValue", ((ScimError) response.getEntity()).getScimType());
  }

  // ---------------------------------------------------------------------------------------------
  // If-None-Match conditional GET and mutation response projection (#9486)
  // ---------------------------------------------------------------------------------------------

  @Test
  public void getGroupIfNoneMatchStrongMatchReturns304WithEtagAndNoBody() {
    ScimGroup editors = fullGroup("Editors");
    String etag = ScimEtag.forGroup(editors);
    when(adaptor.getGroup("Editors")).thenReturn(editors);

    Response response = resource.getGroup("Bearer tok", etag, "Editors", null, null);

    assertEquals(304, response.getStatus());
    assertEquals(etag, response.getHeaderString("ETag"));
    assertNull(response.getEntity());
  }

  @Test
  public void getGroupIfNoneMatchWeakListAndWildcardMatch() {
    ScimGroup editors = fullGroup("Editors");
    String etag = ScimEtag.forGroup(editors);
    when(adaptor.getGroup("Editors")).thenReturn(editors);

    Response weak = resource.getGroup("Bearer tok", "W/" + etag, "Editors", null, null);
    assertEquals(304, weak.getStatus());
    assertEquals(etag, weak.getHeaderString("ETag"));

    Response list =
        resource.getGroup(
            "Bearer tok", "\"other\", W/" + etag + ", \"third\"", "Editors", null, null);
    assertEquals(304, list.getStatus());
    assertEquals(etag, list.getHeaderString("ETag"));

    Response wildcard = resource.getGroup("Bearer tok", "*", "Editors", null, null);
    assertEquals(304, wildcard.getStatus());
    assertEquals(etag, wildcard.getHeaderString("ETag"));
  }

  @Test
  public void getGroupIfNoneMatchMismatchReturns200WithProjectedBodyAndEtag() {
    ScimGroup editors = fullGroup("Editors");
    String etag = ScimEtag.forGroup(editors);
    when(adaptor.getGroup("Editors")).thenReturn(editors);

    Response response =
        resource.getGroup("Bearer tok", "\"stale\"", "Editors", "displayName", null);

    assertEquals(200, response.getStatus());
    assertEquals(etag, response.getHeaderString("ETag"));
    ScimGroup projected = (ScimGroup) response.getEntity();
    assertEquals("Editors", projected.getDisplayName());
    assertNull(projected.getExternalId());
    assertTrue(projected.getMembers().isEmpty());
  }

  @Test
  public void createGroupAppliesProjectionKeepingPreProjectionEtag() {
    ScimGroup created = fullGroup("Editors");
    String expectedEtag = ScimEtag.forGroup(created);
    when(adaptor.createGroup(any(ScimGroup.class))).thenReturn(created);

    Response response = resource.createGroup("Bearer tok", "displayName", null, group("Editors"));

    assertEquals(201, response.getStatus());
    assertEquals(expectedEtag, response.getHeaderString("ETag"));
    ScimGroup projected = (ScimGroup) response.getEntity();
    assertEquals("Editors", projected.getDisplayName());
    assertNull(projected.getExternalId());
    assertTrue(projected.getMembers().isEmpty());
  }

  @Test
  public void replaceGroupAppliesExcludedAttributesKeepingPreProjectionEtag() {
    ScimGroup replaced = fullGroup("Editors");
    String expectedEtag = ScimEtag.forGroup(replaced);
    when(adaptor.replaceGroup(eq("Editors"), any(ScimGroup.class), isNull()))
        .thenReturn(replaced);

    Response response =
        resource.replaceGroup(
            "Bearer tok", null, "Editors", null, "members", group("Editors"));

    assertEquals(200, response.getStatus());
    assertEquals(expectedEtag, response.getHeaderString("ETag"));
    ScimGroup projected = (ScimGroup) response.getEntity();
    assertEquals("Editors", projected.getDisplayName());
    assertTrue(projected.getMembers().isEmpty());
  }

  @Test
  public void patchGroupAppliesProjectionKeepingPreProjectionEtag() {
    ScimGroup patched = fullGroup("Editors");
    String expectedEtag = ScimEtag.forGroup(patched);
    when(adaptor.patchGroup(eq("Editors"), any(), isNull())).thenReturn(patched);

    Response response =
        resource.patchGroup(
            "Bearer tok", null, "Editors", "displayName,members.value", null, new ScimPatchRequest());

    assertEquals(200, response.getStatus());
    assertEquals(expectedEtag, response.getHeaderString("ETag"));
    ScimGroup projected = (ScimGroup) response.getEntity();
    assertEquals("Editors", projected.getDisplayName());
    assertEquals("alice", projected.getMembers().get(0).getValue());
    assertNull(projected.getMembers().get(0).getRef());
    assertNull(projected.getMembers().get(0).getDisplay());
  }

  @Test
  public void invalidProjectionOnGroupMutationsReturns400WithoutCallingAdaptor() {
    Response create = resource.createGroup("Bearer tok", "displayName,", null, group("Editors"));
    assertEquals(400, create.getStatus());
    assertEquals("invalidValue", ((ScimError) create.getEntity()).getScimType());

    Response replace =
        resource.replaceGroup(
            "Bearer tok", null, "Editors", null, "members..value", group("Editors"));
    assertEquals(400, replace.getStatus());
    assertEquals("invalidValue", ((ScimError) replace.getEntity()).getScimType());

    Response patch =
        resource.patchGroup(
            "Bearer tok", null, "Editors", "members,", null, new ScimPatchRequest());
    assertEquals(400, patch.getStatus());
    assertEquals("invalidValue", ((ScimError) patch.getEntity()).getScimType());

    verify(adaptor, never()).createGroup(any(ScimGroup.class));
    verify(adaptor, never()).replaceGroup(any(), any(), any());
    verify(adaptor, never()).patchGroup(any(), any(), any());
  }
}
