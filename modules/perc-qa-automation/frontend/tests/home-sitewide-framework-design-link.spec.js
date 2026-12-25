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
 * Sitewide Framework dashboard gadget opens the canonical SPA Design route
 * (Spec 998 T022, #9125).
 *
 * <p>The gadget's **Open Design** link used to point at the legacy query URL
 * {@code /cm/app/?view=design}. It must now link the canonical
 * {@code /cm/app/design} path route and land on the Design SPA shell without
 * requesting the legacy query form.</p>
 *
 * <p>Surface-filtered (QA mode after {@code perc-devctl qa-up}):</p>
 *
 * <pre>
 *   TEST_CMS_URL=http://127.0.0.1:&lt;port&gt; \
 *     ADMIN_USERNAME=Admin ADMIN_PASSWORD=&lt;from-qa-up&gt; \
 *     npm run test:surface -- --path tests/home-sitewide-framework-design-link.spec.js
 * </pre>
 *
 * <p>Tags: {@code @home} {@code @dashboard} {@code @design}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  TEST_IDS,
  filterConsoleNoise,
} = require("./helpers/design-spa-surface");
const { proofScreenshot } = require("./helpers/proof-shot");

function spaUrl(params) {
  const q = new URLSearchParams({ ...params, _: String(Date.now()) });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

test.describe("Sitewide Framework gadget -> canonical Design SPA route (#9125)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "Open Design links /cm/app/design and lands on the Design shell without view=design",
    { tag: ["@home", "@dashboard", "@design"] },
    async ({ page }) => {
      const consoleErrors = [];
      const legacyRequests = [];
      page.on("pageerror", (err) => {
        consoleErrors.push(String(err && err.message ? err.message : err));
      });
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });
      page.on("request", (req) => {
        if (/[?&]view=design(?:&|$)/i.test(req.url())) {
          legacyRequests.push(req.url());
        }
      });

      await page.goto(spaUrl({ entry: "home", section: "gadgets" }), {
        waitUntil: "domcontentloaded",
      });
      await expect(page.getByTestId("dashboard-root")).toBeVisible({
        timeout: 30_000,
      });

      // Sitewide Framework is an addable gadget, not in the default layout.
      let addedGadget = false;
      const tile = page.getByTestId("gadget-tile-sitewide-framework");
      try {
        if (!(await tile.isVisible().catch(() => false))) {
          await page.getByTestId("dashboard-add-gadget").click();
          const addBtn = page.getByTestId("add-gadget-add-sitewide-framework");
          await expect(addBtn).toBeVisible({ timeout: 20_000 });
          if (await addBtn.isDisabled().catch(() => true)) {
            test.skip(
              true,
              "Sitewide Framework gadget is not addable on this cell",
            );
            return;
          }
          await addBtn.click();
          addedGadget = true;
        }
        await expect(tile).toBeVisible({ timeout: 20_000 });

        const link = page.getByTestId("sitewide-open-design");
        await expect(link).toBeVisible({ timeout: 30_000 });
        const href = await link.getAttribute("href");
        expect(
          href,
          "Open Design must target the canonical SPA Design path route",
        ).toMatch(/^(\/Rhythmyx)?\/cm\/app\/design$/);
        expect(href).not.toContain("view=design");
        expect(href).not.toContain("spa.jsp");
        await proofScreenshot(tile, "issue-9125-dashboard-design-link.png");

        await link.click();
        await expect(page).toHaveURL(/\/cm\/app\/design(?:[?#]|$)/, {
          timeout: 30_000,
        });
        await expect(page.getByTestId(TEST_IDS.shell)).toBeVisible({
          timeout: 30_000,
        });
        await proofScreenshot(page, "issue-9125-design-route.png");
        expect(
          legacyRequests,
          `legacy view=design requested: ${legacyRequests.join(" | ")}`,
        ).toEqual([]);
        expect(
          filterConsoleNoise(consoleErrors),
          `JS console errors: ${consoleErrors.join(" | ")}`,
        ).toEqual([]);
      } finally {
        // Leave the cell layout as found (session-local dashboard prefs).
        if (addedGadget) {
          await page.goto(spaUrl({ entry: "home", section: "gadgets" }), {
            waitUntil: "domcontentloaded",
          });
          await expect(page.getByTestId("dashboard-root")).toBeVisible({
            timeout: 30_000,
          });
          await page.getByTestId("gadget-menu-sitewide-framework").click();
          await page.getByTestId("gadget-remove-sitewide-framework").click();
          await expect(tile).toBeHidden({ timeout: 20_000 });
        }
      }
    },
  );
});
