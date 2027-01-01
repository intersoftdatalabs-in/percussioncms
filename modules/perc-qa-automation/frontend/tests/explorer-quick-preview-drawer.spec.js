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
 * Playwright surface: #9804 / parent #4530 — embedded quick-preview drawer.
 *
 * <p>Preview opens a sandboxed iframe drawer inside Content Explorer instead
 * of a popup window. Verifies desktop/mobile viewport toggle, open-in-new-tab
 * fallback, Escape / Close focus restoration, and the graceful fallback
 * message when an asset preview URL is unavailable.</p>
 *
 * <p>Tags: {@code @explorer-quick-preview} {@code @explorer} {@code @preview}</p>
 *
 * <p>Run:
 * {@code npm run test:surface -- --path tests/explorer-quick-preview-drawer.spec.js}</p>
 */

const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const { pathItemRows } = require("./helpers/demo-sites");
const {
  encodeFolderListPath,
  pathFolderServiceUrl,
} = require("./helpers/explorer-sites-list-create");
const {
  TEST_IDS,
  explorerMobilePreviewUrl,
  isDesktopPreviewWindowUrl,
  isKnownExplorerMobilePreviewConsoleNoise,
  isMobilePreviewWindowUrl,
} = require("./helpers/explorer-mobile-preview");

const TAGS = ["@explorer-quick-preview", "@explorer", "@preview"];

const PREVIEW_DOUBLE =
  "<!DOCTYPE html><html><body>explorer-preview-double</body></html>";

const DRAWER = '[data-testid="explorer-preview-drawer"]';
const FRAME = '[data-testid="explorer-preview-frame"]';

async function openExplorer(page) {
  const jsErrors = [];
  page.on("pageerror", (err) => jsErrors.push(String(err)));
  page.on("console", (msg) => {
    if (
      msg.type() === "error" &&
      !isKnownExplorerMobilePreviewConsoleNoise(msg.text())
    ) {
      jsErrors.push(msg.text());
    }
  });
  await loginAsAdmin(page);
  await installPreviewDoubles(page);
  await page.goto(explorerMobilePreviewUrl(BASE_URL), {
    waitUntil: "domcontentloaded",
  });
  await expect(page.locator(`[data-testid="${TEST_IDS.shell}"]`)).toBeVisible({
    timeout: 30_000,
  });
  return jsErrors;
}

async function installPreviewDoubles(page) {
  const fulfill = (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: PREVIEW_DOUBLE,
    });
  const context = page.context();
  await context.route("**/pagemanagement/render/page/**", fulfill);
  await context.route("**/assembler/render**", fulfill);
  await context.route("**/Sites/**", async (route) => {
    const url = route.request().url();
    if (!/percmobilepreview=/i.test(url)) {
      return route.continue();
    }
    return fulfill(route);
  });
}

function rowPath(item) {
  if (!item || typeof item !== "object") {
    return "";
  }
  return String(item.path || item.folderPath || "")
    .trim()
    .replace(/\\/g, "/");
}

function isFolderRow(item) {
  const type = String(item.type || "").trim().toLowerCase();
  const category = String(item.category || "").trim().toLowerCase();
  const path = rowPath(item);
  return (
    type === "folder" ||
    type === "fsfolder" ||
    type === "site" ||
    category === "folder" ||
    category === "site" ||
    path.endsWith("/")
  );
}

function publishKind(item) {
  if (!item || isFolderRow(item)) {
    return "none";
  }
  if (!String(item.id || "").trim()) {
    return "none";
  }
  const token = `${item.type || ""} ${item.category || ""}`.toLowerCase();
  const path = rowPath(item).toLowerCase();
  if (
    token.includes("asset") ||
    path === "/assets" ||
    path.startsWith("/assets/")
  ) {
    return "asset";
  }
  if (
    token.includes("page") ||
    path === "/sites" ||
    path.startsWith("/sites/")
  ) {
    return "page";
  }
  return "none";
}

function safeItemName(name) {
  return (
    typeof name === "string" &&
    name.trim().length > 0 &&
    !/[\r\n"\\]/.test(name)
  );
}

async function findListedItem(page, kind) {
  const queue = kind === "asset" ? ["/Sites", "/Assets"] : ["/Sites"];
  const seen = new Set();
  while (queue.length > 0 && seen.size < 80) {
    const folder = queue.shift();
    if (!folder || seen.has(folder)) {
      continue;
    }
    seen.add(folder);
    const url = `${pathFolderServiceUrl(BASE_URL)}/${encodeFolderListPath(folder)}`;
    const response = await page.request.get(url);
    if (!response.ok()) {
      continue;
    }
    let body;
    try {
      body = await response.json();
    } catch {
      continue;
    }
    for (const row of pathItemRows(body)) {
      if (!row || typeof row !== "object") {
        continue;
      }
      const match = publishKind(row) === kind && safeItemName(row.name);
      if (match) {
        return { folder, name: String(row.name).trim() };
      }
      if (isFolderRow(row)) {
        const child = rowPath(row).replace(/\/+$/, "");
        const next =
          child ||
          `${folder.replace(/\/+$/, "")}/${String(row.name || "").trim()}`;
        if (next && !seen.has(next)) {
          queue.push(next);
        }
      }
    }
  }
  return null;
}

async function openFolderListing(page, folderPath) {
  const root = String(BASE_URL || "").replace(/\/$/, "");
  await page.goto(
    `${root}/Rhythmyx/cm/app/spa.jsp?entry=explorer&path=${encodeURIComponent(folderPath)}&_=${Date.now()}`,
    { waitUntil: "domcontentloaded" },
  );
  await expect(page.locator(`[data-testid="${TEST_IDS.shell}"]`)).toBeVisible({
    timeout: 30_000,
  });
  await page
    .locator(`[data-testid="${TEST_IDS.detailList}"]`)
    .waitFor({ timeout: 20_000 });
}

async function selectNamedItem(page, name) {
  const row = page.locator(
    `[data-testid="${TEST_IDS.detailList}"] tbody tr[data-row-kind="item"][data-item-name=${JSON.stringify(name)}]`,
  );
  await expect(row.first()).toBeVisible({ timeout: 20_000 });
  await row.first().click({ force: true });
}

test.describe("Explorer embedded quick-preview drawer (#9804 / #4530)", () => {
  test(
    "UI: page preview opens a sandboxed drawer with desktop/mobile toggle, new-tab action and Escape focus restore",
    { tag: TAGS },
    async ({ page }) => {
      test.setTimeout(180_000);
      const jsErrors = await openExplorer(page);
      const listed = await findListedItem(page, "page");
      expect(listed, "H2 Explorer has no selectable page").toBeTruthy();
      await openFolderListing(page, listed.folder);
      await selectNamedItem(page, listed.name);

      const preview = page.locator(
        `[data-testid="${TEST_IDS.desktopPreview}"]`,
      );
      await expect(preview).toBeEnabled({ timeout: 15_000 });
      await preview.click();

      const drawer = page.locator(DRAWER);
      await expect(drawer).toBeVisible({ timeout: 15_000 });
      await expect(drawer).toHaveAttribute("data-viewport", "desktop");
      await expect(drawer).toHaveAttribute("data-preview-available", "true");
      const frame = page.locator(FRAME);
      const desktopSrc = (await frame.getAttribute("src")) || "";
      expect(isDesktopPreviewWindowUrl(desktopSrc)).toBe(true);
      expect(desktopSrc).not.toContain("percmobilepreview=true");
      expect((await frame.getAttribute("sandbox")) || "").toMatch(
        /allow-scripts/,
      );

      // Proof capture: embedded quick-preview drawer with desktop viewport.
      await page.screenshot({
        path: path.join(
          __dirname,
          "..",
          "test-results",
          "live-proof-9804-quick-preview-drawer.png",
        ),
      });

      await page
        .locator('[data-testid="explorer-preview-viewport-mobile"]')
        .click();
      await expect(drawer).toHaveAttribute("data-viewport", "mobile");
      const mobileSrc = (await frame.getAttribute("src")) || "";
      expect(isMobilePreviewWindowUrl(mobileSrc)).toBe(true);

      const popupPromise = page.waitForEvent("popup", { timeout: 15_000 });
      await page.locator('[data-testid="explorer-preview-open-new-tab"]').click();
      const popup = await popupPromise;
      expect(isMobilePreviewWindowUrl(popup.url())).toBe(true);
      await popup.close();

      await expectNoSeriousA11yViolations(page, {
        scope: DRAWER,
        exclude: [FRAME],
      });

      await page.keyboard.press("Escape");
      await expect(drawer).toHaveCount(0);
      await expect(preview).toBeFocused();
      expect(jsErrors, jsErrors.join("\n")).toEqual([]);
    },
  );

  test(
    "UI: keyboard Tab enters the preview frame, cycles through the drawer chrome and Escape restores focus",
    { tag: TAGS },
    async ({ page }) => {
      test.setTimeout(180_000);
      const jsErrors = await openExplorer(page);
      const listed = await findListedItem(page, "page");
      expect(listed, "H2 Explorer has no selectable page").toBeTruthy();
      await openFolderListing(page, listed.folder);
      await selectNamedItem(page, listed.name);

      const preview = page.locator(
        `[data-testid="${TEST_IDS.desktopPreview}"]`,
      );
      await expect(preview).toBeEnabled({ timeout: 15_000 });
      await preview.click();

      const drawer = page.locator(DRAWER);
      await expect(drawer).toBeVisible({ timeout: 15_000 });
      const frame = page.locator(FRAME);
      const close = page.locator('[data-testid="explorer-preview-close"]');
      const desktopToggle = page.locator(
        '[data-testid="explorer-preview-viewport-desktop"]',
      );
      // Initial focus lands on Close; Tab must enter the preview frame
      // instead of wrapping back to the first chrome control (#9804).
      await expect(close).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(frame).toBeFocused({ timeout: 10_000 });

      // Tab past the framed document lands on the post-frame sentinel,
      // which redirects to the first control: the cycle stays inside
      // the modal instead of escaping to the Explorer behind it.
      await page.keyboard.press("Tab");
      await expect(desktopToggle).toBeFocused({ timeout: 10_000 });
      await expect(drawer).toBeVisible();

      // Shift+Tab from the first control wraps onto the frame, and
      // Shift+Tab out of the frame returns to Close (the control
      // before the frame in DOM order).
      await page.keyboard.press("Shift+Tab");
      await expect(frame).toBeFocused({ timeout: 10_000 });
      await page.keyboard.press("Shift+Tab");
      await expect(close).toBeFocused({ timeout: 10_000 });

      await page.keyboard.press("Escape");
      await expect(drawer).toHaveCount(0);
      await expect(preview).toBeFocused();
      expect(jsErrors, jsErrors.join("\n")).toEqual([]);
    },
  );

  test(
    "UI: asset preview shows a graceful fallback when the view URL is unavailable and Close restores focus",
    { tag: TAGS },
    async ({ page }) => {
      test.setTimeout(180_000);
      const jsErrors = await openExplorer(page);
      await page.route("**/assetmanagement/asset/assetViewUrl/**", (route) =>
        route.fulfill({
          status: 200,
          contentType: "text/plain",
          body: "   ",
        }),
      );
      const listed = await findListedItem(page, "asset");
      expect(listed, "H2 Explorer has no selectable asset").toBeTruthy();
      await openFolderListing(page, listed.folder);
      await selectNamedItem(page, listed.name);

      const preview = page.locator(
        `[data-testid="${TEST_IDS.desktopPreview}"]`,
      );
      await expect(preview).toBeEnabled({ timeout: 15_000 });
      await preview.click();

      const drawer = page.locator(DRAWER);
      await expect(drawer).toBeVisible({ timeout: 15_000 });
      await expect(drawer).toHaveAttribute("data-preview-kind", "asset");
      await expect(drawer).toHaveAttribute("data-preview-available", "false");
      await expect(page.locator(FRAME)).toHaveCount(0);
      await expect(
        page.locator('[data-testid="explorer-preview-fallback"]'),
      ).toContainText("Preview is not available for this item");
      await expect(
        page.locator('[data-testid="explorer-preview-open-new-tab"]'),
      ).toBeDisabled();

      await page.locator('[data-testid="explorer-preview-close"]').click();
      await expect(drawer).toHaveCount(0);
      await expect(preview).toBeFocused();
      expect(jsErrors, jsErrors.join("\n")).toEqual([]);
    },
  );
});
