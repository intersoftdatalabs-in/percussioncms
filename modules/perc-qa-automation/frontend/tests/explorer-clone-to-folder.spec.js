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
 * Playwright surface: #7527 / parent #4530 — Explorer Clone selected
 * page/asset to another folder with rename on the product route
 * ({@code spa.jsp?entry=explorer}) without {@code rxFolderMutations=1}.
 *
 * <p>Coverage:</p>
 * <ul>
 *   <li>REST: Assets parent exists on H2 (no skip)</li>
 *   <li>UI: ReducedActions Clone of a disposable asset → destination
 *       picker plus new-name field → {@code POST /rest/folders/copy/item}
 *       HTTP 200 then {@code POST /rest/folders/rename/item} HTTP 200</li>
 *   <li>UI: success navigates nothing (source folder stays open) and the
 *       clone appears in the destination list without View→Refresh</li>
 *   <li>UI: a name already used in the destination blocks with a named
 *       error before any further copy POST and stays in the dialog</li>
 *   <li>Must not POST {@code /folders/copy/folder}</li>
 *   <li>Does not clone golden sample pages</li>
 * </ul>
 *
 * <p>Out of scope: same-name Copy (#3656), same-folder New Copy (#5247),
 * folder-tree cloning (wizard scope).</p>
 *
 * <p>Tags: {@code @explorer-clone-to-folder} {@code @explorer} {@code @item}
 * {@code @smoke}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-clone-to-folder.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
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
  isFoldersCopyFolderUrl,
  isFoldersCopyItemUrl,
  isCopyFolderSuccessStatus,
  uniqueCopyItemName,
  seedDisposableEmptyFolder,
  seedDisposableAsset,
  treeRootLocator,
  recycleFolderWithItems,
  isKnownExplorerSitesConsoleNoise,
} = require("./helpers/explorer-copy-item");
const {
  expandExplorerTreeNode,
} = require("./helpers/explorer-sites-list-create");
const { proofScreenshot } = require("./helpers/proof-shot");

const TAGS = ["@explorer-clone-to-folder", "@explorer", "@item", "@smoke"];

/**
 * @param {string} url
 * @returns {boolean}
 */
function isFoldersRenameItemUrl(url) {
  return /\/rest\/folders\/rename\/item(?:\?|$)/i.test(String(url || ""));
}

/**
 * Best-effort async follow-up that never fails the test: the Explorer
 * polls, so network idle is not guaranteed, and fixture cleanup must not
 * fail the suite (same rationale as the void catches in
 * explorer-copy-item.spec.js). The catch body records the outcome so the
 * ignore is explicit, not an empty swallow.
 * @param {Promise<unknown>} task
 * @returns {Promise<void>}
 */
async function settleBestEffort(task) {
  try {
    await task;
  } catch (err) {
    lastSettledError = err instanceof Error ? err.message : String(err);
  }
}

/** @type {string} */
let lastSettledError = "";

/**
 * @param {import("@playwright/test").APIRequestContext} request
 * @param {string} url
 * @returns {Promise<number>}
 */
async function getStatus(request, url) {
  const headers = adminBasicAuthHeaders();
  const res = await request.get(url, { headers });
  return res.status();
}

test.describe("Explorer Clone Item to folder with rename (#7527 / #4530)", () => {
  test(
    "REST: Assets parent exists (no skip)",
    { tag: TAGS },
    async ({ request }) => {
      test.setTimeout(30_000);
      const assetsStatus = await getStatus(request, assetsFolderUrl(BASE_URL));
      expect(
        assetsStatus,
        `H2 demo-sites should expose /Assets; got Assets=${assetsStatus}`,
      ).toBe(200);
    },
  );

  test(
    "UI: Clone selected item to another folder with a new name",
    { tag: TAGS },
    async ({ page, request }) => {
      test.setTimeout(180_000);

      const jsErrors = [];
      page.on("pageerror", (err) => jsErrors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          jsErrors.push(msg.text());
        }
      });

      /** @type {Array<{ url: string, method: string }>} */
      const mutations = [];
      page.on("request", (req) => {
        const url = req.url();
        if (
          (isFoldersCopyFolderUrl(url) ||
            isFoldersCopyItemUrl(url) ||
            isFoldersRenameItemUrl(url)) &&
          req.method() !== "OPTIONS"
        ) {
          mutations.push({ url, method: req.method() });
        }
      });

      const stamp = Date.now();
      const sourceFolderName = uniqueCopyItemName("qa7527src", stamp);
      const destFolderName = uniqueCopyItemName("qa7527dst", stamp);
      const itemName = uniqueCopyItemName("qa7527itm", stamp);
      const cloneName = uniqueCopyItemName("qa7527clone", stamp);
      /** @type {{ path?: string, name?: string, guid?: string } | null} */
      let sourceFolder = null;
      /** @type {{ path?: string, name?: string, guid?: string } | null} */
      let destFolder = null;
      /** @type {{ path?: string, name?: string, guid?: string } | null} */
      let sourceItem = null;

      try {
        const assetsStatus = await getStatus(
          request,
          assetsFolderUrl(BASE_URL),
        );
        expect(
          assetsStatus,
          `H2 Explorer Assets parent must exist; Assets=${assetsStatus}`,
        ).toBe(200);

        destFolder = await seedDisposableEmptyFolder(
          request,
          BASE_URL,
          adminBasicAuthHeaders(),
          { parentPath: "Assets", name: destFolderName },
        );
        sourceFolder = await seedDisposableEmptyFolder(
          request,
          BASE_URL,
          adminBasicAuthHeaders(),
          { parentPath: "Assets", name: sourceFolderName },
        );
        sourceItem = await seedDisposableAsset(
          request,
          BASE_URL,
          adminBasicAuthHeaders(),
          {
            parentPath: String(sourceFolder.path || `/Assets/${sourceFolderName}`),
            name: itemName,
          },
        );
        expect(
          String(sourceItem.name || itemName).startsWith("qa7527"),
          `source item must be this test's qa7527* name, got ${sourceItem.name}`,
        ).toBe(true);

        await loginAsAdmin(page);
        const explorerUrl = explorerProductCopyItemUrl(BASE_URL);
        expect(
          hasRxFolderMutationsQuery(explorerUrl),
          "product route must not set rxFolderMutations=1",
        ).toBe(false);

        await page.goto(explorerUrl, { waitUntil: "networkidle" });
        expect(hasRxFolderMutationsQuery(page.url())).toBe(false);

        const shell = page.locator(`[data-testid="${COPY_TEST_IDS.shell}"]`);
        await expect(shell).toBeVisible({ timeout: 20_000 });
        await expect(
          page.locator(`[data-testid="${COPY_TEST_IDS.tree}"]`),
        ).toBeVisible({ timeout: 20_000 });

        const assetsNode = treeRootLocator(page, "Assets").first();
        await expect(
          assetsNode,
          "H2 Explorer tree must show Assets for Clone Item",
        ).toBeVisible({ timeout: 20_000 });
        await assetsNode.click({ force: true });
        await settleBestEffort(expandExplorerTreeNode(assetsNode));
        const list = page.locator(
          `[data-testid="${COPY_TEST_IDS.detailList}"]`,
        );
        await list.waitFor({ timeout: 15_000 });
        await settleBestEffort(page.waitForLoadState("networkidle"));

        const sourceFolderRow = list.getByText(sourceFolderName, {
          exact: true,
        });
        await expect(
          sourceFolderRow,
          `seeded ${sourceFolderName} must appear under Assets before Clone`,
        ).toBeVisible({ timeout: 20_000 });
        await sourceFolderRow.click();
        const openBtn = page.locator('[data-testid="action-open"]');
        await expect(openBtn).toBeEnabled();
        await openBtn.click();
        await settleBestEffort(page.waitForLoadState("networkidle"));

        const itemRow = list.getByText(sourceItem.name, { exact: true });
        await expect(
          itemRow,
          `seeded item ${sourceItem.name} must appear under ${sourceFolderName}`,
        ).toBeVisible({ timeout: 20_000 });
        await itemRow.click();

        const cloneBtn = page.locator('[data-testid="action-clone"]');
        await expect(cloneBtn).toBeVisible({ timeout: 10_000 });
        await expect(
          cloneBtn,
          `Clone must be enabled for selected item ${sourceItem.name}`,
        ).toBeEnabled();

        const destPath = String(
          destFolder.path || `/Assets/${destFolderName}`,
        );
        const copyRespPromise = page.waitForResponse(
          (res) =>
            isFoldersCopyItemUrl(res.url()) &&
            res.request().method() !== "OPTIONS",
          { timeout: 30_000 },
        );
        const renameRespPromise = page.waitForResponse(
          (res) =>
            isFoldersRenameItemUrl(res.url()) &&
            res.request().method() !== "OPTIONS",
          { timeout: 30_000 },
        );

        await cloneBtn.click();
        const dialog = page.locator(
          '[data-testid="explorer-clone-to-folder"]',
        );
        await expect(dialog).toBeVisible({ timeout: 10_000 });
        await page
          .locator('[data-testid="explorer-clone-dest"]')
          .fill(destPath);
        await page
          .locator('[data-testid="explorer-clone-name"]')
          .fill(cloneName);
        await page.locator('[data-testid="explorer-clone-submit"]').click();

        const copyResp = await copyRespPromise;
        expect(
          isCopyFolderSuccessStatus(copyResp.status()),
          `copy/item expected 200, got ${copyResp.status()} ${copyResp.url()}`,
        ).toBe(true);
        const renameResp = await renameRespPromise;
        expect(
          isCopyFolderSuccessStatus(renameResp.status()),
          `rename/item expected 200, got ${renameResp.status()} ${renameResp.url()}`,
        ).toBe(true);
        const renameBody = String(
          renameResp.request().postData() || "",
        );
        expect(
          renameBody.includes(cloneName),
          `rename/item must carry the new name ${cloneName}: ${renameBody.slice(0, 300)}`,
        ).toBe(true);

        await expect(dialog).toBeHidden({ timeout: 15_000 });

        const folderCopyHits = mutations.filter((m) =>
          isFoldersCopyFolderUrl(m.url),
        );
        expect(
          folderCopyHits,
          `non-folder Clone must not POST copy/folder: ${JSON.stringify(folderCopyHits)}`,
        ).toEqual([]);

        // Success navigates nothing: the source folder stays open and the
        // source row is still selected.
        await expect(
          list.getByText(sourceItem.name, { exact: true }),
          "Clone must not navigate away from the source folder",
        ).toBeVisible({ timeout: 20_000 });

        // The clone appears in the destination list without View→Refresh.
        const tree = page.locator(`[data-testid="${COPY_TEST_IDS.tree}"]`);
        const destNode = tree.locator(`[data-testid*="${destFolderName}"]`).first();
        await expect(
          destNode,
          `destination folder ${destFolderName} must be visible after Clone`,
        ).toBeVisible({ timeout: 15_000 });
        const destTreeItem = destNode.locator('[role="treeitem"]').first();
        if ((await destTreeItem.getAttribute("aria-selected")) !== "true") {
          await destNode.click({ force: true });
        }
        await expect(
          list.getByText(cloneName, { exact: true }),
          `dest list must show the clone ${cloneName} without View→Refresh`,
        ).toBeVisible({ timeout: 20_000 });

        // A colliding name blocks with a named error before any further
        // copy POST and stays in the dialog. Navigate back to the source
        // folder first: the list currently shows the destination.
        const srcNode = tree.locator(`[data-testid*="${sourceFolderName}"]`).first();
        await expect(
          srcNode,
          `source folder ${sourceFolderName} must be visible for the collision check`,
        ).toBeVisible({ timeout: 15_000 });
        const srcTreeItem = srcNode.locator('[role="treeitem"]').first();
        if ((await srcTreeItem.getAttribute("aria-selected")) !== "true") {
          await srcNode.click({ force: true });
        }
        const srcItemRow = list.getByText(sourceItem.name, { exact: true });
        await expect(
          srcItemRow,
          `source item ${sourceItem.name} must be visible again for the collision check`,
        ).toBeVisible({ timeout: 20_000 });
        const copyCountBefore = mutations.filter((m) =>
          isFoldersCopyItemUrl(m.url),
        ).length;
        await srcItemRow.click();
        await expect(cloneBtn).toBeEnabled();
        await cloneBtn.click();
        await expect(dialog).toBeVisible({ timeout: 10_000 });
        await page
          .locator('[data-testid="explorer-clone-dest"]')
          .fill(destPath);
        await page
          .locator('[data-testid="explorer-clone-name"]')
          .fill(cloneName);
        await page.locator('[data-testid="explorer-clone-submit"]').click();
        const cloneError = page.locator(
          '[data-testid="explorer-clone-error"]',
        );
        await expect(cloneError).toBeVisible({ timeout: 15_000 });
        await expect(cloneError).toContainText(cloneName);
        await expect(dialog).toBeVisible({ timeout: 5_000 });
        const copyCountAfter = mutations.filter((m) =>
          isFoldersCopyItemUrl(m.url),
        ).length;
        expect(
          copyCountAfter,
          "collision must block before any further copy POST",
        ).toBe(copyCountBefore);
        await page.locator('[data-testid="explorer-clone-cancel"]').click();
        await expect(dialog).toBeHidden({ timeout: 10_000 });

        await expectNoSeriousA11yViolations(page, {
          scope: `[data-testid="${COPY_TEST_IDS.shell}"]`,
        });

        const relatedConsole = jsErrors.filter(
          (t) => !isKnownExplorerSitesConsoleNoise(t),
        );
        expect(relatedConsole, relatedConsole.join("\n")).toEqual([]);
      } finally {
        if (destFolder && destFolder.path) {
          await settleBestEffort(
            recycleFolderWithItems(
              request,
              BASE_URL,
              adminBasicAuthHeaders(),
              destFolder,
            ),
          );
        }
        if (sourceFolder && sourceFolder.path) {
          await settleBestEffort(
            recycleFolderWithItems(
              request,
              BASE_URL,
              adminBasicAuthHeaders(),
              sourceFolder,
            ),
          );
        }
      }
    },
  );

  test(
    "UI: rename-step failure surfaces the persisted copy with a rename-only retry (#7551)",
    { tag: TAGS },
    async ({ page, request }) => {
      test.setTimeout(180_000);

      const jsErrors = [];
      page.on("pageerror", (err) => jsErrors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          jsErrors.push(msg.text());
        }
      });

      /** @type {Array<{ url: string, method: string }>} */
      const mutations = [];
      page.on("request", (req) => {
        const url = req.url();
        if (
          (isFoldersCopyItemUrl(url) || isFoldersRenameItemUrl(url)) &&
          req.method() !== "OPTIONS"
        ) {
          mutations.push({ url, method: req.method() });
        }
      });

      // Fail only the first rename/item POST: the copy POST succeeds and
      // the server-persisted generated-name copy remains (#7551).
      let renameCalls = 0;
      await page.route(
        (url) => isFoldersRenameItemUrl(url.href || String(url)),
        async (route) => {
          if (route.request().method() === "OPTIONS") {
            await route.continue();
            return;
          }
          renameCalls += 1;
          if (renameCalls === 1) {
            await route.fulfill({
              status: 409,
              contentType: "application/json",
              body: "{}",
            });
            return;
          }
          await route.continue();
        },
      );

      const stamp = Date.now();
      const sourceFolderName = uniqueCopyItemName("qa7551src", stamp);
      const destFolderName = uniqueCopyItemName("qa7551dst", stamp);
      const itemName = uniqueCopyItemName("qa7551itm", stamp);
      const cloneName = uniqueCopyItemName("qa7551clone", stamp);
      /** @type {{ path?: string, name?: string, guid?: string } | null} */
      let sourceFolder = null;
      /** @type {{ path?: string, name?: string, guid?: string } | null} */
      let destFolder = null;
      /** @type {{ path?: string, name?: string, guid?: string } | null} */
      let sourceItem = null;

      try {
        destFolder = await seedDisposableEmptyFolder(
          request,
          BASE_URL,
          adminBasicAuthHeaders(),
          { parentPath: "Assets", name: destFolderName },
        );
        sourceFolder = await seedDisposableEmptyFolder(
          request,
          BASE_URL,
          adminBasicAuthHeaders(),
          { parentPath: "Assets", name: sourceFolderName },
        );
        sourceItem = await seedDisposableAsset(
          request,
          BASE_URL,
          adminBasicAuthHeaders(),
          {
            parentPath: String(sourceFolder.path || `/Assets/${sourceFolderName}`),
            name: itemName,
          },
        );

        await loginAsAdmin(page);
        await page.goto(explorerProductCopyItemUrl(BASE_URL), {
          waitUntil: "networkidle",
        });

        const shell = page.locator(`[data-testid="${COPY_TEST_IDS.shell}"]`);
        await expect(shell).toBeVisible({ timeout: 20_000 });
        const list = page.locator(
          `[data-testid="${COPY_TEST_IDS.detailList}"]`,
        );
        await list.waitFor({ timeout: 15_000 });

        const assetsNode = treeRootLocator(page, "Assets").first();
        await expect(assetsNode).toBeVisible({ timeout: 20_000 });
        await assetsNode.click({ force: true });
        await settleBestEffort(expandExplorerTreeNode(assetsNode));
        await settleBestEffort(page.waitForLoadState("networkidle"));

        const sourceFolderRow = list.getByText(sourceFolderName, {
          exact: true,
        });
        await expect(sourceFolderRow).toBeVisible({ timeout: 20_000 });
        await sourceFolderRow.click();
        const openBtn = page.locator('[data-testid="action-open"]');
        await expect(openBtn).toBeEnabled();
        await openBtn.click();
        await settleBestEffort(page.waitForLoadState("networkidle"));

        const itemRow = list.getByText(sourceItem.name, { exact: true });
        await expect(itemRow).toBeVisible({ timeout: 20_000 });
        await itemRow.click();

        const cloneBtn = page.locator('[data-testid="action-clone"]');
        await expect(cloneBtn).toBeEnabled({ timeout: 10_000 });
        await cloneBtn.click();
        const dialog = page.locator(
          '[data-testid="explorer-clone-to-folder"]',
        );
        await expect(dialog).toBeVisible({ timeout: 10_000 });
        const destPath = String(
          destFolder.path || `/Assets/${destFolderName}`,
        );
        await page
          .locator('[data-testid="explorer-clone-dest"]')
          .fill(destPath);
        await page
          .locator('[data-testid="explorer-clone-name"]')
          .fill(cloneName);
        await page.locator('[data-testid="explorer-clone-submit"]').click();

        // The partial failure names the persisted generated-name copy and
        // stays in the dialog instead of reporting a bare error (#7551).
        const cloneError = page.locator(
          '[data-testid="explorer-clone-error"]',
        );
        await expect(cloneError).toBeVisible({ timeout: 15_000 });
        const errorText = await cloneError.textContent();
        expect(errorText).toMatch(/remains at/i);
        const copyMatch = /remains at (\S+)/i.exec(String(errorText || ""));
        expect(
          copyMatch,
          `partial error must name the persisted copy: ${errorText}`,
        ).not.toBeNull();
        await expect(dialog).toBeVisible({ timeout: 5_000 });

        const copyPosts = () =>
          mutations.filter((m) => isFoldersCopyItemUrl(m.url)).length;
        expect(copyPosts()).toBe(1);
        expect(renameCalls).toBe(1);

        // Rename-only retry targets the persisted copy: no second copy
        // POST, and the dialog closes once the rename lands.
        const retryBtn = page.locator(
          '[data-testid="explorer-clone-retry-rename"]',
        );
        await expect(retryBtn).toBeVisible({ timeout: 10_000 });
        await retryBtn.click();
        await expect(dialog).toBeHidden({ timeout: 15_000 });
        expect(
          renameCalls,
          "retry must resend only the rename",
        ).toBe(2);
        expect(
          copyPosts(),
          "retry must not duplicate the copy",
        ).toBe(1);

        // The retried clone appears in the destination list.
        const tree = page.locator(`[data-testid="${COPY_TEST_IDS.tree}"]`);
        const destNode = tree.locator(`[data-testid*="${destFolderName}"]`).first();
        await expect(destNode).toBeVisible({ timeout: 15_000 });
        const destTreeItem = destNode.locator('[role="treeitem"]').first();
        if ((await destTreeItem.getAttribute("aria-selected")) !== "true") {
          await destNode.click({ force: true });
        }
        await expect(
          list.getByText(cloneName, { exact: true }),
          `retried clone ${cloneName} must appear in the destination list`,
        ).toBeVisible({ timeout: 20_000 });

        // Live proof capture: retried clone visible in the destination
        // list (curated copy refreshed only with PERC_REFRESH_PROOFS=1).
        await proofScreenshot(page, "issue-7551-clone-rename-retry.png");

        await expectNoSeriousA11yViolations(page, {
          scope: `[data-testid="${COPY_TEST_IDS.shell}"]`,
        });

        const relatedConsole = jsErrors.filter(
          (t) => !isKnownExplorerSitesConsoleNoise(t),
        );
        expect(relatedConsole, relatedConsole.join("\n")).toEqual([]);
      } finally {
        await settleBestEffort(page.unrouteAll({ behavior: "wait" }));
        if (destFolder && destFolder.path) {
          await settleBestEffort(
            recycleFolderWithItems(
              request,
              BASE_URL,
              adminBasicAuthHeaders(),
              destFolder,
            ),
          );
        }
        if (sourceFolder && sourceFolder.path) {
          await settleBestEffort(
            recycleFolderWithItems(
              request,
              BASE_URL,
              adminBasicAuthHeaders(),
              sourceFolder,
            ),
          );
        }
      }
    },
  );
});
