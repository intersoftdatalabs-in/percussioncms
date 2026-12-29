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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@code POST /.search} SearchRequest DTO (#9365, RFC 7644 section 3.4.3): validation/defaults and
 * Jackson shapes (RFC array form and comma-separated string form for {@code attributes}/
 * {@code excludedAttributes}), plus Enterprise User extension JSON round-tripping (URN key,
 * manager object and bare-string forms).
 */
@Tag("UnitTest")
public class ScimSearchRequestTest {

  private static final ObjectMapper MAPPER = JsonMapper.builder().build();

  @Test
  public void defaultsMirrorGetListPagination() {
    ScimSearchRequest request = ScimSearchRequest.requireValid(new ScimSearchRequest());

    assertEquals(1, request.effectiveStartIndex());
    assertEquals(100, request.effectiveCount());
    assertNull(request.attributesParameter());
    assertNull(request.excludedAttributesParameter());
  }

  @Test
  public void validationRejectsMissingBodyWrongSchemasAndBadPagination() {
    assertEquals(400, assertThrows(ScimException.class, () -> ScimSearchRequest.requireValid(null)).getHttpStatus());

    ScimSearchRequest wrongSchemas = new ScimSearchRequest();
    wrongSchemas.setSchemas(List.of("urn:example:other"));
    ScimException schemaError =
        assertThrows(ScimException.class, () -> ScimSearchRequest.requireValid(wrongSchemas));
    assertEquals("invalidValue", schemaError.getScimType());

    ScimSearchRequest badStart = new ScimSearchRequest();
    badStart.setStartIndex(0);
    assertEquals(
        "invalidValue",
        assertThrows(ScimException.class, () -> ScimSearchRequest.requireValid(badStart)).getScimType());

    ScimSearchRequest badCount = new ScimSearchRequest();
    badCount.setCount(-1);
    assertEquals(
        "invalidValue",
        assertThrows(ScimException.class, () -> ScimSearchRequest.requireValid(badCount)).getScimType());

    // Recognized schemas URN (any case) and count=0 (adaptor "all" semantics) are valid.
    ScimSearchRequest ok = new ScimSearchRequest();
    ok.setSchemas(List.of(ScimSearchRequest.SCHEMA.toUpperCase(java.util.Locale.ROOT)));
    ok.setCount(0);
    ScimSearchRequest.requireValid(ok);
    assertEquals(0, ok.effectiveCount());
  }

  @Test
  public void attributesJoinToGetParameterForm() {
    ScimSearchRequest request = new ScimSearchRequest();
    request.setAttributes(List.of("userName", ScimEnterpriseUser.SCHEMA + ":department"));
    request.setExcludedAttributes(List.of("emails"));

    assertEquals("userName," + ScimEnterpriseUser.SCHEMA + ":department", request.attributesParameter());
    assertEquals("emails", request.excludedAttributesParameter());
  }

  @Test
  public void deserializesRfcArrayForm() throws Exception {
    String json =
        "{\"schemas\":[\"" + ScimSearchRequest.SCHEMA + "\"],"
            + "\"filter\":\"userName eq \\\"alice\\\"\",\"startIndex\":3,\"count\":50,"
            + "\"sortBy\":\"userName\",\"sortOrder\":\"descending\","
            + "\"attributes\":[\"userName\",\"" + ScimEnterpriseUser.SCHEMA + ":department\"],"
            + "\"excludedAttributes\":[\"emails\"]}";

    ScimSearchRequest request = MAPPER.readValue(json, ScimSearchRequest.class);

    assertEquals(List.of(ScimSearchRequest.SCHEMA), request.getSchemas());
    assertEquals("userName eq \"alice\"", request.getFilter());
    assertEquals(3, request.effectiveStartIndex());
    assertEquals(50, request.effectiveCount());
    assertEquals("descending", request.getSortOrder());
    assertEquals(2, request.getAttributes().size());
    assertEquals(List.of("emails"), request.getExcludedAttributes());
  }

  @Test
  public void deserializesCommaSeparatedStringForm() throws Exception {
    String json = "{\"attributes\":\"userName,emails.value\",\"excludedAttributes\":\"active\"}";

    ScimSearchRequest request = MAPPER.readValue(json, ScimSearchRequest.class);

    assertEquals(List.of("userName", "emails.value"), request.getAttributes());
    assertEquals("userName,emails.value", request.attributesParameter());
    assertEquals(List.of("active"), request.getExcludedAttributes());
  }

  @Test
  public void enterpriseExtensionSerializesUnderUrnKeyAndRoundTrips() throws Exception {
    ScimUser user = new ScimUser();
    user.setId("alice");
    user.setUserName("alice");
    ScimEnterpriseUser enterprise = new ScimEnterpriseUser();
    enterprise.setEmployeeNumber("E-100");
    enterprise.setDepartment("Engineering");
    ScimEnterpriseManager manager = new ScimEnterpriseManager("boss");
    manager.setDisplayName("Boss Person");
    enterprise.setManager(manager);
    user.setEnterpriseUser(enterprise);
    user.setSchemas(List.of(ScimUser.SCHEMA, ScimEnterpriseUser.SCHEMA));

    String json = MAPPER.writeValueAsString(user);
    assertTrue(json.contains("\"" + ScimEnterpriseUser.SCHEMA + "\""), json);
    assertTrue(json.contains("\"employeeNumber\":\"E-100\""), json);
    assertTrue(json.contains("\"department\":\"Engineering\""), json);
    assertTrue(json.contains("\"value\":\"boss\""), json);
    assertTrue(json.contains("\"displayName\":\"Boss Person\""), json);

    ScimUser parsed = MAPPER.readValue(json, ScimUser.class);
    assertNotNull(parsed.getEnterpriseUser());
    assertEquals("E-100", parsed.getEnterpriseUser().getEmployeeNumber());
    assertEquals("Engineering", parsed.getEnterpriseUser().getDepartment());
    assertEquals("boss", parsed.getEnterpriseUser().getManager().getValue());
    assertEquals("Boss Person", parsed.getEnterpriseUser().getManager().getDisplayName());
    assertTrue(parsed.getSchemas().contains(ScimEnterpriseUser.SCHEMA));
  }

  @Test
  public void enterpriseManagerAcceptsBareStringForm() throws Exception {
    String json =
        "{\"userName\":\"alice\",\"" + ScimEnterpriseUser.SCHEMA + "\":"
            + "{\"employeeNumber\":\"E-100\",\"manager\":\"boss\"}}";

    ScimUser parsed = MAPPER.readValue(json, ScimUser.class);

    assertNotNull(parsed.getEnterpriseUser());
    assertEquals("E-100", parsed.getEnterpriseUser().getEmployeeNumber());
    assertEquals("boss", parsed.getEnterpriseUser().getManager().getValue());
    assertNull(parsed.getEnterpriseUser().getManager().getDisplayName());
  }

  @Test
  public void enterpriseManagerObjectFormIsCaseInsensitive() throws Exception {
    // SCIM attribute names are case-insensitive: VALUE/$REF/DISPLAYNAME (and the DISPLAY alias)
    // must resolve exactly like their canonical spellings instead of deserializing to empty.
    String json =
        "{\"userName\":\"alice\",\"" + ScimEnterpriseUser.SCHEMA + "\":"
            + "{\"manager\":{\"VALUE\":\"boss\","
            + "\"$REF\":\"https://example.com/scim/v2/Users/boss\","
            + "\"DISPLAYNAME\":\"Boss Person\"}}}";

    ScimUser parsed = MAPPER.readValue(json, ScimUser.class);

    assertNotNull(parsed.getEnterpriseUser());
    assertNotNull(parsed.getEnterpriseUser().getManager());
    assertEquals("boss", parsed.getEnterpriseUser().getManager().getValue());
    assertEquals(
        "https://example.com/scim/v2/Users/boss", parsed.getEnterpriseUser().getManager().getRef());
    assertEquals("Boss Person", parsed.getEnterpriseUser().getManager().getDisplayName());

    String aliasJson =
        "{\"userName\":\"alice\",\"" + ScimEnterpriseUser.SCHEMA + "\":"
            + "{\"manager\":{\"VaLuE\":\"alice\",\"DISPLAY\":\"Alice Chief\"}}}";

    ScimUser aliasParsed = MAPPER.readValue(aliasJson, ScimUser.class);

    assertEquals("alice", aliasParsed.getEnterpriseUser().getManager().getValue());
    assertEquals("Alice Chief", aliasParsed.getEnterpriseUser().getManager().getDisplayName());
  }

  @Test
  public void enterpriseScalarAndManagerKeysAreCaseInsensitive() throws Exception {
    // Regression (#9460 round 2): scalar enterprise keys (Department, EMPLOYEENUMBER, ...) were
    // case-sensitive while manager sub-keys were not, so a mixed-case POST silently dropped the
    // scalars and a mixed-case PUT erased them. The production mapper disables
    // FAIL_ON_UNKNOWN_PROPERTIES, so unknown keys must still be ignored (not fail binding).
    ObjectMapper productionLike =
        JsonMapper.builder().disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build();
    String json =
        "{\"userName\":\"alice\",\""
            + ScimEnterpriseUser.SCHEMA
            + "\":{\"Department\":\"Engineering\",\"EMPLOYEENUMBER\":\"E-200\","
            + "\"CostCenter\":\"CC-1\",\"ORGANIZATION\":\"Acme\",\"Division\":\"EMEA\","
            + "\"MANAGER\":{\"VaLuE\":\"boss\",\"$REF\":\"https://example.com/scim/v2/Users/boss\","
            + "\"DISPLAYNAME\":\"Boss Person\"},\"unknownThing\":\"ignored\"}}";

    ScimUser parsed = productionLike.readValue(json, ScimUser.class);

    assertNotNull(parsed.getEnterpriseUser());
    assertEquals("Engineering", parsed.getEnterpriseUser().getDepartment());
    assertEquals("E-200", parsed.getEnterpriseUser().getEmployeeNumber());
    assertEquals("CC-1", parsed.getEnterpriseUser().getCostCenter());
    assertEquals("Acme", parsed.getEnterpriseUser().getOrganization());
    assertEquals("EMEA", parsed.getEnterpriseUser().getDivision());
    assertEquals("boss", parsed.getEnterpriseUser().getManager().getValue());
    assertEquals(
        "https://example.com/scim/v2/Users/boss", parsed.getEnterpriseUser().getManager().getRef());
    assertEquals("Boss Person", parsed.getEnterpriseUser().getManager().getDisplayName());

    // Round-trip: values serialize back under their canonical names only.
    String serialized = productionLike.writeValueAsString(parsed);
    assertTrue(serialized.contains("\"department\":\"Engineering\""), serialized);
    assertTrue(serialized.contains("\"employeeNumber\":\"E-200\""), serialized);
    assertFalse(serialized.contains("\"Department\""), serialized);
    assertFalse(serialized.contains("\"EMPLOYEENUMBER\""), serialized);
    assertFalse(serialized.contains("unknownThing"), serialized);
  }

  @Test
  public void enterpriseUrnKeyIsCaseInsensitive() throws Exception {
    // Regression (#9460 round 3): the extension property bound only its exact-case URN name, so
    // an uppercase URN key was silently ignored (dropped on create, erased on PUT) while every
    // nested key already resolved case-insensitively. Bind the same payload under differently
    // cased URNs with production-mapper settings (unknown properties ignored).
    ObjectMapper productionLike =
        JsonMapper.builder().disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build();
    String upperUrn = ScimEnterpriseUser.SCHEMA.toUpperCase(java.util.Locale.ROOT);
    String json =
        "{\"userName\":\"alice\",\""
            + upperUrn
            + "\":{\"Department\":\"Engineering\",\"EMPLOYEENUMBER\":\"E-200\","
            + "\"MANAGER\":{\"VaLuE\":\"boss\"}}}";

    ScimUser parsed = productionLike.readValue(json, ScimUser.class);

    assertNotNull(parsed.getEnterpriseUser());
    assertEquals("Engineering", parsed.getEnterpriseUser().getDepartment());
    assertEquals("E-200", parsed.getEnterpriseUser().getEmployeeNumber());
    assertEquals("boss", parsed.getEnterpriseUser().getManager().getValue());

    // The annotation-driven binding also holds under a default (strict) mapper.
    ScimUser strictParsed = MAPPER.readValue(json, ScimUser.class);
    assertNotNull(strictParsed.getEnterpriseUser());
    assertEquals("Engineering", strictParsed.getEnterpriseUser().getDepartment());

    // Round-trip: values serialize back under the canonical URN name only.
    String serialized = productionLike.writeValueAsString(parsed);
    assertTrue(serialized.contains("\"" + ScimEnterpriseUser.SCHEMA + "\":"), serialized);
    assertFalse(serialized.contains(upperUrn), serialized);
  }

  @Test
  public void enterpriseExtensionSerializesWithoutEmptyProperty() throws Exception {
    ScimEnterpriseUser enterprise = new ScimEnterpriseUser();
    enterprise.setDepartment("Engineering");
    ScimEnterpriseManager manager = new ScimEnterpriseManager("boss");
    manager.setDisplayName("Boss Person");
    enterprise.setManager(manager);

    String json = MAPPER.writeValueAsString(enterprise);

    assertFalse(json.contains("\"empty\""), json);
    assertEquals(
        Set.of("department", "manager"), Set.copyOf(MAPPER.readTree(json).propertyNames()), json);
    assertEquals(
        Set.of("value", "displayName"),
        Set.copyOf(MAPPER.readTree(json).get("manager").propertyNames()),
        json);
  }

  @Test
  public void userWithoutEnterpriseSerializesNoExtensionKey() throws Exception {
    ScimUser user = new ScimUser();
    user.setUserName("alice");

    String json = MAPPER.writeValueAsString(user);

    assertTrue(!json.contains(ScimEnterpriseUser.SCHEMA), json);
  }
}
