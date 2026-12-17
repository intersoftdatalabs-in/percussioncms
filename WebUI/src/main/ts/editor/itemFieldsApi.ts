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

import { get, post, put } from "../api/client";
import { PATHS } from "../api/paths";
import type { EditorCheckoutUserInfo } from "./editorCheckout";

export interface ItemEditorField {
  name: string;
  value: string;
  /** Sent on save for numeric, link, and yes-no fields so the server can reject bad input. */
  dataType?: string;
  minimum?: string;
  maximum?: string;
}

/** One cell of a repeatable complex-child row (#8202, parent #4530). */
export interface ItemEditorChildCell {
  name: string;
  value: string;
  /** Catalog data type from the child field schema (numeric/yes-no gates). */
  dataType?: string;
  minimum?: string;
  maximum?: string;
}

/** One repeatable complex-child row. A missing rowId is a new unsaved row. */
export interface ItemEditorChildRow {
  rowId?: number;
  fields: ItemEditorChildCell[];
}

/** One repeatable complex-child table ({@code PSItemChild} field set). */
export interface ItemEditorChildTable {
  name: string;
  displayName?: string;
  rows: ItemEditorChildRow[];
}

export interface ItemEditorFields {
  contentId: string;
  contentType: string;
  name: string;
  checkoutUser: string;
  /** CMS tip revision; PUT with a mismatch is HTTP 409. */
  revision?: number;
  fields: ItemEditorField[];
  /** Repeatable child tables in display order; absent without complex children. */
  childTables?: ItemEditorChildTable[];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

/**
 * CMS tip revision shown in the editor header. Zero, blank, and non-integers
 * are omitted so a missing payload cannot look like a real revision id.
 */
export function visibleEditorRevision(value: unknown): number | undefined {
  const raw =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : Number.NaN;
  if (!Number.isInteger(raw) || raw <= 0) {
    return undefined;
  }
  return raw;
}

function unwrapFields(payload: unknown): ItemEditorFields {
  const root = asRecord(payload);
  const body =
    asRecord(root?.ItemEditorFields ?? root?.itemEditorFields) ?? root ?? {};
  const rawFields = body.fields ?? body.Fields;
  const list = Array.isArray(rawFields) ? rawFields : [];
  const revision = visibleEditorRevision(body.revision ?? body.Revision);
  return {
    contentId: String(body.contentId ?? body.ContentId ?? ""),
    contentType: String(body.contentType ?? body.ContentType ?? ""),
    name: String(body.name ?? body.Name ?? ""),
    checkoutUser: String(body.checkoutUser ?? body.CheckoutUser ?? ""),
    ...(revision != null ? { revision } : {}),
    fields: list
      .map((row) => {
        const rec = asRecord(row);
        if (!rec) {
          return null;
        }
        const name = String(rec.name ?? rec.Name ?? "").trim();
        if (!name) {
          return null;
        }
        return {
          name,
          value: String(rec.value ?? rec.Value ?? ""),
        };
      })
      .filter((row): row is ItemEditorField => row != null),
    childTables: unwrapChildTables(body.childTables ?? body.ChildTables),
  };
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/**
 * Server row id: positive integers stay, numeric strings coerce (XML
 * envelopes serialize numbers as text), everything else means a new row.
 */
function asRowId(value: unknown): number | undefined {
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN;
  return Number.isInteger(numeric) && numeric > 0 ? numeric : undefined;
}

function unwrapChildCell(row: unknown): ItemEditorChildCell | null {
  const rec = asRecord(row);
  if (!rec) {
    return null;
  }
  const name = String(rec.name ?? rec.Name ?? "").trim();
  if (!name) {
    return null;
  }
  const cell: ItemEditorChildCell = {
    name,
    value: String(rec.value ?? rec.Value ?? ""),
  };
  const dataType = asOptionalString(rec.dataType ?? rec.DataType);
  const minimum = asOptionalString(rec.minimum ?? rec.Minimum);
  const maximum = asOptionalString(rec.maximum ?? rec.Maximum);
  if (dataType != null) {
    cell.dataType = dataType;
  }
  if (minimum != null) {
    cell.minimum = minimum;
  }
  if (maximum != null) {
    cell.maximum = maximum;
  }
  return cell;
}

function unwrapChildTables(raw: unknown): ItemEditorChildTable[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  return raw
    .map((table) => {
      const rec = asRecord(table);
      if (!rec) {
        return null;
      }
      const name = String(rec.name ?? rec.Name ?? "").trim();
      if (!name) {
        return null;
      }
      const rawRows = rec.rows ?? rec.Rows;
      const rows: ItemEditorChildRow[] = Array.isArray(rawRows)
        ? rawRows
            .map((row) => {
              const rowRec = asRecord(row);
              if (!rowRec) {
                return null;
              }
              const rawCells = rowRec.fields ?? rowRec.Fields;
              const cells = Array.isArray(rawCells)
                ? rawCells
                    .map(unwrapChildCell)
                    .filter((cell): cell is ItemEditorChildCell => cell != null)
                : [];
              const rowId = asRowId(rowRec.rowId ?? rowRec.RowId);
              return {
                ...(rowId != null ? { rowId } : {}),
                fields: cells,
              };
            })
            .filter((row): row is ItemEditorChildRow => row != null)
        : [];
      const displayName = asOptionalString(rec.displayName ?? rec.DisplayName);
      return {
        name,
        ...(displayName != null ? { displayName } : {}),
        rows,
      };
    })
    .filter((table): table is ItemEditorChildTable => table != null);
}

export async function fetchItemEditorFields(
  itemId: string,
): Promise<ItemEditorFields> {
  const res = await get<unknown>(
    `${PATHS.ITEM_EDITOR_FIELDS}/${encodeURIComponent(itemId)}`,
  );
  return unwrapFields(res);
}

export async function saveItemEditorFields(
  itemId: string,
  payload: ItemEditorFields,
): Promise<ItemEditorFields> {
  const res = await put<unknown>(
    `${PATHS.ITEM_EDITOR_FIELDS}/${encodeURIComponent(itemId)}`,
    payload,
  );
  return unwrapFields(res);
}

/**
 * Advisory per-field server validation (#7960, parent #4532). POSTs one
 * field to {@code …/fields/validate/{id}}; resolves to the normalized value
 * on success and throws the server rejection (HTTP 400/404 naming the
 * field) otherwise. Never persists, never requires a checkout.
 */
export async function validateItemEditorField(
  itemId: string,
  field: ItemEditorField,
): Promise<ItemEditorField> {
  const res = await post<unknown>(
    `${PATHS.ITEM_EDITOR_FIELDS}/validate/${encodeURIComponent(itemId)}`,
    {
      name: field.name,
      value: field.value,
      ...(field.dataType != null ? { dataType: field.dataType } : {}),
      ...(field.minimum != null ? { minimum: field.minimum } : {}),
      ...(field.maximum != null ? { maximum: field.maximum } : {}),
    },
  );
  const root = asRecord(res);
  const body =
    asRecord(root?.ItemEditorField ?? root?.itemEditorField) ?? root ?? {};
  const name = String(body.name ?? body.Name ?? field.name ?? "").trim();
  return {
    name: name || field.name,
    value: String(body.value ?? body.Value ?? field.value ?? ""),
    ...(typeof body.dataType === "string" || typeof body.DataType === "string"
      ? { dataType: String(body.dataType ?? body.DataType) }
      : field.dataType != null
        ? { dataType: field.dataType }
        : {}),
  };
}

function unwrapUserInfo(payload: unknown): EditorCheckoutUserInfo {
  const root = asRecord(payload);
  const body =
    asRecord(
      root?.EditorItemLockInfo ??
        root?.editorItemLockInfo ??
        root?.ItemUserInfo ??
        root?.itemUserInfo,
    ) ?? root ?? {};
  return {
    itemName: String(body.itemName ?? body.ItemName ?? ""),
    checkOutUser: String(body.checkOutUser ?? body.CheckOutUser ?? ""),
    currentUser: String(body.currentUser ?? body.CurrentUser ?? ""),
    assignmentType: String(body.assignmentType ?? body.AssignmentType ?? ""),
  };
}

export async function checkoutEditorItem(
  itemId: string,
): Promise<EditorCheckoutUserInfo> {
  const res = await post<unknown>(PATHS.editorItemCheckout(itemId), {});
  return unwrapUserInfo(res);
}

export async function checkinEditorItem(
  itemId: string,
  comment?: string,
): Promise<void> {
  await post(PATHS.editorItemCheckin(itemId, comment), {});
}
