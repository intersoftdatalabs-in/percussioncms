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
 * Admin SCIM Provisioning panel (#9124, #9366, #9660, parent #8977): the panel renders on the SSO
 * tab, displays the SCIM base URL and discovery endpoints, creates a named scoped token
 * (plaintext shown once), lists it in the token table (name, scopes, created, expires, last
 * used), enforces the token's scope live over the SCIM endpoints, tracks last-used, and revokes
 * the named token independently (self-cleaning). The deactivated-users registry (#9660) lists
 * SCIM-deprovisioned user names and clears an entry only after an in-app confirmation so the user
 * reports active in SCIM again.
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

const TOKEN_PREFIX = "playwright-9366-";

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

async function revokeTokenRows(page, namePrefix) {
  const rows = page.locator("tbody tr", { hasText: namePrefix });
  let remaining = await rows.count();
  while (remaining > 0) {
    const row = page.locator("tbody tr", { hasText: namePrefix }).first();
    await row.locator('[data-testid^="scim-revoke-token-"]').click();
    await row.locator('[data-testid^="scim-revoke-confirm-"]').click();
    await expect(page.locator("tbody tr", { hasText: namePrefix })).toHaveCount(
      remaining - 1,
      { timeout: 15_000 },
    );
    remaining -= 1;
  }
}

test.describe("Admin SCIM Provisioning (#9124, #9366)", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test.afterEach(async ({ page }) => {
    // Self-clean if a failed assertion left named test tokens or provisioning enabled.
    // Best-effort (the test result already carries the real failure).
    await page
      .goto(ssoTabUrl(), { waitUntil: "domcontentloaded" })
      .catch((err) => {
        console.warn(`scim cleanup navigation failed: ${err.message}`);
      });
    await expect(page.getByTestId("scim-token-status"))
      .toBeVisible({ timeout: 15_000 })
      .catch(() => {});
    await revokeTokenRows(page, TOKEN_PREFIX).catch((err) =>
      console.warn(`scim cleanup revoke failed: ${err.message}`),
    );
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

  test("creates a named scoped token, enforces its scope live, tracks last-used, and revokes it", async ({
    page,
    request,
  }) => {
    const tokenName = `${TOKEN_PREFIX}${Date.now()}`;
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

    // Wait for config load to settle before editing the form.
    await expect(page.getByTestId("scim-token-status")).toBeVisible({ timeout: 15_000 });

    // Create a read-only token with an expiry: plaintext shown exactly once.
    await page.getByTestId("scim-token-name").fill(tokenName);
    await page.getByTestId("scim-scope-users-read").check();
    await page.getByTestId("scim-expires-in-days").fill("30");
    await page.getByTestId("scim-generate-token").click();

    const freshValue = page.getByTestId("scim-fresh-token-value");
    await expect(freshValue).toBeVisible({ timeout: 15_000 });
    const readToken = await freshValue.inputValue();
    expect(readToken.length).toBeGreaterThan(20);

    const row = page.locator("tbody tr", { hasText: tokenName });
    await expect(row).toBeVisible({ timeout: 15_000 });
    await expect(row).toContainText("users:read");
    await expect(row.locator('[data-testid^="scim-token-expires-"]')).not.toContainText(
      "Never",
    );
    await expect(row.locator('[data-testid^="scim-token-last-used-"]')).toContainText(
      "Never",
    );
    expect(await page.getByTestId("scim-token-table").textContent()).not.toContain(readToken);

    // Enable provisioning so the token authenticates against the live SCIM endpoints.
    const enabled = page.getByTestId("scim-enabled");
    if (!(await enabled.isChecked())) {
      await enabled.check();
      await page.getByTestId("scim-save-enabled").click();
      await expect(page.getByTestId("scim-notice")).toBeVisible({ timeout: 15_000 });
    }

    const origin = BASE_URL.replace(/\/+$/, "");
    const usersUrl = `${origin}/Rhythmyx/services/scim/v2/Users`;

    // Scope enforcement live proof: users:read token may list users, but writing is 403.
    const readResp = await request.get(usersUrl, {
      headers: { Authorization: `Bearer ${readToken}` },
    });
    expect(readResp.status()).toBe(200);
    const deniedResp = await request.post(usersUrl, {
      headers: { Authorization: `Bearer ${readToken}` },
      data: { userName: "should-not-create-9366", active: true },
    });
    expect(deniedResp.status()).toBe(403);
    const deniedBody = await deniedResp.json();
    expect(deniedBody.schemas).toContain("urn:ietf:params:scim:schemas:core:2.0:Error");
    // Invalid/unknown token is 401.
    const unauthResp = await request.get(usersUrl, {
      headers: { Authorization: "Bearer not-a-real-token-9366" },
    });
    expect(unauthResp.status()).toBe(401);

    // Last-used tracking is persisted and visible after reload.
    await openSsoTab(page);
    const reloadedRow = page.locator("tbody tr", { hasText: tokenName });
    await expect(reloadedRow).toBeVisible({ timeout: 15_000 });
    await expect(
      reloadedRow.locator('[data-testid^="scim-token-last-used-"]'),
    ).not.toContainText("Never");
    await reloadedRow.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: "test-results/live-proof-9366-admin-scim-provisioning.png",
    });

    // Revoke the named token independently (confirmation required), then it fails with 401.
    await reloadedRow.locator('[data-testid^="scim-revoke-token-"]').click();
    await expect(reloadedRow.locator('[data-testid^="scim-revoke-prompt-"]')).toContainText(
      tokenName,
    );
    await expect(reloadedRow.locator('[data-testid^="scim-revoke-prompt-"]')).toContainText(
      "Identity providers still using it will fail with 401.",
    );
    await reloadedRow.locator('[data-testid^="scim-revoke-confirm-"]').click();
    await expect(page.locator("tbody tr", { hasText: tokenName })).toHaveCount(0, {
      timeout: 15_000,
    });
    const revokedResp = await request.get(usersUrl, {
      headers: { Authorization: `Bearer ${readToken}` },
    });
    expect(revokedResp.status()).toBe(401);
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

  test("lists SCIM-deactivated users and clears one after in-app confirmation (#9660)", async ({
    page,
    request,
  }) => {
    const stamp = String(Date.now()).slice(-9);
    const userName = `pw9660u${stamp}`;
    const tokenName = `${TOKEN_PREFIX}9660-${stamp}`;
    await openSsoTab(page);
    await expect(page.getByTestId("scim-token-status")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("scim-deactivated-empty")).toBeVisible();

    // Create a scoped token so the SCIM Users endpoint can create an inactive user.
    await page.getByTestId("scim-token-name").fill(tokenName);
    await page.getByTestId("scim-scope-users-read").check();
    await page.getByTestId("scim-scope-users-write").check();
    await page.getByTestId("scim-generate-token").click();
    const freshValue = page.getByTestId("scim-fresh-token-value");
    await expect(freshValue).toBeVisible({ timeout: 15_000 });
    const token = await freshValue.inputValue();

    const enabled = page.getByTestId("scim-enabled");
    if (!(await enabled.isChecked())) {
      await enabled.check();
      await page.getByTestId("scim-save-enabled").click();
      await expect(page.getByTestId("scim-notice")).toBeVisible({ timeout: 15_000 });
    }

    const origin = BASE_URL.replace(/\/+$/, "");
    const usersUrl = `${origin}/Rhythmyx/services/scim/v2/Users`;
    const userUrl = `${usersUrl}/${encodeURIComponent(userName)}`;
    try {
      const createResp = await request.post(usersUrl, {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          userName,
          active: true,
          emails: [{ value: `${userName}@example.invalid`, type: "work", primary: true }],
        },
      });
      expect(createResp.status()).toBe(201);

      // Deprovision through SCIM PATCH active=false: records the deactivated-users entry.
      const patchResp = await request.patch(userUrl, {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          schemas: ["urn:ietf:params:scim:api:messages:2.0:PatchOp"],
          Operations: [{ op: "replace", value: { active: false } }],
        },
      });
      expect(patchResp.status()).toBe(200);

      const deactivatedResp = await request.get(userUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(deactivatedResp.status()).toBe(200);
      expect((await deactivatedResp.json()).active).toBe(false);

      // Reload the SSO tab: the deactivated users table lists the registry entry.
      await openSsoTab(page);
      const row = page.locator(`[data-testid="scim-deactivated-row-${userName}"]`);
      await expect(row).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId(`scim-deactivated-user-${userName}`)).toHaveText(userName);
      await expect(page.getByTestId("scim-deactivated-table")).toHaveAttribute(
        "aria-label",
        "Deactivated users",
      );
      await page.screenshot({
        path: "test-results/live-proof-9660-admin-scim-deactivated.png",
      });

      // Clearing requires an in-app confirmation; the entry stays until confirmed.
      await page.getByTestId(`scim-deactivated-clear-${userName}`).click();
      await expect(
        page.getByTestId(`scim-deactivated-clear-prompt-${userName}`),
      ).toContainText(userName);
      await expect(row).toBeVisible();
      await page.getByTestId(`scim-deactivated-clear-confirm-${userName}`).click();
      await expect(page.locator(`[data-testid="scim-deactivated-row-${userName}"]`)).toHaveCount(
        0,
        { timeout: 15_000 },
      );
      await expect(page.getByTestId("scim-notice")).toContainText(
        "Deactivated user entry cleared.",
      );

      // Clearing marks the user active in SCIM again.
      const activeResp = await request.get(userUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(activeResp.status()).toBe(200);
      expect((await activeResp.json()).active).toBe(true);
    } finally {
      await request
        .delete(userUrl, { headers: { Authorization: `Bearer ${token}` } })
        .catch((err) => console.warn(`scim #9660 user cleanup failed: ${err.message}`));
    }
  });
});
