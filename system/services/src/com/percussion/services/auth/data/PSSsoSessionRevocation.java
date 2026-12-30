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
 * JPA entity for {@code PSX_SSO_SESSION_REVOCATION} (#9534). One cross-node revocation tombstone
 * per verified OIDC back-channel logout / SAML SLO identity, keyed by the SHA-256 of a
 * store-minted random id. Subject and session key are persisted only as SHA-256 hashes ({@code
 * null} criterion = wildcard, mirroring the legacy in-JVM revocation predicate). Tombstones live
 * for the pending-login lifetime plus a buffer ({@code
 * IPSSsoStateStore.SESSION_REVOCATION_TTL_MILLIS}) and are pruned on write; sign-in completion on
 * any node consults them so a logout processed on one node (or before a restart) still revokes an
 * in-flight sign-in on another.
 */
@Entity
@Table(name = "PSX_SSO_SESSION_REVOCATION")
public class PSSsoSessionRevocation implements Serializable {

  private static final long serialVersionUID = 1L;

  @Id
  @Column(name = "REVOCATION_ID_HASH", nullable = false, length = 64)
  private String revocationIdHash;

  @Column(name = "PROTOCOL", nullable = false, length = 16)
  private String protocol;

  @Column(name = "PROVIDER_ID", nullable = false, length = 64)
  private String providerId;

  /** SHA-256 hex of the IdP subject; {@code null} = wildcard (sid-only tombstone). */
  @Column(name = "SUBJECT_HASH", length = 64)
  private String subjectHash;

  /** SHA-256 hex of the OIDC {@code sid} / SAML SessionIndex; {@code null} = wildcard. */
  @Column(name = "SESSION_KEY_HASH", length = 64)
  private String sessionKeyHash;

  @Column(name = "RECORDED_AT", nullable = false)
  private Date recordedAt;

  @Column(name = "EXPIRES_AT", nullable = false)
  private Date expiresAt;

  public String getRevocationIdHash() {
    return revocationIdHash;
  }

  public void setRevocationIdHash(String revocationIdHash) {
    this.revocationIdHash = revocationIdHash;
  }

  public String getProtocol() {
    return protocol;
  }

  public void setProtocol(String protocol) {
    this.protocol = protocol;
  }

  public String getProviderId() {
    return providerId;
  }

  public void setProviderId(String providerId) {
    this.providerId = providerId;
  }

  public String getSubjectHash() {
    return subjectHash;
  }

  public void setSubjectHash(String subjectHash) {
    this.subjectHash = subjectHash;
  }

  public String getSessionKeyHash() {
    return sessionKeyHash;
  }

  public void setSessionKeyHash(String sessionKeyHash) {
    this.sessionKeyHash = sessionKeyHash;
  }

  public Date getRecordedAt() {
    return recordedAt;
  }

  public void setRecordedAt(Date recordedAt) {
    this.recordedAt = recordedAt;
  }

  public Date getExpiresAt() {
    return expiresAt;
  }

  public void setExpiresAt(Date expiresAt) {
    this.expiresAt = expiresAt;
  }

  @Override
  public String toString() {
    return "PSSsoSessionRevocation{protocol="
        + protocol
        + ", providerId="
        + providerId
        + ", subjectHash=[REDACTED], sessionKeyHash=[REDACTED]}";
  }
}
