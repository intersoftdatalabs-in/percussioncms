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
 * Login-page SSO UX, break-glass, and account-linking entry points (#8981, parent #8977):
 * enabled OIDC *and* SAML providers render type-correct sign-in buttons; flipping a
 * provider to SSO_ONLY hides the local form behind the explicit break-glass route (the
 * form returns on demand — server-side Admin-role enforcement is covered by Java tests);
 * the profile security section offers authenticated-session linking handshakes.
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/login-sso-breakglass-linking.spec.js
 *   npm run test:surface -- --tag sso-breakglass
 *
 * @tag sso-breakglass
 * @tag login
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const SUFFIX = Date.now();
const OIDC_PROVIDER_ID = `qa-bg-oidc-${SUFFIX}`;
const SAML_PROVIDER_ID = `qa-bg-saml-${SUFFIX}`;
const CLIENT_SECRET = "qa-bg-secret-must-not-render";

let adminContext;
let adminPage;

async function apiViaPage(page, method, path, body) {
  return page.evaluate(
    async ({ baseUrl, method: httpMethod, apiPath, payload }) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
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

function oidcBody(policy) {
  return {
    SsoIdpConfig: {
      id: OIDC_PROVIDER_ID,
      displayName: "QA BG OIDC",
      type: "OIDC",
      enabled: true,
      policy,
      jitProvisioningEnabled: true,
      issuer: "https://idp.example.com",
      clientId: "percussion-qa",
      clientSecret: CLIENT_SECRET,
      authorizationEndpoint: "https://idp.example.com/authorize",
      tokenEndpoint: "https://idp.example.com/token",
      jwksUri: "https://idp.example.com/jwks",
      scopes: ["openid", "profile", "email"],
      claimRoleMappings: [
        { sourceClaim: "groups", externalValue: "qa-editors", roleName: "Editor" },
      ],
    },
  };
}

async function restoreOidcHybrid() {
  if (!adminPage) return;
  const res = await apiViaPage(
    adminPage,
    "PUT",
    `/sso/idp-configs/${OIDC_PROVIDER_ID}`,
    oidcBody("HYBRID"),
  );
  if (!res.ok && res.status !== 404) {
    console.warn(
      `sso-breakglass restore HYBRID -> HTTP ${res.status} ${res.text.slice(0, 200)}`,
    );
  }
}

test.describe("SSO login page, break-glass, and linking (#8981)", () => {
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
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

    const oidc = await apiViaPage(
      adminPage,
      "PUT",
      `/sso/idp-configs/${OIDC_PROVIDER_ID}`,
      oidcBody("HYBRID"),
    );
    ensureOk(oidc, "create QA OIDC provider");
    expect(oidc.text).not.toContain(CLIENT_SECRET);

    const saml = await apiViaPage(adminPage, "PUT", `/sso/idp-configs/${SAML_PROVIDER_ID}`, {
      SsoIdpConfig: {
        id: SAML_PROVIDER_ID,
        displayName: "QA BG SAML",
        type: "SAML",
        enabled: true,
        policy: "HYBRID",
        jitProvisioningEnabled: true,
        entityId: "https://idp.example.com/saml",
        ssoServiceUrl: "https://idp.example.com/saml/sso",
        sloServiceUrl: "https://idp.example.com/saml/slo",
        idpCertificate: "MIICertIdp",
        claimRoleMappings: [
          { sourceClaim: "groups", externalValue: "qa-editors", roleName: "Editor" },
        ],
      },
    });
    ensureOk(saml, "create QA SAML provider");
  });

  test.afterAll(async () => {
    try {
      // Always restore hybrid first so no later spec inherits SSO_ONLY on the shared cell.
      await restoreOidcHybrid();
      for (const providerId of [OIDC_PROVIDER_ID, SAML_PROVIDER_ID]) {
        const deleted = await apiViaPage(
          adminPage,
          "DELETE",
          `/sso/idp-configs/${providerId}`,
        );
        if (!deleted.ok && deleted.status !== 404) {
          console.warn(
            `sso-breakglass cleanup delete ${providerId} -> HTTP ${deleted.status} ${deleted.text.slice(0, 200)}`,
          );
        }
      }
    } catch (err) {
      console.warn(`sso-breakglass cleanup failed: ${err.message}`);
    } finally {
      await adminContext?.close().catch((err) => {
        console.warn(`sso-breakglass admin context close failed: ${err.message}`);
      });
    }
  });

  test("renders OIDC and SAML buttons with protocol-correct hrefs", async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext();
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    try {
      await page.goto(`${BASE_URL}/Rhythmyx/login`, { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("perc-login-form")).toBeVisible({ timeout: 30_000 });

      const oidcButton = page.getByTestId(`perc-login-sso-${OIDC_PROVIDER_ID}`);
      await expect(oidcButton).toBeVisible({ timeout: 30_000 });
      expect(await oidcButton.getAttribute("href")).toContain(
        `/auth/sso/${OIDC_PROVIDER_ID}/login?`,
      );

      const samlButton = page.getByTestId(`perc-login-sso-${SAML_PROVIDER_ID}`);
      await expect(samlButton).toBeVisible({ timeout: 30_000 });
      await expect(samlButton).toContainText("QA BG SAML");
      const samlHref = await samlButton.getAttribute("href");
      expect(samlHref).toContain(`/auth/saml/${SAML_PROVIDER_ID}/login?`);
      expect(samlHref).toContain("sys_redirect=");
      await page.screenshot({
        path: "test-results/live-proof-8981-login-sso-buttons.png",
      });
      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test("SSO_ONLY hides the local form behind the break-glass route", async ({ browser }) => {
    test.setTimeout(120_000);
    const flipped = await apiViaPage(
      adminPage,
      "PUT",
      `/sso/idp-configs/${OIDC_PROVIDER_ID}`,
      oidcBody("SSO_ONLY"),
    );
    ensureOk(flipped, "flip QA OIDC provider to SSO_ONLY");

    const context = await browser.newContext();
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    try {
      await page.goto(`${BASE_URL}/Rhythmyx/login`, { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("perc-login-title")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("perc-login-form")).toHaveCount(0);
      const opener = page.getByTestId("perc-login-break-glass");
      await expect(opener).toBeVisible({ timeout: 30_000 });
      await opener.click();
      await expect(page.getByTestId("perc-login-form")).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId("perc-login-break-glass-hint")).toBeVisible();
      await page.screenshot({
        path: "test-results/live-proof-8981-login-break-glass.png",
      });
      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
      await restoreOidcHybrid();
    }
  });

  test("profile security offers authenticated linking handshakes", async () => {
    test.setTimeout(120_000);
    const page = adminPage;
    await page.goto(`${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=profile&_=${Date.now()}`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByTestId("perc-profile-sso-links")).toBeVisible({
      timeout: 30_000,
    });
    const oidcLink = page.getByTestId(`perc-profile-sso-link-${OIDC_PROVIDER_ID}`);
    await expect(oidcLink).toBeVisible({ timeout: 30_000 });
    expect(await oidcLink.getAttribute("href")).toContain(
      `/auth/sso/${OIDC_PROVIDER_ID}/login?`,
    );
    expect(await oidcLink.getAttribute("href")).toContain("perc_sso_link=1");
    const samlLink = page.getByTestId(`perc-profile-sso-link-${SAML_PROVIDER_ID}`);
    await expect(samlLink).toBeVisible({ timeout: 30_000 });
    expect(await samlLink.getAttribute("href")).toContain(
      `/auth/saml/${SAML_PROVIDER_ID}/login?`,
    );
  });

  test("unlink prompts for step-up on HTTP 428 and retries (#9912)", async () => {
    test.setTimeout(120_000);
    const page = await adminContext.newPage();
    const providerId = `qa-9912-oidc-${SUFFIX}`;
    const pageErrors = [];
    const consoleErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() !== "error") return;
      const text = msg.text();
      // The deliberately intercepted first DELETE answers HTTP 428; Chromium logs
      // that expected step-up signal as a resource-load console error.
      if (text.includes("status of 428")) return;
      consoleErrors.push(text);
    });
    let linked = true;
    let stepUpAnswered = false;
    try {
      // Simulate an enrolled-MFA user with a linked identity: the QA admin has no
      // real link or MFA factor, so list/DELETE are stubbed here. The first DELETE
      // answers HTTP 428 STEP_UP_REQUIRED (same interception pattern as
      // admin-sso-idp.spec.js / admin-scim-provisioning.spec.js), then the inline
      // prompt verifies and the retried DELETE lands.
      await page.route("**/services/sso/account-links**", async (route) => {
        const request = route.request();
        if (request.method() === "GET") {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(
              linked
                ? [
                    {
                      providerId,
                      providerType: "OIDC",
                      subject: "sub-qa-9912",
                      linkedAtEpochMs: Date.now(),
                    },
                  ]
                : [],
            ),
          });
        }
        if (request.method() === "DELETE") {
          if (!stepUpAnswered) {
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
          linked = false;
          return route.fulfill({ status: 204 });
        }
        return route.continue();
      });
      await page.route("**/services/auth/mfa/status", async (route) => {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ProfileMfaStatus: {
              userName: "admin",
              mfaMode: "optional",
              mfaRequired: false,
              totpEnabled: false,
              passkeyCount: 0,
              recoveryCodesRemaining: 0,
              canDisableTotp: false,
              stepUpActive: false,
              stepUpExpiresAt: null,
            },
          }),
        });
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

      await page.goto(
        `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=profile&_=${Date.now()}`,
        { waitUntil: "domcontentloaded" },
      );
      await expect(
        page.getByTestId(`perc-profile-sso-link-row-${providerId}`),
      ).toBeVisible({ timeout: 30_000 });

      await page.getByTestId(`perc-profile-sso-unlink-${providerId}`).click();
      await page.getByTestId(`perc-profile-sso-unlink-${providerId}`).click();

      // The paused unlink prompts inline instead of surfacing a generic error.
      await expect(
        page.getByTestId("perc-profile-sso-links-stepup-input"),
      ).toBeVisible({ timeout: 15_000 });
      await page.screenshot({
        path: "test-results/live-proof-9912-sso-unlink-stepup.png",
      });
      await page.getByTestId("perc-profile-sso-links-stepup-input").fill("123456");
      await page.getByTestId("perc-profile-sso-links-stepup-submit").click();

      // After verification the unlink is retried and the row disappears.
      await expect(
        page.getByTestId("perc-profile-sso-links-stepup-input"),
      ).toHaveCount(0, { timeout: 15_000 });
      await expect(
        page.getByTestId(`perc-profile-sso-link-row-${providerId}`),
      ).toHaveCount(0, { timeout: 15_000 });
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    } finally {
      await page.close();
    }
  });
});
