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

import com.percussion.rest.sso.SsoLinkedIdentity;
import java.util.List;

/** Bridge contract implemented in sitemanage and stubbed in rest Spring tests. */
public interface IAuthReadinessAdaptor {

  AuthReadinessReport getReadinessReport();

  /**
   * Admin-only report export (#9566): renders the current readiness report as a secret-redacted
   * JSON envelope ({@code format=json}, default) or an RFC 4180 CSV table with spreadsheet-formula
   * neutralization ({@code format=csv}). Unknown formats are rejected with {@link
   * IllegalArgumentException} after the Admin RBAC check so non-admins always receive 403.
   */
  AuthReadinessExport exportReadinessReport(String format);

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

  /**
   * Admin SSO account-link inspector (#9401): metadata-only linked external identities for one
   * target user (provider id, provider type, subject, linked-at epoch millis). Never returns
   * secrets or tokens.
   */
  List<SsoLinkedIdentity> getAdminUserSsoLinks(String userName);

  /**
   * Admin SSO account-link force-unlink (#9401): remove exactly one linked external identity
   * from the target user. Requires recent Admin step-up MFA and emits a structured audit event.
   */
  MfaActionResult unlinkAdminUserSsoLink(String userName, String providerId, String subject);

  /**
   * Admin SSO session inspector (#9657): metadata-only active SSO session registrations for one
   * target user (protocol, provider id, opaque registration-hash prefix, created/expiry epoch
   * millis). Never returns raw IdP subjects, session indexes, or full registration hashes.
   */
  List<AdminSsoSessionSummary> getAdminUserSsoSessions(String userName);

  /**
   * Admin force sign-out everywhere (#9657): clears the target user's SSO session registrations,
   * bumps {@code SESSION_VERSION} (ending sessions on every node at their next request), and
   * terminates this node's local SSO sessions. Requires recent verified Admin step-up MFA, never
   * targets the acting administrator or a system service account, and emits a structured SSO
   * audit event.
   *
   * <p>If cancelling the target's pending login transactions fails (#9751), this throws
   * {@link IllegalStateException} (mapped to a retryable {@code 409}) after the registration
   * removal, {@code SESSION_VERSION} bump, and local termination have still run — never a false
   * success result, so a pending challenge that could not be cancelled is not reported revoked.
   */
  MfaActionResult revokeAllAdminUserSsoSessions(String userName);

  /**
   * Admin single-session SSO revocation (#9951): removes exactly the target user's live SSO
   * session registration selected by its opaque registration-id hash handle (the {@code
   * registrationIdHashPrefix} from the session list) and terminates the matching local session
   * on this node. Sibling sessions stay live (no {@code SESSION_VERSION} bump, no revocation
   * tombstone). Requires the Admin role, refuses self-targeting and system service accounts,
   * enforces recent step-up MFA when the acting administrator is enrolled (HTTP 428), emits a
   * structured SSO audit event, and throws {@link IllegalArgumentException} (HTTP 404) for an
   * unknown handle or a handle owned by another user.
   */
  MfaActionResult revokeAdminUserSsoSession(String userName, String sessionHandle);
}
