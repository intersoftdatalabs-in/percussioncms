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
 * Design SPA create template without Widget XML (#3305 / #3578 / parent #2631).
 *
 * Required on perc-devctl qa-up H2 — no skip when create chrome is missing.
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/design-template-create.spec.js
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 *
 * Entry: spa.jsp?entry=design&section=templates
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  createBodyHasWidgetXml,
  filterConsoleNoise,
  isTemplateCreatePost,
} = require("./helpers/design-spa-surface");

function designTemplatesUrl() {
  const q = new URLSearchParams({
    entry: "design",
    section: "templates",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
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
 * Best-effort teardown helper: delete the isolated fixture template if it is
 * still present, navigating back to the catalog when the test failed mid-flow.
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

test.describe("Design template create (#3305)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsAdmin(page);
  });

  test("rejects empty, spaced, and malformed names without posting @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => {
      consoleErrors.push(String(err && err.message ? err.message : err));
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    let createPosts = 0;
    page.on("request", (req) => {
      if (isTemplateCreatePost(req)) {
        createPosts += 1;
      }
    });

    await page.goto(designTemplatesUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
      timeout: 20_000,
    });
    const error = page.locator('[data-testid="design-tpl-error"]');
    if (await error.isVisible()) {
      throw new Error(`Design templates catalog error: ${(await error.innerText()).trim()}`);
    }

    const createBtn = page.locator('[data-testid="design-tpl-create"]');
    await expect(createBtn).toBeVisible({ timeout: 30_000 });
    await createBtn.click();
    const dialog = page.locator('[data-testid="design-tpl-create-dialog"]');
    await expect(dialog).toBeVisible({ timeout: 10_000 });

    const nameInput = page.locator('[data-testid="design-tpl-create-name"]');
    const submit = page.locator('[data-testid="design-tpl-create-submit"]');
    const createError = page.locator('[data-testid="design-tpl-create-error"]');

    // Empty name validation.
    await submit.click();
    await expect(createError).toBeVisible({ timeout: 5_000 });
    await expect(createError).toContainText(/Name is required/i);

    // Whitespace validation.
    await nameInput.fill("has space");
    await submit.click();
    await expect(createError).toContainText(/cannot contain spaces/i);

    // Format validation (must start with letter, allowed chars only).
    await nameInput.fill("1bad");
    await submit.click();
    await expect(createError).toContainText(/must start with a letter/i);

    expect(createPosts, "invalid names must not POST").toBe(0);

    // Cancel closes and reopening resets the local validation state.
    await page.locator('[data-testid="design-tpl-create-cancel"]').click();
    await expect(dialog).toHaveCount(0, { timeout: 10_000 });
    await createBtn.click();
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    await expect(nameInput).toHaveValue("");
    await expect(createError).toHaveCount(0);

    expect(filterConsoleNoise(consoleErrors)).toEqual([]);
  });

  test("creates a modern template, survives reload, rejects duplicate, cleans up @smoke @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => {
      consoleErrors.push(String(err && err.message ? err.message : err));
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    const name = `qa.create.tpl.${Date.now()}`;

    await page.goto(designTemplatesUrl(), { waitUntil: "networkidle" });

    await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
      timeout: 20_000,
    });

    const error = page.locator('[data-testid="design-tpl-error"]');
    const createBtn = page.locator('[data-testid="design-tpl-create"]');
    await expect(createBtn).toBeVisible({ timeout: 30_000 });

    if (await error.isVisible()) {
      const msg = (await error.innerText()).trim();
      throw new Error(`Design templates catalog error: ${msg}`);
    }

    try {
      await createBtn.click();
      const dialog = page.locator('[data-testid="design-tpl-create-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(dialog).toHaveAttribute(
        "aria-describedby",
        "design-tpl-create-hint",
      );
      await page.locator('[data-testid="design-tpl-create-name"]').fill(name);
      await page.locator('[data-testid="design-tpl-create-label"]').fill(name);

      const createPost = page.waitForResponse(
        (r) => isTemplateCreatePost(r.request()),
        { timeout: 20_000 },
      );
      await page.locator('[data-testid="design-tpl-create-submit"]').click();
      const postResp = await createPost;
      expect(postResp.ok(), `POST /services/templates ${postResp.status()}`).toBe(
        true,
      );
      expect(createBodyHasWidgetXml(postResp.request().postData())).toBe(false);

      await expect(dialog).toHaveCount(0, { timeout: 20_000 });
      await expect(page.locator('[data-testid="design-tpl-table"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="design-tpl-table"]')).toContainText(
        name,
      );

      // Reload persistence: the created template is served from the catalog.
      await page.reload({ waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="design-tpl-table"]')).toContainText(
        name,
        { timeout: 20_000 },
      );

      // Negative path: duplicate create is rejected and the dialog stays open.
      await page.locator('[data-testid="design-tpl-create"]').click();
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="design-tpl-create-name"]').fill(name);
      const dupPost = page.waitForResponse(
        (r) => isTemplateCreatePost(r.request()),
        { timeout: 20_000 },
      );
      await page.locator('[data-testid="design-tpl-create-submit"]').click();
      const dupResp = await dupPost;
      expect(
        dupResp.ok(),
        `duplicate POST /services/templates should fail (got ${dupResp.status()})`,
      ).toBe(false);
      await expect(
        page.locator('[data-testid="design-tpl-create-error"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(dialog).toBeVisible();
      await page.locator('[data-testid="design-tpl-create-cancel"]').click();
      await expect(dialog).toHaveCount(0, { timeout: 10_000 });

      // Cleanup: delete the isolated fixture so repeated runs stay clean.
      await deleteTemplateRowByName(page, name);

      expect(filterConsoleNoise(consoleErrors)).toEqual([]);
    } finally {
      await deleteTemplateByNameIfPresent(page, name);
    }

    expect(filterConsoleNoise(consoleErrors)).toEqual([]);
  });
});
