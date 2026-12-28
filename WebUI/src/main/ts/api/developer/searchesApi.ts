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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { del, get, post, put } from "../client";
import { PATHS } from "../paths";
import { toRepositorySearchFolderPath } from "../../contentExplorer/folderPath";
import { normalizeContentTypeDesignGaps } from "./contentTypeLists";
import type { DesignGap } from "./designGaps";
import type {
  SearchDef,
  SearchExecuteRequest,
  SearchExecuteResult,
  SearchResultItem,
} from "./types";

/**
 * Writable identity fields for POST/PUT /services/searches. Name is the catalog
 * key (not renamed on PUT). When {@code fields} is present it replaces criteria.
 * Custom URL searches send {@code url} and {@code customSearch}.
 * {@code parentCategory} (1–4) sets the Content Explorer placement;
 * {@code maximumResultSize} (-1 unlimited or positive) bounds results;
 * {@code caseSensitive}, {@code userCustomizable}, and {@code useExternalSearch}
 * are optional booleans — omit any of them to leave the stored value unchanged.
 */
export type SearchWriteBody = Pick<
  SearchDef,
  "name" | "label" | "description" | "type" | "displayFormatId" | "url" | "customSearch"
> & {
  /** Omit to leave stored criteria unchanged. Empty array clears criteria. */
  fields?: SearchDef["fields"];
  /** Content Explorer placement (1–4); 0 / omitted keeps the stored category. */
  parentCategory?: SearchDef["parentCategory"];
  /** -1 unlimited or a positive bound; 0 / omitted keeps the stored maximum. */
  maximumResultSize?: SearchDef["maximumResultSize"];
  caseSensitive?: SearchDef["caseSensitive"];
  userCustomizable?: SearchDef["userCustomizable"];
  /** FTS / folder-scope options; omit to leave stored values unchanged. */
  searchEngineType?: SearchDef["searchEngineType"];
  useExternalSearch?: SearchDef["useExternalSearch"];
  searchMode?: SearchDef["searchMode"];
  fullTextQuery?: SearchDef["fullTextQuery"];
  queryType?: SearchDef["queryType"];
  expansionLevel?: SearchDef["expansionLevel"];
  bodyFilter?: SearchDef["bodyFilter"];
  folderPath?: SearchDef["folderPath"];
  includeSubFolders?: SearchDef["includeSubFolders"];
};

/** Jackson / JAXB root for SearchDef (UNWRAP_ROOT_VALUE on POST/PUT). */
export const SEARCH_DEF_ROOT = "SearchDef";

/** REST default type on create ({@code PSSearch.TYPE_STANDARDSEARCH}). */
export const SEARCH_TYPE_STANDARD = "StandardSearch";

/** REST custom-URL type ({@code PSSearch.TYPE_CUSTOMSEARCH}). */
export const SEARCH_TYPE_CUSTOM = "CustomSearch";

/** {@code PSSearch.INTERNALNAME_LENGTH} — create name max. */
export const SEARCH_NAME_MAX = 128;

/**
 * Jackson / JAXB root for {@link SearchExecuteRequest}
 * ({@code @XmlRootElement(name = "SearchExecuteRequest")}). CXF
 * {@code UNWRAP_ROOT_VALUE} rejects a bare {@code folderPath} field
 * (QA #2799 / #3438) — same envelope as {@code ViewExecuteRequest}.
 */
export const SEARCH_EXECUTE_REQUEST_ROOT = "SearchExecuteRequest";

/** Wire envelope required by WRAP_ROOT_VALUE / JAXB on search execute. */
export type SearchExecuteRequestEnvelope = {
  SearchExecuteRequest: SearchExecuteRequest;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

/**
 * Wrap execute overrides under {@link SEARCH_EXECUTE_REQUEST_ROOT}.
 * Does not double-wrap an already-enveloped payload. Folder paths are
 * normalized to repository form ({@code //Sites}) so a host that still
 * holds {@code /Sites} does not 400 on {@code getIdByPath}.
 */
export function wrapSearchExecuteRequest(
  request?: SearchExecuteRequest | SearchExecuteRequestEnvelope | null,
): SearchExecuteRequestEnvelope {
  const rec = asRecord(request);
  let inner: SearchExecuteRequest = {};
  if (rec != null) {
    const nested = rec[SEARCH_EXECUTE_REQUEST_ROOT];
    if (asRecord(nested) != null) {
      inner = nested as SearchExecuteRequest;
    } else {
      inner = request as SearchExecuteRequest;
    }
  }
  const folderPath = toRepositorySearchFolderPath(inner.folderPath);
  const rest: SearchExecuteRequest = { ...inner };
  delete rest.folderPath;
  return {
    SearchExecuteRequest: {
      ...rest,
      ...(folderPath !== undefined ? { folderPath } : {}),
    },
  };
}

/**
 * Catalog-level design gaps (REST-GAPS-01/02). Server omits these on list rows;
 * detail re-attaches or SPA falls back via this constant. Structured
 * `{ code, message }` matches {@code SearchAdaptor.DESIGN_GAPS}.
 *
 * <p>Create / save / delete and field-criterion write are supported (UI-06 /
 * UI-08 SPA). Views remain a separate catalog.</p>
 */
export const SEARCH_DESIGN_GAPS: DesignGap[] = [
  {
    code: "SR_VIEWS_SEPARATE_CATALOG",
    message: "Views are a separate catalog (Developer Views / UI-07)",
  },
];

const SEARCH_DEF_WRAP_KEYS = [
  "SearchDef",
  "searchDef",
  "SearchDefList",
  "searchDefList",
  "ArrayList",
  "arrayList",
  "items",
] as const;

const MAX_UNWRAP_DEPTH = 6;

function hasSearchDefIdentity(obj: Record<string, unknown>): boolean {
  const name = obj.name != null ? String(obj.name).trim() : "";
  if (name) {
    return true;
  }
  const id = obj.id != null ? String(obj.id).trim() : "";
  if (id && id !== "0") {
    return true;
  }
  const label = obj.label != null ? String(obj.label).trim() : "";
  return Boolean(label);
}

/**
 * Unwrap Jackson / JAXB / ArrayList wrappers for {@link SearchDef} lists.
 * Nested {@code SearchDefList.SearchDef} must not collapse to one empty row
 * (#3576).
 */
export function unwrapSearchDefList(payload: unknown, depth = 0): SearchDef[] {
  if (payload == null || depth > MAX_UNWRAP_DEPTH) {
    return [];
  }
  if (Array.isArray(payload)) {
    const out: SearchDef[] = [];
    for (const item of payload) {
      if (item == null || typeof item !== "object") {
        continue;
      }
      const rec = item as Record<string, unknown>;
      if (
        !hasSearchDefIdentity(rec) &&
        SEARCH_DEF_WRAP_KEYS.some((k) => rec[k] != null)
      ) {
        out.push(...unwrapSearchDefList(rec, depth + 1));
      } else {
        out.push(item as SearchDef);
      }
    }
    return out;
  }
  const obj = asRecord(payload);
  if (obj == null) {
    return [];
  }
  for (const key of SEARCH_DEF_WRAP_KEYS) {
    if (obj[key] != null) {
      return unwrapSearchDefList(obj[key], depth + 1);
    }
  }
  if (hasSearchDefIdentity(obj)) {
    return [obj as SearchDef];
  }
  return [];
}

function asArray<T>(payload: unknown): T[] {
  return unwrapSearchDefList(payload) as T[];
}

function containsWhitespace(value: string): boolean {
  return /\s/.test(value);
}

/** True when the name is a safe REST search key (no path chars). */
export function isSafeSearchName(name: string): boolean {
  if (!name) return false;
  return !name.includes("..") && !name.includes("/") && !name.includes("\\") && !name.includes("\0");
}

/** Trim a search name for write. Empty / null becomes "". */
export function normalizeSearchName(name: string | undefined | null): string {
  return name == null ? "" : name.trim();
}

/**
 * True when the (trimmed) name is accepted by REST create
 * ({@code SearchAdaptor.requireValidName}): no whitespace, wildcards, or path
 * characters; max {@link SEARCH_NAME_MAX}.
 */
export function isValidSearchName(name: string | undefined | null): boolean {
  const key = normalizeSearchName(name);
  if (!key) return false;
  if (containsWhitespace(key)) return false;
  if (key.includes("*") || key.includes("%")) return false;
  if (key.length > SEARCH_NAME_MAX) return false;
  return isSafeSearchName(key);
}

/** Installer / system search names — REST rejects field mutation and rename (403). */
export const PACKAGED_SEARCH_NAMES: readonly string[] = ["Default_Search", "RC_Search"];

/**
 * True when the catalog key is an installer / system search name (REST {@code
 * isPackagedSearch}). Renames of these names are rejected server-side.
 */
export function isPackagedSearchName(name: string | undefined | null): boolean {
  const key = normalizeSearchName(name);
  if (!key) return false;
  return PACKAGED_SEARCH_NAMES.some((n) => n.toLowerCase() === key.toLowerCase());
}

/** True when the REST / SPA type is a custom URL search. */
export function isCustomSearchType(type: string | undefined | null): boolean {
  const t = (type ?? "").trim().toLowerCase();
  if (!t) return false;
  return t === SEARCH_TYPE_CUSTOM.toLowerCase() || t === "custom" || t === "_custom";
}

/**
 * Canonical REST type for persist. Aliases {@code custom} / {@code CustomSearch}
 * become {@link SEARCH_TYPE_CUSTOM} so dirty/compare matches GET.
 */
export function canonicalSearchType(type: string | undefined | null): string {
  const t = (type ?? "").trim();
  if (!t) return SEARCH_TYPE_STANDARD;
  if (isCustomSearchType(t)) return SEARCH_TYPE_CUSTOM;
  const lower = t.toLowerCase();
  if (lower === SEARCH_TYPE_STANDARD.toLowerCase() || lower === "standard" || lower === "_standard") {
    return SEARCH_TYPE_STANDARD;
  }
  if (lower === "search" || lower === "user" || lower === "usersearch") {
    return "Search";
  }
  return t;
}

/**
 * Content Explorer placement values ({@code PSSearch.ParentCategory}, UI-06 /
 * workbench-functional-inventory §8.6): 1 My Content, 2 Community Content,
 * 3 All Content, 4 Other Content.
 */
export const SEARCH_PARENT_CATEGORY_VALUES = [1, 2, 3, 4] as const;

export type SearchParentCategoryValue = (typeof SEARCH_PARENT_CATEGORY_VALUES)[number];

/** Legacy default placement when a search has no explicit parent category. */
export const SEARCH_PARENT_CATEGORY_DEFAULT: SearchParentCategoryValue = 1;

/**
 * Coerce a wire/select {@code parentCategory} (number or numeric string) to 1–4.
 * Returns {@code null} when absent or invalid so callers keep the default.
 */
export function parseSearchParentCategory(raw: unknown): SearchParentCategoryValue | null {
  if (typeof raw === "number" && Number.isInteger(raw)) {
    return raw === 1 || raw === 2 || raw === 3 || raw === 4 ? raw : null;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (/^[1-4]$/.test(trimmed)) {
      return Number(trimmed) as SearchParentCategoryValue;
    }
  }
  return null;
}

/** True when {@code raw} is a valid Content Explorer parent category (1–4). */
export function isValidSearchParentCategory(raw: unknown): raw is SearchParentCategoryValue {
  return parseSearchParentCategory(raw) != null;
}

/** {@code PSSearch.UNLIMITED_MAX}: -1 means unlimited results. */
export const SEARCH_UNLIMITED_MAX_RESULTS = -1;

/** {@code PSSearch.DEFAULT_MAX}: product default when the design max is unset. */
export const SEARCH_DEFAULT_MAX_RESULTS = 100;

/** Java {@code int} upper bound for the wire {@code maximumResultSize}. */
export const SEARCH_MAX_RESULTS_LIMIT = 2_147_483_647;

/**
 * Normalize a wire/input maximumResultSize to trimmed text ("" when absent).
 * A stored {@code 0} is the wire "omitted/unset" sentinel (the domain also treats
 * {@code <= 0} as unset at execute time), so it maps to "" and never blocks an
 * unrelated save with a client-side validation error.
 */
export function normalizeSearchMaxResults(raw: unknown): string {
  if (raw == null) return "";
  const text = String(raw).trim();
  return text === "0" ? "" : text;
}

/**
 * True when the text is blank (omitted) or a legacy-valid maximum result size:
 * {@code -1} (unlimited) or a positive whole number that fits the server's Java
 * {@code int}. Zero, -2, out-of-range values, and non-numeric text are rejected
 * client-side before save.
 */
export function isValidSearchMaxResultsText(raw: string | undefined | null): boolean {
  const text = raw == null ? "" : String(raw).trim();
  if (!text) return true;
  if (!/^-?\d+$/.test(text)) return false;
  const value = Number(text);
  if (!Number.isSafeInteger(value) || value > SEARCH_MAX_RESULTS_LIMIT) return false;
  return value === SEARCH_UNLIMITED_MAX_RESULTS || value >= 1;
}

/**
 * Parse a validated maximumResultSize text to the wire number. Blank returns
 * {@code undefined} so the field is omitted (preserve stored value).
 */
export function parseSearchMaxResultsText(raw: string | undefined | null): number | undefined {
  const text = normalizeSearchMaxResults(raw);
  if (!text) return undefined;
  return Number(text);
}

/** Trim a custom search URL. Empty / null becomes "". */
export function normalizeSearchUrl(url: string | undefined | null): string {
  return url == null ? "" : url.trim();
}

/**
 * True when the URL is a safe custom-search target: {@code http}/{@code https}
 * or a site-relative path starting with {@code /} (not protocol-relative
 * {@code //}). {@code javascript:}, {@code data:}, and other schemes are
 * rejected.
 */
export function isValidSearchUrl(url: string | undefined | null): boolean {
  const key = normalizeSearchUrl(url);
  if (!key) return false;
  if (containsWhitespace(key)) return false;
  const lower = key.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("vbscript:")
  ) {
    return false;
  }
  if (/^https?:\/\//i.test(key)) {
    try {
      const parsed = new URL(key);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }
  if (key.startsWith("//")) {
    return false;
  }
  return key.startsWith("/");
}

/**
 * Save is enabled when the search name is valid (create) or already loaded (edit).
 * Custom URL searches also require a non-blank URL.
 */
export function isSearchWriteReady(opts: {
  isNew: boolean;
  name: string;
  type?: string;
  url?: string;
}): boolean {
  if (opts.isNew) {
    if (!isValidSearchName(opts.name)) return false;
  } else if (!normalizeSearchName(opts.name)) {
    return false;
  }
  if (isCustomSearchType(opts.type) && !isValidSearchUrl(opts.url)) {
    return false;
  }
  return true;
}

/** Wire JSON for POST/PUT — a flat body fails JAXB root unwrap. */
export function wrapSearchDefForWire(body: SearchWriteBody): Record<string, SearchWriteBody> {
  return { [SEARCH_DEF_ROOT]: body };
}

/** Unwrap GET/POST/PUT payload that may be wrapped as { SearchDef: {...} }. */
export function unwrapSearchDef(payload: unknown): SearchDef {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    return {};
  }
  const obj = payload as Record<string, unknown>;
  const raw = obj.SearchDef ?? obj.searchDef;
  if (raw != null && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as SearchDef;
  }
  return obj as SearchDef;
}

function withGaps(s: SearchDef): SearchDef {
  const fromServer = normalizeContentTypeDesignGaps(s.designGaps);
  return {
    ...s,
    designGaps: fromServer.length > 0 ? fromServer : [...SEARCH_DESIGN_GAPS],
  };
}

/**
 * Unwrap Jackson root-name wrapping for {@link SearchExecuteResult}
 * ({@code SearchExecuteResult} / camelCase aliases) while accepting a flat
 * payload when root wrapping is off.
 */
export function unwrapSearchExecuteResult(payload: unknown): SearchExecuteResult {
  if (payload == null || typeof payload !== "object") {
    return { children: [], totalCount: 0, startIndex: 1 };
  }
  const root = payload as Record<string, unknown>;
  const nested =
    root.SearchExecuteResult ??
    root.searchExecuteResult ??
    (Array.isArray(root.children) ||
    typeof root.totalCount === "number" ||
    typeof root.startIndex === "number"
      ? root
      : null);
  if (nested == null || typeof nested !== "object") {
    return { children: [], totalCount: 0, startIndex: 1 };
  }
  const body = nested as SearchExecuteResult;
  // CXF/JAXB collapses a one-row result list to a bare object instead of
  // a one-element array; wrap it so single-hit searches render (#7582).
  const rawChildren = Array.isArray(body.children)
    ? (body.children as SearchResultItem[])
    : body.children != null
      ? [body.children as unknown as SearchResultItem]
      : [];
  const children = rawChildren;
  return {
    children,
    totalCount: typeof body.totalCount === "number" ? body.totalCount : children.length,
    startIndex: typeof body.startIndex === "number" ? body.startIndex : 1,
    searchName: body.searchName,
    displayFormatId: body.displayFormatId,
  };
}

/**
 * GET /services/searches
 *
 * <p>Explorer saved-search picker must pass {@code includeViews: true} so the
 * default All view ({@code View_All}) is in the catalog. Developer Searches
 * stays searches-only (default).</p>
 */
export async function listSearches(options?: {
  includeViews?: boolean;
}): Promise<SearchDef[]> {
  const url =
    options?.includeViews === true
      ? `${PATHS.SEARCHES}?includeViews=true`
      : PATHS.SEARCHES;
  const payload = await get<unknown>(url);
  return asArray<SearchDef>(payload);
}

/** Explorer catalog: searches plus CX views (View_All / All). */
export function listExplorerSavedSearches(): Promise<SearchDef[]> {
  return listSearches({ includeViews: true });
}

/** GET /services/searches/{idOrName} */
export async function getSearchDetail(idOrName: string): Promise<SearchDef> {
  const key = encodeURIComponent(idOrName);
  const payload = await get<unknown>(`${PATHS.SEARCHES}/${key}`);
  return withGaps(unwrapSearchDef(payload));
}

/** POST /services/searches — Admin. Name required. Duplicate is 409. Invalid is 400. */
export async function createSearch(body: SearchWriteBody): Promise<SearchDef> {
  const payload = await post<unknown>(PATHS.SEARCHES, wrapSearchDefForWire(body));
  return withGaps(unwrapSearchDef(payload));
}

/** PUT /services/searches/{idOrName} — Admin. Name is not renamed. Missing is 404. */
export async function saveSearch(idOrName: string, body: SearchWriteBody): Promise<SearchDef> {
  const payload = await put<unknown>(
    `${PATHS.SEARCHES}/${encodeURIComponent(idOrName)}`,
    wrapSearchDefForWire(body),
  );
  return withGaps(unwrapSearchDef(payload));
}

/** DELETE /services/searches/{idOrName} — Admin. 204 on success; missing is 404. */
export async function deleteSearch(idOrName: string): Promise<void> {
  await del(`${PATHS.SEARCHES}/${encodeURIComponent(idOrName)}`);
}

/**
 * POST /services/searches/{idOrName}/execute — run a CX design search with
 * optional folder / paging / sort overrides (slice B façade).
 *
 * <p>Empty or blank {@code idOrName} rejects client-side before the network
 * call so the picker cannot fire a meaningless path segment.</p>
 */
export async function executeSearch(
  idOrName: string,
  request?: SearchExecuteRequest | null,
): Promise<SearchExecuteResult> {
  const key = (idOrName ?? "").trim();
  if (!key) {
    throw new Error("Search id or name is required");
  }
  const pathKey = encodeURIComponent(key);
  const payload = await post<unknown>(
    `${PATHS.SEARCHES}/${pathKey}/execute`,
    wrapSearchExecuteRequest(request),
  );
  return unwrapSearchExecuteResult(payload);
}

/** New name for {@code POST /services/searches/{idOrName}/rename} (#8125). */
export type SearchRenameBody = {
  name: string;
};

/** Jackson {@code WRAP_ROOT_VALUE} root for {@code SearchRename}. */
export const SEARCH_RENAME_ROOT = "SearchRename";

/**
 * Build the wire JSON body for the searches rename endpoint under
 * {@link SEARCH_RENAME_ROOT}. A flat body fails server UNWRAP_ROOT_VALUE.
 */
export function wrapSearchRenameForWire(
  body: SearchRenameBody,
): Record<string, SearchRenameBody> {
  return { [SEARCH_RENAME_ROOT]: body };
}

/**
 * POST /services/searches/{idOrName}/rename — Admin. Renames one custom
 * search. Label, description, type, display format, and field criteria stay
 * as they were. Packaged/system searches are 403. Duplicate name is 409.
 * Invalid name is 400. Empty {@code idOrName} rejects client-side.
 */
export async function renameSearch(
  idOrName: string,
  body: SearchRenameBody,
): Promise<SearchDef> {
  const key = (idOrName ?? "").trim();
  if (!key) {
    throw new Error("Search id or name is required");
  }
  const payload = await post<unknown>(
    `${PATHS.SEARCHES}/${encodeURIComponent(key)}/rename`,
    wrapSearchRenameForWire(body),
  );
  return withGaps(unwrapSearchDef(payload));
}

/** New name for {@code POST /services/searches/{idOrName}/copy} (#8548). */
export type SearchCopyBody = {
  name: string;
};

/** Jackson {@code WRAP_ROOT_VALUE} root for {@code SearchCopy}. */
export const SEARCH_COPY_ROOT = "SearchCopy";

/**
 * Build the wire JSON body for the searches copy endpoint under
 * {@link SEARCH_COPY_ROOT}. A flat body fails server UNWRAP_ROOT_VALUE.
 */
export function wrapSearchCopyForWire(
  body: SearchCopyBody,
): Record<string, SearchCopyBody> {
  return { [SEARCH_COPY_ROOT]: { name: body.name.trim() } };
}

/**
 * POST /services/searches/{idOrName}/copy — Admin. Copies type, label,
 * description, display format, custom URL, FTS/folder-scope options, and field
 * criteria into a new unique search. Packaged/system searches can be cloned
 * into editable user copies; the source is not locked or modified. Duplicate
 * name is 409; invalid name is 400; missing source is 404; a view source is
 * 400. Empty {@code idOrName} rejects client-side.
 */
export async function copySearch(idOrName: string, newName: string): Promise<SearchDef> {
  const key = (idOrName ?? "").trim();
  if (!key) {
    throw new Error("Search id or name is required");
  }
  const payload = await post<unknown>(
    `${PATHS.SEARCHES}/${encodeURIComponent(key)}/copy`,
    wrapSearchCopyForWire({ name: newName }),
  );
  return withGaps(unwrapSearchDef(payload));
}
