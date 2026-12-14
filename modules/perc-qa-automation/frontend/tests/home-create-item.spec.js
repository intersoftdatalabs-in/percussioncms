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
 * Home generic content-item create wizard + Dashboard error UX (issue #8174).
 *
 * <p>Tags: {@code @home} {@code @editor} {@code @dashboard}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/home-create-item.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function homeDeepLink() {
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=home&_=${Date.now()}`;
}

function gadgetsDeepLink() {
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=home&section=gadgets&_=${Date.now()}`;
}

function unexpectedConsoleErrors(consoleErrors) {
  return consoleErrors.filter(
    (t) =>
      !/favicon|404|net::ERR|Failed to load resource|ResizeObserver/i.test(t) &&
      !/Download the React DevTools/i.test(t),
  );
}

test.describe("Home generic content-item create (issue #8174)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60_000);
    await loginAsAdmin(page);
  });

  test(
    "Home Create offers generic content-item creation opening the React editor",
    { tag: ["@home", "@editor"] },
    async ({ page }) => {
      const blocked = [];
      const consoleErrors = [];
      page.on("request", (req) => {
        const u = req.url();
        if (/editAsset\.jsp/i.test(u) || /view=editor/.test(u)) {
          blocked.push(u);
        }
      });
      page.on("pageerror", (err) => {
        consoleErrors.push(String(err && err.message ? err.message : err));
      });
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });
      await page.goto(homeDeepLink(), { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("home-shell")).toBeVisible({
        timeout: 20_000,
      });
      await page.getByTestId("home-nav-create").click();
      await expect(page.getByTestId("create-type-chooser")).toBeVisible({
        timeout: 20_000,
      });
      // Generic content-item entry point (issue #8174).
      await expect(page.getByTestId("create-choose-item")).toBeVisible({
        timeout: 10_000,
      });
      await page.getByTestId("create-choose-item").click();
      const empty = page.getByTestId("item-wizard-empty");
      const noSites = page.getByTestId("item-wizard-no-sites");
      const wizard = page.getByTestId("item-wizard");
      await expect(empty.or(noSites).or(wizard)).toBeVisible({
        timeout: 20_000,
      });
      if (await empty.isVisible()) {
        test.skip(true, "No allowed content types for generic item create");
        return;
      }
      if (await noSites.isVisible()) {
        test.skip(true, "No sites available for generic item create");
        return;
      }
      const typeSelect = page.getByTestId("item-wizard-type");
      const selected = await typeSelect.inputValue();
      if (!selected) {
        const firstReal = typeSelect
          .locator("option[value]:not([value=''])")
          .first();
        const value = await firstReal.getAttribute("value");
        if (!value) {
          test.skip(true, "No generic content types available");
          return;
        }
        await typeSelect.selectOption(value);
      }
      // Pick a site when the wizard asks (fresh cells may have several).
      const siteSelect = page.getByTestId("item-wizard-site");
      if ((await siteSelect.count()) > 0 && (await siteSelect.isVisible())) {
        const currentSite = await siteSelect.inputValue().catch(() => "");
        if (!currentSite) {
          const preferred = siteSelect.locator(
            'option[value="Corporate_Investments"]',
          );
          if ((await preferred.count()) > 0) {
            await siteSelect.selectOption("Corporate_Investments");
          } else {
            const firstSite = siteSelect
              .locator("option[value]:not([value=''])")
              .first();
            const siteValue = await firstSite.getAttribute("value");
            if (!siteValue) {
              test.skip(true, "No site options in generic item wizard");
              return;
            }
            await siteSelect.selectOption(siteValue);
          }
        }
      }
      // Folder resolves from the site root; skip when the cell has no folders.
      const folderSelect = page.getByTestId("item-wizard-folder");
      await expect
        .poll(
          async () =>
            folderSelect.locator("option[value]:not([value=''])").count(),
          { timeout: 15_000 },
        )
        .toBeGreaterThan(0)
        .catch(() => null);
      const folderOptions = await folderSelect
        .locator("option[value]:not([value=''])")
        .count();
      if (folderOptions === 0) {
        test.skip(true, "No folders available for generic item create");
        return;
      }
      const popupPromise = page
        .waitForEvent("popup", { timeout: 15_000 })
        .catch(() => null);
      await page.getByTestId("item-wizard-submit").click();
      let popup = await popupPromise;
      if (!popup) {
        const retry = page.getByTestId("item-wizard-open-editor");
        if (await retry.isVisible().catch(() => false)) {
          const retryPopup = page
            .waitForEvent("popup", { timeout: 10_000 })
            .catch(() => null);
          await retry.click();
          popup = await retryPopup;
        }
      }
      if (!popup) {
        throw new Error(
          "Home Create content item did not open an editor popup after submit/retry",
        );
      }
      await expect(popup).not.toHaveURL(/^about:blank$/i, { timeout: 15_000 });
      await expect(popup).toHaveURL(/entry=editor|\/editor/, { timeout: 15_000 });
      await expect(popup).not.toHaveURL(/editAsset\.jsp|view=editor/);
      expect(blocked, `leftover editor: ${blocked.join(" ")}`).toEqual([]);
      const unexpected = unexpectedConsoleErrors(consoleErrors);
      expect(unexpected, `JS console errors: ${unexpected.join(" | ")}`).toEqual(
        [],
      );
      // Live proof for C5 (issue #8174).
      await page.screenshot({
        path: `test-results/live-proof-8174-home-create-item.png`,
      });
    },
  );

  test(
    "Welcome quick links point at live SPA routes (issue #8174)",
    { tag: ["@home", "@dashboard"] },
    async ({ page }) => {
      await page.goto(gadgetsDeepLink(), { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("home-shell")).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId("dashboard-root")).toBeVisible({
        timeout: 20_000,
      });
      // The Welcome tile ships in the default layout; a saved server layout
      // may omit it — skip (Vitest covers the hrefs) instead of failing.
      const siteLink = page.getByRole("link", { name: "Site Management" });
      const contentLink = page.getByRole("link", { name: "Web Management" });
      let linksPresent = false;
      try {
        await expect
          .poll(async () => siteLink.count(), { timeout: 10_000 })
          .toBeGreaterThan(0);
        linksPresent = true;
      } catch {
        linksPresent = false;
      }
      if (!linksPresent || (await contentLink.count()) === 0) {
        test.skip(true, "Welcome quick links not rendered");
        return;
      }
      await expect(siteLink.first()).toHaveAttribute("href", "/cm/app/publish");
      await expect(contentLink.first()).toHaveAttribute(
        "href",
        "/cm/app/explorer",
      );
    },
  );

  test(
    "Dashboard gadget add/remove roundtrip shows no error banner (issue #8174)",
    { tag: ["@home", "@dashboard"] },
    async ({ page }) => {
      const consoleErrors = [];
      page.on("pageerror", (err) => {
        consoleErrors.push(String(err && err.message ? err.message : err));
      });
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });
      await page.goto(gadgetsDeepLink(), { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("home-shell")).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId("dashboard-root")).toBeVisible({
        timeout: 20_000,
      });
      // Remove an optional tile and re-add it: success shows no banner.
      const menuButton = page.getByTestId("gadget-menu-traffic");
      if ((await menuButton.count()) === 0) {
        test.skip(true, "Traffic gadget tile not available");
        return;
      }
      await menuButton.click();
      await page.getByTestId("gadget-remove-traffic").click();
      // Wait for the removal to re-render before opening the catalog:
      // the Add button stays disabled ("Added") until the tile is gone.
      await expect(page.getByTestId("gadget-tile-traffic")).toBeHidden({
        timeout: 15_000,
      });
      await expect(page.getByTestId("dashboard-action-error")).toBeHidden({
        timeout: 10_000,
      });
      await page.getByTestId("dashboard-add-gadget").click();
      const addButton = page.getByTestId("add-gadget-add-traffic");
      await expect(addButton).toBeEnabled({ timeout: 15_000 });
      await addButton.click();
      await expect(page.getByTestId("dashboard-action-error")).toBeHidden({
        timeout: 10_000,
      });
      const unexpected = unexpectedConsoleErrors(consoleErrors);
      expect(unexpected, `JS console errors: ${unexpected.join(" | ")}`).toEqual(
        [],
      );
    },
  );
});
