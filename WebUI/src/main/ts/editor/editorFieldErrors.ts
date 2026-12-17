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

/**
 * Client-side required-field checks and mapping of save HTTP 400 bodies onto
 * named EditorHost rows. Pure so Vitest can cover without mounting the host.
 */

import {
  formatApiError,
  isApiError,
  isSessionRedirectError,
} from "../api/client";
import type { EditorWidgetKind } from "./controlKinds";
import { isInvalidEditorDate, type EditorDateKind } from "./dateField";
import { tableFieldIsEmpty } from "./tableField";

export interface EditorRequiredRow {
  name: string;
  kind: EditorWidgetKind;
  required: boolean;
  value: string;
}

export interface MappedSaveFieldErrors {
  fieldErrors: Record<string, string>;
  banner: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function unwrapErrorRoot(body: unknown): Record<string, unknown> | null {
  const root = asRecord(body);
  if (!root) {
    return null;
  }
  return (
    asRecord(root.Error) ??
    asRecord(root.error) ??
    asRecord(root.RestError) ??
    asRecord(root.restError) ??
    root
  );
}

export function isEmptyEditorFieldValue(
  kind: EditorWidgetKind,
  value: string,
  pendingFile?: File | null,
  pendingClear?: boolean,
): boolean {
  if ((kind === "file" || kind === "image") && pendingClear && !pendingFile) {
    return true;
  }
  if (kind === "file" || kind === "image") {
    return !pendingFile && !(value ?? "").trim();
  }
  if (kind === "table") {
    return tableFieldIsEmpty(value);
  }
  return !(value ?? "").trim();
}

export function collectRequiredFieldErrors(
  rows: readonly EditorRequiredRow[],
  pendingFiles: Record<string, File>,
  requiredMessage: string,
  pendingClears?: Readonly<Record<string, boolean>>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of rows) {
    if (!row.required) {
      continue;
    }
    if (
      isEmptyEditorFieldValue(
        row.kind,
        row.value,
        pendingFiles[row.name],
        pendingClears?.[row.name] === true,
      )
    ) {
      out[row.name] = requiredMessage;
    }
  }
  return out;
}

/** First row (form order) that has a non-empty field error, or null. */
export function firstInvalidEditorFieldName(
  fieldNamesInOrder: readonly string[],
  errors: Record<string, string>,
): string | null {
  for (const name of fieldNamesInOrder) {
    const text = errors[name];
    if (typeof text === "string" && text.length > 0) {
      return name;
    }
  }
  return null;
}

const FOCUSABLE_IN_ROW =
  "input:not([type='hidden']):not([disabled]), textarea:not([disabled]), select:not([disabled])";

/**
 * Rich-text (TipTap/ProseMirror) rows render a contenteditable host instead
 * of a labelable control, so the input-first selector above never matches.
 * Toolbar chrome is deliberately excluded from the row fallback: the style
 * <select> must not win over the editable body.
 */
const EDITABLE_IN_ROW = '[contenteditable="true"]';

function isFieldTarget(el: Element | null): el is HTMLElement {
  return (
    el instanceof HTMLElement &&
    (el.matches(FOCUSABLE_IN_ROW) || el.matches(EDITABLE_IN_ROW))
  );
}

function cssAttrEscape(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/**
 * Focus the first editable control in the named editor row and scroll it into view.
 * The field's own control (`editor-field-<name>`) wins when it is itself
 * focusable — inline inputs/selects and the rich-text editable body carry that
 * testid, while toolbar chrome (style <select>, formatting buttons) does not.
 * Otherwise the first labelable control in the row wins, then the rich-text
 * contenteditable host (#6474). Returns false when the row is not in the
 * document (caller may retry after paint).
 */
export function focusInvalidEditorField(fieldName: string): boolean {
  if (typeof document === "undefined" || !fieldName) {
    return false;
  }
  const row = document.querySelector(
    `[data-testid="editor-field-row-${cssAttrEscape(fieldName)}"]`,
  );
  if (!(row instanceof HTMLElement)) {
    return false;
  }
  const own = document.querySelector(
    `[data-testid="editor-field-${cssAttrEscape(fieldName)}"]`,
  );
  const found =
    (isFieldTarget(own) ? own : null) ??
    row.querySelector(FOCUSABLE_IN_ROW) ??
    row.querySelector(EDITABLE_IN_ROW);
  const target = found instanceof HTMLElement ? found : row;
  target.focus();
  if (typeof target.scrollIntoView === "function") {
    target.scrollIntoView({ block: "nearest" });
  }
  return true;
}

function isDateKind(kind: EditorWidgetKind): kind is EditorDateKind {
  return kind === "date" || kind === "datetime";
}

export function collectInvalidDateFieldErrors(
  rows: readonly EditorRequiredRow[],
  invalidMessage: string,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of rows) {
    if (!isDateKind(row.kind)) {
      continue;
    }
    if (isInvalidEditorDate(row.kind, row.value)) {
      out[row.name] = invalidMessage;
    }
  }
  return out;
}

function knownNameSet(names: readonly string[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const name of names) {
    const trimmed = name.trim();
    if (trimmed) {
      map.set(trimmed.toLowerCase(), trimmed);
    }
  }
  return map;
}

function matchKnownField(
  raw: unknown,
  known: Map<string, string>,
): string | undefined {
  if (typeof raw !== "string" && typeof raw !== "number") {
    return undefined;
  }
  const key = String(raw).trim().toLowerCase();
  return known.get(key);
}

function fieldFromExplicitKeys(
  rec: Record<string, unknown>,
  known: Map<string, string>,
): string | undefined {
  for (const key of ["field", "fieldName", "name", "property", "path"]) {
    const hit = matchKnownField(rec[key], known);
    if (hit) {
      return hit;
    }
  }
  return undefined;
}

function fieldFromErrorData(
  errorData: unknown,
  known: Map<string, string>,
): string | undefined {
  const direct = matchKnownField(errorData, known);
  if (direct) {
    return direct;
  }
  const rec = asRecord(errorData);
  if (!rec) {
    return undefined;
  }
  return fieldFromExplicitKeys(rec, known) ?? matchKnownField(rec.errorData, known);
}

function collectMapEntries(
  rec: Record<string, unknown>,
  known: Map<string, string>,
  fallbackMessage: string,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(rec)) {
    const field = known.get(key.trim().toLowerCase());
    if (!field) {
      continue;
    }
    const text =
      typeof value === "string" && value.trim()
        ? value.trim()
        : fallbackMessage;
    out[field] = text;
  }
  return out;
}

function collectListEntries(
  list: unknown[],
  known: Map<string, string>,
  fallbackMessage: string,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const item of list) {
    const rec = asRecord(item);
    if (!rec) {
      const named = matchKnownField(item, known);
      if (named) {
        out[named] = fallbackMessage;
      }
      continue;
    }
    const field = fieldFromExplicitKeys(rec, known);
    if (!field) {
      continue;
    }
    const text =
      (typeof rec.message === "string" && rec.message.trim()
        ? rec.message.trim()
        : undefined) ??
      (typeof rec.defaultMessage === "string" && rec.defaultMessage.trim()
        ? rec.defaultMessage.trim()
        : undefined) ??
      fallbackMessage;
    out[field] = text;
  }
  return out;
}

function fieldsFromMessage(
  text: string,
  known: Map<string, string>,
): string[] {
  const hits: string[] = [];
  const quoted = [...text.matchAll(/['"`]([A-Za-z][A-Za-z0-9_]*)['"`]/g)];
  for (const match of quoted) {
    const field = known.get((match[1] ?? "").toLowerCase());
    if (field && !hits.includes(field)) {
      hits.push(field);
    }
  }
  if (hits.length > 0) {
    return hits;
  }
  for (const [lower, name] of known) {
    if (lower.length < 3) {
      continue;
    }
    const re = new RegExp(`(?:^|[^A-Za-z0-9_])${lower}(?:$|[^A-Za-z0-9_])`, "i");
    if (re.test(text) && !hits.includes(name)) {
      hits.push(name);
    }
  }
  return hits;
}

/**
 * Map a thrown save error onto named fields when the 400 (or other) body
 * names a known field. Unnamed failures stay on the banner only.
 */
export function mapSaveApiErrorToFieldErrors(
  err: unknown,
  knownFieldNames: readonly string[],
  fallbackMessage: string,
): MappedSaveFieldErrors {
  if (isSessionRedirectError(err)) {
    return { fieldErrors: {}, banner: "" };
  }
  const known = knownNameSet(knownFieldNames);
  const banner = formatApiError(err, fallbackMessage);
  const body = isApiError(err) ? err.body : undefined;
  const root = unwrapErrorRoot(body);
  const fieldErrors: Record<string, string> = {};

  if (root) {
    const named =
      fieldFromExplicitKeys(root, known) ?? fieldFromErrorData(root.errorData, known);
    if (named) {
      fieldErrors[named] = banner || fallbackMessage;
    }
    for (const mapKey of ["fieldErrors", "errors", "Fields", "fields"]) {
      const bag = root[mapKey];
      const rec = asRecord(bag);
      if (rec) {
        Object.assign(fieldErrors, collectMapEntries(rec, known, fallbackMessage));
      } else if (Array.isArray(bag)) {
        Object.assign(fieldErrors, collectListEntries(bag, known, fallbackMessage));
      }
    }
    const dataRec = asRecord(root.errorData);
    if (dataRec) {
      Object.assign(fieldErrors, collectMapEntries(dataRec, known, fallbackMessage));
      if (Array.isArray(dataRec.errors)) {
        Object.assign(
          fieldErrors,
          collectListEntries(dataRec.errors, known, fallbackMessage),
        );
      }
    }
  }

  if (Object.keys(fieldErrors).length === 0 && banner) {
    const fromText = fieldsFromMessage(banner, known);
    if (fromText.length === 1) {
      fieldErrors[fromText[0]] = banner;
    }
  }

  return { fieldErrors, banner };
}

export interface EditorFieldErrorSummaryEntry {
  name: string;
  label: string;
  message: string;
}

/**
 * Stable DOM id for the inline error text of an editor field row. The
 * invalid control points at it with {@code aria-describedby} so screen
 * readers announce the message as the field's description (#6933); the
 * summary jump-to-field focus logic keys off the same row testids.
 */
export function editorFieldErrorId(fieldName: string): string {
  return `editor-field-error-${fieldName}`;
}

/**
 * Stable DOM id for a row's visible label text (#8170). Grouped choice rows
 * (radio / checkbox) render in a {@code div} wrapper instead of the implicit
 * row {@code label} (a label must not wrap several inputs), so the group
 * names itself with {@code aria-labelledby} pointing here.
 */
export function editorFieldLabelId(fieldName: string): string {
  return `editor-field-label-${fieldName}`;
}

/**
 * Per-field error anchor persistence across reload (#7842, parent #4532).
 *
 * <p>When a save is blocked with named field errors, the host writes the
 * error map to tab-scoped {@code sessionStorage} keyed by content id. After
 * a browser reload the load effect reads the entry back so the same summary
 * entries (the deep-linkable per-field anchors) re-render and focus returns
 * to the first invalid field — without any server round-trip and without
 * putting anything in the URL (server deep links stay query-only, never a
 * {@code #} fragment). A successful save, a revert, an autosave restore, a
 * revision restore, or editing the field drops the stored entry, so stale
 * anchors can never outlive the draft they describe.</p>
 */

/** Storage key prefix for persisted per-field save errors, one entry per open item. */
export const FIELD_ERROR_ANCHOR_STORAGE_PREFIX = "perc-editor-fielderrors";

/** Stored anchor payload version; a mismatch reads as absent. */
export const FIELD_ERROR_ANCHORS_VERSION = 1;

/** Minimal storage seam so tests can pass a fake (defaults to sessionStorage). */
export interface FieldErrorAnchorStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PersistedEditorFieldErrors {
  version: number;
  contentId: string;
  /** ISO timestamp of the save-blocked write. */
  savedAt: string;
  errors: Record<string, string>;
}

/** Storage key for one open item. Content ids are numeric (see editorHostUrl). */
export function editorFieldErrorAnchorsKey(contentId: string): string {
  return `${FIELD_ERROR_ANCHOR_STORAGE_PREFIX}-${contentId}`;
}

/** Tab-scoped anchor storage; null outside a browser (SSR, Vitest without DOM). */
export function browserFieldErrorAnchorStorage(): FieldErrorAnchorStorage | null {
  try {
    if (typeof sessionStorage === "undefined") {
      return null;
    }
    return sessionStorage;
  } catch {
    // Blocked storage (e.g. denied cookies) can throw on access; the
    // in-memory summary already covers this tab lifetime.
    return null;
  }
}

function isAnchorRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Read the persisted field errors for {@code contentId}. Corrupt JSON, a
 * version mismatch, or a foreign content id reads as absent — never throws.
 * Entries with empty messages are dropped; a fully empty map reads as absent.
 */
export function readPersistedEditorFieldErrors(
  storage: FieldErrorAnchorStorage | null | undefined,
  contentId: string,
): Record<string, string> | null {
  if (!storage) {
    return null;
  }
  let raw: string | null = null;
  try {
    raw = storage.getItem(editorFieldErrorAnchorsKey(contentId));
  } catch {
    return null;
  }
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isAnchorRecord(parsed)) {
      return null;
    }
    if (parsed["version"] !== FIELD_ERROR_ANCHORS_VERSION) {
      return null;
    }
    if (parsed["contentId"] !== contentId) {
      return null;
    }
    if (!isAnchorRecord(parsed["errors"])) {
      return null;
    }
    const errors: Record<string, string> = {};
    for (const [name, value] of Object.entries(parsed["errors"])) {
      if (typeof value === "string" && value.length > 0) {
        errors[name] = value;
      }
    }
    return Object.keys(errors).length > 0 ? errors : null;
  } catch {
    return null;
  }
}

/**
 * Persist the named field errors for {@code contentId}. An empty map
 * removes the entry instead so a clean form never leaves an anchor behind.
 * Storage failures (quota, blocked access) are swallowed — the in-memory
 * summary already shows the errors for this tab lifetime.
 */
export function writePersistedEditorFieldErrors(
  storage: FieldErrorAnchorStorage | null | undefined,
  contentId: string,
  errors: Record<string, string>,
): void {
  if (!storage) {
    return;
  }
  const key = editorFieldErrorAnchorsKey(contentId);
  try {
    if (Object.keys(errors).length === 0) {
      storage.removeItem(key);
      return;
    }
    const payload: PersistedEditorFieldErrors = {
      version: FIELD_ERROR_ANCHORS_VERSION,
      contentId,
      savedAt: new Date().toISOString(),
      errors: { ...errors },
    };
    storage.setItem(key, JSON.stringify(payload));
  } catch {
    // Tab-lifetime errors already render; persistence is best-effort.
  }
}

/** Drop the persisted anchors for {@code contentId}. Never throws. */
export function clearPersistedEditorFieldErrors(
  storage: FieldErrorAnchorStorage | null | undefined,
  contentId: string,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(editorFieldErrorAnchorsKey(contentId));
  } catch {
    // Best-effort only.
  }
}

/**
 * Drop one field's persisted anchor ({@code contentId} entry rewritten
 * without {@code name}). Never throws; a missing entry is a no-op.
 */
export function dropPersistedEditorFieldError(
  storage: FieldErrorAnchorStorage | null | undefined,
  contentId: string,
  name: string,
): void {
  const errors = readPersistedEditorFieldErrors(storage, contentId);
  if (!errors || !(name in errors)) {
    return;
  }
  const next = { ...errors };
  delete next[name];
  writePersistedEditorFieldErrors(storage, contentId, next);
}

/**
 * Drop every persisted anchor whose key starts with {@code prefix}
 * ({@code contentId} entry rewritten without the matching keys). Used for
 * child-table cell errors (`child:<table>:…`, #8300), which clear as a
 * whole table when rows move or cells change. Never throws; a missing
 * entry or an empty prefix is a no-op.
 */
export function dropPersistedEditorFieldErrorsByPrefix(
  storage: FieldErrorAnchorStorage | null | undefined,
  contentId: string,
  prefix: string,
): void {
  if (!prefix) {
    return;
  }
  const errors = readPersistedEditorFieldErrors(storage, contentId);
  if (!errors) {
    return;
  }
  let touched = false;
  const next = { ...errors };
  for (const key of Object.keys(next)) {
    if (key.startsWith(prefix)) {
      delete next[key];
      touched = true;
    }
  }
  if (!touched) {
    return;
  }
  writePersistedEditorFieldErrors(storage, contentId, next);
}

/**
 * Ordered entries for the save-blocked error summary region. Form order;
 * only fields with a non-empty error. Labels fall back to the field name so
 * the summary never renders a blank entry.
 */
export function collectFieldErrorSummaryEntries(
  fieldNamesInOrder: readonly string[],
  errors: Record<string, string>,
  labels: Readonly<Record<string, string>>,
): EditorFieldErrorSummaryEntry[] {
  const entries: EditorFieldErrorSummaryEntry[] = [];
  for (const name of fieldNamesInOrder) {
    const text = errors[name];
    if (typeof text !== "string" || text.length === 0) {
      continue;
    }
    const label = labels[name]?.trim() ? labels[name].trim() : name;
    entries.push({ name, label, message: text });
  }
  return entries;
}
