/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { Editor } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import {
  applySourceViewHtml,
  focusFirstSourceDialogField,
  getSourceViewInitialHtml,
} from "../../../../main/ts/editor/tiptap/tiptapSourceView";
import {
  normalizeHtmlForRoundTrip,
  roundTripHtmlFragment,
} from "../../../../main/ts/editor/tiptap/tiptapRoundTrip";
import { createTipTapEditorExtensions } from "../../../../main/ts/editor/tiptap/tiptapSetup";

function makeEditor(html = "<p>Hello</p>"): Editor {
  return new Editor({
    extensions: createTipTapEditorExtensions(),
    content: html,
  });
}

describe("tiptapSourceView helpers (#7830 CodeMirror parity)", () => {
  it("reads the live schema HTML for the panel", () => {
    const editor = makeEditor("<p>Hi</p>");
    try {
      expect(getSourceViewInitialHtml(editor)).toContain("Hi");
      expect(getSourceViewInitialHtml(null)).toBe("");
    } finally {
      editor.destroy();
    }
  });

  it("writes source back through the schema, keeping markers", () => {
    const editor = makeEditor("<p>Before</p>");
    try {
      applySourceViewHtml(
        editor,
        '<p>After <span class="perc-blog-more-link"></span></p>' +
          '<p>Welcome to <span class="perc-global-variable-marker" ' +
          'title="company_name">Acme</span></p>',
      );
      const html = editor.getHTML();
      expect(html).toContain("After");
      expect(html).toContain("perc-blog-more-link");
      expect(html).toContain("perc-global-variable-marker");
    } finally {
      editor.destroy();
    }
  });

  it("prepares the self-closed more-link disk form so trailing content survives", () => {
    const editor = makeEditor("<p>Before</p>");
    try {
      applySourceViewHtml(
        editor,
        '<p>Teaser<span class="perc-blog-more-link"/></p><p>After marker</p>',
      );
      const html = editor.getHTML();
      expect(html).toContain("perc-blog-more-link");
      expect(html).toContain("After marker");
    } finally {
      editor.destroy();
    }
  });

  it("drops unsafe markup on write-back", () => {
    const editor = makeEditor("<p>Before</p>");
    try {
      applySourceViewHtml(
        editor,
        "<p>Safe</p><script>alert(1)</script>" +
          '<p><a href="javascript:alert(2)">x</a></p>' +
          '<p onclick="alert(3)">y</p>',
      );
      const html = editor.getHTML();
      expect(html).toContain("Safe");
      expect(html).not.toContain("<script");
      expect(html).not.toContain("javascript:");
      expect(html).not.toContain("onclick");
    } finally {
      editor.destroy();
    }
  });

  it("is a no-op for a null editor", () => {
    expect(() => applySourceViewHtml(null, "<p>x</p>")).not.toThrow();
  });

  it("moves focus into the first dialog field", () => {
    const dialog = document.createElement("div");
    dialog.innerHTML =
      '<textarea id="src"></textarea><button type="button">Apply</button>';
    document.body.appendChild(dialog);
    try {
      expect(focusFirstSourceDialogField(dialog)).toBe(true);
      expect(document.activeElement?.id).toBe("src");
      expect(focusFirstSourceDialogField(null)).toBe(false);
      const empty = document.createElement("div");
      expect(focusFirstSourceDialogField(empty)).toBe(false);
    } finally {
      dialog.remove();
    }
  });
});

/** Source-view round-trip corpus: read/write through the schema is idempotent. */
const SOURCE_VIEW_CORPUS: Array<{ name: string; source: string }> = [
  {
    name: "plain paragraphs",
    source: "<p>Hello</p><p>World</p>",
  },
  {
    name: "more-link marker",
    source:
      '<p>Teaser<span class="perc-blog-more-link"></span></p><p>Rest</p>',
  },
  {
    name: "self-closed more-link disk form",
    source: '<p>Teaser<span class="perc-blog-more-link"/></p><p>Rest</p>',
  },
  {
    name: "global variable marker",
    source:
      '<p>Welcome to <span class="perc-global-variable-marker" ' +
      'title="company_name">Acme</span>!</p>',
  },
  {
    name: "inline link with managed attributes",
    source:
      '<p>See <a href="/Rhythmyx/Sites/Enterprise/about.html" title="About" ' +
      'rxinlineslot="103" inlinetype="rxhyperlink" sys_dependentid="101" ' +
      'sys_dependentvariantid="201" rxselectedtext="About us">About us</a> now.</p>',
  },
  {
    name: "inline image with managed attributes",
    source:
      '<p>Pic <img src="/Rhythmyx/Assets/i.png" alt="x" ' +
      'rxinlineslot="104" inlinetype="rximage" sys_dependentid="88"></p>',
  },
  {
    name: "adversarial payload alongside markers",
    source:
      "<p>Keep <span " +
      'class="perc-global-variable-marker" title="company_name">Acme</span></p>' +
      '<p><img src="/Rhythmyx/Assets/i.png" onerror="alert(1)" alt="x"></p>' +
      "<script>alert(2)</script>" +
      '<p><a href="javascript:alert(3)">bad</a></p>' +
      '<p onmouseover="alert(4)">hover</p>',
  },
  {
    name: "headings, lists, and table",
    source:
      "<h2>Title</h2><ul><li>One</li><li>Two</li></ul>" +
      "<table><tr><th>H</th></tr><tr><td>C</td></tr></table>",
  },
];

describe("source-view round-trip corpus zero-drift (#7830)", () => {
  for (const entry of SOURCE_VIEW_CORPUS) {
    it(`round-trips without drift: ${entry.name}`, () => {
      const once = roundTripHtmlFragment(entry.source);
      const twice = roundTripHtmlFragment(once);
      expect(normalizeHtmlForRoundTrip(twice)).toBe(
        normalizeHtmlForRoundTrip(once),
      );
    });
  }

  it("keeps Percussion markers through the round-trip", () => {
    const once = roundTripHtmlFragment(
      '<p>Teaser<span class="perc-blog-more-link"></span></p>' +
        '<p>Welcome to <span class="perc-global-variable-marker" ' +
        'title="company_name">Acme</span>!</p>' +
        '<p>See <a href="/Rhythmyx/Sites/a.html" rxinlineslot="103" ' +
        'inlinetype="rxhyperlink">About</a></p>',
    );
    expect(once).toContain("perc-blog-more-link");
    expect(once).toContain("perc-global-variable-marker");
    expect(once).toContain('rxinlineslot="103"');
  });

  it("never round-trips unsafe markup", () => {
    const once = roundTripHtmlFragment(
      SOURCE_VIEW_CORPUS.find((e) => e.name === "adversarial payload alongside markers")!.source,
    );
    expect(once).toContain("perc-global-variable-marker");
    expect(once).not.toContain("<script");
    expect(once).not.toContain("onerror");
    expect(once).not.toContain("onmouseover");
    expect(once).not.toContain("javascript:");
  });
});
