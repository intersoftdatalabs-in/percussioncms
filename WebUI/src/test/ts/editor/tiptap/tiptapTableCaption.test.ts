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
 * TipTap table-caption editing (#7448, slice 1 of the #5622 table
 * follow-ons).
 *
 * <p>Proves the caption slot at the schema level: the caption rides as a
 * plain-text table attribute (never a child node, so the
 * {@code prosemirror-tables} row model stays intact), stored
 * {@code <caption>} markup parses to the attribute and serializes back
 * ahead of the rows with zero drift, the set/delete commands write the
 * attribute on the selected table (and refuse outside tables), an empty set
 * removes the caption, structure commands keep working on captioned
 * tables, and the edit surface shows the caption as a real
 * {@code <caption>} element.</p>
 */

import { Editor } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import {
  normalizeHtmlForRoundTrip,
  roundTripHtmlFragment,
} from "../../../../main/ts/editor/tiptap/tiptapRoundTrip";
import { createTipTapEditorExtensions } from "../../../../main/ts/editor/tiptap/tiptapSetup";
import { getTableCaptionText } from "../../../../main/ts/editor/tiptap/tiptapTableCaption";

function makeEditor(html: string): Editor {
  return new Editor({
    extensions: createTipTapEditorExtensions(),
    content: html,
  });
}

const CAPTIONED =
  "<table><caption>Quarterly results</caption>" +
  "<tr><th>Name</th><th>Value</th></tr>" +
  "<tr><td>Alpha</td><td>1</td></tr></table>";

/**
 * Place the caret inside the first text run containing {@code needle} —
 * caption commands resolve the table from the selection depth, so the
 * caret must sit inside the table, not at the document edges.
 */
function caretInto(editor: Editor, needle: string): void {
  let pos = -1;
  editor.state.doc.descendants((node, p) => {
    if (pos === -1 && node.isText && (node.text ?? "").includes(needle)) {
      pos = p + 1;
    }
  });
  expect(pos, `needle ${needle} not found`).toBeGreaterThan(-1);
  editor.commands.setTextSelection(pos);
}

describe("TipTap table captions (#7448)", () => {
  it("round-trips a stored caption with zero drift", () => {
    const roundTripped = roundTripHtmlFragment(CAPTIONED);
    expect(roundTripped).toContain("<caption>Quarterly results</caption>");
    expect(normalizeHtmlForRoundTrip(roundTripped)).toBe(
      normalizeHtmlForRoundTrip(CAPTIONED),
    );
  });

  it("serializes the caption as the first child of the table, ahead of the rows", () => {
    const editor = makeEditor(CAPTIONED);
    try {
      const html = editor.getHTML();
      const captionIndex = html.indexOf("<caption>");
      // The stock table renderer wraps rows in <tbody>: the caption must
      // never land inside the table body.
      expect(captionIndex).toBeGreaterThan(-1);
      expect(captionIndex).toBeLessThan(html.indexOf("<tbody>"));
      expect(captionIndex).toBeLessThan(html.indexOf("<tr>"));
    } finally {
      editor.destroy();
    }
  });

  it("reads the selected table's caption text", () => {
    const editor = makeEditor(CAPTIONED);
    try {
      caretInto(editor, "Alpha");
      expect(getTableCaptionText(editor)).toBe("Quarterly results");
    } finally {
      editor.destroy();
    }
  });

  it("reports an empty caption when the table has none, null outside tables", () => {
    const editor = makeEditor("<table><tr><td>Plain</td></tr></table><p>After</p>");
    try {
      caretInto(editor, "Plain");
      expect(getTableCaptionText(editor)).toBe("");
      caretInto(editor, "After");
      expect(getTableCaptionText(editor)).toBeNull();
    } finally {
      editor.destroy();
    }
  });

  it("sets a caption on a caption-free table", () => {
    const editor = makeEditor("<table><tr><td>Plain</td></tr></table>");
    try {
      caretInto(editor, "Plain");
      expect(editor.commands.setTableCaption("Fresh caption")).toBe(true);
      const html = editor.getHTML();
      expect(html).toContain("<caption>Fresh caption</caption>");
      expect(html.indexOf("<caption>")).toBeLessThan(html.indexOf("<tr>"));
    } finally {
      editor.destroy();
    }
  });

  it("replaces an existing caption instead of stacking a second one", () => {
    const editor = makeEditor(CAPTIONED);
    try {
      caretInto(editor, "Alpha");
      expect(editor.commands.setTableCaption("Revised")).toBe(true);
      const html = editor.getHTML();
      expect(html).toContain("<caption>Revised</caption>");
      expect(html).not.toContain("Quarterly results");
      expect(html.match(/<caption>/g)?.length).toBe(1);
    } finally {
      editor.destroy();
    }
  });

  it("removes the caption on an empty set and on explicit delete", () => {
    const editor = makeEditor(CAPTIONED);
    try {
      caretInto(editor, "Alpha");
      expect(editor.commands.setTableCaption("   ")).toBe(true);
      expect(editor.getHTML()).not.toContain("<caption>");
      expect(editor.commands.deleteTableCaption()).toBe(false);
      caretInto(editor, "Alpha");
      expect(editor.commands.setTableCaption("Back")).toBe(true);
      caretInto(editor, "Alpha");
      expect(editor.commands.deleteTableCaption()).toBe(true);
      expect(editor.getHTML()).not.toContain("<caption>");
    } finally {
      editor.destroy();
    }
  });

  it("refuses caption commands outside tables", () => {
    const editor = makeEditor("<p>Just text</p>");
    try {
      editor.commands.focus("start");
      expect(editor.commands.setTableCaption("Nope")).toBe(false);
      expect(editor.commands.deleteTableCaption()).toBe(false);
      expect(editor.getHTML()).not.toContain("<caption>");
    } finally {
      editor.destroy();
    }
  });

  it("keeps structure commands working on captioned tables", () => {
    const editor = makeEditor(CAPTIONED);
    try {
      // A caption child node would break the prosemirror-tables row model
      // (RangeError: No cell with offset ... found); the attribute keeps
      // every structure command intact with the caption surviving each one.
      caretInto(editor, "Alpha");
      expect(editor.commands.addRowAfter()).toBe(true);
      expect((editor.getHTML().match(/<tr>/g) ?? []).length).toBe(3);
      expect(editor.getHTML()).toContain("<caption>Quarterly results</caption>");
      expect(editor.getHTML()).toContain("Alpha");
      caretInto(editor, "Alpha");
      expect(editor.commands.deleteRow()).toBe(true);
      const afterDelete = editor.getHTML();
      expect((afterDelete.match(/<tr>/g) ?? []).length).toBe(2);
      expect(afterDelete).toContain("<caption>Quarterly results</caption>");
      expect(afterDelete).not.toContain("Alpha");
      caretInto(editor, "Name");
      expect(editor.commands.addColumnAfter()).toBe(true);
      caretInto(editor, "Name");
      expect(editor.commands.deleteColumn()).toBe(true);
      expect(editor.getHTML()).toContain("<caption>Quarterly results</caption>");
    } finally {
      editor.destroy();
    }
  });

  it("navigates captioned table cells with the Tab keymap", () => {
    const editor = makeEditor(CAPTIONED);
    try {
      caretInto(editor, "Alpha");
      expect(editor.commands.goToNextCell()).toBe(true);
      expect(editor.commands.goToPreviousCell()).toBe(true);
      expect(editor.getHTML()).toContain("<caption>Quarterly results</caption>");
    } finally {
      editor.destroy();
    }
  });

  it("shows the caption in the edit surface and removes the element when empty", () => {
    const editor = makeEditor(CAPTIONED);
    try {
      const caption = editor.view.dom.querySelector(
        "table > caption",
      ) as HTMLElement | null;
      expect(caption?.textContent).toBe("Quarterly results");
      // View-only: direct typing is refused so a caption can never look
      // edited while the PUT would still save the old text.
      expect(caption?.contentEditable).toBe("false");
      caretInto(editor, "Alpha");
      expect(editor.commands.setTableCaption("  ")).toBe(true);
      expect(editor.view.dom.querySelector("table > caption")).toBeNull();
    } finally {
      editor.destroy();
    }
  });

  it("stores caption text without inline marks (TinyMCE dialog parity)", () => {
    const html =
      "<table><caption>Quarterly <strong>results</strong></caption>" +
      "<tr><td>Alpha</td></tr></table>";
    const editor = makeEditor(html);
    try {
      caretInto(editor, "Alpha");
      expect(getTableCaptionText(editor)).toBe("Quarterly results");
      expect(editor.getHTML()).toContain("<caption>Quarterly results</caption>");
    } finally {
      editor.destroy();
    }
  });
});
