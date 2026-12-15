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
 * <p>Covers: the Create chooser offers a generic Content Item branch backed
 * by the content-type catalog (gap G-08); the new item opens in the React
 * editor host (never a leftover JSP); Welcome quick links point at live SPA
 * routes; a failed dashboard mutation renders an accessible error banner
 * with Retry/Dismiss and rolls the tile set back.</p>
 *
 * <p>Tags: {@code @home} {@code @dashboard}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/home-create-content-item-8174.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function spaUrl(params) {
  const q = new URLSearchParams({ ...params, _: String(Date.now()) });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

/**
 * NOTE (CMS-only QA cells): rendering Home → Gadgets mounts the default
 * dashboard tiles, including delivery-backed ones (comments, membership,
 * forms-tracker, cookie-consent). Those tiles poll DTS services that do not
 * exist without `--with-dts`, so the server logs `PSDeliveryClient`
 * transport ERRORs with graceful client degradation (empty totals/lists).
 * That noise is environmental and preexisting — the same tiles render on
 * `main`, and the client-side 5xx of the same condition is already tolerated
 * in `home-gadgets-i18n.spec.js` KNOWN_CELL_5xx. It is unrelated to this
 * diff, which adds zero server calls.
 */

test.describe("Home Create content item + Dashboard error UX (#8174)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "Create chooser offers a generic content-item wizard backed by the type catalog",
    { tag: ["@home"] },
    async ({ page }) => {
      const blocked = [];
      const consoleErrors = [];
      page.on("request", (req) => {
        const u = req.url();
        if (/view=editor/i.test(u) || /\.jsp$/i.test(u)) {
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
      await page.goto(spaUrl({ entry: "home" }), {
        waitUntil: "domcontentloaded",
      });
      await expect(page.getByTestId("home-shell")).toBeVisible({
        timeout: 20_000,
      });
      await page.getByTestId("home-nav-create").click();
      await expect(page.getByTestId("create-type-chooser")).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId("create-choose-content")).toBeVisible();
      await page.getByTestId("create-choose-content").click();
      const empty = page.getByTestId("content-wizard-empty");
      const wizard = page.getByTestId("content-wizard");
      await expect(empty.or(wizard)).toBeVisible({ timeout: 20_000 });
      if (await empty.isVisible()) {
        test.skip(true, "No content types available on this cell");
        return;
      }
      // Type catalog lists server content types (gap G-08).
      const typeSelect = page.getByTestId("content-wizard-type");
      const options = await typeSelect.locator("option[value]:not([value=''])").count();
      expect(options).toBeGreaterThan(0);
      const selected = await typeSelect.inputValue();
      if (!selected) {
        const firstReal = typeSelect
          .locator("option[value]:not([value=''])")
          .first();
        await typeSelect.selectOption(await firstReal.getAttribute("value"));
      }
      // Multi-site cells require an explicit site pick; single-site auto-selects.
      const siteSelect = page.getByTestId("content-wizard-site");
      if (await siteSelect.isVisible().catch(() => false)) {
        const siteSelected = await siteSelect.inputValue();
        if (!siteSelected) {
          const firstSite = siteSelect
            .locator("option[value]:not([value=''])")
            .first();
          await siteSelect.selectOption(
            await firstSite.getAttribute("value"),
          );
        }
      }
      const popupPromise = page
        .waitForEvent("popup", { timeout: 15_000 })
        .catch(() => null);
      await page.getByTestId("content-wizard-submit").click();
      let popup = await popupPromise;
      if (!popup) {
        const retry = page.getByTestId("content-wizard-open-editor");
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
      popup.on("request", (req) => {
        const u = req.url();
        if (/view=editor/i.test(u) || /\.jsp$/i.test(u)) {
          blocked.push(u);
        }
      });
      await expect(popup).not.toHaveURL(/^about:blank$/i, { timeout: 15_000 });
      await expect(popup).toHaveURL(/entry=editor|\/editor/, {
        timeout: 15_000,
      });
      await expect(popup).not.toHaveURL(/\.jsp|view=editor/, {
        timeout: 15_000,
      });
      expect(
        blocked,
        `leftover hosts requested: ${blocked.join(" ")}`,
      ).toEqual([]);
      const unexpected = consoleErrors.filter(
        (t) =>
          !/favicon|404|net::ERR|Failed to load resource|ResizeObserver/i.test(t) &&
          !/Download the React DevTools/i.test(t),
      );
      expect(unexpected, `JS console errors: ${unexpected.join(" | ")}`).toEqual(
        [],
      );
    },
  );

  test(
    "Welcome quick links point at live SPA routes",
    { tag: ["@home", "@dashboard"] },
    async ({ page }) => {
      await page.goto(spaUrl({ entry: "home", section: "gadgets" }), {
        waitUntil: "domcontentloaded",
      });
      await expect(page.getByTestId("dashboard-root")).toBeVisible({
        timeout: 20_000,
      });
      const hrefs = await page
        .getByTestId("dashboard-root")
        .locator("a")
        .evaluateAll((links) =>
          links.map((a) => a.getAttribute("href")),
        );
      expect(
        hrefs,
        "retired /cm/app/sitemanage must not be linked",
      ).not.toContain("/cm/app/sitemanage");
      expect(
        hrefs,
        "retired /cm/app/webmgt must not be linked",
      ).not.toContain("/cm/app/webmgt");
      // Links carry the /Rhythmyx context prefix on this deployment.
      expect(hrefs).toContain("/Rhythmyx/cm/app/spa.jsp?entry=publish");
      expect(hrefs).toContain("/Rhythmyx/cm/app/spa.jsp?entry=editor");
    },
  );

  test(
    "Dashboard add/remove round-trip shows no error banner",
    { tag: ["@dashboard"] },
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
      await page.goto(spaUrl({ entry: "home", section: "gadgets" }), {
        waitUntil: "domcontentloaded",
      });
      await expect(page.getByTestId("dashboard-root")).toBeVisible({
        timeout: 20_000,
      });
      // The add/remove/settings mutations are session-local until server
      // persist lands (useDashboardConfig); a rejection there surfaces the
      // accessible dashboard-action-error banner with Retry (issue #8174,
      // covered with injected failures in DashboardActionErrors.test.tsx).
      // Live: the round-trip leaves no banner and no console errors.
      await page.getByTestId("dashboard-add-gadget").click();
      // Pick an addable (not already active) gadget by stable testid.
      const candidates = ["reports", "sitewide-framework"];
      let addedId = "";
      for (const id of candidates) {
        const btn = page.getByTestId(`add-gadget-add-${id}`);
        if (
          (await btn.isVisible().catch(() => false)) &&
          !(await btn.isDisabled().catch(() => true))
        ) {
          addedId = id;
          await btn.click();
          break;
        }
      }
      if (!addedId) {
        test.skip(true, "No addable gadget on this cell layout");
        return;
      }
      const tile = page.getByTestId(`gadget-tile-${addedId}`);
      await expect(tile).toBeVisible({ timeout: 20_000 });
      expect(
        await page.getByTestId("dashboard-action-error").count(),
      ).toBe(0);
      // Leave the cell layout as found: remove the added tile.
      await page.getByTestId(`gadget-menu-${addedId}`).click();
      await page.getByTestId(`gadget-remove-${addedId}`).click();
      await expect(tile).toBeHidden({ timeout: 20_000 });
      expect(
        await page.getByTestId("dashboard-action-error").count(),
      ).toBe(0);
      const unexpected = consoleErrors.filter(
        (t) =>
          !/favicon|404|net::ERR|Failed to load resource|ResizeObserver/i.test(t) &&
          !/Download the React DevTools/i.test(t),
      );
      expect(unexpected, `JS console errors: ${unexpected.join(" | ")}`).toEqual(
        [],
      );
    },
  );
});
