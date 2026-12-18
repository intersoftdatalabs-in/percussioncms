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
 * Developer Pipelines multi-table SQL mutations + atomic fan-out (TXN-02, #8404,
 * parent #1690).
 *
 * Admin authors a multi-table UPDATE resource in the detail panel: two SQL
 * backend tables + join, qualified COLUMN mappings, table-qualified updater
 * keys (`L.TYPE, L.NAME, X.TYPE`), and transaction scope `all`. The UI shows the
 * multi-table qualified-key guidance, rejects bare mangled keys (400), and
 * prefills the saved policy. A live H2 execute then targets the seeded
 * `PSX_ADMINLOOKUP` row (`TYPE=role, NAME=sys_community`) plus a missing second
 * table so the second plan fails; under `transactionMode=all` the first table's
 * write rolls back, proven by comparing a query resource's value before/after.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… TEST_DB_TYPE=h2 \
 *     TEST_PRODUCT=cms \
 *     npm run test:surface -- --path tests/developer-pipelines-multi-table-mutations.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL, adminBasicAuthHeaders } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");
const {
  developerDatabaseExplorerRestUrl,
  unwrapDatabaseExplorerDatasources,
} = require("./helpers/developer-database-explorer-surface");

async function resolveDatasourceId(request) {
  const headers = {
    ...adminBasicAuthHeaders(),
    Accept: "application/json",
  };
  const res = await request.get(developerDatabaseExplorerRestUrl(BASE_URL), { headers });
  expect(res.status(), `Database Explorer catalog status ${res.status()}`).toBeLessThan(300);
  const datasources = unwrapDatabaseExplorerDatasources(await res.json());
  expect(
    datasources.length,
    "databaseExplorer.allowListedDatasources must list at least one datasource on this H2 cell",
  ).toBeGreaterThan(0);
  return String(datasources[0].id);
}

function developerPipelinesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "pipelines",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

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

function assertConsoleClean(pageErrors, consoleErrors) {
  expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
  const unexpectedConsole = consoleErrors.filter(
    (t) => !/Failed to load resource/i.test(t) && !/favicon/i.test(t),
  );
  expect(
    unexpectedConsole,
    `console error: ${unexpectedConsole.join(" | ")}`,
  ).toEqual([]);
}

async function openPipelinesCatalog(page) {
  await page.goto(developerPipelinesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-pipe-panel"]');
  const empty = page.locator('[data-testid="developer-pipe-empty"]');
  const listError = page.locator('[data-testid="developer-pipe-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer pipelines catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  if (await empty.isVisible()) {
    throw new Error("Developer pipelines catalog empty on H2 (expected applications)");
  }
  await expect(page.locator('[data-testid="developer-pipe-table"]')).toBeVisible();
}

async function resolvePipelineAppName(page) {
  const preferred = (process.env.PIPELINE_APP_NAME || "").trim();
  if (preferred) {
    return preferred;
  }
  const opens = page.locator('[data-testid="developer-pipe-open"][data-pipe-name]');
  await expect(opens.first()).toBeVisible({ timeout: 20_000 });
  const count = await opens.count();
  const names = [];
  for (let i = 0; i < count; i++) {
    const name = ((await opens.nth(i).getAttribute("data-pipe-name")) || "").trim();
    if (name) names.push(name);
  }
  if (names.length === 0) {
    throw new Error("No pipeline open controls with data-pipe-name");
  }
  const sysPreferred = names.find((n) => /^sys_/i.test(n));
  return sysPreferred || names[0];
}

async function openPipelineDetail(page, name) {
  const open = page.locator(
    catalogOpenByExactName("developer-pipe-open", "data-pipe-name", name),
  );
  await expect(open, `expected catalog open for ${name}`).toBeVisible({
    timeout: 20_000,
  });
  await open.click();
  await expect(page.locator('[data-testid="developer-pipe-detail"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="developer-pipe-detail-loading"]')).toHaveCount(0, {
    timeout: 30_000,
  });
  const detailError = page.locator('[data-testid="developer-pipe-detail-error"]');
  if (await detailError.isVisible()) {
    throw new Error(`Pipeline detail error: ${(await detailError.innerText()).trim()}`);
  }
}

async function waitForFreshResourceForm(page) {
  await expect(page.locator('[data-testid="developer-pipe-sql-table-name-0"]')).toHaveValue("", {
    timeout: 15_000,
  });
}

async function saveSqlTank(page) {
  const saveWait = page.waitForResponse(
    (r) =>
      /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/sqlBackendTank(?:\?|$)/i.test(
        r.url(),
      ) && r.request().method() === "PUT",
    { timeout: 45_000 },
  );
  await page.locator('[data-testid="developer-pipe-sql-tank-save"]').click();
  const resp = await saveWait;
  expect(resp.status(), `sql tank save status ${resp.status()}`).toBe(200);
  await expect(page.locator('[data-testid="developer-pipe-sql-tank-notice"]')).toBeVisible({
    timeout: 15_000,
  });
}

async function normalizeMapperRows(page, count) {
  await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
  await expect(page.locator('[data-testid="developer-pipe-mapper-doc-0"]')).toBeVisible({
    timeout: 15_000,
  });
  for (;;) {
    const current = await page
      .locator('[data-testid^="developer-pipe-mapper-doc-"]')
      .count();
    if (current <= count) break;
    await page.locator(`[data-testid="developer-pipe-mapper-remove-${count}"]`).click();
  }
  while (
    (await page.locator('[data-testid^="developer-pipe-mapper-doc-"]').count()) < count
  ) {
    await page.locator('[data-testid="developer-pipe-mapper-add"]').click();
  }
}

async function fillMapperRows(page, rows) {
  for (let i = 0; i < rows.length; i += 1) {
    await page.locator(`[data-testid="developer-pipe-mapper-doc-${i}"]`).fill(rows[i][0]);
    await page
      .locator(`[data-testid="developer-pipe-mapper-backend-${i}"]`)
      .fill(rows[i][1]);
    await page
      .locator(`[data-testid="developer-pipe-mapper-kind-${i}"]`)
      .selectOption("COLUMN");
  }
}

async function saveMapper(page) {
  const wait = page.waitForResponse(
    (r) =>
      /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/mapper(?:\?|$)/i.test(
        r.url(),
      ) && r.request().method() === "PUT",
    { timeout: 45_000 },
  );
  await page.locator('[data-testid="developer-pipe-mapper-save"]').click();
  const resp = await wait;
  expect(resp.status(), `mapper save status ${resp.status()}`).toBe(200);
  await expect(page.locator('[data-testid="developer-pipe-mapper-notice"]')).toBeVisible({
    timeout: 15_000,
  });
}

async function attachDatasourceBackend(page, datasourceId) {
  await page.locator('[data-testid="developer-pipe-tab-io"]').click();
  await page.locator('[data-testid="developer-pipe-datasource-id"]').fill(datasourceId);
  const wait = page.waitForResponse(
    (r) =>
      /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/datasourceBackend(?:\?|$)/i.test(
        r.url(),
      ) && r.request().method() === "PUT",
    { timeout: 45_000 },
  );
  await page.locator('[data-testid="developer-pipe-tab-io"]').click();
  await page.locator('[data-testid="developer-pipe-datasource-save"]').click();
  const resp = await wait;
  expect(resp.status(), `datasource save status ${resp.status()}`).toBe(200);
  await expect(page.locator('[data-testid="developer-pipe-datasource-notice"]')).toBeVisible({
    timeout: 15_000,
  });
}

function unwrapExecute(payload) {
  if (payload == null || typeof payload !== "object") return {};
  return (
    payload.PipelineExecuteResult ??
    payload.pipelineExecuteResult ??
    payload
  );
}

async function executeResource(request, appName, resourceName, body) {
  const headers = {
    ...adminBasicAuthHeaders(),
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  const res = await request.post(
    `${BASE_URL}/Rhythmyx/services/pipelines/${encodeURIComponent(
      appName,
    )}/resources/${encodeURIComponent(resourceName)}/execute`,
    {
      headers,
      data: { PipelineExecuteRequest: body },
    },
  );
  const payload = await res.json().catch(() => null);
  return { status: res.status(), body: unwrapExecute(payload), raw: payload };
}

test.describe("Developer Pipelines multi-table SQL mutations (#8404 / TXN-02)", () => {
  test(
    "Admin authors qualified multi-table keys and transactionMode=all rolls back first table on H2",
    { tag: ["@developer", "@pipelines", "@multi-table-mutations"] },
    async ({ page, request }) => {
      test.setTimeout(360_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);
      const suffix = String(Date.now() % 100000000).padStart(8, "0");
      const updateResource = `mtupd${suffix}`;
      const queryResource = `mtq${suffix}`;
      const missingTable = `MT_MISSING_${suffix}`;
      const marker = `rollback-marker-${suffix}`;

      await loginAsAdmin(page);
      await openPipelinesCatalog(page);
      const appName = await resolvePipelineAppName(page);
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();

      // ---- Query resource to read the seeded PSX_ADMINLOOKUP row before/after ----
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-resource"]').fill(queryResource);
      await expect(
        page.locator('[data-testid="developer-pipe-invoke-resource"]'),
      ).toHaveValue(queryResource);
      await waitForFreshResourceForm(page);
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await page.locator('[data-testid="developer-pipe-sql-table-alias-0"]').fill("L");
      await page
        .locator('[data-testid="developer-pipe-sql-table-name-0"]')
        .fill("PSX_ADMINLOOKUP");
      await saveSqlTank(page);
      await normalizeMapperRows(page, 3);
      await fillMapperRows(page, [
        ["lType", "L.TYPE"],
        ["lName", "L.NAME"],
        ["lCatalog", "L.CATALOGURL"],
      ]);
      await saveMapper(page);
      // Bind the allow-listed H2 datasource so the SQL runtime executes on the
      // CMS database instead of the unconfigured fallback adapter.
      await attachDatasourceBackend(page, await resolveDatasourceId(request));

      const before = await executeResource(request, appName, queryResource, {
        params: { TYPE: "role", NAME: "sys_community" },
      });
      expect(before.status, `query before status ${before.status}`).toBe(200);
      const beforeRows = before.body.rows || [];
      expect(
        beforeRows.length,
        `seeded PSX_ADMINLOOKUP row must be queryable: ${JSON.stringify(before.raw)}`,
      ).toBeGreaterThan(0);
      expect(String(beforeRows[0].lType)).toBe("role");
      const beforeCatalog = beforeRows[0].lCatalog ?? null;

      // ---- Multi-table UPDATE resource authored through UI ----
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-resource"]').fill(updateResource);
      await expect(
        page.locator('[data-testid="developer-pipe-invoke-resource"]'),
      ).toHaveValue(updateResource);
      await waitForFreshResourceForm(page);
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await page.locator('[data-testid="developer-pipe-sql-table-alias-0"]').fill("L");
      await page
        .locator('[data-testid="developer-pipe-sql-table-name-0"]')
        .fill("PSX_ADMINLOOKUP");
      await page.locator('[data-testid="developer-pipe-sql-table-add"]').click();
      await page.locator('[data-testid="developer-pipe-sql-table-alias-1"]').fill("X");
      await page
        .locator('[data-testid="developer-pipe-sql-table-name-1"]')
        .fill(missingTable);
      await page.locator('[data-testid="developer-pipe-sql-join-add"]').click();
      await page
        .locator('[data-testid="developer-pipe-sql-join-type-0"]')
        .selectOption("INNER");
      await page.locator('[data-testid="developer-pipe-sql-join-left-0"]').fill("L.TYPE");
      await page.locator('[data-testid="developer-pipe-sql-join-right-0"]').fill("X.TYPE");
      await saveSqlTank(page);

      await normalizeMapperRows(page, 5);
      await fillMapperRows(page, [
        ["lType", "L.TYPE"],
        ["lName", "L.NAME"],
        ["lCatalog", "L.CATALOGURL"],
        ["xType", "X.TYPE"],
        ["xNote", "X.NOTE"],
      ]);
      await saveMapper(page);

      // Qualified updater keys persist; bare keys fail closed (400). The
      // multi-table guidance and qualified placeholder appear in the editor.
      await expect(page.locator('[data-testid="developer-pipe-updater-key-multi-hint"]')).toBeVisible(
        { timeout: 15_000 },
      );
      await expect(page.locator('[data-testid="developer-pipe-updater-key-multi-hint"]')).toContainText(
        "alias.column",
      );
      await page.locator('[data-testid="developer-pipe-updater-allow-update"]').check();
      await page
        .locator('[data-testid="developer-pipe-updater-key-columns"]')
        .fill("L.TYPE, L.NAME, X.TYPE");
      const updaterWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/updater(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await page.locator('[data-testid="developer-pipe-updater-save"]').click();
      const updaterResp = await updaterWait;
      expect(updaterResp.status(), `updater save status ${updaterResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-updater-notice"]')).toBeVisible({
        timeout: 15_000,
      });

      await page
        .locator('[data-testid="developer-pipe-updater-key-columns"]')
        .fill("TYPE, NAME");
      const badWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/updater(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await page.locator('[data-testid="developer-pipe-updater-save"]').click();
      const badResp = await badWait;
      expect(badResp.status(), `bare key status ${badResp.status()}`).toBe(400);
      await expect(page.locator('[data-testid="developer-pipe-updater-error"]')).toContainText(
        /qualified/i,
      );

      await page.locator('[data-testid="developer-pipe-tx-scope-mode"]').selectOption("all");
      const txWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/transactionMode(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-tx-scope-save"]').click();
      const txResp = await txWait;
      expect(txResp.status(), `tx mode save status ${txResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-tx-scope-notice"]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.locator('[data-testid="developer-pipe-tx-scope-multi-hint"]')).toContainText(
        /roll back every table/i,
      );
      // Attach the allow-listed datasource AFTER the updater keys are saved so
      // the live unique-index metadata validation is not re-run against the
      // deliberately missing second table; putSqlBackendTank only rechecks
      // mapped-column key shape here.
      await attachDatasourceBackend(page, await resolveDatasourceId(request));

      // ---- Atomic fan-out on H2: first table updates PSX_ADMINLOOKUP, second
      // table is missing so its UPDATE fails; transactionMode=all rolls back. ----
      const failed = await executeResource(request, appName, updateResource, {
        operation: "update",
        rows: [
          {
            TYPE: "role",
            NAME: "sys_community",
            CATALOGURL: marker,
            NOTE: "x",
          },
        ],
      });
      expect(
        failed.status,
        `second-table failure must fail execute: ${JSON.stringify(failed.raw)}`,
      ).toBe(400);

      const after = await executeResource(request, appName, queryResource, {
        params: { TYPE: "role", NAME: "sys_community" },
      });
      expect(after.status, `query after status ${after.status}`).toBe(200);
      const afterRows = after.body.rows || [];
      expect(afterRows.length).toBeGreaterThan(0);
      expect(
        afterRows[0].lCatalog ?? null,
        "transactionMode=all must roll back the first table write",
      ).toBe(beforeCatalog);

      await page.screenshot({
        path: "test-results/live-proof-8404-multi-table-mutations.png",
      });
      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
