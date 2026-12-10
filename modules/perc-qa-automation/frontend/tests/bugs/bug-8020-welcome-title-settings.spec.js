/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of this License at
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
 * Welcome tile Title setting regression (issue #8020) — the gadget settings
 * fallback schema offers Title for the Welcome tile, and WelcomeWidget now
 * renders it as the tile heading (falling back to the default greeting
 * heading when unset).
 *
 * <p>Tags: {@code @home} {@code @gadgets}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/bugs/bug-8020-welcome-title-settings.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("../helpers/auth");

function homeGadgetsUrl() {
  const q = new URLSearchParams({
    entry: "home",
    section: "gadgets",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

test.describe("Welcome tile Title setting (bug #8020)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "saving a custom Title renames the Welcome tile heading",
    { tag: ["@home", "@gadgets"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err && err.message ? err.message : err));
      });

      await page.goto(homeGadgetsUrl(), { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("dashboard-root")).toBeVisible({
        timeout: 30_000,
      });

      const welcomeMenu = page.getByTestId("gadget-menu-welcome");
      await expect(welcomeMenu).toBeVisible({ timeout: 30_000 });
      await welcomeMenu.click();
      await expect(page.getByTestId("gadget-settings-welcome")).toBeVisible({
        timeout: 10_000,
      });

      await page.getByTestId("gadget-settings-welcome").click();
      await expect(page.getByTestId("gadget-settings-modal")).toBeVisible({
        timeout: 10_000,
      });
      const titleField = page.getByTestId("gadget-settings-field-title");
      await expect(titleField).toBeVisible({ timeout: 10_000 });

      const customTitle = `Welcome custom ${Date.now()}`;
      await titleField.fill(customTitle);
      await page.getByTestId("gadget-settings-save").click();
      await expect(page.getByTestId("gadget-settings-modal")).toBeHidden({
        timeout: 10_000,
      });

      // The saved Title is consumed by the tile: the heading shows the
      // custom value instead of the default greeting heading.
      await expect(page.getByTestId("gadget-tile-welcome")).toContainText(
        customTitle,
        { timeout: 10_000 },
      );

      expect(pageErrors, `page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );
});
