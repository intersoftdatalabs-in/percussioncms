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
 * Explorer multi-select Publish now (#4814 / parent #4530).
 *
 * <p>One accessible confirm → lock preflight → run → per-item report
 * dialog (#9850) publishes each selected page/asset, names locked rows
 * and skipped folders before execution, and records a 403/409 or a
 * checked-out row as a failed row while the rest still run.</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-multi-publish-now.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { explorerSpaUrl } = require("./helpers/explorer-menu-bar");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const { trackNativeDialogs } = require("./helpers/native-dialogs");
const { stubMockedItemLookups } = require("./helpers/explorer-mock-lookups");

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
 * @param {import('@playwright/test').Page} page
 * @param {{ aboutStatus?: number, locked?: Record<string, string> }} [opts]
 */
async function installPublishRoutes(page, opts = {}) {
  const aboutStatus = opts.aboutStatus ?? 200;
  const locked = opts.locked ?? {};
  /** @type {string[]} */
  const published = [];
  await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(LISTING),
    });
  });
  // #9850: the bulk publish dialog preflights the checkout lock per row
  // before execution. The id in the lookup URL picks a holder (opts.locked)
  // and the route keeps the mocked row ids off the real server.
  await page.route("**/rest/editor/items/**/checkout-owner**", async (route) => {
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
  const fulfillPublish = async (route) => {
    const url = route.request().url();
    if (url.includes("/staging/")) {
      await route.continue();
      return;
    }
    published.push(url);
    if (url.includes("/publish/page/43")) {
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
  await page.route("**/services/sitemanage/publish/page/**", fulfillPublish);
  await page.route("**/services/sitemanage/publish/resource/**", fulfillPublish);
  return published;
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
  await expect(
    page.locator('[data-testid="content-explorer-shell"][data-selected-item-id="42"]'),
  ).toBeVisible({ timeout: 10_000 });
  await page.locator('[data-testid="detail-select-42"]').check();
  await page.locator('[data-testid="detail-select-43"]').check();
  await page.locator('[data-testid="detail-select-7"]').check();
}

function publishNowButton(page) {
  return page.locator(
    '[data-testid="action-toolbar-item-Publish_Now"], [data-testid="action-toolbar-item-publish_now"]',
  );
}

/**
 * Collect browser console errors for the zero-console-error C5 assertion.
 * @param {import('@playwright/test').Page} page
 */
function trackConsoleErrors(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      errors.push(msg.text());
    }
  });
  return errors;
}

test.describe("Explorer multi-select Publish now", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await stubMockedItemLookups(page);
    await loginAsAdmin(page);
  });

  test(
    "one confirm publishes selected pages and names skipped folders",
    { tag: ["@explorer", "@explorer-publish", "@explorer-multi-publish-now"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const consoleErrors = trackConsoleErrors(page);
      const nativeDialogs = trackNativeDialogs(page);
      const published = await installPublishRoutes(page);
      await openListing(page);
      const publishNow = publishNowButton(page);
      await expect(publishNow.first()).toBeVisible({ timeout: 15_000 });
      await publishNow.first().click();
      // #9850: the multi-select confirm is the bulk publish dialog with
      // lock preflight and its per-item report.
      const dialog = page.locator('[data-testid="explorer-bulk-publish-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(dialog).toHaveAttribute("data-mode", "publish");
      await expect(
        page.locator('[data-testid="explorer-bulk-publish-items"]'),
      ).toContainText(/Home/);
      await expect(
        page.locator('[data-testid="explorer-bulk-publish-items"]'),
      ).toContainText(/About/);
      await expect(
        page.locator('[data-testid="explorer-bulk-publish-skipped"]'),
      ).toContainText(/Folders are not published: News/i);
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="explorer-bulk-publish-dialog"]',
      });
      await expect(
        page.locator('[data-testid="explorer-bulk-publish-cancel"]'),
      ).toBeFocused();
      await page.locator('[data-testid="explorer-bulk-publish-confirm"]').click();
      const summary = page.locator('[data-testid="explorer-bulk-publish-summary"]');
      await expect(summary).toBeVisible({ timeout: 10_000 });
      await expect(summary).toContainText(/2 published, 1 skipped, 0 failed/i);
      const rows = page.locator('[data-testid="explorer-bulk-publish-report-row"]');
      await expect(rows).toHaveCount(3);
      await expect(rows.nth(0)).toContainText(/Home.*Published/i);
      await expect(rows.nth(1)).toContainText(/About.*Published/i);
      await expect(rows.nth(2)).toContainText(/News/i);
      await expect(rows.nth(2)).toHaveAttribute("data-outcome", "skipped-folder");
      await expect
        .poll(() => published.filter((url) => url.includes("/publish/")).length)
        .toBe(2);
      expect(published.some((url) => url.includes("/publish/page/42"))).toBe(true);
      expect(published.some((url) => url.includes("/publish/page/43"))).toBe(true);
      expect(published.some((url) => url.includes("/publish/page/7"))).toBe(false);
      await page.locator('[data-testid="explorer-bulk-publish-close"]').click();
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "1",
      );
      await expect(page.locator('[data-testid="explorer-server-actions-error"]')).toHaveCount(0);
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
      expect(consoleErrors, consoleErrors.join(" | ")).toEqual([]);
      expect(nativeDialogs).toEqual([]);
    },
  );

  test(
    "cancel publishes nothing",
    { tag: ["@explorer", "@explorer-publish", "@explorer-multi-publish-now"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const consoleErrors = trackConsoleErrors(page);
      const nativeDialogs = trackNativeDialogs(page);
      const published = await installPublishRoutes(page);
      await openListing(page);
      await publishNowButton(page).first().click();
      const dialog = page.locator('[data-testid="explorer-bulk-publish-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden({ timeout: 10_000 });
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "0",
      );
      expect(published).toEqual([]);
      // #9850: a cancel before the run announces the no-op on the dedicated
      // polite live region instead of the flat Server-actions banner.
      await expect(
        page.locator('[data-testid="explorer-bulk-publish-cancelled"]'),
      ).toContainText(/Publish cancelled/i);
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toHaveCount(0);
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
      expect(consoleErrors, consoleErrors.join(" | ")).toEqual([]);
      expect(nativeDialogs).toEqual([]);
    },
  );

  test(
    "HTTP 403 on one item is not a full-batch success",
    { tag: ["@explorer", "@explorer-publish", "@explorer-multi-publish-now"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const consoleErrors = trackConsoleErrors(page);
      const nativeDialogs = trackNativeDialogs(page);
      const published = await installPublishRoutes(page, { aboutStatus: 403 });
      await openListing(page);
      await publishNowButton(page).first().click();
      const dialog = page.locator('[data-testid="explorer-bulk-publish-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="explorer-bulk-publish-confirm"]').click();
      const summary = page.locator('[data-testid="explorer-bulk-publish-summary"]');
      await expect(summary).toBeVisible({ timeout: 10_000 });
      await expect(summary).toContainText(/1 published, 1 skipped, 1 failed/i);
      const failedRow = page.locator(
        '[data-testid="explorer-bulk-publish-report-row"][data-outcome="failed"]',
      );
      await expect(failedRow).toContainText(/About/);
      await expect(failedRow).toContainText(/HTTP 403/);
      await expect
        .poll(() => published.filter((url) => url.includes("/publish/")).length)
        .toBe(2);
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toHaveCount(0);
      await page.locator('[data-testid="explorer-bulk-publish-close"]').click();
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "1",
      );
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
      expect(
        consoleErrors.filter((msg) => !msg.includes("status of 403")),
        consoleErrors.join(" | "),
      ).toEqual([]);
      expect(nativeDialogs).toEqual([]);
    },
  );

  test(
    "locked row is shown before execution and skipped while the rest publish",
    { tag: ["@explorer", "@explorer-publish", "@explorer-multi-publish-now"] },
    async ({ page }) => {
      // #9850 (parent #4530): the bulk Publish Now preflights the checkout
      // lock per row. About is checked out to Editor2, so the confirm names
      // it before execution and the run skips it without stopping the batch
      // — no publish HTTP fires for the locked row while Home still publishes.
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const consoleErrors = trackConsoleErrors(page);
      const published = await installPublishRoutes(page, {
        locked: { 43: "Editor2" },
      });
      await openListing(page);
      await publishNowButton(page).first().click();
      const dialog = page.locator('[data-testid="explorer-bulk-publish-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(dialog).toHaveAttribute("data-preflight", "done");
      await expect(
        page.locator('[data-testid="explorer-bulk-publish-items"]'),
      ).toContainText(/Home/);
      await expect(
        page.locator('[data-testid="explorer-bulk-publish-items"]'),
      ).not.toContainText(/About/);
      await expect(
        page.locator('[data-testid="explorer-bulk-publish-locked"]'),
      ).toContainText(/About.*Checked out to.*Editor2/i);
      await expect(
        page.locator('[data-testid="explorer-bulk-publish-confirm"]'),
      ).toContainText(/Publish 1 items/i);
      await page.locator('[data-testid="explorer-bulk-publish-confirm"]').click();
      const summary = page.locator('[data-testid="explorer-bulk-publish-summary"]');
      await expect(summary).toBeVisible({ timeout: 10_000 });
      await expect(summary).toContainText(/1 published, 1 skipped, 1 failed/i);
      const failedRow = page.locator(
        '[data-testid="explorer-bulk-publish-report-row"][data-outcome="failed"]',
      );
      await expect(failedRow).toContainText(/About/);
      await expect(failedRow).toContainText(/Checked out to.*Editor2/);
      const okRow = page.locator(
        '[data-testid="explorer-bulk-publish-report-row"][data-outcome="ok"]',
      );
      await expect(okRow).toContainText(/Home.*Published/i);
      // C5 live proof (HARD): capture the per-row report at the assertion
      // point on the passing run.
      await page.screenshot({
        path: "test-results/live-proof-9850-bulk-publish-dialog.png",
      });
      await expect
        .poll(() => published.filter((url) => url.includes("/publish/")).length)
        .toBe(1);
      expect(published.some((url) => url.includes("/publish/page/42"))).toBe(true);
      expect(published.some((url) => url.includes("/publish/page/43"))).toBe(false);
      await page.locator('[data-testid="explorer-bulk-publish-close"]').click();
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "1",
      );
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
      expect(consoleErrors, consoleErrors.join(" | ")).toEqual([]);
    },
  );
});
