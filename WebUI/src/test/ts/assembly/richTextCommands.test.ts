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
  restoreRichSelection,
  richInlineState,
  sanitizeRichDom,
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
});
