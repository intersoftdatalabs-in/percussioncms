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
 * <p>The #7394 {@code .selectedCell} overlay keys off the prosemirror-tables
 * {@code selectedCell} hook, which decorates only {@code CellSelection}
 * (keyboard cell-range selection via Shift+Arrow, mouse drag). Plain
 * Tab/Shift+Tab traversal moves a {@code TextSelection} ({@code goToNextCell}),
 * so those stops were caret-only. This extension decorates the table cell
 * around a caret {@code TextSelection} with the {@code caretCell} hook class,
 * which shares the #7394 overlay styles — each Tab stop paints the landed
 * cell alongside the caret.</p>
 *
 * <p>Decorations are view-only: they never serialize into stored markup, so
 * the table round-trip corpus stays zero-drift (proven in
 * {@code tiptapCaretCell.test.ts} and the #7393 parity corpus).</p>
 */

import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

/** Hook class painted on the cell holding the caret selection. */
export const CARET_CELL_CLASS = "caretCell";

/** A table cell (td/th) holding the caret selection, with its document position. */
export interface CaretCell {
  pos: number;
  node: PMNode;
}

/**
 * Locate the table cell around a caret selection.
 *
 * @param state the current editor state.
 * @returns the cell position and node, or {@code null} when the selection
 * is a {@code CellSelection} (already covered by the #7394
 * {@code selectedCell} overlay) or sits outside any table cell.
 */
export function findCaretCell(state: EditorState): CaretCell | null {
  const { selection } = state;
  // A CellSelection already carries the selectedCell overlay on every
  // spanned cell — adding caretCell on top would double-paint.
  if (selection instanceof CellSelection) {
    return null;
  }
  const { $from } = selection;
  for (let d = $from.depth; d > 0; d -= 1) {
    const node = $from.node(d);
    const role = node.type.spec.tableRole;
    if (role === "cell" || role === "header_cell") {
      return { pos: $from.before(d), node };
    }
  }
  return null;
}

const caretCellPluginKey = new PluginKey("percCaretCell");

/** View-only ProseMirror plugin decorating the caret cell. */
export function caretCellPlugin(): Plugin {
  return new Plugin({
    key: caretCellPluginKey,
    props: {
      decorations(state: EditorState) {
        const found = findCaretCell(state);
        if (!found) {
          return null;
        }
        return DecorationSet.create(state.doc, [
          Decoration.node(found.pos, found.pos + found.node.nodeSize, {
            class: CARET_CELL_CLASS,
          }),
        ]);
      },
    },
  });
}

/**
 * TipTap extension wiring the caret-cell plugin into the shared editor.
 * Registered in {@code createTipTapEditorExtensions} so the live widget,
 * the round-trip harness, and every Vitest editor carry the highlight.
 */
export const PercCaretCell = Extension.create({
  name: "percCaretCell",
  addProseMirrorPlugins() {
    return [caretCellPlugin()];
  },
});
