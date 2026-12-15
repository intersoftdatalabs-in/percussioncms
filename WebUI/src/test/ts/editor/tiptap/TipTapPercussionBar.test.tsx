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
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTipTapEditorExtensions } from "../../../../main/ts/editor/tiptap/tiptapSetup";
import { TipTapPercussionBar } from "../../../../main/ts/editor/tiptap/TipTapPercussionBar";

function makeEditor(html = "<p>Hello</p>"): Editor {
  return new Editor({
    extensions: createTipTapEditorExtensions(),
    content: html,
  });
}

describe("TipTapPercussionBar", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the Percussion plugin buttons", () => {
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      expect(screen.getByTestId("editor-tiptap-perc-text")).toBeTruthy();
      for (const action of [
        "perc-inline-link",
        "perc-inline-image",
        "perc-inline-template",
        "perc-insert-html",
        "perc-global-variable",
        "perc-more-link",
        "perc-source",
      ]) {
        expect(screen.getByTestId(`tiptap-${action}-text`)).toBeTruthy();
      }
    } finally {
      editor.destroy();
    }
  });

  it("inserts a more-link marker on click", () => {
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-more-link-text"));
      expect(editor.getHTML()).toContain(
        '<span class="perc-blog-more-link"></span>',
      );
    } finally {
      editor.destroy();
    }
  });

  it("inserts an inline link with CMS attributes through the dialog", () => {
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-inline-link-text"));
      fireEvent.change(screen.getByTestId("tiptap-perc-link-url-text"), {
        target: { value: "/Rhythmyx/Sites/a.html" },
      });
      fireEvent.change(screen.getByTestId("tiptap-perc-link-text-text"), {
        target: { value: "About" },
      });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      const html = editor.getHTML();
      expect(html).toContain('href="/Rhythmyx/Sites/a.html"');
      expect(html).toContain('rxinlineslot="103"');
      expect(html).toContain('inlinetype="rxhyperlink"');
      expect(html).toContain(">About</a>");
      // Dialog closes after a successful insert.
      expect(screen.queryByTestId("tiptap-perc-dialog-text")).toBeNull();
    } finally {
      editor.destroy();
    }
  });

  it("rejects unsafe inline-link addresses", () => {
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-inline-link-text"));
      fireEvent.change(screen.getByTestId("tiptap-perc-link-url-text"), {
        target: { value: "javascript:alert(1)" },
      });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      expect(screen.getByTestId("tiptap-perc-dialog-text")).toBeTruthy();
      expect(editor.getHTML()).not.toContain("javascript:");
    } finally {
      editor.destroy();
    }
  });

  it("inserts an inline template through the dialog", () => {
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-inline-template-text"));
      fireEvent.change(screen.getByTestId("tiptap-perc-template-path-text"), {
        target: { value: "/Rhythmyx/Assets/t.html" },
      });
      fireEvent.change(screen.getByTestId("tiptap-perc-template-text-text"), {
        target: { value: "Promo" },
      });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      const html = editor.getHTML();
      expect(html).toContain('inlinetype="rxvariant"');
      expect(html).toContain('rxinlineslot="105"');
    } finally {
      editor.destroy();
    }
  });

  it("inserts an inline image with dimensions through the dialog", () => {
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-inline-image-text"));
      fireEvent.change(screen.getByTestId("tiptap-perc-image-src-text"), {
        target: { value: "/Rhythmyx/Assets/i.png" },
      });
      fireEvent.change(screen.getByTestId("tiptap-perc-image-alt-text"), {
        target: { value: "Pic" },
      });
      fireEvent.change(screen.getByTestId("tiptap-perc-image-width-text"), {
        target: { value: "320" },
      });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      const html = editor.getHTML();
      expect(html).toContain('src="/Rhythmyx/Assets/i.png"');
      expect(html).toContain('width="320"');
      expect(html).toContain('inlinetype="rximage"');
    } finally {
      editor.destroy();
    }
  });

  it("inserts raw HTML through the fragment dialog", () => {
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-insert-html-text"));
      fireEvent.change(screen.getByTestId("tiptap-perc-html-text"), {
        target: { value: "<p>Fragment</p>" },
      });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      expect(editor.getHTML()).toContain("Fragment");
    } finally {
      editor.destroy();
    }
  });

  it("inserts a manually named global variable", () => {
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-global-variable-text"));
      fireEvent.change(screen.getByTestId("tiptap-perc-variable-name-text"), {
        target: { value: "company_name" },
      });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      expect(editor.getHTML()).toContain(
        '<span class="perc-global-variable-marker" title="company_name">',
      );
    } finally {
      editor.destroy();
    }
  });

  it("inserts a CMS-table global variable through the picker (#7341)", () => {
    const holder = window as unknown as Record<string, unknown>;
    const previous = holder["PercGlobalVariablesData"];
    holder["PercGlobalVariablesData"] = {
      company_name: "Acme",
      site_tagline: "Hello",
    };
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-global-variable-text"));
      // Table path renders a select (sorted names), not the manual input.
      const picker = screen.getByTestId("tiptap-perc-variable-name-text");
      expect(picker.tagName.toLowerCase()).toBe("select");
      fireEvent.change(picker, { target: { value: "site_tagline" } });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      const html = editor.getHTML();
      expect(html).toContain(
        '<span class="perc-global-variable-marker" title="site_tagline">Hello</span>',
      );
    } finally {
      editor.destroy();
      if (previous === undefined) {
        delete holder["PercGlobalVariablesData"];
      } else {
        holder["PercGlobalVariablesData"] = previous;
      }
    }
  });

  it("writes source edits back through the schema", () => {
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-source-text"));
      const area = screen.getByTestId("tiptap-perc-source-content-text");
      expect((area as HTMLTextAreaElement).value).toContain("Hello");
      fireEvent.change(area, { target: { value: "<p>Edited</p>" } });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      expect(editor.getHTML()).toBe("<p>Edited</p>");
    } finally {
      editor.destroy();
    }
  });

  it("source view keeps Percussion plugin markers on write-back (#7340)", () => {
    const editor = makeEditor(
      '<p>Teaser<span class="perc-blog-more-link"></span></p>' +
        '<p>Welcome to <span class="perc-global-variable-marker" ' +
        'title="company_name">Acme</span>!</p>' +
        '<p>See <a href="/Rhythmyx/Sites/Enterprise/about.html" title="About" ' +
        'rxinlineslot="103" inlinetype="rxhyperlink" sys_dependentid="101" ' +
        'sys_dependentvariantid="201" rxselectedtext="About us">About us</a> now.</p>',
    );
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-source-text"));
      const area = screen.getByTestId(
        "tiptap-perc-source-content-text",
      ) as HTMLTextAreaElement;
      expect(area.value).toContain("perc-blog-more-link");
      fireEvent.change(area, {
        target: { value: area.value.replace("Teaser", "Teaser edit") },
      });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      const html = editor.getHTML();
      expect(html).toContain("Teaser edit");
      expect(html).toContain("perc-blog-more-link");
      expect(html).toContain("perc-global-variable-marker");
      expect(html).toContain('rxinlineslot="103"');
      expect(html).toContain('inlinetype="rxhyperlink"');
    } finally {
      editor.destroy();
    }
  });

  it("source view prepares the self-closed more-link disk form (#7830)", () => {
    const editor = makeEditor("<p>Before</p>");
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-source-text"));
      const area = screen.getByTestId(
        "tiptap-perc-source-content-text",
      ) as HTMLTextAreaElement;
      fireEvent.change(area, {
        target: {
          value:
            '<p>Teaser<span class="perc-blog-more-link"/></p>' +
            "<p>After marker</p>",
        },
      });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      const html = editor.getHTML();
      expect(html).toContain("perc-blog-more-link");
      expect(html).toContain("After marker");
    } finally {
      editor.destroy();
    }
  });

  it("source view drops unsafe markup on write-back (#7340)", () => {
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-source-text"));
      const area = screen.getByTestId("tiptap-perc-source-content-text");
      fireEvent.change(area, {
        target: {
          value:
            "<p>Safe</p><script>alert(1)</script>" +
            '<p><a href="javascript:alert(2)">x</a></p>' +
            '<p onclick="alert(3)">y</p>',
        },
      });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      const html = editor.getHTML();
      expect(html).toContain("Safe");
      expect(html).not.toContain("<script");
      expect(html).not.toContain("javascript:");
      expect(html).not.toContain("onclick");
    } finally {
      editor.destroy();
    }
  });

  it("source view sanitizes adversarial payloads but keeps co-present plugin markers (#7342)", () => {
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-source-text"));
      const area = screen.getByTestId("tiptap-perc-source-content-text");
      fireEvent.change(area, {
        target: {
          value:
            "<p>Keep <span " +
            'class="perc-global-variable-marker" title="company_name">Acme</span></p>' +
            '<p><img src="/Rhythmyx/Assets/i.png" onerror="alert(1)" alt="x"></p>' +
            "<script>alert(2)</script>" +
            '<p><a href="javascript:alert(3)">bad</a></p>' +
            '<p onmouseover="alert(4)">hover</p>',
        },
      });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      const html = editor.getHTML();
      // Plugin markers co-present in the adversarial payload survive.
      expect(html).toContain("perc-global-variable-marker");
      expect(html).toContain('title="company_name"');
      // Script tags, inline event handlers, and javascript: URLs are dropped.
      expect(html).not.toContain("<script");
      expect(html).not.toContain("onerror");
      expect(html).not.toContain("onmouseover");
      expect(html).not.toContain("javascript:");
    } finally {
      editor.destroy();
    }
  });

  it("picks CMS content through the link picker with managed attributes", async () => {
    vi.spyOn(global, "fetch").mockImplementation((input: Parameters<typeof fetch>[0]) => {
      const url = String(input ?? "");
      if (url.includes("renderlink/preview/")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              InlineRenderLink: {
                sys_dependentid: 77,
                sys_dependentvariantid: 512,
                url: "/Sites/About",
                title: "About us",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            PathItem: [
              { id: "77", name: "About", path: "/Sites/About", type: "page" },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-inline-link-text"));
      fireEvent.click(screen.getByTestId("tiptap-perc-link-browse-text"));
      await waitFor(() => {
        expect(
          screen.getByTestId("tiptap-content-picker-text"),
        ).toBeTruthy();
      });
      await waitFor(() => {
        expect(
          screen.getAllByTestId("tiptap-content-picker-row-text"),
        ).toHaveLength(1);
      });
      fireEvent.click(
        screen.getAllByTestId("tiptap-content-picker-row-text")[0],
      );
      fireEvent.click(screen.getByTestId("tiptap-content-picker-use-text"));
      await waitFor(() => {
        expect(
          screen.queryByTestId("tiptap-perc-link-resolving-text"),
        ).toBeNull();
      });
      // Pick fills the managed address, title, and link text.
      expect(
        (screen.getByTestId("tiptap-perc-link-url-text") as HTMLInputElement)
          .value,
      ).toBe("/Sites/About");
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      const html = editor.getHTML();
      expect(html).toContain('href="/Sites/About"');
      expect(html).toContain('sys_dependentid="77"');
      expect(html).toContain('sys_dependentvariantid="512"');
      expect(html).toContain('data-jcrpath="/Sites/About"');
      expect(html).toContain('rxinlineslot="103"');
      expect(html).toContain('inlinetype="rxhyperlink"');
    } finally {
      vi.restoreAllMocks();
      editor.destroy();
    }
  });

  it("picks CMS content through the image picker with managed attributes", async () => {
    vi.spyOn(global, "fetch").mockImplementation((input: Parameters<typeof fetch>[0]) => {
      const url = String(input ?? "");
      if (url.includes("renderlink/preview/")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              InlineRenderLink: {
                sys_dependentid: 88,
                url: "/Assets/Images/logo.png",
                altText: "Company logo",
                title: "Logo",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            PathItem: [
              {
                id: "88",
                name: "logo.png",
                path: "/Assets/Images/logo.png",
                type: "asset",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-inline-image-text"));
      fireEvent.click(screen.getByTestId("tiptap-perc-image-browse-text"));
      await waitFor(() => {
        expect(
          screen.getAllByTestId("tiptap-content-picker-row-text"),
        ).toHaveLength(1);
      });
      fireEvent.click(
        screen.getAllByTestId("tiptap-content-picker-row-text")[0],
      );
      fireEvent.click(screen.getByTestId("tiptap-content-picker-use-text"));
      await waitFor(() => {
        expect(
          screen.queryByTestId("tiptap-perc-image-resolving-text"),
        ).toBeNull();
      });
      expect(
        (screen.getByTestId("tiptap-perc-image-src-text") as HTMLInputElement)
          .value,
      ).toBe("/Assets/Images/logo.png");
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      const html = editor.getHTML();
      expect(html).toContain('src="/Assets/Images/logo.png"');
      expect(html).toContain('alt="Company logo"');
      expect(html).toContain('sys_dependentid="88"');
      expect(html).toContain('data-jcrpath="/Assets/Images/logo.png"');
      expect(html).toContain('inlinetype="rximage"');
    } finally {
      vi.restoreAllMocks();
      editor.destroy();
    }
  });

  it("keeps manual URL entry when the managed lookup fails", async () => {
    vi.spyOn(global, "fetch").mockImplementation((input: Parameters<typeof fetch>[0]) => {
      const url = String(input ?? "");
      if (url.includes("renderlink/preview/")) {
        return Promise.resolve(
          new Response("boom", {
            status: 500,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            PathItem: [
              { id: "77", name: "About", path: "/Sites/About", type: "page" },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-inline-link-text"));
      fireEvent.click(screen.getByTestId("tiptap-perc-link-browse-text"));
      await waitFor(() => {
        expect(
          screen.getAllByTestId("tiptap-content-picker-row-text"),
        ).toHaveLength(1);
      });
      fireEvent.click(
        screen.getAllByTestId("tiptap-content-picker-row-text")[0],
      );
      fireEvent.click(screen.getByTestId("tiptap-content-picker-use-text"));
      await waitFor(() => {
        expect(
          screen.getByTestId("tiptap-perc-link-resolve-error-text"),
        ).toBeTruthy();
      });
      // Manual entry still works after the failure.
      fireEvent.change(screen.getByTestId("tiptap-perc-link-url-text"), {
        target: { value: "https://example.com/manual" },
      });
      fireEvent.change(screen.getByTestId("tiptap-perc-link-text-text"), {
        target: { value: "Manual" },
      });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      const html = editor.getHTML();
      expect(html).toContain('href="https://example.com/manual"');
      expect(html).not.toContain("sys_dependentid");
    } finally {
      vi.restoreAllMocks();
      editor.destroy();
    }
  });

  it("opens the inline-link dialog with the classic shortcut", () => {
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      expect(screen.queryByTestId("tiptap-perc-dialog-text")).toBeNull();
      fireEvent.keyDown(editor.view.dom, {
        key: "l",
        ctrlKey: true,
        shiftKey: true,
      });
      expect(screen.getByTestId("tiptap-perc-dialog-text")).toBeTruthy();
      expect(
        screen.getByTestId("tiptap-perc-link-url-text"),
      ).toBeTruthy();
    } finally {
      editor.destroy();
    }
  });

  it("inserts a managed inline template with a snippet template choice (#8203)", async () => {
    vi.spyOn(global, "fetch").mockImplementation((input: Parameters<typeof fetch>[0]) => {
      const url = String(input ?? "");
      if (url.includes("renderlink/preview/")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              InlineRenderLink: {
                sys_dependentid: 77,
                sys_dependentvariantid: 512,
                url: "/Sites/About",
                title: "About us",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.includes("actions/find/templates/")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              ActionMenuList: [
                {
                  id: 9,
                  name: "PromoSnippet",
                  label: "Promo snippet",
                  sortRank: 1,
                  menuType: "MENUITEM",
                  parameters: [{ name: "sys_template", value: "512" }],
                },
                {
                  id: 10,
                  name: "TeaserSnippet",
                  label: "Teaser snippet",
                  sortRank: 2,
                  menuType: "MENUITEM",
                  parameters: [{ name: "sys_variantid", value: "513" }],
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            PathItem: [
              { id: "77", name: "About", path: "/Sites/About", type: "page" },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-inline-template-text"));
      fireEvent.click(screen.getByTestId("tiptap-perc-template-browse-text"));
      await waitFor(() => {
        expect(
          screen.getAllByTestId("tiptap-content-picker-row-text"),
        ).toHaveLength(1);
      });
      fireEvent.click(
        screen.getAllByTestId("tiptap-content-picker-row-text")[0],
      );
      fireEvent.click(screen.getByTestId("tiptap-content-picker-use-text"));
      // Snippet templates load for the picked item; the first is selected.
      await waitFor(() => {
        expect(
          screen.getByTestId("tiptap-perc-template-select-text"),
        ).toBeTruthy();
      });
      const select = screen.getByTestId(
        "tiptap-perc-template-select-text",
      ) as HTMLSelectElement;
      expect(select.value).toBe("512");
      fireEvent.change(select, { target: { value: "513" } });
      fireEvent.change(screen.getByTestId("tiptap-perc-template-text-text"), {
        target: { value: "Promo" },
      });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      const html = editor.getHTML();
      expect(html).toContain('inlinetype="rxvariant"');
      expect(html).toContain('rxinlineslot="105"');
      expect(html).toContain('sys_dependentid="77"');
      expect(html).toContain('sys_dependentvariantid="513"');
      expect(html).toContain('data-jcrpath="/Sites/About"');
      expect(html).toContain(">Promo</a>");
    } finally {
      vi.restoreAllMocks();
      editor.destroy();
    }
  });

  it("keeps manual template entry when no snippet templates exist (#8203)", async () => {
    vi.spyOn(global, "fetch").mockImplementation((input: Parameters<typeof fetch>[0]) => {
      const url = String(input ?? "");
      if (url.includes("renderlink/preview/")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              InlineRenderLink: {
                sys_dependentid: 77,
                url: "/Sites/About",
                title: "About us",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.includes("actions/find/templates/")) {
        return Promise.resolve(
          new Response(JSON.stringify({ ActionMenuList: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            PathItem: [
              { id: "77", name: "About", path: "/Sites/About", type: "page" },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-inline-template-text"));
      fireEvent.click(screen.getByTestId("tiptap-perc-template-browse-text"));
      await waitFor(() => {
        expect(
          screen.getAllByTestId("tiptap-content-picker-row-text"),
        ).toHaveLength(1);
      });
      fireEvent.click(
        screen.getAllByTestId("tiptap-content-picker-row-text")[0],
      );
      fireEvent.click(screen.getByTestId("tiptap-content-picker-use-text"));
      await waitFor(() => {
        expect(
          screen.getByTestId("tiptap-perc-template-empty-text"),
        ).toBeTruthy();
      });
      fireEvent.change(screen.getByTestId("tiptap-perc-template-text-text"), {
        target: { value: "Manual" },
      });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      const html = editor.getHTML();
      expect(html).toContain('inlinetype="rxvariant"');
      expect(html).toContain('sys_dependentid="77"');
      expect(html).not.toContain("sys_dependentvariantid");
    } finally {
      vi.restoreAllMocks();
      editor.destroy();
    }
  });

  it("loads global variables from REST in standalone SPA mode (#8203)", async () => {
    const holder = window as unknown as Record<string, unknown>;
    const previous = holder["PercGlobalVariablesData"];
    delete holder["PercGlobalVariablesData"];
    vi.spyOn(global, "fetch").mockImplementation((input: Parameters<typeof fetch>[0]) => {
      const url = String(input ?? "");
      if (url.includes("metadatamanagement/metadata/")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              metaData: {
                key: "percglobalvariables",
                data: JSON.stringify({
                  company_name: "Acme REST",
                  site_tagline: "Hello REST",
                }),
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.reject(new Error(`unexpected fetch: ${url}`));
    });
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-global-variable-text"));
      // REST table renders a select once loaded (no window table present).
      await waitFor(() => {
        const picker = screen.getByTestId("tiptap-perc-variable-name-text");
        expect(picker.tagName.toLowerCase()).toBe("select");
      });
      const picker = screen.getByTestId(
        "tiptap-perc-variable-name-text",
      ) as HTMLSelectElement;
      expect(picker.options.length).toBe(2);
      fireEvent.change(picker, { target: { value: "site_tagline" } });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      expect(editor.getHTML()).toContain(
        '<span class="perc-global-variable-marker" title="site_tagline">Hello REST</span>',
      );
    } finally {
      vi.restoreAllMocks();
      if (previous === undefined) {
        delete holder["PercGlobalVariablesData"];
      } else {
        holder["PercGlobalVariablesData"] = previous;
      }
      editor.destroy();
    }
  });

  it("shows an explicit error when REST global variables fail (#8203)", async () => {
    const holder = window as unknown as Record<string, unknown>;
    const previous = holder["PercGlobalVariablesData"];
    delete holder["PercGlobalVariablesData"];
    vi.spyOn(global, "fetch").mockImplementation(() =>
      Promise.resolve(
        new Response("boom", {
          status: 500,
          headers: { "Content-Type": "text/plain" },
        }),
      ),
    );
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-global-variable-text"));
      await waitFor(() => {
        expect(
          screen.getByTestId("tiptap-perc-variable-error-text"),
        ).toBeTruthy();
      });
      // Manual entry stays available so authoring is not blocked.
      const input = screen.getByTestId(
        "tiptap-perc-variable-name-text",
      ) as HTMLInputElement;
      expect(input.tagName.toLowerCase()).toBe("input");
      fireEvent.change(input, { target: { value: "company_name" } });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      expect(editor.getHTML()).toContain(
        '<span class="perc-global-variable-marker" title="company_name">',
      );
    } finally {
      vi.restoreAllMocks();
      if (previous === undefined) {
        delete holder["PercGlobalVariablesData"];
      } else {
        holder["PercGlobalVariablesData"] = previous;
      }
      editor.destroy();
    }
  });

  it("shows an explicit error when the snippet template list fails (#8203)", async () => {
    vi.spyOn(global, "fetch").mockImplementation((input: Parameters<typeof fetch>[0]) => {
      const url = String(input ?? "");
      if (url.includes("renderlink/preview/")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              InlineRenderLink: {
                sys_dependentid: 77,
                url: "/Sites/About",
                title: "About us",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.includes("actions/find/templates/")) {
        return Promise.resolve(
          new Response("boom", {
            status: 500,
            headers: { "Content-Type": "text/plain" },
          }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            PathItem: [
              { id: "77", name: "About", path: "/Sites/About", type: "page" },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-inline-template-text"));
      fireEvent.click(screen.getByTestId("tiptap-perc-template-browse-text"));
      await waitFor(() => {
        expect(
          screen.getAllByTestId("tiptap-content-picker-row-text"),
        ).toHaveLength(1);
      });
      fireEvent.click(
        screen.getAllByTestId("tiptap-content-picker-row-text")[0],
      );
      fireEvent.click(screen.getByTestId("tiptap-content-picker-use-text"));
      await waitFor(() => {
        expect(
          screen.getByTestId("tiptap-perc-template-list-error-text"),
        ).toBeTruthy();
      });
      // The managed pick is kept, but no variant id is claimed.
      fireEvent.change(screen.getByTestId("tiptap-perc-template-text-text"), {
        target: { value: "About" },
      });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      const html = editor.getHTML();
      expect(html).toContain('inlinetype="rxvariant"');
      expect(html).toContain('sys_dependentid="77"');
      expect(html).not.toContain("sys_dependentvariantid");
    } finally {
      vi.restoreAllMocks();
      editor.destroy();
    }
  });

  it("clears the managed reference when the template path is edited manually (#8203)", async () => {    vi.spyOn(global, "fetch").mockImplementation((input: Parameters<typeof fetch>[0]) => {
      const url = String(input ?? "");
      if (url.includes("renderlink/preview/")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              InlineRenderLink: {
                sys_dependentid: 77,
                sys_dependentvariantid: 512,
                url: "/Sites/About",
                title: "About us",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.includes("actions/find/templates/")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              ActionMenuList: [
                {
                  id: 9,
                  name: "PromoSnippet",
                  label: "Promo snippet",
                  sortRank: 1,
                  menuType: "MENUITEM",
                  parameters: [{ name: "sys_template", value: "512" }],
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            PathItem: [
              { id: "77", name: "About", path: "/Sites/About", type: "page" },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-inline-template-text"));
      fireEvent.click(screen.getByTestId("tiptap-perc-template-browse-text"));
      await waitFor(() => {
        expect(
          screen.getAllByTestId("tiptap-content-picker-row-text"),
        ).toHaveLength(1);
      });
      fireEvent.click(
        screen.getAllByTestId("tiptap-content-picker-row-text")[0],
      );
      fireEvent.click(screen.getByTestId("tiptap-content-picker-use-text"));
      await waitFor(() => {
        expect(
          screen.getByTestId("tiptap-perc-template-select-text"),
        ).toBeTruthy();
      });
      // Manual edits after a pick revert to a manual template: the managed
      // reference only applies to the picked address.
      fireEvent.change(screen.getByTestId("tiptap-perc-template-path-text"), {
        target: { value: "/Sites/Other" },
      });
      expect(
        screen.queryByTestId("tiptap-perc-template-select-text"),
      ).toBeNull();
      fireEvent.change(screen.getByTestId("tiptap-perc-template-text-text"), {
        target: { value: "Other" },
      });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      const html = editor.getHTML();
      expect(html).toContain('inlinetype="rxvariant"');
      expect(html).not.toContain("sys_dependentid");
      expect(html).not.toContain("sys_dependentvariantid");
    } finally {
      vi.restoreAllMocks();
      editor.destroy();
    }
  });

  it("drops a stale template list when the path is edited mid-load (#8203)", async () => {
    let resolveTemplates!: (response: Response) => void;
    vi.spyOn(global, "fetch").mockImplementation((input: Parameters<typeof fetch>[0]) => {
      const url = String(input ?? "");
      if (url.includes("renderlink/preview/")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              InlineRenderLink: {
                sys_dependentid: 77,
                sys_dependentvariantid: 512,
                url: "/Sites/About",
                title: "About us",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.includes("actions/find/templates/")) {
        return new Promise<Response>((resolve) => {
          resolveTemplates = resolve;
        });
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            PathItem: [
              { id: "77", name: "About", path: "/Sites/About", type: "page" },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });
    const editor = makeEditor();
    try {
      render(<TipTapPercussionBar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-perc-inline-template-text"));
      fireEvent.click(screen.getByTestId("tiptap-perc-template-browse-text"));
      await waitFor(() => {
        expect(
          screen.getAllByTestId("tiptap-content-picker-row-text"),
        ).toHaveLength(1);
      });
      fireEvent.click(
        screen.getAllByTestId("tiptap-content-picker-row-text")[0],
      );
      fireEvent.click(screen.getByTestId("tiptap-content-picker-use-text"));
      // Template list still in flight: edit the path before it resolves.
      await waitFor(() => {
        expect(
          screen.getByTestId("tiptap-perc-template-loading-text"),
        ).toBeTruthy();
      });
      fireEvent.change(screen.getByTestId("tiptap-perc-template-path-text"), {
        target: { value: "/Sites/Other" },
      });
      resolveTemplates(
        new Response(
          JSON.stringify({
            ActionMenuList: [
              {
                id: 9,
                name: "PromoSnippet",
                label: "Promo snippet",
                sortRank: 1,
                menuType: "MENUITEM",
                parameters: [{ name: "sys_template", value: "512" }],
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
      // The stale list is discarded: no select appears, no variant id leaks.
      await waitFor(() => {
        expect(
          screen.queryByTestId("tiptap-perc-template-select-text"),
        ).toBeNull();
      });
      fireEvent.change(screen.getByTestId("tiptap-perc-template-text-text"), {
        target: { value: "Other" },
      });
      fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
      const html = editor.getHTML();
      expect(html).toContain('inlinetype="rxvariant"');
      expect(html).toContain('href="/Sites/Other"');
      expect(html).not.toContain("sys_dependentid");
      expect(html).not.toContain("sys_dependentvariantid");
    } finally {
      vi.restoreAllMocks();
      editor.destroy();
    }
  });
});
