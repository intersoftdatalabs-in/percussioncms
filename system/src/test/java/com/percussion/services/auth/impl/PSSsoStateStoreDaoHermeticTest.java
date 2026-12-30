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
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.IPSSsoStateStore.SamlConsumeOutcome;
import com.percussion.services.auth.sso.PSSsoLoginState;
import com.percussion.services.auth.sso.PSSsoSamlLoginState;
import com.percussion.testing.hermetic.PSHermeticH2SpringTestSupport;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.orm.jpa.SharedEntityManagerCreator;
import org.springframework.transaction.PlatformTransactionManager;

/**
 * Hermetic H2 proof of the database-backed SSO state store (#9533): two DAO instances over one
 * database model two cluster nodes. An assertion recorded on node A is rejected as a replay on
 * node B and by a fresh DAO instance (restart), pending logins consume single-use across
 * instances, and expired rows prune without touching live records.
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
}
