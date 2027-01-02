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

package com.percussion.rest.configcatalog;

import java.util.List;

/**
 * Adaptor for the centralized configuration catalog (#9029 Slice 1 read; Slice 2 typed writes).
 * Implemented in sitemanage ({@code ConfigurationCatalogAdaptor}); read requires Admin or Designer
 * role there, writes require Admin. Secret values are always masked — implementations must never
 * return a raw secret.
 */
public interface IConfigurationCatalogAdaptor {

  /**
   * Search/list catalog entries.
   *
   * @param query free text matched against key, display name, description, category, source file;
   *     blank/null matches all
   * @param category exact category filter (case-insensitive); blank/null matches all
   * @param sourceFile exact source-file filter (case-insensitive); blank/null matches all
   * @return matching entries with masked secret values, never {@code null}
   */
  default List<ConfigurationCatalogEntry> listEntries(
      String query, String category, String sourceFile) {
    return listEntries(query, category, sourceFile, null, null, null, null);
  }

  /**
   * Search/list catalog entries with server-side browse filters (#9482, child of #9029). The
   * browse filters combine with (AND) the free-text/category/source-file filters and preserve the
   * read RBAC and visibility rules: Designer-only callers never receive ADMIN-visibility entries
   * regardless of the requested {@code visibility} filter.
   *
   * @param query free text matched against key, display name, description, category, source file;
   *     blank/null matches all
   * @param category exact category filter (case-insensitive); blank/null matches all
   * @param sourceFile exact source-file filter (case-insensitive); blank/null matches all
   * @param modifiedOnly when {@code true}, only entries whose live value differs from the shipped
   *     default; {@code null}/{@code false} adds no restriction
   * @param pendingRestart tri-state: {@code true} only pending-restart entries, {@code false}
   *     only entries not pending restart, {@code null} no restriction
   * @param readOnly tri-state: {@code true} only read-only (discovered domain) entries, {@code
   *     false} only writable entries, {@code null} no restriction
   * @param visibility exact primary-visibility filter ({@code ADMIN} or {@code DEVELOPER},
   *     case-insensitive); blank/null matches all. Any other non-blank value raises {@link
   *     IllegalArgumentException} (mapped to 400 by the resource) after the RBAC check.
   * @return matching entries with masked secret values, never {@code null}
   */
  List<ConfigurationCatalogEntry> listEntries(
      String query,
      String category,
      String sourceFile,
      Boolean modifiedOnly,
      Boolean pendingRestart,
      Boolean readOnly,
      String visibility);

  /**
   * Search/list with facet filters (#9908, child of #9029): adds tri-state {@code secret} and
   * {@code restartRequired} filters plus an exact case-insensitive {@code type} (data type)
   * filter on top of {@link #listEntries(String, String, String, Boolean, Boolean, Boolean,
   * String)}. {@code secret}/{@code restartRequired}: {@code true} keeps only matching entries,
   * {@code false} keeps only non-matching entries, {@code null} adds no restriction. {@code type}:
   * blank/null matches all; an unknown type matches nothing (like an unknown category). The
   * default implementation delegates to the 7-arg method and narrows its (already RBAC- and
   * visibility-filtered, secret-masked) entries, so existing implementations and test stubs keep
   * compiling and working unchanged; the production sitemanage adaptor overrides this to filter
   * during enumeration.
   *
   * @return matching entries with masked secret values, never {@code null}
   */
  default List<ConfigurationCatalogEntry> listEntries(
      String query,
      String category,
      String sourceFile,
      Boolean modifiedOnly,
      Boolean pendingRestart,
      Boolean readOnly,
      String visibility,
      Boolean secret,
      Boolean restartRequired,
      String type) {
    List<ConfigurationCatalogEntry> entries =
        listEntries(
            query, category, sourceFile, modifiedOnly, pendingRestart, readOnly, visibility);
    if (entries == null) {
      return null;
    }
    return entries.stream()
        .filter(entry -> matchesFacetFilters(entry, secret, restartRequired, type))
        .toList();
  }

  /** Shared facet narrowing for default adaptor overloads (#9908); null entries never match. */
  static boolean matchesFacetFilters(
      ConfigurationCatalogEntry entry, Boolean secret, Boolean restartRequired, String type) {
    if (entry == null) {
      return false;
    }
    if (secret != null && !secret.equals(Boolean.TRUE.equals(entry.getSecret()))) {
      return false;
    }
    if (restartRequired != null
        && !restartRequired.equals(Boolean.TRUE.equals(entry.getRestartRequired()))) {
      return false;
    }
    if (type != null
        && !type.isBlank()
        && (entry.getDataType() == null || !entry.getDataType().equalsIgnoreCase(type.trim()))) {
      return false;
    }
    return true;
  }

  /**
   * Server-driven browse facets (#9482, child of #9029): distinct visible categories and source
   * files plus summary counts (total, modifiedCount, pendingRestartCount, readOnlyCount,
   * writableCount). Read requires Admin or Designer role and honors the same visibility rules as
   * {@link #listEntries(String, String, String)}: facets never reveal categories or counts derived
   * only from entries hidden from the caller. Counts summarize the full visible catalog (not
   * narrowed by browse filters). Never {@code null}.
   *
   * @return the facets for the caller's visible catalog, never {@code null}
   */
  ConfigurationCatalogFacets facets();

  /**
   * Redacted export snapshot (#9068). Same filters, RBAC, visibility filtering, and secret masking
   * as {@link #listEntries(String, String, String)} — implementations must delegate to that path
   * (or an equivalent one) and never build entries from raw values. The envelope carries the
   * schema version and an ISO-8601 {@code exportedAt} instant from the adaptor clock.
   *
   * @param query free text filter, as for {@link #listEntries(String, String, String)}
   * @param category exact category filter (case-insensitive); blank/null matches all
   * @param sourceFile exact source-file filter (case-insensitive); blank/null matches all
   * @return the export envelope with masked entries, never {@code null}
   */
  default ConfigurationCatalogExport exportEntries(
      String query, String category, String sourceFile) {
    return exportEntries(query, category, sourceFile, null, null, null, null);
  }

  /**
   * Redacted export snapshot with full browse-filter parity (#9558). Identical filters, RBAC,
   * visibility filtering, and secret masking as {@link #listEntries(String, String, String,
   * Boolean, Boolean, Boolean, String)} — implementations must delegate to that path (or an
   * equivalent one) and never build entries from raw values, so the export can never diverge
   * from the browsed view.
   *
   * @param query free text filter, as for {@link #listEntries(String, String, String, Boolean,
   *     Boolean, Boolean, String)}
   * @param category exact category filter (case-insensitive); blank/null matches all
   * @param sourceFile exact source-file filter (case-insensitive); blank/null matches all
   * @param modifiedOnly when {@code true}, only entries modified from the shipped default
   * @param pendingRestart tri-state pending-restart filter, as for the list endpoint
   * @param readOnly tri-state read-only filter, as for the list endpoint
   * @param visibility exact primary-visibility filter ({@code ADMIN} or {@code DEVELOPER});
   *     any other non-blank value raises {@link IllegalArgumentException} after the RBAC check
   * @return the export envelope with masked entries, never {@code null}
   */
  ConfigurationCatalogExport exportEntries(
      String query,
      String category,
      String sourceFile,
      Boolean modifiedOnly,
      Boolean pendingRestart,
      Boolean readOnly,
      String visibility);

  /**
   * Redacted export snapshot with facet-filter parity (#9908): identical filters, RBAC,
   * visibility filtering, and secret masking as {@link #listEntries(String, String, String,
   * Boolean, Boolean, Boolean, String, Boolean, Boolean, String)} — implementations must delegate
   * to that path (or an equivalent one) and never build entries from raw values. The default
   * implementation delegates to the 7-arg export and narrows the masked envelope entries with the
   * same predicate as the list default, so existing implementations keep working unchanged; the
   * production sitemanage adaptor overrides this.
   *
   * @return the export envelope with masked entries, never {@code null}
   */
  default ConfigurationCatalogExport exportEntries(
      String query,
      String category,
      String sourceFile,
      Boolean modifiedOnly,
      Boolean pendingRestart,
      Boolean readOnly,
      String visibility,
      Boolean secret,
      Boolean restartRequired,
      String type) {
    ConfigurationCatalogExport export =
        exportEntries(
            query, category, sourceFile, modifiedOnly, pendingRestart, readOnly, visibility);
    if (export == null || export.getEntries() == null) {
      return export;
    }
    export.setEntries(
        export.getEntries().stream()
            .filter(entry -> matchesFacetFilters(entry, secret, restartRequired, type))
            .toList());
    return export;
  }

  /**
   * Redacted import with dry-run diff and explicit apply (#9120, Slice 3 of #9029). Admin role
   * required — fail-closed 403 before the payload is parsed or any key is looked up. Accepts the
   * redacted export envelope shape ({@code schemaVersion}, {@code entries}) plus a {@code dryRun}
   * flag (default {@code true}).
   *
   * <p>Every key is validated against the catalog: unknown keys, validation failures, and
   * duplicate keys are reported as typed rows (or 400 for malformed payloads). Secret entries
   * whose proposed value is blank or the mask {@code ********} are skipped — a masked sentinel
   * can never overwrite a stored secret. {@code dryRun=true} never touches backing files; {@code
   * dryRun=false} rejects any payload containing invalid/unknown rows with 400 (nothing written),
   * otherwise backs up each touched source file, applies all changes atomically, audit-logs the
   * masked diff per key, and records restart-required keys pending-restart.
   *
   * <p>Selective apply (#9703): when {@link ConfigurationCatalogImportRequest#getSelectedKeys()}
   * is non-null, only the selected payload keys are applicable and only selected invalid/unknown
   * rows block an apply — unselected invalid/unknown rows are reported but neither written nor
   * blocking, so an operator can skip environment-specific or broken rows. Cross-key validation
   * (cache byte-limit and CORS credentials pairs) is evaluated against the combined post-import
   * state of current values plus the selected rows only. Blank/duplicate selection entries and
   * selected keys absent from the payload are 400. A null selection keeps the legacy
   * all-or-nothing behavior above exactly.
   *
   * @param request the import payload and dry-run flag; null is 400 after the RBAC check
   * @return typed per-key diff/validation rows and summary counts, never {@code null}
   */
  ConfigurationCatalogImportResult importEntries(ConfigurationCatalogImportRequest request);

  /**
   * Redacted {@code .properties} import with the same dry-run diff and explicit apply ({@code
   * POST /configcatalog/import} with a {@code text/plain} body, #9561). The text is parsed by
   * {@link ConfigurationCatalogPropertiesParser} into the JSON-pipeline request and delegated to
   * {@link #importEntries(ConfigurationCatalogImportRequest)}, so validation, masked-secret
   * skipping, backups, audit, and rollback semantics are identical to a JSON import of the same
   * entries. Implementations should override this to run the fail-closed Admin check <em>before
   * </em> parsing (the default parses first); the production sitemanage adaptor does.
   *
   * @param propertiesText the raw {@code .properties} payload (export-shaped {@code key=value}
   *     lines; comments and blank lines ignored)
   * @param dryRun {@code true} (also the default when {@code null}) for a preview-only diff;
   *     {@code false} applies after review
   * @return typed per-key diff/validation rows and summary counts, never {@code null}
   */
  default ConfigurationCatalogImportResult importProperties(String propertiesText, Boolean dryRun) {
    return importProperties(propertiesText, dryRun, null);
  }

  /**
   * Selective {@code .properties} import (#9703): identical to {@link #importProperties(String,
   * Boolean)} except the parsed request carries {@code selectedKeys} (repeated or
   * comma-separated {@code ?selectedKeys=} query values flattened by the resource). A {@code
   * null} list keeps the legacy all-or-nothing apply; a non-null list (possibly empty) applies
   * only those keys and lets unselected invalid/unknown rows pass, exactly as {@link
   * #importEntries(ConfigurationCatalogImportRequest)} documents. Implementations should
   * override this to run the fail-closed Admin check <em>before</em> parsing (the default
   * parses first); the production sitemanage adaptor does.
   *
   * @param propertiesText the raw {@code .properties} payload
   * @param dryRun {@code true} (also the default when {@code null}) for a preview-only diff;
   *     {@code false} applies after review
   * @param selectedKeys optional explicit key selection; {@code null} = legacy all-or-nothing
   * @return typed per-key diff/validation rows and summary counts, never {@code null}
   */
  default ConfigurationCatalogImportResult importProperties(
      String propertiesText, Boolean dryRun, List<String> selectedKeys) {
    return importProperties(propertiesText, dryRun, selectedKeys, null);
  }

  /**
   * Selective {@code .properties} import with optional optimistic-concurrency expectations
   * (#9703, #9905): identical to {@link #importProperties(String, Boolean, List)} except the
   * parsed request additionally carries {@code expectedTokens} (key to the preview row's opaque
   * {@code concurrencyToken}, or an exact current value for non-secret keys). On an apply
   * ({@code dryRun=false}) a stale expectation is HTTP 409 with nothing written; {@code null}
   * keeps the legacy unconditional apply. Implementations should override this to run the
   * fail-closed Admin check <em>before</em> parsing (the default parses first); the production
   * sitemanage adaptor does.
   *
   * @param propertiesText the raw {@code .properties} payload
   * @param dryRun {@code true} (also the default when {@code null}) for a preview-only diff;
   *     {@code false} applies after review
   * @param selectedKeys optional explicit key selection; {@code null} = legacy all-or-nothing
   * @param expectedTokens optional per-key concurrency expectations; {@code null} = no check
   * @return typed per-key diff/validation rows and summary counts, never {@code null}
   */
  default ConfigurationCatalogImportResult importProperties(
      String propertiesText,
      Boolean dryRun,
      List<String> selectedKeys,
      java.util.Map<String, String> expectedTokens) {
    return importEntries(
        ConfigurationCatalogPropertiesParser.toImportRequest(
            propertiesText, dryRun, selectedKeys, expectedTokens));
  }

  /**
   * Redacted CSV import with the same dry-run diff and explicit apply ({@code POST
   * /configcatalog/import} with a {@code text/csv} body, #9907). The text is parsed by {@link
   * ConfigurationCatalogCsvParser} into the JSON-pipeline request and delegated to {@link
   * #importEntries(ConfigurationCatalogImportRequest)}, so validation, masked-secret skipping,
   * backups, audit, and rollback semantics are identical to a JSON import of the same entries —
   * including the per-file write lock and the optimistic-concurrency token checks (#9905), which
   * run inside {@code importEntries}. Implementations should override this
   * to run the fail-closed Admin check <em>before</em> parsing (the default parses first); the
   * production sitemanage adaptor does.
   *
   * @param csvText the raw {@code text/csv} payload (export-shaped table with a header row
   *     carrying {@code key} and {@code currentValue})
   * @param dryRun {@code true} (also the default when {@code null}) for a preview-only diff;
   *     {@code false} applies after review
   * @return typed per-key diff/validation rows and summary counts, never {@code null}
   */
  default ConfigurationCatalogImportResult importCsv(String csvText, Boolean dryRun) {
    return importCsv(csvText, dryRun, null);
  }

  /**
   * Selective CSV import (#9907, mirroring #9703): identical to {@link #importCsv(String, Boolean)}
   * except the parsed request carries {@code selectedKeys} (repeated or comma-separated {@code
   * ?selectedKeys=} query values flattened by the resource). A {@code null} list keeps the legacy
   * all-or-nothing apply; a non-null list (possibly empty) applies only those keys and lets
   * unselected invalid/unknown rows pass, exactly as {@link
   * #importEntries(ConfigurationCatalogImportRequest)} documents. Implementations should override
   * this to run the fail-closed Admin check <em>before</em> parsing (the default parses first);
   * the production sitemanage adaptor does.
   *
   * @param csvText the raw {@code text/csv} payload
   * @param dryRun {@code true} (also the default when {@code null}) for a preview-only diff;
   *     {@code false} applies after review
   * @param selectedKeys optional explicit key selection; {@code null} = legacy all-or-nothing
   * @return typed per-key diff/validation rows and summary counts, never {@code null}
   */
  default ConfigurationCatalogImportResult importCsv(
      String csvText, Boolean dryRun, List<String> selectedKeys) {
    return importCsv(csvText, dryRun, selectedKeys, null);
  }

  /**
   * Selective CSV import with optional optimistic-concurrency expectations (#9907, #9905):
   * identical to {@link #importCsv(String, Boolean, List)} except the parsed request
   * additionally carries {@code expectedTokens} (key to the preview row's opaque
   * {@code concurrencyToken}, or an exact current value for non-secret keys). On an apply
   * ({@code dryRun=false}) a stale expectation is HTTP 409 with nothing written; {@code null}
   * keeps the legacy unconditional apply. Implementations should override this to run the
   * fail-closed Admin check <em>before</em> parsing (the default parses first); the production
   * sitemanage adaptor does.
   *
   * @param csvText the raw {@code text/csv} payload
   * @param dryRun {@code true} (also the default when {@code null}) for a preview-only diff;
   *     {@code false} applies after review
   * @param selectedKeys optional explicit key selection; {@code null} = legacy all-or-nothing
   * @param expectedTokens optional per-key concurrency expectations; {@code null} = no check
   * @return typed per-key diff/validation rows and summary counts, never {@code null}
   */
  default ConfigurationCatalogImportResult importCsv(
      String csvText,
      Boolean dryRun,
      List<String> selectedKeys,
      java.util.Map<String, String> expectedTokens) {
    return importEntries(
        ConfigurationCatalogCsvParser.toImportRequest(
            csvText, dryRun, selectedKeys, expectedTokens));
  }

  /**
   * @param key exact catalog key (case-sensitive)
   * @return the entry, or {@code null} when the key is not in the Server/JVM catalog
   */
  ConfigurationCatalogEntry findEntryByKey(String key);

  /**
   * Typed write (#9062). Validates {@code newValue} against the catalog type/rules <em>before</em>
   * any file write (invalid → {@link IllegalArgumentException}, mapped to 400 by the resource),
   * backs up the prior source file, writes atomically, audits the masked diff, and marks
   * restart-required keys pending-restart. For secret entries a blank/mask value keeps the stored
   * secret (no write). Admin role required.
   *
   * @param key exact catalog key
   * @param newValue typed value as text; blank keeps a stored secret
   * @return the updated entry (secret masked), or {@code null} when the key is not in the catalog
   */
  ConfigurationCatalogEntry updateValue(String key, String newValue);

  /**
   * Typed write with optimistic concurrency (#9794). Behaves exactly like {@link
   * #updateValue(String, String)} when {@code expectedCurrentValue} is {@code null} (legacy
   * unconditional update — existing clients that omit the token are unaffected). When an
   * expectation is supplied, implementations compare it against the live value inside the
   * per-file write lock and, when stale, throw a {@code WebApplicationException} with status
   * {@code 409} (message carrying the masked current server state) without writing the backing
   * file or the audit log. The expectation is the entry's opaque {@code concurrencyToken}; for
   * non-secret entries the exact current value is also accepted. Secret expectations are only
   * ever the opaque token — never a raw secret or the mask.
   *
   * <p>The default implementation delegates to {@link #updateValue(String, String)} so existing
   * test stubs and legacy bridges keep compiling and working unchanged; the production
   * sitemanage adaptor overrides this method.
   *
   * @param key exact catalog key
   * @param newValue typed value as text; blank keeps a stored secret
   * @param expectedCurrentValue optional concurrency token / expected live value, or {@code null}
   *     to skip the check
   * @return the updated entry (secret masked), or {@code null} when the key is not in the catalog
   */
  default ConfigurationCatalogEntry updateValue(
      String key, String newValue, String expectedCurrentValue) {
    return updateValue(key, newValue);
  }

  /**
   * Restore the most recent backup of the source file backing {@code key} (#9062). Admin role
   * required; audited like a write. The pre-rollback file is itself backed up first so a rollback
   * can be undone by rolling back again.
   *
   * @param key exact catalog key
   * @return the entry after rollback (secret masked), or {@code null} when the key is not in the
   *     catalog
   */
  ConfigurationCatalogEntry rollback(String key);

  /**
   * Timestamped backup history for the source file backing {@code key} (#9121). Admin role
   * required (stricter than reads — backup snapshots can reveal past non-secret values). Each
   * entry carries the masked before/after diff relative to rolling back to that snapshot:
   * {@code currentValue} is the live value and {@code backupValue} is the value stored in the
   * backup. Entries are newest-first. Read-only domain keys have no managed backups and return
   * an empty list.
   *
   * @param key exact catalog key
   * @return history entries (secrets always masked), never {@code null}; or {@code null} when the
   *     key is not in the catalog
   */
  List<ConfigurationCatalogHistoryEntry> history(String key);

  /**
   * File-wide rollback preview (#9702): every catalog key sharing {@code key}'s source file whose
   * live value differs from the selected backup snapshot — the requested key plus any sibling keys
   * a file restore would revert. Admin role required (fail-closed before any lookup, exactly like
   * {@link #history(String)}). A {@code null}/blank {@code backupId} previews the latest backup
   * (the #9062 default); a supplied ID is validated strictly inside the managed backup directory
   * (traversal shapes raise {@link IllegalArgumentException}, 400 at the resource; unknown
   * well-formed IDs and keys with no backup are 404). Read-only domain keys are rejected with
   * {@code 405}, mirroring {@link #rollback(String, String)}. Secret values are always masked.
   * Computing the diff never modifies a backing file.
   *
   * @param key exact catalog key
   * @param backupId managed backup file name, or {@code null}/blank for the latest backup
   * @return the masked affected-keys diff, never {@code null}; or {@code null} when the key is not
   *     in the catalog
   */
  ConfigurationCatalogRollbackDiff rollbackDiff(String key, String backupId);

  /**
   * Backup-versus-backup comparison (#9796): every writable catalog key sharing {@code key}'s
   * source file whose raw value differs between the {@code fromBackupId} and {@code toBackupId}
   * managed snapshots — neither side is the live value, unlike {@link
   * #rollbackDiff(String, String)}. Admin role required (fail-closed before any lookup, exactly
   * like {@link #history(String)}). Both IDs are required: blank/null raises {@link
   * IllegalArgumentException} (400 at the resource); malformed IDs (traversal shapes) are likewise
   * 400 and unknown well-formed IDs are 404. Comparing a snapshot against itself yields zero rows.
   * Secret values are always masked. Read-only domain keys are rejected with {@code 405} (they have
   * no managed snapshots), mirroring {@link #rollbackDiff(String, String)}. Computing the
   * comparison never modifies a backing file.
   *
   * @param key exact catalog key
   * @param fromBackupId managed backup file name of the base snapshot (required)
   * @param toBackupId managed backup file name of the comparison snapshot (required)
   * @return the masked snapshot comparison, never {@code null}; or {@code null} when the key is
   *     not in the catalog
   */
  ConfigurationCatalogBackupCompare compareBackups(
      String key, String fromBackupId, String toBackupId);

  /**
   * Redacted export of one managed backup snapshot (#9796): every writable catalog key sharing
   * {@code key}'s source file, valued as stored in the snapshot and secret-masked exactly like
   * the live {@link #exportEntries(String, String, String, Boolean, Boolean, Boolean, String)}
   * path, so a snapshot can be downloaded (JSON or {@code .properties}) before retention pruning
   * drops it. Admin role required (fail-closed before any lookup). A blank/null, malformed, or
   * traversal-shaped {@code backupId} raises {@link IllegalArgumentException} (400 at the
   * resource); an unknown well-formed ID raises 404. Read-only domain keys are rejected with
   * {@code 405}, mirroring {@link #rollbackDiff(String, String)}. Exporting a snapshot writes
   * nothing.
   *
   * @param key exact catalog key
   * @param backupId managed backup file name from {@link #history(String)} (required)
   * @return the masked snapshot export envelope, never {@code null}; or {@code null} when the key
   *     is not in the catalog
   */
  ConfigurationCatalogBackupExport exportBackup(String key, String backupId);

  /**
   * Durable configuration change audit history (#9190). Admin role required (fail-closed before
   * any read or date parsing — non-Admin callers always receive 403, so no audit metadata leaks).
   * Returns a page of persisted audit entries newest first, filtered by optional exact key,
   * case-insensitive actor, case-insensitive source file, optional action, and inclusive
   * ISO-8601 {@code since} / {@code until} instants. The optional {@code action} filter (#9269)
   * accepts {@code UPDATE}, {@code IMPORT}, {@code ROLLBACK}, {@code RESET} (#9481), or {@code
   * CLEAR} (#9704, pending-restart metadata clear, case-insensitive); any other
   * non-blank value raises {@link IllegalArgumentException} (400 at the resource) after the RBAC
   * check. Invalid instants likewise raise {@link IllegalArgumentException} (400). {@code offset}
   * is clamped to {@code >= 0}; a non-positive {@code limit} defaults to 50 and values above 200
   * are clamped to 200. Old/new values are always secret-masked; an unknown key simply matches no
   * rows (empty page, never 404). Empty audit history returns an empty page with {@code total=0}.
   * Reset-to-default writes (#9481) record {@code RESET} and match an {@code action=RESET} filter.
   * Never {@code null}.
   *
   * @param key optional exact catalog key filter
   * @param actor optional case-insensitive actor (user name) filter
   * @param sourceFile optional case-insensitive source-file filter
   * @param action optional action filter: {@code UPDATE}, {@code IMPORT}, {@code ROLLBACK},
   *     {@code RESET}, or {@code CLEAR} (case-insensitive); blank/null matches all actions
   * @param since optional inclusive lower bound as an ISO-8601 instant
   * @param until optional inclusive upper bound as an ISO-8601 instant
   * @param offset zero-based offset into the filtered, newest-first entries
   * @param limit requested page size (server-clamped)
   * @return the paged audit entries, never {@code null}
   */
  ConfigurationCatalogAuditPage auditEntries(
      String key,
      String actor,
      String sourceFile,
      String action,
      String since,
      String until,
      int offset,
      int limit);

  /**
   * Retention health snapshot for the durable audit history (#9839). Admin role required
   * (fail-closed before any store read, exactly like {@link #auditEntries(String, String, String,
   * String, String, String, int, int)}). Returns retained count, the effective retention limits
   * (max retained entries, max age in days, rotated-archive bound), oldest/newest retained
   * timestamps, the rotated-archive count, and the lifetime pruned count — counts and timestamps
   * only, never record values, so no secret can leak through this view. The default implementation
   * returns an empty snapshot so existing test stubs and legacy bridges keep compiling and
   * working unchanged; the production sitemanage adaptor overrides this method.
   *
   * @return the retention health snapshot, never {@code null}
   */
  default ConfigurationCatalogAuditStats auditStats() {
    return new ConfigurationCatalogAuditStats();
  }

  /**
   * Redacted audit-history export (#9269). Admin role required (fail-closed before any read,
   * action validation, or date parsing — non-Admin callers always receive 403). Returns every
   * persisted entry matching the same optional filters as {@link #auditEntries(String, String,
   * String, String, String, String, int, int)} (exact key, case-insensitive actor/source file,
   * optional action, inclusive since/until instants), newest first, with no pagination: the
   * durable store is retention-bounded, so the full filtered set is the export set. Unknown
   * actions and invalid instants raise {@link IllegalArgumentException} (400 at the resource).
   * Old/new values are secret-masked at write time and re-masked here for secret catalog keys
   * (defense in depth), so a raw credential can never be exported even from a tampered store
   * line. Never {@code null}.
   *
   * @param key optional exact catalog key filter
   * @param actor optional case-insensitive actor (user name) filter
   * @param sourceFile optional case-insensitive source-file filter
   * @param action optional action filter: {@code UPDATE}, {@code IMPORT}, {@code ROLLBACK},
   *     {@code RESET}, or {@code CLEAR}
   * @param since optional inclusive lower bound as an ISO-8601 instant
   * @param until optional inclusive upper bound as an ISO-8601 instant
   * @return all matching masked audit entries, newest first, never {@code null}
   */
  List<ConfigurationCatalogAuditEntry> exportAuditEntries(
      String key, String actor, String sourceFile, String action, String since, String until);

  /**
   * Restore a specific backup of the source file backing {@code key} (#9121). A {@code null} or
   * blank {@code backupId} restores the latest backup (the #9062 behavior). A supplied {@code
   * backupId} must be a managed backup file name from {@link #history(String)} — path-traversal
   * shapes are rejected with {@link IllegalArgumentException} (400 at the resource) and unknown
   * well-formed IDs with 404. The pre-rollback file is backed up first (a safety backup, subject
   * to the same retention bound) and the restore is atomic and file-wide: every catalog key in
   * the source file whose value actually changes gets its live value refreshed, is marked
   * pending-restart when restart-required, and is audit-logged with action {@code ROLLBACK} and
   * masked old/new values (#9702; see {@link #rollbackDiff(String, String)} for the preview).
   * Admin role required.
   *
   * @param key exact catalog key
   * @param backupId managed backup file name, or {@code null}/blank for the latest backup
   * @return the entry after rollback (secret masked), or {@code null} when the key is not in the
   *     catalog
   */
  ConfigurationCatalogEntry rollback(String key, String backupId);

  /**
   * Rollback with optimistic concurrency (#9905). Behaves exactly like {@link #rollback(String,
   * String)} when {@code expectedCurrentValue} is {@code null} (legacy unconditional rollback).
   * When an expectation is supplied, implementations compare it against the requested key's live
   * value inside the per-file write lock and, when stale, throw a {@code WebApplicationException}
   * with status {@code 409} (message carrying the masked current server state) without backing
   * up, writing, restoring, or auditing anything. The expectation is the entry's opaque {@code
   * concurrencyToken}; for non-secret entries the exact current value is also accepted. Secret
   * expectations are only ever the opaque token — never a raw secret or the mask.
   *
   * <p>The default implementation delegates to {@link #rollback(String, String)} so existing test
   * stubs and legacy bridges keep compiling and working unchanged; the production sitemanage
   * adaptor overrides this method.
   *
   * @param key exact catalog key
   * @param backupId managed backup file name, or {@code null}/blank for the latest backup
   * @param expectedCurrentValue optional concurrency token / expected live value, or {@code null}
   *     to skip the check
   * @return the entry after rollback (secret masked), or {@code null} when the key is not in the
   *     catalog
   */
  default ConfigurationCatalogEntry rollback(
      String key, String backupId, String expectedCurrentValue) {
    return rollback(key, backupId);
  }

  /**
   * One-click reset of {@code key} to its shipped catalog default (#9481). Admin role required
   * (fail-closed before any lookup); read-only keys are rejected with {@code 405} before any file
   * is touched. The prior source file is backed up first (so a reset can be undone by rolling
   * back), the default is written atomically, the live value is refreshed, restart-required keys
   * are marked pending-restart, and the change is audit-logged with action {@code RESET} and
   * secret-masked old/new values. Keys whose shipped default is {@code null} (unset — the
   * consumer default applies) are reset by <em>removing</em> the key from the source file: the
   * literal string {@code "null"} is never written. Cross-key guards (cache byte-limit pair,
   * CORS credentials pair) run against the reset value exactly as on a typed write, so a reset
   * that would produce a rejected pair fails with {@link IllegalArgumentException} (400 at the
   * resource) and writes nothing.
   *
   * @param key exact catalog key
   * @return the entry after reset (secret masked), or {@code null} when the key is not in the
   *     catalog
   */
  ConfigurationCatalogEntry resetToDefault(String key);

  /**
   * Reset-to-default with optimistic concurrency (#9905). Behaves exactly like {@link
   * #resetToDefault(String)} when {@code expectedCurrentValue} is {@code null} (legacy
   * unconditional reset). When an expectation is supplied, implementations compare it against the
   * key's live value inside the per-file write lock and, when stale, throw a {@code
   * WebApplicationException} with status {@code 409} (message carrying the masked current server
   * state) without backing up, writing, or auditing anything. The expectation is the entry's
   * opaque {@code concurrencyToken}; for non-secret entries the exact current value is also
   * accepted. Secret expectations are only ever the opaque token — never a raw secret or the
   * mask.
   *
   * <p>The default implementation delegates to {@link #resetToDefault(String)} so existing test
   * stubs and legacy bridges keep compiling and working unchanged; the production sitemanage
   * adaptor overrides this method.
   *
   * @param key exact catalog key
   * @param expectedCurrentValue optional concurrency token / expected live value, or {@code null}
   *     to skip the check
   * @return the entry after reset (secret masked), or {@code null} when the key is not in the
   *     catalog
   */
  default ConfigurationCatalogEntry resetToDefault(String key, String expectedCurrentValue) {
    return resetToDefault(key);
  }

  /**
   * Bulk reset of an explicit list of keys to their shipped catalog defaults (#9655, child of
   * #9029) with dry-run preview and explicit apply. Admin role required (fail-closed 403 before
   * payload parsing). {@code dryRun=true} (also the default when null) computes one current-to-
   * default diff row per requested key (CHANGED, UNCHANGED, UNKNOWN_KEY, READ_ONLY, or INVALID for
   * a cross-key rule violation) without modifying any backing file. {@code dryRun=false} rejects
   * any request with a blocking row with {@link IllegalArgumentException} (400 at the resource)
   * and writes nothing; otherwise every CHANGED key is backed up (one timestamped backup per
   * touched source file), written atomically with best-effort restore on failure, audit-logged
   * with action {@code RESET} and masked old/new values, has its live value refreshed, and is
   * marked pending-restart when restart-required. Keys whose shipped default is {@code null} are
   * removed from the source file; the literal {@code "null"} is never written. Cross-key guards
   * (cache byte-limit pair and CORS credentials/origins pair) are evaluated across the combined
   * post-reset state. Secret values stay masked in rows and audits. Never {@code null}.
   *
   * @param request explicit keys and dry-run flag; null is 400 after the RBAC check
   * @return per-key diff/outcome rows plus summary counts, never {@code null}
   */
  ConfigurationCatalogBulkResetResult resetEntries(ConfigurationCatalogBulkResetRequest request);

  /**
   * Inspect durable pending-restart records with cluster ownership metadata (#9704, child of
   * #9029). Read requires Admin or Designer role and honors the same visibility rules as {@link
   * #listEntries(String, String, String, Boolean, Boolean, Boolean, String)} for keys present in
   * the catalog: a Designer-only caller never receives records for ADMIN-visibility keys, while an
   * Admin caller sees every pending record including orphaned records whose key is no longer in
   * the catalog. Each entry carries only metadata — {@code key}, owning {@code nodeId}, {@code
   * changedBy}, and ISO-8601 {@code changedAt} — never a configuration or secret value. Sorted by
   * key; never {@code null}.
   *
   * @return the pending-restart records visible to the caller, never {@code null}
   */
  List<ConfigurationCatalogPendingRestartEntry> pendingRestarts();

  /**
   * Clear durable pending-restart records (#9704, child of #9029). Admin role required —
   * fail-closed 403 before the payload is inspected, so Designer callers always receive 403 and can
   * probe nothing. The request must supply exactly one selector: an explicit list of catalog keys
   * (each matching {@code [A-Za-z0-9._-]+}) or an owning {@code nodeId} (clears every pending
   * record recorded by that node, e.g. orphaned entries from a decommissioned cluster node).
   * Supplying both or neither, blank/invalid keys, or a blank nodeId raises {@link
   * IllegalArgumentException} (400 at the resource) and clears nothing. Clearing keys with no
   * pending record is an idempotent no-op (they are not listed as cleared). The sidecar is
   * rewritten atomically, and each actually cleared record is audit-logged with action {@code
   * CLEAR}, actor, key, source file and timestamp — metadata-only (no configuration value is read,
   * written, or audited; masked value fields are null). Never {@code null}.
   *
   * @param request keys-or-nodeId clear request; null is 400 after the RBAC check
   * @return the cleared records and counts, never {@code null}
   */
  ConfigurationCatalogPendingRestartClearResult clearPendingRestarts(
      ConfigurationCatalogPendingRestartClearRequest request);

  /**
   * Explicitly clear (unset) a stored secret (#9797, child of #9029). Admin role required —
   * fail-closed 403 before any key lookup. This is the <em>only</em> path that removes a secret:
   * blank/masked typed writes keep the stored secret, so an operator who must disable an optional
   * credential (e.g. the SMTP password) uses this explicit action instead. Restricted to secret
   * entries whose validation rules accept an empty (unset) value ({@code allowEmpty=true}): a
   * non-secret key or a non-nullable secret raises {@link IllegalArgumentException} (400 at the
   * resource) and writes nothing; a read-only key is 405. Clearing backs up the prior source file
   * first (so the clear can be undone by rolling back), removes the key from the backing file,
   * refreshes the live value, marks restart-required keys pending-restart, and audit-logs the
   * removal with action {@code CLEAR_SECRET} and secret-masked old/new values. Clearing a secret
   * that is not configured is an idempotent no-op (no write, no audit row).
   *
   * <p>The default implementation returns {@code null} so existing test stubs and legacy bridges
   * keep compiling and working unchanged; the production sitemanage adaptor overrides this method.
   *
   * @param key exact catalog key
   * @return the entry after clearing (secret masked, not configured), or {@code null} when the key
   *     is not in the catalog
   */
  default ConfigurationCatalogEntry clearSecret(String key) {
    return null;
  }

  /**
   * Explicit clear-secret with optimistic concurrency (#9905). Behaves exactly like {@link
   * #clearSecret(String)} when {@code expectedCurrentValue} is {@code null} (legacy unconditional
   * clear). When an expectation is supplied, implementations compare it against the key's live
   * secret value (the opaque {@code concurrencyToken}; the raw secret and the {@code ********}
   * mask never match) inside the per-file write lock and, when stale, throw a {@code
   * WebApplicationException} with status {@code 409} (message carrying the masked current state)
   * without backing up, writing, or auditing anything.
   *
   * <p>The default implementation delegates to {@link #clearSecret(String)} so existing test
   * stubs and legacy bridges keep compiling and working unchanged; the production sitemanage
   * adaptor overrides this method.
   *
   * @param key exact catalog key
   * @param expectedCurrentValue optional concurrency token, or {@code null} to skip the check
   * @return the entry after clearing (secret masked, not configured), or {@code null} when the
   *     key is not in the catalog
   */
  default ConfigurationCatalogEntry clearSecret(String key, String expectedCurrentValue) {
    return clearSecret(key);
  }
}
