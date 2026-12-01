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
 * Developer Templates AS-10 legacy-variant read surface (#7494 / parent #1690).
 *
 * Opens Developer → Templates, checks "Show legacy variants only", asserts
 * GET /services/templates/variants returns 200, and asserts either variant
 * badge rows or the named "no legacy variants" empty state.
 *
 * Read-only: no PUT/POST/DELETE is issued by this surface.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up --skip-image-build --then-qa-deploy-webui
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-template-variants.spec.js
 *   perc-devctl qa-down
 * </pre>
 *
 * Tags: @as-10 @template-variants @developer-templates @smoke @ui
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  catalogRowSelector,
} = require("./helpers/developer-catalog-selectors");

function developerTemplatesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "templates",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function attachConsoleGuards(page) {
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (err) => {
    pageErrors.push(String(err && err.message ? err.message : err));
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  return { pageErrors, consoleErrors };
}

function assertConsoleClean(pageErrors, consoleErrors) {
  expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
  const unexpectedConsole = consoleErrors.filter(
    (t) => !/Failed to load resource/i.test(t) && !/favicon/i.test(t),
  );
  expect(
    unexpectedConsole,
    `console error: ${unexpectedConsole.join(" | ")}`,
  ).toEqual([]);
}

test.describe("Developer AS-10 legacy template variants (#7494)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsAdmin(page);
  });

  test("Admin filters the template catalog to legacy variants @as-10 @template-variants @developer-templates @smoke @ui", async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    // Read-only surface: fail the test if it ever tries to write.
    const mutating = [];
    page.on("request", (req) => {
      const method = req.method();
      if (method === "PUT" || method === "POST" || method === "DELETE") {
        mutating.push(`${method} ${req.url()}`);
      }
    });

    await page.goto(developerTemplatesUrl(), { waitUntil: "domcontentloaded" });

    await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.locator('[data-testid="tab-developer-templates"]'),
    ).toBeVisible({ timeout: 15_000 });

    const error = page.locator('[data-testid="developer-tpl-error"]');
    const panel = page.locator('[data-testid="developer-tpl-panel"]');
    const empty = page.locator('[data-testid="developer-tpl-empty"]');

    await expect(panel.or(empty).or(error).first()).toBeVisible({
      timeout: 30_000,
    });

    if (await error.isVisible()) {
      const msg = (await error.innerText()).trim();
      throw new Error(`Templates catalog error: ${msg}`);
    }

    if (await empty.isVisible()) {
      test.skip(true, "No templates in CMS — cannot exercise AS-10 variant filter");
      return;
    }

    const firstRow = page.locator(catalogRowSelector("developer-tpl-row", 0));
    await expect(firstRow).toBeVisible({ timeout: 15_000 });

    const variantsResponsePromise = page.waitForResponse(
      (r) => {
        if (r.request().method() !== "GET") return false;
        try {
          const u = new URL(r.url());
          return /\/services\/templates\/variants\/?$/.test(u.pathname);
        } catch {
          return false;
        }
      },
      { timeout: 30_000 },
    );

    await page.locator('[data-testid="developer-tpl-variants-only"]').check();

    const variantsResp = await variantsResponsePromise;
    expect(
      variantsResp.ok(),
      `GET /services/templates/variants HTTP ${variantsResp.status()} (CXF 404 ⇒ missing resource/adaptor)`,
    ).toBeTruthy();

    const variantsEmpty = page.locator(
      '[data-testid="developer-tpl-variants-empty"]',
    );
    const variantsTable = page.locator('[data-testid="developer-tpl-table"]');
    await expect(variantsEmpty.or(variantsTable).first()).toBeVisible({
      timeout: 20_000,
    });

    if (await variantsTable.isVisible()) {
      // Every row in variants mode is a legacy variant: badge on every row.
      const rows = page.locator('[data-testid^="developer-tpl-row-"]');
      const rowCount = await rows.count();
      expect(rowCount).toBeGreaterThan(0);
      const badges = page.locator('[data-testid="developer-tpl-variant-badge"]');
      expect(await badges.count()).toBe(rowCount);
      await expect(badges.first()).toContainText(/Variant/i);

      // Row detail still opens (variants are readable template objects).
      const openBtn = rows.first().locator("button").first();
      await expect(openBtn).toBeVisible({ timeout: 5_000 });
      await openBtn.click();
      await expect(
        page.locator('[data-testid="developer-tpl-detail"]'),
      ).toBeVisible({ timeout: 20_000 });
    } else {
      await expect(variantsEmpty).toContainText(/legacy variant/i);
    }

    expect(
      mutating,
      `variant filter must not PUT/POST/DELETE: ${mutating.join(" | ")}`,
    ).toEqual([]);

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
