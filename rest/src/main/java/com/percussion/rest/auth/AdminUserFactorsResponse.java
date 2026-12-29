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
import java.util.ArrayList;
import java.util.List;

/**
 * Admin factor-inspector response for one target user (#9240, #9402): enrolled passkey summaries,
 * metadata-only TOTP summaries, metadata-only trusted-device summaries/count, and the unused
 * recovery-code count. Never carries credential secrets, TOTP seeds, WebAuthn public-key bytes,
 * trusted-device raw tokens, or token hashes.
 */
@XmlRootElement(name = "AdminUserFactorsResponse")
@JsonRootName("AdminUserFactorsResponse")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Enrolled MFA factor metadata for one user (Admin inspector)")
public class AdminUserFactorsResponse {

  private String userName;
  private String providerType;
  private String mfaEnrollmentState;
  private List<PasskeySummary> passkeys = new ArrayList<>();
  private List<AdminTotpFactorSummary> totpFactors = new ArrayList<>();
  private List<TrustedDeviceSummary> trustedDevices = new ArrayList<>();
  private long trustedDeviceCount;
  private long recoveryCodesRemaining;

  public AdminUserFactorsResponse() {}

  public AdminUserFactorsResponse(
      String userName,
      String providerType,
      String mfaEnrollmentState,
      List<PasskeySummary> passkeys,
      List<AdminTotpFactorSummary> totpFactors,
      long recoveryCodesRemaining) {
    this(
        userName,
        providerType,
        mfaEnrollmentState,
        passkeys,
        totpFactors,
        List.of(),
        recoveryCodesRemaining);
  }

  public AdminUserFactorsResponse(
      String userName,
      String providerType,
      String mfaEnrollmentState,
      List<PasskeySummary> passkeys,
      List<AdminTotpFactorSummary> totpFactors,
      List<TrustedDeviceSummary> trustedDevices,
      long recoveryCodesRemaining) {
    this.userName = userName;
    this.providerType = providerType;
    this.mfaEnrollmentState = mfaEnrollmentState;
    this.passkeys = passkeys != null ? new ArrayList<>(passkeys) : new ArrayList<>();
    this.totpFactors = totpFactors != null ? new ArrayList<>(totpFactors) : new ArrayList<>();
    this.trustedDevices =
        trustedDevices != null ? new ArrayList<>(trustedDevices) : new ArrayList<>();
    this.trustedDeviceCount = this.trustedDevices.size();
    this.recoveryCodesRemaining = recoveryCodesRemaining;
  }

  public String getUserName() {
    return userName;
  }

  public void setUserName(String userName) {
    this.userName = userName;
  }

  public String getProviderType() {
    return providerType;
  }

  public void setProviderType(String providerType) {
    this.providerType = providerType;
  }

  public String getMfaEnrollmentState() {
    return mfaEnrollmentState;
  }

  public void setMfaEnrollmentState(String mfaEnrollmentState) {
    this.mfaEnrollmentState = mfaEnrollmentState;
  }

  public List<PasskeySummary> getPasskeys() {
    return passkeys;
  }

  public void setPasskeys(List<PasskeySummary> passkeys) {
    this.passkeys = passkeys != null ? new ArrayList<>(passkeys) : new ArrayList<>();
  }

  public List<AdminTotpFactorSummary> getTotpFactors() {
    return totpFactors;
  }

  public void setTotpFactors(List<AdminTotpFactorSummary> totpFactors) {
    this.totpFactors = totpFactors != null ? new ArrayList<>(totpFactors) : new ArrayList<>();
  }

  public List<TrustedDeviceSummary> getTrustedDevices() {
    return trustedDevices;
  }

  public void setTrustedDevices(List<TrustedDeviceSummary> trustedDevices) {
    this.trustedDevices = trustedDevices != null ? new ArrayList<>(trustedDevices) : new ArrayList<>();
    this.trustedDeviceCount = this.trustedDevices.size();
  }

  public long getTrustedDeviceCount() {
    return trustedDeviceCount;
  }

  public void setTrustedDeviceCount(long trustedDeviceCount) {
    this.trustedDeviceCount = trustedDeviceCount;
  }

  public long getRecoveryCodesRemaining() {
    return recoveryCodesRemaining;
  }

  public void setRecoveryCodesRemaining(long recoveryCodesRemaining) {
    this.recoveryCodesRemaining = recoveryCodesRemaining;
  }
}
