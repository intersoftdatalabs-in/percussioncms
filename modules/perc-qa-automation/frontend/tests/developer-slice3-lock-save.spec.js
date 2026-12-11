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
 * Developer slice-3 detail panels Edit / Save / Cancel + lock-status icon
 * chrome (#8044, parent #8000: Community, Control, DisplayFormat, Extension,
 * ItemFilter, Locale).
 *
 * Surface-filtered QA:
 * <pre>
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-slice3-lock-save.spec.js
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function developerSectionUrl(section) {
  const q = new URLSearchParams({
    entry: "developer",
    section,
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

async function openFirstRowDetail(page, panelTestId, rowPrefix) {
  const table = page.locator(`[data-testid="${panelTestId}"]`);
  await expect(table).toBeVisible({ timeout: 15_000 });
  const row = page.locator(`[data-testid^="${rowPrefix}"]`).first();
  await expect(row).toBeVisible();
  const openBtn = row.locator('button[aria-label^="Open "]');
  if ((await openBtn.count()) > 0) {
    await openBtn.click();
  } else {
    await row.click();
  }
}

test.describe("Developer slice-3 panels Edit/Save/Cancel (#8044)", () => {
  test("Community: Edit unlocks, lock icon opens toast, Cancel discards", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await page.goto(developerSectionUrl("communities"), {
      waitUntil: "networkidle",
    });
    await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
      timeout: 20_000,
    });
    await openFirstRowDetail(page, "developer-comm-table", "developer-comm-row-");
    await expect(
      page.locator('[data-testid="developer-comm-lock-toolbar"]'),
    ).toBeVisible({ timeout: 15_000 });

    await expect(
      page.locator('[data-testid="developer-comm-lock-edit"]'),
    ).toBeEnabled();
    await expect(
      page.locator('[data-testid="developer-comm-lock-save"]'),
    ).toBeDisabled();
    await expect(
      page.locator('[data-testid="developer-comm-lock-cancel"]'),
    ).toBeDisabled();
    await expect(
      page.locator('[data-testid="developer-comm-lock-icon"]'),
    ).toHaveAttribute("title", "Not locked");

    await page.locator('[data-testid="developer-comm-lock-edit"]').click();
    await expect(
      page.locator('[data-testid="developer-comm-lock-edit"]'),
    ).toBeDisabled();
    await expect(
      page.locator('[data-testid="developer-comm-lock-cancel"]'),
    ).toBeEnabled();
    await expect(
      page.locator('[data-testid="developer-comm-lock-icon"]'),
    ).toHaveAttribute("title", /Locked by /);

    await page.locator('[data-testid="developer-comm-lock-icon"]').click();
    await expect(
      page.locator('[data-testid="developer-comm-lock-toast"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-comm-lock-toast-user"]'),
    ).toContainText("Locked by");
    await expect(
      page.locator('[data-testid="developer-comm-lock-toast-at"]'),
    ).toContainText("Lock acquired");

    await page.screenshot({
      path: "test-results/live-proof-8044-slice3-lock-save.png",
    });

    await page.locator('[data-testid="developer-comm-lock-toast-close"]').click();
    await page.locator('[data-testid="developer-comm-lock-cancel"]').click();
    await expect(
      page.locator('[data-testid="developer-comm-lock-edit"]'),
    ).toBeEnabled();
    await expect(
      page.locator('[data-testid="developer-comm-lock-icon"]'),
    ).toHaveAttribute("title", "Not locked");

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Locale: Edit -> edit -> Save -> read-only and restore", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await page.goto(developerSectionUrl("locales"), {
      waitUntil: "networkidle",
    });
    await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
      timeout: 20_000,
    });
    await openFirstRowDetail(page, "developer-loc-table", "developer-loc-row-");
    await expect(
      page.locator('[data-testid="developer-loc-lock-toolbar"]'),
    ).toBeVisible({ timeout: 15_000 });

    const descInput = page.locator('[data-testid="developer-loc-description"]');
    await expect(descInput).toBeDisabled();
    const originalDesc = await descInput.inputValue();

    try {
      await page.locator('[data-testid="developer-loc-lock-edit"]').click();
      await expect(descInput).toBeEnabled();
      await descInput.fill(`${originalDesc} [#8044]`.trim());
      await page.locator('[data-testid="developer-loc-lock-save"]').click();
      await expect(
        page.locator('[data-testid="developer-loc-editor-notice"]'),
      ).toContainText("Saved. Lock released.", { timeout: 15_000 });
      await expect(descInput).toBeDisabled();

      // Re-edit and verify last-save timestamp appears in lock toast
      await page.locator('[data-testid="developer-loc-lock-edit"]').click();
      await page.locator('[data-testid="developer-loc-lock-icon"]').click();
      await expect(
        page.locator('[data-testid="developer-loc-lock-toast-saved"]'),
      ).toContainText("Last saved");
      await page.locator('[data-testid="developer-loc-lock-cancel"]').click();
    } finally {
      if (await page.locator('[data-testid="developer-loc-lock-edit"]').isEnabled()) {
        await page.locator('[data-testid="developer-loc-lock-edit"]').click();
        await descInput.fill(originalDesc);
        if (await page.locator('[data-testid="developer-loc-lock-save"]').isEnabled()) {
          await page.locator('[data-testid="developer-loc-lock-save"]').click();
          await expect(
            page.locator('[data-testid="developer-loc-editor-notice"]'),
          ).toContainText("Saved. Lock released.", { timeout: 15_000 });
        } else {
          await page.locator('[data-testid="developer-loc-lock-cancel"]').click();
        }
      }
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("ItemFilter, DisplayFormat, Extension: lock toolbar renders", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);

    for (const [section, tableId, rowPrefix, toolbarId] of [
      ["item-filters", "developer-if-table", "developer-if-row-", "developer-if-lock-toolbar"],
      ["display-formats", "developer-df-table", "developer-df-row-", "developer-df-lock-toolbar"],
      ["extensions", "developer-ex-table", "developer-ex-row-", "developer-ex-lock-toolbar"],
    ]) {
      await page.goto(developerSectionUrl(section), {
        waitUntil: "networkidle",
      });
      await openFirstRowDetail(page, tableId, rowPrefix);
      await expect(page.locator(`[data-testid="${toolbarId}"]`)).toBeVisible({
        timeout: 15_000,
      });
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
