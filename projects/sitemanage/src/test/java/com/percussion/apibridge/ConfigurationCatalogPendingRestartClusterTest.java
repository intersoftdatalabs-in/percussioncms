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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.configcatalog.ConfigurationCatalogAuditEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogAuditPage;
import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogPendingRestartClearRequest;
import com.percussion.rest.configcatalog.ConfigurationCatalogPendingRestartClearResult;
import com.percussion.rest.configcatalog.ConfigurationCatalogPendingRestartEntry;
import jakarta.ws.rs.WebApplicationException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Pending-restart cluster inspection and orphaned entry clearing (#9704): durable records carry
 * their owning node id, are visible across cluster nodes sharing the rxconfig directory, and
 * Admins can clear them by explicit key or by node id with a metadata-only CLEAR audit record
 * while Designers receive 403. Runs entirely against {@code @TempDir}.
 */
@Tag("UnitTest")
class ConfigurationCatalogPendingRestartClusterTest {

  private static final Instant BOOT_T0 = Instant.parse("2026-01-01T09:00:00Z");
  private static final Instant EDIT_T1 = Instant.parse("2026-01-01T10:00:00Z");
  private static final Instant RESTART_T2 = Instant.parse("2026-01-01T11:00:00Z");
  private static final String SECRET = "cluster-test-mail-secret";
  private static final String NODE_A = "node-a";
  private static final String NODE_B = "node-b";

  @TempDir Path tempDir;

  private Path propsPath;
  private Path xmlPath;
  private Map<String, String> propsMap;
  private List<ConfigurationCatalogAdaptor.ConfigurationChangeAudit> audits;

  @BeforeEach
  void setUp() throws Exception {
    propsPath = tempDir.resolve("server.properties");
    Files.writeString(
        propsPath,
        String.join(
            "\n",
            "# test fixture",
            "bindPort=9992",
            "responseCloseDelay=10",
            "auth.mail.password=" + SECRET,
            "screenshotCommandLine=",
            ""),
        StandardCharsets.UTF_8);
    xmlPath = tempDir.resolve("config.xml");
    Files.writeString(
        xmlPath,
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<PSXServerConfiguration serverType=\"Both\" installType=\"master\">"
            + "<requestRoot>Rhythmyx</requestRoot>"
            + "</PSXServerConfiguration>\n",
        StandardCharsets.UTF_8);
    propsMap = new HashMap<>();
    propsMap.put("bindPort", "9992");
    propsMap.put("responseCloseDelay", "10");
    propsMap.put("auth.mail.password", SECRET);
    propsMap.put("screenshotCommandLine", "");
    audits = new ArrayList<>();
  }

  private Path sidecar() {
    return tempDir.resolve(ConfigurationCatalogPendingRestartStore.FILE_NAME);
  }

  private ConfigurationCatalogAdaptor adaptor(
      Instant boot, String nodeId, Instant editClock, boolean admin) {
    return new ConfigurationCatalogAdaptor(
        () -> true,
        () -> admin,
        propsMap::get,
        Map::of,
        () -> propsPath,
        () -> xmlPath,
        (key, value) -> {
          if (value == null) {
            propsMap.remove(key);
          } else {
            propsMap.put(key, value);
          }
        },
        audits::add,
        () -> admin ? "adminUser" : "designerUser",
        Clock.fixed(editClock, ZoneOffset.UTC),
        null,
        null,
        () -> boot,
        () -> "boot-" + boot,
        () -> nodeId);
  }

  private ConfigurationCatalogAdaptor admin(Instant boot, String nodeId, Instant editClock) {
    return adaptor(boot, nodeId, editClock, true);
  }

  @Test
  void crossNodeRetentionAndInspectionExposesOwningNodeMetadata() throws Exception {
    admin(BOOT_T0, NODE_A, EDIT_T1).updateValue("bindPort", "8080");

    // A peer node booting later must still see node-a's pending edit (cross-node retention).
    List<ConfigurationCatalogPendingRestartEntry> seenByPeer =
        admin(RESTART_T2, NODE_B, RESTART_T2).pendingRestarts();
    assertEquals(1, seenByPeer.size());
    ConfigurationCatalogPendingRestartEntry record = seenByPeer.get(0);
    assertEquals("bindPort", record.getKey());
    assertEquals(NODE_A, record.getNodeId());
    assertEquals("adminUser", record.getChangedBy());
    assertEquals(EDIT_T1.toString(), record.getChangedAt());

    // Inspecting never clears the peer's record: node-a still sees its pending entry afterwards.
    assertTrue(admin(BOOT_T0, NODE_A, EDIT_T1).findEntryByKey("bindPort").getPendingRestart());
    assertTrue(Files.readString(sidecar(), StandardCharsets.UTF_8).contains("bindPort"));
  }

  @Test
  void clearByExplicitKeyPersistsAndAuditsMetadataOnly() throws Exception {
    admin(BOOT_T0, NODE_A, EDIT_T1).updateValue("bindPort", "8080");
    admin(BOOT_T0, NODE_A, EDIT_T1).updateValue("auth.mail.password", "new-secret");

    ConfigurationCatalogAdaptor peer = admin(RESTART_T2, NODE_B, RESTART_T2);
    ConfigurationCatalogPendingRestartClearResult result =
        peer.clearPendingRestarts(
            new ConfigurationCatalogPendingRestartClearRequest(List.of("bindPort"), null));

    assertEquals(1, result.getClearedCount());
    assertEquals(List.of("bindPort"), result.getClearedKeys());
    assertEquals(1, result.getRemainingCount());
    ConfigurationCatalogPendingRestartEntry cleared = result.getClearedEntries().get(0);
    assertEquals("bindPort", cleared.getKey());
    assertEquals(NODE_A, cleared.getNodeId());
    assertEquals("adminUser", cleared.getChangedBy());
    assertEquals(EDIT_T1.toString(), cleared.getChangedAt());

    // Sidecar dropped only the requested key; the secret key's record remains (metadata only).
    String sidecarText = Files.readString(sidecar(), StandardCharsets.UTF_8);
    assertFalse(sidecarText.contains("bindPort"));
    assertTrue(sidecarText.contains("auth.mail.password"));

    // Fresh adaptor: clear is durable, sibling pending edit still visible, key no longer pending.
    ConfigurationCatalogAdaptor afterClear = admin(RESTART_T2, NODE_B, RESTART_T2);
    assertFalse(afterClear.findEntryByKey("bindPort").getPendingRestart());
    assertTrue(afterClear.findEntryByKey("auth.mail.password").getPendingRestart());
    List<ConfigurationCatalogPendingRestartEntry> remaining = afterClear.pendingRestarts();
    assertEquals(1, remaining.size());
    assertEquals("auth.mail.password", remaining.get(0).getKey());

    // Exactly one CLEAR audit record, metadata-only (masked value fields null, no config values).
    ConfigurationCatalogAdaptor.ConfigurationChangeAudit clearAudit =
        audits.stream()
            .filter(a -> ConfigurationCatalogAdaptor.ACTION_CLEAR.equals(a.action()))
            .findFirst()
            .orElseThrow();
    assertEquals("bindPort", clearAudit.key());
    assertEquals("adminUser", clearAudit.actor());
    assertEquals("server.properties", clearAudit.sourceFile());
    assertNull(clearAudit.oldValueMasked());
    assertNull(clearAudit.newValueMasked());
    assertTrue(clearAudit.timestamp() != null && !clearAudit.timestamp().isBlank());
    assertFalse(
        audits.stream()
            .filter(a -> ConfigurationCatalogAdaptor.ACTION_CLEAR.equals(a.action()))
            .anyMatch(
                a ->
                    a.oldValueMasked() != null
                        || a.newValueMasked() != null
                        || a.backupFileName() != null));
  }

  @Test
  void clearByNodeIdClearsOnlyThatNodesEntries() {
    admin(BOOT_T0, NODE_A, EDIT_T1).updateValue("bindPort", "8080");
    admin(BOOT_T0, NODE_B, EDIT_T1).updateValue("auth.mail.password", "new-secret");

    // Node B has not rebooted since its own edit (same boot T0), so its record is not auto-cleared.
    ConfigurationCatalogPendingRestartClearResult result =
        admin(BOOT_T0, NODE_B, EDIT_T1)
            .clearPendingRestarts(new ConfigurationCatalogPendingRestartClearRequest(null, NODE_A));

    assertEquals(1, result.getClearedCount());
    assertEquals(List.of("bindPort"), result.getClearedKeys());
    assertEquals(1, result.getRemainingCount());
    ConfigurationCatalogAdaptor afterClear = admin(BOOT_T0, NODE_B, EDIT_T1);
    List<ConfigurationCatalogPendingRestartEntry> remaining = afterClear.pendingRestarts();
    assertEquals(1, remaining.size());
    assertEquals("auth.mail.password", remaining.get(0).getKey());
    assertEquals(NODE_B, remaining.get(0).getNodeId());
    assertEquals(1, audits.stream().filter(a -> "CLEAR".equals(a.action())).count());

    // Clearing a node with no pending records is an idempotent no-op (no audit).
    int auditsBefore = audits.size();
    ConfigurationCatalogPendingRestartClearResult noop =
        admin(BOOT_T0, NODE_B, EDIT_T1)
            .clearPendingRestarts(
                new ConfigurationCatalogPendingRestartClearRequest(null, "decommissioned-node"));
    assertEquals(0, noop.getClearedCount());
    assertEquals(1, noop.getRemainingCount());
    assertEquals(auditsBefore, audits.size());
  }

  @Test
  void clearWriteAuditIsDurableAndFilterableByClearAction() throws Exception {
    Path auditPath = tempDir.resolve(ConfigurationCatalogAuditStore.AUDIT_FILE_NAME);
    ConfigurationCatalogAdaptor adaptor =
        new ConfigurationCatalogAdaptor(
            () -> true,
            () -> true,
            propsMap::get,
            Map::of,
            () -> propsPath,
            () -> xmlPath,
            (key, value) -> propsMap.put(key, value),
            null,
            () -> "adminUser",
            Clock.fixed(EDIT_T1, ZoneOffset.UTC),
            null,
            () -> auditPath);
    adaptor.updateValue("bindPort", "8080");
    String nodeId = adaptor.pendingRestarts().get(0).getNodeId();
    assertTrue(nodeId != null && !nodeId.isBlank());

    ConfigurationCatalogPendingRestartClearResult result =
        adaptor.clearPendingRestarts(new ConfigurationCatalogPendingRestartClearRequest(null, nodeId));
    assertEquals(1, result.getClearedCount());

    ConfigurationCatalogAuditPage page =
        adaptor.auditEntries("bindPort", null, null, "CLEAR", null, null, 0, 50);
    assertEquals(1, page.getTotal());
    ConfigurationCatalogAuditEntry entry = page.getEntries().get(0);
    assertEquals(ConfigurationCatalogAuditEntry.ACTION_CLEAR, entry.getAction());
    assertEquals("bindPort", entry.getKey());
    assertEquals("adminUser", entry.getActor());
    assertNull(entry.getOldValueMasked());
    assertNull(entry.getNewValueMasked());
  }

  @Test
  void designerReadHidesAdminVisibilityRecordsAndClearIs403() {
    admin(BOOT_T0, NODE_A, EDIT_T1).updateValue("bindPort", "8080");
    admin(BOOT_T0, NODE_A, EDIT_T1).updateValue("screenshotCommandLine", "chromium --screenshot");

    ConfigurationCatalogAdaptor designer = adaptor(BOOT_T0, NODE_A, EDIT_T1, false);
    // Designer sees only DEVELOPER-visibility pending records; ADMIN keys (bindPort) are hidden.
    List<ConfigurationCatalogPendingRestartEntry> designerVisible = designer.pendingRestarts();
    assertEquals(1, designerVisible.size());
    assertEquals("screenshotCommandLine", designerVisible.get(0).getKey());

    // Admin sees both records.
    assertEquals(2, admin(BOOT_T0, NODE_A, EDIT_T1).pendingRestarts().size());

    // Clear is Admin-only: Designer callers receive 403 and nothing changes.
    int auditsBefore = audits.size();
    WebApplicationException forbidden =
        assertThrows(
            WebApplicationException.class,
            () ->
                designer.clearPendingRestarts(
                    new ConfigurationCatalogPendingRestartClearRequest(
                        List.of("screenshotCommandLine"), null)));
    assertEquals(403, forbidden.getResponse().getStatus());
    assertEquals(auditsBefore, audits.size());
    assertEquals(2, admin(BOOT_T0, NODE_A, EDIT_T1).pendingRestarts().size());
  }

  @Test
  void invalidClearRequestsAre400AndClearNothing() {
    admin(BOOT_T0, NODE_A, EDIT_T1).updateValue("bindPort", "8080");
    ConfigurationCatalogAdaptor admin = admin(BOOT_T0, NODE_A, EDIT_T1);

    assertThrows(
        IllegalArgumentException.class, () -> admin.clearPendingRestarts(null));
    assertThrows(
        IllegalArgumentException.class,
        () -> admin.clearPendingRestarts(new ConfigurationCatalogPendingRestartClearRequest()));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            admin.clearPendingRestarts(
                new ConfigurationCatalogPendingRestartClearRequest(List.of("bindPort"), NODE_A)));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            admin.clearPendingRestarts(
                new ConfigurationCatalogPendingRestartClearRequest(List.of(" "), null)));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            admin.clearPendingRestarts(
                new ConfigurationCatalogPendingRestartClearRequest(List.of("bad key!"), null)));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            admin.clearPendingRestarts(
                new ConfigurationCatalogPendingRestartClearRequest(null, "   ")));

    assertEquals(1, admin.pendingRestarts().size());
    assertTrue(
        audits.stream().noneMatch(a -> ConfigurationCatalogAdaptor.ACTION_CLEAR.equals(a.action())));
  }

  @Test
  void clearingUnknownKeyIsIdempotentNoOp() {
    admin(BOOT_T0, NODE_A, EDIT_T1).updateValue("bindPort", "8080");
    ConfigurationCatalogPendingRestartClearResult result =
        admin(BOOT_T0, NODE_A, EDIT_T1)
            .clearPendingRestarts(
                new ConfigurationCatalogPendingRestartClearRequest(
                    List.of("bindPort", "no.such.key", "bindPort"), null));

    assertEquals(1, result.getClearedCount());
    assertEquals(List.of("bindPort"), result.getClearedKeys());
    assertEquals(0, result.getRemainingCount());
    assertEquals(1, audits.stream().filter(a -> "CLEAR".equals(a.action())).count());

    ConfigurationCatalogPendingRestartClearResult again =
        admin(BOOT_T0, NODE_A, EDIT_T1)
            .clearPendingRestarts(
                new ConfigurationCatalogPendingRestartClearRequest(List.of("bindPort"), null));
    assertEquals(0, again.getClearedCount());
    assertTrue(again.getClearedKeys().isEmpty());
    assertEquals(1, audits.stream().filter(a -> "CLEAR".equals(a.action())).count());
  }
}
