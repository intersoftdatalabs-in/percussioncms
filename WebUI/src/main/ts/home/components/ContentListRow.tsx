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
  rowActionPending?: "preview" | "copy" | "delete" | null;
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
      deleteSubmitted &&
      prevPendingRef.current === "delete" &&
      rowActionPending == null
    ) {
      setConfirmingDelete(false);
      setDeleteSubmitted(false);
    }
    prevPendingRef.current = rowActionPending;
  }, [rowActionPending, deleteSubmitted]);
  const label = String(itemLabel(item, index, fallbackLabel));
  const path =
    item.path != null && String(item.path).trim()
      ? String(item.path).trim()
      : "";
  const status =
    item.status != null && String(item.status).trim()
      ? String(item.status).trim()
      : "";
  const metaParts = [path, status].filter(Boolean);
  const canBookmark =
    bookmarkMode !== "none" && isBookmarkableItem(item) && onBookmark != null;
  const isFolderRow =
    item.folder === true ||
    String(item.type ?? "").toLowerCase() === "folder";
  const showPreview = !isFolderRow && onPreview != null;
  const showCopy = !isFolderRow && onCopy != null;
  const showDelete = !isFolderRow && onDelete != null;

  let bookmarkLabel = message(MSG.BOOKMARK_ADD);
  if (bookmarkMode === "remove" || (bookmarkMode === "toggle" && isBookmarked)) {
    bookmarkLabel = message(MSG.BOOKMARK_REMOVE);
  }

  const bookmarkTitle =
    bookmarkMode === "remove" || (bookmarkMode === "toggle" && isBookmarked)
      ? message(MSG.BOOKMARK_REMOVE)
      : message(MSG.BOOKMARK_ADD);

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
        {metaParts.length > 0 && (
          <span style={itemMetaStyle} data-testid={`${testIdPrefix}-meta`}>
            {metaParts.join(" · ")}
          </span>
        )}
      </div>
      <div style={itemActionsStyle}>
        {canBookmark && (
          <button
            type="button"
            style={actionButtonStyle(
              bookmarkMode === "remove" || isBookmarked ? "danger" : "secondary",
            )}
            data-testid={`${testIdPrefix}-bookmark`}
            aria-label={bookmarkTitle}
            title={bookmarkTitle}
            aria-pressed={
              bookmarkMode === "toggle" ? isBookmarked : undefined
            }
            disabled={bookmarkPending}
            onClick={() => onBookmark?.(item)}
          >
            {bookmarkPending ? message(MSG.LOADING) : bookmarkLabel}
          </button>
        )}
        {showPreview && (
          <button
            type="button"
            style={actionButtonStyle("secondary")}
            data-testid={`${testIdPrefix}-preview`}
            disabled={rowActionPending != null}
            onClick={() => onPreview?.(item)}
          >
            {rowActionPending === "preview"
              ? message(MSG.LOADING)
              : message(MSG.ROW_PREVIEW)}
          </button>
        )}
        {showCopy && (
          <button
            type="button"
            style={actionButtonStyle("secondary")}
            data-testid={`${testIdPrefix}-copy`}
            disabled={rowActionPending != null}
            onClick={() => onCopy?.(item)}
          >
            {rowActionPending === "copy"
              ? message(MSG.LOADING)
              : message(MSG.ROW_COPY)}
          </button>
        )}
        {showDelete && (
          <button
            type="button"
            style={actionButtonStyle("danger")}
            data-testid={`${testIdPrefix}-delete`}
            disabled={rowActionPending != null}
            onClick={() => setConfirmingDelete(true)}
          >
            {message(MSG.ROW_DELETE)}
          </button>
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
      {showDelete && confirmingDelete && (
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
              setDeleteSubmitted(true);
              onDelete?.(item);
              // Hosts without a pending transition (plain seams) never
              // flip rowActionPending; close on the next tick then. Real
              // hosts pend synchronously, so the effect above closes the
              // bar when the delete completes instead.
              window.setTimeout(() => {
                if (pendingRef.current == null) {
                  setConfirmingDelete(false);
                  setDeleteSubmitted(false);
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
            onClick={() => setConfirmingDelete(false)}
          >
            {message(MSG.ROW_DELETE_CANCEL)}
          </button>
        </div>
      )}
    </li>
  );
}
