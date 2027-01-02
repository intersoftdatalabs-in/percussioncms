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
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

/**
 * SAML session registry contract (#9078) plus cross-node revocation enforcement (#9534): a
 * verified LogoutRequest on one node writes a shared tombstone that blocks an in-flight sign-in
 * completing on another node (and survives a restart), and shared registrations resolve CMS
 * users for SESSION_VERSION bumps on the revoking node.
 */
@Tag("UnitTest")
class PSSsoSamlSessionRegistryTest {

  @AfterEach
  void clearRegistry() {
    PSSsoSamlSessionRegistry.clear();
  }

  @Test
  void crossNodeTombstoneBlocksInFlightRegistrationAndAllowsLaterLogin() {
    IPSSsoStateStore shared = new PSInMemorySsoStateStore();
    PSSsoSamlSessionRegistry.setStateStoreForTest(shared);
    long signInStartedAt = System.currentTimeMillis();
    // Node B processed the verified LogoutRequest: only the shared tombstone knows.
    shared.recordSessionRevocation(
        IPSSsoStateStore.SessionProtocol.SAML,
        "corp",
        "alice@idp",
        "sess-9",
        System.currentTimeMillis(),
        System.currentTimeMillis() + IPSSsoStateStore.SESSION_REVOCATION_TTL_MILLIS);

    MockHttpSession raced = new MockHttpSession();
    assertFalse(
        PSSsoSamlSessionRegistry.registerUnlessRevoked(
            raced, "corp", "alice@idp", "sess-9", "alice", signInStartedAt),
        "a sign-in started before the logout must be revoked cross-node");
    assertTrue(PSSsoSamlSessionRegistry.findMatching("corp", "alice@idp", "sess-9").isEmpty());
    assertEquals(0, shared.sessionRegistrationCount(), "refused sign-in leaves no shared row");

    // A fresh sign-in started after the logout is a new login, not a revival.
    MockHttpSession fresh = new MockHttpSession();
    assertTrue(
        PSSsoSamlSessionRegistry.registerUnlessRevoked(
            fresh,
            "corp",
            "alice@idp",
            "sess-9",
            "alice",
            System.currentTimeMillis() + 60_000L));
    assertEquals(1, PSSsoSamlSessionRegistry.findMatching("corp", "alice@idp", "sess-9").size());
  }

  @Test
  void tombstoneSurvivesLocalStateLossThroughSharedStore() {
    IPSSsoStateStore shared = new PSInMemorySsoStateStore();
    PSSsoSamlSessionRegistry.setStateStoreForTest(shared);
    long signInStartedAt = System.currentTimeMillis();
    PSSsoSamlSessionRegistry.recordRevocation("corp", "alice@idp", "sess-9");

    // Simulate a restart: node-local entries are gone, the shared store survives.
    PSSsoSamlSessionRegistry.clearLocalStateForTest();

    assertFalse(
        PSSsoSamlSessionRegistry.registerUnlessRevoked(
            new MockHttpSession(), "corp", "alice@idp", "sess-9", "alice", signInStartedAt));
  }

  @Test
  void registeredUsersResolveLocallyAndFromSharedStore() {
    IPSSsoStateStore shared = new PSInMemorySsoStateStore();
    PSSsoSamlSessionRegistry.setStateStoreForTest(shared);
    long now = System.currentTimeMillis();
    // Node B's registration row (this node never saw that HTTP session).
    shared.recordSessionRegistration(
        "node-b-reg",
        IPSSsoStateStore.SessionProtocol.SAML,
        "corp",
        "alice@idp",
        "sess-9",
        "alice",
        now,
        now + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS);
    // This node's own session, registered with its CMS user.
    PSSsoSamlSessionRegistry.registerUnlessRevoked(
        new MockHttpSession(), "corp", "alice@idp", "sess-2", "alice", now - 1_000L);

    assertEquals(
        Set.of("alice"), PSSsoSamlSessionRegistry.findRegisteredUsers("corp", "alice@idp", null));
    assertEquals(
        Set.of("alice"), PSSsoSamlSessionRegistry.findRegisteredUsers("corp", null, "sess-9"));
    assertTrue(PSSsoSamlSessionRegistry.findRegisteredUsers("corp", "bob@idp", null).isEmpty());
  }

  @Test
  void removeSessionAlsoRemovesSharedRegistrationRow() {
    IPSSsoStateStore shared = new PSInMemorySsoStateStore();
    PSSsoSamlSessionRegistry.setStateStoreForTest(shared);
    MockHttpSession session = new MockHttpSession();
    assertTrue(
        PSSsoSamlSessionRegistry.registerUnlessRevoked(
            session, "corp", "alice@idp", "sess-9", "alice", System.currentTimeMillis() - 1_000L));
    assertEquals(1, shared.sessionRegistrationCount());

    PSSsoSamlSessionRegistry.removeSession(session);

    assertEquals(0, shared.sessionRegistrationCount());
    assertTrue(PSSsoSamlSessionRegistry.findMatching("corp", "alice@idp", "sess-9").isEmpty());
  }

  @Test
  void terminateSessionsForUserInvalidatesOnlyThatUsersLocalSessions() {
    // #9657 local force sign-out: alice's SAML sessions end (shared rows removed through the
    // binding listener), bob's session and an untracked legacy session (no CMS user captured)
    // stay — the caller's SESSION_VERSION bump ends those at their next request.
    IPSSsoStateStore shared = new PSInMemorySsoStateStore();
    PSSsoSamlSessionRegistry.setStateStoreForTest(shared);
    MockHttpSession alice1 = new MockHttpSession();
    MockHttpSession alice2 = new MockHttpSession();
    MockHttpSession bob = new MockHttpSession();
    MockHttpSession legacy = new MockHttpSession();
    long now = System.currentTimeMillis();
    // #9751: IdP-captured casing ("Alice"/"ALICE") must still terminate under canonical
    // "alice" in the force sign-out below.
    assertTrue(
        PSSsoSamlSessionRegistry.registerUnlessRevoked(
            alice1, "corp", "alice@idp", "sess-a1", "Alice", now - 1_000L));
    assertTrue(
        PSSsoSamlSessionRegistry.registerUnlessRevoked(
            alice2, "corp", "alice@idp", "sess-a2", "ALICE", now - 1_000L));
    assertTrue(
        PSSsoSamlSessionRegistry.registerUnlessRevoked(
            bob, "corp", "bob@idp", "sess-b", "bob", now - 1_000L));
    PSSsoSamlSessionRegistry.register(legacy, "corp", "carol@idp", "sess-legacy");

    assertEquals(2, PSSsoSamlSessionRegistry.terminateSessionsForUser("alice"));

    assertTrue(alice1.isInvalid());
    assertTrue(alice2.isInvalid());
    assertFalse(bob.isInvalid());
    assertFalse(legacy.isInvalid());
    assertTrue(PSSsoSamlSessionRegistry.findMatching("corp", "alice@idp", "sess-a1").isEmpty());
    assertEquals(1, PSSsoSamlSessionRegistry.findMatching("corp", "bob@idp", "sess-b").size());
    assertEquals(0, PSSsoSamlSessionRegistry.terminateSessionsForUser("alice"));
    assertEquals(0, PSSsoSamlSessionRegistry.terminateSessionsForUser("  "));
  }

  @Test
  void terminateSessionByHandleInvalidatesOnlyTheMatchingLocalSession() {
    // #9951 single-session revocation: only the session whose registration-id hash matches the
    // opaque handle ends; its sibling session for the same user and another user's session stay.
    IPSSsoStateStore shared = new PSInMemorySsoStateStore();
    PSSsoSamlSessionRegistry.setStateStoreForTest(shared);
    long now = System.currentTimeMillis();
    MockHttpSession alice1 = new MockHttpSession();
    MockHttpSession alice2 = new MockHttpSession();
    MockHttpSession bob = new MockHttpSession();
    assertTrue(
        PSSsoSamlSessionRegistry.registerUnlessRevoked(
            alice1, "corp", "alice@idp", "sess-a1", "Alice", now - 1_000L));
    assertTrue(
        PSSsoSamlSessionRegistry.registerUnlessRevoked(
            alice2, "corp", "alice@idp", "sess-a2", "alice", now - 1_000L));
    assertTrue(
        PSSsoSamlSessionRegistry.registerUnlessRevoked(
            bob, "corp", "bob@idp", "sess-b", "bob", now - 1_000L));
    var aliceRows = shared.findSessionRegistrationsByUser("alice", System.currentTimeMillis());
    assertEquals(2, aliceRows.size());

    String alice2Handle = aliceRows.get(1).registrationIdHashPrefix();
    assertEquals(
        1,
        PSSsoSamlSessionRegistry.terminateSessionByHandle(
            "ALICE", alice2Handle.toUpperCase()));

    assertTrue(alice2.isInvalid());
    assertFalse(alice1.isInvalid(), "sibling session for the same user must stay live");
    assertFalse(bob.isInvalid());
    assertEquals(2, shared.sessionRegistrationCount());
    assertEquals(1, PSSsoSamlSessionRegistry.findMatching("corp", "alice@idp", "sess-a1").size());
    assertTrue(PSSsoSamlSessionRegistry.findMatching("corp", "alice@idp", "sess-a2").isEmpty());

    // Wrong owner, already-terminated handle, and invalid handles are no-ops.
    assertEquals(
        0,
        PSSsoSamlSessionRegistry.terminateSessionByHandle(
            "bob", aliceRows.get(0).registrationIdHashPrefix()));
    assertFalse(alice1.isInvalid());
    assertEquals(0, PSSsoSamlSessionRegistry.terminateSessionByHandle("alice", alice2Handle));
    assertEquals(0, PSSsoSamlSessionRegistry.terminateSessionByHandle("alice", "not-hex!"));
    assertEquals(0, PSSsoSamlSessionRegistry.terminateSessionByHandle("  ", alice2Handle));
  }

  @Test
  void accountScopedForceSignOutRevocationBlocksInFlightSignInWithoutRegistration() {
    IPSSsoStateStore shared = new PSInMemorySsoStateStore();
    PSSsoSamlSessionRegistry.setStateStoreForTest(shared);
    long signInStartedAt = System.currentTimeMillis() - 1_000L;
    // Administrator force sign-out on another node for an account with no registration row yet
    // (#9657 Codex P1): account-scoped tombstones are recorded and enforced at AXS completion.
    assertEquals(0, shared.removeSessionRegistrationsByUser("alice", System.currentTimeMillis()));

    MockHttpSession raced = new MockHttpSession();
    // #9751: in-flight sign-in captured as "Alice" vs tombstone recorded for canonical
    // "alice" — the lower-cased account key must match.
    assertFalse(
        PSSsoSamlSessionRegistry.registerUnlessRevoked(
            raced, "corp", "alice@idp", "sess-brand-new", "Alice", signInStartedAt),
        "account-scoped tombstone must revoke an in-flight SAML sign-in for the target account");
    assertTrue(
        PSSsoSamlSessionRegistry.findMatching("corp", "alice@idp", "sess-brand-new").isEmpty());
    assertEquals(0, shared.sessionRegistrationCount());

    // Another account's in-flight sign-in is unaffected.
    MockHttpSession bob = new MockHttpSession();
    assertTrue(
        PSSsoSamlSessionRegistry.registerUnlessRevoked(
            bob, "corp", "bob@idp", "sess-bob", "bob", signInStartedAt));
  }
}
