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
 * Selectable result rows shared by view-execute results
 * ({@code ViewResultsPanel}) and search results ({@code SearchPanel}).
 *
 * <p>View results and search results used to render inert rows with only
 * Open / Reveal buttons (#8169, parent #4530): operators could not select
 * or multi-select result rows, right-click a {@code ContextMenu}, or run
 * {@code ActionToolbar} / bulk actions against them without revealing each
 * row into a folder first. This module closes that gap with one shared
 * list so both surfaces stay in lockstep:</p>
 *
 * <ul>
 *   <li>{@link viewSearchResultToPathItem} hydrates a
 *   {@code PSItemProperties} row into the {@code PSPathItem} shape the
 *   shell selection state owns (id, name/title, type, folder path, and
 *   display properties for menu eligibility — the item {@code path} stays
 *   empty and is never fabricated from the parent folder, so path-based
 *   actions cannot target the wrong row).</li>
 *   <li>{@link SelectableResultRows} renders single-select (row click),
 *   checkbox multi-select, right-click / keyboard context-menu open, and
 *   a polite live-region selection count over any
 *   {@code PSItemProperties[]} rows. The host ({@code ContentExplorerShell})
 *   wires the standard {@code handleSelectItem} /
 *   {@code handleToggleSelectItem} / {@code handleItemContextMenu} callbacks
 *   so the toolbar, context menu, and bulk dispatch execute against view
 *   and search rows exactly like folder-list rows.</li>
 * </ul>
 */

import React, { useRef } from "react";
import type { PSItemProperties, PSPathItem } from "../api/contentExplorer/types";
import { message } from "../i18n/message";
import { buildDetailCsv, downloadResultCsv } from "./detailCsvExport";
import { firstNonBlank } from "./firstNonBlank";
import { EXPLORER_MSG } from "./messages";
import { explorerMultiSelectKey } from "./selection";

/**
 * Hydrate a view-execute / search result row into shell selection state.
 *
 * <p>The row carries the parent folder ({@code folderPath}), not the
 * item's own finder path — and the item path must not be fabricated from
 * it. Storing the parent folder as {@code PSPathItem.path} would hand
 * path-based shell actions (delete / rename / move / copy, the properties
 * panel) the wrong target, so {@code path} stays empty: selection,
 * multi-select keys, menus, and open all resolve through the row id
 * (with {@code folderPath} kept for reveal and menu metadata).</p>
 */
export function viewSearchResultToPathItem(
  result: PSItemProperties,
): PSPathItem {
  const id = result.id != null ? String(result.id) : undefined;
  const name = firstNonBlank(result.name, result.title, id) ?? "";
  return {
    id,
    name,
    title: result.title ?? result.name,
    path: "",
    type: result.type,
    folderPath: result.folderPath,
    displayProperties: result.displayProperties,
  };
}

export interface SelectableResultRowsProps {
  rows: PSItemProperties[];
  /** Accessible list label (the view label or search query). */
  label: string;
  /** {@code data-testid} for the list, rows, and per-row controls. */
  listTestId: string;
  rowTestId: string;
  selectTestIdPrefix: string;
  openTestIdPrefix: string;
  revealTestIdPrefix: string;
  /** {@code data-testid} for the polite selection-count live region. */
  statusTestId: string;
  /** Meta-line (folder path / type) text color; views and search differ. */
  metaColor?: string;
  /**
   * Optional list element ref (search passes its results-region focus
   * target so a saved-search execute can move focus to the rows).
   */
  listRef?: React.RefObject<HTMLUListElement | null>;
  /** List container style override (search keeps its flush padding). */
  listStyle?: React.CSSProperties;
  /** Active (single-selected) item id from shell selection state. */
  selectedItemId?: string | null;
  /** Checked multi-select keys from shell selection state. */
  selectedItemIds?: ReadonlySet<string>;
  onSelectItem?: (item: PSPathItem) => void;
  onToggleSelectItem?: (item: PSPathItem, next: boolean) => void;
  onItemContextMenu?: (
    item: PSPathItem,
    clientX: number,
    clientY: number,
  ) => void;
  onOpen?: (result: PSItemProperties) => void;
  onReveal?: (result: PSItemProperties) => void;
}

/**
 * Selection count text for the polite live region (same i18n keys as the
 * Explorer menu-bar multi-select count).
 */
export function selectableRowsStatusText(selectedCount: number): string {
  return selectedCount === 1
    ? message(EXPLORER_MSG.SELECTED_COUNT_SINGULAR)
    : message(EXPLORER_MSG.SELECTED_COUNT_PLURAL).replace(
        "{count}",
        String(selectedCount),
      );
}

/**
 * Localized CSV headers for search / view result exports (#9667). Uses
 * the same column message keys as the detail list (plus the existing
 * {@code perc.ui.explorer@Folder} key for the parent folder column).
 */
export function resultRowsCsvHeaders(): string[] {
  return [
    message(EXPLORER_MSG.COL_TITLE),
    message(EXPLORER_MSG.COL_NAME),
    message(EXPLORER_MSG.COL_TYPE),
    message(EXPLORER_MSG.COL_FOLDER),
  ];
}

/**
 * Build the CSV document for search / view result rows (#9667) through
 * the shared detail-list builder, so RFC 4180 quoting and formula
 * injection neutralization ({@code util/csvFormula}) stay identical to
 * the detail-list export. Pure so Vitest can drive it without rendering.
 */
export function buildResultRowsCsv(
  rows: ReadonlyArray<PSItemProperties>,
): string {
  return buildDetailCsv(
    resultRowsCsvHeaders(),
    rows.map((row) => [
      row.title ?? "",
      row.name ?? "",
      row.type ?? "",
      row.folderPath ?? "",
    ]),
  );
}

export interface ResultCsvExportButtonProps {
  /** Result rows currently on screen (the loaded page). */
  rows: ReadonlyArray<PSItemProperties>;
  /** True while loading, in addition to the zero-row disabled state. */
  disabled?: boolean;
  /** {@code data-testid} for the button (toolbar gets {@code -toolbar}). */
  testId: string;
  /** Stable filename stem (for example {@code search-results}). */
  fileStem: string;
  style?: React.CSSProperties;
}

/**
 * Export-current-results CSV button shared by Search and View results
 * (#9667). Disabled while loading or when zero rows are loaded; builds
 * the downloaded file client-side from the already-loaded rows (zero new
 * REST traffic) using {@link buildResultRowsCsv}.
 */
export function ResultCsvExportButton(
  props: ResultCsvExportButtonProps,
): React.JSX.Element {
  const { rows, disabled = false, testId, fileStem, style } = props;
  const isDisabled = disabled || rows.length === 0;
  return (
    <div
      data-testid={`${testId}-toolbar`}
      style={style ?? { display: "flex", gap: 8, marginTop: 8 }}
    >
      <button
        type="button"
        data-testid={testId}
        aria-label={message(EXPLORER_MSG.DETAIL_EXPORT_CSV)}
        title={message(EXPLORER_MSG.DETAIL_EXPORT_CSV)}
        disabled={isDisabled}
        onClick={() => {
          if (isDisabled) {
            return;
          }
          downloadResultCsv(buildResultRowsCsv(rows), fileStem);
        }}
      >
        {message(EXPLORER_MSG.DETAIL_EXPORT_CSV)}
      </button>
    </div>
  );
}

export function SelectableResultRows(
  props: SelectableResultRowsProps,
): React.JSX.Element {
  const {
    rows,
    label,
    listTestId,
    rowTestId,
    selectTestIdPrefix,
    openTestIdPrefix,
    revealTestIdPrefix,
    statusTestId,
    selectedItemId,
    selectedItemIds,
    onSelectItem,
    onToggleSelectItem,
    onItemContextMenu,
    onOpen,
    onReveal,
  } = props;
  const metaColor = props.metaColor ?? "#595959";
  const listRef = props.listRef;
  const listStyle: React.CSSProperties = props.listStyle ?? {
    listStyle: "none",
    padding: "8px 12px",
    margin: 0,
  };
  const rowRefs = useRef<Array<HTMLLIElement | null>>([]);
  if (rowRefs.current.length > rows.length) {
    // Rows shrank (page turn to a short last page, re-run with fewer
    // hits): drop stale slots so End / wrap-around never land on null.
    rowRefs.current.length = rows.length;
  }
  const multiSelectEnabled = onToggleSelectItem != null;
  const checkedKeys = selectedItemIds ?? new Set<string>();
  const selectedCount = multiSelectEnabled ? checkedKeys.size : 0;
  const rowItems = rows.map((r) => viewSearchResultToPathItem(r));
  const visibleKeys = rowItems
    .map((item) => explorerMultiSelectKey(item))
    .filter((key): key is string => key != null);
  const checkedVisibleCount = visibleKeys.filter((key) =>
    checkedKeys.has(key),
  ).length;
  const allVisibleChecked =
    multiSelectEnabled &&
    visibleKeys.length > 0 &&
    checkedVisibleCount === visibleKeys.length;
  const someVisibleChecked = multiSelectEnabled && checkedVisibleCount > 0;
  const selectAllLabel = message(
    allVisibleChecked
      ? EXPLORER_MSG.SELECT_ALL_CLEAR_LABEL
      : EXPLORER_MSG.SELECT_ALL_LABEL,
  );

  function focusRow(index: number): void {
    const total = rows.length;
    if (total === 0) return;
    const next = ((index % total) + total) % total;
    rowRefs.current[next]?.focus();
  }

  function openMenuFor(item: PSPathItem, anchor: HTMLElement | null): void {
    if (!onItemContextMenu || !anchor) return;
    const rect = anchor.getBoundingClientRect();
    onItemContextMenu(item, rect.left + 24, rect.bottom + 4);
  }

  return (
    <>
      {multiSelectEnabled ? (
        <div
          data-testid={`${selectTestIdPrefix}all-toolbar`}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "4px 12px 0",
          }}
        >
          <input
            type="checkbox"
            data-testid={`${selectTestIdPrefix}all`}
            aria-label={selectAllLabel}
            title={selectAllLabel}
            checked={allVisibleChecked}
            ref={(el) => {
              if (el) {
                el.indeterminate = someVisibleChecked && !allVisibleChecked;
              }
            }}
            disabled={visibleKeys.length === 0 || !onToggleSelectItem}
            onChange={(e) => {
              const next = e.currentTarget.checked;
              rows.forEach((_r, idx) => {
                const item = rowItems[idx]!;
                const key = explorerMultiSelectKey(item);
                if (key == null) return;
                const isOn = checkedKeys.has(key);
                if (isOn !== next) onToggleSelectItem?.(item, next);
              });
            }}
          />
          <span style={{ fontSize: 13, color: "#595959" }}>
            {selectAllLabel}
          </span>
        </div>
      ) : null}
      <ul
        ref={listRef}
        tabIndex={-1}
        data-testid={listTestId}
        style={listStyle}
        aria-label={label}
      >
        {rows.map((r, idx) => {
          const item = rowItems[idx]!;
          const key = explorerMultiSelectKey(item);
          const isActive =
            selectedItemId != null &&
            item.id != null &&
            String(item.id) === String(selectedItemId);
          const isChecked = key != null && checkedKeys.has(key);
          const rowKey = `${r.id ?? r.title ?? "row"}-${idx}`;
          return (
            <li
              key={rowKey}
              ref={(el) => {
                rowRefs.current[idx] = el;
              }}
              data-testid={rowTestId}
              data-item-type={r.type ?? ""}
              data-selected-item={isActive ? "true" : undefined}
              data-checked-item={isChecked ? "true" : undefined}
              aria-current={isActive ? "true" : undefined}
              tabIndex={0}
              style={{
                display: "flex",
                gap: 8,
                alignItems: "center",
                borderBottom: "1px solid #eee",
                padding: "4px 0",
              }}
              onClick={() => onSelectItem?.(item)}
              onContextMenu={(e) => {
                if (!onItemContextMenu) return;
                e.preventDefault();
                onSelectItem?.(item);
                onItemContextMenu(item, e.clientX, e.clientY);
              }}
              onKeyDown={(e) => {
                // Keyboard equivalent of right-click (#8169): the
                // context-menu key or Shift+F10 selects the row and opens
                // the same item-scoped server menu pointer right-click
                // offers, anchored just below the row start.
                if (
                  e.key === "ContextMenu" ||
                  (e.key === "F10" && e.shiftKey)
                ) {
                  // No menu host, no keyboard menu (same as right-click).
                  if (!onItemContextMenu) return;
                  e.preventDefault();
                  e.stopPropagation();
                  onSelectItem?.(item);
                  openMenuFor(item, e.currentTarget);
                  return;
                }
                if (e.key === "Enter") {
                  // Row-level Enter opens the item — but only when the
                  // row itself has focus. The Open / Reveal buttons and
                  // the checkbox fire their own click on Enter; without
                  // this guard a single keypress would open twice (or
                  // open plus reveal / toggle).
                  if (e.target !== e.currentTarget) return;
                  onOpen?.(r);
                  return;
                }
                // Arrow/Home/End navigation moves DOM focus between rows
                // (wrapping at the ends, like the detail list).
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  focusRow(idx + 1);
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  focusRow(idx - 1);
                  return;
                }
                if (e.key === "Home") {
                  e.preventDefault();
                  focusRow(0);
                  return;
                }
                if (e.key === "End") {
                  e.preventDefault();
                  focusRow(rows.length - 1);
                }
              }}
            >
              {multiSelectEnabled ? (
                <input
                  type="checkbox"
                  data-testid={`${selectTestIdPrefix}${r.id ?? idx}`}
                  aria-label={message(EXPLORER_MSG.SELECT_ROW_LABEL)}
                  checked={Boolean(isChecked)}
                  disabled={key == null || !onToggleSelectItem}
                  onChange={(e) => {
                    e.stopPropagation();
                    onToggleSelectItem?.(item, e.currentTarget.checked);
                  }}
                  onClick={(e) => e.stopPropagation()}
                />
              ) : null}
              <span style={{ flex: 1 }} data-mkd-lang-ignore="1">
                <strong>{r.title ?? r.name ?? r.id}</strong>
                <small style={{ marginLeft: 6, color: metaColor }}>
                  {r.folderPath ?? r.type}
                </small>
              </span>
              <button
                type="button"
                data-testid={`${openTestIdPrefix}${r.id ?? idx}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen?.(r);
                }}
                disabled={!onOpen}
              >
                {message(EXPLORER_MSG.SEARCH_OPEN)}
              </button>
              <button
                type="button"
                data-testid={`${revealTestIdPrefix}${r.id ?? idx}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onReveal?.(r);
                }}
                disabled={!onReveal}
              >
                {message(EXPLORER_MSG.SEARCH_REVEAL)}
              </button>
            </li>
          );
        })}
      </ul>
      {selectedCount > 0 ? (
        <p
          role="status"
          aria-live="polite"
          data-testid={statusTestId}
          style={{ padding: "4px 12px", margin: 0, color: "#595959" }}
        >
          {selectableRowsStatusText(selectedCount)}
        </p>
      ) : null}
    </>
  );
}
