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
 * JPA entity for {@code PSX_SSO_ACCOUNT_LINK} (#9706). One row per explicit SSO account link
 * ({@code providerId + subject} to a CMS user name).
 *
 * <p>{@code LINK_KEY} is the SHA-256 hex of the normalized provider id and the subject, so the
 * primary key is the cross-node atomic uniqueness backstop for one link per external identity
 * (linking is provider-case-insensitive, exactly as the legacy JSON registry behaved). The
 * normalized provider/user columns and the subject hash carry the case-insensitive lookup keys;
 * a unique index on {@code (PROVIDER_ID_NORM, SUBJECT_HASH)} mirrors the primary-key rule at the
 * schema level and an index on {@code (USER_NAME_NORM, PROVIDER_ID_NORM)} serves per-user
 * listings. The raw subject is retained (as in the legacy registry) because the owning user's
 * profile and the Admin inspector render it, and sign-in comparison re-verifies it with
 * constant-time equality; it is never logged (audit events carry only a digest prefix).
 */
@Entity
@Table(name = "PSX_SSO_ACCOUNT_LINK")
public class PSSsoAccountLink implements Serializable {

  private static final long serialVersionUID = 1L;

  @Id
  @Column(name = "LINK_KEY", nullable = false, length = 64)
  private String linkKey;

  @Column(name = "PROVIDER_ID", nullable = false, length = 64)
  private String providerId;

  @Column(name = "PROVIDER_ID_NORM", nullable = false, length = 64)
  private String providerIdNorm;

  @Column(name = "PROVIDER_TYPE", nullable = false, length = 16)
  private String providerType;

  @Column(name = "SUBJECT", nullable = false, length = 512)
  private String subject;

  @Column(name = "SUBJECT_HASH", nullable = false, length = 64)
  private String subjectHash;

  @Column(name = "USER_NAME", nullable = false, length = 255)
  private String userName;

  @Column(name = "USER_NAME_NORM", nullable = false, length = 255)
  private String userNameNorm;

  @Column(name = "LINKED_AT", nullable = false)
  private Date linkedAt;

  public String getLinkKey() {
    return linkKey;
  }

  public void setLinkKey(String linkKey) {
    this.linkKey = linkKey;
  }

  public String getProviderId() {
    return providerId;
  }

  public void setProviderId(String providerId) {
    this.providerId = providerId;
  }

  public String getProviderIdNorm() {
    return providerIdNorm;
  }

  public void setProviderIdNorm(String providerIdNorm) {
    this.providerIdNorm = providerIdNorm;
  }

  public String getProviderType() {
    return providerType;
  }

  public void setProviderType(String providerType) {
    this.providerType = providerType;
  }

  public String getSubject() {
    return subject;
  }

  public void setSubject(String subject) {
    this.subject = subject;
  }

  public String getSubjectHash() {
    return subjectHash;
  }

  public void setSubjectHash(String subjectHash) {
    this.subjectHash = subjectHash;
  }

  public String getUserName() {
    return userName;
  }

  public void setUserName(String userName) {
    this.userName = userName;
  }

  public String getUserNameNorm() {
    return userNameNorm;
  }

  public void setUserNameNorm(String userNameNorm) {
    this.userNameNorm = userNameNorm;
  }

  public Date getLinkedAt() {
    return linkedAt;
  }

  public void setLinkedAt(Date linkedAt) {
    this.linkedAt = linkedAt;
  }

  @Override
  public String toString() {
    return "PSSsoAccountLink{linkKey=[REDACTED], providerId=" + providerId + ", userName=" + userName + "}";
  }
}
