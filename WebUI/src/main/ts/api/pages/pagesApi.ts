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
 * Public Pages REST client ({@code PagesResource}, spec 998 T014–T015 /
 * #8967, gap G3).
 *
 * <p>The full-page {@code PUT /pages/by-path/{pagepath}} is the existing
 * contract for page-level layout overrides: {@code PageAdaptor
 * .updateRegionInfo} persists widget changes only in page-owned or
 * template-empty regions and ignores locked template regions, and
 * {@code Page.code.head} carries page-level head content (where the
 * page CSS override style block lives). No dedicated scoped operation
 * exists; this client round-trips the whole {@code Page} document that
 * {@code GET /pages/{id}} returned, with only the edited regions / head
 * changed by the caller.</p>
 *
 * <p>Wire types mirror {@code rest/pages/{Page,Region,Widget,CodeInfo}
 * .java}: Jackson emits camel-case keys; capitalized variants are
 * accepted on read so older payloads unwrap identically (peer:
 * {@code slotRelationshipApi}). Fields the visual editor does not edit
 * (seo, calendar, workflow, widget assets) are carried through verbatim
 * on save via the preserved unknown fields of the unwrapped page.</p>
 */

import { get, post, put } from "../client";
import { PATHS } from "../paths";

/** One widget inside a page region ({@code Widget} wire). */
export interface PageWidgetWire {
  id?: string;
  name?: string;
  type?: string;
  scope?: string;
  editable?: boolean;
  /** Preserved verbatim (asset, ...) so save round-trips untouched fields. */
  [key: string]: unknown;
}

/** One page region ({@code Region} wire). {@code editable=false} = locked template region. */
export interface PageRegionWire {
  name: string;
  type?: string;
  editable?: boolean;
  widgets: PageWidgetWire[];
  [key: string]: unknown;
}

/** Page head/body code ({@code CodeInfo} wire). */
export interface PageCodeWire {
  head?: string;
  afterStart?: string;
  beforeClose?: string;
  [key: string]: unknown;
}

/** Full page document ({@code Page} wire) as returned by {@code GET /pages/{id}}. */
export interface PageWire {
  id?: string;
  name?: string;
  siteName?: string;
  folderPath?: string;
  displayName?: string;
  templateName?: string;
  code?: PageCodeWire;
  body?: PageRegionWire[];
  /** Preserved verbatim (seo, calendar, workflow, ...) for lossless save. */
  [key: string]: unknown;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function unwrapInner(payload: unknown, wrapKeys: string[]): Record<string, unknown> {
  const root = asRecord(payload);
  if (!root) {
    return {};
  }
  for (const key of wrapKeys) {
    const inner = asRecord(root[key]);
    if (inner) {
      return inner;
    }
  }
  return root;
}

function optionalText(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function optionalBoolean(value: unknown): boolean | undefined {
  if (typeof value === "boolean") {
    return value;
  }
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  return undefined;
}

/** Unwrap one widget wire row, preserving fields the editor does not model. */
export function unwrapPageWidget(payload: unknown): PageWidgetWire {
  const inner = unwrapInner(payload, ["Widget", "widget"]);
  const widget: PageWidgetWire = { ...inner };
  const id = optionalText(inner.id ?? inner.Id);
  const name = optionalText(inner.name ?? inner.Name);
  const type = optionalText(inner.type ?? inner.Type);
  const scope = optionalText(inner.scope ?? inner.Scope);
  const editable = optionalBoolean(inner.editable ?? inner.Editable);
  delete widget.id;
  delete widget.Id;
  delete widget.name;
  delete widget.Name;
  delete widget.type;
  delete widget.Type;
  delete widget.scope;
  delete widget.Scope;
  delete widget.editable;
  delete widget.Editable;
  return {
    ...(id ? { id } : {}),
    ...(name ? { name } : {}),
    ...(type ? { type } : {}),
    ...(scope ? { scope } : {}),
    ...(editable !== undefined ? { editable } : {}),
    ...widget,
  };
}

/** Unwrap one region wire row, preserving fields the editor does not model. */
export function unwrapPageRegion(payload: unknown): PageRegionWire {
  const inner = unwrapInner(payload, ["Region", "region"]);
  const preserved: Record<string, unknown> = { ...inner };
  const type = optionalText(inner.type ?? inner.Type);
  const editable = optionalBoolean(inner.editable ?? inner.Editable);
  const rawWidgets = inner.widgets ?? inner.Widgets;
  const widgets = Array.isArray(rawWidgets)
    ? rawWidgets.map((row) => unwrapPageWidget(row))
    : [];
  for (const key of [
    "name",
    "Name",
    "type",
    "Type",
    "editable",
    "Editable",
    "widgets",
    "Widgets",
  ]) {
    delete preserved[key];
  }
  return {
    ...preserved,
    name: String(inner.name ?? inner.Name ?? ""),
    ...(type ? { type } : {}),
    ...(editable !== undefined ? { editable } : {}),
    widgets,
  };
}

/** Unwrap a {@code Page} payload (wrapper-tolerant, capitalized-variant tolerant). */
export function unwrapPage(payload: unknown): PageWire {
  const inner = unwrapInner(payload, ["Page", "page"]);
  const page: PageWire = { ...inner };
  const codeRaw = asRecord(inner.code ?? inner.Code);
  const bodyRaw = inner.body ?? inner.Body;
  delete page.code;
  delete page.Code;
  delete page.body;
  delete page.Body;
  for (const key of ["Id", "Name", "SiteName", "FolderPath", "DisplayName", "TemplateName"]) {
    delete page[key];
  }
  const code: PageCodeWire | undefined = codeRaw
    ? {
        ...codeRaw,
        head: String(codeRaw.head ?? codeRaw.Head ?? ""),
        afterStart: String(codeRaw.afterStart ?? codeRaw.AfterStart ?? ""),
        beforeClose: String(codeRaw.beforeClose ?? codeRaw.BeforeClose ?? ""),
      }
    : undefined;
  // Normalized keys win over preserved duplicates for the modeled fields;
  // absent values stay absent instead of clobbering a preserved variant.
  const normalized: PageWire = {};
  const modeled: Record<keyof PageWire, unknown> = {
    id: optionalText(inner.id ?? inner.Id),
    name: optionalText(inner.name ?? inner.Name),
    siteName: optionalText(inner.siteName ?? inner.SiteName),
    folderPath: optionalText(inner.folderPath ?? inner.FolderPath),
    displayName: optionalText(inner.displayName ?? inner.DisplayName),
    templateName: optionalText(inner.templateName ?? inner.TemplateName),
    code: undefined,
    body: undefined,
  };
  for (const [key, value] of Object.entries(modeled)) {
    if (value !== undefined) {
      normalized[key] = value;
    }
  }
  return {
    ...page,
    ...normalized,
    ...(code ? { code } : {}),
    body: Array.isArray(bodyRaw) ? bodyRaw.map((row) => unwrapPageRegion(row)) : [],
  };
}

/**
 * Save path for {@code PUT /pages/by-path/{pagepath}}: site, folder
 * segments, then page name, each percent-encoded (URL path form — never
 * an OS filesystem join). Returns {@code null} when the page carries no
 * usable site/name identity instead of saving to a wrong path.
 */
export function pagePathForSave(page: PageWire): string | null {
  const site = (page.siteName ?? "").trim();
  const name = (page.name ?? "").trim();
  if (!site || !name) {
    return null;
  }
  const folder = (page.folderPath ?? "")
    .split("/")
    .map((segment) => segment.trim())
    .filter(Boolean);
  const segments = [site, ...folder, name];
  return segments.map((segment) => encodeURIComponent(segment)).join("/");
}

/** GET /pages/{id} — full page document including region editability flags. */
export async function fetchPageById(id: number | string): Promise<PageWire> {
  const res = await get<unknown>(`${PATHS.PAGES}/${encodeURIComponent(String(id))}`);
  return unwrapPage(res);
}

/**
 * PUT /pages/by-path/{pagepath} with the full page document. The caller
 * supplies a page previously loaded via {@link fetchPageById} (or a
 * by-path GET) with only the intended edits applied, so untouched
 * regions — locked template regions included — round-trip unchanged;
 * the server additionally ignores widget edits in locked regions.
 */
export async function savePageByPath(page: PageWire): Promise<PageWire> {
  const path = pagePathForSave(page);
  if (path == null) {
    throw new Error("Page has no site/name identity to save by path");
  }
  const res = await put<unknown>(`${PATHS.PAGES}/by-path/${path}`, page);
  return unwrapPage(res);
}

/**
 * Widget asset scope-change client (spec 998 Phase 4 / #8969, gaps G1/G2/G6).
 *
 * <p>Promote/detach/usage are scoped author-authorized operations on one widget of one page
 * ({@code PagesResource} {@code {id}/widgets/{widgetId}/asset/...}): the caller supplies the
 * page and widget ids plus the widget definition type; authorization (page edit assignment +
 * checkout conflict) is enforced server-side, mirroring the layout/style override contract.
 * Wire types mirror {@code rest/pages/{WidgetAssetPromoteRequest,WidgetAssetScopeChange,
 * WidgetAssetUsage}.java} (wrapper- and capitalized-variant tolerant on read, like the page
 * unwrappers above).
 */

/** Request body for promoting a widget local asset to shared ({@code WidgetAssetPromoteRequest}). */
export interface WidgetAssetPromoteRequestWire {
  widgetType: string;
  name: string;
  /** CMS logical folder path without a leading slash, e.g. {@code Assets/mysite/shared}. */
  folderPath: string;
}

/** Resulting widget asset after promote/detach ({@code WidgetAssetScopeChange}). */
export interface WidgetAssetScopeChangeWire {
  assetId?: string;
  name?: string;
  folderPath?: string;
  type?: string;
  scope?: string;
}

/** Cross-page usage/impact of a widget asset ({@code WidgetAssetUsage}). */
export interface WidgetAssetUsageWire {
  assetId?: string;
  name?: string;
  folderPath?: string;
  scope?: string;
  usageCount?: number;
  referencingPages: string[];
  referencingTemplates: string[];
}

function optionalNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return undefined;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((row): row is string => typeof row === "string" && row.length > 0)
    : [];
}

/** Unwrap a {@code WidgetAssetScopeChange} payload (wrapper/case tolerant). */
export function unwrapWidgetAssetScopeChange(payload: unknown): WidgetAssetScopeChangeWire {
  const inner = unwrapInner(payload, ["WidgetAssetScopeChange", "widgetAssetScopeChange"]);
  return {
    assetId: optionalText(inner.assetId ?? inner.AssetId),
    name: optionalText(inner.name ?? inner.Name),
    folderPath: optionalText(inner.folderPath ?? inner.FolderPath),
    type: optionalText(inner.type ?? inner.Type),
    scope: optionalText(inner.scope ?? inner.Scope),
  };
}

/** Unwrap a {@code WidgetAssetUsage} payload (wrapper/case tolerant). */
export function unwrapWidgetAssetUsage(payload: unknown): WidgetAssetUsageWire {
  const inner = unwrapInner(payload, ["WidgetAssetUsage", "widgetAssetUsage"]);
  return {
    assetId: optionalText(inner.assetId ?? inner.AssetId),
    name: optionalText(inner.name ?? inner.Name),
    folderPath: optionalText(inner.folderPath ?? inner.FolderPath),
    scope: optionalText(inner.scope ?? inner.Scope),
    usageCount: optionalNumber(inner.usageCount ?? inner.UsageCount),
    referencingPages: stringList(inner.referencingPages ?? inner.ReferencingPages),
    referencingTemplates: stringList(
      inner.referencingTemplates ?? inner.ReferencingTemplates,
    ),
  };
}

function widgetAssetPath(pageId: number | string, widgetId: number | string): string {
  return `${PATHS.PAGES}/${encodeURIComponent(String(pageId))}/widgets/${encodeURIComponent(String(widgetId))}/asset`;
}

/** POST promote: copy the widget local asset to the requested shared name/folder. */
export async function promotePageWidgetAsset(
  pageId: number | string,
  widgetId: number | string,
  request: WidgetAssetPromoteRequestWire,
): Promise<WidgetAssetScopeChangeWire> {
  const res = await post<unknown>(`${widgetAssetPath(pageId, widgetId)}/promote`, request);
  return unwrapWidgetAssetScopeChange(res);
}

/** POST detach: copy the widget shared asset to a new local asset for this widget only. */
export async function detachPageWidgetAsset(
  pageId: number | string,
  widgetId: number | string,
  widgetType: string,
): Promise<WidgetAssetScopeChangeWire> {
  const res = await post<unknown>(`${widgetAssetPath(pageId, widgetId)}/detach`, {
    widgetType,
  });
  return unwrapWidgetAssetScopeChange(res);
}

/** GET usage: referencing pages/templates for the widget asset (impact drawer data). */
export async function fetchPageWidgetAssetUsage(
  pageId: number | string,
  widgetId: number | string,
): Promise<WidgetAssetUsageWire> {
  const res = await get<unknown>(`${widgetAssetPath(pageId, widgetId)}/usage`);
  return unwrapWidgetAssetUsage(res);
}
