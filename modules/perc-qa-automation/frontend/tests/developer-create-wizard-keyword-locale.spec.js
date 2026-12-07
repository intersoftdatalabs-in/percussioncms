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
 * Developer create-flow wizard parity — keyword / locale slice (#7530,
 * parent #1690).
 *
 * The keyword and locale create flows are two-step wizards on the shared
 * {@code DeveloperCreateWizardShell} (#7493): identity first (keyword
 * label + description + sequence; locale language + label), details + create
 * last (keyword choices; locale description + status + flags + format
 * profile). Covers step gating, step navigation, create, catalog readback,
 * Escape-to-exit, and confirm-dialog delete cleanup so each trial leaves no
 * residue.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-create-wizard-keyword-locale.spec.js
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

function uniqueKeywordLabel(prefix) {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/gi, "").slice(-4);
  const b = Math.random().toString(36).replace(/[^a-z0-9]/gi, "").slice(2, 6);
  const suffix = `${a}${b}`.slice(0, 8);
  return `${prefix}${suffix || "x"}`.replace(/[^a-zA-Z0-9]/g, "");
}

/** BCP-47-style unique language matching REST LANGUAGE_PATTERN. */
function uniqueLang() {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/g, "").slice(-4);
  const b = Math.random().toString(36).replace(/[^a-z0-9]/g, "").slice(2, 6);
  const suffix = `${a}${b}`.slice(0, 8);
  return `xx-${suffix || "qa7530"}`;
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

test.describe("Create wizard keyword/locale slice (#7530)", () => {
  test("keyword identity gates, choices step creates, delete cleans up", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openCatalog(
      page,
      "keywords",
      "developer-kw-panel",
      "developer-kw-empty",
      "developer-kw-error",
      "developer-kw-new",
    );

    const label = uniqueKeywordLabel("qa7530kw");

    await page.locator('[data-testid="developer-kw-new"]').click();
    await expect(page.locator('[data-testid="developer-kw-editor"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-kw-create-wizard-steps"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-kw-create-wizard-step-0"]'),
    ).toHaveAttribute("aria-current", "step");

    // Save lives on the choices step; blank labels cannot advance.
    await expect(page.locator('[data-testid="developer-kw-save"]')).toHaveCount(0);
    const nextBtn = page.locator('[data-testid="developer-kw-create-wizard-next"]');
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-kw-label"]').fill("   ");
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-kw-label"]').fill(label);
    await page.locator('[data-testid="developer-kw-description"]').fill("Wizard slice");
    await page.locator('[data-testid="developer-kw-sequence"]').fill("4");
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();

    // Choices step hosts the choices textarea before save.
    await expect(
      page.locator('[data-testid="developer-kw-create-wizard-step-1"]'),
    ).toHaveAttribute("aria-current", "step");
    await page.locator('[data-testid="developer-kw-choices"]').fill("Red|red|0");
    // Backward jump keeps the identity draft.
    await page.locator('[data-testid="developer-kw-create-wizard-prev"]').click();
    await expect(page.locator('[data-testid="developer-kw-label"]')).toHaveValue(label);
    await page.locator('[data-testid="developer-kw-create-wizard-next"]').click();
    // Successful create returns to the catalog (the editor unmounts on save),
    // so wait for the POST rather than an editor notice.
    const created = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        /\/services\/keywords\/?(?:\?|$)/.test(response.request().url()),
    );
    await page.locator('[data-testid="developer-kw-save"]').click();
    const createResponse = await created;
    expect(createResponse.status(), await createResponse.text()).toBe(200);
    await expect(page.locator('[data-testid="developer-kw-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    const row = page.locator(
      `[data-testid="developer-kw-open"][aria-label="Open ${label}"]`,
    );
    await expect(row).toBeVisible({ timeout: 20_000 });
    await row.click();
    await expect(page.locator('[data-testid="developer-kw-editor"]')).toBeVisible();
    await page.locator('[data-testid="developer-kw-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-kw-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.locator(`[data-testid="developer-kw-open"][aria-label="Open ${label}"]`),
    ).toHaveCount(0, { timeout: 20_000 });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("locale identity gates, details step creates, delete cleans up", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openCatalog(
      page,
      "locales",
      "developer-loc-panel",
      "developer-loc-empty",
      "developer-loc-error",
      "developer-loc-new",
    );

    const lang = uniqueLang();
    const label = `QA 7530 ${lang}`;

    await page.locator('[data-testid="developer-loc-new"]').click();
    await expect(page.locator('[data-testid="developer-loc-detail"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-loc-create-wizard-steps"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-loc-create-wizard-step-0"]'),
    ).toHaveAttribute("aria-current", "step");

    // Save lives on the details step; invalid language and blank labels
    // cannot advance.
    await expect(page.locator('[data-testid="developer-loc-save"]')).toHaveCount(0);
    const nextBtn = page.locator('[data-testid="developer-loc-create-wizard-next"]');
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-loc-language"]').fill("has space");
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-loc-language"]').fill(lang);
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-loc-label"]').fill(label);
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();

    // Details step hosts description, status, flags, and format before save.
    await expect(
      page.locator('[data-testid="developer-loc-create-wizard-step-1"]'),
    ).toHaveAttribute("aria-current", "step");
    await expect(page.locator('[data-testid="developer-loc-description"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-loc-format"]')).toBeVisible();
    await page.locator('[data-testid="developer-loc-description"]').fill("Wizard slice");
    await page.locator('[data-testid="developer-loc-save"]').click();
    const notice = page.locator('[data-testid="developer-loc-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-loc-detail-error"]');
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
    }

    // Catalog readback, then confirm-dialog delete cleanup.
    await page.locator('[data-testid="developer-loc-back"]').click();
    await expect(page.locator('[data-testid="developer-loc-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    const row = page.locator(
      `[data-testid="developer-loc-open"][data-loc-lang="${lang}"]`,
    );
    await expect(row).toBeVisible({ timeout: 20_000 });
    await row.click();
    await expect(page.locator('[data-testid="developer-loc-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-loc-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-loc-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.locator(`[data-testid="developer-loc-open"][data-loc-lang="${lang}"]`),
    ).toHaveCount(0, { timeout: 20_000 });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Escape exits the create wizard back to the catalog", async ({ page }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openCatalog(
      page,
      "keywords",
      "developer-kw-panel",
      "developer-kw-empty",
      "developer-kw-error",
      "developer-kw-new",
    );

    await page.locator('[data-testid="developer-kw-new"]').click();
    await expect(
      page.locator('[data-testid="developer-kw-create-wizard-steps"]'),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-testid="developer-kw-panel"]')).toBeVisible({
      timeout: 20_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
