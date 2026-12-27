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
 * Admin Security Audit Log viewer (Phase 4 / #2619).
 *
 * Surface-filtered only — not full suite:
 *   npm run test:surface -- --path tests/admin-security-audit-log.spec.js
 *   npm run test:surface -- --tag security-audit-log
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 *
 * @tag security-audit-log
 * @tag admin
 */

const { test, expect } = require("@playwright/test");
const fs = require("fs");
const { loginAsAdmin, loginAsEditor, BASE_URL } = require("./helpers/auth");

function adminToolsUrl() {
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=tools&_=${Date.now()}`;
}

/**
 * @param {import('@playwright/test').Page} page
 */
async function openSecurityAuditLog(page) {
  await page.goto(adminToolsUrl(), { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("perc-spa-app")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("perc-admin-shell")).toBeVisible({
    timeout: 30_000,
  });
  // Deep link may land on tools; ensure tools tab is active.
  const toolsTab = page.getByTestId("tab-tools");
  if (await toolsTab.isVisible().catch(() => false)) {
    await toolsTab.click();
  }
  await expect(page.getByTestId("perc-tools-section")).toBeVisible({
    timeout: 15_000,
  });
  const auditToolTab = page.getByTestId("tool-tab-security-audit");
  if (await auditToolTab.isVisible().catch(() => false)) {
    await auditToolTab.click();
  }
  await expect(page.getByTestId("perc-security-audit-log")).toBeVisible({
    timeout: 20_000,
  });
}

test.describe("Admin Security Audit Log @security-audit-log @admin", () => {
  test("Admin can open viewer with filters and table", async ({ page }) => {
    await loginAsAdmin(page);
    await openSecurityAuditLog(page);

    await expect(page.getByTestId("audit-log-filters")).toBeVisible();
    await expect(page.getByTestId("audit-filter-module")).toBeVisible();
    await expect(page.getByTestId("audit-filter-apply")).toBeVisible();
    await expect(page.getByTestId("audit-log-table")).toBeVisible();

    // #2727: dual-write (login) and/or empty-table [SEED] demo rows must yield
    // at least one durable row so QA can exercise filters/detail.
    await expect(page.locator("[data-testid^='audit-log-row-']").first()).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("audit-log-empty")).toHaveCount(0);
    // Non-string target/userMessage must not throw (e.trim is not a function)
    // and replace the tool with AdminSectionErrorBoundary.
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
  });

  test("Admin can apply module filter without error chrome", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await openSecurityAuditLog(page);

    await page.getByTestId("audit-filter-module").fill("AUTH");
    await page.getByTestId("audit-filter-apply").click();

    // Wait for load cycle — error banner must not appear for Admin.
    await page.waitForTimeout(500);
    await expect(page.getByTestId("audit-log-error")).toHaveCount(0);
    await expect(page.getByTestId("audit-log-table")).toBeVisible();
    // AUTH module filter should still show seed/login dual-write rows.
    await expect(page.locator("[data-testid^='audit-log-row-']").first()).toBeVisible({
      timeout: 20_000,
    });
  });

  test("SSO and SCIM quick-filter presets set the module filter (#9238)", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => {
      consoleErrors.push(String(err));
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    await loginAsAdmin(page);
    await openSecurityAuditLog(page);

    await expect(page.getByTestId("audit-log-presets")).toBeVisible();
    await expect(page.getByTestId("audit-preset-sso")).toBeVisible();
    await expect(page.getByTestId("audit-preset-scim")).toBeVisible();

    // Stale event-type text from manual filtering must not survive a preset click.
    await page.getByTestId("audit-filter-event-type").fill("CONFIG_CHANGE");

    await page.getByTestId("audit-preset-sso").click();
    await expect(page.getByTestId("audit-filter-module")).toHaveValue("SSO");
    await expect(page.getByTestId("audit-filter-event-type")).toHaveValue("");
    await page.waitForTimeout(500);
    await expect(page.getByTestId("audit-log-error")).toHaveCount(0);
    await expect(page.getByTestId("audit-log-table")).toBeVisible();

    await page.getByTestId("audit-preset-scim").click();
    await expect(page.getByTestId("audit-filter-module")).toHaveValue("SCIM");
    await page.waitForTimeout(500);
    await expect(page.getByTestId("audit-log-error")).toHaveCount(0);
    await expect(page.getByTestId("audit-log-table")).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test("non-Admin is denied Admin tools (redirect away from shell)", async ({
    page,
  }) => {
    await loginAsEditor(page);
    await page.goto(adminToolsUrl(), { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("perc-spa-app")).toBeVisible({
      timeout: 30_000,
    });
    // RequireRole gate → navigate home; security audit shell must not mount.
    await expect(page.getByTestId("perc-security-audit-log")).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect(page.getByTestId("perc-admin-shell")).toHaveCount(0);
  });

  test("Admin can export the filtered log as CSV (#8208)", async ({ page }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => {
      consoleErrors.push(String(err));
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    await loginAsAdmin(page);
    await openSecurityAuditLog(page);

    await expect(page.getByTestId("audit-export-csv")).toBeVisible();
    await expect(page.getByTestId("audit-export-json")).toBeVisible();

    await page.getByTestId("audit-filter-module").fill("AUTH");
    await page.getByTestId("audit-filter-apply").click();
    await expect(page.locator("[data-testid^='audit-log-row-']").first()).toBeVisible({
      timeout: 20_000,
    });

    const csvDownload = page.waitForEvent("download", { timeout: 30_000 });
    await page.getByTestId("audit-export-csv").click();
    const csv = await csvDownload;
    expect(csv.suggestedFilename()).toMatch(/\.csv$/i);
    const csvPath = await csv.path();
    expect(csvPath).toBeTruthy();
    const csvBody = fs.readFileSync(csvPath, "utf8").replace(/\r\n/g, "\n");
    const header = csvBody.split("\n")[0];
    expect(header).toContain("auditId");
    expect(header).toContain("eventType");
    // AUTH filter must carry into the export payload.
    expect(csvBody).toContain("AUTH");
    await expect(page.getByTestId("audit-export-error")).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
  });

  test("Admin can export the filtered log as JSON (#8208)", async ({ page }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => {
      consoleErrors.push(String(err));
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    await loginAsAdmin(page);
    await openSecurityAuditLog(page);

    await page.getByTestId("audit-filter-module").fill("AUTH");
    await page.getByTestId("audit-filter-apply").click();
    await expect(page.locator("[data-testid^='audit-log-row-']").first()).toBeVisible({
      timeout: 20_000,
    });

    const jsonDownload = page.waitForEvent("download", { timeout: 30_000 });
    await page.getByTestId("audit-export-json").click();
    const json = await jsonDownload;
    expect(json.suggestedFilename()).toMatch(/\.json$/i);
    const jsonPath = await json.path();
    expect(jsonPath).toBeTruthy();
    const parsed = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.length).toBeGreaterThan(0);
    for (const row of parsed) {
      expect(String(row.moduleCode || "")).toContain("AUTH");
    }
    await expect(page.getByTestId("audit-export-error")).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
  });
});
