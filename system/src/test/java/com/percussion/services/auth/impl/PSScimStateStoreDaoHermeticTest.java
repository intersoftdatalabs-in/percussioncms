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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.auth.data.PSScimConfig;
import com.percussion.services.auth.data.PSScimDeactivatedUser;
import com.percussion.services.auth.data.PSScimLegacyImport;
import com.percussion.services.auth.data.PSScimResourceMetadata;
import com.percussion.services.auth.data.PSScimToken;
import com.percussion.services.auth.scim.IPSScimStateStore.PSScimLegacyConfig;
import com.percussion.services.auth.scim.IPSScimStateStore.PSScimLegacyData;
import com.percussion.services.auth.scim.PSScimConfigState;
import com.percussion.services.auth.scim.PSScimEnterprise;
import com.percussion.services.auth.scim.PSScimMetadataEntry;
import com.percussion.services.auth.scim.PSScimMetadataSnapshot;
import com.percussion.services.auth.scim.PSScimTokenRecord;
import com.percussion.testing.hermetic.PSHermeticH2SpringTestSupport;
import jakarta.persistence.EntityManagerFactory;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.sql.Connection;
import java.sql.Statement;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.orm.jpa.SharedEntityManagerCreator;
import org.springframework.transaction.PlatformTransactionManager;

/**
 * Hermetic H2 proof of the database-backed SCIM state store (#9705): two DAO instances over one
 * database model two cluster nodes. Tokens/config updates use optimistic versioning so a stale
 * writer is rejected instead of losing a concurrent create/revoke; deactivations and resource
 * metadata written on node A are immediately visible on node B and after a fresh DAO ("restart");
 * the legacy JSON import runs once into empty tables and never resurrects later mutations.
 */
public class PSScimStateStoreDaoHermeticTest extends PSHermeticH2SpringTestSupport {

  private static final Instant NOW = Instant.parse("2026-12-31T12:00:00Z");

  @BeforeEach
  void clearScimTables() throws Exception {
    DataSource dataSource = bean(DataSource.class);
    try (Connection connection = dataSource.getConnection();
        Statement statement = connection.createStatement()) {
      statement.executeUpdate("DELETE FROM PSX_SCIM_TOKEN");
      statement.executeUpdate("DELETE FROM PSX_SCIM_CONFIG");
      statement.executeUpdate("DELETE FROM PSX_SCIM_DEACTIVATED_USER");
      statement.executeUpdate("DELETE FROM PSX_SCIM_RESOURCE_METADATA");
      statement.executeUpdate("DELETE FROM PSX_SCIM_LEGACY_IMPORT");
    }
  }

  private PSScimStateStoreDao newNode() {
    EntityManagerFactory emf = bean(EntityManagerFactory.class);
    PSScimStateStoreDao dao = new PSScimStateStoreDao();
    dao.setEntityManager(SharedEntityManagerCreator.createSharedEntityManager(emf));
    dao.setTransactionManager(bean(PlatformTransactionManager.class));
    return dao;
  }

  private static PSScimTokenRecord token(String id, String name, String hash, String expiresAt) {
    return new PSScimTokenRecord(
        id, name, List.of("users:read"), hash, "2026-01-01T00:00:00Z", expiresAt, null);
  }

  private static String unique(String prefix) {
    String value = prefix + UUID.randomUUID().toString().replace("-", "");
    return value.substring(0, Math.min(48, value.length()));
  }

  @Test
  public void entitiesAreMappedByHermeticPersistenceUnit() {
    EntityManagerFactory emf = bean(EntityManagerFactory.class);
    assertNotNull(emf.getMetamodel().entity(PSScimConfig.class));
    assertNotNull(emf.getMetamodel().entity(PSScimToken.class));
    assertNotNull(emf.getMetamodel().entity(PSScimDeactivatedUser.class));
    assertNotNull(emf.getMetamodel().entity(PSScimResourceMetadata.class));
    assertNotNull(emf.getMetamodel().entity(PSScimLegacyImport.class));
  }

  @Test
  public void emptyStoreReadsDisabledWithVersionZero() {
    PSScimConfigState state = newNode().loadConfig();
    assertFalse(state.enabled());
    assertTrue(state.tokens().isEmpty());
    assertEquals(0L, state.version());
  }

  @Test
  public void configSavedOnNodeAIsVisibleOnNodeBAndAfterRestart() {
    PSScimStateStoreDao nodeA = newNode();
    PSScimStateStoreDao nodeB = newNode();
    String hash = "a".repeat(64);
    assertTrue(
        nodeA.saveConfigIfVersion(
            0L, true, List.of(token("tok-a", "Okta", hash, "2027-01-01T00:00:00Z"))));

    PSScimConfigState seenByB = nodeB.loadConfig();
    assertTrue(seenByB.enabled());
    assertEquals(1, seenByB.tokens().size());
    assertEquals("tok-a", seenByB.tokens().get(0).id());
    assertEquals(hash, seenByB.tokens().get(0).hashHex());
    assertEquals("2027-01-01T00:00:00Z", seenByB.tokens().get(0).expiresAt());
    assertEquals(List.of("users:read"), seenByB.tokens().get(0).scopes());

    // "Restart": a brand-new DAO with no JVM state still sees the persisted configuration.
    PSScimConfigState afterRestart = newNode().loadConfig();
    assertTrue(afterRestart.enabled());
    assertEquals(1, afterRestart.tokens().size());
    assertEquals(seenByB.version(), afterRestart.version());
  }

  @Test
  public void staleConfigWriteIsRejectedSoConcurrentMutationsAreNotLost() {
    PSScimStateStoreDao nodeA = newNode();
    PSScimStateStoreDao nodeB = newNode();
    long initial = nodeA.loadConfig().version();
    assertTrue(nodeA.saveConfigIfVersion(initial, true, List.of(token("tok-1", "One", "1".repeat(64), null))));
    long afterFirst = nodeA.loadConfig().version();

    // Node B read the same initial version: its write must be rejected, not overwrite node A.
    assertFalse(nodeB.saveConfigIfVersion(initial, false, List.of()));

    // After re-reading the current version, node B's mutation (add second token) succeeds and
    // preserves node A's token (retry loop used by the store adaptors).
    PSScimConfigState current = nodeB.loadConfig();
    assertEquals(afterFirst, current.version());
    List<PSScimTokenRecord> merged = new ArrayList<>(current.tokens());
    merged.add(token("tok-2", "Two", "2".repeat(64), null));
    assertTrue(nodeB.saveConfigIfVersion(current.version(), current.enabled(), merged));

    PSScimConfigState finalState = nodeA.loadConfig();
    assertEquals(2, finalState.tokens().size());
    assertEquals("tok-1", finalState.tokens().get(0).id());
    assertEquals("tok-2", finalState.tokens().get(1).id());
    assertTrue(finalState.enabled());
  }

  @Test
  public void concurrentTokenCreatesBothSurviveOptimisticRetries() throws Exception {
    PSScimStateStoreDao setup = newNode();
    assertTrue(setup.saveConfigIfVersion(0L, true, List.of()));
    ExecutorService pool = Executors.newFixedThreadPool(2);
    CountDownLatch start = new CountDownLatch(1);
    try {
      Future<String> first =
          pool.submit(
              () -> {
                start.await(10, TimeUnit.SECONDS);
                return addTokenWithRetry("concurrent-a");
              });
      Future<String> second =
          pool.submit(
              () -> {
                start.await(10, TimeUnit.SECONDS);
                return addTokenWithRetry("concurrent-b");
              });
      start.countDown();
      assertEquals("concurrent-a", first.get(30, TimeUnit.SECONDS));
      assertEquals("concurrent-b", second.get(30, TimeUnit.SECONDS));
    } finally {
      pool.shutdownNow();
    }
    PSScimConfigState state = newNode().loadConfig();
    Set<String> ids = new java.util.HashSet<>();
    for (PSScimTokenRecord record : state.tokens()) {
      ids.add(record.id());
    }
    assertTrue(ids.contains("concurrent-a"), ids.toString());
    assertTrue(ids.contains("concurrent-b"), ids.toString());
  }

  private String addTokenWithRetry(String tokenId) {
    PSScimStateStoreDao dao = newNode();
    for (int attempt = 0; attempt < 20; attempt++) {
      PSScimConfigState current = dao.loadConfig();
      List<PSScimTokenRecord> tokens = new ArrayList<>(current.tokens());
      boolean present = false;
      for (PSScimTokenRecord record : tokens) {
        if (tokenId.equals(record.id())) {
          present = true;
        }
      }
      if (!present) {
        tokens.add(token(tokenId, tokenId, "f".repeat(64), null));
      }
      if (dao.saveConfigIfVersion(current.version(), current.enabled(), tokens)) {
        return tokenId;
      }
    }
    throw new IllegalStateException("config update did not converge for " + tokenId);
  }

  @Test
  public void deactivationWrittenOnNodeAIsVisibleOnNodeBAndClearRemovesIt() {
    PSScimStateStoreDao nodeA = newNode();
    PSScimStateStoreDao nodeB = newNode();
    String user = unique("User-");

    nodeA.markDeactivated(user.toUpperCase());
    // Marking again (another node, another call) is idempotent.
    nodeB.markDeactivated(user);
    assertTrue(nodeB.deactivatedUserNames().contains(user.toLowerCase()));
    assertTrue(newNode().deactivatedUserNames().contains(user.toLowerCase()));
    assertEquals(1, nodeB.deactivatedUserNames().stream().filter(user.toLowerCase()::equals).count());

    assertTrue(nodeB.clearDeactivated(user.toUpperCase()));
    assertFalse(nodeA.deactivatedUserNames().contains(user.toLowerCase()));
    assertFalse(nodeA.clearDeactivated(user));
    assertFalse(nodeA.clearDeactivated("   "));
    assertFalse(nodeA.clearDeactivated(null));
    // Blank deactivation is a no-op (never persisted as an empty key).
    nodeA.markDeactivated("  ");
  }

  @Test
  public void metadataWrittenOnNodeAIsVisibleOnNodeBWithTouchAndRemove() {
    PSScimStateStoreDao nodeA = newNode();
    PSScimStateStoreDao nodeB = newNode();
    PSScimEnterprise enterprise =
        new PSScimEnterprise("E-1", "CC-9", "Org", "Div", "Dept", "mgr-1", null, "Manager One");

    nodeA.putMetadata(
        "USER",
        "Alice",
        new PSScimMetadataEntry("ext-1", NOW, enterprise));
    PSScimMetadataSnapshot fromB = nodeB.loadMetadata();
    PSScimMetadataEntry alice = fromB.users().get("alice");
    assertNotNull(alice);
    assertEquals("ext-1", alice.externalId());
    assertEquals(NOW, alice.lastModified());
    assertEquals(enterprise, alice.enterprise());
    assertNull(fromB.users().get("bob"));

    // touch preserves externalId/enterprise and refreshes only lastModified; a new key is created.
    Instant touchedAt = NOW.plusSeconds(600);
    nodeB.touchMetadata("USER", List.of("ALICE", "bob"), touchedAt);
    PSScimMetadataSnapshot afterTouch = nodeA.loadMetadata();
    assertEquals("ext-1", afterTouch.users().get("alice").externalId());
    assertEquals(enterprise, afterTouch.users().get("alice").enterprise());
    assertEquals(touchedAt, afterTouch.users().get("alice").lastModified());
    assertNotNull(afterTouch.users().get("bob"));
    assertNull(afterTouch.users().get("bob").externalId());
    assertEquals(touchedAt, afterTouch.users().get("bob").lastModified());

    // Groups are a separate key space.
    nodeA.putMetadata("GROUP", "Editors", new PSScimMetadataEntry("grp-1", NOW));
    assertEquals("grp-1", newNode().loadMetadata().groups().get("editors").externalId());
    assertNull(newNode().loadMetadata().users().get("editors"));

    nodeB.removeMetadata("USER", "ALICE");
    assertNull(nodeA.loadMetadata().users().get("alice"));
    assertEquals("grp-1", nodeA.loadMetadata().groups().get("editors").externalId());
  }

  @Test
  public void legacyImportRunsOnceIntoEmptyTablesAndNeverResurrectsMutations() {
    PSScimStateStoreDao nodeA = newNode();
    PSScimStateStoreDao nodeB = newNode();
    assertFalse(nodeA.isLegacyImportRecorded());

    String hash = "b".repeat(64);
    PSScimMetadataEntry userEntry =
        new PSScimMetadataEntry(
            "legacy-ext", NOW, new PSScimEnterprise("E-2", null, null, null, null, null, null, null));
    PSScimLegacyData legacy =
        new PSScimLegacyData(
            new PSScimLegacyConfig(
                true, List.of(token("legacy", "Legacy token", hash, "2027-01-01T00:00:00Z"))),
            Set.of("carol"),
            Map.of("alice", userEntry),
            Map.of("editors", new PSScimMetadataEntry("grp-ext", NOW)));

    assertTrue(nodeA.importLegacyIfNeeded(legacy));
    assertTrue(nodeA.isLegacyImportRecorded());
    assertTrue(nodeB.isLegacyImportRecorded());

    PSScimConfigState config = nodeB.loadConfig();
    assertTrue(config.enabled());
    assertEquals(1, config.tokens().size());
    assertEquals(hash, config.tokens().get(0).hashHex());
    assertEquals("2027-01-01T00:00:00Z", config.tokens().get(0).expiresAt());
    assertTrue(nodeB.deactivatedUserNames().contains("carol"));
    PSScimMetadataSnapshot metadata = nodeB.loadMetadata();
    assertEquals("legacy-ext", metadata.users().get("alice").externalId());
    assertEquals("E-2", metadata.users().get("alice").enterprise().employeeNumber());
    assertEquals("grp-ext", metadata.groups().get("editors").externalId());

    // Mutations after import (revoke token, reactivate user, delete metadata) must not be undone
    // by a second import attempt on another node.
    assertTrue(
        nodeB.saveConfigIfVersion(config.version(), false, List.of()));
    assertTrue(nodeB.clearDeactivated("carol"));
    nodeB.removeMetadata("USER", "alice");

    assertFalse(nodeA.importLegacyIfNeeded(legacy));
    PSScimConfigState after = nodeA.loadConfig();
    assertFalse(after.enabled());
    assertTrue(after.tokens().isEmpty());
    assertFalse(nodeA.deactivatedUserNames().contains("carol"));
    assertNull(nodeA.loadMetadata().users().get("alice"));
  }

  @Test
  public void legacyImportCollapsesDuplicateNormalizedMetadataKeysWithoutRollingBack() {
    PSScimStateStoreDao dao = newNode();
    java.util.Map<String, PSScimMetadataEntry> legacyUsers = new java.util.LinkedHashMap<>();
    legacyUsers.put("Alice", new PSScimMetadataEntry("first", NOW));
    legacyUsers.put("alice", new PSScimMetadataEntry("second", NOW));
    PSScimLegacyData legacy =
        new PSScimLegacyData(
            new PSScimLegacyConfig(true, List.of(token("legacy", "Legacy", "c".repeat(64), null))),
            Set.of("carol"),
            legacyUsers,
            Map.of());

    // The colliding keys must not fail the import (and roll back config/deactivation/marker).
    assertTrue(dao.importLegacyIfNeeded(legacy));
    assertTrue(dao.isLegacyImportRecorded());
    assertEquals(1, dao.loadConfig().tokens().size());
    assertTrue(dao.deactivatedUserNames().contains("carol"));
    PSScimMetadataSnapshot metadata = dao.loadMetadata();
    assertEquals(1, metadata.users().size());
    assertEquals("first", metadata.users().get("alice").externalId());
  }

  @Test
  public void legacyImportSkipsRegistriesWhoseTablesAreNotEmpty() {
    PSScimStateStoreDao dao = newNode();
    // Pre-existing deactivated user: the legacy deactivation import must not duplicate or overwrite.
    dao.markDeactivated("existing");
    PSScimLegacyData legacy =
        new PSScimLegacyData(
            new PSScimLegacyConfig(false, List.of()),
            Set.of("from-legacy"),
            Map.of("alice", new PSScimMetadataEntry("ext", NOW)),
            Map.of());
    assertTrue(dao.importLegacyIfNeeded(legacy));
    // Deactivated table was non-empty: only the pre-existing row remains.
    assertEquals(Set.of("existing"), dao.deactivatedUserNames());
    // Metadata table was empty: the legacy entry was imported.
    assertEquals("ext", dao.loadMetadata().users().get("alice").externalId());
    // Config document was imported (table was empty) as disabled with no tokens.
    assertFalse(dao.loadConfig().enabled());
    assertTrue(dao.loadConfig().version() >= 1L);
  }
}
