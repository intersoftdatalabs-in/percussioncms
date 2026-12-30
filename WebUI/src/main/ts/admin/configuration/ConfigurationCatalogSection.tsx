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
  CONFIG_CATALOG_AUDIT_ACTION_IMPORT,
  CONFIG_CATALOG_AUDIT_ACTION_RESET,
  CONFIG_CATALOG_AUDIT_ACTION_ROLLBACK,
  CONFIG_CATALOG_AUDIT_ACTION_UPDATE,
  CONFIG_CATALOG_MASKED_VALUE,
  ConfigurationCatalogForbiddenError,
  ConfigurationCatalogValidationError,
  exportConfigurationCatalogAudit,
  exportRedactedConfigurationCatalog,
  getConfigurationCatalogEntry,
  getConfigurationCatalogFacets,
  importConfigurationCatalog,
  listConfigurationCatalog,
  listConfigurationCatalogAudit,
  listConfigurationCatalogHistory,
  parseConfigurationCatalogImportJson,
  resetConfigurationCatalogEntry,
  rollbackConfigurationCatalogEntry,
  updateConfigurationCatalogEntry,
  type ConfigurationCatalogAuditEntry,
  type ConfigurationCatalogAuditExportFormat,
  type ConfigurationCatalogAuditPage,
  type ConfigurationCatalogEntry,
  type ConfigurationCatalogFacets,
  type ConfigurationCatalogFilters,
  type ConfigurationCatalogHistoryEntry,
  type ConfigurationCatalogImportResult,
} from "../../api/configcatalog";
import { formatApiError, isSessionRedirectError } from "../../api/client";
import { message } from "../../i18n/message";
import {
  SimpleCatalogTable,
  type SimpleCatalogRow,
} from "../../components/CatalogTable";
import { ADMIN_MSG } from "../messages";

/**
 * Category and source-file filter options are server-driven (#9482): fetched from
 * {@code GET /services/configcatalog/facets} so adding a catalog category or discovered
 * source file on the backend automatically appears here with no TypeScript list edit.
 * When the facets request is unavailable, the options fall back to the distinct values
 * present in the rows the server returned.
 */

const VISIBILITY_OPTIONS = ["", "ADMIN", "DEVELOPER"] as const;

/** Distinct sorted non-blank option values (fallback when facets are unavailable). */
function distinctSorted(values: Array<string | undefined>): string[] {
  return Array.from(
    new Set(values.filter((v): v is string => typeof v === "string" && v.trim() !== "")),
  ).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

/**
 * Writability browse filter (#9358): "all" shows every row the server returned,
 * "writable" keeps rows that can be edited, "readonly" keeps read-only discovery
 * rows. Applied client-side over the returned rows, like `modifiedOnly` and
 * `visibility` (server RBAC/visibility filtering still governs what is returned).
 */
type AccessFilter = "all" | "writable" | "readonly";

/** Audit history page size (#9190): matches a compact drawer page; server clamps its own limit. */
const AUDIT_PAGE_SIZE = 25;

/**
 * Snapshot of the audit filters that produced the currently displayed page.
 * Draft filter edits (the input values) only become the applied filters when
 * the admin submits the audit form (Apply); pagination always replays this
 * snapshot so an unapplied edit can never be sent with the previous page's
 * offset (#9215, Erlang/Codex P2).
 */
interface AuditFilterSnapshot {
  key: string;
  actor: string;
  sourceFile: string;
  action: string;
  since: string;
  until: string;
}

const EMPTY_AUDIT_FILTERS: AuditFilterSnapshot = {
  key: "",
  actor: "",
  sourceFile: "",
  action: "",
  since: "",
  until: "",
};

/**
 * Audit action filter values (#9269; RESET added #9481): empty matches every action; tokens
 * are server enums.
 */
const AUDIT_ACTION_OPTIONS = [
  CONFIG_CATALOG_AUDIT_ACTION_UPDATE,
  CONFIG_CATALOG_AUDIT_ACTION_IMPORT,
  CONFIG_CATALOG_AUDIT_ACTION_ROLLBACK,
  CONFIG_CATALOG_AUDIT_ACTION_RESET,
] as const;

/** Human label for a visibility value; unknown/absent values render as-is (or "Not set"). */
function visibilityLabel(visibility: string | undefined): string {
  if (visibility === "ADMIN") {
    return message(ADMIN_MSG.CONFIG_VISIBILITY_ADMIN);
  }
  if (visibility === "DEVELOPER") {
    return message(ADMIN_MSG.CONFIG_VISIBILITY_DEVELOPER);
  }
  return visibility ?? message(ADMIN_MSG.CONFIG_NOT_SET);
}

const inputStyle: React.CSSProperties = {
  padding: "6px 10px",
  border: "1px solid #cbd5e1",
  borderRadius: 6,
  fontSize: 13,
};

const chipStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "4px 6px 4px 10px",
  border: "1px solid #cbd5e1",
  borderRadius: 999,
  background: "#f1f5f9",
  fontSize: 13,
};

const chipRemoveStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: 20,
  height: 20,
  padding: 0,
  border: "none",
  borderRadius: 999,
  background: "transparent",
  color: "#475569",
  cursor: "pointer",
  fontSize: 14,
  lineHeight: 1,
};

const buttonStyle: React.CSSProperties = {
  padding: "6px 14px",
  border: "1px solid #cbd5e1",
  borderRadius: 6,
  background: "#f8fafc",
  cursor: "pointer",
  fontSize: 13,
};

const thStyle: React.CSSProperties = {
  textAlign: "left",
  padding: "6px 8px",
  borderBottom: "2px solid #e2e8f0",
  fontSize: 12,
  color: "#475569",
};

const tdStyle: React.CSSProperties = {
  padding: "6px 8px",
  borderBottom: "1px solid #f1f5f9",
  fontSize: 13,
  verticalAlign: "top",
};

/** Display value for a cell/detail field: secrets only ever show the mask or "Not set". */
function displayValue(entry: ConfigurationCatalogEntry, value: string | undefined): string {
  if (entry.secret) {
    return value ? CONFIG_CATALOG_MASKED_VALUE : message(ADMIN_MSG.CONFIG_NOT_SET);
  }
  return value ?? message(ADMIN_MSG.CONFIG_NOT_SET);
}

function yesNo(value: boolean | undefined): string {
  return value ? message(ADMIN_MSG.CONFIG_YES) : message(ADMIN_MSG.CONFIG_NO);
}

/**
 * Durable pending-restart actor/timestamp detail (#9189): server entries edited for a restart
 * carry changedBy/changedAt/restartRequiredSince (actor + ISO instant only — never a value).
 * Returns the localized detail sentence, the single available datum, or null when the server
 * sent no metadata (older payloads).
 */
function pendingRestartDetail(entry: ConfigurationCatalogEntry): string | null {
  if (!entry.pendingRestart) {
    return null;
  }
  const when = entry.restartRequiredSince ?? entry.changedAt;
  const by = entry.changedBy;
  if (when && by) {
    return message(ADMIN_MSG.CONFIG_PENDING_RESTART_DETAIL, [when, by]);
  }
  return when ?? by ?? null;
}

/**
 * Boolean vocab for an entry: yes/no keys keep yes/no and legacy y/n keys keep y/n (#9235) so
 * server semantics are preserved (an editor offering true/false for a yes/no or y/n consumer
 * would persist a value the server reads as the opposite setting).
 */
function booleanOptions(entry: ConfigurationCatalogEntry): string[] {
  const basis = (entry.currentValue ?? entry.defaultValue ?? "").toLowerCase();
  if (basis === "y" || basis === "n") {
    return ["y", "n"];
  }
  return basis === "yes" || basis === "no" ? ["yes", "no"] : ["true", "false"];
}

/**
 * True when the entry renders a schema-driven `<select>` (#9397): a closed vocabulary
 * (`allowedValues`) or any boolean key (legacy fallback when the server omits `allowedValues`).
 * Secrets always render the write-only password/text editor instead.
 */
function isSelectEntry(entry: ConfigurationCatalogEntry): boolean {
  if (entry.secret) {
    return false;
  }
  return (
    Boolean(entry.allowedValues && entry.allowedValues.length > 0) ||
    entry.dataType === "boolean"
  );
}

/**
 * Options for a schema-driven select (#9397): server-supplied `allowedValues` when present
 * (enums and vocabulary-restricted booleans), otherwise the boolean vocabulary inferred from the
 * current/default value for payloads from older servers.
 */
function selectOptions(entry: ConfigurationCatalogEntry): string[] {
  if (entry.allowedValues && entry.allowedValues.length > 0) {
    return entry.allowedValues;
  }
  return booleanOptions(entry);
}

/** True when the entry is a bounded numeric key rendered as `<input type="number">` (#9397). */
function isBoundedNumeric(entry: ConfigurationCatalogEntry): boolean {
  const numeric = entry.dataType === "integer" || entry.dataType === "long";
  return numeric && !entry.secret && (entry.minValue != null || entry.maxValue != null);
}

/** Localized inline constraint hint for a bounded numeric key (#9397); null when unconstrained. */
function constraintHint(entry: ConfigurationCatalogEntry): string | null {
  if (!isBoundedNumeric(entry)) {
    return null;
  }
  const hasMin = entry.minValue != null;
  const hasMax = entry.maxValue != null;
  if (hasMin && hasMax) {
    return message(ADMIN_MSG.CONFIG_CONSTRAINT_RANGE, [
      String(entry.minValue),
      String(entry.maxValue),
    ]);
  }
  if (hasMin) {
    return message(ADMIN_MSG.CONFIG_CONSTRAINT_MIN, [String(entry.minValue)]);
  }
  if (hasMax) {
    return message(ADMIN_MSG.CONFIG_CONSTRAINT_MAX, [String(entry.maxValue)]);
  }
  return null;
}

/**
 * Client-side validation mirroring the server numeric bounds metadata (#9397): rejects a blank
 * value when the server does not allow empty, non-integers, and out-of-range bounds before any
 * request is sent. Uses BigInt so long bounds are compared exactly. Returns the localized inline
 * error, or null when the value satisfies the advertised constraints. Server validation remains
 * authoritative for rules not expressible as min/max (e.g. excluded 0, cross-key conflicts).
 */
function numericConstraintError(
  entry: ConfigurationCatalogEntry,
  rawValue: string,
): string | null {
  if (!isBoundedNumeric(entry)) {
    return null;
  }
  const trimmed = rawValue.trim();
  if (trimmed === "") {
    return entry.allowEmpty === true
      ? null
      : message(ADMIN_MSG.CONFIG_VALIDATION_WHOLE_NUMBER);
  }
  if (!/^-?\d+$/.test(trimmed)) {
    return message(ADMIN_MSG.CONFIG_VALIDATION_WHOLE_NUMBER);
  }
  let value: bigint;
  try {
    value = BigInt(trimmed);
  } catch {
    return message(ADMIN_MSG.CONFIG_VALIDATION_WHOLE_NUMBER);
  }
  if (entry.minValue != null && value < BigInt(entry.minValue)) {
    return message(ADMIN_MSG.CONFIG_CONSTRAINT_MIN_ERROR, [String(entry.minValue)]);
  }
  if (entry.maxValue != null && value > BigInt(entry.maxValue)) {
    return message(ADMIN_MSG.CONFIG_CONSTRAINT_MAX_ERROR, [String(entry.maxValue)]);
  }
  return null;
}

/**
 * True when the entry renders the schema-driven multi-token / chip editor (#9483): the server
 * advertises {@code dataType === "list"} for comma-separated multi-value keys (CORS origins,
 * WebAuthn AAGUIDs, TLS ciphers, ...). Secrets never render their values as readable chips, so a
 * (hypothetical) secret list key keeps the write-only password editor instead.
 */
function isListEntry(entry: ConfigurationCatalogEntry): boolean {
  return entry.dataType === "list" && !entry.secret;
}

/** Parse a comma-separated list value into chips: trim each entry, drop blank segments (#9483). */
function parseListValue(value: string): string[] {
  if (!value) {
    return [];
  }
  return value
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token !== "");
}

/** Serialize chips back to the comma-separated form the REST API expects (#9483). */
function serializeListValue(tokens: string[]): string {
  return tokens.join(",");
}

/**
 * True when the server matches this list key's entries case-sensitively: `noCacheTemplates`
 * template names are checked with `List.contains` in `PSVelocityAssembler.isCacheTemplateOff`
 * (and deduped the same way when loaded), so `article` and `Article` are distinct valid
 * entries there. Every other list key compares case-insensitively server-side (origins are
 * lower-cased when parsed, AAGUIDs are UUIDs, HTTP methods/headers/ciphers/cohort names are
 * matched without regard to case), so duplicates stay case-insensitive for them.
 */
function isCaseSensitiveListEntry(entry: ConfigurationCatalogEntry): boolean {
  return (entry.key ?? "").toLowerCase() === "nocachetemplates";
}

/**
 * Validate candidate new entries against the current chips (#9483): blank entries and duplicates
 * are rejected with a localized inline error before anything is added. Duplicate comparison is
 * case-insensitive except for keys the server matches case-sensitively (see
 * {@link isCaseSensitiveListEntry}). Returns null when every candidate may be added.
 */
function newListTokenError(
  entry: ConfigurationCatalogEntry,
  existing: string[],
  segments: string[],
): string | null {
  if (segments.some((segment) => segment === "")) {
    return message(ADMIN_MSG.CONFIG_LIST_EMPTY_ERROR);
  }
  const normalize = isCaseSensitiveListEntry(entry)
    ? (token: string) => token
    : (token: string) => token.toLowerCase();
  const seen = new Set(existing.map(normalize));
  for (const segment of segments) {
    if (seen.has(normalize(segment))) {
      return message(ADMIN_MSG.CONFIG_LIST_DUPLICATE_ERROR, [segment]);
    }
    seen.add(normalize(segment));
  }
  return null;
}

/**
 * Contextual format hint under the chip editor (#9483): AAGUID UUIDs, origin URLs, else generic.
 * WebAuthn origins get a separate wildcard-free hint: unlike CORS `allowedOrigins` (where `*`
 * allows any origin), `PSWebAuthnConfigResolver.parseSingleOrigin("*")` yields no scheme/host
 * and `parseOriginsCsv` throws, so `*` must never be suggested for `auth.webauthn.allowedOrigins`.
 */
function listFormatHint(entry: ConfigurationCatalogEntry): string {
  const key = entry.key ?? "";
  if (/aaguid/i.test(key)) {
    return message(ADMIN_MSG.CONFIG_LIST_HINT_AAGUID);
  }
  if (/^auth\.webauthn\.allowedOrigins$/i.test(key)) {
    return message(ADMIN_MSG.CONFIG_LIST_HINT_WEBAUTHN_ORIGIN);
  }
  if (/(^|\.)allowedOrigins$/i.test(key)) {
    return message(ADMIN_MSG.CONFIG_LIST_HINT_ORIGIN);
  }
  return message(ADMIN_MSG.CONFIG_LIST_HINT_GENERIC);
}

/** Initial editor value: secrets start blank (keep stored); selects normalize to their vocab. */
function initialEditValue(entry: ConfigurationCatalogEntry): string {
  if (entry.secret) {
    return "";
  }
  const raw = entry.currentValue ?? entry.defaultValue ?? "";
  if (isListEntry(entry)) {
    // Canonical comma-separated serialization (#9483): chips derive from this via parseListValue,
    // so a save with no chip edits round-trips the trimmed, blank-segment-free form the server
    // accepts (its list validation rejects blank entries).
    return serializeListValue(parseListValue(raw));
  }
  if (isSelectEntry(entry)) {
    const options = selectOptions(entry);
    if (options.includes(raw)) {
      return raw;
    }
    const match = options.find((option) => option.toLowerCase() === raw.toLowerCase());
    if (match) {
      return match;
    }
    return entry.allowEmpty === true ? "" : (options[0] ?? "");
  }
  return raw;
}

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
 */
export const ConfigurationCatalogSection: React.FC = () => {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [sourceFile, setSourceFile] = useState("");
  const [modifiedOnly, setModifiedOnly] = useState(false);
  const [visibility, setVisibility] = useState("");
  const [accessFilter, setAccessFilter] = useState<AccessFilter>("all");
  const [pendingRestartOnly, setPendingRestartOnly] = useState(false);
  // Server-driven catalog facets (#9482): category/source filter options + pill counts.
  const [facets, setFacets] = useState<ConfigurationCatalogFacets | null>(null);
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
  // Backup history / diff panel (#9121): snapshots of the selected key's source file.
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyEntries, setHistoryEntries] = useState<ConfigurationCatalogHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);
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
  // Shared write-busy state (#9121): a targeted rollback (rollingBackId) is a
  // write to the same file as Save / roll-back-last, so no competing write may
  // start while any of them is pending.
  const writeBusy = saving || rollingBack || resetting || rollingBackId != null;
  const [editError, setEditError] = useState<string | null>(null);
  const [editSuccess, setEditSuccess] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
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
  const [pendingRestartKeys, setPendingRestartKeys] = useState<string[]>([]);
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
  }>({
    query: "",
    category: "",
    sourceFile: "",
    modifiedOnly: false,
    visibility: "",
    accessFilter: "all",
    pendingRestartOnly: false,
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
    async (overrides?: {
      query?: string;
      category?: string;
      sourceFile?: string;
      modifiedOnly?: boolean;
      visibility?: string;
      accessFilter?: AccessFilter;
      pendingRestartOnly?: boolean;
    }) => {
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
        appliedCatalogFilters.current = {
          query: nextQuery,
          category: nextCategory,
          sourceFile: nextSourceFile,
          modifiedOnly: nextModifiedOnly,
          visibility: nextVisibility,
          accessFilter: nextAccessFilter,
          pendingRestartOnly: nextPendingRestartOnly,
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
        // Pending-restart banner state must survive filtered browse responses (#9482): a
        // Show=Read-only or Modified-only request legitimately omits pending writable keys,
        // but the restart warning still applies. Only an unfiltered catalog response replaces
        // the key set; filtered responses merge new pending keys into the existing set.
        const pendingKeysFromResult = effectiveEntries
          .filter((e) => e.pendingRestart && e.key)
          .map((e) => e.key as string);
        const unfilteredRequest =
          !filters.query?.trim() &&
          !filters.category &&
          !filters.sourceFile &&
          !filters.modifiedOnly &&
          !filters.pendingRestart &&
          filters.readOnly === undefined &&
          !filters.visibility;
        if (unfilteredRequest) {
          setPendingRestartKeys(pendingKeysFromResult);
        } else {
          setPendingRestartKeys((prev) => {
            const next = [...prev];
            for (const pendingKey of pendingKeysFromResult) {
              if (!next.includes(pendingKey)) {
                next.push(pendingKey);
              }
            }
            return next;
          });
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
      matchesActiveEntryFilters,
    ],
  );

  useEffect(() => {
    void load();
    void loadFacets();
    // Load once on mount with the initial (blank) filters; later loads are
    // driven by the Refresh/Search controls and browse-filter toggles so typing
    // does not refetch per keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    void load({
      query: "",
      category: "",
      sourceFile: "",
      modifiedOnly: false,
      visibility: "",
      accessFilter: "all",
      pendingRestartOnly: false,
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
          (!pendingRestartOnly || e.pendingRestart === true),
      ),
    [entries, modifiedOnly, visibility, accessFilter, pendingRestartOnly],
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

  const resetHistory = useCallback(() => {
    historyLoadGen.current += 1;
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
    async (key: string) => {
      setDetailLoading(true);
      setDetailError(null);
      resetHistory();
      try {
        const detail = await getConfigurationCatalogEntry(key);
        setSelected(detail);
        setEditValue(initialEditValue(detail));
        setListDraft("");
        setListError(null);
        setEditError(null);
        setEditSuccess(null);
        // Invalidate any history load started for the previously selected key
        // during this detail-loading window, so a late response for the old key
        // can never populate the newly selected key's history panel (#9121).
        resetHistory();
      } catch (err) {
        if (isSessionRedirectError(err)) {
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
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const entries = await listConfigurationCatalogHistory(key);
      if (gen !== historyLoadGen.current) {
        return undefined;
      }
      setHistoryEntries(entries);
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
  }, [historyOpen, selected, loadHistoryFor, detailLoading]);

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
    [appliedAuditFilters],
  );

  const toggleAudit = useCallback(() => {
    if (auditOpen) {
      auditLoadGen.current += 1;
      setAuditOpen(false);
      setAuditLoading(false);
      setAuditError(null);
      setAuditExportError(null);
      setAuditExportSuccess(null);
      return;
    }
    setAuditOpen(true);
    // Reopening reloads the applied snapshot at offset 0; unapplied draft
    // edits stay in the inputs until the admin submits the audit form.
    void loadAuditPage(0, appliedAuditFilters);
  }, [auditOpen, loadAuditPage, appliedAuditFilters]);

  // Chip editor (#9483): add the draft entry (or a comma-pasted batch of entries) as chips.
  // Blank or duplicate candidates are rejected inline with nothing added; on success the pending
  // save value (editValue) is re-serialized comma-separated and the draft clears.
  const addListTokens = useCallback(() => {
    if (!selected || selected.readOnly || !isListEntry(selected)) {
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
  }, [selected, listDraft, editValue]);

  /** Chip editor (#9483): remove one chip by index; the pending save value re-serializes cleanly. */
  const removeListToken = useCallback(
    (index: number) => {
      if (!selected || selected.readOnly || !isListEntry(selected)) {
        return;
      }
      const tokens = parseListValue(editValue).filter((_, i) => i !== index);
      setEditValue(serializeListValue(tokens));
      setListError(null);
    },
    [selected, editValue],
  );

  const saveEdit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!selected?.key || selected.readOnly || writeBusy) {
        return;
      }
      const inspectedKey = selected.key;
      const gen = inspectionGen.current;
      setEditError(null);
      setEditSuccess(null);
      // #9397: enforce the advertised numeric bounds client-side before any request; the
      // server keeps validating everything (including rules not expressible as min/max).
      const constraintError = numericConstraintError(selected, editValue);
      if (constraintError) {
        setEditError(constraintError);
        return;
      }
      // Chip editor (#9483): fold a not-yet-added draft entry into the value being saved, with the
      // same blank/duplicate guard as Add — an invalid draft blocks the save inline and sends
      // nothing. A valid draft is included in this save and the editor state re-serializes.
      let valueToSave = editValue;
      if (isListEntry(selected) && listDraft.trim() !== "") {
        const segments = listDraft.split(",").map((token) => token.trim());
        const draftError = newListTokenError(selected, parseListValue(editValue), segments);
        if (draftError) {
          setListError(draftError);
          return;
        }
        valueToSave = serializeListValue([...parseListValue(editValue), ...segments]);
        setEditValue(valueToSave);
        setListDraft("");
        setListError(null);
      }
      setSaving(true);
      try {
        const updated = await updateConfigurationCatalogEntry(inspectedKey, valueToSave);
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
          handleEditFailure(err);
        }
      } finally {
        setSaving(false);
      }
    },
    [
      selected,
      editValue,
      listDraft,
      applyUpdatedEntry,
      applyUpdatedEntryToCatalog,
      handleEditFailure,
      historyOpen,
      loadHistoryFor,
      writeBusy,
    ],
  );

  // Redacted export (#9068): server filters only (q/category/sourceFile) — the client-side
  // visibility/modified/access/pending-restart browse filters do not narrow the audit
  // snapshot; server RBAC and visibility filtering still apply. Errors surface inline and
  // never trigger a download.
  const handleExport = useCallback(async () => {
    setExporting(true);
    setExportError(null);
    setExportSuccess(null);
    try {
      const downloaded = await exportRedactedConfigurationCatalog({
        query,
        category: category || undefined,
        sourceFile: sourceFile || undefined,
      });
      setExportSuccess(
        message(ADMIN_MSG.CONFIG_EXPORT_OK, [downloaded.payload.entries.length]),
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
  }, [query, category, sourceFile]);

  const resetImportState = useCallback(() => {
    setImportText("");
    setImportError(null);
    setImportResult(null);
    setImportConfirming(false);
    setImportSuccess(null);
  }, []);

  const toggleImport = useCallback(() => {
    setImportOpen((prev) => {
      if (prev) {
        resetImportState();
      }
      return !prev;
    });
  }, [resetImportState]);

  const handleImportTextChange = useCallback((value: string) => {
    setImportText(value);
    // Any edit to the pasted payload invalidates the previous dry-run diff; the admin must
    // preview again before the apply button can appear.
    setImportResult(null);
    setImportConfirming(false);
    setImportSuccess(null);
    setImportError(null);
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
    } catch {
      setImportError(message(ADMIN_MSG.CONFIG_IMPORT_ERROR));
    }
  }, []);

  // Import preview (#9120): parse the pasted/uploaded export JSON client-side, then ask the
  // server for a dry-run diff (dryRun=true). No backing file is touched by a preview.
  const previewImport = useCallback(async () => {
    setImportPreviewing(true);
    setImportError(null);
    setImportSuccess(null);
    setImportConfirming(false);
    try {
      const payload = parseConfigurationCatalogImportJson(importText);
      const result = await importConfigurationCatalog(payload, true);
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
  }, [importText]);

  // Apply (#9120): explicit second confirmation; sends dryRun=false so the server rejects
  // invalid payloads, skips masked secret sentinels, backs up, and applies atomically.
  const applyImport = useCallback(async () => {
    setImportApplying(true);
    setImportError(null);
    setImportSuccess(null);
    try {
      const payload = parseConfigurationCatalogImportJson(importText);
      const result = await importConfigurationCatalog(payload, false);
      setImportResult(result);
      setImportConfirming(false);
      setImportSuccess(message(ADMIN_MSG.CONFIG_IMPORT_APPLIED, [result.appliedCount]));
      // Reload with the LATEST applied filter snapshot (#9482): filters toggled while the
      // import was in flight must win over this callback's captured state values.
      await load({ ...appliedCatalogFilters.current });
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
      if (err instanceof ConfigurationCatalogValidationError) {
        setImportError(err.message);
      } else if (err instanceof ConfigurationCatalogForbiddenError) {
        setImportError(message(ADMIN_MSG.CONFIG_EDIT_FORBIDDEN));
      } else {
        setImportError(formatApiError(err, message(ADMIN_MSG.CONFIG_IMPORT_ERROR)));
      }
    } finally {
      setImportApplying(false);
    }
  }, [importText, load, loadFacets]);

  const rollbackEdit = useCallback(async () => {
    if (!selected?.key || selected.readOnly || writeBusy) {
      return;
    }
    const inspectedKey = selected.key;
    const gen = inspectionGen.current;
    setRollingBack(true);
    setEditError(null);
    setEditSuccess(null);
    try {
      const updated = await rollbackConfigurationCatalogEntry(inspectedKey);
      // #9172: same stale-completion guard as save — catalog row always
      // updates; detail/editor/history only for the still-current inspection.
      if (inspectionGen.current === gen) {
        applyUpdatedEntry(updated);
        setEditSuccess(message(ADMIN_MSG.CONFIG_ROLLBACK_OK));
        if (historyOpen) {
          void loadHistoryFor(updated.key ?? inspectedKey);
        }
      } else {
        applyUpdatedEntryToCatalog(updated);
      }
    } catch (err) {
      if (inspectionGen.current === gen) {
        handleEditFailure(err);
      }
    } finally {
      setRollingBack(false);
    }
  }, [
    selected,
    applyUpdatedEntry,
    applyUpdatedEntryToCatalog,
    handleEditFailure,
    historyOpen,
    loadHistoryFor,
    writeBusy,
  ]);

  // One-click reset to the shipped catalog default (#9481): the server backs up the prior
  // file first (so the reset can be undone by rolling back) and audits it as RESET. A
  // confirmation prompt is shown before resetting a modified value; the button is disabled
  // for read-only or unmodified entries, so the prompt guards every reachable invocation.
  const resetEdit = useCallback(async () => {
    if (!selected?.key || selected.readOnly || selected.modifiedFromDefault !== true || writeBusy) {
      return;
    }
    const inspectedKey = selected.key;
    if (
      !window.confirm(message(ADMIN_MSG.CONFIG_RESET_CONFIRM, [inspectedKey]))
    ) {
      return;
    }
    const gen = inspectionGen.current;
    setResetting(true);
    setEditError(null);
    setEditSuccess(null);
    try {
      const updated = await resetConfigurationCatalogEntry(inspectedKey);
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
        handleEditFailure(err);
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
  ]);

  // Targeted rollback to one history snapshot (#9121): the server takes a safety backup of
  // the pre-rollback file first, so this action can itself be undone by rolling back again.
  const rollbackToBackup = useCallback(
    async (entry: ConfigurationCatalogHistoryEntry) => {
      if (!selected?.key || selected.readOnly || !entry.backupId || writeBusy) {
        return;
      }
      const inspectedKey = selected.key;
      const gen = inspectionGen.current;
      setRollingBackId(entry.backupId);
      setEditError(null);
      setEditSuccess(null);
      try {
        const updated = await rollbackConfigurationCatalogEntry(inspectedKey, entry.backupId);
        // #9172: a stale completion (detail closed or another key inspected
        // while this rollback was pending) must not flip selection back to
        // the rolled-back key, discard the current editor state, surface
        // this key's success/error in the current panel, or restart this
        // key's history load into the current panel. The catalog row and
        // the rollingBackId lock clear (finally) stay unconditional.
        if (inspectionGen.current === gen) {
          applyUpdatedEntry(updated);
          setEditSuccess(message(ADMIN_MSG.CONFIG_HISTORY_ROLLBACK_OK));
          await loadHistoryFor(updated.key ?? inspectedKey);
        } else {
          applyUpdatedEntryToCatalog(updated);
        }
      } catch (err) {
        if (inspectionGen.current === gen) {
          handleEditFailure(err);
        }
      } finally {
        setRollingBackId(null);
      }
    },
    [
      selected,
      applyUpdatedEntry,
      applyUpdatedEntryToCatalog,
      handleEditFailure,
      loadHistoryFor,
      writeBusy,
    ],
  );

  // Pill style for the Show (All/Writable/Read-only) group (#9358): pressed pill is tinted.
  const pillStyleFor = (pressed: boolean): React.CSSProperties => ({
    ...buttonStyle,
    borderRadius: 999,
    background: pressed ? "#e0f2fe" : "#ffffff",
    fontWeight: pressed ? 600 : 400,
  });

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

      {pendingRestartKeys.length > 0 && (
        <p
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
        </p>
      )}

      <form
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          alignItems: "end",
          marginBottom: 12,
        }}
        onSubmit={(e) => {
          e.preventDefault();
          void load();
          void loadFacets();
        }}
      >
        <div>
          <label htmlFor="perc-config-search" style={{ display: "block", fontSize: 12 }}>
            {message(ADMIN_MSG.CONFIG_SEARCH_LABEL)}
          </label>
          <input
            id="perc-config-search"
            data-testid="config-search-input"
            style={{ ...inputStyle, minWidth: 260 }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={message(ADMIN_MSG.CONFIG_SEARCH_PLACEHOLDER)}
            autoComplete="off"
          />
        </div>
        <div>
          <label htmlFor="perc-config-category" style={{ display: "block", fontSize: 12 }}>
            {message(ADMIN_MSG.CONFIG_CATEGORY_LABEL)}
          </label>
          <select
            id="perc-config-category"
            data-testid="config-category-filter"
            style={inputStyle}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">{message(ADMIN_MSG.CONFIG_CATEGORY_ALL)}</option>
            {categoryOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="perc-config-source" style={{ display: "block", fontSize: 12 }}>
            {message(ADMIN_MSG.CONFIG_SOURCE_LABEL)}
          </label>
          <select
            id="perc-config-source"
            data-testid="config-source-filter"
            style={inputStyle}
            value={sourceFile}
            onChange={(e) => setSourceFile(e.target.value)}
          >
            <option value="">{message(ADMIN_MSG.CONFIG_SOURCE_ALL)}</option>
            {sourceFileOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="perc-config-visibility" style={{ display: "block", fontSize: 12 }}>
            {message(ADMIN_MSG.CONFIG_VISIBILITY_LABEL)}
          </label>
          <select
            id="perc-config-visibility"
            data-testid="config-visibility-filter"
            style={inputStyle}
            value={visibility}
            onChange={(e) => {
              const nextVisibility = e.target.value;
              setVisibility(nextVisibility);
              void load({ visibility: nextVisibility });
            }}
          >
            <option value="">{message(ADMIN_MSG.CONFIG_VISIBILITY_ALL)}</option>
            {VISIBILITY_OPTIONS.filter(Boolean).map((v) => (
              <option key={v} value={v}>
                {visibilityLabel(v)}
              </option>
            ))}
          </select>
        </div>
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            fontSize: 13,
            color: "#475569",
            paddingBottom: 6,
          }}
        >
          <input
            type="checkbox"
            data-testid="config-modified-only"
            checked={modifiedOnly}
            onChange={(e) => {
              const nextModifiedOnly = e.target.checked;
              setModifiedOnly(nextModifiedOnly);
              void load({ modifiedOnly: nextModifiedOnly });
            }}
          />
          {message(ADMIN_MSG.CONFIG_MODIFIED_ONLY)}
          {facets ? ` (${facets.modifiedCount})` : ""}
        </label>
        <div
          role="group"
          aria-label={message(ADMIN_MSG.CONFIG_SHOW_LABEL)}
          data-testid="config-access-filter"
          style={{ display: "flex", alignItems: "center", gap: 6, paddingBottom: 6 }}
        >
          <span style={{ fontSize: 13, color: "#475569" }}>
            {message(ADMIN_MSG.CONFIG_SHOW_LABEL)}
          </span>
          <button
            type="button"
            data-testid="config-access-all"
            aria-pressed={accessFilter === "all"}
            style={pillStyleFor(accessFilter === "all")}
            onClick={() => {
              setAccessFilter("all");
              void load({ accessFilter: "all" });
            }}
          >
            {message(ADMIN_MSG.CONFIG_ACCESS_ALL)}
            {facets ? ` (${facets.total})` : ""}
          </button>
          <button
            type="button"
            data-testid="config-access-writable"
            aria-pressed={accessFilter === "writable"}
            style={pillStyleFor(accessFilter === "writable")}
            onClick={() => {
              setAccessFilter("writable");
              void load({ accessFilter: "writable" });
            }}
          >
            {message(ADMIN_MSG.CONFIG_ACCESS_WRITABLE)}
            {facets ? ` (${facets.writableCount})` : ""}
          </button>
          <button
            type="button"
            data-testid="config-access-readonly"
            aria-pressed={accessFilter === "readonly"}
            style={pillStyleFor(accessFilter === "readonly")}
            onClick={() => {
              setAccessFilter("readonly");
              void load({ accessFilter: "readonly" });
            }}
          >
            {message(ADMIN_MSG.CONFIG_READ_ONLY)}
            {facets ? ` (${facets.readOnlyCount})` : ""}
          </button>
        </div>
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            fontSize: 13,
            color: "#475569",
            paddingBottom: 6,
          }}
        >
          <input
            type="checkbox"
            data-testid="config-pending-restart-only"
            checked={pendingRestartOnly}
            onChange={(e) => {
              const nextPendingRestartOnly = e.target.checked;
              setPendingRestartOnly(nextPendingRestartOnly);
              void load({ pendingRestartOnly: nextPendingRestartOnly });
            }}
          />
          {message(ADMIN_MSG.CONFIG_PENDING_RESTART_ONLY)}
          {facets ? ` (${facets.pendingRestartCount})` : ""}
        </label>
        <button
          type="button"
          data-testid="config-clear-filters"
          style={buttonStyle}
          onClick={clearFilters}
        >
          {message(ADMIN_MSG.CONFIG_CLEAR_FILTERS)}
        </button>
        <button
          type="submit"
          data-testid="config-refresh"
          style={buttonStyle}
          disabled={loading}
        >
          {message(ADMIN_MSG.CONFIG_REFRESH)}
        </button>
        <button
          type="button"
          data-testid="config-export-button"
          style={buttonStyle}
          disabled={exporting}
          onClick={() => void handleExport()}
        >
          {exporting ? message(ADMIN_MSG.CONFIG_EXPORTING) : message(ADMIN_MSG.CONFIG_EXPORT)}
        </button>
        <button
          type="button"
          data-testid="config-import-button"
          style={buttonStyle}
          aria-expanded={importOpen}
          onClick={toggleImport}
        >
          {message(ADMIN_MSG.CONFIG_IMPORT)}
        </button>
        <button
          type="button"
          data-testid="config-audit-button"
          style={buttonStyle}
          aria-expanded={auditOpen}
          onClick={toggleAudit}
        >
          {message(ADMIN_MSG.CONFIG_AUDIT)}
        </button>
      </form>

      {importOpen && (
        <section
          aria-labelledby="config-import-heading"
          data-testid="config-import-panel"
          style={{
            marginBottom: 12,
            border: "1px solid #e2e8f0",
            borderRadius: 8,
            padding: 12,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <h3 id="config-import-heading" style={{ margin: 0 }}>
              {message(ADMIN_MSG.CONFIG_IMPORT_TITLE)}
            </h3>
            <button
              type="button"
              data-testid="config-import-close"
              style={buttonStyle}
              disabled={importPreviewing || importApplying}
              onClick={toggleImport}
            >
              {message(ADMIN_MSG.CONFIG_IMPORT_CLOSE)}
            </button>
          </div>
          <p style={{ color: "#475569" }}>{message(ADMIN_MSG.CONFIG_IMPORT_HINT)}</p>
          <div style={{ marginBottom: 8 }}>
            <label htmlFor="perc-config-import-file" style={{ display: "block", fontSize: 12 }}>
              {message(ADMIN_MSG.CONFIG_IMPORT_FILE_LABEL)}
            </label>
            <input
              id="perc-config-import-file"
              data-testid="config-import-file"
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleImportFile(e)}
              disabled={importPreviewing || importApplying}
            />
          </div>
          <label htmlFor="perc-config-import-text" style={{ display: "block", fontSize: 12 }}>
            {message(ADMIN_MSG.CONFIG_IMPORT_PASTE_LABEL)}
          </label>
          <textarea
            id="perc-config-import-text"
            data-testid="config-import-textarea"
            value={importText}
            onChange={(e) => handleImportTextChange(e.target.value)}
            placeholder={message(ADMIN_MSG.CONFIG_IMPORT_PLACEHOLDER)}
            rows={6}
            disabled={importPreviewing || importApplying}
            style={{
              width: "100%",
              boxSizing: "border-box",
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
              fontSize: 12,
              padding: 8,
              border: "1px solid #cbd5e1",
              borderRadius: 6,
            }}
          />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
            <button
              type="button"
              data-testid="config-import-preview-button"
              style={buttonStyle}
              disabled={importPreviewing || importApplying || importText.trim() === ""}
              onClick={() => void previewImport()}
            >
              {importPreviewing
                ? message(ADMIN_MSG.CONFIG_IMPORT_PREVIEWING)
                : message(ADMIN_MSG.CONFIG_IMPORT_PREVIEW)}
            </button>
            {importResult &&
              importResult.dryRun &&
              importResult.changedCount > 0 &&
              importResult.invalidCount === 0 &&
              !importConfirming && (
                <button
                  type="button"
                  data-testid="config-import-apply-button"
                  style={buttonStyle}
                  disabled={importApplying || importPreviewing}
                  onClick={() => setImportConfirming(true)}
                >
                  {message(ADMIN_MSG.CONFIG_IMPORT_APPLY)}
                </button>
              )}
            {importConfirming && (
              <>
                <button
                  type="button"
                  data-testid="config-import-confirm-button"
                  style={buttonStyle}
                  disabled={importApplying}
                  onClick={() => void applyImport()}
                >
                  {importApplying
                    ? message(ADMIN_MSG.CONFIG_IMPORT_APPLYING)
                    : message(ADMIN_MSG.CONFIG_IMPORT_CONFIRM)}
                </button>
                <button
                  type="button"
                  data-testid="config-import-cancel-button"
                  style={buttonStyle}
                  disabled={importApplying}
                  onClick={() => setImportConfirming(false)}
                >
                  {message(ADMIN_MSG.CONFIG_IMPORT_CANCEL)}
                </button>
              </>
            )}
          </div>
          {importConfirming && (
            <p data-testid="config-import-confirm-hint" style={{ color: "#92400e" }}>
              {message(ADMIN_MSG.CONFIG_IMPORT_CONFIRM_HINT)}
            </p>
          )}
          {importError && (
            <p role="alert" data-testid="config-import-error" style={{ color: "#b91c1c" }}>
              {importError}
            </p>
          )}
          {importSuccess && (
            <p role="status" data-testid="config-import-success" style={{ color: "#15803d" }}>
              {importSuccess}
            </p>
          )}
          {importResult && (
            <>
              <p data-testid="config-import-summary" style={{ color: "#334155" }}>
                {message(ADMIN_MSG.CONFIG_IMPORT_SUMMARY, [
                  importResult.changedCount,
                  importResult.unchangedCount,
                  importResult.invalidCount,
                  importResult.skippedCount,
                ])}
              </p>
              {importResult.rows.length === 0 ? (
                <p data-testid="config-import-no-rows">
                  {message(ADMIN_MSG.CONFIG_IMPORT_NO_ROWS)}
                </p>
              ) : (
                <SimpleCatalogTable
                  tableTestId="config-import-diff-table"
                  rowTestId="config-import-row"
                  columns={[
                    { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_KEY), style: thStyle },
                    { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_SOURCE), style: thStyle },
                    { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_CURRENT), style: thStyle },
                    { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_PROPOSED), style: thStyle },
                    { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_STATUS), style: thStyle },
                    { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_RESTART), style: thStyle },
                    { label: message(ADMIN_MSG.CONFIG_IMPORT_COL_ERROR), style: thStyle },
                  ]}
                  rows={importResult.rows.map((row, index): SimpleCatalogRow => {
                    const key = row.key ?? `row-${index}`;
                    return {
                      key: `${key}-${index}`,
                      testId: `config-import-row-${key}`,
                      cells: [
                        { content: row.key ?? "", style: tdStyle },
                        { content: row.sourceFile ?? "", style: tdStyle },
                        {
                          content: row.currentValue ?? message(ADMIN_MSG.CONFIG_NOT_SET),
                          style: tdStyle,
                          testId: `config-import-current-${key}`,
                        },
                        {
                          content: row.proposedValue ?? message(ADMIN_MSG.CONFIG_NOT_SET),
                          style: tdStyle,
                          testId: `config-import-proposed-${key}`,
                        },
                        {
                          content: row.status ?? "",
                          style: tdStyle,
                          testId: `config-import-status-${key}`,
                        },
                        {
                          content: row.restartRequired
                            ? message(ADMIN_MSG.CONFIG_RESTART_REQUIRED)
                            : message(ADMIN_MSG.CONFIG_RESTART_NOT_REQUIRED),
                          style: tdStyle,
                        },
                        {
                          content: row.validationError ?? "",
                          style: tdStyle,
                          testId: `config-import-validation-${key}`,
                        },
                      ],
                    };
                  })}
                />
              )}
              {importResult.backupFileNames.length > 0 && (
                <p data-testid="config-import-backups" style={{ color: "#475569", fontSize: 12 }}>
                  {message(ADMIN_MSG.CONFIG_IMPORT_BACKUPS, [
                    importResult.backupFileNames.join(", "),
                  ])}
                </p>
              )}
            </>
          )}
        </section>
      )}

      {auditOpen && (
        <section
          aria-labelledby="config-audit-heading"
          data-testid="config-audit-panel"
          style={{
            marginBottom: 12,
            border: "1px solid #e2e8f0",
            borderRadius: 8,
            padding: 12,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <h3 id="config-audit-heading" style={{ margin: 0 }}>
              {message(ADMIN_MSG.CONFIG_AUDIT_TITLE)}
            </h3>
            <button
              type="button"
              data-testid="config-audit-close"
              style={buttonStyle}
              disabled={auditLoading}
              onClick={toggleAudit}
            >
              {message(ADMIN_MSG.CONFIG_AUDIT_CLOSE)}
            </button>
          </div>
          <p style={{ color: "#475569" }}>{message(ADMIN_MSG.CONFIG_AUDIT_HINT)}</p>
          <form
            data-testid="config-audit-filters"
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 8,
              alignItems: "end",
              marginBottom: 8,
            }}
            onSubmit={(e) => {
              e.preventDefault();
              // Apply: promote the draft inputs to the applied snapshot and
              // restart pagination at offset 0 for the new filter set (#9215).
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
            }}
          >
            <div>
              <label htmlFor="perc-config-audit-key" style={{ display: "block", fontSize: 12 }}>
                {message(ADMIN_MSG.CONFIG_AUDIT_KEY_LABEL)}
              </label>
              <input
                id="perc-config-audit-key"
                data-testid="config-audit-filter-key"
                style={inputStyle}
                value={auditKeyFilter}
                onChange={(e) => setAuditKeyFilter(e.target.value)}
                autoComplete="off"
                disabled={auditLoading}
              />
            </div>
            <div>
              <label htmlFor="perc-config-audit-actor" style={{ display: "block", fontSize: 12 }}>
                {message(ADMIN_MSG.CONFIG_AUDIT_ACTOR_LABEL)}
              </label>
              <input
                id="perc-config-audit-actor"
                data-testid="config-audit-filter-actor"
                style={inputStyle}
                value={auditActorFilter}
                onChange={(e) => setAuditActorFilter(e.target.value)}
                autoComplete="off"
                disabled={auditLoading}
              />
            </div>
            <div>
              <label htmlFor="perc-config-audit-action" style={{ display: "block", fontSize: 12 }}>
                {message(ADMIN_MSG.CONFIG_AUDIT_COL_ACTION)}
              </label>
              <select
                id="perc-config-audit-action"
                data-testid="config-audit-filter-action"
                style={inputStyle}
                value={auditActionFilter}
                onChange={(e) => setAuditActionFilter(e.target.value)}
                disabled={auditLoading}
              >
                <option value="">{message(ADMIN_MSG.CONFIG_AUDIT_ACTION_ALL)}</option>
                {AUDIT_ACTION_OPTIONS.map((action) => (
                  <option key={action} value={action}>
                    {action}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="perc-config-audit-source" style={{ display: "block", fontSize: 12 }}>
                {message(ADMIN_MSG.CONFIG_AUDIT_SOURCE_LABEL)}
              </label>
              <select
                id="perc-config-audit-source"
                data-testid="config-audit-filter-source"
                style={inputStyle}
                value={auditSourceFilter}
                onChange={(e) => setAuditSourceFilter(e.target.value)}
                disabled={auditLoading}
              >
                <option value="">{message(ADMIN_MSG.CONFIG_SOURCE_ALL)}</option>
                {sourceFileOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="perc-config-audit-since" style={{ display: "block", fontSize: 12 }}>
                {message(ADMIN_MSG.CONFIG_AUDIT_SINCE_LABEL)}
              </label>
              <input
                id="perc-config-audit-since"
                data-testid="config-audit-filter-since"
                style={inputStyle}
                value={auditSinceFilter}
                onChange={(e) => setAuditSinceFilter(e.target.value)}
                placeholder={message(ADMIN_MSG.CONFIG_AUDIT_SINCE_PLACEHOLDER)}
                autoComplete="off"
                disabled={auditLoading}
              />
            </div>
            <div>
              <label htmlFor="perc-config-audit-until" style={{ display: "block", fontSize: 12 }}>
                {message(ADMIN_MSG.CONFIG_AUDIT_UNTIL_LABEL)}
              </label>
              <input
                id="perc-config-audit-until"
                data-testid="config-audit-filter-until"
                style={inputStyle}
                value={auditUntilFilter}
                onChange={(e) => setAuditUntilFilter(e.target.value)}
                placeholder={message(ADMIN_MSG.CONFIG_AUDIT_UNTIL_PLACEHOLDER)}
                autoComplete="off"
                disabled={auditLoading}
              />
            </div>
            <button
              type="submit"
              data-testid="config-audit-apply"
              style={buttonStyle}
              disabled={auditLoading}
            >
              {message(ADMIN_MSG.CONFIG_AUDIT_APPLY)}
            </button>
          </form>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
            <button
              type="button"
              data-testid="config-audit-export-csv"
              style={buttonStyle}
              disabled={auditLoading || auditExportingFormat !== null}
              onClick={() => void handleAuditExport("csv")}
            >
              {auditExportingFormat === "csv"
                ? message(ADMIN_MSG.CONFIG_EXPORTING)
                : message(ADMIN_MSG.CONFIG_AUDIT_EXPORT_CSV)}
            </button>
            <button
              type="button"
              data-testid="config-audit-export-json"
              style={buttonStyle}
              disabled={auditLoading || auditExportingFormat !== null}
              onClick={() => void handleAuditExport("json")}
            >
              {auditExportingFormat === "json"
                ? message(ADMIN_MSG.CONFIG_EXPORTING)
                : message(ADMIN_MSG.CONFIG_AUDIT_EXPORT_JSON)}
            </button>
          </div>
          {auditExportError && (
            <p role="alert" data-testid="config-audit-export-error" style={{ color: "#b91c1c" }}>
              {auditExportError}
            </p>
          )}
          {auditExportSuccess && (
            <p role="status" data-testid="config-audit-export-success" style={{ color: "#15803d" }}>
              {auditExportSuccess}
            </p>
          )}
          {auditLoading && (
            <p data-testid="config-audit-loading" style={{ color: "#475569" }}>
              {message(ADMIN_MSG.CONFIG_AUDIT_LOADING)}
            </p>
          )}
          {auditError && (
            <p role="alert" data-testid="config-audit-error" style={{ color: "#b91c1c" }}>
              {auditError}
            </p>
          )}
          {!auditLoading && !auditError && auditEntries.length === 0 && (
            <p data-testid="config-audit-empty" style={{ color: "#475569" }}>
              {message(ADMIN_MSG.CONFIG_AUDIT_EMPTY)}
            </p>
          )}
          {!auditError && auditEntries.length > 0 && (
            <SimpleCatalogTable
              tableTestId="config-audit-table"
              rowTestId="config-audit-row"
              columns={[
                { label: message(ADMIN_MSG.CONFIG_AUDIT_COL_TIMESTAMP), style: thStyle },
                { label: message(ADMIN_MSG.CONFIG_AUDIT_COL_KEY), style: thStyle },
                { label: message(ADMIN_MSG.CONFIG_AUDIT_COL_ACTION), style: thStyle },
                { label: message(ADMIN_MSG.CONFIG_AUDIT_COL_ACTOR), style: thStyle },
                { label: message(ADMIN_MSG.CONFIG_AUDIT_COL_SOURCE), style: thStyle },
                { label: message(ADMIN_MSG.CONFIG_AUDIT_COL_BEFORE), style: thStyle },
                { label: message(ADMIN_MSG.CONFIG_AUDIT_COL_AFTER), style: thStyle },
                { label: message(ADMIN_MSG.CONFIG_AUDIT_COL_BACKUP), style: thStyle },
              ]}
              rows={auditEntries.map((entry, index): SimpleCatalogRow => {
                const rowId = `${entry.key ?? "audit"}-${index}`;
                return {
                  key: `${rowId}-${entry.timestamp ?? ""}`,
                  testId: `config-audit-row-${rowId}`,
                  cells: [
                    { style: tdStyle, content: entry.timestamp ?? "" },
                    { style: tdStyle, content: entry.key ?? "" },
                    { style: tdStyle, content: entry.action ?? "" },
                    { style: tdStyle, content: entry.actor ?? "" },
                    { style: tdStyle, content: entry.sourceFile ?? "" },
                    {
                      style: tdStyle,
                      testId: `config-audit-before-${rowId}`,
                      content: entry.oldValueMasked ?? message(ADMIN_MSG.CONFIG_NOT_SET),
                    },
                    {
                      style: tdStyle,
                      testId: `config-audit-after-${rowId}`,
                      content: entry.newValueMasked ?? message(ADMIN_MSG.CONFIG_NOT_SET),
                    },
                    { style: tdStyle, content: entry.backupFileName ?? "" },
                  ],
                };
              })}
            />
          )}
          {auditPage && !auditError && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
              <button
                type="button"
                data-testid="config-audit-prev"
                style={buttonStyle}
                disabled={auditLoading || auditOffset <= 0}
                onClick={() =>
                  void loadAuditPage(
                    Math.max(0, auditOffset - AUDIT_PAGE_SIZE),
                    appliedAuditFilters,
                  )
                }
              >
                {message(ADMIN_MSG.CONFIG_AUDIT_PREV)}
              </button>
              <span data-testid="config-audit-summary" style={{ color: "#475569", fontSize: 12 }}>
                {message(ADMIN_MSG.CONFIG_AUDIT_SUMMARY, [
                  auditEntries.length > 0 ? auditOffset + 1 : 0,
                  auditEntries.length > 0 ? auditOffset + auditEntries.length : 0,
                  auditPage.total,
                ])}
              </span>
              <button
                type="button"
                data-testid="config-audit-next"
                style={buttonStyle}
                disabled={
                  auditLoading ||
                  auditPage == null ||
                  auditOffset + AUDIT_PAGE_SIZE >= auditPage.total
                }
                onClick={() =>
                  void loadAuditPage(auditOffset + AUDIT_PAGE_SIZE, appliedAuditFilters)
                }
              >
                {message(ADMIN_MSG.CONFIG_AUDIT_NEXT)}
              </button>
            </div>
          )}
        </section>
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
        <SimpleCatalogTable
          tableTestId="config-catalog-table"
          rowTestId="config-row"
          columns={[
            { label: message(ADMIN_MSG.CONFIG_COL_KEY), style: thStyle },
            { label: message(ADMIN_MSG.CONFIG_COL_CURRENT), style: thStyle },
            { label: message(ADMIN_MSG.CONFIG_COL_CATEGORY2), style: thStyle },
            { label: message(ADMIN_MSG.CONFIG_COL_SOURCE), style: thStyle },
            { label: message(ADMIN_MSG.CONFIG_COL_TYPE), style: thStyle },
            { label: message(ADMIN_MSG.CONFIG_COL_VISIBILITY), style: thStyle },
            { label: message(ADMIN_MSG.CONFIG_COL_RESTART), style: thStyle },
            { label: message(ADMIN_MSG.CONFIG_COL_MODIFIED), style: thStyle },
          ]}
          rows={visibleEntries.map((entry, index): SimpleCatalogRow => {
            const key = entry.key ?? "";
            return {
              key: `${key}-${index}`,
              testId: `config-row-${key}`,
              cells: [
                {
                  style: tdStyle,
                  content: (
                    <>
                      <button
                        type="button"
                        data-testid={`config-inspect-${key}`}
                        aria-label={message(ADMIN_MSG.CONFIG_INSPECT, [key])}
                        style={{
                          background: "none",
                          border: "none",
                          padding: 0,
                          color: "#0284c7",
                          cursor: "pointer",
                          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                          fontSize: 13,
                          textAlign: "left",
                        }}
                        onClick={() => void inspect(key)}
                        disabled={detailLoading}
                      >
                        {key}
                      </button>
                      {entry.displayName && (
                        <div style={{ color: "#64748b", fontSize: 12 }}>{entry.displayName}</div>
                      )}
                      {entry.readOnly && (
                        <span
                          data-testid={`config-readonly-${key}`}
                          style={{
                            display: "inline-block",
                            marginTop: 2,
                            padding: "1px 8px",
                            borderRadius: 999,
                            border: "1px solid #cbd5e1",
                            background: "#f1f5f9",
                            color: "#475569",
                            fontSize: 11,
                            fontWeight: 600,
                          }}
                        >
                          {message(ADMIN_MSG.CONFIG_READ_ONLY)}
                        </span>
                      )}
                    </>
                  ),
                },
                {
                  style: tdStyle,
                  testId: `config-current-${key}`,
                  content: displayValue(entry, entry.currentValue ?? entry.defaultValue),
                },
                { style: tdStyle, content: entry.category ?? "" },
                { style: tdStyle, content: entry.sourceFile ?? "" },
                { style: tdStyle, content: entry.dataType ?? "" },
                {
                  style: tdStyle,
                  content: (
                    <>
                      <span
                        data-testid={`config-visibility-${key}`}
                        style={{
                          display: "inline-block",
                          padding: "1px 8px",
                          borderRadius: 999,
                          border: "1px solid #cbd5e1",
                          background: entry.visibility === "ADMIN" ? "#fef3c7" : "#e0f2fe",
                          color: "#334155",
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        {visibilityLabel(entry.visibility)}
                      </span>
                    </>
                  ),
                },
                {
                  style: tdStyle,
                  content: (
                    <>
                      <span data-testid={`config-restart-${key}`}>
                        {entry.restartRequired
                          ? message(ADMIN_MSG.CONFIG_RESTART_REQUIRED)
                          : message(ADMIN_MSG.CONFIG_RESTART_NOT_REQUIRED)}
                      </span>
                      {entry.pendingRestart && (
                        <span
                          data-testid={`config-pending-${key}`}
                          style={{ display: "block", color: "#92400e", fontWeight: 600 }}
                        >
                          {message(ADMIN_MSG.CONFIG_PENDING_RESTART)}
                          {pendingRestartDetail(entry) && (
                            <span
                              data-testid={`config-pending-detail-${key}`}
                              style={{ display: "block", fontWeight: 400, fontSize: 12 }}
                            >
                              {pendingRestartDetail(entry)}
                            </span>
                          )}
                        </span>
                      )}
                      {!entry.restartRequired && (
                        <span style={{ display: "block", color: "#64748b", fontSize: 12 }}>
                          {message(ADMIN_MSG.CONFIG_LIVE_RELOAD)}
                        </span>
                      )}
                    </>
                  ),
                },
                { style: tdStyle, content: yesNo(entry.modifiedFromDefault) },
              ],
            };
          })}
        />
      )}

      {selected && (
        <section
          aria-labelledby="config-detail-heading"
          data-testid="config-detail"
          style={{
            marginTop: 16,
            border: "1px solid #e2e8f0",
            borderRadius: 8,
            padding: 12,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <h3 id="config-detail-heading" style={{ margin: 0 }}>
              {message(ADMIN_MSG.CONFIG_DETAIL_TITLE)}: {selected.key}
            </h3>
            <button
              type="button"
              data-testid="config-detail-close"
              style={buttonStyle}
              onClick={() => {
                setSelected(null);
                resetHistory();
              }}
            >
              {message(ADMIN_MSG.CONFIG_DETAIL_CLOSE)}
            </button>
          </div>
          {selected.description && <p style={{ color: "#475569" }}>{selected.description}</p>}
          <dl style={{ display: "grid", gridTemplateColumns: "180px 1fr", gap: "4px 12px" }}>
            <dt>{message(ADMIN_MSG.CONFIG_FIELD_CURRENT)}</dt>
            <dd data-testid="config-detail-current" style={{ margin: 0 }}>
              {displayValue(selected, selected.currentValue)}
            </dd>
            <dt>{message(ADMIN_MSG.CONFIG_FIELD_DEFAULT)}</dt>
            <dd style={{ margin: 0 }}>{displayValue(selected, selected.defaultValue)}</dd>
            <dt>{message(ADMIN_MSG.CONFIG_FIELD_DATATYPE)}</dt>
            <dd style={{ margin: 0 }}>{selected.dataType ?? ""}</dd>
            <dt>{message(ADMIN_MSG.CONFIG_COL_CATEGORY2)}</dt>
            <dd style={{ margin: 0 }}>{selected.category ?? ""}</dd>
            <dt>{message(ADMIN_MSG.CONFIG_COL_SOURCE)}</dt>
            <dd style={{ margin: 0 }}>{selected.sourceFile ?? ""}</dd>
            <dt>{message(ADMIN_MSG.CONFIG_FIELD_VISIBILITY)}</dt>
            <dd data-testid="config-detail-visibility" style={{ margin: 0 }}>
              {visibilityLabel(selected.visibility)}
            </dd>
            <dt>{message(ADMIN_MSG.CONFIG_FIELD_READ_ONLY)}</dt>
            <dd data-testid="config-detail-readonly" style={{ margin: 0 }}>
              {yesNo(selected.readOnly)}
            </dd>
            <dt>{message(ADMIN_MSG.CONFIG_FIELD_SECRET)}</dt>
            <dd data-testid="config-detail-secret" style={{ margin: 0 }}>
              {selected.secret
                ? selected.secretConfigured
                  ? message(ADMIN_MSG.CONFIG_SECRET_CONFIGURED)
                  : message(ADMIN_MSG.CONFIG_SECRET_NOT_CONFIGURED)
                : yesNo(selected.secret)}
            </dd>
            <dt>{message(ADMIN_MSG.CONFIG_COL_RESTART)}</dt>
            <dd style={{ margin: 0 }}>
              {selected.restartRequired
                ? message(ADMIN_MSG.CONFIG_RESTART_REQUIRED)
                : message(ADMIN_MSG.CONFIG_RESTART_NOT_REQUIRED)}
              {selected.pendingRestart && (
                <span
                  data-testid="config-detail-pending"
                  style={{ display: "block", color: "#92400e", fontWeight: 600 }}
                >
                  {message(ADMIN_MSG.CONFIG_PENDING_RESTART)}
                  {pendingRestartDetail(selected) && (
                    <span
                      data-testid="config-detail-pending-detail"
                      style={{ display: "block", fontWeight: 400, fontSize: 12 }}
                    >
                      {pendingRestartDetail(selected)}
                    </span>
                  )}
                </span>
              )}
              {!selected.restartRequired && (
                <span style={{ display: "block", color: "#64748b", fontSize: 12 }}>
                  {message(ADMIN_MSG.CONFIG_LIVE_RELOAD)}
                </span>
              )}
            </dd>
            <dt>{message(ADMIN_MSG.CONFIG_COL_MODIFIED)}</dt>
            <dd style={{ margin: 0 }}>{yesNo(selected.modifiedFromDefault)}</dd>
          </dl>

          {selected.readOnly && (
            <p data-testid="config-readonly-hint" style={{ color: "#92400e", marginTop: 8 }}>
              {message(ADMIN_MSG.CONFIG_READ_ONLY_HINT, [selected.sourceFile ?? ""])}
            </p>
          )}
          <form
            noValidate
            onSubmit={(e) => void saveEdit(e)}
            style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "end", marginTop: 8 }}
          >
            <div>
              <label htmlFor="perc-config-edit-value" style={{ display: "block", fontSize: 12 }}>
                {message(ADMIN_MSG.CONFIG_EDIT_VALUE_LABEL)}
              </label>
              {isListEntry(selected) ? (
                <div data-testid="config-list-editor">
                  {listTokens.length > 0 && (
                    <ul
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 6,
                        listStyle: "none",
                        padding: 0,
                        margin: "0 0 8px",
                      }}
                    >
                      {listTokens.map((token, index) => (
                        <li
                          key={`${index}-${token}`}
                          data-testid={`config-list-token-${index}`}
                          style={chipStyle}
                        >
                          <span>{token}</span>
                          <button
                            type="button"
                            data-testid={`config-list-remove-${index}`}
                            aria-label={message(ADMIN_MSG.CONFIG_LIST_REMOVE_ENTRY, [token])}
                            style={chipRemoveStyle}
                            onClick={() => removeListToken(index)}
                            disabled={selected.readOnly || writeBusy}
                          >
                            {"×"}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input
                      id="perc-config-edit-value"
                      data-testid="config-list-input"
                      style={{ ...inputStyle, minWidth: 260 }}
                      type="text"
                      value={listDraft}
                      onChange={(e) => {
                        setListDraft(e.target.value);
                        if (listError) {
                          setListError(null);
                        }
                      }}
                      onKeyDown={(e) => {
                        // During IME composition Enter confirms the composition, it must
                        // not add the unfinished draft as a chip (#9483 Erlang re-review).
                        // keyCode 229 is the legacy "IME processing" marker some browsers
                        // still report on the confirming keydown.
                        if (e.nativeEvent.isComposing || e.keyCode === 229) {
                          return;
                        }
                        if (e.key === "Enter") {
                          // Enter adds the draft as a chip (#9483) — it must not submit the form.
                          e.preventDefault();
                          addListTokens();
                        } else if (e.key === "Backspace" && listDraft === "" && listTokens.length > 0) {
                          removeListToken(listTokens.length - 1);
                        }
                      }}
                      autoComplete="off"
                      disabled={selected.readOnly || writeBusy}
                    />
                    <button
                      type="button"
                      data-testid="config-list-add-button"
                      style={buttonStyle}
                      onClick={addListTokens}
                      disabled={selected.readOnly || writeBusy}
                    >
                      {message(ADMIN_MSG.CONFIG_LIST_ADD)}
                    </button>
                  </div>
                  <div
                    data-testid="config-list-hint"
                    style={{ color: "#64748b", fontSize: 12, marginTop: 4 }}
                  >
                    {listFormatHint(selected)}
                  </div>
                  {listError && (
                    <p
                      role="alert"
                      data-testid="config-list-error"
                      style={{ color: "#b91c1c", fontSize: 12, marginTop: 4 }}
                    >
                      {listError}
                    </p>
                  )}
                </div>
              ) : isSelectEntry(selected) ? (
                <select
                  id="perc-config-edit-value"
                  data-testid="config-edit-input"
                  style={inputStyle}
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  disabled={selected.readOnly}
                >
                  {selected.allowEmpty === true && (
                    <option value="">{message(ADMIN_MSG.CONFIG_NOT_SET)}</option>
                  )}
                  {selectOptions(selected).map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              ) : (
                <>
                  <input
                    id="perc-config-edit-value"
                    data-testid="config-edit-input"
                    style={{ ...inputStyle, minWidth: 260 }}
                    type={
                      selected.secret ? "password" : isBoundedNumeric(selected) ? "number" : "text"
                    }
                    min={isBoundedNumeric(selected) ? selected.minValue : undefined}
                    max={isBoundedNumeric(selected) ? selected.maxValue : undefined}
                    step={isBoundedNumeric(selected) ? 1 : undefined}
                    inputMode={
                      selected.dataType === "integer" || selected.dataType === "long"
                        ? "numeric"
                        : undefined
                    }
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    placeholder={
                      selected.secret
                        ? message(
                            selected.secretConfigured
                              ? ADMIN_MSG.CONFIG_SECRET_CONFIGURED
                              : ADMIN_MSG.CONFIG_SECRET_NOT_CONFIGURED,
                          )
                        : undefined
                    }
                    autoComplete="off"
                    disabled={selected.readOnly}
                  />
                  {constraintHint(selected) && (
                    <div
                      data-testid="config-constraint-hint"
                      style={{ color: "#64748b", fontSize: 12, marginTop: 4 }}
                    >
                      {constraintHint(selected)}
                    </div>
                  )}
                </>
              )}
              {selected.secret && !selected.readOnly && (
                <div
                  data-testid="config-secret-keep-hint"
                  style={{ color: "#64748b", fontSize: 12, marginTop: 4 }}
                >
                  {message(ADMIN_MSG.CONFIG_SECRET_KEEP_HINT)}
                </div>
              )}
            </div>
            <button
              type="submit"
              data-testid="config-save-button"
              style={buttonStyle}
              disabled={writeBusy || selected.readOnly}
            >
              {saving ? message(ADMIN_MSG.CONFIG_SAVING) : message(ADMIN_MSG.CONFIG_SAVE)}
            </button>
            <button
              type="button"
              data-testid="config-rollback-button"
              style={buttonStyle}
              disabled={writeBusy || selected.readOnly}
              onClick={() => void rollbackEdit()}
            >
              {rollingBack
                ? message(ADMIN_MSG.CONFIG_ROLLING_BACK)
                : message(ADMIN_MSG.CONFIG_ROLLBACK)}
            </button>
            <button
              type="button"
              data-testid="config-reset-button"
              style={buttonStyle}
              disabled={writeBusy || selected.readOnly || selected.modifiedFromDefault !== true}
              onClick={() => void resetEdit()}
            >
              {resetting ? message(ADMIN_MSG.CONFIG_RESETTING) : message(ADMIN_MSG.CONFIG_RESET)}
            </button>
            <button
              type="button"
              data-testid="config-history-button"
              style={buttonStyle}
              disabled={historyLoading || detailLoading || selected.readOnly}
              onClick={toggleHistory}
            >
              {historyLoading
                ? message(ADMIN_MSG.CONFIG_HISTORY_LOADING)
                : message(ADMIN_MSG.CONFIG_HISTORY)}
            </button>
          </form>
          {historyOpen && (
            <div data-testid="config-history-panel" style={{ marginTop: 16 }}>
              <h4 id="config-history-heading" style={{ margin: "0 0 8px" }}>
                {message(ADMIN_MSG.CONFIG_HISTORY)}
              </h4>
              {historyLoading && (
                <p data-testid="config-history-loading" style={{ color: "#475569" }}>
                  {message(ADMIN_MSG.CONFIG_HISTORY_LOADING)}
                </p>
              )}
              {historyError && (
                <p role="alert" data-testid="config-history-error" style={{ color: "#b91c1c" }}>
                  {historyError}
                </p>
              )}
              {!historyLoading && !historyError && historyEntries.length === 0 && (
                <p data-testid="config-history-empty" style={{ color: "#475569" }}>
                  {message(ADMIN_MSG.CONFIG_HISTORY_EMPTY)}
                </p>
              )}
              {!historyLoading && historyEntries.length > 0 && (
                <SimpleCatalogTable
                  tableTestId="config-history-table"
                  tableAriaLabelledBy="config-history-heading"
                  rowTestId="config-history-row"
                  columns={[
                    { label: message(ADMIN_MSG.CONFIG_HISTORY_TIMESTAMP), scope: "col", style: thStyle },
                    { label: message(ADMIN_MSG.CONFIG_HISTORY_BACKUP_ID), scope: "col", style: thStyle },
                    { label: message(ADMIN_MSG.CONFIG_HISTORY_BEFORE), scope: "col", style: thStyle },
                    { label: message(ADMIN_MSG.CONFIG_HISTORY_AFTER), scope: "col", style: thStyle },
                    { label: message(ADMIN_MSG.CONFIG_HISTORY_CHANGED), scope: "col", style: thStyle },
                    { label: "", scope: "col", style: thStyle },
                  ]}
                  rows={historyEntries.map((entry, index): SimpleCatalogRow => {
                    const rowId = entry.backupId ?? `history-${index}`;
                    return {
                      key: rowId,
                      testId: `config-history-row-${rowId}`,
                      cells: [
                        { content: entry.timestamp ?? "", style: tdStyle },
                        { content: entry.backupId ?? "", style: tdStyle },
                        {
                          content: displayValue(selected, entry.currentValue),
                          testId: `config-history-current-${rowId}`,
                          style: tdStyle,
                        },
                        {
                          content: displayValue(selected, entry.backupValue),
                          testId: `config-history-backup-${rowId}`,
                          style: tdStyle,
                        },
                        { content: yesNo(entry.changed), style: tdStyle },
                        {
                          style: tdStyle,
                          content: (
                            <button
                              type="button"
                              data-testid={`config-history-rollback-${rowId}`}
                              style={buttonStyle}
                              disabled={
                                rollingBack ||
                                rollingBackId != null ||
                                saving ||
                                !entry.backupId ||
                                selected.readOnly
                              }
                              onClick={() => void rollbackToBackup(entry)}
                            >
                              {rollingBackId === entry.backupId
                                ? message(ADMIN_MSG.CONFIG_HISTORY_ROLLBACKING)
                                : message(ADMIN_MSG.CONFIG_HISTORY_ROLLBACK)}
                            </button>
                          ),
                        },
                      ],
                    };
                  })}
                />
              )}
            </div>
          )}
          {editError && (
            <p role="alert" data-testid="config-edit-error" style={{ color: "#b91c1c" }}>
              {editError}
            </p>
          )}
          {editSuccess && (
            <p role="status" data-testid="config-edit-success" style={{ color: "#15803d" }}>
              {editSuccess}
            </p>
          )}
        </section>
      )}
    </div>
  );
};
