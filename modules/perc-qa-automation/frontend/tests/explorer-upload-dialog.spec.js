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
 * Playwright surface: #9918 / parent #4530 — Content Explorer multi-file
 * upload dialog with live progress, cancel/retry and duplicate-name conflict
 * handling on the product route ({@code spa.jsp?entry=explorer}).
 *
 * <p>Coverage:</p>
 * <ul>
 *   <li>UI: toolbar Upload files button opens the accessible dialog for
 *   keyboard/mouse users without drag-and-drop</li>
 *   <li>UI: picking two files and starting uploads both via
 *   {@code /uploadAssetFile}, shows per-file Upload complete rows and the
 *   success summary, then refreshes the open folder list</li>
 *   <li>UI: uploading an existing file name reports the duplicate-name
 *   conflict row; switching the policy to Overwrite existing and clicking
 *   Retry failed replaces the binary and completes</li>
 *   <li>Zero JS console errors; no serious axe violations in the dialog</li>
 * </ul>
 *
 * <p>Tests seed a disposable folder under Assets and recycle it on exit so
 * uploaded test content is cleaned up.</p>
 *
 * <p>Tags: {@code @explorer-upload} {@code @explorer} {@code @upload}
 * {@code @smoke}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-upload-dialog.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL, adminBasicAuthHeaders } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const {
  COPY_TEST_IDS,
  explorerProductCopyItemUrl,
  seedDisposableEmptyFolder,
  recycleFolderWithItems,
  treeRootLocator,
  isKnownExplorerSitesConsoleNoise,
} = require("./helpers/explorer-copy-item");
const { expandExplorerTreeNode } = require("./helpers/explorer-sites-list-create");

const TAGS = ["@explorer-upload", "@explorer", "@upload", "@smoke"];
const DIALOG = '[data-testid="explorer-upload-dialog"]';

/**
 * Open the product Explorer, expand Assets and open the seeded folder.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} folderName
 */
async function openSeededAssetFolder(page, folderName) {
  await loginAsAdmin(page);
  await page.goto(explorerProductCopyItemUrl(BASE_URL), {
    waitUntil: "networkidle",
  });
  const shell = page.locator(`[data-testid="${COPY_TEST_IDS.shell}"]`);
  await expect(shell).toBeVisible({ timeout: 20_000 });
  const parentNode = treeRootLocator(page, "Assets").first();
  await expect(parentNode).toBeVisible({ timeout: 20_000 });
  await parentNode.click({ force: true });
  await expandExplorerTreeNode(parentNode).catch(() => undefined);
  const folderNode = page
    .locator(`[data-testid^="tree-node-"][data-node-name="${folderName}"]`)
    .first();
  await expect(folderNode, `tree must show ${folderName}`).toBeVisible({
    timeout: 20_000,
  });
  await folderNode.click({ force: true });
  const list = page.locator(`[data-testid="${COPY_TEST_IDS.detailList}"]`);
  await list.waitFor({ timeout: 15_000 });
  return list;
}

function trackJsErrors(page) {
  const jsErrors = [];
  page.on("pageerror", (err) => jsErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error" && !isKnownExplorerSitesConsoleNoise(msg.text())) {
      jsErrors.push(msg.text());
    }
  });
  return jsErrors;
}

test.describe("Explorer multi-file upload dialog (#9918)", () => {
  test(
    "UI: toolbar upload dialog uploads multiple files with progress and refreshes the folder",
    { tag: TAGS },
    async ({ page, request }) => {
      test.setTimeout(150_000);
      const jsErrors = trackJsErrors(page);
      const stamp = Date.now();
      const headers = adminBasicAuthHeaders();
      const folder = await seedDisposableEmptyFolder(
        request,
        BASE_URL,
        headers,
        { parentPath: "Assets", name: `qa9918up${stamp}` },
      );
      try {
        const list = await openSeededAssetFolder(page, folder.name);
        await page.locator('[data-testid="action-upload-files"]').click();
        const dialog = page.locator(DIALOG);
        await expect(dialog).toBeVisible({ timeout: 15_000 });
        await expect(dialog).toContainText(folder.name);
        await expectNoSeriousA11yViolations(page, { scope: DIALOG });

        const fileA = `qa9918a${stamp}.txt`;
        const fileB = `qa9918b${stamp}.txt`;
        await page
          .locator('[data-testid="explorer-upload-file-input"]')
          .setInputFiles([
            {
              name: fileA,
              mimeType: "text/plain",
              buffer: Buffer.from("alpha upload payload"),
            },
            {
              name: fileB,
              mimeType: "text/plain",
              buffer: Buffer.from("beta upload payload"),
            },
          ]);
        const rows = dialog.locator('[data-testid="explorer-upload-row"]');
        await expect(rows).toHaveCount(2, { timeout: 10_000 });
        await expect(
          dialog.locator(
            '[data-testid="explorer-upload-row"][data-status="queued"]',
          ),
        ).toHaveCount(2);

        const uploadResponses = [];
        page.on("response", (res) => {
          if (
            res.url().includes("uploadAssetFile") &&
            res.request().method() === "POST"
          ) {
            uploadResponses.push(res);
          }
        });

        await dialog.locator('[data-testid="explorer-upload-start"]').click();
        await expect(
          dialog.locator(
            '[data-testid="explorer-upload-row"][data-status="done"]',
          ),
        ).toHaveCount(2, { timeout: 45_000 });
        await expect(
          dialog.locator('[data-testid="explorer-upload-summary"]'),
        ).toHaveAttribute("data-outcome", "success");
        await expect(
          dialog.locator('[data-testid="explorer-upload-summary"]'),
        ).toContainText(/Uploaded 2 file\(s\)/);
        expect(uploadResponses.length).toBeGreaterThanOrEqual(2);
        expect(uploadResponses.every((r) => r.status() === 200)).toBe(true);
        await expect(rows.first()).toContainText("100%");
        await page.screenshot({
          path: "test-results/live-proof-9918-upload-dialog.png",
        });

        await dialog.locator('[data-testid="explorer-upload-close"]').click();
        await expect(dialog).toHaveCount(0);
        // Folder refresh without a manual Refresh: both uploaded names land.
        await expect(list.getByText(fileA, { exact: true })).toBeVisible({
          timeout: 25_000,
        });
        await expect(list.getByText(fileB, { exact: true })).toBeVisible({
          timeout: 25_000,
        });
        expect(
          jsErrors,
          `zero JS console errors, got: ${jsErrors.join(" | ").slice(0, 500)}`,
        ).toEqual([]);
      } finally {
        await recycleFolderWithItems(request, BASE_URL, headers, folder).catch(
          () => undefined,
        );
      }
    },
  );

  test(
    "UI: duplicate-name conflict is reported and retried with overwrite",
    { tag: TAGS },
    async ({ page, request }) => {
      test.setTimeout(150_000);
      const jsErrors = trackJsErrors(page);
      const stamp = Date.now();
      const headers = adminBasicAuthHeaders();
      const folder = await seedDisposableEmptyFolder(
        request,
        BASE_URL,
        headers,
        { parentPath: "Assets", name: `qa9918cf${stamp}` },
      );
      const dupName = `qa9918dup${stamp}.txt`;
      try {
        await openSeededAssetFolder(page, folder.name);
        // First upload creates the file in the folder.
        await page.locator('[data-testid="action-upload-files"]').click();
        const dialog = page.locator(DIALOG);
        await expect(dialog).toBeVisible({ timeout: 15_000 });
        await page
          .locator('[data-testid="explorer-upload-file-input"]')
          .setInputFiles([
            {
              name: dupName,
              mimeType: "text/plain",
              buffer: Buffer.from("first version"),
            },
          ]);
        await dialog.locator('[data-testid="explorer-upload-start"]').click();
        await expect(
          dialog.locator(
            '[data-testid="explorer-upload-row"][data-status="done"]',
          ),
        ).toHaveCount(1, { timeout: 45_000 });
        await dialog.locator('[data-testid="explorer-upload-close"]').click();
        await expect(dialog).toHaveCount(0);

        // Second upload of the same file name conflicts under the default
        // "Report as conflict" policy.
        await page.locator('[data-testid="action-upload-files"]').click();
        await expect(dialog).toBeVisible({ timeout: 15_000 });
        await expect(
          dialog.locator('[data-testid="explorer-upload-conflict-mode"]'),
        ).toHaveValue("error");
        await page
          .locator('[data-testid="explorer-upload-file-input"]')
          .setInputFiles([
            {
              name: dupName,
              mimeType: "text/plain",
              buffer: Buffer.from("second version"),
            },
          ]);
        await dialog.locator('[data-testid="explorer-upload-start"]').click();
        const conflictRow = dialog.locator(
          '[data-testid="explorer-upload-row"][data-status="conflict"]',
        );
        await expect(conflictRow).toHaveCount(1, { timeout: 45_000 });
        await expect(conflictRow).toContainText(
          new RegExp(`${dupName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} already exists in that folder`),
        );
        await expect(
          dialog.locator('[data-testid="explorer-upload-summary"]'),
        ).toHaveAttribute("data-outcome", "none");

        // Switch policy to overwrite, then retry the failed/conflicting row.
        await dialog
          .locator('[data-testid="explorer-upload-conflict-mode"]')
          .selectOption("overwrite");
        const overwriteRespPromise = page.waitForResponse(
          (res) =>
            res.url().includes("uploadAssetFile") &&
            res.request().method() === "POST",
          { timeout: 45_000 },
        );
        await dialog.locator('[data-testid="explorer-upload-retry"]').click();
        const overwriteResp = await overwriteRespPromise;
        expect(overwriteResp.status()).toBe(200);
        const body = await overwriteResp.json().catch(() => ({}));
        expect(body.overwritten).toBe(true);
        await expect(
          dialog.locator(
            '[data-testid="explorer-upload-row"][data-status="done"]',
          ),
        ).toHaveCount(1, { timeout: 45_000 });
        await expect(
          dialog.locator('[data-testid="explorer-upload-summary"]'),
        ).toHaveAttribute("data-outcome", "success");
        await dialog.locator('[data-testid="explorer-upload-close"]').click();
        await expect(dialog).toHaveCount(0);
        expect(
          jsErrors,
          `zero JS console errors, got: ${jsErrors.join(" | ").slice(0, 500)}`,
        ).toEqual([]);
      } finally {
        await recycleFolderWithItems(request, BASE_URL, headers, folder).catch(
          () => undefined,
        );
      }
    },
  );
});
