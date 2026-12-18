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
 * Developer Slots & Item Filters (#8402 / parent #1690): registered extension/relationship
 * pickers, editable slotType, and Copy/Rename flows for both catalogs.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-slot-itemfilter-copy.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { confirmDeveloperCatalogDelete } = require("./helpers/developer-catalog-confirm");

const VALID_FINDER =
  "Java/global/percussion/slotcontentfinder/sys_RelationshipContentFinder";
const VALID_RULE =
  "Java/global/percussion/itemfilter/sys_filterByPublishableFlag";

function sectionUrl(section) {
  const q = new URLSearchParams({ entry: "developer", section, _: String(Date.now()) });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function uniqueName(prefix) {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/g, "").slice(-4);
  const b = Math.random().toString(36).replace(/[^a-z0-9]/g, "").slice(2, 6);
  return `${prefix}${`${a}${b}`.slice(0, 8) || "x"}`;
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

async function maybeScreenshot(page) {
  const target = process.env.PROOF_SCREENSHOT_PATH;
  if (target) {
    await page.screenshot({ path: target, fullPage: true });
  }
}

test.describe("Developer slot/item-filter pickers, slotType, copy & rename (#8402)", () => {
  test("Admin can pick finder/relationship, change slotType, copy and rename a slot", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await page.goto(sectionUrl("slots"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="developer-slot-new"]')).toBeVisible({
      timeout: 30_000,
    });

    const name = uniqueName("qa8402s");
    const copyName = uniqueName("qa8402c");
    const renamedName = uniqueName("qa8402r");

    // Create through the wizard (type defaults to REGULAR).
    await page.locator('[data-testid="developer-slot-new"]').click();
    await expect(page.locator('[data-testid="developer-slot-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-slot-name"]').fill(name);
    await page.locator('[data-testid="developer-slot-label"]').fill(`QA 8402 ${name}`);
    await page.locator('[data-testid="developer-slot-create-wizard-next"]').click();
    await page.locator('[data-testid="developer-slot-save"]').click();
    const slotNotice = page.locator('[data-testid="developer-slot-detail-notice"]');
    const slotError = page.locator('[data-testid="developer-slot-detail-error"]');
    await expect(slotNotice.or(slotError).first()).toBeVisible({ timeout: 20_000 });
    if (await slotError.isVisible()) {
      throw new Error(`Slot create failed: ${(await slotError.innerText()).trim()}`);
    }

    // Registered pickers are populated from the extension catalog / relationship types.
    await expect
      .poll(
        () =>
          page
            .locator(
              '[data-testid="developer-slot-finder-options"] option[value="Java/global/percussion/slotcontentfinder/sys_RelationshipContentFinder"]',
            )
            .count(),
        { timeout: 30_000 },
      )
      .toBeGreaterThan(0);
    await expect
      .poll(
        () =>
          page
            .locator('[data-testid="developer-slot-relationship-options"] option')
            .count(),
        { timeout: 30_000 },
      )
      .toBeGreaterThan(0);

    // Editable slotType under the design lock.
    await page.locator('[data-testid="developer-slot-lock-edit"]').click();
    await expect(page.locator('[data-testid="developer-slot-type-edit"]')).toBeEnabled({
      timeout: 20_000,
    });
    await page.locator('[data-testid="developer-slot-type-edit"]').selectOption("INLINE");
    await page.locator('[data-testid="developer-slot-finder"]').fill(VALID_FINDER);
    await page.locator('[data-testid="developer-slot-lock-save"]').click();
    await expect(slotNotice.or(slotError).first()).toBeVisible({ timeout: 20_000 });
    if (await slotError.isVisible()) {
      throw new Error(`Slot type save failed: ${(await slotError.innerText()).trim()}`);
    }
    await expect(page.locator('[data-testid="developer-slot-type-value"]')).toHaveText(
      /INLINE/,
    );
    await expect(page.locator('[data-testid="developer-slot-type-edit"]')).toBeDisabled({
      timeout: 20_000,
    });

    // Copy to a new name; the panel switches to the copy.
    await page.locator('[data-testid="developer-slot-copy-edit"]').click();
    await page.locator('[data-testid="developer-slot-copy-name"]').fill(copyName);
    await page.locator('[data-testid="developer-slot-copy-save"]').click();
    await expect(slotNotice.or(slotError).first()).toBeVisible({ timeout: 20_000 });
    if (await slotError.isVisible()) {
      throw new Error(`Slot copy failed: ${(await slotError.innerText()).trim()}`);
    }
    await expect(slotNotice).toContainText(/Slot copied/);
    await expect(page.locator('[data-testid="developer-slot-name"]')).toHaveValue(copyName);
    await expect(page.locator('[data-testid="developer-slot-type-value"]')).toHaveText(
      /INLINE/,
    );
    await maybeScreenshot(page);

    // Rename the copy.
    await page.locator('[data-testid="developer-slot-rename-edit"]').click();
    await page.locator('[data-testid="developer-slot-rename-name"]').fill(renamedName);
    await page.locator('[data-testid="developer-slot-rename-save"]').click();
    await expect(slotNotice.or(slotError).first()).toBeVisible({ timeout: 20_000 });
    if (await slotError.isVisible()) {
      throw new Error(`Slot rename failed: ${(await slotError.innerText()).trim()}`);
    }
    await expect(slotNotice).toContainText(/Slot renamed/);
    await expect(page.locator('[data-testid="developer-slot-name"]')).toHaveValue(renamedName);

    await page.locator('[data-testid="developer-slot-back"]').click();
    await expect(
      page.locator(`[data-testid="developer-slot-open"][data-slot-name="${renamedName}"]`),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.locator(`[data-testid="developer-slot-open"][data-slot-name="${copyName}"]`),
    ).toHaveCount(0);
    await expect(
      page.locator(`[data-testid="developer-slot-open"][data-slot-name="${name}"]`),
    ).toBeVisible({ timeout: 20_000 });

    // Cleanup: delete the renamed copy, then the original.
    for (const slotName of [renamedName, name]) {
      await page.locator(`[data-testid="developer-slot-open"][data-slot-name="${slotName}"]`).click();
      await expect(page.locator('[data-testid="developer-slot-detail"]')).toBeVisible({
        timeout: 20_000,
      });
      await page.locator('[data-testid="developer-slot-delete"]').click();
      await confirmDeveloperCatalogDelete(page);
      await expect(page.locator('[data-testid="developer-slot-panel"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator(`[data-testid="developer-slot-open"][data-slot-name="${slotName}"]`),
      ).toHaveCount(0);
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Admin can pick a rule extension, copy and rename an item filter", async ({ page }) => {
    test.setTimeout(240_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await page.goto(sectionUrl("item-filters"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="developer-if-new"]')).toBeVisible({
      timeout: 30_000,
    });

    const name = uniqueName("qa8402f");
    const copyName = uniqueName("qa8402g");
    const renamedName = uniqueName("qa8402h");

    await page.locator('[data-testid="developer-if-new"]').click();
    await expect(page.locator('[data-testid="developer-if-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-if-name"]').fill(name);
    await page.locator('[data-testid="developer-if-create-wizard-next"]').click();
    await page.locator('[data-testid="developer-if-save"]').click();
    const ifNotice = page.locator('[data-testid="developer-if-editor-notice"]');
    const ifError = page.locator('[data-testid="developer-if-detail-error"]');
    await expect(ifNotice.or(ifError).first()).toBeVisible({ timeout: 20_000 });
    if (await ifError.isVisible()) {
      throw new Error(`Item filter create failed: ${(await ifError.innerText()).trim()}`);
    }

    // Edit lock (UI lock) then add a rule picked from the registered extensions.
    await page.locator('[data-testid="developer-if-lock-edit"]').click();
    await page.locator('[data-testid="developer-if-tab-rules"]').click();
    await page.locator('[data-testid="developer-if-rule-add"]').click();
    await expect
      .poll(
        () =>
          page
            .locator(
              '[data-testid="developer-if-rule-options"] option[value="Java/global/percussion/itemfilter/sys_filterByPublishableFlag"]',
            )
            .count(),
        { timeout: 30_000 },
      )
      .toBeGreaterThan(0);
    await page.locator('[data-testid="developer-if-rule-name-0"]').fill(VALID_RULE);
    await page.locator('[data-testid="developer-if-lock-save"]').click();
    await expect(ifNotice.or(ifError).first()).toBeVisible({ timeout: 20_000 });
    if (await ifError.isVisible()) {
      throw new Error(`Item filter rule save failed: ${(await ifError.innerText()).trim()}`);
    }
    await expect(page.locator('[data-testid="developer-if-rule-name-0"]')).toHaveValue(
      VALID_RULE,
    );

    // Copy (General tab).
    await page.locator('[data-testid="developer-if-tab-general"]').click();
    await page.locator('[data-testid="developer-if-copy-edit"]').click();
    await page.locator('[data-testid="developer-if-copy-name"]').fill(copyName);
    await page.locator('[data-testid="developer-if-copy-save"]').click();
    await expect(ifNotice.or(ifError).first()).toBeVisible({ timeout: 20_000 });
    if (await ifError.isVisible()) {
      throw new Error(`Item filter copy failed: ${(await ifError.innerText()).trim()}`);
    }
    await expect(ifNotice).toContainText(/Item filter copied/);
    await expect(page.locator('[data-testid="developer-if-detail-title"]')).toContainText(
      copyName,
    );
    await page.locator('[data-testid="developer-if-tab-rules"]').click();
    await expect(page.locator('[data-testid="developer-if-rule-name-0"]')).toHaveValue(
      VALID_RULE,
    );
    await page.locator('[data-testid="developer-if-tab-general"]').click();

    // Rename.
    await page.locator('[data-testid="developer-if-rename-edit"]').click();
    await page.locator('[data-testid="developer-if-rename-name"]').fill(renamedName);
    await page.locator('[data-testid="developer-if-rename-save"]').click();
    await expect(ifNotice.or(ifError).first()).toBeVisible({ timeout: 20_000 });
    if (await ifError.isVisible()) {
      throw new Error(`Item filter rename failed: ${(await ifError.innerText()).trim()}`);
    }
    await expect(ifNotice).toContainText(/Item filter renamed/);
    await expect(page.locator('[data-testid="developer-if-detail-title"]')).toContainText(
      renamedName,
    );
    await maybeScreenshot(page);

    await page.locator('[data-testid="developer-if-back"]').click();
    await expect(page.locator(`[data-if-name="${renamedName}"]`)).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(`[data-if-name="${copyName}"]`)).toHaveCount(0);

    // Cleanup: delete the renamed copy, then the original.
    for (const filterName of [renamedName, name]) {
      await page.locator(`[data-if-name="${filterName}"]`).click();
      await expect(page.locator('[data-testid="developer-if-detail"]')).toBeVisible({
        timeout: 20_000,
      });
      await page.locator('[data-testid="developer-if-delete"]').click();
      await confirmDeveloperCatalogDelete(page);
      await expect(page.locator('[data-testid="developer-if-panel"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator(`[data-if-name="${filterName}"]`)).toHaveCount(0);
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
