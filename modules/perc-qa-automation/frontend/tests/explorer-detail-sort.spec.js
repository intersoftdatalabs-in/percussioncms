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
 * Explorer detail-list server-side sorting + in-folder quick filter
 * (#8111 / parent #4530; extends #5759).
 *
 * <p>Clicking a column header with a server sort key (Name, Title,
 * Type, Modified, Workflow) re-queries the paginated-folder endpoint
 * with {@code sortColumn}/{@code sortOrder} from page 1; the active
 * header carries {@code aria-sort}. The filter bar narrows the open
 * folder: the name box filters the loaded page client-side, the type /
 * category selects send server {@code type}/{@code category} params,
 * and Clear resets all three to page 1.</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-detail-sort.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { explorerSpaUrl } = require("./helpers/explorer-menu-bar");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

const ROWS = [
  {
    id: "c-3",
    name: "Cherry",
    path: "/Sites/Demo/Cherry",
    type: "percPage",
    category: "page",
    accessLevel: "WRITE",
    leaf: true,
  },
  {
    id: "a-1",
    name: "apple",
    path: "/Sites/Demo/apple",
    type: "percPage",
    category: "page",
    accessLevel: "WRITE",
    leaf: true,
  },
  {
    id: "b-2",
    name: "Banana",
    path: "/Sites/Demo/Banana",
    type: "percFileAsset",
    category: "asset",
    accessLevel: "WRITE",
    leaf: true,
  },
];

/**
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<{ listingUrls: () => string[] }>}
 */
async function installSortRoutes(page) {
  const urls = [];
  await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
    const url = route.request().url();
    urls.push(url);
    const query = url.split("?")[1] ?? "";
    const params = new URLSearchParams(query);
    let rows = [...ROWS];
    const sortColumn = params.get("sortColumn");
    const sortOrder = params.get("sortOrder");
    if (sortColumn === "sys_title") {
      rows.sort((a, b) =>
        String(a.name).localeCompare(String(b.name), undefined, {
          numeric: true,
          sensitivity: "base",
        }),
      );
      if (sortOrder === "desc") rows.reverse();
    }
    const type = params.get("type");
    if (type) rows = rows.filter((r) => r.type === type);
    const category = params.get("category");
    if (category) rows = rows.filter((r) => r.category === category);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        PagedItemList: {
          childrenInPage: rows,
          childrenCount: rows.length,
          startIndex: 0,
        },
      }),
    });
  });
  return { listingUrls: () => [...urls] };
}

async function openListing(page) {
  await page.goto(explorerSpaUrl(BASE_URL));
  await page.waitForLoadState("networkidle");
  await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="detail-row-c-3"]')).toBeVisible({
    timeout: 20_000,
  });
}

async function rowNames(page) {
  return page
    .locator('[data-testid="detail-list"] tbody tr[data-item-name]')
    .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-item-name") ?? ""));
}

test.describe("Explorer detail-list server sorting and quick filter", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "name header re-queries with sortColumn/sortOrder from page 1",
    {
      tag: ["@explorer", "@explorer-detail-sort"],
    },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const routes = await installSortRoutes(page);
      await openListing(page);

      await expect.poll(() => rowNames(page)).toEqual(["Cherry", "apple", "Banana"]);
      await expect(page.locator('[data-testid="detail-col-header-name"]')).toHaveAttribute(
        "aria-sort",
        "none",
      );

      await page.locator('[data-testid="detail-col-sort-name"]').click();
      await expect(page.locator('[data-testid="detail-col-header-name"]')).toHaveAttribute(
        "aria-sort",
        "ascending",
      );
      await expect.poll(() => rowNames(page)).toEqual(["apple", "Banana", "Cherry"]);
      const urls = routes.listingUrls();
      expect(urls.length).toBeGreaterThanOrEqual(2);
      const sorted = urls[urls.length - 1];
      expect(sorted).toContain("sortColumn=sys_title");
      expect(sorted).toContain("sortOrder=asc");
      expect(sorted).toContain("startIndex=0");

      await page.locator('[data-testid="detail-col-sort-name"]').click();
      await expect(page.locator('[data-testid="detail-col-header-name"]')).toHaveAttribute(
        "aria-sort",
        "descending",
      );
      await expect.poll(() => rowNames(page)).toEqual(["Cherry", "Banana", "apple"]);
      const urlsAfter = routes.listingUrls();
      const resorted = urlsAfter[urlsAfter.length - 1];
      expect(resorted).toContain("sortOrder=desc");
      expect(resorted).toContain("startIndex=0");

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "sorting preserves the selected row",
    {
      tag: ["@explorer", "@explorer-detail-sort"],
    },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      await installSortRoutes(page);
      await openListing(page);

      await page.locator('[data-testid="detail-row-b-2"]').click();
      await expect(
        page.locator('[data-testid="content-explorer-shell"][data-selected-item-id="b-2"]'),
      ).toBeVisible({ timeout: 10_000 });

      await page.locator('[data-testid="detail-col-sort-name"]').click();
      await expect(page.locator('[data-testid="detail-col-header-name"]')).toHaveAttribute(
        "aria-sort",
        "ascending",
      );
      await expect.poll(() => rowNames(page)).toEqual(["apple", "Banana", "Cherry"]);
      await expect(page.locator('[data-testid="detail-row-b-2"]')).toHaveAttribute(
        "data-selected",
        "true",
      );
      await expect(
        page.locator('[data-testid="content-explorer-shell"][data-selected-item-id="b-2"]'),
      ).toBeVisible({ timeout: 10_000 });

      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "quick filter narrows rows and clear resets the listing",
    {
      tag: ["@explorer", "@explorer-detail-sort"],
    },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const routes = await installSortRoutes(page);
      await openListing(page);

      // Name box: client-side, no new listing fetch.
      const before = routes.listingUrls().length;
      await page.locator('[data-testid="detail-quick-filter"]').fill("ban");
      await expect.poll(() => rowNames(page)).toEqual(["Banana"]);
      expect(routes.listingUrls().length).toBe(before);
      await page.locator('[data-testid="detail-quick-filter"]').fill("");

      // Type select: server-side type param.
      await page.locator('[data-testid="detail-filter-type"]').selectOption("percPage");
      await expect.poll(() => rowNames(page)).toEqual(["Cherry", "apple"]);
      const urls = routes.listingUrls();
      expect(urls[urls.length - 1]).toContain("type=percPage");

      // Clear resets the server filter and re-queries from page 1.
      await page.locator('[data-testid="detail-filter-clear"]').click();
      await expect.poll(() => rowNames(page)).toEqual(["Cherry", "apple", "Banana"]);
      const afterClear = routes.listingUrls();
      expect(afterClear.length).toBeGreaterThan(urls.length);
      expect(afterClear[afterClear.length - 1]).not.toContain("type=");
      expect(afterClear[afterClear.length - 1]).toContain("startIndex=0");

      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );
});
