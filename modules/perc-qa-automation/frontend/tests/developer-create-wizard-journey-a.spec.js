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
 * Developer create-flow wizard parity — Journey A trial (#7493 / parent #1690).
 *
 * Journey A (type-to-model): an Admin creates a content type through the
 * shared create wizard (identity step → details step → create), the new type
 * opens in the detail panel, and lock-held delete removes it again. This is
 * the first scripted journey trial for the wizard-parity slice; Journeys B
 * (template assembly), C (CX search), and D (extension field rule) remain
 * open as follow-on residuals.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-create-wizard-journey-a.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function developerContentTypesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "content-types",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

async function openContentTypesCatalog(page) {
  await page.goto(developerContentTypesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-ct-panel"]');
  const empty = page.locator('[data-testid="developer-ct-empty"]');
  const listError = page.locator('[data-testid="developer-ct-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer content types catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  await expect(page.locator('[data-testid="developer-ct-new"]')).toBeVisible();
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

/**
 * Same-origin fetch so OWASP CSRF + session cookies apply. Returns HTTP status.
 */
async function inPageGetStatus(page, typeName) {
  const url = `/Rhythmyx/services/contenttypes/${encodeURIComponent(typeName)}`;
  return page.evaluate(async (path) => {
    const res = await fetch(path, {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    return res.status;
  }, url);
}

test.describe("Create wizard Journey A: type-to-model (#7493)", () => {
  test("identity step gates, details step creates, lock-held delete cleans up", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openContentTypesCatalog(page);

    const typeName = `JourneyA${Date.now()}`;
    const typeLabel = `Journey A ${typeName.slice(-6)}`;

    // Step 0 (identity): the wizard shell replaces the flat create form.
    await page.locator('[data-testid="developer-ct-new"]').click();
    await expect(page.locator('[data-testid="developer-ct-create"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-ct-create-wizard-steps"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-ct-create-wizard-step-0"]'),
    ).toHaveAttribute("aria-current", "step");

    const nextBtn = page.locator('[data-testid="developer-ct-create-wizard-next"]');
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-ct-create-name"]').fill("bad name");
    await expect(nextBtn).toBeDisabled();
    await page.locator('[data-testid="developer-ct-create-name"]').fill(typeName);
    await page.locator('[data-testid="developer-ct-create-label"]').fill(typeLabel);
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();

    // Step 1 (details): description + enabled. Step 2 (Communities & Workflows,
    // #8348) is final and carries the panel create action.
    await expect(
      page.locator('[data-testid="developer-ct-create-wizard-step-1"]'),
    ).toHaveAttribute("aria-current", "step");
    await page
      .locator('[data-testid="developer-ct-create-description"]')
      .fill("Journey A trial type");
    await nextBtn.click();
    await expect(
      page.locator('[data-testid="developer-ct-create-wizard-step-2"]'),
    ).toHaveAttribute("aria-current", "step");
    await expect(
      page.locator('[data-testid="developer-ct-create-wizard-next"]'),
    ).toHaveCount(0);
    await page.locator('[data-testid="developer-ct-create-save"]').click();

    // Type-to-model: the new type opens in the detail panel.
    const notice = page.locator('[data-testid="developer-ct-create-notice"]');
    const detail = page.locator('[data-testid="developer-ct-detail"]');
    await expect(notice.or(detail).first()).toBeVisible({ timeout: 30_000 });
    await expect(detail).toBeVisible({ timeout: 30_000 });
    expect(await inPageGetStatus(page, typeName)).toBe(200);

    // Cleanup: lock-held delete removes the trial type again.
    await page.locator('[data-testid="developer-ct-lock-edit"]').click();
    await expect(page.locator('[data-testid="developer-ct-lock-icon"]')).toHaveAttribute("title", /Locked by/i,
      { timeout: 20_000 },
    );
    await page.locator('[data-testid="developer-ct-delete"]').click();
    await expect(
      page.locator('[data-testid="developer-catalog-confirm-dialog"]'),
    ).toBeVisible();
    await page.locator('[data-testid="developer-catalog-confirm-submit"]').click();
    await expect
      .poll(() => inPageGetStatus(page, typeName), { timeout: 30_000 })
      .toBe(404);

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
