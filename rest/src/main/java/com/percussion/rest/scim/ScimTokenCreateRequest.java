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
import java.util.List;

/**
 * Request body for creating one named SCIM bearer token (#9366, parent #8977): a display name,
 * one or more {@link ScimScopes} values, and an optional expiry in days.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimTokenCreateRequest {

  private String name;
  private List<String> scopes;
  /** Optional lifetime in days (1..3650); {@code null} means the token never expires. */
  private Integer expiresInDays;

  public ScimTokenCreateRequest() {}

  public ScimTokenCreateRequest(String name, List<String> scopes, Integer expiresInDays) {
    this.name = name;
    this.scopes = scopes;
    this.expiresInDays = expiresInDays;
  }

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public List<String> getScopes() {
    return scopes;
  }

  public void setScopes(List<String> scopes) {
    this.scopes = scopes;
  }

  public Integer getExpiresInDays() {
    return expiresInDays;
  }

  public void setExpiresInDays(Integer expiresInDays) {
    this.expiresInDays = expiresInDays;
  }
}
