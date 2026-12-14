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
 * Admin System Tools — unified Doctor + Variant Migration (#8197).
 *
 * The Doctor panel supersedes the standalone RxFix tab (#8176): repository
 * fixes plus diagnostics & cleanup run under `/services/doctor/*`. The spec
 * proves the live list endpoints + selection gating against the H2 QA cell.
 * It deliberately does NOT confirm a fix run, a command apply, or a variant
 * conversion: all mutate the QA database, and their preview/convert request
 * shaping is covered by the WebUI Vitest + rest/sitemanage JUnit suites.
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
  test("Admin sees Doctor fixes and Preview is gated on a selection", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await openTool(page, "doctor", "perc-doctor-panel");

    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);

    const list = page.getByTestId("doctor-fix-list");
    const empty = page.getByTestId("doctor-empty");
    await expect(list.or(empty)).toBeVisible({ timeout: 20_000 });
    // Server-side Admin gate must be satisfied for the live list endpoint.
    await expect(page.getByTestId("doctor-error")).toHaveCount(0);
    await expect(page.getByTestId("doctor-preview-btn")).toBeVisible();

    if (await list.isVisible().catch(() => false)) {
      await expect(
        page.getByTestId("doctor-preview-btn"),
      ).toBeDisabled();
      await page.locator("[data-testid^='doctor-fix-checkbox-']").first().check();
      await expect(page.getByTestId("doctor-preview-btn")).toBeEnabled();
    }
  });

  test("Admin sees Doctor command catalog and Run executes a preview", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await openTool(page, "doctor", "perc-doctor-panel");

    const select = page.getByTestId("doctor-command-select");
    await expect(select).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("doctor-run-btn")).toBeVisible();
    // Diagnostics default to dry-run preview; running diagnose must not error.
    await select.selectOption("diagnose");
    await page.getByTestId("doctor-run-btn").click();
    await expect(page.getByTestId("doctor-command-results")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("doctor-error")).toHaveCount(0);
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
  });
});
