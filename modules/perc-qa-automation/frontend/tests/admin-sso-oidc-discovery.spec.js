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
 * Admin SSO OIDC discovery auto-import / refresh endpoint & UI (#9273, parent #8977
 * Track A):
 * - a saved OIDC provider exposes "Fetch from discovery" / "Refresh discovery" in the editor;
 * - a successful refresh applies the discovered endpoints to the form and displays the
 *   field-level diff inline (browser-level response mocked so the UI flow is deterministic —
 *   the real SSRF-safe discovery fetch, issuer-mismatch and unsafe-endpoint rejections are
 *   covered by the Java tests SsoIdpConfigAdaptorTest / SsoIdpConfigsResourceTest);
 * - a failed discovery fetch (loopback http://localhost:9 is refused inside the QA cell)
 *   surfaces the server error inline without leaking the client secret.
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/admin-sso-oidc-discovery.spec.js
 *   npm run test:surface -- --tag sso-oidc-discovery
 *
 * @tag sso-oidc-discovery
 * @tag admin
 */

const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const PROVIDER_ID = `qa-oidc-discovery-${Date.now()}`;
const CLIENT_SECRET = "qa-oidc-discovery-secret-must-not-render";

function ssoTabUrl() {
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=sso&_=${Date.now()}`;
}

// Peer console-scope pattern (admin-config-catalog.spec.js): collect every console error +
// pageerror after sign-in, then assert zero serious errors at the end of each case.
function watchConsole(page) {
  const consoleErrors = [];
  page.on("pageerror", (err) => consoleErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  return consoleErrors;
}

function assertQuietConsole(consoleErrors) {
  // status of 502 is the deliberate discovery-fetch failure asserted inline by the error test.
  const serious = consoleErrors.filter(
    (t) =>
      !/favicon|ResizeObserver|net::ERR|404 \(Not Found\)|status of 400|status of 403|status of 409|status of 502/i.test(
        t,
      ),
  );
  expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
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
  // enabled QA provider and leave it in persistent CMS config under a green test.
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
async function apiViaPage(page, method, apiPath, body) {
  return page.evaluate(
    async ({ baseUrl, method: httpMethod, apiPath: pathSegment, payload }) => {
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
      const res = await fetch(`${baseUrl}/Rhythmyx/services${pathSegment}`, init);
      return { status: res.status, ok: res.ok, text: await res.text() };
    },
    { baseUrl: BASE_URL, method, apiPath, payload: body ?? null },
  );
}

async function createLoopbackOidcProvider(page) {
  const created = await apiViaPage(page, "PUT", `/sso/idp-configs/${PROVIDER_ID}`, {
    SsoIdpConfig: {
      id: PROVIDER_ID,
      displayName: "QA OIDC Discovery Provider",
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
}

test.describe("Admin SSO OIDC discovery auto-import / refresh (#9273)", () => {
  let consoleErrors;

  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
    consoleErrors = watchConsole(page);
  });

  test.afterEach(async ({ page }) => {
    await deleteProviderIfPresent(page, PROVIDER_ID);
  });

  test("fetches discovery for a saved OIDC provider and shows the inline diff", async ({
    page,
  }) => {
    await openSsoTab(page);
    await createLoopbackOidcProvider(page);
    await openSsoTab(page);

    const row = page.getByTestId(`sso-idp-row-${PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });
    await page.getByTestId(`sso-idp-edit-${PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();

    // Deterministic discovery outcome for the UI flow (server-side SSRF/mismatch
    // rejection is covered by the Java tests).
    const discoveryRoute = "**/sso/idp-configs/*/discovery/refresh";
    await page.route(discoveryRoute, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: PROVIDER_ID,
          type: "OIDC",
          issuer: "http://localhost:9",
          changed: true,
          changes: [
            {
              field: "authorizationEndpoint",
              previousValue: null,
              newValue: "http://localhost:9/oauth2/authorize",
            },
            {
              field: "tokenEndpointAuthMethod",
              previousValue: "auto",
              newValue: "client_secret_post",
            },
          ],
          config: {
            id: PROVIDER_ID,
            displayName: "QA OIDC Discovery Provider",
            type: "OIDC",
            enabled: true,
            policy: "HYBRID",
            issuer: "http://localhost:9",
            clientId: "percussion-qa",
            clientSecretConfigured: true,
            authorizationEndpoint: "http://localhost:9/oauth2/authorize",
            tokenEndpoint: "http://localhost:9/oauth2/token",
            jwksUri: "http://localhost:9/oauth2/jwks",
            userInfoEndpoint: "http://localhost:9/oauth2/userinfo",
            endSessionEndpoint: "http://localhost:9/oauth2/logout",
            tokenEndpointAuthMethod: "client_secret_post",
          },
          messages: ["OIDC discovery document fetched from http://localhost:9."],
        }),
      });
    });

    const button = page.getByTestId("sso-idp-discovery-refresh");
    await expect(button).toContainText("Fetch from discovery");
    await button.click();

    const result = page.getByTestId("sso-idp-discovery-result");
    await expect(result).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("sso-idp-discovery-status")).toContainText(
      /Discovery updated 2 field/,
    );
    await expect(
      page.getByTestId("sso-idp-discovery-change-authorizationEndpoint"),
    ).toContainText("http://localhost:9/oauth2/authorize");
    await expect(
      page.getByTestId("sso-idp-discovery-change-tokenEndpointAuthMethod"),
    ).toContainText("client_secret_post");
    // Status is localized TMX text only (raw server messages are not rendered in the UI).
    await expect(page.getByTestId("sso-idp-discovery-messages")).toHaveCount(0);
    // Refreshed auth method is reflected in the editor select; the button now offers a
    // refresh because discovered endpoints are present.
    await expect(page.getByTestId("sso-idp-token-auth-method")).toHaveValue(
      "client_secret_post",
    );
    await expect(button).toContainText("Refresh discovery");
    // The write-only secret must never be rendered.
    await expect(page.getByTestId("perc-sso-idp-section")).not.toContainText(
      CLIENT_SECRET,
    );

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9273-sso-oidc-discovery.png",
      ),
    });

    await page.unroute(discoveryRoute);
    await page.getByTestId("sso-idp-cancel").click();
    assertQuietConsole(consoleErrors);
  });

  test("keeps discovery auth-method provenance across an ordinary admin save (#9332)", async ({
    page,
  }) => {
    await openSsoTab(page);
    await createLoopbackOidcProvider(page);
    await openSsoTab(page);

    const row = page.getByTestId(`sso-idp-row-${PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });
    await page.getByTestId(`sso-idp-edit-${PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();

    // Deterministic discovery outcome: discovery selects client_secret_post as a
    // discovery-derived value (explicit=false).
    const discoveryRoute = "**/sso/idp-configs/*/discovery/refresh";
    await page.route(discoveryRoute, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: PROVIDER_ID,
          type: "OIDC",
          issuer: "http://localhost:9",
          changed: true,
          changes: [
            {
              field: "tokenEndpointAuthMethod",
              previousValue: "auto",
              newValue: "client_secret_post",
            },
          ],
          config: {
            id: PROVIDER_ID,
            displayName: "QA OIDC Discovery Provider",
            type: "OIDC",
            enabled: true,
            policy: "HYBRID",
            issuer: "http://localhost:9",
            clientId: "percussion-qa",
            clientSecretConfigured: true,
            authorizationEndpoint: "http://localhost:9/oauth2/authorize",
            tokenEndpoint: "http://localhost:9/oauth2/token",
            jwksUri: "http://localhost:9/oauth2/jwks",
            tokenEndpointAuthMethod: "client_secret_post",
            tokenEndpointAuthMethodExplicit: false,
          },
          messages: [],
        }),
      });
    });
    await page.getByTestId("sso-idp-discovery-refresh").click();
    await expect(page.getByTestId("sso-idp-discovery-result")).toBeVisible({
      timeout: 20_000,
    });
    await page.unroute(discoveryRoute);

    // Unrelated edit: rename only, leaving the auth-method control untouched, then save
    // through the real server.
    await page.getByTestId("sso-idp-display-name").fill("QA OIDC Discovery Renamed");
    const saveRequest = page.waitForRequest(
      (req) =>
        req.method() === "PUT" &&
        req.url().includes(`/sso/idp-configs/${PROVIDER_ID}`),
    );
    await page.getByTestId("sso-idp-save").click();
    const savedBody = JSON.parse((await saveRequest).postData() || "{}");
    const savedConfig = savedBody.SsoIdpConfig || {};
    expect(savedConfig.tokenEndpointAuthMethod).toBe("client_secret_post");
    expect(savedConfig.tokenEndpointAuthMethodExplicit).toBe(false);
    await expect(page.getByTestId("sso-idp-form")).toHaveCount(0, {
      timeout: 20_000,
    });

    // The server kept discovery provenance across the save: a read reports explicit=false.
    const read = await apiViaPage(page, "GET", `/sso/idp-configs/${PROVIDER_ID}`);
    expect(read.ok, `read provider -> HTTP ${read.status}`).toBe(true);
    const readJson = JSON.parse(read.text);
    const readConfig = readJson.SsoIdpConfig || readJson;
    expect(readConfig.tokenEndpointAuthMethod).toBe("client_secret_post");
    expect(readConfig.tokenEndpointAuthMethodExplicit).toBe(false);

    assertQuietConsole(consoleErrors);
  });

  test("surfaces a failed discovery fetch inline without leaking the secret", async ({
    page,
  }) => {
    await openSsoTab(page);
    await createLoopbackOidcProvider(page);
    await openSsoTab(page);

    const row = page.getByTestId(`sso-idp-row-${PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });
    await page.getByTestId(`sso-idp-edit-${PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();

    // http://localhost:9 refuses within the QA cell: the server reports the SSRF-safe
    // discovery fetch failure (502) and the UI renders it inline.
    await page.getByTestId("sso-idp-discovery-refresh").click();
    const error = page.getByTestId("sso-idp-discovery-error");
    await expect(error).toBeVisible({ timeout: 20_000 });
    await expect(error).toContainText(/discovery/i);
    await expect(page.getByTestId("sso-idp-discovery-result")).toHaveCount(0);
    await expect(page.getByTestId("perc-sso-idp-section")).not.toContainText(
      CLIENT_SECRET,
    );

    await page.getByTestId("sso-idp-cancel").click();
    assertQuietConsole(consoleErrors);
  });
});
