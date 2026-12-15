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
 * Explorer bridge bookmark retirement (#8173, child of #4530).
 *
 * <p>Proves every retired residual <code>*Modern.jsp</code> pilot bookmark
 * (plus the #8075 folderSecurity pilot) 301s to the Explorer SPA shell via
 * <code>PSRetiredExplorerBridgeRedirect</code>
 * (<code>?view=explorer</code> → <code>spa.jsp?entry=explorer</code>)
 * instead of 404ing, and that the landing shell is console-clean with no
 * legacy Finder chrome. Mirrors the
 * <code>architecture-legacy-redirect.spec.js</code> bookmark pattern.</p>
 *
 * <p>Run from <code>modules/perc-qa-automation/frontend</code>:</p>
 * <pre>
 *   npm test -- tests/explorer-bridge-redirect.spec.js
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  attachConsoleCleanGate,
} = require("./helpers/architecture-legacy-redirect");

/** All 13 retired Explorer bridge bookmarks (app + pages mirrors). */
const RETIRED_BOOKMARKS = [
  "cm/app/actionMenuModern.jsp",
  "cm/app/assetPickerModern.jsp",
  "cm/app/folderPickerModern.jsp",
  "cm/app/folderSecurityModern.jsp",
  "cm/app/pagePickerModern.jsp",
  "cm/app/searchModern.jsp",
  "cm/app/us7AdvancedModern.jsp",
  "cm/pages/app/actionMenuModern.jsp",
  "cm/pages/app/folderPickerModern.jsp",
  "cm/pages/app/folderSecurityModern.jsp",
  "cm/pages/app/pagePickerModern.jsp",
  "cm/pages/app/searchModern.jsp",
  "cm/pages/app/us7AdvancedModern.jsp",
];

test.describe("Explorer bridge bookmark retirement (#8173)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(180_000);
    await loginAsAdmin(page);
  });

  test(
    "every retired bridge bookmark lands on the Explorer SPA shell",
    { tag: ["@explorer", "@menus", "@smoke"] },
    async ({ page }) => {
      for (const rel of RETIRED_BOOKMARKS) {
        await page.goto(`${BASE_URL}/Rhythmyx/${rel}?_=${Date.now()}`, {
          waitUntil: "domcontentloaded",
        });
        await expect(
          page.locator('[data-testid="content-explorer-shell"]'),
          `${rel} must land on the Explorer SPA shell`,
        ).toBeVisible({ timeout: 30_000 });
        // 301 → ?view=explorer → spa.jsp?entry=explorer; the SPA router
        // then normalizes to the path URL /cm/app/explorer (PR-9).
        expect(
          page.url(),
          `${rel} must resolve to the explorer SPA entry`,
        ).toMatch(/entry=explorer|\/cm\/app\/explorer/);
        // No resurrected bridge host and no legacy Finder chrome.
        await expect(page.locator(".perc-mcol")).toHaveCount(0);
      }
    },
  );

  test(
    "retired searchModern.jsp bookmark is console-clean on the SPA shell",
    { tag: ["@explorer", "@search", "@smoke"] },
    async ({ page }) => {
      const consoleGate = attachConsoleCleanGate(page);
      await page.goto(
        `${BASE_URL}/Rhythmyx/cm/app/searchModern.jsp?_=${Date.now()}`,
        { waitUntil: "domcontentloaded" },
      );
      await expect(
        page.locator('[data-testid="content-explorer-shell"]'),
      ).toBeVisible({ timeout: 30_000 });
      expect(page.url()).toMatch(/entry=explorer|\/cm\/app\/explorer/);
      expect(consoleGate.pageErrors, "page errors").toEqual([]);
      expect(consoleGate.consoleErrors, "console errors").toEqual([]);
    },
  );
});
