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
 * Explorer multi-select approve / unapprove parity (#7701, parent #4530).
 *
 * One confirm approves (or unapproves) each checked page/asset; folders are
 * named and skipped; per-item HTTP 400/403/409 never claim full success;
 * cancel posts nothing.
 *
 * Run (QA mode after `perc-devctl.py qa-up`):
 * `npm run test:surface -- --path tests/explorer-multi-approve-incremental.spec.js`
 * from `modules/perc-qa-automation/frontend`.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { explorerSpaUrl } = require("./helpers/explorer-menu-bar");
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

async function installRoutes(page, opts = {}) {
  const aboutApproveStatus = opts.aboutApproveStatus ?? 200;
  const approved = [];
  const unapproved = [];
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
  await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(LISTING),
    });
  });
  await page.route(
    "**/services/sitemanage/publish/incremental/explorer/**/approve",
    async (route) => {
      const url = route.request().url();
      approved.push(url);
      if (url.includes("/explorer/43/approve")) {
        await route.fulfill({
          status: aboutApproveStatus,
          contentType: "application/json",
          body: aboutApproveStatus === 200 ? "{}" : "denied",
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "{}",
      });
    },
  );
  await page.route(
    "**/services/sitemanage/publish/incremental/explorer/**/unapprove",
    async (route) => {
      unapproved.push(route.request().url());
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "{}",
      });
    },
  );
  return { approved, unapproved };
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

test.describe("Explorer multi-select approve/unapprove incremental", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await stubMockedItemLookups(page);
    await loginAsAdmin(page);
  });

  test(
    "one confirm approves checked pages and names the skipped folder",
    { tag: ["@explorer", "@explorer-multi-approve-incremental"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const nativeDialogs = trackNativeDialogs(page);
      const { approved } = await installRoutes(page);
      await openListing(page);
      const approve = page.locator(
        '[data-testid="action-toolbar-item-approve_incremental"]',
      );
      await expect(approve).toBeVisible({ timeout: 15_000 });
      await approve.click();
      const confirm = page.locator('[data-testid="explorer-native-confirm"]');
      await expect(confirm).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="explorer-native-confirm-ok"]').click();
      await expect(confirm).toHaveCount(0);
      await expect
        .poll(() => approved.length, { timeout: 15_000 })
        .toBe(2);
      expect(approved.some((url) => url.includes("/explorer/42/approve"))).toBe(true);
      expect(approved.some((url) => url.includes("/explorer/43/approve"))).toBe(true);
      expect(approved.some((url) => url.includes("/explorer/7/approve"))).toBe(false);
      const error = page.locator('[data-testid="explorer-server-actions-error"]');
      await expect(error).toContainText(/Folders are not approved: News/i, {
        timeout: 15_000,
      });
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
      expect(nativeDialogs).toEqual([]);
    },
  );

  test(
    "cancel approves nothing",
    { tag: ["@explorer", "@explorer-multi-approve-incremental"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const nativeDialogs = trackNativeDialogs(page);
      const { approved } = await installRoutes(page);
      await openListing(page);
      const approve = page.locator(
        '[data-testid="action-toolbar-item-approve_incremental"]',
      );
      await expect(approve).toBeVisible({ timeout: 15_000 });
      await approve.click();
      const confirm = page.locator('[data-testid="explorer-native-confirm"]');
      await expect(confirm).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="explorer-native-confirm-cancel"]').click();
      await expect(confirm).toHaveCount(0);
      await page.waitForTimeout(1_000);
      expect(approved).toEqual([]);
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
      expect(nativeDialogs).toEqual([]);
    },
  );

  test(
    "HTTP 403 on one row is not full-batch success",
    { tag: ["@explorer", "@explorer-multi-approve-incremental"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const nativeDialogs = trackNativeDialogs(page);
      const { approved } = await installRoutes(page, { aboutApproveStatus: 403 });
      await openListing(page);
      const approve = page.locator(
        '[data-testid="action-toolbar-item-approve_incremental"]',
      );
      await expect(approve).toBeVisible({ timeout: 15_000 });
      await approve.click();
      const confirm = page.locator('[data-testid="explorer-native-confirm"]');
      await expect(confirm).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="explorer-native-confirm-ok"]').click();
      await expect(confirm).toHaveCount(0);
      await expect
        .poll(() => approved.length, { timeout: 15_000 })
        .toBe(2);
      const error = page.locator('[data-testid="explorer-server-actions-error"]');
      await expect(error).toContainText(/About \(HTTP 403\)/i, { timeout: 15_000 });
      await expect(error).toContainText(/Not every selected item was approved/i, {
        timeout: 15_000,
      });
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
      expect(nativeDialogs).toEqual([]);
    },
  );

  test(
    "one confirm unapproves checked pages and names the skipped folder",
    { tag: ["@explorer", "@explorer-multi-approve-incremental"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const nativeDialogs = trackNativeDialogs(page);
      const { unapproved } = await installRoutes(page);
      await openListing(page);
      const unapprove = page.locator(
        '[data-testid="action-toolbar-item-unapprove_incremental"]',
      );
      await expect(unapprove).toBeVisible({ timeout: 15_000 });
      await unapprove.click();
      const confirm = page.locator('[data-testid="explorer-native-confirm"]');
      await expect(confirm).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="explorer-native-confirm-ok"]').click();
      await expect(confirm).toHaveCount(0);
      await expect
        .poll(() => unapproved.length, { timeout: 15_000 })
        .toBe(2);
      expect(unapproved.some((url) => url.includes("/explorer/42/unapprove"))).toBe(true);
      expect(unapproved.some((url) => url.includes("/explorer/43/unapprove"))).toBe(true);
      expect(unapproved.some((url) => url.includes("/explorer/7/unapprove"))).toBe(false);
      const error = page.locator('[data-testid="explorer-server-actions-error"]');
      await expect(error).toContainText(/Folders are not unapproved: News/i, {
        timeout: 15_000,
      });
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
      expect(nativeDialogs).toEqual([]);
    },
  );
});
