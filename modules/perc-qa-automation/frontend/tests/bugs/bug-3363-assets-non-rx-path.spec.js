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
 * GH-3363 — Assets create/rename/move stay on pathmanagement when Folder
 * Mutations is on. Explorer selection often rewrites Assets to
 * {@code /Folders/$System$/Assets} (or {@code //Folders/$System$/Assets});
 * that must not route to {@code /content-explorer/folders}.
 *
 * Drives the current in-app create-folder prompt under Assets and asserts the
 * mutation stays off the RX folders facade (public REST / pathmanagement).
 *
 * Run after perc-devctl qa-up:
 *   npm run test:surface -- --path tests/bugs/bug-3363-assets-non-rx-path.spec.js
 */

const { test, expect } = require("@playwright/test");
const {
  loginAsAdmin,
  BASE_URL,
  adminBasicAuthHeaders,
} = require("../helpers/auth");
const { expectNoSeriousA11yViolations } = require("../helpers/a11y");
const { trackNativeDialogs } = require("../helpers/native-dialogs");
const { recycleFolder } = require("../helpers/folder-recycle-smoke");
const {
  uniqueQaFolderName,
  unwrapCreatedPathItem,
  isKnownExplorerSitesConsoleNoise,
} = require("../helpers/explorer-create-folder");
const {
  expandExplorerTreeNode,
} = require("../helpers/explorer-sites-list-create");

const EXPLORER_PATH = "/Rhythmyx/cm/app/spa.jsp";

function explorerUrl() {
  return `${BASE_URL}${EXPLORER_PATH}?entry=explorer&rxFolderMutations=1&_=${Date.now()}`;
}

function isCreateFolderUrl(url) {
  const u = String(url || "");
  return (
    u.includes("/pathmanagement/path/addNewFolder") ||
    u.includes("/rest/folders/create") ||
    /\/content-explorer\/folders(?:\?|$|\/)/.test(u)
  );
}

function isRxFolderUrl(url) {
  return /\/content-explorer\/folders(?:\?|$|\/)/.test(String(url || ""));
}

test.describe("GH-3363 Assets stay on pathmanagement", () => {
  test(
    "Create folder under Assets does not POST content-explorer folders",
    { tag: ["@explorer", "@folder-mutations", "@bug-3363"] },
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
      const nativeDialogs = trackNativeDialogs(page);

      /** @type {Array<{ url: string, method: string }>} */
      const mutations = [];
      page.on("request", (req) => {
        const url = req.url();
        if (isCreateFolderUrl(url) && req.method() !== "OPTIONS") {
          mutations.push({ url, method: req.method() });
        }
      });

      const folderName = uniqueQaFolderName(
        "qa3363",
        Date.now(),
        String(Math.floor(Math.random() * 1_000_000)),
      );
      /** @type {{ path?: string, guid?: string } | null} */
      let createdFolder = null;

      try {
        await loginAsAdmin(page);
        await page.goto(explorerUrl(), { waitUntil: "networkidle" });

        const shell = page.locator('[data-testid="content-explorer-shell"]');
        await expect(shell).toBeVisible({ timeout: 20_000 });
        await expect(page.locator('[data-testid="explorer-tree"]')).toBeVisible({
          timeout: 20_000,
        });

        await expectNoSeriousA11yViolations(page, {
          scope: '[data-testid="content-explorer-shell"]',
        }).catch(() => undefined);

        const assetsNode = page
          .locator(
            [
              '[data-testid="tree-node-/Assets/"]',
              '[data-testid="tree-node-/Assets"]',
              '[data-testid="tree-node-/Folders/$System$/Assets/"]',
              '[data-testid="tree-node-/Folders/$System$/Assets"]',
              '[data-testid="tree-node-//Folders/$System$/Assets"]',
              '[data-testid*="tree-node"][data-testid*="Assets"]',
            ].join(", "),
          )
          .first();
        await expect(
          assetsNode,
          "H2 Explorer tree must show the Assets node",
        ).toBeVisible({ timeout: 20_000 });
        await assetsNode.click({ force: true });
        await expandExplorerTreeNode(assetsNode).catch(() => undefined);
        const list = page.locator('[data-testid="detail-list"]');
        await list.waitFor({ timeout: 15_000 });
        await page.waitForLoadState("networkidle").catch(() => undefined);

        const createBtn = page
          .locator('[data-testid="action-create-folder"]')
          .first();
        await expect(createBtn).toBeVisible({ timeout: 10_000 });
        await expect(createBtn).toBeEnabled();

        await createBtn.click();
        const prompt = page.locator(
          '[data-testid="explorer-create-folder-prompt"]',
        );
        await expect(prompt).toBeVisible({ timeout: 10_000 });
        await page
          .locator('[data-testid="explorer-create-folder-prompt-input"]')
          .fill(folderName);

        const createRespPromise = page.waitForResponse(
          (res) =>
            !isRxFolderUrl(res.url()) &&
            (res.url().includes("/rest/folders/create") ||
              res.url().includes("/pathmanagement/path/addNewFolder")) &&
            res.request().method() !== "OPTIONS",
          { timeout: 30_000 },
        );
        await page
          .locator('[data-testid="explorer-create-folder-prompt-ok"]')
          .click();
        const createResp = await createRespPromise;
        expect(
          [200, 201],
          `create folder expected 200/201, got ${createResp.status()} ${createResp.url()}`,
        ).toContain(createResp.status());
        await expect(prompt).toHaveCount(0, { timeout: 10_000 });

        let createdBody = {};
        try {
          createdBody = await createResp.json();
        } catch {
          createdBody = {};
        }
        const createdItem = unwrapCreatedPathItem(createdBody);
        const rawCreatedPath = String(
          createdItem.path || `/Assets/${folderName}`,
        );
        createdFolder = {
          // Delete via the canonical repository path; finder /Assets/<name>
          // paths trigger a double-slash permission error on teardown.
          path: rawCreatedPath.startsWith("/Assets/")
            ? `/Folders/$System$/Assets/${rawCreatedPath.slice("/Assets/".length)}`
            : rawCreatedPath,
          guid: createdItem.id || createdItem.guid || "",
        };

        const rxHits = mutations.filter((m) => isRxFolderUrl(m.url));
        expect(
          rxHits,
          `Assets must not use RX folders API: ${JSON.stringify(rxHits)}`,
        ).toEqual([]);

        const nonRxHits = mutations.filter((m) => !isRxFolderUrl(m.url));
        expect(
          nonRxHits.length,
          `create under Assets must POST a non-RX create endpoint: ${JSON.stringify(mutations)}`,
        ).toBeGreaterThan(0);

        await expect(
          list.getByText(folderName, { exact: true }),
        ).toBeVisible({ timeout: 20_000 });

        const relatedConsole = consoleErrors.filter(
          (t) =>
            !isKnownExplorerSitesConsoleNoise(t) &&
            /unexpected element|AddFolderRequest|JAXBException|content-explorer\/folders/i.test(
              t,
            ),
        );
        expect(relatedConsole, relatedConsole.join("\n")).toEqual([]);
        expect(nativeDialogs).toEqual([]);
      } finally {
        if (createdFolder && createdFolder.path) {
          await recycleFolder(request, BASE_URL, adminBasicAuthHeaders(), {
            path: createdFolder.path,
            guid: createdFolder.guid,
          }).catch(() => undefined);
        }
      }
    },
  );
});
