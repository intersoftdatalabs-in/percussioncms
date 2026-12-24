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
 * <p>The viewport dimensions mirror the shared Spec 998 T004 presets
 * (desktop 1280, tablet 768, mobile 375) so the design preview and the
 * visual-canvas protocol agree after integration; this module is
 * self-contained so the design slice compiles on its own. User-visible
 * labels stay in {@code messages.ts} (callers map preset ids to TMX keys);
 * this module exposes ids and numeric dimensions only.</p>
 */

/** Fixed preview preset ids (everything except a custom width). */
export type TemplatePreviewFixedViewportId = "desktop" | "tablet" | "mobile";

/** All preview viewport ids, including a custom width. */
export type TemplatePreviewViewportId =
  | TemplatePreviewFixedViewportId
  | "custom";

export interface TemplatePreviewViewport {
  readonly id: TemplatePreviewFixedViewportId;
  readonly width: number;
  readonly height: number;
}

export interface ResolvedTemplatePreviewViewport {
  readonly id: TemplatePreviewViewportId;
  readonly width: number;
  readonly height?: number;
}

/** Inclusive bounds for a custom preview width (CSS pixels). */
export const TEMPLATE_PREVIEW_MIN_CUSTOM_WIDTH = 320;
export const TEMPLATE_PREVIEW_MAX_CUSTOM_WIDTH = 3840;

/** Initial custom width when the caller has not supplied one. */
export const TEMPLATE_PREVIEW_DEFAULT_CUSTOM_WIDTH = 1024;

/** Fixed preview presets (same dimensions as the Spec 998 T004 presets). */
export const TEMPLATE_PREVIEW_VIEWPORTS: Readonly<
  Record<TemplatePreviewFixedViewportId, TemplatePreviewViewport>
> = Object.freeze({
  desktop: Object.freeze({ id: "desktop", width: 1280, height: 800 }),
  tablet: Object.freeze({ id: "tablet", width: 768, height: 1024 }),
  mobile: Object.freeze({ id: "mobile", width: 375, height: 812 }),
});

/** Stable preset order for switchers and tests. */
export const TEMPLATE_PREVIEW_VIEWPORT_IDS: readonly TemplatePreviewViewportId[] =
  Object.freeze(["desktop", "tablet", "mobile", "custom"]);

export function isTemplatePreviewViewportId(
  value: unknown,
): value is TemplatePreviewViewportId {
  return (
    typeof value === "string" &&
    (TEMPLATE_PREVIEW_VIEWPORT_IDS as readonly string[]).includes(value)
  );
}

export function isValidTemplatePreviewCustomWidth(
  value: unknown,
): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= TEMPLATE_PREVIEW_MIN_CUSTOM_WIDTH &&
    value <= TEMPLATE_PREVIEW_MAX_CUSTOM_WIDTH
  );
}

/**
 * Parse a user-entered custom width. Accepts a numeric width or a base-10
 * integer string with surrounding whitespace. Rejects decimals, signs,
 * empty text, and out-of-range values instead of clamping them.
 */
export function parseTemplatePreviewCustomWidth(
  input: unknown,
): number | null {
  if (typeof input === "number") {
    return isValidTemplatePreviewCustomWidth(input) ? input : null;
  }
  if (typeof input !== "string") return null;
  const text = input.trim();
  if (!/^\d+$/.test(text)) return null;
  const width = Number(text);
  return isValidTemplatePreviewCustomWidth(width) ? width : null;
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
  if (!isTemplatePreviewViewportId(viewportId)) return null;
  if (viewportId === "custom") {
    const blank =
      customWidth == null ||
      (typeof customWidth === "string" && customWidth.trim() === "");
    const width = blank
      ? TEMPLATE_PREVIEW_DEFAULT_CUSTOM_WIDTH
      : parseTemplatePreviewCustomWidth(customWidth);
    if (width == null) return null;
    return { id: "custom", width };
  }
  const preset = TEMPLATE_PREVIEW_VIEWPORTS[viewportId];
  return { id: preset.id, width: preset.width, height: preset.height };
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

export interface TemplatePreviewRegionInput {
  readonly regionId: string;
  readonly cssClass: string;
  readonly depth?: number;
}

export interface TemplatePreviewRegionModel {
  readonly regionId: string;
  readonly cssClass: string;
  readonly classTokens: readonly string[];
  readonly depth: number;
}

export interface TemplatePreviewModelInput {
  readonly theme: string;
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
    sanitizedCss: sanitizeCssOverrideForPreview(input.cssOverride),
    regions: (input.regions ?? []).map((region) => ({
      regionId: region.regionId,
      cssClass: region.cssClass,
      classTokens: normalizeCssClassList(region.cssClass),
      depth: Math.max(0, region.depth ?? 0),
    })),
  };
}
