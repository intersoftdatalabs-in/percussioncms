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
 * Developer Content Types Workbench-style tabbed editor + catalog search + rail
 * auto-collapse.
 *
 *   npm run test:surface -- --path tests/developer-content-type-workbench-tabs.spec.js
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const { catalogRowSelector } = require("./helpers/developer-catalog-selectors");

function developerContentTypesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "content-types",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

test.describe("Developer Content Types Workbench tabs", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test("catalog search, rail auto-collapse, tab navigation, and a11y", async ({
    page,
  }) => {
    await page.goto(developerContentTypesUrl(), { waitUntil: "networkidle" });

    const panel = page.locator('[data-testid="developer-ct-panel"]');
    const empty = page.locator('[data-testid="developer-ct-empty"]');
    const listError = page.locator('[data-testid="developer-ct-error"]');
    await expect(panel.or(empty).or(listError).first()).toBeVisible({
      timeout: 30_000,
    });

    if (await listError.isVisible()) {
      throw new Error(
        `Content types catalog error: ${(await listError.innerText()).trim()}`,
      );
    }
    if (await empty.isVisible()) {
      test.skip(true, "No content types in CMS — cannot open Workbench tabs");
      return;
    }

    // Right context rail starts visible on the catalog view.
    await expect(page.getByTestId("perc-developer-detail-rail")).toBeVisible();

    // Catalog search narrows visible rows without refetching.
    const searchInput = page.getByTestId("developer-ct-search");
    await expect(searchInput).toBeVisible();
    await searchInput.fill("perc");
    const firstRow = page.locator(catalogRowSelector("developer-ct-row", 0));
    await expect(firstRow).toBeVisible({ timeout: 15_000 });

    await firstRow.locator('[data-testid="developer-ct-open"]').click();

    await expect(page.getByTestId("developer-ct-detail")).toBeVisible({
      timeout: 20_000,
    });
    // Opening an object detail editor auto-collapses the right rail.
    await expect(page.getByTestId("perc-developer-detail-rail")).toHaveCount(0);

    const tabList = page.getByTestId("developer-ct-tabs");
    await expect(tabList).toBeVisible();

    // Default tab is Fields.
    const fieldsTab = page.getByTestId("developer-ct-tab-fields");
    await expect(fieldsTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("developer-ct-fields")).toBeVisible({
      timeout: 20_000,
    });

    // #8426: horizontally scrollable Fields table wrapper must be
    // keyboard-focusable (axe scrollable-region-focusable) as a named region.
    const fieldsScrollRegion = page.getByTestId(
      "developer-ct-fields-scroll-region",
    );
    await expect(fieldsScrollRegion).toBeVisible();
    await expect(fieldsScrollRegion).toHaveAttribute("role", "region");
    await expect(fieldsScrollRegion).toHaveAttribute("tabindex", "0");
    await expect(fieldsScrollRegion).toHaveAttribute(
      "aria-label",
      /Fields table/,
    );
    await fieldsScrollRegion.focus();
    await expect(fieldsScrollRegion).toBeFocused();

    await expectNoSeriousA11yViolations(page, {
      scope: '[data-testid="perc-developer-shell"]',
    });

    // Switch through Field config, Child sets, Templates & Workflows, Properties, Exits & Security.
    await page.getByTestId("developer-ct-tab-field-config").click();
    await expect(page.getByTestId("developer-ct-control-props")).toBeVisible();

    await page.getByTestId("developer-ct-tab-child-sets").click();
    await expect(page.getByTestId("developer-ct-tabpanel-child-sets")).toBeVisible();

    await page.getByTestId("developer-ct-tab-associations").click();
    await expect(page.getByTestId("developer-ct-templates")).toBeVisible();
    await expect(page.getByTestId("developer-ct-workflows")).toBeVisible();

    await page.getByTestId("developer-ct-tab-properties").click();
    await expect(page.getByTestId("developer-ct-label")).toBeVisible();
    await expect(page.getByTestId("developer-ct-icon")).toBeVisible();

    await page.getByTestId("developer-ct-tab-security").click();
    await expect(page.getByTestId("developer-ct-acl-section")).toBeVisible();

    // Keyboard Home returns to Fields.
    const securityTab = page.getByTestId("developer-ct-tab-security");
    await securityTab.focus();
    await page.keyboard.press("Home");
    await expect(fieldsTab).toHaveAttribute("aria-selected", "true");

    // Returning to catalog restores the right context rail.
    await page.getByTestId("developer-ct-back").click();
    await expect(page.getByTestId("perc-developer-detail-rail")).toBeVisible();
  });
});
