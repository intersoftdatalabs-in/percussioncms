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
 * Developer Pipelines update-direction mapping conditions/transforms (MAP-03..05), full
 * Value-system hook bindings (HOK-03, CND-03), resource duplicate (UI-P-06), and JSON Schema /
 * sample JSON bootstrap (#8552 / parent #1690).
 *
 * Admin authors an UPDATE resource on the seeded H2 `PSX_ADMINLOOKUP` table with a transformed
 * `LIMITTOLIST` column gated by `TYPE == qa` and an always-suppressed `CATEGORY` column
 * (`TYPE == nope`). Execute inserts a unique row (uppercase transform applied, suppressed column
 * omitted), then updates it (transform re-applied on SET), and deletes it for cleanup. Next the
 * Admin authors a post hook conditioned on `user.admin == true` with USER_CONTEXT, HEADER, COOKIE,
 * CMS_ITEM_STATUS, and DATE bindings, saves and reloads it, and Test invoke shows `hook.actor`,
 * `hook.ua`, and `hook.stamp` in the result meta. Finally the Admin duplicates a resource via
 * `POST .../copy` and creates two resources via **Bootstrap schema** (`SAMPLE_JSON` and
 * `JSON_SCHEMA`) whose inline Page Data Tank schema is enabled and hydrated in the editor.
 *
 * Surface-filtered QA:
 * <pre>
 *   python docker/scripts/perc-devctl.py qa-up --cell-suffix 8552
 *   python docker/scripts/perc-devctl.py qa-health --cell-suffix 8552
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… PERC_QA_CELL_SUFFIX=8552 ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-pipelines-write-hooks-resource-copy.spec.js
 *   python docker/scripts/perc-devctl.py qa-down --cell-suffix 8552
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL, adminBasicAuthHeaders } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");
const {
  developerDatabaseExplorerRestUrl,
  unwrapDatabaseExplorerDatasources,
} = require("./helpers/developer-database-explorer-surface");

const BUNDLED_HTTP = "http://127.0.0.1/pipeline-http-fixture";
const MARK_RESULT_EXIT = "builtin/pipeline/sys_markResult";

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

async function selectResource(page, name) {
  await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
  const input = page.locator('[data-testid="developer-pipe-invoke-resource"]');
  await input.fill(name);
  await expect(input).toHaveValue(name);
}

async function waitForFreshSqlForm(page) {
  await expect(page.locator('[data-testid="developer-pipe-sql-table-name-0"]')).toHaveValue("", {
    timeout: 15_000,
  });
}

async function saveSqlTank(page, table) {
  await page.locator('[data-testid="developer-pipe-tab-io"]').click();
  await page.locator('[data-testid="developer-pipe-sql-table-alias-0"]').fill("L");
  await page.locator('[data-testid="developer-pipe-sql-table-name-0"]').fill(table);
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
    const row = rows[i];
    await page.locator(`[data-testid="developer-pipe-mapper-doc-${i}"]`).fill(row.doc);
    await page.locator(`[data-testid="developer-pipe-mapper-backend-${i}"]`).fill(row.backend);
    await page.locator(`[data-testid="developer-pipe-mapper-kind-${i}"]`).selectOption("COLUMN");
    await page.locator(`[data-testid="developer-pipe-mapper-transform-${i}"]`).selectOption(
      row.transform || "",
    );
    await page.locator(`[data-testid="developer-pipe-mapper-args-${i}"]`).fill(row.args || "");
    await page
      .locator(`[data-testid="developer-pipe-mapper-condition-${i}"]`)
      .fill(row.condition || "");
  }
}

async function saveMapper(page) {
  const wait = page.waitForResponse(
    (r) =>
      /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/mapper(?:\?|$)/i.test(r.url()) &&
      r.request().method() === "PUT",
    { timeout: 45_000 },
  );
  await page.locator('[data-testid="developer-pipe-mapper-save"]').click();
  const resp = await wait;
  expect(resp.status(), `mapper save status ${resp.status()}`).toBe(200);
  await expect(page.locator('[data-testid="developer-pipe-mapper-notice"]')).toBeVisible({
    timeout: 15_000,
  });
}

async function saveUpdater(page) {
  await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
  const insert = page.locator('[data-testid="developer-pipe-updater-allow-insert"]');
  const update = page.locator('[data-testid="developer-pipe-updater-allow-update"]');
  const del = page.locator('[data-testid="developer-pipe-updater-allow-delete"]');
  if (!(await insert.isChecked())) await insert.check();
  if (!(await update.isChecked())) await update.check();
  if (!(await del.isChecked())) await del.check();
  await page.locator('[data-testid="developer-pipe-updater-key-columns"]').fill("ID");
  const updaterWait = page.waitForResponse(
    (r) =>
      /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/updater(?:\?|$)/i.test(
        r.url(),
      ) && r.request().method() === "PUT",
    { timeout: 45_000 },
  );
  await page.locator('[data-testid="developer-pipe-updater-save"]').click();
  const resp = await updaterWait;
  expect(resp.status(), `updater save status ${resp.status()}`).toBe(200);
  await expect(page.locator('[data-testid="developer-pipe-updater-notice"]')).toBeVisible({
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
  return payload.PipelineExecuteResult ?? payload.pipelineExecuteResult ?? payload;
}

function unwrapIr(payload) {
  if (payload == null || typeof payload !== "object") return {};
  return payload.PipelineIrDocument ?? payload.pipelineIrDocument ?? payload;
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

async function getPipelineIr(request, appName) {
  const headers = { ...adminBasicAuthHeaders(), Accept: "application/json" };
  const res = await request.get(
    `${BASE_URL}/Rhythmyx/services/pipelines/${encodeURIComponent(appName)}/ir`,
    { headers },
  );
  expect(res.status(), `GET IR status ${res.status()}`).toBe(200);
  return unwrapIr(await res.json());
}

async function clearPhaseHooks(page, phase) {
  for (let guard = 0; guard < 20; guard++) {
    const remove = page.locator(`[data-testid="developer-pipe-hooks-${phase}-0-remove"]`);
    if ((await remove.count()) === 0) {
      return;
    }
    await remove.first().click();
  }
}

async function fillHookParam(page, prefix, index, { name, value, source, type }) {
  await page.locator(`[data-testid="${prefix}-param-${index}-name"]`).fill(name);
  await page.locator(`[data-testid="${prefix}-param-${index}-value"]`).fill(value);
  await page.locator(`[data-testid="${prefix}-param-${index}-source"]`).selectOption(source);
  await page.locator(`[data-testid="${prefix}-param-${index}-type"]`).selectOption(type);
}

test.describe("Developer Pipelines write mappings, Value-system hooks, duplicate & schema bootstrap (#8552)", () => {
  test(
    "H2 live proof: update-direction transforms, Value-system hook bindings, resource copy, schema bootstrap",
    { tag: ["@developer", "@pipelines", "@write-hooks-resource-copy"] },
    async ({ page, request }) => {
      test.setTimeout(420_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);
      const suffix = String(Date.now() % 100000000).padStart(8, "0");
      const queryResource = `wq${suffix}`;
      const updateResource = `wu${suffix}`;
      const hookResource = `wh${suffix}`;
      const sampleResource = `ws${suffix}`;
      const schemaResource = `wj${suffix}`;
      const duplicateResource = `${queryResource}Copy`;
      const probeId = Number(`9${suffix.slice(-7)}`);
      const datasourceId = await resolveDatasourceId(request);

      await loginAsAdmin(page);
      await openPipelinesCatalog(page);
      const appName = await resolvePipelineAppName(page);
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();

      // ---- 1. Query resource + UPDATE resource with conditions/transforms on SQL writes ----
      await selectResource(page, queryResource);
      await waitForFreshSqlForm(page);
      await saveSqlTank(page, "PSX_ADMINLOOKUP");
      await normalizeMapperRows(page, 5);
      await fillMapperRows(page, [
        { doc: "id", backend: "L.ID" },
        { doc: "lType", backend: "L.TYPE" },
        { doc: "lName", backend: "L.NAME" },
        { doc: "lLimit", backend: "L.LIMITTOLIST" },
        { doc: "lCategory", backend: "L.CATEGORY" },
      ]);
      await saveMapper(page);
      await attachDatasourceBackend(page, datasourceId);

      await selectResource(page, updateResource);
      await waitForFreshSqlForm(page);
      await saveSqlTank(page, "PSX_ADMINLOOKUP");
      await normalizeMapperRows(page, 5);
      await fillMapperRows(page, [
        { doc: "id", backend: "L.ID" },
        { doc: "lType", backend: "L.TYPE" },
        { doc: "lName", backend: "L.NAME" },
        {
          doc: "lLimit",
          backend: "L.LIMITTOLIST",
          transform: "upper",
          condition: "TYPE == qa",
        },
        { doc: "lCategory", backend: "L.CATEGORY", condition: "TYPE == nope" },
      ]);
      await saveMapper(page);
      await saveUpdater(page);
      await attachDatasourceBackend(page, datasourceId);

      // INSERT: upper transform applied; false condition omits CATEGORY column.
      const inserted = await executeResource(request, appName, updateResource, {
        operation: "insert",
        rows: [
          {
            ID: probeId,
            TYPE: "qa",
            NAME: `qa-${suffix}`,
            LIMITTOLIST: "y",
            CATEGORY: "should-not-apply",
          },
        ],
      });
      expect(inserted.status, `insert status: ${JSON.stringify(inserted.raw)}`).toBe(200);

      const afterInsert = await executeResource(request, appName, queryResource, {
        params: { ID: probeId },
      });
      expect(afterInsert.status, `query after insert status ${afterInsert.status}`).toBe(200);
      const insertRows = afterInsert.body.rows || [];
      expect(insertRows.length, `inserted row must be queryable: ${JSON.stringify(afterInsert.raw)}`)
        .toBeGreaterThan(0);
      expect(String(insertRows[0].lLimit)).toBe("Y");
      expect(insertRows[0].lCategory ?? null, "false-condition column must remain omitted").toBeNull();

      // UPDATE: SET column transform re-applied; false-condition column still omitted.
      const updated = await executeResource(request, appName, updateResource, {
        operation: "update",
        rows: [
          {
            ID: probeId,
            TYPE: "qa",
            NAME: `qa-${suffix}`,
            LIMITTOLIST: "n",
            CATEGORY: "still-should-not-apply",
          },
        ],
      });
      expect(updated.status, `update status: ${JSON.stringify(updated.raw)}`).toBe(200);
      const afterUpdate = await executeResource(request, appName, queryResource, {
        params: { ID: probeId },
      });
      expect(afterUpdate.status, `query after update status ${afterUpdate.status}`).toBe(200);
      const updateRows = afterUpdate.body.rows || [];
      expect(updateRows.length).toBeGreaterThan(0);
      expect(String(updateRows[0].lLimit)).toBe("N");
      expect(updateRows[0].lCategory ?? null).toBeNull();

      const deleted = await executeResource(request, appName, updateResource, {
        operation: "delete",
        rows: [{ ID: probeId }],
      });
      expect(deleted.status, `delete cleanup status: ${JSON.stringify(deleted.raw)}`).toBe(200);

      // ---- 2. Value-system hook bindings (HOK-03, CND-03) ----
      await selectResource(page, hookResource);
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await expect(page.locator('[data-testid="developer-pipe-http-adapter"]')).toBeVisible();
      await page.locator('[data-testid="developer-pipe-http-adapter"]').selectOption("HTTP");
      await page.locator('[data-testid="developer-pipe-http-url"]').fill(BUNDLED_HTTP);
      const tankWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/backendTank(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await page.locator('[data-testid="developer-pipe-http-save"]').click();
      const tankResp = await tankWait;
      expect(tankResp.status(), `HTTP tank save status ${tankResp.status()}`).toBe(200);

      await clearPhaseHooks(page, "pre");
      await clearPhaseHooks(page, "post");
      await page.locator('[data-testid="developer-pipe-hooks-post-add"]').click();
      await page
        .locator('[data-testid="developer-pipe-hooks-post-0-extension"]')
        .fill(MARK_RESULT_EXIT);
      await page.locator('[data-testid="developer-pipe-hooks-post-0-name"]').fill("value-stamp");
      await page
        .locator('[data-testid="developer-pipe-hooks-post-0-condition"]')
        .fill("user.admin == true");
      const postPrefix = "developer-pipe-hooks-post-0";
      const hookParams = [
        { name: "actor", value: "name", source: "USER_CONTEXT", type: "STRING" },
        { name: "ua", value: "User-Agent", source: "HEADER", type: "STRING" },
        { name: "sess", value: "JSESSIONID", source: "COOKIE", type: "STRING" },
        { name: "state", value: "STATES.STATENAME", source: "CMS_ITEM_STATUS", type: "STRING" },
        { name: "stamp", value: "2026-01-15T10:30:00Z", source: "LITERAL", type: "DATE" },
      ];
      for (let i = 0; i < hookParams.length; i += 1) {
        await page.locator(`[data-testid="${postPrefix}-param-add"]`).click();
        await fillHookParam(page, postPrefix, i, hookParams[i]);
      }
      const hooksSaveWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/hooks(?:\?|$)/i.test(r.url()) &&
          r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-hooks-save"]').click();
      const hooksSaveResp = await hooksSaveWait;
      expect(hooksSaveResp.status(), `hooks save status ${hooksSaveResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-hooks-notice"]')).toBeVisible({
        timeout: 15_000,
      });

      // Reload persistence of Value-system source/type pickers.
      await page.locator('[data-testid="developer-pipe-back"]').click();
      await expect(page.locator('[data-testid="developer-pipe-panel"]')).toBeVisible({
        timeout: 20_000,
      });
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-resource"]').fill(hookResource);
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await expect(
        page.locator('[data-testid="developer-pipe-hooks-post-0-param-0-source"]'),
      ).toHaveValue("USER_CONTEXT", { timeout: 20_000 });
      await expect(
        page.locator('[data-testid="developer-pipe-hooks-post-0-param-0-value"]'),
      ).toHaveValue("name");
      await expect(
        page.locator('[data-testid="developer-pipe-hooks-post-0-param-4-type"]'),
      ).toHaveValue("DATE");
      await expect(
        page.locator('[data-testid="developer-pipe-hooks-post-0-condition"]'),
      ).toHaveValue("user.admin == true");

      // Test invoke with confirm: post hook stamps actor / ua / date meta from Value system.
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await expect(page.locator('[data-testid="developer-pipe-invoke-body"]')).toBeVisible({
        timeout: 15_000,
      });
      await page.locator('[data-testid="developer-pipe-invoke-body"]').fill('{\n  "params": {}\n}');
      await page.locator('[data-testid="developer-pipe-invoke-confirm"]').check();
      const invokeWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/testInvoke(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "POST",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-invoke-test"]').click();
      const invokeResp = await invokeWait;
      expect(invokeResp.status(), `testInvoke status ${invokeResp.status()}`).toBe(200);
      const result = page.locator('[data-testid="developer-pipe-invoke-result"]');
      await expect(result).toBeVisible({ timeout: 20_000 });
      const resultText = (await result.innerText()).trim();
      expect(resultText).toMatch(/hookTrace/);
      expect(resultText).toMatch(/post:hook value-stamp/);
      expect(resultText).toMatch(/hook\.actor/);
      expect(resultText).toMatch(/Admin/);
      expect(resultText).toMatch(/hook\.ua/);
      expect(resultText).toMatch(/hook\.stamp/);
      expect(resultText).toMatch(/2026-01-15/);

      // ---- 3. Duplicate resource (UI-P-06) ----
      await selectResource(page, queryResource);
      await page.locator('[data-testid="developer-pipe-tab-overview"]').click();
      await page.locator('[data-testid="developer-pipe-res-name"]').fill(duplicateResource);
      await page.locator('[data-testid="developer-pipe-res-desc"]').fill("duplicated by QA");
      const copyWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/copy(?:\?|$)/i.test(r.url()) &&
          r.request().method() === "POST",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-res-copy"]').click();
      const copyResp = await copyWait;
      expect(copyResp.status(), `resource copy status ${copyResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-res-notice"]')).toContainText(
        duplicateResource,
        { timeout: 15_000 },
      );
      const irAfterCopy = await getPipelineIr(request, appName);
      const copied = (irAfterCopy.resources || []).find((r) => r.name === duplicateResource);
      expect(copied, `duplicated resource present in IR: ${duplicateResource}`).toBeTruthy();
      expect(copied.description).toBe("duplicated by QA");
      expect(copied.stages?.backendTank?.present).toBe(true);
      expect((copied.stages?.mapper?.mappings || []).length).toBe(5);

      // ---- 4. JSON Schema / sample JSON bootstrap resource creation ----
      await page.locator('[data-testid="developer-pipe-tab-overview"]').click();
      await page.locator('[data-testid="developer-pipe-res-name"]').fill(sampleResource);
      await page
        .locator('[data-testid="developer-pipe-res-bootstrap-mode"]')
        .selectOption("SAMPLE_JSON");
      await page
        .locator('[data-testid="developer-pipe-res-bootstrap-doc"]')
        .fill('{"id":1,"name":"Widget","tags":["a"]}');
      const sampleWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources(?:\?|$)/i.test(r.url()) &&
          r.request().method() === "POST",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-res-add"]').click();
      const sampleResp = await sampleWait;
      expect(sampleResp.status(), `sample bootstrap status ${sampleResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-res-notice"]')).toContainText(
        sampleResource,
        { timeout: 15_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await expect(page.locator('[data-testid="developer-pipe-page-tank-json-schema"]')).toHaveValue(
        /"integer"/,
        { timeout: 20_000 },
      );
      await expect(
        page.locator('[data-testid="developer-pipe-page-tank-json-schema-enabled"]'),
      ).toBeChecked();

      await page.locator('[data-testid="developer-pipe-tab-overview"]').click();
      await page.locator('[data-testid="developer-pipe-res-name"]').fill(schemaResource);
      await page
        .locator('[data-testid="developer-pipe-res-bootstrap-mode"]')
        .selectOption("JSON_SCHEMA");
      await page
        .locator('[data-testid="developer-pipe-res-bootstrap-doc"]')
        .fill('{"type":"object","properties":{"sku":{"type":"string"}}}');
      const schemaWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources(?:\?|$)/i.test(r.url()) &&
          r.request().method() === "POST",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-res-add"]').click();
      const schemaResp = await schemaWait;
      expect(schemaResp.status(), `schema bootstrap status ${schemaResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-res-notice"]')).toContainText(
        schemaResource,
        { timeout: 15_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await expect(page.locator('[data-testid="developer-pipe-page-tank-json-schema"]')).toHaveValue(
        /"sku"/,
        { timeout: 20_000 },
      );

      const irAfterBootstrap = await getPipelineIr(request, appName);
      const sampleIr = (irAfterBootstrap.resources || []).find((r) => r.name === sampleResource);
      expect(sampleIr?.stages?.pageTank?.jsonSchemaEnabled, "sample bootstrap enables schema")
        .toBe(true);
      expect(String(sampleIr?.stages?.pageTank?.jsonSchema || "")).toMatch(/"integer"/);
      const schemaIr = (irAfterBootstrap.resources || []).find((r) => r.name === schemaResource);
      expect(schemaIr?.stages?.pageTank?.jsonSchemaEnabled, "schema bootstrap enables schema")
        .toBe(true);
      expect(String(schemaIr?.stages?.pageTank?.jsonSchema || "")).toMatch(/"sku"/);

      await page.screenshot({
        path: "test-results/live-proof-8552-write-hooks-resource-copy.png",
        fullPage: true,
      });
      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
