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
 * Developer remaining detail panels Edit / Save / Cancel + lock-status icon
 * chrome (#8008 slice 2 of #8000; rolls out the shared DeveloperLockToolbar
 * pattern from slice 1 #8007 to slots, templates, server configs, and
 * application files).
 *
 * Admin acquires the lock via Edit, inspects the lock-status icon tooltip +
 * toast (lock user, lock time, last save), saves (releases the lock), and
 * cancels an edit (discards + releases). Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-remaining-lock-save.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const MARKER = " [#8008-edit-save-cancel]";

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

test.describe("Developer remaining panels Edit/Save/Cancel (#8008)", () => {
  test("Server config: Edit acquires lock, icon toast shows details, Save releases", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await page.goto(developerSectionUrl("server-configs"), {
      waitUntil: "networkidle",
    });
    await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
      timeout: 20_000,
    });
    await openFirstRowDetail(page, "developer-cfg-table", "developer-cfg-row-");
    await expect(
      page.locator('[data-testid="developer-cfg-content-editor"]'),
    ).toBeVisible({ timeout: 15_000 });

    // Unlocked initially: Edit enabled, Save/Cancel disabled, icon Not locked.
    await expect(
      page.locator('[data-testid="developer-cfg-lock-toolbar"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-cfg-lock-edit"]'),
    ).toBeEnabled();
    await expect(
      page.locator('[data-testid="developer-cfg-lock-save"]'),
    ).toBeDisabled();
    await expect(
      page.locator('[data-testid="developer-cfg-lock-icon"]'),
    ).toHaveAttribute("title", "Not locked");

    // Edit acquires the lock.
    await page.locator('[data-testid="developer-cfg-lock-edit"]').click();
    await expect(
      page.locator('[data-testid="developer-cfg-lock-icon"]'),
    ).toHaveAttribute("title", /Locked by/i, { timeout: 15_000 });

    // Icon toast shows lock user + lock time + last save.
    await page.locator('[data-testid="developer-cfg-lock-icon"]').click();
    await expect(
      page.locator('[data-testid="developer-cfg-lock-toast"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-cfg-lock-toast-user"]'),
    ).toContainText(/Locked by/i);
    await page
      .locator('[data-testid="developer-cfg-lock-toast-close"]')
      .click();

    // Save releases the lock. Restore the original content afterwards so
    // later QA specs see a clean server config. The mutation is guarded by
    // try/finally so a mid-test failure cannot leave the QA host dirty.
    const editor = page.locator(
      '[data-testid="developer-cfg-content-editor"]',
    );
    const before = (await editor.inputValue()) || "";
    try {
      await editor.fill(`${before}${MARKER}`);
      await page.locator('[data-testid="developer-cfg-lock-save"]').click();
      await expect(
        page.locator('[data-testid="developer-cfg-lock-icon"]'),
      ).toHaveAttribute("title", "Not locked", { timeout: 15_000 });
      // Restore original content (second Edit/Save cycle).
      await page.locator('[data-testid="developer-cfg-lock-edit"]').click();
      await expect(
        page.locator('[data-testid="developer-cfg-lock-icon"]'),
      ).toHaveAttribute("title", /Locked by/i, { timeout: 15_000 });
      await editor.fill(before);
      await page.locator('[data-testid="developer-cfg-lock-save"]').click();
      await expect(
        page.locator('[data-testid="developer-cfg-lock-icon"]'),
      ).toHaveAttribute("title", "Not locked", { timeout: 15_000 });
    } finally {
      // Best-effort restore: if the content still differs (assertion or
      // save failed mid-cycle), re-acquire the lock when needed and save
      // the original bytes back. Never fails the test on its own.
      try {
        const current = await editor.inputValue();
        if (current !== before) {
          const title =
            (await page
              .locator('[data-testid="developer-cfg-lock-icon"]')
              .getAttribute("title")) || "";
          if (!/Locked by/i.test(title)) {
            await page.locator('[data-testid="developer-cfg-lock-edit"]').click();
            await expect(
              page.locator('[data-testid="developer-cfg-lock-icon"]'),
            ).toHaveAttribute("title", /Locked by/i, { timeout: 15_000 });
          }
          await editor.fill(before);
          await page.locator('[data-testid="developer-cfg-lock-save"]').click();
          await expect(
            page.locator('[data-testid="developer-cfg-lock-icon"]'),
          ).toHaveAttribute("title", "Not locked", { timeout: 15_000 });
        }
      } catch {
        // Best effort only — the primary assertions above already failed
        // if the host is still dirty; surface that instead of a cleanup error.
      }
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Slot: Edit acquires lock, Cancel discards and releases", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await page.goto(developerSectionUrl("slots"), {
      waitUntil: "networkidle",
    });
    await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
      timeout: 20_000,
    });
    await openFirstRowDetail(page, "developer-slot-table", "developer-slot-row-");
    await expect(
      page.locator('[data-testid="developer-slot-lock-toolbar"]'),
    ).toBeVisible({ timeout: 15_000 });

    await expect(
      page.locator('[data-testid="developer-slot-lock-icon"]'),
    ).toHaveAttribute("title", /Not locked|Locked by/i);

    // Edit acquires the lock.
    await page.locator('[data-testid="developer-slot-lock-edit"]').click();
    await expect(
      page.locator('[data-testid="developer-slot-lock-icon"]'),
    ).toHaveAttribute("title", /Locked by/i, { timeout: 15_000 });

    // Cancel discards and releases without saving.
    await page.locator('[data-testid="developer-slot-lock-cancel"]').click();
    await expect(
      page.locator('[data-testid="developer-slot-lock-icon"]'),
    ).toHaveAttribute("title", "Not locked", { timeout: 15_000 });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Template: Edit acquires lock and icon toast shows details", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await page.goto(developerSectionUrl("templates"), {
      waitUntil: "networkidle",
    });
    await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
      timeout: 20_000,
    });
    await openFirstRowDetail(
      page,
      "developer-tpl-table",
      "developer-tpl-row-",
    );
    await expect(
      page.locator('[data-testid="developer-tpl-lock-toolbar"]'),
    ).toBeVisible({ timeout: 15_000 });

    await page.locator('[data-testid="developer-tpl-lock-edit"]').click();
    await expect(
      page.locator('[data-testid="developer-tpl-lock-icon"]'),
    ).toHaveAttribute("title", /Locked by/i, { timeout: 15_000 });

    await page.locator('[data-testid="developer-tpl-lock-icon"]').click();
    await expect(
      page.locator('[data-testid="developer-tpl-lock-toast"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-tpl-lock-toast-user"]'),
    ).toContainText(/Locked by/i);
    // Release the lock so later QA specs see a clean template.
    await page.locator('[data-testid="developer-tpl-lock-cancel"]').click();
    await expect(
      page.locator('[data-testid="developer-tpl-lock-icon"]'),
    ).toHaveAttribute("title", "Not locked", { timeout: 15_000 });

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
