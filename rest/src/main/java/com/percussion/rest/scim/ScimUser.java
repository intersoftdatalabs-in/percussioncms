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

import com.fasterxml.jackson.annotation.JsonAnySetter;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.ArrayList;
import java.util.List;
import tools.jackson.databind.JsonNode;

/**
 * SCIM 2.0 User (RFC 7643 section 4.1). The CMS user name is the SCIM {@code id} and {@code
 * userName}; CMS roles map to {@code groups[].value}; the single CMS email maps to the primary
 * {@code emails} entry. {@code password} is write-only and never serialized on read. The optional
 * Enterprise User extension (RFC 7643 section 4.2, #9365) rides under the {@link
 * ScimEnterpriseUser#SCHEMA} URN key.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimUser {

  public static final String SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:User";

  private List<String> schemas = List.of(SCHEMA);
  private String id;
  private String userName;
  private String displayName;
  private String externalId;
  private List<ScimEmail> emails;
  private Boolean active;

  @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
  private String password;

  private List<ScimGroupRef> groups;
  private ScimMeta meta;

  @JsonProperty(ScimEnterpriseUser.SCHEMA)
  private ScimEnterpriseUser enterpriseUser;

  public ScimUser() {}

  public List<String> getSchemas() {
    return schemas;
  }

  public void setSchemas(List<String> schemas) {
    this.schemas = schemas;
  }

  public String getId() {
    return id;
  }

  public void setId(String id) {
    this.id = id;
  }

  public String getUserName() {
    return userName;
  }

  public void setUserName(String userName) {
    this.userName = userName;
  }

  public String getDisplayName() {
    return displayName;
  }

  public void setDisplayName(String displayName) {
    this.displayName = displayName;
  }

  public String getExternalId() {
    return externalId;
  }

  public void setExternalId(String externalId) {
    this.externalId = externalId;
  }

  // NON_EMPTY (overriding the class-level NON_NULL) so an attribute projected out by RFC 7644
  // section 3.9 — or simply absent — is omitted from the wire JSON instead of serializing as
  // "emails":[] via the lazily-created empty list below (#9275, Codex review).
  @JsonInclude(JsonInclude.Include.NON_EMPTY)
  public List<ScimEmail> getEmails() {
    if (emails == null) {
      emails = new ArrayList<>();
    }
    return emails;
  }

  public void setEmails(List<ScimEmail> emails) {
    this.emails = emails;
  }

  public Boolean getActive() {
    return active;
  }

  public void setActive(Boolean active) {
    this.active = active;
  }

  public String getPassword() {
    return password;
  }

  public void setPassword(String password) {
    this.password = password;
  }

  @JsonInclude(JsonInclude.Include.NON_EMPTY)
  public List<ScimGroupRef> getGroups() {
    if (groups == null) {
      groups = new ArrayList<>();
    }
    return groups;
  }

  public void setGroups(List<ScimGroupRef> groups) {
    this.groups = groups;
  }

  @JsonProperty(ScimEnterpriseUser.SCHEMA)
  public ScimEnterpriseUser getEnterpriseUser() {
    return enterpriseUser;
  }

  @JsonProperty(ScimEnterpriseUser.SCHEMA)
  public void setEnterpriseUser(ScimEnterpriseUser enterpriseUser) {
    this.enterpriseUser = enterpriseUser;
  }

  /**
   * Bind the Enterprise User extension under a differently-cased schema URN key (e.g. {@code
   * URN:IETF:PARAMS:SCIM:SCHEMAS:EXTENSION:ENTERPRISE:2.0:USER}). The canonical property above
   * binds only its exact-case name and no SCIM mapper enables case-insensitive property matching,
   * so without this hook an uppercase URN was silently ignored (dropped on create, stored data
   * erased on PUT); SCIM attribute names are case-insensitive (RFC 7643 section 3.2), matching
   * the nested enterprise/manager deserializers. Other unknown properties are ignored, exactly
   * as the production SCIM mappers behave with {@code FAIL_ON_UNKNOWN_PROPERTIES} disabled.
   */
  @JsonAnySetter
  public void setUnknownProperty(String name, JsonNode value) {
    if (name != null && ScimEnterpriseUser.SCHEMA.equalsIgnoreCase(name.trim())) {
      this.enterpriseUser = ScimEnterpriseUserDeserializer.fromNode(value);
    }
  }

  public ScimMeta getMeta() {
    return meta;
  }

  public void setMeta(ScimMeta meta) {
    this.meta = meta;
  }
}
