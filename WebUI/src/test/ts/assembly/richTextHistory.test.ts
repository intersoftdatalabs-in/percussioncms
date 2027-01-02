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

import { afterEach, describe, expect, it } from "vitest";
import {
  canRedoRichTextHistory,
  canUndoRichTextHistory,
  captureRichTextOffset,
  createRichTextHistory,
  pushRichTextCommandHistory,
  pushRichTextHistory,
  pushRichTextTypingHistory,
  redoRichTextHistory,
  resetRichTextHistory,
  restoreRichHtmlSnapshot,
  richTextHistoryShortcutAction,
  undoRichTextHistory,
} from "../../../main/ts/assembly/richTextHistory";

describe("richTextHistory stack (#9915)", () => {
  it("starts empty and cannot undo or redo", () => {
    const history = createRichTextHistory("<p>a</p>");
    expect(canUndoRichTextHistory(history)).toBe(false);
    expect(canRedoRichTextHistory(history)).toBe(false);
    expect(undoRichTextHistory(history)).toBe(history);
    expect(redoRichTextHistory(history)).toBe(history);
  });

  it("pushes discrete commands and walks undo/redo without mutating input", () => {
    const h0 = createRichTextHistory("<p>a</p>");
    const h1 = pushRichTextCommandHistory(h0, "<p><strong>a</strong></p>");
    const h2 = pushRichTextCommandHistory(h1, "<p><strong>a</strong>!</p>");
    expect(h0.present).toBe("<p>a</p>");
    expect(h0.past).toEqual([]);
    expect(canUndoRichTextHistory(h2)).toBe(true);

    const u1 = undoRichTextHistory(h2);
    expect(u1.present).toBe("<p><strong>a</strong></p>");
    expect(canRedoRichTextHistory(u1)).toBe(true);
    const u2 = undoRichTextHistory(u1);
    expect(u2.present).toBe("<p>a</p>");
    expect(canUndoRichTextHistory(u2)).toBe(false);
    // Inputs are immutable: redoing from u2 never touched h2.
    expect(h2.present).toBe("<p><strong>a</strong>!</p>");
    expect(redoRichTextHistory(u2).present).toBe("<p><strong>a</strong></p>");
    expect(
      redoRichTextHistory(redoRichTextHistory(u2)).present,
    ).toBe("<p><strong>a</strong>!</p>");
  });

  it("returns the same reference for an unchanged snapshot", () => {
    const history = createRichTextHistory("<p>a</p>");
    expect(pushRichTextCommandHistory(history, "<p>a</p>")).toBe(history);
    expect(pushRichTextTypingHistory(history, "<p>a</p>", 100)).toBe(history);
  });

  it("clears the redo future on a fresh edit", () => {
    let history = createRichTextHistory("<p>a</p>");
    history = pushRichTextCommandHistory(history, "<p>b</p>");
    history = undoRichTextHistory(history);
    expect(canRedoRichTextHistory(history)).toBe(true);
    history = pushRichTextCommandHistory(history, "<p>c</p>");
    expect(history.present).toBe("<p>c</p>");
    expect(canRedoRichTextHistory(history)).toBe(false);
    expect(history.future).toEqual([]);
  });

  it("bounds the past stack to the configured cap, dropping oldest", () => {
    let history = createRichTextHistory("<p>0</p>");
    for (let i = 1; i <= 10; i += 1) {
      history = pushRichTextHistory(history, `<p>${i}</p>`, { maxPast: 3 });
    }
    expect(history.past).toEqual(["<p>7</p>", "<p>8</p>", "<p>9</p>"]);
    expect(history.present).toBe("<p>10</p>");
    // The default cap is the exported bound, not unbounded growth.
    let bounded = createRichTextHistory("<p>0</p>");
    for (let i = 1; i <= 120; i += 1) {
      bounded = pushRichTextCommandHistory(bounded, `<p>${i}</p>`);
    }
    expect(bounded.past).toHaveLength(100);
    expect(bounded.past[0]).toBe("<p>20</p>");
  });

  it("coalesces a typing burst into one undo step", () => {
    let history = createRichTextHistory("<p>a</p>");
    history = pushRichTextTypingHistory(history, "<p>ab</p>", 1_000);
    history = pushRichTextTypingHistory(history, "<p>abc</p>", 1_400);
    history = pushRichTextTypingHistory(history, "<p>abcd</p>", 1_900);
    expect(history.past).toEqual(["<p>a</p>"]);
    expect(history.present).toBe("<p>abcd</p>");
    expect(undoRichTextHistory(history).present).toBe("<p>a</p>");
    // Past the window the burst opens a new step.
    history = pushRichTextTypingHistory(history, "<p>abcde</p>", 5_000);
    expect(history.past).toEqual(["<p>a</p>", "<p>abcd</p>"]);
  });

  it("never coalesces typing into a preceding discrete command", () => {
    let history = createRichTextHistory("<p>a</p>");
    history = pushRichTextCommandHistory(history, "<p><strong>a</strong></p>");
    // 10 ms later: still its own step (commands do not seed the window).
    history = pushRichTextTypingHistory(history, "<p><strong>a</strong>x</p>", 10);
    expect(history.past).toEqual(["<p>a</p>", "<p><strong>a</strong></p>"]);
    expect(undoRichTextHistory(history).present).toBe(
      "<p><strong>a</strong></p>",
    );
  });

  it("reset starts a fresh epoch with no steps", () => {
    let history = createRichTextHistory("<p>a</p>");
    history = pushRichTextCommandHistory(history, "<p>b</p>");
    const reset = resetRichTextHistory("<p>saved</p>");
    expect(reset.present).toBe("<p>saved</p>");
    expect(canUndoRichTextHistory(reset)).toBe(false);
    expect(canRedoRichTextHistory(reset)).toBe(false);
  });
});

describe("richTextHistoryShortcutAction (#9915)", () => {
  it("maps Ctrl/Cmd+Z to undo and Shift redo chords to redo", () => {
    expect(richTextHistoryShortcutAction({ key: "z", ctrlKey: true })).toBe("undo");
    expect(richTextHistoryShortcutAction({ key: "Z", metaKey: true })).toBe("undo");
    expect(
      richTextHistoryShortcutAction({ key: "z", ctrlKey: true, shiftKey: true }),
    ).toBe("redo");
    expect(richTextHistoryShortcutAction({ key: "y", ctrlKey: true })).toBe("redo");
    expect(richTextHistoryShortcutAction({ key: "Y", metaKey: true })).toBe("redo");
  });

  it("leaves unmodified and unrelated chords alone", () => {
    expect(richTextHistoryShortcutAction({ key: "z" })).toBeNull();
    expect(richTextHistoryShortcutAction({ key: "z", shiftKey: true })).toBeNull();
    expect(richTextHistoryShortcutAction({ key: "a", ctrlKey: true })).toBeNull();
    expect(richTextHistoryShortcutAction({ key: "Enter", metaKey: true })).toBeNull();
  });
});

describe("rich text snapshot restore (#9915)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    document.getSelection()?.removeAllRanges();
  });

  function makeTarget(html: string): HTMLElement {
    const el = document.createElement("div");
    el.innerHTML = html;
    document.body.appendChild(el);
    return el;
  }

  it("restores a sanitized snapshot and reports the change", () => {
    const target = makeTarget("<p>About the site</p>");
    const changed = restoreRichHtmlSnapshot(
      target,
      '<p>About <strong>the site</strong></p><script>alert(1)</script><p onclick="alert(1)">x</p>',
      null,
    );
    expect(changed).toBe(true);
    expect(target.innerHTML).toContain("<strong>the site</strong>");
    expect(target.querySelector("script")).toBeNull();
    expect(target.querySelector("p[onclick]")).toBeNull();
  });

  it("reports no change when the restored markup already matches", () => {
    const target = makeTarget("<p>About the site</p>");
    expect(restoreRichHtmlSnapshot(target, "<p>About the site</p>", null)).toBe(
      false,
    );
    expect(target.innerHTML).toBe("<p>About the site</p>");
  });

  it("captures the caret text offset and restores it clamped", () => {
    const target = makeTarget("<p>About the site</p>");
    const text = target.querySelector("p")?.firstChild;
    expect(text).toBeTruthy();
    const range = document.createRange();
    range.setStart(text as Node, 6);
    range.collapse(true);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    expect(captureRichTextOffset(target)).toBe(6);

    expect(
      restoreRichHtmlSnapshot(target, "<p>Back again</p>", 6),
    ).toBe(true);
    const restored = document.getSelection();
    expect(restored?.anchorNode?.textContent).toBe("Back again");
    expect(restored?.anchorOffset).toBe(6);

    // An offset past the new text end clamps to the final text node end.
    restoreRichHtmlSnapshot(target, "<p>Short</p>", 999);
    expect(document.getSelection()?.anchorOffset).toBe(5);
  });

  it("returns null offset when the selection lives outside the region", () => {
    const target = makeTarget("<p>About</p>");
    const outside = makeTarget("<p>Elsewhere</p>");
    const text = outside.querySelector("p")?.firstChild as Node;
    const range = document.createRange();
    range.setStart(text, 2);
    range.collapse(true);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    expect(captureRichTextOffset(target)).toBeNull();
  });
});
