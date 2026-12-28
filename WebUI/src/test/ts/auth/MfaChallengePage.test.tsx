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
import type { AuthenticationResponseJSON } from "@simplewebauthn/browser";
import { MfaChallengePage } from "../../../main/ts/auth/MfaChallengePage";
import type {
  AuthBootstrap,
  MfaBootstrapState,
} from "../../../main/ts/auth/types";

function makeMfaState(
  overrides: Partial<MfaBootstrapState> = {},
): MfaBootstrapState {
  return {
    hasValidTx: true,
    txType: "CHALLENGE",
    totpAvailable: true,
    passkeyAvailable: false,
    recoveryCodeAvailable: true,
    ...overrides,
  };
}

function makeBootstrap(overrides: Partial<AuthBootstrap> = {}): AuthBootstrap {
  return {
    view: "mfa-challenge",
    token: "mfa-tx-1",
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

describe("MfaChallengePage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("shows the expired notice and a login link without fetching when the tx is invalid", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MfaChallengePage
        bootstrap={makeBootstrap({
          mfaState: makeMfaState({ hasValidTx: false }),
        })}
        supportsWebAuthn={false}
      />,
    );

    expect(
      screen.getByTestId("perc-auth-mfa-challenge-page").textContent,
    ).toContain("Two-step verification");
    expect(
      screen.getByTestId("perc-auth-mfa-expired").textContent,
    ).toBe(
      "Your verification session has expired or is invalid. Return to sign in to try again.",
    );
    expect(screen.queryByTestId("perc-auth-mfa-code-input")).toBeNull();
    expect(screen.queryByTestId("perc-auth-mfa-submit")).toBeNull();
    expect(screen.getByTestId("perc-auth-back-to-login").getAttribute("href")).toBe(
      "/Rhythmyx/login",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("submits a trimmed TOTP code with CSRF headers, disables controls while busy, and navigates on success", async () => {
    const pending = deferred<ReturnType<typeof jsonResponse>>();
    const fetchMock = vi.fn(() => pending.promise);
    vi.stubGlobal("fetch", fetchMock);
    const navigateSpy = vi.fn();

    render(
      <MfaChallengePage
        bootstrap={makeBootstrap()}
        onNavigate={navigateSpy}
        supportsWebAuthn={false}
      />,
    );

    const input = screen.getByTestId(
      "perc-auth-mfa-code-input",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "  123456  " } });
    fireEvent.click(screen.getByTestId("perc-auth-mfa-submit"));

    const submit = screen.getByTestId(
      "perc-auth-mfa-submit",
    ) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(submit.textContent).toBe("Verifying…");
    expect(input.disabled).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/Rhythmyx/auth/challenge/totp");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(init.headers["X-Perc-Auth-Csrf"]).toBe("auth-csrf-123");
    expect(init.headers.OWASP_CSRFTOKEN).toBe("owasp-456");
    expect(JSON.parse(init.body)).toEqual({
      code: "123456",
      rememberDevice: false,
    });

    pending.resolve(
      jsonResponse(200, {
        authenticated: true,
        redirectUrl: "/Rhythmyx/cm/app/spa.jsp?home=1",
        recoveryCodesRemaining: 9,
        message: "Verified",
      }),
    );

    await waitFor(() => {
      expect(navigateSpy).toHaveBeenCalledWith(
        "/Rhythmyx/cm/app/spa.jsp?home=1",
      );
    });
    expect(navigateSpy).toHaveBeenCalledTimes(1);
    expect(submit.disabled).toBe(false);
    expect(input.disabled).toBe(false);
  });

  it("shows the trust-device checkbox only when rememberDeviceDays > 0 and sends rememberDevice (#9320)", async () => {
    // Disabled (0 / absent): no checkbox rendered at all.
    const { unmount } = render(
      <MfaChallengePage
        bootstrap={makeBootstrap({
          mfaState: makeMfaState({ rememberDeviceDays: 0 }),
        })}
        supportsWebAuthn={false}
      />,
    );
    expect(screen.queryByTestId("perc-auth-mfa-trust-device")).toBeNull();
    unmount();

    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(200, {
        authenticated: true,
        redirectUrl: "/Rhythmyx/cm/app/spa.jsp",
        recoveryCodesRemaining: 9,
        message: "Verified",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const navigateSpy = vi.fn();

    render(
      <MfaChallengePage
        bootstrap={makeBootstrap({
          mfaState: makeMfaState({ rememberDeviceDays: 30 }),
        })}
        onNavigate={navigateSpy}
        supportsWebAuthn={false}
      />,
    );

    const checkbox = screen.getByTestId(
      "perc-auth-mfa-trust-device",
    ) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    expect(screen.getByTestId("perc-auth-mfa-challenge-page").textContent).toContain(
      "Trust this device for 30 days",
    );

    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);
    fireEvent.change(screen.getByTestId("perc-auth-mfa-code-input"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByTestId("perc-auth-mfa-submit"));

    await waitFor(() => {
      expect(navigateSpy).toHaveBeenCalled();
    });
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({
      code: "123456",
      rememberDevice: true,
    });
  });

  it("falls back to the default app URL for unsafe success redirects", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          authenticated: true,
          redirectUrl: "https://evil.example/phish",
          recoveryCodesRemaining: 10,
          message: "Verified",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          authenticated: true,
          redirectUrl: "//evil.example/phish",
          recoveryCodesRemaining: 10,
          message: "Verified",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const navigateSpy = vi.fn();

    render(
      <MfaChallengePage
        bootstrap={makeBootstrap()}
        onNavigate={navigateSpy}
        supportsWebAuthn={false}
      />,
    );

    fireEvent.change(screen.getByTestId("perc-auth-mfa-code-input"), {
      target: { value: "111111" },
    });
    fireEvent.click(screen.getByTestId("perc-auth-mfa-submit"));
    await waitFor(() => {
      expect(navigateSpy).toHaveBeenCalledWith("/Rhythmyx/cm/app/spa.jsp");
    });
    expect(navigateSpy).not.toHaveBeenCalledWith("https://evil.example/phish");

    navigateSpy.mockClear();
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "perc-auth-mfa-submit",
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
    });
    fireEvent.change(screen.getByTestId("perc-auth-mfa-code-input"), {
      target: { value: "222222" },
    });
    fireEvent.click(screen.getByTestId("perc-auth-mfa-submit"));
    await waitFor(() => {
      expect(navigateSpy).toHaveBeenCalledWith("/Rhythmyx/cm/app/spa.jsp");
    });
    expect(navigateSpy).not.toHaveBeenCalledWith("//evil.example/phish");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("requires a non-blank code before posting and clears the validation error on edit", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MfaChallengePage
        bootstrap={makeBootstrap()}
        supportsWebAuthn={false}
      />,
    );

    fireEvent.click(screen.getByTestId("perc-auth-mfa-submit"));
    expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
      "Enter a verification code.",
    );
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("perc-auth-mfa-code-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("perc-auth-mfa-submit"));
    expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
      "Enter a verification code.",
    );
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("perc-auth-mfa-code-input"), {
      target: { value: "9" },
    });
    expect(screen.queryByTestId("perc-auth-mfa-error")).toBeNull();
  });

  it("toggles between TOTP and recovery-code entry and clears the typed code each time", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MfaChallengePage
        bootstrap={makeBootstrap()}
        supportsWebAuthn={false}
      />,
    );

    const input = screen.getByTestId(
      "perc-auth-mfa-code-input",
    ) as HTMLInputElement;
    const toggle = screen.getByTestId("perc-auth-mfa-toggle-recovery");

    expect(screen.getByText("Verification code")).toBeTruthy();
    expect(toggle.textContent).toBe("Use a recovery code instead");
    expect(input.inputMode).toBe("numeric");
    expect(input.autocomplete).toBe("one-time-code");
    expect(input.placeholder).toBe("000000");
    expect(
      screen.getByText(
        "Enter the 6-digit code from your authenticator app to finish signing in.",
      ),
    ).toBeTruthy();

    fireEvent.change(input, { target: { value: "123456" } });
    fireEvent.click(toggle);

    expect(screen.getByText("Recovery code")).toBeTruthy();
    expect(toggle.textContent).toBe("Use an authenticator code instead");
    expect(input.value).toBe("");
    expect(input.inputMode).toBe("text");
    expect(input.autocomplete).toBe("off");
    expect(input.placeholder).toBe("XXXXX-XXXXX");
    expect(
      screen.getByText(
        "Enter one of your single-use recovery codes to finish signing in.",
      ),
    ).toBeTruthy();

    fireEvent.change(input, { target: { value: "ABCD1" } });
    fireEvent.click(toggle);

    expect(screen.getByText("Verification code")).toBeTruthy();
    expect(toggle.textContent).toBe("Use a recovery code instead");
    expect(input.value).toBe("");
    expect(input.placeholder).toBe("000000");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("submits a trimmed recovery code to the recovery-code endpoint and navigates on success", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonResponse(200, {
        authenticated: true,
        redirectUrl: "/Rhythmyx/cm/app/spa.jsp?from=recovery",
        recoveryCodesRemaining: 8,
        message: "Verified",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const navigateSpy = vi.fn();

    render(
      <MfaChallengePage
        bootstrap={makeBootstrap()}
        onNavigate={navigateSpy}
        supportsWebAuthn={false}
      />,
    );

    fireEvent.click(screen.getByTestId("perc-auth-mfa-toggle-recovery"));
    fireEvent.change(screen.getByTestId("perc-auth-mfa-code-input"), {
      target: { value: "  ABCD1-EFGH2  " },
    });
    fireEvent.click(screen.getByTestId("perc-auth-mfa-submit"));

    await waitFor(() => {
      expect(navigateSpy).toHaveBeenCalledWith(
        "/Rhythmyx/cm/app/spa.jsp?from=recovery",
      );
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/Rhythmyx/auth/challenge/recovery-code");
    expect(JSON.parse(init.body)).toEqual({
      code: "ABCD1-EFGH2",
      rememberDevice: false,
    });
  });

  it("defaults to recovery-code entry when TOTP is unavailable and recovery codes exist", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonResponse(200, {
        authenticated: true,
        redirectUrl: "/Rhythmyx/cm/app/spa.jsp",
        recoveryCodesRemaining: 7,
        message: "Verified",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const navigateSpy = vi.fn();

    render(
      <MfaChallengePage
        bootstrap={makeBootstrap({
          mfaState: makeMfaState({
            totpAvailable: false,
            recoveryCodeAvailable: true,
          }),
        })}
        onNavigate={navigateSpy}
        supportsWebAuthn={false}
      />,
    );

    expect(screen.getByText("Recovery code")).toBeTruthy();
    expect(
      screen.getByTestId("perc-auth-mfa-toggle-recovery").textContent,
    ).toBe("Use an authenticator code instead");

    fireEvent.change(screen.getByTestId("perc-auth-mfa-code-input"), {
      target: { value: "AAAA1-BBBB2" },
    });
    fireEvent.click(screen.getByTestId("perc-auth-mfa-submit"));

    await waitFor(() => {
      expect(navigateSpy).toHaveBeenCalledWith("/Rhythmyx/cm/app/spa.jsp");
    });
    expect(fetchMock.mock.calls[0][0]).toBe(
      "/Rhythmyx/auth/challenge/recovery-code",
    );
  });

  it("hides the recovery toggle when recovery codes are unavailable", () => {
    render(
      <MfaChallengePage
        bootstrap={makeBootstrap({
          mfaState: makeMfaState({ recoveryCodeAvailable: false }),
        })}
        supportsWebAuthn={false}
      />,
    );

    expect(screen.queryByTestId("perc-auth-mfa-toggle-recovery")).toBeNull();
    expect(screen.getByText("Verification code")).toBeTruthy();
  });

  it("surfaces the 423 lockout message, re-enables the form, and shows a retry's rejection message", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(423, {
          error: "MFA_LOCKED",
          message: "Too many attempts. Try again in 15 minutes.",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          authenticated: false,
          redirectUrl: "",
          recoveryCodesRemaining: 9,
          message: "Code rejected.",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const navigateSpy = vi.fn();

    render(
      <MfaChallengePage
        bootstrap={makeBootstrap()}
        onNavigate={navigateSpy}
        supportsWebAuthn={false}
      />,
    );

    fireEvent.change(screen.getByTestId("perc-auth-mfa-code-input"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByTestId("perc-auth-mfa-submit"));

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
        "Too many attempts. Try again in 15 minutes.",
      );
    });
    const submit = screen.getByTestId(
      "perc-auth-mfa-submit",
    ) as HTMLButtonElement;
    expect(submit.disabled).toBe(false);

    fireEvent.click(submit);
    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
        "Code rejected.",
      );
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it("shows the generic error for blank server messages and network failures", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          authenticated: false,
          redirectUrl: "",
          recoveryCodesRemaining: 10,
          message: "",
        }),
      )
      .mockRejectedValueOnce(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MfaChallengePage
        bootstrap={makeBootstrap()}
        supportsWebAuthn={false}
      />,
    );

    fireEvent.change(screen.getByTestId("perc-auth-mfa-code-input"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByTestId("perc-auth-mfa-submit"));

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
        "Verification failed. Check your code and try again.",
      );
    });
    const submit = screen.getByTestId(
      "perc-auth-mfa-submit",
    ) as HTMLButtonElement;
    await waitFor(() => {
      expect(submit.disabled).toBe(false);
    });

    fireEvent.click(submit);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(submit.disabled).toBe(false);
    });
    expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
      "Verification failed. Check your code and try again.",
    );
  });

  it("shows the passkey button only when a passkey is enrolled and WebAuthn is supported", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const unsupported = render(
      <MfaChallengePage
        bootstrap={makeBootstrap({
          mfaState: makeMfaState({ passkeyAvailable: true }),
        })}
        supportsWebAuthn={false}
      />,
    );
    expect(screen.queryByTestId("perc-auth-mfa-passkey-btn")).toBeNull();
    unsupported.unmount();

    const notEnrolled = render(
      <MfaChallengePage
        bootstrap={makeBootstrap({
          mfaState: makeMfaState({ passkeyAvailable: false }),
        })}
        supportsWebAuthn={true}
      />,
    );
    expect(screen.queryByTestId("perc-auth-mfa-passkey-btn")).toBeNull();
    notEnrolled.unmount();

    render(
      <MfaChallengePage
        bootstrap={makeBootstrap({
          mfaState: makeMfaState({ passkeyAvailable: true }),
        })}
        supportsWebAuthn={true}
      />,
    );
    expect(screen.getByTestId("perc-auth-mfa-passkey-btn").textContent).toBe(
      "Verify with passkey",
    );
    expect(screen.getByText("or enter a code below")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("runs the passkey challenge flow end to end and disables the form while busy", async () => {
    const fakeAssertion = {
      id: "cred-1",
      rawId: "cred-1",
      type: "public-key",
      response: {},
    } as unknown as AuthenticationResponseJSON;
    const optionsPending = deferred<ReturnType<typeof jsonResponse>>();
    const verifyPending = deferred<ReturnType<typeof jsonResponse>>();
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => optionsPending.promise)
      .mockImplementationOnce(() => verifyPending.promise);
    vi.stubGlobal("fetch", fetchMock);
    const runPasskeyAuth = vi.fn().mockResolvedValue(fakeAssertion);
    const navigateSpy = vi.fn();

    render(
      <MfaChallengePage
        bootstrap={makeBootstrap({
          mfaState: makeMfaState({ passkeyAvailable: true }),
        })}
        onNavigate={navigateSpy}
        runPasskeyAuth={runPasskeyAuth}
        supportsWebAuthn={true}
      />,
    );

    const passkeyBtn = screen.getByTestId(
      "perc-auth-mfa-passkey-btn",
    ) as HTMLButtonElement;
    const input = screen.getByTestId(
      "perc-auth-mfa-code-input",
    ) as HTMLInputElement;
    const submit = screen.getByTestId(
      "perc-auth-mfa-submit",
    ) as HTMLButtonElement;

    fireEvent.click(passkeyBtn);
    expect(passkeyBtn.disabled).toBe(true);
    expect(passkeyBtn.textContent).toBe("Waiting for passkey…");
    expect(input.disabled).toBe(true);
    expect(submit.disabled).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [optionsUrl, optionsInit] = fetchMock.mock.calls[0];
    expect(optionsUrl).toBe(
      "/Rhythmyx/auth/challenge/passkey/options",
    );
    expect(optionsInit.method).toBe("POST");
    expect(JSON.parse(optionsInit.body)).toEqual({});

    optionsPending.resolve(
      jsonResponse(200, {
        challengeTxId: "pk-tx-1",
        optionsJson: JSON.stringify({ challenge: "c1", rpId: "localhost" }),
      }),
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    expect(runPasskeyAuth).toHaveBeenCalledWith({
      challenge: "c1",
      rpId: "localhost",
    });
    const [verifyUrl, verifyInit] = fetchMock.mock.calls[1];
    expect(verifyUrl).toBe("/Rhythmyx/auth/challenge/passkey/verify");
    expect(JSON.parse(verifyInit.body)).toEqual({
      challengeTxId: "pk-tx-1",
      credentialJson: JSON.stringify(fakeAssertion),
      rememberDevice: false,
    });
    expect(passkeyBtn.disabled).toBe(true);
    expect(passkeyBtn.textContent).toBe("Waiting for passkey…");

    verifyPending.resolve(
      jsonResponse(200, {
        authenticated: true,
        redirectUrl: "/Rhythmyx/cm/app/spa.jsp?passkey=1",
        recoveryCodesRemaining: 10,
        message: "Verified",
      }),
    );

    await waitFor(() => {
      expect(navigateSpy).toHaveBeenCalledWith(
        "/Rhythmyx/cm/app/spa.jsp?passkey=1",
      );
    });
    await waitFor(() => {
      expect(passkeyBtn.disabled).toBe(false);
    });
    expect(passkeyBtn.textContent).toBe("Verify with passkey");
    expect(input.disabled).toBe(false);
    expect(submit.disabled).toBe(false);
  });

  it("shows the aborted-passkey message and surfaces AuthClientError lockout on the next attempt", async () => {
    const fakeAssertion = {
      id: "cred-1",
      rawId: "cred-1",
      type: "public-key",
      response: {},
    } as unknown as AuthenticationResponseJSON;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          challengeTxId: "pk-tx-1",
          optionsJson: "{}",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(423, {
          error: "MFA_LOCKED",
          message: "Too many passkey attempts. Locked.",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const runPasskeyAuth = vi
      .fn()
      .mockRejectedValueOnce(new Error("cancelled by user"))
      .mockResolvedValueOnce(fakeAssertion);

    render(
      <MfaChallengePage
        bootstrap={makeBootstrap({
          mfaState: makeMfaState({ passkeyAvailable: true }),
        })}
        runPasskeyAuth={runPasskeyAuth}
        supportsWebAuthn={true}
      />,
    );

    fireEvent.click(screen.getByTestId("perc-auth-mfa-passkey-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
        "Passkey verification was cancelled or failed. Try again or use a verification code.",
      );
    });
    const passkeyBtn = screen.getByTestId(
      "perc-auth-mfa-passkey-btn",
    ) as HTMLButtonElement;
    expect(passkeyBtn.disabled).toBe(false);

    fireEvent.click(passkeyBtn);
    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
        "Too many passkey attempts. Locked.",
      );
    });
    expect(passkeyBtn.disabled).toBe(false);
    expect(runPasskeyAuth).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows the generic and server messages when passkey verification is not authenticated", async () => {
    const fakeAssertion = {
      id: "cred-1",
      rawId: "cred-1",
      type: "public-key",
      response: {},
    } as unknown as AuthenticationResponseJSON;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          challengeTxId: "pk-a",
          optionsJson: JSON.stringify({ challenge: "c-a" }),
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          authenticated: false,
          redirectUrl: "/Rhythmyx/cm/app/spa.jsp",
          recoveryCodesRemaining: 10,
          message: "",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          challengeTxId: "pk-b",
          optionsJson: JSON.stringify({ challenge: "c-b" }),
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          authenticated: false,
          redirectUrl: "/Rhythmyx/cm/app/spa.jsp",
          recoveryCodesRemaining: 10,
          message: "Credential not recognized.",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const runPasskeyAuth = vi.fn().mockResolvedValue(fakeAssertion);
    const navigateSpy = vi.fn();

    render(
      <MfaChallengePage
        bootstrap={makeBootstrap({
          mfaState: makeMfaState({ passkeyAvailable: true }),
        })}
        onNavigate={navigateSpy}
        runPasskeyAuth={runPasskeyAuth}
        supportsWebAuthn={true}
      />,
    );

    fireEvent.click(screen.getByTestId("perc-auth-mfa-passkey-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
        "Verification failed. Check your code and try again.",
      );
    });
    const passkeyBtn = screen.getByTestId(
      "perc-auth-mfa-passkey-btn",
    ) as HTMLButtonElement;
    await waitFor(() => {
      expect(passkeyBtn.disabled).toBe(false);
    });

    fireEvent.click(passkeyBtn);
    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-mfa-error").textContent).toBe(
        "Credential not recognized.",
      );
    });
    expect(runPasskeyAuth).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it("cancels the sign-in session and navigates to the server login URL", async () => {
    const pending = deferred<ReturnType<typeof jsonResponse>>();
    const fetchMock = vi.fn(() => pending.promise);
    vi.stubGlobal("fetch", fetchMock);
    const navigateSpy = vi.fn();

    render(
      <MfaChallengePage
        bootstrap={makeBootstrap()}
        onNavigate={navigateSpy}
        supportsWebAuthn={false}
      />,
    );

    const cancel = screen.getByTestId(
      "perc-auth-mfa-cancel",
    ) as HTMLButtonElement;
    fireEvent.click(cancel);
    expect(cancel.disabled).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/Rhythmyx/auth/cancel");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({});

    pending.resolve(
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
      <MfaChallengePage
        bootstrap={makeBootstrap()}
        onNavigate={navigateSpy}
        supportsWebAuthn={false}
      />,
    );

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
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(navigateSpy).toHaveBeenCalledWith("/Rhythmyx/login");
    });
    expect(navigateSpy).not.toHaveBeenCalledWith("https://evil.example/login");
  });
});
