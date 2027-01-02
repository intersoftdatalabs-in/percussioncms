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
 * Developer Pipelines Problems / Validation (#9962 / parent #1690).
 *
 * Admin opens Developer → Pipelines detail, opens Runtime & Diagnostics, and
 * verifies the Problems section loads live diagnostics from Admin
 * `GET /services/pipelines/{idOrName}/validation` (200) and that the
 * Re-validate control refreshes the diagnostics on demand.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-pipelines-problems.spec.js
 *   perc-devctl qa-down
 * </pre>
 *
 * Optional: PIPELINE_APP_NAME=<exact catalog name> (default: first safe row).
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

const CRITICAL_PIPELINE_APPS = new Set([
  "administration",
  "cm",
  "rhythmyx",
  "webservices",
]);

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
  const safe = names.filter((n) => !CRITICAL_PIPELINE_APPS.has(n.toLowerCase()));
  const chosen = safe.find((n) => /^sys_/i.test(n)) || safe[0] || names[0];
  if (CRITICAL_PIPELINE_APPS.has(chosen.toLowerCase())) {
    throw new Error(
      `Only critical pipeline apps available (${chosen}); set PIPELINE_APP_NAME to a safe app`,
    );
  }
  return chosen;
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

async function waitProblemsResolved(page) {
  const loading = page.locator('[data-testid="developer-pipe-problems-loading"]');
  await expect(loading).toHaveCount(0, { timeout: 30_000 });
  const unavailable = page.locator('[data-testid="developer-pipe-problems-unavailable"]');
  const empty = page.locator('[data-testid="developer-pipe-problems-empty"]');
  const table = page.locator('[data-testid="developer-pipe-problems-table"]');
  const forbidden = page.locator('[data-testid="developer-pipe-problems-forbidden"]');
  const err = page.locator('[data-testid="developer-pipe-problems-error"]');
  await expect(
    unavailable.or(empty).or(table).or(forbidden).or(err).first(),
  ).toBeVisible({ timeout: 10_000 });
}

test.describe("Developer Pipelines Problems / Validation (#9962)", () => {
  test(
    "Admin loads live validation diagnostics and re-validates on demand",
    { tag: ["@developer", "@pipelines", "@problems"] },
    async ({ page }) => {
      test.setTimeout(180_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      await openPipelinesCatalog(page);
      const appName = await resolvePipelineAppName(page);

      const initialValidation = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/validation(?:\?|$)/i.test(r.url()) &&
          r.request().method() === "GET",
        { timeout: 45_000 },
      );
      await openPipelineDetail(page, appName);
      const initialResp = await initialValidation;
      expect(initialResp.status(), `GET validation status for ${appName}`).toBe(200);

      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      const section = page.locator('[data-testid="developer-pipe-problems"]');
      await expect(section).toBeVisible({ timeout: 15_000 });
      await waitProblemsResolved(page);

      const revalidate = page.locator('[data-testid="developer-pipe-problems-revalidate"]');
      await expect(revalidate).toBeVisible({ timeout: 10_000 });
      await expect(revalidate).toBeEnabled({ timeout: 10_000 });
      await expect(revalidate).toHaveText("Re-validate");

      const revalidateWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/validation(?:\?|$)/i.test(r.url()) &&
          r.request().method() === "GET",
        { timeout: 45_000 },
      );
      await revalidate.click();
      const revalidateResp = await revalidateWait;
      expect(revalidateResp.status(), `Re-validate GET status for ${appName}`).toBe(200);

      await waitProblemsResolved(page);
      await expect(revalidate).toBeEnabled({ timeout: 15_000 });
      await expect(revalidate).toHaveText("Re-validate");

      const table = page.locator('[data-testid="developer-pipe-problems-table"]');
      if (await table.isVisible()) {
        await expect(table).toHaveJSProperty("tagName", "TABLE");
        await expect(table.locator("thead th")).toHaveCount(5);
      }

      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
