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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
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
 * Durable pending-restart state (#9189): a restart-required edit survives adaptor
 * re-instantiation with the same boot, auto-clears durably when the same node boots strictly
 * after the edit, is not cleared by another node's boot, and never stores a configuration
 * (secret) value in the sidecar or on the wire entry. Runs entirely against {@code @TempDir}.
 */
@Tag("UnitTest")
class ConfigurationCatalogPendingRestartTest {

  private static final Instant BOOT_T0 = Instant.parse("2026-01-01T09:00:00Z");
  private static final Instant EDIT_T1 = Instant.parse("2026-01-01T10:00:00Z");
  private static final Instant RESTART_T2 = Instant.parse("2026-01-01T11:00:00Z");
  private static final String OLD_SECRET = "old-mail-secret-value";
  private static final String NEW_SECRET = "new-mail-secret-value";
  private static final String NODE = "node-a";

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
            "auth.mail.password=" + OLD_SECRET,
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
    propsMap.put("auth.mail.password", OLD_SECRET);
    audits = new ArrayList<>();
  }

  private Path sidecar() {
    return tempDir.resolve(ConfigurationCatalogPendingRestartStore.FILE_NAME);
  }

  /**
   * An adaptor as a fresh instance would see it: no shared in-memory pending state (each call
   * builds a new adaptor whose only pending source is the sidecar beside server.properties),
   * with an explicit simulated boot instant / node and a fixed edit clock.
   */
  private ConfigurationCatalogAdaptor adaptor(Instant boot, String nodeId, Instant editClock) {
    return adaptor(boot, nodeId, editClock, "boot-" + boot);
  }

  private ConfigurationCatalogAdaptor adaptor(
      Instant boot, String nodeId, Instant editClock, String bootId) {
    return new ConfigurationCatalogAdaptor(
        () -> true,
        () -> true,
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
        () -> "adminUser",
        Clock.fixed(editClock, ZoneOffset.UTC),
        null,
        null,
        () -> boot,
        () -> bootId,
        () -> nodeId);
  }

  @Test
  void editPersistsAcrossReinstantiationWithSameBootAndExposesMetadata() throws Exception {
    ConfigurationCatalogEntry updated =
        adaptor(BOOT_T0, NODE, EDIT_T1).updateValue("bindPort", "8080");

    assertTrue(updated.getPendingRestart());
    assertEquals("adminUser", updated.getChangedBy());
    assertEquals(EDIT_T1.toString(), updated.getChangedAt());
    assertEquals(EDIT_T1.toString(), updated.getRestartRequiredSince());
    assertTrue(Files.isRegularFile(sidecar()), "pending state must be durable beside the config");
    String sidecarText = Files.readString(sidecar(), StandardCharsets.UTF_8);
    assertTrue(sidecarText.contains("bindPort"), sidecarText);
    assertFalse(sidecarText.contains("8080"), "sidecar must never store the edited value");

    // Fresh adaptor, same boot/node: the in-memory set is gone, the sidecar carries the state.
    ConfigurationCatalogEntry reloaded = adaptor(BOOT_T0, NODE, EDIT_T1).findEntryByKey("bindPort");
    assertTrue(reloaded.getPendingRestart(), "same-boot re-instantiation must keep pending state");
    assertEquals("adminUser", reloaded.getChangedBy());
    assertEquals(EDIT_T1.toString(), reloaded.getChangedAt());
    assertEquals(EDIT_T1.toString(), reloaded.getRestartRequiredSince());

    // List path enriches from the same snapshot.
    ConfigurationCatalogEntry listed =
        adaptor(BOOT_T0, NODE, EDIT_T1)
            .listEntries("bindPort", null, null)
            .stream()
            .filter(e -> "bindPort".equals(e.getKey()))
            .findFirst()
            .orElseThrow();
    assertTrue(listed.getPendingRestart());
    assertEquals("adminUser", listed.getChangedBy());
  }

  @Test
  void newerBootOnSameNodeAutoClearsDurably() throws Exception {
    adaptor(BOOT_T0, NODE, EDIT_T1).updateValue("bindPort", "8080");
    assertTrue(adaptor(BOOT_T0, NODE, EDIT_T1).findEntryByKey("bindPort").getPendingRestart());

    // Simulated restart of the same node strictly after the edit: stale entry auto-clears.
    ConfigurationCatalogEntry afterRestart =
        adaptor(RESTART_T2, NODE, RESTART_T2).findEntryByKey("bindPort");
    assertFalse(afterRestart.getPendingRestart(), "newer boot on same node must auto-clear");
    assertNull(afterRestart.getChangedBy());
    assertNull(afterRestart.getChangedAt());
    assertNull(afterRestart.getRestartRequiredSince());

    // The clear itself is durable: even the old boot no longer resurrects the entry, and the
    // sidecar no longer records the key.
    assertFalse(adaptor(BOOT_T0, NODE, EDIT_T1).findEntryByKey("bindPort").getPendingRestart());
    assertFalse(Files.readString(sidecar(), StandardCharsets.UTF_8).contains("bindPort"));
  }

  @Test
  void newerBootOnDifferentNodeDoesNotClearThisNodesEntry() throws Exception {
    adaptor(BOOT_T0, NODE, EDIT_T1).updateValue("bindPort", "8080");

    ConfigurationCatalogEntry fromPeer =
        adaptor(RESTART_T2, "node-b", RESTART_T2).findEntryByKey("bindPort");
    assertTrue(
        fromPeer.getPendingRestart(),
        "another node's later boot must not clear node-a's pending entry");
    assertEquals("adminUser", fromPeer.getChangedBy());
  }

  @Test
  void sameBootIdWithLaterBootTimestampDoesNotClear() throws Exception {
    // Wall-clock skew / fixed-clock guard (#9189): a same-boot re-instantiation whose reported
    // boot timestamp happens to be after the edit instant (e.g. a test clock fixed before the
    // real JVM start) must not self-clear — only a genuinely newer boot (new bootId) clears.
    adaptor(BOOT_T0, NODE, EDIT_T1).updateValue("bindPort", "8080");

    ConfigurationCatalogEntry reloaded =
        adaptor(RESTART_T2, NODE, RESTART_T2, "boot-" + BOOT_T0).findEntryByKey("bindPort");
    assertTrue(reloaded.getPendingRestart(), "same bootId must never auto-clear its own edits");
    assertEquals("adminUser", reloaded.getChangedBy());
  }

  @Test
  void secretEditStoresNoSecretValueInSidecarOrWireMetadata() throws Exception {
    ConfigurationCatalogEntry updated =
        adaptor(BOOT_T0, NODE, EDIT_T1).updateValue("auth.mail.password", NEW_SECRET);

    assertEquals(ConfigurationCatalogEntry.MASKED_VALUE, updated.getCurrentValue());
    assertTrue(updated.getPendingRestart());
    assertEquals("adminUser", updated.getChangedBy());
    assertEquals(EDIT_T1.toString(), updated.getChangedAt());

    String sidecarText = Files.readString(sidecar(), StandardCharsets.UTF_8);
    assertFalse(sidecarText.contains(NEW_SECRET), "sidecar must never store a secret value");
    assertFalse(sidecarText.contains(OLD_SECRET), "sidecar must never store a secret value");
    assertFalse(sidecarText.contains("8080"));

    ConfigurationCatalogEntry reloaded =
        adaptor(BOOT_T0, NODE, EDIT_T1).findEntryByKey("auth.mail.password");
    assertTrue(reloaded.getPendingRestart());
    assertEquals(ConfigurationCatalogEntry.MASKED_VALUE, reloaded.getCurrentValue());
    assertEquals("adminUser", reloaded.getChangedBy());
    assertNotEquals(NEW_SECRET, reloaded.getCurrentValue());
  }

  @Test
  void liveReloadEditCreatesNoPendingRecord() throws Exception {
    ConfigurationCatalogEntry updated =
        adaptor(BOOT_T0, NODE, EDIT_T1).updateValue("responseCloseDelay", "25");

    assertFalse(updated.getPendingRestart());
    assertNull(updated.getChangedBy());
    assertNull(updated.getChangedAt());
    assertNull(updated.getRestartRequiredSince());
    assertFalse(
        adaptor(BOOT_T0, NODE, EDIT_T1).findEntryByKey("responseCloseDelay").getPendingRestart());
    if (Files.isRegularFile(sidecar())) {
      assertFalse(Files.readString(sidecar(), StandardCharsets.UTF_8).contains("responseCloseDelay"));
    }
  }

  @Test
  void rollbackAfterReinstantiationMarksPendingDurably() throws Exception {
    adaptor(BOOT_T0, NODE, EDIT_T1).updateValue("bindPort", "8080");

    ConfigurationCatalogEntry rolled =
        adaptor(BOOT_T0, NODE, EDIT_T1).rollback("bindPort");
    assertTrue(rolled.getPendingRestart());
    assertEquals("adminUser", rolled.getChangedBy());
    assertEquals(EDIT_T1.toString(), rolled.getChangedAt());
    assertTrue(adaptor(BOOT_T0, NODE, EDIT_T1).findEntryByKey("bindPort").getPendingRestart());
  }

  @Test
  void storeRoundTripsAndSkipsMalformedLines() throws Exception {
    Path file = tempDir.resolve(ConfigurationCatalogPendingRestartStore.FILE_NAME);
    Map<String, ConfigurationCatalogPendingRestartStore.PendingRestart> records =
        Map.of(
            "bindPort",
            new ConfigurationCatalogPendingRestartStore.PendingRestart(
                "bindPort", "admin User\t|x", EDIT_T1, "boot-1", "node-a"),
            "auth.mail.password",
            new ConfigurationCatalogPendingRestartStore.PendingRestart(
                "auth.mail.password", "secondAdmin", EDIT_T1, "boot-1", "node-a"));
    ConfigurationCatalogPendingRestartStore.save(file, records);

    Map<String, ConfigurationCatalogPendingRestartStore.PendingRestart> loaded =
        ConfigurationCatalogPendingRestartStore.load(file);
    assertEquals(2, loaded.size());
    assertEquals("admin User\t|x", loaded.get("bindPort").changedBy());
    assertEquals(EDIT_T1, loaded.get("bindPort").changedAt());
    assertEquals("boot-1", loaded.get("bindPort").bootId());
    assertEquals("node-a", loaded.get("bindPort").nodeId());

    // Malformed lines (including CRLF endings) degrade per-line, never fail the load.
    String content =
        Files.readString(file, StandardCharsets.UTF_8).replace("\n", "\r\n")
            + "not-a-record\r\n"
            + "bad key!\t2026-01-01T10:00:00Z\t\t\t\r\n"
            + "bindPort\tnot-an-instant\t\t\t\r\n";
    Map<String, ConfigurationCatalogPendingRestartStore.PendingRestart> parsed =
        ConfigurationCatalogPendingRestartStore.parse(content);
    assertEquals(2, parsed.size());
    assertEquals("admin User\t|x", parsed.get("bindPort").changedBy());

    // Missing file loads empty (never throws).
    assertTrue(
        ConfigurationCatalogPendingRestartStore.load(tempDir.resolve("does-not-exist.txt"))
            .isEmpty());
  }
}
