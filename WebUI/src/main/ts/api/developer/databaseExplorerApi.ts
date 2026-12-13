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

import { get } from "../client";
import { asJsonRecord, asObjectArray } from "../jsonList";
import { PATHS } from "../paths";

/**
 * Allow-listed Database Explorer datasource (GET /services/databaseexplorer).
 * Catalog {@code id} is the API key — never a JDBC URL.
 */
export type DatabaseExplorerDatasource = {
  id: string;
  displayName: string;
  repository?: boolean;
  available?: boolean;
};

/**
 * Table or view under an allow-listed datasource (GET …/{id}/tables).
 */
export type DatabaseExplorerTable = {
  name: string;
  type: "TABLE" | "VIEW";
  schema?: string;
};

/**
 * Column of a table or view (GET …/tables/{table}/columns).
 */
export type DatabaseExplorerColumn = {
  name: string;
  typeName: string;
  columnSize?: number;
  nullable: boolean;
  primaryKey: boolean;
};

/**
 * Bounded read-only row preview (GET …/tables/{table}/preview).
 * `columns` runs parallel to each row's `values` (`null` cells stay `null`).
 */
export type DatabaseExplorerPreview = {
  columns: string[];
  rows: (string | null)[][];
  limit: number;
};

/** Row cap applied when `previewDatabaseExplorerRows` is called without a limit. */
export const DATABASE_EXPLORER_DEFAULT_PREVIEW_LIMIT = 25;

/** Matches REST DatabaseExplorerAdaptor SAFE_CATALOG_ID. */
export const DATABASE_EXPLORER_ID_RE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

/** Matches REST SAFE_SQL_IDENT for table/view/schema names. */
export const DATABASE_EXPLORER_IDENT_RE = /^[A-Za-z][A-Za-z0-9_$#]{0,127}$/;

export function isSafeDatabaseExplorerId(datasourceId: string): boolean {
  return DATABASE_EXPLORER_ID_RE.test(datasourceId);
}

export function isSafeDatabaseExplorerIdent(name: string): boolean {
  return DATABASE_EXPLORER_IDENT_RE.test(name);
}

function parseNamedList(payload: unknown, names: readonly string[]): unknown[] {
  if (payload == null) return [];
  if (Array.isArray(payload)) return payload;
  const obj = asJsonRecord(payload);
  if (!obj) {
    return [];
  }
  for (const key of names) {
    const raw = obj[key];
    if (raw == null) continue;
    if (Array.isArray(raw)) return raw;
    if (typeof raw === "object") return [raw];
  }
  if (typeof obj.id === "string" || typeof obj.name === "string") {
    return [obj];
  }
  return asObjectArray(payload);
}

function asOptionalBoolean(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  return undefined;
}

export function unwrapDatabaseExplorerDatasources(
  payload: unknown,
): DatabaseExplorerDatasource[] {
  const raw = parseNamedList(payload, [
    "DatabaseExplorerDatasource",
    "databaseExplorerDatasource",
    "datasources",
  ]);
  const out: DatabaseExplorerDatasource[] = [];
  for (const item of raw) {
    const rec = asJsonRecord(item);
    if (!rec) continue;
    const id = typeof rec.id === "string" ? rec.id.trim() : "";
    if (!id || !isSafeDatabaseExplorerId(id)) continue;
    const display =
      typeof rec.displayName === "string" && rec.displayName.trim()
        ? rec.displayName.trim()
        : id;
    out.push({
      id,
      displayName: display,
      repository: asOptionalBoolean(rec.repository),
      available: asOptionalBoolean(rec.available),
    });
  }
  return out;
}

export function unwrapDatabaseExplorerTables(payload: unknown): DatabaseExplorerTable[] {
  const raw = parseNamedList(payload, [
    "DatabaseExplorerTable",
    "databaseExplorerTable",
    "tables",
  ]);
  const out: DatabaseExplorerTable[] = [];
  for (const item of raw) {
    const rec = asJsonRecord(item);
    if (!rec) continue;
    const name = typeof rec.name === "string" ? rec.name.trim() : "";
    if (!name || !isSafeDatabaseExplorerIdent(name)) continue;
    const typeRaw = typeof rec.type === "string" ? rec.type.trim().toUpperCase() : "";
    const type = typeRaw === "VIEW" ? "VIEW" : typeRaw === "TABLE" ? "TABLE" : null;
    if (!type) continue;
    const schemaRaw = typeof rec.schema === "string" ? rec.schema.trim() : "";
    const schema =
      schemaRaw && isSafeDatabaseExplorerIdent(schemaRaw) ? schemaRaw : undefined;
    out.push({ name, type, schema });
  }
  return out;
}

function asOptionalNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function asBoolean(value: unknown): boolean {
  return value === true;
}

function unwrapDatabaseExplorerPreviewRow(item: unknown): (string | null)[] | null {
  const rec = asJsonRecord(item);
  if (!rec) return null;
  // Jackson list form: { DatabaseExplorerPreviewRow: [...] } or { values: [...] } or bare array.
  const raw = rec.values ?? rec.value ?? rec.DatabaseExplorerPreviewRow ?? item;
  if (Array.isArray(raw)) return raw.map((v) => (v == null ? null : String(v)));
  // Single-column collapse to a scalar ({ value: "1" }).
  if (raw == null) return [null];
  if (typeof raw === "string" || typeof raw === "number" || typeof raw === "boolean") {
    return [String(raw)];
  }
  return null;
}

export function unwrapDatabaseExplorerColumns(payload: unknown): DatabaseExplorerColumn[] {
  const raw = parseNamedList(payload, [
    "DatabaseExplorerColumn",
    "databaseExplorerColumn",
    "columns",
  ]);
  const out: DatabaseExplorerColumn[] = [];
  for (const item of raw) {
    const rec = asJsonRecord(item);
    if (!rec) continue;
    // Column names are DB-truth from JDBC metadata (quoted on preview SELECT),
    // so require a non-blank name but do not apply the path-safe ident filter here.
    const name = typeof rec.name === "string" ? rec.name.trim() : "";
    if (!name) continue;
    const typeRaw = typeof rec.typeName === "string" ? rec.typeName.trim() : "";
    out.push({
      name,
      typeName: typeRaw || "UNKNOWN",
      columnSize: asOptionalNumber(rec.columnSize),
      nullable: asBoolean(rec.nullable),
      primaryKey: asBoolean(rec.primaryKey),
    });
  }
  return out;
}

export function unwrapDatabaseExplorerPreview(payload: unknown): DatabaseExplorerPreview {
  // Live CXF/Jackson wraps the document root ({ DatabaseExplorerPreview: {...} }) via
  // WRAP_ROOT_VALUE; tests and flat clients pass the bare object.
  const top = asJsonRecord(payload);
  const rec =
    asJsonRecord(top?.DatabaseExplorerPreview) ??
    asJsonRecord(top?.databaseExplorerPreview) ??
    top;
  const columnsRaw = rec?.columns ?? rec?.column;
  const columnsList = Array.isArray(columnsRaw)
    ? columnsRaw
    : columnsRaw != null
      ? [columnsRaw]
      : [];
  const columns = columnsList
    .map((c) => (typeof c === "string" ? c.trim() : ""))
    .filter((c) => c.length > 0);
  const rowsRaw = rec?.rows ?? rec?.row;
  const rows: (string | null)[][] = [];
  const rowsList = Array.isArray(rowsRaw) ? rowsRaw : rowsRaw != null ? [rowsRaw] : [];
  for (const item of rowsList) {
    if (Array.isArray(item)) {
      rows.push(item.map((v) => (v == null ? null : String(v))));
      continue;
    }
    const unwrapped = unwrapDatabaseExplorerPreviewRow(item);
    if (unwrapped) rows.push(unwrapped);
  }
  const limitRaw = rec?.limit;
  const limit =
    typeof limitRaw === "number" && Number.isFinite(limitRaw) && limitRaw > 0
      ? Math.floor(limitRaw)
      : DATABASE_EXPLORER_DEFAULT_PREVIEW_LIMIT;
  return { columns, rows, limit };
}

export function databaseExplorerTablesUrl(datasourceId: string): string {
  return `${PATHS.DATABASE_EXPLORER}/${encodeURIComponent(datasourceId)}/tables`;
}

export function databaseExplorerColumnsUrl(
  datasourceId: string,
  tableName: string,
  schema?: string,
): string {
  const base =
    `${PATHS.DATABASE_EXPLORER}/${encodeURIComponent(datasourceId)}` +
    `/tables/${encodeURIComponent(tableName)}/columns`;
  if (schema) return `${base}?schema=${encodeURIComponent(schema)}`;
  return base;
}

export function databaseExplorerPreviewUrl(
  datasourceId: string,
  tableName: string,
  options?: { schema?: string; limit?: number },
): string {
  const base =
    `${PATHS.DATABASE_EXPLORER}/${encodeURIComponent(datasourceId)}` +
    `/tables/${encodeURIComponent(tableName)}/preview`;
  const params = new URLSearchParams();
  if (options?.schema) params.set("schema", options.schema);
  if (options?.limit != null) params.set("limit", String(options.limit));
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}

/** GET /services/databaseexplorer — Admin allow-listed datasources (ids only). */
export async function listDatabaseExplorerDatasources(): Promise<
  DatabaseExplorerDatasource[]
> {
  return unwrapDatabaseExplorerDatasources(await get<unknown>(PATHS.DATABASE_EXPLORER));
}

/** GET /services/databaseexplorer/{id}/tables — Admin tables/views. */
export async function listDatabaseExplorerTables(
  datasourceId: string,
): Promise<DatabaseExplorerTable[]> {
  if (!isSafeDatabaseExplorerId(datasourceId)) {
    throw new Error("Invalid Database Explorer datasource");
  }
  return unwrapDatabaseExplorerTables(
    await get<unknown>(databaseExplorerTablesUrl(datasourceId)),
  );
}

/** GET …/tables/{table}/columns — Admin column/PK schema grid. */
export async function listDatabaseExplorerColumns(
  datasourceId: string,
  tableName: string,
  schema?: string,
): Promise<DatabaseExplorerColumn[]> {
  if (!isSafeDatabaseExplorerId(datasourceId)) {
    throw new Error("Invalid Database Explorer datasource");
  }
  if (!isSafeDatabaseExplorerIdent(tableName)) {
    throw new Error("Invalid Database Explorer table");
  }
  if (schema != null && schema !== "" && !isSafeDatabaseExplorerIdent(schema)) {
    throw new Error("Invalid Database Explorer schema");
  }
  return unwrapDatabaseExplorerColumns(
    await get<unknown>(databaseExplorerColumnsUrl(datasourceId, tableName, schema)),
  );
}

/** GET …/tables/{table}/preview — Admin bounded read-only row preview. */
export async function previewDatabaseExplorerRows(
  datasourceId: string,
  tableName: string,
  options?: { schema?: string; limit?: number },
): Promise<DatabaseExplorerPreview> {
  if (!isSafeDatabaseExplorerId(datasourceId)) {
    throw new Error("Invalid Database Explorer datasource");
  }
  if (!isSafeDatabaseExplorerIdent(tableName)) {
    throw new Error("Invalid Database Explorer table");
  }
  if (
    options?.schema != null &&
    options.schema !== "" &&
    !isSafeDatabaseExplorerIdent(options.schema)
  ) {
    throw new Error("Invalid Database Explorer schema");
  }
  if (
    options?.limit != null &&
    (!Number.isInteger(options.limit) || options.limit <= 0)
  ) {
    throw new Error("Invalid Database Explorer preview limit");
  }
  return unwrapDatabaseExplorerPreview(
    await get<unknown>(databaseExplorerPreviewUrl(datasourceId, tableName, options)),
  );
}
