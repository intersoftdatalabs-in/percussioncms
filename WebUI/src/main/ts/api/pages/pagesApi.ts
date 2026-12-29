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
 * #8967, gap G3; scoped author contract #9030 / #9052).
 *
 * <p>Layout/Style panels use the author-authorized scoped operations
 * ({@code GET}/{@code PUT /pages/{id}/layout-style-overrides}): {@code
 * PageAdaptor} authorizes page edit assignment (assignee/admin) and
 * checkout ownership, merges only {@code body} regions and {@code head}
 * into the current page document server-side, and re-enforces locked
 * template regions. The full-page {@code GET /pages/{id}} and {@code
 * PUT /pages/by-path/{pagepath}} remain administrator-only and are never
 * called by the panels.</p>
 *
 * <p>Wire types mirror {@code rest/pages/{PageLayoutStyleOverrides,Region,
 * Widget}.java}: Jackson emits camel-case keys; capitalized variants are
 * accepted on read so older payloads unwrap identically (peer:
 * {@code slotRelationshipApi}). Other page metadata (name, folder,
 * template, SEO, calendar, workflow) is server-owned and never sent by
 * this client.</p>
 */

import { get, post, put } from "../client";
import { PATHS } from "../paths";

/** One key/value widget property row ({@code WidgetProperty} wire, #9488). */
export interface PageWidgetPropertyWire {
  name: string;
  /** JSON-encoded property value — the same text shape the template layout editor edits. */
  valueJson: string;
}

/** One widget inside a page region ({@code Widget} wire). */
export interface PageWidgetWire {
  id?: string;
  name?: string;
  type?: string;
  scope?: string;
  editable?: boolean;
  /** Widget instance description (#9488); absent reads as "". */
  description?: string;
  /** Key/value widget properties (#9488); absent reads as no rows. */
  properties?: PageWidgetPropertyWire[];
  /** Key/value CSS properties (#9488); absent reads as no rows. */
  cssProperties?: PageWidgetPropertyWire[];
  /** Preserved verbatim (asset, ...) so save round-trips untouched fields. */
  [key: string]: unknown;
}

/** One page region ({@code Region} wire). {@code editable=false} = locked template region. */
export interface PageRegionWire {
  name: string;
  type?: string;
  editable?: boolean;
  /** Merged region CSS class (#9488); absent reads as "". */
  cssClass?: string;
  widgets: PageWidgetWire[];
  [key: string]: unknown;
}

/**
 * Author-authorized page layout/style override payload
 * ({@code PageLayoutStyleOverrides} wire) returned by
 * {@code GET/PUT /pages/{id}/layout-style-overrides}.
 */
export interface PageLayoutStyleOverridesWire {
  id?: string;
  name?: string;
  siteName?: string;
  folderPath?: string;
  templateName?: string;
  /** Page regions (same {@code Region} shape as {@code Page.body}); {@code editable=false} = locked. */
  body: PageRegionWire[];
  /** Page head content (same value as {@code Page.code.head}); normalized to "" when absent. */
  head: string;
}

/**
 * Scoped override save body ({@code PUT /pages/{id}/layout-style-overrides}).
 * Omit {@code body} to leave regions unchanged and omit {@code head} to
 * leave head content unchanged; an empty {@code head} clears it.
 */
export interface PageLayoutStyleOverridesUpdateWire {
  body?: PageRegionWire[];
  head?: string;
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

/**
 * Normalize one widget property list (#9488): canonical rows ({@code
 * {name, valueJson}}) pass through, capitalized variants unwrap, and a
 * plain map shape ({@code {key: value}}) converts to rows with
 * JSON-encoded values — tolerant like the rest of this unwrapper.
 */
function unwrapWidgetPropertyRows(value: unknown): PageWidgetPropertyWire[] | undefined {
  if (Array.isArray(value)) {
    const rows: PageWidgetPropertyWire[] = [];
    for (const entry of value) {
      const row = asRecord(entry);
      if (row == null) {
        continue;
      }
      const name = String(row.name ?? row.Name ?? "");
      const raw = row.valueJson ?? row.ValueJson ?? row.value ?? row.Value;
      rows.push({
        name,
        valueJson:
          typeof raw === "string" ? raw : (JSON.stringify(raw ?? null) ?? "null"),
      });
    }
    return rows.length > 0 ? rows : undefined;
  }
  const map = asRecord(value);
  if (map != null) {
    const rows = Object.entries(map).map(([name, entry]) => ({
      name,
      valueJson:
        typeof entry === "string"
          ? (JSON.stringify(entry) ?? "null")
          : (JSON.stringify(entry ?? null) ?? "null"),
    }));
    return rows.length > 0 ? rows : undefined;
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
  const description = optionalText(inner.description ?? inner.Description);
  const properties = unwrapWidgetPropertyRows(inner.properties ?? inner.Properties);
  const cssProperties = unwrapWidgetPropertyRows(
    inner.cssProperties ?? inner.CssProperties,
  );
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
  delete widget.description;
  delete widget.Description;
  delete widget.properties;
  delete widget.Properties;
  delete widget.cssProperties;
  delete widget.CssProperties;
  return {
    ...(id ? { id } : {}),
    ...(name ? { name } : {}),
    ...(type ? { type } : {}),
    ...(scope ? { scope } : {}),
    ...(editable !== undefined ? { editable } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(properties !== undefined ? { properties } : {}),
    ...(cssProperties !== undefined ? { cssProperties } : {}),
    ...widget,
  };
}

/** Unwrap one region wire row, preserving fields the editor does not model. */
export function unwrapPageRegion(payload: unknown): PageRegionWire {
  const inner = unwrapInner(payload, ["Region", "region"]);
  const preserved: Record<string, unknown> = { ...inner };
  const type = optionalText(inner.type ?? inner.Type);
  const editable = optionalBoolean(inner.editable ?? inner.Editable);
  const cssClass = optionalText(inner.cssClass ?? inner.CssClass);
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
    "cssClass",
    "CssClass",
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
    ...(cssClass !== undefined ? { cssClass } : {}),
    widgets,
  };
}

/**
 * Unwrap a {@code PageLayoutStyleOverrides} payload (wrapper-tolerant,
 * capitalized-variant tolerant). Missing regions default to an empty
 * list and missing/null head to "".
 */
export function unwrapPageLayoutStyleOverrides(
  payload: unknown,
): PageLayoutStyleOverridesWire {
  const inner = unwrapInner(payload, [
    "PageLayoutStyleOverrides",
    "pageLayoutStyleOverrides",
  ]);
  const rawBody = inner.body ?? inner.Body;
  const rawHead = inner.head ?? inner.Head;
  const overrides: PageLayoutStyleOverridesWire = {
    body: Array.isArray(rawBody) ? rawBody.map((row) => unwrapPageRegion(row)) : [],
    head: typeof rawHead === "string" ? rawHead : "",
  };
  const id = optionalText(inner.id ?? inner.Id);
  const name = optionalText(inner.name ?? inner.Name);
  const siteName = optionalText(inner.siteName ?? inner.SiteName);
  const folderPath = optionalText(inner.folderPath ?? inner.FolderPath);
  const templateName = optionalText(inner.templateName ?? inner.TemplateName);
  if (id) {
    overrides.id = id;
  }
  if (name) {
    overrides.name = name;
  }
  if (siteName) {
    overrides.siteName = siteName;
  }
  if (folderPath) {
    overrides.folderPath = folderPath;
  }
  if (templateName) {
    overrides.templateName = templateName;
  }
  return overrides;
}

function layoutStyleOverridesPath(id: number | string): string {
  return `${PATHS.PAGES}/${encodeURIComponent(String(id))}/layout-style-overrides`;
}

/** GET /pages/{id}/layout-style-overrides — author-authorized regions + head. */
export async function fetchPageLayoutStyleOverrides(
  id: number | string,
): Promise<PageLayoutStyleOverridesWire> {
  const res = await get<unknown>(layoutStyleOverridesPath(id));
  return unwrapPageLayoutStyleOverrides(res);
}

/**
 * PUT /pages/{id}/layout-style-overrides with only the submitted regions
 * and/or head. The server preserves every other page field, re-enforces
 * locked template regions, and returns the saved override document.
 */
export async function savePageLayoutStyleOverrides(
  id: number | string,
  overrides: PageLayoutStyleOverridesUpdateWire,
): Promise<PageLayoutStyleOverridesWire> {
  const payload: PageLayoutStyleOverridesUpdateWire = {
    ...(overrides.body !== undefined ? { body: overrides.body } : {}),
    ...(overrides.head !== undefined ? { head: overrides.head } : {}),
  };
  // The CXF/Jackson stack on /rest/pages binds @XmlRootElement DTOs by root
  // name (WRAP/UNWRAP_ROOT_VALUE): a flat body is rejected live with a JAXB
  // "unexpected element" 400 (#9099 live-cell proof). Wrap like
  // itemCreateApi's ItemCreateRequest envelope.
  const res = await put<unknown>(layoutStyleOverridesPath(id), {
    PageLayoutStyleOverrides: payload,
  });
  return unwrapPageLayoutStyleOverrides(res);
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

/**
 * POST promote: copy the widget local asset to the requested shared name/folder.
 *
 * <p>Body is root-wrapped ({@code WidgetAssetPromoteRequest}) for the same
 * CXF/JAXB reason as {@link savePageLayoutStyleOverrides} (#9099).</p>
 */
export async function promotePageWidgetAsset(
  pageId: number | string,
  widgetId: number | string,
  request: WidgetAssetPromoteRequestWire,
): Promise<WidgetAssetScopeChangeWire> {
  const res = await post<unknown>(`${widgetAssetPath(pageId, widgetId)}/promote`, {
    WidgetAssetPromoteRequest: request,
  });
  return unwrapWidgetAssetScopeChange(res);
}

/**
 * POST detach: copy the widget shared asset to a new local asset for this widget only.
 *
 * <p>Body is root-wrapped ({@code WidgetAssetDetachRequest}); see
 * {@link promotePageWidgetAsset} (#9099).</p>
 */
export async function detachPageWidgetAsset(
  pageId: number | string,
  widgetId: number | string,
  widgetType: string,
): Promise<WidgetAssetScopeChangeWire> {
  const res = await post<unknown>(`${widgetAssetPath(pageId, widgetId)}/detach`, {
    WidgetAssetDetachRequest: { widgetType },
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
