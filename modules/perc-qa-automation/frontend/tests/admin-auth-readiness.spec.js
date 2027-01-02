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
 * Admin Auth & MFA Readiness tool (Milestone 1 / #48).
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/admin-auth-readiness.spec.js
 *   npm run test:surface -- --tag auth-readiness
 *
 * @tag auth-readiness
 * @tag admin
 */

const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, loginAsEditor, BASE_URL } = require("./helpers/auth");
const { proofScreenshot } = require("./helpers/proof-shot");

function adminToolsUrl() {
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=tools&_=${Date.now()}`;
}

/**
 * @param {import('@playwright/test').Page} page
 */
async function openAuthReadinessPanel(page) {
  await page.goto(adminToolsUrl(), { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("perc-spa-app")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("perc-admin-shell")).toBeVisible({
    timeout: 30_000,
  });
  const toolsTab = page.getByTestId("tab-tools");
  if (await toolsTab.isVisible().catch(() => false)) {
    await toolsTab.click();
  }
  await expect(page.getByTestId("perc-tools-section")).toBeVisible({
    timeout: 15_000,
  });
  await page.getByTestId("tool-tab-auth-readiness").click();
  await expect(page.getByTestId("perc-auth-readiness")).toBeVisible({
    timeout: 20_000,
  });
}

/**
 * Deterministic readiness report for the filter/validation cases below.
 * The live-cell report may carry zero account issues, which would make
 * filter assertions vacuous; the panel chrome is still the real cell UI.
 */
const MOCK_REPORT = {
  overallStatus: "WARN",
  mfaMode: "optional",
  passwordMinLength: 12,
  clusterKeyFingerprint: "qa-fingerprint",
  infraChecks: [
    {
      code: "MAIL",
      label: "Mail delivery",
      status: "PASS",
      summary: "SMTP reachable",
      remediation: "",
    },
  ],
  accountSummary: {
    totalAccounts: 3,
    internalAccounts: 3,
    directoryAccounts: 0,
    readyCount: 0,
    missingEmailCount: 1,
    malformedEmailCount: 1,
    duplicateEmailCount: 0,
    unverifiedEmailCount: 0,
    mfaEnrolledCount: 1,
    totpEnrolledCount: 1,
    passkeyEnrolledCount: 0,
  },
  accountIssues: [
    {
      userName: "qa-no-email",
      providerType: "INTERNAL",
      email: "",
      emailVerified: false,
      totpCount: 0,
      passkeyCount: 0,
      issues: ["MISSING_EMAIL", "NO_MFA_ENROLLED"],
    },
    {
      userName: "qa-bad-email",
      providerType: "INTERNAL",
      email: "not-an-email",
      emailVerified: false,
      totpCount: 0,
      passkeyCount: 0,
      issues: ["MALFORMED_EMAIL"],
    },
    {
      userName: "qa-no-mfa",
      providerType: "INTERNAL",
      email: "qa-no-mfa@example.com",
      emailVerified: true,
      totpCount: 0,
      passkeyCount: 0,
      issues: ["NO_MFA_ENROLLED"],
    },
  ],
};

/**
 * Serve {@link MOCK_REPORT} for the readiness GET.
 *
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<void>}
 */
async function mockReadinessReport(page) {
  await page.route("**/auth/admin/readiness", async (route) => {
    if (route.request().method() === "GET" || route.request().method() === "POST") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_REPORT),
      });
    }
    return route.continue();
  });
}


function mockAdminUserPolicyBody() {
  return JSON.stringify({
    AdminUserPolicyResponse: {
      userName: "qa-no-mfa",
      accountPolicy: "INTERACTIVE_MFA_REQUIRED",
      mfaEnforcementCohort: null,
      systemServiceUser: false,
    },
  });
}

test.describe("Admin Auth & MFA Readiness @auth-readiness @admin", () => {
  test("Admin can open readiness report with summary, infra checks, and mail test form", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);

    await expect(page.getByTestId("auth-readiness-summary")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("auth-readiness-infra-table")).toBeVisible();
    await expect(
      page.getByTestId("auth-readiness-mail-test-form"),
    ).toBeVisible();
    // #9276: SSO health checks are always present (PASS with no enabled providers on a
    // fresh cell) and the localized SSO section sits below the infra table.
    await expect(
      page.getByTestId("auth-infra-row-SSO_SAML_CERTIFICATE"),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.getByTestId("auth-infra-row-SSO_OIDC_CONFIGURATION"),
    ).toBeVisible();
    // #9433: the SCIM bearer token expiry check is reported alongside the SSO checks.
    await expect(
      page.getByTestId("auth-infra-row-SSO_SCIM_TOKEN"),
    ).toBeVisible();
    // #9484: SAML SP certificate expiry and metadata-refresh health are reported alongside.
    await expect(
      page.getByTestId("auth-infra-row-SSO_SAML_SP_CERTIFICATE"),
    ).toBeVisible();
    await expect(
      page.getByTestId("auth-infra-row-SSO_SAML_METADATA_REFRESH"),
    ).toBeVisible();
    // #9659: OIDC SP signing certificate expiry health is reported alongside.
    await expect(
      page.getByTestId("auth-infra-row-SSO_OIDC_SP_CERTIFICATE"),
    ).toBeVisible();
    // #9706/#9798: HA storage checks for account links, IdP configs, and SCIM state.
    await expect(
      page.getByTestId("auth-infra-row-SSO_ACCOUNT_LINKS"),
    ).toBeVisible();
    await expect(
      page.getByTestId("auth-infra-row-SSO_IDP_CONFIG_STORAGE"),
    ).toBeVisible();
    await expect(
      page.getByTestId("auth-infra-row-SSO_SCIM_STORAGE"),
    ).toBeVisible();
    await expect(page.getByTestId("auth-readiness-sso-health")).toBeVisible();
    // #9840: WebAuthn attestation policy, trust-anchor keystore & FIDO MDS health.
    await expect(
      page.getByTestId("auth-infra-row-WEBAUTHN_TRUST_ANCHORS"),
    ).toBeVisible();
    await expect(
      page.getByTestId("auth-infra-row-WEBAUTHN_TRUST_ANCHORS"),
    ).toContainText("WebAuthn Attestation");
    await expect(page.getByTestId("auth-readiness-scim-hint")).toBeVisible();
    await expect(page.getByTestId("auth-readiness-error")).toHaveCount(0);
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
  });

  test("SSO health rows render and Open SSO Providers switches to the SSO tab (#9276)", async ({
    page,
  }) => {
    const ssoReport = {
      ...MOCK_REPORT,
      overallStatus: "FAIL",
      infraChecks: [
        {
          code: "SSO_SAML_CERTIFICATE",
          label: "SAML IdP Certificate Expiry",
          status: "WARN",
          summary:
            "SAML IdP (saml-idp): certificate expiring 2027-01-05T12:00:00Z (within 30 days); only 1 valid certificate remains during rollover",
          remediation: "Open SSO Providers and replace the certificate.",
        },
        {
          code: "SSO_OIDC_CONFIGURATION",
          label: "OIDC Provider Configuration",
          status: "FAIL",
          summary: "OIDC IdP (oidc-idp): missing issuer, jwksUri",
          remediation: "Open SSO Providers and set the missing values.",
        },
        {
          code: "SSO_OIDC_SP_CERTIFICATE",
          label: "OIDC SP Certificate Expiry",
          status: "FAIL",
          summary:
            "OIDC IdP (oidc-idp): primary signing certificate expiring 2027-01-05T12:00:00Z (within 30 days); secondary signing certificate expired 2026-12-20T12:00:00Z",
          remediation:
            "Open SSO Providers and replace or promote the expiring/expired OIDC SP signing keypair(s).",
        },
      ],
    };
    await page.route("**/auth/admin/readiness", async (route) => {
      if (route.request().method() === "GET" || route.request().method() === "POST") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(ssoReport),
        });
      }
      return route.continue();
    });

    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);

    await expect(
      page.getByTestId("auth-infra-row-SSO_SAML_CERTIFICATE"),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.getByTestId("auth-infra-row-SSO_SAML_CERTIFICATE"),
    ).toContainText("within 30 days");
    await expect(
      page.getByTestId("auth-infra-row-SSO_OIDC_CONFIGURATION"),
    ).toContainText("missing issuer");
    await expect(
      page.getByTestId("auth-infra-row-SSO_OIDC_SP_CERTIFICATE"),
    ).toContainText("secondary signing certificate expired");
    await expect(
      page.getByTestId("auth-infra-row-SSO_OIDC_SP_CERTIFICATE"),
    ).toContainText("primary signing certificate expiring");
    await expect(page.getByTestId("auth-readiness-sso-hint")).toContainText(
      "SSO Providers",
    );

    // Proof capture: readiness panel with the SSO rows + health section visible.
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9276-sso-health.png",
      ),
    });

    await page.getByTestId("auth-readiness-sso-open").click();
    await expect(page.getByTestId("tab-sso")).toHaveAttribute(
      "aria-selected",
      "true",
      { timeout: 15_000 },
    );
    await expect(page.getByTestId("perc-sso-idp-section")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
  });

  test("SAML SP certificate expiry and metadata refresh rows render (#9484)", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err && err.message ? err.message : err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    const samlSpReport = {
      ...MOCK_REPORT,
      overallStatus: "FAIL",
      infraChecks: [
        {
          code: "SSO_SAML_SP_CERTIFICATE",
          label: "SAML SP Certificate Expiry",
          status: "FAIL",
          summary:
            "SAML IdP (saml-idp): primary encryption certificate expired 2026-12-20T12:00:00Z; secondary signing certificate expiring 2027-01-05T12:00:00Z (within 30 days)",
          remediation:
            "Open SSO Providers and replace or promote the expiring/expired SP signing/encryption keypair(s); keep staged secondary keypairs valid during rollover.",
        },
        {
          code: "SSO_SAML_METADATA_REFRESH",
          label: "SAML Metadata Refresh",
          status: "WARN",
          summary:
            "SAML IdP (saml-idp): last metadata refresh failed: HTTP 503 from idp.example.com",
          remediation:
            "Open SSO Providers, refresh the SAML metadata, verify the persisted metadata URL and that the server can reach it, then re-check readiness.",
        },
      ],
    };
    await page.route("**/auth/admin/readiness", async (route) => {
      if (route.request().method() === "GET" || route.request().method() === "POST") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(samlSpReport),
        });
      }
      return route.continue();
    });

    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);

    await expect(
      page.getByTestId("auth-infra-row-SSO_SAML_SP_CERTIFICATE"),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.getByTestId("auth-infra-row-SSO_SAML_SP_CERTIFICATE"),
    ).toContainText("primary encryption certificate expired");
    await expect(
      page.getByTestId("auth-infra-row-SSO_SAML_SP_CERTIFICATE"),
    ).toContainText("secondary signing certificate expiring");
    await expect(
      page.getByTestId("auth-infra-row-SSO_SAML_METADATA_REFRESH"),
    ).toContainText("last metadata refresh failed");
    await expect(page.getByTestId("auth-readiness-sso-health")).toBeVisible();

    // Proof capture: readiness panel with the SAML SP certificate + metadata refresh rows.
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9484-saml-sp-metadata.png",
      ),
    });

    await page.getByTestId("auth-readiness-sso-open").click();
    await expect(page.getByTestId("tab-sso")).toHaveAttribute(
      "aria-selected",
      "true",
      { timeout: 15_000 },
    );
    await expect(page.getByTestId("perc-sso-idp-section")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test("SCIM bearer token expiry row renders and links to SCIM provisioning (#9433)", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err && err.message ? err.message : err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    const scimReport = {
      ...MOCK_REPORT,
      overallStatus: "WARN",
      infraChecks: [
        {
          code: "SSO_SCIM_TOKEN",
          label: "SCIM Bearer Token Expiry",
          status: "WARN",
          summary:
            "1 configured SCIM bearer token(s) expiring within 30 days (earliest expiry 2027-01-05T12:00:00Z)",
          remediation:
            "Open SSO Providers and use SCIM Provisioning to rotate the expiring or expired SCIM bearer token(s), or revoke tokens that are no longer used.",
        },
      ],
    };
    await page.route("**/auth/admin/readiness", async (route) => {
      if (route.request().method() === "GET" || route.request().method() === "POST") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(scimReport),
        });
      }
      return route.continue();
    });

    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);

    await expect(
      page.getByTestId("auth-infra-row-SSO_SCIM_TOKEN"),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.getByTestId("auth-infra-row-SSO_SCIM_TOKEN"),
    ).toContainText("within 30 days");
    await expect(page.getByTestId("auth-readiness-scim-hint")).toContainText(
      "SCIM Provisioning",
    );

    // Proof capture: readiness panel with the SCIM token expiry row + hint visible.
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9433-scim-token.png",
      ),
    });

    await page.getByTestId("auth-readiness-sso-open").click();
    await expect(page.getByTestId("tab-sso")).toHaveAttribute(
      "aria-selected",
      "true",
      { timeout: 15_000 },
    );
    await expect(page.getByTestId("perc-scim-section")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test("HA storage checks for account links, IdP configs, and SCIM render and open SSO tab (#9798)", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err && err.message ? err.message : err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    const haStorageReport = {
      ...MOCK_REPORT,
      overallStatus: "WARN",
      infraChecks: [
        {
          code: "SSO_ACCOUNT_LINKS",
          label: "SSO Account Links (HA Storage)",
          status: "PASS",
          summary: "SSO account links are stored in the shared database (2 link(s) stored).",
          remediation: "",
        },
        {
          code: "SSO_IDP_CONFIG_STORAGE",
          label: "SSO IdP Configurations (HA Storage)",
          status: "WARN",
          summary:
            "SSO identity-provider configurations are stored in the node-local legacy JSON registry (rxconfig/SsoIdp/idp-configs.json), not the shared database.",
          remediation:
            "Apply the database schema upgrade (PSX_SSO_IDP_CONFIG) and ensure the database-backed SSO IdP configuration store is available on every cluster node so provider edits do not diverge between nodes.",
        },
        {
          code: "SSO_SCIM_STORAGE",
          label: "SCIM Provisioning State (HA Storage)",
          status: "PASS",
          summary:
            "SCIM provisioning state is stored in the shared database (1 bearer token(s) configured).",
          remediation: "",
        },
      ],
    };
    await page.route("**/auth/admin/readiness", async (route) => {
      if (route.request().method() === "GET" || route.request().method() === "POST") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(haStorageReport),
        });
      }
      return route.continue();
    });

    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);

    await expect(
      page.getByTestId("auth-infra-row-SSO_ACCOUNT_LINKS"),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.getByTestId("auth-infra-row-SSO_IDP_CONFIG_STORAGE"),
    ).toContainText("idp-configs.json");
    await expect(
      page.getByTestId("auth-infra-row-SSO_SCIM_STORAGE"),
    ).toContainText("shared database");
    await expect(page.getByTestId("auth-readiness-sso-health")).toBeVisible();
    await page.getByTestId("auth-readiness-sso-open").click();
    await expect(page.getByTestId("tab-sso")).toHaveAttribute(
      "aria-selected",
      "true",
      { timeout: 15_000 },
    );
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test("WebAuthn trust-anchor attestation health row renders with remediation (#9840)", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) =>
      consoleErrors.push(String(err && err.message ? err.message : err)),
    );
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    const trustAnchorReport = {
      ...MOCK_REPORT,
      overallStatus: "FAIL",
      infraChecks: [
        {
          code: "WEBAUTHN_TRUST_ANCHORS",
          label: "WebAuthn Attestation & Trust Anchors",
          status: "FAIL",
          summary:
            "auth.webauthn.attestation must be none or direct: indirect; WebAuthn trust-anchor keystore not found: rxconfig/Server/webauthn-trust-anchors.p12",
          remediation:
            "Review auth.webauthn.attestation, allowedAaguids/blockedAaguids, and auth.webauthn.trustAnchors.* in server.properties (or Admin → System Tools → Configuration Catalog) and fix the reported values.",
        },
      ],
    };
    await page.route("**/auth/admin/readiness", async (route) => {
      if (
        route.request().method() === "GET" ||
        route.request().method() === "POST"
      ) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(trustAnchorReport),
        });
      }
      return route.continue();
    });

    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);

    const trustAnchorRow = page.getByTestId(
      "auth-infra-row-WEBAUTHN_TRUST_ANCHORS",
    );
    await expect(trustAnchorRow).toBeVisible({ timeout: 20_000 });
    await expect(trustAnchorRow).toContainText(
      "WebAuthn Attestation & Trust Anchors",
    );
    await expect(trustAnchorRow).toContainText("keystore not found");
    await expect(trustAnchorRow).toContainText("Configuration Catalog");
    await expect(page.getByTestId("auth-readiness-error")).toHaveCount(0);
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);

    // Proof capture: readiness panel with the WebAuthn trust-anchor row + remediation.
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9840-webauthn-trust-anchors.png",
      ),
    });
    expect(consoleErrors).toEqual([]);
  });

  test("non-Admin is denied Admin tools and auth readiness panel", async ({
    page,
  }) => {
    await loginAsEditor(page);
    await page.goto(adminToolsUrl(), { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("perc-spa-app")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("perc-auth-readiness")).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect(page.getByTestId("perc-admin-shell")).toHaveCount(0);
  });

  test("issue filter narrows account rows and shows the empty state", async ({
    page,
  }) => {
    await mockReadinessReport(page);
    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);

    await expect(page.getByTestId("auth-account-row-qa-no-email")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("auth-account-row-qa-bad-email")).toBeVisible();
    await expect(page.getByTestId("auth-account-row-qa-no-mfa")).toBeVisible();

    // MISSING_EMAIL keeps only the account flagged with that issue.
    await page.getByTestId("auth-readiness-issue-filter").selectOption("MISSING_EMAIL");
    await expect(page.getByTestId("auth-account-row-qa-no-email")).toBeVisible();
    await expect(page.getByTestId("auth-account-row-qa-bad-email")).toHaveCount(0);
    await expect(page.getByTestId("auth-account-row-qa-no-mfa")).toHaveCount(0);

    // A filter matching nothing renders the panel empty state, not a stale table.
    await page.getByTestId("auth-readiness-issue-filter").selectOption("DUPLICATE_EMAIL");
    await expect(page.getByTestId("auth-readiness-accounts-empty")).toBeVisible();
    await expect(page.getByTestId("auth-readiness-accounts-table")).toHaveCount(0);

    // ALL restores every row.
    await page.getByTestId("auth-readiness-issue-filter").selectOption("ALL");
    await expect(page.getByTestId("auth-account-row-qa-no-mfa")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByTestId("auth-readiness-error")).toHaveCount(0);
  });

  test("mail-test form validates empty recipient and reports a mocked send", async ({
    page,
  }) => {
    await mockReadinessReport(page);
    await page.route("**/auth/admin/mail/test", async (route) => {
      if (route.request().method() !== "POST") {
        return route.continue();
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          AuthMailTestResult: {
            sent: true,
            recipient: "qa-admin@example.com",
            source: "SMTP",
            message: "Test email sent",
          },
        }),
      });
    });

    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);
    await expect(page.getByTestId("auth-readiness-summary")).toBeVisible({
      timeout: 20_000,
    });

    // #9203: the example-address placeholder is cataloged via ADMIN_MSG.
    await expect(
      page.getByTestId("auth-readiness-mail-test-input"),
    ).toHaveAttribute("placeholder", "admin@example.com");

    // Empty recipient is rejected client-side with the inline result alert.
    await page.getByTestId("auth-readiness-mail-test-submit").click();
    await expect(page.getByTestId("auth-readiness-mail-test-result")).toContainText(
      "Recipient email address is required.",
      { timeout: 15_000 },
    );

    // A valid recipient submits and surfaces the server result message.
    await page
      .getByTestId("auth-readiness-mail-test-input")
      .fill("qa-admin@example.com");
    await page.getByTestId("auth-readiness-mail-test-submit").click();
    await expect(page.getByTestId("auth-readiness-mail-test-result")).toContainText(
      "Test email sent",
      { timeout: 20_000 },
    );
    await expect(page.getByTestId("auth-readiness-mail-test-result")).toContainText(
      "SMTP",
    );
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
  });

  test("break-glass recovery validates target and note before submitting", async ({
    page,
  }) => {
    await mockReadinessReport(page);
    await page.route("**/auth/admin/recovery", async (route) => {
      if (route.request().method() !== "POST") {
        return route.continue();
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          AdminRecoveryResponse: {
            issued: true,
            targetUserName: "qa-no-mfa",
            recoveryMode: "TEMP_PASSWORD",
            delivery: "EMAIL",
            expiresAt: "",
            message: "Recovery issued for qa-no-mfa",
          },
        }),
      });
    });

    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);
    await expect(page.getByTestId("auth-admin-recovery-section")).toBeVisible({
      timeout: 20_000,
    });

    // Empty target is rejected before any recovery request.
    await page.getByTestId("auth-admin-recovery-submit").click();
    await expect(page.getByTestId("auth-admin-recovery-error")).toContainText(
      "Target username is required.",
      { timeout: 15_000 },
    );

    // Target present but verification note too short is rejected client-side.
    await page.getByTestId("auth-admin-recovery-user").fill("qa-no-mfa");
    await page.getByTestId("auth-admin-recovery-note").fill("short");
    await page.getByTestId("auth-admin-recovery-submit").click();
    await expect(page.getByTestId("auth-admin-recovery-error")).toContainText(
      "at least 10 characters",
      { timeout: 15_000 },
    );

    // The per-row Recover action pre-fills the recovery target.
    await page.getByTestId("auth-account-recover-qa-no-mfa").click();
    await expect(page.getByTestId("auth-admin-recovery-user")).toHaveValue(
      "qa-no-mfa",
    );

    // A complete submission surfaces the issued-recovery status.
    await page
      .getByTestId("auth-admin-recovery-note")
      .fill("Identity verified by phone callback #8772");
    await page.getByTestId("auth-admin-recovery-submit").click();
    await expect(page.getByTestId("auth-admin-recovery-status")).toContainText(
      "Recovery issued for qa-no-mfa",
      { timeout: 20_000 },
    );
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-8772-auth-readiness.png",
      ),
    });
  });

  test("factor inspector shows enrolled passkey and TOTP metadata without secrets (#9240)", async ({
    page,
  }) => {
    await mockReadinessReport(page);
    await page.route("**/auth/admin/users/**", async (route) => {
      const request = route.request();
      const url = request.url();
      if (request.method() === "GET" && url.includes("/sessions")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ArrayList: [] }),
        });
      }
      if (request.method() === "GET" && url.includes("/sso-links")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ArrayList: [] }),
        });
      }
      if (request.method() === "GET" && url.includes("/factors")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            AdminUserFactorsResponse: {
              userName: "qa-no-mfa",
              providerType: "INTERNAL",
              mfaEnrollmentState: "ENROLLED",
              passkeys: [
                {
                  passkeyId: "pk-qa-1",
                  label: "QA laptop key",
                  aaguid: "",
                  transports: ["internal"],
                  backupEligible: false,
                  backupState: false,
                  createdAt: "2026-01-02T03:04:05Z",
                  lastUsedAt: "2026-02-03T04:05:06Z",
                },
              ],
              totpFactors: [
                {
                  totpId: "totp-qa-1",
                  label: "QA authenticator",
                  algorithm: "SHA1",
                  digits: 6,
                  periodSeconds: 30,
                  status: "ACTIVE",
                  createdAt: "2026-01-01T00:00:00Z",
                  verifiedAt: "2026-01-01T00:05:00Z",
                  lastUsedAt: null,
                },
              ],
              recoveryCodesRemaining: 9,
            },
          }),
        });
      }
      if (request.method() === "GET" && url.endsWith("/policy")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: mockAdminUserPolicyBody(),
        });
      }
      return route.continue();
    });

    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);
    await expect(page.getByTestId("auth-readiness-summary")).toBeVisible({
      timeout: 20_000,
    });

    // Per-row Inspect action (and the lookup form behind it) drives the inspector.
    await page.getByTestId("auth-account-inspect-qa-no-mfa").click();
    await expect(page.getByTestId("auth-factor-passkey-row-pk-qa-1")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("auth-factor-passkey-row-pk-qa-1")).toContainText(
      "QA laptop key",
    );
    await expect(page.getByTestId("auth-factor-passkey-row-pk-qa-1")).toContainText(
      "2026-01-02T03:04:05Z",
    );
    await expect(page.getByTestId("auth-factor-totp-row-totp-qa-1")).toBeVisible();
    await expect(page.getByTestId("auth-factor-totp-row-totp-qa-1")).toContainText(
      "QA authenticator",
    );
    // Metadata only: no secret-shaped material anywhere in the inspector.
    const inspectorText = await page
      .getByTestId("auth-factor-inspector-result")
      .innerText();
    expect(inspectorText).not.toContain("secret");
    expect(inspectorText).not.toContain("otpauth");
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9240-factor-inspector.png",
      ),
    });
  });

  test("factor inspector revokes one passkey only after inline confirmation (#9240)", async ({
    page,
  }) => {
    await mockReadinessReport(page);
    let revoked = false;
    await page.route("**/auth/admin/users/**", async (route) => {
      const request = route.request();
      const url = request.url();
      if (request.method() === "DELETE" && url.includes("/passkeys/pk-qa-1")) {
        revoked = true;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            MfaActionResult: {
              success: true,
              message: "Passkey revoked for user qa-no-mfa.",
            },
          }),
        });
      }
      if (request.method() === "GET" && url.includes("/sessions")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ArrayList: [] }),
        });
      }
      if (request.method() === "GET" && url.includes("/sso-links")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ArrayList: [] }),
        });
      }
      if (request.method() === "GET" && url.includes("/factors")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            AdminUserFactorsResponse: {
              userName: "qa-no-mfa",
              providerType: "INTERNAL",
              mfaEnrollmentState: revoked ? "ENROLLED" : "ENROLLED",
              passkeys: revoked
                ? []
                : [
                    {
                      passkeyId: "pk-qa-1",
                      label: "QA laptop key",
                      aaguid: "",
                      transports: ["internal"],
                      backupEligible: false,
                      backupState: false,
                      createdAt: "2026-01-02T03:04:05Z",
                      lastUsedAt: null,
                    },
                  ],
              totpFactors: [],
              recoveryCodesRemaining: 9,
            },
          }),
        });
      }
      if (request.method() === "GET" && url.endsWith("/policy")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: mockAdminUserPolicyBody(),
        });
      }
      return route.continue();
    });

    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);
    await expect(page.getByTestId("auth-readiness-summary")).toBeVisible({
      timeout: 20_000,
    });

    await page.getByTestId("auth-account-inspect-qa-no-mfa").click();
    await expect(page.getByTestId("auth-factor-passkey-row-pk-qa-1")).toBeVisible({
      timeout: 20_000,
    });

    // First click only arms the confirmation; nothing is sent yet.
    await page.getByTestId("auth-factor-passkey-revoke-pk-qa-1").click();
    await expect(
      page.getByTestId("auth-factor-passkey-revoke-confirm-pk-qa-1"),
    ).toBeVisible({ timeout: 15_000 });
    expect(revoked).toBe(false);

    await page.getByTestId("auth-factor-passkey-revoke-confirm-pk-qa-1").click();
    await expect(page.getByTestId("auth-factor-status")).toContainText(
      "Passkey revoked for user qa-no-mfa.",
      { timeout: 20_000 },
    );
    expect(revoked).toBe(true);
    await expect(page.getByTestId("auth-factor-passkeys-empty")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
  });

  test("factor inspector lists trusted devices and revokes one after inline confirmation (#9402)", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    await mockReadinessReport(page);
    let revoked = false;
    await page.route("**/auth/admin/users/**", async (route) => {
      const request = route.request();
      const url = request.url();
      if (
        request.method() === "DELETE" &&
        url.includes("/trusted-devices/td-qa-1")
      ) {
        revoked = true;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            MfaActionResult: {
              success: true,
              message: "Trusted device revoked for user qa-no-mfa.",
            },
          }),
        });
      }
      if (request.method() === "GET" && url.includes("/sessions")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ArrayList: [] }),
        });
      }
      if (request.method() === "GET" && url.includes("/sso-links")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ArrayList: [] }),
        });
      }
      if (request.method() === "GET" && url.includes("/factors")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            AdminUserFactorsResponse: {
              userName: "qa-no-mfa",
              providerType: "INTERNAL",
              mfaEnrollmentState: "ENROLLED",
              passkeys: [],
              totpFactors: [],
              trustedDevices: revoked
                ? []
                : [
                    {
                      deviceId: "td-qa-1",
                      label: "QA office browser",
                      createdAt: "2026-01-02T03:04:05Z",
                      expiresAt: "2026-02-02T03:04:05Z",
                      lastUsedAt: null,
                    },
                  ],
              trustedDeviceCount: revoked ? 0 : 1,
              recoveryCodesRemaining: 9,
            },
          }),
        });
      }
      if (request.method() === "GET" && url.endsWith("/policy")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: mockAdminUserPolicyBody(),
        });
      }
      return route.continue();
    });

    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);
    await expect(page.getByTestId("auth-readiness-summary")).toBeVisible({
      timeout: 20_000,
    });

    await page.getByTestId("auth-account-inspect-qa-no-mfa").click();
    await expect(
      page.getByTestId("auth-factor-trusted-device-row-td-qa-1"),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.getByTestId("auth-factor-trusted-device-row-td-qa-1"),
    ).toContainText("QA office browser");
    // Metadata only: no token/hash material rendered for trusted devices.
    const inspectorText = await page
      .getByTestId("auth-factor-inspector-result")
      .innerText();
    expect(inspectorText).not.toContain("tokenHash");
    expect(inspectorText).not.toContain("rawToken");

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9402-trusted-devices.png",
      ),
    });

    // First click only arms the inline confirmation; nothing is sent yet.
    await page
      .getByTestId("auth-factor-trusted-device-revoke-td-qa-1")
      .click();
    await expect(
      page.getByTestId("auth-factor-trusted-device-revoke-confirm-td-qa-1"),
    ).toBeVisible({ timeout: 15_000 });
    expect(revoked).toBe(false);

    await page
      .getByTestId("auth-factor-trusted-device-revoke-confirm-td-qa-1")
      .click();
    await expect(page.getByTestId("auth-factor-status")).toContainText(
      "Trusted device revoked for user qa-no-mfa.",
      { timeout: 20_000 },
    );
    expect(revoked).toBe(true);
    await expect(
      page.getByTestId("auth-factor-trusted-devices-empty"),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test("factor inspector revokes all trusted devices only after confirmation (#9402)", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    await mockReadinessReport(page);
    let revokedAll = false;
    await page.route("**/auth/admin/users/**", async (route) => {
      const request = route.request();
      const url = request.url();
      if (
        request.method() === "DELETE" &&
        /\/trusted-devices$/.test(url)
      ) {
        revokedAll = true;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            MfaActionResult: {
              success: true,
              message: "All trusted devices revoked for user qa-no-mfa.",
            },
          }),
        });
      }
      if (request.method() === "GET" && url.includes("/sessions")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ArrayList: [] }),
        });
      }
      if (request.method() === "GET" && url.includes("/sso-links")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ArrayList: [] }),
        });
      }
      if (request.method() === "GET" && url.includes("/factors")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            AdminUserFactorsResponse: {
              userName: "qa-no-mfa",
              providerType: "INTERNAL",
              mfaEnrollmentState: "ENROLLED",
              passkeys: [],
              totpFactors: [],
              trustedDevices: revokedAll
                ? []
                : [
                    {
                      deviceId: "td-qa-1",
                      label: "QA office browser",
                      createdAt: "2026-01-02T03:04:05Z",
                      expiresAt: "2026-02-02T03:04:05Z",
                      lastUsedAt: null,
                    },
                    {
                      deviceId: "td-qa-2",
                      label: "QA home laptop",
                      createdAt: "2026-01-03T03:04:05Z",
                      expiresAt: "2026-02-03T03:04:05Z",
                      lastUsedAt: "2026-01-04T03:04:05Z",
                    },
                  ],
              trustedDeviceCount: revokedAll ? 0 : 2,
              recoveryCodesRemaining: 9,
            },
          }),
        });
      }
      if (request.method() === "GET" && url.endsWith("/policy")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: mockAdminUserPolicyBody(),
        });
      }
      return route.continue();
    });

    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);
    await expect(page.getByTestId("auth-readiness-summary")).toBeVisible({
      timeout: 20_000,
    });

    await page.getByTestId("auth-account-inspect-qa-no-mfa").click();
    await expect(
      page.getByTestId("auth-factor-trusted-device-row-td-qa-2"),
    ).toBeVisible({ timeout: 20_000 });

    await page.getByTestId("auth-factor-trusted-devices-revoke-all").click();
    await expect(
      page.getByTestId("auth-factor-trusted-devices-revoke-all-confirm"),
    ).toBeVisible({ timeout: 15_000 });
    expect(revokedAll).toBe(false);

    await page
      .getByTestId("auth-factor-trusted-devices-revoke-all-confirm")
      .click();
    await expect(page.getByTestId("auth-factor-status")).toContainText(
      "All trusted devices revoked for user qa-no-mfa.",
      { timeout: 20_000 },
    );
    expect(revokedAll).toBe(true);
    await expect(
      page.getByTestId("auth-factor-trusted-devices-empty"),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test("factor inspector lists active SSO sessions metadata-only (#9657)", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    await mockReadinessReport(page);
    await page.route("**/auth/admin/users/**", async (route) => {
      const request = route.request();
      const url = request.url();
      if (request.method() === "GET" && url.includes("/sessions")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ArrayList: [
              {
                AdminSsoSessionSummary: {
                  protocol: "OIDC",
                  providerId: "corp",
                  registrationIdHashPrefix: "0123abcdef45",
                  createdAtEpochMs: 1767225600000,
                  expiresAtEpochMs: 1767312000000,
                },
              },
              {
                AdminSsoSessionSummary: {
                  protocol: "SAML",
                  providerId: "corp",
                  registrationIdHashPrefix: "6789abcdef01",
                  createdAtEpochMs: 1767225660000,
                  expiresAtEpochMs: 1767312060000,
                },
              },
            ],
          }),
        });
      }
      if (request.method() === "GET" && url.includes("/sso-links")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ArrayList: [] }),
        });
      }
      if (request.method() === "GET" && url.includes("/factors")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            AdminUserFactorsResponse: {
              userName: "qa-no-mfa",
              providerType: "INTERNAL",
              mfaEnrollmentState: "NONE",
              passkeys: [],
              totpFactors: [],
              trustedDevices: [],
              trustedDeviceCount: 0,
              recoveryCodesRemaining: 0,
            },
          }),
        });
      }
      if (request.method() === "GET" && url.endsWith("/policy")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: mockAdminUserPolicyBody(),
        });
      }
      return route.continue();
    });

    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);
    await expect(page.getByTestId("auth-readiness-summary")).toBeVisible({
      timeout: 20_000,
    });

    await page.getByTestId("auth-account-inspect-qa-no-mfa").click();
    await expect(
      page.getByTestId("auth-factor-sso-session-row-0"),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.getByTestId("auth-factor-sso-session-row-0"),
    ).toContainText("corp");
    await expect(
      page.getByTestId("auth-factor-sso-session-row-0"),
    ).toContainText("OIDC");
    await expect(
      page.getByTestId("auth-factor-sso-session-row-0"),
    ).toContainText("0123abcdef45");
    await expect(
      page.getByTestId("auth-factor-sso-session-row-1"),
    ).toContainText("SAML");
    // Metadata only: no raw subject/session-key material rendered for SSO sessions.
    const inspectorText = await page
      .getByTestId("auth-factor-inspector-result")
      .innerText();
    expect(inspectorText).not.toContain("sub-qa");
    expect(inspectorText).not.toContain("sid-qa");

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9657-sso-sessions.png",
      ),
    });

    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test("factor inspector signs out all SSO sessions only after confirmation (#9657)", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    await mockReadinessReport(page);
    let signedOut = false;
    await page.route("**/auth/admin/users/**", async (route) => {
      const request = route.request();
      const url = request.url();
      if (
        request.method() === "POST" &&
        /\/sessions\/revoke-all$/.test(url)
      ) {
        signedOut = true;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            MfaActionResult: {
              success: true,
              message: "Signed out 2 active SSO sessions for user qa-no-mfa everywhere.",
            },
          }),
        });
      }
      if (request.method() === "GET" && url.includes("/sessions")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ArrayList: signedOut
              ? []
              : [
                  {
                    AdminSsoSessionSummary: {
                      protocol: "OIDC",
                      providerId: "corp",
                      registrationIdHashPrefix: "0123abcdef45",
                      createdAtEpochMs: 1767225600000,
                      expiresAtEpochMs: 1767312000000,
                    },
                  },
                ],
          }),
        });
      }
      if (request.method() === "GET" && url.includes("/sso-links")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ArrayList: [] }),
        });
      }
      if (request.method() === "GET" && url.includes("/factors")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            AdminUserFactorsResponse: {
              userName: "qa-no-mfa",
              providerType: "INTERNAL",
              mfaEnrollmentState: "NONE",
              passkeys: [],
              totpFactors: [],
              trustedDevices: [],
              trustedDeviceCount: 0,
              recoveryCodesRemaining: 0,
            },
          }),
        });
      }
      if (request.method() === "GET" && url.endsWith("/policy")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: mockAdminUserPolicyBody(),
        });
      }
      return route.continue();
    });

    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);
    await expect(page.getByTestId("auth-readiness-summary")).toBeVisible({
      timeout: 20_000,
    });

    await page.getByTestId("auth-account-inspect-qa-no-mfa").click();
    await expect(
      page.getByTestId("auth-factor-sso-session-row-0"),
    ).toBeVisible({ timeout: 20_000 });

    // First click only arms the inline confirmation; nothing is sent yet.
    await page
      .getByTestId("auth-factor-sso-sessions-sign-out-all")
      .click();
    await expect(
      page.getByTestId("auth-factor-sso-sessions-sign-out-all-confirm"),
    ).toBeVisible({ timeout: 15_000 });
    expect(signedOut).toBe(false);

    await page
      .getByTestId("auth-factor-sso-sessions-sign-out-all-confirm")
      .click();
    await expect(page.getByTestId("auth-factor-status")).toContainText(
      "Signed out 2 active SSO sessions for user qa-no-mfa everywhere.",
      { timeout: 20_000 },
    );
    expect(signedOut).toBe(true);
    await expect(
      page.getByTestId("auth-factor-sso-sessions-empty"),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test("factor inspector revokes one SSO session inline without signing out all (#9951)", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    await mockReadinessReport(page);
    let revokedHandle = null;
    let sessions = [
      {
        protocol: "OIDC",
        providerId: "corp",
        registrationIdHashPrefix: "0123abcdef45",
        createdAtEpochMs: 1767225600000,
        expiresAtEpochMs: 1767312000000,
      },
      {
        protocol: "SAML",
        providerId: "corp-saml",
        registrationIdHashPrefix: "6789abcdef01",
        createdAtEpochMs: 1767225660000,
        expiresAtEpochMs: 1767312060000,
      },
    ];
    await page.route("**/auth/admin/users/**", async (route) => {
      const request = route.request();
      const url = request.url();
      if (
        request.method() === "DELETE" &&
        /\/sessions\/0123abcdef45$/.test(url)
      ) {
        revokedHandle = "0123abcdef45";
        sessions = sessions.filter(
          (s) => s.registrationIdHashPrefix !== "0123abcdef45",
        );
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            MfaActionResult: {
              success: true,
              message: "Revoked 1 active SSO session for user qa-no-mfa.",
            },
          }),
        });
      }
      if (request.method() === "GET" && url.includes("/sessions")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ArrayList: sessions.map((session) => ({
              AdminSsoSessionSummary: session,
            })),
          }),
        });
      }
      if (request.method() === "GET" && url.includes("/sso-links")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ArrayList: [] }),
        });
      }
      if (request.method() === "GET" && url.includes("/factors")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            AdminUserFactorsResponse: {
              userName: "qa-no-mfa",
              providerType: "INTERNAL",
              mfaEnrollmentState: "NONE",
              passkeys: [],
              totpFactors: [],
              trustedDevices: [],
              trustedDeviceCount: 0,
              recoveryCodesRemaining: 0,
            },
          }),
        });
      }
      if (request.method() === "GET" && url.endsWith("/policy")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: mockAdminUserPolicyBody(),
        });
      }
      return route.continue();
    });

    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);
    await expect(page.getByTestId("auth-readiness-summary")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("auth-account-inspect-qa-no-mfa").click();
    await expect(
      page.getByTestId("auth-factor-sso-session-row-1"),
    ).toBeVisible({ timeout: 20_000 });

    // First click only arms the per-row inline confirmation; nothing is sent yet.
    await page.getByTestId("auth-factor-sso-session-revoke-0").click();
    await expect(
      page.getByTestId("auth-factor-sso-session-confirm-text-0"),
    ).toContainText(/Other sessions for this user stay signed in/i);
    expect(revokedHandle).toBeNull();

    // Cancel leaves both rows listed.
    await page.getByTestId("auth-factor-sso-session-revoke-cancel-0").click();
    await expect(
      page.getByTestId("auth-factor-sso-session-revoke-0"),
    ).toBeVisible();
    expect(revokedHandle).toBeNull();

    await page.getByTestId("auth-factor-sso-session-revoke-0").click();
    await page
      .getByTestId("auth-factor-sso-session-revoke-confirm-0")
      .click();
    await expect(page.getByTestId("auth-factor-status")).toContainText(
      "Revoked 1 active SSO session for user qa-no-mfa.",
      { timeout: 20_000 },
    );
    expect(revokedHandle).toBe("0123abcdef45");

    // Only the selected row is gone; the sibling SAML session stays listed.
    await expect(
      page.getByTestId("auth-factor-sso-session-row-1"),
    ).toHaveCount(0);
    await expect(
      page.getByTestId("auth-factor-sso-session-row-0"),
    ).toContainText("corp-saml");
    await proofScreenshot(page, "issue-9951-admin-single-session-revoke.png");
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test("live cell serves the admin SSO sessions endpoint with Admin RBAC (#9657)", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    // Real session-authenticated calls against the deployed cell (no route mocks):
    // the endpoint shipped in this change must answer on the live backend.
    await loginAsAdmin(page);
    const asAdmin = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/auth/admin/users/Editor/sessions`,
    );
    expect(asAdmin.status()).toBe(200);
    const sessionsBody = await asAdmin.json();
    // The CXF/JAXB provider wraps a top-level List in a root-named object (live body:
    // {"AdminSsoSessionSummary":[...]}); authReadinessApi's unwrapList strips that wrapper.
    // Accept a bare array too so the assertion tracks the wire contract either way.
    const sessions = Array.isArray(sessionsBody)
      ? sessionsBody
      : sessionsBody?.AdminSsoSessionSummary;
    expect(Array.isArray(sessions)).toBe(true);

    // Non-Admin denial: the adaptor itself is Admin-only (403, unit-tested in
    // AuthReadinessResourceTest); the platform-wide PSRestApiAuthFilter rejects non-Admin REST
    // callers with a 404 default-error page before the resource runs (same as #9120). Either
    // way a non-Admin can never read the sessions payload. The target-user 404 mapping is
    // unit-tested too, not exercised live here: PSUserService.checkUser logs a missing user at
    // ERROR level, which would trip the QA cell's server.log-clean health gate.
    await loginAsEditor(page);
    const asEditor = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/auth/admin/users/Admin/sessions`,
    );
    expect([403, 404]).toContain(asEditor.status());
    expect(await asEditor.text()).not.toContain("AdminSsoSessionSummary");
    expect(consoleErrors).toEqual([]);
  });

  test("factor inspector updates a user's account policy and MFA cohort after confirmation (#9400)", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    await mockReadinessReport(page);
    let savedBody = null;
    let currentPolicy = {
      userName: "qa-no-mfa",
      accountPolicy: "INTERACTIVE_MFA_REQUIRED",
      mfaEnforcementCohort: "pilot",
      systemServiceUser: false,
    };
    await page.route("**/auth/admin/users/**", async (route) => {
      const request = route.request();
      const url = request.url();
      if (request.method() === "GET" && url.endsWith("/policy")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ AdminUserPolicyResponse: currentPolicy }),
        });
      }
      if (request.method() === "PUT" && url.endsWith("/policy")) {
        savedBody = request.postDataJSON();
        const update = savedBody?.AdminUserPolicyRequest ?? {};
        currentPolicy = {
          ...currentPolicy,
          accountPolicy: update.accountPolicy ?? currentPolicy.accountPolicy,
          mfaEnforcementCohort: update.mfaEnforcementCohort ?? null,
        };
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ AdminUserPolicyResponse: currentPolicy }),
        });
      }
      // inspectUserFactors always fires factors + policy + sso-links (#9634):
      // mock every companion GET or the unmocked one falls through to the
      // real cell for fake user qa-no-mfa and logs a 404 console error.
      if (request.method() === "GET" && url.includes("/sessions")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ArrayList: [] }),
        });
      }
      if (request.method() === "GET" && url.includes("/sso-links")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ArrayList: [] }),
        });
      }
      if (request.method() === "GET" && url.includes("/factors")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            AdminUserFactorsResponse: {
              userName: "qa-no-mfa",
              providerType: "INTERNAL",
              mfaEnrollmentState: "NONE",
              passkeys: [],
              totpFactors: [],
              trustedDevices: [],
              trustedDeviceCount: 0,
              recoveryCodesRemaining: 0,
            },
          }),
        });
      }
      return route.continue();
    });

    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);
    await expect(page.getByTestId("auth-readiness-summary")).toBeVisible({
      timeout: 20_000,
    });

    await page.getByTestId("auth-account-inspect-qa-no-mfa").click();
    await expect(page.getByTestId("auth-policy-section")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("auth-policy-account-policy")).toHaveValue(
      "INTERACTIVE_MFA_REQUIRED",
    );
    await expect(page.getByTestId("auth-policy-cohort")).toHaveValue("pilot");
    // PR #9758: current effective policy/cohort line mirrors the loaded policy.
    await expect(page.getByTestId("auth-policy-current")).toContainText(
      "INTERACTIVE_MFA_REQUIRED",
    );
    await expect(page.getByTestId("auth-policy-current")).toContainText("pilot");

    // Unsafe cohort value fails inline validation without arming a save.
    await page.getByTestId("auth-policy-cohort").fill("bad,cohort");
    await page.getByTestId("auth-policy-save").click();
    await expect(page.getByTestId("auth-policy-validation")).toBeVisible({
      timeout: 15_000,
    });
    expect(savedBody).toBeNull();

    await page.getByTestId("auth-policy-cohort").fill("vip-team");
    await page
      .getByTestId("auth-policy-account-policy")
      .selectOption("SSO_EXTERNAL_MFA");
    await page.getByTestId("auth-policy-save").click();
    await expect(page.getByTestId("auth-policy-save-confirm")).toBeVisible({
      timeout: 15_000,
    });
    expect(savedBody).toBeNull();

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9400-account-policy.png",
      ),
    });

    await page.getByTestId("auth-policy-save-confirm").click();
    await expect(page.getByTestId("auth-policy-status")).toContainText(
      "Account policy updated.",
      { timeout: 20_000 },
    );
    expect(savedBody).toEqual({
      AdminUserPolicyRequest: {
        accountPolicy: "SSO_EXTERNAL_MFA",
        mfaEnforcementCohort: "vip-team",
      },
    });
    await expect(page.getByTestId("auth-policy-account-policy")).toHaveValue(
      "SSO_EXTERNAL_MFA",
    );
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });


  test("switching inspected user mid-policy-save re-enables the new user's editor (#9767)", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    await mockReadinessReport(page);

    let releaseSave = () => undefined;
    const saveGate = new Promise((resolve) => {
      releaseSave = resolve;
    });
    let saveAttempted = false;
    await page.route("**/auth/admin/users/**", async (route) => {
      const request = route.request();
      const url = request.url();
      const isFirstUser = url.includes("qa-no-mfa");
      const userName = isFirstUser ? "qa-no-mfa" : "qa-no-email";

      if (request.method() === "GET" && url.endsWith("/policy")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            AdminUserPolicyResponse: {
              userName,
              accountPolicy: "INTERACTIVE_MFA_REQUIRED",
              mfaEnforcementCohort: isFirstUser ? "pilot" : "bravo",
              systemServiceUser: false,
            },
          }),
        });
      }
      if (request.method() === "PUT" && url.endsWith("/policy")) {
        saveAttempted = true;
        await saveGate;
        const update = request.postDataJSON()?.AdminUserPolicyRequest ?? {};
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            AdminUserPolicyResponse: {
              userName,
              accountPolicy: update.accountPolicy ?? "INTERACTIVE_MFA_REQUIRED",
              mfaEnforcementCohort: update.mfaEnforcementCohort ?? null,
              systemServiceUser: false,
            },
          }),
        });
      }
      // inspectUserFactors always fires factors + policy + sso-links (#9634)
      // + sessions (#9657): mock every companion GET for both rows so nothing
      // falls through to the real cell for fake users (which would log 404
      // console errors).
      if (request.method() === "GET" && url.includes("/sessions")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ArrayList: [] }),
        });
      }
      if (request.method() === "GET" && url.includes("/sso-links")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ArrayList: [] }),
        });
      }
      if (request.method() === "GET" && url.includes("/factors")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            AdminUserFactorsResponse: {
              userName,
              providerType: "INTERNAL",
              mfaEnrollmentState: "NONE",
              passkeys: [],
              totpFactors: [],
              trustedDevices: [],
              trustedDeviceCount: 0,
              recoveryCodesRemaining: 0,
            },
          }),
        });
      }
      return route.continue();
    });

    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);
    await expect(page.getByTestId("auth-readiness-summary")).toBeVisible({
      timeout: 20_000,
    });

    await page.getByTestId("auth-account-inspect-qa-no-mfa").click();
    await expect(page.getByTestId("auth-policy-section")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("auth-policy-cohort")).toHaveValue("pilot");

    // Start qa-no-mfa's save and hold the PUT pending: its editor is locked busy.
    await page
      .getByTestId("auth-policy-account-policy")
      .selectOption("SSO_EXTERNAL_MFA");
    await page.getByTestId("auth-policy-save").click();
    await page.getByTestId("auth-policy-save-confirm").click();
    await expect.poll(() => saveAttempted, { timeout: 15_000 }).toBe(true);
    await expect(page.getByTestId("auth-policy-save-confirm")).toBeDisabled();

    // Switch to the other user while the first user's save is still in flight:
    // the new user's policy editor must not inherit the stale busy lock (#9767).
    await page.getByTestId("auth-account-inspect-qa-no-email").click();
    await expect(page.getByTestId("auth-policy-current")).toContainText("bravo", {
      timeout: 20_000,
    });
    await expect(page.getByTestId("auth-policy-account-policy")).toBeEnabled();
    await expect(page.getByTestId("auth-policy-cohort")).toBeEnabled();
    await expect(page.getByTestId("auth-policy-save")).toBeEnabled();

    // Let the stale save settle: it must not flip the new user's editor or
    // re-lock it, and it must not show saved status for the new user.
    releaseSave();
    await expect(page.getByTestId("auth-policy-current")).toContainText("bravo");
    await expect(page.getByTestId("auth-policy-status")).toHaveCount(0);
    await expect(page.getByTestId("auth-policy-account-policy")).toBeEnabled();
    await expect(page.getByTestId("auth-policy-cohort")).toBeEnabled();
    await expect(page.getByTestId("auth-policy-save")).toBeEnabled();
    await expect(page.getByTestId("auth-policy-cohort")).toHaveValue("bravo");
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9767-policy-busy-switch.png",
      ),
    });
    expect(consoleErrors).toEqual([]);
  });


  test("live cell serves real policy GET and rejects self-target PUT (#9400, PR #9758)", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);
    await expect(page.getByTestId("auth-readiness-summary")).toBeVisible({
      timeout: 20_000,
    });

    // No route mocks: this proves the deployed rest->sitemanage->system wiring end to end.
    const result = await page.evaluate(async () => {
      const base = "/Rhythmyx/services/auth/admin/users";
      const getResp = await fetch(`${base}/Admin/policy`, {
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });
      const getBody = await getResp.text();
      return { status: getResp.status, body: getBody };
    });
    expect(result.status).toBe(200);
    expect(result.body).toContain("AdminUserPolicyResponse");
    expect(result.body).toContain("accountPolicy");

    const selfPut = await page.evaluate(async () => {
      const token =
        window.OWASP_CSRFTOKEN?.token ||
        document.querySelector('meta[name="_csrf"]')?.getAttribute("content") ||
        "";
      const header =
        document.querySelector('meta[name="_csrf_header"]')?.getAttribute("content") ||
        "OWASP-CSRFTOKEN";
      const resp = await fetch("/Rhythmyx/services/auth/admin/users/Admin/policy", {
        method: "PUT",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...(token ? { [header]: token } : {}),
        },
        body: JSON.stringify({
          AdminUserPolicyRequest: {
            accountPolicy: "NON_INTERACTIVE_SERVICE",
            mfaEnforcementCohort: null,
          },
        }),
      });
      return resp.status;
    });
    // Self-lockout guardrail: an Admin cannot rewrite their own policy via this API.
    expect(selfPut).toBe(400);
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
  });

  test("factor inspector lists linked SSO accounts and force-unlinks after inline confirmation (#9401)", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    await mockReadinessReport(page);
    let unlinked = false;
    let deleteUrl = "";
    await page.route("**/auth/admin/users/**", async (route) => {
      const request = route.request();
      const url = request.url();
      if (
        request.method() === "DELETE" &&
        url.includes("/sso-links/corp")
      ) {
        deleteUrl = url;
        unlinked = true;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            MfaActionResult: {
              success: true,
              message: "SSO account link unlinked for user qa-no-mfa.",
            },
          }),
        });
      }
      // inspectUserFactors always fires factors + policy + sso-links (#9634):
      // mock every companion GET or the unmocked one falls through to the
      // real cell for fake user qa-no-mfa and logs a 404 console error
      // (once on inspect, again on the post-unlink refresh).
      if (request.method() === "GET" && url.endsWith("/policy")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: mockAdminUserPolicyBody(),
        });
      }
      if (request.method() === "GET" && url.includes("/sessions")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ArrayList: [] }),
        });
      }
      if (request.method() === "GET" && url.includes("/sso-links")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ArrayList: unlinked
              ? []
              : [
                  {
                    SsoLinkedIdentity: {
                      providerId: "corp",
                      providerType: "OIDC",
                      subject: "sub-qa-1",
                      linkedAtEpochMs: 1767225600000,
                      accessToken: "must-never-surface",
                    },
                  },
                ],
          }),
        });
      }
      if (request.method() === "GET" && url.includes("/factors")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            AdminUserFactorsResponse: {
              userName: "qa-no-mfa",
              providerType: "INTERNAL",
              mfaEnrollmentState: "ENROLLED",
              passkeys: [],
              totpFactors: [],
              trustedDevices: [],
              trustedDeviceCount: 0,
              recoveryCodesRemaining: 9,
            },
          }),
        });
      }
      return route.continue();
    });

    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);
    await expect(page.getByTestId("auth-readiness-summary")).toBeVisible({
      timeout: 20_000,
    });

    await page.getByTestId("auth-account-inspect-qa-no-mfa").click();
    await expect(page.getByTestId("auth-factor-sso-link-row-0")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("auth-factor-sso-link-row-0")).toContainText(
      "corp",
    );
    await expect(page.getByTestId("auth-factor-sso-link-row-0")).toContainText(
      "sub-qa-1",
    );
    // Metadata only: never render token/secret material for linked SSO accounts.
    const inspectorText = await page
      .getByTestId("auth-factor-inspector-result")
      .innerText();
    expect(inspectorText).not.toContain("accessToken");
    expect(inspectorText).not.toContain("must-never-surface");

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9401-sso-account-links.png",
      ),
    });

    // First click only arms the inline confirmation; no DELETE yet.
    await page.getByTestId("auth-factor-sso-link-unlink-0").click();
    await expect(
      page.getByTestId("auth-factor-sso-link-unlink-confirm-0"),
    ).toBeVisible({ timeout: 15_000 });
    expect(unlinked).toBe(false);

    await page.getByTestId("auth-factor-sso-link-unlink-confirm-0").click();
    await expect(page.getByTestId("auth-factor-status")).toContainText(
      "SSO account link unlinked for user qa-no-mfa.",
      { timeout: 20_000 },
    );
    expect(unlinked).toBe(true);
    expect(deleteUrl).toContain("/sso-links/corp");
    expect(deleteUrl).toContain("subject=sub-qa-1");
    await expect(
      page.getByTestId("auth-factor-sso-links-empty"),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test("Admin downloads the readiness report as CSV and JSON (#9566)", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    await mockReadinessReport(page);

    await loginAsAdmin(page);
    await openAuthReadinessPanel(page);
    await expect(page.getByTestId("auth-readiness-summary")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("auth-readiness-export-json")).toBeVisible();
    await expect(page.getByTestId("auth-readiness-export-csv")).toBeVisible();

    // CSV download against the live Admin-only endpoint: 200 attachment with
    // Cache-Control: no-store and the fixed safe filename.
    const csvResponsePromise = page.waitForResponse((res) =>
      res.url().includes("/auth/admin/readiness/export?format=csv"),
    );
    const csvDownloadPromise = page.waitForEvent("download");
    await page.getByTestId("auth-readiness-export-csv").click();
    const [csvResponse, csvDownload] = await Promise.all([
      csvResponsePromise,
      csvDownloadPromise,
    ]);
    expect(csvResponse.status()).toBe(200);
    const csvHeaders = await csvResponse.allHeaders();
    expect(csvHeaders["content-disposition"]).toContain(
      "auth-readiness-report.csv",
    );
    expect(csvHeaders["cache-control"]).toContain("no-store");
    expect(csvDownload.suggestedFilename()).toBe("auth-readiness-report.csv");

    // JSON download against the same live endpoint with format=json.
    const jsonResponsePromise = page.waitForResponse((res) =>
      res.url().includes("/auth/admin/readiness/export?format=json"),
    );
    const jsonDownloadPromise = page.waitForEvent("download");
    await page.getByTestId("auth-readiness-export-json").click();
    const [jsonResponse, jsonDownload] = await Promise.all([
      jsonResponsePromise,
      jsonDownloadPromise,
    ]);
    expect(jsonResponse.status()).toBe(200);
    const jsonHeaders = await jsonResponse.allHeaders();
    expect(jsonHeaders["content-disposition"]).toContain(
      "auth-readiness-report.json",
    );
    expect(jsonHeaders["cache-control"]).toContain("no-store");
    expect(jsonDownload.suggestedFilename()).toBe("auth-readiness-report.json");

    await expect(page.getByTestId("auth-readiness-export-error")).toHaveCount(0);
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
    expect(consoleErrors).toEqual([]);

    // Proof capture: readiness panel with the Download JSON / Download CSV controls.
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9566-readiness-export.png",
      ),
    });
  });
});
