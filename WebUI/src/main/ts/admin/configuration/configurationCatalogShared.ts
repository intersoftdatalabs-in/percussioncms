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

import React from "react";
import {
  CONFIG_CATALOG_AUDIT_ACTION_CLEAR,
  CONFIG_CATALOG_AUDIT_ACTION_CLEAR_SECRET,
  CONFIG_CATALOG_AUDIT_ACTION_IMPORT,
  CONFIG_CATALOG_AUDIT_ACTION_RESET,
  CONFIG_CATALOG_AUDIT_ACTION_ROLLBACK,
  CONFIG_CATALOG_AUDIT_ACTION_UPDATE,
  CONFIG_CATALOG_MASKED_VALUE,
  type ConfigurationCatalogEntry,
} from "../../api/configcatalog";
import { message } from "../../i18n/message";
import { ADMIN_MSG } from "../messages";

/**
 * Shared constants, pure helpers, and inline styles for the Admin Configuration Catalog
 * (#9029). Extracted from `ConfigurationCatalogSection.tsx` so the section and its focused
 * subcomponents share one definition of the catalog's formatting/validation rules.
 */

/**
 * Category and source-file filter options are server-driven (#9482): fetched from
 * {@code GET /services/configcatalog/facets} so adding a catalog category or discovered
 * source file on the backend automatically appears here with no TypeScript list edit.
 * When the facets request is unavailable, the options fall back to the distinct values
 * present in the rows the server returned.
 */

export const VISIBILITY_OPTIONS = ["", "ADMIN", "DEVELOPER"] as const;

/** Distinct sorted non-blank option values (fallback when facets are unavailable). */
export function distinctSorted(values: Array<string | undefined>): string[] {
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
export type AccessFilter = "all" | "writable" | "readonly";

/** Audit history page size (#9190): matches a compact drawer page; server clamps its own limit. */
export const AUDIT_PAGE_SIZE = 25;

/**
 * Browse-table sorting (#9654): client-side over the already-filtered entry list, so the
 * `GET /rest/configcatalog` JSON-array contract (and filtered-export parity, #9558) is
 * untouched. Only the sortable columns from the issue scope are listed; the Current-value
 * column stays unsorted.
 */
export type CatalogSortColumn =
  | "key"
  | "category"
  | "sourceFile"
  | "dataType"
  | "visibility"
  | "restartRequired"
  | "modifiedFromDefault";

export type CatalogSortDirection = "ascending" | "descending";

/** Page-size choices offered by the browse table (#9654); `all` shows every filtered row. */
export const CATALOG_PAGE_SIZE_OPTIONS = [25, 50, 100, "all"] as const;
export type CatalogPageSize = (typeof CATALOG_PAGE_SIZE_OPTIONS)[number];

/** Default browse-table page size (#9654). */
export const CATALOG_DEFAULT_PAGE_SIZE: CatalogPageSize = 25;

function compareCatalogStrings(a: string | undefined, b: string | undefined): number {
  return (a ?? "").localeCompare(b ?? "", undefined, {
    sensitivity: "base",
    numeric: true,
  });
}

function compareCatalogBooleans(a: boolean | undefined, b: boolean | undefined): number {
  return Number(a === true) - Number(b === true);
}

/**
 * Compare two entries for one sortable column (#9654). String columns compare their
 * displayed text case-insensitively (visibility via its localized label); boolean columns
 * order false before true, which also matches their displayed No/Yes and
 * No-restart/Restart-required order. Absent values sort as empty/false.
 */
export function compareCatalogEntries(
  a: ConfigurationCatalogEntry,
  b: ConfigurationCatalogEntry,
  column: CatalogSortColumn,
): number {
  switch (column) {
    case "key":
      return compareCatalogStrings(a.key, b.key);
    case "category":
      return compareCatalogStrings(a.category, b.category);
    case "sourceFile":
      return compareCatalogStrings(a.sourceFile, b.sourceFile);
    case "dataType":
      return compareCatalogStrings(a.dataType, b.dataType);
    case "visibility":
      return compareCatalogStrings(visibilityLabel(a.visibility), visibilityLabel(b.visibility));
    case "restartRequired":
      return compareCatalogBooleans(a.restartRequired, b.restartRequired);
    case "modifiedFromDefault":
      return compareCatalogBooleans(a.modifiedFromDefault, b.modifiedFromDefault);
  }
}

/**
 * Stable-sorted copy of the entries (#9654): a null column preserves the server order;
 * ties keep their relative filtered order in both directions (the comparator result is
 * negated for descending, never the array reversed).
 */
export function sortCatalogEntries(
  entries: ConfigurationCatalogEntry[],
  column: CatalogSortColumn | null,
  direction: CatalogSortDirection,
): ConfigurationCatalogEntry[] {
  if (column == null) {
    return [...entries];
  }
  const factor = direction === "descending" ? -1 : 1;
  return [...entries].sort(
    (a, b) => factor * compareCatalogEntries(a, b, column),
  );
}

/**
 * Snapshot of the audit filters that produced the currently displayed page.
 * Draft filter edits (the input values) only become the applied filters when
 * the admin submits the audit form (Apply); pagination always replays this
 * snapshot so an unapplied edit can never be sent with the previous page's
 * offset (#9215, Erlang/Codex P2).
 */
export interface AuditFilterSnapshot {
  key: string;
  actor: string;
  sourceFile: string;
  action: string;
  since: string;
  until: string;
}

export const EMPTY_AUDIT_FILTERS: AuditFilterSnapshot = {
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
export const AUDIT_ACTION_OPTIONS = [
  CONFIG_CATALOG_AUDIT_ACTION_UPDATE,
  CONFIG_CATALOG_AUDIT_ACTION_IMPORT,
  CONFIG_CATALOG_AUDIT_ACTION_ROLLBACK,
  CONFIG_CATALOG_AUDIT_ACTION_RESET,
  CONFIG_CATALOG_AUDIT_ACTION_CLEAR,
  CONFIG_CATALOG_AUDIT_ACTION_CLEAR_SECRET,
] as const;

/** Human label for a visibility value; unknown/absent values render as-is (or "Not set"). */
export function visibilityLabel(visibility: string | undefined): string {
  if (visibility === "ADMIN") {
    return message(ADMIN_MSG.CONFIG_VISIBILITY_ADMIN);
  }
  if (visibility === "DEVELOPER") {
    return message(ADMIN_MSG.CONFIG_VISIBILITY_DEVELOPER);
  }
  return visibility ?? message(ADMIN_MSG.CONFIG_NOT_SET);
}

/** Display value for a cell/detail field: secrets only ever show the mask or "Not set". */
export function displayValue(
  entry: ConfigurationCatalogEntry,
  value: string | undefined,
): string {
  if (entry.secret) {
    return value ? CONFIG_CATALOG_MASKED_VALUE : message(ADMIN_MSG.CONFIG_NOT_SET);
  }
  return value ?? message(ADMIN_MSG.CONFIG_NOT_SET);
}

export function yesNo(value: boolean | undefined): string {
  return value ? message(ADMIN_MSG.CONFIG_YES) : message(ADMIN_MSG.CONFIG_NO);
}

/**
 * Durable pending-restart actor/timestamp detail (#9189): server entries edited for a restart
 * carry changedBy/changedAt/restartRequiredSince (actor + ISO instant only — never a value).
 * Returns the localized detail sentence, the single available datum, or null when the server
 * sent no metadata (older payloads).
 */
export function pendingRestartDetail(entry: ConfigurationCatalogEntry): string | null {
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
export function booleanOptions(entry: ConfigurationCatalogEntry): string[] {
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
export function isSelectEntry(entry: ConfigurationCatalogEntry): boolean {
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
export function selectOptions(entry: ConfigurationCatalogEntry): string[] {
  if (entry.allowedValues && entry.allowedValues.length > 0) {
    return entry.allowedValues;
  }
  return booleanOptions(entry);
}

/** True when the entry is a bounded numeric key rendered as `<input type="number">` (#9397). */
export function isBoundedNumeric(entry: ConfigurationCatalogEntry): boolean {
  const numeric = entry.dataType === "integer" || entry.dataType === "long";
  return numeric && !entry.secret && (entry.minValue != null || entry.maxValue != null);
}

/** Localized inline constraint hint for a bounded numeric key (#9397); null when unconstrained. */
export function constraintHint(entry: ConfigurationCatalogEntry): string | null {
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
export function numericConstraintError(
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
export function isListEntry(entry: ConfigurationCatalogEntry): boolean {
  return entry.dataType === "list" && !entry.secret;
}

/** Parse a comma-separated list value into chips: trim each entry, drop blank segments (#9483). */
export function parseListValue(value: string): string[] {
  if (!value) {
    return [];
  }
  return value
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token !== "");
}

/** Serialize chips back to the comma-separated form the REST API expects (#9483). */
export function serializeListValue(tokens: string[]): string {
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
export function isCaseSensitiveListEntry(entry: ConfigurationCatalogEntry): boolean {
  return (entry.key ?? "").toLowerCase() === "nocachetemplates";
}

/**
 * Validate candidate new entries against the current chips (#9483): blank entries and duplicates
 * are rejected with a localized inline error before anything is added. Duplicate comparison is
 * case-insensitive except for keys the server matches case-sensitively (see
 * {@link isCaseSensitiveListEntry}). Returns null when every candidate may be added.
 */
export function newListTokenError(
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
export function listFormatHint(entry: ConfigurationCatalogEntry): string {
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
export function initialEditValue(entry: ConfigurationCatalogEntry): string {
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
 * Collect the per-key concurrency tokens echoed by a dry-run preview (#9905) into the
 * {@code expectedTokens} map an apply sends back. Only rows with a key and a token are included;
 * when {@code keys} is supplied only those keys are kept (selective import apply). Returns
 * {@code undefined} when no token is available, so legacy payloads send nothing and keep the
 * unconditional apply.
 */
export function concurrencyTokensByKey(
  rows: ReadonlyArray<{ key?: string; concurrencyToken?: string }> | null | undefined,
  keys?: ReadonlyArray<string>,
): Record<string, string> | undefined {
  const wanted = keys ? new Set(keys) : null;
  const tokens: Record<string, string> = {};
  for (const row of rows ?? []) {
    if (!row?.key || !row.concurrencyToken) {
      continue;
    }
    if (wanted && !wanted.has(row.key)) {
      continue;
    }
    tokens[row.key] = row.concurrencyToken;
  }
  return Object.keys(tokens).length > 0 ? tokens : undefined;
}

export const inputStyle: React.CSSProperties = {
  padding: "6px 10px",
  border: "1px solid #cbd5e1",
  borderRadius: 6,
  fontSize: 13,
};

export const chipStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "4px 6px 4px 10px",
  border: "1px solid #cbd5e1",
  borderRadius: 999,
  background: "#f1f5f9",
  fontSize: 13,
};

export const chipRemoveStyle: React.CSSProperties = {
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

export const buttonStyle: React.CSSProperties = {
  padding: "6px 14px",
  border: "1px solid #cbd5e1",
  borderRadius: 6,
  background: "#f8fafc",
  cursor: "pointer",
  fontSize: 13,
};

export const thStyle: React.CSSProperties = {
  textAlign: "left",
  padding: "6px 8px",
  borderBottom: "2px solid #e2e8f0",
  fontSize: 12,
  color: "#475569",
};

export const tdStyle: React.CSSProperties = {
  padding: "6px 8px",
  borderBottom: "1px solid #f1f5f9",
  fontSize: 13,
  verticalAlign: "top",
};
