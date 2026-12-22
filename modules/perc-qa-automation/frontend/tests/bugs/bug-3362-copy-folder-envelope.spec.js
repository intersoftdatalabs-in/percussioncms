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
 * GH-3362 — Explorer Copy Folder must not POST a bare sourcePath root.
 *
 * Seeds a disposable source folder on the fresh H2 QA cell, drives the current
 * in-app Copy destination picker, and asserts the captured POST body is the
 * CopyFolderItemRequest / MoveFolderItem envelope — never
 * { sourcePath, targetPath, copy }.
 *
 * Run after perc-devctl qa-up:
 *   npm run test:surface -- --path tests/bugs/bug-3362-copy-folder-envelope.spec.js
 */

const { test, expect } = require("@playwright/test");
const {
  loginAsAdmin,
  BASE_URL,
  adminBasicAuthHeaders,
} = require("../helpers/auth");
const { expectNoSeriousA11yViolations } = require("../helpers/a11y");
const { recycleFolder } = require("../helpers/folder-recycle-smoke");
const {
  assetsFolderUrl,
  sitesFolderUrl,
  uniqueCopyFolderName,
  isCopyFolderItemRequestEnvelope,
} = require("../helpers/explorer-copy-folder");
const {
  unwrapCreatedPathItem,
} = require("../helpers/explorer-create-folder");
const {
  isBareSourcePathRoot,
  isMoveFolderItemEnvelope,
} = require("../helpers/explorer-copy-folder-envelope");
const {
  expandExplorerTreeNode,
} = require("../helpers/explorer-sites-list-create");

function isCopyOrMovePost(url) {
  const u = String(url || "");
  return (
    u.includes("/pathmanagement/path/moveItem") ||
    u.includes("/folders/copy/folder") ||
    u.includes("/folders/copy/item")
  );
}

function explorerUrl() {
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=explorer&rxFolderMutations=1&_=${Date.now()}`;
}

/**
 * Create a disposable folder via public REST create (returns the canonical
 * repository path + folder id needed for clean recycle teardown).
 *
 * @param {import("@playwright/test").APIRequestContext} request
 * @param {Record<string, string>} headers
 * @param {string} parentRestPath
 * @param {string} name
 * @returns {Promise<{ name: string, path: string, guid: string }>}
 */
async function createDisposableFolder(request, headers, parentRestPath, name) {
  const res = await request.post(`${BASE_URL}/Rhythmyx/rest/folders/create`, {
    headers: {
      ...headers,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    data: { CreateFolderRequest: { parentPath: parentRestPath, name } },
  });
  if (!res.ok()) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `REST create folder ${parentRestPath}/${name} failed status=${res.status()} body=${text.slice(0, 300)}`,
    );
  }
  const item = unwrapCreatedPathItem(await res.json().catch(() => ({})));
  return {
    name: String(item.name || name),
    path: String(item.path || `${parentRestPath}/${name}/`),
    guid: String(item.id || item.guid || ""),
  };
}

test.describe("GH-3362 Copy Folder envelope", () => {
  test(
    "Copy does not POST a bare sourcePath root",
    { tag: ["@explorer", "@copy-folder", "@bug-3362"] },
    async ({ page, request }) => {
      test.setTimeout(180_000);
      const consoleErrors = [];
      page.on("pageerror", (err) => {
        consoleErrors.push(String(err && err.message ? err.message : err));
      });
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });

      const headers = adminBasicAuthHeaders();
      const assetsStatus = (
        await request.get(assetsFolderUrl(BASE_URL), { headers })
      ).status();
      const sitesStatus = (
        await request.get(sitesFolderUrl(BASE_URL), { headers })
      ).status();
      const useAssets = assetsStatus === 200;
      expect(
        useAssets || sitesStatus === 200,
        `H2 Explorer parent must exist; Assets=${assetsStatus} Sites=${sitesStatus}`,
      ).toBe(true);
      const parentPath = useAssets ? "Assets" : "Sites";
      const parentRestPath = useAssets
        ? "/Folders/$System$/Assets"
        : "/Sites";
      const stamp = Date.now();
      const sourceName = uniqueCopyFolderName("qa3362src", stamp);

      /** @type {{ path?: string, guid?: string } | null} */
      let sourceFolder = null;

      try {
        sourceFolder = await createDisposableFolder(
          request,
          headers,
          parentRestPath,
          sourceName,
        );

        const captured = [];
        await page.route("**/*", async (route) => {
          const req = route.request();
          const url = req.url();
          if (req.method() === "POST" && isCopyOrMovePost(url)) {
            let body = null;
            try {
              body = req.postDataJSON();
            } catch {
              const raw = req.postData();
              try {
                body = raw ? JSON.parse(raw) : null;
              } catch {
                body = raw;
              }
            }
            captured.push({ url, body });
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ message: "Copied OK" }),
            });
            return;
          }
          await route.continue();
        });

        await loginAsAdmin(page);
        await page.goto(explorerUrl(), { waitUntil: "networkidle" });

        const shell = page.locator(
          '[data-testid="content-explorer-shell"], [data-testid="content-explorer"]',
        );
        await expect(shell.first()).toBeVisible({ timeout: 20_000 });
        await expect(page.locator('[data-testid="explorer-tree"]')).toBeVisible({
          timeout: 20_000,
        });

        await expectNoSeriousA11yViolations(page, {
          scope: '[data-testid="content-explorer-shell"]',
        }).catch(() => undefined);

        const parentNode = page
          .locator(
            `[data-testid="explorer-tree"] [data-testid="tree-node-/${parentPath}/"], ` +
              `[data-testid="explorer-tree"] [data-testid="tree-node-/${parentPath}"]`,
          )
          .first();
        await expect(
          parentNode,
          `H2 Explorer tree must show ${parentPath}`,
        ).toBeVisible({ timeout: 20_000 });
        await parentNode.click({ force: true });
        await expandExplorerTreeNode(parentNode).catch(() => undefined);
        const list = page.locator('[data-testid="detail-list"]');
        await list.waitFor({ timeout: 15_000 });
        await page.waitForLoadState("networkidle").catch(() => undefined);

        const sourceRow = list.getByText(sourceName, { exact: true });
        await expect(sourceRow).toBeVisible({ timeout: 20_000 });
        await sourceRow.click();

        const copyBtn = page.locator('[data-testid="action-copy"]').first();
        await expect(copyBtn).toBeVisible({ timeout: 10_000 });
        await expect(copyBtn).toBeEnabled();

        await copyBtn.click();
        const picker = page.locator(
          '[data-testid="explorer-copy-dest-picker"]',
        );
        await expect(picker).toBeVisible({ timeout: 10_000 });
        await page
          .locator('[data-testid="explorer-copy-dest-input"]')
          .fill(parentRestPath);

        const postPromise = page.waitForRequest(
          (req) =>
            req.method() === "POST" && isCopyOrMovePost(req.url()),
          { timeout: 20_000 },
        );
        await page.locator('[data-testid="explorer-copy-dest-ok"]').click();
        const postReq = await postPromise;
        await expect(picker).toHaveCount(0, { timeout: 10_000 });

        let body = null;
        try {
          body = postReq.postDataJSON();
        } catch {
          const raw = postReq.postData();
          body = raw ? JSON.parse(raw) : null;
        }
        expect(
          isBareSourcePathRoot(body),
          `bare sourcePath root is the #3362 400: ${JSON.stringify(body)}`,
        ).toBe(false);
        if (String(postReq.url()).includes("/folders/copy/")) {
          expect(
            isCopyFolderItemRequestEnvelope(body),
            `copy must wrap CopyFolderItemRequest: ${JSON.stringify(body)}`,
          ).toBe(true);
        } else if (String(postReq.url()).includes("/pathmanagement/path/moveItem")) {
          expect(
            isMoveFolderItemEnvelope(body),
            `moveItem must wrap MoveFolderItem: ${JSON.stringify(body)}`,
          ).toBe(true);
        }

        expect(captured.length, "copy POST body must be captured").toBeGreaterThan(
          0,
        );
        const relatedConsole = consoleErrors.filter(
          (t) =>
            /unexpected element|sourcePath|MoveFolderItem|JAXBException/i.test(t) &&
            !/favicon|ResizeObserver/i.test(t),
        );
        expect(relatedConsole, relatedConsole.join("\n")).toEqual([]);
      } finally {
        if (sourceFolder && sourceFolder.path) {
          const rawPath = String(sourceFolder.path);
          const deletePath =
            useAssets && rawPath.startsWith("/Assets/")
              ? `/Folders/$System$/Assets/${rawPath.slice("/Assets/".length)}`
              : rawPath;
          await recycleFolder(request, BASE_URL, headers, {
            path: deletePath,
            guid: sourceFolder.guid,
          }).catch(() => undefined);
        }
      }
    },
  );
});
