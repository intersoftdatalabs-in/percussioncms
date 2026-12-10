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
 * Developer Templates Workbench-style tabbed editor + catalog search + rail
 * auto-collapse.
 *
 *   npm run test:surface -- --path tests/developer-template-workbench-tabs.spec.js
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const { catalogRowSelector } = require("./helpers/developer-catalog-selectors");

function developerTemplatesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "templates",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

test.describe("Developer Templates Workbench tabs", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test("catalog search, rail auto-collapse, tab navigation, and a11y", async ({
    page,
  }) => {
    await page.goto(developerTemplatesUrl(), { waitUntil: "networkidle" });

    const panel = page.locator('[data-testid="developer-tpl-panel"]');
    const empty = page.locator('[data-testid="developer-tpl-empty"]');
    const listError = page.locator('[data-testid="developer-tpl-error"]');
    await expect(panel.or(empty).or(listError).first()).toBeVisible({
      timeout: 30_000,
    });

    if (await listError.isVisible()) {
      throw new Error(
        `Templates catalog error: ${(await listError.innerText()).trim()}`,
      );
    }
    if (await empty.isVisible()) {
      test.skip(true, "No templates in CMS — cannot open Workbench tabs");
      return;
    }

    // Right context rail starts visible on the catalog view.
    await expect(page.getByTestId("perc-developer-detail-rail")).toBeVisible();

    // Catalog search narrows visible rows without refetching.
    const searchInput = page.getByTestId("developer-tpl-search");
    await expect(searchInput).toBeVisible();
    await searchInput.fill("perc");
    const firstRow = page.locator(catalogRowSelector("developer-tpl-row", 0));
    await expect(firstRow).toBeVisible({ timeout: 15_000 });

    await firstRow.locator("button").first().click();

    await expect(page.getByTestId("developer-tpl-detail")).toBeVisible({
      timeout: 20_000,
    });
    // Opening an object detail editor auto-collapses the right rail.
    await expect(page.getByTestId("perc-developer-detail-rail")).toHaveCount(0);

    const tabList = page.getByTestId("developer-tpl-tabs");
    await expect(tabList).toBeVisible();

    // Switch through General, Bindings (if non-variant), Slots, Content Types, Sites, Security.
    const generalTab = page.getByTestId("developer-tpl-tab-general");
    await generalTab.click();
    await expect(generalTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("developer-tpl-label")).toBeVisible();

    await expectNoSeriousA11yViolations(page, {
      scope: '[data-testid="perc-developer-shell"]',
    });

    const slotsTab = page.getByTestId("developer-tpl-tab-slots");
    await slotsTab.click();
    await expect(page.getByTestId("developer-tpl-slot-filter")).toBeVisible();

    await page.getByTestId("developer-tpl-tab-content-types").click();
    await expect(page.getByTestId("developer-tpl-ct-assoc")).toBeVisible();

    await page.getByTestId("developer-tpl-tab-sites").click();
    await expect(page.getByTestId("developer-tpl-sites")).toBeVisible();

    await page.getByTestId("developer-tpl-tab-security").click();
    await expect(page.getByTestId("developer-tpl-acl-section")).toBeVisible();

    // Keyboard End/Home across tabs.
    const securityTab = page.getByTestId("developer-tpl-tab-security");
    await securityTab.focus();
    await page.keyboard.press("Home");
    const firstTab = tabList.locator('[role="tab"]').first();
    await expect(firstTab).toHaveAttribute("aria-selected", "true");

    // Returning to catalog restores the right context rail.
    await page.getByTestId("developer-tpl-back").click();
    await expect(page.getByTestId("perc-developer-detail-rail")).toBeVisible();
  });
});
