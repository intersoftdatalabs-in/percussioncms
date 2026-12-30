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
package com.percussion.services.auth.mfa;

import jakarta.servlet.http.HttpSession;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

/** Coordinates MFA challenge/enrollment transactions, TOTP, recovery codes, lockouts, and step-up. */
public interface IPSMfaService {

  String SESSION_ATTR_STEP_UP_UNTIL = "RX_MFA_STEP_UP_UNTIL";

  PSMfaTxStatus createLoginTransaction(
      String txType,
      String userName,
      String redirectUrl,
      String locale,
      Collection<String> roles);

  PSMfaTxStatus getTransactionStatus(String txId);

  PSMfaChallengeOutcome verifyChallengeTotp(String txId, String code, String requestIp);

  PSMfaChallengeOutcome verifyChallengeRecoveryCode(String txId, String code, String requestIp);

  PSTotpEnrollmentStart startEnrollOnlyTotp(String txId, String label);

  PSTotpConfirmOutcome completeEnrollOnlyTotp(
      String txId, String totpId, String code, String requestIp);

  boolean cancelTransaction(String txId);

  PSProfileMfaStatus getProfileMfaStatus(
      String userName, Collection<String> roles, HttpSession session);

  long verifyStepUp(String userName, String code, String requestIp, HttpSession session);

  long verifyStepUp(
      String userName, String code, boolean useRecoveryCode, String requestIp, HttpSession session);

  void requireStepUpIfEnrolled(String userName, HttpSession session);

  /**
   * Strict recent-step-up enforcement for high-impact administrative mutations (#9401): requires
   * the user to have an enrolled MFA factor ({@link IllegalStateException} otherwise) and a
   * currently active step-up verification window ({@link PSStepUpRequiredException} otherwise).
   */
  void requireStepUp(String userName, HttpSession session);

  PSTotpEnrollmentStart startProfileTotpEnrollment(
      String userName, String label, HttpSession session);

  PSTotpConfirmOutcome confirmProfileTotpEnrollment(
      String userName, String totpId, String code, HttpSession session);

  void disableProfileTotp(String userName, Collection<String> roles, HttpSession session);

  List<String> regenerateRecoveryCodes(String userName, HttpSession session);

  PSPasskeyOptions startChallengePasskey(String txId, String requestOrigin);

  /**
   * Starts a public first-factor passkey sign-in ceremony (discoverable when {@code userName} is
   * blank; username-first allowed credentials otherwise).
   */
  PSPasskeyOptions startLoginPasskey(String userName, String requestOrigin);

  /**
   * Verifies a public first-factor passkey sign-in assertion with rate-limit and account lockout
   * enforcement; returns the resolved CMS user on success.
   */
  PSPasskeyLoginOutcome verifyLoginPasskey(
      String challengeTxId,
      String credentialJson,
      String requestOrigin,
      String requestIp);

  /** Records passkey sign-in as recent MFA assurance for step-up-sensitive profile actions. */
  void markStepUpAssured(HttpSession session);

  PSMfaChallengeOutcome verifyChallengePasskey(
      String txId,
      String challengeTxId,
      String credentialJson,
      String requestOrigin,
      String requestIp);

  PSPasskeyOptions startEnrollOnlyPasskey(String txId, String label, String requestOrigin);

  PSTotpConfirmOutcome completeEnrollOnlyPasskey(
      String txId,
      String challengeTxId,
      String label,
      String credentialJson,
      String requestOrigin,
      String requestIp);

  PSPasskeyOptions startProfilePasskeyStepUp(
      String userName, String requestOrigin, HttpSession session);

  long verifyProfilePasskeyStepUp(
      String userName,
      String challengeTxId,
      String credentialJson,
      String requestOrigin,
      String requestIp,
      HttpSession session);

  List<PSPasskeySummary> listProfilePasskeys(String userName);

  boolean canDeleteLastPasskey(String userName, Collection<String> roles);

  PSPasskeyOptions startProfilePasskeyRegistration(
      String userName,
      String displayName,
      String label,
      String requestOrigin,
      HttpSession session);

  PSPasskeyRegisterOutcome finishProfilePasskeyRegistration(
      String userName,
      String challengeTxId,
      String label,
      String credentialJson,
      String requestOrigin,
      HttpSession session);

  void renameProfilePasskey(String userName, String passkeyId, String newLabel);

  void deleteProfilePasskey(
      String userName, String passkeyId, Collection<String> roles, HttpSession session);

  /** Configured trusted-device lifetime in days ({@code auth.mfa.rememberDeviceDays}); 0 = disabled. */
  int getRememberDeviceDays();

  /**
   * Issues a trusted-device token after a successful MFA challenge (#9320). Returns empty when
   * remembered devices are disabled. The raw token is returned once for the HttpOnly cookie and
   * must never be logged or persisted (only its SHA-256 hash is stored).
   */
  Optional<PSTrustedDeviceIssued> issueTrustedDevice(String userName, String label);

  /**
   * As {@link #issueTrustedDevice(String, String)} but stamps the device with the explicitly
   * supplied account {@code SESSION_VERSION} (the version of the just-finalized browser
   * session) instead of looking the current version up at issuance time. A back-channel logout
   * racing issuance bumps the account version, so a device stamped with the pre-race version
   * correctly fails validation instead of surviving the logout (#9320 Codex P1).
   */
  Optional<PSTrustedDeviceIssued> issueTrustedDevice(
      String userName, String label, long expectedSessionVersion);

  /**
   * Validates a presented trusted-device cookie token for {@code userName} (#9320): hash lookup,
   * owning user, expiry, active status, and the account SESSION_VERSION bound at issuance.
   */
  boolean isTrustedDeviceValid(String userName, String rawToken);

  /**
   * As {@link #isTrustedDeviceValid} but returns the trusted device's stamped account
   * {@code SESSION_VERSION} on success (or {@code -1} when invalid), so login finalization can
   * reject completion if a revocation bump lands between validation and session creation.
   */
  long validateTrustedDevice(String userName, String rawToken);

  /** Lists the signed-in user's currently valid trusted devices (newest trust last). */
  List<PSTrustedDeviceSummary> listProfileTrustedDevices(String userName);

  /** Revokes one trusted device for the signed-in user; requires recent step-up when enrolled. */
  boolean revokeProfileTrustedDevice(String userName, String deviceId, HttpSession session);

  /** Revokes every trusted device for the signed-in user; requires recent step-up when enrolled. */
  int revokeAllProfileTrustedDevices(String userName, HttpSession session);

  /**
   * Admin inspection (#9402): metadata-only summaries of the target user's active, non-expired
   * trusted devices. Never returns raw tokens or token hashes. Callers enforce Admin RBAC.
   */
  List<PSTrustedDeviceSummary> listTrustedDevicesForAdmin(String userName);

  /**
   * Admin selective revocation (#9402): revoke one active trusted device owned by the target
   * user. Callers enforce Admin RBAC, recent Admin step-up, self-target rejection, transaction and
   * audit. Returns {@code false} when no active device matched.
   */
  boolean revokeTrustedDeviceForAdmin(String userName, String deviceId);

  /**
   * Admin bulk revocation (#9402): revoke every active trusted device owned by the target user.
   * Callers enforce Admin RBAC, recent Admin step-up, self-target rejection, transaction and
   * audit. Returns the number of devices revoked.
   */
  int revokeAllTrustedDevicesForAdmin(String userName);
}
