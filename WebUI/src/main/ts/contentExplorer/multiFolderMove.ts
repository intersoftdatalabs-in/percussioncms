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

import type { PSPathItem } from "../api/contentExplorer/types";
import { message } from "../i18n/message";
import { EXPLORER_MSG } from "./messages";
import { formatMoveItemError } from "./moveItemErrors";
import { isFolder } from "./selection";

export interface MultiFolderMoveFailure {
  name: string;
  message: string;
}

export interface MultiFolderMoveResult {
  movedNames: string[];
  failures: MultiFolderMoveFailure[];
  /**
   * True only when at least one page, asset, or folder moved and none of
   * those moves failed. A partial HTTP failure is not full success (#4856).
   */
  fullSuccess: boolean;
}

export type MultiFolderMoveOutcome = "success" | "partial" | "none";

function displayName(item: PSPathItem): string {
  const name = (item.name || "").trim();
  if (name) return name;
  const path = (item.path || "").trim();
  return path || message(EXPLORER_MSG.MULTI_UNNAMED_ITEM);
}

/**
 * Canonical CMS path for a move guard. CMS paths are URL-style logical
 * paths, never OS filesystem paths: collapse duplicate separators, drop
 * trailing slash, and compare case-insensitively.
 */
function normalizeMovePath(path: string | null | undefined): string {
  let p = String(path ?? "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/\/{2,}/g, "/");
  if (p.length > 1) {
    p = p.replace(/\/+$/, "");
  }
  p = p.toLowerCase();
  // Folder rows from the listing carry the repository form
  // (/Folders/$System$/Assets/…) while the destination picker carries the
  // finder form (/Assets/…). Both name the same CMS folder (#9805).
  const systemAssets = "/folders/$system$/assets";
  if (p === systemAssets || p.startsWith(`${systemAssets}/`)) {
    p = `/assets${p.slice(systemAssets.length)}`;
  }
  const systemSites = "/folders/$system$/sites";
  if (p === systemSites || p.startsWith(`${systemSites}/`)) {
    p = `/sites${p.slice(systemSites.length)}`;
  }
  return p;
}

/**
 * True when moving {@code sourcePath} to {@code targetPath} would move a
 * folder into itself or one of its descendants. The API rejects such a
 * move; the caller names it as a failure instead of posting it (#9805).
 */
export function isFolderMoveIntoItselfOrDescendant(
  sourcePath: string | null | undefined,
  targetPath: string | null | undefined,
): boolean {
  const source = normalizeMovePath(sourcePath);
  const target = normalizeMovePath(targetPath);
  if (!source || !target) return false;
  if (source === "/") return true;
  return target === source || target.startsWith(`${source}/`);
}

/**
 * Pages/assets go to the single-item move call and folders to the folder
 * move call. Any row with no path is a failure, not a skipped folder.
 */
export function partitionMultiFolderMove(items: readonly PSPathItem[]): {
  movable: PSPathItem[];
  folders: PSPathItem[];
  missingPath: PSPathItem[];
} {
  const movable: PSPathItem[] = [];
  const folders: PSPathItem[] = [];
  const missingPath: PSPathItem[] = [];
  for (const item of items) {
    if (!(item.path || "").trim()) {
      missingPath.push(item);
      continue;
    }
    if (isFolder(item)) {
      folders.push(item);
      continue;
    }
    movable.push(item);
  }
  return { movable, folders, missingPath };
}

/**
 * Moves each checked row into {@code targetPath}: pages, assets, and other
 * non-folder rows with the single-item move call ({@code POST
 * /folders/move/item}) and folders with the folder move call ({@code POST
 * /folders/move/folder}). A folder cannot be moved into itself or a
 * descendant — that row fails locally with the folder-aware message and
 * no request is sent. Continues after an HTTP failure so earlier moves
 * stay in the destination; partial failures are never full success.
 */
export async function moveCheckedItemsToFolder(
  items: readonly PSPathItem[],
  targetPath: string,
  moveOne: (sourcePath: string, targetFolderPath: string) => Promise<void>,
  moveOneFolder: (
    sourcePath: string,
    targetFolderPath: string,
  ) => Promise<void>,
): Promise<MultiFolderMoveResult> {
  const { movable, folders, missingPath } = partitionMultiFolderMove(items);
  const movedNames: string[] = [];
  const failures: MultiFolderMoveFailure[] = missingPath.map((item) => ({
    name: displayName(item),
    message: message(EXPLORER_MSG.ACTION_MOVE_NOT_FOUND),
  }));
  const target = targetPath.trim();
  for (const item of movable) {
    try {
      await moveOne(item.path, target);
      movedNames.push(displayName(item));
    } catch (err) {
      failures.push({
        name: displayName(item),
        message: formatMoveItemError(err),
      });
    }
  }
  for (const item of folders) {
    const source = item.path.trim();
    if (isFolderMoveIntoItselfOrDescendant(source, target)) {
      failures.push({
        name: displayName(item),
        message: message(EXPLORER_MSG.DROP_INVALID_DESCENDANT).replace(
          "{path}",
          target,
        ),
      });
      continue;
    }
    try {
      await moveOneFolder(source, target);
      movedNames.push(displayName(item));
    } catch (err) {
      failures.push({
        name: displayName(item),
        message: formatMoveItemError(err),
      });
    }
  }
  return {
    movedNames,
    failures,
    fullSuccess: failures.length === 0 && movedNames.length > 0,
  };
}

export function multiMoveOutcome(
  result: MultiFolderMoveResult,
): MultiFolderMoveOutcome {
  if (result.fullSuccess) return "success";
  if (result.movedNames.length > 0) return "partial";
  return "none";
}

/** Status text. Partial and none outcomes must not use the success sentence. */
export function formatMultiFolderMoveStatus(
  result: MultiFolderMoveResult,
  targetPath: string,
): string {
  const parts: string[] = [];
  if (result.fullSuccess) {
    parts.push(
      message(EXPLORER_MSG.MULTI_MOVE_SUCCESS)
        .replace("{count}", String(result.movedNames.length))
        .replace("{path}", targetPath),
    );
  } else if (result.movedNames.length > 0) {
    parts.push(
      message(EXPLORER_MSG.MULTI_MOVE_PARTIAL)
        .replace("{count}", String(result.movedNames.length))
        .replace("{path}", targetPath),
    );
  } else {
    parts.push(message(EXPLORER_MSG.MULTI_MOVE_NONE));
  }
  if (result.movedNames.length > 0) {
    parts.push(
      message(EXPLORER_MSG.MULTI_MOVE_MOVED).replace(
        "{names}",
        result.movedNames.join(", "),
      ),
    );
  }
  if (result.failures.length > 0) {
    const details = result.failures
      .map((failure) => `${failure.name}: ${failure.message}`)
      .join("; ");
    parts.push(
      message(EXPLORER_MSG.MULTI_MOVE_FAILURES).replace("{details}", details),
    );
  }
  return parts.join(" ");
}
