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
 * Developer template detail — read-only Database publishing targets (#7572,
 * parent #7494; design #7541).
 *
 * Opens the first template detail and asserts the derived Database
 * publishing section is consistent with the template's bindings: visible
 * with exactly the $db.* rows (case-insensitive) when the template carries
 * DB publishing bindings, absent otherwise. The section is read-only —
 * rows render as text, never as editors — so the spec also fails on any
 * PUT/POST/DELETE issued while rendering.
 *
 * Live run requires a CMS with at least one template. Prefer QA mode:
 * <pre>
 *   perc-devctl qa-up --skip-image-build --then-qa-deploy-webui
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-template-db-targets.spec.js
 *   perc-devctl qa-down
 * </pre>
 *
 * Tags: @as-05 @db-targets @developer-templates @smoke @ui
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

test.describe("Developer template DB publishing targets (#7572 AS-05)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsAdmin(page);
  });

  test("detail Database section mirrors the $db.* bindings and writes nothing @as-05 @db-targets @developer-templates @smoke @ui", async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    // Read-only surface: fail the test if rendering ever tries to write.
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
      test.skip(true, "No templates in CMS — cannot open detail DB targets");
      return;
    }

    const firstRow = page.locator(catalogRowSelector("developer-tpl-row", 0));
    await expect(firstRow).toBeVisible({ timeout: 15_000 });
    const openBtn = firstRow.locator("button").first();
    await expect(openBtn).toBeVisible({ timeout: 5_000 });
    await openBtn.click();

    await expect(
      page.locator('[data-testid="developer-tpl-detail"]'),
    ).toBeVisible({ timeout: 20_000 });
    await page.locator('[data-testid="developer-tpl-tab-bindings"]').click();
    await expect(
      page.locator('[data-testid="developer-tpl-bindings"]'),
    ).toBeVisible();

    // Binding variables render in row inputs: read their values to derive
    // the expected $db.* set independently of the section under test.
    const varValues = await page
      .locator('[data-testid^="developer-tpl-binding-var-"]')
      .evaluateAll((inputs) =>
        inputs.map((el) =>
          el instanceof HTMLInputElement ? el.value : el.textContent ?? "",
        ),
      );
    const expectedDbCount = varValues.filter((v) =>
      String(v).trim().toLowerCase().startsWith("$db."),
    ).length;

    const section = page.locator('[data-testid="developer-tpl-db-targets"]');
    if (expectedDbCount > 0) {
      await expect(section).toBeVisible({ timeout: 10_000 });
      await expect(section).toContainText(/Database publishing/i);
      const rows = page.locator('[data-testid^="developer-tpl-db-target-row-"]');
      await expect(rows).toHaveCount(expectedDbCount);
      for (let i = 0; i < expectedDbCount; i += 1) {
        await expect(rows.nth(i)).toContainText(/\$db\./i);
      }
      // Read-only: no editors or actions inside the derived section.
      expect(
        await section.locator("input, textarea, button").count(),
        "DB targets section must be read-only chrome",
      ).toBe(0);
    } else {
      // Non-DB templates render no section at all (not an empty state).
      await expect(section).toHaveCount(0);
    }

    expect(
      mutating,
      `DB targets render must not PUT/POST/DELETE: ${mutating.join(" | ")}`,
    ).toEqual([]);

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
