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
 * Developer slice-4 detail panels Edit / Save / Cancel + lock-status icon
 * chrome (#8045, parent #8000: Pipeline, RelationshipType, Search,
 * SharedFieldGroup, View, Workflow + ActionMenu/Site audit).
 *
 * Surface-filtered QA:
 * <pre>
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-slice4-lock-save.spec.js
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

test.describe("Developer slice-4 panels Edit/Save/Cancel (#8045)", () => {
  test("Workflow: Edit unlocks, lock icon opens toast, Cancel discards", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await page.goto(developerSectionUrl("workflows"), {
      waitUntil: "networkidle",
    });
    await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
      timeout: 20_000,
    });
    await openFirstRowDetail(page, "developer-wf-table", "developer-wf-row-");
    await expect(
      page.locator('[data-testid="developer-wf-lock-toolbar"]'),
    ).toBeVisible({ timeout: 15_000 });

    await expect(
      page.locator('[data-testid="developer-wf-lock-edit"]'),
    ).toBeEnabled();
    await expect(
      page.locator('[data-testid="developer-wf-lock-save"]'),
    ).toBeDisabled();
    await expect(
      page.locator('[data-testid="developer-wf-lock-cancel"]'),
    ).toBeDisabled();
    await expect(
      page.locator('[data-testid="developer-wf-lock-icon"]'),
    ).toHaveAttribute("title", "Not locked");

    await page.locator('[data-testid="developer-wf-lock-edit"]').click();
    await expect(
      page.locator('[data-testid="developer-wf-lock-edit"]'),
    ).toBeDisabled();
    await expect(
      page.locator('[data-testid="developer-wf-lock-cancel"]'),
    ).toBeEnabled();
    await expect(
      page.locator('[data-testid="developer-wf-lock-icon"]'),
    ).toHaveAttribute("title", /Local edit mode by /);

    await page.locator('[data-testid="developer-wf-lock-icon"]').click();
    await expect(
      page.locator('[data-testid="developer-wf-lock-toast"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-wf-lock-toast-user"]'),
    ).toContainText("Editing locally as");
    await expect(
      page.locator('[data-testid="developer-wf-lock-toast-at"]'),
    ).toContainText("Edit started");

    await page.screenshot({
      path: "test-results/live-proof-8045-slice4-lock-save.png",
    });

    await page.locator('[data-testid="developer-wf-lock-toast-close"]').click();
    await page.locator('[data-testid="developer-wf-lock-cancel"]').click();
    await expect(
      page.locator('[data-testid="developer-wf-lock-edit"]'),
    ).toBeEnabled();
    await expect(
      page.locator('[data-testid="developer-wf-lock-icon"]'),
    ).toHaveAttribute("title", "Not locked");

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Site: Edit -> edit -> Save -> read-only and restore", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await page.goto(developerSectionUrl("sites"), {
      waitUntil: "networkidle",
    });
    await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
      timeout: 20_000,
    });
    await openFirstRowDetail(page, "developer-site-table", "developer-site-row-");
    await expect(
      page.locator('[data-testid="developer-site-lock-toolbar"]'),
    ).toBeVisible({ timeout: 15_000 });

    const descInput = page.locator('[data-testid="developer-site-description-input"]');
    await expect(descInput).toBeDisabled();
    const originalDesc = await descInput.inputValue();

    try {
      await page.locator('[data-testid="developer-site-lock-edit"]').click();
      await expect(descInput).toBeEnabled();
      await descInput.fill(`${originalDesc} [#8045]`.trim());
      await page.locator('[data-testid="developer-site-lock-save"]').click();
      await expect(
        page.locator('[data-testid="developer-site-save-notice"]'),
      ).toContainText("Saved.", { timeout: 15_000 });
      await expect(descInput).toBeDisabled();

      // Re-edit and verify last-save timestamp appears in lock toast
      await page.locator('[data-testid="developer-site-lock-edit"]').click();
      await page.locator('[data-testid="developer-site-lock-icon"]').click();
      await expect(
        page.locator('[data-testid="developer-site-lock-toast-saved"]'),
      ).toContainText("Last saved");
      await page.locator('[data-testid="developer-site-lock-cancel"]').click();
    } finally {
      if (await page.locator('[data-testid="developer-site-lock-edit"]').isEnabled()) {
        await page.locator('[data-testid="developer-site-lock-edit"]').click();
        await descInput.fill(originalDesc);
        if (await page.locator('[data-testid="developer-site-lock-save"]').isEnabled()) {
          await page.locator('[data-testid="developer-site-lock-save"]').click();
          await expect(
            page.locator('[data-testid="developer-site-save-notice"]'),
          ).toContainText("Saved. Lock released.", { timeout: 15_000 });
        } else {
          await page.locator('[data-testid="developer-site-lock-cancel"]').click();
        }
      }
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Pipeline, RelationshipType, Search, SharedFieldGroup, View, ActionMenu: lock toolbar renders", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);

    for (const [section, openSelector, toolbarId] of [
      ["pipelines", '[data-testid="developer-pipe-open"][data-pipe-name^="sys_"]', "developer-pipe-lock-toolbar"],
      ["relationship-types", '[data-testid="developer-rt-open"]', "developer-rt-lock-toolbar"],
      ["searches", '[data-testid="developer-sr-open"]', "developer-sr-lock-toolbar"],
      ["shared-fields", '[data-testid="developer-sf-open"]', "developer-sf-lock-toolbar"],
      ["views", '[data-testid="developer-vw-open"]', "developer-vw-lock-toolbar"],
      ["action-menus", '[data-testid="developer-am-open"]', "developer-am-lock-toolbar"],
    ]) {
      await page.goto(developerSectionUrl(section), {
        waitUntil: "networkidle",
      });
      const openBtn = page.locator(openSelector).first();
      await expect(openBtn).toBeVisible({ timeout: 15_000 });
      await openBtn.click();
      await expect(page.locator(`[data-testid="${toolbarId}"]`)).toBeVisible({
        timeout: 15_000,
      });
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
