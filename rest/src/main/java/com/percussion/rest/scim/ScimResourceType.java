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
import java.util.List;

/**
 * SCIM 2.0 {@code ResourceType} discovery document (RFC 7643 section 6) served at {@code
 * /scim/v2/ResourceTypes[/{id}]} (#9194, parent #8977).
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimResourceType {

  public static final String SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:ResourceType";

  private List<String> schemas = List.of(SCHEMA);
  private String id;
  private String name;
  private String endpoint;
  private String description;
  private String schema;
  private List<ScimSchemaExtension> schemaExtensions;
  private ScimMeta meta;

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

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getEndpoint() {
    return endpoint;
  }

  public void setEndpoint(String endpoint) {
    this.endpoint = endpoint;
  }

  public String getDescription() {
    return description;
  }

  public void setDescription(String description) {
    this.description = description;
  }

  public String getSchema() {
    return schema;
  }

  public void setSchema(String schema) {
    this.schema = schema;
  }

  /** Optional extension schemas this resource type may carry (RFC 7643 section 6), or {@code null}. */
  public List<ScimSchemaExtension> getSchemaExtensions() {
    return schemaExtensions;
  }

  public void setSchemaExtensions(List<ScimSchemaExtension> schemaExtensions) {
    this.schemaExtensions = schemaExtensions;
  }

  public ScimMeta getMeta() {
    return meta;
  }

  public void setMeta(ScimMeta meta) {
    this.meta = meta;
  }
}
