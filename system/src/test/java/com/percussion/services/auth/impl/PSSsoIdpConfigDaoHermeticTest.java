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

import com.percussion.services.auth.data.PSSsoIdpConfig;
import com.percussion.services.auth.data.PSSsoIdpConfigImport;
import com.percussion.services.auth.data.PSSsoIdpConfigState;
import com.percussion.testing.hermetic.PSHermeticH2SpringTestSupport;
import jakarta.persistence.EntityManagerFactory;
import java.sql.Connection;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.CyclicBarrier;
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
 * Hermetic H2 proof of the database-backed SSO IdP configuration store (#9798): two DAO instances
 * over one database model two cluster nodes. Providers written on node A resolve on node B and
 * after a fresh DAO ("restart"), per-provider edits do not clobber each other, deletions apply
 * cluster-wide, and the legacy registry imports once into an empty table without overwriting
 * database edits or resurrecting deleted providers.
 */
public class PSSsoIdpConfigDaoHermeticTest extends PSHermeticH2SpringTestSupport {

  @BeforeEach
  void clearIdpTables() throws Exception {
    DataSource dataSource = bean(DataSource.class);
    try (Connection connection = dataSource.getConnection();
        Statement statement = connection.createStatement()) {
      statement.executeUpdate("DELETE FROM PSX_SSO_IDP_CONFIG");
      statement.executeUpdate("DELETE FROM PSX_SSO_IDP_CONFIG_IMPORT");
      // The state row is the pristine-vs-used witness for the legacy import guard, so a
      // pristine database simulation must clear it too (versions are always read back
      // dynamically, never asserted absolutely).
      statement.executeUpdate("DELETE FROM PSX_SSO_IDP_CONFIG_STATE");
    }
  }

  private PSSsoIdpConfigDao newNode() {
    EntityManagerFactory emf = bean(EntityManagerFactory.class);
    PSSsoIdpConfigDao dao = new PSSsoIdpConfigDao();
    dao.setEntityManager(SharedEntityManagerCreator.createSharedEntityManager(emf));
    dao.setTransactionManager(bean(PlatformTransactionManager.class));
    return dao;
  }

  private static String providerJson(String id, String displayName, String encryptedSecret) {
    return "{\"displayName\":\"" + displayName + "\",\"type\":\"OIDC\",\"enabled\":true,"
        + "\"encryptedClientSecret\":\"" + encryptedSecret + "\"}";
  }

  @Test
  public void entitiesAreMappedByHermeticPersistenceUnit() {
    EntityManagerFactory emf = bean(EntityManagerFactory.class);
    assertNotNull(emf.getMetamodel().entity(PSSsoIdpConfig.class));
    assertNotNull(emf.getMetamodel().entity(PSSsoIdpConfigImport.class));
    assertNotNull(emf.getMetamodel().entity(PSSsoIdpConfigState.class));
  }

  private static Map<String, String> providers(PSSsoIdpConfigDao dao) {
    return dao.loadSnapshot().providers();
  }

  @Test
  public void providerWrittenOnNodeAResolvesOnNodeBAndAfterRestart() {
    PSSsoIdpConfigDao nodeA = newNode();
    PSSsoIdpConfigDao nodeB = newNode();

    nodeA.saveProvider("okta", providerJson("okta", "Okta", "ENC:secret-a"));

    assertEquals(1, nodeB.providerCount());
    assertEquals(
        providerJson("okta", "Okta", "ENC:secret-a"), providers(nodeB).get("okta"));
    assertEquals(
        providerJson("okta", "Okta", "ENC:secret-a"),
        providers(newNode()).get("okta"));

    // Updating on node B is visible on node A and after restart.
    nodeB.saveProvider("okta", providerJson("okta", "Okta Renamed", "ENC:secret-b"));
    assertEquals(
        providerJson("okta", "Okta Renamed", "ENC:secret-b"),
        providers(nodeA).get("okta"));

    // Deleting on node A is visible cluster-wide.
    assertTrue(nodeA.deleteProvider("okta"));
    assertEquals(0, nodeB.providerCount());
    assertTrue(providers(nodeB).isEmpty());
    assertFalse(nodeA.deleteProvider("okta"));
  }

  @Test
  public void replaceProvidersReplacesTheWholeSnapshotInOneCall() {
    PSSsoIdpConfigDao dao = newNode();
    dao.saveProvider("okta", providerJson("okta", "Okta", "ENC:a"));
    dao.saveProvider("adfs", providerJson("adfs", "ADFS", "ENC:b"));

    Map<String, String> next = new LinkedHashMap<>();
    next.put("okta", providerJson("okta", "Okta v2", "ENC:c"));
    next.put("azure", providerJson("azure", "Azure", "ENC:d"));
    assertTrue(dao.replaceProvidersIfVersion(dao.loadSnapshot().version(), next));

    Map<String, String> stored = providers(dao);
    assertEquals(2, stored.size());
    assertEquals(providerJson("okta", "Okta v2", "ENC:c"), stored.get("okta"));
    assertEquals(providerJson("azure", "Azure", "ENC:d"), stored.get("azure"));
    assertFalse(stored.containsKey("adfs"));

    // Invalid ids in a snapshot are skipped, not persisted.
    assertTrue(
        dao.replaceProvidersIfVersion(dao.loadSnapshot().version(), Map.of("../evil", "{}")));
    assertEquals(0, dao.providerCount());
  }

  @Test
  public void perProviderEditsOnTwoNodesDoNotClobberEachOther() {
    PSSsoIdpConfigDao nodeA = newNode();
    PSSsoIdpConfigDao nodeB = newNode();

    nodeA.saveProvider("okta", providerJson("okta", "Okta", "ENC:a"));
    nodeB.saveProvider("adfs", providerJson("adfs", "ADFS", "ENC:b"));

    Map<String, String> onA = providers(nodeA);
    assertEquals(2, onA.size());
    assertTrue(onA.containsKey("okta"));
    assertTrue(onA.containsKey("adfs"));
  }

  @Test
  public void legacyImportRunsOnceIntoEmptyTableAndNeverResurrectsDeletes() {
    PSSsoIdpConfigDao nodeA = newNode();
    PSSsoIdpConfigDao nodeB = newNode();
    assertFalse(nodeA.isLegacyImportRecorded());

    Map<String, String> legacy = new LinkedHashMap<>();
    legacy.put("okta", providerJson("okta", "Okta", "ENC:legacy-okta"));
    legacy.put("adfs", providerJson("adfs", "ADFS", "ENC:legacy-adfs"));
    legacy.put("../evil", providerJson("evil", "Evil", "ENC:evil"));

    assertTrue(nodeA.importLegacyIfNeeded(legacy));
    assertTrue(nodeB.isLegacyImportRecorded());
    assertEquals(2, nodeB.providerCount());
    assertEquals(providerJson("okta", "Okta", "ENC:legacy-okta"), providers(nodeB).get("okta"));
    assertFalse(providers(nodeB).containsKey("../evil"));

    // Delete the imported providers, then a second import attempt must not resurrect them.
    assertTrue(nodeB.deleteProvider("okta"));
    assertTrue(nodeB.deleteProvider("adfs"));
    assertEquals(0, nodeB.providerCount());
    assertFalse(nodeA.importLegacyIfNeeded(legacy));
    assertEquals(0, nodeA.providerCount());
  }

  @Test
  public void legacyImportDoesNotResurrectProvidersCreatedAndDeletedInDatabaseOnly() {
    // Regression (#9825 review): a node with no legacy file creates providers in the database
    // and deletes them all again, so the table ends empty with no import marker. A second node
    // still holding a stale idp-configs.json must not resurrect those providers on import; the
    // state-version row (not the provider count) is the pristine-vs-used witness.
    PSSsoIdpConfigDao nodeWithoutLegacyFile = newNode();
    PSSsoIdpConfigDao nodeWithStaleLegacyFile = newNode();

    nodeWithoutLegacyFile.saveProvider(
        "okta", providerJson("okta", "Database Only", "ENC:db-only"));
    assertTrue(nodeWithoutLegacyFile.deleteProvider("okta"));
    assertEquals(0, nodeWithoutLegacyFile.providerCount());
    assertFalse(
        nodeWithoutLegacyFile.isLegacyImportRecorded(),
        "database-only use records no import marker");
    assertTrue(
        nodeWithoutLegacyFile.loadSnapshot().version() > 0,
        "database-only use still bumps the state version");

    Map<String, String> staleLegacy = new LinkedHashMap<>();
    staleLegacy.put("okta", providerJson("okta", "Stale File", "ENC:stale-okta"));
    staleLegacy.put("adfs", providerJson("adfs", "Stale File", "ENC:stale-adfs"));

    assertTrue(
        nodeWithStaleLegacyFile.importLegacyIfNeeded(staleLegacy),
        "the import attempt records the marker instead of importing");
    assertTrue(nodeWithStaleLegacyFile.isLegacyImportRecorded());
    assertEquals(0, nodeWithStaleLegacyFile.providerCount());
    assertTrue(providers(nodeWithStaleLegacyFile).isEmpty());
    assertFalse(nodeWithStaleLegacyFile.importLegacyIfNeeded(staleLegacy));
    assertEquals(0, nodeWithStaleLegacyFile.providerCount());
  }

  @Test
  public void legacyImportWithNoUsableProvidersRecordsMarkerWhenSourceIsPresent() {
    // The resolver only calls the import when the legacy file exists; an empty/unsafe-only
    // legacy registry still records the marker so readiness passes and mutations unblock.
    PSSsoIdpConfigDao dao = newNode();
    assertTrue(dao.importLegacyIfNeeded(Map.of()));
    assertTrue(dao.isLegacyImportRecorded());
    assertEquals(0, dao.providerCount());
    assertFalse(dao.importLegacyIfNeeded(null));
  }

  @Test
  public void staleVersionWriteIsRejectedWithoutRevertingConcurrentEdit() {
    PSSsoIdpConfigDao nodeA = newNode();
    PSSsoIdpConfigDao nodeB = newNode();
    nodeA.saveProvider("okta", providerJson("okta", "Okta", "ENC:a"));
    long staleVersion = nodeA.loadSnapshot().version();

    nodeB.saveProvider("adfs", providerJson("adfs", "ADFS", "ENC:b"));
    assertFalse(
        nodeA.replaceProvidersIfVersion(
            staleVersion, Map.of("okta", providerJson("okta", "Okta v2", "ENC:c"))));

    Map<String, String> stored = providers(nodeA);
    assertEquals(2, stored.size());
    assertEquals(providerJson("okta", "Okta", "ENC:a"), stored.get("okta"));
    assertEquals(providerJson("adfs", "ADFS", "ENC:b"), stored.get("adfs"));
  }

  @Test
  public void overlappingReplaceProvidersWithSameVersionOnlyOneWriterWins() throws Exception {
    // Two cluster nodes snapshot the same version and replace concurrently. The
    // state-row pessimistic lock must serialize the check-and-set so exactly one
    // writer succeeds and the loser's snapshot never overwrites the winner's
    // providers (lost update instead of HTTP 409 was the pre-fix bug, #9825).
    PSSsoIdpConfigDao nodeA = newNode();
    nodeA.saveProvider("okta", providerJson("okta", "Okta", "ENC:a"));
    long version = nodeA.loadSnapshot().version();

    Map<String, String> fromA = new LinkedHashMap<>();
    fromA.put("okta", providerJson("okta", "Okta from A", "ENC:a2"));
    fromA.put("adfs", providerJson("adfs", "ADFS from A", "ENC:a3"));
    Map<String, String> fromB = Map.of("okta", providerJson("okta", "Okta from B", "ENC:b2"));

    CyclicBarrier startTogether = new CyclicBarrier(2);
    ExecutorService writers = Executors.newFixedThreadPool(2);
    try {
      Future<Boolean> writeA =
          writers.submit(
              () -> {
                startTogether.await(10, TimeUnit.SECONDS);
                return newNode().replaceProvidersIfVersion(version, fromA);
              });
      Future<Boolean> writeB =
          writers.submit(
              () -> {
                startTogether.await(10, TimeUnit.SECONDS);
                return newNode().replaceProvidersIfVersion(version, fromB);
              });

      boolean aWon = writeA.get(30, TimeUnit.SECONDS);
      boolean bWon = writeB.get(30, TimeUnit.SECONDS);
      assertTrue(aWon ^ bWon, "exactly one overlapping writer must win the version check");

      assertEquals(aWon ? fromA : fromB, providers(newNode()));
    } finally {
      writers.shutdownNow();
    }
  }

  @Test
  public void legacyImportDoesNotOverwriteExistingDatabaseProviders() {
    PSSsoIdpConfigDao dao = newNode();
    dao.saveProvider("okta", providerJson("okta", "Database Edit", "ENC:db-edit"));

    boolean recorded =
        dao.importLegacyIfNeeded(
            Map.of("okta", providerJson("okta", "Stale File", "ENC:stale-file")));

    assertTrue(recorded);
    assertTrue(dao.isLegacyImportRecorded());
    assertEquals(1, dao.providerCount());
    assertEquals(
        providerJson("okta", "Database Edit", "ENC:db-edit"), providers(dao).get("okta"));
  }
}
