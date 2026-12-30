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
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.IPSSsoStateStore.SamlConsumeOutcome;
import com.percussion.services.auth.sso.PSSsoLoginState;
import com.percussion.services.auth.sso.PSSsoSamlLoginState;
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
}
