---
id: admin-developer-database-explorer
title: Developer Database Explorer
description: Admin REST browse of allow-listed JDBC datasources and tables/views (not File Explorer)
version: "8.2"
order: 52
tags: [admin, developer, database-explorer]
---

# Developer Database Explorer

**Database Explorer** browse (classic Workbench supporting navigator) is an
**Admin** catalog of **allow-listed** JDBC datasources. Operators open it from
**Developer → Database Explorer**. Listing, column inspection, and row preview
are **read-only**. SQL, DDL, and DBA write tools are not available on this
surface.

This is **not** Developer File Explorer (server filesystem browse) and **not**
Developer Application Files (XML application CMS/resource files). The same
allow-list also backs the **Pipelines** datasource catalog picker.

## Permissions

Every Database Explorer REST endpoint requires the **Admin** role. Non-Admin
callers receive **403**; the panel shows a load error. The Developer module
route itself accepts Admin or Designer, so a Designer can open the tab but the
catalog fails to load with the REST error.

## Configure allow-listed datasources

In `rxconfig/Server/server.properties`:

```properties
databaseExplorer.allowListedDatasources=cms=repository
```

- Each entry is `id` or `id=cmsDatasourceName`, separated by `;`.
- `id` is the catalog token used in REST and must match
  `[A-Za-z][A-Za-z0-9_-]{0,63}`.
- `cmsDatasourceName` must match `[A-Za-z][A-Za-z0-9_-]{0,127}`, or be the
  reserved token `repository` (case-insensitive), which maps to the CMS
  repository datasource (H2 in QA cells).
- A bare `id` (no `=`) uses that same token as the CMS datasource
  configuration name.
- Entries whose id or datasource name is blank, malformed, or unsafe (for
  example containing `/`, `..`, `:`, or JDBC URL text) are ignored.
- If the property is missing or empty, `GET /services/databaseexplorer` returns
  an empty list — the server does not catalog JDBC metadata by default.

Restart the CMS after changing the property. Responses never include JDBC URLs,
usernames, passwords, SQL text, or raw filesystem paths.

## Developer SPA

1. Sign in as **Admin**.
2. Open **Developer** and select **Database Explorer**
   (`/cm/app/developer/database-explorer`, alias `db-explorer`).
3. The datasource table lists configured datasources: **Name** (display name,
   which defaults to the catalog id), **Id**, **Kind** (**Repository** or
   **Datasource**), and **Available** (**Yes** / **No**). Rows are sorted
   case-insensitively by display name. Loading, empty, and load-error states
   render in place.
4. Open a datasource to list **TABLE** and **VIEW** objects (**Name**,
   **Type**, **Schema**). Tables sort before views, then by name
   case-insensitively. Use **Back to datasources** to return. System schemas
   (`INFORMATION_SCHEMA`, `SYS`, `SYSTEM`, `PG_*`) and `BIN$…` tables are never
   listed.
5. Open a table or view to show the **Columns** inspector: column name, SQL
   type, size, nullable, and primary-key flag. The header repeats
   `<datasource name> / <table name>`. Use **Back to tables** to return.
6. In the table detail, choose a row count (**Rows**: 10, 25, 50, or 100;
   default 25) and select **Load preview** for a bounded **read-only** row
   preview. **Load preview** is disabled while a preview request is in flight;
   switching tables invalidates a stale in-flight preview so it cannot overwrite
   the new table. Null cells render as `NULL`.
7. If no datasources are configured, the panel shows the empty state until
   `databaseExplorer.allowListedDatasources` is set and the CMS is restarted.

Each level has its own loading, empty, and error state (datasources, tables,
columns, preview) so a failure at one level can be retried without leaving the
screen.

## Validation and limits

- Catalog ids match `[A-Za-z][A-Za-z0-9_-]{0,63}`; table, view, and schema
  identifiers match `[A-Za-z][A-Za-z0-9_$#]{0,127}`. Unsafe ids or names are
  **400**.
- An allow-listed id whose CMS datasource is unavailable, an unknown table, or a
  missing schema scope is **404** (`Datasource not found` / `Table not found`).
- Preview `limit` defaults to **25**, is clamped to **100**, and a non-positive
  or non-numeric value is **400**. Per-cell text is truncated to **4,000**
  characters with an ellipsis.
- Previews run a single read-only `SELECT` built from quoted identifiers with a
  bounded row cap. SQL, DDL, and writes are not available on this surface.
- System schemas are rejected in table-level requests (**400**) and skipped when
  listing tables.
- Responses never include the JDBC URL, credentials, or SQL text.

## Troubleshooting

| Symptom | Likely cause | What to do |
|---------|--------------|------------|
| **No Database Explorer datasources are configured.** | Property missing/empty, malformed entries, or CMS not restarted | Set `databaseExplorer.allowListedDatasources` with a valid `id=repository` (or `id=cmsDatasourceName`) entry and restart the CMS. |
| **Available** shows **No** | CMS datasource configuration is missing or unavailable | Check the CMS datasource name (or `repository`) in the CMS configuration, then reload the panel. |
| **Datasource is not allow-listed** / **400** | Catalog id not in the allow-list or unsafe characters | Use an id from the datasource table; keep ids to letters, digits, `_`, `-` starting with a letter. |
| **Could not list tables for this datasource.** (**404** / **400**) | Datasource unavailable, or request used an unsafe id | Reload after fixing the datasource; use catalog ids only. |
| **Could not list columns for this table.** / **Could not load the row preview.** (**404**) | Table/view does not exist in the selected schema, or datasource became unavailable | Refresh the tables list and reopen the object; confirm the datasource is available. |
| **Invalid preview limit** (**400**) | `limit` is non-numeric or ≤ 0 | Use a positive integer; the server clamps values above 100. |
| **403** / load error | Signed in without the Admin role | Sign in as Admin. |
| **Could not load Database Explorer datasources.** | REST/adaptor error (**500** / **503**) | Check the server log and adaptor configuration. |

## REST (Admin)

| Action | Request |
|--------|---------|
| List datasources | `GET /services/databaseexplorer` |
| List tables/views | `GET /services/databaseexplorer/{datasourceId}/tables` |
| List table columns (name, SQL type, size, nullable, PK) | `GET /services/databaseexplorer/{datasourceId}/tables/{tableName}/columns[?schema=...]` |
| Bounded read-only row preview | `GET /services/databaseexplorer/{datasourceId}/tables/{tableName}/preview[?schema=...&limit=N]` |

Status mapping: **400** unsafe or non-allow-listed id/name/schema or invalid
limit; **403** Admin required; **404** datasource unavailable or unknown table;
**503** adaptor not configured; **500** metadata/preview failure.

## Related

- [Developer File Explorer](id:admin-developer-file-explorer) — server
  filesystem browse (distinct surface)
- [Developer Application Files](id:admin-developer-application-files) — XML
  application CMS/resource files
- [Developer Pipelines](id:admin-developer-pipelines) — datasource-backed
  pipeline stages
- [Developer shell](id:developer-shell-ia)
- [REST API](id:developer-rest)
