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
 * Admin System Tools — unified Doctor + Variant Migration (#8197, #8176).
 *
 * The Doctor tab replaces the standalone RxFix panel and folds in diagnostics,
 * cleanups, and PSRxFix repository fixes. This spec proves the live command
 * catalog, read-only diagnostic run, and repository-fix list against the H2 QA
 * cell. It deliberately does NOT confirm a fix run, a mutating cleanup apply,
 * or a variant conversion: those mutate the QA database/install tree, and their
 * request shaping is covered by the WebUI Vitest + rest/sitemanage JUnit suites.
 *
 * Surface-filtered only — not full suite:
 *   npm run test:surface -- --path tests/admin-doctor-variant-migration.spec.js
 *   npm run test:surface -- --tag admin-tools
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 *
 * @tag admin
 * @tag admin-tools
 * @tag doctor
 * @tag variant-migration
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, loginAsEditor, BASE_URL } = require("./helpers/auth");

function adminToolsUrl() {
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=tools&_=${Date.now()}`;
}

async function openAdminTools(page) {
  await page.goto(adminToolsUrl(), { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("perc-spa-app")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("perc-admin-shell")).toBeVisible({
    timeout: 30_000,
  });
  const toolsTab = page.getByTestId("tab-tools");
  if (await toolsTab.isVisible().catch(() => false)) {
    await toolsTab.click();
  }
  await expect(page.getByTestId("perc-tools-section")).toBeVisible({
    timeout: 15_000,
  });
}

async function openTool(page, toolId, panelTestId) {
  await openAdminTools(page);
  const toolTab = page.getByTestId(`tool-tab-${toolId}`);
  await expect(toolTab).toBeVisible({ timeout: 15_000 });
  await toolTab.click();
  await expect(page.getByTestId(panelTestId)).toBeVisible({ timeout: 20_000 });
}

test.describe("Admin Doctor + Variant Migration @admin-tools @doctor @variant-migration", () => {
  test("Admin sees unified Doctor commands/diagnose report and repository fixes", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    await loginAsAdmin(page);
    await openTool(page, "doctor", "perc-doctor-panel");

    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
    await expect(page.getByTestId("tool-tab-rxfix")).toHaveCount(0);

    // Unified command catalog from GET /services/doctor/commands.
    const commandSelect = page.getByTestId("doctor-command-select");
    const commandsEmpty = page.getByTestId("doctor-commands-empty");
    await expect(commandSelect.or(commandsEmpty)).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("doctor-run-command-btn")).toBeVisible();

    // Run the default read-only diagnostic command through
    // POST /services/doctor/commands/diagnose (non-destructive).
    await page.getByTestId("doctor-run-command-btn").click();
    const report = page.getByTestId("doctor-command-report");
    await expect(report).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("doctor-error")).toHaveCount(0);
    await expect(page.getByTestId("doctor-report-summary")).toContainText(
      "command=diagnose",
    );

    // Folded RxFix repository fixes from GET /services/doctor/fixes.
    const fixList = page.getByTestId("doctor-fix-list");
    const fixEmpty = page.getByTestId("doctor-fixes-empty");
    await expect(fixList.or(fixEmpty)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("doctor-error")).toHaveCount(0);
    await expect(page.getByTestId("doctor-fix-preview-btn")).toBeVisible();
    if (await fixList.isVisible().catch(() => false)) {
      await expect(page.getByTestId("doctor-fix-preview-btn")).toBeDisabled();
      await page
        .locator("[data-testid^='doctor-fix-checkbox-']")
        .first()
        .check();
      await expect(page.getByTestId("doctor-fix-preview-btn")).toBeEnabled();
    }

    expect(
      consoleErrors,
      `console errors:\n${consoleErrors.join("\n")}`,
    ).toEqual([]);

    if (process.env.PERC_PROOF_PATH) {
      await page.screenshot({ path: process.env.PERC_PROOF_PATH });
    }
  });

  test("Admin runs check-consistency preview; legacy consistency stub is real (#8207)", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    await loginAsAdmin(page);
    await openTool(page, "doctor", "perc-doctor-panel");

    // The stubbed Consistency Checker tab is folded into Doctor: no separate
    // tab remains, and legacy deep links land on the Doctor panel.
    await expect(page.getByTestId("tool-tab-consistency")).toHaveCount(0);

    // Unified Doctor `check-consistency` command: dry-run preview only
    // (non-destructive; apply stays covered by Vitest + sitemanage JUnit).
    await page
      .getByTestId("doctor-command-select")
      .selectOption("check-consistency");
    await page.getByTestId("doctor-run-command-btn").click();
    const report = page.getByTestId("doctor-command-report");
    await expect(report).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("doctor-error")).toHaveCount(0);
    await expect(page.getByTestId("doctor-report-summary")).toContainText(
      "command=check-consistency",
    );
    expect(
      consoleErrors,
      `console errors:\n${consoleErrors.join("\n")}`,
    ).toEqual([]);

    // Legacy taskmanagement consistency contract is backed by the same engine:
    // 202 with a real issues array (never fabricated "Asset #1024"), and 404
    // for unknown jobs instead of the old always-empty COMPLETE.
    const started = await page.request.post(
      `${BASE_URL}/Rhythmyx/services/taskmanagement/tasks/consistency`,
    );
    expect(started.status()).toBe(202);
    const startedBody = await started.json();
    expect(typeof startedBody.jobId).toBe("string");
    expect(Array.isArray(startedBody.issues)).toBe(true);
    const descriptions = JSON.stringify(startedBody.issues);
    expect(descriptions).not.toContain("Asset #1024");
    const status = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/taskmanagement/tasks/consistency/${encodeURIComponent(startedBody.jobId)}`,
    );
    expect(status.status()).toBe(200);
    const unknown = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/taskmanagement/tasks/consistency/no-such-job`,
    );
    expect(unknown.status()).toBe(404);
  });

  test("Admin sees Variant Migration list and Convert is gated on a selection", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await openTool(page, "variant-migration", "perc-variant-migration-panel");

    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);

    const list = page.getByTestId("variant-migration-list");
    const empty = page.getByTestId("variant-migration-empty");
    await expect(list.or(empty)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("variant-migration-error")).toHaveCount(0);
    await expect(
      page.getByTestId("variant-migration-convert-btn"),
    ).toBeVisible();

    if (await list.isVisible().catch(() => false)) {
      await expect(
        page.getByTestId("variant-migration-convert-btn"),
      ).toBeDisabled();
      await page
        .locator("[data-testid^='variant-migration-checkbox-']")
        .first()
        .check();
      await expect(
        page.getByTestId("variant-migration-convert-btn"),
      ).toBeEnabled();
      // #8244: row checkboxes expose an accessible name (VARIANT_ROW_SELECT).
      await expect(
        page.locator("[data-testid^='variant-migration-checkbox-']").first(),
      ).toHaveAttribute("aria-label", /Select variant/);
    }
  });

  test("non-Admin is denied Admin tools (Doctor/Variant panels never mount)", async ({
    page,
  }) => {
    await loginAsEditor(page);
    await page.goto(adminToolsUrl(), { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("perc-spa-app")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("perc-doctor-panel")).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect(page.getByTestId("perc-variant-migration-panel")).toHaveCount(
      0,
    );
    await expect(page.getByTestId("perc-admin-shell")).toHaveCount(0);

    // Server-side Admin gate on the unified Doctor REST surface: a signed-in
    // non-admin is denied, not just hiding the tab. The host-wide
    // PSRestApiAuthFilter pre-empts non-Admin REST calls with 404; the
    // resource/adaptor contract maps SecurityException to 403 (unit-tested).
    const doctorCommands = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/doctor/commands`,
    );
    expect([403, 404]).toContain(doctorCommands.status());
    const doctorFixes = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/doctor/fixes`,
    );
    expect([403, 404]).toContain(doctorFixes.status());
  });
});
