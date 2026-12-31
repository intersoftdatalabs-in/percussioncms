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
 * Pure helpers for the Content Explorer shell keyboard shortcuts
 * (#9714, parent #4530). The shell binds document-level F2 (rename),
 * F5 (refresh the active view/list), Delete (delete/recycle the selected
 * item when permitted), and Ctrl+F / Cmd+F (focus the Explorer search
 * input). Every pure decision lives here so Vitest can prove the
 * suppression guards without rendering the shell.
 */

/** One shell-level keyboard shortcut action. */
export type ExplorerShellShortcut = "focus-search" | "rename" | "refresh" | "delete";

/** Minimal keydown shape used by {@link resolveExplorerShellShortcut}. */
export interface ExplorerShellShortcutKeyEvent {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}

/**
 * Form controls and rich-text editing hosts where shell shortcuts must
 * never hijack typing (acceptance criterion 3).
 */
const EDITABLE_SELECTOR =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/**
 * Whether a keydown originated inside a form control or editable region.
 * Document/body targets and ordinary chrome (buttons, tree/list rows)
 * return false so the shell shortcuts still fire there.
 */
export function isExplorerShellEditableTarget(
  target: EventTarget | null,
): boolean {
  if (target == null) {
    return false;
  }
  const element =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;
  if (!element) {
    return false;
  }
  return element.closest(EDITABLE_SELECTOR) != null;
}

/**
 * Whether the page currently shows an open Content Explorer dialog.
 * Confirm / prompt / picker dialogs render with {@code role="dialog"}
 * or {@code role="alertdialog"}; shell shortcuts stay suspended while
 * any dialog is mounted so chords cannot mutate state behind a modal.
 */
export function hasOpenExplorerModalDialog(
  root: ParentNode | null | undefined = typeof document === "undefined"
    ? null
    : document,
): boolean {
  if (!root) {
    return false;
  }
  return root.querySelector('[role="dialog"], [role="alertdialog"]') != null;
}

/**
 * Resolve a keydown to a shell shortcut, or {@code null} when the event is
 * not a shell shortcut. Ctrl+F / Cmd+F focus search; plain F2 renames;
 * plain F5 refreshes; plain Delete deletes/recycles. Modified variants of
 * the function keys / Delete stay unbound so browser and OS chords pass
 * through untouched.
 */
export function resolveExplorerShellShortcut(
  e: ExplorerShellShortcutKeyEvent,
): ExplorerShellShortcut | null {
  const modified = e.ctrlKey === true || e.metaKey === true;
  if (
    modified &&
    e.altKey !== true &&
    e.shiftKey !== true &&
    (e.key === "f" || e.key === "F")
  ) {
    return "focus-search";
  }
  if (e.ctrlKey === true || e.metaKey === true || e.altKey === true) {
    return null;
  }
  if (e.shiftKey === true) {
    return null;
  }
  switch (e.key) {
    case "F2":
      return "rename";
    case "F5":
      return "refresh";
    case "Delete":
      return "delete";
    default:
      return null;
  }
}
