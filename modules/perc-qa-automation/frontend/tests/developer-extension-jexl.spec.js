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
 * Developer Extensions jexlExtension read-only parity (#9806 / parent #1690).
 *
 * The detail panel shows the derived, read-only `JEXL Extension` status:
 * in the General metadata grid (loaded server flag / interfaces) and as a
 * live preview under the interfaces editor that follows
 * `com.percussion.extension.IPSJexlExpression` while editing. The persisted
 * test uses a disposable user extension (created and deleted by the spec,
 * with cleanup-protected delete in finally) so no shared extension is
 * mutated. The class implements `IPSJexlExpression`, matching the
 * registered interface.
 *
 * Surface-filtered QA:
 * <pre>
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=…
 *     npm run test:surface -- --path tests/developer-extension-jexl.spec.js
 * </pre>
 */

const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { confirmDeveloperCatalogDelete } = require("./helpers/developer-catalog-confirm");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

const JEXL_INTERFACE = "com.percussion.extension.IPSJexlExpression";
const UDF_INTERFACE = "com.percussion.extension.IPSUdfProcessor";
const JEXL_CLASS = "com.percussion.taxonomy.TaxonomyJexl";

function developerExtensionsUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "extensions",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function uniqueExtensionName(prefix) {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/g, "").slice(-4);
  const b = Math.random().toString(36).replace(/[^a-z0-9]/g, "").slice(2, 6);
  const suffix = `${a}${b}`.slice(0, 8);
  return `${prefix}${suffix || "x"}`;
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
      expect(
        unexpectedConsole,
        `console error: ${unexpectedConsole.join(" | ")}`,
      ).toEqual([]);
    },
  };
}

async function openExtensionsCatalog(page) {
  await page.goto(developerExtensionsUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-ex-panel"]');
  const empty = page.locator('[data-testid="developer-ex-empty"]');
  const listError = page.locator('[data-testid="developer-ex-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer extensions catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  await expect(page.locator('[data-testid="developer-ex-new"]')).toBeVisible();
}

function createdRow(page, extName) {
  return page.locator(
    catalogOpenByExactName("developer-ex-open", "data-ex-name", extName),
  );
}

async function openExtensionDetail(page, extName) {
  const [detailResp] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes("/extensions/catalog/item") && r.ok(),
      { timeout: 20_000 },
    ),
    createdRow(page, extName).click(),
  ]);
  await expect(page.locator('[data-testid="developer-ex-detail"]')).toBeVisible();
  await expect(page.locator('[data-testid="developer-ex-detail-loading"]')).toHaveCount(0, {
    timeout: 20_000,
  });
  return detailResp.json();
}

async function deleteDisposableExtension(page, extName) {
  await openExtensionsCatalog(page);
  await openExtensionDetail(page, extName);
  await page.locator('[data-testid="developer-ex-delete"]').click();
  await confirmDeveloperCatalogDelete(page);
  await expect(page.locator('[data-testid="developer-ex-panel"]')).toBeVisible({
    timeout: 20_000,
  });
}

test.describe("Developer extension JEXL read-only parity (#9806)", () => {
  test("create wizard live preview follows IPSJexlExpression in the interfaces editor", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const guards = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openExtensionsCatalog(page);

    await page.locator('[data-testid="developer-ex-new"]').click();
    await expect(page.locator('[data-testid="developer-ex-detail"]')).toBeVisible();
    await page
      .locator('[data-testid="developer-ex-name"]')
      .fill(uniqueExtensionName("qa9806live"));
    await page.locator('[data-testid="developer-ex-create-wizard-next"]').click();
    await expect(page.locator('[data-testid="developer-ex-interfaces"]')).toBeVisible();

    const badge = page.locator('[data-testid="developer-ex-jexl-badge"]');
    await page
      .locator('[data-testid="developer-ex-interfaces"]')
      .fill(UDF_INTERFACE);
    await expect(badge).toHaveCount(0);

    await page
      .locator('[data-testid="developer-ex-interfaces"]')
      .fill(`${UDF_INTERFACE}\n${JEXL_INTERFACE}`);
    await expect(badge).toBeVisible({ timeout: 10_000 });
    await expect(badge).toContainText("JEXL Extension");
    await expect(page.locator('[data-testid="developer-ex-jexl-hint"]')).toBeVisible();

    await page.locator('[data-testid="developer-ex-interfaces"]').fill(UDF_INTERFACE);
    await expect(badge).toHaveCount(0);

    // Leave create mode without saving; nothing was registered.
    await page.locator('[data-testid="developer-ex-back"]').click();
    await expect(page.locator('[data-testid="developer-ex-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    guards.assertClean();
  });

  test("persisted JEXL extension shows catalog flag and detail metadata badge, then deletes", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const guards = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openExtensionsCatalog(page);

    const extName = uniqueExtensionName("qa9806");
    let created = false;
    try {
      await page.locator('[data-testid="developer-ex-new"]').click();
      await expect(page.locator('[data-testid="developer-ex-detail"]')).toBeVisible();
      await page.locator('[data-testid="developer-ex-name"]').fill(extName);
      await page.locator('[data-testid="developer-ex-create-wizard-next"]').click();
      await page.locator('[data-testid="developer-ex-interfaces"]').fill(JEXL_INTERFACE);
      await expect(page.locator('[data-testid="developer-ex-jexl-badge"]')).toBeVisible({
        timeout: 10_000,
      });
      await page.locator('[data-testid="developer-ex-classname"]').fill(JEXL_CLASS);
      await page.locator('[data-testid="developer-ex-save"]').click();
      const notice = page.locator('[data-testid="developer-ex-editor-notice"]');
      const saveError = page.locator('[data-testid="developer-ex-detail-error"]');
      await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
      if (await saveError.isVisible()) {
        throw new Error(
          `Create failed: ${(await saveError.innerText()).trim()}`,
        );
      }
      created = true;

      await page.locator('[data-testid="developer-ex-back"]').click();
      await expect(page.locator('[data-testid="developer-ex-panel"]')).toBeVisible({
        timeout: 20_000,
      });
      const row = page
        .locator('[data-testid="developer-ex-table"] tr', { hasText: extName })
        .first();
      await expect(row).toBeVisible({ timeout: 20_000 });
      await expect(row).toContainText("JEXL");

      const detailJson = await openExtensionDetail(page, extName);
      const raw = JSON.stringify(detailJson);
      expect(raw, `GET detail missing derived flag: ${raw.slice(0, 1200)}`).toMatch(
        /"jexlExtension"\s*:\s*true/,
      );

      const value = page.locator('[data-testid="developer-ex-jexl-value"]');
      await expect(value).toHaveAttribute("data-jexl-extension", "true");
      await expect(page.locator('[data-testid="developer-ex-jexl-metadata-badge"]')).toContainText(
        "JEXL Extension",
      );
      await expect(page.locator('[data-testid="developer-ex-interfaces"]')).toHaveValue(
        new RegExp(JEXL_INTERFACE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
      );
      await page.screenshot({
        path: path.join(
          __dirname,
          "..",
          "test-results",
          "live-proof-9806-extension-jexl.png",
        ),
      });
    } finally {
      if (created) {
        await deleteDisposableExtension(page, extName);
      }
    }
    guards.assertClean();
  });
});
