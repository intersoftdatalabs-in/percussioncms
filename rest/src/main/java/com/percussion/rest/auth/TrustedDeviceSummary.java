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
package com.percussion.rest.auth;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Public-facing summary of one trusted device (#9320). Timestamps are ISO-8601 UTC strings
 * (mapper-proof, as with {@link PasskeySummary}); never carries token material or its hash.
 */
@XmlRootElement(name = "TrustedDeviceSummary")
@JsonRootName("TrustedDeviceSummary")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Summary of a trusted (remembered) MFA device")
public class TrustedDeviceSummary {

  private String deviceId;
  private String label;

  @Schema(description = "ISO-8601 UTC creation timestamp, or null")
  private String createdAt;

  @Schema(description = "ISO-8601 UTC expiry timestamp, or null")
  private String expiresAt;

  @Schema(description = "ISO-8601 UTC last-used timestamp, or null when never used to skip MFA")
  private String lastUsedAt;

  public TrustedDeviceSummary() {}

  public TrustedDeviceSummary(
      String deviceId, String label, String createdAt, String expiresAt, String lastUsedAt) {
    this.deviceId = deviceId;
    this.label = label;
    this.createdAt = createdAt;
    this.expiresAt = expiresAt;
    this.lastUsedAt = lastUsedAt;
  }

  public String getDeviceId() {
    return deviceId;
  }

  public void setDeviceId(String deviceId) {
    this.deviceId = deviceId;
  }

  public String getLabel() {
    return label;
  }

  public void setLabel(String label) {
    this.label = label;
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
