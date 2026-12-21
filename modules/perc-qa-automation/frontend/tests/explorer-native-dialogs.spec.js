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
 * Playwright spec: Explorer native dialogs replaced with in-app dialogs
 * (#8764, parent #4530).
 *
 * <p>Help → About renders the accessible in-app modal (Escape + Close);
 * Delete confirms through the in-app dialog and cancels without touching
 * the row; Create Folder prompts in-app. A page-level {@code dialog}
 * listener proves no native browser dialog ever fires.</p>
 *
 * <p>Run from {@code modules/perc-qa-automation/frontend} after
 * {@code perc-devctl qa-up} + {@code qa-health}:</p>
 * <pre>
 *   TEST_CMS_URL=http://127.0.0.1:&lt;port&gt; npm run test:surface -- --path tests/explorer-native-dialogs.spec.js
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const {
  loginAsAdmin,
  BASE_URL,
  adminBasicAuthHeaders,
} = require("./helpers/auth");
const { createNamedFolder } = require("./helpers/folder-recycle-smoke");

const EXPLORER_URL = `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=explorer&_=${Date.now()}`;

/** Record any native browser dialog; the flows below must never fire one. */
function trackNativeDialogs(page) {
  const seen = [];
  page.on("dialog", async (dialog) => {
    seen.push(dialog.type());
    await dialog.dismiss();
  });
  return seen;
}

test.describe("Explorer in-app dialogs (#8764)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60_000);
    await loginAsAdmin(page);
    await page.goto(EXPLORER_URL, { waitUntil: "networkidle" });
    await expect(
      page.locator('[data-testid="content-explorer-shell"]'),
    ).toBeVisible({ timeout: 15_000 });
  });

  test("Help → About renders an in-app modal; Escape and Close dismiss it", async ({
    page,
  }) => {
    const nativeDialogs = trackNativeDialogs(page);
    await page.locator('[data-testid="explorer-menu-help"]').click();
    await page.locator('[data-testid="explorer-menu-help-about"]').click();
    const about = page.locator('[data-testid="explorer-about"]');
    await expect(about).toBeVisible({ timeout: 10_000 });
    await expect(
      page.locator('[data-testid="explorer-about-body"]'),
    ).toContainText(/Percussion CMS/);
    await page.screenshot({
      path: "test-results/explorer-about-dialog.png",
    });

    await page.keyboard.press("Escape");
    await expect(about).toHaveCount(0);

    await page.locator('[data-testid="explorer-menu-help"]').click();
    await page.locator('[data-testid="explorer-menu-help-about"]').click();
    await expect(about).toBeVisible({ timeout: 10_000 });
    await page.locator('[data-testid="explorer-about-close"]').click();
    await expect(about).toHaveCount(0);
    expect(nativeDialogs).toEqual([]);
  });

  test("Delete confirm is in-app and cancel leaves the row untouched", async ({
    page,
    request,
  }) => {
    const nativeDialogs = trackNativeDialogs(page);
    // /Sites rows are site roots (Delete stays disabled) and /Assets starts
    // empty on the H2 cell, so seed one folder via REST (the proven
    // folder-recycle-smoke fixture), then drive delete through the UI.
    const created = await createNamedFolder(
      request,
      BASE_URL,
      adminBasicAuthHeaders(),
      { parentPath: "Assets" },
    );
    expect(created.name).toBeTruthy();
    await page.goto(`${EXPLORER_URL}&path=/Assets`, {
      waitUntil: "networkidle",
    });
    await expect(
      page.locator('[data-testid="content-explorer-shell"]'),
    ).toBeVisible({ timeout: 15_000 });
    const row = page
      .locator('[data-testid="detail-list"] tbody tr[data-testid^="detail-row-"]')
      .filter({ hasText: created.name })
      .first();
    await expect(row).toBeVisible({ timeout: 15_000 });
    await row.click();
    const deleteBtn = page.locator('[data-testid="action-delete"]');
    await expect(deleteBtn).toBeEnabled({ timeout: 10_000 });
    await deleteBtn.click();
    const confirm = page.locator('[data-testid="explorer-delete-confirm"]');
    await expect(confirm).toBeVisible({ timeout: 10_000 });
    await page.locator('[data-testid="explorer-delete-confirm-cancel"]').click();
    await expect(confirm).toHaveCount(0);
    await expect(row).toBeVisible();

    // Confirm this time: the row is recycled and the folder cleans up.
    await deleteBtn.click();
    await expect(confirm).toBeVisible({ timeout: 10_000 });
    await page.locator('[data-testid="explorer-delete-confirm-ok"]').click();
    await expect(row).toHaveCount(0, { timeout: 15_000 });
    expect(nativeDialogs).toEqual([]);
  });

  test("Create Folder prompts in-app; Escape cancels without a native prompt", async ({
    page,
  }) => {
    const nativeDialogs = trackNativeDialogs(page);
    const createBtn = page.locator('[data-testid="action-create-folder"]');
    await expect(createBtn).toBeEnabled({ timeout: 10_000 });
    await createBtn.click();
    const prompt = page.locator(
      '[data-testid="explorer-create-folder-prompt"]',
    );
    await expect(prompt).toBeVisible({ timeout: 10_000 });
    await expect(
      page.locator('[data-testid="explorer-create-folder-prompt-input"]'),
    ).toHaveValue("New Folder");
    await page.keyboard.press("Escape");
    await expect(prompt).toHaveCount(0);
    expect(nativeDialogs).toEqual([]);
  });
});
