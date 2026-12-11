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
 * Developer Pipelines — transaction scope persist + fail-closed validation
 * (#7458 transaction write surface, parent #1690).
 *
 * Admin opens Developer → Pipelines detail, saves transaction scope `all` on a
 * dedicated update resource (native IR only, classic XML untouched). The scope
 * prefills on reload through native IR, and saving scope on a query-kind
 * resource fails closed (400) with an inline alert — proving TXN-01/TXN-02
 * write + kind guard without touching backend tables.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-pipelines-transaction-mode.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

const TX_RESOURCE = "txScope";
const TX_QUERY_RESOURCE = "txScopeQuery";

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
    pageErrors.push(String(err && err.message ? err : err));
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
  await expect(page.locator('[data-testid="developer-pipe-tx-scope"]')).toBeVisible({
    timeout: 15_000,
  });
}

test.describe("Developer Pipelines transaction scope (#7458)", () => {
  test(
    "Admin persists scope, prefill sticks, query-kind save fails closed",
    { tag: ["@developer", "@pipelines", "@tx-scope"] },
    async ({ page }) => {
      test.setTimeout(240_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      await openPipelinesCatalog(page);
      const appName = await resolvePipelineAppName(page);
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();

      // Point every resource-scoped editor at the dedicated update resource.
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-resource"]').fill(
        TX_RESOURCE,
      );

      // Persist transaction scope `all` (TXN-01/TXN-02, native IR only).
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await page.locator('[data-testid="developer-pipe-tx-scope-mode"]').selectOption("all");
      const saveWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/transactionMode(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await page.locator('[data-testid="developer-pipe-tx-scope-save"]').click();
      const saveResp = await saveWait;
      expect(saveResp.status(), `tx save status ${saveResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-tx-scope-notice"]')).toBeVisible({
        timeout: 15_000,
      });

      // Scope prefills across a fresh catalog load (native IR round-trip).
      await openPipelinesCatalog(page);
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-resource"]').fill(
        TX_RESOURCE,
      );
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await expect(page.locator('[data-testid="developer-pipe-tx-scope-mode"]')).toHaveValue(
        "all",
        { timeout: 15_000 },
      );

      // Make a query-kind resource via one mapper row, then prove the kind
      // guard: transaction scope on it fails closed (400) with an inline alert.
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-resource"]').fill(
        TX_QUERY_RESOURCE,
      );
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await expect(page.locator('[data-testid="developer-pipe-mapper-doc-0"]')).toBeVisible({
        timeout: 15_000,
      });
      await page.locator('[data-testid="developer-pipe-mapper-doc-0"]').fill("itemSku");
      await page.locator('[data-testid="developer-pipe-mapper-backend-0"]').fill("sku");
      await page.locator('[data-testid="developer-pipe-mapper-kind-0"]').selectOption("COLUMN");
      const mapperWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/mapper(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await page.locator('[data-testid="developer-pipe-mapper-save"]').click();
      const mapperResp = await mapperWait;
      expect(mapperResp.status(), `mapper save status ${mapperResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-mapper-notice"]')).toBeVisible({
        timeout: 15_000,
      });

      const badWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/transactionMode(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await page.locator('[data-testid="developer-pipe-tx-scope-save"]').click();
      const badResp = await badWait;
      expect(badResp.status(), `tx save status ${badResp.status()}`).toBe(400);
      await expect(page.locator('[data-testid="developer-pipe-tx-scope-error"]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.locator('[data-testid="developer-pipe-tx-scope-error"]')).toContainText(
        /update-kind/,
      );

      await page.screenshot({ path: "test-results/live-proof-7458-tx-scope.png" });

      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
