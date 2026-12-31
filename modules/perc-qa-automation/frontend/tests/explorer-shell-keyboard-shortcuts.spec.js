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
 * Content Explorer keyboard accessibility (#9714, parent #4530).
 *
 * <p>Covers the ActionToolbar open-dropdown character type-ahead (prefix
 * match, disabled skip, wrap-around, pause buffer reset) and the shell
 * document-level shortcuts: Ctrl+F / Cmd+F focus Search, F2 rename prompt,
 * Delete recycle confirm, F5 refresh, and typing/input/modal suppression.</p>
 *
 * <p>Tags: {@code @explorer} {@code @explorer-keyboard-shortcuts}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-shell-keyboard-shortcuts.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { explorerSpaUrl } = require("./helpers/explorer-menu-bar");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const { stubMockedItemLookups } = require("./helpers/explorer-mock-lookups");

const KB_MENU = {
  ActionMenu: [
    {
      id: 9_714_001,
      name: "kb_menu",
      label: "Keyboard Menu",
      sortRank: 1,
      menuType: "MENU",
      children: [
        {
          id: 9_714_011,
          name: "kb_alpha",
          label: "Alpha",
          sortRank: 1,
          menuType: "MENUITEM",
        },
        {
          id: 9_714_012,
          name: "slot_add",
          label: "Add to slot",
          sortRank: 2,
          menuType: "MENUITEM",
        },
        {
          id: 9_714_013,
          name: "kb_beta",
          label: "Beta",
          sortRank: 3,
          menuType: "MENUITEM",
        },
        {
          id: 9_714_014,
          name: "kb_gamma",
          label: "Gamma",
          sortRank: 4,
          menuType: "MENUITEM",
        },
        {
          id: 9_714_015,
          name: "kb_alpine",
          label: "Alpine",
          sortRank: 5,
          menuType: "MENUITEM",
        },
      ],
    },
  ],
};

const ITEM = {
  id: "9714",
  name: "Home",
  path: "/Assets/Home",
  type: "percSimpleTextAsset",
  category: "ASSET",
  accessLevel: "WRITE",
  leaf: true,
};

async function installRoutes(page) {
  // Benign lookups so the mocked row id never hits the real server for
  // checkout owner / templates / workflow transitions / identity batch
  // (fake ids log server ERROR and trip the console-clean assertion).
  await stubMockedItemLookups(page);
  await page.route("**/rest/explorer/identity/batch", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  });
  await page.route("**/actions/find**", async (route) => {
    const reqUrl = route.request().url();
    if (/\/actions\/find\/(types|templates)/i.test(reqUrl)) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ActionMenuList: [] }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(KB_MENU),
    });
  });
  await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        PagedItemList: {
          childrenInPage: [ITEM],
          childrenCount: 1,
          startIndex: 0,
        },
        PathItem: [ITEM],
      }),
    });
  });
}

function collectPageErrors(page) {
  const errors = [];
  page.on("pageerror", (err) =>
    errors.push(String(err && err.message ? err.message : err)),
  );
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (
      /Failed to load resource: the server responded with a status of (404|400)/i.test(
        text,
      )
    ) {
      return;
    }
    errors.push(text);
  });
  return errors;
}

async function openExplorer(page) {
  await page.goto(explorerSpaUrl(BASE_URL));
  await page.waitForLoadState("networkidle");
  await expect(
    page.locator('[data-testid="content-explorer-shell"]'),
  ).toBeVisible({ timeout: 20_000 });
}

test.describe("Content Explorer keyboard shortcuts (#9714)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "ActionToolbar dropdown type-ahead moves focus with wrap and pause reset",
    { tag: ["@explorer", "@explorer-keyboard-shortcuts"] },
    async ({ page }) => {
      const pageErrors = collectPageErrors(page);
      await installRoutes(page);
      await openExplorer(page);

      const parent = page.locator('[data-testid="action-toolbar-item-kb_menu"]');
      await expect(parent).toBeVisible({ timeout: 20_000 });
      await parent.click();
      const menu = page.locator('[data-testid="action-toolbar-menu-kb_menu"]');
      await expect(menu).toBeVisible();
      await expect(
        page.locator('[data-testid="action-toolbar-item-kb_alpha"]'),
      ).toBeFocused();

      // Single printable key moves to the next enabled item with that prefix.
      await page.keyboard.press("b");
      await expect(
        page.locator('[data-testid="action-toolbar-item-kb_beta"]'),
      ).toBeFocused();

      // Pause clears the buffer. Disabled slot-only child "Add to slot" is
      // skipped; "a" lands on the next enabled A item (Alpine).
      await page.waitForTimeout(1_300);
      await page.keyboard.press("a");
      await expect(
        page.locator('[data-testid="action-toolbar-item-kb_alpine"]'),
      ).toBeFocused();

      // Pause past the ~1s buffer window, then "a" on the last item wraps to Alpha.
      await page.waitForTimeout(1_300);
      await page.keyboard.press("a");
      await expect(
        page.locator('[data-testid="action-toolbar-item-kb_alpha"]'),
      ).toBeFocused();

      // Pause, then "g" jumps to Gamma (stale "a" would make "ag" match nothing).
      await page.waitForTimeout(1_300);
      await page.keyboard.press("g");
      await expect(
        page.locator('[data-testid="action-toolbar-item-kb_gamma"]'),
      ).toBeFocused();

      await page.screenshot({
        path: "test-results/live-proof-9714-dropdown-type-ahead.png",
      });

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "shell F2/F5/Delete/Ctrl+F shortcuts respect inputs and open dialogs",
    { tag: ["@explorer", "@explorer-keyboard-shortcuts"] },
    async ({ page }) => {
      const pageErrors = collectPageErrors(page);
      await installRoutes(page);
      await openExplorer(page);

      const row = page.locator('[data-testid="detail-row-9714"]');
      await expect(row).toBeVisible({ timeout: 20_000 });
      await row.click();
      await expect(
        page.locator(
          '[data-testid="content-explorer-shell"][data-selected-item-id="9714"]',
        ),
      ).toBeVisible({ timeout: 10_000 });

      // Delete opens the recycle confirm; the modal suppresses F2 and Ctrl+F.
      await page.keyboard.press("Delete");
      const confirm = page.locator('[data-testid="explorer-delete-confirm"]');
      await expect(confirm).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="explorer-delete-confirm-cancel"]').focus();
      await page.keyboard.press("F2");
      await page.keyboard.press("Control+f");
      await expect(
        page.locator('[data-testid="explorer-rename-item-prompt"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="explorer-search-panel"]'),
      ).toHaveCount(0);
      await page.locator('[data-testid="explorer-delete-confirm-cancel"]').click();
      await expect(confirm).toHaveCount(0);

      // F2 opens the rename prompt; Escape cancels it without a request.
      await row.focus();
      await page.keyboard.press("F2");
      await expect(
        page.locator('[data-testid="explorer-rename-item-prompt"]'),
      ).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="explorer-rename-item-prompt-cancel"]').click();
      await expect(
        page.locator('[data-testid="explorer-rename-item-prompt"]'),
      ).toHaveCount(0);

      // F5 refreshes the list/tree epoch.
      const nav = page.locator('[data-testid="explorer-nav"]');
      const beforeEpoch = Number(await nav.getAttribute("data-list-epoch"));
      await page.keyboard.press("F5");
      await expect
        .poll(async () => Number(await nav.getAttribute("data-list-epoch")), {
          timeout: 10_000,
        })
        .toBeGreaterThan(beforeEpoch);

      // Ctrl+F opens Search and focuses the query input; keys typed there are
      // not intercepted as shell shortcuts.
      await page.keyboard.press("Control+f");
      const input = page.locator('[data-testid="search-panel-input"]');
      await expect(input).toBeVisible({ timeout: 10_000 });
      await expect(input).toBeFocused();
      await page.keyboard.type("Home");
      await page.keyboard.press("Delete");
      await expect(
        page.locator('[data-testid="explorer-delete-confirm"]'),
      ).toHaveCount(0);
      await page.keyboard.press("F2");
      await expect(
        page.locator('[data-testid="explorer-rename-item-prompt"]'),
      ).toHaveCount(0);
      await expect(input).toHaveValue("Home");

      await page.screenshot({
        path: "test-results/live-proof-9714-shell-shortcuts.png",
      });

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );
});
