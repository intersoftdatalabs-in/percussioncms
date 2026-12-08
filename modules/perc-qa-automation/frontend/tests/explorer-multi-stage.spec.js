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
 * Explorer multi-select Stage (#4785 / parent #4530; bulk dialog #6469).
 *
 * <p>Run (QA mode after {@code perc-devctl.py qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-multi-stage.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { explorerSpaUrl } = require("./helpers/explorer-menu-bar");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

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

/**
 * Mock the identity batch + allowed-templates + workflow-transitions
 * lookups so the mocked row ids never hit the real server (a lookup for
 * a fake id logs a server ERROR). Benign empty payloads: the tests assert
 * staging behavior, not identity badges, template menus, or workflow
 * menus (#7907, same as the multi-takedown spec).
 * @param {import('@playwright/test').Page} page
 */
async function installExplorerChromeMocks(page) {
  await page.route("**/rest/explorer/identity/batch", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  });
  await page.route("**/actions/find/templates/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  });
  await page.route("**/itemmanagement/workflow/getTransitions/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  });
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {{ aboutStatus?: number, locked?: Record<string, string> }} [opts]
 */
async function installStageRoutes(page, opts = {}) {
  const aboutStatus = opts.aboutStatus ?? 200;
  const locked = opts.locked ?? {};
  /** @type {string[]} */
  const staged = [];
  await installExplorerChromeMocks(page);
  // Mock the checkout-owner lookup so the mocked row ids never hit the
  // real server (a lookup for a fake id logs a server ERROR). Benign
  // reader assignment: nothing is checked out — unless opts.locked names
  // a holder for the row (#7907: the id segment of the lookup URL picks
  // the locked row).
  await page.route("**/rest/editor/items/**/checkout-owner", async (route) => {
    const url = route.request().url();
    const match = url.match(/\/items\/([^/]+)\/checkout-owner/);
    const id = match ? decodeURIComponent(match[1]) : "";
    const holder = locked[id] ?? "";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        EditorItemLockInfo: {
          itemName: id === "43" ? "About" : "Home",
          checkOutUser: holder,
          currentUser: "Admin",
          assignmentType: "Reader",
        },
      }),
    });
  });
  await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(LISTING),
    });
  });
  const fulfillStage = async (route) => {
    const url = route.request().url();
    staged.push(url);
    if (url.includes("/staging/43")) {
      await route.fulfill({
        status: aboutStatus,
        contentType: "application/json",
        body: aboutStatus === 200 ? "{}" : "denied",
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  };
  await page.route("**/services/sitemanage/publish/page/staging/**", fulfillStage);
  await page.route(
    "**/services/sitemanage/publish/resource/staging/**",
    fulfillStage,
  );
  return staged;
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {{ locked?: Record<string, string> }} [opts]
 */
async function installUnstageRoutes(page, opts = {}) {
  const locked = opts.locked ?? {};
  /** @type {string[]} */
  const unstaged = [];
  await installExplorerChromeMocks(page);
  // Mock the checkout-owner lookup so the mocked row ids never hit the
  // real server (same benign reader assignment as the stage leg —
  // unless opts.locked names a holder for the row, #7907).
  await page.route("**/rest/editor/items/**/checkout-owner", async (route) => {
    const url = route.request().url();
    const match = url.match(/\/items\/([^/]+)\/checkout-owner/);
    const id = match ? decodeURIComponent(match[1]) : "";
    const holder = locked[id] ?? "";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        EditorItemLockInfo: {
          itemName: id === "43" ? "About" : "Home",
          checkOutUser: holder,
          currentUser: "Admin",
          assignmentType: "Reader",
        },
      }),
    });
  });
  await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(LISTING),
    });
  });
  const fulfillUnstage = async (route) => {
    const url = route.request().url();
    unstaged.push(url);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  };
  await page.route(
    "**/services/sitemanage/publish/takedown/page/staging/**",
    fulfillUnstage,
  );
  await page.route(
    "**/services/sitemanage/publish/takedown/resource/staging/**",
    fulfillUnstage,
  );
  return unstaged;
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {{ onlyFolder?: boolean }} [opts]
 */
async function openListing(page, opts = {}) {
  await page.goto(explorerSpaUrl(BASE_URL));
  await page.waitForLoadState("networkidle");
  await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
    timeout: 20_000,
  });
  if (opts.onlyFolder) {
    const news = page.locator('[data-testid="detail-row-7"]');
    await expect(news).toBeVisible({ timeout: 20_000 });
    await news.click();
    await page.locator('[data-testid="detail-select-7"]').check();
    await page.locator('[data-testid="detail-select-8"]').check();
    return;
  }
  const home = page.locator('[data-testid="detail-row-42"][data-row-kind="item"]');
  await expect(home).toBeVisible({ timeout: 20_000 });
  await home.click();
  await expect(
    page.locator('[data-testid="content-explorer-shell"][data-selected-item-id="42"]'),
  ).toBeVisible({ timeout: 10_000 });
  await page.locator('[data-testid="detail-select-42"]').check();
  await page.locator('[data-testid="detail-select-43"]').check();
  await page.locator('[data-testid="detail-select-7"]').check();
}

const FOLDER_ONLY_LISTING = {
  PagedItemList: {
    childrenInPage: [
      {
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        category: "folder",
        accessLevel: "WRITE",
        leaf: false,
      },
      {
        id: "8",
        name: "Archive",
        path: "/Sites/Demo/Archive",
        type: "folder",
        category: "folder",
        accessLevel: "WRITE",
        leaf: false,
      },
    ],
    childrenCount: 2,
    startIndex: 0,
  },
};

/**
 * Serve a folder-only listing so two checked rows still stage nothing.
 * Registered after the default routes so it takes precedence.
 * @param {import('@playwright/test').Page} page
 */
async function installFolderOnlyListing(page) {
  await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(FOLDER_ONLY_LISTING),
    });
  });
}

test.describe("Explorer multi-select Stage", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "one confirm dialog stages selected pages and reports every row",
    { tag: ["@explorer", "@explorer-staging", "@explorer-multi-stage"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const staged = await installStageRoutes(page);
      await openListing(page);
      const stage = page.locator('[data-testid="action-toolbar-item-Stage"]');
      await expect(stage).toBeVisible({ timeout: 15_000 });
      await stage.click();
      const dialog = page.locator('[data-testid="explorer-bulk-stage-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-items"]'),
      ).toContainText(/Home/);
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-items"]'),
      ).toContainText(/About/);
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-skipped"]'),
      ).toContainText(/News/i);
      await page.locator('[data-testid="explorer-bulk-stage-confirm"]').click();
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-summary"]'),
      ).toContainText(/2 staged, 1 skipped, 0 failed/i, { timeout: 10_000 });
      const rows = page.locator(
        '[data-testid="explorer-bulk-stage-report-row"]',
      );
      await expect(rows).toHaveCount(3);
      await expect(rows.nth(0)).toContainText(/Home.*Staged/i);
      await expect(rows.nth(1)).toContainText(/About.*Staged/i);
      await expect(rows.nth(2)).toContainText(/News/i);
      await expect
        .poll(() => staged.filter((url) => url.includes("/staging/")).length)
        .toBe(2);
      expect(staged.some((url) => url.includes("/staging/42"))).toBe(true);
      expect(staged.some((url) => url.includes("/staging/43"))).toBe(true);
      expect(staged.some((url) => url.includes("/staging/7"))).toBe(false);
      await page.locator('[data-testid="explorer-bulk-stage-close"]').click();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "1",
      );
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "cancel stages nothing",
    { tag: ["@explorer", "@explorer-staging", "@explorer-multi-stage"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const staged = await installStageRoutes(page);
      await openListing(page);
      await page.locator('[data-testid="action-toolbar-item-Stage"]').click();
      const dialog = page.locator('[data-testid="explorer-bulk-stage-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="explorer-bulk-stage-cancel"]').click();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "0",
      );
      expect(staged).toEqual([]);
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toHaveCount(0);
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "Escape on the report keeps the completed outcome, not a cancel (#7536)",
    { tag: ["@explorer", "@explorer-staging", "@explorer-multi-stage"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const staged = await installStageRoutes(page);
      await openListing(page);
      await page.locator('[data-testid="action-toolbar-item-Stage"]').click();
      const dialog = page.locator('[data-testid="explorer-bulk-stage-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="explorer-bulk-stage-confirm"]').click();
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-summary"]'),
      ).toContainText(/2 staged, 1 skipped, 0 failed/i, { timeout: 10_000 });
      // Live proof: completed report before Escape.
      await page.screenshot({
        path: "test-results/live-proof-7536-bulk-stage-escape-report.png",
      });
      // Escape on the report matches Close: the batch already ran, so the
      // list refreshes and no cancel no-op is announced.
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "1",
      );
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-cancelled"]'),
      ).toBeEmpty();
      expect(staged.filter((url) => url.includes("/staging/"))).toHaveLength(2);
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "HTTP 403 on one item is reported per row without full-batch success",
    { tag: ["@explorer", "@explorer-staging", "@explorer-multi-stage"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const staged = await installStageRoutes(page, { aboutStatus: 403 });
      await openListing(page);
      await page.locator('[data-testid="action-toolbar-item-Stage"]').click();
      await page.locator('[data-testid="explorer-bulk-stage-confirm"]').click();
      const summary = page.locator(
        '[data-testid="explorer-bulk-stage-summary"]',
      );
      await expect(summary).toContainText(/1 staged, 1 skipped, 1 failed/i, {
        timeout: 10_000,
      });
      const rows = page.locator(
        '[data-testid="explorer-bulk-stage-report-row"]',
      );
      await expect(rows.nth(0)).toContainText(/Home.*Staged/i);
      await expect(rows.nth(1)).toContainText(/About.*HTTP 403/i);
      await expect
        .poll(() => staged.length)
        .toBe(2);
      await page.locator('[data-testid="explorer-bulk-stage-close"]').click();
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "1",
      );
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "HTTP 200 FORBIDDEN preflight on one item names the row and still refreshes for the staged item (#7894)",
    { tag: ["@explorer", "@explorer-staging", "@explorer-multi-stage"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const staged = await installStageRoutes(page);
      // Application-level failure (same shape the single-item Stage spec
      // covers): HTTP 200 with a FORBIDDEN preflight on About only.
      await page.route(
        "**/services/sitemanage/publish/page/staging/43",
        async (route) => {
          staged.push(route.request().url());
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              status: "FORBIDDEN",
              warningMessage:
                "Publication stopped because of licensing issues",
            }),
          });
        },
      );
      await openListing(page);
      await page.locator('[data-testid="action-toolbar-item-Stage"]').click();
      const dialog = page.locator('[data-testid="explorer-bulk-stage-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-skipped"]'),
      ).toContainText(/News/i);
      await page.locator('[data-testid="explorer-bulk-stage-confirm"]').click();
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-summary"]'),
      ).toContainText(/1 staged, 1 skipped, 1 failed/i, { timeout: 10_000 });
      const rows = page.locator(
        '[data-testid="explorer-bulk-stage-report-row"]',
      );
      await expect(rows).toHaveCount(3);
      await expect(rows.nth(0)).toContainText(/Home.*Staged/i);
      await expect(rows.nth(0)).toHaveAttribute("data-outcome", "ok");
      await expect(rows.nth(1)).toContainText(/About/i);
      await expect(rows.nth(1)).toHaveAttribute("data-outcome", "failed");
      await expect(rows.nth(1)).toContainText(
        /FORBIDDEN|licensing|Publication stopped/i,
      );
      await expect(rows.nth(2)).toContainText(/News/i);
      await expect(rows.nth(2)).toHaveAttribute(
        "data-outcome",
        "skipped-folder",
      );
      // Live proof: preflight partial-failure report before Close.
      await page.screenshot({
        path: "test-results/live-proof-7894-bulk-stage-preflight.png",
      });
      await expect
        .poll(() => staged.filter((url) => url.includes("/staging/")).length)
        .toBe(2);
      await page.locator('[data-testid="explorer-bulk-stage-close"]').click();
      await expect(dialog).toHaveCount(0);
      // Home staged, so the list refreshes even though About failed.
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "1",
      );
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toHaveCount(0);
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "HTTP 200 FORBIDDEN preflight on one item names the row and still refreshes for the removed item (#7900)",
    { tag: ["@explorer", "@explorer-staging", "@explorer-multi-stage"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const unstaged = await installUnstageRoutes(page);
      // Application-level failure: HTTP 200 with a FORBIDDEN preflight on
      // About only (registered after the default routes so it takes
      // precedence for that row).
      await page.route(
        "**/services/sitemanage/publish/takedown/page/staging/43",
        async (route) => {
          unstaged.push(route.request().url());
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              status: "FORBIDDEN",
              warningMessage:
                "Publication stopped because of licensing issues",
            }),
          });
        },
      );
      await openListing(page);
      await page
        .locator('[data-testid="action-toolbar-item-Remove_from_Staging"]')
        .click();
      const dialog = page.locator('[data-testid="explorer-bulk-stage-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(dialog).toHaveAttribute("data-mode", "unstage");
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-skipped"]'),
      ).toContainText(/News/i);
      await page.locator('[data-testid="explorer-bulk-stage-confirm"]').click();
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-summary"]'),
      ).toContainText(/1 removed from staging, 1 skipped, 1 failed/i, {
        timeout: 10_000,
      });
      const rows = page.locator(
        '[data-testid="explorer-bulk-stage-report-row"]',
      );
      await expect(rows).toHaveCount(3);
      await expect(rows.nth(0)).toContainText(/Home.*Removed from staging/i);
      await expect(rows.nth(0)).toHaveAttribute("data-outcome", "ok");
      await expect(rows.nth(1)).toContainText(/About/i);
      await expect(rows.nth(1)).toHaveAttribute("data-outcome", "failed");
      await expect(rows.nth(1)).toContainText(
        /FORBIDDEN|licensing|Publication stopped/i,
      );
      await expect(rows.nth(2)).toContainText(/News/i);
      await expect(rows.nth(2)).toHaveAttribute(
        "data-outcome",
        "skipped-folder",
      );
      // Live proof: preflight partial-failure report before Close.
      await page.screenshot({
        path: "test-results/live-proof-7900-bulk-unstage-preflight.png",
      });
      await expect
        .poll(() => unstaged.filter((url) => url.includes("/staging/")).length)
        .toBe(2);
      await page.locator('[data-testid="explorer-bulk-stage-close"]').click();
      await expect(dialog).toHaveCount(0);
      // Home removed, so the list refreshes even though About failed.
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "1",
      );
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toHaveCount(0);
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "locked row is named and skipped while the rest are staged (#7907)",
    { tag: ["@explorer", "@explorer-staging", "@explorer-multi-stage"] },
    async ({ page }) => {
      // #7907 (parent #4530): bulk Stage preflights the checkout lock
      // per row. About is checked out to Editor2, so the run names it
      // and skips it without stopping the batch — no staging HTTP fires
      // for the locked row while Home is still staged.
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const staged = await installStageRoutes(page, {
        locked: { 43: "Editor2" },
      });
      await openListing(page);
      await page.locator('[data-testid="action-toolbar-item-Stage"]').click();
      const dialog = page.locator('[data-testid="explorer-bulk-stage-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="explorer-bulk-stage-confirm"]').click();
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-summary"]'),
      ).toContainText(/1 staged, 1 skipped, 1 failed/i, { timeout: 10_000 });
      const failedRow = page.locator(
        '[data-testid="explorer-bulk-stage-report-row"][data-outcome="failed"]',
      );
      await expect(failedRow).toContainText(/About/);
      await expect(failedRow).toContainText(/Checked out to.*Editor2/);
      const okRow = page.locator(
        '[data-testid="explorer-bulk-stage-report-row"][data-outcome="ok"]',
      );
      await expect(okRow).toContainText(/Home.*Staged/i);
      // C5 live proof (HARD): capture the per-row report at the assertion
      // point on the passing run.
      await page.screenshot({
        path: "test-results/live-proof-7907-bulk-stage-lock.png",
      });
      const stagedCalls = staged.filter((url) => url.includes("/staging/"));
      expect(stagedCalls).toHaveLength(1);
      expect(stagedCalls.some((url) => url.includes("/staging/42"))).toBe(true);
      expect(stagedCalls.some((url) => url.includes("/staging/43"))).toBe(false);
      await page.locator('[data-testid="explorer-bulk-stage-close"]').click();
      await expect(dialog).toHaveCount(0);
      // Home staged, so the list refreshes even though About was locked.
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "1",
      );
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toHaveCount(0);
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "locked row is named and skipped while the rest are removed from staging (#7907)",
    { tag: ["@explorer", "@explorer-staging", "@explorer-multi-stage"] },
    async ({ page }) => {
      // Unstage leg of #7907 (parent #4530): same lock-guard shape —
      // About is checked out to Editor2, named and skipped, while Home
      // is still removed from staging.
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const unstaged = await installUnstageRoutes(page, {
        locked: { 43: "Editor2" },
      });
      await openListing(page);
      await page
        .locator('[data-testid="action-toolbar-item-Remove_from_Staging"]')
        .click();
      const dialog = page.locator('[data-testid="explorer-bulk-stage-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(dialog).toHaveAttribute("data-mode", "unstage");
      await page.locator('[data-testid="explorer-bulk-stage-confirm"]').click();
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-summary"]'),
      ).toContainText(/1 removed from staging, 1 skipped, 1 failed/i, {
        timeout: 10_000,
      });
      const failedRow = page.locator(
        '[data-testid="explorer-bulk-stage-report-row"][data-outcome="failed"]',
      );
      await expect(failedRow).toContainText(/About/);
      await expect(failedRow).toContainText(/Checked out to.*Editor2/);
      const okRow = page.locator(
        '[data-testid="explorer-bulk-stage-report-row"][data-outcome="ok"]',
      );
      await expect(okRow).toContainText(/Home.*Removed from staging/i);
      // C5 live proof (HARD): capture the per-row report at the assertion
      // point on the passing run.
      await page.screenshot({
        path: "test-results/live-proof-7907-bulk-unstage-lock.png",
      });
      const unstagedCalls = unstaged.filter((url) => url.includes("/staging/"));
      expect(unstagedCalls).toHaveLength(1);
      expect(unstagedCalls.some((url) => url.includes("/staging/42"))).toBe(true);
      expect(unstagedCalls.some((url) => url.includes("/staging/43"))).toBe(false);
      await page.locator('[data-testid="explorer-bulk-stage-close"]').click();
      await expect(dialog).toHaveCount(0);
      // Home removed, so the list refreshes even though About was locked.
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "1",
      );
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toHaveCount(0);
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "folders-only selection explains that nothing can be staged",
    { tag: ["@explorer", "@explorer-staging", "@explorer-multi-stage"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const staged = await installStageRoutes(page);
      await installFolderOnlyListing(page);
      await openListing(page, { onlyFolder: true });
      await page.locator('[data-testid="action-toolbar-item-Stage"]').click();
      const dialog = page.locator('[data-testid="explorer-bulk-stage-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(dialog).toContainText(/Nothing in the selection can be staged/i);
      expect(staged).toEqual([]);
      await page.locator('[data-testid="explorer-bulk-stage-close"]').click();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "0",
      );
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "keyboard Enter opens the dialog; Escape cancels and returns focus (#6997)",
    { tag: ["@explorer", "@explorer-staging", "@explorer-multi-stage"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const staged = await installStageRoutes(page);
      await openListing(page);
      const stage = page.locator('[data-testid="action-toolbar-item-Stage"]');
      await expect(stage).toBeVisible({ timeout: 15_000 });
      // Keyboard path: focus the toolbar control and activate with Enter.
      await stage.focus();
      await page.keyboard.press("Enter");
      const dialog = page.locator('[data-testid="explorer-bulk-stage-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(dialog).toHaveAttribute("role", "dialog");
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="explorer-bulk-stage-dialog"]',
      });
      // Live proof: keyboard-opened bulk dialog before Escape.
      await page.screenshot({
        path: "test-results/live-proof-6997-bulk-stage.png",
      });
      // Escape cancels: nothing staged, no refresh, focus returns.
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "0",
      );
      expect(staged).toEqual([]);
      await expect(stage).toBeFocused();
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );
});
