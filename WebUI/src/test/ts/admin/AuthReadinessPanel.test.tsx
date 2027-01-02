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

import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthReadinessPanel } from "../../../main/ts/admin/tools/AuthReadinessPanel";
import * as api from "../../../main/ts/api/auth/authReadinessApi";
import * as mfaApi from "../../../main/ts/api/auth/authMfaApi";
import {
  AuthReadinessForbiddenError,
  StepUpRequiredError,
} from "../../../main/ts/api/auth/authReadinessApi";
import type {
  AdminUserPolicy,
  AuthReadinessReport,
} from "../../../main/ts/api/auth/types";

vi.mock("../../../main/ts/api/auth/authReadinessApi", async () => {
  const actual = await vi.importActual<
    typeof import("../../../main/ts/api/auth/authReadinessApi")
  >("../../../main/ts/api/auth/authReadinessApi");
  return {
    ...actual,
    fetchAuthReadinessReport: vi.fn(),
    sendAuthMailTest: vi.fn(),
    initiateAdminRecovery: vi.fn(),
    fetchAdminUserFactors: vi.fn(),
    fetchAdminUserPolicy: vi.fn(),
    updateAdminUserPolicy: vi.fn(),
    fetchAdminUserSsoLinks: vi.fn(),
    fetchAdminUserSsoSessions: vi.fn(),
    revokeAllAdminUserSsoSessions: vi.fn(),
    revokeAdminUserSsoSession: vi.fn(),
    revokeAdminUserPasskey: vi.fn(),
    resetAdminUserTotp: vi.fn(),
    revokeAdminUserTrustedDevice: vi.fn(),
    revokeAllAdminUserTrustedDevices: vi.fn(),
    unlinkAdminUserSsoLink: vi.fn(),
    exportAuthReadiness: vi.fn(),
    downloadAuthReadinessExport: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/auth/authMfaApi", async () => {
  const actual = await vi.importActual<
    typeof import("../../../main/ts/api/auth/authMfaApi")
  >("../../../main/ts/api/auth/authMfaApi");
  return {
    ...actual,
    verifyMfaStepUp: vi.fn(),
    getMyMfaStatus: vi.fn(),
  };
});

function sampleReport(): AuthReadinessReport {
  return {
    generatedAt: "2026-11-19T00:00:00Z",
    mfaMode: "optional",
    passwordMinLength: 12,
    mailConfigured: true,
    mailSource: "SERVER_PROPERTIES",
    clusterKeyFingerprint: "sha256:0123456789ab",
    overallStatus: "WARN",
    infraChecks: [
      {
        code: "AUTH_MAIL",
        label: "Transactional Auth Mail",
        status: "PASS",
        summary: "Configured via server.properties",
        remediation: "",
      },
      {
        code: "PUBLIC_BASE_URL",
        label: "Public Base URL",
        status: "WARN",
        summary: "auth.publicBaseUrl is not set.",
        remediation: "Set https:// URL.",
      },
    ],
    accountSummary: {
      totalAccounts: 3,
      internalAccounts: 2,
      directoryAccounts: 1,
      readyCount: 1,
      missingEmailCount: 1,
      malformedEmailCount: 0,
      duplicateEmailCount: 0,
      unverifiedEmailCount: 1,
      mfaEnrolledCount: 1,
      totpEnrolledCount: 1,
      passkeyEnrolledCount: 0,
    },
    accountIssues: [
      {
        userName: "alice",
        providerType: "INTERNAL",
        email: "",
        emailVerified: false,
        mfaEnrollmentState: "NONE",
        totpCount: 0,
        passkeyCount: 0,
        recoveryCodeCount: 0,
        issues: ["MISSING_EMAIL", "NO_MFA_ENROLLED"],
      },
      {
        userName: "bob",
        providerType: "DIRECTORY",
        email: "bob@example.com",
        emailVerified: false,
        mfaEnrollmentState: "OPTIONAL",
        totpCount: 1,
        passkeyCount: 0,
        recoveryCodeCount: 5,
        issues: ["UNVERIFIED_EMAIL"],
      },
    ],
  };
}

function defaultPolicy(overrides: Partial<AdminUserPolicy> = {}): AdminUserPolicy {
  return {
    userName: "alice",
    accountPolicy: "INTERACTIVE_MFA_REQUIRED",
    mfaEnforcementCohort: null,
    systemServiceUser: false,
    ...overrides,
  };
}

describe("AuthReadinessPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.fetchAdminUserPolicy).mockResolvedValue(defaultPolicy());
    vi.mocked(api.fetchAdminUserSsoLinks).mockResolvedValue([]);
    vi.mocked(api.fetchAdminUserSsoSessions).mockResolvedValue([]);
  });

  it("renders summary, infra checks, and filters account issues", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-readiness-summary")).toBeDefined();
    });
    expect(screen.getByTestId("auth-infra-row-AUTH_MAIL")).toBeDefined();
    expect(screen.getByTestId("auth-infra-row-PUBLIC_BASE_URL")).toBeDefined();
    expect(screen.getByTestId("auth-account-row-alice")).toBeDefined();
    expect(screen.getByTestId("auth-account-row-bob")).toBeDefined();

    fireEvent.change(screen.getByTestId("auth-readiness-issue-filter"), {
      target: { value: "MISSING_EMAIL" },
    });

    expect(screen.getByTestId("auth-account-row-alice")).toBeDefined();
    expect(screen.queryByTestId("auth-account-row-bob")).toBeNull();
  });

  it("renders SSO health checks with localized hint and opens SSO config (#9276)", async () => {
    const report = sampleReport();
    report.infraChecks = [
      ...report.infraChecks,
      {
        code: "SSO_SAML_CERTIFICATE",
        label: "SAML IdP Certificate Expiry",
        status: "WARN",
        summary:
          "SAML IdP (saml-idp): certificate expiring 2027-01-05T12:00:00Z (within 30 days)",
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
        code: "SSO_SCIM_TOKEN",
        label: "SCIM Bearer Token Expiry",
        status: "WARN",
        summary:
          "1 configured SCIM bearer token(s) expiring within 30 days (earliest expiry 2027-01-05T12:00:00Z)",
        remediation:
          "Open SSO Providers and use SCIM Provisioning to rotate the expiring token(s).",
      },
      {
        code: "SSO_SAML_SP_CERTIFICATE",
        label: "SAML SP Certificate Expiry",
        status: "FAIL",
        summary:
          "SAML IdP (saml-idp): primary signing certificate expired 2026-12-20T12:00:00Z",
        remediation:
          "Open SSO Providers and replace or promote the expiring/expired SP keypair(s).",
      },
      {
        code: "SSO_SAML_METADATA_REFRESH",
        label: "SAML Metadata Refresh",
        status: "WARN",
        summary:
          "SAML IdP (saml-idp): scheduled metadata refresh is stale (last successful refresh 2026-12-01T00:00:00Z, interval 24 h)",
        remediation: "Open SSO Providers and refresh the SAML metadata.",
      },
    ];
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(report);
    const onOpenSsoConfig = vi.fn();

    render(<AuthReadinessPanel onOpenSsoConfig={onOpenSsoConfig} />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-infra-row-SSO_SAML_CERTIFICATE")).toBeDefined();
    });
    expect(screen.getByTestId("auth-infra-row-SSO_OIDC_CONFIGURATION")).toBeDefined();
    expect(screen.getByTestId("auth-infra-row-SSO_SCIM_TOKEN")).toBeDefined();
    expect(screen.getByTestId("auth-infra-row-SSO_SAML_SP_CERTIFICATE")).toBeDefined();
    expect(screen.getByTestId("auth-infra-row-SSO_SAML_METADATA_REFRESH")).toBeDefined();
    expect(screen.getByTestId("auth-readiness-sso-health")).toBeDefined();
    // Fallback label from the catalog key split renders the localized hint text.
    expect(screen.getByTestId("auth-readiness-sso-hint").textContent).toContain(
      "SSO Providers",
    );
    expect(screen.getByTestId("auth-readiness-scim-hint").textContent).toContain(
      "SCIM Provisioning",
    );
    fireEvent.click(screen.getByTestId("auth-readiness-sso-open"));
    expect(onOpenSsoConfig).toHaveBeenCalledTimes(1);
  });

  it("renders the SCIM token health hint when only the SCIM check is present (#9433)", async () => {
    const report = sampleReport();
    report.infraChecks = [
      {
        code: "SSO_SCIM_TOKEN",
        label: "SCIM Bearer Token Expiry",
        status: "FAIL",
        summary: "1 of 1 configured SCIM bearer token(s) expired (latest expiry 2026-12-01T00:00:00Z)",
        remediation:
          "Open SSO Providers and use SCIM Provisioning to rotate the expired token(s).",
      },
    ];
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(report);

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-infra-row-SSO_SCIM_TOKEN")).toBeDefined();
    });
    expect(screen.getByTestId("auth-readiness-sso-health")).toBeDefined();
    expect(screen.getByTestId("auth-readiness-scim-hint").textContent).toContain(
      "SCIM Provisioning",
    );
    // Without shell wiring the Open SSO Providers action is omitted.
    expect(screen.queryByTestId("auth-readiness-sso-open")).toBeNull();
  });

  it("renders the OIDC SP certificate row and SSO health section when only that check is present (#9659)", async () => {
    const report = sampleReport();
    report.infraChecks = [
      {
        code: "SSO_OIDC_SP_CERTIFICATE",
        label: "OIDC SP Certificate Expiry",
        status: "FAIL",
        summary:
          "OIDC IdP (oidc-idp): primary signing certificate expiring 2027-01-05T12:00:00Z (within 30 days); secondary signing certificate expired 2026-12-20T12:00:00Z",
        remediation:
          "Open SSO Providers and replace or promote the expiring/expired OIDC SP signing keypair(s).",
      },
    ];
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(report);

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-infra-row-SSO_OIDC_SP_CERTIFICATE")).toBeDefined();
    });
    expect(
      screen.getByTestId("auth-infra-row-SSO_OIDC_SP_CERTIFICATE").textContent,
    ).toContain("secondary signing certificate expired");
    expect(screen.getByTestId("auth-readiness-sso-health")).toBeDefined();
  });

  it("renders the WebAuthn attestation trust-anchor row with remediation (#9840)", async () => {
    const report = sampleReport();
    report.infraChecks = [
      ...report.infraChecks,
      {
        code: "WEBAUTHN_TRUST_ANCHORS",
        label: "WebAuthn Attestation & Trust Anchors",
        status: "FAIL",
        summary:
          "auth.webauthn.attestation must be none or direct: indirect; WebAuthn trust-anchor keystore not found: rxconfig/Server/webauthn-trust-anchors.p12",
        remediation:
          "Review auth.webauthn.attestation, allowedAaguids/blockedAaguids, and auth.webauthn.trustAnchors.* in server.properties (or Admin → System Tools → Configuration Catalog) and fix the reported values.",
      },
    ];
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(report);

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(
        screen.getByTestId("auth-infra-row-WEBAUTHN_TRUST_ANCHORS"),
      ).toBeDefined();
    });
    const row = screen.getByTestId("auth-infra-row-WEBAUTHN_TRUST_ANCHORS");
    expect(row.textContent).toContain("WebAuthn Attestation & Trust Anchors");
    expect(row.textContent).toContain("FAIL");
    expect(row.textContent).toContain("keystore not found");
    expect(row.textContent).toContain("Configuration Catalog");
  });

  it("renders SAML SP certificate and metadata refresh rows in the SSO health section (#9484)", async () => {
    const report = sampleReport();
    report.infraChecks = [
      {
        code: "SSO_SAML_SP_CERTIFICATE",
        label: "SAML SP Certificate Expiry",
        status: "WARN",
        summary:
          "SAML IdP (saml-idp): secondary signing certificate expiring 2027-01-05T12:00:00Z (within 30 days)",
        remediation:
          "Open SSO Providers and replace or promote the expiring/expired SP keypair(s).",
      },
      {
        code: "SSO_SAML_METADATA_REFRESH",
        label: "SAML Metadata Refresh",
        status: "WARN",
        summary:
          "SAML IdP (saml-idp): last metadata refresh failed: HTTP 503 from idp.example.com",
        remediation: "Open SSO Providers and refresh the SAML metadata.",
      },
    ];
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(report);

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-infra-row-SSO_SAML_SP_CERTIFICATE")).toBeDefined();
    });
    expect(screen.getByTestId("auth-infra-row-SSO_SAML_METADATA_REFRESH")).toBeDefined();
    expect(screen.getByTestId("auth-infra-row-SSO_SAML_SP_CERTIFICATE").textContent).toContain(
      "secondary signing",
    );
    expect(screen.getByTestId("auth-infra-row-SSO_SAML_METADATA_REFRESH").textContent).toContain(
      "last metadata refresh failed",
    );
    expect(screen.getByTestId("auth-readiness-sso-health")).toBeDefined();
    expect(screen.getByTestId("auth-readiness-sso-hint").textContent).toContain(
      "SSO Providers",
    );
  });

  it("renders HA storage checks for account links, IdP configs, and SCIM in the SSO health section (#9798)", async () => {
    const report = sampleReport();
    report.infraChecks = [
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
    ];
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(report);

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-infra-row-SSO_ACCOUNT_LINKS")).toBeDefined();
    });
    expect(screen.getByTestId("auth-infra-row-SSO_ACCOUNT_LINKS").textContent).toContain(
      "shared database",
    );
    expect(screen.getByTestId("auth-infra-row-SSO_IDP_CONFIG_STORAGE").textContent).toContain(
      "idp-configs.json",
    );
    expect(screen.getByTestId("auth-infra-row-SSO_SCIM_STORAGE").textContent).toContain(
      "shared database",
    );
    expect(screen.getByTestId("auth-readiness-sso-health")).toBeDefined();
  });

  it("sends test auth email and displays status feedback", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    vi.mocked(api.sendAuthMailTest).mockResolvedValue({
      sent: true,
      recipient: "ops@example.com",
      source: "SERVER_PROPERTIES",
      message: "Test authentication email sent successfully.",
    });

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-readiness-mail-test-input")).toBeDefined();
    });

    // #9203: placeholder externalized via ADMIN_MSG; fallbackLabelFromKey splits
    // at the namespace @ so the example address renders intact without TMX.
    expect(
      (
        screen.getByTestId(
          "auth-readiness-mail-test-input",
        ) as HTMLInputElement
      ).placeholder,
    ).toBe("admin@example.com");

    fireEvent.change(screen.getByTestId("auth-readiness-mail-test-input"), {
      target: { value: "ops@example.com" },
    });
    fireEvent.click(screen.getByTestId("auth-readiness-mail-test-submit"));

    await waitFor(() => {
      expect(screen.getByTestId("auth-readiness-mail-test-result").textContent).toContain(
        "sent successfully",
      );
    });
    expect(api.sendAuthMailTest).toHaveBeenCalledWith("ops@example.com");
  });

  it("shows forbidden error banner on 403", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockRejectedValue(
      new AuthReadinessForbiddenError(),
    );

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-readiness-error")).toBeDefined();
    });
    expect(screen.getByTestId("auth-readiness-error").textContent).toMatch(
      /admin/i,
    );
  });

  it("initiates admin break-glass recovery with inline step-up retry", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    vi.mocked(api.initiateAdminRecovery)
      .mockRejectedValueOnce(new StepUpRequiredError())
      .mockResolvedValueOnce({
        targetUserName: "alice",
        recoveryMode: "LINK_SENT",
        linkSent: true,
        mfaReset: false,
        message: "Recovery link sent to alice's verified email.",
      });
    vi.mocked(mfaApi.verifyMfaStepUp).mockResolvedValue({
      verified: true,
      expiresAtEpochMs: 1795065000000,
      message: "Step-up verification succeeded.",
    });

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-account-recover-alice")).toBeDefined();
    });

    fireEvent.click(screen.getByTestId("auth-account-recover-alice"));
    const userInput = screen.getByTestId(
      "auth-admin-recovery-user",
    ) as HTMLInputElement;
    expect(userInput.value).toBe("alice");

    fireEvent.change(screen.getByTestId("auth-admin-recovery-note"), {
      target: { value: "Verified identity on support call #4421" },
    });
    fireEvent.click(screen.getByTestId("auth-admin-recovery-submit"));

    await waitFor(() => {
      expect(
        screen.getByTestId("auth-admin-recovery-stepup-input"),
      ).toBeDefined();
    });

    fireEvent.change(screen.getByTestId("auth-admin-recovery-stepup-input"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByTestId("auth-admin-recovery-stepup-submit"));

    await waitFor(() => {
      expect(
        screen.getByTestId("auth-admin-recovery-status").textContent,
      ).toContain("LINK_SENT");
    });

    expect(mfaApi.verifyMfaStepUp).toHaveBeenCalledWith("123456", false);
    expect(api.initiateAdminRecovery).toHaveBeenCalledTimes(2);
    expect(api.initiateAdminRecovery).toHaveBeenCalledWith({
      targetUserName: "alice",
      verificationNote: "Verified identity on support call #4421",
      resetImmediately: false,
    });
  });

  it("inspects user factors and revokes one passkey after inline confirmation (#9240)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    const factorsWithPasskey = {
      userName: "alice",
      providerType: "INTERNAL",
      mfaEnrollmentState: "ENROLLED",
      passkeys: [
        {
          passkeyId: "pk-1",
          label: "Old phone",
          aaguid: null,
          transports: ["internal"],
          backupEligible: false,
          backupState: false,
          createdAt: "2026-01-02T03:04:05Z",
          lastUsedAt: null,
        },
      ],
      totpFactors: [
        {
          totpId: "totp-1",
          label: "Phone authenticator",
          algorithm: "SHA1",
          digits: 6,
          periodSeconds: 30,
          status: "ACTIVE",
          createdAt: "2026-01-01T00:00:00Z",
          verifiedAt: "2026-01-01T00:05:00Z",
          lastUsedAt: null,
        },
      ],
      recoveryCodesRemaining: 8,
      trustedDevices: [],
      trustedDeviceCount: 0,
    };
    vi.mocked(api.fetchAdminUserFactors)
      .mockResolvedValueOnce(factorsWithPasskey)
      .mockResolvedValueOnce({
        ...factorsWithPasskey,
        passkeys: [],
        mfaEnrollmentState: "ENROLLED",
      });
    vi.mocked(api.revokeAdminUserPasskey).mockResolvedValue({
      success: true,
      message: "Passkey revoked for user alice.",
    });

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));

    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-passkey-row-pk-1")).toBeDefined();
    });
    expect(screen.getByTestId("auth-factor-totp-row-totp-1")).toBeDefined();
    expect(api.fetchAdminUserFactors).toHaveBeenCalledWith("alice");

    // Two-step inline confirmation: the mutation fires only on Confirm.
    fireEvent.click(screen.getByTestId("auth-factor-passkey-revoke-pk-1"));
    expect(api.revokeAdminUserPasskey).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("auth-factor-passkey-revoke-confirm-pk-1"));

    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-status").textContent).toContain(
        "Passkey revoked for user alice.",
      );
    });
    expect(api.revokeAdminUserPasskey).toHaveBeenCalledWith("alice", "pk-1");
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-passkeys-empty")).toBeDefined();
    });

    // TOTP reset is also a two-step inline confirmation.
    vi.mocked(api.resetAdminUserTotp).mockResolvedValue({
      success: true,
      message: "TOTP factors reset for user alice.",
    });
    vi.mocked(api.fetchAdminUserFactors).mockResolvedValueOnce({
      ...factorsWithPasskey,
      passkeys: [],
      totpFactors: [],
      mfaEnrollmentState: "NONE",
    });
    fireEvent.click(screen.getByTestId("auth-factor-totp-reset"));
    expect(api.resetAdminUserTotp).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("auth-factor-totp-reset-confirm"));

    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-status").textContent).toContain(
        "TOTP factors reset for user alice.",
      );
    });
    expect(api.resetAdminUserTotp).toHaveBeenCalledWith("alice");
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-totp-empty")).toBeDefined();
    });
  });

  it("shows empty factor states without a TOTP reset affordance (#9240)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    const emptyFactors = {
      userName: "bob",
      providerType: "DIRECTORY",
      mfaEnrollmentState: "NONE",
      passkeys: [],
      totpFactors: [],
      recoveryCodesRemaining: 0,
      trustedDevices: [],
      trustedDeviceCount: 0,
    };
    vi.mocked(api.fetchAdminUserFactors).mockResolvedValue(emptyFactors);
    vi.mocked(api.resetAdminUserTotp).mockResolvedValue({
      success: true,
      message: "TOTP factors reset for user bob.",
    });

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-inspector-form")).toBeDefined();
    });
    fireEvent.change(screen.getByTestId("auth-factor-target-input"), {
      target: { value: "bob" },
    });
    fireEvent.click(screen.getByTestId("auth-factor-inspect-submit"));

    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-passkeys-empty")).toBeDefined();
    });
    expect(screen.getByTestId("auth-factor-totp-empty")).toBeDefined();

    // No TOTP enrolled: no reset affordance is offered.
    expect(screen.queryByTestId("auth-factor-totp-reset")).toBeNull();
    expect(api.resetAdminUserTotp).not.toHaveBeenCalled();
  });

  it("step-up retry stays bound to the confirmed user after a target switch (#9240 review)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    const aliceFactors = {
      userName: "alice",
      providerType: "INTERNAL",
      mfaEnrollmentState: "ENROLLED",
      passkeys: [],
      totpFactors: [
        {
          totpId: "totp-1",
          label: "Phone authenticator",
          algorithm: "SHA1",
          digits: 6,
          periodSeconds: 30,
          status: "ACTIVE",
          createdAt: "2026-01-01T00:00:00Z",
          verifiedAt: "2026-01-01T00:05:00Z",
          lastUsedAt: null,
        },
      ],
      recoveryCodesRemaining: 8,
      trustedDevices: [],
      trustedDeviceCount: 0,
    };
    const bobFactors = { ...aliceFactors, userName: "bob" };
    vi.mocked(api.fetchAdminUserFactors)
      .mockResolvedValueOnce(aliceFactors)
      .mockResolvedValueOnce(bobFactors)
      .mockResolvedValueOnce(bobFactors)
      .mockResolvedValueOnce(aliceFactors);
    let rejectFirstReset: (err: unknown) => void = () => undefined;
    vi.mocked(api.resetAdminUserTotp)
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectFirstReset = reject;
          }) as never,
      )
      .mockResolvedValueOnce({
        success: true,
        message: "TOTP factors reset for user alice.",
      });
    vi.mocked(mfaApi.getMyMfaStatus).mockResolvedValue({
      userName: "admin1",
      mfaMode: "optional",
      mfaRequired: true,
      totpEnabled: false,
      passkeyCount: 1,
      recoveryCodesRemaining: 0,
      trustedDevices: [],
      trustedDeviceCount: 0,
      canDisableTotp: false,
      stepUpActive: false,
      stepUpExpiresAt: null,
    } as never);
    vi.mocked(mfaApi.verifyMfaStepUp).mockResolvedValue({
      verified: true,
      expiresAtEpochMs: 1795065000000,
      message: "Step-up verification succeeded.",
    });

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-totp-row-totp-1")).toBeDefined();
    });

    // Confirm Alice's reset; the DELETE is still in flight...
    fireEvent.click(screen.getByTestId("auth-factor-totp-reset"));
    fireEvent.click(screen.getByTestId("auth-factor-totp-reset-confirm"));
    expect(api.resetAdminUserTotp).toHaveBeenCalledWith("alice");

    // ...while the admin switches to inspecting Bob, then Alice's 428 lands.
    fireEvent.change(screen.getByTestId("auth-factor-target-input"), {
      target: { value: "bob" },
    });
    fireEvent.click(screen.getByTestId("auth-factor-inspect-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-inspector-result")).toBeDefined();
    });
    rejectFirstReset(new StepUpRequiredError());

    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-stepup-input")).toBeDefined();
    });

    // Completing step-up retries against Alice (bound at confirm time), never Bob.
    fireEvent.change(screen.getByTestId("auth-factor-stepup-input"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByTestId("auth-factor-stepup-submit"));

    await waitFor(() => {
      expect(api.resetAdminUserTotp).toHaveBeenCalledTimes(2);
    });
    expect(api.resetAdminUserTotp).toHaveBeenLastCalledWith("alice");
    expect(api.resetAdminUserTotp).not.toHaveBeenCalledWith("bob");
    expect(mfaApi.getMyMfaStatus).toHaveBeenCalled();
  });

  it("arming a confirmation for Alice does not transfer it to Bob during loading (#9240 review)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    const aliceFactors = {
      userName: "alice",
      providerType: "INTERNAL",
      mfaEnrollmentState: "ENROLLED",
      passkeys: [],
      totpFactors: [
        {
          totpId: "totp-1",
          label: "Phone authenticator",
          algorithm: "SHA1",
          digits: 6,
          periodSeconds: 30,
          status: "ACTIVE",
          createdAt: "2026-01-01T00:00:00Z",
          verifiedAt: "2026-01-01T00:05:00Z",
          lastUsedAt: null,
        },
      ],
      recoveryCodesRemaining: 8,
      trustedDevices: [],
      trustedDeviceCount: 0,
    };
    let resolveBob: (v: typeof aliceFactors) => void = () => undefined;
    vi.mocked(api.fetchAdminUserFactors)
      .mockResolvedValueOnce(aliceFactors)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveBob = resolve as never;
          }) as never,
      );

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-totp-row-totp-1")).toBeDefined();
    });

    // Arm Alice's reset confirmation, then start inspecting Bob (still pending).
    fireEvent.click(screen.getByTestId("auth-factor-totp-reset"));
    expect(screen.getByTestId("auth-factor-totp-reset-confirm")).toBeDefined();
    fireEvent.change(screen.getByTestId("auth-factor-target-input"), {
      target: { value: "bob" },
    });
    fireEvent.click(screen.getByTestId("auth-factor-inspect-submit"));

    // Bob's factors arrive: the armed confirmation must NOT carry over.
    resolveBob({ ...aliceFactors, userName: "bob" });
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-totp-row-totp-1")).toBeDefined();
    });
    expect(screen.queryByTestId("auth-factor-totp-reset-confirm")).toBeNull();
    expect(screen.getByTestId("auth-factor-totp-reset")).toBeDefined();
    expect(api.resetAdminUserTotp).not.toHaveBeenCalled();
  });

  it("shows trusted devices and requires inline confirmation for single and bulk revoke (#9402)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    const withDevices = {
      userName: "alice",
      providerType: "INTERNAL",
      mfaEnrollmentState: "ENROLLED",
      passkeys: [],
      totpFactors: [],
      trustedDevices: [
        {
          deviceId: "td-1",
          label: "Office browser",
          createdAt: "2026-01-02T00:00:00Z",
          expiresAt: "2026-02-01T00:00:00Z",
          lastUsedAt: null,
        },
        {
          deviceId: "td-2",
          label: "Home laptop",
          createdAt: "2026-01-03T00:00:00Z",
          expiresAt: "2026-02-02T00:00:00Z",
          lastUsedAt: "2026-01-04T00:00:00Z",
        },
      ],
      trustedDeviceCount: 2,
      recoveryCodesRemaining: 8,
    };
    vi.mocked(api.fetchAdminUserFactors)
      .mockResolvedValueOnce(withDevices)
      .mockResolvedValueOnce({
        ...withDevices,
        trustedDevices: [withDevices.trustedDevices[1]],
        trustedDeviceCount: 1,
      })
      .mockResolvedValueOnce({
        ...withDevices,
        trustedDevices: [],
        trustedDeviceCount: 0,
      });
    vi.mocked(api.revokeAdminUserTrustedDevice).mockResolvedValue({
      success: true,
      message: "Trusted device revoked for user alice.",
    });
    vi.mocked(api.revokeAllAdminUserTrustedDevices).mockResolvedValue({
      success: true,
      message: "All trusted devices revoked for user alice.",
    });

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));

    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-trusted-device-row-td-1")).toBeDefined();
    });
    expect(screen.getByTestId("auth-factor-trusted-device-row-td-2")).toBeDefined();
    expect(
      screen.getByTestId("auth-factor-trusted-device-row-td-1").textContent,
    ).toContain("Office browser");
    expect(
      screen.getByTestId("auth-factor-trusted-device-row-td-2").textContent,
    ).toContain("Home laptop");

    // Single careful revoke: first click only arms the inline confirmation.
    fireEvent.click(screen.getByTestId("auth-factor-trusted-device-revoke-td-1"));
    expect(api.revokeAdminUserTrustedDevice).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByTestId("auth-factor-trusted-device-revoke-confirm-td-1"),
    );
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-status").textContent).toContain(
        "Trusted device revoked for user alice.",
      );
    });
    expect(api.revokeAdminUserTrustedDevice).toHaveBeenCalledWith("alice", "td-1");
    await waitFor(() => {
      expect(screen.queryByTestId("auth-factor-trusted-device-row-td-1")).toBeNull();
    });
    expect(screen.getByTestId("auth-factor-trusted-device-row-td-2")).toBeDefined();

    // Revoke-all is also confirmation-gated before the DELETE fires.
    fireEvent.click(screen.getByTestId("auth-factor-trusted-devices-revoke-all"));
    expect(api.revokeAllAdminUserTrustedDevices).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByTestId("auth-factor-trusted-devices-revoke-all-confirm"),
    );
    await waitFor(() => {
      expect(api.revokeAllAdminUserTrustedDevices).toHaveBeenCalledWith("alice");
    });
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-trusted-devices-empty")).toBeDefined();
    });
  });

  it("prompts inline step-up before retrying a trusted-device revoke (#9402)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    const withDevice = {
      userName: "alice",
      providerType: "INTERNAL",
      mfaEnrollmentState: "ENROLLED",
      passkeys: [],
      totpFactors: [],
      trustedDevices: [
        {
          deviceId: "td-1",
          label: "Office browser",
          createdAt: "2026-01-02T00:00:00Z",
          expiresAt: "2026-02-01T00:00:00Z",
          lastUsedAt: null,
        },
      ],
      trustedDeviceCount: 1,
      recoveryCodesRemaining: 8,
    };
    vi.mocked(api.fetchAdminUserFactors)
      .mockResolvedValueOnce(withDevice)
      .mockResolvedValueOnce({
        ...withDevice,
        trustedDevices: [],
        trustedDeviceCount: 0,
      });
    vi.mocked(api.revokeAdminUserTrustedDevice)
      .mockRejectedValueOnce(new StepUpRequiredError())
      .mockResolvedValueOnce({
        success: true,
        message: "Trusted device revoked for user alice.",
      });
    vi.mocked(mfaApi.getMyMfaStatus).mockResolvedValue({
      userName: "admin1",
      mfaMode: "optional",
      mfaRequired: true,
      totpEnabled: false,
      passkeyCount: 0,
      recoveryCodesRemaining: 10,
      canDisableTotp: false,
      stepUpActive: false,
      stepUpExpiresAt: null,
    } as never);
    vi.mocked(mfaApi.verifyMfaStepUp).mockResolvedValue({
      verified: true,
      expiresAtEpochMs: 1795065000000,
      message: "Step-up verification succeeded.",
    });

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-trusted-device-row-td-1")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-factor-trusted-device-revoke-td-1"));
    fireEvent.click(
      screen.getByTestId("auth-factor-trusted-device-revoke-confirm-td-1"),
    );
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-stepup-input")).toBeDefined();
    });
    fireEvent.change(screen.getByTestId("auth-factor-stepup-input"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByTestId("auth-factor-stepup-submit"));
    await waitFor(() => {
      expect(api.revokeAdminUserTrustedDevice).toHaveBeenCalledTimes(2);
    });
    expect(api.revokeAdminUserTrustedDevice).toHaveBeenLastCalledWith("alice", "td-1");
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-trusted-devices-empty")).toBeDefined();
    });
  });

  it("shows the user's account policy and requires confirmation before saving (#9400)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    vi.mocked(api.fetchAdminUserFactors).mockResolvedValue({
      userName: "alice",
      providerType: "INTERNAL",
      mfaEnrollmentState: "NONE",
      passkeys: [],
      totpFactors: [],
      trustedDevices: [],
      trustedDeviceCount: 0,
      recoveryCodesRemaining: 0,
    });
    vi.mocked(api.fetchAdminUserPolicy).mockResolvedValue(
      defaultPolicy({ accountPolicy: "INTERACTIVE_MFA_REQUIRED", mfaEnforcementCohort: "pilot" }),
    );
    vi.mocked(api.updateAdminUserPolicy).mockResolvedValue(
      defaultPolicy({ accountPolicy: "SSO_EXTERNAL_MFA", mfaEnforcementCohort: "vip-team" }),
    );

    render(<AuthReadinessPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-policy-section")).toBeDefined();
    });

    const policySelect = screen.getByTestId(
      "auth-policy-account-policy",
    ) as HTMLSelectElement;
    const cohortInput = screen.getByTestId("auth-policy-cohort") as HTMLInputElement;
    expect(policySelect.value).toBe("INTERACTIVE_MFA_REQUIRED");
    expect(cohortInput.value).toBe("pilot");
    // PR #9758: current effective policy/cohort line + cohort placeholder.
    expect(screen.getByTestId("auth-policy-current").textContent).toContain(
      "INTERACTIVE_MFA_REQUIRED",
    );
    expect(screen.getByTestId("auth-policy-current").textContent).toContain("pilot");
    expect(cohortInput.placeholder).toBe("Leave blank for no cohort");

    fireEvent.change(policySelect, { target: { value: "SSO_EXTERNAL_MFA" } });
    fireEvent.change(cohortInput, { target: { value: "vip-team" } });
    fireEvent.click(screen.getByTestId("auth-policy-save"));
    expect(api.updateAdminUserPolicy).not.toHaveBeenCalled();
    expect(screen.getByTestId("auth-policy-save-confirm")).toBeDefined();

    fireEvent.click(screen.getByTestId("auth-policy-save-confirm"));
    await waitFor(() => {
      expect(api.updateAdminUserPolicy).toHaveBeenCalledWith("alice", {
        accountPolicy: "SSO_EXTERNAL_MFA",
        mfaEnforcementCohort: "vip-team",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("auth-policy-status").textContent).toContain(
        "Account policy updated.",
      );
    });
    expect((screen.getByTestId("auth-policy-account-policy") as HTMLSelectElement).value).toBe(
      "SSO_EXTERNAL_MFA",
    );
  });

  it("validates the cohort name inline before arming a policy save (#9400)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    vi.mocked(api.fetchAdminUserFactors).mockResolvedValue({
      userName: "alice",
      providerType: "INTERNAL",
      mfaEnrollmentState: "NONE",
      passkeys: [],
      totpFactors: [],
      trustedDevices: [],
      trustedDeviceCount: 0,
      recoveryCodesRemaining: 0,
    });

    render(<AuthReadinessPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-policy-cohort")).toBeDefined();
    });

    fireEvent.change(screen.getByTestId("auth-policy-cohort"), {
      target: { value: "bad,cohort" },
    });
    fireEvent.click(screen.getByTestId("auth-policy-save"));
    expect(screen.getByTestId("auth-policy-validation")).toBeDefined();
    expect(screen.queryByTestId("auth-policy-save-confirm")).toBeNull();
    expect(api.updateAdminUserPolicy).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("auth-policy-cohort"), {
      target: { value: "vip_team-1" },
    });
    fireEvent.click(screen.getByTestId("auth-policy-save"));
    expect(screen.queryByTestId("auth-policy-validation")).toBeNull();
    expect(screen.getByTestId("auth-policy-save-confirm")).toBeDefined();
  });

  it("renders system service accounts as read-only policy and prompts step-up on save (#9400)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    vi.mocked(api.fetchAdminUserFactors).mockResolvedValue({
      userName: "alice",
      providerType: "INTERNAL",
      mfaEnrollmentState: "NONE",
      passkeys: [],
      totpFactors: [],
      trustedDevices: [],
      trustedDeviceCount: 0,
      recoveryCodesRemaining: 0,
    });

    // System service accounts render a guardrail instead of the editor.
    vi.mocked(api.fetchAdminUserPolicy).mockResolvedValueOnce(
      defaultPolicy({
        userName: "rxserver",
        accountPolicy: "NON_INTERACTIVE_SERVICE",
        systemServiceUser: true,
      }),
    );
    const { unmount } = render(<AuthReadinessPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-policy-system-user")).toBeDefined();
    });
    expect(screen.queryByTestId("auth-policy-save")).toBeNull();
    unmount();

    // Step-up required (428) re-prompts inline and retries the policy update.
    vi.mocked(api.fetchAdminUserPolicy).mockResolvedValueOnce(defaultPolicy());
    vi.mocked(api.updateAdminUserPolicy)
      .mockRejectedValueOnce(new StepUpRequiredError())
      .mockResolvedValueOnce(
        defaultPolicy({ accountPolicy: "INTERACTIVE_MFA_REQUIRED", mfaEnforcementCohort: "vip" }),
      );
    vi.mocked(mfaApi.getMyMfaStatus).mockResolvedValue({
      userName: "admin1",
      mfaMode: "optional",
      mfaRequired: true,
      totpEnabled: false,
      passkeyCount: 0,
      recoveryCodesRemaining: 10,
      canDisableTotp: false,
      stepUpActive: false,
      stepUpExpiresAt: null,
    } as never);
    vi.mocked(mfaApi.verifyMfaStepUp).mockResolvedValue({
      verified: true,
      expiresAtEpochMs: 1795065000000,
      message: "Step-up verification succeeded.",
    });

    render(<AuthReadinessPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-policy-cohort")).toBeDefined();
    });
    fireEvent.change(screen.getByTestId("auth-policy-cohort"), {
      target: { value: "vip" },
    });
    fireEvent.click(screen.getByTestId("auth-policy-save"));
    fireEvent.click(screen.getByTestId("auth-policy-save-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-stepup-input")).toBeDefined();
    });
    fireEvent.change(screen.getByTestId("auth-factor-stepup-input"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByTestId("auth-factor-stepup-submit"));
    await waitFor(() => {
      expect(api.updateAdminUserPolicy).toHaveBeenCalledTimes(2);
    });
    expect(api.updateAdminUserPolicy).toHaveBeenLastCalledWith("alice", {
      accountPolicy: "INTERACTIVE_MFA_REQUIRED",
      mfaEnforcementCohort: "vip",
    });
  });

  it("ignores a stale policy response from a previous inspector lookup (#9400)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    const baseFactors = {
      providerType: "INTERNAL",
      mfaEnrollmentState: "NONE",
      passkeys: [],
      totpFactors: [],
      trustedDevices: [],
      trustedDeviceCount: 0,
      recoveryCodesRemaining: 0,
    };
    vi.mocked(api.fetchAdminUserFactors).mockImplementation(async (name: string) => ({
      ...baseFactors,
      userName: name,
    }));
    let resolveAlicePolicy!: (p: AdminUserPolicy) => void;
    const alicePolicyPromise = new Promise<AdminUserPolicy>((resolve) => {
      resolveAlicePolicy = resolve;
    });
    vi.mocked(api.fetchAdminUserPolicy).mockImplementation((name: string) =>
      name === "alice"
        ? alicePolicyPromise
        : Promise.resolve(
            defaultPolicy({
              userName: "bob",
              accountPolicy: "SSO_EXTERNAL_MFA",
              mfaEnforcementCohort: "bob-cohort",
            }),
          ),
    );

    render(<AuthReadinessPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-inspector-result")).toBeDefined();
    });

    // Inspect bob from the row action while alice's policy read is still pending.
    fireEvent.click(screen.getByTestId("auth-account-inspect-bob"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-policy-cohort")).toBeDefined();
    });
    expect(
      (screen.getByTestId("auth-policy-cohort") as HTMLInputElement).value,
    ).toBe("bob-cohort");

    // Alice's stale policy response arrives late and must not overwrite bob's editor.
    resolveAlicePolicy(
      defaultPolicy({
        userName: "alice",
        accountPolicy: "NON_INTERACTIVE_SERVICE",
        mfaEnforcementCohort: "alice-cohort",
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("auth-policy-cohort")).toBeDefined();
    });
    expect(
      (screen.getByTestId("auth-policy-cohort") as HTMLInputElement).value,
    ).toBe("bob-cohort");
    expect(
      (screen.getByTestId("auth-policy-account-policy") as HTMLSelectElement)
        .value,
    ).toBe("SSO_EXTERNAL_MFA");
  });

  it("does not retry another user's policy save when step-up verification finishes late (#9400)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    const baseFactors = {
      providerType: "INTERNAL",
      mfaEnrollmentState: "NONE",
      passkeys: [],
      totpFactors: [],
      trustedDevices: [],
      trustedDeviceCount: 0,
      recoveryCodesRemaining: 0,
    };
    vi.mocked(api.fetchAdminUserFactors).mockImplementation(async (name: string) => ({
      ...baseFactors,
      userName: name,
    }));
    vi.mocked(api.fetchAdminUserPolicy).mockImplementation(async (name: string) =>
      name === "alice"
        ? defaultPolicy({
            userName: "alice",
            accountPolicy: "INTERACTIVE_MFA_REQUIRED",
            mfaEnforcementCohort: "alice-cohort",
          })
        : defaultPolicy({
            userName: "bob",
            accountPolicy: "SSO_EXTERNAL_MFA",
            mfaEnforcementCohort: "bob-cohort",
          }),
    );
    vi.mocked(api.updateAdminUserPolicy).mockRejectedValueOnce(
      new StepUpRequiredError(),
    );
    vi.mocked(mfaApi.getMyMfaStatus).mockResolvedValue({
      userName: "admin1",
      mfaMode: "optional",
      mfaRequired: true,
      totpEnabled: false,
      passkeyCount: 0,
      recoveryCodesRemaining: 10,
      canDisableTotp: false,
      stepUpActive: false,
      stepUpExpiresAt: null,
    } as never);
    let resolveVerify!: (v: {
      verified: boolean;
      expiresAtEpochMs: number;
      message: string;
    }) => void;
    const verifyPromise = new Promise<{
      verified: boolean;
      expiresAtEpochMs: number;
      message: string;
    }>((resolve) => {
      resolveVerify = resolve;
    });
    vi.mocked(mfaApi.verifyMfaStepUp).mockReturnValue(verifyPromise);

    render(<AuthReadinessPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-policy-cohort")).toBeDefined();
    });
    fireEvent.change(screen.getByTestId("auth-policy-cohort"), {
      target: { value: "alice-vip" },
    });
    fireEvent.click(screen.getByTestId("auth-policy-save"));
    fireEvent.click(screen.getByTestId("auth-policy-save-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-stepup-input")).toBeDefined();
    });
    fireEvent.change(screen.getByTestId("auth-factor-stepup-input"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByTestId("auth-factor-stepup-submit"));
    expect(api.updateAdminUserPolicy).toHaveBeenCalledTimes(1);

    // Inspect bob while alice's step-up verification is still in flight.
    fireEvent.click(screen.getByTestId("auth-account-inspect-bob"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("auth-policy-cohort") as HTMLInputElement).value,
      ).toBe("bob-cohort");
    });

    await act(async () => {
      resolveVerify({
        verified: true,
        expiresAtEpochMs: 1795065000000,
        message: "Step-up verification succeeded.",
      });
      await Promise.resolve();
    });

    // The stale verification must not retry alice's save or touch bob's editor.
    expect(api.updateAdminUserPolicy).toHaveBeenCalledTimes(1);
    expect(
      (screen.getByTestId("auth-policy-cohort") as HTMLInputElement).value,
    ).toBe("bob-cohort");
    expect(
      (screen.getByTestId("auth-policy-account-policy") as HTMLSelectElement)
        .value,
    ).toBe("SSO_EXTERNAL_MFA");
  });


  it("discards a late policy-save response after inspecting another user (#9400 review, PR #9758)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    const aliceFactors = {
      userName: "alice",
      providerType: "INTERNAL",
      mfaEnrollmentState: "ENROLLED",
      passkeys: [],
      totpFactors: [],
      trustedDevices: [],
      trustedDeviceCount: 0,
      recoveryCodesRemaining: 8,
    };
    const bobFactors = { ...aliceFactors, userName: "bob" };
    vi.mocked(api.fetchAdminUserFactors)
      .mockResolvedValueOnce(aliceFactors)
      .mockResolvedValueOnce(bobFactors);
    const alicePolicy = defaultPolicy();
    const bobPolicy = defaultPolicy({ userName: "bob", mfaEnforcementCohort: "bob-cohort" });
    vi.mocked(api.fetchAdminUserPolicy)
      .mockResolvedValueOnce(alicePolicy)
      .mockResolvedValueOnce(bobPolicy);

    let resolveAliceSave: (v: AdminUserPolicy) => void = () => undefined;
    let aliceSaveSettled = false;
    vi.mocked(api.updateAdminUserPolicy).mockImplementationOnce(
      () =>
        new Promise<AdminUserPolicy>((resolve) => {
          resolveAliceSave = (v) => {
            aliceSaveSettled = true;
            resolve(v);
          };
        }),
    );

    render(<AuthReadinessPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-policy-account-policy")).toBeDefined();
    });

    // Start Alice's save and leave it pending, then inspect Bob.
    fireEvent.change(screen.getByTestId("auth-policy-account-policy"), {
      target: { value: "SSO_EXTERNAL_MFA" },
    });
    fireEvent.click(screen.getByTestId("auth-policy-save"));
    fireEvent.click(screen.getByTestId("auth-policy-save-confirm"));
    expect(api.updateAdminUserPolicy).toHaveBeenCalledWith("alice", {
      accountPolicy: "SSO_EXTERNAL_MFA",
      mfaEnforcementCohort: null,
    });

    fireEvent.click(screen.getByTestId("auth-account-inspect-bob"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-policy-current").textContent).toContain("bob-cohort");
    });

    // Alice's save completes late: it must not replace Bob's editor or show saved status.
    resolveAliceSave(
      defaultPolicy({ accountPolicy: "NON_INTERACTIVE_SERVICE", mfaEnforcementCohort: "alice-late" }),
    );
    await waitFor(() => {
      expect(aliceSaveSettled).toBe(true);
    });
    await waitFor(() => {
      expect(screen.queryByTestId("auth-policy-status")).toBeNull();
    });
    expect(screen.getByTestId("auth-policy-current").textContent).toContain("bob-cohort");
    expect(screen.getByTestId("auth-policy-current").textContent).not.toContain("alice-late");
    expect((screen.getByTestId("auth-policy-cohort") as HTMLInputElement).value).toBe(
      "bob-cohort",
    );
  });

  it("re-enables the policy editor when the inspected user is switched mid-save (#9767)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    const aliceFactors = {
      userName: "alice",
      providerType: "INTERNAL",
      mfaEnrollmentState: "ENROLLED",
      passkeys: [],
      totpFactors: [],
      trustedDevices: [],
      trustedDeviceCount: 0,
      recoveryCodesRemaining: 8,
    };
    const bobFactors = { ...aliceFactors, userName: "bob" };
    vi.mocked(api.fetchAdminUserFactors)
      .mockResolvedValueOnce(aliceFactors)
      .mockResolvedValueOnce(bobFactors);
    vi.mocked(api.fetchAdminUserPolicy)
      .mockResolvedValueOnce(defaultPolicy())
      .mockResolvedValueOnce(
        defaultPolicy({ userName: "bob", mfaEnforcementCohort: "bob-cohort" }),
      );

    let resolveAliceSave: (v: AdminUserPolicy) => void = () => undefined;
    let aliceSaveSettled = false;
    vi.mocked(api.updateAdminUserPolicy).mockImplementationOnce(
      () =>
        new Promise<AdminUserPolicy>((resolve) => {
          resolveAliceSave = (v) => {
            aliceSaveSettled = true;
            resolve(v);
          };
        }),
    );

    render(<AuthReadinessPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-policy-account-policy")).toBeDefined();
    });

    // Start Alice's save and leave it pending: her policy editor is locked busy.
    fireEvent.change(screen.getByTestId("auth-policy-account-policy"), {
      target: { value: "SSO_EXTERNAL_MFA" },
    });
    fireEvent.click(screen.getByTestId("auth-policy-save"));
    fireEvent.click(screen.getByTestId("auth-policy-save-confirm"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("auth-policy-save-confirm") as HTMLButtonElement).disabled,
      ).toBe(true);
    });

    // Switch to Bob while Alice's save is in flight: Bob's editor must not be
    // stranded disabled by the stale policyBusy lock.
    fireEvent.click(screen.getByTestId("auth-account-inspect-bob"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-policy-current").textContent).toContain("bob-cohort");
    });
    expect(aliceSaveSettled).toBe(false);
    expect(
      (screen.getByTestId("auth-policy-account-policy") as HTMLSelectElement).disabled,
    ).toBe(false);
    expect((screen.getByTestId("auth-policy-cohort") as HTMLInputElement).disabled).toBe(
      false,
    );
    expect((screen.getByTestId("auth-policy-save") as HTMLButtonElement).disabled).toBe(
      false,
    );

    // Alice's late save settles; Bob's editor stays usable and unchanged.
    resolveAliceSave(
      defaultPolicy({ accountPolicy: "NON_INTERACTIVE_SERVICE", mfaEnforcementCohort: "alice-late" }),
    );
    await waitFor(() => {
      expect(aliceSaveSettled).toBe(true);
    });
    await waitFor(() => {
      expect(screen.queryByTestId("auth-policy-status")).toBeNull();
    });
    expect((screen.getByTestId("auth-policy-save") as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect((screen.getByTestId("auth-policy-cohort") as HTMLInputElement).value).toBe(
      "bob-cohort",
    );
  });

  it("discards a stale factor response when a newer inspection supersedes it (#9400 review, PR #9758)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    const aliceFactors = {
      userName: "alice",
      providerType: "INTERNAL",
      mfaEnrollmentState: "ENROLLED",
      passkeys: [],
      totpFactors: [],
      trustedDevices: [],
      trustedDeviceCount: 0,
      recoveryCodesRemaining: 8,
    };
    const bobFactors = { ...aliceFactors, userName: "bob" };
    const bobPolicy = defaultPolicy({ userName: "bob", mfaEnforcementCohort: "bob-cohort" });
    // Alice's factor fetch is deferred; Bob's inspection (started second) wins.
    let resolveAlice: (v: typeof aliceFactors) => void = () => undefined;
    let aliceSettled = false;
    vi.mocked(api.fetchAdminUserFactors)
      .mockImplementationOnce(
        () =>
          new Promise<typeof aliceFactors>((resolve) => {
            resolveAlice = (v) => {
              aliceSettled = true;
              resolve(v);
            };
          }),
      )
      .mockResolvedValueOnce(bobFactors);
    vi.mocked(api.fetchAdminUserPolicy).mockResolvedValue(bobPolicy);

    render(<AuthReadinessPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));
    fireEvent.click(screen.getByTestId("auth-account-inspect-bob"));

    await waitFor(() => {
      expect(screen.getByTestId("auth-policy-current").textContent).toContain("bob-cohort");
    });

    // Alice's slower factor response arrives last: heading, target, and policy stay Bob's.
    resolveAlice(aliceFactors);
    await waitFor(() => {
      expect(aliceSettled).toBe(true);
    });
    await waitFor(() => {
      expect(screen.getByTestId("auth-policy-current").textContent).toContain("bob-cohort");
    });
    expect(screen.getByTestId("auth-factor-inspector-form")).toBeDefined();
    expect((screen.getByTestId("auth-factor-target-input") as HTMLInputElement).value).toBe(
      "bob",
    );
    expect(api.fetchAdminUserPolicy).toHaveBeenLastCalledWith("bob");
  });

  it("lists linked SSO accounts and force-unlinks only after inline confirmation (#9401)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    const factors = {
      userName: "alice",
      providerType: "INTERNAL",
      mfaEnrollmentState: "ENROLLED",
      passkeys: [],
      totpFactors: [],
      trustedDevices: [],
      trustedDeviceCount: 0,
      recoveryCodesRemaining: 8,
    };
    vi.mocked(api.fetchAdminUserFactors).mockResolvedValue(factors);
    const linkOne = {
      providerId: "corp",
      providerType: "OIDC",
      subject: "sub-123",
      linkedAtEpochMs: 1767225600000,
    };
    const linkTwo = {
      providerId: "acme",
      providerType: "SAML",
      subject: "name-id-456",
      linkedAtEpochMs: 1767312000000,
    };
    vi.mocked(api.fetchAdminUserSsoLinks)
      .mockResolvedValueOnce([linkOne, linkTwo])
      .mockResolvedValueOnce([linkTwo]);
    vi.mocked(api.unlinkAdminUserSsoLink).mockResolvedValue({
      success: true,
      message: "SSO account link unlinked for user alice.",
    });

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));

    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-sso-link-row-0")).toBeDefined();
    });
    expect(screen.getByTestId("auth-factor-sso-link-row-1")).toBeDefined();
    const row0 = screen.getByTestId("auth-factor-sso-link-row-0").textContent;
    expect(row0).toContain("corp");
    expect(row0).toContain("OIDC");
    expect(row0).toContain("sub-123");
    expect(row0).toContain("2026-01-01T00:00:00.000Z");
    expect(
      screen.getByTestId("auth-factor-sso-link-row-1").textContent,
    ).toContain("name-id-456");
    expect(api.fetchAdminUserSsoLinks).toHaveBeenCalledWith("alice");

    // First click only arms the inline confirmation; no DELETE yet.
    fireEvent.click(screen.getByTestId("auth-factor-sso-link-unlink-0"));
    expect(api.unlinkAdminUserSsoLink).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("auth-factor-sso-link-unlink-confirm-0"),
    ).toBeDefined();

    fireEvent.click(
      screen.getByTestId("auth-factor-sso-link-unlink-confirm-0"),
    );
    await waitFor(() => {
      expect(api.unlinkAdminUserSsoLink).toHaveBeenCalledWith(
        "alice",
        "corp",
        "sub-123",
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-status").textContent).toContain(
        "SSO account link unlinked for user alice.",
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-sso-link-row-0").textContent).toContain(
        "name-id-456",
      );
    });
    expect(screen.queryByTestId("auth-factor-sso-link-row-1")).toBeNull();
  });

  it("shows the empty SSO links state when a user has no linked accounts (#9401)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    vi.mocked(api.fetchAdminUserFactors).mockResolvedValue({
      userName: "alice",
      providerType: "INTERNAL",
      mfaEnrollmentState: "NONE",
      passkeys: [],
      totpFactors: [],
      trustedDevices: [],
      trustedDeviceCount: 0,
      recoveryCodesRemaining: 0,
    });
    vi.mocked(api.fetchAdminUserSsoLinks).mockResolvedValue([]);

    render(<AuthReadinessPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-sso-links-empty")).toBeDefined();
    });
    expect(screen.queryByTestId("auth-factor-sso-link-row-0")).toBeNull();
  });

  it("prompts inline step-up before retrying an SSO force-unlink (#9401)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    const factors = {
      userName: "alice",
      providerType: "INTERNAL",
      mfaEnrollmentState: "ENROLLED",
      passkeys: [],
      totpFactors: [],
      trustedDevices: [],
      trustedDeviceCount: 0,
      recoveryCodesRemaining: 8,
    };
    vi.mocked(api.fetchAdminUserFactors).mockResolvedValue(factors);
    const link = {
      providerId: "corp",
      providerType: "OIDC",
      subject: "sub-123",
      linkedAtEpochMs: 1767225600000,
    };
    vi.mocked(api.fetchAdminUserSsoLinks)
      .mockResolvedValueOnce([link])
      .mockResolvedValueOnce([]);
    vi.mocked(api.unlinkAdminUserSsoLink)
      .mockRejectedValueOnce(new StepUpRequiredError())
      .mockResolvedValueOnce({
        success: true,
        message: "SSO account link unlinked for user alice.",
      });
    vi.mocked(mfaApi.getMyMfaStatus).mockResolvedValue({
      userName: "admin1",
      mfaMode: "optional",
      mfaRequired: true,
      totpEnabled: false,
      passkeyCount: 0,
      recoveryCodesRemaining: 10,
      canDisableTotp: false,
      stepUpActive: false,
      stepUpExpiresAt: null,
    } as never);
    vi.mocked(mfaApi.verifyMfaStepUp).mockResolvedValue({
      verified: true,
      expiresAtEpochMs: 1795065000000,
      message: "Step-up verification succeeded.",
    });

    render(<AuthReadinessPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-sso-link-row-0")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-factor-sso-link-unlink-0"));
    fireEvent.click(
      screen.getByTestId("auth-factor-sso-link-unlink-confirm-0"),
    );
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-stepup-input")).toBeDefined();
    });
    fireEvent.change(screen.getByTestId("auth-factor-stepup-input"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByTestId("auth-factor-stepup-submit"));
    await waitFor(() => {
      expect(api.unlinkAdminUserSsoLink).toHaveBeenCalledTimes(2);
    });
    expect(api.unlinkAdminUserSsoLink).toHaveBeenLastCalledWith(
      "alice",
      "corp",
      "sub-123",
    );
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-sso-links-empty")).toBeDefined();
    });
  });

  it("discards SSO link responses from a superseded inspection (#9401 review)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    const factorsFor = (name: string) => ({
      userName: name,
      providerType: "INTERNAL",
      mfaEnrollmentState: "NONE",
      passkeys: [],
      totpFactors: [],
      trustedDevices: [],
      trustedDeviceCount: 0,
      recoveryCodesRemaining: 0,
    });
    let resolveAliceLinks!: (value: Array<{
      providerId: string;
      providerType: string;
      subject: string;
      linkedAtEpochMs: number | null;
    }>) => void;
    const aliceLinksPromise = new Promise<
      Array<{
        providerId: string;
        providerType: string;
        subject: string;
        linkedAtEpochMs: number | null;
      }>
    >((resolve) => {
      resolveAliceLinks = resolve;
    });
    vi.mocked(api.fetchAdminUserFactors)
      .mockResolvedValueOnce(factorsFor("alice"))
      .mockResolvedValueOnce(factorsFor("bob"));
    vi.mocked(api.fetchAdminUserSsoLinks)
      .mockReturnValueOnce(aliceLinksPromise)
      .mockResolvedValueOnce([
        {
          providerId: "acme",
          providerType: "SAML",
          subject: "bob-sub",
          linkedAtEpochMs: 1767312000000,
        },
      ]);

    render(<AuthReadinessPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));
    await waitFor(() => {
      expect(api.fetchAdminUserSsoLinks).toHaveBeenCalledTimes(1);
    });

    // Switch targets while Alice's SSO links request is still pending.
    fireEvent.click(screen.getByTestId("auth-account-inspect-bob"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-sso-link-row-0").textContent).toContain(
        "bob-sub",
      );
    });

    // The late Alice response must not overwrite Bob's linked accounts.
    resolveAliceLinks([
      {
        providerId: "corp",
        providerType: "OIDC",
        subject: "alice-sub",
        linkedAtEpochMs: 1767225600000,
      },
    ]);
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-sso-link-row-0").textContent).toContain(
        "bob-sub",
      );
    });
    expect(
      screen.getByTestId("auth-factor-sso-link-row-0").textContent,
    ).not.toContain("alice-sub");
  });

  it("downloads the readiness report as CSV and JSON with error feedback (#9566)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    const csvResult = {
      bytes: new TextEncoder().encode("section,item,field,value\r\n"),
      contentType: "text/csv",
      contentDisposition: 'attachment; filename="auth-readiness-report.csv"',
      format: "csv" as const,
    };
    vi.mocked(api.exportAuthReadiness).mockResolvedValue(csvResult);

    render(<AuthReadinessPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("auth-readiness-summary")).toBeDefined();
    });

    fireEvent.click(screen.getByTestId("auth-readiness-export-csv"));
    await waitFor(() => {
      expect(api.exportAuthReadiness).toHaveBeenCalledWith("csv");
    });
    expect(api.downloadAuthReadinessExport).toHaveBeenCalledWith(csvResult);
    await waitFor(() => {
      expect(
        (screen.getByTestId("auth-readiness-export-json") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });

    vi.mocked(api.downloadAuthReadinessExport).mockClear();
    const jsonResult = {
      bytes: new TextEncoder().encode('{"schemaVersion":1}'),
      contentType: "application/json",
      contentDisposition: 'attachment; filename="auth-readiness-report.json"',
      format: "json" as const,
    };
    vi.mocked(api.exportAuthReadiness).mockResolvedValueOnce(jsonResult);
    fireEvent.click(screen.getByTestId("auth-readiness-export-json"));
    await waitFor(() => {
      expect(api.exportAuthReadiness).toHaveBeenCalledWith("json");
    });
    expect(api.downloadAuthReadinessExport).toHaveBeenCalledWith(jsonResult);
    await waitFor(() => {
      expect(
        (screen.getByTestId("auth-readiness-export-csv") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });

    // A forbidden/failed export shows inline feedback and never triggers a download.
    vi.mocked(api.downloadAuthReadinessExport).mockClear();
    vi.mocked(api.exportAuthReadiness).mockRejectedValueOnce(
      new AuthReadinessForbiddenError(),
    );
    fireEvent.click(screen.getByTestId("auth-readiness-export-csv"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-readiness-export-error")).toBeDefined();
    });
    expect(
      screen.getByTestId("auth-readiness-export-error").textContent,
    ).toContain("Admin role is required");
    expect(api.downloadAuthReadinessExport).not.toHaveBeenCalled();
  });

  it("lists active SSO sessions metadata-only and signs out everywhere after inline confirmation (#9657)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    const factors = {
      userName: "alice",
      providerType: "INTERNAL",
      mfaEnrollmentState: "NONE",
      passkeys: [],
      totpFactors: [],
      trustedDevices: [],
      trustedDeviceCount: 0,
      recoveryCodesRemaining: 0,
    };
    vi.mocked(api.fetchAdminUserFactors).mockResolvedValue(factors);
    vi.mocked(api.fetchAdminUserSsoSessions)
      .mockResolvedValueOnce([
        {
          protocol: "OIDC",
          providerId: "corp",
          registrationIdHashPrefix: "0123abcdef45",
          createdAtEpochMs: 1767225600000,
          expiresAtEpochMs: 1767312000000,
        },
        {
          protocol: "SAML",
          providerId: "corp",
          registrationIdHashPrefix: "6789abcdef01",
          createdAtEpochMs: 1767225660000,
          expiresAtEpochMs: 1767312060000,
        },
      ])
      .mockResolvedValueOnce([]);
    vi.mocked(api.revokeAllAdminUserSsoSessions).mockResolvedValue({
      success: true,
      message: "Signed out 2 active SSO sessions for user alice everywhere.",
    });

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));

    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-sso-session-row-0")).toBeDefined();
    });
    expect(screen.getByTestId("auth-factor-sso-session-row-1")).toBeDefined();
    const row0 = screen.getByTestId("auth-factor-sso-session-row-0").textContent;
    expect(row0).toContain("corp");
    expect(row0).toContain("OIDC");
    expect(row0).toContain("0123abcdef45");
    // Metadata only: raw subject/session-key material never renders in the inspector.
    const inspector = screen.getByTestId("auth-factor-inspector-result").textContent;
    expect(inspector).not.toContain("sub-alice");
    expect(inspector).not.toContain("sid-1");

    // Sign-out is confirmation-gated: first click only arms it.
    fireEvent.click(screen.getByTestId("auth-factor-sso-sessions-sign-out-all"));
    expect(api.revokeAllAdminUserSsoSessions).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByTestId("auth-factor-sso-sessions-sign-out-all-confirm"),
    );
    await waitFor(() => {
      expect(api.revokeAllAdminUserSsoSessions).toHaveBeenCalledWith("alice");
    });
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-status").textContent).toContain(
        "Signed out 2 active SSO sessions for user alice everywhere.",
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-sso-sessions-empty")).toBeDefined();
    });
  });

  it("prompts inline step-up before retrying sign-out everywhere (#9657)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    vi.mocked(api.fetchAdminUserFactors).mockResolvedValue({
      userName: "alice",
      providerType: "INTERNAL",
      mfaEnrollmentState: "NONE",
      passkeys: [],
      totpFactors: [],
      trustedDevices: [],
      trustedDeviceCount: 0,
      recoveryCodesRemaining: 0,
    });
    vi.mocked(api.fetchAdminUserSsoSessions).mockResolvedValue([
      {
        protocol: "OIDC",
        providerId: "corp",
        registrationIdHashPrefix: "0123abcdef45",
        createdAtEpochMs: 1767225600000,
        expiresAtEpochMs: 1767312000000,
      },
    ]);
    vi.mocked(api.revokeAllAdminUserSsoSessions)
      .mockRejectedValueOnce(new StepUpRequiredError())
      .mockResolvedValueOnce({
        success: true,
        message: "Signed out 1 active SSO session for user alice everywhere.",
      });
    vi.mocked(mfaApi.getMyMfaStatus).mockResolvedValue({
      userName: "admin1",
      mfaMode: "optional",
      mfaRequired: true,
      totpEnabled: false,
      passkeyCount: 0,
      recoveryCodesRemaining: 10,
      canDisableTotp: false,
      stepUpActive: false,
      stepUpExpiresAt: null,
    } as never);
    vi.mocked(mfaApi.verifyMfaStepUp).mockResolvedValue({
      verified: true,
      expiresAtEpochMs: 1795065000000,
      message: "Step-up verification succeeded.",
    });

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-sso-session-row-0")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-factor-sso-sessions-sign-out-all"));
    fireEvent.click(
      screen.getByTestId("auth-factor-sso-sessions-sign-out-all-confirm"),
    );
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-stepup-input")).toBeDefined();
    });
    fireEvent.change(screen.getByTestId("auth-factor-stepup-input"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByTestId("auth-factor-stepup-submit"));
    await waitFor(() => {
      expect(api.revokeAllAdminUserSsoSessions).toHaveBeenCalledTimes(2);
    });
    expect(api.revokeAllAdminUserSsoSessions).toHaveBeenLastCalledWith("alice");
  });

  it("revokes one SSO session after inline confirmation without signing out all (#9951)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    vi.mocked(api.fetchAdminUserFactors).mockResolvedValue({
      userName: "alice",
      providerType: "INTERNAL",
      mfaEnrollmentState: "NONE",
      passkeys: [],
      totpFactors: [],
      trustedDevices: [],
      trustedDeviceCount: 0,
      recoveryCodesRemaining: 0,
    });
    vi.mocked(api.fetchAdminUserSsoSessions)
      .mockResolvedValueOnce([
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
      ])
      .mockResolvedValue([
        {
          protocol: "OIDC",
          providerId: "corp",
          registrationIdHashPrefix: "0123abcdef45",
          createdAtEpochMs: 1767225600000,
          expiresAtEpochMs: 1767312000000,
        },
      ]);
    vi.mocked(api.revokeAdminUserSsoSession).mockResolvedValue({
      success: true,
      message: "Revoked 1 active SSO session for user alice.",
    });

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-sso-session-row-1")).toBeDefined();
    });

    // Per-row revoke is confirmation-gated: first click only arms the confirmation.
    fireEvent.click(screen.getByTestId("auth-factor-sso-session-revoke-1"));
    expect(api.revokeAdminUserSsoSession).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("auth-factor-sso-session-confirm-text-1").textContent,
    ).toMatch(/Other sessions for this user stay signed in/i);

    // Cancel leaves both rows and calls nothing.
    fireEvent.click(screen.getByTestId("auth-factor-sso-session-revoke-cancel-1"));
    expect(api.revokeAdminUserSsoSession).not.toHaveBeenCalled();
    expect(screen.getByTestId("auth-factor-sso-session-row-1")).toBeDefined();

    fireEvent.click(screen.getByTestId("auth-factor-sso-session-revoke-1"));
    fireEvent.click(
      screen.getByTestId("auth-factor-sso-session-revoke-confirm-1"),
    );
    await waitFor(() => {
      expect(api.revokeAdminUserSsoSession).toHaveBeenCalledWith(
        "alice",
        "6789abcdef01",
      );
    });
    // Never the account-wide sign-out-all path.
    expect(api.revokeAllAdminUserSsoSessions).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-status").textContent).toContain(
        "Revoked 1 active SSO session for user alice.",
      );
    });
    // The sibling session remains listed after the refresh.
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-sso-session-row-0")).toBeDefined();
      expect(screen.queryByTestId("auth-factor-sso-session-row-1")).toBeNull();
    });
  });

  it("prompts inline step-up before retrying a single-session revoke (#9951)", async () => {
    vi.mocked(api.fetchAuthReadinessReport).mockResolvedValue(sampleReport());
    vi.mocked(api.fetchAdminUserFactors).mockResolvedValue({
      userName: "alice",
      providerType: "INTERNAL",
      mfaEnrollmentState: "NONE",
      passkeys: [],
      totpFactors: [],
      trustedDevices: [],
      trustedDeviceCount: 0,
      recoveryCodesRemaining: 0,
    });
    vi.mocked(api.fetchAdminUserSsoSessions).mockResolvedValue([
      {
        protocol: "OIDC",
        providerId: "corp",
        registrationIdHashPrefix: "0123abcdef45",
        createdAtEpochMs: 1767225600000,
        expiresAtEpochMs: 1767312000000,
      },
    ]);
    vi.mocked(api.revokeAdminUserSsoSession)
      .mockRejectedValueOnce(new StepUpRequiredError())
      .mockResolvedValueOnce({
        success: true,
        message: "Revoked 1 active SSO session for user alice.",
      });
    vi.mocked(mfaApi.getMyMfaStatus).mockResolvedValue({
      userName: "admin1",
      mfaMode: "optional",
      mfaRequired: true,
      totpEnabled: false,
      passkeyCount: 0,
      recoveryCodesRemaining: 10,
      canDisableTotp: false,
      stepUpActive: false,
      stepUpExpiresAt: null,
    } as never);
    vi.mocked(mfaApi.verifyMfaStepUp).mockResolvedValue({
      verified: true,
      expiresAtEpochMs: 1795065000000,
      message: "Step-up verification succeeded.",
    });

    render(<AuthReadinessPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("auth-account-inspect-alice")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-account-inspect-alice"));
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-sso-session-row-0")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("auth-factor-sso-session-revoke-0"));
    fireEvent.click(
      screen.getByTestId("auth-factor-sso-session-revoke-confirm-0"),
    );
    await waitFor(() => {
      expect(screen.getByTestId("auth-factor-stepup-input")).toBeDefined();
    });
    fireEvent.change(screen.getByTestId("auth-factor-stepup-input"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByTestId("auth-factor-stepup-submit"));
    await waitFor(() => {
      expect(api.revokeAdminUserSsoSession).toHaveBeenCalledTimes(2);
    });
    expect(api.revokeAdminUserSsoSession).toHaveBeenLastCalledWith(
      "alice",
      "0123abcdef45",
    );
  });
});
