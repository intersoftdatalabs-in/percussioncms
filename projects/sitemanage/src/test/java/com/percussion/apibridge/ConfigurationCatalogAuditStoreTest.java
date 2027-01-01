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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.configcatalog.ConfigurationCatalogAuditEntry;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Durable JSON-lines audit store (#9190): atomic append/rewrite, ordered reads, bounded
 * retention, tolerance for malformed lines, missing-file/empty-location behavior, and masked
 * value preservation.
 */
@Tag("UnitTest")
class ConfigurationCatalogAuditStoreTest {

  @TempDir Path tempDir;

  private static ConfigurationCatalogAuditEntry entry(String key, String timestamp) {
    ConfigurationCatalogAuditEntry entry = new ConfigurationCatalogAuditEntry();
    entry.setKey(key);
    entry.setAction("UPDATE");
    entry.setActor("adminUser");
    entry.setTimestamp(timestamp);
    entry.setSourceFile("server.properties");
    entry.setOldValueMasked("9992");
    entry.setNewValueMasked("8080");
    entry.setRestartRequired(true);
    entry.setBackupFileName("server.properties.bak." + timestamp.replace(":", "-"));
    return entry;
  }

  @Test
  void appendReadRoundTripPreservesFieldsAndOrder() {
    Path file = tempDir.resolve("audit.jsonl");
    ConfigurationCatalogAuditStore store = new ConfigurationCatalogAuditStore(() -> file);

    store.append(entry("bindPort", "2026-02-01T00:00:00Z"));
    ConfigurationCatalogAuditEntry secret = entry("auth.mail.password", "2026-02-01T00:00:05Z");
    secret.setOldValueMasked("********");
    secret.setNewValueMasked("********");
    store.append(secret);

    List<ConfigurationCatalogAuditEntry> entries = store.readAll();
    assertEquals(2, entries.size());
    assertEquals("bindPort", entries.get(0).getKey());
    assertEquals("2026-02-01T00:00:00Z", entries.get(0).getTimestamp());
    assertEquals("UPDATE", entries.get(0).getAction());
    assertEquals("adminUser", entries.get(0).getActor());
    assertEquals("server.properties", entries.get(0).getSourceFile());
    assertEquals("9992", entries.get(0).getOldValueMasked());
    assertEquals("8080", entries.get(0).getNewValueMasked());
    assertEquals(Boolean.TRUE, entries.get(0).getRestartRequired());
    assertTrue(entries.get(0).getBackupFileName().startsWith("server.properties.bak."));
    assertEquals("auth.mail.password", entries.get(1).getKey());
    assertEquals("********", entries.get(1).getOldValueMasked());
    assertEquals("********", entries.get(1).getNewValueMasked());
  }

  @Test
  void appendPrunesBeyondRetentionBoundKeepingNewest() throws Exception {
    Path file = tempDir.resolve("audit.jsonl");
    ConfigurationCatalogAuditStore store = new ConfigurationCatalogAuditStore(() -> file, 3);

    for (int i = 1; i <= 5; i++) {
      store.append(entry("key" + i, "2026-02-01T00:00:0" + i + "Z"));
    }

    List<ConfigurationCatalogAuditEntry> entries = store.readAll();
    assertEquals(3, entries.size());
    assertEquals("key3", entries.get(0).getKey());
    assertEquals("key4", entries.get(1).getKey());
    assertEquals("key5", entries.get(2).getKey());
    String persisted = Files.readString(file, StandardCharsets.UTF_8);
    assertEquals(3, persisted.lines().filter(line -> !line.isBlank()).count());
    assertTrue(persisted.contains("\"key\":\"key3\""));
    assertFalse(persisted.contains("\"key\":\"key1\""));
    assertFalse(persisted.contains("\"key\":\"key2\""));
  }

  @Test
  void readAllSkipsMalformedLinesAndToleratesMissingFile() throws Exception {
    Path file = tempDir.resolve("audit.jsonl");
    ConfigurationCatalogAuditStore store = new ConfigurationCatalogAuditStore(() -> file);
    assertTrue(store.readAll().isEmpty());

    Files.writeString(
        file,
        String.join(
            "\n",
            "{\"key\":\"bindPort\",\"action\":\"UPDATE\",\"actor\":\"adminUser\","
                + "\"timestamp\":\"2026-02-01T00:00:00Z\",\"sourceFile\":\"server.properties\","
                + "\"oldValueMasked\":\"9992\",\"newValueMasked\":\"8080\"}",
            "not json at all",
            "",
            "{\"unrelated\":true}",
            "{\"key\":\"requireHTTPS\",\"action\":\"ROLLBACK\",\"actor\":\"adminUser\","
                + "\"timestamp\":\"2026-02-01T00:00:05Z\",\"sourceFile\":\"server.properties\","
                + "\"oldValueMasked\":\"true\",\"newValueMasked\":\"false\"}",
            ""),
        StandardCharsets.UTF_8);

    List<ConfigurationCatalogAuditEntry> entries = store.readAll();
    assertEquals(2, entries.size());
    assertEquals("bindPort", entries.get(0).getKey());
    assertEquals("requireHTTPS", entries.get(1).getKey());
    assertEquals("ROLLBACK", entries.get(1).getAction());
  }

  @Test
  void unavailableLocationFailsAppendAndReadsEmpty() {
    ConfigurationCatalogAuditStore store = new ConfigurationCatalogAuditStore(() -> null);
    assertTrue(store.readAll().isEmpty());
    IllegalStateException ex =
        assertThrows(
            IllegalStateException.class,
            () -> store.append(entry("bindPort", "2026-02-01T00:00:00Z")));
    assertTrue(ex.getMessage().contains("unavailable"));
  }

  // --- Retention, rotation, and health stats (#9839) ---

  private ConfigurationCatalogAuditStore storeWithPolicy(
      Path file, int maxEntries, int maxAgeDays, int rotatedMaxEntries, Instant now) {
    return new ConfigurationCatalogAuditStore(
        () -> file,
        () -> new ConfigurationCatalogAuditStore.RetentionPolicy(
            maxEntries, maxAgeDays, rotatedMaxEntries),
        () -> now);
  }

  /**
   * Defense-in-depth (#9868 Erlang BLOCK-1): hand-edited {@code server.properties} values above
   * the ceilings still clamp in {@code sanitized()}, while the at-ceiling values the catalog now
   * accepts pass through unchanged.
   */
  @Test
  void sanitizedPolicyClampsAboveCeilingAndKeepsAtCeilingValues() {
    assertEquals(
        new ConfigurationCatalogAuditStore.RetentionPolicy(100_000, 36_500, 100_000),
        new ConfigurationCatalogAuditStore.RetentionPolicy(
                Integer.MAX_VALUE, Integer.MAX_VALUE, Integer.MAX_VALUE)
            .sanitized());
    assertEquals(
        new ConfigurationCatalogAuditStore.RetentionPolicy(100_000, 36_500, 100_000),
        new ConfigurationCatalogAuditStore.RetentionPolicy(100_000, 36_500, 100_000).sanitized());
  }

  @Test
  void prunedEntriesRotateToBoundedArchiveInsteadOfSilentDiscard() throws Exception {
    Path file = tempDir.resolve("audit.jsonl");
    ConfigurationCatalogAuditStore store =
        storeWithPolicy(file, 3, 0, 2, Instant.parse("2026-02-10T00:00:00Z"));

    for (int i = 1; i <= 5; i++) {
      store.append(entry("key" + i, "2026-02-01T00:00:0" + i + "Z"));
    }

    // Main file keeps the newest 3; the bounded archive keeps the newest 2 pruned (key1, key2
    // rotated out; only key2 survives the archive bound of 2 alongside... key1+key2 pruned,
    // archive bound 2 keeps both).
    assertEquals(
        List.of("key3", "key4", "key5"),
        store.readAll().stream().map(ConfigurationCatalogAuditEntry::getKey).toList());
    Path rotated = ConfigurationCatalogAuditStore.rotatedFile(file);
    assertTrue(Files.isRegularFile(rotated), "pruned entries must rotate to the archive file");
    String archived = Files.readString(rotated, StandardCharsets.UTF_8);
    assertTrue(archived.contains("\"key\":\"key1\""));
    assertTrue(archived.contains("\"key\":\"key2\""));
    assertFalse(archived.contains("\"key\":\"key3\""));
  }

  @Test
  void rotatedArchiveIsBoundedKeepingNewestPruned() throws Exception {
    Path file = tempDir.resolve("audit.jsonl");
    ConfigurationCatalogAuditStore store =
        storeWithPolicy(file, 2, 0, 3, Instant.parse("2026-02-10T00:00:00Z"));

    for (int i = 1; i <= 7; i++) {
      store.append(entry("key" + i, "2026-02-01T00:00:0" + i + "Z"));
    }

    // 5 records pruned over time; archive bound 3 keeps only the newest pruned three.
    List<ConfigurationCatalogAuditEntry> archived =
        storeWithPolicy(
                ConfigurationCatalogAuditStore.rotatedFile(file),
                100,
                0,
                100,
                Instant.parse("2026-02-10T00:00:00Z"))
            .readAll();
    assertEquals(
        List.of("key3", "key4", "key5"),
        archived.stream().map(ConfigurationCatalogAuditEntry::getKey).toList());
  }

  @Test
  void agePruningRotatesExpiredEntriesButKeepsUnparseableTimestamps() {
    Path file = tempDir.resolve("audit.jsonl");
    ConfigurationCatalogAuditStore store =
        storeWithPolicy(file, 100, 7, 100, Instant.parse("2026-02-20T00:00:00Z"));

    store.append(entry("oldKey", "2026-01-01T00:00:00Z"));
    store.append(entry("freshKey", "2026-02-19T00:00:00Z"));
    store.append(entry("undatedKey", "not-a-timestamp"));
    // A fresh append triggers the sweep; the expired record rotates, the rest stay.
    store.append(entry("triggerKey", "2026-02-20T00:00:00Z"));

    assertEquals(
        List.of("freshKey", "undatedKey", "triggerKey"),
        store.readAll().stream().map(ConfigurationCatalogAuditEntry::getKey).toList());
    ConfigurationCatalogAuditStore.AuditStats stats = store.stats();
    assertEquals(1, stats.prunedCount());
    assertTrue(stats.pruningOccurred());
    assertEquals(1, stats.rotatedCount());
  }

  @Test
  void statsReportRetainedLimitsTimestampsAndLifetimePrunedCount() {
    Path file = tempDir.resolve("audit.jsonl");
    ConfigurationCatalogAuditStore store =
        storeWithPolicy(file, 2, 0, 10, Instant.parse("2026-02-10T00:00:00Z"));

    ConfigurationCatalogAuditStore.AuditStats empty = store.stats();
    assertEquals(0, empty.retainedCount());
    assertEquals(2, empty.maxEntries());
    assertEquals(0, empty.maxAgeDays());
    assertEquals(10, empty.rotatedMaxEntries());
    assertEquals(0, empty.prunedCount());
    assertFalse(empty.pruningOccurred());
    assertEquals(null, empty.oldestTimestamp());
    assertEquals(null, empty.newestTimestamp());

    store.append(entry("key1", "2026-02-01T00:00:01Z"));
    store.append(entry("key2", "2026-02-01T00:00:02Z"));
    store.append(entry("key3", "2026-02-01T00:00:03Z"));
    store.append(entry("key4", "2026-02-01T00:00:04Z"));

    ConfigurationCatalogAuditStore.AuditStats stats = store.stats();
    assertEquals(2, stats.retainedCount());
    assertEquals("2026-02-01T00:00:03Z", stats.oldestTimestamp());
    assertEquals("2026-02-01T00:00:04Z", stats.newestTimestamp());
    assertEquals(2, stats.rotatedCount());
    assertEquals(2, stats.prunedCount());
    assertTrue(stats.pruningOccurred());
  }

  @Test
  void rotatedArchiveCarriesMaskedValuesOnly() throws Exception {
    Path file = tempDir.resolve("audit.jsonl");
    ConfigurationCatalogAuditStore store =
        storeWithPolicy(file, 1, 0, 10, Instant.parse("2026-02-10T00:00:00Z"));

    ConfigurationCatalogAuditEntry secret = entry("auth.mail.password", "2026-02-01T00:00:01Z");
    secret.setOldValueMasked("********");
    secret.setNewValueMasked("********");
    store.append(secret);
    store.append(entry("nextKey", "2026-02-01T00:00:02Z"));

    String archived =
        Files.readString(
            ConfigurationCatalogAuditStore.rotatedFile(file), StandardCharsets.UTF_8);
    assertTrue(archived.contains("\"key\":\"auth.mail.password\""));
    assertTrue(archived.contains("\"oldValueMasked\":\"********\""));
    assertFalse(archived.contains("audit-old-mail-secret"), "rotated output must stay secret-free");
  }

  @Test
  void combinedAgeAndCountPruningPreservesAppendOrderInArchive() throws Exception {
    // Regression (#9839 review): when one append triggers both age pruning (key1, expired) and
    // count pruning (key2, oldest retained), the archive must keep append order so its bound
    // trims the OLDEST pruned record (key1), not the newer key2.
    Path file = tempDir.resolve("audit.jsonl");
    Files.writeString(
        file,
        String.join(
            "\n",
            "{\"key\":\"key1\",\"action\":\"UPDATE\",\"actor\":\"adminUser\","
                + "\"timestamp\":\"2026-01-01T00:00:00Z\",\"sourceFile\":\"server.properties\"}",
            "{\"key\":\"key2\",\"action\":\"UPDATE\",\"actor\":\"adminUser\","
                + "\"timestamp\":\"2026-02-19T00:00:00Z\",\"sourceFile\":\"server.properties\"}",
            "{\"key\":\"key3\",\"action\":\"UPDATE\",\"actor\":\"adminUser\","
                + "\"timestamp\":\"2026-02-19T00:00:01Z\",\"sourceFile\":\"server.properties\"}",
            ""),
        StandardCharsets.UTF_8);
    ConfigurationCatalogAuditStore store =
        storeWithPolicy(file, 2, 7, 1, Instant.parse("2026-02-20T00:00:00Z"));

    store.append(entry("key4", "2026-02-20T00:00:00Z"));

    assertEquals(
        List.of("key3", "key4"),
        store.readAll().stream().map(ConfigurationCatalogAuditEntry::getKey).toList());
    String archived =
        Files.readString(
            ConfigurationCatalogAuditStore.rotatedFile(file), StandardCharsets.UTF_8);
    assertTrue(archived.contains("\"key\":\"key2\""), "newest pruned record must survive the bound");
    assertFalse(archived.contains("\"key\":\"key1\""), "oldest pruned record must trim first");
    assertEquals(2, store.stats().prunedCount());
  }

  @Test
  void statsTolerateUnreadableRotatedArchive() throws Exception {
    // Regression (#9839 review): a corrupt/unreadable archive degrades its count to 0 but must
    // never fail stats — retained count and the meta-backed pruned count stay available.
    Path file = tempDir.resolve("audit.jsonl");
    ConfigurationCatalogAuditStore store =
        storeWithPolicy(file, 1, 0, 10, Instant.parse("2026-02-10T00:00:00Z"));
    store.append(entry("key1", "2026-02-01T00:00:01Z"));
    store.append(entry("key2", "2026-02-01T00:00:02Z"));
    Files.write(
        ConfigurationCatalogAuditStore.rotatedFile(file), new byte[] {(byte) 0xC3, 0x28, (byte) 0xFF});

    ConfigurationCatalogAuditStore.AuditStats stats = store.stats();
    assertEquals(1, stats.retainedCount());
    assertEquals(0, stats.rotatedCount());
    assertEquals(1, stats.prunedCount());
    assertTrue(stats.pruningOccurred());
  }

  @Test
  void archiveBoundEnforcedEvenWhenAppendPrunesNothing() throws Exception {
    // Regression (#9839 review): lowering rotatedMaxEntries must trim a pre-existing oversized
    // archive on the next append even when that append prunes nothing from the main file.
    Path file = tempDir.resolve("audit.jsonl");
    Files.writeString(
        ConfigurationCatalogAuditStore.rotatedFile(file),
        String.join(
            "\n",
            "{\"key\":\"archived1\",\"action\":\"UPDATE\",\"actor\":\"adminUser\","
                + "\"timestamp\":\"2026-01-01T00:00:00Z\",\"sourceFile\":\"server.properties\"}",
            "{\"key\":\"archived2\",\"action\":\"UPDATE\",\"actor\":\"adminUser\","
                + "\"timestamp\":\"2026-01-02T00:00:00Z\",\"sourceFile\":\"server.properties\"}",
            "{\"key\":\"archived3\",\"action\":\"UPDATE\",\"actor\":\"adminUser\","
                + "\"timestamp\":\"2026-01-03T00:00:00Z\",\"sourceFile\":\"server.properties\"}",
            ""),
        StandardCharsets.UTF_8);
    ConfigurationCatalogAuditStore store =
        storeWithPolicy(file, 100, 0, 1, Instant.parse("2026-02-10T00:00:00Z"));

    store.append(entry("freshKey", "2026-02-10T00:00:00Z"));

    String archived =
        Files.readString(
            ConfigurationCatalogAuditStore.rotatedFile(file), StandardCharsets.UTF_8);
    assertTrue(archived.contains("\"key\":\"archived3\""), "newest archived record must survive");
    assertFalse(archived.contains("archived1"), "oversized archive must trim oldest first");
    assertFalse(archived.contains("archived2"), "oversized archive must trim oldest first");
    assertEquals(1, store.stats().rotatedCount());
    assertEquals(1, store.stats().retainedCount());
  }

  @Test
  void zeroRotatedBoundCountsPrunedWithoutArchiving() {
    Path file = tempDir.resolve("audit.jsonl");
    ConfigurationCatalogAuditStore store =
        storeWithPolicy(file, 1, 0, 0, Instant.parse("2026-02-10T00:00:00Z"));

    store.append(entry("key1", "2026-02-01T00:00:01Z"));
    store.append(entry("key2", "2026-02-01T00:00:02Z"));

    assertFalse(Files.isRegularFile(ConfigurationCatalogAuditStore.rotatedFile(file)));
    ConfigurationCatalogAuditStore.AuditStats stats = store.stats();
    assertEquals(1, stats.retainedCount());
    assertEquals(0, stats.rotatedCount());
    assertEquals(1, stats.prunedCount());
    assertTrue(stats.pruningOccurred());
  }
}
