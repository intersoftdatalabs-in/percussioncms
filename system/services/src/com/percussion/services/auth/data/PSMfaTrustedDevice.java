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
package com.percussion.services.auth.data;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.util.Date;

/**
 * JPA entity for {@code PSX_MFA_TRUSTED_DEVICE} (#9320). Only the SHA-256 hash of the opaque
 * cookie token is stored; the raw token exists solely in the HttpOnly cookie. Never expose
 * {@code tokenHash} in logs or {@code toString}.
 */
@Entity
@Table(name = "PSX_MFA_TRUSTED_DEVICE")
public class PSMfaTrustedDevice implements Serializable {

  private static final long serialVersionUID = 1L;

  public static final String STATUS_ACTIVE = "ACTIVE";
  public static final String STATUS_REVOKED = "REVOKED";

  @Id
  @Column(name = "DEVICE_ID", nullable = false, length = 64)
  private String deviceId;

  @Column(name = "USER_NAME", nullable = false, length = 255)
  private String userName;

  @Column(name = "TOKEN_HASH", nullable = false, length = 128)
  private String tokenHash;

  @Column(name = "LABEL", nullable = false, length = 128)
  private String label = "Browser";

  @Column(name = "STATUS", nullable = false, length = 16)
  private String status = STATUS_ACTIVE;

  /** Account {@code SESSION_VERSION} at issuance; a bump invalidates the device (#9320). */
  @Column(name = "SESSION_VERSION", nullable = false)
  private long sessionVersion = 1L;

  @Column(name = "CREATED_AT", nullable = false)
  private Date createdAt = new Date();

  @Column(name = "EXPIRES_AT", nullable = false)
  private Date expiresAt;

  @Column(name = "LAST_USED_AT")
  private Date lastUsedAt;

  public String getDeviceId() {
    return deviceId;
  }

  public void setDeviceId(String deviceId) {
    this.deviceId = deviceId;
  }

  public String getUserName() {
    return userName;
  }

  public void setUserName(String userName) {
    this.userName = userName;
  }

  public String getTokenHash() {
    return tokenHash;
  }

  public void setTokenHash(String tokenHash) {
    this.tokenHash = tokenHash;
  }

  public String getLabel() {
    return label;
  }

  public void setLabel(String label) {
    this.label = label != null && !label.isBlank() ? label : "Browser";
  }

  public String getStatus() {
    return status;
  }

  public void setStatus(String status) {
    this.status = status != null ? status : STATUS_ACTIVE;
  }

  public long getSessionVersion() {
    return sessionVersion;
  }

  public void setSessionVersion(long sessionVersion) {
    this.sessionVersion = sessionVersion;
  }

  public Date getCreatedAt() {
    return createdAt;
  }

  public void setCreatedAt(Date createdAt) {
    this.createdAt = createdAt != null ? createdAt : new Date();
  }

  public Date getExpiresAt() {
    return expiresAt;
  }

  public void setExpiresAt(Date expiresAt) {
    this.expiresAt = expiresAt;
  }

  public Date getLastUsedAt() {
    return lastUsedAt;
  }

  public void setLastUsedAt(Date lastUsedAt) {
    this.lastUsedAt = lastUsedAt;
  }

  @Override
  public String toString() {
    return "PSMfaTrustedDevice{deviceId='"
        + deviceId
        + "', userName='"
        + userName
        + "', status='"
        + status
        + "', tokenHash=[REDACTED]}";
  }
}
