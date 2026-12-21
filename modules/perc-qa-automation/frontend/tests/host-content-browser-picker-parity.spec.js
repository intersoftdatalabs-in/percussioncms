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
 * Playwright spec: ContentBrowser picker contract parity (#8340, parent #4530).
 *
 * <p>Covers the live H2 picker surfaces shipped for #8340:</p>
 * <ul>
 *   <li>folder-only picker mode (Architecture create-from-folder) selects a
 *       folder from the ExplorerTree and from the DetailList and confirms the
 *       folder path;</li>
 *   <li>item picker mode (Assembly slot-add dialog,
 *       {@code spa.jsp?entry=assembly}) selects an item row, reports the
 *       selection summary, and confirm closes the picker through the SPA
 *       host's {@code onConfirm};</li>
 *   <li>inline preview pane renders an iframe for a focused page item.</li>
 * </ul>
 *
 * <p>#8733: this spec no longer mounts ContentBrowser through the legacy
 * PercModernUI bridge; it was the last live call site of that mount API
 * outside {@code bridge.ts} itself. Every leg now drives a real
 * SPA host — Architecture for the folder picker and the Assembly slot-add
 * dialog for the item picker (the established SPA picker home since
 * #8173; see {@code host-page-picker.spec.js} /
 * {@code host-asset-picker.spec.js}). The assembly host is stubbed
 * hermetically (fixture ids 42/7, canvas with one slot); the ContentBrowser
 * tree itself reads the live CMS folder tree, and the preview-location /
 * assembler render responses are stubbed so the iframe assertion is
 * deterministic.</p>
 *
 * <p>The former bridge-only {@code multiSelect: true} checkbox leg and
 * {@code onPreviewChange} host-callback leg had no live SPA host (every
 * product host mounts ContentBrowser single-select without a preview
 * callback), so they are not ported here. #8802 retired both dead props;
 * the live single-select + inline-preview contract stays covered here and
 * by the Vitest suites in
 * {@code WebUI/src/test/ts/contentBrowser/ContentBrowser.test.tsx}.</p>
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

function assemblySpaUrl(query = "") {
  const params = new URLSearchParams(
    query.startsWith("?") ? query.slice(1) : query,
  );
  params.set("entry", "assembly");
  params.set("_", String(Date.now()));
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${params.toString()}`;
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

/** Hermetic assembly host stubs (fixture ids 42/7; canvas with one slot). */
async function stubAssemblyHost(page) {
  await page.route(
    "**/services/itemmanagement/workflow/getTransitions/**",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ItemStateTransition: {
            itemId: "42",
            stateName: "Draft",
            transitionTriggers: ["Approve"],
            commentRequiredTriggers: [],
            assigneeRequiredTriggers: [],
          },
        }),
      });
    },
  );
  await page.route("**/services/actions/find/templates/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ActionMenuList: [
          {
            name: "rffPgGeneric",
            label: "Generic Page",
            url: "../assembler/render?sys_template=7",
            sortRank: 0,
            type: "MENUITEM",
          },
        ],
      }),
    });
  });
  await page.route("**/rest/editor/items/**/checkout", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  });
  await page.route("**/itemmanagement/item/fields/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "Admin",
        fields: [{ name: "sys_title", value: "Home" }],
      }),
    });
  });
  await page.route("**/services/contenttypes/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        name: "percPage",
        fields: [{ name: "sys_title", label: "Title", control: "sys_EditBox" }],
      }),
    });
  });
  await page.route(
    "**/services/assembly/preview-location**",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
          contentId: 42,
          templateId: 7,
          revision: 1,
        }),
      });
    },
  );
  await page.route(
    "**/services/assembly/slot-relationships/canvas**",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ownerId: 42,
          templateId: 7,
          slots: [
            {
              slotId: 3,
              name: "sidebar",
              label: "Sidebar",
              items: [],
            },
          ],
        }),
      });
    },
  );
  await page.route("**/assembler/render**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<html><body><p>ContentBrowser preview stub</p></body></html>",
    });
  });
  await page.route("**/pagemanagement/render/page/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<html><body><p>ContentBrowser preview stub</p></body></html>",
    });
  });
  await page.route(
    "**/itemmanagement/workflow/checkOut/**",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "{}",
      });
    },
  );
}

/** Open the slot-add ContentBrowser picker in the Assembly SPA host. */
async function openSlotAddBrowser(page) {
  await stubAssemblyHost(page);
  await page.goto(assemblySpaUrl("contentId=42&templateId=7"), {
    waitUntil: "domcontentloaded",
  });
  await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="assembly-slot-bar"]')).toBeVisible();
  await page.locator('[data-testid="assembly-slot-3"]').click();
  const add = page.locator('[data-testid="assembly-slot-add"]');
  await expect(add).toBeEnabled({ timeout: 15_000 });
  await add.click();
  const dialog = page.locator('[data-testid="content-browser"]');
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await expect(
    page.locator('[data-testid="assembly-slot-add-dialog"]'),
  ).toBeVisible({ timeout: 15_000 });
  return dialog;
}

/**
 * Browse the picker DetailList from the root to
 * {@code /Sites/Corporate_Investments/Pages} by clicking folder rows, so
 * the assertions run against item rows on the live H2 tree.
 */
async function navigatePickerToPagesFolder(dialog) {
  for (const folderName of ["Sites", "Corporate_Investments", "Pages"]) {
    const folderRow = dialog
      .locator('[data-testid^="detail-row-"][data-row-kind="folder"]')
      .filter({ hasText: folderName })
      .first();
    await expect(folderRow, `picker folder row ${folderName}`).toBeVisible({
      timeout: 30_000,
    });
    await folderRow.click();
  }
  const itemRows = dialog.locator(
    '[data-testid^="detail-row-"][data-row-kind="item"]',
  );
  await expect(itemRows.first(), "picker item rows under Pages").toBeVisible({
    timeout: 30_000,
  });
  return itemRows;
}

test.describe("ContentBrowser picker contract parity (#8340, #8733)", () => {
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

  test("item picker in the Assembly SPA slot-add dialog selects an item row and confirm closes the picker", async ({
    page,
  }) => {
    const dialog = await openSlotAddBrowser(page);
    const itemRows = await navigatePickerToPagesFolder(dialog);
    await itemRows.first().click();
    await expect(
      dialog.locator('[data-testid="content-browser-selection-summary"]'),
    ).toHaveText("1 selected", { timeout: 10_000 });
    const confirm = dialog.locator('[data-testid="content-browser-confirm"]');
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(
      page.locator('[data-testid="assembly-slot-add-dialog"]'),
    ).toBeHidden({ timeout: 15_000 });
  });

  test("inline preview pane renders for a focused page item in the Assembly SPA slot-add dialog", async ({
    page,
  }) => {
    const dialog = await openSlotAddBrowser(page);
    const previewPane = dialog.locator('[data-testid="content-browser-preview"]');
    await expect(previewPane).toBeVisible();
    const itemRows = await navigatePickerToPagesFolder(dialog);
    await itemRows.first().click();
    const frame = dialog.locator('[data-testid="content-browser-preview-frame"]');
    await expect(frame).toBeVisible({ timeout: 15_000 });
    await expect(frame).toHaveAttribute(
      "src",
      /pagemanagement\/render\/page\/|assembler\/render/,
    );
    await expect(
      dialog.locator('[data-testid="content-browser-selection-summary"]'),
    ).toHaveText("1 selected", { timeout: 10_000 });
  });
});
