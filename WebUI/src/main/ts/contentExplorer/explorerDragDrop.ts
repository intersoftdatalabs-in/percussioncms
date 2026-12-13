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
 * In-explorer drag-and-drop mapping (#8110, parent #4530).
 *
 * <p>Pure helpers shared by {@code ExplorerTree}, {@code DetailList}, and
 * {@code ContentExplorerShell}: serializing a multi-item internal drag,
 * parsing a drop back into items or OS files, validating the drop target
 * (self / descendant / read-only rejection), and routing an accepted drop
 * to the existing single-item move / copy / bulk-upload transports.
 * No new REST — move uses {@code POST /rest/folders/move/item} (pages,
 * files, assets) and {@code POST /rest/folders/move/folder} (folders),
 * copy uses {@code POST /rest/folders/copy/item} and
 * {@code POST /rest/folders/copy/folder}, and OS file drops use the
 * classic {@code /uploadAssetFile} multipart servlet.</p>
 */

import {
  parseFinderItemDrag,
  type DropDataLike,
} from "../architecture/landingPageDrop";
import { message } from "../i18n/message";
import { EXPLORER_MSG } from "./messages";
import {
  copyCheckedItemsToFolder,
  type MultiFolderCopyResult,
} from "./multiFolderCopy";
import { formatMoveItemError } from "./moveItemErrors";
import {
  moveCheckedItemsToFolder,
  type MultiFolderMoveResult,
} from "./multiFolderMove";
import { isFolder } from "./selection";
import type { PSPathItem } from "../api/contentExplorer/types";
import type { BulkUploadResult } from "../api/dashboard/shellGadgetsApi";

/** MIME for an internal multi-item Explorer drag (JSON array, see below). */
export const EXPLORER_ITEMS_DRAG_MIME =
  "application/x-percussion-explorer-items";

export interface ExplorerDragItem {
  id?: string | null;
  name?: string | null;
  path?: string | null;
  /** Repository form of the item path when the server provides one. */
  folderPath?: string | null;
  type?: string | null;
  category?: string | null;
}

/**
 * Canonical tree/drop path key. Mirrors
 * {@code normalizeExplorerTreePathKey} without importing
 * {@code ExplorerTree} (which imports this module for drop handlers —
 * an import back would be a module cycle). CMS paths are URL-style
 * {@code /} (not OS separators).
 */
export function normalizeExplorerDropPathKey(
  path: string | null | undefined,
): string {
  const raw = String(path ?? "").trim().replace(/\\/g, "/");
  if (!raw || raw === "/") {
    return "/";
  }
  let p = raw.replace(/^[A-Za-z]:/, "");
  while (p.startsWith("//")) {
    p = p.slice(1);
  }
  if (!p.startsWith("/")) {
    p = `/${p}`;
  }
  p = p.replace(/\/{2,}/g, "/");
  return p.replace(/\/+$/, "") || "/";
}

/** Parent of a canonical drop path ({@code /Sites/Foo} → {@code /Sites}). */
export function parentExplorerDropPath(
  path: string | null | undefined,
): string | null {
  const n = normalizeExplorerDropPathKey(path);
  if (n === "/") {
    return null;
  }
  const i = n.lastIndexOf("/");
  if (i <= 0) {
    return "/";
  }
  return n.slice(0, i) || "/";
}

/** JSON payload written on Explorer row dragstart (one or more items). */
export function serializeExplorerItemDrag(
  items: ReadonlyArray<ExplorerDragItem>,
): string {
  return JSON.stringify(
    items.map((item) => ({
      id: item.id ?? "",
      name: item.name ?? "",
      path: item.path ?? "",
      folderPath: item.folderPath ?? "",
      type: item.type ?? "",
      category: item.category ?? "",
    })),
  );
}

function toDragItem(record: Record<string, unknown>): ExplorerDragItem {
  return {
    id: record.id != null ? String(record.id) : null,
    name: record.name != null ? String(record.name) : null,
    path: record.path != null ? String(record.path) : null,
    folderPath:
      record.folderPath != null ? String(record.folderPath) : null,
    type: record.type != null ? String(record.type) : null,
    category: record.category != null ? String(record.category) : null,
  };
}

function parsePayloadText(raw: string): ExplorerDragItem[] | null {
  const t = String(raw ?? "").trim();
  if (!t) {
    return null;
  }
  try {
    const obj: unknown = JSON.parse(t);
    if (Array.isArray(obj)) {
      const out = obj
        .filter(
          (entry): entry is Record<string, unknown> =>
            entry != null &&
            typeof entry === "object" &&
            !Array.isArray(entry),
        )
        .map(toDragItem);
      return out.length > 0 ? out : null;
    }
    if (obj != null && typeof obj === "object") {
      return [toDragItem(obj as Record<string, unknown>)];
    }
    return null;
  } catch {
    return null;
  }
}

function readData(data: DropDataLike, format: string): string {
  try {
    return String(data.getData(format) ?? "");
  } catch {
    return "";
  }
}

/**
 * Parse an internal item drop. Prefers the multi-item Explorer MIME,
 * then the single-item Finder MIME / JSON / text fallbacks (compat with
 * drags started before this slice and with external Finder drags).
 * Returns {@code null} when no item payload is present (e.g. a pure
 * OS file drop — the file list is read from the drop event instead).
 */
export function parseExplorerItemDrag(
  data: DropDataLike | null | undefined,
): ExplorerDragItem[] | null {
  if (!data) {
    return null;
  }
  const own = parsePayloadText(readData(data, EXPLORER_ITEMS_DRAG_MIME));
  if (own) {
    return own;
  }
  const finder = parseFinderItemDrag(data);
  if (finder) {
    return [finder];
  }
  return (
    parsePayloadText(readData(data, "application/json")) ??
    parsePayloadText(readData(data, "text/plain"))
  );
}

/**
 * True when a dragover should be accepted (preventDefault + dropEffect):
 * OS files, the internal multi-item MIME, or a Finder/text item payload.
 */
export function explorerDragOverAccepts(
  types: ReadonlyArray<string> | null | undefined,
): boolean {
  const lower = (types ?? []).map((t) => String(t).toLowerCase());
  if (lower.length === 0) {
    return false;
  }
  // Item MIME acceptance lives in explorerDropHasItemTypes (single list);
  // dragover additionally accepts bare OS file lists.
  return (
    lower.includes("files") || explorerDropHasItemTypes(types)
  );
}

/**
 * True when a drop carries an item-payload MIME (internal Explorer, Finder,
 * JSON, or plain text) even when the payload itself no longer parses
 * (#8135). Tree/list drop handlers use this to surface an invalid-drop
 * status instead of silently ignoring an unparseable drag that dragover
 * accepted for compat (bare {@code text/plain} cannot be inspected on
 * dragover, so the feedback lands on drop).
 */
export function explorerDropHasItemTypes(
  types: ReadonlyArray<string> | null | undefined,
): boolean {
  const lower = (types ?? []).map((t) => String(t).toLowerCase());
  return (
    lower.includes(EXPLORER_ITEMS_DRAG_MIME.toLowerCase()) ||
    lower.includes("application/x-percussion-finder-page") ||
    lower.includes("application/x-percussion-finder-folder") ||
    lower.includes("application/x-percussion-finder-item") ||
    lower.includes("application/json") ||
    lower.includes("text/plain")
  );
}

/**
 * Theme-token routed drag-drop chrome (#8135). Every value keeps the
 * pre-token hex as the {@code var()} fallback so unthemed hosts render
 * identically while themed hosts follow {@code ui-themes} tokens
 * ({@code --color-primary}, {@code --color-success-surface},
 * {@code --color-danger-surface}, {@code --color-surface-alt},
 * {@code --color-text}). The bulk-confirm / multi-copy / multi-move banners
 * in {@code ContentExplorerShell} reuse these constants so status chrome
 * stays on tokens instead of raw hexes.
 */
export const EXPLORER_DROP_HIGHLIGHT_OUTLINE =
  "2px solid var(--color-primary, #1a73e8)";
export const EXPLORER_DROP_SUCCESS_BACKGROUND =
  "var(--color-success-surface, #ecfdf5)";
export const EXPLORER_DROP_ERROR_BACKGROUND =
  "var(--color-danger-surface, #fef2f2)";
export const EXPLORER_NEUTRAL_BACKGROUND =
  "var(--color-surface-alt, #f1f5f9)";
export const EXPLORER_DROP_STATUS_TEXT = "var(--color-text, #0f172a)";

/** Copy (vs move) when Ctrl / Cmd / Shift is held during the drop. */
export function explorerDropIsCopy(e: {
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}): boolean {
  return Boolean(e.ctrlKey || e.metaKey || e.shiftKey);
}

export type ExplorerDropRejectReason =
  | "empty"
  | "self"
  | "descendant"
  | "readOnly";

export interface ExplorerDropTarget {
  /** Finder/CMS path of the folder receiving the drop. */
  targetPath: string | null | undefined;
  /** ACL token of the target folder ({@code ADMIN} / {@code WRITE} / {@code READ}). */
  targetAccessLevel?: string | null;
  /**
   * True when the drop copies (Ctrl / Cmd / Shift held). Copies may
   * duplicate into the source's own parent (the server uniquifies);
   * plain moves onto the same parent are rejected as no-ops.
   */
  copy?: boolean;
}

function dropTargetWritable(level: string | null | undefined): boolean {
  if (level == null || String(level).trim() === "") {
    return true;
  }
  const token = String(level).trim().toUpperCase();
  return token === "ADMIN" || token === "WRITE";
}

function asPathItem(item: ExplorerDragItem): PSPathItem {
  return {
    id: item.id ?? "",
    path: item.path ?? "",
    name: item.name ?? "",
    type: (item.type ?? "") || undefined,
    category: (item.category ?? "") || undefined,
  } as PSPathItem;
}

/**
 * Validate an internal item drop against a folder target. Invalid drops
 * are rejected with accessible status feedback — never a silent no-op and
 * never a partial server round trip.
 */
export function validateExplorerDrop(
  items: ReadonlyArray<ExplorerDragItem> | null | undefined,
  target: ExplorerDropTarget,
): { ok: true } | { ok: false; reason: ExplorerDropRejectReason } {
  const list = (items ?? []).filter(
    (item) => String(item?.path ?? "").trim().length > 0,
  );
  if (list.length === 0) {
    return { ok: false, reason: "empty" };
  }
  const targetKey = normalizeExplorerDropPathKey(target.targetPath);
  if (!target.targetPath || String(target.targetPath).trim() === "") {
    return { ok: false, reason: "empty" };
  }
  if (!dropTargetWritable(target.targetAccessLevel)) {
    return { ok: false, reason: "readOnly" };
  }
  for (const item of list) {
    const copy = target.copy === true;
    // Both naming forms of the item: the finder path rows render and
    // the repository folderPath the server may carry. Finder
    // ({@code /Assets/…}) and repository ({@code //Folders/$System$/…})
    // forms of the same folder never match as raw strings, so every
    // check below runs against each known form (#8110 live-H2 finding:
    // dropping an asset onto its own repository-form parent must
    // reject, not POST a conflicting move).
    const forms = [item.path, item.folderPath]
      .map((p) => String(p ?? "").trim())
      .filter((p) => p.length > 0)
      .map((p) => normalizeExplorerDropPathKey(p));
    const selfHit = forms.some((form) => form === targetKey);
    const parentHit = forms.some(
      (form) => parentExplorerDropPath(form) === targetKey,
    );
    const descendantHit = forms.some(
      (form) => targetKey === form || targetKey.startsWith(`${form}/`),
    );
    if (isFolder(asPathItem(item))) {
      // A folder cannot contain itself under either naming form, copy
      // or move alike.
      if (descendantHit) {
        return { ok: false, reason: "descendant" };
      }
      // A plain move onto the folder's own parent would not move
      // anything; a copy there is an in-place duplicate (the server
      // uniquifies) and is allowed.
      if (!copy && parentHit) {
        return { ok: false, reason: "self" };
      }
      continue;
    }
    // A file dropped onto its own row target would not move anything.
    // A plain move onto its own parent folder is the same no-op; a copy
    // there is an in-place duplicate and is allowed.
    if (selfHit) {
      return { ok: false, reason: "self" };
    }
    if (!copy && parentHit) {
      return { ok: false, reason: "self" };
    }
  }
  return { ok: true };
}

/** Accessible rejection text for an invalid drop (never bare English chrome). */
export function formatExplorerDropRejection(
  reason: ExplorerDropRejectReason,
  targetPath: string | null | undefined,
  copy = false,
): string {
  const target = (targetPath ?? "").trim() || "/";
  switch (reason) {
    case "self":
      return copy
        ? message(EXPLORER_MSG.DROP_INVALID_SELF_COPY)
        : message(EXPLORER_MSG.DROP_INVALID_SELF);
    case "descendant":
      return (copy
        ? message(EXPLORER_MSG.DROP_INVALID_DESCENDANT_COPY)
        : message(EXPLORER_MSG.DROP_INVALID_DESCENDANT)
      ).replace("{path}", target);
    case "readOnly":
      return message(EXPLORER_MSG.DROP_INVALID_READONLY).replace(
        "{path}",
        target,
      );
    case "empty":
    default:
      return message(EXPLORER_MSG.DROP_INVALID_EMPTY);
  }
}

/**
 * Validate an OS file drop target before anything is posted. Read-only
 * folder rows (whose ACL the tree/list rows know) are rejected up front;
 * the open-folder background carries no ACL, so the server 403/404/409 is
 * surfaced per file by {@link formatExplorerUploadStatus} instead.
 */
export function validateExplorerUploadTarget(
  target: ExplorerDropTarget,
): { ok: true } | { ok: false; reason: ExplorerDropRejectReason } {
  const targetPath = (target.targetPath ?? "").trim();
  if (!targetPath) {
    return { ok: false, reason: "empty" };
  }
  if (!dropTargetWritable(target.targetAccessLevel)) {
    return { ok: false, reason: "readOnly" };
  }
  return { ok: true };
}

/** Bulk-upload asset type for a dropped file (images stay image assets). */
export type ExplorerUploadAssetType = "file" | "image";

/**
 * Derive the bulk-upload {@code assetType} from a dropped file: MIME
 * {@code image/*} wins, otherwise a known image extension, otherwise
 * the {@code file} default. Pure so Vitest can drive it without a DOM.
 */
export function explorerUploadAssetTypeForFile(file: {
  type?: string | null;
  name?: string | null;
}): ExplorerUploadAssetType {
  const mime = String(file?.type ?? "").trim().toLowerCase();
  if (mime.startsWith("image/")) {
    return "image";
  }
  const name = String(file?.name ?? "").trim().toLowerCase();
  if (/\.(png|jpe?g|gif|webp|svg|bmp|ico|avif|tiff?)$/.test(name)) {
    return "image";
  }
  return "file";
}

export interface ExplorerDropMoveTransports {
  moveItem: (sourcePath: string, targetFolderPath: string) => Promise<void>;
  moveFolder: (sourcePath: string, targetFolderPath: string) => Promise<void>;
}

/**
 * Move dropped items: non-folders reuse the multi-move batch (which names
 * skipped folders and per-row HTTP failures), folders go through the
 * folder move endpoint one by one. Continues after an HTTP failure so
 * earlier moves stay in the destination — never claims full success on a
 * partial result.
 */
export async function runExplorerDropMove(
  items: ReadonlyArray<ExplorerDragItem>,
  targetPath: string,
  transports: ExplorerDropMoveTransports,
): Promise<MultiFolderMoveResult> {
  const pathItems = items.map(asPathItem);
  const folders = pathItems.filter((item) => isFolder(item));
  const nonFolders = pathItems.filter((item) => !isFolder(item));
  const batch = await moveCheckedItemsToFolder(
    nonFolders,
    targetPath,
    transports.moveItem,
  );
  const movedNames = [...batch.movedNames];
  const failures = [...batch.failures];
  const target = targetPath.trim();
  for (const folder of folders) {
    const source = String(folder.path ?? "").trim();
    if (!source) {
      // validateExplorerDrop filters empty-path items before the shell
      // ever calls this transport, but a hand-crafted payload can still
      // reach here — record the row as a failure instead of POSTing a
      // folder move with an empty source path (#8135, parent #4530).
      failures.push({
        name:
          explorerDropDisplayName(folder) ||
          message(EXPLORER_MSG.MULTI_UNNAMED_ITEM),
        message: message(EXPLORER_MSG.ACTION_MOVE_NOT_FOUND),
      });
      continue;
    }
    const name = explorerDropDisplayName(folder);
    try {
      await transports.moveFolder(source, target);
      movedNames.push(name);
    } catch (err) {
      failures.push({ name, message: formatMoveItemError(err) });
    }
  }
  return {
    movedNames,
    skippedFolderNames: [...batch.skippedFolderNames],
    failures,
    fullSuccess: failures.length === 0 && movedNames.length > 0,
  };
}

export interface ExplorerDropCopyTransports {
  copyItem: (sourcePath: string, targetFolderPath: string) => Promise<void>;
  copyFolder: (
    sourcePath: string,
    targetFolderPath: string,
  ) => Promise<string | null>;
}

/**
 * Copy dropped items. Delegates to the multi-copy batch, which routes
 * folders through the folder deep-copy endpoint and pages/files/assets
 * through the item copy endpoint with per-row failure naming.
 */
export function runExplorerDropCopy(
  items: ReadonlyArray<ExplorerDragItem>,
  targetPath: string,
  transports: ExplorerDropCopyTransports,
): Promise<MultiFolderCopyResult> {
  return copyCheckedItemsToFolder(
    items.map(asPathItem),
    targetPath,
    transports.copyItem,
    transports.copyFolder,
  );
}

export type ExplorerUploadOutcome = "success" | "partial" | "none";

/** Status text for an OS file drop. Partial failures never read as success. */
export function formatExplorerUploadStatus(
  results: ReadonlyArray<BulkUploadResult>,
  targetPath: string,
): { text: string; outcome: ExplorerUploadOutcome } {
  const ok = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);
  const target = targetPath.trim() || "/";
  const fullSuccess = failed.length === 0 && ok.length > 0;
  if (fullSuccess) {
    return {
      text: message(EXPLORER_MSG.DROP_UPLOAD_SUCCESS)
        .replace("{count}", String(ok.length))
        .replace("{path}", target),
      outcome: "success",
    };
  }
  if (ok.length > 0) {
    const details = failed
      .map((r) => `${r.fileName}: ${r.error ?? ""}`.trim())
      .join("; ");
    return {
      text: [
        message(EXPLORER_MSG.DROP_UPLOAD_PARTIAL)
          .replace("{count}", String(ok.length))
          .replace("{path}", target),
        message(EXPLORER_MSG.DROP_UPLOAD_FAILURES).replace(
          "{details}",
          details,
        ),
      ].join(" "),
      outcome: "partial",
    };
  }
  if (failed.length > 0) {
    const details = failed
      .map((r) => `${r.fileName}: ${r.error ?? ""}`.trim())
      .join("; ");
    return {
      text: [
        message(EXPLORER_MSG.DROP_UPLOAD_NONE),
        message(EXPLORER_MSG.DROP_UPLOAD_FAILURES).replace(
          "{details}",
          details,
        ),
      ].join(" "),
      outcome: "none",
    };
  }
  return { text: message(EXPLORER_MSG.DROP_INVALID_EMPTY), outcome: "none" };
}

/**
 * Upload OS files into a folder with the bulk-upload transport. Per-file
 * HTTP failures (notably 403 / 404 / 409) are named per file and the
 * batch never claims full success unless every file landed.
 *
 * <p>The upload servlet resolves the {@code folder} form field as a
 * folder path: without a trailing slash the post fails server-side
 * (live-H2 #8110 finding), so the target is slash-terminated here —
 * the same form as the servlet's own {@code /Assets/uploads/}
 * default.</p>
 */
export async function runExplorerDropUpload(
  files: ReadonlyArray<File>,
  targetPath: string,
  uploadOne: (
    file: File,
    folder: string,
  ) => Promise<BulkUploadResult>,
): Promise<{ text: string; outcome: ExplorerUploadOutcome }> {
  const raw = targetPath.trim() || "/";
  const target = raw === "/" ? raw : `${raw.replace(/\/+$/, "")}/`;
  const results: BulkUploadResult[] = [];
  for (const file of files) {
    try {
      results.push(await uploadOne(file, target));
    } catch (err) {
      results.push({
        fileName: file?.name ?? "",
        ok: false,
        error: err instanceof Error && err.message ? err.message : "HTTP error",
      });
    }
  }
  return formatExplorerUploadStatus(results, target);
}

/** Display name for a dropped row (a {@link PSPathItem} also satisfies this shape). */
export function explorerDropDisplayName(item: {
  name?: string | null;
  path?: string | null;
}): string {
  const name = (item.name || "").trim();
  if (name) return name;
  return (item.path || "").trim();
}
