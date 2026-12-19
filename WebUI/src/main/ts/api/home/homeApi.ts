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

import { del, get, post, put } from "../client";
import type { ApiError } from "../client";
import { PATHS } from "../paths";
import { findItemByPath } from "../contentExplorer/pathApi";
import { searchExtended } from "../contentExplorer/searchApi";
import type { PSSearchCriteria } from "../contentExplorer/types";
import type {
  AssetTypeSummary,
  BlogBaseTemplatesRequest,
  BlogSummary,
  BlogTemplateEligibility,
  ContentListItem,
  CreatePageRequest,
  FolderChild,
  SiteSummary,
  TemplateSummary,
} from "./types";
import {
  joinFolderAndName,
  normalizeCmsPath,
  repositoryFolderFromPathItem,
  siteRootFolderFromSummary,
  toRepositoryCmsPath,
} from "../../home/create/filenameUtils";

/** Recent content items (type typically {@code item}). */
export async function fetchRecentItems(
  type = "item",
  site?: string,
): Promise<ContentListItem[]> {
  let url = `${PATHS.RECENT_ROOT}${encodeURIComponent(type)}`;
  if (site) {
    url += `/${encodeURIComponent(site)}`;
  }
  const data = await get<unknown>(url);
  return normalizeList(data).map(normalizeContentItem);
}

/**
 * Server-tracked recent page templates for a site
 * ({@code GET /recentmanagement/recent/template/{siteName}}, #8543).
 * Backs the PageWizard Recent-vs-All toggle; the generic
 * {@code fetchRecentItems("item", site)} form has no server route.
 */
export async function fetchRecentTemplates(
  site: string,
): Promise<TemplateSummary[]> {
  const data = await get<unknown>(
    `${PATHS.RECENT_ROOT}template/${encodeURIComponent(site)}`,
  );
  return unwrapTemplateSummaries(data);
}

/**
 * Server-tracked recent site folders for a site
 * ({@code GET /recentmanagement/recent/site-folder/{siteName}}, #8543).
 */
export async function fetchRecentSiteFolderPaths(
  site: string,
): Promise<string[]> {
  const data = await get<unknown>(
    `${PATHS.RECENT_ROOT}site-folder/${encodeURIComponent(site)}`,
  );
  return normalizeList(data)
    .map((row) => normalizeContentItem(row).path)
    .filter((p): p is string => Boolean(p));
}

/**
 * Server-tracked recent asset folders
 * ({@code GET /recentmanagement/recent/asset-folder}, #8543).
 */
export async function fetchRecentAssetFolderPaths(): Promise<string[]> {
  const data = await get<unknown>(`${PATHS.RECENT_ROOT}asset-folder`);
  return normalizeList(data)
    .map((row) => normalizeContentItem(row).path)
    .filter((p): p is string => Boolean(p));
}

/**
 * Server-tracked recent asset types
 * ({@code GET /recentmanagement/recent/asset-type}, #8543).
 */
export async function fetchRecentAssetTypes(): Promise<AssetTypeSummary[]> {
  const data = await get<unknown>(`${PATHS.RECENT_ROOT}asset-type`);
  return unwrapWidgetContentTypes(data);
}

function unwrapWidgetContentTypes(data: unknown): AssetTypeSummary[] {
  let list: unknown[] = [];
  if (data && typeof data === "object" && "WidgetContentType" in data) {
    const w = (data as { WidgetContentType: unknown }).WidgetContentType;
    list = Array.isArray(w) ? w : w ? [w] : [];
  } else if (Array.isArray(data)) {
    list = data;
  }
  return list.map(mapAssetType).filter((t) => Boolean(t.id));
}

/**
 * Bookmarked content (classic CUI "My Bookmarks" via getMyContent).
 */
export async function fetchMyContent(): Promise<ContentListItem[]> {
  const data = await get<unknown>(PATHS.MY_CONTENT);
  return normalizeList(data).map(normalizeContentItem);
}

/**
 * Add a page to the current user's favorites (classic addToMyPages / My Bookmarks).
 *
 * @param pageId - string page guid (same id shape as editor / mycontent rows)
 */
export async function addToMyPages(pageId: string): Promise<void> {
  const id = String(pageId ?? "").trim();
  if (!id) {
    throw new Error("pageId is required");
  }
  await put(`${PATHS.ADD_TO_MYPAGES}/${encodeURIComponent(id)}`);
}

/**
 * Remove a page from the current user's favorites (classic removeFromMyPages).
 *
 * @param pageId - string page guid
 */
export async function removeFromMyPages(pageId: string): Promise<void> {
  const id = String(pageId ?? "").trim();
  if (!id) {
    throw new Error("pageId is required");
  }
  await del(`${PATHS.REMOVE_FROM_MYPAGES}/${encodeURIComponent(id)}`);
}

/**
 * Whether the page is in the current user's favorites (internal isMyPage).
 * Expects a JSON boolean (or stringified true/false from the wire parser).
 */
export async function isMyPage(pageId: string): Promise<boolean> {
  const id = String(pageId ?? "").trim();
  if (!id) {
    return false;
  }
  const data = await get<unknown>(
    `${PATHS.IS_MY_PAGE}/${encodeURIComponent(id)}`,
  );
  if (typeof data === "boolean") {
    return data;
  }
  if (typeof data === "string") {
    return data.trim().toLowerCase() === "true";
  }
  return Boolean(data);
}

/**
 * Stable id for bookmark operations from a list row.
 * Prefers {@code id}, then {@code contentId}.
 */
export function contentItemId(item: ContentListItem): string | null {
  if (item.id != null && String(item.id).trim()) {
    return String(item.id).trim();
  }
  const raw = item as ContentListItem & { contentId?: unknown };
  if (raw.contentId != null && String(raw.contentId).trim()) {
    return String(raw.contentId).trim();
  }
  return null;
}

/**
 * True when the row looks like a bookmarkable page (has id, not a folder).
 * Classic My Pages only supports pages.
 */
export function isBookmarkableItem(item: ContentListItem): boolean {
  if (!contentItemId(item)) {
    return false;
  }
  if (item.folder === true) {
    return false;
  }
  const type = item.type != null ? String(item.type).toLowerCase() : "";
  if (type === "folder" || type === "site") {
    return false;
  }
  return true;
}

/**
 * Map a sitemanage {@code SiteSummary} row, including repository
 * {@code folderPath} when Jackson sends {@code folderPath} or
 * {@code folderPaths[0]}.
 */
export function mapSiteSummary(raw: unknown): SiteSummary | null {
  const o = asRecord(raw);
  if (!o) {
    return null;
  }
  const name = firstNonBlank(o, "name", "Name");
  if (!name) {
    return null;
  }
  let folderPath = firstNonBlank(o, "folderPath", "FolderPath");
  if (!folderPath) {
    const paths = o.folderPaths ?? o.FolderPaths;
    if (Array.isArray(paths)) {
      const first = paths.find((p) => p != null && String(p).trim());
      if (first != null) {
        folderPath = String(first).trim();
      }
    }
  }
  const id = o.id ?? o.Id;
  const siteId = o.siteId ?? o.SiteId ?? id;
  const summary: SiteSummary = { name };
  if (id != null && String(id).trim()) {
    summary.id = id as string | number;
  }
  if (siteId != null && String(siteId).trim()) {
    summary.siteId = siteId as string | number;
  }
  if (folderPath) {
    summary.folderPath = normalizeCmsPath(folderPath);
  }
  return summary;
}

function mapSiteSummaryList(list: unknown[]): SiteSummary[] {
  return list
    .map(mapSiteSummary)
    .filter((s): s is SiteSummary => s != null);
}

/** All sites for Library root. */
export async function fetchSites(): Promise<SiteSummary[]> {
  const data = await get<unknown>(`${PATHS.SITES_ALL}/`);
  if (data && typeof data === "object" && "SiteSummary" in data) {
    const list = (data as { SiteSummary: unknown }).SiteSummary;
    if (Array.isArray(list)) {
      return mapSiteSummaryList(list);
    }
    if (list && typeof list === "object") {
      return mapSiteSummaryList([list]);
    }
  }
  if (Array.isArray(data)) {
    return mapSiteSummaryList(data);
  }
  return [];
}

/**
 * Repository site-root folder for Home Create Page.
 *
 * <p>Classic CUI calls {@code perc_pathmanager.get_folder_path} so create
 * posts {@code PathItem.folderPath} ({@code //Sites/CorporateInvestments}),
 * not the finder SITENAME ({@code /Sites/Corporate_Investments}). Prefer the
 * site summary folder, then pathmanagement item lookup, then
 * {@code /Sites/{name}}.</p>
 */
export async function resolveSiteRootFolderPath(
  site: SiteSummary | string,
): Promise<string> {
  const name =
    typeof site === "string" ? site.trim() : String(site?.name ?? "").trim();
  const fallback = siteRootFolderFromSummary(site);
  const finder = name ? `/Sites/${name}` : fallback;
  if (!finder) {
    return fallback;
  }
  try {
    const item = await findItemByPath(finder);
    return repositoryFolderFromPathItem(item, fallback || finder);
  } catch {
    return normalizeCmsPath(fallback || finder);
  }
}

/** Folder children under a CMS path. */
export async function fetchFolderChildren(
  path: string,
): Promise<FolderChild[]> {
  const normalized = normalizeCmsPath(path);
  const data = await get<unknown>(
    `${PATHS.PATH_FOLDER}${encodeURI(normalized)}`,
  );
  return normalizeList(data).map(normalizeContentItem) as FolderChild[];
}

/**
 * Jackson list-wrapper keys used by sitemanage {@code PSTemplateSummaryList}
 * and rest {@code TemplateSummaryList}.
 */
const TEMPLATE_LIST_KEYS = [
  "TemplateSummary",
  "templateSummary",
  "TemplateSummaryList",
  "templateSummaryList",
  "Template",
  "templates",
  "entries",
] as const;

/**
 * True when Jackson treated an {@code ArrayList} subclass as a bean
 * ({@code {"empty":false}}) instead of a JSON array (#3368 / #3529).
 */
function isEmptyListBean(o: Record<string, unknown>): boolean {
  if (!("empty" in o)) {
    return false;
  }
  const hasId = o.id != null || o.Id != null || o.templateId != null;
  const hasName =
    o.name != null ||
    o.Name != null ||
    o.label != null ||
    o.templateName != null ||
    o.templateLabel != null;
  return !hasId && !hasName;
}

function firstNonBlank(
  o: Record<string, unknown>,
  ...keys: string[]
): string | undefined {
  for (const key of keys) {
    const v = o[key];
    if (v != null && String(v).trim()) {
      return String(v).trim();
    }
  }
  return undefined;
}

/**
 * Map one site/rest template summary row. Accepts {@code id}/{@code name}
 * (sitemanage) and {@code templateId}/{@code templateName} (rest). Nested
 * {@code TemplateSummary} wraps from WRAP_ROOT_VALUE are unwrapped.
 */
export function mapTemplateSummary(raw: unknown): TemplateSummary | null {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const rec = raw as Record<string, unknown>;
  const nested = rec.TemplateSummary ?? rec.templateSummary ?? rec.Template;
  const o =
    nested && typeof nested === "object" && !Array.isArray(nested)
      ? (nested as Record<string, unknown>)
      : rec;
  if (isEmptyListBean(o)) {
    return null;
  }
  const id = firstNonBlank(o, "id", "Id", "templateId", "TemplateId");
  if (!id) {
    return null;
  }
  const name =
    firstNonBlank(
      o,
      "name",
      "Name",
      "label",
      "Label",
      "templateName",
      "templateLabel",
      "TemplateName",
    ) ?? id;
  const thumb =
    firstNonBlank(o, "imageThumbPath", "thumbPath", "imagePath") ?? undefined;
  return { id, name, thumbPath: thumb };
}

/**
 * Unwrap site-template GET payloads: Jackson {@code TemplateSummary} envelope,
 * {@code TemplateSummaryList}, raw arrays, nested wraps, and the ArrayList
 * {@code {empty:false}} bean (treated as empty). Rows without an id are
 * dropped so the Create Page dropdown is not left on a blank “Select…”.
 */
export function unwrapTemplateSummaries(data: unknown): TemplateSummary[] {
  if (data == null) {
    return [];
  }
  if (Array.isArray(data)) {
    return data
      .map(mapTemplateSummary)
      .filter((t): t is TemplateSummary => t != null);
  }
  const obj = asRecord(data);
  if (!obj) {
    return [];
  }
  if (isEmptyListBean(obj)) {
    return [];
  }
  for (const key of TEMPLATE_LIST_KEYS) {
    if (!(key in obj)) {
      continue;
    }
    const list = obj[key];
    if (Array.isArray(list)) {
      return unwrapTemplateSummaries(list);
    }
    const nested = unwrapTemplateSummaries(list);
    if (nested.length > 0) {
      return nested;
    }
    const one = mapTemplateSummary(list);
    if (one) {
      return [one];
    }
  }
  const one = mapTemplateSummary(obj);
  return one ? [one] : [];
}

/** Templates for a site (classic getTemplates). */
export async function fetchTemplatesForSite(
  siteName: string,
): Promise<TemplateSummary[]> {
  const data = await get<unknown>(
    `${PATHS.TEMPLATES_BY_SITE}/${encodeURIComponent(siteName)}`,
  );
  return unwrapTemplateSummaries(data);
}

/**
 * Base / responsive read-only template catalog
 * ({@code GET /pagemanagement/template/summary/all/readonly}).
 */
export async function fetchReadonlyTemplateSummaries(): Promise<
  TemplateSummary[]
> {
  const data = await get<unknown>(PATHS.TEMPLATES_READONLY);
  return unwrapTemplateSummaries(data);
}

/**
 * Templates for Architecture Create section: prefer the site catalog, then
 * the read-only library so operators can still pick a landing template when
 * the site has no associated templates (typical H2 sample-site seed).
 */
export async function fetchTemplatesForSectionCreate(
  siteName: string,
): Promise<TemplateSummary[]> {
  const site = siteName.trim()
    ? await fetchTemplatesForSite(siteName)
    : [];
  if (site.length > 0) {
    return site;
  }
  return fetchReadonlyTemplateSummaries();
}

/**
 * Widget definition ids for blog templates.
 * Blog List (index) → percBlogIndexPage; Blog Post → percBlogPost.
 */
export const BLOG_LIST_WIDGET_ID = "percBlogIndexPage";
export const BLOG_POST_WIDGET_ID = "percBlogPost";

/** Load full template (includes region → widget associations). */
export async function fetchTemplate(templateId: string): Promise<unknown> {
  return get<unknown>(
    `${PATHS.TEMPLATE_LOAD}/${encodeURIComponent(templateId)}`,
  );
}

/** Max walk depth for template JSON (guards pathological nesting / cycles). */
const TEMPLATE_WIDGET_WALK_MAX_DEPTH = 32;

/**
 * Collect widget definitionIds from a loaded template JSON (Template.regionTree).
 * Uses iterative DFS with a depth limit to avoid stack overflow on deep trees.
 */
export function extractTemplateWidgetDefinitionIds(raw: unknown): string[] {
  const ids = new Set<string>();
  const root =
    raw && typeof raw === "object" && "Template" in (raw as object)
      ? (raw as { Template: unknown }).Template
      : raw;

  type Frame = { node: unknown; depth: number };
  const stack: Frame[] = [];
  if (root && typeof root === "object") {
    const t = root as Record<string, unknown>;
    stack.push({ node: t.regionTree, depth: 0 });
    stack.push({ node: t.regionWidgetAssociations, depth: 0 });
    stack.push({ node: t.widgets, depth: 0 });
  } else {
    stack.push({ node: root, depth: 0 });
  }

  while (stack.length > 0) {
    const frame = stack.pop();
    if (!frame) break;
    const { node, depth } = frame;
    if (node == null || depth > TEMPLATE_WIDGET_WALK_MAX_DEPTH) continue;
    if (Array.isArray(node)) {
      for (const n of node) {
        stack.push({ node: n, depth: depth + 1 });
      }
      continue;
    }
    if (typeof node !== "object") continue;
    const o = node as Record<string, unknown>;
    if (o.definitionId != null && String(o.definitionId).trim()) {
      ids.add(String(o.definitionId).trim());
    }
    // Also check common alternate keys
    if (o.widgetDefinitionId != null && String(o.widgetDefinitionId).trim()) {
      ids.add(String(o.widgetDefinitionId).trim());
    }
    for (const v of Object.values(o)) {
      stack.push({ node: v, depth: depth + 1 });
    }
  }
  return Array.from(ids);
}

export function templateHasWidget(
  rawTemplate: unknown,
  widgetDefinitionId: string,
): boolean {
  const target = widgetDefinitionId.toLowerCase();
  return extractTemplateWidgetDefinitionIds(rawTemplate).some(
    (id) => id.toLowerCase() === target,
  );
}

/**
 * Site templates that contain the given widget definition (e.g. Blog List or Blog Post).
 * Loads each template fully — suitable for small site template catalogs.
 */
export async function fetchTemplatesWithWidget(
  siteName: string,
  widgetDefinitionId: string,
): Promise<TemplateSummary[]> {
  const summaries = await fetchTemplatesForSite(siteName);
  const out: TemplateSummary[] = [];
  for (const s of summaries) {
    if (!s.id) continue;
    try {
      const full = await fetchTemplate(s.id);
      if (templateHasWidget(full, widgetDefinitionId)) {
        out.push(s);
      }
    } catch (err: unknown) {
      // Skip templates that fail to load; log so network/500 failures are visible.
      console.warn(
        `fetchTemplatesWithWidget: failed to load template ${s.id}`,
        err,
      );
    }
  }
  return out;
}

/** Blog list (index) templates: must include Blog List widget. */
export async function fetchBlogListTemplates(
  siteName: string,
): Promise<TemplateSummary[]> {
  return fetchTemplatesWithWidget(siteName, BLOG_LIST_WIDGET_ID);
}

/** Blog post templates: must include Blog Post widget. */
export async function fetchBlogPostTemplates(
  siteName: string,
): Promise<TemplateSummary[]> {
  return fetchTemplatesWithWidget(siteName, BLOG_POST_WIDGET_ID);
}

/**
 * Provision blog base templates for a site (issue #8343, gaps G-02/G-03/G-04).
 * POSTs the {@code BlogBaseTemplates} body to sitemanage; the server clones
 * each source layout template onto the site, adds the Blog List / Blog Post
 * widget to the clone, and returns the created/reused summaries (index
 * first, post second). Sites that already have an eligible template for a
 * kind get that template back for the kind instead of a duplicate clone.
 */
export async function provisionBlogBaseTemplates(
  request: BlogBaseTemplatesRequest,
): Promise<TemplateSummary[]> {
  const data = await post<unknown>(PATHS.SITE_TEMPLATES_BLOG_BASE, {
    BlogBaseTemplates: {
      siteId: request.siteId,
      indexSourceTemplateId: request.indexSourceTemplateId,
      postSourceTemplateId: request.postSourceTemplateId,
      indexTemplateName: request.indexTemplateName ?? "",
      postTemplateName: request.postTemplateName ?? "",
    },
  });
  return unwrapTemplateSummaries(data);
}

/**
 * Blog eligibility catalog for the Design template library (issue #8343):
 * GET the sitemanage catalog (one row per user template with Blog List /
 * Blog Post widget presence, computed server-side via {@code hasWidget}).
 * System/base templates carry no pagemanagement widgets and are absent —
 * callers treat missing names as unknown, never as an error.
 */
export async function fetchBlogEligibilityCatalog(): Promise<
  BlogTemplateEligibility[]
> {
  const data = await get<unknown>(PATHS.SITE_TEMPLATES_BLOG_ELIGIBILITY);
  const rows: unknown[] = Array.isArray(data)
    ? data
    : ((data as Record<string, unknown>)?.BlogTemplateEligibilityList as unknown[] | undefined) ??
      ((data as Record<string, unknown>)?.BlogTemplateEligibility as unknown[] | undefined) ??
      ((data as Record<string, unknown>)?.ArrayList as unknown[] | undefined) ??
      [];
  const list = Array.isArray(rows) ? rows : [rows];
  return list.flatMap((raw) => {
    if (raw == null || typeof raw !== "object") return [];
    const o = raw as Record<string, unknown>;
    const name = o.templateName ?? o.name;
    if (name == null || !String(name).trim()) return [];
    return [
      {
        templateName: String(name),
        blogList: o.blogList === true || o.isBlogList === true,
        blogPost: o.blogPost === true || o.isBlogPost === true,
      },
    ];
  });
}

/**
 * Map a WidgetContentType wire row to {@link AssetTypeSummary}.
 * The widget id is the option value; itemmanagement create uses
 * {@code contentTypeName} when the server sends it.
 */
export function mapAssetType(raw: unknown): AssetTypeSummary {
  const o = (raw ?? {}) as Record<string, unknown>;
  const widgetId =
    o.widgetId != null && String(o.widgetId).trim()
      ? String(o.widgetId).trim()
      : o.id != null && String(o.id).trim()
        ? String(o.id).trim()
        : "";
  const label =
    o.widgetLabel != null
      ? String(o.widgetLabel)
      : o.label != null
        ? String(o.label)
        : undefined;
  const name =
    label ||
    (o.contentTypeName != null ? String(o.contentTypeName) : undefined) ||
    (o.name != null ? String(o.name) : undefined) ||
    widgetId;
  return {
    id: widgetId,
    name,
    label,
    contentTypeId:
      o.contentTypeId != null ? String(o.contentTypeId) : undefined,
    contentTypeName:
      o.contentTypeName != null ? String(o.contentTypeName) : undefined,
  };
}

/** Asset widget types (classic getAssetTypes). */
export async function fetchAssetTypes(
  filterDisabled = true,
): Promise<AssetTypeSummary[]> {
  let url = PATHS.ASSET_TYPES;
  if (filterDisabled) {
    url += "?filterDisabledWidgets=yes";
  }
  const data = await get<unknown>(url);
  return unwrapWidgetContentTypes(data);
}

function mapBlogSummary(
  raw: unknown,
  siteFallback?: string,
): BlogSummary {
  const o = (raw ?? {}) as Record<string, unknown>;
  const path = String(o.path ?? "");
  // Wire path is typically the blog section/page path; posts go in that folder.
  let folderPath =
    o.folderPath != null && String(o.folderPath).trim()
      ? String(o.folderPath).trim()
      : path && path.includes("/")
        ? path.substring(0, path.lastIndexOf("/"))
        : path;
  folderPath = normalizeCmsPath(folderPath);
  // Site from path /Sites/{site}/... when not provided
  let site = siteFallback;
  if (!site && folderPath.toLowerCase().startsWith("/sites/")) {
    const parts = folderPath.split("/").filter(Boolean);
    if (parts.length >= 2) {
      site = parts[1];
    }
  }
  return {
    title: String(o.title ?? o.name ?? "Blog"),
    folderPath,
    templateId: String(o.blogPostTemplateId ?? o.templateId ?? ""),
    site,
    path: path || undefined,
  };
}

/** Blogs for a site (classic getBlogsForSite). */
export async function fetchBlogsForSite(
  siteName: string,
): Promise<BlogSummary[]> {
  const data = await get<unknown>(
    `${PATHS.BLOGS_FOR_SITE}/${encodeURIComponent(siteName)}`,
  );
  let list: unknown[] = [];
  if (data && typeof data === "object" && "SiteBlogProperties" in data) {
    const b = (data as { SiteBlogProperties: unknown }).SiteBlogProperties;
    list = Array.isArray(b) ? b : b ? [b] : [];
  } else if (Array.isArray(data)) {
    list = data;
  }
  return list
    .map((raw) => mapBlogSummary(raw, siteName))
    .filter((b) => Boolean(b.templateId && b.folderPath));
}

/**
 * All blogs across sites (single call — preferred for Home Create chooser).
 */
export async function fetchAllBlogs(): Promise<BlogSummary[]> {
  const data = await get<unknown>(PATHS.ALL_BLOGS);
  let list: unknown[] = [];
  if (data && typeof data === "object" && "SiteBlogProperties" in data) {
    const b = (data as { SiteBlogProperties: unknown }).SiteBlogProperties;
    list = Array.isArray(b) ? b : b ? [b] : [];
  } else if (Array.isArray(data)) {
    list = data;
  }
  return list
    .map((raw) => mapBlogSummary(raw))
    .filter((b) => Boolean(b.templateId && b.folderPath));
}

/**
 * Ensure page/blog file names end with {@code .html} when the user did not
 * supply an extension (classic CUI page names usually include it).
 */
export function ensurePageFileName(name: string): string {
  const n = String(name ?? "").trim();
  if (!n) {
    return n;
  }
  if (/\.[a-zA-Z0-9]{1,8}$/.test(n)) {
    return n;
  }
  return `${n}.html`;
}

/**
 * Create a page via page management REST (same JSON shape as perc_page_manager).
 * folderPath should be the parent folder (classic passes path with leading slash).
 */
export async function createPage(req: CreatePageRequest): Promise<unknown> {
  // Page REST validates via contentWs.getIdByPath, which requires //Sites/...
  const folderPath = toRepositoryCmsPath(req.folderPath);
  const name = ensurePageFileName(req.name);
  const body = {
    Page: {
      name,
      title: req.title,
      templateId: req.templateId,
      linkTitle: req.linkTitle,
      folderPath,
      addToRecent: true,
    },
  };
  return post(PATHS.PAGE_CREATE, body);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

/** Page id from {@code POST /pagemanagement/page} (Jackson Page root). */
export function unwrapCreatedPageId(payload: unknown): string | null {
  const root = asRecord(payload);
  const page = asRecord(root?.Page ?? root?.page) ?? root;
  if (!page) {
    return null;
  }
  const id = page.id ?? page.Id;
  const s = id != null ? String(id).trim() : "";
  return s || null;
}

export interface CreatedPage {
  path: string;
  itemId: string | null;
}

/**
 * Create a page and return folder path plus item id when the save response
 * includes one.
 */
export async function createPageAndItem(
  req: CreatePageRequest,
): Promise<CreatedPage> {
  const name = ensurePageFileName(req.name);
  const payload = await createPage({ ...req, name });
  return {
    path: joinFolderAndName(req.folderPath, name),
    itemId: unwrapCreatedPageId(payload),
  };
}

/**
 * Create page then return full item path for open (classic openPage after create).
 */
export async function createPageAndPath(
  req: CreatePageRequest,
): Promise<string> {
  return (await createPageAndItem(req)).path;
}

/**
 * Run extended finder search (same REST as Content Explorer US5).
 *
 * <p>Must wrap body under {@code SearchCriteria} and unwrap
 * {@code PagedItemPropertiesList.childrenInPage}. A bare criteria object
 * or flat array unwrap silently yields empty Home Search results.</p>
 */
/**
 * Server item-field keys for Home Search structured filters (#8543).
 * Each becomes one {@code PSWSSearchField(key, "=", value, AND)} via
 * {@code PSSearchService.searchForIds}: workflow name
 * ({@code sys_workflowname}, the {@code userSearchable} system field in
 * {@code ContentEditorSystemDef.xml}; {@code sys_workflow} is only a
 * display-format alias and is not indexed), state
 * ({@code sys_statename}), and content type
 * ({@code sys_contenttypename}). The folder filter is the top-level
 * {@code PSSearchCriteria.folderPath} (Explorer precedent), not a
 * {@code searchFields} entry.
 */
export const HOME_SEARCH_FIELD_WORKFLOW = "sys_workflowname";
export const HOME_SEARCH_FIELD_STATE = "sys_statename";
export const HOME_SEARCH_FIELD_CONTENT_TYPE = "sys_contenttypename";

/** Home Search structured filter drafts (#8543). */
export interface HomeSearchFilters {
  workflow?: string;
  state?: string;
  contentType?: string;
  folderPath?: string;
}

/**
 * Non-blank structured filters as a wire {@code searchFields} map.
 * Returns {@code undefined} when every filter is blank so the POST
 * stays minimal (Explorer {@code buildAdvancedSearchFields} precedent).
 */
export function buildHomeSearchFields(
  filters: HomeSearchFilters,
): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  const put = (key: string, value: string | undefined): void => {
    const v = (value ?? "").trim();
    if (v) {
      out[key] = v;
    }
  };
  put(HOME_SEARCH_FIELD_WORKFLOW, filters.workflow);
  put(HOME_SEARCH_FIELD_STATE, filters.state);
  put(HOME_SEARCH_FIELD_CONTENT_TYPE, filters.contentType);
  return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeSearchFields(
  raw: unknown,
): Record<string, string> | undefined {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) {
    return undefined;
  }
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const k = key.trim();
    const v = typeof value === "string" ? value.trim() : "";
    if (k && v) {
      out[k] = v;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export async function searchContent(
  criteria: PSSearchCriteria | Record<string, unknown>,
): Promise<ContentListItem[]> {
  const query =
    typeof criteria.query === "string"
      ? criteria.query
      : typeof (criteria as { searchText?: unknown }).searchText === "string"
        ? String((criteria as { searchText: string }).searchText)
        : "";
  const maxResults =
    typeof criteria.maxResults === "number" ? criteria.maxResults : 50;
  // Server rejects startIndex < 1 (IllegalArgumentException).
  const startIndex =
    typeof criteria.startIndex === "number" && criteria.startIndex >= 1
      ? criteria.startIndex
      : 1;
  const folderPath =
    typeof criteria.folderPath === "string" ? criteria.folderPath : undefined;

  // formatId is required by PSSearchService.searchForIds (classic finder uses
  // the active display format; Home defaults to system list format id 9).
  const formatId =
    typeof criteria.formatId === "number" ? criteria.formatId : 9;

  const searchCriteria: PSSearchCriteria = {
    query: query.trim(),
    maxResults,
    startIndex,
    folderPath,
    formatId,
    searchType:
      typeof criteria.searchType === "string" ? criteria.searchType : undefined,
    sortColumn:
      typeof criteria.sortColumn === "string" ? criteria.sortColumn : undefined,
    sortOrder:
      typeof criteria.sortOrder === "string" ? criteria.sortOrder : undefined,
    searchFields: normalizeSearchFields(criteria.searchFields),
  };

  const results = await searchExtended(searchCriteria);
  return results.children.map((row) =>
    normalizeContentItem({
      id: row.id,
      name: row.name ?? row.title,
      title: row.title ?? row.name,
      path: row.folderPath ?? (row as { path?: string }).path,
      type: row.type,
      ...row,
    }),
  );
}

/**
 * Normalize PSItemProperties / PathItem-style rows so Home sections always
 * have display {@code name} and openable {@code path}/{@code id}.
 */
export function normalizeContentItem(
  raw: ContentListItem | Record<string, unknown>,
): ContentListItem {
  const o = raw as ContentListItem & {
    contentId?: string;
    folderPath?: string;
    title?: string;
    name?: string;
    path?: string;
    id?: string;
  };
  const path =
    (o.path != null && String(o.path).trim()) ||
    (o.folderPath != null && String(o.folderPath).trim()) ||
    undefined;
  const id =
    (o.id != null && String(o.id)) ||
    (o.contentId != null && String(o.contentId)) ||
    undefined;
  const name =
    (o.name != null && String(o.name).trim()) ||
    (o.title != null && String(o.title).trim()) ||
    undefined;
  return {
    ...o,
    id,
    name,
    title: o.title != null ? String(o.title) : name,
    path,
  };
}

/**
 * Map a thrown API / network error to a user-facing string.
 *
 * <p>{@link ApiError} from {@code client.ts} is the common case (status + body).
 * HTTP 401/403 and bodies mentioning {@code NotAuthorized} use
 * {@code notAuthorizedMsg}; other body text is preferred when present.</p>
 */
export function formatApiError(err: unknown, notAuthorizedMsg: string): string {
  if (err && typeof err === "object" && ("status" in err || "body" in err)) {
    const apiErr = err as ApiError;
    if (apiErr.status === 401 || apiErr.status === 403) {
      return notAuthorizedMsg;
    }
    const body = apiErr.body;
    if (typeof body === "string" && body.trim()) {
      return body.includes("NotAuthorized") ? notAuthorizedMsg : body;
    }
    if (body && typeof body === "object") {
      const o = body as Record<string, unknown>;
      if (typeof o.message === "string" && o.message.trim()) {
        return o.message.includes("NotAuthorized")
          ? notAuthorizedMsg
          : o.message;
      }
    }
    // Empty-body 5xx (CXF WebApplicationException 500) is not an ACL deny.
    if (typeof apiErr.status === "number" && apiErr.status >= 500) {
      const st = String(apiErr.statusText ?? "").trim();
      return st && !/^ok$/i.test(st) ? st : "Create failed";
    }
  }
  if (typeof err === "string" && err.includes("NotAuthorized")) {
    return notAuthorizedMsg;
  }
  if (err instanceof Error && err.message) {
    return err.message.includes("NotAuthorized")
      ? notAuthorizedMsg
      : err.message;
  }
  return notAuthorizedMsg;
}

function normalizeList(data: unknown): ContentListItem[] {
  if (Array.isArray(data)) {
    return data as ContentListItem[];
  }
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    // Search wire: { PagedItemPropertiesList: { childrenInPage: [...] } }
    const paged = obj.PagedItemPropertiesList;
    if (paged && typeof paged === "object") {
      const children = (paged as { childrenInPage?: unknown }).childrenInPage;
      if (Array.isArray(children)) {
        return children as ContentListItem[];
      }
    }
    for (const key of [
      "RecentItemList",
      "ItemProperties",
      "items",
      "ItemList",
      "results",
      "PathItem",
      "children",
      "childrenInPage",
      "resultPage",
      "FolderItem",
      "childFolders",
      "PagedItemList",
    ]) {
      const v = obj[key];
      if (Array.isArray(v)) {
        return v as ContentListItem[];
      }
      // Nested list wrappers (e.g. PagedItemList.childrenInPage)
      if (v && typeof v === "object") {
        const nested = v as Record<string, unknown>;
        for (const nk of ["childrenInPage", "children", "ItemProperties", "PathItem"]) {
          if (Array.isArray(nested[nk])) {
            return nested[nk] as ContentListItem[];
          }
        }
      }
    }
    for (const v of Object.values(obj)) {
      if (
        Array.isArray(v) &&
        (v.length === 0 || typeof v[0] === "object")
      ) {
        return v as ContentListItem[];
      }
    }
  }
  return [];
}
