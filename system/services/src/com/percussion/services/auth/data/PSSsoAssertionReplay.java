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
import java.util.Date;

/**
 * JPA entity for {@code PSX_SSO_ASSERTION_REPLAY} (#9533). One row per accepted SAML assertion ID,
 * keyed by the SHA-256 hex digest of the assertion ID (the raw ID is never persisted); the primary
 * key constraint is the cross-node atomic uniqueness backstop for replay rejection. Rows are
 * deleted once {@code expiresAt} passes (assertion NotOnOrAfter plus clock skew).
 */
@Entity
@Table(name = "PSX_SSO_ASSERTION_REPLAY")
public class PSSsoAssertionReplay implements Serializable {

  private static final long serialVersionUID = 1L;

  @Id
  @Column(name = "ASSERTION_ID_HASH", nullable = false, length = 64)
  private String assertionIdHash;

  @Column(name = "EXPIRES_AT", nullable = false)
  private Date expiresAt;

  public String getAssertionIdHash() {
    return assertionIdHash;
  }

  public void setAssertionIdHash(String assertionIdHash) {
    this.assertionIdHash = assertionIdHash;
  }

  public Date getExpiresAt() {
    return expiresAt;
  }

  public void setExpiresAt(Date expiresAt) {
    this.expiresAt = expiresAt;
  }

  @Override
  public String toString() {
    return "PSSsoAssertionReplay{assertionIdHash=[REDACTED], expiresAt=" + expiresAt + "}";
  }
}
