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
 * Explorer multi-select flush-assembler-cache parity (#7703, parent #4530).
 *
 * One confirm posts flush-cache per checked page or asset; folders are
 * named and skipped; duplicates post once; the per-row report carries
 * summary counts; HTTP 400/403/404/409 name the failed row; cancel
 * flushes nothing; no whole-selection success claim on partial failure.
 *
 * Run (QA mode after `perc-devctl.py qa-up`):
 * `npm run test:surface -- --path tests/explorer-multi-flush-cache.spec.js`
 * from `modules/perc-qa-automation/frontend`.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { explorerSpaUrl } = require("./helpers/explorer-menu-bar");

const LISTING = {
  PagedItemList: {
    childrenInPage: [
      {
        id: "42",
        name: "Home",
        path: "/Sites/Demo/Home",
        type: "percPage",
        category: "page",
        accessLevel: "WRITE",
        leaf: true,
      },
      {
        id: "43",
        name: "About",
        path: "/Sites/Demo/About",
        type: "percPage",
        category: "page",
        accessLevel: "WRITE",
        leaf: true,
      },
      {
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        category: "folder",
        accessLevel: "WRITE",
        leaf: false,
      },
    ],
    childrenCount: 3,
    startIndex: 0,
  },
};

async function installRoutes(page, opts = {}) {
  const failingPost = opts.failingPost ?? 0;
  let flushPosts = 0;
  await page.route("**/rest/editor/items/**/checkout-owner", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        EditorItemLockInfo: {
          itemName: "Home",
          checkOutUser: "",
          currentUser: "Admin",
          assignmentType: "Reader",
        },
      }),
    });
  });
  await page.route("**/itemmanagement/workflow/getTransitions/**", async (route) => {
    // Row selection loads workflow transitions; the stubbed listing ids
    // are not real content, so serve an empty trigger set instead of
    // letting the backend log a mapped-exception 500 (#7703).
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ItemStateTransition: { transitionTriggers: [] } }),
    });
  });
  await page.route("**/actions/find**", async (route) => {
    const reqUrl = route.request().url();
    if (/\/actions\/find\/(types|templates)/i.test(reqUrl)) {
      // The stubbed listing ids are not real content; serve empty
      // template/type menus instead of letting the backend log a
      // mapped-exception ERROR for the fake id (#7703).
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "{}",
      });
      return;
    }
    const response = await route.fetch();
    const contentType = response.headers()["content-type"] || "";
    if (!contentType.includes("application/json")) {
      return route.fulfill({ response });
    }
    let body;
    try {
      body = await response.json();
    } catch {
      return route.fulfill({ response });
    }
    // ACTIONID 116 already declares SupportsMultiSelect=yes in the
    // installer seed (cmsTableData RXMENUACTIONPROPERTIES), so the
    // multi-select toolbar keeps Flush Cache while rows are checked.
    // The stub mirrors that seeded property; a bare injected entry
    // without it is hidden by menuVisibility in multi mode.
    const flush = {
      name: "Flush_Cache",
      label: "Flush Cache",
      sortRank: 1,
      menuType: "MENUITEM",
      url: "../sys_uiSupport/flushcache.html",
      properties: [{ actionId: 116, name: "SupportsMultiSelect", value: "yes" }],
    };
    const push = (list) => {
      const rows = Array.isArray(list) ? list : list != null ? [list] : [];
      if (rows.some((row) => row && row.name === "Flush_Cache")) {
        return rows;
      }
      return [...rows, flush];
    };
    if (Array.isArray(body?.ActionMenu) || (body?.ActionMenu && typeof body.ActionMenu === "object")) {
      body = { ...body, ActionMenu: push(body.ActionMenu) };
    } else if (Array.isArray(body?.ActionMenuList) || (body?.ActionMenuList && typeof body.ActionMenuList === "object")) {
      body = { ...body, ActionMenuList: push(body.ActionMenuList) };
    } else if (Array.isArray(body)) {
      body = push(body);
    }
    return route.fulfill({
      status: response.status(),
      headers: { ...response.headers(), "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  });
  await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(LISTING),
    });
  });
  await page.route("**/assembly/flush-cache**", async (route) => {
    flushPosts += 1;
    if (failingPost > 0 && flushPosts === failingPost) {
      await route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({ message: "not allowed" }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, message: "Assembler cache flushed" }),
    });
  });
  return {
    flushPostCount: () => flushPosts,
  };
}

function trackPageProblems(page) {
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    const loc = msg.location()?.url || "";
    if (/favicon|Download the React DevTools/i.test(text)) {
      return;
    }
    // The 403 case below is the stub under test, not product noise.
    if (/status of 403/.test(text)) {
      return;
    }
    consoleErrors.push(`${text} ${loc}`);
  });
  return { pageErrors, consoleErrors };
}

function expectNoPageProblems(pageErrors, consoleErrors) {
  expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
  const noisy = consoleErrors.filter(
    (line) => !/favicon|Download the React DevTools/i.test(line),
  );
  expect(noisy, noisy.join("\n")).toEqual([]);
}

async function openListing(page) {
  await page.goto(explorerSpaUrl(BASE_URL));
  await page.waitForLoadState("networkidle");
  await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
    timeout: 20_000,
  });
  const home = page.locator('[data-testid="detail-row-42"][data-row-kind="item"]');
  await expect(home).toBeVisible({ timeout: 20_000 });
  await home.click();
  await page.locator('[data-testid="detail-select-42"]').check();
  await page.locator('[data-testid="detail-select-43"]').check();
  await page.locator('[data-testid="detail-select-7"]').check();
}

async function openFlush(page) {
  // Multi-select keeps Flush Cache as a top-level toolbar entry (the
  // View cascade hides in multi mode). The entry exists only because
  // installRoutes mirrors the seeded SupportsMultiSelect property.
  const button = page.locator('[data-testid="action-toolbar-item-Flush_Cache"]');
  await expect(button).toBeVisible({ timeout: 30_000 });
  return button;
}

test.describe("Explorer multi-select flush assembler cache", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "one confirm flushes checked pages and names the skipped folder",
    { tag: ["@explorer", "@explorer-multi-flush-cache"] },
    async ({ page }) => {
      const { pageErrors, consoleErrors } = trackPageProblems(page);
      const routes = await installRoutes(page);
      await openListing(page);
      const button = await openFlush(page);
      page.once("dialog", (dialog) => dialog.accept());
      await button.click();
      await expect
        .poll(() => routes.flushPostCount(), { timeout: 15_000 })
        .toBe(2);
      const error = page.locator('[data-testid="explorer-server-actions-error"]');
      await expect(error).toContainText(/Folders were skipped: News/i, {
        timeout: 15_000,
      });
      await expect(error).toContainText(/2 flushed, 1 skipped, 0 failed/i, {
        timeout: 15_000,
      });
      await expect(error).not.toContainText(/Assembler cache flushed/);
      await expect(page.locator('[data-testid="explorer-flush-cache-status"]')).toHaveCount(0);
      expectNoPageProblems(pageErrors, consoleErrors);
    },
  );

  test(
    "cancel flushes nothing",
    { tag: ["@explorer", "@explorer-multi-flush-cache"] },
    async ({ page }) => {
      const { pageErrors, consoleErrors } = trackPageProblems(page);
      const routes = await installRoutes(page);
      await openListing(page);
      const button = await openFlush(page);
      page.once("dialog", (dialog) => dialog.dismiss());
      await button.click();
      await page.waitForTimeout(1_000);
      expect(routes.flushPostCount()).toBe(0);
      await expect(page.locator('[data-testid="explorer-flush-cache-status"]')).toHaveCount(0);
      expectNoPageProblems(pageErrors, consoleErrors);
    },
  );

  test(
    "HTTP 403 on one flush is not full-batch success",
    { tag: ["@explorer", "@explorer-multi-flush-cache"] },
    async ({ page }) => {
      const { pageErrors, consoleErrors } = trackPageProblems(page);
      const routes = await installRoutes(page, { failingPost: 2 });
      await openListing(page);
      const button = await openFlush(page);
      page.once("dialog", (dialog) => dialog.accept());
      await button.click();
      await expect
        .poll(() => routes.flushPostCount(), { timeout: 15_000 })
        .toBe(2);
      const error = page.locator('[data-testid="explorer-server-actions-error"]');
      await expect(error).toContainText(/About \(HTTP 403\)/i, { timeout: 15_000 });
      await expect(error).toContainText(/Not every selected item flushed the cache/i, {
        timeout: 15_000,
      });
      await expect(error).toContainText(/1 flushed, 1 skipped, 1 failed/i, {
        timeout: 15_000,
      });
      await expect(page.locator('[data-testid="explorer-flush-cache-status"]')).toHaveCount(0);
      expectNoPageProblems(pageErrors, consoleErrors);
    },
  );
});
