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
 * Playwright spec: US3 P-Menu — action toolbar / context menu (SC-003).
 *
 * <p>Asserts the modern React {@code ActionToolbar} + {@code ContextMenu}
 * inside the Explorer SPA shell ({@code spa.jsp?entry=explorer}): the
 * toolbar mounts with its canonical role/aria-label, a right-click on a
 * live detail row mounts the server-driven context menu, and Escape closes
 * it. The retired <code>actionMenuModern.jsp</code> pilot host (#8173,
 * child of #4530) mounted the same components with demo props; its
 * bookmarks 301 to this SPA entry. Leaf key handling (Enter/Space invoke,
 * cascade pivots, disabled no-ops) is unit-covered in
 * <code>WebUI/src/test/ts/contentExplorer/ContextMenu.test.tsx</code>;
 * nested MENU catalog shape is covered by
 * <code>explorer-context-menu.spec.js</code> and
 * <code>explorer-action-toolbar-menus.spec.js</code>.</p>
 *
 * <p>Run from <code>modules/perc-qa-automation/frontend</code>:</p>
 * <pre>
 *   npm test -- tests/us3-menus.spec.js
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const {
  TEST_IDS,
  explorerSpaUrl,
} = require("./helpers/explorer-menu-bar");

async function openExplorer(page) {
  await page.goto(explorerSpaUrl(BASE_URL), { waitUntil: "networkidle" });
  await expect(page.locator(`[data-testid="${TEST_IDS.shell}"]`)).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="detail-list"]')).toBeVisible({
    timeout: 15_000,
  });
}

/** First non-disabled detail row, preferring Sites then Assets roots. */
async function firstEnabledRow(page) {
  const rows = page.locator(
    '[data-testid="detail-list"] tbody tr[data-testid^="detail-row-"]:not([aria-disabled="true"])',
  );
  if ((await rows.count()) > 0) {
    return rows.first();
  }
  for (const label of ["Sites", "Assets"]) {
    const node = page
      .locator(
        `[data-testid="tree-node-/${label}/"], [data-testid="tree-node-/${label}"], [data-testid*="tree-node"][data-testid*="${label}"]`,
      )
      .first();
    if ((await node.count()) > 0) {
      await node.click({ timeout: 10_000 });
      // Best-effort idle wait: the click already landed and the expects
      // below still gate the surface — log and continue instead of
      // swallowing silently (#6926).
      await page.waitForLoadState("networkidle").catch((err) => {
        console.warn(
          `[us3-menus] networkidle wait skipped after tree click: ${err && err.message ? err.message : err}`,
        );
      });
    }
    if ((await rows.count()) > 0) {
      return rows.first();
    }
  }
  return rows.first();
}

test.describe("US3 P-Menu — action toolbar / context menu (SC-003)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60_000);
    await loginAsAdmin(page);
  });

  test(
    "ActionToolbar mounts in the Explorer shell with role + canonical aria-label",
    { tag: ["@explorer", "@menus", "@smoke"] },
    async ({ page }) => {
      await openExplorer(page);
      const toolbar = page.locator('[data-testid="action-toolbar"]');
      await expect(toolbar).toBeVisible({ timeout: 15_000 });
      await expect(toolbar).toHaveAttribute("role", "toolbar");
      await expect(toolbar).toHaveAttribute("aria-label", "Server actions");
    },
  );

  test(
    "ActionToolbar renders actions or the empty state (load error is not success)",
    { tag: ["@explorer", "@menus", "@smoke"] },
    async ({ page }) => {
      await openExplorer(page);
      // A failed catalog load is an error, never a passing state.
      await expect(
        page.locator('[data-testid="explorer-server-actions-error"]'),
      ).toHaveCount(0);
      const items = page.locator(
        '[data-testid="action-toolbar"] [data-testid^="action-toolbar-item-"]',
      );
      const empty = page.locator('[data-testid="action-toolbar-empty"]');
      await expect
        .poll(async () => {
          const n = await items.count();
          const e = await empty.count();
          return n > 0 || e > 0;
        })
        .toBe(true);
    },
  );

  test(
    "right-click on a live row mounts the server-driven ContextMenu",
    { tag: ["@explorer", "@menus", "@smoke"] },
    async ({ page }) => {
      await openExplorer(page);
      const row = await firstEnabledRow(page);
      await expect(
        row,
        "H2 Explorer must have ≥1 enabled detail row; no soft-skip",
      ).toBeVisible({ timeout: 15_000 });
      await row.click({ button: "right" });
      const menu = page.locator('[data-testid="context-menu"]');
      await expect(menu).toBeVisible({ timeout: 15_000 });
      await expect(menu).toHaveAttribute("role", "menu");
    },
  );

  test(
    "ContextMenu is keyboard-completable: Escape closes the popup",
    { tag: ["@explorer", "@menus", "@smoke"] },
    async ({ page }) => {
      await openExplorer(page);
      const row = await firstEnabledRow(page);
      await expect(row).toBeVisible({ timeout: 15_000 });
      await row.click({ button: "right" });
      const menu = page.locator('[data-testid="context-menu"]');
      await expect(menu).toBeVisible({ timeout: 15_000 });
      await menu.focus();
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden({ timeout: 5_000 });
    },
  );

  test(
    "axe-core a11y gate — Explorer toolbar + context menu (T082b)",
    { tag: ["@explorer", "@menus", "@smoke"] },
    async ({ page }) => {
      await openExplorer(page);
      await expect(
        page.locator('[data-testid="action-toolbar"]').first(),
      ).toBeVisible({ timeout: 15_000 });
      // firstEnabledRow fails when the H2 cell has no enabled row (no soft-skip).
      const row = await firstEnabledRow(page);
      await expect(
        row,
        "H2 Explorer must have ≥1 enabled detail row; no soft-skip",
      ).toBeVisible({ timeout: 15_000 });
      await row.click({ button: "right" });
      await expect(page.locator('[data-testid="context-menu"]')).toBeVisible({
        timeout: 15_000,
      });
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="action-toolbar"], [data-testid="context-menu"]',
      });
    },
  );
});
