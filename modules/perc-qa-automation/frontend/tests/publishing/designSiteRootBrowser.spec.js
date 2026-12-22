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
 * PublishingShell Design — SiteRootBrowser folder navigation (#8772, parent #4530).
 *
 * The site-root/path browser (SiteRootBrowser.tsx) lives inside the
 * location-scheme editor (ContextsPanel): "Show site root / path browser"
 * mounts it at //Sites and folder children come from the pathmanagement
 * folder API. These cases mock that one GET so navigation, selection,
 * empty, and error states are deterministic on any H2 cell; the shell,
 * editor, and browser chrome are the real cell UI.
 *
 * Surface-filtered only — not full suite:
 *   cd modules/perc-qa-automation/frontend
 *   npm run test:surface -- --path tests/publishing/designSiteRootBrowser.spec.js
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 *
 * @tag publishing-design
 * @tag site-root-browser
 */

const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("../helpers/auth");

const DESIGN_URL = `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=publish&section=design`;

/** Folder tree served by the mocked pathmanagement folder GET (keyed by path substring). */
const FOLDER_TREE = [
  {
    match: "BrokenDir",
    status: 500,
    body: { message: "folder backend unavailable" },
  },
  {
    match: "EmptyDir",
    status: 200,
    body: [],
  },
  {
    match: "DemoSite",
    status: 200,
    body: [
      { name: "Home", path: "//Sites/DemoSite/Home", folder: true },
      { name: "index", path: "//Sites/DemoSite/index", type: "file" },
    ],
  },
  {
    match: "Sites",
    status: 200,
    body: [
      { name: "DemoSite", path: "//Sites/DemoSite", folder: true },
      { name: "EmptyDir", path: "//Sites/EmptyDir", folder: true },
      { name: "BrokenDir", path: "//Sites/BrokenDir", folder: true },
      { name: "readme", path: "//Sites/readme", type: "file" },
    ],
  },
];

/**
 * Mock the folder-children GET ({@code /services/pathmanagement/path/folder<path>})
 * so the browser walk is independent of seeded cell content.
 *
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<void>}
 */
async function mockFolderChildren(page) {
  await page.route("**/pathmanagement/path/folder**", async (route) => {
    const url = decodeURIComponent(route.request().url());
    const hit = FOLDER_TREE.find((entry) => url.includes(entry.match));
    const fallback = FOLDER_TREE[FOLDER_TREE.length - 1];
    const entry = hit || fallback;
    return route.fulfill({
      status: entry.status,
      contentType: "application/json",
      body: JSON.stringify(entry.body),
    });
  });
}

/**
 * Open Publish → Design → Contexts → Add location scheme → site-root browser.
 *
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<void>}
 */
async function openSiteRootBrowser(page) {
  await page.goto(DESIGN_URL, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("publishing-shell")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("publish-section-design")).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("tab", { name: /Contexts/i }).click();
  await page.getByTestId("design-add-location-scheme").click();
  await expect(page.getByTestId("scheme-editor")).toBeVisible({
    timeout: 20_000,
  });
  await page
    .getByRole("button", { name: /site root \/ path browser/i })
    .click();
  await expect(page.getByTestId("site-root-browser")).toBeVisible({
    timeout: 20_000,
  });
}

/**
 * Current browse path shown by the browser toolbar ({@code <code>} element).
 *
 * @param {import('@playwright/test').Page} page
 * @returns {import('@playwright/test').Locator}
 */
function browserPath(page) {
  return page.getByTestId("site-root-browser").locator("code").first();
}

/**
 * Scheme parameter value input the browser selection writes into
 * (placeholder "value" in the legacy-schemes parameter toolbar).
 *
 * @param {import('@playwright/test').Page} page
 * @returns {import('@playwright/test').Locator}
 */
function paramValueInput(page) {
  return page.locator('input[placeholder="value"]');
}

test.describe("Publishing Design SiteRootBrowser @publishing-design @site-root-browser", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test("navigates folders, selects file and folder paths, and goes Up", async ({
    page,
  }) => {
    const jsErrors = [];
    page.on("pageerror", (err) => jsErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        if (text.includes("Failed to load resource")) {
          return;
        }
        jsErrors.push(text);
      }
    });

    await mockFolderChildren(page);
    await openSiteRootBrowser(page);

    // Root listing at //Sites with every mocked child rendered as a button.
    await expect(browserPath(page)).toContainText("//Sites");
    await expect(
      page.getByTestId("site-root-browser").getByRole("button", {
        name: /DemoSite/,
      }),
    ).toBeVisible({ timeout: 20_000 });

    // Folder click navigates into the folder and selects its path.
    await page
      .getByTestId("site-root-browser")
      .getByRole("button", { name: /DemoSite/ })
      .click();
    await expect(browserPath(page)).toContainText("//Sites/DemoSite");
    await expect(paramValueInput(page)).toHaveValue("//Sites/DemoSite", {
      timeout: 10_000,
    });
    await expect(
      page.getByTestId("site-root-browser").getByRole("button", {
        name: /Home/,
      }),
    ).toBeVisible({ timeout: 20_000 });

    // "Use this path" re-selects the currently browsed path.
    await page
      .getByTestId("site-root-browser")
      .getByRole("button", { name: /^Use this path$/ })
      .click();
    await expect(paramValueInput(page)).toHaveValue("//Sites/DemoSite");

    // File click selects the file path without navigating away.
    await page
      .getByTestId("site-root-browser")
      .getByRole("button", { name: /index/ })
      .click();
    await expect(paramValueInput(page)).toHaveValue("//Sites/DemoSite/index");
    await expect(browserPath(page)).toContainText("//Sites/DemoSite");

    // Up returns to the parent folder.
    await page
      .getByTestId("site-root-browser")
      .getByRole("button", { name: /^Up$/ })
      .click();
    await expect(browserPath(page)).toContainText("//Sites");
    await expect(
      page.getByTestId("site-root-browser").getByRole("button", {
        name: /DemoSite/,
      }),
    ).toBeVisible({ timeout: 20_000 });

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "..",
        "test-results",
        "live-proof-8772-site-root-browser.png",
      ),
    });
    expect(jsErrors, `console/page errors: ${jsErrors.join("\n")}`).toEqual(
      [],
    );
  });

  test("shows the empty-folder state for a folder with no children", async ({
    page,
  }) => {
    await mockFolderChildren(page);
    await openSiteRootBrowser(page);

    await page
      .getByTestId("site-root-browser")
      .getByRole("button", { name: /EmptyDir/ })
      .click();

    await expect(browserPath(page)).toContainText("//Sites/EmptyDir");
    await expect(page.getByTestId("site-root-browser")).toContainText(
      "Empty folder or path not found.",
      { timeout: 20_000 },
    );
  });

  test("shows an alert when the folder request fails", async ({ page }) => {
    await mockFolderChildren(page);
    await openSiteRootBrowser(page);

    await page
      .getByTestId("site-root-browser")
      .getByRole("button", { name: /BrokenDir/ })
      .click();

    const alert = page.getByTestId("site-root-browser").getByRole("alert");
    await expect(alert).toBeVisible({ timeout: 20_000 });
    await expect(alert).not.toBeEmpty();
    await expect(browserPath(page)).toContainText("//Sites/BrokenDir");
  });
});
