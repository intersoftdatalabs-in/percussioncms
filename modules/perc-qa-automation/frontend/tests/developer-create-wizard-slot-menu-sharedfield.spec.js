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
 * Developer create-flow wizard parity — slot / action-menu /
 * shared-field-group slice (#7641, parent #1690).
 *
 * The slot, action-menu, and shared-field-group create forms are two-step
 * wizards on the shared {@code DeveloperCreateWizardShell} (#7493):
 * identity first (name, plus label/description), details + create last
 * (slot type / menu details / group file). Covers step gating, step
 * navigation, create, catalog readback, Escape-to-exit, and confirm-dialog
 * delete cleanup so each trial leaves no residue.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-create-wizard-slot-menu-sharedfield.spec.js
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

test.describe("Create wizard slot/menu/shared-field slice (#7641)", () => {
  test("slot identity gates, type step creates, delete cleans up", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openCatalog(
      page,
      "slots",
      "developer-slot-panel",
      "developer-slot-empty",
      "developer-slot-error",
      "developer-slot-new",
    );

    const name = uniqueName("qa7641slot");

    await page.locator('[data-testid="developer-slot-new"]').click();
    await expect(page.locator('[data-testid="developer-slot-detail"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-slot-create-wizard-steps"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-slot-create-wizard-step-0"]'),
    ).toHaveAttribute("aria-current", "step");

    // Save lives on the type step; blank names cannot advance.
    await expect(page.locator('[data-testid="developer-slot-save"]')).toHaveCount(0);
    const nextBtn = page.locator('[data-testid="developer-slot-create-wizard-next"]');
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-slot-name"]').fill("has space");
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-slot-name"]').fill(name);
    await page.locator('[data-testid="developer-slot-label"]').fill(`${name} label`);
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();

    // Type step hosts the type select before save.
    await expect(
      page.locator('[data-testid="developer-slot-create-wizard-step-1"]'),
    ).toHaveAttribute("aria-current", "step");
    await page.locator('[data-testid="developer-slot-type"]').selectOption("INLINE");
    await page.locator('[data-testid="developer-slot-save"]').click();
    const notice = page.locator('[data-testid="developer-slot-detail-notice"]');
    const saveError = page.locator('[data-testid="developer-slot-detail-error"]');
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
    }

    // Catalog readback, then confirm-dialog delete cleanup.
    await page.locator('[data-testid="developer-slot-back"]').click();
    await expect(page.locator('[data-testid="developer-slot-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    const row = page.locator(
      `[data-testid="developer-slot-open"][data-slot-name="${name}"]`,
    );
    await expect(row).toBeVisible({ timeout: 20_000 });
    await row.click();
    await expect(page.locator('[data-testid="developer-slot-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-slot-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-slot-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.locator(`[data-testid="developer-slot-open"][data-slot-name="${name}"]`),
    ).toHaveCount(0, {
      timeout: 20_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("action menu identity gates, details step creates, delete cleans up", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openCatalog(
      page,
      "action-menus",
      "developer-am-panel",
      "developer-am-empty",
      "developer-am-error",
      "developer-am-new",
    );

    const name = uniqueName("qa7641am");

    await page.locator('[data-testid="developer-am-new"]').click();
    await expect(page.locator('[data-testid="developer-am-detail"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-am-create-wizard-steps"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-am-create-wizard-step-0"]'),
    ).toHaveAttribute("aria-current", "step");

    // Save lives on the details step; blank names cannot advance.
    await expect(page.locator('[data-testid="developer-am-save"]')).toHaveCount(0);
    const nextBtn = page.locator('[data-testid="developer-am-create-wizard-next"]');
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-am-name"]').fill("has space");
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-am-name"]').fill(name);
    await page.locator('[data-testid="developer-am-label"]').fill(`${name} label`);
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();

    // Details step hosts the menu type and tabs before save.
    await expect(
      page.locator('[data-testid="developer-am-create-wizard-step-1"]'),
    ).toHaveAttribute("aria-current", "step");
    await expect(page.locator('[data-testid="developer-am-tabs"]')).toBeVisible();
    await page.locator('[data-testid="developer-am-type"]').selectOption("MENUITEM");
    await page.locator('[data-testid="developer-am-save"]').click();
    const notice = page.locator('[data-testid="developer-am-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-am-detail-error"]');
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
    }

    // Catalog readback, then confirm-dialog delete cleanup.
    await page.locator('[data-testid="developer-am-back"]').click();
    await expect(page.locator('[data-testid="developer-am-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    const row = page.locator(
      `[data-testid="developer-am-open"][data-am-name="${name}"]`,
    );
    await expect(row).toHaveCount(1, { timeout: 20_000 });
    await row.click();
    await expect(page.locator('[data-testid="developer-am-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-am-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-am-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.locator(`[data-testid="developer-am-open"][data-am-name="${name}"]`),
    ).toHaveCount(0, { timeout: 20_000 });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("shared field group name gates, file step creates, delete cleans up", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openCatalog(
      page,
      "shared-fields",
      "developer-sf-panel",
      "developer-sf-empty",
      "developer-sf-error",
      "developer-sf-new",
    );

    const name = uniqueName("qa7641sf");

    await page.locator('[data-testid="developer-sf-new"]').click();
    await expect(page.locator('[data-testid="developer-sf-detail"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-sf-create-wizard-steps"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-sf-create-wizard-step-0"]'),
    ).toHaveAttribute("aria-current", "step");

    // Save lives on the file step; blank names cannot advance.
    await expect(page.locator('[data-testid="developer-sf-save"]')).toHaveCount(0);
    const nextBtn = page.locator('[data-testid="developer-sf-create-wizard-next"]');
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-sf-name"]').fill("has space");
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-sf-name"]').fill(name);
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();

    // File step hosts the filename before save.
    await expect(
      page.locator('[data-testid="developer-sf-create-wizard-step-1"]'),
    ).toHaveAttribute("aria-current", "step");
    await page.locator('[data-testid="developer-sf-filename"]').fill(`${name}.xml`);
    await page.locator('[data-testid="developer-sf-save"]').click();
    const notice = page.locator('[data-testid="developer-sf-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-sf-detail-error"]');
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
    }

    // Confirm-dialog delete cleanup (detail hosts delete after create).
    await page.locator('[data-testid="developer-sf-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-sf-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(`[data-sf-name="${name}"]`)).toHaveCount(0, {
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
      "slots",
      "developer-slot-panel",
      "developer-slot-empty",
      "developer-slot-error",
      "developer-slot-new",
    );

    await page.locator('[data-testid="developer-slot-new"]').click();
    await expect(
      page.locator('[data-testid="developer-slot-create-wizard-steps"]'),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-testid="developer-slot-panel"]')).toBeVisible({
      timeout: 20_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
