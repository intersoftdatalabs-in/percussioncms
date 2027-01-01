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
 * Pure helpers for the visual-canvas inline field commit
 * ({@code canvas/inline-commit} -> {@code host/inline-ack}) in
 * AssemblyHost (#9405, #9385 complexity decomposition slice 3).
 *
 * <p>{@code handleCanvasInlineCommit} keeps the async seams (owner schema
 * load, persist, ack post) while the edit construction, refused-field
 * selection, dirty-draft capture, server-draft merge, and baseline merge
 * math live here so each rule (owner keying, dirty-draft preservation,
 * saved-field baseline) is pinned by focused unit tests without changing
 * behavior.</p>
 */

import type { OverlayField, OverlayFieldEdit } from "./overlayFields";
import {
  changedOverlayEdits,
  normalizeOverlayFieldValue,
  overlayEditDataType,
  overlayEditKey,
} from "./overlayFields";

/** Commit owner id: the sender's content-id hint, else the open page item. */
export function canvasInlineCommitOwnerId(
  commitContentId: string | null,
  pageOwnerId: string,
): string {
  return (commitContentId ?? "").trim() || pageOwnerId;
}

/** Edit wire, normalized value, and baseline key for one inline commit. */
export interface CanvasInlineCommitEdit {
  readonly edit: OverlayFieldEdit;
  readonly normalized: string;
  readonly savedKey: string;
}

/** Normalize one committed value and build its owner-keyed overlay edit. */
export function buildCanvasInlineCommitEdit(
  ownerId: string,
  fieldName: string,
  value: string,
  field: Pick<OverlayField, "kind" | "numericFloat">,
): CanvasInlineCommitEdit {
  const normalized = normalizeOverlayFieldValue(field, value);
  const dataType = overlayEditDataType(field);
  const edit: OverlayFieldEdit = {
    contentId: ownerId,
    name: fieldName,
    value: normalized,
    ...(dataType ? { dataType } : {}),
  };
  return { edit, normalized, savedKey: overlayEditKey(edit) };
}

/** Validation buckets that hold a refused value back to its saved state. */
export interface CanvasInlineRefusalFlags {
  readonly badNumbers: readonly string[];
  readonly badDates: readonly string[];
  readonly badDatetimes: readonly string[];
  readonly badYesNo: readonly string[];
  /** Unsafe-markup HTML fields; optional so older callers stay valid. */
  readonly unsafeHtml?: readonly string[];
}

/**
 * Owner fields refused by validation, keyed by owner for the refused-value
 * restore (a same-named node owned by another item must not take this
 * owner's saved value).
 */
export function refusedCanvasInlineFields(
  ownerFields: readonly OverlayField[],
  validation: CanvasInlineRefusalFlags,
): OverlayField[] {
  return ownerFields.filter(
    (row) =>
      validation.badNumbers.includes(row.name) ||
      validation.badDates.includes(row.name) ||
      validation.badDatetimes.includes(row.name) ||
      validation.badYesNo.includes(row.name) ||
      (validation.unsafeHtml ?? []).includes(row.name),
  );
}

/**
 * Other fields the author edited but has not yet saved, captured against
 * the pre-save baseline and keyed by owner. The field being committed is
 * excluded by key so it adopts the server value.
 */
export function captureCanvasInlineDirtyDraft(
  visible: readonly OverlayFieldEdit[],
  previousBaseline: ReadonlyMap<string, string>,
  savedKey: string,
): Record<string, string> {
  const draft: Record<string, string> = {};
  for (const dirty of changedOverlayEdits([...visible], previousBaseline)) {
    const dirtyKey = overlayEditKey(dirty);
    if (dirtyKey !== savedKey) {
      draft[dirtyKey] = dirty.value;
    }
  }
  return draft;
}

/** Server value adopted for the committed field in the merged baseline. */
export function resolveCanvasInlineSavedServerValue(
  savedOverlay: readonly Pick<OverlayField, "name" | "value">[],
  pageOwnerId: string,
  ownerId: string,
  fieldName: string,
  normalized: string,
): string {
  if (ownerId !== pageOwnerId) {
    return normalized;
  }
  return (
    savedOverlay.find((row) => row.name === fieldName)?.value ?? normalized
  );
}

/** Server-values draft and field-bar rows applied after the repaint. */
export interface CanvasInlineServerDraft {
  readonly draft: Record<string, string>;
  readonly savedBarFields: Array<{ name: string; value: string }>;
}

/**
 * Merge only this save: untouched page fields and the saved field adopt
 * server values (owner-keyed, so a same-named snippet node is never
 * overwritten with the page value); dirty drafts are re-applied by the
 * caller afterwards and keep their pre-save baseline.
 */
export function buildCanvasInlineServerDraft(
  savedOverlay: readonly Pick<OverlayField, "name" | "value">[],
  pageOwnerId: string,
  ownerId: string,
  dirtyDraft: Readonly<Record<string, string>>,
  savedKey: string,
  savedServerValue: string,
): CanvasInlineServerDraft {
  const draft: Record<string, string> = {};
  const savedBarFields: Array<{ name: string; value: string }> = [];
  for (const row of savedOverlay) {
    const pageKey = overlayEditKey({ contentId: pageOwnerId, name: row.name });
    if (!Object.prototype.hasOwnProperty.call(dirtyDraft, pageKey)) {
      draft[pageKey] = row.value;
      savedBarFields.push({ name: row.name, value: row.value });
    }
  }
  if (ownerId !== pageOwnerId) {
    draft[savedKey] = savedServerValue;
  }
  return { draft, savedBarFields };
}

/**
 * Merge the post-save snapshot with the preserved dirty-draft baselines:
 * dirty keys keep their pre-save baseline (or are dropped when the
 * pre-save snapshot had none), and the committed field adopts the saved
 * server value.
 */
export function mergeCanvasInlineBaseline(
  nextBaseline: Map<string, string>,
  previousBaseline: ReadonlyMap<string, string>,
  dirtyDraft: Readonly<Record<string, string>>,
  savedKey: string,
  savedServerValue: string,
): Map<string, string> {
  for (const dirtyKey of Object.keys(dirtyDraft)) {
    if (previousBaseline.has(dirtyKey)) {
      nextBaseline.set(dirtyKey, previousBaseline.get(dirtyKey) as string);
    } else {
      nextBaseline.delete(dirtyKey);
    }
  }
  nextBaseline.set(savedKey, savedServerValue);
  return nextBaseline;
}
