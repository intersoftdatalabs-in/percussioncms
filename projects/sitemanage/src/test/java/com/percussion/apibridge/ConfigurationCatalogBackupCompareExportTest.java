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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.configcatalog.ConfigurationCatalogBackupCompare;
import com.percussion.rest.configcatalog.ConfigurationCatalogBackupCompareRow;
import com.percussion.rest.configcatalog.ConfigurationCatalogBackupExport;
import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.util.PSProperties;
import jakarta.ws.rs.WebApplicationException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.BiConsumer;
import java.util.function.BooleanSupplier;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Backup-versus-backup comparison and redacted snapshot export (#9796): two historical snapshots
 * diffed against each other (neither side is the live file), and one snapshot exported redacted
 * (JSON-envelope entries) before retention pruning drops it. Both paths are Admin-only,
 * traversal-guarded via {@link ConfigurationCatalogFileStore#readBackup}, secret-masked, and
 * write-free. Runs entirely against {@code @TempDir} backing files.
 */
@Tag("UnitTest")
class ConfigurationCatalogBackupCompareExportTest {

  private static final String OLD_SECRET = "compare-old-mail-secret-value";
  private static final String NEW_SECRET = "compare-new-mail-secret-value";

  @TempDir Path tempDir;

  private Path propsPath;
  private Path xmlPath;
  private Map<String, String> propsMap;
  private Map<String, String> xmlMap;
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
            "requireHTTPS=false",
            "auth.mail.host=smtp.example.com",
            "auth.mail.password=" + OLD_SECRET,
            ""),
        StandardCharsets.UTF_8);
    xmlPath = tempDir.resolve("config.xml");
    Files.writeString(
        xmlPath,
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<PSXServerConfiguration serverType=\"Both\" installType=\"master\">"
            + "<requestRoot>Rhythmyx</requestRoot>"
            + "<userSessionTimeout>1800</userSessionTimeout>"
            + "</PSXServerConfiguration>\n",
        StandardCharsets.UTF_8);
    propsMap = new HashMap<>();
    propsMap.put("bindPort", "9992");
    propsMap.put("responseCloseDelay", "10");
    propsMap.put("requireHTTPS", "false");
    propsMap.put("auth.mail.host", "smtp.example.com");
    propsMap.put("auth.mail.password", OLD_SECRET);
    xmlMap = new HashMap<>();
    xmlMap.put("requestRoot", "Rhythmyx");
    xmlMap.put("userSessionTimeout", "1800");
    audits = new ArrayList<>();
  }

  private BiConsumer<String, String> liveUpdater() {
    return (key, value) -> {
      ConfigurationCatalog.Definition def = ConfigurationCatalog.findByKey(key);
      Map<String, String> target =
          def != null && ConfigurationCatalog.SOURCE_CONFIG_XML.equals(def.sourceFile())
              ? xmlMap
              : propsMap;
      if (value == null) {
        target.remove(key);
      } else {
        target.put(key, value);
      }
    };
  }

  private ConfigurationCatalogAdaptor adaptor(BooleanSupplier adminChecker) {
    return new ConfigurationCatalogAdaptor(
        () -> true,
        adminChecker,
        propsMap::get,
        () -> xmlMap,
        () -> propsPath,
        () -> xmlPath,
        liveUpdater(),
        audits::add,
        () -> "adminUser",
        Clock.systemUTC());
  }

  private String persistedProp(String key) throws Exception {
    return new PSProperties(propsPath.toString()).getProperty(key);
  }

  /** Latest (just-created) backup id for the key's source file after a write. */
  private String latestBackupId(ConfigurationCatalogAdaptor adaptor) {
    return adaptor.history("bindPort").get(0).getBackupId();
  }

  /**
   * Build two snapshots that differ in three keys (one secret), capturing each backup id as it is
   * created: first = initial file, last = file after port, https and secret changes. Returns
   * {@code [firstId, lastId]}.
   */
  private String[] twoSnapshots(ConfigurationCatalogAdaptor adaptor) throws Exception {
    adaptor.updateValue("bindPort", "8080");
    String firstId = latestBackupId(adaptor);
    adaptor.updateValue("requireHTTPS", "true");
    adaptor.updateValue("auth.mail.password", NEW_SECRET);
    adaptor.updateValue("responseCloseDelay", "20");
    String lastId = latestBackupId(adaptor);
    assertNotNull(firstId);
    assertNotNull(lastId);
    assertFalse(firstId.equals(lastId));
    return new String[] {firstId, lastId};
  }

  /** Comparing two snapshots returns every changed key, secrets masked, and writes nothing. */
  @Test
  void compareReturnsEveryChangedKeyMaskedAndWritesNothing() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    String[] ids = twoSnapshots(adaptor);
    int auditsBefore = audits.size();
    String fileBefore = Files.readString(propsPath);

    ConfigurationCatalogBackupCompare compare =
        adaptor.compareBackups("bindPort", ids[0], ids[1]);

    assertNotNull(compare);
    assertEquals("bindPort", compare.getKey());
    assertEquals("server.properties", compare.getSourceFile());
    assertEquals(ids[0], compare.getFromBackupId());
    assertEquals(ids[1], compare.getToBackupId());
    assertNotNull(compare.getFromTimestamp());
    assertNotNull(compare.getToTimestamp());
    assertEquals(3, compare.getChangedCount());
    Map<String, ConfigurationCatalogBackupCompareRow> byKey = new HashMap<>();
    compare.getRows().forEach(r -> byKey.put(r.getKey(), r));
    assertEquals(Set.of("bindPort", "requireHTTPS", "auth.mail.password"), byKey.keySet());
    // Neither side is the live value: from is the first snapshot, to is the last snapshot.
    assertEquals("9992", byKey.get("bindPort").getFromValue());
    assertEquals("8080", byKey.get("bindPort").getToValue());
    assertTrue(byKey.get("bindPort").getRestartRequired());
    assertEquals("false", byKey.get("requireHTTPS").getFromValue());
    assertEquals("true", byKey.get("requireHTTPS").getToValue());
    var secretRow = byKey.get("auth.mail.password");
    assertTrue(secretRow.getSecret());
    assertEquals("********", secretRow.getFromValue());
    assertEquals("********", secretRow.getToValue());
    assertTrue(
        compare.getRows().stream()
            .noneMatch(
                r ->
                    (r.getFromValue() != null && r.getFromValue().contains(OLD_SECRET))
                        || (r.getFromValue() != null && r.getFromValue().contains(NEW_SECRET))
                        || (r.getToValue() != null && r.getToValue().contains(OLD_SECRET))
                        || (r.getToValue() != null && r.getToValue().contains(NEW_SECRET))),
        "compare rows must never carry a raw secret");
    // Comparison is read-only: file, live values, and audit trail are untouched.
    assertEquals(fileBefore, Files.readString(propsPath));
    assertEquals("8080", persistedProp("bindPort"));
    assertEquals(auditsBefore, audits.size());

    // Reversed direction swaps from/to values.
    ConfigurationCatalogBackupCompare reversed =
        adaptor.compareBackups("bindPort", ids[1], ids[0]);
    Map<String, ConfigurationCatalogBackupCompareRow> reversedByKey = new HashMap<>();
    reversed.getRows().forEach(r -> reversedByKey.put(r.getKey(), r));
    assertEquals("8080", reversedByKey.get("bindPort").getFromValue());
    assertEquals("9992", reversedByKey.get("bindPort").getToValue());
  }

  /** Same snapshot on both sides, and the 400/403/404/405/unknown-key gates for compare. */
  @Test
  void compareGatesAndSelfComparison() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    String[] ids = twoSnapshots(adaptor);

    ConfigurationCatalogBackupCompare self = adaptor.compareBackups("bindPort", ids[0], ids[0]);
    assertEquals(0, self.getChangedCount());
    assertTrue(self.getRows().isEmpty());

    // Both ids are required (blank/null is 400, unlike rollback's latest-backup default).
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.compareBackups("bindPort", null, ids[1]));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.compareBackups("bindPort", ids[0], "  "));
    // Traversal shapes are 400; unknown well-formed ids are 404; unknown keys are null.
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.compareBackups("bindPort", "../server.properties.bak.20260101000000000", ids[1]));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.compareBackups("bindPort", ids[0], "config.xml.bak.20260101000000000"));
    WebApplicationException unknownBackup =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.compareBackups(
                "bindPort", ids[0], "server.properties.bak.19990101000000000"));
    assertEquals(404, unknownBackup.getResponse().getStatus());
    assertNull(adaptor.compareBackups("no.such.key", ids[0], ids[1]));

    // Non-Admin is fail-closed 403 before any lookup (unknown key or blank ids leak nothing).
    WebApplicationException denied =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor(() -> false).compareBackups("bindPort", ids[0], ids[1]));
    assertEquals(403, denied.getResponse().getStatus());
    WebApplicationException deniedUnknown =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor(() -> false).compareBackups("no.such.key", null, null));
    assertEquals(403, deniedUnknown.getResponse().getStatus());
  }

  /** Exporting a snapshot returns its file-wide values redacted, and writes nothing. */
  @Test
  void exportReturnsRedactedSnapshotValuesAndWritesNothing() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    String[] ids = twoSnapshots(adaptor);
    int auditsBefore = audits.size();
    String fileBefore = Files.readString(propsPath);

    ConfigurationCatalogBackupExport export = adaptor.exportBackup("bindPort", ids[0]);

    assertNotNull(export);
    assertEquals("1", export.getSchemaVersion());
    assertNotNull(export.getExportedAt());
    assertEquals("bindPort", export.getKey());
    assertEquals("server.properties", export.getSourceFile());
    assertEquals(ids[0], export.getBackupId());
    assertNotNull(export.getTimestamp());
    Map<String, ConfigurationCatalogEntry> byKey = new HashMap<>();
    export.getEntries().forEach(e -> byKey.put(e.getKey(), e));
    // Every writable key of the snapshot's file is present, valued as of the snapshot.
    assertEquals("9992", byKey.get("bindPort").getCurrentValue());
    assertFalse(byKey.get("bindPort").getModifiedFromDefault());
    assertEquals("false", byKey.get("requireHTTPS").getCurrentValue());
    assertEquals("10", byKey.get("responseCloseDelay").getCurrentValue());
    var secretEntry = byKey.get("auth.mail.password");
    assertTrue(secretEntry.getSecret());
    assertEquals("********", secretEntry.getCurrentValue());
    assertTrue(secretEntry.getSecretConfigured());
    // Snapshot entries never present a live optimistic-concurrency token.
    assertTrue(export.getEntries().stream().allMatch(e -> e.getConcurrencyToken() == null));
    assertTrue(
        export.getEntries().stream()
            .noneMatch(
                e ->
                    (e.getCurrentValue() != null && e.getCurrentValue().contains(OLD_SECRET))
                        || (e.getCurrentValue() != null && e.getCurrentValue().contains(NEW_SECRET))
                        || (e.getDefaultValue() != null
                            && e.getDefaultValue().contains(OLD_SECRET))),
        "snapshot export must never carry a raw secret");
    // The second snapshot exports the later values, with modified-from-default re-evaluated.
    ConfigurationCatalogBackupExport later = adaptor.exportBackup("bindPort", ids[1]);
    Map<String, ConfigurationCatalogEntry> laterByKey = new HashMap<>();
    later.getEntries().forEach(e -> laterByKey.put(e.getKey(), e));
    assertEquals("8080", laterByKey.get("bindPort").getCurrentValue());
    assertTrue(laterByKey.get("bindPort").getModifiedFromDefault());
    assertEquals("true", laterByKey.get("requireHTTPS").getCurrentValue());
    assertEquals("********", laterByKey.get("auth.mail.password").getCurrentValue());

    // Export is read-only: file and audit trail are untouched.
    assertEquals(fileBefore, Files.readString(propsPath));
    assertEquals(auditsBefore, audits.size());
  }

  /** Export gates mirror compare: blank/traversal 400, unknown 404, non-Admin 403, unknown key. */
  @Test
  void exportGates() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    String[] ids = twoSnapshots(adaptor);

    assertThrows(IllegalArgumentException.class, () -> adaptor.exportBackup("bindPort", null));
    assertThrows(IllegalArgumentException.class, () -> adaptor.exportBackup("bindPort", "  "));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.exportBackup("bindPort", "../../server.properties.bak.20260101000000000"));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.exportBackup("bindPort", "server.properties"));
    WebApplicationException unknownBackup =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.exportBackup("bindPort", "server.properties.bak.19990101000000000"));
    assertEquals(404, unknownBackup.getResponse().getStatus());
    assertNull(adaptor.exportBackup("no.such.key", ids[0]));

    WebApplicationException denied =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor(() -> false).exportBackup("bindPort", ids[0]));
    assertEquals(403, denied.getResponse().getStatus());
    WebApplicationException deniedUnknown =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor(() -> false).exportBackup("no.such.key", null));
    assertEquals(403, deniedUnknown.getResponse().getStatus());
  }

  /** Read-only discovered keys reject compare and export with 405, exactly like rollbackDiff. */
  @Test
  void compareAndExportRejectReadOnlyKeysWith405() {
    ConfigurationCatalog.Definition readOnly =
        new ConfigurationCatalog.Definition(
            "log4j2.logger.example.level",
            "Logger level: example",
            "Discovered logger level.",
            "Logging",
            "log4j2.xml",
            "string",
            "info",
            false,
            true,
            ConfigurationCatalog.VISIBILITY_DEVELOPER,
            true);
    ConfigurationCatalogAdaptor adaptor =
        new ConfigurationCatalogAdaptor(
            () -> true,
            () -> true,
            propsMap::get,
            () -> xmlMap,
            () -> propsPath,
            () -> xmlPath,
            liveUpdater(),
            audits::add,
            () -> "adminUser",
            Clock.systemUTC(),
            () ->
                new ReadOnlyConfigDomains.Discovery(
                    List.of(readOnly), Map.of(readOnly.key(), "debug")));
    WebApplicationException compareEx =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.compareBackups(
                    readOnly.key(),
                    "log4j2.xml.bak.20260101000000000",
                    "log4j2.xml.bak.20260102000000000"));
    assertEquals(405, compareEx.getResponse().getStatus());
    WebApplicationException exportEx =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.exportBackup(readOnly.key(), "log4j2.xml.bak.20260101000000000"));
    assertEquals(405, exportEx.getResponse().getStatus());
    assertTrue(audits.isEmpty());
  }
}
