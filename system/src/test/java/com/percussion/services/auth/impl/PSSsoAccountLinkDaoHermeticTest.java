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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.auth.data.PSSsoAccountLink;
import com.percussion.services.auth.data.PSSsoAccountLinkImport;
import com.percussion.services.auth.sso.PSSsoLinkedIdentity;
import com.percussion.testing.hermetic.PSHermeticH2SpringTestSupport;
import jakarta.persistence.EntityManagerFactory;
import java.sql.Connection;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.orm.jpa.SharedEntityManagerCreator;
import org.springframework.transaction.PlatformTransactionManager;

/**
 * Hermetic H2 proof of the database-backed SSO account-link store (#9706): two DAO instances over
 * one database model two cluster nodes. A link recorded on node A resolves on node B and after a
 * fresh DAO ("restart"), a subject already linked to another user cannot be re-linked, concurrent
 * links for one identity converge on a single row, and the legacy JSON import runs once into an
 * empty table without resurrecting later unlinks.
 */
public class PSSsoAccountLinkDaoHermeticTest extends PSHermeticH2SpringTestSupport {

  @BeforeEach
  void clearLinkTables() throws Exception {
    DataSource dataSource = bean(DataSource.class);
    try (Connection connection = dataSource.getConnection();
        Statement statement = connection.createStatement()) {
      statement.executeUpdate("DELETE FROM PSX_SSO_ACCOUNT_LINK");
      statement.executeUpdate("DELETE FROM PSX_SSO_ACCOUNT_LINK_IMPORT");
    }
  }

  private PSSsoAccountLinkDao newNode() {
    EntityManagerFactory emf = bean(EntityManagerFactory.class);
    PSSsoAccountLinkDao dao = new PSSsoAccountLinkDao();
    dao.setEntityManager(SharedEntityManagerCreator.createSharedEntityManager(emf));
    dao.setTransactionManager(bean(PlatformTransactionManager.class));
    return dao;
  }

  @Test
  public void entitiesAreMappedByHermeticPersistenceUnit() {
    EntityManagerFactory emf = bean(EntityManagerFactory.class);
    assertNotNull(emf.getMetamodel().entity(PSSsoAccountLink.class));
    assertNotNull(emf.getMetamodel().entity(PSSsoAccountLinkImport.class));
  }

  @Test
  public void linkWrittenOnNodeAResolvesOnNodeBAndAfterRestart() {
    PSSsoAccountLinkDao nodeA = newNode();
    PSSsoAccountLinkDao nodeB = newNode();
    assertTrue(nodeA.isDatabaseBacked());

    PSSsoLinkedIdentity created = nodeA.link("corp", "OIDC", "sub-123", "alice");
    assertEquals("corp", created.providerId());
    assertEquals("OIDC", created.providerType());
    assertEquals("sub-123", created.subject());
    assertEquals("alice", created.userName());
    assertTrue(created.linkedAtEpochMs() > 0);

    // Provider and user-name matching are case-insensitive on every node, as in the JSON registry.
    assertEquals("alice", nodeB.resolveLinkedUserName("CORP", "sub-123").orElseThrow());
    assertEquals("alice", newNode().resolveLinkedUserName("corp", "sub-123").orElseThrow());
    assertEquals(1, nodeB.linksForUser("ALICE").size());
    assertEquals(1, nodeB.linkCount());

    // Subject matching stays exact (constant-time re-verification): near misses never resolve.
    assertTrue(nodeB.findLink("corp", "SUB-123").isEmpty());
    assertTrue(nodeB.findLink("corp", "sub-1234").isEmpty());
    assertTrue(nodeB.findLink("corp", "sub-12").isEmpty());
  }

  @Test
  public void userMayHoldSeveralSubjectsForOneProvider() {
    PSSsoAccountLinkDao dao = newNode();
    dao.link("corp", "OIDC", "sub-1", "alice");
    dao.link("corp", "OIDC", "sub-2", "alice");

    assertEquals(2, dao.linksForUser("alice").size());
    assertEquals(2, dao.linkCount());
    assertTrue(dao.unlink("alice", "corp", "sub-1"));
    assertEquals(List.of("sub-2"), dao.linksForUser("alice").stream().map(PSSsoLinkedIdentity::subject).toList());
  }

  @Test
  public void relinkingSameTripleIsIdempotentAndOtherUserIsRejected() {
    PSSsoAccountLinkDao dao = newNode();
    PSSsoLinkedIdentity first = dao.link("corp", "OIDC", "sub-1", "alice");
    PSSsoLinkedIdentity again = dao.link("CORP", "OIDC", "sub-1", "ALICE");

    assertEquals(first.userName(), again.userName());
    assertEquals(first.linkedAtEpochMs(), again.linkedAtEpochMs());
    assertEquals(1, dao.linkCount());

    IllegalStateException ex =
        assertThrows(
            IllegalStateException.class, () -> dao.link("corp", "OIDC", "sub-1", "mallory"));
    assertTrue(ex.getMessage().contains("different CMS account"));
    assertEquals("alice", dao.resolveLinkedUserName("corp", "sub-1").orElseThrow());
    assertTrue(dao.linksForUser("mallory").isEmpty());
  }

  @Test
  public void unlinkOnlyRemovesTheOwnersLink() {
    PSSsoAccountLinkDao dao = newNode();
    dao.link("corp", "OIDC", "sub-1", "alice");
    dao.link("corp", "OIDC", "sub-2", "bob");

    assertFalse(dao.unlink("mallory", "corp", "sub-1"));
    assertFalse(dao.unlink("alice", "corp", "SUB-1"));
    assertTrue(dao.unlink("ALICE", "CORP", "sub-1"));
    assertTrue(dao.findLink("corp", "sub-1").isEmpty());
    assertEquals("bob", dao.resolveLinkedUserName("corp", "sub-2").orElseThrow());
    assertFalse(dao.unlink("alice", "corp", "sub-1"));
  }

  @Test
  public void invalidComponentsFollowTheLegacyContract() {
    PSSsoAccountLinkDao dao = newNode();
    assertThrows(
        IllegalArgumentException.class, () -> dao.link("../evil", "OIDC", "s", "alice"));
    assertThrows(
        IllegalArgumentException.class, () -> dao.link("corp", "LDAP", "s", "alice"));
    assertThrows(
        IllegalArgumentException.class, () -> dao.link("corp", "OIDC", "  ", "alice"));
    assertThrows(
        IllegalArgumentException.class, () -> dao.link("corp", "OIDC", "s", "bad name"));
    assertTrue(dao.findLink("../evil", "s").isEmpty());
    assertTrue(dao.linksForUser("bad name").isEmpty());
    assertFalse(dao.unlink("alice", "../evil", "s"));
    assertEquals(0, dao.linkCount());
  }

  @Test
  public void concurrentLinksForOneIdentityConvergeOnOneRow() throws Exception {
    String subject = "sub-concurrent";
    int threads = 8;
    ExecutorService pool = Executors.newFixedThreadPool(threads);
    try {
      CountDownLatch start = new CountDownLatch(1);
      List<Future<PSSsoLinkedIdentity>> futures = new ArrayList<>();
      for (int i = 0; i < threads; i++) {
        futures.add(
            pool.submit(
                () -> {
                  start.await();
                  return linkWithRetry("corp", "OIDC", subject, "alice");
                }));
      }
      start.countDown();
      for (Future<PSSsoLinkedIdentity> future : futures) {
        PSSsoLinkedIdentity linked = future.get(60, TimeUnit.SECONDS);
        assertEquals("alice", linked.userName());
        assertEquals(subject, linked.subject());
      }
    } finally {
      pool.shutdownNow();
    }
    PSSsoAccountLinkDao dao = newNode();
    assertEquals(1, dao.linkCount());
    assertEquals("alice", dao.resolveLinkedUserName("corp", subject).orElseThrow());
  }

  @Test
  public void concurrentLinksByDifferentUsersProduceExactlyOneWinner() throws Exception {
    String subject = "sub-contended";
    int threads = 8;
    ExecutorService pool = Executors.newFixedThreadPool(threads);
    List<String> winners = new ArrayList<>();
    int conflicts = 0;
    try {
      CountDownLatch start = new CountDownLatch(1);
      List<Future<String>> futures = new ArrayList<>();
      for (int i = 0; i < threads; i++) {
        String user = "user-" + i;
        futures.add(
            pool.submit(
                () -> {
                  start.await();
                  return linkOutcome("corp", "OIDC", subject, user);
                }));
      }
      start.countDown();
      for (Future<String> future : futures) {
        String outcome = future.get(60, TimeUnit.SECONDS);
        if ("CONFLICT".equals(outcome)) {
          conflicts++;
        } else {
          winners.add(outcome);
        }
      }
    } finally {
      pool.shutdownNow();
    }
    assertEquals(1, winners.size(), "expected exactly one winning user, got " + winners);
    assertEquals(threads - 1, conflicts);
    PSSsoAccountLinkDao dao = newNode();
    assertEquals(1, dao.linkCount());
    assertEquals(winners.get(0), dao.resolveLinkedUserName("corp", subject).orElseThrow());
  }

  /** Links with bounded retry on transient cross-node lock/constraint contention. */
  private PSSsoLinkedIdentity linkWithRetry(
      String provider, String type, String subject, String user) {
    PSSsoAccountLinkDao dao = newNode();
    RuntimeException last = null;
    for (int attempt = 0; attempt < 30; attempt++) {
      try {
        return dao.link(provider, type, subject, user);
      } catch (IllegalStateException e) {
        throw e;
      } catch (RuntimeException e) {
        last = e;
      }
    }
    throw new IllegalStateException("link did not converge", last);
  }

  /** Returns the winning user name, or {@code CONFLICT} for the already-linked rejection. */
  private String linkOutcome(String provider, String type, String subject, String user) {
    PSSsoAccountLinkDao dao = newNode();
    RuntimeException last = null;
    for (int attempt = 0; attempt < 30; attempt++) {
      try {
        return dao.link(provider, type, subject, user).userName();
      } catch (IllegalStateException e) {
        if (e.getMessage() != null && e.getMessage().contains("different CMS account")) {
          return "CONFLICT";
        }
        throw e;
      } catch (RuntimeException e) {
        last = e;
      }
    }
    throw new IllegalStateException("link outcome did not converge", last);
  }

  @Test
  public void legacyImportRunsOnceIntoEmptyTableAndNeverResurrectsUnlinks() {
    PSSsoAccountLinkDao nodeA = newNode();
    PSSsoAccountLinkDao nodeB = newNode();
    assertFalse(nodeA.isLegacyImportRecorded());

    List<PSSsoLinkedIdentity> legacy =
        List.of(
            new PSSsoLinkedIdentity("corp", "OIDC", "sub-legacy", "alice", 1_700_000_000_000L),
            // Duplicate identity (provider case varies): first entry wins.
            new PSSsoLinkedIdentity("CORP", "OIDC", "sub-legacy", "mallory", 1_700_000_001_000L),
            new PSSsoLinkedIdentity("corp", "SAML", "bob@idp", "bob", 1_700_000_002_000L),
            // Malformed entry is skipped instead of rolling back the import.
            new PSSsoLinkedIdentity("../evil", "OIDC", "s", "alice", 0L));

    assertTrue(nodeA.importLegacyLinksIfNeeded(legacy));
    assertTrue(nodeB.isLegacyImportRecorded());
    assertEquals("alice", nodeB.resolveLinkedUserName("corp", "sub-legacy").orElseThrow());
    assertEquals(
        1_700_000_000_000L,
        nodeB.findLink("corp", "sub-legacy").orElseThrow().linkedAtEpochMs());
    assertEquals("bob", nodeB.resolveLinkedUserName("corp", "bob@idp").orElseThrow());
    assertEquals(2, nodeB.linkCount());

    // Unlink everything, then a second import attempt must not resurrect the legacy links.
    assertTrue(nodeB.unlink("alice", "corp", "sub-legacy"));
    assertTrue(nodeB.unlink("bob", "corp", "bob@idp"));
    assertEquals(0, nodeB.linkCount());
    assertFalse(nodeA.importLegacyLinksIfNeeded(legacy));
    assertEquals(0, nodeA.linkCount());
    assertTrue(nodeA.findLink("corp", "sub-legacy").isEmpty());
  }

  @Test
  public void legacyImportWithNoValidLinksRecordsNoMarker() {
    PSSsoAccountLinkDao dao = newNode();
    assertFalse(dao.importLegacyLinksIfNeeded(List.of()));
    assertFalse(dao.importLegacyLinksIfNeeded(null));
    assertFalse(dao.isLegacyImportRecorded());
  }

  @Test
  public void legacyImportSkipsInsertWhenTableAlreadyHoldsLinksButRecordsMarker() {
    PSSsoAccountLinkDao dao = newNode();
    dao.link("corp", "OIDC", "sub-db", "alice");

    boolean recorded =
        dao.importLegacyLinksIfNeeded(
            List.of(new PSSsoLinkedIdentity("corp", "OIDC", "sub-legacy", "bob", 0L)));

    assertTrue(recorded);
    assertTrue(dao.isLegacyImportRecorded());
    assertEquals(1, dao.linkCount());
    assertEquals("alice", dao.resolveLinkedUserName("corp", "sub-db").orElseThrow());
    assertTrue(dao.findLink("corp", "sub-legacy").isEmpty());
  }

  @Test
  public void legacyImportRecordsMarkerWhenTableNonEmptyButLegacyPayloadEmpty() {
    PSSsoAccountLinkDao dao = newNode();
    dao.link("corp", "OIDC", "sub-db", "alice");
    assertFalse(dao.isLegacyImportRecorded());

    // DB already holds links and this node's legacy payload is empty: nothing left to
    // import, so the marker must still be recorded (#9966) — otherwise SSO_ACCOUNT_LINKS
    // readiness stays at pending-import WARN indefinitely.
    assertTrue(dao.importLegacyLinksIfNeeded(List.of()));
    assertTrue(dao.isLegacyImportRecorded());
    assertEquals(1, dao.linkCount());
    assertEquals("alice", dao.resolveLinkedUserName("corp", "sub-db").orElseThrow());

    // Idempotent: repeated calls (even with now-valid links) record nothing new and
    // never insert the legacy payload over the existing database links.
    assertFalse(dao.importLegacyLinksIfNeeded(List.of()));
    assertFalse(
        dao.importLegacyLinksIfNeeded(
            List.of(new PSSsoLinkedIdentity("corp", "OIDC", "sub-legacy", "bob", 0L))));
    assertTrue(dao.isLegacyImportRecorded());
    assertEquals(1, dao.linkCount());
    assertTrue(dao.findLink("corp", "sub-legacy").isEmpty());
  }

  @Test
  public void legacyImportRecordsMarkerWhenTableNonEmptyButLegacyPayloadHasNoValidLinks() {
    PSSsoAccountLinkDao dao = newNode();
    PSSsoAccountLinkDao otherNode = newNode();
    dao.link("corp", "OIDC", "sub-db", "alice");
    assertFalse(otherNode.isLegacyImportRecorded());

    // Every legacy entry is malformed, so validLinks() yields an empty list even though
    // the payload itself is non-empty.
    List<PSSsoLinkedIdentity> malformed =
        List.of(
            new PSSsoLinkedIdentity("../evil", "OIDC", "s", "alice", 0L),
            new PSSsoLinkedIdentity("corp", "LDAP", "s", "alice", 0L),
            new PSSsoLinkedIdentity("corp", "OIDC", "  ", "alice", 0L));

    assertTrue(dao.importLegacyLinksIfNeeded(malformed));
    assertTrue(otherNode.isLegacyImportRecorded());
    assertEquals(1, dao.linkCount());
    assertEquals("alice", dao.resolveLinkedUserName("corp", "sub-db").orElseThrow());
    assertTrue(dao.findLink("corp", "s").isEmpty());

    // A null payload on the same non-empty table is likewise a no-op after the marker.
    assertFalse(dao.importLegacyLinksIfNeeded(null));
    assertEquals(1, dao.linkCount());
  }
}
