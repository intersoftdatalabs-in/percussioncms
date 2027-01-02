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

package com.percussion.servlets;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.impl.PSInMemorySsoStateStore;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

/**
 * OIDC back-channel logout session registry contract (#9192): bounded entries never silently drop
 * an active session's logout mapping — the oldest session is terminated before its entry is
 * evicted.
 */
@Tag("UnitTest")
class PSSsoOidcSessionRegistryTest {

  @AfterEach
  void clearRegistry() {
    PSSsoOidcSessionRegistry.clear();
  }

  @Test
  void capacityEvictionTerminatesOldestSessionInsteadOfLeavingItActiveUnmapped() {
    MockHttpSession oldest = new MockHttpSession();
    PSSsoOidcSessionRegistry.register(oldest, "corp", "sub-old", "sid-old", "user-old");
    for (int i = 1; i < PSSsoOidcSessionRegistry.MAX_ENTRIES; i++) {
      PSSsoOidcSessionRegistry.register(
          new MockHttpSession(), "corp", "sub-" + i, "sid-" + i, "user-" + i);
    }
    assertEquals(1, PSSsoOidcSessionRegistry.findMatching("corp", null, "sid-old").size());
    assertFalse(oldest.isInvalid());

    MockHttpSession newest = new MockHttpSession();
    PSSsoOidcSessionRegistry.register(newest, "corp", "sub-new", "sid-new", "user-new");

    assertTrue(
        oldest.isInvalid(),
        "the evicted oldest session must be terminated, never left authenticated without mapping");
    assertTrue(PSSsoOidcSessionRegistry.findMatching("corp", null, "sid-old").isEmpty());
    assertEquals(1, PSSsoOidcSessionRegistry.findMatching("corp", null, "sid-new").size());
    assertFalse(newest.isInvalid());
  }

  @Test
  void concurrentRegistrationsForSameSessionKeepNewestEntryAndBinding() throws Exception {
    CountDownLatch firstBindingStarted = new CountDownLatch(1);
    CountDownLatch releaseFirstBinding = new CountDownLatch(1);
    AtomicInteger bindCalls = new AtomicInteger();
    MockHttpSession session =
        new MockHttpSession() {
          @Override
          public void setAttribute(String name, Object value) {
            if (PSSsoAuthServlet.ATTR_OIDC_LOGOUT_REGISTRATION.equals(name)
                && bindCalls.incrementAndGet() == 1) {
              firstBindingStarted.countDown();
              try {
                releaseFirstBinding.await(5, TimeUnit.SECONDS);
              } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
              }
            }
            super.setAttribute(name, value);
          }
        };
    ExecutorService pool = Executors.newFixedThreadPool(2);
    try {
      Future<?> first =
          pool.submit(
              () -> PSSsoOidcSessionRegistry.register(session, "corp", "sub-a", "sid-a", "user-a"));
      assertTrue(firstBindingStarted.await(5, TimeUnit.SECONDS));
      Future<?> second =
          pool.submit(
              () -> PSSsoOidcSessionRegistry.register(session, "corp", "sub-b", "sid-b", "user-b"));
      try {
        // Unserialized registrations would complete while the first binding is still pending;
        // the stale listener would then delete the newest entry.
        second.get(250, TimeUnit.MILLISECONDS);
      } catch (TimeoutException expected) {
        // Expected: the second registration waits on the session monitor.
      }
      releaseFirstBinding.countDown();
      first.get(5, TimeUnit.SECONDS);
      second.get(5, TimeUnit.SECONDS);
    } finally {
      pool.shutdownNow();
    }

    assertEquals(1, PSSsoOidcSessionRegistry.findMatching("corp", "sub-b", "sid-b").size());
    assertTrue(PSSsoOidcSessionRegistry.findMatching("corp", "sub-a", "sid-a").isEmpty());
  }

  @Test
  void revocationRecordedForUnregisteredSignInBlocksRegistrationAndAllowsLaterLogin() {
    long beforeLogout = System.currentTimeMillis();
    List<PSSsoOidcSessionRegistry.Match> matches =
        PSSsoOidcSessionRegistry.recordRevocationAndFindMatching("corp", "sub-1", "sid-1");
    assertTrue(matches.isEmpty(), "no session was registered yet at logout time");

    MockHttpSession raced = new MockHttpSession();
    assertFalse(
        PSSsoOidcSessionRegistry.registerUnlessRevoked(
            raced, "corp", "sub-1", "sid-1", "user-1", beforeLogout),
        "a sign-in started before the logout must be revoked");
    assertTrue(PSSsoOidcSessionRegistry.findMatching("corp", "sub-1", "sid-1").isEmpty());
    MockHttpSession otherSid = new MockHttpSession();
    assertTrue(
        PSSsoOidcSessionRegistry.registerUnlessRevoked(
            otherSid, "corp", "sub-1", "sid-2", "user-1", beforeLogout),
        "a logout with sub+sid must not revoke a different IdP session for the same subject");

    long afterLogout = System.currentTimeMillis() + 5;
    MockHttpSession fresh = new MockHttpSession();
    assertTrue(
        PSSsoOidcSessionRegistry.registerUnlessRevoked(
            fresh, "corp", "sub-1", "sid-1", "user-1", afterLogout),
        "a new sign-in started after the logout is allowed");
    assertEquals(1, PSSsoOidcSessionRegistry.findMatching("corp", "sub-1", "sid-1").size());
  }

  @Test
  void capacityEvictionCancelsEvictedSessionsPendingMfaTransactionFirst() {
    List<String> cancelled = new ArrayList<>();
    PSSsoOidcSessionRegistry.setPendingMfaCanceller(cancelled::add);
    MockHttpSession oldest = new MockHttpSession();
    PSSsoOidcSessionRegistry.register(oldest, "corp", "sub-old", "sid-old", "user-old");
    oldest.setAttribute(
        PSSecurityFilter.ATTR_PENDING_MFA_TX,
        new PSSecurityFilter.PendingMfaContext("tx-evicted", "user-old", null));
    for (int i = 1; i < PSSsoOidcSessionRegistry.MAX_ENTRIES; i++) {
      PSSsoOidcSessionRegistry.register(
          new MockHttpSession(), "corp", "sub-" + i, "sid-" + i, "user-" + i);
    }

    PSSsoOidcSessionRegistry.register(
        new MockHttpSession(), "corp", "sub-new", "sid-new", "user-new");

    assertEquals(List.of("tx-evicted"), cancelled);
    assertTrue(oldest.isInvalid());
  }

  // ---- Cross-node / restart enforcement via the shared store (#9534) ----

  @Test
  void crossNodeRevocationTombstoneBlocksRegistrationOnThisNode() {
    IPSSsoStateStore shared = new PSInMemorySsoStateStore();
    PSSsoOidcSessionRegistry.setStateStoreForTest(shared);
    long beforeLogout = System.currentTimeMillis();
    // Node B processed the back-channel logout: only the shared tombstone knows.
    shared.recordSessionRevocation(
        IPSSsoStateStore.SessionProtocol.OIDC,
        "corp",
        "sub-x",
        "sid-x",
        System.currentTimeMillis(),
        System.currentTimeMillis() + IPSSsoStateStore.SESSION_REVOCATION_TTL_MILLIS);

    MockHttpSession raced = new MockHttpSession();
    assertFalse(
        PSSsoOidcSessionRegistry.registerUnlessRevoked(
            raced, "corp", "sub-x", "sid-x", "user-x", beforeLogout),
        "a tombstone from another node must revoke an in-flight sign-in here");
    assertTrue(PSSsoOidcSessionRegistry.findMatching("corp", "sub-x", "sid-x").isEmpty());
    assertEquals(0, shared.sessionRegistrationCount(), "refused sign-in leaves no shared row");
  }

  @Test
  void revocationSurvivesLocalStateLossThroughSharedStore() {
    IPSSsoStateStore shared = new PSInMemorySsoStateStore();
    PSSsoOidcSessionRegistry.setStateStoreForTest(shared);
    long beforeLogout = System.currentTimeMillis();
    PSSsoOidcSessionRegistry.recordRevocationAndFindMatching("corp", "sub-r", "sid-r");

    // Simulate a restart: node-local lists are gone, the shared store survives.
    PSSsoOidcSessionRegistry.clearLocalStateForTest();

    MockHttpSession raced = new MockHttpSession();
    assertFalse(
        PSSsoOidcSessionRegistry.registerUnlessRevoked(
            raced, "corp", "sub-r", "sid-r", "user-r", beforeLogout),
        "the tombstone must still revoke after local state loss");
  }

  @Test
  void registeredUsersResolveFromSharedStoreForSidOnlyLogout() {
    IPSSsoStateStore shared = new PSInMemorySsoStateStore();
    PSSsoOidcSessionRegistry.setStateStoreForTest(shared);
    long now = System.currentTimeMillis();
    // Node B recorded this session's registration; this node never saw the HTTP session.
    shared.recordSessionRegistration(
        "node-b-reg",
        IPSSsoStateStore.SessionProtocol.OIDC,
        "corp",
        "sub-b",
        "sid-b",
        "bob",
        now,
        now + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS);

    assertEquals(Set.of("bob"), PSSsoOidcSessionRegistry.findRegisteredUsers("corp", null, "sid-b"));
    assertTrue(PSSsoOidcSessionRegistry.findRegisteredUsers("corp", "sub-other", "sid-b").isEmpty());
  }

  @Test
  void terminateSessionsForUserInvalidatesOnlyThatUsersLocalSessions() {
    // #9657 local force sign-out: both of alice's sessions end (and their shared registration
    // rows go with invalidation), bob's session stays authenticated.
    IPSSsoStateStore shared = new PSInMemorySsoStateStore();
    PSSsoOidcSessionRegistry.setStateStoreForTest(shared);
    MockHttpSession alice1 = new MockHttpSession();
    MockHttpSession alice2 = new MockHttpSession();
    MockHttpSession bob = new MockHttpSession();
    // #9751: sessions captured under IdP-supplied casing ("Alice"/"ALICE") must still be
    // terminated by a force sign-out under the canonical CMS name ("alice" below).
    PSSsoOidcSessionRegistry.register(alice1, "corp", "sub-a1", "sid-a1", "Alice");
    PSSsoOidcSessionRegistry.register(alice2, "corp", "sub-a2", "sid-a2", "ALICE");
    PSSsoOidcSessionRegistry.register(bob, "corp", "sub-b", "sid-b", "bob");
    assertEquals(3, shared.sessionRegistrationCount());

    assertEquals(2, PSSsoOidcSessionRegistry.terminateSessionsForUser("alice"));

    assertTrue(alice1.isInvalid());
    assertTrue(alice2.isInvalid());
    assertFalse(bob.isInvalid());
    assertEquals(1, shared.sessionRegistrationCount());
    assertTrue(PSSsoOidcSessionRegistry.findMatching("corp", null, "sid-a1").isEmpty());
    assertEquals(1, PSSsoOidcSessionRegistry.findMatching("corp", null, "sid-b").size());
    assertEquals(0, PSSsoOidcSessionRegistry.terminateSessionsForUser("alice"));
    assertEquals(0, PSSsoOidcSessionRegistry.terminateSessionsForUser("  "));
  }

  @Test
  void terminateSessionByHandleInvalidatesOnlyTheMatchingLocalSession() {
    // #9951 single-session revocation: only the session whose registration-id hash matches the
    // opaque handle ends; its sibling session for the same user and another user's session stay.
    IPSSsoStateStore shared = new PSInMemorySsoStateStore();
    PSSsoOidcSessionRegistry.setStateStoreForTest(shared);
    MockHttpSession alice1 = new MockHttpSession();
    MockHttpSession alice2 = new MockHttpSession();
    MockHttpSession bob = new MockHttpSession();
    PSSsoOidcSessionRegistry.register(alice1, "corp", "sub-a1", "sid-a1", "Alice");
    PSSsoOidcSessionRegistry.register(alice2, "corp", "sub-a2", "sid-a2", "alice");
    PSSsoOidcSessionRegistry.register(bob, "corp", "sub-b", "sid-b", "bob");
    long now = System.currentTimeMillis();
    var aliceRows = shared.findSessionRegistrationsByUser("alice", now);
    assertEquals(2, aliceRows.size());

    // The row registered second (alice2) exposes the handle used to revoke it.
    String alice2Handle = aliceRows.get(1).registrationIdHashPrefix();
    assertEquals(
        1,
        PSSsoOidcSessionRegistry.terminateSessionByHandle(
            "ALICE", alice2Handle.toUpperCase()));

    assertTrue(alice2.isInvalid());
    assertFalse(alice1.isInvalid(), "sibling session for the same user must stay live");
    assertFalse(bob.isInvalid());
    assertEquals(2, shared.sessionRegistrationCount());
    assertEquals(1, PSSsoOidcSessionRegistry.findMatching("corp", null, "sid-a1").size());
    assertTrue(PSSsoOidcSessionRegistry.findMatching("corp", null, "sid-a2").isEmpty());

    // Wrong owner, already-terminated handle, and invalid handles are no-ops.
    assertEquals(
        0,
        PSSsoOidcSessionRegistry.terminateSessionByHandle(
            "bob", aliceRows.get(0).registrationIdHashPrefix()));
    assertFalse(alice1.isInvalid());
    assertEquals(0, PSSsoOidcSessionRegistry.terminateSessionByHandle("alice", alice2Handle));
    assertEquals(0, PSSsoOidcSessionRegistry.terminateSessionByHandle("alice", "not-hex!"));
    assertEquals(0, PSSsoOidcSessionRegistry.terminateSessionByHandle("  ", alice2Handle));
  }

  @Test
  void accountScopedForceSignOutRevocationBlocksInFlightSignInWithoutRegistration() {
    IPSSsoStateStore shared = new PSInMemorySsoStateStore();
    PSSsoOidcSessionRegistry.setStateStoreForTest(shared);
    long signInStartedAt = System.currentTimeMillis() - 1_000L;
    // Administrator force sign-out on another node for an account with no registration row yet
    // (first handshake in flight, #9657 Codex P1): account-scoped tombstones are recorded and
    // enforced at callback completion here.
    assertEquals(0, shared.removeSessionRegistrationsByUser("alice", System.currentTimeMillis()));

    MockHttpSession raced = new MockHttpSession();
    // #9751: the in-flight sign-in captured the account as "Alice" (IdP casing) while the
    // tombstone was recorded for canonical "alice" — the lower-cased account key must match.
    assertFalse(
        PSSsoOidcSessionRegistry.registerUnlessRevoked(
            raced, "corp", "sub-brand-new", "sid-brand-new", "Alice", signInStartedAt),
        "account-scoped tombstone must revoke an in-flight first handshake");
    assertTrue(
        PSSsoOidcSessionRegistry.findMatching("corp", "sub-brand-new", "sid-brand-new").isEmpty());
    assertEquals(0, shared.sessionRegistrationCount());

    // Another account's in-flight sign-in is unaffected.
    MockHttpSession bob = new MockHttpSession();
    assertTrue(
        PSSsoOidcSessionRegistry.registerUnlessRevoked(
            bob, "corp", "sub-bob-new", "sid-bob-new", "bob", signInStartedAt));
  }
}
