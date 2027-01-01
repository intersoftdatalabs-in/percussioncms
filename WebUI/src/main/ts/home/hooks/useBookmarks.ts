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

import { useCallback, useEffect, useMemo, useState } from "react";
import { isSessionRedirectError } from "../../api/client";
import {
  contentIdEquivalenceKey,
  sameContentId,
} from "../../api/contentExplorer/pathItemId";
import {
  addToMyPages,
  contentItemId,
  fetchMyContent,
  formatApiError,
  removeFromMyPages,
} from "../../api/home/homeApi";
import type { ContentListItem } from "../../api/home/types";
import { message, MSG } from "../../i18n/message";

export interface UseBookmarksResult {
  /** Loaded favorite page ids (string guids). */
  bookmarkIds: ReadonlySet<string>;
  /**
   * Loaded favorite rows from {@code item/mycontent} (same order the server
   * returns), kept in sync with add/remove so hosts (Explorer Favorites,
   * #9824) can render the favorited pages without a second fetch.
   */
  bookmarkItems: ReadonlyArray<ContentListItem>;
  /** True while the initial mycontent fetch is in flight. */
  loading: boolean;
  /** Last action/load error, if any. */
  error: string | null;
  /** Clear action error (e.g. after user dismiss). */
  clearError: () => void;
  /** Reload favorites from the server. */
  refresh: () => Promise<void>;
  isBookmarked: (
    item: ContentListItem | string | number | null | undefined,
  ) => boolean;
  /** Ids currently mid add/remove. */
  pendingIds: ReadonlySet<string>;
  addBookmark: (item: ContentListItem | string) => Promise<boolean>;
  removeBookmark: (item: ContentListItem | string) => Promise<boolean>;
  toggleBookmark: (item: ContentListItem | string) => Promise<boolean>;
}

function resolveId(
  item: ContentListItem | string | number | null | undefined,
): string | null {
  if (item == null) {
    return null;
  }
  if (typeof item === "string") {
    const t = item.trim();
    return t || null;
  }
  if (typeof item === "number") {
    return Number.isFinite(item) ? String(item) : null;
  }
  return contentItemId(item);
}

/** Resolved mycontent snapshot: bookmark id set plus the row list. */
interface BookmarkSnapshot {
  ids: Set<string>;
  items: ContentListItem[];
}

function snapshotFromList(list: ContentListItem[]): BookmarkSnapshot {
  const items = Array.isArray(list) ? [...list] : [];
  const ids = new Set<string>();
  for (const row of items) {
    const id = contentItemId(row);
    if (id) {
      ids.add(id);
    }
  }
  return { ids, items };
}

/**
 * True when {@code pendingIds} holds this id in any representation —
 * a bare numeric row id and its GUID bookmark id are the same item (#9834).
 */
export function hasPendingBookmark(
  pendingIds: ReadonlySet<string>,
  item: ContentListItem | string | number | null | undefined,
): boolean {
  const id = resolveId(item);
  if (!id) {
    return false;
  }
  if (pendingIds.has(id)) {
    return true;
  }
  for (const pending of pendingIds) {
    if (sameContentId(pending, id)) {
      return true;
    }
  }
  return false;
}

/** Append an added bookmark row unless the id is already present (#9824). */
function appendBookmarkRow(
  prev: ContentListItem[],
  id: string,
  item: ContentListItem | string,
): ContentListItem[] {
  if (prev.some((row) => sameContentId(contentItemId(row), id))) {
    return prev;
  }
  return [...prev, typeof item === "string" ? { id } : item];
}

/** Drop a removed bookmark row by id (#9824). */
function withoutBookmarkRow(
  prev: ContentListItem[],
  id: string,
): ContentListItem[] {
  return prev.filter((row) => !sameContentId(contentItemId(row), id));
}

/** User-facing error text for a load/save failure, or null when redirecting. */
function bookmarkErrorMessage(err: unknown): string | null {
  if (isSessionRedirectError(err)) {
    return null;
  }
  return formatApiError(err, message(MSG.ERROR_GENERIC));
}

/**
 * Shared My Pages / Bookmarks membership for Home sections.
 *
 * Loads {@code item/mycontent} once, then optimistically updates on add/remove
 * so Recent / Search / Library can toggle stars without N+1 isMyPage calls.
 */
export function useBookmarks(enabled = true): UseBookmarksResult {
  const [bookmarkIds, setBookmarkIds] = useState<Set<string>>(() => new Set());
  const [bookmarkItems, setBookmarkItems] = useState<ContentListItem[]>([]);
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  const applySnapshot = useCallback((list: ContentListItem[]) => {
    const snapshot = snapshotFromList(list);
    setBookmarkIds(snapshot.ids);
    setBookmarkItems(snapshot.items);
    setError(null);
  }, []);

  const reportIfError = useCallback((err: unknown) => {
    const text = bookmarkErrorMessage(err);
    if (text != null) {
      setError(text);
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!enabled) {
      return;
    }
    setLoading(true);
    try {
      applySnapshot(await fetchMyContent());
    } catch (err: unknown) {
      reportIfError(err);
    } finally {
      setLoading(false);
    }
  }, [enabled, applySnapshot, reportIfError]);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchMyContent()
      .then((list) => {
        if (!cancelled) {
          applySnapshot(list);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          reportIfError(err);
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
  }, [enabled, applySnapshot, reportIfError]);

  const clearError = useCallback(() => setError(null), []);

  // Canonical membership keys: bare numeric ids and GUIDs for the same
  // content item share one key, so an Explorer row that carries only the
  // numeric id still matches the GUIDs mycontent returns (#9834).
  const bookmarkIdKeys = useMemo(
    () =>
      new Set(
        [...bookmarkIds]
          .map((id) => contentIdEquivalenceKey(id))
          .filter((key) => key.length > 0),
      ),
    [bookmarkIds],
  );

  const isBookmarked = useCallback(
    (item: ContentListItem | string | number | null | undefined) => {
      const id = resolveId(item);
      if (!id) {
        return false;
      }
      if (bookmarkIds.has(id)) {
        return true;
      }
      const key = contentIdEquivalenceKey(id);
      return key.length > 0 && bookmarkIdKeys.has(key);
    },
    [bookmarkIds, bookmarkIdKeys],
  );

  const withPending = useCallback(async (id: string, work: () => Promise<void>) => {
    setPendingIds((prev) => new Set(prev).add(id));
    try {
      await work();
      setError(null);
      return true;
    } catch (err: unknown) {
      reportIfError(err);
      return false;
    } finally {
      setPendingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }, [reportIfError]);

  const addBookmark = useCallback(
    async (item: ContentListItem | string) => {
      const id = resolveId(item);
      if (!id) {
        setError(message(MSG.BOOKMARK_NEEDS_ID));
        return false;
      }
      return withPending(id, async () => {
        await addToMyPages(id);
        setBookmarkIds((prev) => new Set(prev).add(id));
        setBookmarkItems((prev) => appendBookmarkRow(prev, id, item));
      });
    },
    [withPending],
  );

  const removeBookmark = useCallback(
    async (item: ContentListItem | string) => {
      const id = resolveId(item);
      if (!id) {
        setError(message(MSG.BOOKMARK_NEEDS_ID));
        return false;
      }
      // Prefer the stored (GUID) representation for the server call when
      // the caller only has the bare numeric id for the same item (#9834).
      const storedId =
        [...bookmarkIds].find((stored) => sameContentId(stored, id)) ?? id;
      return withPending(id, async () => {
        await removeFromMyPages(storedId);
        setBookmarkIds((prev) => {
          const next = new Set(prev);
          next.delete(storedId);
          next.delete(id);
          return next;
        });
        setBookmarkItems((prev) => withoutBookmarkRow(prev, id));
      });
    },
    [bookmarkIds, withPending],
  );

  const toggleBookmark = useCallback(
    async (item: ContentListItem | string) => {
      const id = resolveId(item);
      if (!id) {
        setError(message(MSG.BOOKMARK_NEEDS_ID));
        return false;
      }
      if (bookmarkIds.has(id) || bookmarkIdKeys.has(contentIdEquivalenceKey(id))) {
        return removeBookmark(item);
      }
      // Pass the original row through so bookmarkItems keeps its display
      // name/path after an add (Explorer Favorites, #9824).
      return addBookmark(item);
    },
    [addBookmark, bookmarkIdKeys, bookmarkIds, removeBookmark],
  );

  return {
    bookmarkIds,
    bookmarkItems,
    loading,
    error,
    clearError,
    refresh,
    isBookmarked,
    pendingIds,
    addBookmark,
    removeBookmark,
    toggleBookmark,
  };
}
