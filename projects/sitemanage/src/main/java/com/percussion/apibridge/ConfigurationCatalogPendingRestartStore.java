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

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TreeMap;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * Durable sidecar store for configuration-catalog pending-restart state (#9189).
 *
 * <p>Replaces the adaptor's in-memory-only {@code pendingRestartKeys} set: every restart-required
 * edit records {@code key}, {@code changedBy}, {@code changedAt}, and the {@code bootId} /
 * {@code nodeId} of the node that made the edit in a small file sitting beside {@code
 * server.properties} in the rxconfig Server directory (cluster nodes sharing that directory share
 * this file, so a pending edit made on one node is visible on its peers). The file is rewritten
 * atomically (same-directory temp + move, via {@link ConfigurationCatalogFileStore#atomicWrite})
 * on every change.
 *
 * <p>Format (v1, one record per line, tab-separated):
 *
 * <pre>
 * # percussion configuration-catalog pending-restart v1
 * &lt;key&gt;\t&lt;changedAt ISO-8601&gt;\t&lt;base64url bootId&gt;\t&lt;base64url nodeId&gt;\t&lt;base64url changedBy&gt;
 * </pre>
 *
 * <p>Keys are catalog keys (ASCII {@code [A-Za-z0-9._-]} only — anything else is skipped on load);
 * free-text fields are Base64url-encoded so actor names / node ids containing separators, spaces,
 * or non-ASCII can never corrupt the line structure. <b>No configuration values are ever stored
 * here</b> — secret entries record only the same metadata as every other key, so nothing secret
 * can leak through this file. Malformed lines are skipped (and logged) rather than failing the
 * whole load, so a torn or hand-edited line degrades to "that key is not pending" instead of a
 * broken catalog.
 */
final class ConfigurationCatalogPendingRestartStore {

  private static final Logger log =
      LogManager.getLogger(ConfigurationCatalogPendingRestartStore.class);

  /** Sidecar file name beside {@code server.properties} in the rxconfig Server directory. */
  static final String FILE_NAME = "configuration-catalog-pending-restart.properties";

  private static final String HEADER = "# percussion configuration-catalog pending-restart v1";

  /** One durable pending-restart record. {@code bootId}/{@code nodeId} may be blank if unknown. */
  record PendingRestart(
      String key, String changedBy, Instant changedAt, String bootId, String nodeId) {}

  private ConfigurationCatalogPendingRestartStore() {}

  /**
   * Load all pending-restart records from {@code file}. A missing, unreadable, or malformed file
   * degrades to the records that could be parsed (empty when none) — this method never throws, so
   * a sidecar problem can never break catalog reads/writes.
   */
  static Map<String, PendingRestart> load(Path file) {
    if (file == null || !Files.isRegularFile(file)) {
      return Map.of();
    }
    String content;
    try {
      // Portable string read; line splitting tolerates CRLF on Windows.
      content = Files.readString(file, StandardCharsets.UTF_8);
    } catch (IOException | RuntimeException e) {
      log.warn(
          "Unable to read configuration pending-restart sidecar {}: {}",
          file.getFileName(),
          e.getMessage());
      return Map.of();
    }
    return parse(content);
  }

  /** Parse sidecar content (pure; package-visible for tests). Malformed lines are skipped. */
  static Map<String, PendingRestart> parse(String content) {
    Map<String, PendingRestart> records = new LinkedHashMap<>();
    if (content == null || content.isEmpty()) {
      return records;
    }
    for (String rawLine : content.split("\\R")) {
      String line = rawLine.trim();
      if (line.isEmpty() || line.startsWith("#")) {
        continue;
      }
      String[] parts = line.split("\t", -1);
      if (parts.length != 5 || !isCatalogKey(parts[0])) {
        log.warn("Skipping malformed configuration pending-restart line: {}", line);
        continue;
      }
      Instant changedAt;
      try {
        changedAt = Instant.parse(parts[1].trim());
      } catch (RuntimeException e) {
        log.warn(
            "Skipping configuration pending-restart line with bad timestamp for key {}: {}",
            parts[0],
            parts[1]);
        continue;
      }
      String bootId = decode(parts[2]);
      String nodeId = decode(parts[3]);
      String changedBy = decode(parts[4]);
      records.put(
          parts[0],
          new PendingRestart(parts[0], changedBy, changedAt, bootId, nodeId));
    }
    return records;
  }

  /**
   * Atomically replace {@code file} with the serialized records (sorted by key for a stable,
   * diff-friendly file). An empty map writes a header-only file — the record of "nothing pending"
   * is itself durable, so a later restart does not resurrect cleared entries from a stale copy.
   */
  static void save(Path file, Map<String, PendingRestart> records) throws IOException {
    ConfigurationCatalogFileStore.atomicWrite(
        file, serialize(records).getBytes(StandardCharsets.UTF_8), null);
  }

  /** Serialize records to sidecar content (pure; package-visible for tests). */
  static String serialize(Map<String, PendingRestart> records) {
    StringBuilder out = new StringBuilder(HEADER).append('\n');
    if (records != null) {
      // Sorted by key so concurrent/disjoint edits produce deterministic content.
      for (PendingRestart record : new TreeMap<>(records).values()) {
        if (record == null || !isCatalogKey(record.key())) {
          continue;
        }
        Instant changedAt = record.changedAt() != null ? record.changedAt() : Instant.EPOCH;
        out.append(record.key())
            .append('\t')
            .append(changedAt.toString())
            .append('\t')
            .append(encode(record.bootId()))
            .append('\t')
            .append(encode(record.nodeId()))
            .append('\t')
            .append(encode(record.changedBy()))
            .append('\n');
      }
    }
    return out.toString();
  }

  private static boolean isCatalogKey(String key) {
    return key != null && key.matches("[A-Za-z0-9._-]+");
  }

  private static String encode(String value) {
    if (value == null || value.isEmpty()) {
      return "";
    }
    return Base64.getUrlEncoder()
        .withoutPadding()
        .encodeToString(value.getBytes(StandardCharsets.UTF_8));
  }

  private static String decode(String value) {
    if (value == null || value.isEmpty()) {
      return "";
    }
    try {
      return new String(Base64.getUrlDecoder().decode(value.trim()), StandardCharsets.UTF_8);
    } catch (RuntimeException e) {
      return "";
    }
  }
}
