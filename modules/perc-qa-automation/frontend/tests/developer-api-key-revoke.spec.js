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
 * Developer API key revoke/delete lifecycle (#8123 / parent #1690).
 *
 * Creates one key, opens the editor, and proves the revoke action:
 * cancelling the in-app confirm sends no DELETE, confirming removes the key
 * from the catalog only after the server accepts it, and the removal
 * persists across a fresh entry load (JSON registry).
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-api-key-revoke.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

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
  expect(unexpectedConsole, `console error: ${unexpectedConsole.join(" | ")}`).toEqual(
    [],
  );
}

test.describe("Developer API key revoke lifecycle (#8123)", () => {
  test("cancel sends no DELETE; confirm removes the key and persists", async ({ page }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    let deleteCalls = 0;
    page.on("request", (req) => {
      if (req.method() === "DELETE" && /\/developer\/apikeys\/keys\//.test(req.url())) {
        deleteCalls += 1;
      }
    });

    await loginAsAdmin(page);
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

    const keyName = `pw-revoke-${Date.now().toString(36)}`;

    // Create one key from the readonly preset so there is something to revoke.
    await page.locator('[data-testid="developer-api-keys-new"]').click();
    await page.locator('[data-testid="developer-api-keys-new-name"]').fill(keyName);
    await page.locator('[data-testid="developer-api-keys-new-save"]').click();

    const row = page.locator(`[data-testid="developer-api-keys-row-${keyName}"]`);
    await expect(row).toBeVisible({ timeout: 30_000 });

    await row.click();
    await expect(page.locator('[data-testid="developer-api-keys-editor"]')).toBeVisible();

    // Cancel: dialog closes, no DELETE leaves the browser, the row survives.
    await page.locator('[data-testid="developer-api-keys-delete"]').click();
    const dialog = page.locator('[data-testid="developer-catalog-confirm-dialog"]');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute("role", "dialog");
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await expect(
      page.locator('[data-testid="developer-catalog-confirm-body"]'),
    ).toContainText(keyName);

    await page.locator('[data-testid="developer-catalog-confirm-cancel"]').click();
    await expect(dialog).toBeHidden();
    expect(deleteCalls, "cancel must not send DELETE").toBe(0);
    await expect(row).toBeVisible();
    await expect(page.locator('[data-testid="developer-api-keys-editor"]')).toBeVisible();

    // Confirm: the row disappears only after the server accepts the DELETE.
    await page.locator('[data-testid="developer-api-keys-delete"]').click();
    await expect(dialog).toBeVisible();
    await page.locator('[data-testid="developer-catalog-confirm-submit"]').click();

    await expect(row).toHaveCount(0, { timeout: 30_000 });
    expect(deleteCalls, "confirm sends exactly one DELETE").toBe(1);
    await expect(page.locator('[data-testid="developer-api-keys-saved"]')).toBeVisible({
      timeout: 15_000,
    });

    // Re-enter with a fresh timestamp: the registry readback has no deleted row.
    // Wait for the panel to finish loading before the negative row assertion —
    // otherwise toHaveCount(0) passes vacuously while the panel is still loading
    // (or while an error state is shown).
    await page.goto(developerApiKeysUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="tab-developer-api-keys"]')).toBeVisible({
      timeout: 15_000,
    });
    const reloadedPanel = page.locator('[data-testid="developer-api-keys-panel"]');
    const reloadedError = page.locator('[data-testid="developer-api-keys-error"]');
    await expect(reloadedPanel.or(reloadedError).first()).toBeVisible({
      timeout: 30_000,
    });
    if (await reloadedError.isVisible()) {
      throw new Error(
        `API keys panel error after reload: ${(await reloadedError.innerText()).trim()}`,
      );
    }
    await expect(reloadedPanel).toBeVisible();
    await expect(
      page.locator(`[data-testid="developer-api-keys-row-${keyName}"]`),
    ).toHaveCount(0, { timeout: 30_000 });

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
