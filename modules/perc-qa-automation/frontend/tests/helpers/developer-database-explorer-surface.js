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

/**
 * Developer Database Explorer browse surface helpers (#4343 / parent #1690).
 * No live CMS. Catalog ids are path-safe tokens (not JDBC URLs).
 */

"use strict";

const TEST_IDS = Object.freeze({
  tab: "tab-developer-database-explorer",
  panel: "developer-dbx-panel",
  empty: "developer-dbx-empty",
  error: "developer-dbx-error",
  loading: "developer-dbx-loading",
  datasourcesTable: "developer-dbx-datasources-table",
  datasourceRow: "developer-dbx-datasource-row",
  openDatasource: "developer-dbx-open-datasource",
  browse: "developer-dbx-browse",
  tablesTable: "developer-dbx-tables-table",
  tablesEmpty: "developer-dbx-tables-empty",
  tablesError: "developer-dbx-tables-error",
  openTable: "developer-dbx-open-table",
  backTables: "developer-dbx-back-tables",
  tableDetail: "developer-dbx-table-detail",
  tableSelected: "developer-dbx-table-selected",
  columnsTable: "developer-dbx-columns-table",
  columnsEmpty: "developer-dbx-columns-empty",
  columnsError: "developer-dbx-columns-error",
  previewButton: "developer-dbx-preview-button",
  previewLimit: "developer-dbx-preview-limit",
  previewTable: "developer-dbx-preview-table",
  previewEmpty: "developer-dbx-preview-empty",
  previewError: "developer-dbx-preview-error",
  backDatasources: "developer-dbx-back-datasources",
});

const SAFE_ID_RE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

/**
 * @param {string} baseUrl TEST_CMS_URL / BASE_URL
 * @returns {string}
 */
function developerDatabaseExplorerUrl(baseUrl) {
  const base = String(baseUrl || "").replace(/\/+$/, "");
  const q = new URLSearchParams({
    entry: "developer",
    section: "database-explorer",
    _: String(Date.now()),
  });
  return `${base}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

/**
 * Admin Database Explorer REST catalog URL. Context defaults to {@code Rhythmyx}.
 *
 * @param {string} baseUrl TEST_CMS_URL / BASE_URL (scheme+host[+port], no path)
 * @returns {string}
 */
function developerDatabaseExplorerRestUrl(baseUrl) {
  const base = String(baseUrl || "").replace(/\/+$/, "");
  if (/\/services\/databaseexplorer$/i.test(base)) {
    return base;
  }
  const raw = process.env.CMS_WEBAPP_CONTEXT;
  const ctx =
    raw === undefined || raw === null
      ? "Rhythmyx"
      : String(raw).replace(/^\/+|\/+$/g, "");
  if (!ctx) {
    return `${base}/services/databaseexplorer`;
  }
  return `${base}/${ctx}/services/databaseexplorer`;
}

/**
 * Unwrap Jackson list or `{ DatabaseExplorerDatasource: [...] }` catalog payload.
 * @param {unknown} payload
 * @returns {Array<{ id: string, displayName?: string }>}
 */
function unwrapDatabaseExplorerDatasources(payload) {
  if (payload == null) return [];
  let raw = payload;
  if (!Array.isArray(raw) && typeof raw === "object") {
    const rec = /** @type {Record<string, unknown>} */ (raw);
    if (Array.isArray(rec.DatabaseExplorerDatasource)) {
      raw = rec.DatabaseExplorerDatasource;
    } else if (
      rec.DatabaseExplorerDatasource &&
      typeof rec.DatabaseExplorerDatasource === "object"
    ) {
      raw = [rec.DatabaseExplorerDatasource];
    } else if (Array.isArray(rec.databaseExplorerDatasource)) {
      raw = rec.databaseExplorerDatasource;
    } else if (typeof rec.id === "string") {
      raw = [rec];
    } else {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const id = typeof item.id === "string" ? item.id.trim() : "";
    if (!id || !SAFE_ID_RE.test(id)) continue;
    out.push(item);
  }
  return out;
}

/**
 * @param {string[]} consoleErrors
 * @returns {string[]}
 */
function unexpectedConsoleErrors(consoleErrors) {
  if (!Array.isArray(consoleErrors)) return [];
  return consoleErrors.filter(
    (t) => !/Failed to load resource/i.test(t) && !/favicon/i.test(t),
  );
}

module.exports = {
  TEST_IDS,
  SAFE_ID_RE,
  developerDatabaseExplorerUrl,
  developerDatabaseExplorerRestUrl,
  unwrapDatabaseExplorerDatasources,
  unexpectedConsoleErrors,
};
