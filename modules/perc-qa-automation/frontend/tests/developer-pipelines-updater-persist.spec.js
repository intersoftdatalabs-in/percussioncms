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
 * Developer Pipelines — updater write policy persist + execute fail-closed (#7427,
 * parent #1690).
 *
 * Admin opens Developer → Pipelines detail, saves an insert-only update policy
 * on a dedicated update resource, sees the flags prefilled on reload, then
 * Test invoke with a disallowed mutation operation (`delete`) fails closed
 * with the updater enforcement message — proving persisted UPD-01 flags drive
 * UPD-04 execute enforcement without touching backend tables.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-pipelines-updater-persist.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

const UPDATER_RESOURCE = "updaterPolicy";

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

test.describe("Developer Pipelines update policy (#7427)", () => {
  test(
    "Admin saves insert-only policy, prefill sticks, disallowed delete fails closed",
    { tag: ["@developer", "@pipelines", "@updater-persist"] },
    async ({ page }) => {
      test.setTimeout(180_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      await openPipelinesCatalog(page);
      const appName = await resolvePipelineAppName(page);
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();

      // Point every resource-scoped editor at the dedicated update resource.
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-resource"]').fill(
        UPDATER_RESOURCE,
      );

      // Normalize to insert-only (idempotent across reruns).
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await page.locator('[data-testid="developer-pipe-updater-allow-insert"]').setChecked(true);
      await page.locator('[data-testid="developer-pipe-updater-allow-update"]').setChecked(false);
      await page.locator('[data-testid="developer-pipe-updater-allow-delete"]').setChecked(false);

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

      // Prefill sticks across a fresh catalog load (persisted flags round-trip
      // through native IR — reload alone drops in-app detail selection state).
      await openPipelinesCatalog(page);
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-resource"]').fill(
        UPDATER_RESOURCE,
      );
      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      await expect(
        page.locator('[data-testid="developer-pipe-updater-allow-insert"]'),
      ).toBeChecked({ timeout: 15_000 });
      await expect(
        page.locator('[data-testid="developer-pipe-updater-allow-update"]'),
      ).not.toBeChecked();
      await expect(
        page.locator('[data-testid="developer-pipe-updater-allow-delete"]'),
      ).not.toBeChecked();

      // Disallowed mutation fails closed before any backend write.
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-body"]').fill(
        JSON.stringify({ operation: "delete" }),
      );
      const executeWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/execute(?:\?|$)/i.test(r.url()) &&
          r.request().method() === "POST",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-run"]').click();
      const executeResp = await executeWait;
      expect(executeResp.status(), `execute status ${executeResp.status()}`).toBe(400);
      await expect(page.locator('[data-testid="developer-pipe-invoke-error"]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.locator('[data-testid="developer-pipe-invoke-error"]')).toContainText(
        /does not allow delete/i,
      );

      await page.screenshot({ path: "test-results/live-proof-7427-pipeline-updater-persist.png" });

      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
