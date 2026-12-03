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
 * Design SPA legacy-backed deprecation banner (#7611 / parent #2626 shim-6).
 *
 * Creates a Legacy / XSL template through the create dialog, opens it in the
 * Design editor, and asserts the deprecation banner (runbook pointer +
 * migration entry action). Cleans up by deleting the template from the
 * editor so repeated QA runs do not accumulate fixtures.
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/design-template-legacy-banner.spec.js
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 *
 * Entry: spa.jsp?entry=design&section=templates
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  TEST_IDS,
  designTemplatesUrl,
  filterConsoleNoise,
} = require("./helpers/design-spa-surface");

const LEGACY_ASSEMBLER_VALUE =
  "Java/global/percussion/assembly/legacyAssembler";

test.describe("Design legacy-backed deprecation banner (#7611)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(180_000);
    await loginAsAdmin(page);
  });

  test("legacy template shows deprecation banner with runbook pointer @smoke @ui", async ({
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

    const name = `qa.legacy.tpl.${Date.now()}`;

    await page.goto(designTemplatesUrl(BASE_URL), { waitUntil: "networkidle" });

    await expect(page.locator(`[data-testid="${TEST_IDS.shell}"]`)).toBeVisible({
      timeout: 20_000,
    });

    const error = page.locator(`[data-testid="${TEST_IDS.error}"]`);
    const createBtn = page.locator(`[data-testid="${TEST_IDS.create}"]`);
    await expect(createBtn).toBeVisible({ timeout: 30_000 });

    if (await error.isVisible()) {
      const msg = (await error.innerText()).trim();
      throw new Error(`Design templates catalog error: ${msg}`);
    }

    // Create a legacy-backed template through the supported dialog.
    await createBtn.click();
    await expect(
      page.locator(`[data-testid="${TEST_IDS.createDialog}"]`),
    ).toBeVisible({ timeout: 10_000 });
    await page.locator(`[data-testid="${TEST_IDS.createName}"]`).fill(name);
    await page
      .locator('[data-testid="design-tpl-create-assembler"]')
      .selectOption({ value: LEGACY_ASSEMBLER_VALUE });
    await page.locator(`[data-testid="${TEST_IDS.createSubmit}"]`).click();

    await expect(
      page.locator(`[data-testid="${TEST_IDS.createDialog}"]`),
    ).toHaveCount(0, { timeout: 20_000 });
    const table = page.locator(`[data-testid="${TEST_IDS.table}"]`);
    await expect(table).toBeVisible({ timeout: 20_000 });
    await expect(table).toContainText(name, { timeout: 20_000 });

    // Open the new row in the Design editor.
    const row = page.locator('[data-testid^="design-tpl-row-"]').filter({
      hasText: name,
    });
    await expect(row).toHaveCount(1, { timeout: 15_000 });
    await row.locator('[data-testid^="design-tpl-open-"]').click();

    const editor = page.locator(`[data-testid="${TEST_IDS.editor}"]`);
    await expect(editor).toBeVisible({ timeout: 20_000 });
    await expect(
      page.locator('[data-testid="design-tpl-editor-source-edit"]'),
    ).toBeVisible({ timeout: 20_000 });

    // Deprecation banner with runbook pointer + migration entry action.
    const banner = page.locator(
      '[data-testid="design-tpl-editor-legacy-banner"]',
    );
    await expect(banner).toBeVisible({ timeout: 10_000 });
    await expect(banner).toContainText(/Legacy \/ XSL/i);
    const runbook = page.locator(
      '[data-testid="design-tpl-editor-legacy-runbook"]',
    );
    await expect(runbook).toContainText(
      "admin-legacy-definition-xml-upgrade-path",
    );
    await expect(runbook).toContainText("admin-xsl-legacy-assembler");
    const reviewBtn = page.locator(
      '[data-testid="design-tpl-editor-legacy-review-assembler"]',
    );
    await expect(reviewBtn).toBeVisible();
    await reviewBtn.click();
    await expect(
      page.locator('[data-testid="design-tpl-assembler-select"]'),
    ).toBeFocused({ timeout: 5_000 });

    // Proof capture for the C5 live-proof record.
    await page.screenshot({
      path: `test-results/live-proof-7611-legacy-banner.png`,
    });

    // Cleanup: delete from the editor so later runs start clean.
    await page.locator(`[data-testid="${TEST_IDS.editorDelete}"]`).click();
    const deleteDialog = page.locator(
      `[data-testid="${TEST_IDS.deleteDialog}"]`,
    );
    await expect(deleteDialog).toBeVisible({ timeout: 10_000 });
    await page.locator(`[data-testid="${TEST_IDS.deleteSubmit}"]`).click();
    await expect(
      page.locator(`[data-testid="${TEST_IDS.panel}"]`),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.locator(`[data-testid="${TEST_IDS.panel}"]`),
    ).not.toContainText(name, { timeout: 20_000 });

    expect(filterConsoleNoise(consoleErrors)).toEqual([]);
  });
});
