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
 * Design SPA source + JEXL bindings editor (#2809 / parent #2631).
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/design-template-source-editor.spec.js
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 *
 * Entry: spa.jsp?entry=design&section=templates
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { filterConsoleNoise } = require("./helpers/design-spa-surface");

function designTemplatesUrl() {
  const q = new URLSearchParams({
    entry: "design",
    section: "templates",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

async function createTemplateThroughDialog(page, name) {
  await page.locator('[data-testid="design-tpl-create"]').click();
  await expect(
    page.locator('[data-testid="design-tpl-create-dialog"]'),
  ).toBeVisible({ timeout: 10_000 });
  await page.locator('[data-testid="design-tpl-create-name"]').fill(name);
  await page.locator('[data-testid="design-tpl-create-label"]').fill(name);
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

async function openTemplateEditor(page, name) {
  const row = page.locator('[data-testid^="design-tpl-row-"]').filter({
    hasText: name,
  });
  await expect(row).toHaveCount(1, { timeout: 15_000 });
  await row.locator('[data-testid^="design-tpl-open-"]').click();
  await expect(page.locator('[data-testid="design-tpl-editor"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    page.locator('[data-testid="design-tpl-editor-name"]'),
  ).toContainText(name, { timeout: 20_000 });
}

/**
 * Best-effort teardown helper: return to the catalog and delete the isolated
 * fixture template if a failed assertion left it behind.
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

test.describe("Design template source + JEXL editor (#2809)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsAdmin(page);
  });

  test("validation blocks save, edited source persists after reload, cleanup deletes @smoke @ui", async ({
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

    const name = `qa.src.tpl.${Date.now()}`;

    await page.goto(designTemplatesUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
      timeout: 20_000,
    });
    const catalogError = page.locator('[data-testid="design-tpl-error"]');
    if (await catalogError.isVisible()) {
      throw new Error(
        `Design templates catalog error: ${(await catalogError.innerText()).trim()}`,
      );
    }

    try {
      // Create an isolated modern template so the test never mutates seeded rows.
      await createTemplateThroughDialog(page, name);
      await openTemplateEditor(page, name);

      const source = page.locator('[data-testid="design-tpl-editor-source-edit"]');
      await expect(source).toBeVisible({ timeout: 20_000 });

      // Negative/validation path: an empty binding blocks save before any PUT.
      await page.locator('[data-testid="design-tpl-binding-add"]').click();
      const marker = `<!-- design-2809-${Date.now()} -->`;
      const original = await source.inputValue();
      const nextSource = original.endsWith("\n")
        ? `${original}${marker}\n`
        : `${original}\n${marker}\n`;
      await source.fill(nextSource);

      const saveBtn = page.locator('[data-testid="design-tpl-editor-save"]');
      await expect(saveBtn).toBeEnabled({ timeout: 5_000 });
      await saveBtn.click();

      const validation = page.locator(
        '[data-testid="design-tpl-editor-validation"]',
      );
      await expect(validation).toBeVisible({ timeout: 10_000 });
      await expect(validation).toContainText(/bindings\[0\]\.variable/);
      await expect(
        page.locator('[data-testid="design-tpl-editor-notice"]'),
      ).toHaveCount(0);

      // Clearing the invalid binding allows the save to proceed.
      await page.locator('[data-testid="design-tpl-binding-remove-0"]').click();
      await expect(validation).toHaveCount(0);
      await saveBtn.click();

      await expect(
        page.locator('[data-testid="design-tpl-editor-notice"]'),
      ).toBeVisible({ timeout: 30_000 });
      await expect(
        page.locator('[data-testid="design-tpl-editor-error"]'),
      ).toHaveCount(0);

      // Reload persistence: reopen the template and prove the marker was saved.
      await page.reload({ waitUntil: "networkidle" });
      await openTemplateEditor(page, name);
      await expect(
        page.locator('[data-testid="design-tpl-editor-source-edit"]'),
      ).toHaveValue(new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

      // Cleanup: delete the isolated template from the editor.
      await page.locator('[data-testid="design-tpl-editor-delete"]').click();
      const deleteDialog = page.locator(
        '[data-testid="design-tpl-delete-dialog"]',
      );
      await expect(deleteDialog).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="design-tpl-delete-confirm"]'),
      ).toContainText(name);
      await page.locator('[data-testid="design-tpl-delete-submit"]').click();
      await expect(deleteDialog).toHaveCount(0, { timeout: 20_000 });
      await expect(page.locator('[data-testid="design-tpl-panel"]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        page.locator('[data-testid="design-tpl-panel"]'),
      ).not.toContainText(name, { timeout: 20_000 });
    } finally {
      await deleteTemplateByNameIfPresent(page, name);
    }

    expect(filterConsoleNoise(consoleErrors)).toEqual([]);
  });
});
