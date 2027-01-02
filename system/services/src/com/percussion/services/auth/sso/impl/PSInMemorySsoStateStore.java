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

package com.percussion.services.auth.sso.impl;

import com.percussion.services.auth.sso.IPSSsoOidcLoginService;
import com.percussion.services.auth.sso.IPSSsoSamlLoginService;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.PSSsoLoginState;
import com.percussion.services.auth.sso.PSSsoSamlLoginState;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Set;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.apache.commons.lang3.StringUtils;

/**
 * In-memory {@link IPSSsoStateStore} (#9533): unit-test and single-node fallback implementation.
 *
 * <p>Preserves the exact semantics of the legacy JVM-local stores it replaces: the SAML replay
 * cache (bounded {@link IPSSsoStateStore#MAX_ASSERTION_REPLAY_ENTRIES}, fail-closed at capacity,
 * expired records pruned on access) and the SAML servlet pending-login map (bounded
 * {@link IPSSsoStateStore#MAX_PENDING_LOGINS}, oldest evicted, single-use consume that burns the
 * RelayState on correlation mismatch or expiry). Session registrations and revocation tombstones
 * (#9534) keep the legacy per-registry bounds with oldest-first eviction per protocol and the
 * legacy matching predicates (every supplied criterion must match; a tombstone's {@code null}
 * criterion is a wildcard). Single-logout records (#9658) keep the legacy {@code
 * SsoSingleLogoutService} JVM-local semantics: logout-token {@code jti} records fail closed at the
 * caller-supplied bound without evicting unexpired records, and pending SAML logouts are
 * single-use, provider-bound, and evict oldest first. State is per-instance and lost on restart —
 * two instances sharing one store instance model two cluster nodes over the database-backed
 * store.
 */
public class PSInMemorySsoStateStore implements IPSSsoStateStore {

  /** Assertion ID hash -> retention expiry (epoch ms). Insertion-ordered for oldest eviction. */
  private final Map<String, Long> assertionReplays = new LinkedHashMap<>();

  /** RelayState -> (state, correlation token hash). */
  private final Map<String, PendingSaml> pendingSaml = new LinkedHashMap<>();

  /** OIDC state value -> pending transaction. */
  private final Map<String, PSSsoLoginState> pendingOidc = new LinkedHashMap<>();

  /** Registration id hash -> shared session registration (#9534). Insertion-ordered. */
  private final Map<String, SessionRegistration> sessionRegistrations = new LinkedHashMap<>();

  /** Revocation id hash -> cross-node revocation tombstone (#9534). Insertion-ordered. */
  private final Map<String, SessionRevocation> sessionRevocations = new LinkedHashMap<>();

  /** Logout-token jti composite hash -> retention expiry (epoch ms) (#9658). Insertion-ordered. */
  private final Map<String, Long> logoutJtis = new LinkedHashMap<>();

  /** LogoutRequest id hash -> pending SAML logout correlation (#9658). Insertion-ordered. */
  private final Map<String, PendingLogout> pendingLogouts = new LinkedHashMap<>();

  private record PendingSaml(PSSsoSamlLoginState state, String correlationHash) {}

  private record PendingLogout(String providerId, long expiresAtEpochMs) {}

  private record SessionRegistration(
      SessionProtocol protocol,
      String providerId,
      String subjectHash,
      String sessionKeyHash,
      String userName,
      long createdAtEpochMs,
      long expiresAtEpochMs) {}

  private record SessionRevocation(
      SessionProtocol protocol,
      String providerId,
      String subjectHash,
      String sessionKeyHash,
      long recordedAtEpochMs,
      long expiresAtEpochMs) {}

  @Override
  public synchronized boolean insertAssertionIfAbsent(
      String assertionId, long expiryEpochMs, long nowMs) {
    if (StringUtils.isBlank(assertionId)) {
      return false;
    }
    pruneAssertionReplays(nowMs);
    String key = IPSSsoStateStore.sha256Hex(assertionId);
    Long previous = assertionReplays.get(key);
    if (previous != null && previous > nowMs) {
      return false;
    }
    if (assertionReplays.size() >= MAX_ASSERTION_REPLAY_ENTRIES) {
      // Fail closed: never evict an unexpired ID to make room (legacy #9363 semantics).
      return false;
    }
    assertionReplays.put(key, expiryEpochMs);
    return true;
  }

  @Override
  public synchronized void storePendingSaml(PSSsoSamlLoginState state, String correlationToken) {
    Objects.requireNonNull(state, "state");
    if (StringUtils.isBlank(state.relayState())) {
      throw new IllegalArgumentException("SAML pending login relayState is required");
    }
    prunePendingSaml(state.createdAtEpochMs());
    evictOldestPendingSaml();
    pendingSaml.put(
        state.relayState(),
        new PendingSaml(state, correlationToken == null ? null : sha256HexOf(correlationToken)));
  }

  @Override
  public synchronized SamlConsumeResult consumePendingSaml(
      String relayState, String correlationToken, long nowMs) {
    if (StringUtils.isBlank(relayState)) {
      return new SamlConsumeResult(SamlConsumeOutcome.NOT_FOUND, null);
    }
    // Single-use: remove first so mismatch/expiry also burns the RelayState (legacy behavior).
    PendingSaml stored = pendingSaml.remove(relayState);
    if (stored == null) {
      return new SamlConsumeResult(SamlConsumeOutcome.NOT_FOUND, null);
    }
    if (stored.state() == null
        || !IPSSsoStateStore.constantTimeEquals(relayState, stored.state().relayState())
        || nowMs - stored.state().createdAtEpochMs() > IPSSsoSamlLoginService.LOGIN_STATE_TTL_MILLIS) {
      return new SamlConsumeResult(SamlConsumeOutcome.REJECTED, null);
    }
    String presentedHash = correlationToken == null ? null : sha256HexOf(correlationToken);
    if (!IPSSsoStateStore.constantTimeEquals(presentedHash, stored.correlationHash())) {
      return new SamlConsumeResult(SamlConsumeOutcome.REJECTED, null);
    }
    return new SamlConsumeResult(SamlConsumeOutcome.FOUND, stored.state());
  }

  @Override
  public synchronized void storePendingOidc(PSSsoLoginState state) {
    Objects.requireNonNull(state, "state");
    if (StringUtils.isBlank(state.state())) {
      throw new IllegalArgumentException("OIDC pending login state is required");
    }
    prunePendingOidc(state.createdAtEpochMs());
    evictOldestPendingOidc(state.state());
    pendingOidc.put(state.state(), state);
  }

  @Override
  public synchronized Optional<PSSsoLoginState> consumePendingOidc(
      String stateValue, long nowMs) {
    if (StringUtils.isBlank(stateValue)) {
      return Optional.empty();
    }
    PSSsoLoginState stored = pendingOidc.remove(stateValue);
    if (stored == null || !IPSSsoStateStore.constantTimeEquals(stateValue, stored.state())) {
      return Optional.empty();
    }
    if (nowMs - stored.createdAtEpochMs() > IPSSsoOidcLoginService.STATE_TTL_MILLIS) {
      return Optional.empty();
    }
    return Optional.of(stored);
  }

  @Override
  public synchronized void recordSessionRegistration(
      String registrationId,
      SessionProtocol protocol,
      String providerId,
      String subject,
      String sessionKey,
      String userName,
      long createdAtEpochMs,
      long expiryEpochMs) {
    Objects.requireNonNull(protocol, "protocol");
    if (StringUtils.isBlank(registrationId)) {
      throw new IllegalArgumentException("session registration id is required");
    }
    if (StringUtils.isBlank(providerId)) {
      throw new IllegalArgumentException("session registration providerId is required");
    }
    pruneSessionRegistrations(createdAtEpochMs);
    String key = sha256HexOf(registrationId);
    if (!sessionRegistrations.containsKey(key)) {
      evictOldestSessionRegistration(protocol);
    }
    sessionRegistrations.put(
        key,
        new SessionRegistration(
            protocol,
            providerId.trim(),
            hashOrNull(subject),
            hashOrNull(sessionKey),
            StringUtils.trimToNull(userName),
            createdAtEpochMs,
            expiryEpochMs));
  }

  @Override
  public synchronized void removeSessionRegistration(String registrationId) {
    if (StringUtils.isBlank(registrationId)) {
      return;
    }
    sessionRegistrations.remove(sha256HexOf(registrationId));
  }

  @Override
  public synchronized SessionRegistrationRemovalOutcome removeSessionRegistrationByHandle(
      String userName, String registrationIdHashPrefix, long nowMs) {
    String user = StringUtils.trimToNull(userName);
    String handle = IPSSsoStateStore.normalizeRegistrationHandle(registrationIdHashPrefix);
    if (user == null || handle == null) {
      return SessionRegistrationRemovalOutcome.NOT_FOUND;
    }
    pruneSessionRegistrations(nowMs);
    List<String> matches = new ArrayList<>();
    for (Map.Entry<String, SessionRegistration> entry : sessionRegistrations.entrySet()) {
      SessionRegistration row = entry.getValue();
      if (row.userName() == null || !user.equalsIgnoreCase(row.userName())) {
        continue;
      }
      if (row.expiresAtEpochMs() <= nowMs) {
        continue;
      }
      if (entry.getKey().startsWith(handle)) {
        matches.add(entry.getKey());
      }
    }
    if (matches.isEmpty()) {
      return SessionRegistrationRemovalOutcome.NOT_FOUND;
    }
    if (matches.size() > 1) {
      return SessionRegistrationRemovalOutcome.AMBIGUOUS;
    }
    sessionRegistrations.remove(matches.get(0));
    return SessionRegistrationRemovalOutcome.REMOVED;
  }

  @Override
  public synchronized List<RegisteredSessionUser> findSessionRegistrations(
      SessionProtocol protocol, String providerId, String subject, String sessionKey) {
    List<RegisteredSessionUser> matches = new ArrayList<>();
    String provider = StringUtils.trimToNull(providerId);
    String subjectCriterion = StringUtils.trimToNull(subject);
    String sessionCriterion = StringUtils.trimToNull(sessionKey);
    if (protocol == null || provider == null || (subjectCriterion == null && sessionCriterion == null)) {
      return matches;
    }
    String subjectHash = subjectCriterion == null ? null : sha256HexOf(subjectCriterion);
    String sessionHash = sessionCriterion == null ? null : sha256HexOf(sessionCriterion);
    for (SessionRegistration row : sessionRegistrations.values()) {
      if (row.protocol() != protocol || !provider.equals(row.providerId())) {
        continue;
      }
      if (subjectHash != null && !subjectHash.equals(row.subjectHash())) {
        continue;
      }
      if (sessionHash != null && !sessionHash.equals(row.sessionKeyHash())) {
        continue;
      }
      matches.add(new RegisteredSessionUser(row.userName(), row.createdAtEpochMs()));
    }
    return matches;
  }

  @Override
  public synchronized List<SessionRegistrationSummary> findSessionRegistrationsByUser(
      String userName, long nowMs) {
    List<SessionRegistrationSummary> matches = new ArrayList<>();
    String user = StringUtils.trimToNull(userName);
    if (user == null) {
      return matches;
    }
    for (Map.Entry<String, SessionRegistration> entry : sessionRegistrations.entrySet()) {
      SessionRegistration row = entry.getValue();
      if (!user.equalsIgnoreCase(row.userName()) || row.expiresAtEpochMs() <= nowMs) {
        continue;
      }
      matches.add(
          new SessionRegistrationSummary(
              row.protocol(),
              row.providerId(),
              IPSSsoStateStore.registrationIdHashPrefix(entry.getKey()),
              row.createdAtEpochMs(),
              row.expiresAtEpochMs()));
    }
    matches.sort(java.util.Comparator.comparingLong(SessionRegistrationSummary::createdAtEpochMs));
    return matches;
  }

  @Override
  public synchronized int removeSessionRegistrationsByUser(String userName, long nowMs) {
    String user = StringUtils.trimToNull(userName);
    if (user == null) {
      return 0;
    }
    pruneSessionRegistrations(nowMs);
    List<SessionRegistration> removed = new ArrayList<>();
    Iterator<Map.Entry<String, SessionRegistration>> it = sessionRegistrations.entrySet().iterator();
    while (it.hasNext()) {
      SessionRegistration row = it.next().getValue();
      if (user.equalsIgnoreCase(row.userName())) {
        removed.add(row);
        it.remove();
      }
    }
    // Subject-only tombstone per removed row (#9657): blocks in-flight sign-ins for the same
    // subject that started before now on every node sharing this store, without touching
    // sign-ins for other subjects or sessions. The stored subject hash is reused directly —
    // the raw subject never leaves the registration row.
    for (SessionRegistration row : removed) {
      if (row.subjectHash() == null) {
        continue;
      }
      evictOldestSessionRevocation(row.protocol());
      sessionRevocations.put(
          sha256HexOf(UUID.randomUUID().toString()),
          new SessionRevocation(
              row.protocol(),
              row.providerId(),
              row.subjectHash(),
              null,
              nowMs,
              nowMs + SESSION_REVOCATION_TTL_MILLIS));
    }
    // Account-scoped tombstones (#9657): recorded independently of existing rows so an in-flight
    // handshake with no registration yet (first sign-in, linked identity not yet registered) is
    // revoked at callback completion.
    putAccountRevocations(user, nowMs, nowMs + SESSION_REVOCATION_TTL_MILLIS);
    return removed.size();
  }

  @Override
  public synchronized List<ProviderSessionSummary> findSessionRegistrationsByProvider(
      String providerId, long nowMs) {
    List<ProviderSessionSummary> matches = new ArrayList<>();
    String provider = StringUtils.trimToNull(providerId);
    if (provider == null) {
      return matches;
    }
    for (Map.Entry<String, SessionRegistration> entry : sessionRegistrations.entrySet()) {
      SessionRegistration row = entry.getValue();
      if (!provider.equals(row.providerId()) || row.expiresAtEpochMs() <= nowMs) {
        continue;
      }
      matches.add(
          new ProviderSessionSummary(
              row.protocol(),
              row.providerId(),
              row.userName(),
              IPSSsoStateStore.registrationIdHashPrefix(entry.getKey()),
              row.createdAtEpochMs(),
              row.expiresAtEpochMs()));
    }
    matches.sort(java.util.Comparator.comparingLong(ProviderSessionSummary::createdAtEpochMs));
    return matches;
  }

  @Override
  public synchronized int removeSessionRegistrationsByProvider(String providerId, long nowMs) {
    String provider = StringUtils.trimToNull(providerId);
    if (provider == null) {
      return 0;
    }
    pruneSessionRegistrations(nowMs);
    List<SessionRegistration> removed = new ArrayList<>();
    Iterator<Map.Entry<String, SessionRegistration>> it = sessionRegistrations.entrySet().iterator();
    while (it.hasNext()) {
      SessionRegistration row = it.next().getValue();
      if (provider.equals(row.providerId())) {
        removed.add(row);
        it.remove();
      }
    }
    // Subject-only tombstone per removed row (#9911, mirroring #9657): blocks in-flight
    // sign-ins for the same subject that started before now on every node sharing this store,
    // without touching other providers or other subjects. The stored subject hash is reused
    // directly — the raw subject never leaves the registration row.
    for (SessionRegistration row : removed) {
      if (row.subjectHash() == null) {
        continue;
      }
      evictOldestSessionRevocation(row.protocol());
      sessionRevocations.put(
          sha256HexOf(UUID.randomUUID().toString()),
          new SessionRevocation(
              row.protocol(),
              row.providerId(),
              row.subjectHash(),
              null,
              nowMs,
              nowMs + SESSION_REVOCATION_TTL_MILLIS));
    }
    return removed.size();
  }

  @Override
  public synchronized List<ProviderSessionRegistrationClaim> findSessionRegistrationClaimsByProvider(
      String providerId, long nowMs) {
    List<ProviderSessionRegistrationClaim> matches = new ArrayList<>();
    String provider = StringUtils.trimToNull(providerId);
    if (provider == null) {
      return matches;
    }
    for (Map.Entry<String, SessionRegistration> entry : sessionRegistrations.entrySet()) {
      SessionRegistration row = entry.getValue();
      if (!provider.equals(row.providerId()) || row.expiresAtEpochMs() <= nowMs) {
        continue;
      }
      // Full hash is the internal exact-claim key (#9944); admin inspection uses the
      // prefix-only summary and the full hash is never logged.
      matches.add(
          new ProviderSessionRegistrationClaim(
              row.protocol(),
              row.providerId(),
              row.userName(),
              entry.getKey(),
              row.createdAtEpochMs(),
              row.expiresAtEpochMs()));
    }
    matches.sort(java.util.Comparator.comparingLong(ProviderSessionRegistrationClaim::createdAtEpochMs));
    return matches;
  }

  @Override
  public synchronized int removeClaimedSessionRegistrationsByProvider(
      String providerId, long nowMs, Collection<String> registrationIdHashes) {
    String provider = StringUtils.trimToNull(providerId);
    if (provider == null || registrationIdHashes == null || registrationIdHashes.isEmpty()) {
      return 0;
    }
    Set<String> claimed = new HashSet<>();
    for (String hash : registrationIdHashes) {
      String trimmed = StringUtils.trimToNull(hash);
      if (trimmed != null) {
        claimed.add(trimmed);
      }
    }
    if (claimed.isEmpty()) {
      return 0;
    }
    pruneSessionRegistrations(nowMs);
    // Synchronized + exact-hash claim: only the snapshot rows named here are removed, so a
    // registration created concurrently after the snapshot survives detectably (#9944).
    List<SessionRegistration> removed = new ArrayList<>();
    Iterator<Map.Entry<String, SessionRegistration>> it = sessionRegistrations.entrySet().iterator();
    while (it.hasNext()) {
      Map.Entry<String, SessionRegistration> entry = it.next();
      SessionRegistration row = entry.getValue();
      if (provider.equals(row.providerId()) && claimed.contains(entry.getKey())) {
        removed.add(row);
        it.remove();
      }
    }
    for (SessionRegistration row : removed) {
      if (row.subjectHash() == null) {
        continue;
      }
      evictOldestSessionRevocation(row.protocol());
      sessionRevocations.put(
          sha256HexOf(UUID.randomUUID().toString()),
          new SessionRevocation(
              row.protocol(),
              row.providerId(),
              row.subjectHash(),
              null,
              nowMs,
              nowMs + SESSION_REVOCATION_TTL_MILLIS));
    }
    return removed.size();
  }

  @Override
  public synchronized int recordAccountSessionRevocation(
      String userName, long recordedAtEpochMs, long expiryEpochMs) {
    String user = StringUtils.trimToNull(userName);
    if (user == null) {
      return 0;
    }
    pruneSessionRevocations(recordedAtEpochMs);
    putAccountRevocations(user, recordedAtEpochMs, expiryEpochMs);
    return SessionProtocol.values().length;
  }

  @Override
  public synchronized boolean isAccountSessionRevoked(
      SessionProtocol protocol, String userName, long signInStartedAtEpochMs, long nowMs) {
    if (protocol == null) {
      return false;
    }
    String key = IPSSsoStateStore.accountRevocationProviderKey(userName);
    if (key == null) {
      return false;
    }
    pruneSessionRevocations(nowMs);
    for (SessionRevocation tombstone : sessionRevocations.values()) {
      if (tombstone.protocol() == protocol
          && key.equals(tombstone.providerId())
          && tombstone.recordedAtEpochMs() >= signInStartedAtEpochMs) {
        return true;
      }
    }
    return false;
  }

  /** Puts one wildcard account-scoped tombstone per protocol for {@code userName} (#9657). */
  private void putAccountRevocations(
      String userName, long recordedAtEpochMs, long expiryEpochMs) {
    String key = IPSSsoStateStore.accountRevocationProviderKey(userName);
    if (key == null) {
      return;
    }
    for (SessionProtocol protocol : SessionProtocol.values()) {
      evictOldestSessionRevocation(protocol);
      sessionRevocations.put(
          sha256HexOf(UUID.randomUUID().toString()),
          new SessionRevocation(
              protocol, key, null, null, recordedAtEpochMs, expiryEpochMs));
    }
  }

  @Override
  public synchronized void recordSessionRevocation(
      SessionProtocol protocol,
      String providerId,
      String subject,
      String sessionKey,
      long recordedAtEpochMs,
      long expiryEpochMs) {
    Objects.requireNonNull(protocol, "protocol");
    if (StringUtils.isBlank(providerId)) {
      throw new IllegalArgumentException("session revocation providerId is required");
    }
    pruneSessionRevocations(recordedAtEpochMs);
    evictOldestSessionRevocation(protocol);
    sessionRevocations.put(
        sha256HexOf(UUID.randomUUID().toString()),
        new SessionRevocation(
            protocol,
            providerId.trim(),
            hashOrNull(subject),
            hashOrNull(sessionKey),
            recordedAtEpochMs,
            expiryEpochMs));
  }

  @Override
  public synchronized boolean isSessionRevoked(
      SessionProtocol protocol,
      String providerId,
      String subject,
      String sessionKey,
      long signInStartedAtEpochMs,
      long nowMs) {
    if (protocol == null || StringUtils.isBlank(providerId)) {
      return false;
    }
    pruneSessionRevocations(nowMs);
    String provider = providerId.trim();
    String subjectHash = hashOrNull(subject);
    String sessionHash = hashOrNull(sessionKey);
    for (SessionRevocation tombstone : sessionRevocations.values()) {
      if (tombstone.protocol() != protocol
          || tombstone.recordedAtEpochMs() < signInStartedAtEpochMs
          || !provider.equals(tombstone.providerId())) {
        continue;
      }
      // Same predicate as the legacy list: every criterion the tombstone supplied must match.
      if (tombstone.subjectHash() != null && !tombstone.subjectHash().equals(subjectHash)) {
        continue;
      }
      if (tombstone.sessionKeyHash() != null
          && !tombstone.sessionKeyHash().equals(sessionHash)) {
        continue;
      }
      return true;
    }
    return false;
  }

  @Override
  public synchronized LogoutJtiInsertOutcome insertLogoutJtiIfAbsent(
      String providerId, String jti, long expiryEpochMs, long nowMs, int maxEntries) {
    String provider = StringUtils.trimToNull(providerId);
    String tokenId = StringUtils.trimToNull(jti);
    if (provider == null || tokenId == null) {
      return LogoutJtiInsertOutcome.REPLAY;
    }
    pruneLogoutJtis(nowMs);
    String key = logoutJtiHash(provider, tokenId);
    if (logoutJtis.containsKey(key)) {
      return LogoutJtiInsertOutcome.REPLAY;
    }
    int bound = maxEntries > 0 ? maxEntries : MAX_LOGOUT_JTI_REPLAY_ENTRIES;
    if (logoutJtis.size() >= bound) {
      // Fail closed: never evict an unexpired jti to make room (legacy #9192 semantics).
      return LogoutJtiInsertOutcome.AT_CAPACITY;
    }
    logoutJtis.put(key, expiryEpochMs);
    return LogoutJtiInsertOutcome.INSERTED;
  }

  @Override
  public synchronized void releaseLogoutJti(String providerId, String jti) {
    String provider = StringUtils.trimToNull(providerId);
    String tokenId = StringUtils.trimToNull(jti);
    if (provider == null || tokenId == null) {
      return;
    }
    logoutJtis.remove(logoutJtiHash(provider, tokenId));
  }

  @Override
  public synchronized int logoutJtiReplayCount() {
    return logoutJtis.size();
  }

  @Override
  public synchronized void storePendingLogout(
      String providerId, String requestId, long createdAtEpochMs, long expiryEpochMs) {
    String provider = StringUtils.trimToNull(providerId);
    if (provider == null) {
      throw new IllegalArgumentException("pending logout providerId is required");
    }
    String trimmedRequestId = StringUtils.trimToNull(requestId);
    if (trimmedRequestId == null) {
      throw new IllegalArgumentException("pending logout requestId is required");
    }
    prunePendingLogouts(createdAtEpochMs);
    while (pendingLogouts.size() >= MAX_PENDING_LOGOUTS) {
      Iterator<String> it = pendingLogouts.keySet().iterator();
      if (!it.hasNext()) {
        break;
      }
      pendingLogouts.remove(it.next());
    }
    pendingLogouts.put(
        sha256HexOf(trimmedRequestId), new PendingLogout(provider, expiryEpochMs));
  }

  @Override
  public synchronized boolean consumePendingLogout(
      String providerId, String requestId, long nowMs) {
    String trimmedRequestId = StringUtils.trimToNull(requestId);
    if (trimmedRequestId == null) {
      return false;
    }
    // Single-use: remove first so an expired or provider-mismatched attempt also burns the record.
    PendingLogout stored = pendingLogouts.remove(sha256HexOf(trimmedRequestId));
    if (stored == null || stored.expiresAtEpochMs() <= nowMs) {
      return false;
    }
    return stored.providerId().equals(StringUtils.trimToNull(providerId));
  }

  @Override
  public synchronized int pendingLogoutCount() {
    return pendingLogouts.size();
  }

  @Override
  public synchronized int sessionRegistrationCount() {
    return sessionRegistrations.size();
  }

  @Override
  public synchronized int sessionRevocationCount() {
    return sessionRevocations.size();
  }

  @Override
  public synchronized void pruneExpired(long nowMs) {
    pruneAssertionReplays(nowMs);
    prunePendingSaml(nowMs);
    prunePendingOidc(nowMs);
    pruneSessionRegistrations(nowMs);
    pruneSessionRevocations(nowMs);
    pruneLogoutJtis(nowMs);
    prunePendingLogouts(nowMs);
  }

  @Override
  public synchronized int assertionReplayCount() {
    return assertionReplays.size();
  }

  @Override
  public synchronized int pendingSamlCount() {
    return pendingSaml.size();
  }

  @Override
  public synchronized int pendingOidcCount() {
    return pendingOidc.size();
  }

  /** Test/support hook mirroring the legacy cache {@code clear()}. */
  public synchronized void clear() {
    assertionReplays.clear();
    pendingSaml.clear();
    pendingOidc.clear();
    sessionRegistrations.clear();
    sessionRevocations.clear();
    logoutJtis.clear();
    pendingLogouts.clear();
  }

  private void pruneAssertionReplays(long nowMs) {
    assertionReplays.entrySet().removeIf(entry -> entry.getValue() <= nowMs);
  }

  private void prunePendingSaml(long nowMs) {
    pendingSaml
        .entrySet()
        .removeIf(
            entry ->
                entry.getValue() == null
                    || entry.getValue().state() == null
                    || nowMs - entry.getValue().state().createdAtEpochMs()
                        > IPSSsoSamlLoginService.LOGIN_STATE_TTL_MILLIS);
  }

  private void prunePendingOidc(long nowMs) {
    pendingOidc
        .entrySet()
        .removeIf(
            entry ->
                entry.getValue() == null
                    || nowMs - entry.getValue().createdAtEpochMs()
                        > IPSSsoOidcLoginService.STATE_TTL_MILLIS);
  }

  private void evictOldestPendingSaml() {
    Iterator<String> it = pendingSaml.keySet().iterator();
    if (pendingSaml.size() >= MAX_PENDING_LOGINS && it.hasNext()) {
      pendingSaml.remove(it.next());
    }
  }

  private void pruneSessionRegistrations(long nowMs) {
    sessionRegistrations.entrySet().removeIf(entry -> entry.getValue().expiresAtEpochMs() <= nowMs);
  }

  private void pruneSessionRevocations(long nowMs) {
    sessionRevocations.entrySet().removeIf(entry -> entry.getValue().expiresAtEpochMs() <= nowMs);
  }

  private void pruneLogoutJtis(long nowMs) {
    logoutJtis.entrySet().removeIf(entry -> entry.getValue() <= nowMs);
  }

  private void prunePendingLogouts(long nowMs) {
    pendingLogouts.entrySet().removeIf(entry -> entry.getValue().expiresAtEpochMs() <= nowMs);
  }

  /**
   * Composite replay key for one logout token: SHA-256 of provider and {@code jti} joined by NUL
   * (mirrors the legacy in-service map key, hashed so neither value is retained raw).
   */
  private static String logoutJtiHash(String providerId, String jti) {
    return sha256HexOf(providerId + "\u0000" + jti);
  }

  /** Evicts the oldest registration of {@code protocol} when that protocol is at its bound. */
  private void evictOldestSessionRegistration(SessionProtocol protocol) {
    long count =
        sessionRegistrations.values().stream().filter(row -> row.protocol() == protocol).count();
    if (count < MAX_SESSION_REGISTRATIONS) {
      return;
    }
    Iterator<Map.Entry<String, SessionRegistration>> it = sessionRegistrations.entrySet().iterator();
    while (it.hasNext()) {
      if (it.next().getValue().protocol() == protocol) {
        it.remove();
        return;
      }
    }
  }

  /**
   * Evicts the oldest non-wildcard tombstone of {@code protocol} when that protocol is at its
   * bound. Full wildcards (both criteria absent) are exempt from cap eviction (#9944, mirroring
   * the DAO): they leave only by expiry, so per-row tombstones cannot evict a provider-wide
   * wildcard and resurrect its kill.
   */
  private void evictOldestSessionRevocation(SessionProtocol protocol) {
    long count =
        sessionRevocations.values().stream()
            .filter(row -> row.protocol() == protocol && !isWildcard(row))
            .count();
    while (count >= MAX_SESSION_REVOCATIONS) {
      Iterator<Map.Entry<String, SessionRevocation>> it = sessionRevocations.entrySet().iterator();
      boolean removed = false;
      while (it.hasNext()) {
        SessionRevocation row = it.next().getValue();
        if (row.protocol() == protocol && !isWildcard(row)) {
          it.remove();
          removed = true;
          break;
        }
      }
      if (!removed) {
        return;
      }
      count--;
    }
  }

  /** A full wildcard tombstone matches every subject/session for its provider key. */
  private static boolean isWildcard(SessionRevocation row) {
    return row.subjectHash() == null && row.sessionKeyHash() == null;
  }

  private void evictOldestPendingOidc(String incomingState) {
    Iterator<String> it = pendingOidc.keySet().iterator();
    while (pendingOidc.size() >= MAX_PENDING_LOGINS && it.hasNext()) {
      String oldest = it.next();
      if (!oldest.equals(incomingState)) {
        pendingOidc.remove(oldest);
        break;
      }
    }
  }

  private static String sha256HexOf(String token) {
    return IPSSsoStateStore.sha256Hex(token);
  }

  /**
   * Hashes a subject/session-key criterion exactly as lookups do: values are trimmed first and
   * blank is treated as absent ({@code null}), so record and query paths cannot drift apart on
   * whitespace.
   */
  private static String hashOrNull(String value) {
    String trimmed = StringUtils.trimToNull(value);
    return trimmed == null ? null : sha256HexOf(trimmed);
  }
}
