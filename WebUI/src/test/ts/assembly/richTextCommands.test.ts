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
  addRichTableColumn,
  addRichTableRow,
  applyRichLink,
  applyRichManagedLink,
  captureRichSelection,
  clearRichFormatting,
  deleteRichTable,
  deleteRichTableColumn,
  deleteRichTableRow,
  insertRichGlobalVariable,
  insertRichHorizontalRule,
  insertRichHtmlFragment,
  insertRichImage,
  indentRichBlock,
  insertRichInlineTemplate,
  insertRichTable,
  isRichImageInsertable,
  isRichImagePick,
  isSafeRichUrl,
  mergeRichTableCells,
  outdentRichBlock,
  removeRichLink,
  restoreRichSelection,
  richInlineState,
  richTableCaption,
  sanitizeRichDom,
  sanitizeRichHtml,
  setRichBlockFormat,
  setRichTableCaption,
  setRichTextAlign,
  splitRichTableCell,
  toggleRichBlockquote,
  toggleRichCodeBlock,
  toggleRichInline,
  toggleRichInlineCode,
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

/** Place a collapsed caret inside the text of {@code el} at {@code offset}. */
function placeCaret(el: Element, offset: number): void {
  const text = el.firstChild as Text;
  const range = el.ownerDocument.createRange();
  range.setStart(text, offset);
  range.collapse(true);
  const selection = el.ownerDocument.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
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

    // Alerts #2141-#2144 (js/xss-through-dom): link application used to
    // round-trip target.innerHTML through sanitizeRichHtml. It now
    // sanitizes the live DOM in place; these pin the same stripping
    // contract on the wrap-whole-region and repoint paths.
    it("strips hostile markup already in the region when wrapping it", () => {
      const el = region(
        '<p onclick="evil()">Keep <b>this</b></p><script>alert(1)</script>',
      );
      clearSelection();
      expect(applyRichLink(el, "https://example.com")).toBe(true);
      expect(el.querySelector("script")).toBeNull();
      expect(el.querySelector("p")?.getAttribute("onclick")).toBeNull();
      expect(el.textContent).toContain("Keep");
      expect(el.querySelector("a")?.getAttribute("href")).toBe(
        "https://example.com",
      );
      el.remove();
    });

    it("strips hostile markup already in the region when repointing", () => {
      const el = region(
        '<p><a href="https://old.example" onclick="evil()">Home</a><iframe src="https://evil.example"></iframe></p>',
      );
      clearSelection();
      expect(applyRichLink(el, "https://new.example")).toBe(true);
      expect(el.querySelector("iframe")).toBeNull();
      const anchor = el.querySelector("a");
      expect(anchor?.getAttribute("onclick")).toBeNull();
      expect(anchor?.getAttribute("href")).toBe("https://new.example");
      expect(el.querySelectorAll("a")).toHaveLength(1);
      el.remove();
    });
  });

  describe("sanitizeRichDom", () => {
    it("removes unsafe elements/attributes from a live subtree in place", () => {
      const el = region(
        '<p onmouseover="evil()">text</p><style>.x{color:red}</style>',
      );
      sanitizeRichDom(el);
      expect(el.querySelector("style")).toBeNull();
      expect(el.querySelector("p")?.getAttribute("onmouseover")).toBeNull();
      expect(el.textContent).toContain("text");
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

  describe("selection snapshot capture/restore (#9571)", () => {
    it("restores the exact selection after it was cleared", () => {
      const el = region("<p>Hello brave world</p>");
      const text = el.querySelector("p")?.firstChild as Text;
      const doc = el.ownerDocument;
      const range = doc.createRange();
      range.setStart(text, 6);
      range.setEnd(text, 11);
      const selection = doc.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      const snapshot = captureRichSelection(el);
      expect(snapshot).not.toBeNull();
      clearSelection();
      expect(restoreRichSelection(el, snapshot)).toBe(true);
      const restored = doc.getSelection();
      expect(restored?.rangeCount).toBe(1);
      expect(restored?.toString()).toBe("brave");
      el.remove();
    });

    it("captures a collapsed caret and falls back to the region end for a foreign snapshot", () => {
      const el = region("<p>First</p>");
      const other = region("<p>Second page</p>");
      const text = el.querySelector("p")?.firstChild as Text;
      const doc = el.ownerDocument;
      const caret = doc.createRange();
      caret.setStart(text, 2);
      caret.collapse(true);
      const selection = doc.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(caret);
      const snapshot = captureRichSelection(el);
      expect(snapshot?.collapsed).toBe(true);
      // A snapshot from a different region (e.g. after a preview reload
      // repainted a fresh node) must not be applied to this region.
      expect(restoreRichSelection(other, snapshot)).toBe(false);
      const after = doc.getSelection();
      expect(after?.isCollapsed).toBe(true);
      // Caret collapsed at the very end of the target region (past its <p>).
      expect(after?.anchorNode).toBe(other);
      expect(after?.anchorOffset).toBe(other.childNodes.length);
      el.remove();
      other.remove();
    });

    it("returns null when the selection lives outside the region", () => {
      const el = region("<p>Inside</p>");
      const outside = region("<p>Outside</p>");
      selectContents(outside);
      expect(captureRichSelection(el)).toBeNull();
      el.remove();
      outside.remove();
    });
  });

  describe("applyRichManagedLink (#9571)", () => {
    it("links the saved picker selection and stamps managed attributes", () => {
      const el = region("<p>Go to the Home page now</p>");
      const text = el.querySelector("p")?.firstChild as Text;
      const doc = el.ownerDocument;
      const range = doc.createRange();
      range.setStart(text, 10);
      range.setEnd(text, 14);
      const selection = doc.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      const snapshot = captureRichSelection(el);
      // The picker modal steals the live selection before confirm.
      clearSelection();
      const ok = applyRichManagedLink(
        el,
        {
          href: "/Sites/Home",
          title: "Home",
          dependentId: "42",
          dependentVariantId: "7",
          jcrPath: "/Sites/Home",
        },
        snapshot,
      );
      expect(ok).toBe(true);
      const anchor = el.querySelector("a");
      expect(anchor?.textContent).toBe("Home");
      expect(anchor?.getAttribute("href")).toBe("/Sites/Home");
      expect(anchor?.getAttribute("title")).toBe("Home");
      expect(anchor?.getAttribute("sys_dependentid")).toBe("42");
      expect(anchor?.getAttribute("sys_dependentvariantid")).toBe("7");
      expect(anchor?.getAttribute("data-jcrpath")).toBe("/Sites/Home");
      // Inline-relationship markers the server keys on (Codex P1, #9571).
      expect(anchor?.getAttribute("rxinlineslot")).toBe("103");
      expect(anchor?.getAttribute("inlinetype")).toBe("rxhyperlink");
      expect(anchor?.getAttribute("sys_relationshipid")).toBe("");
      expect(anchor?.getAttribute("rxselectedtext")).toBe("Home");
      el.remove();
    });

    it("escapes attribute values so a hostile title cannot inject markup", () => {
      const el = region("<p>Click here</p>");
      selectContents(el.querySelector("p") as Element);
      const ok = applyRichManagedLink(el, {
        href: "https://example.com/?a=1&b=2",
        title: 'Say "hi" <b>now</b>',
      });
      expect(ok).toBe(true);
      const anchor = el.querySelector("a");
      expect(anchor?.getAttribute("title")).toBe('Say "hi" <b>now</b>');
      expect(anchor?.getAttribute("href")).toBe("https://example.com/?a=1&b=2");
      expect(el.querySelectorAll("b")).toHaveLength(0);
      expect(el.innerHTML).not.toContain("<b>now</b>");
      el.remove();
    });

    it("rejects unsafe hrefs and clears stale managed attributes on re-link", () => {
      const el = region("<p>Portal</p>");
      selectContents(el.querySelector("p") as Element);
      expect(
        applyRichManagedLink(el, { href: "javascript:alert(1)" }),
      ).toBe(false);
      expect(el.querySelector("a")).toBeNull();
      expect(
        applyRichManagedLink(el, {
          href: "/Sites/Old",
          dependentId: "9",
          jcrPath: "/Sites/Old",
        }),
      ).toBe(true);
      const anchor = el.querySelector("a") as Element;
      // Stale publishing context from the previous target (Codex round-3).
      anchor.setAttribute("sys_siteid", "99");
      anchor.setAttribute("sys_folderid", "/Sites/Old");
      selectContents(anchor);
      expect(
        applyRichManagedLink(el, { href: "https://example.com/new" }),
      ).toBe(true);
      const relinked = el.querySelector("a") as Element;
      expect(relinked.getAttribute("href")).toBe("https://example.com/new");
      expect(relinked.hasAttribute("sys_dependentid")).toBe(false);
      expect(relinked.hasAttribute("data-jcrpath")).toBe(false);
      // Markers are re-stamped on every managed application.
      expect(relinked.getAttribute("rxinlineslot")).toBe("103");
      expect(relinked.getAttribute("inlinetype")).toBe("rxhyperlink");
      // Stale publishing context is cleared, not inherited by the new pick.
      expect(relinked.hasAttribute("sys_siteid")).toBe(false);
      expect(relinked.hasAttribute("sys_folderid")).toBe(false);
      el.remove();
    });
  });

  describe("insertRichImage (#9571)", () => {
    it("inserts at the saved caret with managed attributes", () => {
      const el = region("<p>Before after</p>");
      const text = el.querySelector("p")?.firstChild as Text;
      const doc = el.ownerDocument;
      const caret = doc.createRange();
      caret.setStart(text, 7);
      caret.collapse(true);
      const selection = doc.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(caret);
      const snapshot = captureRichSelection(el);
      clearSelection();
      const ok = insertRichImage(
        el,
        {
          src: "/Assets/hero.png",
          alt: "Hero image",
          title: "Hero",
          dependentId: "55",
          jcrPath: "/Assets/hero.png",
        },
        snapshot,
      );
      expect(ok).toBe(true);
      const img = el.querySelector("img");
      expect(img?.getAttribute("src")).toBe("/Assets/hero.png");
      expect(img?.getAttribute("alt")).toBe("Hero image");
      expect(img?.getAttribute("title")).toBe("Hero");
      expect(img?.getAttribute("sys_dependentid")).toBe("55");
      expect(img?.getAttribute("data-jcrpath")).toBe("/Assets/hero.png");
      // Inline-relationship markers the server keys on (Codex P1, #9571).
      expect(img?.getAttribute("rxinlineslot")).toBe("104");
      expect(img?.getAttribute("inlinetype")).toBe("rximage");
      expect(img?.getAttribute("sys_relationshipid")).toBe("");
      expect(el.textContent).toContain("Before");
      expect(el.textContent).toContain("after");
      el.remove();
    });

    it("replaces a saved non-collapsed selection", () => {
      const el = region("<p>Replace me please</p>");
      const text = el.querySelector("p")?.firstChild as Text;
      const doc = el.ownerDocument;
      const range = doc.createRange();
      range.setStart(text, 0);
      range.setEnd(text, 10);
      const selection = doc.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      const snapshot = captureRichSelection(el);
      clearSelection();
      expect(
        insertRichImage(el, { src: "/Assets/pic.png", alt: "Pic" }, snapshot),
      ).toBe(true);
      expect(el.querySelector("img")?.getAttribute("src")).toBe("/Assets/pic.png");
      expect(el.textContent).not.toContain("Replace me");
      el.remove();
    });

    it("rejects unsafe src values and leaves markup unchanged", () => {
      const el = region("<p>Keep me</p>");
      const before = el.innerHTML;
      for (const src of [
        "javascript:alert(1)",
        "data:image/svg+xml,<svg onload=alert(1)>",
        "java\tscript:alert(1)",
        "",
      ]) {
        expect(insertRichImage(el, { src, alt: "x" })).toBe(false);
      }
      expect(el.innerHTML).toBe(before);
      expect(el.querySelector("img")).toBeNull();
      el.remove();
    });

    it("classifies image picks by image-kind type tokens, failing closed (Codex P2)", () => {
      expect(isRichImagePick({ category: "asset", type: "percImage" })).toBe(true);
      expect(isRichImagePick({ type: "Image" })).toBe(true);
      expect(isRichImagePick({ type: "rffImage" })).toBe(true);
      expect(isRichImagePick({ type: "customHeroImage" })).toBe(true);
      // Bare ASSET category proves nothing: the server assigns it to
      // files, FastForward pages, and every non-page customer type.
      expect(isRichImagePick({ category: "ASSET", type: "percFile" })).toBe(false);
      expect(isRichImagePick({ category: "ASSET", type: "rffHome" })).toBe(false);
      expect(isRichImagePick({ category: "asset" })).toBe(false);
      expect(isRichImagePick({ category: "page", type: "percPage" })).toBe(false);
      expect(isRichImagePick({})).toBe(false);
      expect(isRichImagePick({ type: null, category: null })).toBe(false);
    });

    it("accepts an asset row whose resolved src ends in an image extension", () => {
      // Seeded asset rows may carry a generic type token; the resolved
      // image URL is the content signal (#9571 Playwright diagnosis).
      expect(
        isRichImageInsertable(
          { category: "ASSET", type: "percAsset" },
          "/Assets/hero.PNG?sys_contentid=55",
        ),
      ).toBe(true);
      expect(
        isRichImageInsertable(
          { category: "ASSET", type: "percFile" },
          "/Assets/manual.pdf",
        ),
      ).toBe(false);
      expect(
        isRichImageInsertable(
          { category: "page", type: "percPage" },
          "/Sites/Home",
        ),
      ).toBe(false);
      expect(
        isRichImageInsertable({ type: "percImage" }, "/Rhythmyx/assembler/render?x=1"),
      ).toBe(true);
    });

    it("escapes the alt text so it cannot break out of the attribute", () => {
      const el = region("<p>Caption</p>");
      expect(
        insertRichImage(el, {
          src: "/Assets/a.png",
          alt: 'x" onerror="alert(1)',
        }),
      ).toBe(true);
      const img = el.querySelector("img") as Element;
      expect(img.getAttribute("alt")).toBe('x" onerror="alert(1)');
      expect(img.hasAttribute("onerror")).toBe(false);
      el.remove();
    });
  });

  describe("setRichBlockFormat (#9665)", () => {
    it("retags the whole region between P, H2, H3, and H4", () => {
      const el = region("<p>Hello</p>");
      expect(setRichBlockFormat(el, "H2")).toBe(true);
      expect(el.querySelector("h2")?.textContent).toBe("Hello");
      expect(richInlineState(el).blockFormat).toBe("H2");
      expect(setRichBlockFormat(el, "H4")).toBe(true);
      expect(el.querySelector("h4")?.textContent).toBe("Hello");
      expect(setRichBlockFormat(el, "P")).toBe(true);
      expect(el.querySelector("p")?.textContent).toBe("Hello");
      expect(el.querySelector("h4")).toBeNull();
      // Re-applying the current format is a no-op.
      expect(setRichBlockFormat(el, "P")).toBe(false);
      el.remove();
    });

    it("retags only the block holding the caret", () => {
      const el = region("<p>First</p><p>Second</p>");
      const second = el.querySelectorAll("p")[1] as HTMLElement;
      placeCaret(second, 2);
      expect(setRichBlockFormat(el, "H3")).toBe(true);
      expect(el.querySelector("p")?.textContent).toBe("First");
      expect(el.querySelector("h3")?.textContent).toBe("Second");
      clearSelection();
      el.remove();
    });

    it("retags every block a selection spans", () => {
      const el = region("<p>First</p><p>Middle</p><p>Last</p>");
      const doc = el.ownerDocument;
      // Span first..last so interior blocks are fully inside the range.
      const paragraphs = el.querySelectorAll("p");
      const range = doc.createRange();
      range.setStart(paragraphs[0].firstChild as Text, 1);
      range.setEnd(paragraphs[2].firstChild as Text, 1);
      const selection = doc.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      expect(setRichBlockFormat(el, "H2")).toBe(true);
      expect(el.querySelectorAll("h2")).toHaveLength(3);
      expect(el.querySelector("p")).toBeNull();
      clearSelection();
      el.remove();
    });

    it("wraps bare inline content in the chosen block", () => {
      const el = region("Hello <strong>world</strong>");
      expect(setRichBlockFormat(el, "H2")).toBe(true);
      const heading = el.querySelector("h2");
      expect(heading?.textContent).toBe("Hello world");
      expect(heading?.querySelector("strong")?.textContent).toBe("world");
      el.remove();
    });

    it("keeps the blockquote wrapper and reformats the inner block", () => {
      const el = region("<blockquote><p>Quoted</p></blockquote>");
      placeCaret(el.querySelector("blockquote p") as HTMLElement, 2);
      expect(setRichBlockFormat(el, "H2")).toBe(true);
      expect(el.querySelector("blockquote h2")?.textContent).toBe("Quoted");
      expect(el.querySelector("blockquote p")).toBeNull();
      clearSelection();
      el.remove();
    });

    it("leaves list-only regions untouched", () => {
      const el = region("<ul><li>one</li><li>two</li></ul>");
      const before = el.innerHTML;
      expect(setRichBlockFormat(el, "H2")).toBe(false);
      expect(el.innerHTML).toBe(before);
      el.remove();
    });

    it("falls back to whole-region blocks when the caret anchors at the region (live-proof regression)", () => {
      const el = region("<p>First</p><p>Second</p>");
      // Browsers collapse the selection to the region element when a retag
      // replaces the block that held the caret; emulate that anchor here.
      const doc = el.ownerDocument;
      const range = doc.createRange();
      range.selectNodeContents(el);
      range.collapse(true);
      const selection = doc.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      expect(richInlineState(el).blockFormat).toBe("P");
      expect(setRichBlockFormat(el, "H2")).toBe(true);
      expect(el.querySelectorAll("h2")).toHaveLength(2);
      expect(richInlineState(el).blockFormat).toBe("H2");
      // A follow-up block command from the same collapsed caret still finds
      // the blocks (whole-region fallback), wrapping each heading.
      expect(toggleRichBlockquote(el)).toBe(true);
      expect(el.querySelectorAll("blockquote h2")).toHaveLength(2);
      expect(richInlineState(el).blockquote).toBe(true);
      clearSelection();
      el.remove();
    });

    it("preserves the caret block across successive retags (Codex P2)", () => {
      const el = region("<p>First</p><p>Second</p>");
      const second = el.querySelectorAll("p")[1] as HTMLElement;
      placeCaret(second, 2);
      expect(setRichBlockFormat(el, "H2")).toBe(true);
      // The caret must still live in the retagged block, not collapse to
      // the region (which would retarget the next command region-wide).
      const snapshot = captureRichSelection(el);
      expect(snapshot).not.toBeNull();
      const host = snapshot?.startContainer.parentElement;
      expect(host?.tagName).toBe("H2");
      expect(setRichBlockFormat(el, "H3")).toBe(true);
      expect(el.querySelector("p")?.textContent).toBe("First");
      expect(el.querySelector("h3")?.textContent).toBe("Second");
      expect(el.querySelector("h2")).toBeNull();
      clearSelection();
      el.remove();
    });

    it("wraps the bare-text run holding the caret, not sibling blocks (Codex P2)", () => {
      const el = region("before<p>middle</p>after");
      const bareText = el.firstChild as Text;
      const doc = el.ownerDocument;
      const range = doc.createRange();
      range.setStart(bareText, 2);
      range.collapse(true);
      const selection = doc.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      expect(setRichBlockFormat(el, "H2")).toBe(true);
      expect(el.innerHTML).toBe("<h2>before</h2><p>middle</p>after");
      clearSelection();
      el.remove();
    });

    it("wraps bare text inside a wrapper div holding the caret (Erlang round-3 BLOCK)", () => {
      const el = region("<div>before<p>middle</p>after</div>");
      const bareText = el.querySelector("div")?.firstChild as Text;
      const doc = el.ownerDocument;
      const range = doc.createRange();
      range.setStart(bareText, 2);
      range.collapse(true);
      const selection = doc.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      expect(setRichBlockFormat(el, "H2")).toBe(true);
      expect(el.innerHTML).toBe(
        "<div><h2>before</h2><p>middle</p>after</div>",
      );
      clearSelection();
      el.remove();
    });

    it("wraps each phrasing run in place without reordering (Codex P2)", () => {
      const el = region("before<ul><li>middle</li></ul>after");
      expect(setRichBlockFormat(el, "H2")).toBe(true);
      expect(el.innerHTML).toBe(
        "<h2>before</h2><ul><li>middle</li></ul><h2>after</h2>",
      );
      el.remove();
    });

    it("never retags a wrapper around a table (Codex P2)", () => {
      const el = region("<div><table><tr><td>cell</td></tr></table></div>");
      const before = el.innerHTML;
      expect(setRichBlockFormat(el, "H2")).toBe(false);
      expect(el.innerHTML).toBe(before);
      el.remove();
    });

    it("formats bare runs alongside blocks on select-all (Codex round-2 P2)", () => {
      const el = region("before<p>middle</p>after");
      selectContents(el);
      expect(setRichBlockFormat(el, "H2")).toBe(true);
      expect(el.innerHTML).toBe("<h2>before</h2><h2>middle</h2><h2>after</h2>");
      clearSelection();
      el.remove();
    });

    it("maps element-anchored endpoints onto the replacement block (Codex round-2 P2)", () => {
      const el = region("<p>First</p><p>Second</p>");
      const second = el.querySelectorAll("p")[1] as HTMLElement;
      selectContents(second);
      expect(setRichBlockFormat(el, "H2")).toBe(true);
      const snapshot = captureRichSelection(el);
      expect(snapshot?.startContainer.tagName).toBe("H2");
      // The next command still targets only the converted block.
      expect(toggleRichBlockquote(el)).toBe(true);
      expect(el.querySelectorAll("blockquote")).toHaveLength(1);
      expect(el.querySelector("blockquote h2")?.textContent).toBe("Second");
      expect(el.querySelector("p")?.textContent).toBe("First");
      clearSelection();
      el.remove();
    });

    it("strips hostile attributes when retagging (#9619)", () => {
      const el = region('<p onclick="evil()">Hi</p><script>alert(1)</script>');
      expect(setRichBlockFormat(el, "H2")).toBe(true);
      const heading = el.querySelector("h2");
      expect(heading?.textContent).toBe("Hi");
      expect(heading?.getAttribute("onclick")).toBeNull();
      expect(el.querySelector("script")).toBeNull();
      el.remove();
    });
  });

  describe("toggleRichBlockquote (#9665)", () => {
    it("wraps the block in a blockquote and unwraps on a second toggle", () => {
      const el = region("<p>Quoted line</p>");
      placeCaret(el.querySelector("p") as HTMLElement, 2);
      expect(toggleRichBlockquote(el)).toBe(true);
      expect(el.querySelector("blockquote p")?.textContent).toBe("Quoted line");
      // Re-place the caret inside the quote (jsdom drops the selection when
      // the wrapped block moves; browsers keep the caret with the node).
      placeCaret(el.querySelector("blockquote p") as HTMLElement, 2);
      expect(richInlineState(el).blockquote).toBe(true);
      expect(toggleRichBlockquote(el)).toBe(true);
      expect(el.querySelector("blockquote")).toBeNull();
      expect(el.querySelector("p")?.textContent).toBe("Quoted line");
      clearSelection();
      el.remove();
    });

    it("wraps bare inline content as one quoted run", () => {
      const el = region("Just a line");
      expect(toggleRichBlockquote(el)).toBe(true);
      expect(el.querySelector("blockquote")?.textContent).toBe("Just a line");
      el.remove();
    });

    it("quotes bare runs alongside blocks on select-all (Codex round-2 P2)", () => {
      const el = region("before<p>middle</p>after");
      selectContents(el);
      expect(toggleRichBlockquote(el)).toBe(true);
      expect(el.innerHTML).toContain("<blockquote>before</blockquote>");
      expect(el.querySelector("blockquote p")?.textContent).toBe("middle");
      expect(el.innerHTML).toContain("<blockquote>after</blockquote>");
      clearSelection();
      el.remove();
    });

    it("quotes bare text inside a wrapper div holding the caret (Erlang round-3 BLOCK)", () => {
      const el = region("<div>before<p>middle</p>after</div>");
      const bareText = el.querySelector("div")?.firstChild as Text;
      const doc = el.ownerDocument;
      const range = doc.createRange();
      range.setStart(bareText, 2);
      range.collapse(true);
      const selection = doc.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      expect(toggleRichBlockquote(el)).toBe(true);
      expect(el.innerHTML).toBe(
        "<div><blockquote>before</blockquote><p>middle</p>after</div>",
      );
      clearSelection();
      el.remove();
    });

    it("quotes the unquoted tail on select-all instead of unquoting (Erlang round-3 BLOCK)", () => {
      const el = region("<blockquote><p>one</p></blockquote>tail");
      selectContents(el);
      expect(toggleRichBlockquote(el)).toBe(true);
      // The already-quoted block stays quoted; only the bare tail gains a quote.
      expect(el.querySelector("blockquote p")?.textContent).toBe("one");
      expect(el.innerHTML).toContain("<blockquote>tail</blockquote>");
      expect(el.querySelectorAll("blockquote")).toHaveLength(2);
      clearSelection();
      el.remove();
    });

    it("does not nest a quote around already-quoted bare runs on select-all", () => {
      const el = region(
        "<blockquote>before<p>one</p>after</blockquote>tail",
      );
      selectContents(el);
      expect(toggleRichBlockquote(el)).toBe(true);
      expect(el.querySelector("blockquote p")?.textContent).toBe("one");
      expect(el.querySelectorAll("blockquote blockquote")).toHaveLength(0);
      expect(el.innerHTML).toContain("<blockquote>tail</blockquote>");
      clearSelection();
      el.remove();
    });

    it("preserves the inner heading format inside the quote", () => {
      const el = region("<h3>Headed quote</h3>");
      expect(toggleRichBlockquote(el)).toBe(true);
      expect(el.querySelector("blockquote h3")?.textContent).toBe("Headed quote");
      el.remove();
    });
  });

  describe("removeRichLink (#9665)", () => {
    it("unwraps the anchor holding the caret, keeping its text", () => {
      const el = region('<p>See <a href="https://example.com">the site</a> now</p>');
      placeCaret(el.querySelector("a") as HTMLElement, 2);
      expect(richInlineState(el).linked).toBe(true);
      expect(removeRichLink(el)).toBe(true);
      expect(el.querySelector("a")).toBeNull();
      expect(el.textContent).toBe("See the site now");
      clearSelection();
      el.remove();
    });

    it("unwraps a link a selection partially spans", () => {
      const el = region('<p><a href="https://example.com">Home page</a> tail</p>');
      const text = el.querySelector("a")?.firstChild as Text;
      const range = el.ownerDocument.createRange();
      range.setStart(text, 2);
      range.setEnd(text, 6);
      const selection = el.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      expect(removeRichLink(el)).toBe(true);
      expect(el.querySelector("a")).toBeNull();
      expect(el.textContent).toBe("Home page tail");
      clearSelection();
      el.remove();
    });

    it("keeps inline formatting on the unlinked text", () => {
      const el = region(
        '<p><a href="https://example.com"><strong>Bold link</strong></a></p>',
      );
      placeCaret(
        el.querySelector("strong") as HTMLElement,
        2,
      );
      expect(removeRichLink(el)).toBe(true);
      expect(el.querySelector("a")).toBeNull();
      expect(el.querySelector("strong")?.textContent).toBe("Bold link");
      clearSelection();
      el.remove();
    });

    it("reports not-linked when the caret is in plain text", () => {
      const el = region('<p>plain <a href="https://example.com">link</a></p>');
      placeCaret(el.querySelector("p") as HTMLElement, 2);
      expect(richInlineState(el).linked).toBe(false);
      expect(removeRichLink(el)).toBe(false);
      expect(el.querySelector("a")).not.toBeNull();
      clearSelection();
      el.remove();
    });

    it("preserves the caret across unlink so the next block command stays targeted (Erlang round-3 BLOCK)", () => {
      const el = region(
        '<p>See <a href="https://example.com">link</a> now</p><p>Second</p>',
      );
      placeCaret(el.querySelector("a") as HTMLElement, 2);
      expect(removeRichLink(el)).toBe(true);
      expect(el.querySelector("a")).toBeNull();
      // The caret must still live in the (now unlinked) first paragraph at
      // the same text offset, not collapse to the region element — a
      // region-anchored caret would retarget the next command region-wide.
      const snapshot = captureRichSelection(el);
      expect(snapshot).not.toBeNull();
      expect(snapshot?.startContainer.textContent).toBe("link");
      expect(snapshot?.startOffset).toBe(2);
      expect(snapshot?.startContainer.parentElement?.tagName).toBe("P");
      expect(setRichBlockFormat(el, "H2")).toBe(true);
      expect(el.querySelector("h2")?.textContent).toBe("See link now");
      expect(el.querySelectorAll("p")).toHaveLength(1);
      expect(el.querySelector("p")?.textContent).toBe("Second");
      clearSelection();
      el.remove();
    });

    it("unwraps every anchor with no selection (whole-region fallback)", () => {
      const el = region(
        '<p><a href="https://a.example">one</a> and <a href="https://b.example">two</a></p>',
      );
      expect(removeRichLink(el)).toBe(true);
      expect(el.querySelectorAll("a")).toHaveLength(0);
      expect(el.textContent).toBe("one and two");
      el.remove();
    });
  });

  describe("richInlineState block/link reporting (#9665)", () => {
    it("reports the caret block format, quote, and link together", () => {
      const el = region(
        '<blockquote><h3>See <a href="https://example.com">this</a></h3></blockquote>',
      );
      placeCaret(el.querySelector("a") as HTMLElement, 1);
      const state = richInlineState(el);
      expect(state.blockFormat).toBe("H3");
      expect(state.blockquote).toBe(true);
      expect(state.linked).toBe(true);
      clearSelection();
      el.remove();
    });
  });

  describe("extended inline toggles (#9845)", () => {
    it("wraps a selection in strikethrough and unwraps it on a second toggle", () => {
      const el = region("<p>Hello world</p>");
      selectContents(el.querySelector("p") as HTMLElement);
      toggleRichInline(el, "S");
      expect(el.querySelector("p s")?.textContent).toBe("Hello world");
      expect(richInlineState(el).strikethrough).toBe(true);
      clearSelection();
      selectContents(el.querySelector("p s") as HTMLElement);
      toggleRichInline(el, "S");
      expect(el.querySelector("s")).toBeNull();
      expect(richInlineState(el).strikethrough).toBe(false);
      expect(el.textContent).toContain("Hello world");
      clearSelection();
      el.remove();
    });

    it("unwraps legacy strike markup instead of double-wrapping", () => {
      const el = region("<p><strike>Gone</strike> here</p>");
      toggleRichInline(el, "S");
      expect(el.querySelector("s")).toBeNull();
      expect(el.querySelector("strike")).toBeNull();
      expect(el.textContent).toContain("Gone");
      el.remove();
    });

    it("wraps subscript and superscript selections and reports both states", () => {
      const el = region("<p>H2O and x2</p>");
      const paragraph = el.querySelector("p") as HTMLElement;
      const text = paragraph.firstChild as Text;
      let range = el.ownerDocument.createRange();
      range.setStart(text, 1);
      range.setEnd(text, 2);
      let selection = el.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      toggleRichInline(el, "SUB");
      expect(el.querySelector("sub")?.textContent).toBe("2");
      expect(richInlineState(el).subscript).toBe(true);

      clearSelection();
      // The SUB toggle reparses the region, so re-query the live paragraph.
      const liveParagraph = el.querySelector("p") as HTMLElement;
      const supText = [...liveParagraph.childNodes].find(
        (node) => node.nodeType === 3 && (node.textContent ?? "").includes("x2"),
      ) as Text;
      range = el.ownerDocument.createRange();
      const supOffset = (supText.textContent ?? "").indexOf("2");
      range.setStart(supText, supOffset);
      range.setEnd(supText, supOffset + 1);
      selection = el.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      toggleRichInline(el, "SUP");
      expect(el.querySelector("sup")?.textContent).toBe("2");
      const state = richInlineState(el);
      expect(state.superscript).toBe(true);
      expect(state.subscript).toBe(true);
      clearSelection();
      el.remove();
    });

    it("sanitizes markup produced by an extended toggle", () => {
      const el = region(`<p onclick="alert(1)">Hi</p><script>alert(2)<\/script>`);
      toggleRichInline(el, "S");
      expect(el.innerHTML).not.toContain("<script");
      expect(el.innerHTML).not.toContain("onclick");
      expect(el.querySelector("s")).not.toBeNull();
      el.remove();
    });
  });

  describe("horizontal rule and table commands (#9845)", () => {
    const TABLE_HTML =
      "<table><tbody>" +
      "<tr><th>H1</th><th>H2</th></tr>" +
      "<tr><td>a1</td><td>a2</td></tr>" +
      "<tr><td>b1</td><td>b2</td></tr>" +
      "</tbody></table>";

    /** Collapse the caret into the text of the cell at (row, col). */
    function caretInCell(el: HTMLElement, rowIndex: number, colIndex: number): void {
      const cell = el.querySelectorAll("tr")[rowIndex].children[colIndex];
      const text = cell.firstChild as Text;
      const range = el.ownerDocument.createRange();
      range.setStart(text, 0);
      range.collapse(true);
      const selection = el.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }

    it("inserts a horizontal rule at the caret, keeping the surrounding text", () => {
      const el = region("<p>Hello world</p>");
      placeCaret(el.querySelector("p") as HTMLElement, 5);
      expect(insertRichHorizontalRule(el)).toBe(true);
      expect(el.querySelector("hr")).not.toBeNull();
      expect(el.textContent).toContain("Hello");
      expect(el.textContent).toContain("world");
      clearSelection();
      el.remove();
    });

    it("appends a horizontal rule at the region end with no selection", () => {
      const el = region("<p>Only text</p>");
      expect(insertRichHorizontalRule(el)).toBe(true);
      expect(el.lastElementChild?.tagName).toBe("HR");
      el.remove();
    });

    it("strips unsafe markup already in the region when inserting a rule", () => {
      const el = region(
        `<p onclick="alert(1)">Hi <a href="javascript:alert(2)">bad</a></p><script>alert(3)<\/script>`,
      );
      expect(insertRichHorizontalRule(el)).toBe(true);
      expect(el.innerHTML).not.toContain("<script");
      expect(el.innerHTML).not.toContain("onclick");
      expect(el.innerHTML).not.toContain("javascript:");
      expect(el.querySelector("hr")).not.toBeNull();
      el.remove();
    });

    it("inserts the TipTap-parity default 3x3 table with a header row", () => {
      const el = region("<p>Hi</p>");
      expect(insertRichTable(el)).toBe(true);
      const rows = el.querySelectorAll("tr");
      expect(rows).toHaveLength(3);
      const headers = el.querySelectorAll("th");
      expect(headers).toHaveLength(3);
      expect(headers[0].getAttribute("scope")).toBe("col");
      expect(el.querySelectorAll("td")).toHaveLength(6);
      el.remove();
    });

    it("inserts a custom-sized table and clamps dimensions to 1-10", () => {
      const el = region("");
      expect(insertRichTable(el, 2, 4)).toBe(true);
      expect(el.querySelectorAll("tr")).toHaveLength(2);
      expect(el.querySelectorAll("th")).toHaveLength(4);
      expect(el.querySelectorAll("td")).toHaveLength(4);
      el.remove();

      const clamped = region("");
      expect(insertRichTable(clamped, 0, 99)).toBe(true);
      expect(clamped.querySelectorAll("tr")).toHaveLength(1);
      expect(clamped.querySelectorAll("th")).toHaveLength(10);
      clamped.remove();
    });

    it("inserts at the caret, replaces a selection, and arms table state", () => {
      const el = region("<p>Hello world</p>");
      selectContents(el.querySelector("p") as HTMLElement);
      expect(insertRichTable(el, 2, 2)).toBe(true);
      expect(el.textContent).not.toContain("Hello");
      expect(el.querySelectorAll("table tr")).toHaveLength(2);
      // The insert leaves the caret in the first body cell.
      expect(richInlineState(el).inTable).toBe(true);
      clearSelection();
      el.remove();
    });

    it("adds a row after the caret row, mirroring its cell tags", () => {
      const el = region(TABLE_HTML);
      caretInCell(el, 1, 0);
      expect(addRichTableRow(el)).toBe(true);
      const rows = el.querySelectorAll("tr");
      expect(rows).toHaveLength(4);
      expect(rows[1].textContent).toBe("a1a2");
      expect(rows[2].querySelectorAll("td")).toHaveLength(2);
      expect(rows[2].textContent.trim()).toBe("");
      expect(rows[3].textContent).toBe("b1b2");
      clearSelection();
      el.remove();
    });

    it("adds a header-style row after the header row", () => {
      const el = region(TABLE_HTML);
      caretInCell(el, 0, 1);
      expect(addRichTableRow(el)).toBe(true);
      const rows = el.querySelectorAll("tr");
      expect(rows).toHaveLength(4);
      expect(rows[1].querySelectorAll("th")).toHaveLength(2);
      clearSelection();
      el.remove();
    });

    it("adds a column after the caret column in every row", () => {
      const el = region(TABLE_HTML);
      caretInCell(el, 1, 0);
      expect(addRichTableColumn(el)).toBe(true);
      const rows = el.querySelectorAll("tr");
      for (const row of [...rows]) {
        expect(row.children).toHaveLength(3);
      }
      expect(rows[0].children[1].tagName).toBe("TH");
      expect(rows[0].children[1].textContent.trim()).toBe("");
      expect([...rows[1].children].map((cell) => cell.textContent)).toEqual([
        "a1",
        "",
        "a2",
      ]);
      clearSelection();
      el.remove();
    });

    it("deletes the caret row and lands the caret in the successor row", () => {
      const el = region(TABLE_HTML);
      caretInCell(el, 1, 1);
      expect(deleteRichTableRow(el)).toBe(true);
      const rows = el.querySelectorAll("tr");
      expect(rows).toHaveLength(2);
      expect(rows[1].textContent).toBe("b1b2");
      expect(richInlineState(el).inTable).toBe(true);
      const snapshot = captureRichSelection(el);
      expect(snapshot?.startContainer.textContent).toBe("b2");
      clearSelection();
      el.remove();
    });

    it("deleting the last row deletes the whole table", () => {
      const el = region(
        "<p>Keep</p><table><tbody><tr><td>only</td></tr></tbody></table>",
      );
      caretInCell(el, 0, 0);
      expect(deleteRichTableRow(el)).toBe(true);
      expect(el.querySelector("table")).toBeNull();
      expect(el.textContent).toContain("Keep");
      clearSelection();
      el.remove();
    });

    it("deletes the caret column from every row", () => {
      const el = region(TABLE_HTML);
      caretInCell(el, 2, 0);
      expect(deleteRichTableColumn(el)).toBe(true);
      const rows = el.querySelectorAll("tr");
      for (const row of [...rows]) {
        expect(row.children).toHaveLength(1);
      }
      expect(rows[0].textContent).toBe("H2");
      expect(rows[1].textContent).toBe("a2");
      expect(rows[2].textContent).toBe("b2");
      expect(richInlineState(el).inTable).toBe(true);
      clearSelection();
      el.remove();
    });

    it("deleting the last column deletes the whole table", () => {
      const el = region(
        "<table><tbody><tr><td>x</td></tr><tr><td>y</td></tr></tbody></table>",
      );
      caretInCell(el, 0, 0);
      expect(deleteRichTableColumn(el)).toBe(true);
      expect(el.querySelector("table")).toBeNull();
      clearSelection();
      el.remove();
    });

    it("deletes the caret table and keeps sibling content", () => {
      const el = region(`<p>Before</p>${TABLE_HTML}<p>After</p>`);
      caretInCell(el, 1, 0);
      expect(deleteRichTable(el)).toBe(true);
      expect(el.querySelector("table")).toBeNull();
      expect(el.textContent).toContain("Before");
      expect(el.textContent).toContain("After");
      expect(richInlineState(el).inTable).toBe(false);
      clearSelection();
      el.remove();
    });

    it("refuses every table edit outside a table, markup untouched", () => {
      const el = region("<p>plain text</p>");
      const before = el.innerHTML;
      expect(addRichTableRow(el)).toBe(false);
      expect(deleteRichTableRow(el)).toBe(false);
      expect(addRichTableColumn(el)).toBe(false);
      expect(deleteRichTableColumn(el)).toBe(false);
      expect(deleteRichTable(el)).toBe(false);
      expect(el.innerHTML).toBe(before);
      expect(richInlineState(el).inTable).toBe(false);
      el.remove();
    });

    it("edits only the innermost table for a nested-table caret", () => {
      const el = region(
        "<table><tbody><tr><td>outer" +
          "<table><tbody><tr><td>i1</td></tr><tr><td>i2</td></tr></tbody></table>" +
          "</td></tr></tbody></table>",
      );
      const innerRows = el.querySelectorAll("table table tr");
      const innerText = innerRows[0].querySelector("td")?.firstChild as Text;
      const range = el.ownerDocument.createRange();
      range.setStart(innerText, 0);
      range.collapse(true);
      const selection = el.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      expect(addRichTableRow(el)).toBe(true);
      expect(el.querySelectorAll("table table tr")).toHaveLength(3);
      expect(el.querySelectorAll(":scope > table > tbody > tr")).toHaveLength(1);
      clearSelection();
      el.remove();
    });

    it("strips unsafe markup already in the table when a table edit lands", () => {
      const el = region(
        `<table><tbody><tr><td onclick="alert(1)">a1<script>alert(2)<\/script></td>` +
          `<td><a href="javascript:alert(3)">a2</a></td></tr></tbody></table>`,
      );
      caretInCell(el, 0, 0);
      expect(addRichTableRow(el)).toBe(true);
      expect(el.innerHTML).not.toContain("<script");
      expect(el.innerHTML).not.toContain("onclick");
      expect(el.innerHTML).not.toContain("javascript:");
      expect(el.querySelectorAll("tr")).toHaveLength(2);
      clearSelection();
      el.remove();
    });

    it("reports extended state from stored markup without a selection", () => {
      const el = region(
        "<p><s>gone</s> H<sub>2</sub>O x<sup>2</sup></p>" +
          "<table><tbody><tr><td>c</td></tr></tbody></table>",
      );
      const state = richInlineState(el);
      expect(state.strikethrough).toBe(true);
      expect(state.subscript).toBe(true);
      expect(state.superscript).toBe(true);
      expect(state.inTable).toBe(true);
      el.remove();
    });

    it("splits the caret paragraph around an inserted rule instead of nesting in it (Codex P2)", () => {
      const el = region('<p class="styled">Hello world</p>');
      placeCaret(el.querySelector("p") as HTMLElement, 5);
      expect(insertRichHorizontalRule(el)).toBe(true);
      const hr = el.querySelector("hr") as HTMLElement;
      expect(hr).not.toBeNull();
      // The rule sits BETWEEN the paragraph halves at region level, so a
      // reparse cannot strand " world" outside the styled paragraph.
      expect(hr.parentElement).toBe(el);
      const paragraphs = [...el.querySelectorAll("p")];
      expect(paragraphs.map((p) => p.textContent)).toEqual(["Hello", " world"]);
      expect(paragraphs[0].getAttribute("class")).toBe("styled");
      expect(paragraphs[1].getAttribute("class")).toBe("styled");
      clearSelection();
      el.remove();
    });

    it("splits the caret paragraph around an inserted table, prunes empty halves (Codex P2)", () => {
      const el = region('<p class="styled">Hello world</p>');
      placeCaret(el.querySelector("p") as HTMLElement, 5);
      expect(insertRichTable(el, 2, 2)).toBe(true);
      const table = el.querySelector("table") as HTMLElement;
      expect(table.parentElement).toBe(el);
      const paragraphs = [...el.querySelectorAll("p")];
      expect(paragraphs.map((p) => p.textContent)).toEqual(["Hello", " world"]);
      expect(paragraphs[1].getAttribute("class")).toBe("styled");
      clearSelection();
      el.remove();

      const atStart = region('<p class="styled">Hello</p>');
      placeCaret(atStart.querySelector("p") as HTMLElement, 0);
      expect(insertRichHorizontalRule(atStart)).toBe(true);
      // Caret at the very start: the empty leading half is pruned, not left
      // as a stray empty paragraph.
      expect(atStart.querySelectorAll("p")).toHaveLength(1);
      expect(atStart.querySelector("p")?.textContent).toBe("Hello");
      expect(atStart.querySelector("p")?.getAttribute("class")).toBe("styled");
      clearSelection();
      atStart.remove();
    });

    it("refuses structural edits on merged-cell tables, markup untouched (Codex P2)", () => {
      const merged =
        "<table><tbody>" +
        '<tr><td colspan="2">AB</td></tr>' +
        "<tr><td>A</td><td>B</td></tr>" +
        "</tbody></table>";
      const el = region(merged);
      caretInCell(el, 1, 1);
      const before = el.innerHTML;
      // Child indexes are not logical columns here: deleting "column 1"
      // from the first row's C-equivalent would remove B from row two.
      expect(addRichTableColumn(el)).toBe(false);
      expect(deleteRichTableColumn(el)).toBe(false);
      expect(addRichTableRow(el)).toBe(false);
      expect(deleteRichTableRow(el)).toBe(false);
      expect(el.innerHTML).toBe(before);
      // Whole-table delete stays available on merged tables.
      expect(deleteRichTable(el)).toBe(true);
      expect(el.querySelector("table")).toBeNull();
      clearSelection();
      el.remove();

      const rowspan = region(
        '<table><tbody><tr><td rowspan="2">X</td><td>1</td></tr>' +
          "<tr><td>2</td></tr></tbody></table>",
      );
      caretInCell(rowspan, 1, 0);
      expect(deleteRichTableColumn(rowspan)).toBe(false);
      expect(rowspan.querySelectorAll("table tr")).toHaveLength(2);
      clearSelection();
      rowspan.remove();
    });

    it("treats rowspan=0 (span to row-group end) as merged (Codex round-2 P2)", () => {
      const el = region(
        '<table><tbody><tr><td rowspan="0">A</td><td>B</td></tr>' +
          "<tr><td>C</td></tr></tbody></table>",
      );
      caretInCell(el, 1, 0);
      const before = el.innerHTML;
      expect(deleteRichTableColumn(el)).toBe(false);
      expect(addRichTableColumn(el)).toBe(false);
      expect(el.innerHTML).toBe(before);
      clearSelection();
      el.remove();
    });

    it("refuses block inserts for cross-cell selections, contents preserved (Codex round-2 P2)", () => {
      const el = region(TABLE_HTML);
      const firstCellText = el.querySelectorAll("td")[0].firstChild as Text;
      const lastCellText = el.querySelectorAll("td")[3].firstChild as Text;
      const range = el.ownerDocument.createRange();
      range.setStart(firstCellText, 0);
      range.setEnd(lastCellText, 1);
      const selection = el.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      const before = el.innerHTML;
      expect(insertRichTable(el)).toBe(false);
      expect(el.innerHTML).toBe(before);
      expect(insertRichHorizontalRule(el)).toBe(false);
      expect(el.innerHTML).toBe(before);
      expect(el.textContent).toContain("a1");
      expect(el.textContent).toContain("b2");
      clearSelection();
      el.remove();
    });

    it("still inserts a medial block inside a single cell selection", () => {
      const el = region(TABLE_HTML);
      const cellText = el.querySelectorAll("td")[1].firstChild as Text;
      const range = el.ownerDocument.createRange();
      range.setStart(cellText, 0);
      range.setEnd(cellText, 2);
      const selection = el.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      expect(insertRichHorizontalRule(el)).toBe(true);
      const cell = [...el.querySelectorAll("td")].find(
        (candidate) => candidate.querySelector("hr") != null,
      );
      expect(cell).not.toBeUndefined();
      clearSelection();
      el.remove();
    });

    it("refuses block inserts into a paragraph-hosted field (Codex round-3 P2)", () => {
      // Assembled fields can map directly onto a <p>; nesting a block
      // inside it would lose the trailing text on reparse.
      const host = document.createElement("p");
      host.textContent = "Hello world";
      document.body.appendChild(host);
      placeCaret(host, 5);
      const before = host.innerHTML;
      expect(insertRichHorizontalRule(host)).toBe(false);
      expect(insertRichTable(host)).toBe(false);
      expect(host.innerHTML).toBe(before);
      clearSelection();
      host.remove();
    });

    it("refuses column edits on colgroup tables but still allows row edits (Codex round-3 P2)", () => {
      const el = region(
        "<table><colgroup><col><col></colgroup><tbody>" +
          "<tr><td>a1</td><td>a2</td></tr>" +
          "</tbody></table>",
      );
      caretInCell(el, 0, 0);
      const before = el.innerHTML;
      expect(addRichTableColumn(el)).toBe(false);
      expect(deleteRichTableColumn(el)).toBe(false);
      expect(el.innerHTML).toBe(before);
      expect(addRichTableRow(el)).toBe(true);
      expect(el.querySelectorAll("tr")).toHaveLength(2);
      expect(deleteRichTable(el)).toBe(true);
      clearSelection();
      el.remove();
    });
  });
  describe("alignment, indent/outdent, and code (#9914)", () => {
    it("sanitize keeps allow-listed text-align and legacy styles, drops unsafe ones", () => {
      const out = sanitizeRichHtml(
        `<p style="text-align: center; color: red; background: url(javascript:alert(1))">a</p>` +
          `<p style="text-align: sideways">b</p>` +
          `<p style="padding-inline-start: 40px">c</p>` +
          `<p style="padding-inline-start: 9999px">d</p>`,
        document,
      );
      expect(out).toContain("text-align: center");
      expect(out).toContain("color: red");
      expect(out).not.toContain("url(");
      expect(out).not.toContain("javascript:");
      expect(out).not.toContain("sideways");
      expect(out).toContain("padding-inline-start: 40px");
      expect(out).not.toContain("9999px");
    });

    it("aligns only the caret block and toggles the same alignment off", () => {
      const el = region("<p>First</p><p>Second</p>");
      const second = el.querySelectorAll("p")[1] as HTMLElement;
      placeCaret(second, 2);
      expect(setRichTextAlign(el, "center")).toBe(true);
      expect(el.querySelector("p")?.getAttribute("style")).toBeNull();
      expect(second.getAttribute("style")).toContain("text-align: center");
      expect(richInlineState(el).align).toBe("center");
      // Re-applying the active alignment removes it again.
      expect(setRichTextAlign(el, "center")).toBe(true);
      expect(second.getAttribute("style") ?? "").not.toContain("text-align");
      expect(richInlineState(el).align).toBeNull();
      clearSelection();
    });

    it("aligns every block without a selection, preserving other styles", () => {
      const el = region(
        `<p style="color: blue">First</p><p style="color: green">Second</p>`,
      );
      expect(setRichTextAlign(el, "right")).toBe(true);
      for (const p of [...el.querySelectorAll("p")]) {
        expect(p.getAttribute("style")).toContain("text-align: right");
      }
      expect(el.querySelector("p")?.getAttribute("style")).toContain("color: blue");
      expect(setRichTextAlign(el, "justify")).toBe(true);
      expect(el.querySelector("p")?.getAttribute("style")).toContain(
        "text-align: justify",
      );
      expect(richInlineState(el).align).toBe("justify");
    });

    it("wraps bare inline content in an aligned paragraph", () => {
      const el = region("Hello <strong>world</strong>");
      expect(setRichTextAlign(el, "center")).toBe(true);
      const paragraph = el.querySelector("p");
      expect(paragraph?.getAttribute("style")).toContain("text-align: center");
      expect(paragraph?.querySelector("strong")?.textContent).toBe("world");
    });

    it("aligns a bare list item on the <li> itself", () => {
      const el = region("<ul><li>one</li><li>two</li></ul>");
      const second = el.querySelectorAll("li")[1] as HTMLElement;
      placeCaret(second, 1);
      expect(setRichTextAlign(el, "right")).toBe(true);
      expect(second.getAttribute("style")).toContain("text-align: right");
      expect(richInlineState(el).align).toBe("right");
      clearSelection();
    });

    it("refuses an alignment outside the allow-list, markup untouched", () => {
      const el = region("<p>Hello</p>");
      const before = el.innerHTML;
      expect(setRichTextAlign(el, "sideways" as never)).toBe(false);
      expect(el.innerHTML).toBe(before);
    });

    it("reports a null alignment for an invalid authored text-align", () => {
      const el = region(`<p style="text-align: sideways">x</p>`);
      expect(richInlineState(el).align).toBeNull();
    });

    it("steps block padding in and back out, capped at eight steps", () => {
      const el = region("<p>Hello</p>");
      const paragraph = el.querySelector("p") as HTMLElement;
      placeCaret(paragraph, 2);
      expect(indentRichBlock(el)).toBe(true);
      expect(paragraph.getAttribute("style")).toContain(
        "padding-inline-start: 40px",
      );
      expect(indentRichBlock(el)).toBe(true);
      expect(paragraph.getAttribute("style")).toContain(
        "padding-inline-start: 80px",
      );
      expect(outdentRichBlock(el)).toBe(true);
      expect(paragraph.getAttribute("style")).toContain(
        "padding-inline-start: 40px",
      );
      for (let step = 0; step < 10; step += 1) {
        indentRichBlock(el);
      }
      expect(paragraph.getAttribute("style")).toContain(
        "padding-inline-start: 320px",
      );
      expect(indentRichBlock(el)).toBe(false);
      for (let step = 0; step < 10; step += 1) {
        outdentRichBlock(el);
      }
      expect(paragraph.getAttribute("style") ?? "").not.toContain("padding-inline-start");
      expect(outdentRichBlock(el)).toBe(false);
      clearSelection();
    });

    it("nests a list item under its previous sibling and lifts it back out", () => {
      const el = region("<ul><li>one</li><li>two</li><li>three</li></ul>");
      const second = el.querySelectorAll("li")[1] as HTMLElement;
      placeCaret(second, 1);
      expect(indentRichBlock(el)).toBe(true);
      expect(el.querySelector("li ul > li")?.textContent).toBe("two");
      expect(el.querySelector(":scope > ul > li")?.childNodes[0]?.textContent).toBe("one");
      expect(outdentRichBlock(el)).toBe(true);
      const topLevel = [...el.querySelectorAll(":scope > ul > li")].map(
        (item) => item.textContent,
      );
      expect(topLevel).toEqual(["one", "two", "three"]);
      expect(el.querySelector("li ul")).toBeNull();
      clearSelection();
    });

    it("pads the first list item when it cannot nest under a sibling", () => {
      const el = region("<ul><li>one</li><li>two</li></ul>");
      const first = el.querySelector("li") as HTMLElement;
      placeCaret(first, 1);
      expect(indentRichBlock(el)).toBe(true);
      expect(first.getAttribute("style")).toContain(
        "padding-inline-start: 40px",
      );
      expect(outdentRichBlock(el)).toBe(true);
      expect(first.getAttribute("style") ?? "").not.toContain("padding-inline-start");
      clearSelection();
    });

    it("wraps bare inline content in a padded paragraph on indent", () => {
      const el = region("Hello <strong>world</strong>");
      expect(indentRichBlock(el)).toBe(true);
      const paragraph = el.querySelector("p");
      expect(paragraph?.getAttribute("style")).toContain(
        "padding-inline-start: 40px",
      );
      expect(paragraph?.querySelector("strong")?.textContent).toBe("world");
      // The wrapped paragraph is now a block: outdent removes the step's
      // padding declaration (caret-less whole-region fallback).
      expect(outdentRichBlock(el)).toBe(true);
      expect(paragraph?.getAttribute("style") ?? "").not.toContain(
        "padding-inline-start",
      );
    });

    it("toggles inline code on a selection and unwraps it again", () => {
      const el = region("<p>Hello world</p>");
      const text = el.querySelector("p")?.firstChild as Text;
      const doc = el.ownerDocument;
      const range = doc.createRange();
      range.setStart(text, 6);
      range.setEnd(text, 11);
      const selection = doc.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      expect(toggleRichInlineCode(el)).toBe(true);
      expect(el.querySelector("code")?.textContent).toBe("world");
      expect(richInlineState(el).inlineCode).toBe(true);
      expect(richInlineState(el).codeBlock).toBe(false);
      // Caret back inside the code element: the second toggle unwraps it.
      placeCaret(el.querySelector("code") as HTMLElement, 1);
      expect(toggleRichInlineCode(el)).toBe(true);
      expect(el.querySelector("code")).toBeNull();
      expect(el.textContent).toBe("Hello world");
      clearSelection();
    });

    it("refuses inline code inside a code block", () => {
      const el = region("<pre><code>x = 1</code></pre>");
      placeCaret(el.querySelector("code") as HTMLElement, 1);
      const before = el.innerHTML;
      expect(toggleRichInlineCode(el)).toBe(false);
      expect(el.innerHTML).toBe(before);
      expect(richInlineState(el).codeBlock).toBe(true);
      expect(richInlineState(el).inlineCode).toBe(false);
      clearSelection();
    });

    it("converts the caret block to a code block and back, keeping attributes", () => {
      const el = region(`<p class="lead">x = 1</p>`);
      placeCaret(el.querySelector("p") as HTMLElement, 1);
      expect(toggleRichCodeBlock(el)).toBe(true);
      const pre = el.querySelector("pre");
      expect(pre?.getAttribute("class")).toBe("lead");
      expect(pre?.querySelector("code")?.textContent).toBe("x = 1");
      expect(richInlineState(el).codeBlock).toBe(true);
      expect(toggleRichCodeBlock(el)).toBe(true);
      expect(el.querySelector("pre")).toBeNull();
      expect(el.querySelector("code")).toBeNull();
      expect(el.textContent).toBe("x = 1");
      clearSelection();
    });

    it("converts every block a selection spans and wraps bare runs", () => {
      const el = region("<p>one</p><p>two</p>");
      const paragraphs = el.querySelectorAll("p");
      const doc = el.ownerDocument;
      const range = doc.createRange();
      range.setStart(paragraphs[0].firstChild as Text, 0);
      range.setEnd(paragraphs[1].firstChild as Text, 3);
      const selection = doc.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      expect(toggleRichCodeBlock(el)).toBe(true);
      expect(el.querySelectorAll("pre > code")).toHaveLength(2);
      clearSelection();

      const bare = region("x = 2");
      expect(toggleRichCodeBlock(bare)).toBe(true);
      expect(bare.querySelector("pre > code")?.textContent).toBe("x = 2");
    });

    it("refuses align/indent/outdent on a paragraph host (host style never persists)", () => {
      const el = document.createElement("p");
      el.textContent = "host text";
      document.body.appendChild(el);
      placeCaret(el, 2);
      expect(setRichTextAlign(el, "center")).toBe(false);
      expect(indentRichBlock(el)).toBe(false);
      expect(outdentRichBlock(el)).toBe(false);
      expect(el.getAttribute("style")).toBeNull();
      expect(el.textContent).toBe("host text");
      clearSelection();
    });

    it("refuses paragraph wrapping in a phrasing-only span-in-paragraph host", () => {
      // Assembled field mapped onto a <span> inside a <p>: wrapping its
      // text in a fresh <p> would nest invalid paragraph markup that a
      // reparse splits out of the span (#9914 review).
      const host = document.createElement("span");
      host.textContent = "editable";
      const paragraph = document.createElement("p");
      paragraph.appendChild(document.createTextNode("before "));
      paragraph.appendChild(host);
      paragraph.appendChild(document.createTextNode(" after"));
      document.body.appendChild(paragraph);
      placeCaret(host, 2);
      const before = host.innerHTML;
      expect(setRichTextAlign(host, "center")).toBe(false);
      expect(indentRichBlock(host)).toBe(false);
      expect(host.querySelector("p")).toBeNull();
      expect(host.innerHTML).toBe(before);
      // No descendant paragraph was nested inside the outer <p> host.
      expect(paragraph.querySelectorAll("p")).toHaveLength(0);
      clearSelection();
      paragraph.remove();
    });

    it("applies align/indent to the host paragraph instead of nesting a <p> in it", () => {
      // A phrasing run whose parent is a paragraph (built via DOM APIs, as
      // a parser would split this shape): the run cannot take a <p>
      // wrapper, so the host block itself carries the formatting.
      const el = region("");
      const paragraph = document.createElement("p");
      paragraph.appendChild(document.createTextNode("host"));
      const inner = document.createElement("div");
      inner.textContent = "inner";
      paragraph.appendChild(inner);
      el.appendChild(paragraph);
      placeCaret(paragraph, 2);
      expect(setRichTextAlign(el, "center")).toBe(true);
      expect(paragraph.getAttribute("style")).toContain("text-align: center");
      expect(el.querySelectorAll("p")).toHaveLength(1);
      expect(el.querySelectorAll("p p")).toHaveLength(0);
      placeCaret(paragraph, 2);
      expect(indentRichBlock(el)).toBe(true);
      expect(paragraph.getAttribute("style")).toContain(
        "padding-inline-start: 40px",
      );
      expect(el.querySelectorAll("p")).toHaveLength(1);
      clearSelection();
    });

    it("preserves block attributes when toggling a code block back to a paragraph", () => {
      const el = region(
        `<p class="lead" id="intro" style="text-align: center; padding-inline-start: 40px">x = 1</p>`,
      );
      placeCaret(el.querySelector("p") as HTMLElement, 1);
      expect(toggleRichCodeBlock(el)).toBe(true);
      expect(el.querySelector("pre")?.getAttribute("class")).toBe("lead");
      expect(toggleRichCodeBlock(el)).toBe(true);
      const paragraph = el.querySelector("p");
      expect(paragraph?.getAttribute("class")).toBe("lead");
      expect(paragraph?.getAttribute("id")).toBe("intro");
      expect(paragraph?.getAttribute("style")).toContain("text-align: center");
      expect(paragraph?.getAttribute("style")).toContain(
        "padding-inline-start: 40px",
      );
      expect(paragraph?.textContent).toBe("x = 1");
      clearSelection();
    });

    it("keeps an end-of-block caret on its paragraph across code toggle round-trips", () => {
      const el = region("<p>one</p><p>two</p>");
      const second = el.querySelectorAll("p")[1] as HTMLElement;
      const doc = el.ownerDocument;
      const range = doc.createRange();
      range.selectNodeContents(second);
      range.collapse(false);
      const selection = doc.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      expect(toggleRichCodeBlock(el)).toBe(true);
      expect(el.querySelectorAll("pre")).toHaveLength(1);
      // Unwrap: the caret anchored on the removed <code> shell must land
      // back inside the restored paragraph, not on the region boundary.
      expect(toggleRichCodeBlock(el)).toBe(true);
      const restored = doc.getSelection()?.getRangeAt(0);
      const restoredParagraph = el.querySelectorAll("p")[1];
      expect(restored?.collapsed).toBe(true);
      expect(restored?.startContainer).not.toBe(el);
      expect(
        restoredParagraph?.contains(restored?.startContainer ?? null),
      ).toBe(true);
      // Third toggle converts only the caret paragraph, not the region.
      expect(toggleRichCodeBlock(el)).toBe(true);
      expect(el.querySelectorAll("pre")).toHaveLength(1);
      expect(el.querySelector("p")?.textContent).toBe("one");
      expect(el.querySelector("pre > code")?.textContent).toBe("two");
      clearSelection();
    });

    it("remaps a caret anchored on the <pre> itself when unwrapping", () => {
      const el = region("<pre><code>x = 1</code></pre>");
      const pre = el.querySelector("pre") as HTMLElement;
      const doc = el.ownerDocument;
      const range = doc.createRange();
      range.setStart(pre, 1);
      range.collapse(true);
      const selection = doc.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      expect(toggleRichCodeBlock(el)).toBe(true);
      const paragraph = el.querySelector("p");
      const restored = doc.getSelection()?.getRangeAt(0);
      expect(el.querySelector("pre")).toBeNull();
      expect(restored?.collapsed).toBe(true);
      expect(restored?.startContainer).toBe(paragraph);
      expect(restored?.startOffset).toBe(paragraph?.childNodes.length);
      clearSelection();
    });

    it("indents only the deepest list item at a nested caret", () => {
      const el = region(
        "<ul><li>zero</li><li>one<ul><li>two</li><li>three</li></ul></li><li>four</li></ul>",
      );
      const items = el.querySelectorAll("li");
      // items: zero, one, two, three, four
      placeCaret(items[3] as HTMLElement, 1);
      expect(indentRichBlock(el)).toBe(true);
      // three nested under two; the ancestor items kept their levels.
      expect(el.querySelectorAll("li ul")).toHaveLength(2);
      const three = [...el.querySelectorAll("li")].find(
        (item) => item.childNodes[0]?.textContent === "three",
      );
      expect(three?.parentElement?.parentElement?.childNodes[0]?.textContent).toBe(
        "two",
      );
      const topLevel = [...el.querySelectorAll(":scope > ul > li")].map((item) =>
        item.childNodes[0]?.textContent,
      );
      expect(topLevel).toEqual(["zero", "one", "four"]);
      clearSelection();
    });

    it("indents selected sibling items together into one sublist", () => {
      const el = region("<ul><li>one</li><li>two</li><li>three</li></ul>");
      const items = el.querySelectorAll("li");
      const doc = el.ownerDocument;
      const range = doc.createRange();
      range.setStart(items[1].firstChild as Text, 0);
      range.setEnd(items[2].firstChild as Text, 5);
      const selection = doc.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      expect(indentRichBlock(el)).toBe(true);
      const nested = [...el.querySelectorAll("li ul > li")].map(
        (item) => item.textContent,
      );
      expect(nested).toEqual(["two", "three"]);
      const topLevel = [...el.querySelectorAll(":scope > ul > li")].map(
        (item) => item.childNodes[0]?.textContent,
      );
      expect(topLevel).toEqual(["one"]);
      clearSelection();
    });

    it("lifts trailing nested siblings with the item, preserving reading order", () => {
      const el = region(
        "<ul><li>one<ul><li>two</li><li>three</li></ul></li><li>four</li></ul>",
      );
      const two = [...el.querySelectorAll("li")].find(
        (item) => item.textContent === "two",
      ) as HTMLElement;
      placeCaret(two, 1);
      expect(outdentRichBlock(el)).toBe(true);
      const topLevel = [...el.querySelectorAll(":scope > ul > li")].map(
        (item) => item.textContent,
      );
      expect(topLevel).toEqual(["one", "two", "three", "four"]);
      clearSelection();
    });

    it("indents plain blocks alongside list items in a mixed selection", () => {
      const el = region("<p>one</p><ul><li>two</li></ul>");
      selectContents(el);
      expect(indentRichBlock(el)).toBe(true);
      // The paragraph pads; the first (un-nestable) item pads too.
      expect(el.querySelector("p")?.getAttribute("style")).toContain(
        "padding-inline-start: 40px",
      );
      expect(el.querySelector("li")?.getAttribute("style")).toContain(
        "padding-inline-start: 40px",
      );
      selectContents(el);
      expect(outdentRichBlock(el)).toBe(true);
      expect(el.querySelector("p")?.getAttribute("style") ?? "").not.toContain(
        "padding-inline-start",
      );
      expect(el.querySelector("li")?.getAttribute("style") ?? "").not.toContain(
        "padding-inline-start",
      );
    });

    it("restores paragraph boundaries when unwrapping code blocks", () => {
      const el = region("<p>one</p><p>two</p>");
      expect(toggleRichCodeBlock(el)).toBe(true);
      expect(el.querySelectorAll("pre > code")).toHaveLength(2);
      expect(toggleRichCodeBlock(el)).toBe(true);
      expect(el.querySelector("pre")).toBeNull();
      const paragraphs = [...el.querySelectorAll("p")].map((p) => p.textContent);
      expect(paragraphs).toEqual(["one", "two"]);
    });

    it("refuses inline code when the selection spans a code block in the middle", () => {
      const el = region(
        "<p>before</p><pre><code>code</code></pre><p>after</p>",
      );
      selectContents(el);
      const before = el.innerHTML;
      expect(toggleRichInlineCode(el)).toBe(false);
      expect(el.innerHTML).toBe(before);
    });

    it("keeps an end-of-block caret collapsed when converting to a code block", () => {
      const el = region("<p>x = 1</p>");
      const paragraph = el.querySelector("p") as HTMLElement;
      const doc = el.ownerDocument;
      const range = doc.createRange();
      range.selectNodeContents(paragraph);
      range.collapse(false);
      const selection = doc.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      expect(toggleRichCodeBlock(el)).toBe(true);
      const restored = doc.getSelection()?.getRangeAt(0);
      expect(restored?.collapsed).toBe(true);
      expect(el.querySelector("pre")?.contains(restored?.startContainer ?? null)).toBe(
        true,
      );
      clearSelection();
    });

    it("refuses a code block on a phrasing-only region host", () => {
      const el = document.createElement("p");
      el.textContent = "host text";
      document.body.appendChild(el);
      placeCaret(el, 1);
      expect(toggleRichCodeBlock(el)).toBe(false);
      expect(el.querySelector("pre")).toBeNull();
      clearSelection();
    });
  });

  describe("Percussion inserts (#9846)", () => {
    it("inserts a sanitized HTML fragment at the caret", () => {
      const el = region("<p>Hello world</p>");
      placeCaret(el.querySelector("p") as Element, 5);
      expect(insertRichHtmlFragment(el, "<em>bold</em>")).toBe(true);
      expect(el.innerHTML).toContain("<em>bold</em>");
      expect(el.textContent).toBe("Hellobold world");
      // The caret lands after the inserted node.
      const selection = document.getSelection();
      expect(selection?.rangeCount).toBe(1);
      clearSelection();
      el.remove();
    });

    it("strips scripts, event handlers, and javascript: links on insert", () => {
      const el = region("<p>Start</p>");
      placeCaret(el.querySelector("p") as Element, 5);
      expect(
        insertRichHtmlFragment(
          el,
          '<div onclick="alert(1)">Hi <a href="javascript:alert(1)">x</a></div><script>alert(2)</script>',
        ),
      ).toBe(true);
      expect(el.innerHTML).toContain("Hi");
      expect(el.innerHTML).not.toMatch(/script/i);
      expect(el.innerHTML).not.toMatch(/onclick/i);
      expect(el.innerHTML).not.toMatch(/javascript:/i);
      clearSelection();
      el.remove();
    });

    it("drops SVG SMIL animation mutators that can assign javascript: URLs", () => {
      const el = region("<p>Start</p>");
      placeCaret(el.querySelector("p") as Element, 5);
      expect(
        insertRichHtmlFragment(
          el,
          '<svg><a href="/x"><animate attributeName="href" values="javascript:alert(1)" dur="1ms" fill="freeze"/><set attributeName="href" to="javascript:alert(2)"/></a></svg>',
        ),
      ).toBe(true);
      expect(el.querySelector("animate")).toBeNull();
      expect(el.querySelector("set")).toBeNull();
      expect(el.innerHTML).not.toMatch(/javascript:/i);
      expect(el.querySelector("svg a")?.getAttribute("href")).toBe("/x");
      clearSelection();
      el.remove();
    });

    it("refuses blank or all-unsafe fragments without touching the region", () => {
      const el = region("<p>Hello</p>");
      const before = el.innerHTML;
      expect(insertRichHtmlFragment(el, "   ")).toBe(false);
      expect(insertRichHtmlFragment(el, "<script>alert(1)</script>")).toBe(false);
      expect(el.innerHTML).toBe(before);
      clearSelection();
      el.remove();
    });

    it("splits the caret paragraph for a block fragment", () => {
      const el = region("<p>Hello world</p>");
      placeCaret(el.querySelector("p") as Element, 5);
      expect(insertRichHtmlFragment(el, "<p>New</p>")).toBe(true);
      const paragraphs = [...el.querySelectorAll("p")].map(
        (p) => p.textContent,
      );
      expect(paragraphs).toContain("New");
      expect(el.textContent).toContain("Hello");
      expect(el.textContent).toContain("world");
      expect(el.querySelectorAll("p").length).toBeGreaterThan(1);
      clearSelection();
      el.remove();
    });

    it("inserts the global variable marker with escaped name/value", () => {
      const el = region("<p>Total: </p>");
      placeCaret(el.querySelector("p") as Element, 7);
      expect(insertRichGlobalVariable(el, 'site"name', "a<b>c")).toBe(true);
      const marker = el.querySelector("span.perc-global-variable-marker");
      expect(marker).not.toBeNull();
      expect(marker?.getAttribute("title")).toBe('site"name');
      expect(marker?.textContent).toBe("a<b>c");
      // Escaped text stays text, never markup.
      expect(marker?.querySelector("b")).toBeNull();
      clearSelection();
      el.remove();
    });

    it("refuses inline inserts across a cross-cell selection", () => {
      const el = region(
        "<table><tr><td>a1</td><td>a2</td></tr>" +
          "<tr><td>b1</td><td>b2</td></tr></table>",
      );
      const first = el.querySelectorAll("td")[0].firstChild as Text;
      const last = el.querySelectorAll("td")[3].firstChild as Text;
      const range = el.ownerDocument.createRange();
      range.setStart(first, 0);
      range.setEnd(last, 1);
      const selection = el.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      const before = el.innerHTML;
      expect(insertRichGlobalVariable(el, "siteName", "Acme")).toBe(false);
      expect(
        insertRichInlineTemplate(el, {
          path: "/Sites/corp/teasers/news",
          dependentId: "4242",
          dependentVariantId: "7",
        }),
      ).toBe(false);
      expect(insertRichHtmlFragment(el, "<em>x</em>")).toBe(false);
      expect(el.innerHTML).toBe(before);
      expect(el.querySelector("tr > span")).toBeNull();
      clearSelection();
      el.remove();
    });

    it("refuses a blank global variable name", () => {
      const el = region("<p>Hello</p>");
      const before = el.innerHTML;
      expect(insertRichGlobalVariable(el, "  ", "value")).toBe(false);
      expect(el.innerHTML).toBe(before);
      clearSelection();
      el.remove();
    });

    it("inserts an inline template anchor with the shared variant attributes", () => {
      const el = region("<p>Read </p>");
      placeCaret(el.querySelector("p") as Element, 5);
      expect(
        insertRichInlineTemplate(el, {
          path: "/Sites/corp/teasers/news",
          text: "News teaser",
          dependentId: "4242",
          dependentVariantId: "7",
          jcrPath: "/Sites/corp/teasers/news",
        }),
      ).toBe(true);
      const anchor = el.querySelector("a");
      expect(anchor).not.toBeNull();
      expect(anchor?.getAttribute("href")).toBe("/Sites/corp/teasers/news");
      expect(anchor?.textContent).toBe("News teaser");
      expect(anchor?.getAttribute("rxinlineslot")).toBe("105");
      expect(anchor?.getAttribute("inlinetype")).toBe("rxvariant");
      expect(anchor?.getAttribute("sys_dependentid")).toBe("4242");
      expect(anchor?.getAttribute("sys_dependentvariantid")).toBe("7");
      expect(anchor?.getAttribute("data-jcrpath")).toBe(
        "/Sites/corp/teasers/news",
      );
      expect(anchor?.getAttribute("rxselectedtext")).toBe("News teaser");
      clearSelection();
      el.remove();
    });

    it("falls back to the path as anchor text when text is blank", () => {
      const el = region("<p>x</p>");
      expect(
        insertRichInlineTemplate(el, {
          path: "/Sites/corp/teasers/news",
          dependentId: "4242",
          dependentVariantId: "7",
        }),
      ).toBe(true);
      expect(el.querySelector("a")?.textContent).toBe(
        "/Sites/corp/teasers/news",
      );
      clearSelection();
      el.remove();
    });

    it("refuses an inline template without resolved relationship ids", () => {
      // PSInlineLinkField.processInlineLink throws on a variant anchor
      // missing sys_dependentid or sys_dependentvariantid.
      const el = region("<p>Read </p>");
      const before = el.innerHTML;
      expect(
        insertRichInlineTemplate(el, { path: "/Sites/corp/teasers/news" }),
      ).toBe(false);
      expect(
        insertRichInlineTemplate(el, {
          path: "/Sites/corp/teasers/news",
          dependentId: "4242",
        }),
      ).toBe(false);
      expect(
        insertRichInlineTemplate(el, {
          path: "/Sites/corp/teasers/news",
          dependentVariantId: "7",
        }),
      ).toBe(false);
      expect(el.innerHTML).toBe(before);
      clearSelection();
      el.remove();
    });

    it("refuses an anchor insert inside an existing link", () => {
      const el = region('<p><a href="https://example.com">About the site</a></p>');
      const anchorText = el.querySelector("a")?.firstChild as Text;
      const range = el.ownerDocument.createRange();
      range.setStart(anchorText, 6);
      range.collapse(true);
      const selection = el.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      const before = el.innerHTML;
      expect(
        insertRichInlineTemplate(el, {
          path: "/Sites/corp/teasers/news",
          text: "Teaser",
          dependentId: "4242",
          dependentVariantId: "7",
        }),
      ).toBe(false);
      expect(insertRichHtmlFragment(el, '<a href="https://x.test">x</a>')).toBe(
        false,
      );
      expect(el.innerHTML).toBe(before);
      expect(el.querySelectorAll("a")).toHaveLength(1);
      clearSelection();
      el.remove();
    });

    it("splits the caret paragraph for a semantic block fragment", () => {
      const el = region("<p>Hello world</p>");
      placeCaret(el.querySelector("p") as Element, 5);
      expect(
        insertRichHtmlFragment(el, "<figure><img src=\"/a.png\"></figure>"),
      ).toBe(true);
      expect(el.querySelector("figure img")).not.toBeNull();
      expect(el.textContent).toContain("Hello");
      expect(el.textContent).toContain("world");
      expect(el.querySelectorAll("p").length).toBeGreaterThan(1);
      clearSelection();
      el.remove();
    });

    it("refuses an anchor insert inside an anchor-hosted region", () => {
      // An assembled HTML field can map onto an <a> host itself.
      const host = document.createElement("a");
      host.setAttribute("href", "https://example.com");
      host.textContent = "Hello world";
      document.body.appendChild(host);
      const text = host.firstChild as Text;
      const range = host.ownerDocument.createRange();
      range.setStart(text, 5);
      range.collapse(true);
      const selection = host.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      const before = host.innerHTML;
      expect(
        insertRichInlineTemplate(host, {
          path: "/Sites/corp/teasers/news",
          text: "Teaser",
          dependentId: "4242",
          dependentVariantId: "7",
        }),
      ).toBe(false);
      expect(insertRichHtmlFragment(host, '<a href="https://x.test">x</a>')).toBe(
        false,
      );
      expect(host.innerHTML).toBe(before);
      expect(host.querySelectorAll("a")).toHaveLength(0);
      clearSelection();
      host.remove();
    });

    it("refuses an anchor insert into a field nested inside a link", () => {
      // The assembled field can be a span inside an anchoring paragraph.
      const outer = document.createElement("a");
      outer.setAttribute("href", "https://example.com/outer");
      const regionEl = document.createElement("span");
      regionEl.textContent = "Hello world";
      outer.appendChild(regionEl);
      document.body.appendChild(outer);
      const text = regionEl.firstChild as Text;
      const range = document.createRange();
      range.setStart(text, 5);
      range.collapse(true);
      const selection = document.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      const before = outer.innerHTML;
      expect(
        insertRichInlineTemplate(regionEl, {
          path: "/Sites/corp/teasers/news",
          text: "Teaser",
          dependentId: "4242",
          dependentVariantId: "7",
        }),
      ).toBe(false);
      expect(insertRichHtmlFragment(regionEl, '<a href="/x">x</a>')).toBe(false);
      expect(outer.innerHTML).toBe(before);
      expect(outer.querySelectorAll("a")).toHaveLength(0);
      clearSelection();
      outer.remove();
    });

    it("treats a nested block descendant as block content", () => {
      const el = region("<p>Hello world</p>");
      placeCaret(el.querySelector("p") as Element, 5);
      expect(
        insertRichHtmlFragment(el, '<a href="/x"><div>Card</div></a>'),
      ).toBe(true);
      expect(el.querySelector("a div")).not.toBeNull();
      expect(el.textContent).toContain("Hello");
      expect(el.textContent).toContain("world");
      // The caret paragraph split so the div never nests inside a <p>.
      expect(el.querySelector("p a div")).toBeNull();
      clearSelection();
      el.remove();
    });

    it("refuses unsafe or blank inline template paths", () => {
      const el = region("<p>Hello</p>");
      const before = el.innerHTML;
      const ids = { dependentId: "4242", dependentVariantId: "7" };
      expect(insertRichInlineTemplate(el, { path: "  ", ...ids })).toBe(false);
      expect(
        insertRichInlineTemplate(el, {
          path: "javascript:alert(1)",
          ...ids,
        }),
      ).toBe(false);
      expect(
        insertRichInlineTemplate(el, { path: "data:text/html,x", ...ids }),
      ).toBe(false);
      expect(el.querySelector("a")).toBeNull();
      expect(el.innerHTML).toBe(before);
      clearSelection();
      el.remove();
    });
  });

  describe("table merge, split, and caption (#9874)", () => {
    const GRID_HTML =
      "<table><tbody>" +
      '<tr><th scope="col">H1</th><th scope="col">H2</th><th scope="col">H3</th></tr>' +
      "<tr><td>a1</td><td>a2</td><td>a3</td></tr>" +
      "<tr><td>b1</td><td>b2</td><td>b3</td></tr>" +
      "</tbody></table>";

    /** Cell element at physical row/child index. */
    function cellAt(el: HTMLElement, rowIndex: number, childIndex: number): Element {
      return el.querySelectorAll("tr")[rowIndex].children[childIndex];
    }

    /** Collapse the caret into the text of the cell at (row, child). */
    function caretInCell(el: HTMLElement, rowIndex: number, childIndex: number): void {
      const text = cellAt(el, rowIndex, childIndex).firstChild as Text;
      const range = el.ownerDocument.createRange();
      range.setStart(text, 0);
      range.collapse(true);
      const selection = el.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }

    /** Select from the start of {@code startCell} to the end of {@code endCell}. */
    function selectCellRange(
      el: HTMLElement,
      startCell: Element,
      endCell: Element,
    ): void {
      const range = el.ownerDocument.createRange();
      range.setStart(startCell.firstChild as Text, 0);
      const endText = endCell.lastChild as Text;
      range.setEnd(endText, (endText.textContent ?? "").length);
      const selection = el.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }

    it("merges the selected horizontal cells and preserves their content", () => {
      const el = region(GRID_HTML);
      selectCellRange(el, cellAt(el, 1, 0), cellAt(el, 1, 1));
      expect(mergeRichTableCells(el)).toBe(true);
      const rows = el.querySelectorAll("tr");
      expect(rows).toHaveLength(3);
      expect(rows[1].children).toHaveLength(2);
      const merged = rows[1].children[0];
      expect(merged.getAttribute("colspan")).toBe("2");
      expect(merged.getAttribute("rowspan")).toBeNull();
      expect(merged.textContent).toBe("a1a2");
      expect(rows[1].children[1].textContent).toBe("a3");
      // The caret lands in the merged cell and the #9845 structural edits
      // keep refusing merged-cell tables (guard regression).
      expect(richInlineState(el).inTable).toBe(true);
      expect(addRichTableRow(el)).toBe(false);
      clearSelection();
      el.remove();
    });

    it("merges a 2x2 block and collapses the fully covered row", () => {
      const el = region(
        "<table><tbody>" +
          "<tr><td>a1</td><td>a2</td></tr>" +
          "<tr><td>b1</td><td>b2</td></tr>" +
          "</tbody></table>",
      );
      selectCellRange(el, cellAt(el, 0, 0), cellAt(el, 1, 1));
      expect(mergeRichTableCells(el)).toBe(true);
      const rows = el.querySelectorAll("tr");
      expect(rows).toHaveLength(1);
      const merged = rows[0].children[0];
      expect(merged.getAttribute("colspan")).toBe("2");
      // The covered row was removed, so the anchor's rowspan clamps to 1.
      expect(merged.getAttribute("rowspan")).toBeNull();
      expect(merged.textContent).toBe("a1a2b1b2");
      clearSelection();
      el.remove();
    });

    it("merges vertically and keeps a row another rowspan still covers", () => {
      const el = region(
        "<table><tbody>" +
          '<tr><td rowspan="2">A</td><td>b1</td></tr>' +
          "<tr><td>b2</td></tr>" +
          "</tbody></table>",
      );
      // Row 1 holds only b2 (logical column 1, beside A's rowspan).
      selectCellRange(el, cellAt(el, 0, 1), cellAt(el, 1, 0));
      expect(mergeRichTableCells(el)).toBe(true);
      const rows = el.querySelectorAll("tr");
      expect(rows).toHaveLength(2);
      const merged = rows[0].children[1];
      expect(merged.getAttribute("rowspan")).toBe("2");
      expect(merged.getAttribute("colspan")).toBeNull();
      expect(merged.textContent).toBe("b1b2");
      // A still spans row 1, so the empty row stays for its rowspan.
      expect(rows[0].children[0].getAttribute("rowspan")).toBe("2");
      expect(rows[1].children).toHaveLength(0);
      clearSelection();
      el.remove();
    });

    it("refuses merge on a single cell, outside a table, or on a non-rectangle", () => {
      const single = region(GRID_HTML);
      caretInCell(single, 1, 0);
      const singleBefore = single.innerHTML;
      expect(mergeRichTableCells(single)).toBe(false);
      expect(single.innerHTML).toBe(singleBefore);
      clearSelection();
      single.remove();

      const outside = region("<p>plain text</p>");
      placeCaret(outside.querySelector("p") as HTMLElement, 2);
      const outsideBefore = outside.innerHTML;
      expect(mergeRichTableCells(outside)).toBe(false);
      expect(outside.innerHTML).toBe(outsideBefore);
      clearSelection();
      outside.remove();

      // L-shape selection (a1, a2, b1 — b2 missing) is not a rectangle.
      const lshape = region(
        "<table><tbody>" +
          "<tr><td>a1</td><td>a2</td></tr>" +
          "<tr><td>b1</td><td>b2</td></tr>" +
          "</tbody></table>",
      );
      selectCellRange(lshape, cellAt(lshape, 0, 0), cellAt(lshape, 1, 0));
      const lshapeBefore = lshape.innerHTML;
      expect(mergeRichTableCells(lshape)).toBe(false);
      expect(lshape.innerHTML).toBe(lshapeBefore);
      clearSelection();
      lshape.remove();
    });

    it("refuses a merge selection spanning two tables", () => {
      const el = region(
        "<table><tbody><tr><td>t1a</td><td>t1b</td></tr></tbody></table>" +
          "<table><tbody><tr><td>t2a</td><td>t2b</td></tr></tbody></table>",
      );
      const tables = el.querySelectorAll("table");
      selectCellRange(
        el,
        tables[0].querySelector("td") as Element,
        tables[1].querySelectorAll("td")[1] as Element,
      );
      const before = el.innerHTML;
      expect(mergeRichTableCells(el)).toBe(false);
      expect(el.innerHTML).toBe(before);
      clearSelection();
      el.remove();
    });

    it("splits a merged cell back into grid cells and mirrors its tag", () => {
      const el = region(GRID_HTML);
      selectCellRange(el, cellAt(el, 1, 0), cellAt(el, 1, 1));
      expect(mergeRichTableCells(el)).toBe(true);
      expect(el.querySelectorAll("tr")[1].children).toHaveLength(2);
      // The merge parks the caret in the merged cell, so Split applies to it.
      expect(splitRichTableCell(el)).toBe(true);
      const rows = el.querySelectorAll("tr");
      expect(rows[1].children).toHaveLength(3);
      expect(rows[1].children[0].getAttribute("colspan")).toBeNull();
      expect(rows[1].children[0].textContent).toBe("a1a2");
      expect(rows[1].children[1].tagName).toBe("TD");
      expect(rows[1].children[1].innerHTML).toBe("<br>");
      expect(rows[1].children[2].textContent).toBe("a3");
      clearSelection();
      el.remove();
    });

    it("splits a rowspan cell into the rows below at logical column positions", () => {
      const el = region(
        "<table><tbody>" +
          '<tr><td>a1</td><td rowspan="2">span</td><td>a3</td></tr>' +
          "<tr><td>b1</td><td>b3</td></tr>" +
          "</tbody></table>",
      );
      // Row 1 holds b1 (col 0) and b3 (col 2) around the spanning cell.
      caretInCell(el, 0, 1);
      expect(splitRichTableCell(el)).toBe(true);
      const rows = el.querySelectorAll("tr");
      expect(rows[0].children[1].getAttribute("rowspan")).toBeNull();
      expect(rows[0].children[1].textContent).toBe("span");
      expect(rows[1].children).toHaveLength(3);
      expect(rows[1].children[0].textContent).toBe("b1");
      expect(rows[1].children[1].innerHTML).toBe("<br>");
      expect(rows[1].children[2].textContent).toBe("b3");
      clearSelection();
      el.remove();
    });

    it("refuses split on a plain cell and outside a table", () => {
      const el = region(GRID_HTML);
      caretInCell(el, 1, 0);
      const before = el.innerHTML;
      expect(splitRichTableCell(el)).toBe(false);
      expect(el.innerHTML).toBe(before);
      clearSelection();
      el.remove();

      const outside = region("<p>plain text</p>");
      placeCaret(outside.querySelector("p") as HTMLElement, 1);
      expect(splitRichTableCell(outside)).toBe(false);
      clearSelection();
      outside.remove();
    });

    it("sets, replaces, and removes the caret table caption", () => {
      const el = region(GRID_HTML);
      caretInCell(el, 1, 1);
      expect(richTableCaption(el)).toBe("");
      expect(setRichTableCaption(el, "  Quarterly results  ")).toBe(true);
      const table = el.querySelector("table") as HTMLTableElement;
      expect(table.firstElementChild?.tagName).toBe("CAPTION");
      expect(table.querySelector("caption")?.textContent).toBe("Quarterly results");
      expect(richTableCaption(el)).toBe("Quarterly results");
      // Unchanged value is a no-op; replacing keeps exactly one caption.
      expect(setRichTableCaption(el, "Quarterly results")).toBe(false);
      expect(setRichTableCaption(el, "Updated caption")).toBe(true);
      expect(table.querySelectorAll("caption")).toHaveLength(1);
      expect(table.querySelector("caption")?.textContent).toBe("Updated caption");
      // Survives a sanitize pass and re-places first in the table.
      sanitizeRichDom(el);
      expect(table.firstElementChild?.tagName).toBe("CAPTION");
      expect(table.querySelector("caption")?.textContent).toBe("Updated caption");
      // Empty removes (link/caption empty-removes contract); re-removing no-ops.
      expect(setRichTableCaption(el, "   ")).toBe(true);
      expect(table.querySelector("caption")).toBeNull();
      expect(setRichTableCaption(el, "")).toBe(false);
      expect(richTableCaption(el)).toBe("");
      clearSelection();
      el.remove();
    });

    it("caption lands before colgroup/tbody and text stays literal", () => {
      const el = region(
        '<table><colgroup><col></colgroup><tbody>' +
          '<tr><td onclick="alert(1)">c1</td></tr></tbody></table>',
      );
      caretInCell(el, 0, 0);
      expect(setRichTableCaption(el, "<img src=x onerror=alert(2)>")).toBe(true);
      const table = el.querySelector("table") as HTMLTableElement;
      expect(table.firstElementChild?.tagName).toBe("CAPTION");
      const caption = table.querySelector("caption") as HTMLElement;
      expect(caption.textContent).toBe("<img src=x onerror=alert(2)>");
      expect(caption.querySelector("img")).toBeNull();
      expect(el.innerHTML).not.toContain("onclick");
      clearSelection();
      el.remove();
    });

    it("captions the innermost table for a nested-table caret", () => {
      const el = region(
        "<table><tbody><tr><td>outer" +
          "<table><tbody><tr><td>inner</td></tr></tbody></table>" +
          "</td></tr></tbody></table>",
      );
      const innerCell = el.querySelector("table table td") as HTMLElement;
      const range = el.ownerDocument.createRange();
      range.setStart(innerCell.firstChild as Text, 0);
      range.collapse(true);
      const selection = el.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      expect(setRichTableCaption(el, "Inner caption")).toBe(true);
      expect(richTableCaption(el)).toBe("Inner caption");
      expect(el.querySelector("table table caption")?.textContent).toBe("Inner caption");
      const outerTable = el.querySelector("table") as HTMLTableElement;
      expect(
        [...outerTable.children].some((child) => child.tagName === "CAPTION"),
      ).toBe(false);
      clearSelection();
      el.remove();
    });

    it("refuses captions outside a table", () => {
      const el = region("<p>plain text</p>");
      placeCaret(el.querySelector("p") as HTMLElement, 2);
      expect(richTableCaption(el)).toBeNull();
      const before = el.innerHTML;
      expect(setRichTableCaption(el, "Nope")).toBe(false);
      expect(el.innerHTML).toBe(before);
      clearSelection();
      el.remove();
    });

    it("clamps oversized colspan to the HTML limit when splitting (Codex P2)", () => {
      const el = region(
        '<table><tbody><tr><td colspan="1001">wide</td></tr></tbody></table>',
      );
      caretInCell(el, 0, 0);
      expect(splitRichTableCell(el)).toBe(true);
      const row = el.querySelectorAll("tr")[0];
      // HTML caps colspan at 1000, so the split yields 1000 cells, never a
      // 1001-column allocation from the raw attribute.
      expect(row.children).toHaveLength(1000);
      expect(row.children[0].textContent).toBe("wide");
      expect(row.children[0].getAttribute("colspan")).toBeNull();
      clearSelection();
      el.remove();
    });

    it("edits and removes the caption when the caret sits inside it (Codex P2)", () => {
      const el = region(
        "<table><caption>Old caption</caption><tbody>" +
          "<tr><td>a1</td></tr></tbody></table>",
      );
      const caretInCaption = (textNode: Text): void => {
        const range = el.ownerDocument.createRange();
        range.setStart(textNode, 0);
        range.collapse(true);
        const selection = el.ownerDocument.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      };
      const captionNode = el.querySelector("caption") as HTMLElement;
      caretInCaption(captionNode.firstChild as Text);
      // inTable is true inside the caption; the caption commands still
      // resolve the containing table instead of silently failing.
      expect(richInlineState(el).inTable).toBe(true);
      expect(richTableCaption(el)).toBe("Old caption");
      expect(setRichTableCaption(el, "New caption")).toBe(true);
      expect(el.querySelector("caption")?.textContent).toBe("New caption");
      caretInCaption(
        (el.querySelector("caption") as HTMLElement).firstChild as Text,
      );
      expect(setRichTableCaption(el, "")).toBe(true);
      expect(el.querySelector("caption")).toBeNull();
      clearSelection();
      el.remove();
    });

    it("treats a negative rowspan as one instead of spanning to the group end (Codex P2)", () => {
      const el = region(
        "<table><tbody>" +
          '<tr><td rowspan="-1">a</td><td>b</td></tr>' +
          "<tr><td>c</td><td>d</td></tr>" +
          "</tbody></table>",
      );
      caretInCell(el, 0, 0);
      const before = el.innerHTML;
      // Negative is invalid HTML (browsers render span 1), never rowspan=0.
      expect(splitRichTableCell(el)).toBe(false);
      expect(el.innerHTML).toBe(before);
      clearSelection();
      el.remove();
    });

    it("normalizes explicit rowspans whose effective height is one (Codex P2)", () => {
      // rowspan="0" in its group's last row spans one row, but the raw
      // attribute still blocks structural edits until Split clears it.
      const zeroRow = region(
        "<table><tbody>" +
          "<tr><td>a</td><td>b</td></tr>" +
          '<tr><td rowspan="0">c</td><td>d</td></tr>' +
          "</tbody></table>",
      );
      caretInCell(zeroRow, 1, 0);
      expect(splitRichTableCell(zeroRow)).toBe(true);
      expect(
        zeroRow.querySelectorAll("tr")[1].children[0].getAttribute("rowspan"),
      ).toBeNull();
      expect(zeroRow.querySelectorAll("tr")).toHaveLength(2);
      expect(zeroRow.querySelectorAll("tr")[1].children).toHaveLength(2);
      clearSelection();
      zeroRow.remove();

      // rowspan="2" in a one-row group clamps to one row the same way.
      const oneRow = region(
        '<table><tbody><tr><td rowspan="2">x</td><td>y</td></tr></tbody></table>',
      );
      caretInCell(oneRow, 0, 0);
      expect(splitRichTableCell(oneRow)).toBe(true);
      expect(
        oneRow.querySelectorAll("tr")[0].children[0].getAttribute("rowspan"),
      ).toBeNull();
      expect(oneRow.querySelectorAll("tr")).toHaveLength(1);
      expect(oneRow.querySelectorAll("tr")[0].children).toHaveLength(2);
      clearSelection();
      oneRow.remove();
    });

    it("keeps merged/caption markup intact through serialize and reparse", () => {
      const el = region(GRID_HTML);
      selectCellRange(el, cellAt(el, 1, 0), cellAt(el, 1, 1));
      expect(mergeRichTableCells(el)).toBe(true);
      caretInCell(el, 1, 0);
      expect(setRichTableCaption(el, "Persisted caption")).toBe(true);
      const html = el.innerHTML;
      clearSelection();
      el.remove();
      const reparsed = region(html);
      expect(reparsed.querySelector("caption")?.textContent).toBe(
        "Persisted caption",
      );
      expect(reparsed.querySelectorAll("tr")[1].children).toHaveLength(2);
      expect(
        reparsed.querySelectorAll("tr")[1].children[0].getAttribute("colspan"),
      ).toBe("2");
      clearSelection();
      reparsed.remove();
    });
  });
});
