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
 * Playwright spec: T092e / Edge Cases #11 — network failure mid-action.
 *
 * <p>Drives the modern Content Explorer against the live H2 QA cell:
 * seeds a disposable asset under Assets, cuts it onto the clipboard, opens
 * the destination folder, and lets the real paste flow issue
 * {@code POST /rest/folders/move/item}. The first request is aborted at
 * the browser network layer (no server write); the spec asserts:</p>
 * <ol>
 *   <li>No data corruption in either folder (server still has the source
 *       asset and the destination is empty).</li>
 *   <li>The clipboard summary view renders a failure row for the source
 *       item without a {@code data-conflict} marker (transport failure,
 *       not a 409).</li>
 *   <li>After the network is restored, retrying the cut+paste in the same
 *       browser session succeeds and moves the asset exactly once.</li>
 * </ol>
 *
 * <p>Run from <code>modules/perc-qa-automation/frontend</code>:</p>
 * <pre>
 *   npm run test:surface -- --path tests/us8-edge-cases-network-failure.spec.js
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const {
  loginAsAdmin,
  BASE_URL,
  adminBasicAuthHeaders,
} = require("./helpers/auth");
const {
  PASTE_TEST_IDS,
  explorerProductPasteUrl,
  assetsFolderUrl,
  hasRxFolderMutationsQuery,
  uniquePasteName,
  seedDisposableEmptyFolder,
  seedDisposableAsset,
  recycleFolderWithItems,
  treeRootLocator,
  isKnownExplorerSitesConsoleNoise,
} = require("./helpers/explorer-paste-clipboard");
const {
  isFoldersMoveItemUrl,
} = require("./helpers/explorer-move-folder");
const {
  openContentMenu,
} = require("./helpers/explorer-sites-list-create");
const { listFolderChildren } = require("./helpers/empty-recycling");

function folderContainsName(rows, name) {
  return rows.some((row) => String(row.name || row.Name || "") === String(name));
}

test.describe("T092e / Edge Cases #11 — network failure mid-action", () => {
  test("aborted cut+paste surfaces recoverable failure row; retry after restore moves item once", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);

    const pageErrors = [];
    const consoleErrors = [];
    const relatedHttp5xx = [];
    page.on("pageerror", (err) => pageErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("response", (res) => {
      if (res.status() >= 500) {
        relatedHttp5xx.push(`${res.status()} ${res.request().method()} ${res.url()}`);
      }
    });

    const stamp = Date.now();
    const sourceFolderName = uniquePasteName("qa8955src", stamp);
    const destFolderName = uniquePasteName("qa8955dst", stamp);
    const itemName = uniquePasteName("qa8955itm", stamp);
    const headers = adminBasicAuthHeaders();
    /** @type {{ path?: string, name?: string, guid?: string } | null} */
    let sourceFolder = null;
    /** @type {{ path?: string, name?: string, guid?: string } | null} */
    let destFolder = null;
    /** @type {{ path?: string, name?: string, guid?: string } | null} */
    let sourceItem = null;

    try {
      const assetsStatus = await request.get(assetsFolderUrl(BASE_URL), {
        headers,
      });
      expect(
        assetsStatus.status(),
        "H2 Explorer Assets parent must exist",
      ).toBe(200);

      destFolder = await seedDisposableEmptyFolder(request, BASE_URL, headers, {
        parentPath: "Assets",
        name: destFolderName,
      });
      sourceFolder = await seedDisposableEmptyFolder(
        request,
        BASE_URL,
        headers,
        { parentPath: "Assets", name: sourceFolderName },
      );
      sourceItem = await seedDisposableAsset(request, BASE_URL, headers, {
        parentPath: String(sourceFolder.path || `/Assets/${sourceFolderName}`),
        name: itemName,
      });

      await loginAsAdmin(page);
      const explorerUrl = explorerProductPasteUrl(BASE_URL);
      expect(hasRxFolderMutationsQuery(explorerUrl)).toBe(false);
      await page.goto(explorerUrl, { waitUntil: "networkidle" });

      const tree = page.locator(`[data-testid="${PASTE_TEST_IDS.tree}"]`);
      const list = page.locator(`[data-testid="${PASTE_TEST_IDS.detailList}"]`);
      const panel = page.locator(
        `[data-testid="${PASTE_TEST_IDS.clipboardPanel}"]`,
      );
      const summary = page.locator('[data-testid="clipboard-summary"]');
      const pasteBtn = page.locator('[data-testid="clipboard-paste"]');
      const assetsNode = treeRootLocator(page, "Assets").first();
      const destNode = tree
        .locator(`[data-testid*="${destFolderName}"]`)
        .first();

      await expect(
        page.locator(`[data-testid="${PASTE_TEST_IDS.shell}"]`),
      ).toBeVisible({ timeout: 20_000 });
      await expect(assetsNode).toBeVisible({ timeout: 20_000 });
      async function clickTreeNode(node) {
        await node.locator('[role="treeitem"]').first().click({ force: true });
      }

      async function ensureExpanded(node) {
        const row = node.locator('[role="treeitem"]').first();
        if ((await row.getAttribute("aria-expanded")) !== "true") {
          await node.locator('[aria-hidden="true"]').first().click();
        }
        await expect(row).toHaveAttribute("aria-expanded", "true", {
          timeout: 10_000,
        });
        await page.waitForLoadState("networkidle").catch(() => undefined);
      }

      await clickTreeNode(assetsNode);
      await ensureExpanded(assetsNode);
      await list.waitFor({ timeout: 15_000 });
      await expect(destNode).toBeVisible({ timeout: 20_000 });
      await page.waitForLoadState("networkidle").catch(() => undefined);

      async function openSourceFolder() {
        const sourceNode = tree
          .locator(`[data-testid*="${sourceFolderName}"]`)
          .first();
        await ensureExpanded(assetsNode);
        await expect(
          sourceNode,
          `source folder ${sourceFolderName} must be visible in tree`,
        ).toBeVisible({ timeout: 20_000 });
        await clickTreeNode(sourceNode);
        await list.waitFor({ timeout: 15_000 });
        await page.waitForLoadState("networkidle").catch(() => undefined);
      }

      async function stageCutAssetOnClipboard() {
        const itemRow = list.getByText(sourceItem.name, { exact: true });
        await expect(itemRow).toBeVisible({ timeout: 20_000 });
        await itemRow.click();
        const rowCheckbox = list
          .locator("tbody tr")
          .filter({ hasText: sourceItem.name })
          .locator('input[type="checkbox"]')
          .first();
        if (await rowCheckbox.count()) {
          await rowCheckbox.check();
        }
        await openContentMenu(page);
        await page.locator('[data-testid="explorer-clipboard-add"]').click();
        await expect(panel).toBeVisible({ timeout: 10_000 });
        const rows = page.locator('[data-testid="clipboard-item-row"]');
        await expect(rows.first()).toBeVisible({ timeout: 10_000 });
        await expect(rows.first()).toHaveAttribute(
          "data-clipboard-kind",
          "asset",
        );
        await page.locator('[data-testid="clipboard-mode-cut"]').check();
        await expect(
          page.locator('[data-testid="clipboard-mode-cut"]'),
        ).toBeChecked();
        // Re-apply the clipboard with the selected Cut mode before pasting.
        await page.locator('[data-testid="clipboard-add"]').click();
        await expect(
          page.locator('[data-testid="clipboard-size"]'),
        ).toContainText("(1)");
      }

      async function selectDestFolder() {
        await ensureExpanded(assetsNode);
        await expect(
          destNode,
          `destination folder ${destFolderName} must be visible in tree`,
        ).toBeVisible({ timeout: 20_000 });
        await clickTreeNode(destNode);
        await page.waitForLoadState("networkidle").catch(() => undefined);
        await expect(
          page.locator('[data-testid="clipboard-paste-dest"]'),
        ).toContainText(destFolderName);
        await expect(pasteBtn).toBeEnabled({ timeout: 10_000 });
      }

      await openSourceFolder();
      await stageCutAssetOnClipboard();
      await selectDestFolder();

      let abortNextMove = true;
      const moveAttempts = [];
      await page.route(
        /\/Rhythmyx\/rest\/folders\/move\/item(?:\?|$)/,
        async (route) => {
          const req = route.request();
          if (req.method() === "OPTIONS") {
            return route.continue();
          }
          moveAttempts.push(req.postDataJSON());
          if (abortNextMove) {
            abortNextMove = false;
            return route.abort("failed");
          }
          return route.continue();
        },
      );

      await pasteBtn.click();
      await expect(summary).toBeVisible({ timeout: 20_000 });
      expect(moveAttempts.length, "first paste must issue move/item").toBe(1);
      const firstBody = moveAttempts[0];
      expect(
        firstBody && firstBody.MoveFolderItem,
        `move must wrap MoveFolderItem: ${JSON.stringify(firstBody)}`,
      ).toBeTruthy();
      expect(String(firstBody.MoveFolderItem.itemPath)).toContain(
        sourceItem.name,
      );
      expect(String(firstBody.MoveFolderItem.targetFolderPath)).toContain(
        destFolderName,
      );

      await expect(summary).toContainText("CUT: 0/1 ok");
      await expect(
        page.locator('[data-testid="clipboard-summary-failures"]'),
      ).toBeVisible();
      const failureRow = page.locator(
        '[data-testid="clipboard-summary-failure-0"]',
      );
      await expect(failureRow).toBeVisible();
      await expect(failureRow).toContainText(sourceItem.name);
      await expect(failureRow).not.toHaveAttribute("data-conflict", "true");
      const failureText = (await failureRow.innerText()).trim();
      expect(
        failureText.length,
        "failure row must include a non-empty transport error message",
      ).toBeGreaterThan(String(sourceItem.name).length + 2);

      // No data corruption: the aborted request never reached the server.
      const sourceKidsAfterAbort = await listFolderChildren(
        request,
        BASE_URL,
        headers,
        `/Assets/${sourceFolderName}`,
      );
      expect(
        folderContainsName(sourceKidsAfterAbort, sourceItem.name),
        `source folder must still contain ${sourceItem.name} after abort`,
      ).toBe(true);
      const destKidsAfterAbort = await listFolderChildren(
        request,
        BASE_URL,
        headers,
        `/Assets/${destFolderName}`,
      );
      expect(
        folderContainsName(destKidsAfterAbort, sourceItem.name),
        `destination must still be empty after abort`,
      ).toBe(false);

      // Network is restored (abortNextMove=false). The explorer shell may
      // clear its one-shot clipboard on the settled failure; when it did,
      // re-stage the same cut item through the UI without a page reload.
      const clipboardStillReady = await pasteBtn
        .isEnabled()
        .catch(() => false);
      if (!clipboardStillReady) {
        await openSourceFolder();
        await stageCutAssetOnClipboard();
        await selectDestFolder();
      }

      const retryRespPromise = page.waitForResponse(
        (res) =>
          isFoldersMoveItemUrl(res.url()) &&
          res.request().method() !== "OPTIONS",
        { timeout: 30_000 },
      );
      await pasteBtn.click();
      const retryResp = await retryRespPromise;
      expect(
        retryResp.status(),
        `retry move/item expected 200, got ${retryResp.status()} ${retryResp.url()}`,
      ).toBe(200);
      expect(moveAttempts.length, "retry must issue a second move/item").toBe(
        2,
      );
      const retryBody = moveAttempts[1];
      expect(
        retryBody && retryBody.MoveFolderItem,
        `retry move must wrap MoveFolderItem: ${JSON.stringify(retryBody)}`,
      ).toBeTruthy();
      expect(String(retryBody.MoveFolderItem.itemPath)).toContain(
        sourceItem.name,
      );
      expect(String(retryBody.MoveFolderItem.targetFolderPath)).toContain(
        destFolderName,
      );

      await expect(summary).toContainText("CUT: 1/1 ok", { timeout: 20_000 });
      await expect(
        page.locator('[data-testid="clipboard-summary-failures"]'),
      ).toHaveCount(0);

      const sourceKidsAfterRetry = await listFolderChildren(
        request,
        BASE_URL,
        headers,
        `/Assets/${sourceFolderName}`,
      );
      expect(
        folderContainsName(sourceKidsAfterRetry, sourceItem.name),
        `source folder must no longer contain ${sourceItem.name}`,
      ).toBe(false);
      const destKidsAfterRetry = await listFolderChildren(
        request,
        BASE_URL,
        headers,
        `/Assets/${destFolderName}`,
      );
      expect(
        destKidsAfterRetry.filter(
          (row) => String(row.name || row.Name || "") === String(sourceItem.name),
        ).length,
        "retry must move the asset exactly once",
      ).toBe(1);

      expect(pageErrors, "page errors").toEqual([]);
      const unexpectedConsole = consoleErrors.filter(
        (text) => !isKnownExplorerSitesConsoleNoise(text),
      );
      expect(
        unexpectedConsole,
        `unexpected console errors: ${unexpectedConsole.join(" | ")}`,
      ).toEqual([]);
      expect(relatedHttp5xx, "HTTP 5xx responses").toEqual([]);
    } finally {
      if (destFolder && destFolder.path) {
        await recycleFolderWithItems(
          request,
          BASE_URL,
          headers,
          destFolder,
        ).catch(() => undefined);
      }
      if (sourceFolder && sourceFolder.path) {
        await recycleFolderWithItems(
          request,
          BASE_URL,
          headers,
          sourceFolder,
        ).catch(() => undefined);
      }
    }
  });
});
