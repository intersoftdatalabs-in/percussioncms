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
 * Developer Database Explorer column/PK schema inspector + bounded read-only
 * row preview (#8120 / parent #1690).
 *
 * Admin opens a datasource, opens a table, sees the JDBC column grid
 * (name, SQL type, size, nullable, PK), then triggers a bounded preview.
 * Read-only — no SQL/DDL. Unsafe table names are 400; unknown tables 404.
 *
 * Requires `databaseExplorer.allowListedDatasources` on the QA cell (e.g.
 * `cms=repository`).
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… TEST_DB_TYPE=h2 \
 *     TEST_PRODUCT=cms \
 *     npm run test:surface -- --path tests/developer-database-explorer-schema-preview.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL, adminBasicAuthHeaders } = require("./helpers/auth");
const {
  catalogOpenByExactName,
} = require("./helpers/developer-catalog-selectors");
const {
  TEST_IDS,
  SAFE_ID_RE,
  developerDatabaseExplorerUrl,
  developerDatabaseExplorerRestUrl,
  unwrapDatabaseExplorerDatasources,
  unexpectedConsoleErrors,
} = require("./helpers/developer-database-explorer-surface");

function attachConsoleGuards(page) {
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (err) => {
    pageErrors.push(String(err && err.message ? err.message : err));
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  return { pageErrors, consoleErrors };
}

test.describe("Developer Database Explorer schema + preview (#8120 / #1690)", () => {
  test(
    "REST: columns list and unknown table is 404",
    { tag: ["@developer", "@database-explorer", "@schema-preview"] },
    async ({ request }) => {
      test.setTimeout(30_000);
      const headers = {
        ...adminBasicAuthHeaders(),
        Accept: "application/json",
      };
      const rest = developerDatabaseExplorerRestUrl(BASE_URL);
      const dsRes = await request.get(rest, { headers });
      expect(dsRes.status()).toBeGreaterThanOrEqual(200);
      expect(dsRes.status()).toBeLessThan(300);
      const datasources = unwrapDatabaseExplorerDatasources(await dsRes.json());
      expect(datasources.length, "allow-listed datasource required on H2 cell").toBeGreaterThan(
        0,
      );
      const dsId = datasources[0].id;
      expect(dsId).toMatch(SAFE_ID_RE);

      const tablesRes = await request.get(`${rest}/${dsId}/tables`, { headers });
      expect(tablesRes.status()).toBe(200);
      const tablesBody = await tablesRes.json();
      const tables = Array.isArray(tablesBody)
        ? tablesBody
        : (tablesBody.DatabaseExplorerTable ?? tablesBody.tables ?? []);
      const list = Array.isArray(tables) ? tables : [tables];
      expect(list.length, "H2 repository catalog must list tables").toBeGreaterThan(0);
      const first = list[0];
      expect(first.name).toMatch(/^[A-Za-z][A-Za-z0-9_$#]{0,127}$/);

      const schemaParam = first.schema ? `?schema=${encodeURIComponent(first.schema)}` : "";
      const colsRes = await request.get(
        `${rest}/${dsId}/tables/${encodeURIComponent(first.name)}/columns${schemaParam}`,
        { headers },
      );
      expect(colsRes.status(), "columns must be 200").toBe(200);
      const colsBody = await colsRes.json();
      // Live CXF/Jackson wraps the document root (WRAP_ROOT_VALUE); the sitemanage
      // mapper honors JAXB singular element names for the preview DTO.
      const colsRoot =
        colsBody.DatabaseExplorerColumn ?? colsBody.databaseExplorerColumn ?? colsBody;
      const colsListRaw = colsRoot.columns ?? colsRoot;
      const colList = Array.isArray(colsListRaw) ? colsListRaw : [colsListRaw];
      expect(colList.length, "table must report columns").toBeGreaterThan(0);
      for (const col of colList) {
        expect(typeof col.name).toBe("string");
        expect(typeof col.primaryKey).toBe("boolean");
      }

      const previewRes = await request.get(
        `${rest}/${dsId}/tables/${encodeURIComponent(first.name)}/preview?limit=5${schemaParam ? `&${schemaParam.slice(1)}` : ""}`,
        { headers },
      );
      expect(previewRes.status(), "preview must be 200").toBe(200);
      const previewBody = await previewRes.json();
      // Live CXF/Jackson wraps the document root (WRAP_ROOT_VALUE).
      const preview =
        previewBody.DatabaseExplorerPreview ??
        previewBody.databaseExplorerPreview ??
        previewBody;
      const previewCols = preview.columns ?? preview.column ?? [];
      const previewRows = preview.rows ?? preview.row ?? [];
      expect(Array.isArray(previewCols)).toBe(true);
      expect(Array.isArray(previewRows)).toBe(true);
      expect(previewCols.length, "preview must name columns").toBeGreaterThan(0);
      expect(previewRows.length).toBeLessThanOrEqual(5);
      const previewRaw = JSON.stringify(previewBody);
      expect(previewRaw.toLowerCase().includes("jdbc:")).toBe(false);

      const unknownRes = await request.get(`${rest}/${dsId}/tables/DBX_NO_SUCH_TABLE_xyz/columns`, {
        headers,
      });
      expect(unknownRes.status(), "unknown table must be 404").toBe(404);

      const unsafeRes = await request.get(`${rest}/${dsId}/tables/NOPE%3BDROP/columns`, {
        headers,
      });
      expect([400, 404].includes(unsafeRes.status()), "unsafe table must be rejected").toBe(true);
    },
  );

  test(
    "Admin can open a table to see columns and trigger a bounded preview",
    { tag: ["@developer", "@database-explorer", "@schema-preview"] },
    async ({ page }) => {
      test.setTimeout(180_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      await page.goto(developerDatabaseExplorerUrl(BASE_URL), {
        waitUntil: "domcontentloaded",
      });

      await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator(`[data-testid="${TEST_IDS.tab}"]`)).toBeVisible({
        timeout: 15_000,
      });

      const panel = page.locator(`[data-testid="${TEST_IDS.panel}"]`);
      const empty = page.locator(`[data-testid="${TEST_IDS.empty}"]`);
      await expect(panel.or(empty).first()).toBeVisible({ timeout: 30_000 });
      if (await empty.isVisible()) {
        throw new Error(
          "Database Explorer catalog empty — set databaseExplorer.allowListedDatasources " +
            "(e.g. cms=repository) on the QA cell and restart Jetty",
        );
      }

      const openFirst = page.locator(`[data-testid="${TEST_IDS.openDatasource}"]`).first();
      const dsId = ((await openFirst.getAttribute("data-dbx-ds")) || "").trim();
      expect(dsId).toMatch(SAFE_ID_RE);
      await page
        .locator(catalogOpenByExactName(TEST_IDS.openDatasource, "data-dbx-ds", dsId))
        .click();

      const browse = page.locator(`[data-testid="${TEST_IDS.browse}"]`);
      await expect(browse).toBeVisible({ timeout: 20_000 });
      const tablesTable = page.locator(`[data-testid="${TEST_IDS.tablesTable}"]`);
      await expect(tablesTable).toBeVisible({ timeout: 20_000 });

      const openTable = page.locator(`[data-testid="${TEST_IDS.openTable}"]`).first();
      await expect(openTable).toBeVisible();
      const tableName = ((await openTable.getAttribute("data-dbx-name")) || "").trim();
      expect(tableName.length).toBeGreaterThan(0);
      const escapedTable = tableName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const columnsRe = new RegExp(
        `/services/databaseexplorer/${dsId}/tables/${escapedTable}/columns(?:[/?#]|$)`,
        "i",
      );
      const columnsGet = page.waitForResponse(
        (r) => columnsRe.test(r.url()) && r.request().method() === "GET",
        { timeout: 30_000 },
      );
      await page
        .locator(catalogOpenByExactName(TEST_IDS.openTable, "data-dbx-name", tableName))
        .click();
      const columnsResp = await columnsGet;
      expect(columnsResp.status(), "columns status").toBe(200);

      const detail = page.locator(`[data-testid="${TEST_IDS.tableDetail}"]`);
      await expect(detail).toBeVisible({ timeout: 20_000 });
      await expect(detail).toHaveAttribute("data-dbx-name", tableName);
      await expect(
        page.locator(`[data-testid="${TEST_IDS.columnsTable}"]`),
      ).toBeVisible({ timeout: 20_000 });
      await expect(
        page.locator('[data-testid="developer-dbx-column-name"]').first(),
      ).toBeVisible();

      const previewButton = page.locator(`[data-testid="${TEST_IDS.previewButton}"]`);
      await expect(previewButton).toBeVisible();
      const escapedDs = dsId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const previewRe = new RegExp(
        `/services/databaseexplorer/${escapedDs}/tables/${escapedTable}/preview(?:[/?#]|$)`,
        "i",
      );
      const previewGet = page.waitForResponse(
        (r) => previewRe.test(r.url()) && r.request().method() === "GET",
        { timeout: 30_000 },
      );
      await previewButton.click();
      const previewResp = await previewGet;
      expect(previewResp.status(), "preview status").toBe(200);

      const previewTable = page.locator(`[data-testid="${TEST_IDS.previewTable}"]`);
      const previewEmpty = page.locator(`[data-testid="${TEST_IDS.previewEmpty}"]`);
      await expect(previewTable.or(previewEmpty).first()).toBeVisible({
        timeout: 20_000,
      });

      await page.locator(`[data-testid="${TEST_IDS.backTables}"]`).click();
      await expect(
        page.locator(`[data-testid="${TEST_IDS.tablesTable}"]`),
      ).toBeVisible({ timeout: 20_000 });

      await expect(page.locator('[data-testid="developer-dbx-sql"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="developer-dbx-ddl"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="developer-dbx-save"]')).toHaveCount(0);

      expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
      expect(
        unexpectedConsoleErrors(consoleErrors),
        `console error: ${unexpectedConsoleErrors(consoleErrors).join(" | ")}`,
      ).toEqual([]);
    },
  );
});
