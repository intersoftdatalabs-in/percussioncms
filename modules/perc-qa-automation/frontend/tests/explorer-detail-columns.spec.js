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
 * Explorer detail-list column visibility toggle (#5881 / parent #4530).
 *
 * <p>A Columns menu toggles the resolved display-format columns per
 * operator, persisted client-side in {@code localStorage} with zero new
 * REST traffic. At least one column always stays visible (the last
 * visible checkbox locks on); selection and arrow-key row navigation
 * keep working with hidden columns.</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-detail-columns.spec.js}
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
        id: "c-3",
        name: "Cherry",
        path: "/Sites/Demo/Cherry",
        type: "percPage",
        category: "page",
        accessLevel: "WRITE",
        leaf: true,
      },
      {
        id: "a-1",
        name: "apple",
        path: "/Sites/Demo/apple",
        type: "percPage",
        category: "page",
        accessLevel: "WRITE",
        leaf: true,
      },
      {
        id: "b-2",
        name: "Banana",
        path: "/Sites/Demo/Banana",
        type: "percPage",
        category: "page",
        accessLevel: "WRITE",
        leaf: true,
      },
    ],
    childrenCount: 3,
    startIndex: 0,
  },
};

/**
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<{ listingHits: () => number }>}
 */
async function installColumnsRoutes(page) {
  let listingHits = 0;
  await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
    listingHits += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(LISTING),
    });
  });
  // Synthetic row ids must not hit real identity/checkout lookups (they log
  // server.log ERROR rows for non-GUID ids). Benign empty responses.
  await page.route("**/rest/explorer/identity/batch", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  });
  await page.route("**/rest/editor/items/**/checkout-owner**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        EditorItemLockInfo: {
          itemName: "",
          checkOutUser: "",
          currentUser: "Admin",
          assignmentType: "Reader",
        },
      }),
    });
  });
  await page.route(
    "**/itemmanagement/workflow/getTransitions/**",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ItemStateTransition: {
            transitionTriggers: [],
            commentRequiredTriggers: [],
          },
        }),
      });
    },
  );
  // #9920: view prefs sync to /services/preferences; stub it here so this
  // local-cache spec stays isolated (server sync is proven by
  // explorer-detail-preferences.spec.js).
  await page.route("**/services/preferences**", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          UserPreferenceList: { UserPreference: [] },
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ status: 200, message: "OK" }),
    });
  });
  return { listingHits: () => listingHits };
}

async function openListing(page) {
  await page.goto(explorerSpaUrl(BASE_URL));
  await page.waitForLoadState("networkidle");
  await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="detail-row-c-3"]')).toBeVisible({
    timeout: 20_000,
  });
}

/**
 * @param {import('@playwright/test').Page} page
 */
async function focusedRowTestId(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    return el ? el.getAttribute("data-testid") : null;
  });
}

test.describe("Explorer detail-list column visibility", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "unchecking a column hides its header and cells and persists the choice",
    {
      tag: ["@explorer", "@explorer-detail-columns"],
    },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const routes = await installColumnsRoutes(page);
      await openListing(page);

      await expect(page.locator('[data-testid="detail-col-header-type"]')).toBeVisible();
      await page.locator('[data-testid="detail-columns-toggle"]').click();
      await expect(page.locator('[data-testid="detail-columns-menu"]')).toBeVisible();

      await page.locator('[data-testid="detail-column-toggle-type"]').click();
      await expect(
        page.locator('[data-testid="detail-col-header-type"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="detail-cell-type-c-3"]'),
      ).toHaveCount(0);
      // Name + path stay visible.
      await expect(page.locator('[data-testid="detail-col-header-name"]')).toBeVisible();
      await expect(page.locator('[data-testid="detail-col-header-path"]')).toBeVisible();

      // Persisted per operator in localStorage.
      const stored = await page.evaluate(() =>
        window.localStorage.getItem("perc.explorer.detailColumns.hidden.v1"),
      );
      expect(JSON.parse(stored)).toEqual(["type"]);

      // Fresh page load restores the hidden column (localStorage is
      // origin-scoped, so re-navigation keeps it; a bare reload drops
      // the shell's selected folder and renders no listing).
      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="detail-row-c-3"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="detail-col-header-type"]'),
      ).toHaveCount(0);
      await expect(page.locator('[data-testid="detail-col-header-name"]')).toBeVisible();

      // Client-side only: one fetch per page load, no visibility traffic.
      expect(routes.listingHits()).toBe(2);
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "the last visible column locks on and keyboard nav keeps working",
    {
      tag: ["@explorer", "@explorer-detail-columns"],
    },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      await installColumnsRoutes(page);
      await openListing(page);

      await page.locator('[data-testid="detail-columns-toggle"]').click();
      await page.locator('[data-testid="detail-column-toggle-type"]').click();
      await page.locator('[data-testid="detail-column-toggle-path"]').click();
      await expect(
        page.locator('[data-testid="detail-col-header-path"]'),
      ).toHaveCount(0);

      // Only name remains: its checkbox is disabled and stays checked.
      const nameToggle = page.locator('[data-testid="detail-column-toggle-name"]');
      await expect(nameToggle).toBeDisabled();
      await expect(nameToggle).toBeChecked();
      await nameToggle.click({ force: true });
      await expect(page.locator('[data-testid="detail-col-header-name"]')).toBeVisible();
      await expect(page.locator('[data-testid="detail-cell-name-c-3"]')).toBeVisible();

      // Arrow-key row navigation still moves focus and selection.
      await page.locator('[data-testid="detail-row-c-3"]').focus();
      await page.keyboard.press("ArrowDown");
      expect(await focusedRowTestId(page)).toBe("detail-row-a-1");
      await expect(
        page.locator('[data-testid="content-explorer-shell"][data-selected-item-id="a-1"]'),
      ).toBeVisible({ timeout: 10_000 });

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "keyboard and drag resizing persist the column width across reload (#8115)",
    {
      tag: ["@explorer", "@explorer-detail-columns"],
    },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      await installColumnsRoutes(page);
      await openListing(page);

      // Keyboard: ArrowRight grows the name column by one step from automatic width.
      const handle = page.locator('[data-testid="detail-col-resize-name"]');
      await handle.focus();
      await page.keyboard.press("ArrowRight");
      const header = page.locator('[data-testid="detail-col-header-name"]');
      await expect(header).toHaveAttribute("data-column-width", "176", {
        timeout: 15_000,
      });
      const stored = await page.evaluate(() =>
        window.localStorage.getItem("perc.explorer.detailColumnWidths.v1"),
      );
      expect(JSON.parse(stored)).toEqual({ name: 176 });

      // Drag: pointer-drag the type handle wider; the width follows the pointer.
      const typeHandle = page.locator('[data-testid="detail-col-resize-type"]');
      const box = await typeHandle.boundingBox();
      expect(box).not.toBeNull();
      const startX = box.x + box.width / 2;
      const startY = box.y + box.height / 2;
      await page.mouse.move(startX, startY);
      await page.mouse.down();
      await page.mouse.move(startX + 60, startY, { steps: 5 });
      await page.mouse.up();
      const typeHeader = page.locator('[data-testid="detail-col-header-type"]');
      // The final pointermove commits asynchronously: poll until the
      // override lands instead of reading mid-flush.
      await expect
        .poll(
          async () =>
            Number(
              (await typeHeader.getAttribute("data-column-width")) ?? 0,
            ),
          { timeout: 15_000 },
        )
        .toBeGreaterThan(160);
      const draggedWidth = await typeHeader.getAttribute("data-column-width");
      const storedAfterDrag = await page.evaluate(() =>
        window.localStorage.getItem("perc.explorer.detailColumnWidths.v1"),
      );
      expect(JSON.parse(storedAfterDrag).type).toBe(Number(draggedWidth));

      // A fresh page load restores both widths from the persisted map.
      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await expect(
        page.locator('[data-testid="detail-row-c-3"]'),
      ).toBeVisible({ timeout: 20_000 });
      await expect(
        page.locator('[data-testid="detail-col-header-name"]'),
      ).toHaveAttribute("data-column-width", "176", { timeout: 15_000 });
      await expect(
        page.locator('[data-testid="detail-col-header-type"]'),
      ).toHaveAttribute("data-column-width", String(draggedWidth), {
        timeout: 15_000,
      });

      // Home resets the name column to automatic width.
      await page.locator('[data-testid="detail-col-resize-name"]').focus();
      await page.keyboard.press("Home");
      await expect(
        page.locator('[data-testid="detail-col-header-name"]'),
      ).not.toHaveAttribute("data-column-width", { timeout: 15_000 });

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );
});
