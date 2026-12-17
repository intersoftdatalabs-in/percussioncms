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
 * Legacy WebUI retirement (#8344, child of #4530).
 *
 * The uncompilable AdminAuthentication.jsp, the eleven Dojo ui/content
 * dialogs (except the still-shipped MetaDataTable.jsp), the AA
 * UserStatus/aboutaahelp fragments, and PercProcessMonitor.jsp are
 * deleted; their bookmark URLs 301 to native SPA routes via
 * PSRetiredJspRedirectServlet + PSWebUiSpaFallbackFilter. The
 * unvalidated view=popup redirect branch in cm/app/index.jsp is closed.
 *
 * Surface-filtered:
 *   npm run test:surface -- --path tests/legacy-webui-retirement-redirect.spec.js
 *
 * Mapping pinned here (final client path routes, PR-9 BrowserRouter):
 *   ui/admin/AdminAuthentication.jsp        -> /cm/app/admin
 *   ui/content/{ContentBrowserDialog,CreateItem,snippetpicker}.jsp
 *                                            -> /cm/app/explorer
 *   cm/app/popups/PercProcessMonitor.jsp     -> /cm/app/home (gadgets)
 *   ui/activeassembly/UserStatus.jsp         -> /cm/app/assembly
 *   ui/activeassembly/help/aboutaahelp.jsp   -> /cm/app/assembly
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function tid(id) {
  return `[data-testid="${id}"]`;
}

function attachConsoleGate(page) {
  const errors = [];
  page.on("pageerror", (err) => {
    errors.push(String((err && err.message) || err));
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      errors.push(msg.text());
    }
  });
  return errors;
}

test.describe("Legacy WebUI retirement redirects (#8344)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  const cases = [
    {
      label: "AdminAuthentication",
      rel: "ui/admin/AdminAuthentication.jsp",
      route: "admin",
      shell: "perc-admin-shell",
    },
    {
      label: "ContentBrowserDialog",
      rel: "ui/content/ContentBrowserDialog.jsp",
      route: "explorer",
      shell: "content-explorer-shell",
    },
    {
      label: "CreateItem",
      rel: "ui/content/CreateItem.jsp",
      route: "explorer",
      shell: "content-explorer-shell",
    },
    {
      label: "snippetpicker",
      rel: "ui/content/snippetpicker.jsp",
      route: "explorer",
      shell: "content-explorer-shell",
    },
    {
      label: "PercProcessMonitor (app tree)",
      rel: "cm/app/popups/PercProcessMonitor.jsp",
      route: "home",
      shell: "home-shell",
      screenshot: "live-proof-8344-process-monitor-home",
    },
    {
      label: "PercProcessMonitor (pages tree)",
      rel: "cm/pages/app/popups/PercProcessMonitor.jsp",
      route: "home",
      shell: "home-shell",
    },
    {
      // AssemblyRoute is chrome-less (mounted outside AppLayout): no topnav.
      label: "AA UserStatus",
      rel: "ui/activeassembly/UserStatus.jsp",
      route: "assembly",
      shell: "assembly-host",
      skipNav: true,
    },
    {
      label: "AA aboutaahelp",
      rel: "ui/activeassembly/help/aboutaahelp.jsp",
      route: "assembly",
      shell: "assembly-host",
      skipNav: true,
    },
  ];

  for (const { label, rel, route, shell, skipNav, screenshot } of cases) {
    test(`${label} bookmark lands on SPA /cm/app/${route} @smoke @ui`, async ({
      page,
    }) => {
      const consoleErrors = attachConsoleGate(page);
      const url = `${BASE_URL}/Rhythmyx/${rel}?_=${Date.now()}`;
      await page.goto(url, { waitUntil: "domcontentloaded" });

      if (!skipNav) {
        await expect(page.locator(tid("perc-spa-topnav"))).toBeVisible({
          timeout: 30_000,
        });
      }
      await expect(page.locator(tid(shell))).toBeVisible({ timeout: 30_000 });
      // Server 301 (?view=) -> spa.jsp?entry= -> PR-9 client path route.
      expect(page.url()).toContain(`/cm/app/${route}`);
      expect(page.url()).not.toContain(".jsp");
      if (screenshot) {
        // C5 live proof: retired Process Monitor bookmark on SPA Home.
        await page.screenshot({
          path: `test-results/${screenshot}.png`,
        });
      }
      expect(consoleErrors).toEqual([]);
    });
  }

  test("view=popup branch is closed (no raw popuppage reflection) @smoke @ui", async ({
    page,
  }) => {
    const consoleErrors = attachConsoleGate(page);
    await page.goto(
      `${BASE_URL}/Rhythmyx/cm/app/?view=popup&popuppage=evil.jsp&_=${Date.now()}`,
      { waitUntil: "domcontentloaded" },
    );
    await expect(page.locator(tid("perc-spa-topnav"))).toBeVisible({
      timeout: 30_000,
    });
    // The removed branch reflected popuppage into /cm/app/popups/<value>;
    // the closed dispatcher must never produce that Location.
    expect(page.url()).not.toContain("/popups/");
    expect(page.url()).not.toContain("evil.jsp");
    expect(consoleErrors).toEqual([]);
  });
});
