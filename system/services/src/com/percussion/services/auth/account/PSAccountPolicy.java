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
package com.percussion.services.auth.account;

import com.percussion.services.auth.data.PSAccountSecurity;
import java.time.Instant;

/**
 * Read-only snapshot of one account's security policy (#9400): the effective {@code accountPolicy}
 * ({@code INTERACTIVE_MFA_REQUIRED}, {@code SSO_EXTERNAL_MFA}, or {@code NON_INTERACTIVE_SERVICE}),
 * the optional {@code mfaEnforcementCohort}, enrollment metadata, and whether the target is an
 * internal system service account whose policy is platform-managed and therefore not
 * Admin-editable. {@code mfaEnforcementCohort} and {@code updatedAt} are {@code null} when unset
 * (no cohort assigned / no security row persisted yet).
 */
public record PSAccountPolicy(
    String userName,
    String accountPolicy,
    String mfaEnforcementCohort,
    String mfaEnrollmentState,
    Instant updatedAt,
    boolean systemServiceUser) {

  public PSAccountPolicy {
    accountPolicy =
        accountPolicy != null ? accountPolicy : PSAccountSecurity.POLICY_INTERACTIVE_MFA_REQUIRED;
    mfaEnrollmentState =
        mfaEnrollmentState != null ? mfaEnrollmentState : PSAccountSecurity.MFA_STATE_NONE;
  }

  /** Compatibility constructor for callers that only carry policy/cohort/system-flag (#9400). */
  public PSAccountPolicy(
      String userName, String accountPolicy, String mfaEnforcementCohort, boolean systemServiceUser) {
    this(
        userName,
        accountPolicy,
        mfaEnforcementCohort,
        PSAccountSecurity.MFA_STATE_NONE,
        null,
        systemServiceUser);
  }
}
