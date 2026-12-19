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
import type { Dispatch, SetStateAction } from "react";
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

interface PendingRowAction {
  id: string;
  kind: HomeRowActionKind;
}

interface RowActionState {
  options: UseHomeRowActionsOptions;
  setError: (value: string | null) => void;
  setNotice: (value: string | null) => void;
  setPending: Dispatch<SetStateAction<PendingRowAction | null>>;
}

function pendingKindFor(
  pending: PendingRowAction | null,
  item: ContentListItem,
): HomeRowActionKind | null {
  const id = contentItemId(item);
  if (pending && id != null && pending.id === id) {
    return pending.kind;
  }
  return null;
}

function nextPendingAfter(
  prev: PendingRowAction | null,
  kind: HomeRowActionKind,
  id: string | null,
): PendingRowAction | null {
  if (prev && prev.kind === kind && prev.id === id) {
    return null;
  }
  return prev;
}

function rowActionErrorMessage(err: unknown): string | null {
  if (isSessionRedirectError(err)) {
    return null;
  }
  return formatApiError(err, message(MSG.ERROR_GENERIC));
}

async function executeRowAction(
  state: RowActionState,
  item: ContentListItem,
  kind: HomeRowActionKind,
  action: () => Promise<void>,
  doneNotice?: string,
): Promise<void> {
  const id = contentItemId(item);
  state.setError(null);
  state.setNotice(null);
  if (id != null) {
    state.setPending({ id, kind });
  }
  try {
    await action();
    if (doneNotice) {
      state.setNotice(doneNotice);
    }
    if (kind === "copy" || kind === "delete") {
      await state.options.onRefresh?.();
    }
  } catch (err: unknown) {
    state.setNotice(null);
    const actionableError = rowActionErrorMessage(err);
    if (actionableError != null) {
      state.setError(actionableError);
    }
  } finally {
    state.setPending((prev) => nextPendingAfter(prev, kind, id));
  }
}

async function runPreviewAction(
  state: RowActionState,
  item: ContentListItem,
): Promise<void> {
  await executeRowAction(state, item, "preview", async () => {
    if (state.options.preview) {
      await state.options.preview(item);
      return;
    }
    await openPreviewItem(homeItemToPathItem(item));
  });
}

async function runCopyAction(
  state: RowActionState,
  item: ContentListItem,
): Promise<void> {
  const id = contentItemId(item);
  if (!id && !state.options.copy) {
    state.setError(message(MSG.ROW_COPY_NEEDS_ID));
    state.setNotice(null);
    return;
  }
  await executeRowAction(
    state,
    item,
    "copy",
    async () => {
      if (state.options.copy) {
        await state.options.copy(item);
        return;
      }
      await createNewCopy(id as string);
    },
    message(MSG.ROW_COPY_DONE),
  );
}

async function runDeleteAction(
  state: RowActionState,
  item: ContentListItem,
): Promise<void> {
  const path = item.path != null ? String(item.path).trim() : "";
  if (!path && !state.options.remove) {
    state.setError(message(MSG.ROW_DELETE_NEEDS_PATH));
    state.setNotice(null);
    return;
  }
  await executeRowAction(
    state,
    item,
    "delete",
    async () => {
      if (state.options.remove) {
        await state.options.remove(item);
        return;
      }
      await deleteFolderItem(path);
    },
    message(MSG.ROW_DELETE_DONE),
  );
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
  const [pending, setPending] = useState<PendingRowAction | null>(null);

  const pendingFor = useCallback(
    (item: ContentListItem): HomeRowActionKind | null =>
      pendingKindFor(pending, item),
    [pending],
  );

  const previewItem = useCallback(
    (item: ContentListItem): Promise<void> =>
      runPreviewAction({ options, setError, setNotice, setPending }, item),
    [options, setError, setNotice, setPending],
  );

  const copyItem = useCallback(
    (item: ContentListItem): Promise<void> =>
      runCopyAction({ options, setError, setNotice, setPending }, item),
    [options, setError, setNotice, setPending],
  );

  const deleteItemByRow = useCallback(
    (item: ContentListItem): Promise<void> =>
      runDeleteAction({ options, setError, setNotice, setPending }, item),
    [options, setError, setNotice, setPending],
  );

  return { error, notice, pendingFor, previewItem, copyItem, deleteItemByRow };
}
