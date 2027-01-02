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
 * ReducedAction set bar/menu for the modern Content Explorer (US1 / T020).
 *
 * <p>Implements the FR-010a intermediate hard-cut action surface
 * (open / preview / create folder / rename / move / copy / delete with
 * confirm). The full configuration-driven menu set (FR-010) expands,
 * not replaces, this surface in US3.</p>
 *
 * <p>Each handler returns a {@link Promise} so the parent shell can render
 * a "saving" indicator and propagate server errors. Destructive actions
 * (delete) require an explicit confirmation prompt before invoking the
 * server call.</p>
 */

import React, {
  useCallback,
  useImperativeHandle,
  useMemo,
  useState,
} from "react";
import { formatApiError } from "../api/client";
import { CopyDestinationPickerDialog } from "./CopyDestinationPickerDialog";
import { CloneToFolderDialog } from "./CloneToFolderDialog";
import { MoveDestinationPickerDialog } from "./MoveDestinationPickerDialog";
import { formatCopyItemError } from "./copyItemErrors";
import { formatDeleteItemError } from "./deleteItemErrors";
import { formatRestoreItemError } from "./restoreItemErrors";
import { formatEmptyRecycleError } from "./emptyRecycleErrors";
import { formatPurgeItemError } from "./purgeItemErrors";
import { isRecyclingExplorerPath } from "./folderPath";
import { formatMoveItemError } from "./moveItemErrors";
import { CreateAssetDialog } from "./CreateAssetDialog";
import { CreatePageDialog } from "./CreatePageDialog";
import { UploadAssetsDialog } from "./UploadAssetsDialog";
import type { UploadOne } from "./uploadQueue";
import { EmptyRecycleDialog } from "./EmptyRecycleDialog";
import { ExplorerConfirmDialog } from "./ExplorerConfirmDialog";
import { ExplorerPromptDialog } from "./ExplorerPromptDialog";
import { FolderRenameDialog } from "./FolderRenameDialog";
import { RestoreConfirmDialog } from "./RestoreConfirmDialog";
import { originalParentPathForRecycledItem } from "./restoreDestination";
import { formatCreateAssetError } from "./createAssetErrors";
import { formatCreateFolderError } from "./createFolderErrors";
import { formatCreatePageError } from "./createPageErrors";
import { createEditorItem } from "../editor/itemCreateApi";
import { isExplorerPageType, loadPageTemplates } from "../editor/pageTemplates";
import {
  folderNameContainsNul,
  isValidExplorerFolderName,
} from "./folderName";
import { formatRenameItemError } from "./renameItemErrors";
// Dual-run router (#3074): pathmanagement when flag off; RX folders REST under
// /Folders and /Sites when perc.explorer.rxFolderMutations is on.
import {
  addNewFolder,
  copyFolder,
  copyFolderItem,
  deleteFolderItem,
  deleteItem,
  emptyRecycleBin,
  purgeRecycledItem,
  restoreRecycledItem,
  moveFolder,
  moveFolderItem,
  renameFolder,
  renameFolderItem,
} from "../api/contentExplorer/folderMutations";
import type { PSPathItem } from "../api/contentExplorer/types";
import { findChildren } from "../api/contentExplorer/pathApi";
import { runCloneItemToFolder } from "./cloneItemToFolder";
import { message } from "../i18n/message";
import { isPreviewableItem } from "./previewItem";
import { isExplorerSiteRootItem } from "./sitePath";
import { canAdmin, canWrite, isFolder } from "./selection";
import { actionButtonStyle, actionsBarStyle } from "./styles";
import { EXPLORER_MSG } from "./messages";

export type ReducedActionKey =
  | "open"
  | "preview"
  | "createFolder"
  | "createPage"
  | "createAsset"
  | "rename"
  | "move"
  | "copy"
  | "delete"
  | "restore"
  | "purge"
  | "emptyRecycle";

export interface ReducedActionHandlers {
  onOpen: (item: PSPathItem) => void | Promise<void>;
  onPreview: (
    item: PSPathItem,
    /** Triggering control for drawer focus restoration (#9804). */
    opener?: HTMLElement | null,
  ) => void | Promise<void>;
  onCreateFolder: (parent: PSPathItem, name: string) => Promise<void>;
  /**
   * Create one page in the selected folder (name + page content type).
   * Optional so older handler objects still compile; the dialog falls back
   * to {@link createEditorItem}.
   */
  onCreatePage?: (
    parent: PSPathItem,
    name: string,
    contentType: string,
  ) => Promise<void>;
  /**
   * Create one asset in the selected folder (name + asset content type).
   * Optional so older handler objects still compile.
   */
  onCreateAsset?: (
    parent: PSPathItem,
    name: string,
    contentType: string,
  ) => Promise<void>;
  onRename: (item: PSPathItem, newName: string) => Promise<void>;
  onMove: (item: PSPathItem, targetPath: string) => Promise<void>;
  onCopy: (item: PSPathItem, targetPath: string) => Promise<void>;
  /**
   * Clone one page/asset to another folder under a new name (#7527).
   * The dialog stays open when this rejects so the named failure
   * remains visible; success closes the dialog.
   */
  onClone: (
    item: PSPathItem,
    targetPath: string,
    newName: string,
  ) => Promise<void>;
  onDelete: (item: PSPathItem) => Promise<void>;
  onRestore: (item: PSPathItem, targetFolderPath?: string) => Promise<void>;
  /**
   * Two or more checked Recycling rows: one confirm owned by the shell
   * (#4884). Absent hosts keep single-item restore.
   */
  onRestoreChecked?: () => void;
  /** Permanently purge the selected recycled item after confirm (#4763). */
  onPurge: (item: PSPathItem) => Promise<void>;
  /**
   * Two or more checked Recycling rows: one confirm owned by the shell
   * (#4883). Absent hosts keep single-item purge.
   */
  onPurgeChecked?: () => void;
  /** Permanently empty the open recycle bin via the confirm dialog (#6470). */
  onEmptyRecycle: () => Promise<void>;
  /**
   * Optional synchronous prompt/confirm overrides for hosts (and tests)
   * that already own a dialog. When omitted, {@link ReducedActions} renders
   * its own accessible in-app prompt/confirm dialogs (#8764) — it never
   * falls back to a native browser dialog.
   */
  prompt?: (msg: string, def?: string) => string | null;
  confirm?: (msg: string) => boolean;
}

export interface ReducedActionsProps {
  /** Selected item (null disables item-scoped actions). */
  item: PSPathItem | null;
  /** Currently open folder (parent for create-folder). */
  folder: PSPathItem | null;
  /** Map of action -> handler implementations. */
  handlers: ReducedActionHandlers;
  /** Set true to render all buttons disabled (e.g. during a server call). */
  busy?: boolean;
  /**
   * When false, the Preview button stays disabled even if a selection is
   * present. Product {@link ContentExplorerShell} always supplies a handler
   * (#2733); hosts without preview pass {@code false} to gray the control
   * instead of a silent no-op.
   */
  hasPreviewHandler?: boolean;
  /** Fires when an action returns a server error so the shell can surface it. */
  onError?: (message: string) => void;
  /**
   * Detail-list checkbox selection. When two or more Recycling rows are
   * checked, Purge uses {@link ReducedActionHandlers.onPurgeChecked} and
   * Restore uses {@link ReducedActionHandlers.onRestoreChecked}.
   */
  checkedItems?: readonly PSPathItem[];
  /**
   * Other folder names in the open folder. Used to reject a colliding
   * folder rename before the server call. The selected folder's own name
   * is ignored.
   */
  siblingFolderNames?: readonly string[];
  /**
   * Loads the open recycle bin for the empty confirm dialog. Defaults to
   * the production listing; tests inject a stub.
   */
  loadRecycleBin?: () => Promise<PSPathItem[]>;
  /**
   * Called after the upload dialog finishes a run with at least one uploaded
   * file so the host can refresh the folder list/tree (#9918).
   */
  onUploaded?: (uploadedCount: number) => void;
  /** Upload transport override forwarded to the upload dialog (tests). */
  uploadOne?: UploadOne;
}

/**
 * Imperative shortcut surface for hosts that bind keyboard shortcuts to the
 * reduced actions (#9714, parent #4530). Both methods mirror the button
 * enablement (selected writable item, not busy) and return {@code true}
 * only when the request was dispatched so the host can preventDefault.
 */
export interface ReducedActionsHandle {
  requestRename: () => boolean;
  requestDelete: () => boolean;
}

/** Pending in-app prompt (#8764): submitted value flows to {@link onSubmit}. */
interface PendingPrompt {
  label: string;
  defaultValue: string;
  testIdPrefix: string;
  onSubmit: (value: string) => void;
}

/** Pending in-app confirm (#8764): confirm runs {@link onConfirm} only. */
interface PendingConfirm {
  title: string;
  body: string;
  testIdPrefix: string;
  onConfirm: () => void;
}

export const ReducedActions = React.forwardRef<
  ReducedActionsHandle,
  ReducedActionsProps
>(function ReducedActions(
  {
    item,
    folder,
    handlers,
    busy,
    hasPreviewHandler = false,
    onError,
    checkedItems,
    siblingFolderNames,
    loadRecycleBin,
    onUploaded,
    uploadOne,
  }: ReducedActionsProps,
  ref,
): React.ReactElement {
  const [pending, setPending] = useState<ReducedActionKey | null>(null);
  const [copyPickerItem, setCopyPickerItem] = useState<PSPathItem | null>(null);
  const [clonePickerItem, setClonePickerItem] = useState<PSPathItem | null>(null);
  const [createPageOpen, setCreatePageOpen] = useState(false);
  const [createAssetOpen, setCreateAssetOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [renameFolderItem, setRenameFolderItem] = useState<PSPathItem | null>(null);
  const [movePickerItem, setMovePickerItem] = useState<PSPathItem | null>(null);
  /** Single-item recycle-bin restore pending confirm (#6470). */
  const [restoreItem, setRestoreItem] = useState<PSPathItem | null>(null);
  /** Empty-recycle-bin confirm dialog open flag (#6470). */
  const [emptyRecycleOpen, setEmptyRecycleOpen] = useState(false);
  /** In-app prompt replacing the native prompt when no host override (#8764). */
  const [pendingPrompt, setPendingPrompt] = useState<PendingPrompt | null>(null);
  /** In-app confirm replacing the native confirm when no host override (#8764). */
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);

  const itemWrite = canWrite(item) || canAdmin(item);
  const folderWrite = canWrite(folder) || canAdmin(folder);

  const runItemAction = useCallback(
    async (key: ReducedActionKey, fn: () => Promise<void> | void) => {
      setPending(key);
      try {
        await fn();
      } catch (err) {
        // handleResponse throws plain ApiError objects — use formatApiError
        // so shells never surface "[object Object]".
        const msg =
          key === "copy"
            ? formatCopyItemError(err)
            : key === "move"
            ? formatMoveItemError(err)
            : key === "delete"
            ? formatDeleteItemError(err)
            : key === "restore"
            ? formatRestoreItemError(err)
            : key === "emptyRecycle"
            ? formatEmptyRecycleError(err)
            : key === "purge"
            ? formatPurgeItemError(err)
            : key === "rename"
            ? formatRenameItemError(err)
            : key === "createFolder"
            ? formatCreateFolderError(err)
            : key === "createPage"
            ? formatCreatePageError(err)
            : key === "createAsset"
            ? formatCreateAssetError(err)
            : formatApiError(err, message(EXPLORER_MSG.ERROR_GENERIC));
        onError?.(msg);
      } finally {
        setPending(null);
      }
    },
    [onError],
  );

  const handleOpen = useCallback(() => {
    if (!item) return;
    void runItemAction("open", () => handlers.onOpen(item));
  }, [handlers, item, runItemAction]);

  const handlePreview = useCallback(
    (event?: React.MouseEvent<HTMLButtonElement>) => {
      if (!item) return;
      const opener =
        event?.currentTarget ??
        (typeof document !== "undefined" ? document.activeElement : null);
      void runItemAction("preview", () =>
        handlers.onPreview(item, opener as HTMLElement | null),
      );
    },
    [handlers, item, runItemAction],
  );

  /** Shared create-folder validation for the host prompt and in-app dialog. */
  const submitCreateFolderName = useCallback(
    (parent: PSPathItem, name: string | null) => {
      if (!name) return;
      if (folderNameContainsNul(name)) {
        onError?.(message(EXPLORER_MSG.ACTION_CREATE_FOLDER_NUL));
        return;
      }
      if (!isValidExplorerFolderName(name)) {
        onError?.(message(EXPLORER_MSG.ACTION_CREATE_FOLDER_INVALID));
        return;
      }
      void runItemAction("createFolder", () => handlers.onCreateFolder(parent, name));
    },
    [handlers, onError, runItemAction],
  );

  const handleCreateFolder = useCallback(() => {
    const parent = folder ?? item;
    if (!parent) return;
    if (handlers.prompt) {
      submitCreateFolderName(
        parent,
        handlers.prompt(message(EXPLORER_MSG.PROMPT_NEW_FOLDER_NAME), "New Folder"),
      );
      return;
    }
    setPendingPrompt({
      label: message(EXPLORER_MSG.PROMPT_NEW_FOLDER_NAME),
      defaultValue: "New Folder",
      testIdPrefix: "explorer-create-folder-prompt",
      onSubmit: (name) => submitCreateFolderName(parent, name),
    });
  }, [folder, handlers, item, submitCreateFolderName]);

  const handleCreatePage = useCallback(() => {
    if (!(folder ?? item)) {
      return;
    }
    setCreatePageOpen(true);
  }, [folder, item]);

  const handleCreateAsset = useCallback(() => {
    if (!(folder ?? item)) {
      return;
    }
    setCreateAssetOpen(true);
  }, [folder, item]);

  const uploadFolder = (
    folder?.path ??
    folder?.folderPath ??
    item?.folderPath ??
    ""
  ).trim();

  const handleUploadFiles = useCallback(() => {
    if (!uploadFolder) {
      return;
    }
    setUploadOpen(true);
  }, [uploadFolder]);

  const handleRename = useCallback(() => {
    if (!item) return;
    if (isExplorerSiteRootItem(item)) {
      onError?.(message(EXPLORER_MSG.FOLDER_RENAME_USE_SITE));
      return;
    }
    if (isFolder(item)) {
      setRenameFolderItem(item);
      return;
    }
    const submitRename = (newName: string | null) => {
      if (!newName || newName === item.name) return;
      if (folderNameContainsNul(newName)) {
        onError?.(message(EXPLORER_MSG.ACTION_RENAME_ITEM_NUL));
        return;
      }
      void runItemAction("rename", () => handlers.onRename(item, newName));
    };
    if (handlers.prompt) {
      submitRename(
        handlers.prompt(
          message(EXPLORER_MSG.PROMPT_NEW_NAME),
          item.name ?? item.path,
        ),
      );
      return;
    }
    setPendingPrompt({
      label: message(EXPLORER_MSG.PROMPT_NEW_NAME),
      defaultValue: item.name ?? item.path ?? "",
      testIdPrefix: "explorer-rename-item-prompt",
      onSubmit: submitRename,
    });
  }, [handlers, item, onError, runItemAction]);

  const handleMove = useCallback(() => {
    if (!item) return;
    setMovePickerItem(item);
  }, [item]);

  const handleCopy = useCallback(() => {
    if (!item) return;
    setCopyPickerItem(item);
  }, [item]);

  const handleClone = useCallback(() => {
    if (!item) return;
    setClonePickerItem(item);
  }, [item]);

  const handleDelete = useCallback(() => {
    if (!item) return;
    const body = `${message(EXPLORER_MSG.CONFIRM_DELETE_BODY)}\n\n${item.path}`;
    if (handlers.confirm) {
      if (!handlers.confirm(body)) return;
      void runItemAction("delete", () => handlers.onDelete(item));
      return;
    }
    setPendingConfirm({
      title: message(EXPLORER_MSG.CONFIRM_DELETE_TITLE),
      body,
      testIdPrefix: "explorer-delete-confirm",
      onConfirm: () =>
        void runItemAction("delete", () => handlers.onDelete(item)),
    });
  }, [handlers, item, runItemAction]);

  const multiRestore =
    (checkedItems?.length ?? 0) >= 2 &&
    Boolean(handlers.onRestoreChecked) &&
    ((checkedItems ?? []).some((row) =>
      isRecyclingExplorerPath(row.path ?? row.folderPath),
    ) ||
      isRecyclingExplorerPath(
        folder?.path ?? folder?.folderPath ?? item?.folderPath ?? item?.path,
      ));

  const handleRestore = useCallback(() => {
    if (multiRestore && handlers.onRestoreChecked) {
      handlers.onRestoreChecked();
      return;
    }
    if (!item) return;
    // Single-item restore confirms naming the recycled row (#6470);
    // multi-select restore keeps the shell-owned confirm dialog.
    setRestoreItem(item);
  }, [handlers, item, multiRestore]);

  const multiPurge =
    (checkedItems?.length ?? 0) >= 2 &&
    Boolean(handlers.onPurgeChecked) &&
    ((checkedItems ?? []).some((row) =>
      isRecyclingExplorerPath(row.path ?? row.folderPath),
    ) ||
      isRecyclingExplorerPath(
        folder?.path ?? folder?.folderPath ?? item?.folderPath ?? item?.path,
      ));

  const handlePurge = useCallback(() => {
    if (multiPurge && handlers.onPurgeChecked) {
      handlers.onPurgeChecked();
      return;
    }
    if (!item) return;
    if (handlers.confirm) {
      if (!handlers.confirm(message(EXPLORER_MSG.CONFIRM_PURGE))) return;
      void runItemAction("purge", () => handlers.onPurge(item));
      return;
    }
    setPendingConfirm({
      title: message(EXPLORER_MSG.ACTION_PURGE),
      body: message(EXPLORER_MSG.CONFIRM_PURGE),
      testIdPrefix: "explorer-reduced-purge-confirm",
      onConfirm: () =>
        void runItemAction("purge", () => handlers.onPurge(item)),
    });
  }, [handlers, item, multiPurge, runItemAction]);

  const handleEmptyRecycle = useCallback(() => {
    // Emptying is permanent: the confirm dialog lists the bin contents
    // (loading / empty / error states) and reports each removed item (#6470).
    setEmptyRecycleOpen(true);
  }, []);

  const restoreEligible =
    multiRestore ||
    (Boolean(item) &&
      itemWrite &&
      isRecyclingExplorerPath(item?.path ?? item?.folderPath));

  const purgeEligible = multiPurge || restoreEligible;

  const emptyEligible = isRecyclingExplorerPath(
    folder?.path ?? folder?.folderPath ?? item?.folderPath ?? item?.path,
  );

  const isBusy = busy || pending !== null;
  const previewEnabled =
    Boolean(item) && hasPreviewHandler && isPreviewableItem(item) && !isBusy;

  const shortcutHandle = useMemo<ReducedActionsHandle>(
    () => ({
      requestRename: () => {
        if (!item || !itemWrite || isBusy) {
          return false;
        }
        handleRename();
        return true;
      },
      requestDelete: () => {
        if (!item || !itemWrite || isBusy) {
          return false;
        }
        handleDelete();
        return true;
      },
    }),
    [item, itemWrite, isBusy, handleRename, handleDelete],
  );
  useImperativeHandle(ref, () => shortcutHandle, [shortcutHandle]);

  return (
    <div
      style={actionsBarStyle}
      role="toolbar"
      aria-label={message(EXPLORER_MSG.TITLE)}
      data-testid="reduced-actions"
    >
      <button
        type="button"
        style={actionButtonStyle(!item || isBusy)}
        disabled={!item || isBusy}
        onClick={handleOpen}
        data-testid="action-open"
      >
        {message(EXPLORER_MSG.ACTION_OPEN)}
      </button>
      <button
        type="button"
        style={actionButtonStyle(!previewEnabled)}
        disabled={!previewEnabled}
        onClick={handlePreview}
        data-testid="action-preview"
        aria-label={message(EXPLORER_MSG.ACTION_PREVIEW)}
        title={
          item && hasPreviewHandler && !isPreviewableItem(item)
            ? message(EXPLORER_MSG.PREVIEW_UNAVAILABLE)
            : message(EXPLORER_MSG.ACTION_PREVIEW)
        }
      >
        {message(EXPLORER_MSG.ACTION_PREVIEW)}
      </button>
      <button
        type="button"
        style={actionButtonStyle(!folderWrite || isBusy)}
        disabled={!folderWrite || isBusy}
        onClick={handleCreateFolder}
        data-testid="action-create-folder"
      >
        {message(EXPLORER_MSG.ACTION_CREATE_FOLDER)}
      </button>
      <button
        type="button"
        style={actionButtonStyle(!folderWrite || isBusy)}
        disabled={!folderWrite || isBusy}
        onClick={handleCreatePage}
        data-testid="action-create-page"
      >
        {message(EXPLORER_MSG.ACTION_CREATE_PAGE)}
      </button>
      <button
        type="button"
        style={actionButtonStyle(!folderWrite || isBusy)}
        disabled={!folderWrite || isBusy}
        onClick={handleCreateAsset}
        data-testid="action-create-asset"
      >
        {message(EXPLORER_MSG.ACTION_CREATE_ASSET)}
      </button>
      <button
        type="button"
        style={actionButtonStyle(!folderWrite || !uploadFolder || isBusy)}
        disabled={!folderWrite || !uploadFolder || isBusy}
        onClick={handleUploadFiles}
        data-testid="action-upload-files"
      >
        {message(EXPLORER_MSG.UPLOAD_FILES)}
      </button>
      <button
        type="button"
        style={actionButtonStyle(!item || !itemWrite || isBusy)}
        disabled={!item || !itemWrite || isBusy}
        onClick={handleRename}
        data-testid="action-rename"
        aria-keyshortcuts="F2"
        title={message(EXPLORER_MSG.SHORTCUT_RENAME_HINT)}
      >
        {message(EXPLORER_MSG.ACTION_RENAME)}
      </button>
      <button
        type="button"
        style={actionButtonStyle(!item || !itemWrite || isBusy)}
        disabled={!item || !itemWrite || isBusy}
        onClick={handleMove}
        data-testid="action-move"
      >
        {message(EXPLORER_MSG.ACTION_MOVE)}
      </button>
      <button
        type="button"
        style={actionButtonStyle(!item || !itemWrite || isBusy)}
        disabled={!item || !itemWrite || isBusy}
        onClick={handleCopy}
        data-testid="action-copy"
      >
        {message(EXPLORER_MSG.ACTION_COPY)}
      </button>
      <button
        type="button"
        style={actionButtonStyle(!item || !itemWrite || isBusy)}
        disabled={!item || !itemWrite || isBusy}
        onClick={handleClone}
        data-testid="action-clone"
      >
        {message(EXPLORER_MSG.ACTION_CLONE)}
      </button>
      <button
        type="button"
        style={actionButtonStyle(!item || !itemWrite || isBusy)}
        disabled={!item || !itemWrite || isBusy}
        onClick={handleDelete}
        data-testid="action-delete"
        aria-keyshortcuts="Delete"
        title={message(EXPLORER_MSG.SHORTCUT_DELETE_HINT)}
      >
        {message(EXPLORER_MSG.ACTION_DELETE)}
      </button>
      <button
        type="button"
        style={actionButtonStyle(!restoreEligible || isBusy)}
        disabled={!restoreEligible || isBusy}
        onClick={handleRestore}
        data-testid="action-restore"
      >
        {message(EXPLORER_MSG.ACTION_RESTORE)}
      </button>
      {purgeEligible ? (
        <button
          type="button"
          style={actionButtonStyle(isBusy)}
          disabled={isBusy}
          onClick={handlePurge}
          data-testid="action-purge"
        >
          {message(EXPLORER_MSG.ACTION_PURGE)}
        </button>
      ) : null}
      <button
        type="button"
        style={actionButtonStyle(!emptyEligible || isBusy)}
        disabled={!emptyEligible || isBusy}
        onClick={handleEmptyRecycle}
        data-testid="action-empty-recycle"
      >
        {message(EXPLORER_MSG.ACTION_EMPTY_RECYCLE)}
      </button>
      {renameFolderItem ? (
        <FolderRenameDialog
          currentName={renameFolderItem.name ?? ""}
          takenNames={siblingFolderNames}
          busy={isBusy}
          onCancel={() => setRenameFolderItem(null)}
          onRename={async (newName) => {
            await handlers.onRename(renameFolderItem, newName);
            setRenameFolderItem(null);
          }}
        />
      ) : null}
      {createPageOpen ? (
        <CreatePageDialog
          busy={isBusy}
          onCancel={() => setCreatePageOpen(false)}
          onCreate={async (name, contentType) => {
            const parent = folder ?? item;
            if (!parent) {
              return;
            }
            const create =
              handlers.onCreatePage ??
              ((p, pageName, type) => createPageInSelectedFolder(p, pageName, type));
            await create(parent, name, contentType);
            setCreatePageOpen(false);
          }}
        />
      ) : null}
      {createAssetOpen ? (
        <CreateAssetDialog
          busy={isBusy}
          onCancel={() => setCreateAssetOpen(false)}
          onCreate={async (name, contentType) => {
            const parent = folder ?? item;
            if (!parent) {
              return;
            }
            const create =
              handlers.onCreateAsset ??
              ((p, assetName, type) => createAssetInSelectedFolder(p, assetName, type));
            await create(parent, name, contentType);
            setCreateAssetOpen(false);
          }}
        />
      ) : null}
      {uploadOpen ? (
        <UploadAssetsDialog
          folder={uploadFolder}
          busy={isBusy}
          uploadOne={uploadOne}
          onUploaded={onUploaded}
          onClose={() => setUploadOpen(false)}
        />
      ) : null}
      {copyPickerItem ? (
        <CopyDestinationPickerDialog
          defaultPath={copyPickerItem.folderPath ?? "/"}
          onPick={(target) => {
            const source = copyPickerItem;
            setCopyPickerItem(null);
            void runItemAction("copy", () => handlers.onCopy(source, target));
          }}
          onCancel={() => setCopyPickerItem(null)}
        />
      ) : null}
      {clonePickerItem ? (
        <CloneToFolderDialog
          itemName={(clonePickerItem.name ?? clonePickerItem.path ?? "").trim()}
          defaultPath={clonePickerItem.folderPath ?? "/"}
          defaultName={(clonePickerItem.name ?? "").trim()}
          onCancel={() => setClonePickerItem(null)}
          onClone={async (destPath, newName) => {
            const source = clonePickerItem;
            await handlers.onClone(source, destPath, newName);
            setClonePickerItem(null);
          }}
          onRetryRename={async (copyPath, nextName) => {
            // Rename-only retry after a rename-step partial failure
            // (#7551): renames the persisted generated-name copy without a
            // second copy POST, so retrying never duplicates the copy. The
            // copy keeps the source kind, so the folder/item split matches
            // the clone rename branch.
            const source = clonePickerItem;
            if (!source) {
              return;
            }
            await handlers.onRename(
              { ...source, path: copyPath },
              nextName,
            );
            setClonePickerItem(null);
          }}
        />
      ) : null}
      {movePickerItem ? (
        <MoveDestinationPickerDialog
          defaultPath={movePickerItem.folderPath ?? "/"}
          onPick={(target) => {
            const source = movePickerItem;
            setMovePickerItem(null);
            void runItemAction("move", () => handlers.onMove(source, target));
          }}
          onCancel={() => setMovePickerItem(null)}
        />
      ) : null}
      {restoreItem ? (
        <RestoreConfirmDialog
          itemName={
            (restoreItem.name ?? restoreItem.path ?? restoreItem.id ?? "").trim() ||
            undefined
          }
          targetFolderPath={
            originalParentPathForRecycledItem(restoreItem) ?? ""
          }
          originalParentMissing={
            originalParentPathForRecycledItem(restoreItem) === null
          }
          onConfirm={(targetFolderPath) => {
            const target = restoreItem;
            setRestoreItem(null);
            void runItemAction("restore", () =>
              handlers.onRestore(target, targetFolderPath),
            );
          }}
          onCancel={() => setRestoreItem(null)}
        />
      ) : null}
      {emptyRecycleOpen ? (
        <EmptyRecycleDialog
          binPath={folder?.path ?? "/Recycling"}
          loadBin={loadRecycleBin}
          runEmpty={() => handlers.onEmptyRecycle()}
          onDone={() => setEmptyRecycleOpen(false)}
        />
      ) : null}
      {pendingPrompt ? (
        <ExplorerPromptDialog
          label={pendingPrompt.label}
          defaultValue={pendingPrompt.defaultValue}
          testIdPrefix={pendingPrompt.testIdPrefix}
          onSubmit={(value) => {
            const request = pendingPrompt;
            setPendingPrompt(null);
            request.onSubmit(value);
          }}
          onCancel={() => setPendingPrompt(null)}
        />
      ) : null}
      {pendingConfirm ? (
        <ExplorerConfirmDialog
          title={pendingConfirm.title}
          body={pendingConfirm.body}
          testIdPrefix={pendingConfirm.testIdPrefix}
          onConfirm={() => {
            const request = pendingConfirm;
            setPendingConfirm(null);
            request.onConfirm();
          }}
          onCancel={() => setPendingConfirm(null)}
        />
      ) : null}
    </div>
  );
});

/**
 * Default handler set wired to {@link pathApi}. The shell uses this when
 * no override is supplied. Each handler maps the UI payload to the
 * server contract and translates failures into thrown errors.
 *
 * <p><strong>Note for hosts</strong>: {@link ReducedActionHandlers.onOpen}
 * is a no-op for folder items (navigation into a folder is owned by the
 * shell via tree/list selection, not the action bar). Hosts that surface
 * the explorer in a context where the user can double-click open a
 * content item must override {@link ReducedActionHandlers.onOpen} for
 * non-folder items (e.g. delegate to {@code openInEditor}).</p>
 *
 * <p>{@link ReducedActionHandlers.onPreview} defaults to a no-op here;
 * {@link ContentExplorerShell} overrides with product {@code openPreviewItem}
 * (#2733). UI grays out Preview when no handler is supplied or the selection
 * is not previewable.</p>
 */
async function createPageInSelectedFolder(
  parent: PSPathItem,
  name: string,
  contentType: string,
): Promise<void> {
  let templateId: string | undefined;
  if (isExplorerPageType(contentType)) {
    const templates = await loadPageTemplates(parent.path, contentType);
    if (templates.length === 0) {
      throw new Error(message(EXPLORER_MSG.ACTION_CREATE_PAGE_NO_TEMPLATE));
    }
    templateId = templates[0]?.id;
  }
  await createEditorItem({
    contentType,
    folderPath: parent.path,
    name,
    templateId,
  });
}

async function createAssetInSelectedFolder(
  parent: PSPathItem,
  name: string,
  contentType: string,
): Promise<void> {
  if (isExplorerPageType(contentType)) {
    throw new Error(message(EXPLORER_MSG.ACTION_CREATE_ASSET_NEEDS_TYPE));
  }
  await createEditorItem({
    contentType,
    folderPath: parent.path,
    name,
  });
}

export function defaultReducedActionHandlers(): ReducedActionHandlers {
  return {
    onOpen: (item) => {
      if (isFolder(item)) {
        // Folder open = navigation is owned by the shell via tree/list
        // selection (clicking a folder in the tree sets selection.folderPath).
        return;
      }
      // Non-folder open: hosts must override onOpen to perform real work
      // (e.g. navigate to the editor). Default is a no-op so the shell
      // can use the default handlers without throwing for folders.
      return;
    },
    onPreview: () => {
      // Shell supplies openPreviewItem; isolated hosts without a handler
      // keep Preview disabled via hasPreviewHandler=false.
    },
    onCreateFolder: async (parent, name) => {
      await addNewFolder(parent.path, name);
    },
    onCreatePage: async (parent, name, contentType) => {
      await createPageInSelectedFolder(parent, name, contentType);
    },
    onCreateAsset: async (parent, name, contentType) => {
      await createAssetInSelectedFolder(parent, name, contentType);
    },
    onRename: async (item, newName) => {
      if (isFolder(item)) {
        await renameFolder({ path: item.path, newName });
        return;
      }
      await renameFolderItem({ itemPath: item.path, newName });
    },
    onMove: async (item, targetPath) => {
      const body = { sourcePath: item.path, targetPath };
      // Folders: POST /folders/move/folder. Pages/files/assets:
      // POST /folders/move/item — both endpoints surface 403/404/409
      // instead of wrapping the failure as 500 (#4601).
      if (isFolder(item)) {
        await moveFolder(body);
      } else {
        await moveFolderItem(body);
      }
    },
    onCopy: async (item, targetPath) => {
      const body = { sourcePath: item.path, targetPath };
      // Folders: POST /folders/copy/folder. Pages/files/assets:
      // POST /folders/copy/item — copy/folder 500s for non-folders (#3656).
      if (isFolder(item)) {
        await copyFolder(body);
      } else {
        await copyFolderItem(body);
      }
    },
    onClone: async (item, targetPath, newName) => {
      // Clone posts copy/item (or copy/folder) and then renames the copy
      // inside the destination. The copy endpoint names the NewCopy itself
      // (cross-folder copies are uniquified, e.g. name-1) and does not
      // report that name, so the orchestrator re-lists the destination
      // and renames the listing delta. The collision gate inside
      // runCloneItemToFolder blocks before the copy POST (#7527).
      const sourceName = (item.name ?? item.path ?? "").trim() || newName;
      await runCloneItemToFolder({
        sourcePath: item.path,
        sourceName,
        destPath: targetPath,
        newName,
        copyOne: async (sourcePath, destPath) => {
          const body = { sourcePath, targetPath: destPath };
          if (isFolder(item)) {
            await copyFolder(body);
            return;
          }
          await copyFolderItem(body);
        },
        renameOne: async (itemPath, nextName) => {
          if (isFolder(item)) {
            await renameFolder({ path: itemPath, newName: nextName });
            return;
          }
          await renameFolderItem({ itemPath, newName: nextName });
        },
        listDest: async (destPath) => {
          try {
            const children = await findChildren(destPath);
            return children.map((child) => child.name ?? "");
          } catch {
            throw new Error(
              message(EXPLORER_MSG.CLONE_DEST_LIST_FAILED)
                .split("{path}")
                .join(destPath),
            );
          }
        },
      });
    },
    onDelete: async (item) => {
      if (isFolder(item)) {
        await deleteItem(item.path, { guid: item.id });
        return;
      }
      await deleteFolderItem(item.path);
    },
    onRestore: async (item, targetFolderPath) => {
      await restoreRecycledItem(
        String(item.id ?? "").trim(),
        targetFolderPath,
      );
    },
    onPurge: async (item) => {
      await purgeRecycledItem(String(item.id ?? "").trim());
    },
    onEmptyRecycle: async () => {
      await emptyRecycleBin();
    },
  };
}