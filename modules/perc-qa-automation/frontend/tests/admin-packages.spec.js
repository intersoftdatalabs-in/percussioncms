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
 * Admin Package Manager (Slice 1 / #8046 / #8052).
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/admin-packages.spec.js
 *   npm run test:surface -- --tag packages
 *
 * @tag packages
 * @tag admin
 */

const fs = require("node:fs");
const path = require("node:path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, loginAsEditor, BASE_URL } = require("./helpers/auth");

function adminPackagesUrl() {
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=packages&_=${Date.now()}`;
}

/**
 * @param {import('@playwright/test').Page} page
 */
async function openPackagesTab(page) {
  await page.goto(adminPackagesUrl(), { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("perc-spa-app")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("perc-admin-shell")).toBeVisible({
    timeout: 30_000,
  });
  const packagesTab = page.getByTestId("tab-packages");
  await expect(packagesTab).toBeVisible({ timeout: 15_000 });
  if ((await packagesTab.getAttribute("aria-selected")) !== "true") {
    await packagesTab.click();
  }
  await expect(page.getByTestId("perc-packages-section")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByTestId("packages-table")).toBeVisible({
    timeout: 20_000,
  });
}

test.describe("Admin Package Manager @packages @admin", () => {
  test("Admin can view packages, filter, inspect Verify dialog, and enforce selection guards", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    await loginAsAdmin(page);
    await openPackagesTab(page);

    const rows = page.locator('[data-testid^="package-row-"]');
    const rowCount = await rows.count();
    expect(rowCount).toBeGreaterThan(0);

    // Capture live proof screenshot of the settled Packages grid
    const proofDir = path.join(process.cwd(), "test-results");
    fs.mkdirSync(proofDir, { recursive: true });
    await page.screenshot({
      path: path.join(proofDir, "live-proof-8052-admin-packages.png"),
      fullPage: false,
    });

    // Select first selectable package checkbox
    const firstCheckbox = page
      .locator('[data-testid^="package-select-"]:not([disabled])')
      .first();
    await expect(firstCheckbox).toBeVisible();
    await firstCheckbox.check();

    await expect(page.getByTestId("packages-verify-btn")).toBeEnabled();
    await expect(page.getByTestId("packages-reapply-config-btn")).toBeEnabled();
    await expect(
      page.getByTestId("packages-reapply-visibility-btn"),
    ).toBeEnabled();

    // Open Verify dialog and confirm validation response renders
    await page.getByTestId("packages-verify-btn").click();
    await expect(page.getByTestId("packages-verify-dialog")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("packages-verify-close")).toBeVisible({
      timeout: 15_000,
    });
    await page.getByTestId("packages-verify-close").click();
    await expect(page.getByTestId("packages-verify-dialog")).toHaveCount(0);

    // Filter input narrows the visible list
    await page
      .getByTestId("packages-filter-input")
      .fill("__nonexistent_pkg_xyz__");
    await expect(rows).toHaveCount(0);
    await page.getByTestId("packages-filter-input").fill("");
    await expect(rows).toHaveCount(rowCount);

    expect(consoleErrors).toEqual([]);
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
  });

  test("Admin can switch to Package Visibility sub-view, toggle By Package / By Community, and use dual-list transfer", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    await loginAsAdmin(page);
    await openPackagesTab(page);

    await page.getByTestId("packages-subtab-visibility").click();
    await expect(page.getByTestId("perc-package-visibility")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("visibility-master-list")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("visibility-dual-list")).toBeVisible();

    const masterItems = page.locator('[data-testid^="visibility-master-item-"]');
    expect(await masterItems.count()).toBeGreaterThan(0);

    // Capture live proof screenshot of Package Visibility sub-view
    const proofDir = path.join(process.cwd(), "test-results");
    fs.mkdirSync(proofDir, { recursive: true });
    await page.screenshot({
      path: path.join(proofDir, "live-proof-8053-package-visibility.png"),
      fullPage: false,
    });

    // Switch to By Community mode and verify communities render
    await page.getByTestId("visibility-mode-community").click();
    await expect(page.getByTestId("visibility-mode-community")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(await masterItems.count()).toBeGreaterThan(0);

    // Switch back to By Package mode and test dual-list dirty-state + discard
    await page.getByTestId("visibility-mode-package").click();
    await expect(page.getByTestId("visibility-mode-package")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("visibility-editing-heading")).toContainText(
      "Communities for package:",
    );

    const availSelect = page.getByTestId("visibility-available-select");
    const assignedSelect = page.getByTestId("visibility-assigned-select");
    const availCount = await availSelect.locator("option").count();
    const assignedCount = await assignedSelect.locator("option").count();

    if (availCount > 0) {
      await availSelect.selectOption({ index: 0 });
      await page.getByTestId("visibility-add-btn").click();
      await expect(page.getByTestId("visibility-dirty-badge")).toBeVisible();
      await expect(page.getByTestId("visibility-save-btn")).toBeEnabled();
      await page.getByTestId("visibility-reset-btn").click();
      await expect(page.getByTestId("visibility-dirty-badge")).toHaveCount(0);
    } else if (assignedCount > 0) {
      await assignedSelect.selectOption({ index: 0 });
      await page.getByTestId("visibility-remove-btn").click();
      await expect(page.getByTestId("visibility-dirty-badge")).toBeVisible();
      await expect(page.getByTestId("visibility-save-btn")).toBeEnabled();
      await page.getByTestId("visibility-reset-btn").click();
      await expect(page.getByTestId("visibility-dirty-badge")).toHaveCount(0);
    }

    expect(consoleErrors).toEqual([]);
    await expect(page.getByTestId("visibility-error")).toHaveCount(0);
  });

  test("non-Admin cannot access Admin Packages tab", async ({ page }) => {
    await loginAsEditor(page);
    await page.goto(adminPackagesUrl(), { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("perc-spa-app")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("perc-packages-section")).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect(page.getByTestId("perc-admin-shell")).toHaveCount(0);
  });
});
