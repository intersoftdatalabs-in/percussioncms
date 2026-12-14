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
 * Admin Server Console (React replacement for ui/admin/console.jsp, #8175).
 *
 * Surface-filtered only — not full suite:
 *   npm run test:surface -- --path tests/admin-server-console.spec.js
 *   npm run test:surface -- --tag server-console
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 *
 * @tag server-console
 * @tag admin
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, loginAsEditor, BASE_URL } = require("./helpers/auth");

function adminToolsUrl() {
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=tools&_=${Date.now()}`;
}

/**
 * @param {import('@playwright/test').Page} page
 */
async function openServerConsole(page) {
  await page.goto(adminToolsUrl(), { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("perc-spa-app")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("perc-admin-shell")).toBeVisible({
    timeout: 30_000,
  });
  const toolsTab = page.getByTestId("tab-tools");
  if (await toolsTab.isVisible().catch(() => false)) {
    await toolsTab.click();
  }
  await expect(page.getByTestId("perc-tools-section")).toBeVisible({
    timeout: 15_000,
  });
  const consoleTab = page.getByTestId("tool-tab-server-console");
  if (await consoleTab.isVisible().catch(() => false)) {
    await consoleTab.click();
  }
  await expect(page.getByTestId("perc-server-console")).toBeVisible({
    timeout: 20_000,
  });
}

test.describe("Admin Server Console @server-console @admin", () => {
  test("Admin can run show version and see structured output", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await openServerConsole(page);

    await expect(page.getByTestId("server-console-command")).toBeVisible();
    await expect(page.getByTestId("server-console-run")).toBeVisible();

    await page.getByTestId("server-console-command").fill("show version");
    await page.getByTestId("server-console-run").click();

    await expect(page.getByTestId("server-console-entry-1")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("server-console-output")).toContainText(
      "show version",
    );
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
  });

  test("blank command is rejected without a request", async ({ page }) => {
    await loginAsAdmin(page);
    await openServerConsole(page);

    // Run is disabled for blank input (no request fires).
    await expect(page.getByTestId("server-console-run")).toBeDisabled();
    await expect(page.getByTestId("server-console-entry-1")).toHaveCount(0);
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
  });

  test("non-Admin never mounts the console", async ({ page }) => {
    await loginAsEditor(page);
    await page.goto(adminToolsUrl(), { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("perc-spa-app")).toBeVisible({
      timeout: 30_000,
    });
    // RequireRole gate → navigate home; server console must not mount.
    await expect(page.getByTestId("perc-server-console")).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect(page.getByTestId("perc-admin-shell")).toHaveCount(0);
  });
});
