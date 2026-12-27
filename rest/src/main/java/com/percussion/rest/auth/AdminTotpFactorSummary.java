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
 * Metadata-only summary of one enrolled TOTP authenticator factor for the Admin factor inspector
 * (#9240). Carries enrollment metadata only — never the TOTP secret ({@code SECRET_ENC}) or any
 * credential material.
 *
 * <p>Timestamps are ISO-8601 UTC strings (or null), not {@code Instant}: the CXF Jackson provider's
 * default mapper serializes {@code Instant} as an empty string on the live wire (#8983). Strings
 * are mapper-proof.
 */
@XmlRootElement(name = "AdminTotpFactorSummary")
@JsonRootName("AdminTotpFactorSummary")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Metadata-only summary of an enrolled TOTP authenticator factor")
public class AdminTotpFactorSummary {

  private String totpId;
  private String label;
  private String algorithm;
  private int digits;
  private int periodSeconds;
  private String status;

  @Schema(description = "ISO-8601 UTC creation timestamp, or null")
  private String createdAt;

  @Schema(description = "ISO-8601 UTC verification timestamp, or null")
  private String verifiedAt;

  @Schema(description = "ISO-8601 UTC last-used timestamp, or null when never used")
  private String lastUsedAt;

  public AdminTotpFactorSummary() {}

  public AdminTotpFactorSummary(
      String totpId,
      String label,
      String algorithm,
      int digits,
      int periodSeconds,
      String status,
      String createdAt,
      String verifiedAt,
      String lastUsedAt) {
    this.totpId = totpId;
    this.label = label;
    this.algorithm = algorithm;
    this.digits = digits;
    this.periodSeconds = periodSeconds;
    this.status = status;
    this.createdAt = createdAt;
    this.verifiedAt = verifiedAt;
    this.lastUsedAt = lastUsedAt;
  }

  public String getTotpId() {
    return totpId;
  }

  public void setTotpId(String totpId) {
    this.totpId = totpId;
  }

  public String getLabel() {
    return label;
  }

  public void setLabel(String label) {
    this.label = label;
  }

  public String getAlgorithm() {
    return algorithm;
  }

  public void setAlgorithm(String algorithm) {
    this.algorithm = algorithm;
  }

  public int getDigits() {
    return digits;
  }

  public void setDigits(int digits) {
    this.digits = digits;
  }

  public int getPeriodSeconds() {
    return periodSeconds;
  }

  public void setPeriodSeconds(int periodSeconds) {
    this.periodSeconds = periodSeconds;
  }

  public String getStatus() {
    return status;
  }

  public void setStatus(String status) {
    this.status = status;
  }

  public String getCreatedAt() {
    return createdAt;
  }

  public void setCreatedAt(String createdAt) {
    this.createdAt = createdAt;
  }

  public String getVerifiedAt() {
    return verifiedAt;
  }

  public void setVerifiedAt(String verifiedAt) {
    this.verifiedAt = verifiedAt;
  }

  public String getLastUsedAt() {
    return lastUsedAt;
  }

  public void setLastUsedAt(String lastUsedAt) {
    this.lastUsedAt = lastUsedAt;
  }
}
