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

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.ArrayList;
import java.util.List;

/**
 * SCIM 2.0 Group (RFC 7643 section 4.2). A CMS role is the group: the role name is the SCIM
 * {@code id} and {@code displayName}, and role members map to {@code members[].value} user names.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimGroup {

  public static final String SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:Group";

  private List<String> schemas = List.of(SCHEMA);
  private String id;
  private String displayName;
  private String externalId;
  private List<ScimGroupRef> members;
  private ScimMeta meta;

  public ScimGroup() {}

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
  // "members":[] via the lazily-created empty list below (#9275, Codex review).
  @JsonInclude(JsonInclude.Include.NON_EMPTY)
  public List<ScimGroupRef> getMembers() {
    if (members == null) {
      members = new ArrayList<>();
    }
    return members;
  }

  public void setMembers(List<ScimGroupRef> members) {
    this.members = members;
  }

  public ScimMeta getMeta() {
    return meta;
  }

  public void setMeta(ScimMeta meta) {
    this.meta = meta;
  }
}
