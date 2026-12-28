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
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MfaSecurityPanel } from "../../../main/ts/profile/MfaSecurityPanel";
import type { ProfileMfaStatus } from "../../../main/ts/api/auth";

function makeStatus(overrides: Partial<ProfileMfaStatus> = {}): ProfileMfaStatus {
  return {
    userName: "Admin",
    mfaMode: "optional",
    mfaRequired: false,
    totpEnabled: false,
    passkeyCount: 0,
    recoveryCodesRemaining: 0,
    canDisableTotp: true,
    stepUpActive: false,
    stepUpExpiresAt: null,
    ...overrides,
  };
}

describe("MfaSecurityPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N: { message: (k: string) => string } }).I18N = {
      message: (key: string) => {
        const at = key.indexOf("@");
        return at >= 0 ? key.slice(at + 1) : key;
      },
    };
  });

  it("enrolls TOTP and displays initial recovery codes", async () => {
    const sampleKey = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
    const loadMfaStatus = vi
      .fn()
      .mockResolvedValueOnce(makeStatus())
      .mockResolvedValueOnce(
        makeStatus({ totpEnabled: true, recoveryCodesRemaining: 2 }),
      );
    const startTotpEnrollment = vi.fn().mockResolvedValue({
      totpId: "totp-1",
      otpauthUri: `otpauth://totp/Percussion:Admin?secret=${sampleKey}`,
      manualSecret: sampleKey,
      issuer: "Percussion CMS",
      accountName: "Admin",
      digits: 6,
      periodSeconds: 30,
    });
    const confirmTotpEnrollment = vi.fn().mockResolvedValue({
      enrolled: true,
      recoveryCodes: ["AAAA1-BBBB2", "CCCC3-DDDD4"],
      message: "Authenticator enabled",
    });

    render(
      <MfaSecurityPanel
        loadMfaStatus={loadMfaStatus}
        startTotpEnrollment={startTotpEnrollment}
        confirmTotpEnrollment={confirmTotpEnrollment}
      />,
    );

    // Timing-hardening for #6749: the default 1s waitFor loses to full-suite
    // CPU contention before the async status/enroll fetches resolve (same
    // roulette class as #6742/#6706), so wait explicitly like the slotCreate spec.
    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-mfa-enroll-start")).toBeTruthy();
    }, { timeout: 10000 });
    fireEvent.click(screen.getByTestId("perc-profile-mfa-enroll-start"));

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-mfa-qr")).toBeTruthy();
      expect(screen.getByTestId("perc-profile-mfa-manual-secret").textContent).toBe(
        sampleKey,
      );
    }, { timeout: 10000 });
    expect(
      (
        screen.getByTestId(
          "perc-profile-mfa-enroll-code",
        ) as HTMLInputElement
      ).placeholder,
    ).toBe("000000");

    fireEvent.change(screen.getByTestId("perc-profile-mfa-enroll-code"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByTestId("perc-profile-mfa-enroll-confirm"));

    await waitFor(() => {
      expect(confirmTotpEnrollment).toHaveBeenCalledWith("totp-1", "123456");
      expect(
        screen.getByTestId("perc-profile-mfa-recovery-codes").textContent,
      ).toContain("AAAA1-BBBB2");
    }, { timeout: 10000 });
  });

  it("enforces last-factor guard visually when canDisableTotp is false", async () => {
    const loadMfaStatus = vi.fn().mockResolvedValue(
      makeStatus({
        mfaRequired: true,
        mfaMode: "required",
        totpEnabled: true,
        canDisableTotp: false,
        recoveryCodesRemaining: 5,
      }),
    );

    render(<MfaSecurityPanel loadMfaStatus={loadMfaStatus} />);

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-mfa-disable")).toBeDisabled();
      expect(screen.getByTestId("perc-profile-mfa-last-factor-hint")).toBeTruthy();
    });
  });

  it("prompts inline step-up on HTTP 428 when disabling TOTP and retries after verification", async () => {
    const loadMfaStatus = vi
      .fn()
      .mockResolvedValueOnce(
        makeStatus({ totpEnabled: true, canDisableTotp: true, recoveryCodesRemaining: 6 }),
      )
      .mockResolvedValueOnce(makeStatus({ totpEnabled: false }));
    const disableTotp = vi
      .fn()
      .mockRejectedValueOnce({
        status: 428,
        statusText: "Precondition Required",
        body: { error: "STEP_UP_REQUIRED", message: "Verify MFA first" },
      })
      .mockResolvedValueOnce({ success: true, message: "TOTP disabled" });
    const verifyStepUp = vi.fn().mockResolvedValue({
      verified: true,
      expiresAtEpochMs: Date.now() + 60_000,
      message: "Verified",
    });

    render(
      <MfaSecurityPanel
        loadMfaStatus={loadMfaStatus}
        disableTotp={disableTotp}
        verifyStepUp={verifyStepUp}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-mfa-disable")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("perc-profile-mfa-disable"));

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-mfa-stepup")).toBeTruthy();
    });

    fireEvent.change(screen.getByTestId("perc-profile-mfa-stepup-input"), {
      target: { value: "654321" },
    });
    fireEvent.click(screen.getByTestId("perc-profile-mfa-stepup-submit"));

    await waitFor(() => {
      expect(verifyStepUp).toHaveBeenCalledWith("654321", false);
      expect(disableTotp).toHaveBeenCalledTimes(2);
    });
  });

  it("retries regenerateRecoveryCodes after HTTP 428 step-up verification", async () => {
    const loadMfaStatus = vi.fn().mockResolvedValue(
      makeStatus({ totpEnabled: true, recoveryCodesRemaining: 3 }),
    );
    const regenerateRecoveryCodes = vi
      .fn()
      .mockRejectedValueOnce({
        status: 428,
        statusText: "Precondition Required",
        body: { error: "STEP_UP_REQUIRED", message: "Step-up required" },
      })
      .mockResolvedValueOnce({
        recoveryCodes: ["NEW11-CODE2", "NEW33-CODE4"],
        message: "Regenerated",
      });
    const verifyStepUp = vi.fn().mockResolvedValue({
      verified: true,
      expiresAtEpochMs: Date.now() + 60_000,
      message: "Verified",
    });

    render(
      <MfaSecurityPanel
        loadMfaStatus={loadMfaStatus}
        regenerateRecoveryCodes={regenerateRecoveryCodes}
        verifyStepUp={verifyStepUp}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-mfa-regen-codes")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("perc-profile-mfa-regen-codes"));

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-mfa-stepup")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("perc-profile-mfa-stepup-input"), {
      target: { value: "999888" },
    });
    fireEvent.click(screen.getByTestId("perc-profile-mfa-stepup-submit"));

    await waitFor(() => {
      expect(regenerateRecoveryCodes).toHaveBeenCalledTimes(2);
      expect(
        screen.getByTestId("perc-profile-mfa-recovery-codes").textContent,
      ).toContain("NEW11-CODE2");
    });
  });

  it("lists trusted devices and revokes one after confirmation (#9320)", async () => {
    const device = (id: string, label: string) => ({
      deviceId: id,
      label,
      createdAt: "2026-11-18T12:00:00Z",
      expiresAt: "2026-12-18T12:00:00Z",
      lastUsedAt: null,
    });
    const listTrustedDevices = vi
      .fn()
      .mockResolvedValueOnce({
        trustedDevices: [device("td-1", "MacBook Browser"), device("td-2", "Work Laptop")],
        rememberDeviceDays: 30,
      })
      .mockResolvedValueOnce({
        trustedDevices: [device("td-2", "Work Laptop")],
        rememberDeviceDays: 30,
      });
    const revokeTrustedDevice = vi.fn().mockResolvedValue({
      success: true,
      message: "Trusted device revoked.",
    });
    const loadMfaStatus = vi
      .fn()
      .mockResolvedValue(makeStatus({ totpEnabled: true, canDisableTotp: true }));

    render(
      <MfaSecurityPanel
        loadMfaStatus={loadMfaStatus}
        listTrustedDevices={listTrustedDevices}
        revokeTrustedDevice={revokeTrustedDevice}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-profile-mfa-trusted-devices"),
      ).toBeTruthy();
    });
    expect(
      screen.getAllByTestId("perc-profile-mfa-trusted-device-item"),
    ).toHaveLength(2);
    expect(
      screen.getByTestId("perc-profile-mfa-trusted-devices").textContent,
    ).toContain("MacBook Browser");
    expect(
      screen.getByTestId("perc-profile-mfa-trusted-devices").textContent,
    ).toMatch(/Expires/);

    // First click only arms the inline confirmation.
    fireEvent.click(
      screen.getAllByTestId("perc-profile-mfa-trusted-device-revoke")[0],
    );
    expect(revokeTrustedDevice).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByTestId("perc-profile-mfa-trusted-device-revoke-confirm"),
    );

    await waitFor(() => {
      expect(revokeTrustedDevice).toHaveBeenCalledWith("td-1");
      expect(
        screen.getByTestId("perc-profile-mfa-success").textContent,
      ).toContain("Trusted device revoked.");
      expect(
        screen.getAllByTestId("perc-profile-mfa-trusted-device-item"),
      ).toHaveLength(1);
    });
  });

  it("shows the empty trusted-devices state when none are remembered (#9320)", async () => {
    const listTrustedDevices = vi.fn().mockResolvedValue({
      trustedDevices: [],
      rememberDeviceDays: 0,
    });
    const loadMfaStatus = vi.fn().mockResolvedValue(makeStatus());

    render(
      <MfaSecurityPanel
        loadMfaStatus={loadMfaStatus}
        listTrustedDevices={listTrustedDevices}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-profile-mfa-trusted-devices-empty")
          .textContent,
      ).toContain("No trusted devices yet.");
    });
  });
});
