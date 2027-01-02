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

package com.percussion.rest.test.apibridge;

import com.percussion.rest.configcatalog.ConfigurationCatalogAuditEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogAuditPage;
import com.percussion.rest.configcatalog.ConfigurationCatalogBackupCompare;
import com.percussion.rest.configcatalog.ConfigurationCatalogBackupCompareRow;
import com.percussion.rest.configcatalog.ConfigurationCatalogBackupExport;
import com.percussion.rest.configcatalog.ConfigurationCatalogBulkResetRequest;
import com.percussion.rest.configcatalog.ConfigurationCatalogBulkResetResult;
import com.percussion.rest.configcatalog.ConfigurationCatalogBulkResetRow;
import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogExport;
import com.percussion.rest.configcatalog.ConfigurationCatalogFacets;
import com.percussion.rest.configcatalog.ConfigurationCatalogHistoryEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportRequest;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportResult;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportRow;
import com.percussion.rest.configcatalog.ConfigurationCatalogPendingRestartClearRequest;
import com.percussion.rest.configcatalog.ConfigurationCatalogPendingRestartClearResult;
import com.percussion.rest.configcatalog.ConfigurationCatalogPendingRestartEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogRollbackDiff;
import com.percussion.rest.configcatalog.ConfigurationCatalogRollbackDiffRow;
import com.percussion.rest.configcatalog.IConfigurationCatalogAdaptor;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * Test adaptor for the configuration catalog API bridge (MainTest Spring context, #9029 Slice 1).
 * Returns masked sample entries only — never a raw secret.
 */
@Component
@Lazy
public class TestConfigurationCatalogAdaptor implements IConfigurationCatalogAdaptor {

  @Override
  public List<ConfigurationCatalogEntry> listEntries(
      String query,
      String category,
      String sourceFile,
      Boolean modifiedOnly,
      Boolean pendingRestart,
      Boolean readOnly,
      String visibility) {
    String q = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
    String cat = category == null ? "" : category.trim();
    String src = sourceFile == null ? "" : sourceFile.trim();
    String vis = visibility == null ? "" : visibility.trim();
    if (!vis.isEmpty()
        && !"ADMIN".equalsIgnoreCase(vis)
        && !"DEVELOPER".equalsIgnoreCase(vis)) {
      throw new IllegalArgumentException(
          "Invalid visibility '" + vis + "': expected ADMIN or DEVELOPER");
    }
    List<ConfigurationCatalogEntry> out = new ArrayList<>();
    for (ConfigurationCatalogEntry entry : sampleEntries()) {
      if (!cat.isEmpty() && !cat.equalsIgnoreCase(entry.getCategory())) {
        continue;
      }
      if (!src.isEmpty() && !src.equalsIgnoreCase(entry.getSourceFile())) {
        continue;
      }
      if (!vis.isEmpty() && !vis.equalsIgnoreCase(entry.getVisibility())) {
        continue;
      }
      if (readOnly != null && Boolean.TRUE.equals(entry.getReadOnly()) != readOnly) {
        continue;
      }
      if (Boolean.TRUE.equals(modifiedOnly)
          && !Boolean.TRUE.equals(entry.getModifiedFromDefault())) {
        continue;
      }
      if (pendingRestart != null
          && !pendingRestart.equals(Boolean.TRUE.equals(entry.getPendingRestart()))) {
        continue;
      }
      if (!q.isEmpty()
          && !containsIgnoreCase(entry.getKey(), q)
          && !containsIgnoreCase(entry.getDisplayName(), q)
          && !containsIgnoreCase(entry.getCategory(), q)
          && !containsIgnoreCase(entry.getSourceFile(), q)) {
        continue;
      }
      out.add(entry);
    }
    return out;
  }

  private static boolean containsIgnoreCase(String value, String lowerQuery) {
    return value != null && value.toLowerCase(Locale.ROOT).contains(lowerQuery);
  }

  @Override
  public ConfigurationCatalogFacets facets() {
    List<ConfigurationCatalogEntry> entries = sampleEntries();
    ConfigurationCatalogFacets facets = new ConfigurationCatalogFacets();
    facets.setCategories(
        entries.stream()
            .map(ConfigurationCatalogEntry::getCategory)
            .filter(c -> c != null && !c.isBlank())
            .distinct()
            .sorted(String.CASE_INSENSITIVE_ORDER)
            .toList());
    facets.setSourceFiles(
        entries.stream()
            .map(ConfigurationCatalogEntry::getSourceFile)
            .filter(s -> s != null && !s.isBlank())
            .distinct()
            .sorted(String.CASE_INSENSITIVE_ORDER)
            .toList());
    int readOnlyCount =
        (int) entries.stream().filter(e -> Boolean.TRUE.equals(e.getReadOnly())).count();
    facets.setTotal(entries.size());
    facets.setModifiedCount(
        (int) entries.stream().filter(e -> Boolean.TRUE.equals(e.getModifiedFromDefault())).count());
    facets.setPendingRestartCount(
        (int) entries.stream().filter(e -> Boolean.TRUE.equals(e.getPendingRestart())).count());
    facets.setReadOnlyCount(readOnlyCount);
    facets.setWritableCount(entries.size() - readOnlyCount);
    // Facet filters (#9908): counts/types over the sample entries, same derivation as production.
    facets.setSecretCount(
        (int) entries.stream().filter(e -> Boolean.TRUE.equals(e.getSecret())).count());
    facets.setRestartRequiredCount(
        (int) entries.stream().filter(e -> Boolean.TRUE.equals(e.getRestartRequired())).count());
    facets.setTypes(
        entries.stream()
            .map(ConfigurationCatalogEntry::getDataType)
            .filter(t -> t != null && !t.isBlank())
            .collect(
                java.util.stream.Collectors.toCollection(
                    () -> new java.util.TreeSet<>(String.CASE_INSENSITIVE_ORDER)))
            .stream()
            .toList());
    return facets;
  }

  private static List<ConfigurationCatalogEntry> sampleEntries() {
    ConfigurationCatalogEntry port = new ConfigurationCatalogEntry();
    port.setKey("bindPort");
    port.setDisplayName("Bind port");
    port.setCategory("Server");
    port.setSourceFile("server.properties");
    port.setDataType("integer");
    port.setDefaultValue("9992");
    port.setCurrentValue("9992");
    port.setSecret(false);
    port.setRestartRequired(true);
    port.setVisibility("ADMIN");
    port.setModifiedFromDefault(false);

    ConfigurationCatalogEntry mailPassword = new ConfigurationCatalogEntry();
    mailPassword.setKey("auth.mail.password");
    mailPassword.setDisplayName("Auth mail password");
    mailPassword.setCategory("Server");
    mailPassword.setSourceFile("server.properties");
    mailPassword.setDataType("string");
    mailPassword.setSecret(true);
    mailPassword.setSecretConfigured(true);
    mailPassword.setCurrentValue(ConfigurationCatalogEntry.MASKED_VALUE);
    mailPassword.setRestartRequired(true);
    mailPassword.setVisibility("ADMIN");
    mailPassword.setModifiedFromDefault(true);
    port.setPendingRestart(false);
    mailPassword.setPendingRestart(false);

    // Read-only domain sample (#9122): discovered log4j2 entry; writable-domain peers above
    // and this entry both carry an explicit readOnly flag.
    ConfigurationCatalogEntry loggerLevel = new ConfigurationCatalogEntry();
    loggerLevel.setKey("log4j2.logger.com.percussion.level");
    loggerLevel.setDisplayName("Logger level: com.percussion");
    loggerLevel.setCategory("Logging");
    loggerLevel.setSourceFile("log4j2.xml");
    loggerLevel.setDataType("string");
    loggerLevel.setCurrentValue("info");
    loggerLevel.setSecret(false);
    loggerLevel.setRestartRequired(true);
    loggerLevel.setVisibility("DEVELOPER");
    loggerLevel.setModifiedFromDefault(false);
    loggerLevel.setPendingRestart(false);
    loggerLevel.setReadOnly(true);
    port.setReadOnly(false);
    mailPassword.setReadOnly(false);
    return List.of(port, mailPassword, loggerLevel);
  }

  @Override
  public ConfigurationCatalogExport exportEntries(
      String query,
      String category,
      String sourceFile,
      Boolean modifiedOnly,
      Boolean pendingRestart,
      Boolean readOnly,
      String visibility) {
    // Test stub (#9068/#9558): same masked sample entries and browse-filter semantics as the
    // list stub, fixed timestamp so context/snapshot consumers stay deterministic. Secrets are
    // already masked above.
    return new ConfigurationCatalogExport(
        ConfigurationCatalogExport.SCHEMA_VERSION,
        "2026-01-01T00:00:00Z",
        listEntries(query, category, sourceFile, modifiedOnly, pendingRestart, readOnly, visibility));
  }

  @Override
  public ConfigurationCatalogImportResult importEntries(
      ConfigurationCatalogImportRequest request) {
    // Test stub (#9120): deterministic dry-run diff over the masked sample entries. Secret
    // sentinels are skipped and no raw secret is ever echoed or persisted.
    List<ConfigurationCatalogEntry> current = listEntries(null, null, null);
    List<ConfigurationCatalogImportRow> rows = new ArrayList<>();
    if (request != null && request.getEntries() != null) {
      for (ConfigurationCatalogEntry proposed : request.getEntries()) {
        String key = proposed != null ? proposed.getKey() : null;
        ConfigurationCatalogEntry existing =
            key == null
                ? null
                : current.stream().filter(e -> e.getKey().equals(key)).findFirst().orElse(null);
        ConfigurationCatalogImportRow row = new ConfigurationCatalogImportRow();
        row.setKey(key);
        if (existing == null) {
          row.setStatus(ConfigurationCatalogImportRow.STATUS_UNKNOWN_KEY);
          row.setValidationError("Unknown configuration key '" + key + "'");
          row.setCurrentValue(null);
          row.setProposedValue(null);
        } else {
          row.setSourceFile(existing.getSourceFile());
          row.setRestartRequired(existing.getRestartRequired());
          row.setCurrentValue(existing.getCurrentValue());
          if (Boolean.TRUE.equals(existing.getSecret())) {
            row.setStatus(ConfigurationCatalogImportRow.STATUS_SKIPPED_SECRET);
            row.setProposedValue(ConfigurationCatalogEntry.MASKED_VALUE);
          } else if (Boolean.TRUE.equals(existing.getReadOnly())) {
            // Test stub (#9122): mirror production — restated values are UNCHANGED, differing
            // proposed values are INVALID (read-only domains are never import-written).
            String proposedValue = proposed.getCurrentValue();
            row.setProposedValue(proposedValue);
            if (java.util.Objects.equals(existing.getCurrentValue(), proposedValue)) {
              row.setStatus(ConfigurationCatalogImportRow.STATUS_UNCHANGED);
            } else {
              row.setStatus(ConfigurationCatalogImportRow.STATUS_INVALID);
              row.setValidationError(
                  "Configuration key '" + key + "' is read-only and cannot be changed by import");
            }
          } else {
            String proposedValue = proposed.getCurrentValue();
            row.setProposedValue(proposedValue);
            row.setStatus(
                Objects.equals(existing.getCurrentValue(), proposedValue)
                    ? ConfigurationCatalogImportRow.STATUS_UNCHANGED
                    : ConfigurationCatalogImportRow.STATUS_CHANGED);
          }
        }
        // Test stub (#9703): mirror production selective mode — mark selected membership and
        // count only selected CHANGED rows as applied.
        if (request != null && request.getSelectedKeys() != null) {
          row.setSelected(key != null && request.getSelectedKeys().contains(key.trim()));
        }
        rows.add(row);
      }
    }
    int changed = countStatus(rows, ConfigurationCatalogImportRow.STATUS_CHANGED);
    int unchanged = countStatus(rows, ConfigurationCatalogImportRow.STATUS_UNCHANGED);
    int invalid =
        countStatus(rows, ConfigurationCatalogImportRow.STATUS_UNKNOWN_KEY)
            + countStatus(rows, ConfigurationCatalogImportRow.STATUS_INVALID);
    int skipped = countStatus(rows, ConfigurationCatalogImportRow.STATUS_SKIPPED_SECRET);
    boolean dryRun = request == null || request.isDryRunEnabled();
    boolean selective = request != null && request.getSelectedKeys() != null;
    int selectedCount =
        selective
            ? (int) rows.stream().filter(r -> Boolean.TRUE.equals(r.getSelected())).count()
            : rows.size();
    int appliedChanged =
        selective
            ? (int)
                rows.stream()
                    .filter(
                        r ->
                            ConfigurationCatalogImportRow.STATUS_CHANGED.equals(r.getStatus())
                                && Boolean.TRUE.equals(r.getSelected()))
                    .count()
            : changed;
    ConfigurationCatalogImportResult result = new ConfigurationCatalogImportResult();
    result.setSchemaVersion(ConfigurationCatalogExport.SCHEMA_VERSION);
    result.setDryRun(dryRun);
    result.setApplied(!dryRun);
    result.setRows(rows);
    result.setChangedCount(changed);
    result.setUnchangedCount(unchanged);
    result.setInvalidCount(invalid);
    result.setSkippedCount(skipped);
    result.setExcludedCount(rows.size() - selectedCount);
    result.setSelectedCount(selectedCount);
    result.setAppliedCount(dryRun ? 0 : appliedChanged);
    result.setRestartRequiredKeys(List.of());
    result.setBackupFileNames(List.of());
    return result;
  }

  private static int countStatus(List<ConfigurationCatalogImportRow> rows, String status) {
    return (int) rows.stream().filter(r -> status.equals(r.getStatus())).count();
  }

  @Override
  public ConfigurationCatalogEntry findEntryByKey(String key) {
    if (key == null) {
      return null;
    }
    return listEntries(null, null, null).stream()
        .filter(e -> e.getKey().equals(key))
        .findFirst()
        .orElse(null);
  }

  @Override
  public ConfigurationCatalogEntry updateValue(String key, String newValue) {
    ConfigurationCatalogEntry entry = findEntryByKey(key);
    if (entry == null) {
      return null;
    }
    // Test stub (#9122): mirror the production adaptor — read-only keys reject writes with 405.
    if (Boolean.TRUE.equals(entry.getReadOnly())) {
      throw new WebApplicationException(
          "Configuration key '" + key + "' is read-only and cannot be modified",
          Response.Status.METHOD_NOT_ALLOWED);
    }
    // Test stub: echo the typed value for non-secrets; secrets stay masked (never raw).
    if (!Boolean.TRUE.equals(entry.getSecret()) && newValue != null) {
      entry.setCurrentValue(newValue);
    }
    entry.setPendingRestart(entry.getRestartRequired());
    // Test stub (#9189): mirror production pending metadata on a restart-required update.
    if (Boolean.TRUE.equals(entry.getPendingRestart())) {
      entry.setChangedBy("adminUser");
      entry.setChangedAt("2026-01-01T00:00:00Z");
      entry.setRestartRequiredSince("2026-01-01T00:00:00Z");
    }
    return entry;
  }

  @Override
  public ConfigurationCatalogEntry rollback(String key) {
    return rollback(key, null);
  }

  @Override
  public ConfigurationCatalogEntry rollback(String key, String backupId) {
    ConfigurationCatalogEntry entry = findEntryByKey(key);
    // Test stub (#9122): mirror the production adaptor — read-only keys reject rollback with 405.
    if (entry != null && Boolean.TRUE.equals(entry.getReadOnly())) {
      throw new WebApplicationException(
          "Configuration key '" + key + "' is read-only and cannot be rolled back",
          Response.Status.METHOD_NOT_ALLOWED);
    }
    // Test stub (#9121): mirror the production adaptor — path-traversal backupIds are 400,
    // well-formed backupIds for the key's source file are accepted, anything else is 404.
    if (backupId != null && !backupId.isBlank()) {
      String prefix = entry != null ? entry.getSourceFile() + ".bak." : null;
      if (prefix == null
          || !backupId.startsWith(prefix)
          || backupId.contains("/")
          || backupId.contains("\\")
          || backupId.contains("..")) {
        throw new IllegalArgumentException("Invalid backupId '" + backupId + "'");
      }
      if (!"server.properties.bak.20260101000000000".equals(backupId)) {
        throw new WebApplicationException(
            "No backup '" + backupId + "' for '" + key + "'", Response.Status.NOT_FOUND);
      }
      if (entry != null && !Boolean.TRUE.equals(entry.getSecret())) {
        entry.setCurrentValue("9992");
      }
    }
    return entry;
  }

  @Override
  public ConfigurationCatalogRollbackDiff rollbackDiff(String key, String backupId) {
    ConfigurationCatalogEntry entry = findEntryByKey(key);
    if (entry == null) {
      return null;
    }
    // Test stub (#9702): mirror the production adaptor — read-only keys reject the preview with
    // 405, path-traversal backupIds are 400, and only the known sample snapshot previews.
    if (Boolean.TRUE.equals(entry.getReadOnly())) {
      throw new WebApplicationException(
          "Configuration key '" + key + "' is read-only and cannot be rolled back",
          Response.Status.METHOD_NOT_ALLOWED);
    }
    String resolvedBackupId = entry.getSourceFile() + ".bak.20260101000000000";
    if (backupId != null && !backupId.isBlank()) {
      String trimmed = backupId.trim();
      if (!trimmed.startsWith(entry.getSourceFile() + ".bak.")
          || trimmed.contains("/")
          || trimmed.contains("\\")
          || trimmed.contains("..")) {
        throw new IllegalArgumentException("Invalid backupId '" + trimmed + "'");
      }
      if (!resolvedBackupId.equals(trimmed)) {
        throw new WebApplicationException(
            "No backup '" + trimmed + "' for '" + key + "'", Response.Status.NOT_FOUND);
      }
    }
    // Test stub: the sample bindPort (8080) differs from its snapshot (9992); the sibling secret
    // stays masked. Secrets are never echoed raw.
    List<ConfigurationCatalogRollbackDiffRow> rows = new ArrayList<>();
    if ("bindPort".equals(entry.getKey())) {
      ConfigurationCatalogRollbackDiffRow port = new ConfigurationCatalogRollbackDiffRow();
      port.setKey(entry.getKey());
      port.setSourceFile(entry.getSourceFile());
      port.setCurrentValue(entry.getCurrentValue());
      port.setBackupValue("9992");
      port.setSecret(false);
      port.setRestartRequired(true);
      rows.add(port);
      ConfigurationCatalogRollbackDiffRow secret = new ConfigurationCatalogRollbackDiffRow();
      secret.setKey("auth.mail.password");
      secret.setSourceFile(entry.getSourceFile());
      secret.setCurrentValue(ConfigurationCatalogEntry.MASKED_VALUE);
      secret.setBackupValue(ConfigurationCatalogEntry.MASKED_VALUE);
      secret.setSecret(true);
      secret.setRestartRequired(true);
      rows.add(secret);
    }
    return new ConfigurationCatalogRollbackDiff(
        entry.getKey(),
        entry.getSourceFile(),
        resolvedBackupId,
        "2026-01-01T00:00:00Z",
        rows);
  }

  /** Test stub (#9796): the two known sample snapshots and their bindPort value per snapshot. */
  private static final String STUB_FROM_BACKUP = "server.properties.bak.20260101000000000";
  private static final String STUB_TO_BACKUP = "server.properties.bak.20260102000000000";

  /** Test stub (#9796): mirror production — blank ids are 400, traversal is 400, unknown is 404. */
  private String resolveStubBackupId(ConfigurationCatalogEntry entry, String backupId, String name) {
    if (backupId == null || backupId.isBlank()) {
      throw new IllegalArgumentException(name + " is required");
    }
    String trimmed = backupId.trim();
    if (!trimmed.startsWith(entry.getSourceFile() + ".bak.")
        || trimmed.contains("/")
        || trimmed.contains("\\")
        || trimmed.contains("..")) {
      throw new IllegalArgumentException("Invalid backupId '" + trimmed + "'");
    }
    if (!STUB_FROM_BACKUP.equals(trimmed) && !STUB_TO_BACKUP.equals(trimmed)) {
      throw new WebApplicationException(
          "No backup '" + trimmed + "' for '" + entry.getKey() + "'", Response.Status.NOT_FOUND);
    }
    return trimmed;
  }

  private static String stubBindPortValue(String backupId) {
    return STUB_TO_BACKUP.equals(backupId) ? "8080" : "9992";
  }

  private static String stubBackupTimestamp(String backupId) {
    return STUB_TO_BACKUP.equals(backupId) ? "2026-01-02T00:00:00Z" : "2026-01-01T00:00:00Z";
  }

  @Override
  public ConfigurationCatalogBackupCompare compareBackups(
      String key, String fromBackupId, String toBackupId) {
    ConfigurationCatalogEntry entry = findEntryByKey(key);
    if (entry == null) {
      return null;
    }
    // Test stub (#9796): mirror the production adaptor — read-only keys reject with 405.
    if (Boolean.TRUE.equals(entry.getReadOnly())) {
      throw new WebApplicationException(
          "Configuration key '" + key + "' is read-only and cannot be compared",
          Response.Status.METHOD_NOT_ALLOWED);
    }
    String fromId = resolveStubBackupId(entry, fromBackupId, "fromBackupId");
    String toId = resolveStubBackupId(entry, toBackupId, "toBackupId");
    // Test stub (#9796): file-wide rows over the two known snapshots — bindPort differs
    // (9992 vs 8080) and the secret sibling changed too but stays masked. Same snapshot on
    // both sides yields zero rows, exactly like production.
    List<ConfigurationCatalogBackupCompareRow> rows = new ArrayList<>();
    if (!fromId.equals(toId)) {
      ConfigurationCatalogBackupCompareRow port = new ConfigurationCatalogBackupCompareRow();
      port.setKey("bindPort");
      port.setSourceFile(entry.getSourceFile());
      port.setFromValue(stubBindPortValue(fromId));
      port.setToValue(stubBindPortValue(toId));
      port.setSecret(false);
      port.setRestartRequired(true);
      rows.add(port);
      ConfigurationCatalogBackupCompareRow secret = new ConfigurationCatalogBackupCompareRow();
      secret.setKey("auth.mail.password");
      secret.setSourceFile(entry.getSourceFile());
      secret.setFromValue(ConfigurationCatalogEntry.MASKED_VALUE);
      secret.setToValue(ConfigurationCatalogEntry.MASKED_VALUE);
      secret.setSecret(true);
      secret.setRestartRequired(true);
      rows.add(secret);
    }
    return new ConfigurationCatalogBackupCompare(
        entry.getKey(),
        entry.getSourceFile(),
        fromId,
        toId,
        stubBackupTimestamp(fromId),
        stubBackupTimestamp(toId),
        rows);
  }

  @Override
  public ConfigurationCatalogBackupExport exportBackup(String key, String backupId) {
    ConfigurationCatalogEntry entry = findEntryByKey(key);
    if (entry == null) {
      return null;
    }
    // Test stub (#9796): mirror the production adaptor — read-only keys reject with 405.
    if (Boolean.TRUE.equals(entry.getReadOnly())) {
      throw new WebApplicationException(
          "Configuration key '" + key + "' is read-only and cannot be exported",
          Response.Status.METHOD_NOT_ALLOWED);
    }
    String resolvedId = resolveStubBackupId(entry, backupId, "backupId");
    // Test stub (#9796): snapshot-valued sample entries for the anchor's source file; secrets
    // stay masked and snapshot entries never carry a live concurrency token.
    List<ConfigurationCatalogEntry> entries = new ArrayList<>();
    for (ConfigurationCatalogEntry sample : listEntries(null, null, null)) {
      if (!entry.getSourceFile().equals(sample.getSourceFile())
          || Boolean.TRUE.equals(sample.getReadOnly())) {
        continue;
      }
      if ("bindPort".equals(sample.getKey())) {
        sample.setCurrentValue(stubBindPortValue(resolvedId));
      }
      sample.setConcurrencyToken(null);
      entries.add(sample);
    }
    return new ConfigurationCatalogBackupExport(
        ConfigurationCatalogExport.SCHEMA_VERSION,
        "2026-01-01T00:00:00Z",
        entry.getKey(),
        entry.getSourceFile(),
        resolvedId,
        stubBackupTimestamp(resolvedId),
        entries);
  }

  @Override
  public ConfigurationCatalogAuditPage auditEntries(
      String key,
      String actor,
      String sourceFile,
      String action,
      String since,
      String until,
      int offset,
      int limit) {
    // Test stub (#9190/#9269): deterministic masked audit history, newest first, with the same
    // filter/pagination semantics as the production adaptor (secrets only ever show ********).
    List<ConfigurationCatalogAuditEntry> matching =
        filteredStubEntries(key, actor, sourceFile, action, since, until);
    int safeOffset = Math.max(0, offset);
    int safeLimit = limit <= 0 ? 50 : Math.min(limit, 200);
    int total = matching.size();
    if (safeOffset >= total) {
      return new ConfigurationCatalogAuditPage(List.of(), total, safeOffset, safeLimit);
    }
    int end = Math.min(total, safeOffset + safeLimit);
    return new ConfigurationCatalogAuditPage(
        new ArrayList<>(matching.subList(safeOffset, end)), total, safeOffset, safeLimit);
  }

  @Override
  public List<ConfigurationCatalogAuditEntry> exportAuditEntries(
      String key, String actor, String sourceFile, String action, String since, String until) {
    // Test stub (#9269): the full filtered set via the same path as the stub audit list;
    // entries are already secret-masked, so the export can never carry a raw secret.
    return filteredStubEntries(key, actor, sourceFile, action, since, until);
  }

  private static List<ConfigurationCatalogAuditEntry> filteredStubEntries(
      String key, String actor, String sourceFile, String action, String since, String until) {
    String actionFilter = normalizeStubAction(action);
    Instant sinceInstant = parseStubInstant(since, "since");
    Instant untilInstant = parseStubInstant(until, "until");
    String keyFilter = trimToNull(key);
    String actorFilter = trimToNull(actor);
    String sourceFilter = trimToNull(sourceFile);
    List<ConfigurationCatalogAuditEntry> matching = new ArrayList<>();
    for (ConfigurationCatalogAuditEntry entry : stubAuditEntries()) {
      if (keyFilter != null && !keyFilter.equals(entry.getKey())) {
        continue;
      }
      if (actorFilter != null
          && (entry.getActor() == null || !actorFilter.equalsIgnoreCase(entry.getActor()))) {
        continue;
      }
      if (sourceFilter != null
          && (entry.getSourceFile() == null
              || !sourceFilter.equalsIgnoreCase(entry.getSourceFile()))) {
        continue;
      }
      if (actionFilter != null
          && (entry.getAction() == null || !actionFilter.equalsIgnoreCase(entry.getAction()))) {
        continue;
      }
      if (sinceInstant != null || untilInstant != null) {
        Instant ts = entry.getTimestamp() == null ? null : Instant.parse(entry.getTimestamp());
        if (ts == null
            || (sinceInstant != null && ts.isBefore(sinceInstant))
            || (untilInstant != null && ts.isAfter(untilInstant))) {
          continue;
        }
      }
      matching.add(entry);
    }
    return matching;
  }

  private static String trimToNull(String value) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }

  /**
   * Mirror the production adaptor (#9269, #9481): only UPDATE/IMPORT/ROLLBACK/RESET (any case)
   * are accepted.
   */
  private static String normalizeStubAction(String action) {
    String trimmed = trimToNull(action);
    if (trimmed == null) {
      return null;
    }
    String normalized = trimmed.toUpperCase(java.util.Locale.ROOT);
    if (ConfigurationCatalogAuditEntry.ACTION_UPDATE.equals(normalized)
        || ConfigurationCatalogAuditEntry.ACTION_IMPORT.equals(normalized)
        || ConfigurationCatalogAuditEntry.ACTION_ROLLBACK.equals(normalized)
        || ConfigurationCatalogAuditEntry.ACTION_RESET.equals(normalized)
        || ConfigurationCatalogAuditEntry.ACTION_CLEAR.equals(normalized)) {
      return normalized;
    }
    throw new IllegalArgumentException(
        "Invalid action '" + trimmed + "': expected UPDATE, IMPORT, ROLLBACK, RESET, or CLEAR");
  }

  private static Instant parseStubInstant(String raw, String name) {
    if (raw == null || raw.isBlank()) {
      return null;
    }
    try {
      return Instant.parse(raw.trim());
    } catch (DateTimeParseException e) {
      throw new IllegalArgumentException(
          "Invalid " + name + " timestamp '" + raw.trim() + "': expected an ISO-8601 instant");
    }
  }

  private static List<ConfigurationCatalogAuditEntry> stubAuditEntries() {
    ConfigurationCatalogAuditEntry rollback = new ConfigurationCatalogAuditEntry();
    rollback.setKey("bindPort");
    rollback.setAction("ROLLBACK");
    rollback.setActor("adminUser");
    rollback.setTimestamp("2026-01-03T00:00:00Z");
    rollback.setSourceFile("server.properties");
    rollback.setOldValueMasked("8080");
    rollback.setNewValueMasked("9992");
    rollback.setRestartRequired(true);
    rollback.setBackupFileName("server.properties.bak.20260103000000000");

    ConfigurationCatalogAuditEntry secretUpdate = new ConfigurationCatalogAuditEntry();
    secretUpdate.setKey("auth.mail.password");
    secretUpdate.setAction("UPDATE");
    secretUpdate.setActor("adminUser");
    secretUpdate.setTimestamp("2026-01-02T00:00:00Z");
    secretUpdate.setSourceFile("server.properties");
    secretUpdate.setOldValueMasked(ConfigurationCatalogEntry.MASKED_VALUE);
    secretUpdate.setNewValueMasked(ConfigurationCatalogEntry.MASKED_VALUE);
    secretUpdate.setRestartRequired(true);
    secretUpdate.setBackupFileName("server.properties.bak.20260102000000000");

    ConfigurationCatalogAuditEntry update = new ConfigurationCatalogAuditEntry();
    update.setKey("bindPort");
    update.setAction("UPDATE");
    update.setActor("adminUser");
    update.setTimestamp("2026-01-01T00:00:00Z");
    update.setSourceFile("server.properties");
    update.setOldValueMasked("9992");
    update.setNewValueMasked("8080");
    update.setRestartRequired(true);
    update.setBackupFileName("server.properties.bak.20260101000000000");
    return List.of(rollback, secretUpdate, update);
  }

  @Override
  public ConfigurationCatalogEntry resetToDefault(String key) {
    ConfigurationCatalogEntry entry = findEntryByKey(key);
    if (entry == null) {
      return null;
    }
    // Test stub (#9481): mirror the production adaptor — read-only keys reject reset with 405.
    if (Boolean.TRUE.equals(entry.getReadOnly())) {
      throw new WebApplicationException(
          "Configuration key '" + key + "' is read-only and cannot be reset",
          Response.Status.METHOD_NOT_ALLOWED);
    }
    // Test stub (#9481): restore the sample default; secrets stay masked (never raw).
    if (!Boolean.TRUE.equals(entry.getSecret())) {
      entry.setCurrentValue(entry.getDefaultValue());
    }
    entry.setModifiedFromDefault(false);
    entry.setPendingRestart(entry.getRestartRequired());
    if (Boolean.TRUE.equals(entry.getPendingRestart())) {
      entry.setChangedBy("adminUser");
      entry.setChangedAt("2026-01-01T00:00:00Z");
      entry.setRestartRequiredSince("2026-01-01T00:00:00Z");
    }
    return entry;
  }

  @Override
  public ConfigurationCatalogBulkResetResult resetEntries(
      ConfigurationCatalogBulkResetRequest request) {
    // Test stub (#9655): deterministic preview over the masked sample entries. Unknown keys and
    // read-only entries are reported per row; secrets stay masked (never raw).
    List<ConfigurationCatalogEntry> current = listEntries(null, null, null);
    List<ConfigurationCatalogBulkResetRow> rows = new ArrayList<>();
    if (request != null && request.getKeys() != null) {
      for (String rawKey : request.getKeys()) {
        String key = rawKey == null ? null : rawKey.trim();
        ConfigurationCatalogEntry existing =
            key == null
                ? null
                : current.stream().filter(e -> e.getKey().equals(key)).findFirst().orElse(null);
        ConfigurationCatalogBulkResetRow row = new ConfigurationCatalogBulkResetRow();
        row.setKey(key);
        if (existing == null) {
          row.setStatus(ConfigurationCatalogBulkResetRow.STATUS_UNKNOWN_KEY);
          row.setValidationError("Unknown configuration key '" + key + "'");
        } else {
          row.setSourceFile(existing.getSourceFile());
          row.setRestartRequired(existing.getRestartRequired());
          row.setCurrentValue(existing.getCurrentValue());
          row.setDefaultValue(existing.getDefaultValue());
          if (Boolean.TRUE.equals(existing.getReadOnly())) {
            row.setStatus(ConfigurationCatalogBulkResetRow.STATUS_READ_ONLY);
            row.setValidationError(
                "Configuration key '" + key + "' is read-only and cannot be reset");
          } else if (Objects.equals(
              existing.getCurrentValue() != null
                  ? existing.getCurrentValue()
                  : existing.getDefaultValue(),
              existing.getDefaultValue())) {
            row.setStatus(ConfigurationCatalogBulkResetRow.STATUS_UNCHANGED);
          } else {
            row.setStatus(ConfigurationCatalogBulkResetRow.STATUS_CHANGED);
          }
        }
        rows.add(row);
      }
    }
    int changed = countBulkStatus(rows, ConfigurationCatalogBulkResetRow.STATUS_CHANGED);
    int unchanged = countBulkStatus(rows, ConfigurationCatalogBulkResetRow.STATUS_UNCHANGED);
    int invalid = rows.size() - changed - unchanged;
    boolean dryRun = request == null || request.isDryRunEnabled();
    ConfigurationCatalogBulkResetResult result = new ConfigurationCatalogBulkResetResult();
    result.setDryRun(dryRun);
    result.setApplied(!dryRun);
    result.setRequestedCount(rows.size());
    result.setChangedCount(changed);
    result.setUnchangedCount(unchanged);
    result.setInvalidCount(invalid);
    result.setAppliedCount(dryRun ? 0 : changed);
    result.setRows(rows);
    result.setRestartRequiredKeys(
        rows.stream()
            .filter(
                r ->
                    ConfigurationCatalogBulkResetRow.STATUS_CHANGED.equals(r.getStatus())
                        && Boolean.TRUE.equals(r.getRestartRequired()))
            .map(ConfigurationCatalogBulkResetRow::getKey)
            .toList());
    result.setBackupFileNames(List.of());
    return result;
  }

  private static int countBulkStatus(
      List<ConfigurationCatalogBulkResetRow> rows, String status) {
    return (int) rows.stream().filter(r -> status.equals(r.getStatus())).count();
  }

  private static List<ConfigurationCatalogPendingRestartEntry> samplePendingRestarts() {
    // Test stub (#9704): one deterministic pending-restart record with cluster metadata only.
    return List.of(
        new ConfigurationCatalogPendingRestartEntry(
            "bindPort", "node-a", "adminUser", "2026-01-01T00:00:00Z"));
  }

  @Override
  public List<ConfigurationCatalogPendingRestartEntry> pendingRestarts() {
    return samplePendingRestarts();
  }

  @Override
  public ConfigurationCatalogPendingRestartClearResult clearPendingRestarts(
      ConfigurationCatalogPendingRestartClearRequest request) {
    // Test stub (#9704): mirrors the production selector validation and deterministic clear.
    if (request == null) {
      throw new IllegalArgumentException("Clear request payload is required");
    }
    List<String> keys = new ArrayList<>();
    if (request.getKeys() != null) {
      for (String raw : request.getKeys()) {
        if (raw == null || raw.isBlank()) {
          throw new IllegalArgumentException("keys must not contain blank entries");
        }
        String trimmed = raw.trim();
        if (!keys.contains(trimmed)) {
          keys.add(trimmed);
        }
      }
    }
    String nodeId = request.getNodeId() == null ? null : request.getNodeId().trim();
    if (request.getNodeId() != null && nodeId.isEmpty()) {
      throw new IllegalArgumentException("nodeId must not be blank");
    }
    boolean hasKeys = !keys.isEmpty();
    boolean hasNode = nodeId != null;
    if (hasKeys && hasNode) {
      throw new IllegalArgumentException("Provide either keys or nodeId, not both");
    }
    if (!hasKeys && !hasNode) {
      throw new IllegalArgumentException("Provide keys or nodeId to clear");
    }
    List<ConfigurationCatalogPendingRestartEntry> cleared = new ArrayList<>();
    for (ConfigurationCatalogPendingRestartEntry entry : samplePendingRestarts()) {
      boolean matches =
          hasNode ? nodeId.equals(entry.getNodeId()) : keys.contains(entry.getKey());
      if (matches) {
        cleared.add(entry);
      }
    }
    return new ConfigurationCatalogPendingRestartClearResult(
        cleared.stream().map(entry -> entry.getKey()).toList(),
        cleared,
        cleared.size(),
        Math.max(0, samplePendingRestarts().size() - cleared.size()));
  }

  @Override
  public List<ConfigurationCatalogHistoryEntry> history(String key) {
    ConfigurationCatalogEntry entry = findEntryByKey(key);
    if (entry == null) {
      return null;
    }
    // Test stub (#9122/#9121): read-only domains have no managed backups.
    if (Boolean.TRUE.equals(entry.getReadOnly())) {
      return List.of();
    }
    // Test stub: one deterministic snapshot whose backup value is the sample default; secret
    // values stay masked exactly like the production adaptor.
    ConfigurationCatalogHistoryEntry snapshot = new ConfigurationCatalogHistoryEntry();
    snapshot.setKey(entry.getKey());
    snapshot.setSourceFile(entry.getSourceFile());
    snapshot.setBackupId(entry.getSourceFile() + ".bak.20260101000000000");
    snapshot.setTimestamp("2026-01-01T00:00:00Z");
    snapshot.setCurrentValue(entry.getCurrentValue());
    snapshot.setBackupValue(
        Boolean.TRUE.equals(entry.getSecret())
            ? ConfigurationCatalogEntry.MASKED_VALUE
            : "9992");
    snapshot.setChanged(!Objects.equals(snapshot.getCurrentValue(), snapshot.getBackupValue()));
    snapshot.setSecret(entry.getSecret());
    snapshot.setRestartRequired(entry.getRestartRequired());
    return List.of(snapshot);
  }
}
