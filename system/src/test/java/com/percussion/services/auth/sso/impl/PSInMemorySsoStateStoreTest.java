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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.IPSSsoStateStore.SamlConsumeOutcome;
import com.percussion.services.auth.sso.PSSsoLoginState;
import com.percussion.services.auth.sso.PSSsoSamlLoginState;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * In-memory SSO state store semantics (#9533): atomic assertion replay records with TTL expiry,
 * pending SAML/OIDC single-use consume, and bounded eviction. Two references to one store model
 * two cluster nodes over the database-backed implementation.
 */
class PSInMemorySsoStateStoreTest {

  private static final long NOW = 1_700_000_000_000L;
  private static final String RELAY = "relayState0123456789abcdefghijklmno";
  private static final String TOKEN = "correlation-token-value-0123456789ab";

  private static PSSsoSamlLoginState samlState(String relayState, long createdAt) {
    return new PSSsoSamlLoginState(
        "corp", "_req1234567890abcdefghij", relayState, "/cm/app/", "en-us", createdAt);
  }

  private static PSSsoLoginState oidcState(String state, long createdAt) {
    return new PSSsoLoginState(
        "corp",
        state,
        "nonce-value",
        "pkce-verifier-value",
        "https://cms.example.com/Rhythmyx/auth/sso/corp/callback",
        "/cm/app/",
        "en-us",
        createdAt);
  }

  @Test
  void assertionIdIsAcceptedOnceThenRejectedAsReplayAcrossInstances() {
    IPSSsoStateStore nodeA = new PSInMemorySsoStateStore();
    IPSSsoStateStore nodeB = nodeA; // second node over the same shared backing store
    long expiry = NOW + 60_000L;

    assertTrue(nodeA.insertAssertionIfAbsent("_assert-1", expiry, NOW));
    assertFalse(nodeB.insertAssertionIfAbsent("_assert-1", expiry, NOW + 1));
    assertEquals(1, nodeA.assertionReplayCount());
  }

  @Test
  void expiredAssertionIdIsPrunedAndCanBeRecordedAgain() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    long expiry = NOW + 60_000L;

    assertTrue(store.insertAssertionIfAbsent("_assert-ttl", expiry, NOW));
    assertFalse(store.insertAssertionIfAbsent("_assert-ttl", expiry, expiry - 1));
    // At expiry the record is pruned (legacy <= now semantics) and the ID can be recorded again.
    assertTrue(store.insertAssertionIfAbsent("_assert-ttl", expiry + 60_000L, expiry));
    assertEquals(1, store.assertionReplayCount());
  }

  @Test
  void pruneExpiredRemovesOnlyExpiredReplayAndPendingRecords() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    assertTrue(store.insertAssertionIfAbsent("_assert-old", NOW + 1_000L, NOW));
    assertTrue(store.insertAssertionIfAbsent("_assert-live", NOW + 60_000L, NOW));
    store.storePendingSaml(samlState(RELAY, NOW), TOKEN);
    store.storePendingOidc(oidcState("oidc-state-live", NOW));

    store.pruneExpired(NOW + 2_000L);

    assertEquals(1, store.assertionReplayCount());
    assertEquals(1, store.pendingSamlCount());
    assertEquals(1, store.pendingOidcCount());
    // The live records survived pruning (replay still rejected, pending still consumable).
    assertFalse(store.insertAssertionIfAbsent("_assert-live", NOW + 60_000L, NOW + 2_000L));
    assertEquals(
        SamlConsumeOutcome.FOUND,
        store.consumePendingSaml(RELAY, TOKEN, NOW + 2_000L).outcome());
  }

  @Test
  void pendingSamlConsumeReturnsStateOnceAndBurnsOnMismatch() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    PSSsoSamlLoginState state = samlState(RELAY, NOW);
    store.storePendingSaml(state, TOKEN);

    IPSSsoStateStore.SamlConsumeResult wrong =
        store.consumePendingSaml(RELAY, "wrong-token", NOW + 1_000L);
    assertEquals(SamlConsumeOutcome.REJECTED, wrong.outcome());
    // Burned: a retry (even with the right token) finds nothing.
    assertEquals(
        SamlConsumeOutcome.NOT_FOUND, store.consumePendingSaml(RELAY, TOKEN, NOW + 1_000L).outcome());
    assertEquals(0, store.pendingSamlCount());

    store.storePendingSaml(state, TOKEN);
    IPSSsoStateStore.SamlConsumeResult found = store.consumePendingSaml(RELAY, TOKEN, NOW + 1_000L);
    assertEquals(SamlConsumeOutcome.FOUND, found.outcome());
    assertEquals(state, found.state());
  }

  @Test
  void pendingSamlConsumeRejectsExpiredAndReportsMissing() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    assertEquals(
        SamlConsumeOutcome.NOT_FOUND, store.consumePendingSaml(RELAY, TOKEN, NOW).outcome());

    store.storePendingSaml(samlState(RELAY, NOW), TOKEN);
    long afterTtl = NOW + 10L * 60L * 1000L + 1L;
    assertEquals(
        SamlConsumeOutcome.REJECTED, store.consumePendingSaml(RELAY, TOKEN, afterTtl).outcome());
  }

  @Test
  void pendingOidcRoundTripsNonceAndVerifierSingleUse() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    PSSsoLoginState state = oidcState("oidc-state-1", NOW);
    store.storePendingOidc(state);

    assertEquals(state, store.consumePendingOidc("oidc-state-1", NOW + 1_000L).orElseThrow());
    assertTrue(store.consumePendingOidc("oidc-state-1", NOW + 1_000L).isEmpty());
    assertTrue(store.consumePendingOidc("unknown-state", NOW).isEmpty());
  }

  @Test
  void pendingOidcConsumeRejectsExpiredTransaction() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    store.storePendingOidc(oidcState("oidc-state-old", NOW));
    long afterTtl = NOW + 10L * 60L * 1000L + 1L;
    assertTrue(store.consumePendingOidc("oidc-state-old", afterTtl).isEmpty());
    assertEquals(0, store.pendingOidcCount());
  }

  @Test
  void pendingSamlCapacityEvictsOldestOnly() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    for (int i = 0; i < IPSSsoStateStore.MAX_PENDING_LOGINS; i++) {
      store.storePendingSaml(samlState("relay-" + i, NOW), TOKEN);
    }
    assertEquals(IPSSsoStateStore.MAX_PENDING_LOGINS, store.pendingSamlCount());

    store.storePendingSaml(samlState("relay-overflow", NOW), TOKEN);

    assertEquals(IPSSsoStateStore.MAX_PENDING_LOGINS, store.pendingSamlCount());
    assertEquals(
        SamlConsumeOutcome.NOT_FOUND,
        store.consumePendingSaml("relay-0", TOKEN, NOW + 1).outcome());
    assertEquals(
        SamlConsumeOutcome.FOUND,
        store.consumePendingSaml("relay-overflow", TOKEN, NOW + 1).outcome());
  }

  // ---- Single-logout replay & pending logout records (#9658) ----

  private static final IPSSsoStateStore.LogoutJtiInsertOutcome INSERTED =
      IPSSsoStateStore.LogoutJtiInsertOutcome.INSERTED;
  private static final IPSSsoStateStore.LogoutJtiInsertOutcome REPLAY =
      IPSSsoStateStore.LogoutJtiInsertOutcome.REPLAY;
  private static final IPSSsoStateStore.LogoutJtiInsertOutcome AT_CAPACITY =
      IPSSsoStateStore.LogoutJtiInsertOutcome.AT_CAPACITY;

  @Test
  void logoutJtiIsAcceptedOnceAcrossInstancesScopedByProvider() {
    IPSSsoStateStore nodeA = new PSInMemorySsoStateStore();
    IPSSsoStateStore nodeB = nodeA; // second node over the same shared backing store
    long expiry = NOW + 60_000L;

    assertEquals(INSERTED, nodeA.insertLogoutJtiIfAbsent("corp", "jti-1", expiry, NOW, 0));
    assertEquals(REPLAY, nodeB.insertLogoutJtiIfAbsent("corp", "jti-1", expiry, NOW + 1, 0));
    // The guard is keyed by provider: the same jti from another provider is a first sighting.
    assertEquals(INSERTED, nodeB.insertLogoutJtiIfAbsent("other", "jti-1", expiry, NOW + 1, 0));
    assertEquals(2, nodeA.logoutJtiReplayCount());
    // Blank provider/jti rejects without recording.
    assertEquals(REPLAY, nodeA.insertLogoutJtiIfAbsent(" ", "jti-2", expiry, NOW, 0));
    assertEquals(REPLAY, nodeA.insertLogoutJtiIfAbsent("corp", " ", expiry, NOW, 0));
    assertEquals(2, nodeA.logoutJtiReplayCount());
  }

  @Test
  void logoutJtiExpiresReleasesAndFailsClosedAtCapacityWithoutEvicting() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    long expiry = NOW + 60_000L;

    assertEquals(INSERTED, store.insertLogoutJtiIfAbsent("corp", "jti-a", expiry, NOW, 2));
    assertEquals(INSERTED, store.insertLogoutJtiIfAbsent("corp", "jti-b", expiry, NOW, 2));
    assertEquals(AT_CAPACITY, store.insertLogoutJtiIfAbsent("corp", "jti-c", expiry, NOW, 2));
    // At capacity the live records are retained, never evicted to admit a new token.
    assertEquals(REPLAY, store.insertLogoutJtiIfAbsent("corp", "jti-a", expiry, NOW + 1, 2));

    // Release (failed downstream invalidation) lets the same token retry on any node.
    store.releaseLogoutJti("corp", "jti-a");
    assertEquals(INSERTED, store.insertLogoutJtiIfAbsent("corp", "jti-a", expiry, NOW + 2, 2));
    store.releaseLogoutJti("corp", "jti-unknown"); // no-op, must not throw

    // At expiry the records prune (<= now semantics; both shared the same expiry) and a jti can
    // be recorded again.
    assertEquals(
        INSERTED, store.insertLogoutJtiIfAbsent("corp", "jti-b", expiry + 60_000L, expiry, 2));
    assertEquals(1, store.logoutJtiReplayCount());
  }

  @Test
  void pendingLogoutConsumesOnceAcrossInstancesBoundToProvider() {
    IPSSsoStateStore nodeA = new PSInMemorySsoStateStore();
    IPSSsoStateStore nodeB = nodeA; // second node over the same shared backing store
    nodeA.storePendingLogout("corp", "_logoutReq1", NOW, NOW + 60_000L);

    // Recorded on A, consumed on B.
    assertTrue(nodeB.consumePendingLogout("corp", "_logoutReq1", NOW + 1_000L));
    // Strictly single-use: replaying the correlation finds nothing on either node.
    assertFalse(nodeA.consumePendingLogout("corp", "_logoutReq1", NOW + 1_000L));
    assertFalse(nodeB.consumePendingLogout("corp", "_logoutReq1", NOW + 1_000L));
    assertEquals(0, nodeA.pendingLogoutCount());
    assertFalse(nodeB.consumePendingLogout("corp", "_neverIssued", NOW + 1_000L));
  }

  @Test
  void pendingLogoutWrongProviderAndExpiryBurnTheRecord() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    store.storePendingLogout("corp", "_logoutReq2", NOW, NOW + 60_000L);
    // Provider mismatch still burns the single-use record (legacy semantics).
    assertFalse(store.consumePendingLogout("other", "_logoutReq2", NOW + 1_000L));
    assertFalse(store.consumePendingLogout("corp", "_logoutReq2", NOW + 1_000L));

    store.storePendingLogout("corp", "_logoutReq3", NOW, NOW + 1_000L);
    assertFalse(store.consumePendingLogout("corp", "_logoutReq3", NOW + 2_000L));
    assertEquals(0, store.pendingLogoutCount());

    // Blank values are rejected at store time.
    assertThrows(
        IllegalArgumentException.class, () -> store.storePendingLogout(" ", "_logoutReq4", NOW, NOW));
    assertThrows(
        IllegalArgumentException.class, () -> store.storePendingLogout("corp", " ", NOW, NOW));
  }

  @Test
  void pendingLogoutCapacityEvictsOldestOnly() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    for (int i = 0; i < IPSSsoStateStore.MAX_PENDING_LOGOUTS; i++) {
      store.storePendingLogout("corp", "_logoutReq-" + i, NOW, NOW + 60_000L);
    }
    assertEquals(IPSSsoStateStore.MAX_PENDING_LOGOUTS, store.pendingLogoutCount());

    store.storePendingLogout("corp", "_logoutReq-overflow", NOW, NOW + 60_000L);

    assertEquals(IPSSsoStateStore.MAX_PENDING_LOGOUTS, store.pendingLogoutCount());
    assertFalse(store.consumePendingLogout("corp", "_logoutReq-0", NOW + 1));
    assertTrue(store.consumePendingLogout("corp", "_logoutReq-overflow", NOW + 1));
  }

  // ---- Session registrations & revocation tombstones (#9534) ----

  private static final IPSSsoStateStore.SessionProtocol OIDC = IPSSsoStateStore.SessionProtocol.OIDC;
  private static final IPSSsoStateStore.SessionProtocol SAML = IPSSsoStateStore.SessionProtocol.SAML;

  @Test
  void sessionRegistrationOnNodeAResolvesUserOnNodeBAndRemovesById() {
    IPSSsoStateStore nodeA = new PSInMemorySsoStateStore();
    IPSSsoStateStore nodeB = nodeA; // second node over the same shared backing store
    long expiry = NOW + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;

    nodeA.recordSessionRegistration("reg-1", OIDC, "corp", "sub-1", "sid-1", "alice", NOW, expiry);
    nodeA.recordSessionRegistration("reg-2", OIDC, "corp", "sub-1", "sid-2", "alice", NOW, expiry);
    nodeA.recordSessionRegistration("reg-3", SAML, "corp", "alice@idp", "sess-9", "alice", NOW, expiry);

    // Sid-only lookup (account-link service cannot resolve a user from sid alone).
    var bySid = nodeB.findSessionRegistrations(OIDC, "corp", null, "sid-1");
    assertEquals(1, bySid.size());
    assertEquals("alice", bySid.get(0).userName());
    assertEquals(NOW, bySid.get(0).createdAtEpochMs());
    // Sub+sid must both match; protocol and provider are part of the predicate.
    assertEquals(2, nodeB.findSessionRegistrations(OIDC, "corp", "sub-1", null).size());
    assertTrue(nodeB.findSessionRegistrations(OIDC, "corp", "sub-1", "sid-unknown").isEmpty());
    assertTrue(nodeB.findSessionRegistrations(OIDC, "other", "sub-1", null).isEmpty());
    assertTrue(nodeB.findSessionRegistrations(SAML, "corp", null, "sid-1").isEmpty());
    assertEquals(1, nodeB.findSessionRegistrations(SAML, "corp", "alice@idp", "sess-9").size());
    assertTrue(nodeB.findSessionRegistrations(OIDC, "corp", null, null).isEmpty());

    nodeB.removeSessionRegistration("reg-1");
    assertTrue(nodeB.findSessionRegistrations(OIDC, "corp", null, "sid-1").isEmpty());
    assertEquals(1, nodeB.findSessionRegistrations(OIDC, "corp", "sub-1", null).size());

    // Expired rows prune; the tombstone table is untouched by registration pruning.
    nodeA.pruneExpired(expiry);
    assertEquals(0, nodeA.sessionRegistrationCount());
  }

  @Test
  void revocationTombstoneOnNodeBRevokesInFlightSignInOnNodeAOnly() {
    IPSSsoStateStore nodeA = new PSInMemorySsoStateStore();
    IPSSsoStateStore nodeB = nodeA;
    long started = NOW;
    long recorded = NOW + 60_000L;
    long expiry = recorded + IPSSsoStateStore.SESSION_REVOCATION_TTL_MILLIS;

    nodeB.recordSessionRevocation(OIDC, "corp", "sub-1", "sid-1", recorded, expiry);

    // Sign-in started before the logout: revoked on A for the exact identity.
    assertTrue(nodeA.isSessionRevoked(OIDC, "corp", "sub-1", "sid-1", started, recorded + 1));
    // Different sid is a different IdP session: not revoked by a sub+sid tombstone.
    assertFalse(nodeA.isSessionRevoked(OIDC, "corp", "sub-1", "sid-2", started, recorded + 1));
    // A sign-in started after the logout is a fresh login: not revoked.
    assertFalse(
        nodeA.isSessionRevoked(OIDC, "corp", "sub-1", "sid-1", recorded + 1, recorded + 2));
    // Other protocol/provider are outside the tombstone predicate.
    assertFalse(nodeA.isSessionRevoked(SAML, "corp", "sub-1", "sid-1", started, recorded + 1));
    assertFalse(nodeA.isSessionRevoked(OIDC, "other", "sub-1", "sid-1", started, recorded + 1));
  }

  @Test
  void sidOnlyTombstoneRevokesAnySubjectForThatSessionAndExpiresByTtl() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    long recorded = NOW + 1_000L;
    long expiry = recorded + IPSSsoStateStore.SESSION_REVOCATION_TTL_MILLIS;
    store.recordSessionRevocation(OIDC, "corp", null, "sid-9", recorded, expiry);

    // Tombstone wildcard: subject criterion on the tombstone is absent, sid matches.
    assertTrue(store.isSessionRevoked(OIDC, "corp", "any-sub", "sid-9", NOW, recorded + 1));
    assertFalse(store.isSessionRevoked(OIDC, "corp", "any-sub", "sid-8", NOW, recorded + 1));

    // After TTL expiry the tombstone prunes and no longer revokes.
    assertFalse(store.isSessionRevoked(OIDC, "corp", "any-sub", "sid-9", NOW, expiry));
    assertEquals(0, store.sessionRevocationCount());
  }

  @Test
  void sessionRegistrationsEvictOldestPerProtocolAtCapacity() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    long expiry = NOW + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    for (int i = 0; i < IPSSsoStateStore.MAX_SESSION_REGISTRATIONS; i++) {
      store.recordSessionRegistration(
          "reg-" + i, SAML, "corp", "alice@idp", "sess-" + i, "alice", NOW, expiry);
    }
    store.recordSessionRegistration(
        "reg-overflow", SAML, "corp", "alice@idp", "sess-overflow", "alice", NOW, expiry);

    assertEquals(IPSSsoStateStore.MAX_SESSION_REGISTRATIONS, store.sessionRegistrationCount());
    assertTrue(store.findSessionRegistrations(SAML, "corp", null, "sess-0").isEmpty());
    assertEquals(
        1, store.findSessionRegistrations(SAML, "corp", null, "sess-overflow").size());
    // Re-recording an existing id replaces instead of growing or evicting another row.
    store.recordSessionRegistration(
        "reg-overflow", SAML, "corp", "alice@idp", "sess-overflow", "alice2", NOW, expiry);
    assertEquals(IPSSsoStateStore.MAX_SESSION_REGISTRATIONS, store.sessionRegistrationCount());
    assertEquals(
        "alice2",
        store.findSessionRegistrations(SAML, "corp", null, "sess-overflow").get(0).userName());
  }

  // ---- Admin session inspection & force sign-out (#9657) ----

  @Test
  void findSessionRegistrationsByUserReturnsLiveMetadataSummariesOldestFirst() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    long expiry = NOW + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    store.recordSessionRegistration("reg-a", OIDC, "corp", "sub-1", "sid-1", "alice", NOW + 2_000L, expiry);
    store.recordSessionRegistration("reg-b", SAML, "corp", "alice@idp", "sess-9", "alice", NOW, expiry);
    store.recordSessionRegistration("reg-c", OIDC, "corp", "sub-bob", "sid-9", "bob", NOW, expiry);
    store.recordSessionRegistration(
        "reg-old", OIDC, "corp", "sub-1", "sid-old", "alice", NOW, NOW + 1_000L);

    var out = store.findSessionRegistrationsByUser("alice", NOW + 2_000L);

    assertEquals(2, out.size());
    // Oldest first (the expired alice row and bob's row are excluded).
    assertEquals(SAML, out.get(0).protocol());
    assertEquals("corp", out.get(0).providerId());
    assertEquals(NOW, out.get(0).createdAtEpochMs());
    assertEquals(expiry, out.get(0).expiresAtEpochMs());
    assertEquals(OIDC, out.get(1).protocol());
    assertEquals(NOW + 2_000L, out.get(1).createdAtEpochMs());
    // Only the opaque hash prefix crosses: 12 hex chars of sha256(reg id), never the full hash
    // and never a raw subject/session key (the summary type has no such field at all).
    assertEquals(
        IPSSsoStateStore.sha256Hex("reg-b").substring(0, 12), out.get(0).registrationIdHashPrefix());
    assertEquals(12, out.get(0).registrationIdHashPrefix().length());
    assertTrue(store.findSessionRegistrationsByUser("nobody", NOW).isEmpty());
    assertTrue(store.findSessionRegistrationsByUser("  ", NOW).isEmpty());
    assertTrue(store.findSessionRegistrationsByUser(null, NOW).isEmpty());
  }

  @Test
  void removeSessionRegistrationsByUserClearsOnlyTargetAndTombstonesInFlightSignIns() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    long expiry = NOW + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    long forcedAt = NOW + 60_000L;
    store.recordSessionRegistration("reg-a", OIDC, "corp", "sub-1", "sid-1", "alice", NOW, expiry);
    store.recordSessionRegistration("reg-b", OIDC, "corp", "sub-1", "sid-2", "alice", NOW, expiry);
    store.recordSessionRegistration("reg-c", SAML, "corp", null, "sess-9", "alice", NOW, expiry);
    store.recordSessionRegistration("reg-d", OIDC, "corp", "sub-bob", "sid-9", "bob", NOW, expiry);

    int removed = store.removeSessionRegistrationsByUser("alice", forcedAt);

    assertEquals(3, removed);
    assertTrue(store.findSessionRegistrationsByUser("alice", forcedAt).isEmpty());
    assertEquals(1, store.findSessionRegistrationsByUser("bob", forcedAt).size());
    // Subject-only tombstones: an in-flight sign-in for alice's subject started before the
    // forced sign-out is revoked (even with a new sid), a sign-in started after is a fresh
    // login, and bob's subject is untouched. The SAML row had no subject, so no tombstone
    // wildcarding other users of the provider was recorded for it.
    assertTrue(store.isSessionRevoked(OIDC, "corp", "sub-1", "sid-new", NOW, forcedAt + 1));
    assertFalse(store.isSessionRevoked(OIDC, "corp", "sub-1", "sid-new", forcedAt + 1, forcedAt + 2));
    assertFalse(store.isSessionRevoked(OIDC, "corp", "sub-bob", "sid-9", NOW, forcedAt + 1));
    assertEquals(4, store.sessionRevocationCount());
    assertEquals(0, store.removeSessionRegistrationsByUser("alice", forcedAt + 1));
    assertEquals(0, store.removeSessionRegistrationsByUser("  ", forcedAt));
  }

  @Test
  void removeSessionRegistrationsByUserRecordsAccountRevocationEvenWithNoRegistrations() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    long forcedAt = NOW + 60_000L;

    // No registration rows at all (first handshake in flight, or a linked identity that has not
    // registered yet): the account-scoped tombstones are still recorded and enforced at callback
    // completion for the target account only.
    assertEquals(0, store.removeSessionRegistrationsByUser("carol", forcedAt));
    assertEquals(2, store.sessionRevocationCount());
    assertTrue(store.isAccountSessionRevoked(OIDC, "carol", NOW, forcedAt + 1));
    assertTrue(store.isAccountSessionRevoked(SAML, "carol", NOW, forcedAt + 1));
    assertTrue(store.isAccountSessionRevoked(OIDC, " CAROL ", NOW, forcedAt + 1));
    // A sign-in started after the forced sign-out is fresh; other accounts are untouched.
    assertFalse(store.isAccountSessionRevoked(OIDC, "carol", forcedAt + 1, forcedAt + 2));
    assertFalse(store.isAccountSessionRevoked(OIDC, "dave", NOW, forcedAt + 1));
    assertFalse(store.isAccountSessionRevoked(null, "carol", NOW, forcedAt + 1));
    assertFalse(store.isAccountSessionRevoked(OIDC, "  ", NOW, forcedAt + 1));
    // Account tombstones expire with the handshake window.
    long afterTtl = forcedAt + IPSSsoStateStore.SESSION_REVOCATION_TTL_MILLIS + 1L;
    assertFalse(store.isAccountSessionRevoked(OIDC, "carol", NOW, afterTtl));

    // Explicit account-scoped record returns one tombstone per protocol.
    assertEquals(
        0,
        store.recordAccountSessionRevocation(
            "  ", NOW, NOW + IPSSsoStateStore.SESSION_REVOCATION_TTL_MILLIS));
    assertEquals(
        2,
        store.recordAccountSessionRevocation("erin", NOW + 1_000L, NOW + 61_000L));
    assertTrue(store.isAccountSessionRevoked(SAML, "erin", NOW, NOW + 2_000L));
  }

  @Test
  void sessionInspectionAndRemovalMatchUserNamesCaseInsensitively() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    long expiry = NOW + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    store.recordSessionRegistration(
        "reg-case", OIDC, "corp", "sub-case", "sid-case", "CaseUser", NOW, expiry);

    assertEquals(1, store.findSessionRegistrationsByUser("caseuser", NOW + 1_000L).size());
    assertEquals(1, store.findSessionRegistrationsByUser(" CASEUSER ", NOW + 1_000L).size());
    assertEquals(1, store.removeSessionRegistrationsByUser("CASEUSER", NOW + 2_000L));
    assertTrue(store.findSessionRegistrationsByUser("CaseUser", NOW + 3_000L).isEmpty());
    // #9751: the account-scoped tombstone recorded by that removal is likewise keyed
    // case-insensitively — an in-flight sign-in captured as "caseuser" (IdP casing) is revoked
    // by a tombstone recorded under "CASEUSER", for both protocols, and no other account.
    assertTrue(store.isAccountSessionRevoked(OIDC, "caseuser", NOW, NOW + 3_000L));
    assertTrue(store.isAccountSessionRevoked(SAML, "CaseUser", NOW, NOW + 3_000L));
    assertFalse(store.isAccountSessionRevoked(OIDC, "otheruser", NOW, NOW + 3_000L));
  }

  @Test
  void removeSessionRegistrationByHandleRemovesExactlyOneOwnedLiveRow() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    long expiry = NOW + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    store.recordSessionRegistration("reg-one", OIDC, "corp", "sub-1", "sid-1", "Alice", NOW, expiry);
    store.recordSessionRegistration(
        "reg-two", OIDC, "corp", "sub-1", "sid-2", "alice", NOW + 1L, expiry);
    store.recordSessionRegistration("reg-bob", OIDC, "corp", "sub-bob", "sid-9", "bob", NOW, expiry);

    String handle = IPSSsoStateStore.sha256Hex("reg-one").substring(0, 12);
    // Case-insensitive handle and owner match; only the selected row is removed.
    assertEquals(
        IPSSsoStateStore.SessionRegistrationRemovalOutcome.REMOVED,
        store.removeSessionRegistrationByHandle(" ALICE ", handle.toUpperCase(), NOW + 2_000L));
    var remaining = store.findSessionRegistrationsByUser("alice", NOW + 2_000L);
    assertEquals(1, remaining.size());
    assertEquals(
        IPSSsoStateStore.sha256Hex("reg-two").substring(0, 12),
        remaining.get(0).registrationIdHashPrefix());
    // Single-session revocation records no tombstone and no account-scoped revocation, so
    // sibling sessions and in-flight sign-ins are unaffected (unlike revoke-all).
    assertFalse(store.isAccountSessionRevoked(OIDC, "alice", NOW, NOW + 2_000L));
    assertFalse(store.isSessionRevoked(OIDC, "corp", "sub-1", "sid-1", NOW, NOW + 2_000L));

    // Already removed: NOT_FOUND.
    assertEquals(
        IPSSsoStateStore.SessionRegistrationRemovalOutcome.NOT_FOUND,
        store.removeSessionRegistrationByHandle("alice", handle, NOW + 2_000L));
    // Another user's handle: NOT_FOUND and bob's row is untouched.
    String bobHandle = IPSSsoStateStore.sha256Hex("reg-bob").substring(0, 12);
    assertEquals(
        IPSSsoStateStore.SessionRegistrationRemovalOutcome.NOT_FOUND,
        store.removeSessionRegistrationByHandle("alice", bobHandle, NOW + 2_000L));
    assertEquals(1, store.findSessionRegistrationsByUser("bob", NOW + 2_000L).size());
    // Invalid/blank handles and blank users never match.
    assertEquals(
        IPSSsoStateStore.SessionRegistrationRemovalOutcome.NOT_FOUND,
        store.removeSessionRegistrationByHandle("alice", "not-hex!", NOW + 2_000L));
    assertEquals(
        IPSSsoStateStore.SessionRegistrationRemovalOutcome.NOT_FOUND,
        store.removeSessionRegistrationByHandle("alice", "%", NOW + 2_000L));
    assertEquals(
        IPSSsoStateStore.SessionRegistrationRemovalOutcome.NOT_FOUND,
        store.removeSessionRegistrationByHandle("  ", handle, NOW + 2_000L));
    assertEquals(
        IPSSsoStateStore.SessionRegistrationRemovalOutcome.NOT_FOUND,
        store.removeSessionRegistrationByHandle("alice", null, NOW + 2_000L));

    // Expired rows are dead registrations and are never reported as removed.
    IPSSsoStateStore expiring = new PSInMemorySsoStateStore();
    expiring.recordSessionRegistration(
        "reg-expired", OIDC, "corp", "sub-e", "sid-e", "alice", NOW, NOW + 1_000L);
    String expiredHandle = IPSSsoStateStore.sha256Hex("reg-expired").substring(0, 12);
    assertEquals(
        IPSSsoStateStore.SessionRegistrationRemovalOutcome.NOT_FOUND,
        expiring.removeSessionRegistrationByHandle("alice", expiredHandle, NOW + 2_000L));
  }

  @Test
  void removeSessionRegistrationByHandleReportsAmbiguousPrefixWithoutRemovingAnything() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    long expiry = NOW + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    // Find two distinct registration ids whose SHA-256 shares a first hex character, so a
    // 1-character handle matches both rows (truncated-handle ambiguity).
    String firstId = "reg-amb-a";
    char shared = IPSSsoStateStore.sha256Hex(firstId).charAt(0);
    String secondId = null;
    for (int i = 0; i < 10_000 && secondId == null; i++) {
      String candidate = "reg-amb-b-" + i;
      if (IPSSsoStateStore.sha256Hex(candidate).charAt(0) == shared) {
        secondId = candidate;
      }
    }
    assertNotNull(secondId, "could not find a colliding first hex character");
    store.recordSessionRegistration(firstId, OIDC, "corp", "sub-1", "sid-1", "alice", NOW, expiry);
    store.recordSessionRegistration(
        secondId, OIDC, "corp", "sub-1", "sid-2", "alice", NOW + 1L, expiry);

    assertEquals(
        IPSSsoStateStore.SessionRegistrationRemovalOutcome.AMBIGUOUS,
        store.removeSessionRegistrationByHandle(
            "alice", String.valueOf(shared), NOW + 2_000L));
    assertEquals(2, store.findSessionRegistrationsByUser("alice", NOW + 2_000L).size());

    // The 12-char handle exposed in listings disambiguates and removes exactly one row.
    assertEquals(
        IPSSsoStateStore.SessionRegistrationRemovalOutcome.REMOVED,
        store.removeSessionRegistrationByHandle(
            "alice",
            IPSSsoStateStore.sha256Hex(firstId).substring(0, 12),
            NOW + 2_000L));
    assertEquals(1, store.findSessionRegistrationsByUser("alice", NOW + 2_000L).size());
  }

  @Test
  void findSessionRegistrationsByProviderReturnsLiveMetadataOldestFirstAndExcludesOtherProviders() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    long expiry = NOW + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    store.recordSessionRegistration("reg-a", OIDC, "corp", "sub-1", "sid-1", "alice", NOW + 2_000L, expiry);
    store.recordSessionRegistration("reg-b", SAML, "corp", "carol@idp", "sess-9", "carol", NOW, expiry);
    store.recordSessionRegistration("reg-other", OIDC, "other", "sub-bob", "sid-9", "bob", NOW, expiry);
    store.recordSessionRegistration(
        "reg-old", OIDC, "corp", "sub-expired", "sid-old", "dave", NOW, NOW + 1_000L);

    var out = store.findSessionRegistrationsByProvider("corp", NOW + 2_000L);

    assertEquals(2, out.size());
    // Oldest first; the expired corp row and the other provider's row are excluded.
    assertEquals(SAML, out.get(0).protocol());
    assertEquals("corp", out.get(0).providerId());
    assertEquals("carol", out.get(0).userName());
    assertEquals(NOW, out.get(0).createdAtEpochMs());
    assertEquals(expiry, out.get(0).expiresAtEpochMs());
    assertEquals(OIDC, out.get(1).protocol());
    assertEquals("alice", out.get(1).userName());
    assertEquals(NOW + 2_000L, out.get(1).createdAtEpochMs());
    // Only the opaque hash prefix crosses: 12 hex chars of sha256(reg id), never the full hash
    // and never a raw subject/session key (the summary type exposes no such field).
    assertEquals(
        IPSSsoStateStore.sha256Hex("reg-b").substring(0, 12), out.get(0).registrationIdHashPrefix());
    assertEquals(12, out.get(0).registrationIdHashPrefix().length());
    assertEquals(1, store.findSessionRegistrationsByProvider("  other  ", NOW).size());
    assertTrue(store.findSessionRegistrationsByProvider("missing", NOW).isEmpty());
    assertTrue(store.findSessionRegistrationsByProvider("  ", NOW).isEmpty());
    assertTrue(store.findSessionRegistrationsByProvider(null, NOW).isEmpty());
  }

  @Test
  void removeSessionRegistrationsByProviderClearsOnlyTargetProviderAndTombstonesSubjects() {
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    long expiry = NOW + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    long forcedAt = NOW + 60_000L;
    store.recordSessionRegistration("reg-a", OIDC, "corp", "sub-1", "sid-1", "alice", NOW, expiry);
    store.recordSessionRegistration("reg-b", OIDC, "corp", "sub-bob", "sid-2", "bob", NOW, expiry);
    // SAML row without a subject: no subject tombstone must be recorded for it.
    store.recordSessionRegistration("reg-c", SAML, "corp", null, "sess-9", "carol", NOW, expiry);
    store.recordSessionRegistration(
        "reg-dead", OIDC, "corp", "sub-dead", "sid-dead", "dead", NOW, NOW + 1_000L);
    store.recordSessionRegistration("reg-other", OIDC, "other", "sub-dave", "sid-9", "dave", NOW, expiry);

    int removed = store.removeSessionRegistrationsByProvider("corp", forcedAt);

    // The expired row was pruned, not counted as a live removal; the other provider survives.
    assertEquals(3, removed);
    assertTrue(store.findSessionRegistrationsByProvider("corp", forcedAt).isEmpty());
    assertEquals(1, store.findSessionRegistrationsByProvider("other", forcedAt).size());
    // Subject-only tombstones (2): an in-flight sign-in for a removed subject started before
    // the kill switch is revoked (even with a new sid) on this node, a sign-in started after is
    // a fresh login, and other providers are untouched. The subject-less SAML row recorded no
    // tombstone, and no wildcard was added by the store itself.
    assertTrue(store.isSessionRevoked(OIDC, "corp", "sub-1", "sid-new", NOW, forcedAt + 1));
    assertTrue(store.isSessionRevoked(OIDC, "corp", "sub-bob", "sid-new", NOW, forcedAt + 1));
    assertFalse(store.isSessionRevoked(OIDC, "corp", "sub-1", "sid-new", forcedAt + 1, forcedAt + 2));
    assertFalse(store.isSessionRevoked(SAML, "corp", "carol@idp", "sess-new", NOW, forcedAt + 1));
    assertFalse(store.isSessionRevoked(OIDC, "other", "sub-dave", "sid-9", NOW, forcedAt + 1));
    assertEquals(2, store.sessionRevocationCount());
    assertTrue(store.findSessionRegistrationsByUser("alice", forcedAt).isEmpty());

    // A provider-wide wildcard tombstone (null criteria) blocks any in-flight sign-in for the
    // target provider across subjects, and leaves other providers alone.
    store.recordSessionRevocation(
        OIDC, "corp", null, null, forcedAt, forcedAt + IPSSsoStateStore.SESSION_REVOCATION_TTL_MILLIS);
    assertTrue(store.isSessionRevoked(OIDC, "corp", "brand-new-subject", "sid-x", NOW, forcedAt + 1));
    assertFalse(store.isSessionRevoked(OIDC, "other", "brand-new-subject", "sid-x", NOW, forcedAt + 1));
    assertFalse(store.isSessionRevoked(SAML, "corp", "brand-new-subject", "sid-y", NOW, forcedAt + 1));

    assertEquals(0, store.removeSessionRegistrationsByProvider("corp", forcedAt + 1));
    assertEquals(0, store.removeSessionRegistrationsByProvider("  ", forcedAt));
  }

  @Test
  void claimedRemovalDeletesExactlyTheSnapshotRowsAndConcurrentRegistrationsSurvive() {
    // #9944: the kill switch enforces a claim snapshot first, then deletes exactly those rows.
    // A registration created after the snapshot (concurrent sign-in) is not in the claim and must
    // survive — detectably — instead of being silently deleted by a find-then-delete race.
    PSInMemorySsoStateStore store = new PSInMemorySsoStateStore();
    long expiry = NOW + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    long forcedAt = NOW + 60_000L;
    store.recordSessionRegistration("reg-claim-a", OIDC, "corp", "sub-a", "sid-a", "alice", NOW, expiry);
    store.recordSessionRegistration("reg-claim-b", OIDC, "corp", "sub-b", "sid-b", "bob", NOW, expiry);
    store.recordSessionRegistration(
        "reg-claim-other", OIDC, "other", "sub-other", "sid-o", "olga", NOW, expiry);

    var claims = store.findSessionRegistrationClaimsByProvider("corp", forcedAt);
    assertEquals(2, claims.size());
    assertEquals(IPSSsoStateStore.sha256Hex("reg-claim-a"), claims.get(0).registrationIdHash());
    assertEquals("alice", claims.get(0).userName());

    // Concurrent registration after the snapshot, plus a claimed hash offered for the wrong
    // provider: neither may be deleted by the claimed removal for "corp".
    store.recordSessionRegistration(
        "reg-concurrent", OIDC, "corp", "sub-concurrent", "sid-c", "mallory", forcedAt, expiry);
    List<String> hashes =
        new java.util.ArrayList<>(claims.stream().map(c -> c.registrationIdHash()).toList());
    hashes.add(IPSSsoStateStore.sha256Hex("reg-claim-other"));
    hashes.add(" ");
    hashes.add(null);

    assertEquals(2, store.removeClaimedSessionRegistrationsByProvider("corp", forcedAt + 1, hashes));

    var remaining = store.findSessionRegistrationsByProvider("corp", forcedAt + 1);
    assertEquals(1, remaining.size());
    assertEquals("mallory", remaining.get(0).userName());
    assertEquals(1, store.findSessionRegistrationsByProvider("other", forcedAt + 1).size());
    // Subject tombstones were recorded for the claimed rows only.
    assertTrue(store.isSessionRevoked(OIDC, "corp", "sub-a", "sid-new", NOW, forcedAt + 2));
    assertFalse(store.isSessionRevoked(OIDC, "corp", "sub-concurrent", "sid-new", NOW, forcedAt + 2));
    // Blank provider / empty or null claims remove nothing.
    assertEquals(0, store.removeClaimedSessionRegistrationsByProvider(" ", forcedAt, hashes));
    assertEquals(0, store.removeClaimedSessionRegistrationsByProvider("corp", forcedAt, List.of()));
    assertEquals(0, store.removeClaimedSessionRegistrationsByProvider("corp", forcedAt, null));
    assertEquals(1, store.findSessionRegistrationsByProvider("corp", forcedAt + 1).size());
  }

  @Test
  void wildcardTombstoneSurvivesNonWildcardCapChurnAndExpiresByTtlOnly() {
    // #9944: per-row tombstones count toward the 10k cap, but a full wildcard (provider-wide
    // kill-switch tombstone) is exempt from cap eviction — otherwise clearing a provider with
    // 10k rows would evict the wildcard and resurrect the kill.
    PSInMemorySsoStateStore store = new PSInMemorySsoStateStore();
    String provider = "corp";
    long start = NOW;
    // Wildcard is the OLDEST tombstone and expires at NOW+25_000 (before the non-wildcards).
    store.recordSessionRevocation(OIDC, provider, null, null, NOW, NOW + 25_000L);
    for (int i = 0; i < IPSSsoStateStore.MAX_SESSION_REVOCATIONS; i++) {
      store.recordSessionRevocation(
          OIDC, provider, "sub-" + i, null, NOW + 1L + i, NOW + 900_000L);
    }
    // One overflow insert evicts the oldest NON-wildcard (sub-0), never the wildcard.
    store.recordSessionRevocation(OIDC, provider, "sub-overflow", null, NOW + 20_000L, NOW + 900_000L);

    assertEquals(IPSSsoStateStore.MAX_SESSION_REVOCATIONS + 1, store.sessionRevocationCount());
    // Wildcard still revokes an arbitrary in-flight subject started before the kill switch.
    assertTrue(store.isSessionRevoked(OIDC, provider, "brand-new-subject", "sid-x", start, NOW + 21_000L));
    // After the wildcard expires (and is pruned on read), sub-0 is gone while sub-1/overflow live.
    assertFalse(store.isSessionRevoked(OIDC, provider, "sub-0", "sid-x", start, NOW + 26_000L));
    assertTrue(store.isSessionRevoked(OIDC, provider, "sub-1", "sid-x", start, NOW + 26_000L));
    assertTrue(store.isSessionRevoked(OIDC, provider, "sub-overflow", "sid-x", start, NOW + 26_000L));
  }
}
