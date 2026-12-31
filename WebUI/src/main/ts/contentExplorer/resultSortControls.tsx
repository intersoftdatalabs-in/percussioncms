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
 * Result sort / page-size controls shared by Search Results
 * ({@code SearchPanel}) and View Results ({@code ViewResultsPanel})
 * (#9713, parent #4530).
 *
 * <p>Both result surfaces send their request to the server (extended
 * search / saved-search execute / view execute), so the sort is applied
 * to the whole result set and the page size is the request's
 * {@code maxResults}. The accepted sort columns mirror the server
 * {@code sortItems} filters on the sitemanage adaptors: {@code sys_title}
 * (title / name fallback) and {@code sys_contenttypename} (type). A
 * blank column keeps the natural (engine) order and sends no sort params,
 * preserving the pre-#9713 request payloads.</p>
 */

import React from "react";
import { message } from "../i18n/message";
import { EXPLORER_MSG } from "./messages";

/** Sort direction accepted by the result execute endpoints. */
export type ResultSortDirection = "asc" | "desc";

/** Active result sort: blank column means the server's natural order. */
export interface ResultSortState {
  sortColumn: string;
  sortOrder: ResultSortDirection;
}

export const RESULT_SORT_COLUMN_TITLE = "sys_title";
export const RESULT_SORT_COLUMN_TYPE = "sys_contenttypename";

/** Sort columns offered by the shared controls (server-supported keys). */
export const RESULT_SORT_COLUMNS: ReadonlyArray<{
  value: string;
  labelKey: string;
}> = [
  { value: RESULT_SORT_COLUMN_TITLE, labelKey: EXPLORER_MSG.COL_TITLE },
  { value: RESULT_SORT_COLUMN_TYPE, labelKey: EXPLORER_MSG.COL_TYPE },
];

/** Direction options in display order. */
export const RESULT_SORT_ORDERS: ReadonlyArray<{
  value: ResultSortDirection;
  labelKey: string;
}> = [
  { value: "asc", labelKey: EXPLORER_MSG.SORT_ASCENDING },
  { value: "desc", labelKey: EXPLORER_MSG.SORT_DESCENDING },
];

/** Page-size presets offered in the selector (#9713). */
export const RESULT_PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

/**
 * Normalize a sort column onto one of the supported server keys.
 * Blank or unsupported values mean natural order (empty string).
 */
export function normalizeResultSortColumn(
  raw: string | undefined | null,
): string {
  const value = (raw ?? "").trim().toLowerCase();
  if (
    value === RESULT_SORT_COLUMN_TITLE ||
    value === "title" ||
    value === "name"
  ) {
    return RESULT_SORT_COLUMN_TITLE;
  }
  if (value === "type" || value === RESULT_SORT_COLUMN_TYPE) {
    return RESULT_SORT_COLUMN_TYPE;
  }
  return "";
}

/** Normalize a sort direction; anything other than desc is ascending. */
export function normalizeResultSortDirection(
  raw: string | undefined | null,
): ResultSortDirection {
  return (raw ?? "").trim().toLowerCase() === "desc" ? "desc" : "asc";
}

/** Normalize a page size, falling back when the value is not positive. */
export function normalizeResultPageSize(
  raw: number | undefined | null,
  fallback: number,
): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return Math.floor(raw);
  }
  return fallback;
}

/**
 * Page-size options for the selector, keeping the active value selectable
 * when a host pinned a custom {@code maxResults} (for example 10).
 */
export function resultPageSizeOptions(current: number): number[] {
  const presets: number[] = [...RESULT_PAGE_SIZE_OPTIONS];
  const value = Math.floor(current);
  if (Number.isFinite(value) && value > 0 && !presets.includes(value)) {
    presets.push(value);
    presets.sort((a, b) => a - b);
  }
  return presets;
}

export interface ResultSortControlsProps {
  sortColumn: string;
  sortOrder: ResultSortDirection;
  pageSize: number;
  onSortColumnChange?: (sortColumn: string) => void;
  onSortOrderChange?: (sortOrder: ResultSortDirection) => void;
  onPageSizeChange?: (pageSize: number) => void;
  /** True while the panel is executing; the selects stay visible but inert. */
  disabled?: boolean;
  /** {@code data-testid} prefix for the toolbar and its selects. */
  testIdPrefix: string;
  style?: React.CSSProperties;
}

/**
 * Accessible sort column / direction / page-size selects shared by the
 * Search and View results panels (#9713). Changing any select delegates to
 * the host handler, which resets the result to page 1 and re-issues the
 * last run with the new criteria.
 */
export function ResultSortControls(
  props: ResultSortControlsProps,
): React.JSX.Element {
  const {
    sortColumn,
    sortOrder,
    pageSize,
    onSortColumnChange,
    onSortOrderChange,
    onPageSizeChange,
    disabled = false,
    testIdPrefix,
    style,
  } = props;
  const sortDisabled = disabled || !onSortColumnChange;
  const orderDisabled = disabled || !onSortOrderChange;
  const sizeDisabled = disabled || !onPageSizeChange;
  const labelStyle: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    fontSize: 13,
    color: "#333",
  };
  return (
    <div
      data-testid={`${testIdPrefix}-sort-controls`}
      style={
        style ?? {
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 12,
          padding: "8px 12px 0",
        }
      }
    >
      <label style={labelStyle}>
        <span>{message(EXPLORER_MSG.SORT_BY)}</span>
        <select
          data-testid={`${testIdPrefix}-sort-column`}
          aria-label={message(EXPLORER_MSG.SORT_BY)}
          value={sortColumn}
          disabled={sortDisabled}
          onChange={(e) => onSortColumnChange?.(e.target.value)}
        >
          <option value="">{message(EXPLORER_MSG.SORT_DEFAULT)}</option>
          {RESULT_SORT_COLUMNS.map((column) => (
            <option key={column.value} value={column.value}>
              {message(column.labelKey)}
            </option>
          ))}
        </select>
      </label>
      <label style={labelStyle}>
        <span>{message(EXPLORER_MSG.SORT_DIRECTION)}</span>
        <select
          data-testid={`${testIdPrefix}-sort-order`}
          aria-label={message(EXPLORER_MSG.SORT_DIRECTION)}
          value={sortOrder}
          disabled={orderDisabled}
          onChange={(e) =>
            onSortOrderChange?.(
              normalizeResultSortDirection(e.target.value),
            )
          }
        >
          {RESULT_SORT_ORDERS.map((order) => (
            <option key={order.value} value={order.value}>
              {message(order.labelKey)}
            </option>
          ))}
        </select>
      </label>
      <label style={labelStyle}>
        <span>{message(EXPLORER_MSG.PAGE_SIZE)}</span>
        <select
          data-testid={`${testIdPrefix}-page-size`}
          aria-label={message(EXPLORER_MSG.PAGE_SIZE)}
          value={String(pageSize)}
          disabled={sizeDisabled}
          onChange={(e) =>
            onPageSizeChange?.(
              normalizeResultPageSize(Number(e.target.value), pageSize),
            )
          }
        >
          {resultPageSizeOptions(pageSize).map((size) => (
            <option key={size} value={String(size)}>
              {size}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
