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
 * Admin Tools ?tool= deep-link (residual #8266, parent #8175 Server Console).
 *
 * `spa.jsp?entry=admin&tab=tools&tool=server-console` (the WelcomeWidget
 * quick link) must land on the Admin shell with the Server Console tool
 * preselected — no manual tool-tab click. Unknown tool values fall back to
 * the default (security-audit) panel instead of echoing arbitrary ids.
 *
 * Surface-filtered only — not full suite:
 *   npm run test:surface -- --path tests/admin-tool-deeplink.spec.js
 *   npm run test:surface -- --tag admin-tool-deeplink
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 *
 * @tag admin-tool-deeplink
 * @tag admin
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function adminEntryUrl(query) {
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${query}&_=${Date.now()}`;
}

async function openAdminShell(page, query) {
  await page.goto(adminEntryUrl(query), { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("perc-spa-app")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("perc-admin-shell")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("perc-tools-section")).toBeVisible({
    timeout: 15_000,
  });
}

test.describe("Admin Tools ?tool= deep-link @admin-tool-deeplink @admin", () => {
  test("tool=server-console preselects the Server Console panel", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await openAdminShell(page, "entry=admin&tab=tools&tool=server-console");

    // Deep-link lands with the console mounted — no tool-tab click needed.
    await expect(page.getByTestId("perc-server-console")).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.getByTestId("tool-tab-server-console"),
    ).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
  });

  test("unknown tool falls back to the default panel", async ({ page }) => {
    await loginAsAdmin(page);
    await openAdminShell(page, "entry=admin&tab=tools&tool=not-a-tool");

    await expect(page.getByTestId("panel-security-audit")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("perc-server-console")).toHaveCount(0);
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
  });
});
