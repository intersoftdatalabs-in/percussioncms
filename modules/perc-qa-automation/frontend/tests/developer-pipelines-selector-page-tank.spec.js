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
 * Developer Pipelines selector + Page Data Tank authoring (#8214 / parent #1690,
 * SEL-05, SEL-06, PDT-01..PDT-04).
 *
 * Admin opens Developer → Pipelines detail, authors a native single-SELECT
 * statement with the DISTINCT flag (PUT .../selector), saves, reloads to prove
 * persistence, then proves fail-closed validation (multi-statement SQL is 400).
 * The same pass authors the Page Data Tank schema source and action-type field
 * (PUT .../pageTank), reloads, and proves a relative schema URL is 400.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… TEST_DB_TYPE=h2 \
 *     TEST_PRODUCT=cms \
 *     npm run test:surface -- --path tests/developer-pipelines-selector-page-tank.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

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
  await page.locator('[data-testid="developer-pipe-tab-io"]').click();
  await expect(page.locator('[data-testid="developer-pipe-selector"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="developer-pipe-page-tank"]')).toBeVisible({
    timeout: 15_000,
  });
}

async function enterResource(page, resource) {
  await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
  const invokeInput = page.locator('[data-testid="developer-pipe-invoke-resource"]');
  if (await invokeInput.count()) {
    await invokeInput.fill(resource);
  }
  await page.locator('[data-testid="developer-pipe-tab-io"]').click();
}

function waitForPut(page, surface) {
  return page.waitForResponse(
    (r) =>
      new RegExp(`/services/pipelines/[^/?#]+/resources/[^/?#]+/${surface}(?:\\?|$)`, "i").test(
        r.url(),
      ) && r.request().method() === "PUT",
    { timeout: 45_000 },
  );
}

/**
 * Section saves trigger a best-effort GET /ir reload after the PUT response.
 * Wait for that refresh so the next section's inputs are not reset while the
 * test is typing into them.
 */
function waitForIrRefresh(page) {
  return page.waitForResponse(
    (r) =>
      /\/services\/pipelines\/[^/?#]+\/ir(?:\?|$)/i.test(r.url()) &&
      r.request().method() === "GET",
    { timeout: 45_000 },
  );
}

test.describe("Developer Pipelines selector + Page Data Tank (#8214 / #1690)", () => {
  test(
    "Admin authors native SELECT + DISTINCT and page tank schema, reload proves persistence, unsafe SQL is 400",
    { tag: ["@developer", "@pipelines", "@selector", "@page-tank"] },
    async ({ page }) => {
      test.setTimeout(300_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      await openPipelinesCatalog(page);
      const appName = await resolvePipelineAppName(page);
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();

      const resource =
        (process.env.PIPELINE_RESOURCE_NAME || "").trim() ||
        `selpdt${String(Date.now() % 100000).padStart(5, "0")}`;
      await enterResource(page, resource);

      // Selector: native single SELECT + DISTINCT.
      const nativeStatement =
        "SELECT contentid FROM CONTENTSTATUS WHERE contentid = :id";
      await page.locator('[data-testid="developer-pipe-selector-native"]').fill(nativeStatement);
      await page.locator('[data-testid="developer-pipe-selector-distinct"]').check();
      const selectorIrWait = waitForIrRefresh(page);
      const selectorSaveWait = waitForPut(page, "selector");
      await page.locator('[data-testid="developer-pipe-selector-save"]').click();
      const selectorSaveResp = await selectorSaveWait;
      expect(
        selectorSaveResp.status(),
        `selector save status ${selectorSaveResp.status()}`,
      ).toBe(200);
      const selectorBody = await selectorSaveResp.json();
      const selector =
        selectorBody.PipelineSelector ?? selectorBody.pipelineSelector ?? selectorBody;
      expect(String(selector.nativeStatement || "")).toContain("SELECT contentid");
      expect(selector.unique).toBe(true);
      await expect(page.locator('[data-testid="developer-pipe-selector-notice"]')).toBeVisible({
        timeout: 15_000,
      });
      await selectorIrWait;

      // Page Data Tank: schema URL + action-type field.
      const schemaSource = "http://localhost/schema/content.dtd";
      await page.locator('[data-testid="developer-pipe-page-tank-schema"]').fill(schemaSource);
      await page
        .locator('[data-testid="developer-pipe-page-tank-action-field"]')
        .fill("action");
      const pageTankIrWait = waitForIrRefresh(page);
      const pageTankSaveWait = waitForPut(page, "pageTank");
      await page.locator('[data-testid="developer-pipe-page-tank-save"]').click();
      const pageTankSaveResp = await pageTankSaveWait;
      expect(
        pageTankSaveResp.status(),
        `page tank save status ${pageTankSaveResp.status()}`,
      ).toBe(200);
      const pageTankBody = await pageTankSaveResp.json();
      const pageTank =
        pageTankBody.PipelinePageDataTank ?? pageTankBody.pipelinePageDataTank ?? pageTankBody;
      expect(String(pageTank.schemaSource || "")).toBe(schemaSource);
      expect(String(pageTank.actionTypeXmlField || "")).toBe("action");
      await expect(page.locator('[data-testid="developer-pipe-page-tank-notice"]')).toBeVisible({
        timeout: 15_000,
      });
      await pageTankIrWait;

      // Reload proves persistence for both stages.
      await page.reload({ waitUntil: "networkidle" });
      await openPipelineDetail(page, appName);
      await enterResource(page, resource);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();
      await expect(page.locator('[data-testid="developer-pipe-selector-native"]')).toHaveValue(
        nativeStatement,
        { timeout: 15_000 },
      );
      await expect(
        page.locator('[data-testid="developer-pipe-selector-distinct"]'),
      ).toBeChecked();
      await expect(page.locator('[data-testid="developer-pipe-page-tank-schema"]')).toHaveValue(
        schemaSource,
        { timeout: 15_000 },
      );
      await expect(
        page.locator('[data-testid="developer-pipe-page-tank-action-field"]'),
      ).toHaveValue("action");

      // Fail closed: multi-statement SQL is 400 with a visible error.
      await page
        .locator('[data-testid="developer-pipe-selector-native"]')
        .fill("SELECT 1 FROM DUAL; DELETE FROM CONTENTSTATUS");
      const badSelectorWait = waitForPut(page, "selector");
      await page.locator('[data-testid="developer-pipe-selector-save"]').click();
      const badSelectorResp = await badSelectorWait;
      expect(badSelectorResp.status(), "multi-statement SQL must be 400").toBe(400);
      await expect(page.locator('[data-testid="developer-pipe-selector-error"]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.locator('[data-testid="developer-pipe-selector-error"]')).toContainText(
        /multi-statement|SELECT/i,
      );

      // Fail closed: a relative schema URL is 400 with a visible error.
      await page.locator('[data-testid="developer-pipe-page-tank-schema"]').fill("schema/content.dtd");
      const badPageTankWait = waitForPut(page, "pageTank");
      await page.locator('[data-testid="developer-pipe-page-tank-save"]').click();
      const badPageTankResp = await badPageTankWait;
      expect(badPageTankResp.status(), "relative schema URL must be 400").toBe(400);
      await expect(page.locator('[data-testid="developer-pipe-page-tank-error"]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.locator('[data-testid="developer-pipe-page-tank-error"]')).toContainText(
        /schemaSource/i,
      );

      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
