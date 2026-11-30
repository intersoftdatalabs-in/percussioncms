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
 * Active-cell highlight for TipTap table Tab traversal (#7403, epic #5622).
 *
 * <p>Proves the selection-object → hook contract of the caret-cell plugin:
 * a caret {@code TextSelection} inside a table cell (the state
 * {@code goToNextCell} leaves behind on every Tab/Shift+Tab stop) decorates
 * exactly that cell with the {@code caretCell} hook — the class the #7403
 * overlay keys off — while a caret outside tables leaves no hook, a
 * {@code CellSelection} stays {@code selectedCell}-only (no double paint),
 * and the hook never leaks into stored markup (decoration-only, zero
 * round-trip drift).</p>
 */

import { Editor } from "@tiptap/core";
import { CellSelection } from "prosemirror-tables";
import { render } from "@testing-library/react";
import React from "react";
import { describe, expect, it } from "vitest";
import {
  CARET_CELL_CLASS,
  findCaretCell,
} from "../../../../main/ts/editor/tiptap/tiptapCaretCell";
import { createTipTapEditorExtensions } from "../../../../main/ts/editor/tiptap/tiptapSetup";
import { TipTapToolbar } from "../../../../main/ts/editor/tiptap/TipTapToolbar";

const TABLE_HTML =
  "<table><tbody>" +
  "<tr><td><p>A1</p></td><td><p>A2</p></td></tr>" +
  "<tr><td><p>B1</p></td><td><p>B2</p></td></tr>" +
  "</tbody></table>";

function makeEditor(html = "<p>Hello</p>"): Editor {
  return new Editor({
    extensions: createTipTapEditorExtensions(),
    content: html,
  });
}

/** Position just inside the text node holding the given cell text. */
function textPos(editor: Editor, text: string): number {
  let found = -1;
  editor.state.doc.descendants((node, pos) => {
    if (found < 0 && node.isText && node.text === text) {
      found = pos + 1;
    }
    return found < 0;
  });
  expect(found).toBeGreaterThan(0);
  return found;
}

/** Positions of every table cell (td/th) in document order. */
function cellPositions(editor: Editor): number[] {
  const found: number[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "tableCell" || node.type.name === "tableHeader") {
      found.push(pos);
    }
    return true;
  });
  return found;
}

function caretHooks(editor: Editor): Element[] {
  return Array.from(editor.view.dom.querySelectorAll(`.${CARET_CELL_CLASS}`));
}

describe("TipTap caret-cell highlight (#7403)", () => {
  it("marks the caret cell on Tab-traversal stops (text selection → hook)", () => {
    const editor = makeEditor(TABLE_HTML);
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      // A Tab stop lands a collapsed caret inside the cell: the plugin
      // decorates exactly that cell, keyed for the #7403 overlay.
      editor.commands.setTextSelection(textPos(editor, "A2"));
      const found = findCaretCell(editor.state);
      expect(found).not.toBeNull();
      expect(editor.state.doc.textBetween(found!.pos, found!.pos + found!.node.nodeSize)).toContain(
        "A2",
      );
      const marked = caretHooks(editor);
      expect(marked.length).toBe(1);
      expect(marked[0].textContent).toContain("A2");
      // Moving the caret to another stop repaints exactly one cell.
      editor.commands.setTextSelection(textPos(editor, "B1"));
      const repainted = caretHooks(editor);
      expect(repainted.length).toBe(1);
      expect(repainted[0].textContent).toContain("B1");
    } finally {
      editor.destroy();
    }
  });

  it("leaves no hook when the caret sits outside any table", () => {
    const editor = makeEditor(`<p>Before</p>${TABLE_HTML}`);
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      editor.commands.setTextSelection(textPos(editor, "Before"));
      expect(findCaretCell(editor.state)).toBeNull();
      expect(caretHooks(editor).length).toBe(0);
    } finally {
      editor.destroy();
    }
  });

  it("stays selectedCell-only under a CellSelection (no double paint)", () => {
    const editor = makeEditor(TABLE_HTML);
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      const cells = cellPositions(editor);
      expect(cells.length).toBe(4);
      editor.view.dispatch(
        editor.state.tr.setSelection(
          CellSelection.create(editor.state.doc, cells[0], cells[1]),
        ),
      );
      // The keyboard cell-range selection keeps its #7394 hook on both
      // spanned cells and gains no caretCell overlay on top.
      expect(
        editor.view.dom.querySelectorAll(".selectedCell").length,
      ).toBe(2);
      expect(findCaretCell(editor.state)).toBeNull();
      expect(caretHooks(editor).length).toBe(0);
    } finally {
      editor.destroy();
    }
  });

  it("never leaks the hook into stored markup (decoration-only)", () => {
    const editor = makeEditor(TABLE_HTML);
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      editor.commands.setTextSelection(textPos(editor, "B2"));
      expect(caretHooks(editor).length).toBe(1);
      expect(editor.getHTML()).not.toContain(CARET_CELL_CLASS);
    } finally {
      editor.destroy();
    }
  });
});
