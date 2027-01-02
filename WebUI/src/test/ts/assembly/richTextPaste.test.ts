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

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bindRichTextPasteGuard,
  cleanPastedHtmlForRichText,
  handleRichTextPaste,
  plainTextToPasteHtml,
  type RichTextPasteEventLike,
} from "../../../main/ts/assembly/richTextPaste";

const WORD_PASTE =
  `<html xmlns:o="urn:schemas-microsoft-com:office:office" ` +
  `xmlns:w="urn:schemas-microsoft-com:office:word"><head>` +
  `<style><!-- p.MsoNormal { mso-style-name: Normal; } --></style></head><body>` +
  `<!--[if !supportLists]><span>balloon</span><![endif]-->` +
  `<p class="MsoNormal" style="mso-margin-top-alt: 0cm; text-align: center;">` +
  `<b>Quarterly</b> results<o:p></o:p></p>` +
  `<p class="MsoNormal">Visit <a href="https://example.com/report">the report</a><o:p></o:p></p>` +
  `<p class="MsoListParagraph" style="mso-list:l0 level1 lfo1;">` +
  `<span style="font-family:Symbol;">·</span> First point<o:p></o:p></p>` +
  `<p class="MsoListParagraph"><span>·</span> Second <b>point</b><o:p></o:p></p>` +
  `<table class="MsoTable"><tbody><tr><th>Head</th>` +
  `<td colspan="2">Wide cell</td></tr></tbody></table>` +
  `</body></html>`;

function htmlRegion(html = "<p>Existing</p>"): HTMLElement {
  const el = document.createElement("div");
  el.setAttribute("data-assembly-value", "html");
  el.setAttribute("contenteditable", "true");
  el.innerHTML = html;
  document.body.appendChild(el);
  return el;
}

function pasteEvent(html: string, text: string): RichTextPasteEventLike {
  return {
    clipboardData: {
      getData: (format: string) =>
        format === "text/html" ? html : format === "text/plain" ? text : "",
    },
    preventDefault: vi.fn(),
  };
}

function placeCaretAtEnd(el: HTMLElement): void {
  const range = el.ownerDocument.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const selection = el.ownerDocument.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

describe("richTextPaste (#9913)", () => {
  afterEach(() => {
    document.getSelection()?.removeAllRanges();
    document.body.innerHTML = "";
  });

  describe("cleanPastedHtmlForRichText", () => {
    it("reduces Word HTML to semantic markup without Office residue", () => {
      const out = cleanPastedHtmlForRichText(WORD_PASTE, document);
      expect(out).not.toContain("mso-");
      expect(out).not.toContain("Mso");
      expect(out).not.toContain("o:p");
      expect(out).not.toContain("<style");
      expect(out).not.toContain("balloon");
      expect(out).toContain("<b>Quarterly</b> results");
      expect(out).toContain("text-align: center");
      expect(out).toContain('href="https://example.com/report"');
      expect(out).toContain("<ul>");
      expect(out).toContain("<li>First point</li>");
      expect(out).toContain("<li>Second <b>point</b></li>");
      expect(out).toContain("<th>Head</th>");
      expect(out).toContain('<td colspan="2">Wide cell</td>');
    });

    it("strips unsafe elements, handlers, and schemes from non-Word HTML", () => {
      const dirty =
        `<p onclick="alert(1)">Safe text</p>` +
        `<script>alert(2)<\/script>` +
        `<img src="x" onerror="alert(3)">` +
        `<a href="javascript:alert(4)">bad link</a>` +
        `<a href="data:text/html,<b>x</b>">data link</a>` +
        `<iframe srcdoc="<p>framed</p>"></iframe>`;
      const out = cleanPastedHtmlForRichText(dirty, document);
      expect(out).not.toContain("<script");
      expect(out).not.toContain("<iframe");
      expect(out).not.toContain("onclick");
      expect(out).not.toContain("onerror");
      expect(out).not.toContain("javascript:");
      expect(out).not.toContain("data:text/html");
      expect(out).not.toContain("srcdoc");
      expect(out).toContain("Safe text");
      expect(out).toContain("bad link");
      expect(out).toContain("data link");
    });

    it("keeps ordinary rich tags on the non-Word path", () => {
      const clean =
        `<h3>Heading</h3><p>Text with <sup>note</sup> and <code>fn()</code></p>`;
      const out = cleanPastedHtmlForRichText(clean, document);
      expect(out).toContain("<h3>Heading</h3>");
      expect(out).toContain("<sup>note</sup>");
      expect(out).toContain("<code>fn()</code>");
    });

    it("returns empty for empty input", () => {
      expect(cleanPastedHtmlForRichText("", document)).toBe("");
    });
  });

  describe("plainTextToPasteHtml", () => {
    it("escapes markup-looking text and preserves line and paragraph breaks", () => {
      expect(plainTextToPasteHtml(`a <b>bold</b> & "quoted"\nnext\n\nnew para`)).toBe(
        `a &lt;b&gt;bold&lt;/b&gt; &amp; &quot;quoted&quot;<br>next<br><br>new para`,
      );
      expect(plainTextToPasteHtml("one\r\ntwo")).toBe("one<br>two");
      // Whitespace-only payloads and repeated blank lines are valid
      // content, preserved exactly instead of being swallowed.
      expect(plainTextToPasteHtml("   \n \n ")).toBe("   <br> <br> ");
      expect(plainTextToPasteHtml(" ")).toBe(" ");
      expect(plainTextToPasteHtml("a\n\n\nb")).toBe("a<br><br><br>b");
      expect(plainTextToPasteHtml("")).toBe("");
    });
  });

  describe("handleRichTextPaste", () => {
    it("inserts cleaned Word HTML at the caret and notifies input listeners", () => {
      const el = htmlRegion("<p>Existing</p>");
      placeCaretAtEnd(el);
      const onInput = vi.fn();
      el.addEventListener("input", onInput);
      const event = pasteEvent(WORD_PASTE, "plain fallback");
      expect(handleRichTextPaste(event, el)).toBe(true);
      expect(event.preventDefault).toHaveBeenCalledTimes(1);
      const html = el.innerHTML;
      expect(html).toContain("Existing");
      expect(html).toContain("<b>Quarterly</b>");
      expect(html).toContain("<li>First point</li>");
      expect(html).not.toContain("MsoNormal");
      expect(html).not.toContain("mso-");
      expect(html).not.toContain("plain fallback");
      expect(onInput).toHaveBeenCalledTimes(1);
    });

    it("falls back to plain text when the HTML cleans to empty", () => {
      const el = htmlRegion("<p>Start</p>");
      placeCaretAtEnd(el);
      const event = pasteEvent(
        `<script>alert(1)<\/script><style>p{}</style>`,
        "plain words",
      );
      // sanitizeRichHtml drops script/style subtrees; nothing remains but
      // the plain rendition the clipboard also carries.
      expect(handleRichTextPaste(event, el)).toBe(true);
      expect(el.innerHTML).toContain("plain words");
      expect(el.innerHTML).not.toContain("<script");
    });

    it("swallows an unsafe-only HTML paste with no plain fallback", () => {
      const el = htmlRegion("<p>Start</p>");
      placeCaretAtEnd(el);
      const event = pasteEvent(`<script>alert(1)<\/script>`, "");
      expect(handleRichTextPaste(event, el)).toBe(true);
      expect(event.preventDefault).toHaveBeenCalledTimes(1);
      expect(el.innerHTML).toBe("<p>Start</p>");
    });

    it("inserts plain text as literal text when no HTML is offered", () => {
      const el = htmlRegion("<p>Start</p>");
      placeCaretAtEnd(el);
      const event = pasteEvent("", "line one\nline <two>");
      expect(handleRichTextPaste(event, el)).toBe(true);
      expect(el.textContent).toContain("line one");
      expect(el.textContent).toContain("line <two>");
      expect(el.querySelector("two")).toBeNull();
      expect(el.innerHTML).toContain("<br>");
      expect(el.innerHTML).toContain("&lt;two&gt;");
    });

    it("replaces the current selection instead of appending blindly", () => {
      const el = htmlRegion("<p>Replace me please</p>");
      const textNode = el.querySelector("p")?.firstChild as Text;
      const range = el.ownerDocument.createRange();
      range.setStart(textNode, 8);
      range.setEnd(textNode, 10);
      const selection = el.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      expect(handleRichTextPaste(pasteEvent("<b>new</b>", "new"), el)).toBe(true);
      expect(el.textContent).toBe("Replace new please");
      expect(el.querySelector("b")?.textContent).toBe("new");
    });

    it("pastes a whitespace-only plain payload over the selection", () => {
      const el = htmlRegion("<p>ab</p>");
      const textNode = el.querySelector("p")?.firstChild as Text;
      const range = el.ownerDocument.createRange();
      range.setStart(textNode, 1);
      range.setEnd(textNode, 2);
      const selection = el.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      expect(handleRichTextPaste(pasteEvent("", " "), el)).toBe(true);
      // The replacement is the pasted space, not a swallowed no-op.
      expect(el.textContent).toBe("a ");
    });

    it("leaves a Preview-Only (non-editable) region untouched", () => {
      const el = htmlRegion("<p>Preview</p>");
      // setPreviewOnly strips contenteditable but keeps the value marker.
      el.contentEditable = "false";
      const event = pasteEvent("<b>x</b>", "x");
      expect(handleRichTextPaste(event, el)).toBe(false);
      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(el.innerHTML).toBe("<p>Preview</p>");
    });

    it("leaves non-HTML overlay nodes and empty payloads to the default", () => {
      const textEl = htmlRegion("<p>Text field</p>");
      textEl.setAttribute("data-assembly-value", "text");
      const event = pasteEvent("<b>x</b>", "x");
      expect(handleRichTextPaste(event, textEl)).toBe(false);
      expect(event.preventDefault).not.toHaveBeenCalled();

      const htmlEl = htmlRegion("<p>Html field</p>");
      const empty = pasteEvent("", "");
      expect(handleRichTextPaste(empty, htmlEl)).toBe(false);
      expect(empty.preventDefault).not.toHaveBeenCalled();
    });
  });

  describe("bindRichTextPasteGuard", () => {
    it("binds once across repaints so one paste inserts once", () => {
      const el = htmlRegion("<p>Start</p>");
      bindRichTextPasteGuard(el);
      bindRichTextPasteGuard(el);
      placeCaretAtEnd(el);
      const paste = new Event("paste", { bubbles: true, cancelable: true }) as Event & {
        clipboardData: RichTextPasteEventLike["clipboardData"];
      };
      paste.clipboardData = {
        getData: (format: string) =>
          format === "text/html" ? "<b>Once</b>" : "Once",
      };
      el.dispatchEvent(paste);
      expect(el.innerHTML.match(/Once/g) ?? []).toHaveLength(1);
      expect(paste.defaultPrevented).toBe(true);
    });

    it("inserts once when HTML regions are nested (inner owns the paste)", () => {
      const outer = htmlRegion("<p>Outer</p>");
      const inner = document.createElement("div");
      inner.setAttribute("data-assembly-value", "html");
      inner.setAttribute("contenteditable", "true");
      inner.innerHTML = "<p>Inner</p>";
      outer.appendChild(inner);
      bindRichTextPasteGuard(outer);
      bindRichTextPasteGuard(inner);
      placeCaretAtEnd(inner);
      const paste = new Event("paste", { bubbles: true, cancelable: true }) as Event & {
        clipboardData: RichTextPasteEventLike["clipboardData"];
      };
      paste.clipboardData = {
        getData: (format: string) =>
          format === "text/html" ? "<b>Once</b>" : "Once",
      };
      inner.dispatchEvent(paste);
      expect(outer.innerHTML.match(/Once/g) ?? []).toHaveLength(1);
      expect(paste.defaultPrevented).toBe(true);
    });

    it("does not claim a paste that originated in a nested non-HTML control", () => {
      const outer = htmlRegion("<p>Outer</p>");
      const input = document.createElement("input");
      input.setAttribute("value", "nested");
      outer.appendChild(input);
      bindRichTextPasteGuard(outer);
      const paste = new Event("paste", { bubbles: true, cancelable: true }) as Event & {
        clipboardData: RichTextPasteEventLike["clipboardData"];
      };
      paste.clipboardData = {
        getData: (format: string) =>
          format === "text/html" ? "<b>Hijacked</b>" : "Hijacked",
      };
      input.dispatchEvent(paste);
      expect(outer.innerHTML).not.toContain("Hijacked");
      expect(paste.defaultPrevented).toBe(false);
    });
  });
});
