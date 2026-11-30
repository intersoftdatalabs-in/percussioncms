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

/**
 * Table-paste corpus for the #5622 table-paste parity slice (#7395).
 *
 * <p>Each entry is raw clipboard HTML as Word, Excel, or a spreadsheet web
 * app provides it: Word/Excel markup carries Office namespaces,
 * {@code mso-*} classes and styles, and {@code o:p} markers (rewritten by
 * {@code sanitizeWordPastedHtml}); clean spreadsheet markup (Google
 * Sheets-style {@code <table>}) passes the sanitizer byte-identical and
 * still lands as a real TipTap table because the editor schema parses
 * plain {@code table}/{@code th}/{@code td} natively.</p>
 *
 * <p>The parity test ({@code tiptapTablePaste.test.ts}) asserts each entry
 * sanitizes to the listed fragments — and that the sanitized output parses
 * through a real TipTap editor into real tables (header rows as
 * {@code th}, merged cells kept, nested tables kept as real nested
 * tables with their own captions).</p>
 */

export interface TablePasteCorpusEntry {
  /** Short label used as the Vitest case name. */
  name: string;
  /** Raw clipboard HTML as the browser provides it on paste. */
  html: string;
  /** Fragments the sanitized output must contain. */
  mustContain: string[];
  /** Fragments the sanitized output must not contain. */
  mustNotContain: string[];
}

const WORD_HEAD =
  '<html xmlns:o="urn:schemas-microsoft-com:office:office" ' +
  'xmlns:w="urn:schemas-microsoft-com:office:word"><head>' +
  "<style><!-- p.MsoNormal { mso-style-name: Normal; } --></style>" +
  "<xml><w:WordDocument><w:View>Normal</w:View></w:WordDocument></xml></head><body>";

const WORD_TAIL = "</body></html>";

export const TABLE_PASTE_CORPUS: readonly TablePasteCorpusEntry[] = [
  {
    name: "word table with header row",
    html:
      WORD_HEAD +
      '<table class="MsoTable" border="1" cellpadding="0" style="mso-x: 1;">' +
      "<tbody><tr><th>Product</th><th>Price</th></tr>" +
      '<tr><td style="mso-y: 2;">Apple<o:p></o:p></td><td>1</td></tr>' +
      "<tr><td>Banana</td><td>2</td></tr></tbody></table>" +
      WORD_TAIL,
    mustContain: ["<table>", "<th>Product</th>", "<th>Price</th>", "<td>Apple</td>", "<td>2</td>"],
    mustNotContain: ["mso-", "Mso", "o:p", "<style", "border=", "cellpadding=", "<td>Product</td>"],
  },
  {
    name: "word thead data cells promote to header cells",
    html:
      WORD_HEAD +
      '<table class="MsoTable"><thead><tr><td>Name</td><td>Value</td></tr></thead>' +
      "<tbody><tr><td>Alpha</td><td>1</td></tr></tbody></table>" +
      WORD_TAIL,
    mustContain: ["<table>", "<th>Name</th>", "<th>Value</th>", "<td>Alpha</td>"],
    mustNotContain: ["mso-", "<thead>", "<td>Name</td>"],
  },
  {
    name: "word table with merged cells",
    html:
      WORD_HEAD +
      '<table class="MsoTable"><tbody>' +
      '<tr><td colspan="2">Spans two</td></tr>' +
      '<tr><td rowspan="2">Tall</td><td>Side</td></tr>' +
      "<tr><td>Bottom</td></tr></tbody></table>" +
      WORD_TAIL,
    mustContain: ['<td colspan="2">Spans two</td>', '<td rowspan="2">Tall</td>', "<td>Bottom</td>"],
    mustNotContain: ["mso-"],
  },
  {
    name: "word table with bogus spans drops the span, keeps the cells",
    html:
      WORD_HEAD +
      '<table class="MsoTable"><tbody>' +
      '<tr><td colspan="0">Zero</td><td rowspan="wide">Wide</td></tr>' +
      '<tr><td colspan="">Empty</td><td>Plain</td></tr></tbody></table>' +
      WORD_TAIL,
    mustContain: ["<td>Zero</td>", "<td>Wide</td>", "<td>Empty</td>", "<td>Plain</td>"],
    mustNotContain: ["colspan=", "rowspan=", "mso-"],
  },
  {
    name: "word nested table stays a real nested table",
    html:
      WORD_HEAD +
      '<table class="MsoTable"><tbody><tr><td>Outer' +
      "<table><tbody><tr><td>Inner one</td><td>Inner two</td></tr></tbody></table>" +
      "</td></tr></tbody></table>" +
      WORD_TAIL,
    mustContain: ["<table>", "<td><p>Outer</p><table>", "<td>Inner one</td>", "Outer"],
    mustNotContain: ["mso-", "[Nested table]"],
  },
  {
    name: "word captioned table keeps a real leading caption",
    html:
      WORD_HEAD +
      '<table class="MsoTable"><caption>Quarterly sales</caption>' +
      "<tbody><tr><td>Q1</td></tr></tbody></table>" +
      WORD_TAIL,
    mustContain: ["<table>", "<caption>Quarterly sales</caption>", "<td>Q1</td>"],
    mustNotContain: ["mso-", 'class="MsoTable"'],
  },
  {
    name: "word nested captioned table keeps a real nested caption",
    html:
      WORD_HEAD +
      '<table class="MsoTable"><tbody><tr><td>Outer' +
      "<table><caption>Inner caption</caption><tbody>" +
      "<tr><td>Inner one</td></tr></tbody></table>" +
      "</td></tr></tbody></table>" +
      WORD_TAIL,
    mustContain: ["<table>", "<caption>Inner caption</caption>", "Inner one", "Outer"],
    mustNotContain: ["<p>Inner caption</p>", "mso-", "[Nested table]"],
  },
  {
    name: "excel table with office namespaces and string cells",
    html:
      '<html xmlns:o="urn:schemas-microsoft-com:office:office" ' +
      'xmlns:x="urn:schemas-microsoft-com:office:excel"><head>' +
      "<style><!-- .xl1 { mso-style-name: x; } --></style>" +
      "<xml><x:ExcelWorkbook><x:Sheets /></x:ExcelWorkbook></xml></head><body>" +
      '<table border="0" cellpadding="0" cellspacing="0"><tbody>' +
      '<tr><td class="xl1" x:str="">Item</td><td class="xl1" x:num="">3</td></tr>' +
      '<tr><td class="xl1" colspan="2">Note</td></tr></tbody></table></body></html>',
    mustContain: ["<table>", "<td>Item</td>", "<td>3</td>", '<td colspan="2">Note</td>'],
    mustNotContain: ["mso-", "x:", "ExcelWorkbook", "class=", "border=", "cellpadding="],
  },
  {
    name: "spreadsheet table passes through as a real table",
    html:
      '<table><thead><tr><th>City</th><th>Pop</th></tr></thead>' +
      "<tbody><tr><td>Paris</td><td>2M</td></tr></tbody></table>",
    mustContain: ["<table>", "<th>City</th>", "<td>Paris</td>"],
    mustNotContain: [],
  },
];
