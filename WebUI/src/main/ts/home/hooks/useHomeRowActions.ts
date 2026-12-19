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

import { useCallback, useState } from "react";
import { isSessionRedirectError } from "../../api/client";
import {
  createNewCopy,
} from "../../api/contentExplorer/itemCopyApi";
import { deleteFolderItem } from "../../api/contentExplorer/folderMutations";
import { contentItemId, formatApiError } from "../../api/home/homeApi";
import type { ContentListItem } from "../../api/home/types";
import { openPreviewItem } from "../../contentExplorer/previewItem";
import type { PSPathItem } from "../../api/contentExplorer/types";
import { message, MSG } from "../../i18n/message";

export type HomeRowActionKind = "preview" | "copy" | "delete";

export interface UseHomeRowActionsResult {
  /** Error from the last failed row action, if any. */
  error: string | null;
  /** Transient success notice (copy created / item deleted). */
  notice: string | null;
  /** Action currently running for an item id, if any. */
  pendingFor: (item: ContentListItem) => HomeRowActionKind | null;
  previewItem: (item: ContentListItem) => Promise<void>;
  copyItem: (item: ContentListItem) => Promise<void>;
  deleteItemByRow: (item: ContentListItem) => Promise<void>;
}

/** Adapt a Home list row to the Explorer preview item shape. */
export function homeItemToPathItem(item: ContentListItem): PSPathItem {
  return {
    id: item.id != null ? String(item.id) : undefined,
    name: String(item.name ?? item.title ?? ""),
    title: item.title ?? item.name,
    path: item.path != null ? String(item.path) : "",
    type: item.type,
  };
}

export interface UseHomeRowActionsOptions {
  /** Section refresh after a successful copy/delete (list re-read). */
  onRefresh?: () => void | Promise<void>;
  /** Injectable seams for Vitest (defaults are the Explorer REST clients). */
  preview?: (item: ContentListItem) => Promise<void>;
  copy?: (item: ContentListItem) => Promise<void>;
  remove?: (item: ContentListItem) => Promise<void>;
}

/**
 * Shared Preview / Copy / Delete row actions for Home content lists
 * (#8543, capability matrix §2 "Preview / copy / delete / bookmark").
 *
 * Preview reuses Explorer {@link openPreviewItem} (page render / asset
 * view URL); Copy uses itemmanagement new-copy in the same folder;
 * Delete recycles via folderMutations {@code deleteFolderItem}
 * ({@code DELETE /rest/folders/item/{path}} — the non-folder branch of
 * the Explorer ReducedActions delete path; {@code deleteItem} is the
 * folder endpoint) and then refreshes the host list. Delete
 * confirmation chrome lives in {@code ContentListRow}.
 */
export function useHomeRowActions(
  options: UseHomeRowActionsOptions = {},
): UseHomeRowActionsResult {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState<{
    id: string;
    kind: HomeRowActionKind;
  } | null>(null);

  const pendingFor = useCallback(
    (item: ContentListItem): HomeRowActionKind | null => {
      const id = contentItemId(item);
      return pending && id != null && pending.id === id ? pending.kind : null;
    },
    [pending],
  );

  const run = useCallback(
    async (
      item: ContentListItem,
      kind: HomeRowActionKind,
      fn: () => Promise<void>,
      doneNotice?: string,
    ): Promise<void> => {
      const id = contentItemId(item);
      setError(null);
      setNotice(null);
      if (id != null) {
        setPending({ id, kind });
      }
      try {
        await fn();
        if (doneNotice) {
          setNotice(doneNotice);
        }
        if (kind === "copy" || kind === "delete") {
          await options.onRefresh?.();
        }
      } catch (err: unknown) {
        setNotice(null);
        if (!isSessionRedirectError(err)) {
          setError(formatApiError(err, message(MSG.ERROR_GENERIC)));
        }
      } finally {
        setPending((prev) =>
          prev && prev.kind === kind && prev.id === id ? null : prev,
        );
      }
    },
    [options],
  );

  const previewItem = useCallback(
    async (item: ContentListItem): Promise<void> => {
      await run(item, "preview", async () => {
        if (options.preview) {
          await options.preview(item);
          return;
        }
        await openPreviewItem(homeItemToPathItem(item));
      });
    },
    [options, run],
  );

  const copyItem = useCallback(
    async (item: ContentListItem): Promise<void> => {
      const id = contentItemId(item);
      if (!id && !options.copy) {
        setError(message(MSG.ROW_COPY_NEEDS_ID));
        setNotice(null);
        return;
      }
      await run(
        item,
        "copy",
        async () => {
          if (options.copy) {
            await options.copy(item);
            return;
          }
          await createNewCopy(id as string);
        },
        message(MSG.ROW_COPY_DONE),
      );
    },
    [options, run],
  );

  const deleteItemByRow = useCallback(
    async (item: ContentListItem): Promise<void> => {
      const path = item.path != null ? String(item.path).trim() : "";
      if (!path && !options.remove) {
        setError(message(MSG.ROW_DELETE_NEEDS_PATH));
        setNotice(null);
        return;
      }
      await run(
        item,
        "delete",
        async () => {
          if (options.remove) {
            await options.remove(item);
            return;
          }
          await deleteFolderItem(path);
        },
        message(MSG.ROW_DELETE_DONE),
      );
    },
    [options, run],
  );

  return { error, notice, pendingFor, previewItem, copyItem, deleteItemByRow };
}
