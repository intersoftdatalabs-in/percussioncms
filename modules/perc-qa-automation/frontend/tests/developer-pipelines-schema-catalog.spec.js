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
 * Developer Pipelines schema catalog, association/replace, and mapping
 * validation (#8484 / parent #1690, PDT-01/04/05, MAP-08/09).
 *
 * Admin lists the server schema catalog (GET /services/pipelines/{app}/schemas),
 * associates a catalog schema with a fresh resource Page Data Tank from the
 * picker, replaces it with a second catalog/manual schema, attaches an enabled
 * JSON Schema contract, then proves save-time mapping validation: a document
 * field absent from the schema is 400, valid rows save, reorder persists, and
 * Clear all mappings + save empties the stage.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… TEST_DB_TYPE=h2 \
 *     TEST_PRODUCT=cms \
 *     npm run test:surface -- --path tests/developer-pipelines-schema-catalog.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const path = require("path");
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

function unwrapBody(body, rootNames) {
  if (body == null || typeof body !== "object" || Array.isArray(body)) {
    return body;
  }
  for (const root of rootNames) {
    if (body[root] != null && typeof body[root] === "object") {
      return body[root];
    }
  }
  return body;
}

async function fetchSchemaCatalog(page, appName) {
  const url = `${BASE_URL}/Rhythmyx/services/pipelines/${encodeURIComponent(appName)}/schemas`;
  const resp = await page.request.get(url);
  expect(resp.status(), `schema catalog GET status ${resp.status()}`).toBe(200);
  const body = await resp.json();
  const entries = Array.isArray(body)
    ? body
    : unwrapBody(body, ["PipelineSchemaCatalogEntry", "entries", "schemas"]) || [];
  return (Array.isArray(entries) ? entries : []).filter(
    (e) => e && String(e.schemaSource || "").trim(),
  );
}

test.describe("Developer Pipelines schema catalog + mapping validation (#8484 / #1690)", () => {
  test(
    "Admin catalogs, associates and replaces a schema, schema-invalid mapping is 400, reorder and clear persist",
    { tag: ["@developer", "@pipelines", "@schema-catalog"] },
    async ({ page }) => {
      test.setTimeout(300_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      await openPipelinesCatalog(page);
      const appName = await resolvePipelineAppName(page);

      // Server catalog (PDT-05) must offer at least one schema for this app.
      const catalog = await fetchSchemaCatalog(page, appName);
      expect(
        catalog.length,
        `expected >=1 schema catalog entries for ${appName}, got ${JSON.stringify(catalog)}`,
      ).toBeGreaterThanOrEqual(1);
      const firstSource = String(catalog[0].schemaSource);
      const secondSource =
        catalog.length > 1 ? String(catalog[1].schemaSource) : "http://localhost/schema/content.dtd";

      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();

      const resource =
        (process.env.PIPELINE_RESOURCE_NAME || "").trim() ||
        `schcat${String(Date.now() % 100000).padStart(5, "0")}`;
      await enterResource(page, resource);

      // Associate the first catalog schema from the picker (PDT-01/PDT-05).
      const schemaPick = page.locator('[data-testid="developer-pipe-page-tank-schema-pick"]');
      await expect
        .poll(
          async () => {
            const values = await schemaPick
              .locator("option")
              .evaluateAll((os) => os.map((o) => o.value));
            return values.includes(firstSource);
          },
          { timeout: 30_000 },
        )
        .toBe(true);
      await schemaPick.selectOption(firstSource);
      await expect(
        page.locator('[data-testid="developer-pipe-page-tank-schema"]'),
      ).toHaveValue(firstSource);
      const firstIrWait = waitForIrRefresh(page);
      const firstSaveWait = waitForPut(page, "pageTank");
      await page.locator('[data-testid="developer-pipe-page-tank-save"]').click();
      const firstSaveResp = await firstSaveWait;
      expect(firstSaveResp.status(), `pageTank save ${firstSaveResp.status()}`).toBe(200);
      const firstTank = unwrapBody(await firstSaveResp.json(), [
        "PipelinePageDataTank",
        "pipelinePageDataTank",
      ]);
      expect(String(firstTank.schemaSource || "")).toBe(firstSource);
      await firstIrWait;

      // Replace the association with a second schema (PDT-04).
      if (catalog.length > 1) {
        await expect
          .poll(
            async () => {
              const values = await schemaPick
                .locator("option")
                .evaluateAll((os) => os.map((o) => o.value));
              return values.includes(secondSource);
            },
            { timeout: 30_000 },
          )
          .toBe(true);
        await schemaPick.selectOption(secondSource);
      } else {
        await page
          .locator('[data-testid="developer-pipe-page-tank-schema"]')
          .fill(secondSource);
      }
      const replaceIrWait = waitForIrRefresh(page);
      const replaceSaveWait = waitForPut(page, "pageTank");
      await page.locator('[data-testid="developer-pipe-page-tank-save"]').click();
      const replaceResp = await replaceSaveWait;
      expect(replaceResp.status(), `pageTank replace ${replaceResp.status()}`).toBe(200);
      const replacedTank = unwrapBody(await replaceResp.json(), [
        "PipelinePageDataTank",
        "pipelinePageDataTank",
      ]);
      expect(String(replacedTank.schemaSource || "")).toBe(secondSource);
      await replaceIrWait;

      // Attach the enabled JSON Schema contract the mapper validation uses (MAP-08).
      await page
        .locator('[data-testid="developer-pipe-page-tank-json-schema"]')
        .fill('{"type":"object","properties":{"name":{},"sku":{}}}');
      await page
        .locator('[data-testid="developer-pipe-page-tank-json-schema-enabled"]')
        .check();
      const contractIrWait = waitForIrRefresh(page);
      const contractSaveWait = waitForPut(page, "pageTank");
      await page.locator('[data-testid="developer-pipe-page-tank-save"]').click();
      expect((await contractSaveWait).status()).toBe(200);
      await contractIrWait;

      // Field mappings live on the Processing tab.
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await expect(page.locator('[data-testid="developer-pipe-mapper"]')).toBeVisible({
        timeout: 15_000,
      });

      // A document field outside the enabled schema is 400 with the row named (MAP-08).
      await page.locator('[data-testid="developer-pipe-mapper-doc-0"]').fill("bogusField");
      await page.locator('[data-testid="developer-pipe-mapper-backend-0"]').fill("name");
      const badMapperWait = waitForPut(page, "mapper");
      await page.locator('[data-testid="developer-pipe-mapper-save"]').click();
      const badMapperResp = await badMapperWait;
      expect(badMapperResp.status(), "schema-invalid mapping must be 400").toBe(400);
      await expect(page.locator('[data-testid="developer-pipe-mapper-error"]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.locator('[data-testid="developer-pipe-mapper-error"]')).toContainText(
        /Mapping row 1/,
      );

      // Valid rows save; reorder persists (MAP-09).
      await page.locator('[data-testid="developer-pipe-mapper-doc-0"]').fill("name");
      await page.locator('[data-testid="developer-pipe-mapper-add"]').click();
      await page.locator('[data-testid="developer-pipe-mapper-doc-1"]').fill("sku");
      await page.locator('[data-testid="developer-pipe-mapper-backend-1"]').fill("sku");
      const saveIrWait = waitForIrRefresh(page);
      const saveWait = waitForPut(page, "mapper");
      await page.locator('[data-testid="developer-pipe-mapper-save"]').click();
      const saveResp = await saveWait;
      expect(saveResp.status(), `mapper save ${saveResp.status()}`).toBe(200);
      const savedMapper = unwrapBody(await saveResp.json(), ["PipelineMapper", "pipelineMapper"]);
      expect((savedMapper.mappings || []).map((m) => m.documentField)).toEqual(["name", "sku"]);
      await saveIrWait;

      await page.locator('[data-testid="developer-pipe-mapper-down-0"]').click();
      const reorderIrWait = waitForIrRefresh(page);
      const reorderWait = waitForPut(page, "mapper");
      await page.locator('[data-testid="developer-pipe-mapper-save"]').click();
      const reorderResp = await reorderWait;
      expect(reorderResp.status(), `mapper reorder save ${reorderResp.status()}`).toBe(200);
      const reordered = unwrapBody(await reorderResp.json(), ["PipelineMapper", "pipelineMapper"]);
      expect((reordered.mappings || []).map((m) => m.documentField)).toEqual(["sku", "name"]);
      await reorderIrWait;
      await page.screenshot({
        path: path.join("test-results", "live-proof-8484-schema-catalog.png"),
      });

      // Clear all mappings + save empties the stage (MAP-09).
      await page.locator('[data-testid="developer-pipe-mapper-clear"]').click();
      await expect(page.locator('[data-testid="developer-pipe-mapper-doc-0"]')).toHaveCount(0, {
        timeout: 15_000,
      });
      const clearIrWait = waitForIrRefresh(page);
      const clearWait = waitForPut(page, "mapper");
      await page.locator('[data-testid="developer-pipe-mapper-save"]').click();
      const clearResp = await clearWait;
      expect(clearResp.status(), `mapper clear save ${clearResp.status()}`).toBe(200);
      const cleared = unwrapBody(await clearResp.json(), ["PipelineMapper", "pipelineMapper"]);
      const clearedMappings =
        cleared && Array.isArray(cleared.mappings) ? cleared.mappings : [];
      expect(clearedMappings.length).toBe(0);
      await clearIrWait;
      // Cleared stage reloads as a single blank editor row.
      await expect(page.locator('[data-testid="developer-pipe-mapper-doc-0"]')).toHaveValue("", {
        timeout: 15_000,
      });

      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
