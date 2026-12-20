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
 * Developer API Keys panel — dedicated live spec (#8685 / parent #1690).
 *
 * Covers the ApiKeysPanel surface end to end on the H2 QA cell:
 *  - list/load: scopes, presets, and key assignments load without error;
 *  - create/edit/save: create a key from a preset, edit label + scopes, save,
 *    and prove the assignment survives re-entering the section;
 *  - empty/error handling: a stubbed empty registry shows the empty state and
 *    the New API key affordance; a stubbed 403 shows the Admin-role error.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-api-keys.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function developerApiKeysUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "api-keys",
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

async function openApiKeys(page) {
  await page.goto(developerApiKeysUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-api-keys-panel"]');
  const error = page.locator('[data-testid="developer-api-keys-error"]');
  await expect(panel.or(error).first()).toBeVisible({ timeout: 30_000 });
  if (await error.isVisible()) {
    throw new Error(`API keys panel error: ${(await error.innerText()).trim()}`);
  }
  await expect(panel).toBeVisible();
}

test.describe("Developer API Keys panel (#8685)", () => {
  test("lists, creates, edits, saves, persists, and revokes a key", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openApiKeys(page);

    const keyName = `pw-keys-${Date.now().toString(36)}`;
    const label = `PW Key ${keyName}`;
    const editedLabel = `${label} edited`;

    // Create a key from the readonly least-privilege preset.
    await page.locator('[data-testid="developer-api-keys-new"]').click();
    await expect(
      page.locator('[data-testid="developer-api-keys-new-form"]'),
    ).toBeVisible();
    await page
      .locator('[data-testid="developer-api-keys-new-name"]')
      .fill(keyName);
    await page
      .locator('[data-testid="developer-api-keys-new-label"]')
      .fill(label);
    await page
      .locator('[data-testid="developer-api-keys-new-preset"]')
      .selectOption("readonly");
    await page.locator('[data-testid="developer-api-keys-new-save"]').click();

    const row = page.locator(
      `[data-testid="developer-api-keys-row-${keyName}"]`,
    );
    await expect(row).toBeVisible({ timeout: 30_000 });
    await expect(row).toContainText(label);
    await expect(
      page.locator(`[data-testid="developer-api-keys-row-preset-${keyName}"]`),
    ).toContainText("readonly");

    // Edit the label and add a scope outside the preset, then save.
    await row.click();
    await expect(
      page.locator('[data-testid="developer-api-keys-editor"]'),
    ).toBeVisible();
    await page
      .locator('[data-testid="developer-api-keys-label"]')
      .fill(editedLabel);
    await page
      .locator('[data-testid="developer-api-keys-scope-content:delete"]')
      .check();
    await expect(
      page.locator('[data-testid="developer-api-keys-dirty"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-api-keys-preset-current"]'),
    ).toContainText("Custom");
    await page.locator('[data-testid="developer-api-keys-save"]').click();
    await expect(
      page.locator('[data-testid="developer-api-keys-saved"]'),
    ).toBeVisible({ timeout: 30_000 });
    await page.screenshot({
      path: path.join("test-results", "live-proof-8685-developer-api-keys.png"),
      fullPage: true,
    });

    // Persistence: re-enter through the entry URL so the catalog readback
    // comes from the server registry file, not client state.
    await openApiKeys(page);
    const reloadedRow = page.locator(
      `[data-testid="developer-api-keys-row-${keyName}"]`,
    );
    await expect(reloadedRow).toBeVisible({ timeout: 30_000 });
    await expect(reloadedRow).toContainText(editedLabel);
    await expect(
      page.locator(`[data-testid="developer-api-keys-row-preset-${keyName}"]`),
    ).toContainText("Custom");
    await reloadedRow.click();
    await expect(
      page.locator('[data-testid="developer-api-keys-label"]'),
    ).toHaveValue(editedLabel);
    await expect(
      page.locator('[data-testid="developer-api-keys-scope-content:delete"]'),
    ).toBeChecked();

    // Cleanup: revoke the probe key so the cell registry stays clean.
    await page.locator('[data-testid="developer-api-keys-delete"]').click();
    await expect(
      page.locator('[data-testid="developer-catalog-confirm-dialog"]'),
    ).toBeVisible();
    await page
      .locator('[data-testid="developer-catalog-confirm-submit"]')
      .click();
    await expect(
      page.locator(`[data-testid="developer-api-keys-row-${keyName}"]`),
    ).toHaveCount(0, { timeout: 30_000 });
    await expect(
      page.locator('[data-testid="developer-api-keys-saved"]'),
    ).toBeVisible({ timeout: 15_000 });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("stubbed empty registry shows empty state and New API key affordance", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await page.route("**/services/developer/apikeys/keys", async (route) => {
      if (route.request().method() !== "GET") {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "[]",
      });
    });
    await openApiKeys(page);

    const empty = page.locator('[data-testid="developer-api-keys-empty"]');
    await expect(empty).toBeVisible({ timeout: 30_000 });
    await expect(empty).toContainText(/No API keys registered yet/i);
    await expect(
      page.locator('[data-testid="developer-api-keys-new"]'),
    ).toBeVisible();
    await page.locator('[data-testid="developer-api-keys-new"]').click();
    await expect(
      page.locator('[data-testid="developer-api-keys-new-form"]'),
    ).toBeVisible();

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("stubbed 403 shows the Admin-role error state", async ({ page }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await page.route("**/services/developer/apikeys/**", async (route) => {
      if (route.request().method() !== "GET") {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({ RestError: { message: "Forbidden" } }),
      });
    });
    await page.goto(developerApiKeysUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
      timeout: 20_000,
    });
    const error = page.locator('[data-testid="developer-api-keys-error"]');
    await expect(error).toBeVisible({ timeout: 30_000 });
    await expect(error).toContainText(/Admin role to view API key scopes/i);

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
