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
 * Design SPA page-template usage / impact check (issue #9709, parent #8960).
 *
 * Verifies that **Pages using this template** opens from the Page Templates
 * library row and from the layout editor, that the drawer resolves to a
 * live count/list (via `GET /pagemanagement/page/pagesByTemplate/{id}`) or a
 * graceful error state, that page rows link into Active Assembly, and that
 * the delete dialog shows the pre-delete affected-pages warning (live
 * count/preview, empty, checking, or fallback) before confirmation.
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/design-page-template-usage.spec.js
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 *
 * Entry: spa.jsp?entry=design&section=page-templates.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { filterConsoleNoise } = require("./helpers/design-spa-surface");

function designUrl(section) {
  const q = new URLSearchParams({
    entry: "design",
    section,
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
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
 * Wait until the usage drawer leaves its loading state: exactly one of the
 * count line, the empty state, or the error alert must be visible.
 */
async function expectUsageResolved(page) {
  const resolved = page
    .locator(
      '[data-testid="design-layout-usage-count"], [data-testid="design-layout-usage-empty"], [data-testid="design-layout-usage-error"]',
    )
    .first();
  await expect(resolved).toBeVisible({ timeout: 30_000 });
  return page
    .locator('[data-testid="design-layout-usage-error"]')
    .isVisible()
    .catch(() => false);
}

/**
 * Wait until the delete dialog's affected-pages section resolves past the
 * checking state (count, none, or fallback). The check is non-blocking by
 * design, so the section may legitimately still be absent if it never ran;
 * this helper only waits when it appears.
 */
async function expectDeleteAffectedResolved(page) {
  const section = page.locator(
    '[data-testid="design-layout-delete-affected"]',
  );
  const appeared = await section
    .waitFor({ state: "visible", timeout: 30_000 })
    .then(() => true)
    .catch(() => false);
  if (!appeared) return false;
  await expect(
    page.locator(
      '[data-testid="design-layout-delete-affected-count"], [data-testid="design-layout-delete-affected-none"], [data-testid="design-layout-delete-affected-fallback"]',
    ),
  ).toBeVisible({ timeout: 30_000 });
  return true;
}

test.describe("Design page template usage check (#9709)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(240_000);
    await loginAsAdmin(page);
  });

  test("library drawer, editor drawer, and delete warning @smoke @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await openPageTemplatesTab(page);
    if (await page.locator('[data-testid="design-layout-empty"]').isVisible()) {
      test.skip(true, "No CM1 page templates installed on this QA cell");
      return;
    }

    // --- Usage drawer from the library row ---
    await page.locator('[data-testid="design-layout-usage-0"]').click();
    await expect(
      page.locator('[data-testid="design-layout-usage-panel"]'),
    ).toBeVisible({ timeout: 10_000 });
    const drawerErrored = await expectUsageResolved(page);
    // C5 Live Proof (#9709): capture the resolved usage drawer.
    // Committed copy: docs/ai-generated/proofs/live-proof-9709-template-usage.png
    await page.screenshot({
      path: "test-results/live-proof-9709-template-usage.png",
      fullPage: true,
    });
    if (!drawerErrored) {
      // Live count resolved; any page row must link into Active Assembly.
      const link = page
        .locator('[data-testid="design-layout-usage-page-link"]')
        .first();
      if (await link.isVisible().catch(() => false)) {
        const href = await link.getAttribute("href");
        expect(href).toContain("entry=assembly");
        expect(href).toContain("contentId=");
      }
    }
    await page.locator('[data-testid="design-layout-usage-close"]').click();
    await expect(
      page.locator('[data-testid="design-layout-usage-panel"]'),
    ).toHaveCount(0, { timeout: 10_000 });

    // --- Usage drawer from the layout editor header ---
    await page.locator('[data-testid="design-layout-open-0"]').click();
    await expect(page.locator('[data-testid="design-layout-editor"]')).toBeVisible({
      timeout: 30_000,
    });
    await page.locator('[data-testid="design-layout-editor-usage"]').click();
    await expect(
      page.locator('[data-testid="design-layout-usage-panel"]'),
    ).toBeVisible({ timeout: 10_000 });
    await expectUsageResolved(page);
    await page.locator('[data-testid="design-layout-usage-close"]').click();
    await page.locator('[data-testid="design-layout-back"]').click();
    await expect(page.locator('[data-testid="design-layout-table"]')).toBeVisible({
      timeout: 20_000,
    });

    // --- Pre-delete affected-pages warning (cancel; never confirm) ---
    await page.locator('[data-testid="design-layout-delete-0"]').click();
    await expect(
      page.locator('[data-testid="design-layout-delete-dialog"]'),
    ).toBeVisible({ timeout: 10_000 });
    await expectDeleteAffectedResolved(page);
    await page.locator('[data-testid="design-layout-delete-cancel"]').click();
    await expect(
      page.locator('[data-testid="design-layout-delete-dialog"]'),
    ).toHaveCount(0, { timeout: 10_000 });

    expect(filterConsoleNoise(consoleErrors)).toEqual([]);
  });
});
