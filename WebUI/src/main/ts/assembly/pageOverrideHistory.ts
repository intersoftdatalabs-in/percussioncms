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
 * Bounded undo/redo history for the Page Visual Editor Layout/Style
 * page overrides (#9244, spec 998 parent #8960).
 *
 * <p>Pure immutable helpers mirroring the design page-template layout
 * history ({@code PageTemplateLayoutEditor} / {@code LayoutHistory}):
 * every edit records the previous present on a bounded past stack, a
 * fresh edit clears the redo future, and undo/redo walk the stacks
 * without mutating their input. This module is deliberately only about
 * the <em>override working copies</em> (page regions, page CSS) — it is
 * not a document/Content field history, so Content inline edits keep
 * their native browser undo.</p>
 *
 * <p>Style CSS is a text stream, so pushes may coalesce: edits arriving
 * inside {@code coalesceWithinMs} of the previous push replace the
 * present instead of adding another step, making one typing burst a
 * single undo step instead of one step per character. Discrete layout
 * operations (add/move/remove/drop a widget) never coalesce.</p>
 */

import type { PageRegionWire } from "../api/pages/pagesApi";
import {
  pageRegionsSnapshot,
  pageStyleDirty,
} from "./pageLayoutOverrides";

/** Maximum retained undo steps per override history; oldest are dropped. */
export const MAX_PAGE_OVERRIDE_HISTORY = 100;

/** Default typing-burst window for style CSS history coalescing. */
export const PAGE_STYLE_HISTORY_COALESCE_MS = 1000;

export interface OverrideHistory<T> {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
  /** Wall-clock ms of the last push, for coalescing; absent after undo/redo/reset. */
  readonly lastEditAt?: number;
}

export type PageLayoutOverrideHistory = OverrideHistory<
  readonly PageRegionWire[]
>;

export type PageStyleOverrideHistory = OverrideHistory<string>;

/** Snapshot equality for region working copies (identity/order fingerprint). */
export function pageRegionsEqual(
  a: readonly PageRegionWire[],
  b: readonly PageRegionWire[],
): boolean {
  return pageRegionsSnapshot(a) === pageRegionsSnapshot(b);
}

/** Snapshot equality for style CSS working copies (trim-insensitive, like dirty). */
export function pageStyleEqual(a: string, b: string): boolean {
  return !pageStyleDirty(a, b);
}

export function createOverrideHistory<T>(initial: T): OverrideHistory<T> {
  return { past: [], present: initial, future: [] };
}

export function createPageLayoutHistory(
  initial: readonly PageRegionWire[],
): PageLayoutOverrideHistory {
  return createOverrideHistory(initial);
}

export function createPageStyleHistory(initial: string): PageStyleOverrideHistory {
  return createOverrideHistory(initial);
}

export function canUndoOverrideHistory<T>(history: OverrideHistory<T>): boolean {
  return history.past.length > 0;
}

export function canRedoOverrideHistory<T>(history: OverrideHistory<T>): boolean {
  return history.future.length > 0;
}

export interface PushOverrideHistoryOptions {
  /** Cap on retained past entries (default {@link MAX_PAGE_OVERRIDE_HISTORY}). */
  readonly maxPast?: number;
  /** Coalesce pushes within this window of the previous push (ms). */
  readonly coalesceWithinMs?: number;
  /** Clock for coalescing (defaults to {@code Date.now()}); injectable in tests. */
  readonly now?: number;
}

/**
 * Record {@code next} as the new present. Equal snapshots return the
 * same history reference (callers can skip re-renders). A fresh edit
 * always clears the redo future. Coalescing (style text bursts) keeps
 * the existing past stack and only replaces the present.
 */
export function pushOverrideHistory<T>(
  history: OverrideHistory<T>,
  next: T,
  equals: (a: T, b: T) => boolean,
  options: PushOverrideHistoryOptions = {},
): OverrideHistory<T> {
  if (equals(history.present, next)) {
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
    return { ...history, present: next, lastEditAt: now };
  }
  const maxPast = options.maxPast ?? MAX_PAGE_OVERRIDE_HISTORY;
  const past = [...history.past, history.present];
  while (past.length > Math.max(0, maxPast)) {
    past.shift();
  }
  return { past, present: next, future: [], lastEditAt: now };
}

export function pushPageLayoutHistory(
  history: PageLayoutOverrideHistory,
  next: readonly PageRegionWire[],
): PageLayoutOverrideHistory {
  const pushed = pushOverrideHistory(history, next, pageRegionsEqual);
  if (pushed === history) {
    return pushed;
  }
  // Discrete layout operations (add/move/remove/drop) must not seed the
  // typing-burst coalescing window (#9488 codex round): an inspector
  // keystroke within the window after a structural edit would otherwise
  // coalesce into the structural step, and one Undo would revert both.
  return { past: pushed.past, present: pushed.present, future: pushed.future };
}

export function pushPageStyleHistory(
  history: PageStyleOverrideHistory,
  next: string,
  now?: number,
): PageStyleOverrideHistory {
  return pushOverrideHistory(history, next, pageStyleEqual, {
    coalesceWithinMs: PAGE_STYLE_HISTORY_COALESCE_MS,
    ...(now != null ? { now } : {}),
  });
}

export function undoOverrideHistory<T>(history: OverrideHistory<T>): OverrideHistory<T> {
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

export function redoOverrideHistory<T>(history: OverrideHistory<T>): OverrideHistory<T> {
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
 * Start a fresh history epoch at {@code next}: used after the override
 * document loads, saves, discards, or is reloaded after a server-side
 * asset change, so undo can never resurrect a superseded baseline.
 */
export function resetOverrideHistory<T>(next: T): OverrideHistory<T> {
  return { past: [], present: next, future: [] };
}

/** True when the event target is a text-editing control (native undo wins there). */
export function isTextEditingTarget(target: EventTarget | null): boolean {
  if (target == null || typeof target !== "object") {
    return false;
  }
  const node = target as {
    closest?: unknown;
    isContentEditable?: unknown;
  };
  if (node.isContentEditable === true) {
    return true;
  }
  if (typeof node.closest === "function") {
    try {
      return Boolean(
        (node.closest as (selector: string) => unknown).call(
          target,
          'input, textarea, select, [contenteditable="true"]',
        ),
      );
    } catch {
      return false;
    }
  }
  return false;
}

export type OverrideHistoryShortcutAction = "undo" | "redo";

export interface OverrideHistoryShortcutEventLike {
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly shiftKey?: boolean;
}

/**
 * Map a keyboard event to an override-history action, or {@code null}
 * when the host must leave the event alone: no Ctrl/Cmd modifier, an
 * unrecognized key, or focus inside a text-editing control (where the
 * native text undo must win — required by #9244 so focused Content and
 * CSS inputs are never hijacked).
 */
export function overrideHistoryShortcutAction(
  event: OverrideHistoryShortcutEventLike,
  target: EventTarget | null,
): OverrideHistoryShortcutAction | null {
  if (!event.ctrlKey && !event.metaKey) {
    return null;
  }
  if (isTextEditingTarget(target)) {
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


/** Active-mode override history command selected by a keyboard shortcut. */
export type OverrideHistoryShortcutCommand =
  | "undo-layout"
  | "redo-layout"
  | "undo-style"
  | "redo-style";

/** Current mode/history/save state used to gate override shortcuts. */
export interface OverrideHistoryShortcutState {
  readonly saving: boolean;
  readonly mode: "content" | "layout" | "style";
  readonly canUndoLayout: boolean;
  readonly canRedoLayout: boolean;
  readonly canUndoStyle: boolean;
  readonly canRedoStyle: boolean;
}

/**
 * Resolve the active-mode override history command for an already-mapped
 * shortcut action. Saving suppresses shortcuts; Content mode has no
 * override history; Layout/Style run only when their stack has a step.
 */
export function overrideHistoryShortcutCommand(
  action: OverrideHistoryShortcutAction,
  state: OverrideHistoryShortcutState,
): OverrideHistoryShortcutCommand | null {
  if (state.saving || state.mode === "content") {
    return null;
  }
  const enabled =
    state.mode === "layout"
      ? action === "undo"
        ? state.canUndoLayout
        : state.canRedoLayout
      : action === "undo"
        ? state.canUndoStyle
        : state.canRedoStyle;
  if (!enabled) {
    return null;
  }
  if (state.mode === "layout") {
    return action === "undo" ? "undo-layout" : "redo-layout";
  }
  return action === "undo" ? "undo-style" : "redo-style";
}

/** Keyboard event shape accepted by the override shortcut dispatcher. */
export interface OverrideHistoryShortcutKeyboardEvent
  extends OverrideHistoryShortcutEventLike {
  readonly target: EventTarget | null;
  preventDefault(): void;
}

/** Handlers invoked for each active-mode override history command. */
export type OverrideHistoryShortcutHandlers = Record<
  OverrideHistoryShortcutCommand,
  () => void
>;

/**
 * Apply a keydown event to the active mode's override history: map the
 * shortcut, gate on save/mode/history availability, prevent the browser
 * default, and run the matching handler. Returns true when handled.
 */
export function applyOverrideHistoryShortcut(
  event: OverrideHistoryShortcutKeyboardEvent,
  state: OverrideHistoryShortcutState,
  handlers: OverrideHistoryShortcutHandlers,
): boolean {
  if (state.saving) {
    return false;
  }
  const action = overrideHistoryShortcutAction(event, event.target);
  if (action == null) {
    return false;
  }
  const command = overrideHistoryShortcutCommand(action, state);
  if (command == null) {
    return false;
  }
  event.preventDefault();
  handlers[command]();
  return true;
}
