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
 * Explorer single-item Schedule publish dates (#5632 / parent #4530).
 *
 * <p>One selected page row + Schedule opens the dates dialog; saving persists
 * the start/end dates and refreshes the row. An invalid range (removal before
 * publish) stays on the dialog and posts nothing. Cancel changes nothing.
 * HTTP 400/403/404/409 names the item and leaves the prior dates intact.
 * Keyboard Enter on the toolbar control opens the dialog, Escape cancels,
 * and focus returns to the toolbar control (#6998).</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-schedule.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { explorerSpaUrl } = require("./helpers/explorer-menu-bar");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const { trackNativeDialogs } = require("./helpers/native-dialogs");

const PRIOR_START = "09/18/2026 09:00 am";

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
    ],
    childrenCount: 2,
    startIndex: 0,
  },
};

/**
 * @param {import('@playwright/test').Page} page
 * @param {{ homeStatus?: number, locked?: Record<string, string> }} [opts]
 */
async function installScheduleRoutes(page, opts = {}) {
  const homeStatus = opts.homeStatus ?? 200;
  const locked = opts.locked ?? {};
  /** @type {any[]} */
  const posted = [];
  await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(LISTING),
    });
  });
  await page.route("**/itemmanagement/item/getitemdates/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemDates: {
          itemId: "42",
          startDate: PRIOR_START,
          endDate: "",
          comments: "",
        },
      }),
    });
  });
  // Mock the identity batch and allowed-template lookups so the mocked row
  // ids never hit the real server (a lookup for a fake id logs a server
  // ERROR). Benign empty results: nothing is checked out, no menus merge.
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
  // Mock the checkout-owner lookup so the mocked row ids never hit the
  // real server (a lookup for a fake id logs a server ERROR). Benign
  // reader assignment: nothing is checked out — unless opts.locked names
  // a holder for the row (#7909: the id segment of the lookup URL picks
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
  await page.route("**/itemmanagement/item/setitemdates**", async (route) => {
    const body = route.request().postDataJSON();
    posted.push(body);
    if (homeStatus === 200) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ItemDates: body?.ItemDates ?? {} }),
      });
      return;
    }
    await route.fulfill({
      status: homeStatus,
      contentType: "application/json",
      body: "denied",
    });
  });
  return posted;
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
}

async function openScheduleDialog(page) {
  const button = page.locator('[data-testid="action-toolbar-item-Schedule"]');
  await expect(button).toBeVisible({ timeout: 15_000 });
  await button.click();
  await expect(page.locator('[data-testid="explorer-schedule-dialog"]')).toBeVisible({
    timeout: 10_000,
  });
}

test.describe("Explorer single-item Schedule publish dates", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "one dialog saves the selected page schedule and refreshes the row",
    {
      tag: ["@explorer", "@explorer-schedule", "@explorer-single-schedule"],
    },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const nativeDialogs = trackNativeDialogs(page);
      const posted = await installScheduleRoutes(page);
      await openListing(page);
      await openScheduleDialog(page);
      await expect(page.locator('[data-testid="explorer-schedule-start"]')).toHaveValue(
        "2026-09-18T09:00",
      );
      await page.locator('[data-testid="explorer-schedule-start"]').fill("2026-09-20T09:00");
      await page.locator('[data-testid="explorer-schedule-end"]').fill("2026-09-25T09:00");
      await page.locator('[data-testid="explorer-schedule-save"]').click();
      const confirm = page.locator('[data-testid="explorer-native-confirm"]');
      await expect(confirm).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="explorer-native-confirm-body"]'),
      ).toContainText(/Save schedule publish dates/i);
      await page.locator('[data-testid="explorer-native-confirm-ok"]').click();
      await expect(confirm).toHaveCount(0);
      await expect.poll(() => posted.length).toBe(1);
      expect(posted[0]?.ItemDates?.itemId).toBe("42");
      expect(posted[0]?.ItemDates?.startDate).toBe("09/20/2026 09:00 am");
      expect(posted[0]?.ItemDates?.endDate).toBe("09/25/2026 09:00 am");
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "1",
      );
      await expect(
        page.locator('[data-testid="content-explorer-shell"][data-selected-item-id="42"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toHaveCount(0);
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
      expect(nativeDialogs).toEqual([]);
    },
  );

  test(
    "invalid range stays on the dialog and posts nothing",
    {
      tag: ["@explorer", "@explorer-schedule", "@explorer-single-schedule"],
    },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const posted = await installScheduleRoutes(page);
      await openListing(page);
      await openScheduleDialog(page);
      await page.locator('[data-testid="explorer-schedule-start"]').fill("2026-09-20T09:00");
      await page.locator('[data-testid="explorer-schedule-end"]').fill("2026-09-18T09:00");
      await page.locator('[data-testid="explorer-schedule-save"]').click();
      await expect(
        page.locator('[data-testid="explorer-schedule-dialog-error"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="explorer-schedule-dialog-error"]'),
      ).toContainText(/Removal must be after publish/i);
      await expect(page.locator('[data-testid="explorer-schedule-dialog"]')).toBeVisible();
      expect(posted).toEqual([]);
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "0",
      );
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "blank save stays on the dialog and posts nothing (#7436)",
    {
      tag: ["@explorer", "@explorer-schedule", "@explorer-single-schedule"],
    },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const posted = await installScheduleRoutes(page);
      await openListing(page);
      await openScheduleDialog(page);
      // Empty both dates (Clear dates), then save: refused with a pointer
      // at the separate Clear scheduled dates action; nothing posts.
      await page.locator('[data-testid="explorer-schedule-clear"]').click();
      await page.locator('[data-testid="explorer-schedule-save"]').click();
      await expect(
        page.locator('[data-testid="explorer-schedule-dialog-error"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="explorer-schedule-dialog-error"]'),
      ).toContainText(/Clear scheduled dates/i);
      await expect(page.locator('[data-testid="explorer-schedule-dialog"]')).toBeVisible();
      expect(posted).toEqual([]);
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "0",
      );
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toHaveCount(0);
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "cancel changes nothing",
    {
      tag: ["@explorer", "@explorer-schedule", "@explorer-single-schedule"],
    },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const posted = await installScheduleRoutes(page);
      await openListing(page);
      await openScheduleDialog(page);
      await page.locator('[data-testid="explorer-schedule-start"]').fill("2026-09-20T09:00");
      await page.locator('[data-testid="explorer-schedule-cancel"]').click();
      await expect(
        page.locator('[data-testid="explorer-schedule-dialog"]'),
      ).toHaveCount(0);
      expect(posted).toEqual([]);
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "0",
      );
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toHaveCount(0);
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "keyboard Enter opens the dialog; Escape cancels and returns focus",
    {
      tag: ["@explorer", "@explorer-schedule", "@explorer-single-schedule"],
    },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const posted = await installScheduleRoutes(page);
      await openListing(page);
      const button = page.locator('[data-testid="action-toolbar-item-Schedule"]');
      await expect(button).toBeVisible({ timeout: 15_000 });
      // Keyboard path: focus the toolbar control and activate with Enter.
      await button.focus();
      await page.keyboard.press("Enter");
      const dialog = page.locator('[data-testid="explorer-schedule-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(dialog).toHaveAttribute("role", "dialog");
      await expect(dialog).toHaveAttribute("aria-modal", "true");
      // Form dialog: initial focus lands on the publish-date input.
      await expect(page.locator('[data-testid="explorer-schedule-start"]')).toBeFocused();
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="explorer-schedule-dialog"]',
      });
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden({ timeout: 10_000 });
      expect(posted).toEqual([]);
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "0",
      );
      // Focus returns to the invoking toolbar control on close.
      await expect(button).toBeFocused({ timeout: 10_000 });
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "HTTP 403 names the item and leaves the prior dates intact",
    {
      tag: ["@explorer", "@explorer-schedule", "@explorer-single-schedule"],
    },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const nativeDialogs = trackNativeDialogs(page);
      const posted = await installScheduleRoutes(page, { homeStatus: 403 });
      await openListing(page);
      await openScheduleDialog(page);
      await page.locator('[data-testid="explorer-schedule-start"]').fill("2026-09-20T09:00");
      await page.locator('[data-testid="explorer-schedule-save"]').click();
      const confirm = page.locator('[data-testid="explorer-native-confirm"]');
      await expect(confirm).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="explorer-native-confirm-ok"]').click();
      await expect(confirm).toHaveCount(0);
      const error = page.locator('[data-testid="explorer-server-actions-error"]');
      await expect(error).toBeVisible({ timeout: 10_000 });
      await expect(error).toContainText(/Home \(HTTP 403\)/i);
      await expect(error).toContainText(/Schedule failed/i);
      await expect.poll(() => posted.length).toBe(1);
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "0",
      );
      await expect(
        page.locator('[data-testid="content-explorer-shell"][data-selected-item-id="42"]'),
      ).toBeVisible({ timeout: 10_000 });
      await openScheduleDialog(page);
      await expect(page.locator('[data-testid="explorer-schedule-start"]')).toHaveValue(
        "2026-09-18T09:00",
      );
      await page.locator('[data-testid="explorer-schedule-cancel"]').click();
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
      expect(nativeDialogs).toEqual([]);
    },
  );

  test(
    "HTTP 400 names the item and leaves the prior dates intact (#5944)",
    {
      tag: ["@explorer", "@explorer-schedule", "@explorer-single-schedule"],
    },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const nativeDialogs = trackNativeDialogs(page);
      const posted = await installScheduleRoutes(page, { homeStatus: 400 });
      await openListing(page);
      await openScheduleDialog(page);
      await page.locator('[data-testid="explorer-schedule-start"]').fill("2026-09-20T09:00");
      await page.locator('[data-testid="explorer-schedule-save"]').click();
      const confirm = page.locator('[data-testid="explorer-native-confirm"]');
      await expect(confirm).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="explorer-native-confirm-ok"]').click();
      await expect(confirm).toHaveCount(0);
      const error = page.locator('[data-testid="explorer-server-actions-error"]');
      await expect(error).toBeVisible({ timeout: 10_000 });
      await expect(error).toContainText(/Home \(HTTP 400\)/i);
      await expect(error).toContainText(/Schedule failed/i);
      await expect.poll(() => posted.length).toBe(1);
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "0",
      );
      await expect(
        page.locator('[data-testid="content-explorer-shell"][data-selected-item-id="42"]'),
      ).toBeVisible({ timeout: 10_000 });
      await openScheduleDialog(page);
      await expect(page.locator('[data-testid="explorer-schedule-start"]')).toHaveValue(
        "2026-09-18T09:00",
      );
      await page.locator('[data-testid="explorer-schedule-cancel"]').click();
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
      expect(nativeDialogs).toEqual([]);
    },
  );

  test(
    "Schedule blocked when checked out to another user names the holder and opens no dialog (#7909)",
    {
      tag: ["@explorer", "@explorer-schedule", "@explorer-single-schedule"],
    },
    async ({ page }) => {
      // #7909 (parent #4530): single Schedule preflights the checkout lock
      // before the picker. Home is checked out to Editor2, so the guard
      // names the holder, opens no dialog, and posts nothing.
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const posted = await installScheduleRoutes(page, {
        locked: { 42: "Editor2" },
      });
      await openListing(page);
      const button = page.locator('[data-testid="action-toolbar-item-Schedule"]');
      await expect(button).toBeVisible({ timeout: 15_000 });
      await button.click();
      // No schedule dialog: the guard stops before the picker.
      await expect(
        page.locator('[data-testid="explorer-schedule-dialog"]'),
      ).toHaveCount(0);
      const error = page.locator('[data-testid="explorer-server-actions-error"]');
      await expect(error).toBeVisible({ timeout: 10_000 });
      await expect(error).toContainText(/Cannot schedule Home/i);
      await expect(error).toContainText(/checked out to.*Editor2/i);
      expect(posted).toEqual([]);
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "0",
      );
      // C5 live proof (HARD): capture the blocking message at the
      // assertion point on the passing run.
      await page.screenshot({
        path: "test-results/live-proof-7909-single-schedule-lock.png",
      });
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );
});
