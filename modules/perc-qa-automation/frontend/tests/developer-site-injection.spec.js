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
 * Developer site HTML injection / jQuery / protocol & default-document edit parity (#9407 / parent #1690).
 *
 * Surface-filtered QA:
 *   npm run test:surface -- --path tests/developer-site-injection.spec.js
 */

const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function developerSitesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "sites",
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

async function openFirstSite(page) {
  const row = page.locator('[data-testid^="developer-site-row-"]').first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  const open = row.locator('[data-testid="developer-site-open"]');
  const siteName = ((await open.getAttribute("aria-label")) || "")
    .replace(/^Open\s+/, "")
    .trim();
  expect(siteName.length).toBeGreaterThan(0);
  await open.click();
  await expect(page.locator('[data-testid="developer-site-detail"]')).toBeVisible({
    timeout: 20_000,
  });
  return siteName;
}

async function reopenSite(page, siteName) {
  await page.goto(developerSitesUrl(), { waitUntil: "networkidle" });
  const again = page
    .locator('[data-testid="developer-site-open"]')
    .filter({ hasText: siteName })
    .first();
  await expect(again).toBeVisible({ timeout: 20_000 });
  await again.click();
  await expect(page.locator('[data-testid="developer-site-detail"]')).toBeVisible({
    timeout: 20_000,
  });
}

test.describe("Developer site injection parity (#9407)", () => {
  test("Admin can edit protocol, default document, jQuery override and after-body content, then restore", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const guards = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await page.goto(developerSitesUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="tab-developer-sites"]')).toBeVisible({
      timeout: 20_000,
    });
    const siteName = await openFirstSite(page);

    const protocolInput = page.locator('[data-testid="developer-site-protocol-input"]');
    const defaultDocInput = page.locator(
      '[data-testid="developer-site-default-document-input"]',
    );
    const jqueryUiBox = page.locator('[data-testid="developer-site-override-jquery-ui"]');
    const afterBodyInput = page.locator(
      '[data-testid="developer-site-after-body-open-input"]',
    );

    const originalProtocol = (await protocolInput.inputValue()).trim().toLowerCase();
    const originalDoc = (await defaultDocInput.inputValue()).trim();
    const originalJqueryUi = await jqueryUiBox.isChecked();
    const originalAfterBody = await afterBodyInput.inputValue();

    // Lock-gated: read-only until Edit.
    await expect(protocolInput).toBeDisabled();
    await expect(jqueryUiBox).toBeDisabled();
    await page.locator('[data-testid="developer-site-lock-edit"]').click();
    await expect(protocolInput).toBeEnabled();
    await expect(afterBodyInput).toBeEnabled();

    const flippedProtocol = originalProtocol === "http" ? "https" : "http";
    const flippedDoc = originalDoc === "home.html" ? "index.html" : "home.html";
    await protocolInput.fill(flippedProtocol);
    await defaultDocInput.fill(flippedDoc);
    if (originalJqueryUi) {
      await jqueryUiBox.uncheck();
    } else {
      await jqueryUiBox.check();
    }
    await afterBodyInput.fill("<!-- perc9407 -->");

    await page.locator('[data-testid="developer-site-lock-save"]').click();
    await expect(page.locator('[data-testid="developer-site-save-notice"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(protocolInput).toHaveValue(flippedProtocol);
    await expect(defaultDocInput).toHaveValue(flippedDoc);
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9407-site-injection.png",
      ),
    });

    // Reopen from the catalog to prove GET persistence of every edited field.
    await reopenSite(page, siteName);
    await expect(protocolInput).toHaveValue(flippedProtocol);
    await expect(defaultDocInput).toHaveValue(flippedDoc);
    if (originalJqueryUi) {
      await expect(jqueryUiBox).not.toBeChecked();
    } else {
      await expect(jqueryUiBox).toBeChecked();
    }
    await expect(afterBodyInput).toHaveValue("<!-- perc9407 -->");

    // Restore the site exactly as found.
    await page.locator('[data-testid="developer-site-lock-edit"]').click();
    await protocolInput.fill(originalProtocol || "https");
    await defaultDocInput.fill(originalDoc || "index.html");
    if (originalJqueryUi) {
      await jqueryUiBox.check();
    } else {
      await jqueryUiBox.uncheck();
    }
    await afterBodyInput.fill(originalAfterBody);
    await page.locator('[data-testid="developer-site-lock-save"]').click();
    await expect(page.locator('[data-testid="developer-site-save-notice"]')).toBeVisible({
      timeout: 20_000,
    });
    guards.assertClean();
  });

  test("Invalid protocol is blocked client-side and Cancel restores it", async ({ page }) => {
    test.setTimeout(240_000);
    const guards = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await page.goto(developerSitesUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="tab-developer-sites"]')).toBeVisible({
      timeout: 20_000,
    });
    await openFirstSite(page);

    const protocolInput = page.locator('[data-testid="developer-site-protocol-input"]');
    const originalProtocol = (await protocolInput.inputValue()).trim();
    await page.locator('[data-testid="developer-site-lock-edit"]').click();
    await protocolInput.fill("ftp");
    await expect(page.locator('[data-testid="developer-site-protocol-error"]')).toBeVisible();
    await page.locator('[data-testid="developer-site-lock-save"]').click();
    await expect(page.locator('[data-testid="developer-site-save-error"]')).toBeVisible();
    await expect(protocolInput).toHaveValue("ftp");

    await page.locator('[data-testid="developer-site-lock-cancel"]').click();
    await expect(protocolInput).toHaveValue(originalProtocol);
    guards.assertClean();
  });
});
