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
 * Detail list for the modern Content Explorer (US1 / T019).
 *
 * <p>Server-side pagination via {@link paginatedFolder} + client-side
 * windowed rendering for SC-005 large folders. The page size is fixed at
 * 50 to bound render cost; the user paginates forward/back via the
 * controls below the list.</p>
 *
 * <p>#3328: a dedicated type-icon column always precedes the display-format
 * columns. Folders (including {@code $System$} and user folders) show a
 * folder/open icon that activates browse. Multi-select checkboxes stay in
 * their own column and do not replace the folder affordance.</p>
 *
 * <p>FR-027 / T092b: when a `displayFormat` is supplied, the list honours
 * the column ordering + selection defined by the format. When absent
 * (default), the list falls back to Name + Type + Path. Supported column
 * ids are `name | type | path | title | category | modified | workflow` —
 * mapped to {@link PSPathItem} fields. Unknown ids are ignored. The
 * matcher is pure so a unit-test fixture exercises every supported id.
 * </p>
 *
 * <p>#5759: column headers sort the loaded page client-side (ascending /
 * descending toggle, {@code aria-sort} on the active header). Sorting
 * reorders rows only — selection, checkboxes, and paging are preserved —
 * and issues no REST traffic. Switching folders restores server order.</p>
 *
 * <p>#8111: columns with a server display-property key sort server-side
 * across the whole folder — the header click sends {@code sortColumn} +
 * {@code sortOrder} to {@link paginatedFolder} and resets to page 1, so
 * multi-page folders sort globally instead of per page. Columns without
 * a server key ({@code path}, {@code category}) keep the #5759
 * client-side page sort. The filter bar above the list adds an
 * in-folder quick filter: a name substring box (client-side, loaded
 * page) plus type and category selects (server-side {@code type} /
 * {@code category} query params, whole-folder) with a Clear control
 * that resets all three and returns to page 1.</p>
 *
 * <p>#5761: rows use roving tabindex with ArrowUp/ArrowDown/Home/End row
 * navigation. Arrow keys move DOM focus and selection together (wrapping
 * at the ends); Home/End jump to the first/last row. Pager or folder
 * changes reset focus to the first row. Rows carry {@code aria-rowindex}
 * so screen-reader position stays correct.</p>
 *
 *  * <p>#5842: PageUp/PageDown move focus+selection by one client page
 * (the visible row count) and clamp at the ends instead of wrapping.
 * The grid carries {@code aria-rowcount} for the full folder row count
 * (server {@code totalCount}, falling back to the loaded rows when the
 * count is absent) so keyboard operators hear the list size. Zero new
 * REST — paging stays client-side within the loaded page.</p>
 *
 * <p>#5881: a Columns visibility menu toggles the resolved display-format
 * columns per operator, persisted locally in {@code localStorage} as the
 * fast initial cache / offline fallback and synced per authenticated user
 * through {@code PreferenceResource} ({@code /services/preferences}, #9920;
 * the server Columns overlay in {@link ExplorerListColumnsPanel} is
 * untouched). At least one column always stays visible; selection,
 * arrow-key navigation, and sorting keep working with hidden columns.</p>
 *
 * <p>#5883: a row-density switch (comfortable/compact) above the list
 * changes row metrics per operator, persisted locally in
 * {@code localStorage} and synced per authenticated user through
 * {@code /services/preferences} (#9920), with a "Reset to default" view
 * action clearing both server and local preferences. Density is styling
 * only — row identity, roving-tabindex navigation, and screen-reader
 * positions are identical in both densities.</p>
 *
 * <p>#6079: an Export CSV button above the list downloads the current
 * view — the displayed rows in display order with the visible columns
 * only — as an RFC 4180 file built client-side from the already-loaded
 * page (no new REST). Only the loaded page is exported.</p>
 *
 * <p>#6863 (parent #6826): a focused row opens the same item-scoped
 * server menu pointer right-click offers via the context-menu key or
 * Shift+F10 (plain F10 is ignored). The row is selected first and the
 * popup anchors at the row rect; loading, focus-into-popup, and Escape
 * behavior are the shared shell menu behavior.</p>
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { rowScheduleDates } from "./itemScheduleDates";
import { isApiError, extractRestErrorMessage } from "../api/client";
import {
  isNumericDisplayFormatId,
  paginatedFolder,
} from "../api/contentExplorer/pathApi";
import type { PSPathItem, PSPagedResult } from "../api/contentExplorer/types";
import { MKD_LANG_IGNORE_ATTR } from "../i18n/mkdLangIgnore";
import { SimpleCatalogTable } from "../components/CatalogTable";
import { explorerSiteDisplayName } from "./sitePath";
import {
  SHARED_ASSET_DRAG_MIME,
  serializeSharedAssetDrag,
  sharedAssetDragPayloadForItem,
} from "../contentBrowser/sharedAssetDrag";

/**
 * Public display-format column contract. Maps to the live
 * `PSX_DISPLAYFORMATPROPERTY_VIEW` rows the modern list can render
 * today from {@link PSPathItem} (i.e. columns whose values are present on
 * the per-row item the `paginatedFolder` endpoint returns).
 *
 * <p>The column ids, per-column renderers, and dispatch map live in
 * {@link ./detailCellRenderers} (#5777); this module re-exports the
 * contract so existing imports keep working.</p>
 *
 * <p>Adding a new column requires (1) adding the column id to the union
 * in {@code detailCellRenderers}, (2) adding a renderer there,
 * (3) adding a translation key in `EXPLORER_MSG`.</p>
 */
export type { DetailColumnId } from "./detailCellRenderers";
import type { DetailColumnId } from "./detailCellRenderers";
import { renderDisplayFormatCell } from "./detailCellRenderers";
export { renderDisplayFormatCell };

/**
 * One row of the display format definition. The modern list renders
 * columns in the supplied order; if the host passes an empty array, the
 * default Name + Type + Path is used.
 */
export interface DetailDisplayFormat {
  columns: DetailColumnId[];
}

/**
 * Pure column-value resolver. Extracted as a top-level function so the
 * Vitest unit test (`DetailList.test.tsx`) can exercise every column id
 * + edge case (null fields, missing optional props) without rendering.
 */
export function resolveDisplayFormatColumns(
  columns: DetailColumnId[] | undefined | null,
): DetailColumnId[] {
  if (!columns || typeof (columns as Iterable<unknown>)[Symbol.iterator] !== "function") {
    return ["name", "type", "path"];
  }
  const allowed: DetailColumnId[] = [
    "name",
    "type",
    "path",
    "title",
    "category",
    "modified",
    "workflow",
  ];
  const dedup: DetailColumnId[] = [];
  for (const c of columns) {
    if (allowed.includes(c) && !dedup.includes(c)) {
      dedup.push(c);
    }
  }
  if (dedup.length === 0) {
    return ["name", "type", "path"];
  }
  return dedup;
}

/** Sort direction for the detail-list column sort (#5759). */
export type DetailSortDirection = "asc" | "desc";

/**
 * Active column sort. Null means server order (no client re-sort).
 * Sorting applies to the currently loaded page only and issues no
 * REST traffic (#5759).
 */
export interface DetailSortState {
  column: DetailColumnId;
  direction: DetailSortDirection;
}

/**
 * Pure comparator for detail-list rows (#5759). Compares the rendered
 * cell text for the column with a numeric-aware, case-insensitive
 * comparison so "Page2" sorts before "Page10". Pure so Vitest can drive
 * it without rendering.
 */
export function compareDetailRows(
  a: PSPathItem,
  b: PSPathItem,
  column: DetailColumnId,
): number {
  const left = renderDisplayFormatCell(column, a);
  const right = renderDisplayFormatCell(column, b);
  return left.localeCompare(right, undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

/**
 * Next sort state when a header is activated (#5759): a new column
 * starts ascending; activating the sorted column toggles direction.
 */
export function nextDetailSort(
  current: DetailSortState | null,
  column: DetailColumnId,
): DetailSortState {
  if (current && current.column === column) {
    return { column, direction: current.direction === "asc" ? "desc" : "asc" };
  }
  return { column, direction: "asc" };
}

/**
 * Stable client-side re-sort of the loaded page (#5759). A null sort
 * returns the rows untouched in server order. Stability keeps the
 * selection/checkbox association predictable for equal keys.
 */
export function sortDetailRows(
  rows: PSPathItem[],
  sort: DetailSortState | null,
): PSPathItem[] {
  if (!sort) return rows;
  return rows
    .map((item, index) => ({ item, index }))
    .sort((x, y) => {
      const cmp = compareDetailRows(x.item, y.item, sort.column);
      if (cmp !== 0) return sort.direction === "asc" ? cmp : -cmp;
      return x.index - y.index;
    })
    .map((entry) => entry.item);
}

/**
 * Server display-property sort key for a detail-list column (#8111,
 * parent #4530). The paginated-folder endpoint sorts on the filled
 * display properties ({@code IPSListViewHelper} keys such as
 * {@code sys_title}); this maps each sortable column id to its key.
 * Returns {@code null} for columns with no server key ({@code path},
 * {@code category}) — those keep the #5759 client-side page sort and
 * never send sort params. Pure so Vitest can drive it without rendering.
 */
export function detailSortColumnForServer(
  column: DetailColumnId,
): string | null {
  switch (column) {
    case "name":
    case "title":
      return "sys_title";
    case "type":
      return "sys_contenttypename";
    case "modified":
      return "sys_contentlastmodifieddate";
    case "workflow":
      return "sys_workflow";
    case "path":
    case "category":
    default:
      return null;
  }
}

/**
 * In-folder quick-filter state (#8111, parent #4530). {@code nameQuery}
 * is a case-insensitive substring applied client-side to the loaded
 * page (the paginated endpoint has no substring-search param — its
 * {@code child} param is exact-reveal, not filtering). {@code typeFilter}
 * and {@code categoryFilter} are exact values sent as the server
 * {@code type} / {@code category} query params so they filter the whole
 * folder. Empty strings mean "no restriction".
 */
export interface DetailFilterState {
  nameQuery: string;
  typeFilter: string;
  categoryFilter: string;
}

/** Empty (inactive) quick-filter state. */
export const EMPTY_DETAIL_FILTER: DetailFilterState = {
  nameQuery: "",
  typeFilter: "",
  categoryFilter: "",
};

/**
 * Whether any quick-filter restriction is active. Pure so Vitest can
 * drive it without rendering.
 */
export function isDetailFilterActive(filter: DetailFilterState): boolean {
  return (
    filter.nameQuery.trim() !== "" ||
    filter.typeFilter !== "" ||
    filter.categoryFilter !== ""
  );
}

/**
 * Client-side pass of the quick filter over loaded rows (#8111). The
 * name query matches substrings of the item name case-insensitively;
 * type/category are exact matches (re-applying the server-side
 * restriction idempotently so the visible rows are consistent even when
 * the server ignores the params). Pure so Vitest can drive it without
 * rendering.
 */
export function applyDetailRowFilter(
  rows: PSPathItem[],
  filter: DetailFilterState,
): PSPathItem[] {
  const query = filter.nameQuery.trim().toLowerCase();
  if (!isDetailFilterActive(filter)) return rows;
  return rows.filter((item) => {
    if (query) {
      const name = String(item.name ?? "").toLowerCase();
      if (!name.includes(query)) return false;
    }
    if (filter.typeFilter && String(item.type ?? "") !== filter.typeFilter) {
      return false;
    }
    if (
      filter.categoryFilter &&
      String(item.category ?? "") !== filter.categoryFilter
    ) {
      return false;
    }
    return true;
  });
}

/**
 * Distinct sorted type/category values present in the loaded rows, for
 * the filter-bar select options (#8111). Blanks are dropped. Pure so
 * Vitest can drive it without rendering.
 */
export function distinctDetailFilterValues(
  rows: PSPathItem[],
  field: "type" | "category",
): string[] {
  const seen = new Set<string>();
  for (const item of rows) {
    const raw = field === "type" ? item.type : item.category;
    const value = String(raw ?? "").trim();
    if (value) seen.add(value);
  }
  return [...seen].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" }),
  );
}

/**
 * Row-focus move for detail-list arrow-key navigation (#5761 / parent
 * #4530) plus client-page moves (#5842). Pure so Vitest can drive it
 * without rendering.
 */
export type DetailRowMove =
  | "next"
  | "prev"
  | "first"
  | "last"
  | "pageUp"
  | "pageDown";

/**
 * Map a keyboard key to a row-focus move. Returns null for keys the
 * detail list does not handle (Enter/click keep their existing paths).
 */
export function detailRowMoveForKey(key: string): DetailRowMove | null {
  switch (key) {
    case "ArrowDown":
      return "next";
    case "ArrowUp":
      return "prev";
    case "Home":
      return "first";
    case "End":
      return "last";
    case "PageUp":
      return "pageUp";
    case "PageDown":
      return "pageDown";
    default:
      return null;
  }
}

/**
 * Next focused-row index for a move. ArrowUp/ArrowDown wrap around the
 * visible rows so focus never leaves the list; Home/End jump to the
 * first/last row. PageUp/PageDown (#5842) move by one client page —
 * the visible row count — and clamp at the ends instead of wrapping,
 * so keyboard operators page long folders without leaving the list.
 * An empty list stays at 0.
 */
export function nextDetailRowIndex(
  count: number,
  current: number,
  move: DetailRowMove,
  pageSize?: number,
): number {
  if (count <= 0) return 0;
  // A non-positive page size degrades to a single-row step so a page key
  // can never strand focus off the list.
  const step = Math.max(1, Math.floor(pageSize ?? count));
  switch (move) {
    case "next":
      return (current + 1) % count;
    case "prev":
      return (current - 1 + count) % count;
    case "first":
      return 0;
    case "last":
      return count - 1;
    case "pageUp":
      return Math.max(0, current - step);
    case "pageDown":
      return Math.min(count - 1, current + step);
  }
}

/**
 * Named list-load failure summary (#6596, parent #4530). Maps the HTTP
 * status to the item-aware copy (Rhythmyx custom-type Items list here
 * alongside pages/assets, so the summary names items); unknown or absent
 * statuses fall back to the generic LIST_LOAD_ERROR. Pure so Vitest can
 * drive it without rendering.
 */
export function describeListLoadFailure(status: number | null): string {
  switch (status) {
    case 400:
      return message(EXPLORER_MSG.LIST_LOAD_ERROR_400);
    case 403:
      return message(EXPLORER_MSG.LIST_LOAD_ERROR_403);
    case 404:
      return message(EXPLORER_MSG.LIST_LOAD_ERROR_404);
    case 409:
      return message(EXPLORER_MSG.LIST_LOAD_ERROR_409);
    default:
      return message(EXPLORER_MSG.LIST_LOAD_ERROR);
  }
}

/**
 * HTTP status carried by a list-load rejection, or null when the error
 * is not status-carrying (network failure, malformed payload). Pure so
 * Vitest can drive it without rendering.
 */
export function listLoadFailureStatus(err: unknown): number | null {
  return isApiError(err) ? err.status : null;
}

/**
 * Keyboard focus ring for detail-list rows (#6596). Rows are natively
 * focusable via roving tabindex (#5761) but inline styles cannot express
 * {@code :focus-visible}, so this class carries the ring. Plain
 * {@code :focus} is suppressed so mouse clicks do not leave a sticky
 * outline; keyboard operators still get the visible ring.
 */
const DETAIL_ROW_FOCUS_CSS = `
.perc-explorer-detail-row:focus {
  outline: none;
}
.perc-explorer-detail-row:focus-visible {
  outline: 2px solid var(--color-primary, #1a73e8);
  outline-offset: -2px;
}
`;

/** Favorites star toggle in the detail-list row (#9824). */
const favoriteButtonStyle: React.CSSProperties = {
  border: "none",
  background: "transparent",
  cursor: "pointer",
  fontSize: "1rem",
  lineHeight: 1,
  padding: "2px 4px",
};

/**
 * Per-operator hidden-column local cache key for the detail-list column
 * visibility menu (#5881), synced to {@code /services/preferences} (#9920).
 * The server Columns overlay ({@code ExplorerListColumnsPanel}) keeps its
 * own per-folder REST persistence and is untouched.
 */
export const DETAIL_COLUMN_VISIBILITY_STORAGE_KEY =
  "perc.explorer.detailColumns.hidden.v1";

/**
 * Parse a persisted hidden-column list. Unknown ids, non-strings, and
 * duplicates are dropped; anything unparseable resolves to "hide
 * nothing" so a corrupt entry can never blank the list.
 */
export function parseHiddenDetailColumns(
  raw: string | null | undefined,
): DetailColumnId[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const allowed: readonly string[] = [
    "name",
    "type",
    "path",
    "title",
    "category",
    "modified",
    "workflow",
  ];
  const out: DetailColumnId[] = [];
  for (const entry of parsed) {
    if (
      typeof entry === "string" &&
      allowed.includes(entry) &&
      !out.includes(entry as DetailColumnId)
    ) {
      out.push(entry as DetailColumnId);
    }
  }
  return out;
}

/**
 * Load the persisted hidden columns. Guarded for non-DOM runtimes and
 * private-mode storage failures — both resolve to "hide nothing".
 */
export function loadHiddenDetailColumns(): DetailColumnId[] {
  try {
    if (typeof localStorage !== "undefined") {
      return parseHiddenDetailColumns(
        localStorage.getItem(DETAIL_COLUMN_VISIBILITY_STORAGE_KEY),
      );
    }
  } catch {
    /* private mode: visibility stays session-local */
  }
  return [];
}

/**
 * Persist the hidden columns. Failures (private mode, quota) are
 * swallowed — the in-memory state still drives this session's list.
 */
export function saveHiddenDetailColumns(
  hidden: readonly DetailColumnId[],
): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(
        DETAIL_COLUMN_VISIBILITY_STORAGE_KEY,
        JSON.stringify([...hidden]),
      );
    }
  } catch {
    /* private mode: visibility stays session-local */
  }
}

/**
 * Visible columns after applying the hidden set. Defensive: when the
 * hidden set covers every column (stale storage), the first column is
 * kept so the list never renders columnless. Pure so Vitest can drive
 * it without rendering.
 */
export function applyHiddenDetailColumns(
  columns: DetailColumnId[],
  hidden: readonly DetailColumnId[],
): DetailColumnId[] {
  const hiddenSet = new Set<DetailColumnId>(hidden);
  const visible = columns.filter((c) => !hiddenSet.has(c));
  if (visible.length > 0) return visible;
  return columns.length > 0 ? [columns[0]] : [];
}

/**
 * Next hidden list after toggling one column. Showing is always
 * allowed; hiding the last visible column is refused (returns the
 * list unchanged) so at least one column always stays visible.
 * Columns outside the resolved set are ignored. Pure so Vitest can
 * drive it without rendering.
 */
export function toggleHiddenDetailColumn(
  columns: DetailColumnId[],
  hidden: DetailColumnId[],
  column: DetailColumnId,
): DetailColumnId[] {
  if (!columns.includes(column)) return [...hidden];
  if (hidden.includes(column)) {
    return hidden.filter((c) => c !== column);
  }
  const visibleCount = columns.filter((c) => !hidden.includes(c)).length;
  if (visibleCount <= 1) return [...hidden];
  return [...hidden, column];
}

/**
 * Detail-list row density (#5883). Comfortable keeps the legacy row
 * metrics; compact halves vertical padding and drops the type size so
 * more rows fit on small screens. Styling only — rows, navigation, and
 * announcements are identical in both densities.
 */
export type DetailDensity = "comfortable" | "compact";

/**
 * Per-operator row-density local cache key (#5883), synced to
 * {@code /services/preferences} (#9920) like the column-visibility key.
 */
export const DETAIL_DENSITY_STORAGE_KEY = "perc.explorer.detailDensity.v1";

/**
 * Parse a persisted density. Anything that is not exactly
 * {@code "compact"} resolves to {@code "comfortable"} so a corrupt or
 * future entry can never strand the list in an unknown density.
 */
export function parseDetailDensity(
  raw: string | null | undefined,
): DetailDensity {
  if (!raw) return "comfortable";
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return "comfortable";
  }
  return parsed === "compact" ? "compact" : "comfortable";
}

/**
 * Load the persisted density. Guarded for non-DOM runtimes and
 * private-mode storage failures — both resolve to comfortable.
 */
export function loadDetailDensity(): DetailDensity {
  try {
    if (typeof localStorage !== "undefined") {
      return parseDetailDensity(
        localStorage.getItem(DETAIL_DENSITY_STORAGE_KEY),
      );
    }
  } catch {
    /* private mode: density stays session-local */
  }
  return "comfortable";
}

/**
 * Persist the density. Failures (private mode, quota) are swallowed —
 * the in-memory state still drives this session's list.
 */
export function saveDetailDensity(density: DetailDensity): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(DETAIL_DENSITY_STORAGE_KEY, JSON.stringify(density));
    }
  } catch {
    /* private mode: density stays session-local */
  }
}

/**
 * Per-operator detail-list column widths (#8115, parent #4530), keyed by
 * column id; cached in {@code localStorage} and synced per authenticated
 * user via {@code /services/preferences} (#9920). Widths are in CSS
 * pixels; a missing entry means automatic width.
 */
export const DETAIL_COLUMN_WIDTHS_STORAGE_KEY =
  "perc.explorer.detailColumnWidths.v1";

/** Minimum column width in CSS pixels — drag/keyboard clamp here. */
export const MIN_DETAIL_COLUMN_WIDTH = 48;

/** Maximum column width in CSS pixels — drag/keyboard clamp here. */
export const MAX_DETAIL_COLUMN_WIDTH = 640;

/**
 * Seed width for keyboard/drag resizes that start from an automatic
 * (un-overridden) column (#8115). Exported so Vitest can assert the
 * same step arithmetic the component performs.
 */
export const DETAIL_COLUMN_RESIZE_SEED_WIDTH = 160;

/** Persisted column widths: column id → clamped CSS pixel width. */
export type DetailColumnWidths = Partial<Record<DetailColumnId, number>>;

/** Clamp a raw width into the resizable range, rounded to whole pixels. */
export function clampDetailColumnWidth(width: number): number {
  if (!Number.isFinite(width)) return MIN_DETAIL_COLUMN_WIDTH;
  return Math.min(
    MAX_DETAIL_COLUMN_WIDTH,
    Math.max(MIN_DETAIL_COLUMN_WIDTH, Math.round(width)),
  );
}

/**
 * Parse a persisted widths map. Unknown ids, non-numeric entries, and
 * anything unparseable resolve to no overrides so a corrupt entry can
 * never break the grid layout. Finite numbers clamp into the resizable
 * range (see {@link clampDetailColumnWidth}).
 */
export function parseDetailColumnWidths(
  raw: string | null | undefined,
): DetailColumnWidths {
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {};
  }
  const allowed: readonly string[] = [
    "name",
    "type",
    "path",
    "title",
    "category",
    "modified",
    "workflow",
  ];
  const out: DetailColumnWidths = {};
  for (const [key, value] of Object.entries(
    parsed as Record<string, unknown>,
  )) {
    if (
      allowed.includes(key) &&
      typeof value === "number" &&
      Number.isFinite(value)
    ) {
      out[key as DetailColumnId] = clampDetailColumnWidth(value);
    }
  }
  return out;
}

/**
 * Load the persisted widths. Guarded for non-DOM runtimes and
 * private-mode storage failures — both resolve to no overrides.
 */
export function loadDetailColumnWidths(): DetailColumnWidths {
  try {
    if (typeof localStorage !== "undefined") {
      return parseDetailColumnWidths(
        localStorage.getItem(DETAIL_COLUMN_WIDTHS_STORAGE_KEY),
      );
    }
  } catch {
    /* private mode: widths stay session-local */
  }
  return {};
}

/**
 * Persist the widths. Failures (private mode, quota) are swallowed —
 * the in-memory state still drives this session's list.
 */
export function saveDetailColumnWidths(widths: DetailColumnWidths): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(
        DETAIL_COLUMN_WIDTHS_STORAGE_KEY,
        JSON.stringify({ ...widths }),
      );
    }
  } catch {
    /* private mode: widths stay session-local */
  }
}

/**
 * Debounce for server preference writes (#9920, parent #4530). Local
 * storage stays synchronous; server PUTs coalesce bursts (column toggles,
 * pointer-drag resizes, density flips) into one write per steady state.
 */
export const DETAIL_PREFERENCE_SAVE_DEBOUNCE_MS = 500;

/** The three server-backed detail view preferences. */
export type DetailViewPreferences = {
  hiddenColumns: DetailColumnId[];
  density: DetailDensity;
  columnWidths: DetailColumnWidths;
};

/** Stable comparison/sync snapshot of {@link DetailViewPreferences}. */
export function serializeDetailViewPreferences(
  prefs: DetailViewPreferences,
): string {
  return JSON.stringify({
    hiddenColumns: [...prefs.hiddenColumns],
    density: prefs.density,
    columnWidths: { ...prefs.columnWidths },
  });
}

/**
 * Remove the three local preference keys ("Reset view defaults", #9920).
 * {@code localStorage} is the fast cache / offline fallback; the reset
 * action clears it alongside the server DELETE calls.
 */
export function clearDetailViewLocalStorage(): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(DETAIL_COLUMN_VISIBILITY_STORAGE_KEY);
      localStorage.removeItem(DETAIL_DENSITY_STORAGE_KEY);
      localStorage.removeItem(DETAIL_COLUMN_WIDTHS_STORAGE_KEY);
    }
  } catch {
    /* private mode: nothing persisted locally */
  }
}

/**
 * Next widths with one column resized. Pure so Vitest can drive it
 * without rendering.
 */
export function setDetailColumnWidth(
  widths: DetailColumnWidths,
  column: DetailColumnId,
  width: number,
): DetailColumnWidths {
  return { ...widths, [column]: clampDetailColumnWidth(width) };
}

/**
 * Next widths with one column reset to automatic width. Pure so
 * Vitest can drive it without rendering.
 */
export function resetDetailColumnWidth(
  widths: DetailColumnWidths,
  column: DetailColumnId,
): DetailColumnWidths {
  const next = { ...widths };
  delete next[column];
  return next;
}

/** Translate a column id to the human-readable header text. */
export function columnHeaderLabel(
  column: DetailColumnId,
  messages: typeof EXPLORER_MSG,
): string {
  switch (column) {
    case "name":
      return message(messages.COL_NAME);
    case "type":
      return message(messages.COL_TYPE);
    case "path":
      return message(messages.COL_PATH);
    case "title":
      return message(messages.COL_TITLE);
    case "category":
      return message(messages.COL_CATEGORY);
    case "modified":
      return message(messages.COL_MODIFIED);
    case "workflow":
      return message(messages.COL_WORKFLOW);
    default:
      return column;
  }
}
import { message } from "../i18n/message";
import {
  buildDetailCsv,
  downloadCsvFile,
} from "./detailCsvExport";
import {
  finderDragMimeForItem,
  serializeFinderItemDrag,
} from "../architecture/landingPageDrop";
import {
  EXPLORER_DROP_HIGHLIGHT_OUTLINE,
  EXPLORER_ITEMS_DRAG_MIME,
  explorerDragOverAccepts,
  explorerDropHasItemTypes,
  explorerDropIsCopy,
  parseExplorerItemDrag,
  serializeExplorerItemDrag,
  type ExplorerDragItem,
} from "./explorerDragDrop";
import { isPreviewableItem } from "./previewItem";
import { explorerDetailRowIdKey } from "../api/contentExplorer/pathItemId";
import { canRead, isFolder, sameExplorerItemId } from "./selection";
import { isBookmarkableExplorerRow } from "./contentExplorerFavorites";
import {
  detailColumnsMenuStyle,
  detailColumnsToggleButtonStyle,
  detailColumnsToolbarStyle,
  detailDensityOptionStyle,
  detailDensitySwitchStyle,
  detailIconTdCellStyle,
  detailIconThCellStyle,
  detailTableStyle,
  detailTdCellStyle,
  detailThCellStyle,
  emptyStateStyle,
  emptyHintStyle,
  errorStateStyle,
  folderIconButtonStyle,
  itemIconStyle,
  listStyle,
  rowStyle,
  sortHeaderButtonStyle,
  theadStyle,
} from "./styles";
import { EXPLORER_MSG } from "./messages";
import { useSpaBootstrapOptional } from "../app/bootstrap/BootstrapContext";
import {
  EXPLORER_COLUMN_WIDTHS_PREF,
  EXPLORER_DENSITY_PREF,
  EXPLORER_HIDDEN_COLUMNS_PREF,
  clearExplorerViewPreferences,
  loadExplorerViewPreferences,
  saveExplorerViewPreferences,
  type ExplorerViewPreferenceValues,
} from "../api/contentExplorer/preferencesApi";

const PAGE_SIZE = 50;

function detailListRootProps(
  folderPath: string | null,
  displayFormatId?: string | null,
  density?: DetailDensity,
): {
  style: typeof listStyle;
  "data-testid": "detail-list";
  "data-folder-path": string;
  "data-display-format-id": string;
  "data-density": DetailDensity;
} {
  return {
    style: listStyle,
    "data-testid": "detail-list",
    "data-folder-path": folderPath ?? "",
    "data-display-format-id": displayFormatId ?? "",
    "data-density": density ?? "comfortable",
  };
}

function FolderClosedGlyph(): React.ReactElement {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M1 4a1 1 0 0 1 1-1h4l1 1.5h7a1 1 0 0 1 1 1V13a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1z" />
    </svg>
  );
}

function FolderOpenGlyph(): React.ReactElement {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <path fill="currentColor" opacity="0.7" d="M1 4a1 1 0 0 1 1-1h4l1 1.5h5.5a1 1 0 0 1 1 1V7H2.2z" />
      <path fill="currentColor" d="M1 7h10.2a1 1 0 0 1 .95.7L14 14H2.5A1.5 1.5 0 0 1 1 12.5z" />
    </svg>
  );
}

function ItemGlyph(): React.ReactElement {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M4 1.5h5.2L13 5.3V14.5H4z" />
      <path fill="#fff" d="M9.2 1.7v3.6H12.8" />
    </svg>
  );
}

export interface DetailListProps {
  /** Folder path whose children to list. null disables the list. */
  folderPath: string | null;
  /** Currently selected item id (controlled). */
  selectedItemId: string | null;
  /** Fires when the user activates a row. */
  onSelectItem: (item: PSPathItem) => void;
  /**
   * Fires when the user double-clicks (or hits Enter on) a row — used by
   * {@link ContentExplorerShell} to drive open/preview in the editor.
   */
  onActivateItem?: (item: PSPathItem) => void;
  /**
   * Optional display-format definition. When supplied, the list renders
   * columns in the supplied order. When absent (default), the list falls
   * back to Name + Type + Path. The resolution + cell-render logic lives
   * in pure helpers so it can be unit-tested without rendering.
   */
  displayFormat?: DetailDisplayFormat;
  /**
   * Optional CX display format id passed to {@link paginatedFolder} so the
   * server fills {@link PSPathItem.displayProperties} (columnData).
   */
  displayFormatId?: string | null;
  /** Optional multi-select / context-menu affordance on row right-click. */
  onItemContextMenu?: (item: PSPathItem, clientX: number, clientY: number) => void;
  /**
   * Optional multi-select state (#2400 / #2408). When supplied, a leading
   * checkbox column is rendered and toggle events flow through
   * {@link onToggleSelectItem}. The primary single-click `onSelectItem`
   * is independent: a row can be both the focused row and a checked
   * row. Undefined (default) preserves the legacy single-select
   * rendering with no checkbox column.
   */
  selectedItemIds?: ReadonlySet<string>;
  /** Fires when the user toggles a row's checkbox. */
  onToggleSelectItem?: (item: PSPathItem, next: boolean) => void;
  /**
   * Optional host row filter (e.g. ContentBrowser root scoping #8340).
   * Rows rejected by the predicate are hidden from the table and selection.
   */
  rowFilter?: (item: PSPathItem) => boolean;
  /**
   * Item ids approved onto the incremental queue. The badge is shown only
   * after the server accepts the approve call (#5056).
   */
  approvedIncrementalIds?: ReadonlySet<string>;
  /**
   * Community written onto a page or asset. Shown only after that item's
   * change returns (#5133). Absent entries stay unchanged.
   */
  itemCommunities?: ReadonlyMap<string, { communityId: string; communityName: string }>;
  /**
   * Page template written onto a page. Shown only after that page's
   * changeTemplate call returns (#5200). Absent entries stay unchanged.
   */
  itemPageTemplates?: ReadonlyMap<string, { templateId: string; templateName: string }>;
  /**
   * Community written onto a folder. Shown only after that folder's save
   * returns and a properties refresh shows the new id (#5156).
   */
  folderCommunities?: ReadonlyMap<string, { communityId: string; communityName: string }>;
  /**
   * Locale written onto a folder. Shown only after that folder's save
   * returns and a properties refresh shows the new code (#5157).
   */
  folderLocales?: ReadonlyMap<string, { localeCode: string; localeName: string }>;
  /**
   * Workflow written onto a page or asset. Shown only after that item's
   * change returns (#5155). Absent entries stay unchanged.
   */
  itemWorkflows?: ReadonlyMap<string, { workflowId: string; workflowName: string }>;
  /**
   * Workflow written onto a folder. Shown only after that folder's save
   * returns and a properties refresh shows the new id (#5179).
   */
  folderWorkflows?: ReadonlyMap<string, { workflowId: string; workflowName: string }>;
  /**
   * Display format written onto a folder. Shown only after that folder's save
   * returns and a properties refresh shows the new id and catalog name (#5180).
   */
  folderDisplayFormats?: ReadonlyMap<
    string,
    { displayFormatId: string; displayFormatName: string }
  >;
  /**
   * Allowed publish sites written onto a folder. Shown only after that
   * folder's save returns and a properties refresh shows the same list
   * (#5181). A clear is {@code cleared} with an empty id list.
   */
  folderAllowedSites?: ReadonlyMap<
    string,
    { allowedSites: string; allowedSiteNames: string; cleared: boolean }
  >;
  /**
   * Fires when the loaded row count changes ({@code null} while no
   * folder is open or the list has not loaded). Feeds the Explorer
   * status bar folder count (#6517) without lifting list state.
   */
  onRowCountChange?: (count: number | null) => void;
  /**
   * In-explorer drag-and-drop (#8110). Fired when items are dropped onto
   * a subfolder row ({@code targetPath} is that folder) or onto the
   * list background ({@code targetPath} is the open folder). {@code copy}
   * is true when a modifier key (Ctrl / Cmd / Shift) was held.
   */
  onDropItems?: (
    items: ExplorerDragItem[],
    targetPath: string,
    copy: boolean,
    targetAccessLevel?: string | null,
  ) => void;
  /**
   * OS file drop (#8110). Fired when files from outside the browser are
   * dropped onto a subfolder row or the list background.
   */
  onDropFiles?: (
    files: File[],
    targetPath: string,
    targetAccessLevel?: string | null,
  ) => void;
  /**
   * Favorites star column (#9824, parent #4530). The star cell renders only
   * when {@code onToggleRowBookmark} is supplied, and only bookmarkable
   * (non-folder, id-bearing) rows get the toggle — folders and id-less rows
   * render an empty cell instead of a broken affordance.
   */
  isRowBookmarked?: (item: PSPathItem) => boolean;
  /** True while that row's add/remove bookmark call is in flight. */
  isRowBookmarkPending?: (item: PSPathItem) => boolean;
  /** Toggle the row's favorite membership (host owns the bookmark hook). */
  onToggleRowBookmark?: (item: PSPathItem) => void;
}

export function DetailList({
  folderPath,
  selectedItemId,
  onSelectItem,
  onActivateItem,
  displayFormat,
  displayFormatId,
  onItemContextMenu,
  selectedItemIds,
  onToggleSelectItem,
  rowFilter,
  approvedIncrementalIds,
  itemCommunities,
  itemPageTemplates,
  folderCommunities,
  folderLocales,
  itemWorkflows,
  folderWorkflows,
  folderDisplayFormats,
  folderAllowedSites,
  onRowCountChange,
  onDropItems,
  onDropFiles,
  isRowBookmarked,
  isRowBookmarkPending,
  onToggleRowBookmark,
}: DetailListProps): React.ReactElement {
  const [page, setPage] = useState(0);
  const [data, setData] = useState<PSPagedResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /**
   * HTTP status of the current list-load failure for the named summary
   * ({@link describeListLoadFailure}); null while unloaded or for
   * non-status failures. Reset alongside {@code error}.
   */
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  /**
   * Retry trigger for the list-load error state (#6596). Bumping the
   * nonce re-runs the load effect from the first page without requiring
   * a folder switch.
   */
  const [retryNonce, setRetryNonce] = useState(0);
  /**
   * In-explorer drop-target highlight (#8110). Holds the drop key of the
   * hovered folder row (its path) or the list-background key while a
   * drag is over it; null when no drag is over the list.
   */
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  /**
   * Column sort (#5759 client-side page sort; #8111 server-side for
   * columns with a {@link detailSortColumnForServer} key). The fetch
   * effect derives the server params from this state; columns without a
   * server key re-sort the loaded page only.
   */
  const [sort, setSort] = useState<DetailSortState | null>(null);
  /**
   * In-folder quick filter (#8111). Name filters the loaded page
   * client-side; type/category are sent as server query params so they
   * filter the whole folder.
   */
  const [filter, setFilter] = useState<DetailFilterState>(EMPTY_DETAIL_FILTER);
  /**
   * Column visibility menu open state (#5881). The hidden-column set
   * below is the persisted per-operator preference.
   */
  const [columnsMenuOpen, setColumnsMenuOpen] = useState(false);
  /**
   * Initial view preferences (#9920): localStorage is the fast initial
   * cache so the grid renders the operator's last layout immediately, and
   * remains the offline fallback when `/services/preferences` is
   * unreachable. The server read below may override these values.
   */
  const initialViewPrefs = useMemo<DetailViewPreferences>(
    () => ({
      hiddenColumns: loadHiddenDetailColumns(),
      density: loadDetailDensity(),
      columnWidths: loadDetailColumnWidths(),
    }),
    [],
  );
  /**
   * Operator-hidden display-format columns (#5881), cached locally and
   * synced per authenticated user via `/services/preferences` (#9920).
   * Applies to the resolved base columns (format order); the server
   * Columns overlay is untouched.
   */
  const [hiddenColumns, setHiddenColumns] = useState<DetailColumnId[]>(
    initialViewPrefs.hiddenColumns,
  );

  // Persist visibility choices locally as they change; storage failures
  // stay session-local (see saveHiddenDetailColumns).
  useEffect(() => {
    saveHiddenDetailColumns(hiddenColumns);
  }, [hiddenColumns]);
  /**
   * Operator row density (#5883), cached locally and synced per
   * authenticated user via `/services/preferences` (#9920). Styling only —
   * rows, selection, keyboard navigation, and announcements are identical
   * in both densities.
   */
  const [density, setDensity] = useState<DetailDensity>(
    initialViewPrefs.density,
  );

  // Persist density choices locally as they change; storage failures stay
  // session-local (see saveDetailDensity).
  useEffect(() => {
    saveDetailDensity(density);
  }, [density]);
  /**
   * Operator column widths (#8115), cached locally and synced per
   * authenticated user via `/services/preferences` (#9920). Missing
   * entries render at automatic width.
   */
  const [columnWidths, setColumnWidths] = useState<DetailColumnWidths>(
    initialViewPrefs.columnWidths,
  );

  // Persist width choices locally as they change; storage failures stay
  // session-local (see saveDetailColumnWidths).
  useEffect(() => {
    saveDetailColumnWidths(columnWidths);
  }, [columnWidths]);

  /**
   * Server-backed view preference sync (#9920, parent #4530). The thin
   * typed client wraps the public PreferenceResource
   * (`/services/preferences`). The SPA bootstrap user name identifies the
   * signed-in operator; when bootstrap is absent (unit renders / embedded
   * hosts) sync stays local-only.
   */
  const spaBootstrap = useSpaBootstrapOptional();
  const preferenceUserName = (spaBootstrap?.userName ?? "").trim();
  const [prefsReady, setPrefsReady] = useState(false);
  const [resetNonce, setResetNonce] = useState(0);
  const initialPrefsSerialized = useRef(
    serializeDetailViewPreferences(initialViewPrefs),
  );
  const currentPrefsSerialized = useRef(
    serializeDetailViewPreferences(initialViewPrefs),
  );
  const lastPersistedPrefsSerialized = useRef(
    serializeDetailViewPreferences(initialViewPrefs),
  );
  currentPrefsSerialized.current = serializeDetailViewPreferences({
    hiddenColumns,
    density,
    columnWidths,
  });

  // Hydrate from the server once the signed-in user is known. Server
  // values override localStorage only when the operator has not already
  // changed a setting while the read was in flight; a failed/offline read
  // keeps the local cache so navigation is never blocked.
  useEffect(() => {
    let cancelled = false;
    if (!preferenceUserName) {
      setPrefsReady(true);
      return () => {
        cancelled = true;
      };
    }
    loadExplorerViewPreferences()
      .then((stored) => {
        if (cancelled) return;
        const untouched =
          currentPrefsSerialized.current === initialPrefsSerialized.current;
        const hasServer =
          stored[EXPLORER_HIDDEN_COLUMNS_PREF] !== undefined ||
          stored[EXPLORER_DENSITY_PREF] !== undefined ||
          stored[EXPLORER_COLUMN_WIDTHS_PREF] !== undefined;
        if (untouched && hasServer) {
          const next: DetailViewPreferences = {
            hiddenColumns:
              stored[EXPLORER_HIDDEN_COLUMNS_PREF] !== undefined
                ? parseHiddenDetailColumns(stored[EXPLORER_HIDDEN_COLUMNS_PREF])
                : initialViewPrefs.hiddenColumns,
            density:
              stored[EXPLORER_DENSITY_PREF] !== undefined
                ? parseDetailDensity(stored[EXPLORER_DENSITY_PREF])
                : initialViewPrefs.density,
            columnWidths:
              stored[EXPLORER_COLUMN_WIDTHS_PREF] !== undefined
                ? parseDetailColumnWidths(
                    stored[EXPLORER_COLUMN_WIDTHS_PREF],
                  )
                : initialViewPrefs.columnWidths,
          };
          const nextSerialized = serializeDetailViewPreferences(next);
          lastPersistedPrefsSerialized.current = nextSerialized;
          currentPrefsSerialized.current = nextSerialized;
          // Mirror the server values into the local fast cache.
          saveHiddenDetailColumns(next.hiddenColumns);
          saveDetailDensity(next.density);
          saveDetailColumnWidths(next.columnWidths);
          setHiddenColumns(next.hiddenColumns);
          setDensity(next.density);
          setColumnWidths(next.columnWidths);
        }
        setPrefsReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        // Offline / preference read failed: keep the localStorage cache
        // and let the Explorer continue normally.
        setPrefsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [preferenceUserName, initialViewPrefs]);

  // Debounced server persistence (#9920): any operator change after the
  // server read settles PUTs the values, coalescing bursts (column
  // toggles, resize drags, density flips) into one write. localStorage
  // already holds the change, so a failed/offline PUT never blocks the
  // grid.
  useEffect(() => {
    if (!prefsReady || !preferenceUserName) {
      return;
    }
    const snapshot = currentPrefsSerialized.current;
    if (snapshot === lastPersistedPrefsSerialized.current) {
      return;
    }
    const timer = window.setTimeout(() => {
      lastPersistedPrefsSerialized.current = snapshot;
      const payload: ExplorerViewPreferenceValues = {
        [EXPLORER_HIDDEN_COLUMNS_PREF]: JSON.stringify(hiddenColumns),
        [EXPLORER_DENSITY_PREF]: JSON.stringify(density),
        [EXPLORER_COLUMN_WIDTHS_PREF]: JSON.stringify(columnWidths),
      };
      void saveExplorerViewPreferences(payload, preferenceUserName).catch(
        () => {
          /* offline: localStorage cache keeps the change session-local */
        },
      );
    }, DETAIL_PREFERENCE_SAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [
    hiddenColumns,
    density,
    columnWidths,
    prefsReady,
    preferenceUserName,
  ]);

  // "Reset view defaults" (#9920): remove the local keys after the state
  // effects above have repainted defaults so the cache is truly cleared
  // instead of rewritten with default values.
  useEffect(() => {
    if (resetNonce > 0) {
      clearDetailViewLocalStorage();
    }
  }, [resetNonce]);

  const resetViewDefaults = useCallback(() => {
    const defaults: DetailViewPreferences = {
      hiddenColumns: [],
      density: "comfortable",
      columnWidths: {},
    };
    const serialized = serializeDetailViewPreferences(defaults);
    lastPersistedPrefsSerialized.current = serialized;
    currentPrefsSerialized.current = serialized;
    setHiddenColumns(defaults.hiddenColumns);
    setDensity(defaults.density);
    setColumnWidths(defaults.columnWidths);
    setResetNonce((n) => n + 1);
    if (preferenceUserName) {
      void clearExplorerViewPreferences(preferenceUserName).catch(() => {
        /* offline: local reset already applied */
      });
    }
  }, [preferenceUserName]);
  /**
   * Synchronous mirror of the widths state for the pointer-drag
   * handlers (#8115). State updaters do not run synchronously under
   * React batching, so the drag-start width is read from this ref
   * instead of a side effect inside a state updater.
   */
  const columnWidthsRef = useRef<DetailColumnWidths>(columnWidths);
  useEffect(() => {
    columnWidthsRef.current = columnWidths;
  }, [columnWidths]);
  /** True when the compact density is active (tighter row metrics). */
  const compact = density === "compact";
  /**
   * Roving-tabindex anchor for arrow-key row navigation (#5761). The row
   * at this index is the tab stop; pager/folder changes reset it to the
   * first row (see the reset effect below).
   */
  const [focusIndex, setFocusIndex] = useState(0);
  const lastLoadedPath = useRef<string | null>(null);
  /** Live row elements in display order for programmatic focus moves. */
  const bodyRef = useRef<HTMLTableSectionElement | null>(null);

  // Track the page-to-request in a ref so a folder change can reset
  // `page` to 0 *without* causing the effect to re-run with a stale
  // closure. (If `page` were in the deps list, the queued `setPage(0)`
  // on a folder switch would trigger a second effect run with a stale
  // captured `page`, doubling the API call.)
  const pageRef = useRef(page);
  pageRef.current = page;

  /**
   * Server-side sort params derived from the column sort (#8111). Only
   * columns with a {@link detailSortColumnForServer} key produce params;
   * the effect depends on these scalars (not the whole sort object) so
   * client-only sorts ({@code path}, {@code category}) never re-fetch.
   */
  const serverSortColumn = sort ? detailSortColumnForServer(sort.column) : null;
  const serverSortOrder: DetailSortDirection | null = serverSortColumn && sort
    ? sort.direction
    : null;
  /** Server-side filter params: exact type/category restrictions (#8111). */
  const serverTypeFilter = filter.typeFilter !== "" ? filter.typeFilter : null;
  const serverCategoryFilter =
    filter.categoryFilter !== "" ? filter.categoryFilter : null;

  useEffect(() => {
    if (!folderPath) {
      setData(null);
      setPage(0);
      setError(null);
      setErrorStatus(null);
      setSort(null);
      setFilter(EMPTY_DETAIL_FILTER);
      lastLoadedPath.current = null;
      return;
    }
    const isNewFolder = folderPath !== lastLoadedPath.current;
    let effectivePage = page;
    if (isNewFolder) {
      // A new folder restores server order and clears the quick filter
      // (#5759, #8111). Queue the resets first: when they change
      // server-tracked fetch params the reset run below performs the
      // single clean fetch, so this run returns without fetching —
      // otherwise the new folder's first fetch would carry the previous
      // folder's sort / filter params and the list would load twice.
      // Client-only state (path/category sort, name query) changes no
      // fetch param, so the reset run would never trigger: fetch
      // immediately in that case.
      lastLoadedPath.current = folderPath;
      setPage(0);
      setSort(null);
      setFilter(EMPTY_DETAIL_FILTER);
      if (
        page !== 0 ||
        serverSortColumn !== null ||
        serverTypeFilter !== null ||
        serverCategoryFilter !== null
      ) {
        return;
      }
      effectivePage = 0;
    }
    const startIndex = effectivePage * PAGE_SIZE;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setErrorStatus(null);
    const params: Parameters<typeof paginatedFolder>[1] = {
      startIndex,
      maxResults: PAGE_SIZE,
    };
    if (isNumericDisplayFormatId(displayFormatId)) {
      params.displayFormatId = String(displayFormatId).trim();
    }
    if (serverSortColumn && serverSortOrder) {
      params.sortColumn = serverSortColumn;
      params.sortOrder = serverSortOrder;
    }
    if (serverTypeFilter) {
      params.type = serverTypeFilter;
    }
    if (serverCategoryFilter) {
      params.category = serverCategoryFilter;
    }
    paginatedFolder(folderPath, params)
      .then((res) => {
        if (cancelled) return;
        setData(res as PSPagedResult);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        // Named failed-summary first (status-aware, item-aware copy);
        // the raw detail follows only when it adds signal beyond the
        // summary (a body message or a non-HTTP failure).
        const status = listLoadFailureStatus(err);
        if (err instanceof Error) {
          setError(err.message);
        } else if (isApiError(err)) {
          setError(extractRestErrorMessage(err.body) ?? "");
        } else {
          setError(String(err));
        }
        setErrorStatus(status);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    folderPath,
    page,
    displayFormatId,
    retryNonce,
    serverSortColumn,
    serverSortOrder,
    serverTypeFilter,
    serverCategoryFilter,
  ]);

  // Pager / folder / server-sort / server-filter changes reset row focus
  // to the first row (#5761). Kept separate from the data-load effect so
  // the anchor resets even when the new page resolves from cache
  // without re-running the fetch.
  useEffect(() => {
    setFocusIndex(0);
  }, [folderPath, page, serverSortColumn, serverSortOrder, serverTypeFilter, serverCategoryFilter]);

  const children = useMemo<PSPathItem[]>(() => {
    if (!data) return [];
    if (!rowFilter) return data.children;
    return data.children.filter(rowFilter);
  }, [data, rowFilter]);

  /**
   * Rows in display order (#5759 + #8111). When the active sort maps to
   * a server key the rows already arrive sorted across the whole folder
   * and are shown as-is; otherwise the loaded page is re-sorted
   * client-side. The quick-filter name query then narrows the visible
   * rows (type/category were already restricted server-side and are
   * re-applied idempotently).
   */
  const sortedChildren = useMemo<PSPathItem[]>(() => {
    if (serverSortColumn) return children;
    return sortDetailRows(children, sort);
  }, [children, sort, serverSortColumn]);
  const visibleChildren = useMemo<PSPathItem[]>(
    () => applyDetailRowFilter(sortedChildren, filter),
    [sortedChildren, filter],
  );

  /**
   * Header click (#5759 + #8111): toggle the column sort; when the
   * column maps to a server key the fetch effect re-queries from page 1
   * so the sort spans the whole folder, otherwise the loaded page
   * re-sorts client-side with no REST.
   */
  const onSortColumn = useCallback(
    (column: DetailColumnId) => {
      const next = nextDetailSort(sort, column);
      setSort(next);
      if (detailSortColumnForServer(column)) {
        setPage(0);
      }
    },
    [sort],
  );

  /**
   * Server-side filter change (#8111): type/category restrict the whole
   * folder, so the list re-queries from page 1.
   */
  const onServerFilterChange = useCallback(
    (patch: Partial<Pick<DetailFilterState, "typeFilter" | "categoryFilter">>) => {
      setFilter((prev) => ({ ...prev, ...patch }));
      setPage(0);
    },
    [],
  );

  /** Clear every quick-filter restriction and return to page 1 (#8111). */
  const clearFilter = useCallback(() => {
    setFilter(EMPTY_DETAIL_FILTER);
    setPage(0);
  }, []);

  const filterActive = isDetailFilterActive(filter);

  const totalCount = data?.totalCount;
  /**
   * Page-turn fetch in flight with stale rows still mounted (#7089,
   * parent #4530). The first-load `detail-list-loading` region only
   * mounts when `children.length === 0`, so page turns (`page > 0`)
   * otherwise announce nothing. This flag drives a second `role=status`
   * region (`detail-list-loading-more`) on the same LIST_LOADING i18n
   * key plus `aria-busy` on the list/pager — the two regions never
   * co-mount, so the first-load announcement is not duplicated.
   */
  const pageTurnLoading = loading && children.length > 0;
  /**
   * Full folder row count for the grid's {@code aria-rowcount} (#5842).
   * The server total spans every page; only when it is absent do we
   * fall back to the loaded rows so the count never reads 0 on a
   * non-empty list.
   */
  const gridRowCount = totalCount ?? visibleChildren.length;
  const totalPages = totalCount
    ? Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
    : null;

  // Status bar feed (#6517): report the folder row count (server total
  // when present, loaded rows otherwise; null while nothing is loaded).
  useEffect(() => {
    if (!onRowCountChange) {
      return;
    }
    if (data == null) {
      onRowCountChange(null);
      return;
    }
    onRowCountChange(data.totalCount ?? data.children.length);
  }, [data, onRowCountChange]);

  const goPrev = useCallback(() => {
    setPage((p) => Math.max(0, p - 1));
  }, []);
  const goNext = useCallback(() => {
    setPage((p) => (totalPages == null ? p + 1 : Math.min(totalPages - 1, p + 1)));
  }, [totalPages]);

  /**
   * Resolved display-format columns (format order) before visibility
   * filtering (#5881). The menu always lists this base set so hidden
   * columns can be re-shown.
   */
  const baseColumns = useMemo<DetailColumnId[]>(
    () => resolveDisplayFormatColumns(displayFormat?.columns),
    [displayFormat?.columns],
  );

  /**
   * Rendered columns: the base set minus the operator-hidden set.
   * Never empty — the first base column is kept when the hidden set
   * covers everything (stale storage). Selection, keyboard nav, and
   * sorting operate on rows and are unaffected by hidden columns.
   */
  const columnsToRender = useMemo<DetailColumnId[]>(
    () => applyHiddenDetailColumns(baseColumns, hiddenColumns),
    [baseColumns, hiddenColumns],
  );

  /**
   * Toggle one column's visibility (#5881). Refuses to hide the last
   * visible column so the list never renders columnless.
   */
  const toggleColumnVisibility = useCallback(
    (column: DetailColumnId) => {
      setHiddenColumns((prev) =>
        toggleHiddenDetailColumn(baseColumns, prev, column),
      );
    },
    [baseColumns],
  );

  /**
   * Seed width for keyboard/drag resizes that start from an automatic
   * (un-overridden) column (#8115) lives in
   * {@link DETAIL_COLUMN_RESIZE_SEED_WIDTH}.
   */
  /**
   * Keyboard resize for one column (#8115): ArrowLeft/ArrowRight grow
   * or shrink by 16px (Shift: 64px) from the current override or the
   * seed width; Home resets to automatic width. Stops propagation so
   * the keys never fall through to row navigation.
   */
  const onResizeKeyDown = useCallback(
    (e: React.KeyboardEvent, column: DetailColumnId) => {
      const step = e.shiftKey ? 64 : 16;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        e.stopPropagation();
        const delta = e.key === "ArrowRight" ? step : -step;
        setColumnWidths((prev) =>
          setDetailColumnWidth(
            prev,
            column,
            (prev[column] ?? DETAIL_COLUMN_RESIZE_SEED_WIDTH) + delta,
          ),
        );
      } else if (e.key === "Home") {
        e.preventDefault();
        e.stopPropagation();
        setColumnWidths((prev) => resetDetailColumnWidth(prev, column));
      }
    },
    [],
  );

  /**
   * Active pointer-drag resize, if any (#8115). Window listeners are
   * attached on pointer-down and removed on pointer-up/cancel (and on
   * unmount via the cleanup effect below) so a drag never leaks.
   */
  const resizeDragRef = useRef<{
    column: DetailColumnId;
    startX: number;
    startWidth: number;
    teardown: () => void;
  } | null>(null);

  useEffect(() => {
    return () => {
      resizeDragRef.current?.teardown();
      resizeDragRef.current = null;
    };
  }, []);

  const onResizePointerDown = useCallback(
    (e: React.PointerEvent, column: DetailColumnId) => {
      if (resizeDragRef.current) return;
      // Non-primary mouse buttons keep their native behavior (e.g.
      // right-click must still offer the context menu, not a drag).
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      const startX = e.clientX;
      const startWidth =
        columnWidthsRef.current[column] ?? DETAIL_COLUMN_RESIZE_SEED_WIDTH;
      const onMove = (ev: PointerEvent): void => {
        const drag = resizeDragRef.current;
        if (!drag || drag.column !== column) return;
        ev.preventDefault();
        const next = clampDetailColumnWidth(
          drag.startWidth + (ev.clientX - drag.startX),
        );
        setColumnWidths((prev) => ({ ...prev, [column]: next }));
      };
      const onUp = (): void => {
        const drag = resizeDragRef.current;
        if (!drag || drag.column !== column) return;
        drag.teardown();
        if (resizeDragRef.current?.column === column) {
          resizeDragRef.current = null;
        }
      };
      const teardown = (): void => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
      };
      resizeDragRef.current = { column, startX, startWidth, teardown };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    },
    [],
  );

  /**
   * Export the current view to CSV (#6079, #8111). Uses the displayed
   * rows in display order (active sort + quick filter included) and the
   * visible columns only, so the file matches what the operator sees.
   * The download is built from the already-loaded page — zero new
   * REST — and covers that page only; paging stays server-side.
   */
  const exportCurrentViewCsv = useCallback(() => {
    const headers = columnsToRender.map((c) =>
      columnHeaderLabel(c, EXPLORER_MSG),
    );
    const rows = visibleChildren.map((item) =>
      columnsToRender.map((c) => renderDisplayFormatCell(c, item)),
    );
    downloadCsvFile(buildDetailCsv(headers, rows), folderPath ?? "");
  }, [columnsToRender, visibleChildren, folderPath]);

  const hiddenColumnSet = useMemo(
    () => new Set<DetailColumnId>(hiddenColumns),
    [hiddenColumns],
  );

  /**
   * Filter-bar select options (#8111): distinct type/category values on
   * the loaded rows. Server-side filtering narrows these to the active
   * restriction; clearing restores the full set.
   */
  const typeOptions = useMemo(
    () => distinctDetailFilterValues(children, "type"),
    [children],
  );
  const categoryOptions = useMemo(
    () => distinctDetailFilterValues(children, "category"),
    [children],
  );

  const multiSelectEnabled = onToggleSelectItem != null;
  const multiSelected: ReadonlySet<string> = selectedItemIds ?? new Set();

  /**
   * Clamp the roving anchor while a shorter page is in flight so the tab
   * stop always lands on a rendered row (#5761).
   */
  const safeFocusIndex =
    visibleChildren.length === 0
      ? 0
      : Math.min(Math.max(0, focusIndex), visibleChildren.length - 1);

  /** Move DOM focus to the row at the given display index. */
  const focusDetailRow = useCallback((index: number) => {
    const row = bodyRef.current?.rows.item(index) as unknown as
      | HTMLElement
      | null
      | undefined;
    row?.focus();
  }, []);

  const visibleCheckedCount = useMemo(() => {
    if (!multiSelectEnabled) return 0;
    let n = 0;
    for (const child of visibleChildren) {
      const id = explorerDetailRowIdKey(child);
      if (id && multiSelected.has(id)) n += 1;
    }
    return n;
  }, [visibleChildren, multiSelectEnabled, multiSelected]);
  const allVisibleChecked =
    multiSelectEnabled &&
    visibleChildren.length > 0 &&
    visibleCheckedCount === visibleChildren.length;
  const someVisibleChecked =
    multiSelectEnabled && visibleCheckedCount > 0 && !allVisibleChecked;

  /**
   * In-explorer drag-and-drop (#8110). Accepts OS files and internal
   * item drags on folder rows and the list background; the shell owns
   * validation + transport via {@code onDropItems} / {@code onDropFiles}.
   */
  const acceptDetailDragOver = (e: React.DragEvent): boolean => {
    if (!onDropItems && !onDropFiles) {
      return false;
    }
    let types: string[] = [];
    try {
      types = Array.from(e.dataTransfer.types ?? []).map((t) => String(t));
    } catch {
      types = [];
    }
    if (!explorerDragOverAccepts(types)) {
      return false;
    }
    e.preventDefault();
    try {
      e.dataTransfer.dropEffect = explorerDropIsCopy(e) ? "copy" : "move";
    } catch {
      /* ignore */
    }
    return true;
  };

  const fireDetailDrop = (
    e: React.DragEvent,
    targetPath: string,
    targetAccessLevel?: string | null,
  ): void => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverKey(null);
    let files: File[] = [];
    try {
      files = Array.from(e.dataTransfer.files ?? []);
    } catch {
      files = [];
    }
    if (files.length > 0 && onDropFiles) {
      onDropFiles(files, targetPath, targetAccessLevel);
      return;
    }
    if (!onDropItems) {
      return;
    }
    const items = parseExplorerItemDrag(e.dataTransfer);
    if (items && items.length > 0) {
      onDropItems(items, targetPath, explorerDropIsCopy(e), targetAccessLevel);
      return;
    }
    // Unparseable item drag (dragover accepts text/plain compat payloads
    // it cannot inspect): surface the invalid-drop status instead of a
    // silent no-op (#8135, parent #4530).
    let types: string[] = [];
    try {
      types = Array.from(e.dataTransfer.types ?? []).map((t) => String(t));
    } catch {
      types = [];
    }
    if (explorerDropHasItemTypes(types)) {
      onDropItems([], targetPath, explorerDropIsCopy(e), targetAccessLevel);
    }
  };

  if (!folderPath) {
    return (
      <div {...detailListRootProps(folderPath, displayFormatId, density)}>
        <div
          style={emptyStateStyle}
          role="status"
          data-testid="detail-list-empty"
        >
          {message(EXPLORER_MSG.LIST_EMPTY)}
        </div>
      </div>
    );
  }
  if (error != null) {
    return (
      <div {...detailListRootProps(folderPath, displayFormatId, density)}>
        <div style={errorStateStyle} role="alert" data-testid="detail-list-error">
          <div data-testid="detail-list-error-summary">
            {describeListLoadFailure(errorStatus)}
            {error ? `: ${error}` : null}
          </div>
          <div data-testid="detail-list-error-folder">
            {message(EXPLORER_MSG.LIST_LOAD_ERROR_FOLDER).replace(
              "{path}",
              folderPath ?? "",
            )}
          </div>
          <button
            type="button"
            data-testid="detail-list-retry"
            aria-label={message(EXPLORER_MSG.RETRY)}
            title={message(EXPLORER_MSG.RETRY)}
            onClick={() => {
              setPage(0);
              setRetryNonce((n) => n + 1);
            }}
            style={detailColumnsToggleButtonStyle}
          >
            {message(EXPLORER_MSG.RETRY)}
          </button>
        </div>
      </div>
    );
  }
  if (loading && children.length === 0) {
    // role="status" carries an implicit polite live region + atomic
    // announcement, so screen readers announce the loading text once when
    // this node mounts. Re-renders keep the same node with identical
    // text, which assistive tech does not re-announce (#7036).
    return (
      <div {...detailListRootProps(folderPath, displayFormatId, density)}>
        <div
          style={emptyStateStyle}
          role="status"
          data-testid="detail-list-loading"
        >
          {message(EXPLORER_MSG.LIST_LOADING)}
        </div>
      </div>
    );
  }
  if (!loading && children.length === 0) {
    // Polite announcement when the loaded folder resolves empty; the
    // testid pair stays stable for the H2 list-state spec (#7036). The
    // empty panel is a drop target for the open folder (#8110) so an
    // empty folder still accepts item and OS file drops. When the quick
    // filter is active the empty copy names the filter (#8111) since the
    // folder itself may not be empty.
    const emptyCopy = filterActive
      ? message(EXPLORER_MSG.DETAIL_FILTER_EMPTY)
      : message(EXPLORER_MSG.LIST_EMPTY);
    return (
      <div
        {...detailListRootProps(folderPath, displayFormatId, density)}
        data-drop-folder-path={folderPath}
        onDragOver={(e) => {
          if (onDropItems || onDropFiles) {
            acceptDetailDragOver(e);
          }
        }}
        onDrop={(e) => {
          if ((onDropItems || onDropFiles) && folderPath) {
            fireDetailDrop(e, folderPath);
          }
        }}
      >
        <div
          style={emptyStateStyle}
          role="status"
          data-testid="detail-list-empty"
        >
          {emptyCopy}
        </div>
        {filterActive ? (
          <div style={emptyHintStyle} data-testid="detail-filter-empty-hint">
            <button
              type="button"
              data-testid="detail-filter-clear-empty"
              onClick={clearFilter}
              style={detailColumnsToggleButtonStyle}
            >
              {message(EXPLORER_MSG.DETAIL_FILTER_CLEAR)}
            </button>
          </div>
        ) : (
          <div style={emptyHintStyle} data-testid="detail-list-empty-hint">
            {message(EXPLORER_MSG.LIST_EMPTY_HINT)}
          </div>
        )}
      </div>
    );
  }

  return (
    // NOTE (#7089): the root stays free of `aria-busy` on purpose — the
    // page-turn `role=status` region below must not sit inside a busy
    // container, or assistive tech may defer its announcement until the
    // fetch completes (when the region unmounts and the announcement is
    // lost). Busy state lives on the table + pager only.
    <div
      {...detailListRootProps(folderPath, displayFormatId, density)}
      data-drop-folder-path={folderPath}
      onDragOver={(e) => {
        if (onDropItems || onDropFiles) {
          if (acceptDetailDragOver(e)) {
            setDragOverKey("__list__");
          }
        }
      }}
      onDragLeave={() => {
        setDragOverKey((cur) => (cur === "__list__" ? null : cur));
      }}
      onDrop={(e) => {
        if (onDropItems || onDropFiles) {
          fireDetailDrop(e, folderPath);
        }
      }}
    >
      <style>{DETAIL_ROW_FOCUS_CSS}</style>
      {/*
        * Page-turn announcement (#7089): stale rows stay mounted while
        * the next page fetches. The region is always mounted (empty when
        * idle) and only its text flips to LIST_LOADING during the fetch,
        * so screen readers that announce changes — not initial mount
        * text — still speak the page turn. Never co-populated with the
        * first-load `detail-list-loading` region (which only renders
        * when children are empty), on the same LIST_LOADING i18n key.
        */}
      <div
        style={emptyStateStyle}
        role="status"
        data-testid="detail-list-loading-more"
      >
        {pageTurnLoading ? message(EXPLORER_MSG.LIST_LOADING) : null}
      </div>
      <div style={detailColumnsToolbarStyle} data-testid="detail-columns-toolbar">
        <div
          data-testid="detail-quick-filter-bar"
          style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}
        >
          <input
            type="search"
            data-testid="detail-quick-filter"
            aria-label={message(EXPLORER_MSG.DETAIL_QUICK_FILTER_LABEL)}
            placeholder={message(EXPLORER_MSG.DETAIL_QUICK_FILTER_LABEL)}
            value={filter.nameQuery}
            onChange={(e) => {
              const next = e.currentTarget.value;
              setFilter((prev) => ({ ...prev, nameQuery: next }));
            }}
          />
          <select
            data-testid="detail-filter-type"
            aria-label={message(EXPLORER_MSG.DETAIL_FILTER_TYPE_LABEL)}
            value={filter.typeFilter}
            onChange={(e) =>
              onServerFilterChange({ typeFilter: e.currentTarget.value })
            }
          >
            <option value="">
              {message(EXPLORER_MSG.DETAIL_FILTER_ALL)}
            </option>
            {typeOptions.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
            {filter.typeFilter && !typeOptions.includes(filter.typeFilter) ? (
              <option key={filter.typeFilter} value={filter.typeFilter}>
                {filter.typeFilter}
              </option>
            ) : null}
          </select>
          <select
            data-testid="detail-filter-category"
            aria-label={message(EXPLORER_MSG.DETAIL_FILTER_CATEGORY_LABEL)}
            value={filter.categoryFilter}
            onChange={(e) =>
              onServerFilterChange({ categoryFilter: e.currentTarget.value })
            }
          >
            <option value="">
              {message(EXPLORER_MSG.DETAIL_FILTER_ALL)}
            </option>
            {categoryOptions.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
            {filter.categoryFilter &&
            !categoryOptions.includes(filter.categoryFilter) ? (
              <option key={filter.categoryFilter} value={filter.categoryFilter}>
                {filter.categoryFilter}
              </option>
            ) : null}
          </select>
          <button
            type="button"
            data-testid="detail-filter-clear"
            disabled={!filterActive}
            onClick={clearFilter}
            style={detailColumnsToggleButtonStyle}
          >
            {message(EXPLORER_MSG.DETAIL_FILTER_CLEAR)}
          </button>
        </div>
        <button
          type="button"
          data-testid="detail-columns-toggle"
          aria-expanded={columnsMenuOpen}
          aria-controls="detail-columns-menu"
          onClick={() => setColumnsMenuOpen((v) => !v)}
          style={detailColumnsToggleButtonStyle}
        >
          {message(EXPLORER_MSG.DETAIL_COLUMNS_MENU)}
        </button>
        <div
          role="group"
          data-testid="detail-density-switch"
          aria-label={message(EXPLORER_MSG.DETAIL_DENSITY_LABEL)}
          style={detailDensitySwitchStyle}
        >
          <button
            type="button"
            data-testid="detail-density-comfortable"
            aria-pressed={density === "comfortable"}
            onClick={() => setDensity("comfortable")}
            style={detailDensityOptionStyle(density === "comfortable")}
          >
            {message(EXPLORER_MSG.DETAIL_DENSITY_COMFORTABLE)}
          </button>
          <button
            type="button"
            data-testid="detail-density-compact"
            aria-pressed={density === "compact"}
            onClick={() => setDensity("compact")}
            style={detailDensityOptionStyle(density === "compact")}
          >
            {message(EXPLORER_MSG.DETAIL_DENSITY_COMPACT)}
          </button>
        </div>
        <button
          type="button"
          data-testid="detail-export-csv"
          aria-label={message(EXPLORER_MSG.DETAIL_EXPORT_CSV)}
          title={message(EXPLORER_MSG.DETAIL_EXPORT_CSV)}
          onClick={exportCurrentViewCsv}
          style={detailColumnsToggleButtonStyle}
        >
          {message(EXPLORER_MSG.DETAIL_EXPORT_CSV)}
        </button>
        {/*
          * Reset view defaults (#9920): clears column visibility, column
          * widths, and row density on the server (`/services/preferences`)
          * and in localStorage. Reuses the translated "Reset to default"
          * label (no new i18n key).
          */}
        <button
          type="button"
          data-testid="detail-reset-view-defaults"
          aria-label={message(EXPLORER_MSG.LIST_COLUMNS_RESET)}
          title={message(EXPLORER_MSG.LIST_COLUMNS_RESET)}
          onClick={resetViewDefaults}
          style={detailColumnsToggleButtonStyle}
        >
          {message(EXPLORER_MSG.LIST_COLUMNS_RESET)}
        </button>
        {columnsMenuOpen ? (
          <div
            role="group"
            id="detail-columns-menu"
            data-testid="detail-columns-menu"
            aria-label={message(EXPLORER_MSG.DETAIL_COLUMNS_MENU)}
            style={detailColumnsMenuStyle}
          >
            {baseColumns.map((c) => {
              const visible = !hiddenColumnSet.has(c);
              // The last visible column locks on: hiding it would leave
              // the list columnless (#5881).
              const lockVisible =
                visible &&
                columnsToRender.length === 1 &&
                columnsToRender[0] === c;
              return (
                <label key={c} data-testid={`detail-column-option-${c}`}>
                  <input
                    type="checkbox"
                    data-testid={`detail-column-toggle-${c}`}
                    checked={visible}
                    disabled={lockVisible}
                    title={
                      lockVisible
                        ? message(EXPLORER_MSG.DETAIL_COLUMNS_KEEP_ONE)
                        : undefined
                    }
                    onChange={() => toggleColumnVisibility(c)}
                  />{" "}
                  {columnHeaderLabel(c, EXPLORER_MSG)}
                </label>
              );
            })}
            <span data-testid="detail-columns-keep-one">
              {message(EXPLORER_MSG.DETAIL_COLUMNS_KEEP_ONE)}
            </span>
          </div>
        ) : null}
      </div>
      <SimpleCatalogTable
        tableTestId="detail-table"
        tableStyle={detailTableStyle(compact)}
        ariaRowCount={gridRowCount}
        ariaBusy={loading ? true : undefined}
        theadStyle={theadStyle}
        tbodyRef={bodyRef}
        tbodyDataAttrs={{ [MKD_LANG_IGNORE_ATTR]: "1" }}
        wrapInScrollContainer={false}
        rowTestId="detail-row"
        headerRows={[
          {
            style: { borderBottom: "1px solid #ddd", textAlign: "left" },
            cells: [
              ...(multiSelectEnabled
                ? [
                    {
                      label: (
                <input
                  type="checkbox"
                  data-testid="detail-select-all"
                  aria-label={message(
                    allVisibleChecked
                      ? EXPLORER_MSG.SELECT_ALL_CLEAR_LABEL
                      : EXPLORER_MSG.SELECT_ALL_LABEL,
                  )}
                  checked={allVisibleChecked}
                  ref={(el) => {
                    if (el) el.indeterminate = someVisibleChecked;
                  }}
                  onChange={(e) => {
                    const next = e.currentTarget.checked;
                    for (const child of visibleChildren) {
                      const id = explorerDetailRowIdKey(child);
                      if (!id) continue;
                      const isOn = multiSelected.has(id);
                      if (isOn !== next) {
                        onToggleSelectItem!(child, next);
                      }
                    }
                  }}
                />
                      ),
                      testId: "detail-col-header-select",
                      ariaLabel: message(
                        allVisibleChecked
                          ? EXPLORER_MSG.SELECT_ALL_CLEAR_LABEL
                          : EXPLORER_MSG.SELECT_ALL_LABEL,
                      ),
                      style: detailThCellStyle(compact),
                    },
                  ]
                : []),
              {
                label: "",
                testId: "detail-col-header-icon",
                ariaLabel: message(EXPLORER_MSG.ICON_COLUMN_LABEL),
                style: detailIconThCellStyle(compact),
              },
              ...(onToggleRowBookmark
                ? [
                    {
                      label: "",
                      testId: "detail-col-header-favorite",
                      ariaLabel: message(EXPLORER_MSG.FAVORITES_COLUMN),
                      style: detailIconThCellStyle(compact),
                    },
                  ]
                : []),
              ...columnsToRender.map((c) => {
              const active = sort?.column === c;
              const ariaSortValue: "none" | "ascending" | "descending" =
                !active ? "none" : sort.direction === "asc" ? "ascending" : "descending";
              const label = columnHeaderLabel(c, EXPLORER_MSG);
              const widthOverride = columnWidths[c];
              const resized = widthOverride != null;
              return {
                label: (
                  <>
                  <button
                    type="button"
                    data-testid={`detail-col-sort-${c}`}
                    aria-label={`${label}: ${message(EXPLORER_MSG.SORT_COLUMN)}`}
                    title={`${label}: ${message(EXPLORER_MSG.SORT_COLUMN)}`}
                    onClick={() => onSortColumn(c)}
                    style={sortHeaderButtonStyle}
                  >
                    <span>{label}</span>
                    {active ? (
                      <span aria-hidden="true">
                        {sort.direction === "asc" ? " ▲" : " ▼"}
                      </span>
                    ) : null}
                  </button>
                  {/*
                   * Column resize handle (#8115): keyboard arrows adjust
                   * by 16px (Shift: 64px), Home resets to automatic
                   * width, and pointer drag resizes live. Persisted per
                   * operator in the browser; drag/keyboard clamp to the
                   * resizable range.
                   */}
                  <span
                    role="separator"
                    tabIndex={0}
                    data-testid={`detail-col-resize-${c}`}
                    aria-orientation="vertical"
                    aria-valuemin={MIN_DETAIL_COLUMN_WIDTH}
                    aria-valuemax={MAX_DETAIL_COLUMN_WIDTH}
                    aria-valuenow={
                      widthOverride ?? DETAIL_COLUMN_RESIZE_SEED_WIDTH
                    }
                    aria-label={`${label}: ${message(EXPLORER_MSG.DETAIL_COLUMN_RESIZE)}`}
                    title={`${message(EXPLORER_MSG.DETAIL_COLUMN_RESIZE)} — ${message(EXPLORER_MSG.DETAIL_COLUMN_RESET_WIDTH)}`}
                    onKeyDown={(e) => onResizeKeyDown(e, c)}
                    onPointerDown={(e) => onResizePointerDown(e, c)}
                    style={{
                      display: "inline-block",
                      width: 8,
                      padding: "6px 0",
                      verticalAlign: "middle",
                      cursor: "col-resize",
                      touchAction: "none",
                    }}
                  />
                  </>
                ),
                key: c,
                testId: `detail-col-header-${c}`,
                ariaSort: ariaSortValue,
                style: resized
                  ? {
                      ...detailThCellStyle(compact),
                      width: widthOverride,
                      minWidth: MIN_DETAIL_COLUMN_WIDTH,
                      maxWidth: widthOverride,
                    }
                  : detailThCellStyle(compact),
                dataAttrs: {
                  "data-column-width": resized
                    ? String(widthOverride)
                    : undefined,
                },
              };
            }),
            ],
          },
        ]}
        rows={visibleChildren.map((item, rowIndex) => {
            const selected = sameExplorerItemId(selectedItemId, item.id);
            const idKey = explorerDetailRowIdKey(item);
            const isChecked = multiSelectEnabled && multiSelected.has(idKey);
            const visible = canRead(item);
            const folderish = isFolder(item);
            const folderOpen = folderish && selected;
            const itemName =
              explorerSiteDisplayName(item) || item.name || "";
            const incrementalApproved =
              approvedIncrementalIds?.has(idKey) === true ||
              (item.id != null &&
                approvedIncrementalIds?.has(String(item.id)) === true);
            const shownCommunity = folderish
              ? undefined
              : (itemCommunities?.get(idKey) ??
                (item.id != null
                  ? itemCommunities?.get(String(item.id).trim())
                  : undefined));
            const shownPageTemplate = folderish
              ? undefined
              : (itemPageTemplates?.get(idKey) ??
                (item.id != null
                  ? itemPageTemplates?.get(String(item.id).trim())
                  : undefined));
            const shownFolderCommunity = folderish
              ? (folderCommunities?.get(idKey) ??
                (item.id != null
                  ? folderCommunities?.get(String(item.id).trim())
                  : undefined))
              : undefined;
            const shownFolderLocale = folderish
              ? (folderLocales?.get(idKey) ??
                (item.id != null
                  ? folderLocales?.get(String(item.id).trim())
                  : undefined))
              : undefined;
            const shownItemWorkflow = folderish
              ? undefined
              : (itemWorkflows?.get(idKey) ??
                (item.id != null
                  ? itemWorkflows?.get(String(item.id).trim())
                  : undefined));
            const shownFolderWorkflow = folderish
              ? (folderWorkflows?.get(idKey) ??
                (item.id != null
                  ? folderWorkflows?.get(String(item.id).trim())
                  : undefined))
              : undefined;
            const shownFolderDisplayFormat = folderish
              ? (folderDisplayFormats?.get(idKey) ??
                (item.id != null
                  ? folderDisplayFormats?.get(String(item.id).trim())
                  : undefined))
              : undefined;
            const shownFolderAllowedSites = folderish
              ? (folderAllowedSites?.get(idKey) ??
                (item.id != null
                  ? folderAllowedSites?.get(String(item.id).trim())
                  : undefined))
              : undefined;
            const shownWorkflow = shownFolderWorkflow ?? shownItemWorkflow;
            const scheduleOnRow = rowScheduleDates(item);
            const scheduleLabel = [scheduleOnRow.startDate, scheduleOnRow.endDate]
              .filter((part) => part.length > 0)
              .join(" – ");
            return {
              key: idKey,
              testId: `detail-row-${idKey}`,
              className: "perc-explorer-detail-row",
              ariaRowIndex: rowIndex + 1,
              ariaSelected: selected,
              ariaDisabled: !visible,
              role: "row",
              tabIndex: visible ? (rowIndex === safeFocusIndex ? 0 : -1) : -1,
              draggable: visible,
              style: folderish && dragOverKey === item.path
                    ? {
                        ...rowStyle(selected),
                        outline: EXPLORER_DROP_HIGHLIGHT_OUTLINE,
                        outlineOffset: "-2px",
                      }
                    : rowStyle(selected),
              dataAttrs: {
                "data-item-id": idKey,
                "data-row-kind": folderish ? "folder" : "item",
                "data-item-name": itemName,
                "data-schedule-start": scheduleOnRow.startDate || undefined,
                "data-schedule-end": scheduleOnRow.endDate || undefined,
                "data-item-type": item.type ?? "",
                "data-previewable": isPreviewableItem(item) ? "true" : "false",
                "data-incremental-approved": incrementalApproved
                  ? "true"
                  : undefined,
                "data-community-id":
                  shownCommunity?.communityId ??
                  shownFolderCommunity?.communityId,
                "data-community-name":
                  shownCommunity?.communityName ??
                  shownFolderCommunity?.communityName,
                "data-page-template-id": shownPageTemplate?.templateId,
                "data-page-template-name": shownPageTemplate?.templateName,
                "data-locale": shownFolderLocale?.localeCode,
                "data-locale-name": shownFolderLocale?.localeName,
                "data-workflow-id": shownWorkflow?.workflowId,
                "data-workflow-name": shownWorkflow?.workflowName,
                "data-format-id": shownFolderDisplayFormat?.displayFormatId,
                "data-format-name":
                  shownFolderDisplayFormat?.displayFormatName,
                "data-allowed-sites": shownFolderAllowedSites?.allowedSites,
                "data-allowed-site-names":
                  shownFolderAllowedSites?.allowedSiteNames,
                "data-allowed-sites-cleared": shownFolderAllowedSites
                  ? shownFolderAllowedSites.cleared
                    ? "true"
                    : "false"
                  : undefined,
                "data-selected": selected ? "true" : undefined,
                "data-checked": isChecked ? "true" : undefined,
                "data-finder-mime": visible
                  ? finderDragMimeForItem(item)
                  : undefined,
                "data-drop-folder-path": folderish ? item.path : undefined,
              },
              onClick: () => visible && onSelectItem(item),
              onDoubleClick: () => visible && onActivateItem?.(item),
              onDragStart: (e) => {
                  if (!visible) {
                    e.preventDefault();
                    return;
                  }
                  // Multi-drag: when the dragged row is checked, drag the
                  // whole checked set (#8110); otherwise just this row.
                  const dragSources =
                    multiSelectEnabled && isChecked
                      ? visibleChildren.filter(
                          (child) =>
                            multiSelected.has(explorerDetailRowIdKey(child)) &&
                            canRead(child),
                        )
                      : [item];
                  const dragPayload = dragSources.map((source) => ({
                    id: source.id,
                    name: source.name,
                    path: source.path,
                    folderPath: source.folderPath,
                    type: source.type,
                    category: source.category,
                  }));
                  try {
                    e.dataTransfer.setData(
                      EXPLORER_ITEMS_DRAG_MIME,
                      serializeExplorerItemDrag(dragPayload),
                    );
                  } catch {
                    /* ignore */
                  }
                  // Single-item Finder MIME + text/plain stay for compat
                  // (the architecture landing-page drop reads one payload).
                  const mime = finderDragMimeForItem(item);
                  const payload = serializeFinderItemDrag({
                    id: item.id,
                    name: item.name,
                    path: item.path,
                    type: item.type,
                    category: item.category,
                  });
                  e.dataTransfer.setData(mime, payload);
                  e.dataTransfer.setData("text/plain", payload);
                  // Shared-asset placement (spec 998 T020 / #8969): a row under
                  // the CMS Assets root additionally carries the placement
                  // payload assembly regions accept on drop. Other rows and
                  // folders carry nothing extra.
                  const sharedAssetPayload = sharedAssetDragPayloadForItem(item);
                  if (sharedAssetPayload != null) {
                    try {
                      e.dataTransfer.setData(
                        SHARED_ASSET_DRAG_MIME,
                        serializeSharedAssetDrag(sharedAssetPayload),
                      );
                    } catch {
                      /* ignore */
                    }
                  }
                  e.dataTransfer.effectAllowed = "copyMove";
                },
              onDragOver: folderish && (onDropItems || onDropFiles)
                    ? (e) => {
                        e.stopPropagation();
                        if (acceptDetailDragOver(e)) {
                          setDragOverKey(item.path);
                        }
                      }
                    : undefined,
              onDragLeave: folderish
                    ? () => {
                        setDragOverKey((cur) =>
                          cur === item.path ? null : cur,
                        );
                      }
                    : undefined,
              onDrop: folderish && (onDropItems || onDropFiles)
                    ? (e) => fireDetailDrop(e, item.path, item.accessLevel)
                    : undefined,
              onContextMenu: (e) => {
                  if (!visible || !onItemContextMenu) return;
                  e.preventDefault();
                  onSelectItem(item);
                  onItemContextMenu(item, e.clientX, e.clientY);
                },
              onKeyDown: (e) => {
                  if (!visible) return;
                  // Keyboard equivalent of right-click (#6863, parent
                  // #6826): the context-menu key or Shift+F10 selects the
                  // row and opens the same item-scoped server menu
                  // pointer right-click offers. The menu anchors just
                  // below the row start since there is no pointer.
                  // Plain F10 is ignored. Handled before Enter/arrows
                  // so the menu key never falls through to navigation.
                  if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
                    e.preventDefault();
                    e.stopPropagation();
                    onSelectItem(item);
                    if (!onItemContextMenu) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    onItemContextMenu(item, rect.left + 24, rect.bottom + 4);
                    return;
                  }
                  if (e.key === "Enter") {
                    onActivateItem?.(item);
                    return;
                  }
                  // Arrow-key row navigation (#5761) plus client-page
                  // keys (#5842): move DOM focus and selection together.
                  // Arrows wrap at the ends; page keys clamp.
                  const move = detailRowMoveForKey(e.key);
                  if (!move) return;
                  e.preventDefault();
                  const next = nextDetailRowIndex(
                    visibleChildren.length,
                    rowIndex,
                    move,
                    visibleChildren.length,
                  );
                  const nextItem = visibleChildren[next];
                  if (!nextItem) return;
                  setFocusIndex(next);
                  onSelectItem(nextItem);
                  focusDetailRow(next);
                },
              cells: [
                ...(multiSelectEnabled
                  ? [
                      {
                        content: (
                          <input
                      type="checkbox"
                      data-testid={`detail-select-${idKey}`}
                      aria-label={message(EXPLORER_MSG.SELECT_ROW_LABEL)}
                      checked={Boolean(isChecked)}
                      onChange={(e) => {
                        e.stopPropagation();
                        onToggleSelectItem!(item, e.currentTarget.checked);
                      }}
                      onClick={(e) => e.stopPropagation()}
                    />
                        ),
                        style: detailTdCellStyle(compact),
                      },
                    ]
                  : []),
                {
                  content: (
                    <>
                      {folderish ? (
                    <button
                      type="button"
                      style={folderIconButtonStyle}
                      data-testid={`detail-folder-icon-${idKey}`}
                      data-kind="folder"
                      data-folder-state={folderOpen ? "open" : "closed"}
                      aria-label={message(EXPLORER_MSG.OPEN_FOLDER_LABEL)}
                      title={message(EXPLORER_MSG.OPEN_FOLDER_LABEL)}
                      disabled={!visible}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (visible) onActivateItem?.(item);
                      }}
                    >
                      {folderOpen ? <FolderOpenGlyph /> : <FolderClosedGlyph />}
                    </button>
                  ) : (
                    <span
                      style={itemIconStyle}
                      data-testid={`detail-item-icon-${idKey}`}
                      data-kind="item"
                      aria-hidden="true"
                      title={message(EXPLORER_MSG.ITEM_ICON_LABEL)}
                    >
                      <ItemGlyph />
                    </span>
                  )}
                    </>
                  ),
                  testId: `detail-cell-icon-${idKey}`,
                  style: detailIconTdCellStyle(compact),
                },
                /*
                 * Favorites star cell (#9824, parent #4530). Only bookmarkable
                 * (non-folder, id-bearing, readable) rows render the toggle;
                 * folders, id-less rows, and unreadable rows (visible ===
                 * false, aria-disabled) keep an empty cell (#9834). The
                 * button stops click and keyboard activation from bubbling
                 * into the row handlers so roving-tabindex selection/open
                 * behavior is unchanged.
                 */
                ...(onToggleRowBookmark
                  ? [
                      {
                        content: (() => {
                          if (!visible || !isBookmarkableExplorerRow(item)) {
                            return null;
                          }
                          const bookmarked = isRowBookmarked?.(item) === true;
                          const pending = isRowBookmarkPending?.(item) === true;
                          const label = message(
                            bookmarked
                              ? EXPLORER_MSG.FAVORITES_REMOVE
                              : EXPLORER_MSG.FAVORITES_ADD,
                          );
                          return (
                            <button
                              type="button"
                              data-testid={`detail-favorite-${idKey}`}
                              data-bookmarked={bookmarked ? "true" : "false"}
                              data-bookmark-pending={pending ? "true" : undefined}
                              aria-pressed={bookmarked}
                              aria-label={`${label}: ${itemName}`}
                              title={
                                pending
                                  ? message(EXPLORER_MSG.FAVORITES_UPDATING)
                                  : `${label}: ${itemName}`
                              }
                              aria-busy={pending ? true : undefined}
                              disabled={pending}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (!visible) {
                                  return;
                                }
                                onToggleRowBookmark(item);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.stopPropagation();
                                }
                              }}
                              style={favoriteButtonStyle}
                            >
                              <span aria-hidden="true">
                                {bookmarked ? "★" : "☆"}
                              </span>
                            </button>
                          );
                        })(),
                        testId: `detail-cell-favorite-${idKey}`,
                        style: detailIconTdCellStyle(compact),
                      },
                    ]
                  : []),
                ...columnsToRender.map((c) => ({
                  content: (
                    <>
                      {renderDisplayFormatCell(c, item)}
                    {c === "name" && incrementalApproved ? (
                      <span
                        data-testid={`detail-incremental-approved-${idKey}`}
                      >
                        {" "}
                        {message(EXPLORER_MSG.DETAIL_INCREMENTAL_APPROVED)}
                      </span>
                    ) : null}
                    {c === "name" && shownCommunity ? (
                      <span
                        data-testid={`detail-item-community-${idKey}`}
                        data-community-id={shownCommunity.communityId}
                        data-community-name={shownCommunity.communityName}
                      >
                        {" "}
                        {shownCommunity.communityName}
                      </span>
                    ) : null}
                    {c === "name" && shownPageTemplate ? (
                      <span
                        data-testid={`detail-page-template-${idKey}`}
                        data-page-template-id={shownPageTemplate.templateId}
                        data-page-template-name={shownPageTemplate.templateName}
                      >
                        {" "}
                        {shownPageTemplate.templateName}
                      </span>
                    ) : null}
                    {c === "name" && shownFolderCommunity ? (
                      <span
                        data-testid={`detail-folder-community-${idKey}`}
                        data-community-id={shownFolderCommunity.communityId}
                        data-community-name={shownFolderCommunity.communityName}
                      >
                        {" "}
                        {shownFolderCommunity.communityName}
                      </span>
                    ) : null}
                    {c === "name" && shownFolderLocale ? (
                      <span
                        data-testid={`detail-folder-locale-${idKey}`}
                        data-locale={shownFolderLocale.localeCode}
                        data-locale-name={shownFolderLocale.localeName}
                      >
                        {" "}
                        {shownFolderLocale.localeName}
                      </span>
                    ) : null}
                    {c === "name" && shownFolderWorkflow ? (
                      <span
                        data-testid={`detail-folder-workflow-${idKey}`}
                        data-workflow-id={shownFolderWorkflow.workflowId}
                        data-workflow-name={shownFolderWorkflow.workflowName}
                      >
                        {" "}
                        {shownFolderWorkflow.workflowName}
                      </span>
                    ) : null}
                    {c === "name" && shownFolderDisplayFormat ? (
                      <span
                        data-testid={`detail-folder-display-format-${idKey}`}
                        data-format-id={shownFolderDisplayFormat.displayFormatId}
                        data-format-name={shownFolderDisplayFormat.displayFormatName}
                      >
                        {" "}
                        {shownFolderDisplayFormat.displayFormatName}
                      </span>
                    ) : null}
                    {c === "name" && shownFolderAllowedSites ? (
                      <span
                        data-testid={`detail-folder-allowed-sites-${idKey}`}
                        data-allowed-sites={shownFolderAllowedSites.allowedSites}
                        data-allowed-site-names={shownFolderAllowedSites.allowedSiteNames}
                        data-cleared={shownFolderAllowedSites.cleared ? "true" : "false"}
                      >
                        {" "}
                        {shownFolderAllowedSites.cleared
                          ? message(EXPLORER_MSG.SET_FOLDER_ALLOWED_SITES_ALL)
                          : shownFolderAllowedSites.allowedSiteNames}
                      </span>
                    ) : null}
                    {c === "name" && shownItemWorkflow ? (
                      <span
                        data-testid={`detail-item-workflow-${idKey}`}
                        data-workflow-id={shownItemWorkflow.workflowId}
                        data-workflow-name={shownItemWorkflow.workflowName}
                      >
                        {" "}
                        {shownItemWorkflow.workflowName}
                      </span>
                    ) : null}
                    {c === "name" && scheduleLabel ? (
                      <span data-testid={`detail-schedule-dates-${idKey}`}>
                        {" "}
                        {scheduleLabel}
                      </span>
                    ) : null}
                    </>
                  ),
                  testId: `detail-cell-${c}-${idKey}`,
                  title: renderDisplayFormatCell(c, item),
                  style: columnWidths[c] != null
                        ? {
                            ...detailTdCellStyle(compact),
                            width: columnWidths[c],
                            minWidth: MIN_DETAIL_COLUMN_WIDTH,
                            maxWidth: columnWidths[c],
                          }
                        : detailTdCellStyle(compact),
                })),
              ],
            };
          })}
        />

      {visibleChildren.length === 0 && children.length > 0 ? (
        <div
          style={emptyStateStyle}
          role="status"
          data-testid="detail-filter-empty"
        >
          {message(EXPLORER_MSG.DETAIL_FILTER_EMPTY)}
        </div>
      ) : null}
      <div
        style={{
          display: "flex",
          gap: 8,
          alignItems: "center",
          padding: "6px 10px",
          borderTop: "1px solid #eee",
          background: "#fafafa",
          fontSize: "0.8rem",
          color: "#555",
        }}
        data-testid="detail-pagination"
        aria-busy={loading ? true : undefined}
      >
        <button
          type="button"
          data-testid="detail-pager-prev"
          disabled={page === 0 || loading}
          aria-disabled={pageTurnLoading ? "true" : undefined}
          onClick={goPrev}
          aria-label={message(EXPLORER_MSG.DETAIL_PAGER_PREV)}
        >
          {message(EXPLORER_MSG.DETAIL_PAGER_PREV)}
        </button>
        <span>
          {totalPages != null
            ? message(EXPLORER_MSG.DETAIL_PAGER_PAGE_OF_TOTAL)
                .replace("{page}", String(page + 1))
                .replace("{total}", String(totalPages))
            : message(EXPLORER_MSG.DETAIL_PAGER_PAGE).replace(
                "{page}",
                String(page + 1),
              )}
        </span>
        <button
          type="button"
          data-testid="detail-pager-next"
          disabled={(totalPages != null && page + 1 >= totalPages) || loading}
          aria-disabled={pageTurnLoading ? "true" : undefined}
          onClick={goNext}
          aria-label={message(EXPLORER_MSG.DETAIL_PAGER_NEXT)}
        >
          {message(EXPLORER_MSG.DETAIL_PAGER_NEXT)}
        </button>
        {totalCount != null && (
          <span style={{ marginLeft: "auto" }}>
            {message(EXPLORER_MSG.DETAIL_PAGER_TOTAL).replace(
              "{count}",
              String(totalCount),
            )}
          </span>
        )}
      </div>
    </div>
  );
}