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
 * Developer Pipelines — conditional mappings, mapper transforms,
 * allowEmptyDocReturn runtime policy & native IR validation (#8350 / parent #1690).
 *
 * Admin saves mapper rows with a per-mapping condition (`qty > 5`) and
 * transforms (`upper`, `prefix` + arg), proves Test invoke applies both per
 * row over the bundled HTTP fixture, then filters every row out and proves
 * the empty-document policy both ways (unchecked → one all-null mapped row;
 * checked → empty document, no error). Finally a SQL tank plus a mapper
 * backend referencing an unknown table alias surfaces a native IR
 * diagnostic (`NATIVE_IR_MAPPER_TANK`) in Problems after reload.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-pipelines-mapper-conditions.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

const BUNDLED_HTTP = "http://127.0.0.1/pipeline-http-fixture";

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
  await expect(page.locator('[data-testid="developer-pipe-mapper"]')).toBeVisible({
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
  let current = ((await input.inputValue()) || "").trim();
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
  const fallback = "mapperCondItems";
  await input.fill(fallback);
  return fallback;
}

async function saveMapper(page) {
  const saveWait = page.waitForResponse(
    (r) =>
      /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/mapper(?:\?|$)/i.test(r.url()) &&
      r.request().method() === "PUT",
    { timeout: 45_000 },
  );
  await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
  await page.locator('[data-testid="developer-pipe-mapper-save"]').click();
  const saveResp = await saveWait;
  expect(saveResp.status(), `mapper save status ${saveResp.status()}`).toBe(200);
  await expect(page.locator('[data-testid="developer-pipe-mapper-notice"]')).toBeVisible({
    timeout: 15_000,
  });
}

async function invoke(page) {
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
  return ((await result.innerText()) || "").trim();
}

test.describe("Developer Pipelines mapper conditions/transforms (#8350)", () => {
  test(
    "Admin saves conditional + transformed mappings; empty-doc policy and native IR diagnostics hold",
    { tag: ["@developer", "@pipelines", "@mapper-conditions"] },
    async ({ page }) => {
      test.setTimeout(300_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      await openPipelinesCatalog(page);
      const appName = await resolvePipelineAppName(page);
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();
      await ensureInvokeResource(page);

      // Idempotent reset: a previous run may have left a filter-all-out group on this
      // shared resource — restore a match-all group before the first invoke.
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await page.locator('[data-testid="developer-pipe-filter-pred-0-left"]').fill("itemSku");
      await page.locator('[data-testid="developer-pipe-filter-pred-0-op"]').selectOption("LIKE");
      await page.locator('[data-testid="developer-pipe-filter-pred-0-right"]').fill("SKU%");
      await page.locator('[data-testid="developer-pipe-filter-nested-0-left"]').fill("qty");
      await page.locator('[data-testid="developer-pipe-filter-nested-0-op"]').selectOption("<>");
      await page.locator('[data-testid="developer-pipe-filter-nested-0-right"]').fill("99");
      await page.locator('[data-testid="developer-pipe-filter-nested-1-left"]').fill("qty");
      await page.locator('[data-testid="developer-pipe-filter-nested-1-op"]').selectOption("<>");
      await page.locator('[data-testid="developer-pipe-filter-nested-1-right"]').fill("99");
      const resetWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/filterGroup(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-filter-save"]').click();
      const resetResp = await resetWait;
      expect(resetResp.status(), `filter reset status ${resetResp.status()}`).toBe(200);

      // Normalize to exactly three mapper rows.
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await expect(page.locator('[data-testid="developer-pipe-mapper-doc-0"]')).toBeVisible();
      for (;;) {
        const count = await page
          .locator('[data-testid^="developer-pipe-mapper-doc-"]')
          .count();
        if (count <= 3) break;
        await page.locator('[data-testid="developer-pipe-mapper-remove-3"]').click();
      }
      while (
        (await page.locator('[data-testid^="developer-pipe-mapper-doc-"]').count()) < 3
      ) {
        await page.locator('[data-testid="developer-pipe-mapper-add"]').click();
      }

      // Row 0: itemSku <- sku, upper.
      await page.locator('[data-testid="developer-pipe-mapper-doc-0"]').fill("itemSku");
      await page.locator('[data-testid="developer-pipe-mapper-backend-0"]').fill("sku");
      await page.locator('[data-testid="developer-pipe-mapper-transform-0"]').selectOption("upper");
      await page.locator('[data-testid="developer-pipe-mapper-args-0"]').fill("");
      await page.locator('[data-testid="developer-pipe-mapper-condition-0"]').fill("");
      // Row 1: itemName <- name, upper.
      await page.locator('[data-testid="developer-pipe-mapper-doc-1"]').fill("itemName");
      await page.locator('[data-testid="developer-pipe-mapper-backend-1"]').fill("name");
      await page.locator('[data-testid="developer-pipe-mapper-transform-1"]').selectOption("upper");
      await page.locator('[data-testid="developer-pipe-mapper-args-1"]').fill("");
      await page.locator('[data-testid="developer-pipe-mapper-condition-1"]').fill("");
      // Row 2: premiumSku <- sku only when qty > 5, prefix PRE-.
      await page.locator('[data-testid="developer-pipe-mapper-doc-2"]').fill("premiumSku");
      await page.locator('[data-testid="developer-pipe-mapper-backend-2"]').fill("sku");
      await page
        .locator('[data-testid="developer-pipe-mapper-transform-2"]')
        .selectOption("prefix");
      await page.locator('[data-testid="developer-pipe-mapper-args-2"]').fill("PRE-");
      await page.locator('[data-testid="developer-pipe-mapper-condition-2"]').fill("qty > 5");

      const allowEmpty = page.locator('[data-testid="developer-pipe-mapper-allow-empty"]');
      if (await allowEmpty.isChecked()) {
        await allowEmpty.uncheck();
      }
      await saveMapper(page);

      // HTTP bundled-fixture tank so execute has rows.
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

      // Conditional + transformed projection over the fixture rows.
      const text1 = await invoke(page);
      expect(text1.length).toBeGreaterThan(0);
      expect(text1).toMatch(/LOOPBACK WIDGET/);
      expect(text1).toMatch(/PRE-SKU-2/);
      expect(text1).not.toMatch(/PRE-SKU-1/);
      await page.screenshot({ path: "test-results/live-proof-8350-mapper-conditions.png" });

      // Filter every row out: (itemSku = NOPE-8350) AND (qty = 3 OR qty = 99).
      // Operators are explicitly reset to "=" (the shape proven on a fresh cell) so a
      // previous run's LIKE/<> reset values cannot leak into this save.
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await page.locator('[data-testid="developer-pipe-filter-pred-0-left"]').fill("itemSku");
      await page.locator('[data-testid="developer-pipe-filter-pred-0-op"]').selectOption("=");
      await page.locator('[data-testid="developer-pipe-filter-pred-0-right"]').fill("NOPE-8350");
      await page.locator('[data-testid="developer-pipe-filter-nested-0-left"]').fill("qty");
      await page.locator('[data-testid="developer-pipe-filter-nested-0-op"]').selectOption("=");
      await page.locator('[data-testid="developer-pipe-filter-nested-0-right"]').fill("3");
      await page.locator('[data-testid="developer-pipe-filter-nested-1-left"]').fill("qty");
      await page.locator('[data-testid="developer-pipe-filter-nested-1-op"]').selectOption("=");
      await page.locator('[data-testid="developer-pipe-filter-nested-1-right"]').fill("99");
      // Wait on the PUT request itself plus the saved notice: response-event waits proved
      // flaky against this cell (runs 3-4 timed out waiting for the response event even
      // though the saved notice rendered), while the request + notice pair is conclusive.
      const filterReqWait = page.waitForRequest(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/filterGroup(?:\?|$)/i.test(
            r.url(),
          ) && r.method() === "PUT",
        { timeout: 90_000 },
      );
      await page.locator('[data-testid="developer-pipe-filter-save"]').click();
      const filterReq = await filterReqWait;
      expect(filterReq.method(), "filter save must be a PUT").toBe("PUT");
      await expect(page.locator('[data-testid="developer-pipe-filter-notice"]')).toBeVisible({
        timeout: 30_000,
      });

      // allowEmptyDocReturn=false → one mimicked all-null mapped row, no error.
      const text2 = await invoke(page);
      expect(text2).toMatch(/itemSku/);
      expect(text2).toMatch(/null/);
      expect(text2).not.toMatch(/PRE-SKU/);

      // allowEmptyDocReturn=true → empty document, still no error.
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await page.locator('[data-testid="developer-pipe-mapper-allow-empty"]').check();
      await saveMapper(page);
      const text3 = await invoke(page);
      expect(text3).not.toMatch(/itemSku/);

      // Native IR validation: on a FRESH resource (the invoke resource already carries an
      // HTTP tank, and SQL tank save refuses to clobber it with 409), author a SQL tank
      // (alias L) plus a mapper backend ZZZ.sku referencing an unknown table alias.
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      const freshResource = `mapcond${String(Date.now() % 100000).padStart(5, "0")}`;
      await page.locator('[data-testid="developer-pipe-invoke-resource"]').fill(freshResource);
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await expect(page.locator('[data-testid="developer-pipe-sql-tank"]')).toBeVisible({
        timeout: 15_000,
      });
      await page.locator('[data-testid="developer-pipe-sql-table-alias-0"]').fill("L");
      await page
        .locator('[data-testid="developer-pipe-sql-table-name-0"]')
        .fill("PSX_ADMINLOOKUP");
      const sqlSaveWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/sqlBackendTank(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-sql-tank-save"]').click();
      const sqlSaveResp = await sqlSaveWait;
      expect(sqlSaveResp.status(), `SQL tank save status ${sqlSaveResp.status()}`).toBe(200);

      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await expect(page.locator('[data-testid="developer-pipe-mapper-doc-0"]')).toBeVisible({
        timeout: 15_000,
      });
      await page.locator('[data-testid="developer-pipe-mapper-doc-0"]').fill("itemName");
      await page.locator('[data-testid="developer-pipe-mapper-backend-0"]').fill("ZZZ.sku");
      await page.locator('[data-testid="developer-pipe-mapper-kind-0"]').selectOption("COLUMN");
      await saveMapper(page);

      // Reload so Problems refetches with the merged native IR diagnostics.
      await page.reload({ waitUntil: "networkidle" });
      await openPipelinesCatalog(page);
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      const nativeRow = page.locator(
        '[data-testid^="developer-pipe-problem-row-"][data-native-ir="true"]',
      );
      await expect(nativeRow.first()).toBeVisible({ timeout: 30_000 });
      expect(await nativeRow.first().innerText()).toMatch(/NATIVE_IR_MAPPER_TANK/);
      await page.screenshot({
        path: "test-results/live-proof-8350-native-ir-validation.png",
      });

      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
