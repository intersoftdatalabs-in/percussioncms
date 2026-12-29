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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * RFC 7644 section 3.9 {@code attributes} / {@code excludedAttributes} projection (#9275): minimum
 * set retention, include/exclude semantics, dot-path sub-attributes, case-insensitivity,
 * schema-qualified names, precedence, unsupported-name tolerance, and malformed-name rejection.
 */
@Tag("UnitTest")
public class ScimAttributeProjectionTest {

  private static ScimUser fullUser() {
    ScimUser user = new ScimUser();
    user.setId("alice");
    user.setUserName("alice");
    user.setDisplayName("Alice A");
    user.setExternalId("ext-1");
    user.setActive(Boolean.TRUE);
    user.setPassword("secret");
    user.setEmails(List.of(new ScimEmail("alice@example.com", "work", Boolean.TRUE)));
    ScimGroupRef editors = new ScimGroupRef("Editors");
    editors.setRef("https://example.com/scim/v2/Groups/Editors");
    user.setGroups(List.of(editors));
    ScimMeta meta = new ScimMeta("User", "\"v1\"");
    meta.setLocation("https://example.com/scim/v2/Users/alice");
    meta.setLastModified("2026-01-01T00:00:00Z");
    user.setMeta(meta);
    return user;
  }

  private static ScimGroup fullGroup() {
    ScimGroup group = new ScimGroup();
    group.setId("Editors");
    group.setDisplayName("Editors");
    group.setExternalId("grp-1");
    ScimGroupRef alice = new ScimGroupRef("alice");
    alice.setRef("https://example.com/scim/v2/Users/alice");
    group.setMembers(List.of(alice));
    ScimMeta meta = new ScimMeta("Group", "\"v2\"");
    meta.setLocation("https://example.com/scim/v2/Groups/Editors");
    meta.setLastModified("2026-01-02T00:00:00Z");
    group.setMeta(meta);
    return group;
  }

  @Test
  public void includeRetainsOnlyRequestedPlusSchemasAndId() {
    ScimUser projected = ScimAttributeProjection.projectUser(fullUser(), "userName,emails.value", null);

    assertEquals(List.of(ScimUser.SCHEMA), projected.getSchemas());
    assertEquals("alice", projected.getId());
    assertEquals("alice", projected.getUserName());
    assertEquals("alice@example.com", projected.getEmails().get(0).getValue());
    assertNull(projected.getEmails().get(0).getType());
    assertNull(projected.getEmails().get(0).getPrimary());
    assertNull(projected.getDisplayName());
    assertNull(projected.getExternalId());
    assertNull(projected.getActive());
    assertTrue(projected.getGroups().isEmpty());
    assertNull(projected.getMeta());
    assertNull(projected.getPassword());
  }

  @Test
  public void includeIsCaseInsensitiveAndSchemaQualified() {
    ScimUser projected =
        ScimAttributeProjection.projectUser(
            fullUser(), " USERname , " + ScimUser.SCHEMA + ":DISPLAYNAME ", null);

    assertEquals("alice", projected.getUserName());
    assertEquals("Alice A", projected.getDisplayName());
    assertNull(projected.getExternalId());
  }

  @Test
  public void includeWholeComplexAttributeAndRequestedSubUnion() {
    ScimUser projected =
        ScimAttributeProjection.projectUser(fullUser(), "emails,groups.value,groups.display", null);

    assertEquals("work", projected.getEmails().get(0).getType());
    assertEquals(Boolean.TRUE, projected.getEmails().get(0).getPrimary());
    assertEquals("Editors", projected.getGroups().get(0).getValue());
    assertEquals("Editors", projected.getGroups().get(0).getDisplay());
    assertNull(projected.getGroups().get(0).getRef());
  }

  @Test
  public void includeMetaSubAttributeRetainsOnlyThatField() {
    ScimUser projected =
        ScimAttributeProjection.projectUser(fullUser(), "meta.lastModified,userName", null);

    assertNotNull(projected.getMeta());
    assertEquals("2026-01-01T00:00:00Z", projected.getMeta().getLastModified());
    assertNull(projected.getMeta().getResourceType());
    assertNull(projected.getMeta().getVersion());
    assertNull(projected.getMeta().getLocation());
  }

  @Test
  public void unsupportedWellFormedNamesAreIgnoredIncludingPasswordAndName() {
    ScimUser projected =
        ScimAttributeProjection.projectUser(fullUser(), "name.givenName,userName", null);
    assertEquals("alice", projected.getUserName());
    assertNull(projected.getDisplayName());

    ScimUser passwordOnly = ScimAttributeProjection.projectUser(fullUser(), "password", null);
    assertEquals("alice", passwordOnly.getId());
    assertEquals(List.of(ScimUser.SCHEMA), passwordOnly.getSchemas());
    assertNull(passwordOnly.getUserName());
    assertNull(passwordOnly.getPassword(), "password is write-only and must never be projected in");

    // A name qualified with another resource's schema is unsupported here and ignored.
    ScimUser wrongSchema =
        ScimAttributeProjection.projectUser(fullUser(), ScimGroup.SCHEMA + ":userName", null);
    assertNull(wrongSchema.getUserName());
    assertEquals("alice", wrongSchema.getId());
  }

  @Test
  public void excludeRemovesListedAttributesButNeverSchemasOrId() {
    ScimUser projected =
        ScimAttributeProjection.projectUser(
            fullUser(), null, "id,schemas,emails,externalId,meta.version");

    assertEquals(List.of(ScimUser.SCHEMA), projected.getSchemas());
    assertEquals("alice", projected.getId());
    assertTrue(projected.getEmails().isEmpty());
    assertNull(projected.getExternalId());
    assertEquals("alice", projected.getUserName());
    assertNotNull(projected.getMeta());
    assertNull(projected.getMeta().getVersion());
    assertEquals("User", projected.getMeta().getResourceType());
    assertNull(projected.getPassword());
  }

  @Test
  public void excludeSingleSubAttributes() {
    ScimGroup projected =
        ScimAttributeProjection.projectGroup(fullGroup(), null, "members.display,meta.lastModified");

    assertEquals("alice", projected.getMembers().get(0).getValue());
    assertNull(projected.getMembers().get(0).getDisplay());
    assertEquals("https://example.com/scim/v2/Users/alice", projected.getMembers().get(0).getRef());
    assertEquals("Editors", projected.getDisplayName());
    assertNotNull(projected.getMeta());
    assertNull(projected.getMeta().getLastModified());
  }

  @Test
  public void attributesTakesPrecedenceOverExcludedAttributes() {
    ScimUser projected =
        ScimAttributeProjection.projectUser(fullUser(), "userName", "userName,displayName,emails");

    assertEquals("alice", projected.getUserName());
    assertNull(projected.getDisplayName());
    assertTrue(projected.getEmails().isEmpty());
  }

  @Test
  public void blankAttributesFallsBackToExcludedAndBothBlankIsNoOp() {
    ScimUser excluded = ScimAttributeProjection.projectUser(fullUser(), "  ", "active");
    assertNull(excluded.getActive());
    assertEquals("alice", excluded.getUserName());

    ScimUser untouched = ScimAttributeProjection.projectUser(fullUser(), null, null);
    assertEquals("Alice A", untouched.getDisplayName());
    assertEquals("alice@example.com", untouched.getEmails().get(0).getValue());
    assertNotNull(untouched.getMeta());
  }

  @Test
  public void groupIncludeProjection() {
    ScimGroup projected =
        ScimAttributeProjection.projectGroup(fullGroup(), "displayName,members.$ref", null);

    assertEquals(List.of(ScimGroup.SCHEMA), projected.getSchemas());
    assertEquals("Editors", projected.getId());
    assertEquals("Editors", projected.getDisplayName());
    assertNull(projected.getExternalId());
    assertNull(projected.getMembers().get(0).getValue());
    assertNull(projected.getMembers().get(0).getDisplay());
    assertEquals("https://example.com/scim/v2/Users/alice", projected.getMembers().get(0).getRef());
  }

  @Test
  public void malformedAttributeNamesAreRejectedAsInvalidValue() {
    List<String> malformed =
        List.of(
            "userName,,displayName",
            ",userName",
            "userName,",
            ".userName",
            "userName.",
            "userName..value",
            "emails.value.extra",
            "emails[value eq \"work\"]",
            "user name",
            "1userName",
            "emails. value",
            ":userName",
            "userName:",
            "bad prefix:userName",
            "a".repeat(257));
    for (String attributes : malformed) {
      ScimException error =
          assertThrows(
              ScimException.class,
              () -> ScimAttributeProjection.projectUser(fullUser(), attributes, null),
              attributes);
      assertEquals(400, error.getHttpStatus(), attributes);
      assertEquals("invalidValue", error.getScimType(), attributes);
      assertTrue(error.getMessage().contains("attributes"), attributes);
    }

    ScimException excludedError =
        assertThrows(
            ScimException.class,
            () -> ScimAttributeProjection.projectGroup(fullGroup(), null, "members..value"));
    assertEquals(400, excludedError.getHttpStatus());
    assertEquals("invalidValue", excludedError.getScimType());
    assertTrue(excludedError.getMessage().contains("excludedAttributes"));
  }

  @Test
  public void projectedOutCollectionsAreOmittedFromSerializedJson() {
    ObjectMapper mapper = JsonMapper.builder().build();

    String userJson =
        mapper.writeValueAsString(ScimAttributeProjection.projectUser(fullUser(), "userName", null));
    assertTrue(userJson.contains("\"userName\":\"alice\""), userJson);
    assertTrue(userJson.contains("\"schemas\""), userJson);
    assertTrue(userJson.contains("\"id\":\"alice\""), userJson);
    assertTrue(!userJson.contains("\"emails\""), userJson);
    assertTrue(!userJson.contains("\"groups\""), userJson);
    assertTrue(!userJson.contains("\"meta\""), userJson);
    assertTrue(!userJson.contains("\"displayName\""), userJson);
    assertTrue(!userJson.contains("secret"), userJson);

    String groupJson =
        mapper.writeValueAsString(
            ScimAttributeProjection.projectGroup(fullGroup(), null, "members"));
    assertTrue(groupJson.contains("\"displayName\":\"Editors\""), groupJson);
    assertTrue(!groupJson.contains("\"members\""), groupJson);

    // Included collections still serialize with their retained sub-attributes only.
    String includedJson =
        mapper.writeValueAsString(
            ScimAttributeProjection.projectUser(fullUser(), "emails.value", null));
    assertTrue(includedJson.contains("\"value\":\"alice@example.com\""), includedJson);
    assertTrue(!includedJson.contains("\"type\""), includedJson);
  }

  private static ScimUser enterpriseUser() {
    ScimUser user = fullUser();
    ScimEnterpriseUser enterprise = new ScimEnterpriseUser();
    enterprise.setEmployeeNumber("E-100");
    enterprise.setCostCenter("CC-9");
    enterprise.setOrganization("Acme");
    enterprise.setDivision("EMEA");
    enterprise.setDepartment("Engineering");
    ScimEnterpriseManager manager = new ScimEnterpriseManager("boss");
    manager.setRef("https://example.com/scim/v2/Users/boss");
    manager.setDisplayName("Boss Person");
    enterprise.setManager(manager);
    user.setEnterpriseUser(enterprise);
    List<String> schemas = new java.util.ArrayList<>(user.getSchemas());
    schemas.add(ScimEnterpriseUser.SCHEMA);
    user.setSchemas(schemas);
    return user;
  }

  @Test
  public void enterpriseIncludeBareQualifiedWholeUrnAndManagerSubAttributes() {
    // Bare enterprise names select enterprise attributes (no core name collisions).
    ScimUser bare = ScimAttributeProjection.projectUser(enterpriseUser(), "department,manager.value", null);
    assertNotNull(bare.getEnterpriseUser());
    assertEquals("Engineering", bare.getEnterpriseUser().getDepartment());
    assertNull(bare.getEnterpriseUser().getEmployeeNumber());
    assertEquals("boss", bare.getEnterpriseUser().getManager().getValue());
    assertNull(bare.getEnterpriseUser().getManager().getRef());
    assertNull(bare.getEnterpriseUser().getManager().getDisplayName());
    assertTrue(bare.getSchemas().contains(ScimEnterpriseUser.SCHEMA));
    assertNull(bare.getUserName());

    // Schema-qualified enterprise names.
    ScimUser qualified =
        ScimAttributeProjection.projectUser(
            enterpriseUser(), ScimEnterpriseUser.SCHEMA + ":employeeNumber", null);
    assertEquals("E-100", qualified.getEnterpriseUser().getEmployeeNumber());
    assertNull(qualified.getEnterpriseUser().getDepartment());
    assertNull(qualified.getEnterpriseUser().getManager());

    // The extension URN alone selects the whole extension.
    ScimUser whole =
        ScimAttributeProjection.projectUser(enterpriseUser(), ScimEnterpriseUser.SCHEMA, null);
    assertNotNull(whole.getEnterpriseUser());
    assertEquals("Acme", whole.getEnterpriseUser().getOrganization());
    assertEquals("Boss Person", whole.getEnterpriseUser().getManager().getDisplayName());

    // Whole manager selects every manager sub-attribute.
    ScimUser managerWhole =
        ScimAttributeProjection.projectUser(enterpriseUser(), "manager", null);
    assertEquals(
        "https://example.com/scim/v2/Users/boss",
        managerWhole.getEnterpriseUser().getManager().getRef());
    assertNull(managerWhole.getEnterpriseUser().getDepartment());
  }

  @Test
  public void enterpriseExcludedAndDroppedWhenNotRequested() {
    ScimUser excluded =
        ScimAttributeProjection.projectUser(
            enterpriseUser(), null, "department," + ScimEnterpriseUser.SCHEMA + ":manager.displayName");
    assertEquals("alice", excluded.getUserName());
    assertNotNull(excluded.getEnterpriseUser());
    assertNull(excluded.getEnterpriseUser().getDepartment());
    assertEquals("boss", excluded.getEnterpriseUser().getManager().getValue());
    assertNull(excluded.getEnterpriseUser().getManager().getDisplayName());
    assertTrue(excluded.getSchemas().contains(ScimEnterpriseUser.SCHEMA));

    ScimUser dropped = ScimAttributeProjection.projectUser(enterpriseUser(), "userName", null);
    assertNull(dropped.getEnterpriseUser());
    assertEquals(List.of(ScimUser.SCHEMA), dropped.getSchemas());

    ScimUser allExcluded =
        ScimAttributeProjection.projectUser(
            enterpriseUser(),
            null,
            "employeeNumber,costCenter,organization,division,department,manager");
    assertNull(allExcluded.getEnterpriseUser());
    assertEquals(List.of(ScimUser.SCHEMA), allExcluded.getSchemas());
  }

  @Test
  public void adaptorDefaultOverloadsProjectDelegatedResults() {
    IScimProvisioningAdaptor adaptor = mock(IScimProvisioningAdaptor.class, org.mockito.Answers.CALLS_REAL_METHODS);
    when(adaptor.getUser("alice")).thenReturn(fullUser());
    ScimUserListResponse list = new ScimUserListResponse();
    list.setResources(List.of(fullUser()));
    when(adaptor.listUsers(null, 1, 100, null, null)).thenReturn(list);
    when(adaptor.getGroup("Editors")).thenReturn(fullGroup());
    ScimGroupListResponse groupList = new ScimGroupListResponse();
    groupList.setResources(List.of(fullGroup()));
    when(adaptor.listGroups(null, 1, 100, null, null)).thenReturn(groupList);

    ScimUser user = adaptor.getUser("alice", "userName", null);
    assertEquals("alice", user.getUserName());
    assertNull(user.getDisplayName());

    assertNull(adaptor.listUsers(null, 1, 100, null, null, "userName", null).getResources().get(0).getDisplayName());
    assertEquals(
        "Editors", adaptor.getGroup("Editors", "displayName", null).getDisplayName());
    assertNull(
        adaptor.listGroups(null, 1, 100, null, null, "displayName", null).getResources().get(0).getExternalId());
  }
}
