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
 * Playwright spec: US5 P-Search — search panel (FR-017).
 *
 * <p>Asserts the modern React {@code SearchPanel} inside the Explorer SPA
 * shell ({@code spa.jsp?entry=explorer}, view-tools Search toggle) and the
 * form submit / loading / empty / error wiring against the live docker dev
 * CMS at <code>http://localhost:9992</code>. The retired
 * <code>searchModern.jsp</code> pilot host (#8173, child of #4530) mounted
 * the same component; its bookmarks 301 to this SPA entry.</p>
 *
 * <p>Notes:</p>
 * <ul>
 *   <li>The dev CMS's search REST endpoint
 *       (<code>/Rhythmyx/services/searchmanagement/search/get/extendedresults</code>)
 *       returns HTTP 500 against the minimal Derby image (no search
 *       index installed). The Playwright tests use the live endpoint so
 *       they exercise the error / loading wiring that real users
 *       see on a system with no populated search index. SC-005
 *       (\u226410 s on a \u2265500-child folder search) and the per-search
 *       acceptance criteria are gated on a system-installed CMS.</li>
 *   <li>The Vitest mapper tests
 *       (<code>WebUI/src/test/ts/contentExplorer/searchApi.test.ts</code>,
 *       <code>SearchPanel.test.tsx</code>) cover the structural surface
 *       with the REST mocked, so this spec is the wiring smoke test.</li>
 * </ul>
 *
 * <p>Run from <code>modules/perc-qa-automation/frontend</code>:</p>
 * <pre>
 *   npm test -- tests/us5-search.spec.js
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const {
  TEST_IDS,
  explorerSpaUrl,
} = require("./helpers/explorer-menu-bar");

const EXPLORER_URL = () => explorerSpaUrl(BASE_URL);
const PANEL = '[data-testid="search-panel"]';

/**
 * Open the Explorer SPA shell and toggle the Search panel on.
 * @param {import("@playwright/test").Page} page
 */
async function openSearchPanel(page) {
  await page.goto(EXPLORER_URL(), { waitUntil: "networkidle" });
  await expect(
    page.locator(`[data-testid="${TEST_IDS.shell}"]`),
  ).toBeVisible({ timeout: 20_000 });
  const toggle = page.locator('[data-testid="explorer-view-tool-search"]');
  await expect(toggle).toBeVisible({ timeout: 15_000 });
  await toggle.click();
  const panel = page.locator(PANEL);
  await expect(panel).toBeVisible({ timeout: 15_000 });
  return panel;
}

test.describe("US5 P-Search — search panel (FR-017)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60_000);
    await loginAsAdmin(page);
  });

  test(
    "SearchPanel mounts in the Explorer shell with input + submit",
    { tag: ["@explorer", "@search", "@smoke"] },
    async ({ page }) => {
      const panel = await openSearchPanel(page);
      await expect(
        panel.locator('[data-testid="search-panel-input"]'),
      ).toBeVisible();
      await expect(
        panel.locator('[data-testid="search-panel-submit"]'),
      ).toBeVisible();
    },
  );

  test(
    "legacy miller-column Finder chrome is NOT loaded on the Explorer shell",
    { tag: ["@explorer", "@search", "@smoke"] },
    async ({ page }) => {
      await page.goto(EXPLORER_URL(), { waitUntil: "networkidle" });
      await expect(
        page.locator(`[data-testid="${TEST_IDS.shell}"]`),
      ).toBeVisible({ timeout: 20_000 });
      await expect(page.locator(".perc-mcol")).toHaveCount(0);
    },
  );

  test(
    "submitting a query transitions the panel out of idle (loading or error)",
    { tag: ["@explorer", "@search", "@smoke"] },
    async ({ page }) => {
      const panel = await openSearchPanel(page);
      const input = panel.locator('[data-testid="search-panel-input"]');
      await input.fill("test query");
      await panel.locator('[data-testid="search-panel-submit"]').click();
      // Either the loading indicator appears (mock-wired) or the error
      // panel appears (the real dev-CMS endpoint returns 500). Both are
      // valid post-submit states; we assert that the panel is no longer
      // in idle (i.e. some non-input UI is rendered).
      await expect(
        panel
          .locator(
            '[data-testid="search-panel-loading"], [data-testid="search-panel-error"], [data-testid="search-panel-empty"], [data-testid="search-panel-results"]',
          )
          .first(),
      ).toBeVisible({ timeout: 15_000 });
    },
  );

  test(
    "axe-core a11y gate — SearchPanel mounted in the Explorer shell (T082b)",
    { tag: ["@explorer", "@search", "@smoke"] },
    async ({ page }) => {
      const panel = await openSearchPanel(page);
      // Confirm legacy Finder chrome is absent (echo of US6 expectation).
      await expect(page.locator(".perc-mcol")).toHaveCount(0);
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="search-panel"]',
      });
    },
  );

  test(
    "advanced filters + save affordance are visible before any run (#8112)",
    { tag: ["@explorer", "@search", "@smoke"] },
    async ({ page }) => {
      const panel = await openSearchPanel(page);
      // Structured criteria fieldset with the filter controls (#9917 adds
      // selector suggestions, native date ranges, and Clear filters).
      await expect(
        panel.locator('[data-testid="search-panel-filters"]'),
      ).toBeVisible();
      for (const testId of [
        "search-panel-filter-folder",
        "search-panel-filter-content-type",
        "search-panel-filter-workflow-state",
        "search-panel-filter-author",
        "search-panel-filter-created-from",
        "search-panel-filter-created-to",
        "search-panel-filter-modified-from",
        "search-panel-filter-modified-to",
        "search-panel-filter-clear",
      ]) {
        await expect(panel.locator(`[data-testid="${testId}"]`)).toBeVisible();
      }
      // No ad-hoc run yet: Save stays disabled and no pager is shown.
      await expect(
        panel.locator('[data-testid="search-panel-save-open"]'),
      ).toBeDisabled();
      await expect(
        panel.locator('[data-testid="search-panel-pager"]'),
      ).toHaveCount(0);
    },
  );

  test(
    "submitting a query enables save-as-saved-search; save dialog opens with no POST (#8112)",
    { tag: ["@explorer", "@search", "@smoke"] },
    async ({ page }) => {
      const panel = await openSearchPanel(page);
      await panel.locator('[data-testid="search-panel-input"]').fill("test query");
      await panel.locator('[data-testid="search-panel-submit"]').click();
      // Terminal state: results, empty, or the live-endpoint 500 error panel.
      // Every one is post-run, so Save is enabled in all three.
      await expect(
        panel
          .locator(
            '[data-testid="search-panel-error"], [data-testid="search-panel-empty"], [data-testid="search-panel-results"]',
          )
          .first(),
      ).toBeVisible({ timeout: 15_000 });
      await expect(
        panel.locator('[data-testid="search-panel-save-open"]'),
      ).toBeEnabled({ timeout: 15_000 });
      // Opening the dialog issues no POST: no error/success chrome appears.
      await panel.locator('[data-testid="search-panel-save-open"]').click();
      await expect(
        panel.locator('[data-testid="search-panel-save-dialog"]'),
      ).toBeVisible({ timeout: 15_000 });
      await expect(
        panel.locator('[data-testid="search-panel-save-error"]'),
      ).toHaveCount(0);
      await expect(
        panel.locator('[data-testid="search-panel-save-notice"]'),
      ).toHaveCount(0);
      await expect(
        panel.locator('[data-testid="search-panel-save-name"]'),
      ).toBeVisible();
      // Live proof screenshot (C5 Tier L): save-as-saved-search dialog open
      // with no POST (#8173 re-home of the #8112 proof). Captured on the
      // passing run; committed under docs/ai-generated/proofs/issue-8173-*.png.
      await page.screenshot({
        path: "test-results/live-proof-8173-search-panel.png",
        fullPage: true,
      });
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="search-panel"]',
      });
    },
  );
});
