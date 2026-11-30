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
 * TipTap table-caption editing for #5622 (slice #7448).
 *
 * <p>The bundled {@code @tiptap/extension-table} schema models a table as
 * {@code tableRow+} with no caption slot, so stored {@code <caption>}
 * elements were unrepresentable: Word-paste preparation hoisted caption
 * text to a paragraph ahead of the table (#7395) and the toolbar offered no
 * caption editing.</p>
 *
 * <p>The caption is stored as a plain-text {@code caption} attribute on the
 * table node — never as a child node. A caption child would break the
 * {@code prosemirror-tables} row model ({@code TableMap} counts children
 * as rows, so structure commands throw {@code RangeError} on captioned
 * tables) and the stock table renderer wraps every child in
 * {@code <tbody>}, which is invalid caption placement. The attribute keeps
 * the row model untouched: every structure command, the Tab keymap, and
 * the caret-cell overlay behave identically on captioned and
 * caption-free tables. Parsing reads the first direct {@code <caption>}
 * child — detaching it so the body still parses as rows only —
 * (TinyMCE table dialogs store plain-text captions, so inline marks
 * normalize to text); serialization emits the caption as the first child
 * of {@code <table>}, ahead of the rows. The caption persists through the
 * existing {@code PUT /services/itemmanagement/item/fields/{id}} path with
 * zero drift on reload.</p>
 *
 * <p>The edit surface shows the caption through a table view that renders
 * the attribute as a real {@code <caption>} element: what the author sees
 * is what the PUT stores. An empty caption removes it, mirroring the link
 * dialog's empty-address-removes contract.</p>
 */

import { type Editor } from "@tiptap/core";
import { Table } from "@tiptap/extension-table";
import type { TableOptions } from "@tiptap/extension-table";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { DOMOutputSpec } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { EditorView, NodeView } from "@tiptap/pm/view";

/** Plain-text caption stored on the table node (TinyMCE-dialog parity). */
export const TABLE_CAPTION_ATTR = "caption";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tableCaption: {
      /**
       * Set the caption of the table enclosing the selection. An empty
       * value removes the caption instead.
       */
      setTableCaption: (text: string) => ReturnType;
      /** Remove the caption of the table enclosing the selection. */
      deleteTableCaption: () => ReturnType;
    };
  }
}

/**
 * Read the caption text of the table enclosing the selection.
 *
 * @param editor the mounted TipTap editor.
 * @returns the caption text, an empty string when the table has no caption,
 *     or {@code null} when the selection is not inside a table.
 */
export function getTableCaptionText(editor: Editor): string | null {
  const found = findTable(editor.state);
  if (!found) {
    return null;
  }
  return readCaptionAttr(found.node);
}

function readCaptionAttr(tableNode: PMNode): string {
  return String(tableNode.attrs[TABLE_CAPTION_ATTR] ?? "");
}

/** Table node position and node for the table enclosing the selection. */
function findTable(state: EditorState): { pos: number; node: PMNode } | null {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.name === "table") {
      return { pos: $from.before(depth), node: $from.node(depth) };
    }
  }
  return null;
}

/**
 * Delete the caption of the selected table. Shared by the explicit delete
 * command and the empty-value set path (link-dialog parity) so both report
 * the same {@code can()} result.
 */
function removeCaption(
  state: EditorState,
  dispatch: ((tr: Transaction) => void) | undefined,
): boolean {
  const found = findTable(state);
  if (!found || !readCaptionAttr(found.node)) {
    return false;
  }
  if (dispatch) {
    dispatch(
      state.tr.setNodeMarkup(found.pos, undefined, {
        ...found.node.attrs,
        [TABLE_CAPTION_ATTR]: "",
      }),
    );
  }
  return true;
}

/**
 * Set the caption of the selected table, replacing the stored value. An
 * empty value removes the caption, mirroring the link dialog's
 * empty-address-removes contract.
 */
function applyCaptionText(
  state: EditorState,
  dispatch: ((tr: Transaction) => void) | undefined,
  text: string,
): boolean {
  const found = findTable(state);
  if (!found) {
    return false;
  }
  if (!text.trim()) {
    return removeCaption(state, dispatch);
  }
  if (!dispatch) {
    return true;
  }
  dispatch(
    state.tr.setNodeMarkup(found.pos, undefined, {
      ...found.node.attrs,
      [TABLE_CAPTION_ATTR]: text.trim(),
    }),
  );
  return true;
}

/** Read and detach the first direct {@code <caption>} child of a table element. */
function takeCaptionElement(table: HTMLElement): string {
  for (const child of Array.from(table.children)) {
    if (child instanceof HTMLElement && child.tagName.toLowerCase() === "caption") {
      const text = child.textContent ?? "";
      // Detach so the table body parses as rows only: the schema keeps the
      // caption as an attribute, and an unmatched <caption> child would
      // otherwise be force-wrapped into a bogus row. Parse input is always
      // a transient document (editor content strings, paste HTML), never
      // live editor DOM, so detaching here is side-effect free.
      child.remove();
      return text;
    }
  }
  return "";
}

/**
 * Insert a {@code <caption>} element before the {@code <tbody>} content
 * hole of a rendered table spec, so saved HTML keeps the caption as the
 * first child of {@code <table>} (never inside the table body).
 */
function spliceCaptionBeforeTbody(spec: DOMOutputSpec, caption: string): boolean {
  if (!Array.isArray(spec)) {
    return false;
  }
  const children = spec as unknown[];
  for (let index = 1; index < children.length; index += 1) {
    const child = children[index];
    if (Array.isArray(child) && child[0] === "tbody") {
      children.splice(index, 0, ["caption", caption]);
      return true;
    }
    if (spliceCaptionBeforeTbody(child as DOMOutputSpec, caption)) {
      return true;
    }
  }
  return false;
}

/**
 * Stock table view constructor (unexported by the package): subclassed in
 * {@code addNodeView} so the edit surface renders the caption attribute as
 * a real {@code <caption>} element ahead of the rows.
 */
type StockTableViewCtor = NonNullable<TableOptions["View"]>;

/**
 * Create the caption-displaying table view: the stock table view plus a
 * real {@code <caption>} element as the first child of the table element,
 * synced from the caption attribute. View-only: serialization goes through
 * {@code renderHTML}, never this DOM. No {@code update} override is
 * needed: a caption change alters node markup, so the stock
 * {@code sameMarkup} check recreates the view and the constructor
 * re-syncs; other updates leave the caption element alone.
 */
function createCaptionTableView(stockCtor: StockTableViewCtor): StockTableViewCtor {
  return class CaptionTableView extends stockCtor {
    declare table: HTMLTableElement;
    declare contentDOM: HTMLElement;

    private readonly captionEl: HTMLElement | null;

    constructor(
      node: PMNode,
      cellMinWidth: number,
      view: EditorView,
      htmlAttributes?: Record<string, unknown>,
    ) {
      super(node, cellMinWidth, view, htmlAttributes);
      // An empty caption renders no element at all (like an absent one),
      // so the live DOM never carries a stale hidden caption. A caption
      // change alters node markup, so the stock sameMarkup check recreates
      // the view and the constructor re-runs — no update override needed.
      const caption = readCaptionAttr(node);
      if (caption) {
        this.captionEl = document.createElement("caption");
        this.captionEl.textContent = caption;
        // View-only: direct typing here sits outside the row-body content
        // root, so the stock view ignores it and it would never persist.
        // The caption dialog is the edit path.
        this.captionEl.contentEditable = "false";
        this.table.insertBefore(this.captionEl, this.contentDOM);
      } else {
        this.captionEl = null;
      }
    }
  };
}

/**
 * Caption-aware table: the stock table schema plus a plain-text
 * {@code caption} attribute, caption parse/serialize, the caption
 * commands, and a view that shows the caption while editing.
 */
export const CaptionableTable = Table.configure({
  resizable: false,
}).extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      [TABLE_CAPTION_ATTR]: { default: "" },
    };
  },

  parseHTML() {
    return [
      {
        tag: "table",
        getAttrs: (element: string | HTMLElement) => {
          if (typeof element === "string") {
            return {};
          }
          return { [TABLE_CAPTION_ATTR]: takeCaptionElement(element) };
        },
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    // The caption serializes as a child element, never as a table
    // attribute: strip it from the attributes the stock renderer merges
    // onto the <table> element.
    const { [TABLE_CAPTION_ATTR]: _dropped, ...tableAttributes } = HTMLAttributes;
    void _dropped;
    const rendered = this.parent?.({ node, HTMLAttributes: tableAttributes });
    const fallback: DOMOutputSpec = ["table", 0];
    const spec = rendered ?? fallback;
    const caption = readCaptionAttr(node);
    if (caption) {
      spliceCaptionBeforeTbody(spec, caption);
    }
    return spec;
  },

  addCommands() {
    return {
      ...this.parent?.(),
      setTableCaption:
        (text: string) =>
        ({ state, dispatch }) => {
          return applyCaptionText(state, dispatch, text);
        },
      deleteTableCaption:
        () =>
        ({ state, dispatch }) => {
          return removeCaption(state, dispatch);
        },
    };
  },

  addNodeView() {
    const stockCtor = this.options.View ?? Table.options.View;
    if (!stockCtor) {
      return null;
    }
    const CaptionTableView = createCaptionTableView(stockCtor);
    return ({ node, view, HTMLAttributes }) => {
      return new CaptionTableView(
        node,
        this.options.cellMinWidth,
        view,
        HTMLAttributes as Record<string, unknown> | undefined,
      );
    };
  },
});
