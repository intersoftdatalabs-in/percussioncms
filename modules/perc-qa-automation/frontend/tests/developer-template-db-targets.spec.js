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
 * Developer template detail — editable Database publishing target tables (#8068,
 * AS-05, parent #1690).
 *
 * Opens a template detail, switches to the Database publishing tab, verifies
 * existing $db.* rows, acquires the design lock, adds/edits a target table,
 * saves, reloads the page to confirm persistence, and restores the template.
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

test.describe("Developer template editable DB publishing targets (#8068 AS-05)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsAdmin(page);
  });

  test("Database publishing tab edits target tables and persists across reload @as-05 @db-targets @developer-templates @smoke @ui", async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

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
      test.skip(true, "No templates in CMS — cannot test DB publishing targets");
      return;
    }

    const firstRow = page.locator(catalogRowSelector("developer-tpl-row", 0));
    await expect(firstRow).toBeVisible({ timeout: 15_000 });
    const tplName = await firstRow.getAttribute("data-tpl-name");
    const openBtn = firstRow.locator("button").first();
    await expect(openBtn).toBeVisible({ timeout: 5_000 });
    await openBtn.click();

    await expect(
      page.locator('[data-testid="developer-tpl-detail"]'),
    ).toBeVisible({ timeout: 20_000 });

    // Switch to the Database publishing tab
    await page.locator('[data-testid="developer-tpl-tab-db-targets"]').click();
    const section = page.locator('[data-testid="developer-tpl-db-targets"]');
    await expect(section).toBeVisible({ timeout: 10_000 });

    const parentInput = page.locator('[data-testid="developer-tpl-db-field-parent"]');
    const originalParent = await parentInput.inputValue();

    // Acquire design lock, set $db.parent, save
    await page.locator('[data-testid="developer-tpl-lock-edit"]').click();
    await expect(page.locator('[data-testid="developer-tpl-lock-cancel"]')).toBeEnabled({
      timeout: 10_000,
    });
    await expect(parentInput).toBeEnabled({ timeout: 10_000 });

    const testTableExpr = "'RXS_CT_QA_DB_TARGET'";
    await parentInput.fill(testTableExpr);
    await expect(page.locator('[data-testid="developer-tpl-lock-save"]')).toBeEnabled();
    await page.locator('[data-testid="developer-tpl-lock-save"]').click();

    await expect(page.locator('[data-testid="developer-tpl-lock-edit"]')).toBeEnabled({
      timeout: 15_000,
    });

    // Reload and re-open the same template to verify persistence
    await page.goto(developerTemplatesUrl(), { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="developer-tpl-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    const reopenRow = tplName
      ? page.locator(`[data-testid^="developer-tpl-row-"][data-tpl-name="${tplName}"]`)
      : page.locator(catalogRowSelector("developer-tpl-row", 0));
    await expect(reopenRow).toBeVisible({ timeout: 15_000 });
    await reopenRow.locator("button").first().click();
    await expect(
      page.locator('[data-testid="developer-tpl-detail"]'),
    ).toBeVisible({ timeout: 20_000 });

    await page.locator('[data-testid="developer-tpl-tab-db-targets"]').click();
    await expect(parentInput).toHaveValue(testTableExpr);

    // Restore original state
    await page.locator('[data-testid="developer-tpl-lock-edit"]').click();
    await expect(page.locator('[data-testid="developer-tpl-lock-cancel"]')).toBeEnabled({
      timeout: 10_000,
    });
    await expect(parentInput).toBeEnabled({ timeout: 10_000 });
    if (originalParent) {
      await parentInput.fill(originalParent);
    } else {
      const rows = page.locator('[data-testid^="developer-tpl-db-target-row-"]');
      const count = await rows.count();
      for (let i = 0; i < count; i += 1) {
        if ((await rows.nth(i).innerText()).includes("$db.parent")) {
          await page.locator(`[data-testid="developer-tpl-db-target-remove-${i}"]`).click();
          break;
        }
      }
    }
    await expect(page.locator('[data-testid="developer-tpl-lock-save"]')).toBeEnabled();
    await page.locator('[data-testid="developer-tpl-lock-save"]').click();
    await expect(page.locator('[data-testid="developer-tpl-lock-edit"]')).toBeEnabled({
      timeout: 15_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
