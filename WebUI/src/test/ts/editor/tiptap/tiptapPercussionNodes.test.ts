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
import { afterEach, describe, expect, it } from "vitest";
import {
  PercAnchor,
  PercBlockVariant,
  PercGlobalVariable,
  PercImage,
  PercInlineVariant,
  PercLink,
  PercMoreLink,
  sanitizeAnchorName,
} from "../../../../main/ts/editor/tiptap/tiptapPercussionNodes";
import { createTipTapEditorExtensions } from "../../../../main/ts/editor/tiptap/tiptapSetup";

function makeEditor(html = "<p>Hello</p>"): Editor {
  return new Editor({
    extensions: createTipTapEditorExtensions(),
    content: html,
  });
}

interface JsonNode {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: JsonNode[];
  text?: string;
}

function findNodes(node: JsonNode, type: string, found: JsonNode[] = []): JsonNode[] {
  if (node.type === type) {
    found.push(node);
  }
  for (const child of node.content ?? []) {
    findNodes(child, type, found);
  }
  return found;
}

afterEach(() => {
  delete (window as unknown as Record<string, unknown>)[
    "PercGlobalVariablesData"
  ];
});

describe("sanitizeAnchorName allow-list (#9198)", () => {
  it("trims and accepts interior -, _, :, . after an alphanumeric start", () => {
    expect(sanitizeAnchorName("  section-1  ")).toBe("section-1");
    expect(sanitizeAnchorName("a_b:c.d-1")).toBe("a_b:c.d-1");
    expect(sanitizeAnchorName("9lives")).toBe("9lives");
    expect(sanitizeAnchorName("A")).toBe("A");
  });

  it("rejects empty, whitespace-only, undefined, and unsafe-first characters", () => {
    expect(sanitizeAnchorName("")).toBeNull();
    expect(sanitizeAnchorName("   ")).toBeNull();
    expect(sanitizeAnchorName(undefined)).toBeNull();
    expect(sanitizeAnchorName(null)).toBeNull();
    expect(sanitizeAnchorName("-leading-dash")).toBeNull();
    expect(sanitizeAnchorName("_leading_underscore")).toBeNull();
    expect(sanitizeAnchorName(".leading-dot")).toBeNull();
    expect(sanitizeAnchorName(":leading-colon")).toBeNull();
  });

  it("rejects markup-significant characters anywhere in the name", () => {
    expect(sanitizeAnchorName("bad name")).toBeNull();
    expect(sanitizeAnchorName('x" onclick="y')).toBeNull();
    expect(sanitizeAnchorName("a/b")).toBeNull();
    expect(sanitizeAnchorName("a<b")).toBeNull();
    expect(sanitizeAnchorName("a=b")).toBeNull();
  });

  it("enforces the 128-character ceiling exactly", () => {
    const atLimit = "a".repeat(128);
    expect(sanitizeAnchorName(atLimit)).toBe(atLimit);
    expect(sanitizeAnchorName("a".repeat(129))).toBeNull();
    // Trimming happens before the length check.
    expect(sanitizeAnchorName(`  ${atLimit}  `)).toBe(atLimit);
  });
});

describe("Percussion node extensions (#9198 direct node tests)", () => {
  it("exposes the stable schema names from the exported node objects", () => {
    // The exports themselves (not the setup list) carry the schema names
    // other code serializes against.
    const nameOf = (extension: unknown): string | undefined =>
      (extension as { name?: string }).name;
    expect(nameOf(PercLink)).toBe("link");
    expect(nameOf(PercImage)).toBe("image");
    expect(nameOf(PercGlobalVariable)).toBe("percGlobalVariable");
    expect(nameOf(PercMoreLink)).toBe("percMoreLink");
    expect(nameOf(PercInlineVariant)).toBe("percInlineVariant");
    expect(nameOf(PercBlockVariant)).toBe("percBlockVariant");
    expect(nameOf(PercAnchor)).toBe("percAnchor");

    const editor = makeEditor();
    try {
      // Bookmark content may carry styling marks but never a nested link.
      expect(editor.schema.nodes["percAnchor"]?.spec.marks).toBe(
        "bold italic underline strike code textStyle",
      );
    } finally {
      editor.destroy();
    }
  });

  it("PercGlobalVariable: trims the inserted name and renders the $name edit badge", () => {
    const editor = makeEditor("<p>Hi</p>");
    try {
      expect(
        editor.chain().focus().insertPercGlobalVariable("  company  ", "Acme").run(),
      ).toBe(true);
      expect(editor.getHTML()).toContain(
        '<span class="perc-global-variable-marker" title="company">Acme</span>',
      );

      const badge = editor.view.dom.querySelector(
        "span.perc-global-variable-marker",
      );
      expect(badge?.textContent).toBe("$company");
      expect(badge?.getAttribute("title")).toBe("company");
      expect(badge?.getAttribute("contenteditable")).toBe("false");
    } finally {
      editor.destroy();
    }
  });

  it("PercGlobalVariable: parses the legacy <img> marker and resolves its value from the hosting table", () => {
    (window as unknown as Record<string, unknown>)[
      "PercGlobalVariablesData"
    ] = { legacy_name: "Legacy Value", numeric: 3 };
    const editor = makeEditor(
      '<p>A<img class="perc-global-variable-marker" title="legacy_name">B</p>',
    );
    try {
      expect(editor.getHTML()).toContain(
        '<span class="perc-global-variable-marker" title="legacy_name">Legacy Value</span>',
      );
      const [node] = findNodes(
        editor.getJSON() as JsonNode,
        "percGlobalVariable",
      );
      expect(node?.attrs).toEqual({ name: "legacy_name", value: "Legacy Value" });
    } finally {
      editor.destroy();
    }
  });

  it("PercGlobalVariable: a legacy <img> marker without a resolved value keeps an empty value", () => {
    const editor = makeEditor(
      '<p>A<img class="perc-global-variable-marker" title="unknown_name"></p>',
    );
    try {
      expect(editor.getHTML()).toContain(
        '<span class="perc-global-variable-marker" title="unknown_name"></span>',
      );
    } finally {
      editor.destroy();
    }
  });

  it("PercMoreLink: parses the legacy <img> marker but serializes the bare stored span", () => {
    const editor = makeEditor(
      '<p>Teaser<img class="perc-blog-more-link"> continued</p>',
    );
    try {
      expect(editor.getHTML()).toContain(
        '<span class="perc-blog-more-link"></span>',
      );
      expect(editor.getHTML()).not.toContain("<img");

      // Edit-surface badge is node-view chrome only, never serialized.
      const badge = editor.view.dom.querySelector(".perc-more-link-edit");
      expect(badge?.textContent).toBe("More");
      expect(badge?.getAttribute("aria-label")).toBe("More link marker");
      expect(badge?.getAttribute("contenteditable")).toBe("false");
    } finally {
      editor.destroy();
    }
  });

  it("PercLink: keeps sanitized name/id on a real link and drops unsanitized ones", () => {
    const editor = makeEditor(
      '<p><a href="https://example.com" name="bookmark-1" id="bookmark-1">L</a> ' +
        '<a href="https://example.org" name="bad name" id="x&quot;y">M</a></p>',
    );
    try {
      const html = editor.getHTML();
      expect(html).toContain(
        '<a href="https://example.com" name="bookmark-1" id="bookmark-1">L</a>',
      );
      // The unsafe identities parse to null and render nothing; the
      // genuine hrefs survive untouched.
      expect(html).toContain('<a href="https://example.org">M</a>');
      expect(html).not.toContain("bad name");
    } finally {
      editor.destroy();
    }
  });

  it("PercAnchor: parses id-only anchors, declines href anchors, and drops invalid names", () => {
    const editor = makeEditor(
      '<p><a id="only-id">T</a> <a name="bad name">Plain</a></p>',
    );
    try {
      const html = editor.getHTML();
      expect(html).toContain('<a id="only-id">T</a>');
      expect(html).not.toContain("bad name");
      expect(html).toContain("Plain");

      const [anchor] = findNodes(editor.getJSON() as JsonNode, "percAnchor");
      expect(anchor?.attrs).toEqual({ name: null, id: "only-id" });
    } finally {
      editor.destroy();
    }
  });

  it("PercImage: renders width/height only when set (empty dimensions are omitted)", () => {
    const editor = makeEditor(
      '<p><img src="/Rhythmyx/Assets/i.png" alt="Pic" width="320"></p>',
    );
    try {
      const html = editor.getHTML();
      expect(html).toContain('width="320"');
      expect(html).not.toContain("height=");
    } finally {
      editor.destroy();
    }
  });

  it("PercInlineVariant: keeps relationship attrs in node state and omits empty ones when rendering", () => {
    const editor = makeEditor(
      '<p><span class="rx_inlinevariant" rxinlineslot="105" ' +
        'inlinetype="rxvariant" sys_dependentid="42" sys_dependentvariantid="43" ' +
        'sys_relationshipid="rel-1" rxselectedtext="Snippet" contenteditable="false">Body</span></p>',
    );
    try {
      const [node] = findNodes(
        editor.getJSON() as JsonNode,
        "percInlineVariant",
      );
      expect(node?.attrs?.["rxinlineslot"]).toBe("105");
      expect(node?.attrs?.["sys_dependentid"]).toBe("42");
      expect(node?.attrs?.["rxselectedtext"]).toBe("Snippet");
      expect(node?.attrs?.["contenteditable"]).toBe("false");

      const html = editor.getHTML();
      expect(html).toContain('rxinlineslot="105"');
      expect(html).toContain('contenteditable="false"');
    } finally {
      editor.destroy();
    }

    const sparse = makeEditor(
      '<p><span class="rx_inlinevariant" rxinlineslot="105">Body</span></p>',
    );
    try {
      const html = sparse.getHTML();
      expect(html).toContain('rxinlineslot="105"');
      // Unset relationship attributes must not serialize as empty attrs.
      expect(html).not.toContain("sys_dependentid");
      expect(html).not.toContain("contenteditable");
    } finally {
      sparse.destroy();
    }
  });

  it("PercBlockVariant: preserves the wrapper relationship on the block div", () => {
    const editor = makeEditor(
      '<div class="rx_ephox_inlinevariant" rxinlineslot="106" ' +
        'inlinetype="rxvariant" sys_dependentid="44"><p>Snippet body</p></div>',
    );
    try {
      const [node] = findNodes(
        editor.getJSON() as JsonNode,
        "percBlockVariant",
      );
      expect(node?.attrs?.["rxinlineslot"]).toBe("106");
      expect(node?.attrs?.["sys_dependentid"]).toBe("44");

      const html = editor.getHTML();
      expect(html).toContain('<div class="rx_ephox_inlinevariant"');
      expect(html).toContain('sys_dependentid="44"');
      expect(html).toContain("Snippet body");
    } finally {
      editor.destroy();
    }
  });
});
