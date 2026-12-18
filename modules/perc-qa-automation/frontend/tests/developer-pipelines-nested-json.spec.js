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
 * Developer Pipelines nested JSON projection + JSON Schema contract (#8405 / parent #1690,
 * PDT-02/03, MAP-02/03).
 *
 * Admin authors a resource with nested mapper document fields (`item/sku`, `item/name`)
 * against the bundled HTTP fixture and an enabled inline JSON Schema contract on the Page
 * Data Tank, saves, then proves on H2:
 *  - Test invoke returns nested documents (`{"item":{"sku":…}}`), not flat keys;
 *  - the document field tree viewer in the IR inspect card nests the same paths;
 *  - a schema the projected rows violate fails the execute closed;
 *  - a malformed schema is rejected 400 at save time.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… TEST_DB_TYPE=h2 \
 *     TEST_PRODUCT=cms \
 *     npm run test:surface -- --path tests/developer-pipelines-nested-json.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const path = require("node:path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

const BUNDLED_HTTP = "http://127.0.0.1/pipeline-http-fixture";
const GOOD_SCHEMA = JSON.stringify({
  type: "object",
  required: ["item"],
  properties: {
    item: {
      type: "object",
      required: ["sku"],
      properties: { sku: { type: "string" } },
    },
  },
});
const BAD_RESPONSE_SCHEMA = JSON.stringify({
  type: "object",
  required: ["missing"],
});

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

function waitForIrRefresh(page) {
  return page.waitForResponse(
    (r) =>
      /\/services\/pipelines\/[^/?#]+\/ir(?:\?|$)/i.test(r.url()) &&
      r.request().method() === "GET",
    { timeout: 45_000 },
  );
}

test.describe("Developer Pipelines nested JSON + JSON Schema contract (#8405 / #1690)", () => {
  test(
    "Admin authors nested mappings + enabled schema contract, Test invoke projects nested docs, violating schema fails closed",
    { tag: ["@developer", "@pipelines", "@nested-json"] },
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
        `nestjson${String(Date.now() % 100000).padStart(5, "0")}`;
      await enterResource(page, resource);
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await expect(page.locator('[data-testid="developer-pipe-page-tank"]')).toBeVisible({
        timeout: 15_000,
      });

      // Page Data Tank: enable the inline JSON Schema contract.
      await page.locator('[data-testid="developer-pipe-page-tank-json-schema"]').fill(GOOD_SCHEMA);
      await page.locator('[data-testid="developer-pipe-page-tank-json-schema-enabled"]').check();
      const pageTankIrWait = waitForIrRefresh(page);
      const pageTankSaveWait = waitForPut(page, "pageTank");
      await page.locator('[data-testid="developer-pipe-page-tank-save"]').click();
      const pageTankSaveResp = await pageTankSaveWait;
      expect(pageTankSaveResp.status(), `page tank save ${pageTankSaveResp.status()}`).toBe(200);
      const pageTankBody = await pageTankSaveResp.json();
      const pageTank =
        pageTankBody.PipelinePageDataTank ?? pageTankBody.pipelinePageDataTank ?? pageTankBody;
      expect(pageTank.jsonSchemaEnabled).toBe(true);
      expect(String(pageTank.jsonSchema || "")).toContain('"required"');
      await pageTankIrWait;

      // Mapper: nested document fields against the flat fixture backends.
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await expect(page.locator('[data-testid="developer-pipe-mapper-doc-0"]')).toBeVisible({
        timeout: 15_000,
      });
      for (;;) {
        const count = await page.locator('[data-testid^="developer-pipe-mapper-doc-"]').count();
        if (count <= 2) break;
        await page.locator('[data-testid="developer-pipe-mapper-remove-2"]').click();
      }
      if ((await page.locator('[data-testid^="developer-pipe-mapper-doc-"]').count()) < 2) {
        await page.locator('[data-testid="developer-pipe-mapper-add"]').click();
      }
      await page.locator('[data-testid="developer-pipe-mapper-doc-0"]').fill("item/sku");
      await page.locator('[data-testid="developer-pipe-mapper-backend-0"]').fill("sku");
      await page.locator('[data-testid="developer-pipe-mapper-doc-1"]').fill("item/name");
      await page.locator('[data-testid="developer-pipe-mapper-backend-1"]').fill("name");
      const mapperSaveWait = waitForPut(page, "mapper");
      await page.locator('[data-testid="developer-pipe-mapper-save"]').click();
      const mapperResp = await mapperSaveWait;
      expect(mapperResp.status(), `mapper save ${mapperResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-mapper-notice"]')).toBeVisible({
        timeout: 15_000,
      });

      // Document field tree viewer (IR inspect overview): item nests sku/name.
      await page.locator('[data-testid="developer-pipe-tab-overview"]').click();
      await expect(page.locator('[data-testid^="developer-pipe-doc-tree-"]').first()).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.locator('[data-testid$="item.sku"]').first()).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('[data-testid$="item.name"]').first()).toBeVisible({ timeout: 15_000 });

      // HTTP backend tank on the bundled fixture.
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      const adapter = page.locator('[data-testid="developer-pipe-http-adapter"]');
      await expect(adapter).toBeVisible();
      await adapter.selectOption("HTTP");
      await page.locator('[data-testid="developer-pipe-http-url"]').fill(BUNDLED_HTTP);
      const tankSaveWait = waitForPut(page, "backendTank");
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await page.locator('[data-testid="developer-pipe-http-save"]').click();
      const tankResp = await tankSaveWait;
      expect(tankResp.status(), `tank save ${tankResp.status()}`).toBe(200);

      // Runtime: Test invoke projects nested documents and passes the contract.
      const executeWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/execute(?:\?|$)/i.test(r.url()) &&
          r.request().method() === "POST",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-run"]').click();
      const executeResp = await executeWait;
      expect(executeResp.status(), `execute ${executeResp.status()}`).toBe(200);
      const invokeResult = page.locator('[data-testid="developer-pipe-invoke-result"]');
      await expect(invokeResult).toBeVisible({ timeout: 20_000 });
      const text = (await invokeResult.innerText()).trim();
      expect(text).toMatch(/"item"\s*:/);
      expect(text).toMatch(/SKU-1/);
      await page.screenshot({
        path: path.join("test-results", "live-proof-8405-nested-json.png"),
      });

      // Fail closed: a schema the projected rows violate fails the execute.
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await page.locator('[data-testid="developer-pipe-page-tank-json-schema"]').fill(
        BAD_RESPONSE_SCHEMA,
      );
      const badSchemaSaveWait = waitForPut(page, "pageTank");
      await page.locator('[data-testid="developer-pipe-page-tank-save"]').click();
      expect((await badSchemaSaveWait).status()).toBe(200);
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-run"]').click();
      await expect(page.locator('[data-testid="developer-pipe-invoke-error"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="developer-pipe-invoke-error"]')).toContainText(
        /JSON Schema/i,
      );

      // Fail closed at save time: malformed schema JSON is 400.
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await page.locator('[data-testid="developer-pipe-page-tank-json-schema"]').fill("{not json");
      const malformedWait = waitForPut(page, "pageTank");
      await page.locator('[data-testid="developer-pipe-page-tank-save"]').click();
      const malformedResp = await malformedWait;
      expect(malformedResp.status(), "malformed schema must be 400").toBe(400);
      await expect(page.locator('[data-testid="developer-pipe-page-tank-error"]')).toBeVisible({
        timeout: 15_000,
      });

      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
