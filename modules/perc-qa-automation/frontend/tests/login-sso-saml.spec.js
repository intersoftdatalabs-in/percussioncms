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
 * SAML 2.0 SP login surface (#9123, parent #8977 Track A): an enabled SAML provider renders a
 * "Sign in with ..." button on the login page, clicking it starts SP-initiated sign-in
 * (HTTP-Redirect AuthnRequest to the configured IdP SSO URL with single-use RelayState), the
 * SP metadata endpoint serves importable XML, the Admin row offers the metadata download and
 * the SSRF-safe live test, an ACS callback with an unknown RelayState is rejected cleanly back
 * to sign-in without issuing a session, and the SLO endpoint returns an anonymous browser to
 * sign-in.
 *
 * Like login-sso-oidc.spec.js, this spec captures the same-origin 302 `Location` instead of
 * intercepting the cross-origin IdP navigation with `page.route` (sandbox proxies make that
 * navigation fail with ERR_TUNNEL_CONNECTION_FAILED before any handler fires). The
 * signed-assertion ACS round trip against a mock SAML IdP (AuthnRequest signing, assertion
 * signature/Conditions/Audience validation, replay protection) is covered by the Java
 * integration tests (SsoSamlLoginServiceTest); this spec proves every browser-observable hop
 * of AuthnRequest -> ACS -> SLO plus the new metadata/live-test Admin surface.
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/login-sso-saml.spec.js
 *   npm run test:surface -- --tag sso-saml
 *
 * @tag sso-saml
 * @tag login
 */

const { test, expect } = require("@playwright/test");
const { inflateRawSync } = require("node:zlib");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const PROVIDER_ID = `qa-saml-${Date.now()}`;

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

test.describe("SAML login page and SP endpoints (#9123)", () => {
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
          displayName: "QA SAML",
          type: "SAML",
          enabled: true,
          policy: "HYBRID",
          jitProvisioningEnabled: true,
          entityId: "https://idp.example.com/saml",
          ssoServiceUrl: "https://idp.example.com/saml/sso",
          sloServiceUrl: "https://idp.example.com/saml/slo",
          idpCertificate: "MIICertIdp",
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
    ensureOk(saved, "create QA SAML provider");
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
            `sso-saml cleanup delete -> HTTP ${deleted.status} ${deleted.text.slice(0, 200)}`,
          );
        }
      }
    } catch (err) {
      console.warn(`sso-saml cleanup failed: ${err.message}`);
    } finally {
      await adminContext?.close().catch((err) => {
        console.warn(`sso-saml admin context close failed: ${err.message}`);
      });
    }
  });

  test("shows the SAML button and starts Redirect-binding AuthnRequest sign-in", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext();
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // Capture the same-origin login-start 302 Location (see header note).
    let authnLocation = null;
    page.on("response", (res) => {
      try {
        if (
          res.status() === 302 &&
          res.url().includes(`/auth/saml/${PROVIDER_ID}/login`)
        ) {
          const location = res.headers()["location"];
          if (location) {
            authnLocation = location;
          }
        }
      } catch (err) {
        console.warn(
          `sso-saml login-start response capture failed: ${err.message}`,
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
      await expect(button).toContainText("QA SAML");
      await page.screenshot({
        path: "test-results/live-proof-9123-login-sso-saml.png",
      });

      await button.click();
      await expect
        .poll(() => authnLocation, { timeout: 30_000 })
        .toBeTruthy();

      const url = new URL(authnLocation);
      expect(url.hostname).toBe("idp.example.com");
      expect(url.pathname).toBe("/saml/sso");

      // HTTP-Redirect binding: SAMLRequest is raw-DEFLATE + Base64 + URL-encoded.
      const samlRequest = url.searchParams.get("SAMLRequest");
      expect((samlRequest || "").length).toBeGreaterThan(40);
      const authnXml = inflateRawSync(
        Buffer.from(samlRequest, "base64"),
      ).toString("utf8");
      expect(authnXml).toContain("AuthnRequest");
      expect(authnXml).toContain(
        `/auth/saml/${PROVIDER_ID}/acs`,
      );
      expect(authnXml).toMatch(/ID="[^"]+"/);
      expect((url.searchParams.get("RelayState") || "").length).toBeGreaterThanOrEqual(20);
      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test("serves SP metadata and offers download + live test in Admin (#9123)", async () => {
    test.setTimeout(120_000);

    const metadata = await adminPage.evaluate(async ({ baseUrl, providerId }) => {
      const res = await fetch(
        `${baseUrl}/Rhythmyx/auth/saml/${providerId}/metadata`,
        { credentials: "same-origin" },
      );
      return { status: res.status, ok: res.ok, text: await res.text() };
    }, { baseUrl: BASE_URL, providerId: PROVIDER_ID });
    expect(metadata.status).toBe(200);
    expect(metadata.text).toContain("EntityDescriptor");
    // SP entityID is derived from the request base URL + provider id (not the IdP entityID).
    expect(metadata.text).toContain(`/auth/saml/${PROVIDER_ID}"`);
    expect(metadata.text).toContain(`/auth/saml/${PROVIDER_ID}/acs`);

    await adminPage.goto(
      `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=sso&_=${Date.now()}`,
      { waitUntil: "domcontentloaded" },
    );
    const link = adminPage.getByTestId(`sso-idp-metadata-${PROVIDER_ID}`);
    await expect(link).toBeVisible({ timeout: 30_000 });
    expect(await link.getAttribute("href")).toContain(
      `/auth/saml/${PROVIDER_ID}/metadata`,
    );
    await expect(
      adminPage.getByTestId(`sso-idp-test-live-${PROVIDER_ID}`),
    ).toBeVisible();

    // Live probe against the unroutable example IdP must fail safely (never hang, never
    // follow a redirect, never echo a body) while the local test stays valid.
    const live = await apiViaPage(
      adminPage,
      "POST",
      `/sso/idp-configs/${PROVIDER_ID}/test?live=true`,
    );
    ensureOk(live, "live SAML probe");
    const liveBody = JSON.parse(live.text);
    const liveResult =
      liveBody.SsoIdpConfigTestResult || liveBody;
    expect(liveResult.live).toBe(true);
    expect(liveResult.valid).toBe(false);
    expect(JSON.stringify(liveResult.messages || [])).toMatch(
      /Live check failed/,
    );
  });

  test("imports IdP metadata XML and repopulates provider fields (#9193)", async () => {
    test.setTimeout(120_000);
    // Mock-only certificate (generated for QA, signs nothing): the metadata import validates
    // that each signing certificate is parseable X.509.
    const certBase64 = "MIIC7DCCAdSgAwIBAgIUcyWPSCm7uDlq7+eavOkwaykLvlMwDQYJKoZIhvcNAQELBQAwFjEUMBIGA1UEAwwLUUEgU0FNTCBJZFAwHhcNMjYxMjI2MTgzMjIxWhcNMzYxMjIzMTgzMjIxWjAWMRQwEgYDVQQDDAtRQSBTQU1MIElkUDCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBAKPpbj5gSByvHp0KS5u6qjZ3CknKrWIHex1kjEL8sSPI2LL8L0oWZ4Ha2mFv0g5sjQ+aCgLSU851OERg8cLPJIjICo/hjTgsMyQehBhZElSAAHyT5kWKGq167QvqYZ6tEhWGfAh1gFYVOj/sDzcCzKtm9fWV40KJUY3NaBFkaivA8LrUnlKai3tZhh6jgAvlpEhOKgn5bVKYpy02NSGwAGvJ2q7JGmFlV0R9krky5wCw3PMIZ64cyph79R4VaVc8zJ0XW230FFcndgr3RH6elvXNcmOWa0+wfulCL5Qvi6wLAP/e0cFG0RsPco6N1qBVEofywbv3qiwK6VkK+vfsOscCAwEAAaMyMDAwHQYDVR0OBBYEFCJbGlVDAenfJP9KakicwcrCrRRlMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBADgYyFOrC5Ys1HyCf+JiUKhYLMp0UQwosMCCHjHzgs1kOFzbo7zDH+1NxvvDL7CeBTSp2FfhWlnd0085RuD6lEwdoWj4A2m+6fvgV1iFNVH9ABn9vxaLZVWcYvfqztXIxpUawDFs67YxanJzng1qW4G6/Ig5nXt3TwAuo1PZo5WiaYThlCbTt8u24v2E8h90IN3chbO/3hRFbzHL2b8wdfwMDxAtDkdfv+4Dyz9q1ntD8VHsWuirzyi2T2HBjWXI8ewxFWEKH2HzQMWCcNizb/BCk5o4s2W2EekFJCy1cppSKn92gR2KUNWgbkdCqPbWKZWct3TCyMvNkpUoiCZ4DBQ=";
    const metadataXml =
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<md:EntityDescriptor xmlns:md="urn:oasis:names:tc:SAML:2.0:metadata" entityID="https://idp.example.com/imported-saml">' +
      '<md:IdPSSODescriptor protocolSupportEnumeration="urn:oasis:names:tc:SAML:2.0:protocol">' +
      '<md:KeyDescriptor use="signing"><ds:KeyInfo xmlns:ds="http://www.w3.org/2000/09/xmldsig#">' +
      "<ds:X509Data><ds:X509Certificate>" + certBase64 + "</ds:X509Certificate></ds:X509Data>" +
      "</ds:KeyInfo></md:KeyDescriptor>" +
      '<md:SingleLogoutService Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST" Location="https://idp.example.com/imported-saml/slo"/>' +
      '<md:SingleSignOnService Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST" Location="https://idp.example.com/imported-saml/sso"/>' +
      "</md:IdPSSODescriptor></md:EntityDescriptor>";

    await adminPage.goto(
      `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=sso&_=${Date.now()}`,
      { waitUntil: "domcontentloaded" },
    );
    await adminPage.getByTestId(`sso-idp-edit-${PROVIDER_ID}`).click();
    await adminPage.getByTestId("sso-idp-metadata-xml").fill(metadataXml);
    await adminPage.getByTestId("sso-idp-metadata-import-btn").click();

    await expect(
      adminPage.getByTestId("sso-idp-notice"),
    ).toContainText(/imported/i, { timeout: 30_000 });
    await expect(adminPage.getByTestId("sso-idp-entity-id")).toHaveValue(
      "https://idp.example.com/imported-saml",
    );
    await expect(adminPage.getByTestId("sso-idp-sso-url")).toHaveValue(
      "https://idp.example.com/imported-saml/sso",
    );
    await expect(adminPage.getByTestId("sso-idp-slo-url")).toHaveValue(
      "https://idp.example.com/imported-saml/slo",
    );
    const certValue = await adminPage.getByTestId("sso-idp-idp-cert").inputValue();
    expect(certValue).toContain(certBase64.slice(0, 40));

    // XXE-bearing documents are rejected without changing the stored provider.
    const xxe = await apiViaPage(
      adminPage,
      "POST",
      `/sso/idp-configs/${PROVIDER_ID}/metadata/import`,
      {
        SsoSamlMetadataImportRequest: {
          metadataXml:
            '<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><foo/>',
        },
      },
    );
    expect(xxe.ok).toBe(false);
    expect(xxe.status).toBe(400);
  });

  test("returns cleanly to sign-in on an SLO LogoutResponse return (#9193)", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      const logoutResponseXml =
        '<samlp:LogoutResponse xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" ' +
        'xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="_qaLogoutResp1" Version="2.0">' +
        "<saml:Issuer>https://idp.example.com/imported-saml</saml:Issuer>" +
        '<samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>' +
        "</samlp:LogoutResponse>";
      const encoded = Buffer.from(logoutResponseXml, "utf8").toString("base64");
      await page.goto(
        `${BASE_URL}/Rhythmyx/auth/saml/${PROVIDER_ID}/slo?SAMLResponse=${encodeURIComponent(encoded)}`,
        { waitUntil: "domcontentloaded" },
      );
      await expect(page.getByTestId("perc-login-form")).toBeVisible({
        timeout: 30_000,
      });
    } finally {
      await context.close();
    }
  });

  test("rejects an ACS callback with unknown RelayState without issuing a session", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await page.goto(`${BASE_URL}/Rhythmyx/login`, {
        waitUntil: "domcontentloaded",
      });
      await expect(page.getByTestId("perc-login-form")).toBeVisible({
        timeout: 30_000,
      });

      const acs = await page.evaluate(async ({ baseUrl, providerId }) => {
        const body = new URLSearchParams({
          SAMLResponse: "garbage-not-a-saml-response",
          RelayState: "unknownRelayStateValue0123456789AB",
        });
        const res = await fetch(
          `${baseUrl}/Rhythmyx/auth/saml/${providerId}/acs`,
          {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            credentials: "same-origin",
            body: body.toString(),
          },
        );
        return { status: res.status, url: res.url };
      }, { baseUrl: BASE_URL, providerId: PROVIDER_ID });
      expect(acs.url).toContain("/login?j_error=");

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

  test("SLO without a session returns cleanly to sign-in", async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await page.goto(
        `${BASE_URL}/Rhythmyx/auth/saml/${PROVIDER_ID}/slo`,
        { waitUntil: "domcontentloaded" },
      );
      await expect(page.getByTestId("perc-login-form")).toBeVisible({
        timeout: 30_000,
      });
    } finally {
      await context.close();
    }
  });
});
