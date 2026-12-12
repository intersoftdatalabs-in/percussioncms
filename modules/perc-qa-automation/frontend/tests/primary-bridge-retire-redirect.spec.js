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
 * Primary mount-bridge retirement (#8074).
 *
 * The six primary PercModernUI.mount JSP bridges (admin, editTemplate,
 * users, webmgt, publish, dashboard) are retired: the hosts are no longer
 * shipped and their bookmark URLs 301 to native SPA routes via
 * PSRetiredJspRedirectServlet + PSWebUiSpaFallbackFilter.
 *
 * Surface-filtered:
 *   npm run test:surface -- --path tests/primary-bridge-retire-redirect.spec.js
 *
 * Mapping pinned here (final client path routes, PR-9 BrowserRouter):
 *   admin.jsp / editTemplate.jsp -> /cm/app/design
 *   publish.jsp                  -> /cm/app/publish
 *   dashboard.jsp                -> /cm/app/home (gadgets section)
 *   users.jsp                    -> /cm/app/admin (users tab)
 *   webmgt.jsp                   -> /cm/app/editor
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

test.describe("Primary mount-bridge retirement (#8074)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  const cases = [
    {
      file: "admin.jsp",
      route: "design",
      shell: "perc-design-shell",
    },
    {
      file: "editTemplate.jsp",
      route: "design",
      shell: "perc-design-shell",
    },
    {
      file: "publish.jsp",
      route: "publish",
      shell: "publishing-shell",
    },
    {
      file: "dashboard.jsp",
      route: "home",
      shell: "home-shell",
    },
    {
      file: "users.jsp",
      route: "admin",
      shell: "perc-admin-shell",
    },
    {
      // The Editor host is a full-screen shell without the product topnav.
      file: "webmgt.jsp",
      route: "editor",
      shell: "editor-host",
      skipNav: true,
    },
  ];

  for (const { file, route, shell, skipNav } of cases) {
    test(`${file} bookmark lands on SPA /cm/app/${route} @smoke @ui`, async ({
      page,
    }) => {
      const consoleErrors = attachConsoleGate(page);
      const url = `${BASE_URL}/Rhythmyx/cm/app/${file}?_=${Date.now()}`;
      await page.goto(url, { waitUntil: "domcontentloaded" });

      if (!skipNav) {
        await expect(page.locator(tid("perc-spa-topnav"))).toBeVisible({
          timeout: 30_000,
        });
      }
      if (shell) {
        await expect(page.locator(tid(shell))).toBeVisible({
          timeout: 30_000,
        });
      }
      // Server 301 (?view=) -> spa.jsp?entry= -> PR-9 client path route.
      expect(page.url()).toContain(`/cm/app/${route}`);
      if (file === "dashboard.jsp") {
        // C5 live proof: retired dashboard bookmark on SPA Home gadgets.
        await page.screenshot({ path: "test-results/live-proof-8074-dashboard-home.png" });
      }
      expect(consoleErrors).toEqual([]);
    });
  }

  test("retired ?view= aliases route to SPA path routes @smoke @ui", async ({
    page,
  }) => {
    const consoleErrors = attachConsoleGate(page);
    const aliases = {
      dashboard: "home",
      users: "admin",
      webmgt: "editor",
      editTemplate: "design",
    };
    for (const [view, route] of Object.entries(aliases)) {
      const url = `${BASE_URL}/Rhythmyx/cm/app/?view=${view}&_=${Date.now()}`;
      await page.goto(url, { waitUntil: "domcontentloaded" });
      if (route === "editor") {
        await expect(page.locator(tid("editor-host"))).toBeVisible({
          timeout: 30_000,
        });
      } else {
        await expect(page.locator(tid("perc-spa-topnav"))).toBeVisible({
          timeout: 30_000,
        });
      }
      expect(page.url()).toContain(`/cm/app/${route}`);
    }
    expect(consoleErrors).toEqual([]);
  });

  test("retired ?view=editTemplate preserves the template selection @smoke @ui", async ({
    page,
  }) => {
    // #8074 fix: legacy template-editor bookmarks embed the selection in the
    // memento JSON (PercNavigationManager.buildParams). The dispatcher must
    // translate it to ?entry=design&templateId= so the SPA opens the
    // template instead of an unselected library.
    const consoleErrors = attachConsoleGate(page);
    const memento = encodeURIComponent(
      JSON.stringify({
        templateName: "Base",
        templateId: 551,
        pageId: 701,
        view: "catalog",
        tabId: "perc-tab-layout",
      }),
    );
    await page.goto(
      `${BASE_URL}/Rhythmyx/cm/app/?view=editTemplate&memento=${memento}&_=${Date.now()}`,
      { waitUntil: "domcontentloaded" },
    );
    await expect(page.locator(tid("perc-spa-topnav"))).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.locator(tid("perc-design-shell"))).toBeVisible({
      timeout: 30_000,
    });
    // pageId/view are legacy-catalog concepts with no SPA equivalent —
    // only the template selection survives the bridge.
    expect(page.url()).toContain("/cm/app/design");
    expect(page.url()).toContain("templateId=551");
    expect(page.url()).not.toContain("pageId=");
    expect(consoleErrors).toEqual([]);
  });
});
