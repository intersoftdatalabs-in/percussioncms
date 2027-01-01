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
 * Playwright surface: #4856 / #9805 / parent #4530 — Content → Move selected
 * to folder.
 *
 * One confirm moves checked pages/assets and folders into one folder (folders
 * via move/folder), guards folders from moving into themselves or a
 * descendant, and does not report a partial HTTP failure as full success.
 *
 * Run (QA mode after perc-devctl qa-up):
 * npm run test:surface -- --path tests/explorer-multi-move.spec.js
 */

const { test, expect } = require("@playwright/test");
const {
  loginAsAdmin,
  BASE_URL,
  adminBasicAuthHeaders,
} = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const {
  COPY_TEST_IDS,
  explorerProductCopyItemUrl,
  assetsFolderUrl,
  hasRxFolderMutationsQuery,
  uniqueCopyItemName,
  seedDisposableEmptyFolder,
  seedDisposableAsset,
  recycleFolderWithItems,
  treeRootLocator,
  isKnownExplorerSitesConsoleNoise,
} = require("./helpers/explorer-copy-item");
const {
  isFoldersMoveFolderUrl,
  isFoldersMoveItemUrl,
} = require("./helpers/explorer-move-folder");
const {
  expandExplorerTreeNode,
} = require("./helpers/explorer-sites-list-create");
const { listFolderChildren } = require("./helpers/empty-recycling");

const TAGS = ["@explorer-multi-move", "@explorer", "@item", "@smoke"];

/**
 * @param {import("@playwright/test").APIRequestContext} request
 * @param {string} url
 */
async function getStatus(request, url) {
  const res = await request.get(url, { headers: adminBasicAuthHeaders() });
  return res.status();
}

/**
 * @param {import("@playwright/test").Page} page
 * @param {import("@playwright/test").Locator} list
 * @param {string} name
 */
async function checkRow(page, list, name) {
  const row = list.locator("tr", { hasText: name }).first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  await row.locator('input[type="checkbox"]').check();
  void page;
}

test.describe("Explorer multi-select move to one folder (#4856 / #9805)", () => {
  test(
    "UI: one confirm moves pages and folders, partial failure stays visible",
    { tag: TAGS },
    async ({ page, request }) => {
      test.setTimeout(180_000);
      const jsErrors = [];
      page.on("pageerror", (err) => jsErrors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() === "error") jsErrors.push(msg.text());
      });

      /** @type {string[]} */
      const moveItemUrls = [];
      /** @type {string[]} */
      const moveFolderUrls = [];
      page.on("request", (req) => {
        const url = req.url();
        if (req.method() === "OPTIONS") return;
        if (isFoldersMoveItemUrl(url)) moveItemUrls.push(url);
        if (isFoldersMoveFolderUrl(url)) moveFolderUrls.push(url);
      });

      const stamp = Date.now();
      const sourceName = uniqueCopyItemName("qa4856src", stamp);
      const destName = uniqueCopyItemName("qa4856dst", stamp);
      const folderName = uniqueCopyItemName("qa4856fld", stamp);
      const okName = uniqueCopyItemName("qa4856ok", stamp);
      const missName = uniqueCopyItemName("qa4856miss", stamp);
      /** @type {{ path?: string } | null} */
      let sourceFolder = null;
      /** @type {{ path?: string } | null} */
      let destFolder = null;
      /** @type {{ path?: string } | null} */
      let nestedFolder = null;

      try {
        expect(await getStatus(request, assetsFolderUrl(BASE_URL))).toBe(200);
        destFolder = await seedDisposableEmptyFolder(
          request,
          BASE_URL,
          adminBasicAuthHeaders(),
          { parentPath: "Assets", name: destName },
        );
        sourceFolder = await seedDisposableEmptyFolder(
          request,
          BASE_URL,
          adminBasicAuthHeaders(),
          { parentPath: "Assets", name: sourceName },
        );
        const sourcePath = String(sourceFolder.path || `/Assets/${sourceName}`);
        nestedFolder = await seedDisposableEmptyFolder(
          request,
          BASE_URL,
          adminBasicAuthHeaders(),
          { parentPath: sourcePath, name: folderName },
        );
        await seedDisposableAsset(request, BASE_URL, adminBasicAuthHeaders(), {
          parentPath: sourcePath,
          name: okName,
        });
        await seedDisposableAsset(request, BASE_URL, adminBasicAuthHeaders(), {
          parentPath: sourcePath,
          name: missName,
        });

        let itemMoves = 0;
        await page.route(/\/folders\/move\/item/, async (route) => {
          itemMoves += 1;
          const post = route.request().postData() || "";
          if (itemMoves >= 2 || post.includes(missName)) {
            await route.fulfill({
              status: 404,
              contentType: "application/json",
              body: "{}",
            });
            return;
          }
          await route.continue();
        });

        await loginAsAdmin(page);
        const explorerUrl = explorerProductCopyItemUrl(BASE_URL);
        expect(hasRxFolderMutationsQuery(explorerUrl)).toBe(false);
        await page.goto(explorerUrl, { waitUntil: "networkidle" });
        await expect(
          page.locator(`[data-testid="${COPY_TEST_IDS.shell}"]`),
        ).toBeVisible({ timeout: 20_000 });

        const assetsNode = treeRootLocator(page, "Assets").first();
        await expect(assetsNode).toBeVisible({ timeout: 20_000 });
        await assetsNode.click({ force: true });
        await expandExplorerTreeNode(assetsNode).catch(() => undefined);
        const list = page.locator(`[data-testid="${COPY_TEST_IDS.detailList}"]`);
        await list.waitFor({ timeout: 15_000 });
        await list.getByText(sourceName, { exact: true }).click();
        await page.locator('[data-testid="action-open"]').click();
        await page.waitForLoadState("networkidle").catch(() => undefined);

        await checkRow(page, list, okName);
        await checkRow(page, list, missName);
        await checkRow(page, list, folderName);

        await page.locator('[data-testid="explorer-menu-content"]').click();
        await page.locator('[data-testid="explorer-multi-move"]').click();
        const destInput = page.locator('[data-testid="explorer-move-dest-input"]');
        await expect(destInput).toBeVisible();
        await destInput.fill(String(destFolder.path || `/Assets/${destName}`));
        await page.locator('[data-testid="explorer-move-dest-ok"]').click();

        const result = page.locator('[data-testid="explorer-multi-move-result"]');
        await expect(result).toBeVisible({ timeout: 30_000 });
        await expect(result).toHaveAttribute("data-outcome", "partial");
        await expect(result).toContainText(folderName);
        await expect(result).toContainText(missName);
        expect(
          moveFolderUrls.length,
          "checked folders are moved via move/folder",
        ).toBeGreaterThanOrEqual(1);
        expect(moveItemUrls.length).toBeGreaterThanOrEqual(1);
        await expect(result).toContainText("Moved:");
        const destChildren = await listFolderChildren(
          request,
          BASE_URL,
          adminBasicAuthHeaders(),
          String(destFolder.path || `/Assets/${destName}`),
        );
        expect(destChildren.map((c) => String(c.name || ""))).toContain(
          folderName,
        );

        await expectNoSeriousA11yViolations(page, {
          scope: `[data-testid="${COPY_TEST_IDS.shell}"]`,
        });
        const relatedConsole = jsErrors.filter(
          (text) => !isKnownExplorerSitesConsoleNoise(text),
        );
        expect(relatedConsole, relatedConsole.join("\n")).toEqual([]);
        void nestedFolder;
      } finally {
        if (destFolder && destFolder.path) {
          await recycleFolderWithItems(
            request,
            BASE_URL,
            adminBasicAuthHeaders(),
            destFolder,
          ).catch(() => undefined);
        }
        if (sourceFolder && sourceFolder.path) {
          await recycleFolderWithItems(
            request,
            BASE_URL,
            adminBasicAuthHeaders(),
            sourceFolder,
          ).catch(() => undefined);
        }
      }
    },
  );

  test(
    "UI: a folder cannot be moved into itself or a descendant",
    { tag: TAGS },
    async ({ page, request }) => {
      test.setTimeout(180_000);
      const jsErrors = [];
      page.on("pageerror", (err) => jsErrors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() === "error") jsErrors.push(msg.text());
      });

      /** @type {string[]} */
      const moveUrls = [];
      page.on("request", (req) => {
        const url = req.url();
        if (req.method() === "OPTIONS") return;
        if (
          isFoldersMoveItemUrl(url) ||
          isFoldersMoveFolderUrl(url)
        ) {
          moveUrls.push(url);
        }
      });

      const stamp = Date.now();
      const sourceName = uniqueCopyItemName("qa9805src", stamp);
      const nestedName = uniqueCopyItemName("qa9805nest", stamp);
      /** @type {{ path?: string } | null} */
      let sourceFolder = null;
      /** @type {{ path?: string } | null} */
      let nestedFolder = null;

      try {
        expect(await getStatus(request, assetsFolderUrl(BASE_URL))).toBe(200);
        sourceFolder = await seedDisposableEmptyFolder(
          request,
          BASE_URL,
          adminBasicAuthHeaders(),
          { parentPath: "Assets", name: sourceName },
        );
        const sourcePath = String(
          sourceFolder.path || `/Assets/${sourceName}`,
        ).replace(/\/+$/, "");
        nestedFolder = await seedDisposableEmptyFolder(
          request,
          BASE_URL,
          adminBasicAuthHeaders(),
          { parentPath: sourcePath, name: nestedName },
        );
        const nestedPath = String(
          nestedFolder.path || `${sourcePath}/${nestedName}`,
        ).replace(/\/+$/, "");

        await loginAsAdmin(page);
        const explorerUrl = explorerProductCopyItemUrl(BASE_URL);
        expect(hasRxFolderMutationsQuery(explorerUrl)).toBe(false);
        await page.goto(explorerUrl, { waitUntil: "networkidle" });
        await expect(
          page.locator(`[data-testid="${COPY_TEST_IDS.shell}"]`),
        ).toBeVisible({ timeout: 20_000 });

        const assetsNode = treeRootLocator(page, "Assets").first();
        await expect(assetsNode).toBeVisible({ timeout: 20_000 });
        await assetsNode.click({ force: true });
        await expandExplorerTreeNode(assetsNode).catch(() => undefined);
        const list = page.locator(`[data-testid="${COPY_TEST_IDS.detailList}"]`);
        await list.waitFor({ timeout: 15_000 });
        await list.getByText(sourceName, { exact: true }).click();
        await page.locator('[data-testid="action-open"]').click();
        await page.waitForLoadState("networkidle").catch(() => undefined);

        await checkRow(page, list, nestedName);
        await page.locator('[data-testid="explorer-menu-content"]').click();
        await page.locator('[data-testid="explorer-multi-move"]').click();
        const destInput = page.locator('[data-testid="explorer-move-dest-input"]');
        await expect(destInput).toBeVisible();
        await destInput.fill(nestedPath);
        await page.locator('[data-testid="explorer-move-dest-ok"]').click();

        const result = page.locator('[data-testid="explorer-multi-move-result"]');
        await expect(result).toBeVisible({ timeout: 30_000 });
        await expect(result).toHaveAttribute("data-outcome", "none");
        await expect(result).toContainText(nestedName);
        await expect(result).toContainText(
          "Cannot move a folder into itself or one of its subfolders",
        );
        expect(moveUrls, "cycle-guarded folder move posts nothing").toEqual([]);

        await expectNoSeriousA11yViolations(page, {
          scope: `[data-testid="${COPY_TEST_IDS.shell}"]`,
        });
        const relatedConsole = jsErrors.filter(
          (text) => !isKnownExplorerSitesConsoleNoise(text),
        );
        expect(relatedConsole, relatedConsole.join("\n")).toEqual([]);
      } finally {
        if (sourceFolder && sourceFolder.path) {
          await recycleFolderWithItems(
            request,
            BASE_URL,
            adminBasicAuthHeaders(),
            sourceFolder,
          ).catch(() => undefined);
        }
        void nestedFolder;
      }
    },
  );
});
