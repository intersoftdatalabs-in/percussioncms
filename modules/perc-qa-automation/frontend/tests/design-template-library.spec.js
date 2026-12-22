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
 * Design SPA template library list shell (#2808 / parent #2631).
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/design-template-library.spec.js
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 *
 * Entry: spa.jsp?entry=design&section=templates
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  catalogRowSelector,
} = require("./helpers/developer-catalog-selectors");
const { filterConsoleNoise } = require("./helpers/design-spa-surface");

function designTemplatesUrl() {
  const q = new URLSearchParams({
    entry: "design",
    section: "templates",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function collectConsoleErrors(page) {
  const consoleErrors = [];
  page.on("pageerror", (err) => {
    consoleErrors.push(String(err && err.message ? err.message : err));
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  return consoleErrors;
}

async function createTemplateThroughDialog(page, name) {
  await page.locator('[data-testid="design-tpl-create"]').click();
  await expect(
    page.locator('[data-testid="design-tpl-create-dialog"]'),
  ).toBeVisible({ timeout: 10_000 });
  await page.locator('[data-testid="design-tpl-create-name"]').fill(name);
  await page.locator('[data-testid="design-tpl-create-submit"]').click();
  await expect(
    page.locator('[data-testid="design-tpl-create-dialog"]'),
  ).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('[data-testid="design-tpl-table"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="design-tpl-table"]')).toContainText(
    name,
    { timeout: 20_000 },
  );
}

async function deleteTemplateRowByName(page, name) {
  const row = page
    .locator('[data-testid^="design-tpl-row-"]')
    .filter({ hasText: name });
  await expect(row).toHaveCount(1, { timeout: 15_000 });
  await row.locator('[data-testid^="design-tpl-delete-"]').click();
  await expect(
    page.locator('[data-testid="design-tpl-delete-dialog"]'),
  ).toBeVisible({ timeout: 10_000 });
  await page.locator('[data-testid="design-tpl-delete-submit"]').click();
  await expect(
    page.locator('[data-testid="design-tpl-delete-dialog"]'),
  ).toHaveCount(0, { timeout: 20_000 });
  await expect(
    page.locator('[data-testid="design-tpl-panel"]'),
  ).not.toContainText(name, { timeout: 20_000 });
}

/**
 * Best-effort teardown helper: navigate to the list and delete a fixture row
 * when present, so a failed assertion never leaks a template into later runs.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} name
 */
async function deleteTemplateByNameIfPresent(page, name) {
  try {
    await page.goto(designTemplatesUrl(), { waitUntil: "networkidle" });
    const row = page
      .locator('[data-testid^="design-tpl-row-"]')
      .filter({ hasText: name });
    if ((await row.count()) === 0) {
      return;
    }
    await row.first().locator('[data-testid^="design-tpl-delete-"]').click();
    const dialog = page.locator('[data-testid="design-tpl-delete-dialog"]');
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    await page.locator('[data-testid="design-tpl-delete-submit"]').click();
    await expect(dialog).toHaveCount(0, { timeout: 20_000 });
  } catch (cleanupErr) {
    console.warn(`template cleanup failed for ${name}:`, cleanupErr);
  }
}

test.describe("Design template library list shell (#2808)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsAdmin(page);
  });

  test("route shell, list or empty/error, optional editor open @smoke @ui", async ({
    page,
  }) => {
    const consoleErrors = collectConsoleErrors(page);
    await page.goto(designTemplatesUrl(), { waitUntil: "networkidle" });

    await expect(page.locator('[data-testid="perc-spa-topnav"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="nav-design"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.locator('[data-testid="tab-design-templates"]'),
    ).toBeVisible({ timeout: 15_000 });

    const error = page.locator('[data-testid="design-tpl-error"]');
    const panel = page.locator('[data-testid="design-tpl-panel"]');
    const empty = page.locator('[data-testid="design-tpl-empty"]');

    await expect(panel.or(empty).or(error).first()).toBeVisible({
      timeout: 30_000,
    });

    if (await error.isVisible()) {
      const msg = (await error.innerText()).trim();
      throw new Error(`Design templates catalog error: ${msg}`);
    }

    let createdFixture = null;
    try {
      if (await empty.isVisible()) {
        // Empty catalog is a valid shell state on bare CMS images; create an
        // isolated template so the row/editor path is still exercised.
        createdFixture = `qa.lib.tpl.${Date.now()}`;
        await createTemplateThroughDialog(page, createdFixture);
      }

      const firstRow = page.locator(catalogRowSelector("design-tpl-row", 0));
      await expect(firstRow).toBeVisible({ timeout: 15_000 });
      const openBtn = page.locator('[data-testid="design-tpl-open-0"]');
      await expect(openBtn).toBeVisible({ timeout: 5_000 });
      await openBtn.click();

      await expect(page.locator('[data-testid="design-tpl-editor"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="design-tpl-editor-source-edit"]'),
      ).toBeVisible({ timeout: 20_000 });
      await expect(
        page.locator('[data-testid="design-tpl-editor-name"]'),
      ).toBeVisible();

      await page.locator('[data-testid="design-tpl-editor-back"]').click();
      await expect(page.locator('[data-testid="design-tpl-editor"]')).toHaveCount(
        0,
      );
      await expect(page.locator('[data-testid="design-tpl-panel"]')).toBeVisible();
    } finally {
      if (createdFixture) {
        await deleteTemplateByNameIfPresent(page, createdFixture);
      }
    }

    expect(filterConsoleNoise(consoleErrors)).toEqual([]);
  });

  test("catalog load failure names the error and reload recovers @ui", async ({
    page,
  }) => {
    const consoleErrors = collectConsoleErrors(page);

    let failNext = true;
    await page.route("**/services/templates", async (route) => {
      if (failNext) {
        failNext = false;
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ message: "qa simulated catalog failure" }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto(designTemplatesUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
      timeout: 20_000,
    });

    const error = page.locator('[data-testid="design-tpl-error"]');
    await expect(error).toBeVisible({ timeout: 30_000 });
    await expect(error).toContainText(/Could not load templates/i);
    await expect(page.locator('[data-testid="design-tpl-empty"]')).toHaveCount(
      0,
    );
    await expect(page.locator('[data-testid="design-tpl-table"]')).toHaveCount(
      0,
    );

    await page.unroute("**/services/templates");
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="design-tpl-error"]')).toHaveCount(
      0,
    );
    await expect(
      page
        .locator('[data-testid="design-tpl-panel"]')
        .or(page.locator('[data-testid="design-tpl-empty"]'))
        .first(),
    ).toBeVisible({ timeout: 30_000 });

    expect(filterConsoleNoise(consoleErrors)).toEqual([]);
  });

  test("created template persists across reload and delete removes it @ui", async ({
    page,
  }) => {
    const consoleErrors = collectConsoleErrors(page);
    const name = `qa.lib.persist.${Date.now()}`;

    await page.goto(designTemplatesUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="design-tpl-error"]')).toHaveCount(
      0,
    );

    try {
      await createTemplateThroughDialog(page, name);

      await page.reload({ waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="design-tpl-table"]')).toContainText(
        name,
        { timeout: 20_000 },
      );

      await deleteTemplateRowByName(page, name);
      await page.reload({ waitUntil: "networkidle" });
      await expect(
        page.locator('[data-testid="design-tpl-panel"]'),
      ).not.toContainText(name, { timeout: 20_000 });
    } finally {
      await deleteTemplateByNameIfPresent(page, name);
    }

    expect(filterConsoleNoise(consoleErrors)).toEqual([]);
  });
});
