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

import type { DisplayFormatColumn } from "../api/developer/types";

/** Installer / perc.System catalog names — read-only in Developer chrome. */
export const PACKAGED_DISPLAY_FORMAT_NAMES: readonly string[] = [
  "Default",
  "Simple",
  "Extended",
  "By_Type",
  "By_Status",
  "By_Author",
  "Related_Content_By_Type",
  "Related_Content_By_Template",
  "Related_Content_By_Variant",
  "RankedSearchResults",
  "CM1_Default",
  "CM1_Design",
];

/**
 * Common CX field sources for the UI-08 column picker (display formats) and
 * search field-selection ({@code searchFieldCriteria.ts}).
 */
export const DISPLAY_FORMAT_FIELD_CATALOG: readonly { source: string; label: string }[] = [
  { source: "sys_title", label: "Content Title" },
  { source: "sys_checkoutstatus", label: "Checkout status" },
  { source: "sys_statename", label: "State" },
  { source: "sys_contenttypename", label: "Content type" },
  { source: "sys_contentcreatedby", label: "Created by" },
  { source: "sys_contentcreateddate", label: "Created date" },
  { source: "sys_contentlastmodifieddate", label: "Last modified" },
  { source: "sys_contentid", label: "Content id" },
  { source: "sys_workflow", label: "Workflow" },
  { source: "sys_postdate", label: "Post date" },
  { source: "sys_size", label: "Size" },
  { source: "sys_locale", label: "Locale" },
  { source: "sys_communityid", label: "Community" },
  { source: "sys_checkoutuser", label: "Checked out by" },
];

/** sys_title is required by PSDisplayFormat#setColumnList. */
export const SYS_TITLE_SOURCE = "sys_title";

/** PSDisplayColumn.SOURCE_LENGTH */
export const COLUMN_SOURCE_MAX = 128;

export function normalizeColumnSource(source: string | undefined | null): string {
  if (source == null) {
    return "";
  }
  return typeof source === "string" ? source.trim() : String(source).trim();
}

export function columnSourceKey(source: string | undefined | null): string {
  return normalizeColumnSource(source).toLowerCase();
}

/** Packaged/system formats are not column-edited from this catalog. */
export function isPackagedDisplayFormat(name: string | undefined | null): boolean {
  const key = normalizeColumnSource(name);
  if (!key) {
    return false;
  }
  return PACKAGED_DISPLAY_FORMAT_NAMES.some((n) => n.toLowerCase() === key.toLowerCase());
}

/**
 * REST column source: non-blank, no whitespace/wildcards/path chars, max 128.
 * Shared fields may include {@code :}.
 */
export function isValidColumnSource(source: string | undefined | null): boolean {
  const key = normalizeColumnSource(source);
  if (!key) {
    return false;
  }
  if (key.length > COLUMN_SOURCE_MAX) {
    return false;
  }
  if (typeof source === "string" && key !== source.trim()) {
    return false;
  }
  if (/\s/.test(key)) {
    return false;
  }
  if (key.includes("..") || key.includes("/") || key.includes("\\") || key.includes("\0")) {
    return false;
  }
  if (key.includes("*") || key.includes("%")) {
    return false;
  }
  return true;
}

export function isSysTitleColumn(col: DisplayFormatColumn): boolean {
  return columnSourceKey(col.source) === SYS_TITLE_SOURCE;
}

/** True when {@code source} is already in the column list (case-insensitive). */
export function hasColumnSource(columns: DisplayFormatColumn[], source: string): boolean {
  const key = columnSourceKey(source);
  if (!key) {
    return false;
  }
  return columns.some((c) => columnSourceKey(c.source) === key);
}

export function catalogFieldsNotInUse(columns: DisplayFormatColumn[]): { source: string; label: string }[] {
  return DISPLAY_FORMAT_FIELD_CATALOG.filter((f) => !hasColumnSource(columns, f.source));
}

export function addDisplayFormatColumn(
  columns: DisplayFormatColumn[],
  source: string,
  displayName?: string,
): DisplayFormatColumn[] {
  const key = normalizeColumnSource(source);
  if (!isValidColumnSource(key) || hasColumnSource(columns, key)) {
    return columns;
  }
  const label =
    (displayName && displayName.trim()) ||
    DISPLAY_FORMAT_FIELD_CATALOG.find((f) => columnSourceKey(f.source) === columnSourceKey(key))
      ?.label ||
    key;
  return [
    ...columns,
    {
      source: key,
      displayName: label,
      position: columns.length,
      renderType: "Text",
      width: 0,
      categorized: false,
      groupingType: GROUPING_FLAT,
      textType: true,
      numberType: false,
      dateType: false,
      imageType: false,
      ascendingSort: true,
    },
  ];
}

export function removeDisplayFormatColumn(
  columns: DisplayFormatColumn[],
  index: number,
): DisplayFormatColumn[] {
  if (index < 0 || index >= columns.length) {
    return columns;
  }
  if (isSysTitleColumn(columns[index])) {
    return columns;
  }
  return reindexColumns(columns.filter((_, i) => i !== index));
}

export function moveDisplayFormatColumn(
  columns: DisplayFormatColumn[],
  index: number,
  delta: -1 | 1,
): DisplayFormatColumn[] {
  const next = index + delta;
  if (index < 0 || index >= columns.length || next < 0 || next >= columns.length) {
    return columns;
  }
  const copy = columns.slice();
  const [row] = copy.splice(index, 1);
  copy.splice(next, 0, row);
  return reindexColumns(copy);
}

export function reindexColumns(columns: DisplayFormatColumn[]): DisplayFormatColumn[] {
  return columns.map((c, i) => ({ ...c, position: i }));
}

/** Render types supported by PSDisplayColumn (values are the wire strings). */
export const DISPLAY_FORMAT_RENDER_TYPES: readonly string[] = [
  "Text",
  "Number",
  "Date",
  "Image",
];

/** Canonical render type matching the wire value case-insensitively; default Text. */
export function normalizeColumnRenderType(value: string | undefined | null): string {
  const trimmed = typeof value === "string" ? value.trim() : "";
  const match = DISPLAY_FORMAT_RENDER_TYPES.find(
    (type) => type.toLowerCase() === trimmed.toLowerCase(),
  );
  return match || "Text";
}

/** PSDisplayColumn.GROUPING_FLAT — column rows list flat in the UI. */
export const GROUPING_FLAT = 0;

/** PSDisplayColumn.GROUPING_CATEGORY — rows grouped under a virtual folder. */
export const GROUPING_CATEGORY = 1;

/**
 * Resolved numeric grouping for a column. The wire carries both the boolean
 * {@code categorized} and the numeric {@code groupingType}; they agree on
 * payloads from the current adaptor. Resolve categorized when either field
 * says category so legacy ({@code categorized}-only) and new
 * ({@code groupingType}-only) payloads both display and save correctly.
 */
export function columnGroupingType(col: DisplayFormatColumn): number {
  return col.categorized === true || col.groupingType === GROUPING_CATEGORY
    ? GROUPING_CATEGORY
    : GROUPING_FLAT;
}

/**
 * Read-only data-type indicator for a column, from the server-derived
 * {@code *Type} flags. Exactly one flag is set per column on current
 * payloads; legacy payloads without flags fall back to {@code renderType}.
 * Returns one of {@link DISPLAY_FORMAT_RENDER_TYPES}.
 */
export function columnDataType(col: DisplayFormatColumn): string {
  if (col.textType === true) return "Text";
  if (col.numberType === true) return "Number";
  if (col.dateType === true) return "Date";
  if (col.imageType === true) return "Image";
  return normalizeColumnRenderType(col.renderType);
}

/** {@code *Type} flag patch matching a render type (exactly one flag true). */
export function dataTypeFlags(renderType: string): Pick<
  DisplayFormatColumn,
  "textType" | "numberType" | "dateType" | "imageType"
> {
  const normalized = normalizeColumnRenderType(renderType);
  return {
    textType: normalized === "Text",
    numberType: normalized === "Number",
    dateType: normalized === "Date",
    imageType: normalized === "Image",
  };
}

/** Width value for display: positive integers only, otherwise 0 (unset). */
export function parseColumnWidth(value: string | undefined | null): number {
  if (value == null) {
    return 0;
  }
  const parsed = Number.parseInt(String(value).trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/** Apply editable per-column properties to one row (identity when index is invalid). */
export function updateDisplayFormatColumn(
  columns: DisplayFormatColumn[],
  index: number,
  patch: Partial<
    Pick<
      DisplayFormatColumn,
      | "displayName"
      | "renderType"
      | "width"
      | "categorized"
      | "groupingType"
      | "textType"
      | "numberType"
      | "dateType"
      | "imageType"
    >
  >,
): DisplayFormatColumn[] {
  if (index < 0 || index >= columns.length) {
    return columns;
  }
  return columns.map((column, i) => (i === index ? { ...column, ...patch } : column));
}

/** Order + source identity for dirty detection (labels/render follow the row). */
export function columnOrderSignature(columns: DisplayFormatColumn[]): string {
  return columns.map((c) => columnSourceKey(c.source)).join("\n");
}

export function columnsOrderEqual(a: DisplayFormatColumn[], b: DisplayFormatColumn[]): boolean {
  return columnOrderSignature(a) === columnOrderSignature(b);
}

/** True unless the column explicitly requests descending (REST default is ascending). */
export function isColumnAscendingSort(col: DisplayFormatColumn): boolean {
  if (col.descendingSort === true) {
    return false;
  }
  if (col.ascendingSort === false) {
    return false;
  }
  if (col.sortOrder === false) {
    return false;
  }
  return true;
}

/**
 * Default sort column source: {@code sortedColumnNames} when it is in the list,
 * otherwise the first column.
 */
export function defaultSortSource(
  columns: DisplayFormatColumn[],
  sortedColumnNames?: string | null,
): string {
  const requested = normalizeColumnSource(sortedColumnNames);
  if (requested && hasColumnSource(columns, requested)) {
    const hit = columns.find((c) => columnSourceKey(c.source) === columnSourceKey(requested));
    return normalizeColumnSource(hit?.source);
  }
  return columns.length > 0 ? normalizeColumnSource(columns[0].source) : "";
}

/** Set ascending/descending flags on the matching column (identity otherwise). */
export function applyColumnSortDirection(
  columns: DisplayFormatColumn[],
  source: string,
  ascending: boolean,
): DisplayFormatColumn[] {
  const key = columnSourceKey(source);
  if (!key || !hasColumnSource(columns, source)) {
    return columns;
  }
  return columns.map((c) => {
    if (columnSourceKey(c.source) !== key) {
      return c;
    }
    return {
      ...c,
      ascendingSort: ascending,
      descendingSort: !ascending,
      sortOrder: ascending,
    };
  });
}

/** Order + source + editable properties + sort direction for dirty detection. */
export function columnEditSignature(columns: DisplayFormatColumn[]): string {
  return columns
    .map((c) => {
      const displayName = (c.displayName ?? "").trim();
      const renderType = normalizeColumnRenderType(c.renderType);
      const width = c.width != null && c.width > 0 ? c.width : 0;
      const categorized =
        columnGroupingType(c) === GROUPING_CATEGORY ? "categorized" : "flat";
      const sort = isColumnAscendingSort(c) ? "asc" : "desc";
      return `${columnSourceKey(c.source)}\t${displayName}\t${renderType}\t${width}\t${categorized}\t${sort}`;
    })
    .join("\n");
}

export function columnsEditEqual(a: DisplayFormatColumn[], b: DisplayFormatColumn[]): boolean {
  return columnEditSignature(a) === columnEditSignature(b);
}
