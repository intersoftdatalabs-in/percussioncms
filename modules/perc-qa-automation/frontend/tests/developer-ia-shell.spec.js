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
 * Developer 3-pane IA shell (#7498, parent #1690).
 *
 * Left domain tree (Content/Assembly/UI/Security/System + Pipeline Apps),
 * center catalog (existing panels; deep links + testids stable per #6578),
 * right detail rail (section context; navigator slot placeholders removed #8069).
 *
 * Tree keyboard mirrors #6713/#7390: arrows move, Enter selects, Escape
 * returns focus. Density toggle flips comfortable/compact tokens.
 *
 *   npm run test:surface -- --path tests/developer-ia-shell.spec.js
 *
 * QA mode: perc-devctl qa-up → qa-health → TEST_CMS_URL → test:surface → qa-down.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

function developerUrl(section) {
  const q = new URLSearchParams({
    entry: "developer",
    section,
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

async function openShell(page, section = "content-types") {
  await page.goto(developerUrl(section), { waitUntil: "networkidle" });
  await expect(page.getByTestId("perc-developer-shell")).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByTestId("developer-domain-tree")).toBeVisible();
}

test.describe("developer IA shell (#7498)", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test("three panes render with stable catalog testids", async ({ page }) => {
    await openShell(page);
    await expect(page.getByTestId("perc-developer-shell-panes")).toBeVisible();
    await expect(page.getByTestId("perc-developer-catalog-pane")).toBeVisible();
    await expect(page.getByTestId("perc-developer-detail-rail")).toBeVisible();
    await expect(page.getByTestId("panel-developer-content-types")).toBeVisible();
  });

  test("tree selection navigates sections and updates the rail", async ({
    page,
  }) => {
    await openShell(page);
    await page.getByTestId("tab-developer-templates").click();
    await expect(page.getByTestId("panel-developer-templates")).toBeVisible();
    await expect(page.getByTestId("developer-detail-breadcrumb")).toContainText(
      "Assembly",
    );
  });

  test("arrow keys move and Enter selects", async ({ page }) => {
    await openShell(page);
    await page.getByTestId("tab-developer-content-types").focus();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByTestId("tab-developer-shared-fields")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("panel-developer-shared-fields")).toBeVisible();
  });

  test("domain filter narrows the tree", async ({ page }) => {
    await openShell(page);
    await page.getByTestId("developer-domain-filter").fill("template");
    await expect(page.getByTestId("tab-developer-templates")).toBeVisible();
    await expect(page.getByTestId("tab-developer-keywords")).toHaveCount(0);
  });

  test("density toggle flips comfortable/compact", async ({ page }) => {
    await openShell(page);
    const shell = page.getByTestId("perc-developer-shell");
    await expect(shell).toHaveAttribute("data-density", "comfortable");
    await page.getByTestId("developer-density-select").selectOption("compact");
    await expect(shell).toHaveAttribute("data-density", "compact");
  });

  test("navigator sections render real panels with the rail hint", async ({
    page,
  }) => {
    await openShell(page, "problems");
    // No dashed rail slots (#8069): problems renders its real center-pane
    // panel and the rail shows section context instead.
    await expect(page.getByTestId("developer-prob-table")).toBeVisible();
    await expect(
      page.getByTestId("developer-navigator-slot-problems"),
    ).toHaveCount(0);
    await expect(
      page.getByTestId("perc-developer-detail-rail"),
    ).toBeVisible();
  });

  test("shell has no serious axe violations", async ({ page }) => {
    await openShell(page);
    await expectNoSeriousA11yViolations(page, {
      scope: '[data-testid="perc-developer-shell"]',
    });
    await page.screenshot({ path: `test-results/live-proof-7498-ia-shell.png` });
  });
});
