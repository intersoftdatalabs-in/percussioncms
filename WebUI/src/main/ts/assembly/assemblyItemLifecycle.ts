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
 * Item lifecycle helpers for the visual editor (AssemblyHost, #9368).
 *
 * <p>Wraps the Content Editor lifecycle helpers ({@code editorRename},
 * {@code editorMove}, {@code editorCopy}, {@code editorRecycle}) so the
 * visual editor reuses the same REST endpoints, validation, path rules and
 * error mapping without duplicating any REST logic. Additional helpers here
 * cover the assembly-specific parts: landing paths after rename/move,
 * switch-item query params, recycle routing, and the default seams.</p>
 */

import { findItemById, deleteFolderItem, renameFolderItem } from "../api/contentExplorer/pathApi";
import {
  createNewCopy,
  createPromotableVersion,
  type ItemCopyResult,
} from "../api/contentExplorer/itemCopyApi";
import {
  copyEditorItemToFolder,
  parseCopyLandingContentId,
  type EditorCopyErrorReason,
  type EditorCopyKind,
} from "../editor/editorCopy";
import {
  moveEditorItemToFolder,
  parentFolderOfItemPath,
  type EditorMoveErrorReason,
} from "../editor/editorMove";
import { explorerRouteForItemPath } from "../editor/editorOpenFolder";
import {
  formatRecycleItemNotice,
  type EditorRecycleErrorReason,
  type EditorRecycleTarget,
} from "../editor/editorRecycle";
import {
  editorItemPathFromLookup,
  editorListingName,
  renameNameContainsNul,
  type EditorRenameErrorReason,
} from "../editor/editorRename";
import { EDITOR_MSG } from "../editor/messages";

/** Error key for a failed new copy / promotable copy attempt. */
export function assemblyCopyErrorKey(
  reason: EditorCopyErrorReason,
): string {
  if (reason === "bad_request") {
    return EDITOR_MSG.COPY_BAD_REQUEST;
  }
  if (reason === "forbidden") {
    return EDITOR_MSG.COPY_FORBIDDEN;
  }
  if (reason === "not_found") {
    return EDITOR_MSG.COPY_NOT_FOUND;
  }
  if (reason === "conflict") {
    return EDITOR_MSG.COPY_CONFLICT;
  }
  return EDITOR_MSG.COPY_FAILED;
}

/** Error key for a failed rename attempt. */
export function assemblyRenameErrorKey(
  reason: EditorRenameErrorReason,
): string {
  if (reason === "bad_request") {
    return EDITOR_MSG.RENAME_BAD_REQUEST;
  }
  if (reason === "forbidden") {
    return EDITOR_MSG.RENAME_FORBIDDEN;
  }
  if (reason === "not_found") {
    return EDITOR_MSG.RENAME_NOT_FOUND;
  }
  return EDITOR_MSG.RENAME_FAILED;
}

/** Error key for a failed move attempt. */
export function assemblyMoveErrorKey(
  reason: EditorMoveErrorReason,
): string {
  if (reason === "forbidden") {
    return EDITOR_MSG.MOVE_FORBIDDEN;
  }
  if (reason === "not_found") {
    return EDITOR_MSG.MOVE_NOT_FOUND;
  }
  if (reason === "conflict") {
    return EDITOR_MSG.MOVE_CONFLICT;
  }
  return EDITOR_MSG.MOVE_FAILED;
}

/** Error key for a failed recycle attempt (including a refused folder). */
export function assemblyRecycleErrorKey(
  reason: EditorRecycleErrorReason | "folder",
): string {
  if (reason === "forbidden") {
    return EDITOR_MSG.RECYCLE_FORBIDDEN;
  }
  if (reason === "not_found") {
    return EDITOR_MSG.RECYCLE_NOT_FOUND;
  }
  if (reason === "conflict") {
    return EDITOR_MSG.RECYCLE_CONFLICT;
  }
  if (reason === "folder") {
    return EDITOR_MSG.RECYCLE_FOLDER;
  }
  return EDITOR_MSG.RECYCLE_FAILED;
}

/** Localized recycle error line naming the open item (#6773 parity). */
export function assemblyRecycleErrorMessage(
  errorKey: string,
  itemName: string | null | undefined,
  translate: (key: string) => string,
): string {
  return formatRecycleItemNotice(translate(errorKey), itemName);
}

/**
 * Validate the rename listing name before any lookup or POST.
 * Returns the error key, or null when the name can be submitted.
 */
export function assemblyRenameNameError(
  raw: string | null | undefined,
): string | null {
  const wanted = String(raw ?? "").trim();
  if (renameNameContainsNul(raw) || renameNameContainsNul(wanted)) {
    return EDITOR_MSG.RENAME_NAME_NUL;
  }
  if (!wanted || wanted.includes("/") || wanted.includes("\\")) {
    return EDITOR_MSG.RENAME_BAD_REQUEST;
  }
  return null;
}

/** Confirmation message key for a new copy or promotable version. */
export function assemblyCopyConfirmKey(kind: EditorCopyKind): string {
  return kind === "promotable"
    ? EDITOR_MSG.CONFIRM_PROMOTABLE
    : EDITOR_MSG.CONFIRM_NEW_COPY;
}

/**
 * Numeric content id the editor navigates to after a successful copy.
 * Uses the shared copy-result parser; null when the result carries no id.
 */
export function assemblyCopyLandingId(result: ItemCopyResult): number | null {
  return parseCopyLandingContentId(result.itemId);
}

/** Last path segment of a CMS item path (handles {@code //} repository form). */
export function itemBaseName(itemPath: string | null | undefined): string {
  const raw = String(itemPath ?? "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/\/+$/, "");
  if (!raw || raw === "/" || raw === "//") {
    return "";
  }
  const slash = raw.lastIndexOf("/");
  return slash < 0 ? raw : raw.slice(slash + 1);
}

/** CMS folder + name path. Uses {@code /} (CMS URL form, not the OS separator). */
export function joinFolderAndItemName(
  folder: string | null | undefined,
  name: string | null | undefined,
): string {
  const raw = String(folder ?? "")
    .trim()
    .replace(/\\/g, "/");
  const base =
    raw === "/" || raw === "//" ? raw : raw.replace(/\/+$/, "");
  const leaf = String(name ?? "").trim();
  if (!base || !leaf) {
    return "";
  }
  if (base === "/" || base === "//") {
    return `${base}${leaf}`;
  }
  return `${base}/${leaf}`;
}

/** Item path after a successful rename in the same parent folder. */
export function itemPathAfterRename(
  currentPath: string | null | undefined,
  newName: string | null | undefined,
): string {
  const parent = parentFolderOfItemPath(currentPath);
  if (!parent) {
    return "";
  }
  return joinFolderAndItemName(parent, newName);
}

/** Item path after a successful move into {@code targetFolder}. */
export function itemPathAfterMove(
  currentPath: string | null | undefined,
  targetFolder: string | null | undefined,
): string {
  return joinFolderAndItemName(targetFolder, itemBaseName(currentPath));
}

/**
 * Route to open in Explorer after a successful recycle: the item's former
 * parent folder when resolvable, otherwise the Explorer root. The visual
 * editor is chrome-less and has no "item gone" view, so leaving it for the
 * recycled item's folder is the clean exit.
 */
export function assemblyRecycleRoute(
  itemPath: string | null | undefined,
): string {
  return explorerRouteForItemPath(itemPath) ?? "/explorer";
}

/**
 * Query params for switching the visual editor to another content id (new
 * copy / promotable landing). Mirrors EditorHost's switch: {@code contentId}
 * changes and stale {@code warningMessage} is dropped; the current assembly
 * mode/template stay in place.
 */
export function assemblySwitchItemParams(
  params: URLSearchParams,
  nextId: number,
): URLSearchParams {
  const next = new URLSearchParams(params);
  next.set("contentId", String(nextId));
  next.delete("warningMessage");
  return next;
}

/** Display label for the rename input: {@code sys_title}, else payload name. */
export function assemblyListingName(
  fields: Parameters<typeof editorListingName>[0],
): string {
  return editorListingName(fields);
}

/** Default rename seam: {@code POST /rest/folders/rename/item}. */
export async function defaultAssemblyRenameItem(
  itemPath: string,
  newName: string,
): Promise<void> {
  await renameFolderItem({ itemPath, newName });
}

/** Default item location seam: pathmanagement item lookup by content id. */
export async function defaultAssemblyLoadItemLocation(
  itemId: string,
): Promise<{ path: string }> {
  const item = await findItemById(itemId);
  const path = editorItemPathFromLookup(item);
  if (!path) {
    const missing = { status: 404, statusText: "Not Found", body: {} };
    throw missing;
  }
  return { path };
}

/** Default new copy seam ({@code itemmanagement newCopy}). */
export const defaultAssemblyCopyItem = createNewCopy;

/** Default promotable copy seam ({@code itemmanagement promotableVersion}). */
export const defaultAssemblyCopyPromotable = createPromotableVersion;

/** Default copy-to-folder seam ({@code POST /rest/folders/copy/item}). */
export const defaultAssemblyCopyItemToFolder = copyEditorItemToFolder;

/** Default move seam ({@code POST /rest/folders/move/item}). */
export const defaultAssemblyMoveItem = moveEditorItemToFolder;

/** Default recycle target lookup seam (pathmanagement item by id). */
export const defaultAssemblyResolveRecycleTarget: (
  itemId: string,
) => Promise<EditorRecycleTarget> = findItemById;

/** Default recycle seam ({@code DELETE /rest/folders/item/{path}}). */
export const defaultAssemblyRecycleItem = deleteFolderItem;
