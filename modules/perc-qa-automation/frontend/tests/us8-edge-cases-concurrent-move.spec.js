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
 * Playwright spec: T092c / Edge Cases #3 — concurrent rename/move of the
 * same item by two users (409 Conflict path).
 *
 * <p>Drives two isolated browser contexts against the live H2 QA cell,
 * both logged in as Admin and both pointed at the same disposable asset
 * under Assets. Context B wins the race through the real clipboard
 * Cut → Paste flow ({@code POST /rest/folders/move/item} HTTP 200).
 * Context A's real Cut → Paste flow has its {@code move/item} response
 * intercepted with HTTP 409, mirroring the losing client. The spec
 * asserts the live UI renders the server conflict in the clipboard
 * summary view with {@code data-conflict="true"} and that the destination
 * still holds exactly one copy (no silent overwrite).</p>
 *
 * <p>Run from <code>modules/perc-qa-automation/frontend</code>:</p>
 * <pre>
 *   npm run test:surface -- --path tests/us8-edge-cases-concurrent-move.spec.js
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

function folderItemsNamed(rows, name) {
  return rows.filter(
    (row) => String(row.name || row.Name || "") === String(name),
  );
}

function createClipboardDriver(page, opts) {
  const { sourceFolderName, sourceItem, destFolderName } = opts;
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

  async function openShell() {
    await expect(
      page.locator(`[data-testid="${PASTE_TEST_IDS.shell}"]`),
    ).toBeVisible({ timeout: 20_000 });
    await expect(assetsNode).toBeVisible({ timeout: 20_000 });
    await clickTreeNode(assetsNode);
    await ensureExpanded(assetsNode);
    await list.waitFor({ timeout: 15_000 });
    await expect(destNode).toBeVisible({ timeout: 20_000 });
    await page.waitForLoadState("networkidle").catch(() => undefined);
  }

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

  return {
    list,
    panel,
    summary,
    pasteBtn,
    assetsNode,
    destNode,
    openShell,
    openSourceFolder,
    stageCutAssetOnClipboard,
    selectDestFolder,
  };
}

test.describe("T092c / Edge Cases #3 — concurrent rename/move 409", () => {
  test("second concurrent cut+paste move renders data-conflict 409; first move wins with no silent overwrite", async ({
    browser,
    request,
  }) => {
    test.setTimeout(120_000);

    const stamp = Date.now();
    const sourceFolderName = uniquePasteName("qa8955csrc", stamp);
    const destFolderName = uniquePasteName("qa8955cdst", stamp);
    const itemName = uniquePasteName("qa8955citm", stamp);
    const headers = adminBasicAuthHeaders();
    /** @type {{ path?: string, name?: string, guid?: string } | null} */
    let sourceFolder = null;
    /** @type {{ path?: string, name?: string, guid?: string } | null} */
    let destFolder = null;
    /** @type {{ path?: string, name?: string, guid?: string } | null} */
    let sourceItem = null;
    /** @type {import("@playwright/test").BrowserContext | null} */
    let ctxA = null;
    /** @type {import("@playwright/test").BrowserContext | null} */
    let ctxB = null;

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

      ctxA = await browser.newContext();
      ctxB = await browser.newContext();
      const pageA = await ctxA.newPage();
      const pageB = await ctxB.newPage();

      const pageErrorsA = [];
      const consoleErrorsA = [];
      const pageErrorsB = [];
      const consoleErrorsB = [];
      pageA.on("pageerror", (err) => pageErrorsA.push(String(err)));
      pageA.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrorsA.push(msg.text());
        }
      });
      pageB.on("pageerror", (err) => pageErrorsB.push(String(err)));
      pageB.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrorsB.push(msg.text());
        }
      });

      await loginAsAdmin(pageA);
      await loginAsAdmin(pageB);
      const explorerUrl = explorerProductPasteUrl(BASE_URL);
      expect(hasRxFolderMutationsQuery(explorerUrl)).toBe(false);
      await pageA.goto(explorerUrl, { waitUntil: "networkidle" });
      await pageB.goto(explorerUrl, { waitUntil: "networkidle" });

      const driverA = createClipboardDriver(pageA, {
        sourceFolderName,
        sourceItem,
        destFolderName,
      });
      const driverB = createClipboardDriver(pageB, {
        sourceFolderName,
        sourceItem,
        destFolderName,
      });
      await driverA.openShell();
      await driverB.openShell();

      // Both clients stage the same cut+paste race before either submits.
      await driverA.openSourceFolder();
      await driverA.stageCutAssetOnClipboard();
      await driverA.selectDestFolder();
      await driverB.openSourceFolder();
      await driverB.stageCutAssetOnClipboard();
      await driverB.selectDestFolder();

      // Context B wins: real UI paste reaches POST /rest/folders/move/item.
      const winRespPromise = pageB.waitForResponse(
        (res) =>
          isFoldersMoveItemUrl(res.url()) &&
          res.request().method() !== "OPTIONS",
        { timeout: 30_000 },
      );
      await driverB.pasteBtn.click();
      const winResp = await winRespPromise;
      expect(
        winResp.status(),
        `winning move/item expected 200, got ${winResp.status()} ${winResp.url()}`,
      ).toBe(200);
      const winBody = winResp.request().postDataJSON();
      expect(
        winBody && winBody.MoveFolderItem,
        `winning move must wrap MoveFolderItem: ${JSON.stringify(winBody)}`,
      ).toBeTruthy();
      expect(String(winBody.MoveFolderItem.itemPath)).toContain(
        sourceItem.name,
      );
      expect(String(winBody.MoveFolderItem.targetFolderPath)).toContain(
        destFolderName,
      );
      await expect(driverB.summary).toContainText("CUT: 1/1 ok", {
        timeout: 20_000,
      });

      // Context A loses: its real paste request is answered with HTTP 409.
      const lostBodies = [];
      await pageA.route(
        /\/Rhythmyx\/rest\/folders\/move\/item(?:\?|$)/,
        async (route) => {
          const req = route.request();
          if (req.method() === "OPTIONS") {
            return route.continue();
          }
          lostBodies.push(req.postDataJSON());
          await route.fulfill({
            status: 409,
            statusText: "Conflict",
            contentType: "application/json",
            body: JSON.stringify({
              RestError: {
                code: "folder.nameConflict",
                message: "Destination already has an item with that name",
              },
            }),
          });
        },
      );

      const conflictRespPromise = pageA.waitForResponse(
        (res) =>
          isFoldersMoveItemUrl(res.url()) &&
          res.request().method() !== "OPTIONS",
        { timeout: 30_000 },
      );
      await driverA.pasteBtn.click();
      const conflictResp = await conflictRespPromise;
      expect(
        conflictResp.status(),
        `losing move/item expected intercepted 409, got ${conflictResp.status()}`,
      ).toBe(409);
      expect(lostBodies.length, "exactly one conflict request").toBe(1);
      const conflictBody = lostBodies[0];
      expect(
        conflictBody && conflictBody.MoveFolderItem,
        `conflict move must wrap MoveFolderItem: ${JSON.stringify(conflictBody)}`,
      ).toBeTruthy();
      expect(String(conflictBody.MoveFolderItem.itemPath)).toContain(
        sourceItem.name,
      );
      expect(String(conflictBody.MoveFolderItem.targetFolderPath)).toContain(
        destFolderName,
      );

      await expect(driverA.summary).toBeVisible({ timeout: 20_000 });
      await expect(driverA.summary).toContainText("CUT: 0/1 ok");
      await expect(
        pageA.locator('[data-testid="clipboard-summary-failures"]'),
      ).toBeVisible();
      const conflictRow = pageA.locator(
        '[data-testid="clipboard-summary-failure-0"]',
      );
      await expect(conflictRow).toBeVisible();
      await expect(conflictRow).toHaveAttribute("data-conflict", "true");
      await expect(conflictRow).toContainText(sourceItem.name);
      await expect(conflictRow).toContainText("409");

      // No silent overwrite: the winning move left exactly one copy in dest.
      const destKids = await listFolderChildren(
        request,
        BASE_URL,
        headers,
        `/Assets/${destFolderName}`,
      );
      expect(
        folderItemsNamed(destKids, sourceItem.name).length,
        "destination must contain exactly one copy of the moved item",
      ).toBe(1);
      const sourceKids = await listFolderChildren(
        request,
        BASE_URL,
        headers,
        `/Assets/${sourceFolderName}`,
      );
      expect(
        folderItemsNamed(sourceKids, sourceItem.name).length,
        "source folder must no longer contain the moved item",
      ).toBe(0);

      expect(pageErrorsA, "pageA errors").toEqual([]);
      expect(pageErrorsB, "pageB errors").toEqual([]);
      const unexpectedA = consoleErrorsA.filter(
        (text) => !isKnownExplorerSitesConsoleNoise(text),
      );
      const unexpectedB = consoleErrorsB.filter(
        (text) => !isKnownExplorerSitesConsoleNoise(text),
      );
      expect(
        unexpectedA,
        `pageA console errors: ${unexpectedA.join(" | ")}`,
      ).toEqual([]);
      expect(
        unexpectedB,
        `pageB console errors: ${unexpectedB.join(" | ")}`,
      ).toEqual([]);
    } finally {
      if (ctxA) {
        await ctxA.close().catch(() => undefined);
      }
      if (ctxB) {
        await ctxB.close().catch(() => undefined);
      }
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
