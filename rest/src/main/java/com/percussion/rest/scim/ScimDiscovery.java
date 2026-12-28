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

import com.percussion.rest.scim.ScimServiceProviderConfig.ScimAuthenticationScheme;
import com.percussion.rest.scim.ScimServiceProviderConfig.ScimBulk;
import com.percussion.rest.scim.ScimServiceProviderConfig.ScimFilter;
import com.percussion.rest.scim.ScimServiceProviderConfig.ScimSupported;
import java.util.List;

/**
 * RFC 7644 discovery documents (ServiceProviderConfig, ResourceTypes, Schemas) for the CMS SCIM
 * 2.0 provisioning surface (#9194, parent #8977).
 *
 * <p>Capability flags are accurate for what the SCIM endpoints implement: PATCH, filtering with
 * the RFC 7644 filter grammar (eq/ne/co/sw/ew/pr/gt/ge/lt/le with and/or/not and grouping, #9195),
 * password updates, ETag/If-Match, bounded bulk operations, {@code POST /.search} (#9365), and
 * {@code sortBy}/{@code sortOrder} sorting (#9242) are supported. The User resource type advertises
 * the optional Enterprise User extension schema (#9365). Every call returns fresh DTO instances
 * because the resource annotates each document with request-scoped {@code meta.location}.
 */
public final class ScimDiscovery {

  public static final String RESOURCE_TYPE_USER = "User";
  public static final String RESOURCE_TYPE_GROUP = "Group";

  /** Maximum resources returned by a filtered/paged list request (mirrors the adaptor page cap). */
  public static final int MAX_RESULTS = 1000;

  /** Maximum operations accepted by one {@code POST /scim/v2/Bulk} request (#9242, RFC 7644 §3.7). */
  public static final int MAX_BULK_OPERATIONS = 100;

  /** Maximum serialized size, in bytes, of one {@code POST /scim/v2/Bulk} request body (#9242). */
  public static final int MAX_BULK_PAYLOAD_SIZE = 1024 * 1024;

  private ScimDiscovery() {}

  /** Capabilities of the CMS SCIM 2.0 provisioning surface (RFC 7643 section 5). */
  public static ScimServiceProviderConfig serviceProviderConfig() {
    ScimServiceProviderConfig config = new ScimServiceProviderConfig();
    config.setPatch(new ScimSupported(true));
    config.setBulk(new ScimBulk(true, MAX_BULK_OPERATIONS, MAX_BULK_PAYLOAD_SIZE));
    config.setFilter(new ScimFilter(true, MAX_RESULTS));
    config.setChangePassword(new ScimSupported(true));
    config.setSort(new ScimSupported(true));
    config.setEtag(new ScimSupported(true));
    config.setAuthenticationSchemes(
        List.of(
            new ScimAuthenticationScheme(
                "oauthbearertoken",
                "OAuth Bearer Token",
                "Admin-issued SCIM bearer token sent in the Authorization header",
                true)));
    return config;
  }

  /** The two resource types exposed by this server: User and Group (RFC 7643 section 6). */
  public static List<ScimResourceType> resourceTypes() {
    return List.of(resourceType(RESOURCE_TYPE_USER), resourceType(RESOURCE_TYPE_GROUP));
  }

  /**
   * One resource type by id ({@code User} or {@code Group}); {@code null} when unknown.
   */
  public static ScimResourceType resourceType(String id) {
    if (id == null) {
      return null;
    }
    String wanted = id.trim();
    if (RESOURCE_TYPE_USER.equalsIgnoreCase(wanted)) {
      ScimResourceType type =
          resourceType(
              RESOURCE_TYPE_USER,
              "/Users",
              ScimUser.SCHEMA,
              "SCIM 2.0 user provisioning backed by CMS users");
      type.setSchemaExtensions(
          List.of(new ScimSchemaExtension(ScimEnterpriseUser.SCHEMA, false)));
      return type;
    }
    if (RESOURCE_TYPE_GROUP.equalsIgnoreCase(wanted)) {
      return resourceType(
          RESOURCE_TYPE_GROUP,
          "/Groups",
          ScimGroup.SCHEMA,
          "SCIM 2.0 group provisioning backed by CMS roles");
    }
    return null;
  }

  private static ScimResourceType resourceType(
      String id, String endpoint, String schema, String description) {
    ScimResourceType type = new ScimResourceType();
    type.setId(id);
    type.setName(id);
    type.setEndpoint(endpoint);
    type.setSchema(schema);
    type.setDescription(description);
    return type;
  }

  /**
   * Core User and Group schemas plus the Enterprise User extension schema (RFC 7643 §7, #9365),
   * limited to the attributes this server supports.
   */
  public static List<ScimSchema> schemas() {
    return List.of(userSchema(), groupSchema(), enterpriseUserSchema());
  }

  /**
   * One schema by its urn id ({@code ...:core:2.0:User} / {@code ...:Group} / {@code
   * ...:extension:enterprise:2.0:User}); null if unknown.
   */
  public static ScimSchema schema(String id) {
    if (id == null) {
      return null;
    }
    String wanted = id.trim();
    if (ScimUser.SCHEMA.equalsIgnoreCase(wanted)) {
      return userSchema();
    }
    if (ScimGroup.SCHEMA.equalsIgnoreCase(wanted)) {
      return groupSchema();
    }
    if (ScimEnterpriseUser.SCHEMA.equalsIgnoreCase(wanted)) {
      return enterpriseUserSchema();
    }
    return null;
  }

  private static ScimSchema enterpriseUserSchema() {
    ScimSchema schema = new ScimSchema();
    schema.setId(ScimEnterpriseUser.SCHEMA);
    schema.setName("EnterpriseUser");
    schema.setDescription(
        "SCIM 2.0 Enterprise User extension schema supported by Percussion CMS provisioning (RFC 7643 section 4.2)");
    schema.setAttributes(
        List.of(
            stringAttr(
                "employeeNumber",
                false,
                "readWrite",
                "default",
                "none",
                "Enterprise employee number."),
            stringAttr(
                "costCenter",
                false,
                "readWrite",
                "default",
                "none",
                "Enterprise cost center."),
            stringAttr(
                "organization",
                false,
                "readWrite",
                "default",
                "none",
                "Enterprise organization."),
            stringAttr(
                "division",
                false,
                "readWrite",
                "default",
                "none",
                "Enterprise division."),
            stringAttr(
                "department",
                false,
                "readWrite",
                "default",
                "none",
                "Enterprise department."),
            attr(
                "manager",
                "complex",
                false,
                false,
                false,
                "readWrite",
                "default",
                "none",
                "Enterprise manager reference.",
                List.of(
                    attr(
                        "value",
                        "string",
                        false,
                        true,
                        false,
                        "readWrite",
                        "default",
                        "none",
                        "Manager resource id (CMS user name).",
                        null),
                    attr(
                        "$ref",
                        "string",
                        false,
                        false,
                        false,
                        "readOnly",
                        "default",
                        "none",
                        "Reference URI of the manager resource.",
                        null),
                    attr(
                        "displayName",
                        "string",
                        false,
                        false,
                        false,
                        "readWrite",
                        "default",
                        "none",
                        "Display name of the manager.",
                        null)))));
    return schema;
  }

  private static ScimSchema userSchema() {
    ScimSchema schema = new ScimSchema();
    schema.setId(ScimUser.SCHEMA);
    schema.setName(RESOURCE_TYPE_USER);
    schema.setDescription("SCIM 2.0 core User schema supported by Percussion CMS provisioning");
    schema.setAttributes(
        List.of(
            stringAttr(
                "userName",
                true,
                "readWrite",
                "default",
                "server",
                "Unique CMS user name."),
            stringAttr(
                "externalId",
                false,
                "readWrite",
                "default",
                "none",
                "IdP-assigned external identifier (RFC 7643 externalId)."),
            stringAttr(
                "displayName",
                false,
                "readWrite",
                "default",
                "none",
                "Display name (mirrors the CMS user name)."),
            booleanAttr(
                "active",
                "readWrite",
                "default",
                "Whether the account is active; false revokes the user's CMS sessions."),
            attr(
                "password",
                "string",
                false,
                false,
                true,
                "writeOnly",
                "never",
                "none",
                "Write-only CMS password; never returned.",
                null),
            attr(
                "emails",
                "complex",
                true,
                false,
                false,
                "readWrite",
                "default",
                "none",
                "Primary CMS email address.",
                List.of(
                    attr(
                        "value",
                        "string",
                        false,
                        true,
                        false,
                        "readWrite",
                        "default",
                        "none",
                        "Email address.",
                        null),
                    attr(
                        "type",
                        "string",
                        false,
                        false,
                        false,
                        "readWrite",
                        "default",
                        "none",
                        "Email type (work).",
                        null),
                    attr(
                        "primary",
                        "boolean",
                        false,
                        false,
                        false,
                        "readWrite",
                        "default",
                        "none",
                        "Primary email flag.",
                        null))),
            attr(
                "groups",
                "complex",
                true,
                false,
                false,
                "readWrite",
                "default",
                "none",
                "CMS roles (groups) the user belongs to.",
                refSubAttributes("Role name."))));
    return schema;
  }

  private static ScimSchema groupSchema() {
    ScimSchema schema = new ScimSchema();
    schema.setId(ScimGroup.SCHEMA);
    schema.setName(RESOURCE_TYPE_GROUP);
    schema.setDescription("SCIM 2.0 core Group schema supported by Percussion CMS provisioning");
    schema.setAttributes(
        List.of(
            stringAttr(
                "displayName",
                true,
                "readWrite",
                "default",
                "server",
                "CMS role name (roles cannot be renamed after creation)."),
            stringAttr(
                "externalId",
                false,
                "readWrite",
                "default",
                "none",
                "IdP-assigned external identifier (RFC 7643 externalId)."),
            attr(
                "members",
                "complex",
                true,
                false,
                false,
                "readWrite",
                "default",
                "none",
                "CMS users that belong to the role.",
                refSubAttributes("CMS user name."))));
    return schema;
  }

  private static List<ScimSchemaAttribute> refSubAttributes(String valueDescription) {
    return List.of(
        attr(
            "value",
            "string",
            false,
            true,
            false,
            "readWrite",
            "default",
            "none",
            valueDescription,
            null),
        attr(
            "$ref",
            "string",
            false,
            false,
            false,
            "readOnly",
            "default",
            "none",
            "Reference URI of the resource.",
            null),
        attr(
            "display",
            "string",
            false,
            false,
            false,
            "readOnly",
            "default",
            "none",
            "Display name of the referenced resource.",
            null));
  }

  private static ScimSchemaAttribute stringAttr(
      String name,
      boolean required,
      String mutability,
      String returned,
      String uniqueness,
      String description) {
    return attr(name, "string", false, required, false, mutability, returned, uniqueness, description, null);
  }

  private static ScimSchemaAttribute booleanAttr(
      String name, String mutability, String returned, String description) {
    return attr(name, "boolean", false, false, false, mutability, returned, "none", description, null);
  }

  private static ScimSchemaAttribute attr(
      String name,
      String type,
      boolean multiValued,
      boolean required,
      boolean caseExact,
      String mutability,
      String returned,
      String uniqueness,
      String description,
      List<ScimSchemaAttribute> subAttributes) {
    ScimSchemaAttribute attribute = new ScimSchemaAttribute();
    attribute.setName(name);
    attribute.setType(type);
    attribute.setMultiValued(multiValued);
    attribute.setRequired(required);
    attribute.setCaseExact(caseExact);
    attribute.setMutability(mutability);
    attribute.setReturned(returned);
    attribute.setUniqueness(uniqueness);
    attribute.setDescription(description);
    if (subAttributes != null) {
      attribute.setSubAttributes(subAttributes);
    }
    return attribute;
  }
}
