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

import com.percussion.rest.configcatalog.ConfigurationCatalogAuditEntry;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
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
 * written already secret-masked by the adaptor — this store never sees raw secret values, and the
 * rotated archive written here carries the same masked lines.
 *
 * <p>Appends are serialized (synchronized) and rewrite the file atomically via a same-directory
 * temp file + move ({@link ConfigurationCatalogFileStore#atomicWrite}), so a crash or partial
 * write cannot leave a truncated JSON line. Retention is configurable (#9839): the newest {@code
 * maxEntries} records are retained in the main file, records older than {@code maxAgeDays} (when
 * positive) are pruned on append, and every pruned record is rotated into a bounded sibling
 * archive ({@code configuration-catalog-audit-rotated.jsonl}) instead of being silently
 * discarded. A tiny sibling meta file persists the cumulative pruned count so {@link #stats()}
 * can report lifetime pruning even after the bounded archive itself trims. Reads tolerate a
 * missing file (empty) and skip individual malformed lines (logged) so one corrupt record never
 * hides the rest.
 */
final class ConfigurationCatalogAuditStore {

  private static final Logger log = LogManager.getLogger(ConfigurationCatalogAuditStore.class);

  /** Default audit file name, resolved under {@code rxconfig/Server}. */
  static final String AUDIT_FILE_NAME = "configuration-catalog-audit.jsonl";

  /**
   * Maximum durable audit records retained by default; oldest records rotate on append (#9190,
   * configurable via {@code configCatalog.audit.maxEntries} since #9839).
   */
  static final int MAX_AUDIT_ENTRIES = 2000;

  /** Default age retention in days; {@code 0} disables age-based pruning (#9839). */
  static final int DEFAULT_MAX_AGE_DAYS = 0;

  /** Default bound for the rotated archive, in entries; {@code 0} disables rotation (#9839). */
  static final int DEFAULT_ROTATED_MAX_ENTRIES = 2000;

  /**
   * Hard sanity ceilings so a pathological property value cannot balloon rewrite cost. The
   * catalog validation maxima mirror these (#9868 Erlang BLOCK-1) so an accepted catalog value
   * can never promise more history than the store delivers; {@link RetentionPolicy#sanitized()}
   * still clamps hand-edited {@code server.properties} values as defense-in-depth.
   */
  static final int MAX_ENTRIES_CEILING = 100_000;

  static final int MAX_AGE_DAYS_CEILING = 36_500;

  private static final ObjectMapper MAPPER = JsonMapper.builder().build();

  /**
   * Retention policy (#9839): newest {@code maxEntries} records kept in the main file, records
   * with a parseable timestamp older than {@code maxAgeDays} days pruned on append ({@code 0} =
   * no age pruning), and the rotated archive bounded to the newest {@code rotatedMaxEntries}
   * pruned records ({@code 0} = rotation disabled, pruned records are counted but not archived).
   * Values are sanitized on use: non-positive counts fall back to the defaults above and
   * oversized counts clamp to the sanity ceilings.
   */
  record RetentionPolicy(int maxEntries, int maxAgeDays, int rotatedMaxEntries) {

    static RetentionPolicy defaults() {
      return new RetentionPolicy(
          MAX_AUDIT_ENTRIES, DEFAULT_MAX_AGE_DAYS, DEFAULT_ROTATED_MAX_ENTRIES);
    }

    /** Clamp/fallback this policy into safe bounds; never throws. */
    RetentionPolicy sanitized() {
      int entries = maxEntries <= 0 ? MAX_AUDIT_ENTRIES : Math.min(maxEntries, MAX_ENTRIES_CEILING);
      int age = maxAgeDays < 0 ? 0 : Math.min(maxAgeDays, MAX_AGE_DAYS_CEILING);
      int rotated =
          rotatedMaxEntries < 0
              ? DEFAULT_ROTATED_MAX_ENTRIES
              : Math.min(rotatedMaxEntries, MAX_ENTRIES_CEILING);
      return new RetentionPolicy(entries, age, rotated);
    }
  }

  /**
   * Retention health snapshot (#9839): retained count in the main file, the effective limits,
   * oldest/newest retained timestamps (append order; {@code null} when nothing is retained),
   * the rotated-archive entry count, the lifetime pruned count, and whether any pruning has
   * occurred. Carries counts and timestamps only — never record values.
   */
  record AuditStats(
      long retainedCount,
      int maxEntries,
      int maxAgeDays,
      int rotatedMaxEntries,
      long rotatedCount,
      long prunedCount,
      boolean pruningOccurred,
      String oldestTimestamp,
      String newestTimestamp) {}

  private final Supplier<Path> auditFile;
  private final Supplier<RetentionPolicy> retentionPolicy;
  private final Supplier<Instant> clock;

  ConfigurationCatalogAuditStore(Supplier<Path> auditFile) {
    this(auditFile, RetentionPolicy::defaults, Instant::now);
  }

  /** Test seam: explicit retention bound; production uses {@link #MAX_AUDIT_ENTRIES}. */
  ConfigurationCatalogAuditStore(Supplier<Path> auditFile, int maxEntries) {
    this(
        auditFile,
        () -> new RetentionPolicy(maxEntries, DEFAULT_MAX_AGE_DAYS, DEFAULT_ROTATED_MAX_ENTRIES),
        Instant::now);
  }

  /**
   * Production/test seam (#9839): live retention policy (re-read on every append/stats call, so
   * {@code server.properties} edits apply without a restart) plus the age-pruning clock.
   */
  ConfigurationCatalogAuditStore(
      Supplier<Path> auditFile,
      Supplier<RetentionPolicy> retentionPolicy,
      Supplier<Instant> clock) {
    this.auditFile = auditFile;
    this.retentionPolicy =
        retentionPolicy != null ? retentionPolicy : RetentionPolicy::defaults;
    this.clock = clock != null ? clock : Instant::now;
  }

  private RetentionPolicy currentPolicy() {
    try {
      RetentionPolicy policy = retentionPolicy.get();
      return policy != null ? policy.sanitized() : RetentionPolicy.defaults();
    } catch (RuntimeException e) {
      log.warn("Configuration audit retention policy unreadable; using defaults: {}", e.getMessage());
      return RetentionPolicy.defaults();
    }
  }

  /**
   * Append one masked audit entry, rotating the oldest (or age-expired) records beyond the
   * retention policy into the bounded archive instead of silently discarding them (#9839). The
   * whole main file is rewritten atomically so no partial line can survive a failure; archive and
   * meta writes are best-effort and never fail the audited configuration change.
   */
  synchronized void append(ConfigurationCatalogAuditEntry entry) {
    if (entry == null) {
      return;
    }
    Path file = auditFile == null ? null : auditFile.get();
    if (file == null) {
      throw new IllegalStateException("Configuration audit log location unavailable");
    }
    RetentionPolicy policy = currentPolicy();
    List<ConfigurationCatalogAuditEntry> entries = new ArrayList<>(readAll());
    entries.add(entry);
    Instant ageCutoff =
        policy.maxAgeDays() > 0 ? clock.get().minus(policy.maxAgeDays(), ChronoUnit.DAYS) : null;
    PruneResult partition = partitionRetained(entries, policy, ageCutoff);
    List<ConfigurationCatalogAuditEntry> retained = partition.retained();
    List<ConfigurationCatalogAuditEntry> pruned = partition.pruned();
    StringBuilder text = new StringBuilder();
    for (ConfigurationCatalogAuditEntry item : retained) {
      text.append(MAPPER.writeValueAsString(toNode(item))).append('\n');
    }
    try {
      ConfigurationCatalogFileStore.atomicWrite(
          file, text.toString().getBytes(StandardCharsets.UTF_8), null);
    } catch (IOException e) {
      throw new IllegalStateException(
          "Unable to persist configuration audit history: " + e.getMessage(), e);
    }
    enforceArchiveBound(file, pruned, policy);
    if (!pruned.isEmpty()) {
      recordPrunedCount(file, pruned.size());
    }
  }

  /**
   * Retention health snapshot (#9839): retained count/limit, effective age and rotation bounds,
   * first/last retained timestamps (append order), rotated-archive count, and the lifetime pruned
   * count (meta sidecar, floored by the archive count so a lost sidecar still reports pruning).
   * A missing/unreadable archive or meta degrades to zero; an unreadable main file propagates
   * the same {@link IllegalStateException} as {@link #readAll()}.
   */
  synchronized AuditStats stats() {
    RetentionPolicy policy = currentPolicy();
    List<ConfigurationCatalogAuditEntry> retained = readAll();
    long rotatedCount = 0;
    Path file = auditFile == null ? null : auditFile.get();
    if (file != null) {
      try {
        rotatedCount = readEntries(rotatedFile(file)).size();
      } catch (RuntimeException e) {
        // An unreadable archive must not blank the health banner (#9839 review): the retained
        // count and the meta-backed pruned count below still describe retention accurately.
        log.warn("Unreadable configuration audit rotated archive; count unknown: {}", e.getMessage());
        rotatedCount = 0;
      }
    }
    long prunedCount = Math.max(readPrunedTotal(file), rotatedCount);
    return new AuditStats(
        retained.size(),
        policy.maxEntries(),
        policy.maxAgeDays(),
        policy.rotatedMaxEntries(),
        rotatedCount,
        prunedCount,
        prunedCount > 0,
        firstTimestamp(retained),
        lastTimestamp(retained));
  }

  private static String firstTimestamp(List<ConfigurationCatalogAuditEntry> entries) {
    for (ConfigurationCatalogAuditEntry entry : entries) {
      if (entry.getTimestamp() != null) {
        return entry.getTimestamp();
      }
    }
    return null;
  }

  private static String lastTimestamp(List<ConfigurationCatalogAuditEntry> entries) {
    for (int i = entries.size() - 1; i >= 0; i--) {
      if (entries.get(i).getTimestamp() != null) {
        return entries.get(i).getTimestamp();
      }
    }
    return null;
  }

  /** Retained/pruned split of one append candidate list, both in original append order. */
  private record PruneResult(
      List<ConfigurationCatalogAuditEntry> retained, List<ConfigurationCatalogAuditEntry> pruned) {}

  /**
   * Split append candidates into retained vs pruned (#9839): age-expired entries anywhere in the
   * list, plus the oldest not-age-pruned entries beyond {@code maxEntries}. Indices are marked
   * first so both lists preserve original append order when a single append triggers both bounds
   * (the rotated archive then trims its oldest records first).
   */
  private static PruneResult partitionRetained(
      List<ConfigurationCatalogAuditEntry> entries, RetentionPolicy policy, Instant ageCutoff) {
    boolean[] prune = new boolean[entries.size()];
    int retainedCount = 0;
    for (int i = 0; i < entries.size(); i++) {
      if (ageCutoff != null && isBeforeCutoff(entries.get(i).getTimestamp(), ageCutoff)) {
        prune[i] = true;
      } else {
        retainedCount++;
      }
    }
    int excess = retainedCount - policy.maxEntries();
    for (int i = 0; i < entries.size() && excess > 0; i++) {
      if (!prune[i]) {
        prune[i] = true;
        excess--;
      }
    }
    List<ConfigurationCatalogAuditEntry> retained = new ArrayList<>(entries.size());
    List<ConfigurationCatalogAuditEntry> pruned = new ArrayList<>();
    for (int i = 0; i < entries.size(); i++) {
      if (prune[i]) {
        pruned.add(entries.get(i));
      } else {
        retained.add(entries.get(i));
      }
    }
    return new PruneResult(retained, pruned);
  }

  private static boolean isBeforeCutoff(String timestamp, Instant cutoff) {
    if (timestamp == null) {
      return false;
    }
    try {
      return Instant.parse(timestamp).isBefore(cutoff);
    } catch (RuntimeException e) {
      // Unparseable timestamps are kept by age pruning (count pruning still bounds the file).
      return false;
    }
  }

  /**
   * Append pruned records to the bounded rotated archive and enforce its bound (#9839), keeping
   * only the newest {@code rotatedMaxEntries} lines. Enforcement runs on every append —
   * independently of whether this append pruned anything — so lowering the archive limit takes
   * effect on the next append instead of lingering until the main file prunes again (review).
   * Best-effort: failures are logged loudly but never fail the audited change — the main file
   * write already succeeded and the pruned count is still recorded.
   */
  private void enforceArchiveBound(Path file, List<ConfigurationCatalogAuditEntry> pruned,
      RetentionPolicy policy) {
    Path rotated = rotatedFile(file);
    boolean archiveExists = Files.isRegularFile(rotated);
    if (policy.rotatedMaxEntries() <= 0 && !archiveExists) {
      return;
    }
    if (pruned.isEmpty() && !archiveExists) {
      return;
    }
    try {
      List<ConfigurationCatalogAuditEntry> archived = readEntries(rotated);
      archived.addAll(pruned);
      int excess = archived.size() - policy.rotatedMaxEntries();
      if (excess <= 0 && pruned.isEmpty()) {
        return;
      }
      if (excess > 0) {
        archived = new ArrayList<>(archived.subList(excess, archived.size()));
      }
      StringBuilder text = new StringBuilder();
      for (ConfigurationCatalogAuditEntry item : archived) {
        text.append(MAPPER.writeValueAsString(toNode(item))).append('\n');
      }
      ConfigurationCatalogFileStore.atomicWrite(
          rotated, text.toString().getBytes(StandardCharsets.UTF_8), null);
    } catch (IOException | RuntimeException e) {
      log.warn(
          "Failed to maintain configuration audit rotated archive ({} newly pruned): {}",
          pruned.size(),
          e.getMessage());
    }
  }

  /** Persist the incremented lifetime pruned count in the sibling meta file (best-effort). */
  private void recordPrunedCount(Path file, int increment) {
    try {
      Path meta = metaFile(file);
      long total = readPrunedTotal(file) + increment;
      ObjectNode node = MAPPER.createObjectNode();
      node.put("prunedTotal", total);
      ConfigurationCatalogFileStore.atomicWrite(
          meta, MAPPER.writeValueAsString(node).getBytes(StandardCharsets.UTF_8), null);
    } catch (IOException | RuntimeException e) {
      log.warn("Failed to persist configuration audit pruned count: {}", e.getMessage());
    }
  }

  private long readPrunedTotal(Path file) {
    Path meta = file == null ? null : metaFile(file);
    if (meta == null || !Files.isRegularFile(meta)) {
      return 0;
    }
    try {
      JsonNode node = MAPPER.readTree(Files.readString(meta, StandardCharsets.UTF_8));
      JsonNode total = node == null ? null : node.get("prunedTotal");
      return total != null && total.isNumber() ? Math.max(0L, total.longValue()) : 0;
    } catch (IOException | RuntimeException e) {
      log.warn("Unreadable configuration audit meta file; pruned count reset: {}", e.getMessage());
      return 0;
    }
  }

  /** Sibling archive for pruned records: {@code <base>-rotated.jsonl} next to the main file. */
  static Path rotatedFile(Path file) {
    return siblingWithSuffix(file, "-rotated.jsonl");
  }

  /** Sibling meta sidecar holding the lifetime pruned count: {@code <base>-meta.json}. */
  static Path metaFile(Path file) {
    return siblingWithSuffix(file, "-meta.json");
  }

  private static Path siblingWithSuffix(Path file, String suffix) {
    String name = file.getFileName().toString();
    String base =
        name.endsWith(".jsonl") ? name.substring(0, name.length() - ".jsonl".length()) : name;
    return file.resolveSibling(base + suffix);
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
    try {
      return readEntries(file);
    } catch (RuntimeException e) {
      if (e instanceof IllegalStateException) {
        throw e;
      }
      throw new IllegalStateException(
          "Unable to read configuration audit history: " + e.getMessage(), e);
    }
  }

  private List<ConfigurationCatalogAuditEntry> readEntries(Path file) {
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
