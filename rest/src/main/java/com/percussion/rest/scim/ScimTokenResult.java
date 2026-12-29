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
import java.util.ArrayList;
import java.util.List;

/**
 * One-time bearer token issuance result (#9124, #9366): the plaintext {@code token} is returned
 * only by the create call that issued it; the server stores only its SHA-256 hash. The non-secret
 * id, name, scopes, and timestamps describe the created named token.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimTokenResult {

  private String token;
  private String tokenId;
  private String name;
  private List<String> scopes = new ArrayList<>();
  private String createdAt;
  /** ISO-8601 expiry of the new token, or {@code null} when it never expires. */
  private String expiresAt;

  public ScimTokenResult() {}

  public ScimTokenResult(
      String token,
      String tokenId,
      String name,
      List<String> scopes,
      String createdAt,
      String expiresAt) {
    this.token = token;
    this.tokenId = tokenId;
    this.name = name;
    this.scopes = scopes == null ? new ArrayList<>() : new ArrayList<>(scopes);
    this.createdAt = createdAt;
    this.expiresAt = expiresAt;
  }

  public String getToken() {
    return token;
  }

  public void setToken(String token) {
    this.token = token;
  }

  public String getTokenId() {
    return tokenId;
  }

  public void setTokenId(String tokenId) {
    this.tokenId = tokenId;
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
    this.scopes = scopes == null ? new ArrayList<>() : new ArrayList<>(scopes);
  }

  public String getCreatedAt() {
    return createdAt;
  }

  public void setCreatedAt(String createdAt) {
    this.createdAt = createdAt;
  }

  public String getExpiresAt() {
    return expiresAt;
  }

  public void setExpiresAt(String expiresAt) {
    this.expiresAt = expiresAt;
  }
}
