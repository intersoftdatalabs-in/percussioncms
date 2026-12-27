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

/**
 * One SCIM 2.0 bulk operation result (RFC 7644 section 3.7.3, #9242): the HTTP {@code status} of
 * the operation, its {@code location} when a resource was addressed, its {@code version} (the
 * resulting resource's ETag, present on successful {@code POST}/{@code PUT}/{@code PATCH} because
 * this server supports versioning), and the {@code response} payload — the created/replaced
 * resource on success or a {@link ScimError} on failure.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimBulkOperationResult {

  private String method;
  private String bulkId;
  private String location;
  private String version;
  private String status;
  private Object response;

  public ScimBulkOperationResult() {}

  public String getMethod() {
    return method;
  }

  public void setMethod(String method) {
    this.method = method;
  }

  public String getBulkId() {
    return bulkId;
  }

  public void setBulkId(String bulkId) {
    this.bulkId = bulkId;
  }

  public String getLocation() {
    return location;
  }

  public void setLocation(String location) {
    this.location = location;
  }

  public String getVersion() {
    return version;
  }

  public void setVersion(String version) {
    this.version = version;
  }

  public String getStatus() {
    return status;
  }

  public void setStatus(String status) {
    this.status = status;
  }

  public Object getResponse() {
    return response;
  }

  public void setResponse(Object response) {
    this.response = response;
  }
}
