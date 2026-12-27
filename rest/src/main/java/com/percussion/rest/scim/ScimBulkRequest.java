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
 * SCIM 2.0 bulk request body (RFC 7644 section 3.7.1, #9242): the {@code Operations} list and the
 * {@code failOnErrors} threshold carried by the {@code
 * urn:ietf:params:scim:api:messages:2.0:BulkRequest} schema.
 *
 * <p>{@code failOnErrors} is the number of per-operation errors after which processing aborts:
 * when absent it defaults to {@code 1} (abort on the first error); {@code 0} disables aborting so
 * every operation is attempted. A negative value is rejected with {@code 400 invalidValue}.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimBulkRequest {

  public static final String SCHEMA = "urn:ietf:params:scim:api:messages:2.0:BulkRequest";

  private List<String> schemas = List.of(SCHEMA);
  private Integer failOnErrors;
  private List<ScimBulkOperation> operations;

  public ScimBulkRequest() {}

  public List<String> getSchemas() {
    return schemas;
  }

  public void setSchemas(List<String> schemas) {
    this.schemas = schemas;
  }

  public Integer getFailOnErrors() {
    return failOnErrors;
  }

  public void setFailOnErrors(Integer failOnErrors) {
    this.failOnErrors = failOnErrors;
  }

  @JsonProperty("Operations")
  public List<ScimBulkOperation> getOperations() {
    if (operations == null) {
      operations = new ArrayList<>();
    }
    return operations;
  }

  public void setOperations(List<ScimBulkOperation> operations) {
    this.operations = operations;
  }
}
