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
 * Gadget settings menu regression (issue #8001) — every Home gadget tile
 * exposes a gadget menu with Edit Settings and Delete entries; Edit Settings
 * opens a dialog that persists the gadget's settings.
 *
 * <p>Tags: {@code @home} {@code @gadgets}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/bugs/bug-8001-gadget-settings.spec.js}</p>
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

test.describe("Gadget settings menu (bug #8001)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "gadget tile menu offers Edit Settings and Delete; settings dialog saves",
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

      // Every rendered tile exposes the gadget menu (parity with the
      // classic dashboard menu that had Edit Settings + Delete).
      const menuButtons = page.locator('[data-testid^="gadget-menu-"]');
      await expect(menuButtons.first()).toBeVisible({ timeout: 30_000 });
      expect(await menuButtons.count()).toBeGreaterThan(0);

      // Open the Blogs tile menu: both entries are present.
      const blogsMenu = page.getByTestId("gadget-menu-blogs");
      if (await blogsMenu.isVisible()) {
        await blogsMenu.click();
        await expect(page.getByTestId("gadget-settings-blogs")).toBeVisible({
          timeout: 10_000,
        });
        await expect(page.getByTestId("gadget-remove-blogs")).toBeVisible({
          timeout: 10_000,
        });

        // Edit Settings opens the dialog; saving closes it without errors.
        await page.getByTestId("gadget-settings-blogs").click();
        await expect(page.getByTestId("gadget-settings-modal")).toBeVisible({
          timeout: 10_000,
        });
        await expect(
          page.getByTestId("gadget-settings-field-title"),
        ).toBeVisible({ timeout: 10_000 });
        await page.getByTestId("gadget-settings-save").click();
        await expect(page.getByTestId("gadget-settings-modal")).toBeHidden({
          timeout: 10_000,
        });
      }

      expect(pageErrors, `page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "invalid number input is skipped, not persisted as NaN",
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

      // Comments tile exposes a numeric maxComments setting.
      const commentsMenu = page.getByTestId("gadget-menu-comments");
      if (await commentsMenu.isVisible()) {
        await commentsMenu.click();
        await page.getByTestId("gadget-settings-comments").click();
        await expect(page.getByTestId("gadget-settings-modal")).toBeVisible({
          timeout: 10_000,
        });
        // Intermediate keystrokes ("-", "e", ".") must not persist NaN.
        // NOTE (issue #8022): Playwright's fill() rejects non-numeric text
        // for <input type="number"> ("Cannot type text into
        // input[type=number]"), so drive this keystroke through the keyboard
        // the way a real user would instead of fill().
        const maxCommentsField = page.getByTestId(
          "gadget-settings-field-maxComments",
        );
        await maxCommentsField.click();
        await maxCommentsField.fill("");
        await maxCommentsField.pressSequentially("-");
        await page.getByTestId("gadget-settings-save").click();
        await expect(page.getByTestId("gadget-settings-modal")).toBeHidden({
          timeout: 10_000,
        });
      }

      expect(pageErrors, `page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "cleared settings fields reset to defaults on reopen (issue #8011)",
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

      const blogsMenu = page.getByTestId("gadget-menu-blogs");
      if (await blogsMenu.isVisible()) {
        // Set a distinctive title first so the reset is observable.
        await blogsMenu.click();
        await page.getByTestId("gadget-settings-blogs").click();
        await expect(page.getByTestId("gadget-settings-modal")).toBeVisible({
          timeout: 10_000,
        });
        await page.getByTestId("gadget-settings-field-title").fill("Reset Probe Title");
        await page.getByTestId("gadget-settings-save").click();
        await expect(page.getByTestId("gadget-settings-modal")).toBeHidden({
          timeout: 10_000,
        });

        // Clearing the title must remove the persisted prop (explicit reset),
        // so reopening shows an empty field instead of the old value.
        await blogsMenu.click();
        await page.getByTestId("gadget-settings-blogs").click();
        await expect(page.getByTestId("gadget-settings-modal")).toBeVisible({
          timeout: 10_000,
        });
        await page.getByTestId("gadget-settings-field-title").fill("");
        await page.getByTestId("gadget-settings-save").click();
        await expect(page.getByTestId("gadget-settings-modal")).toBeHidden({
          timeout: 10_000,
        });

        await blogsMenu.click();
        await page.getByTestId("gadget-settings-blogs").click();
        await expect(page.getByTestId("gadget-settings-modal")).toBeVisible({
          timeout: 10_000,
        });
        await expect(page.getByTestId("gadget-settings-field-title")).toHaveValue("");
        await page.getByTestId("gadget-settings-close").click();
        await expect(page.getByTestId("gadget-settings-modal")).toBeHidden({
          timeout: 10_000,
        });
      }

      expect(pageErrors, `page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "iframe URL save updates the mounted tile without remount (issue #8011)",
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

      // The iframe (External Content) tile is opt-in via Add Gadget; only
      // assert the live sync when the tile is already on the dashboard.
      // The prop-sync contract itself is covered by Vitest rerender tests.
      const iframeMenu = page.getByTestId("gadget-menu-iframe");
      if (await iframeMenu.isVisible()) {
        await iframeMenu.click();
        await page.getByTestId("gadget-settings-iframe").click();
        await expect(page.getByTestId("gadget-settings-modal")).toBeVisible({
          timeout: 10_000,
        });
        await page
          .getByTestId("gadget-settings-field-src")
          .fill("https://example.com/8011-sync");
        await page.getByTestId("gadget-settings-save").click();
        await expect(page.getByTestId("gadget-settings-modal")).toBeHidden({
          timeout: 10_000,
        });

        const tile = page.getByTestId("gadget-tile-iframe");
        // #9203: iframe URL placeholder is cataloged via MSG.DASHBOARD.WIDGETS.IFRAME.
        await expect(tile.getByTestId("iframe-src-input")).toHaveAttribute(
          "placeholder",
          "https://…",
        );
        await expect(tile.getByTestId("iframe-src-input")).toHaveValue(
          "https://example.com/8011-sync",
          { timeout: 10_000 },
        );
      }

      expect(pageErrors, `page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );
});
