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
 * SCIM 2.0 error response (RFC 7644 section 3.12). Returned for every non-2xx SCIM provisioning
 * response in place of the default CMS error pages.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimError {

  public static final String SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:Error";

  private List<String> schemas = List.of(SCHEMA);
  private String status;
  private String scimType;
  private String detail;

  public ScimError() {}

  public ScimError(int status, String scimType, String detail) {
    this.status = String.valueOf(status);
    this.scimType = scimType;
    this.detail = detail;
  }

  public List<String> getSchemas() {
    return schemas;
  }

  public void setSchemas(List<String> schemas) {
    this.schemas = schemas;
  }

  public String getStatus() {
    return status;
  }

  public void setStatus(String status) {
    this.status = status;
  }

  public String getScimType() {
    return scimType;
  }

  public void setScimType(String scimType) {
    this.scimType = scimType;
  }

  public String getDetail() {
    return detail;
  }

  public void setDetail(String detail) {
    this.detail = detail;
  }
}
