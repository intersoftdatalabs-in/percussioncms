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

package com.percussion.services.auth.sso;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Collection;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

/**
 * Shared store for short-lived SSO handshake and session state (#9533/#9534, parent #8977;
 * slices 1/2 and 2/2 of #9362).
 *
 * <p>Covers the JVM-local stores that broke clustered SSO without sticky sessions:
 *
 * <ul>
 *   <li>SAML assertion replay IDs — atomic {@link #insertAssertionIfAbsent} uniqueness with TTL
 *       expiry cleanup. An assertion ID accepted on one node must be rejected on every other node
 *       and after a restart, so the production implementation is database-backed
 *       ({@code PSX_SSO_ASSERTION_REPLAY}, unique primary key on the SHA-256 of the assertion ID).
 *   <li>Pending login transactions — SAML ({@code requestId}/RelayState plus the browser
 *       correlation token) and OIDC ({@code state}/{@code nonce}/PKCE verifier) records with a
 *       fixed TTL and single-use consume semantics.
 *   <li>Session registrations and revocation tombstones (#9534) — metadata for OIDC/SAML sessions
 *       ({@code PSX_SSO_SESSION_REGISTRATION}) and cross-node logout tombstones ({@code
 *       PSX_SSO_SESSION_REVOCATION}) so a back-channel logout / SLO processed on one node is
 *       enforced on every other node and survives restarts. The live {@code HttpSession} objects
 *       themselves stay node-local (the per-node registry maps are the local index); the shared
 *       store carries only provider/subject/session-key metadata (subject and session key hashed)
 *       and the CMS user name, which is what cross-node enforcement needs: tombstone checks at
 *       sign-in completion and {@code SESSION_VERSION} bumps for users resolved from registrations
 *       recorded on other nodes.
 *   <li>Single-logout records (#9658) — OIDC back-channel {@code logout_token} {@code jti} replay
 *       records and SAML SP-initiated pending {@code LogoutRequest} correlations, as dedicated
 *       kinds on {@code PSX_SSO_PENDING_LOGIN} keyed by SHA-256 hashes. Without this a replayed
 *       logout token could be accepted on a second node (or after a restart) and a SAML {@code
 *       LogoutResponse} landing on a different node than the one that sent the {@code
 *       LogoutRequest} would fail {@code InResponseTo} correlation.
 * </ul>
 *
 * <p>Implementations: {@code PSSsoStateStoreDao} (database-backed default, shared across cluster
 * nodes) and {@code PSInMemorySsoStateStore} (unit tests / single-node fallback). Both preserve
 * the fail-closed capacity semantics of the legacy in-JVM replay cache: at capacity a <em>new</em>
 * assertion is rejected rather than evicting a live (unexpired) record, because for IdP-initiated
 * assertions the replay record is the sole replay guard. Pending logins instead evict the oldest
 * expired-or-oldest record to bound growth, matching the legacy servlet behavior.
 *
 * <p>Secrets at rest: assertion IDs and SAML correlation tokens are never persisted raw —
 * implementations key/compare on their SHA-256 hex digests. The OIDC PKCE verifier is a
 * short-lived (10-minute), single-use secret persisted in the pending-login row; it must be
 * protected by the same database access controls as the CMS credential tables and is never logged.
 */
public interface IPSSsoStateStore {

  /** Maximum live assertion replay records retained before new assertions fail closed. */
  int MAX_ASSERTION_REPLAY_ENTRIES = 10_000;

  /** Maximum live pending login records retained per transaction kind. */
  int MAX_PENDING_LOGINS = 1024;

  /** Maximum live session registration rows retained per protocol (legacy per-registry bound). */
  int MAX_SESSION_REGISTRATIONS = 10_000;

  /**
   * Maximum live non-wildcard session revocation tombstones retained per protocol. A full wildcard
   * tombstone (both subject and session-key criteria absent — a provider-wide kill-switch
   * tombstone or an account-scoped tombstone) is exempt from cap eviction: cap churn evicts the
   * oldest non-wildcard rows first, and a wildcard leaves the store only when it expires
   * ({@link #SESSION_REVOCATION_TTL_MILLIS}), so per-row tombstones written while clearing a
   * provider can never resurrect a provider-wide kill by evicting its wildcard (#9944).
   */
  int MAX_SESSION_REVOCATIONS = 10_000;

  /**
   * Default maximum live OIDC logout-token {@code jti} replay records retained before new tokens
   * fail closed; used when a caller passes a non-positive bound to {@link
   * #insertLogoutJtiIfAbsent}. Matches the single-logout service's legacy default replay bound.
   */
  int MAX_LOGOUT_JTI_REPLAY_ENTRIES = 100_000;

  /** Maximum live SAML pending logout correlations retained (oldest evicted first). */
  int MAX_PENDING_LOGOUTS = 10_000;

  /**
   * Revocation tombstone retention: the full pending-login lifetime ({@link
   * IPSSsoOidcLoginService#STATE_TTL_MILLIS}, 10 minutes — both protocols share that handshake
   * TTL) plus a buffer, so a delayed callback from a handshake started before the logout is
   * still recognized as revoked. Registration rows are removed when their session ends; this
   * TTL is only the tombstone bound, registration expiry is a separate backstop
   * ({@link #SESSION_REGISTRATION_TTL_MILLIS}).
   */
  long SESSION_REVOCATION_TTL_MILLIS = IPSSsoOidcLoginService.STATE_TTL_MILLIS + 5L * 60_000L;

  /**
   * Registration-row retention backstop: rows are removed explicitly when the owning HTTP
   * session ends, so this bounds only rows orphaned by a node that died without unbinding. One
   * day comfortably exceeds any interactive session lifetime while keeping the table bounded by
   * the {@link #MAX_SESSION_REGISTRATIONS} count cap as the hard bound.
   */
  long SESSION_REGISTRATION_TTL_MILLIS = 24L * 60L * 60L * 1000L;

  /** SSO protocol a session registration / revocation tombstone belongs to. */
  enum SessionProtocol {
    OIDC,
    SAML
  }

  /**
   * One shared session registration as resolved for cross-node logout enforcement. Subject and
   * session key are deliberately absent: implementations key on their hashes and callers only
   * need the CMS user to bump {@code SESSION_VERSION} for.
   *
   * @param userName CMS user name recorded at sign-in (may be {@code null} for legacy SAML
   *     registrations that predate user capture)
   * @param createdAtEpochMs when the session was registered
   */
  record RegisteredSessionUser(String userName, long createdAtEpochMs) {}

  /** Length of the opaque registration-id hash prefix exposed to admin session inspection (#9657). */
  int REGISTRATION_ID_HASH_PREFIX_LENGTH = 12;

  /**
   * Metadata-only view of one live session registration for admin inspection (#9657). Subject and
   * session key never cross this boundary — not even their hashes; the registration id is exposed
   * only as an opaque hash prefix so an administrator can correlate a row with support evidence
   * without receiving a value that could be replayed or correlated against the IdP.
   *
   * @param protocol SSO protocol the session was registered under
   * @param providerId configured SSO provider id
   * @param registrationIdHashPrefix first {@link #REGISTRATION_ID_HASH_PREFIX_LENGTH} hex chars of
   *     the registration-id hash (never the full hash, never the raw registration id)
   * @param createdAtEpochMs when the session was registered
   * @param expiresAtEpochMs registration retention deadline (crash backstop, not session expiry)
   */
  record SessionRegistrationSummary(
      SessionProtocol protocol,
      String providerId,
      String registrationIdHashPrefix,
      long createdAtEpochMs,
      long expiresAtEpochMs) {}

  /**
   * Metadata-only view of one live session registration for provider-scoped admin session
   * inspection (#9911). Like {@link SessionRegistrationSummary} plus the CMS user name recorded
   * at sign-in, so an administrator can see which accounts a compromised or retired identity
   * provider currently has signed in. Subject and session key never cross this boundary — not
   * even their hashes; the registration id is exposed only as an opaque hash prefix.
   *
   * @param protocol SSO protocol the session was registered under
   * @param providerId configured SSO provider id
   * @param userName CMS user name recorded at sign-in, or {@code null} for legacy SAML
   *     registrations that predate user capture
   * @param registrationIdHashPrefix first {@link #REGISTRATION_ID_HASH_PREFIX_LENGTH} hex chars of
   *     the registration-id hash (never the full hash, never the raw registration id)
   * @param createdAtEpochMs when the session was registered
   * @param expiresAtEpochMs registration retention deadline (crash backstop, not session expiry)
   */
  record ProviderSessionSummary(
      SessionProtocol protocol,
      String providerId,
      String userName,
      String registrationIdHashPrefix,
      long createdAtEpochMs,
      long expiresAtEpochMs) {}

  /**
   * Internal exact-claim snapshot of one live session registration for the provider kill switch
   * (#9911/#9944). Carries the <em>full</em> registration-id hash so the caller can later delete
   * exactly the rows it enforced (see {@link
   * #removeClaimedSessionRegistrationsByProvider}) — the hash is the SHA-256 of a node-minted
   * registration id, is never a session id or token, and must never be logged or exposed through
   * the admin inspection API (which uses {@link ProviderSessionSummary}'s prefix only).
   *
   * @param protocol SSO protocol the session was registered under
   * @param providerId configured SSO provider id
   * @param userName CMS user name recorded at sign-in, or {@code null} for legacy SAML
   *     registrations that predate user capture
   * @param registrationIdHash full SHA-256 hex of the registration id (internal claim key only)
   * @param createdAtEpochMs when the session was registered
   * @param expiresAtEpochMs registration retention deadline (crash backstop, not session expiry)
   */
  record ProviderSessionRegistrationClaim(
      SessionProtocol protocol,
      String providerId,
      String userName,
      String registrationIdHash,
      long createdAtEpochMs,
      long expiresAtEpochMs) {}

  /**
   * Atomically records {@code assertionId} until {@code expiryEpochMs} when no live record exists.
   *
   * @param assertionId raw SAML assertion ID (implementations hash it before persisting)
   * @param expiryEpochMs retention deadline in epoch milliseconds (assertion expiry plus skew)
   * @param nowMs current time in epoch milliseconds; expired records are pruned first
   * @return {@code true} when the ID was newly recorded (first sighting — accept), {@code false}
   *     when an unexpired record already exists (replay — reject) or the store is at capacity
   *     (fail closed — reject)
   */
  boolean insertAssertionIfAbsent(String assertionId, long expiryEpochMs, long nowMs);

  /**
   * Stores one pending SAML login keyed by its RelayState. Re-storing the same RelayState
   * replaces the previous record. Expired records are pruned and the oldest record is evicted at
   * capacity so growth stays bounded.
   *
   * @param state pending SAML login state (never {@code null})
   * @param correlationToken browser-bound correlation token minted at login start (hashed at rest)
   */
  void storePendingSaml(PSSsoSamlLoginState state, String correlationToken)
      throws IllegalArgumentException;

  /** Outcome of a single-use pending SAML consume. */
  enum SamlConsumeOutcome {
    /** Record present, unexpired, and correlation-matched; {@code state} carries the login. */
    FOUND,
    /** No record for the RelayState (unsolicited / IdP-initiated candidate). */
    NOT_FOUND,
    /**
     * Record existed but was expired or correlation-mismatched; it has been burned. Callers must
     * reject outright and must not fall through to unsolicited completion (legacy servlet-map
     * semantics preserved by #9533).
     */
    REJECTED
  }

  /** Result of {@link #consumePendingSaml}; {@code state} is non-null only for {@code FOUND}. */
  record SamlConsumeResult(SamlConsumeOutcome outcome, PSSsoSamlLoginState state) {}

  /**
   * Single-use consume of a pending SAML login: the record is removed whether or not it validates,
   * so a mismatched or expired attempt burns the RelayState exactly like the legacy servlet map.
   *
   * @param relayState RelayState from the ACS callback
   * @param correlationToken correlation cookie presented by the callback browser (may be
   *     {@code null}, which never matches)
   * @param nowMs current time in epoch milliseconds
   * @return {@code FOUND} with the pending state when present, unexpired, and
   *     correlation-matched; {@code REJECTED} when a record existed but did not validate;
   *     {@code NOT_FOUND} when no record exists
   */
  SamlConsumeResult consumePendingSaml(
      String relayState, String correlationToken, long nowMs);

  /**
   * Stores one pending OIDC login transaction keyed by its {@code state} value (which carries
   * {@code nonce} and the PKCE verifier inside {@link PSSsoLoginState}).
   *
   * @param state pending OIDC login state (never {@code null})
   */
  void storePendingOidc(PSSsoLoginState state) throws IllegalArgumentException;

  /**
   * Single-use consume of a pending OIDC login transaction.
   *
   * @param stateValue {@code state} query parameter from the authorization callback
   * @param nowMs current time in epoch milliseconds
   * @return the pending state when present and unexpired; otherwise empty
   */
  Optional<PSSsoLoginState> consumePendingOidc(String stateValue, long nowMs);

  /**
   * Records one SSO session registration (#9534) keyed by a caller-generated registration id
   * (implementations persist only its SHA-256). Re-recording the same id replaces the row.
   * Expired rows are pruned first and the oldest row of the same protocol is evicted at
   * {@link #MAX_SESSION_REGISTRATIONS} so growth stays bounded; the owning registry removes the
   * row when its HTTP session ends, so {@code expiryEpochMs} is only a crash backstop.
   *
   * @param registrationId unique id minted by the registering node for this registration
   * @param subject IdP subject (OIDC {@code sub} / SAML NameID), may be {@code null} (hashed)
   * @param sessionKey OIDC {@code sid} / SAML SessionIndex, may be {@code null} (hashed)
   * @param userName CMS user name, may be {@code null}
   */
  void recordSessionRegistration(
      String registrationId,
      SessionProtocol protocol,
      String providerId,
      String subject,
      String sessionKey,
      String userName,
      long createdAtEpochMs,
      long expiryEpochMs);

  /** Removes one session registration by its caller-generated id (no-op when absent). */
  void removeSessionRegistration(String registrationId);

  /** Outcome of removing one live session registration by its opaque handle (#9951). */
  enum SessionRegistrationRemovalOutcome {
    /** Exactly one live registration owned by the requested user matched and was removed. */
    REMOVED,
    /**
     * No live registration owned by the requested user matched (absent, expired, invalid handle,
     * or a row owned by another user).
     */
    NOT_FOUND,
    /**
     * More than one live registration owned by the requested user matched the handle; nothing
     * was removed. In practice handles are 48-bit hash prefixes, so this means a truncated
     * handle or an astronomically unlikely collision: refresh the list and retry.
     */
    AMBIGUOUS
  }

  /**
   * Removes exactly one live (unexpired as of {@code nowMs}) session registration owned by {@code
   * userName}, selected by its opaque handle (#9951) — the {@link #registrationIdHashPrefix}
   * exposed by session listings, matched as a case-insensitive hex prefix of the registration-id
   * hash. Matching is scoped to the owner (case-insensitively on the trimmed user name), so a
   * handle owned by another user is indistinguishable from an unknown handle, and the raw
   * registration id never crosses this boundary.
   *
   * <p>Unlike the bulk removals, this records no revocation tombstone and never bumps {@code
   * SESSION_VERSION}: single-session revocation ends only the selected session and leaves sibling
   * sessions (including in-flight sign-ins for the same account) unaffected.
   *
   * @return {@code REMOVED} when exactly one live row was removed; {@code NOT_FOUND} for a blank
   *     user, an invalid handle, an expired row, or a row owned by another user; {@code AMBIGUOUS}
   *     when more than one live row matched (nothing was removed)
   */
  SessionRegistrationRemovalOutcome removeSessionRegistrationByHandle(
      String userName, String registrationIdHashPrefix, long nowMs);

  /**
   * Finds registrations matching a verified logout identity, mirroring the session-matching
   * predicate: provider must match and at least one of subject/sessionKey must be supplied;
   * every supplied criterion must match the recorded (hashed) values.
   *
   * @return matching registrations (possibly empty, never {@code null})
   */
  List<RegisteredSessionUser> findSessionRegistrations(
      SessionProtocol protocol, String providerId, String subject, String sessionKey);

  /**
   * Finds the live (unexpired as of {@code nowMs}) session registrations recorded for one CMS user
   * (#9657), oldest first, for admin session inspection. Matching is case-insensitive on the
   * trimmed user name (the registries capture the IdP-supplied casing verbatim while the CMS
   * account name is canonical, so both sides are compared ignoring case, mirroring the local
   * terminators). Expired rows are excluded but not deleted. A blank user name yields an empty
   * list.
   *
   * @return metadata-only summaries (possibly empty, never {@code null})
   */
  List<SessionRegistrationSummary> findSessionRegistrationsByUser(String userName, long nowMs);

  /**
   * Removes every session registration recorded for one CMS user (#9657) — the shared-store half
   * of an administrator force sign-out — matching the trimmed user name case-insensitively (IdP
   * casing can differ from the canonical account name), and returns how many rows were removed.
   * For each removed
   * row that recorded a subject hash, a subject-only revocation tombstone is recorded as of {@code
   * nowMs} (see {@link #recordSessionRevocation}) so an in-flight sign-in started before the
   * forced sign-out cannot complete on any node afterwards, while a fresh sign-in started after
   * {@code nowMs} is unaffected. Rows without a subject hash record no subject tombstone: a
   * wildcard tombstone under the real provider id would revoke other users' in-flight sign-ins.
   * Independently of the removed rows, account-scoped revocation tombstones are recorded for both
   * protocols ({@link #recordAccountSessionRevocation}) in the same transaction, so a sign-in for
   * this account that was already in flight with no registration row yet (first handshake, or a
   * linked identity that had not registered) is still revoked at callback completion on every
   * node.
   *
   * @return number of registration rows removed (0 for a blank user name)
   */
  int removeSessionRegistrationsByUser(String userName, long nowMs);

  /**
   * Finds the live (unexpired as of {@code nowMs}) session registrations recorded for one
   * configured provider id (#9911), oldest first, for provider-scoped admin session inspection.
   * Matching is exact on the trimmed provider id (the adaptor canonicalizes the id from the
   * provider registry, and the registries record the configured provider id at sign-in). Expired
   * rows are excluded but not deleted. A blank provider id yields an empty list.
   *
   * @return metadata-only summaries carrying the CMS user name (possibly empty, never {@code
   *     null})
   */
  List<ProviderSessionSummary> findSessionRegistrationsByProvider(String providerId, long nowMs);

  /**
   * Removes every session registration recorded for one configured provider id (#9911) — the
   * shared-store half of the provider-scoped emergency kill switch — matching the trimmed
   * provider id exactly and returning how many rows were removed. For each removed row that
   * recorded a subject hash, a subject-only revocation tombstone is recorded as of {@code nowMs}
   * (see {@link #recordSessionRevocation}) so an in-flight sign-in for that subject started
   * before the kill switch cannot complete on any node afterwards, while a fresh sign-in started
   * after {@code nowMs} is unaffected. Rows without a subject hash record no subject tombstone.
   * Registrations belonging to other providers (and tombstones already recorded for them) are
   * untouched. The caller records a provider-wide wildcard tombstone (see {@link
   * #recordSessionRevocation} with a {@code null} subject and session key) when it needs to
   * revoke in-flight handshakes that had no registration row yet.
   *
   * @return number of registration rows removed (0 for a blank provider id)
   */
  int removeSessionRegistrationsByProvider(String providerId, long nowMs);

  /**
   * Finds the live (unexpired as of {@code nowMs}) session registrations recorded for one
   * configured provider id (#9944), oldest first, as exact deletion claims for the provider kill
   * switch. Same matching as {@link #findSessionRegistrationsByProvider} (exact trimmed provider
   * id), but each row carries its full registration-id hash for {@link
   * #removeClaimedSessionRegistrationsByProvider}. Internal enforcement use only — the full hash
   * must never reach an admin response or a log line.
   *
   * @return claim snapshots (possibly empty, never {@code null}; empty for a blank provider id)
   */
  List<ProviderSessionRegistrationClaim> findSessionRegistrationClaimsByProvider(
      String providerId, long nowMs);

  /**
   * Atomically removes only the exact registration rows named by {@code registrationIdHashes}
   * that still belong to {@code providerId} (#9944) — the conditional-delete half of the kill
   * switch's claim/enforce/delete sequence. A registration created concurrently after the
   * caller's claim snapshot is not named here and therefore survives this call (detectably, by a
   * re-scan), instead of being silently deleted by a find-then-delete race. Matching is exact on
   * the trimmed provider id plus the full registration-id hash; expired rows are pruned first and
   * are not counted. For each removed row that recorded a subject hash, the same subject-only
   * revocation tombstone as {@link #removeSessionRegistrationsByProvider} is recorded as of
   * {@code nowMs}; other providers' rows and tombstones are untouched.
   *
   * @param registrationIdHashes full registration-id hashes from a {@link
   *     ProviderSessionRegistrationClaim} snapshot (null/blank entries ignored)
   * @return number of registration rows removed (0 for a blank provider id or no claimed hashes)
   */
  int removeClaimedSessionRegistrationsByProvider(
      String providerId, long nowMs, Collection<String> registrationIdHashes);

  /**
   * Records account-scoped revocation tombstones for one CMS user (#9657 administrator force
   * sign-out): one wildcard tombstone per {@link SessionProtocol}, keyed by {@link
   * #accountRevocationProviderKey(String)} as the provider id, recorded as of {@code
   * recordedAtEpochMs} and expiring at {@code expiryEpochMs}. Enforced by {@link
   * #isAccountSessionRevoked} during sign-in completion so an in-flight handshake for the account
   * that had no session registration row at force sign-out time is still revoked on every node,
   * while a fresh sign-in started after {@code recordedAtEpochMs} is unaffected.
   *
   * @return number of tombstone rows recorded (0 for a blank user name)
   */
  int recordAccountSessionRevocation(String userName, long recordedAtEpochMs, long expiryEpochMs);

  /**
   * Whether an in-flight sign-in for {@code userName} that started at {@code
   * signInStartedAtEpochMs} is revoked by a live account-scoped tombstone (see {@link
   * #recordAccountSessionRevocation}) for {@code protocol}. Account-scoped tombstones are keyed
   * by the hashed account name, never a real provider id, so they match only the target account
   * and never other users or real logout tombstones.
   */
  boolean isAccountSessionRevoked(
      SessionProtocol protocol, String userName, long signInStartedAtEpochMs, long nowMs);

  /**
   * Records one cross-node revocation tombstone for a verified back-channel logout / SLO (#9534).
   * Expired tombstones are pruned first and the oldest <em>non-wildcard</em> tombstone of the same
   * protocol is evicted at {@link #MAX_SESSION_REVOCATIONS}; a full wildcard tombstone (both
   * criteria {@code null}) is exempt from cap eviction and leaves only by expiry (#9944).
   * Subject/sessionKey may be {@code null}; a {@code null} criterion on the tombstone is a
   * wildcard (see {@link #isSessionRevoked}).
   */
  void recordSessionRevocation(
      SessionProtocol protocol,
      String providerId,
      String subject,
      String sessionKey,
      long recordedAtEpochMs,
      long expiryEpochMs);

  /**
   * Whether a sign-in that started at {@code signInStartedAtEpochMs} is revoked by a live
   * tombstone, mirroring the legacy in-JVM revocation predicate: the tombstone must have been
   * recorded at or after the sign-in started and not yet expired, the provider must match, and
   * every criterion the tombstone supplied must equal the sign-in's values.
   */
  boolean isSessionRevoked(
      SessionProtocol protocol,
      String providerId,
      String subject,
      String sessionKey,
      long signInStartedAtEpochMs,
      long nowMs);

  /** Outcome of an atomic OIDC logout-token {@code jti} insert (#9658). */
  enum LogoutJtiInsertOutcome {
    /** The {@code jti} was newly recorded (first sighting — accept). */
    INSERTED,
    /** An unexpired record already exists for this provider + {@code jti} (replay — reject). */
    REPLAY,
    /**
     * The replay store is at its bound; nothing was recorded or evicted. Callers must fail closed
     * retryably so the IdP redelivers instead of treating the token as permanently invalid.
     */
    AT_CAPACITY
  }

  /**
   * Atomically records one OIDC back-channel {@code logout_token} {@code jti} for {@code
   * providerId} until {@code expiryEpochMs} when no live record exists (#9658). The record is
   * keyed on the SHA-256 of the provider + {@code jti} pair (neither value is persisted raw as a
   * key). Expired records are pruned first; at {@code maxEntries} live records a new {@code jti}
   * fails closed ({@link LogoutJtiInsertOutcome#AT_CAPACITY}) instead of evicting an unexpired
   * record, which would reopen a replay window.
   *
   * @param providerId OIDC provider id the token was verified for (trimmed; blank rejects)
   * @param jti {@code logout_token} {@code jti} claim (blank rejects as {@code REPLAY})
   * @param expiryEpochMs retention deadline in epoch milliseconds (acceptance window end)
   * @param nowMs current time in epoch milliseconds
   * @param maxEntries live-record bound; non-positive means {@link #MAX_LOGOUT_JTI_REPLAY_ENTRIES}
   */
  LogoutJtiInsertOutcome insertLogoutJtiIfAbsent(
      String providerId, String jti, long expiryEpochMs, long nowMs, int maxEntries);

  /**
   * Releases the replay record for a verified {@code logout_token} whose downstream session
   * invalidation failed (or was incomplete), so a retried delivery is accepted again (#9658). The
   * retry still has to pass every signature and claim validation. No-op when no record exists.
   */
  void releaseLogoutJti(String providerId, String jti);

  /**
   * Stored OIDC logout-token replay record count.
   */
  int logoutJtiReplayCount();

  /**
   * Stores one SP-initiated SAML pending logout correlation (#9658) keyed by the SHA-256 of the
   * {@code LogoutRequest} id (the raw id is never persisted as a key). Expired records are pruned
   * first and the oldest record is evicted at {@link #MAX_PENDING_LOGOUTS} so growth stays bounded.
   *
   * @param providerId SAML provider that issued the {@code LogoutRequest} (trimmed)
   * @param requestId {@code LogoutRequest} {@code ID} minted by this SP
   * @param createdAtEpochMs when the request was sent
   * @param expiryEpochMs correlation deadline in epoch milliseconds
   */
  void storePendingLogout(
      String providerId, String requestId, long createdAtEpochMs, long expiryEpochMs)
      throws IllegalArgumentException;

  /**
   * Single-use consume of one pending SAML logout correlation (#9658): the record is removed
   * whether or not it validates, so consumption is strictly once-only across nodes.
   *
   * @return {@code true} only when the record existed, is unexpired, and belongs to {@code
   *     providerId}
   */
  boolean consumePendingLogout(String providerId, String requestId, long nowMs);

  /** Stored pending SAML logout correlation count. */
  int pendingLogoutCount();

  /** Stored session registration count. */
  int sessionRegistrationCount();

  /** Stored session revocation tombstone count. */
  int sessionRevocationCount();

  /**
   * Deletes every expired replay (assertion and logout-token), pending (login and logout),
   * registration, and revocation record as of {@code nowMs}.
   */
  void pruneExpired(long nowMs);

  /** Live (unexpired records may linger until pruned) assertion replay record count. */
  int assertionReplayCount();

  /** Stored pending SAML login count. */
  int pendingSamlCount();

  /** Stored pending OIDC login count. */
  int pendingOidcCount();

  /** SHA-256 hex digest used to key assertion IDs and compare correlation tokens at rest. */
  static String sha256Hex(String value) {
    try {
      byte[] hash =
          MessageDigest.getInstance("SHA-256")
              .digest(value.getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(hash);
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("SHA-256 is not available", e);
    }
  }

  /**
   * Revocation tombstone provider key for an account-scoped (all subjects, one CMS user)
   * tombstone (#9657). Derived from the trimmed, lower-cased account name and a domain prefix —
   * the CMS user name never appears in the tombstone row, and the 64-hex result fits the {@code
   * PROVIDER_ID} column. The key is not a configured provider id, so a wildcard tombstone under
   * it can never match a real logout tombstone predicate for another user.
   */
  static String accountRevocationProviderKey(String userName) {
    if (userName == null) {
      return null;
    }
    String trimmed = userName.trim();
    if (trimmed.isEmpty()) {
      return null;
    }
    return sha256Hex(
        "percussion.sso.account-revocation.v1:" + trimmed.toLowerCase(Locale.ROOT));
  }

  /**
   * Opaque prefix of a registration-id hash for admin inspection (#9657): the first {@link
   * #REGISTRATION_ID_HASH_PREFIX_LENGTH} hex characters, or {@code null} for a {@code null} hash.
   * Enough to correlate support evidence; never enough to reconstruct the registration id.
   */
  static String registrationIdHashPrefix(String hash) {
    if (hash == null) {
      return null;
    }
    return hash.substring(0, Math.min(REGISTRATION_ID_HASH_PREFIX_LENGTH, hash.length()));
  }

  /**
   * Normalizes one opaque registration-id handle for prefix matching (#9951): the trimmed,
   * lower-cased hex prefix, or {@code null} when the handle is not a syntactically valid hex
   * string of 1–64 characters. Rejecting non-hex input keeps user-supplied handles from ever
   * reaching a SQL {@code LIKE} pattern as wildcards.
   */
  static String normalizeRegistrationHandle(String handle) {
    if (handle == null) {
      return null;
    }
    String trimmed = handle.trim().toLowerCase(Locale.ROOT);
    if (trimmed.isEmpty() || trimmed.length() > 64) {
      return null;
    }
    for (int i = 0; i < trimmed.length(); i++) {
      char c = trimmed.charAt(i);
      boolean hex = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f');
      if (!hex) {
        return null;
      }
    }
    return trimmed;
  }

  /** Constant-time equality for digests/tokens; {@code null} never matches. */
  static boolean constantTimeEquals(String left, String right) {
    if (left == null || right == null) {
      return false;
    }
    return MessageDigest.isEqual(
        left.getBytes(StandardCharsets.UTF_8), right.getBytes(StandardCharsets.UTF_8));
  }
}
