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
 * Developer Pipelines design-time catalog pickers, live DB introspection,
 * Guess auto-mapping, create-from-table, and unique-index key validation
 * (#8352, parent #1690).
 *
 * Admin opens Developer → Pipelines detail, proves the datasource/table/column
 * pickers load live Database Explorer metadata, creates a resource from a real
 * H2 table (POST /resources/fromTable), runs Guess (POST /mapper/guess), saves
 * the guessed mappings, then proves updater key validation against JDBC
 * primary-key metadata: a primary-key column saves (200), a non-unique column
 * fails closed (400), and the UI shows the catalog primary-key hint.
 *
 * Requires `databaseExplorer.allowListedDatasources` on the QA cell (e.g.
 * `cms=repository`); fresh `perc-devctl qa-up` H2 cells seed it
 * automatically (#8462) — set it manually on dev-mode cells. Empty
 * catalog is a setup failure, not a skip.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… TEST_DB_TYPE=h2 \
 *     TEST_PRODUCT=cms \
 *     npm run test:surface -- --path tests/developer-pipelines-catalog-pickers.spec.js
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

function unwrapNamedList(payload, names) {
  if (payload == null) return [];
  if (Array.isArray(payload)) return payload;
  if (typeof payload !== "object") return [];
  for (const name of names) {
    const raw = payload[name];
    if (Array.isArray(raw)) return raw;
    if (raw && typeof raw === "object") return [raw];
  }
  return typeof payload.name === "string" ? [payload] : [];
}

async function adminJson(request, url) {
  const headers = { ...adminBasicAuthHeaders(), Accept: "application/json" };
  const res = await request.get(url, { headers });
  return { status: res.status(), body: await res.json().catch(() => null) };
}

async function resolveLiveTableFixture(request) {
  const restBase = developerDatabaseExplorerRestUrl(BASE_URL);
  const dsRes = await adminJson(request, restBase);
  expect(dsRes.status, `Database Explorer catalog status ${dsRes.status}`).toBeLessThan(300);
  const datasources = unwrapDatabaseExplorerDatasources(dsRes.body);
  expect(
    datasources.length,
    "databaseExplorer.allowListedDatasources must list at least one datasource on this H2 cell",
  ).toBeGreaterThan(0);
  const datasourceId = String(datasources[0].id);

  const tablesRes = await adminJson(
    request,
    `${restBase}/${encodeURIComponent(datasourceId)}/tables`,
  );
  expect(tablesRes.status, `tables status ${tablesRes.status}`).toBeLessThan(300);
  const tables = unwrapNamedList(tablesRes.body, ["DatabaseExplorerTable", "tables"]).filter(
    (t) => t && typeof t.name === "string" && t.name.trim(),
  );
  expect(
    tables.length,
    `Database Explorer datasource ${datasourceId} must expose tables on this H2 cell`,
  ).toBeGreaterThan(0);

  for (const table of tables.slice(0, 60)) {
    const tableName = String(table.name).trim();
    const schemaQuery = table.schema ? `?schema=${encodeURIComponent(table.schema)}` : "";
    const colsRes = await adminJson(
      request,
      `${restBase}/${encodeURIComponent(datasourceId)}/tables/${encodeURIComponent(
        tableName,
      )}/columns${schemaQuery}`,
    );
    if (colsRes.status >= 300) continue;
    const columns = unwrapNamedList(colsRes.body, ["DatabaseExplorerColumn", "columns"]);
    // Prefer a single-column primary key: the key set is the row identity, so
    // one PK column covers the unique constraint as-is.
    const pkCols = columns
      .filter((c) => c && c.primaryKey === true && c.name)
      .map((c) => String(c.name));
    const nonPk = columns.find(
      (c) => c && c.primaryKey !== true && c.name && /^[A-Za-z][A-Za-z0-9_$#]*$/.test(c.name),
    );
    if (pkCols.length === 1 && nonPk) {
      return {
        datasourceId,
        tableName,
        primaryKeyColumn: pkCols[0],
        nonKeyColumn: String(nonPk.name),
      };
    }
  }
  throw new Error(
    "No H2 table with a single-column primary key and a non-key column found via Database Explorer REST",
  );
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
  if (preferred) return preferred;
  const opens = page.locator('[data-testid="developer-pipe-open"][data-pipe-name]');
  await expect(opens.first()).toBeVisible({ timeout: 20_000 });
  const count = await opens.count();
  const names = [];
  for (let i = 0; i < count; i++) {
    const name = ((await opens.nth(i).getAttribute("data-pipe-name")) || "").trim();
    if (name) names.push(name);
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

async function selectOptionValues(selectLocator) {
  return selectLocator
    .locator("option")
    .evaluateAll((options) => options.map((o) => String(o.value || "")));
}

test.describe("Developer Pipelines catalog pickers + Guess + unique-index keys (#8352)", () => {
  test(
    "Live catalog pickers, create-from-table, Guess auto-map, PK vs non-unique updater keys",
    { tag: ["@developer", "@pipelines", "@catalog-pickers"] },
    async ({ page, request }) => {
      test.setTimeout(300_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);
      const fixture = await resolveLiveTableFixture(request);
      const resourceName = `catp${String(Date.now() % 100000000).padStart(8, "0")}`;

      await loginAsAdmin(page);
      await openPipelinesCatalog(page);
      const appName = await resolvePipelineAppName(page);
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();

      // ---- Live catalog pickers (Database Explorer) on the IO tab ----
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      const dsPick = page.locator('[data-testid="developer-pipe-datasource-pick"]');
      await expect
        .poll(async () => selectOptionValues(dsPick), { timeout: 30_000 })
        .toContain(fixture.datasourceId);
      await dsPick.selectOption(fixture.datasourceId);
      await expect(page.locator('[data-testid="developer-pipe-datasource-id"]')).toHaveValue(
        fixture.datasourceId,
      );

      const tablePick = page.locator('[data-testid="developer-pipe-sql-table-pick-0"]');
      await expect
        .poll(async () => selectOptionValues(tablePick), { timeout: 30_000 })
        .toContain(fixture.tableName);
      await tablePick.selectOption(fixture.tableName);
      await expect(page.locator('[data-testid="developer-pipe-sql-table-name-0"]')).toHaveValue(
        fixture.tableName,
      );

      // Filter predicate column picker loads columns for the selected live table.
      // The row keeps any stored alias; compute the effective qualifier from the UI.
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      const filterPick = page.locator(
        '[data-testid="developer-pipe-filter-pred-0-left-pick"]',
      );
      const aliasValue = (
        (await page.locator('[data-testid="developer-pipe-sql-table-alias-0"]').inputValue()) ||
        ""
      ).trim();
      const expectedQualified = `${aliasValue || fixture.tableName}.${fixture.primaryKeyColumn}`;
      await expect
        .poll(async () => selectOptionValues(filterPick), { timeout: 30_000 })
        .toContain(expectedQualified);
      await filterPick.selectOption(expectedQualified);
      await expect(
        page.locator('[data-testid="developer-pipe-filter-pred-0-left"]'),
      ).toHaveValue(expectedQualified);

      // ---- Create resource from DB table (live introspection) ----
      await page.locator('[data-testid="developer-pipe-tab-overview"]').click();
      const fromDs = page.locator('[data-testid="developer-pipe-from-table-ds-pick"]');
      await expect
        .poll(async () => selectOptionValues(fromDs), { timeout: 30_000 })
        .toContain(fixture.datasourceId);
      await fromDs.selectOption(fixture.datasourceId);
      const fromTable = page.locator('[data-testid="developer-pipe-from-table-table-pick"]');
      await expect
        .poll(async () => selectOptionValues(fromTable), { timeout: 30_000 })
        .toContain(fixture.tableName);

      // Refresh catalog also reloads the create-from-table datasource tables (#8461).
      // Both the I/O datasource catalog hook and the from-table hook request the same
      // /tables URL, so require at least two successful responses after the click.
      const tablesResponses = [];
      const onTablesResponse = (r) => {
        if (
          /\/databaseexplorer\/[^/?#]+\/tables(?:\?|$)/i.test(r.url()) &&
          r.request().method() === "GET"
        ) {
          tablesResponses.push(r.status());
        }
      };
      page.on("response", onTablesResponse);
      try {
        await page.locator('[data-testid="developer-pipe-tab-io"]').click();
        await page.locator('[data-testid="developer-pipe-catalog-refresh"]').click();
        await expect
          .poll(() => tablesResponses.length, { timeout: 30_000 })
          .toBeGreaterThanOrEqual(2);
      } finally {
        page.off("response", onTablesResponse);
      }
      expect(
        tablesResponses.every((status) => status < 300),
        `catalog refresh tables statuses ${tablesResponses.join(",")}`,
      ).toBe(true);
      await page.locator('[data-testid="developer-pipe-tab-overview"]').click();
      const fromTableAfterRefresh = page.locator(
        '[data-testid="developer-pipe-from-table-table-pick"]',
      );
      await expect
        .poll(async () => selectOptionValues(fromTableAfterRefresh), { timeout: 30_000 })
        .toContain(fixture.tableName);
      await fromTableAfterRefresh.selectOption(fixture.tableName);
      await page.locator('[data-testid="developer-pipe-from-table-name"]').fill(resourceName);
      const createWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/fromTable(?:\?|$)/i.test(r.url()) &&
          r.request().method() === "POST",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-from-table-create"]').click();
      const createResp = await createWait;
      expect(createResp.status(), `create from table status ${createResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-res-notice"]')).toContainText(
        resourceName,
        { timeout: 15_000 },
      );

      // ---- Guess auto-mapping (MAP-06) ----
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      // Guess maps both the PK column and a non-key column by name so both are
      // in the mapped backend universe when updater key validation runs.
      await page.locator('[data-testid="developer-pipe-mapper-guess-fields"]').fill(
        `${fixture.primaryKeyColumn}, ${fixture.nonKeyColumn}`,
      );
      const guessWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/mapper\/guess(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "POST",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-mapper-guess"]').click();
      const guessResp = await guessWait;
      expect(guessResp.status(), `mapper guess status ${guessResp.status()}`).toBe(200);
      const guessBody = await guessResp.json();
      const guessMapper =
        guessBody.PipelineMapper ?? guessBody.pipelineMapper ?? guessBody;
      let guessedRows = guessMapper.mappings ?? [];
      if (!Array.isArray(guessedRows)) guessedRows = [guessedRows];
      expect(
        guessedRows.some(
          (row) =>
            String(row.documentField || "") === fixture.primaryKeyColumn &&
            String(row.backend || "").toUpperCase().endsWith(`.${fixture.primaryKeyColumn.toUpperCase()}`),
        ),
        `Guess must map ${fixture.primaryKeyColumn} by name: ${JSON.stringify(guessedRows)}`,
      ).toBe(true);
      await expect(page.locator('[data-testid="developer-pipe-mapper-backend-0"]')).not.toHaveValue(
        "",
        { timeout: 15_000 },
      );
      await expect(page.locator('[data-testid="developer-pipe-mapper-notice"]')).toBeVisible();

      const mapperSaveWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/mapper(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-mapper-save"]').click();
      const mapperSaveResp = await mapperSaveWait;
      expect(
        mapperSaveResp.status(),
        `mapper save status ${mapperSaveResp.status()}`,
      ).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-mapper-notice"]')).toBeVisible({
        timeout: 15_000,
      });

      // ---- Updater key validation against live PK metadata (BDT-06 / UPD-03) ----
      // Wait for the background IR reload to settle before editing updater fields.
      await page.locator('[data-testid="developer-pipe-tab-overview"]').click();
      await expect(page.locator('[data-testid="developer-pipe-ir"]')).toContainText(
        fixture.primaryKeyColumn,
        { timeout: 20_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await page.locator('[data-testid="developer-pipe-updater-allow-update"]').setChecked(true);
      await expect(
        page.locator('[data-testid="developer-pipe-updater-key-catalog-hint"]'),
      ).toContainText(fixture.primaryKeyColumn, { timeout: 20_000 });
      await page.locator('[data-testid="developer-pipe-updater-key-columns"]').fill(
        fixture.primaryKeyColumn,
      );
      const goodKeyWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/updater(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-updater-save"]').click();
      const goodKeyResp = await goodKeyWait;
      expect(
        goodKeyResp.status(),
        `primary-key updater save status ${goodKeyResp.status()}`,
      ).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-updater-notice"]')).toBeVisible({
        timeout: 15_000,
      });

      // Non-unique mapped column fails closed against JDBC unique-index metadata.
      await page.locator('[data-testid="developer-pipe-updater-key-columns"]').fill(
        fixture.nonKeyColumn,
      );
      const badKeyWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/updater(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-updater-save"]').click();
      const badKeyResp = await badKeyWait;
      expect(
        badKeyResp.status(),
        `non-unique key must fail closed (400), was ${badKeyResp.status()}`,
      ).toBe(400);
      await expect(page.locator('[data-testid="developer-pipe-updater-error"]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.locator('[data-testid="developer-pipe-updater-error"]')).toContainText(
        /unique index|primary key/i,
      );

      await page.screenshot({
        path: "test-results/live-proof-8352-catalog-pickers.png",
      });

      assertConsoleClean(pageErrors, consoleErrors);
    },
  );

  test(
    "Create-from-table surfaces the catalog note when tables fail to load (#8461)",
    { tag: ["@developer", "@pipelines", "@catalog-pickers"] },
    async ({ page, request }) => {
      test.setTimeout(180_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);
      const fixture = await resolveLiveTableFixture(request);
      await loginAsAdmin(page);
      await openPipelinesCatalog(page);
      const appName = await resolvePipelineAppName(page);
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();
      await page.route(
        /\/databaseexplorer\/[^/?#]+\/tables(?:\?|$)/i,
        (route) =>
          route.fulfill({
            status: 503,
            contentType: "application/json",
            body: JSON.stringify({ message: "catalog unavailable" }),
          }),
      );
      try {
        const fromDs = page.locator('[data-testid="developer-pipe-from-table-ds-pick"]');
        await expect
          .poll(async () => selectOptionValues(fromDs), { timeout: 30_000 })
          .toContain(fixture.datasourceId);
        await fromDs.selectOption(fixture.datasourceId);
        await expect(
          page.locator('[data-testid="developer-pipe-from-table-error"]'),
        ).toBeVisible({ timeout: 30_000 });
        await expect(
          page.locator('[data-testid="developer-pipe-from-table-error"]'),
        ).toContainText(/Could not load the live catalog|perc\.ui\.developer@/i);
      } finally {
        await page.unroute(/\/databaseexplorer\/[^/?#]+\/tables(?:\?|$)/i);
      }
      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
