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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Bounded per-field undo/redo history for the Active Assembly inline
 * rich-text overlay (#9915, parent #8960).
 *
 * <p>The overlay region is a plain contenteditable whose toolbar commands
 * rewrite its markup directly ({@code richTextCommands.ts}), bypassing the
 * browser's native undo history in many cases. This module mirrors the
 * Page Layout/Style override history ({@code pageOverrideHistory.ts}): a
 * pure immutable HTML-snapshot stack where every change records the
 * previous present, a fresh edit clears the redo future, and undo/redo
 * walk the stacks without mutating their input. Typing pushes may
 * coalesce so one burst is a single undo step; discrete toolbar commands
 * never coalesce and never seed the typing window.</p>
 *
 * <p>One history instance belongs to one field region: the host mounts
 * the toolbar keyed by field name and the toolbar resets the stack when
 * the target element is replaced (field switch / save reload repaint),
 * so snapshots never leak across fields.</p>
 */

import { sanitizeRichHtml } from "./richTextCommands";

/** Maximum retained undo steps per inline rich-text history; oldest are dropped. */
export const MAX_RICH_TEXT_HISTORY = 100;

/** Default typing-burst window for history coalescing (mirrors the style override history). */
export const RICH_TEXT_HISTORY_COALESCE_MS = 1000;

export interface RichTextHistory {
  readonly past: readonly string[];
  readonly present: string;
  readonly future: readonly string[];
  /** Wall-clock ms of the last typing push, for coalescing; absent after discrete commands/undo/redo/reset. */
  readonly lastEditAt?: number;
}

export function createRichTextHistory(initialHtml: string): RichTextHistory {
  return { past: [], present: initialHtml, future: [] };
}

export function canUndoRichTextHistory(history: RichTextHistory): boolean {
  return history.past.length > 0;
}

export function canRedoRichTextHistory(history: RichTextHistory): boolean {
  return history.future.length > 0;
}

export interface PushRichTextHistoryOptions {
  /** Cap on retained past entries (default {@link MAX_RICH_TEXT_HISTORY}). */
  readonly maxPast?: number;
  /** Coalesce pushes within this window of the previous typing push (ms). */
  readonly coalesceWithinMs?: number;
  /** Clock for coalescing (defaults to {@code Date.now()}); injectable in tests. */
  readonly now?: number;
}

/**
 * Record {@code nextHtml} as the new present. Equal snapshots return the
 * same history reference (callers can skip re-renders). A fresh edit
 * always clears the redo future. Coalescing (typing bursts) keeps the
 * existing past stack and only replaces the present.
 */
export function pushRichTextHistory(
  history: RichTextHistory,
  nextHtml: string,
  options: PushRichTextHistoryOptions = {},
): RichTextHistory {
  if (history.present === nextHtml) {
    return history;
  }
  const now = options.now ?? Date.now();
  const coalesceWithinMs = options.coalesceWithinMs ?? 0;
  if (
    coalesceWithinMs > 0 &&
    history.future.length === 0 &&
    history.past.length > 0 &&
    history.lastEditAt != null &&
    now - history.lastEditAt < coalesceWithinMs
  ) {
    return { ...history, present: nextHtml, lastEditAt: now };
  }
  const maxPast = options.maxPast ?? MAX_RICH_TEXT_HISTORY;
  const past = [...history.past, history.present];
  while (past.length > Math.max(0, maxPast)) {
    past.shift();
  }
  return { past, present: nextHtml, future: [], lastEditAt: now };
}

/**
 * Record a discrete toolbar command (bold, link, table edit, insert,
 * managed-link/image pick, undo-adjacent external edit). Discrete
 * operations must not seed the typing-burst coalescing window (mirrors
 * {@code pushPageLayoutHistory}): keystrokes right after a command form
 * their own undo step instead of merging into the command step.
 */
export function pushRichTextCommandHistory(
  history: RichTextHistory,
  nextHtml: string,
): RichTextHistory {
  const pushed = pushRichTextHistory(history, nextHtml);
  if (pushed === history) {
    return pushed;
  }
  return { past: pushed.past, present: pushed.present, future: pushed.future };
}

/**
 * Record direct typing in the region. Pushes inside
 * {@link RICH_TEXT_HISTORY_COALESCE_MS} of the previous typing push
 * coalesce into one undo step; the first keystroke after a discrete
 * command (or after undo/redo/reset) always opens a new step.
 */
export function pushRichTextTypingHistory(
  history: RichTextHistory,
  nextHtml: string,
  now?: number,
): RichTextHistory {
  return pushRichTextHistory(history, nextHtml, {
    coalesceWithinMs: RICH_TEXT_HISTORY_COALESCE_MS,
    ...(now != null ? { now } : {}),
  });
}

export function undoRichTextHistory(history: RichTextHistory): RichTextHistory {
  const previous = history.past[history.past.length - 1];
  if (previous === undefined) {
    return history;
  }
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoRichTextHistory(history: RichTextHistory): RichTextHistory {
  const next = history.future[0];
  if (next === undefined) {
    return history;
  }
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
  };
}

/**
 * Start a fresh history epoch at {@code nextHtml}: used when the field
 * switches or the region element is replaced by a save/reload repaint,
 * so undo can never resurrect a superseded field baseline.
 */
export function resetRichTextHistory(nextHtml: string): RichTextHistory {
  return { past: [], present: nextHtml, future: [] };
}

export type RichTextHistoryShortcutAction = "undo" | "redo";

export interface RichTextHistoryShortcutEventLike {
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly shiftKey?: boolean;
}

/**
 * Map a keyboard event to a rich-text history action, or {@code null}
 * when the host must leave the event alone (no Ctrl/Cmd modifier or an
 * unrecognized key). Unlike the page-override shortcut mapper, this one
 * deliberately does not yield to contenteditable targets: the inline
 * region IS the editing surface being historied, and toolbar commands
 * bypass native undo there. Callers must still not route events from
 * plain text inputs (the toolbar link-address field) through here, so
 * native text undo keeps winning in those controls.
 */
export function richTextHistoryShortcutAction(
  event: RichTextHistoryShortcutEventLike,
): RichTextHistoryShortcutAction | null {
  if (!event.ctrlKey && !event.metaKey) {
    return null;
  }
  const key = event.key.toLowerCase();
  if (key === "z") {
    return event.shiftKey ? "redo" : "undo";
  }
  if (key === "y") {
    return "redo";
  }
  return null;
}

/**
 * Text offset of the selection anchor inside {@code target} (sum of the
 * text lengths preceding it), or {@code null} when no selection lives in
 * the region. Recorded before an undo/redo restore rewrites the region
 * markup so the caret can be parked back at the same text position.
 */
export function captureRichTextOffset(target: HTMLElement): number | null {
  const doc = target.ownerDocument;
  let selection: Selection | null = null;
  try {
    selection = doc.getSelection();
  } catch {
    return null;
  }
  if (selection == null || selection.rangeCount === 0) {
    return null;
  }
  const anchor = selection.anchorNode;
  if (anchor == null || (anchor !== target && !target.contains(anchor))) {
    return null;
  }
  try {
    const range = doc.createRange();
    range.selectNodeContents(target);
    range.setEnd(anchor, selection.anchorOffset);
    return range.toString().length;
  } catch {
    return null;
  }
}

/** Place a collapsed caret at {@code textOffset} inside {@code target}, clamped to the available text. */
function placeCaretAtTextOffset(target: HTMLElement, textOffset: number): void {
  const doc = target.ownerDocument;
  let selection: Selection | null = null;
  try {
    selection = doc.getSelection();
  } catch {
    return;
  }
  if (selection == null) {
    return;
  }
  try {
    const walker = doc.createTreeWalker(target, 4);
    let remaining = Math.max(0, textOffset);
    let node = walker.nextNode();
    let lastText: Node | null = null;
    while (node != null) {
      const length = (node.textContent ?? "").length;
      lastText = node;
      if (remaining <= length) {
        const range = doc.createRange();
        range.setStart(node, remaining);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
        return;
      }
      remaining -= length;
      node = walker.nextNode();
    }
    const range = doc.createRange();
    if (lastText != null) {
      range.setStart(lastText, (lastText.textContent ?? "").length);
    } else {
      range.setStart(target, 0);
    }
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
  } catch {
    // The live selection stays wherever the restore left it.
  }
}

/**
 * Restore a history snapshot into the live region: the snapshot passes
 * the same inert-template sanitize as every toolbar command before it
 * touches the live document (never assign a stored string unsanitized),
 * then the caret is parked at {@code textOffset} when one was captured.
 * Returns whether the region markup changed. Focus is not stolen: a
 * button-triggered undo keeps the toolbar focus, a region-focused
 * keyboard undo keeps its caret via the selection API.
 */
export function restoreRichHtmlSnapshot(
  target: HTMLElement,
  html: string,
  textOffset: number | null,
): boolean {
  const doc = target.ownerDocument;
  const safe = sanitizeRichHtml(html, doc);
  if (safe === target.innerHTML) {
    return false;
  }
  target.innerHTML = safe;
  if (textOffset != null) {
    placeCaretAtTextOffset(target, textOffset);
  }
  return true;
}
