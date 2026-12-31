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
package com.percussion.services.auth.data;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.io.Serializable;

/**
 * JPA entity for {@code PSX_SCIM_TOKEN} (#9705): one named, scoped SCIM bearer token. Only the
 * SHA-256 hex digest of the token plaintext is stored; never log {@code tokenHash}. Timestamps are
 * persisted as ISO-8601 strings so a {@code null} expiry (never expires) and a corrupt expiry
 * (fails closed on authentication) keep their legacy semantics.
 */
@Entity
@Table(name = "PSX_SCIM_TOKEN")
public class PSScimToken implements Serializable {

  private static final long serialVersionUID = 1L;

  @Id
  @Column(name = "TOKEN_ID", nullable = false, length = 64)
  private String tokenId;

  @Column(name = "TOKEN_NAME", length = 255)
  private String tokenName;

  /** Comma-separated normalized scope values. */
  @Column(name = "SCOPES", length = 1024)
  private String scopes;

  @Column(name = "TOKEN_HASH", nullable = false, length = 255)
  private String tokenHash;

  @Column(name = "CREATED_AT", length = 64)
  private String createdAt;

  @Column(name = "EXPIRES_AT", length = 64)
  private String expiresAt;

  @Column(name = "LAST_USED_AT", length = 64)
  private String lastUsedAt;

  /** Preserves the configuration document's token ordering. */
  @Column(name = "SORT_ORDER", nullable = false)
  private int sortOrder;

  public String getTokenId() {
    return tokenId;
  }

  public void setTokenId(String tokenId) {
    this.tokenId = tokenId;
  }

  public String getTokenName() {
    return tokenName;
  }

  public void setTokenName(String tokenName) {
    this.tokenName = tokenName;
  }

  public String getScopes() {
    return scopes;
  }

  public void setScopes(String scopes) {
    this.scopes = scopes;
  }

  public String getTokenHash() {
    return tokenHash;
  }

  public void setTokenHash(String tokenHash) {
    this.tokenHash = tokenHash;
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

  public int getSortOrder() {
    return sortOrder;
  }

  public void setSortOrder(int sortOrder) {
    this.sortOrder = sortOrder;
  }

  @Override
  public String toString() {
    return "PSScimToken[id="
        + tokenId
        + ", name="
        + tokenName
        + ", sortOrder="
        + sortOrder
        + "]";
  }
}
