/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * CodeMirror source-view parity helpers for the TipTap host (#7830,
 * epic #5622 slice 3).
 *
 * <p>The View-source dialog already ships as a plain textarea (no
 * CodeMirror dependency, see {@code noCodeMirrorImports.test.ts}); this
 * slice hardens it to CodeMirror parity: source reads the live schema
 * HTML and writes back through the schema so Percussion markers survive
 * and unsafe markup is dropped, never persisted raw.</p>
 *
 * <p>Write-back prepares stored marker shorthands first (see
 * {@code preparePercussionHtml}): the on-disk self-closed more-link form
 * ({@code <span class="perc-blog-more-link"/>}) parses as an open span
 * and would otherwise swallow the markup that follows it on apply.</p>
 */

import type { Editor } from "@tiptap/core";
import { preparePercussionHtml } from "./tiptapPercussion";

/**
 * Read the live schema HTML for the source panel.
 *
 * @param editor the mounted editor (null pre-mount yields "").
 * @returns the current schema HTML.
 */
export function getSourceViewInitialHtml(editor: Editor | null): string {
  return editor?.getHTML() ?? "";
}

/**
 * Write source-panel text back through the ProseMirror schema.
 *
 * <p>Unknown markup is dropped by the schema, never persisted raw — the
 * same contract as the CodeMirror plugin save path.</p>
 *
 * @param editor the mounted editor (null is a no-op).
 * @param source the raw source-panel text.
 */
export function applySourceViewHtml(
  editor: Editor | null,
  source: string,
): void {
  if (!editor) {
    return;
  }
  editor.commands.setContent(preparePercussionHtml(source ?? ""));
}

/**
 * Move keyboard focus into the first focusable field of an open
 * Percussion dialog (input, select, or textarea).
 *
 * <p>Extracted for Vitest coverage: the dialog contract (#6589) requires
 * focus-in on open for every panel including source view.</p>
 *
 * @param dialog the dialog element (null is a no-op).
 * @returns true when a field was found and focused.
 */
export function focusFirstSourceDialogField(
  dialog: HTMLElement | null,
): boolean {
  if (!dialog) {
    return false;
  }
  const first = dialog.querySelector<HTMLElement>(
    "input, select, textarea",
  );
  if (!first) {
    return false;
  }
  first.focus();
  return true;
}
