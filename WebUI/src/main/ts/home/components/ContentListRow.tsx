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

import React, { useEffect, useRef, useState } from "react";
import type { ContentListItem } from "../../api/home/types";
import { isBookmarkableItem } from "../../api/home/homeApi";
import { MKD_LANG_IGNORE_ATTR } from "../../i18n/mkdLangIgnore";
import { message, MSG } from "../../i18n/message";
import {
  actionButtonStyle,
  itemActionsStyle,
  itemLabelStyle,
  itemMetaStyle,
  itemPrimaryStyle,
  listItemStyle,
} from "../home.styles";

export type BookmarkMode = "add" | "remove" | "toggle" | "none";
type RowActionPending = "preview" | "copy" | "delete" | null;

export interface ContentListRowProps {
  item: ContentListItem;
  index?: number;
  /** Fallback label when name/title/path/id are empty */
  fallbackLabel?: string;
  onOpenItem?: (item: ContentListItem) => void;
  /** Bookmark control mode. Default none. */
  bookmarkMode?: BookmarkMode;
  isBookmarked?: boolean;
  bookmarkPending?: boolean;
  onBookmark?: (item: ContentListItem) => void;
  /** Extra action slot (e.g. open folder) replaces default Open when provided */
  primaryAction?: React.ReactNode;
  testIdPrefix?: string;
  /** Preview action (#8543). Hidden for folders. */
  onPreview?: (item: ContentListItem) => void;
  /** Copy (new copy in same folder) action (#8543). Hidden for folders. */
  onCopy?: (item: ContentListItem) => void;
  /** Delete action (#8543); the row shows an inline confirmation first. */
  onDelete?: (item: ContentListItem) => void;
  /** Row-action kind currently running for this row, if any. */
  rowActionPending?: RowActionPending;
}

function itemLabel(item: ContentListItem, index: number, fallback?: string): string {
  return (
    item.name ||
    item.title ||
    item.path ||
    item.id ||
    fallback ||
    `item-${index}`
  );
}

function trimmedText(value: string | undefined): string {
  if (value == null) {
    return "";
  }
  return String(value).trim();
}

function isFolderRowItem(item: ContentListItem): boolean {
  return (
    item.folder === true ||
    String(item.type ?? "").toLowerCase() === "folder"
  );
}

interface RowVisibilityFlags {
  canBookmark: boolean;
  showPreview: boolean;
  showCopy: boolean;
  showDelete: boolean;
}

function rowVisibilityFlags(
  bookmarkMode: BookmarkMode,
  item: ContentListItem,
  callbacks: {
    onBookmark?: (item: ContentListItem) => void;
    onPreview?: (item: ContentListItem) => void;
    onCopy?: (item: ContentListItem) => void;
    onDelete?: (item: ContentListItem) => void;
  },
): RowVisibilityFlags {
  const isFolder = isFolderRowItem(item);
  return {
    canBookmark:
      bookmarkMode !== "none" &&
      isBookmarkableItem(item) &&
      callbacks.onBookmark != null,
    showPreview: !isFolder && callbacks.onPreview != null,
    showCopy: !isFolder && callbacks.onCopy != null,
    showDelete: !isFolder && callbacks.onDelete != null,
  };
}

interface BookmarkControlState {
  label: string;
  title: string;
  tone: "danger" | "secondary";
  pressed: boolean | undefined;
}

function bookmarkControl(
  bookmarkMode: BookmarkMode,
  isBookmarked: boolean,
): BookmarkControlState {
  const removing =
    bookmarkMode === "remove" || (bookmarkMode === "toggle" && isBookmarked);
  return {
    label: removing ? message(MSG.BOOKMARK_REMOVE) : message(MSG.BOOKMARK_ADD),
    title: removing ? message(MSG.BOOKMARK_REMOVE) : message(MSG.BOOKMARK_ADD),
    tone: bookmarkMode === "remove" || isBookmarked ? "danger" : "secondary",
    pressed: bookmarkMode === "toggle" ? isBookmarked : undefined,
  };
}

function shouldCloseDeleteConfirm(
  deleteSubmitted: boolean,
  previousPending: RowActionPending,
  rowActionPending: RowActionPending,
): boolean {
  return (
    deleteSubmitted &&
    previousPending === "delete" &&
    rowActionPending == null
  );
}

function RowMeta({
  parts,
  testIdPrefix,
}: {
  parts: string[];
  testIdPrefix: string;
}): React.ReactElement | null {
  if (parts.length === 0) {
    return null;
  }
  return (
    <span style={itemMetaStyle} data-testid={`${testIdPrefix}-meta`}>
      {parts.join(" · ")}
    </span>
  );
}

interface BookmarkButtonProps {
  item: ContentListItem;
  control: BookmarkControlState;
  pending: boolean;
  onBookmark?: (item: ContentListItem) => void;
  testIdPrefix: string;
}

function BookmarkButton({
  item,
  control,
  pending,
  onBookmark,
  testIdPrefix,
}: BookmarkButtonProps): React.ReactElement {
  return (
    <button
      type="button"
      style={actionButtonStyle(control.tone)}
      data-testid={`${testIdPrefix}-bookmark`}
      aria-label={control.title}
      title={control.title}
      aria-pressed={control.pressed}
      disabled={pending}
      onClick={() => onBookmark?.(item)}
    >
      {pending ? message(MSG.LOADING) : control.label}
    </button>
  );
}

interface RowActionButtonProps {
  testId: string;
  labelKey: string;
  pending: boolean;
  disabled: boolean;
  tone: "secondary" | "danger";
  onClick: () => void;
}

function RowActionButton({
  testId,
  labelKey,
  pending,
  disabled,
  tone,
  onClick,
}: RowActionButtonProps): React.ReactElement {
  return (
    <button
      type="button"
      style={actionButtonStyle(tone)}
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
    >
      {pending ? message(MSG.LOADING) : message(labelKey)}
    </button>
  );
}

interface DeleteConfirmBarProps {
  testIdPrefix: string;
  rowActionPending: RowActionPending;
  pendingRef: { current: RowActionPending };
  onConfirm: () => void;
  onClose: () => void;
  onCancel: () => void;
}

function DeleteConfirmBar({
  testIdPrefix,
  rowActionPending,
  pendingRef,
  onConfirm,
  onClose,
  onCancel,
}: DeleteConfirmBarProps): React.ReactElement {
  return (
    <div
      role="alertdialog"
      aria-label={message(MSG.ROW_DELETE_CONFIRM)}
      data-testid={`${testIdPrefix}-delete-confirm-bar`}
      style={{ display: "flex", gap: 8, alignItems: "center" }}
    >
      <span>{message(MSG.ROW_DELETE_CONFIRM)}</span>
      <button
        type="button"
        style={actionButtonStyle("danger")}
        data-testid={`${testIdPrefix}-delete-confirm`}
        disabled={rowActionPending === "delete"}
        onClick={() => {
          onConfirm();
          // Hosts without a pending transition (plain seams) never flip
          // rowActionPending; close on the next tick then. Real hosts
          // pend synchronously, so the effect above closes the bar when
          // the delete completes instead.
          window.setTimeout(() => {
            if (pendingRef.current == null) {
              onClose();
            }
          }, 0);
        }}
      >
        {rowActionPending === "delete"
          ? message(MSG.LOADING)
          : message(MSG.ROW_DELETE)}
      </button>
      <button
        type="button"
        style={actionButtonStyle("ghost")}
        data-testid={`${testIdPrefix}-delete-cancel`}
        disabled={rowActionPending != null}
        onClick={onCancel}
      >
        {message(MSG.ROW_DELETE_CANCEL)}
      </button>
    </div>
  );
}

/**
 * Shared Home list row: primary label, optional path meta, Open + bookmark actions.
 */
export function ContentListRow({
  item,
  index = 0,
  fallbackLabel,
  onOpenItem,
  bookmarkMode = "none",
  isBookmarked = false,
  bookmarkPending = false,
  onBookmark,
  primaryAction,
  testIdPrefix = "home-item",
  onPreview,
  onCopy,
  onDelete,
  rowActionPending = null,
}: ContentListRowProps): React.ReactElement {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteSubmitted, setDeleteSubmitted] = useState(false);
  const prevPendingRef = useRef(rowActionPending);
  const pendingRef = useRef(rowActionPending);
  // Keep the confirm bar mounted (with its Loading state) while the
  // delete runs; close it once the pending transition completes.
  useEffect(() => {
    pendingRef.current = rowActionPending;
    if (
      shouldCloseDeleteConfirm(
        deleteSubmitted,
        prevPendingRef.current,
        rowActionPending,
      )
    ) {
      setConfirmingDelete(false);
      setDeleteSubmitted(false);
    }
    prevPendingRef.current = rowActionPending;
  }, [rowActionPending, deleteSubmitted]);
  const label = String(itemLabel(item, index, fallbackLabel));
  const path = trimmedText(item.path);
  const status = trimmedText(item.status);
  const metaParts = [path, status].filter(Boolean);
  const flags = rowVisibilityFlags(bookmarkMode, item, {
    onBookmark,
    onPreview,
    onCopy,
    onDelete,
  });
  const bookmark = bookmarkControl(bookmarkMode, isBookmarked);

  return (
    <li
      style={listItemStyle}
      data-testid={`${testIdPrefix}-row`}
      data-item-id={item.id ?? undefined}
      data-bookmarked={isBookmarked ? "true" : "false"}
    >
      <div
        style={itemLabelStyle}
        {...{ [MKD_LANG_IGNORE_ATTR]: "1" as const }}
      >
        <span style={itemPrimaryStyle}>{label}</span>
        <RowMeta parts={metaParts} testIdPrefix={testIdPrefix} />
      </div>
      <div style={itemActionsStyle}>
        {flags.canBookmark && (
          <BookmarkButton
            item={item}
            control={bookmark}
            pending={bookmarkPending}
            onBookmark={onBookmark}
            testIdPrefix={testIdPrefix}
          />
        )}
        {flags.showPreview && (
          <RowActionButton
            testId={`${testIdPrefix}-preview`}
            labelKey={MSG.ROW_PREVIEW}
            pending={rowActionPending === "preview"}
            disabled={rowActionPending != null}
            tone="secondary"
            onClick={() => onPreview?.(item)}
          />
        )}
        {flags.showCopy && (
          <RowActionButton
            testId={`${testIdPrefix}-copy`}
            labelKey={MSG.ROW_COPY}
            pending={rowActionPending === "copy"}
            disabled={rowActionPending != null}
            tone="secondary"
            onClick={() => onCopy?.(item)}
          />
        )}
        {flags.showDelete && (
          <RowActionButton
            testId={`${testIdPrefix}-delete`}
            labelKey={MSG.ROW_DELETE}
            pending={false}
            disabled={rowActionPending != null}
            tone="danger"
            onClick={() => setConfirmingDelete(true)}
          />
        )}
        {primaryAction ?? (
          <button
            type="button"
            style={actionButtonStyle("primary")}
            data-testid={`${testIdPrefix}-open`}
            onClick={() => onOpenItem?.(item)}
          >
            {message(MSG.OPEN_ITEM)}
          </button>
        )}
      </div>
      {flags.showDelete && confirmingDelete && (
        <DeleteConfirmBar
          testIdPrefix={testIdPrefix}
          rowActionPending={rowActionPending}
          pendingRef={pendingRef}
          onConfirm={() => {
            setDeleteSubmitted(true);
            onDelete?.(item);
          }}
          onClose={() => {
            setConfirmingDelete(false);
            setDeleteSubmitted(false);
          }}
          onCancel={() => setConfirmingDelete(false)}
        />
      )}
    </li>
  );
}
