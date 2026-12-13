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

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  DATABASE_EXPLORER_DEFAULT_PREVIEW_LIMIT,
  listDatabaseExplorerColumns,
  listDatabaseExplorerDatasources,
  listDatabaseExplorerTables,
  previewDatabaseExplorerRows,
  type DatabaseExplorerColumn,
  type DatabaseExplorerDatasource,
  type DatabaseExplorerPreview,
  type DatabaseExplorerTable,
} from "../api/developer/databaseExplorerApi";
import { CatalogHint, CatalogStatus, SimpleCatalogTable } from "./CatalogTable";
import { backButton, catalogColors, monoCell, mutedCell, openButtonStyle } from "./catalogStyles";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";

const PREVIEW_LIMIT_OPTIONS = [10, 25, 50, 100] as const;

/**
 * Developer Database Explorer — read-only allow-listed JDBC catalog browse (#4343).
 * Distinct from File Explorer (§12.1). Tables open a column/PK schema inspector with
 * an optional bounded read-only row preview (#8120).
 */
export function DatabaseExplorerPanel(): React.ReactElement {
  const [datasources, setDatasources] = useState<DatabaseExplorerDatasource[] | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<DatabaseExplorerDatasource | null>(null);
  const [tables, setTables] = useState<DatabaseExplorerTable[] | null>(null);
  const [tablesError, setTablesError] = useState<string | null>(null);
  const [selectedTable, setSelectedTable] = useState<DatabaseExplorerTable | null>(null);
  const [columns, setColumns] = useState<DatabaseExplorerColumn[] | null>(null);
  const [columnsError, setColumnsError] = useState<string | null>(null);
  const [preview, setPreview] = useState<DatabaseExplorerPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewLimit, setPreviewLimit] = useState<number>(
    DATABASE_EXPLORER_DEFAULT_PREVIEW_LIMIT,
  );
  // Monotonic preview request id: a stale in-flight preview (e.g. started on table A
  // before switching to table B) must not overwrite the current table's state.
  const previewSeq = useRef(0);

  useEffect(() => {
    let cancelled = false;
    listDatabaseExplorerDatasources()
      .then((list) => {
        if (!cancelled) setDatasources(list);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(e, DEV_MSG.DBX_ERROR));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selected) {
      setTables(null);
      setTablesError(null);
      setSelectedTable(null);
      return;
    }
    let cancelled = false;
    setTables(null);
    setTablesError(null);
    setSelectedTable(null);
    listDatabaseExplorerTables(selected.id)
      .then((list) => {
        if (!cancelled) setTables(list);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setTablesError(panelErrMsg(e, DEV_MSG.DBX_TABLES_ERROR));
      });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  useEffect(() => {
    if (!selected || !selectedTable) {
      setColumns(null);
      setColumnsError(null);
      setPreview(null);
      setPreviewError(null);
      setPreviewLoading(false);
      return;
    }
    let cancelled = false;
    setColumns(null);
    setColumnsError(null);
    setPreview(null);
    setPreviewError(null);
    setPreviewLoading(false);
    listDatabaseExplorerColumns(selected.id, selectedTable.name, selectedTable.schema)
      .then((list) => {
        if (!cancelled) setColumns(list);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setColumnsError(panelErrMsg(e, DEV_MSG.DBX_SCHEMA_ERROR));
      });
    return () => {
      cancelled = true;
      // Invalidate any in-flight preview from the previously selected table so a stale
      // response (or back-navigation while loading) never overwrites the new table.
      previewSeq.current += 1;
    };
  }, [selected, selectedTable]);

  const sortedDatasources = useMemo(() => {
    if (!datasources) return [];
    return [...datasources].sort((a, b) =>
      a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" }),
    );
  }, [datasources]);

  const sortedTables = useMemo(() => {
    if (!tables) return [];
    return [...tables].sort((a, b) => {
      if (a.type !== b.type) return a.type === "TABLE" ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });
  }, [tables]);

  const loadPreview = useMemo(
    () => async () => {
      if (!selected || !selectedTable || previewLoading) return;
      const dsId = selected.id;
      const tableName = selectedTable.name;
      const tableSchema = selectedTable.schema;
      const mySeq = previewSeq.current + 1;
      previewSeq.current = mySeq;
      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const result = await previewDatabaseExplorerRows(dsId, tableName, {
          schema: tableSchema,
          limit: previewLimit,
        });
        if (previewSeq.current !== mySeq) return;
        setPreview(result);
      } catch (e: unknown) {
        if (previewSeq.current !== mySeq) return;
        setPreview(null);
        setPreviewError(panelErrMsg(e, DEV_MSG.DBX_PREVIEW_ERROR));
      } finally {
        if (previewSeq.current === mySeq) setPreviewLoading(false);
      }
    },
    [selected, selectedTable, previewLoading, previewLimit],
  );

  if (error) {
    return (
      <CatalogStatus testId="developer-dbx-error" error>
        {error}
      </CatalogStatus>
    );
  }
  if (datasources == null) {
    return (
      <CatalogStatus testId="developer-dbx-loading">{DEV_MSG.DBX_LOADING}</CatalogStatus>
    );
  }

  if (selected && selectedTable) {
    return (
      <div
        data-testid="developer-dbx-table-detail"
        data-dbx-ds={selected.id}
        data-dbx-name={selectedTable.name}
      >
        <button
          type="button"
          data-testid="developer-dbx-back-tables"
          onClick={() => setSelectedTable(null)}
          style={backButton}
        >
          {DEV_MSG.DBX_BACK_TABLES}
        </button>
        <CatalogHint>{DEV_MSG.DBX_BROWSE_HINT}</CatalogHint>
        <p
          data-testid="developer-dbx-table-selected"
          style={{ color: catalogColors.muted, marginBottom: "12px" }}
        >
          {selected.displayName} / {selectedTable.name}
        </p>
        <h3 style={{ color: catalogColors.text, margin: "12px 0 8px" }}>
          {DEV_MSG.DBX_SCHEMA_TITLE}
        </h3>
        {columnsError ? (
          <CatalogStatus testId="developer-dbx-columns-error" error>
            {columnsError}
          </CatalogStatus>
        ) : columns == null ? (
          <CatalogStatus testId="developer-dbx-columns-loading">
            {DEV_MSG.DBX_SCHEMA_LOADING}
          </CatalogStatus>
        ) : columns.length === 0 ? (
          <CatalogStatus testId="developer-dbx-columns-empty">
            {DEV_MSG.DBX_SCHEMA_EMPTY}
          </CatalogStatus>
        ) : (
          <SimpleCatalogTable
            tableTestId="developer-dbx-columns-table"
            rowTestId="developer-dbx-column-row"
            columns={[
              DEV_MSG.DBX_COL_COLUMN,
              DEV_MSG.DBX_COL_SQL_TYPE,
              DEV_MSG.DBX_COL_SIZE,
              DEV_MSG.DBX_COL_NULLABLE,
              DEV_MSG.DBX_COL_PK,
            ]}
            rows={columns.map((c) => ({
              key: c.name,
              dataAttrs: {
                "data-dbx-column": c.name,
                "data-dbx-pk": String(c.primaryKey),
              },
              cells: [
                <span key="n" data-testid="developer-dbx-column-name" style={monoCell}>
                  {c.name}
                </span>,
                <span key="t" style={monoCell}>
                  {c.typeName}
                </span>,
                <span key="s" style={mutedCell}>
                  {c.columnSize ?? "—"}
                </span>,
                <span key="nl" style={mutedCell}>
                  {c.nullable ? DEV_MSG.DBX_NULL_YES : DEV_MSG.DBX_NULL_NO}
                </span>,
                <span key="pk" style={mutedCell}>
                  {c.primaryKey ? DEV_MSG.DBX_PK_YES : DEV_MSG.DBX_PK_NO}
                </span>,
              ],
            }))}
          />
        )}
        <h3 style={{ color: catalogColors.text, margin: "16px 0 8px" }}>
          {DEV_MSG.DBX_PREVIEW_TITLE}
        </h3>
        <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "8px" }}>
          <label
            htmlFor="developer-dbx-preview-limit"
            style={{ color: catalogColors.muted }}
          >
            {DEV_MSG.DBX_PREVIEW_LIMIT}
          </label>
          <select
            id="developer-dbx-preview-limit"
            data-testid="developer-dbx-preview-limit"
            value={previewLimit}
            onChange={(ev) => setPreviewLimit(Number(ev.target.value))}
          >
            {PREVIEW_LIMIT_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="developer-dbx-preview-button"
            onClick={() => void loadPreview()}
            disabled={previewLoading}
            style={openButtonStyle}
          >
            {DEV_MSG.DBX_PREVIEW_LOAD}
          </button>
        </div>
        {previewLoading ? (
          <CatalogStatus testId="developer-dbx-preview-loading">
            {DEV_MSG.DBX_PREVIEW_LOADING}
          </CatalogStatus>
        ) : previewError ? (
          <CatalogStatus testId="developer-dbx-preview-error" error>
            {previewError}
          </CatalogStatus>
        ) : preview == null ? null : preview.rows.length === 0 ? (
          <CatalogStatus testId="developer-dbx-preview-empty">
            {DEV_MSG.DBX_PREVIEW_EMPTY}
          </CatalogStatus>
        ) : (
          <div data-testid="developer-dbx-preview-note" style={{ color: catalogColors.muted }}>
            <SimpleCatalogTable
              tableTestId="developer-dbx-preview-table"
              rowTestId="developer-dbx-preview-row"
              columns={preview.columns}
              rows={preview.rows.map((values, i) => ({
                key: String(i),
                dataAttrs: { "data-dbx-preview-row": String(i) },
                cells: values.map((v, j) => (
                  <span
                    key={j}
                    data-testid="developer-dbx-preview-cell"
                    data-dbx-preview-col={preview.columns[j] ?? String(j)}
                    style={v == null ? mutedCell : monoCell}
                  >
                    {v ?? DEV_MSG.DBX_PREVIEW_NULL}
                  </span>
                )),
              }))}
            />
          </div>
        )}
      </div>
    );
  }

  if (selected) {
    return (
      <div data-testid="developer-dbx-browse" data-dbx-ds={selected.id}>
        <button
          type="button"
          data-testid="developer-dbx-back-datasources"
          onClick={() => setSelected(null)}
          style={backButton}
        >
          {DEV_MSG.DBX_BACK_DS}
        </button>
        <CatalogHint>{DEV_MSG.DBX_BROWSE_HINT}</CatalogHint>
        <p
          data-testid="developer-dbx-selected"
          style={{ color: catalogColors.muted, marginBottom: "12px" }}
        >
          {selected.displayName}
        </p>
        {tablesError ? (
          <CatalogStatus testId="developer-dbx-tables-error" error>
            {tablesError}
          </CatalogStatus>
        ) : tables == null ? (
          <CatalogStatus testId="developer-dbx-tables-loading">
            {DEV_MSG.DBX_TABLES_LOADING}
          </CatalogStatus>
        ) : sortedTables.length === 0 ? (
          <CatalogStatus testId="developer-dbx-tables-empty">
            {DEV_MSG.DBX_TABLES_EMPTY}
          </CatalogStatus>
        ) : (
          <SimpleCatalogTable
            tableTestId="developer-dbx-tables-table"
            rowTestId="developer-dbx-table-row"
            columns={[DEV_MSG.DBX_COL_NAME, DEV_MSG.DBX_COL_TYPE, DEV_MSG.DBX_COL_SCHEMA]}
            rows={sortedTables.map((t) => ({
              key: `${t.schema ?? ""}:${t.name}`,
              dataAttrs: {
                "data-dbx-name": t.name,
                "data-dbx-type": t.type,
              },
              onClick: () => setSelectedTable(t),
              cells: [
                <button
                  key="n"
                  type="button"
                  data-testid="developer-dbx-open-table"
                  data-dbx-name={t.name}
                  aria-label={`${DEV_MSG.DBX_OPEN_TABLE} ${t.name}`}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    setSelectedTable(t);
                  }}
                  style={openButtonStyle}
                >
                  {t.name}
                </button>,
                <span key="t" style={mutedCell}>
                  {t.type === "VIEW" ? DEV_MSG.DBX_TYPE_VIEW : DEV_MSG.DBX_TYPE_TABLE}
                </span>,
                <span key="s" style={mutedCell}>
                  {t.schema ?? "—"}
                </span>,
              ],
            }))}
          />
        )}
      </div>
    );
  }

  if (sortedDatasources.length === 0) {
    return (
      <div data-testid="developer-dbx-panel">
        <CatalogHint>{DEV_MSG.DBX_HINT}</CatalogHint>
        <CatalogStatus testId="developer-dbx-empty">{DEV_MSG.DBX_EMPTY}</CatalogStatus>
      </div>
    );
  }

  return (
    <div data-testid="developer-dbx-panel">
      <CatalogHint>{DEV_MSG.DBX_HINT}</CatalogHint>
      <SimpleCatalogTable
        tableTestId="developer-dbx-datasources-table"
        rowTestId="developer-dbx-datasource-row"
        columns={[
          DEV_MSG.DBX_COL_DISPLAY,
          DEV_MSG.DBX_COL_ID,
          DEV_MSG.DBX_COL_KIND,
          DEV_MSG.DBX_COL_AVAILABLE,
        ]}
        rows={sortedDatasources.map((d) => ({
          key: d.id,
          dataAttrs: { "data-dbx-ds": d.id },
          onClick: () => setSelected(d),
          cells: [
            <button
              key="open"
              type="button"
              data-testid="developer-dbx-open-datasource"
              data-dbx-ds={d.id}
              aria-label={`${DEV_MSG.DBX_OPEN_DS} ${d.displayName}`}
              onClick={(ev) => {
                ev.stopPropagation();
                setSelected(d);
              }}
              style={openButtonStyle}
            >
              {d.displayName}
            </button>,
            <span key="id" style={monoCell}>
              {d.id}
            </span>,
            <span key="k" style={mutedCell}>
              {d.repository ? DEV_MSG.DBX_REPOSITORY : DEV_MSG.DBX_OTHER}
            </span>,
            <span key="av" style={mutedCell}>
              {d.available === false ? DEV_MSG.DBX_MISSING : DEV_MSG.DBX_PRESENT}
            </span>,
          ],
        }))}
      />
    </div>
  );
}
