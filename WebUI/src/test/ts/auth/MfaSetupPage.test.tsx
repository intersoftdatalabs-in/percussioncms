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

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { RegistrationResponseJSON } from "@simplewebauthn/browser";
import { MfaSetupPage } from "../../../main/ts/auth/MfaSetupPage";
import * as recoveryCodeHelpers from "../../../main/ts/auth/recoveryCodeHelpers";
import type {
  AuthBootstrap,
  MfaBootstrapState,
  TotpSetupConfirmResponse,
  TotpSetupStartResponse,
} from "../../../main/ts/auth/types";

const SAMPLE_KEY = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";

function makeMfaState(
  overrides: Partial<MfaBootstrapState> = {},
): MfaBootstrapState {
  return {
    hasValidTx: true,
    txType: "ENROLL_ONLY",
    totpAvailable: false,
    passkeyAvailable: false,
    recoveryCodeAvailable: false,
    ...overrides,
  };
}

function makeBootstrap(overrides: Partial<AuthBootstrap> = {}): AuthBootstrap {
  return {
    view: "mfa-setup",
    token: "setup-tx-1",
    authCsrfToken: "auth-csrf-123",
    csrfTokenName: "OWASP_CSRFTOKEN",
    csrfTokenValue: "owasp-456",
    contextPath: "/Rhythmyx",
    locale: "en-us",
    textDir: "ltr",
    mfaState: makeMfaState(),
    ...overrides,
  };
}

function startPayload(
  overrides: Partial<TotpSetupStartResponse> = {},
): TotpSetupStartResponse {
  return {
    totpId: "totp-setup-1",
    otpauthUri: `otpauth://totp/Percussion:Admin?secret=${SAMPLE_KEY}`,
    manualSecret: SAMPLE_KEY,
    issuer: "Percussion CMS",
    accountName: "Admin",
    digits: 6,
    periodSeconds: 30,
    ...overrides,
  };
}

function confirmPayload(
  overrides: Partial<TotpSetupConfirmResponse> = {},
): TotpSetupConfirmResponse {
  return {
    enrolled: true,
    recoveryCodes: ["AAAA1-BBBB2", "CCCC3-DDDD4"],
    redirectUrl: "/Rhythmyx/cm/app/spa.jsp",
    message: "Enabled",
    ...overrides,
  };
}

function jsonResponse(status: number, payload: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(payload),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("MfaSetupPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("shows the expired notice and a login link without fetching when the setup tx is invalid", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MfaSetupPage
        bootstrap={makeBootstrap({
          mfaState: makeMfaState({ hasValidTx: false }),
        })}
        supportsWebAuthn={true}
      />,
    );

    expect(
      screen.getByTestId("perc-auth-mfa-setup-page").textContent,
    ).toContain("Set up two-step verification");
    expect(screen.getByTestId("perc-auth-mfa-expired").textContent).toBe(
      "Your setup session has expired or is invalid. Return to sign in to start again.",
    );
    expect(screen.queryByTestId("perc-auth-mfa-setup-mode-totp")).toBeNull();
    expect(screen.queryByTestId("perc-auth-mfa-setup-passkey-btn")).toBeNull();
    expect(screen.getByTestId("perc-auth-back-to-login").getAttribute("href")).toBe(
      "/Rhythmyx/login",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("starts TOTP enrollment automatically with a loading state, then renders the QR, manual key and confirm form", async () => {
    const pending = deferred<ReturnType<typeof jsonResponse>>();
    const fetchMock = vi.fn(() => pending.promise);
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MfaSetupPage
        bootstrap={makeBootstrap()}
        supportsWebAuthn={true}
      />,
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/Rhythmyx/auth/setup/totp/start");
    expect(init.method).toBe("POST");
    expect(init.headers["X-Perc-Auth-Csrf"]).toBe("auth-csrf-123");
    expect(init.headers.OWASP_CSRFTOKEN).toBe("owasp-456");
    expect(JSON.parse(init.body)).toEqual({ label: "Authenticator" });
    expect(screen.getByText("Preparing authenticator setup…")).toBeTruthy();
    expect(screen.queryByTestId("perc-auth-mfa-setup-retry")).toBeNull();

    pending.resolve(jsonResponse(200, startPayload()));

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-qr")).toBeTruthy();
    });
    expect(screen.getByTestId("perc-auth-mfa-manual-secret").textContent).toBe(
      SAMPLE_KEY,
    );
    expect(screen.queryByText("Preparing authenticator setup…")).toBeNull();
    expect(screen.queryByTestId("perc-auth-mfa-setup-retry")).toBeNull();
    expect(
      (
        screen.getByTestId(
          "perc-auth-mfa-setup-code",
        ) as HTMLInputElement
      ).placeholder,
    ).toBe("000000");
    expect(
      screen.getByTestId("perc-auth-mfa-setup-confirm").textContent,
    ).toBe("Verify and activate");
    expect(
      screen.getByRole("button", { name: "Copy setup key" }),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("surfaces the start error, shows Try again, and renders the QR after a successful retry", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(400, {
          error: "SETUP_UNAVAILABLE",
          message: "Enrollment unavailable.",
        }),
      )
      .mockResolvedValueOnce(jsonResponse(200, startPayload()));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MfaSetupPage
        bootstrap={makeBootstrap()}
        supportsWebAuthn={false}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
        "Enrollment unavailable.",
      );
    });
    expect(screen.getByTestId("perc-auth-mfa-setup-retry").textContent).toBe(
      "Try again",
    );
    expect(screen.queryByTestId("perc-auth-mfa-qr")).toBeNull();

    fireEvent.click(screen.getByTestId("perc-auth-mfa-setup-retry"));

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-qr")).toBeTruthy();
    });
    expect(screen.queryByTestId("perc-auth-mfa-error")).toBeNull();
    expect(screen.queryByTestId("perc-auth-mfa-setup-retry")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows the expired fallback when TOTP start fails with a non-client error", async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MfaSetupPage
        bootstrap={makeBootstrap()}
        supportsWebAuthn={false}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
        "Your setup session has expired or is invalid. Return to sign in to start again.",
      );
    });
    expect(screen.getByTestId("perc-auth-mfa-setup-retry")).toBeTruthy();
  });

  it("validates the trimmed TOTP code, disables the form while confirming, and shows recovery codes on success", async () => {
    const confirmPending = deferred<ReturnType<typeof jsonResponse>>();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, startPayload()))
      .mockImplementationOnce(() => confirmPending.promise);
    vi.stubGlobal("fetch", fetchMock);
    const navigateSpy = vi.fn();

    render(
      <MfaSetupPage
        bootstrap={makeBootstrap()}
        onNavigate={navigateSpy}
        supportsWebAuthn={false}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-qr")).toBeTruthy();
    });

    const codeInput = screen.getByTestId(
      "perc-auth-mfa-setup-code",
    ) as HTMLInputElement;
    const confirm = screen.getByTestId(
      "perc-auth-mfa-setup-confirm",
    ) as HTMLButtonElement;

    fireEvent.click(confirm);
    expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
      "Enter a verification code.",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.change(codeInput, { target: { value: "   " } });
    expect(screen.queryByTestId("perc-auth-mfa-error")).toBeNull();
    fireEvent.click(confirm);
    expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
      "Enter a verification code.",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.change(codeInput, { target: { value: "  654321  " } });
    expect(screen.queryByTestId("perc-auth-mfa-error")).toBeNull();
    fireEvent.click(confirm);

    expect(confirm.disabled).toBe(true);
    expect(confirm.textContent).toBe("Activating…");
    expect(codeInput.disabled).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe("/Rhythmyx/auth/setup/totp/confirm");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({
      totpId: "totp-setup-1",
      code: "654321",
    });

    confirmPending.resolve(jsonResponse(200, confirmPayload()));

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-mfa-recovery-codes"),
      ).toBeTruthy();
    }, { timeout: 10000 });
    expect(screen.getByText("Save your recovery codes")).toBeTruthy();
    const list = screen.getByTestId("perc-auth-mfa-recovery-codes");
    expect(
      Array.from(list.querySelectorAll("li")).map((item) => item.textContent),
    ).toEqual(["AAAA1-BBBB2", "CCCC3-DDDD4"]);
    expect(screen.queryByTestId("perc-auth-mfa-setup-confirm")).toBeNull();
    expect(screen.getByText("Copy recovery codes")).toBeTruthy();
    expect(screen.getByText("Download (.txt)")).toBeTruthy();

    fireEvent.click(screen.getByTestId("perc-auth-mfa-continue"));
    expect(navigateSpy).toHaveBeenCalledWith(
      "/Rhythmyx/cm/app/spa.jsp",
    );
  });

  it("surfaces rejected TOTP confirmations, blank server messages, and network failures while staying retryable", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, startPayload()))
      .mockResolvedValueOnce(
        jsonResponse(400, {
          error: "INVALID_CODE",
          message: "Code did not match.",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          enrolled: false,
          recoveryCodes: [],
          redirectUrl: "",
          message: "Code expired.",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          enrolled: false,
          recoveryCodes: [],
          redirectUrl: "",
          message: "",
        }),
      )
      .mockRejectedValueOnce(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MfaSetupPage
        bootstrap={makeBootstrap()}
        supportsWebAuthn={false}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-qr")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("perc-auth-mfa-setup-code"), {
      target: { value: "111111" },
    });
    const confirm = () =>
      screen.getByTestId(
        "perc-auth-mfa-setup-confirm",
      ) as HTMLButtonElement;

    fireEvent.click(confirm());
    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
        "Code did not match.",
      );
    });
    await waitFor(() => {
      expect(confirm().disabled).toBe(false);
    });

    fireEvent.click(confirm());
    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
        "Code expired.",
      );
    });
    await waitFor(() => {
      expect(confirm().disabled).toBe(false);
    });

    fireEvent.click(confirm());
    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
        "Verification failed. Check your code and try again.",
      );
    });
    await waitFor(() => {
      expect(confirm().disabled).toBe(false);
    });

    fireEvent.click(confirm());
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(5);
    });
    await waitFor(() => {
      expect(confirm().disabled).toBe(false);
    });
    expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
      "Verification failed. Check your code and try again.",
    );
  });

  it("copies the manual setup key and shows Copied only when the clipboard succeeds", async () => {
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(jsonResponse(200, startPayload())),
    );

    render(
      <MfaSetupPage
        bootstrap={makeBootstrap()}
        supportsWebAuthn={false}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-qr")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: "Copy setup key" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
    });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(SAMPLE_KEY);
  });

  it("keeps the manual key copy label unchanged when the clipboard rejects", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(jsonResponse(200, startPayload())),
    );

    render(
      <MfaSetupPage
        bootstrap={makeBootstrap()}
        supportsWebAuthn={false}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-qr")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: "Copy setup key" }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(writeText).toHaveBeenCalledWith(SAMPLE_KEY);
    expect(
      screen.getByRole("button", { name: "Copy setup key" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Copied" })).toBeNull();
  });

  it("copies the newline-joined recovery codes and downloads the confirmation list", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const downloadSpy = vi
      .spyOn(recoveryCodeHelpers, "downloadRecoveryCodesTxt")
      .mockImplementation(() => undefined);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, startPayload()))
      .mockResolvedValueOnce(jsonResponse(200, confirmPayload()));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MfaSetupPage
        bootstrap={makeBootstrap()}
        supportsWebAuthn={false}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-qr")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("perc-auth-mfa-setup-code"), {
      target: { value: "654321" },
    });
    fireEvent.click(screen.getByTestId("perc-auth-mfa-setup-confirm"));

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-mfa-recovery-codes"),
      ).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("perc-auth-mfa-copy-codes"));
    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-mfa-copy-codes").textContent,
      ).toBe("Copied");
    });
    expect(writeText).toHaveBeenCalledWith("AAAA1-BBBB2\nCCCC3-DDDD4");

    fireEvent.click(screen.getByTestId("perc-auth-mfa-download-codes"));
    expect(downloadSpy).toHaveBeenCalledTimes(1);
    expect(downloadSpy).toHaveBeenCalledWith([
      "AAAA1-BBBB2",
      "CCCC3-DDDD4",
    ]);
  });

  it("keeps the recovery-codes copy label unchanged when the clipboard rejects", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, startPayload()))
      .mockResolvedValueOnce(jsonResponse(200, confirmPayload()));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MfaSetupPage
        bootstrap={makeBootstrap()}
        supportsWebAuthn={false}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-qr")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("perc-auth-mfa-setup-code"), {
      target: { value: "654321" },
    });
    fireEvent.click(screen.getByTestId("perc-auth-mfa-setup-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-mfa-recovery-codes"),
      ).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("perc-auth-mfa-copy-codes"));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(
      screen.getByTestId("perc-auth-mfa-copy-codes").textContent,
    ).toBe("Copy recovery codes");
  });

  it("falls back to the default app URL when the recovery continue redirect is unsafe", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, startPayload()))
      .mockResolvedValueOnce(
        jsonResponse(
          200,
          confirmPayload({ redirectUrl: "https://evil.example/phish" }),
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    const navigateSpy = vi.fn();

    render(
      <MfaSetupPage
        bootstrap={makeBootstrap()}
        onNavigate={navigateSpy}
        supportsWebAuthn={false}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-qr")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("perc-auth-mfa-setup-code"), {
      target: { value: "654321" },
    });
    fireEvent.click(screen.getByTestId("perc-auth-mfa-setup-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-mfa-recovery-codes"),
      ).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("perc-auth-mfa-continue"));
    expect(navigateSpy).toHaveBeenCalledWith("/Rhythmyx/cm/app/spa.jsp");
    expect(navigateSpy).not.toHaveBeenCalledWith("https://evil.example/phish");
  });

  it("switches between authenticator and passkey modes without restarting TOTP setup", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, startPayload()));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MfaSetupPage
        bootstrap={makeBootstrap()}
        supportsWebAuthn={true}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-qr")).toBeTruthy();
    });
    const totpTab = screen.getByTestId("perc-auth-mfa-setup-mode-totp");
    const passkeyTab = screen.getByTestId("perc-auth-mfa-setup-mode-passkey");
    expect(totpTab.textContent).toBe("Authenticator app");
    expect(passkeyTab.textContent).toBe("Passkey");
    expect(totpTab.getAttribute("aria-selected")).toBe("true");
    expect(passkeyTab.getAttribute("aria-selected")).toBe("false");

    fireEvent.click(passkeyTab);
    expect(passkeyTab.getAttribute("aria-selected")).toBe("true");
    expect(totpTab.getAttribute("aria-selected")).toBe("false");
    expect(screen.queryByTestId("perc-auth-mfa-qr")).toBeNull();
    expect(screen.getByTestId("perc-auth-mfa-setup-passkey-label")).toBeTruthy();
    expect(screen.getByTestId("perc-auth-mfa-setup-passkey-label").getAttribute("placeholder")).toBe(
      "e.g. Work Laptop or YubiKey",
    );
    expect(
      screen.getByText(
        "Create a passkey saved on this device or your security key for faster, phishing-resistant verification.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByTestId("perc-auth-mfa-setup-passkey-btn").textContent,
    ).toBe("Register passkey");

    fireEvent.click(totpTab);
    expect(screen.getByTestId("perc-auth-mfa-qr")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("hides passkey mode controls when WebAuthn is unsupported", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, startPayload()));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MfaSetupPage
        bootstrap={makeBootstrap()}
        supportsWebAuthn={false}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-qr")).toBeTruthy();
    });
    expect(screen.queryByTestId("perc-auth-mfa-setup-mode-totp")).toBeNull();
    expect(screen.queryByTestId("perc-auth-mfa-setup-mode-passkey")).toBeNull();
    expect(screen.queryByTestId("perc-auth-mfa-setup-passkey-btn")).toBeNull();
  });

  it("registers a passkey with a trimmed label, disables the form while busy, and shows recovery codes on success", async () => {
    const fakeRegistration = {
      id: "cred-2",
      rawId: "cred-2",
      type: "public-key",
      response: {},
    } as unknown as RegistrationResponseJSON;
    const passkeyStartPending = deferred<ReturnType<typeof jsonResponse>>();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, startPayload()))
      .mockImplementationOnce(() => passkeyStartPending.promise)
      .mockResolvedValueOnce(
        jsonResponse(
          200,
          confirmPayload({ recoveryCodes: ["PK111-PK222"] }),
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    const runPasskeyRegister = vi.fn().mockResolvedValue(fakeRegistration);
    const navigateSpy = vi.fn();

    render(
      <MfaSetupPage
        bootstrap={makeBootstrap()}
        onNavigate={navigateSpy}
        runPasskeyRegister={runPasskeyRegister}
        supportsWebAuthn={true}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-qr")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("perc-auth-mfa-setup-mode-passkey"));
    const label = screen.getByTestId(
      "perc-auth-mfa-setup-passkey-label",
    ) as HTMLInputElement;
    fireEvent.change(label, { target: { value: "  Work Laptop  " } });
    const registerBtn = screen.getByTestId(
      "perc-auth-mfa-setup-passkey-btn",
    ) as HTMLButtonElement;

    fireEvent.click(registerBtn);
    expect(registerBtn.disabled).toBe(true);
    expect(registerBtn.textContent).toBe("Follow your browser prompt…");
    expect(label.disabled).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [startUrl, startInit] = fetchMock.mock.calls[1];
    expect(startUrl).toBe("/Rhythmyx/auth/setup/passkey/start");
    expect(startInit.method).toBe("POST");
    expect(startInit.headers["X-Perc-Auth-Csrf"]).toBe("auth-csrf-123");
    expect(JSON.parse(startInit.body)).toEqual({ label: "Work Laptop" });

    passkeyStartPending.resolve(
      jsonResponse(200, {
        challengeTxId: "pk-reg-1",
        optionsJson: JSON.stringify({
          challenge: "r1",
          rp: { id: "localhost", name: "CMS" },
        }),
      }),
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
    expect(runPasskeyRegister).toHaveBeenCalledWith({
      challenge: "r1",
      rp: { id: "localhost", name: "CMS" },
    });
    const [finishUrl, finishInit] = fetchMock.mock.calls[2];
    expect(finishUrl).toBe("/Rhythmyx/auth/setup/passkey/finish");
    expect(JSON.parse(finishInit.body)).toEqual({
      challengeTxId: "pk-reg-1",
      label: "Work Laptop",
      credentialJson: JSON.stringify(fakeRegistration),
    });

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-mfa-recovery-codes").textContent,
      ).toContain("PK111-PK222");
    });
    fireEvent.click(screen.getByTestId("perc-auth-mfa-continue"));
    expect(navigateSpy).toHaveBeenCalledWith("/Rhythmyx/cm/app/spa.jsp");
  });

  it("sends an empty passkey label when the optional name is left blank", async () => {
    const fakeRegistration = {
      id: "cred-3",
      rawId: "cred-3",
      type: "public-key",
      response: {},
    } as unknown as RegistrationResponseJSON;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, startPayload()))
      .mockResolvedValueOnce(
        jsonResponse(200, {
          challengeTxId: "pk-reg-blank",
          optionsJson: "{}",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          200,
          confirmPayload({ recoveryCodes: ["PK333-PK444"] }),
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    const runPasskeyRegister = vi.fn().mockResolvedValue(fakeRegistration);

    render(
      <MfaSetupPage
        bootstrap={makeBootstrap()}
        runPasskeyRegister={runPasskeyRegister}
        supportsWebAuthn={true}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-qr")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("perc-auth-mfa-setup-mode-passkey"));
    fireEvent.change(
      screen.getByTestId("perc-auth-mfa-setup-passkey-label"),
      { target: { value: "   " } },
    );
    fireEvent.click(screen.getByTestId("perc-auth-mfa-setup-passkey-btn"));

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-mfa-recovery-codes").textContent,
      ).toContain("PK333-PK444");
    });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      label: "",
    });
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({
      challengeTxId: "pk-reg-blank",
      label: "",
      credentialJson: JSON.stringify(fakeRegistration),
    });
  });

  it("handles aborted, locked, rejected, and blank-message passkey registration responses", async () => {
    const fakeRegistration = {
      id: "cred-4",
      rawId: "cred-4",
      type: "public-key",
      response: {},
    } as unknown as RegistrationResponseJSON;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, startPayload()))
      .mockResolvedValueOnce(
        jsonResponse(200, {
          challengeTxId: "pk-e1",
          optionsJson: "{}",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(423, {
          error: "MFA_LOCKED",
          message: "Too many attempts. Locked.",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          challengeTxId: "pk-e2",
          optionsJson: "{}",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          enrolled: false,
          recoveryCodes: [],
          redirectUrl: "",
          message: "Passkey not accepted.",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          challengeTxId: "pk-e3",
          optionsJson: "{}",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          enrolled: false,
          recoveryCodes: [],
          redirectUrl: "",
          message: "",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const runPasskeyRegister = vi
      .fn()
      .mockRejectedValueOnce(new Error("user cancelled"))
      .mockResolvedValueOnce(fakeRegistration)
      .mockResolvedValueOnce(fakeRegistration);

    render(
      <MfaSetupPage
        bootstrap={makeBootstrap()}
        runPasskeyRegister={runPasskeyRegister}
        supportsWebAuthn={true}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-qr")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("perc-auth-mfa-setup-mode-passkey"));
    const registerBtn = () =>
      screen.getByTestId(
        "perc-auth-mfa-setup-passkey-btn",
      ) as HTMLButtonElement;

    fireEvent.click(registerBtn());
    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
        "Passkey verification was cancelled or failed. Try again or use a verification code.",
      );
    });
    await waitFor(() => {
      expect(registerBtn().disabled).toBe(false);
    });

    fireEvent.click(registerBtn());
    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
        "Too many attempts. Locked.",
      );
    });
    await waitFor(() => {
      expect(registerBtn().disabled).toBe(false);
    });
    expect(runPasskeyRegister).toHaveBeenCalledTimes(1);

    fireEvent.click(registerBtn());
    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
        "Passkey not accepted.",
      );
    });
    await waitFor(() => {
      expect(registerBtn().disabled).toBe(false);
    });

    fireEvent.click(registerBtn());
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(7);
    });
    await waitFor(() => {
      expect(registerBtn().disabled).toBe(false);
    });
    expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
      "Verification failed. Check your code and try again.",
    );
    expect(runPasskeyRegister).toHaveBeenCalledTimes(3);
  });

  it("cancels setup and navigates to the server login URL", async () => {
    const cancelPending = deferred<ReturnType<typeof jsonResponse>>();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, startPayload()))
      .mockImplementationOnce(() => cancelPending.promise);
    vi.stubGlobal("fetch", fetchMock);
    const navigateSpy = vi.fn();

    render(
      <MfaSetupPage
        bootstrap={makeBootstrap()}
        onNavigate={navigateSpy}
        supportsWebAuthn={false}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-qr")).toBeTruthy();
    });
    const cancel = screen.getByTestId(
      "perc-auth-mfa-cancel",
    ) as HTMLButtonElement;
    fireEvent.click(cancel);

    expect(cancel.disabled).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe("/Rhythmyx/auth/cancel");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({});

    cancelPending.resolve(
      jsonResponse(200, {
        cancelled: true,
        loginUrl: "/Rhythmyx/login?cancelled=1",
      }),
    );

    await waitFor(() => {
      expect(navigateSpy).toHaveBeenCalledWith(
        "/Rhythmyx/login?cancelled=1",
      );
    });
    expect(cancel.disabled).toBe(false);
  });

  it("falls back to the login URL when cancel fails or returns an unsafe loginUrl", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, startPayload()))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(
        jsonResponse(200, {
          cancelled: true,
          loginUrl: "https://evil.example/login",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const navigateSpy = vi.fn();

    render(
      <MfaSetupPage
        bootstrap={makeBootstrap()}
        onNavigate={navigateSpy}
        supportsWebAuthn={false}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-qr")).toBeTruthy();
    });
    const cancel = screen.getByTestId(
      "perc-auth-mfa-cancel",
    ) as HTMLButtonElement;

    fireEvent.click(cancel);
    await waitFor(() => {
      expect(navigateSpy).toHaveBeenCalledWith("/Rhythmyx/login");
    });
    await waitFor(() => {
      expect(cancel.disabled).toBe(false);
    });

    navigateSpy.mockClear();
    fireEvent.click(cancel);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
    await waitFor(() => {
      expect(navigateSpy).toHaveBeenCalledWith("/Rhythmyx/login");
    });
    expect(navigateSpy).not.toHaveBeenCalledWith("https://evil.example/login");
  });
});
