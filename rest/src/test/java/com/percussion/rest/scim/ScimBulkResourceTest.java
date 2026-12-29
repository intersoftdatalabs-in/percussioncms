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
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.ws.rs.core.Response;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * SCIM 2.0 bulk operations (#9242, RFC 7644 section 3.7): bearer auth, bounded operations/payload
 * ({@code 413} before any execution), {@code bulkId} definition/reference resolution in paths,
 * membership values, and {@code $ref}/{@code display} positions (#9297), {@code failOnErrors}
 * abort thresholds, per-operation RFC status entries, and {@code version} → {@code If-Match}
 * delegation.
 */
@Tag("UnitTest")
public class ScimBulkResourceTest {

  private IScimProvisioningAdaptor adaptor;
  private ScimBulkResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IScimProvisioningAdaptor.class);
    resource = new ScimBulkResource(adaptor);
    when(adaptor.createUser(any(ScimUser.class)))
        .thenAnswer(
            inv -> {
              ScimUser body = inv.getArgument(0);
              return user(body.getUserName());
            });
    when(adaptor.createGroup(any(ScimGroup.class)))
        .thenAnswer(
            inv -> {
              ScimGroup body = inv.getArgument(0);
              return group(body.getDisplayName());
            });
  }

  private static ScimUser user(String name) {
    ScimUser user = new ScimUser();
    user.setId(name);
    user.setUserName(name);
    user.setActive(Boolean.TRUE);
    return user;
  }

  private static ScimGroup group(String name) {
    ScimGroup group = new ScimGroup();
    group.setId(name);
    group.setDisplayName(name);
    return group;
  }

  private static ScimBulkOperation op(
      String method, String bulkId, String path, Object data) {
    ScimBulkOperation op = new ScimBulkOperation();
    op.setMethod(method);
    op.setBulkId(bulkId);
    op.setPath(path);
    op.setData(data);
    return op;
  }

  private static Map<String, Object> userData(String name) {
    Map<String, Object> data = new LinkedHashMap<>();
    data.put("userName", name);
    data.put("active", Boolean.TRUE);
    return data;
  }

  private static Map<String, Object> groupData(String name) {
    Map<String, Object> data = new LinkedHashMap<>();
    data.put("displayName", name);
    return data;
  }

  private static ScimBulkRequest request(Integer failOnErrors, List<ScimBulkOperation> ops) {
    ScimBulkRequest request = new ScimBulkRequest();
    request.setFailOnErrors(failOnErrors);
    request.setOperations(ops);
    return request;
  }

  private static ScimBulkResponse body(Response response) {
    assertEquals(200, response.getStatus());
    return (ScimBulkResponse) response.getEntity();
  }

  private static final ObjectMapper TEST_MAPPER = JsonMapper.builder().build();

  private static String toJson(ScimBulkRequest req) {
    return req == null ? null : TEST_MAPPER.writeValueAsString(req);
  }

  private Response callBulk(String authorization, ScimBulkRequest req) {
    return resource.bulk(authorization, toJson(req));
  }

  @Test
  public void unauthenticatedReturnsScim401AndExecutesNothing() {
    doThrow(ScimException.unauthenticated()).when(adaptor).authenticate("Bearer bad");

    Response response =
        callBulk("Bearer bad", request(null, List.of(op("POST", "u1", "/Users", userData("alice")))));

    assertEquals(401, response.getStatus());
    assertTrue(response.getEntity() instanceof ScimError);
    verify(adaptor, never()).createUser(any(ScimUser.class));
  }

  @Test
  public void bulkRequiresBulkScopeAndReports403WhenMissing() {
    ScimTokenPrincipal principal =
        new ScimTokenPrincipal("tok", "Connector", List.of(ScimScopes.BULK));
    when(adaptor.authenticate("Bearer tok")).thenReturn(principal);
    doThrow(ScimException.forbiddenScope(ScimScopes.BULK))
        .when(adaptor)
        .requireScope(principal, ScimScopes.BULK);

    Response response =
        callBulk(
            "Bearer tok",
            request(null, List.of(op("POST", "u1", "/Users", userData("alice")))));

    assertEquals(403, response.getStatus());
    assertTrue(response.getEntity() instanceof ScimError);
    verify(adaptor).requireScope(principal, ScimScopes.BULK);
    verify(adaptor, never()).createUser(any(ScimUser.class));
  }

  @Test
  public void bulkEnforcesPerOperationResourceScopes() {
    ScimTokenPrincipal readOnlyBulk =
        new ScimTokenPrincipal(
            "tok",
            "Bulk reader",
            List.of(ScimScopes.BULK, ScimScopes.USERS_READ, ScimScopes.GROUPS_READ));
    when(adaptor.authenticate("Bearer tok")).thenReturn(readOnlyBulk);
    doThrow(ScimException.forbiddenScope(ScimScopes.USERS_WRITE))
        .when(adaptor)
        .requireScope(readOnlyBulk, ScimScopes.USERS_WRITE);

    Response response =
        callBulk(
            "Bearer tok",
            request(null, List.of(op("POST", "u1", "/Users", userData("alice")))));

    ScimBulkResponse bulk = body(response);
    assertEquals("403", bulk.getOperations().get(0).getStatus());
    verify(adaptor).requireScope(readOnlyBulk, ScimScopes.BULK);
    verify(adaptor).requireScope(readOnlyBulk, ScimScopes.USERS_WRITE);
    verify(adaptor, never()).createUser(any(ScimUser.class));
  }

  @Test
  public void bulkIdReferencesResolveInGroupsAndMembersValues() {
    Map<String, Object> groupWithMember = groupData("Editors");
    groupWithMember.put("members", List.of(Map.of("value", "bulkId:u1")));
    Map<String, Object> userInGroup = userData("alice");
    userInGroup.put("groups", List.of(Map.of("value", "bulkId:g1")));
    when(adaptor.replaceUser(eq("alice"), any(ScimUser.class), eq(null)))
        .thenReturn(user("alice"));

    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(
                    null,
                    List.of(
                        op("POST", "g1", "/Groups", groupData("Editors")),
                        op("POST", "u1", "/Users", userData("alice")),
                        op("POST", "g2", "/Groups", groupWithMember),
                        op("PUT", null, "/Users/alice", userInGroup)))));

    // The second group create saw the resolved member id; the PUT saw the resolved group id.
    ArgumentCaptor<ScimGroup> groupCaptor = ArgumentCaptor.forClass(ScimGroup.class);
    verify(adaptor, times(2)).createGroup(groupCaptor.capture());
    assertEquals("alice", groupCaptor.getAllValues().get(1).getMembers().get(0).getValue());

    ArgumentCaptor<ScimUser> replaceCaptor = ArgumentCaptor.forClass(ScimUser.class);
    verify(adaptor).replaceUser(eq("alice"), replaceCaptor.capture(), eq(null));
    assertEquals("Editors", replaceCaptor.getValue().getGroups().get(0).getValue());
    ArgumentCaptor<ScimUser> userCaptor = ArgumentCaptor.forClass(ScimUser.class);
    verify(adaptor).createUser(userCaptor.capture());
    assertTrue(userCaptor.getValue().getGroups().isEmpty());

    assertEquals(4, response.getOperations().size());
    assertEquals("201", response.getOperations().get(0).getStatus());
    assertEquals("g1", response.getOperations().get(0).getBulkId());
    assertEquals("/Groups/Editors", response.getOperations().get(0).getLocation());
    assertEquals("201", response.getOperations().get(2).getStatus());
    assertEquals("200", response.getOperations().get(3).getStatus());
    ScimUser created = (ScimUser) response.getOperations().get(1).getResponse();
    assertNotNull(created.getMeta());
    assertEquals("User", created.getMeta().getResourceType());
    assertEquals(ScimEtag.forUser(created), created.getMeta().getVersion());
  }

  @Test
  public void bulkIdReferenceResolvesInPathForPutPatchAndDelete() {
    when(adaptor.replaceUser(eq("alice"), any(ScimUser.class), eq("\"v9\"")))
        .thenReturn(user("alice"));
    when(adaptor.patchGroup(eq("Editors"), any(), eq(null))).thenReturn(group("Editors"));

    Map<String, Object> patchData = new LinkedHashMap<>();
    patchData.put(
        "Operations",
        List.of(
            Map.of(
                "op", "add",
                "path", "members",
                "value", List.of(Map.of("value", "bulkId:u1")))));

    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(
                    0,
                    List.of(
                        op("POST", "g1", "/Groups", groupData("Editors")),
                        op("POST", "u1", "/Users", userData("alice")),
                        bulkPut("/Users/bulkId:u1", "\"v9\""),
                        op("PATCH", null, "/Groups/bulkId:g1", patchData),
                        op("DELETE", null, "/Users/bulkId:u1", null)))));

    verify(adaptor).replaceUser(eq("alice"), any(ScimUser.class), eq("\"v9\""));
    verify(adaptor).deleteUser("alice", null);
    ArgumentCaptor<List<ScimPatchOp>> patchCaptor = ArgumentCaptor.forClass(List.class);
    verify(adaptor).patchGroup(eq("Editors"), patchCaptor.capture(), eq(null));
    Object patchValue = patchCaptor.getValue().get(0).getValue();
    assertTrue(patchValue instanceof List<?>);
    assertEquals("alice", ((Map<?, ?>) ((List<?>) patchValue).get(0)).get("value"));

    assertEquals(List.of("201", "201", "200", "200", "204"),
        response.getOperations().stream().map(ScimBulkOperationResult::getStatus).toList());
    assertNull(response.getOperations().get(4).getResponse());
  }

  private static ScimBulkOperation bulkPut(String path, String version) {
    ScimBulkOperation op = op("PUT", null, path, userData("alice"));
    op.setVersion(version);
    return op;
  }

  @Test
  public void unresolvedAndTypeMismatchedBulkIdsFailOnlyThatOperation() {
    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(
                    0,
                    List.of(
                        op("POST", "u1", "/Users", userData("alice")),
                        op("DELETE", null, "/Groups/bulkId:u1", null),
                        op("DELETE", null, "/Users/bulkId:missing", null),
                        op("DELETE", null, "/Users/alice", null)))));

    assertEquals(List.of("201", "400", "400", "204"),
        response.getOperations().stream().map(ScimBulkOperationResult::getStatus).toList());
    ScimError mismatch = (ScimError) response.getOperations().get(1).getResponse();
    assertEquals("invalidValue", mismatch.getScimType());
    verify(adaptor, never()).deleteGroup(any(), any());
    verify(adaptor, times(1)).deleteUser("alice", null);
  }

  @Test
  public void bulkIdReferencesResolveInRefAndDisplayPositions() {
    Map<String, Object> userRefOnly = userData("alice");
    userRefOnly.put("groups", List.of(Map.of("$ref", "bulkId:g1")));
    Map<String, Object> groupUrlRefOnly = groupData("Reviewers");
    groupUrlRefOnly.put("members", List.of(Map.of("$ref", "/Users/bulkId:u1")));
    Map<String, Object> userAllPositions = userData("alice");
    userAllPositions.put(
        "groups",
        List.of(
            Map.of(
                "value",
                "bulkId:g1",
                "display",
                "bulkId:g1",
                "$ref",
                "https://idp.example.com/scim/v2/Groups/bulkId:g1")));
    when(adaptor.replaceUser(eq("alice"), any(ScimUser.class), eq(null)))
        .thenReturn(user("alice"));

    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(
                    null,
                    List.of(
                        op("POST", "g1", "/Groups", groupData("Editors")),
                        op("POST", "u1", "/Users", userRefOnly),
                        op("POST", "g2", "/Groups", groupUrlRefOnly),
                        op("PUT", null, "/Users/alice", userAllPositions)))));

    // The $ref-only user create saw the resolved value and $ref (the adaptor reads value alone).
    ArgumentCaptor<ScimUser> userCaptor = ArgumentCaptor.forClass(ScimUser.class);
    verify(adaptor).createUser(userCaptor.capture());
    ScimGroupRef createdGroupRef = userCaptor.getValue().getGroups().get(0);
    assertEquals("Editors", createdGroupRef.getValue());
    assertEquals("Editors", createdGroupRef.getRef());

    // The URL-form member $ref resolved in place and populated the member value.
    ArgumentCaptor<ScimGroup> groupCaptor = ArgumentCaptor.forClass(ScimGroup.class);
    verify(adaptor, times(2)).createGroup(groupCaptor.capture());
    ScimGroupRef createdMemberRef = groupCaptor.getAllValues().get(1).getMembers().get(0);
    assertEquals("alice", createdMemberRef.getValue());
    assertEquals("/Users/alice", createdMemberRef.getRef());

    // The replace resolved value, display, and the absolute-URL $ref token.
    ArgumentCaptor<ScimUser> replaceCaptor = ArgumentCaptor.forClass(ScimUser.class);
    verify(adaptor).replaceUser(eq("alice"), replaceCaptor.capture(), eq(null));
    ScimGroupRef replacedRef = replaceCaptor.getValue().getGroups().get(0);
    assertEquals("Editors", replacedRef.getValue());
    assertEquals("Editors", replacedRef.getDisplay());
    assertEquals("https://idp.example.com/scim/v2/Groups/Editors", replacedRef.getRef());

    assertEquals(
        List.of("201", "201", "201", "200"),
        response.getOperations().stream().map(ScimBulkOperationResult::getStatus).toList());
  }

  @Test
  public void bulkIdRefOnlyPatchValuesResolveAndPopulateValue() {
    when(adaptor.patchGroup(eq("Editors"), any(), eq(null))).thenReturn(group("Editors"));
    when(adaptor.patchUser(eq("alice"), any(), eq(null))).thenReturn(user("alice"));

    Map<String, Object> groupPatch = new LinkedHashMap<>();
    groupPatch.put(
        "Operations",
        List.of(
            Map.of(
                "op", "add", "path", "members", "value", List.of(Map.of("$ref", "/Users/bulkId:u1")))));
    Map<String, Object> userPatch = new LinkedHashMap<>();
    userPatch.put(
        "Operations",
        List.of(
            Map.of(
                "op",
                "add",
                "path",
                "groups",
                "value",
                List.of(Map.of("$ref", "bulkId:g1", "display", "bulkId:g1")))));

    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(
                    0,
                    List.of(
                        op("POST", "u1", "/Users", userData("alice")),
                        op("POST", "g1", "/Groups", groupData("Editors")),
                        op("PATCH", null, "/Groups/bulkId:g1", groupPatch),
                        op("PATCH", null, "/Users/bulkId:u1", userPatch)))));

    ArgumentCaptor<List<ScimPatchOp>> groupPatchCaptor = ArgumentCaptor.forClass(List.class);
    verify(adaptor).patchGroup(eq("Editors"), groupPatchCaptor.capture(), eq(null));
    Map<?, ?> memberEntry =
        (Map<?, ?>) ((List<?>) groupPatchCaptor.getValue().get(0).getValue()).get(0);
    assertEquals("alice", memberEntry.get("value"));
    assertEquals("/Users/alice", memberEntry.get("$ref"));

    ArgumentCaptor<List<ScimPatchOp>> userPatchCaptor = ArgumentCaptor.forClass(List.class);
    verify(adaptor).patchUser(eq("alice"), userPatchCaptor.capture(), eq(null));
    Map<?, ?> groupEntry =
        (Map<?, ?>) ((List<?>) userPatchCaptor.getValue().get(0).getValue()).get(0);
    assertEquals("Editors", groupEntry.get("value"));
    assertEquals("Editors", groupEntry.get("$ref"));
    assertEquals("Editors", groupEntry.get("display"));

    assertEquals(
        List.of("201", "201", "200", "200"),
        response.getOperations().stream().map(ScimBulkOperationResult::getStatus).toList());
  }

  private static Map<String, Object> userWithManager(String name, Object manager) {
    Map<String, Object> data = userData(name);
    Map<String, Object> enterprise = new LinkedHashMap<>();
    enterprise.put("department", "Engineering");
    enterprise.put("manager", manager);
    data.put(ScimEnterpriseUser.SCHEMA, enterprise);
    return data;
  }

  @Test
  public void bulkIdManagerReferenceResolvesOnCreateReplaceAndPatch() {
    when(adaptor.replaceUser(eq("alice"), any(ScimUser.class), eq(null)))
        .thenReturn(user("alice"));
    when(adaptor.patchUser(eq("alice"), any(), eq(null))).thenReturn(user("alice"));

    Map<String, Object> patchManagerValue = new LinkedHashMap<>();
    patchManagerValue.put(
        "Operations",
        List.of(
            Map.of(
                "op",
                "replace",
                "path",
                ScimEnterpriseUser.SCHEMA + ":manager.value",
                "value",
                "bulkId:boss")));
    Map<String, Object> patchWholeManager = new LinkedHashMap<>();
    patchWholeManager.put(
        "Operations",
        List.of(
            Map.of(
                "op",
                "replace",
                "path",
                ScimEnterpriseUser.SCHEMA + ":manager",
                "value",
                "bulkId:boss")));
    Map<String, Object> patchWholeExtension = new LinkedHashMap<>();
    patchWholeExtension.put(
        "Operations",
        List.of(
            Map.of(
                "op",
                "replace",
                "path",
                ScimEnterpriseUser.SCHEMA,
                "value",
                Map.of("MANAGER", Map.of("value", "bulkId:boss")))));
    Map<String, Object> patchPathless = new LinkedHashMap<>();
    patchPathless.put(
        "Operations",
        List.of(
            Map.of(
                "op",
                "replace",
                "value",
                Map.of(
                    ScimEnterpriseUser.SCHEMA,
                    Map.of("manager", Map.of("$ref", "/Users/bulkId:boss"))))));

    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(
                    0,
                    List.of(
                        op("POST", "boss", "/Users", userData("boss")),
                        op(
                            "POST",
                            "a1",
                            "/Users",
                            userWithManager("alice", Map.of("value", "bulkId:boss"))),
                        op(
                            "PUT",
                            null,
                            "/Users/alice",
                            userWithManager(
                                "alice", Map.of("$ref", "/Users/bulkId:boss"))),
                        op("PATCH", null, "/Users/bulkId:a1", patchManagerValue),
                        op("PATCH", null, "/Users/alice", patchWholeManager),
                        op("PATCH", null, "/Users/alice", patchWholeExtension),
                        op("PATCH", null, "/Users/alice", patchPathless)))));

    // Create saw the manager bulkId resolved to the created boss id (never the literal token).
    ArgumentCaptor<ScimUser> createCaptor = ArgumentCaptor.forClass(ScimUser.class);
    verify(adaptor, times(2)).createUser(createCaptor.capture());
    ScimEnterpriseManager createdManager =
        createCaptor.getAllValues().get(1).getEnterpriseUser().getManager();
    assertEquals("boss", createdManager.getValue());

    // Replace carried the manager only by $ref: both $ref and value resolved to the created id.
    ArgumentCaptor<ScimUser> replaceCaptor = ArgumentCaptor.forClass(ScimUser.class);
    verify(adaptor).replaceUser(eq("alice"), replaceCaptor.capture(), eq(null));
    ScimEnterpriseManager replacedManager =
        replaceCaptor.getValue().getEnterpriseUser().getManager();
    assertEquals("boss", replacedManager.getValue());
    assertEquals("/Users/boss", replacedManager.getRef());

    ArgumentCaptor<List<ScimPatchOp>> patchCaptor = ArgumentCaptor.captor();
    verify(adaptor, times(4)).patchUser(eq("alice"), patchCaptor.capture(), eq(null));
    List<List<ScimPatchOp>> patchCalls = patchCaptor.getAllValues();
    // manager.value scalar path
    assertEquals("boss", patchCalls.get(0).get(0).getValue());
    // whole-manager bare-string form
    assertEquals("boss", patchCalls.get(1).get(0).getValue());
    // whole-extension body (manager key in upper case)
    Map<?, ?> wholeExtManager =
        (Map<?, ?>) ((Map<?, ?>) patchCalls.get(2).get(0).getValue()).get("MANAGER");
    assertEquals("boss", wholeExtManager.get("value"));
    // pathless body addressed by the extension URN, manager carried only by $ref
    Map<?, ?> pathlessExt =
        (Map<?, ?>) ((Map<?, ?>) patchCalls.get(3).get(0).getValue()).get(ScimEnterpriseUser.SCHEMA);
    Map<?, ?> pathlessManager = (Map<?, ?>) pathlessExt.get("manager");
    assertEquals("boss", pathlessManager.get("value"));
    assertEquals("/Users/boss", pathlessManager.get("$ref"));

    assertEquals(
        List.of("201", "201", "200", "200", "200", "200", "200"),
        response.getOperations().stream().map(ScimBulkOperationResult::getStatus).toList());
  }

  @Test
  public void uppercaseEnterpriseUrnKeyBindsOnBulkCreateAndReplace() {
    // Regression (#9460 round 3): a differently-cased enterprise URN key must bind through the
    // bulk data conversion (Map -> ScimUser) exactly like the REST create/PUT paths, instead
    // of dropping the extension on create and erasing it on replace.
    when(adaptor.replaceUser(eq("alice"), any(ScimUser.class), eq(null)))
        .thenReturn(user("alice"));
    String upperUrn = ScimEnterpriseUser.SCHEMA.toUpperCase(java.util.Locale.ROOT);
    Map<String, Object> createData = userData("alice");
    createData.put(
        upperUrn, Map.of("department", "Engineering", "employeeNumber", "E-200"));
    Map<String, Object> replaceData = userData("alice");
    replaceData.put(upperUrn, Map.of("department", "Operations"));

    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(
                    null,
                    List.of(
                        op("POST", null, "/Users", createData),
                        op("PUT", null, "/Users/alice", replaceData)))));

    ArgumentCaptor<ScimUser> createCaptor = ArgumentCaptor.forClass(ScimUser.class);
    verify(adaptor).createUser(createCaptor.capture());
    assertNotNull(createCaptor.getValue().getEnterpriseUser());
    assertEquals("Engineering", createCaptor.getValue().getEnterpriseUser().getDepartment());
    assertEquals("E-200", createCaptor.getValue().getEnterpriseUser().getEmployeeNumber());

    ArgumentCaptor<ScimUser> replaceCaptor = ArgumentCaptor.forClass(ScimUser.class);
    verify(adaptor).replaceUser(eq("alice"), replaceCaptor.capture(), eq(null));
    assertNotNull(replaceCaptor.getValue().getEnterpriseUser());
    assertEquals("Operations", replaceCaptor.getValue().getEnterpriseUser().getDepartment());

    assertEquals(
        List.of("201", "200"),
        response.getOperations().stream().map(ScimBulkOperationResult::getStatus).toList());
  }

  @Test
  public void unresolvedForwardAndMismatchedManagerBulkIdsFailWithoutPersistingLiteral() {
    when(adaptor.patchUser(eq("alice"), any(), eq(null))).thenReturn(user("alice"));
    Map<String, Object> patchMissing = new LinkedHashMap<>();
    patchMissing.put(
        "Operations",
        List.of(
            Map.of(
                "op",
                "replace",
                "path",
                ScimEnterpriseUser.SCHEMA + ":manager.value",
                "value",
                "bulkId:missing")));

    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(
                    0,
                    List.of(
                        // Forward reference: boss is not created yet when alice is processed.
                        op(
                            "POST",
                            "a1",
                            "/Users",
                            userWithManager("alice", Map.of("value", "bulkId:boss"))),
                        op("POST", "g1", "/Groups", groupData("Editors")),
                        // Type mismatch: a group bulkId cannot be a manager (a user).
                        op(
                            "POST",
                            "a2",
                            "/Users",
                            userWithManager("bob", Map.of("value", "bulkId:g1"))),
                        op("PATCH", null, "/Users/alice", patchMissing)))));

    assertEquals(
        List.of("400", "201", "400", "400"),
        response.getOperations().stream().map(ScimBulkOperationResult::getStatus).toList());
    for (int i : List.of(0, 2, 3)) {
      assertEquals(
          "invalidValue",
          ((ScimError) response.getOperations().get(i).getResponse()).getScimType());
    }
    // No user was created from the failing manager references and no PATCH reached the adaptor:
    // the literal bulkId: token was never persisted.
    verify(adaptor, never()).createUser(any(ScimUser.class));
    verify(adaptor, never()).patchUser(any(), any(), any());
  }

  @Test
  public void unresolvedAndMismatchedBulkIdRefsFailOnlyThatOperation() {
    Map<String, Object> missingRefGroup = groupData("Reviewers");
    missingRefGroup.put("members", List.of(Map.of("$ref", "/Users/bulkId:missing")));
    Map<String, Object> wrongCollectionGroup = groupData("Approvers");
    wrongCollectionGroup.put("members", List.of(Map.of("$ref", "/Groups/bulkId:u1")));
    Map<String, Object> userRefToUser = userData("bob");
    userRefToUser.put("groups", List.of(Map.of("$ref", "bulkId:u1")));
    Map<String, Object> plainRefUser = userData("carol");
    plainRefUser.put(
        "groups", List.of(Map.of("value", "Admins", "$ref", "/Groups/Admins")));

    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(
                    0,
                    List.of(
                        op("POST", "u1", "/Users", userData("alice")),
                        op("POST", null, "/Groups", missingRefGroup),
                        op("POST", null, "/Groups", wrongCollectionGroup),
                        op("POST", null, "/Users", userRefToUser),
                        op("POST", null, "/Users", plainRefUser)))));

    assertEquals(
        List.of("201", "400", "400", "400", "201"),
        response.getOperations().stream().map(ScimBulkOperationResult::getStatus).toList());
    for (int i = 1; i <= 3; i++) {
      assertEquals(
          "invalidValue",
          ((ScimError) response.getOperations().get(i).getResponse()).getScimType());
    }
    verify(adaptor, never()).createGroup(any(ScimGroup.class));
    verify(adaptor, times(2)).createUser(any(ScimUser.class));

    // A non-bulkId $ref passes through unchanged alongside its plain value.
    ArgumentCaptor<ScimUser> userCaptor = ArgumentCaptor.forClass(ScimUser.class);
    verify(adaptor, times(2)).createUser(userCaptor.capture());
    ScimGroupRef plainRef = userCaptor.getAllValues().get(1).getGroups().get(0);
    assertEquals("Admins", plainRef.getValue());
    assertEquals("/Groups/Admins", plainRef.getRef());
  }

  @Test
  public void urlFormRefDecodesPercentEncodedBulkIds() {
    Map<String, Object> userInSpacedGroup = userData("bob");
    userInSpacedGroup.put("groups", List.of(Map.of("$ref", "/Groups/bulkId:g%201")));
    Map<String, Object> groupWithSlashUser = groupData("Reviewers");
    groupWithSlashUser.put("members", List.of(Map.of("$ref", "/Users/bulkId:u%2F1")));
    Map<String, Object> groupWithMalformedRef = groupData("Broken");
    groupWithMalformedRef.put("members", List.of(Map.of("$ref", "/Users/bulkId:u%ZZ1")));

    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(
                    0,
                    List.of(
                        op("POST", "g 1", "/Groups", groupData("Content Editors")),
                        op("POST", "u/1", "/Users", userData("alice")),
                        op("POST", null, "/Users", userInSpacedGroup),
                        op("POST", null, "/Groups", groupWithSlashUser),
                        op("POST", null, "/Groups", groupWithMalformedRef)))));

    // Encoded tokens decode for lookup; the resolved URL re-encodes the created id.
    ArgumentCaptor<ScimUser> userCaptor = ArgumentCaptor.forClass(ScimUser.class);
    verify(adaptor, times(2)).createUser(userCaptor.capture());
    ScimGroupRef spacedRef = userCaptor.getAllValues().get(1).getGroups().get(0);
    assertEquals("Content Editors", spacedRef.getValue());
    assertEquals("/Groups/Content%20Editors", spacedRef.getRef());

    ArgumentCaptor<ScimGroup> groupCaptor = ArgumentCaptor.forClass(ScimGroup.class);
    verify(adaptor, times(2)).createGroup(groupCaptor.capture());
    ScimGroupRef slashRef = groupCaptor.getAllValues().get(1).getMembers().get(0);
    assertEquals("alice", slashRef.getValue());
    assertEquals("/Users/alice", slashRef.getRef());

    // A malformed escape stays raw and fails that operation as unresolved.
    assertEquals(
        List.of("201", "201", "201", "201", "400"),
        response.getOperations().stream().map(ScimBulkOperationResult::getStatus).toList());
    assertEquals(
        "invalidValue",
        ((ScimError) response.getOperations().get(4).getResponse()).getScimType());
  }

  @Test
  public void bareRefKeepsWholeBulkIdAndIgnoresQueryTokens() {
    Map<String, Object> groupBareSlashRef = groupData("Reviewers");
    groupBareSlashRef.put("members", List.of(Map.of("$ref", "bulkId:u/1")));
    Map<String, Object> userQueryRef = userData("carol");
    userQueryRef.put(
        "groups",
        List.of(Map.of("value", "Editors", "$ref", "/Groups/Editors?return=/Users/bulkId:missing")));

    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(
                    0,
                    List.of(
                        op("POST", "u", "/Users", userData("alice")),
                        op("POST", "u/1", "/Users", userData("bob")),
                        op("POST", null, "/Groups", groupBareSlashRef),
                        op("POST", null, "/Users", userQueryRef)))));

    // The bare token is the complete bulkId u/1 (bob), not its u prefix (alice).
    ArgumentCaptor<ScimGroup> groupCaptor = ArgumentCaptor.forClass(ScimGroup.class);
    verify(adaptor).createGroup(groupCaptor.capture());
    ScimGroupRef memberRef = groupCaptor.getValue().getMembers().get(0);
    assertEquals("bob", memberRef.getValue());
    assertEquals("bob", memberRef.getRef());

    // A bulkId token inside the query string is not a resource reference: pass through.
    ArgumentCaptor<ScimUser> userCaptor = ArgumentCaptor.forClass(ScimUser.class);
    verify(adaptor, times(3)).createUser(userCaptor.capture());
    ScimGroupRef queryRef = userCaptor.getAllValues().get(2).getGroups().get(0);
    assertEquals("Editors", queryRef.getValue());
    assertEquals("/Groups/Editors?return=/Users/bulkId:missing", queryRef.getRef());

    assertEquals(
        List.of("201", "201", "201", "201"),
        response.getOperations().stream().map(ScimBulkOperationResult::getStatus).toList());
  }

  @Test
  public void bareRefWithQueryCharsAndNonFinalRefSegment() {
    Map<String, Object> groupBareQueryRef = groupData("Reviewers");
    groupBareQueryRef.put("members", List.of(Map.of("$ref", "bulkId:u?1")));
    Map<String, Object> userNonFinalRef = userData("carol");
    userNonFinalRef.put(
        "groups", List.of(Map.of("value", "Editors", "$ref", "/Groups/bulkId:g1/members")));
    Map<String, Object> userNonFinalRefOnly = userData("dave");
    userNonFinalRefOnly.put("groups", List.of(Map.of("$ref", "/Groups/bulkId:g1/members")));

    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(
                    0,
                    List.of(
                        op("POST", "u", "/Users", userData("alice")),
                        op("POST", "u?1", "/Users", userData("bob")),
                        op("POST", "g1", "/Groups", groupData("Editors")),
                        op("POST", null, "/Groups", groupBareQueryRef),
                        op("POST", null, "/Users", userNonFinalRef),
                        op("POST", null, "/Users", userNonFinalRefOnly)))));

    // The bare token is the complete bulkId u?1 (bob), not its u prefix (alice).
    ArgumentCaptor<ScimGroup> groupCaptor = ArgumentCaptor.forClass(ScimGroup.class);
    verify(adaptor, times(2)).createGroup(groupCaptor.capture());
    ScimGroupRef memberRef = groupCaptor.getAllValues().get(1).getMembers().get(0);
    assertEquals("bob", memberRef.getValue());
    assertEquals("bob", memberRef.getRef());

    // A non-final-segment token is no membership reference: value and $ref pass through,
    // and a $ref-only entry gains no inferred value.
    ArgumentCaptor<ScimUser> userCaptor = ArgumentCaptor.forClass(ScimUser.class);
    verify(adaptor, times(4)).createUser(userCaptor.capture());
    ScimGroupRef carolRef = userCaptor.getAllValues().get(2).getGroups().get(0);
    assertEquals("Editors", carolRef.getValue());
    assertEquals("/Groups/bulkId:g1/members", carolRef.getRef());
    ScimGroupRef daveRef = userCaptor.getAllValues().get(3).getGroups().get(0);
    assertNull(daveRef.getValue());
    assertEquals("/Groups/bulkId:g1/members", daveRef.getRef());

    assertEquals(
        List.of("201", "201", "201", "201", "201", "201"),
        response.getOperations().stream().map(ScimBulkOperationResult::getStatus).toList());
  }

  @Test
  public void failOnErrorsAbsentDefaultsToAbortOnFirstError() {
    doThrow(ScimException.uniqueness("User already exists: alice"))
        .when(adaptor)
        .createUser(any(ScimUser.class));

    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(
                    null,
                    List.of(
                        op("POST", "u1", "/Users", userData("alice")),
                        op("POST", "g1", "/Groups", groupData("Editors"))))));

    assertEquals(1, response.getOperations().size());
    assertEquals("409", response.getOperations().get(0).getStatus());
    assertEquals(
        "uniqueness", ((ScimError) response.getOperations().get(0).getResponse()).getScimType());
    verify(adaptor, never()).createGroup(any(ScimGroup.class));
  }

  @Test
  public void failOnErrorsThresholdAndZeroDisableAbort() {
    doThrow(ScimException.uniqueness("duplicate")).when(adaptor).createUser(any(ScimUser.class));

    ScimBulkResponse two =
        body(
            callBulk(
                "Bearer tok",
                request(
                    2,
                    List.of(
                        op("POST", "u1", "/Users", userData("alice")),
                        op("POST", "u2", "/Users", userData("bob")),
                        op("POST", "g1", "/Groups", groupData("Editors"))))));
    assertEquals(2, two.getOperations().size());
    verify(adaptor, never()).createGroup(any(ScimGroup.class));

    ScimBulkResponse all =
        body(
            callBulk(
                "Bearer tok",
                request(
                    0,
                    List.of(
                        op("POST", "u1", "/Users", userData("alice")),
                        op("POST", "g1", "/Groups", groupData("Editors"))))));
    assertEquals(List.of("409", "201"),
        all.getOperations().stream().map(ScimBulkOperationResult::getStatus).toList());
  }

  @Test
  public void operationLimitReturns413BeforeExecutingAnything() {
    List<ScimBulkOperation> ops = new ArrayList<>();
    for (int i = 0; i < ScimDiscovery.MAX_BULK_OPERATIONS + 1; i++) {
      ops.add(op("POST", null, "/Users", userData("user" + i)));
    }

    Response response = callBulk("Bearer tok", request(0, ops));

    assertEquals(413, response.getStatus());
    assertEquals("413", ((ScimError) response.getEntity()).getStatus());
    verify(adaptor, never()).createUser(any(ScimUser.class));
  }

  @Test
  public void payloadLimitReturns413BeforeExecutingAnything() {
    Map<String, Object> huge = userData("alice");
    huge.put("externalId", "x".repeat(ScimDiscovery.MAX_BULK_PAYLOAD_SIZE));

    Response response =
        callBulk("Bearer tok", request(0, List.of(op("POST", "u1", "/Users", huge))));

    assertEquals(413, response.getStatus());
    assertEquals("413", ((ScimError) response.getEntity()).getStatus());
    verify(adaptor, never()).createUser(any(ScimUser.class));
  }

  @Test
  public void malformedRequestsReturnTopLevel400() {
    assertEquals(400, callBulk("Bearer tok", null).getStatus());
    assertEquals(400, callBulk("Bearer tok", request(null, List.of())).getStatus());
    assertEquals(400, callBulk("Bearer tok", request(-1, List.of(op("POST", null, "/Users", userData("alice"))))).getStatus());
    verify(adaptor, never()).createUser(any(ScimUser.class));
  }

  @Test
  public void unsupportedMethodPathAndDuplicateBulkIdFailPerOperation() {
    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(
                    0,
                    List.of(
                        op("GET", null, "/Users", null),
                        op("POST", null, "/Widgets", Map.of()),
                        op("POST", null, "/Users/alice", userData("alice")),
                        op("PUT", null, "/Users", userData("alice")),
                        op("POST", "u1", "/Users", userData("alice")),
                        op("POST", "u1", "/Users", userData("bob"))))));

    assertEquals(List.of("400", "400", "400", "400", "201", "400"),
        response.getOperations().stream().map(ScimBulkOperationResult::getStatus).toList());
    assertEquals("invalidPath", ((ScimError) response.getOperations().get(1).getResponse()).getScimType());
    assertEquals("invalidPath", ((ScimError) response.getOperations().get(2).getResponse()).getScimType());
    verify(adaptor, times(1)).createUser(any(ScimUser.class));
  }

  @Test
  public void missingDataFailsPerOperation() {
    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(0, List.of(op("POST", "u1", "/Users", null)))));

    assertEquals("400", response.getOperations().get(0).getStatus());
    assertEquals("invalidValue", ((ScimError) response.getOperations().get(0).getResponse()).getScimType());
    verify(adaptor, never()).createUser(any(ScimUser.class));
  }

  @Test
  public void bulkResponseSerializesAsRfc7644Json() throws Exception {
    ObjectMapper mapper = JsonMapper.builder().build();
    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(0, List.of(op("POST", "u1", "/Users", userData("alice"))))));

    String json = mapper.writeValueAsString(response);
    assertTrue(json.contains(ScimBulkResponse.SCHEMA), json);
    assertTrue(json.contains("\"Operations\""), json);
    assertTrue(json.contains("\"bulkId\":\"u1\""), json);
    assertTrue(json.contains("\"status\":\"201\""), json);
    assertTrue(json.contains("\"version\""), json);
    assertTrue(json.contains("\"location\":\"/Users/alice\""), json);
  }

  @Test
  public void percentEncodedPathIdsAreDecodedBeforeAdaptorLookup() {
    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(
                    0,
                    List.of(
                        op("DELETE", null, "/Groups/Content%20Editors", null),
                        op("DELETE", null, "/Users/alice+bob", null),
                        op("DELETE", null, "/Users/%ZZ", null)))));

    assertEquals(List.of("204", "204", "400"),
        response.getOperations().stream().map(ScimBulkOperationResult::getStatus).toList());
    verify(adaptor).deleteGroup("Content Editors", null);
    // A literal '+' in a path segment is a plus, not a form-encoded space.
    verify(adaptor).deleteUser("alice+bob", null);
  }

  @Test
  public void locationsResolveAgainstRequestBaseUriWhenUriInfoPresent() throws Exception {
    jakarta.ws.rs.core.UriInfo uriInfo = mock(jakarta.ws.rs.core.UriInfo.class);
    when(uriInfo.getBaseUri())
        .thenReturn(java.net.URI.create("http://localhost/Rhythmyx/services/"));
    java.lang.reflect.Field field = ScimBulkResource.class.getDeclaredField("uriInfo");
    field.setAccessible(true);
    field.set(resource, uriInfo);

    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(0, List.of(op("POST", "u1", "/Users", userData("alice"))))));

    assertEquals(
        "http://localhost/Rhythmyx/services/scim/v2/Users/alice",
        response.getOperations().get(0).getLocation());
    ScimUser created = (ScimUser) response.getOperations().get(0).getResponse();
    assertEquals(
        "http://localhost/Rhythmyx/services/scim/v2/Users/alice",
        created.getMeta().getLocation());
  }

  @Test
  public void whitespacePaddedOversizedBodiesReturn413BeforeDeserialization() {
    String json = toJson(request(0, List.of(op("POST", "u1", "/Users", userData("alice")))));
    String padded = "{" + " ".repeat(ScimDiscovery.MAX_BULK_PAYLOAD_SIZE) + json.substring(1);

    Response response = resource.bulk("Bearer tok", padded);

    assertEquals(413, response.getStatus());
    verify(adaptor, never()).createUser(any(ScimUser.class));
  }

  @Test
  public void supplementaryUnicodePathIdsSurviveDecoding() {
    String globe = "Editors\uD83C\uDF0D";
    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(
                    0,
                    List.of(
                        op("DELETE", null, "/Groups/" + globe, null),
                        op("DELETE", null, "/Groups/Editors%F0%9F%8C%8D", null)))));

    assertEquals(List.of("204", "204"),
        response.getOperations().stream().map(ScimBulkOperationResult::getStatus).toList());
    verify(adaptor, times(2)).deleteGroup(globe, null);
  }

  @Test
  public void successfulResultsCarryResultVersionFromResourceEtag() {
    ScimBulkResponse response =
        body(
            callBulk(
                "Bearer tok",
                request(0, List.of(op("POST", "u1", "/Users", userData("alice"))))));

    ScimBulkOperationResult result = response.getOperations().get(0);
    ScimUser created = (ScimUser) result.getResponse();
    assertNotNull(result.getVersion());
    assertEquals(created.getMeta().getVersion(), result.getVersion());
    assertEquals(ScimEtag.forUser(created), result.getVersion());
  }

  @Test
  public void patchResultsCarryMetaLocationAndVersionForUserAndGroup() {
    when(adaptor.patchUser(eq("alice"), any(), eq("\"v1\""))).thenReturn(user("alice"));
    when(adaptor.patchGroup(eq("Editors"), any(), eq("\"v2\""))).thenReturn(group("Editors"));
    ScimBulkOperation userPatch =
        op(
            "PATCH",
            null,
            "/Users/alice",
            Map.of("Operations", List.of(Map.of("op", "replace", "path", "active", "value", false))));
    userPatch.setVersion("\"v1\"");
    ScimBulkOperation groupPatch =
        op(
            "PATCH",
            null,
            "/Groups/Editors",
            Map.of("Operations", List.of(Map.of("op", "replace", "path", "displayName", "value", "Editors"))));
    groupPatch.setVersion("\"v2\"");

    ScimBulkResponse response =
        body(callBulk("Bearer tok", request(0, List.of(userPatch, groupPatch))));

    ScimBulkOperationResult userResult = response.getOperations().get(0);
    assertEquals("200", userResult.getStatus());
    assertEquals("/Users/alice", userResult.getLocation());
    ScimUser patchedUser = (ScimUser) userResult.getResponse();
    assertNotNull(patchedUser.getMeta());
    assertEquals("User", patchedUser.getMeta().getResourceType());
    assertEquals(ScimEtag.forUser(patchedUser), userResult.getVersion());
    assertEquals(patchedUser.getMeta().getVersion(), userResult.getVersion());

    ScimBulkOperationResult groupResult = response.getOperations().get(1);
    assertEquals("200", groupResult.getStatus());
    assertEquals("/Groups/Editors", groupResult.getLocation());
    ScimGroup patchedGroup = (ScimGroup) groupResult.getResponse();
    assertNotNull(patchedGroup.getMeta());
    assertEquals("Group", patchedGroup.getMeta().getResourceType());
    assertEquals(ScimEtag.forGroup(patchedGroup), groupResult.getVersion());
    assertEquals(patchedGroup.getMeta().getVersion(), groupResult.getVersion());
  }

  @Test
  public void missingAdaptorReturns503ScimError() {
    Response response =
        new ScimBulkResource()
            .bulk("Bearer tok", toJson(request(0, List.of(op("POST", null, "/Users", userData("alice"))))));

    assertEquals(503, response.getStatus());
    assertTrue(response.getEntity() instanceof ScimError);
  }
}
