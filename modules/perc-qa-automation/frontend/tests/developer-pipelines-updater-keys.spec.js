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
 * Developer Pipelines — updater key columns persist + fail-closed validation
 * (#7457 key-columns slice, parent #1690).
 *
 * Admin opens Developer → Pipelines detail, saves mapper COLUMN mappings on a
 * dedicated update resource (the backend column universe), then saves an
 * updater policy with ordered key columns. Keys prefill on reload through
 * native IR, and an unknown key column fails closed (400) with an inline
 * alert — proving UPD-02 persist + UPD-03 validation without touching
 * backend tables.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-pipelines-updater-keys.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

const KEYS_RESOURCE = "updaterKeys";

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
  await expect(page.locator('[data-testid="developer-pipe-updater"]')).toBeVisible({
    timeout: 15_000,
  });
}

test.describe("Developer Pipelines updater key columns (#7457)", () => {
  test(
    "Admin persists ordered keys, prefill sticks, unknown key fails closed",
    { tag: ["@developer", "@pipelines", "@updater-keys"] },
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
        KEYS_RESOURCE,
      );

      // Backbone universe: exactly two COLUMN mappings (idempotent reruns).
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await expect(page.locator('[data-testid="developer-pipe-mapper-doc-0"]')).toBeVisible({
        timeout: 15_000,
      });
      for (;;) {
        const count = await page
          .locator('[data-testid^="developer-pipe-mapper-doc-"]')
          .count();
        if (count <= 2) break;
        await page.locator('[data-testid="developer-pipe-mapper-remove-2"]').click();
      }
      await page.locator('[data-testid="developer-pipe-mapper-doc-0"]').fill("itemSku");
      await page.locator('[data-testid="developer-pipe-mapper-backend-0"]').fill("sku");
      await page.locator('[data-testid="developer-pipe-mapper-kind-0"]').selectOption("COLUMN");
      const rowCount = await page
        .locator('[data-testid^="developer-pipe-mapper-doc-"]')
        .count();
      if (rowCount < 2) {
        await page.locator('[data-testid="developer-pipe-mapper-add"]').click();
      }
      await page.locator('[data-testid="developer-pipe-mapper-doc-1"]').fill("itemName");
      await page.locator('[data-testid="developer-pipe-mapper-backend-1"]').fill("name");
      await page.locator('[data-testid="developer-pipe-mapper-kind-1"]').selectOption("COLUMN");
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

      // Settle the post-save IR refresh before touching updater controls: its
      // silent reload re-runs the updater prefill effect, which would clobber
      // keys typed into the form first.
      await page.locator('[data-testid="developer-pipe-tab-overview"]').click();
      await expect(page.locator('[data-testid="developer-pipe-ir"]')).toContainText(
        "itemSku",
        { timeout: 15_000 },
      );

      // Persist the updater policy with ordered key columns.
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await page.locator('[data-testid="developer-pipe-updater-allow-update"]').setChecked(true);
      await page.locator('[data-testid="developer-pipe-updater-key-columns"]').fill("sku, name");
      const saveWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/updater(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await page.locator('[data-testid="developer-pipe-updater-save"]').click();
      const saveResp = await saveWait;
      expect(saveResp.status(), `updater save status ${saveResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-updater-notice"]')).toBeVisible({
        timeout: 15_000,
      });

      // Keys prefill across a fresh catalog load (native IR round-trip).
      await openPipelinesCatalog(page);
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-resource"]').fill(
        KEYS_RESOURCE,
      );
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await expect(page.locator('[data-testid="developer-pipe-updater-key-columns"]')).toHaveValue(
        "sku, name",
        { timeout: 15_000 },
      );

      // Unknown key fails closed: 400 + inline alert naming the column.
      await page.locator('[data-testid="developer-pipe-updater-key-columns"]').fill(
        "sku, nope_col",
      );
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
      expect(badResp.status(), `updater save status ${badResp.status()}`).toBe(400);
      await expect(page.locator('[data-testid="developer-pipe-updater-error"]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.locator('[data-testid="developer-pipe-updater-error"]')).toContainText(
        /nope_col/,
      );

      // Blank entries never reach the server (#7481): the editor rejects
      // `sku,,name` client-side with a named error and fires no updater PUT.
      await page.locator('[data-testid="developer-pipe-updater-key-columns"]').fill(
        "sku,,name",
      );
      let blankPutFired = false;
      const blankPutListener = (req) => {
        if (
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/updater(?:\?|$)/i.test(
            req.url(),
          ) &&
          req.method() === "PUT"
        ) {
          blankPutFired = true;
        }
      };
      page.on("request", blankPutListener);
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await page.locator('[data-testid="developer-pipe-updater-save"]').click();
      await expect(page.locator('[data-testid="developer-pipe-updater-error"]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.locator('[data-testid="developer-pipe-updater-error"]')).toContainText(
        /blank/i,
      );
      await page.waitForTimeout(2_000);
      page.off("request", blankPutListener);
      expect(blankPutFired, "blank key entry must not fire an updater PUT").toBe(false);

      await page.screenshot({ path: "test-results/live-proof-7457-updater-keys.png" });

      assertConsoleClean(pageErrors, consoleErrors);
    },
  );

  test(
    "Updater flags reset when switching to a nonexistent resource (#7465)",
    { tag: ["@developer", "@pipelines", "@updater-keys"] },
    async ({ page }) => {
      test.setTimeout(240_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      await openPipelinesCatalog(page);
      const appName = await resolvePipelineAppName(page);
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();

      // Arm the form with every flag on, then point the shared resource input
      // at a name that exists nowhere in native IR. The prefill effect must
      // fall back to the default locked policy instead of carrying the old
      // flags over — and must not fire any updater PUT on its own.
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await page.locator('[data-testid="developer-pipe-updater-allow-insert"]').setChecked(true);
      await page.locator('[data-testid="developer-pipe-updater-allow-update"]').setChecked(true);
      await page.locator('[data-testid="developer-pipe-updater-allow-delete"]').setChecked(true);
      const ghost = `ghost-resource-${Date.now()}`;
      let updaterPutFired = false;
      const updaterPutListener = (req) => {
        if (
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/updater(?:\?|$)/i.test(
            req.url(),
          ) &&
          req.method() === "PUT"
        ) {
          updaterPutFired = true;
        }
      };
      page.on("request", updaterPutListener);
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-resource"]').fill(ghost);
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await expect(
        page.locator('[data-testid="developer-pipe-updater-allow-insert"]'),
      ).not.toBeChecked({ timeout: 15_000 });
      await expect(
        page.locator('[data-testid="developer-pipe-updater-allow-update"]'),
      ).not.toBeChecked();
      await expect(
        page.locator('[data-testid="developer-pipe-updater-allow-delete"]'),
      ).not.toBeChecked();
      await expect(
        page.locator('[data-testid="developer-pipe-updater-key-columns"]'),
      ).toHaveValue("");
      await page.waitForTimeout(2_000);
      page.off("request", updaterPutListener);
      expect(updaterPutFired, "flag reset must not fire an updater PUT").toBe(false);

      await page.screenshot({ path: "test-results/live-proof-7465-updater-flag-reset.png" });

      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
