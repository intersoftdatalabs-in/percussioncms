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
 * Dual-run folder mutation router for Content Explorer (#3074).
 *
 * <p>When the dual-run flag is <strong>off</strong>, delegates entirely to
 * pathmanagement {@link pathApi}. When <strong>on</strong> and the path is
 * under an RX-capable root ({@code /Folders}, {@code /Sites}), uses
 * {@link rxFolderApi} (content-explorer folders REST). Browse/list stay on
 * pathmanagement.</p>
 *
 * <p>ACL save ({@code saveFolderProperties}) remains on pathmanagement — the
 * REST façade {@code RxFolder} property model is not a drop-in for CM1
 * {@code PSFolderProperties} security UI.</p>
 *
 * <p>Copy uses public REST {@code POST /folders/copy/folder} for folders and
 * {@code POST /folders/copy/item} for pages/files/assets
 * ({@code CopyFolderItemRequest}) — {@code PSMoveFolderItem} is move-only
 * and has no {@code copy} field (#3362 / #3656). RX façade v1 has no copy.</p>
 */

import {
  createFolder as restCreateFolder,
  copyFolder as pathCopyFolder,
  copyFolderItem as pathCopyFolderItem,
  deleteFolderItem as pathDeleteFolderItem,
  deleteItem as pathDeleteItem,
  restoreRecycledItem as pathRestoreRecycledItem,
  emptyRecycleBin as pathEmptyRecycleBin,
  purgeRecycledItem as pathPurgeRecycledItem,
  moveFolder as pathMoveFolder,
  moveFolderItem as pathMoveFolderItem,
  moveItem as pathMoveItem,
  renameFolder as pathRenameFolder,
  renameFolderItem as pathRenameFolderItem,
  type DeleteFolderOptions,
} from "./pathApi";
import {
  addRxFolder,
  deleteRxFolder,
  loadFolderByPath,
  moveRxFolderChildren,
  parentFolderPath,
  rxFolderToPathItem,
  saveRxFolder,
} from "./rxFolderApi";
import { shouldUseRxFolderMutations } from "./rxFolderMutationsFlag";
import type {
  PSCopyRequest,
  PSMoveFolderItem,
  PSPathItem,
  PSRenameFolderItem,
} from "./types";

/**
 * Create a folder. Dual-run: RX REST under Folders/Sites when flag on;
 * otherwise public REST {@code POST /folders/create} (#4637) so the
 * prompted name is applied in one request (403/404/409).
 */
export async function addNewFolder(
  path: string,
  name: string,
): Promise<PSPathItem> {
  if (shouldUseRxFolderMutations(path)) {
    const created = await addRxFolder(path, name);
    return rxFolderToPathItem(created);
  }
  return restCreateFolder({ parentPath: path, name });
}

/**
 * Rename a folder by path. Dual-run: load-by-path + save name via REST.
 */
export async function renameFolder(
  body: PSRenameFolderItem,
): Promise<PSPathItem> {
  if (shouldUseRxFolderMutations(body.path)) {
    const existing = await loadFolderByPath(body.path);
    if (!existing?.id) {
      throw new Error(
        `renameFolder (RX): could not resolve folder id for path=${body.path}`,
      );
    }
    const saved = await saveRxFolder(existing.id, { name: body.newName });
    return rxFolderToPathItem(saved);
  }
  return pathRenameFolder(body);
}

/**
 * Rename a non-folder item via {@code FoldersResource#renameFolderItem}.
 * Folder rename stays on {@link renameFolder}.
 */
export async function renameFolderItem(body: {
  itemPath?: string;
  path?: string;
  newName: string;
}): Promise<void> {
  await pathRenameFolderItem(body);
}

/**
 * Copy a folder via {@code FoldersResource#copyFolder}. Not pathmanagement
 * {@code moveItem} (that DTO cannot carry {@code copy}).
 *
 * @returns the created folder name from the Status message
 * (server-uniquified on conflict, #6255), or {@code null} when the response
 * carries no name.
 */
export async function copyFolder(body: PSCopyRequest): Promise<string | null> {
  return pathCopyFolder(body);
}

/**
 * Copy a non-folder item via {@code FoldersResource#copyFolderItem}.
 * Calling {@link copyFolder} for a page/file/asset 500s; keep endpoints
 * distinct (#3656).
 */
export async function copyFolderItem(body: PSCopyRequest): Promise<void> {
  await pathCopyFolderItem(body);
}

/**
 * Move a folder via {@code FoldersResource#moveFolder}. Not pathmanagement
 * {@code moveItem} (REST surfaces 403/404/409; pathmanagement wraps as
 * 500 — the Explorer toast would lose the failure type, #4601).
 */
export async function moveFolder(body: PSMoveFolderItem): Promise<void> {
  await pathMoveFolder(body);
}

/**
 * Move a non-folder item via {@code FoldersResource#moveFolderItem}.
 * Calling {@link moveFolder} for a page/file/asset throws; keep endpoints
 * distinct (#4601).
 */
export async function moveFolderItem(body: PSMoveFolderItem): Promise<void> {
  await pathMoveFolderItem(body);
}

/**
 * Move an item. Dual-run for moves under RX roots. A client-only
 * {@code copy:true} flag (never posted) still routes to {@link copyFolder}
 * so older call sites do not silently move.
 */
export async function moveItem(body: PSMoveFolderItem): Promise<void> {
  if (body.copy) {
    await pathCopyFolder(body);
    return;
  }
  const sourcePath = String(body.sourcePath ?? body.itemPath ?? "").trim();
  const targetPath = String(body.targetPath ?? body.targetFolderPath ?? "").trim();
  // Prefer source path for RX gate; target must also be RX-capable when using REST.
  if (
    shouldUseRxFolderMutations(sourcePath) &&
    shouldUseRxFolderMutations(targetPath)
  ) {
    const folder = await loadFolderByPath(sourcePath);
    if (!folder?.id) {
      throw new Error(
        `moveItem (RX): could not resolve folder id for path=${sourcePath}`,
      );
    }
    const sourceParent = parentFolderPath(sourcePath);
    if (!sourceParent) {
      throw new Error(
        `moveItem (RX): cannot derive parent for path=${sourcePath}`,
      );
    }
    await moveRxFolderChildren({
      sourcePath: sourceParent,
      targetPath,
      childIds: [folder.id],
    });
    return;
  }
  await pathMoveItem(body);
}

/**
 * Delete a folder (or fall back to pathmanagement for non-folder items).
 *
 * <p>When dual-run is on and the path is RX-capable, attempts REST folder
 * delete by id. On failure to resolve a folder (e.g. content item path),
 * falls back to pathmanagement delete so non-folder deletes still work.</p>
 */
export async function deleteItem(
  path: string,
  options?: DeleteFolderOptions,
): Promise<void> {
  if (shouldUseRxFolderMutations(path)) {
    try {
      const folder = await loadFolderByPath(path);
      if (folder?.id) {
        await deleteRxFolder(folder.id, Boolean(options?.shouldPurge));
        return;
      }
    } catch {
      // Non-folder or not found on RX surface — pathmanagement handles items.
    }
  }
  await pathDeleteItem(path, options);
}

/**
 * Recycle a non-folder item via public REST {@code DELETE /folders/item/…}.
 * Dual-run RX folder delete does not apply to pages/assets.
 */
export async function deleteFolderItem(itemPath: string): Promise<void> {
  await pathDeleteFolderItem(itemPath);
}

/**
 * Restore a recycled item/folder by GUID via public REST, optionally to an
 * alternate live folder (#9919). A blank target restores to the original
 * parent folder.
 */
export async function restoreRecycledItem(
  guid: string,
  targetFolderPath?: string,
): Promise<void> {
  await pathRestoreRecycledItem(guid, targetFolderPath);
}

/** Permanently empty the recycle bin via public REST. */
export async function emptyRecycleBin(): Promise<void> {
  await pathEmptyRecycleBin();
}

/** Permanently purge one recycled item/folder by GUID via public REST. */
export async function purgeRecycledItem(guid: string): Promise<void> {
  await pathPurgeRecycledItem(guid);
}

/** Re-export flag helpers for call sites / tests. */
export {
  isRxCapableFolderPath,
  isRxFolderMutationsEnabled,
  shouldUseRxFolderMutations,
} from "./rxFolderMutationsFlag";
