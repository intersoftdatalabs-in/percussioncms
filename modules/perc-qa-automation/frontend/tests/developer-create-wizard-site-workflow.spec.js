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
 * Developer create-flow wizard parity — site + workflow slice
 * (#7530, parent #1690).
 *
 * The site and workflow create forms are two-step wizards on the shared
 * {@code DeveloperCreateWizardShell} (#7493): identity first (name),
 * details + create last. Covers step gating, step navigation, create,
 * catalog readback, Escape-to-exit, and confirm-dialog delete cleanup so
 * each trial leaves no residue.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-create-wizard-site-workflow.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  confirmDeveloperCatalogDelete,
} = require("./helpers/developer-catalog-confirm");
const {
  catalogOpenByExactName,
} = require("./helpers/developer-catalog-selectors");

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

test.describe("Developer create wizard — site + workflow (#7530)", () => {
  test("site identity gates, details step creates, delete cleans up", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openCatalog(
      page,
      "sites",
      "developer-site-panel",
      "developer-site-empty",
      "developer-site-error",
      "developer-site-new",
    );

    const name = uniqueName("qa7530site");

    await page.locator('[data-testid="developer-site-new"]').click();
    await expect(page.locator('[data-testid="developer-site-create"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-site-create-wizard-steps"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-site-create-wizard-step-0"]'),
    ).toHaveAttribute("aria-current", "step");

    // Save lives on the details step; blank names cannot advance.
    await expect(
      page.locator('[data-testid="developer-site-create-save"]'),
    ).toHaveCount(0);
    const nextBtn = page.locator(
      '[data-testid="developer-site-create-wizard-next"]',
    );
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-site-create-name"]').fill(name);
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();

    // Details step hosts description + base URL before save.
    await expect(
      page.locator('[data-testid="developer-site-create-wizard-step-1"]'),
    ).toHaveAttribute("aria-current", "step");
    await expect(
      page.locator('[data-testid="developer-site-create-description"]'),
    ).toBeVisible();
    await page
      .locator('[data-testid="developer-site-create-description"]')
      .fill("Wizard trial site");
    await page.locator('[data-testid="developer-site-create-save"]').click();

    // handleCreated opens the new row directly.
    const detail = page.locator('[data-testid="developer-site-detail"]');
    const notice = page.locator('[data-testid="developer-site-create-notice"]');
    await expect(detail.or(notice).first()).toBeVisible({ timeout: 30_000 });
    await expect(detail).toBeVisible({ timeout: 30_000 });

    // Back to the catalog: the new row reads back, then delete cleans up.
    await page.locator('[data-testid="developer-site-back"]').click();
    await expect(page.locator('[data-testid="developer-site-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    const row = page.locator('[data-testid="developer-site-open"]', {
      hasText: name,
    });
    await expect(row).toHaveCount(1, { timeout: 20_000 });
    await row.click();
    await expect(page.locator('[data-testid="developer-site-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-site-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-site-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.locator('[data-testid="developer-site-open"]', { hasText: name }),
    ).toHaveCount(0, { timeout: 20_000 });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("workflow identity gates, details step creates, delete cleans up", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openCatalog(
      page,
      "workflows",
      "developer-wf-panel",
      "developer-wf-empty",
      "developer-wf-error",
      "developer-wf-new",
    );

    const name = uniqueName("qa7530wf");

    await page.locator('[data-testid="developer-wf-new"]').click();
    await expect(page.locator('[data-testid="developer-wf-create"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-wf-create-wizard-steps"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-wf-create-wizard-step-0"]'),
    ).toHaveAttribute("aria-current", "step");

    // Save lives on the details step; blank names cannot advance.
    await expect(page.locator('[data-testid="developer-wf-create-save"]')).toHaveCount(0);
    const nextBtn = page.locator('[data-testid="developer-wf-create-wizard-next"]');
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-wf-create-name"]').fill(name);
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();

    // Details step hosts the base-workflow steps + description before save.
    await expect(
      page.locator('[data-testid="developer-wf-create-wizard-step-1"]'),
    ).toHaveAttribute("aria-current", "step");
    await expect(page.locator('[data-testid="developer-wf-create-steps"]')).toBeVisible();
    await page
      .locator('[data-testid="developer-wf-create-description"]')
      .fill("Wizard trial workflow");
    await page.locator('[data-testid="developer-wf-create-save"]').click();

    // handleCreated opens the new row directly.
    const detail = page.locator('[data-testid="developer-wf-detail"]');
    const notice = page.locator('[data-testid="developer-wf-create-notice"]');
    await expect(detail.or(notice).first()).toBeVisible({ timeout: 30_000 });
    await expect(detail).toBeVisible({ timeout: 30_000 });

    // Back to the catalog: the new row reads back, then delete cleans up.
    await page.locator('[data-testid="developer-wf-back"]').click();
    await expect(page.locator('[data-testid="developer-wf-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    const row = page.locator(
      catalogOpenByExactName("developer-wf-open", "data-wf-name", name),
    );
    await expect(row).toHaveCount(1, { timeout: 20_000 });
    await row.click();
    await expect(page.locator('[data-testid="developer-wf-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-wf-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-wf-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.locator(catalogOpenByExactName("developer-wf-open", "data-wf-name", name)),
    ).toHaveCount(0, { timeout: 20_000 });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Escape exits the create wizard back to the catalog", async ({ page }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openCatalog(
      page,
      "sites",
      "developer-site-panel",
      "developer-site-empty",
      "developer-site-error",
      "developer-site-new",
    );

    await page.locator('[data-testid="developer-site-new"]').click();
    await expect(
      page.locator('[data-testid="developer-site-create-wizard-steps"]'),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-testid="developer-site-panel"]')).toBeVisible({
      timeout: 20_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
