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
 * OIDC Authorization Code + PKCE login surface (#8979, parent #8977 Track A):
 * an enabled OIDC provider renders a "Sign in with ..." button on the login
 * page, clicking it starts PKCE (S256) + state + nonce against the IdP
 * authorization endpoint, and a callback with an unknown state is rejected
 * cleanly back to the login page without issuing a session.
 *
 * The provider uses explicit same-origin endpoint overrides
 * (https://idp.example.com) so login-start needs no IdP discovery fetch.
 * Test 1 captures the login-start 302 `Location` via `page.on("response")`
 * instead of intercepting the cross-origin authorize navigation with
 * `page.route`: in proxied/sandboxed QA environments that navigation fails
 * (e.g. ERR_TUNNEL_CONNECTION_FAILED) before any route handler fires,
 * whereas the same-origin 302 response is always observable. The full
 * token/JWKS/claim-validation round trip against a mock IdP is covered
 * by the Java integration tests (SsoOidcLoginServiceTest).
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/login-sso-oidc.spec.js
 *   npm run test:surface -- --tag sso-oidc
 *
 * @tag sso-oidc
 * @tag login
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const PROVIDER_ID = `qa-oidc-${Date.now()}`;
const CLIENT_SECRET = "qa-oidc-secret-must-not-render";

let adminContext;
let adminPage;

async function apiViaPage(page, method, path, body) {
  return page.evaluate(
    async ({ baseUrl, method: httpMethod, apiPath, payload }) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") ||
        "";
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

function ensureOk(res, what) {
  if (!res.ok) {
    throw new Error(`${what} -> HTTP ${res.status} ${res.text.slice(0, 300)}`);
  }
  return res;
}

test.describe("OIDC login page (#8979)", () => {
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    adminContext = await browser.newContext();
    adminPage = await adminContext.newPage();
    await loginAsAdmin(adminPage);
    await adminPage.goto(
      `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=sso&_=${Date.now()}`,
      { waitUntil: "domcontentloaded" },
    );
    await expect(adminPage.getByTestId("perc-sso-idp-section")).toBeVisible({
      timeout: 30_000,
    });

    const saved = await apiViaPage(
      adminPage,
      "PUT",
      `/sso/idp-configs/${PROVIDER_ID}`,
      {
        SsoIdpConfig: {
          id: PROVIDER_ID,
          displayName: "QA OIDC",
          type: "OIDC",
          enabled: true,
          policy: "HYBRID",
          jitProvisioningEnabled: true,
          issuer: "https://idp.example.com",
          clientId: "percussion-qa",
          clientSecret: CLIENT_SECRET,
          authorizationEndpoint: "https://idp.example.com/authorize",
          tokenEndpoint: "https://idp.example.com/token",
          jwksUri: "https://idp.example.com/jwks",
          scopes: ["openid", "profile", "email"],
          claimRoleMappings: [
            {
              sourceClaim: "groups",
              externalValue: "qa-editors",
              roleName: "Editor",
            },
          ],
        },
      },
    );
    ensureOk(saved, "create QA OIDC provider");
    expect(saved.text).not.toContain(CLIENT_SECRET);
  });

  test.afterAll(async () => {
    try {
      if (adminPage) {
        const deleted = await apiViaPage(
          adminPage,
          "DELETE",
          `/sso/idp-configs/${PROVIDER_ID}`,
        );
        if (!deleted.ok && deleted.status !== 404) {
          console.warn(
            `sso-oidc cleanup delete -> HTTP ${deleted.status} ${deleted.text.slice(0, 200)}`,
          );
        }
      }
    } catch (err) {
      console.warn(`sso-oidc cleanup failed: ${err.message}`);
    } finally {
      await adminContext?.close().catch((err) => {
        console.warn(`sso-oidc admin context close failed: ${err.message}`);
      });
    }
  });

  test("shows the OIDC button and starts PKCE S256 with state and nonce", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext();
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // Capture the same-origin login-start 302 Location. Do NOT use
    // page.route on the cross-origin authorize URL: behind a sandbox
    // proxy the browser's navigation to idp.example.com fails with
    // ERR_TUNNEL_CONNECTION_FAILED and the route handler never fires,
    // while this 302 response is emitted before that follow-on
    // navigation is attempted.
    let authorizeLocation = null;
    page.on("response", (res) => {
      try {
        if (
          res.status() === 302 &&
          res.url().includes(`/auth/sso/${PROVIDER_ID}/login`)
        ) {
          const location = res.headers()["location"];
          if (location) {
            authorizeLocation = location;
          }
        }
      } catch (err) {
        console.warn(
          `sso-oidc login-start response capture failed: ${err.message}`,
        );
      }
    });

    try {
      await page.goto(`${BASE_URL}/Rhythmyx/login`, {
        waitUntil: "domcontentloaded",
      });
      await expect(page.getByTestId("perc-login-form")).toBeVisible({
        timeout: 30_000,
      });
      const button = page.getByTestId(`perc-login-sso-${PROVIDER_ID}`);
      await expect(button).toBeVisible({ timeout: 30_000 });
      await expect(button).toContainText("QA OIDC");
      await page.screenshot({
        path: "test-results/live-proof-8979-login-sso-oidc.png",
      });

      await button.click();
      await expect
        .poll(() => authorizeLocation, { timeout: 30_000 })
        .toBeTruthy();

      const url = new URL(authorizeLocation);
      expect(url.pathname).toBe("/authorize");
      expect(url.searchParams.get("response_type")).toBe("code");
      expect(url.searchParams.get("client_id")).toBe("percussion-qa");
      expect(url.searchParams.get("code_challenge_method")).toBe("S256");
      expect((url.searchParams.get("code_challenge") || "").length).toBeGreaterThanOrEqual(43);
      expect((url.searchParams.get("state") || "").length).toBeGreaterThanOrEqual(20);
      expect((url.searchParams.get("nonce") || "").length).toBeGreaterThanOrEqual(20);
      expect(url.searchParams.get("redirect_uri") || "").toContain(
        `/auth/sso/${PROVIDER_ID}/callback`,
      );
      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test("rejects an unknown callback state without issuing a session", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await page.goto(
        `${BASE_URL}/Rhythmyx/auth/sso/${PROVIDER_ID}/callback?code=qa-code&state=unknownStateValue0123456789AB`,
        { waitUntil: "domcontentloaded" },
      );
      await expect(page.getByTestId("perc-login-form")).toBeVisible({
        timeout: 30_000,
      });
      expect(page.url()).toContain("/login?j_error=");

      // No session was issued: the protected home surface bounces to login.
      await page.goto(`${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=home`, {
        waitUntil: "domcontentloaded",
      });
      await expect(page.getByTestId("perc-login-form")).toBeVisible({
        timeout: 30_000,
      });
    } finally {
      await context.close();
    }
  });
});
