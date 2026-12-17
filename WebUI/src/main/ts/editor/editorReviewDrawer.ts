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
 * Per-field old-new review drawer for unsaved edits in the React Content
 * Editor host (#7524, parent #4532).
 *
 * <p>Builds on the bulk-revert dirty tracking in {@code editorRevert.ts}
 * (#5889): that module answers "which fields are dirty", this module answers
 * "what changed in each dirty field" so the drawer can list old-new values
 * before save. Binary and image fields are summarized (stored name, staged
 * file name, or cleared) and never dumped: the draft only ever holds file
 * names and staged {@code File} picks, never raw bytes, and this module only
 * reads those names. Unchanged fields are omitted.</p>
 */

import type { EditorHostMode } from "./editorHostUrl";

/** One drawer row: the old and new display values for a dirty field. */
export interface ReviewFieldDiff {
  /** Loaded field name (or staged-binary name absent from the payload). */
  name: string;
  /**
   * Optional pre-rendered row label. Child-table entries (#8300) name the
   * table, row, and changed cell here instead of a scalar field label.
   */
  label?: string;
  /** True for file/image rows: values are summaries, never content. */
  binary: boolean;
  /** Stored value (or stored file summary) before the edit. */
  oldValue: string;
  /** Draft value (or staged-pick summary) after the edit. */
  newValue: string;
}

export interface ReviewDrawerOptions {
  /** Field names rendered as binary summaries (file/image rows). */
  binaryNames?: ReadonlySet<string>;
  /** Schema read-only names: a client edit of those fields is not a change. */
  ignoredNames?: ReadonlySet<string>;
  /** Label for a cleared binary with no stored name. */
  clearedLabel?: string;
  /** Summary template for a staged pick; {@code {0}} is the file name. */
  stagedLabel?: string;
  /** Summary for a stored binary with no recorded name. */
  storedLabel?: string;
}

function fieldAsString(value: unknown): string {
  return value == null ? "" : String(value);
}

/**
 * Display summary for a binary row. The stored payload only carries the file
 * name (or nothing when unset), and a staged pick only carries the chosen
 * {@code File} name — raw bytes are never rendered or compared.
 */
function summarizeBinary(
  storedName: string,
  staged: File | null,
  cleared: boolean,
  options: ReviewDrawerOptions,
): { oldValue: string; newValue: string } {
  const clearedLabel = options.clearedLabel ?? "(removed)";
  const storedLabel = options.storedLabel ?? "(stored file)";
  const stagedTemplate = options.stagedLabel ?? 'Staged file "{0}"';
  const oldValue = storedName !== "" ? storedName : storedLabel;
  if (staged) {
    return {
      oldValue,
      newValue: stagedTemplate.replace("{0}", staged.name),
    };
  }
  if (cleared) {
    return { oldValue, newValue: clearedLabel };
  }
  return { oldValue, newValue: oldValue };
}

/** Draft value for a text row, falling back to the stored value. */
function textCurrentValue(
  draft: Record<string, string>,
  name: string,
  stored: string,
): string {
  return Object.prototype.hasOwnProperty.call(draft, name)
    ? draft[name]
    : stored;
}

/**
 * One loaded row: a binary summary, a text old-new pair, or no entry when
 * the draft still matches the stored value.
 */
function loadedFieldEntry(
  field: { name: string; value?: unknown },
  draft: Record<string, string>,
  staged: File | null,
  cleared: boolean,
  binary: boolean,
  options: ReviewDrawerOptions,
): ReviewFieldDiff | undefined {
  const stored = fieldAsString(field.value);
  if (binary || staged != null || cleared) {
    if (binary && staged == null && !cleared) {
      return undefined;
    }
    return {
      name: field.name,
      binary: true,
      ...summarizeBinary(stored, staged, cleared, options),
    };
  }
  const current = textCurrentValue(draft, field.name, stored);
  if (current === stored) {
    return undefined;
  }
  return {
    name: field.name,
    binary: false,
    oldValue: stored,
    newValue: current,
  };
}

/** Summary entry for a staged binary with no loaded row. */
function stagedOnlyEntry(
  name: string,
  pendingFiles: Record<string, File>,
  pendingClears: Record<string, boolean>,
  options: ReviewDrawerOptions,
): ReviewFieldDiff {
  return {
    name,
    binary: true,
    ...summarizeBinary(
      "",
      pendingFiles[name] ?? null,
      pendingClears[name] === true,
      options,
    ),
  };
}

/** Skip staged names already listed or ignored. */
function isStagedListed(
  name: string,
  seen: ReadonlySet<string>,
  ignoredNames?: ReadonlySet<string>,
): boolean {
  return seen.has(name) || ignoredNames?.has(name) === true;
}

/**
 * Old-new entries for every field with unsaved changes, in loaded-field
 * order with staged binaries that have no loaded row appended. Schema
 * read-only names are ignored, and fields whose draft still matches the
 * stored value are omitted.
 */
export function reviewDrawerEntries(
  saved: ReadonlyArray<{ name: string; value?: unknown }> | undefined,
  draft: Record<string, string>,
  pendingFiles: Record<string, File>,
  pendingClears: Record<string, boolean>,
  options: ReviewDrawerOptions = {},
): ReviewFieldDiff[] {
  const entries: ReviewFieldDiff[] = [];
  const seen = new Set<string>();
  appendLoadedEntries(entries, seen, saved, draft, pendingFiles, pendingClears, options);
  appendStagedOnlyEntries(entries, seen, pendingFiles, pendingClears, options);
  return entries;
}

/** Collect one entry per dirty loaded field, in payload order. */
function appendLoadedEntries(
  entries: ReviewFieldDiff[],
  seen: Set<string>,
  saved: ReadonlyArray<{ name: string; value?: unknown }> | undefined,
  draft: Record<string, string>,
  pendingFiles: Record<string, File>,
  pendingClears: Record<string, boolean>,
  options: ReviewDrawerOptions,
): void {
  if (!saved) {
    return;
  }
  for (const field of saved) {
    if (isStagedListed(field.name, seen, options.ignoredNames)) {
      continue;
    }
    seen.add(field.name);
    const entry = loadedFieldEntry(
      field,
      draft,
      pendingFiles[field.name] ?? null,
      pendingClears[field.name] === true,
      options.binaryNames?.has(field.name) === true,
      options,
    );
    if (entry) {
      entries.push(entry);
    }
  }
}

/**
 * Append staged-binary entries absent from the loaded rows: staged picks
 * first, then clears, each skipped unless it is an active change.
 */
function appendStagedOnlyEntries(
  entries: ReviewFieldDiff[],
  seen: Set<string>,
  pendingFiles: Record<string, File>,
  pendingClears: Record<string, boolean>,
  options: ReviewDrawerOptions,
): void {
  const names = [...Object.keys(pendingFiles), ...Object.keys(pendingClears)];
  for (const name of names) {
    if (isStagedListed(name, seen, options.ignoredNames)) {
      continue;
    }
    seen.add(name);
    if (pendingFiles[name] == null && pendingClears[name] !== true) {
      continue;
    }
    entries.push(stagedOnlyEntry(name, pendingFiles, pendingClears, options));
  }
}

/**
 * Resolve the drawer label for an entry: the row label when the host knows
 * it, otherwise the field name.
 */
export function reviewEntryLabel(
  name: string,
  labels?: Readonly<Record<string, string>>,
): string {
  return labels?.[name] ?? name;
}

/** Draft value that restores one field to its stored value. */
export function revertedDraftValueForField(
  saved: ReadonlyArray<{ name: string; value?: unknown }> | undefined,
  name: string,
): string | undefined {
  if (!saved) {
    return undefined;
  }
  const field = saved.find((entry) => entry.name === name);
  return field ? fieldAsString(field.value) : undefined;
}

/** Staged-binary half of a per-field review revert (#7875). */
export type StagedBinaryRevert =
  | { kind: "pick"; nextFiles: Record<string, File> }
  | { kind: "clear"; nextClears: Record<string, boolean> }
  | { kind: "none" };

/**
 * Drop the staged binary state for one field without touching host state.
 * A staged pick wins over a staged clear (a field never holds both — the
 * file widget replaces the clear on pick), so the pick branch runs first.
 */
export function takeStagedBinaryRevert(
  pendingFiles: Record<string, File>,
  pendingClears: Record<string, boolean>,
  name: string,
): StagedBinaryRevert {
  if (pendingFiles[name] != null) {
    const nextFiles = { ...pendingFiles };
    delete nextFiles[name];
    return { kind: "pick", nextFiles };
  }
  if (pendingClears[name] === true) {
    const nextClears = { ...pendingClears };
    delete nextClears[name];
    return { kind: "clear", nextClears };
  }
  return { kind: "none" };
}

/**
 * Field-error map with one reverted field removed. Returns the input map
 * untouched when the field has no entry, so callers keep referential
 * stability for the no-op path.
 */
export function errorsWithoutField(
  prev: Record<string, string>,
  name: string,
): Record<string, string> {
  if (!(name in prev)) {
    return prev;
  }
  const next = { ...prev };
  delete next[name];
  return next;
}

/** Drawer visibility: edit mode with unsaved changes. */
export function canReviewFromEditor(
  mode: EditorHostMode,
  dirty: boolean,
): boolean {
  return mode === "edit" && dirty;
}
