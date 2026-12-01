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
 * Developer create-flow wizard parity — community create slice (#7493).
 *
 * The community create form is a two-step wizard (name → review and create)
 * on the shared {@code DeveloperCreateWizardShell}. Covers step gating,
 * review readback, create, catalog readback, and confirm-dialog delete
 * cleanup so the trial leaves no residue.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-create-wizard-community.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function developerCommunitiesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "communities",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

async function openCommunitiesCatalog(page) {
  await page.goto(developerCommunitiesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-comm-panel"]');
  const empty = page.locator('[data-testid="developer-comm-empty"]');
  const listError = page.locator('[data-testid="developer-comm-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer communities catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  await expect(page.locator('[data-testid="developer-comm-new"]')).toBeVisible();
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

function communityRow(page, name) {
  return page.locator(`[data-comm-name="${name}"]`);
}

test.describe("Create wizard community slice (#7493)", () => {
  test("name step gates, review step creates, delete cleans up", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openCommunitiesCatalog(page);

    const name = `Wizard Trial Community ${Date.now().toString().slice(-6)}`;

    await page.locator('[data-testid="developer-comm-new"]').click();
    await expect(page.locator('[data-testid="developer-comm-detail"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-comm-create-wizard-steps"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-comm-create-wizard-step-0"]'),
    ).toHaveAttribute("aria-current", "step");

    // Create lives on the review step; blank names cannot advance.
    await expect(
      page.locator('[data-testid="developer-comm-create"]'),
    ).toHaveCount(0);
    const nextBtn = page.locator(
      '[data-testid="developer-comm-create-wizard-next"]',
    );
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-comm-name"]').fill(name);
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();

    // Review step echoes the name before the panel create action.
    await expect(
      page.locator('[data-testid="developer-comm-create-wizard-step-1"]'),
    ).toHaveAttribute("aria-current", "step");
    await expect(page.locator('[data-testid="developer-comm-review"]')).toHaveText(
      name,
    );
    await page.locator('[data-testid="developer-comm-create"]').click();
    await expect(
      page.locator('[data-testid="developer-comm-detail-notice"]'),
    ).toBeVisible({ timeout: 20_000 });

    // Catalog readback, then confirm-dialog delete cleanup.
    await page.locator('[data-testid="developer-comm-back"]').click();
    await expect(page.locator('[data-testid="developer-comm-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(communityRow(page, name)).toBeVisible({ timeout: 20_000 });
    await communityRow(page, name).click();
    await page.locator('[data-testid="developer-comm-delete"]').click();
    await expect(
      page.locator('[data-testid="developer-catalog-confirm-dialog"]'),
    ).toBeVisible({ timeout: 10_000 });
    await page.locator('[data-testid="developer-catalog-confirm-submit"]').click();
    await expect(communityRow(page, name)).toHaveCount(0, { timeout: 20_000 });

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
