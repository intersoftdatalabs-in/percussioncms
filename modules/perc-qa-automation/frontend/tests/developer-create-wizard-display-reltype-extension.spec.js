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
 * Developer create-flow wizard parity — display-format / relationship-type /
 * extension slice (#7530, parent #1690).
 *
 * The display-format, relationship-type, and extension create forms are
 * two-step wizards on the shared {@code DeveloperCreateWizardShell} (#7493):
 * identity first (name, plus label/category/handler), details + create last.
 * Covers step gating, step navigation, create, catalog readback,
 * Escape-to-exit, and confirm-dialog delete cleanup so each trial leaves no
 * residue.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-create-wizard-display-reltype-extension.spec.js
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

test.describe("Create wizard display-format/reltype/extension slice (#7530)", () => {
  test("display format identity gates, columns step creates, delete cleans up", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openCatalog(
      page,
      "display-formats",
      "developer-df-panel",
      "developer-df-empty",
      "developer-df-error",
      "developer-df-new",
    );

    const name = uniqueName("qa7530df");

    await page.locator('[data-testid="developer-df-new"]').click();
    await expect(page.locator('[data-testid="developer-df-detail"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-df-create-wizard-steps"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-df-create-wizard-step-0"]'),
    ).toHaveAttribute("aria-current", "step");

    // Save lives on the columns step; blank names cannot advance.
    await expect(page.locator('[data-testid="developer-df-save"]')).toHaveCount(0);
    const nextBtn = page.locator('[data-testid="developer-df-create-wizard-next"]');
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-df-name"]').fill("has space");
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-df-name"]').fill(name);
    await page.locator('[data-testid="developer-df-label"]').fill(`${name} label`);
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();

    // Columns step hosts the seeded sys_title column before save.
    await expect(
      page.locator('[data-testid="developer-df-create-wizard-step-1"]'),
    ).toHaveAttribute("aria-current", "step");
    await expect(page.locator('[data-testid="developer-df-columns"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-df-column-row-0"]'),
    ).toHaveAttribute("data-df-column-source", "sys_title");
    await page.locator('[data-testid="developer-df-save"]').click();
    const notice = page.locator('[data-testid="developer-df-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-df-detail-error"]');
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
    }

    // Catalog readback, then confirm-dialog delete cleanup.
    await page.locator('[data-testid="developer-df-back"]').click();
    await expect(page.locator('[data-testid="developer-df-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    const row = page.locator(`[data-testid="developer-df-open"][data-df-name="${name}"]`);
    await expect(row).toHaveCount(1, { timeout: 20_000 });
    await row.click();
    await expect(page.locator('[data-testid="developer-df-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-df-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-df-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.locator(`[data-testid="developer-df-open"][data-df-name="${name}"]`),
    ).toHaveCount(0, { timeout: 20_000 });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("relationship type identity gates, behaviors step creates, delete cleans up", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openCatalog(
      page,
      "relationship-types",
      "developer-rt-panel",
      "developer-rt-empty",
      "developer-rt-error",
      "developer-rt-new",
    );

    const name = uniqueName("Qa7530Rt");

    await page.locator('[data-testid="developer-rt-new"]').click();
    await expect(page.locator('[data-testid="developer-rt-detail"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-rt-create-wizard-steps"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-rt-create-wizard-step-0"]'),
    ).toHaveAttribute("aria-current", "step");

    // Save lives on the behaviors step; name + category gate Continue.
    await expect(page.locator('[data-testid="developer-rt-save"]')).toHaveCount(0);
    const nextBtn = page.locator('[data-testid="developer-rt-create-wizard-next"]');
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-rt-name"]').fill(name);
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-rt-label"]').fill(`${name} label`);
    await page.locator('[data-testid="developer-rt-category"]').selectOption("rs_generic");
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();

    // Behaviors step hosts clone overrides before save.
    await expect(
      page.locator('[data-testid="developer-rt-create-wizard-step-1"]'),
    ).toHaveAttribute("aria-current", "step");
    await expect(page.locator('[data-testid="developer-rt-clone-overrides"]')).toBeVisible();
    await page.locator('[data-testid="developer-rt-save"]').click();
    const notice = page.locator('[data-testid="developer-rt-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-rt-detail-error"]');
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
    }

    // Catalog readback, then confirm-dialog delete cleanup.
    await page.locator('[data-testid="developer-rt-back"]').click();
    await expect(page.locator('[data-testid="developer-rt-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const row = page
      .locator('[data-testid="developer-rt-open"]')
      .filter({ hasText: new RegExp(`^${escaped}$`) });
    await expect(row).toHaveCount(1, { timeout: 20_000 });
    await row.click();
    await expect(page.locator('[data-testid="developer-rt-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-rt-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-rt-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page
        .locator('[data-testid="developer-rt-open"]')
        .filter({ hasText: new RegExp(`^${escaped}$`) }),
    ).toHaveCount(0, { timeout: 20_000 });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("extension identity gates, details step creates, delete cleans up", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openCatalog(
      page,
      "extensions",
      "developer-ex-panel",
      "developer-ex-empty",
      "developer-ex-error",
      "developer-ex-new",
    );

    const name = uniqueName("qa7530ex");

    await page.locator('[data-testid="developer-ex-new"]').click();
    await expect(page.locator('[data-testid="developer-ex-detail"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-ex-create-wizard-steps"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-ex-create-wizard-step-0"]'),
    ).toHaveAttribute("aria-current", "step");

    // Save lives on the details step; blank names cannot advance.
    await expect(page.locator('[data-testid="developer-ex-save"]')).toHaveCount(0);
    const nextBtn = page.locator('[data-testid="developer-ex-create-wizard-next"]');
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-ex-name"]').fill("has space");
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-ex-name"]').fill(name);
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();

    // Details step hosts interfaces/class name before save.
    await expect(
      page.locator('[data-testid="developer-ex-create-wizard-step-1"]'),
    ).toHaveAttribute("aria-current", "step");
    await page
      .locator('[data-testid="developer-ex-interfaces"]')
      .fill("com.percussion.extension.IPSUdfProcessor");
    await page
      .locator('[data-testid="developer-ex-classname"]')
      .fill("com.percussion.generic.PSAdd");
    await page.locator('[data-testid="developer-ex-save"]').click();
    const notice = page.locator('[data-testid="developer-ex-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-ex-detail-error"]');
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
    }

    // Catalog readback, then confirm-dialog delete cleanup.
    await page.locator('[data-testid="developer-ex-back"]').click();
    await expect(page.locator('[data-testid="developer-ex-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const row = page
      .locator('[data-testid="developer-ex-open"]')
      .filter({ hasText: new RegExp(`^${escaped}$`) });
    await expect(row).toHaveCount(1, { timeout: 20_000 });
    await row.click();
    await expect(page.locator('[data-testid="developer-ex-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-ex-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-ex-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page
        .locator('[data-testid="developer-ex-open"]')
        .filter({ hasText: new RegExp(`^${escaped}$`) }),
    ).toHaveCount(0, { timeout: 20_000 });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Escape exits the create wizard back to the catalog", async ({ page }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openCatalog(
      page,
      "display-formats",
      "developer-df-panel",
      "developer-df-empty",
      "developer-df-error",
      "developer-df-new",
    );

    await page.locator('[data-testid="developer-df-new"]').click();
    await expect(
      page.locator('[data-testid="developer-df-create-wizard-steps"]'),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-testid="developer-df-panel"]')).toBeVisible({
      timeout: 20_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
