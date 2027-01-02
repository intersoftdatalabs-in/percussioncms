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
 * Admin SCIM Provisioning panel (#9124, #9366, parent #8977): the panel renders on the SSO tab,
 * displays the SCIM base URL and discovery endpoints, creates a named scoped token (plaintext
 * shown once), lists it in the token table (name, scopes, created, expires, last used), enforces
 * the token's scope live over the SCIM endpoints, tracks last-used, and revokes the named token
 * independently (self-cleaning).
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
const DEACTIVATED_PREFIX = "playwright-9660-";
const ROTATE_PREFIX = "playwright-9910-";
// SCIM user names created by #9660 must satisfy the CMS user-name rule
// (4-20 characters, letters/digits with single ._- separators), so they use a short prefix.
const TEST_USER_PREFIX = "pw9660u";

// Per-test cleanup state for the #9660 deactivated-user flow (best-effort).
let activeScimToken = null;
let activeScimUserName = null;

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

async function clearDeactivatedPrefix(page, namePrefix) {
  const origin = BASE_URL.replace(/\/+$/, "");
  const resp = await page.request.get(
    `${origin}/Rhythmyx/services/scim/admin/deactivated-users`,
  );
  if (!resp.ok()) {
    return;
  }
  const body = await resp.json();
  const users = Array.isArray(body.users) ? body.users : [];
  for (const entry of users) {
    const name = typeof entry === "string" ? entry : entry && entry.userName;
    if (name && name.startsWith(namePrefix)) {
      await page.request.delete(
        `${origin}/Rhythmyx/services/scim/admin/deactivated-users/${encodeURIComponent(name)}`,
      );
    }
  }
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
      .catch((err) => {
        // Best-effort (#9829): the token section may not render when the
        // cleanup navigation above failed; log instead of swallowing so a
        // stale-token cleanup miss stays diagnosable, then keep cleaning up.
        console.warn(`scim cleanup token-status wait failed: ${err.message}`);
      });
    // Best-effort: remove the #9660 SCIM test user while the test token is still valid
    // (must run before the token rows are revoked below).
    if (activeScimToken && activeScimUserName) {
      const origin = BASE_URL.replace(/\/+$/, "");
      await page.request
        .delete(
          `${origin}/Rhythmyx/services/scim/v2/Users/${encodeURIComponent(activeScimUserName)}`,
          { headers: { Authorization: `Bearer ${activeScimToken}` } },
        )
        .catch((err) => console.warn(`scim user cleanup failed: ${err.message}`));
    }
    activeScimToken = null;
    activeScimUserName = null;
    await revokeTokenRows(page, TOKEN_PREFIX).catch((err) =>
      console.warn(`scim cleanup revoke failed: ${err.message}`),
    );
    await revokeTokenRows(page, DEACTIVATED_PREFIX).catch((err) =>
      console.warn(`scim cleanup revoke failed: ${err.message}`),
    );
    await revokeTokenRows(page, ROTATE_PREFIX).catch((err) =>
      console.warn(`scim cleanup revoke failed: ${err.message}`),
    );
    // Best-effort: clear any leftover #9660 deactivated-user registry entries via the admin
    // session (the registry entry may outlive the CMS user if a run failed mid-flow).
    await clearDeactivatedPrefix(page, TEST_USER_PREFIX).catch((err) =>
      console.warn(`scim deactivated cleanup failed: ${err.message}`),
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

    // #9569: the token table is a CatalogTable with a localized accessible name and
    // column-scoped headers (all six columns, including the revoke-action column).
    const tokenTable = page.getByTestId("scim-token-table");
    await expect(tokenTable).toHaveAttribute("aria-label", "SCIM bearer tokens");
    const tokenHeaders = tokenTable.locator("thead th");
    await expect(tokenHeaders).toHaveCount(6);
    for (const header of await tokenHeaders.all()) {
      await expect(header).toHaveAttribute("scope", "col");
    }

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

  test("lists SCIM-deactivated users and reactivates one after in-app confirmation (#9660)", async ({
    page,
    request,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) =>
      consoleErrors.push(String(err && err.message ? err.message : err)),
    );
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    const suffix = String(Date.now()).slice(-9);
    const tokenName = `${DEACTIVATED_PREFIX}tok-${suffix}`;
    const scimUserName = `${TEST_USER_PREFIX}${suffix}`;
    await openSsoTab(page);
    await expect(page.getByTestId("scim-token-status")).toBeVisible({ timeout: 15_000 });

    // Create a users:read + users:write token so the live SCIM endpoint can create and
    // deactivate a throwaway user; the Admin panel then shows that entry.
    await page.getByTestId("scim-token-name").fill(tokenName);
    await page.getByTestId("scim-scope-users-read").check();
    await page.getByTestId("scim-scope-users-write").check();
    await page.getByTestId("scim-generate-token").click();
    const freshValue = page.getByTestId("scim-fresh-token-value");
    await expect(freshValue).toBeVisible({ timeout: 15_000 });
    const token = await freshValue.inputValue();
    activeScimToken = token;
    activeScimUserName = scimUserName;

    const enabled = page.getByTestId("scim-enabled");
    if (!(await enabled.isChecked())) {
      await enabled.check();
      await page.getByTestId("scim-save-enabled").click();
      await expect(page.getByTestId("scim-notice")).toBeVisible({ timeout: 15_000 });
    }

    const origin = BASE_URL.replace(/\/+$/, "");
    const usersUrl = `${origin}/Rhythmyx/services/scim/v2/Users`;
    const auth = { Authorization: `Bearer ${token}` };

    const created = await request.post(usersUrl, {
      headers: auth,
      data: {
        userName: scimUserName,
        active: true,
        emails: [{ value: `${scimUserName}@example.invalid`, type: "work", primary: true }],
      },
    });
    expect(created.status(), await created.text()).toBe(201);

    // Deprovision via SCIM PATCH active=false -> registry entry appears in the Admin panel.
    const deactivated = await request.patch(
      `${usersUrl}/${encodeURIComponent(scimUserName)}`,
      {
        headers: auth,
        data: {
          schemas: ["urn:ietf:params:scim:api:messages:2.0:PatchOp"],
          Operations: [{ op: "replace", value: { active: false } }],
        },
      },
    );
    expect(deactivated.status()).toBe(200);

    await openSsoTab(page);
    const table = page.getByTestId("scim-deactivated-table");
    await expect(table).toBeVisible({ timeout: 15_000 });
    const row = page.getByTestId(`scim-deactivated-row-${scimUserName}`);
    await expect(row).toBeVisible({ timeout: 15_000 });
    await expect(row).toContainText(scimUserName);
    await row.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: "test-results/live-proof-9660-scim-deactivated-users.png",
    });

    // Confirmation-gated clear: first click only opens the prompt; cancel leaves the row.
    await page.getByTestId(`scim-reactivate-${scimUserName}`).click();
    const prompt = page.getByTestId(`scim-reactivate-prompt-${scimUserName}`);
    await expect(prompt).toContainText(
      `Clear the SCIM deactivation for ${scimUserName}?`,
    );
    await page.getByTestId(`scim-reactivate-cancel-${scimUserName}`).click();
    await expect(prompt).toHaveCount(0);
    await expect(row).toBeVisible();

    // Confirm reactivation: row disappears and the live registry no longer lists the user.
    await page.getByTestId(`scim-reactivate-${scimUserName}`).click();
    await page.getByTestId(`scim-reactivate-confirm-${scimUserName}`).click();
    await expect(page.getByTestId("scim-notice")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId(`scim-deactivated-row-${scimUserName}`)).toHaveCount(0, {
      timeout: 15_000,
    });

    // An already-cleared (or never-deactivated) user returns 404 from the Admin API.
    const missing = await page.request.delete(
      `${origin}/Rhythmyx/services/scim/admin/deactivated-users/${encodeURIComponent(scimUserName)}`,
    );
    expect(missing.status()).toBe(404);

    // SCIM now reports the user as active again (the CMS account itself was untouched).
    const read = await request.get(
      `${usersUrl}/${encodeURIComponent(scimUserName)}`,
      { headers: auth },
    );
    expect(read.status()).toBe(200);
    expect((await read.json()).active).toBe(true);
    expect(consoleErrors).toEqual([]);
  });

  test("enable toggle prompts for step-up on HTTP 428 and retries (#9707)", async ({
    page,
  }) => {
    await openSsoTab(page);
    await expect(page.getByTestId("scim-token-status")).toBeVisible({
      timeout: 15_000,
    });
    const enabled = page.getByTestId("scim-enabled");
    const wasChecked = await enabled.isChecked();

    // Simulate the enrolled-admin server response (#9707): the first config PUT answers
    // HTTP 428 STEP_UP_REQUIRED, the step-up verify call succeeds, and the UI retry goes
    // to the real server. The QA admin itself is not MFA-enrolled, so the server would
    // not 428 on its own (same interception pattern as admin-auth-readiness.spec.js).
    let stepUpAnswered = false;
    await page.route("**/services/scim/admin/config", async (route) => {
      if (route.request().method() === "PUT" && !stepUpAnswered) {
        stepUpAnswered = true;
        return route.fulfill({
          status: 428,
          contentType: "application/json",
          body: JSON.stringify({
            error: "STEP_UP_REQUIRED",
            message: "Recent MFA verification is required",
          }),
        });
      }
      return route.continue();
    });
    await page.route("**/services/auth/mfa/step-up", async (route) => {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          verified: true,
          expiresAtEpochMs: Date.now() + 300_000,
          message: "Step-up verification succeeded.",
        }),
      });
    });

    await enabled.click();
    await page.getByTestId("scim-save-enabled").click();

    // The paused mutation prompts inline instead of surfacing a generic error.
    await expect(page.getByTestId("scim-stepup-input")).toBeVisible({
      timeout: 15_000,
    });
    await page.getByTestId("scim-stepup-input").fill("123456");
    await page.getByTestId("scim-stepup-submit").click();

    // After verification the save is retried against the real server and lands.
    await expect(page.getByTestId("scim-notice")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("scim-stepup-input")).toHaveCount(0);
    expect(await enabled.isChecked()).toBe(!wasChecked);

    // Restore the original state for the shared QA cell (route now passes through).
    await enabled.click();
    await page.getByTestId("scim-save-enabled").click();
    await expect(page.getByTestId("scim-notice")).toBeVisible({ timeout: 15_000 });
    expect(await enabled.isChecked()).toBe(wasChecked);
  });

  test("reactivate prompts for step-up on HTTP 428 and retries (#9800)", async ({
    page,
    request,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) =>
      consoleErrors.push(String(err && err.message ? err.message : err)),
    );
    page.on("console", (msg) => {
      // The deliberately intercepted first reactivate answers HTTP 428; Chromium logs that
      // as a resource-load console error, which is the expected step-up signal here (#9800).
      if (msg.type() === "error" && !msg.text().includes("status of 428")) {
        consoleErrors.push(msg.text());
      }
    });
    const suffix = String(Date.now()).slice(-9);
    const tokenName = `${DEACTIVATED_PREFIX}tok-${suffix}`;
    const scimUserName = `${TEST_USER_PREFIX}${suffix}`;
    await openSsoTab(page);
    await expect(page.getByTestId("scim-token-status")).toBeVisible({ timeout: 15_000 });

    // Provision a throwaway SCIM user and deactivate it so the registry row exists (#9660 flow).
    await page.getByTestId("scim-token-name").fill(tokenName);
    await page.getByTestId("scim-scope-users-read").check();
    await page.getByTestId("scim-scope-users-write").check();
    await page.getByTestId("scim-generate-token").click();
    const freshValue = page.getByTestId("scim-fresh-token-value");
    await expect(freshValue).toBeVisible({ timeout: 15_000 });
    const token = await freshValue.inputValue();
    activeScimToken = token;
    activeScimUserName = scimUserName;

    const enabled = page.getByTestId("scim-enabled");
    if (!(await enabled.isChecked())) {
      await enabled.check();
      await page.getByTestId("scim-save-enabled").click();
      await expect(page.getByTestId("scim-notice")).toBeVisible({ timeout: 15_000 });
    }

    const origin = BASE_URL.replace(/\/+$/, "");
    const usersUrl = `${origin}/Rhythmyx/services/scim/v2/Users`;
    const auth = { Authorization: `Bearer ${token}` };
    const created = await request.post(usersUrl, {
      headers: auth,
      data: {
        userName: scimUserName,
        active: true,
        emails: [{ value: `${scimUserName}@example.invalid`, type: "work", primary: true }],
      },
    });
    expect(created.status(), await created.text()).toBe(201);
    const deactivated = await request.patch(
      `${usersUrl}/${encodeURIComponent(scimUserName)}`,
      {
        headers: auth,
        data: {
          schemas: ["urn:ietf:params:scim:api:messages:2.0:PatchOp"],
          Operations: [{ op: "replace", value: { active: false } }],
        },
      },
    );
    expect(deactivated.status()).toBe(200);

    await openSsoTab(page);
    await expect(page.getByTestId(`scim-deactivated-row-${scimUserName}`)).toBeVisible({
      timeout: 15_000,
    });

    // Simulate the enrolled-admin server response (#9800): the first reactivate DELETE answers
    // HTTP 428 STEP_UP_REQUIRED, step-up verify succeeds, and the UI retry goes to the real
    // server. The QA admin itself is not MFA-enrolled (same pattern as the #9707 test above).
    let stepUpAnswered = false;
    await page.route("**/services/scim/admin/deactivated-users/*", async (route) => {
      if (route.request().method() === "DELETE" && !stepUpAnswered) {
        stepUpAnswered = true;
        return route.fulfill({
          status: 428,
          contentType: "application/json",
          body: JSON.stringify({
            error: "STEP_UP_REQUIRED",
            message: "Recent MFA verification is required",
          }),
        });
      }
      return route.continue();
    });
    await page.route("**/services/auth/mfa/step-up", async (route) => {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          verified: true,
          expiresAtEpochMs: Date.now() + 300_000,
          message: "Step-up verification succeeded.",
        }),
      });
    });

    await page.getByTestId(`scim-reactivate-${scimUserName}`).click();
    await page.getByTestId(`scim-reactivate-confirm-${scimUserName}`).click();

    await expect(page.getByTestId("scim-stepup-input")).toBeVisible({ timeout: 15_000 });
    // The user remains deactivated while the step-up prompt is open.
    await expect(page.getByTestId(`scim-deactivated-row-${scimUserName}`)).toBeVisible();
    await page.getByTestId("scim-stepup-input").fill("123456");
    await page.getByTestId("scim-stepup-submit").click();

    // After verification the clear is retried against the real server and lands.
    await expect(page.getByTestId("scim-notice")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("scim-stepup-input")).toHaveCount(0);
    await expect(page.getByTestId(`scim-deactivated-row-${scimUserName}`)).toHaveCount(0, {
      timeout: 15_000,
    });
    await page.screenshot({
      path: "test-results/live-proof-9800-scim-reactivate-stepup.png",
    });
    expect(consoleErrors).toEqual([]);
  });

  test("edits token metadata in place and rotates its secret from the token table (#9910)", async ({
    page,
    request,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) =>
      consoleErrors.push(String(err && err.message ? err.message : err)),
    );
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    const tokenName = `${ROTATE_PREFIX}${Date.now()}`;
    const editedName = `${tokenName}-edited`;
    await openSsoTab(page);
    await expect(page.getByTestId("scim-token-status")).toBeVisible({ timeout: 15_000 });

    // Create a read-only token, then enable provisioning so it authenticates live.
    await page.getByTestId("scim-token-name").fill(tokenName);
    await page.getByTestId("scim-scope-users-read").check();
    await page.getByTestId("scim-expires-in-days").fill("30");
    await page.getByTestId("scim-generate-token").click();
    const freshValue = page.getByTestId("scim-fresh-token-value");
    await expect(freshValue).toBeVisible({ timeout: 15_000 });
    const originalToken = await freshValue.inputValue();
    expect(originalToken.length).toBeGreaterThan(20);

    const enabled = page.getByTestId("scim-enabled");
    if (!(await enabled.isChecked())) {
      await enabled.check();
      await page.getByTestId("scim-save-enabled").click();
      await expect(page.getByTestId("scim-notice")).toBeVisible({ timeout: 15_000 });
    }

    const origin = BASE_URL.replace(/\/+$/, "");
    const usersUrl = `${origin}/Rhythmyx/services/scim/v2/Users`;
    const originalAuth = { Authorization: `Bearer ${originalToken}` };
    expect((await request.get(usersUrl, { headers: originalAuth })).status()).toBe(200);

    // Edit metadata in place: rename and add a scope without rotating the secret.
    const row = page.locator("tbody tr", { hasText: tokenName });
    await expect(row).toBeVisible({ timeout: 15_000 });
    await row.locator('[data-testid^="scim-edit-token-"]').click();
    const editForm = page.getByTestId("scim-edit-form");
    await expect(editForm).toBeVisible({ timeout: 15_000 });
    await expect(editForm).toContainText(`Edit: ${tokenName}`);
    await page.getByTestId("scim-edit-name").fill(editedName);
    await page.getByTestId("scim-edit-scope-groups-read").check();
    await page.getByTestId("scim-edit-save").click();
    await expect(page.getByTestId("scim-notice")).toContainText("Bearer token updated.", {
      timeout: 15_000,
    });
    const editedRow = page.locator("tbody tr", { hasText: editedName });
    await expect(editedRow).toBeVisible({ timeout: 15_000 });
    await expect(editedRow).toContainText("users:read, groups:read");
    // The secret did not rotate: the original plaintext still authenticates.
    expect((await request.get(usersUrl, { headers: originalAuth })).status()).toBe(200);

    // Rotate the secret in one click (overlap 0 = immediate cutover).
    await editedRow.locator('[data-testid^="scim-rotate-token-"]').click();
    const rotatePrompt = editedRow.locator('[data-testid^="scim-rotate-prompt-"]');
    await expect(rotatePrompt).toContainText(
      `Rotate token ${editedName}? The new secret is shown only once.`,
    );
    await editedRow.locator('[data-testid^="scim-rotate-overlap-"]').fill("0");
    await editedRow.locator('[data-testid^="scim-rotate-confirm-"]').click();
    await expect(freshValue).not.toHaveValue(originalToken, { timeout: 15_000 });
    const rotatedToken = await freshValue.inputValue();
    expect(rotatedToken.length).toBeGreaterThan(20);
    expect(rotatedToken).not.toBe(originalToken);
    await expect(page.getByTestId("scim-notice")).toContainText("New bearer token generated.", {
      timeout: 15_000,
    });

    // Metadata survives rotation; the old secret fails immediately and the new one works.
    const rotatedRow = page.locator("tbody tr", { hasText: editedName });
    await expect(rotatedRow).toBeVisible({ timeout: 15_000 });
    await expect(rotatedRow).toContainText("users:read, groups:read");
    const oldAfterRotate = await request.get(usersUrl, { headers: originalAuth });
    expect(oldAfterRotate.status()).toBe(401);
    const rotatedAuth = { Authorization: `Bearer ${rotatedToken}` };
    expect((await request.get(usersUrl, { headers: rotatedAuth })).status()).toBe(200);
    await rotatedRow.scrollIntoViewIfNeeded();
    // Mask the shown-once plaintext so the committed proof screenshot never carries a token
    // value (the ephemeral QA token is revoked by afterEach cleanup; masking is still required).
    await page.screenshot({
      path: "test-results/live-proof-9910-scim-rotate-edit.png",
      mask: [freshValue],
    });
    expect(consoleErrors).toEqual([]);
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
