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
 * Admin SSO Providers tab (#8978, parent #8977 Track A): create an OIDC provider,
 * verify the secret is never rendered back, run the configuration test, edit with a
 * blank secret, and delete the provider again (self-cleaning).
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/admin-sso-idp.spec.js
 *   npm run test:surface -- --tag sso-idp
 *
 * @tag sso-idp
 * @tag admin
 */

const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const PROVIDER_ID = `qa-sso-${Date.now()}`;
const SAML_PROVIDER_ID = `qa-sso-saml-${Date.now() + 1}`;
const ENC_PROVIDER_ID = `qa-sso-enc-${Date.now() + 2}`;
const PREVIEW_PROVIDER_ID = `qa-sso-preview-${Date.now() + 3}`;
const SAML_PREVIEW_PROVIDER_ID = `qa-sso-saml-preview-${Date.now() + 12}`;
const POLICY_PROVIDER_ID = `qa-sso-policy-${Date.now() + 4}`;
const PROTO_PROVIDER_ID = `qa-sso-proto-${Date.now() + 5}`;
const METADATA_PROVIDER_ID = `qa-sso-metadata-${Date.now() + 6}`;
const TRANSIENT_PROVIDER_ID = `qa-sso-transient-${Date.now() + 7}`;
const EXTENDED_NAMEID_PROVIDER_ID = `qa-sso-extnameid-${Date.now() + 17}`;
const RETRY_PROVIDER_ID = `qa-sso-retry-${Date.now() + 8}`;
const PKJWT_PROVIDER_ID = `qa-sso-pkjwt-${Date.now() + 9}`;
const BIND_PROVIDER_ID = `qa-sso-bind-${Date.now() + 10}`;
// Placeholder signing material (#9272 precedent): the Admin surface only
// presence-checks the pair on save; real assertion signing is proven by the
// Java mock-IdP tests (SsoOidcLoginServiceTest).
const PKJWT_CERT = "MIICertClientSigning";
const PKJWT_KEY = "qa-sso-signing-key-placeholder";
const SPJWKS_PROVIDER_ID = `qa-sso-spjwks-${Date.now() + 11}`;
// Display-order providers (#9567): ids chosen so plain ID order is the opposite of the
// configured display order (z-id carries the smaller order and must render first).
const ORDER_FIRST_ID = `qa-sso-order-z-${Date.now() + 12}`;
const STEPUP_PROVIDER_ID = `qa-sso-stepup-${Date.now() + 13}`;
const REFRESH_STEPUP_PROVIDER_ID = `qa-sso-refresh-stepup-${Date.now() + 14}`;
const ORDER_SECOND_ID = `qa-sso-order-a-${Date.now() + 13}`;
const BUNDLE_PROVIDER_ID = `qa-sso-bundle-${Date.now() + 12}`;
const BUNDLE_SECRET = "qa-sso-bundle-secret-must-not-export";
// SP keypair promotion (#9799): placeholder key material only — the Admin surface
// presence-checks the pair and swaps the certificate + encrypted key pair; no real key
// material belongs in this spec (Erlang secrets.heuristic / DLP, #9512 precedent).
const PROMOTE_PROVIDER_ID = `qa-sso-promote-${Date.now() + 15}`;
const PROMOTE_PRIMARY_CERT = "MIICertPromotePrimary";
const PROMOTE_PRIMARY_KEY = "qa-sso-promote-primary-key-placeholder";
const PROMOTE_SECONDARY_CERT = "MIICertPromoteSecondary";
const PROMOTE_SECONDARY_KEY = "qa-sso-promote-secondary-key-placeholder";
const PROMOTE_ENC_PROVIDER_ID = `qa-sso-promote-enc-${Date.now() + 16}`;
const PROMOTE_ENC_PRIMARY_CERT = "MIICertEncPromotePrimary";
const PROMOTE_ENC_PRIMARY_KEY = "qa-sso-promote-enc-primary-key-placeholder";
const PROMOTE_ENC_SECONDARY_CERT = "MIICertEncPromoteSecondary";
const PROMOTE_ENC_SECONDARY_KEY = "qa-sso-promote-enc-secondary-key-placeholder";
// Real parseable RSA certificate fixture (#9512): SP JWKS/PEM publication parses the
// certificate server-side, so placeholder material (above) cannot prove downloads. The
// certificate is public material; the matching key is intentionally NOT embedded (below).
const SPJWKS_CERT = `-----BEGIN CERTIFICATE-----
MIIDEDCCAfigAwIBAgIUQ49wbzwi2pOESREiYCYhU2lWzkswDQYJKoZIhvcNAQEL
BQAwKDEmMCQGA1UEAwwdUGVyY3Vzc2lvbiBRQSBTUCBKV0tTIEZpeHR1cmUwHhcN
MjYxMjMwMDkzNzA2WhcNMzYxMjI3MDkzNzA2WjAoMSYwJAYDVQQDDB1QZXJjdXNz
aW9uIFFBIFNQIEpXS1MgRml4dHVyZTCCASIwDQYJKoZIhvcNAQEBBQADggEPADCC
AQoCggEBALsXybn0T4FNyXrbEiO1qlAIrj9BkqT2EIk/3C/VUJQHVfeEk+ykYxc2
vIL2h1xHIGJRlRfCbbwd/eK53j1tkaHy1KZsnfOi4LfNtv5RIkxTJ7E+iJ48zKIf
Tpbhosjo45XVcv40RhmThdgbzkqnS9f4o1k6qWnnTBnQVSqFKE0PebD2eHdrIKo/
Jj1LnvX81XQYLt/IRytL1o/zw0325sGQFpn1ZyXHPLxO3AC8mW913ArdFkPLprxa
V9fik3SpMbMhgLVanMkr0qLfsq6Oat9nmiXb/JZVceCeKC/CLXrm1Cd4fdHsTeDz
QgbUEML4A0kOfQVNmu5gfl9T6bfwEScCAwEAAaMyMDAwHQYDVR0OBBYEFM/ZF8fp
3Hhu6+wgOm3xn5aAn2erMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQAD
ggEBAEzOg4EInQmKkx5IlG+L2hpIFvusk7/n2We4njAyp12Vx2JpBnUCRRwdUhU5
80v685tmvUr7l4z96oCswUmU42Rh3nKvbSkuBvcOToG8RMsljDZ2K2TNOBSUHk1c
GfmrR7hvLiOfojQrfXQRRPAenNQiezCRrikF+Qy4UdaTvvkjSEOAaFUT6OR7nG1j
TBOyDumcN5+SAzH4gPe0Qc4L57iQfcgBToXbOmjFjITj3POxEsYtjPPze5aSxtyL
7Eei+srWPYthvyZdTUxmnjk+c/bttZIMKxj3UEQgBlFwUB8CyAIc4w2r91zA0VBv
3ln3xZ9yVIZIbgzbtY18Qhc4FUI=
-----END CERTIFICATE-----`;
// Placeholder key: the Admin save presence-checks the pair (#9361 precedent) and the
// JWKS/PEM publication derives everything from the certificate above, so no real private
// key material belongs in this spec (Erlang secrets.heuristic / DLP, #9512 round 2).
const SPJWKS_KEY = "qa-sso-spjwks-key-placeholder";
// Staged secondary RSA certificate fixture (#9659): a second distinct parseable certificate
// (public material only, same no-real-key precedent as SPJWKS_KEY above) proving dual-key
// JWKS publication and the ?role=secondary PEM download.
const SPROLL_PROVIDER_ID = `qa-sso-sproll-${Date.now() + 12}`;
const SPROLL_SECONDARY_CERT = `-----BEGIN CERTIFICATE-----
MIIDHjCCAgagAwIBAgIUe8yZzXQrbteQKYL7ZLBkCqpb5lUwDQYJKoZIhvcNAQEL
BQAwLzEtMCsGA1UEAwwkUGVyY3Vzc2lvbiBPSURDIFRlc3QgQ2xpZW50IFJvbGxv
dmVyMB4XDTI2MTIzMTEyMzUwOVoXDTM2MTIyODEyMzUwOVowLzEtMCsGA1UEAwwk
UGVyY3Vzc2lvbiBPSURDIFRlc3QgQ2xpZW50IFJvbGxvdmVyMIIBIjANBgkqhkiG
9w0BAQEFAAOCAQ8AMIIBCgKCAQEAngMlipl23YkgsWpsQR/kub598OMTinyNPW0R
NCjlR1TdgMdgAR1olq9YZXcb8lwZDgDF4V1PAcAEz/4y2NDOm+jRkv5v9FuN3A+a
DFVatyggDiT6HzRONIlfIjlXr+stl2GUQCzox0OF8wPaa4CJuMFHJot/YOuHalR9
eS4n3CWScbmLV03Tz5jPKBofVtrYSyu7kTs5YEVz/a+OXgAzOlNhN5s6H1mUH+bY
qfgR0UOEc/03rq7N0aDfd7sd9U/bWLgWXBU/fGNmaub397SLBXUGiFQ8gHrQZX0i
o+XowbHa6h36CwkQxRkZCsoqE5+VcC6Y7udD+4PV5GzOeCa+awIDAQABozIwMDAd
BgNVHQ4EFgQUZyIL7mhF3V1J/sjboggt8PzkgxowDwYDVR0TAQH/BAUwAwEB/zAN
BgkqhkiG9w0BAQsFAAOCAQEAVqlXEmGIV4Aj7YBCWgqsa2Z3U4zCsXh8XYwbV3AO
dYeoDSmzqNg7OdpulcvHq6UkiKisOUAMAb1KEnyszal/GBu0k6Xm5RWk1GB9Y5RC
zZ0DxSgeDMC6NKNvZ8x8uuscGGmsr1kECjyTJmfd1JI0GoueFUKfaVbFGand49fY
omCS9BLMD2qLScj1mUk/T0vnyETelYdKxNlGLS+aBhpqEfTdkKnRuIr4Xc6UruXK
KJ9f8ni7qimcHUWPOk+kfZXc8F1JurrfQS/2auYqKoaIuzvHdr2LMJXgg/cU+yLs
ZSs1Hc2459fqyk8aQMXoCOcM+qYAXWPu/FYJNuUFnWtg5w==
-----END CERTIFICATE-----`;
const SPROLL_SECONDARY_KEY = "qa-sso-sproll-secondary-key-placeholder";
const CLIENT_SECRET = "qa-sso-secret-must-not-render";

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

test.describe("Admin SSO Providers (#8978)", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test.afterEach(async ({ page }) => {
    // Self-clean if a failed assertion left a QA provider behind. Each delete
    // waits for the provider list to settle and asserts row-count convergence,
    // so a cleanup failure fails the test instead of silently leaving stray
    // enabled config behind (#9331). PREVIEW_PROVIDER_ID (#9241) included so the
    // claim-preview provider is cleaned up too.
    for (const providerId of [
      PROVIDER_ID,
      SAML_PROVIDER_ID,
      ENC_PROVIDER_ID,
      PREVIEW_PROVIDER_ID,
      SAML_PREVIEW_PROVIDER_ID,
      POLICY_PROVIDER_ID,
      PROTO_PROVIDER_ID,
      METADATA_PROVIDER_ID,
      TRANSIENT_PROVIDER_ID,
      EXTENDED_NAMEID_PROVIDER_ID,
      RETRY_PROVIDER_ID,
      PKJWT_PROVIDER_ID,
      BIND_PROVIDER_ID,
      ORDER_FIRST_ID,
      ORDER_SECOND_ID,
      BUNDLE_PROVIDER_ID,
      STEPUP_PROVIDER_ID,
    ]) {
      await deleteProviderIfPresent(page, providerId);
    }
  });

  test("creates, tests, edits and deletes an OIDC provider without leaking the secret", async ({
    page,
  }) => {
    await openSsoTab(page);

    // Create (disabled; config-only slice, no live IdP handshake).
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-id").fill(PROVIDER_ID);
    await page.getByTestId("sso-idp-display-name").fill("QA SSO Provider");
    await page.getByTestId("sso-idp-issuer").fill("https://idp.example.com");
    await page.getByTestId("sso-idp-client-id").fill("percussion-qa");
    await page.getByTestId("sso-idp-client-secret").fill(CLIENT_SECRET);
    // #9056: explicit token-endpoint auth override round-trips through save/edit.
    await expect(page.getByTestId("sso-idp-token-auth-method")).toHaveValue(
      "auto",
    );
    await page
      .getByTestId("sso-idp-token-auth-method")
      .selectOption("client_secret_basic");
    // #9316: role sync mode defaults to ADDITIVE; AUTHORITATIVE shows the revocation help.
    await expect(page.getByTestId("sso-idp-role-sync-mode")).toHaveValue("ADDITIVE");
    await page
      .getByTestId("sso-idp-role-sync-mode")
      .selectOption("AUTHORITATIVE");
    await expect(page.getByTestId("sso-idp-role-sync-help")).toContainText(
      /removed on next sign-in/,
    );
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9316-sso-role-sync.png",
      ),
    });
    await page.getByTestId("sso-idp-mapping-claim-0").fill("groups");
    await page.getByTestId("sso-idp-mapping-value-0").fill("qa-editors");
    await page.getByTestId("sso-idp-mapping-role-0").fill("Editor");
    await page.getByTestId("sso-idp-save").click();

    const row = page.getByTestId(`sso-idp-row-${PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });
    await expect(row).toContainText("QA SSO Provider");
    await expect(row).toContainText("OIDC");

    // #9127: the provider list renders through the shared SimpleCatalogTable
    // chrome — a real table with accessible column headers and the actions
    // column labelled, with every row action preserved.
    const table = page.getByTestId("sso-idp-list");
    expect(await table.evaluate((el) => el.tagName)).toBe("TABLE");
    const headers = table.getByRole("columnheader");
    // #9911: the provider-scoped active session count column sits between Enabled and Secret.
    await expect(headers).toHaveCount(7);
    await expect(headers.nth(0)).toContainText("Name");
    await expect(headers.nth(1)).toContainText("Type");
    await expect(headers.nth(2)).toContainText("Policy");
    await expect(headers.nth(3)).toContainText("Enabled");
    await expect(headers.nth(4)).toContainText("Active sessions");
    await expect(headers.nth(5)).toContainText("Secret");
    await expect(headers.nth(6)).toHaveAttribute("aria-label", "Remove");
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9127-sso-idp.png",
      ),
    });
    // The write-only secret must never come back to the browser.
    await expect(page.getByTestId("perc-sso-idp-section")).not.toContainText(
      CLIENT_SECRET,
    );

    // Local configuration test reports the stored provider as valid.
    await page.getByTestId(`sso-idp-test-${PROVIDER_ID}`).click();
    const result = page.getByTestId("sso-idp-test-result");
    await expect(result).toBeVisible({ timeout: 20_000 });
    await expect(result).toContainText(/valid|complete/i);

    // Edit: secret field stays blank (keep-stored semantics). The row action
    // is a native button (#9127), so it takes keyboard focus before activation.
    await page.getByTestId(`sso-idp-edit-${PROVIDER_ID}`).focus();
    await expect(page.getByTestId(`sso-idp-edit-${PROVIDER_ID}`)).toBeFocused();
    await page.getByTestId(`sso-idp-edit-${PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-token-auth-method")).toHaveValue(
      "client_secret_basic",
    );
    // #9316: the saved AUTHORITATIVE role sync mode round-trips into the editor.
    await expect(page.getByTestId("sso-idp-role-sync-mode")).toHaveValue(
      "AUTHORITATIVE",
    );
    await expect(page.getByTestId("sso-idp-client-secret")).toHaveValue("");
    await expect(page.getByTestId("sso-idp-client-secret-keep")).toBeVisible();
    await page.getByTestId("sso-idp-cancel").click();

    // Delete with inline confirmation.
    await page.getByTestId(`sso-idp-delete-${PROVIDER_ID}`).click();
    await expect(
      page.getByTestId(`sso-idp-delete-prompt-${PROVIDER_ID}`),
    ).toBeVisible();
    await page.getByTestId(`sso-idp-delete-confirm-${PROVIDER_ID}`).click();
    await expect(row).toHaveCount(0, { timeout: 20_000 });
  });

  test("saves a SAML provider after switching from OIDC with a stale invalid issuer", async ({
    page,
  }) => {
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();

    // Stale OIDC values typed before the type switch: the plain-http issuer would
    // fail server URL validation if it were submitted with the SAML provider.
    await page.getByTestId("sso-idp-id").fill(SAML_PROVIDER_ID);
    await page.getByTestId("sso-idp-issuer").fill("http://idp.example.com");
    await page.getByTestId("sso-idp-client-id").fill("stale-client");
    await page.getByTestId("sso-idp-client-secret").fill("qa-sso-stale-secret");

    await page.getByTestId("sso-idp-type").selectOption("SAML");
    await expect(page.getByTestId("sso-idp-entity-id")).toBeVisible();
    await page.getByTestId("sso-idp-entity-id").fill("https://idp.example.com/saml");
    await page
      .getByTestId("sso-idp-sso-url")
      .fill("https://idp.example.com/saml/sso");
    await page.getByTestId("sso-idp-idp-cert").fill("MIICertIdp");
    await page.getByTestId("sso-idp-mapping-claim-0").fill("groups");
    await page.getByTestId("sso-idp-mapping-value-0").fill("qa-editors");
    await page.getByTestId("sso-idp-mapping-role-0").fill("Editor");
    await page.getByTestId("sso-idp-save").click();

    const row = page.getByTestId(`sso-idp-row-${SAML_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });
    await expect(row).toContainText("SAML");
    await expect(page.getByTestId("perc-sso-idp-section")).not.toContainText(
      "qa-sso-stale-secret",
    );

    // Local configuration test reports the stored SAML provider as valid.
    await page.getByTestId(`sso-idp-test-${SAML_PROVIDER_ID}`).click();
    const result = page.getByTestId("sso-idp-test-result");
    await expect(result).toBeVisible({ timeout: 20_000 });
    await expect(result).toContainText(/valid|complete/i);

    // #9123: saved SAML rows offer the SP metadata download and the live probe trigger.
    const metadataLink = page.getByTestId(
      `sso-idp-metadata-${SAML_PROVIDER_ID}`,
    );
    await expect(metadataLink).toBeVisible({ timeout: 20_000 });
    expect(await metadataLink.getAttribute("href")).toContain(
      `/auth/saml/${SAML_PROVIDER_ID}/metadata`,
    );
    await expect(
      page.getByTestId(`sso-idp-test-live-${SAML_PROVIDER_ID}`),
    ).toBeVisible();
  });

  test("configures, keeps and clears the SP encryption keypair (#9272)", async ({
    page,
  }) => {
    const encryptionKey = "qa-sso-encryption-key-must-not-render";
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-type").selectOption("SAML");
    await page.getByTestId("sso-idp-id").fill(ENC_PROVIDER_ID);
    await page.getByTestId("sso-idp-entity-id").fill("https://idp.example.com/saml");
    await page
      .getByTestId("sso-idp-sso-url")
      .fill("https://idp.example.com/saml/sso");
    await page.getByTestId("sso-idp-idp-cert").fill("MIICertIdp");
    await page.getByTestId("sso-idp-encryption-cert").fill("MIICertEnc");
    await page.getByTestId("sso-idp-encryption-key").fill(encryptionKey);
    await page.getByTestId("sso-idp-save").click();

    const row = page.getByTestId(`sso-idp-row-${ENC_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });
    await expect(row).toContainText("SAML");
    await expect(page.getByTestId("perc-sso-idp-section")).not.toContainText(
      encryptionKey,
    );
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9272-sso-encryption.png",
      ),
    });

    // Edit: certificate prefilled, private key blank with the keep-stored hint.
    await page.getByTestId(`sso-idp-edit-${ENC_PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-encryption-cert")).toHaveValue(
      "MIICertEnc",
    );
    await expect(page.getByTestId("sso-idp-encryption-key")).toHaveValue("");
    await expect(page.getByTestId("sso-idp-encryption-key-keep")).toBeVisible();

    // Explicit clear removes cert + key together on save.
    await page.getByTestId("sso-idp-encryption-clear").check();
    await expect(page.getByTestId("sso-idp-encryption-cert")).toBeDisabled();
    await page.getByTestId("sso-idp-save").click();
    await expect(row).toBeVisible({ timeout: 20_000 });

    // Re-open: the pair is gone (no certificate, no keep hint, no clear checkbox).
    await page.getByTestId(`sso-idp-edit-${ENC_PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-encryption-cert")).toHaveValue("");
    await expect(
      page.getByTestId("sso-idp-encryption-key-keep"),
    ).toHaveCount(0);
    await expect(page.getByTestId("sso-idp-encryption-clear")).toHaveCount(0);
    await page.getByTestId("sso-idp-cancel").click();
  });

  test("selects SAML bindings manually and clears the primary signing keypair (#9485)", async ({
    page,
  }) => {
    const signingKey = "qa-sso-primary-signing-key-must-not-render";
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-type").selectOption("SAML");
    await page.getByTestId("sso-idp-id").fill(BIND_PROVIDER_ID);
    await page.getByTestId("sso-idp-entity-id").fill("https://idp.example.com/saml");
    await page
      .getByTestId("sso-idp-sso-url")
      .fill("https://idp.example.com/saml/sso");
    // Manual binding selection (#9485): no metadata import involved.
    await expect(page.getByTestId("sso-idp-sso-binding")).toHaveValue("redirect");
    await page.getByTestId("sso-idp-sso-binding").selectOption("post");
    await page
      .getByTestId("sso-idp-slo-url")
      .fill("https://idp.example.com/saml/slo");
    await page.getByTestId("sso-idp-slo-binding").selectOption("post");
    await page.getByTestId("sso-idp-idp-cert").fill("MIICertIdp");
    await page.getByTestId("sso-idp-signing-cert").fill("MIICertSp");
    await page.getByTestId("sso-idp-signing-key").fill(signingKey);
    await page.getByTestId("sso-idp-save").click();

    const row = page.getByTestId(`sso-idp-row-${BIND_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });
    await expect(row).toContainText("SAML");
    await expect(page.getByTestId("perc-sso-idp-section")).not.toContainText(
      signingKey,
    );

    // Edit: bindings reload as selected; signing cert prefilled, key blank with keep hint.
    await page.getByTestId(`sso-idp-edit-${BIND_PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-sso-binding")).toHaveValue("post");
    await expect(page.getByTestId("sso-idp-slo-binding")).toHaveValue("post");
    await expect(page.getByTestId("sso-idp-signing-cert")).toHaveValue("MIICertSp");
    await expect(page.getByTestId("sso-idp-signing-key")).toHaveValue("");
    await expect(page.getByTestId("sso-idp-signing-key-keep")).toBeVisible();
    await expect(page.getByTestId("sso-idp-signing-clear")).toBeVisible();

    // Explicit clear removes cert + key together; the binding selection is untouched.
    await page.getByTestId("sso-idp-signing-clear").check();
    await expect(page.getByTestId("sso-idp-signing-cert")).toBeDisabled();
    await expect(page.getByTestId("sso-idp-signing-key-keep")).toHaveCount(0);
    await page.getByTestId("sso-idp-save").click();
    // Await save settlement before reopening the editor: a rejected save keeps the form
    // open with errors, and reopening before the post-save list reload lands would
    // prefill the stale pre-clear config (observed flake, #9485 attempt 2).
    await expect(page.getByTestId("sso-idp-form-errors")).toHaveCount(0, {
      timeout: 20_000,
    });
    await expect(page.getByTestId("sso-idp-form")).toHaveCount(0, {
      timeout: 20_000,
    });
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId("sso-idp-notice")).toContainText(/saved/i, {
      timeout: 20_000,
    });
    await expect(row).toBeVisible({ timeout: 20_000 });
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9485-sso-bindings-signing-clear.png",
      ),
    });

    // Re-open: the pair is gone (no certificate, no keep hint, no clear checkbox),
    // while the manually chosen bindings persist across the clear save.
    await page.getByTestId(`sso-idp-edit-${BIND_PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-signing-cert")).toHaveValue("");
    await expect(page.getByTestId("sso-idp-signing-key-keep")).toHaveCount(0);
    await expect(page.getByTestId("sso-idp-signing-clear")).toHaveCount(0);
    await expect(page.getByTestId("sso-idp-sso-binding")).toHaveValue("post");
    await expect(page.getByTestId("sso-idp-slo-binding")).toHaveValue("post");
    await page.getByTestId("sso-idp-cancel").click();

    // A provider without a primary signing pair is still a valid configuration.
    await page.getByTestId(`sso-idp-test-${BIND_PROVIDER_ID}`).click();
    const result = page.getByTestId("sso-idp-test-result");
    await expect(result).toBeVisible({ timeout: 20_000 });
    await expect(result).toContainText(/valid|complete/i);
  });

  test("previews claim mapping dry-run with configured claim overrides (#9241)", async ({
    page,
  }) => {
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-id").fill(PREVIEW_PROVIDER_ID);
    await page.getByTestId("sso-idp-display-name").fill("QA SSO Preview");
    await page.getByTestId("sso-idp-issuer").fill("https://idp.example.com");
    await page.getByTestId("sso-idp-client-id").fill("percussion-qa");
    await page.getByTestId("sso-idp-client-secret").fill(CLIENT_SECRET);
    // Claim-name overrides round-trip through save/edit (#9241).
    await page.getByTestId("sso-idp-username-claim").fill("upn");
    await page.getByTestId("sso-idp-email-claim").fill("mail");
    await page.getByTestId("sso-idp-groups-claim").fill("memberOf");
    await page.getByTestId("sso-idp-mapping-claim-0").fill("memberOf");
    await page.getByTestId("sso-idp-mapping-value-0").fill("qa-editors");
    await page.getByTestId("sso-idp-mapping-role-0").fill("Editor");
    await page.getByTestId("sso-idp-save").click();

    const row = page.getByTestId(`sso-idp-row-${PREVIEW_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });

    // Edit: overrides prefilled; the dry-run panel appears for saved OIDC and SAML providers.
    await page.getByTestId(`sso-idp-edit-${PREVIEW_PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-username-claim")).toHaveValue("upn");
    await expect(page.getByTestId("sso-idp-email-claim")).toHaveValue("mail");
    await expect(page.getByTestId("sso-idp-groups-claim")).toHaveValue("memberOf");
    await expect(page.getByTestId("sso-idp-claim-preview-panel")).toBeVisible();

    // Invalid sample JSON is rejected locally without a save.
    await page.getByTestId("sso-idp-claim-preview-claims").fill("{not json");
    await page.getByTestId("sso-idp-claim-preview-run").click();
    await expect(page.getByTestId("sso-idp-claim-preview-error")).toBeVisible();

    // Sample claims resolve through the configured overrides; Editor matches, none unmatched.
    await page
      .getByTestId("sso-idp-claim-preview-claims")
      .fill(
        JSON.stringify({
          upn: "qa.preview",
          mail: "qa.preview@example.com",
          email_verified: true,
          memberOf: ["qa-editors"],
        }),
      );
    await page.getByTestId("sso-idp-claim-preview-run").click();
    const preview = page.getByTestId("sso-idp-claim-preview-result");
    await expect(preview).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("sso-idp-claim-preview-username")).toContainText(
      "qa.preview",
    );
    await expect(page.getByTestId("sso-idp-claim-preview-email")).toContainText(
      "qa.preview@example.com",
    );
    await expect(page.getByTestId("sso-idp-claim-preview-matched")).toContainText("Editor");
    await expect(page.getByTestId("sso-idp-claim-preview-unmatched")).toContainText("None");
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9241-sso-claim-preview.png",
      ),
    });

    // The preview mutated nothing: cancelling the editor leaves the stored provider untouched
    // (fields still carry the saved overrides, and no save happened during the preview).
    await page.getByTestId("sso-idp-cancel").click();
    await expect(page.getByTestId("sso-idp-form")).toHaveCount(0);
    await page.getByTestId(`sso-idp-edit-${PREVIEW_PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-username-claim")).toHaveValue("upn");
    await page.getByTestId("sso-idp-cancel").click();
  });

  test("previews SAML claim mapping dry-run with sample attributes and NameID (#9564)", async ({
    page,
  }) => {
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-id").fill(SAML_PREVIEW_PROVIDER_ID);
    await page.getByTestId("sso-idp-display-name").fill("QA SAML Preview");
    await page.getByTestId("sso-idp-type").selectOption("SAML");
    await expect(page.getByTestId("sso-idp-entity-id")).toBeVisible();
    await page.getByTestId("sso-idp-entity-id").fill("https://idp.example.com/saml");
    await page
      .getByTestId("sso-idp-sso-url")
      .fill("https://idp.example.com/saml/sso");
    await page.getByTestId("sso-idp-idp-cert").fill("MIICertIdp");
    await page.getByTestId("sso-idp-stable-attribute").fill("uid");
    await page.getByTestId("sso-idp-mapping-claim-0").fill("groups");
    await page.getByTestId("sso-idp-mapping-value-0").fill("qa-editors");
    await page.getByTestId("sso-idp-mapping-role-0").fill("Editor");
    await page.getByTestId("sso-idp-save").click();

    const row = page.getByTestId(`sso-idp-row-${SAML_PREVIEW_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });

    await page.getByTestId(`sso-idp-edit-${SAML_PREVIEW_PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-claim-preview-panel")).toBeVisible();
    await expect(page.getByTestId("sso-idp-claim-preview-saml-hint")).toBeVisible();
    await expect(page.getByTestId("sso-idp-claim-preview-claims")).toHaveCount(0);

    // Invalid SAML attributes JSON is rejected locally without a save.
    await page
      .getByTestId("sso-idp-claim-preview-saml-attributes")
      .fill("[\"not-an-object\"]");
    await page.getByTestId("sso-idp-claim-preview-run").click();
    await expect(page.getByTestId("sso-idp-claim-preview-error")).toBeVisible();

    // Multi-valued attributes resolve through the configured stable attribute; Editor matches.
    await page
      .getByTestId("sso-idp-claim-preview-saml-attributes")
      .fill(
        JSON.stringify({
          uid: ["qa.preview"],
          mail: "qa.preview@example.com",
          displayName: "QA Preview",
          groups: ["other", "qa-editors"],
        }),
      );
    await page.getByTestId("sso-idp-claim-preview-nameid").fill("opaque-name-id");
    await page.getByTestId("sso-idp-claim-preview-run").click();
    const preview = page.getByTestId("sso-idp-claim-preview-result");
    await expect(preview).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("sso-idp-claim-preview-username")).toContainText(
      "qa.preview",
    );
    await expect(
      page.getByTestId("sso-idp-claim-preview-display-name"),
    ).toContainText("QA Preview");
    await expect(page.getByTestId("sso-idp-claim-preview-email")).toContainText(
      "qa.preview@example.com",
    );
    await expect(page.getByTestId("sso-idp-claim-preview-matched")).toContainText("Editor");
    await expect(page.getByTestId("sso-idp-claim-preview-unmatched")).toContainText("None");
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9564-saml-claim-preview.png",
      ),
    });

    // The preview mutated nothing: cancelling leaves the stored provider untouched.
    await page.getByTestId("sso-idp-cancel").click();
    await expect(page.getByTestId("sso-idp-form")).toHaveCount(0);
  });

  test("round-trips OIDC prompt/acr/max_age policy controls (#9318)", async ({ page }) => {
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-id").fill(POLICY_PROVIDER_ID);
    await page.getByTestId("sso-idp-display-name").fill("QA SSO Policy");
    await page.getByTestId("sso-idp-issuer").fill("https://idp.example.com");
    await page.getByTestId("sso-idp-client-id").fill("percussion-qa");
    await page.getByTestId("sso-idp-client-secret").fill(CLIENT_SECRET);
    await page.getByTestId("sso-idp-prompt").fill("login consent");
    await page.getByTestId("sso-idp-acr-values").fill("phr");
    await page.getByTestId("sso-idp-required-acr").fill("phr");
    await page.getByTestId("sso-idp-max-age").fill("300");
    await page.getByTestId("sso-idp-mapping-claim-0").fill("groups");
    await page.getByTestId("sso-idp-mapping-value-0").fill("qa-editors");
    await page.getByTestId("sso-idp-mapping-role-0").fill("Editor");
    await page.getByTestId("sso-idp-save").click();

    const row = page.getByTestId(`sso-idp-row-${POLICY_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });

    // Edit: policy values prefilled from the stored provider.
    await page.getByTestId(`sso-idp-edit-${POLICY_PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-prompt")).toHaveValue("login consent");
    await expect(page.getByTestId("sso-idp-acr-values")).toHaveValue("phr");
    await expect(page.getByTestId("sso-idp-required-acr")).toHaveValue("phr");
    await expect(page.getByTestId("sso-idp-max-age")).toHaveValue("300");
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9318-sso-policy-controls.png",
      ),
    });

    // An invalid prompt combination is rejected locally without a save.
    await page.getByTestId("sso-idp-prompt").fill("none login");
    await page.getByTestId("sso-idp-save").click();
    await expect(page.getByTestId("sso-idp-form-errors")).toBeVisible();
    await expect(page.getByTestId("sso-idp-form-errors")).toContainText(/prompt/);
    await page.getByTestId("sso-idp-cancel").click();
    await expect(page.getByTestId("sso-idp-form")).toHaveCount(0);
  });

  test("requires the signing pair for OIDC private_key_jwt and never renders the key (#9361)", async ({
    page,
  }) => {
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-id").fill(PKJWT_PROVIDER_ID);
    await page.getByTestId("sso-idp-issuer").fill("https://idp.example.com");
    await page.getByTestId("sso-idp-client-id").fill("percussion-qa");
    // Signing fields are hidden until private_key_jwt is selected.
    await expect(page.getByTestId("sso-idp-signing-cert")).toHaveCount(0);
    await page
      .getByTestId("sso-idp-token-auth-method")
      .selectOption("private_key_jwt");
    await expect(page.getByTestId("sso-idp-signing-cert")).toBeVisible();
    await expect(page.getByTestId("sso-idp-signing-key")).toBeVisible();

    // No client secret and no signing pair: the save is blocked client-side with the
    // private_key_jwt-specific error (and no client-secret error).
    await page.getByTestId("sso-idp-save").click();
    const errors = page.getByTestId("sso-idp-form-errors");
    await expect(errors).toBeVisible();
    await expect(errors).toContainText(/private_key_jwt/);
    await expect(errors).not.toContainText(/Client secret is required/);
    await expect(page.getByTestId(`sso-idp-row-${PKJWT_PROVIDER_ID}`)).toHaveCount(0);

    // Supplying the pair (no secret at all) saves the provider.
    await page.getByTestId("sso-idp-signing-cert").fill(PKJWT_CERT);
    await page.getByTestId("sso-idp-signing-key").fill(PKJWT_KEY);
    await page.getByTestId("sso-idp-save").click();
    const row = page.getByTestId(`sso-idp-row-${PKJWT_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("perc-sso-idp-section")).not.toContainText(
      PKJWT_KEY,
    );
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9361-oidc-private-key-jwt.png",
      ),
    });

    // Local configuration test accepts the secret-less asymmetric configuration.
    await page.getByTestId(`sso-idp-test-${PKJWT_PROVIDER_ID}`).click();
    const result = page.getByTestId("sso-idp-test-result");
    await expect(result).toBeVisible({ timeout: 20_000 });
    await expect(result).toContainText(/valid|complete/i);

    // Edit: method and public certificate round-trip; the write-only key stays blank
    // with the keep-stored hint and never renders back.
    await page.getByTestId(`sso-idp-edit-${PKJWT_PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-token-auth-method")).toHaveValue(
      "private_key_jwt",
    );
    await expect(page.getByTestId("sso-idp-signing-cert")).toHaveValue(PKJWT_CERT);
    await expect(page.getByTestId("sso-idp-signing-key")).toHaveValue("");
    await expect(page.getByTestId("sso-idp-signing-key-keep")).toBeVisible();
    await page.getByTestId("sso-idp-cancel").click();

    // Delete with inline confirmation.
    await page.getByTestId(`sso-idp-delete-${PKJWT_PROVIDER_ID}`).click();
    await expect(
      page.getByTestId(`sso-idp-delete-prompt-${PKJWT_PROVIDER_ID}`),
    ).toBeVisible();
    await page.getByTestId(`sso-idp-delete-confirm-${PKJWT_PROVIDER_ID}`).click();
    await expect(row).toHaveCount(0, { timeout: 20_000 });
  });

  test("publishes SP JWKS URL and downloads from the saved signing certificate (#9512)", async ({
    page,
  }) => {
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-id").fill(SPJWKS_PROVIDER_ID);
    await page.getByTestId("sso-idp-issuer").fill("https://idp.example.com");
    await page.getByTestId("sso-idp-client-id").fill("percussion-qa");
    await page
      .getByTestId("sso-idp-token-auth-method")
      .selectOption("private_key_jwt");
    await page.getByTestId("sso-idp-signing-cert").fill(SPJWKS_CERT);
    await page.getByTestId("sso-idp-signing-key").fill(SPJWKS_KEY);
    // No publication affordance before the provider is saved.
    await expect(page.getByTestId("sso-idp-sp-jwks-download")).toHaveCount(0);
    await page.getByTestId("sso-idp-save").click();
    const row = page.getByTestId(`sso-idp-row-${SPJWKS_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });

    // Edit: the saved certificate drives the publication artifacts.
    await page.getByTestId(`sso-idp-edit-${SPJWKS_PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-sp-publication-hint")).toBeVisible();
    const jwksUrl = await page.getByTestId("sso-idp-sp-jwks-url").inputValue();
    expect(jwksUrl).toContain(`/auth/sso/${SPJWKS_PROVIDER_ID}/jwks`);
    await expect(page.getByTestId("sso-idp-sp-jwks-copy")).toBeVisible();

    // JWKS download: one RSA signing key, thumbprint kid, no private parameters, key never rendered.
    const [jwksDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("sso-idp-sp-jwks-download").click(),
    ]);
    expect(jwksDownload.suggestedFilename()).toBe(
      `sp-jwks-${SPJWKS_PROVIDER_ID}.json`,
    );
    const jwksStream = await jwksDownload.createReadStream();
    const jwksChunks = [];
    for await (const chunk of jwksStream) {
      jwksChunks.push(chunk);
    }
    const jwksText = Buffer.concat(jwksChunks).toString("utf-8");
    const jwks = JSON.parse(jwksText);
    expect(jwks.keys).toHaveLength(1);
    expect(jwks.keys[0].kty).toBe("RSA");
    expect(typeof jwks.keys[0].kid).toBe("string");
    expect(jwks.keys[0].kid.length).toBeGreaterThan(0);
    for (const privateParam of ["d", "p", "q", "dp", "dq", "qi"]) {
      expect(jwks.keys[0]).not.toHaveProperty(privateParam);
    }
    expect(jwksText).not.toContain(SPJWKS_KEY);

    // PEM download: the saved certificate, canonically wrapped.
    const [pemDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("sso-idp-sp-cert-download").click(),
    ]);
    expect(pemDownload.suggestedFilename()).toBe(
      `sp-signing-certificate-${SPJWKS_PROVIDER_ID}.pem`,
    );
    const pemStream = await pemDownload.createReadStream();
    const pemChunks = [];
    for await (const chunk of pemStream) {
      pemChunks.push(chunk);
    }
    const pemText = Buffer.concat(pemChunks).toString("utf-8");
    expect(pemText).toContain("-----BEGIN CERTIFICATE-----");
    expect(pemText.replace(/\s+/g, "")).toBe(SPJWKS_CERT.replace(/\s+/g, ""));

    // Public endpoint: the same JWKS document is served by URL for IdP registration.
    const publicResp = await page.request.get(jwksUrl);
    expect(publicResp.status()).toBe(200);
    expect(publicResp.headers()["content-type"]).toContain("jwk-set");
    const publicJwks = await publicResp.json();
    expect(publicJwks.keys[0].kid).toBe(jwks.keys[0].kid);

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9512-sp-jwks-publication.png",
      ),
    });

    await page.getByTestId("sso-idp-cancel").click();
    await page.getByTestId(`sso-idp-delete-${SPJWKS_PROVIDER_ID}`).click();
    await expect(
      page.getByTestId(`sso-idp-delete-prompt-${SPJWKS_PROVIDER_ID}`),
    ).toBeVisible();
    await page.getByTestId(`sso-idp-delete-confirm-${SPJWKS_PROVIDER_ID}`).click();
    await expect(row).toHaveCount(0, { timeout: 20_000 });
  });

  test("publishes staged secondary SP key in JWKS and downloads its PEM (#9659)", async ({
    page,
  }) => {
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-id").fill(SPROLL_PROVIDER_ID);
    await page.getByTestId("sso-idp-issuer").fill("https://idp.example.com");
    await page.getByTestId("sso-idp-client-id").fill("percussion-qa");
    await page
      .getByTestId("sso-idp-token-auth-method")
      .selectOption("private_key_jwt");
    await page.getByTestId("sso-idp-signing-cert").fill(SPJWKS_CERT);
    await page.getByTestId("sso-idp-signing-key").fill(SPJWKS_KEY);
    await page.getByTestId("sso-idp-save").click();
    const row = page.getByTestId(`sso-idp-row-${SPROLL_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });

    // Stage the secondary pair: fields sit next to the primary pair under private_key_jwt,
    // with the rollover help and no secondary download before the save persists it.
    await page.getByTestId(`sso-idp-edit-${SPROLL_PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-oidc-rollover-help")).toBeVisible();
    await page.getByTestId("sso-idp-secondary-signing-cert").fill(SPROLL_SECONDARY_CERT);
    await page.getByTestId("sso-idp-secondary-signing-key").fill(SPROLL_SECONDARY_KEY);
    await page.getByTestId("sso-idp-save").click();
    await expect(row).toBeVisible({ timeout: 20_000 });

    // Edit again: the saved secondary certificate drives dual-key publication.
    await page.getByTestId(`sso-idp-edit-${SPROLL_PROVIDER_ID}`).click();
    const secondaryCertValue = await page
      .getByTestId("sso-idp-secondary-signing-cert")
      .inputValue();
    expect(secondaryCertValue.replace(/\s+/g, "")).toBe(
      SPROLL_SECONDARY_CERT.replace(/\s+/g, ""),
    );
    await expect(page.getByTestId("sso-idp-secondary-sp-cert-download")).toBeVisible();
    const jwksUrl = await page.getByTestId("sso-idp-sp-jwks-url").inputValue();

    // JWKS download: primary first, secondary second, distinct kids, no private parameters.
    const [jwksDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("sso-idp-sp-jwks-download").click(),
    ]);
    const jwksStream = await jwksDownload.createReadStream();
    const jwksChunks = [];
    for await (const chunk of jwksStream) {
      jwksChunks.push(chunk);
    }
    const jwksText = Buffer.concat(jwksChunks).toString("utf-8");
    const jwks = JSON.parse(jwksText);
    expect(jwks.keys).toHaveLength(2);
    expect(jwks.keys[0].kid).not.toBe(jwks.keys[1].kid);
    for (const key of jwks.keys) {
      expect(key.kty).toBe("RSA");
      for (const privateParam of ["d", "p", "q", "dp", "dq", "qi"]) {
        expect(key).not.toHaveProperty(privateParam);
      }
    }
    expect(jwksText).not.toContain(SPJWKS_KEY);
    expect(jwksText).not.toContain(SPROLL_SECONDARY_KEY);

    // Secondary PEM download: the staged certificate under its own filename.
    const [pemDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("sso-idp-secondary-sp-cert-download").click(),
    ]);
    expect(pemDownload.suggestedFilename()).toBe(
      `sp-secondary-signing-certificate-${SPROLL_PROVIDER_ID}.pem`,
    );
    const pemStream = await pemDownload.createReadStream();
    const pemChunks = [];
    for await (const chunk of pemStream) {
      pemChunks.push(chunk);
    }
    const pemText = Buffer.concat(pemChunks).toString("utf-8");
    expect(pemText).toContain("-----BEGIN CERTIFICATE-----");
    expect(pemText.replace(/\s+/g, "")).toBe(SPROLL_SECONDARY_CERT.replace(/\s+/g, ""));

    // Public endpoint: the same dual-key document is served by URL for IdP registration.
    const publicResp = await page.request.get(jwksUrl);
    expect(publicResp.status()).toBe(200);
    const publicJwks = await publicResp.json();
    expect(publicJwks.keys).toHaveLength(2);
    expect(publicJwks.keys.map((k) => k.kid)).toEqual(jwks.keys.map((k) => k.kid));

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9659-oidc-sp-rollover.png",
      ),
    });

    await page.getByTestId("sso-idp-cancel").click();
    await page.getByTestId(`sso-idp-delete-${SPROLL_PROVIDER_ID}`).click();
    await expect(
      page.getByTestId(`sso-idp-delete-prompt-${SPROLL_PROVIDER_ID}`),
    ).toBeVisible();
    await page.getByTestId(`sso-idp-delete-confirm-${SPROLL_PROVIDER_ID}`).click();
    await expect(row).toHaveCount(0, { timeout: 20_000 });
  });

  test("shows the SAML field set when SAML is selected", async ({ page }) => {
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await page.getByTestId("sso-idp-type").selectOption("SAML");
    await expect(page.getByTestId("sso-idp-entity-id")).toBeVisible();
    await expect(page.getByTestId("sso-idp-idp-cert")).toBeVisible();
    await expect(page.getByTestId("sso-idp-prompt")).toHaveCount(0);
    await expect(page.getByTestId("sso-idp-acr-values")).toHaveCount(0);
    await expect(page.getByTestId("sso-idp-required-acr")).toHaveCount(0);
    await expect(page.getByTestId("sso-idp-max-age")).toHaveCount(0);
    // SAML protocol options and staged rollover fields (#9317) render with SAML.
    await expect(page.getByTestId("sso-idp-nameid-format")).toBeVisible();
    // Transient is offered gated on a Stable Attribute (#9416): ephemeral per-login IDs
    // cannot identify a returning user, so the option stays disabled while the Stable
    // Attribute field is blank and enables once one is entered. Options are blank
    // (unspecified default), persistent, transient, emailAddress, and the three extended
    // formats (kerberos, X509SubjectName, WindowsDomainQualifiedName, #9952).
    await expect(
      page.getByTestId("sso-idp-nameid-format").locator("option"),
    ).toHaveCount(7);
    await expect(page.getByTestId("sso-idp-stable-attribute")).toBeVisible();
    await expect(page.getByTestId("sso-idp-transient-stable-help")).toBeVisible();
    const transientOption = page
      .getByTestId("sso-idp-nameid-format")
      .locator('option[value="urn:oasis:names:tc:SAML:2.0:nameid-format:transient"]');
    await expect(transientOption).toBeDisabled();
    await page.getByTestId("sso-idp-stable-attribute").fill("uid");
    await expect(transientOption).toBeEnabled();
    await expect(page.getByTestId("sso-idp-force-authn")).toBeVisible();
    await expect(page.getByTestId("sso-idp-authn-context")).toBeVisible();
    await expect(page.getByTestId("sso-idp-secondary-signing-cert")).toBeVisible();
    await expect(page.getByTestId("sso-idp-secondary-encryption-cert")).toBeVisible();
    // Persisted metadata refresh schedule (#9364) renders with SAML.
    await expect(page.getByTestId("sso-idp-config-metadata-url")).toBeVisible();
    await expect(page.getByTestId("sso-idp-config-metadata-interval")).toBeVisible();
    await page.getByTestId("sso-idp-cancel").click();
    await expect(page.getByTestId("sso-idp-form")).toHaveCount(0);
  });

  test("configures SAML protocol options and secondary SP keypairs without leaking staged keys (#9317)", async ({
    page,
  }) => {
    const secondarySigningKey = "qa-sso-secondary-signing-key-must-not-render";
    const secondaryEncryptionKey = "qa-sso-secondary-encryption-key-must-not-render";
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-type").selectOption("SAML");
    await page.getByTestId("sso-idp-id").fill(PROTO_PROVIDER_ID);
    await page.getByTestId("sso-idp-entity-id").fill("https://idp.example.com/saml");
    await page
      .getByTestId("sso-idp-sso-url")
      .fill("https://idp.example.com/saml/sso");
    await page.getByTestId("sso-idp-idp-cert").fill("MIICertIdp");
    await page
      .getByTestId("sso-idp-nameid-format")
      .selectOption(
        "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent",
      );
    await page.getByTestId("sso-idp-force-authn").check();
    await page
      .getByTestId("sso-idp-authn-context")
      .fill(
        "urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport",
      );
    await page
      .getByTestId("sso-idp-secondary-signing-cert")
      .fill("MIICertSp2");
    await page
      .getByTestId("sso-idp-secondary-signing-key")
      .fill(secondarySigningKey);
    await page
      .getByTestId("sso-idp-secondary-encryption-cert")
      .fill("MIICertEnc2");
    await page
      .getByTestId("sso-idp-secondary-encryption-key")
      .fill(secondaryEncryptionKey);
    await page.getByTestId("sso-idp-save").click();

    const row = page.getByTestId(`sso-idp-row-${PROTO_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });
    await expect(row).toContainText("SAML");
    // Staged private keys are write-only and must never come back to the browser.
    await expect(page.getByTestId("perc-sso-idp-section")).not.toContainText(
      secondarySigningKey,
    );
    await expect(page.getByTestId("perc-sso-idp-section")).not.toContainText(
      secondaryEncryptionKey,
    );

    // Local configuration test reports the stored provider (with staged pairs) as valid.
    await page.getByTestId(`sso-idp-test-${PROTO_PROVIDER_ID}`).click();
    const result = page.getByTestId("sso-idp-test-result");
    await expect(result).toBeVisible({ timeout: 20_000 });
    await expect(result).toContainText(/valid|complete/i);

    // Edit: options and staged certificates prefilled; staged keys blank with keep hints.
    await page.getByTestId(`sso-idp-edit-${PROTO_PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-nameid-format")).toHaveValue(
      "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent",
    );
    await expect(page.getByTestId("sso-idp-force-authn")).toBeChecked();
    await expect(page.getByTestId("sso-idp-authn-context")).toHaveValue(
      "urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport",
    );
    await expect(
      page.getByTestId("sso-idp-secondary-signing-cert"),
    ).toHaveValue("MIICertSp2");
    await expect(page.getByTestId("sso-idp-secondary-signing-key")).toHaveValue(
      "",
    );
    await expect(
      page.getByTestId("sso-idp-secondary-signing-key-keep"),
    ).toBeVisible();
    await expect(
      page.getByTestId("sso-idp-secondary-encryption-cert"),
    ).toHaveValue("MIICertEnc2");
    await expect(
      page.getByTestId("sso-idp-secondary-encryption-key"),
    ).toHaveValue("");
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9317-saml-protocol-options.png",
      ),
    });

    // Explicit clear of the staged signing pair only; the staged encryption pair stays.
    await page.getByTestId("sso-idp-secondary-signing-clear").check();
    await expect(
      page.getByTestId("sso-idp-secondary-signing-cert"),
    ).toBeDisabled();
    await page.getByTestId("sso-idp-save").click();
    await expect(row).toBeVisible({ timeout: 20_000 });

    await page.getByTestId(`sso-idp-edit-${PROTO_PROVIDER_ID}`).click();
    await expect(
      page.getByTestId("sso-idp-secondary-signing-cert"),
    ).toHaveValue("");
    await expect(
      page.getByTestId("sso-idp-secondary-signing-key-keep"),
    ).toHaveCount(0);
    await expect(
      page.getByTestId("sso-idp-secondary-encryption-cert"),
    ).toHaveValue("MIICertEnc2");
    await page.getByTestId("sso-idp-cancel").click();
  });

  test("persists the SAML metadata URL and refresh interval across edits (#9364)", async ({
    page,
  }) => {
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-type").selectOption("SAML");
    await page.getByTestId("sso-idp-id").fill(METADATA_PROVIDER_ID);
    await page.getByTestId("sso-idp-entity-id").fill("https://idp.example.com/saml");
    await page
      .getByTestId("sso-idp-sso-url")
      .fill("https://idp.example.com/saml/sso");
    await page.getByTestId("sso-idp-idp-cert").fill("MIICertIdp");
    // Persisted schedule only: save validates the URL shape, it never fetches on save.
    await page
      .getByTestId("sso-idp-config-metadata-url")
      .fill("https://idp.example.com/metadata.xml");
    await page.getByTestId("sso-idp-config-metadata-interval").fill("24");
    await page.getByTestId("sso-idp-save").click();

    const row = page.getByTestId(`sso-idp-row-${METADATA_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });
    await expect(row).toContainText("SAML");

    // Edit: schedule round-trips through the server; no refresh has run yet, so no
    // last-refresh result is shown.
    await page.getByTestId(`sso-idp-edit-${METADATA_PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-config-metadata-url")).toHaveValue(
      "https://idp.example.com/metadata.xml",
    );
    await expect(page.getByTestId("sso-idp-config-metadata-interval")).toHaveValue(
      "24",
    );
    await expect(page.getByTestId("sso-idp-metadata-last-refreshed")).toHaveCount(0);
    await expect(page.getByTestId("sso-idp-metadata-last-error")).toHaveCount(0);
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9364-saml-metadata-refresh.png",
      ),
    });

    // Out-of-range interval is rejected locally without a save.
    await page.getByTestId("sso-idp-config-metadata-interval").fill("721");
    await page.getByTestId("sso-idp-save").click();
    await expect(page.getByTestId("sso-idp-form-errors")).toBeVisible();
    await expect(page.getByTestId("sso-idp-form-errors")).toContainText(/interval/i);
    await page.getByTestId("sso-idp-cancel").click();
    await expect(page.getByTestId("sso-idp-form")).toHaveCount(0);
  });

  test("failed SAML metadata refresh reconciles the persisted retry target into the editor (#9449)", async ({
    page,
  }) => {
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-type").selectOption("SAML");
    await page.getByTestId("sso-idp-id").fill(RETRY_PROVIDER_ID);
    await page.getByTestId("sso-idp-entity-id").fill("https://idp.example.com/saml");
    await page
      .getByTestId("sso-idp-sso-url")
      .fill("https://idp.example.com/saml/sso");
    await page.getByTestId("sso-idp-idp-cert").fill("MIICertIdp");
    // Persisted form field only: save validates the URL shape, it never fetches on save.
    await page
      .getByTestId("sso-idp-config-metadata-url")
      .fill("https://idp.example.com/saved-metadata.xml");
    await page.getByTestId("sso-idp-save").click();

    const row = page.getByTestId(`sso-idp-row-${RETRY_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });

    await page.getByTestId(`sso-idp-edit-${RETRY_PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-config-metadata-url")).toHaveValue(
      "https://idp.example.com/saved-metadata.xml",
    );
    await expect(page.getByTestId("sso-idp-metadata-last-error")).toHaveCount(0);

    // An unrelated unsaved edit must survive the failed-refresh reconciliation.
    await page.getByTestId("sso-idp-display-name").fill("QA 9449 Retry");
    // Ad-hoc refresh URL differs from the persisted form field. The host does not
    // resolve, so the server-side fetch fails: the server persists this ad-hoc URL
    // as the retry target plus a sanitized error, then returns an error (#9364).
    await page
      .getByTestId("sso-idp-metadata-url")
      .fill("https://idp.example.com/retry-metadata.xml");
    await page.getByTestId("sso-idp-metadata-refresh-btn").click();

    // Without reload, the editor reconciles the server-persisted retry target and
    // last-refresh result fields into the open form (#9449).
    await expect(page.getByTestId("sso-idp-config-metadata-url")).toHaveValue(
      "https://idp.example.com/retry-metadata.xml",
      { timeout: 30_000 },
    );
    await expect(page.getByTestId("sso-idp-metadata-last-error")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("sso-idp-metadata-last-error")).toContainText(
      /Metadata fetch failed/i,
    );
    // A failed refresh records the error but does not stamp a new last-success
    // time, and this provider never refreshed successfully: still absent.
    await expect(page.getByTestId("sso-idp-metadata-last-refreshed")).toHaveCount(0);
    await expect(page.getByTestId("sso-idp-display-name")).toHaveValue(
      "QA 9449 Retry",
    );
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9449-saml-refresh-reconcile.png",
      ),
    });

    // A subsequent save keeps the retry target instead of silently reverting it.
    await page.getByTestId("sso-idp-save").click();
    await expect(row).toBeVisible({ timeout: 20_000 });
    await page.getByTestId(`sso-idp-edit-${RETRY_PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-config-metadata-url")).toHaveValue(
      "https://idp.example.com/retry-metadata.xml",
    );
    await page.getByTestId("sso-idp-cancel").click();
    await expect(page.getByTestId("sso-idp-form")).toHaveCount(0);
  });

  test("saves transient NameID with a Stable Attribute and prefills both on edit (#9416)", async ({
    page,
  }) => {
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-type").selectOption("SAML");
    await page.getByTestId("sso-idp-id").fill(TRANSIENT_PROVIDER_ID);
    await page.getByTestId("sso-idp-entity-id").fill("https://idp.example.com/saml");
    await page
      .getByTestId("sso-idp-sso-url")
      .fill("https://idp.example.com/saml/sso");
    await page.getByTestId("sso-idp-idp-cert").fill("MIICertIdp");
    // The stable attribute gates the transient option: enter it first, then select.
    await page.getByTestId("sso-idp-stable-attribute").fill("uid");
    await page
      .getByTestId("sso-idp-nameid-format")
      .selectOption("urn:oasis:names:tc:SAML:2.0:nameid-format:transient");
    await page.getByTestId("sso-idp-save").click();

    const row = page.getByTestId(`sso-idp-row-${TRANSIENT_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });
    await expect(row).toContainText("SAML");

    // Edit: transient format and stable attribute round-trip through the server.
    await page.getByTestId(`sso-idp-edit-${TRANSIENT_PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-nameid-format")).toHaveValue(
      "urn:oasis:names:tc:SAML:2.0:nameid-format:transient",
    );
    await expect(page.getByTestId("sso-idp-stable-attribute")).toHaveValue("uid");
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9416-saml-transient-stable.png",
      ),
    });

    // Clearing the Stable Attribute while transient stays selected is rejected locally.
    await page.getByTestId("sso-idp-stable-attribute").fill("");
    await page.getByTestId("sso-idp-save").click();
    await expect(page.getByTestId("sso-idp-form-errors")).toBeVisible();
    await expect(page.getByTestId("sso-idp-form-errors")).toContainText(/Stable Attribute/);
    await page.getByTestId("sso-idp-cancel").click();
    await expect(page.getByTestId("sso-idp-form")).toHaveCount(0);
  });

  test("saves an extended kerberos NameID format and prefills it on edit (#9952)", async ({
    page,
  }) => {
    const KERBEROS_URN = "urn:oasis:names:tc:SAML:2.0:nameid-format:kerberos";
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-type").selectOption("SAML");
    await page.getByTestId("sso-idp-id").fill(EXTENDED_NAMEID_PROVIDER_ID);
    await page.getByTestId("sso-idp-entity-id").fill("https://idp.example.com/saml");
    await page
      .getByTestId("sso-idp-sso-url")
      .fill("https://idp.example.com/saml/sso");
    await page.getByTestId("sso-idp-idp-cert").fill("MIICertIdp");
    // Extended formats need no Stable Attribute gate; the canonicalization help shows
    // while one is selected.
    await expect(page.getByTestId("sso-idp-extended-nameid-help")).toHaveCount(0);
    await page
      .getByTestId("sso-idp-nameid-format")
      .selectOption(KERBEROS_URN);
    await expect(page.getByTestId("sso-idp-extended-nameid-help")).toBeVisible();
    await page.getByTestId("sso-idp-save").click();

    const row = page.getByTestId(`sso-idp-row-${EXTENDED_NAMEID_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });
    await expect(row).toContainText("SAML");

    // Edit: the extended format round-trips through the server.
    await page.getByTestId(`sso-idp-edit-${EXTENDED_NAMEID_PROVIDER_ID}`).click();
    await expect(page.getByTestId("sso-idp-nameid-format")).toHaveValue(
      KERBEROS_URN,
    );
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9952-saml-extended-nameid.png",
      ),
    });
    await page.getByTestId("sso-idp-cancel").click();
    await expect(page.getByTestId("sso-idp-form")).toHaveCount(0);
  });

  test("orders providers by displayOrder in the Admin table and the login providers payload (#9567)", async ({
    page,
  }) => {
    await openSsoTab(page);

    // The z-id provider carries the smaller display order: ID order alone would render it
    // last, so configured order winning is observable in both surfaces below.
    for (const [providerId, displayName, displayOrder] of [
      [ORDER_FIRST_ID, "QA Order First", "10"],
      [ORDER_SECOND_ID, "QA Order Second", "20"],
    ]) {
      await page.getByTestId("sso-idp-add").click();
      await expect(page.getByTestId("sso-idp-form")).toBeVisible();
      await page.getByTestId("sso-idp-id").fill(providerId);
      await page.getByTestId("sso-idp-display-name").fill(displayName);
      await page.getByTestId("sso-idp-display-order").fill(displayOrder);
      await page.getByTestId("sso-idp-issuer").fill("https://idp.example.com");
      await page.getByTestId("sso-idp-client-id").fill("percussion-qa");
      await page.getByTestId("sso-idp-client-secret").fill(CLIENT_SECRET);
      await page.getByTestId("sso-idp-enabled").check();
      await page.getByTestId("sso-idp-save").click();
      await expect(page.getByTestId(`sso-idp-row-${providerId}`)).toBeVisible({
        timeout: 20_000,
      });
    }

    // Admin table: displayOrder 10 (z-id) renders before displayOrder 20 (a-id).
    const tableOrder = await page
      .locator('[data-testid^="sso-idp-row-qa-sso-order-"]')
      .evaluateAll((els) =>
        els.map((el) => el.getAttribute("data-testid").replace("sso-idp-row-", "")),
      );
    expect(tableOrder).toEqual([ORDER_FIRST_ID, ORDER_SECOND_ID]);
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9567-sso-display-order.png",
      ),
    });

    // Edit round-trip: the stored order is prefilled in the form.
    await page.getByTestId(`sso-idp-edit-${ORDER_FIRST_ID}`).click();
    await expect(page.getByTestId("sso-idp-display-order")).toHaveValue("10");
    await expect(page.getByTestId("sso-idp-display-order-help")).toBeVisible();
    await page.getByTestId("sso-idp-cancel").click();
    await expect(page.getByTestId("sso-idp-form")).toHaveCount(0);

    // Login-page wire contract: GET /auth/sso/providers (what the login page renders) lists
    // the enabled providers in the same display order, carrying displayOrder integers.
    const payload = await page.evaluate(async (baseUrl) => {
      const res = await fetch(`${baseUrl}/Rhythmyx/auth/sso/providers`, {
        credentials: "same-origin",
      });
      return { status: res.status, body: await res.json() };
    }, BASE_URL);
    expect(payload.status).toBe(200);
    const ours = (payload.body.providers ?? []).filter((p) =>
      [ORDER_FIRST_ID, ORDER_SECOND_ID].includes(p.id),
    );
    expect(ours.map((p) => p.id)).toEqual([ORDER_FIRST_ID, ORDER_SECOND_ID]);
    expect(ours.map((p) => p.displayOrder)).toEqual([10, 20]);
  });

  test("exports a secret-redacted bundle and imports it back preserving stored secrets (#9568)", async ({
    page,
  }) => {
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-id").fill(BUNDLE_PROVIDER_ID);
    await page.getByTestId("sso-idp-display-name").fill("QA 9568 Bundle");
    await page.getByTestId("sso-idp-issuer").fill("https://idp.example.com");
    await page.getByTestId("sso-idp-client-id").fill("percussion-qa");
    await page.getByTestId("sso-idp-client-secret").fill(BUNDLE_SECRET);
    await page.getByTestId("sso-idp-save").click();
    const row = page.getByTestId(`sso-idp-row-${BUNDLE_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });

    // Export: the download never contains the stored client secret.
    await page.getByTestId("sso-idp-bundle-toggle").click();
    await expect(page.getByTestId("sso-idp-bundle-panel")).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("sso-idp-bundle-export").click(),
    ]);
    expect(download.suggestedFilename()).toBe("sso-idp-configs-export.json");
    const exportPath = path.join(
      __dirname,
      "..",
      "test-results",
      "live-proof-9568-sso-bundle-export.json",
    );
    await fs.promises.mkdir(path.dirname(exportPath), { recursive: true });
    await download.saveAs(exportPath);
    const exportedText = await fs.promises.readFile(exportPath, "utf8");
    expect(exportedText).not.toContain(BUNDLE_SECRET);
    expect(exportedText).toContain("***REDACTED***");
    const bundle = JSON.parse(exportedText);
    const entry = bundle.providers.find((p) => p.id === BUNDLE_PROVIDER_ID);
    expect(entry).toBeTruthy();
    expect(entry.clientSecret).toBe("***REDACTED***");
    expect(entry.clientSecretConfigured).toBe(true);

    // Re-import with a renamed display name and the redacted placeholder kept.
    entry.displayName = "QA 9568 Bundle Updated";
    const importPath = path.join(
      __dirname,
      "..",
      "test-results",
      "live-proof-9568-sso-bundle-import.json",
    );
    await fs.promises.writeFile(importPath, JSON.stringify(bundle, null, 2), "utf8");
    await page.getByTestId("sso-idp-bundle-file").setInputFiles(importPath);
    await page.getByTestId("sso-idp-bundle-preview").click();
    await expect(page.getByTestId("sso-idp-bundle-result")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("sso-idp-bundle-rows")).toContainText(
      BUNDLE_PROVIDER_ID,
    );
    await expect(page.getByTestId("sso-idp-bundle-rows")).toContainText(
      /preserved/i,
    );
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9568-sso-bundle.png",
      ),
    });
    await page.getByTestId("sso-idp-bundle-apply").click();
    await expect(page.getByTestId("sso-idp-notice")).toContainText(/applied/i, {
      timeout: 30_000,
    });
    await expect(row).toContainText("QA 9568 Bundle Updated");
    await expect(row).toContainText("Configured");
    await expect(page.getByTestId("perc-sso-idp-section")).not.toContainText(
      BUNDLE_SECRET,
    );

    // Cleanup: delete the QA provider.
    await page.getByTestId(`sso-idp-delete-${BUNDLE_PROVIDER_ID}`).click();
    await page.getByTestId(`sso-idp-delete-confirm-${BUNDLE_PROVIDER_ID}`).click();
    await expect(row).toHaveCount(0, { timeout: 20_000 });
  });

  test("delete prompts for step-up on HTTP 428 and retries (#9707)", async ({ page }) => {
    await openSsoTab(page);

    // Create the provider through the UI (interception not yet registered).
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-id").fill(STEPUP_PROVIDER_ID);
    await page.getByTestId("sso-idp-issuer").fill("https://idp.example.com");
    await page.getByTestId("sso-idp-client-id").fill("percussion-qa");
    await page.getByTestId("sso-idp-client-secret").fill(CLIENT_SECRET);
    await page.getByTestId("sso-idp-mapping-claim-0").fill("groups");
    await page.getByTestId("sso-idp-mapping-role-0").fill("Editor");
    await page.getByTestId("sso-idp-save").click();
    const row = page.getByTestId(`sso-idp-row-${STEPUP_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });

    // Simulate the enrolled-admin server response (#9707): the first DELETE answers
    // HTTP 428 STEP_UP_REQUIRED, the step-up verify call succeeds, and the UI retry
    // goes to the real server. The QA admin itself is not MFA-enrolled, so the server
    // would not 428 on its own (same interception pattern as
    // admin-auth-readiness.spec.js).
    let stepUpAnswered = false;
    await page.route("**/services/sso/idp-configs/**", async (route) => {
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

    await page.getByTestId(`sso-idp-delete-${STEPUP_PROVIDER_ID}`).click();
    await page.getByTestId(`sso-idp-delete-confirm-${STEPUP_PROVIDER_ID}`).click();

    // The paused delete prompts inline instead of surfacing a generic error.
    await page.getByTestId("sso-idp-stepup-input").fill("123456");
    await page.getByTestId("sso-idp-stepup-submit").click();

    // After verification the delete is retried against the real server and lands.
    await expect(row).toHaveCount(0, { timeout: 20_000 });
    await expect(page.getByTestId("sso-idp-notice")).toContainText(/deleted/i, {
      timeout: 15_000,
    });
  });

  test("SAML metadata refresh prompts for step-up on HTTP 428 and retries (#9777)", async ({
    page,
  }) => {
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-type").selectOption("SAML");
    await page.getByTestId("sso-idp-id").fill(REFRESH_STEPUP_PROVIDER_ID);
    await page.getByTestId("sso-idp-entity-id").fill("https://idp.example.com/saml");
    await page
      .getByTestId("sso-idp-sso-url")
      .fill("https://idp.example.com/saml/sso");
    await page.getByTestId("sso-idp-idp-cert").fill("MIICertIdp");
    await page.getByTestId("sso-idp-save").click();

    const row = page.getByTestId(`sso-idp-row-${REFRESH_STEPUP_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });

    await page.getByTestId(`sso-idp-edit-${REFRESH_STEPUP_PROVIDER_ID}`).click();
    await page
      .getByTestId("sso-idp-metadata-url")
      .fill("https://idp.example.com/stepup-metadata.xml");

    // Simulate the enrolled-admin server response (#9777): the first manual metadata
    // refresh answers HTTP 428 STEP_UP_REQUIRED, the step-up verify call succeeds, and
    // the UI retry goes to the real server (same interception pattern as the delete
    // step-up spec above). The QA admin itself is not MFA-enrolled, so the server
    // would not 428 on its own. The retry fetch fails (host does not resolve) exactly
    // like the #9449 spec, which is itself proof the retry reached the server: only a
    // real fetch failure persists the retry target and records the sanitized error.
    let stepUpAnswered = false;
    await page.route("**/services/sso/idp-configs/**", async (route) => {
      if (
        route.request().method() === "POST" &&
        route.request().url().includes("/metadata/refresh") &&
        !stepUpAnswered
      ) {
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

    await page.getByTestId("sso-idp-metadata-refresh-btn").click();

    // The paused refresh prompts inline instead of surfacing a generic error, and the
    // passkey-agnostic prompt is present (QA admin has no passkey status stub, so only
    // the TOTP path is asserted here; Vitest covers the passkey option wiring).
    await page.getByTestId("sso-idp-stepup-input").fill("123456");
    await page.getByTestId("sso-idp-stepup-submit").click();

    // After verification the refresh is retried against the real server: the ad-hoc URL
    // is persisted as the retry target and the sanitized fetch error is reconciled.
    await expect(page.getByTestId("sso-idp-stepup-input")).toHaveCount(0, {
      timeout: 20_000,
    });
    await expect(page.getByTestId("sso-idp-config-metadata-url")).toHaveValue(
      "https://idp.example.com/stepup-metadata.xml",
      { timeout: 30_000 },
    );
    await expect(page.getByTestId("sso-idp-metadata-last-error")).toContainText(
      /Metadata fetch failed/i,
      { timeout: 30_000 },
    );
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9777-saml-refresh-stepup.png",
      ),
    });

    await page.getByTestId("sso-idp-cancel").click();
    await page.getByTestId(`sso-idp-delete-${REFRESH_STEPUP_PROVIDER_ID}`).click();
    await page
      .getByTestId(`sso-idp-delete-confirm-${REFRESH_STEPUP_PROVIDER_ID}`)
      .click();
    await expect(row).toHaveCount(0, { timeout: 20_000 });
  });

  test("promotes a staged OIDC signing pair with confirmation and 428 step-up (#9799)", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-id").fill(PROMOTE_PROVIDER_ID);
    await page.getByTestId("sso-idp-issuer").fill("https://idp.example.com");
    await page.getByTestId("sso-idp-client-id").fill("percussion-qa");
    await page
      .getByTestId("sso-idp-token-auth-method")
      .selectOption("private_key_jwt");
    await page.getByTestId("sso-idp-signing-cert").fill(PROMOTE_PRIMARY_CERT);
    await page.getByTestId("sso-idp-signing-key").fill(PROMOTE_PRIMARY_KEY);
    await page.getByTestId("sso-idp-save").click();
    const row = page.getByTestId(`sso-idp-row-${PROMOTE_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });

    // Stage the secondary signing pair and save.
    await page.getByTestId(`sso-idp-edit-${PROMOTE_PROVIDER_ID}`).click();
    await page
      .getByTestId("sso-idp-secondary-signing-cert")
      .fill(PROMOTE_SECONDARY_CERT);
    await page
      .getByTestId("sso-idp-secondary-signing-key")
      .fill(PROMOTE_SECONDARY_KEY);
    await page.getByTestId("sso-idp-save").click();
    // Let the save finish and close the editor before reopening it (the row already exists
    // from the create step, so its visibility alone does not prove the save completed).
    await expect(page.getByTestId("sso-idp-form")).toHaveCount(0, { timeout: 20_000 });
    await expect(row).toBeVisible({ timeout: 20_000 });

    // Reopen the saved provider: the staged pair offers Promote to primary.
    await page.getByTestId(`sso-idp-edit-${PROMOTE_PROVIDER_ID}`).click();
    let stepUpAnswered = false;
    await page.route("**/signing-keypair/promote", async (route) => {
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

    // Confirmation dialog: cancel leaves the stored pair untouched, confirm proceeds.
    await page.getByTestId("sso-idp-promote-signing").click();
    await expect(page.getByTestId("sso-idp-promote-dialog")).toBeVisible();
    await expect(page.getByTestId("sso-idp-promote-dialog-body")).toContainText(
      /signing/i,
    );
    await page.getByTestId("sso-idp-promote-cancel").click();
    await expect(page.getByTestId("sso-idp-promote-dialog")).toHaveCount(0);

    await page.getByTestId("sso-idp-promote-signing").click();
    await page.getByTestId("sso-idp-promote-confirm").click();

    // The simulated 428 pauses for recent-MFA step-up; verify then retry against the server.
    await page.getByTestId("sso-idp-stepup-input").fill("123456");
    await page.getByTestId("sso-idp-stepup-submit").click();

    await expect(page.getByTestId("sso-idp-notice")).toContainText(/promoted/i, {
      timeout: 20_000,
    });
    // The promoted secondary certificate is now primary and the staged slot is cleared.
    await expect(page.getByTestId("sso-idp-signing-cert")).toHaveValue(
      PROMOTE_SECONDARY_CERT,
    );
    await expect(page.getByTestId("sso-idp-promote-signing")).toHaveCount(0);
    await expect(page.getByTestId("sso-idp-secondary-signing-cert")).toHaveValue("");

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9799-sp-keypair-promotion.png",
      ),
    });

    // Zero unexpected console/page errors: the only expected error-shaped entry is the
    // injected 428 STEP_UP_REQUIRED response surfaced by the browser's network logger.
    expect(
      consoleErrors.filter(
        (msg) => !/428|STEP_UP_REQUIRED|signing-keypair\/promote/i.test(msg),
      ),
    ).toEqual([]);

    await page.getByTestId("sso-idp-cancel").click();
    await page.getByTestId(`sso-idp-delete-${PROMOTE_PROVIDER_ID}`).click();
    await page
      .getByTestId(`sso-idp-delete-confirm-${PROMOTE_PROVIDER_ID}`)
      .click();
    await expect(row).toHaveCount(0, { timeout: 20_000 });
  });

  test("promotes a staged SAML encryption pair with confirmation (#9799)", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    await openSsoTab(page);
    await page.getByTestId("sso-idp-add").click();
    await expect(page.getByTestId("sso-idp-form")).toBeVisible();
    await page.getByTestId("sso-idp-type").selectOption("SAML");
    await page.getByTestId("sso-idp-id").fill(PROMOTE_ENC_PROVIDER_ID);
    await page.getByTestId("sso-idp-entity-id").fill("https://idp.example.com/saml");
    await page
      .getByTestId("sso-idp-sso-url")
      .fill("https://idp.example.com/saml/sso");
    await page.getByTestId("sso-idp-idp-cert").fill("MIICertIdp");
    await page
      .getByTestId("sso-idp-encryption-cert")
      .fill(PROMOTE_ENC_PRIMARY_CERT);
    await page
      .getByTestId("sso-idp-encryption-key")
      .fill(PROMOTE_ENC_PRIMARY_KEY);
    await page.getByTestId("sso-idp-save").click();
    const row = page.getByTestId(`sso-idp-row-${PROMOTE_ENC_PROVIDER_ID}`);
    await expect(row).toBeVisible({ timeout: 20_000 });

    await page.getByTestId(`sso-idp-edit-${PROMOTE_ENC_PROVIDER_ID}`).click();
    await page
      .getByTestId("sso-idp-secondary-encryption-cert")
      .fill(PROMOTE_ENC_SECONDARY_CERT);
    await page
      .getByTestId("sso-idp-secondary-encryption-key")
      .fill(PROMOTE_ENC_SECONDARY_KEY);
    await page.getByTestId("sso-idp-save").click();
    // Let the save finish and close the editor before reopening it (the row already exists
    // from the create step, so its visibility alone does not prove the save completed).
    await expect(page.getByTestId("sso-idp-form")).toHaveCount(0, { timeout: 20_000 });
    await expect(row).toBeVisible({ timeout: 20_000 });

    await page.getByTestId(`sso-idp-edit-${PROMOTE_ENC_PROVIDER_ID}`).click();
    await page.getByTestId("sso-idp-promote-encryption").click();
    await expect(page.getByTestId("sso-idp-promote-dialog-body")).toContainText(
      /encryption/i,
    );
    await page.getByTestId("sso-idp-promote-confirm").click();

    await expect(page.getByTestId("sso-idp-notice")).toContainText(/promoted/i, {
      timeout: 20_000,
    });
    await expect(page.getByTestId("sso-idp-encryption-cert")).toHaveValue(
      PROMOTE_ENC_SECONDARY_CERT,
    );
    await expect(page.getByTestId("sso-idp-promote-encryption")).toHaveCount(0);
    expect(consoleErrors).toEqual([]);

    await page.getByTestId("sso-idp-cancel").click();
    await page.getByTestId(`sso-idp-delete-${PROMOTE_ENC_PROVIDER_ID}`).click();
    await page
      .getByTestId(`sso-idp-delete-confirm-${PROMOTE_ENC_PROVIDER_ID}`)
      .click();
    await expect(row).toHaveCount(0, { timeout: 20_000 });
  });
});
