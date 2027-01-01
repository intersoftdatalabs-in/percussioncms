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
 * Playwright: #9849 / parent #4530 — Content Explorer URL deep-linking and
 * browser history sync ({@code ?path}, {@code ?view}, {@code ?search},
 * {@code ?panel}).
 *
 * <p>Tags: {@code @explorer-url-deep-linking} {@code @explorer} {@code @smoke}</p>
 *
 * <h3>Unattended surface (QA mode)</h3>
 * <pre>
 *   npm run test:surface -- --path tests/explorer-url-deep-linking.spec.js
 *   npm run test:surface -- --tag explorer-url-deep-linking
 *   npm run test:surface:list -- --path tests/explorer-url-deep-linking.spec.js
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const { explorerSpaUrl } = require("./helpers/explorer-menu-bar");

const TAGS = ["@explorer-url-deep-linking", "@explorer", "@smoke"];

const SHELL = '[data-testid="content-explorer-shell"]';
const RECENT_PANEL = '[data-testid="explorer-recent-panel"]';
const RECENT_TOGGLE = '[data-testid="explorer-view-tool-recent"]';
const SEARCH_TOGGLE = '[data-testid="explorer-view-tool-search"]';
const SEARCH_PANEL = '[data-testid="explorer-search-panel"]';
const SEARCH_INPUT = '[data-testid="search-panel-input"]';
const TREE = '[data-testid="explorer-tree"]';
const DETAIL_LIST = '[data-testid="detail-list"]';

const VIEW_CATALOG = {
  ViewDef: [
    { name: "Outbox", label: "Outbox", parentCategory: 1, customView: true },
  ],
};

const NOISE_RE =
  /favicon|Download the React DevTools|ResizeObserver|third-party|Failed to load resource|net::ERR_/i;

function collectJsErrors(page) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error" && !NOISE_RE.test(msg.text())) {
      errors.push(msg.text());
    }
  });
  return errors;
}

function queryParam(page, name) {
  return new URL(page.url()).searchParams.get(name);
}

async function expectQueryParam(page, name, expected) {
  await expect
    .poll(() => queryParam(page, name), { timeout: 15_000 })
    .toBe(expected);
}

async function gotoExplorer(page, url) {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await expect(page.locator(SHELL)).toBeVisible({ timeout: 30_000 });
}

async function stubViewsRoutes(page) {
  await page.route("**/services/views", async (route) => {
    if (route.request().method() !== "GET") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(VIEW_CATALOG),
    });
  });
  await page.route("**/services/views/*/execute", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        children: [
          {
            id: "91",
            title: "Sent page",
            folderPath: "/Sites/Demo",
            type: "page",
          },
        ],
        totalCount: 1,
        startIndex: 1,
        viewName: "Outbox",
      }),
    });
  });
}

test.describe("Explorer URL deep-linking & history sync (#9849 / #4530)", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test(
    "deep link restores folder and panel after reload; panel toggle pushes history",
    { tag: TAGS },
    async ({ page }) => {
      test.setTimeout(120_000);
      const jsErrors = collectJsErrors(page);

      await gotoExplorer(
        page,
        `${explorerSpaUrl(BASE_URL)}&path=%2FSites&panel=recent`,
      );
      const shell = page.locator(SHELL);
      await expect(shell).toHaveAttribute(
        "data-selected-folder-path",
        /\/Sites\/?$/,
        { timeout: 30_000 },
      );
      await expect(page.locator(RECENT_PANEL)).toBeVisible({ timeout: 15_000 });
      expect(queryParam(page, "path")).toBe("/Sites");
      expect(queryParam(page, "panel")).toBe("recent");

      // Reload restores the same folder and open panel from the URL.
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.locator(SHELL)).toBeVisible({ timeout: 30_000 });
      await expect(page.locator(SHELL)).toHaveAttribute(
        "data-selected-folder-path",
        /\/Sites\/?$/,
      );
      await expect(page.locator(RECENT_PANEL)).toBeVisible({ timeout: 15_000 });
      expect(queryParam(page, "panel")).toBe("recent");

      // Closing the panel drops ?panel= with one pushed history entry.
      await page.evaluate(() => {
        window.__explorerUrlSyncMarker = "kept";
      });
      await page.locator(RECENT_TOGGLE).click();
      await expect(page.locator(RECENT_PANEL)).toHaveCount(0);
      await expectQueryParam(page, "panel", null);

      await page.goBack();
      await expect(page.locator(RECENT_PANEL)).toBeVisible({ timeout: 15_000 });
      expect(queryParam(page, "panel")).toBe("recent");
      expect(await page.evaluate(() => window.__explorerUrlSyncMarker)).toBe(
        "kept",
      );

      await page.goForward();
      await expect(page.locator(RECENT_PANEL)).toHaveCount(0);
      await expectQueryParam(page, "panel", null);
      expect(await page.evaluate(() => window.__explorerUrlSyncMarker)).toBe(
        "kept",
      );

      expect(jsErrors, jsErrors.join("\n")).toEqual([]);
      await expectNoSeriousA11yViolations(page, SHELL);
      // Live Proof (#6305): pass-run capture of the restored folder + panel;
      // committed copy under docs/ai-generated/proofs/.
      await page.screenshot({
        path: "test-results/live-proof-9849-explorer-url-deep-linking.png",
      });
    },
  );

  test(
    "folder navigation updates ?path= and Back/Forward walk without reloads",
    { tag: TAGS },
    async ({ page }) => {
      test.setTimeout(120_000);
      const jsErrors = collectJsErrors(page);

      await gotoExplorer(page, explorerSpaUrl(BASE_URL));
      const rootNode = page.locator(
        `${TREE} [data-testid="tree-node-/Sites/"], ${TREE} [data-testid="tree-node-/Sites"]`,
      );
      await expect(rootNode.first()).toBeVisible({ timeout: 30_000 });
      await rootNode.first().click();
      const shell = page.locator(SHELL);
      await expect(shell).toHaveAttribute(
        "data-selected-folder-path",
        /\/Sites\/?$/,
        { timeout: 20_000 },
      );
      await expectQueryParam(page, "path", "/Sites");

      await page.evaluate(() => {
        window.__explorerUrlSyncMarker = "kept";
      });
      const folderRow = page.locator(
        `${DETAIL_LIST} tbody tr[data-item-name="Corporate_Investments"]`,
      );
      await expect(folderRow).toBeVisible({ timeout: 20_000 });
      await folderRow.dblclick({ force: true });
      await expect(shell).toHaveAttribute(
        "data-selected-folder-path",
        /Corporate_?Investments/,
        { timeout: 20_000 },
      );
      await expect
        .poll(async () => queryParam(page, "path"), { timeout: 15_000 })
        .toMatch(/Corporate_?Investments/);
      const navigatedPath = queryParam(page, "path");
      await expect
        .poll(async () => shell.getAttribute("data-selected-folder-path"), {
          timeout: 15_000,
        })
        .toBe(navigatedPath);

      // #9849 erlang-fix P1: folder navigation must not re-root the
      // tree at the selected folder — the /Sites ancestor row and the
      // selected Corporate node stay rendered (pre-fix the tree showed
      // only the empty Corporate folder's children).
      await expect(rootNode.first()).toBeVisible({ timeout: 15_000 });
      await expect(
        page
          .locator(`${TREE} [data-testid^="tree-node-/Sites/Corporate"]`)
          .first(),
      ).toBeVisible({ timeout: 15_000 });

      await page.goBack();
      await expect(shell).toHaveAttribute(
        "data-selected-folder-path",
        /\/Sites\/?$/,
        { timeout: 20_000 },
      );
      await expectQueryParam(page, "path", "/Sites");
      expect(await page.evaluate(() => window.__explorerUrlSyncMarker)).toBe(
        "kept",
      );

      await page.goForward();
      await expect
        .poll(async () => queryParam(page, "path"), { timeout: 15_000 })
        .toBe(navigatedPath);
      expect(await page.evaluate(() => window.__explorerUrlSyncMarker)).toBe(
        "kept",
      );
      // Tree root is still the mount root after Back/Forward (P1).
      await expect(rootNode.first()).toBeVisible({ timeout: 15_000 });
      expect(jsErrors, jsErrors.join("\n")).toEqual([]);
    },
  );

  test(
    "synthesized Inbox ?view= runs, survives reload, and Back restores it (#9849 P2)",
    { tag: TAGS },
    async ({ page }) => {
      test.setTimeout(120_000);
      const jsErrors = collectJsErrors(page);
      // Catalog stub omits Inbox (Outbox only): the tree synthesizes the
      // Inbox leaf, and its execute stub answers any view key. Pre-fix,
      // ?view=Inbox resolved against the raw catalog, was treated as
      // unknown, and was dropped on reload/Back.
      await stubViewsRoutes(page);

      await gotoExplorer(
        page,
        `${explorerSpaUrl(BASE_URL)}&path=%2FSites&view=Inbox`,
      );
      await expect(page.getByTestId("explorer-view-open-91")).toBeVisible({
        timeout: 30_000,
      });
      expect(queryParam(page, "view")).toBe("Inbox");
      await expect(
        page.getByTestId("explorer-views-leaf-Inbox"),
      ).toBeVisible({ timeout: 15_000 });

      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("explorer-view-open-91")).toBeVisible({
        timeout: 30_000,
      });
      expect(queryParam(page, "view")).toBe("Inbox");

      // Folder click pushes a folder-only entry (view cleared); Back
      // restores ?view=Inbox in-page (window marker proves no reload).
      await page.evaluate(() => {
        window.__explorerUrlSyncMarker = "kept";
      });
      await page
        .locator(`${TREE} [data-testid^="tree-node-/Sites/Corporate"]`)
        .first()
        .click();
      await expectQueryParam(page, "view", null);
      expect(await page.evaluate(() => window.__explorerUrlSyncMarker)).toBe(
        "kept",
      );

      await page.goBack();
      await expectQueryParam(page, "view", "Inbox");
      await expect(page.getByTestId("explorer-view-open-91")).toBeVisible({
        timeout: 30_000,
      });
      expect(queryParam(page, "view")).toBe("Inbox");
      expect(await page.evaluate(() => window.__explorerUrlSyncMarker)).toBe(
        "kept",
      );
      expect(jsErrors, jsErrors.join("\n")).toEqual([]);
    },
  );

  test(
    "view deep link runs the view, reload restores it, unknown view falls back",
    { tag: TAGS },
    async ({ page }) => {
      test.setTimeout(120_000);
      const jsErrors = collectJsErrors(page);
      await stubViewsRoutes(page);

      await gotoExplorer(
        page,
        `${explorerSpaUrl(BASE_URL)}&path=%2FSites&view=Outbox`,
      );
      await expect(page.getByTestId("explorer-view-open-91")).toBeVisible({
        timeout: 30_000,
      });
      expect(queryParam(page, "view")).toBe("Outbox");

      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("explorer-view-open-91")).toBeVisible({
        timeout: 30_000,
      });
      expect(queryParam(page, "view")).toBe("Outbox");

      // Unknown view key: dropped from the URL, folder browse stays usable.
      await gotoExplorer(
        page,
        `${explorerSpaUrl(BASE_URL)}&path=%2FSites&view=GhostView`,
      );
      await expectQueryParam(page, "view", null);
      await expect(page.locator(DETAIL_LIST)).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId("explorer-view-results")).toHaveCount(0);

      expect(jsErrors, jsErrors.join("\n")).toEqual([]);
    },
  );

  test(
    "typing search writes ?search= with replace and reload restores the query",
    { tag: TAGS },
    async ({ page }) => {
      test.setTimeout(120_000);
      const jsErrors = collectJsErrors(page);
      const searchPosts = [];
      await page.route(
        "**/services/searchmanagement/search/get/extendedresults**",
        async (route) => {
          if (route.request().method() !== "POST") {
            await route.continue();
            return;
          }
          try {
            const body = route.request().postDataJSON();
            searchPosts.push(
              (body && body.SearchCriteria) || body || {},
            );
          } catch {
            searchPosts.push({});
          }
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              PagedItemPropertiesList: {
                childrenInPage: [],
                childrenCount: 0,
                startIndex: 1,
              },
            }),
          });
        },
      );

      await gotoExplorer(page, explorerSpaUrl(BASE_URL));
      await page.locator(SEARCH_TOGGLE).click();
      await expect(page.locator(SEARCH_PANEL)).toBeVisible({
        timeout: 15_000,
      });
      await expectQueryParam(page, "panel", "search");

      const historyBefore = await page.evaluate(() => window.history.length);
      await page.locator(SEARCH_INPUT).fill("zzqq");
      await expectQueryParam(page, "search", "zzqq");
      // Typing replaces the entry: no new history entry, no execute yet.
      expect(await page.evaluate(() => window.history.length)).toBe(
        historyBefore,
      );
      expect(searchPosts.length).toBe(0);

      // Reload re-seeds the query and re-runs the search once.
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.locator(SEARCH_PANEL)).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.locator(SEARCH_INPUT)).toHaveValue("zzqq");
      await expect(page.locator('[data-testid="search-panel-empty"]')).toBeVisible({
        timeout: 20_000,
      });
      expect(queryParam(page, "search")).toBe("zzqq");
      expect(searchPosts.length).toBeGreaterThan(0);
      expect(searchPosts[0].query).toBe("zzqq");

      expect(jsErrors, jsErrors.join("\n")).toEqual([]);
    },
  );

  test(
    "typing a space within the debounce window replaces, never pushes (#9849 round 2)",
    { tag: TAGS },
    async ({ page }) => {
      test.setTimeout(120_000);
      const jsErrors = collectJsErrors(page);

      await gotoExplorer(
        page,
        `${explorerSpaUrl(BASE_URL)}&path=%2FSites`,
      );
      await page.locator(SEARCH_TOGGLE).click();
      await expect(page.locator(SEARCH_PANEL)).toBeVisible({
        timeout: 15_000,
      });
      await expectQueryParam(page, "panel", "search");

      const historyBefore = await page.evaluate(() => window.history.length);
      // pressSequentially at 10ms/char keeps the space after "zzqq" inside
      // the 250ms debounce burst: serialization trims both drafts to the
      // same key, which pre-fix compared equal against the already-updated
      // previous derived key and pushed an entry. Post-fix the burst is
      // classified against the last synchronized URL and only replaces.
      await page
        .locator(SEARCH_INPUT)
        .pressSequentially("zzqq ww", { delay: 10 });
      await expectQueryParam(page, "search", "zzqq ww");
      expect(await page.evaluate(() => window.history.length)).toBe(
        historyBefore,
      );
      expect(queryParam(page, "search")).toBe("zzqq ww");

      expect(jsErrors, jsErrors.join("\n")).toEqual([]);
    },
  );

  test(
    "Reveal in folder writes only the final entry; Back restores the pre-reveal search (#9849 round 2)",
    { tag: TAGS },
    async ({ page }) => {
      test.setTimeout(120_000);
      const jsErrors = collectJsErrors(page);
      await page.route(
        "**/services/searchmanagement/search/get/extendedresults**",
        async (route) => {
          if (route.request().method() !== "POST") {
            await route.continue();
            return;
          }
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              PagedItemPropertiesList: {
                childrenInPage: [
                  {
                    id: "91",
                    name: "Sent page",
                    title: "Sent page",
                    folderPath: "/Sites/Corporate_Investments",
                    type: "page",
                  },
                ],
                childrenCount: 1,
                startIndex: 1,
              },
            }),
          });
        },
      );

      await gotoExplorer(
        page,
        `${explorerSpaUrl(BASE_URL)}&path=%2FSites`,
      );
      await page.locator(SEARCH_TOGGLE).click();
      await expect(page.locator(SEARCH_PANEL)).toBeVisible({
        timeout: 15_000,
      });
      await expectQueryParam(page, "panel", "search");
      await page.locator(SEARCH_INPUT).fill("zzqq");
      await expectQueryParam(page, "search", "zzqq");
      await page.locator('[data-testid="search-panel-submit"]').click();
      const reveal = page.getByTestId("search-panel-reveal-91");
      await expect(reveal).toBeVisible({ timeout: 20_000 });

      const historyBeforeReveal = await page.evaluate(
        () => window.history.length,
      );
      await reveal.click();
      await expect(page.locator(SEARCH_PANEL)).toHaveCount(0);
      await expectQueryParam(page, "path", "/Sites/Corporate_Investments");
      await expectQueryParam(page, "search", null);
      await expectQueryParam(page, "panel", null);
      // Exactly one push for Reveal: pre-fix an intermediate entry
      // (destination folder + stale ?search=) made it two pushes.
      expect(await page.evaluate(() => window.history.length)).toBe(
        historyBeforeReveal + 1,
      );

      // Back goes straight to the pre-reveal search state in /Sites, not
      // Search reopened in the destination folder (the intermediate entry).
      await page.evaluate(() => {
        window.__explorerUrlSyncMarker = "kept";
      });
      await page.goBack();
      await expectQueryParam(page, "path", "/Sites");
      await expectQueryParam(page, "search", "zzqq");
      await expect(page.locator(SEARCH_PANEL)).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.locator(SEARCH_INPUT)).toHaveValue("zzqq");
      await expect(page.locator(SHELL)).toHaveAttribute(
        "data-selected-folder-path",
        /\/Sites\/?$/,
        { timeout: 20_000 },
      );
      expect(await page.evaluate(() => window.__explorerUrlSyncMarker)).toBe(
        "kept",
      );
      expect(jsErrors, jsErrors.join("\n")).toEqual([]);
    },
  );
});
