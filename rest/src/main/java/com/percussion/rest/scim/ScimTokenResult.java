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
 * One-time bearer token issuance result (#9124). The plaintext {@code token} is returned only by
 * the generate/rotate call that created it; the server stores only its SHA-256 hash.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimTokenResult {

  private String token;
  private String createdAt;

  public ScimTokenResult() {}

  public ScimTokenResult(String token, String createdAt) {
    this.token = token;
    this.createdAt = createdAt;
  }

  public String getToken() {
    return token;
  }

  public void setToken(String token) {
    this.token = token;
  }

  public String getCreatedAt() {
    return createdAt;
  }

  public void setCreatedAt(String createdAt) {
    this.createdAt = createdAt;
  }
}
