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
  applyRichManagedLink,
  captureRichSelection,
  clearRichFormatting,
  insertRichImage,
  isRichImageInsertable,
  isRichImagePick,
  isSafeRichUrl,
  removeRichLink,
  restoreRichSelection,
  richInlineState,
  sanitizeRichDom,
  sanitizeRichHtml,
  setRichBlockFormat,
  toggleRichBlockquote,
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
});
