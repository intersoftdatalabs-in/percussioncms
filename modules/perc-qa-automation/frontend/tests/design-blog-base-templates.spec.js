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
 * Design SPA blog base template provisioning (#8343, gaps G-02/G-03/G-04).
 *
 * A bare/demo site ships no blog-eligible templates (none containing the
 * Blog List / Blog Post widget), so Home's Create Blog dead-ends at
 * `blogs-create-no-templates`. This spec proves the unblock flow on a live
 * H2 CMS: Design SPA "Create Blog Base Templates" provisioning → the Home
 * Blogs gadget create form offers eligible list/post templates. Provisioning
 * is idempotent — when the site already has eligible templates the server
 * reuses them instead of cloning duplicates.
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/design-blog-base-templates.spec.js
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function designBlogBaseUrl() {
  const q = new URLSearchParams({
    entry: "design",
    section: "templates",
    blogBase: "1",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function homeGadgetsUrl() {
  const q = new URLSearchParams({
    entry: "home",
    section: "gadgets",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

test.describe("Design blog base template provisioning (#8343)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(180_000);
    await loginAsAdmin(page);
  });

  test("provisioning unblocks Home Create Blog templates @smoke @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => {
      consoleErrors.push(String(err && err.message ? err.message : err));
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    // 1. Design SPA via the BlogsWidget deep link opens the provisioning dialog.
    await page.goto(designBlogBaseUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
      timeout: 30_000,
    });
    const dialog = page.locator('[data-testid="design-blog-base-dialog"]');
    if (!(await dialog.isVisible().catch(() => false))) {
      await page.locator('[data-testid="design-tpl-blog-base"]').click();
    }
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-testid="design-tpl-blog-filter"]')).toBeVisible();

    const siteSelect = page.locator('[data-testid="design-blog-base-site"]');
    await expect
      .poll(async () => (await siteSelect.inputValue()).trim(), {
        timeout: 30_000,
        message: "provisioning dialog never selected a site",
      })
      .not.toBe("");
    const provisionedSite = (await siteSelect.inputValue()).trim();

    const indexSource = page.locator('[data-testid="design-blog-base-index-source"]');
    await expect
      .poll(async () => (await indexSource.inputValue()).trim(), {
        timeout: 30_000,
        message: "provisioning dialog never offered a layout template source",
      })
      .not.toBe("");

    // 2. Provision index + post base templates for the site.
    await page.locator('[data-testid="design-blog-base-submit"]').click();
    await expect(dialog).toHaveCount(0, { timeout: 60_000 });
    const success = page.locator('[data-testid="design-tpl-blog-base-success"]');
    await expect(success).toBeVisible({ timeout: 30_000 });
    // Names must round-trip through the wire parser (empty names = parse regression).
    await expect(success).toContainText(/Blog/, { timeout: 10_000 });

    // Eligibility badges/filter reflect the provisioned templates.
    await page.locator('[data-testid="design-tpl-blog-filter"]').selectOption("blog-list");
    await expect
      .poll(
        async () =>
          page
            .locator('[data-testid^="design-tpl-blog-badge-list-"]')
            .count(),
        { timeout: 30_000, message: "no Blog List badge after provisioning" },
      )
      .toBeGreaterThan(0);

    // Proof capture for the C5 live-proof record (#8412).
    await page.screenshot({
      path: `test-results/live-proof-8412-blog-list-badge.png`,
    });

    // 3. Home Blogs gadget: the create form now offers eligible templates
    //    for the provisioned site (no `blogs-create-no-templates` dead end).
    await page.goto(homeGadgetsUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="home-gadgets-section"]')).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.locator('[data-testid="blogs-widget"]')).toBeVisible({
      timeout: 30_000,
    });
    await page.locator('[data-testid="blogs-widget-create-section"]').click();
    await expect(page.locator('[data-testid="blogs-widget-create-form"]')).toBeVisible({
      timeout: 20_000,
    });

    const widgetSite = page.locator('[data-testid="blogs-create-site"]');
    if (await widgetSite.isVisible().catch(() => false)) {
      await widgetSite.selectOption(provisionedSite);
    }

    const indexTemplate = page.locator('[data-testid="blogs-create-index-template"]');
    const postTemplate = page.locator('[data-testid="blogs-create-post-template"]');
    await expect(indexTemplate).toBeEnabled({ timeout: 30_000 });
    await expect(postTemplate).toBeEnabled({ timeout: 30_000 });
    await expect
      .poll(
        async () =>
          indexTemplate.evaluate((el) => el.querySelectorAll("option").length),
        { timeout: 30_000, message: "no eligible blog list templates offered" },
      )
      .toBeGreaterThan(1);
    await expect
      .poll(
        async () =>
          postTemplate.evaluate((el) => el.querySelectorAll("option").length),
        { timeout: 30_000, message: "no eligible blog post templates offered" },
      )
      .toBeGreaterThan(1);
    await expect(page.locator('[data-testid="blogs-create-no-templates"]')).toHaveCount(0);

    expect(
      consoleErrors.filter(
        (e) =>
          !/favicon|Download the React DevTools|ResizeObserver|third-party|Failed to load resource|net::ERR_/i.test(
            String(e),
          ),
      ),
    ).toEqual([]);
  });
});
