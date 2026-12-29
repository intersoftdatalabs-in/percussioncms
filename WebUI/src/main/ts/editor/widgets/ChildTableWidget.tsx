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
import { message } from "../../i18n/message";
import styles from "../EditorHost.module.css";
import {
  childCellKey,
  type ChildTableModel,
  type ChildTableRowModel,
} from "../childTable";
import {
  fromWidgetValue,
  toWidgetValue,
} from "../dateField";
import { editorFieldErrorId } from "../editorFieldErrors";
import { EDITOR_MSG } from "../messages";

/**
 * Repeatable complex-child grid for one {@code PSItemChild} field set
 * (#8202, parent #4530). Each stored row keeps its server row id; row
 * order on screen is the order the server persists for sequenced child
 * sets. Cell inputs follow the child fields' control metadata (number,
 * date, yes-no, long text, otherwise plain text); choice-catalog and
 * binary columns fall back to text inputs that round-trip the stored
 * value without catalog loaders.
 */
export function ChildTableWidget({
  table,
  locked,
  errors,
  onCell,
  onAddRow,
  onRemoveRow,
  onMoveRow,
}: {
  table: ChildTableModel;
  locked: boolean;
  errors: Record<string, string>;
  onCell: (rowKey: string, field: string, value: string) => void;
  onAddRow: () => void;
  onRemoveRow: (rowKey: string) => void;
  onMoveRow: (rowKey: string, delta: -1 | 1) => void;
}): React.ReactElement {
  return (
    <section
      className={styles.tableField}
      data-testid={`editor-child-table-${table.name}`}
      aria-label={table.displayName}
    >
      <table className={styles.tableGrid} aria-label={table.displayName}>
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column.name} scope="col">
                {column.label}
                {column.required ? " *" : ""}
              </th>
            ))}
            {locked ? null : <th scope="col" />}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, rowIndex) => (
            <ChildTableRow
              key={row.key}
              tableName={table.name}
              row={row}
              rowIndex={rowIndex}
              isFirst={rowIndex === 0}
              isLast={rowIndex === table.rows.length - 1}
              columns={table.columns}
              locked={locked}
              errors={errors}
              onCell={onCell}
              onRemoveRow={onRemoveRow}
              onMoveRow={onMoveRow}
            />
          ))}
        </tbody>
      </table>
      {locked ? null : (
        <button
          type="button"
          className={styles.button}
          data-testid={`editor-child-add-${table.name}`}
          onClick={onAddRow}
        >
          {message(EDITOR_MSG.TABLE_ADD_ROW)}
        </button>
      )}
    </section>
  );
}

function ChildTableRow({
  tableName,
  row,
  rowIndex,
  isFirst,
  isLast,
  columns,
  locked,
  errors,
  onCell,
  onRemoveRow,
  onMoveRow,
}: {
  tableName: string;
  row: ChildTableRowModel;
  rowIndex: number;
  isFirst: boolean;
  isLast: boolean;
  columns: ChildTableModel["columns"];
  locked: boolean;
  errors: Record<string, string>;
  onCell: (rowKey: string, field: string, value: string) => void;
  onRemoveRow: (rowKey: string) => void;
  onMoveRow: (rowKey: string, delta: -1 | 1) => void;
}): React.ReactElement {
  return (
    <tr>
      {columns.map((column) => {
        const key = childCellKey(tableName, rowIndex, column.name);
        const error = errors[key];
        return (
          <td key={column.name}>
            <div data-testid={`editor-field-row-${key}`}>
              <ChildTableCell
                cellKey={key}
                column={column}
                rowIndex={rowIndex}
                value={row.cells[column.name] ?? ""}
                locked={locked || column.readOnly}
                invalid={error != null}
                describedById={
                  error != null ? editorFieldErrorId(key) : undefined
                }
                error={error}
                onCell={(value) => onCell(row.key, column.name, value)}
              />
            </div>
          </td>
        );
      })}
      {locked ? null : (
        <td>
          <button
            type="button"
            className={styles.button}
            data-testid={`editor-child-up-${tableName}-${rowIndex}`}
            aria-label={message(EDITOR_MSG.CHILD_TABLE_MOVE_UP)}
            disabled={isFirst}
            onClick={() => onMoveRow(row.key, -1)}
          >
            {"↑"}
          </button>
          <button
            type="button"
            className={styles.button}
            data-testid={`editor-child-down-${tableName}-${rowIndex}`}
            aria-label={message(EDITOR_MSG.CHILD_TABLE_MOVE_DOWN)}
            disabled={isLast}
            onClick={() => onMoveRow(row.key, 1)}
          >
            {"↓"}
          </button>
          <button
            type="button"
            className={styles.button}
            data-testid={`editor-child-remove-${tableName}-${rowIndex}`}
            onClick={() => onRemoveRow(row.key)}
          >
            {message(EDITOR_MSG.TABLE_REMOVE_ROW)}
          </button>
        </td>
      )}
    </tr>
  );
}

function ChildTableCell({
  cellKey,
  column,
  rowIndex,
  value,
  locked,
  invalid,
  describedById,
  error,
  onCell,
}: {
  cellKey: string;
  column: ChildTableModel["columns"][number];
  rowIndex: number;
  value: string;
  locked: boolean;
  invalid?: boolean;
  describedById?: string;
  error?: string;
  onCell: (value: string) => void;
}): React.ReactElement {
  const testId = `editor-field-${cellKey}`;
  // Row number disambiguates repeated column labels in the editable grid
  // (same convention as TableFieldWidget cells, #9374).
  const label = `${column.label} ${rowIndex + 1}`;
  const shared = {
    className: `${styles.input} ${locked ? styles.readonly : ""}`,
    "data-testid": testId,
    name: testId,
    value,
    readOnly: locked,
    "aria-label": label,
    "aria-invalid": invalid ? true : undefined,
    "aria-required": column.required ? true : undefined,
    "aria-describedby": describedById,
    onChange: (
      event: React.ChangeEvent<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >,
    ) => onCell(event.target.value),
  };
  let control: React.ReactElement;
  if (column.kind === "yesno") {
    control = (
      <select {...shared} disabled={locked}>
        <option value="">{"—"}</option>
        <option value="yes">{"yes"}</option>
        <option value="no">{"no"}</option>
        {value !== "" && value !== "yes" && value !== "no" ? (
          <option value={value}>{value}</option>
        ) : null}
      </select>
    );
  } else if (column.kind === "number") {
    control = <input {...shared} type="number" />;
  } else if (column.kind === "date" || column.kind === "datetime") {
    // Native date inputs reject the CMS "yyyy-MM-dd HH:mm:ss" wire text
    // (blank cell, lost time), so convert both directions with the same
    // dateField.ts helpers the scalar DateFieldWidget uses: the grid model
    // keeps CMS text and only the control sees widget text (#8202).
    const kind = column.kind;
    control = (
      <input
        {...shared}
        type={kind === "datetime" ? "datetime-local" : "date"}
        value={toWidgetValue(kind, value)}
        onChange={(event) => onCell(fromWidgetValue(kind, event.target.value))}
      />
    );
  } else if (column.kind === "longtext" || column.kind === "html") {
    control = <textarea {...shared} rows={2} />;
  } else {
    control = <input {...shared} type="text" />;
  }
  return (
    <>
      {control}
      {error != null ? (
        <span
          className={styles.fieldError}
          role="alert"
          id={describedById}
          data-testid={`editor-field-error-${cellKey}`}
        >
          {error}
        </span>
      ) : null}
    </>
  );
}
