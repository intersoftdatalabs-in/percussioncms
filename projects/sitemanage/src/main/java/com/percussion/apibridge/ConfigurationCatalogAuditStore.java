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

import com.percussion.rest.configcatalog.ConfigurationCatalogAuditEntry;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Supplier;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Durable JSON-lines store for configuration change audit history (#9190): one flat JSON object
 * per line under {@code rxconfig/Server/configuration-catalog-audit.jsonl} (next to the
 * {@code server.properties} / {@code config.xml} files whose changes it records). Every record is
 * written already secret-masked by the adaptor — this store never sees raw secret values.
 *
 * <p>Appends are serialized (synchronized) and rewrite the file atomically via a same-directory
 * temp file + move ({@link ConfigurationCatalogFileStore#atomicWrite}), so a crash or partial
 * write cannot leave a truncated JSON line. Retention is bounded to {@link #MAX_AUDIT_ENTRIES}
 * newest records; older records are dropped on append. Reads tolerate a missing file (empty) and
 * skip individual malformed lines (logged) so one corrupt record never hides the rest.
 */
final class ConfigurationCatalogAuditStore {

  private static final Logger log = LogManager.getLogger(ConfigurationCatalogAuditStore.class);

  /** Default audit file name, resolved under {@code rxconfig/Server}. */
  static final String AUDIT_FILE_NAME = "configuration-catalog-audit.jsonl";

  /** Maximum durable audit records retained; oldest records are dropped on append (#9190). */
  static final int MAX_AUDIT_ENTRIES = 2000;

  private static final ObjectMapper MAPPER = JsonMapper.builder().build();

  private final Supplier<Path> auditFile;
  private final int maxEntries;

  ConfigurationCatalogAuditStore(Supplier<Path> auditFile) {
    this(auditFile, MAX_AUDIT_ENTRIES);
  }

  /** Test seam: explicit retention bound; production uses {@link #MAX_AUDIT_ENTRIES}. */
  ConfigurationCatalogAuditStore(Supplier<Path> auditFile, int maxEntries) {
    this.auditFile = auditFile;
    this.maxEntries = Math.max(1, maxEntries);
  }

  /**
   * Append one masked audit entry, pruning the oldest records beyond the retention bound. The
   * whole file is rewritten atomically so no partial line can survive a failure.
   */
  synchronized void append(ConfigurationCatalogAuditEntry entry) {
    if (entry == null) {
      return;
    }
    Path file = auditFile == null ? null : auditFile.get();
    if (file == null) {
      throw new IllegalStateException("Configuration audit log location unavailable");
    }
    List<ConfigurationCatalogAuditEntry> entries = new ArrayList<>(readAll());
    entries.add(entry);
    int drop = entries.size() - maxEntries;
    if (drop > 0) {
      entries = new ArrayList<>(entries.subList(drop, entries.size()));
    }
    StringBuilder text = new StringBuilder();
    for (ConfigurationCatalogAuditEntry item : entries) {
      text.append(MAPPER.writeValueAsString(toNode(item))).append('\n');
    }
    try {
      ConfigurationCatalogFileStore.atomicWrite(
          file, text.toString().getBytes(StandardCharsets.UTF_8), null);
    } catch (IOException e) {
      throw new IllegalStateException(
          "Unable to persist configuration audit history: " + e.getMessage(), e);
    }
  }

  /**
   * Read all retained audit entries in append order (oldest first). A missing file is an empty
   * history; a store that cannot be read raises {@link IllegalStateException} rather than
   * silently reporting no changes. Malformed lines are skipped with a warning.
   */
  synchronized List<ConfigurationCatalogAuditEntry> readAll() {
    Path file = auditFile == null ? null : auditFile.get();
    if (file == null || !Files.isRegularFile(file)) {
      return new ArrayList<>();
    }
    List<String> lines;
    try {
      lines = Files.readAllLines(file, StandardCharsets.UTF_8);
    } catch (IOException e) {
      throw new IllegalStateException(
          "Unable to read configuration audit history: " + e.getMessage(), e);
    }
    List<ConfigurationCatalogAuditEntry> entries = new ArrayList<>(lines.size());
    for (String line : lines) {
      if (line == null || line.isBlank()) {
        continue;
      }
      try {
        JsonNode node = MAPPER.readTree(line);
        ConfigurationCatalogAuditEntry entry = fromNode(node);
        if (entry != null) {
          entries.add(entry);
        }
      } catch (RuntimeException e) {
        // One corrupt line must not hide the rest of the audit history.
        log.warn("Skipping unreadable configuration audit entry: {}", e.getMessage());
      }
    }
    return entries;
  }

  private static ObjectNode toNode(ConfigurationCatalogAuditEntry entry) {
    ObjectNode node = MAPPER.createObjectNode();
    putIfPresent(node, "key", entry.getKey());
    putIfPresent(node, "action", entry.getAction());
    putIfPresent(node, "actor", entry.getActor());
    putIfPresent(node, "timestamp", entry.getTimestamp());
    putIfPresent(node, "sourceFile", entry.getSourceFile());
    putIfPresent(node, "oldValueMasked", entry.getOldValueMasked());
    putIfPresent(node, "newValueMasked", entry.getNewValueMasked());
    if (entry.getRestartRequired() != null) {
      node.put("restartRequired", entry.getRestartRequired());
    }
    putIfPresent(node, "backupFileName", entry.getBackupFileName());
    return node;
  }

  private static void putIfPresent(ObjectNode node, String field, String value) {
    if (value != null) {
      node.put(field, value);
    }
  }

  private static ConfigurationCatalogAuditEntry fromNode(JsonNode node) {
    if (node == null || !node.isObject()) {
      return null;
    }
    ConfigurationCatalogAuditEntry entry = new ConfigurationCatalogAuditEntry();
    entry.setKey(textOrNull(node, "key"));
    entry.setAction(textOrNull(node, "action"));
    entry.setActor(textOrNull(node, "actor"));
    entry.setTimestamp(textOrNull(node, "timestamp"));
    entry.setSourceFile(textOrNull(node, "sourceFile"));
    entry.setOldValueMasked(textOrNull(node, "oldValueMasked"));
    entry.setNewValueMasked(textOrNull(node, "newValueMasked"));
    JsonNode restart = node.get("restartRequired");
    if (restart != null && restart.isBoolean()) {
      entry.setRestartRequired(restart.booleanValue());
    }
    entry.setBackupFileName(textOrNull(node, "backupFileName"));
    if (entry.getKey() == null && entry.getAction() == null && entry.getTimestamp() == null) {
      return null;
    }
    return entry;
  }

  private static String textOrNull(JsonNode node, String field) {
    JsonNode value = node.get(field);
    return value != null && value.isString() ? value.stringValue() : null;
  }
}
