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
 * Playwright: #9824 / parent #4530 — Explorer Favorites (star/unstar pages
 * and the Favorites view) over the same server-side bookmark set Home uses
 * ({@code item/mycontent}).
 *
 * Tags: @explorer-favorites @explorer @smoke
 *
 * npm run test:surface -- --path tests/explorer-favorites.spec.js
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const {
  TEST_IDS,
  addToMyPagesUrl,
  bookmarkServicesRoot,
  explorerFavoritesUrl,
  isKnownExplorerFavoritesConsoleNoise,
  uniqueFavoriteIds,
} = require("./helpers/explorer-favorites");

const TAGS = ["@explorer-favorites", "@explorer", "@smoke"];

async function openExplorer(page) {
  const jsErrors = [];
  page.on("pageerror", (err) => jsErrors.push(String(err)));
  page.on("console", (msg) => {
    if (
      msg.type() === "error" &&
      !isKnownExplorerFavoritesConsoleNoise(msg.text())
    ) {
      jsErrors.push(msg.text());
    }
  });
  await loginAsAdmin(page);
  await page.goto(explorerFavoritesUrl(BASE_URL), {
    waitUntil: "domcontentloaded",
  });
  await expect(page.locator(`[data-testid="${TEST_IDS.shell}"]`)).toBeVisible({
    timeout: 30_000,
  });
  return jsErrors;
}

async function openFavoritesPanel(page) {
  await page.locator(`[data-testid="${TEST_IDS.favoritesToggle}"]`).click();
  await expect(
    page.locator(`[data-testid="${TEST_IDS.favoritesPanel}"]`),
  ).toBeVisible({ timeout: 10_000 });
}

/**
 * Snapshot every pre-existing favorite id from the open panel. The spec
 * account is shared (configured admin), so clearing must never destroy
 * favorites that existed before the run (#9834, AGENTS.md Test
 * Independence): callers restore this snapshot in a finally-equivalent
 * path via {@link restoreFavoriteIds}.
 */
async function snapshotFavoriteIds(page) {
  const removes = page.locator(`[data-testid="${TEST_IDS.favoritesRemove}"]`);
  const empty = page.locator(`[data-testid="${TEST_IDS.favoritesEmpty}"]`);
  await expect
    .poll(async () => (await removes.count()) + (await empty.count()), {
      timeout: 30_000,
    })
    .toBeGreaterThan(0);
  const ids = await removes.evaluateAll((els) =>
    els.map((el) => el.getAttribute("data-favorite-id") || ""),
  );
  return uniqueFavoriteIds(ids);
}

/**
 * Re-add snapshotted favorites through the bookmark REST surface in the
 * authenticated page context. Any non-2xx restore fails the run instead
 * of silently leaving the account depleted.
 */
async function restoreFavoriteIds(page, ids) {
  const wanted = uniqueFavoriteIds(ids);
  if (wanted.length === 0) {
    return;
  }
  const servicesRoot = bookmarkServicesRoot(new URL(page.url()).pathname);
  const urls = wanted.map((id) => addToMyPagesUrl(servicesRoot, id));
  const results = await page.evaluate(async (restoreUrls) =>
    Promise.all(
      restoreUrls.map(async (url) => {
        const res = await fetch(url, {
          method: "PUT",
          credentials: "same-origin",
          headers: { Accept: "application/json" },
        });
        return { url, status: res.status };
      }),
    ), urls);
  const failed = results.filter((r) => r.status < 200 || r.status >= 300);
  if (failed.length > 0) {
    throw new Error(
      `failed to restore pre-existing favorites: ${JSON.stringify(failed)}`,
    );
  }
}

/** Remove every existing favorite through the panel so the run starts clean. */
async function clearExistingFavorites(page) {
  const removes = page.locator(`[data-testid="${TEST_IDS.favoritesRemove}"]`);
  for (let i = 0; i < 30; i += 1) {
    const before = await removes.count();
    if (before === 0) {
      return;
    }
    await removes.first().click();
    await expect
      .poll(async () => removes.count(), { timeout: 15_000 })
      .toBeLessThan(before);
  }
}

/**
 * Snapshot the account's favorites, clear them for the body, then restore
 * the snapshot whatever the body did. A restore failure is only reported
 * when the body itself passed, so it never masks the real test failure.
 */
async function runWithClearedFavorites(page, body) {
  const snapshot = await snapshotFavoriteIds(page);
  await clearExistingFavorites(page);
  let failure = null;
  try {
    await body();
  } catch (err) {
    failure = err;
  }
  try {
    await restoreFavoriteIds(page, snapshot);
  } catch (restoreErr) {
    if (failure) {
      console.error(
        "explorer-favorites: favorite restore also failed:",
        restoreErr,
      );
    } else {
      failure = restoreErr;
    }
  }
  if (failure) {
    throw failure;
  }
}

/** Click a folder row and wait for the list's paginatedFolder refresh. */
async function clickFolderRow(page, row, dblclick) {
  const loaded = page
    .waitForResponse(
      (res) => res.url().includes("/paginatedFolder/") && res.status() === 200,
      { timeout: 30_000 },
    )
    .catch(() => null);
  if (dblclick) {
    await row.dblclick({ force: true });
  } else {
    await row.click();
  }
  await loaded;
}

/**
 * Browse /Sites → first site folder → descend folder rows until page rows
 * appear (bounded walk). Returns the list's first item row.
 */
async function browseToPageRows(page) {
  const shell = page.locator(`[data-testid="${TEST_IDS.shell}"]`);
  const root = page.locator(
    `[data-testid="${TEST_IDS.tree}"] [data-testid="tree-node-/Sites/"], [data-testid="${TEST_IDS.tree}"] [data-testid="tree-node-/Sites"]`,
  );
  await expect(root.first()).toBeVisible({ timeout: 30_000 });
  await root.first().click();
  await expect(shell).toHaveAttribute(
    "data-selected-folder-path",
    /\/Sites\/?$/,
  );
  const list = page.locator(`[data-testid="${TEST_IDS.detailList}"]`);
  const folderRows = list.locator(
    'tbody tr[data-row-kind="folder"]',
  );
  const itemRows = list.locator('tbody tr[data-row-kind="item"]');
  await expect(folderRows.first()).toBeVisible({ timeout: 20_000 });
  const siteFolder = folderRows
    .filter({ hasText: "Corporate_Investments" })
    .first();
  const target =
    (await siteFolder.count()) > 0 ? siteFolder : folderRows.first();
  await clickFolderRow(page, target, true);
  for (let depth = 0; depth < 5; depth += 1) {
    await expect
      .poll(async () => (await itemRows.count()) + (await folderRows.count()), {
        timeout: 30_000,
      })
      .toBeGreaterThan(0);
    if ((await itemRows.count()) > 0) {
      return itemRows.first();
    }
    await clickFolderRow(page, folderRows.first(), true);
  }
  throw new Error("no page rows found under /Sites within 5 folder levels");
}

test.describe("Explorer Favorites (#9824 / #4530)", () => {
  test(
    "UI: star a page row, see it in Favorites with open/preview/edit, unstar removes it",
    { tag: TAGS },
    async ({ page }) => {
      test.setTimeout(180_000);
      const jsErrors = await openExplorer(page);
      await openFavoritesPanel(page);
      await runWithClearedFavorites(page, async () => {
        await expect(
          page.locator(`[data-testid="${TEST_IDS.favoritesEmpty}"]`),
        ).toBeVisible({ timeout: 10_000 });
        // Close the panel so the list column is unobstructed.
        await page.locator(`[data-testid="${TEST_IDS.favoritesToggle}"]`).click();

        const itemRow = await browseToPageRows(page);
        const itemName = await itemRow.getAttribute("data-item-name");
        const star = itemRow.locator(
          `[data-testid^="${TEST_IDS.favoriteButtonPrefix}"]`,
        );
        await expect(star).toBeVisible({ timeout: 10_000 });
        await expect(star).toHaveAttribute("aria-pressed", "false");

        await star.click();
        await expect(star).toHaveAttribute("aria-pressed", "true", {
          timeout: 15_000,
        });
        // Selecting the page exposes the item-toolbar Favorites toggle, pressed.
        await itemRow.click();
        const toolbarToggle = page.locator(
          `[data-testid="${TEST_IDS.selectedFavoriteToggle}"]`,
        );
        await expect(toolbarToggle).toBeVisible({ timeout: 10_000 });
        await expect(toolbarToggle).toHaveAttribute("aria-pressed", "true");

        await openFavoritesPanel(page);
        const favRow = page.locator(`[data-testid="${TEST_IDS.favoritesRow}"]`, {
          hasText: itemName,
        });
        await expect(favRow).toBeVisible({ timeout: 10_000 });
        await expect(
          favRow.locator(`[data-testid="${TEST_IDS.favoritesOpen}"]`),
        ).toBeVisible();
        await expect(
          favRow.locator(`[data-testid="${TEST_IDS.favoritesPreview}"]`),
        ).toBeVisible();
        await expect(
          favRow.locator(`[data-testid="${TEST_IDS.favoritesEdit}"]`),
        ).toBeVisible();
        await expectNoSeriousA11yViolations(
          page,
          `[data-testid="${TEST_IDS.shell}"]`,
        );
        await page.screenshot({
          path: "test-results/live-proof-9824-explorer-favorites.png",
        });

        // Unstar from the Favorites panel removes the row and unpresses the star.
        await favRow
          .locator(`[data-testid="${TEST_IDS.favoritesRemove}"]`)
          .click();
        await expect(favRow).toHaveCount(0, { timeout: 15_000 });
        await expect(star).toHaveAttribute("aria-pressed", "false", {
          timeout: 15_000,
        });
        await expect(
          page.locator(`[data-testid="${TEST_IDS.favoritesEmpty}"]`),
        ).toBeVisible({ timeout: 10_000 });
        expect(jsErrors, jsErrors.join("\n")).toEqual([]);
      });
    },
  );

  test(
    "UI: folder rows show no star and the empty Favorites panel states pages-only",
    { tag: TAGS },
    async ({ page }) => {
      test.setTimeout(120_000);
      const jsErrors = await openExplorer(page);
      await openFavoritesPanel(page);
      await runWithClearedFavorites(page, async () => {
        const empty = page.locator(`[data-testid="${TEST_IDS.favoritesEmpty}"]`);
        await expect(empty).toBeVisible({ timeout: 10_000 });
        await expect(empty).toContainText("No favorite pages yet");
        const hint = page.locator(
          `[data-testid="${TEST_IDS.favoritesEmptyHint}"]`,
        );
        await expect(hint).toBeVisible();
        await expect(hint).toContainText("Favorites lists pages only");

        // Browse a folder of folders: no row shows a star button.
        const root = page.locator(
          `[data-testid="${TEST_IDS.tree}"] [data-testid="tree-node-/Sites/"], [data-testid="${TEST_IDS.tree}"] [data-testid="tree-node-/Sites"]`,
        );
        await root.first().click();
        const folderRows = page.locator(
          `[data-testid="${TEST_IDS.detailList}"] tbody tr[data-row-kind="folder"]`,
        );
        await expect(folderRows.first()).toBeVisible({ timeout: 20_000 });
        await expect(
          page.locator(`[data-testid^="${TEST_IDS.favoriteButtonPrefix}"]`),
        ).toHaveCount(0);
        expect(jsErrors, jsErrors.join("\n")).toEqual([]);
      });
    },
  );
});
