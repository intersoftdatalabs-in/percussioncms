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
 * Playwright surface: #8110 / parent #4530 — Content Explorer
 * in-explorer drag-and-drop move/copy to folders and OS file upload on the
 * product route ({@code spa.jsp?entry=explorer}).
 *
 * <p>Coverage:</p>
 * <ul>
 *   <li>REST: Sites or Assets parent exists on H2 (no skip)</li>
 *   <li>UI: dropping a list row onto a tree folder POSTs
 *   {@code /rest/folders/move/item} and reports success</li>
 *   <li>UI: Ctrl-held drop POSTs {@code /rest/folders/copy/item}
 *   (move is not posted)</li>
 *   <li>UI: dropping a row onto its own folder is rejected with an
 *   accessible status and posts nothing</li>
 *   <li>UI: dropping unparseable text onto a tree folder surfaces the
 *   invalid status instead of silently no-opping (#8135)</li>
 *   <li>UI: dropping an OS file onto a tree folder POSTs the asset
 *   upload and reports per-file success</li>
 *   <li>Zero JS console errors; no serious axe violations on the shell</li>
 * </ul>
 *
 * <p>HTML5 drag events are synthesized in-page ({@code DragEvent} with a
 * real {@code DataTransfer}) because Playwright mouse drag cannot carry a
 * file list or MIME payload. The dispatched events run the same React
 * {@code onDragOver} / {@code onDrop} handlers a pointer drop runs.</p>
 *
 * <p>Tags: {@code @explorer-drag-drop} {@code @explorer} {@code @drag-drop}
 * {@code @smoke}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-drag-drop.spec.js}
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
  sitesFolderUrl,
  assetsFolderUrl,
  hasRxFolderMutationsQuery,
  seedDisposableEmptyFolder,
  seedDisposableAsset,
  treeRootLocator,
  isKnownExplorerSitesConsoleNoise,
} = require("./helpers/explorer-copy-item");
const {
  isFoldersMoveItemUrl,
  isMoveItemSuccessStatus,
} = require("./helpers/explorer-move-item");
const {
  isFoldersCopyItemUrl,
} = require("./helpers/explorer-copy-item");
const {
  expandExplorerTreeNode,
} = require("./helpers/explorer-sites-list-create");

const TAGS = ["@explorer-drag-drop", "@explorer", "@drag-drop", "@smoke"];
const EXPLORER_ITEMS_MIME = "application/x-percussion-explorer-items";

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

/**
 * Synthesize an HTML5 drop in-page. The source row is located by its
 * visible name (detail-row testids are id-keyed and not predictable from
 * seeded REST data); the tree drop target is located by its
 * {@code data-node-name} (tree testids carry the server path form, which
 * may be repository-style rather than finder-style). Returns the evaluate
 * diagnosis string.
 */
async function syntheticDrop(page, opts) {
  return page.evaluate(
    ({ sourceRowText, targetNodeName, mime, payload, fileName, copy }) => {
      const rows = Array.from(
        document.querySelectorAll('[data-testid^="detail-row-"]'),
      );
      const source =
        rows.find((row) =>
          String(row.textContent ?? "").includes(sourceRowText),
        ) ?? document.querySelector('[data-testid="detail-list"]');
      const host = Array.from(
        document.querySelectorAll('[data-testid^="tree-node-"]'),
      ).find((el) => el.getAttribute("data-node-name") === targetNodeName);
      if (!source || !host) {
        return `missing source=${!!source} target=${!!host}`;
      }
      const target =
        host.querySelector('[role="treeitem"],[role="row"]') ?? host;
      const dt = new DataTransfer();
      if (mime && payload) {
        dt.setData(mime, payload);
      }
      if (fileName) {
        dt.items.add(
          new File(["drag-drop e2e"], fileName, { type: "text/plain" }),
        );
      }
      const init = { bubbles: true, cancelable: true, ctrlKey: !!copy };
      source.dispatchEvent(
        new DragEvent("dragstart", { ...init, dataTransfer: dt }),
      );
      target.dispatchEvent(
        new DragEvent("dragenter", { ...init, dataTransfer: dt }),
      );
      target.dispatchEvent(
        new DragEvent("dragover", { ...init, dataTransfer: dt }),
      );
      const dropped = target.dispatchEvent(
        new DragEvent("drop", { ...init, dataTransfer: dt }),
      );
      return `dropped=${dropped}`;
    },
    opts,
  );
}

function dragPayload(items) {
  return JSON.stringify(
    items.map((item) => ({
      id: item.guid || "",
      name: item.name,
      path: item.path,
      type: "percFileAsset",
      category: "asset",
    })),
  );
}

test.describe("Explorer drag-and-drop move/copy and file upload (#8110)", () => {
  test(
    "REST: Sites or Assets parent exists (no skip)",
    { tag: TAGS },
    async ({ request }) => {
      test.setTimeout(30_000);
      const assetsStatus = await getStatus(request, assetsFolderUrl(BASE_URL));
      const sitesStatus = await getStatus(request, sitesFolderUrl(BASE_URL));
      expect(
        assetsStatus === 200 || sitesStatus === 200,
        `H2 demo-sites should expose /Assets or /Sites; got Assets=${assetsStatus} Sites=${sitesStatus}`,
      ).toBe(true);
    },
  );

  test(
    "UI: dropping a row onto a tree folder moves it",
    { tag: TAGS },
    async ({ page, request }) => {
      test.setTimeout(120_000);
      const jsErrors = [];
      page.on("pageerror", (err) => jsErrors.push(String(err)));
      page.on("console", (msg) => {
        if (
          msg.type() === "error" &&
          !isKnownExplorerSitesConsoleNoise(msg.text())
        ) {
          jsErrors.push(msg.text());
        }
      });

      const stamp = Date.now();
      const srcName = `qa8110src${stamp}`;
      const dstName = `qa8110dst${stamp}`;
      const headers = adminBasicAuthHeaders();
      await seedDisposableEmptyFolder(request, BASE_URL, headers, {
        parentPath: "Assets",
        name: srcName,
      });
      await seedDisposableEmptyFolder(request, BASE_URL, headers, {
        parentPath: "Assets",
        name: dstName,
      });
      const asset = await seedDisposableAsset(request, BASE_URL, headers, {
        parentPath: `/Assets/${srcName}`,
        name: `qa8110itm${stamp}`,
      });

      await loginAsAdmin(page);
      const explorerUrl = explorerProductCopyItemUrl(BASE_URL);
      expect(hasRxFolderMutationsQuery(explorerUrl)).toBe(false);
      await page.goto(explorerUrl, { waitUntil: "networkidle" });

      const shell = page.locator(`[data-testid="${COPY_TEST_IDS.shell}"]`);
      await expect(shell).toBeVisible({ timeout: 20_000 });
      const parentNode = treeRootLocator(page, "Assets").first();
      await expect(parentNode).toBeVisible({ timeout: 20_000 });
      await parentNode.click({ force: true });
      await expandExplorerTreeNode(parentNode).catch(() => undefined);
      const list = page.locator(`[data-testid="${COPY_TEST_IDS.detailList}"]`);
      await list.waitFor({ timeout: 15_000 });

      await expect(list.getByText(srcName, { exact: true })).toBeVisible({
        timeout: 20_000,
      });

      // Open the seeded source folder (double-click the list row) so the
      // asset row is genuinely rendered before the synthetic drag starts.
      await list.getByText(srcName, { exact: true }).dblclick();
      await expect(list.getByText(asset.name, { exact: true })).toBeVisible({
        timeout: 20_000,
      });

      const moveRespPromise = page.waitForResponse(
        (res) =>
          isFoldersMoveItemUrl(res.url()) &&
          res.request().method() !== "OPTIONS",
        { timeout: 30_000 },
      );
      const diag = await syntheticDrop(page, {
        sourceRowText: asset.name,
        targetNodeName: dstName,
        mime: EXPLORER_ITEMS_MIME,
        payload: dragPayload([asset]),
        copy: false,
      });
      expect(diag, `synthetic drop diagnosis: ${diag}`).toContain("dropped=");

      // The drop status banner reports the move; the list refresh follows.
      const moveResp = await moveRespPromise;
      expect(
        isMoveItemSuccessStatus(moveResp.status()),
        `move/item expected 2xx, got ${moveResp.status()}`,
      ).toBe(true);

      const banner = page.locator('[data-testid="explorer-drop-result"]');
      await expect(banner).toBeVisible({ timeout: 15_000 });
      expect(await banner.getAttribute("data-outcome")).toBe("success");
      await expect(banner).toContainText(new RegExp(dstName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
      await page.screenshot({
        path: `test-results/live-proof-8110-drag-drop-move.png`,
      });
      expect(
        jsErrors,
        `zero JS console errors, got: ${jsErrors.join(" | ").slice(0, 500)}`,
      ).toEqual([]);
    },
  );

  test(
    "UI: Ctrl-held drop copies instead of moving",
    { tag: TAGS },
    async ({ page, request }) => {
      test.setTimeout(120_000);
      const jsErrors = [];
      page.on("pageerror", (err) => jsErrors.push(String(err)));
      page.on("console", (msg) => {
        if (
          msg.type() === "error" &&
          !isKnownExplorerSitesConsoleNoise(msg.text())
        ) {
          jsErrors.push(msg.text());
        }
      });

      /** @type {Array<{ url: string, method: string }>} */
      const mutations = [];
      page.on("request", (req) => {
        const url = req.url();
        if (
          (isFoldersMoveItemUrl(url) || isFoldersCopyItemUrl(url)) &&
          req.method() !== "OPTIONS"
        ) {
          mutations.push({ url, method: req.method() });
        }
      });

      const stamp = Date.now();
      const srcName = `qa8110csrc${stamp}`;
      const dstName = `qa8110cdst${stamp}`;
      const headers = adminBasicAuthHeaders();
      await seedDisposableEmptyFolder(request, BASE_URL, headers, {
        parentPath: "Assets",
        name: srcName,
      });
      await seedDisposableEmptyFolder(request, BASE_URL, headers, {
        parentPath: "Assets",
        name: dstName,
      });
      const asset = await seedDisposableAsset(request, BASE_URL, headers, {
        parentPath: `/Assets/${srcName}`,
        name: `qa8110citm${stamp}`,
      });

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
      const list = page.locator(`[data-testid="${COPY_TEST_IDS.detailList}"]`);
      await list.waitFor({ timeout: 15_000 });
      await expect(list.getByText(srcName, { exact: true })).toBeVisible({
        timeout: 20_000,
      });

      // Open the seeded source folder (double-click the list row) so the
      // asset row is genuinely rendered before the synthetic drag starts.
      await list.getByText(srcName, { exact: true }).dblclick();
      await expect(list.getByText(asset.name, { exact: true })).toBeVisible({
        timeout: 20_000,
      });

      const copyRespPromise = page.waitForResponse(
        (res) =>
          isFoldersCopyItemUrl(res.url()) &&
          res.request().method() !== "OPTIONS",
        { timeout: 30_000 },
      );
      await syntheticDrop(page, {
        sourceRowText: asset.name,
        targetNodeName: dstName,
        mime: EXPLORER_ITEMS_MIME,
        payload: dragPayload([asset]),
        copy: true,
      });
      const copyResp = await copyRespPromise;
      expect(
        copyResp.status() === 200 || copyResp.status() === 201,
        `copy/item expected 200/201, got ${copyResp.status()}`,
      ).toBe(true);
      expect(
        mutations.filter((m) => isFoldersMoveItemUrl(m.url)),
        "Ctrl drop must not POST move",
      ).toEqual([]);

      const banner = page.locator('[data-testid="explorer-drop-result"]');
      await expect(banner).toBeVisible({ timeout: 15_000 });
      expect(await banner.getAttribute("data-outcome")).toBe("success");
      expect(
        jsErrors,
        `zero JS console errors, got: ${jsErrors.join(" | ").slice(0, 500)}`,
      ).toEqual([]);
    },
  );

  test(
    "UI: dropping a row onto its own folder is rejected with no POST",
    { tag: TAGS },
    async ({ page, request }) => {
      test.setTimeout(120_000);

      /** @type {Array<{ url: string, method: string }>} */
      const mutations = [];
      page.on("request", (req) => {
        const url = req.url();
        if (
          (isFoldersMoveItemUrl(url) || isFoldersCopyItemUrl(url)) &&
          req.method() !== "OPTIONS"
        ) {
          mutations.push({ url, method: req.method() });
        }
      });

      const stamp = Date.now();
      const srcName = `qa8110ssrc${stamp}`;
      const headers = adminBasicAuthHeaders();
      await seedDisposableEmptyFolder(request, BASE_URL, headers, {
        parentPath: "Assets",
        name: srcName,
      });
      const asset = await seedDisposableAsset(request, BASE_URL, headers, {
        parentPath: `/Assets/${srcName}`,
        name: `qa8110sitm${stamp}`,
      });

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
      const list = page.locator(`[data-testid="${COPY_TEST_IDS.detailList}"]`);
      await list.waitFor({ timeout: 15_000 });
      await expect(list.getByText(srcName, { exact: true })).toBeVisible({
        timeout: 20_000,
      });

      // Open the seeded folder itself (double-click the list row) so the
      // list shows the asset row and the list background targets the
      // asset's own parent. Dropping the asset there must be rejected.
      await list.getByText(srcName, { exact: true }).dblclick();
      await expect(list.getByText(asset.name, { exact: true })).toBeVisible({
        timeout: 20_000,
      });

      // Drop onto the list background: the target is the open folder itself.
      // The payload mirrors a production dragstart: the row path comes
      // from the same listing as the open folder, so the parent matches
      // exactly and validation must reject the drop as a no-op.
      const diag = await page.evaluate(
        ({ mime, assetName }) => {
          const listEl = document.querySelector('[data-testid="detail-list"]');
          if (!listEl) {
            return "missing detail-list";
          }
          const folderPath =
            listEl.getAttribute("data-folder-path") || "";
          const itemPath = `${folderPath.replace(/\/+$/, "")}/${assetName}`;
          const dt = new DataTransfer();
          dt.setData(
            mime,
            JSON.stringify([
              {
                id: "",
                name: assetName,
                path: itemPath,
                folderPath: "",
                type: "percFileAsset",
                category: "asset",
              },
            ]),
          );
          listEl.dispatchEvent(
            new DragEvent("dragover", {
              bubbles: true,
              cancelable: true,
              dataTransfer: dt,
            }),
          );
          const dropped = listEl.dispatchEvent(
            new DragEvent("drop", {
              bubbles: true,
              cancelable: true,
              dataTransfer: dt,
            }),
          );
          return `dropped=${dropped}`;
        },
        { mime: EXPLORER_ITEMS_MIME, assetName: asset.name },
      );
      expect(diag).toContain("dropped=");

      const banner = page.locator('[data-testid="explorer-drop-result"]');
      await expect(banner).toBeVisible({ timeout: 15_000 });
      expect(await banner.getAttribute("data-outcome")).toBe("none");
      await expect(banner).toContainText(/already in this folder/);
      expect(mutations).toEqual([]);
    },
  );

  test(
    "UI: unparseable text drag onto a tree folder surfaces invalid status with no POST (#8135)",
    { tag: TAGS },
    async ({ page, request }) => {
      test.setTimeout(120_000);

      /** @type {Array<{ url: string, method: string }>} */
      const mutations = [];
      page.on("request", (req) => {
        const url = req.url();
        if (
          (isFoldersMoveItemUrl(url) || isFoldersCopyItemUrl(url)) &&
          req.method() !== "OPTIONS"
        ) {
          mutations.push({ url, method: req.method() });
        }
      });

      const stamp = Date.now();
      const dstName = `qa8135tdst${stamp}`;
      const headers = adminBasicAuthHeaders();
      await seedDisposableEmptyFolder(request, BASE_URL, headers, {
        parentPath: "Assets",
        name: dstName,
      });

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

      // Wait for the lazy tree expansion to render the destination node.
      const dstNode = page.locator(
        `[data-testid^="tree-node-"][data-node-name="${dstName}"]`,
      );
      await expect(dstNode, `tree must show ${dstName}`).toBeVisible({
        timeout: 20_000,
      });

      // Dragover accepts bare text/plain for compat (payloads cannot be
      // inspected there), so an unparseable drop must report invalid
      // status on drop instead of silently no-opping.
      const diag = await dstNode.evaluate((el) => {
        const target =
          el.querySelector('[role="treeitem"],[role="row"]') ?? el;
        const dt = new DataTransfer();
        dt.setData("text/plain", "hello, definitely not json {{{");
        target.dispatchEvent(
          new DragEvent("dragover", {
            bubbles: true,
            cancelable: true,
            dataTransfer: dt,
          }),
        );
        const dropped = target.dispatchEvent(
          new DragEvent("drop", {
            bubbles: true,
            cancelable: true,
            dataTransfer: dt,
          }),
        );
        return `dropped=${dropped}`;
      });
      expect(diag).toMatch(/^dropped=(true|false)$/);

      const banner = page.locator('[data-testid="explorer-drop-result"]');
      await expect(banner).toBeVisible({ timeout: 15_000 });
      expect(await banner.getAttribute("data-outcome")).toBe("none");
      await expect(banner).toContainText(/Nothing to drop/);
      expect(mutations).toEqual([]);
    },
  );

  test(
    "UI: dropping an OS file onto a tree folder uploads it",
    { tag: TAGS },
    async ({ page, request }) => {
      test.setTimeout(120_000);
      const jsErrors = [];
      page.on("pageerror", (err) => jsErrors.push(String(err)));
      page.on("console", (msg) => {
        if (
          msg.type() === "error" &&
          !isKnownExplorerSitesConsoleNoise(msg.text())
        ) {
          jsErrors.push(msg.text());
        }
      });

      const stamp = Date.now();
      const dstName = `qa8110udst${stamp}`;
      const headers = adminBasicAuthHeaders();
      await seedDisposableEmptyFolder(request, BASE_URL, headers, {
        parentPath: "Assets",
        name: dstName,
      });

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
      const list = page.locator(`[data-testid="${COPY_TEST_IDS.detailList}"]`);
      await list.waitFor({ timeout: 15_000 });

      // Wait for the lazy tree expansion to render the destination node
      // before dispatching the synthetic drop.
      const dstNode = page.locator(
        `[data-testid^="tree-node-"][data-node-name="${dstName}"]`,
      );
      await expect(dstNode, `tree must show ${dstName}`).toBeVisible({
        timeout: 20_000,
      });

      const uploadRespPromise = page.waitForResponse(
        (res) =>
          res.url().includes("uploadAssetFile") &&
          res.request().method() === "POST",
        { timeout: 30_000 },
      );
      const fileName = `qa8110drop${stamp}.txt`;
      const diag = await syntheticDrop(page, {
        sourceRowText: dstName,
        targetNodeName: dstName,
        fileName,
        copy: false,
      });
      expect(diag, `synthetic file drop diagnosis: ${diag}`).toMatch(
        /^dropped=(true|false)$/,
      );
      const uploadResp = await uploadRespPromise;
      expect(
        uploadResp.ok(),
        `upload expected 2xx, got ${uploadResp.status()}`,
      ).toBe(true);

      const banner = page.locator('[data-testid="explorer-drop-result"]');
      await expect(banner).toBeVisible({ timeout: 15_000 });
      expect(await banner.getAttribute("data-outcome")).toBe("success");
      await expect(banner).toContainText(/Uploaded 1 file/);
      await page.screenshot({
        path: `test-results/live-proof-8110-drag-drop-upload.png`,
      });
      expect(
        jsErrors,
        `zero JS console errors, got: ${jsErrors.join(" | ").slice(0, 500)}`,
      ).toEqual([]);
    },
  );
});
