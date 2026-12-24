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

import { describe, expect, it } from "vitest";
import {
  buildTemplatePreviewModel,
  extractStyleBlocksFromHeadContent,
  isValidCssClassToken,
  normalizeCssClassList,
  parseTemplatePreviewCustomWidth,
  resolveTemplatePreviewViewport,
  sanitizeCssOverrideForPreview,
  themePreviewClassName,
} from "../../../main/ts/design/pageTemplateStylePreview";

describe("pageTemplateStylePreview (#8965)", () => {
  it("resolves fixed desktop/tablet/mobile presets", () => {
    expect(resolveTemplatePreviewViewport("desktop")).toEqual({
      id: "desktop",
      width: 1280,
      height: 800,
    });
    expect(resolveTemplatePreviewViewport("tablet")).toEqual({
      id: "tablet",
      width: 768,
      height: 1024,
    });
    expect(resolveTemplatePreviewViewport("mobile")).toEqual({
      id: "mobile",
      width: 375,
      height: 812,
    });
  });

  it("resolves custom widths and rejects invalid input instead of clamping", () => {
    expect(resolveTemplatePreviewViewport("custom", " 900 ")).toEqual({
      id: "custom",
      width: 900,
    });
    expect(resolveTemplatePreviewViewport("custom", "")).toEqual({
      id: "custom",
      width: 1024,
    });
    expect(resolveTemplatePreviewViewport("custom", "319")).toBeNull();
    expect(resolveTemplatePreviewViewport("custom", "3841")).toBeNull();
    expect(resolveTemplatePreviewViewport("custom", "90.5")).toBeNull();
    expect(resolveTemplatePreviewViewport("custom", "-900")).toBeNull();
    expect(parseTemplatePreviewCustomWidth("abc")).toBeNull();
    expect(parseTemplatePreviewCustomWidth(768)).toBe(768);
  });

  it("normalizes CSS class lists with dedupe and token validation", () => {
    expect(normalizeCssClassList(" hero  hero 9bad -ok _x a.b ")).toEqual([
      "hero",
      "-ok",
      "_x",
    ]);
    expect(normalizeCssClassList("")).toEqual([]);
    expect(normalizeCssClassList(null)).toEqual([]);
    expect(isValidCssClassToken("perc-region")).toBe(true);
    expect(isValidCssClassToken("9lives")).toBe(false);
  });

  it("derives a deterministic theme preview class", () => {
    expect(themePreviewClassName("perc-default")).toBe("theme-perc-default");
    expect(themePreviewClassName("  My Theme!! ")).toBe("theme-my-theme");
    expect(themePreviewClassName("")).toBe("");
    expect(themePreviewClassName("!!!")).toBe("");
  });

  it("passes safe CSS through and blocks script-bearing payloads", () => {
    expect(sanitizeCssOverrideForPreview(".a { color: red; }")).toEqual({
      css: ".a { color: red; }",
      blocked: false,
      reasons: [],
    });
    const blocked = sanitizeCssOverrideForPreview(
      ".a { color: red; } </style><script>alert(1)</script>",
    );
    expect(blocked.blocked).toBe(true);
    expect(blocked.css).toBe("");
    expect(blocked.reasons).toContain("style-close-tag");
    expect(blocked.reasons).toContain("script-tag");
    expect(
      sanitizeCssOverrideForPreview(".a{background:url(javascript:alert(1))}")
        .blocked,
    ).toBe(true);
    expect(sanitizeCssOverrideForPreview("   ")).toEqual({
      css: "",
      blocked: false,
      reasons: [],
    });
  });

  it("reports unbalanced braces without blocking the preview", () => {
    const result = sanitizeCssOverrideForPreview(".a { color: red;");
    expect(result.blocked).toBe(false);
    expect(result.reasons).toEqual(["unbalanced-braces"]);
    expect(result.css).toBe(".a { color: red;");
  });

  it("extracts only style-block contents from head content", () => {
    expect(
      extractStyleBlocksFromHeadContent(
        '<meta charset="utf-8"><style>.a{color:red}</style><script>x()</script><style type="text/css"> .b { margin: 0; } </style>',
      ),
    ).toBe(".a{color:red}\n.b { margin: 0; }");
    expect(extractStyleBlocksFromHeadContent("<p>none</p>")).toBe("");
    expect(extractStyleBlocksFromHeadContent(null)).toBe("");
  });

  it("builds a preview model honoring the theme toggle and regions", () => {
    const model = buildTemplatePreviewModel({
      theme: "perc-alt",
      cssOverride: ".qa { color: blue; }",
      viewportId: "mobile",
      themePreviewEnabled: true,
      regions: [{ regionId: "content", cssClass: "hero hero", depth: 1 }],
      extraCssClasses: "page-template",
    });
    expect(model.viewport).toEqual({ id: "mobile", width: 375, height: 812 });
    expect(model.customWidthInvalid).toBe(false);
    expect(model.frameClassName).toBe("theme-perc-alt page-template");
    expect(model.regions).toEqual([
      {
        regionId: "content",
        cssClass: "hero hero",
        classTokens: ["hero"],
        depth: 1,
      },
    ]);

    const off = buildTemplatePreviewModel({
      theme: "perc-alt",
      cssOverride: "",
      viewportId: "custom",
      customWidth: "bogus",
      themePreviewEnabled: false,
    });
    expect(off.viewport).toBeNull();
    expect(off.customWidthInvalid).toBe(true);
    expect(off.frameClassName).toBe("");
  });
});
