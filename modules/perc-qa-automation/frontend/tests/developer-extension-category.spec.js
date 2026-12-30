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
 * Developer Extensions registration category + catalog category filter (#9588 /
 * parent #1690, SY-01).
 *
 * Creates a disposable user extension with a category, verifies the General
 * metadata shows it, verifies the catalog category filter narrows to it, and
 * deletes the extension again so the H2 cell is left clean.
 *
 * Surface-filtered QA:
 * <pre>
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=…
 *     npm run test:surface -- --path tests/developer-extension-category.spec.js
 * </pre>
 */

const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { confirmDeveloperCatalogDelete } = require("./helpers/developer-catalog-confirm");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

function developerExtensionsUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "extensions",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

/** Java-identifier unique extension name. */
function uniqueExtensionName(prefix) {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/g, "").slice(-4);
  const b = Math.random().toString(36).replace(/[^a-z0-9]/g, "").slice(2, 6);
  const suffix = `${a}${b}`.slice(0, 8);
  return `${prefix}${suffix || "x"}`;
}

async function openExtensionsCatalog(page) {
  await page.goto(developerExtensionsUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-ex-panel"]');
  const empty = page.locator('[data-testid="developer-ex-empty"]');
  const listError = page.locator('[data-testid="developer-ex-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer extensions catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  await expect(page.locator('[data-testid="developer-ex-new"]')).toBeVisible();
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

function createdRow(page, extName) {
  return page.locator(
    catalogOpenByExactName("developer-ex-open", "data-ex-name", extName),
  );
}

test.describe("Developer extension category (#9588 / SY-01)", () => {
  test("create validates and persists category; catalog filters by category; cleanup", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openExtensionsCatalog(page);

    const extName = uniqueExtensionName("qa9588");
    const category = `qa_cat_${Date.now().toString(36).slice(-5)}`;
    await page.locator('[data-testid="developer-ex-new"]').click();
    await expect(page.locator('[data-testid="developer-ex-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-ex-name"]').fill(extName);
    await page.locator('[data-testid="developer-ex-create-wizard-next"]').click();
    await page
      .locator('[data-testid="developer-ex-interfaces"]')
      .fill("com.percussion.extension.IPSUdfProcessor");
    await page
      .locator('[data-testid="developer-ex-classname"]')
      .fill("com.percussion.generic.PSAdd");

    // Invalid category blocks save before any mutate call (#9604: the input
    // links the error + hint via aria-describedby and flags aria-invalid).
    const categoryInput = page.locator('[data-testid="developer-ex-category"]');
    await categoryInput.fill("bad category");
    await expect(page.locator('[data-testid="developer-ex-category-invalid"]')).toBeVisible();
    await expect(categoryInput).toHaveAttribute("aria-invalid", "true");
    await expect(categoryInput).toHaveAttribute(
      "aria-describedby",
      "ex-category-error ex-category-hint",
    );
    await expect(page.locator('[data-testid="developer-ex-save"]')).toBeDisabled();

    await categoryInput.fill(category);
    await expect(page.locator('[data-testid="developer-ex-category-invalid"]')).toHaveCount(0);
    await expect(categoryInput).toHaveAttribute("aria-describedby", "ex-category-hint");
    await expect(categoryInput).not.toHaveAttribute("aria-invalid", "true");
    const saveBtn = page.locator('[data-testid="developer-ex-save"]');
    await expect(saveBtn).toBeEnabled();
    await saveBtn.click();

    const notice = page.locator('[data-testid="developer-ex-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-ex-detail-error"]');
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
    }
    await expect(page.locator('[data-testid="developer-ex-category-value"]')).toHaveText(
      category,
    );
    // Category is immutable after create: no create-mode input remains.
    await expect(page.locator('[data-testid="developer-ex-category"]')).toHaveCount(0);

    await page.locator('[data-testid="developer-ex-back"]').click();
    await expect(page.locator('[data-testid="developer-ex-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(createdRow(page, extName)).toBeVisible({ timeout: 20_000 });

    const filter = page.locator('[data-testid="developer-ex-category-filter"]');
    await expect(filter).toBeVisible();
    await expect(filter.locator(`option[value="${category}"]`)).toHaveCount(1);
    await filter.selectOption(category);
    await expect(createdRow(page, extName)).toBeVisible({ timeout: 10_000 });
    const rowCount = await page.locator('[data-testid^="developer-ex-row-"]').count();
    expect(rowCount).toBeGreaterThanOrEqual(1);
    // Only rows carrying the chosen category remain visible.
    const visibleCategories = await page
      .locator('[data-testid^="developer-ex-row-"] td:nth-child(4)')
      .allInnerTexts();
    expect(visibleCategories.every((c) => c.trim() === category)).toBe(true);

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9588-extension-category.png",
      ),
    });

    // Keep the category filter selected while deleting its only extension
    // (#9604): the reload must reset the stale filter to "All" rather than
    // stranding the select on a missing option in the empty filtered state.
    await createdRow(page, extName).click();
    await expect(page.locator('[data-testid="developer-ex-detail"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-ex-detail-loading"]')).toHaveCount(0, {
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="developer-ex-category-value"]')).toHaveText(
      category,
    );
    await page.locator('[data-testid="developer-ex-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-ex-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="developer-ex-list-notice"]')).toContainText(
      /deleted/i,
    );
    await expect(createdRow(page, extName)).toHaveCount(0);
    // Stale-filter reset proof: the deleted category's option is gone, the
    // select is back on "All" (""), and the unfiltered table is showing.
    await expect(filter).toHaveValue("");
    await expect(filter.locator(`option[value="${category}"]`)).toHaveCount(0);
    await expect(page.locator('[data-testid="developer-ex-category-empty"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="developer-ex-table"]')).toBeVisible();
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9604-extension-category-stale-filter-reset.png",
      ),
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
