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
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.percussion.rest.scim.ScimServiceProviderConfig.ScimAuthenticationScheme;
import jakarta.ws.rs.core.Response;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * SCIM 2.0 RFC 7644 discovery endpoints (#9194): bearer auth enforcement, capability flags that
 * match real server support, ResourceTypes/Schemas list and one-by-id lookups, 404/503 mapping,
 * and the serialized RFC payload shape.
 */
@Tag("UnitTest")
public class ScimDiscoveryResourceTest {

  private IScimProvisioningAdaptor adaptor;
  private ScimDiscoveryResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IScimProvisioningAdaptor.class);
    resource = new ScimDiscoveryResource(adaptor);
  }

  @Test
  public void unauthenticatedReturnsScim401() {
    doThrow(ScimException.unauthenticated()).when(adaptor).authenticate("Bearer bad");

    Response response = resource.serviceProviderConfig("Bearer bad");

    assertEquals(401, response.getStatus());
    assertEquals("Bearer", response.getHeaderString("WWW-Authenticate"));
    ScimError error = (ScimError) response.getEntity();
    assertEquals("401", error.getStatus());
    assertEquals(ScimError.SCHEMA, error.getSchemas().get(0));
  }

  @Test
  public void serviceProviderConfigReflectsRealCapabilities() {
    Response response = resource.serviceProviderConfig("Bearer tok");

    assertEquals(200, response.getStatus());
    verify(adaptor).authenticate("Bearer tok");
    ScimServiceProviderConfig config = (ScimServiceProviderConfig) response.getEntity();
    assertEquals(List.of(ScimServiceProviderConfig.SCHEMA), config.getSchemas());
    assertTrue(config.getPatch().isSupported());
    assertTrue(config.getBulk().isSupported());
    assertEquals(ScimDiscovery.MAX_BULK_OPERATIONS, config.getBulk().getMaxOperations());
    assertEquals(ScimDiscovery.MAX_BULK_PAYLOAD_SIZE, config.getBulk().getMaxPayloadSize());
    assertTrue(config.getFilter().isSupported());
    assertEquals(ScimDiscovery.MAX_RESULTS, config.getFilter().getMaxResults());
    assertTrue(config.getChangePassword().isSupported());
    assertTrue(config.getSort().isSupported());
    assertTrue(config.getEtag().isSupported());
    List<ScimAuthenticationScheme> schemes = config.getAuthenticationSchemes();
    assertEquals(1, schemes.size());
    assertEquals("oauthbearertoken", schemes.get(0).getType());
    assertTrue(schemes.get(0).isPrimary());
    assertNotNull(config.getMeta());
    assertEquals("ServiceProviderConfig", config.getMeta().getResourceType());
  }

  @Test
  public void resourceTypesListAndOneById() {
    Response list = resource.resourceTypes("Bearer tok");

    assertEquals(200, list.getStatus());
    ScimResourceTypeListResponse body = (ScimResourceTypeListResponse) list.getEntity();
    assertEquals(2, body.getTotalResults());
    assertEquals(2, body.getResources().size());
    ScimResourceType user = body.getResources().get(0);
    assertEquals("User", user.getId());
    assertEquals("/Users", user.getEndpoint());
    assertEquals(ScimUser.SCHEMA, user.getSchema());
    assertEquals("ResourceType", user.getMeta().getResourceType());
    assertEquals("Group", body.getResources().get(1).getId());

    Response one = resource.resourceType("Bearer tok", "User");
    assertEquals(200, one.getStatus());
    assertEquals("User", ((ScimResourceType) one.getEntity()).getId());

    Response missing = resource.resourceType("Bearer tok", "Widget");
    assertEquals(404, missing.getStatus());
    assertEquals("404", ((ScimError) missing.getEntity()).getStatus());
  }

  @Test
  public void schemasListAndOneByUrn() {
    Response list = resource.schemas("Bearer tok");

    assertEquals(200, list.getStatus());
    ScimSchemaListResponse body = (ScimSchemaListResponse) list.getEntity();
    assertEquals(3, body.getTotalResults());
    ScimSchema userSchema = body.getResources().get(0);
    assertEquals(ScimUser.SCHEMA, userSchema.getId());
    assertEquals("User", userSchema.getName());
    assertTrue(userSchema.getAttributes().stream().anyMatch(a -> "userName".equals(a.getName())));
    assertTrue(userSchema.getAttributes().stream().anyMatch(a -> "emails".equals(a.getName())));
    ScimSchemaAttribute emails =
        userSchema.getAttributes().stream()
            .filter(a -> "emails".equals(a.getName()))
            .findFirst()
            .orElseThrow();
    assertTrue(emails.getMultiValued());
    assertNotNull(emails.getSubAttributes());
    assertEquals("Schema", userSchema.getMeta().getResourceType());

    Response one = resource.schema("Bearer tok", ScimGroup.SCHEMA);
    assertEquals(200, one.getStatus());
    ScimSchema groupSchema = (ScimSchema) one.getEntity();
    assertEquals(ScimGroup.SCHEMA, groupSchema.getId());
    assertTrue(groupSchema.getAttributes().stream().anyMatch(a -> "members".equals(a.getName())));

    Response missing = resource.schema("Bearer tok", "urn:example:unknown");
    assertEquals(404, missing.getStatus());
  }

  @Test
  public void userResourceTypeAdvertisesOptionalEnterpriseExtension() {
    ScimResourceType user = (ScimResourceType) resource.resourceType("Bearer tok", "User").getEntity();

    assertNotNull(user.getSchemaExtensions());
    assertEquals(1, user.getSchemaExtensions().size());
    ScimSchemaExtension extension = user.getSchemaExtensions().get(0);
    assertEquals(ScimEnterpriseUser.SCHEMA, extension.getSchema());
    assertEquals(Boolean.FALSE, extension.getRequired());

    // Group carries no schema extensions.
    ScimResourceType group =
        (ScimResourceType) resource.resourceType("Bearer tok", "Group").getEntity();
    assertNull(group.getSchemaExtensions());
  }

  @Test
  public void enterpriseSchemaListedAndFetchableByUrn() {
    Response list = resource.schemas("Bearer tok");
    ScimSchemaListResponse body = (ScimSchemaListResponse) list.getEntity();
    ScimSchema enterprise = body.getResources().get(2);
    assertEquals(ScimEnterpriseUser.SCHEMA, enterprise.getId());
    assertTrue(
        enterprise.getAttributes().stream().anyMatch(a -> "employeeNumber".equals(a.getName())));
    assertTrue(
        enterprise.getAttributes().stream().anyMatch(a -> "department".equals(a.getName())));

    Response one = resource.schema("Bearer tok", ScimEnterpriseUser.SCHEMA);
    assertEquals(200, one.getStatus());
    ScimSchema schema = (ScimSchema) one.getEntity();
    ScimSchemaAttribute manager =
        schema.getAttributes().stream()
            .filter(a -> "manager".equals(a.getName()))
            .findFirst()
            .orElseThrow();
    assertNotNull(manager.getSubAttributes());
    assertTrue(manager.getSubAttributes().stream().anyMatch(a -> "value".equals(a.getName())));
    assertTrue(manager.getSubAttributes().stream().anyMatch(a -> "$ref".equals(a.getName())));
    assertTrue(
        manager.getSubAttributes().stream().anyMatch(a -> "displayName".equals(a.getName())));
    // Every enterprise attribute is optional (extension is required:false on the ResourceType).
    assertTrue(schema.getAttributes().stream().noneMatch(ScimSchemaAttribute::getRequired));
  }

  @Test
  public void discoveryDocumentsSerializeAsRfc7644Json() throws Exception {
    ObjectMapper mapper = JsonMapper.builder().build();

    String configJson =
        mapper.writeValueAsString(
            (ScimServiceProviderConfig) resource.serviceProviderConfig("Bearer tok").getEntity());
    assertTrue(configJson.contains(ScimServiceProviderConfig.SCHEMA), configJson);
    assertTrue(configJson.contains("\"patch\""), configJson);
    assertTrue(configJson.contains("\"supported\":true"), configJson);
    assertTrue(configJson.contains("\"etag\""), configJson);
    assertTrue(configJson.contains("oauthbearertoken"), configJson);

    String typesJson =
        mapper.writeValueAsString(
            (ScimResourceTypeListResponse) resource.resourceTypes("Bearer tok").getEntity());
    assertTrue(typesJson.contains("urn:ietf:params:scim:api:messages:2.0:ListResponse"), typesJson);
    assertTrue(typesJson.contains("\"Resources\""), typesJson);
    assertTrue(typesJson.contains("\"totalResults\":2"), typesJson);

    String schemaJson =
        mapper.writeValueAsString(
            (ScimSchema) resource.schema("Bearer tok", ScimUser.SCHEMA).getEntity());
    assertTrue(schemaJson.contains(ScimSchema.SCHEMA), schemaJson);
    assertTrue(schemaJson.contains("\"attributes\""), schemaJson);
    assertTrue(schemaJson.contains("\"subAttributes\""), schemaJson);
  }

  @Test
  public void missingAdaptorReturns503ScimError() {
    Response response = new ScimDiscoveryResource().serviceProviderConfig("Bearer tok");

    assertEquals(503, response.getStatus());
    assertTrue(response.getEntity() instanceof ScimError);
  }

  @Test
  public void authenticatedEventsDelegateToSharedAdaptorOnce() {
    resource.resourceTypes("Bearer tok");
    resource.schemas("Bearer tok");
    verify(adaptor, org.mockito.Mockito.times(2)).authenticate("Bearer tok");
  }
}
