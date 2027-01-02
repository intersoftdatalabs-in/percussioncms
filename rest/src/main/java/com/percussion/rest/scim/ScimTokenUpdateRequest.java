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
 * Request body for updating the metadata of one named SCIM bearer token (#9910, parent #8977)
 * without rotating its secret: display {@code name}, {@code scopes}, and optional expiry
 * changes. Omitting both {@code expiresInDays} and {@code clearExpiry} keeps the token's current
 * expiry untouched; setting {@code clearExpiry} to {@code true} removes the expiry (the token
 * never expires); setting {@code expiresInDays} resets the expiry to that many days from now.
 * The two expiry fields are mutually exclusive.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimTokenUpdateRequest {

  private String name;
  private List<String> scopes;
  /** Optional new lifetime in days (1..3650) from now; {@code null} keeps the current expiry. */
  private Integer expiresInDays;
  /** When {@code true}, clears the token expiry (never expires); mutually exclusive with {@code expiresInDays}. */
  private Boolean clearExpiry;

  public ScimTokenUpdateRequest() {}

  public ScimTokenUpdateRequest(
      String name, List<String> scopes, Integer expiresInDays, Boolean clearExpiry) {
    this.name = name;
    this.scopes = scopes;
    this.expiresInDays = expiresInDays;
    this.clearExpiry = clearExpiry;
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

  public Boolean getClearExpiry() {
    return clearExpiry;
  }

  public void setClearExpiry(Boolean clearExpiry) {
    this.clearExpiry = clearExpiry;
  }
}
