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

import React from "react";
import { catalogColors, tableHeaderRow, tableRow } from "./catalogStyles";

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

/** One data row for {@link SimpleCatalogTable}. */
export type SimpleCatalogRow = {
  key: string;
  cells: React.ReactNode[];
  /**
   * Explicit row `data-testid`. When omitted the row uses the indexed
   * contract `${rowTestId}-${index}`. Use this to preserve legacy identity
   * testids (e.g. `developer-prefs-acl-row-${clientKey}` or a shared
   * `developer-ct-field-row`).
   */
  testId?: string;
  /** When set, row is clickable (pointer cursor + keyboard + onClick). */
  onClick?: () => void;
  /** Optional double-click handler (e.g. insert-on-double-click dialogs). */
  onDoubleClick?: () => void;
  /** Optional `aria-selected` state on the `<tr>`. */
  ariaSelected?: boolean;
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
 * Shared list-catalog chrome used by Developer *Panel* browse tables.
 * Open-to-detail controls live in cell content (preserve panel testids there).
 *
 * Row testids are unique per index: `${rowTestId}-${index}` (legacy indexed contract).
 * Clickable rows get role="button", tabIndex=0, and Enter/Space activation.
 */
export function SimpleCatalogTable({
  tableTestId,
  tableDataAttrs,
  rowTestId,
  columns,
  headerRows,
  rows,
}: {
  tableTestId: string;
  /**
   * Optional `data-*` attributes on the `<table>` (e.g. `data-acl-layered`).
   * Keys that do not start with `data-` are ignored; `data-testid` uses
   * `tableTestId`.
   */
  tableDataAttrs?: Record<string, string | null | undefined>;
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
  return (
    <div style={{ overflowX: "auto" }}>
      <table
        {...rowDataProps(tableDataAttrs)}
        data-testid={tableTestId}
        style={{
          width: "100%",
          borderCollapse: "collapse",
          fontSize: "var(--perc-catalog-font-size, 0.95rem)",
        }}
      >
        <thead>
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
        <tbody>
          {rows.map((r, index) => {
            const clickable = r.onClick != null;
            return (
              <tr
                key={r.key}
                {...rowDataProps(r.dataAttrs)}
                data-testid={r.testId ?? `${rowTestId}-${index}`}
                aria-selected={r.ariaSelected}
                style={{
                  ...tableRow,
                  cursor: clickable ? "pointer" : undefined,
                  ...r.style,
                }}
                onClick={r.onClick}
                onDoubleClick={r.onDoubleClick}
                role={clickable ? "button" : undefined}
                tabIndex={clickable ? 0 : undefined}
                onKeyDown={
                  clickable
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          r.onClick?.();
                        }
                      }
                    : undefined
                }
              >
                {r.cells.map((cell, i) => (
                  <td
                    key={i}
                    style={{
                      padding: "var(--perc-catalog-cell-padding, 8px)",
                    }}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
