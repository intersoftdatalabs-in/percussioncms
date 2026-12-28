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
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/browser";
import { PasskeysSection } from "../../../main/ts/profile/PasskeysSection";

const FAKE_REG_RESPONSE = {
  id: "cred-1",
  rawId: "cred-1",
  type: "public-key",
  response: {
    clientDataJSON: "e30",
    attestationObject: "o2NmbXRkbm9uZQ",
  },
  clientExtensionResults: {},
} as unknown as RegistrationResponseJSON;

const FAKE_AUTH_RESPONSE = {
  id: "cred-1",
  rawId: "cred-1",
  type: "public-key",
  response: {
    clientDataJSON: "e30",
    authenticatorData: "AAA",
    signature: "sig",
  },
  clientExtensionResults: {},
} as unknown as AuthenticationResponseJSON;

describe("PasskeysSection", () => {
  beforeEach(() => {
    (window as unknown as { I18N: { message: (k: string) => string } }).I18N = {
      message: (key: string) => {
        const at = key.indexOf("@");
        return at >= 0 ? key.slice(at + 1) : key;
      },
    };
  });

  it("registers a new passkey and surfaces initial recovery codes", async () => {
    const listPasskeys = vi
      .fn()
      .mockResolvedValueOnce({ passkeys: [], canDeleteLastPasskey: true })
      .mockResolvedValueOnce({
        passkeys: [
          {
            passkeyId: "pk-1",
            label: "MacBook Pro",
            aaguid: "0000",
            transports: ["internal"],
            backupEligible: true,
            backupState: true,
            createdAt: "2026-11-19T00:00:00Z",
            lastUsedAt: null,
          },
        ],
        canDeleteLastPasskey: true,
      });
    const startPasskeyRegistration = vi.fn().mockResolvedValue({
      challengeTxId: "reg-tx-1",
      optionsJson: JSON.stringify({ challenge: "abc", rp: { id: "localhost", name: "Percussion" } }),
    });
    const runPasskeyRegister = vi.fn().mockResolvedValue(FAKE_REG_RESPONSE);
    const finishPasskeyRegistration = vi.fn().mockResolvedValue({
      registered: true,
      passkey: {
        passkeyId: "pk-1",
        label: "MacBook Pro",
        aaguid: "0000",
        transports: ["internal"],
        backupEligible: true,
        backupState: true,
        createdAt: "2026-11-19T00:00:00Z",
        lastUsedAt: null,
      },
      recoveryCodes: ["11111-AAAAA", "22222-BBBBB"],
      message: "Passkey registered.",
    });
    const onMutated = vi.fn();

    render(
      <PasskeysSection
        listPasskeys={listPasskeys}
        startPasskeyRegistration={startPasskeyRegistration}
        finishPasskeyRegistration={finishPasskeyRegistration}
        runPasskeyRegister={runPasskeyRegister}
        supportsWebAuthn={true}
        onMutated={onMutated}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-passkeys-empty")).toBeTruthy();
    });

    fireEvent.change(screen.getByTestId("perc-profile-passkey-label-input"), {
      target: { value: "MacBook Pro" },
    });
    fireEvent.click(screen.getByTestId("perc-profile-passkey-add"));

    await waitFor(() => {
      expect(startPasskeyRegistration).toHaveBeenCalledWith("MacBook Pro");
      expect(runPasskeyRegister).toHaveBeenCalled();
      expect(finishPasskeyRegistration).toHaveBeenCalledWith(
        "reg-tx-1",
        "MacBook Pro",
        JSON.stringify(FAKE_REG_RESPONSE),
      );
      expect(onMutated).toHaveBeenCalledWith(["11111-AAAAA", "22222-BBBBB"]);
      expect(screen.getByTestId("perc-profile-passkeys-list").textContent).toContain(
        "MacBook Pro",
      );
      // Created/last-used inventory line is rendered for the new passkey.
      expect(screen.getByTestId("perc-profile-passkey-meta-pk-1").textContent).toContain(
        "Created",
      );
      expect(screen.getByTestId("perc-profile-passkey-meta-pk-1").textContent).toContain(
        "Last used: Never",
      );
      // Segments must be separated, not run together.
      expect(screen.getByTestId("perc-profile-passkey-meta-pk-1").textContent).toMatch(
        /Created .* · Last used: Never/,
      );
    });
  });

  it("enforces last-factor deletion guard when canDeleteLastPasskey is false and supports rename", async () => {
    const listPasskeys = vi
      .fn()
      .mockResolvedValueOnce({
        passkeys: [
          {
            passkeyId: "pk-1",
            label: "YubiKey",
            aaguid: null,
            transports: ["usb"],
            backupEligible: false,
            backupState: false,
            createdAt: null,
            lastUsedAt: null,
          },
        ],
        canDeleteLastPasskey: false,
      })
      .mockResolvedValueOnce({
        passkeys: [
          {
            passkeyId: "pk-1",
            label: "Office YubiKey",
            aaguid: null,
            transports: ["usb"],
            backupEligible: false,
            backupState: false,
            createdAt: null,
            lastUsedAt: null,
          },
        ],
        canDeleteLastPasskey: false,
      });
    const renamePasskey = vi.fn().mockResolvedValue({ success: true, message: "Renamed" });

    render(
      <PasskeysSection
        listPasskeys={listPasskeys}
        renamePasskey={renamePasskey}
        supportsWebAuthn={true}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-passkey-delete-pk-1")).toBeDisabled();
      expect(screen.getByTestId("perc-profile-passkeys-last-factor-hint")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("perc-profile-passkey-rename-pk-1"));
    fireEvent.change(screen.getByTestId("perc-profile-passkey-rename-input"), {
      target: { value: "Office YubiKey" },
    });
    fireEvent.click(screen.getByTestId("perc-profile-passkey-rename-save"));

    await waitFor(() => {
      expect(renamePasskey).toHaveBeenCalledWith("pk-1", "Office YubiKey");
      expect(screen.getByTestId("perc-profile-passkeys-list").textContent).toContain(
        "Office YubiKey",
      );
    });
  });

  it("handles HTTP 428 step-up via passkey verification and retries delete", async () => {
    const listPasskeys = vi
      .fn()
      .mockResolvedValueOnce({
        passkeys: [
          {
            passkeyId: "pk-1",
            label: "Passkey A",
            aaguid: null,
            transports: ["internal"],
            backupEligible: true,
            backupState: true,
            createdAt: null,
            lastUsedAt: null,
          },
          {
            passkeyId: "pk-2",
            label: "Passkey B",
            aaguid: null,
            transports: ["usb"],
            backupEligible: false,
            backupState: false,
            createdAt: null,
            lastUsedAt: null,
          },
        ],
        canDeleteLastPasskey: false,
      })
      .mockResolvedValueOnce({
        passkeys: [
          {
            passkeyId: "pk-2",
            label: "Passkey B",
            aaguid: null,
            transports: ["usb"],
            backupEligible: false,
            backupState: false,
            createdAt: null,
            lastUsedAt: null,
          },
        ],
        canDeleteLastPasskey: false,
      });
    const deletePasskey = vi
      .fn()
      .mockRejectedValueOnce({
        status: 428,
        statusText: "Precondition Required",
        body: { error: "STEP_UP_REQUIRED", message: "Verify MFA first" },
      })
      .mockResolvedValueOnce({ success: true, message: "Removed" });
    const startPasskeyStepUp = vi.fn().mockResolvedValue({
      challengeTxId: "su-pk-tx",
      optionsJson: JSON.stringify({ challenge: "def" }),
    });
    const runPasskeyAuth = vi.fn().mockResolvedValue(FAKE_AUTH_RESPONSE);
    const verifyPasskeyStepUp = vi.fn().mockResolvedValue({
      verified: true,
      expiresAtEpochMs: Date.now() + 60_000,
      message: "Verified",
    });

    render(
      <PasskeysSection
        listPasskeys={listPasskeys}
        deletePasskey={deletePasskey}
        startPasskeyStepUp={startPasskeyStepUp}
        verifyPasskeyStepUp={verifyPasskeyStepUp}
        runPasskeyAuth={runPasskeyAuth}
        supportsWebAuthn={true}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-passkey-delete-pk-1")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("perc-profile-passkey-delete-pk-1"));

    // Deletion requires explicit inline confirmation before any API call.
    await waitFor(() => {
      expect(
        screen.getByTestId("perc-profile-passkey-delete-confirm"),
      ).toBeTruthy();
    });
    expect(deletePasskey).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("perc-profile-passkey-delete-confirm-pk-1"));

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-passkeys-stepup-passkey")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("perc-profile-passkeys-stepup-passkey"));

    await waitFor(() => {
      expect(verifyPasskeyStepUp).toHaveBeenCalledWith(
        "su-pk-tx",
        JSON.stringify(FAKE_AUTH_RESPONSE),
      );
      expect(deletePasskey).toHaveBeenCalledTimes(2);
    });
  });

  it("renders created/last-used timestamps and backup badges, and cancels delete confirmation", async () => {
    const listPasskeys = vi.fn().mockResolvedValue({
      passkeys: [
        {
          passkeyId: "pk-synced",
          label: "Synced Phone",
          aaguid: null,
          transports: ["internal"],
          backupEligible: true,
          backupState: true,
          createdAt: "2026-11-19T12:00:00Z",
          lastUsedAt: "2026-12-01T09:30:00Z",
        },
        {
          passkeyId: "pk-local",
          label: "Local Key",
          aaguid: null,
          transports: ["usb"],
          backupEligible: false,
          backupState: false,
          createdAt: "2026-11-20T12:00:00Z",
          lastUsedAt: null,
        },
      ],
      canDeleteLastPasskey: true,
    });
    const deletePasskey = vi.fn().mockResolvedValue({ success: true, message: "Removed" });

    render(
      <PasskeysSection
        listPasskeys={listPasskeys}
        deletePasskey={deletePasskey}
        supportsWebAuthn={true}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-passkey-meta-pk-synced")).toBeTruthy();
    });
    const syncedMeta = screen.getByTestId("perc-profile-passkey-meta-pk-synced").textContent;
    expect(syncedMeta).toContain("Created");
    expect(syncedMeta).toContain("Last used");
    expect(syncedMeta).toContain("2026");
    expect(
      screen.getByTestId("perc-profile-passkey-item-pk-synced").textContent,
    ).toContain("Synced");
    expect(
      screen.getByTestId("perc-profile-passkey-item-pk-local").textContent,
    ).toContain("Not synced");
    expect(screen.getByTestId("perc-profile-passkey-meta-pk-local").textContent).toContain(
      "Last used: Never",
    );

    // Cancelling the inline confirmation must not call the delete API.
    fireEvent.click(screen.getByTestId("perc-profile-passkey-delete-pk-local"));
    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-passkey-delete-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("perc-profile-passkey-delete-cancel-pk-local"));
    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-passkey-delete-pk-local")).toBeTruthy();
    });
    expect(deletePasskey).not.toHaveBeenCalled();
  });

  it("shows the unsupported notice and no add controls when WebAuthn is unavailable", async () => {
    const listPasskeys = vi.fn().mockResolvedValue({
      passkeys: [
        {
          passkeyId: "pk-1",
          label: "Existing Key",
          aaguid: null,
          transports: ["internal"],
          backupEligible: true,
          backupState: true,
          createdAt: null,
          lastUsedAt: null,
        },
      ],
      canDeleteLastPasskey: true,
    });

    render(
      <PasskeysSection listPasskeys={listPasskeys} supportsWebAuthn={false} />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-passkeys-unsupported")).toBeTruthy();
      // Existing passkeys remain listed/managed when creation is unavailable.
      expect(screen.getByTestId("perc-profile-passkey-item-pk-1").textContent).toContain(
        "Existing Key",
      );
    });
    expect(screen.queryByTestId("perc-profile-passkey-label-input")).toBeNull();
    expect(screen.queryByTestId("perc-profile-passkey-add")).toBeNull();
  });

  it("surfaces an error and keeps the list when the registration ceremony fails", async () => {
    const listPasskeys = vi.fn().mockResolvedValue({
      passkeys: [],
      canDeleteLastPasskey: true,
    });
    const startPasskeyRegistration = vi.fn().mockResolvedValue({
      challengeTxId: "reg-tx-err",
      optionsJson: JSON.stringify({ challenge: "abc" }),
    });
    const runPasskeyRegister = vi
      .fn()
      .mockRejectedValue(new Error("NotAllowedError: user cancelled"));
    const finishPasskeyRegistration = vi.fn();
    const onMutated = vi.fn();

    render(
      <PasskeysSection
        listPasskeys={listPasskeys}
        startPasskeyRegistration={startPasskeyRegistration}
        finishPasskeyRegistration={finishPasskeyRegistration}
        runPasskeyRegister={runPasskeyRegister}
        supportsWebAuthn={true}
        onMutated={onMutated}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-passkeys-empty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("perc-profile-passkey-add"));

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-passkeys-error")).toBeTruthy();
    });
    // formatApiError surfaces the ceremony error's own message to the user.
    expect(screen.getByTestId("perc-profile-passkeys-error").textContent).toContain(
      "user cancelled",
    );
    expect(screen.queryByTestId("perc-profile-passkeys-success")).toBeNull();
    expect(finishPasskeyRegistration).not.toHaveBeenCalled();
    expect(onMutated).not.toHaveBeenCalled();
    expect(screen.getByTestId("perc-profile-passkeys-empty")).toBeTruthy();
  });

  it("keeps the rename editor and draft when rename fails, and blocks blank labels", async () => {
    const listPasskeys = vi.fn().mockResolvedValue({
      passkeys: [
        {
          passkeyId: "pk-1",
          label: "YubiKey",
          aaguid: null,
          transports: ["usb"],
          backupEligible: false,
          backupState: false,
          createdAt: null,
          lastUsedAt: null,
        },
      ],
      canDeleteLastPasskey: true,
    });
    const renamePasskey = vi.fn().mockRejectedValue(new Error("server rejected"));

    render(
      <PasskeysSection
        listPasskeys={listPasskeys}
        renamePasskey={renamePasskey}
        supportsWebAuthn={true}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-passkey-rename-pk-1")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("perc-profile-passkey-rename-pk-1"));

    // Blank labels cannot be saved.
    fireEvent.change(screen.getByTestId("perc-profile-passkey-rename-input"), {
      target: { value: "   " },
    });
    expect(screen.getByTestId("perc-profile-passkey-rename-save")).toBeDisabled();

    fireEvent.change(screen.getByTestId("perc-profile-passkey-rename-input"), {
      target: { value: "New Name" },
    });
    fireEvent.click(screen.getByTestId("perc-profile-passkey-rename-save"));

    await waitFor(() => {
      expect(renamePasskey).toHaveBeenCalledWith("pk-1", "New Name");
      expect(screen.getByTestId("perc-profile-passkeys-error")).toBeTruthy();
      // Editor stays open with the draft preserved for retry/cancel.
      expect(screen.getByTestId("perc-profile-passkey-rename-input")).toBeTruthy();
    });
    expect(
      (
        screen.getByTestId(
          "perc-profile-passkey-rename-input",
        ) as HTMLInputElement
      ).value,
    ).toBe("New Name");
  });

  it("surfaces AAGUID, backup eligibility, and transports metadata per passkey (#9319)", async () => {
    const knownAaguid = "adce0002-0356-4696-b27c-304a822c693c";
    const listPasskeys = vi.fn().mockResolvedValue({
      passkeys: [
        {
          passkeyId: "pk-hardware",
          label: "YubiKey 5C",
          aaguid: knownAaguid,
          transports: ["usb", "nfc"],
          backupEligible: false,
          backupState: false,
          createdAt: "2026-11-19T12:00:00Z",
          lastUsedAt: null,
        },
        {
          passkeyId: "pk-platform",
          label: "Phone Passkey",
          aaguid: "00000000-0000-0000-0000-000000000000",
          transports: ["internal"],
          backupEligible: true,
          backupState: true,
          createdAt: "2026-11-20T12:00:00Z",
          lastUsedAt: "2026-12-01T09:30:00Z",
        },
      ],
      canDeleteLastPasskey: true,
    });

    render(
      <PasskeysSection
        listPasskeys={listPasskeys}
        supportsWebAuthn={true}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-profile-passkey-authenticator-pk-hardware"),
      ).toBeTruthy();
    });
    const hardwareMeta =
      screen.getByTestId("perc-profile-passkey-authenticator-pk-hardware")
        .textContent ?? "";
    // Full (untruncated) AAGUID so users can compare against the server allow/block lists.
    expect(hardwareMeta).toContain(knownAaguid);
    expect(hardwareMeta).toContain("Authenticator ID:");
    expect(hardwareMeta).toContain("Not backup eligible");
    expect(hardwareMeta).toContain("usb");

    const platformMeta =
      screen.getByTestId("perc-profile-passkey-authenticator-pk-platform")
        .textContent ?? "";
    // All-zero AAGUID identifies no authenticator model: show the not-reported hint.
    expect(platformMeta).toContain("Authenticator ID not reported");
    expect(platformMeta).not.toContain("00000000-0000");
    expect(platformMeta).toContain("Backup eligible");
    expect(platformMeta).toContain("internal");
  });

  it("surfaces the server AAGUID policy rejection when registration finish is denied (#9319)", async () => {
    const listPasskeys = vi.fn().mockResolvedValue({
      passkeys: [],
      canDeleteLastPasskey: true,
    });
    const startPasskeyRegistration = vi.fn().mockResolvedValue({
      challengeTxId: "reg-tx-policy",
      optionsJson: JSON.stringify({ challenge: "abc", attestation: "direct" }),
    });
    const runPasskeyRegister = vi.fn().mockResolvedValue(FAKE_REG_RESPONSE);
    const finishPasskeyRegistration = vi.fn().mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: {
        error: "BAD_REQUEST",
        message:
          "Passkey authenticator not permitted by policy: AAGUID adce0002-0356-4696-b27c-304a822c693c is blocked.",
      },
    });

    render(
      <PasskeysSection
        listPasskeys={listPasskeys}
        startPasskeyRegistration={startPasskeyRegistration}
        finishPasskeyRegistration={finishPasskeyRegistration}
        runPasskeyRegister={runPasskeyRegister}
        supportsWebAuthn={true}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-passkeys-empty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("perc-profile-passkey-add"));

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-passkeys-error")).toBeTruthy();
    });
    expect(screen.getByTestId("perc-profile-passkeys-error").textContent).toContain(
      "not permitted by policy",
    );
    expect(screen.queryByTestId("perc-profile-passkeys-success")).toBeNull();
  });
});
