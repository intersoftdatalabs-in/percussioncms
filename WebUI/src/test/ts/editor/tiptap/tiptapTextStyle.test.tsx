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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { Editor } from "@tiptap/core";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { createTipTapEditorExtensions } from "../../../../main/ts/editor/tiptap/tiptapSetup";
import {
  parseSafeSpanStyles,
  sanitizeClassList,
  sanitizeCssColor,
} from "../../../../main/ts/editor/tiptap/tiptapTextStyle";
import { sanitizeAnchorName } from "../../../../main/ts/editor/tiptap/tiptapPercussionNodes";
import { roundTripHtmlFragment } from "../../../../main/ts/editor/tiptap/tiptapRoundTrip";
import { TipTapToolbar } from "../../../../main/ts/editor/tiptap/TipTapToolbar";

function makeEditor(html = "<p>Hello world</p>"): Editor {
  return new Editor({
    extensions: createTipTapEditorExtensions(),
    content: html,
  });
}

afterEach(() => {
  cleanup();
});

describe("span style sanitizers (#8397)", () => {
  it("accepts hex, rgb(), hsl(), and named colors, normalized lowercase", () => {
    expect(sanitizeCssColor("#FF0000")).toBe("#ff0000");
    expect(sanitizeCssColor("rgb(255, 0, 0)")).toBe("rgb(255, 0, 0)");
    expect(sanitizeCssColor("rgba(0, 128, 255, 0.5)")).toBe(
      "rgba(0, 128, 255, 0.5)",
    );
    expect(sanitizeCssColor("hsl(120, 50%, 50%)")).toBe("hsl(120, 50%, 50%)");
    expect(sanitizeCssColor(" RED ")).toBe("red");
    expect(sanitizeCssColor("rebeccapurple")).toBe("rebeccapurple");
  });

  it("rejects unsafe or malformed colors", () => {
    expect(sanitizeCssColor("url(javascript:alert(1))")).toBeNull();
    expect(sanitizeCssColor("expression(alert(1))")).toBeNull();
    expect(sanitizeCssColor("red; behavior: url(x)")).toBeNull();
    expect(sanitizeCssColor('red" onclick="x')).toBeNull();
    expect(sanitizeCssColor("notacolorword")).toBeNull();
    expect(sanitizeCssColor("#12")).toBeNull();
    expect(sanitizeCssColor("")).toBeNull();
    expect(sanitizeCssColor(null)).toBeNull();
  });

  it("keeps only well-formed class tokens, de-duplicated", () => {
    expect(sanitizeClassList("callout  lead callout")).toBe("callout lead");
    expect(sanitizeClassList("ok;evil also-ok")).toBe("also-ok");
    expect(sanitizeClassList(";;;")).toBeNull();
    expect(sanitizeClassList(null)).toBeNull();
  });

  it("drops unsafe/unknown declarations but keeps safe ones", () => {
    const styles = parseSafeSpanStyles(
      "color: blue; position: fixed; background-color: url(javascript:x);" +
        " font-weight: 700; font-size: 14px; width: expression(x)",
    );
    expect(styles.color).toBe("blue");
    expect(styles.backgroundColor).toBeNull();
    expect(styles.fontWeight).toBe("700");
    expect(styles.fontSize).toBe("14px");
  });

  it("keeps the earlier valid value when a later duplicate is invalid (#8458)", () => {
    // CSS cascade: an invalid later declaration is dropped, not applied
    // over the earlier valid one.
    expect(parseSafeSpanStyles("color: red; color: notacolor").color).toBe(
      "red",
    );
    expect(
      parseSafeSpanStyles("font-weight: 700; font-weight: bogus").fontWeight,
    ).toBe("700");
    // A later VALID duplicate still wins, over an invalid or valid earlier.
    expect(parseSafeSpanStyles("color: notacolor; color: blue").color).toBe(
      "blue",
    );
    expect(parseSafeSpanStyles("color: red; color: blue").color).toBe("blue");
    // HTML level: the stored span keeps the valid color through a round-trip.
    const html = roundTripHtmlFragment(
      '<p><span style="color: red; color: notacolor;">Dup</span></p>',
    );
    expect(html).toContain("color: red;");
    expect(html).not.toContain("notacolor");
  });

  it("accepts percentage rgb() and rejects malformed rgb() (#8397 review)", () => {
    expect(sanitizeCssColor("rgb(100%, 0%, 0%)")).toBe("rgb(100%, 0%, 0%)");
    expect(sanitizeCssColor("rgb(100% 0% 0%)")).toBe("rgb(100% 0% 0%)");
    expect(sanitizeCssColor("rgb(100%,, 0%,, 0%)")).toBeNull();
  });

  it("keeps quoted multi-word font families (#8397 review)", () => {
    const styles = parseSafeSpanStyles(
      "font-family: 'Times New Roman', serif; color: #111111",
    );
    expect(styles.fontFamily).toBe('"Times New Roman", serif');
    expect(styles.color).toBe("#111111");
    expect(
      parseSafeSpanStyles('font-family: "Courier New", monospace').fontFamily,
    ).toBe('"Courier New", monospace');
    expect(
      parseSafeSpanStyles("font-family: url(javascript:alert(1))").fontFamily,
    ).toBeNull();
  });

  it("validates bookmark anchor names", () => {
    expect(sanitizeAnchorName("section-1")).toBe("section-1");
    expect(sanitizeAnchorName("top")).toBe("top");
    expect(sanitizeAnchorName("bad name")).toBeNull();
    expect(sanitizeAnchorName('x" onclick="y')).toBeNull();
    expect(sanitizeAnchorName("-leading-dash")).toBeNull();
    expect(sanitizeAnchorName("")).toBeNull();
    expect(sanitizeAnchorName(null)).toBeNull();
  });
});

describe("styled span + bookmark round-trips (#8397)", () => {
  it("preserves a combined styled span", () => {
    const html = roundTripHtmlFragment(
      '<p><span class="note" style="color: rgb(255, 0, 0); background-color: rgb(255, 255, 0);">Hot</span></p>',
    );
    expect(html).toContain('class="note"');
    expect(html).toContain("color: rgb(255, 0, 0);");
    expect(html).toContain("background-color: rgb(255, 255, 0);");
    expect(html).toContain("Hot");
  });

  it("preserves empty and text-wrapping bookmark anchors", () => {
    expect(
      roundTripHtmlFragment('<p>A<a name="s1" id="s1"></a>B</p>'),
    ).toContain('<a name="s1" id="s1"></a>');
    expect(
      roundTripHtmlFragment('<p><a name="top" id="top">Top</a> text</p>'),
    ).toContain('<a name="top" id="top">Top</a>');
  });

  it("stacks the bold mark on a bold-weight styled span", () => {
    // StarterKit's bold mark parses font-weight:bold too, so the run
    // gains <strong> around the preserved styled span — bold survives
    // either way; the zero-drift corpus therefore uses a 400 weight.
    const html = roundTripHtmlFragment(
      '<p><span style="font-weight: bold; color: rgb(255, 0, 0);">Bold red</span></p>',
    );
    expect(html).toContain("<strong>");
    expect(html).toContain("font-weight: bold;");
    expect(html).toContain("color: rgb(255, 0, 0);");
  });

  it("strips event handlers and unsafe styles on parse (XSS)", () => {
    const html = roundTripHtmlFragment(
      '<p><span style="color: red; position: fixed;" onclick="alert(1)">x</span></p>',
    );
    expect(html).toContain("color: red;");
    expect(html).not.toContain("onclick");
    expect(html).not.toContain("position");

    const unsafeStyle = roundTripHtmlFragment(
      '<p><span style="background-color: url(javascript:alert(1))">y</span></p>',
    );
    expect(unsafeStyle).not.toContain("<span");
    expect(unsafeStyle).toContain("y");

    const unsafeAnchor = roundTripHtmlFragment(
      '<p><a name="ok-1" onclick="alert(1)">z</a></p>',
    );
    expect(unsafeAnchor).toContain('name="ok-1"');
    expect(unsafeAnchor).not.toContain("onclick");
    expect(unsafeAnchor).not.toContain("alert");
  });

  it("ignores raw color/classname HTML attributes on styled spans (no sanitizer bypass)", () => {
    // TipTap injects a default per-attribute parser for attributes without
    // parseHTML, merged AFTER getAttrs — the mark opts out explicitly, so
    // raw color=/backgroundcolor=/classname= attributes never reach state.
    const html = roundTripHtmlFragment(
      '<p><span style="color: red;" color="blue" backgroundcolor="url(javascript:alert(1))" classname="evil">x</span></p>',
    );
    expect(html).toContain("color: red;");
    expect(html).not.toContain("blue");
    expect(html).not.toContain("url(");
    expect(html).not.toContain("evil");
    expect(html).not.toContain("alert");
  });

  it("ignores a raw unsanitized id on a bookmark anchor (no sanitizer bypass)", () => {
    const html = roundTripHtmlFragment(
      '<p><a name="ok-1" id="bad id">z</a></p>',
    );
    expect(html).toContain('name="ok-1"');
    expect(html).not.toContain("bad id");
    expect(html).toContain(">z</a>");
  });

  it("drops an anchor whose name is not a safe token", () => {
    const html = roundTripHtmlFragment('<p><a name="bad name">t</a></p>');
    expect(html).not.toContain("bad name");
    expect(html).toContain("t");
  });
});

describe("textStyle + percAnchor commands (#8397)", () => {
  it("merges text color and highlight into one span, clears independently", () => {
    const editor = makeEditor();
    try {
      editor.commands.selectAll();
      expect(editor.commands.setTextColor("#ff0000")).toBe(true);
      // DOM style serialization canonicalizes hex to rgb() (as TinyMCE
      // writes it), so the stored form carries the rgb() spelling.
      expect(editor.getHTML()).toContain(
        '<span style="color: rgb(255, 0, 0);">Hello world</span>',
      );
      expect(editor.commands.setHighlightColor("#ffff00")).toBe(true);
      const merged = editor.getHTML();
      expect(merged.match(/<span/g)).toHaveLength(1);
      expect(merged).toContain("background-color: rgb(255, 255, 0);");
      expect(merged).toContain("color: rgb(255, 0, 0);");
      expect(editor.commands.setTextColor(null)).toBe(true);
      const cleared = editor.getHTML();
      expect(cleared).toContain("background-color: rgb(255, 255, 0);");
      expect(cleared).not.toContain("color: rgb(255, 0, 0)");
      expect(editor.commands.unsetTextStyle()).toBe(true);
      expect(editor.getHTML()).not.toContain("<span");
    } finally {
      editor.destroy();
    }
  });

  it("refuses an unsafe color without touching the document", () => {
    const editor = makeEditor();
    try {
      editor.commands.selectAll();
      expect(editor.commands.setTextColor("url(javascript:alert(1))")).toBe(
        false,
      );
      expect(editor.getHTML()).toBe("<p>Hello world</p>");
    } finally {
      editor.destroy();
    }
  });

  it("inserts an empty bookmark at the caret and wraps a selection", () => {
    const editor = makeEditor("<p>Hi</p>");
    try {
      editor.commands.setTextSelection(3);
      expect(editor.commands.insertPercAnchor("sec-1")).toBe(true);
      expect(editor.getHTML()).toContain('<a name="sec-1" id="sec-1"></a>');
      expect(editor.getHTML()).toContain("Hi");
    } finally {
      editor.destroy();
    }

    const wrapping = makeEditor("<p>Section</p>");
    try {
      // Inline wrap: select the paragraph text (positions 1..8), not the
      // whole block — a block-spanning range is refused by the command.
      wrapping.commands.setTextSelection({ from: 1, to: 8 });
      expect(wrapping.commands.insertPercAnchor("s1")).toBe(true);
      expect(wrapping.getHTML()).toContain(
        '<a name="s1" id="s1">Section</a>',
      );
    } finally {
      wrapping.destroy();
    }
  });

  it("shows/hides the empty-bookmark badge live as content changes (#8458)", () => {
    const editor = makeEditor('<p>A<a name="s1" id="s1"></a>B</p>');
    try {
      const anchorEdit = () =>
        editor.view.dom.querySelector(".perc-anchor-edit");
      const badgeVisible = () => anchorEdit()?.textContent.includes("⚓");
      // Empty bookmark: the ⚓ badge renders beside the contentDOM.
      expect(badgeVisible()).toBe(true);
      // The badge is non-editable chrome: Chromium otherwise lets the
      // caret land in it at the empty anchor's boundary and typed text
      // leaks into the badge span instead of the anchor content (#8458
      // live proof, Playwright spec editor-host-tiptap-span-color-anchor).
      expect(
        anchorEdit()?.querySelector('span[aria-hidden="true"]')
          ?.getAttribute("contenteditable"),
      ).toBe("false");
      // Caret inside the empty anchor (paragraph content starts at 1,
      // "A" is one unit, the anchor node opens at 2, its content at 3).
      editor.commands.setTextSelection(3);
      editor.commands.insertContent("hi");
      expect(editor.getHTML()).toContain('<a name="s1" id="s1">hi</a>');
      // No re-render happened: the node view update() hid the badge live.
      expect(badgeVisible()).toBe(false);
      // Rename under the caret syncs the edit-surface anchor attrs live.
      expect(editor.commands.insertPercAnchor("renamed")).toBe(true);
      expect(anchorEdit()?.querySelector("a")?.getAttribute("name")).toBe(
        "renamed",
      );
      expect(badgeVisible()).toBe(false);
      // Deleting the anchor's text brings the badge back live.
      editor.commands.setTextSelection({ from: 3, to: 5 });
      editor.commands.deleteSelection();
      expect(editor.getHTML()).toContain('<a name="renamed" id="renamed"></a>');
      expect(badgeVisible()).toBe(true);
    } finally {
      editor.destroy();
    }
  });

  it("renames and removes the bookmark under the caret", () => {
    const editor = makeEditor('<p><a name="old" id="old">Text</a></p>');
    try {
      editor.commands.setTextSelection(3);
      expect(editor.isActive("percAnchor")).toBe(true);
      expect(editor.commands.insertPercAnchor("new-name")).toBe(true);
      expect(editor.getHTML()).toContain(
        '<a name="new-name" id="new-name">Text</a>',
      );
      expect(editor.commands.removePercAnchor()).toBe(true);
      expect(editor.getHTML()).toBe("<p>Text</p>");
      expect(editor.commands.removePercAnchor()).toBe(false);
    } finally {
      editor.destroy();
    }
  });

  it("renames and removes a bookmark selected across its outer boundaries (#8397 review)", () => {
    const editor = makeEditor('<p><a name="bm" id="bm">Section</a></p>');
    try {
      // The anchor spans paragraph positions 1..10 (content "Section" plus
      // its two node-boundary tokens); a selection from its outer boundary
      // to its outer boundary starts in the paragraph, not inside the
      // anchor, so isActive() is true while a $from-ancestor lookup alone
      // would miss it.
      editor.commands.setTextSelection({ from: 1, to: 10 });
      expect(editor.isActive("percAnchor")).toBe(true);
      expect(editor.commands.insertPercAnchor("renamed")).toBe(true);
      expect(editor.getHTML()).toContain(
        '<a name="renamed" id="renamed">Section</a>',
      );
      editor.commands.setTextSelection({ from: 1, to: 10 });
      expect(editor.commands.removePercAnchor()).toBe(true);
      expect(editor.getHTML()).toBe("<p>Section</p>");
    } finally {
      editor.destroy();
    }
  });

  it("merges per-run on a mixed-style range without smearing (#8397 review)", () => {
    const editor = makeEditor(
      '<p>Plain <span class="note" style="color: red;">Red</span> tail</p>',
    );
    try {
      editor.commands.selectAll();
      expect(editor.commands.setHighlightColor("#ffff00")).toBe(true);
      const html = editor.getHTML();
      // The styled run keeps its own class+color and gains the highlight;
      // the plain runs gain ONLY the highlight (no smeared class/color).
      expect(html).toContain('class="note"');
      expect(html).toContain("color: red;");
      expect(html).toContain("background-color: rgb(255, 255, 0);");
      expect(html.match(/class="note"/g)).toHaveLength(1);
      expect(html.match(/color: red;/g)).toHaveLength(1);
      expect(html.match(/background-color: rgb\(255, 255, 0\);/g)).toHaveLength(3);
      // Clearing the text color over the mixed range leaves the rest intact.
      expect(editor.commands.setTextColor(null)).toBe(true);
      const cleared = editor.getHTML();
      expect(cleared).not.toContain("color: red;");
      expect(cleared).toContain('class="note"');
    } finally {
      editor.destroy();
    }
  });

  it("refuses an anchor inside a link (no nested <a>)", () => {
    const editor = makeEditor(
      '<p><a href="https://example.com">Linked</a></p>',
    );
    try {
      editor.commands.setTextSelection({ from: 1, to: 7 });
      expect(editor.commands.insertPercAnchor("nope")).toBe(false);
      expect(editor.getHTML()).not.toContain('name="nope"');
    } finally {
      editor.destroy();
    }
  });

  it("refuses anchors spanning into a link/bookmark and links inside a bookmark (#8397 review)", () => {
    // Range starts OUTSIDE the link but spans into it: still refused.
    const intoLink = makeEditor(
      '<p>Go <a href="https://example.com">here</a> now</p>',
    );
    try {
      intoLink.commands.setTextSelection({ from: 1, to: 6 });
      expect(intoLink.commands.insertPercAnchor("span-in")).toBe(false);
      expect(intoLink.getHTML()).not.toContain('name="span-in"');
    } finally {
      intoLink.destroy();
    }

    // Range starts outside an existing bookmark but spans across it.
    const acrossAnchor = makeEditor(
      '<p>Pre <a name="inner" id="inner">marked</a> post</p>',
    );
    try {
      acrossAnchor.commands.setTextSelection({ from: 1, to: 11 });
      expect(acrossAnchor.commands.insertPercAnchor("outer")).toBe(false);
      expect(acrossAnchor.getHTML()).not.toContain('name="outer"');
    } finally {
      acrossAnchor.destroy();
    }

    // The Link dialog inside a bookmark must not nest <a href> in <a name>.
    const insideAnchor = makeEditor(
      '<p><a name="bm" id="bm">Anchored</a></p>',
    );
    try {
      insideAnchor.commands.setTextSelection({ from: 2, to: 6 });
      insideAnchor.commands.setLink({ href: "https://example.com" });
      expect(insideAnchor.getHTML()).not.toContain("<a href");
      expect(insideAnchor.getHTML()).toContain('name="bm"');
    } finally {
      insideAnchor.destroy();
    }

    // A link applied ACROSS an existing bookmark (selection starts
    // outside it) must also refuse — no nested <a> either way.
    const spanningAnchor = makeEditor(
      '<p>Pre <a name="bm" id="bm">marked</a> post</p>',
    );
    try {
      spanningAnchor.commands.setTextSelection({ from: 1, to: 12 });
      expect(
        spanningAnchor.commands.setLink({ href: "https://example.com" }),
      ).toBe(false);
      expect(spanningAnchor.getHTML()).not.toContain("<a href");
      expect(spanningAnchor.getHTML()).toContain('name="bm"');
    } finally {
      spanningAnchor.destroy();
    }
  });

  it("refuses bookmark insertion inside a code block without data loss (#8397 review)", () => {
    const editor = makeEditor("<pre>code();</pre>");
    try {
      // Collapsed caret: insertContent must refuse, not drop the anchor.
      editor.commands.setTextSelection(2);
      expect(editor.commands.insertPercAnchor("bm")).toBe(false);
      expect(editor.getHTML()).not.toContain("<a ");
      expect(editor.getHTML()).toContain("code();");
      // Range: wrapping must refuse instead of fitting/dropping the node
      // and deleting the selected code.
      editor.commands.selectAll();
      expect(editor.commands.insertPercAnchor("bm")).toBe(false);
      expect(editor.getHTML()).not.toContain("<a ");
      expect(editor.getHTML()).toContain("code();");
    } finally {
      editor.destroy();
    }
  });

  it("refuses text styling inside a code block (no marks allowed there)", () => {
    const editor = makeEditor("<pre>code();</pre>");
    try {
      editor.commands.selectAll();
      expect(editor.commands.setTextColor("#ff0000")).toBe(false);
      expect(editor.commands.setHighlightColor("#ffff00")).toBe(false);
      expect(editor.getHTML()).not.toContain("<span");
      expect(editor.getHTML()).toContain("code();");
    } finally {
      editor.destroy();
    }
  });
});

describe("toolbar color + bookmark controls (#8397)", () => {
  it("applies text color from the picker and highlight from the second picker", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="body" />);
      editor.commands.selectAll();
      fireEvent.change(screen.getByTestId("tiptap-text-color-body"), {
        target: { value: "#00ff00" },
      });
      expect(editor.getHTML()).toContain("color: rgb(0, 255, 0);");
      fireEvent.change(screen.getByTestId("tiptap-highlight-color-body"), {
        target: { value: "#0000ff" },
      });
      const html = editor.getHTML();
      expect(html.match(/<span/g)).toHaveLength(1);
      expect(html).toContain("background-color: rgb(0, 0, 255);");
    } finally {
      editor.destroy();
    }
  });

  it("creates, edits, and removes a bookmark through the dialog", () => {
    const editor = makeEditor("<p>Section</p>");
    try {
      render(<TipTapToolbar editor={editor} name="body" />);
      editor.commands.setTextSelection({ from: 1, to: 8 });
      fireEvent.click(screen.getByTestId("tiptap-bookmark-body"));
      expect(screen.queryByText("Leave the name empty to remove the bookmark.")).toBeNull();
      const input = screen.getByTestId("tiptap-anchor-name-body");
      fireEvent.change(input, { target: { value: "my-bookmark" } });
      fireEvent.click(screen.getByTestId("tiptap-anchor-apply-body"));
      expect(editor.getHTML()).toContain(
        '<a name="my-bookmark" id="my-bookmark">Section</a>',
      );

      // Reopen inside the bookmark: prefilled, hint shows, empty removes.
      editor.commands.setTextSelection(3);
      fireEvent.click(screen.getByTestId("tiptap-bookmark-body"));
      expect(screen.getByTestId("tiptap-anchor-name-body")).toHaveValue(
        "my-bookmark",
      );
      expect(
        screen.getByText("Leave the name empty to remove the bookmark."),
      ).toBeTruthy();
      fireEvent.change(screen.getByTestId("tiptap-anchor-name-body"), {
        target: { value: "" },
      });
      fireEvent.click(screen.getByTestId("tiptap-anchor-apply-body"));
      expect(editor.getHTML()).toBe("<p>Section</p>");
    } finally {
      editor.destroy();
    }
  });

  it("keeps the bookmark dialog open on an invalid name", () => {
    const editor = makeEditor("<p>Section</p>");
    try {
      render(<TipTapToolbar editor={editor} name="body" />);
      editor.commands.setTextSelection({ from: 1, to: 8 });
      fireEvent.click(screen.getByTestId("tiptap-bookmark-body"));
      fireEvent.change(screen.getByTestId("tiptap-anchor-name-body"), {
        target: { value: "bad name" },
      });
      fireEvent.click(screen.getByTestId("tiptap-anchor-apply-body"));
      expect(screen.getByRole("alert")).toBeTruthy();
      expect(screen.getByTestId("tiptap-anchor-name-body")).toBeTruthy();
      expect(editor.getHTML()).not.toContain("<a");
    } finally {
      editor.destroy();
    }
  });
});
