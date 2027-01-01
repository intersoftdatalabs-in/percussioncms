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

/**
 * Pure helpers for the page-template CSS/theme/responsive preview
 * (Spec 998 T009, issue #8965).
 *
 * <p>Viewport preset constants and resolution delegate to the shared
 * Spec 998 Phase 1 module {@code WebUI/src/main/ts/visualCanvas}
 * ({@code viewportPresets.ts}, #8962) so the Design preview and the
 * visual-canvas protocol share one source of truth. User-visible labels
 * stay in {@code messages.ts} (callers map preset ids to TMX keys); this
 * module exposes ids and numeric dimensions only.</p>
 */

import {
  DEFAULT_CUSTOM_WIDTH,
  MAX_VIEWPORT_WIDTH,
  MIN_VIEWPORT_WIDTH,
  VIEWPORT_PRESETS,
  VIEWPORT_PRESET_IDS,
  buildCanvasSenderBridgeScript,
  isViewportPresetId,
  isValidViewportWidth,
  parseCustomViewportWidth,
  resolveViewportPreset,
  type FixedViewportPresetId,
  type ResolvedViewport,
  type ViewportPreset,
  type ViewportPresetId,
} from "../visualCanvas";

/** Fixed preview preset ids (everything except a custom width). */
export type TemplatePreviewFixedViewportId = FixedViewportPresetId;

/** All preview viewport ids, including a custom width. */
export type TemplatePreviewViewportId = ViewportPresetId;

export type TemplatePreviewViewport = ViewportPreset;

export type ResolvedTemplatePreviewViewport = ResolvedViewport;

/** Inclusive bounds for a custom preview width (CSS pixels). */
export const TEMPLATE_PREVIEW_MIN_CUSTOM_WIDTH = MIN_VIEWPORT_WIDTH;
export const TEMPLATE_PREVIEW_MAX_CUSTOM_WIDTH = MAX_VIEWPORT_WIDTH;

/** Initial custom width when the caller has not supplied one. */
export const TEMPLATE_PREVIEW_DEFAULT_CUSTOM_WIDTH = DEFAULT_CUSTOM_WIDTH;

/** Fixed preview presets (shared Spec 998 T004 presets). */
export const TEMPLATE_PREVIEW_VIEWPORTS = VIEWPORT_PRESETS;

/** Stable preset order for switchers and tests. */
export const TEMPLATE_PREVIEW_VIEWPORT_IDS = VIEWPORT_PRESET_IDS;

export function isTemplatePreviewViewportId(
  value: unknown,
): value is TemplatePreviewViewportId {
  return isViewportPresetId(value);
}

export function isValidTemplatePreviewCustomWidth(
  value: unknown,
): value is number {
  return isValidViewportWidth(value);
}

/**
 * Parse a user-entered custom width. Accepts a numeric width or a base-10
 * integer string with surrounding whitespace. Rejects decimals, signs,
 * empty text, and out-of-range values instead of clamping them.
 */
export function parseTemplatePreviewCustomWidth(
  input: unknown,
): number | null {
  return parseCustomViewportWidth(input);
}

/**
 * Resolve a preset id to concrete dimensions. Fixed presets ignore
 * {@code customWidth}. A blank custom width uses the default; an explicit
 * but invalid custom width returns {@code null} so callers can surface it
 * instead of silently previewing at the wrong size.
 */
export function resolveTemplatePreviewViewport(
  viewportId: TemplatePreviewViewportId,
  customWidth?: number | string | null,
): ResolvedTemplatePreviewViewport | null {
  return resolveViewportPreset(viewportId, customWidth);
}

const CSS_CLASS_TOKEN_RE = /^-?[A-Za-z_][A-Za-z0-9_-]*$/;

/** True when {@code token} is a portable CSS class token. */
export function isValidCssClassToken(token: string): boolean {
  return CSS_CLASS_TOKEN_RE.test(token);
}

/**
 * Split a raw CSS class attribute into a deduplicated token list, keeping
 * first-seen order and dropping tokens that are not valid class names.
 */
export function normalizeCssClassList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const token of raw.split(/\s+/)) {
    if (!token || seen.has(token) || !isValidCssClassToken(token)) continue;
    seen.add(token);
    tokens.push(token);
  }
  return tokens;
}

/**
 * Root-relative URL prefix under which the CMS serves installed theme
 * files (the same {@code web_resources/themes} tree the server-side
 * preview render links point at). Callers may prefix the CMS context
 * segment (see {@code withCmsContextPrefix}) when the SPA itself is
 * served under it.
 */
export const TEMPLATE_PREVIEW_THEME_BASE_URL = "/web_resources/themes";

const THEME_CSS_SEGMENT_RE = /^[A-Za-z0-9._~-]+$/;

/**
 * Resolve a theme catalog {@code cssFilePath} (relative to the themes
 * root, e.g. {@code perc-default/perc-default.css}) to the preview
 * stylesheet URL. Returns {@code ""} for anything that is not a plain
 * relative {@code .css} path — absolute or protocol-relative URLs,
 * schemes, backslashes, queries/fragments, whitespace/control text,
 * and {@code .}/{@code ..} segments are refused so a hostile catalog
 * value cannot make the preview load an arbitrary stylesheet. Each
 * segment is percent-encoded before joining.
 */
export function themeStylesheetPreviewUrl(
  cssFilePath: string | null | undefined,
): string {
  const raw = (cssFilePath ?? "").trim();
  if (!raw) return "";
  if (
    raw.startsWith("/") ||
    raw.includes("\\") ||
    raw.includes(":") ||
    raw.includes("?") ||
    raw.includes("#") ||
    /[\s\x00-\x1f\x7f]/.test(raw)
  ) {
    return "";
  }
  const segments = raw.split("/");
  if (
    segments.length === 0 ||
    segments.some(
      (segment) =>
        !segment ||
        segment === "." ||
        segment === ".." ||
        !THEME_CSS_SEGMENT_RE.test(segment),
    )
  ) {
    return "";
  }
  if (!/\.css$/i.test(raw)) return "";
  return `${TEMPLATE_PREVIEW_THEME_BASE_URL}/${segments
    .map((segment) => encodeURIComponent(segment))
    .join("/")}`;
}

const THEME_REGION_ATTR_RE = /^[A-Za-z0-9._~-]+$/;

/**
 * Preview URL for a theme's persisted per-region stylesheet
 * ({@code perc/perc_region.css}). Empty when the theme name is not a plain
 * single segment. Region declarations with relative {@code url(...)} values
 * resolve against this location in production (#9801).
 */
export function themeRegionStylesheetPreviewUrl(
  theme: string | null | undefined,
): string {
  const slug = (theme ?? "").trim();
  if (
    !slug ||
    slug === "." ||
    slug === ".." ||
    !THEME_REGION_ATTR_RE.test(slug)
  ) {
    return "";
  }
  return `${TEMPLATE_PREVIEW_THEME_BASE_URL}/${encodeURIComponent(slug)}/perc/perc_region.css`;
}

const CSS_QUOTED_URL_RE = /(url\(\s*)(['"])([\s\S]*?)(\2\s*\))/gi;
const CSS_UNQUOTED_URL_RE = /(url\(\s*)([^'"\s][^)]*?)(\s*\))/gi;
const CSS_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

/**
 * Resolve relative {@code url(...)} references in inline CSS against the
 * stylesheet URL they belong to, rewriting them to root-relative paths so
 * the preview document base (the main theme stylesheet) cannot change where
 * they point. Quoted and unquoted URLs are parsed separately so quoted
 * filenames containing parentheses resolve too. Absolute URLs, root-relative
 * paths, fragments, and schemes are left untouched.
 */
export function resolveCssUrlsAgainstStylesheet(
  css: string,
  stylesheetHref: string,
): string {
  const href = (stylesheetHref ?? "").trim();
  if (!css || !href) return css;
  const base = new URL(
    href.startsWith("/") ? href : `/${href}`,
    "https://perc.invalid",
  );
  const resolveOne = (rawUrl: string): string | null => {
    const raw = rawUrl.trim();
    if (
      !raw ||
      raw.startsWith("/") ||
      raw.startsWith("#") ||
      raw.startsWith("//") ||
      CSS_SCHEME_RE.test(raw)
    ) {
      return null;
    }
    try {
      const resolved = new URL(raw, base);
      return `${resolved.pathname}${resolved.search}${resolved.hash}`;
    } catch {
      return null;
    }
  };
  const withQuoted = css.replace(
    CSS_QUOTED_URL_RE,
    (match, prefix: string, quote: string, rawUrl: string, suffix: string) => {
      const resolved = resolveOne(rawUrl);
      return resolved == null
        ? match
        : `${prefix}${quote}${resolved}${suffix}`;
    },
  );
  return withQuoted.replace(
    CSS_UNQUOTED_URL_RE,
    (match, prefix: string, rawUrl: string, suffix: string) => {
      const resolved = resolveOne(rawUrl);
      return resolved == null ? match : `${prefix}${resolved}${suffix}`;
    },
  );
}

/** Escape text for HTML element content in the generated preview document. */
export function escapePreviewHtmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Escape text for a double-quoted HTML attribute in the preview document. */
export function escapePreviewHtmlAttribute(value: string): string {
  return escapePreviewHtmlText(value).replace(/"/g, "&quot;");
}

/**
 * Deterministic preview class for a theme name, e.g.
 * {@code perc-default} becomes {@code theme-perc-default}. Blank themes
 * (and themes with no slug characters) yield no class.
 */
export function themePreviewClassName(theme: string | null | undefined): string {
  const slug = (theme ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug ? `theme-${slug}` : "";
}

export interface SanitizedCssForPreview {
  /** CSS safe to apply inside the preview {@code <style>} element. */
  readonly css: string;
  /** True when dangerous payloads were found and nothing is applied. */
  readonly blocked: boolean;
  /** Human-readable reasons (stable tokens, mapped to i18n by callers). */
  readonly reasons: readonly string[];
}

const BLOCKED_CSS_PATTERNS: readonly { readonly token: string; readonly pattern: RegExp }[] = [
  { token: "style-close-tag", pattern: /<\/style/i },
  { token: "script-tag", pattern: /<\s*script\b/i },
  { token: "javascript-url", pattern: /javascript\s*:/i },
  { token: "expression", pattern: /expression\s*\(/i },
  { token: "moz-binding", pattern: /-moz-binding/i },
  { token: "behavior-property", pattern: /\bbehavior\s*:/i },
];

/**
 * Guard operator-supplied CSS before it is previewed. The preview renders
 * the CSS as a React {@code <style>} text node (never HTML), and this
 * sanitizer additionally refuses script-breakout and legacy script-bearing
 * constructs so a hostile or pasted stylesheet cannot escape the preview
 * frame or execute script in the editor page. Unbalanced braces are
 * reported but the CSS is still passed through (browsers ignore the
 * invalid tail, and the operator sees their own text while editing).
 */
export function sanitizeCssOverrideForPreview(
  cssOverride: string | null | undefined,
): SanitizedCssForPreview {
  const css = cssOverride ?? "";
  if (!css.trim()) return { css: "", blocked: false, reasons: [] };
  const blockedReasons: string[] = [];
  for (const { token, pattern } of BLOCKED_CSS_PATTERNS) {
    if (pattern.test(css)) blockedReasons.push(token);
  }
  if (blockedReasons.length > 0) {
    return { css: "", blocked: true, reasons: blockedReasons };
  }
  const reasons: string[] = [];
  const opens = (css.match(/\{/g) ?? []).length;
  const closes = (css.match(/\}/g) ?? []).length;
  if (opens !== closes) reasons.push("unbalanced-braces");
  return { css, blocked: false, reasons };
}

/**
 * Extract the contents of every {@code <style>...</style>} block from
 * template head content, joined in document order. Used by the HTML
 * metadata panel so style blocks already saved in the head can be
 * previewed with the same panel (T009 integration). Non-style head markup
 * is never executed by the preview.
 */
export function extractStyleBlocksFromHeadContent(
  headContent: string | null | undefined,
): string {
  if (!headContent) return "";
  const blocks: string[] = [];
  const re = /<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(headContent)) !== null) {
    const body = match[1]?.trim();
    if (body) blocks.push(body);
  }
  return blocks.join("\n");
}

export interface TemplatePreviewWidgetInput {
  readonly widgetId: string;
  readonly name?: string;
}

export interface TemplatePreviewRegionInput {
  readonly regionId: string;
  readonly cssClass: string;
  readonly depth?: number;
  /**
   * Widgets placed in the region. Each entry renders an annotated sketch
   * node ({@code data-widget-id} inside the region's {@code data-region-id})
   * so the preview canvas bridge can report widget targets (#9322).
   */
  readonly widgets?: readonly TemplatePreviewWidgetInput[];
}

export interface TemplatePreviewWidgetModel {
  readonly widgetId: string;
  readonly name: string;
}

export interface TemplatePreviewRegionModel {
  readonly regionId: string;
  readonly cssClass: string;
  readonly classTokens: readonly string[];
  readonly depth: number;
  readonly widgets: readonly TemplatePreviewWidgetModel[];
}

export interface TemplatePreviewModelInput {
  readonly theme: string;
  /**
   * Catalog {@code cssFilePath} for the selected theme, when the caller
   * knows it (theme summaries). Resolved to a stylesheet URL and loaded
   * in the preview document; blank/invalid values load nothing.
   */
  readonly themeCssFilePath?: string;
  readonly cssOverride: string;
  readonly viewportId: TemplatePreviewViewportId;
  readonly customWidth?: number | string | null;
  readonly themePreviewEnabled: boolean;
  readonly regions?: readonly TemplatePreviewRegionInput[];
  /** Extra template-level classes applied to the preview frame. */
  readonly extraCssClasses?: string;
}

export interface TemplatePreviewModel {
  readonly viewport: ResolvedTemplatePreviewViewport | null;
  readonly customWidthInvalid: boolean;
  readonly themeClass: string;
  readonly frameClassName: string;
  /** Stylesheet URL for the selected theme, or "" when not previewing one. */
  readonly themeStylesheetHref: string;
  readonly sanitizedCss: SanitizedCssForPreview;
  readonly regions: readonly TemplatePreviewRegionModel[];
}

/** Build the complete preview model for one render (pure, testable). */
export function buildTemplatePreviewModel(
  input: TemplatePreviewModelInput,
): TemplatePreviewModel {
  const viewport = resolveTemplatePreviewViewport(
    input.viewportId,
    input.customWidth,
  );
  const themeClass = input.themePreviewEnabled
    ? themePreviewClassName(input.theme)
    : "";
  const frameTokens = [
    ...(themeClass ? [themeClass] : []),
    ...normalizeCssClassList(input.extraCssClasses),
  ];
  return {
    viewport,
    customWidthInvalid: viewport == null,
    themeClass,
    frameClassName: frameTokens.join(" "),
    themeStylesheetHref: input.themePreviewEnabled
      ? themeStylesheetPreviewUrl(input.themeCssFilePath)
      : "",
    sanitizedCss: sanitizeCssOverrideForPreview(input.cssOverride),
    regions: (input.regions ?? []).map((region) => ({
      regionId: region.regionId,
      cssClass: region.cssClass,
      classTokens: normalizeCssClassList(region.cssClass),
      depth: Math.max(0, region.depth ?? 0),
      widgets: (region.widgets ?? [])
        .map((widget) => ({
          widgetId: (widget.widgetId ?? "").trim(),
          name: (widget.name ?? "").trim(),
        }))
        .filter((widget) => widget.widgetId.length > 0),
    })),
  };
}

export interface TemplatePreviewDocumentInput {
  readonly model: TemplatePreviewModel;
  /**
   * Fetched theme stylesheet text (already content-type validated by
   * the caller). Sanitized here with the same rules as the CSS
   * override; a blocked payload emits no theme layer. Empty/absent
   * means no theme stylesheet is applied.
   */
  readonly themeCss?: string;
  /**
   * Context-prefixed URL the theme stylesheet was fetched from. Emitted as
   * the preview document {@code <base href>} when a theme stylesheet is
   * applied, so relative {@code @import} / {@code url(...)} references in
   * the theme CSS resolve under the installed {@code web_resources} tree
   * instead of the editor page URL. Defaults to
   * {@code model.themeStylesheetHref}.
   */
  readonly themeBaseHref?: string;
  /** data-testid prefix emitted on in-document preview elements. */
  readonly testIdPrefix: string;
  /** Text for the region-less empty state (already localized). */
  readonly emptyText: string;
  /**
   * Exact host origin the preview canvas sender bridge posts to. When
   * absent or invalid (never {@code *}), no bridge script is emitted and
   * the preview stays a passive sketch (#9322).
   */
  readonly bridgeTargetOrigin?: string;
}

/**
 * Build the complete HTML document rendered inside the isolated preview
 * iframe ({@code srcDoc}).
 *
 * <p>Isolation and precedence are structural, in source order:</p>
 * <ol>
 *   <li>sketch chrome — wrapped in {@code :where(...)} (zero specificity)
 *       and carrying no inline styles, so any author rule from the theme
 *       or the CSS override outranks it instead of being masked by it;</li>
 *   <li>the selected theme's stylesheet text, fetched by the caller from
 *       the catalog {@code cssFilePath} URL and inlined here after
 *       sanitization (a {@code <link>} is not used so the same-origin
 *       content-type check and sanitizer pipeline always apply; a
 *       {@code <base href>} anchored at the fetched stylesheet URL keeps
 *       relative {@code @import} / {@code url(...)} rules resolving under
 *       the installed {@code web_resources} tree instead of the editor
 *       page URL);</li>
 *   <li>the sanitized CSS override ({@code <style>}) — last, so it wins
 *       over the theme at equal specificity, as an override should.</li>
 * </ol>
 *
 * <p>Because the document lives in its own iframe at the preset width,
 * global selectors in the override (e.g. {@code button{display:none}} or
 * {@code body{...}}) apply only inside the preview, and {@code @media}
 * queries evaluate against the preset viewport width — neither can
 * leak into or be masked by the surrounding editor document. Region ids
 * and class text are HTML-escaped; the CSS text is the already-sanitized
 * override (script-breakout payloads are blocked before this point).</p>
 *
 * <p>When {@code bridgeTargetOrigin} is a valid http(s) origin, the
 * document ends with the trusted canvas sender-bridge script (#9322) that
 * posts origin-checked {@code canvas/select} / {@code canvas/hover}
 * envelopes to the host for annotated region and widget nodes. No script
 * is emitted for invalid or wildcard origins.</p>
 */
export function buildTemplatePreviewDocument(
  input: TemplatePreviewDocumentInput,
): string {
  const { model, testIdPrefix, emptyText } = input;
  const themeCss = sanitizeCssOverrideForPreview(input.themeCss ?? "");
  const depths = [...new Set(model.regions.map((region) => region.depth))]
    .filter((depth) => depth > 0)
    .sort((a, b) => a - b);
  const sketchCss = [
    ":where(body){margin:0;font-family:system-ui,sans-serif;background:#fafbfc}",
    ":where(.perc-preview-root){padding:12px;box-sizing:border-box}",
    ":where(.perc-preview-region){border:1px dashed #c3cad4;border-radius:4px;padding:8px 10px;margin-bottom:8px;background:#fff;font-size:0.85rem;box-sizing:border-box}",
    ":where(.perc-preview-widget){border:1px dotted #8a96a8;border-radius:3px;padding:4px 8px;margin-top:6px;background:#f7fafc;font-size:0.8rem;box-sizing:border-box}",
    ...depths.map(
      (depth) =>
        `:where(.perc-preview-region[data-depth="${depth}"]){margin-left:${depth * 16}px}`,
    ),
  ].join("\n");
  const bodyClass = ["perc-preview-root", ...model.frameClassName.split(/\s+/)]
    .filter(Boolean)
    .join(" ");

  // Nest region divs by depth and give each the real region id plus the
  // `perc-region` class so theme region CSS selectors
  // (`#outer.perc-region #region.perc-region`) match the preview DOM (#9801).
  interface PreviewRegionNode {
    index: number;
    region: TemplatePreviewRegionModel;
    children: PreviewRegionNode[];
  }
  const buildRegionTree = (
    regions: readonly TemplatePreviewRegionModel[],
  ): PreviewRegionNode[] => {
    const roots: PreviewRegionNode[] = [];
    const stack: { depth: number; node: PreviewRegionNode }[] = [];
    regions.forEach((region, index) => {
      const node: PreviewRegionNode = { index, region, children: [] };
      while (
        stack.length > 0 &&
        stack[stack.length - 1].depth >= region.depth
      ) {
        stack.pop();
      }
      if (stack.length === 0) {
        roots.push(node);
      } else {
        stack[stack.length - 1].node.children.push(node);
      }
      stack.push({ depth: region.depth, node });
    });
    return roots;
  };
  const renderRegionNode = (node: PreviewRegionNode): string => {
    const { region, index } = node;
    const classes = [
      "perc-preview-region",
      "perc-region",
      ...region.classTokens,
    ].join(" ");
    const label = region.cssClass
      ? ` <span>· ${escapePreviewHtmlText(region.cssClass)}</span>`
      : "";
    const widgetHtml = region.widgets
      .map((widget, widgetIndex) => {
        const widgetLabel = widget.name
          ? `<span> ${escapePreviewHtmlText(widget.name)}</span>`
          : "";
        return `<div data-testid="${escapePreviewHtmlAttribute(`${testIdPrefix}-region-${index}-widget-${widgetIndex}`)}" data-widget-id="${escapePreviewHtmlAttribute(widget.widgetId)}" class="perc-preview-widget"><code>${escapePreviewHtmlText(widget.widgetId)}</code>${widgetLabel}</div>`;
      })
      .join("");
    const childrenHtml = node.children.map(renderRegionNode).join("\n");
    return `<div id="${escapePreviewHtmlAttribute(region.regionId)}" data-testid="${escapePreviewHtmlAttribute(`${testIdPrefix}-region-${index}`)}" data-region-id="${escapePreviewHtmlAttribute(region.regionId)}" data-depth="${region.depth}" class="${escapePreviewHtmlAttribute(classes)}"><code>${escapePreviewHtmlText(region.regionId)}</code>${label}${widgetHtml}${childrenHtml}</div>`;
  };
  const regionHtml =
    model.regions.length === 0
      ? `<div data-testid="${escapePreviewHtmlAttribute(`${testIdPrefix}-empty`)}">${escapePreviewHtmlText(emptyText)}</div>`
      : buildRegionTree(model.regions).map(renderRegionNode).join("\n");
  const themeStyle = themeCss.css
    ? `<style data-perc-preview-theme>${themeCss.css}</style>`
    : "";
  const themeBaseHref = (input.themeBaseHref ?? model.themeStylesheetHref ?? "").trim();
  const baseHref =
    themeCss.css && themeBaseHref
      ? `<base href="${escapePreviewHtmlAttribute(themeBaseHref)}">`
      : "";
  const overrideStyle = model.sanitizedCss.css
    ? `<style data-testid="${escapePreviewHtmlAttribute(`${testIdPrefix}-css`)}">${model.sanitizedCss.css}</style>`
    : "";
  const bridgeScript =
    input.bridgeTargetOrigin != null
      ? buildCanvasSenderBridgeScript(input.bridgeTargetOrigin)
      : null;
  const bridgeScriptTag = bridgeScript
    ? `<script data-perc-preview-canvas-bridge>${bridgeScript}</script>`
    : "";
  return [
    "<!doctype html>",
    '<html lang="en">',
    `<head><meta charset="utf-8">${baseHref}<style data-perc-preview-sketch>${sketchCss}</style>${themeStyle}${overrideStyle}</head>`,
    `<body class="${escapePreviewHtmlAttribute(bodyClass)}">`,
    regionHtml,
    ...(bridgeScriptTag ? [bridgeScriptTag] : []),
    "</body>",
    "</html>",
  ].join("\n");
}
