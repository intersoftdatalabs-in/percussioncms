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
 * Playwright: #8205 / parent #4530 — Paste as Link + Unlink from Folder.
 *
 * Tags: @explorer-paste-link-unlink @explorer @item @smoke
 *
 * npm run test:surface -- --path tests/explorer-paste-link-unlink.spec.js
 */

const { test, expect } = require("@playwright/test");
const {
  loginAsAdmin,
  BASE_URL,
  adminBasicAuthHeaders,
} = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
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
  isCopyFolderSuccessStatus,
} = require("./helpers/explorer-paste-clipboard");
const {
  expandExplorerTreeNode,
} = require("./helpers/explorer-sites-list-create");

const TAGS = ["@explorer-paste-link-unlink", "@explorer", "@item", "@smoke"];

/**
 * @param {string | null | undefined} url
 * @returns {boolean}
 */
function isFoldersLinkItemUrl(url) {
  return /\/rest\/folders\/link\/item(?:\?|$)/i.test(String(url || ""));
}

/**
 * @param {unknown} body
 * @returns {boolean}
 */
function isLinkItemRequestEnvelope(body) {
  if (body == null || typeof body !== "object" || Array.isArray(body)) {
    return false;
  }
  const inner = body.MoveFolderItem;
  if (inner == null || typeof inner !== "object" || Array.isArray(inner)) {
    return false;
  }
  return (
    typeof inner.itemPath === "string" &&
    typeof inner.targetFolderPath === "string"
  );
}

async function getStatus(request, url, headers) {
  const res = await request.get(url, { headers });
  return res.status();
}

test.describe("Explorer Paste as Link + Unlink from Folder (#8205 / #4530)", () => {
  test(
    "REST: Assets parent exists (no skip)",
    { tag: TAGS },
    async ({ request }) => {
      const assetsStatus = await getStatus(
        request,
        assetsFolderUrl(BASE_URL),
        adminBasicAuthHeaders(),
      );
      expect(
        assetsStatus,
        `H2 demo-sites should expose /Assets; got Assets=${assetsStatus}`,
      ).toBe(200);
    },
  );

  test(
    "UI: Paste as Link shares the asset, then Unlink removes it (409 on last folder)",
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

      const stamp = Date.now();
      const sourceFolderName = uniquePasteName("qa8205src", stamp);
      const destFolderName = uniquePasteName("qa8205dst", stamp);
      const itemName = uniquePasteName("qa8205itm", stamp);
      let sourceFolder = null;
      let destFolder = null;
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
            parentPath: String(
              sourceFolder.path || `/Assets/${sourceFolderName}`,
            ),
            name: itemName,
          },
        );

        await loginAsAdmin(page);
        const explorerUrl = explorerProductPasteUrl(BASE_URL);
        expect(hasRxFolderMutationsQuery(explorerUrl)).toBe(false);

        await page.goto(explorerUrl, { waitUntil: "networkidle" });

        const shell = page.locator(`[data-testid="${PASTE_TEST_IDS.shell}"]`);
        await expect(shell).toBeVisible({ timeout: 20_000 });

        const assetsNode = treeRootLocator(page, "Assets").first();
        await expect(assetsNode).toBeVisible({ timeout: 20_000 });
        await assetsNode.click({ force: true });
        await expandExplorerTreeNode(assetsNode).catch(() => undefined);
        const list = page.locator(
          `[data-testid="${PASTE_TEST_IDS.detailList}"]`,
        );
        await list.waitFor({ timeout: 15_000 });
        await page.waitForLoadState("networkidle").catch(() => undefined);

        // Open the source folder and stage the asset on the clipboard.
        const sourceFolderRow = list.getByText(sourceFolderName, {
          exact: true,
        });
        await expect(sourceFolderRow).toBeVisible({ timeout: 20_000 });
        await sourceFolderRow.click();
        await page.locator('[data-testid="action-open"]').click();
        await page.waitForLoadState("networkidle").catch(() => undefined);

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

        await page.locator('[data-testid="explorer-menu-content"]').click();
        await page.locator('[data-testid="explorer-clipboard-add"]').click();
        const panel = page.locator('[data-testid="explorer-clipboard-panel"]');
        await expect(panel).toBeVisible({ timeout: 10_000 });

        // Select the destination folder in the tree.
        const tree = page.locator(`[data-testid="${PASTE_TEST_IDS.tree}"]`);
        const destNode = tree.locator(`[data-testid*="${destFolderName}"]`).first();
        if ((await destNode.count()) === 0) {
          await assetsNode.click({ force: true });
          await expandExplorerTreeNode(assetsNode).catch(() => undefined);
          await page.waitForLoadState("networkidle").catch(() => undefined);
        }
        await expect(
          destNode,
          `destination folder ${destFolderName} must be visible in tree`,
        ).toBeVisible({ timeout: 20_000 });
        await destNode.click({ force: true });
        await page.waitForLoadState("networkidle").catch(() => undefined);

        await expect(
          page.locator('[data-testid="clipboard-paste-dest"]'),
        ).toContainText(destFolderName);

        // Paste as Link: one link/item POST, no clone.
        const linkBtn = page.locator('[data-testid="clipboard-paste-as-link"]');
        await expect(linkBtn).toBeEnabled({ timeout: 10_000 });
        const linkRespPromise = page.waitForResponse(
          (res) =>
            isFoldersLinkItemUrl(res.url()) &&
            res.request().method() !== "OPTIONS",
          { timeout: 30_000 },
        );
        await linkBtn.click();
        const linkResp = await linkRespPromise;
        expect(
          isCopyFolderSuccessStatus(linkResp.status()),
          `paste-as-link expected 200, got ${linkResp.status()} ${linkResp.url()}`,
        ).toBe(true);
        const linkBody = linkResp.request().postDataJSON();
        expect(
          isLinkItemRequestEnvelope(linkBody),
          `link must wrap MoveFolderItem: ${JSON.stringify(linkBody)}`,
        ).toBe(true);
        expect(String(linkBody.MoveFolderItem.targetFolderPath || "")).toContain(
          destFolderName,
        );

        // The shared asset appears in the destination listing (no duplicate content item).
        await expect(
          list.getByText(sourceItem.name, { exact: true }),
        ).toBeVisible({ timeout: 20_000 });

        // Unlink via public REST: the row leaves the folder, the item survives elsewhere.
        const unlinkUrl = `${BASE_URL}/Rhythmyx/rest/folders/unlink/item`;
        const unlinkRes = await request.post(unlinkUrl, {
          headers: {
            ...adminBasicAuthHeaders(),
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          data: {
            MoveFolderItem: {
              itemPath: `/Assets/${destFolderName}/${sourceItem.name}`,
              targetFolderPath: `/Assets/${destFolderName}`,
            },
          },
        });
        expect(
          unlinkRes.status(),
          `unlink expected 200, got ${unlinkRes.status()}`,
        ).toBe(200);

        // The unlink above was out-of-band REST, so force the listing to
        // reload: re-select the tree root, then the destination folder.
        await assetsNode.click({ force: true });
        await page.waitForLoadState("networkidle").catch(() => undefined);
        await destNode.click({ force: true });
        await page.waitForLoadState("networkidle").catch(() => undefined);
        await expect(
          list.getByText(sourceItem.name, { exact: true }),
        ).toHaveCount(0, { timeout: 20_000 });

        // Unlinking the last remaining folder is 409, never a silent orphan.
        const lastFolderRes = await request.post(unlinkUrl, {
          headers: {
            ...adminBasicAuthHeaders(),
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          data: {
            MoveFolderItem: {
              itemPath: `/Assets/${sourceFolderName}/${sourceItem.name}`,
              targetFolderPath: `/Assets/${sourceFolderName}`,
            },
          },
        });
        expect(
          lastFolderRes.status(),
          `unlink of last folder expected 409, got ${lastFolderRes.status()}`,
        ).toBe(409);

        await expectNoSeriousA11yViolations(page, {
          scope: `[data-testid="${PASTE_TEST_IDS.shell}"]`,
        });

        const relatedConsole = jsErrors.filter(
          (t) => !isKnownExplorerSitesConsoleNoise(t),
        );
        expect(relatedConsole, relatedConsole.join("\n")).toEqual([]);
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
});
