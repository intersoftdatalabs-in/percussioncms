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
 * Developer Preferences panel — dedicated live spec (#8685 / parent #1690).
 *
 * Covers the DeveloperPreferencesPanel surface end to end on the H2 QA cell:
 *  - list/load: default ACL template table loads with Design/Runtime groups;
 *  - persistence: add a principal, save, re-enter the section, and prove the
 *    saved user preference survives (then remove the probe principal);
 *  - empty handling: removing every template row shows the empty state and
 *    blocks Save with a validation error without sending PUT;
 *  - error handling: a stubbed GET failure surfaces the load error while the
 *    system-default editor remains available.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-preferences.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function developerPreferencesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "preferences",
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

async function openPreferences(page) {
  await page.goto(developerPreferencesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    page.locator('[data-testid="tab-developer-preferences"]'),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-testid="developer-prefs-panel"]')).toBeVisible(
    { timeout: 20_000 },
  );
  await expect(
    page.locator('[data-testid="developer-prefs-acl-loading"]'),
  ).toBeHidden({ timeout: 30_000 });
}

test.describe("Developer Preferences panel (#8685)", () => {
  test("loads the default ACL template, saves a principal, persists across reload, and cleans up", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openPreferences(page);

    const table = page.locator('[data-testid="developer-prefs-acl-table"]');
    await expect(table).toBeVisible({ timeout: 20_000 });
    await expect(table).toHaveAttribute("data-acl-layered", "true");
    await expect(
      page.locator('[data-testid="developer-prefs-acl-layer-design"]'),
    ).toContainText(/Design access/i);
    await expect(
      page.locator('[data-testid="developer-prefs-acl-layer-runtime"]'),
    ).toContainText(/Runtime visibility/i);
    expect(
      await page.locator('[data-testid^="developer-prefs-acl-row-"]').count(),
    ).toBeGreaterThan(0);

    const principal = `pw-pref-${Date.now().toString(36)}`;
    await page
      .locator('[data-testid="developer-prefs-acl-add-name"]')
      .fill(principal);
    await page
      .locator('[data-testid="developer-prefs-acl-add-type"]')
      .selectOption("ROLE");
    await page.locator('[data-testid="developer-prefs-acl-add"]').click();

    const newRow = page.locator(`tr[data-acl-principal="${principal}"]`);
    await expect(newRow).toBeVisible({ timeout: 10_000 });
    await expect(newRow).toHaveAttribute("data-acl-principal-type", "ROLE");

    const saveBtn = page.locator('[data-testid="developer-prefs-acl-save"]');
    await expect(saveBtn).toBeEnabled();
    await saveBtn.click();
    await expect(
      page.locator('[data-testid="developer-prefs-acl-notice"]'),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.locator('[data-testid="developer-prefs-acl-source"]'),
    ).toContainText(/saved user preference/i);
    await page.screenshot({
      path: path.join(
        "test-results",
        "live-proof-8685-developer-preferences.png",
      ),
      fullPage: true,
    });

    // Re-enter with a fresh timestamp: server preference readback keeps the principal.
    await openPreferences(page);
    await expect(
      page.locator('[data-testid="developer-prefs-acl-table"]'),
    ).toBeVisible({ timeout: 20_000 });
    const persistedRow = page.locator(`tr[data-acl-principal="${principal}"]`);
    await expect(persistedRow).toBeVisible({ timeout: 20_000 });
    await expect(persistedRow).toHaveAttribute("data-acl-principal-type", "ROLE");
    await expect(
      persistedRow.locator(
        'input[type="checkbox"][data-testid$="-READ"]',
      ),
    ).toBeChecked();
    await expect(
      page.locator('[data-testid="developer-prefs-acl-source"]'),
    ).toContainText(/saved user preference/i);

    // Cleanup: remove the probe principal and save so the cell preference is restored.
    await persistedRow
      .locator('button[data-testid^="developer-prefs-acl-remove-"]')
      .click();
    await expect(persistedRow).toHaveCount(0);
    await expect(saveBtn).toBeEnabled();
    await saveBtn.click();
    await expect(
      page.locator('[data-testid="developer-prefs-acl-notice"]'),
    ).toBeVisible({ timeout: 20_000 });
    await openPreferences(page);
    await expect(
      page.locator('[data-testid="developer-prefs-acl-table"]'),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.locator(`tr[data-acl-principal="${principal}"]`),
    ).toHaveCount(0);

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("empty template shows empty state and blocks save with validation error", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    let putCalls = 0;
    page.on("request", (req) => {
      if (
        req.method() === "PUT" &&
        /\/services\/preferences(\/|$)/.test(req.url())
      ) {
        putCalls += 1;
      }
    });
    await loginAsAdmin(page);
    await openPreferences(page);
    await expect(
      page.locator('[data-testid="developer-prefs-acl-table"]'),
    ).toBeVisible({ timeout: 20_000 });

    const removeButtons = page.locator(
      'button[data-testid^="developer-prefs-acl-remove-"]',
    );
    for (
      let guard = 0;
      guard < 100 && (await removeButtons.count()) > 0;
      guard += 1
    ) {
      await removeButtons.first().click();
    }
    const empty = page.locator('[data-testid="developer-prefs-acl-empty"]');
    await expect(empty).toBeVisible({ timeout: 15_000 });
    await expect(empty).toContainText(/No template entries/i);

    const saveBtn = page.locator('[data-testid="developer-prefs-acl-save"]');
    await expect(saveBtn).toBeEnabled();
    await saveBtn.click();
    const error = page.locator('[data-testid="developer-prefs-acl-error"]');
    await expect(error).toBeVisible({ timeout: 15_000 });
    await expect(error).toContainText(/at least one entry before save/i);
    expect(putCalls, "empty template must not PUT preferences").toBe(0);

    // Restore the editor to system default without saving (server state untouched).
    await page.locator('[data-testid="developer-prefs-acl-reset"]').click();
    await expect(
      page.locator('[data-testid="developer-prefs-acl-notice"]'),
    ).toContainText(/system default/i);
    expect(
      await page.locator('[data-testid^="developer-prefs-acl-row-"]').count(),
    ).toBeGreaterThan(0);

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("stubbed GET failure surfaces the load error while keeping the system default editor", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await page.route("**/services/preferences**", async (route) => {
      if (route.request().method() !== "GET") {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ RestError: { message: "boom" } }),
      });
    });
    await page.goto(developerPreferencesUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="developer-prefs-panel"]')).toBeVisible(
      { timeout: 20_000 },
    );
    const error = page.locator('[data-testid="developer-prefs-acl-error"]');
    await expect(error).toBeVisible({ timeout: 30_000 });
    await expect(error).toContainText(
      /Could not load default ACL template preference/i,
    );
    // System default template remains editable so the user can recover after the API returns.
    await expect(
      page.locator('[data-testid="developer-prefs-acl-table"]'),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.locator('[data-testid="developer-prefs-acl-save"]'),
    ).toBeVisible();

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
