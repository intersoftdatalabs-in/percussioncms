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
 * Unsaved-changes review entries for the Active Assembly host (#9404,
 * parent #8960).
 *
 * <p>The Content Editor review drawer ({@code editor/editorReviewDrawer.ts},
 * #7524) diffs a React draft against the loaded payload. Assembly edits
 * instead live on painted overlay nodes, so the "old" side is the
 * post-paint baseline snapshot the host already keeps for dirty tracking
 * ({@code fieldBaselineRef}, keyed by {@code contentId\nname}) and the
 * "new" side is the visible overlay edits plus the page-metadata panel
 * draft — the same two sources {@code syncSessionDraft} folds into the
 * unified dirty session. This module only merges those sources into
 * drawer rows; it never touches the DOM, so Vitest can pin the merge
 * (owner keying, changed-over-unchanged precedence, unchanged filtering)
 * without mounting the host.</p>
 *
 * <p>Same-named fields owned by different items (page vs. snippet) stay
 * separate rows: the entry key is the owner-keyed overlay identity, so a
 * per-field revert can restore exactly one owner's painted value via an
 * owner-keyed draft apply instead of guessing by bare field name.</p>
 */

import type { ReviewFieldDiff } from "../editor/editorReviewDrawer";
import {
  overlayEditKey,
  type OverlayField,
  type OverlayFieldEdit,
} from "./overlayFields";

/**
 * One review-drawer row for Assembly: the shared {@link ReviewFieldDiff}
 * shape (name/label/old/new) plus the owner-keyed identity a revert needs.
 */
export interface AssemblyReviewEntry extends ReviewFieldDiff {
  /** Owner-keyed identity ({@code contentId\nname}) for revert application. */
  key: string;
  /** Owning item content id recorded on the painted node / metadata row. */
  contentId: string;
  /**
   * True when {@link AssemblyReviewEntry.oldValue} comes from the baseline
   * snapshot or the owner's stored field value. False only when a changed
   * edit has no baseline entry and is not owner-known (the snapshot race
   * {@code changedOverlayEdits} already treats as changed). At revert time
   * {@link resolveAssemblyRevertValue} may still fall back to the stored
   * overlay value for the <em>owner's own</em> row only; a non-owner
   * unknown-old row has no safe restore value and must never take the
   * page owner's same-named stored value.
   */
  oldKnown: boolean;
}

/** Stored field row used only to label entries and seed owner old values. */
export interface AssemblyReviewStoredField {
  readonly name: string;
  readonly label?: string;
  readonly value: string;
}

/** Inputs for {@link buildAssemblyReviewEntries}. */
export interface AssemblyReviewEntriesInput {
  /** Post-paint baseline snapshot, keyed by {@code contentId\nname}. */
  readonly baseline: ReadonlyMap<string, string>;
  /** Visible painted-overlay edits (preview document, then field bar). */
  readonly visibleEdits: readonly OverlayFieldEdit[];
  /** Page-metadata panel draft edits (same unified session). */
  readonly metadataEdits: readonly OverlayFieldEdit[];
  /** Owner overlay fields carrying labels and stored values. */
  readonly overlayFields: readonly Pick<OverlayField, "name" | "label" | "value">[];
  /** Metadata panel rows carrying labels and stored values. */
  readonly metadataRows?: readonly AssemblyReviewStoredField[];
  /** Page owner content id; stored fallbacks apply only to its own rows. */
  readonly ownerId: string;
}

/**
 * Stable, selector-safe suffix for one entry's {@code data-testid}s.
 * The owner id keeps same-named page/snippet rows apart; any character
 * outside the test-id safe set is collapsed to {@code -} so field names
 * with unusual characters cannot break selectors.
 */
export function assemblyReviewTestIdKey(
  entry: Pick<AssemblyReviewEntry, "contentId" | "name">,
): string {
  return `${entry.contentId}-${entry.name}`.replace(/[^A-Za-z0-9_-]+/g, "-");
}

/** Stored value for an owner row from the metadata rows, then overlay fields. */
function storedFallback(
  name: string,
  metadataByName: ReadonlyMap<string, AssemblyReviewStoredField>,
  overlayByName: ReadonlyMap<string, AssemblyReviewStoredField>,
): string | undefined {
  return metadataByName.get(name)?.value ?? overlayByName.get(name)?.value;
}

/** Display label for a row: metadata label first, then overlay, then name. */
function labelFor(
  name: string,
  metadataByName: ReadonlyMap<string, AssemblyReviewStoredField>,
  overlayByName: ReadonlyMap<string, AssemblyReviewStoredField>,
): string {
  return (
    metadataByName.get(name)?.label ??
    overlayByName.get(name)?.label ??
    name
  );
}

/**
 * Merge visible and metadata edits into review rows, in first-change
 * order. Later sources win for the new value (field-bar edits already win
 * inside {@code visibleEdits}; metadata edits append after, mirroring
 * {@code syncSessionDraft}), while the row keeps its first-seen position,
 * matching the dirty-badge ordering — with one precedence rule: a changed
 * occurrence is never overwritten by a later unchanged occurrence of the
 * same key. Divergent duplicates are routine (an inline preview edit does
 * not mirror into the field bar, so {@code visibleEdits} can carry
 * [changed iframe occurrence, unchanged bar occurrence]); pure
 * later-wins would drop a change the save path persists. Rows whose new
 * value equals the old value are omitted; rows with no known old value
 * stay listed (changed, with {@code oldKnown: false}) so the author still
 * sees the change. A per-field revert of a non-owner unknown-old row is
 * refused with an announced reason (no safe restore value — see
 * {@link resolveAssemblyRevertValue}); bulk Cancel remains the path
 * that repaints every overlay field.
 */
export function buildAssemblyReviewEntries(
  input: AssemblyReviewEntriesInput,
): AssemblyReviewEntry[] {
  const metadataByName = new Map(
    (input.metadataRows ?? []).map((row) => [row.name, row]),
  );
  const overlayByName = new Map<string, AssemblyReviewStoredField>(
    input.overlayFields.map((field) => [field.name, field]),
  );
  // An occurrence is unchanged only when its old value is known (baseline,
  // else the owner's stored fallback) and equals the occurrence value —
  // the same rule the row filter below applies. Unknown-old occurrences
  // count as changed, mirroring {@code changedOverlayEdits}.
  const isUnchangedOccurrence = (edit: OverlayFieldEdit): boolean => {
    const key = overlayEditKey(edit);
    const baselineValue = input.baseline.get(key);
    const fallback =
      edit.contentId === input.ownerId
        ? storedFallback(edit.name, metadataByName, overlayByName)
        : undefined;
    const oldValue = baselineValue ?? fallback;
    return oldValue !== undefined && edit.value === oldValue;
  };
  const merged = new Map<string, OverlayFieldEdit>();
  const order: string[] = [];
  for (const edit of [...input.visibleEdits, ...input.metadataEdits]) {
    if (!edit.name.trim()) {
      continue;
    }
    const key = overlayEditKey(edit);
    const existing = merged.get(key);
    if (existing === undefined) {
      order.push(key);
      merged.set(key, edit);
    } else if (
      !isUnchangedOccurrence(edit) ||
      isUnchangedOccurrence(existing)
    ) {
      // Later wins — except a later unchanged occurrence never overwrites
      // an earlier changed one (changed > unchanged, regardless of order).
      merged.set(key, edit);
    }
  }
  const entries: AssemblyReviewEntry[] = [];
  for (const key of order) {
    const edit = merged.get(key) as OverlayFieldEdit;
    const baselineValue = input.baseline.get(key);
    const isOwner = edit.contentId === input.ownerId;
    const fallback = isOwner
      ? storedFallback(edit.name, metadataByName, overlayByName)
      : undefined;
    const oldValue = baselineValue ?? fallback ?? "";
    const oldKnown = baselineValue !== undefined || fallback !== undefined;
    if (oldKnown && edit.value === oldValue) {
      continue;
    }
    entries.push({
      key,
      contentId: edit.contentId,
      name: edit.name,
      label: labelFor(edit.name, metadataByName, overlayByName),
      binary: false,
      oldValue,
      newValue: edit.value,
      oldKnown,
    });
  }
  return entries;
}

/**
 * Owner-keyed draft that restores one entry's painted value. Feeds
 * {@code applyOverlayDraftDetailed}, whose keyed lookup only writes nodes
 * owned by the entry's content id.
 */
export function assemblyRevertDraft(
  entry: Pick<AssemblyReviewEntry, "key" | "oldValue">,
): Record<string, string> {
  return { [entry.key]: entry.oldValue };
}

/**
 * Resolve the value a per-field revert restores for one drawer entry.
 * Baseline wins, then the entry's known old value. Only when the old
 * value is unknown may the stored overlay value be used — and only for
 * the page owner's own row: a non-owner (snippet) entry with no baseline
 * must never restore the page owner's same-named stored value into the
 * snippet, so it resolves to {@code undefined} (the caller refuses the
 * revert with an announced reason (#9473) and returns without touching
 * the painted node).
 */
export function resolveAssemblyRevertValue(
  entry: Pick<AssemblyReviewEntry, "contentId" | "oldKnown" | "oldValue">,
  input: {
    baselineValue?: string;
    ownerId: string;
    storedOverlayValue?: string;
  },
): string | undefined {
  if (input.baselineValue !== undefined) {
    return input.baselineValue;
  }
  if (entry.oldKnown) {
    return entry.oldValue;
  }
  return entry.contentId === input.ownerId
    ? input.storedOverlayValue
    : undefined;
}
