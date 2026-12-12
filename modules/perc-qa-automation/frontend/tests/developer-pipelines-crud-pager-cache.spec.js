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
 * Developer Pipelines — blank app create (APP-01), resource CRUD (APP-03),
 * pager write (PAG-01/02), and cache config (CCH-01/02) (#8067 / parent #1690).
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

test.describe("Developer Pipelines APP-01, APP-03, PAG-01/02, CCH-01/02 (#8067)", () => {
  test("creates blank app, manages resources, saves pager and cache config", async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);

    await page.goto(developerPipelinesUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-pipe-panel"]')).toBeVisible({
      timeout: 20_000,
    });

    const appName = `qa_pipe_8067_${Date.now()}`;
    await expect(page.locator('[data-testid="developer-pipe-create"]')).toBeVisible();
    await page.fill('[data-testid="developer-pipe-create-name"]', appName);
    await page.fill('[data-testid="developer-pipe-create-desc"]', "QA 8067 blank app");
    await page.click('[data-testid="developer-pipe-create-submit"]');
    await expect(page.locator('[data-testid="developer-pipe-create-notice"]')).toBeVisible({
      timeout: 15_000,
    });

    await page
      .locator(catalogOpenByExactName("developer-pipe-open", "data-pipe-name", appName))
      .click();
    await expect(page.locator('[data-testid="developer-pipe-detail"]')).toBeVisible({
      timeout: 15_000,
    });

    // APP-03: Add and rename resource
    await expect(page.locator('[data-testid="developer-pipe-resource-crud"]')).toBeVisible();
    await page.fill('[data-testid="developer-pipe-res-name"]', "items");
    await page.selectOption('[data-testid="developer-pipe-res-kind"]', "QUERY");
    await page.click('[data-testid="developer-pipe-res-add"]');
    await expect(page.locator('[data-testid="developer-pipe-res-notice"]')).toBeVisible({
      timeout: 10_000,
    });

    await page.fill('[data-testid="developer-pipe-res-name"]', "items_v2");
    await page.click('[data-testid="developer-pipe-res-rename"]');
    await expect(page.locator('[data-testid="developer-pipe-res-notice"]')).toContainText(
      "items_v2",
      { timeout: 10_000 },
    );

    // PAG-01/02 & CCH-01/02: Processing & Data tab
    await page.click('[data-testid="developer-pipe-tab-processing"]');
    await page.click('[data-testid="developer-pipe-lock-edit"]');

    await page.fill('[data-testid="developer-pipe-pager-rows"]', "25");
    await page.fill('[data-testid="developer-pipe-pager-pages"]', "5");
    await page.fill('[data-testid="developer-pipe-pager-links"]', "3");
    await page.fill('[data-testid="developer-pipe-pager-sort-input"]', "ITEMS.NAME:desc");
    await page.click('[data-testid="developer-pipe-pager-save"]');
    await expect(page.locator('[data-testid="developer-pipe-pager-notice"]')).toBeVisible({
      timeout: 10_000,
    });

    await page.check('[data-testid="developer-pipe-cache-enabled"]');
    await page.fill('[data-testid="developer-pipe-cache-keys"]', "PSXUserContext/User/Name");
    await page.fill('[data-testid="developer-pipe-cache-deps"]', "otherApp/otherRes");
    await page.click('[data-testid="developer-pipe-cache-save"]');
    await expect(page.locator('[data-testid="developer-pipe-cache-notice"]')).toBeVisible({
      timeout: 10_000,
    });

    await page.screenshot({
      path: "test-results/live-proof-8067-pipelines-crud-pager-cache.png",
    });

    // Clean up resource and test app
    await page.click('[data-testid="developer-pipe-tab-overview"]');
    await page.click('[data-testid="developer-pipe-res-delete"]');
    await expect(page.locator('[data-testid="developer-pipe-res-notice"]')).toBeVisible({
      timeout: 10_000,
    });

    await page.click('[data-testid="developer-pipe-delete"]');
    await page.click('[data-testid="developer-catalog-confirm-submit"]');
    await expect(page.locator('[data-testid="developer-pipe-panel"]')).toBeVisible({
      timeout: 15_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
