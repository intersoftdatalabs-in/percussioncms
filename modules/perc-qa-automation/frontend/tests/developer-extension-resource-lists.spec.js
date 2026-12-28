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
 * Developer Extensions UI parity for resourceLocations, suppliedResources,
 * requiredApplications, and restoreRequestParamsOnError (#9408 / parent #1690).
 *
 * Uses disposable, test-owned user extensions (created and deleted by the spec,
 * with cleanup-protected delete in finally) so no shared extension is mutated.
 *
 * Surface-filtered QA:
 * <pre>
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=…
 *     npm run test:surface -- --path tests/developer-extension-resource-lists.spec.js
 * </pre>
 */

const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { confirmDeveloperCatalogDelete } = require("./helpers/developer-catalog-confirm");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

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

async function createDisposableExtension(page, extName, opts = {}) {
  await page.locator('[data-testid="developer-ex-new"]').click();
  await expect(page.locator('[data-testid="developer-ex-detail"]')).toBeVisible();
  await page.locator('[data-testid="developer-ex-name"]').fill(extName);
  await page.locator('[data-testid="developer-ex-create-wizard-next"]').click();
  await page
    .locator('[data-testid="developer-ex-interfaces"]')
    .fill("com.percussion.extension.IPSUdfProcessor");
  await page
    .locator('[data-testid="developer-ex-classname"]')
    .fill("com.percussion.generic.PSAdd");
  if (opts.resourceLocation) {
    await page.locator('[data-testid="developer-ex-resourceloc-add"]').click();
    await page
      .locator('[data-testid="developer-ex-resourceloc-input-0"]')
      .fill(opts.resourceLocation);
  }
  if (opts.suppliedResource) {
    await page.locator('[data-testid="developer-ex-supplied-add"]').click();
    await page
      .locator('[data-testid="developer-ex-supplied-input-0"]')
      .fill(opts.suppliedResource);
  }
  if (opts.requiredApplication) {
    await page.locator('[data-testid="developer-ex-reqapp-add"]').click();
    await page
      .locator('[data-testid="developer-ex-reqapp-input-0"]')
      .fill(opts.requiredApplication);
  }
  if (opts.restoreOnError) {
    await page.locator('[data-testid="developer-ex-restore-on-error"]').check();
  }
  await page.locator('[data-testid="developer-ex-save"]').click();
  const notice = page.locator('[data-testid="developer-ex-editor-notice"]');
  const saveError = page.locator('[data-testid="developer-ex-detail-error"]');
  await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
  if (await saveError.isVisible()) {
    throw new Error(
      `Create failed: ${(await saveError.innerText()).trim()}`,
    );
  }
  await page.locator('[data-testid="developer-ex-back"]').click();
  await expect(page.locator('[data-testid="developer-ex-panel"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(createdRow(page, extName)).toBeVisible({ timeout: 20_000 });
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
  // Always return to the catalog first — cleanup runs from the detail panel
  // after a failed assertion as well as from the list.
  await openExtensionsCatalog(page);
  await openExtensionDetail(page, extName);
  await page.locator('[data-testid="developer-ex-delete"]').click();
  await confirmDeveloperCatalogDelete(page);
  await expect(page.locator('[data-testid="developer-ex-panel"]')).toBeVisible({
    timeout: 20_000,
  });
}

test.describe("Developer extension resource lists parity (#9408)", () => {
  test("Admin creates, reads back, edits, clears and deletes with resource lists and restore-on-error", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const guards = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openExtensionsCatalog(page);

    const extName = uniqueExtensionName("qa9408");
    await createDisposableExtension(page, extName, {
      resourceLocation: "https://example.com/res-loc.html",
      suppliedResource: "https://example.com/supplied.js",
      requiredApplication: "Java/global/percussion/generic/sys_ToUpperCase",
      restoreOnError: true,
    });

    try {
      const detailJson = await openExtensionDetail(page, extName);
      const raw = JSON.stringify(detailJson);
      expect(raw, `GET detail missing resource fields: ${raw.slice(0, 1200)}`).toMatch(
        /resourceLocations/i,
      );
      expect(raw).toMatch(/suppliedResources/i);
      expect(raw).toMatch(/requiredApplications/i);

      const restoreBox = page.locator('[data-testid="developer-ex-restore-on-error"]');
      const resLocInput = page.locator('[data-testid="developer-ex-resourceloc-input-0"]');
      const suppliedInput = page.locator('[data-testid="developer-ex-supplied-input-0"]');
      const reqAppInput = page.locator('[data-testid="developer-ex-reqapp-input-0"]');
      await expect(restoreBox).toBeChecked();
      await expect(resLocInput).toHaveValue("https://example.com/res-loc.html");
      await expect(suppliedInput).toHaveValue("https://example.com/supplied.js");
      await expect(reqAppInput).toHaveValue(
        "Java/global/percussion/generic/sys_ToUpperCase",
      );

      // Lock-gated: fields are disabled until Edit.
      await expect(restoreBox).toBeDisabled();
      await expect(resLocInput).toBeDisabled();
      await expect(page.locator('[data-testid="developer-ex-resourceloc-add"]')).toBeDisabled();
      await page.locator('[data-testid="developer-ex-lock-edit"]').click();
      await expect(restoreBox).toBeEnabled();
      await expect(resLocInput).toBeEnabled();

      // Edit: add a second resource location, remove supplied resource, toggle restore off.
      await page.locator('[data-testid="developer-ex-resourceloc-add"]').click();
      await page
        .locator('[data-testid="developer-ex-resourceloc-input-1"]')
        .fill("https://example.com/res-loc-2.html");
      await page.locator('[data-testid="developer-ex-supplied-remove-0"]').click();
      await expect(page.locator('[data-testid="developer-ex-supplied-row-0"]')).toHaveCount(0);
      await restoreBox.uncheck();
      await page.locator('[data-testid="developer-ex-lock-save"]').click();
      const notice = page.locator('[data-testid="developer-ex-editor-notice"]');
      const saveError = page.locator('[data-testid="developer-ex-detail-error"]');
      await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
      if (await saveError.isVisible()) {
        throw new Error(`Save failed: ${(await saveError.innerText()).trim()}`);
      }
      await page.screenshot({
        path: path.join(
          __dirname,
          "..",
          "test-results",
          "live-proof-9408-extension-fields.png",
        ),
      });

      // Reopen from the catalog to prove GET persistence of every edited field.
      await page.locator('[data-testid="developer-ex-back"]').click();
      await expect(page.locator('[data-testid="developer-ex-panel"]')).toBeVisible({
        timeout: 20_000,
      });
      await openExtensionDetail(page, extName);
      await expect(restoreBox).not.toBeChecked();
      await expect(page.locator('[data-testid="developer-ex-resourceloc-input-0"]')).toHaveValue(
        "https://example.com/res-loc.html",
      );
      await expect(page.locator('[data-testid="developer-ex-resourceloc-input-1"]')).toHaveValue(
        "https://example.com/res-loc-2.html",
      );
      await expect(page.locator('[data-testid="developer-ex-supplied-row-0"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="developer-ex-reqapp-input-0"]')).toHaveValue(
        "Java/global/percussion/generic/sys_ToUpperCase",
      );
    } finally {
      await deleteDisposableExtension(page, extName);
    }
    guards.assertClean();
  });

  test("Invalid entries are blocked client-side and Cancel restores the list state", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const guards = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openExtensionsCatalog(page);

    const extName = uniqueExtensionName("qa9408b");
    await createDisposableExtension(page, extName, {
      resourceLocation: "https://example.com/keep.html",
    });
    try {
      await openExtensionDetail(page, extName);
      await page.locator('[data-testid="developer-ex-lock-edit"]').click();
      await page.locator('[data-testid="developer-ex-resourceloc-add"]').click();
      await page
        .locator('[data-testid="developer-ex-resourceloc-input-1"]')
        .fill("not a url");
      await expect(page.locator('[data-testid="developer-ex-resourceloc-error"]')).toBeVisible();
      await expect(page.locator('[data-testid="developer-ex-lock-save"]')).toBeDisabled();

      await page.locator('[data-testid="developer-ex-reqapp-add"]').click();
      await page
        .locator('[data-testid="developer-ex-reqapp-input-0"]')
        .fill("not-a-reference");
      await expect(page.locator('[data-testid="developer-ex-reqapp-error"]')).toBeVisible();
      await expect(page.locator('[data-testid="developer-ex-lock-save"]')).toBeDisabled();

      await page.locator('[data-testid="developer-ex-lock-cancel"]').click();
      await expect(page.locator('[data-testid="developer-ex-resourceloc-error"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="developer-ex-reqapp-error"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="developer-ex-resourceloc-row-0"]')).toHaveCount(1);
      await expect(page.locator('[data-testid="developer-ex-resourceloc-input-0"]')).toHaveValue(
        "https://example.com/keep.html",
      );
      await expect(page.locator('[data-testid="developer-ex-reqapp-row-0"]')).toHaveCount(0);
    } finally {
      await deleteDisposableExtension(page, extName);
    }
    guards.assertClean();
  });
});
