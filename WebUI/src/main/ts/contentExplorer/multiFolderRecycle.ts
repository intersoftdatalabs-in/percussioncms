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
import { formatDeleteItemError } from "./deleteItemErrors";
import { EXPLORER_MSG } from "./messages";
import { isFolder } from "./selection";

export interface MultiFolderRecycleFailure {
  name: string;
  message: string;
}

export interface MultiFolderRecycleResult {
  recycledNames: string[];
  failures: MultiFolderRecycleFailure[];
  /**
   * True only when at least one page, asset, or folder recycled and none
   * of those recycles failed. A partial HTTP failure is not full success
   * (#4857).
   */
  fullSuccess: boolean;
}

export type MultiFolderRecycleOutcome = "success" | "partial" | "none";

function displayName(item: PSPathItem): string {
  const name = (item.name || "").trim();
  if (name) return name;
  const path = (item.path || "").trim();
  return path || message(EXPLORER_MSG.MULTI_UNNAMED_ITEM);
}

/**
 * Pages/assets go to the single-item recycle endpoint and folders to the
 * recursive folder recycle endpoint (same transport as single folder
 * Delete). Any row with no path is a failure, not a skipped folder.
 */
export function partitionMultiFolderRecycle(items: readonly PSPathItem[]): {
  recyclable: PSPathItem[];
  folders: PSPathItem[];
  missingPath: PSPathItem[];
} {
  const recyclable: PSPathItem[] = [];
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
    recyclable.push(item);
  }
  return { recyclable, folders, missingPath };
}

/**
 * Recycles each checked row: non-folders with the single-item {@code
 * DELETE /rest/folders/item} call and folders with the recursive folder
 * recycle call (pathmanagement {@code POST …/path/deleteFolder} with
 * {@code shouldPurge=false} and {@code skipItems=NO}, i.e. the same call
 * as single folder Delete). Continues after an HTTP failure so earlier
 * recycles stay in the bin; partial failures are never full success.
 */
export async function recycleCheckedItems(
  items: readonly PSPathItem[],
  recycleOne: (itemPath: string, item: PSPathItem) => Promise<void>,
  recycleOneFolder: (itemPath: string, item: PSPathItem) => Promise<void>,
): Promise<MultiFolderRecycleResult> {
  const { recyclable, folders, missingPath } =
    partitionMultiFolderRecycle(items);
  const recycledNames: string[] = [];
  const failures: MultiFolderRecycleFailure[] = missingPath.map((item) => ({
    name: displayName(item),
    message: message(EXPLORER_MSG.ACTION_DELETE_NOT_FOUND),
  }));
  for (const item of recyclable) {
    try {
      await recycleOne(item.path, item);
      recycledNames.push(displayName(item));
    } catch (err) {
      failures.push({
        name: displayName(item),
        message: formatDeleteItemError(err),
      });
    }
  }
  for (const item of folders) {
    try {
      await recycleOneFolder(item.path, item);
      recycledNames.push(displayName(item));
    } catch (err) {
      failures.push({
        name: displayName(item),
        message: formatDeleteItemError(err),
      });
    }
  }
  return {
    recycledNames,
    failures,
    fullSuccess: failures.length === 0 && recycledNames.length > 0,
  };
}

export function multiRecycleOutcome(
  result: MultiFolderRecycleResult,
): MultiFolderRecycleOutcome {
  if (result.fullSuccess) return "success";
  if (result.recycledNames.length > 0) return "partial";
  return "none";
}

/** Status text. Partial and none outcomes must not use the success sentence. */
export function formatMultiFolderRecycleStatus(
  result: MultiFolderRecycleResult,
): string {
  const parts: string[] = [];
  if (result.fullSuccess) {
    parts.push(
      message(EXPLORER_MSG.MULTI_RECYCLE_SUCCESS).replace(
        "{count}",
        String(result.recycledNames.length),
      ),
    );
  } else if (result.recycledNames.length > 0) {
    parts.push(
      message(EXPLORER_MSG.MULTI_RECYCLE_PARTIAL).replace(
        "{count}",
        String(result.recycledNames.length),
      ),
    );
  } else {
    parts.push(message(EXPLORER_MSG.MULTI_RECYCLE_NONE));
  }
  if (result.recycledNames.length > 0) {
    parts.push(
      message(EXPLORER_MSG.MULTI_RECYCLE_RECYCLED).replace(
        "{names}",
        result.recycledNames.join(", "),
      ),
    );
  }
  if (result.failures.length > 0) {
    const details = result.failures
      .map((failure) => `${failure.name}: ${failure.message}`)
      .join("; ");
    parts.push(
      message(EXPLORER_MSG.MULTI_RECYCLE_FAILURES).replace("{details}", details),
    );
  }
  return parts.join(" ");
}
