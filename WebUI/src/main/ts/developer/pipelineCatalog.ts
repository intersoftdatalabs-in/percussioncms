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

import { useCallback, useEffect, useState } from "react";
import { listApplicationFiles } from "../api/developer/applicationFilesApi";
import { listPipelineSchemas } from "../api/developer/pipelinesApi";
import type { PipelineSchemaCatalogEntry } from "../api/developer/types";
import {
  isSafeDatabaseExplorerId,
  isSafeDatabaseExplorerIdent,
  listDatabaseExplorerColumns,
  listDatabaseExplorerDatasources,
  listDatabaseExplorerTables,
  type DatabaseExplorerColumn,
  type DatabaseExplorerDatasource,
  type DatabaseExplorerTable,
} from "../api/developer/databaseExplorerApi";
import type { ApplicationFileSummary } from "../api/developer/types";

export interface CatalogPickerOption {
  value: string;
  label?: string;
}

/** Datasource picker options from the live Database Explorer catalog (ids only). */
export function datasourcePickerOptions(
  list: DatabaseExplorerDatasource[],
): CatalogPickerOption[] {
  return (list || []).map((ds) => ({
    value: ds.id,
    label: ds.displayName && ds.displayName !== ds.id ? `${ds.id} — ${ds.displayName}` : ds.id,
  }));
}

/** Table/view picker options from the live catalog. */
export function tablePickerOptions(list: DatabaseExplorerTable[]): CatalogPickerOption[] {
  return (list || []).map((t) => ({
    value: t.name,
    label: t.schema ? `${t.name} (${t.type}, ${t.schema})` : `${t.name} (${t.type})`,
  }));
}

/** Qualified {@code alias.COLUMN} options for column pickers (table name used when alias blank). */
export function qualifiedColumnOptions(
  tables: Array<{ alias?: string; table?: string }>,
  columnsByTable: Record<string, DatabaseExplorerColumn[]>,
): CatalogPickerOption[] {
  const seen = new Set<string>();
  const out: CatalogPickerOption[] = [];
  for (const row of tables || []) {
    const table = (row?.table || "").trim();
    if (!table) continue;
    const alias = (row?.alias || "").trim() || table;
    for (const col of columnsByTable[table] || []) {
      const value = `${alias}.${col.name}`;
      if (seen.has(value.toLowerCase())) continue;
      seen.add(value.toLowerCase());
      out.push({
        value,
        label: col.primaryKey ? `${value} (PK)` : value,
      });
    }
  }
  return out;
}

/** Unqualified backend column options (mapper backends often use bare column names). */
export function bareColumnOptions(
  tables: Array<{ table?: string }>,
  columnsByTable: Record<string, DatabaseExplorerColumn[]>,
): CatalogPickerOption[] {
  const seen = new Set<string>();
  const out: CatalogPickerOption[] = [];
  for (const row of tables || []) {
    const table = (row?.table || "").trim();
    if (!table) continue;
    for (const col of columnsByTable[table] || []) {
      if (seen.has(col.name.toLowerCase())) continue;
      seen.add(col.name.toLowerCase());
      out.push({ value: col.name, label: col.primaryKey ? `${col.name} (PK)` : col.name });
    }
  }
  return out;
}

/** Primary-key column names discovered from the live catalog (UPD-03 hint). */
export function primaryKeyColumns(
  tables: Array<{ table?: string }>,
  columnsByTable: Record<string, DatabaseExplorerColumn[]>,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const row of tables || []) {
    const table = (row?.table || "").trim();
    if (!table) continue;
    for (const col of columnsByTable[table] || []) {
      if (col.primaryKey && !seen.has(col.name.toLowerCase())) {
        seen.add(col.name.toLowerCase());
        out.push(col.name);
      }
    }
  }
  return out;
}

/** File extensions treated as schema definitions in picker fallbacks (PDT-05 parity). */
const SCHEMA_FILE_EXTENSIONS = [".dtd", ".xsd", ".json", ".xml"];

/** True when a catalog path names a schema definition file (DTD/XSD/JSON/XML). */
export function isSchemaCatalogPath(path: string): boolean {
  const lower = (path || "").trim().toLowerCase();
  return SCHEMA_FILE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/** Schema file candidates from the application-files catalog (non-directory schema files). */
export function schemaFilePickerOptions(
  files: ApplicationFileSummary[],
): CatalogPickerOption[] {
  const out: CatalogPickerOption[] = [];
  for (const file of files || []) {
    if (!file || file.directory) continue;
    const path = (file.path || "").trim();
    if (!path || path.includes("..") || path.startsWith("/")) continue;
    if (!isSchemaCatalogPath(path)) continue;
    out.push({ value: schemaSourceFromAppFile(path), label: path });
  }
  return out;
}

/** Schema picker options from the server schema catalog (PDT-05): save-ready file URLs. */
export function schemaCatalogPickerOptions(
  entries: PipelineSchemaCatalogEntry[],
): CatalogPickerOption[] {
  const out: CatalogPickerOption[] = [];
  const seen = new Set<string>();
  for (const entry of entries || []) {
    const source = (entry?.schemaSource || "").trim();
    const path = (entry?.path || "").trim();
    if (!source || !path || seen.has(source)) continue;
    seen.add(source);
    out.push({ value: source, label: path });
  }
  return out;
}

/**
 * Application-file relative path as a local file URL schema source. Each path
 * segment is encoded independently (URL form, not an OS filesystem path join).
 */
export function schemaSourceFromAppFile(relativePath: string): string {
  const clean = (relativePath || "").trim().replace(/^\/+/, "");
  if (!clean) return "";
  const encoded = clean
    .split("/")
    .filter((segment) => segment.length > 0 && segment !== "." && segment !== "..")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return encoded ? `file:///${encoded}` : "";
}

/** Split comma/newline separated document field candidates for Guess. */
export function parseGuessDocumentFields(raw: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of (raw || "").split(/[,\r\n]+/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

/** Append a token to an existing comma-separated list without duplicating it. */
export function appendCommaToken(current: string, token: string): string {
  const next = (token || "").trim();
  if (!next) return current;
  const parts = (current || "")
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (parts.some((p) => p.toLowerCase() === next.toLowerCase())) {
    return parts.join(", ");
  }
  return [...parts, next].join(", ");
}

function uniqueSqlTableNames(tableNames: string[]): string[] {
  const out: string[] = [];
  for (const raw of tableNames || []) {
    const name = (raw || "").trim();
    if (!name || out.includes(name)) continue;
    out.push(name);
  }
  return out;
}

function splitTableKey(tableKey: string): string[] {
  if (!tableKey) return [];
  return tableKey
    .split("|")
    .filter((name) => name.length > 0 && isSafeDatabaseExplorerIdent(name));
}

function schemasByTableName(
  tables: DatabaseExplorerTable[],
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const table of tables || []) {
    out[table.name] = table.schema;
  }
  return out;
}

async function loadTableColumns(
  datasourceId: string,
  tableName: string,
  schema: string | undefined,
): Promise<DatabaseExplorerColumn[]> {
  try {
    return await listDatabaseExplorerColumns(datasourceId, tableName, schema);
  } catch {
    return [];
  }
}

async function loadColumnsForTables(
  datasourceId: string,
  names: string[],
  tables: DatabaseExplorerTable[],
): Promise<Record<string, DatabaseExplorerColumn[]>> {
  const schemas = schemasByTableName(tables);
  const pairs = await Promise.all(
    names.map(
      async (name) =>
        [name, await loadTableColumns(datasourceId, name, schemas[name])] as const,
    ),
  );
  const out: Record<string, DatabaseExplorerColumn[]> = {};
  for (const [name, cols] of pairs) {
    out[name] = cols;
  }
  return out;
}

export interface PipelineCatalogState {
  datasources: DatabaseExplorerDatasource[];
  tables: DatabaseExplorerTable[];
  columnsByTable: Record<string, DatabaseExplorerColumn[]>;
  schemaFiles: CatalogPickerOption[];
  error: boolean;
  reload: () => void;
  /** Increments on reload so sibling datasource-table hooks can refetch in lockstep. */
  reloadSeq: number;
}

function useCatalogDatasources(
  enabled: boolean,
  reloadSeq: number,
): { datasources: DatabaseExplorerDatasource[]; error: boolean } {
  const [datasources, setDatasources] = useState<DatabaseExplorerDatasource[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!enabled) {
      setDatasources([]);
      return;
    }
    let cancelled = false;
    listDatabaseExplorerDatasources()
      .then((list) => {
        if (cancelled) return;
        setDatasources(list);
        setError(false);
      })
      .catch(() => {
        if (cancelled) return;
        setDatasources([]);
        setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, reloadSeq]);
  return { datasources, error };
}

/**
 * Load schema picker options for one app (PDT-05): prefer the server schema catalog (app schema
 * files + server DTDs, save-ready file URLs); fall back to the application-files listing
 * (schema-filtered) when the catalog endpoint is unavailable or empty, so older servers still
 * offer picker choices. The fallback runs at most once — catalog errors funnel into the same
 * single attempt — and is skipped entirely once `isCancelled` reports effect cleanup.
 */
async function loadCatalogSchemaFiles(
  appKey: string,
  isCancelled: () => boolean,
): Promise<CatalogPickerOption[]> {
  let options: CatalogPickerOption[] = [];
  try {
    options = schemaCatalogPickerOptions(await listPipelineSchemas(appKey));
  } catch {
    options = [];
  }
  if (!isCancelled() && options.length === 0) {
    try {
      options = schemaFilePickerOptions(await listApplicationFiles(appKey));
    } catch {
      options = [];
    }
  }
  return options;
}

function useCatalogSchemaFiles(
  enabled: boolean,
  appKey: string,
  reloadSeq: number,
): CatalogPickerOption[] {
  const [schemaFiles, setSchemaFiles] = useState<CatalogPickerOption[]>([]);
  useEffect(() => {
    if (!enabled || !appKey) {
      setSchemaFiles([]);
      return;
    }
    let cancelled = false;
    void loadCatalogSchemaFiles(appKey, () => cancelled).then((options) => {
      if (!cancelled) {
        setSchemaFiles(options);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, appKey, reloadSeq]);
  return schemaFiles;
}

function useCatalogTables(
  enabled: boolean,
  dsKey: string,
  reloadSeq: number,
): DatabaseExplorerTable[] {
  const [tables, setTables] = useState<DatabaseExplorerTable[]>([]);
  useEffect(() => {
    if (!enabled || !isSafeDatabaseExplorerId(dsKey)) {
      setTables([]);
      return;
    }
    let cancelled = false;
    listDatabaseExplorerTables(dsKey)
      .then((list) => {
        if (cancelled) return;
        setTables(list);
      })
      .catch(() => {
        if (cancelled) return;
        setTables([]);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, dsKey, reloadSeq]);
  return tables;
}

function useCatalogColumnsByTable(
  enabled: boolean,
  dsKey: string,
  tableKey: string,
  tables: DatabaseExplorerTable[],
  reloadSeq: number,
): Record<string, DatabaseExplorerColumn[]> {
  const [columnsByTable, setColumnsByTable] = useState<
    Record<string, DatabaseExplorerColumn[]>
  >({});
  useEffect(() => {
    const names = splitTableKey(tableKey);
    if (!enabled || !isSafeDatabaseExplorerId(dsKey) || names.length === 0) {
      setColumnsByTable({});
      return;
    }
    let cancelled = false;
    loadColumnsForTables(dsKey, names, tables).then((next) => {
      if (!cancelled) setColumnsByTable(next);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, dsKey, tableKey, tables, reloadSeq]);
  return columnsByTable;
}

/**
 * Live design-time catalog hook (CAT-01..CAT-03): loads allow-listed Database
 * Explorer datasources, tables for the active datasource, columns for each
 * referenced SQL table, and the application-files schema catalog. Failures are
 * non-fatal — pickers empty and manual entry remains available. {@code reload}
 * refreshes every catalog after a schema/datasource change.
 */
export function usePipelineCatalog(params: {
  enabled: boolean;
  appName: string;
  datasourceId: string;
  tableNames: string[];
}): PipelineCatalogState {
  const { enabled, appName, datasourceId, tableNames } = params;
  const [reloadSeq, setReloadSeq] = useState(0);
  const appKey = (appName || "").trim();
  const dsKey = (datasourceId || "").trim();
  const tableKey = uniqueSqlTableNames(tableNames).join("|");
  const { datasources, error } = useCatalogDatasources(enabled, reloadSeq);
  const schemaFiles = useCatalogSchemaFiles(enabled, appKey, reloadSeq);
  const tables = useCatalogTables(enabled, dsKey, reloadSeq);
  const columnsByTable = useCatalogColumnsByTable(
    enabled,
    dsKey,
    tableKey,
    tables,
    reloadSeq,
  );
  const reload = useCallback(() => setReloadSeq((n) => n + 1), []);
  return { datasources, tables, columnsByTable, schemaFiles, error, reload, reloadSeq };
}

/** Tables for an arbitrary datasource (the create-resource-from-table flow). */
export function useDatasourceTables(
  enabled: boolean,
  datasourceId: string,
  reloadSeq = 0,
): { tables: DatabaseExplorerTable[]; error: boolean } {
  const [tables, setTables] = useState<DatabaseExplorerTable[]>([]);
  const [error, setError] = useState(false);
  const ds = (datasourceId || "").trim();
  useEffect(() => {
    if (!enabled || !isSafeDatabaseExplorerId(ds)) {
      setTables([]);
      setError(false);
      return;
    }
    let cancelled = false;
    listDatabaseExplorerTables(ds)
      .then((list) => {
        if (!cancelled) {
          setTables(list);
          setError(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTables([]);
          setError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, ds, reloadSeq]);
  return { tables, error };
}
