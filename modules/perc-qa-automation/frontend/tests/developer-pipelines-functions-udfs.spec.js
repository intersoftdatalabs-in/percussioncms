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
 * Developer Pipelines SQL function predicates + custom UDF / Value-system mapper transforms
 * (#8551 / parent #1690, SEL-07, FN-01..FN-03, VAL-07).
 *
 * Admin authors a FUNCTION left-operand predicate (LOWER(sku) = sku-1) through the filter-group
 * SQL function picker, saves and reloads (persistence), then adds mapper rows: a multi-field
 * computed row (concat of field:sku + literal:- + param:code) and a custom UDF row using the
 * packaged H2-seed UDF `add` with a Value-system argument (param:rate). After saving and
 * reloading the mapper, Test invoke against the bundled HTTP fixture returns one row whose
 * `total` is qty + rate and whose `skuLabel` is the concatenated value.
 *
 * Surface-filtered QA:
 * <pre>
 *   python docker/scripts/perc-devctl.py qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-pipelines-functions-udfs.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

const BUNDLED_HTTP = "http://127.0.0.1/pipeline-http-fixture";
const PACKAGED_UDF = "udf:add";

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
  await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
  await expect(page.locator('[data-testid="developer-pipe-filter"]')).toBeVisible({
    timeout: 15_000,
  });
}

async function ensureInvokeResource(page) {
  const preferred = (process.env.PIPELINE_RESOURCE_NAME || "").trim();
  await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
  const input = page.locator('[data-testid="developer-pipe-invoke-resource"]');
  await expect(input).toBeVisible({ timeout: 10_000 });
  if (preferred) {
    await input.fill(preferred);
    return preferred;
  }
  const current = ((await input.inputValue()) || "").trim();
  if (current) {
    return current;
  }
  const fallback = "httpItems";
  await input.fill(fallback);
  return fallback;
}

async function authorFunctionPredicate(page) {
  await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
  await page
    .locator('[data-testid="developer-pipe-filter-pred-0-left-kind"]')
    .selectOption("FUNCTION");
  // Picker generates LOWER(<current column>); edit the expression to the exact predicate.
  await page
    .locator('[data-testid="developer-pipe-filter-pred-0-left-function"]')
    .selectOption("LOWER");
  await page
    .locator('[data-testid="developer-pipe-filter-pred-0-left"]')
    .fill("LOWER(sku)");
  await page.locator('[data-testid="developer-pipe-filter-pred-0-op"]').selectOption("=");
  await page
    .locator('[data-testid="developer-pipe-filter-pred-0-right-kind"]')
    .selectOption("LITERAL");
  await page.locator('[data-testid="developer-pipe-filter-pred-0-right"]').fill("sku-1");
}

async function assertReloadedFunctionPredicate(page) {
  await expect(
    page.locator('[data-testid="developer-pipe-filter-pred-0-left-kind"]'),
  ).toHaveValue("FUNCTION");
  await expect(
    page.locator('[data-testid="developer-pipe-filter-pred-0-left-function"]'),
  ).toHaveValue("LOWER");
  await expect(
    page.locator('[data-testid="developer-pipe-filter-pred-0-left"]'),
  ).toHaveValue("LOWER(sku)");
  await expect(
    page.locator('[data-testid="developer-pipe-filter-pred-0-right"]'),
  ).toHaveValue("sku-1");
}

async function addMapperRow(page, { docField, backend, kind, transform, operands }) {
  const rowIndex = await page.locator('[data-testid^="developer-pipe-mapper-doc-"]').count();
  await page.locator('[data-testid="developer-pipe-mapper-add"]').click();
  await expect(
    page.locator(`[data-testid="developer-pipe-mapper-doc-${rowIndex}"]`),
  ).toBeVisible({ timeout: 10_000 });
  await page
    .locator(`[data-testid="developer-pipe-mapper-doc-${rowIndex}"]`)
    .fill(docField);
  await page
    .locator(`[data-testid="developer-pipe-mapper-backend-${rowIndex}"]`)
    .fill(backend);
  await page
    .locator(`[data-testid="developer-pipe-mapper-kind-${rowIndex}"]`)
    .selectOption(kind);
  if (transform) {
    const transformSelect = page.locator(
      `[data-testid="developer-pipe-mapper-transform-${rowIndex}"]`,
    );
    await expect(
      transformSelect.locator(`option[value="${transform}"]`),
      `catalog option ${transform} on row ${rowIndex}`,
    ).toHaveCount(1, { timeout: 20_000 });
    await transformSelect.selectOption(transform);
  }
  for (const operand of operands || []) {
    await page
      .locator(`[data-testid="developer-pipe-mapper-arg-kind-${rowIndex}"]`)
      .selectOption(operand.kind);
    await page
      .locator(`[data-testid="developer-pipe-mapper-arg-name-${rowIndex}"]`)
      .fill(operand.name);
    await page.locator(`[data-testid="developer-pipe-mapper-arg-add-${rowIndex}"]`).click();
  }
  return rowIndex;
}

function mapperRowByDocField(page, docField) {
  return page.locator('[data-testid^="developer-pipe-mapper-doc-"]').evaluateAll(
    (inputs, target) =>
      inputs.findIndex((el) => (el.value || "").trim() === target),
    docField,
  );
}

test.describe("Developer Pipelines SQL functions, UDFs, and value-system mapper args (#8551)", () => {
  test(
    "Admin authors LOWER(sku) predicate + UDF/value-system mapper rows; reload persists; invoke honors them",
    { tag: ["@developer", "@pipelines", "@functions-udfs"] },
    async ({ page }) => {
      test.setTimeout(300_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      await openPipelinesCatalog(page);
      const appName = await resolvePipelineAppName(page);
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();

      const resource = await ensureInvokeResource(page);
      expect(resource.length).toBeGreaterThan(0);

      // 1. SQL function predicate authoring (SEL-07 / FN-01).
      await authorFunctionPredicate(page);
      const filterWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/filterGroup(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-filter-save"]').click();
      const filterResp = await filterWait;
      expect(filterResp.status(), `filter group save status ${filterResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-filter-notice"]')).toBeVisible({
        timeout: 15_000,
      });

      // 2. Mapper rows: multi-field computed concat + packaged UDF `add` with param:rate arg.
      await page.locator('[data-testid="developer-pipe-tab-processing"]').scrollIntoViewIfNeeded();
      await page.locator('[data-testid="developer-pipe-mapper"]').scrollIntoViewIfNeeded();
      // Clear any persisted rows from an earlier run so repeated spec runs stay idempotent.
      const clearButton = page.locator('[data-testid="developer-pipe-mapper-clear"]');
      if (await clearButton.isEnabled()) {
        await clearButton.click();
        await expect(
          page.locator('[data-testid^="developer-pipe-mapper-doc-"]'),
        ).toHaveCount(0);
      }
      // Keep sku + qty projected so the filter-group predicates can match mapped rows
      // (by default allowEmptyDocReturn=false forces one null row when nothing matches).
      await addMapperRow(page, { docField: "sku", backend: "sku", kind: "OTHER" });
      await addMapperRow(page, { docField: "qty", backend: "qty", kind: "OTHER" });
      const labelRow = await addMapperRow(page, {
        docField: "skuLabel",
        backend: "sku",
        kind: "OTHER",
        transform: "concat",
        operands: [
          { kind: "field:", name: "sku" },
          { kind: "literal:", name: "-" },
          { kind: "param:", name: "code" },
        ],
      });
      const totalRow = await addMapperRow(page, {
        docField: "total",
        backend: "qty",
        kind: "OTHER",
        transform: PACKAGED_UDF,
        operands: [{ kind: "param:", name: "rate" }],
      });
      await expect(
        page.locator(`[data-testid="developer-pipe-mapper-args-${labelRow}"]`),
      ).toHaveValue("field:sku,literal:-,param:code");
      await expect(
        page.locator(`[data-testid="developer-pipe-mapper-args-${totalRow}"]`),
      ).toHaveValue("param:rate");

      const mapperWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/mapper(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-mapper-save"]').click();
      const mapperResp = await mapperWait;
      expect(mapperResp.status(), `mapper save status ${mapperResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-mapper-notice"]')).toBeVisible({
        timeout: 15_000,
      });

      // 3. Reload persistence: reopen detail and re-read both stages.
      await openPipelinesCatalog(page);
      await openPipelineDetail(page, appName);
      await assertReloadedFunctionPredicate(page);
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await page.locator('[data-testid="developer-pipe-mapper"]').scrollIntoViewIfNeeded();
      const reloadedTotalRow = await mapperRowByDocField(page, "total");
      expect(reloadedTotalRow, "total row persisted").toBeGreaterThanOrEqual(0);
      await expect(
        page.locator(`[data-testid="developer-pipe-mapper-transform-${reloadedTotalRow}"]`),
      ).toHaveValue(PACKAGED_UDF);
      await expect(
        page.locator(`[data-testid="developer-pipe-mapper-args-${reloadedTotalRow}"]`),
      ).toHaveValue("param:rate");
      const reloadedLabelRow = await mapperRowByDocField(page, "skuLabel");
      expect(reloadedLabelRow, "skuLabel row persisted").toBeGreaterThanOrEqual(0);
      await expect(
        page.locator(`[data-testid="developer-pipe-mapper-transform-${reloadedLabelRow}"]`),
      ).toHaveValue("concat");
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();

      // 4. Bundled HTTP fixture tank + invoke with request params.
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      const adapter = page.locator('[data-testid="developer-pipe-http-adapter"]');
      await expect(adapter).toBeVisible();
      await adapter.selectOption("HTTP");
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

      const executeWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/execute(?:\?|$)/i.test(r.url()) &&
          r.request().method() === "POST",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page
        .locator('[data-testid="developer-pipe-invoke-body"]')
        .fill('{"params":{"rate":"2","code":"X"}}');
      await page.locator('[data-testid="developer-pipe-invoke-run"]').click();
      const executeResp = await executeWait;
      expect(executeResp.status(), `execute status ${executeResp.status()}`).toBe(200);
      const result = page.locator('[data-testid="developer-pipe-invoke-result"]');
      await expect(result).toBeVisible({ timeout: 20_000 });
      const text = (await result.innerText()).trim();
      expect(text.length).toBeGreaterThan(0);
      // Only SKU-1 survives LOWER(sku) = 'sku-1'.
      expect(text).toMatch(/SKU-1/);
      expect(text).not.toMatch(/SKU-2/);
      // Concat Value-system operands: field:sku + literal:- + param:code.
      expect(text).toMatch(/"skuLabel"\s*:\s*"SKU-1-X"/);
      // Custom UDF add(qty, param:rate) = 3 + 2.
      expect(text).toMatch(/"total"\s*:\s*5(?:\.0)?\b/);

      await page.screenshot({
        path: "test-results/live-proof-8551-functions-udfs.png",
      });

      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
