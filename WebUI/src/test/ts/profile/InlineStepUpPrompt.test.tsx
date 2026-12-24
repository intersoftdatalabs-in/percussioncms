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
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";
import { InlineStepUpPrompt } from "../../../main/ts/profile/InlineStepUpPrompt";
import { SessionRedirectError } from "../../../main/ts/api/client";
import type {
  MfaStepUpResponse,
  PasskeyOptionsResponse,
} from "../../../main/ts/api/auth";

function okStepUp(): MfaStepUpResponse {
  return {
    verified: true,
    expiresAtEpochMs: 1_900_000_000_000,
    message: "Verified",
  };
}

function passkeyOptions(): PasskeyOptionsResponse {
  return {
    challengeTxId: "pk-chal-1",
    optionsJson: JSON.stringify({ challenge: "c1", rpId: "localhost" }),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("InlineStepUpPrompt", () => {
  it("requires a non-blank code before calling verifyStepUp", () => {
    const verifyStepUp = vi.fn().mockResolvedValue(okStepUp());
    const onVerified = vi.fn();

    render(
      <InlineStepUpPrompt
        testIdPrefix="stepup"
        supportsWebAuthn={false}
        verifyStepUp={verifyStepUp}
        onVerified={onVerified}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByTestId("stepup").getAttribute("role")).toBe("region");
    expect(
      screen.getByTestId("stepup").getAttribute("aria-label"),
    ).toBe("Confirm your identity to continue");

    fireEvent.change(screen.getByTestId("stepup-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("stepup-submit"));

    expect(screen.getByTestId("stepup-error").textContent).toBe(
      "Enter a verification code.",
    );
    expect(verifyStepUp).not.toHaveBeenCalled();
    expect(onVerified).not.toHaveBeenCalled();
  });

  it("disables controls while verifying and calls onVerified on success", async () => {
    const pending = deferred<MfaStepUpResponse>();
    const verifyStepUp = vi.fn(() => pending.promise);
    const onVerified = vi.fn().mockResolvedValue(undefined);
    const onCancel = vi.fn();

    render(
      <InlineStepUpPrompt
        testIdPrefix="stepup"
        supportsWebAuthn={false}
        verifyStepUp={verifyStepUp}
        onVerified={onVerified}
        onCancel={onCancel}
      />,
    );

    const input = screen.getByTestId("stepup-input") as HTMLInputElement;
    const submit = screen.getByTestId("stepup-submit") as HTMLButtonElement;
    const cancel = screen.getByTestId("stepup-cancel") as HTMLButtonElement;
    const toggle = screen.getByTestId("stepup-toggle") as HTMLButtonElement;

    fireEvent.change(input, { target: { value: "  123456  " } });
    fireEvent.click(submit);

    expect(input.disabled).toBe(true);
    expect(submit.disabled).toBe(true);
    expect(cancel.disabled).toBe(true);
    expect(toggle.disabled).toBe(true);

    pending.resolve(okStepUp());

    await waitFor(() => {
      expect(onVerified).toHaveBeenCalledTimes(1);
    });
    expect(verifyStepUp).toHaveBeenCalledWith("123456", false);
    expect(screen.queryByTestId("stepup-error")).toBeNull();
    expect(input.disabled).toBe(false);
    expect(submit.disabled).toBe(false);
    expect(cancel.disabled).toBe(false);
    expect(toggle.disabled).toBe(false);
  });

  it("shows server unverified messages and the generic fallback", async () => {
    const verifyStepUp = vi
      .fn()
      .mockResolvedValueOnce({
        verified: false,
        expiresAtEpochMs: 0,
        message: "Code rejected.",
      })
      .mockResolvedValueOnce({
        verified: false,
        expiresAtEpochMs: 0,
        message: "",
      } satisfies MfaStepUpResponse);
    const onVerified = vi.fn();

    render(
      <InlineStepUpPrompt
        testIdPrefix="stepup"
        supportsWebAuthn={false}
        verifyStepUp={verifyStepUp}
        onVerified={onVerified}
        onCancel={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByTestId("stepup-input"), {
      target: { value: "111111" },
    });
    fireEvent.click(screen.getByTestId("stepup-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("stepup-error").textContent).toBe(
        "Code rejected.",
      );
    });

    fireEvent.click(screen.getByTestId("stepup-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("stepup-error").textContent).toBe(
        "Verification failed. Check your code and try again.",
      );
    });
    expect(onVerified).not.toHaveBeenCalled();
  });

  it("toggles between authenticator and recovery code modes and clears stale input", async () => {
    const verifyStepUp = vi.fn().mockResolvedValue(okStepUp());
    const onVerified = vi.fn();

    render(
      <InlineStepUpPrompt
        testIdPrefix="stepup"
        supportsWebAuthn={false}
        verifyStepUp={verifyStepUp}
        onVerified={onVerified}
        onCancel={vi.fn()}
      />,
    );

    expect(
      screen.getByText(
        "Enter a 6-digit code from your authenticator app before completing this security change.",
      ),
    ).toBeDefined();
    expect(screen.getByTestId("stepup-toggle").textContent).toBe(
      "Use a recovery code",
    );

    const input = screen.getByTestId("stepup-input") as HTMLInputElement;
    expect(input.getAttribute("inputmode")).toBe("numeric");
    expect(input.getAttribute("placeholder")).toBe("000000");

    fireEvent.change(input, { target: { value: "123456" } });
    fireEvent.click(screen.getByTestId("stepup-toggle"));

    expect(
      screen.getByText(
        "Enter one of your single-use recovery codes before completing this security change.",
      ),
    ).toBeDefined();
    expect(screen.getByTestId("stepup-toggle").textContent).toBe(
      "Use an authenticator code",
    );
    expect(input.value).toBe("");
    expect(input.getAttribute("inputmode")).toBe("text");
    expect(input.getAttribute("placeholder")).toBe("XXXXX-XXXXX");

    fireEvent.change(input, { target: { value: "ABCDE-FGHIJ" } });
    fireEvent.click(screen.getByTestId("stepup-submit"));

    await waitFor(() => {
      expect(onVerified).toHaveBeenCalledTimes(1);
    });
    expect(verifyStepUp).toHaveBeenCalledWith("ABCDE-FGHIJ", true);

    fireEvent.click(screen.getByTestId("stepup-toggle"));
    expect(screen.getByTestId("stepup-toggle").textContent).toBe(
      "Use a recovery code",
    );
  });

  it("surfaces API errors, stays silent on session redirects, and calls onCancel", async () => {
    const verifyStepUp = vi
      .fn()
      .mockRejectedValueOnce({
        status: 400,
        statusText: "Bad Request",
        body: { message: "Step-up window expired." },
      })
      .mockRejectedValueOnce(new Error("Network down"))
      .mockRejectedValueOnce(new SessionRedirectError());
    const onVerified = vi.fn();
    const onCancel = vi.fn();

    render(
      <InlineStepUpPrompt
        testIdPrefix="stepup"
        supportsWebAuthn={false}
        verifyStepUp={verifyStepUp}
        onVerified={onVerified}
        onCancel={onCancel}
      />,
    );

    fireEvent.change(screen.getByTestId("stepup-input"), {
      target: { value: "111111" },
    });
    fireEvent.click(screen.getByTestId("stepup-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("stepup-error").textContent).toBe(
        "Step-up window expired.",
      );
    });

    fireEvent.click(screen.getByTestId("stepup-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("stepup-error").textContent).toBe(
        "Network down",
      );
    });

    fireEvent.click(screen.getByTestId("stepup-submit"));
    await waitFor(() => {
      expect(onVerified).not.toHaveBeenCalled();
      expect(
        (screen.getByTestId("stepup-submit") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    expect(screen.queryByTestId("stepup-error")).toBeNull();

    fireEvent.click(screen.getByTestId("stepup-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(verifyStepUp).toHaveBeenCalledTimes(3);
  });

  it("only renders the passkey action when passkeyAvailable and WebAuthn support are both true", () => {
    const baseProps = {
      testIdPrefix: "stepup",
      verifyStepUp: vi.fn(),
      onVerified: vi.fn(),
      onCancel: vi.fn(),
    };

    const hidden = render(
      <InlineStepUpPrompt
        {...baseProps}
        passkeyAvailable={false}
        supportsWebAuthn={true}
      />,
    );
    expect(screen.queryByTestId("stepup-passkey")).toBeNull();
    hidden.unmount();

    const unsupported = render(
      <InlineStepUpPrompt
        {...baseProps}
        passkeyAvailable={true}
        supportsWebAuthn={false}
      />,
    );
    expect(screen.queryByTestId("stepup-passkey")).toBeNull();
    unsupported.unmount();

    render(
      <InlineStepUpPrompt
        {...baseProps}
        passkeyAvailable={true}
        supportsWebAuthn={true}
      />,
    );
    expect(screen.getByTestId("stepup-passkey").textContent).toBe(
      "Verify with passkey",
    );
  });

  it("runs the passkey step-up ceremony with parsed options and the credential assertion", async () => {
    const assertion = {
      id: "cred-1",
      rawId: "cred-1",
      type: "public-key",
      response: {},
    } as unknown as AuthenticationResponseJSON;
    const startPasskeyStepUp = vi.fn().mockResolvedValue(passkeyOptions());
    const runPasskeyAuth = vi.fn().mockResolvedValue(assertion);
    const verifyPasskeyStepUp = vi.fn().mockResolvedValue(okStepUp());
    const onVerified = vi.fn().mockResolvedValue(undefined);

    render(
      <InlineStepUpPrompt
        testIdPrefix="stepup"
        passkeyAvailable={true}
        supportsWebAuthn={true}
        startPasskeyStepUp={startPasskeyStepUp}
        runPasskeyAuth={runPasskeyAuth}
        verifyPasskeyStepUp={verifyPasskeyStepUp}
        onVerified={onVerified}
        onCancel={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("stepup-passkey"));

    await waitFor(() => {
      expect(onVerified).toHaveBeenCalledTimes(1);
    });

    const expectedOptions = {
      challenge: "c1",
      rpId: "localhost",
    } as PublicKeyCredentialRequestOptionsJSON;
    expect(runPasskeyAuth).toHaveBeenCalledWith(expectedOptions);
    expect(verifyPasskeyStepUp).toHaveBeenCalledWith(
      "pk-chal-1",
      JSON.stringify(assertion),
    );
    expect(startPasskeyStepUp).toHaveBeenCalledTimes(1);
  });

  it("reports passkey failures, unverified assertions, and suppresses session redirects", async () => {
    const onVerified = vi.fn();

    const startPasskeyStepUp = vi
      .fn()
      .mockRejectedValueOnce(new Error("No passkey available"))
      .mockResolvedValueOnce(passkeyOptions())
      .mockRejectedValueOnce(new SessionRedirectError());
    const verifyPasskeyStepUp = vi
      .fn()
      .mockResolvedValueOnce({
        verified: false,
        expiresAtEpochMs: 0,
        message: "Passkey rejected.",
      } satisfies MfaStepUpResponse);

    render(
      <InlineStepUpPrompt
        testIdPrefix="stepup"
        passkeyAvailable={true}
        supportsWebAuthn={true}
        startPasskeyStepUp={startPasskeyStepUp}
        runPasskeyAuth={vi.fn().mockResolvedValue({
          id: "cred-1",
          rawId: "cred-1",
          type: "public-key",
          response: {},
        } as unknown as AuthenticationResponseJSON)}
        verifyPasskeyStepUp={verifyPasskeyStepUp}
        onVerified={onVerified}
        onCancel={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("stepup-passkey"));
    await waitFor(() => {
      expect(screen.getByTestId("stepup-error").textContent).toBe(
        "No passkey available",
      );
    });

    fireEvent.click(screen.getByTestId("stepup-passkey"));
    await waitFor(() => {
      expect(verifyPasskeyStepUp).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("stepup-error").textContent).toBe(
        "Passkey rejected.",
      );
    });

    fireEvent.click(screen.getByTestId("stepup-passkey"));
    await waitFor(() => {
      expect(startPasskeyStepUp).toHaveBeenCalledTimes(3);
      expect(
        (screen.getByTestId("stepup-passkey") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    expect(startPasskeyStepUp).toHaveBeenCalledTimes(3);
    expect(screen.queryByTestId("stepup-error")).toBeNull();
    expect(onVerified).not.toHaveBeenCalled();
  });
});
