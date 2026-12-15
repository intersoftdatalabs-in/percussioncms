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
import type {
  ItemEditorChildCell,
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
