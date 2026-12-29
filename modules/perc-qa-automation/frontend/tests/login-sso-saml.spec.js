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

// ---------------------------------------------------------------------------
// EncryptedAssertion variants (#9376, parent #8977): a pure-Node mock IdP
// (tests/helpers/mock-saml-idp.js) emits enterprise-IdP encrypted responses and
// each variant completes a real SP-initiated round trip in the H2 QA cell:
// login-start redirect (request ID + RelayState captured in-browser) -> mock
// SAMLResponse POSTed to the ACS from the same browser context -> session
// issued, JIT user provisioned, groups -> Editor role mapping applied.
// The literal legacy rsa-oaep-mgf1p form with omitted DigestMethod/MGF
// parameters resolves to SHA-1 defaults and is REJECTED fail-closed by the
// production allowlist (#9272); that rejection is asserted explicitly below
// instead of weakening the server crypto posture for a test fixture.
// Surface-filtered only:
//   npm run test:surface -- --path tests/login-sso-saml.spec.js
// ---------------------------------------------------------------------------

const mockSamlIdp = require("./helpers/mock-saml-idp");

const ENC_PROVIDER_ID = `qa-saml-enc-${Date.now()}`;
const ENC_ENTITY_ID = "https://idp.example.com/saml";
// Run-specific NameID: every suite load JIT-provisions a brand-new user, so the
// provisioning proof cannot pass vacuously against an account a prior run left
// behind (and teardown deletes the account again; Codex P2, #9376 review).
const ENC_NAME_ID = `qaenc${Date.now()}`;

let encMaterial;
let encAdminContext;
let encAdminPage;

test.describe("SAML EncryptedAssertion variants (#9376)", () => {
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    encMaterial = mockSamlIdp.createMockSamlMaterial();
    encAdminContext = await browser.newContext();
    encAdminPage = await encAdminContext.newPage();
    await loginAsAdmin(encAdminPage);
    await encAdminPage.goto(
      `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=sso&_=${Date.now()}`,
      { waitUntil: "domcontentloaded" },
    );
    await expect(
      encAdminPage.getByTestId("perc-sso-idp-section"),
    ).toBeVisible({ timeout: 30_000 });

    const saved = await apiViaPage(
      encAdminPage,
      "PUT",
      `/sso/idp-configs/${ENC_PROVIDER_ID}`,
      {
        SsoIdpConfig: {
          id: ENC_PROVIDER_ID,
          displayName: "QA SAML Encrypted",
          type: "SAML",
          enabled: true,
          policy: "HYBRID",
          jitProvisioningEnabled: true,
          entityId: ENC_ENTITY_ID,
          ssoServiceUrl: "https://idp.example.com/saml/sso",
          sloServiceUrl: "https://idp.example.com/saml/slo",
          idpCertificate: encMaterial.idp.certificate.pem,
          encryptionCertificate: encMaterial.spEncryption.certificate.pem,
          encryptionPrivateKey: encMaterial.spEncryption.privateKeyPem,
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
    ensureOk(saved, "create QA SAML encrypted provider");
  });

  test.afterAll(async () => {
    try {
      if (encAdminPage) {
        // Remove the JIT-provisioned user too, so no run-specific account or
        // role survives the suite (Codex P2, #9376 review).
        const deletedUser = await apiViaPage(
          encAdminPage,
          "DELETE",
          `/users/${ENC_NAME_ID}`,
        );
        if (!deletedUser.ok && deletedUser.status !== 404) {
          console.warn(
            `sso-saml-enc cleanup user delete -> HTTP ${deletedUser.status} ${deletedUser.text.slice(0, 200)}`,
          );
        }
        const deleted = await apiViaPage(
          encAdminPage,
          "DELETE",
          `/sso/idp-configs/${ENC_PROVIDER_ID}`,
        );
        if (!deleted.ok && deleted.status !== 404) {
          console.warn(
            `sso-saml-enc cleanup delete -> HTTP ${deleted.status} ${deleted.text.slice(0, 200)}`,
          );
        }
      }
    } catch (err) {
      console.warn(`sso-saml-enc cleanup failed: ${err.message}`);
    } finally {
      await encAdminContext?.close().catch((err) => {
        console.warn(`sso-saml-enc admin context close failed: ${err.message}`);
      });
    }
  });

  // One full SP-initiated round trip for a variant: start login in a fresh
  // context, capture the AuthnRequest redirect, forge the mock IdP response,
  // and POST it to the ACS from the same context (correlation cookie intact).
  async function runEncryptedVariant(browser, variantName) {
    test.setTimeout(180_000);
    const context = await browser.newContext();
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    let authnLocation = null;
    page.on("response", (res) => {
      try {
        if (
          res.status() === 302 &&
          res.url().includes(`/auth/saml/${ENC_PROVIDER_ID}/login`)
        ) {
          const location = res.headers()["location"];
          if (location) authnLocation = location;
        }
      } catch (err) {
        console.warn(
          `sso-saml-enc login-start capture failed: ${err.message}`,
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
      await page.getByTestId(`perc-login-sso-${ENC_PROVIDER_ID}`).click();
      await expect
        .poll(() => authnLocation, { timeout: 30_000 })
        .toBeTruthy();

      const started = new URL(authnLocation);
      const authnXml = inflateRawSync(
        Buffer.from(started.searchParams.get("SAMLRequest") || "", "base64"),
      ).toString("utf8");
      const requestId = (authnXml.match(/ID="([^"]+)"/) || [])[1];
      const relayState = started.searchParams.get("RelayState") || "";
      expect(requestId).toBeTruthy();
      expect(relayState.length).toBeGreaterThanOrEqual(20);

      // Destination/Audience must equal the server-derived SP endpoints (which
      // honor auth.publicBaseUrl when configured); take the ACS URL straight
      // from the AuthnRequest the SP just issued instead of guessing BASE_URL.
      const acsUrl = (
        authnXml.match(/AssertionConsumerServiceURL="([^"]+)"/) || []
      )[1];
      expect(acsUrl).toBeTruthy();
      const spEntity = acsUrl.replace(/\/acs$/, "");
      const { xml, base64: samlResponseBase64 } =
        mockSamlIdp.buildSamlResponse(
        {
          issuer: ENC_ENTITY_ID,
          destination: `${spEntity}/acs`,
          audience: spEntity,
          recipient: `${spEntity}/acs`,
          inResponseTo: requestId,
          nameId: ENC_NAME_ID,
          attributes: {
            groups: ["qa-editors"],
            email: [`${ENC_NAME_ID}@example.com`],
            displayName: ["QA Encrypted 9376"],
          },
        },
        encMaterial,
        variantName,
      );
      expect(xml).toContain("EncryptedAssertion");
      expect(xml).not.toContain(ENC_NAME_ID);

      // The browser is now navigating to the unroutable example IdP; return to
      // the same-origin login page in the same context and POST to the ACS.
      await page.goto(`${BASE_URL}/Rhythmyx/login`, {
        waitUntil: "domcontentloaded",
      });
      const acs = await page.evaluate(
        async ({ baseUrl, providerId, samlResponseBase64, relay }) => {
          const body = new URLSearchParams({
            SAMLResponse: samlResponseBase64,
            RelayState: relay,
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
        },
        {
          baseUrl: BASE_URL,
          providerId: ENC_PROVIDER_ID,
          samlResponseBase64,
          relay: relayState,
        },
      );
      return { page, context, pageErrors, acs };
    } catch (err) {
      await context
        .close()
        .catch((closeErr) =>
          console.warn(`sso-saml-enc error-path close failed: ${closeErr.message}`),
        );
      throw err;
    }
  }

  async function expectSignedIn(page, variantName) {
    await page.goto(
      `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=home&_=${Date.now()}`,
      { waitUntil: "domcontentloaded" },
    );
    await expect(page.getByTestId("perc-spa-user-menu")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("perc-login-form")).toHaveCount(0);

    // User/role mapping proof via the admin REST surface: the JIT-provisioned
    // NameID user exists and carries the Editor role mapped from groups.
    const userRes = await apiViaPage(
      encAdminPage,
      "GET",
      `/users/${ENC_NAME_ID}`,
    );
    ensureOk(userRes, `fetch JIT user after ${variantName}`);
    const user = JSON.parse(userRes.text).User || JSON.parse(userRes.text);
    expect(user.userName).toBe(ENC_NAME_ID);
    expect(user.roles || []).toContain("Editor");

    await page.screenshot({
      path: `test-results/live-proof-9376-saml-encrypted-${variantName}.png`,
    });
  }

  test("AES-256-GCM + RSA-OAEP-SHA256 encrypted assertion signs in (#9376)", async ({
    browser,
  }) => {
    const { page, context, pageErrors, acs } = await runEncryptedVariant(
      browser,
      "gcm-oaep-sha256",
    );
    try {
      expect(acs.url).not.toContain("j_error");
      await expectSignedIn(page, "gcm-oaep-sha256");
      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test("AES-CBC + legacy rsa-oaep-mgf1p (explicit SHA-256 params) signs in (#9376)", async ({
    browser,
  }) => {
    const { page, context, pageErrors, acs } = await runEncryptedVariant(
      browser,
      "cbc-legacy-oaep-explicit",
    );
    try {
      expect(acs.url).not.toContain("j_error");
      await expectSignedIn(page, "cbc-legacy-oaep-explicit");
      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test("legacy rsa-oaep-mgf1p with omitted params (SHA-1 defaults) is rejected fail-closed (#9376)", async ({
    browser,
  }) => {
    const { page, context, acs } = await runEncryptedVariant(
      browser,
      "cbc-legacy-oaep-omitted",
    );
    try {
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

  test("response-signed encrypted assertion signs in (#9376)", async ({
    browser,
  }) => {
    const { page, context, pageErrors, acs } = await runEncryptedVariant(
      browser,
      "response-signed-gcm",
    );
    try {
      expect(acs.url).not.toContain("j_error");
      await expectSignedIn(page, "response-signed-gcm");
      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test("multiple EncryptedKeys during rollover signs in via the configured key (#9376)", async ({
    browser,
  }) => {
    const { page, context, pageErrors, acs } = await runEncryptedVariant(
      browser,
      "gcm-multi-key-rollover",
    );
    try {
      expect(acs.url).not.toContain("j_error");
      await expectSignedIn(page, "gcm-multi-key-rollover");
      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });
});

// ---------------------------------------------------------------------------
// IdP-initiated (unsolicited) SSO (#9363, parent #8977): a provider that opted
// in via allowIdpInitiated accepts a SAMLResponse POSTed directly to the ACS
// with no preceding SP login start (no pending state, no correlation cookie,
// no InResponseTo at either layer), honors only same-origin relative
// RelayState targets, and still rejects replayed assertions. A provider
// without the opt-in rejects the identical unsolicited POST fail-closed.
// Surface-filtered only:
//   npm run test:surface -- --path tests/login-sso-saml.spec.js
// ---------------------------------------------------------------------------

const IDP_INIT_PROVIDER_ID = `qa-saml-idpinit-${Date.now()}`;
const IDP_OFF_PROVIDER_ID = `qa-saml-idpoff-${Date.now()}`;
const IDP_INIT_NAME_ID = `qaidpinit${Date.now()}`;
const IDP_OFF_NAME_ID = `qaidpoff${Date.now()}`;

let idpInitMaterial;
let idpInitAdminContext;
let idpInitAdminPage;
const idpInitAcsByProvider = new Map();

async function idpInitAcsEndpoints(providerId) {
  if (!idpInitAcsByProvider.has(providerId)) {
    const metadata = await idpInitAdminPage.evaluate(
      async ({ baseUrl, providerId: pid }) => {
        const res = await fetch(
          `${baseUrl}/Rhythmyx/auth/saml/${pid}/metadata`,
          { credentials: "same-origin" },
        );
        return { status: res.status, text: await res.text() };
      },
      { baseUrl: BASE_URL, providerId },
    );
    expect(metadata.status).toBe(200);
    const acsUrl = (
      metadata.text.match(/AssertionConsumerService[^>]*Location="([^"]+)"/) || []
    )[1];
    const spEntity = (
      metadata.text.match(/EntityDescriptor[^>]*entityID="([^"]+)"/) || []
    )[1];
    expect(acsUrl).toBeTruthy();
    expect(spEntity).toBeTruthy();
    idpInitAcsByProvider.set(providerId, { acsUrl, spEntity });
  }
  return idpInitAcsByProvider.get(providerId);
}

async function postUnsolicitedSaml(page, providerId, nameId, relayState) {
  const { acsUrl, spEntity } = await idpInitAcsEndpoints(providerId);
  const { base64 } = mockSamlIdp.buildPlainSamlResponse(
    {
      issuer: ENC_ENTITY_ID,
      destination: acsUrl,
      audience: spEntity,
      recipient: acsUrl,
      inResponseTo: null,
      nameId,
      attributes: {
        groups: ["qa-editors"],
        email: [`${nameId}@example.com`],
        displayName: ["QA IdP-initiated 9363"],
      },
    },
    idpInitMaterial,
  );
  const acs = await page.evaluate(
    async ({ baseUrl, providerId: pid, samlResponseBase64, relay }) => {
      const body = new URLSearchParams({ SAMLResponse: samlResponseBase64 });
      if (relay != null) body.set("RelayState", relay);
      const res = await fetch(`${baseUrl}/Rhythmyx/auth/saml/${pid}/acs`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        credentials: "same-origin",
        body: body.toString(),
      });
      return { status: res.status, url: res.url };
    },
    {
      baseUrl: BASE_URL,
      providerId,
      samlResponseBase64: base64,
      relay: relayState,
    },
  );
  return { acs, samlResponseBase64: base64 };
}

test.describe("SAML IdP-initiated SSO opt-in (#9363)", () => {
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    idpInitMaterial = mockSamlIdp.createMockSamlMaterial();
    idpInitAdminContext = await browser.newContext();
    idpInitAdminPage = await idpInitAdminContext.newPage();
    await loginAsAdmin(idpInitAdminPage);
    await idpInitAdminPage.goto(
      `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=sso&_=${Date.now()}`,
      { waitUntil: "domcontentloaded" },
    );
    await expect(
      idpInitAdminPage.getByTestId("perc-sso-idp-section"),
    ).toBeVisible({ timeout: 30_000 });

    for (const [providerId, allow] of [
      [IDP_INIT_PROVIDER_ID, true],
      [IDP_OFF_PROVIDER_ID, false],
    ]) {
      const saved = await apiViaPage(
        idpInitAdminPage,
        "PUT",
        `/sso/idp-configs/${providerId}`,
        {
          SsoIdpConfig: {
            id: providerId,
            displayName: "QA SAML IdP-initiated",
            type: "SAML",
            enabled: true,
            policy: "HYBRID",
            jitProvisioningEnabled: true,
            allowIdpInitiated: allow,
            entityId: ENC_ENTITY_ID,
            ssoServiceUrl: "https://idp.example.com/saml/sso",
            sloServiceUrl: "https://idp.example.com/saml/slo",
            idpCertificate: idpInitMaterial.idp.certificate.pem,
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
      ensureOk(saved, `create QA SAML idp-initiated provider ${providerId}`);
    }
  });

  test.afterAll(async () => {
    try {
      if (idpInitAdminPage) {
        const deletedUser = await apiViaPage(
          idpInitAdminPage,
          "DELETE",
          `/users/${IDP_INIT_NAME_ID}`,
        );
        if (!deletedUser.ok && deletedUser.status !== 404) {
          console.warn(
            `sso-saml-idpinit cleanup user delete -> HTTP ${deletedUser.status} ${deletedUser.text.slice(0, 200)}`,
          );
        }
        for (const providerId of [IDP_INIT_PROVIDER_ID, IDP_OFF_PROVIDER_ID]) {
          const deleted = await apiViaPage(
            idpInitAdminPage,
            "DELETE",
            `/sso/idp-configs/${providerId}`,
          );
          if (!deleted.ok && deleted.status !== 404) {
            console.warn(
              `sso-saml-idpinit cleanup delete ${providerId} -> HTTP ${deleted.status} ${deleted.text.slice(0, 200)}`,
            );
          }
        }
      }
    } catch (err) {
      console.warn(`sso-saml-idpinit cleanup failed: ${err.message}`);
    } finally {
      await idpInitAdminContext
        ?.close()
        .catch((err) =>
          console.warn(`sso-saml-idpinit context close failed: ${err.message}`),
        );
    }
  });

  test("opted-in provider accepts unsolicited assertion, honors safe RelayState, rejects replay (#9363)", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext();
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    try {
      // No SP login start in this browser: no pending state, no correlation cookie.
      await page.goto(`${BASE_URL}/Rhythmyx/login`, {
        waitUntil: "domcontentloaded",
      });
      await expect(page.getByTestId("perc-login-form")).toBeVisible({
        timeout: 30_000,
      });
      const { acs, samlResponseBase64 } = await postUnsolicitedSaml(
        page,
        IDP_INIT_PROVIDER_ID,
        IDP_INIT_NAME_ID,
        "/cm/app/spa.jsp?entry=home",
      );
      expect(acs.url).not.toContain("j_error");
      expect(acs.url).toContain("entry=home");

      // Replaying the identical assertion is rejected fail-closed.
      const replay = await page.evaluate(
        async ({ baseUrl, providerId, samlResponseBase64: samlResponse }) => {
          const body = new URLSearchParams({
            SAMLResponse: samlResponse,
            RelayState: "/cm/app/spa.jsp?entry=home",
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
        },
        {
          baseUrl: BASE_URL,
          providerId: IDP_INIT_PROVIDER_ID,
          samlResponseBase64,
        },
      );
      expect(replay.url).toContain("j_error");

      await page.goto(
        `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=home&_=${Date.now()}`,
        { waitUntil: "domcontentloaded" },
      );
      await expect(page.getByTestId("perc-spa-user-menu")).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.getByTestId("perc-login-form")).toHaveCount(0);
      await page.screenshot({
        path: "test-results/live-proof-9363-saml-idp-initiated.png",
      });
      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test("hostile RelayState falls back to CMS home but still signs in (#9363)", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await page.goto(`${BASE_URL}/Rhythmyx/login`, {
        waitUntil: "domcontentloaded",
      });
      await expect(page.getByTestId("perc-login-form")).toBeVisible({
        timeout: 30_000,
      });
      const { acs } = await postUnsolicitedSaml(
        page,
        IDP_INIT_PROVIDER_ID,
        IDP_INIT_NAME_ID,
        "https://evil.example.com/phish",
      );
      expect(acs.url).not.toContain("evil.example.com");
      expect(acs.url).not.toContain("j_error");
      expect(acs.url).toContain("/cm/app/");
    } finally {
      await context.close();
    }
  });

  test("non-opted-in provider rejects unsolicited assertion fail-closed (#9363)", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await page.goto(`${BASE_URL}/Rhythmyx/login`, {
        waitUntil: "domcontentloaded",
      });
      await expect(page.getByTestId("perc-login-form")).toBeVisible({
        timeout: 30_000,
      });
      const { acs } = await postUnsolicitedSaml(
        page,
        IDP_OFF_PROVIDER_ID,
        IDP_OFF_NAME_ID,
        "/cm/app/spa.jsp?entry=home",
      );
      expect(acs.url).toContain("/login?j_error=");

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
  test("admin toggle warns while enabled, persists on save, and disables again (#9363)", async () => {
    test.setTimeout(180_000);
    await idpInitAdminPage.goto(
      `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=sso&_=${Date.now()}`,
      { waitUntil: "domcontentloaded" },
    );
    await expect(
      idpInitAdminPage.getByTestId(`sso-idp-row-${IDP_OFF_PROVIDER_ID}`),
    ).toBeVisible({ timeout: 30_000 });

    // The non-opted-in provider edits with the toggle off and no warning.
    await idpInitAdminPage.getByTestId(`sso-idp-edit-${IDP_OFF_PROVIDER_ID}`).click();
    const toggle = idpInitAdminPage.getByTestId("sso-idp-allow-idp-initiated");
    const warning = idpInitAdminPage.getByTestId(
      "sso-idp-allow-idp-initiated-warning",
    );
    await expect(toggle).not.toBeChecked();
    await expect(warning).toHaveCount(0);

    // Ticking the toggle shows the CSRF/security warning.
    await toggle.check();
    await expect(warning).toBeVisible({ timeout: 30_000 });
    await expect(warning).toContainText(/Security warning/);
    await idpInitAdminPage.screenshot({
      path: "test-results/live-proof-9363-saml-idp-toggle.png",
    });

    // Save and reopen: the opt-in persisted.
    await idpInitAdminPage.getByTestId("sso-idp-save").click();
    await expect(
      idpInitAdminPage.getByTestId(`sso-idp-row-${IDP_OFF_PROVIDER_ID}`),
    ).toBeVisible({ timeout: 30_000 });
    await idpInitAdminPage.getByTestId(`sso-idp-edit-${IDP_OFF_PROVIDER_ID}`).click();
    await expect(toggle).toBeChecked();
    await expect(warning).toBeVisible();

    // Unticking and saving disables it again; the warning disappears on reopen.
    await toggle.uncheck();
    await expect(warning).toHaveCount(0);
    await idpInitAdminPage.getByTestId("sso-idp-save").click();
    await expect(
      idpInitAdminPage.getByTestId(`sso-idp-row-${IDP_OFF_PROVIDER_ID}`),
    ).toBeVisible({ timeout: 30_000 });
    await idpInitAdminPage.getByTestId(`sso-idp-edit-${IDP_OFF_PROVIDER_ID}`).click();
    await expect(toggle).not.toBeChecked();
    await expect(warning).toHaveCount(0);
    await idpInitAdminPage.getByTestId("sso-idp-cancel").click();
  });

});
