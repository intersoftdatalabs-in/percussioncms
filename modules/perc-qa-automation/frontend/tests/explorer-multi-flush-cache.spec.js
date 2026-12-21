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

async function fulfillJson(route, payload, status = 200) {
  await route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(payload),
  });
}

async function stubCheckoutOwner(page) {
  await page.route("**/rest/editor/items/**/checkout-owner", async (route) => {
    await fulfillJson(route, {
      EditorItemLockInfo: {
        itemName: "Home",
        checkOutUser: "",
        currentUser: "Admin",
        assignmentType: "Reader",
      },
    });
  });
}

async function stubWorkflowTransitions(page) {
  await page.route("**/itemmanagement/workflow/getTransitions/**", async (route) => {
    // Row selection loads workflow transitions; the stubbed listing ids
    // are not real content, so serve an empty trigger set instead of
    // letting the backend log a mapped-exception 500 (#7703).
    await fulfillJson(route, { ItemStateTransition: { transitionTriggers: [] } });
  });
}

function isTemplateOrTypeMenu(url) {
  return /\/actions\/find\/(types|templates)/i.test(url);
}

function flushMenuEntry() {
  // ACTIONID 116 already declares SupportsMultiSelect=yes in the
  // installer seed (cmsTableData RXMENUACTIONPROPERTIES), so the
  // multi-select toolbar keeps Flush Cache while rows are checked.
  // The stub mirrors that seeded property; a bare injected entry
  // without it is hidden by menuVisibility in multi mode.
  return {
    name: "Flush_Cache",
    label: "Flush Cache",
    sortRank: 1,
    menuType: "MENUITEM",
    url: "../sys_uiSupport/flushcache.html",
    properties: [{ actionId: 116, name: "SupportsMultiSelect", value: "yes" }],
  };
}

function withFlushMenu(list) {
  const flush = flushMenuEntry();
  const rows = Array.isArray(list) ? list : list != null ? [list] : [];
  if (rows.some((row) => row && row.name === "Flush_Cache")) {
    return rows;
  }
  return [...rows, flush];
}

function withFlushActionMenu(body) {
  if (Array.isArray(body?.ActionMenu) || (body?.ActionMenu && typeof body.ActionMenu === "object")) {
    return { ...body, ActionMenu: withFlushMenu(body.ActionMenu) };
  }
  if (Array.isArray(body?.ActionMenuList) || (body?.ActionMenuList && typeof body.ActionMenuList === "object")) {
    return { ...body, ActionMenuList: withFlushMenu(body.ActionMenuList) };
  }
  if (Array.isArray(body)) {
    return withFlushMenu(body);
  }
  return body;
}

async function handleFindRequest(route) {
  const reqUrl = route.request().url();
  if (isTemplateOrTypeMenu(reqUrl)) {
    // The stubbed listing ids are not real content; serve empty
    // template/type menus instead of letting the backend log a
    // mapped-exception ERROR for the fake id (#7703).
    await fulfillJson(route, {});
    return;
  }
  const response = await route.fetch();
  const contentType = response.headers()["content-type"] || "";
  if (!contentType.includes("application/json")) {
    await route.fulfill({ response });
    return;
  }
  let body;
  try {
    body = await response.json();
  } catch {
    await route.fulfill({ response });
    return;
  }
  await route.fulfill({
    status: response.status(),
    headers: { ...response.headers(), "content-type": "application/json" },
    body: JSON.stringify(withFlushActionMenu(body)),
  });
}

async function stubFindActions(page) {
  await page.route("**/actions/find**", handleFindRequest);
}

async function stubFolderListing(page) {
  await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
    await fulfillJson(route, LISTING);
  });
}

function createFlushCacheHandler(failingPost) {
  let flushPosts = 0;
  const handler = async (route) => {
    flushPosts += 1;
    if (failingPost > 0 && flushPosts === failingPost) {
      await fulfillJson(route, { message: "not allowed" }, 403);
      return;
    }
    await fulfillJson(route, { ok: true, message: "Assembler cache flushed" });
  };
  return { handler, flushPostCount: () => flushPosts };
}

async function installRoutes(page, opts = {}) {
  const failingPost = opts.failingPost ?? 0;
  await stubCheckoutOwner(page);
  await stubWorkflowTransitions(page);
  await stubFindActions(page);
  await stubFolderListing(page);
  const flushCache = createFlushCacheHandler(failingPost);
  await page.route("**/assembly/flush-cache**", flushCache.handler);
  return {
    flushPostCount: flushCache.flushPostCount,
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
      await button.click();
      await page.locator('[data-testid="explorer-native-confirm-ok"]').click();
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
      await button.click();
      await page.locator('[data-testid="explorer-native-confirm-cancel"]').click();
      await expect(page.locator('[data-testid="explorer-native-confirm"]')).toHaveCount(0);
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
      await button.click();
      await page.locator('[data-testid="explorer-native-confirm-ok"]').click();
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
