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
 * Developer Views create / delete chrome (#4085 UI-07 / parent #1690).
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-view-editor.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { confirmDeveloperCatalogDelete } = require("./helpers/developer-catalog-confirm");

function developerViewsUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "views",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

/** REST-safe unique view name (no spaces, wildcards, or path characters). */
function uniqueViewName() {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/g, "").slice(-4);
  const b = Math.random().toString(36).replace(/[^a-z0-9]/g, "").slice(2, 6);
  const suffix = `${a}${b}`.slice(0, 8);
  return `qa4085${suffix || "x"}`;
}

async function openViewsCatalog(page) {
  await page.goto(developerViewsUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-vw-panel"]');
  const empty = page.locator('[data-testid="developer-vw-empty"]');
  const listError = page.locator('[data-testid="developer-vw-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer views catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  await expect(page.locator('[data-testid="developer-vw-new"]')).toBeVisible();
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

test.describe("Developer view editor (#4085 / UI-07)", () => {
  test("Admin can create and delete a standard view", async ({ page }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openViewsCatalog(page);

    const viewName = uniqueViewName();
    const viewLabel = `${viewName} label`;

    await page.locator('[data-testid="developer-vw-new"]').click();
    await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible();
    const nextBtn = page.locator('[data-testid="developer-vw-create-wizard-next"]');
    await expect(nextBtn).toBeDisabled();

    await page.locator('[data-testid="developer-vw-name"]').fill(viewName);
    await page.locator('[data-testid="developer-vw-label"]').fill(viewLabel);
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();

    await page.locator('[data-testid="developer-vw-description"]').fill("SPA UI-07 create");
    const saveBtn = page.locator('[data-testid="developer-vw-save"]');
    await expect(saveBtn).toBeEnabled();
    await saveBtn.click();

    const notice = page.locator('[data-testid="developer-vw-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-vw-detail-error"]');
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
    }

    await expect(page.locator('[data-testid="developer-vw-name"]')).toHaveValue(viewName);
    await expect(page.locator('[data-testid="developer-vw-name"]')).toBeDisabled();
    await expect(page.locator('[data-testid="developer-vw-delete"]')).toBeVisible();

    await page.locator('[data-testid="developer-vw-back"]').click();
    await expect(page.locator('[data-testid="developer-vw-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    const createdRow = page.locator(`[data-vw-name="${viewName}"]`);
    await expect(createdRow).toHaveCount(1, { timeout: 20_000 });

    await createdRow.click();
    await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-vw-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-vw-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(`[data-vw-name="${viewName}"]`)).toHaveCount(0, {
      timeout: 20_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Admin can set view parent category and it persists and places the view in Explorer (#9304 / UI-07)", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openViewsCatalog(page);

    const viewName = uniqueViewName();
    const viewLabel = `${viewName} parent category`;

    await page.locator('[data-testid="developer-vw-new"]').click();
    await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-vw-name"]').fill(viewName);
    await page.locator('[data-testid="developer-vw-label"]').fill(viewLabel);
    await page.locator('[data-testid="developer-vw-create-wizard-next"]').click();

    const parentSelect = page.locator('[data-testid="developer-vw-parent-category"]');
    await expect(parentSelect).toHaveValue("1");
    expect(await parentSelect.locator("option").allTextContents()).toEqual([
      "My Content",
      "Community Content",
      "All Content",
      "Other Content",
    ]);
    await parentSelect.selectOption("3");
    await page.locator('[data-testid="developer-vw-save"]').click();

    const notice = page.locator('[data-testid="developer-vw-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-vw-detail-error"]');
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
    }
    await expect(parentSelect).toHaveValue("3");
    await expect(page.locator('[data-testid="developer-vw-name"]')).toBeDisabled();
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9304-view-parent-category.png",
      ),
    });

    // Reopen from the catalog to prove GET persistence of the saved category.
    await page.locator('[data-testid="developer-vw-back"]').click();
    await expect(page.locator('[data-testid="developer-vw-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    const createdRow = page.locator(`[data-vw-name="${viewName}"]`);
    await expect(createdRow).toHaveCount(1, { timeout: 20_000 });
    await createdRow.click();
    await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-vw-parent-category"]')).toHaveValue("3");

    // Content Explorer Views tree places the view under All Content (group 3).
    await page.goto(
      `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=explorer&_=${Date.now()}`,
      { waitUntil: "networkidle" },
    );
    await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.locator('[data-testid="explorer-views-tree"]')).toBeVisible({
      timeout: 20_000,
    });
    const group3 = page.locator('[data-testid="explorer-views-group-3"]');
    await expect(group3).toBeVisible();
    await page.locator('[data-testid="explorer-views-group-3-row"]').click();
    const leaf = group3.locator(`[data-testid="explorer-views-leaf-${viewName}"]`);
    await expect(leaf).toBeVisible({ timeout: 20_000 });
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9304-explorer-all-content.png",
      ),
    });

    // Cleanup: delete the created view through the catalog chrome.
    await openViewsCatalog(page);
    await page.locator(`[data-vw-name="${viewName}"]`).click();
    await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-vw-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-vw-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(`[data-vw-name="${viewName}"]`)).toHaveCount(0, {
      timeout: 20_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Admin can edit view execution settings and they persist (#9360 / UI-07)", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openViewsCatalog(page);

    const viewName = uniqueViewName();
    const viewLabel = `${viewName} settings`;

    await page.locator('[data-testid="developer-vw-new"]').click();
    await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-vw-name"]').fill(viewName);
    await page.locator('[data-testid="developer-vw-label"]').fill(viewLabel);
    await page.locator('[data-testid="developer-vw-create-wizard-next"]').click();

    const parentSelect = page.locator('[data-testid="developer-vw-parent-category"]');
    await expect(parentSelect).toHaveValue("1");
    await parentSelect.selectOption("3");

    const maxInput = page.locator('[data-testid="developer-vw-max-results"]');
    await expect(maxInput).toHaveValue("");
    await maxInput.fill("250");

    const caseBox = page.locator('[data-testid="developer-vw-case-sensitive"]');
    const customizableBox = page.locator('[data-testid="developer-vw-user-customizable"]');
    const externalBox = page.locator('[data-testid="developer-vw-use-external-search"]');
    await caseBox.check();
    await customizableBox.check();
    await externalBox.check();
    await expect(page.locator('[data-testid="developer-vw-engine"]')).toHaveValue("external");

    await page.locator('[data-testid="developer-vw-save"]').click();
    const notice = page.locator('[data-testid="developer-vw-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-vw-detail-error"]');
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
    }

    await expect(parentSelect).toHaveValue("3");
    await expect(maxInput).toHaveValue("250");
    await expect(caseBox).toBeChecked();
    await expect(customizableBox).toBeChecked();
    await expect(externalBox).toBeChecked();
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9360-view-write-settings.png",
      ),
    });

    // Reopen from the catalog to prove GET persistence of the new settings.
    await page.locator('[data-testid="developer-vw-back"]').click();
    await expect(page.locator('[data-testid="developer-vw-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    const createdRow = page.locator(`[data-vw-name="${viewName}"]`);
    await expect(createdRow).toHaveCount(1, { timeout: 20_000 });
    await createdRow.click();
    await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-vw-parent-category"]')).toHaveValue("3");
    await expect(page.locator('[data-testid="developer-vw-max-results"]')).toHaveValue("250");
    await expect(page.locator('[data-testid="developer-vw-case-sensitive"]')).toBeChecked();
    await expect(page.locator('[data-testid="developer-vw-user-customizable"]')).toBeChecked();
    await expect(page.locator('[data-testid="developer-vw-use-external-search"]')).toBeChecked();
    await expect(page.locator('[data-testid="developer-vw-engine"]')).toHaveValue("external");

    // Lock-gated: read-only until Edit; Cancel restores the saved values.
    await expect(parentSelect).toBeDisabled();
    await expect(maxInput).toBeDisabled();
    await expect(caseBox).toBeDisabled();
    await expect(customizableBox).toBeDisabled();
    await expect(externalBox).toBeDisabled();
    await page.locator('[data-testid="developer-vw-lock-edit"]').click();
    await expect(parentSelect).toBeEnabled();
    await expect(maxInput).toBeEnabled();
    await parentSelect.selectOption("4");
    await maxInput.fill("77");
    await caseBox.uncheck();
    await page.locator('[data-testid="developer-vw-lock-cancel"]').click();
    await expect(parentSelect).toHaveValue("3");
    await expect(maxInput).toHaveValue("250");
    await expect(caseBox).toBeChecked();

    // Cleanup: delete the created view through the catalog chrome.
    await page.locator('[data-testid="developer-vw-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-vw-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(`[data-vw-name="${viewName}"]`)).toHaveCount(0, {
      timeout: 20_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("duplicate view name 409 is surfaced in the UI", async ({ page }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openViewsCatalog(page);

    const viewName = uniqueViewName();

    await page.locator('[data-testid="developer-vw-new"]').click();
    await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-vw-name"]').fill(viewName);
    await page.locator('[data-testid="developer-vw-create-wizard-next"]').click();
    await page.locator('[data-testid="developer-vw-save"]').click();

    const notice = page.locator('[data-testid="developer-vw-editor-notice"]');
    const err = page.locator('[data-testid="developer-vw-detail-error"]');
    await expect(notice.or(err).first()).toBeVisible({ timeout: 20_000 });
    if (await err.isVisible()) {
      throw new Error(`Setup create failed: ${(await err.innerText()).trim()}`);
    }

    await page.locator('[data-testid="developer-vw-back"]').click();
    await expect(page.locator('[data-testid="developer-vw-panel"]')).toBeVisible({
      timeout: 20_000,
    });

    await page.locator('[data-testid="developer-vw-new"]').click();
    await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-vw-name"]').fill(viewName);
    await page.locator('[data-testid="developer-vw-create-wizard-next"]').click();
    await page.locator('[data-testid="developer-vw-save"]').click();
    await expect(err).toBeVisible({ timeout: 20_000 });
    await expect(err).toContainText(/already exists|409|duplicate/i);

    await page.locator('[data-testid="developer-vw-cancel"]').click();
    await expect(page.locator('[data-testid="developer-vw-panel"]')).toBeVisible();
    await page.locator(`[data-vw-name="${viewName}"]`).click();
    await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-vw-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-vw-panel"]')).toBeVisible({
      timeout: 20_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Inbox-family views are not deleted from this catalog", async ({ page }) => {
    test.setTimeout(90_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openViewsCatalog(page);

    const inboxOpen = page.locator('[data-vw-name="Inbox"]');
    await expect(inboxOpen).toHaveCount(1, { timeout: 20_000 });
    await inboxOpen.click();
    await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-vw-protected-hint"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-vw-delete"]')).toHaveCount(0);

    await page.locator('[data-testid="developer-vw-back"]').click();
    await expect(page.locator('[data-testid="developer-vw-panel"]')).toBeVisible();
    await expect(page.locator('[data-vw-name="Inbox"]')).toHaveCount(1);

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
