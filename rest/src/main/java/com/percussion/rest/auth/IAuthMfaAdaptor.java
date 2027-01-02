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

/** Bridge interface connecting {@link AuthMfaResource} to {@code sitemanage} MFA services. */
public interface IAuthMfaAdaptor {

  ProfileMfaStatus getMyMfaStatus();

  MfaStepUpResponse verifyStepUp(MfaStepUpRequest request);

  TotpEnrollStartResponse startTotpEnrollment(TotpEnrollStartRequest request);

  TotpEnrollConfirmResponse confirmTotpEnrollment(TotpEnrollConfirmRequest request);

  MfaActionResult disableTotp();

  RecoveryCodesRegenerateResponse regenerateRecoveryCodes();

  PasskeyListResponse listPasskeys();

  PasskeyOptionsResponse startPasskeyRegistration(PasskeyOptionsRequest request);

  PasskeyRegisterFinishResponse finishPasskeyRegistration(PasskeyRegisterFinishRequest request);

  MfaActionResult renamePasskey(String passkeyId, PasskeyRenameRequest request);

  MfaActionResult deletePasskey(String passkeyId);

  PasskeyOptionsResponse startPasskeyStepUp();

  MfaStepUpResponse verifyPasskeyStepUp(PasskeyStepUpVerifyRequest request);

  TrustedDeviceListResponse listTrustedDevices();

  MfaActionResult revokeTrustedDevice(String deviceId);

  MfaActionResult revokeAllTrustedDevices();

  /**
   * Lists the signed-in user's own live SSO session registrations (#9909), metadata-only,
   * oldest first, plus whether an enrolled passkey is available for step-up.
   */
  MySsoSessionListResponse listMySsoSessions();

  /**
   * Self-service sign-out everywhere (#9909): requires recent step-up when MFA is enrolled,
   * then clears the signed-in user's SSO session registrations, cancels pending login
   * transactions, bumps {@code SESSION_VERSION}, and terminates this node's local SSO sessions.
   */
  MfaActionResult revokeAllMySsoSessions();

  /**
   * Self-service single-session revocation (#9951): removes exactly one of the signed-in user's
   * live SSO session registrations selected by its opaque registration-id hash handle (the
   * {@code registrationIdHashPrefix} from the session list) and terminates the matching local
   * session. Sibling sessions stay live — no session-version bump and no revocation tombstone.
   * Requires recent step-up when MFA is enrolled; a handle that is unknown or owned by another
   * user throws {@link IllegalArgumentException} (HTTP 404).
   */
  MfaActionResult revokeMySsoSession(String sessionHandle);
}
