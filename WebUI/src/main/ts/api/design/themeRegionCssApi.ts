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
 * Per-region theme CSS client for {@code PSThemeRestService}
 * ({@code /services/pagemanagement/theme/regioncss}, issue #9801).
 *
 * <p>The backend stores per-region CSS rules in the theme's
 * {@code perc/perc_region.css} and stages edits in a per-session cache file:
 * {@code prepareForEditRegionCSS} copies the persisted file into the cache,
 * {@code saveRegionCSS}/{@code deleteRegionCSS} edit the cache,
 * {@code mergeRegionCSS} folds the cache into the persisted file, and
 * {@code clearCacheRegionCSS} drops the cache. This module wraps those six
 * endpoints and the pure rule/validation helpers the layout editor uses for
 * live preview and save validation.</p>
 */

import { sanitizeCssOverrideForPreview } from "../../design/pageTemplateStylePreview";
import { del, get, post } from "../client";
import { PATHS } from "../paths";

export interface ThemeRegionCssProperty {
  name: string;
  value: string;
}

export interface ThemeRegionCssRule {
  outerRegionName: string;
  regionName: string;
  properties: ThemeRegionCssProperty[];
}

export interface ThemeRegionCssDeletedEntry {
  outerRegionName: string;
  regionName: string;
}

/** A region id the backend rename/CSS services accept (mirrors SAFE_REGION_ID). */
const SAFE_REGION_ID_RE = /^[A-Za-z][A-Za-z0-9_.-]*$/;

/** A CSS property name: standard vendor/ident or a `--custom-property`. */
const CSS_PROPERTY_NAME_RE = /^(?:--[A-Za-z0-9_-]+|-?[A-Za-z][A-Za-z0-9_-]*)$/;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value != null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

/** True when {@code value} is a portable region id safe for CSS selectors. */
export function isSafeRegionId(value: string | null | undefined): boolean {
  return SAFE_REGION_ID_RE.test((value ?? "").trim());
}

/** True when {@code value} is a valid CSS declaration property name. */
export function isValidCssPropertyName(
  value: string | null | undefined,
): boolean {
  return CSS_PROPERTY_NAME_RE.test((value ?? "").trim());
}

/**
 * Structural declaration-value check: rejects blank values, control
 * characters, braces (which would break out of the rule), and a closing
 * style tag so the generated rule cannot escape its declaration block.
 */
function hasControlOrDel(raw: string): boolean {
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function isStructurallySafeCssValue(raw: string): boolean {
  if (!raw) return false;
  if (hasControlOrDel(raw)) return false;
  if (/[{}]/.test(raw)) return false;
  return !/<\/\s*style/i.test(raw);
}

/**
 * True when the actual {@code name: value} CSS declaration is safe to save.
 * Builds a one-rule stylesheet with the real property name and value and
 * runs it through the shared preview sanitizer so constructs rejected by
 * the preview (whether in the value such as {@code javascript:} /
 * {@code expression(} or in the property name such as {@code behavior:} /
 * {@code -moz-binding}) cannot be saved or merged either.
 */
export function isValidCssPropertyDeclaration(
  name: string | null | undefined,
  value: string | null | undefined,
): boolean {
  const cleanName = (name ?? "").trim();
  const raw = (value ?? "").trim();
  if (!isValidCssPropertyName(cleanName)) return false;
  if (!isStructurallySafeCssValue(raw)) return false;
  return !sanitizeCssOverrideForPreview(`a { ${cleanName}: ${raw}; }`).blocked;
}

/**
 * True when a CSS declaration value is safe to save under {@code propertyName}
 * (defaults to a neutral property for name-independent checks).
 */
export function isValidCssPropertyValue(
  value: string | null | undefined,
  propertyName = "color",
): boolean {
  return isValidCssPropertyDeclaration(propertyName, value);
}

function unwrapPropertyList(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  const rec = asRecord(raw);
  if (!rec) return [raw];
  const nested = rec.property ?? rec.properties ?? rec.entries;
  if (nested === undefined) return [rec];
  return Array.isArray(nested) ? nested : [nested];
}

function propertyRowsFromRaw(raw: unknown): ThemeRegionCssProperty[] {
  if (raw == null) return [];
  const out: ThemeRegionCssProperty[] = [];
  for (const entry of unwrapPropertyList(raw)) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const name = text(rec.name ?? rec.Name);
    if (!name) continue;
    out.push({ name, value: text(rec.value ?? rec.Value) });
  }
  return out;
}

/**
 * Normalize a region CSS payload (root-wrapped {@code {RegionCSS:{...}}},
 * unwrapped region object, or an empty object the backend returns when no
 * rule exists). Blank region names fall back to the requested pair so the
 * caller always gets a complete rule identity.
 */
export function parseRegionCssPayload(
  payload: unknown,
  fallbackOuterRegion: string,
  fallbackRegion: string,
): ThemeRegionCssRule {
  let rec = asRecord(payload);
  if (rec) {
    for (const key of ["RegionCSS", "regionCSS", "RegionCss", "regionCss"]) {
      const inner = asRecord(rec[key]);
      if (inner) {
        rec = inner;
        break;
      }
    }
  }
  return {
    outerRegionName: text(rec?.outerRegionName) || fallbackOuterRegion,
    regionName: text(rec?.regionName) || fallbackRegion,
    properties: propertyRowsFromRaw(rec?.properties ?? rec?.Properties),
  };
}

function requireText(value: string, message: string): string {
  const clean = (value ?? "").trim();
  if (!clean) throw new Error(message);
  return encodeURIComponent(clean);
}

/**
 * Call {@code prepareForEditRegionCSS}: copy the persisted theme region CSS
 * into the current session's edit cache before reading/saving rules.
 */
export async function prepareRegionCssForEdit(
  theme: string,
  templateName: string,
): Promise<void> {
  const cleanTheme = requireText(theme, "Theme is required");
  const cleanTemplate = requireText(templateName, "Page template name is required");
  await post<unknown>(
    `${PATHS.THEME_REGION_CSS_PREPARE_FOR_EDIT}/${cleanTheme}/${cleanTemplate}`,
    undefined,
  );
}

/** GET a region rule from the session edit cache. */
export async function getRegionCss(
  theme: string,
  templateName: string,
  outerRegion: string,
  region: string,
): Promise<ThemeRegionCssRule> {
  const cleanOuter = (outerRegion ?? "").trim();
  const cleanRegion = (region ?? "").trim();
  if (!isSafeRegionId(cleanOuter)) {
    throw new Error("Invalid outer region id");
  }
  if (!isSafeRegionId(cleanRegion)) {
    throw new Error("Invalid region id");
  }
  const cleanTheme = requireText(theme, "Theme is required");
  const cleanTemplate = requireText(templateName, "Page template name is required");
  const payload = await get<unknown>(
    `${PATHS.THEME_REGION_CSS}/${cleanTheme}/${cleanTemplate}/${encodeURIComponent(cleanOuter)}/${encodeURIComponent(cleanRegion)}`,
  );
  return parseRegionCssPayload(payload, cleanOuter, cleanRegion);
}

/** POST a region rule to the session edit cache. */
export async function saveRegionCss(
  theme: string,
  templateName: string,
  rule: ThemeRegionCssRule,
): Promise<void> {
  const cleanTheme = requireText(theme, "Theme is required");
  const cleanTemplate = requireText(templateName, "Page template name is required");
  const outer = (rule.outerRegionName ?? "").trim();
  const region = (rule.regionName ?? "").trim();
  if (!isSafeRegionId(outer) || !isSafeRegionId(region)) {
    throw new Error("Invalid region id");
  }
  await post<unknown>(`${PATHS.THEME_REGION_CSS}/${cleanTheme}/${cleanTemplate}`, {
    RegionCSS: {
      properties: rule.properties.map((property) => ({
        name: property.name.trim(),
        value: property.value.trim(),
      })),
      regionName: region,
      outerRegionName: outer,
    },
  });
}

/** DELETE a region rule from the session edit cache. */
export async function deleteRegionCss(
  theme: string,
  templateName: string,
  outerRegion: string,
  region: string,
): Promise<void> {
  const cleanOuter = (outerRegion ?? "").trim();
  const cleanRegion = (region ?? "").trim();
  if (!isSafeRegionId(cleanOuter) || !isSafeRegionId(cleanRegion)) {
    throw new Error("Invalid region id");
  }
  const cleanTheme = requireText(theme, "Theme is required");
  const cleanTemplate = requireText(templateName, "Page template name is required");
  await del<unknown>(
    `${PATHS.THEME_REGION_CSS}/${cleanTheme}/${cleanTemplate}/${encodeURIComponent(cleanOuter)}/${encodeURIComponent(cleanRegion)}`,
  );
}

/**
 * Call {@code mergeRegionCSS}: persist the session edit cache into the
 * theme's {@code perc/perc_region.css}. {@code deletedRegions} lists rules
 * deleted in this edit; the server drops them only when the cache no longer
 * holds a rule for the region.
 */
export async function mergeRegionCss(
  theme: string,
  templateId: string,
  deletedRegions: readonly ThemeRegionCssDeletedEntry[] = [],
): Promise<void> {
  const cleanTheme = requireText(theme, "Theme is required");
  const cleanTemplate = requireText(templateId, "Page template id is required");
  const body = {
    RegionCssList: deletedRegions.length
      ? {
          regions: deletedRegions.map((entry) => ({
            // Empty array (not null): PSRegionCSS.setProperties rejects
            // null during JSON deserialization (#9801 Codex P1).
            properties: [],
            regionName: entry.regionName,
            outerRegionName: entry.outerRegionName,
          })),
        }
      : null,
  };
  await post<unknown>(
    `${PATHS.THEME_REGION_CSS_MERGE}/${cleanTheme}/${cleanTemplate}`,
    body,
  );
}

/** DELETE {@code clearCacheRegionCSS}: drop this session's region CSS cache. */
export async function clearRegionCssCache(
  theme: string,
  templateName: string,
): Promise<void> {
  const cleanTheme = requireText(theme, "Theme is required");
  const cleanTemplate = requireText(templateName, "Page template name is required");
  await del<unknown>(
    `${PATHS.THEME_REGION_CSS_CLEAR_CACHE}/${cleanTheme}/${cleanTemplate}`,
  );
}

/**
 * Escape a region id for a CSS id selector: backslashes first, then dots.
 * Order matters — escaping dots first would let a pre-existing backslash
 * hijack the inserted escape (a backslash before a dot would turn an id
 * selector into id+class). For ids accepted by {@link isSafeRegionId} (the
 * only callers, through {@link buildRegionCssRuleCss}) the output matches
 * the backend CSS writer, which escapes dots the same way. CodeQL alert
 * 2160, PR #9817.
 */
export function escapeRegionIdForCss(regionId: string): string {
  return regionId.replace(/\\/g, "\\\\").replace(/\./g, "\\.");
}

/**
 * Render a region rule as the exact CSS the backend writes for
 * {@code PSRegionCSS#getAsCSSString}: {@code #outer.perc-region
 * #region.perc-region { name: value; }} (only {@code #outer.perc-region}
 * for an outer region's self rule). Returns {@code ""} when ids or
 * properties are invalid/empty so nothing unsafe is ever previewed.
 */
export function buildRegionCssRuleCss(input: {
  outerRegionName: string;
  regionName: string;
  properties: readonly ThemeRegionCssProperty[];
}): string {
  const outer = (input.outerRegionName ?? "").trim();
  const region = (input.regionName ?? "").trim();
  if (!isSafeRegionId(outer) || !isSafeRegionId(region)) return "";
  const properties = input.properties
    .map((property) => ({
      name: property.name.trim(),
      value: property.value.trim(),
    }))
    .filter(
      (property) =>
        isValidCssPropertyName(property.name) &&
        property.value.length > 0 &&
        isStructurallySafeCssValue(property.value),
    );
  if (properties.length === 0) return "";
  const selectors = [`#${escapeRegionIdForCss(outer)}.perc-region`];
  if (outer.toLowerCase() !== region.toLowerCase()) {
    selectors.push(`#${escapeRegionIdForCss(region)}.perc-region`);
  }
  const declarations = properties
    .map((property) => `   ${property.name}: ${property.value};`)
    .join("\n");
  return `${selectors.join(" ")} {\n${declarations}\n}\n`;
}

export interface RegionCssValidationIssue {
  code: "region-id" | "property-name" | "property-value";
  /** Row index for property issues, when applicable. */
  index?: number;
}

/**
 * Validate the properties about to be saved. Blank rows (both fields blank)
 * are ignored — the caller treats an all-blank table as a delete/reset.
 */
export function validateRegionCssProperties(
  outerRegionName: string,
  regionName: string,
  properties: readonly ThemeRegionCssProperty[],
): RegionCssValidationIssue | null {
  if (!isSafeRegionId(outerRegionName) || !isSafeRegionId(regionName)) {
    return { code: "region-id" };
  }
  for (let index = 0; index < properties.length; index += 1) {
    const property = properties[index];
    const name = property.name.trim();
    const value = property.value.trim();
    if (!name && !value) continue;
    if (!isValidCssPropertyName(name)) {
      return { code: "property-name", index };
    }
    if (!isValidCssPropertyDeclaration(name, value)) {
      return { code: "property-value", index };
    }
  }
  return null;
}

/** Properties that would actually be saved (blank rows dropped). */
export function nonBlankRegionCssProperties(
  properties: readonly ThemeRegionCssProperty[],
): ThemeRegionCssProperty[] {
  return properties
    .map((property) => ({
      name: property.name.trim(),
      value: property.value.trim(),
    }))
    .filter((property) => property.name.length > 0 || property.value.length > 0);
}
