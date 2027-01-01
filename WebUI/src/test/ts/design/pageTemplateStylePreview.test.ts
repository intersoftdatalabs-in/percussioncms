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
  DEFAULT_CUSTOM_WIDTH,
  MAX_VIEWPORT_WIDTH,
  MIN_VIEWPORT_WIDTH,
  VIEWPORT_PRESETS,
  VIEWPORT_PRESET_IDS,
} from "../../../main/ts/visualCanvas";
import {
  buildTemplatePreviewDocument,
  buildTemplatePreviewModel,
  resolveCssUrlsAgainstStylesheet,
  themeRegionStylesheetPreviewUrl,
  escapePreviewHtmlAttribute,
  escapePreviewHtmlText,
  extractStyleBlocksFromHeadContent,
  isValidCssClassToken,
  normalizeCssClassList,
  parseTemplatePreviewCustomWidth,
  resolveTemplatePreviewViewport,
  sanitizeCssOverrideForPreview,
  themePreviewClassName,
  themeStylesheetPreviewUrl,
  TEMPLATE_PREVIEW_DEFAULT_CUSTOM_WIDTH,
  TEMPLATE_PREVIEW_MAX_CUSTOM_WIDTH,
  TEMPLATE_PREVIEW_MIN_CUSTOM_WIDTH,
  TEMPLATE_PREVIEW_VIEWPORTS,
  TEMPLATE_PREVIEW_VIEWPORT_IDS,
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
        widgets: [],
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

  it("resolves a theme cssFilePath to a stylesheet URL and refuses unsafe paths", () => {
    expect(themeStylesheetPreviewUrl("perc-default/perc-default.css")).toBe(
      "/web_resources/themes/perc-default/perc-default.css",
    );
    expect(themeStylesheetPreviewUrl("perc-default.css")).toBe(
      "/web_resources/themes/perc-default.css",
    );
    expect(themeStylesheetPreviewUrl("  my theme/my file.css ")).toBe("");
    expect(themeStylesheetPreviewUrl("../evil.css")).toBe("");
    expect(themeStylesheetPreviewUrl("perc/../../evil.css")).toBe("");
    expect(themeStylesheetPreviewUrl("/abs/evil.css")).toBe("");
    expect(themeStylesheetPreviewUrl("//host/evil.css")).toBe("");
    expect(themeStylesheetPreviewUrl("https://host/evil.css")).toBe("");
    expect(themeStylesheetPreviewUrl("perc\\evil.css")).toBe("");
    expect(themeStylesheetPreviewUrl("evil.css?v=1")).toBe("");
    expect(themeStylesheetPreviewUrl("evil.js")).toBe("");
    expect(themeStylesheetPreviewUrl("")).toBe("");
    expect(themeStylesheetPreviewUrl(undefined)).toBe("");
  });

  it("exposes the theme stylesheet href on the model only while preview is on", () => {
    const on = buildTemplatePreviewModel({
      theme: "perc-alt",
      themeCssFilePath: "perc-alt/alt.css",
      cssOverride: "",
      viewportId: "desktop",
      themePreviewEnabled: true,
    });
    expect(on.themeStylesheetHref).toBe("/web_resources/themes/perc-alt/alt.css");
    const off = buildTemplatePreviewModel({
      theme: "perc-alt",
      themeCssFilePath: "perc-alt/alt.css",
      cssOverride: "",
      viewportId: "desktop",
      themePreviewEnabled: false,
    });
    expect(off.themeStylesheetHref).toBe("");
    const unsafe = buildTemplatePreviewModel({
      theme: "perc-alt",
      themeCssFilePath: "https://host/evil.css",
      cssOverride: "",
      viewportId: "desktop",
      themePreviewEnabled: true,
    });
    expect(unsafe.themeStylesheetHref).toBe("");
  });

  it("builds an isolated preview document: sketch (:where, no inline) < theme < override", () => {
    const model = buildTemplatePreviewModel({
      theme: "perc-alt",
      themeCssFilePath: "perc-alt/alt.css",
      cssOverride: ".hero{padding:32px} @media (max-width:600px){.hero{color:red}}",
      viewportId: "mobile",
      themePreviewEnabled: true,
      regions: [
        { regionId: "container", cssClass: "hero", depth: 0 },
        { regionId: "content", cssClass: "body-text", depth: 2 },
      ],
    });
    const doc = buildTemplatePreviewDocument({
      model,
      themeCss: ".hero{background:#def} body{margin:4px}",
      testIdPrefix: "preview",
      emptyText: "Nothing here",
    });
    expect(doc.startsWith("<!doctype html>")).toBe(true);
    const sketchAt = doc.indexOf("data-perc-preview-sketch");
    const themeAt = doc.indexOf("data-perc-preview-theme");
    const overrideAt = doc.indexOf('data-testid="preview-css"');
    expect(sketchAt).toBeGreaterThan(-1);
    expect(themeAt).toBeGreaterThan(sketchAt);
    expect(overrideAt).toBeGreaterThan(themeAt);
    expect(doc).toContain(
      '<base href="/web_resources/themes/perc-alt/alt.css">',
    );
    expect(doc.indexOf("<base href=")).toBeLessThan(sketchAt);
    expect(doc).toContain("<style data-perc-preview-theme>.hero{background:#def}");
    expect(doc).toContain(".hero{padding:32px}");
    expect(doc).toContain("@media (max-width:600px)");
    // Sketch chrome is zero-specificity and region markup carries no
    // inline style that could mask author rules.
    expect(doc).toContain(":where(.perc-preview-region)");
    expect(doc).toContain(':where(.perc-preview-region[data-depth="2"])');
    expect(doc).not.toContain("style=\"");
    expect(doc).toContain('data-testid="preview-region-0"');
    expect(doc).toContain('data-region-id="container"');
    expect(doc).toContain('class="perc-preview-region perc-region hero"');
    expect(doc).toContain('data-depth="2"');
    expect(doc).toContain('<body class="perc-preview-root theme-perc-alt">');
  });

  it("nests preview regions with ids and perc-region class so region CSS selectors match (#9801)", () => {
    const model = buildTemplatePreviewModel({
      theme: "perc-default",
      cssOverride: "",
      viewportId: "desktop",
      themePreviewEnabled: true,
      regions: [
        { regionId: "container", cssClass: "outer", depth: 0 },
        { regionId: "content", cssClass: "body", depth: 1 },
        { regionId: "header", cssClass: "head", depth: 2 },
        { regionId: "footer", cssClass: "foot", depth: 1 },
      ],
    });
    const doc = buildTemplatePreviewDocument({
      model,
      testIdPrefix: "preview",
      emptyText: "Nothing here",
    });
    const parsed = new DOMParser().parseFromString(doc, "text/html");
    // Outer self rule and descendant rules resolve against the preview DOM.
    expect(parsed.querySelector("#container.perc-region")).toBeTruthy();
    expect(
      parsed.querySelector("#container.perc-region #content.perc-region"),
    ).toBeTruthy();
    expect(
      parsed.querySelector(
        "#container.perc-region #content.perc-region #header.perc-region",
      ),
    ).toBeTruthy();
    expect(
      parsed.querySelector("#container.perc-region #footer.perc-region"),
    ).toBeTruthy();
  });

  it("resolves relative region CSS urls against the region stylesheet (#9801)", () => {
    expect(themeRegionStylesheetPreviewUrl("perc-default")).toBe(
      "/web_resources/themes/perc-default/perc/perc_region.css",
    );
    expect(themeRegionStylesheetPreviewUrl("../evil")).toBe("");
    const css =
      'a { background: url(\'../images/bg.png\'); mask: url("#m"); src: url("https://x.test/a.woff"); root: url(/abs.png); data: url(data:image/png;base64,AAA); }';
    const resolved = resolveCssUrlsAgainstStylesheet(
      css,
      themeRegionStylesheetPreviewUrl("perc-default"),
    );
    expect(resolved).toContain(
      "url('/web_resources/themes/perc-default/images/bg.png')",
    );
    expect(resolved).toContain('url("#m")');
    expect(resolved).toContain('url("https://x.test/a.woff")');
    expect(resolved).toContain("url(/abs.png)");
    expect(resolved).toContain("url(data:image/png;base64,AAA)");
    // Context-prefixed deployments keep the /Rhythmyx prefix.
    const prefixed = resolveCssUrlsAgainstStylesheet(
      "a { background: url('../images/x.png'); }",
      "/Rhythmyx/web_resources/themes/perc-default/perc/perc_region.css",
    );
    expect(prefixed).toContain(
      "url('/Rhythmyx/web_resources/themes/perc-default/images/x.png')",
    );
    const parens = resolveCssUrlsAgainstStylesheet(
      'a { background: url("../images/hero (1).png"); }',
      themeRegionStylesheetPreviewUrl("perc-default"),
    );
    expect(parens).toContain(
      "url(\"/web_resources/themes/perc-default/images/hero%20(1).png\")",
    );
  });

  it("preview document escapes region text and omits override when sanitizer blocks", () => {
    const model = buildTemplatePreviewModel({
      theme: "",
      cssOverride: "</style><script>alert(1)</script>",
      viewportId: "desktop",
      themePreviewEnabled: false,
      regions: [{ regionId: "<b>x</b>", cssClass: "hero", depth: 0 }],
    });
    const doc = buildTemplatePreviewDocument({
      model,
      testIdPrefix: "preview",
      emptyText: "Nothing here",
    });
    expect(doc).not.toContain("</style><script>");
    expect(doc).not.toContain("<b>x</b>");
    expect(doc).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(doc).not.toContain("<base");
    expect(doc).not.toContain("preview-css");
  });

  it("preview document drops a theme stylesheet that fails sanitization", () => {
    const model = buildTemplatePreviewModel({
      theme: "perc-alt",
      themeCssFilePath: "perc-alt/alt.css",
      cssOverride: ".a{color:red}",
      viewportId: "desktop",
      themePreviewEnabled: true,
    });
    const doc = buildTemplatePreviewDocument({
      model,
      themeCss: ".x{} </style><script>alert(1)</script>",
      testIdPrefix: "preview",
      emptyText: "Nothing here",
    });
    expect(doc).not.toContain("data-perc-preview-theme");
    expect(doc).not.toContain("<base");
    expect(doc).not.toContain("alert(1)");
    expect(doc).toContain(".a{color:red}");
  });

  it("anchors relative theme CSS imports at the context-prefixed stylesheet URL", () => {
    const model = buildTemplatePreviewModel({
      theme: "perc-alt",
      themeCssFilePath: "perc-alt/alt.css",
      cssOverride: "",
      viewportId: "desktop",
      themePreviewEnabled: true,
    });
    const doc = buildTemplatePreviewDocument({
      model,
      themeCss:
        '@import "../../widgets/navBar/css/superfish.css"; .hero{color:red}',
      themeBaseHref: "/Rhythmyx/web_resources/themes/perc-alt/alt.css",
      testIdPrefix: "preview",
      emptyText: "Nothing here",
    });
    expect(doc).toContain(
      '<base href="/Rhythmyx/web_resources/themes/perc-alt/alt.css">',
    );
    expect(doc.indexOf("<base href=")).toBeLessThan(
      doc.indexOf("<style data-perc-preview-sketch>"),
    );
    expect(doc).toContain('@import "../../widgets/navBar/css/superfish.css"');
  });

  it("preview document shows the empty state inside the frame when there are no regions", () => {
    const model = buildTemplatePreviewModel({
      theme: "",
      cssOverride: "",
      viewportId: "desktop",
      themePreviewEnabled: true,
    });
    const doc = buildTemplatePreviewDocument({
      model,
      testIdPrefix: "preview",
      emptyText: "Nothing here",
    });
    expect(doc).toContain('data-testid="preview-empty"');
    expect(doc).toContain("Nothing here");
  });

  it("escapes HTML text and attribute values", () => {
    expect(escapePreviewHtmlText('<a & b>')).toBe("&lt;a &amp; b&gt;");
    expect(escapePreviewHtmlAttribute('say "hi" <now>')).toBe(
      "say &quot;hi&quot; &lt;now&gt;",
    );
  });

  it("delegates viewport presets and bounds to the shared visualCanvas module (#9069)", () => {
    expect(TEMPLATE_PREVIEW_VIEWPORTS).toBe(VIEWPORT_PRESETS);
    expect(TEMPLATE_PREVIEW_VIEWPORT_IDS).toBe(VIEWPORT_PRESET_IDS);
    expect(TEMPLATE_PREVIEW_MIN_CUSTOM_WIDTH).toBe(MIN_VIEWPORT_WIDTH);
    expect(TEMPLATE_PREVIEW_MAX_CUSTOM_WIDTH).toBe(MAX_VIEWPORT_WIDTH);
    expect(TEMPLATE_PREVIEW_DEFAULT_CUSTOM_WIDTH).toBe(DEFAULT_CUSTOM_WIDTH);
    expect(resolveTemplatePreviewViewport("desktop")).toEqual({
      id: "desktop",
      width: 1280,
      height: 800,
    });
  });

  it("renders annotated widget sketch nodes and the sender bridge only for exact origins (#9322)", () => {
    const model = buildTemplatePreviewModel({
      theme: "",
      cssOverride: "",
      viewportId: "desktop",
      themePreviewEnabled: false,
      regions: [
        {
          regionId: "content",
          cssClass: "hero",
          depth: 0,
          widgets: [
            { widgetId: "w-1", name: "Hero <widget>" },
            { widgetId: "  ", name: "Ignored blank id" },
          ],
        },
      ],
    });
    const doc = buildTemplatePreviewDocument({
      model,
      testIdPrefix: "preview",
      emptyText: "Nothing here",
      bridgeTargetOrigin: "http://localhost:3000/ignored-path",
    });
    expect(doc).toContain('data-widget-id="w-1"');
    expect(doc).toContain('data-testid="preview-region-0-widget-0"');
    expect(doc).toContain("Hero &lt;widget&gt;");
    expect(doc).not.toContain("Ignored blank id");
    expect(doc).toContain("<script data-perc-preview-canvas-bridge>");
    expect(doc).toContain('"targetOrigin":"http://localhost:3000"');
    expect(doc).not.toContain('"targetOrigin":"*"');

    const noBridge = buildTemplatePreviewDocument({
      model,
      testIdPrefix: "preview",
      emptyText: "Nothing here",
      bridgeTargetOrigin: "*",
    });
    expect(noBridge).not.toContain("data-perc-preview-canvas-bridge");
    expect(noBridge).not.toContain("postMessage");
  });
});
