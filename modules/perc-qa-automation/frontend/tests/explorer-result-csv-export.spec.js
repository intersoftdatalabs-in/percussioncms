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
 * Explorer Search Results & View Results CSV export (#9667 / parent #4530).
 *
 * <p>The result routes are fulfilled from the spec while the SPA shell,
 * login, and Explorer catalog stay on the live QA cell. Both downloads must
 * trigger from the loaded rows and produce formula-safe RFC 4180 CSV with
 * the shared detail-list headers.</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-result-csv-export.spec.js}</p>
 */

const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  TEST_IDS,
  explorerSpaUrl,
  openViewMenu,
} = require("./helpers/explorer-shell-chrome");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

const RESULT_ROWS = [
  {
    id: "c-1",
    title: "=SUM(A1:A2)",
    name: "Formula Page",
    folderPath: "/Sites/Demo",
    type: "page",
  },
  {
    id: "a-2",
    title: '+2+3',
    name: '+2+3',
    folderPath: "/Sites/Demo",
    type: "page",
  },
  {
    id: "b-3",
    title: '-2+3',
    name: '-2+3',
    folderPath: "/Sites/Demo",
    type: "page",
  },
  {
    id: "d-4",
    title: "@SUM(A1:A2)",
    name: "@SUM(A1:A2)",
    folderPath: "/Sites/Demo",
    type: "page",
  },
  {
    id: "e-5",
    title: 'Comma, "Quoted"',
    name: 'Comma, "Quoted"',
    folderPath: '/Sites/Demo, "Quoted"',
    type: "page",
  },
];

const EXPECTED_CSV =
  "Title,Name,Type,Folder\n" +
  "'=SUM(A1:A2),Formula Page,page,/Sites/Demo\n" +
  "'+2+3,'+2+3,page,/Sites/Demo\n" +
  "'-2+3,'-2+3,page,/Sites/Demo\n" +
  "'@SUM(A1:A2),'@SUM(A1:A2),page,/Sites/Demo\n" +
  '"Comma, ""Quoted""","Comma, ""Quoted""",page,"/Sites/Demo, ""Quoted"""\n';

/**
 * @param {import('@playwright/test').Page} page
 * @param {string} testId
 * @returns {Promise<{ name: string, body: string }>}
 */
async function downloadCsv(page, testId) {
  const downloadEvent = page.waitForEvent("download");
  await page.getByTestId(testId).click();
  const download = await downloadEvent;
  const path = await download.path();
  expect(path).toBeTruthy();
  return {
    name: download.suggestedFilename(),
    body: fs.readFileSync(path, "utf8").replace(/\r\n/g, "\n"),
  };
}

test.describe("Explorer result CSV export (#9667)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "Search results download a formula-safe CSV with loaded rows",
    { tag: ["@explorer", "@explorer-result-csv-export"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      await page.route(
        "**/services/searchmanagement/search/get/extendedresults**",
        async (route) => {
          if (route.request().method() !== "POST") {
            await route.continue();
            return;
          }
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              PagedItemPropertiesList: {
                childrenInPage: RESULT_ROWS,
                childrenCount: RESULT_ROWS.length,
                startIndex: 1,
              },
            }),
          });
        },
      );

      await page.goto(explorerSpaUrl(BASE_URL));
      await expect(page.getByTestId(TEST_IDS.shell)).toBeVisible({
        timeout: 20_000,
      });
      await openViewMenu(page);
      await page.getByTestId(TEST_IDS.toggleSearch).click();
      await expect(page.getByTestId("search-panel")).toBeVisible({
        timeout: 10_000,
      });

      await page.getByTestId("search-panel-input").fill("demo");
      await page.getByTestId("search-panel-submit").click();
      await expect(page.getByTestId("search-panel-results")).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId("search-panel-export-csv")).toBeEnabled();

      const { name, body } = await downloadCsv(page, "search-panel-export-csv");
      expect(name).toBe("explorer-search-results.csv");
      expect(body).toBe(EXPECTED_CSV);
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
      await page.screenshot({
        path: path.join(
          __dirname,
          "..",
          "test-results",
          "live-proof-9667-search-export.png",
        ),
      });
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "View results download a formula-safe CSV with loaded rows",
    { tag: ["@explorer", "@explorer-result-csv-export"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      await page.route("**/services/views/*/execute", async (route) => {
        if (route.request().method() !== "POST") {
          await route.continue();
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            children: RESULT_ROWS,
            totalCount: RESULT_ROWS.length,
            startIndex: 1,
            viewName: "Inbox",
          }),
        });
      });

      await page.goto(explorerSpaUrl(BASE_URL));
      await expect(page.getByTestId(TEST_IDS.shell)).toBeVisible({
        timeout: 20_000,
      });
      for (const cat of [1, 2, 3, 4]) {
        const group = page.getByTestId(`explorer-views-group-${cat}`);
        const row = page.getByTestId(`explorer-views-group-${cat}-row`);
        if ((await group.count()) === 0) continue;
        const expanded = await row.getAttribute("aria-expanded");
        if (expanded !== "true") {
          await row.click();
        }
      }
      const leaf = page.getByTestId("explorer-views-leaf-Inbox");
      await expect(leaf).toBeVisible({ timeout: 20_000 });
      await leaf.click();
      await expect(page.getByTestId("explorer-view-results-list")).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.getByTestId("explorer-view-results-export-csv"),
      ).toBeEnabled();

      const { name, body } = await downloadCsv(
        page,
        "explorer-view-results-export-csv",
      );
      expect(name).toBe("explorer-view-results.csv");
      expect(body).toBe(EXPECTED_CSV);
      // Changed surface only: the sibling Views tree carries a pre-existing
      // shell-wide aria-required-children violation unrelated to #9667.
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="explorer-view-results"]',
      });
      await page.screenshot({
        path: path.join(
          __dirname,
          "..",
          "test-results",
          "live-proof-9667-view-export.png",
        ),
      });
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );
});
