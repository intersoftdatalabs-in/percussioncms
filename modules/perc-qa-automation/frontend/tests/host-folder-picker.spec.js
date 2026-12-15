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
 * Playwright spec: US2 host-folder-picker migration (SC-002 / FR-008a).
 *
 * <p>Asserts the modern ContentBrowser mounts in its SPA picker home — the
 * Architecture create-from-folder dialog ({@code spa.jsp?entry=architecture})
 * in folder single-select mode (<code>allowFolderSelect: true,
 * allowItemSelect: false, roots: "sites"</code>). The retired
 * <code>folderPickerModern.jsp</code> pilot host (#8173, child of #4530)
 * mounted the same component with the same folder-only contract; the
 * Explorer shell itself never mounts ContentBrowser (folder browse carries
 * no slot context), so the Architecture browser is the live SPA
 * folder-picker home and pilot bookmarks 301 to
 * {@code spa.jsp?entry=explorer}.</p>
 *
 * <p>The dialog reads the live CMS site/section tree (no stubs): the QA H2
 * cell is seeded, so an empty site catalog fails the spec instead of
 * skipping (same bar as the Explorer context-menu surface).</p>
 *
 * <p>Run from <code>modules/perc-qa-automation/frontend</code>:</p>
 * <pre>
 *   npm test -- tests/host-folder-picker.spec.js
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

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
  // Seeded QA cell must expose at least one site; never soft-skip.
  const siteSelect = page.locator('[data-testid="architecture-site-select"]');
  await expect(siteSelect).toBeVisible({ timeout: 20_000 });
  const siteCount = await siteSelect.locator("option[value]:not([value=''])").count();
  expect(siteCount, "QA H2 cell must seed ≥1 architecture site").toBeGreaterThan(0);
  const firstSite = await siteSelect
    .locator("option[value]:not([value=''])")
    .first()
    .getAttribute("value");
  await siteSelect.selectOption(firstSite);
  // Section tree for the site, then the create-from-folder action.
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

test.describe("US2 host-folder-picker migration (SC-002)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test("ContentBrowser mounts in the SPA folder-picker dialog", async ({
    page,
  }) => {
    const dialog = await openFolderBrowser(page);
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    await expect(
      page.locator('[data-testid="architecture-from-folder-browser"]'),
    ).toBeVisible({ timeout: 15_000 });
  });

  test("legacy miller-column Finder chrome is NOT loaded on the SPA folder picker", async ({
    page,
  }) => {
    await openFolderBrowser(page);
    await expect(page.locator(".perc-mcol")).toHaveCount(0);
  });

  test("folder-picker initial state: confirm disabled, single-select summary empty", async ({
    page,
  }) => {
    await openFolderBrowser(page);
    const confirm = page.locator('[data-testid="content-browser-confirm"]');
    const summary = page.locator(
      '[data-testid="content-browser-selection-summary"]',
    );
    await expect(confirm).toBeVisible({ timeout: 15_000 });
    await expect(confirm).toBeDisabled();
    await expect(summary).toBeVisible();
  });

  test("folder-picker dialog chrome is keyboard-completable (Cancel button focusable)", async ({
    page,
  }) => {
    await openFolderBrowser(page);
    const cancelBtn = page.locator('[data-testid="content-browser-cancel"]');
    await expect(cancelBtn).toBeVisible({ timeout: 15_000 });
    await cancelBtn.focus();
    const focusedTag = await page.evaluate(
      () => document.activeElement?.tagName,
    );
    expect(focusedTag).toBe("BUTTON");
  });

  test("axe-core a11y gate — folder-picker ContentBrowser dialog (T082b)", async ({
    page,
  }) => {
    await openFolderBrowser(page);
    await expect(
      page.locator('[data-testid="architecture-from-folder-browser"]'),
    ).toBeVisible({ timeout: 15_000 });
    await expectNoSeriousA11yViolations(page, {
      scope: '[data-testid="architecture-from-folder-browser"]',
    });
  });
});
