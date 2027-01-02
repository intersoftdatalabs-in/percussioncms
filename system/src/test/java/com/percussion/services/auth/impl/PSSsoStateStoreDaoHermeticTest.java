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

package com.percussion.services.auth.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.auth.data.PSSsoAssertionReplay;
import com.percussion.services.auth.data.PSSsoPendingLogin;
import com.percussion.services.auth.data.PSSsoSessionRegistration;
import com.percussion.services.auth.data.PSSsoSessionRevocation;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.IPSSsoStateStore.SamlConsumeOutcome;
import com.percussion.services.auth.sso.PSSsoLoginState;
import com.percussion.services.auth.sso.PSSsoSamlLoginState;
import com.percussion.testing.hermetic.PSHermeticH2SpringTestSupport;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.orm.jpa.SharedEntityManagerCreator;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Hermetic H2 proof of the database-backed SSO state store (#9533/#9534/#9658): two DAO instances
 * over one database model two cluster nodes. An assertion recorded on node A is rejected as a
 * replay on node B and by a fresh DAO instance (restart), pending logins consume single-use across
 * instances, expired rows prune without touching live records, a session registration recorded
 * on A resolves its user on B, a revocation tombstone written on B revokes an in-flight sign-in
 * checked on A (and by a fresh DAO after restart), an OIDC logout-token {@code jti} recorded on A
 * is a replay on B and after restart (and releases for redelivery), and a SAML pending logout
 * recorded on A consumes exactly once on B.
 */
public class PSSsoStateStoreDaoHermeticTest extends PSHermeticH2SpringTestSupport {

  private static final long NOW = 1_700_000_000_000L;
  private static final String TOKEN = "correlation-token-value-0123456789ab";

  private PSSsoStateStoreDao newNode() {
    EntityManagerFactory emf = bean(EntityManagerFactory.class);
    EntityManager shared = SharedEntityManagerCreator.createSharedEntityManager(emf);
    PSSsoStateStoreDao dao = new PSSsoStateStoreDao();
    dao.setEntityManager(shared);
    dao.setTransactionManager(bean(PlatformTransactionManager.class));
    return dao;
  }

  private static String unique(String prefix) {
    String value = prefix + UUID.randomUUID().toString().replace("-", "");
    // STATE_KEY is VARCHAR(64); keep generated keys comfortably within bounds.
    return value.substring(0, Math.min(48, value.length()));
  }

  @Test
  public void entitiesAreMappedByHermeticPersistenceUnit() {
    EntityManagerFactory emf = bean(EntityManagerFactory.class);
    assertNotNull(emf.getMetamodel().entity(PSSsoAssertionReplay.class));
    assertNotNull(emf.getMetamodel().entity(PSSsoPendingLogin.class));
    assertNotNull(emf.getMetamodel().entity(PSSsoSessionRegistration.class));
    assertNotNull(emf.getMetamodel().entity(PSSsoSessionRevocation.class));
  }

  @Test
  public void assertionAcceptedOnNodeAIsRejectedOnNodeBAndAfterRestart() {
    PSSsoStateStoreDao nodeA = newNode();
    PSSsoStateStoreDao nodeB = newNode();
    String assertionId = unique("_assert-");
    long expiry = NOW + 60_000L;

    assertTrue(nodeA.insertAssertionIfAbsent(assertionId, expiry, NOW));
    assertFalse(nodeB.insertAssertionIfAbsent(assertionId, expiry, NOW + 1));
    // "Restart": a brand-new DAO instance with no JVM state still rejects the replay.
    assertFalse(newNode().insertAssertionIfAbsent(assertionId, expiry, NOW + 2));
    assertTrue(nodeB.insertAssertionIfAbsent(unique("_assert-"), expiry, NOW + 1));
  }

  @Test
  public void expiredAssertionRowsPruneAndLiveRowsSurvive() {
    PSSsoStateStoreDao dao = newNode();
    String expiredId = unique("_assert-old-");
    String liveId = unique("_assert-live-");
    assertTrue(dao.insertAssertionIfAbsent(expiredId, NOW + 1_000L, NOW));
    assertTrue(dao.insertAssertionIfAbsent(liveId, NOW + 60_000L, NOW));

    dao.pruneExpired(NOW + 2_000L);

    assertFalse(dao.insertAssertionIfAbsent(liveId, NOW + 60_000L, NOW + 2_000L));
    assertTrue(dao.insertAssertionIfAbsent(expiredId, NOW + 120_000L, NOW + 2_000L));
  }

  @Test
  public void pendingSamlStoresAcrossNodesConsumesOnceAndBurnsOnMismatch() {
    PSSsoStateStoreDao nodeA = newNode();
    PSSsoStateStoreDao nodeB = newNode();
    String relay = unique("relay");
    PSSsoSamlLoginState state =
        new PSSsoSamlLoginState(
            "corp", "_req1234567890abcdefghij", relay, "/cm/app/", "en-us", NOW, "alice");
    nodeA.storePendingSaml(state, TOKEN);
    assertTrue(nodeB.pendingSamlCount() >= 1);

    // Wrong correlation token on node B: REJECTED and burned (legacy semantics).
    assertEquals(
        SamlConsumeOutcome.REJECTED,
        nodeB.consumePendingSaml(relay, "wrong-token", NOW + 1_000L).outcome());
    assertEquals(
        SamlConsumeOutcome.NOT_FOUND,
        nodeA.consumePendingSaml(relay, TOKEN, NOW + 1_000L).outcome());

    // Happy path across nodes: store on A, consume on B, fields round-trip.
    nodeA.storePendingSaml(state, TOKEN);
    IPSSsoStateStore.SamlConsumeResult found =
        nodeB.consumePendingSaml(relay, TOKEN, NOW + 1_000L);
    assertEquals(SamlConsumeOutcome.FOUND, found.outcome());
    assertEquals("corp", found.state().providerId());
    assertEquals("_req1234567890abcdefghij", found.state().requestId());
    assertEquals("/cm/app/", found.state().postLoginRedirect());
    assertEquals("alice", found.state().linkingUserName());
    assertEquals(NOW, found.state().createdAtEpochMs());
  }

  @Test
  public void pendingSamlConsumeRejectsExpiredTransaction() {
    PSSsoStateStoreDao dao = newNode();
    String relay = unique("relay");
    dao.storePendingSaml(
        new PSSsoSamlLoginState(
            "corp", "_req1234567890abcdefghij", relay, "/cm/app/", "en-us", NOW),
        TOKEN);
    long afterTtl = NOW + 10L * 60L * 1000L + 1L;
    assertEquals(
        SamlConsumeOutcome.REJECTED, dao.consumePendingSaml(relay, TOKEN, afterTtl).outcome());
  }

  @Test
  public void pendingOidcRoundTripsAcrossNodesSingleUse() {
    PSSsoStateStoreDao nodeA = newNode();
    PSSsoStateStoreDao nodeB = newNode();
    String stateValue = unique("oidcstate");
    PSSsoLoginState state =
        new PSSsoLoginState(
            "corp",
            stateValue,
            "nonce-value",
            "pkce-verifier-value",
            "https://cms.example.com/Rhythmyx/auth/sso/corp/callback",
            "/cm/app/",
            "en-us",
            NOW,
            "alice");
    nodeA.storePendingOidc(state);

    PSSsoLoginState consumed = nodeB.consumePendingOidc(stateValue, NOW + 1_000L).orElseThrow();
    assertEquals("nonce-value", consumed.nonce());
    assertEquals("pkce-verifier-value", consumed.codeVerifier());
    assertEquals("alice", consumed.linkingUserName());
    assertTrue(nodeB.consumePendingOidc(stateValue, NOW + 1_000L).isEmpty());
  }

  @Test
  public void sessionRegistrationOnNodeAResolvesUserOnNodeBAndAfterRestart() {
    PSSsoStateStoreDao nodeA = newNode();
    PSSsoStateStoreDao nodeB = newNode();
    String registrationId = "reg-" + UUID.randomUUID();
    long expiry = NOW + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;

    nodeA.recordSessionRegistration(
        registrationId, IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-1", "sid-1", "alice",
        NOW, expiry);
    nodeA.recordSessionRegistration(
        registrationId + "-saml",
        IPSSsoStateStore.SessionProtocol.SAML,
        "corp",
        "alice@idp",
        "sess-9",
        "alice",
        NOW,
        expiry);

    // Sid-only resolution on B (the account-link service cannot do this cross-node).
    var bySid =
        nodeB.findSessionRegistrations(IPSSsoStateStore.SessionProtocol.OIDC, "corp", null, "sid-1");
    assertEquals(1, bySid.size());
    assertEquals("alice", bySid.get(0).userName());
    assertEquals(NOW, bySid.get(0).createdAtEpochMs());
    assertTrue(
        nodeB
            .findSessionRegistrations(
                IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-1", "sid-other")
            .isEmpty());
    assertEquals(
        1,
        newNode()
            .findSessionRegistrations(
                IPSSsoStateStore.SessionProtocol.SAML, "corp", "alice@idp", "sess-9")
            .size());

    nodeB.removeSessionRegistration(registrationId);
    assertTrue(
        nodeB
            .findSessionRegistrations(IPSSsoStateStore.SessionProtocol.OIDC, "corp", null, "sid-1")
            .isEmpty());
  }

  @Test
  public void revocationOnNodeBIsEnforcedOnNodeAAndAfterRestart() {
    // #9534 core proof: a back-channel logout processed on B revokes the in-flight sign-in
    // completing on A, and a fresh DAO instance (restart) still enforces the tombstone.
    PSSsoStateStoreDao nodeA = newNode();
    PSSsoStateStoreDao nodeB = newNode();
    long started = NOW;
    long recorded = NOW + 60_000L;
    long expiry = recorded + IPSSsoStateStore.SESSION_REVOCATION_TTL_MILLIS;

    nodeB.recordSessionRevocation(
        IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-1", "sid-1", recorded, expiry);

    assertTrue(
        nodeA.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-1", "sid-1", started, recorded + 1));
    assertTrue(
        newNode()
            .isSessionRevoked(
                IPSSsoStateStore.SessionProtocol.OIDC,
                "corp",
                "sub-1",
                "sid-1",
                started,
                recorded + 1));
    // A different IdP session, a fresh sign-in after the logout, and the SAML protocol are
    // outside this tombstone's predicate.
    assertFalse(
        nodeA.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-1", "sid-2", started, recorded + 1));
    assertFalse(
        nodeA.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC,
            "corp",
            "sub-1",
            "sid-1",
            recorded + 1,
            recorded + 2));
    assertFalse(
        nodeA.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.SAML, "corp", "sub-1", "sid-1", started, recorded + 1));
  }

  @Test
  public void logoutJtiAcceptedOnNodeAIsReplayOnNodeBAndAfterRestart() {
    PSSsoStateStoreDao nodeA = newNode();
    PSSsoStateStoreDao nodeB = newNode();
    String jti = "jti-" + UUID.randomUUID();
    long expiry = NOW + 60_000L;

    assertEquals(
        IPSSsoStateStore.LogoutJtiInsertOutcome.INSERTED,
        nodeA.insertLogoutJtiIfAbsent("corp", jti, expiry, NOW, 0));
    assertEquals(
        IPSSsoStateStore.LogoutJtiInsertOutcome.REPLAY,
        nodeB.insertLogoutJtiIfAbsent("corp", jti, expiry, NOW + 1, 0));
    // "Restart": a brand-new DAO instance with no JVM state still rejects the replay.
    assertEquals(
        IPSSsoStateStore.LogoutJtiInsertOutcome.REPLAY,
        newNode().insertLogoutJtiIfAbsent("corp", jti, expiry, NOW + 2, 0));
    // Provider-scoped: the same jti from another provider is a first sighting.
    assertEquals(
        IPSSsoStateStore.LogoutJtiInsertOutcome.INSERTED,
        nodeB.insertLogoutJtiIfAbsent("other", jti, expiry, NOW + 1, 0));

    // Release (failed downstream invalidation) from any node lets the token redeliver.
    nodeB.releaseLogoutJti("corp", jti);
    assertEquals(
        IPSSsoStateStore.LogoutJtiInsertOutcome.INSERTED,
        nodeA.insertLogoutJtiIfAbsent("corp", jti, expiry, NOW + 3, 0));
  }

  @Test
  public void logoutJtiExpiryPrunesAndCapacityFailsClosedWithoutEvicting() {
    PSSsoStateStoreDao dao = newNode();
    // The hermetic database is shared across this class: clear every kind first so the
    // capacity bound below is deterministic regardless of test order.
    dao.pruneExpired(NOW + 3_650L * 24L * 60L * 60L * 1000L);
    String jti1 = "jti-cap-" + UUID.randomUUID();
    String jti2 = "jti-cap2-" + UUID.randomUUID();
    long expiry = NOW + 60_000L;

    assertEquals(
        IPSSsoStateStore.LogoutJtiInsertOutcome.INSERTED,
        dao.insertLogoutJtiIfAbsent("corp", jti1, NOW + 1_000L, NOW, 1));
    assertEquals(
        IPSSsoStateStore.LogoutJtiInsertOutcome.AT_CAPACITY,
        dao.insertLogoutJtiIfAbsent("corp", jti2, expiry, NOW, 1));
    // The live record is retained at capacity, never evicted to admit the new token.
    assertEquals(
        IPSSsoStateStore.LogoutJtiInsertOutcome.REPLAY,
        dao.insertLogoutJtiIfAbsent("corp", jti1, expiry, NOW + 1, 1));

    // After expiry the record prunes on insert and the bound frees up.
    assertEquals(
        IPSSsoStateStore.LogoutJtiInsertOutcome.INSERTED,
        dao.insertLogoutJtiIfAbsent("corp", jti2, expiry, NOW + 2_000L, 1));
    // pruneExpired removes the short-lived logout rows too.
    dao.pruneExpired(NOW + 2_000L);
    assertEquals(1, dao.logoutJtiReplayCount());
  }

  @Test
  public void pendingLogoutOnNodeAConsumesOnceOnNodeBAndBurnsOnMismatch() {
    PSSsoStateStoreDao nodeA = newNode();
    PSSsoStateStoreDao nodeB = newNode();
    String requestId = "_logoutReq-" + UUID.randomUUID().toString().replace("-", "");

    nodeA.storePendingLogout("corp", requestId, NOW, NOW + 60_000L);
    assertTrue(nodeB.pendingLogoutCount() >= 1);
    // Wrong provider on B: rejected and burned (single-use semantics).
    assertFalse(nodeB.consumePendingLogout("other", requestId, NOW + 1_000L));
    assertFalse(nodeA.consumePendingLogout("corp", requestId, NOW + 1_000L));

    // Happy path across nodes: store on A, consume on B, second consume finds nothing.
    nodeA.storePendingLogout("corp", requestId, NOW, NOW + 60_000L);
    assertTrue(nodeB.consumePendingLogout("corp", requestId, NOW + 1_000L));
    assertFalse(nodeA.consumePendingLogout("corp", requestId, NOW + 1_000L));
    assertFalse(nodeB.consumePendingLogout("corp", "_neverIssuedReq", NOW + 1_000L));

    // Expired correlation is rejected (and burned).
    nodeA.storePendingLogout("corp", requestId, NOW, NOW + 1_000L);
    assertFalse(nodeB.consumePendingLogout("corp", requestId, NOW + 2_000L));
  }

  @Test
  public void expiredRegistrationAndTombstoneRowsPruneWithoutTouchingLiveOnes() {
    PSSsoStateStoreDao dao = newNode();
    long expiry = NOW + IPSSsoStateStore.SESSION_REVOCATION_TTL_MILLIS;
    dao.recordSessionRegistration(
        "reg-prune-old",
        IPSSsoStateStore.SessionProtocol.SAML,
        "corp",
        "alice@idp",
        "sess-old",
        "alice",
        NOW,
        NOW + 1_000L);
    dao.recordSessionRegistration(
        "reg-prune-live",
        IPSSsoStateStore.SessionProtocol.SAML,
        "corp",
        "alice@idp",
        "sess-live",
        "alice",
        NOW,
        expiry);
    dao.recordSessionRevocation(
        IPSSsoStateStore.SessionProtocol.SAML, "corp", "alice@idp", "sess-old", NOW, NOW + 1_000L);
    dao.recordSessionRevocation(
        IPSSsoStateStore.SessionProtocol.SAML, "corp", "alice@idp", "sess-live", NOW, expiry);

    dao.pruneExpired(NOW + 2_000L);

    // Identity-scoped assertions (the hermetic database is shared across this class's tests).
    assertTrue(
        dao.findSessionRegistrations(
                IPSSsoStateStore.SessionProtocol.SAML, "corp", null, "sess-old")
            .isEmpty());
    assertEquals(
        1,
        dao.findSessionRegistrations(
                IPSSsoStateStore.SessionProtocol.SAML, "corp", null, "sess-live")
            .size());
    assertFalse(
        dao.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.SAML,
            "corp",
            "alice@idp",
            "sess-old",
            NOW - 1,
            NOW + 2_000L));
    assertTrue(
        dao.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.SAML,
            "corp",
            "alice@idp",
            "sess-live",
            NOW - 1,
            NOW + 2_000L));
  }

  @Test
  public void adminByUserListingAndRemovalAreUserScopedAcrossNodes() {
    // #9657: inspection summaries and force-removal are scoped to the canonical CMS user;
    // removal on node B clears node A's view and tombstones alice's in-flight sign-ins.
    PSSsoStateStoreDao nodeA = newNode();
    PSSsoStateStoreDao nodeB = newNode();
    long expiry = NOW + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    String regAliceOidc = "reg-alice-" + UUID.randomUUID();
    String regAliceSaml = "reg-alice-saml-" + UUID.randomUUID();
    String regBob = "reg-bob-" + UUID.randomUUID();
    // Unique user names: the hermetic database is shared across this class's tests.
    String alice9657 = "alice9657";
    String bob9657 = "bob9657";
    nodeA.recordSessionRegistration(
        regAliceOidc, IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-alice", "sid-1", alice9657,
        NOW, expiry);
    nodeA.recordSessionRegistration(
        regAliceSaml, IPSSsoStateStore.SessionProtocol.SAML, "corp", "alice@idp", "sess-9", alice9657,
        NOW + 1_000L, expiry);
    nodeA.recordSessionRegistration(
        regBob, IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-bob", "sid-9", bob9657, NOW, expiry);

    var aliceRows = nodeB.findSessionRegistrationsByUser(alice9657, NOW + 2_000L);
    assertEquals(2, aliceRows.size());
    assertEquals(IPSSsoStateStore.SessionProtocol.OIDC, aliceRows.get(0).protocol());
    assertEquals("corp", aliceRows.get(0).providerId());
    assertEquals(NOW, aliceRows.get(0).createdAtEpochMs());
    assertEquals(expiry, aliceRows.get(0).expiresAtEpochMs());
    assertEquals(
        IPSSsoStateStore.sha256Hex(regAliceOidc).substring(0, 12),
        aliceRows.get(0).registrationIdHashPrefix());
    assertEquals(IPSSsoStateStore.SessionProtocol.SAML, aliceRows.get(1).protocol());
    assertEquals(1, nodeB.findSessionRegistrationsByUser(bob9657, NOW + 2_000L).size());
    assertTrue(nodeB.findSessionRegistrationsByUser("nobody", NOW).isEmpty());
    assertTrue(nodeB.findSessionRegistrationsByUser(" ", NOW).isEmpty());

    long forcedAt = NOW + 60_000L;
    assertEquals(2, nodeB.removeSessionRegistrationsByUser(alice9657, forcedAt));
    assertTrue(nodeB.findSessionRegistrationsByUser(alice9657, forcedAt).isEmpty());
    assertTrue(
        nodeA.findSessionRegistrationsByUser(alice9657, forcedAt).isEmpty());
    assertEquals(1, nodeA.findSessionRegistrationsByUser(bob9657, forcedAt).size());
    // Subject-only tombstones from the removal revoke pre-sign-out in-flight sign-ins for
    // alice's subjects on node A, allow fresh sign-ins, and never touch bob.
    assertTrue(
        nodeA.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-alice", "sid-new", NOW, forcedAt + 1));
    assertTrue(
        nodeA.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.SAML, "corp", "alice@idp", "sess-new", NOW, forcedAt + 1));
    assertFalse(
        nodeA.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-alice", "sid-new", forcedAt + 1,
            forcedAt + 2));
    assertFalse(
        nodeA.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-bob", "sid-9", NOW, forcedAt + 1));
    assertEquals(0, nodeB.removeSessionRegistrationsByUser(alice9657, forcedAt + 1));
  }

  @Test
  public void accountScopedForceSignOutRevocationCoversInFlightSignInsWithoutRegistrations() {
    PSSsoStateStoreDao nodeA = newNode();
    PSSsoStateStoreDao nodeB = newNode();
    // Unique names: the hermetic database is shared across this class's tests.
    String carol9657 = "carol9657";
    String dave9657 = "dave9657";

    // A forced sign-out for an account with no registration row still records account-scoped
    // tombstones (both protocols) that node A observes for pre-sign-out in-flight sign-ins.
    long forcedAt = NOW + 60_000L;
    assertEquals(0, nodeB.removeSessionRegistrationsByUser(carol9657, forcedAt));
    boolean[] seen = new boolean[4];
    int idx = 0;
    seen[idx++] = nodeA.isAccountSessionRevoked(
        IPSSsoStateStore.SessionProtocol.OIDC, carol9657, NOW, forcedAt + 1);
    seen[idx++] = nodeA.isAccountSessionRevoked(
        IPSSsoStateStore.SessionProtocol.SAML, carol9657, NOW, forcedAt + 1);
    // Sign-in started after the forced sign-out is fresh; other accounts are untouched.
    seen[idx++] = nodeA.isAccountSessionRevoked(
        IPSSsoStateStore.SessionProtocol.OIDC, carol9657, forcedAt + 1, forcedAt + 2);
    seen[idx] = nodeA.isAccountSessionRevoked(
        IPSSsoStateStore.SessionProtocol.OIDC, dave9657, NOW, forcedAt + 1);
    assertTrue(seen[0]);
    assertTrue(seen[1]);
    assertFalse(seen[2]);
    assertFalse(seen[3]);

    // Explicit account-scoped record is visible cross-node and rejects blank user names.
    assertEquals(
        0,
        nodeA.recordAccountSessionRevocation(
            "  ", forcedAt, forcedAt + IPSSsoStateStore.SESSION_REVOCATION_TTL_MILLIS));
    assertEquals(2, nodeA.recordAccountSessionRevocation("erin9657", forcedAt, forcedAt + 60_000L));
    assertTrue(nodeB.isAccountSessionRevoked(
        IPSSsoStateStore.SessionProtocol.SAML, "erin9657", NOW, forcedAt + 1));
    // Expires with the handshake window.
    long afterTtl = forcedAt + IPSSsoStateStore.SESSION_REVOCATION_TTL_MILLIS + 1L;
    assertFalse(nodeB.isAccountSessionRevoked(
        IPSSsoStateStore.SessionProtocol.OIDC, "erin9657", NOW, afterTtl));
    assertFalse(nodeA.isAccountSessionRevoked(null, "erin9657", NOW, forcedAt + 1));
    assertFalse(nodeA.isAccountSessionRevoked(
        IPSSsoStateStore.SessionProtocol.OIDC, "  ", NOW, forcedAt + 1));
  }

  @Test
  public void sessionInspectionAndRemovalMatchUserNamesCaseInsensitively() {
    PSSsoStateStoreDao nodeA = newNode();
    long expiry = NOW + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    String reg = "reg-case-" + UUID.randomUUID();
    nodeA.recordSessionRegistration(
        reg,
        IPSSsoStateStore.SessionProtocol.OIDC,
        "corp",
        "sub-case",
        "sid-case",
        "CaseUser9657",
        NOW,
        expiry);

    assertEquals(1, nodeA.findSessionRegistrationsByUser("caseuser9657", NOW + 1_000L).size());
    assertEquals(1, nodeA.findSessionRegistrationsByUser(" CASEUSER9657 ", NOW + 1_000L).size());
    assertEquals(1, nodeA.removeSessionRegistrationsByUser("CASEUSER9657", NOW + 2_000L));
    assertTrue(newNode().findSessionRegistrationsByUser("CaseUser9657", NOW + 3_000L).isEmpty());
    // #9751: the account-scoped tombstone recorded by that removal is keyed case-insensitively
    // in the shared DAO store too — visible from another node under any casing of the account.
    assertTrue(
        newNode()
            .isAccountSessionRevoked(
                IPSSsoStateStore.SessionProtocol.OIDC, "caseuser9657", NOW, NOW + 3_000L));
    assertTrue(
        newNode()
            .isAccountSessionRevoked(
                IPSSsoStateStore.SessionProtocol.SAML, "CASEUSER9657", NOW, NOW + 3_000L));
    assertFalse(
        newNode()
            .isAccountSessionRevoked(
                IPSSsoStateStore.SessionProtocol.OIDC, "other9657", NOW, NOW + 3_000L));
  }

  @Test
  public void singleSessionHandleRemovalIsScopedToOwnerAndReportsNotFoundAcrossNodes() {
    // #9951: single-session revocation removes exactly one live row owned by the user by its
    // opaque registration-id hash handle; expired, other-user, and invalid handles are NOT_FOUND.
    PSSsoStateStoreDao nodeA = newNode();
    PSSsoStateStoreDao nodeB = newNode();
    long expiry = NOW + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    String alice = "handleuser9951-" + UUID.randomUUID().toString().substring(0, 8);
    String bob = "handlebob9951-" + UUID.randomUUID().toString().substring(0, 8);
    String regOne = "reg-h1-" + UUID.randomUUID();
    String regTwo = "reg-h2-" + UUID.randomUUID();
    String regBob = "reg-hbob-" + UUID.randomUUID();
    nodeA.recordSessionRegistration(
        regOne, IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-1", "sid-1", alice, NOW,
        expiry);
    nodeA.recordSessionRegistration(
        regTwo, IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-1", "sid-2", alice, NOW + 1L,
        expiry);
    nodeA.recordSessionRegistration(
        regBob, IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-bob", "sid-9", bob, NOW,
        expiry);

    String handleOne = IPSSsoStateStore.sha256Hex(regOne).substring(0, 12);
    // Another user's handle under alice: NOT_FOUND, nothing removed.
    assertEquals(
        IPSSsoStateStore.SessionRegistrationRemovalOutcome.NOT_FOUND,
        nodeB.removeSessionRegistrationByHandle(
            alice, IPSSsoStateStore.sha256Hex(regBob).substring(0, 12), NOW + 2_000L));
    assertEquals(1, nodeA.findSessionRegistrationsByUser(bob, NOW + 2_000L).size());
    // Invalid handles never reach the query as LIKE wildcards.
    assertEquals(
        IPSSsoStateStore.SessionRegistrationRemovalOutcome.NOT_FOUND,
        nodeB.removeSessionRegistrationByHandle(alice, "%", NOW + 2_000L));
    assertEquals(
        IPSSsoStateStore.SessionRegistrationRemovalOutcome.NOT_FOUND,
        nodeB.removeSessionRegistrationByHandle("  ", handleOne, NOW + 2_000L));

    // Case-insensitive owner + upper-case handle on another node: exactly one row removed.
    assertEquals(
        IPSSsoStateStore.SessionRegistrationRemovalOutcome.REMOVED,
        nodeB.removeSessionRegistrationByHandle(
            alice.toUpperCase(Locale.ROOT), handleOne.toUpperCase(Locale.ROOT), NOW + 2_000L));
    var remaining = nodeA.findSessionRegistrationsByUser(alice, NOW + 2_000L);
    assertEquals(1, remaining.size());
    assertEquals(
        IPSSsoStateStore.sha256Hex(regTwo).substring(0, 12),
        remaining.get(0).registrationIdHashPrefix());
    assertEquals(1, nodeA.findSessionRegistrationsByUser(bob, NOW + 2_000L).size());
    // No tombstone/account revocation recorded: sibling sign-ins remain unaffected.
    assertFalse(
        nodeA.isAccountSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC, alice, NOW, NOW + 2_000L));
    // Repeating the removal is NOT_FOUND.
    assertEquals(
        IPSSsoStateStore.SessionRegistrationRemovalOutcome.NOT_FOUND,
        nodeB.removeSessionRegistrationByHandle(alice, handleOne, NOW + 2_000L));
    // Expired rows are pruned, never reported as REMOVED.
    String regDead = "reg-hdead-" + UUID.randomUUID();
    nodeA.recordSessionRegistration(
        regDead, IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-dead", "sid-dead", alice,
        NOW, NOW + 1_000L);
    assertEquals(
        IPSSsoStateStore.SessionRegistrationRemovalOutcome.NOT_FOUND,
        nodeB.removeSessionRegistrationByHandle(
            alice, IPSSsoStateStore.sha256Hex(regDead).substring(0, 12), NOW + 5_000L));
  }

  @Test
  public void singleSessionHandleRemovalReportsAmbiguousSharedPrefix() {
    // Two live rows sharing one hex character: a 1-char handle matches both -> AMBIGUOUS with
    // nothing removed; the 12-char handle exposed in listings disambiguates.
    PSSsoStateStoreDao nodeA = newNode();
    PSSsoStateStoreDao nodeB = newNode();
    long expiry = NOW + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    String user = "handleamb9951-" + UUID.randomUUID().toString().substring(0, 8);
    String firstId = "reg-amb-a-" + UUID.randomUUID();
    char shared = IPSSsoStateStore.sha256Hex(firstId).charAt(0);
    String secondId = null;
    for (int i = 0; i < 10_000 && secondId == null; i++) {
      String candidate = "reg-amb-b-" + i + "-" + UUID.randomUUID();
      if (IPSSsoStateStore.sha256Hex(candidate).charAt(0) == shared) {
        secondId = candidate;
      }
    }
    assertNotNull(secondId, "could not find a colliding first hex character");
    nodeA.recordSessionRegistration(
        firstId, IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-1", "sid-1", user, NOW,
        expiry);
    nodeA.recordSessionRegistration(
        secondId, IPSSsoStateStore.SessionProtocol.OIDC, "corp", "sub-1", "sid-2", user, NOW + 1L,
        expiry);

    assertEquals(
        IPSSsoStateStore.SessionRegistrationRemovalOutcome.AMBIGUOUS,
        nodeB.removeSessionRegistrationByHandle(user, String.valueOf(shared), NOW + 2_000L));
    assertEquals(2, nodeA.findSessionRegistrationsByUser(user, NOW + 2_000L).size());

    assertEquals(
        IPSSsoStateStore.SessionRegistrationRemovalOutcome.REMOVED,
        nodeB.removeSessionRegistrationByHandle(
            user, IPSSsoStateStore.sha256Hex(firstId).substring(0, 12), NOW + 2_000L));
    assertEquals(1, nodeA.findSessionRegistrationsByUser(user, NOW + 2_000L).size());
  }

  @Test
  public void providerScopedListingAndRemovalAreIsolatedAcrossNodes() {
    // #9911: provider-scoped inspection and kill-switch removal are scoped to one provider id.
    // Unique provider ids and user names: the hermetic database is shared across this class.
    PSSsoStateStoreDao nodeA = newNode();
    PSSsoStateStoreDao nodeB = newNode();
    long expiry = NOW + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    String provider = unique("provider-a-");
    String otherProvider = unique("provider-b-");
    String regA = "reg-pa-" + UUID.randomUUID();
    String regC = "reg-pc-" + UUID.randomUUID();
    String regB = "reg-pb-" + UUID.randomUUID();
    String regDead = "reg-pdead-" + UUID.randomUUID();
    String regOther = "reg-other-" + UUID.randomUUID();
    nodeA.recordSessionRegistration(
        regA,
        IPSSsoStateStore.SessionProtocol.OIDC,
        provider,
        "sub-p-a",
        "sid-a",
        "providerUserA9911",
        NOW,
        expiry);
    nodeA.recordSessionRegistration(
        regC,
        IPSSsoStateStore.SessionProtocol.OIDC,
        provider,
        null,
        "sid-c",
        "providerUserC9911",
        NOW + 500L,
        expiry);
    nodeA.recordSessionRegistration(
        regB,
        IPSSsoStateStore.SessionProtocol.SAML,
        provider,
        "sub-p-b",
        "sess-b",
        "providerUserB9911",
        NOW + 1_000L,
        expiry);
    nodeA.recordSessionRegistration(
        regDead,
        IPSSsoStateStore.SessionProtocol.OIDC,
        provider,
        "sub-p-dead",
        "sid-dead",
        "providerUserDead9911",
        NOW,
        NOW + 400L);
    nodeA.recordSessionRegistration(
        regOther,
        IPSSsoStateStore.SessionProtocol.OIDC,
        otherProvider,
        "sub-other",
        "sid-other",
        "providerUserOther9911",
        NOW,
        expiry);

    var rows = nodeB.findSessionRegistrationsByProvider(provider, NOW + 2_000L);
    assertEquals(3, rows.size());
    // Oldest first; the expired row and the other provider's row are excluded.
    assertEquals(IPSSsoStateStore.SessionProtocol.OIDC, rows.get(0).protocol());
    assertEquals(provider, rows.get(0).providerId());
    assertEquals("providerUserA9911", rows.get(0).userName());
    assertEquals(NOW, rows.get(0).createdAtEpochMs());
    assertEquals(expiry, rows.get(0).expiresAtEpochMs());
    assertEquals(
        IPSSsoStateStore.sha256Hex(regA).substring(0, 12),
        rows.get(0).registrationIdHashPrefix());
    assertEquals("providerUserC9911", rows.get(1).userName());
    assertEquals(IPSSsoStateStore.SessionProtocol.SAML, rows.get(2).protocol());
    assertEquals("providerUserB9911", rows.get(2).userName());
    assertEquals(1, nodeB.findSessionRegistrationsByProvider(otherProvider, NOW + 2_000L).size());
    assertTrue(nodeB.findSessionRegistrationsByProvider(unique("missing-"), NOW).isEmpty());
    assertTrue(nodeB.findSessionRegistrationsByProvider("  ", NOW).isEmpty());
    assertTrue(nodeB.findSessionRegistrationsByProvider(null, NOW).isEmpty());

    long forcedAt = NOW + 5_000L;
    assertEquals(3, nodeB.removeSessionRegistrationsByProvider(provider, forcedAt));
    assertTrue(nodeB.findSessionRegistrationsByProvider(provider, forcedAt).isEmpty());
    assertTrue(nodeA.findSessionRegistrationsByProvider(provider, forcedAt).isEmpty());
    assertEquals(1, nodeA.findSessionRegistrationsByProvider(otherProvider, forcedAt).size());
    // Subject-only tombstones from the removal revoke pre-kill-switch in-flight sign-ins for
    // the removed subjects on node A, allow fresh sign-ins, and never touch other providers.
    assertTrue(
        nodeA.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC,
            provider,
            "sub-p-a",
            "sid-new",
            NOW,
            forcedAt + 1));
    assertTrue(
        nodeA.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.SAML,
            provider,
            "sub-p-b",
            "sess-new",
            NOW,
            forcedAt + 1));
    assertFalse(
        nodeA.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC,
            provider,
            "sub-p-a",
            "sid-new",
            forcedAt + 1,
            forcedAt + 2));
    assertFalse(
        nodeA.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC,
            provider,
            "sub-p-c",
            "sid-c-new",
            NOW,
            forcedAt + 1));
    assertFalse(
        nodeA.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC,
            otherProvider,
            "sub-other",
            "sid-new",
            NOW,
            forcedAt + 1));

    // Provider-wide wildcard tombstone (null criteria) blocks any in-flight sign-in for the
    // target provider across subjects/protocol scope and leaves other providers alone.
    nodeB.recordSessionRevocation(
        IPSSsoStateStore.SessionProtocol.OIDC,
        provider,
        null,
        null,
        forcedAt,
        forcedAt + IPSSsoStateStore.SESSION_REVOCATION_TTL_MILLIS);
    assertTrue(
        nodeA.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC,
            provider,
            "brand-new-subject",
            "sid-x",
            NOW,
            forcedAt + 1));
    assertFalse(
        nodeA.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC,
            otherProvider,
            "brand-new-subject",
            "sid-x",
            NOW,
            forcedAt + 1));
    assertFalse(
        nodeA.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.SAML,
            provider,
            "brand-new-subject",
            "sid-y",
            NOW,
            forcedAt + 1));
    assertEquals(0, nodeB.removeSessionRegistrationsByProvider(provider, forcedAt + 1));
    assertEquals(0, nodeB.removeSessionRegistrationsByProvider("  ", forcedAt));
  }

  @Test
  public void claimedRemovalDeletesExactlySnapshotRowsAcrossNodes() {
    // #9944: claim snapshot on node B (full hashes), concurrent registration after the snapshot,
    // then claimed removal on node B deletes only the snapshot rows — the concurrent row and the
    // other provider's row survive, visible from node A after "restart".
    PSSsoStateStoreDao nodeA = newNode();
    PSSsoStateStoreDao nodeB = newNode();
    long expiry = NOW + IPSSsoStateStore.SESSION_REGISTRATION_TTL_MILLIS;
    String provider = unique("provider-claim-");
    String otherProvider = unique("provider-claim-other-");
    String regA = "reg-claim-a-" + UUID.randomUUID();
    String regB = "reg-claim-b-" + UUID.randomUUID();
    String regConcurrent = "reg-claim-concurrent-" + UUID.randomUUID();
    String regOther = "reg-claim-other-" + UUID.randomUUID();
    nodeA.recordSessionRegistration(
        regA, IPSSsoStateStore.SessionProtocol.OIDC, provider, "sub-claim-a", "sid-a",
        "claimUserA9944", NOW, expiry);
    nodeA.recordSessionRegistration(
        regB, IPSSsoStateStore.SessionProtocol.OIDC, provider, "sub-claim-b", "sid-b",
        "claimUserB9944", NOW + 500L, expiry);
    nodeA.recordSessionRegistration(
        regOther, IPSSsoStateStore.SessionProtocol.OIDC, otherProvider, "sub-other", "sid-o",
        "claimUserOther9944", NOW, expiry);

    long forcedAt = NOW + 5_000L;
    var claims = nodeB.findSessionRegistrationClaimsByProvider(provider, forcedAt);
    assertEquals(2, claims.size());
    assertEquals(IPSSsoStateStore.sha256Hex(regA), claims.get(0).registrationIdHash());
    assertEquals("claimUserA9944", claims.get(0).userName());
    assertTrue(nodeB.findSessionRegistrationClaimsByProvider("  ", NOW).isEmpty());
    assertTrue(nodeB.findSessionRegistrationClaimsByProvider(null, NOW).isEmpty());

    nodeA.recordSessionRegistration(
        regConcurrent, IPSSsoStateStore.SessionProtocol.OIDC, provider, "sub-concurrent", "sid-c",
        "claimUserConcurrent9944", forcedAt, expiry);
    List<String> hashes = new ArrayList<>(claims.stream().map(c -> c.registrationIdHash()).toList());
    hashes.add(IPSSsoStateStore.sha256Hex(regOther));
    hashes.add(null);

    assertEquals(
        2, nodeB.removeClaimedSessionRegistrationsByProvider(provider, forcedAt + 1, hashes));
    var remaining = newNode().findSessionRegistrationsByProvider(provider, forcedAt + 1);
    assertEquals(1, remaining.size());
    assertEquals("claimUserConcurrent9944", remaining.get(0).userName());
    assertEquals(
        1, newNode().findSessionRegistrationsByProvider(otherProvider, forcedAt + 1).size());
    assertTrue(
        nodeA.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC, provider, "sub-claim-a", "sid-new", NOW,
            forcedAt + 2));
    assertFalse(
        nodeA.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC, provider, "sub-concurrent", "sid-new", NOW,
            forcedAt + 2));
    assertEquals(
        0, nodeB.removeClaimedSessionRegistrationsByProvider("  ", forcedAt, hashes));
    assertEquals(0, nodeB.removeClaimedSessionRegistrationsByProvider(provider, forcedAt, null));
  }

  @Test
  public void wildcardTombstoneSurvivesNonWildcardCapChurnInDao() {
    // #9944: seeding 10k non-wildcard tombstones plus an older provider wildcard, then one
    // overflow insert, must evict the oldest NON-wildcard — never the wildcard. Rows are seeded
    // directly in one transaction (public-API seeding of 10k rows would be 10k transactions);
    // the overflow insert and all assertions go through the public DAO paths.
    PSSsoStateStoreDao dao = newNode();
    // The hermetic database is shared across this class: clear deterministically first (same
    // far-future prune the logout-jti capacity test uses).
    dao.pruneExpired(NOW + 3_650L * 24L * 60L * 60L * 1000L);
    String provider = unique("provider-wild-");
    EntityManagerFactory emf = bean(EntityManagerFactory.class);
    EntityManager em = SharedEntityManagerCreator.createSharedEntityManager(emf);
    TransactionTemplate tx = new TransactionTemplate(bean(PlatformTransactionManager.class));
    tx.executeWithoutResult(
        status -> {
          PSSsoSessionRevocation wildcard = new PSSsoSessionRevocation();
          wildcard.setRevocationIdHash(IPSSsoStateStore.sha256Hex("wild-" + provider));
          wildcard.setProtocol(IPSSsoStateStore.SessionProtocol.OIDC.name());
          wildcard.setProviderId(provider);
          wildcard.setSubjectHash(null);
          wildcard.setSessionKeyHash(null);
          wildcard.setRecordedAt(new Date(NOW));
          wildcard.setExpiresAt(new Date(NOW + 25_000L));
          em.persist(wildcard);
          for (int i = 0; i < IPSSsoStateStore.MAX_SESSION_REVOCATIONS; i++) {
            PSSsoSessionRevocation row = new PSSsoSessionRevocation();
            row.setRevocationIdHash(IPSSsoStateStore.sha256Hex("cap-" + provider + "-" + i));
            row.setProtocol(IPSSsoStateStore.SessionProtocol.OIDC.name());
            row.setProviderId(provider);
            row.setSubjectHash(IPSSsoStateStore.sha256Hex("sub-" + i));
            row.setSessionKeyHash(null);
            row.setRecordedAt(new Date(NOW + 1L + i));
            row.setExpiresAt(new Date(NOW + 900_000L));
            em.persist(row);
          }
          em.flush();
        });

    assertTrue(
        dao.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC, provider, "brand-new-subject", "sid-x", NOW,
            NOW + 21_000L));
    dao.recordSessionRevocation(
        IPSSsoStateStore.SessionProtocol.OIDC, provider, "sub-overflow", null, NOW + 20_000L,
        NOW + 900_000L);

    assertEquals(IPSSsoStateStore.MAX_SESSION_REVOCATIONS + 1, dao.sessionRevocationCount());
    assertTrue(
        dao.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC, provider, "brand-new-subject", "sid-x", NOW,
            NOW + 21_000L));
    // After wildcard expiry (pruned on read), the evicted oldest non-wildcard is gone while the
    // next-oldest and the overflow row remain.
    assertFalse(
        dao.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC, provider, "sub-0", "sid-x", NOW, NOW + 26_000L));
    assertTrue(
        dao.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC, provider, "sub-1", "sid-x", NOW, NOW + 26_000L));
    assertTrue(
        dao.isSessionRevoked(
            IPSSsoStateStore.SessionProtocol.OIDC, provider, "sub-overflow", "sid-x", NOW,
            NOW + 26_000L));
  }
}
