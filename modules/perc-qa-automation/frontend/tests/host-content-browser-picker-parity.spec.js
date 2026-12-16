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
 * Playwright spec: ContentBrowser picker contract parity (#8340, parent #4530).
 *
 * <p>Covers the live H2 picker surfaces shipped for #8340:</p>
 * <ul>
 *   <li>folder-only picker mode (Architecture create-from-folder) selects a
 *       folder from the ExplorerTree and from the DetailList and confirms the
 *       folder path;</li>
 *   <li>multi-select mode renders DetailList row checkboxes and counts the
 *       checked rows;</li>
 *   <li>inline preview renders for a focused page item and reports through
 *       {@code onPreviewChange}.</li>
 * </ul>
 *
 * <p>The Architecture folder picker reads the live CMS folder tree. The
 * multi-select / preview checks mount the registered ContentBrowser component
 * on the live architecture SPA page through the product bridge
 * ({@code window.PercModernUI.mount}); the page preview iframe response is
 * stubbed so the assertion is deterministic.</p>
 *
 * <p>Run from {@code modules/perc-qa-automation/frontend}:</p>
 * <pre>
 *   npm run test:surface -- --path tests/host-content-browser-picker-parity.spec.js
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function architectureUrl(extra = {}) {
  const q = new URLSearchParams({
    entry: "architecture",
    _: String(Date.now()),
    ...extra,
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

/** Open the create-from-folder ContentBrowser in folder mode. */
async function openFolderBrowser(page) {
  await page.goto(architectureUrl(), { waitUntil: "domcontentloaded" });
  await expect(page.locator('[data-testid="perc-architecture-shell"]')).toBeVisible({
    timeout: 30_000,
  });
  const siteSelect = page.locator('[data-testid="architecture-site-select"]');
  await expect(siteSelect).toBeVisible({ timeout: 20_000 });
  const siteCount = await siteSelect.locator("option[value]:not([value=''])").count();
  expect(siteCount, "QA H2 cell must seed ≥1 architecture site").toBeGreaterThan(0);
  const firstSite = await siteSelect
    .locator("option[value]:not([value=''])")
    .first()
    .getAttribute("value");
  await siteSelect.selectOption(firstSite);
  await expect(page.locator('[data-testid="architecture-tree-panel"]')).toBeVisible({
    timeout: 30_000,
  });
  const action = page.locator(
    '[data-testid="architecture-action-create-from-folder"]',
  );
  await expect(action).toBeEnabled({ timeout: 20_000 });
  await action.click();
  await expect(
    page.locator('[data-testid="architecture-from-folder-dialog"]'),
  ).toBeVisible({ timeout: 10_000 });
  await page
    .locator('[data-testid="architecture-from-folder-browse-folder"]')
    .click();
  const dialog = page.locator('[data-testid="content-browser"]');
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  return dialog;
}

/** Mount ContentBrowser on the live SPA page through the product bridge. */
async function mountContentBrowser(page, props) {
  await page.goto(architectureUrl(), { waitUntil: "domcontentloaded" });
  await expect(page.locator('[data-testid="perc-architecture-shell"]')).toBeVisible({
    timeout: 30_000,
  });
  await page.waitForFunction(
    () => Boolean(window.PercModernUI && window.PercModernUI.mount),
    null,
    { timeout: 20_000 },
  );
  await page.evaluate((rawProps) => {
    const host = document.createElement("div");
    host.id = "cb-parity-host";
    host.style.cssText =
      "position:fixed;inset:0;z-index:2147483647;background:#fff;overflow:auto;padding:16px;";
    document.body.appendChild(host);
    window.__cbPreviewEvents = [];
    window.__cbConfirmed = null;
    window.PercModernUI.mount("cb-parity-host", "ContentBrowser", {
      onConfirm: (selection) => {
        window.__cbConfirmed = selection;
      },
      onCancel: () => undefined,
      onPreviewChange: (info) => {
        window.__cbPreviewEvents.push(info);
      },
      ...rawProps,
    });
  }, props);
  const dialog = page.locator("#cb-parity-host [data-testid='content-browser']");
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  return dialog;
}

test.describe("ContentBrowser picker contract parity (#8340)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test("folder-only picker selects a folder from the ExplorerTree and confirms its path", async ({
    page,
  }) => {
    const dialog = await openFolderBrowser(page);
    await expect(dialog).toHaveAttribute("data-roots", "sites");
    await expect(dialog).toHaveAttribute("data-root-path", /^\/Sites\//);
    const treeNodes = dialog.locator('[data-testid^="tree-node-"]');
    await expect(treeNodes.first()).toBeVisible({ timeout: 30_000 });
    await treeNodes.first().locator('[role="treeitem"]').click();
    await expect(
      dialog.locator('[data-testid="content-browser-selection-summary"]'),
    ).toHaveText("1 selected", { timeout: 10_000 });
    const confirm = dialog.locator('[data-testid="content-browser-confirm"]');
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(
      page.locator('[data-testid="architecture-from-folder-browser"]'),
    ).toHaveCount(0);
    await expect(
      page.locator('[data-testid="architecture-from-folder-path"]'),
    ).toHaveValue(/\/Sites\//);
  });

  test("folder-only picker selects a folder row from DetailList", async ({
    page,
  }) => {
    const dialog = await openFolderBrowser(page);
    const folderRows = dialog.locator(
      '[data-testid^="detail-row-"][data-row-kind="folder"]',
    );
    await expect(folderRows.first()).toBeVisible({ timeout: 30_000 });
    await folderRows.first().click();
    await expect(
      dialog.locator('[data-testid="content-browser-selection-summary"]'),
    ).toHaveText("1 selected", { timeout: 10_000 });
    const confirm = dialog.locator('[data-testid="content-browser-confirm"]');
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(
      page.locator('[data-testid="architecture-from-folder-path"]'),
    ).toHaveValue(/\/Sites\//);
  });

  test("multi-select mode renders DetailList row checkboxes and counts checked rows", async ({
    page,
  }) => {
    const dialog = await mountContentBrowser(page, {
      mode: "select",
      multiSelect: true,
      roots: "sites",
      initialPath: "/Sites/Corporate_Investments/Pages",
      enablePreview: false,
    });
    const itemRows = dialog.locator(
      '[data-testid^="detail-row-"][data-row-kind="item"]',
    );
    const checkboxes = itemRows.locator(
      '[data-testid^="detail-select-"]:not([data-testid="detail-select-all"])',
    );
    await expect(checkboxes.first()).toBeVisible({ timeout: 30_000 });
    await expect(dialog.locator('[data-testid="detail-select-all"]')).toBeVisible();
    expect(await checkboxes.count()).toBeGreaterThanOrEqual(2);
    await checkboxes.nth(0).click();
    await checkboxes.nth(1).click();
    await expect(
      dialog.locator('[data-testid="content-browser-selection-summary"]'),
    ).toHaveText("2 selected", { timeout: 10_000 });
    await expect(checkboxes.nth(0)).toBeChecked();
    await expect(checkboxes.nth(1)).toBeChecked();
  });

  test("inline preview pane renders for a focused page and reports through onPreviewChange", async ({
    page,
  }) => {
    await page.route("**/pagemanagement/render/page/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<html><body><p>ContentBrowser preview stub</p></body></html>",
      });
    });
    await page.route("**/assembler/render**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<html><body><p>ContentBrowser assembler preview stub</p></body></html>",
      });
    });
    const dialog = await mountContentBrowser(page, {
      mode: "select",
      multiSelect: false,
      roots: "sites",
      initialPath: "/Sites/Corporate_Investments/Pages",
      enablePreview: true,
    });
    const previewPane = dialog.locator('[data-testid="content-browser-preview"]');
    await expect(previewPane).toBeVisible();
    const itemRows = dialog.locator(
      '[data-testid^="detail-row-"][data-row-kind="item"]',
    );
    await expect(itemRows.first()).toBeVisible({ timeout: 30_000 });
    const targetId = await itemRows.first().getAttribute("data-item-id");
    await itemRows.first().click();
    const frame = dialog.locator('[data-testid="content-browser-preview-frame"]');
    await expect(frame).toBeVisible({ timeout: 15_000 });
    await expect(frame).toHaveAttribute(
      "src",
      /pagemanagement\/render\/page\/|assembler\/render/,
    );
    await page.waitForFunction(
      (id) => {
        const events = window.__cbPreviewEvents || [];
        const last = events[events.length - 1];
        return Boolean(last && last.item && last.item.id === id && last.url);
      },
      targetId,
      { timeout: 15_000 },
    );
  });
});
