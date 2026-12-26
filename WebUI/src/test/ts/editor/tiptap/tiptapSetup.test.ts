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
import type { AnyExtension } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { createTipTapEditorExtensions } from "../../../../main/ts/editor/tiptap/tiptapSetup";

/** Extension instances in TipTap 3 carry `name` + configured `options`. */
interface NamedExtension {
  name?: string;
  options?: Record<string, unknown>;
}

function extensionNamed(
  extensions: AnyExtension[],
  name: string,
): NamedExtension | undefined {
  return (extensions as unknown as NamedExtension[]).find(
    (extension) => extension.name === name,
  );
}

function makeEditor(html = "<p>Hello</p>"): Editor {
  return new Editor({
    extensions: createTipTapEditorExtensions(),
    content: html,
  });
}

describe("createTipTapEditorExtensions (#9198 direct tests for tiptapSetup)", () => {
  it("returns a fresh extension list on every call (no shared mutable state)", () => {
    const first = createTipTapEditorExtensions();
    const second = createTipTapEditorExtensions();

    expect(first).not.toBe(second);
    expect(first).toHaveLength(second.length);
    expect(first.map((extension) => (extension as NamedExtension).name)).toEqual(
      second.map((extension) => (extension as NamedExtension).name),
    );
  });

  it("registers every Percussion node/mark exactly once in the schema", () => {
    const extensions = createTipTapEditorExtensions();
    const names = (extensions as unknown as NamedExtension[])
      .map((extension) => extension.name)
      .filter(Boolean);

    for (const expected of [
      "percGlobalVariable",
      "percMoreLink",
      "percInlineVariant",
      "percBlockVariant",
      "percAnchor",
      "textStyle",
      "link",
      "image",
      "code",
      "underline",
      "textAlign",
      "table",
      "tableRow",
      "tableHeader",
      "tableCell",
    ]) {
      expect(names, `extension ${expected}`).toContain(expected);
      expect(
        names.filter((name) => name === expected),
        `extension ${expected} registered once`,
      ).toHaveLength(1);
    }

    const editor = makeEditor();
    try {
      for (const node of [
        "percGlobalVariable",
        "percMoreLink",
        "percInlineVariant",
        "percBlockVariant",
        "percAnchor",
        "table",
        "tableHeader",
        "tableCell",
      ]) {
        expect(editor.schema.nodes[node], `schema node ${node}`).toBeTruthy();
      }
      for (const mark of ["link", "code", "underline", "textStyle", "bold"]) {
        expect(editor.schema.marks[mark], `schema mark ${mark}`).toBeTruthy();
      }
    } finally {
      editor.destroy();
    }
  });

  it("configures PercLink to never mutate stored links (no default target/rel, no open-on-click)", () => {
    const link = extensionNamed(createTipTapEditorExtensions(), "link");
    expect(link).toBeTruthy();
    expect(link?.options?.["openOnClick"]).toBe(false);
    expect(link?.options?.["autolink"]).toBe(true);
    // Upstream defaults (class) deep-merge with the setup's nulls; the
    // load-bearing entries are target/rel nulled so stored links never
    // gain _blank/noopener on save.
    expect(link?.options?.["HTMLAttributes"]).toEqual({
      class: null,
      target: null,
      rel: null,
    });

    // Behaviorally: a plain link applied in an editor serializes without
    // the upstream _blank/noopener defaults.
    const editor = makeEditor("<p>Plain</p>");
    try {
      editor.commands.selectAll();
      expect(
        editor.commands.setLink({ href: "https://example.com" }),
      ).toBe(true);
      const html = editor.getHTML();
      expect(html).toContain('<a href="https://example.com">Plain</a>');
      expect(html).not.toContain("target=");
      expect(html).not.toContain("rel=");
    } finally {
      editor.destroy();
    }
  });

  it("keeps inline code stackable with the link mark (#7681: code excludes nothing)", () => {
    const editor = makeEditor("<p>codeword</p>");
    try {
      // The setup replaces StarterKit's code mark (excludes "_") with a
      // stackable port; pin the schema spec directly.
      expect(editor.schema.marks["code"]?.spec.excludes).toBe("");

      editor.commands.setTextSelection({ from: 1, to: 9 });
      expect(editor.commands.toggleCode()).toBe(true);
      expect(editor.isActive("code")).toBe(true);
      // __setLink over a code range must succeed (the pre-#7681 schema
      // silently refused, dropping the Apply) and both marks persist.
      expect(
        editor.commands.setLink({ href: "https://example.com/code" }),
      ).toBe(true);
      expect(editor.isActive("code")).toBe(true);
      expect(editor.isActive("link")).toBe(true);
      const html = editor.getHTML();
      expect(html).toContain("<code>codeword</code>");
      expect(html).toContain('href="https://example.com/code"');
    } finally {
      editor.destroy();
    }
  });

  it("configures TextAlign for heading and paragraph only", () => {
    const textAlign = extensionNamed(
      createTipTapEditorExtensions(),
      "textAlign",
    );
    expect(textAlign?.options?.["types"]).toEqual(["heading", "paragraph"]);

    const editor = makeEditor("<p>Centered</p>");
    try {
      editor.commands.selectAll();
      expect(editor.commands.setTextAlign("center")).toBe(true);
      expect(editor.getHTML()).toContain("text-align: center");

      editor.commands.unsetTextAlign();
      editor.commands.setTextSelection(1);
      expect(editor.commands.toggleHeading({ level: 2 })).toBe(true);
      expect(editor.commands.setTextAlign("right")).toBe(true);
      expect(editor.getHTML()).toContain("text-align: right");
    } finally {
      editor.destroy();
    }
  });

  it("configures PercImage as inline so images stay inside paragraphs", () => {
    const image = extensionNamed(createTipTapEditorExtensions(), "image");
    expect(image?.options?.["inline"]).toBe(true);

    const editor = makeEditor();
    try {
      editor.commands.setContent(
        '<p>Before <img src="/Rhythmyx/Assets/i.png" alt="Pic"> after</p>',
      );
      // Inline image: one paragraph, image between the text runs — a
      // block image would have split the paragraph around the image.
      expect(editor.getHTML()).toBe(
        '<p>Before <img src="/Rhythmyx/Assets/i.png" alt="Pic"> after</p>',
      );
    } finally {
      editor.destroy();
    }
  });
});
