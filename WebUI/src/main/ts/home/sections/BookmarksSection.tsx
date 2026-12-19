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

import React, { useCallback, useEffect, useState } from "react";
import { isSessionRedirectError } from "../../api/client";
import {
  contentItemId,
  fetchMyContent,
  formatApiError,
  removeFromMyPages,
} from "../../api/home/homeApi";
import type { ContentListItem } from "../../api/home/types";
import { message, MSG } from "../../i18n/message";
import { ContentListRow } from "../components/ContentListRow";
import {
  useHomeRowActions,
  type UseHomeRowActionsResult,
} from "../hooks/useHomeRowActions";
import {
  emptyStateStyle,
  errorStyle,
  listStyle,
  sectionHintStyle,
} from "../home.styles";

export interface BookmarksSectionProps {
  onOpenItem?: (item: ContentListItem) => void;
  onPreviewItem?: (item: ContentListItem) => Promise<void>;
  onCopyItem?: (item: ContentListItem) => Promise<void>;
  onDeleteItem?: (item: ContentListItem) => Promise<void>;
}

type ItemListSetter = React.Dispatch<React.SetStateAction<ContentListItem[]>>;
type StringSetter = React.Dispatch<React.SetStateAction<string | null>>;
type BooleanSetter = React.Dispatch<React.SetStateAction<boolean>>;
type IdSetSetter = React.Dispatch<React.SetStateAction<Set<string>>>;

function bookmarkLoadErrorMessage(err: unknown): string | null {
  if (isSessionRedirectError(err)) {
    return null;
  }
  return formatApiError(err, message(MSG.ERROR_GENERIC));
}

function applyBookmarkList(
  list: ContentListItem[],
  setItems: ItemListSetter,
  setError: StringSetter,
): void {
  setItems(list);
  setError(null);
}

function reloadBookmarks(
  setItems: ItemListSetter,
  setError: StringSetter,
  setLoading: BooleanSetter,
): Promise<void> {
  setLoading(true);
  return fetchMyContent()
    .then((list) => {
      applyBookmarkList(list, setItems, setError);
    })
    .catch((err: unknown) => {
      const errorMessage = bookmarkLoadErrorMessage(err);
      if (errorMessage != null) {
        setError(errorMessage);
      }
    })
    .finally(() => {
      setLoading(false);
    });
}

function subscribeBookmarks(
  setItems: ItemListSetter,
  setError: StringSetter,
  setLoading: BooleanSetter,
): () => void {
  let cancelled = false;
  setLoading(true);
  fetchMyContent()
    .then((list) => {
      if (!cancelled) {
        applyBookmarkList(list, setItems, setError);
      }
    })
    .catch((err: unknown) => {
      if (cancelled) {
        return;
      }
      const errorMessage = bookmarkLoadErrorMessage(err);
      if (errorMessage != null) {
        setError(errorMessage);
      }
    })
    .finally(() => {
      if (!cancelled) {
        setLoading(false);
      }
    });
  return () => {
    cancelled = true;
  };
}

function clearPendingId(prev: Set<string>, id: string): Set<string> {
  const next = new Set(prev);
  next.delete(id);
  return next;
}

async function removeBookmarkItem(
  item: ContentListItem,
  setItems: ItemListSetter,
  setPendingIds: IdSetSetter,
  setActionError: StringSetter,
): Promise<void> {
  const id = contentItemId(item);
  if (!id) {
    setActionError(message(MSG.BOOKMARK_NEEDS_ID));
    return;
  }
  setPendingIds((prev) => new Set(prev).add(id));
  setActionError(null);
  try {
    await removeFromMyPages(id);
    setItems((prev) => prev.filter((row) => contentItemId(row) !== id));
  } catch (err: unknown) {
    if (!isSessionRedirectError(err)) {
      setActionError(formatApiError(err, message(MSG.ERROR_GENERIC)));
    }
  } finally {
    setPendingIds((prev) => clearPendingId(prev, id));
  }
}

function bookmarkRowKey(item: ContentListItem, index: number): string {
  return String(contentItemId(item) ?? item.path ?? index);
}

function BookmarksLoading(): React.ReactElement {
  return (
    <p role="status" data-testid="home-bookmarks-loading">
      {message(MSG.LOADING)}
    </p>
  );
}

interface BookmarksErrorProps {
  error: string;
  onRetry: () => void;
}

function BookmarksError({
  error,
  onRetry,
}: BookmarksErrorProps): React.ReactElement {
  return (
    <div data-testid="home-bookmarks-error-block">
      <p role="alert" style={errorStyle} data-testid="home-bookmarks-error">
        {error}
      </p>
      <button type="button" onClick={onRetry}>
        {message(MSG.RETRY)}
      </button>
    </div>
  );
}

function BookmarksEmpty(): React.ReactElement {
  return (
    <div data-testid="home-bookmarks-empty-block">
      <p style={sectionHintStyle}>{message(MSG.BOOKMARKS_HINT)}</p>
      <p style={emptyStateStyle} data-testid="home-bookmarks-empty">
        {message(MSG.BOOKMARKS_EMPTY)}
      </p>
    </div>
  );
}

interface BookmarkRowProps {
  item: ContentListItem;
  index: number;
  pendingIds: Set<string>;
  onOpenItem?: (item: ContentListItem) => void;
  onBookmark: (item: ContentListItem) => void;
  rowActions: UseHomeRowActionsResult;
}

function BookmarkRow({
  item,
  index,
  pendingIds,
  onOpenItem,
  onBookmark,
  rowActions,
}: BookmarkRowProps): React.ReactElement {
  const id = contentItemId(item);
  return (
    <ContentListRow
      item={item}
      index={index}
      fallbackLabel={`bookmark-${index}`}
      onOpenItem={onOpenItem}
      bookmarkMode="remove"
      isBookmarked
      bookmarkPending={id != null && pendingIds.has(id)}
      onBookmark={onBookmark}
      onPreview={(row) => {
        void rowActions.previewItem(row);
      }}
      onCopy={(row) => {
        void rowActions.copyItem(row);
      }}
      onDelete={(row) => {
        void rowActions.deleteItemByRow(row);
      }}
      rowActionPending={rowActions.pendingFor(item)}
      testIdPrefix="home-bookmarks"
    />
  );
}

interface BookmarksListProps {
  items: ContentListItem[];
  pendingIds: Set<string>;
  actionError: string | null;
  onOpenItem?: (item: ContentListItem) => void;
  onRemove: (item: ContentListItem) => void;
  rowActions: UseHomeRowActionsResult;
}

function BookmarksList({
  items,
  pendingIds,
  actionError,
  onOpenItem,
  onRemove,
  rowActions,
}: BookmarksListProps): React.ReactElement {
  return (
    <div data-testid="home-bookmarks-section">
      <p style={sectionHintStyle}>{message(MSG.BOOKMARKS_HINT)}</p>
      {actionError && (
        <p role="alert" style={errorStyle} data-testid="home-bookmarks-action-error">
          {actionError}
        </p>
      )}
      {rowActions.error && (
        <p role="alert" style={errorStyle} data-testid="home-bookmarks-row-action-error">
          {rowActions.error}
        </p>
      )}
      {rowActions.notice && (
        <p role="status" data-testid="home-bookmarks-row-action-notice">
          {rowActions.notice}
        </p>
      )}
      <ul
        style={listStyle}
        aria-label={message(MSG.SECTION_BOOKMARKS)}
        data-testid="home-bookmarks-list"
      >
        {items.map((item, index) => (
          <BookmarkRow
            key={bookmarkRowKey(item, index)}
            item={item}
            index={index}
            pendingIds={pendingIds}
            onOpenItem={onOpenItem}
            onBookmark={onRemove}
            rowActions={rowActions}
          />
        ))}
      </ul>
    </div>
  );
}

/**
 * Classic CUI "My Bookmarks" — bookmarked content via item/mycontent,
 * with remove via removefrommypages.
 */
export function BookmarksSection({
  onOpenItem,
  onPreviewItem,
  onCopyItem,
  onDeleteItem,
}: BookmarksSectionProps): React.ReactElement {
  const [items, setItems] = useState<ContentListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());

  const load = useCallback(
    () => reloadBookmarks(setItems, setError, setLoading),
    [],
  );

  const rowActions = useHomeRowActions({
    onRefresh: load,
    preview: onPreviewItem,
    copy: onCopyItem,
    remove: onDeleteItem,
  });

  useEffect(() => subscribeBookmarks(setItems, setError, setLoading), []);

  const onRemove = (item: ContentListItem): void => {
    void removeBookmarkItem(item, setItems, setPendingIds, setActionError);
  };

  if (loading) {
    return <BookmarksLoading />;
  }
  if (error) {
    return <BookmarksError error={error} onRetry={() => void load()} />;
  }
  if (items.length === 0) {
    return <BookmarksEmpty />;
  }

  return (
    <BookmarksList
      items={items}
      pendingIds={pendingIds}
      actionError={actionError}
      onOpenItem={onOpenItem}
      onRemove={onRemove}
      rowActions={rowActions}
    />
  );
}
