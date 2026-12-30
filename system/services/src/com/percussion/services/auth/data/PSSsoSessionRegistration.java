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
 * JPA entity for {@code PSX_SSO_SESSION_REGISTRATION} (#9534). One row per SSO-authenticated
 * session registered with the shared state store, keyed by the SHA-256 of a node-minted
 * registration id. Subject (OIDC {@code sub} / SAML NameID) and session key (OIDC {@code sid} /
 * SAML SessionIndex) are persisted only as SHA-256 hashes — matching is equality-only — while the
 * CMS user name is stored plainly because cross-node logout enforcement resolves it to bump
 * {@code SESSION_VERSION}. Rows are removed when the owning HTTP session ends and expire as a
 * crash backstop; the live {@code HttpSession} object itself never leaves its node.
 */
@Entity
@Table(name = "PSX_SSO_SESSION_REGISTRATION")
public class PSSsoSessionRegistration implements Serializable {

  private static final long serialVersionUID = 1L;

  @Id
  @Column(name = "REGISTRATION_ID_HASH", nullable = false, length = 64)
  private String registrationIdHash;

  @Column(name = "PROTOCOL", nullable = false, length = 16)
  private String protocol;

  @Column(name = "PROVIDER_ID", nullable = false, length = 64)
  private String providerId;

  /** SHA-256 hex of the IdP subject; {@code null} when the sign-in asserted none. */
  @Column(name = "SUBJECT_HASH", length = 64)
  private String subjectHash;

  /** SHA-256 hex of the OIDC {@code sid} / SAML SessionIndex; {@code null} when none asserted. */
  @Column(name = "SESSION_KEY_HASH", length = 64)
  private String sessionKeyHash;

  @Column(name = "USER_NAME", length = 255)
  private String userName;

  @Column(name = "CREATED_AT", nullable = false)
  private Date createdAt;

  @Column(name = "EXPIRES_AT", nullable = false)
  private Date expiresAt;

  public String getRegistrationIdHash() {
    return registrationIdHash;
  }

  public void setRegistrationIdHash(String registrationIdHash) {
    this.registrationIdHash = registrationIdHash;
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

  public String getUserName() {
    return userName;
  }

  public void setUserName(String userName) {
    this.userName = userName;
  }

  public Date getCreatedAt() {
    return createdAt;
  }

  public void setCreatedAt(Date createdAt) {
    this.createdAt = createdAt;
  }

  public Date getExpiresAt() {
    return expiresAt;
  }

  public void setExpiresAt(Date expiresAt) {
    this.expiresAt = expiresAt;
  }

  @Override
  public String toString() {
    return "PSSsoSessionRegistration{protocol="
        + protocol
        + ", providerId="
        + providerId
        + ", userName="
        + userName
        + ", subjectHash=[REDACTED], sessionKeyHash=[REDACTED]}";
  }
}
