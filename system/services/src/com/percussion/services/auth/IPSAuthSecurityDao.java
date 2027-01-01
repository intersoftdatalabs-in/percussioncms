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
package com.percussion.services.auth;

import com.percussion.services.auth.data.PSAccountSecurity;
import com.percussion.services.auth.data.PSAuthLoginTx;
import com.percussion.services.auth.data.PSAuthToken;
import com.percussion.services.auth.data.PSMfaPasskey;
import com.percussion.services.auth.data.PSMfaRecoveryCode;
import com.percussion.services.auth.data.PSMfaTotp;
import com.percussion.services.auth.data.PSMfaTrustedDevice;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Persistence contract for authentication, MFA factors, recovery codes, and tokens.
 *
 * <p>Every account-scoped {@code userName} lookup/mutation matches case-insensitively (#9728,
 * #9751): rows recorded under IdP-supplied casing must resolve for the canonical CMS account
 * name on case-sensitive databases.
 */
public interface IPSAuthSecurityDao {

  Optional<PSAccountSecurity> findAccountSecurity(String userName);

  List<PSAccountSecurity> findAllAccountSecurity();

  List<PSAccountSecurity> findByNormalizedEmail(String emailNormalized);

  List<PSAccountSecurity> findVerifiedByNormalizedEmail(String emailNormalized);

  PSAccountSecurity saveAccountSecurity(PSAccountSecurity entity);

  List<PSMfaTotp> findActiveTotpByUser(String userName);

  List<PSMfaPasskey> findActivePasskeysByUser(String userName);

  long countUnusedRecoveryCodes(String userName);

  /**
   * Grouped active-TOTP counts keyed by case-normalized user name ({@code Locale.ROOT}
   * lower-case, trimmed; #9748). Rows recorded under different casings of the same account
   * (for example IdP-supplied {@code Alice} versus canonical CMS {@code alice}) are merged
   * into a single summed count.
   */
  Map<String, Integer> countActiveTotpByUsers();

  /** Grouped active-passkey counts; same case-normalized keys as {@link #countActiveTotpByUsers()}. */
  Map<String, Integer> countActivePasskeysByUsers();

  /** Grouped unused-recovery-code counts; same case-normalized keys as {@link #countActiveTotpByUsers()}. */
  Map<String, Integer> countUnusedRecoveryCodesByUsers();

  PSAuthToken saveToken(PSAuthToken token);

  Optional<PSAuthToken> findTokenByHash(String tokenHash);

  int consumeAuthTokenAtomically(String tokenHash, String tokenType, Instant consumedAt);

  int invalidateUnconsumedTokens(String userName, String tokenType, Instant consumedAt);

  int purgeExpiredTokens(Instant cutoff);

  PSAuthLoginTx saveLoginTx(PSAuthLoginTx tx);

  Optional<PSAuthLoginTx> findLoginTx(String txId);

  int consumeLoginTxAtomically(String txId, String expectedType, Date now);

  int incrementLoginTxAttemptsAtomically(String txId, int maxAttempts, Date now);

  int cancelLoginTx(String txId);

  int purgeExpiredLoginTx(Instant cutoff);

  PSMfaTotp saveTotp(PSMfaTotp totp);

  Optional<PSMfaTotp> findTotpById(String totpId);

  List<PSMfaTotp> findTotpByUserAndStatus(String userName, String status);

  int advanceTotpLastUsedStepAtomically(String totpId, long newStep, Date usedAt);

  int revokeTotpByUser(String userName, String currentStatus);

  void saveRecoveryCodes(List<PSMfaRecoveryCode> codes);

  List<PSMfaRecoveryCode> findUnusedRecoveryCodesByUser(String userName);

  int consumeRecoveryCodeAtomically(String codeId, Date usedAt);

  int invalidateUnusedRecoveryCodesByUser(String userName, Date usedAt);

  /**
   * Resolves the account-security row for {@code userName} case-insensitively (#9728): an SSO
   * authentication may preserve IdP-supplied user-name casing ({@code Alice}) while an admin
   * force sign-out bumps the canonical CMS account name ({@code alice}), and {@code
   * PSX_ACCOUNT_SECURITY} must resolve both to the same row on case-sensitive databases.
   */
  long findSessionVersion(String userName);

  /** Case-insensitive counterpart of {@link #findSessionVersion} for the bump side (#9728). */
  long incrementSessionVersion(String userName);

  /**
   * Cancels every {@code PENDING} login transaction (MFA / passkey challenge) recorded for
   * {@code userName}, matched case-insensitively (#9728), and returns how many were cancelled.
   * Database failures propagate to the caller: a failed cancellation must never be reported as
   * success while a pending challenge on another node can still complete.
   */
  int cancelPendingLoginTxForUser(String userName);

  PSMfaPasskey savePasskey(PSMfaPasskey passkey);

  Optional<PSMfaPasskey> findPasskeyById(String passkeyId);

  Optional<PSMfaPasskey> findActivePasskeyByCredentialId(String credentialId);

  int renamePasskey(String passkeyId, String userName, String newLabel);

  int revokePasskey(String passkeyId, String userName);

  int updatePasskeySignCountAtomically(
      String passkeyId,
      long expectedSignCount,
      long newSignCount,
      boolean backupEligible,
      boolean backupState,
      Date lastUsedAt);

  Optional<String> findInternalLoginUserId(String userName);

  int updateInternalUserPassword(String userId, String encodedPassword);

  int revokeAllPasskeysByUser(String userName);

  long recordPasswordChangeAndBumpSessionVersion(String userName, Date changedAt);

  PSMfaTrustedDevice saveTrustedDevice(PSMfaTrustedDevice device);

  Optional<PSMfaTrustedDevice> findTrustedDeviceByHash(String tokenHash);

  List<PSMfaTrustedDevice> findActiveTrustedDevicesByUser(String userName);

  int revokeTrustedDevice(String deviceId, String userName);

  int revokeAllTrustedDevicesByUser(String userName);

  int touchTrustedDevice(String deviceId, Date usedAt);

  int purgeExpiredTrustedDevices(Instant cutoff);

  Map<String, Boolean> checkSchemaTablesPresent();
}
