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

/** Next mode for tablist arrow/Home/End travel; other keys keep the mode. */
export function assemblyEditorModeForTabKey(
  current: AssemblyEditorMode,
  key: string,
): AssemblyEditorMode {
  const index = ASSEMBLY_EDITOR_MODES.indexOf(current);
  const at = index < 0 ? 0 : index;
  switch (key) {
    case "ArrowRight":
      return ASSEMBLY_EDITOR_MODES[
        (at + 1) % ASSEMBLY_EDITOR_MODES.length
      ] as AssemblyEditorMode;
    case "ArrowLeft":
      return ASSEMBLY_EDITOR_MODES[
        (at + ASSEMBLY_EDITOR_MODES.length - 1) % ASSEMBLY_EDITOR_MODES.length
      ] as AssemblyEditorMode;
    case "Home":
      return "content";
    case "End":
      return "style";
    default:
      return current;
  }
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

/** True when any visible edit differs from the baseline. */
export function assemblySessionIsDirty(
  baseline: ReadonlyMap<string, string>,
  visibleEdits: readonly OverlayFieldEdit[],
): boolean {
  return assemblyDirtyFieldNames(baseline, visibleEdits).length > 0;
}

/**
 * Autosave draft record for one item from the visible overlay edits. Later
 * edits for the same name win (field-bar value over a stale preview paint),
 * matching {@code collectVisibleFieldEdits} ordering in the host.
 */
export function overlayDraftFromEdits(
  visibleEdits: readonly OverlayFieldEdit[],
): Record<string, string> {
  const draft: Record<string, string> = {};
  for (const edit of visibleEdits) {
    const name = edit.name.trim();
    if (name) {
      draft[name] = edit.value;
    }
  }
  return draft;
}

/**
 * Overlay edits that recreate a stored autosave draft. Only names present
 * in the draft are emitted; values are applied to the painted overlay by
 * {@code applyOverlayDraft} in {@code overlayFields.ts}.
 */
export function overlayEditsFromDraft(
  ownerId: string,
  draft: Readonly<Record<string, string>>,
): OverlayFieldEdit[] {
  return Object.entries(draft).map(([name, value]) => ({
    contentId: ownerId,
    name,
    value,
  }));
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

/** Shared EditorHost check-out/check-in HTTP classifier (409/403/400/404). */
export function assemblyLockErrorReason(err: unknown): EditorLockErrorReason {
  return editorLockErrorReason(err);
}

/** Shared EditorHost field-save HTTP classifier (409 stale, 400, 404, 403). */
export function assemblySaveErrorReason(err: unknown): EditorSaveErrorReason {
  return editorSaveErrorReason(err);
}
