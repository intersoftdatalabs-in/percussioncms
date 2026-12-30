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
import java.util.HexFormat;
import java.util.Optional;

/**
 * Shared store for short-lived SSO handshake state (#9533, parent #8977; slice 1/2 of #9362).
 *
 * <p>Covers the two JVM-local stores that broke clustered SSO without sticky sessions:
 *
 * <ul>
 *   <li>SAML assertion replay IDs — atomic {@link #insertAssertionIfAbsent} uniqueness with TTL
 *       expiry cleanup. An assertion ID accepted on one node must be rejected on every other node
 *       and after a restart, so the production implementation is database-backed
 *       ({@code PSX_SSO_ASSERTION_REPLAY}, unique primary key on the SHA-256 of the assertion ID).
 *   <li>Pending login transactions — SAML ({@code requestId}/RelayState plus the browser
 *       correlation token) and OIDC ({@code state}/{@code nonce}/PKCE verifier) records with a
 *       fixed TTL and single-use consume semantics.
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

  /** Deletes every expired replay and pending record as of {@code nowMs}. */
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

  /** Constant-time equality for digests/tokens; {@code null} never matches. */
  static boolean constantTimeEquals(String left, String right) {
    if (left == null || right == null) {
      return false;
    }
    return MessageDigest.isEqual(
        left.getBytes(StandardCharsets.UTF_8), right.getBytes(StandardCharsets.UTF_8));
  }
}
