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

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ADMIN_USER_POLICY_ROOT,
  ADMIN_USER_SECURITY_POLICY_ROOT,
  AUTH_MAIL_TEST_RESULT_ROOT,
  AUTH_READINESS_EXPORT_DEFAULT_FILENAME,
  AUTH_READINESS_REPORT_ROOT,
  AuthReadinessForbiddenError,
  buildAuthReadinessExportQueryString,
  downloadAuthReadinessExport,
  exportAuthReadiness,
  fetchAdminUserFactors,
  fetchAdminUserPolicy,
  fetchAdminUserSecurityPolicy,
  fetchAdminUserSsoLinks,
  fetchAdminUserSsoSessions,
  fetchAuthReadinessReport,
  initiateAdminRecovery,
  normalizeAuthReadinessExportFormat,
  parseAuthReadinessExportFilename,
  resetAdminUserTotp,
  revokeAdminUserPasskey,
  revokeAdminUserTrustedDevice,
  revokeAdminUserSsoSession,
  revokeAllAdminUserSsoSessions,
  revokeAllAdminUserTrustedDevices,
  sendAuthMailTest,
  StepUpRequiredError,
  unlinkAdminUserSsoLink,
  unwrapAdminRecoveryResponse,
  unwrapAdminUserFactorsResponse,
  unwrapAdminUserPolicyResponse,
  unwrapAdminUserSecurityPolicyResponse,
  unwrapAdminUserSsoLinks,
  unwrapAdminUserSsoSessions,
  unwrapAuthMailTestResult,
  unwrapAuthReadinessReport,
  updateAdminUserPolicy,
  updateAdminUserSecurityPolicy,
} from "../../../../main/ts/api/auth/authReadinessApi";
import * as client from "../../../../main/ts/api/client";

vi.mock("../../../../main/ts/api/client", async () => {
  const actual = await vi.importActual<typeof import("../../../../main/ts/api/client")>(
    "../../../../main/ts/api/client",
  );
  return {
    ...actual,
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    del: vi.fn(),
    getBinary: vi.fn(),
  };
});

describe("authReadinessApi", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("unwraps WRAP_ROOT AuthReadinessReport including one-item Jackson objects", () => {
    const report = unwrapAuthReadinessReport({
      [AUTH_READINESS_REPORT_ROOT]: {
        generatedAt: "2026-11-19T00:00:00Z",
        mfaMode: "optional",
        passwordMinLength: 12,
        mailConfigured: true,
        mailSource: "SERVER_PROPERTIES",
        clusterKeyFingerprint: "sha256:0123456789ab",
        overallStatus: "WARN",
        infraChecks: {
          AuthInfraCheck: {
            code: "AUTH_MAIL",
            label: "Transactional Auth Mail",
            status: "PASS",
            summary: "Configured",
            remediation: "",
          },
        },
        accountSummary: {
          totalAccounts: 2,
          readyCount: 1,
          missingEmailCount: 1,
        },
        accountIssues: {
          AuthAccountReadinessItem: {
            userName: "editor1",
            providerType: "INTERNAL",
            email: "",
            emailVerified: false,
            mfaEnrollmentState: "NONE",
            totpCount: 0,
            passkeyCount: 0,
            recoveryCodeCount: 0,
            issues: ["MISSING_EMAIL", "NO_MFA_ENROLLED"],
          },
        },
      },
    });

    expect(report.overallStatus).toBe("WARN");
    expect(report.clusterKeyFingerprint).toBe("sha256:0123456789ab");
    expect(report.infraChecks).toHaveLength(1);
    expect(report.infraChecks[0]?.code).toBe("AUTH_MAIL");
    expect(report.accountIssues).toHaveLength(1);
    expect(report.accountIssues[0]?.userName).toBe("editor1");
    expect(report.accountIssues[0]?.issues).toEqual(["MISSING_EMAIL", "NO_MFA_ENROLLED"]);
  });

  it("accepts flat AuthReadinessReport shape and handles null safely", () => {
    const flat = unwrapAuthReadinessReport({
      overallStatus: "PASS",
      mfaMode: "required",
      passwordMinLength: 14,
      infraChecks: [],
      accountIssues: [],
    });
    expect(flat.overallStatus).toBe("PASS");
    expect(flat.mfaMode).toBe("required");
    expect(flat.passwordMinLength).toBe(14);

    const empty = unwrapAuthReadinessReport(null);
    expect(empty.infraChecks).toEqual([]);
    expect(empty.accountIssues).toEqual([]);
  });

  it("maps HTTP 403 to AuthReadinessForbiddenError on fetch and test send", async () => {
    vi.mocked(client.get).mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: "Admin role required",
    });

    await expect(fetchAuthReadinessReport()).rejects.toBeInstanceOf(
      AuthReadinessForbiddenError,
    );

    vi.mocked(client.post).mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: "Admin role required",
    });

    await expect(sendAuthMailTest("ops@example.com")).rejects.toBeInstanceOf(
      AuthReadinessForbiddenError,
    );
  });

  it("wraps AuthMailTestRequest on POST and unwraps wrapped/flat AuthMailTestResult", async () => {
    vi.mocked(client.post).mockResolvedValue({
      [AUTH_MAIL_TEST_RESULT_ROOT]: {
        sent: true,
        recipient: "ops@example.com",
        source: "SERVER_PROPERTIES",
        message: "Test authentication email sent successfully.",
      },
    });

    const res = await sendAuthMailTest("  ops@example.com ");
    expect(res.sent).toBe(true);
    expect(res.source).toBe("SERVER_PROPERTIES");
    expect(client.post).toHaveBeenCalledWith(expect.stringContaining("/auth/admin/mail/test"), {
      AuthMailTestRequest: { recipient: "ops@example.com" },
    });

    const flat = unwrapAuthMailTestResult({
      sent: false,
      recipient: "ops@example.com",
      source: "UNCONFIGURED",
      message: "No SMTP host",
    });
    expect(flat.sent).toBe(false);
    expect(flat.message).toBe("No SMTP host");
  });

  it("wraps AdminRecoveryRequest, unwraps AdminRecoveryResponse, and maps 428 to StepUpRequiredError", async () => {
    vi.mocked(client.post).mockResolvedValueOnce({
      AdminRecoveryResponse: {
        issued: true,
        targetUserName: "alice",
        recoveryMode: "RECOVERY_LINK",
        delivery: "EMAIL",
        expiresAt: "2026-11-19T03:00:00Z",
        message: "Break-glass link sent",
      },
    });

    const ok = await initiateAdminRecovery({
      targetUserName: " alice ",
      verificationNote: " Verified via ticket #99 ",
      resetImmediately: false,
    });
    expect(ok.issued).toBe(true);
    expect(ok.recoveryMode).toBe("RECOVERY_LINK");
    expect(client.post).toHaveBeenCalledWith(expect.stringContaining("/auth/admin/recovery"), {
      AdminRecoveryRequest: {
        targetUserName: "alice",
        verificationNote: "Verified via ticket #99",
        resetImmediately: false,
      },
    });

    const unwrapped = unwrapAdminRecoveryResponse({
      issued: true,
      targetUserName: "bob",
      recoveryMode: "IMMEDIATE_MFA_RESET",
      delivery: "DIRECT",
      expiresAt: "",
      message: "Reset immediately",
    });
    expect(unwrapped.recoveryMode).toBe("IMMEDIATE_MFA_RESET");

    vi.mocked(client.post).mockRejectedValueOnce({
      status: 428,
      statusText: "Precondition Required",
      body: { error: "STEP_UP_REQUIRED", message: "Confirm two-step verification." },
    });
    await expect(
      initiateAdminRecovery({
        targetUserName: "alice",
        verificationNote: "Verified ticket #99",
        resetImmediately: true,
      }),
    ).rejects.toBeInstanceOf(StepUpRequiredError);
  });

  it("unwraps AdminUserFactorsResponse and drops secret-shaped TOTP fields (#9240)", () => {
    const factors = unwrapAdminUserFactorsResponse({
      AdminUserFactorsResponse: {
        userName: "alice",
        providerType: "INTERNAL",
        mfaEnrollmentState: "ENROLLED",
        passkeys: [
          {
            PasskeySummary: {
              passkeyId: "pk-1",
              label: "Old phone",
              aaguid: null,
              transports: ["internal"],
              backupEligible: false,
              backupState: false,
              createdAt: "2026-01-02T03:04:05Z",
              lastUsedAt: null,
            },
          },
        ],
        totpFactors: [
          {
            AdminTotpFactorSummary: {
              totpId: "totp-1",
              label: "Phone authenticator",
              algorithm: "SHA1",
              digits: 6,
              periodSeconds: 30,
              status: "ACTIVE",
              createdAt: "2026-01-01T00:00:00Z",
              verifiedAt: "2026-01-01T00:05:00Z",
              lastUsedAt: null,
              secretEnc: "must-never-surface",
              manualSecret: "must-never-surface",
            },
          },
        ],
        trustedDevices: [
          {
            TrustedDeviceSummary: {
              deviceId: "td-1",
              label: "Office browser",
              createdAt: "2026-01-02T03:04:05Z",
              expiresAt: "2026-02-02T03:04:05Z",
              lastUsedAt: null,
              tokenHash: "must-never-surface",
              rawToken: "must-never-surface",
            },
          },
        ],
        trustedDeviceCount: 1,
        recoveryCodesRemaining: 8,
      },
    });
    expect(factors.userName).toBe("alice");
    expect(factors.passkeys).toHaveLength(1);
    expect(factors.passkeys[0].label).toBe("Old phone");
    expect(factors.totpFactors).toHaveLength(1);
    expect(factors.totpFactors[0].totpId).toBe("totp-1");
    expect(factors.trustedDevices).toHaveLength(1);
    expect(factors.trustedDeviceCount).toBe(1);
    expect(factors.trustedDevices[0].deviceId).toBe("td-1");
    expect(factors.trustedDevices[0].label).toBe("Office browser");
    expect(factors.trustedDevices[0].expiresAt).toBe("2026-02-02T03:04:05Z");
    expect(JSON.stringify(factors)).not.toContain("must-never-surface");
  });

  it("calls factor inspector DELETE endpoints and maps 428 to StepUpRequiredError (#9240)", async () => {
    vi.mocked(client.del).mockResolvedValue({
      MfaActionResult: { success: true, message: "Passkey revoked for user alice." },
    });
    const revoked = await revokeAdminUserPasskey(" alice ", " pk-1 ");
    expect(revoked.success).toBe(true);
    expect(client.del).toHaveBeenCalledWith(
      expect.stringContaining("/auth/admin/users/alice/passkeys/pk-1"),
    );

    vi.mocked(client.del).mockResolvedValueOnce({
      MfaActionResult: { success: true, message: "TOTP factors reset for user alice." },
    });
    const reset = await resetAdminUserTotp("alice");
    expect(reset.success).toBe(true);
    expect(client.del).toHaveBeenCalledWith(
      expect.stringContaining("/auth/admin/users/alice/totp"),
    );

    vi.mocked(client.del).mockRejectedValueOnce({
      status: 428,
      statusText: "Precondition Required",
      body: { error: "STEP_UP_REQUIRED", message: "Confirm two-step verification." },
    });
    await expect(revokeAdminUserPasskey("alice", "pk-1")).rejects.toBeInstanceOf(
      StepUpRequiredError,
    );

    vi.mocked(client.get).mockResolvedValue({
      AdminUserFactorsResponse: { userName: "alice", passkeys: [], totpFactors: [] },
    });
    const fetched = await fetchAdminUserFactors(" alice ");
    expect(fetched.userName).toBe("alice");
    expect(fetched.trustedDevices).toEqual([]);
    expect(client.get).toHaveBeenCalledWith(
      expect.stringContaining("/auth/admin/users/alice/factors"),
    );

    // Trusted-device revoke DELETE endpoints + 428 mapping (#9402).
    vi.mocked(client.del).mockResolvedValueOnce({
      MfaActionResult: { success: true, message: "Trusted device revoked for user alice." },
    });
    const one = await revokeAdminUserTrustedDevice(" alice ", " td-1 ");
    expect(one.success).toBe(true);
    expect(client.del).toHaveBeenCalledWith(
      expect.stringContaining("/auth/admin/users/alice/trusted-devices/td-1"),
    );
    vi.mocked(client.del).mockResolvedValueOnce({
      MfaActionResult: {
        success: true,
        message: "All trusted devices revoked for user alice.",
      },
    });
    const all = await revokeAllAdminUserTrustedDevices("alice");
    expect(all.success).toBe(true);
    expect(client.del).toHaveBeenCalledWith(
      expect.stringContaining("/auth/admin/users/alice/trusted-devices"),
    );
    vi.mocked(client.del).mockRejectedValueOnce({
      status: 428,
      statusText: "Precondition Required",
      body: { error: "STEP_UP_REQUIRED", message: "Confirm two-step verification." },
    });
    await expect(
      revokeAdminUserTrustedDevice("alice", "td-1"),
    ).rejects.toBeInstanceOf(StepUpRequiredError);
  });

  it("reads and updates the per-user account policy with 428 and 403 mapping (#9400)", async () => {
    const policyPayload = {
      [ADMIN_USER_POLICY_ROOT]: {
        userName: "alice",
        accountPolicy: "INTERACTIVE_MFA_REQUIRED",
        mfaEnforcementCohort: "pilot",
        systemServiceUser: false,
      },
    };
    vi.mocked(client.get).mockResolvedValue(policyPayload);
    const current = await fetchAdminUserPolicy(" alice ");
    expect(current.userName).toBe("alice");
    expect(current.accountPolicy).toBe("INTERACTIVE_MFA_REQUIRED");
    expect(current.mfaEnforcementCohort).toBe("pilot");
    expect(current.systemServiceUser).toBe(false);
    expect(client.get).toHaveBeenCalledWith(
      expect.stringContaining("/auth/admin/users/alice/policy"),
    );

    vi.mocked(client.put).mockResolvedValue({
      [ADMIN_USER_POLICY_ROOT]: {
        userName: "alice",
        accountPolicy: "SSO_EXTERNAL_MFA",
        mfaEnforcementCohort: null,
        systemServiceUser: false,
      },
    });
    const updated = await updateAdminUserPolicy(" alice ", {
      accountPolicy: " SSO_EXTERNAL_MFA ",
      mfaEnforcementCohort: "  ",
    });
    expect(updated.accountPolicy).toBe("SSO_EXTERNAL_MFA");
    expect(updated.mfaEnforcementCohort).toBeNull();
    expect(client.put).toHaveBeenCalledWith(
      expect.stringContaining("/auth/admin/users/alice/policy"),
      expect.objectContaining({
        AdminUserPolicyRequest: {
          accountPolicy: "SSO_EXTERNAL_MFA",
          mfaEnforcementCohort: null,
        },
      }),
    );

    vi.mocked(client.put).mockRejectedValueOnce({
      status: 428,
      statusText: "Precondition Required",
      body: { error: "STEP_UP_REQUIRED", message: "Confirm two-step verification." },
    });
    await expect(
      updateAdminUserPolicy("alice", {
        accountPolicy: "SSO_EXTERNAL_MFA",
        mfaEnforcementCohort: "pilot",
      }),
    ).rejects.toBeInstanceOf(StepUpRequiredError);

    vi.mocked(client.get).mockRejectedValueOnce({
      status: 403,
      statusText: "Forbidden",
      body: "Admin role required",
    });
    await expect(fetchAdminUserPolicy("alice")).rejects.toBeInstanceOf(
      AuthReadinessForbiddenError,
    );

    const unwrapped = unwrapAdminUserPolicyResponse({
      adminUserPolicyResponse: {
        userName: "bob",
        accountPolicy: "NON_INTERACTIVE_SERVICE",
        mfaEnforcementCohort: null,
        systemServiceUser: true,
      },
    });
    expect(unwrapped.systemServiceUser).toBe(true);
    expect(unwrapped.mfaEnforcementCohort).toBeNull();
  });

  it("unwraps enriched policy fields and PR #9758 root aliases (#9400)", async () => {
    const view = unwrapAdminUserSecurityPolicyResponse({
      [ADMIN_USER_SECURITY_POLICY_ROOT]: {
        userName: "alice",
        providerType: "INTERNAL",
        accountPolicy: "SSO_EXTERNAL_MFA",
        mfaEnforcementCohort: "pilot-2026",
        mfaEnrollmentState: "ENROLLED",
        systemServiceUser: false,
        updatedAt: "2026-01-01T00:00:00Z",
      },
    });
    expect(view.providerType).toBe("INTERNAL");
    expect(view.mfaEnrollmentState).toBe("ENROLLED");
    expect(view.updatedAt).toBe("2026-01-01T00:00:00Z");

    // Absent cohort/updatedAt stay null (cleared/never persisted), not empty strings.
    const cleared = unwrapAdminUserPolicyResponse({
      AdminUserPolicyResponse: { userName: "bob", accountPolicy: "NON_INTERACTIVE_SERVICE" },
    });
    expect(cleared.mfaEnforcementCohort).toBeNull();
    expect(cleared.updatedAt).toBeNull();

    // Alias fetch/update delegate to the unified endpoints with the main request root.
    vi.mocked(client.get).mockResolvedValue({
      AdminUserPolicyResponse: {
        userName: "alice",
        accountPolicy: "INTERACTIVE_MFA_REQUIRED",
        mfaEnforcementCohort: null,
      },
    });
    const fetched = await fetchAdminUserSecurityPolicy(" alice ");
    expect(fetched.accountPolicy).toBe("INTERACTIVE_MFA_REQUIRED");
    expect(client.get).toHaveBeenCalledWith(
      expect.stringContaining("/auth/admin/users/alice/policy"),
    );

    vi.mocked(client.put).mockResolvedValue({
      AdminUserPolicyResponse: {
        userName: "alice",
        accountPolicy: "SSO_EXTERNAL_MFA",
        mfaEnforcementCohort: "pilot-2026",
      },
    });
    const updated = await updateAdminUserSecurityPolicy("alice", {
      accountPolicy: "SSO_EXTERNAL_MFA",
      mfaEnforcementCohort: " pilot-2026 ",
    });
    expect(updated.accountPolicy).toBe("SSO_EXTERNAL_MFA");
    expect(client.put).toHaveBeenCalledWith(
      expect.stringContaining("/auth/admin/users/alice/policy"),
      {
        AdminUserPolicyRequest: {
          accountPolicy: "SSO_EXTERNAL_MFA",
          mfaEnforcementCohort: "pilot-2026",
        },
      },
    );
  });

  it("unwraps admin SSO account-link metadata and drops token material (#9401)", () => {
    const links = unwrapAdminUserSsoLinks({
      ArrayList: [
        {
          SsoLinkedIdentity: {
            providerId: "corp",
            providerType: "OIDC",
            subject: "sub-123",
            linkedAtEpochMs: 1767225600000,
            accessToken: "must-never-surface",
            clientSecret: "must-never-surface",
          },
        },
        {
          SsoLinkedIdentity: {
            providerId: "acme",
            providerType: "SAML",
            subject: "name-id-456",
            linkedAtEpochMs: 1767312000000,
          },
        },
      ],
    });
    expect(links).toHaveLength(2);
    expect(links[0]).toEqual({
      providerId: "corp",
      providerType: "OIDC",
      subject: "sub-123",
      linkedAtEpochMs: 1767225600000,
    });
    expect(links[1].providerId).toBe("acme");
    expect(JSON.stringify(links)).not.toContain("must-never-surface");

    // Plain array shape (unwrapped response) is also accepted.
    expect(
      unwrapAdminUserSsoLinks([
        {
          providerId: "corp",
          providerType: "weird",
          subject: "s",
          linkedAtEpochMs: "not-a-number",
        },
      ]),
    ).toEqual([
      { providerId: "corp", providerType: "", subject: "s", linkedAtEpochMs: null },
    ]);
  });

  it("fetches and force-unlinks admin SSO account links with step-up mapping (#9401)", async () => {
    vi.mocked(client.get).mockResolvedValue({
      ArrayList: [
        {
          SsoLinkedIdentity: {
            providerId: "corp",
            providerType: "OIDC",
            subject: "sub-123",
            linkedAtEpochMs: 1767225600000,
          },
        },
      ],
    });
    const links = await fetchAdminUserSsoLinks(" alice ");
    expect(links).toHaveLength(1);
    expect(client.get).toHaveBeenCalledWith(
      expect.stringContaining("/auth/admin/users/alice/sso-links"),
    );

    vi.mocked(client.del).mockResolvedValue({
      MfaActionResult: {
        success: true,
        message: "SSO account link unlinked for user alice.",
      },
    });
    const result = await unlinkAdminUserSsoLink(" alice ", " corp ", " sub-123 ");
    expect(result.success).toBe(true);
    const deleteUrl = vi.mocked(client.del).mock.calls[0][0] as string;
    expect(deleteUrl).toContain("/auth/admin/users/alice/sso-links/corp");
    expect(deleteUrl).toContain("subject=sub-123");

    vi.mocked(client.del).mockRejectedValueOnce({
      status: 428,
      statusText: "Precondition Required",
      body: { error: "STEP_UP_REQUIRED", message: "Confirm two-step verification." },
    });
    await expect(
      unlinkAdminUserSsoLink("alice", "corp", "sub-123"),
    ).rejects.toBeInstanceOf(StepUpRequiredError);

    await expect(unlinkAdminUserSsoLink("alice", " ", "sub-123")).rejects.toThrow(
      "Provider id is required",
    );
  });

  it("unwraps admin SSO session metadata and drops subject/session-key material (#9657)", () => {
    const sessions = unwrapAdminUserSsoSessions({
      ArrayList: [
        {
          AdminSsoSessionSummary: {
            protocol: "OIDC",
            providerId: "corp",
            registrationIdHashPrefix: "0123abcdef45",
            createdAtEpochMs: 1767225600000,
            expiresAtEpochMs: 1767312000000,
            subject: "must-never-surface",
            sessionKey: "must-never-surface",
            registrationIdHash:
              "0123abcdef45ffffffffffffffffffffffffffffffffffffffffffffffff",
          },
        },
        {
          AdminSsoSessionSummary: {
            protocol: "SAML",
            providerId: "corp",
            registrationIdHashPrefix: "6789abcdef01",
            createdAtEpochMs: "1767225660000",
            expiresAtEpochMs: null,
          },
        },
      ],
    });
    expect(sessions).toHaveLength(2);
    expect(sessions[0]).toEqual({
      protocol: "OIDC",
      providerId: "corp",
      registrationIdHashPrefix: "0123abcdef45",
      createdAtEpochMs: 1767225600000,
      expiresAtEpochMs: 1767312000000,
    });
    expect(sessions[1].protocol).toBe("SAML");
    expect(sessions[1].createdAtEpochMs).toBe(1767225660000);
    expect(sessions[1].expiresAtEpochMs).toBeNull();
    const serialized = JSON.stringify(sessions);
    expect(serialized).not.toContain("must-never-surface");
    expect(serialized).not.toContain("ffffffff");

    // Plain array shape is also accepted; rows without a provider id are dropped.
    expect(
      unwrapAdminUserSsoSessions([
        { protocol: "OIDC", providerId: "corp" },
        { protocol: "OIDC" },
      ]),
    ).toEqual([
      {
        protocol: "OIDC",
        providerId: "corp",
        registrationIdHashPrefix: null,
        createdAtEpochMs: null,
        expiresAtEpochMs: null,
      },
    ]);
  });

  it("fetches admin SSO sessions and signs out everywhere with step-up mapping (#9657)", async () => {
    vi.mocked(client.get).mockResolvedValue({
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
      ],
    });
    const sessions = await fetchAdminUserSsoSessions(" alice ");
    expect(sessions).toHaveLength(1);
    expect(client.get).toHaveBeenCalledWith(
      expect.stringContaining("/auth/admin/users/alice/sessions"),
    );

    vi.mocked(client.post).mockResolvedValue({
      MfaActionResult: {
        success: true,
        message: "Signed out 1 active SSO session for user alice everywhere.",
      },
    });
    const result = await revokeAllAdminUserSsoSessions(" alice ");
    expect(result.success).toBe(true);
    expect(result.message).toContain("alice");
    expect(client.post).toHaveBeenCalledWith(
      expect.stringContaining("/auth/admin/users/alice/sessions/revoke-all"),
    );

    vi.mocked(client.post).mockRejectedValueOnce({
      status: 428,
      statusText: "Precondition Required",
      body: { error: "STEP_UP_REQUIRED", message: "Confirm two-step verification." },
    });
    await expect(revokeAllAdminUserSsoSessions("alice")).rejects.toBeInstanceOf(
      StepUpRequiredError,
    );

    await expect(revokeAllAdminUserSsoSessions(" ")).rejects.toThrow(
      "Target user name is required",
    );

    // #9951: single-session revocation DELETE with the opaque handle.
    vi.mocked(client.del).mockResolvedValue({
      MfaActionResult: {
        success: true,
        message: "Revoked 1 active SSO session for user alice.",
      },
    });
    const single = await revokeAdminUserSsoSession(" alice ", " 0123abcdef45 ");
    expect(single.success).toBe(true);
    expect(client.del).toHaveBeenCalledWith(
      expect.stringContaining(
        "/auth/admin/users/alice/sessions/0123abcdef45",
      ),
    );
    vi.mocked(client.del).mockRejectedValueOnce({
      status: 428,
      statusText: "Precondition Required",
      body: { error: "STEP_UP_REQUIRED", message: "Confirm two-step verification." },
    });
    await expect(
      revokeAdminUserSsoSession("alice", "0123abcdef45"),
    ).rejects.toBeInstanceOf(StepUpRequiredError);
    await expect(revokeAdminUserSsoSession("alice", " ")).rejects.toThrow(
      "Session handle is required",
    );
  });

  it("normalizes readiness export formats and builds the export query string (#9566)", () => {
    expect(normalizeAuthReadinessExportFormat(undefined)).toBe("json");
    expect(normalizeAuthReadinessExportFormat("")).toBe("json");
    expect(normalizeAuthReadinessExportFormat(" CSV ")).toBe("csv");
    expect(normalizeAuthReadinessExportFormat("xml")).toBe("json");
    expect(buildAuthReadinessExportQueryString("csv")).toBe("?format=csv");
    expect(buildAuthReadinessExportQueryString(null)).toBe("?format=json");
  });

  it("downloads the admin readiness export via getBinary and maps 403 to forbidden (#9566)", async () => {
    vi.mocked(client.getBinary).mockResolvedValue({
      bytes: new TextEncoder().encode("section,item,field,value\r\n"),
      contentType: "text/csv",
      contentDisposition: 'attachment; filename="auth-readiness-report.csv"',
      status: 200,
    });
    const result = await exportAuthReadiness("csv");
    expect(result.format).toBe("csv");
    expect(result.contentType).toBe("text/csv");
    expect(result.contentDisposition).toContain("auth-readiness-report.csv");
    expect(client.getBinary).toHaveBeenCalledWith(
      expect.stringContaining("/auth/admin/readiness/export?format=csv"),
    );

    vi.mocked(client.getBinary).mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: "Admin role required",
    });
    await expect(exportAuthReadiness("json")).rejects.toBeInstanceOf(
      AuthReadinessForbiddenError,
    );
  });

  it("parses readiness export filenames and anchors a browser download (#9566)", () => {
    expect(
      parseAuthReadinessExportFilename(
        'attachment; filename="auth-readiness-report.csv"',
        "csv",
      ),
    ).toBe("auth-readiness-report.csv");
    expect(
      parseAuthReadinessExportFilename(
        "attachment; filename*=UTF-8''auth%20readiness.json",
        "json",
      ),
    ).toBe("auth readiness.json");
    expect(parseAuthReadinessExportFilename("", "json")).toBe(
      AUTH_READINESS_EXPORT_DEFAULT_FILENAME.json,
    );
    expect(parseAuthReadinessExportFilename(null, "csv")).toBe(
      "auth-readiness-report.csv",
    );

    const clicks: string[] = [];
    const anchor = {
      href: "",
      download: "",
      rel: "",
      style: { display: "" },
      click: () => {
        clicks.push(anchor.download);
      },
      remove: () => {},
    };
    vi.stubGlobal("document", {
      createElement: () => anchor,
      body: { appendChild: () => {} },
    } as unknown as Document);
    const createObjectURL = vi.fn(() => "blob:readiness-export");
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });

    downloadAuthReadinessExport({
      bytes: new TextEncoder().encode("section,item,field,value\r\n"),
      contentType: "text/csv",
      contentDisposition: 'attachment; filename="auth-readiness-report.csv"',
      format: "csv",
    });
    expect(clicks).toEqual(["auth-readiness-report.csv"]);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
