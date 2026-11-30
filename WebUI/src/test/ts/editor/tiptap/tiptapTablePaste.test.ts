/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import { sanitizeWordPastedHtml } from "../../../../main/ts/editor/tiptap/tiptapWordPaste";
import { createTipTapEditorExtensions } from "../../../../main/ts/editor/tiptap/tiptapSetup";
import {
  normalizeHtmlForRoundTrip,
  roundTripHtmlFragment,
} from "../../../../main/ts/editor/tiptap/tiptapRoundTrip";
import { TABLE_PASTE_CORPUS } from "./tiptapTablePasteCorpus";

/**
 * Parse sanitized paste output through the real editor schema — the same
 * extensions the host wires behind {@code transformPastedHTML} — and return
 * the serialized document.
 */
function parseAsEditorDocument(html: string): string {
  const editor = new Editor({
    extensions: createTipTapEditorExtensions(),
    content: `<p>Before</p>${html}<p>After</p>`,
  });
  try {
    return editor.getHTML();
  } finally {
    editor.destroy();
  }
}

function tableCount(html: string): number {
  return html.match(/<table[\s>]/g)?.length ?? 0;
}

describe("TipTap table paste parity (#7395 corpus)", () => {
  for (const entry of TABLE_PASTE_CORPUS) {
    it(`sanitizes the corpus entry: ${entry.name}`, () => {
      const out = sanitizeWordPastedHtml(entry.html);
      for (const fragment of entry.mustContain) {
        expect(out, `missing ${fragment}`).toContain(fragment);
      }
      for (const fragment of entry.mustNotContain) {
        expect(out, `leaked ${fragment}`).not.toContain(fragment);
      }
    });

    it(`round-trips the sanitized entry with zero drift: ${entry.name}`, () => {
      const sanitized = sanitizeWordPastedHtml(entry.html);
      expect(normalizeHtmlForRoundTrip(roundTripHtmlFragment(sanitized))).toBe(
        normalizeHtmlForRoundTrip(sanitized),
      );
    });
  }

  it("parses pasted header rows into real th cells", () => {
    const entry = TABLE_PASTE_CORPUS.find((e) => e.name === "word table with header row");
    const doc = parseAsEditorDocument(sanitizeWordPastedHtml(entry.html));
    expect(tableCount(doc)).toBe(1);
    expect(doc).toContain("<th>");
    expect(doc).toContain("Product");
    expect(doc).toContain("<td>");
    expect(doc).toContain("Apple");
  });

  it("parses promoted thead cells into real th cells", () => {
    const entry = TABLE_PASTE_CORPUS.find(
      (e) => e.name === "word thead data cells promote to header cells",
    );
    const doc = parseAsEditorDocument(sanitizeWordPastedHtml(entry.html));
    expect(tableCount(doc)).toBe(1);
    expect(doc).toContain("<th>");
    expect(doc).toContain("Name");
  });

  it("parses merged cells with their spans intact", () => {
    const entry = TABLE_PASTE_CORPUS.find((e) => e.name === "word table with merged cells");
    const doc = parseAsEditorDocument(sanitizeWordPastedHtml(entry.html));
    expect(tableCount(doc)).toBe(1);
    expect(doc).toContain('colspan="2"');
    expect(doc).toContain('rowspan="2"');
    expect(doc).toContain("Spans two");
  });

  it("parses a spreadsheet table into a real table", () => {
    const entry = TABLE_PASTE_CORPUS.find(
      (e) => e.name === "spreadsheet table passes through as a real table",
    );
    const sanitized = sanitizeWordPastedHtml(entry.html);
    expect(sanitized).toBe(entry.html);
    const doc = parseAsEditorDocument(sanitized);
    expect(tableCount(doc)).toBe(1);
    expect(doc).toContain("<th>");
    expect(doc).toContain("Paris");
  });

  it("keeps pasted nested tables as real nested tables (#7449)", () => {
    const entry = TABLE_PASTE_CORPUS.find(
      (e) => e.name === "word nested table stays a real nested table",
    );
    const sanitized = sanitizeWordPastedHtml(entry.html);
    expect(tableCount(sanitized)).toBe(2);
    expect(sanitized).not.toContain("[Nested table]");
    const doc = parseAsEditorDocument(sanitized);
    expect(tableCount(doc)).toBe(2);
    expect(doc).toContain("Inner one");
    expect(doc).toContain("Inner two");
    expect(doc).toContain("Outer");
    // The nested table sits inside the outer cell — still a table, not
    // flattened text.
    const parsed = new DOMParser().parseFromString(doc, "text/html");
    const tables = parsed.querySelectorAll("table");
    expect(tables.length).toBe(2);
    expect(tables[0].querySelector("td table")).not.toBeNull();
  });

  it("keeps a pasted caption as a real leading caption, not a paragraph", () => {
    const entry = TABLE_PASTE_CORPUS.find(
      (e) => e.name === "word captioned table keeps a real leading caption",
    );
    const sanitized = sanitizeWordPastedHtml(entry.html);
    // The caption stays inside the table, ahead of the rows.
    expect(sanitized.indexOf("<caption>")).toBeLessThan(sanitized.indexOf("<tr>"));
    expect(sanitized).toContain("<caption>Quarterly sales</caption>");
    const doc = parseAsEditorDocument(sanitized);
    expect(doc).toContain("<caption>Quarterly sales</caption>");
    expect(tableCount(doc)).toBe(1);
  });

  it("keeps a nested-table caption as the nested table's own caption (#7449)", () => {
    const entry = TABLE_PASTE_CORPUS.find(
      (e) => e.name === "word nested captioned table keeps a real nested caption",
    );
    const sanitized = sanitizeWordPastedHtml(entry.html);
    expect(sanitized).toContain("<caption>Inner caption</caption>");
    expect(sanitized).not.toContain("<p>Inner caption</p>");
    const doc = parseAsEditorDocument(sanitized);
    expect(tableCount(doc)).toBe(2);
    expect(doc).toContain("Inner caption");
    expect(doc).toContain("Inner one");
    // The caption belongs to the nested table — the outer table stays
    // caption-free, so each table keeps its own caption attribute.
    const parsed = new DOMParser().parseFromString(doc, "text/html");
    const tables = parsed.querySelectorAll("table");
    expect(tables.length).toBe(2);
    const directCaption = (table: Element): Element | null =>
      Array.from(table.children).find(
        (child) => child.tagName.toLowerCase() === "caption",
      ) ?? null;
    expect(directCaption(tables[0])).toBeNull();
    expect(directCaption(tables[1])?.textContent).toBe("Inner caption");
  });

  it("keeps a formatted cell sentence in one paragraph (Codex P2)", () => {
    const word =
      '<html xmlns:o="urn:schemas-microsoft-com:office:office"><body>' +
      "<table><tbody><tr><td>Hello <b>world</b>!</td></tr></tbody></table>" +
      "</body></html>";
    const sanitized = sanitizeWordPastedHtml(word);
    expect(sanitized).toContain("<td><p>Hello <b>world</b>!</p></td>");
    const doc = parseAsEditorDocument(sanitized);
    expect(doc).toContain("Hello");
    expect(doc).toContain("world");
  });

  it("keeps nested-cell boundaries apart as real nested cells (Codex P2)", () => {
    const word =
      '<html xmlns:o="urn:schemas-microsoft-com:office:office"><body>' +
      "<table><tbody><tr><td>Outer<table><tbody>" +
      "<tr><td><b>First</b></td><td><b>Second</b></td></tr>" +
      "</tbody></table></td></tr></tbody></table>" +
      "</body></html>";
    const sanitized = sanitizeWordPastedHtml(word);
    // Both tables survive: the boundary is structure, not grouping.
    expect(tableCount(sanitized)).toBe(2);
    expect(sanitized).toContain("<p><b>First</b></p>");
    expect(sanitized).toContain("<p><b>Second</b></p>");
    const doc = parseAsEditorDocument(sanitized);
    expect(tableCount(doc)).toBe(2);
    expect(doc).not.toMatch(/First\s*Second/);
    expect(doc).toContain("First");
    expect(doc).toContain("Second");
  });

  it("preserves whitespace between inline elements in cells (Codex P2)", () => {
    const word =
      '<html xmlns:o="urn:schemas-microsoft-com:office:office"><body>' +
      "<table><tbody><tr><td><b>Hello</b> <i>world</i></td></tr></tbody></table>" +
      "</body></html>";
    const sanitized = sanitizeWordPastedHtml(word);
    expect(sanitized).toContain("<p><b>Hello</b> <i>world</i></p>");
    const doc = parseAsEditorDocument(sanitized);
    expect(doc).toContain("Hello");
    expect(doc).toContain("world");
    expect(doc).not.toContain("Helloworld");
  });

  it("keeps div-wrapped nested-cell boundaries apart as real cells (Codex P2)", () => {
    const word =
      '<html xmlns:o="urn:schemas-microsoft-com:office:office"><body>' +
      "<table><tbody><tr><td>Outer<table><tbody>" +
      "<tr><td><div>First</div></td><td><div>Second</div></td></tr>" +
      "</tbody></table></td></tr></tbody></table>" +
      "</body></html>";
    const sanitized = sanitizeWordPastedHtml(word);
    expect(tableCount(sanitized)).toBe(2);
    expect(sanitized).not.toContain("FirstSecond");
    const doc = parseAsEditorDocument(sanitized);
    expect(tableCount(doc)).toBe(2);
    expect(doc).toContain("First");
    expect(doc).toContain("Second");
    expect(doc).not.toContain("FirstSecond");
  });

  it("inserts a nested table when insertTable runs inside a cell (#7449)", () => {
    const editor = new Editor({
      extensions: createTipTapEditorExtensions(),
      content: "<table><tbody><tr><td><p>Cell</p></td></tr></tbody></table>",
    });
    try {
      // The toolbar Insert-table button probes exactly this: enabled inside
      // a cell, and the command nests the new table in that cell.
      editor.commands.focus("end");
      expect(editor.can().insertTable({ rows: 2, cols: 2, withHeaderRow: false })).toBe(
        true,
      );
      editor.chain().insertTable({ rows: 2, cols: 2, withHeaderRow: false }).run();
      const doc = editor.getHTML();
      expect(tableCount(doc)).toBe(2);
      const parsed = new DOMParser().parseFromString(doc, "text/html");
      const tables = parsed.querySelectorAll("table");
      expect(tables.length).toBe(2);
      expect(tables[0].querySelector("td table")).not.toBeNull();
      // The nested table is editable content: its cells hold paragraphs.
      expect(tables[1].querySelectorAll("td").length).toBe(4);
    } finally {
      editor.destroy();
    }
  });

  it("structure commands and captions apply to the innermost table (#7449)", () => {
    const editor = new Editor({
      extensions: createTipTapEditorExtensions(),
      content:
        "<table><tbody><tr><td><p>Outer</p>" +
        "<table><tbody><tr><td><p>Inner</p></td></tr></tbody></table>" +
        "</td></tr></tbody></table>",
    });
    try {
      editor.commands.focus("end");
      expect(editor.can().addRowAfter()).toBe(true);
      editor.chain().addRowAfter().run();
      editor.chain().setTableCaption("Inner caption").run();
      const doc = editor.getHTML();
      expect(tableCount(doc)).toBe(2);
      expect(doc).toContain("<caption>Inner caption</caption>");
      const parsed = new DOMParser().parseFromString(doc, "text/html");
      const tables = parsed.querySelectorAll("table");
      expect(tables.length).toBe(2);
      const directCaption = (table: Element): Element | null =>
        Array.from(table.children).find(
          (child) => child.tagName.toLowerCase() === "caption",
        ) ?? null;
      // The row landed in the nested table; the outer table still has one
      // row and no caption.
      expect(tables[1].querySelectorAll("tr").length).toBe(2);
      expect(tables[0].querySelectorAll(":scope > tbody > tr").length).toBe(1);
      expect(directCaption(tables[0])).toBeNull();
      expect(directCaption(tables[1])?.textContent).toBe("Inner caption");
    } finally {
      editor.destroy();
    }
  });
});
