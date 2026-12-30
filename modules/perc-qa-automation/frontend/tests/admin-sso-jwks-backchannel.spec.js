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
 * Admin SSO JWKS rotation diagnostics & OIDC back-channel logout (#9192, parent #8977
 * Track A):
 * - an OIDC provider row exposes JWKS Diagnostics (back-channel logout endpoint URL with
 *   copy, cached signing keys, last fetch / next refresh, safe refresh error handling),
 * - the back-channel logout endpoint rejects an invalid/missing logout_token with HTTP 400
 *   and GET with HTTP 405,
 * - the front-channel logout endpoint URL is shown with copy alongside (#9563), and the
 *   endpoint answers a valid iss/sid iframe GET with a non-cached HTTP 200 while mismatched
 *   issuers / missing sid return HTTP 400 and POST returns HTTP 405.
 *
 * The provider uses an explicit loopback mock JWKS URI on the issuer origin
 * (http://localhost:9/jwks) so the SSRF-safe manual refresh reaches the cache fetch,
 * fails deterministically and quickly (connection refused), and proves the panel surfaces
 * the JWKS error without leaking the client secret. The full signed logout_token and JWKS
 * rotation round trips against a real local mock IdP are covered by the Java tests
 * (SsoSingleLogoutServiceTest, SsoOidcLoginServiceTest, SsoIdpConfigAdaptorTest), matching
 * the precedent of login-sso-oidc.spec.js.
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/admin-sso-jwks-backchannel.spec.js
 *   npm run test:surface -- --tag sso-jwks-diag
 *
 * @tag sso-jwks-diag
 * @tag admin
 */

const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const PROVIDER_ID = `qa-jwks-${Date.now()}`;
const CLIENT_SECRET = "qa-jwks-secret-must-not-render";

function ssoTabUrl() {
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=sso&_=${Date.now()}`;
}

async function openSsoTab(page) {
  await page.goto(ssoTabUrl(), { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("perc-spa-app")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("perc-admin-shell")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("perc-sso-idp-section")).toBeVisible({
    timeout: 30_000,
  });
}

async function deleteProviderIfPresent(page, providerId) {
  // Reuse openSsoTab's auto-waiting assertions (SPA app, admin shell, SSO section)
  // instead of goto + immediate isVisible(): isVisible() does not wait for the async
  // SPA/provider-list load, so the old cleanup could silently skip deleting the
  // enabled QA provider and leave it in persistent CMS config under a green test (#9331).
  await openSsoTab(page);
  // The section renders while the provider list is still loading
  // (sso-idp-loading -> sso-idp-empty/sso-idp-list); wait for that fetch to settle
  // before deciding whether the row exists. An error/forbidden state renders
  // neither list nor empty state and must fail cleanup loudly, not pass as
  // "provider absent".
  await expect(page.getByTestId("sso-idp-loading")).toHaveCount(0, {
    timeout: 30_000,
  });
  await expect(page.getByTestId("sso-idp-error")).toHaveCount(0, {
    timeout: 5_000,
  });
  await expect(page.getByTestId("sso-idp-forbidden")).toHaveCount(0, {
    timeout: 5_000,
  });
  await expect(
    page.locator('[data-testid="sso-idp-list"], [data-testid="sso-idp-empty"]'),
  ).toBeVisible({ timeout: 30_000 });

  const row = page.getByTestId(`sso-idp-row-${providerId}`);
  // Presence is now stable (list fetch settled above), so an immediate count is
  // sound here — unlike the previous pre-load isVisible() check.
  if ((await row.count()) === 0) {
    return;
  }
  await expect(row).toBeVisible({ timeout: 15_000 });
  await page.getByTestId(`sso-idp-delete-${providerId}`).click();
  await expect(
    page.getByTestId(`sso-idp-delete-prompt-${providerId}`),
  ).toBeVisible({ timeout: 15_000 });
  await page.getByTestId(`sso-idp-delete-confirm-${providerId}`).click();
  // Assert convergence without swallowing failures: a provider that survives
  // cleanup must fail the test, not leave stray enabled config behind silently.
  await expect(row).toHaveCount(0, { timeout: 15_000 });
}

/** Same-origin authenticated REST call (CSRF token read from the loaded Admin SPA page). */
async function apiViaPage(page, method, path, body) {
  return page.evaluate(
    async ({ baseUrl, method: httpMethod, apiPath, payload }) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) ||
        meta("_csrf") ||
        "";
      const headers = { Accept: "application/json" };
      if (payload != null) headers["Content-Type"] = "application/json";
      if (token) headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      const init = { method: httpMethod, headers, credentials: "same-origin" };
      if (payload != null) init.body = JSON.stringify(payload);
      const res = await fetch(`${baseUrl}/Rhythmyx/services${apiPath}`, init);
      return { status: res.status, ok: res.ok, text: await res.text() };
    },
    { baseUrl: BASE_URL, method, apiPath: path, payload: body ?? null },
  );
}

test.describe("Admin SSO JWKS diagnostics & back-channel logout (#9192)", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test.afterEach(async ({ page }) => {
    await deleteProviderIfPresent(page, PROVIDER_ID);
  });

  test("shows JWKS diagnostics, back-channel endpoint and safe refresh errors", async ({
    page,
  }) => {
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"])
      .catch((err) => {
        console.warn(`sso-jwks clipboard permission grant skipped: ${err.message}`);
      });

    await openSsoTab(page);

    // Create an OIDC provider with an explicit loopback JWKS URI on the issuer origin so the
    // manual refresh reaches the cache fetch and fails fast (connection refused).
    const created = await apiViaPage(page, "PUT", `/sso/idp-configs/${PROVIDER_ID}`, {
      SsoIdpConfig: {
        id: PROVIDER_ID,
        displayName: "QA JWKS Provider",
        type: "OIDC",
        enabled: true,
        policy: "HYBRID",
        jitProvisioningEnabled: false,
        issuer: "http://localhost:9",
        clientId: "percussion-qa",
        clientSecret: CLIENT_SECRET,
        jwksUri: "http://localhost:9/jwks",
        tokenEndpointAuthMethod: "auto",
        claimRoleMappings: [
          { sourceClaim: "groups", externalValue: "qa-editors", roleName: "Editor" },
        ],
      },
    });
    expect(
      created.ok,
      `create provider -> HTTP ${created.status} ${created.text.slice(0, 200)}`,
    ).toBe(true);
    await openSsoTab(page);

    const row = page.getByTestId(`sso-idp-row-${PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });

    // Open the JWKS diagnostics panel from the OIDC row.
    await page.getByTestId(`sso-idp-jwks-${PROVIDER_ID}`).click();
    const panel = page.getByTestId("sso-idp-jwks-panel");
    await expect(panel).toBeVisible({ timeout: 15_000 });

    // Back-channel logout endpoint URL + copy control.
    const backChannel = page.getByTestId("sso-idp-backchannel-url");
    await expect(backChannel).toHaveValue(
      new RegExp(`/auth/sso/${PROVIDER_ID}/backchannel-logout$`),
    );
    await page.getByTestId("sso-idp-backchannel-copy").click();
    await expect(page.getByTestId("sso-idp-backchannel-copy")).toContainText(
      "Copied",
      { timeout: 5_000 },
    );

    // Front-channel logout endpoint URL + copy control (#9563), alongside back-channel.
    const frontChannel = page.getByTestId("sso-idp-frontchannel-url");
    await expect(frontChannel).toHaveValue(
      new RegExp(`/auth/sso/${PROVIDER_ID}/frontchannel-logout$`),
    );
    await expect(panel).toContainText("Front-channel logout endpoint");
    await page.getByTestId("sso-idp-frontchannel-copy").click();
    await expect(page.getByTestId("sso-idp-frontchannel-copy")).toContainText(
      "Copied",
      { timeout: 5_000 },
    );

    // Proof capture: JWKS panel with both logout endpoint URLs visible (#9563).
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9563-frontchannel-logout.png",
      ),
    });

    // JWKS cache has not been fetched yet (no login handshake happened).
    await expect(page.getByTestId("sso-idp-jwks-no-kids")).toBeVisible();
    await expect(page.getByTestId("sso-idp-jwks-not-fetched")).toBeVisible();

    // SSRF-safe manual refresh fails deterministically against the loopback mock issuer.
    await page.getByTestId("sso-idp-jwks-refresh").click();
    await expect(page.getByTestId("sso-idp-jwks-last-error")).toBeVisible({
      timeout: 20_000,
    });
    const panelText = await panel.textContent();
    expect(panelText).toContain("JWKS refresh failed");
    expect(panelText).not.toContain(CLIENT_SECRET);
  });

  test("back-channel logout endpoint rejects invalid or missing logout_token with 400", async ({
    page,
  }) => {
    await openSsoTab(page);
    // Create the provider through the UI, then exercise the public endpoint.
    await page.getByTestId("sso-idp-add").click();
    await page.getByTestId("sso-idp-id").fill(PROVIDER_ID);
    await page.getByTestId("sso-idp-display-name").fill("QA Backchannel Provider");
    await page.getByTestId("sso-idp-issuer").fill("http://localhost:9");
    await page.getByTestId("sso-idp-client-id").fill("percussion-qa");
    await page.getByTestId("sso-idp-client-secret").fill(CLIENT_SECRET);
    await page.getByTestId("sso-idp-mapping-claim-0").fill("groups");
    await page.getByTestId("sso-idp-mapping-role-0").fill("Editor");
    await page.getByTestId("sso-idp-save").click();
    await expect(page.getByTestId(`sso-idp-row-${PROVIDER_ID}`)).toBeVisible({
      timeout: 20_000,
    });

    const outcome = await page.evaluate(
      async ({ baseUrl, providerId }) => {
        const url = `${baseUrl}/Rhythmyx/auth/sso/${providerId}/backchannel-logout`;
        const invalid = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: "logout_token=not-a-signed-jwt",
          credentials: "omit",
        });
        const missing = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: "",
          credentials: "omit",
        });
        const get = await fetch(url, { method: "GET", credentials: "omit" });
        return {
          invalidStatus: invalid.status,
          missingStatus: missing.status,
          getStatus: get.status,
        };
      },
      { baseUrl: BASE_URL, providerId: PROVIDER_ID },
    );

    expect(outcome.invalidStatus).toBe(400);
    expect(outcome.missingStatus).toBe(400);
    expect(outcome.getStatus).toBe(405);
  });

  test("front-channel logout endpoint validates iss/sid and stays iframe-safe (#9563)", async ({
    page,
  }) => {
    await openSsoTab(page);
    const created = await apiViaPage(page, "PUT", `/sso/idp-configs/${PROVIDER_ID}`, {
      SsoIdpConfig: {
        id: PROVIDER_ID,
        displayName: "QA Frontchannel Provider",
        type: "OIDC",
        enabled: true,
        policy: "HYBRID",
        jitProvisioningEnabled: false,
        issuer: "http://localhost:9",
        clientId: "percussion-qa",
        clientSecret: CLIENT_SECRET,
        tokenEndpointAuthMethod: "auto",
        claimRoleMappings: [
          { sourceClaim: "groups", externalValue: "qa-editors", roleName: "Editor" },
        ],
      },
    });
    expect(
      created.ok,
      `create provider -> HTTP ${created.status} ${created.text.slice(0, 200)}`,
    ).toBe(true);

    const outcome = await page.evaluate(
      async ({ baseUrl, providerId }) => {
        const endpoint = `${baseUrl}/Rhythmyx/auth/sso/${providerId}/frontchannel-logout`;
        const valid = await fetch(
          `${endpoint}?iss=${encodeURIComponent("http://localhost:9")}&sid=qa-unknown-sid`,
          { method: "GET", credentials: "omit" },
        );
        const validBody = await valid.text();
        const mismatched = await fetch(
          `${endpoint}?iss=${encodeURIComponent("https://evil.example.com")}&sid=qa-unknown-sid`,
          { method: "GET", credentials: "omit" },
        );
        const missingSid = await fetch(
          `${endpoint}?iss=${encodeURIComponent("http://localhost:9")}`,
          { method: "GET", credentials: "omit" },
        );
        const post = await fetch(endpoint, { method: "POST", credentials: "omit" });
        return {
          validStatus: valid.status,
          validCacheControl: valid.headers.get("cache-control") || "",
          validBodyHasSid: validBody.includes("qa-unknown-sid"),
          mismatchedStatus: mismatched.status,
          missingSidStatus: missingSid.status,
          postStatus: post.status,
        };
      },
      { baseUrl: BASE_URL, providerId: PROVIDER_ID },
    );

    // Unknown sid with the configured issuer: idempotent iframe-safe 200, never cached, and
    // the response must not echo the request data back.
    expect(outcome.validStatus).toBe(200);
    expect(outcome.validCacheControl).toContain("no-store");
    expect(outcome.validBodyHasSid).toBe(false);
    expect(outcome.mismatchedStatus).toBe(400);
    expect(outcome.missingSidStatus).toBe(400);
    expect(outcome.postStatus).toBe(405);
  });
});
