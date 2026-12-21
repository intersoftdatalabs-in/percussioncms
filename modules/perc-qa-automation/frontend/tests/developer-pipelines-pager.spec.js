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
 * Developer Pipelines — results paging read (#7812 / parent #1690).
 *
 * Admin opens Developer → Pipelines detail; the Results paging section calls
 * GET /services/pipelines/{app}/resources/{resource}/pager and renders page
 * size, page caps, and the ordered sort spec (or the named empty state when
 * the resource carries no paging). Read-only: no PUT in scope (PAG-01/02 read).
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-pipelines-pager.spec.js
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
  for (let i = 0; i < count; i += 1) {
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

async function ensurePagerResource(page) {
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
  const fallback = "items";
  await input.fill(fallback);
  return fallback;
}

test.describe("Developer Pipelines results paging read (#7812)", () => {
  test(
    "Admin sees pager settings or the named empty state for the selected resource",
    { tag: ["@developer", "@pipelines", "@pager"] },
    async ({ page }) => {
      test.setTimeout(180_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      await openPipelinesCatalog(page);
      const appName = await resolvePipelineAppName(page);
      // Arm before opening the detail: the pager read fires once when the
      // detail load selects its default resource.
      const pagerWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/pager(?:\?|$)/i.test(r.url()) &&
          r.request().method() === "GET",
        { timeout: 45_000 },
      );
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();

      const resource = await ensurePagerResource(page);
      const pagerResp = await pagerWait;
      expect(pagerResp.status(), `pager status ${pagerResp.status()}`).toBe(200);
      expect(resource.length).toBeGreaterThan(0);

      await page.locator('[data-testid="developer-pipe-tab-processing"]').click();
      const section = page.locator('[data-testid="developer-pipe-pager"]');
      await expect(section).toBeVisible({ timeout: 15_000 });
      const values = page.locator('[data-testid="developer-pipe-pager-values"]');
      const empty = page.locator('[data-testid="developer-pipe-pager-empty"]');
      await expect(values.or(empty).first()).toBeVisible({ timeout: 15_000 });
      if (await values.isVisible()) {
        const text = ((await values.innerText()) || "").trim();
        expect(text.length).toBeGreaterThan(0);
        expect(text).toMatch(/Max rows per page|Max pages/);
        const sortTable = page.locator('[data-testid="developer-pipe-pager-sort"]');
        if (await sortTable.count()) {
          await expect(sortTable).toHaveJSProperty("tagName", "TABLE");
          await expect(sortTable.locator("thead th")).toHaveCount(2);
          const rows = page.locator('[data-testid^="developer-pipe-pager-sort-row-"]');
          expect(await rows.count()).toBeGreaterThan(0);
          const first = ((await rows.first().innerText()) || "").trim();
          expect(first.length).toBeGreaterThan(0);
        } else {
          await expect(
            page.locator('[data-testid="developer-pipe-pager-sort-empty"]'),
          ).toBeVisible();
        }
      } else {
        await expect(empty).toContainText(/No result paging/i);
      }

      await page.screenshot({
        path: `test-results/live-proof-7812-pager-${Date.now()}.png`,
      });
      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
