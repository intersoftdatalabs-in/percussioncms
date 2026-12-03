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
 * Developer create-flow wizard parity — item-filter / search / view slice
 * (#7530, parent #1690).
 *
 * The filter, search, and view create forms are two-step wizards on the
 * shared {@code DeveloperCreateWizardShell} (#7493): identity first (name,
 * plus label for search/view), details + create last. Covers step gating,
 * step navigation, create, catalog readback, Escape-to-exit, and
 * confirm-dialog delete cleanup so each trial leaves no residue.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-create-wizard-filter-search-view.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  confirmDeveloperCatalogDelete,
} = require("./helpers/developer-catalog-confirm");

function developerCatalogUrl(section) {
  const q = new URLSearchParams({
    entry: "developer",
    section,
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function uniqueName(prefix) {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/g, "").slice(-4);
  const b = Math.random().toString(36).replace(/[^a-z0-9]/g, "").slice(2, 6);
  const suffix = `${a}${b}`.slice(0, 8);
  return `${prefix}${suffix || "x"}`;
}

async function openCatalog(page, section, panel, empty, error, create) {
  await page.goto(developerCatalogUrl(section), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panelLoc = page.locator(`[data-testid="${panel}"]`);
  const emptyLoc = page.locator(`[data-testid="${empty}"]`);
  const errorLoc = page.locator(`[data-testid="${error}"]`);
  await expect(panelLoc.or(emptyLoc).or(errorLoc).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await errorLoc.isVisible()) {
    throw new Error(
      `Developer ${section} catalog error: ${(await errorLoc.innerText()).trim()}`,
    );
  }
  await expect(page.locator(`[data-testid="${create}"]`)).toBeVisible();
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

test.describe("Create wizard filter/search/view slice (#7530)", () => {
  test("filter identity gates, rules step creates, delete cleans up", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openCatalog(
      page,
      "item-filters",
      "developer-if-panel",
      "developer-if-empty",
      "developer-if-error",
      "developer-if-new",
    );

    const name = uniqueName("qa7530if");

    await page.locator('[data-testid="developer-if-new"]').click();
    await expect(page.locator('[data-testid="developer-if-detail"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-if-create-wizard-steps"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-if-create-wizard-step-0"]'),
    ).toHaveAttribute("aria-current", "step");

    // Save lives on the rules step; blank names cannot advance.
    await expect(page.locator('[data-testid="developer-if-save"]')).toHaveCount(0);
    const nextBtn = page.locator('[data-testid="developer-if-create-wizard-next"]');
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-if-name"]').fill(name);
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();

    // Rules step hosts the rules editor before the panel save action.
    await expect(
      page.locator('[data-testid="developer-if-create-wizard-step-1"]'),
    ).toHaveAttribute("aria-current", "step");
    await expect(page.locator('[data-testid="developer-if-rules"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-if-rules-empty"]')).toBeVisible();
    await page.locator('[data-testid="developer-if-save"]').click();
    const notice = page.locator('[data-testid="developer-if-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-if-detail-error"]');
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
    }

    // Catalog readback, then confirm-dialog delete cleanup.
    await page.locator('[data-testid="developer-if-back"]').click();
    await expect(page.locator('[data-testid="developer-if-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    const row = page.locator(`[data-if-name="${name}"]`);
    await expect(row).toHaveCount(1, { timeout: 20_000 });
    await row.click();
    await expect(page.locator('[data-testid="developer-if-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-if-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-if-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(`[data-if-name="${name}"]`)).toHaveCount(0, {
      timeout: 20_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("search identity gates, details step creates, delete cleans up", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openCatalog(
      page,
      "searches",
      "developer-sr-panel",
      "developer-sr-empty",
      "developer-sr-error",
      "developer-sr-new",
    );

    const name = uniqueName("qa7530sr");

    await page.locator('[data-testid="developer-sr-new"]').click();
    await expect(page.locator('[data-testid="developer-sr-detail"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-sr-create-wizard-steps"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-sr-create-wizard-step-0"]'),
    ).toHaveAttribute("aria-current", "step");

    // Save lives on the details step; blank names cannot advance.
    await expect(page.locator('[data-testid="developer-sr-save"]')).toHaveCount(0);
    const nextBtn = page.locator('[data-testid="developer-sr-create-wizard-next"]');
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-sr-name"]').fill(name);
    await page.locator('[data-testid="developer-sr-label"]').fill(`${name} label`);
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();

    // Details step hosts description/type/display-format before save.
    await expect(
      page.locator('[data-testid="developer-sr-create-wizard-step-1"]'),
    ).toHaveAttribute("aria-current", "step");
    await expect(page.locator('[data-testid="developer-sr-description"]')).toBeVisible();
    await page
      .locator('[data-testid="developer-sr-description"]')
      .fill("Wizard trial search");
    await page.locator('[data-testid="developer-sr-save"]').click();
    const notice = page.locator('[data-testid="developer-sr-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-sr-detail-error"]');
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
    }

    // Catalog readback, then confirm-dialog delete cleanup.
    await page.locator('[data-testid="developer-sr-back"]').click();
    await expect(page.locator('[data-testid="developer-sr-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    const row = page.locator(`[data-sr-name="${name}"]`);
    await expect(row).toHaveCount(1, { timeout: 20_000 });
    await row.click();
    await expect(page.locator('[data-testid="developer-sr-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-sr-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-sr-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(`[data-sr-name="${name}"]`)).toHaveCount(0, {
      timeout: 20_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("view identity gates, details step creates, delete cleans up", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openCatalog(
      page,
      "views",
      "developer-vw-panel",
      "developer-vw-empty",
      "developer-vw-error",
      "developer-vw-new",
    );

    const name = uniqueName("qa7530vw");

    await page.locator('[data-testid="developer-vw-new"]').click();
    await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-vw-create-wizard-steps"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-vw-create-wizard-step-0"]'),
    ).toHaveAttribute("aria-current", "step");

    // Save lives on the details step; blank names cannot advance.
    await expect(page.locator('[data-testid="developer-vw-save"]')).toHaveCount(0);
    const nextBtn = page.locator('[data-testid="developer-vw-create-wizard-next"]');
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-vw-name"]').fill(name);
    await page.locator('[data-testid="developer-vw-label"]').fill(`${name} label`);
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();

    // Details step hosts description/type/display-format before save.
    await expect(
      page.locator('[data-testid="developer-vw-create-wizard-step-1"]'),
    ).toHaveAttribute("aria-current", "step");
    await expect(page.locator('[data-testid="developer-vw-description"]')).toBeVisible();
    await page
      .locator('[data-testid="developer-vw-description"]')
      .fill("Wizard trial view");
    await page.locator('[data-testid="developer-vw-save"]').click();
    const notice = page.locator('[data-testid="developer-vw-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-vw-detail-error"]');
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
    }

    // Catalog readback, then confirm-dialog delete cleanup.
    await page.locator('[data-testid="developer-vw-back"]').click();
    await expect(page.locator('[data-testid="developer-vw-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    const row = page.locator(`[data-vw-name="${name}"]`);
    await expect(row).toHaveCount(1, { timeout: 20_000 });
    await row.click();
    await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-vw-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-vw-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(`[data-vw-name="${name}"]`)).toHaveCount(0, {
      timeout: 20_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Escape exits the create wizard back to the catalog", async ({ page }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openCatalog(
      page,
      "item-filters",
      "developer-if-panel",
      "developer-if-empty",
      "developer-if-error",
      "developer-if-new",
    );

    await page.locator('[data-testid="developer-if-new"]').click();
    await expect(
      page.locator('[data-testid="developer-if-create-wizard-steps"]'),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-testid="developer-if-panel"]')).toBeVisible({
      timeout: 20_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
