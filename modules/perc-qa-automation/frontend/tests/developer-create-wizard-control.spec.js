/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Developer CE control create flow on the shared DeveloperCreateWizardShell
 * (#1690; UI-01 control slice, mirroring the #7530 fan-out pattern).
 *
 * The control create form is a two-step wizard: identity (name, gated
 * Continue) then details + create. Covers step gating, step navigation,
 * create, catalog readback, Escape-to-exit, and confirm-dialog delete cleanup
 * so each trial leaves no residue.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=…
 *     npm run test:surface -- --path tests/developer-create-wizard-control.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  confirmDeveloperCatalogDelete,
} = require("./helpers/developer-catalog-confirm");
const {
  catalogOpenByExactName,
} = require("./helpers/developer-catalog-selectors");

function developerControlsUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "ce-controls",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

/** REST-safe unique control name (no spaces or wildcards). */
function uniqueName(prefix) {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/g, "").slice(-4);
  const b = Math.random().toString(36).replace(/[^a-z0-9]/g, "").slice(2, 6);
  const suffix = `${a}${b}`.slice(0, 8);
  return `${prefix}${suffix || "x"}`;
}

async function openControlsCatalog(page) {
  await page.goto(developerControlsUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-ctl-panel"]');
  const empty = page.locator('[data-testid="developer-ctl-empty"]');
  const error = page.locator('[data-testid="developer-ctl-error"]');
  await expect(panel.or(empty).or(error).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await error.isVisible()) {
    throw new Error(
      `Developer ce-controls catalog error: ${(await error.innerText()).trim()}`,
    );
  }
  await expect(page.locator('[data-testid="developer-ctl-new"]')).toBeVisible();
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

test.describe("Developer create wizard — CE control (#1690)", () => {
  test("identity gates, details step creates, delete cleans up", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openControlsCatalog(page);

    const name = uniqueName("qa1690ctl");

    await page.locator('[data-testid="developer-ctl-new"]').click();
    await expect(page.locator('[data-testid="developer-ctl-create"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-ctl-create-wizard-steps"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-ctl-create-wizard-step-0"]'),
    ).toHaveAttribute("aria-current", "step");

    // Save lives on the details step; blank names cannot advance.
    await expect(
      page.locator('[data-testid="developer-ctl-create-save"]'),
    ).toHaveCount(0);
    const nextBtn = page.locator(
      '[data-testid="developer-ctl-create-wizard-next"]',
    );
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-ctl-create-name"]').fill("has space");
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-ctl-create-name"]').fill(name);
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();

    // Details step hosts display/dimension/choice-set/XSL before save.
    await expect(
      page.locator('[data-testid="developer-ctl-create-wizard-step-1"]'),
    ).toHaveAttribute("aria-current", "step");
    await expect(
      page.locator('[data-testid="developer-ctl-create-display"]'),
    ).toBeVisible();
    await page
      .locator('[data-testid="developer-ctl-create-display"]')
      .fill(`${name} label`);
    await page.locator('[data-testid="developer-ctl-create-save"]').click();

    // handleCreated opens the new row directly.
    const detail = page.locator('[data-testid="developer-ctl-detail"]');
    const saveError = page.locator('[data-testid="developer-ctl-create-error"]');
    await expect(detail.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
    }
    await expect(detail).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-testid="developer-ctl-detail-name"]')).toHaveText(
      name,
    );

    // Back to the catalog: the new row reads back, then delete cleans up.
    await page.locator('[data-testid="developer-ctl-back"]').click();
    await expect(page.locator('[data-testid="developer-ctl-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    const row = page.locator(
      catalogOpenByExactName("developer-ctl-open", "data-ctl-name", name),
    );
    await expect(row).toHaveCount(1, { timeout: 20_000 });
    await row.click();
    await expect(page.locator('[data-testid="developer-ctl-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-ctl-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-ctl-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.locator(catalogOpenByExactName("developer-ctl-open", "data-ctl-name", name)),
    ).toHaveCount(0, { timeout: 20_000 });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Escape exits the create wizard back to the catalog", async ({ page }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openControlsCatalog(page);

    await page.locator('[data-testid="developer-ctl-new"]').click();
    await expect(
      page.locator('[data-testid="developer-ctl-create-wizard-steps"]'),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-testid="developer-ctl-panel"]')).toBeVisible({
      timeout: 20_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
