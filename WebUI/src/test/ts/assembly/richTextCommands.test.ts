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

import { afterEach, describe, expect, it } from "vitest";
import {
  applyRichLink,
  clearRichFormatting,
  isSafeRichUrl,
  richInlineState,
  sanitizeRichHtml,
  toggleRichInline,
  toggleRichList,
} from "../../../main/ts/assembly/richTextCommands";

function region(html: string): HTMLElement {
  const el = document.createElement("div");
  el.innerHTML = html;
  document.body.appendChild(el);
  return el;
}

function selectContents(el: Element): void {
  const doc = el.ownerDocument;
  const range = doc.createRange();
  range.selectNodeContents(el);
  const selection = doc.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function clearSelection(): void {
  document.getSelection()?.removeAllRanges();
}

describe("richTextCommands", () => {
  afterEach(() => {
    clearSelection();
    document.body.innerHTML = "";
  });
  describe("isSafeRichUrl", () => {
    it("accepts http, mailto, relative, and anchor links", () => {
      expect(isSafeRichUrl("https://example.com/a")).toBe(true);
      expect(isSafeRichUrl("http://example.com")).toBe(true);
      expect(isSafeRichUrl("mailto:a@example.com")).toBe(true);
      expect(isSafeRichUrl("/Sites/Home")).toBe(true);
      expect(isSafeRichUrl("#section")).toBe(true);
    });

    it("rejects javascript, data, vbscript, and blank links", () => {
      expect(isSafeRichUrl("javascript:alert(1)")).toBe(false);
      expect(isSafeRichUrl("  JavaScript:alert(1)")).toBe(false);
      expect(isSafeRichUrl("java\tscript:alert(1)")).toBe(false);
      expect(isSafeRichUrl("java\nscript:alert(1)")).toBe(false);
      expect(isSafeRichUrl("data:text/html,<p>x</p>")).toBe(false);
      expect(isSafeRichUrl("vbscript:msgbox")).toBe(false);
      expect(isSafeRichUrl("")).toBe(false);
      expect(isSafeRichUrl("   ")).toBe(false);
    });
  });

  describe("sanitizeRichHtml", () => {
    it("strips foreign-namespace scripts, event handlers, and unsafe URLs", () => {
      const out = sanitizeRichHtml(
        `<svg onload="alert(1)"><script>alert(2)<\/script></svg>` +
          `<p onclick="alert(3)">Hello` +
          `<a xlink:href="javascript:alert(4)">link</a> <b>bold</b></p>` +
          `<iframe srcdoc="<p>framed</p>"></iframe>`,
        document,
      );
      expect(out).not.toContain("<script");
      expect(out).not.toContain("<iframe");
      expect(out).not.toContain("onclick");
      expect(out).not.toContain("onload");
      expect(out).not.toContain("javascript:");
      expect(out).not.toContain("xlink:href");
      expect(out).toContain("<b>bold</b>");
      expect(out).toContain("Hello");
    });

    it("keeps ordinary rich-text markup and safe links", () => {
      const html = `<p><strong>Bold</strong> and <a href="https://example.com">link</a></p><ul><li>one</li></ul>`;
      expect(sanitizeRichHtml(html, document)).toBe(html);
    });
  });

  describe("toggleRichInline", () => {
    it("wraps and unwraps whole-region content", () => {
      const el = region("<p>Hello</p>");
      toggleRichInline(el, "STRONG");
      expect(el.innerHTML).toContain("<strong>");
      expect(richInlineState(el).bold).toBe(true);
      toggleRichInline(el, "STRONG");
      expect(el.querySelector("strong")).toBeNull();
      expect(richInlineState(el).bold).toBe(false);
      el.remove();
    });

    it("wraps the current selection and unwraps it on a second toggle", () => {
      const el = region("<p>Hello world</p>");
      const paragraph = el.querySelector("p") as HTMLElement;
      selectContents(paragraph);
      toggleRichInline(el, "STRONG");
      expect(el.querySelector("p strong")).not.toBeNull();
      clearSelection();
      const strong = el.querySelector("p strong") as HTMLElement;
      selectContents(strong);
      toggleRichInline(el, "STRONG");
      expect(el.querySelector("strong")).toBeNull();
      expect(el.textContent).toContain("Hello world");
      clearSelection();
      el.remove();
    });

    it("keeps phrasing wrappers when converting to a list", () => {
      const el = region("<p><strong>Bold line</strong></p>");
      toggleRichList(el, "UL");
      const item = el.querySelector("ul > li");
      expect(item?.querySelector("strong")).not.toBeNull();
      el.remove();
    });

    it("unwraps legacy bold markup instead of double-wrapping", () => {
      const el = region("<b>Bold line</b>");
      toggleRichInline(el, "STRONG");
      expect(el.querySelector("strong")).toBeNull();
      expect(el.querySelector("b")).toBeNull();
      expect(el.textContent).toContain("Bold line");
      el.remove();
    });

    it("unwraps a legacy bold selection instead of double-wrapping", () => {
      const el = region("<p><b>Bold line</b></p>");
      selectContents(el.querySelector("b") as HTMLElement);
      toggleRichInline(el, "STRONG");
      expect(el.querySelector("strong")).toBeNull();
      expect(el.querySelector("b")).toBeNull();
      expect(el.textContent).toContain("Bold line");
      clearSelection();
      el.remove();
    });

    it("keeps literal angle brackets as text through list conversion", () => {
      const el = region("<p>Use <b> for bold</p>");
      // Literal text node: the parser sees "<b> for bold" as text.
      const paragraph = el.querySelector("p") as HTMLElement;
      paragraph.textContent = "Use <b> for bold";
      toggleRichList(el, "UL");
      const item = el.querySelector("ul > li");
      expect(item?.textContent).toBe("Use <b> for bold");
      expect(item?.querySelector("b")).toBeNull();
      el.remove();
    });

    it("unwraps a list in place without dropping siblings", () => {
      const el = region("<ul><li>one</li><li>two</li></ul><p>Keep me</p>");
      toggleRichList(el, "UL");
      expect(el.querySelector("ul")).toBeNull();
      expect(el.textContent).toContain("Keep me");
      expect(el.querySelectorAll("p")).toHaveLength(3);
      el.remove();
    });

    it("sanitizes markup produced by the toggle", () => {
      const el = region(`<p>Hi</p><script>alert(1)</script>`);
      toggleRichInline(el, "EM");
      expect(el.innerHTML).not.toContain("<script");
      el.remove();
    });
  });

  describe("toggleRichList", () => {
    it("converts blocks to a bulleted list and back", () => {
      const el = region("<p>one</p><p>two</p>");
      toggleRichList(el, "UL");
      expect(el.querySelectorAll("ul > li")).toHaveLength(2);
      expect(richInlineState(el).bullet).toBe(true);
      toggleRichList(el, "UL");
      expect(el.querySelector("ul")).toBeNull();
      expect(el.textContent).toContain("one");
      expect(el.textContent).toContain("two");
      el.remove();
    });

    it("builds a numbered list", () => {
      const el = region("<p>first</p><p>second</p>");
      toggleRichList(el, "OL");
      expect(el.querySelectorAll("ol > li")).toHaveLength(2);
      expect(richInlineState(el).numbered).toBe(true);
      el.remove();
    });

    it("toggles stacked formatting off without double-wrapping", () => {
      const el = region("<p>Hello</p>");
      toggleRichInline(el, "STRONG");
      toggleRichInline(el, "EM");
      expect(richInlineState(el).bold).toBe(true);
      expect(richInlineState(el).italic).toBe(true);
      toggleRichInline(el, "STRONG");
      expect(el.querySelector("strong")).toBeNull();
      expect(el.querySelector("b")).toBeNull();
      expect(el.textContent).toContain("Hello");
      expect(richInlineState(el).italic).toBe(true);
      el.remove();
    });

    it("toggles block-wrapped formatting off without a selection", () => {
      const el = region("<p><strong>About the site</strong></p>");
      clearSelection();
      expect(richInlineState(el).bold).toBe(true);
      toggleRichInline(el, "STRONG");
      expect(el.querySelector("strong")).toBeNull();
      expect(el.textContent).toContain("About the site");
      el.remove();
    });

    it("keeps mixed inline content in one item", () => {
      const el = region("Hello <strong>world</strong>");
      toggleRichList(el, "UL");
      const items = el.querySelectorAll("ul > li");
      expect(items).toHaveLength(1);
      expect(items[0].querySelector("strong")?.textContent).toBe("world");
      expect(items[0].textContent).toBe("Hello world");
      el.remove();
    });

    it("converts a list wrapped in inline formatting instead of nesting", () => {
      const el = region("<strong><ul><li>one</li><li>two</li></ul></strong>");
      toggleRichList(el, "OL");
      expect(el.querySelector("ol")).not.toBeNull();
      expect(el.querySelector("ul")).toBeNull();
      const items = el.querySelectorAll("ol > li");
      expect(items).toHaveLength(2);
      expect(
        [...items].every((item) => item.querySelector("strong") != null),
      ).toBe(true);
      el.remove();
    });

    it("splits items on line breaks instead of gluing the words", () => {
      const el = region("Hello<br>world");
      toggleRichList(el, "UL");
      const items = [...el.querySelectorAll("ul > li")];
      expect(items.map((item) => item.textContent)).toEqual([
        "Hello",
        "world",
      ]);
      el.remove();
    });

    it("keeps the inline wrapper on siblings around a nested list", () => {
      const el = region(
        "<strong>Intro<ul><li>one</li></ul>Outro</strong>",
      );
      toggleRichList(el, "OL");
      const items = [...el.querySelectorAll("ol > li")];
      expect(items.map((item) => item.textContent)).toEqual([
        "Intro",
        "one",
        "Outro",
      ]);
      expect(items.every((item) => item.querySelector("strong") != null)).toBe(
        true,
      );
      el.remove();
    });

    it("toggles a list off when it is wrapped in an inline tag", () => {
      const el = region("<p>one</p><p>two</p>");
      toggleRichList(el, "UL");
      toggleRichInline(el, "STRONG");
      expect(el.querySelector("strong ul")).not.toBeNull();
      expect(richInlineState(el).bullet).toBe(true);
      toggleRichList(el, "UL");
      expect(el.querySelector("ul")).toBeNull();
      expect(el.textContent).toContain("one");
      expect(el.textContent).toContain("two");
      el.remove();
    });
  });

  describe("applyRichLink", () => {
    it("wraps a selection in a safe anchor", () => {
      const el = region("<p>Home page</p>");
      selectContents(el.querySelector("p") as HTMLElement);
      expect(applyRichLink(el, "https://example.com")).toBe(true);
      const anchor = el.querySelector("a");
      expect(anchor?.getAttribute("href")).toBe("https://example.com");
      clearSelection();
      el.remove();
    });

    it("repoints existing links instead of nesting a new anchor", () => {
      const el = region('<p><a href="https://old.example">Home</a></p>');
      clearSelection();
      expect(applyRichLink(el, "https://new.example")).toBe(true);
      expect(el.querySelectorAll("a")).toHaveLength(1);
      expect(el.querySelector("a")?.getAttribute("href")).toBe(
        "https://new.example",
      );
      clearSelection();
      el.remove();
    });

    it("updates the address when the whole region is already linked", () => {
      const el = region('<a href="https://old.example">Home</a>');
      clearSelection();
      expect(applyRichLink(el, "https://new.example")).toBe(true);
      expect(el.querySelectorAll("a")).toHaveLength(1);
      expect(el.querySelector("a")?.getAttribute("href")).toBe(
        "https://new.example",
      );
      clearSelection();
      el.remove();
    });

    it("updates the address when the selection is already linked", () => {
      const el = region('<p><a href="https://old.example">Home</a></p>');
      selectContents(el.querySelector("a") as HTMLElement);
      expect(applyRichLink(el, "https://new.example")).toBe(true);
      expect(el.querySelectorAll("a")).toHaveLength(1);
      expect(el.querySelector("a")?.getAttribute("href")).toBe(
        "https://new.example",
      );
      clearSelection();
      el.remove();
    });

    it("refuses unsafe URLs without touching markup", () => {
      const el = region("<p>Home page</p>");
      const before = el.innerHTML;
      expect(applyRichLink(el, "javascript:alert(1)")).toBe(false);
      expect(el.innerHTML).toBe(before);
      el.remove();
    });
  });

  describe("clearRichFormatting", () => {
    it("keeps text but drops tags", () => {
      const el = region("<p><strong>Bold</strong> and <em>italic</em></p>");
      clearRichFormatting(el);
      expect(el.textContent).toBe("Bold and italic");
      expect(el.querySelector("strong")).toBeNull();
      el.remove();
    });

    it("keeps word separation across blocks", () => {
      const el = region("<p>First</p><p>Second</p>");
      clearRichFormatting(el);
      expect(el.textContent).toBe("First Second");
      el.remove();
    });

    it("separates nested list items and wrapped paragraphs", () => {
      const el = region("<ul><li>one</li><li>two</li></ul>");
      clearRichFormatting(el);
      expect(el.textContent).toBe("one two");
      el.remove();
      const wrapped = region("<strong><p>First</p><p>Second</p></strong>");
      clearRichFormatting(wrapped);
      expect(wrapped.textContent).toBe("First Second");
      wrapped.remove();
    });

    it("does not insert a space before adjacent punctuation", () => {
      const el = region("<p>Hello <strong>world</strong>!</p>");
      clearRichFormatting(el);
      expect(el.textContent).toBe("Hello world!");
      el.remove();
      const bracketed = region("<p>(<em>see</em> note)</p>");
      clearRichFormatting(bracketed);
      expect(bracketed.textContent).toBe("(see note)");
      bracketed.remove();
    });
  });
});
