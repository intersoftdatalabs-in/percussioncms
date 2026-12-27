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

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.ArrayList;
import java.util.List;

/**
 * SCIM 2.0 bulk response body (RFC 7644 section 3.7.3, #9242): the per-operation results carried
 * by the {@code urn:ietf:params:scim:api:messages:2.0:BulkResponse} schema. The overall HTTP
 * status is {@code 200} whenever the bulk request itself was accepted; individual operation
 * failures are reported in their result entries.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimBulkResponse {

  public static final String SCHEMA = "urn:ietf:params:scim:api:messages:2.0:BulkResponse";

  private List<String> schemas = List.of(SCHEMA);
  private List<ScimBulkOperationResult> operations = new ArrayList<>();

  public ScimBulkResponse() {}

  public List<String> getSchemas() {
    return schemas;
  }

  public void setSchemas(List<String> schemas) {
    this.schemas = schemas;
  }

  @JsonProperty("Operations")
  public List<ScimBulkOperationResult> getOperations() {
    return operations;
  }

  public void setOperations(List<ScimBulkOperationResult> operations) {
    this.operations = operations;
  }
}
