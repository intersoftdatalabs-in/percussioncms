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
 * Explorer Search Results & View Results sort / page-size + Select all /
 * Clear selection (#9713 / parent #4530).
 *
 * <p>Search and view execute routes are fulfilled from the spec while the
 * SPA shell, login, and Views catalog stay on the live QA cell. Both
 * surfaces must send the chosen sort column/direction and page size on
 * the request, reset to page 1 when the criteria change, and offer one
 * click Select all / Clear selection over the visible rows.</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-result-sort-select.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  TEST_IDS,
  explorerSpaUrl,
  openViewMenu,
} = require("./helpers/explorer-shell-chrome");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const { proofScreenshot } = require("./helpers/proof-shot");

const SORT_ROWS = [
  {
    id: "c-1",
    name: "Alpha Page",
    title: "Alpha Page",
    folderPath: "/Sites/Demo",
    type: "page",
  },
  {
    id: "a-2",
    name: "Beta Asset",
    title: "Beta Asset",
    folderPath: "/Sites/Demo",
    type: "percAsset",
  },
  {
    id: "b-3",
    name: "Gamma Page",
    title: "Gamma Page",
    folderPath: "/Sites/Demo",
    type: "page",
  },
];

function collectPageErrors(page) {
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  return pageErrors;
}

test.describe("Explorer result sort, page size and select all (#9713)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsAdmin(page);
    // Selecting two or more result rows makes the shell look up workflow
    // transitions by row id; these synthetic fixture ids are not real
    // content ids, so answer the lookup locally instead of letting the
    // server reject them (keeps server.log free of unrelated ERRORs).
    await page.route(
      "**/itemmanagement/workflow/getTransitions/**",
      async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ItemStateTransition: { itemId: "", transitionTriggers: [] },
          }),
        });
      },
    );
  });

  test(
    "Search results apply sort/direction/page size from page 1 and toggle Select all",
    { tag: ["@explorer", "@explorer-result-sort-select"] },
    async ({ page }) => {
      const pageErrors = collectPageErrors(page);
      const searchBodies = [];
      await page.route(
        "**/services/searchmanagement/search/get/extendedresults**",
        async (route) => {
          if (route.request().method() !== "POST") {
            await route.continue();
            return;
          }
          let body = {};
          try {
            const raw = route.request().postDataJSON();
            body = raw && raw.SearchCriteria ? raw.SearchCriteria : raw || {};
          } catch {
            body = {};
          }
          searchBodies.push(body);
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              PagedItemPropertiesList: {
                childrenInPage: SORT_ROWS,
                childrenCount: 60,
                startIndex: body.startIndex || 1,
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
      expect(searchBodies[0].startIndex).toBe(1);
      expect(searchBodies[0].maxResults).toBe(25);
      expect(searchBodies[0].sortColumn).toBeUndefined();

      // Turn to page 2 so the sort change proves the page-1 reset.
      await page.getByTestId("search-panel-next").click();
      await expect.poll(() => searchBodies.length).toBe(2);
      expect(searchBodies[1].startIndex).toBe(26);

      await page.getByTestId("search-panel-sort-column").selectOption("sys_title");
      await expect.poll(() => searchBodies.length).toBe(3);
      expect(searchBodies[2]).toMatchObject({
        query: "demo",
        startIndex: 1,
        maxResults: 25,
        sortColumn: "sys_title",
        sortOrder: "asc",
      });

      await page.getByTestId("search-panel-sort-order").selectOption("desc");
      await expect.poll(() => searchBodies.length).toBe(4);
      expect(searchBodies[3]).toMatchObject({
        startIndex: 1,
        sortColumn: "sys_title",
        sortOrder: "desc",
      });

      await page.getByTestId("search-panel-page-size").selectOption("50");
      await expect.poll(() => searchBodies.length).toBe(5);
      expect(searchBodies[4]).toMatchObject({
        query: "demo",
        startIndex: 1,
        maxResults: 50,
        sortColumn: "sys_title",
        sortOrder: "desc",
      });

      // Select all over the visible rows, then clear with one click.
      const rowChecks = page.locator(
        'input[data-testid^="search-panel-select-"]:not([data-testid="search-panel-select-all"])',
      );
      await expect(rowChecks).toHaveCount(SORT_ROWS.length);
      const selectAll = page.getByTestId("search-panel-select-all");
      await expect(selectAll).toHaveAttribute(
        "aria-label",
        "Select all items on this page",
      );
      await selectAll.click();
      for (const box of await rowChecks.all()) {
        await expect(box).toBeChecked();
      }
      await expect(page.getByTestId("search-panel-selection-status")).toHaveText(
        "3 items selected",
      );
      await expect(selectAll).toHaveAttribute(
        "aria-label",
        "Clear all items on this page",
      );
      await selectAll.click();
      for (const box of await rowChecks.all()) {
        await expect(box).not.toBeChecked();
      }
      await expect(page.getByTestId("search-panel-selection-status")).toHaveCount(0);

      // CSV export stays available after sorting and resizing.
      await expect(page.getByTestId("search-panel-export-csv")).toBeEnabled();
      const downloadPromise = page.waitForEvent("download");
      await page.getByTestId("search-panel-export-csv").click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toBe("explorer-search-results.csv");

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="search-panel"]',
      });
      await proofScreenshot(page, "live-proof-9713-search-sort-select.png");
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "View results apply sort/direction/page size from page 1 and toggle Select all",
    { tag: ["@explorer", "@explorer-result-sort-select"] },
    async ({ page }) => {
      const pageErrors = collectPageErrors(page);
      const viewBodies = [];
      await page.route("**/services/views/*/execute", async (route) => {
        if (route.request().method() !== "POST") {
          await route.continue();
          return;
        }
        let body = {};
        try {
          const raw = route.request().postDataJSON();
          body = raw && raw.ViewExecuteRequest ? raw.ViewExecuteRequest : raw || {};
        } catch {
          body = {};
        }
        viewBodies.push(body);
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            children: SORT_ROWS,
            totalCount: 60,
            startIndex: body.startIndex || 1,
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
      expect(viewBodies[0]).toMatchObject({ startIndex: 1, maxResults: 50 });
      expect(viewBodies[0].sortColumn).toBeUndefined();

      // Turn to page 2 so the sort change proves the page-1 reset.
      await page.getByTestId("explorer-view-results-next").click();
      await expect.poll(() => viewBodies.length).toBe(2);
      expect(viewBodies[1]).toMatchObject({ startIndex: 51, maxResults: 50 });

      await page
        .getByTestId("explorer-view-results-sort-column")
        .selectOption("sys_contenttypename");
      await expect.poll(() => viewBodies.length).toBe(3);
      expect(viewBodies[2]).toMatchObject({
        startIndex: 1,
        maxResults: 50,
        sortColumn: "sys_contenttypename",
        sortOrder: "asc",
      });

      await page.getByTestId("explorer-view-results-sort-order").selectOption("desc");
      await expect.poll(() => viewBodies.length).toBe(4);
      expect(viewBodies[3]).toMatchObject({
        startIndex: 1,
        sortColumn: "sys_contenttypename",
        sortOrder: "desc",
      });

      await page.getByTestId("explorer-view-results-page-size").selectOption("100");
      await expect.poll(() => viewBodies.length).toBe(5);
      expect(viewBodies[4]).toMatchObject({
        startIndex: 1,
        maxResults: 100,
        sortColumn: "sys_contenttypename",
        sortOrder: "desc",
      });

      // Paging continues at the chosen page size and sort.
      await page.getByTestId("explorer-view-results-next").click();
      await expect.poll(() => viewBodies.length).toBe(6);
      expect(viewBodies[5]).toMatchObject({
        startIndex: 101,
        maxResults: 100,
        sortColumn: "sys_contenttypename",
        sortOrder: "desc",
      });
      await expect(page.getByTestId("explorer-view-results")).toHaveAttribute(
        "data-start-index",
        "101",
      );

      // Select all over the visible rows, then clear with one click.
      const rowChecks = page.locator(
        'input[data-testid^="explorer-view-select-"]:not([data-testid="explorer-view-select-all"])',
      );
      await expect(rowChecks).toHaveCount(SORT_ROWS.length);
      const selectAll = page.getByTestId("explorer-view-select-all");
      await expect(selectAll).toHaveAttribute(
        "aria-label",
        "Select all items on this page",
      );
      await selectAll.click();
      for (const box of await rowChecks.all()) {
        await expect(box).toBeChecked();
      }
      await expect(
        page.getByTestId("explorer-view-selection-status"),
      ).toHaveText("3 items selected");
      await expect(selectAll).toHaveAttribute(
        "aria-label",
        "Clear all items on this page",
      );
      await selectAll.click();
      for (const box of await rowChecks.all()) {
        await expect(box).not.toBeChecked();
      }
      await expect(
        page.getByTestId("explorer-view-selection-status"),
      ).toHaveCount(0);

      await expect(
        page.getByTestId("explorer-view-results-export-csv"),
      ).toBeEnabled();
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="explorer-view-results"]',
      });
      await proofScreenshot(page, "live-proof-9713-view-sort-select.png");
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );
});
