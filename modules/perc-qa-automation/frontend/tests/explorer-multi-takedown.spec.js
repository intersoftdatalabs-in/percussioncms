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
 * Explorer multi-select Take Down (#4812 / parent #4530).
 *
 * <p>One accessible confirm → run → per-item report dialog (#7741: dialog
 * chrome, focus starts on the confirm control, Escape cancels) takes down
 * each selected page/asset, names skipped folders up front and in the
 * report, and records a 403/404/409 on one item as a failed row while the
 * rest still run.</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-multi-takedown.spec.js}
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
 * @param {import('@playwright/test').Page} page
 * @param {{ aboutStatus?: number, locked?: Record<string, string> }} [opts]
 */
async function installTakedownRoutes(page, opts = {}) {
  const aboutStatus = opts.aboutStatus ?? 200;
  const locked = opts.locked ?? {};
  /** @type {string[]} */
  const takenDown = [];
  await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(LISTING),
    });
  });
  await page.route("**/itemmanagement/item/findLinkedItems/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ArrayList: [] }),
    });
  });
  // Mock the identity batch + allowed-templates lookups so the mocked row
  // ids never hit the real server (a lookup for a fake id logs a server
  // ERROR). Benign empty payloads: the tests assert takedown behavior,
  // not identity badges or template menus.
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
  // Mock the workflow-transitions lookup so the mocked row ids never hit
  // the real server (a lookup for a fake id logs a server ERROR). Benign
  // empty triggers: the workflow menu group stays hidden.
  await page.route("**/itemmanagement/workflow/getTransitions/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  });
  // Mock the checkout-owner lookup so the mocked row ids never hit the
  // real server (a lookup for a fake id logs a server ERROR). Benign
  // reader assignment: nothing is checked out — unless opts.locked names
  // a holder for the row (#7903: the id segment of the lookup URL picks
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
  const fulfill = async (route) => {
    const url = route.request().url();
    if (url.includes("/staging/")) {
      await route.fallback();
      return;
    }
    takenDown.push(url);
    if (url.includes("/takedown/page/43") || url.includes("/takedown/resource/43")) {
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
  await page.route("**/services/sitemanage/publish/takedown/page/**", fulfill);
  await page.route("**/services/sitemanage/publish/takedown/resource/**", fulfill);
  return takenDown;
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

test.describe("Explorer multi-select Take Down", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "one confirm takes down selected pages and names skipped folders",
    {
      tag: ["@explorer", "@explorer-takedown", "@explorer-multi-takedown"],
    },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const takenDown = await installTakedownRoutes(page);
      await openListing(page);
      const button = page.locator('[data-testid="action-toolbar-item-Take_Down"]');
      await expect(button).toBeVisible({ timeout: 15_000 });
      await button.click();
      // #7741: the multi-select confirm is the bulk takedown dialog with
      // its per-item report, not the single-item TakedownConfirmDialog.
      const dialog = page.locator('[data-testid="explorer-bulk-takedown-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(dialog).toHaveAttribute("data-mode", "takedown");
      await expect(dialog).toContainText(/Take down 2 selected items/i);
      await expect(
        page.locator('[data-testid="explorer-bulk-takedown-items"]'),
      ).toContainText(/Home/);
      await expect(
        page.locator('[data-testid="explorer-bulk-takedown-items"]'),
      ).toContainText(/About/);
      // #7640: the confirm names skipped folders before the run, and the
      // report names them again per row.
      await expect(
        page.locator('[data-testid="explorer-bulk-takedown-skipped"]'),
      ).toContainText(/Folders are not taken down: News/i);
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="explorer-bulk-takedown-dialog"]',
      });
      // #7741: initial focus lands on Cancel, not the destructive
      // confirm, so an accidental Enter cannot take down the selection.
      await expect(
        page.locator('[data-testid="explorer-bulk-takedown-cancel"]'),
      ).toBeFocused();
      await page.locator('[data-testid="explorer-bulk-takedown-confirm"]').click();
      const summary = page.locator('[data-testid="explorer-bulk-takedown-summary"]');
      await expect(summary).toBeVisible({ timeout: 10_000 });
      await expect(summary).toContainText(/2 taken down, 1 skipped, 0 failed/i);
      const rows = page.locator('[data-testid="explorer-bulk-takedown-report-row"]');
      await expect(rows).toHaveCount(3);
      await expect(rows.nth(0)).toContainText(/Home.*Taken down/i);
      await expect(rows.nth(1)).toContainText(/About.*Taken down/i);
      await expect(rows.nth(2)).toContainText(/News/i);
      await expect(rows.nth(2)).toHaveAttribute("data-outcome", "skipped-folder");
      await expect.poll(() => takenDown.length).toBe(2);
      expect(takenDown.some((url) => url.includes("/takedown/page/42"))).toBe(true);
      expect(takenDown.some((url) => url.includes("/takedown/page/43"))).toBe(true);
      expect(takenDown.some((url) => url.includes("/takedown/page/7"))).toBe(false);
      await page.locator('[data-testid="explorer-bulk-takedown-close"]').click();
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
    "cancel takes down nothing",
    {
      tag: ["@explorer", "@explorer-takedown", "@explorer-multi-takedown"],
    },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const takenDown = await installTakedownRoutes(page);
      await openListing(page);
      await page.locator('[data-testid="action-toolbar-item-Take_Down"]').click();
      const dialog = page.locator('[data-testid="explorer-bulk-takedown-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden({ timeout: 10_000 });
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "0",
      );
      expect(takenDown).toEqual([]);
      // #7741: a cancel before the run announces the no-op on the
      // dedicated polite live region instead of the report.
      await expect(
        page.locator('[data-testid="explorer-bulk-takedown-cancelled"]'),
      ).toContainText(/Take down cancelled/i);
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toHaveCount(0);
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "HTTP 403 on one item is not a full-batch success",
    {
      tag: ["@explorer", "@explorer-takedown", "@explorer-multi-takedown"],
    },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const takenDown = await installTakedownRoutes(page, { aboutStatus: 403 });
      await openListing(page);
      await page.locator('[data-testid="action-toolbar-item-Take_Down"]').click();
      const dialog = page.locator('[data-testid="explorer-bulk-takedown-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="explorer-bulk-takedown-confirm"]').click();
      // #7741: a per-item failure lands in the report, not the
      // Server-actions banner — the run is not whole-selection success.
      const summary = page.locator('[data-testid="explorer-bulk-takedown-summary"]');
      await expect(summary).toBeVisible({ timeout: 10_000 });
      await expect(summary).toContainText(/1 taken down, 1 skipped, 1 failed/i);
      const failedRow = page.locator(
        '[data-testid="explorer-bulk-takedown-report-row"][data-outcome="failed"]',
      );
      await expect(failedRow).toContainText(/About/);
      await expect(failedRow).toContainText(/HTTP 403/);
      await expect.poll(() => takenDown.length).toBe(2);
      await page.locator('[data-testid="explorer-bulk-takedown-close"]').click();
      // One item was taken down, so the list refreshes for it.
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "1",
      );
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "locked row is named and skipped while the rest are taken down",
    {
      tag: ["@explorer", "@explorer-takedown", "@explorer-multi-takedown"],
    },
    async ({ page }) => {
      // #7903 (parent #4530): the bulk Take Down preflights the checkout
      // lock per row. About is checked out to Editor2, so the run names it
      // and skips it without stopping the batch — no takedown HTTP fires
      // for the locked row while Home is still taken down.
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const takenDown = await installTakedownRoutes(page, {
        locked: { 43: "Editor2" },
      });
      await openListing(page);
      await page.locator('[data-testid="action-toolbar-item-Take_Down"]').click();
      const dialog = page.locator('[data-testid="explorer-bulk-takedown-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="explorer-bulk-takedown-confirm"]').click();
      const summary = page.locator('[data-testid="explorer-bulk-takedown-summary"]');
      await expect(summary).toBeVisible({ timeout: 10_000 });
      await expect(summary).toContainText(/1 taken down, 1 skipped, 1 failed/i);
      const failedRow = page.locator(
        '[data-testid="explorer-bulk-takedown-report-row"][data-outcome="failed"]',
      );
      await expect(failedRow).toContainText(/About/);
      await expect(failedRow).toContainText(/Checked out to.*Editor2/);
      const okRow = page.locator(
        '[data-testid="explorer-bulk-takedown-report-row"][data-outcome="ok"]',
      );
      await expect(okRow).toContainText(/Home.*Taken down/i);
      // C5 live proof (HARD): capture the per-row report at the assertion
      // point on the passing run.
      await page.screenshot({
        path: "test-results/live-proof-7903-bulk-takedown-lock.png",
      });
      await expect.poll(() => takenDown.length).toBe(1);
      expect(takenDown.some((url) => url.includes("/takedown/page/42"))).toBe(true);
      expect(takenDown.some((url) => url.includes("/takedown/page/43"))).toBe(false);
      await page.locator('[data-testid="explorer-bulk-takedown-close"]').click();
      // Home was taken down, so the list refreshes for it.
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "1",
      );
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );
});
