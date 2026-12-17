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
 * Developer Pipelines expanded value bindings (#8351 / parent #1690, VAL-01..VAL-08, SEL-07).
 *
 * Admin authors a COLLECTION IN predicate and a HEADER-bound predicate in the Filter Group
 * Value Selector, saves, reloads (persistence), saves the bundled HTTP fixture tank, then
 * Test invoke honors both bindings against the fixture rows (SKU-1 via header match, SKU-2
 * excluded by the nested OR branch). A NUMBER typed literal on the second nested predicate
 * exercises typed-literal coercion on the in-memory filter path.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up --cell-suffix 8351
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… PERC_QA_CELL_SUFFIX=8351 ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-pipelines-value-bindings.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

const BUNDLED_HTTP = "http://127.0.0.1/pipeline-http-fixture";
const QA_HEADER_NAME = "X-QA-Name";
const QA_HEADER_VALUE = "Loopback Widget";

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
  const firstDs = page.locator('[data-testid="developer-pipe-ds-row-0"]');
  if (await firstDs.count()) {
    const text = ((await firstDs.innerText()) || "").trim().split(/\s+/)[0] || "";
    if (text) {
      await input.fill(text);
      return text;
    }
  }
  const fallback = "httpItems";
  await input.fill(fallback);
  return fallback;
}

async function authorValueBindings(page) {
  await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
  // Root predicate: sku COLLECTION IN (SKU-1, SKU-9)
  await page.locator('[data-testid="developer-pipe-filter-pred-0-left"]').fill("sku");
  await page
    .locator('[data-testid="developer-pipe-filter-pred-0-right-kind"]')
    .selectOption("COLLECTION");
  await page
    .locator('[data-testid="developer-pipe-filter-pred-0-op"]')
    .selectOption("IN");
  await page
    .locator('[data-testid="developer-pipe-filter-pred-0-right-values"]')
    .fill("SKU-1, SKU-9");
  // Nested predicate 0: name = HEADER X-QA-Name
  await page.locator('[data-testid="developer-pipe-filter-nested-0-left"]').fill("name");
  await page
    .locator('[data-testid="developer-pipe-filter-nested-0-right-kind"]')
    .selectOption("HEADER");
  await page
    .locator('[data-testid="developer-pipe-filter-nested-0-right"]')
    .fill(QA_HEADER_NAME);
  // Nested predicate 1: qty = 3 as NUMBER typed literal
  await page.locator('[data-testid="developer-pipe-filter-nested-1-left"]').fill("qty");
  await page
    .locator('[data-testid="developer-pipe-filter-nested-1-right-kind"]')
    .selectOption("LITERAL");
  await page.locator('[data-testid="developer-pipe-filter-nested-1-right"]').fill("3");
  await page
    .locator('[data-testid="developer-pipe-filter-nested-1-value-type"]')
    .selectOption("NUMBER");
}

async function assertReloadedBindings(page) {
  await expect(
    page.locator('[data-testid="developer-pipe-filter-pred-0-right-kind"]'),
  ).toHaveValue("COLLECTION");
  await expect(page.locator('[data-testid="developer-pipe-filter-pred-0-op"]')).toHaveValue(
    "IN",
  );
  await expect(
    page.locator('[data-testid="developer-pipe-filter-pred-0-right-values"]'),
  ).toHaveValue(/SKU-1/);
  await expect(
    page.locator('[data-testid="developer-pipe-filter-nested-0-right-kind"]'),
  ).toHaveValue("HEADER");
  await expect(
    page.locator('[data-testid="developer-pipe-filter-nested-0-right"]'),
  ).toHaveValue(QA_HEADER_NAME);
  await expect(
    page.locator('[data-testid="developer-pipe-filter-nested-1-value-type"]'),
  ).toHaveValue("NUMBER");
}

test.describe("Developer Pipelines expanded value bindings (#8351)", () => {
  test(
    "Admin saves COLLECTION IN + HEADER bindings; reload persists; invoke honors them",
    { tag: ["@developer", "@pipelines", "@value-bindings"] },
    async ({ page }) => {
      test.setTimeout(240_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      await openPipelinesCatalog(page);
      const appName = await resolvePipelineAppName(page);
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();

      const resource = await ensureInvokeResource(page);
      expect(resource.length).toBeGreaterThan(0);

      await authorValueBindings(page);

      const saveWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/filterGroup(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await page.locator('[data-testid="developer-pipe-filter-save"]').click();
      const saveResp = await saveWait;
      expect(saveResp.status(), `filter group save status ${saveResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-filter-notice"]')).toBeVisible({
        timeout: 15_000,
      });

      // Reload persistence: reopen the detail and re-read the Value Selector state.
      await openPipelinesCatalog(page);
      await openPipelineDetail(page, appName);
      await assertReloadedBindings(page);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();

      // Bundled HTTP fixture tank (same as nested-filter-groups spec).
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

      // Trusted HEADER binding source: the live request carries X-QA-Name.
      await page.setExtraHTTPHeaders({ [QA_HEADER_NAME]: QA_HEADER_VALUE });

      const executeWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/execute(?:\?|$)/i.test(r.url()) &&
          r.request().method() === "POST",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-run"]').click();
      const executeResp = await executeWait;
      expect(executeResp.status(), `execute status ${executeResp.status()}`).toBe(200);
      const result = page.locator('[data-testid="developer-pipe-invoke-result"]');
      await expect(result).toBeVisible({ timeout: 20_000 });
      const text = (await result.innerText()).trim();
      expect(text.length).toBeGreaterThan(0);
      expect(text).toMatch(/SKU-1/);
      expect(text).not.toMatch(/SKU-2/);
      expect(text).not.toMatch(/invented/i);

      await page.screenshot({
        path: "test-results/live-proof-8351-value-bindings.png",
      });

      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
