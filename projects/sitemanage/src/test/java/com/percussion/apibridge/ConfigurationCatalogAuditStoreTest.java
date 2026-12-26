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
}
