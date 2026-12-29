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

import { describe, expect, it, vi } from "vitest";
import type { PageRegionWire } from "../../../main/ts/api/pages/pagesApi";
import {
  applyOverrideHistoryShortcut,
  canRedoOverrideHistory,
  canUndoOverrideHistory,
  createPageLayoutHistory,
  createPageStyleHistory,
  isTextEditingTarget,
  MAX_PAGE_OVERRIDE_HISTORY,
  pageRegionsEqual,
  pushOverrideHistory,
  overrideHistoryShortcutAction,
  overrideHistoryShortcutCommand,
  type OverrideHistoryShortcutHandlers,
  type OverrideHistoryShortcutState,
  pushPageLayoutHistory,
  pushPageStyleHistory,
  redoOverrideHistory,
  resetOverrideHistory,
  undoOverrideHistory,
} from "../../../main/ts/assembly/pageOverrideHistory";
import {
  addPageRegionWidget,
  movePageRegionWidget,
} from "../../../main/ts/assembly/pageLayoutOverrides";

function regions(names: string[]): PageRegionWire[] {
  return [
    {
      name: "Main",
      type: "PAGE",
      editable: true,
      widgets: names.map((name) => ({
        name,
        type: "text",
        editable: true,
      })),
    },
  ];
}

describe("pageOverrideHistory (#9244 bounded Layout/Style undo/redo)", () => {
  it("pushes, undos, and redos layout region edits without mutating prior snapshots", () => {
    const initial = regions(["Hero", "Text"]);
    let history = createPageLayoutHistory(initial);
    expect(canUndoOverrideHistory(history)).toBe(false);
    expect(canRedoOverrideHistory(history)).toBe(false);

    const moved = movePageRegionWidget(initial, "Main", 1, "up");
    history = pushPageLayoutHistory(history, moved);
    expect(history.present).toBe(moved);
    expect(canUndoOverrideHistory(history)).toBe(true);

    const undone = undoOverrideHistory(history);
    expect(undone.present).toBe(initial);
    expect(canRedoOverrideHistory(undone)).toBe(true);

    const redone = redoOverrideHistory(undone);
    expect(redone.present).toBe(moved);
    expect(canRedoOverrideHistory(redone)).toBe(false);

    // Inputs were never mutated by history bookkeeping.
    expect(initial[0]?.widgets.map((w) => w.name)).toEqual(["Hero", "Text"]);
    expect(moved[0]?.widgets.map((w) => w.name)).toEqual(["Text", "Hero"]);
  });

  it("does not let a typing burst coalesce into a preceding structural step (#9488 codex)", () => {
    const initial = regions(["Hero", "Text"]);
    let history = createPageLayoutHistory(initial);
    const structural = movePageRegionWidget(initial, "Main", 1, "up");
    history = pushPageLayoutHistory(history, structural);
    // Discrete pushes seed no coalescing window.
    expect(history.lastEditAt).toBeUndefined();
    const pastBefore = history.past.length;

    const typedRegions = regions(["Text", "Hero"]);
    typedRegions[0]!.widgets[0]!.description = "edited";
    const typed = pushOverrideHistory(history, typedRegions, pageRegionsEqual, {
      coalesceWithinMs: 1000,
      now: Date.now(),
    });
    // A new undo step was recorded instead of merging into the move step.
    expect(typed.past.length).toBe(pastBefore + 1);
    const undone = undoOverrideHistory(typed);
    expect(undone.present).toBe(structural);
    expect(undone.present[0]?.widgets.map((w) => w.name)).toEqual([
      "Text",
      "Hero",
    ]);
  });

  it("returns the same history reference for no-op (snapshot-equal) pushes", () => {
    const initial = regions(["Hero"]);
    const history = createPageLayoutHistory(initial);
    // A fresh array with the same snapshot is still a no-op edit.
    expect(pushPageLayoutHistory(history, regions(["Hero"]))).toBe(history);
    // Boundary move returns the input unchanged: also a no-op.
    expect(
      pushPageLayoutHistory(
        history,
        movePageRegionWidget(initial, "Main", 0, "up"),
      ),
    ).toBe(history);

    const style = createPageStyleHistory(".a { color: red; }");
    expect(pushPageStyleHistory(style, " .a { color: red; } ", 5000)).toBe(style);
  });

  it("clears the redo future on a fresh edit and no-ops undo/redo at the bounds", () => {
    let history = createPageLayoutHistory(regions(["Hero", "Text"]));
    history = pushPageLayoutHistory(
      history,
      movePageRegionWidget(history.present, "Main", 1, "up"),
    );
    history = undoOverrideHistory(history);
    expect(canRedoOverrideHistory(history)).toBe(true);

    history = pushPageLayoutHistory(
      history,
      addPageRegionWidget(history.present, "Main", {
        name: "Quote",
        type: "quote-def",
      }),
    );
    expect(canRedoOverrideHistory(history)).toBe(false);
    expect(history.future).toEqual([]);

    // Undo at the start / redo at the end return the same reference.
    const fresh = createPageStyleHistory("");
    expect(undoOverrideHistory(fresh)).toBe(fresh);
    expect(redoOverrideHistory(fresh)).toBe(fresh);
  });

  it("caps the past stack at the bounded maximum, dropping oldest entries", () => {
    let history = createPageStyleHistory("css-0");
    // Explicit advancing clock so coalescing never merges these pushes.
    for (let i = 1; i <= MAX_PAGE_OVERRIDE_HISTORY + 25; i += 1) {
      history = pushPageStyleHistory(history, `css-${i}`, i * 5000);
    }
    expect(history.past.length).toBe(MAX_PAGE_OVERRIDE_HISTORY);
    expect(history.present).toBe(`css-${MAX_PAGE_OVERRIDE_HISTORY + 25}`);
    // Oldest retained entry is the (26th) predecessor, not the initial CSS.
    expect(history.past[0]).toBe("css-25");
  });

  it("coalesces a style typing burst into a single undo step", () => {
    let history = createPageStyleHistory("");
    history = pushPageStyleHistory(history, ".a", 1000);
    history = pushPageStyleHistory(history, ".a {", 1200);
    history = pushPageStyleHistory(history, ".a {}", 1500);
    expect(history.past).toEqual([""]);
    expect(history.present).toBe(".a {}");

    const undone = undoOverrideHistory(history);
    expect(undone.present).toBe("");

    // A later, non-coalesced edit is its own step.
    const burst = pushPageStyleHistory(history, ".b {}", 1600);
    expect(burst.past).toEqual([""]);
    const later = pushPageStyleHistory(burst, ".c {}", 5000);
    expect(later.past).toEqual(["", ".b {}"]);
  });

  it("resets to a fresh epoch after save/discard/load", () => {
    let history = createPageStyleHistory("before");
    history = pushPageStyleHistory(history, "after", 1000);
    history = undoOverrideHistory(history);
    const reset = resetOverrideHistory("saved");
    expect(reset.present).toBe("saved");
    expect(reset.past).toEqual([]);
    expect(reset.future).toEqual([]);
    expect(canUndoOverrideHistory(reset)).toBe(false);
    expect(canRedoOverrideHistory(reset)).toBe(false);
  });

  it("maps Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z (and Ctrl+Y) to undo/redo", () => {
    const body = document.body;
    expect(
      overrideHistoryShortcutAction({ key: "z", ctrlKey: true }, body),
    ).toBe("undo");
    expect(
      overrideHistoryShortcutAction(
        { key: "Z", metaKey: true, shiftKey: true },
        body,
      ),
    ).toBe("redo");
    expect(
      overrideHistoryShortcutAction({ key: "y", ctrlKey: true }, body),
    ).toBe("redo");
    // No modifier, wrong key: leave the event alone.
    expect(overrideHistoryShortcutAction({ key: "z" }, body)).toBeNull();
    expect(
      overrideHistoryShortcutAction({ key: "a", ctrlKey: true }, body),
    ).toBeNull();
    expect(overrideHistoryShortcutAction({ key: "z", ctrlKey: true }, null)).toBe(
      "undo",
    );
  });

  it("never hijacks keyboard undo inside text-editing controls", () => {
    const textarea = document.createElement("textarea");
    const input = document.createElement("input");
    const select = document.createElement("select");
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    const button = document.createElement("button");
    for (const node of [textarea, input, select, editable, button]) {
      document.body.appendChild(node);
    }
    try {
      const event = { key: "z", ctrlKey: true };
      expect(overrideHistoryShortcutAction(event, textarea)).toBeNull();
      expect(overrideHistoryShortcutAction(event, input)).toBeNull();
      expect(overrideHistoryShortcutAction(event, select)).toBeNull();
      expect(overrideHistoryShortcutAction(event, editable)).toBeNull();
      expect(overrideHistoryShortcutAction(event, button)).toBe("undo");
      expect(isTextEditingTarget(textarea)).toBe(true);
      expect(isTextEditingTarget(button)).toBe(false);
      expect(isTextEditingTarget(null)).toBe(false);
    } finally {
      textarea.remove();
      input.remove();
      select.remove();
      editable.remove();
      button.remove();
    }
  });
});


describe("override history shortcut command gating (#9385)", () => {
  const baseState: OverrideHistoryShortcutState = {
    saving: false,
    mode: "layout",
    canUndoLayout: true,
    canRedoLayout: false,
    canUndoStyle: false,
    canRedoStyle: true,
  };

  it("maps active-mode actions to commands only when enabled", () => {
    expect(overrideHistoryShortcutCommand("undo", baseState)).toBe(
      "undo-layout",
    );
    expect(overrideHistoryShortcutCommand("redo", baseState)).toBeNull();
    expect(
      overrideHistoryShortcutCommand("undo", {
        ...baseState,
        mode: "style",
        canUndoStyle: true,
      }),
    ).toBe("undo-style");
    expect(
      overrideHistoryShortcutCommand("redo", {
        ...baseState,
        mode: "style",
      }),
    ).toBe("redo-style");
    expect(
      overrideHistoryShortcutCommand("undo", {
        ...baseState,
        mode: "style",
      }),
    ).toBeNull();
    expect(
      overrideHistoryShortcutCommand("undo", { ...baseState, mode: "content" }),
    ).toBeNull();
    expect(
      overrideHistoryShortcutCommand("undo", { ...baseState, saving: true }),
    ).toBeNull();
  });

  it("applies a matching shortcut once, preventing default and invoking the handler", () => {
    const handlers: OverrideHistoryShortcutHandlers = {
      "undo-layout": vi.fn(),
      "redo-layout": vi.fn(),
      "undo-style": vi.fn(),
      "redo-style": vi.fn(),
    };
    const preventDefault = vi.fn();
    const event = {
      key: "z",
      ctrlKey: true,
      target: document.body,
      preventDefault,
    };
    expect(applyOverrideHistoryShortcut(event, baseState, handlers)).toBe(
      true,
    );
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(handlers["undo-layout"]).toHaveBeenCalledTimes(1);
    expect(handlers["redo-layout"]).not.toHaveBeenCalled();
  });

  it("ignores saving sessions, disabled stacks, non-shortcuts, and text targets", () => {
    const handlers: OverrideHistoryShortcutHandlers = {
      "undo-layout": vi.fn(),
      "redo-layout": vi.fn(),
      "undo-style": vi.fn(),
      "redo-style": vi.fn(),
    };
    const preventDefault = vi.fn();
    const event = { key: "z", ctrlKey: true, target: document.body, preventDefault };
    expect(
      applyOverrideHistoryShortcut(event, { ...baseState, saving: true }, handlers),
    ).toBe(false);
    expect(
      applyOverrideHistoryShortcut(event, { ...baseState, canUndoLayout: false }, handlers),
    ).toBe(false);
    expect(
      applyOverrideHistoryShortcut({ ...event, key: "a" }, baseState, handlers),
    ).toBe(false);
    const input = document.createElement("input");
    document.body.appendChild(input);
    try {
      expect(
        applyOverrideHistoryShortcut(
          { ...event, target: input },
          baseState,
          handlers,
        ),
      ).toBe(false);
    } finally {
      input.remove();
    }
    expect(preventDefault).not.toHaveBeenCalled();
    for (const handler of Object.values(handlers)) {
      expect(handler).not.toHaveBeenCalled();
    }
  });
});
