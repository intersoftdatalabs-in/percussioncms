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
 * Explorer FastForward {@code EI_Publish_Now} catalog alias (parent #4530).
 *
 * <p>The live CXMAIN catalog seeds {@code EI_Publish_Now} as its own toolbar
 * leaf (FastForward sample-site twin of {@code Publish_Now}, same
 * {@code ../publisher/demandpublishing} URL). It must behave exactly like
 * Publish Now: hidden with no selection, confirmed, then demand-published
 * through the sitemanage REST endpoint — never navigating the SPA to the
 * legacy demandpublishing servlet (which 404s from the SPA route).</p>
 *
 * <p>Tags: {@code @explorer} {@code @explorer-publish}
 * {@code @explorer-ei-publish-now}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-ei-publish-now.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { explorerSpaUrl } = require("./helpers/explorer-menu-bar");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const { trackNativeDialogs } = require("./helpers/native-dialogs");
const { proofScreenshot } = require("./helpers/proof-shot");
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
    ],
    childrenCount: 2,
    startIndex: 0,
  },
};

/** Seed twin of {@code Publish_Now} from RxffTableData.xml (ACTIONID 1012). */
const EI_ALIAS = {
  name: "EI_Publish_Now",
  label: "EI Publish Now",
  sortRank: 351,
  menuType: "MENUITEM",
  url: "../publisher/demandpublishing",
};

/**
 * Appends the FastForward alias to the live CXMAIN catalog when the cell
 * does not seed it, so the surface is deterministic across installs.
 *
 * @param {import("@playwright/test").Page} page
 */
async function ensureEiAliasInCatalog(page) {
  await page.route("**/actions/find**", async (route) => {
    const reqUrl = route.request().url();
    if (/\/actions\/find\/(types|templates)/i.test(reqUrl)) {
      return route.fallback();
    }
    const response = await route.fetch();
    const contentType = response.headers()["content-type"] || "";
    if (!contentType.includes("application/json")) {
      return route.fulfill({ response });
    }
    let body;
    try {
      body = await response.json();
    } catch {
      return route.fulfill({ response });
    }
    const list = Array.isArray(body?.ActionMenu)
      ? body.ActionMenu
      : Array.isArray(body)
        ? body
        : null;
    if (list) {
      const names = new Set(
        list.map((m) => String(m?.name ?? "").toLowerCase()),
      );
      if (!names.has(EI_ALIAS.name.toLowerCase())) {
        list.push(EI_ALIAS);
      }
    }
    return route.fulfill({
      status: response.status(),
      headers: {
        ...response.headers(),
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
  });
}

/**
 * @param {import("@playwright/test").Page} page
 */
async function installPublishRoutes(page) {
  /** @type {string[]} */
  const published = [];
  /** @type {string[]} */
  const legacyDemandPublishing = [];
  page.on("request", (req) => {
    if (req.url().includes("publisher/demandpublishing")) {
      legacyDemandPublishing.push(req.url());
    }
  });
  await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(LISTING),
    });
  });
  const fulfillPublish = async (route) => {
    published.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  };
  await page.route("**/services/sitemanage/publish/page/**", fulfillPublish);
  await page.route("**/services/sitemanage/publish/resource/**", fulfillPublish);
  return { published, legacyDemandPublishing };
}

function eiPublishNowButton(page) {
  return page.locator(
    '[data-testid="action-toolbar-item-EI_Publish_Now"], [data-testid="action-toolbar-item-ei_publish_now"]',
  );
}

async function openListing(page) {
  await page.goto(explorerSpaUrl(BASE_URL));
  await page.waitForLoadState("networkidle");
  await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
    timeout: 20_000,
  });
  const home = page.locator('[data-testid="detail-row-42"][data-row-kind="item"]');
  await expect(home).toBeVisible({ timeout: 20_000 });
  return home;
}

async function selectHome(page) {
  await page.locator('[data-testid="detail-row-42"][data-row-kind="item"]').click();
  await expect(
    page.locator('[data-testid="content-explorer-shell"][data-selected-item-id="42"]'),
  ).toBeVisible({ timeout: 10_000 });
}

test.describe("Explorer FastForward EI Publish Now alias", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await stubMockedItemLookups(page);
    await loginAsAdmin(page);
  });

  test(
    "hidden without selection, then confirms and publishes via REST without legacy navigation",
    { tag: ["@explorer", "@explorer-publish", "@explorer-ei-publish-now"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const nativeDialogs = trackNativeDialogs(page);
      await ensureEiAliasInCatalog(page);
      const { published, legacyDemandPublishing } = await installPublishRoutes(page);
      await openListing(page);
      // No row selected yet: the publish family stays hidden.
      await expect(page.locator('[data-testid="action-toolbar-item-Publish_Now"]')).toHaveCount(0);
      await expect(eiPublishNowButton(page)).toHaveCount(0);
      await selectHome(page);
      const button = eiPublishNowButton(page);
      await expect(button.first()).toBeVisible({ timeout: 15_000 });
      await button.first().click();
      const confirm = page.locator('[data-testid="explorer-native-confirm"]');
      await expect(confirm).toBeVisible({ timeout: 10_000 });
      // Clicking the alias must never leave the SPA route for the legacy servlet.
      await expect(page).not.toHaveURL(/publisher\/demandpublishing/);
      // C5 Live Proof (#4530/#9623): in-app confirm from the EI Publish Now
      // alias on the product Explorer route (no 404 legacy navigation).
      // Committed copy: docs/ai-generated/proofs/issue-4530-ei-publish-now.png
      await proofScreenshot(page, "issue-4530-ei-publish-now.png");
      await page.locator('[data-testid="explorer-native-confirm-ok"]').click();
      await expect(confirm).toHaveCount(0);
      await expect
        .poll(() => published.filter((url) => url.includes("/publish/")).length)
        .toBe(1);
      expect(published.some((url) => url.includes("/publish/page/42"))).toBe(true);
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "1",
      );
      expect(legacyDemandPublishing).toEqual([]);
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
      expect(nativeDialogs).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
    },
  );

  test(
    "cancel publishes nothing and keeps the SPA route",
    { tag: ["@explorer", "@explorer-publish", "@explorer-ei-publish-now"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      const nativeDialogs = trackNativeDialogs(page);
      await ensureEiAliasInCatalog(page);
      const { published, legacyDemandPublishing } = await installPublishRoutes(page);
      await openListing(page);
      await selectHome(page);
      const button = eiPublishNowButton(page);
      await expect(button.first()).toBeVisible({ timeout: 15_000 });
      await button.first().click();
      const confirm = page.locator('[data-testid="explorer-native-confirm"]');
      await expect(confirm).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="explorer-native-confirm-cancel"]').click();
      await expect(confirm).toHaveCount(0);
      await expect(page.locator('[data-testid="explorer-nav"]')).toHaveAttribute(
        "data-list-epoch",
        "0",
      );
      expect(published).toEqual([]);
      expect(legacyDemandPublishing).toEqual([]);
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toHaveCount(0);
      await expect(page).not.toHaveURL(/publisher\/demandpublishing/);
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
      expect(nativeDialogs).toEqual([]);
    },
  );
});
