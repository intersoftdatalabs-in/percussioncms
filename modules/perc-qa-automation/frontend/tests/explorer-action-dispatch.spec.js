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
 * Explorer action dispatcher — no Data Flow HTML navigation.
 *
 * <p>Tags: {@code @explorer-action-dispatch} {@code @explorer}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-action-dispatch.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { explorerSpaUrl } = require("./helpers/explorer-menu-bar");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const { trackNativeDialogs } = require("./helpers/native-dialogs");
const { stubMockedItemLookups } = require("./helpers/explorer-mock-lookups");

test.describe("modern React Content Explorer — action dispatch", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(45_000);
    await stubMockedItemLookups(page);
    await loginAsAdmin(page);
  });

  test(
    "server actions region mounts and Edit does not open CM1 editor",
    { tag: ["@explorer-action-dispatch", "@explorer"] },
    async ({ page }) => {
      const blocked = [];
      page.on("request", (req) => {
        const u = req.url();
        if (
          u.includes("sys_cxSupport/") ||
          u.includes("/cm/sys_cxSupport") ||
          u.includes("checkoutedit.xml") ||
          u.includes("contenteditorurls.html") ||
          u.includes("flushcache.html") ||
          u.includes("navreset.html") ||
          u.includes("demandpublishing") ||
          u.includes("sys_cxItemAssembly") ||
          u.includes("itemassembly.html")
        ) {
          blocked.push(u);
        }
      });

      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="explorer-server-actions"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="action-toolbar"]')).toBeVisible();

      const edit = page.locator('[data-testid="action-toolbar-item-Edit"]');
      if (await edit.isVisible()) {
        await edit.click();
        await expect(page).not.toHaveURL(/view=editor/);
      }

      expect(blocked, `Data Flow HTML must not be requested: ${blocked.join(" ")}`).toEqual(
        [],
      );

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
    },
  );

  test(
    "Publish Now HTTP 200 FORBIDDEN shows an error and does not treat it as published",
    { tag: ["@explorer-action-dispatch", "@explorer"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      const nativeDialogs = trackNativeDialogs(page);
      // H2 QA sites often have no page rows. Inject one leaf so Publish Now
      // can run and the 200 FORBIDDEN intercept can fire (#3451).
      await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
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
              ],
              childrenCount: 1,
              startIndex: 0,
            },
          }),
        });
      });
      await page.route("**/services/sitemanage/publish/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            status: "FORBIDDEN",
            warningMessage: "Publication stopped because of licensing issues",
          }),
        });
      });

      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
        timeout: 20_000,
      });

      const itemRow = page.locator(
        '[data-testid="detail-row-42"][data-row-kind="item"]',
      );
      await expect(itemRow).toBeVisible({ timeout: 20_000 });
      await itemRow.click();
      await expect(
        page.locator(
          '[data-testid="content-explorer-shell"][data-selected-item-id="42"]',
        ),
      ).toBeVisible({ timeout: 10_000 });
      await expect(itemRow).toHaveAttribute("aria-selected", "true");

      const publishNow = page.locator(
        '[data-testid="action-toolbar-item-Publish_Now"], [data-testid="action-toolbar-item-publish_now"]',
      );
      await expect(publishNow.first()).toBeVisible({ timeout: 15_000 });
      await publishNow.first().click();
      const confirm = page.locator('[data-testid="explorer-native-confirm"]');
      await expect(confirm).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="explorer-native-confirm-ok"]').click();
      await expect(confirm).toHaveCount(0);
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toContainText(/FORBIDDEN|licensing|Publication stopped/i);
      await expect(
        page.getByRole("alert").filter({ hasText: /Select a content item first/i }),
      ).toHaveCount(0);
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual(
        [],
      );
      expect(nativeDialogs).toEqual([]);
    },
  );

  test(
    "Take Down HTTP 200 FORBIDDEN shows an error and does not treat it as unpublished",
    { tag: ["@explorer-action-dispatch", "@explorer", "@explorer-takedown"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      // Single-item Take Down confirms through the accessible React
      // TakedownConfirmDialog (shell always provides ctx.confirmTakedown),
      // never a native confirm — record any native dialog so a regression
      // back to window.confirm fails loudly instead of hanging.
      const nativeConfirms = [];
      page.on("dialog", (dialog) => {
        nativeConfirms.push(dialog.message());
        void dialog.dismiss();
      });
      const takenDown = [];
      await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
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
              ],
              childrenCount: 1,
              startIndex: 0,
            },
          }),
        });
      });
      await page.route("**/itemmanagement/item/findLinkedItems/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ArrayList: [] }),
        });
      });
      // Benign lookups so the mocked row id never hits the real server
      // (a lookup for a fake id logs a server ERROR): nothing is checked
      // out, no menus merge, no transitions.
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
      await page.route("**/services/sitemanage/publish/takedown/**", async (route) => {
        takenDown.push(route.request().url());
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            status: "FORBIDDEN",
            warningMessage: "Publication stopped because of licensing issues",
          }),
        });
      });

      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
        timeout: 20_000,
      });

      await expect(
        page.locator('[data-testid="action-toolbar-item-Take_Down"]'),
      ).toHaveCount(0);

      const itemRow = page.locator(
        '[data-testid="detail-row-42"][data-row-kind="item"]',
      );
      await expect(itemRow).toBeVisible({ timeout: 20_000 });
      await itemRow.click();
      await expect(
        page.locator(
          '[data-testid="content-explorer-shell"][data-selected-item-id="42"]',
        ),
      ).toBeVisible({ timeout: 10_000 });

      const takeDown = page.locator(
        '[data-testid="action-toolbar-item-Take_Down"], [data-testid="action-toolbar-item-take_down"]',
      );
      await expect(takeDown.first()).toBeVisible({ timeout: 15_000 });
      await takeDown.first().click();
      // The shell routes single-takedown through the React
      // TakedownConfirmDialog (#6996): confirm there so the mocked
      // HTTP-200-FORBIDDEN path actually fires.
      const confirmDialog = page.locator('[data-testid="explorer-takedown-confirm"]');
      await expect(confirmDialog).toBeVisible({ timeout: 10_000 });
      await expect(confirmDialog).toContainText(/Home/);
      const takedownResponse = page.waitForResponse(
        "**/services/sitemanage/publish/takedown/**",
        { timeout: 15_000 },
      );
      await page.locator('[data-testid="explorer-takedown-confirm-ok"]').click();
      await takedownResponse;
      expect(takenDown.some((url) => url.includes("/takedown/page/42"))).toBe(true);
      await expect(confirmDialog).toHaveCount(0, { timeout: 10_000 });
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toContainText(/FORBIDDEN|licensing|Publication stopped/i);
      await expect(
        page.getByRole("alert").filter({ hasText: /Select a content item first/i }),
      ).toHaveCount(0);
      expect(nativeConfirms).toEqual([]);
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual(
        [],
      );
    },
  );

  test(
    "Take Down blocked when checked out to another user names the holder and fires no takedown (#7879)",
    { tag: ["@explorer-action-dispatch", "@explorer", "@explorer-takedown"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      const nativeConfirms = [];
      page.on("dialog", (dialog) => {
        nativeConfirms.push(dialog.message());
        void dialog.dismiss();
      });
      const takenDown = [];
      await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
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
              ],
              childrenCount: 1,
              startIndex: 0,
            },
          }),
        });
      });
      await page.route("**/itemmanagement/item/findLinkedItems/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ArrayList: [] }),
        });
      });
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
      // Another user holds the checkout: the lock guard (#7879) must stop
      // before the confirm with a clear message naming the holder.
      await page.route("**/rest/editor/items/**/checkout-owner", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            EditorItemLockInfo: {
              itemName: "Home",
              checkOutUser: "Editor2",
              currentUser: "Admin",
              assignmentType: "Reader",
            },
          }),
        });
      });
      await page.route("**/itemmanagement/workflow/getTransitions/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: "{}",
        });
      });
      await page.route("**/services/sitemanage/publish/takedown/**", async (route) => {
        takenDown.push(route.request().url());
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ status: "SUCCESS" }),
        });
      });

      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
        timeout: 20_000,
      });

      const itemRow = page.locator(
        '[data-testid="detail-row-42"][data-row-kind="item"]',
      );
      await expect(itemRow).toBeVisible({ timeout: 20_000 });
      await itemRow.click();
      await expect(
        page.locator(
          '[data-testid="content-explorer-shell"][data-selected-item-id="42"]',
        ),
      ).toBeVisible({ timeout: 10_000 });

      const takeDown = page.locator(
        '[data-testid="action-toolbar-item-Take_Down"], [data-testid="action-toolbar-item-take_down"]',
      );
      await expect(takeDown.first()).toBeVisible({ timeout: 15_000 });
      await takeDown.first().click();
      // No confirm dialog: the guard stops before it.
      await expect(page.locator('[data-testid="explorer-takedown-confirm"]')).toHaveCount(
        0,
        { timeout: 10_000 },
      );
      expect(takenDown).toEqual([]);
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toContainText(/checked out to Editor2/i);
      await page.screenshot({
        path: "test-results/live-proof-7879-explorer-takedown-lock.png",
      });
      await expect(
        page.getByRole("alert").filter({ hasText: /Select a content item first/i }),
      ).toHaveCount(0);
      expect(nativeConfirms).toEqual([]);
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual(
        [],
      );
    },
  );

  test(
    "Publish Now blocked when checked out to another user names the holder and fires no publish (#9876)",
    { tag: ["@explorer-action-dispatch", "@explorer", "@explorer-publish"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      const nativeConfirms = [];
      page.on("dialog", (dialog) => {
        nativeConfirms.push(dialog.message());
        void dialog.dismiss();
      });
      const published = [];
      await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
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
              ],
              childrenCount: 1,
              startIndex: 0,
            },
          }),
        });
      });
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
      // Another user holds the checkout: the single-item Publish Now lock
      // guard (#9876) must stop before the confirm naming the holder.
      await page.route("**/rest/editor/items/**/checkout-owner", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            EditorItemLockInfo: {
              itemName: "Home",
              checkOutUser: "Editor2",
              currentUser: "Admin",
              assignmentType: "Reader",
            },
          }),
        });
      });
      await page.route("**/itemmanagement/workflow/getTransitions/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: "{}",
        });
      });
      const trackPublish = async (route) => {
        published.push(route.request().url());
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ status: "SUCCESS" }),
        });
      };
      await page.route("**/services/sitemanage/publish/page/**", trackPublish);
      await page.route("**/services/sitemanage/publish/resource/**", trackPublish);

      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
        timeout: 20_000,
      });

      const itemRow = page.locator(
        '[data-testid="detail-row-42"][data-row-kind="item"]',
      );
      await expect(itemRow).toBeVisible({ timeout: 20_000 });
      await itemRow.click();
      await expect(
        page.locator(
          '[data-testid="content-explorer-shell"][data-selected-item-id="42"]',
        ),
      ).toBeVisible({ timeout: 10_000 });

      const publishNow = page.locator(
        '[data-testid="action-toolbar-item-Publish_Now"], [data-testid="action-toolbar-item-publish_now"]',
      );
      await expect(publishNow.first()).toBeVisible({ timeout: 15_000 });
      await publishNow.first().click();
      // No confirm dialog: the guard stops before it.
      await expect(page.locator('[data-testid="explorer-native-confirm"]')).toHaveCount(
        0,
        { timeout: 10_000 },
      );
      expect(published).toEqual([]);
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toContainText(/Cannot publish Home: checked out to Editor2/i);
      await page.screenshot({
        path: "test-results/live-proof-9876-explorer-publish-lock.png",
      });
      expect(nativeConfirms).toEqual([]);
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual(
        [],
      );
    },
  );

  test(
    "Stage blocked when checked out to another user names the holder and fires no staging (#7891)",
    { tag: ["@explorer-action-dispatch", "@explorer", "@explorer-staging"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      // No native confirm: single-item Stage shares the bulk dialog
      // chrome (#6530), and the guard stops before it opens.
      const staged = [];
      await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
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
              ],
              childrenCount: 1,
              startIndex: 0,
            },
          }),
        });
      });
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
      // Another user holds the checkout: the lock guard (#7891) must stop
      // before the bulk dialog with a clear message naming the holder.
      await page.route("**/rest/editor/items/**/checkout-owner", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            EditorItemLockInfo: {
              itemName: "Home",
              checkOutUser: "Editor2",
              currentUser: "Admin",
              assignmentType: "Reader",
            },
          }),
        });
      });
      await page.route("**/itemmanagement/workflow/getTransitions/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: "{}",
        });
      });
      const recordStage = async (route) => {
        staged.push(route.request().url());
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ status: "SUCCESS" }),
        });
      };
      await page.route(
        "**/services/sitemanage/publish/page/staging/**",
        recordStage,
      );
      await page.route(
        "**/services/sitemanage/publish/resource/staging/**",
        recordStage,
      );

      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
        timeout: 20_000,
      });

      const itemRow = page.locator(
        '[data-testid="detail-row-42"][data-row-kind="item"]',
      );
      await expect(itemRow).toBeVisible({ timeout: 20_000 });
      await itemRow.click();
      await expect(
        page.locator(
          '[data-testid="content-explorer-shell"][data-selected-item-id="42"]',
        ),
      ).toBeVisible({ timeout: 10_000 });

      const stage = page.locator('[data-testid="action-toolbar-item-Stage"]');
      await expect(stage).toBeVisible({ timeout: 15_000 });
      await stage.click();
      // No bulk dialog: the guard stops before it.
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-dialog"]'),
      ).toHaveCount(0, { timeout: 10_000 });
      expect(staged).toEqual([]);
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toContainText(/checked out to Editor2/i);
      await page.screenshot({
        path: "test-results/live-proof-7891-explorer-stage-lock.png",
      });
      await expect(
        page.getByRole("alert").filter({ hasText: /Select a content item first/i }),
      ).toHaveCount(0);
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual(
        [],
      );
    },
  );

  test(
    "Remove from Staging blocked when checked out to another user names the holder and fires no unstaging (#7891)",
    { tag: ["@explorer-action-dispatch", "@explorer", "@explorer-staging"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      // No native confirm: single-item Remove from Staging shares the
      // bulk dialog chrome (#6530), and the guard stops before it opens.
      const unstaged = [];
      await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "44",
                  name: "Logo",
                  path: "/Assets/Demo/Logo",
                  type: "percImageAsset",
                  category: "asset",
                  accessLevel: "WRITE",
                  leaf: true,
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
          }),
        });
      });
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
      // Another user holds the checkout: the lock guard (#7891) must stop
      // before the bulk dialog with a clear message naming the holder.
      await page.route("**/rest/editor/items/**/checkout-owner", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            EditorItemLockInfo: {
              itemName: "Logo",
              checkOutUser: "Editor2",
              currentUser: "Admin",
              assignmentType: "Reader",
            },
          }),
        });
      });
      await page.route("**/itemmanagement/workflow/getTransitions/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: "{}",
        });
      });
      const recordUnstage = async (route) => {
        unstaged.push(route.request().url());
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ status: "SUCCESS" }),
        });
      };
      await page.route(
        "**/services/sitemanage/publish/takedown/page/staging/**",
        recordUnstage,
      );
      await page.route(
        "**/services/sitemanage/publish/takedown/resource/staging/**",
        recordUnstage,
      );

      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
        timeout: 20_000,
      });

      const assetRow = page.locator(
        '[data-testid="detail-row-44"][data-row-kind="item"]',
      );
      await expect(assetRow).toBeVisible({ timeout: 20_000 });
      await assetRow.click();
      await expect(
        page.locator(
          '[data-testid="content-explorer-shell"][data-selected-item-id="44"]',
        ),
      ).toBeVisible({ timeout: 10_000 });

      const unstage = page.locator(
        '[data-testid="action-toolbar-item-Remove_from_Staging"]',
      );
      await expect(unstage).toBeVisible({ timeout: 15_000 });
      await unstage.click();
      // No bulk dialog: the guard stops before it.
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-dialog"]'),
      ).toHaveCount(0, { timeout: 10_000 });
      expect(unstaged).toEqual([]);
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toContainText(/checked out to Editor2/i);
      await page.screenshot({
        path: "test-results/live-proof-7891-explorer-unstage-lock.png",
      });
      await expect(
        page.getByRole("alert").filter({ hasText: /Select a content item first/i }),
      ).toHaveCount(0);
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual(
        [],
      );
    },
  );

  test(
    "Stage HTTP 200 FORBIDDEN reports the row as failed in the stage dialog and does not refresh",
    { tag: ["@explorer-action-dispatch", "@explorer", "@explorer-staging"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      // No native confirm anymore: single-item Stage shares the bulk
      // dialog chrome (#6530). Dismissing a dialog that never opens
      // would hang the run, so there is no page.on("dialog") handler.
      const staged = [];
      await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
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
              ],
              childrenCount: 1,
              startIndex: 0,
            },
          }),
        });
      });
      // Lock guard (#7891) passes through: nothing is checked out, so the
      // mocked row never hits the real checkout-owner endpoint.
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
      await page.route("**/services/sitemanage/publish/page/staging/**", async (route) => {
        staged.push(route.request().url());
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            status: "FORBIDDEN",
            warningMessage: "Publication stopped because of licensing issues",
          }),
        });
      });
      await page.route(
        "**/services/sitemanage/publish/resource/staging/**",
        async (route) => {
          staged.push(route.request().url());
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              status: "FORBIDDEN",
              warningMessage: "Publication stopped because of licensing issues",
            }),
          });
        },
      );

      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
        timeout: 20_000,
      });

      await expect(page.locator('[data-testid="action-toolbar-item-Stage"]')).toHaveCount(
        0,
      );

      const itemRow = page.locator(
        '[data-testid="detail-row-42"][data-row-kind="item"]',
      );
      await expect(itemRow).toBeVisible({ timeout: 20_000 });
      await itemRow.click();
      await expect(
        page.locator(
          '[data-testid="content-explorer-shell"][data-selected-item-id="42"]',
        ),
      ).toBeVisible({ timeout: 10_000 });

      const stage = page.locator('[data-testid="action-toolbar-item-Stage"]');
      await expect(stage).toBeVisible({ timeout: 15_000 });
      await stage.click();
      const dialog = page.locator('[data-testid="explorer-bulk-stage-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(dialog).toHaveAttribute("data-mode", "stage");
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-items"]'),
      ).toContainText(/Home/);
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-confirm"]'),
      ).toBeFocused();
      await page.locator('[data-testid="explorer-bulk-stage-confirm"]').click();
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-summary"]'),
      ).toContainText(/0 staged, 0 skipped, 1 failed/i, { timeout: 10_000 });
      const rows = page.locator(
        '[data-testid="explorer-bulk-stage-report-row"]',
      );
      await expect(rows).toHaveCount(1);
      await expect(rows.nth(0)).toHaveAttribute("data-outcome", "failed");
      await expect(rows.nth(0)).toContainText(/Home/);
      await expect(rows.nth(0)).toContainText(
        /FORBIDDEN|licensing|Publication stopped/i,
      );
      expect(staged.some((url) => url.includes("/page/staging/42"))).toBe(true);
      await page.locator('[data-testid="explorer-bulk-stage-close"]').click();
      await expect(dialog).toHaveCount(0);
      // FORBIDDEN staged nothing, so the list must not refresh as if a
      // job started and no success banner may appear.
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "0",
      );
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toHaveCount(0);
      await expect(
        page.getByRole("alert").filter({ hasText: /Select a content item first/i }),
      ).toHaveCount(0);
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual(
        [],
      );
    },
  );

  test(
    "Remove from Staging HTTP 200 NOSTAGING_SERVERS on an asset reports the row as failed in the dialog and does not refresh",
    { tag: ["@explorer-action-dispatch", "@explorer", "@explorer-staging"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      // No native confirm anymore: single-item Remove from Staging shares
      // the bulk dialog chrome (#6530), so there is no page.on("dialog").
      const unstaged = [];
      await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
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
                  id: "44",
                  name: "Logo",
                  path: "/Assets/Demo/Logo",
                  type: "percImageAsset",
                  category: "asset",
                  accessLevel: "WRITE",
                  leaf: true,
                },
              ],
              childrenCount: 2,
              startIndex: 0,
            },
          }),
        });
      });
      const unstageForbidden = async (route) => {
        unstaged.push(route.request().url());
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            SitePublishResponse: {
              status: "NOSTAGING_SERVERS",
              warningMessage: "No staging servers are configured.",
            },
          }),
        });
      };
      // Lock guard (#7891) passes through: nothing is checked out, so the
      // mocked rows never hit the real checkout-owner endpoint.
      await page.route("**/rest/editor/items/**/checkout-owner", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            EditorItemLockInfo: {
              itemName: "Logo",
              checkOutUser: "",
              currentUser: "Admin",
              assignmentType: "Reader",
            },
          }),
        });
      });
      await page.route(
        "**/services/sitemanage/publish/takedown/page/staging/**",
        unstageForbidden,
      );
      await page.route(
        "**/services/sitemanage/publish/takedown/resource/staging/**",
        unstageForbidden,
      );

      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
        timeout: 20_000,
      });

      await expect(
        page.locator('[data-testid="action-toolbar-item-Remove_from_Staging"]'),
      ).toHaveCount(0);

      const assetRow = page.locator(
        '[data-testid="detail-row-44"][data-row-kind="item"]',
      );
      await expect(assetRow).toBeVisible({ timeout: 20_000 });
      await assetRow.click();
      await expect(
        page.locator(
          '[data-testid="content-explorer-shell"][data-selected-item-id="44"]',
        ),
      ).toBeVisible({ timeout: 10_000 });

      const unstage = page.locator(
        '[data-testid="action-toolbar-item-Remove_from_Staging"]',
      );
      await expect(unstage).toBeVisible({ timeout: 15_000 });
      await unstage.click();
      const dialog = page.locator('[data-testid="explorer-bulk-stage-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(dialog).toHaveAttribute("data-mode", "unstage");
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-items"]'),
      ).toContainText(/Logo/);
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-confirm"]'),
      ).toBeFocused();
      await page.locator('[data-testid="explorer-bulk-stage-confirm"]').click();
      await expect(
        page.locator('[data-testid="explorer-bulk-stage-summary"]'),
      ).toContainText(/0 removed from staging, 0 skipped, 1 failed/i, {
        timeout: 10_000,
      });
      const rows = page.locator(
        '[data-testid="explorer-bulk-stage-report-row"]',
      );
      await expect(rows).toHaveCount(1);
      await expect(rows.nth(0)).toHaveAttribute("data-outcome", "failed");
      await expect(rows.nth(0)).toContainText(/Logo/);
      await expect(rows.nth(0)).toContainText(/No staging servers|NOSTAGING_SERVERS/i);
      // The asset rides the resource endpoint (QA plan step 7); the page
      // endpoint must stay untouched.
      expect(unstaged.some((url) => url.includes("/takedown/resource/staging/44"))).toBe(
        true,
      );
      expect(unstaged.some((url) => url.includes("/takedown/page/staging"))).toBe(false);
      await page.locator('[data-testid="explorer-bulk-stage-close"]').click();
      await expect(dialog).toHaveCount(0);
      // NOSTAGING_SERVERS removed nothing, so the list must not refresh
      // as if the job started and no success banner may appear.
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "0",
      );
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toHaveCount(0);
      await expect(
        page.getByRole("alert").filter({ hasText: /Select a content item first/i }),
      ).toHaveCount(0);
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual(
        [],
      );
    },
  );

  test(
    "Schedule HTTP 200 FORBIDDEN shows an error and does not treat it as saved",
    { tag: ["@explorer-action-dispatch", "@explorer", "@explorer-schedule"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      const nativeDialogs = trackNativeDialogs(page);
      await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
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
              ],
              childrenCount: 1,
              startIndex: 0,
            },
          }),
        });
      });
      await page.route("**/itemmanagement/item/getitemdates/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ItemDates: { itemId: "42", startDate: "", endDate: "", comments: "" },
          }),
        });
      });
      // Benign lookups so the mocked row id never hits the real server
      // (a lookup for a fake id logs a server ERROR): nothing is checked
      // out, no menus merge, no transitions.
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
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            status: "FORBIDDEN",
            warningMessage: "Publication stopped because of licensing issues",
          }),
        });
      });

      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
        timeout: 20_000,
      });

      await expect(page.locator('[data-testid="action-toolbar-item-Schedule"]')).toHaveCount(
        0,
      );

      const itemRow = page.locator(
        '[data-testid="detail-row-42"][data-row-kind="item"]',
      );
      await expect(itemRow).toBeVisible({ timeout: 20_000 });
      await itemRow.click();
      await expect(
        page.locator(
          '[data-testid="content-explorer-shell"][data-selected-item-id="42"]',
        ),
      ).toBeVisible({ timeout: 10_000 });

      const schedule = page.locator('[data-testid="action-toolbar-item-Schedule"]');
      await expect(schedule).toBeVisible({ timeout: 15_000 });
      await schedule.click();
      await expect(page.locator('[data-testid="explorer-schedule-dialog"]')).toBeVisible({
        timeout: 10_000,
      });
      // Blank saves are refused on the dialog (#7436); set a start date so
      // the save posts and the application-level FORBIDDEN surfaces.
      await page.locator('[data-testid="explorer-schedule-start"]').fill("2026-09-20T09:00");
      await page.locator('[data-testid="explorer-schedule-save"]').click();
      const confirm = page.locator('[data-testid="explorer-native-confirm"]');
      await expect(confirm).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="explorer-native-confirm-ok"]').click();
      await expect(confirm).toHaveCount(0);
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toContainText(/FORBIDDEN|licensing|Publication stopped/i);
      await expect(
        page.getByRole("alert").filter({ hasText: /Select a content item first/i }),
      ).toHaveCount(0);
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual(
        [],
      );
      expect(nativeDialogs).toEqual([]);
    },
  );

  test(
    "Schedule multi-select writes one dialog to each page and shows partial failure",
    { tag: ["@explorer-action-dispatch", "@explorer", "@explorer-schedule"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      const nativeDialogs = trackNativeDialogs(page);
      const posted = [];
      await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "1",
                  name: "Sites",
                  path: "/Sites",
                  type: "folder",
                  category: "folder",
                  leaf: false,
                },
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
              childrenCount: 3,
              startIndex: 0,
            },
          }),
        });
      });
      await page.route("**/itemmanagement/item/getitemdates/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ItemDates: { itemId: "42", startDate: "", endDate: "", comments: "" },
          }),
        });
      });
      // Benign lookups so the mocked row ids never hit the real server
      // (a lookup for a fake id logs a server ERROR): nothing is checked
      // out, no menus merge.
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
        const id = body?.ItemDates?.itemId;
        posted.push(id);
        if (id === "43") {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              status: "FORBIDDEN",
              warningMessage: "Publication stopped because of licensing issues",
            }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ItemDates: body?.ItemDates ?? {} }),
        });
      });

      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
        timeout: 20_000,
      });
      const home = page.locator('[data-testid="detail-row-42"][data-row-kind="item"]');
      await expect(home).toBeVisible({ timeout: 20_000 });
      await home.click();
      await page.locator('[data-testid="detail-select-1"]').check();
      await page.locator('[data-testid="detail-select-42"]').check();
      await page.locator('[data-testid="detail-select-43"]').check();
      const schedule = page.locator('[data-testid="action-toolbar-item-Schedule"]');
      await expect(schedule).toBeVisible({ timeout: 15_000 });
      await schedule.click();
      await expect(page.locator('[data-testid="explorer-schedule-multi"]')).toBeVisible({
        timeout: 10_000,
      });
      await page.locator('[data-testid="explorer-schedule-clear"]').click();
      await page.locator('[data-testid="explorer-schedule-cancel"]').click();
      expect(posted).toEqual([]);
      await schedule.click();
      await expect(page.locator('[data-testid="explorer-schedule-dialog"]')).toBeVisible();
      // Blank saves are refused on the dialog (#7436); set a start date so
      // the multi-select save posts and the partial failure surfaces.
      await page.locator('[data-testid="explorer-schedule-start"]').fill("2026-09-20T09:00");
      await page.locator('[data-testid="explorer-schedule-save"]').click();
      const confirm = page.locator('[data-testid="explorer-native-confirm"]');
      await expect(confirm).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="explorer-native-confirm-body"]'),
      ).toContainText(/every selected item/i);
      await page.locator('[data-testid="explorer-native-confirm-ok"]').click();
      await expect(confirm).toHaveCount(0);
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toContainText(/not saved for every|About|FORBIDDEN|licensing/i, {
        timeout: 10_000,
      });
      expect(posted.sort()).toEqual(["42", "43"]);
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
      expect(nativeDialogs).toEqual([]);
    },
  );

  test(
    "Publishing History shows rows or empty; HTTP 404 and 403 are errors",
    { tag: ["@explorer-action-dispatch", "@explorer", "@explorer-publishing-history"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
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
              ],
              childrenCount: 1,
              startIndex: 0,
            },
          }),
        });
      });
      await page.route("**/itemmanagement/item/pubhistory/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ItemPublishingHistory: [
              {
                server: "prod",
                location: "/index.html",
                revisionId: 3,
                publishedDate: Date.now(),
                operation: "publish",
                status: "SUCCESS",
                contentId: 42,
              },
            ],
          }),
        });
      });

      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
        timeout: 20_000,
      });

      await expect(
        page.locator('[data-testid="action-toolbar-item-Publishing_History"]'),
      ).toHaveCount(0);

      const itemRow = page.locator(
        '[data-testid="detail-row-42"][data-row-kind="item"]',
      );
      await expect(itemRow).toBeVisible({ timeout: 20_000 });
      await itemRow.click();
      await expect(
        page.locator(
          '[data-testid="content-explorer-shell"][data-selected-item-id="42"]',
        ),
      ).toBeVisible({ timeout: 10_000 });

      const history = page.locator(
        '[data-testid="action-toolbar-item-Publishing_History"]',
      );
      await expect(history).toBeVisible({ timeout: 15_000 });
      await history.click();
      await expect(
        page.locator('[data-testid="explorer-publishing-history-dialog"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(page.locator('[data-testid="item-history-table"]')).toBeVisible({
        timeout: 10_000,
      });
      await expect(page.locator('[data-testid="item-history-row"]')).toContainText(
        "prod",
      );

      await page.unroute("**/itemmanagement/item/pubhistory/**");
      await page.route("**/itemmanagement/item/pubhistory/**", async (route) => {
        await route.fulfill({
          status: 404,
          contentType: "application/json",
          body: JSON.stringify({ message: "unknown item" }),
        });
      });
      await page.locator('[data-testid="item-history-id"]').fill("99");
      await page.locator('[data-testid="item-history-lookup"]').click();
      await expect(page.locator('[data-testid="item-history-error"]')).toBeVisible({
        timeout: 10_000,
      });
      await expect(page.locator('[data-testid="item-history-error"]')).toContainText(
        /unknown item|HTTP 404/i,
      );
      await expect(page.locator('[data-testid="item-history-empty"]')).toHaveCount(0);

      await page.unroute("**/itemmanagement/item/pubhistory/**");
      await page.route("**/itemmanagement/item/pubhistory/**", async (route) => {
        await route.fulfill({
          status: 403,
          contentType: "application/json",
          body: JSON.stringify({ message: "forbidden" }),
        });
      });
      await page.locator('[data-testid="item-history-id"]').fill("7");
      await page.locator('[data-testid="item-history-lookup"]').click();
      await expect(page.locator('[data-testid="item-history-error"]')).toBeVisible({
        timeout: 10_000,
      });
      await expect(page.locator('[data-testid="item-history-error"]')).toContainText(
        /forbidden|HTTP 403/i,
      );
      await expect(page.locator('[data-testid="item-history-empty"]')).toHaveCount(0);

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="explorer-publishing-history-dialog"]',
      });
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual(
        [],
      );
    },
  );

  test(
    "Clear scheduled dates confirms empty dates, cancel does not write, folder hides the action",
    { tag: ["@explorer-action-dispatch", "@explorer", "@explorer-clear-schedule"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      const posted = [];
      let cleared = false;
      await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
        const start = cleared ? "" : "09/18/2026 09:00 am";
        const end = cleared ? "" : "09/19/2026 10:00 am";
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "1",
                  name: "Sites",
                  path: "/Sites",
                  type: "folder",
                  category: "folder",
                  leaf: false,
                },
                {
                  id: "42",
                  name: "Home",
                  path: "/Sites/Demo/Home",
                  type: "percPage",
                  category: "page",
                  accessLevel: "WRITE",
                  leaf: true,
                  displayProperties: { startDate: start, endDate: end },
                },
              ],
              childrenCount: 2,
              startIndex: 0,
            },
          }),
        });
      });
      await page.route("**/itemmanagement/item/getitemdates/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ItemDates: {
              itemId: "42",
              startDate: "09/18/2026 09:00 am",
              endDate: "09/19/2026 10:00 am",
              comments: "",
            },
          }),
        });
      });
      // Benign lookups so the mocked row ids never hit the real server
      // (a lookup for a fake id logs a server ERROR): nothing is checked
      // out, no menus merge, no transitions.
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
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: "{}",
        });
      });
      await page.route("**/itemmanagement/item/setitemdates**", async (route) => {
        const body = route.request().postDataJSON();
        posted.push(body);
        cleared = true;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ItemDates: body?.ItemDates ?? {} }),
        });
      });

      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      const folder = page.locator('[data-testid="detail-row-1"][data-row-kind="folder"]');
      await expect(folder).toBeVisible({ timeout: 20_000 });
      await folder.click();
      await expect(
        page.locator('[data-testid="action-toolbar-item-Clear_Scheduled_Dates"]'),
      ).toHaveCount(0);

      const home = page.locator('[data-testid="detail-row-42"][data-row-kind="item"]');
      await expect(home).toBeVisible();
      await expect(page.locator('[data-testid="detail-schedule-dates-42"]')).toContainText(
        "09/18/2026 09:00 am",
      );
      await home.click();
      const clear = page.locator(
        '[data-testid="action-toolbar-item-Clear_Scheduled_Dates"]',
      );
      await expect(clear).toBeVisible({ timeout: 15_000 });
      await clear.click();
      await expect(page.locator('[data-testid="explorer-clear-schedule-dialog"]')).toBeVisible();
      await page.locator('[data-testid="explorer-clear-schedule-cancel"]').click();
      expect(posted).toEqual([]);
      await expect(page.locator('[data-testid="detail-schedule-dates-42"]')).toBeVisible();

      await clear.click();
      await expect(page.locator('[data-testid="explorer-clear-schedule-current"]')).toContainText(
        "09/18/2026 09:00 am",
      );
      await page.locator('[data-testid="explorer-clear-schedule-confirm"]').click();
      await expect(page.locator('[data-testid="explorer-clear-schedule-dialog"]')).toHaveCount(0, {
        timeout: 10_000,
      });
      await expect(page.locator('[data-testid="detail-schedule-dates-42"]')).toHaveCount(0, {
        timeout: 10_000,
      });
      expect(posted).toHaveLength(1);
      expect(posted[0]?.ItemDates?.startDate ?? "").toBe("");
      expect(posted[0]?.ItemDates?.endDate ?? "").toBe("");
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "Clear scheduled dates on a multi-selection uses one accessible confirm, skips folders, and keeps HTTP 409",
    { tag: ["@explorer-action-dispatch", "@explorer", "@explorer-clear-schedule"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      const posted = [];
      const nativeConfirms = [];
      page.on("dialog", (dialog) => {
        // The multi clear confirm is an accessible React dialog (#7633);
        // no native confirm may appear on this flow.
        nativeConfirms.push(dialog.message());
        void dialog.dismiss();
      });
      await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "1",
                  name: "Sites",
                  path: "/Sites",
                  type: "folder",
                  category: "folder",
                  leaf: false,
                },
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
              childrenCount: 3,
              startIndex: 0,
            },
          }),
        });
      });
      // Benign lookups so the mocked row ids never hit the real server
      // (a lookup for a fake id logs a server ERROR): nothing is checked
      // out, no menus merge, no transitions.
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
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: "{}",
        });
      });
      await page.route("**/itemmanagement/item/setitemdates**", async (route) => {
        const body = route.request().postDataJSON();
        const id = body?.ItemDates?.itemId;
        posted.push(body);
        if (id === "43") {
          await route.fulfill({
            status: 409,
            contentType: "application/json",
            body: JSON.stringify({ message: "checked out" }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ItemDates: body?.ItemDates ?? {} }),
        });
      });

      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      const home = page.locator('[data-testid="detail-row-42"][data-row-kind="item"]');
      await expect(home).toBeVisible({ timeout: 20_000 });
      await home.click();
      await page.locator('[data-testid="detail-select-1"]').check();
      await page.locator('[data-testid="detail-select-42"]').check();
      await page.locator('[data-testid="detail-select-43"]').check();
      const clear = page.locator(
        '[data-testid="action-toolbar-item-Clear_Scheduled_Dates"]',
      );
      await expect(clear).toBeVisible({ timeout: 15_000 });
      await clear.click();
      const dialog = page.locator(
        '[data-testid="explorer-clear-schedule-multi-confirm"]',
      );
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(dialog).toHaveAttribute("role", "alertdialog");
      await expect(dialog).toContainText(/Clear start and end publish dates on 2 selected items/i);
      await expect(
        page.locator('[data-testid="explorer-clear-schedule-multi-items"]'),
      ).toContainText(/Home/);
      await expect(
        page.locator('[data-testid="explorer-clear-schedule-multi-items"]'),
      ).toContainText(/About/);
      await expect(
        page.locator('[data-testid="explorer-clear-schedule-multi-cancel"]'),
      ).toBeFocused();
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="explorer-clear-schedule-multi-confirm"]',
      });
      // C5 live proof: capture the passing accessible confirm (#7633).
      await page.screenshot({
        path: "test-results/live-proof-7633-multi-clear-schedule.png",
      });
      // Escape cancels: nothing posts, focus returns to the toolbar control.
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="explorer-clear-schedule-dialog"]'),
      ).toHaveCount(0);
      expect(posted).toEqual([]);
      expect(nativeConfirms).toEqual([]);
      await expect(clear).toBeFocused();

      await clear.click();
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await page
        .locator('[data-testid="explorer-clear-schedule-multi-confirm-ok"]')
        .click();
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toContainText(/Sites|not cleared|About|409|checked out/i, { timeout: 10_000 });
      expect(posted.map((body) => body?.ItemDates?.itemId).sort()).toEqual(["42", "43"]);
      expect(posted.every((body) => (body?.ItemDates?.startDate ?? "") === "")).toBe(true);
      expect(posted.every((body) => (body?.ItemDates?.endDate ?? "") === "")).toBe(true);
      expect(nativeConfirms).toEqual([]);
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "Clear scheduled dates keeps HTTP 400, 403, and 409 on the dialog",
    { tag: ["@explorer-action-dispatch", "@explorer", "@explorer-clear-schedule"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      let status = 400;
      await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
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
                  displayProperties: {
                    startDate: "09/18/2026 09:00 am",
                    endDate: "09/19/2026 10:00 am",
                  },
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
          }),
        });
      });
      await page.route("**/itemmanagement/item/getitemdates/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ItemDates: {
              itemId: "42",
              startDate: "09/18/2026 09:00 am",
              endDate: "09/19/2026 10:00 am",
            },
          }),
        });
      });
      // Benign lookups so the mocked row ids never hit the real server
      // (a lookup for a fake id logs a server ERROR): nothing is checked
      // out, no menus merge, no transitions.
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
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: "{}",
        });
      });
      await page.route("**/itemmanagement/item/setitemdates**", async (route) => {
        await route.fulfill({
          status,
          contentType: "application/json",
          body: JSON.stringify({ message: `blocked ${status}` }),
        });
      });

      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      const home = page.locator('[data-testid="detail-row-42"]');
      await expect(home).toBeVisible({ timeout: 20_000 });
      await home.click();
      const clear = page.locator(
        '[data-testid="action-toolbar-item-Clear_Scheduled_Dates"]',
      );
      for (const code of [400, 403, 409]) {
        status = code;
        await clear.click();
        await expect(
          page.locator('[data-testid="explorer-clear-schedule-dialog"]'),
        ).toBeVisible();
        await page.locator('[data-testid="explorer-clear-schedule-confirm"]').click();
        const alert = page.locator('[data-testid="explorer-clear-schedule-error"]');
        await expect(alert).toBeVisible({ timeout: 10_000 });
        await expect(alert).toContainText(new RegExp(`blocked ${code}|HTTP ${code}`, "i"));
        await expect(page.locator('[data-testid="detail-schedule-dates-42"]')).toBeVisible();
        await page.locator('[data-testid="explorer-clear-schedule-cancel"]').click();
        await expect(
          page.locator('[data-testid="explorer-clear-schedule-dialog"]'),
        ).toHaveCount(0);
      }
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "Clear scheduled dates single dialog: Escape cancels, focus starts on Cancel, empty dates read None (#8956)",
    { tag: ["@explorer-action-dispatch", "@explorer", "@explorer-clear-schedule"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      const posted = [];
      await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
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
              ],
              childrenCount: 1,
              startIndex: 0,
            },
          }),
        });
      });
      await page.route("**/itemmanagement/item/getitemdates/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ItemDates: { itemId: "42", startDate: "", endDate: "", comments: "" },
          }),
        });
      });
      // Benign lookups so the mocked row id never hits the real server
      // (a lookup for a fake id logs a server ERROR), as in the tests above.
      await page.route("**/rest/explorer/identity/batch", async (route) => {
        await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
      });
      await page.route("**/actions/find/templates/**", async (route) => {
        await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
      });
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
        await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
      });
      await page.route("**/itemmanagement/item/setitemdates**", async (route) => {
        const body = route.request().postDataJSON();
        posted.push(body);
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ItemDates: body?.ItemDates ?? {} }),
        });
      });

      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      const home = page.locator('[data-testid="detail-row-42"][data-row-kind="item"]');
      await expect(home).toBeVisible({ timeout: 20_000 });
      await home.click();
      const clear = page.locator(
        '[data-testid="action-toolbar-item-Clear_Scheduled_Dates"]',
      );
      await expect(clear).toBeVisible({ timeout: 15_000 });
      await clear.click();

      const dialog = page.locator('[data-testid="explorer-clear-schedule-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      // GET returned empty dates: the current-dates line reads the None copy.
      await expect(
        page.locator('[data-testid="explorer-clear-schedule-current"]'),
      ).toContainText(/no scheduled dates/i);
      // Destructive confirm starts focus on Cancel, never on Confirm.
      await expect(
        page.locator('[data-testid="explorer-clear-schedule-cancel"]'),
      ).toBeFocused();
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="explorer-clear-schedule-dialog"]',
      });

      // Escape cancels the single-item dialog: nothing is written.
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0, { timeout: 10_000 });
      expect(posted).toEqual([]);
      await expect(clear).toBeVisible();

      // Reopen and confirm: empty dates are posted and the dialog closes.
      await clear.click();
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="explorer-clear-schedule-confirm"]').click();
      await expect(dialog).toHaveCount(0, { timeout: 10_000 });
      expect(posted).toHaveLength(1);
      expect(posted[0]?.ItemDates?.startDate ?? "").toBe("");
      expect(posted[0]?.ItemDates?.endDate ?? "").toBe("");
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );
});
