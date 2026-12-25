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
 * Design SPA page templates: read-only base rows disable the Sites action
 * (issue #9105, parent #4530).
 *
 * Read-only base templates are assembly-library templates stored by a
 * TEMPLATE-type GUID (0-4-N), not site-filed legacy content items, so site
 * assignment does not apply to them. Opening Sites on a base row used to
 * request /sitemanage/sitetemplates/sites/{id}, which fails server-side and
 * logs server ERRORs. The row action is now disabled and no site-assignment
 * request is made; Clone stays available to create an assignable copy.
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/design-page-template-readonly-sites.spec.js
 *
 * QA mode: perc-devctl qa-up -> TEST_CMS_URL + ADMIN_* -> test:surface.
 *
 * Entry: spa.jsp?entry=design&section=page-templates
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { filterConsoleNoise } = require("./helpers/design-spa-surface");
const { proofScreenshot } = require("./helpers/proof-shot");

function designUrl(section) {
  const q = new URLSearchParams({
    entry: "design",
    section,
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function trackConsoleErrors(page) {
  const consoleErrors = [];
  page.on("pageerror", (err) => consoleErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  return consoleErrors;
}

async function openPageTemplatesTab(page) {
  await page.goto(designUrl("page-templates"), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    page.locator('[data-testid="tab-design-page-templates"]'),
  ).toBeVisible({ timeout: 15_000 });
  await page.locator('[data-testid="tab-design-page-templates"]').click();
  await expect(page.locator('[data-testid="design-layout-panel"]')).toBeVisible({
    timeout: 30_000,
  });
  const listErr = page.locator('[data-testid="design-layout-list-error"]');
  if (await listErr.isVisible()) {
    throw new Error(`Page templates list error: ${await listErr.innerText()}`);
  }
}

/**
 * Poll for the first read-only base template row (perc.base.* name or
 * Read-only state column) once the list renders.
 */
async function findBaseTemplateRow(page) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const row = await page.evaluate(() => {
      const rows = Array.from(
        document.querySelectorAll('tr[data-testid^="design-layout-row-"]'),
      );
      for (const tr of rows) {
        const testId = tr.getAttribute("data-testid") || "";
        const match = /^design-layout-row-(\d+)$/.exec(testId);
        if (!match) continue;
        const index = Number(match[1]);
        const nameCell = tr.querySelector(
          `[data-testid="design-layout-row-name-${index}"]`,
        );
        const name = (nameCell?.textContent || "").trim();
        const cells = Array.from(tr.querySelectorAll("td"));
        const readOnly = (cells[4]?.textContent || "").trim();
        if (name.startsWith("perc.base.") || readOnly === "Read-only") {
          return { index, name };
        }
      }
      return null;
    });
    if (row) return row;
    await page.waitForTimeout(500);
  }
  throw new Error(
    "No read-only base page template row found in the Page templates list",
  );
}

test.describe("Design page template read-only base rows (#9105)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(240_000);
    await loginAsAdmin(page);
  });

  test("base template Sites action is disabled and makes no site-assignment request @ui", async ({
    page,
  }) => {
    const consoleErrors = trackConsoleErrors(page);
    const siteAssignmentRequests = [];
    page.on("request", (req) => {
      try {
        const pathname = new URL(req.url()).pathname;
        if (pathname.includes("/sitemanage/sitetemplates/sites")) {
          siteAssignmentRequests.push(pathname);
        }
      } catch {
        // ignore request entries without a URL
      }
    });

    await openPageTemplatesTab(page);
    if (
      await page.locator('[data-testid="design-layout-empty"]').isVisible()
    ) {
      test.skip(true, "No CM1 page templates installed on this QA cell");
      return;
    }

    const baseRow = await findBaseTemplateRow(page);
    const sitesButton = page.locator(
      `[data-testid="design-layout-sites-${baseRow.index}"]`,
    );
    await expect(sitesButton).toBeVisible({ timeout: 15_000 });
    await expect(sitesButton).toBeDisabled();
    await expect(sitesButton).toHaveAttribute("title", /Clone the template/);
    // Clone remains available so operators can create an assignable copy.
    await expect(
      page.locator(`[data-testid="design-layout-clone-${baseRow.index}"]`),
    ).toBeEnabled();

    // Even a forced DOM click on the disabled control must not open the
    // dialog or call the site-assignment API.
    await sitesButton.evaluate((el) => el.click());
    await expect(
      page.locator('[data-testid="design-layout-sites-dialog"]'),
    ).toHaveCount(0);

    await page
      .locator(`[data-testid="design-layout-row-${baseRow.index}"]`)
      .scrollIntoViewIfNeeded();
    await proofScreenshot(
      page.locator(`[data-testid="design-layout-row-${baseRow.index}"]`),
      "issue-9105-readonly-sites.png",
    );

    expect(siteAssignmentRequests).toEqual([]);
    expect(filterConsoleNoise(consoleErrors)).toEqual([]);
  });
});
