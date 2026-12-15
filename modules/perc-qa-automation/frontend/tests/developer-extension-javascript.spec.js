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
 * Developer Extensions JavaScript authoring (#8181 SY-01 / parent #1690).
 *
 * Handler selector (Java / JavaScript / custom) + dedicated scriptBody code
 * editor. Admin creates a JavaScript user extension with a script body (no
 * className), reopens it, edits the body, and deletes it. A missing script
 * body keeps Save disabled (server would 400).
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=…
 *     npm run test:surface -- --path tests/developer-extension-javascript.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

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

/** Java-identifier unique extension name. */
function uniqueExtensionName(prefix) {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/g, "").slice(-4);
  const b = Math.random().toString(36).replace(/[^a-z0-9]/g, "").slice(2, 6);
  const suffix = `${a}${b}`.slice(0, 8);
  return `${prefix}${suffix || "x"}`;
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

function createdRow(page, extName) {
  return page.locator(
    catalogOpenByExactName("developer-ex-open", "data-ex-name", extName),
  );
}

test.describe("Developer JavaScript extension authoring (#8181 / SY-01)", () => {
  test("handler selector swaps className for the scriptBody editor", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openExtensionsCatalog(page);

    await page.locator('[data-testid="developer-ex-new"]').click();
    await expect(page.locator('[data-testid="developer-ex-detail"]')).toBeVisible();
    await page
      .locator('[data-testid="developer-ex-name"]')
      .fill(uniqueExtensionName("qa8181"));
    // Java by default: details step shows className, no script editor.
    await page.locator('[data-testid="developer-ex-create-wizard-next"]').click();
    await expect(page.locator('[data-testid="developer-ex-classname"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-ex-scriptbody"]')).toHaveCount(0);
    // Back to step 0, switch to JavaScript: details step shows the script editor.
    await page.locator('[data-testid="developer-ex-create-wizard-prev"]').click();
    await page.locator('[data-testid="developer-ex-handler"]').selectOption("JavaScript");
    await page.locator('[data-testid="developer-ex-create-wizard-next"]').click();
    await expect(page.locator('[data-testid="developer-ex-scriptbody"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-ex-classname"]')).toHaveCount(0);
    // Back to step 0, custom handler: free-text name field, className back on step 1.
    await page.locator('[data-testid="developer-ex-create-wizard-prev"]').click();
    await page.locator('[data-testid="developer-ex-handler"]').selectOption("custom");
    await expect(
      page.locator('[data-testid="developer-ex-handler-custom"]'),
    ).toBeVisible();
    // An unnamed custom handler blocks Continue (no silent fallback to Java).
    await expect(
      page.locator('[data-testid="developer-ex-create-wizard-next"]'),
    ).toBeDisabled();
    await page.locator('[data-testid="developer-ex-handler-custom"]').fill("Oracle");
    await page.locator('[data-testid="developer-ex-create-wizard-next"]').click();
    await expect(page.locator('[data-testid="developer-ex-classname"]')).toBeVisible();

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Admin create → reopen → edit scriptBody → delete JavaScript extension", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openExtensionsCatalog(page);

    const extName = uniqueExtensionName("qa8181js");
    const scriptV1 = "return d.getHours();";
    const scriptV2 = "return d.getHours() + 1;";
    await page.locator('[data-testid="developer-ex-new"]').click();
    await expect(page.locator('[data-testid="developer-ex-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-ex-name"]').fill(extName);
    await page.locator('[data-testid="developer-ex-handler"]').selectOption("JavaScript");
    await page.locator('[data-testid="developer-ex-create-wizard-next"]').click();
    await page
      .locator('[data-testid="developer-ex-interfaces"]')
      .fill("com.percussion.extension.IPSUdfProcessor");
    // Save stays disabled until the script body is entered (server would 400).
    const saveBtn = page.locator('[data-testid="developer-ex-save"]');
    await expect(saveBtn).toBeDisabled();
    await page.locator('[data-testid="developer-ex-scriptbody"]').fill(scriptV1);
    await expect(saveBtn).toBeEnabled();
    await saveBtn.click();

    const notice = page.locator('[data-testid="developer-ex-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-ex-detail-error"]');
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
    }

    // Catalog round-trip, then reopen and verify the script body persisted.
    await page.locator('[data-testid="developer-ex-back"]').click();
    await expect(page.locator('[data-testid="developer-ex-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(createdRow(page, extName)).toBeVisible({ timeout: 20_000 });
    await createdRow(page, extName).click();
    await expect(page.locator('[data-testid="developer-ex-detail"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-ex-scriptbody"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="developer-ex-scriptbody"]')).toHaveValue(
      scriptV1,
    );

    // Edit the body through the lock toolbar and save.
    await page.locator('[data-testid="developer-ex-lock-edit"]').click();
    await page.locator('[data-testid="developer-ex-scriptbody"]').fill(scriptV2);
    await page.locator('[data-testid="developer-ex-lock-save"]').click();
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Save failed: ${(await saveError.innerText()).trim()}`);
    }
    await expect(page.locator('[data-testid="developer-ex-scriptbody"]')).toHaveValue(
      scriptV2,
    );

    await page.locator('[data-testid="developer-ex-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-ex-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    const listNotice = page.locator('[data-testid="developer-ex-list-notice"]');
    await expect(listNotice).toBeVisible({ timeout: 20_000 });
    await expect(listNotice).toContainText(/deleted/i);
    await expect(createdRow(page, extName)).toHaveCount(0);

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
