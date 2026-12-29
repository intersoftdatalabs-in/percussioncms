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

/**
 * One {@code schemaExtensions} entry of a SCIM {@code ResourceType} discovery document (RFC 7643
 * section 6): an extension schema the resource type may carry and whether it is required.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimSchemaExtension {

  private String schema;
  private Boolean required;

  public ScimSchemaExtension() {}

  public ScimSchemaExtension(String schema, boolean required) {
    this.schema = schema;
    this.required = required;
  }

  public String getSchema() {
    return schema;
  }

  public void setSchema(String schema) {
    this.schema = schema;
  }

  public Boolean getRequired() {
    return required;
  }

  public void setRequired(Boolean required) {
    this.required = required;
  }
}
