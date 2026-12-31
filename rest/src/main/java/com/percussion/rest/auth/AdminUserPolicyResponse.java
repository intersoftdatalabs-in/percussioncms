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
package com.percussion.rest.auth;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Wire DTO for one user's effective per-account security policy (#9400): the {@code accountPolicy}
 * ({@code INTERACTIVE_MFA_REQUIRED}, {@code SSO_EXTERNAL_MFA}, or {@code NON_INTERACTIVE_SERVICE}),
 * the optional {@code mfaEnforcementCohort}, provider/enrollment metadata, and whether the target
 * is a platform-managed system service account (whose policy is not Admin-editable). {@code
 * updatedAt} is an ISO-8601 UTC string (or null): the CXF Jackson provider's default mapper
 * serializes {@code Instant} as an empty string on the live wire (#8983), so strings are
 * mapper-proof.
 */
@XmlRootElement(name = "AdminUserPolicyResponse")
@JsonRootName("AdminUserPolicyResponse")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Effective account security policy and MFA enforcement cohort for one user")
public class AdminUserPolicyResponse {

  private String userName;
  private String providerType;
  private String accountPolicy;
  private String mfaEnforcementCohort;
  private String mfaEnrollmentState;
  private boolean systemServiceUser;

  @Schema(description = "ISO-8601 UTC last-update timestamp, or null when never persisted")
  private String updatedAt;

  public AdminUserPolicyResponse() {}

  public AdminUserPolicyResponse(
      String userName,
      String accountPolicy,
      String mfaEnforcementCohort,
      boolean systemServiceUser) {
    this.userName = userName;
    this.accountPolicy = accountPolicy;
    this.mfaEnforcementCohort = mfaEnforcementCohort;
    this.systemServiceUser = systemServiceUser;
  }

  public AdminUserPolicyResponse(
      String userName,
      String providerType,
      String accountPolicy,
      String mfaEnforcementCohort,
      String mfaEnrollmentState,
      boolean systemServiceUser,
      String updatedAt) {
    this.userName = userName;
    this.providerType = providerType;
    this.accountPolicy = accountPolicy;
    this.mfaEnforcementCohort = mfaEnforcementCohort;
    this.mfaEnrollmentState = mfaEnrollmentState;
    this.systemServiceUser = systemServiceUser;
    this.updatedAt = updatedAt;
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

  public String getAccountPolicy() {
    return accountPolicy;
  }

  public void setAccountPolicy(String accountPolicy) {
    this.accountPolicy = accountPolicy;
  }

  public String getMfaEnforcementCohort() {
    return mfaEnforcementCohort;
  }

  public void setMfaEnforcementCohort(String mfaEnforcementCohort) {
    this.mfaEnforcementCohort = mfaEnforcementCohort;
  }

  public String getMfaEnrollmentState() {
    return mfaEnrollmentState;
  }

  public void setMfaEnrollmentState(String mfaEnrollmentState) {
    this.mfaEnrollmentState = mfaEnrollmentState;
  }

  public boolean isSystemServiceUser() {
    return systemServiceUser;
  }

  public void setSystemServiceUser(boolean systemServiceUser) {
    this.systemServiceUser = systemServiceUser;
  }

  public String getUpdatedAt() {
    return updatedAt;
  }

  public void setUpdatedAt(String updatedAt) {
    this.updatedAt = updatedAt;
  }
}
