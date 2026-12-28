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
import { normalizeDesignObjectGuid, resolveViewObjectGuid } from "../displayFormatGuid";
import { PATHS } from "../paths";
import { normalizeContentTypeDesignGaps } from "./contentTypeLists";
import type { DesignGap } from "./designGaps";
import type {
  ViewDef,
  ViewExecuteRequest,
  ViewExecuteResult,
  ViewResultItem,
} from "./types";

export { resolveViewObjectGuid };

/**
 * Writable identity fields for POST/PUT /services/views. Name is the catalog
 * key (not renamed on PUT). Field criteria are included on PUT when the SPA
 * saves the criterion list (omitted fields leave existing criteria unchanged).
 * {@code parentCategory} (1–4) sets the Content Explorer tree placement;
 * omitted leaves the stored/default category unchanged.
 * {@code maximumResultSize} (-1 unlimited or positive) bounds results;
 * {@code caseSensitive}, {@code userCustomizable}, and {@code useExternalSearch}
 * are optional booleans — omit any of them to leave the stored value unchanged.
 * Custom URL writes send {@code url} + {@code customView} instead of fields.
 */
export type ViewWriteBody = Pick<
  ViewDef,
  | "name"
  | "label"
  | "description"
  | "type"
  | "displayFormatId"
  | "parentCategory"
  | "fields"
  | "url"
  | "customView"
> & {
  /** -1 unlimited or a positive bound; 0 / omitted keeps the stored maximum. */
  maximumResultSize?: ViewDef["maximumResultSize"];
  caseSensitive?: ViewDef["caseSensitive"];
  userCustomizable?: ViewDef["userCustomizable"];
  /** FTS / folder-scope options; omit to leave stored values unchanged. */
  searchEngineType?: ViewDef["searchEngineType"];
  useExternalSearch?: ViewDef["useExternalSearch"];
  searchMode?: ViewDef["searchMode"];
  fullTextQuery?: ViewDef["fullTextQuery"];
  queryType?: ViewDef["queryType"];
  expansionLevel?: ViewDef["expansionLevel"];
  bodyFilter?: ViewDef["bodyFilter"];
  folderPath?: ViewDef["folderPath"];
  includeSubFolders?: ViewDef["includeSubFolders"];
};

/** Jackson / JAXB root for ViewDef (UNWRAP_ROOT_VALUE on POST/PUT). */
export const VIEW_DEF_ROOT = "ViewDef";

/** REST default type on create ({@code PSSearch.TYPE_VIEW}). */
export const VIEW_TYPE_STANDARD = "View";

/** REST custom URL type alias used by Developer Views chrome ({@code CustomView}). */
export const VIEW_TYPE_CUSTOM = "CustomView";

/** {@code PSSearch.INTERNALNAME_LENGTH} — create name max. */
export const VIEW_NAME_MAX = 128;

/** {@code PSSearch.CUSTOMURL_LENGTH} — custom URL max. */
export const VIEW_URL_MAX = 255;

/**
 * Content Explorer placement values ({@code PSSearch.ParentCategory}, UI-07 /
 * workbench-functional-inventory §8.6): 1 My Content, 2 Community Content,
 * 3 All Content, 4 Other Content.
 */
export const VIEW_PARENT_CATEGORY_VALUES = [1, 2, 3, 4] as const;

export type ViewParentCategoryValue = (typeof VIEW_PARENT_CATEGORY_VALUES)[number];

/** Legacy default placement when a view has no explicit parent category. */
export const VIEW_PARENT_CATEGORY_DEFAULT: ViewParentCategoryValue = 1;

/**
 * Coerce a wire/select {@code parentCategory} (number or numeric string) to 1–4.
 * Returns {@code null} when absent or invalid so callers keep the default.
 */
export function parseViewParentCategory(raw: unknown): ViewParentCategoryValue | null {
  if (typeof raw === "number" && Number.isInteger(raw)) {
    return raw === 1 || raw === 2 || raw === 3 || raw === 4 ? raw : null;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (/^[1-4]$/.test(trimmed)) {
      return Number(trimmed) as ViewParentCategoryValue;
    }
  }
  return null;
}

/** True when {@code raw} is a valid Content Explorer parent category (1–4). */
export function isValidViewParentCategory(raw: unknown): raw is ViewParentCategoryValue {
  return parseViewParentCategory(raw) != null;
}

/** {@code PSSearch.UNLIMITED_MAX}: -1 means unlimited results. */
export const VIEW_UNLIMITED_MAX_RESULTS = -1;

/** {@code PSSearch.DEFAULT_MAX}: product default when the design max is unset. */
export const VIEW_DEFAULT_MAX_RESULTS = 100;

/** Java {@code int} upper bound for the wire {@code maximumResultSize}. */
export const VIEW_MAX_RESULTS_LIMIT = 2_147_483_647;

/**
 * Normalize a wire/input maximumResultSize to trimmed text ("" when absent).
 * A stored {@code 0} is the wire "omitted/unset" sentinel (the domain also treats
 * {@code <= 0} as unset at execute time), so it maps to "" and never blocks an
 * unrelated save with a client-side validation error.
 */
export function normalizeViewMaxResults(raw: unknown): string {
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
export function isValidViewMaxResultsText(raw: string | undefined | null): boolean {
  const text = raw == null ? "" : String(raw).trim();
  if (!text) return true;
  if (!/^-?\d+$/.test(text)) return false;
  const value = Number(text);
  if (!Number.isSafeInteger(value) || value > VIEW_MAX_RESULTS_LIMIT) return false;
  return value === VIEW_UNLIMITED_MAX_RESULTS || value >= 1;
}

/**
 * Parse a validated maximumResultSize text to the wire number. Blank returns
 * {@code undefined} so the field is omitted (preserve stored value).
 */
export function parseViewMaxResultsText(raw: string | undefined | null): number | undefined {
  const text = normalizeViewMaxResults(raw);
  if (!text) return undefined;
  return Number(text);
}

/** Seed / DCE internal name for the operator Inbox view. */
export const INBOX_VIEW_NAME = "Inbox";

/** DCE path form operators may use as a catalog key. */
export const INBOX_DCE_PATH = "//Views//MyContent/Inbox";

/**
 * Packaged {@code sys_cxViews} catalog keys (REST {@code PACKAGED_CX_VIEW_NAMES}).
 * PUT/DELETE of these names is 409; user-created custom URL views stay writable.
 */
export const PACKAGED_CX_VIEW_NAMES = new Set([
  "inbox",
  "outbox",
  "recent",
  "session",
  "checked_out_by_me",
  "duplicatefolderpaths",
]);

/**
 * Catalog-level design gaps (REST-GAPS-01/02). Server omits these on list rows;
 * detail re-attaches or SPA falls back via this constant. Structured
 * `{ code, message }` matches {@code ViewAdaptor.DESIGN_GAPS}.
 *
 * <p>Create / save / delete, field-criterion write, user custom URL write, and
 * user custom URL execute are supported (UI-07). Inbox-family / packaged
 * {@code sys_cxViews} mutate remains REST-protected.</p>
 */
export const VIEW_DESIGN_GAPS: DesignGap[] = [
  {
    code: "VW_PACKAGED_IMMUTABLE",
    message:
      "Inbox-family and packaged sys_cxViews views cannot be updated or deleted via this API",
  },
  {
    code: "VW_SEARCHES_SEPARATE_CATALOG",
    message: "Searches are a separate catalog (Developer Searches / UI-06)",
  },
];

/** Jackson / JAXB root for {@link ViewExecuteRequest}. */
export const VIEW_EXECUTE_REQUEST_ROOT = "ViewExecuteRequest";

export type ViewExecuteRequestEnvelope = {
  ViewExecuteRequest: ViewExecuteRequest;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

/**
 * Normalize the execute {@code children} field to an array. The live
 * JSON/JAXB wire collapses a single-element list to one object
 * ({@code "children": {…}}), while two or more rows arrive as an array;
 * dropping the object showed "No items in this view" for a one-row Inbox
 * (#8650).
 */
function asViewResultItems(value: unknown): ViewResultItem[] {
  if (Array.isArray(value)) {
    return value.filter(
      (x) => x != null && typeof x === "object",
    ) as ViewResultItem[];
  }
  if (value != null && typeof value === "object") {
    return [value as ViewResultItem];
  }
  return [];
}

/** Wrap execute overrides under {@link VIEW_EXECUTE_REQUEST_ROOT}. */
export function wrapViewExecuteRequest(
  request?: ViewExecuteRequest | ViewExecuteRequestEnvelope | null,
): ViewExecuteRequestEnvelope {
  const rec = asRecord(request);
  if (rec != null) {
    const nested = rec[VIEW_EXECUTE_REQUEST_ROOT];
    if (asRecord(nested) != null) {
      return { ViewExecuteRequest: nested as ViewExecuteRequest };
    }
  }
  return { ViewExecuteRequest: (request as ViewExecuteRequest) ?? {} };
}

/** Unwrap Jackson root-name wrapping for {@link ViewExecuteResult}. */
export function unwrapViewExecuteResult(payload: unknown): ViewExecuteResult {
  if (payload == null || typeof payload !== "object") {
    return { children: [], totalCount: 0, startIndex: 1 };
  }
  const root = payload as Record<string, unknown>;
  const nested =
    root.ViewExecuteResult ??
    root.viewExecuteResult ??
    (root.children !== undefined ||
    typeof root.totalCount === "number" ||
    typeof root.startIndex === "number"
      ? root
      : null);
  if (nested == null || typeof nested !== "object") {
    return { children: [], totalCount: 0, startIndex: 1 };
  }
  const body = nested as ViewExecuteResult;
  const children = asViewResultItems(body.children);
  return {
    children,
    totalCount: typeof body.totalCount === "number" ? body.totalCount : children.length,
    startIndex: typeof body.startIndex === "number" ? body.startIndex : 1,
    viewName: body.viewName,
    displayFormatId: body.displayFormatId,
  };
}

function asArray<T>(payload: unknown): T[] {
  if (payload == null) return [];
  if (Array.isArray(payload)) return payload as T[];
  if (typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    const raw = obj.ViewDef ?? obj.viewDef ?? obj.ViewDefList;
    if (raw == null) return [];
    return Array.isArray(raw) ? (raw as T[]) : [raw as T];
  }
  return [];
}

function containsWhitespace(value: string): boolean {
  return /\s/.test(value);
}

/** True when the name is a safe REST view key (no path chars). */
export function isSafeViewName(name: string): boolean {
  if (!name) return false;
  return !name.includes("..") && !name.includes("/") && !name.includes("\\") && !name.includes("\0");
}

/** Trim a view name for write. Empty / null becomes "". */
export function normalizeViewName(name: string | undefined | null): string {
  return name == null ? "" : name.trim();
}

/**
 * True when the (trimmed) name is accepted by REST create
 * ({@code ViewAdaptor.requireValidName}): no whitespace, wildcards, or path
 * characters; max {@link VIEW_NAME_MAX}.
 */
export function isValidViewName(name: string | undefined | null): boolean {
  const key = normalizeViewName(name);
  if (!key) return false;
  if (containsWhitespace(key)) return false;
  if (key.includes("*") || key.includes("%")) return false;
  if (key.length > VIEW_NAME_MAX) return false;
  return isSafeViewName(key);
}

/** True when the REST / SPA type is a custom URL view. */
export function isCustomViewType(type: string | undefined | null): boolean {
  const t = (type ?? "").trim().toLowerCase();
  if (!t) return false;
  return t === VIEW_TYPE_CUSTOM.toLowerCase() || t === "custom";
}

/**
 * Canonical REST type for persist. Aliases {@code custom} / {@code CustomView}
 * become {@link VIEW_TYPE_CUSTOM} so dirty/compare matches GET.
 */
export function canonicalViewType(type: string | undefined | null): string {
  const t = (type ?? "").trim();
  if (!t) return VIEW_TYPE_STANDARD;
  if (isCustomViewType(t)) return VIEW_TYPE_CUSTOM;
  const lower = t.toLowerCase();
  if (lower === VIEW_TYPE_STANDARD.toLowerCase() || lower === "standard" || lower === "_standard") {
    return VIEW_TYPE_STANDARD;
  }
  return t;
}

/** Trim a custom view URL. Empty / null becomes "". */
export function normalizeViewUrl(url: string | undefined | null): string {
  return url == null ? "" : url.trim();
}

/**
 * True when the URL is accepted by REST custom-view write
 * ({@code ViewAdaptor.requireValidCustomViewUrl}): non-blank classic relative
 * path, at most one leading {@code ../}, no schemes / backslash / remaining
 * {@code ..}, max {@link VIEW_URL_MAX}.
 */
export function isValidViewUrl(url: string | undefined | null): boolean {
  const key = normalizeViewUrl(url);
  if (!key) return false;
  if (key.length > VIEW_URL_MAX) return false;
  if (containsWhitespace(key)) return false;
  if (key.includes("\\") || key.includes("\0")) return false;
  const lower = key.toLowerCase();
  if (lower === "<enter url>") return false;
  if (lower.includes("://") || lower.startsWith("file:") || lower.startsWith("//")) {
    return false;
  }
  let rest = key;
  if (rest.startsWith("../")) {
    rest = rest.slice(3);
  }
  if (rest.startsWith("./")) {
    rest = rest.slice(2);
  }
  if (!rest || rest.includes("..")) return false;
  return true;
}

/**
 * Save is enabled when the view name is valid (create) or already loaded (edit).
 * Custom URL views also require a non-blank URL.
 */
export function isViewWriteReady(opts: {
  isNew: boolean;
  name: string;
  type?: string;
  url?: string;
}): boolean {
  if (opts.isNew) {
    if (!isValidViewName(opts.name)) return false;
  } else if (!normalizeViewName(opts.name)) {
    return false;
  }
  if (isCustomViewType(opts.type) && !isValidViewUrl(opts.url)) {
    return false;
  }
  return true;
}

/**
 * True when REST will 409 on PUT/DELETE for the Inbox design row (name or DCE
 * path). Prefer {@link isPackagedCxViewName} for the full packaged set.
 */
export function isInboxViewName(name: string | undefined | null): boolean {
  const n = normalizeViewName(name).replace(/\\/g, "/");
  if (!n) return false;
  return (
    n.toLowerCase() === INBOX_VIEW_NAME.toLowerCase() ||
    n.toLowerCase() === INBOX_DCE_PATH.toLowerCase()
  );
}

/**
 * True when the catalog key is an Inbox-family / packaged {@code sys_cxViews}
 * name (REST {@code isPackagedCxViewName}). Spaces become underscores.
 */
export function isPackagedCxViewName(name: string | undefined | null): boolean {
  if (isInboxViewName(name)) return true;
  const key = normalizeViewName(name).toLowerCase().replace(/ /g, "_");
  if (!key) return false;
  return PACKAGED_CX_VIEW_NAMES.has(key);
}

/** Packaged {@code sys_cxViews} page names (REST {@code SUPPORTED_CX_VIEW_PAGES}). */
const PACKAGED_CX_VIEW_PAGES = new Set([
  "inbox",
  "outbox",
  "recent",
  "session",
  "checkedoutbyme",
  "duplicatefolderpaths",
]);

/**
 * True when {@code url} targets a packaged Inbox-family {@code sys_cxViews}
 * page. Other {@code sys_cxViews} application pages stay writable.
 */
export function isPackagedCxViewUrl(url: string | undefined | null): boolean {
  let rest = normalizeViewUrl(url).replace(/\\/g, "/").toLowerCase();
  if (!rest) return false;
  if (rest.startsWith("../")) {
    rest = rest.slice(3);
  }
  if (rest.startsWith("./")) {
    rest = rest.slice(2);
  }
  if (!rest.startsWith("sys_cxviews/")) {
    return false;
  }
  let page = rest.slice("sys_cxviews/".length);
  if (page.endsWith(".xml")) {
    page = page.slice(0, -4);
  }
  if (!page || page.includes("/") || page.includes("..")) {
    return false;
  }
  return PACKAGED_CX_VIEW_PAGES.has(page.replace(/_/g, ""));
}

/**
 * Inbox-family / packaged {@code sys_cxViews} views are not mutated from this
 * catalog. User-created custom URL views ({@code customView} with a non-packaged
 * name and URL) remain writable.
 */
export function isProtectedViewWrite(
  view: Pick<ViewDef, "name" | "customView" | "url"> | null | undefined,
): boolean {
  if (view == null) return false;
  return isPackagedCxViewName(view.name) || isPackagedCxViewUrl(view.url);
}

/** Wire JSON for POST/PUT — a flat body fails JAXB root unwrap. */
export function wrapViewDefForWire(body: ViewWriteBody): Record<string, ViewWriteBody> {
  return { [VIEW_DEF_ROOT]: body };
}

/**
 * Unwrap Jackson WRAP_ROOT_VALUE {@code {"ViewDef":{…}}} and fill
 * {@code guid.stringValue} / {@code guidString} (nested Guid, catalog, or
 * {@code 0-18-{id}}) so Object ACL can bind (#3380).
 */
export function unwrapViewDef(payload: unknown): ViewDef {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    return {};
  }
  const root = payload as Record<string, unknown>;
  const nested = root.ViewDef ?? root.viewDef;
  let body: ViewDef;
  if (nested != null && typeof nested === "object" && !Array.isArray(nested)) {
    body = nested as ViewDef;
  } else {
    body = root as ViewDef;
  }
  const gs = resolveViewObjectGuid(body);
  const normalized = normalizeDesignObjectGuid(body, gs);
  if (normalized.fields != null && !Array.isArray(normalized.fields)) {
    const rec = normalized.fields as unknown as Record<string, unknown>;
    const inner = rec.ViewFieldSummary ?? rec.viewFieldSummary;
    if (Array.isArray(inner)) {
      normalized.fields = inner as ViewDef["fields"];
    } else if (inner && typeof inner === "object") {
      normalized.fields = [inner as NonNullable<ViewDef["fields"]>[number]];
    } else {
      normalized.fields = [];
    }
  }
  return normalized;
}

/** Unwrap list envelopes and normalize each row GUID (#3380). */
export function unwrapViewDefList(payload: unknown): ViewDef[] {
  return asArray<ViewDef>(payload).map((item) => unwrapViewDef(item));
}

function withGaps(v: ViewDef): ViewDef {
  const fromServer = normalizeContentTypeDesignGaps(v.designGaps);
  return {
    ...v,
    designGaps: fromServer.length > 0 ? fromServer : [...VIEW_DESIGN_GAPS],
  };
}

/** GET /services/views — list omits designGaps on the wire (REST-GAPS-02). */
export async function listViews(): Promise<ViewDef[]> {
  const payload = await get<unknown>(PATHS.VIEWS);
  return unwrapViewDefList(payload);
}

/** GET /services/views/{idOrName} */
export async function getViewDetail(idOrName: string): Promise<ViewDef> {
  const key = encodeURIComponent(idOrName);
  const payload = await get<unknown>(`${PATHS.VIEWS}/${key}`);
  return withGaps(unwrapViewDef(payload));
}

/** POST /services/views — Admin. Name required. Duplicate is 409. Invalid is 400. */
export async function createView(body: ViewWriteBody): Promise<ViewDef> {
  const payload = await post<unknown>(PATHS.VIEWS, wrapViewDefForWire(body));
  return withGaps(unwrapViewDef(payload));
}

/** PUT /services/views/{idOrName} — Admin. Name is not renamed. Missing is 404. */
export async function saveView(idOrName: string, body: ViewWriteBody): Promise<ViewDef> {
  const payload = await put<unknown>(
    `${PATHS.VIEWS}/${encodeURIComponent(idOrName)}`,
    wrapViewDefForWire(body),
  );
  return withGaps(unwrapViewDef(payload));
}

/** DELETE /services/views/{idOrName} — Admin. 204 on success; missing is 404. */
export async function deleteView(idOrName: string): Promise<void> {
  await del(`${PATHS.VIEWS}/${encodeURIComponent(idOrName)}`);
}

/**
 * POST /services/views/{idOrName}/execute — run a CX view (standard or custom URL).
 * User custom URL views require Admin. Empty {@code idOrName} rejects client-side.
 */
export async function executeView(
  idOrName: string,
  request?: ViewExecuteRequest | null,
): Promise<ViewExecuteResult> {
  const key = (idOrName ?? "").trim();
  if (!key) {
    throw new Error("View id or name is required");
  }
  const pathKey = encodeURIComponent(key);
  const payload = await post<unknown>(
    `${PATHS.VIEWS}/${pathKey}/execute`,
    wrapViewExecuteRequest(request),
  );
  return unwrapViewExecuteResult(payload);
}

/** New name for {@code POST /services/views/{idOrName}/rename} (#8125). */
export type ViewRenameBody = {
  name: string;
};

/** Jackson {@code WRAP_ROOT_VALUE} root for {@code ViewRename}. */
export const VIEW_RENAME_ROOT = "ViewRename";

/**
 * Build the wire JSON body for the views rename endpoint under
 * {@link VIEW_RENAME_ROOT}. A flat body fails server UNWRAP_ROOT_VALUE.
 */
export function wrapViewRenameForWire(
  body: ViewRenameBody,
): Record<string, ViewRenameBody> {
  return { [VIEW_RENAME_ROOT]: body };
}

/**
 * POST /services/views/{idOrName}/rename — Admin. Renames one custom view.
 * Label, description, type, display format, url, and field criteria stay as
 * they were. Inbox-family / packaged {@code sys_cxViews} views are 403.
 * Duplicate name is 409. Invalid name is 400. Empty {@code idOrName}
 * rejects client-side.
 */
export async function renameView(
  idOrName: string,
  body: ViewRenameBody,
): Promise<ViewDef> {
  const key = (idOrName ?? "").trim();
  if (!key) {
    throw new Error("View id or name is required");
  }
  const payload = await post<unknown>(
    `${PATHS.VIEWS}/${encodeURIComponent(key)}/rename`,
    wrapViewRenameForWire(body),
  );
  return withGaps(unwrapViewDef(payload));
}

/** New name for {@code POST /services/views/{idOrName}/copy} (#8548). */
export type ViewCopyBody = {
  name: string;
};

/** Jackson {@code WRAP_ROOT_VALUE} root for {@code ViewCopy}. */
export const VIEW_COPY_ROOT = "ViewCopy";

/**
 * Build the wire JSON body for the views copy endpoint under
 * {@link VIEW_COPY_ROOT}. A flat body fails server UNWRAP_ROOT_VALUE.
 */
export function wrapViewCopyForWire(body: ViewCopyBody): Record<string, ViewCopyBody> {
  return { [VIEW_COPY_ROOT]: { name: body.name.trim() } };
}

/**
 * POST /services/views/{idOrName}/copy — Admin. Copies type, label,
 * description, display format, custom URL, FTS/folder-scope options, and field
 * criteria into a new unique view. Packaged/system standard views can be cloned
 * into editable user copies; protected Inbox-family views cannot (409). The
 * source is not locked or modified. Duplicate name is 409; invalid name is 400;
 * missing source is 404. Empty {@code idOrName} rejects client-side.
 */
export async function copyView(idOrName: string, newName: string): Promise<ViewDef> {
  const key = (idOrName ?? "").trim();
  if (!key) {
    throw new Error("View id or name is required");
  }
  const payload = await post<unknown>(
    `${PATHS.VIEWS}/${encodeURIComponent(key)}/copy`,
    wrapViewCopyForWire({ name: newName }),
  );
  return withGaps(unwrapViewDef(payload));
}
