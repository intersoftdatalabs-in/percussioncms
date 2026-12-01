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
 * Playwright surface: #7526 / parent #4530 — bulk workflow transition with
 * comment on the checked multi-selection.
 *
 * <p>Checking two page rows shows the toolbar Workflow group limited to the
 * shared trigger. Activating it opens the bulk-transition dialog (one
 * trigger, one comment): folders are named as skipped and never run, a
 * comment-required trigger blocks a blank comment, confirm reports each
 * row with summary counts (HTTP 403 names the failed row, no
 * whole-selection success claim), and cancel runs nothing.</p>
 *
 * <p>Hermetic listing + workflow mocks (same shape as
 * explorer-bulk-confirm-announce.spec.js) so no seed data is required.</p>
 *
 * <p>Tags: {@code @explorer} {@code @explorer-bulk-workflow} {@code @a11y}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl.py qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-bulk-workflow-transition.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const { explorerSpaUrl } = require("./helpers/explorer-menu-bar");
const {
  isKnownExplorerSitesConsoleNoise,
} = require("./helpers/explorer-copy-item");

const SITES_LISTING = {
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

const TRANSITIONS = {
  ItemStateTransition: {
    itemId: "42",
    stateName: "Draft",
    transitionTriggers: ["Approve"],
    commentRequiredTriggers: ["Approve"],
  },
};

/**
 * @param {import('@playwright/test').Page} page
 */
async function installBulkWorkflowRoutes(page) {
  /** @type {{id: string, comment: string}[]} */
  const transitioned = [];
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
  await page.route("**/rest/explorer/identity/batch", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "[]",
    });
  });
  await page.route("**/services/actions/find/types", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ActionMenuList: [] }),
    });
  });
  await page.route("**/services/actions/find/templates/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ActionMenuList: [] }),
    });
  });
  await page.route(
    "**/services/itemmanagement/workflow/getTransitions/**",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(TRANSITIONS),
      });
    },
  );
  await page.route(
    "**/services/itemmanagement/workflow/transitionWithComments/**",
    async (route) => {
      const url = route.request().url();
      const match = url.match(/transitionWithComments\/([^/?]+)\/([^/?]+)/);
      const id = match ? decodeURIComponent(match[1]) : "";
      const comment = new URL(url).searchParams.get("comment") || "";
      transitioned.push({ id, comment });
      // About is forbidden: the report must name the failed row with the
      // HTTP status instead of claiming whole-selection success.
      const status = id === "43" ? 403 : 200;
      await route.fulfill({
        status,
        contentType: "application/json",
        body: "{}",
      });
      return;
    },
  );
  await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(SITES_LISTING),
    });
  });
  await page.route("**/pathmanagement/path/folder**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ PathItem: [] }),
    });
  });
  return { transitioned };
}

/**
 * @param {import('@playwright/test').Page} page
 */
async function openExplorer(page) {
  await page.goto(explorerSpaUrl(BASE_URL));
  await page.waitForLoadState("networkidle");
  await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
    timeout: 20_000,
  });
}

/**
 * Keyboard-check the two page rows plus the folder row by their checkbox
 * testids, so the dialog also exercises the skipped-folder path.
 * @param {import('@playwright/test').Page} page
 */
async function checkSelectionRows(page) {
  await expect(page.locator('[data-testid="detail-select-42"]')).toBeVisible({
    timeout: 20_000,
  });
  await page.locator('[data-testid="detail-select-42"]').focus();
  await page.keyboard.press("Space");
  await page.locator('[data-testid="detail-select-43"]').focus();
  await page.keyboard.press("Space");
  await page.locator('[data-testid="detail-select-7"]').focus();
  await page.keyboard.press("Space");
}

/**
 * Open the toolbar Workflow group and activate the shared trigger.
 * @param {import('@playwright/test').Page} page
 */
async function activateBulkTransition(page) {
  const group = page.locator('[data-testid="action-toolbar-group-workflow"]');
  await expect(group, "checked rows must show the Workflow toolbar group").toBeVisible({
    timeout: 15_000,
  });
  const trigger = page.locator(
    '[data-testid="action-toolbar-item-workflow-transition:Approve"]',
  );
  await expect(
    trigger,
    "Workflow group must offer the shared Approve trigger",
  ).toBeVisible({ timeout: 10_000 });
  await trigger.click({ force: true });
  const dialog = page.locator('[data-testid="explorer-bulk-workflow-dialog"]');
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await expect(dialog).toHaveAttribute("data-trigger", "Approve");
  return dialog;
}

test.describe("Explorer bulk workflow transition (#7526)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsAdmin(page);
  });

  test(
    "checked rows offer one trigger with one comment and per-item report",
    { tag: ["@explorer", "@explorer-bulk-workflow", "@a11y"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() === "error") pageErrors.push(msg.text());
      });
      const { transitioned } = await installBulkWorkflowRoutes(page);
      await openExplorer(page);
      await checkSelectionRows(page);
      const dialog = await activateBulkTransition(page);

      // Confirm lists eligible rows; the folder row is named as skipped.
      await expect(
        page.locator('[data-testid="explorer-bulk-workflow-items"]'),
      ).toContainText(/Home/);
      await expect(
        page.locator('[data-testid="explorer-bulk-workflow-items"]'),
      ).toContainText(/About/);
      await expect(
        page.locator('[data-testid="explorer-bulk-workflow-skipped"]'),
      ).toContainText(/News/);

      // Comment-required trigger blocks a blank comment: nothing runs.
      await page.locator('[data-testid="explorer-bulk-workflow-confirm"]').click();
      await expect(
        page.locator('[data-testid="explorer-bulk-workflow-comment-error"]'),
      ).toBeVisible({ timeout: 10_000 });
      expect(transitioned).toEqual([]);

      await page
        .locator('[data-testid="explorer-bulk-workflow-comment"]')
        .fill("bulk approve");
      await page.locator('[data-testid="explorer-bulk-workflow-confirm"]').click();

      const summary = page.locator(
        '[data-testid="explorer-bulk-workflow-summary"]',
      );
      await expect(summary).toBeVisible({ timeout: 15_000 });
      await expect(summary).toContainText(/1 transitioned, 1 skipped, 1 failed/);

      const rows = page.locator(
        '[data-testid="explorer-bulk-workflow-report-row"]',
      );
      await expect(rows).toHaveCount(3);
      await expect(rows.nth(0)).toHaveAttribute("data-outcome", "ok");
      await expect(rows.nth(0)).toContainText(/Home/);
      await expect(rows.nth(1)).toHaveAttribute("data-outcome", "failed");
      await expect(rows.nth(1)).toContainText(/About/);
      await expect(rows.nth(1)).toContainText(/HTTP 403/);
      await expect(rows.nth(2)).toHaveAttribute(
        "data-outcome",
        "skipped-folder",
      );
      await expect(rows.nth(2)).toContainText(/News/);

      // One trigger + one comment applied per eligible item.
      expect(transitioned).toEqual([
        { id: "42", comment: "bulk approve" },
        { id: "43", comment: "bulk approve" },
      ]);

      await expect(dialog).toHaveAttribute("role", "dialog");
      await page.screenshot({
        path: "test-results/live-proof-7526-bulk-workflow-transition.png",
      });
      await page.locator('[data-testid="explorer-bulk-workflow-close"]').click();
      await expect(dialog).toHaveCount(0);

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
      const related = pageErrors.filter(
        (text) => !isKnownExplorerSitesConsoleNoise(text),
      );
      expect(related, related.join("\n")).toEqual([]);
    },
  );

  test(
    "Escape cancels the bulk transition with the no-op announcement",
    { tag: ["@explorer", "@explorer-bulk-workflow"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const { transitioned } = await installBulkWorkflowRoutes(page);
      await openExplorer(page);
      await checkSelectionRows(page);
      await activateBulkTransition(page);

      await page.keyboard.press("Escape");
      await expect(
        page.locator('[data-testid="explorer-bulk-workflow-dialog"]'),
      ).toHaveCount(0);
      expect(transitioned).toEqual([]);

      const cancelled = page.locator(
        '[data-testid="explorer-bulk-workflow-cancelled"]',
      );
      await expect(cancelled).toBeVisible({ timeout: 10_000 });
      await expect(cancelled).toHaveAttribute("role", "status");
      await expect(cancelled).toContainText(/nothing was transitioned/i);
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );
});
