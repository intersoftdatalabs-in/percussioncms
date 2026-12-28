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
 * Unified Page Visual Editor session for the Active Assembly host
 * (spec 998 Phase 3, T011–T012 / #8966).
 *
 * <p>One checkout / dirty / autosave / save / discard lifecycle spans the
 * Content, Layout, and Style modes. The pure pieces live here so Vitest can
 * pin them without mounting the host: mode routing and tab-key travel,
 * dirty-name derivation from the overlay baseline, autosave draft
 * conversion (the storage shape itself stays in
 * {@code editor/editorAutosave.ts}), the unload guard predicate, and the
 * shared EditorHost error classifiers ({@code editorCheckout.ts} /
 * {@code editorSave.ts}) re-exported under assembly names so the host maps
 * them to {@code ASSEMBLY_MSG} copy in one place.</p>
 *
 * <p>Layout-mode page overrides and Style-mode controls are sibling slices
 * (#8967, T014–T015); this module only owns the mode shell they plug into.
 * Switching modes never touches overlay edits, so unsaved Content work
 * survives a trip to Layout or Style and back.</p>
 */

import { isExplorerPageType } from "../editor/pageTemplates";
import {
  AUTOSAVE_STORAGE_KEY_PREFIX,
  type AutosaveStorage,
  type AutosavedEditorDraft,
} from "../editor/editorAutosave";
import {
  editorLockErrorReason,
  type EditorLockErrorReason,
} from "../editor/editorCheckout";
import {
  editorSaveErrorReason,
  type EditorSaveErrorReason,
} from "../editor/editorSave";
import {
  changedOverlayEdits,
  overlayEditKey,
  type OverlayField,
  type OverlayFieldEdit,
} from "./overlayFields";

/** CM1-parity visual editor modes (FR-006). */
export type AssemblyEditorMode = "content" | "layout" | "style";

/** Tab order shown in the mode tablist. */
export const ASSEMBLY_EDITOR_MODES: readonly AssemblyEditorMode[] = [
  "content",
  "layout",
  "style",
];

/** True when {@code raw} names a visual editor mode (deep-link {@code ?mode=}). */
export function isAssemblyEditorMode(
  raw: string | null | undefined,
): raw is AssemblyEditorMode {
  return raw === "content" || raw === "layout" || raw === "style";
}

/** Resolve a deep-link mode parameter; unknown values fall back to Content. */
export function assemblyEditorModeFromParam(
  raw: string | null | undefined,
): AssemblyEditorMode {
  return isAssemblyEditorMode(raw) ? raw : "content";
}

/**
 * Modes offered for an item (spec 998 FR-011 / T021, #8970). Layout and
 * Style edit page-level regions/CSS overrides, so only CM1 page items get
 * all three modes; non-page Rhythmyx items (assets, snippets, generic
 * content types) keep Content and Layout (slot authoring) but never the
 * page-only Style tab. While the item's content type is still unknown the
 * full tab set stays available (no flash on load).
 */
export function availableAssemblyEditorModes(
  contentType: string | null | undefined,
): readonly AssemblyEditorMode[] {
  const type = String(contentType ?? "").trim();
  if (!type) {
    return ASSEMBLY_EDITOR_MODES;
  }
  return isExplorerPageType(type)
    ? ASSEMBLY_EDITOR_MODES
    : (["content", "layout"] as const);
}

/**
 * Coerce a requested mode onto the modes the item supports: a deep link to
 * {@code ?mode=style} for a non-page item lands on Content instead of an
 * unavailable page-style panel.
 */
export function normalizeAssemblyEditorModeForItem(
  mode: AssemblyEditorMode,
  contentType: string | null | undefined,
): AssemblyEditorMode {
  const available = availableAssemblyEditorModes(contentType);
  return available.includes(mode) ? mode : "content";
}

/** Next mode for tablist arrow/Home/End travel within {@code modes}. */
export function assemblyEditorModeForTabKeyIn(
  current: AssemblyEditorMode,
  key: string,
  modes: readonly AssemblyEditorMode[],
): AssemblyEditorMode {
  const available = modes.length > 0 ? modes : ASSEMBLY_EDITOR_MODES;
  const index = available.indexOf(current);
  const at = index < 0 ? 0 : index;
  switch (key) {
    case "ArrowRight":
      return available[
        (at + 1) % available.length
      ] as AssemblyEditorMode;
    case "ArrowLeft":
      return available[
        (at + available.length - 1) % available.length
      ] as AssemblyEditorMode;
    case "Home":
      return available[0] as AssemblyEditorMode;
    case "End":
      return available[available.length - 1] as AssemblyEditorMode;
    default:
      return current;
  }
}

/** Next mode for tablist arrow/Home/End travel; other keys keep the mode. */
export function assemblyEditorModeForTabKey(
  current: AssemblyEditorMode,
  key: string,
): AssemblyEditorMode {
  return assemblyEditorModeForTabKeyIn(current, key, ASSEMBLY_EDITOR_MODES);
}

/**
 * Names whose visible overlay value differs from the post-paint baseline,
 * in first-change order with duplicates removed (a field can paint in both
 * the preview iframe and the field bar). Drives the session dirty badge,
 * the check-in guard, and the unload guard.
 */
export function assemblyDirtyFieldNames(
  baseline: ReadonlyMap<string, string>,
  visibleEdits: readonly OverlayFieldEdit[],
): string[] {
  // No post-paint snapshot yet: dirty is not measurable, so the session
  // reads clean instead of flagging every painted field as changed
  // (changedOverlayEdits keeps edits with no baseline entry).
  if (baseline.size === 0) {
    return [];
  }
  const names: string[] = [];
  const seen = new Set<string>();
  for (const edit of changedOverlayEdits([...visibleEdits], baseline)) {
    if (!seen.has(edit.name)) {
      seen.add(edit.name);
      names.push(edit.name);
    }
  }
  return names;
}

/**
 * Pending restore draft entries to apply on this attempt. The first attempt
 * applies the whole draft; retries apply only entries still in the failed
 * set, so a value the author edited after restoring is never overwritten by
 * stale draft data.
 */
export function draftEntriesToApply(
  pending: Readonly<Record<string, string>>,
  retryOnlyFailed: boolean,
  failedKeys: ReadonlySet<string>,
): Record<string, string> {
  const toApply: Record<string, string> = {};
  for (const [key, value] of Object.entries(pending)) {
    if (!retryOnlyFailed || failedKeys.has(key)) {
      toApply[key] = value;
    }
  }
  return toApply;
}

/** Split a draft key ({@code contentId\nname} or legacy bare {@code name}). */
export function draftKeyParts(key: string): {
  name: string;
  keyContentId: string | null;
} {
  const separator = key.indexOf("\n");
  if (separator > 0) {
    return {
      name: key.slice(separator + 1),
      keyContentId: key.slice(0, separator),
    };
  }
  return { name: key, keyContentId: null };
}

/**
 * True when a draft entry landed either on a painted overlay node (exact or
 * legacy suffix match) or in the metadata panel patch. Same-named fields of
 * the page and a snippet are independent entries, so only an exact keyed
 * match or a legacy bare-name match counts.
 */
export function draftEntryApplied(
  key: string,
  appliedKeys: readonly string[],
  metadataPatch: Readonly<Record<string, string>>,
): boolean {
  const { name, keyContentId } = draftKeyParts(key);
  if (appliedKeys.includes(key)) {
    return true;
  }
  if (Object.prototype.hasOwnProperty.call(metadataPatch, name)) {
    return true;
  }
  return (
    keyContentId == null &&
    appliedKeys.some((appliedKey) => appliedKey.endsWith(`\n${key}`))
  );
}

/** Overlay/choice lookups used when classifying restore entries. */
export interface RestoreDraftLookup {
  readonly contentId: number | null;
  readonly overlayFields: readonly OverlayField[];
  readonly choiceCatalogs: Readonly<Record<string, unknown>>;
}

/**
 * True when an applied draft entry restores a single/multi choice field
 * before its catalog has loaded: the fallback options cannot hold the value
 * and the catalog-arrival remount would reset it, so it stays in the retry
 * set until the catalog has actually driven a remount.
 */
export function draftEntryAwaitsChoiceCatalog(
  key: string,
  lookup: RestoreDraftLookup,
): boolean {
  const { name, keyContentId } = draftKeyParts(key);
  const ownerKey =
    keyContentId == null ||
    (lookup.contentId != null && keyContentId === String(lookup.contentId));
  if (!ownerKey) {
    return false;
  }
  const field = lookup.overlayFields.find((row) => row.name === name);
  if (field == null) {
    return false;
  }
  if (field.kind !== "singlechoice" && field.kind !== "multichoice") {
    return false;
  }
  return !Object.prototype.hasOwnProperty.call(lookup.choiceCatalogs, name);
}

/** Inputs for classifying pending-restore entries that did not land. */
export interface RestoreFailureInput extends RestoreDraftLookup {
  readonly toApply: Readonly<Record<string, string>>;
  readonly appliedKeys: readonly string[];
  readonly metadataPatch: Readonly<Record<string, string>>;
  readonly previewPainted: boolean;
}

/**
 * Failed restore keys after one apply attempt. Entries that could not be
 * applied (or whose choice catalog is still loading) stay; before the
 * preview has painted, every entry still owes an inline-node transfer and
 * stays in the retry set until the load paint has run.
 */
export function collectRestoreFailures(input: RestoreFailureInput): Set<string> {
  const failed = new Set<string>();
  const keys = Object.keys(input.toApply);
  for (const key of keys) {
    const applied = draftEntryApplied(
      key,
      input.appliedKeys,
      input.metadataPatch,
    );
    if (!applied || draftEntryAwaitsChoiceCatalog(key, input)) {
      failed.add(key);
    }
  }
  if (!input.previewPainted) {
    for (const key of keys) {
      failed.add(key);
    }
  }
  return failed;
}

/**
 * True when every choice field named by a pending restore draft has its
 * catalog loaded. Restoring earlier is harmless visually, but the select
 * remounts when the catalog lands and would reset the restored selection
 * to the server value, so the draft stays armed until catalogs are ready.
 */
export function choiceCatalogsReadyForDraft(
  pending: Readonly<Record<string, string>> | null,
  contentId: number | null,
  overlayFields: readonly OverlayField[],
  choiceCatalogs: Readonly<Record<string, unknown>>,
): boolean {
  if (pending == null) {
    return true;
  }
  const ownerPrefix = contentId == null ? "" : `${String(contentId)}\n`;
  const wanted = overlayFields.filter(
    (field) =>
      (field.kind === "singlechoice" || field.kind === "multichoice") &&
      (Object.prototype.hasOwnProperty.call(
        pending,
        `${ownerPrefix}${field.name}`,
      ) ||
        Object.prototype.hasOwnProperty.call(pending, field.name)),
  );
  return wanted.every((field) =>
    Object.prototype.hasOwnProperty.call(choiceCatalogs, field.name),
  );
}

/** Inputs for dropping superseded failed draft entries on a user edit. */
export interface FailedDraftSupersedeInput {
  readonly pendingDraft: Record<string, string>;
  readonly failedKeys: Set<string>;
  readonly lastVisibleValues: ReadonlyMap<string, string>;
  readonly visibleByKey: ReadonlyMap<string, string>;
}

/**
 * A value the author edited supersedes the unresolved draft entry: drop it
 * from the pending record so a later retry cannot overwrite the newer edit.
 * Only a field whose visible value changed since the last sync counts as
 * edited — a still-unapplied entry reads as its server value and must not
 * supersede itself.
 */
export function supersedeEditedFailedDraftEntries(
  input: FailedDraftSupersedeInput,
): void {
  for (const key of [...input.failedKeys]) {
    const seen = input.visibleByKey.get(key);
    const previous = input.lastVisibleValues.get(key);
    if (
      seen !== undefined &&
      seen !== previous &&
      seen !== input.pendingDraft[key]
    ) {
      delete input.pendingDraft[key];
      input.failedKeys.delete(key);
    }
  }
}

/**
 * Autosave record for the unified session. Values that could not be applied
 * yet (choice catalog unavailable) stay in the stored draft instead of
 * being overwritten by the untouched visible selection.
 */
export function sessionAutosaveRecord(
  visibleWithMetadata: readonly OverlayFieldEdit[],
  pendingDraft: Readonly<Record<string, string>> | null,
  failedKeys: ReadonlySet<string>,
): Record<string, string> {
  const draftRecord = overlayDraftFromEdits(visibleWithMetadata);
  if (pendingDraft != null) {
    for (const key of failedKeys) {
      if (pendingDraft[key] !== undefined) {
        draftRecord[key] = pendingDraft[key];
      }
    }
  }
  return draftRecord;
}

/** Dirty field names from visible overlay edits plus metadata panel edits. */
export function sessionDirtyFieldNames(
  baseline: ReadonlyMap<string, string>,
  visible: readonly OverlayFieldEdit[],
  metadataEdits: readonly OverlayFieldEdit[],
): string[] {
  return [
    ...new Set([
      ...assemblyDirtyFieldNames(baseline, visible),
      ...metadataEdits.map((edit) => edit.name),
    ]),
  ];
}

/** Shallow equality for dirty-name lists in first-change order. */
export function sameDirtyFieldNames(
  a: readonly string[],
  b: readonly string[],
): boolean {
  return a.length === b.length && a.every((name, index) => name === b[index]);
}

/**
 * True when a paint without a preview document should snapshot the field
 * bar as the baseline (once), so dirty state stays measurable from the bar.
 */
export function shouldSnapshotFieldBarBaseline(params: {
  readonly documentLoaded: boolean;
  readonly contentId: number | null;
  readonly schemaReady: boolean;
  readonly baselineSize: number;
}): boolean {
  return (
    !params.documentLoaded &&
    params.contentId != null &&
    params.schemaReady &&
    params.baselineSize === 0
  );
}

function baselineFieldName(key: string): string {
  return key.split("\n")[1] ?? "";
}

/**
 * Merge a repaint's preview-document baseline into the existing baseline:
 * document names take the new saved values, while field-bar-only names keep
 * their first-paint baseline so an iframe reload cannot silently adopt
 * unsaved bar edits as the baseline.
 */
export function mergeRepaintFieldBaseline(
  existing: ReadonlyMap<string, string>,
  docBaseline: ReadonlyMap<string, string>,
): Map<string, string> {
  const docNames = new Set(
    [...docBaseline.keys()].map((key) => baselineFieldName(key)),
  );
  const merged = new Map<string, string>();
  for (const [key, value] of existing) {
    if (!docNames.has(baselineFieldName(key))) {
      merged.set(key, value);
    }
  }
  for (const [key, value] of docBaseline) {
    merged.set(key, value);
  }
  return merged;
}

/** True when any visible edit differs from the baseline. */
export function assemblySessionIsDirty(
  baseline: ReadonlyMap<string, string>,
  visibleEdits: readonly OverlayFieldEdit[],
): boolean {
  return assemblyDirtyFieldNames(baseline, visibleEdits).length > 0;
}

/**
 * Autosave draft record from the visible overlay edits, keyed by
 * {@code contentId\nname} (the same identity {@code overlayEditKey} uses
 * for baselines). An assembled page can carry same-named fields owned by
 * different items (page vs snippet), so the content id is part of the
 * draft identity — a bare field name would restore one item's value onto
 * every same-named node. Later edits for the same identity win
 * (field-bar value over a stale preview paint), matching
 * {@code collectVisibleFieldEdits} ordering in the host.
 */
export function overlayDraftFromEdits(
  visibleEdits: readonly OverlayFieldEdit[],
): Record<string, string> {
  const draft: Record<string, string> = {};
  for (const edit of visibleEdits) {
    if (edit.name.trim()) {
      draft[overlayEditKey(edit)] = edit.value;
    }
  }
  return draft;
}

/**
 * Overlay edits that recreate a stored autosave draft. Keyed entries keep
 * their recorded content id; legacy bare-name entries (drafts written
 * before keyed identities, or by the Content Editor for the same item)
 * fall back to {@code ownerId}. Values are applied to the painted overlay
 * by {@code applyOverlayDraft} in {@code overlayFields.ts}, which matches
 * nodes by the same identity.
 */
export function overlayEditsFromDraft(
  ownerId: string,
  draft: Readonly<Record<string, string>>,
): OverlayFieldEdit[] {
  return Object.entries(draft).map(([key, value]) => {
    const separator = key.indexOf("\n");
    if (separator > 0) {
      return {
        contentId: key.slice(0, separator),
        name: key.slice(separator + 1),
        value,
      };
    }
    return { contentId: ownerId, name: key, value };
  });
}

/**
 * Assembly counterpart of the editor autosave offer gate, aware of keyed
 * draft identities: offer restore when the draft's owner-item values
 * differ from the freshly loaded owner fields. Snippet-owned draft
 * entries do not by themselves trigger the offer (the recovery banner is
 * about this item's fields); legacy bare-name entries still count.
 */
export function shouldOfferAssemblyAutosaveRestore(
  stored: AutosavedEditorDraft | null,
  ownerId: string,
  loadedFields: ReadonlyArray<{ name: string; value?: unknown }> | undefined,
): boolean {
  if (!stored || !loadedFields) {
    return false;
  }
  for (const field of loadedFields) {
    const loaded = field.value == null ? "" : String(field.value);
    const keyed = stored.draft[`${ownerId}\n${field.name}`];
    const plain = stored.draft[field.name];
    const current = keyed ?? plain ?? loaded;
    if (current !== loaded) {
      return true;
    }
  }
  return false;
}

/**
 * Edit keys ({@code contentId\nname}) a draft restore would touch. Kept
 * beside the dirty helpers so tests can pin that restore and dirty
 * derivation agree on the key shape {@code overlayFields} uses.
 */
export function draftEditKeys(
  edits: readonly OverlayFieldEdit[],
): string[] {
  return edits.map((edit) => overlayEditKey(edit));
}

/**
 * Browser-close guard predicate: warn only for unsaved work that is not
 * already being saved. Mirrors the EditorHost {@code beforeunload} gate.
 */
export function shouldGuardAssemblyUnload(
  dirty: boolean,
  saving: boolean,
): boolean {
  return dirty && !saving;
}

/**
 * Assembly autosave storage namespace. The Content Editor owns
 * {@code perc-editor-autosave-<id>} entries with bare field-name keys (and
 * child-table drafts); assembly drafts are content-id keyed for a
 * different consumer, so they live under their own prefix — sharing the
 * entry would let either host delete or misread the other's draft.
 */
export const ASSEMBLY_AUTOSAVE_KEY_PREFIX = "perc-assembly-autosave";

/** Scope a generic autosave store to the assembly key namespace. */
export function assemblyAutosaveStorage(
  storage: AutosaveStorage | null,
): AutosaveStorage | null {
  if (storage == null) {
    return null;
  }
  const scopedKey = (key: string): string =>
    key.replace(AUTOSAVE_STORAGE_KEY_PREFIX, ASSEMBLY_AUTOSAVE_KEY_PREFIX);
  return {
    getItem: (key) => storage.getItem(scopedKey(key)),
    setItem: (key, value) => storage.setItem(scopedKey(key), value),
    removeItem: (key) => storage.removeItem(scopedKey(key)),
  };
}

/** Shared EditorHost check-out/check-in HTTP classifier (409/403/400/404). */
export function assemblyLockErrorReason(err: unknown): EditorLockErrorReason {
  return editorLockErrorReason(err);
}

/** Shared EditorHost field-save HTTP classifier (409 stale, 400, 404, 403). */
export function assemblySaveErrorReason(err: unknown): EditorSaveErrorReason {
  return editorSaveErrorReason(err);
}
