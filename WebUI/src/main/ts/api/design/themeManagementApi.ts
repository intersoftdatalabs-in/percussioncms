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
 * Theme management client for {@code PSThemeRestService} (#9822, parent
 * #8960).
 *
 * <p>Wraps the theme-level endpoints the legacy Design gallery used and the
 * modern SPA never wired: {@code GET /theme/summary/all},
 * {@code GET /theme/css/{name}}, {@code GET /theme/create/{newTheme}}
 * (from the default theme), {@code GET /theme/create/{newTheme}/{existingTheme}}
 * (from an existing theme — the server's legacy GET contract),
 * {@code DELETE /theme/delete/{theme}}, and {@code GET /theme/customstyles}.</p>
 *
 * <p>Theme names are validated client-side against the same single-segment
 * contract the server enforces ({@code PSPathInjectionGuard.requireSafeFileName}):
 * non-blank, no path separators, no {@code .}/{@code ..} traversal segments,
 * and no control characters. Responses accept JSON arrays, Jackson/CXF root
 * envelopes, and XML fallbacks (the endpoints produce both media types).</p>
 */

import { del, get } from "../client";
import { PATHS } from "../paths";
import {
  directChildText,
  directChildren,
  parseXmlDocument,
} from "./pageTemplateXml";

/** Theme summary row ({@code GET /theme/summary/all}). */
export interface ThemeSummaryRow {
  name: string;
  cssFilePath?: string;
  thumbUrl?: string;
  regionCssFilePath?: string;
}

/** Theme CSS document ({@code GET /theme/css/{name}}). */
export interface ThemeCssDocument {
  theme: string;
  css: string;
}

/** Custom rich-text style ({@code GET /theme/customstyles}). */
export interface ThemeRichTextStyle {
  className: string;
  classLabel: string;
}

/** Client-side theme-name issue, mirroring the server path guard. */
export type ThemeNameIssue = "required" | "control" | "separator" | "traversal";

const THEME_SUMMARY_ROOTS = [
  "ThemeSummary",
  "ThemeSummaryList",
  "themeSummaryList",
  "themeSummary",
  "themes",
] as const;

const RICH_TEXT_STYLE_ROOTS = [
  "RichTextCustomStyle",
  "RichTextCustomStyleList",
  "richTextCustomStyle",
  "richTextCustomStyleList",
  "styles",
] as const;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value != null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function trimmed(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * Validate an operator-supplied theme name against the server's
 * single-segment path guard. Returns {@code null} when the trimmed name is
 * safe to send as the {@code /theme/.../{name}} path segment.
 */
export function validateThemeName(
  raw: string | null | undefined,
): ThemeNameIssue | null {
  const clean = trimmed(raw);
  if (!clean) return "required";
  if (hasControlCharacter(clean)) return "control";
  if (clean.includes("/") || clean.includes("\\")) return "separator";
  if (clean.includes("..") || clean === "." || clean === "..") {
    return "traversal";
  }
  return null;
}

/** True when {@code raw} is a valid single-segment theme name. */
export function isValidThemeName(raw: string | null | undefined): boolean {
  return validateThemeName(raw) === null;
}

function requireThemeName(raw: string | null | undefined): string {
  const clean = trimmed(raw);
  const issue = validateThemeName(clean);
  if (issue === "required") {
    throw new Error("Theme name is required");
  }
  if (issue != null) {
    throw new Error("Invalid theme name");
  }
  return clean;
}

function encodeSegment(theme: string): string {
  return encodeURIComponent(theme);
}

function isListPlaceholder(rec: Record<string, unknown>): boolean {
  const keys = Object.keys(rec);
  return (
    keys.length > 0 &&
    keys.every((key) => key === "empty" || key === "size") &&
    (typeof rec.empty === "boolean" || typeof rec.size === "number")
  );
}

function isContainerValue(value: unknown): boolean {
  return (
    Array.isArray(value) ||
    asRecord(value) != null ||
    typeof value === "string"
  );
}

function unwrapRootList(
  payload: unknown,
  rootKeys: readonly string[],
): Record<string, unknown>[] {
  let current: unknown = payload;
  for (let depth = 0; depth < 6 && current != null; depth += 1) {
    if (Array.isArray(current)) {
      return current
        .map(asRecord)
        .filter((row): row is Record<string, unknown> => row != null);
    }
    const rec = asRecord(current);
    if (!rec || isListPlaceholder(rec)) return [];
    const rootKey = rootKeys.find((key) => key in rec && isContainerValue(rec[key]));
    if (rootKey == null) return [rec];
    current = rec[rootKey];
  }
  return [];
}

function optionalText(value: unknown): string | undefined {
  const clean = trimmed(value);
  return clean.length > 0 ? clean : undefined;
}

function themeSummaryFromRecord(
  rec: Record<string, unknown>,
): ThemeSummaryRow | null {
  const name = trimmed(rec.name ?? rec.Name);
  if (!name) return null;
  return {
    name,
    cssFilePath: optionalText(rec.cssFilePath ?? rec.CssFilePath),
    thumbUrl: optionalText(rec.thumbUrl ?? rec.ThumbUrl),
    regionCssFilePath: optionalText(
      rec.regionCssFilePath ?? rec.RegionCssFilePath,
    ),
  };
}

function parseThemeSummariesXml(xml: string): ThemeSummaryRow[] {
  const doc = parseXmlDocument(xml, "Theme summary");
  const byName = new Map<string, ThemeSummaryRow>();
  for (const el of directChildren(doc.documentElement, "ThemeSummary")) {
    const name = directChildText(el, "name").trim();
    if (!name || byName.has(name)) continue;
    byName.set(name, {
      name,
      cssFilePath: optionalText(directChildText(el, "cssFilePath")),
      thumbUrl: optionalText(directChildText(el, "thumbUrl")),
      regionCssFilePath: optionalText(
        directChildText(el, "regionCssFilePath"),
      ),
    });
  }
  return Array.from(byName.values());
}

/** List installed themes ({@code GET /theme/summary/all}). */
export async function listThemes(): Promise<ThemeSummaryRow[]> {
  const payload = await get<unknown>(PATHS.THEME_SUMMARY_ALL);
  if (typeof payload === "string" && payload.trimStart().startsWith("<")) {
    return parseThemeSummariesXml(payload);
  }
  const rows = unwrapRootList(payload, THEME_SUMMARY_ROOTS);
  const byName = new Map<string, ThemeSummaryRow>();
  for (const row of rows) {
    const summary = themeSummaryFromRecord(row);
    if (summary && !byName.has(summary.name)) {
      byName.set(summary.name, summary);
    }
  }
  return Array.from(byName.values());
}

function parseThemeCssXml(
  xml: string,
  fallbackTheme: string,
): ThemeCssDocument {
  const doc = parseXmlDocument(xml, "Theme CSS");
  const root = doc.documentElement;
  const theme = directChildText(root, "theme").trim() || fallbackTheme;
  const css = directChildText(root, "CSS") || directChildText(root, "css");
  return { theme, css };
}

function themeCssBody(payload: unknown): Record<string, unknown> | null {
  const rec = asRecord(payload);
  if (!rec) return null;
  for (const key of [
    "ThemeCSS",
    "themeCSS",
    "ThemeCss",
    "themeCss",
    "Theme",
    "theme",
  ]) {
    const inner = asRecord(rec[key]);
    if (inner) return inner;
  }
  return rec;
}

/**
 * Normalize a theme CSS payload: root-wrapped {@code {ThemeCSS:{theme,CSS}}},
 * unwrapped {@code {theme, css}}, or XML {@code <ThemeCSS>}.
 */
export function parseThemeCssPayload(
  payload: unknown,
  fallbackTheme: string,
): ThemeCssDocument {
  if (typeof payload === "string" && payload.trimStart().startsWith("<")) {
    return parseThemeCssXml(payload, fallbackTheme);
  }
  const rec = themeCssBody(payload);
  const theme = trimmed(rec?.theme ?? rec?.Theme) || fallbackTheme;
  const cssValue = rec?.css ?? rec?.CSS ?? rec?.Css;
  return { theme, css: cssValue == null ? "" : String(cssValue) };
}

/** Load a theme's combined CSS ({@code GET /theme/css/{name}}). */
export async function loadThemeCss(theme: string): Promise<ThemeCssDocument> {
  const clean = requireThemeName(theme);
  const payload = await get<unknown>(
    `${PATHS.THEME_CSS}/${encodeSegment(clean)}`,
  );
  return parseThemeCssPayload(payload, clean);
}

function parseCreatedThemeXml(
  xml: string,
  fallbackName: string,
): ThemeSummaryRow {
  const doc = parseXmlDocument(xml, "Theme summary");
  const root = doc.documentElement;
  const el =
    root.tagName === "ThemeSummary"
      ? root
      : directChildren(root, "ThemeSummary")[0];
  if (!el) return { name: fallbackName };
  const rec: Record<string, unknown> = {
    name: directChildText(el, "name").trim(),
    cssFilePath: directChildText(el, "cssFilePath"),
    thumbUrl: directChildText(el, "thumbUrl"),
    regionCssFilePath: directChildText(el, "regionCssFilePath"),
  };
  return themeSummaryFromRecord(rec) ?? { name: fallbackName };
}

/** Normalize a create response ({@code PSThemeSummary} JSON or XML). */
export function parseThemeCreatePayload(
  payload: unknown,
  fallbackName: string,
): ThemeSummaryRow {
  if (typeof payload === "string" && payload.trimStart().startsWith("<")) {
    return parseCreatedThemeXml(payload, fallbackName);
  }
  if (payload == null || payload === "") {
    return { name: fallbackName };
  }
  const rows = unwrapRootList(payload, THEME_SUMMARY_ROOTS);
  for (const row of rows) {
    const summary = themeSummaryFromRecord(row);
    if (summary) return summary;
  }
  return { name: fallbackName };
}

/**
 * Create a theme ({@code GET /theme/create/...} — the server's legacy GET
 * contract). With no {@code existingTheme} the server copies the default
 * theme; otherwise the named existing theme is copied.
 */
export async function createTheme(
  newTheme: string,
  existingTheme?: string | null,
): Promise<ThemeSummaryRow> {
  const cleanNew = requireThemeName(newTheme);
  const source = trimmed(existingTheme);
  const url = source
    ? `${PATHS.THEME_CREATE}/${encodeSegment(cleanNew)}/${encodeSegment(requireThemeName(source))}`
    : `${PATHS.THEME_CREATE}/${encodeSegment(cleanNew)}`;
  const payload = await get<unknown>(url);
  return parseThemeCreatePayload(payload, cleanNew);
}

/** Delete a theme ({@code DELETE /theme/delete/{theme}}). */
export async function deleteTheme(theme: string): Promise<void> {
  const clean = requireThemeName(theme);
  await del<unknown>(`${PATHS.THEME_DELETE}/${encodeSegment(clean)}`);
}

function richTextStyleFromRecord(
  rec: Record<string, unknown>,
): ThemeRichTextStyle | null {
  const className = trimmed(rec.className ?? rec.ClassName);
  const classLabel = trimmed(rec.classLabel ?? rec.ClassLabel);
  if (!className && !classLabel) return null;
  return { className, classLabel };
}

function parseRichTextStylesXml(xml: string): ThemeRichTextStyle[] {
  const doc = parseXmlDocument(xml, "Rich-text custom styles");
  const nodes = doc.getElementsByTagName("RichTextCustomStyle");
  const out: ThemeRichTextStyle[] = [];
  for (let index = 0; index < nodes.length; index += 1) {
    const el = nodes[index];
    const style = richTextStyleFromRecord({
      className: directChildText(el, "className"),
      classLabel: directChildText(el, "classLabel"),
    });
    if (style) out.push(style);
  }
  return out;
}

/** List custom rich-text styles ({@code GET /theme/customstyles}). */
export async function listRichTextCustomStyles(): Promise<
  ThemeRichTextStyle[]
> {
  const payload = await get<unknown>(PATHS.THEME_CUSTOM_STYLES);
  if (typeof payload === "string" && payload.trimStart().startsWith("<")) {
    return parseRichTextStylesXml(payload);
  }
  const rows = unwrapRootList(payload, RICH_TEXT_STYLE_ROOTS);
  const out: ThemeRichTextStyle[] = [];
  for (const row of rows) {
    const style = richTextStyleFromRecord(row);
    if (style) out.push(style);
  }
  return out;
}
