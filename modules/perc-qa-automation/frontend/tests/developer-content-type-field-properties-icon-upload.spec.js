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
 * Developer Content Types: CD-05 full Workbench field properties & CD-11 binary icon upload (#8066 / #1690).
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogRowSelector } = require("./helpers/developer-catalog-selectors");

const ONE_BY_ONE_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

function developerContentTypesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "content-types",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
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
  expect(unexpectedConsole, `console error: ${unexpectedConsole.join(" | ")}`).toEqual([]);
}

async function openFirstContentTypeDetail(page) {
  await page.goto(developerContentTypesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({ timeout: 20_000 });
  const table = page.locator('[data-testid="developer-ct-table"]');
  await expect(table).toBeVisible({ timeout: 20_000 });
  const named = table.locator('[data-testid^="developer-ct-row-"]').filter({ hasText: /percPage/ });
  const targetRow =
    (await named.count()) > 0
      ? named.first()
      : page.locator(catalogRowSelector("developer-ct-row", 0));
  await expect(targetRow).toBeVisible();
  const openBtn = targetRow.locator('button[aria-label^="Open "]');
  if (await openBtn.count()) {
    await openBtn.click();
  } else {
    await targetRow.click();
  }
  await expect(page.locator('[data-testid="developer-ct-detail"]')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('[data-testid="developer-ct-lock-edit"]')).toBeEnabled({
    timeout: 30_000,
  });
}

test.describe("Developer Content Types CD-05 & CD-11 (#8066)", () => {
  test("edits CD-05 field properties and uploads CD-11 binary icon", async ({ page }) => {
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openFirstContentTypeDetail(page);

    // 1. Capture original icon strategy to restore at the end
    await page.locator('[data-testid="developer-ct-tab-properties"]').click();
    const origIconSource = await page
      .locator('[data-testid="developer-ct-icon-source"]')
      .inputValue();
    const origIconValue = await page
      .locator('[data-testid="developer-ct-icon-value"]')
      .inputValue();

    // 2. Lock for edit
    await page.locator('[data-testid="developer-ct-lock-edit"]').click();
    await expect(page.locator('[data-testid="developer-ct-icon-upload-input"]')).toBeEnabled({
      timeout: 15_000,
    });

    // 3. CD-11: Upload binary icon
    const uploadFileName = `qa-proof-8066-${Date.now()}.png`;
    await page.locator('[data-testid="developer-ct-icon-upload-input"]').setInputFiles({
      name: uploadFileName,
      mimeType: "image/png",
      buffer: ONE_BY_ONE_PNG,
    });
    const uploadBtn = page.locator('[data-testid="developer-ct-icon-upload-btn"]');
    await expect(uploadBtn).toBeEnabled();
    await uploadBtn.click();

    await expect(page.locator('[data-testid="developer-ct-icon-upload-notice"]')).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator('[data-testid="developer-ct-icon-source"]')).toHaveValue("specified");
    await expect(page.locator('[data-testid="developer-ct-icon-value"]')).toHaveValue(
      uploadFileName,
    );
    await expect(page.locator('[data-testid="developer-ct-icon-preview"]')).toBeVisible();
    // #8109: the preview must be a non-requesting badge, never a bare <img>
    // to an unserved static path (any browser request for it logs a console
    // 404). The surface console filter above deliberately ignores
    // "Failed to load resource", so assert the contract explicitly here.
    await expect(page.locator('img[data-testid="developer-ct-icon-preview"]')).toHaveCount(0);
    const previewTag = await page
      .locator('[data-testid="developer-ct-icon-preview"]')
      .evaluate((el) => el.tagName);
    expect(previewTag).not.toBe("IMG");

    await page.screenshot({ path: "test-results/live-proof-8066-ct-icon-upload.png" });

    // 4. CD-05: Edit field properties on Field config tab
    await page.locator('[data-testid="developer-ct-tab-fields"]').click();
    const localRow = page
      .locator('[data-testid="developer-ct-field-row"][data-field-origin="local"]')
      .first();
    await expect(localRow).toBeVisible({ timeout: 10_000 });
    const localFieldName = await localRow.getAttribute("data-field-name");

    await page.locator('[data-testid="developer-ct-tab-field-config"]').click();
    await page.locator('[data-testid="developer-ct-cp-field"]').selectOption(localFieldName);
    await expect(page.locator('[data-testid="developer-ct-field-properties"]')).toBeVisible();

    const mnemonicInput = page.locator('[data-testid="developer-ct-field-prop-mnemonic"]');
    const errorLabelInput = page.locator('[data-testid="developer-ct-field-prop-error-label"]');
    const origMnemonic = await mnemonicInput.inputValue();
    const origErrorLabel = await errorLabelInput.inputValue();

    await mnemonicInput.fill("Q");
    await errorLabelInput.fill("QA Error Label 8066");

    await page.locator('[data-testid="developer-ct-lock-save"]').click();
    await expect(page.locator('[data-testid="developer-ct-detail-notice"]')).toContainText(/saved/i, {
      timeout: 20_000,
    });

    // Reload and verify persistence
    await openFirstContentTypeDetail(page);
    await page.locator('[data-testid="developer-ct-tab-field-config"]').click();
    await page.locator('[data-testid="developer-ct-cp-field"]').selectOption(localFieldName);
    await expect(page.locator('[data-testid="developer-ct-field-prop-mnemonic"]')).toHaveValue("Q");
    await expect(page.locator('[data-testid="developer-ct-field-prop-error-label"]')).toHaveValue(
      "QA Error Label 8066",
    );

    // Restore original field properties & icon strategy
    await page.locator('[data-testid="developer-ct-lock-edit"]').click();
    await expect(mnemonicInput).toBeEnabled({ timeout: 15_000 });
    await mnemonicInput.fill(origMnemonic);
    await errorLabelInput.fill(origErrorLabel);
    await page.locator('[data-testid="developer-ct-tab-properties"]').click();
    await page.locator('[data-testid="developer-ct-icon-source"]').selectOption(origIconSource);
    if (origIconSource !== "none") {
      await page.locator('[data-testid="developer-ct-icon-value"]').fill(origIconValue);
    }
    await page.locator('[data-testid="developer-ct-lock-save"]').click();
    await expect(page.locator('[data-testid="developer-ct-detail-notice"]')).toContainText(/saved/i, {
      timeout: 20_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
