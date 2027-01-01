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

/**
 * Favorites (My Pages bookmarks) helpers for the modern Content Explorer
 * (#9824 / parent #4530).
 *
 * <p>Explorer reuses the proven Home bookmark plumbing —
 * {@code home/hooks/useBookmarks.ts} over {@code item/mycontent}
 * ({@code Page.bookmarkedUsers} / {@code User.bookmarkedPages}) — so a star
 * toggled in Explorer is the same server-side bookmark set Home reads.</p>
 *
 * <p><strong>Folders are not bookmarkable.</strong> Classic My Pages only
 * supports pages ({@code isBookmarkableItem} in {@code api/home/homeApi.ts}:
 * a row needs an id and must not be a folder). This slice ships pages-only —
 * no new per-user folder-pin store — and the Favorites panel states that
 * explicitly in its localized copy.</p>
 *
 * <p>Pure helpers so Vitest can exercise the membership contract without a
 * live CMS.</p>
 */

import type { PSPathItem } from "../api/contentExplorer/types";
import type { ContentListItem } from "../api/home/types";
import { isFolder } from "./selection";

/** One favorited page row rendered in the Explorer Favorites panel. */
export interface FavoritePageRow {
  /** Stable content id (GUID) used for membership + bookmark REST calls. */
  id: string;
  name: string;
  title?: string;
  path?: string;
  type?: string;
}

/** Trimmed bookmark id for a string or list row, or empty string. */
export function favoriteIdOf(
  item: ContentListItem | PSPathItem | string | null | undefined,
): string {
  if (item == null) {
    return "";
  }
  if (typeof item === "string") {
    return item.trim();
  }
  const raw = item as { id?: unknown; contentId?: unknown };
  if (raw.id != null && String(raw.id).trim()) {
    return String(raw.id).trim();
  }
  if (raw.contentId != null && String(raw.contentId).trim()) {
    return String(raw.contentId).trim();
  }
  return "";
}

/**
 * True when an Explorer list row can be starred: a non-folder row with an id
 * (mirrors {@code isBookmarkableItem} in {@code api/home/homeApi.ts}).
 * Folders, sites, and id-less rows show no star affordance.
 */
export function isBookmarkableExplorerRow(
  item: PSPathItem | null | undefined,
): boolean {
  if (item == null) {
    return false;
  }
  if (isFolder(item)) {
    return false;
  }
  return favoriteIdOf(item).length > 0;
}

/** Map an Explorer row to the {@link ContentListItem} shape the bookmark hook takes. */
export function favoriteContentItemForRow(item: PSPathItem): ContentListItem {
  return {
    id: favoriteIdOf(item),
    name: item.name,
    title: item.title,
    path: item.path,
    type: item.type,
    folder: false,
  };
}

/** Map a favorite row back to the {@link PSPathItem} shape open/preview take. */
export function favoritePathItemForRow(row: FavoritePageRow): PSPathItem {
  return {
    id: row.id,
    name: row.name,
    title: row.title ?? row.name,
    path: row.path ?? "",
    type: row.type,
    leaf: true,
  };
}

/**
 * Project {@code item/mycontent} rows to the Favorites panel rows: keep only
 * bookmarkable (non-folder, id-bearing) rows, drop duplicates, and preserve
 * the server order (most-recently-bookmarked first as the server returns).
 */
export function favoriteRowsFromItems(
  items: ReadonlyArray<ContentListItem> | null | undefined,
): FavoritePageRow[] {
  if (!Array.isArray(items)) {
    return [];
  }
  const rows: FavoritePageRow[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (item == null) {
      continue;
    }
    const id = favoriteIdOf(item);
    if (!id || seen.has(id)) {
      continue;
    }
    const type = item.type != null ? String(item.type).toLowerCase() : "";
    if (item.folder === true || type === "folder" || type === "site") {
      continue;
    }
    seen.add(id);
    const name = String(item.name ?? item.title ?? item.path ?? id);
    rows.push({
      id,
      name,
      title: item.title != null ? String(item.title) : undefined,
      path: item.path != null ? String(item.path) : undefined,
      type: item.type != null ? String(item.type) : undefined,
    });
  }
  return rows;
}
