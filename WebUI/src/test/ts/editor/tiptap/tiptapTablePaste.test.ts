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
import {
  NESTED_TABLE_FALLBACK_MARKER,
  sanitizeWordPastedHtml,
} from "../../../../main/ts/editor/tiptap/tiptapWordPaste";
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

  it("flattens nested tables to a single table behind the named marker", () => {
    const entry = TABLE_PASTE_CORPUS.find(
      (e) => e.name === "word nested table flattens behind a named marker",
    );
    const sanitized = sanitizeWordPastedHtml(entry.html);
    expect(tableCount(sanitized)).toBe(1);
    const doc = parseAsEditorDocument(sanitized);
    expect(tableCount(doc)).toBe(1);
    expect(doc).toContain(NESTED_TABLE_FALLBACK_MARKER);
    expect(doc).toContain("Inner one");
    expect(doc).toContain("Inner two");
    expect(doc).toContain("Outer");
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

  it("hoists a nested-table caption ahead of the flattening so no text is lost", () => {
    const entry = TABLE_PASTE_CORPUS.find(
      (e) => e.name === "word nested captioned table hoists the nested caption",
    );
    const sanitized = sanitizeWordPastedHtml(entry.html);
    expect(sanitized).toContain("<p>Inner caption</p>");
    expect(sanitized).not.toContain("<caption>");
    const doc = parseAsEditorDocument(sanitized);
    expect(doc).toContain("Inner caption");
    expect(doc).toContain(NESTED_TABLE_FALLBACK_MARKER);
    expect(tableCount(doc)).toBe(1);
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

  it("keeps flattened nested-cell boundaries apart (Codex P2)", () => {
    const word =
      '<html xmlns:o="urn:schemas-microsoft-com:office:office"><body>' +
      "<table><tbody><tr><td>Outer<table><tbody>" +
      "<tr><td><b>First</b></td><td><b>Second</b></td></tr>" +
      "</tbody></table></td></tr></tbody></table>" +
      "</body></html>";
    const sanitized = sanitizeWordPastedHtml(word);
    expect(tableCount(sanitized)).toBe(1);
    expect(sanitized).toContain("<p><b>First</b></p>");
    expect(sanitized).toContain("<p><b>Second</b></p>");
    const doc = parseAsEditorDocument(sanitized);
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

  it("keeps div-wrapped nested-cell boundaries apart (Codex P2)", () => {
    const word =
      '<html xmlns:o="urn:schemas-microsoft-com:office:office"><body>' +
      "<table><tbody><tr><td>Outer<table><tbody>" +
      "<tr><td><div>First</div></td><td><div>Second</div></td></tr>" +
      "</tbody></table></td></tr></tbody></table>" +
      "</body></html>";
    const sanitized = sanitizeWordPastedHtml(word);
    expect(tableCount(sanitized)).toBe(1);
    expect(sanitized).not.toContain("FirstSecond");
    const doc = parseAsEditorDocument(sanitized);
    expect(doc).toContain(NESTED_TABLE_FALLBACK_MARKER);
    expect(doc).toContain("First");
    expect(doc).toContain("Second");
    expect(doc).not.toContain("FirstSecond");
  });
});
