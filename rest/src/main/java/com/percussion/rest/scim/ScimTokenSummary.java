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
 * Non-secret admin summary of one named SCIM bearer token (#9366, parent #8977): id, name,
 * scopes, timestamps. Token plaintext and its stored hash are never exposed.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimTokenSummary {

  private String id;
  private String name;
  private List<String> scopes = new ArrayList<>();
  private String createdAt;
  /** ISO-8601 expiry, or {@code null} when the token never expires. */
  private String expiresAt;
  /** ISO-8601 time the token last authenticated a request, or {@code null} when never used. */
  private String lastUsedAt;

  public ScimTokenSummary() {}

  public ScimTokenSummary(
      String id,
      String name,
      List<String> scopes,
      String createdAt,
      String expiresAt,
      String lastUsedAt) {
    this.id = id;
    this.name = name;
    this.scopes = scopes == null ? new ArrayList<>() : new ArrayList<>(scopes);
    this.createdAt = createdAt;
    this.expiresAt = expiresAt;
    this.lastUsedAt = lastUsedAt;
  }

  public String getId() {
    return id;
  }

  public void setId(String id) {
    this.id = id;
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

  public String getLastUsedAt() {
    return lastUsedAt;
  }

  public void setLastUsedAt(String lastUsedAt) {
    this.lastUsedAt = lastUsedAt;
  }
}
