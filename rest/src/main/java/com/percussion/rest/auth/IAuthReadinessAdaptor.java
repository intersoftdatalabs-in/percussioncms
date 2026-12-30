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

/** Bridge contract implemented in sitemanage and stubbed in rest Spring tests. */
public interface IAuthReadinessAdaptor {

  AuthReadinessReport getReadinessReport();

  AuthMailTestResult sendTestEmail(AuthMailTestRequest request);

  AdminRecoveryResponse initiateAdminRecovery(AdminRecoveryRequest request);

  /** Admin factor inspector (#9240): metadata-only enrolled factors for one target user. */
  AdminUserFactorsResponse getAdminUserFactors(String userName);

  /** Admin selective revocation (#9240): revoke exactly one passkey of the target user. */
  MfaActionResult revokeAdminUserPasskey(String userName, String passkeyId);

  /** Admin TOTP reset (#9240): revoke the target user's TOTP factors. */
  MfaActionResult resetAdminUserTotp(String userName);

  /** Admin trusted-device revoke (#9402): revoke exactly one trusted device of the target user. */
  MfaActionResult revokeAdminUserTrustedDevice(String userName, String deviceId);

  /** Admin trusted-device bulk revoke (#9402): revoke all trusted devices of the target user. */
  MfaActionResult revokeAllAdminUserTrustedDevices(String userName);

  /** Admin account-policy inspection (#9400): effective accountPolicy and cohort for one user. */
  AdminUserPolicyResponse getAdminUserPolicy(String userName);

  /** Admin account-policy update (#9400): allowlisted policy + safe cohort with step-up + audit. */
  AdminUserPolicyResponse updateAdminUserPolicy(String userName, AdminUserPolicyRequest request);
}
