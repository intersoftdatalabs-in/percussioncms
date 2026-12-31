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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.scim.ScimAdminConfig;
import com.percussion.services.auth.impl.PSScimStateStoreDao;
import com.percussion.services.auth.scim.IPSScimStateStore;
import com.percussion.testing.hermetic.PSHermeticH2SpringTestSupport;
import jakarta.persistence.EntityManagerFactory;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.Statement;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.orm.jpa.SharedEntityManagerCreator;
import org.springframework.transaction.PlatformTransactionManager;

/**
 * Hermetic H2 proof of database-backed SCIM persistence (#9705) through the real adaptor stores:
 * two store/adaptor instances over the same database model two cluster nodes. Token creation and
 * revocation, deactivations, and resource metadata are visible across nodes, and legacy
 * {@code rxconfig/Scim/*.json} files import exactly once into empty tables without losing hashes,
 * expiry, deactivation state, or metadata.
 */
@Tag("UnitTest")
class ScimDbPersistenceHermeticTest extends PSHermeticH2SpringTestSupport {

  private static final Instant NOW = Instant.parse("2026-12-31T12:00:00Z");

  @TempDir Path tempDir;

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

  @AfterEach
  void resetResolver() {
    ScimStateStoreResolver.resetForTest();
  }

  /** A fresh DAO over the shared H2 database models one cluster node. */
  private IPSScimStateStore newNode() {
    EntityManagerFactory emf = bean(EntityManagerFactory.class);
    PSScimStateStoreDao dao = new PSScimStateStoreDao();
    dao.setEntityManager(SharedEntityManagerCreator.createSharedEntityManager(emf));
    dao.setTransactionManager(bean(PlatformTransactionManager.class));
    return dao;
  }

  private static ScimConfigStore.Config configWithToken(String tokenId, String plaintext) {
    return new ScimConfigStore.Config(
        true,
        List.of(
            new ScimConfigStore.Token(
                tokenId,
                "Okta",
                List.of("users:read"),
                ScimConfigStore.sha256Hex(plaintext),
                NOW.toString(),
                null,
                null)));
  }

  @Test
  void tokenCreatedOnNodeAIsVisibleAndRevocableAcrossNodes() {
    ScimConfigStore nodeA = new ScimConfigStore(newNode());
    ScimConfigStore nodeB = new ScimConfigStore(newNode());

    nodeA.update(current -> configWithToken("tok-1", "secret-token-value"));
    ScimConfigStore.Config loadedOnB = nodeB.load();
    assertTrue(loadedOnB.enabled());
    assertEquals(1, loadedOnB.tokens().size());
    assertEquals("tok-1", loadedOnB.tokens().get(0).id());
    assertNotNull(nodeB.authenticate("secret-token-value", NOW));

    // lastUsedAt written on node A is visible on node B and throttled for 60s.
    nodeA.markUsed("tok-1", NOW);
    assertEquals(NOW.toString(), nodeB.load().tokens().get(0).lastUsedAt());
    nodeA.markUsed("tok-1", NOW.plusSeconds(5));
    assertEquals(NOW.toString(), nodeB.load().tokens().get(0).lastUsedAt());

    // Revoking on node B immediately rejects the token on node A and after "restart".
    nodeB.update(
        current ->
            new ScimConfigStore.Config(
                current.enabled(),
                current.tokens().stream().filter(t -> !"tok-1".equals(t.id())).toList()));
    assertNull(nodeA.authenticate("secret-token-value", NOW));
    assertTrue(nodeA.load().tokens().isEmpty());
    assertTrue(new ScimConfigStore(newNode()).load().tokens().isEmpty());
  }

  /**
   * {@code authenticateForRequest} (#9708) in DB mode must persist {@code lastUsedAt} through the
   * shared database store (visible on another node), never to a node-local JSON registry file
   * that no other node reads. Regression for the #9776 rebase onto the DB-backed store (#9772).
   */
  @Test
  void authenticateForRequestPersistsLastUsedAcrossNodesInDbMode() {
    ScimConfigStore nodeA = new ScimConfigStore(newNode());
    ScimConfigStore nodeB = new ScimConfigStore(newNode());

    nodeA.update(current -> configWithToken("tok-1", "secret-token-value"));

    ScimConfigStore.Token matched = nodeA.authenticateForRequest("secret-token-value", NOW);
    assertNotNull(matched);
    assertEquals("tok-1", matched.id());
    assertEquals(NOW.toString(), nodeB.load().tokens().get(0).lastUsedAt());

    // Throttled repeat authentication succeeds without rewriting the timestamp.
    assertNotNull(nodeA.authenticateForRequest("secret-token-value", NOW.plusSeconds(5)));
    assertEquals(NOW.toString(), nodeB.load().tokens().get(0).lastUsedAt());

    // Failed authentication writes nothing.
    assertNull(nodeA.authenticateForRequest("not-the-token", NOW.plusSeconds(3600)));
    assertEquals(NOW.toString(), nodeB.load().tokens().get(0).lastUsedAt());

    // A fresh store instance (another node / restart) authenticates against the same DB-backed
    // registry and its later last-used write is again visible cross-node.
    assertNotNull(
        new ScimConfigStore(newNode())
            .authenticateForRequest("secret-token-value", NOW.plusSeconds(3600)));
    assertEquals(
        NOW.plusSeconds(3600).toString(), nodeB.load().tokens().get(0).lastUsedAt());
  }

  @Test
  void deactivationWrittenOnNodeAIsVisibleThroughNodeBAdminAdaptor() {
    ScimDeactivationStore nodeADeactivations = new ScimDeactivationStore(newNode());
    ScimDeactivationStore nodeBDeactivations = new ScimDeactivationStore(newNode());
    ScimAdminAdaptor adminOnB =
        new ScimAdminAdaptor(
            new ScimConfigStore(newNode()),
            nodeBDeactivations,
            () -> true,
            () -> NOW);

    nodeADeactivations.markDeactivated("Alice");
    assertTrue(nodeBDeactivations.isDeactivated("ALICE"));
    assertEquals(Set.of("alice"), nodeADeactivations.deactivatedUserNames());
    assertEquals(1, adminOnB.listDeactivatedUsers().getCount());
    assertEquals("alice", adminOnB.listDeactivatedUsers().getUsers().get(0).getUserName());

    adminOnB.clearDeactivatedUser("ALICE");
    assertFalse(nodeADeactivations.isDeactivated("alice"));
    assertEquals(0, adminOnB.listDeactivatedUsers().getCount());
  }

  @Test
  void resourceMetadataIsSharedAcrossNodesWithTouchPreservingEnterpriseValues() {
    ScimResourceMetadataStore nodeA = new ScimResourceMetadataStore(newNode());
    ScimResourceMetadataStore nodeB = new ScimResourceMetadataStore(newNode());
    ScimResourceMetadataStore.Enterprise enterprise =
        new ScimResourceMetadataStore.Enterprise(
            "E-1", "CC-9", "Org", "Div", "Dept", "mgr-1", null, "Manager One");

    nodeA.recordUser("Alice", "ext-1", NOW, enterprise);
    nodeA.recordGroup("Editors", "grp-1", NOW);

    ScimResourceMetadataStore.Snapshot onB = nodeB.snapshot();
    ScimResourceMetadataStore.Entry alice = onB.user("alice");
    assertNotNull(alice);
    assertEquals("ext-1", alice.externalId());
    assertEquals(NOW, alice.lastModified());
    assertEquals(enterprise, alice.enterprise());
    assertEquals("grp-1", onB.group("EDITORS").externalId());

    Instant touched = NOW.plusSeconds(60);
    nodeB.touchUsers(List.of("ALICE", "bob"), touched);
    ScimResourceMetadataStore.Snapshot afterTouch = nodeA.snapshot();
    assertEquals("ext-1", afterTouch.user("alice").externalId());
    assertEquals(enterprise, afterTouch.user("alice").enterprise());
    assertEquals(touched, afterTouch.user("alice").lastModified());
    assertNotNull(afterTouch.user("bob"));
    assertNull(afterTouch.user("bob").externalId());

    nodeB.removeUser("alice");
    assertNull(nodeA.snapshot().user("alice"));
    assertNotNull(nodeA.snapshot().group("editors"));
  }

  @Test
  void legacyJsonRegistriesImportOnceIntoEmptyTablesWithoutResurrectingMutations()
      throws Exception {
    String legacyHash = ScimConfigStore.sha256Hex("legacy-token-1");
    String legacyPreviousHash = ScimConfigStore.sha256Hex("legacy-token-0");
    Files.writeString(
        tempDir.resolve(ScimConfigStore.REGISTRY_FILE_NAME),
        "{\"enabled\":true,"
            + "\"tokenHash\":\""
            + legacyHash
            + "\",\"tokenCreatedAt\":\"2026-01-01T00:00:00Z\","
            + "\"tokenExpiresAt\":\"2027-01-01T00:00:00Z\","
            + "\"previousTokenHash\":\""
            + legacyPreviousHash
            + "\",\"previousTokenExpiresAt\":\"2026-06-01T00:00:00Z\"}",
        StandardCharsets.UTF_8);
    Files.writeString(
        tempDir.resolve(ScimDeactivationStore.REGISTRY_FILE_NAME),
        "{\"deactivatedUserNames\":[\"Alice\",\"bob\"]}",
        StandardCharsets.UTF_8);
    Files.writeString(
        tempDir.resolve(ScimResourceMetadataStore.REGISTRY_FILE_NAME),
        "{\"users\":{\"alice\":{\"externalId\":\"ext-1\",\"lastModified\":\"2026-01-02T03:04:05Z\","
            + "\"enterpriseUser\":{\"employeeNumber\":\"E-1\",\"manager\":{\"value\":\"mgr-1\"}}}},"
            + "\"groups\":{\"editors\":{\"externalId\":\"grp-1\"}}}",
        StandardCharsets.UTF_8);

    IPSScimStateStore daoA = newNode();
    assertTrue(ScimLegacyMigration.importFrom(daoA, tempDir));

    ScimConfigStore configOnB = new ScimConfigStore(newNode());
    ScimDeactivationStore deactivationsOnB = new ScimDeactivationStore(newNode());
    ScimResourceMetadataStore metadataOnB = new ScimResourceMetadataStore(newNode());

    ScimConfigStore.Config config = configOnB.load();
    assertTrue(config.enabled());
    assertEquals(2, config.tokens().size());
    ScimConfigStore.Token primary =
        config.tokens().stream().filter(t -> "legacy".equals(t.id())).findFirst().orElseThrow();
    assertEquals(legacyHash, primary.hashHex());
    assertEquals("2027-01-01T00:00:00Z", primary.expiresAt());
    assertEquals(com.percussion.rest.scim.ScimScopes.ALL, primary.scopes());
    // The legacy previous overlap token survives only because it carried an explicit expiry.
    ScimConfigStore.Token previous =
        config.tokens().stream()
            .filter(t -> "legacy-previous".equals(t.id()))
            .findFirst()
            .orElseThrow();
    assertEquals(legacyPreviousHash, previous.hashHex());
    assertEquals("2026-06-01T00:00:00Z", previous.expiresAt());
    // The plaintext is not stored anywhere; only its hash authenticates.
    assertNotNull(configOnB.authenticate("legacy-token-1", NOW));
    assertNull(configOnB.authenticate("legacy-token-1", Instant.parse("2027-02-01T00:00:00Z")));

    assertEquals(Set.of("alice", "bob"), deactivationsOnB.deactivatedUserNames());
    ScimResourceMetadataStore.Snapshot metadata = metadataOnB.snapshot();
    assertEquals("ext-1", metadata.user("alice").externalId());
    assertEquals(
        Instant.parse("2026-01-02T03:04:05Z"), metadata.user("alice").lastModified());
    assertEquals("E-1", metadata.user("alice").enterprise().employeeNumber());
    assertEquals("mgr-1", metadata.user("alice").enterprise().managerValue());
    assertEquals("grp-1", metadata.group("editors").externalId());

    // Mutations after import must survive a second import attempt on another node.
    configOnB.update(
        current ->
            new ScimConfigStore.Config(
                false,
                current.tokens().stream().filter(t -> !"legacy".equals(t.id())).toList()));
    deactivationsOnB.clearDeactivated("alice");
    metadataOnB.removeUser("alice");
    ScimConfigStore configAfterMutation = new ScimConfigStore(newNode());
    assertEquals(1, configAfterMutation.load().tokens().size());

    assertFalse(ScimLegacyMigration.importFrom(newNode(), tempDir));
    ScimConfigStore.Config finalConfig = new ScimConfigStore(newNode()).load();
    assertFalse(finalConfig.enabled());
    assertEquals(1, finalConfig.tokens().size());
    assertFalse(new ScimDeactivationStore(newNode()).isDeactivated("alice"));
    assertNull(new ScimResourceMetadataStore(newNode()).snapshot().user("alice"));
  }

  @Test
  void adminConfigReadsDatabaseBackedConfigAcrossNodes() {
    ScimAdminAdaptor adminOnA =
        new ScimAdminAdaptor(
            new ScimConfigStore(newNode()), new ScimDeactivationStore(newNode()), () -> true, () -> NOW);
    adminOnA.setEnabled(true);
    ScimAdminAdaptor adminOnB =
        new ScimAdminAdaptor(
            new ScimConfigStore(newNode()), new ScimDeactivationStore(newNode()), () -> true, () -> NOW);
    ScimAdminConfig onB = adminOnB.getConfig();
    assertTrue(onB.isEnabled());
  }
}
