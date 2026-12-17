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
 * Repeatable complex-child tables for the React content editor (#8202,
 * parent #4530). The itemmanagement fields API carries stored rows on
 * {@code ItemEditorFields.childTables}; the content-type detail carries the
 * column metadata (fields whose {@code fieldSet} names the child set) and
 * the set names on {@code childFieldSets}. This module joins the two into
 * render models, serializes the save payload, and scans cells for
 * save-blocking NUL text — mirroring the scalar {@code sys_Table} helpers
 * in {@code tableField.ts}.
 */

import type { ContentTypeFieldSummary } from "../api/developer/types";
import {
  classifyEditorControl,
  isEditorFieldRequired,
  type EditorWidgetKind,
} from "./controlKinds";
import type { ReviewFieldDiff } from "./editorReviewDrawer";
import type {
  ItemEditorChildCell,
  ItemEditorChildRow,
  ItemEditorChildTable,
} from "./itemFieldsApi";

export interface ChildTableColumn {
  name: string;
  label: string;
  kind: EditorWidgetKind;
  required: boolean;
  readOnly: boolean;
  dataType?: string;
  numericInteger?: boolean;
  numericMinimum?: string;
  numericMaximum?: string;
}

export interface ChildTableRowModel {
  /** Stable client key ({@code row:<id>} for stored rows, {@code new:<n>}). */
  key: string;
  /** Server row id; 0 for a row the server has not stored yet. */
  rowId: number;
  cells: Record<string, string>;
}

export interface ChildTableModel {
  name: string;
  displayName: string;
  columns: ChildTableColumn[];
  rows: ChildTableRowModel[];
}

function schemaByName(
  schemaFields: readonly ContentTypeFieldSummary[] | undefined,
): Map<string, ContentTypeFieldSummary> {
  const byName = new Map<string, ContentTypeFieldSummary>();
  if (!schemaFields) {
    return byName;
  }
  for (const field of schemaFields) {
    const name = (field?.name ?? "").trim();
    if (name && !byName.has(name)) {
      byName.set(name, field);
    }
  }
  return byName;
}

function numericMeta(schema: ContentTypeFieldSummary | undefined): {
  numericInteger?: boolean;
  numericMinimum?: string;
  numericMaximum?: string;
} {
  if (!schema) {
    return {};
  }
  const props = schema.controlProperties ?? [];
  const minimum = props.find((prop) => prop?.name === "minimum")?.value;
  const maximum = props.find((prop) => prop?.name === "maximum")?.value;
  const dataType = (schema.dataType ?? "").trim().toLowerCase();
  const integer = dataType === "float" ? false : true;
  const meta: {
    numericInteger?: boolean;
    numericMinimum?: string;
    numericMaximum?: string;
  } = { numericInteger: integer };
  if (minimum != null && minimum !== "") {
    meta.numericMinimum = minimum;
  }
  if (maximum != null && maximum !== "") {
    meta.numericMaximum = maximum;
  }
  return meta;
}

function columnFor(
  name: string,
  schema: ContentTypeFieldSummary | undefined,
): ChildTableColumn {
  const kind = classifyEditorControl(schema, name);
  return {
    name,
    label: schema?.label || name,
    kind,
    required: isEditorFieldRequired(schema),
    readOnly: schema?.readOnly === true,
    ...(schema?.dataType ? { dataType: schema.dataType } : {}),
    ...(kind === "number" ? numericMeta(schema) : {}),
  };
}

/**
 * Columns for one child set: schema fields scoped to the set first (in
 * schema order), then any stored-only cell names as plain text columns so a
 * newer schema never drops stored values.
 */
export function childTableColumns(
  tableName: string,
  schemaFields: readonly ContentTypeFieldSummary[] | undefined,
  storedCellNames: readonly string[],
): ChildTableColumn[] {
  const columns: ChildTableColumn[] = [];
  const seen = new Set<string>();
  if (schemaFields) {
    for (const field of schemaFields) {
      const name = (field?.name ?? "").trim();
      if (!name || seen.has(name)) {
        continue;
      }
      if ((field?.fieldSet ?? "") !== tableName) {
        continue;
      }
      seen.add(name);
      columns.push(columnFor(name, field));
    }
  }
  for (const name of storedCellNames) {
    const trimmed = (name ?? "").trim();
    if (!trimmed || seen.has(trimmed)) {
      continue;
    }
    seen.add(trimmed);
    columns.push(columnFor(trimmed, schemaByName(schemaFields).get(trimmed)));
  }
  return columns;
}

/**
 * Editable draft for one child table: stored rows plus display name. Row
 * keys are stable client identities ({@code row:<id>} for stored rows);
 * new rows carry caller-assigned {@code new:*} keys.
 */
export interface ChildTableDraft {
  name: string;
  displayName: string;
  rows: ChildTableRowModel[];
}

/**
 * Draft rows from a loaded fields payload. New (unsaved) rows take
 * deterministic {@code new:<table>:<index>} keys; callers assigning more
 * rows afterwards must use unique keys.
 */
export function childDraftFromPayload(
  tables: readonly ItemEditorChildTable[] | undefined,
): ChildTableDraft[] {
  if (!tables) {
    return [];
  }
  return tables
    .filter((table) => (table?.name ?? "").trim() !== "")
    .map((table) => ({
      name: table.name.trim(),
      displayName: table.displayName || table.name.trim(),
      rows: (table.rows ?? []).map((row, index) => {
        const rowId =
          typeof row?.rowId === "number" && Number.isInteger(row.rowId) && row.rowId > 0
            ? row.rowId
            : 0;
        const cells: Record<string, string> = {};
        for (const cell of row?.fields ?? []) {
          if (cell?.name) {
            cells[cell.name] = cell.value ?? "";
          }
        }
        return {
          key: rowId > 0 ? `row:${rowId}` : `new:${table.name.trim()}:${index}`,
          rowId,
          cells,
        };
      }),
    }));
}

/**
 * Join the editable draft with the content-type schema into render models.
 * Schema-known child sets render even without stored rows so authors can
 * add the first row; stored-only sets render with text columns. Table names
 * come only from {@code childFieldSets} (complex children per the detail
 * GET) and the draft: schema fields scoped to a nested simple-child set
 * (non-empty {@code fieldSet}, #8202) are scalar fields, never grids, so
 * the schema is consulted for columns only.
 */
export function buildChildTableRenderModels(
  draft: readonly ChildTableDraft[] | undefined,
  schemaFields: readonly ContentTypeFieldSummary[] | undefined,
  childFieldSets: readonly string[] | undefined,
): ChildTableModel[] {
  const draftByName = new Map<string, ChildTableDraft>();
  if (draft) {
    for (const table of draft) {
      const name = (table?.name ?? "").trim();
      if (name && !draftByName.has(name)) {
        draftByName.set(name, table);
      }
    }
  }
  const names: string[] = [];
  const seen = new Set<string>();
  const push = (name: string): void => {
    const trimmed = (name ?? "").trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      names.push(trimmed);
    }
  };
  if (childFieldSets) {
    for (const name of childFieldSets) {
      push(name);
    }
  }
  for (const name of draftByName.keys()) {
    push(name);
  }
  return names.map((name) => {
    const current = draftByName.get(name);
    const storedCellNames: string[] = [];
    if (current) {
      for (const row of current.rows) {
        for (const cellName of Object.keys(row.cells)) {
          if (cellName && !storedCellNames.includes(cellName)) {
            storedCellNames.push(cellName);
          }
        }
      }
    }
    return {
      name,
      displayName: current?.displayName || name,
      columns: childTableColumns(name, schemaFields, storedCellNames),
      rows: current?.rows ?? [],
    };
  });
}

/**
 * Join stored child tables with the content-type schema into render models.
 * Implemented over the draft path so payload and draft renders agree.
 */
export function buildChildTableModels(
  tables: readonly ItemEditorChildTable[] | undefined,
  schemaFields: readonly ContentTypeFieldSummary[] | undefined,
  childFieldSets: readonly string[] | undefined,
): ChildTableModel[] {
  return buildChildTableRenderModels(
    childDraftFromPayload(tables),
    schemaFields,
    childFieldSets,
  );
}

/**
 * Serialize child-table models to the fields PUT payload. Number and
 * yes-no columns carry their catalog data types so the server gates reject
 * bad input with the same messages as scalar fields. Inert empty new rows
 * are dropped so an untouched added row never persists a blank child entry.
 */
export function childTablesForEditorSave(models: readonly ChildTableModel[]): ItemEditorChildTable[] {
  return models.map((model) => ({
    name: model.name,
    displayName: model.displayName,
    rows: model.rows
      .filter((row) => !isEmptyNewRow(row))
      .map((row) => ({
      ...(row.rowId > 0 ? { rowId: row.rowId } : {}),
      fields: model.columns.map((column): ItemEditorChildCell => {
        const cell: ItemEditorChildCell = {
          name: column.name,
          value: row.cells[column.name] ?? "",
        };
        if (column.kind === "number") {
          cell.dataType = column.numericInteger === false ? "float" : "integer";
          if (column.numericMinimum != null) {
            cell.minimum = column.numericMinimum;
          }
          if (column.numericMaximum != null) {
            cell.maximum = column.numericMaximum;
          }
        } else if (column.kind === "yesno") {
          cell.dataType = "boolean";
        } else if (column.dataType) {
          cell.dataType = column.dataType;
        }
        return cell;
      }),
    })),
  }));
}

/** Stable key for one child cell (row index is zero-based). Doubles as the field-error map key; the control testid is {@code editor-field-<key>} and the focus wrapper is {@code editor-field-row-<key>} so summary jump-to-field focus works like scalar rows. */
export function childCellKey(table: string, rowIndex: number, field: string): string {
  return `child:${table}:${rowIndex}:${field}`;
}

/**
 * A new (unsaved) row with no cell values is inert: it is dropped from the
 * save payload and reads clean, so an accidentally added row neither
 * persists a blank child entry nor arms the unsaved-changes guard. An
 * emptied *stored* row still saves (it clears the cells) and still dirties.
 */
export function isEmptyNewRow(row: { rowId: number; cells: Record<string, string> }): boolean {
  if (row.rowId > 0) {
    return false;
  }
  return Object.values(row.cells ?? {}).every((value) => (value ?? "") === "");
}

/**
 * Whether the child-table draft differs from the stored payload. Both
 * sides normalize to name-ordered rows of sorted non-empty cells, and
 * inert empty new rows drop out, so an accidentally added row or a
 * cleared-then-restored cell reads clean.
 */
export function childDraftIsDirty(
  stored: readonly ItemEditorChildTable[] | undefined,
  draft: readonly ChildTableDraft[] | undefined,
): boolean {
  return (
    JSON.stringify(normalizeChildTables(stored)) !==
    JSON.stringify(normalizeChildDraft(draft))
  );
}

function normalizeCells(
  cells: Readonly<Record<string, string>> | undefined,
): [string, string][] {
  const entries: [string, string][] = [];
  if (cells) {
    for (const [name, value] of Object.entries(cells)) {
      const trimmed = (name ?? "").trim();
      if (trimmed && (value ?? "") !== "") {
        entries.push([trimmed, value ?? ""]);
      }
    }
  }
  entries.sort((left, right) =>
    left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0,
  );
  return entries;
}

function normalizeChildTables(
  tables: readonly ItemEditorChildTable[] | undefined,
): { name: string; rows: { rowId: number; cells: [string, string][] }[] }[] {
  if (!tables) {
    return [];
  }
  return tables
    .filter((table) => (table?.name ?? "").trim() !== "")
    .map((table) => ({
      name: table.name.trim(),
      rows: (table.rows ?? []).map((row) => ({
        rowId:
          typeof row?.rowId === "number" && Number.isInteger(row.rowId) && row.rowId > 0
            ? row.rowId
            : 0,
        cells: normalizeCells(
          Object.fromEntries(
            (row?.fields ?? []).map((cell) => [cell?.name ?? "", cell?.value ?? ""]),
          ),
        ),
      })),
    }))
    // Tables left with no rows carry nothing to compare (#8202).
    .filter((table) => table.rows.length > 0)
    .sort((left, right) => (left.name < right.name ? -1 : 1));
}

function normalizeChildDraft(
  draft: readonly ChildTableDraft[] | undefined,
): { name: string; rows: { rowId: number; cells: [string, string][] }[] }[] {
  if (!draft) {
    return [];
  }
  return draft
    .filter((table) => (table?.name ?? "").trim() !== "")
    .map((table) => ({
      name: table.name.trim(),
      rows: (table.rows ?? [])
        .filter((row) => !isEmptyNewRow({ rowId: row?.rowId ?? 0, cells: row?.cells ?? {} }))
        .map((row) => ({
          rowId: row.rowId > 0 ? row.rowId : 0,
          cells: normalizeCells(row.cells),
        })),
    }))
    // Draft tables reduced to no rows (only inert new rows) read clean (#8202).
    .filter((table) => table.rows.length > 0)
    .sort((left, right) => (left.name < right.name ? -1 : 1));
}

/**
 * Save-blocking NUL scan over child cells. A NUL cannot be stored (#5417);
 * the keys name table, one-based row, and field so the error summary reads
 * without opening the grid.
 */
export function collectChildTableNulFieldErrors(
  models: readonly ChildTableModel[],
  message: string,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const model of models) {
    model.rows.forEach((row, rowIndex) => {
      for (const column of model.columns) {
        const value = row.cells[column.name] ?? "";
        if (value.indexOf("\0") >= 0) {
          errors[childCellKey(model.name, rowIndex, column.name)] =
            `${message} (${model.displayName} row ${rowIndex + 1}, ${column.label})`;
        }
      }
    });
  }
  return errors;
}

/**
 * Save-blocking required scan over child cells (#8300). Mirrors the scalar
 * required gate so a required child column cannot save blank. Inert new rows
 * (no values yet) drop out of the save payload, so an accidentally added
 * blank row never blocks Save; a stored row or a new row with any value is
 * persisted and must fill every required editable column.
 */
export function collectRequiredChildFieldErrors(
  models: readonly ChildTableModel[],
  requiredMessage: string,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const model of models) {
    model.rows.forEach((row, rowIndex) => {
      if (isEmptyNewRow(row)) {
        return;
      }
      for (const column of model.columns) {
        if (!column.required || column.readOnly) {
          continue;
        }
        if ((row.cells[column.name] ?? "").trim() === "") {
          errors[childCellKey(model.name, rowIndex, column.name)] =
            requiredMessage;
        }
      }
    });
  }
  return errors;
}

/**
 * Rehydrate child-table drafts persisted in autosave storage (#8300). Only
 * well-formed tables, rows, and string cells survive; malformed pieces are
 * dropped so a corrupt entry never throws or renders bogus rows. Row keys
 * are preserved so React row identity matches the pre-reload draft.
 */
export function parseChildTableDrafts(raw: unknown): ChildTableDraft[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const drafts: ChildTableDraft[] = [];
  for (const entry of raw) {
    const table = parseDraftTable(entry);
    if (table) {
      drafts.push(table);
    }
  }
  return drafts;
}

/**
 * Highest {@code :local:<n>} counter among restored draft row keys (#8300).
 * The editor keeps one monotonic counter for locally added rows; after a
 * reload-restore it must resume past every restored key so a later Add row
 * can never duplicate an existing row key.
 */
export function maxLocalChildRowCounter(
  tables: readonly ChildTableDraft[] | undefined,
): number {
  let max = 0;
  for (const table of tables ?? []) {
    for (const row of table.rows) {
      const match = /:local:(\d+)$/.exec(row.key);
      if (match) {
        const value = Number(match[1]);
        if (Number.isInteger(value) && value > max) {
          max = value;
        }
      }
    }
  }
  return max;
}

function asPlainRecord(value: unknown): Record<string, unknown> | null {
  if (value == null || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function parsePositiveInt(value: unknown): number {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return value;
  }
  return 0;
}

function parseDraftCells(rawCells: unknown): Record<string, string> {
  const cells: Record<string, string> = {};
  const record = asPlainRecord(rawCells);
  if (!record) {
    return cells;
  }
  for (const [cellName, value] of Object.entries(record)) {
    const trimmed = cellName.trim();
    if (trimmed) {
      cells[trimmed] = value == null ? "" : String(value);
    }
  }
  return cells;
}

function parseDraftRow(
  rawRow: unknown,
  index: number,
  tableName: string,
): ChildTableRowModel | null {
  const row = asPlainRecord(rawRow);
  if (!row) {
    return null;
  }
  const rowId = parsePositiveInt(row["rowId"]);
  const cells = parseDraftCells(row["cells"]);
  const rawKey = row["key"];
  const key =
    typeof rawKey === "string" && rawKey
      ? rawKey
      : rowId > 0
        ? `row:${rowId}`
        : `new:${tableName}:${index}`;
  return { key, rowId, cells };
}

function parseDraftRows(
  rawRows: unknown,
  tableName: string,
): ChildTableRowModel[] {
  if (!Array.isArray(rawRows)) {
    return [];
  }
  const rows: ChildTableRowModel[] = [];
  rawRows.forEach((rawRow, index) => {
    const row = parseDraftRow(rawRow, index, tableName);
    if (row) {
      rows.push(row);
    }
  });
  return rows;
}

function parseDraftTable(entry: unknown): ChildTableDraft | null {
  const table = asPlainRecord(entry);
  if (!table) {
    return null;
  }
  const name = typeof table["name"] === "string" ? table["name"].trim() : "";
  if (!name) {
    return null;
  }
  const rawDisplay = table["displayName"];
  const displayName =
    typeof rawDisplay === "string" && rawDisplay.trim() ? rawDisplay : name;
  return {
    name,
    displayName,
    rows: parseDraftRows(table["rows"], name),
  };
}

/**
 * Child-table review-drawer entries (#8300). The drawer lists scalar field
 * diffs from {@code editorReviewDrawer.ts}; child grids add per-cell edits
 * on stored rows plus whole-row add/delete entries so the pre-leave review
 * never undercounts pending child saves. Each entry name is a stable key
 * understood by {@link revertChildTableReviewEntry}.
 */
const CHILD_REVIEW_PREFIX = "child-review";

export interface ChildReviewOptions {
  /** Marker shown on an added row's old side; defaults to "(new row)". */
  newRowLabel?: string;
  /** Marker shown as the new side of a deleted row; defaults to "(removed)". */
  removedLabel?: string;
}

export function isChildReviewEntry(name: string): boolean {
  return name.startsWith(`${CHILD_REVIEW_PREFIX}:`);
}

function reviewPart(value: string | number): string {
  return encodeURIComponent(String(value));
}

function childReviewName(
  kind: "add" | "remove" | "edit",
  table: string,
  ...rest: Array<string | number>
): string {
  return [
    CHILD_REVIEW_PREFIX,
    kind,
    reviewPart(table),
    ...rest.map((part) => reviewPart(part)),
  ].join(":");
}

interface ChildReviewName {
  kind: "add" | "remove" | "edit";
  table: string;
  parts: string[];
}

function parseChildReviewName(name: string): ChildReviewName | null {
  if (!isChildReviewEntry(name)) {
    return null;
  }
  const pieces = name.split(":");
  if (pieces.length < 4) {
    return null;
  }
  const kind = pieces[1];
  if (kind !== "add" && kind !== "remove" && kind !== "edit") {
    return null;
  }
  const table = decodeURIComponent(pieces[2]);
  const parts = pieces.slice(3).map((part) => decodeURIComponent(part));
  return { kind, table, parts };
}

function draftTablesByName(
  tables: readonly ChildTableDraft[] | undefined,
): Map<string, ChildTableDraft> {
  const byName = new Map<string, ChildTableDraft>();
  for (const table of tables ?? []) {
    const name = (table?.name ?? "").trim();
    if (name && !byName.has(name)) {
      byName.set(name, table);
    }
  }
  return byName;
}

function storedTablesByName(
  tables: readonly ItemEditorChildTable[] | undefined,
): Map<string, ItemEditorChildTable> {
  const byName = new Map<string, ItemEditorChildTable>();
  for (const table of tables ?? []) {
    const name = (table?.name ?? "").trim();
    if (name && !byName.has(name)) {
      byName.set(name, table);
    }
  }
  return byName;
}

function storedRowModel(row: ItemEditorChildRow, index: number, tableName: string): ChildTableRowModel {
  const rowId =
    typeof row?.rowId === "number" && Number.isInteger(row.rowId) && row.rowId > 0
      ? row.rowId
      : 0;
  const cells: Record<string, string> = {};
  for (const cell of row?.fields ?? []) {
    if (cell?.name) {
      cells[cell.name] = cell.value ?? "";
    }
  }
  return {
    key: rowId > 0 ? `row:${rowId}` : `new:${tableName}:${index}`,
    rowId,
    cells,
  };
}

function summarizeChildCells(
  cells: Readonly<Record<string, string>>,
  columns: readonly ChildTableColumn[],
): string {
  const labels = new Map(columns.map((column) => [column.name, column.label]));
  const parts: string[] = [];
  const seen = new Set<string>();
  const pushCell = (name: string): void => {
    if (seen.has(name)) {
      return;
    }
    seen.add(name);
    const value = cells[name] ?? "";
    if (value === "") {
      return;
    }
    parts.push(`${labels.get(name) ?? name}: ${value}`);
  };
  for (const column of columns) {
    pushCell(column.name);
  }
  for (const name of Object.keys(cells)) {
    pushCell(name);
  }
  return parts.join("; ");
}

/**
 * Build review-drawer entries for child-table changes. Iterates the draft
 * rows in grid order so edited stored cells and added rows match what the
 * operator sees, then appends deleted stored rows. Unchanged rows and inert
 * empty new rows are omitted, mirroring the scalar drawer.
 */
export function childReviewDrawerEntries(
  storedTables: readonly ItemEditorChildTable[] | undefined,
  draft: readonly ChildTableDraft[] | undefined,
  schemaFields: readonly ContentTypeFieldSummary[] | undefined,
  childFieldSets: readonly string[] | undefined,
  options: ChildReviewOptions = {},
): ReviewFieldDiff[] {
  const storedByName = storedTablesByName(storedTables);
  const draftByName = draftTablesByName(draft);
  const names = collectReviewTableNames(
    childFieldSets,
    storedByName,
    draftByName,
  );
  const newRowLabel = options.newRowLabel ?? "(new row)";
  const removedLabel = options.removedLabel ?? "(removed)";
  const entries: ReviewFieldDiff[] = [];
  for (const name of names) {
    const storedTable = storedByName.get(name);
    const draftTable = draftByName.get(name);
    if (!storedTable && !draftTable) {
      continue;
    }
    entries.push(
      ...childTableReviewEntries(
        name,
        storedTable,
        draftTable,
        schemaFields,
        newRowLabel,
        removedLabel,
      ),
    );
  }
  return entries;
}

function collectReviewTableNames(
  childFieldSets: readonly string[] | undefined,
  storedByName: ReadonlyMap<string, unknown>,
  draftByName: ReadonlyMap<string, unknown>,
): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  const pushName = (name: string | undefined): void => {
    const trimmed = (name ?? "").trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      names.push(trimmed);
    }
  };
  for (const name of childFieldSets ?? []) {
    pushName(name);
  }
  for (const name of storedByName.keys()) {
    pushName(name);
  }
  for (const name of draftByName.keys()) {
    pushName(name);
  }
  return names;
}

function collectCellNames(rows: readonly ChildTableRowModel[]): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    for (const cellName of Object.keys(row.cells)) {
      if (cellName && !seen.has(cellName)) {
        seen.add(cellName);
        names.push(cellName);
      }
    }
  }
  return names;
}

function storedRowLookup(
  rows: readonly ChildTableRowModel[],
): Map<number, ChildTableRowModel> {
  const byId = new Map<number, ChildTableRowModel>();
  for (const row of rows) {
    if (row.rowId > 0) {
      byId.set(row.rowId, row);
    }
  }
  return byId;
}

function childTableReviewEntries(
  name: string,
  storedTable: ItemEditorChildTable | undefined,
  draftTable: ChildTableDraft | undefined,
  schemaFields: readonly ContentTypeFieldSummary[] | undefined,
  newRowLabel: string,
  removedLabel: string,
): ReviewFieldDiff[] {
  const storedRows = (storedTable?.rows ?? []).map((row, index) =>
    storedRowModel(row, index, name),
  );
  const draftRows = draftTable?.rows ?? [];
  const cellNames = collectCellNames([...storedRows, ...draftRows]);
  const columns = childTableColumns(name, schemaFields, cellNames);
  const tableLabel =
    draftTable?.displayName || storedTable?.displayName || name;
  const storedById = storedRowLookup(storedRows);
  const presentIds = new Set(
    draftRows.filter((row) => row.rowId > 0).map((row) => row.rowId),
  );
  return [
    ...draftRowReviewEntries(
      name,
      tableLabel,
      draftRows,
      storedById,
      columns,
      newRowLabel,
    ),
    ...deletedRowReviewEntries(
      name,
      tableLabel,
      storedRows,
      presentIds,
      columns,
      removedLabel,
    ),
  ];
}

function draftRowReviewEntries(
  name: string,
  tableLabel: string,
  draftRows: readonly ChildTableRowModel[],
  storedById: ReadonlyMap<number, ChildTableRowModel>,
  columns: readonly ChildTableColumn[],
  newRowLabel: string,
): ReviewFieldDiff[] {
  const entries: ReviewFieldDiff[] = [];
  draftRows.forEach((row, rowIndex) => {
    const storedRow = row.rowId > 0 ? storedById.get(row.rowId) : undefined;
    if (storedRow) {
      entries.push(
        ...editedCellEntries(name, tableLabel, rowIndex, row, storedRow, columns),
      );
      return;
    }
    if (isEmptyNewRow(row)) {
      return;
    }
    entries.push({
      name: childReviewName("add", name, row.key),
      label: `${tableLabel} row ${rowIndex + 1}: ${newRowLabel}`,
      binary: false,
      oldValue: "",
      newValue: summarizeChildCells(row.cells, columns),
    });
  });
  return entries;
}

function editedCellEntries(
  name: string,
  tableLabel: string,
  rowIndex: number,
  row: ChildTableRowModel,
  storedRow: ChildTableRowModel,
  columns: readonly ChildTableColumn[],
): ReviewFieldDiff[] {
  const entries: ReviewFieldDiff[] = [];
  for (const column of columns) {
    const before = storedRow.cells[column.name] ?? "";
    const after = row.cells[column.name] ?? "";
    if (before === after) {
      continue;
    }
    entries.push({
      name: childReviewName("edit", name, row.rowId, column.name),
      label: `${tableLabel} row ${rowIndex + 1}: ${column.label}`,
      binary: false,
      oldValue: before,
      newValue: after,
    });
  }
  return entries;
}

function deletedRowReviewEntries(
  name: string,
  tableLabel: string,
  storedRows: readonly ChildTableRowModel[],
  presentIds: ReadonlySet<number>,
  columns: readonly ChildTableColumn[],
  removedLabel: string,
): ReviewFieldDiff[] {
  const entries: ReviewFieldDiff[] = [];
  storedRows.forEach((row, storedIndex) => {
    if (row.rowId <= 0 || presentIds.has(row.rowId)) {
      return;
    }
    entries.push({
      name: childReviewName("remove", name, row.rowId),
      label: `${tableLabel} row ${storedIndex + 1}`,
      binary: false,
      oldValue: summarizeChildCells(row.cells, columns),
      newValue: removedLabel,
    });
  });
  return entries;
}

function cloneChildRow(row: ChildTableRowModel): ChildTableRowModel {
  return { ...row, cells: { ...row.cells } };
}

function cloneChildDrafts(draft: readonly ChildTableDraft[]): ChildTableDraft[] {
  return draft.map((table) => ({
    ...table,
    rows: table.rows.map(cloneChildRow),
  }));
}

/**
 * Revert one child review entry client-side (#8300): restore an edited
 * stored cell, drop an added row, or re-insert a deleted stored row (at its
 * stored position clamped to the current table). Returns the next draft
 * plus the table name for error cleanup, or null when the entry names a
 * change that is no longer present.
 */
export function revertChildTableReviewEntry(
  storedTables: readonly ItemEditorChildTable[] | undefined,
  draft: readonly ChildTableDraft[] | undefined,
  entryName: string,
): { draft: ChildTableDraft[]; tableName: string } | null {
  const parsed = parseChildReviewName(entryName);
  if (!parsed) {
    return null;
  }
  const baseDraft = cloneChildDrafts(draft ?? []);
  const storedTable = storedTablesByName(storedTables).get(parsed.table);
  if (parsed.kind === "add") {
    return revertAddedRow(baseDraft, parsed.table, parsed.parts[0] ?? "");
  }
  const rowId = Number(parsed.parts[0] ?? "");
  if (!Number.isInteger(rowId) || rowId <= 0) {
    return null;
  }
  const storedRows = (storedTable?.rows ?? []).map((row, index) =>
    storedRowModel(row, index, parsed.table),
  );
  const storedIndex = storedRows.findIndex((row) => row.rowId === rowId);
  const storedRow = storedIndex >= 0 ? storedRows[storedIndex] : undefined;
  if (!storedRow) {
    return null;
  }
  if (parsed.kind === "edit") {
    const field = parsed.parts[1] ?? "";
    if (!field) {
      return null;
    }
    return revertEditedCell(
      baseDraft,
      parsed.table,
      rowId,
      storedRow,
      field,
    );
  }
  return insertStoredRow(
    baseDraft,
    parsed.table,
    storedRow,
    storedIndex,
    storedTable,
  );
}

function revertAddedRow(
  baseDraft: ChildTableDraft[],
  tableName: string,
  rowKey: string,
): { draft: ChildTableDraft[]; tableName: string } | null {
  if (!rowKey) {
    return null;
  }
  let removed = false;
  const next = baseDraft.map((table) => {
    if (table.name !== tableName) {
      return table;
    }
    const rows = table.rows.filter((row) => row.key !== rowKey);
    removed = removed || rows.length !== table.rows.length;
    return { ...table, rows };
  });
  return removed ? { draft: next, tableName } : null;
}

function restoreEditedRow(
  table: ChildTableDraft,
  rowId: number,
  field: string,
  restored: string,
): { table: ChildTableDraft; changed: boolean } {
  let changed = false;
  const rows = table.rows.map((row) => {
    if (row.rowId !== rowId) {
      return row;
    }
    if ((row.cells[field] ?? "") === restored) {
      return row;
    }
    changed = true;
    const cells = { ...row.cells };
    if (restored === "") {
      delete cells[field];
    } else {
      cells[field] = restored;
    }
    return { ...row, cells };
  });
  return {
    table: changed ? { ...table, rows } : table,
    changed,
  };
}

function revertEditedCell(
  baseDraft: ChildTableDraft[],
  tableName: string,
  rowId: number,
  storedRow: ChildTableRowModel,
  field: string,
): { draft: ChildTableDraft[]; tableName: string } | null {
  const restored = storedRow.cells[field] ?? "";
  let changed = false;
  const next = baseDraft.map((table) => {
    if (table.name !== tableName) {
      return table;
    }
    const result = restoreEditedRow(table, rowId, field, restored);
    changed = changed || result.changed;
    return result.table;
  });
  return changed ? { draft: next, tableName } : null;
}

function insertStoredRow(
  baseDraft: ChildTableDraft[],
  tableName: string,
  storedRow: ChildTableRowModel,
  storedIndex: number,
  storedTable: ItemEditorChildTable | undefined,
): { draft: ChildTableDraft[]; tableName: string } | null {
  const existingIndex = baseDraft.findIndex(
    (table) => table.name === tableName,
  );
  if (existingIndex < 0) {
    const freshTable: ChildTableDraft = {
      name: tableName,
      displayName: storedTable?.displayName || tableName,
      rows: [cloneChildRow(storedRow)],
    };
    return { draft: [...baseDraft, freshTable], tableName };
  }
  const existingTable = baseDraft[existingIndex];
  if (existingTable.rows.some((row) => row.rowId === storedRow.rowId)) {
    return null;
  }
  const rows = [...existingTable.rows];
  rows.splice(
    Math.min(storedIndex, rows.length),
    0,
    cloneChildRow(storedRow),
  );
  const next = baseDraft.map((table, index) =>
    index === existingIndex ? { ...table, rows } : table,
  );
  return { draft: next, tableName };
}

/**
 * Current value of one child cell by its error-map key
 * ({@code child:<table>:<rowIndex>:<field>}). Used by the debounced async
 * per-field check to drop a response after the cell moved on. Returns
 * undefined when the table/row no longer exists.
 */
export function childCellValueForKey(
  tables: readonly ChildTableDraft[] | undefined,
  cellKey: string,
): string | undefined {
  if (!cellKey.startsWith("child:")) {
    return undefined;
  }
  const rest = cellKey.slice("child:".length);
  const first = rest.indexOf(":");
  const last = rest.lastIndexOf(":");
  if (first <= 0 || last <= first) {
    return undefined;
  }
  const tableName = rest.slice(0, first);
  const indexText = rest.slice(first + 1, last);
  const field = rest.slice(last + 1);
  if (!/^\d+$/.test(indexText) || !field) {
    return undefined;
  }
  const table = (tables ?? []).find((candidate) => candidate.name === tableName);
  const row = table?.rows[Number(indexText)];
  if (!row) {
    return undefined;
  }
  return row.cells[field] ?? "";
}
