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
 * Developer → Workflows: step publishing eligibility, description & sort order (#8401).
 *
 * Creates a custom workflow, adds a step with Publishing eligibility (Public, `y`), a
 * description, and an explicit sort order, then proves the values reload from the server
 * and can be edited (eligibility → Ignore, `i`). Eligibility codes are documented in
 * product-docs/8.2/admin/developer-workflows.md.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-workflow-step-eligibility.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL, adminBasicAuthHeaders } = require("./helpers/auth");
const { proofScreenshot } = require("./helpers/proof-shot");
const {
  catalogOpenByExactName,
} = require("./helpers/developer-catalog-selectors");

function developerWorkflowsUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "workflows",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function uniqueName(prefix) {
  return `${prefix} ${Date.now().toString(36)}`;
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
  return {
    assertClean() {
      expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
      const unexpectedConsole = consoleErrors.filter(
        (t) => !/Failed to load resource/i.test(t) && !/favicon/i.test(t),
      );
      expect(unexpectedConsole, `console error: ${unexpectedConsole.join(" | ")}`).toEqual([]);
    },
  };
}

test.describe("Developer workflow step eligibility (#8401)", () => {
  test("creates a step with eligibility/description/sort order, reloads, then edits eligibility", async ({
    page,
    request,
  }) => {
    test.setTimeout(240_000);
    const guards = attachConsoleGuards(page);
    const wfName = uniqueName("Nightly Elig");
    const stepName = "Legal Gate";
    const stepRow = page
      .locator('[data-testid="developer-wf-steps-table"] tbody tr')
      .filter({ hasText: stepName });

    await loginAsAdmin(page);
    await page.goto(developerWorkflowsUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="tab-developer-workflows"]')).toBeVisible({
      timeout: 20_000,
    });
    await page.locator('[data-testid="developer-wf-new"]').click();
    await page.locator('[data-testid="developer-wf-create-name"]').fill(wfName);
    await page.locator('[data-testid="developer-wf-create-wizard-next"]').click();
    await page.locator('[data-testid="developer-wf-create-save"]').click();

    const detail = page.locator('[data-testid="developer-wf-detail"]');
    await expect(detail).toBeVisible({ timeout: 30_000 });
    await page.locator('[data-testid="developer-wf-tab-steps"]').click();
    await expect(page.locator('[data-testid="developer-wf-step-editor"]')).toBeVisible();

    await page.locator('[data-testid="developer-wf-lock-edit"]').click();
    await page.locator('[data-testid="developer-wf-step-name"]').fill(stepName);
    await page.locator('[data-testid="developer-wf-step-content-valid"]').selectOption("y");
    await page.locator('[data-testid="developer-wf-step-description"]').fill(
      "Legal sign-off before publish",
    );
    await page.locator('[data-testid="developer-wf-step-sort-order"]').fill("40");
    await page.locator('[data-testid="developer-wf-step-save"]').click();

    const notice = page.locator('[data-testid="developer-wf-step-notice"]');
    const stepErr = page.locator('[data-testid="developer-wf-step-error"]');
    await expect(notice.or(stepErr).first()).toBeVisible({ timeout: 30_000 });
    if (await stepErr.isVisible()) {
      throw new Error(`step save failed: ${(await stepErr.innerText()).trim()}`);
    }

    await expect(stepRow).toBeVisible({ timeout: 30_000 });
    await expect(stepRow).toContainText("Legal sign-off before publish");
    await expect(stepRow).toContainText("Public (y)");
    await expect(stepRow).toContainText("40");
    await proofScreenshot(page, "issue-8401-workflow-step-eligibility.png");

    // Reload from the server: the stored values must come back, not just local state.
    // The catalog keeps the open workflow in React state only, so a reload lands on
    // the catalog list; re-open this workflow by exact catalog name.
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="tab-developer-workflows"]')).toBeVisible({
      timeout: 30_000,
    });
    await page
      .locator(catalogOpenByExactName("developer-wf-open", "data-wf-name", wfName))
      .click();
    await expect(page.locator('[data-testid="developer-wf-detail"]')).toBeVisible({
      timeout: 30_000,
    });
    await page.locator('[data-testid="developer-wf-tab-steps"]').click();
    await expect(stepRow).toBeVisible({ timeout: 30_000 });
    await expect(stepRow).toContainText("Legal sign-off before publish");
    await expect(stepRow).toContainText("Public (y)");

    // Edit the eligibility to Ignore (i); description and sort order stay.
    await page.locator('[data-testid="developer-wf-lock-edit"]').click();
    await stepRow.locator("button").click();
    await expect(page.locator('[data-testid="developer-wf-step-description"]')).toHaveValue(
      "Legal sign-off before publish",
    );
    await expect(page.locator('[data-testid="developer-wf-step-content-valid"]')).toHaveValue(
      "y",
    );
    await expect(page.locator('[data-testid="developer-wf-step-sort-order"]')).toHaveValue("40");
    await page.locator('[data-testid="developer-wf-step-content-valid"]').selectOption("i");
    await page.locator('[data-testid="developer-wf-step-save"]').click();
    await expect(notice.or(stepErr).first()).toBeVisible({ timeout: 30_000 });
    if (await stepErr.isVisible()) {
      throw new Error(`step update failed: ${(await stepErr.innerText()).trim()}`);
    }
    await expect(stepRow).toContainText("Ignore (i)");
    await expect(stepRow).toContainText("Legal sign-off before publish");

    guards.assertClean();

    await request.delete(
      `${BASE_URL}/Rhythmyx/services/workflows/${encodeURIComponent(wfName)}`,
      { headers: { ...adminBasicAuthHeaders(), Accept: "application/json" } },
    );
  });
});
