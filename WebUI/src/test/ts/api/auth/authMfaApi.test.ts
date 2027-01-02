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
  confirmMyTotpEnrollment,
  deleteMyPasskey,
  disableMyTotp,
  finishMyPasskeyRegistration,
  getMyMfaStatus,
  isStepUpRequiredError,
  listMyPasskeys,
  listMySsoSessions,
  listMyTrustedDevices,
  regenerateMyRecoveryCodes,
  revokeAllMySsoSessions,
  revokeAllMyTrustedDevices,
  revokeMySsoSession,
  revokeMyTrustedDevice,
  renameMyPasskey,
  startMyPasskeyRegistration,
  startMyPasskeyStepUp,
  startMyTotpEnrollment,
  verifyMfaStepUp,
  verifyMyPasskeyStepUp,
} from "../../../../main/ts/api/auth/authMfaApi";
import { del, get, post, put } from "../../../../main/ts/api/client";

vi.mock("../../../../main/ts/api/client", async () => {
  const actual = await vi.importActual<
    typeof import("../../../../main/ts/api/client")
  >("../../../../main/ts/api/client");
  return {
    ...actual,
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    del: vi.fn(),
  };
});

describe("authMfaApi", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("unwraps ProfileMfaStatus with and without Jackson root wrapper", async () => {
    vi.mocked(get).mockResolvedValueOnce({
      ProfileMfaStatus: {
        userName: "Admin",
        mfaMode: "required",
        mfaRequired: true,
        totpEnabled: true,
        passkeyCount: 1,
        recoveryCodesRemaining: 8,
        canDisableTotp: true,
        stepUpActive: false,
        stepUpExpiresAt: null,
      },
    });
    const wrapped = await getMyMfaStatus();
    expect(wrapped.totpEnabled).toBe(true);
    expect(wrapped.recoveryCodesRemaining).toBe(8);
    expect(wrapped.passkeyCount).toBe(1);

    vi.mocked(get).mockResolvedValueOnce({
      userName: "editor1",
      mfaMode: "optional",
      mfaRequired: false,
      totpEnabled: false,
      recoveryCodesRemaining: 0,
      canDisableTotp: true,
      stepUpActive: true,
      stepUpExpiresAt: "2026-11-19T12:00:00Z",
    });
    const bare = await getMyMfaStatus();
    expect(bare.userName).toBe("editor1");
    expect(bare.stepUpActive).toBe(true);
    expect(bare.stepUpExpiresAt).toBe("2026-11-19T12:00:00Z");
  });

  it("wraps MfaStepUpRequest, TotpEnrollStartRequest, and TotpEnrollConfirmRequest", async () => {
    const sampleKey = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
    vi.mocked(post)
      .mockResolvedValueOnce({
        MfaStepUpResponse: {
          verified: true,
          expiresAtEpochMs: 123456789,
          message: "Step-up verified",
        },
      })
      .mockResolvedValueOnce({
        TotpEnrollStartResponse: {
          totpId: "totp-1",
          otpauthUri: `otpauth://totp/Percussion:Admin?secret=${sampleKey}`,
          manualSecret: sampleKey,
          issuer: "Percussion CMS",
          accountName: "Admin",
          digits: 6,
          periodSeconds: 30,
        },
      })
      .mockResolvedValueOnce({
        TotpEnrollConfirmResponse: {
          enrolled: true,
          recoveryCodes: ["AAAA-BBBB1", "CCCC-DDDD2"],
          message: "Authenticator enabled",
        },
      });

    const stepUp = await verifyMfaStepUp(" 123456 ", false);
    expect(post).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("/auth/mfa/step-up"),
      { MfaStepUpRequest: { code: "123456", recoveryCode: false } },
    );
    expect(stepUp.verified).toBe(true);

    const start = await startMyTotpEnrollment("Work Phone");
    expect(post).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("/auth/mfa/totp/start"),
      { TotpEnrollStartRequest: { label: "Work Phone" } },
    );
    expect(start.totpId).toBe("totp-1");
    expect(start.manualSecret).toBe(sampleKey);

    const confirm = await confirmMyTotpEnrollment("totp-1", " 654321 ");
    expect(post).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining("/auth/mfa/totp/confirm"),
      { TotpEnrollConfirmRequest: { totpId: "totp-1", code: "654321" } },
    );
    expect(confirm.enrolled).toBe(true);
    expect(confirm.recoveryCodes).toEqual(["AAAA-BBBB1", "CCCC-DDDD2"]);
  });

  it("handles disableTotp and regenerateRecoveryCodes", async () => {
    vi.mocked(del).mockResolvedValueOnce({
      MfaActionResult: { success: true, message: "TOTP disabled" },
    });
    vi.mocked(post).mockResolvedValueOnce({
      RecoveryCodesRegenerateResponse: {
        recoveryCodes: ["11111-22222"],
        message: "Generated",
      },
    });

    const disabled = await disableMyTotp();
    expect(del).toHaveBeenCalledWith(expect.stringContaining("/auth/mfa/totp"));
    expect(disabled.success).toBe(true);

    const regen = await regenerateMyRecoveryCodes();
    expect(post).toHaveBeenCalledWith(
      expect.stringContaining("/auth/mfa/recovery-codes/regenerate"),
    );
    expect(regen.recoveryCodes).toEqual(["11111-22222"]);
  });

  it("detects HTTP 428 / STEP_UP_REQUIRED via isStepUpRequiredError", () => {
    expect(
      isStepUpRequiredError({
        status: 428,
        statusText: "Precondition Required",
        body: { error: "STEP_UP_REQUIRED", message: "Verify MFA" },
      }),
    ).toBe(true);
    expect(
      isStepUpRequiredError({
        status: 400,
        statusText: "Bad Request",
        body: { error: "INVALID_REQUEST" },
      }),
    ).toBe(false);
    expect(isStepUpRequiredError(new Error("boom"))).toBe(false);
  });

  it("handles passkey list, register, rename, delete, and passkey step-up helpers", async () => {
    vi.mocked(get).mockResolvedValueOnce({
      PasskeyListResponse: {
        passkeys: [
          {
            passkeyId: "pk-1",
            label: "MacBook Touch ID",
            aaguid: "0000",
            transports: ["internal"],
            backupEligible: true,
            backupState: true,
            createdAt: "2026-11-19T00:00:00Z",
            lastUsedAt: null,
          },
        ],
        canDeleteLastPasskey: false,
      },
    });
    const list = await listMyPasskeys();
    expect(list.passkeys).toHaveLength(1);
    expect(list.passkeys[0].backupState).toBe(true);
    expect(list.canDeleteLastPasskey).toBe(false);

    vi.mocked(post)
      .mockResolvedValueOnce({
        PasskeyOptionsResponse: { challengeTxId: "tx-r", optionsJson: "{\"challenge\":\"c\"}" },
      })
      .mockResolvedValueOnce({
        PasskeyRegisterFinishResponse: {
          registered: true,
          passkey: { passkeyId: "pk-2", label: "YubiKey" },
          recoveryCodes: ["11111-AAAAA"],
          message: "Saved",
        },
      })
      .mockResolvedValueOnce({
        PasskeyOptionsResponse: { challengeTxId: "tx-s", optionsJson: "{}" },
      })
      .mockResolvedValueOnce({
        MfaStepUpResponse: { verified: true, expiresAtEpochMs: 999999, message: "OK" },
      });
    vi.mocked(put).mockResolvedValueOnce({
      MfaActionResult: { success: true, message: "Renamed" },
    });
    vi.mocked(del).mockResolvedValueOnce({
      MfaActionResult: { success: true, message: "Removed" },
    });

    const startReg = await startMyPasskeyRegistration("YubiKey");
    expect(startReg.challengeTxId).toBe("tx-r");
    expect(post).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("/auth/mfa/passkeys/register/start"),
      { PasskeyOptionsRequest: { label: "YubiKey" } },
    );

    const finReg = await finishMyPasskeyRegistration("tx-r", "YubiKey", "{\"id\":\"1\"}");
    expect(finReg.registered).toBe(true);
    expect(finReg.recoveryCodes).toEqual(["11111-AAAAA"]);

    const renamed = await renameMyPasskey("pk-1", "New Name");
    expect(renamed.success).toBe(true);
    expect(put).toHaveBeenCalledWith(
      expect.stringContaining("/auth/mfa/passkeys/pk-1"),
      { PasskeyRenameRequest: { label: "New Name" } },
    );

    const removed = await deleteMyPasskey("pk-1");
    expect(removed.success).toBe(true);

    const suStart = await startMyPasskeyStepUp();
    expect(suStart.challengeTxId).toBe("tx-s");

    const suVerify = await verifyMyPasskeyStepUp("tx-s", "{\"id\":\"a\"}");
    expect(suVerify.verified).toBe(true);
  });

  it("normalizes numeric and array Instant timestamps on passkey summaries", async () => {
    vi.mocked(get).mockResolvedValueOnce({
      PasskeyListResponse: {
        passkeys: [
          {
            passkeyId: "pk-num",
            label: "Numeric Epoch",
            backupState: false,
            // Jackson Instant as epoch seconds (float) and [seconds, nanos].
            createdAt: 1795046400.5,
            lastUsedAt: [1795219200, 250000000],
          },
          {
            passkeyId: "pk-ms",
            label: "Millis",
            backupState: true,
            createdAt: 1795046400500,
            lastUsedAt: "2026-11-21T00:00:00Z",
          },
          {
            passkeyId: "pk-obj",
            label: "Bean Instant",
            backupState: false,
            // Bean-shaped Instant objects from mappers without java-time.
            createdAt: { epochSecond: 1795046400, nano: 123000000 },
            lastUsedAt: { epochMilli: 1795219200250 },
          },
          {
            // Out-of-range epochs normalize to null instead of throwing.
            passkeyId: "pk-bad",
            label: "Bad Epoch",
            backupState: false,
            createdAt: 1e20,
            lastUsedAt: [1e20, 0],
          },
        ],
        canDeleteLastPasskey: true,
      },
    });

    const list = await listMyPasskeys();
    expect(list.passkeys[0].createdAt).toBe("2026-11-19T00:00:00.500Z");
    expect(list.passkeys[0].lastUsedAt).toBe("2026-11-21T00:00:00.000Z");
    expect(list.passkeys[1].createdAt).toBe("2026-11-19T00:00:00.500Z");
    expect(list.passkeys[1].lastUsedAt).toBe("2026-11-21T00:00:00Z");
    expect(list.passkeys[2].createdAt).toBe("2026-11-19T00:00:00.000Z");
    expect(list.passkeys[2].lastUsedAt).toBe("2026-11-21T00:00:00.250Z");
    expect(list.passkeys[3].createdAt).toBeNull();
    expect(list.passkeys[3].lastUsedAt).toBeNull();
  });

  it("unwraps trusted-device list and calls revoke endpoints (#9320)", async () => {
    vi.mocked(get).mockResolvedValueOnce({
      TrustedDeviceListResponse: {
        trustedDevices: [
          {
            deviceId: "td-1",
            label: "MacBook Browser",
            createdAt: "2026-11-19T00:00:00Z",
            expiresAt: "2026-12-19T00:00:00Z",
            lastUsedAt: null,
          },
          { deviceId: "", label: "missing id is dropped" },
        ],
        rememberDeviceDays: 30,
      },
    });

    const listed = await listMyTrustedDevices();
    expect(vi.mocked(get).mock.calls[0][0]).toContain("/auth/mfa/trusted-devices");
    expect(listed.rememberDeviceDays).toBe(30);
    expect(listed.trustedDevices).toHaveLength(1);
    expect(listed.trustedDevices[0].deviceId).toBe("td-1");
    expect(listed.trustedDevices[0].createdAt).toBe("2026-11-19T00:00:00Z");
    expect(listed.trustedDevices[0].lastUsedAt).toBeNull();

    vi.mocked(del).mockResolvedValueOnce({
      MfaActionResult: { success: true, message: "Trusted device revoked." },
    });
    const revoked = await revokeMyTrustedDevice("td-1");
    expect(vi.mocked(del).mock.calls[0][0]).toContain(
      "/auth/mfa/trusted-devices/td-1",
    );
    expect(revoked.success).toBe(true);

    vi.mocked(del).mockResolvedValueOnce({
      MfaActionResult: { success: true, message: "All trusted devices revoked." },
    });
    const revokedAll = await revokeAllMyTrustedDevices();
    expect(vi.mocked(del).mock.calls[1][0]).toContain("/auth/mfa/trusted-devices");
    expect(revokedAll.message).toContain("All trusted devices revoked.");
  });

  it("unwraps my SSO session list and calls revoke-all (#9909)", async () => {
    vi.mocked(get).mockResolvedValueOnce({
      MySsoSessionListResponse: {
        sessions: [
          {
            protocol: "OIDC",
            providerId: "corp",
            registrationIdHashPrefix: "abcdef012345",
            createdAtEpochMs: 1795000000000,
            expiresAtEpochMs: 1795003600000,
          },
          { protocol: "", providerId: "", registrationIdHashPrefix: "drop-me" },
        ],
        passkeyAvailable: true,
      },
    });

    const listed = await listMySsoSessions();
    expect(vi.mocked(get).mock.calls[0][0]).toContain("/auth/mfa/sessions");
    expect(listed.passkeyAvailable).toBe(true);
    expect(listed.sessions).toHaveLength(1);
    expect(listed.sessions[0].providerId).toBe("corp");
    expect(listed.sessions[0].createdAtEpochMs).toBe(1795000000000);
    expect(listed.sessions[0].expiresAtEpochMs).toBe(1795003600000);

    vi.mocked(post).mockResolvedValueOnce({
      MfaActionResult: { success: true, message: "Signed out everywhere." },
    });
    const revoked = await revokeAllMySsoSessions();
    expect(vi.mocked(post).mock.calls[0][0]).toContain(
      "/auth/mfa/sessions/revoke-all",
    );
    expect(revoked.success).toBe(true);
  });

  it("revokes one SSO session via DELETE with the opaque handle (#9951)", async () => {
    vi.mocked(del).mockResolvedValueOnce({
      MfaActionResult: { success: true, message: "SSO session revoked." },
    });
    const revoked = await revokeMySsoSession(" abcdef012345 ");
    expect(vi.mocked(del).mock.calls[0][0]).toContain(
      "/auth/mfa/sessions/abcdef012345",
    );
    expect(revoked.success).toBe(true);
    expect(revoked.message).toContain("revoked");

    await expect(revokeMySsoSession("  ")).rejects.toThrow(
      "Session handle is required",
    );
  });
});
