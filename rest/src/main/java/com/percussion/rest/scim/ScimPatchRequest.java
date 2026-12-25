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
 * SCIM 2.0 PATCH request body (RFC 7644 section 3.5.2): the {@code Operations} list carried by
 * the {@code urn:ietf:params:scim:api:messages:2.0:PatchOp} schema.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimPatchRequest {

  private List<String> schemas;
  private List<ScimPatchOp> operations;

  public ScimPatchRequest() {}

  public List<String> getSchemas() {
    return schemas;
  }

  public void setSchemas(List<String> schemas) {
    this.schemas = schemas;
  }

  @JsonProperty("Operations")
  public List<ScimPatchOp> getOperations() {
    if (operations == null) {
      operations = new ArrayList<>();
    }
    return operations;
  }

  public void setOperations(List<ScimPatchOp> operations) {
    this.operations = operations;
  }
}
