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
package com.percussion.apibridge;

import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.servlets.PSSsoSessionTerminator;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * Shared "sign out everywhere" enforcement sequence for one CMS account (#9657 Admin force
 * sign-out, #9909 self-service sign-out everywhere; siblings such as #9911 can reuse the same
 * sequence). Extracted from {@code AuthReadinessAdaptor.revokeAllAdminUserSsoSessions} so the
 * database/termination ordering lives in one place.
 *
 * <p>Each shared-store step commits before this node's local session monitors are acquired
 * (#9657 Codex round-2 P1): the sequence is deliberately NOT wrapped in a single transaction.
 * Holding registration-deletion row locks across local termination would invert lock order
 * against a concurrent OIDC/SAML callback that holds its session monitor while writing a
 * registration row, which could stall both requests until a database timeout.
 *
 * <p>Pending-login-tx failure propagation (#9751): a failure to cancel pending MFA/passkey login
 * transactions is never swallowed into a success result — a challenge on another node could
 * still complete. The remaining enforcement steps still run so the account is not left signed
 * in because cancellation hiccuped, then a retryable {@link IllegalStateException} is thrown so
 * callers surface a conflict instead of reporting sign-out success (and emit no success audit).
 */
final class SsoSessionRevocationSequence {

  private static final Logger log = LogManager.getLogger(SsoSessionRevocationSequence.class);

  /** Counts-only outcome of one completed revocation sequence (never session/secret material). */
  record Outcome(
      int registrationsRemoved,
      int localSessionsTerminated,
      int pendingLoginTxCancelled) {}

  /**
   * Outcome of one single-session revocation (#9951): the shared-store result plus how many local
   * sessions this node terminated (never session/secret material or the handle).
   */
  record SessionOutcome(
      IPSSsoStateStore.SessionRegistrationRemovalOutcome storeOutcome,
      int localSessionsTerminated) {}

  private SsoSessionRevocationSequence() {}

  /**
   * Validates and normalizes one opaque registration-id hash handle (#9951).
   *
   * @throws IllegalArgumentException when the handle is blank or not a 1–64 character hex string
   */
  static String requireValidSessionHandle(String sessionHandle) {
    String handle = IPSSsoStateStore.normalizeRegistrationHandle(sessionHandle);
    if (handle == null) {
      throw new IllegalArgumentException("Valid session handle is required");
    }
    return handle;
  }

  /**
   * Runs the single-session revocation sequence for one canonical CMS account (#9951): removes the
   * selected live registration from the shared store first (its own committed transaction — see
   * the class note), then terminates the matching local SSO session on this node. Unlike the bulk
   * sequences, no revocation tombstone is recorded and {@code SESSION_VERSION} is deliberately
   * not bumped, so sibling sessions (and in-flight sign-ins) for the same account stay untouched.
   *
   * @param cleanTarget canonical CMS user name (already validated/trimmed by the caller)
   * @param sessionHandle normalized opaque registration-id hash handle from a session listing
   * @param store shared SSO state store (registrations)
   * @return the shared-store outcome plus local termination count (0 unless the row was removed)
   */
  static SessionOutcome revokeSingle(
      String cleanTarget, String sessionHandle, IPSSsoStateStore store) {
    IPSSsoStateStore.SessionRegistrationRemovalOutcome outcome =
        store.removeSessionRegistrationByHandle(
            cleanTarget, sessionHandle, System.currentTimeMillis());
    int localTerminated = 0;
    if (outcome == IPSSsoStateStore.SessionRegistrationRemovalOutcome.REMOVED) {
      localTerminated = terminateLocalSsoSessionByHandle(cleanTarget, sessionHandle);
    }
    return new SessionOutcome(outcome, localTerminated);
  }

  /**
   * Terminate this node's local OIDC/SAML session matching one opaque registration-id hash
   * handle (#9951). Best effort: the shared registration row is already removed and a local
   * termination failure is logged, never surfaced.
   */
  static int terminateLocalSsoSessionByHandle(String cleanTarget, String sessionHandle) {
    try {
      return PSSsoSessionTerminator.terminateSessionByHandle(cleanTarget, sessionHandle);
    } catch (RuntimeException ex) {
      log.warn(
          "Local SSO single-session termination skipped for {}: {}",
          cleanTarget,
          ex.getMessage());
      return 0;
    }
  }

  /**
   * Runs the shared sign-out-everywhere enforcement sequence for one canonical CMS account.
   *
   * <p>Order: shared registrations + revocation tombstones first, then cluster-wide cancellation
   * of pending MFA/passkey login transactions, then the {@code SESSION_VERSION} bump that ends
   * every remaining session on its next request everywhere, then this node's local SSO sessions
   * immediately.
   *
   * @param cleanTarget canonical CMS user name (already validated/trimmed by the caller)
   * @param store shared SSO state store (registrations + tombstones)
   * @param authSecurityDao authentication security DAO (pending-tx cancel + version bump)
   * @param actionLabel operator-facing label for the action ("force sign-out" or "sign-out")
   * @return counts-only outcome of a fully completed sequence
   * @throws IllegalStateException when pending-login cancellation fails; the remaining
   *     enforcement steps have already run and the action is safe to retry
   */
  static Outcome revokeAll(
      String cleanTarget,
      IPSSsoStateStore store,
      IPSAuthSecurityDao authSecurityDao,
      String actionLabel) {
    // Shared registrations first (this also records subject-only and account-scoped revocation
    // tombstones so an in-flight sign-in started before now cannot complete on any node, even
    // for an account with no registration row yet), then the cluster-wide cancellation of any
    // pending MFA/passkey login transactions (shared PSX_AUTH_LOGIN_TX state), then the
    // SESSION_VERSION bump, then this node's local SSO sessions. Each shared-store step is its
    // own committed transaction (see the class note), so no database row lock is held while
    // local session monitors are acquired.
    int removed = store.removeSessionRegistrationsByUser(cleanTarget, System.currentTimeMillis());
    int pendingCancelled = 0;
    RuntimeException pendingCancelFailure = null;
    try {
      pendingCancelled = authSecurityDao.cancelPendingLoginTxForUser(cleanTarget);
    } catch (RuntimeException ex) {
      pendingCancelFailure = ex;
      log.error(
          "Pending login transaction cancellation failed for {} ({}); {} will be"
              + " reported as failed and must be retried",
          cleanTarget,
          ex.getMessage(),
          actionLabel,
          ex);
    }
    authSecurityDao.incrementSessionVersion(cleanTarget);
    int localTerminated = terminateLocalSsoSessions(cleanTarget);
    if (pendingCancelFailure != null) {
      throw new IllegalStateException(
          "Failed to cancel pending login transactions for user "
              + cleanTarget
              + "; the "
              + actionLabel
              + " did not fully complete — retry it.",
          pendingCancelFailure);
    }
    return new Outcome(removed, localTerminated, pendingCancelled);
  }

  /**
   * Terminate this node's local OIDC and SAML SSO sessions for the target user through the
   * servlet-side bridge (the registries themselves are package-private). Best effort: the
   * {@code SESSION_VERSION} bump already guarantees these sessions end at their next request,
   * so a local termination failure is logged, never surfaced.
   *
   * <p>Package-visible so the provider-scoped emergency kill switch (#9911, {@code
   * SsoIdpConfigAdaptor.revokeAllActiveSessions}) reuses the identical local-termination bridge
   * after its shared registration deletion has committed.
   */
  static int terminateLocalSsoSessions(String cleanTarget) {
    try {
      return PSSsoSessionTerminator.terminateSessionsForUser(cleanTarget);
    } catch (RuntimeException ex) {
      log.warn(
          "Local SSO session termination skipped for {}: {}", cleanTarget, ex.getMessage());
      return 0;
    }
  }
}
