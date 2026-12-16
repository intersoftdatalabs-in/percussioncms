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

import { describe, expect, it, vi } from "vitest";
import {
  firstTemplateIdFromMenuActions,
  parsePreviewTemplateId,
  resolveContentBrowserPreview,
  resolveContentBrowserPreviewUrl,
} from "../../../main/ts/contentBrowser/preview";
import type {
  MenuAction,
  PSPathItem,
} from "../../../main/ts/api/contentExplorer/types";

function pageItem(overrides: Partial<PSPathItem> = {}): PSPathItem {
  return {
    id: "42",
    path: "/Sites/Demo/Home",
    name: "Home",
    type: "page",
    category: "page",
    accessLevel: "READ",
    ...overrides,
  };
}

describe("ContentBrowser preview helpers (#8340)", () => {
  it("parses positive template ids and normalizes template strings", () => {
    expect(parsePreviewTemplateId("7")).toBe(7);
    expect(parsePreviewTemplateId(" 42 ")).toBe(42);
    expect(parsePreviewTemplateId("0")).toBeNull();
    expect(parsePreviewTemplateId("template-name")).toBeNull();
    expect(parsePreviewTemplateId(null)).toBeNull();
    expect(resolveContentBrowserPreviewUrl("https://example.test/x")).toBe(
      "https://example.test/x",
    );
    expect(
      resolveContentBrowserPreviewUrl("https://example.test/x", {
        contextPrefix: false,
      }),
    ).toBe("https://example.test/x");
    expect(resolveContentBrowserPreviewUrl("/assembler/render")).toContain(
      "/assembler/render",
    );
    expect(
      resolveContentBrowserPreviewUrl("/assembler/render", {
        contextPrefix: false,
      }),
    ).toBe("/assembler/render");
    expect(resolveContentBrowserPreviewUrl("javascript:alert(1)")).toBe("");
    expect(resolveContentBrowserPreviewUrl("data:text/html,<b>x</b>")).toBe("");
    expect(resolveContentBrowserPreviewUrl("vbscript:msgbox(1)")).toBe("");
    expect(resolveContentBrowserPreviewUrl("//evil.example/x")).toBe("");
    expect(resolveContentBrowserPreviewUrl("/\\evil.example/x")).toBe("");
    expect(resolveContentBrowserPreviewUrl("relative/path")).toBe("");
  });

  it("finds the first positive template id from menu actions", () => {
    const menus: MenuAction[] = [
      {
        name: "no-template",
        label: "No template",
        url: "/assembler/render",
      },
      {
        name: "page-template",
        label: "Page template",
        url: "/assembler/render?sys_template=7",
      },
    ];
    expect(firstTemplateIdFromMenuActions(menus)).toBe(7);
    expect(
      firstTemplateIdFromMenuActions([
        {
          name: "parent",
          label: "Parent",
          children: [
            {
              name: "child",
              label: "Child",
              parameters: [{ name: "templateId", value: "9" }],
            },
          ],
        },
      ]),
    ).toBe(9);
    expect(firstTemplateIdFromMenuActions([])).toBeNull();
  });

  it("uses the explicit previewTemplate through the preview-location service", async () => {
    const fetchLocation = vi.fn().mockResolvedValue({
      previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
      contentId: 42,
      templateId: 7,
      revision: 1,
    });
    const resolveTemplate = vi.fn();
    const info = await resolveContentBrowserPreview(pageItem(), "7", {
      fetchLocation,
      resolveTemplate,
    });
    expect(fetchLocation).toHaveBeenCalledWith(42, 7);
    expect(resolveTemplate).not.toHaveBeenCalled();
    expect(info).toEqual({
      item: expect.objectContaining({
        id: "42",
        path: "/Sites/Demo/Home",
        name: "Home",
        type: "page",
      }),
      templateId: "7",
      url: expect.stringContaining("/assembler/render?sys_contentid=42"),
    });
  });

  it("resolves the default template when previewTemplate is null", async () => {
    const fetchLocation = vi.fn().mockResolvedValue({
      previewUrl: "/assembler/render?sys_contentid=42&sys_template=9",
      contentId: 42,
      templateId: 9,
      revision: 1,
    });
    const resolveTemplate = vi.fn().mockResolvedValue(9);
    const info = await resolveContentBrowserPreview(pageItem(), null, {
      fetchLocation,
      resolveTemplate,
    });
    expect(resolveTemplate).toHaveBeenCalledWith(42);
    expect(fetchLocation).toHaveBeenCalledWith(42, 9);
    expect(info?.templateId).toBe("9");
  });

  it("falls back to the product preview target when template preview fails", async () => {
    const info = await resolveContentBrowserPreview(pageItem({ id: "p-1" }), "7", {
      fetchLocation: vi.fn().mockRejectedValue(new Error("nope")),
    });
    expect(info).not.toBeNull();
    expect(info?.templateId).toBe("7");
    expect(info?.url).toContain("/services/pagemanagement/render/page/p-1");
  });

  it("returns null for folders and resolves asset view URLs via fetch", async () => {
    expect(
      await resolveContentBrowserPreview({
        id: "f-1",
        path: "/Sites/Demo",
        name: "Demo",
        type: "folder",
      }),
    ).toBeNull();
    const fetchText = vi.fn().mockResolvedValue("https://cdn.test/a.png");
    const info = await resolveContentBrowserPreview(
      {
        id: "77",
        path: "/Assets/a.png",
        name: "a.png",
        type: "asset",
        category: "asset",
        accessLevel: "READ",
      },
      null,
      { fetchText },
    );
    expect(fetchText).toHaveBeenCalledWith(
      expect.stringContaining("/assetmanagement/asset/assetViewUrl/77"),
    );
    expect(info?.url).toBe("https://cdn.test/a.png");
    const unsafe = await resolveContentBrowserPreview(
      {
        id: "77",
        path: "/Assets/a.png",
        name: "a.png",
        type: "asset",
        category: "asset",
        accessLevel: "READ",
      },
      null,
      { fetchText: vi.fn().mockResolvedValue("javascript:alert(1)") },
    );
    expect(unsafe).toBeNull();
  });
});
