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

import { get, postText } from "../client";
import { PATHS } from "../paths";
import {
  parsePageTemplateXml,
  parseThemeSummaryXml,
  serializePageTemplateXml,
} from "./pageTemplateXml";
import type {
  LayoutThemeOption,
  LayoutWidgetOption,
  PageTemplateLayout,
  PageTemplateSummary,
} from "./types";

export type {
  FlatRegionRow,
  LayoutPropertyRow,
  LayoutRegion,
  LayoutRegionAttribute,
  LayoutRegionChild,
  LayoutRegionWidgets,
  LayoutThemeOption,
  LayoutValidationIssue,
  LayoutValidationResult,
  LayoutWidgetItem,
  LayoutWidgetOption,
  PageTemplateLayout,
  PageTemplateSummary,
} from "./types";
export { parsePageTemplateXml, serializePageTemplateXml } from "./pageTemplateXml";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function nonBlank(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function isListPlaceholder(rec: Record<string, unknown>): boolean {
  const keys = Object.keys(rec);
  return (
    keys.length > 0 &&
    keys.every((k) => k === "empty" || k === "size") &&
    (typeof rec.empty === "boolean" || typeof rec.size === "number")
  );
}

function toRowRecords(items: unknown[]): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const item of items) {
    const rec = asRecord(item);
    if (rec && !isListPlaceholder(rec)) out.push(rec);
  }
  return out;
}

function isRowRecord(rec: Record<string, unknown>): boolean {
  const keys = ["id", "name", "templateName", "widgetId"];
  return keys.some((key) => nonBlank(rec[key]).length > 0);
}

/**
 * Unwrap list payloads that may arrive as a raw array, a Jackson root
 * envelope ({@code {Root:[...]}}), a single-row envelope, or an empty
 * ArrayList bean ({@code {empty:false}}).
 */
function unwrapRows(payload: unknown, rootKeys: string[]): Record<string, unknown>[] {
  let current: unknown = payload;
  for (let depth = 0; depth < 5 && current != null; depth += 1) {
    if (Array.isArray(current)) {
      return toRowRecords(current);
    }
    const rec = asRecord(current);
    if (!rec || isListPlaceholder(rec)) return [];
    const matchedKey = rootKeys.find((key) =>
      Object.prototype.hasOwnProperty.call(rec, key),
    );
    if (matchedKey == null) {
      return isRowRecord(rec) ? [rec] : [];
    }
    current = rec[matchedKey];
  }
  return [];
}

function normalizePageTemplateSummary(
  rec: Record<string, unknown>,
): PageTemplateSummary | null {
  const id = nonBlank(rec.id) || nonBlank(rec.guidString);
  if (!id) return null;
  const name =
    nonBlank(rec.name) ||
    nonBlank(rec.templateName) ||
    nonBlank(rec.label) ||
    nonBlank(rec.templateLabel);
  if (!name) return null;
  const readOnly =
    rec.readOnly === true ||
    rec.isReadOnly === true ||
    String(rec.readOnly ?? rec.isReadOnly ?? "").toLowerCase() === "true";
  return {
    id,
    name,
    label: nonBlank(rec.label) || nonBlank(rec.templateLabel) || undefined,
    description:
      nonBlank(rec.description) || nonBlank(rec.templateDescription) || undefined,
    readOnly,
  };
}

/** GET /services/pagemanagement/template/summary/all */
export async function listPageTemplates(): Promise<PageTemplateSummary[]> {
  const payload = await get<unknown>(PATHS.PAGE_TEMPLATES);
  const rows = unwrapRows(payload, [
    "TemplateSummary",
    "TemplateSummaryList",
    "templateSummaryList",
    "templateSummary",
  ]);
  const seen = new Set<string>();
  const out: PageTemplateSummary[] = [];
  for (const row of rows) {
    const summary = normalizePageTemplateSummary(row);
    if (!summary || seen.has(summary.id)) continue;
    seen.add(summary.id);
    out.push(summary);
  }
  return out;
}

/**
 * GET /services/pagemanagement/template/{id} (XML).
 * Loads the full CM1 page template — region tree, region/widget
 * associations, theme, CSS override — into the typed layout model.
 */
export async function loadPageTemplateLayout(
  idOrName: string,
): Promise<PageTemplateLayout> {
  const key = encodeURIComponent((idOrName ?? "").trim());
  if (!key) {
    throw new Error("Page template id is required");
  }
  const payload = await get<unknown>(`${PATHS.TEMPLATE_LOAD}/${key}`, {
    Accept: "application/xml",
  });
  if (typeof payload !== "string") {
    throw new Error("Page template load did not return XML");
  }
  const layout = parsePageTemplateXml(payload);
  if (!layout.id) {
    // The server's XML response omits <id>; retain the caller's id so a
    // later save can round-trip the template identity.
    layout.id = (idOrName ?? "").trim();
  }
  return layout;
}

/**
 * POST /services/pagemanagement/template/ (XML).
 * Saves the full template document (edited layout + preserved fields) and
 * returns the server-normalized layout (for example generated widget ids).
 */
export async function savePageTemplateLayout(
  layout: PageTemplateLayout,
): Promise<PageTemplateLayout> {
  const xml = serializePageTemplateXml(layout);
  const payload = await postText<unknown>(PATHS.PAGE_TEMPLATE_SAVE, xml, {
    "Content-Type": "application/xml",
    Accept: "application/xml",
  });
  if (payload == null || (typeof payload === "string" && !payload.trim())) {
    return loadPageTemplateLayout(layout.id);
  }
  if (typeof payload !== "string" || !payload.trimStart().startsWith("<")) {
    throw new Error("Page template save did not return XML");
  }
  const saved = parsePageTemplateXml(payload);
  if (!saved.id) {
    saved.id = layout.id;
  }
  return saved;
}

/** GET /services/pagemanagement/theme/summary/all (JSON; XML fallback). */
export async function listLayoutThemes(): Promise<LayoutThemeOption[]> {
  const payload = await get<unknown>(PATHS.THEME_SUMMARY_ALL);
  if (typeof payload === "string" && payload.trimStart().startsWith("<")) {
    return parseThemeSummaryXml(payload);
  }
  const rows = unwrapRows(payload, [
    "ThemeSummary",
    "ThemeSummaryList",
    "themeSummaryList",
  ]);
  const byName = new Map<string, LayoutThemeOption>();
  for (const row of rows) {
    const name = nonBlank(row.name);
    if (!name || byName.has(name)) continue;
    byName.set(name, {
      name,
      cssFilePath: nonBlank(row.cssFilePath) || undefined,
      thumbUrl: nonBlank(row.thumbUrl) || undefined,
    });
  }
  return Array.from(byName.values());
}

function parseWidgetSummaryXml(xml: string): LayoutWidgetOption[] {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (
    !doc.documentElement ||
    doc.getElementsByTagName("parsererror").length > 0 ||
    doc.documentElement.tagName === "parsererror"
  ) {
    throw new Error("Widget summary: invalid XML response");
  }
  const byId = new Map<string, LayoutWidgetOption>();
  const nodes = doc.getElementsByTagName("WidgetSummary");
  for (let i = 0; i < nodes.length; i += 1) {
    const el = nodes[i];
    if (!el) continue;
    const childText = (tag: string): string =>
      el.getElementsByTagName(tag)[0]?.textContent?.trim() ?? "";
    const id = childText("id");
    if (!id || byId.has(id)) continue;
    byId.set(id, {
      id,
      name: childText("name") || id,
      label: childText("label") || undefined,
      description: childText("description") || undefined,
      type: childText("type") || undefined,
    });
  }
  return Array.from(byId.values());
}

/** GET /services/pagemanagement/widget — widget definition summaries. */
export async function listLayoutWidgets(): Promise<LayoutWidgetOption[]> {
  const payload = await get<unknown>(PATHS.WIDGET_SUMMARIES);
  if (typeof payload === "string" && payload.trimStart().startsWith("<")) {
    return parseWidgetSummaryXml(payload);
  }
  const rows = unwrapRows(payload, [
    "WidgetSummary",
    "WidgetSummaryList",
    "widgetSummary",
  ]);
  const byId = new Map<string, LayoutWidgetOption>();
  for (const row of rows) {
    const id = nonBlank(row.id) || nonBlank(row.widgetId);
    if (!id || byId.has(id)) continue;
    byId.set(id, {
      id,
      name: nonBlank(row.name) || nonBlank(row.label) || id,
      label: nonBlank(row.label) || undefined,
      description: nonBlank(row.description) || undefined,
      type: nonBlank(row.type) || undefined,
    });
  }
  return Array.from(byId.values());
}

export { parseThemeSummaryXml } from "./pageTemplateXml";
