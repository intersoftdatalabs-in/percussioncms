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
 * Developer Workbench User Folders (CD-02, #8068, parent #1690).
 *
 * Exercises creating, renaming, filtering, assigning/unfiling items, and
 * deleting Workbench user folders across Content Types, Templates, and Slots.
 *
 * Tags: @cd-02 @user-folders @developer @smoke @ui
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function developerUrl(section) {
  const q = new URLSearchParams({
    entry: "developer",
    section,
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

const DOMAINS = [
  { section: "content-types", prefix: "developer-ct" },
  { section: "templates", prefix: "developer-tpl" },
  { section: "slots", prefix: "developer-slot" },
];

test.describe("Developer Workbench user folders (#8068 CD-02)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsAdmin(page);
  });

  for (const { section, prefix } of DOMAINS) {
    test(`creates, renames, assigns item, filters, and deletes folder in ${section} @cd-02 @user-folders @developer @smoke @ui`, async ({
      page,
    }) => {
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);
      const unique = `${Date.now()}`;
      const folderName = `QA-Folder-${unique}`;
      const renamedName = `QA-Folder-Renamed-${unique}`;

      await page.goto(developerUrl(section), { waitUntil: "domcontentloaded" });
      await expect(page.locator(`[data-testid="${prefix}-panel"]`)).toBeVisible({
        timeout: 20_000,
      });

      const folderBar = page.locator(`[data-testid="${prefix}-folder-bar"]`);
      await expect(folderBar).toBeVisible({ timeout: 10_000 });

      // Create folder
      await page.locator(`[data-testid="${prefix}-folder-new-btn"]`).click();
      await page
        .locator(`[data-testid="${prefix}-folder-create-input"]`)
        .fill(folderName);
      await page.locator(`[data-testid="${prefix}-folder-create-submit"]`).click();

      const folderSelect = page.locator(`[data-testid="${prefix}-folder-select"]`);
      await expect(folderSelect).toContainText(folderName, { timeout: 10_000 });

      // Rename folder
      await page.locator(`[data-testid="${prefix}-folder-rename-btn"]`).click();
      await page
        .locator(`[data-testid="${prefix}-folder-rename-input"]`)
        .fill(renamedName);
      await page.locator(`[data-testid="${prefix}-folder-rename-submit"]`).click();
      await expect(folderSelect).toContainText(renamedName, { timeout: 10_000 });

      // Switch back to All folders to assign the first item if present
      await folderSelect.selectOption("__all__");
      const firstAssign = page.locator(`[data-testid="${prefix}-folder-assign-0"]`);
      if ((await firstAssign.count()) > 0) {
        const optionValue = await firstAssign
          .locator("option", { hasText: renamedName })
          .getAttribute("value");
        expect(optionValue).toBeTruthy();
        await firstAssign.selectOption(optionValue);

        // Filter to the renamed folder and verify at least one row remains visible
        await folderSelect.selectOption(optionValue);
        await expect(
          page.locator(`[data-testid^="${prefix}-row-"]`).first(),
        ).toBeVisible({ timeout: 10_000 });

        // Unfile the item
        await page
          .locator(`[data-testid="${prefix}-folder-assign-0"]`)
          .selectOption("");
      } else {
        const optionValue = await folderSelect
          .locator("option", { hasText: renamedName })
          .getAttribute("value");
        if (optionValue) {
          await folderSelect.selectOption(optionValue);
        }
      }

      // Delete the test folder
      await page.locator(`[data-testid="${prefix}-folder-delete-btn"]`).click();
      await page
        .locator(`[data-testid="${prefix}-folder-delete-confirm-btn"]`)
        .click();
      await expect(folderSelect).not.toContainText(renamedName, {
        timeout: 10_000,
      });

      assertConsoleClean(pageErrors, consoleErrors);
    });
  }
});
