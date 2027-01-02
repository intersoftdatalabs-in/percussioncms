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

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { ConfigurationCatalogEntry } from "../../api/configcatalog";
import { message } from "../../i18n/message";
import {
  SimpleCatalogTable,
  type SimpleCatalogColumn,
  type SimpleCatalogRow,
} from "../../components/CatalogTable";
import { ADMIN_MSG } from "../messages";
import {
  CATALOG_DEFAULT_PAGE_SIZE,
  CATALOG_PAGE_SIZE_OPTIONS,
  buttonStyle,
  displayValue,
  pendingRestartDetail,
  sortCatalogEntries,
  tdStyle,
  thStyle,
  visibilityLabel,
  yesNo,
  type CatalogPageSize,
  type CatalogSortColumn,
  type CatalogSortDirection,
} from "./configurationCatalogShared";

export interface CatalogEntriesTableProps {
  entries: ConfigurationCatalogEntry[];
  detailLoading: boolean;
  /** Disables row inspection while a bulk-reset apply is in flight (#9655 write lock). */
  inspectDisabled?: boolean;
  selectedKeys?: ReadonlySet<string>;
  onToggleSelect?: (key: string, checked: boolean) => void;
  onToggleSelectAll?: (keys: string[], checked: boolean) => void;
  /**
   * Role-aware read-only mode (#9653): true when facets report {@code canEdit=false}
   * (Designer callers). Bulk-reset selection is disabled entirely in that mode (#9655);
   * inspecting rows stays available.
   */
  readOnly?: boolean;
  onInspect: (key: string, trigger: HTMLButtonElement) => void;
  /**
   * Composite of the section's active browse filters/search (#9654). Changing it resets
   * pagination to page 1; sorting and page size are local table state and survive reloads.
   */
  filterResetKey?: string;
}

/** Bulk reset applies only to modified, writable entries (#9655). */
function isBulkResettable(entry: ConfigurationCatalogEntry): boolean {
  return Boolean(entry.key) && entry.modifiedFromDefault === true && entry.readOnly !== true;
}

const sortButtonStyle: React.CSSProperties = {
  background: "none",
  border: "none",
  padding: 0,
  margin: 0,
  font: "inherit",
  color: "inherit",
  textAlign: "left",
  cursor: "pointer",
};

/**
 * Browse table for the Configuration Catalog (#9029): selection checkboxes for modified
 * writable rows (bulk reset, #9655) plus key/current/category/source/type/visibility/
 * restart/modified columns, with the row's inspect button as the keyboard-operable
 * detail trigger. Extracted from ConfigurationCatalogSection.tsx (#9562).
 *
 * Client-side sorting and pagination (#9654): sortable headers (key, category, source file,
 * type, visibility, restart-required, modified) carry `aria-sort` on the `<th>` and toggle
 * ascending/descending; the footer pages the filtered rows at 25/50/100/All with a localized
 * "Showing X–Y of Z entries" summary. Both operate only on the entries the parent already
 * fetched, so the `GET /rest/configcatalog` array contract is unchanged. A new
 * {@link CatalogEntriesTableProps.filterResetKey} (any filter/search change) resets to page 1.
 */
export function CatalogEntriesTable({
  entries,
  detailLoading,
  inspectDisabled,
  selectedKeys,
  onToggleSelect,
  onToggleSelectAll,
  readOnly = false,
  onInspect,
  filterResetKey,
}: CatalogEntriesTableProps): React.ReactElement {
  const [sortColumn, setSortColumn] = useState<CatalogSortColumn | null>(null);
  const [sortDirection, setSortDirection] = useState<CatalogSortDirection>("ascending");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<CatalogPageSize>(CATALOG_DEFAULT_PAGE_SIZE);

  // Any filter/search change restarts pagination at page 1 (#9654).
  useEffect(() => {
    setPage(1);
  }, [filterResetKey]);

  const toggleSort = useCallback(
    (column: CatalogSortColumn) => {
      if (column === sortColumn) {
        setSortDirection((prev) => (prev === "ascending" ? "descending" : "ascending"));
      } else {
        setSortColumn(column);
        setSortDirection("ascending");
      }
    },
    [sortColumn],
  );

  const sortedEntries = useMemo(
    () => sortCatalogEntries(entries, sortColumn, sortDirection),
    [entries, sortColumn, sortDirection],
  );

  const total = sortedEntries.length;
  const effectivePageSize = pageSize === "all" ? Math.max(total, 1) : pageSize;
  const totalPages = Math.max(1, Math.ceil(total / effectivePageSize));
  // Clamp instead of effect-syncing: a reload (or a write removing a row) can shrink the
  // list below the current page, and the rendered page must stay in bounds.
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * effectivePageSize;
  const pageEntries = sortedEntries.slice(pageStart, pageStart + effectivePageSize);
  const showingFrom = total === 0 ? 0 : pageStart + 1;
  const showingTo = pageStart + pageEntries.length;

  // Bulk-reset selection (#9655) is page-scoped: select-all toggles only the resettable
  // rows on the currently rendered page, so pagination (#9654) never silently selects
  // rows on another page. Read-only mode (#9653) disables selection outright.
  const selected = selectedKeys ?? new Set<string>();
  const pageResettableKeys = readOnly
    ? []
    : pageEntries.filter(isBulkResettable).map((entry) => entry.key as string);
  const allSelected =
    pageResettableKeys.length > 0 && pageResettableKeys.every((key) => selected.has(key));
  const someSelected = pageResettableKeys.some((key) => selected.has(key));

  const sortableColumn = useCallback(
    (column: CatalogSortColumn, label: string): SimpleCatalogColumn => {
      const active = sortColumn === column;
      const ariaSort = active ? sortDirection : "none";
      return {
        label: (
          <button
            type="button"
            data-testid={`config-sort-${column}`}
            style={sortButtonStyle}
            onClick={() => toggleSort(column)}
          >
            {label}{" "}
            <span aria-hidden="true">
              {active ? (sortDirection === "ascending" ? "↑" : "↓") : "↕"}
            </span>
          </button>
        ),
        style: thStyle,
        testId: `config-col-${column}`,
        ariaSort,
        scope: "col",
      };
    },
    [sortColumn, sortDirection, toggleSort],
  );

  const handlePageSizeChange = useCallback((value: string) => {
    const next = CATALOG_PAGE_SIZE_OPTIONS.find((option) => String(option) === value);
    if (next) {
      setPageSize(next);
      setPage(1);
    }
  }, []);

  return (
    <>
      <SimpleCatalogTable
        tableTestId="config-catalog-table"
        rowTestId="config-row"
        columns={[
          {
            label: (
              <input
                type="checkbox"
                data-testid="config-select-all"
                aria-label={message(ADMIN_MSG.CONFIG_BULK_SELECT_ALL)}
                checked={allSelected}
                disabled={readOnly || pageResettableKeys.length === 0}
                ref={(el) => {
                  if (el) {
                    el.indeterminate = someSelected && !allSelected;
                  }
                }}
                onChange={(e) => onToggleSelectAll?.(pageResettableKeys, e.target.checked)}
              />
            ),
            testId: "config-select-all-header",
            ariaLabel: message(ADMIN_MSG.CONFIG_BULK_SELECT_ALL),
            style: thStyle,
            scope: "col",
          },
          sortableColumn("key", message(ADMIN_MSG.CONFIG_COL_KEY)),
          { label: message(ADMIN_MSG.CONFIG_COL_CURRENT), style: thStyle },
          sortableColumn("category", message(ADMIN_MSG.CONFIG_COL_CATEGORY2)),
          sortableColumn("sourceFile", message(ADMIN_MSG.CONFIG_COL_SOURCE)),
          sortableColumn("dataType", message(ADMIN_MSG.CONFIG_COL_TYPE)),
          sortableColumn("visibility", message(ADMIN_MSG.CONFIG_COL_VISIBILITY)),
          sortableColumn("restartRequired", message(ADMIN_MSG.CONFIG_COL_RESTART)),
          sortableColumn("modifiedFromDefault", message(ADMIN_MSG.CONFIG_COL_MODIFIED)),
        ]}
        rows={pageEntries.map((entry, index): SimpleCatalogRow => {
          const key = entry.key ?? "";
          const selectable = !readOnly && isBulkResettable(entry);
          return {
            key: `${key}-${pageStart + index}`,
            testId: `config-row-${key}`,
            cells: [
              {
                style: tdStyle,
                content: (
                  <input
                    type="checkbox"
                    data-testid={`config-select-${key}`}
                    aria-label={message(ADMIN_MSG.CONFIG_BULK_SELECT_KEY, [key])}
                    checked={selectable && selected.has(key)}
                    disabled={!selectable}
                    onChange={(e) => onToggleSelect?.(key, e.target.checked)}
                  />
                ),
              },
              {
                style: tdStyle,
                content: (
                  <>
                    <button
                      type="button"
                      data-testid={`config-inspect-${key}`}
                      aria-label={message(ADMIN_MSG.CONFIG_INSPECT, [key])}
                      style={{
                        background: "none",
                        border: "none",
                        padding: 0,
                        color: "#0284c7",
                        cursor: "pointer",
                        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                        fontSize: 13,
                        textAlign: "left",
                      }}
                      onClick={(e) => onInspect(key, e.currentTarget)}
                      disabled={detailLoading || inspectDisabled}
                    >
                      {key}
                    </button>
                    {entry.displayName && (
                      <div style={{ color: "#64748b", fontSize: 12 }}>{entry.displayName}</div>
                    )}
                    {entry.readOnly && (
                      <span
                        data-testid={`config-readonly-${key}`}
                        style={{
                          display: "inline-block",
                          marginTop: 2,
                          padding: "1px 8px",
                          borderRadius: 999,
                          border: "1px solid #cbd5e1",
                          background: "#f1f5f9",
                          color: "#475569",
                          fontSize: 11,
                          fontWeight: 600,
                        }}
                      >
                        {message(ADMIN_MSG.CONFIG_READ_ONLY)}
                      </span>
                    )}
                    {/* Live in-memory vs on-disk drift badge (#9838): the running value
                        differs from the value currently written in server.properties. */}
                    {entry.inMemoryDrift === true && (
                      <span
                        data-testid={`config-drift-badge-${key}`}
                        title={message(ADMIN_MSG.CONFIG_DRIFT_BADGE_HINT)}
                        style={{
                          display: "inline-block",
                          marginTop: 2,
                          marginLeft: 4,
                          padding: "1px 8px",
                          borderRadius: 999,
                          border: "1px solid #fca5a5",
                          background: "#fef2f2",
                          color: "#b91c1c",
                          fontSize: 11,
                          fontWeight: 600,
                        }}
                      >
                        {message(ADMIN_MSG.CONFIG_DRIFT_BADGE)}
                      </span>
                    )}
                  </>
                ),
              },
              {
                style: tdStyle,
                testId: `config-current-${key}`,
                content: displayValue(entry, entry.currentValue ?? entry.defaultValue),
              },
              { style: tdStyle, content: entry.category ?? "" },
              { style: tdStyle, content: entry.sourceFile ?? "" },
              { style: tdStyle, content: entry.dataType ?? "" },
              {
                style: tdStyle,
                content: (
                  <>
                    <span
                      data-testid={`config-visibility-${key}`}
                      style={{
                        display: "inline-block",
                        padding: "1px 8px",
                        borderRadius: 999,
                        border: "1px solid #cbd5e1",
                        background: entry.visibility === "ADMIN" ? "#fef3c7" : "#e0f2fe",
                        color: "#334155",
                        fontSize: 12,
                        fontWeight: 600,
                      }}
                    >
                      {visibilityLabel(entry.visibility)}
                    </span>
                  </>
                ),
              },
              {
                style: tdStyle,
                content: (
                  <>
                    <span data-testid={`config-restart-${key}`}>
                      {entry.restartRequired
                        ? message(ADMIN_MSG.CONFIG_RESTART_REQUIRED)
                        : message(ADMIN_MSG.CONFIG_RESTART_NOT_REQUIRED)}
                    </span>
                    {entry.pendingRestart && (
                      <span
                        data-testid={`config-pending-${key}`}
                        style={{ display: "block", color: "#92400e", fontWeight: 600 }}
                      >
                        {message(ADMIN_MSG.CONFIG_PENDING_RESTART)}
                        {pendingRestartDetail(entry) && (
                          <span
                            data-testid={`config-pending-detail-${key}`}
                            style={{ display: "block", fontWeight: 400, fontSize: 12 }}
                          >
                            {pendingRestartDetail(entry)}
                          </span>
                        )}
                      </span>
                    )}
                    {!entry.restartRequired && (
                      <span style={{ display: "block", color: "#64748b", fontSize: 12 }}>
                        {message(ADMIN_MSG.CONFIG_LIVE_RELOAD)}
                      </span>
                    )}
                  </>
                ),
              },
              { style: tdStyle, content: yesNo(entry.modifiedFromDefault) },
            ],
          };
        })}
      />
      <div
        data-testid="config-catalog-pagination"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
          marginTop: 8,
        }}
      >
        <span data-testid="config-page-summary" role="status">
          {message(ADMIN_MSG.CONFIG_PAGE_SUMMARY, [showingFrom, showingTo, total])}
        </span>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          {message(ADMIN_MSG.CONFIG_PAGE_SIZE_LABEL)}
          <select
            data-testid="config-page-size"
            aria-label={message(ADMIN_MSG.CONFIG_PAGE_SIZE_LABEL)}
            style={{
              padding: "6px 10px",
              border: "1px solid #cbd5e1",
              borderRadius: 6,
              fontSize: 13,
            }}
            value={String(pageSize)}
            onChange={(e) => handlePageSizeChange(e.target.value)}
          >
            {CATALOG_PAGE_SIZE_OPTIONS.map((option) => (
              <option key={String(option)} value={String(option)}>
                {option === "all" ? message(ADMIN_MSG.CONFIG_ACCESS_ALL) : option}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          data-testid="config-page-prev"
          style={buttonStyle}
          disabled={currentPage <= 1}
          onClick={() => setPage(Math.max(1, currentPage - 1))}
        >
          {message(ADMIN_MSG.CONFIG_AUDIT_PREV)}
        </button>
        <span data-testid="config-page-info">
          {currentPage} / {totalPages}
        </span>
        <button
          type="button"
          data-testid="config-page-next"
          style={buttonStyle}
          disabled={currentPage >= totalPages}
          onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
        >
          {message(ADMIN_MSG.CONFIG_AUDIT_NEXT)}
        </button>
      </div>
    </>
  );
}
