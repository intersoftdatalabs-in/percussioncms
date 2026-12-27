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
 * One SCIM 2.0 bulk operation (RFC 7644 section 3.7.2, #9242).
 *
 * <p>{@code method} is {@code POST}, {@code PUT}, {@code PATCH}, or {@code DELETE}; {@code path}
 * targets {@code /Users} or {@code /Groups} (with an optional {@code /{id}} or {@code
 * /bulkId:{bulkId}} segment for single-resource operations). {@code bulkId} on a {@code POST}
 * names the created resource so later operations in the same request can reference it as {@code
 * bulkId:{bulkId}} in a path or in a {@code groups}/{@code members} value. {@code version}, when
 * present on {@code PUT}/{@code PATCH}/{@code DELETE}, is passed to the adaptor as the {@code
 * If-Match} precondition. {@code data} is the decoded JSON payload (a User, Group, or PatchOp
 * body depending on the method) and is converted by the bulk resource.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimBulkOperation {

  private String method;
  private String bulkId;
  private String version;
  private String path;
  private Object data;

  public ScimBulkOperation() {}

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

  public String getVersion() {
    return version;
  }

  public void setVersion(String version) {
    this.version = version;
  }

  public String getPath() {
    return path;
  }

  public void setPath(String path) {
    this.path = path;
  }

  public Object getData() {
    return data;
  }

  public void setData(Object data) {
    this.data = data;
  }
}
