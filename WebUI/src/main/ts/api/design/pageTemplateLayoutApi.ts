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

import { del, get, post, postText } from "../client";
import { PATHS } from "../paths";
import {
  directChildren,
  directChildText,
  parsePageTemplateXml,
  parseThemeSummaryXml,
  parseXmlDocument,
  serializePageTemplateXml,
} from "./pageTemplateXml";
import type {
  LayoutThemeOption,
  LayoutWidgetOption,
  PageTemplateDocTypeOption,
  PageTemplateHtmlMetadata,
  PageTemplateLayout,
  PageTemplateSiteOption,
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
  PageTemplateDocTypeOption,
  PageTemplateHtmlMetadata,
  PageTemplateLayout,
  PageTemplateSiteOption,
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
  const doc = parseXmlDocument(xml, "Widget summary");
  const byId = new Map<string, LayoutWidgetOption>();
  for (const el of directChildren(doc.documentElement, "WidgetSummary")) {
    const childText = (tag: string): string =>
      directChildText(el, tag).trim();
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

/** Parse one {@code TemplateSummary} row out of an XML payload (single or list root). */
function pageTemplateSummaryFromXml(xml: string): PageTemplateSummary | null {
  const doc = parseXmlDocument(xml, "Template summary");
  const root = doc.documentElement;
  // A full {@code Template} document (the create-from-page runtime type
  // is PSTemplate, whose XML root is "Template") carries id/name as
  // direct children of the root itself.
  const rows =
    root.tagName === "TemplateSummary" || root.tagName === "Template"
      ? [root]
      : directChildren(root, "TemplateSummary");
  for (const el of rows) {
    const rec: Record<string, unknown> = {
      id: directChildText(el, "id").trim(),
      name: directChildText(el, "name").trim(),
      label: directChildText(el, "label").trim(),
      description: directChildText(el, "description").trim(),
      readOnly: directChildText(el, "readOnly").trim(),
    };
    const summary = normalizePageTemplateSummary(rec);
    if (summary) return summary;
  }
  return null;
}

/** Normalize summary rows from a JSON or XML payload; empty when none parse. */
function pageTemplateSummariesFromPayload(
  payload: unknown,
): PageTemplateSummary[] {
  if (typeof payload === "string" && payload.trimStart().startsWith("<")) {
    const one = pageTemplateSummaryFromXml(payload);
    return one ? [one] : [];
  }
  // "Template" is a real wire envelope, not a guess: the REST methods
  // declare PSTemplateSummary but the runtime instance returned by
  // templateService.createTemplate(...) is a PSTemplate
  // (@JsonRootName("Template")), and JacksonContextResolver enables
  // WRAP_ROOT_VALUE — the legacy caller reads result.data.Template.
  // Without it a successful create fell through to [] and was
  // misreported as a failure after the server had already committed.
  const rows = unwrapRows(payload, [
    "TemplateSummary",
    "TemplateSummaryList",
    "templateSummaryList",
    "templateSummary",
    "Template",
    "template",
  ]);
  const out: PageTemplateSummary[] = [];
  for (const row of rows) {
    const summary = normalizePageTemplateSummary(row);
    if (summary) out.push(summary);
  }
  return out;
}

/**
 * Create/clone a CM1 page template from a source template (issue #8540):
 * {@code GET /pagemanagement/template/create/{name}/{srcId}}. The server
 * contract is a GET (existing {@code PSTemplateRestService}), so this
 * wrapper deliberately sends no POST body.
 */
export async function createPageTemplateFromSource(
  name: string,
  sourceTemplateId: string,
): Promise<PageTemplateSummary> {
  const cleanName = (name ?? "").trim();
  const cleanSource = (sourceTemplateId ?? "").trim();
  if (!cleanName) {
    throw new Error("Page template name is required");
  }
  if (!cleanSource) {
    throw new Error("Source page template is required");
  }
  const payload = await get<unknown>(
    `${PATHS.PAGE_TEMPLATE_CREATE}/${encodeURIComponent(cleanName)}/${encodeURIComponent(cleanSource)}`,
  );
  const summaries = pageTemplateSummariesFromPayload(payload);
  if (summaries.length === 0) {
    throw new Error("Page template create did not return a template summary");
  }
  return summaries[0];
}

/** Input for {@link createPageTemplateFromPage} (issue #9802). */
export interface CreateTemplateFromPageInput {
  /** Id of the existing page to create the template from. */
  pageId: string;
  /**
   * Site the new template belongs to. The legacy CM1 contract carries the
   * site NAME in this field (the server resolves the site's Templates
   * folder from it), not a numeric site id.
   */
  siteId: string;
  /**
   * Optional operator-supplied name for the new template. Blank/absent
   * keeps the server-side generated-name behavior; a supplied name is
   * validated and duplicate-checked server-side before any write, and a
   * rejection surfaces as the request error (see {@code formatApiError}).
   */
  templateName?: string;
}

/**
 * Create a CM1 page template from an existing page (issue #9802):
 * {@code POST /sitemanage/sitetemplates/createFromPage} with a
 * root-wrapped {@code PageToTemplatePair} body. The server clones the
 * page's current template, moves the page-owned head content (additional
 * head content, after-body-start, before-body-close, description) into
 * the new template, clears it from the page, and switches the page to
 * the new template; the returned summary is the newly created template.
 */
export async function createPageTemplateFromPage(
  input: CreateTemplateFromPageInput,
): Promise<PageTemplateSummary> {
  const pageId = (input?.pageId ?? "").trim();
  const siteId = (input?.siteId ?? "").trim();
  const templateName = (input?.templateName ?? "").trim();
  if (!pageId) {
    throw new Error("Page id is required");
  }
  if (!siteId) {
    throw new Error("Site is required");
  }
  const payload = await post<unknown>(PATHS.SITE_TEMPLATE_CREATE_FROM_PAGE, {
    PageToTemplatePair: {
      pageId,
      siteId,
      ...(templateName ? { templateName } : {}),
    },
  });
  const summaries = pageTemplateSummariesFromPayload(payload);
  if (summaries.length === 0) {
    throw new Error("Create template from page did not return a template summary");
  }
  return summaries[0];
}

/**
 * Delete a CM1 page template (issue #8540):
 * {@code DELETE /pagemanagement/template/{id}}.
 */
export async function deletePageTemplate(id: string): Promise<void> {
  const cleanId = (id ?? "").trim();
  if (!cleanId) {
    throw new Error("Page template id is required");
  }
  await del<unknown>(
    `${PATHS.TEMPLATE_LOAD}/${encodeURIComponent(cleanId)}`,
  );
}

function docTypeOptionsFromRaw(
  rawOptions: unknown,
): PageTemplateDocTypeOption[] {
  if (Array.isArray(rawOptions)) {
    const options: PageTemplateDocTypeOption[] = [];
    for (const entry of rawOptions) {
      const opt = asRecord(entry);
      if (!opt) continue;
      const option = nonBlank(opt.option);
      if (!option) continue;
      options.push({ option, value: nonBlank(opt.value) });
    }
    return options;
  }
  const optRecord = asRecord(rawOptions);
  if (!optRecord) {
    return [];
  }
  return Object.entries(optRecord).map(([option, value]) => ({
    option,
    value: nonBlank(value),
  }));
}

function normalizeDocTypeOptions(
  rawDocType: unknown,
): PageTemplateHtmlMetadata["docType"] {
  const rec = asRecord(rawDocType);
  if (!rec) {
    return { selected: "", options: [] };
  }
  return {
    selected: nonBlank(rec.selected),
    options: docTypeOptionsFromRaw(rec.options ?? rec.Options),
  };
}

function htmlMetadataFromRecord(
  rec: Record<string, unknown>,
  fallbackId: string,
): PageTemplateHtmlMetadata {
  return {
    id: nonBlank(rec.id) || fallbackId,
    additionalHeadContent: nonBlank(rec.additionalHeadContent),
    afterBodyStartContent: nonBlank(rec.afterBodyStartContent),
    beforeBodyCloseContent: nonBlank(rec.beforeBodyCloseContent),
    protectedRegion: nonBlank(rec.protectedRegion),
    protectedRegionText: nonBlank(rec.protectedRegionText),
    description: nonBlank(rec.description),
    docType: normalizeDocTypeOptions(rec.docType ?? rec.DocType),
  };
}

function docTypeOptionsFromXml(
  docTypeEl: Element,
): PageTemplateDocTypeOption[] {
  // JAXB serializes the options list as repeated <options> elements
  // (each holding <option>/<value>); accept a wrapped <entry> list too.
  const options: PageTemplateDocTypeOption[] = [];
  for (const containerTag of ["options", "Options"]) {
    for (const el of directChildren(docTypeEl, containerTag)) {
      const entries = directChildren(el, "entry");
      const rows = entries.length > 0 ? entries : [el];
      for (const row of rows) {
        const option = directChildText(row, "option").trim();
        if (!option) continue;
        options.push({
          option,
          value: directChildText(row, "value").trim(),
        });
      }
    }
  }
  return options;
}

function htmlMetadataFromXml(
  xml: string,
  fallbackId: string,
): PageTemplateHtmlMetadata {
  const doc = parseXmlDocument(xml, "Template metadata");
  const root = doc.documentElement;
  const text = (tag: string): string => directChildText(root, tag).trim();
  const docTypeEl = directChildren(root, "docType")[0];
  const options = docTypeEl ? docTypeOptionsFromXml(docTypeEl) : [];
  return {
    id: text("id") || fallbackId,
    additionalHeadContent: text("additionalHeadContent"),
    afterBodyStartContent: text("afterBodyStartContent"),
    beforeBodyCloseContent: text("beforeBodyCloseContent"),
    protectedRegion: text("protectedRegion"),
    protectedRegionText: text("protectedRegionText"),
    description: text("description"),
    docType: {
      selected: docTypeEl ? directChildText(docTypeEl, "selected").trim() : "",
      options,
    },
  };
}

/**
 * Load template HTML metadata (issue #8540):
 * {@code GET /pagemanagement/template/loadTemplateMetadata/{id}}. Handles
 * the root-wrapped {@code HtmlMetadata} JSON the legacy dialog consumed,
 * an unwrapped document, and an XML payload.
 */
export async function loadPageTemplateHtmlMetadata(
  id: string,
): Promise<PageTemplateHtmlMetadata> {
  const cleanId = (id ?? "").trim();
  if (!cleanId) {
    throw new Error("Page template id is required");
  }
  const payload = await get<unknown>(
    `${PATHS.PAGE_TEMPLATE_METADATA_LOAD}/${encodeURIComponent(cleanId)}`,
  );
  if (typeof payload === "string" && payload.trimStart().startsWith("<")) {
    return htmlMetadataFromXml(payload, cleanId);
  }
  const rec =
    asRecord(payload)?.HtmlMetadata != null
      ? asRecord(asRecord(payload)?.HtmlMetadata)
      : asRecord(payload);
  if (!rec) {
    throw new Error("Page template metadata load returned no metadata");
  }
  return htmlMetadataFromRecord(rec, cleanId);
}

/**
 * Save template HTML metadata (issue #8540):
 * {@code POST /pagemanagement/template/saveTemplateMetadata} with the
 * root-wrapped {@code HtmlMetadata} JSON body the server unmarshals.
 */
export async function savePageTemplateHtmlMetadata(
  metadata: PageTemplateHtmlMetadata,
): Promise<void> {
  if (!(metadata.id ?? "").trim()) {
    throw new Error("Page template id is required");
  }
  await post<unknown>(PATHS.PAGE_TEMPLATE_METADATA_SAVE, {
    HtmlMetadata: {
      id: metadata.id,
      additionalHeadContent: metadata.additionalHeadContent ?? "",
      afterBodyStartContent: metadata.afterBodyStartContent ?? "",
      beforeBodyCloseContent: metadata.beforeBodyCloseContent ?? "",
      protectedRegion: metadata.protectedRegion ?? "",
      protectedRegionText: metadata.protectedRegionText ?? "",
      description: metadata.description ?? "",
      docType: {
        selected: metadata.docType?.selected ?? "",
        options: (metadata.docType?.options ?? []).map((option) => ({
          option: option.option,
          value: option.value ?? "",
        })),
      },
    },
  });
}

function normalizeSiteOptions(
  payload: unknown,
  rootKeys: string[],
): PageTemplateSiteOption[] {
  const rows = unwrapRows(payload, rootKeys);
  const seen = new Set<string>();
  const out: PageTemplateSiteOption[] = [];
  for (const row of rows) {
    const name = nonBlank(row.name) || nonBlank(row.Name);
    const rawId = row.id ?? row.Id ?? row.siteId ?? row.SiteId;
    const id = rawId != null && String(rawId).trim() ? String(rawId).trim() : name;
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name });
  }
  return out;
}

/**
 * All sites available for template assignment (issue #8540):
 * {@code GET /sitemanage/site/} (the same catalog Home uses).
 */
export async function listPageTemplateSites(): Promise<
  PageTemplateSiteOption[]
> {
  const payload = await get<unknown>(`${PATHS.SITES_ALL}/`);
  return normalizeSiteOptions(payload, ["SiteSummary", "siteSummary"]);
}

/**
 * Site ids a page template is currently assigned to (issue #8540):
 * {@code GET /sitemanage/sitetemplates/sites/{templateId}}.
 */
export async function listPageTemplateSiteIds(
  templateId: string,
): Promise<string[]> {
  const cleanId = (templateId ?? "").trim();
  if (!cleanId) {
    throw new Error("Page template id is required");
  }
  const payload = await get<unknown>(
    `${PATHS.SITE_TEMPLATES_SITES}/${encodeURIComponent(cleanId)}`,
  );
  return normalizeSiteOptions(payload, [
    "SiteSummary",
    "SiteSummaryList",
    "siteSummary",
  ]).map((site) => site.id);
}

/**
 * Assign a page template to sites (issue #8540):
 * {@code POST /sitemanage/sitetemplates/} with one {@code assignTemplates}
 * row ({@code templateId} + current {@code name} + full replacement
 * {@code siteIds}); the server diffs against current assignments.
 */
export async function assignPageTemplateToSites(
  templateId: string,
  templateName: string,
  siteIds: readonly string[],
): Promise<PageTemplateSummary[]> {
  const cleanId = (templateId ?? "").trim();
  const cleanName = (templateName ?? "").trim();
  if (!cleanId) {
    throw new Error("Page template id is required");
  }
  if (!cleanName) {
    throw new Error("Page template name is required");
  }
  const payload = await post<unknown>(PATHS.SITE_TEMPLATES, {
    SiteTemplates: {
      assignTemplates: [
        {
          templateId: cleanId,
          name: cleanName,
          siteIds: [...siteIds],
        },
      ],
      createTemplates: [],
    },
  });
  return pageTemplateSummariesFromPayload(payload);
}

/**
 * Strip a parsed template document to export shape for import (issue
 * #8540): remove every {@code <id>} element (template id + widget
 * instance ids — the server regenerates both on save, exactly like
 * {@code PSTemplateDao.generateTemplateToExport}) and force
 * {@code <readOnly>false</readOnly>} so a base-template export imports as
 * an editable user template.
 */
function stripTemplateXmlForImport(xml: string): string {
  const doc = parseXmlDocument(xml, "Template import");
  const ids = doc.getElementsByTagName("id");
  while (ids.length > 0) {
    const el = ids[0];
    el.parentNode?.removeChild(el);
  }
  const readOnlyEls = directChildren(doc.documentElement, "readOnly");
  if (readOnlyEls.length > 0) {
    readOnlyEls[0].textContent = "false";
  } else {
    const el = doc.createElement("readOnly");
    el.textContent = "false";
    doc.documentElement.appendChild(el);
  }
  return new XMLSerializer().serializeToString(doc);
}

/** Client-side page-template XML export payload (issue #9246). */
export interface PageTemplateXmlExport {
  xml: string;
  filename: string;
}

/**
 * Safe download filename for a page-template export (issue #9246): control
 * chars, quotes, and path separators or wildcards in the template name become
 * underscores, leading/trailing dots are dropped, and the result always ends
 * in {@code .xml}. This is a browser download basename, never a filesystem
 * path join.
 */
export function pageTemplateXmlFilename(name: string | null | undefined): string {
  const raw = name == null ? "" : String(name).trim();
  let base = "";
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charAt(i);
    const code = raw.charCodeAt(i);
    if (
      code <= 31 ||
      code === 127 ||
      c === '"' ||
      c === "<" ||
      c === ">" ||
      c === ":" ||
      c === "/" ||
      c === "\\" ||
      c === "|" ||
      c === "?" ||
      c === "*"
    ) {
      base += "_";
    } else {
      base += c;
    }
  }
  base = base
    .trim()
    .replace(/^\.+/, "")
    .replace(/[. ]+$/, "")
    .trim();
  if (!base) {
    base = "page-template";
  }
  if (base.length > 200) {
    base = base.slice(0, 200).replace(/[. ]+$/, "");
    if (!base) {
      base = "page-template";
    }
  }
  if (!base.toLowerCase().endsWith(".xml")) {
    base += ".xml";
  }
  return base;
}

/**
 * Build the downloadable XML export for a page template (issue #9246):
 * serialize the layout with {@link serializePageTemplateXml} and re-parse the
 * result so a broken export fails here instead of producing a file that
 * {@link importPageTemplateXml} would reject.
 */
export function exportPageTemplateXml(
  layout: PageTemplateLayout,
): PageTemplateXmlExport {
  const xml = serializePageTemplateXml(layout);
  parsePageTemplateXml(xml);
  const named = layout.name && layout.name.trim() ? layout.name : layout.label;
  return { xml, filename: pageTemplateXmlFilename(named) };
}

/**
 * Trigger a browser download of the page-template XML export (issue #9246).
 * Returns the sanitized filename used for the download.
 */
export function downloadPageTemplateXml(layout: PageTemplateLayout): string {
  const { xml, filename } = exportPageTemplateXml(layout);
  if (typeof document === "undefined") {
    return filename;
  }
  const blob = new Blob([xml], { type: "application/xml" });
  let href = `data:application/xml;charset=utf-8,${encodeURIComponent(xml)}`;
  let objectUrl: string | null = null;
  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    objectUrl = URL.createObjectURL(blob);
    href = objectUrl;
  }
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (objectUrl && typeof URL.revokeObjectURL === "function") {
    const toRevoke = objectUrl;
    globalThis.setTimeout(() => {
      URL.revokeObjectURL(toRevoke);
    }, 1000);
  }
  return filename;
}

/**
 * Import a CM1 page-template XML file for a site (issue #8540).
 *
 * <p>The legacy multipart servlet ({@code /pagemanagement/template/import/*})
 * maps to a stub in this build ("actual import/export logic is not compiled
 * in"), so import reuses the compiled contracts instead: validate the file
 * client-side, strip it to export shape (no ids), {@code POST} it to the
 * site-filed save endpoint ({@code /template/site/{siteId}}), which creates
 * the template directly in the site's Templates folder.</p>
 */
export async function importPageTemplateXml(
  siteId: string,
  file: File,
): Promise<string> {
  const cleanSiteId = (siteId ?? "").trim();
  if (!cleanSiteId) {
    throw new Error("Import site is required");
  }
  const xml = new TextDecoder("utf-8").decode(await file.arrayBuffer());
  // Throws "invalid XML" / root errors for non-template files.
  parsePageTemplateXml(xml);
  const payload = await postText<unknown>(
    `${PATHS.PAGE_TEMPLATE_SAVE_FOR_SITE}/${encodeURIComponent(cleanSiteId)}`,
    stripTemplateXmlForImport(xml),
    {
      "Content-Type": "application/xml",
      Accept: "application/xml",
    },
  );
  if (typeof payload !== "string" || !payload.trimStart().startsWith("<")) {
    throw new Error("Page template import did not return XML");
  }
  const imported = parsePageTemplateXml(payload);
  if (!imported.name) {
    throw new Error("Page template import did not return a template");
  }
  // The save XML omits <id> (same quirk as load — see
  // loadPageTemplateLayout), so confirm the filed import by its unique
  // name in the summary list (the site save files it under the site).
  const summaries = await listPageTemplates();
  const created = summaries.find((summary) => summary.name === imported.name);
  if (!created) {
    throw new Error("Imported page template was not found in the template list");
  }
  return created.name;
}
