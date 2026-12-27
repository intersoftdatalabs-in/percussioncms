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
 * Admin SCIM Provisioning panel (#9124, parent #8977): the panel renders on the SSO tab,
 * displays the SCIM base URL, generates a one-time bearer token, rotates it (new value), and
 * revokes it again (self-cleaning: ends disabled with no token configured).
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/admin-scim-provisioning.spec.js
 *   npm run test:surface -- --tag scim-provisioning
 *
 * @tag scim-provisioning
 * @tag admin
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function ssoTabUrl() {
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=sso&_=${Date.now()}`;
}

async function openSsoTab(page) {
  await page.goto(ssoTabUrl(), { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("perc-spa-app")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("perc-admin-shell")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("perc-scim-section")).toBeVisible({
    timeout: 30_000,
  });
}

test.describe("Admin SCIM Provisioning (#9124)", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test.afterEach(async ({ page }) => {
    // Self-clean if a failed assertion left a token configured or provisioning enabled.
    // Best-effort (the test result already carries the real failure).
    await page
      .goto(ssoTabUrl(), { waitUntil: "domcontentloaded" })
      .catch((err) => {
        console.warn(`scim cleanup navigation failed: ${err.message}`);
      });
    const revoke = page.getByTestId("scim-revoke-token");
    if (await revoke.isVisible().catch(() => false)) {
      await revoke.click();
      await page
        .getByTestId("scim-revoke-confirm")
        .click()
        .catch((err) => console.warn(`scim cleanup revoke failed: ${err.message}`));
    }
    const enabled = page.getByTestId("scim-enabled");
    if (
      (await enabled.isVisible().catch(() => false)) &&
      (await enabled.isChecked().catch(() => false))
    ) {
      await enabled.uncheck();
      await page
        .getByTestId("scim-save-enabled")
        .click()
        .catch((err) => console.warn(`scim cleanup disable failed: ${err.message}`));
    }
  });

  test("displays base URL, generates and rotates a one-time token, then revokes it", async ({
    page,
  }) => {
    await openSsoTab(page);

    const baseUrl = page.getByTestId("scim-base-url");
    await expect(baseUrl).toBeVisible();
    expect(await baseUrl.textContent()).toMatch(/\/services\/scim\/v2$/);

    // RFC 7644 discovery endpoint URLs are displayed alongside the SCIM base URL (#9194).
    await expect(page.getByTestId("scim-discovery-endpoints")).toBeVisible();
    expect(
      await page.getByTestId("scim-discovery-service-provider-config").textContent(),
    ).toMatch(/\/services\/scim\/v2\/ServiceProviderConfig$/);
    expect(await page.getByTestId("scim-discovery-resource-types").textContent()).toMatch(
      /\/services\/scim\/v2\/ResourceTypes$/,
    );
    expect(await page.getByTestId("scim-discovery-schemas").textContent()).toMatch(
      /\/services\/scim\/v2\/Schemas$/,
    );

    // Generate: plaintext shown exactly once in the fresh-token field.
    await page.getByTestId("scim-generate-token").click();
    const freshValue = page.getByTestId("scim-fresh-token-value");
    await expect(freshValue).toBeVisible({ timeout: 15_000 });
    const firstToken = await freshValue.inputValue();
    expect(firstToken.length).toBeGreaterThan(20);
    await expect(page.getByTestId("scim-token-status")).toContainText("Configured");

    // Rotate with expiry + overlap grace (#9239): a different plaintext is issued, the new
    // token carries an expiry, and the previous token stays valid for the grace window.
    await page.getByTestId("scim-expires-in-days").fill("30");
    await page.getByTestId("scim-overlap-minutes").fill("60");
    await page.getByTestId("scim-generate-token").click();
    await expect
      .poll(async () => page.getByTestId("scim-fresh-token-value").inputValue(), {
        timeout: 15_000,
      })
      .not.toBe(firstToken);
    await expect(page.getByTestId("scim-token-expires")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("scim-previous-token-valid-until")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("scim-previous-token-valid-until")).toContainText(
      "minutes remaining",
    );
    // C5 live proof (#9239): expiry + overlap countdown visible on the passing run.
    await page.getByTestId("scim-previous-token-valid-until").scrollIntoViewIfNeeded();
    await page.screenshot({
      path: "test-results/live-proof-9239-admin-scim-provisioning.png",
    });

    // Revoke-previous ends the grace window early; the current token stays configured.
    await page.getByTestId("scim-revoke-previous-token").click();
    await expect(page.getByTestId("scim-revoke-previous-prompt")).toBeVisible();
    await page.getByTestId("scim-revoke-previous-confirm").click();
    await expect(page.getByTestId("scim-previous-token-valid-until")).toBeHidden({
      timeout: 15_000,
    });
    await expect(page.getByTestId("scim-token-status")).toContainText("Configured");

    // Revoke with confirmation: status returns to not configured.
    await page.getByTestId("scim-revoke-token").click();
    await expect(page.getByTestId("scim-revoke-prompt")).toBeVisible();
    await page.getByTestId("scim-revoke-confirm").click();
    await expect(page.getByTestId("scim-token-status")).toContainText("Not configured", {
      timeout: 15_000,
    });
  });

  test("enable toggle saves and reports the saved notice", async ({ page }) => {
    await openSsoTab(page);

    // Wait for the config load to settle: toggling before it resolves lets the load
    // reset the draft, leaving Save permanently disabled (observed flake, #9124).
    await expect(page.getByTestId("scim-token-status")).toBeVisible({
      timeout: 15_000,
    });
    const enabled = page.getByTestId("scim-enabled");
    const wasChecked = await enabled.isChecked();
    await enabled.click();
    await page.getByTestId("scim-save-enabled").click();
    await expect(page.getByTestId("scim-notice")).toBeVisible({ timeout: 15_000 });

    // Restore the original state for the shared QA cell.
    await enabled.click();
    await page.getByTestId("scim-save-enabled").click();
    await expect(page.getByTestId("scim-notice")).toBeVisible({ timeout: 15_000 });
    expect(await enabled.isChecked()).toBe(wasChecked);
  });
});
