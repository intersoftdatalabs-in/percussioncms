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
 * Both tests run against a disposable test-owned site (created via the wizard and
 * deleted in cleanup) so a failed assertion can never leave a pre-existing shared
 * site's publishing settings modified.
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

function disposableSiteName() {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  return `Perc9407Site${stamp}`.slice(0, 50);
}

/** Create a throwaway site via the New-site wizard; lands on its detail panel. */
async function createDisposableSite(page) {
  const name = disposableSiteName();
  await page.locator('[data-testid="developer-site-new"]').click();
  await expect(page.locator('[data-testid="developer-site-create"]')).toBeVisible();
  await page.locator('[data-testid="developer-site-create-name"]').fill(name);
  await page.locator('[data-testid="developer-site-create-wizard-next"]').click();
  await page
    .locator('[data-testid="developer-site-create-description"]')
    .fill("Disposable #9407 injection parity site");
  await page.locator('[data-testid="developer-site-create-save"]').click();
  await expect(page.locator('[data-testid="developer-site-detail"]')).toBeVisible({
    timeout: 20_000,
  });
  return name;
}

async function openSiteByName(page, siteName) {
  await page.goto(developerSitesUrl(), { waitUntil: "networkidle" });
  const open = page
    .locator('[data-testid="developer-site-open"]')
    .filter({ hasText: siteName })
    .first();
  await expect(open).toBeVisible({ timeout: 20_000 });
  await open.click();
  await expect(page.locator('[data-testid="developer-site-detail"]')).toBeVisible({
    timeout: 20_000,
  });
}

/** Delete the disposable site via the detail Delete action + confirm dialog. */
async function deleteDisposableSite(page, siteName) {
  await openSiteByName(page, siteName);
  await page.locator('[data-testid="developer-site-delete"]').click();
  await page.locator('[data-testid="developer-catalog-confirm-submit"]').click();
  await expect(page.locator('[data-testid="developer-site-detail"]')).toHaveCount(0, {
    timeout: 20_000,
  });
}

test.describe("Developer site injection parity (#9407)", () => {
  test("Admin can edit protocol, default document, jQuery override and after-body content on a disposable site", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const guards = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await page.goto(developerSitesUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="tab-developer-sites"]')).toBeVisible({
      timeout: 20_000,
    });
    const siteName = await createDisposableSite(page);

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
    expect(originalProtocol).toMatch(/^(http|https)$/);
    expect(originalDoc.length).toBeGreaterThan(0);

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

    // Enter the cleanup-protected scope BEFORE the mutating Save: whenever the
    // write may have occurred, the site is restored and then deleted.
    let mutated = true;
    try {
      try {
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
        await openSiteByName(page, siteName);
        await expect(protocolInput).toHaveValue(flippedProtocol);
        await expect(defaultDocInput).toHaveValue(flippedDoc);
        if (originalJqueryUi) {
          await expect(jqueryUiBox).not.toBeChecked();
        } else {
          await expect(jqueryUiBox).toBeChecked();
        }
        await expect(afterBodyInput).toHaveValue("<!-- perc9407 -->");
      } finally {
        if (mutated) {
          await openSiteByName(page, siteName);
          await page.locator('[data-testid="developer-site-lock-edit"]').click();
          await protocolInput.fill(originalProtocol);
          await defaultDocInput.fill(originalDoc);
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
          mutated = false;
        }
      }
    } finally {
      await deleteDisposableSite(page, siteName);
    }
    guards.assertClean();
  });

  test("Invalid protocol is blocked client-side and Cancel restores it (disposable site)", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const guards = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await page.goto(developerSitesUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="tab-developer-sites"]')).toBeVisible({
      timeout: 20_000,
    });
    const siteName = await createDisposableSite(page);
    try {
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
    } finally {
      await deleteDisposableSite(page, siteName);
    }
    guards.assertClean();
  });
});
