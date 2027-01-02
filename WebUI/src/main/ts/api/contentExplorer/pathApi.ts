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

/**
 * Typed client for the sitemanage path management REST surface used by the
 * modern React Content Explorer (feature 992-react-content-explorer) and the
 * reusable Content Browser (US2).
 *
 * <p>Contracts: see {@code specs/992-react-content-explorer/contracts/path-api.md}.
 * Server provider: {@code projects/sitemanage} {@code PSPathService}.</p>
 *
 * <p>This module is intentionally thin: it maps the documented contract to a
 * typed TS surface and delegates transport to {@link get} / {@link post}
 * (CSRF + JSON + error normalization). It does <em>not</em> invent fields —
 * when a new server field is required, align types to the live
 * {@code PSPathItem} / {@code PSPagedItemList} / {@code PSFolderProperties}
 * DTOs per constitution II (Evidence Over Invention).</p>
 *
 * <p><strong>DTO wrapper handling (CRITICAL):</strong> the server's
 * {@code PSPathItemList} extends {@code ArrayList<PSPathItem>} and
 * {@code PSPagedItemList} has {@code @JsonRootName("PagedItemList")}, so
 * their wire format is:</p>
 * <ul>
 *   <li>{@code {"PathItem": [...]}} for list endpoints ({@code findChildren})</li>
 *   <li>{@code {"PagedItemList": {"childrenInPage": [...], "childrenCount", "startIndex", ...}}} for paginated endpoints ({@code paginatedFolder})</li>
 *   <li>{@code {"PathItem": {...}}} for single-item endpoints ({@code findItemByPath}, {@code findItemById}, {@code addNewFolder}, {@code renameFolder})</li>
 * </ul>
 * <p>The functions below unwrap these JSON envelopes so callers receive the
 * typed TS surface. The wrapper keys are derived from the server DTOs
 * ({@code @JsonRootName} / {@code @XmlRootElement}); do not invent field
 * names. Per constitution II (Evidence Over Invention), align with the live
 * DTOs in {@code projects/sitemanage/src/main/java/}.</p>
 */

import {
  del,
  formatApiError,
  get,
  isApiError,
  post,
  put,
  type ApiError,
} from "../client";
import { PATHS } from "../paths";
import { normalizeListedPathItem } from "./pathItemId";
import type {
  PSPathItem,
  PSPagedResult,
  PSFolderPermission,
  PSFolderProperties,
  PSPrincipal,
  PSRenameFolderItem,
  PSMoveFolderItem,
  PSCopyRequest,
} from "./types";

export interface PaginatedFolderParams {
  startIndex: number;
  maxResults: number;
  sortColumn?: string;
  sortOrder?: "asc" | "desc";
  child?: boolean;
  displayFormatId?: string;
  category?: string;
  type?: string;
}

/**
 * Pathmanagement {@code displayFormatId} is JAX-RS {@code Integer}.
 * Names (e.g. {@code FolderList}) and {@code 0} are not valid ids.
 */
export function isNumericDisplayFormatId(
  id: string | null | undefined,
): boolean {
  if (id == null) {
    return false;
  }
  return /^[1-9]\d*$/.test(String(id).trim());
}

/** Wrapper shapes for endpoints that return DTOs. These are internal —
 * the typed API functions below unwrap and return the inner type. */
interface PSPathItemListResponse {
  PathItem: PSPathItem[];
}
interface PSPagedItemListResponse {
  PagedItemList: import("./types").PSPagedItemList;
}
interface PSPathItemResponse {
  PathItem: PSPathItem;
}

/**
 * Join a pathmanagement base URL with an {@link encodePath} suffix.
 *
 * <p>{@code base} must already be the resource root <em>without</em> a
 * trailing slash (e.g. {@code …/path/folder}); this helper appends exactly
 * one {@code /} then the encoded suffix. An empty suffix (CMS root {@code /})
 * yields {@code base/} so the server sees {@code folder/}, never
 * {@code folder//} or {@code folder//Sites}.</p>
 *
 * <p>Exported for unit tests that lock the double-slash regression.</p>
 */
export function joinPathUrl(base: string, path: string): string {
  const safe = encodePath(path);
  return safe ? `${base}/${safe}` : `${base}/`;
}

/**
 * List folder children (small folders). For large folders use
 * {@link paginatedFolder}.
 *
 * <p>Server response shape: {@code {"PathItem": [...]}} (the
 * {@code PSPathItemList} DTO is an {@code ArrayList<PSPathItem>} subclass;
 * JAX-RS serializes ArrayList subclasses as a JSON object with a key
 * matching the DTO's local element name — Evidence Over Invention: do not
 * invent alternate bare-array wire shapes).</p>
 */
function isPathItemErrorEnvelope(item: unknown): boolean {
  if (item == null || typeof item !== "object") {
    return false;
  }
  const rec = item as Record<string, unknown>;
  const errors = rec.Errors ?? rec.errors;
  const hasPath = typeof rec.path === "string" && rec.path.length > 0;
  const hasName = typeof rec.name === "string" && rec.name.length > 0;
  return !!errors && !hasPath && !hasName;
}

/**
 * Treat a {@code PathItem} payload that is actually a PSErrors envelope as a
 * failure so the Explorer tree shows an error instead of an empty panel (#3196).
 */
export function unwrapPathItemList(res: PSPathItemListResponse | null | undefined): PSPathItem[] {
  const items = res?.PathItem;
  if (!items) {
    return [];
  }
  const list = Array.isArray(items) ? items : [items];
  if (list.length > 0 && list.every(isPathItemErrorEnvelope)) {
    const err: ApiError = {
      status: 500,
      statusText: "Internal Server Error",
      body: res,
    };
    throw err;
  }
  return list.map(normalizeListedPathItem);
}

export async function findChildren(path: string): Promise<PSPathItem[]> {
  const res = await get<PSPathItemListResponse>(
    joinPathUrl(PATHS.PATH_FOLDER, path),
  );
  return unwrapPathItemList(res);
}

/**
 * Paged children loader — required for SC-005 large-folder performance gate.
 * Server-side pagination avoids loading the full child set; the client
 * applies virtualization on top (see plan.md Performance Goals).
 *
 * <p>Server response shape: {@code {"PagedItemList": {childrenInPage: [...],
 * childrenCount, startIndex, firstItemId, ...}}} — {@code PSPagedItemList}
 * has {@code @JsonRootName("PagedItemList")} and exposes the children
 * array as {@code childrenInPage}.</p>
 */
export async function paginatedFolder(
  path: string,
  params: PaginatedFolderParams,
): Promise<PSPagedResult> {
  const q = new URLSearchParams();
  q.set("startIndex", String(params.startIndex));
  q.set("maxResults", String(params.maxResults));
  if (params.sortColumn) q.set("sortColumn", params.sortColumn);
  if (params.sortOrder) q.set("sortOrder", params.sortOrder);
  if (params.child !== undefined) q.set("child", String(params.child));
  if (isNumericDisplayFormatId(params.displayFormatId)) {
    q.set("displayFormatId", String(params.displayFormatId).trim());
  }
  if (params.category) q.set("category", params.category);
  if (params.type) q.set("type", params.type);
  const res = await get<PSPagedItemListResponse>(
    `${joinPathUrl(PATHS.PATH_PAGINATED_FOLDER, path)}?${q.toString()}`,
  );
  // Normalize wire shape (childrenInPage + childrenCount + startIndex
  // under "PagedItemList") into the client-facing shape (children +
  // totalCount + startIndex). See PSPagedItemList for the server DTO.
  const paged = res?.PagedItemList;
  if (!paged) {
    return { children: [], totalCount: 0, startIndex: params.startIndex };
  }
  return {
    children: (paged.childrenInPage ?? []).map(normalizeListedPathItem),
    totalCount: paged.childrenCount ?? undefined,
    startIndex: paged.startIndex ?? params.startIndex,
  };
}

/**
 * Whether {@code path} has a non-empty pathmanagement {@code /path/item/{path}}
 * suffix. CMS root {@code /} (and blank) encode to {@code …/path/item/} which
 * the server rejects as HTTP 400 "Invalid path" (#3468 / #3458).
 */
export function isPathItemLookupPath(
  path: string | null | undefined,
): boolean {
  if (path == null) {
    return false;
  }
  return encodePath(String(path)) !== "";
}

export async function findItemByPath(path: string): Promise<PSPathItem> {
  // Every caller (security folder-id, editor host, Refresh) must skip root —
  // defaultResolveFolderId alone still left live H2 probing path/item/ (#3468).
  if (!isPathItemLookupPath(path)) {
    return {} as PSPathItem;
  }
  const res = await get<PSPathItemResponse>(joinPathUrl(PATHS.PATH_ITEM, path));
  const item = res?.PathItem ?? ({} as PSPathItem);
  return normalizeListedPathItem(item);
}

export async function findItemById(id: string): Promise<PSPathItem> {
  const res = await get<PSPathItemResponse>(
    `${PATHS.PATH_ITEM_ID}/${encodeURIComponent(id)}`,
  );
  const item = res?.PathItem ?? ({} as PSPathItem);
  return normalizeListedPathItem(item);
}

export async function addNewFolder(
  path: string,
  name: string,
): Promise<PSPathItem> {
  const res = await get<PSPathItemResponse>(
    `${joinPathUrl(PATHS.PATH_ADD_NEW_FOLDER, path)}?name=${encodeURIComponent(name)}`,
  );
  return res?.PathItem ?? ({} as PSPathItem);
}

export const CREATE_FOLDER_REQUEST_ROOT = "CreateFolderRequest";

export type CreateFolderRequestEnvelope = {
  CreateFolderRequest: { parentPath: string; name: string };
};

export function wrapCreateFolderRequest(body: {
  parentPath: string;
  name: string;
}): CreateFolderRequestEnvelope {
  const parentPath = String(body.parentPath ?? "").trim();
  const folderName = String(body.name ?? "").trim();
  if (!parentPath) {
    throw new Error("createFolder requires parentPath");
  }
  if (!folderName) {
    throw new Error("createFolder requires name");
  }
  return { CreateFolderRequest: { parentPath, name: folderName } };
}

function unwrapCreatedFolder(raw: unknown): PSPathItem {
  const rec =
    raw != null && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const inner =
    rec.Folder && typeof rec.Folder === "object"
      ? (rec.Folder as Record<string, unknown>)
      : rec;
  const name = String(inner.name ?? "").trim();
  const path = String(inner.path ?? "").trim();
  const id = String(inner.id ?? "").trim();
  return {
    id,
    path,
    name,
    type: "folder",
    accessLevel: String(inner.accessLevel ?? "WRITE"),
  } as PSPathItem;
}

/**
 * Create a folder via public REST {@code POST /folders/create} (#4637).
 */
export async function createFolder(body: {
  parentPath: string;
  name: string;
}): Promise<PSPathItem> {
  const res = await post<unknown>(
    PATHS.FOLDERS_CREATE,
    wrapCreateFolderRequest(body),
  );
  return unwrapCreatedFolder(res);
}

/**
 * Jackson / JAXB root for sitemanage {@code PSRenameFolderItem}
 * ({@code @XmlRootElement(name = "RenameFolderItem")}). The Java field is
 * {@code name}, not the SPA alias {@code newName}.
 */
export const RENAME_FOLDER_ITEM_ROOT = "RenameFolderItem";

function withFolderTrailingSlash(path: string): string {
  const p = String(path || "").trim();
  if (!p || p === "/") {
    return p;
  }
  return p.endsWith("/") ? p : `${p}/`;
}

export async function renameFolder(
  body: PSRenameFolderItem,
): Promise<PSPathItem> {
  const path = withFolderTrailingSlash(String(body.path ?? "").trim());
  const name = String(body.newName ?? "").trim();
  const res = await post<PSPathItemResponse>(PATHS.PATH_RENAME_FOLDER, {
    [RENAME_FOLDER_ITEM_ROOT]: { path, name },
  });
  return res?.PathItem ?? ({} as PSPathItem);
}

/**
 * Jackson / JAXB root for sitemanage {@code PSMoveFolderItem}
 * ({@code @XmlRootElement(name = "MoveFolderItem")}). CXF JAXB rejects a
 * bare {@code sourcePath} field (#3362).
 */
export const MOVE_FOLDER_ITEM_ROOT = "MoveFolderItem";

/** Wire envelope required by WRAP_ROOT_VALUE / JAXB on moveItem. */
export type MoveFolderItemEnvelope = {
  MoveFolderItem: { itemPath: string; targetFolderPath: string };
};

/**
 * Jackson / JAXB root for rest {@code CopyFolderItemRequest}. Public copy
 * lives on {@code POST /rest/folders/copy/folder} — not moveItem.
 */
export const COPY_FOLDER_ITEM_REQUEST_ROOT = "CopyFolderItemRequest";

export type CopyFolderItemRequestEnvelope = {
  CopyFolderItemRequest: { itemPath: string; targetFolderPath: string };
};

function withFinderLeadingSlash(path: string): string {
  const p = String(path || "").trim().replace(/\\/g, "/");
  if (!p) return p;
  return p.startsWith("/") ? p : `/${p}`;
}

function resolveFolderItemPaths(
  body: PSMoveFolderItem | PSCopyRequest,
  op: string,
): { itemPath: string; targetFolderPath: string } {
  const itemPath = String(body.itemPath ?? body.sourcePath ?? "").trim();
  const targetFolderPath = String(
    body.targetFolderPath ?? body.targetPath ?? "",
  ).trim();
  if (!itemPath) {
    throw new Error(`${op} requires itemPath (or sourcePath)`);
  }
  if (!targetFolderPath) {
    throw new Error(`${op} requires targetFolderPath (or targetPath)`);
  }
  return { itemPath, targetFolderPath };
}

function resolveMoveFolderItemPaths(
  body: PSMoveFolderItem,
): { itemPath: string; targetFolderPath: string } {
  const resolved = resolveFolderItemPaths(body, "moveItem");
  return {
    itemPath: withFinderLeadingSlash(resolved.itemPath),
    targetFolderPath: withFinderLeadingSlash(resolved.targetFolderPath),
  };
}

/**
 * Wrap move fields under {@link MOVE_FOLDER_ITEM_ROOT}. Maps SPA
 * {@code sourcePath}/{@code targetPath} to server {@code itemPath}/
 * {@code targetFolderPath}. Finder {@code /Assets} and {@code /Sites}
 * stay as posted; {@code PSPathItemService#moveItem} runs
 * {@code getFolderPath} so {@code folderHelper} sees {@code //} (#3655).
 * Never includes {@code copy} or a bare {@code sourcePath} root.
 */
export function wrapMoveFolderItem(
  request: PSMoveFolderItem | MoveFolderItemEnvelope,
): MoveFolderItemEnvelope {
  const rec = asRecord(request);
  if (rec != null) {
    const nested = rec[MOVE_FOLDER_ITEM_ROOT];
    if (asRecord(nested) != null) {
      return {
        MoveFolderItem: resolveMoveFolderItemPaths(nested as PSMoveFolderItem),
      };
    }
  }
  return {
    MoveFolderItem: resolveMoveFolderItemPaths(request as PSMoveFolderItem),
  };
}

/**
 * Wrap copy fields under {@link COPY_FOLDER_ITEM_REQUEST_ROOT} for
 * {@code FoldersResource} copy endpoints.
 */
export function wrapCopyFolderItemRequest(
  request: PSCopyRequest | CopyFolderItemRequestEnvelope,
): CopyFolderItemRequestEnvelope {
  const rec = asRecord(request);
  if (rec != null) {
    const nested = rec[COPY_FOLDER_ITEM_REQUEST_ROOT];
    if (asRecord(nested) != null) {
      return {
        CopyFolderItemRequest: resolveFolderItemPaths(
          nested as PSCopyRequest,
          "copyFolder",
        ),
      };
    }
  }
  return {
    CopyFolderItemRequest: resolveFolderItemPaths(
      request as PSCopyRequest,
      "copyFolder",
    ),
  };
}

export async function moveItem(body: PSMoveFolderItem): Promise<void> {
  await post<PSPathItemResponse>(PATHS.PATH_MOVE_ITEM, wrapMoveFolderItem(body));
}

/**
 * Copy a folder via public REST {@code POST /folders/copy/folder}.
 * {@code PSMoveFolderItem} is move-only — do not invent {@code copy} on it.
 *
 * @returns the created folder name from the Status message
 * (server-uniquified on conflict, #6255), or {@code null} when the response
 * carries no name. Callers fall back to the source display name.
 */
export async function copyFolder(body: PSCopyRequest): Promise<string | null> {
  const res = await post<unknown>(
    PATHS.FOLDERS_COPY_FOLDER,
    wrapCopyFolderItemRequest(body),
  );
  return extractCopyFolderCreatedName(res);
}

/**
 * Read the created folder name from the copy/folder Status body. The service
 * wraps the Status as {@code {"status": {"message", "statusCode"}}}; accept a
 * bare {@code {"message"}} shape too so mocked transports keep working.
 */
function extractCopyFolderCreatedName(res: unknown): string | null {
  const root = asRecord(res);
  const candidates = [
    root?.["message"],
    asRecord(root?.["status"])?.["message"],
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }
  return null;
}

/**
 * Copy a non-folder item via {@code POST /folders/copy/item}.
 */
export async function copyFolderItem(body: PSCopyRequest): Promise<void> {
  await post<void>(PATHS.FOLDERS_COPY_ITEM, wrapCopyFolderItemRequest(body));
}

/**
 * Move a folder via public REST {@code POST /folders/move/folder}
 * ({@code FoldersResource#moveFolder}). Distinct from
 * {@code POST /folders/move/item} (#4601) — callers must route a folder
 * to {@link moveFolder} and a page / file / asset to {@link moveFolderItem}.
 */
export async function moveFolder(body: PSMoveFolderItem): Promise<void> {
  await post<void>(PATHS.FOLDERS_MOVE_FOLDER, wrapMoveFolderItem(body));
}

/**
 * Move a non-folder item via {@code POST /folders/move/item}
 * ({@code FoldersResource#moveFolderItem}). 404 (source or destination
 * missing), 403 (not Admin), and 409 (destination conflict) are surfaced
 * by the REST layer as the matching HTTP statuses so Explorer can show
 * the correct error toast instead of treating the move as success
 * (#4601).
 */
export async function moveFolderItem(body: PSMoveFolderItem): Promise<void> {
  await post<void>(PATHS.FOLDERS_MOVE_ITEM, wrapMoveFolderItem(body));
}

/**
 * Link an existing item into another folder without cloning it via
 * {@code POST /folders/link/item} ({@code FoldersResource#linkFolderItem},
 * #8205). The item keeps its existing folders and gains the target as an
 * additional parent. 404 (item or folder missing), 403 (not Admin), and
 * 409 (already linked) surface as the matching HTTP statuses.
 */
export async function linkFolderItem(body: PSMoveFolderItem): Promise<void> {
  await post<void>(PATHS.FOLDERS_LINK_ITEM, wrapMoveFolderItem(body));
}

/**
 * Remove an item from one folder without recycling it via
 * {@code POST /folders/unlink/item} ({@code FoldersResource#unlinkFolderItem},
 * #8205). The content item itself is preserved. Unlinking the last folder
 * is 409; missing item or folder is 404; non-admin is 403.
 */
export async function unlinkFolderItem(body: PSMoveFolderItem): Promise<void> {
  await post<void>(PATHS.FOLDERS_UNLINK_ITEM, wrapMoveFolderItem(body));
}

export const RENAME_FOLDER_ITEM_REQUEST_ROOT = "RenameFolderItemRequest";

export type RenameFolderItemRequestEnvelope = {
  RenameFolderItemRequest: { itemPath: string; newName: string };
};

export function wrapRenameFolderItemRequest(
  request: { itemPath?: string; path?: string; newName?: string } | RenameFolderItemRequestEnvelope,
): RenameFolderItemRequestEnvelope {
  const rec = asRecord(request);
  if (rec != null) {
    const nested = rec[RENAME_FOLDER_ITEM_REQUEST_ROOT];
    if (asRecord(nested) != null) {
      const n = nested as { itemPath?: string; path?: string; newName?: string };
      const itemPath = String(n.itemPath ?? n.path ?? "").trim();
      const newName = String(n.newName ?? "").trim();
      if (!itemPath) {
        throw new Error("renameFolderItem requires itemPath");
      }
      if (!newName) {
        throw new Error("renameFolderItem requires newName");
      }
      return { RenameFolderItemRequest: { itemPath, newName } };
    }
  }
  const itemPath = String(
    (request as { itemPath?: string; path?: string }).itemPath ??
      (request as { path?: string }).path ??
      "",
  ).trim();
  const newName = String((request as { newName?: string }).newName ?? "").trim();
  if (!itemPath) {
    throw new Error("renameFolderItem requires itemPath");
  }
  if (!newName) {
    throw new Error("renameFolderItem requires newName");
  }
  return { RenameFolderItemRequest: { itemPath, newName } };
}

/**
 * Rename a non-folder item via {@code POST /folders/rename/item}.
 * Folders stay on {@link renameFolder}.
 */
export async function renameFolderItem(body: {
  itemPath?: string;
  path?: string;
  newName: string;
}): Promise<void> {
  await post<void>(PATHS.FOLDERS_RENAME_ITEM, wrapRenameFolderItemRequest(body));
}

function encodeItemPropertiesPath(itemPath: string): string {
  const trimmed = String(itemPath ?? "").replace(/^\/+/, "").trim();
  return trimmed
    .split("/")
    .filter((seg) => seg.length > 0)
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

export function wrapItemPropertiesRequest(body: {
  itemPath: string;
  name: string;
  displayTitle?: string | null;
}): { ItemPropertiesRequest: { itemPath: string; name: string; displayTitle?: string } } {
  const itemPath = String(body.itemPath ?? "").trim();
  const name = String(body.name ?? "").trim();
  if (!itemPath) {
    throw new Error("saveItemProperties requires itemPath");
  }
  if (!name) {
    throw new Error("saveItemProperties requires name");
  }
  const displayTitle =
    body.displayTitle == null ? undefined : String(body.displayTitle);
  return {
    ItemPropertiesRequest: {
      itemPath,
      name,
      ...(displayTitle !== undefined ? { displayTitle } : {}),
    },
  };
}

/** Full item metadata carried by {@code GET /rest/folders/item-properties} (#8113). */
export interface ItemProperties {
  itemPath?: string;
  name?: string;
  displayTitle?: string | null;
  contentType?: string;
  contentTypeLabel?: string;
  workflow?: string;
  state?: string;
  checkoutUser?: string;
  author?: string;
  lastModifier?: string;
  createdDate?: string;
  lastModifiedDate?: string;
  lastPublishedDate?: string;
  scheduledPublishDate?: string;
  scheduledUnpublishDate?: string;
  size?: string;
  summary?: string;
}

function readOptionalString(src: Record<string, unknown>, key: string): string | undefined {
  const value = src[key];
  if (typeof value !== "string" || value.trim() === "") {
    return undefined;
  }
  return value;
}

function unwrapItemProperties(raw: unknown): ItemProperties {
  if (raw == null || typeof raw !== "object") {
    return {};
  }
  const rec = raw as Record<string, unknown>;
  const nested = rec.ItemProperties;
  const src =
    nested != null && typeof nested === "object"
      ? (nested as Record<string, unknown>)
      : rec;
  return {
    itemPath: typeof src.itemPath === "string" ? src.itemPath : undefined,
    name: typeof src.name === "string" ? src.name : undefined,
    displayTitle:
      typeof src.displayTitle === "string" ? src.displayTitle : null,
    contentType: readOptionalString(src, "contentType"),
    contentTypeLabel: readOptionalString(src, "contentTypeLabel"),
    workflow: readOptionalString(src, "workflow"),
    state: readOptionalString(src, "state"),
    checkoutUser: readOptionalString(src, "checkoutUser"),
    author: readOptionalString(src, "author"),
    lastModifier: readOptionalString(src, "lastModifier"),
    createdDate: readOptionalString(src, "createdDate"),
    lastModifiedDate: readOptionalString(src, "lastModifiedDate"),
    lastPublishedDate: readOptionalString(src, "lastPublishedDate"),
    scheduledPublishDate: readOptionalString(src, "scheduledPublishDate"),
    scheduledUnpublishDate: readOptionalString(src, "scheduledUnpublishDate"),
    size: readOptionalString(src, "size"),
    summary: readOptionalString(src, "summary"),
  };
}

/** GET {@code /rest/folders/item-properties/{path}} (#4701, #8113). */
export async function getItemProperties(itemPath: string): Promise<ItemProperties> {
  const path = String(itemPath ?? "").trim();
  if (!path) {
    throw new Error("getItemProperties requires itemPath");
  }
  const raw = await get<unknown>(
    `${PATHS.FOLDERS_ITEM_PROPERTIES}/${encodeItemPropertiesPath(path)}`,
  );
  return unwrapItemProperties(raw);
}

/** POST {@code /rest/folders/item-properties} (#4701, #8113). */
export async function saveItemProperties(body: {
  itemPath: string;
  name: string;
  displayTitle?: string | null;
}): Promise<ItemProperties> {
  const raw = await post<unknown>(
    PATHS.FOLDERS_ITEM_PROPERTIES,
    wrapItemPropertiesRequest(body),
  );
  return unwrapItemProperties(raw);
}

/**
 * Jackson / JAXB root for sitemanage {@code PSDeleteFolderCriteria}
 * ({@code @XmlRootElement(name = "DeleteFolderCriteria")}).
 * {@code PSPathService#deleteFolderService} has no {@code /path/delete/{path}}
 * resource — product Delete must POST this envelope (#3646).
 */
export const DELETE_FOLDER_CRITERIA_ROOT = "DeleteFolderCriteria";

export type DeleteFolderSkipItems = "YES" | "NO" | "EMPTY";

export type DeleteFolderOptions = {
  guid?: string;
  shouldPurge?: boolean;
  skipItems?: DeleteFolderSkipItems;
};

export type DeleteFolderCriteriaFields = {
  path: string;
  skipItems: DeleteFolderSkipItems;
  shouldPurge: boolean;
  guid: string;
};

export type DeleteFolderCriteriaEnvelope = {
  DeleteFolderCriteria: DeleteFolderCriteriaFields;
};

/**
 * Pathmanagement {@code PSDeleteFolderCriteria.guid} is only used for audit
 * {@code getContentId}. Empty string is required (null NPEs
 * {@code getGuid().isEmpty()}); non-GUID SPA ids must not be sent.
 */
export function folderDeleteGuid(raw: unknown): string {
  const g = String(raw ?? "").trim();
  return /^\d+-\d+(-\d+)*$/.test(g) ? g : "";
}

/**
 * Wrap pathmanagement folder delete. Always send {@code guid} (empty string
 * when unknown) — {@code getGuid().isEmpty()} NPEs on a null guid.
 */
export function wrapDeleteFolderCriteria(
  path: string,
  options?: DeleteFolderOptions,
): DeleteFolderCriteriaEnvelope {
  return {
    DeleteFolderCriteria: {
      path: withFolderTrailingSlash(String(path ?? "").trim()),
      skipItems: options?.skipItems ?? "NO",
      shouldPurge: Boolean(options?.shouldPurge),
      guid: folderDeleteGuid(options?.guid),
    },
  };
}

/**
 * Recycle (default) or purge a folder via {@code POST …/path/deleteFolder}.
 */
export async function deleteItem(
  path: string,
  options?: DeleteFolderOptions,
): Promise<void> {
  await post<unknown>(
    PATHS.PATH_DELETE_FOLDER,
    wrapDeleteFolderCriteria(path, options),
  );
}

/**
 * Recycle a page/file/asset via {@code DELETE /rest/folders/item/{path}}.
 */
export function foldersDeleteItemUrl(itemPath: string): string {
  const trimmed = String(itemPath ?? "")
    .trim()
    .replace(/^\/+/, "");
  const encoded = trimmed
    .split("/")
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  return `${PATHS.FOLDERS_DELETE_ITEM}/${encoded}`;
}

export async function deleteFolderItem(itemPath: string): Promise<void> {
  await del<unknown>(foldersDeleteItemUrl(itemPath));
}

/**
 * Restore a recycled item/folder via {@code PUT /rest/folders/recycle/restore/{guid}}.
 */
export function foldersRestoreItemUrl(
  guid: string,
  targetFolderPath?: string,
): string {
  const id = encodeURIComponent(String(guid ?? "").trim());
  const base = `${PATHS.FOLDERS_RESTORE_ITEM}/${id}`;
  const target = String(targetFolderPath ?? "").trim();
  return target ? `${base}?targetFolderPath=${encodeURIComponent(target)}` : base;
}

/**
 * Restore a recycled item/folder, optionally to an alternate live folder
 * (#9919). A blank target restores to the original parent folder.
 */
export async function restoreRecycledItem(
  guid: string,
  targetFolderPath?: string,
): Promise<void> {
  const id = String(guid ?? "").trim();
  if (!id) {
    throw Object.assign(new Error("guid is required"), {
      status: 404,
      statusText: "Not Found",
      body: {},
    });
  }
  await put<unknown>(foldersRestoreItemUrl(id, targetFolderPath), {});
}

/**
 * Permanently empty the recycle bin via {@code POST /rest/folders/recycle/empty}.
 * HTTP 403/404/409 propagate as {@link ApiError} and must not be treated as success.
 */
export async function emptyRecycleBin(): Promise<void> {
  await post<unknown>(PATHS.FOLDERS_EMPTY_RECYCLE, {});
}

/**
 * Permanently purge one recycled item via {@code DELETE /rest/folders/recycle/{guid}}.
 * HTTP 403/404/409 propagate as {@link ApiError}.
 */
export function foldersPurgeItemUrl(guid: string): string {
  const id = encodeURIComponent(String(guid ?? "").trim());
  return `${PATHS.FOLDERS_PURGE_ITEM}/${id}`;
}

export async function purgeRecycledItem(guid: string): Promise<void> {
  const id = String(guid ?? "").trim();
  if (!id) {
    throw Object.assign(new Error("guid is required"), {
      status: 404,
      statusText: "Not Found",
      body: {},
    });
  }
  await del<unknown>(foldersPurgeItemUrl(id));
}

/**
 * Jackson {@code @JsonRootName("FolderProperties")} for sitemanage
 * {@code PSFolderProperties}. {@code JacksonContextResolver} enables
 * WRAP_ROOT_VALUE / UNWRAP_ROOT_VALUE, so GET responses and POST bodies use
 * {@code { "FolderProperties": { ... } }} (same class of wire contract as
 * {@code UserPreference} / #2708 / #2749).
 */
export const FOLDER_PROPERTIES_ROOT = "FolderProperties";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

/**
 * Normalize a folderProperties GET response (or already-flat object) to a
 * client {@link PSFolderProperties}. Prefers the Jackson root wrap; accepts a
 * flat body for tests / legacy callers.
 *
 * @returns unwrapped props, or {@code null} when the payload has neither a
 *   FolderProperties root nor a flat {@code id} field.
 */
export function unwrapFolderProperties(
  data: unknown,
): PSFolderProperties | null {
  const root = asRecord(data);
  if (!root) {
    return null;
  }
  const nested = asRecord(root[FOLDER_PROPERTIES_ROOT]);
  if (nested && (typeof nested.id === "string" || typeof nested.name === "string")) {
    return normalizeFolderProperties(nested);
  }
  // Flat body (unit tests, already-unwrapped). Require an id so a bare
  // envelope mis-shape is not treated as success.
  if (typeof root.id === "string" || typeof root.name === "string") {
    return normalizeFolderProperties(root);
  }
  return null;
}

/**
 * JAXB+Jackson may wrap principal lists as {@code { Principal: [...] }} or a
 * single object. Folder Security maps these lists — a non-array crashes the
 * panel (#3206).
 */
export function unwrapPrincipalList(value: unknown): PSPrincipal[] {
  if (value == null) {
    return [];
  }
  if (Array.isArray(value)) {
    return value.filter(isPrincipalLike);
  }
  const rec = asRecord(value);
  if (!rec) {
    return [];
  }
  const wrapped = rec.Principal ?? rec.principal;
  if (wrapped != null) {
    return unwrapPrincipalList(wrapped);
  }
  if (isPrincipalLike(rec)) {
    return [rec as PSPrincipal];
  }
  return [];
}

function isPrincipalLike(value: unknown): value is PSPrincipal {
  if (value == null || typeof value !== "object") {
    return false;
  }
  const name = (value as PSPrincipal).name;
  return typeof name === "string" && name.length > 0;
}

function normalizeFolderProperties(
  raw: Record<string, unknown>,
): PSFolderProperties {
  const props = { ...raw } as unknown as PSFolderProperties;
  const permRaw = asRecord(raw.permission);
  if (permRaw) {
    props.permission = {
      ...(permRaw as unknown as PSFolderPermission),
      adminPrincipals: unwrapPrincipalList(permRaw.adminPrincipals),
      writePrincipals: unwrapPrincipalList(permRaw.writePrincipals),
      readPrincipals: unwrapPrincipalList(permRaw.readPrincipals),
      viewPrincipals: unwrapPrincipalList(permRaw.viewPrincipals),
    };
  }
  return props;
}

/**
 * Wrap flat folder properties for POST {@code saveFolderProperties}.
 * Server UNWRAP_ROOT_VALUE rejects a bare object without the
 * {@code FolderProperties} root (#2749 — null id / Validate.notNull).
 */
export function wrapFolderProperties(
  props: PSFolderProperties,
): Record<string, PSFolderProperties> {
  return { [FOLDER_PROPERTIES_ROOT]: props };
}

export async function folderProperties(
  id: string,
): Promise<PSFolderProperties> {
  if (id == null || String(id).trim().length === 0) {
    throw new Error("folderProperties requires a non-empty folder id");
  }
  const raw = await get<unknown>(
    `${PATHS.PATH_FOLDER_PROPERTIES}/${encodeURIComponent(id)}`,
  );
  const props = unwrapFolderProperties(raw);
  if (!props) {
    throw new Error(
      `folderProperties: response missing ${FOLDER_PROPERTIES_ROOT} (or flat id) for id=${id}`,
    );
  }
  return props;
}

export async function saveFolderProperties(
  props: PSFolderProperties,
): Promise<void> {
  if (props == null || props.id == null || String(props.id).trim().length === 0) {
    throw new Error("saveFolderProperties requires props.id");
  }
  // Ensure permission is present so server setFolderPermission does not
  // Validate.notNull on a null PSFolderPermission (#2749).
  const body: PSFolderProperties = {
    ...props,
    permission: props.permission ?? { accessLevel: "ADMIN" },
  };
  try {
    await post<void>(PATHS.PATH_SAVE_FOLDER_PROPERTIES, wrapFolderProperties(body));
  } catch (err: unknown) {
    if (isApiError(err) && (err.status === 403 || err.status === 404)) {
      const fallback =
        err.status === 403
          ? "Not authorized to save folder ACL"
          : "Folder not found";
      throw new Error(formatApiError(err, fallback));
    }
    throw new Error(formatApiError(err, "Failed to save folder ACL"));
  }
}

export async function validatePath(path: string): Promise<string> {
  return get<string>(joinPathUrl(PATHS.PATH_VALIDATE, path));
}

export async function lastExisting(path: string): Promise<string> {
  return get<string>(joinPathUrl(PATHS.PATH_LAST_EXISTING, path));
}

/**
 * Encode each `/`-separated path segment with {@link encodeURIComponent} for
 * use as the JAX-RS `{path:.*}` suffix under `/pathmanagement/path/folder/…`.
 *
 * <p><strong>Leading/trailing slashes are stripped.</strong> Callers pass CMS
 * paths like {@code /Sites/} or {@code /} (from {@code PSPathItem.path}); the
 * server endpoint is mounted as {@code /folder/{path:.*}} and rejects a path
 * that starts with {@code /} (HTTP 400 "Invalid path") — so the wire form must
 * be {@code folder/Sites} or {@code folder/} (empty), never {@code folder//Sites}.
 */
export function encodePath(path: string): string {
  if (path === "") {
    return "";
  }
  return path
    .split("/")
    .filter((seg) => seg.length > 0)
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}
