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

import React from "react";
import { catalogColors, tableHeaderRow, tableRow } from "../developer/catalogStyles";

export function CatalogHint({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <p style={{ color: catalogColors.muted, marginBottom: "12px", fontSize: "0.9rem" }}>{children}</p>
  );
}

export function CatalogStatus({
  testId,
  children,
  error,
}: {
  testId: string;
  children: React.ReactNode;
  error?: boolean;
}): React.ReactElement {
  return (
    <div
      data-testid={testId}
      role={error ? "alert" : undefined}
      style={{ padding: "0.5rem 0", color: error ? catalogColors.error : undefined }}
    >
      {children}
    </div>
  );
}

/** Header cell for {@link SimpleCatalogTable} (plain string or rich cell). */
export type SimpleCatalogColumn = {
  label: React.ReactNode;
  /** Optional stable React key; defaults to the column index. */
  key?: string;
  /** Optional `data-testid` on the `<th>`. */
  testId?: string;
  /** Optional `title` tooltip text on the `<th>`. */
  title?: string;
  /** Optional `aria-label` on the `<th>` (e.g. select-all / icon columns). */
  ariaLabel?: string;
  /** Optional `aria-sort` on the `<th>` (sortable Explorer headers). */
  ariaSort?: "ascending" | "descending" | "none" | "other";
  /** Optional `scope` on the `<th>` (preserves legacy `scope="col"` headers). */
  scope?: "col" | "row" | "colgroup" | "rowgroup";
  /**
   * Optional `data-*` attributes on the `<th>` (e.g. `data-acl-permission`).
   * Keys that do not start with `data-` are ignored; `data-testid` uses `testId`.
   */
  dataAttrs?: Record<string, string | null | undefined>;
  /** Extra header-cell style merged after the default cell padding. */
  style?: React.CSSProperties;
  colSpan?: number;
  rowSpan?: number;
};

/** One header row for grouped headers (e.g. layered ACL Design/Runtime). */
export type SimpleCatalogHeaderRow = {
  testId?: string;
  dataAttrs?: Record<string, string | null | undefined>;
  style?: React.CSSProperties;
  cells: Array<string | SimpleCatalogColumn>;
};

/**
 * Rich body cell for {@link SimpleCatalogTable}: render `content` inside a
 * `<td>` carrying the spec's own test id / title / style (preserves legacy
 * per-cell identity such as `audit-date-${i}` or `detail-cell-name-${id}`).
 * Plain `ReactNode` cells use the default padded `<td>` with no test id.
 */
export type SimpleCatalogCellSpec = {
  content: React.ReactNode;
  /** Optional `data-testid` on the `<td>`. */
  testId?: string;
  /** Optional `title` on the `<td>`. */
  title?: string;
  /** Optional `aria-label` on the `<td>`. */
  ariaLabel?: string;
  /** Optional `colSpan` on the `<td>` (empty-state / expanded-detail rows, #8731). */
  colSpan?: number;
  /** Optional `rowSpan` on the `<td>`. */
  rowSpan?: number;
  /** Optional `className` on the `<td>` (e.g. CSS-module empty-state styling). */
  className?: string;
  /**
   * Render as a row-header `<th>` instead of a `<td>` (e.g. Assembly
   * compare field rows, #8732). Pair with `scope="row"` to preserve the
   * legacy AT header semantics.
   */
  header?: boolean;
  /** Optional `scope` on a header cell (`header: true`). */
  scope?: "col" | "row" | "colgroup" | "rowgroup";
  /** Extra cell style merged after the default cell padding. */
  style?: React.CSSProperties;
  /** Optional `data-*` attributes on the `<td>` (`data-testid` uses `testId`). */
  dataAttrs?: Record<string, string | null | undefined>;
};

/** One body cell: plain node (default chrome) or a {@link SimpleCatalogCellSpec}. */
export type SimpleCatalogCell = React.ReactNode | SimpleCatalogCellSpec;

function isCellSpec(cell: SimpleCatalogCell): cell is SimpleCatalogCellSpec {
  return (
    cell != null &&
    typeof cell === "object" &&
    !Array.isArray(cell) &&
    !React.isValidElement(cell) &&
    "content" in cell
  );
}

/** One data row for {@link SimpleCatalogTable}. */
export type SimpleCatalogRow = {
  key: string;
  cells: SimpleCatalogCell[];
  /**
   * Explicit row `data-testid`. When omitted the row uses the indexed
   * contract `${rowTestId}-${index}`. Use this to preserve legacy identity
   * testids (e.g. `developer-prefs-acl-row-${clientKey}` or a shared
   * `developer-ct-field-row`). Pass `null` to render no `data-testid`
   * attribute at all (legacy rows that never had one, e.g. empty-state
   * rows — #8731; indexed ids would pollute prefix-count selectors).
   */
  testId?: string | null;
  /** When set, row is clickable (pointer cursor + keyboard + onClick). */
  onClick?: () => void;
  /** Optional double-click handler (e.g. insert-on-double-click dialogs). */
  onDoubleClick?: () => void;
  /**
   * Custom row keyboard handler. When set it *replaces* the default
   * Enter/Space activation for clickable rows (e.g. Explorer arrow-key
   * navigation, where Enter activates and arrows move selection).
   */
  onKeyDown?: React.KeyboardEventHandler<HTMLTableRowElement>;
  /** Optional `aria-selected` state on the `<tr>`. */
  ariaSelected?: boolean;
  /** Optional `aria-rowindex` on the `<tr>` (virtual/grid Explorer lists). */
  ariaRowIndex?: number;
  /** Optional `aria-disabled` state on the `<tr>`. */
  ariaDisabled?: boolean;
  /**
   * Explicit `role` on the `<tr>`. Defaults to `"button"` for clickable
   * rows and `undefined` otherwise; pass `"row"` for grid semantics.
   */
  role?: string;
  /** Explicit `tabIndex` on the `<tr>` (overrides the clickable default). */
  tabIndex?: number;
  /**
   * Optional row ref callback (e.g. diff-navigation focus targets that call
   * `row.focus()` on a `tabIndex={-1}` row). Mirrors the legacy per-row
   * `ref` callback contract migrated from raw tables (#9374).
   */
  rowRef?: (row: HTMLTableRowElement | null) => void;
  /** Optional `className` on the `<tr>`. */
  className?: string;
  /** Optional HTML5 drag handlers on the `<tr>` (Explorer row drag/drop). */
  draggable?: boolean;
  onDragStart?: React.DragEventHandler<HTMLTableRowElement>;
  onDragOver?: React.DragEventHandler<HTMLTableRowElement>;
  onDragLeave?: React.DragEventHandler<HTMLTableRowElement>;
  onDrop?: React.DragEventHandler<HTMLTableRowElement>;
  /** Optional context-menu handler on the `<tr>` (Explorer item menus). */
  onContextMenu?: React.MouseEventHandler<HTMLTableRowElement>;
  /** Extra row style merged after shared `tableRow` chrome (e.g. selected fill). */
  style?: React.CSSProperties;
  /**
   * Optional `data-*` attributes on the `<tr>` for exact catalog identity
   * (e.g. `data-df-name="By_Author"`). Keys that do not start with `data-` are ignored.
   * `data-testid` is reserved for the row test id contract and is never copied.
   */
  dataAttrs?: Record<string, string | null | undefined>;
};

function normalizeColumn(column: string | SimpleCatalogColumn): SimpleCatalogColumn {
  return typeof column === "string" ? { label: column } : column;
}

function renderHeaderCells(
  cells: Array<string | SimpleCatalogColumn>,
  rowIndex: number,
): React.ReactNode[] {
  return cells.map((raw, i) => {
    const col = normalizeColumn(raw);
    const key = `${col.key ?? col.testId ?? "col"}-${rowIndex}-${i}`;
    return (
      <th
        key={key}
        data-testid={col.testId}
        title={col.title}
        aria-label={col.ariaLabel}
        aria-sort={col.ariaSort}
        scope={col.scope}
        {...rowDataProps(col.dataAttrs)}
        colSpan={col.colSpan}
        rowSpan={col.rowSpan}
        style={{
          padding: "var(--perc-catalog-cell-padding, 8px)",
          ...col.style,
        }}
      >
        {col.label}
      </th>
    );
  });
}

/**
 * Copy only `data-*` identity keys. Skip `data-testid` so callers cannot overwrite
 * the programmatic `${rowTestId}-${index}` selector used by Vitest and Playwright.
 */
function rowDataProps(
  attrs?: Record<string, string | null | undefined>,
): Record<string, string> {
  if (!attrs) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(attrs)) {
    if (!k.startsWith("data-") || v == null) {
      continue;
    }
    if (k.toLowerCase() === "data-testid") {
      continue;
    }
    out[k] = v;
  }
  return out;
}

/**
 * Shared list-catalog chrome used by Developer *Panel* browse tables and
 * Content Explorer detail tables (#8730 promotion from `developer/`).
 * Open-to-detail controls live in cell content (preserve panel testids there).
 *
 * Row testids are unique per index: `${rowTestId}-${index}` (legacy indexed contract).
 * Clickable rows get role="button", tabIndex=0, and Enter/Space activation
 * (unless the row supplies its own `role` / `tabIndex` / `onKeyDown`).
 *
 * Admin &amp; Tools migration (#8731) added back-compatible hooks: cell
 * `colSpan`/`rowSpan`/`className` (empty-state and expanded-detail rows) and
 * `tableClassName` (CSS-module table styling). Assembly compare (#8732)
 * added cell `header`/`scope` so body row-header cells render as `<th>`.
 */
export function SimpleCatalogTable({
  tableTestId,
  tableClassName,
  tableDataAttrs,
  tableStyle,
  tableAriaLabel,
  tableAriaLabelledBy,
  ariaRowCount,
  ariaBusy,
  theadStyle,
  tbodyRef,
  tbodyDataAttrs,
  wrapInScrollContainer = true,
  rowTestId,
  columns,
  headerRows,
  rows,
}: {
  tableTestId: string;
  /** Optional `className` on the `<table>` (e.g. CSS-module table styling, #8731). */
  tableClassName?: string;
  /**
   * Optional `data-*` attributes on the `<table>` (e.g. `data-acl-layered`).
   * Keys that do not start with `data-` are ignored; `data-testid` uses
   * `tableTestId`.
   */
  tableDataAttrs?: Record<string, string | null | undefined>;
  /** Extra table style merged after the default catalog table chrome. */
  tableStyle?: React.CSSProperties;
  /** Optional accessible table name (`aria-label` on the `<table>`). */
  tableAriaLabel?: string;
  /** Optional accessible table name via an existing DOM id (`aria-labelledby`). */
  tableAriaLabelledBy?: string;
  /** Optional `aria-rowcount` on the `<table>` (grid Explorer lists). */
  ariaRowCount?: number;
  /** Optional `aria-busy` on the `<table>`; rendered only when true. */
  ariaBusy?: boolean;
  /** Optional style on the `<thead>` (e.g. Explorer sticky header). */
  theadStyle?: React.CSSProperties;
  /** Optional ref on the `<tbody>` (Explorer focus-row lookup). */
  tbodyRef?: React.Ref<HTMLTableSectionElement>;
  /** Optional `data-*` attributes on the `<tbody>` (e.g. mkd-lang-ignore). */
  tbodyDataAttrs?: Record<string, string | null | undefined>;
  /**
   * Wrap the table in the horizontal-scroll container (default). Pass
   * `false` when the caller already provides the scroll container and the
   * `<thead>` must stay sticky to it (Content Explorer detail list).
   */
  wrapInScrollContainer?: boolean;
  /** Base test id; each row becomes `${rowTestId}-${index}` unless `row.testId` is set. */
  rowTestId: string;
  /** Single header row columns. Ignored when `headerRows` is provided. */
  columns?: Array<string | SimpleCatalogColumn>;
  /** Grouped multi-row header cells (e.g. layered ACL Design/Runtime groups). */
  headerRows?: SimpleCatalogHeaderRow[];
  rows: SimpleCatalogRow[];
}): React.ReactElement {
  const singleRow: SimpleCatalogHeaderRow = { cells: columns ?? [] };
  const headRows = headerRows ?? [singleRow];
  const table = (
    <table
      {...rowDataProps(tableDataAttrs)}
      className={tableClassName}
      data-testid={tableTestId}
      aria-label={tableAriaLabel}
      aria-labelledby={tableAriaLabelledBy}
      aria-rowcount={ariaRowCount}
      aria-busy={ariaBusy ? true : undefined}
      style={{
        width: "100%",
        borderCollapse: "collapse",
        fontSize: "var(--perc-catalog-font-size, 0.95rem)",
        ...tableStyle,
      }}
    >
      <thead style={theadStyle}>
        {headRows.map((hr, rowIndex) => (
          <tr
            key={`${hr.testId ?? "head"}-${rowIndex}`}
            {...rowDataProps(hr.dataAttrs)}
            data-testid={hr.testId}
            style={{ ...tableHeaderRow, ...hr.style }}
          >
            {renderHeaderCells(hr.cells, rowIndex)}
          </tr>
        ))}
      </thead>
      <tbody ref={tbodyRef} {...rowDataProps(tbodyDataAttrs)}>
        {rows.map((r, index) => {
          const clickable = r.onClick != null;
          return (
            <tr
              key={r.key}
              ref={r.rowRef}
              {...rowDataProps(r.dataAttrs)}
              data-testid={
                r.testId === null
                  ? undefined
                  : (r.testId ?? `${rowTestId}-${index}`)
              }
              className={r.className}
              aria-selected={r.ariaSelected}
              aria-rowindex={r.ariaRowIndex}
              aria-disabled={r.ariaDisabled}
              draggable={r.draggable}
              style={{
                ...tableRow,
                cursor: clickable ? "pointer" : undefined,
                ...r.style,
              }}
              onClick={r.onClick}
              onDoubleClick={r.onDoubleClick}
              onDragStart={r.onDragStart}
              onDragOver={r.onDragOver}
              onDragLeave={r.onDragLeave}
              onDrop={r.onDrop}
              onContextMenu={r.onContextMenu}
              role={r.role ?? (clickable ? "button" : undefined)}
              tabIndex={r.tabIndex ?? (clickable ? 0 : undefined)}
              onKeyDown={
                r.onKeyDown ??
                (clickable
                  ? (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        r.onClick?.();
                      }
                    }
                  : undefined)
              }
            >
              {r.cells.map((cell, i) => {
                if (isCellSpec(cell)) {
                  const cellStyle = {
                    padding: "var(--perc-catalog-cell-padding, 8px)",
                    ...cell.style,
                  };
                  if (cell.header) {
                    return (
                      <th
                        key={i}
                        data-testid={cell.testId}
                        title={cell.title}
                        aria-label={cell.ariaLabel}
                        scope={cell.scope}
                        colSpan={cell.colSpan}
                        rowSpan={cell.rowSpan}
                        className={cell.className}
                        {...rowDataProps(cell.dataAttrs)}
                        style={cellStyle}
                      >
                        {cell.content}
                      </th>
                    );
                  }
                  return (
                    <td
                      key={i}
                      data-testid={cell.testId}
                      title={cell.title}
                      aria-label={cell.ariaLabel}
                      colSpan={cell.colSpan}
                      rowSpan={cell.rowSpan}
                      className={cell.className}
                      {...rowDataProps(cell.dataAttrs)}
                      style={cellStyle}
                    >
                      {cell.content}
                    </td>
                  );
                }
                return (
                  <td
                    key={i}
                    style={{
                      padding: "var(--perc-catalog-cell-padding, 8px)",
                    }}
                  >
                    {cell}
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
  if (!wrapInScrollContainer) {
    return table;
  }
  return <div style={{ overflowX: "auto" }}>{table}</div>;
}
