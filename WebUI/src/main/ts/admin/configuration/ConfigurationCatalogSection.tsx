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

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ConfigurationCatalogConflictError,
  ConfigurationCatalogForbiddenError,
  ConfigurationCatalogNotFoundError,
  ConfigurationCatalogValidationError,
  bulkResetConfigurationCatalog,
  clearConfigurationCatalogPendingRestarts,
  clearConfigurationCatalogSecret,
  exportConfigurationCatalogAudit,
  detectConfigurationCatalogImportFormat,
  exportConfigurationCatalogBackup,
  exportRedactedConfigurationCatalog,
  getConfigurationCatalogBackupCompare,
  getConfigurationCatalogEntry,
  getConfigurationCatalogFacets,
  getConfigurationCatalogAuditStats,
  getConfigurationCatalogRollbackDiff,
  importConfigurationCatalog,
  importConfigurationCatalogCsv,
  importConfigurationCatalogProperties,
  listConfigurationCatalog,
  listConfigurationCatalogAudit,
  listConfigurationCatalogHistory,
  listConfigurationCatalogPendingRestarts,
  parseConfigurationCatalogImportJson,
  resetConfigurationCatalogEntry,
  rollbackConfigurationCatalogEntry,
  updateConfigurationCatalogEntry,
  type ConfigurationCatalogAuditEntry,
  type ConfigurationCatalogAuditExportFormat,
  type ConfigurationCatalogAuditPage,
  type ConfigurationCatalogAuditStats,
  type ConfigurationCatalogBackupCompare,
  type ConfigurationCatalogBulkResetResult,
  type ConfigurationCatalogEntry,
  type ConfigurationCatalogExportFormat,
  type ConfigurationCatalogFacets,
  type ConfigurationCatalogFilters,
  type ConfigurationCatalogHistoryEntry,
  type ConfigurationCatalogImportResult,
  type ConfigurationCatalogPendingRestartEntry,
  type ConfigurationCatalogRollbackDiff,
} from "../../api/configcatalog";
import { formatApiError, isSessionRedirectError } from "../../api/client";
import { message } from "../../i18n/message";
import { useAdminDialogs } from "../adminDialogs";
import { ADMIN_MSG } from "../messages";
import { CatalogAuditPanel } from "./CatalogAuditPanel";
import { CatalogBulkResetPanel } from "./CatalogBulkResetPanel";
import { CatalogDetailPanel } from "./CatalogDetailPanel";
import { CatalogEntriesTable } from "./CatalogEntriesTable";
import { CatalogFilterBar } from "./CatalogFilterBar";
import { CatalogImportPanel } from "./CatalogImportPanel";
import { CatalogRollbackConfirmDialog } from "./CatalogRollbackConfirmDialog";
import { CatalogSaveConfirmDialog } from "./CatalogSaveConfirmDialog";
import {
  AUDIT_PAGE_SIZE,
  EMPTY_AUDIT_FILTERS,
  buttonStyle,
  concurrencyTokensByKey,
  distinctSorted,
  initialEditValue,
  isListEntry,
  newListTokenError,
  numericConstraintError,
  parseListValue,
  pendingRestartDetail,
  serializeListValue,
  tdStyle,
  thStyle,
  type AccessFilter,
  type AuditFilterSnapshot,
} from "./configurationCatalogShared";
import {
  pairedConstraintSiblingKey,
  saveImpactFor,
  type SaveImpact,
} from "./configSaveImpact";
import { restoreFocusTo, useEscapeDismiss } from "./useEscapeDismiss";
import {
  parseConfigurationCatalogUrl,
  replaceConfigurationCatalogUrl,
  type ConfigurationCatalogUrlState,
} from "./configurationCatalogUrl";

/**
 * Admin/Developer Configuration browser with typed edits (#9029 Slices 1–2, Server/JVM domain)
 * plus the redacted JSON export button (Slice 3, #9068).
 * Search/filter server-side (`q`/`category`/`sourceFile`), inspect via the detail endpoint.
 * The detail panel carries an inline typed editor (including the schema-driven chip/token editor
 * for `list` keys, #9483): saves are validated server-side (400 surfaces
 * inline, nothing written), secret fields start blank meaning "keep the stored secret", and
 * restart-required edits raise a pending-restart banner distinguishing them from live-reload
 * keys. Browse filters are server-side: search/category/source-file plus the #9482
 * modifiedOnly/pendingRestart/readOnly/visibility query params, with the #9358 Show
 * (All/Writable/Read-only) pills and Clear filters reset. Category/source-file dropdown options
 * and pill counts are server-driven from `GET /services/configcatalog/facets` (#9482).
 *
 * The section composes focused subcomponents (CatalogFilterBar, CatalogEntriesTable,
 * CatalogDetailPanel + ListChipEditor, CatalogImportPanel, CatalogAuditPanel) and owns
 * Escape-to-dismiss + trigger focus restoration for the detail/import/audit panels (#9562).
 */
export const ConfigurationCatalogSection: React.FC = () => {
  // URL deep-link state (#9795): browse filters + inspected key initialize from the
  // address bar query so a shared/reloaded link restores the exact view; later
  // changes are mirrored back via history.replaceState (see the sync effect by
  // `inspect`). Parsed once — window.location, not the router, so the section
  // needs no Router context (its Vitest harness mounts it bare).
  const [initialUrlState] = useState<ConfigurationCatalogUrlState>(() =>
    parseConfigurationCatalogUrl(
      typeof window !== "undefined" ? window.location.search : "",
    ),
  );
  // Deep-link key still in flight: while the initial ?key= inspection has not
  // settled, the URL sync must keep that key instead of deleting it because
  // `selected` is still null. Cleared on settle (success or graceful failure).
  const pendingDeepLinkKeyRef = useRef(initialUrlState.key);
  const [query, setQuery] = useState(initialUrlState.query);
  const [category, setCategory] = useState(initialUrlState.category);
  const [sourceFile, setSourceFile] = useState(initialUrlState.sourceFile);
  const [modifiedOnly, setModifiedOnly] = useState(initialUrlState.modifiedOnly);
  const [visibility, setVisibility] = useState(initialUrlState.visibility);
  const [accessFilter, setAccessFilter] = useState<AccessFilter>(
    initialUrlState.accessFilter,
  );
  const [pendingRestartOnly, setPendingRestartOnly] = useState(
    initialUrlState.pendingRestartOnly,
  );
  // Live in-memory vs on-disk drift filter (#9838): server-side `driftedOnly=true`.
  const [driftedOnly, setDriftedOnly] = useState(initialUrlState.driftedOnly);
  // Facet filters (#9908): secret-only / restart-required-only / exact data type.
  const [secretOnly, setSecretOnly] = useState(initialUrlState.secretOnly);
  const [restartRequiredOnly, setRestartRequiredOnly] = useState(
    initialUrlState.restartRequiredOnly,
  );
  const [dataType, setDataType] = useState(initialUrlState.dataType);
  // Server-driven catalog facets (#9482): category/source filter options + pill counts.
  const [facets, setFacets] = useState<ConfigurationCatalogFacets | null>(null);
  // Role-aware read-only state (#9653): facets.canEdit === false means the caller (Designer) may
  // browse/export but not edit; absent (legacy payloads / facets unavailable) stays editable.
  const canEdit = facets?.canEdit !== false;
  const [entries, setEntries] = useState<ConfigurationCatalogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [selected, setSelected] = useState<ConfigurationCatalogEntry | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  // Chip-editor draft + inline guard error for list keys (#9483). The draft is the not-yet-added
  // entry text; added chips live in editValue as the comma-separated serialization.
  const [listDraft, setListDraft] = useState("");
  const [listError, setListError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [rollingBack, setRollingBack] = useState(false);
  // One-click reset to the shipped default (#9481): same shared write lock as save/rollback.
  const [resetting, setResetting] = useState(false);
  // Explicit secret clear (#9797): same shared write lock; confirmed via its own Admin dialog
  // instance (Escape/Cancel abort with zero writes, mirroring the reset confirm).
  const [clearingSecret, setClearingSecret] = useState(false);
  const clearSecretDialogs = useAdminDialogs("config-clear-secret-confirm");
  const [clearSecretConfirmOpen, setClearSecretConfirmOpen] = useState(false);
  // In-app reset confirmation (#9560): replaces the sole native confirm call
  // in WebUI/src/main/ts with the shared Admin dialog (Escape/Cancel abort,
  // focus trapped, initial focus on Cancel) — same pattern as TaskLogsSection.
  const dialogs = useAdminDialogs("config-reset-confirm");
  // Bulk reset-to-default (#9655): multi-select on modified writable rows, dry-run preview
  // panel, and in-app confirm before apply (separate dialog instance/test ids).
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const bulkResetDialogs = useAdminDialogs("config-bulk-reset-confirm");
  const [bulkResetOpen, setBulkResetOpen] = useState(false);
  const [bulkResetKeys, setBulkResetKeys] = useState<string[]>([]);
  const [bulkResetPreview, setBulkResetPreview] =
    useState<ConfigurationCatalogBulkResetResult | null>(null);
  const [bulkResetLoading, setBulkResetLoading] = useState(false);
  const [bulkResetApplying, setBulkResetApplying] = useState(false);
  const [bulkResetError, setBulkResetError] = useState<string | null>(null);
  const [bulkResetSuccess, setBulkResetSuccess] = useState<string | null>(null);
  // Optimistic-concurrency 409 banner for bulk reset (#9905): the preview stays visible and
  // Re-preview re-runs the dry run for fresh tokens; nothing is silently overwritten.
  const [bulkResetConflict, setBulkResetConflict] = useState<string | null>(null);
  const [bulkResetConfirmOpen, setBulkResetConfirmOpen] = useState(false);
  const bulkResetButtonRef = useRef<HTMLButtonElement | null>(null);
  // Reset-confirm suspension (#9560 round 2): while the modal confirm is open,
  // the document-level panel Escape handlers must stay suspended — a real
  // Escape from the focused Cancel button bubbles document -> window, so an
  // ungated detail handler would also close the detail panel (and, when dirty,
  // open the native unsaved-changes confirm behind the modal).
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  // In-app unsaved-changes confirmation (#9656): both remaining native
  // confirm calls in WebUI/src/main/ts were the Escape dirty-state
  // guards below; they now resolve through this shared Admin dialog
  // (Escape/Cancel keep the edits, focus returns to the editor). Suspends
  // panel Escape exactly like the reset confirm while open, and the pending
  // ref makes a second Escape (or a displaced request) fail closed instead
  // of discarding edits behind the modal.
  const unsavedDialogs = useAdminDialogs("config-unsaved-confirm");
  const [unsavedConfirmOpen, setUnsavedConfirmOpen] = useState(false);
  const unsavedConfirmPendingRef = useRef(false);
  // Backup history / diff panel (#9121): snapshots of the selected key's source file.
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyEntries, setHistoryEntries] = useState<ConfigurationCatalogHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);
  // Backup snapshot comparison + redacted download (#9796): selected from/to snapshots default
  // to the two newest history entries on every load; the masked diff result and the download
  // outcome live beside the history they describe.
  const [compareFromBackupId, setCompareFromBackupId] = useState("");
  const [compareToBackupId, setCompareToBackupId] = useState("");
  const [compareResult, setCompareResult] = useState<ConfigurationCatalogBackupCompare | null>(
    null,
  );
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [exportingBackupId, setExportingBackupId] = useState<string | null>(null);
  // Backup-snapshot download format (#9907): the history table's format picker (json default
  // keeps the #9796 behavior; csv/.properties use the snapshot export formats the server
  // already renders). One format for the whole table — chosen once, applied per row.
  const [backupDownloadFormat, setBackupDownloadFormat] =
    useState<ConfigurationCatalogExportFormat>("json");
  const [backupExportError, setBackupExportError] = useState<string | null>(null);
  const [backupExportSuccess, setBackupExportSuccess] = useState<string | null>(null);
  // Compare-load generation (#9796 race guard, mirrors historyLoadGen): resetHistory and each
  // new history load bump it, so a late compare response for key A can never populate key B's
  // compare panel.
  const compareLoadGen = useRef(0);
  // File-wide rollback confirmation (#9702): clicking rollback (last-change or a history
  // snapshot) first fetches the masked affected-keys diff; the confirm dialog is the only path
  // to the rollback API write, and Escape/Cancel perform zero writes. The pending backupId is
  // the server-resolved snapshot from the preview, so confirming restores exactly the previewed
  // file even if a newer backup lands while the dialog is open.
  const [pendingRollback, setPendingRollback] = useState<{
    key: string;
    backupId?: string;
    targeted: boolean;
    diff: ConfigurationCatalogRollbackDiff;
  } | null>(null);
  const [rollbackPreviewLoading, setRollbackPreviewLoading] = useState(false);
  const rollbackConfirmOpen = pendingRollback != null;
  // History-load generation (#9121 race guard, mirrors RuntimeSection's
  // editionLoadGen): every reset/new load bumps it, and a completion whose
  // generation is stale is discarded — including its loading/error updates —
  // so a late response for key A can never populate key B's history panel.
  const historyLoadGen = useRef(0);
  // Inspection generation (#9172 race guard): bumped whenever the current
  // inspection is abandoned or replaced (detail close / inspecting another
  // key, both via resetHistory). A write (save / roll-back-last / targeted
  // rollback / reset-to-default #9481) captures the generation at start; on completion it may only
  // touch the detail panel, editor, and history when the generation is
  // unchanged — a late completion for key A must never flip selection back
  // from key B (or reopen a closed detail) and discard B's editor state.
  // The catalog row and the write lock itself always settle unconditionally.
  const inspectionGen = useRef(0);
  // Current inspected key tracked in a ref so async bulk-reset completion can refresh the
  // detail that is actually open now (including one opened while the preview was shown).
  const selectedKeyRef = useRef<string | null>(null);
  selectedKeyRef.current = selected?.key ?? null;
  const [editError, setEditError] = useState<string | null>(null);
  const [editSuccess, setEditSuccess] = useState<string | null>(null);
  // Optimistic-concurrency conflict (#9794): the server's 409 message (masked current state)
  // while the detail panel offers Reload (discard draft, fetch latest) or Overwrite (retry the
  // preserved draft with a fresh token). The draft in editValue is untouched while this shows.
  const [editConflict, setEditConflict] = useState<string | null>(null);
  // Optimistic-concurrency 409 banner for single-key actions (reset / rollback / clear-secret,
  // #9905): unlike the save draft banner there is no draft to overwrite, so it offers Reload
  // latest server value only and the action is never retried automatically.
  const [actionConflict, setActionConflict] = useState<string | null>(null);
  // Pre-save confirmation with a masked diff for high-impact single-key edits (#9821):
  // a restart-required edit, a secret rotation, or a draft that completes a paired
  // constraint holds the validated value here until the operator confirms; Cancel/Escape
  // clears it and leaves the draft untouched (zero writes). Low-impact live-reload edits
  // skip this state and save in one click.
  const [pendingSave, setPendingSave] = useState<{
    key: string;
    value: string;
    concurrencyToken?: string;
    gen: number;
    impact: SaveImpact;
    /** `overwrite` retries with a fresh token (409 conflict path) instead of a direct PUT. */
    mode: "save" | "overwrite";
    /** Fresh token read during the Overwrite preflight; reused for the confirmed retry. */
    freshToken?: string;
  } | null>(null);
  const saveConfirmOpen = pendingSave != null;
  const [exporting, setExporting] = useState(false);
  // Redacted catalog export format (#9558): JSON keeps the #9068 default; CSV/.properties
  // download the server-rendered body for the same active filters.
  const [exportFormat, setExportFormat] = useState<ConfigurationCatalogExportFormat>("json");
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<ConfigurationCatalogImportResult | null>(null);
  const [importPreviewing, setImportPreviewing] = useState(false);
  const [importApplying, setImportApplying] = useState(false);
  const [importConfirming, setImportConfirming] = useState(false);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  // Optimistic-concurrency 409 banner for import apply (#9905): the preview stays visible and
  // Re-preview re-runs the dry run for fresh tokens; nothing is silently overwritten.
  const [importConflict, setImportConflict] = useState<string | null>(null);
  // Shared write-busy state (#9121): a targeted rollback (rollingBackId) is a
  // write to the same file as Save / roll-back-last, and import apply / bulk
  // reset replace whole config files, so no competing write may start while
  // any of them is pending (#9655 Codex P2).
  const writeBusy =
    saving ||
    rollingBack ||
    resetting ||
    clearingSecret ||
    rollingBackId != null ||
    rollbackPreviewLoading ||
    bulkResetApplying ||
    importApplying;
  const [pendingRestartKeys, setPendingRestartKeys] = useState<string[]>([]);
  // Pending-restart cluster inspection and stale-entry clearing (#9704): the banner can expand
  // to show the durable records with owning nodeId / changedBy / changedAt, and Admin callers
  // can clear a stale entry through an in-app confirm (Designers never see the control).
  const [pendingClusterOpen, setPendingClusterOpen] = useState(false);
  const [pendingClusterEntries, setPendingClusterEntries] = useState<
    ConfigurationCatalogPendingRestartEntry[]
  >([]);
  const [pendingClusterLoading, setPendingClusterLoading] = useState(false);
  const [pendingClusterError, setPendingClusterError] = useState<string | null>(null);
  const [pendingClearSuccess, setPendingClearSuccess] = useState<string | null>(null);
  const [pendingClearingKey, setPendingClearingKey] = useState<string | null>(null);
  const pendingClearDialogs = useAdminDialogs("config-pending-clear-confirm");
  const [pendingClearConfirmOpen, setPendingClearConfirmOpen] = useState(false);
  const pendingClusterLoadGen = useRef(0);
  // Panel trigger refs (#9562): Escape/close returns focus to the invoking control.
  const detailTriggerRef = useRef<HTMLButtonElement | null>(null);
  const importButtonRef = useRef<HTMLButtonElement | null>(null);
  const auditButtonRef = useRef<HTMLButtonElement | null>(null);
  // Audit history drawer (#9190): durable change trail, Admin-only server-side.
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditKeyFilter, setAuditKeyFilter] = useState("");
  const [auditActorFilter, setAuditActorFilter] = useState("");
  const [auditSourceFilter, setAuditSourceFilter] = useState("");
  const [auditActionFilter, setAuditActionFilter] = useState("");
  const [auditSinceFilter, setAuditSinceFilter] = useState("");
  const [auditUntilFilter, setAuditUntilFilter] = useState("");
  // Redacted audit-history export (#9269): format currently downloading, plus inline outcome.
  const [auditExportingFormat, setAuditExportingFormat] =
    useState<ConfigurationCatalogAuditExportFormat | null>(null);
  const [auditExportError, setAuditExportError] = useState<string | null>(null);
  const [auditExportSuccess, setAuditExportSuccess] = useState<string | null>(null);
  // Applied audit filters (#9215): the snapshot behind the displayed page.
  // Draft edits above do not touch this until the audit form is submitted.
  const [appliedAuditFilters, setAppliedAuditFilters] =
    useState<AuditFilterSnapshot>(EMPTY_AUDIT_FILTERS);
  const [auditEntries, setAuditEntries] = useState<ConfigurationCatalogAuditEntry[]>([]);
  const [auditPage, setAuditPage] = useState<ConfigurationCatalogAuditPage | null>(null);
  // Retention health snapshot (#9839): store-wide counts/limits behind the audit panel banner.
  // Non-fatal — a failed stats load hides the banner and never blanks the history page.
  const [auditStats, setAuditStats] = useState<ConfigurationCatalogAuditStats | null>(null);
  const [auditOffset, setAuditOffset] = useState(0);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  // Audit-load generation (#9190 race guard, mirrors historyLoadGen): a stale/late response
  // from a previous filter or pagination request must never overwrite the current page.
  const auditLoadGen = useRef(0);

  // Facet-load generation (#9482): overlapping facet requests (mount + post-write refresh)
  // must not let an older response overwrite newer counts.
  const facetsLoadGen = useRef(0);

  // Server-driven browse facets (#9482): a failure is non-fatal — the dropdowns fall back to
  // distinct values from the returned rows and the counts simply hide.
  const loadFacets = useCallback(async () => {
    const gen = ++facetsLoadGen.current;
    try {
      const result = await getConfigurationCatalogFacets();
      if (result && gen === facetsLoadGen.current) {
        setFacets(result);
      }
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      // Facets are a convenience overlay; keep previous/entry-derived options on failure.
    }
  }, []);

  // Catalog-load generation (#9482): browse-filter toggles trigger reloads in quick succession,
  // so a stale/late response must never overwrite the latest filtered result.
  const catalogLoadGen = useRef(0);

  // Write generation + latest write results (#9482): a browse filter request that started
  // before a write completed can return a pre-write snapshot; the load path overlays any
  // newer write result so a completed save/rollback/reset is never erased by a late response.
  const catalogWriteSeq = useRef(0);
  const recentWriteResults = useRef<
    Map<string, { seq: number; entry: ConfigurationCatalogEntry }>
  >(new Map());

  // Snapshot of the latest applied catalog filters (the filters the current row set reflects).
  // Write reconciliation reads this ref — never draft form values — so an unsubmitted search
  // draft or a filter toggled while a write is in flight cannot drop a row from the table.
  const appliedCatalogFilters = useRef<{
    query: string;
    category: string;
    sourceFile: string;
    modifiedOnly: boolean;
    visibility: string;
    accessFilter: AccessFilter;
    pendingRestartOnly: boolean;
    driftedOnly: boolean;
    secretOnly: boolean;
    restartRequiredOnly: boolean;
    dataType: string;
  }>({
    query: "",
    category: "",
    sourceFile: "",
    modifiedOnly: false,
    visibility: "",
    accessFilter: "all",
    pendingRestartOnly: false,
    driftedOnly: false,
    secretOnly: false,
    restartRequiredOnly: false,
    dataType: "",
  });

  // Whether an entry returned by a write still matches the latest applied server-side filters
  // (#9482): writes can change modified/pending state, so the filtered row set is reconciled
  // locally using the applied filter snapshot (never draft form values) instead of refetching
  // (which would race the pending write detail update).
  const matchesActiveEntryFilters = useCallback(
    (entry: ConfigurationCatalogEntry): boolean => {
      const applied = appliedCatalogFilters.current;
      if (applied.modifiedOnly && entry.modifiedFromDefault !== true) {
        return false;
      }
      if (applied.pendingRestartOnly && entry.pendingRestart !== true) {
        return false;
      }
      if (applied.driftedOnly && entry.inMemoryDrift !== true) {
        return false;
      }
      if (applied.secretOnly && entry.secret !== true) {
        return false;
      }
      if (applied.restartRequiredOnly && entry.restartRequired !== true) {
        return false;
      }
      if (
        applied.dataType &&
        (entry.dataType ?? "").toLowerCase() !== applied.dataType.toLowerCase()
      ) {
        return false;
      }
      if (applied.accessFilter === "readonly" && entry.readOnly !== true) {
        return false;
      }
      if (applied.accessFilter === "writable" && entry.readOnly === true) {
        return false;
      }
      if (applied.visibility && entry.visibility !== applied.visibility) {
        return false;
      }
      const q = applied.query.trim().toLowerCase();
      if (q) {
        const matchesQuery = [
          entry.key,
          entry.displayName,
          entry.description,
          entry.category,
          entry.sourceFile,
        ].some((value) => typeof value === "string" && value.toLowerCase().includes(q));
        if (!matchesQuery) {
          return false;
        }
      }
      if (
        applied.category &&
        (entry.category ?? "").toLowerCase() !== applied.category.toLowerCase()
      ) {
        return false;
      }
      if (
        applied.sourceFile &&
        (entry.sourceFile ?? "").toLowerCase() !== applied.sourceFile.toLowerCase()
      ) {
        return false;
      }
      return true;
    },
    [],
  );

  // `overrides` lets toggle handlers and Clear filters (#9358/#9482) reload with the new server
  // params in the same tick they update state, instead of reading stale closure values.
  const load = useCallback(
    async (
      overrides?: {
        query?: string;
        category?: string;
        sourceFile?: string;
        modifiedOnly?: boolean;
        visibility?: string;
        accessFilter?: AccessFilter;
        pendingRestartOnly?: boolean;
        driftedOnly?: boolean;
        secretOnly?: boolean;
        restartRequiredOnly?: boolean;
        dataType?: string;
      },
      // Multi-key write reconciliation (#9733): keys a completed import / bulk-reset /
      // file-wide rollback just wrote. Reloaded rows already reconcile their own keys
      // (below); keys the active browse filter excludes from this response use the
      // durable pending-restart list so a restored/applied sibling that is no longer
      // pending does not linger in the banner — and a still-pending one is not dropped.
      reconcilePendingKeys?: Iterable<string>,
    ) => {
      const gen = ++catalogLoadGen.current;
      const loadWriteSeq = catalogWriteSeq.current;
      setLoading(true);
      setError(null);
      setForbidden(false);
      try {
        const nextQuery = overrides?.query ?? query;
        const nextCategory = overrides?.category ?? category;
        const nextSourceFile = overrides?.sourceFile ?? sourceFile;
        const nextModifiedOnly = overrides?.modifiedOnly ?? modifiedOnly;
        const nextVisibility = overrides?.visibility ?? visibility;
        const nextAccessFilter = overrides?.accessFilter ?? accessFilter;
        const nextPendingRestartOnly = overrides?.pendingRestartOnly ?? pendingRestartOnly;
        const nextDriftedOnly = overrides?.driftedOnly ?? driftedOnly;
        const nextSecretOnly = overrides?.secretOnly ?? secretOnly;
        const nextRestartRequiredOnly =
          overrides?.restartRequiredOnly ?? restartRequiredOnly;
        const nextDataType = overrides?.dataType ?? dataType;
        appliedCatalogFilters.current = {
          query: nextQuery,
          category: nextCategory,
          sourceFile: nextSourceFile,
          modifiedOnly: nextModifiedOnly,
          visibility: nextVisibility,
          accessFilter: nextAccessFilter,
          pendingRestartOnly: nextPendingRestartOnly,
          driftedOnly: nextDriftedOnly,
          secretOnly: nextSecretOnly,
          restartRequiredOnly: nextRestartRequiredOnly,
          dataType: nextDataType,
        };
        // Server-side browse filters (#9482): active toggles are sent to GET /configcatalog;
        // inactive filters are omitted from the query string.
        const filters: ConfigurationCatalogFilters = {
          query: nextQuery,
          category: nextCategory || undefined,
          sourceFile: nextSourceFile || undefined,
        };
        if (nextModifiedOnly) {
          filters.modifiedOnly = true;
        }
        if (nextPendingRestartOnly) {
          filters.pendingRestart = true;
        }
        if (nextDriftedOnly) {
          filters.driftedOnly = true;
        }
        if (nextSecretOnly) {
          filters.secret = true;
        }
        if (nextRestartRequiredOnly) {
          filters.restartRequired = true;
        }
        if (nextDataType) {
          filters.type = nextDataType;
        }
        if (nextAccessFilter !== "all") {
          filters.readOnly = nextAccessFilter === "readonly";
        }
        if (nextVisibility) {
          filters.visibility = nextVisibility;
        }
        const result = await listConfigurationCatalog(filters);
        if (gen !== catalogLoadGen.current) {
          return;
        }
        // Overlay write results that completed while this request was in flight (#9482).
        const writesDuringLoad = Array.from(recentWriteResults.current.values()).filter(
          (write) => write.seq > loadWriteSeq,
        );
        let effectiveEntries = result;
        if (writesDuringLoad.length > 0) {
          const byKey = new Map(result.map((entry) => [entry.key, entry]));
          for (const write of writesDuringLoad) {
            const written = write.entry;
            if (!written.key) {
              continue;
            }
            if (matchesActiveEntryFilters(written)) {
              byKey.set(written.key, written);
            } else {
              byKey.delete(written.key);
            }
          }
          effectiveEntries = Array.from(byKey.values());
        }
        setEntries(effectiveEntries);
        // A reload can reshape the visible row set; stale bulk-reset selection must not survive.
        setSelectedKeys([]);
        // Pending-restart banner state must survive filtered browse responses (#9482): a
        // Show=Read-only or Modified-only request legitimately omits pending writable keys,
        // but the restart warning still applies. Only an unfiltered catalog response replaces
        // the key set outright; filtered responses merge new pending keys into the existing
        // set — but a key PRESENT in the response whose authoritative pendingRestart flag
        // has cleared is pruned (#9733), so a sibling restored by a multi-key write leaves
        // the banner under a filtered reload exactly as its row does. Keys absent from the
        // response stay untouched on browse reloads; after a multi-key write the caller
        // passes reconcilePendingKeys and absent affected keys are settled against the
        // durable pending-restart list (the same store the row flags are enriched from).
        const pendingKeysFromResult = effectiveEntries
          .filter((e) => e.pendingRestart && e.key)
          .map((e) => e.key as string);
        const unfilteredRequest =
          !filters.query?.trim() &&
          !filters.category &&
          !filters.sourceFile &&
          !filters.modifiedOnly &&
          !filters.pendingRestart &&
          !filters.driftedOnly &&
          !filters.secret &&
          !filters.restartRequired &&
          !filters.type &&
          filters.readOnly === undefined &&
          !filters.visibility;
        const clearedPendingKeys = new Set(
          effectiveEntries
            .filter((e) => e.key && !e.pendingRestart)
            .map((e) => e.key as string),
        );
        let durablePendingKeys: Set<string> | null = null;
        const absentReconcileKeys: string[] = [];
        if (reconcilePendingKeys) {
          const presentKeys = new Set(
            effectiveEntries.map((e) => e.key).filter((k): k is string => Boolean(k)),
          );
          for (const key of new Set(reconcilePendingKeys)) {
            if (key && !presentKeys.has(key)) {
              absentReconcileKeys.push(key);
            }
          }
        }
        if (absentReconcileKeys.length > 0) {
          try {
            const durable = await listConfigurationCatalogPendingRestarts();
            if (gen !== catalogLoadGen.current) {
              return;
            }
            if (Array.isArray(durable)) {
              durablePendingKeys = new Set(
                durable
                  .map((record) => record?.key)
                  .filter((k): k is string => Boolean(k)),
              );
            }
          } catch {
            // Keep the existing banner entries (safe direction: an unnecessary restart
            // prompt, never a silently dropped restart warning) when the durable list
            // is unavailable; the next reload reconciles again.
            durablePendingKeys = null;
          }
        }
        const applyAbsentReconcile = (next: string[]): string[] => {
          if (!durablePendingKeys) {
            return next;
          }
          const reconciled = [...next];
          for (const key of absentReconcileKeys) {
            if (durablePendingKeys.has(key)) {
              if (!reconciled.includes(key)) {
                reconciled.push(key);
              }
            } else {
              const index = reconciled.indexOf(key);
              if (index >= 0) {
                reconciled.splice(index, 1);
              }
            }
          }
          return reconciled;
        };
        if (unfilteredRequest) {
          setPendingRestartKeys(applyAbsentReconcile([...pendingKeysFromResult]));
        } else {
          setPendingRestartKeys((prev) =>
            applyAbsentReconcile(
              prev
                .filter((key) => !clearedPendingKeys.has(key))
                .concat(
                  pendingKeysFromResult.filter((key) => !prev.includes(key)),
                ),
            ),
          );
        }
      } catch (err) {
        if (isSessionRedirectError(err)) {
          return;
        }
        if (gen !== catalogLoadGen.current) {
          return;
        }
        if (err instanceof ConfigurationCatalogForbiddenError) {
          setForbidden(true);
          setEntries([]);
        } else {
          setError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
        }
      } finally {
        if (gen === catalogLoadGen.current) {
          setLoading(false);
        }
      }
    },
    [
      query,
      category,
      sourceFile,
      modifiedOnly,
      visibility,
      accessFilter,
      pendingRestartOnly,
      driftedOnly,
      secretOnly,
      restartRequiredOnly,
      dataType,
      matchesActiveEntryFilters,
    ],
  );

  // Pending-restart cluster details (#9704): fetched on demand when the banner expands. The
  // generation guard drops a stale response from a previous expand/collapse.
  const loadPendingCluster = useCallback(async () => {
    const gen = ++pendingClusterLoadGen.current;
    setPendingClusterLoading(true);
    setPendingClusterError(null);
    try {
      const list = await listConfigurationCatalogPendingRestarts();
      if (gen !== pendingClusterLoadGen.current) {
        return;
      }
      setPendingClusterEntries(list);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (gen !== pendingClusterLoadGen.current) {
        return;
      }
      if (err instanceof ConfigurationCatalogForbiddenError) {
        setPendingClusterError(message(ADMIN_MSG.CONFIG_FORBIDDEN));
      } else {
        setPendingClusterError(
          formatApiError(err, message(ADMIN_MSG.CONFIG_PENDING_RESTART_CLUSTER_ERROR)),
        );
      }
    } finally {
      if (gen === pendingClusterLoadGen.current) {
        setPendingClusterLoading(false);
      }
    }
  }, []);

  const togglePendingCluster = useCallback(() => {
    if (pendingClusterOpen) {
      setPendingClusterOpen(false);
      return;
    }
    setPendingClusterOpen(true);
    void loadPendingCluster();
  }, [pendingClusterOpen, loadPendingCluster]);

  // Admin-only stale-entry clear (#9704): an in-app confirm guards the write. Cancel/Escape
  // perform zero POSTs; a Designer caller (canEdit=false) never reaches the POST.
  const requestClearPendingRestart = useCallback(
    async (entry: ConfigurationCatalogPendingRestartEntry) => {
      const key = entry.key;
      if (!canEdit || !key || pendingClearingKey != null) {
        return;
      }
      const nodeLabel =
        entry.nodeId || message(ADMIN_MSG.CONFIG_PENDING_RESTART_CLUSTER_UNKNOWN_NODE);
      setPendingClearConfirmOpen(true);
      let confirmed: boolean;
      try {
        confirmed = await pendingClearDialogs.confirm(
          message(ADMIN_MSG.CONFIG_PENDING_RESTART_CLEAR_CONFIRM_BODY, [key, nodeLabel]),
        );
      } finally {
        setPendingClearConfirmOpen(false);
      }
      if (!confirmed) {
        return;
      }
      setPendingClearingKey(key);
      setPendingClusterError(null);
      setPendingClearSuccess(null);
      try {
        await clearConfigurationCatalogPendingRestarts({ keys: [key] });
        setPendingClusterEntries((prev) => prev.filter((e) => e.key !== key));
        setPendingRestartKeys((prev) => prev.filter((k) => k !== key));
        setPendingClearSuccess(message(ADMIN_MSG.CONFIG_PENDING_RESTART_CLEAR_OK, [key]));
        void load();
        void loadFacets();
      } catch (err) {
        if (isSessionRedirectError(err)) {
          return;
        }
        if (err instanceof ConfigurationCatalogForbiddenError) {
          setPendingClusterError(message(ADMIN_MSG.CONFIG_EDIT_FORBIDDEN));
        } else {
          setPendingClusterError(
            formatApiError(err, message(ADMIN_MSG.CONFIG_PENDING_RESTART_CLEAR_ERROR)),
          );
        }
      } finally {
        setPendingClearingKey(null);
      }
    },
    [canEdit, pendingClearingKey, pendingClearDialogs, load, loadFacets],
  );

  useEffect(() => {
    void load();
    void loadFacets();
    // Load once on mount with the initial (blank) filters; later loads are
    // driven by the Refresh/Search controls and browse-filter toggles so typing
    // does not refetch per keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Role-aware read-only mode (#9653): if facets resolve canEdit=false while an ADMIN
  // visibility filter is active (only possible in the brief window before facets load),
  // drop that filter back to all so a Designer never sits on an empty ADMIN query.
  useEffect(() => {
    if (facets?.canEdit === false && visibility === "ADMIN") {
      setVisibility("");
      void load({ visibility: "" });
    }
  }, [facets, visibility, load]);

  // Clear filters (#9358): reset every browse filter — the server draft filters
  // (search/category/source file) plus the client-side modified/visibility/access/
  // pending-restart filters — and reload with cleared server params.
  const clearFilters = useCallback(() => {
    setQuery("");
    setCategory("");
    setSourceFile("");
    setModifiedOnly(false);
    setVisibility("");
    setAccessFilter("all");
    setPendingRestartOnly(false);
    setDriftedOnly(false);
    setSecretOnly(false);
    setRestartRequiredOnly(false);
    setDataType("");
    void load({
      query: "",
      category: "",
      sourceFile: "",
      modifiedOnly: false,
      visibility: "",
      accessFilter: "all",
      pendingRestartOnly: false,
      driftedOnly: false,
      secretOnly: false,
      restartRequiredOnly: false,
      dataType: "",
    });
  }, [load]);

  // The server applies the browse filters (#9482: modifiedOnly/pendingRestart/readOnly/
  // visibility are sent to GET /configcatalog). This same-predicate guard keeps the UI
  // immediately consistent over the returned rows (absent readOnly counts as writable) and
  // never widens what the server/RBAC returned.
  const visibleEntries = useMemo(
    () =>
      entries.filter(
        (e) =>
          (!modifiedOnly || e.modifiedFromDefault === true) &&
          (!visibility || e.visibility === visibility) &&
          (accessFilter === "all" ||
            (accessFilter === "readonly" ? e.readOnly === true : e.readOnly !== true)) &&
          (!pendingRestartOnly || e.pendingRestart === true) &&
          (!driftedOnly || e.inMemoryDrift === true) &&
          (!secretOnly || e.secret === true) &&
          (!restartRequiredOnly || e.restartRequired === true) &&
          (!dataType || (e.dataType ?? "").toLowerCase() === dataType.toLowerCase()),
      ),
    [
      entries,
      modifiedOnly,
      visibility,
      accessFilter,
      pendingRestartOnly,
      driftedOnly,
      secretOnly,
      restartRequiredOnly,
      dataType,
    ],
  );

  // Bulk reset selection (#9655): only visible, modified, writable entries can be selected.
  const bulkResettableKeys = useMemo(
    () =>
      visibleEntries
        .filter((e) => Boolean(e.key) && e.modifiedFromDefault === true && e.readOnly !== true)
        .map((e) => e.key as string),
    [visibleEntries],
  );
  const activeSelectedKeys = useMemo(
    () => selectedKeys.filter((key) => bulkResettableKeys.includes(key)),
    [selectedKeys, bulkResettableKeys],
  );
  const selectedKeySet = useMemo(() => new Set(activeSelectedKeys), [activeSelectedKeys]);

  const toggleSelectKey = useCallback(
    (key: string, checked: boolean) => {
      // Role-aware read-only mode (#9653): Designer callers (canEdit=false) never select
      // rows for bulk reset (#9655); the checkboxes are also disabled in that mode.
      if (!canEdit) {
        return;
      }
      setSelectedKeys((prev) => {
        if (checked) {
          return prev.includes(key) ? prev : [...prev, key];
        }
        return prev.filter((k) => k !== key);
      });
    },
    [canEdit],
  );

  const toggleSelectAll = useCallback(
    (keys: string[], checked: boolean) => {
      if (!canEdit) {
        return;
      }
      setSelectedKeys((prev) => {
        if (checked) {
          const next = [...prev];
          for (const key of keys) {
            if (!next.includes(key)) {
              next.push(key);
            }
          }
          return next;
        }
        const remove = new Set(keys);
        return prev.filter((k) => !remove.has(k));
      });
    },
    [canEdit],
  );

  // Server-driven filter options (#9482): facets first, falling back to the distinct values in
  // the rows the server returned when the facets endpoint is unavailable.
  const categoryOptions = useMemo(
    () => (facets ? facets.categories : distinctSorted(entries.map((e) => e.category))),
    [facets, entries],
  );
  const sourceFileOptions = useMemo(
    () => (facets ? facets.sourceFiles : distinctSorted(entries.map((e) => e.sourceFile))),
    [facets, entries],
  );
  // Data-type options (#9908): facets.types first, falling back to distinct row values.
  const dataTypeOptions = useMemo(
    () =>
      facets
        ? (facets.types ?? distinctSorted(entries.map((e) => e.dataType)))
        : distinctSorted(entries.map((e) => e.dataType)),
    [facets, entries],
  );

  const resetHistory = useCallback(() => {
    historyLoadGen.current += 1;
    compareLoadGen.current += 1;
    setCompareFromBackupId("");
    setCompareToBackupId("");
    setCompareResult(null);
    setCompareLoading(false);
    setCompareError(null);
    setBackupExportError(null);
    setBackupExportSuccess(null);
    // resetHistory runs exactly when the inspection is closed or replaced by
    // inspecting another key (see inspect / detail-close), so this is also
    // the moment pending write completions for the old key go stale (#9172).
    inspectionGen.current += 1;
    setHistoryOpen(false);
    setHistoryEntries([]);
    setHistoryLoading(false);
    setHistoryError(null);
    // Deliberately do NOT clear rollingBackId here: a pending targeted rollback
    // owns that write lock until its own finally settles it (see
    // rollbackToBackup). Clearing it on inspect/close would drop writeBusy and
    // re-enable competing Save/roll-back writes against the same file (#9121).
  }, []);

  const inspect = useCallback(
    async (
      key: string,
      trigger?: HTMLButtonElement | null,
      options?: { suppressError?: boolean },
    ) => {
      if (trigger) {
        detailTriggerRef.current = trigger;
      }
      setDetailLoading(true);
      setDetailError(null);
      resetHistory();
      try {
        const detail = await getConfigurationCatalogEntry(key);
        pendingDeepLinkKeyRef.current = "";
        setSelected(detail);
        setEditValue(initialEditValue(detail));
        setListDraft("");
        setListError(null);
        setEditError(null);
        setEditSuccess(null);
        setEditConflict(null);
        setActionConflict(null);
        // Invalidate any history load started for the previously selected key
        // during this detail-loading window, so a late response for the old key
        // can never populate the newly selected key's history panel (#9121).
        resetHistory();
      } catch (err) {
        if (isSessionRedirectError(err)) {
          return;
        }
        // Deep-link degradation (#9795): a Designer opening an Admin-only ?key=
        // gets the same 404 as an unknown key (the server never leaks ADMIN
        // entries to Designer callers, #9067). Fail soft — no error banner, no
        // forbidden takeover, and the key param is dropped by the URL sync as
        // the browse view simply stays put.
        if (
          options?.suppressError &&
          (err instanceof ConfigurationCatalogNotFoundError ||
            err instanceof ConfigurationCatalogForbiddenError)
        ) {
          pendingDeepLinkKeyRef.current = "";
          setSelected(null);
          return;
        }
        if (err instanceof ConfigurationCatalogForbiddenError) {
          setForbidden(true);
        } else {
          setDetailError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
        }
      } finally {
        setDetailLoading(false);
      }
    },
    [resetHistory],
  );

  // Deep-link inspection (#9795): settle the initial ?key= exactly once. The
  // mount catalog load above already carries the URL filters; a suppressed
  // failure (Designer/unknown key) leaves that browse view untouched.
  const deepLinkInspectStarted = useRef(false);
  useEffect(() => {
    if (deepLinkInspectStarted.current) {
      return;
    }
    deepLinkInspectStarted.current = true;
    if (initialUrlState.key) {
      void inspect(initialUrlState.key, null, { suppressError: true });
    }
  }, [initialUrlState.key, inspect]);

  // URL sync (#9795): mirror the applied browse state + inspected key into the
  // address bar with replaceState so reload/share restores this exact view.
  // Unrelated params (entry/tab/tool/…) are preserved by the serializer.
  useEffect(() => {
    replaceConfigurationCatalogUrl({
      query,
      category,
      sourceFile,
      visibility,
      accessFilter,
      modifiedOnly,
      pendingRestartOnly,
      driftedOnly,
      secretOnly,
      restartRequiredOnly,
      dataType,
      key: selected?.key ?? pendingDeepLinkKeyRef.current,
    });
  }, [
    query,
    category,
    sourceFile,
    visibility,
    accessFilter,
    modifiedOnly,
    pendingRestartOnly,
    driftedOnly,
    secretOnly,
    restartRequiredOnly,
    dataType,
    selected?.key,
    // Settlement matters: a suppressed deep-link failure clears the pending
    // key ref without any other dep changing, so the loading flip is what
    // re-runs the sync that drops ?key= from the URL (#9795).
    detailLoading,
  ]);

  // Catalog-row + pending-restart application (#9172): unconditional — the
  // row for the written key must reflect the server result even when the
  // admin has since closed the detail or inspected another key. Detail /
  // editor application stays in applyUpdatedEntry, gated by callers on the
  // inspection generation still being current.
  const applyUpdatedEntryToCatalog = useCallback(
    (updated: ConfigurationCatalogEntry) => {
      if (updated.key) {
        recentWriteResults.current.set(updated.key, {
          seq: ++catalogWriteSeq.current,
          entry: updated,
        });
      }
      setEntries((prev) => {
        const exists = prev.some((e) => e.key === updated.key);
        const included = matchesActiveEntryFilters(updated);
        if (exists) {
          if (!included) {
            return prev.filter((e) => e.key !== updated.key);
          }
          return prev.map((e) => (e.key === updated.key ? { ...e, ...updated } : e));
        }
        // Reconcile a write that makes a previously filtered-out key match the active filters
        // (for example saving a value while Modified-only is on).
        return included ? [...prev, updated] : prev;
      });
      if (updated.key) {
        if (updated.pendingRestart) {
          setPendingRestartKeys((prev) =>
            prev.includes(updated.key as string) ? prev : [...prev, updated.key as string],
          );
        } else {
          setPendingRestartKeys((prev) => prev.filter((k) => k !== updated.key));
        }
      }
      // Writes change modified/pending counts: refresh the server-driven pill counts (#9482).
      void loadFacets();
    },
    [loadFacets, matchesActiveEntryFilters],
  );

  const applyUpdatedEntry = useCallback(
    (updated: ConfigurationCatalogEntry) => {
      applyUpdatedEntryToCatalog(updated);
      setSelected(updated);
      // Secrets always return to the blank "keep stored" state after any save/rollback.
      setEditValue(updated.secret ? "" : initialEditValue(updated));
      setListDraft("");
      setListError(null);
      // A successful save/overwrite/rollback/reset that installs this entry supersedes any
      // #9794 conflict banner: its "preserved draft" has just been replaced by this result,
      // so leaving it up would offer an overwrite of a draft that no longer exists.
      setEditConflict(null);
      // The same fresh entry supersedes an action-conflict banner (#9905): its stale entry
      // snapshot (and token) has just been replaced by the server result.
      setActionConflict(null);
    },
    [applyUpdatedEntryToCatalog],
  );

  const handleEditFailure = useCallback((err: unknown) => {
    if (isSessionRedirectError(err)) {
      return;
    }
    if (err instanceof ConfigurationCatalogValidationError) {
      setEditError(err.message);
    } else if (err instanceof ConfigurationCatalogForbiddenError) {
      // Write 403 (non-Admin) must not hide the readable catalog — surface it in the editor.
      setEditError(message(ADMIN_MSG.CONFIG_EDIT_FORBIDDEN));
    } else {
      setEditError(formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC)));
    }
  }, []);

  // Backup history load (#9121): Admin-only server-side; failures surface inline in the
  // history panel and never blank the browsable catalog.
  const loadHistoryFor = useCallback(async (key: string) => {
    const gen = ++historyLoadGen.current;
    // Invalidate any in-flight snapshot comparison (#9796): clear its loading state here,
    // because the stale completion's finally skips clearing it (generation mismatch) — without
    // this, closing/reopening Backup history mid-compare would leave the selectors and the
    // Compare button disabled indefinitely.
    compareLoadGen.current += 1;
    setCompareLoading(false);
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const entries = await listConfigurationCatalogHistory(key);
      if (gen !== historyLoadGen.current) {
        return undefined;
      }
      setHistoryEntries(entries);
      // Snapshot-compare defaults (#9796): the two newest snapshots (or the single snapshot on
      // both sides), with any stale compare/download outcome from the previous load cleared.
      // Bump the compare generation again so a comparison started during this load cannot
      // repopulate the panel after the defaults reset.
      compareLoadGen.current += 1;
      setCompareLoading(false);
      setCompareFromBackupId(entries[0]?.backupId ?? "");
      setCompareToBackupId(entries[1]?.backupId ?? entries[0]?.backupId ?? "");
      setCompareResult(null);
      setCompareError(null);
      setBackupExportError(null);
      setBackupExportSuccess(null);
      return entries;
    } catch (err) {
      if (gen !== historyLoadGen.current) {
        return undefined;
      }
      if (isSessionRedirectError(err)) {
        return undefined;
      }
      setHistoryEntries([]);
      if (err instanceof ConfigurationCatalogForbiddenError) {
        setHistoryError(message(ADMIN_MSG.CONFIG_EDIT_FORBIDDEN));
      } else {
        setHistoryError(formatApiError(err, message(ADMIN_MSG.CONFIG_HISTORY_ERROR)));
      }
      return undefined;
    } finally {
      if (gen === historyLoadGen.current) {
        setHistoryLoading(false);
      }
    }
  }, []);

  const toggleHistory = useCallback(() => {
    // History is Admin-only server-side (#9653): ignore activation in read-only caller mode.
    if (!canEdit) {
      return;
    }
    // While a detail load is pending `selected` still names the PREVIOUS key;
    // starting its history load now would make that stale load the current
    // generation and populate the next key's panel (#9121). The button is also
    // disabled during detailLoading — this guard covers programmatic clicks.
    if (detailLoading) {
      return;
    }
    if (historyOpen) {
      setHistoryOpen(false);
      return;
    }
    setHistoryOpen(true);
    if (selected?.key) {
      void loadHistoryFor(selected.key);
    }
  }, [historyOpen, selected, loadHistoryFor, detailLoading, canEdit]);

  // Backup snapshot comparison (#9796): Admin-only server-side; failures surface inline in the
  // history panel and never blank the browsable catalog. A stale completion (key switched or a
  // newer history load started) is discarded via compareLoadGen.
  const compareSnapshots = useCallback(async () => {
    const inspectedKey = selectedKeyRef.current;
    const fromId = compareFromBackupId.trim();
    const toId = compareToBackupId.trim();
    if (!inspectedKey || !fromId || !toId) {
      return;
    }
    const gen = ++compareLoadGen.current;
    setCompareLoading(true);
    setCompareError(null);
    try {
      const result = await getConfigurationCatalogBackupCompare(inspectedKey, fromId, toId);
      if (gen !== compareLoadGen.current || selectedKeyRef.current !== inspectedKey) {
        return;
      }
      setCompareResult(result);
    } catch (err) {
      if (gen !== compareLoadGen.current || selectedKeyRef.current !== inspectedKey) {
        return;
      }
      if (isSessionRedirectError(err)) {
        return;
      }
      setCompareResult(null);
      if (err instanceof ConfigurationCatalogForbiddenError) {
        setCompareError(message(ADMIN_MSG.CONFIG_EDIT_FORBIDDEN));
      } else if (err instanceof ConfigurationCatalogValidationError) {
        setCompareError(err.message);
      } else {
        setCompareError(formatApiError(err, message(ADMIN_MSG.CONFIG_HISTORY_COMPARE_ERROR)));
      }
    } finally {
      if (gen === compareLoadGen.current) {
        setCompareLoading(false);
      }
    }
  }, [compareFromBackupId, compareToBackupId]);

  // Redacted backup snapshot download (#9796): Admin-only server-side (403 surfaces inline);
  // the server body is already secret-masked and the JSON path re-masks client-side. Failures
  // surface beside the history table and never blank the catalog.
  const downloadBackup = useCallback(
    async (entry: ConfigurationCatalogHistoryEntry, format: ConfigurationCatalogExportFormat) => {
      const inspectedKey = selectedKeyRef.current;
      const backupId = entry.backupId;
      if (!inspectedKey || !backupId) {
        return;
      }
      setExportingBackupId(backupId);
      setBackupExportError(null);
      setBackupExportSuccess(null);
      try {
        const downloaded = await exportConfigurationCatalogBackup(inspectedKey, backupId, format);
        if (selectedKeyRef.current !== inspectedKey) {
          return;
        }
        setBackupExportSuccess(
          message(ADMIN_MSG.CONFIG_HISTORY_DOWNLOAD_OK, [downloaded.entryCount]),
        );
      } catch (err) {
        if (selectedKeyRef.current !== inspectedKey) {
          return;
        }
        if (isSessionRedirectError(err)) {
          return;
        }
        if (err instanceof ConfigurationCatalogForbiddenError) {
          setBackupExportError(message(ADMIN_MSG.CONFIG_EDIT_FORBIDDEN));
        } else {
          setBackupExportError(
            formatApiError(err, message(ADMIN_MSG.CONFIG_HISTORY_DOWNLOAD_ERROR)),
          );
        }
      } finally {
        setExportingBackupId(null);
      }
    },
    [],
  );

  // Audit history load (#9190): Admin-only server-side; failures surface inline in the audit
  // panel and never blank the browsable catalog. Filters/pagination go to the server.
  // The filters are an explicit parameter — never the draft input state — so Prev/Next
  // always paginate the applied snapshot for the displayed page, and the Apply submit
  // is the only path that swaps in a new snapshot (at offset 0) (#9215).
  const loadAuditPage = useCallback(
    async (offset: number, filters: AuditFilterSnapshot) => {
      const gen = ++auditLoadGen.current;
      setAuditLoading(true);
      setAuditError(null);
      try {
        const page = await listConfigurationCatalogAudit({
          key: filters.key,
          actor: filters.actor,
          sourceFile: filters.sourceFile,
          action: filters.action,
          since: filters.since,
          until: filters.until,
          offset,
          limit: AUDIT_PAGE_SIZE,
        });
        if (gen !== auditLoadGen.current) {
          return;
        }
        setAuditPage(page);
        setAuditOffset(page.offset ?? offset);
        setAuditEntries(page.entries ?? []);
        // Retention health (#9839): refresh alongside the page; failures are non-fatal and
        // simply hide the banner (same gen guard as the page itself).
        void (async () => {
          try {
            const stats = await getConfigurationCatalogAuditStats();
            if (gen === auditLoadGen.current) {
              setAuditStats(stats ?? null);
            }
          } catch {
            if (gen === auditLoadGen.current) {
              setAuditStats(null);
            }
          }
        })();
      } catch (err) {
        if (gen !== auditLoadGen.current) {
          return;
        }
        if (isSessionRedirectError(err)) {
          return;
        }
        setAuditEntries([]);
        setAuditPage(null);
        if (err instanceof ConfigurationCatalogForbiddenError) {
          setAuditError(message(ADMIN_MSG.CONFIG_AUDIT_FORBIDDEN));
        } else {
          setAuditError(formatApiError(err, message(ADMIN_MSG.CONFIG_AUDIT_ERROR)));
        }
      } finally {
        if (gen === auditLoadGen.current) {
          setAuditLoading(false);
        }
      }
    },
    [],
  );

  // Redacted audit-history export (#9269): exports the APPLIED filter snapshot (the same set
  // behind the displayed page), never unapplied draft edits — matching pagination semantics
  // (#9215). Errors surface inline in the audit panel and never trigger a download.
  const handleAuditExport = useCallback(
    async (format: ConfigurationCatalogAuditExportFormat) => {
      if (!canEdit) {
        return;
      }
      setAuditExportingFormat(format);
      setAuditExportError(null);
      setAuditExportSuccess(null);
      try {
        const downloaded = await exportConfigurationCatalogAudit(appliedAuditFilters, format);
        setAuditExportSuccess(
          message(ADMIN_MSG.CONFIG_AUDIT_EXPORT_OK, [downloaded.entryCount]),
        );
      } catch (err) {
        if (isSessionRedirectError(err)) {
          return;
        }
        if (err instanceof ConfigurationCatalogForbiddenError) {
          setAuditExportError(message(ADMIN_MSG.CONFIG_AUDIT_FORBIDDEN));
        } else {
          setAuditExportError(
            formatApiError(err, message(ADMIN_MSG.CONFIG_AUDIT_EXPORT_ERROR)),
          );
        }
      } finally {
        setAuditExportingFormat(null);
      }
    },
    [appliedAuditFilters, canEdit],
  );

  const closeAudit = useCallback(() => {
    auditLoadGen.current += 1;
    setAuditOpen(false);
    setAuditLoading(false);
    setAuditStats(null);
    setAuditError(null);
    setAuditExportError(null);
    setAuditExportSuccess(null);
    restoreFocusTo(auditButtonRef.current);
  }, []);

  const toggleAudit = useCallback(() => {
    if (!canEdit) {
      return;
    }
    if (auditOpen) {
      closeAudit();
      return;
    }
    setAuditOpen(true);
    // Reopening reloads the applied snapshot at offset 0; unapplied draft
    // edits stay in the inputs until the admin submits the audit form.
    void loadAuditPage(0, appliedAuditFilters);
  }, [auditOpen, closeAudit, loadAuditPage, appliedAuditFilters, canEdit]);

  // Per-key audit shortcut (#9795): the detail panel's "View audit history"
  // opens the audit drawer pre-filtered to the inspected key — draft and
  // applied snapshots both reset to exactly that key at offset 0, so the
  // first page (and any export) is scoped to the key and nothing else.
  const openAuditForKey = useCallback(
    (key: string) => {
      if (!canEdit || !key) {
        return;
      }
      const filters: AuditFilterSnapshot = { ...EMPTY_AUDIT_FILTERS, key };
      setAuditKeyFilter(key);
      setAuditActorFilter("");
      setAuditSourceFilter("");
      setAuditActionFilter("");
      setAuditSinceFilter("");
      setAuditUntilFilter("");
      setAppliedAuditFilters(filters);
      setAuditOpen(true);
      void loadAuditPage(0, filters);
    },
    [canEdit, loadAuditPage],
  );

  // Chip editor (#9483): add the draft entry (or a comma-pasted batch of entries) as chips.
  // Blank or duplicate candidates are rejected inline with nothing added; on success the pending
  // save value (editValue) is re-serialized comma-separated and the draft clears.
  const addListTokens = useCallback(() => {
    if (!canEdit || !selected || selected.readOnly || !isListEntry(selected)) {
      return;
    }
    const segments = listDraft.split(",").map((token) => token.trim());
    const existing = parseListValue(editValue);
    const error = newListTokenError(selected, existing, segments);
    if (error) {
      setListError(error);
      return;
    }
    setEditValue(serializeListValue([...existing, ...segments]));
    setListDraft("");
    setListError(null);
  }, [selected, listDraft, editValue, canEdit]);

  /** Chip editor (#9483): remove one chip by index; the pending save value re-serializes cleanly. */
  const removeListToken = useCallback(
    (index: number) => {
      if (!canEdit || !selected || selected.readOnly || !isListEntry(selected)) {
        return;
      }
      const tokens = parseListValue(editValue).filter((_, i) => i !== index);
      setEditValue(serializeListValue(tokens));
      setListError(null);
    },
    [selected, editValue, canEdit],
  );

  // Chip editor (#9483): fold a not-yet-added draft entry into the value being saved, with the
  // same blank/duplicate guard as Add — an invalid draft blocks the save inline and sends
  // nothing ({@code null}). Shared by saveEdit and the #9794 conflict Overwrite retry so a
  // pending chip draft can never be silently discarded by either path (Codex review #9794).
  const foldPendingListDraft = useCallback((): string | null => {
    if (!selected || !isListEntry(selected) || listDraft.trim() === "") {
      return editValue;
    }
    const segments = listDraft.split(",").map((token) => token.trim());
    const draftError = newListTokenError(selected, parseListValue(editValue), segments);
    if (draftError) {
      setListError(draftError);
      return null;
    }
    const folded = serializeListValue([...parseListValue(editValue), ...segments]);
    setEditValue(folded);
    setListDraft("");
    setListError(null);
    return folded;
  }, [selected, listDraft, editValue]);

  // Shared single-key write (#9821): performs the PUT with the already validated / folded
  // value and applies the response under the inspection-generation guard. Called directly
  // for low-impact live-reload edits and — after explicit confirmation — from the
  // high-impact masked-diff dialog; both paths share identical error/conflict handling.
  const performSave = useCallback(
    async (
      inspectedKey: string,
      gen: number,
      expectedCurrentValue: string | undefined,
      valueToSave: string,
    ) => {
      setSaving(true);
      try {
        const updated = await updateConfigurationCatalogEntry(
          inspectedKey,
          valueToSave,
          expectedCurrentValue,
        );
        // #9172: catalog row always updates; detail/editor/history only when
        // this inspection is still current (not closed/replaced meanwhile).
        if (inspectionGen.current === gen) {
          applyUpdatedEntry(updated);
          setEditSuccess(message(ADMIN_MSG.CONFIG_SAVE_OK));
          if (historyOpen) {
            void loadHistoryFor(updated.key ?? inspectedKey);
          }
        } else {
          applyUpdatedEntryToCatalog(updated);
        }
      } catch (err) {
        if (inspectionGen.current === gen) {
          if (isSessionRedirectError(err)) {
            return;
          }
          if (err instanceof ConfigurationCatalogConflictError) {
            // #9794: stale token — show the conflict banner and keep the draft untouched in
            // editValue so Reload-vs-Overwrite is a deliberate choice, never a silent loss.
            setEditConflict(err.message);
          } else {
            handleEditFailure(err);
          }
        }
      } finally {
        setSaving(false);
      }
    },
    [
      applyUpdatedEntry,
      applyUpdatedEntryToCatalog,
      handleEditFailure,
      historyOpen,
      loadHistoryFor,
    ],
  );

  // Conflict Overwrite retry write (#9794 + #9821): retry the already validated/folded draft
  // once with the fresh token read during the Overwrite preflight. A further concurrent
  // change re-raises the conflict banner with the draft still preserved. Reached only
  // through the shared pre-save confirmation gate for high-impact values (Codex #9821).
  const performOverwrite = useCallback(
    async (
      inspectedKey: string,
      gen: number,
      draftValue: string,
      freshToken: string | undefined,
    ) => {
      setEditError(null);
      setEditSuccess(null);
      setSaving(true);
      try {
        const updated = await updateConfigurationCatalogEntry(
          inspectedKey,
          draftValue,
          freshToken,
        );
        if (inspectionGen.current === gen) {
          applyUpdatedEntry(updated);
          setEditConflict(null);
          setEditSuccess(message(ADMIN_MSG.CONFIG_SAVE_OK));
          if (historyOpen) {
            void loadHistoryFor(updated.key ?? inspectedKey);
          }
        } else {
          applyUpdatedEntryToCatalog(updated);
        }
      } catch (err) {
        if (inspectionGen.current !== gen || isSessionRedirectError(err)) {
          return;
        }
        if (err instanceof ConfigurationCatalogConflictError) {
          setEditConflict(err.message);
        } else {
          handleEditFailure(err);
        }
      } finally {
        setSaving(false);
      }
    },
    [
      applyUpdatedEntry,
      applyUpdatedEntryToCatalog,
      handleEditFailure,
      historyOpen,
      loadHistoryFor,
    ],
  );

  // Paired-constraint classification needs the sibling key's effective value (#9821). The
  // browse list is server-filtered, so a sibling the active search/filter excluded is fetched
  // individually (server authoritative) instead of classifying from an omitted row. Returns
  // null when no fetch is needed so the common path stays synchronous.
  const missingPairedSiblingKey = useCallback(
    (entry: ConfigurationCatalogEntry): string | null => {
      const siblingKey = pairedConstraintSiblingKey(entry);
      if (!siblingKey) {
        return null;
      }
      const siblingLower = siblingKey.toLowerCase();
      const present = entries.some(
        (candidate) => (candidate.key ?? "").toLowerCase() === siblingLower,
      );
      return present ? null : siblingKey;
    },
    [entries],
  );

  // Fetch the filter-excluded paired sibling and append it so saveImpactFor sees its real
  // effective value. A failed lookup falls back to the loaded entries (the server remains
  // authoritative and rejects an invalid pair before any write).
  const loadMissingPairedSibling = useCallback(
    async (siblingKey: string): Promise<ConfigurationCatalogEntry[]> => {
      try {
        const sibling = await getConfigurationCatalogEntry(siblingKey);
        return [...entries, sibling];
      } catch (err) {
        if (isSessionRedirectError(err)) {
          return entries;
        }
        return entries;
      }
    },
    [entries],
  );

  const saveEdit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!selected?.key || !canEdit || selected.readOnly || writeBusy) {
        return;
      }
      const inspectedKey = selected.key;
      const gen = inspectionGen.current;
      // Optimistic concurrency (#9794): the token captured when this entry was loaded (or last
      // refreshed) guards the write; absent on legacy payloads → unconditional legacy update.
      const expectedCurrentValue = selected.concurrencyToken;
      setEditError(null);
      setEditSuccess(null);
      setEditConflict(null);
      // #9397: enforce the advertised numeric bounds client-side before any request; the
      // server keeps validating everything (including rules not expressible as min/max).
      const constraintError = numericConstraintError(selected, editValue);
      if (constraintError) {
        setEditError(constraintError);
        return;
      }
      // Chip editor (#9483): fold a not-yet-added draft entry into the value being saved
      // (shared with the conflict Overwrite path); an invalid draft blocks inline.
      const valueToSave = foldPendingListDraft();
      if (valueToSave === null) {
        return;
      }
      // Pre-save confirmation (#9821): restart-required edits, secret rotations, and
      // drafts that complete a paired constraint open the masked-diff dialog and write
      // nothing until confirmed. Low-impact live-reload edits stay single-click.
      const missingSibling = missingPairedSiblingKey(selected);
      let impactEntries = entries;
      if (missingSibling) {
        // Lock the editor during the paired-sibling preflight (Codex review #9821): a
        // concurrent Revert/Reset or second Save must not race the captured draft.
        setSaving(true);
        try {
          impactEntries = await loadMissingPairedSibling(missingSibling);
        } finally {
          setSaving(false);
        }
        if (inspectionGen.current !== gen) {
          return;
        }
      }
      const impact = saveImpactFor(selected, valueToSave, impactEntries);
      if (impact.highImpact) {
        setPendingSave({
          key: inspectedKey,
          value: valueToSave,
          concurrencyToken: expectedCurrentValue,
          gen,
          impact,
          mode: "save",
        });
        return;
      }
      await performSave(inspectedKey, gen, expectedCurrentValue, valueToSave);
    },
    [
      selected,
      editValue,
      entries,
      missingPairedSiblingKey,
      loadMissingPairedSibling,
      foldPendingListDraft,
      performSave,
      writeBusy,
      canEdit,
    ],
  );

  // Confirming the high-impact save (#9821): the masked-diff dialog is the only path to
  // the write for those edit classes (a direct Save or a conflict Overwrite retry). Cancel
  // / Escape clears the pending save and leaves the draft untouched with zero writes.
  const confirmPendingSave = useCallback(() => {
    const pending = pendingSave;
    setPendingSave(null);
    if (!pending) {
      return;
    }
    if (pending.mode === "overwrite") {
      void performOverwrite(pending.key, pending.gen, pending.value, pending.freshToken);
      return;
    }
    void performSave(pending.key, pending.gen, pending.concurrencyToken, pending.value);
  }, [pendingSave, performSave, performOverwrite]);

  const cancelPendingSave = useCallback(() => {
    setPendingSave(null);
  }, []);

  // Inline Revert draft (#9821): restore the editor to the currently saved/masked value
  // and clear dirty state in place — no server round-trip and no request.
  const revertDraft = useCallback(() => {
    if (!selected || writeBusy || !canEdit || selected.readOnly) {
      return;
    }
    setEditValue(initialEditValue(selected));
    setListDraft("");
    setListError(null);
    setEditError(null);
  }, [selected, writeBusy, canEdit]);

  // Conflict Reload (#9794): discard the draft and re-inspect the key — inspect() clears the
  // banner, resets the editor from the latest server entry, and stores its fresh token.
  const reloadConflict = useCallback(() => {
    if (!selected?.key || writeBusy) {
      return;
    }
    void inspect(selected.key);
  }, [selected, inspect, writeBusy]);

  // Action-conflict Reload (#9905): discard the stale entry snapshot and re-inspect the key so
  // the latest value and a fresh concurrencyToken are loaded; inspect() clears the banner and
  // no action is retried automatically.
  const reloadActionConflict = useCallback(() => {
    if (!selected?.key || writeBusy) {
      return;
    }
    void inspect(selected.key);
  }, [selected, inspect, writeBusy]);

  // Conflict Overwrite (#9794): keep the draft, fetch the entry's fresh token, and retry the
  // same write once with it. A further concurrent change re-raises the banner with the draft
  // still preserved; other failures surface exactly like a normal save failure.
  const overwriteConflict = useCallback(async () => {
    if (!selected?.key || !canEdit || selected.readOnly || writeBusy) {
      return;
    }
    const inspectedKey = selected.key;
    const gen = inspectionGen.current;
    // Fold any not-yet-added chip draft into the retry exactly like saveEdit (Codex review
    // #9794): an invalid pending entry blocks the overwrite inline with the banner kept, and
    // a valid one is saved instead of being silently discarded by applyUpdatedEntry.
    const draftValue = foldPendingListDraft();
    if (draftValue === null) {
      return;
    }
    // Read the fresh entry FIRST (Codex review #9821): the overwrite replaces the server's
    // current value (not the stale loaded one), so classification and the masked diff use
    // the fresh value/token, and the editor is locked for the whole preflight so a
    // concurrent Revert/Reset/Save cannot race the captured draft.
    setSaving(true);
    let fresh: ConfigurationCatalogEntry;
    try {
      fresh = await getConfigurationCatalogEntry(inspectedKey);
    } catch (err) {
      setSaving(false);
      if (inspectionGen.current !== gen || isSessionRedirectError(err)) {
        return;
      }
      handleEditFailure(err);
      return;
    }
    if (inspectionGen.current !== gen) {
      setSaving(false);
      return;
    }
    // #9821: the Overwrite retry is still a save — a high-impact value (restart-required,
    // secret rotation, paired-constraint change) must pass the masked-diff confirmation
    // before the fresh-token PUT runs.
    const missingSibling = missingPairedSiblingKey(fresh);
    let impactEntries = entries;
    if (missingSibling) {
      impactEntries = await loadMissingPairedSibling(missingSibling);
      if (inspectionGen.current !== gen) {
        setSaving(false);
        return;
      }
    }
    const impact = saveImpactFor(fresh, draftValue, impactEntries);
    setSaving(false);
    if (impact.highImpact) {
      setPendingSave({
        key: inspectedKey,
        value: draftValue,
        gen,
        impact,
        mode: "overwrite",
        freshToken: fresh.concurrencyToken,
      });
      return;
    }
    await performOverwrite(inspectedKey, gen, draftValue, fresh.concurrencyToken);
  }, [
    selected,
    editValue,
    entries,
    missingPairedSiblingKey,
    loadMissingPairedSibling,
    foldPendingListDraft,
    performOverwrite,
    canEdit,
    writeBusy,
  ]);

  // Redacted export (#9068; filter parity + formats #9558): passes EVERY active filter —
  // search/category/source-file plus the browse toggles (modifiedOnly, pendingRestartOnly,
  // accessFilter, visibility) — so the download matches the browsed view exactly; server RBAC
  // and visibility filtering still apply. Errors surface inline and never trigger a download.
  const handleExport = useCallback(async () => {
    setExporting(true);
    setExportError(null);
    setExportSuccess(null);
    try {
      const filters: ConfigurationCatalogFilters = {
        query,
        category: category || undefined,
        sourceFile: sourceFile || undefined,
      };
      if (modifiedOnly) {
        filters.modifiedOnly = true;
      }
      if (pendingRestartOnly) {
        filters.pendingRestart = true;
      }
      if (driftedOnly) {
        filters.driftedOnly = true;
      }
      if (secretOnly) {
        filters.secret = true;
      }
      if (restartRequiredOnly) {
        filters.restartRequired = true;
      }
      if (dataType) {
        filters.type = dataType;
      }
      if (accessFilter !== "all") {
        filters.readOnly = accessFilter === "readonly";
      }
      if (visibility) {
        filters.visibility = visibility;
      }
      const downloaded = await exportRedactedConfigurationCatalog(filters, exportFormat);
      setExportSuccess(
        message(ADMIN_MSG.CONFIG_EXPORT_OK, [
          downloaded.entryCount ?? downloaded.payload.entries.length,
        ]),
      );
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (err instanceof ConfigurationCatalogForbiddenError) {
        setForbidden(true);
      } else {
        setExportError(formatApiError(err, message(ADMIN_MSG.CONFIG_EXPORT_ERROR)));
      }
    } finally {
      setExporting(false);
    }
  }, [
    query,
    category,
    sourceFile,
    modifiedOnly,
    pendingRestartOnly,
    driftedOnly,
    secretOnly,
    restartRequiredOnly,
    dataType,
    accessFilter,
    visibility,
    exportFormat,
  ]);

  const resetImportState = useCallback(() => {
    setImportText("");
    setImportError(null);
    setImportResult(null);
    setImportConfirming(false);
    setImportSuccess(null);
    setImportConflict(null);
  }, []);

  const closeImport = useCallback(() => {
    setImportOpen(false);
    resetImportState();
    restoreFocusTo(importButtonRef.current);
  }, [resetImportState]);

  const toggleImport = useCallback(() => {
    if (!canEdit) {
      return;
    }
    if (importOpen) {
      closeImport();
    } else {
      setImportOpen(true);
    }
  }, [importOpen, closeImport, canEdit]);

  // Role-aware read-only mode (#9653): if facets establish canEdit=false after mount, close any
  // Admin-only panel a caller opened during the pre-facets loading window (Import / Audit /
  // History / bulk reset #9655) and discard stale draft/result state so no Admin-only request
  // remains reachable.
  useEffect(() => {
    if (facets?.canEdit !== false) {
      return;
    }
    if (importOpen) {
      setImportOpen(false);
      resetImportState();
    }
    if (auditOpen) {
      auditLoadGen.current += 1;
      setAuditOpen(false);
      setAuditLoading(false);
      setAuditError(null);
      setAuditExportError(null);
      setAuditExportSuccess(null);
    }
    if (historyOpen) {
      historyLoadGen.current += 1;
      setHistoryOpen(false);
      setHistoryEntries([]);
      setHistoryLoading(false);
      setHistoryError(null);
    }
    if (bulkResetOpen) {
      setBulkResetOpen(false);
      setBulkResetKeys([]);
      setBulkResetPreview(null);
      setBulkResetError(null);
      setBulkResetSuccess(null);
      setBulkResetConflict(null);
    }
    setActionConflict(null);
    setSelectedKeys([]);
  }, [facets, importOpen, auditOpen, historyOpen, bulkResetOpen, resetImportState]);

  const handleImportTextChange = useCallback((value: string) => {
    setImportText(value);
    // Any edit to the pasted payload invalidates the previous dry-run diff; the admin must
    // preview again before the apply button can appear.
    setImportResult(null);
    setImportConfirming(false);
    setImportSuccess(null);
    setImportError(null);
    setImportConflict(null);
  }, []);

  const handleImportFile = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      return;
    }
    try {
      const text = await file.text();
      setImportText(text);
      setImportError(null);
      setImportResult(null);
      setImportConfirming(false);
      setImportSuccess(null);
      setImportConflict(null);
    } catch {
      setImportError(message(ADMIN_MSG.CONFIG_IMPORT_ERROR));
    }
  }, []);

  // Import preview (#9120 JSON, #9561 .properties, #9907 CSV): the format is detected from the
  // pasted/uploaded text. JSON is parsed client-side and posted as the export envelope;
  // .properties and CSV texts ride in the JSON-body import endpoints (/import-properties,
  // /import-csv) for the server-side parsers. Either way the server answers with the same typed
  // dry-run diff (dryRun=true) and no file is touched.
  const submitImport = useCallback(
    async (
      dryRun: boolean,
      selectedKeys?: string[],
      expectedTokens?: Record<string, string>,
    ) => {
      // Preview (selectedKeys undefined) keeps the established two-argument API calls; only a
      // selective apply (#9703) passes the explicit key list through, and an apply echoing
      // preview concurrency tokens (#9905) passes expectedTokens as the last argument.
      const importFormat = detectConfigurationCatalogImportFormat(importText);
      if (importFormat === "properties") {
        return selectedKeys === undefined
          ? importConfigurationCatalogProperties(importText, dryRun)
          : importConfigurationCatalogProperties(importText, dryRun, selectedKeys, expectedTokens);
      }
      if (importFormat === "csv") {
        return selectedKeys === undefined
          ? importConfigurationCatalogCsv(importText, dryRun)
          : importConfigurationCatalogCsv(importText, dryRun, selectedKeys, expectedTokens);
      }
      const payload = parseConfigurationCatalogImportJson(importText);
      return selectedKeys === undefined
        ? importConfigurationCatalog(payload, dryRun)
        : importConfigurationCatalog(payload, dryRun, selectedKeys, expectedTokens);
    },
    [importText],
  );

  const previewImport = useCallback(async () => {
    if (!canEdit) {
      return;
    }
    setImportPreviewing(true);
    setImportError(null);
    setImportSuccess(null);
    setImportConfirming(false);
    setImportConflict(null);
    try {
      const result = await submitImport(true);
      setImportResult(result);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setImportResult(null);
      if (err instanceof ConfigurationCatalogValidationError) {
        setImportError(err.message);
      } else if (err instanceof ConfigurationCatalogForbiddenError) {
        setImportError(message(ADMIN_MSG.CONFIG_EDIT_FORBIDDEN));
      } else {
        setImportError(formatApiError(err, message(ADMIN_MSG.CONFIG_IMPORT_ERROR)));
      }
    } finally {
      setImportPreviewing(false);
    }
  }, [submitImport, canEdit]);

  // Apply (#9120, selective #9703): explicit second confirmation; sends dryRun=false with the
  // operator-selected keys so the server applies only those rows (unselected invalid/unknown
  // rows no longer block), rejects selected invalid payloads, skips masked secret sentinels,
  // backs up, and applies atomically.
  const applyImport = useCallback(async (selectedKeys: string[]) => {
    if (!canEdit || writeBusy) {
      return;
    }
    setImportApplying(true);
    setImportError(null);
    setImportSuccess(null);
    setImportConflict(null);
    try {
      // Optimistic concurrency (#9905): echo the preview tokens for the selected rows so a
      // concurrent change since the preview is 409 instead of being silently overwritten.
      const expectedTokens = concurrencyTokensByKey(importResult?.rows, selectedKeys);
      const result = await submitImport(false, selectedKeys, expectedTokens);
      setImportResult(result);
      setImportConfirming(false);
      setImportSuccess(message(ADMIN_MSG.CONFIG_IMPORT_APPLIED, [result.appliedCount]));
      // Reload with the LATEST applied filter snapshot (#9482): filters toggled while the
      // import was in flight must win over this callback's captured state values. Reconcile
      // the banner for every applied key (#9733), including ones this response filters out.
      await load({ ...appliedCatalogFilters.current }, [
        ...selectedKeys,
        ...result.rows.map((row) => row.key ?? ""),
        ...result.restartRequiredKeys,
      ]);
      void loadFacets();
      if (result.restartRequiredKeys.length > 0) {
        setPendingRestartKeys((prev) => {
          const next = [...prev];
          for (const key of result.restartRequiredKeys) {
            if (!next.includes(key)) {
              next.push(key);
            }
          }
          return next;
        });
      }
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setImportConfirming(false);
      if (err instanceof ConfigurationCatalogConflictError) {
        // #9905: stale preview token — show the conflict banner and keep the preview visible so
        // the operator can Re-preview fresh values/tokens; nothing was written.
        setImportConflict(err.message);
      } else if (err instanceof ConfigurationCatalogValidationError) {
        setImportError(err.message);
      } else if (err instanceof ConfigurationCatalogForbiddenError) {
        setImportError(message(ADMIN_MSG.CONFIG_EDIT_FORBIDDEN));
      } else {
        setImportError(formatApiError(err, message(ADMIN_MSG.CONFIG_IMPORT_ERROR)));
      }
    } finally {
      setImportApplying(false);
    }
  }, [submitImport, load, loadFacets, canEdit, writeBusy, importResult]);

  // Rollback preview (#9702): fetch the masked file-wide affected-keys diff and open the
  // confirmation dialog. No rollback API write runs here — only the explicit confirm does.
  const requestRollbackPreview = useCallback(
    async (backupId?: string, targeted = false) => {
      if (
        !selected?.key ||
        !canEdit ||
        selected.readOnly ||
        writeBusy ||
        pendingRollback != null ||
        unsavedConfirmPendingRef.current
      ) {
        return;
      }
      const inspectedKey = selected.key;
      const gen = inspectionGen.current;
      setRollbackPreviewLoading(true);
      try {
        const diff = await getConfigurationCatalogRollbackDiff(inspectedKey, backupId);
        // #9172 pattern: a stale preview (another key inspected or the detail closed while
        // the diff was in flight) must never open a dialog for the wrong key.
        if (inspectionGen.current !== gen) {
          return;
        }
        setPendingRollback({
          key: inspectedKey,
          backupId: diff.backupId ?? backupId,
          targeted,
          diff,
        });
      } catch (err) {
        if (inspectionGen.current === gen) {
          handleEditFailure(err);
        }
      } finally {
        setRollbackPreviewLoading(false);
      }
    },
    [selected, canEdit, writeBusy, pendingRollback, handleEditFailure],
  );

  const rollbackEdit = useCallback(async () => {
    await requestRollbackPreview(undefined, false);
  }, [requestRollbackPreview]);

  // Confirmed rollback (#9702): executes exactly the snapshot the operator previewed.
  const performPendingRollback = useCallback(async () => {
    const pending = pendingRollback;
    if (
      !pending ||
      !selected?.key ||
      selected.key !== pending.key ||
      !canEdit ||
      selected.readOnly ||
      writeBusy
    ) {
      return;
    }
    const inspectedKey = pending.key;
    const gen = inspectionGen.current;
    // Optimistic concurrency (#9905): the inspected entry's token guards the rollback; a stale
    // token is 409 with nothing restored/audited.
    const expectedCurrentValue = selected.concurrencyToken;
    setPendingRollback(null);
    if (pending.targeted) {
      setRollingBackId(pending.backupId ?? null);
    } else {
      setRollingBack(true);
    }
    setEditError(null);
    setEditSuccess(null);
    setActionConflict(null);
    try {
      const updated = await rollbackConfigurationCatalogEntry(
        inspectedKey,
        pending.backupId,
        expectedCurrentValue,
      );
      // File-wide restore (#9702): the server reverts every key in the source
      // file, not just the requested one, so the single returned entry cannot
      // reconcile the catalog. Reload the rows with the latest applied filters
      // (peer pattern: bulk-reset apply / import apply) so sibling rows show
      // the restored values and modified/pending state, then reconcile the
      // detail that is open now.
      const affectedKeys = new Set<string>();
      for (const row of pending.diff.rows) {
        if (row.key) {
          affectedKeys.add(row.key);
        }
      }
      affectedKeys.add(inspectedKey);
      if (updated.key) {
        affectedKeys.add(updated.key);
      }
      // Reconcile banner keys for every restored file-mate (#9733), not only the rows
      // this filtered reload happened to return.
      await load({ ...appliedCatalogFilters.current }, affectedKeys);
      void loadFacets();
      // #9172: same stale-completion guard as save — catalog row always
      // updates; detail/editor/history only for the still-current inspection.
      if (inspectionGen.current === gen) {
        applyUpdatedEntry(updated);
        setEditSuccess(
          message(
            pending.targeted
              ? ADMIN_MSG.CONFIG_HISTORY_ROLLBACK_OK
              : ADMIN_MSG.CONFIG_ROLLBACK_OK,
          ),
        );
        if (pending.targeted) {
          await loadHistoryFor(updated.key ?? inspectedKey);
        } else if (historyOpen) {
          void loadHistoryFor(updated.key ?? inspectedKey);
        }
      } else {
        applyUpdatedEntryToCatalog(updated);
        // A sibling detail opened while the rollback was in flight holds a
        // pre-rollback snapshot: when its key was restored, refetch it and
        // reset its editor so Save cannot resurrect the pre-rollback value
        // (peer pattern: bulk-reset open-detail refresh, #9655). A sibling
        // whose key was not restored keeps its editor state exactly (#9172).
        const refreshKey = selectedKeyRef.current;
        if (refreshKey && refreshKey !== inspectedKey && affectedKeys.has(refreshKey)) {
          const refreshGen = inspectionGen.current;
          try {
            const refreshed = await getConfigurationCatalogEntry(refreshKey);
            if (inspectionGen.current === refreshGen) {
              applyUpdatedEntry(refreshed);
              if (historyOpen) {
                void loadHistoryFor(refreshed.key ?? refreshKey);
              }
            }
          } catch (err) {
            if (!isSessionRedirectError(err) && inspectionGen.current === refreshGen) {
              handleEditFailure(err);
            }
          }
        }
      }
    } catch (err) {
      if (inspectionGen.current === gen) {
        if (err instanceof ConfigurationCatalogConflictError) {
          setActionConflict(err.message);
        } else {
          handleEditFailure(err);
        }
      }
    } finally {
      setRollingBack(false);
      setRollingBackId(null);
    }
  }, [
    pendingRollback,
    selected,
    canEdit,
    writeBusy,
    applyUpdatedEntry,
    applyUpdatedEntryToCatalog,
    handleEditFailure,
    historyOpen,
    loadHistoryFor,
    load,
    loadFacets,
  ]);

  // Cancel/Escape (#9702): zero API writes — the preview fetch was read-only.
  const cancelPendingRollback = useCallback(() => {
    setPendingRollback(null);
  }, []);

  // One-click reset to the shipped catalog default (#9481): the server backs up the prior
  // file first (so the reset can be undone by rolling back) and audits it as RESET. A
  // in-app confirmation dialog is shown before resetting a modified value; the button is disabled
  // for read-only or unmodified entries, so the prompt guards every reachable invocation.
  const resetEdit = useCallback(async () => {
    if (
      !selected?.key ||
      !canEdit ||
      selected.readOnly ||
      selected.modifiedFromDefault !== true ||
      writeBusy ||
      // #9656: never stack the reset confirm behind an open unsaved-changes
      // confirm; the modal owns the next answer.
      unsavedConfirmPendingRef.current
    ) {
      return;
    }
    const inspectedKey = selected.key;
    // Capture gen BEFORE awaiting the confirm (#9560 round 3): an inspection
    // that completes while the dialog is open increments inspectionGen, and
    // this reset must not then overwrite that detail (stale guard below).
    const gen = inspectionGen.current;
    // #9560 round 2/3: panel Escape handlers no-op while the confirm is open
    // (see resetConfirmOpen) so Escape only cancels the reset dialog;
    // registrations stay in place to preserve open-order stack semantics.
    setResetConfirmOpen(true);
    let confirmed: boolean;
    try {
      confirmed = await dialogs.confirm(
        message(ADMIN_MSG.CONFIG_RESET_CONFIRM, [inspectedKey]),
      );
    } finally {
      setResetConfirmOpen(false);
    }
    if (!confirmed) {
      return;
    }
    setResetting(true);
    setEditError(null);
    setEditSuccess(null);
    setActionConflict(null);
    try {
      // Optimistic concurrency (#9905): stale expectation is 409 with nothing written/audited.
      const updated = await resetConfigurationCatalogEntry(
        inspectedKey,
        selected.concurrencyToken,
      );
      // #9172: same stale-completion guard as save/rollback — catalog row always updates;
      // detail/editor/history only for the still-current inspection.
      if (inspectionGen.current === gen) {
        applyUpdatedEntry(updated);
        setEditSuccess(message(ADMIN_MSG.CONFIG_RESET_OK));
        if (historyOpen) {
          void loadHistoryFor(updated.key ?? inspectedKey);
        }
      } else {
        applyUpdatedEntryToCatalog(updated);
      }
    } catch (err) {
      if (inspectionGen.current === gen) {
        if (err instanceof ConfigurationCatalogConflictError) {
          setActionConflict(err.message);
        } else {
          handleEditFailure(err);
        }
      }
    } finally {
      setResetting(false);
    }
  }, [
    selected,
    applyUpdatedEntry,
    applyUpdatedEntryToCatalog,
    handleEditFailure,
    historyOpen,
    loadHistoryFor,
    writeBusy,
    dialogs.confirm,
    canEdit,
  ]);

  // Explicit secret clear (#9797): the only path that removes a stored secret — blank saves
  // keep it. Guarded to a configured, nullable (allowEmpty) secret on a writable entry (the
  // server re-enforces every rule); an in-app confirmation precedes the write, and the server
  // backs up the prior file first so the clear can be rolled back. Same stale-completion and
  // Escape-suspension discipline as the reset confirm above.
  const clearSecretEdit = useCallback(async () => {
    if (
      !selected?.key ||
      !canEdit ||
      selected.readOnly ||
      selected.secret !== true ||
      selected.secretConfigured !== true ||
      selected.allowEmpty !== true ||
      writeBusy ||
      unsavedConfirmPendingRef.current
    ) {
      return;
    }
    const inspectedKey = selected.key;
    const gen = inspectionGen.current;
    setClearSecretConfirmOpen(true);
    let confirmed: boolean;
    try {
      confirmed = await clearSecretDialogs.confirm(
        message(ADMIN_MSG.CONFIG_CLEAR_SECRET_CONFIRM, [inspectedKey]),
      );
    } finally {
      setClearSecretConfirmOpen(false);
    }
    if (!confirmed) {
      return;
    }
    setClearingSecret(true);
    setEditError(null);
    setEditSuccess(null);
    setActionConflict(null);
    try {
      // Optimistic concurrency (#9905): stale expectation is 409 with nothing cleared/audited.
      const updated = await clearConfigurationCatalogSecret(
        inspectedKey,
        selected.concurrencyToken,
      );
      if (inspectionGen.current === gen) {
        applyUpdatedEntry(updated);
        setEditSuccess(message(ADMIN_MSG.CONFIG_CLEAR_SECRET_OK));
        if (historyOpen) {
          void loadHistoryFor(updated.key ?? inspectedKey);
        }
      } else {
        applyUpdatedEntryToCatalog(updated);
      }
    } catch (err) {
      if (inspectionGen.current === gen) {
        if (err instanceof ConfigurationCatalogConflictError) {
          setActionConflict(err.message);
        } else {
          handleEditFailure(err);
        }
      }
    } finally {
      setClearingSecret(false);
    }
  }, [
    selected,
    applyUpdatedEntry,
    applyUpdatedEntryToCatalog,
    handleEditFailure,
    historyOpen,
    loadHistoryFor,
    writeBusy,
    clearSecretDialogs.confirm,
    canEdit,
  ]);

  // Shared dry-run preview loader for bulk reset (#9655, #9905): rows carry per-key
  // concurrencyToken values echoed on apply so a concurrent change is 409 instead of silently
  // overwritten. Never writes; a fresh preview supersedes any conflict banner.
  const loadBulkResetPreview = useCallback(async (keys: string[]) => {
    setBulkResetConflict(null);
    setBulkResetError(null);
    setBulkResetSuccess(null);
    setBulkResetLoading(true);
    try {
      const result = await bulkResetConfigurationCatalog(keys, true);
      setBulkResetPreview(result);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (err instanceof ConfigurationCatalogForbiddenError) {
        setBulkResetError(message(ADMIN_MSG.CONFIG_EDIT_FORBIDDEN));
      } else if (err instanceof ConfigurationCatalogValidationError) {
        setBulkResetError(err.message);
      } else {
        setBulkResetError(formatApiError(err, message(ADMIN_MSG.CONFIG_BULK_RESET_ERROR)));
      }
    } finally {
      setBulkResetLoading(false);
    }
  }, []);

  // Bulk reset-to-default (#9655): open the in-app preview panel for the selected modified
  // writable keys and fetch the server-side dry-run diff (nothing is written).
  const openBulkReset = useCallback(async () => {
    if (!canEdit || activeSelectedKeys.length === 0 || writeBusy) {
      return;
    }
    const keys = [...activeSelectedKeys];
    setBulkResetKeys(keys);
    setBulkResetOpen(true);
    setBulkResetPreview(null);
    await loadBulkResetPreview(keys);
  }, [activeSelectedKeys, writeBusy, canEdit, loadBulkResetPreview]);

  // Conflict Re-preview (#9905): discard the stale preview and fetch fresh values/tokens for the
  // same key set; nothing is written (dryRun=true).
  const repreviewBulkReset = useCallback(() => {
    if (bulkResetKeys.length === 0 || writeBusy || bulkResetLoading || bulkResetApplying) {
      return;
    }
    void loadBulkResetPreview(bulkResetKeys);
  }, [bulkResetKeys, writeBusy, bulkResetLoading, bulkResetApplying, loadBulkResetPreview]);

  const closeBulkReset = useCallback(() => {
    if (bulkResetLoading || bulkResetApplying) {
      return;
    }
    setBulkResetOpen(false);
    setBulkResetKeys([]);
    setBulkResetPreview(null);
    setBulkResetError(null);
    setBulkResetSuccess(null);
    setBulkResetConflict(null);
    restoreFocusTo(bulkResetButtonRef.current);
  }, [bulkResetLoading, bulkResetApplying]);

  // Apply (#9655): explicit in-app confirmation, then dryRun=false. The server rejects any
  // blocked batch atomically; on success the catalog, facets, and pending-restart banner refresh.
  const applyBulkReset = useCallback(async () => {
    if (!canEdit || !bulkResetPreview || bulkResetKeys.length === 0 || writeBusy || detailLoading) {
      return;
    }
    setBulkResetConfirmOpen(true);
    let confirmed: boolean;
    try {
      confirmed = await bulkResetDialogs.confirm(
        message(ADMIN_MSG.CONFIG_BULK_RESET_CONFIRM, [String(bulkResetKeys.length)]),
      );
    } finally {
      setBulkResetConfirmOpen(false);
    }
    if (!confirmed) {
      return;
    }
    setBulkResetApplying(true);
    setBulkResetError(null);
    setBulkResetSuccess(null);
    setBulkResetConflict(null);
    try {
      // Optimistic concurrency (#9905): echo the preview tokens so a concurrent change since
      // the preview is 409 with nothing written/audited.
      const expectedTokens = concurrencyTokensByKey(bulkResetPreview?.rows);
      const result = await bulkResetConfigurationCatalog(
        bulkResetKeys,
        false,
        expectedTokens,
      );
      setBulkResetPreview(result);
      setBulkResetSuccess(
        message(ADMIN_MSG.CONFIG_BULK_RESET_APPLIED, [
          String(result.appliedCount ?? result.changedCount),
        ]),
      );
      setSelectedKeys([]);
      // Reconcile banner keys for every reset key (#9733), including filtered-out ones.
      await load({ ...appliedCatalogFilters.current }, [
        ...bulkResetKeys,
        ...result.rows.map((row) => row.key ?? ""),
        ...result.restartRequiredKeys,
      ]);
      void loadFacets();
      if (result.restartRequiredKeys.length > 0) {
        setPendingRestartKeys((prev) => {
          const next = [...prev];
          for (const key of result.restartRequiredKeys) {
            if (!next.includes(key)) {
              next.push(key);
            }
          }
          return next;
        });
      }
      // Refresh the currently inspected detail/editor/history when its key was reset (#9655
      // Codex P2): a stale editor would otherwise let Save silently undo the reset. The
      // inspection-generation guard skips the refresh if the operator closed the detail
      // while the refresh was in flight.
      const refreshKey = selectedKeyRef.current;
      if (refreshKey && bulkResetKeys.includes(refreshKey)) {
        const refreshGen = inspectionGen.current;
        try {
          const refreshed = await getConfigurationCatalogEntry(refreshKey);
          if (inspectionGen.current === refreshGen) {
            applyUpdatedEntry(refreshed);
            if (historyOpen) {
              void loadHistoryFor(refreshed.key ?? refreshKey);
            }
          }
        } catch (err) {
          if (!isSessionRedirectError(err) && inspectionGen.current === refreshGen) {
            handleEditFailure(err);
          }
        }
      }
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (err instanceof ConfigurationCatalogConflictError) {
        // #9905: stale preview token — show the conflict banner and keep the preview visible so
        // the operator can Re-preview fresh values/tokens; nothing was written.
        setBulkResetConflict(err.message);
      } else if (err instanceof ConfigurationCatalogValidationError) {
        setBulkResetError(err.message);
      } else if (err instanceof ConfigurationCatalogForbiddenError) {
        setBulkResetError(message(ADMIN_MSG.CONFIG_EDIT_FORBIDDEN));
      } else {
        setBulkResetError(formatApiError(err, message(ADMIN_MSG.CONFIG_BULK_RESET_ERROR)));
      }
    } finally {
      setBulkResetApplying(false);
    }
  }, [
    bulkResetPreview,
    bulkResetKeys,
    writeBusy,
    detailLoading,
    bulkResetDialogs.confirm,
    applyUpdatedEntry,
    historyOpen,
    loadHistoryFor,
    handleEditFailure,
    load,
    loadFacets,
    canEdit,
  ]);

  // Targeted rollback to one history snapshot (#9121): preview first (#9702) — the server
  // takes a safety backup of the pre-rollback file first on the confirmed rollback, so this
  // action can itself be undone by rolling back again.
  const rollbackToBackup = useCallback(
    async (entry: ConfigurationCatalogHistoryEntry) => {
      if (!entry.backupId) {
        return;
      }
      await requestRollbackPreview(entry.backupId, true);
    },
    [requestRollbackPreview],
  );

  const closeDetail = useCallback(() => {
    setSelected(null);
    setEditConflict(null);
    setActionConflict(null);
    resetHistory();
    restoreFocusTo(detailTriggerRef.current);
  }, [resetHistory]);

  // Escape-to-dismiss dirty-state guard (#9562): unsaved detail edits and unapplied import
  // content confirm before being discarded; in-flight writes/loads ignore Escape (mirroring
  // the disabled close buttons).
  const detailDirty =
    selected != null &&
    (editValue !== initialEditValue(selected) || listDraft.trim() !== "");

  // Returns false only while suspended (a modal confirm owns Escape, so the
  // event must keep bubbling to that dialog's window handler); every acted-on
  // Escape returns true so useEscapeDismiss stops propagation before the
  // just-opened unsaved confirm can cancel itself (#9656).
  const handleDetailEscape = useCallback((): boolean => {
    // #9560 round 2 / #9656: a modal confirm (reset, bulk-reset, or
    // unsaved-changes) owns Escape while open, so the panel handler must stay
    // suspended.
    if (
      !selected ||
      writeBusy ||
      resetConfirmOpen ||
      clearSecretConfirmOpen ||
      bulkResetConfirmOpen ||
      rollbackConfirmOpen ||
      saveConfirmOpen ||
      unsavedConfirmOpen ||
      pendingClearConfirmOpen ||
      unsavedConfirmPendingRef.current
    ) {
      return false;
    }
    if (detailDirty) {
      // Capture before awaiting (#9656, mirroring #9560 round 3): if the
      // inspection is replaced or closed while the confirm is open, a late
      // "discard" answer must not close the now-current detail panel.
      const gen = inspectionGen.current;
      unsavedConfirmPendingRef.current = true;
      setUnsavedConfirmOpen(true);
      void (async () => {
        let confirmed: boolean;
        try {
          confirmed = await unsavedDialogs.confirm(
            message(ADMIN_MSG.CONFIG_UNSAVED_CHANGES_CONFIRM),
          );
        } finally {
          unsavedConfirmPendingRef.current = false;
          setUnsavedConfirmOpen(false);
        }
        if (!confirmed) {
          return;
        }
        // inspectionGen bumps on every close/replace (resetHistory), so a
        // mismatch means this answer no longer belongs to the current detail.
        if (inspectionGen.current !== gen) {
          return;
        }
        closeDetail();
      })();
      return true;
    }
    closeDetail();
    return true;
  }, [
    selected,
    writeBusy,
    resetConfirmOpen,
    clearSecretConfirmOpen,
    bulkResetConfirmOpen,
    rollbackConfirmOpen,
    saveConfirmOpen,
    unsavedConfirmOpen,
    pendingClearConfirmOpen,
    detailDirty,
    closeDetail,
    unsavedDialogs.confirm,
  ]);

  useEscapeDismiss(selected != null, handleDetailEscape);

  const importDirty = importText.trim() !== "" && !importSuccess;

  // Latest import text for the async unsaved-confirm continuation (#9656):
  // the handler closure captures the text at Escape time, so the discard
  // answer is only honoured when the panel still holds that exact text.
  const importTextRef = useRef(importText);
  importTextRef.current = importText;

  const handleImportEscape = useCallback((): boolean => {
    // #9560 round 2 / #9656: a modal confirm (reset, bulk-reset, or
    // unsaved-changes) owns Escape while open, so the panel handler must stay
    // suspended.
    if (
      !importOpen ||
      importPreviewing ||
      importApplying ||
      resetConfirmOpen ||
      clearSecretConfirmOpen ||
      bulkResetConfirmOpen ||
      rollbackConfirmOpen ||
      saveConfirmOpen ||
      unsavedConfirmOpen ||
      pendingClearConfirmOpen ||
      unsavedConfirmPendingRef.current
    ) {
      return false;
    }
    if (importDirty) {
      const capturedText = importText;
      unsavedConfirmPendingRef.current = true;
      setUnsavedConfirmOpen(true);
      void (async () => {
        let confirmed: boolean;
        try {
          confirmed = await unsavedDialogs.confirm(
            message(ADMIN_MSG.CONFIG_UNSAVED_CHANGES_CONFIRM),
          );
        } finally {
          unsavedConfirmPendingRef.current = false;
          setUnsavedConfirmOpen(false);
        }
        if (!confirmed) {
          return;
        }
        // Stale answer: the panel was closed/replaced or the text changed
        // while the confirm was open — never discard edits the user did not
        // confirm discarding.
        if (importTextRef.current !== capturedText) {
          return;
        }
        closeImport();
      })();
      return true;
    }
    closeImport();
    return true;
  }, [
    importOpen,
    importPreviewing,
    importApplying,
    resetConfirmOpen,
    clearSecretConfirmOpen,
    bulkResetConfirmOpen,
    rollbackConfirmOpen,
    saveConfirmOpen,
    unsavedConfirmOpen,
    pendingClearConfirmOpen,
    importDirty,
    importText,
    closeImport,
    unsavedDialogs.confirm,
  ]);

  useEscapeDismiss(importOpen, handleImportEscape);

  const handleAuditEscape = useCallback((): boolean => {
    // #9560 round 2 / #9656: a modal confirm owns Escape while open.
    if (
      !auditOpen ||
      auditLoading ||
      resetConfirmOpen ||
      clearSecretConfirmOpen ||
      bulkResetConfirmOpen ||
      rollbackConfirmOpen ||
      saveConfirmOpen ||
      unsavedConfirmOpen ||
      pendingClearConfirmOpen
    ) {
      return false;
    }
    closeAudit();
    return true;
  }, [auditOpen, auditLoading, resetConfirmOpen, clearSecretConfirmOpen, bulkResetConfirmOpen, rollbackConfirmOpen, saveConfirmOpen, unsavedConfirmOpen, pendingClearConfirmOpen, closeAudit]);

  useEscapeDismiss(auditOpen, handleAuditEscape);

  // #9656 rebase union: main (#9655) added this handler after the branch
  // base; adapt it to the boolean-consumed Escape protocol (false while a
  // modal confirm owns Escape, true when acted on).
  const handleBulkResetEscape = useCallback((): boolean => {
    if (
      !bulkResetOpen ||
      bulkResetLoading ||
      bulkResetApplying ||
      resetConfirmOpen ||
      clearSecretConfirmOpen ||
      bulkResetConfirmOpen ||
      rollbackConfirmOpen ||
      saveConfirmOpen ||
      pendingClearConfirmOpen
    ) {
      return false;
    }
    closeBulkReset();
    return true;
  }, [
    bulkResetOpen,
    bulkResetLoading,
    bulkResetApplying,
    resetConfirmOpen,
    clearSecretConfirmOpen,
    bulkResetConfirmOpen,
    rollbackConfirmOpen,
    saveConfirmOpen,
    pendingClearConfirmOpen,
    closeBulkReset,
  ]);

  useEscapeDismiss(bulkResetOpen, handleBulkResetEscape);

  // Audit filter apply (#9215): promote the draft inputs to the applied snapshot and restart
  // pagination at offset 0 for the new filter set.
  const applyAuditFilters = useCallback(() => {
    const filters: AuditFilterSnapshot = {
      key: auditKeyFilter,
      actor: auditActorFilter,
      sourceFile: auditSourceFilter,
      action: auditActionFilter,
      since: auditSinceFilter,
      until: auditUntilFilter,
    };
    setAppliedAuditFilters(filters);
    void loadAuditPage(0, filters);
  }, [
    auditKeyFilter,
    auditActorFilter,
    auditSourceFilter,
    auditActionFilter,
    auditSinceFilter,
    auditUntilFilter,
    loadAuditPage,
  ]);

  // Clear filters (#9839): reset every draft input AND the applied snapshot, then reload the
  // unfiltered first page — mirrors the per-key shortcut reset in openAuditForKey.
  const clearAuditFilters = useCallback(() => {
    setAuditKeyFilter("");
    setAuditActorFilter("");
    setAuditSourceFilter("");
    setAuditActionFilter("");
    setAuditSinceFilter("");
    setAuditUntilFilter("");
    setAppliedAuditFilters(EMPTY_AUDIT_FILTERS);
    void loadAuditPage(0, EMPTY_AUDIT_FILTERS);
  }, [loadAuditPage]);

  const handleAuditPrev = useCallback(() => {
    void loadAuditPage(Math.max(0, auditOffset - AUDIT_PAGE_SIZE), appliedAuditFilters);
  }, [auditOffset, appliedAuditFilters, loadAuditPage]);

  const handleAuditNext = useCallback(() => {
    void loadAuditPage(auditOffset + AUDIT_PAGE_SIZE, appliedAuditFilters);
  }, [auditOffset, appliedAuditFilters, loadAuditPage]);

  if (forbidden) {
    return (
      <div
        className="perc-configuration-catalog"
        data-testid="perc-configuration-section"
        style={{ padding: "4px 0" }}
      >
        <h2 data-testid="config-catalog-title">{message(ADMIN_MSG.CONFIG_TITLE)}</h2>
        <p role="alert" data-testid="config-catalog-forbidden" style={{ color: "#b91c1c" }}>
          {message(ADMIN_MSG.CONFIG_FORBIDDEN)}
        </p>
        {dialogs.element}
        {clearSecretDialogs.element}
        {bulkResetDialogs.element}
        {unsavedDialogs.element}
        {pendingClearDialogs.element}
      </div>
    );
  }

  // Chips shown by the list editor (#9483): derived from the pending comma-separated value so
  // adds/removes (state updates through setEditValue) re-render the chip row immediately.
  const listTokens =
    selected != null && isListEntry(selected) ? parseListValue(editValue) : [];

  return (
    <div
      className="perc-configuration-catalog"
      data-testid="perc-configuration-section"
      style={{ padding: "4px 0" }}
    >
      <h2 data-testid="config-catalog-title">{message(ADMIN_MSG.CONFIG_TITLE)}</h2>
      <p style={{ color: "#475569", margin: "0 0 12px" }}>
        {message(ADMIN_MSG.CONFIG_DESCRIPTION)}
      </p>
      {!canEdit && (
        <p
          role="status"
          data-testid="config-readonly-banner"
          style={{
            background: "#f1f5f9",
            border: "1px solid #cbd5e1",
            borderRadius: 6,
            color: "#334155",
            padding: "8px 12px",
            margin: "0 0 12px",
          }}
        >
          {message(ADMIN_MSG.CONFIG_READ_ONLY_CALLER)}
        </p>
      )}
      {dialogs.element}
      {clearSecretDialogs.element}
      {bulkResetDialogs.element}
      {unsavedDialogs.element}
      {pendingClearDialogs.element}

      {pendingRestartKeys.length > 0 && (
        <div
          role="status"
          data-testid="config-pending-restart-banner"
          style={{
            background: "#fffbeb",
            border: "1px solid #f59e0b",
            borderRadius: 6,
            color: "#92400e",
            padding: "8px 12px",
            margin: "0 0 12px",
          }}
        >
          {message(ADMIN_MSG.CONFIG_RESTART_PENDING_BANNER, [pendingRestartKeys.join(", ")])}
          {pendingRestartKeys.map((pendingKey) => {
            const pendingEntry = entries.find((e) => e.key === pendingKey);
            const detail = pendingEntry ? pendingRestartDetail(pendingEntry) : null;
            return detail ? (
              <span
                key={pendingKey}
                data-testid={`config-pending-restart-detail-${pendingKey}`}
                style={{ display: "block", marginTop: 4 }}
              >
                {pendingKey}: {detail}
              </span>
            ) : null;
          })}
          <div style={{ marginTop: 6 }}>
            <button
              type="button"
              data-testid="config-pending-restart-cluster-toggle"
              aria-expanded={pendingClusterOpen}
              aria-controls="config-pending-restart-cluster"
              style={buttonStyle}
              onClick={togglePendingCluster}
            >
              {message(
                pendingClusterOpen
                  ? ADMIN_MSG.CONFIG_PENDING_RESTART_CLUSTER_TOGGLE_HIDE
                  : ADMIN_MSG.CONFIG_PENDING_RESTART_CLUSTER_TOGGLE_SHOW,
              )}
            </button>
          </div>
          {pendingClusterOpen && (
            <div
              id="config-pending-restart-cluster"
              data-testid="config-pending-restart-cluster"
              style={{ marginTop: 6 }}
            >
              {pendingClusterLoading && (
                <p
                  data-testid="config-pending-restart-cluster-loading"
                  style={{ margin: "4px 0" }}
                >
                  {message(ADMIN_MSG.CONFIG_PENDING_RESTART_CLUSTER_LOADING)}
                </p>
              )}
              {pendingClusterError && (
                <p
                  role="alert"
                  data-testid="config-pending-restart-cluster-error"
                  style={{ margin: "4px 0", color: "#b91c1c" }}
                >
                  {pendingClusterError}
                </p>
              )}
              {pendingClearSuccess && (
                <p
                  role="status"
                  data-testid="config-pending-restart-clear-success"
                  style={{ margin: "4px 0" }}
                >
                  {pendingClearSuccess}
                </p>
              )}
              {!pendingClusterLoading &&
                !pendingClusterError &&
                pendingClusterEntries.length === 0 && (
                  <p
                    data-testid="config-pending-restart-cluster-empty"
                    style={{ margin: "4px 0" }}
                  >
                    {message(ADMIN_MSG.CONFIG_PENDING_RESTART_CLUSTER_EMPTY)}
                  </p>
                )}
              {pendingClusterEntries.length > 0 && (
                <table
                  data-testid="config-pending-restart-cluster-table"
                  aria-label={message(ADMIN_MSG.CONFIG_PENDING_RESTART_CLUSTER_TABLE_LABEL)}
                  style={{ borderCollapse: "collapse", fontSize: 13, marginTop: 4 }}
                >
                  <thead>
                    <tr>
                      <th scope="col" style={thStyle}>
                        {message(ADMIN_MSG.CONFIG_IMPORT_COL_KEY)}
                      </th>
                      <th scope="col" style={thStyle}>
                        {message(ADMIN_MSG.CONFIG_PENDING_RESTART_CLUSTER_NODE)}
                      </th>
                      <th scope="col" style={thStyle}>
                        {message(ADMIN_MSG.CONFIG_PENDING_RESTART_CLUSTER_CHANGED_BY)}
                      </th>
                      <th scope="col" style={thStyle}>
                        {message(ADMIN_MSG.CONFIG_PENDING_RESTART_CLUSTER_CHANGED_AT)}
                      </th>
                      {canEdit && (
                        <th scope="col" style={thStyle}>
                          {message(ADMIN_MSG.CONFIG_AUDIT_COL_ACTION)}
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {pendingClusterEntries.map((entry) => (
                      <tr
                        key={entry.key}
                        data-testid={`config-pending-restart-cluster-row-${entry.key}`}
                      >
                        <td style={tdStyle}>{entry.key}</td>
                        <td style={tdStyle}>
                          {entry.nodeId ||
                            message(ADMIN_MSG.CONFIG_PENDING_RESTART_CLUSTER_UNKNOWN_NODE)}
                        </td>
                        <td style={tdStyle}>
                          {entry.changedBy || message(ADMIN_MSG.CONFIG_NOT_SET)}
                        </td>
                        <td style={tdStyle}>
                          {entry.changedAt || message(ADMIN_MSG.CONFIG_NOT_SET)}
                        </td>
                        {canEdit && (
                          <td style={tdStyle}>
                            <button
                              type="button"
                              data-testid={`config-pending-restart-clear-${entry.key}`}
                              style={buttonStyle}
                              disabled={pendingClearingKey != null || writeBusy}
                              onClick={() => void requestClearPendingRestart(entry)}
                            >
                              {pendingClearingKey === entry.key
                                ? message(ADMIN_MSG.CONFIG_PENDING_RESTART_CLEARING)
                                : message(ADMIN_MSG.CONFIG_PENDING_RESTART_CLEAR)}
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}

      <CatalogFilterBar
        query={query}
        category={category}
        sourceFile={sourceFile}
        visibility={visibility}
        modifiedOnly={modifiedOnly}
        accessFilter={accessFilter}
        pendingRestartOnly={pendingRestartOnly}
        driftedOnly={driftedOnly}
        secretOnly={secretOnly}
        restartRequiredOnly={restartRequiredOnly}
        dataType={dataType}
        facets={facets}
        categoryOptions={categoryOptions}
        sourceFileOptions={sourceFileOptions}
        dataTypeOptions={dataTypeOptions}
        loading={loading}
        exporting={exporting}
        exportFormat={exportFormat}
        readOnly={!canEdit}
        selectedCount={activeSelectedKeys.length}
        bulkResetOpen={bulkResetOpen}
        bulkResetBusy={bulkResetLoading || bulkResetApplying || writeBusy}
        importOpen={importOpen}
        auditOpen={auditOpen}
        importButtonRef={importButtonRef}
        auditButtonRef={auditButtonRef}
        bulkResetButtonRef={bulkResetButtonRef}
        onQueryChange={setQuery}
        onCategoryChange={setCategory}
        onSourceFileChange={setSourceFile}
        onVisibilityChange={(nextVisibility) => {
          setVisibility(nextVisibility);
          void load({ visibility: nextVisibility });
        }}
        onModifiedOnlyChange={(nextModifiedOnly) => {
          setModifiedOnly(nextModifiedOnly);
          void load({ modifiedOnly: nextModifiedOnly });
        }}
        onAccessFilterChange={(nextAccessFilter) => {
          setAccessFilter(nextAccessFilter);
          void load({ accessFilter: nextAccessFilter });
        }}
        onPendingRestartOnlyChange={(nextPendingRestartOnly) => {
          setPendingRestartOnly(nextPendingRestartOnly);
          void load({ pendingRestartOnly: nextPendingRestartOnly });
        }}
        onDriftedOnlyChange={(nextDriftedOnly) => {
          setDriftedOnly(nextDriftedOnly);
          void load({ driftedOnly: nextDriftedOnly });
        }}
        onSecretOnlyChange={(nextSecretOnly) => {
          setSecretOnly(nextSecretOnly);
          void load({ secretOnly: nextSecretOnly });
        }}
        onRestartRequiredOnlyChange={(nextRestartRequiredOnly) => {
          setRestartRequiredOnly(nextRestartRequiredOnly);
          void load({ restartRequiredOnly: nextRestartRequiredOnly });
        }}
        onDataTypeChange={(nextDataType) => {
          setDataType(nextDataType);
          void load({ dataType: nextDataType });
        }}
        onClearFilters={clearFilters}
        onSearchSubmit={() => {
          void load();
          void loadFacets();
        }}
        onExportFormatChange={setExportFormat}
        onExport={() => void handleExport()}
        onOpenBulkReset={() => void openBulkReset()}
        onToggleImport={toggleImport}
        onToggleAudit={toggleAudit}
      />

      {importOpen && canEdit && (
        <CatalogImportPanel
          importText={importText}
          importError={importError}
          importResult={importResult}
          importPreviewing={importPreviewing}
          importApplying={importApplying}
          writeBlocked={
            saving ||
            rollingBack ||
            resetting ||
            rollingBackId != null ||
            bulkResetApplying ||
            bulkResetLoading
          }
          importConfirming={importConfirming}
          importSuccess={importSuccess}
          importConflict={importConflict}
          onClose={closeImport}
          onTextChange={handleImportTextChange}
          onFileChange={(e) => void handleImportFile(e)}
          onPreview={() => void previewImport()}
          onRepreview={() => void previewImport()}
          onApply={(selectedKeys) => void applyImport(selectedKeys)}
          onConfirmingChange={setImportConfirming}
        />
      )}

      {auditOpen && canEdit && (
        <CatalogAuditPanel
          auditKeyFilter={auditKeyFilter}
          auditActorFilter={auditActorFilter}
          auditActionFilter={auditActionFilter}
          auditSourceFilter={auditSourceFilter}
          auditSinceFilter={auditSinceFilter}
          auditUntilFilter={auditUntilFilter}
          sourceFileOptions={sourceFileOptions}
          auditEntries={auditEntries}
          auditPage={auditPage}
          auditStats={auditStats}
          auditOffset={auditOffset}
          auditLoading={auditLoading}
          auditError={auditError}
          auditExportingFormat={auditExportingFormat}
          auditExportError={auditExportError}
          auditExportSuccess={auditExportSuccess}
          onClose={closeAudit}
          onKeyFilterChange={setAuditKeyFilter}
          onActorFilterChange={setAuditActorFilter}
          onActionFilterChange={setAuditActionFilter}
          onSourceFilterChange={setAuditSourceFilter}
          onSinceFilterChange={setAuditSinceFilter}
          onUntilFilterChange={setAuditUntilFilter}
          onApplyFilters={applyAuditFilters}
          onClearFilters={clearAuditFilters}
          onExport={(format) => void handleAuditExport(format)}
          onPrevPage={handleAuditPrev}
          onNextPage={handleAuditNext}
        />
      )}

      {bulkResetOpen && canEdit && (
        <CatalogBulkResetPanel
          bulkResetKeys={bulkResetKeys}
          result={bulkResetPreview}
          loading={bulkResetLoading}
          applying={bulkResetApplying}
          writeBlocked={writeBusy || detailLoading || bulkResetLoading}
          error={bulkResetError}
          success={bulkResetSuccess}
          conflict={bulkResetConflict}
          onClose={closeBulkReset}
          onApply={() => void applyBulkReset()}
          onRepreview={repreviewBulkReset}
        />
      )}

      {exportError && (
        <p role="alert" data-testid="config-export-error" style={{ color: "#b91c1c" }}>
          {exportError}
        </p>
      )}
      {exportSuccess && (
        <p role="status" data-testid="config-export-success" style={{ color: "#15803d" }}>
          {exportSuccess}
        </p>
      )}

      {error && (
        <p role="alert" data-testid="config-catalog-error" style={{ color: "#b91c1c" }}>
          {error}
        </p>
      )}
      {detailError && (
        <p role="alert" data-testid="config-detail-error" style={{ color: "#b91c1c" }}>
          {detailError}
        </p>
      )}

      {loading && entries.length === 0 ? (
        <p data-testid="config-catalog-loading">{message(ADMIN_MSG.CONFIG_LOADING)}</p>
      ) : visibleEntries.length === 0 ? (
        <>
          <p data-testid="config-catalog-empty" style={{ margin: "0 0 8px" }}>
            {message(ADMIN_MSG.CONFIG_EMPTY)}
          </p>
          <button
            type="button"
            data-testid="config-empty-clear-filters"
            style={buttonStyle}
            onClick={clearFilters}
          >
            {message(ADMIN_MSG.CONFIG_CLEAR_FILTERS)}
          </button>
        </>
      ) : (
        <CatalogEntriesTable
          entries={visibleEntries}
          detailLoading={detailLoading}
          inspectDisabled={bulkResetApplying}
          selectedKeys={selectedKeySet}
          onToggleSelect={toggleSelectKey}
          onToggleSelectAll={toggleSelectAll}
          readOnly={!canEdit}
          onInspect={(key, trigger) => void inspect(key, trigger)}
          // Any browse-filter/search change resets table pagination to page 1 (#9654).
          filterResetKey={[
            query,
            category,
            sourceFile,
            modifiedOnly ? "1" : "0",
            visibility,
            accessFilter,
            pendingRestartOnly ? "1" : "0",
            driftedOnly ? "1" : "0",
            secretOnly ? "1" : "0",
            restartRequiredOnly ? "1" : "0",
            dataType,
          ].join("|")}
        />
      )}

      {selected && (
        <CatalogDetailPanel
          selected={selected}
          editValue={editValue}
          listDraft={listDraft}
          listError={listError}
          saving={saving}
          rollingBack={rollingBack}
          resetting={resetting}
          clearingSecret={clearingSecret}
          historyOpen={historyOpen}
          historyEntries={historyEntries}
          historyLoading={historyLoading}
          historyError={historyError}
          rollingBackId={rollingBackId}
          writeBusy={writeBusy}
          readOnly={!canEdit}
          detailLoading={detailLoading}
          editError={editError}
          editSuccess={editSuccess}
          editConflict={editConflict}
          actionConflict={actionConflict}
          onReloadActionConflict={reloadActionConflict}
          onReloadConflict={reloadConflict}
          onOverwriteConflict={() => void overwriteConflict()}
          onClose={closeDetail}
          onEditValueChange={setEditValue}
          onListDraftChange={(value) => {
            setListDraft(value);
            setListError(null);
          }}
          onAddListTokens={addListTokens}
          onRemoveListToken={removeListToken}
          onSave={saveEdit}
          onRollbackEdit={() => void rollbackEdit()}
          onResetEdit={() => void resetEdit()}
          onRevertDraft={revertDraft}
          onClearSecret={() => void clearSecretEdit()}
          onToggleHistory={toggleHistory}
          onRollbackToBackup={(entry) => void rollbackToBackup(entry)}
          compareFromBackupId={compareFromBackupId}
          compareToBackupId={compareToBackupId}
          onCompareFromChange={(backupId) => {
            setCompareFromBackupId(backupId);
            setCompareResult(null);
            setCompareError(null);
          }}
          onCompareToChange={(backupId) => {
            setCompareToBackupId(backupId);
            setCompareResult(null);
            setCompareError(null);
          }}
          onCompareSnapshots={() => void compareSnapshots()}
          compareLoading={compareLoading}
          compareError={compareError}
          compareResult={compareResult}
          exportingBackupId={exportingBackupId}
          backupDownloadFormat={backupDownloadFormat}
          onBackupDownloadFormatChange={setBackupDownloadFormat}
          onDownloadBackup={(entry, format) => void downloadBackup(entry, format)}
          backupExportError={backupExportError}
          backupExportSuccess={backupExportSuccess}
          onViewAuditHistory={
            canEdit && selected.key ? () => openAuditForKey(selected.key as string) : undefined
          }
        />
      )}
      {pendingRollback && (
        <CatalogRollbackConfirmDialog
          diff={pendingRollback.diff}
          confirmLabel={message(
            pendingRollback.targeted
              ? ADMIN_MSG.CONFIG_HISTORY_ROLLBACK
              : ADMIN_MSG.CONFIG_ROLLBACK,
          )}
          onConfirm={() => void performPendingRollback()}
          onCancel={cancelPendingRollback}
        />
      )}
      {pendingSave && (
        <CatalogSaveConfirmDialog
          keyLabel={pendingSave.key}
          impact={pendingSave.impact}
          onConfirm={confirmPendingSave}
          onCancel={cancelPendingSave}
        />
      )}
    </div>
  );
};
