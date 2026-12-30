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
 * Wire DTO for updating one user's per-account security policy and MFA enforcement cohort (#9400).
 * Values are validated against a strict allowlist and a safe cohort-name pattern.
 */
@XmlRootElement(name = "AdminUserPolicyRequest")
@JsonRootName("AdminUserPolicyRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Administrator update of a user's account policy and MFA enforcement cohort")
public class AdminUserPolicyRequest {

  private String accountPolicy;
  private String mfaEnforcementCohort;

  public AdminUserPolicyRequest() {}

  public AdminUserPolicyRequest(String accountPolicy, String mfaEnforcementCohort) {
    this.accountPolicy = accountPolicy;
    this.mfaEnforcementCohort = mfaEnforcementCohort;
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
}
