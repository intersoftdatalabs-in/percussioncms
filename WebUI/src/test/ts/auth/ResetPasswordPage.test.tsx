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
import { ResetPasswordPage } from "../../../main/ts/auth/ResetPasswordPage";
import type { AuthBootstrap } from "../../../main/ts/auth/types";

function makeBootstrap(overrides: Partial<AuthBootstrap> = {}): AuthBootstrap {
  return {
    view: "reset-password",
    token: "reset-tok-123",
    authCsrfToken: "auth-csrf-123",
    csrfTokenName: "OWASP_CSRFTOKEN",
    csrfTokenValue: "owasp-456",
    contextPath: "/Rhythmyx",
    locale: "en-us",
    textDir: "ltr",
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
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("ResetPasswordPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("shows the missing-token alert and no form when the reset token is blank", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(<ResetPasswordPage bootstrap={makeBootstrap({ token: "  " })} />);

    expect(screen.getByTestId("perc-auth-reset-password-title").textContent).toBe(
      "Reset your password",
    );
    expect(
      screen.getByTestId("perc-auth-reset-password-missing-token").textContent,
    ).toContain("No password reset token");
    expect(screen.queryByTestId("perc-auth-reset-password-submit")).toBeNull();
    expect(screen.getByTestId("perc-auth-back-to-login").getAttribute("href")).toBe(
      "/Rhythmyx/login",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("validates required, length, and mismatch rules before calling fetch", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ResetPasswordPage
        bootstrap={makeBootstrap({ passwordMinLength: 16, passwordMaxLength: 20 })}
      />,
    );

    expect(screen.getByText("Use 16 to 20 characters.")).toBeDefined();

    const newInput = screen.getByTestId(
      "perc-auth-reset-password-new",
    ) as HTMLInputElement;
    const confirmInput = screen.getByTestId(
      "perc-auth-reset-password-confirm",
    ) as HTMLInputElement;
    const submit = screen.getByTestId("perc-auth-reset-password-submit");

    fireEvent.click(submit);
    expect(screen.getByTestId("perc-auth-reset-password-error").textContent).toBe(
      "Enter a new password.",
    );

    fireEvent.change(newInput, { target: { value: "   " } });
    expect(screen.queryByTestId("perc-auth-reset-password-error")).toBeNull();
    fireEvent.click(submit);
    expect(screen.getByTestId("perc-auth-reset-password-error").textContent).toBe(
      "Enter a new password.",
    );

    fireEvent.change(newInput, { target: { value: "TooShort1!" } });
    fireEvent.change(confirmInput, { target: { value: "TooShort1!" } });
    fireEvent.click(submit);
    expect(screen.getByTestId("perc-auth-reset-password-error").textContent).toBe(
      "Password must be at least 16 characters long.",
    );

    const tooLong = "A".repeat(21);
    fireEvent.change(newInput, { target: { value: tooLong } });
    fireEvent.change(confirmInput, { target: { value: tooLong } });
    fireEvent.click(submit);
    expect(screen.getByTestId("perc-auth-reset-password-error").textContent).toBe(
      "Password must be at most 20 characters long.",
    );

    fireEvent.change(newInput, { target: { value: "StrongPassword16" } });
    fireEvent.change(confirmInput, { target: { value: "StrongPassword17" } });
    fireEvent.click(submit);
    expect(screen.getByTestId("perc-auth-reset-password-error").textContent).toBe(
      "Passwords do not match.",
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("clamps passwordMinLength below 8 and displays the effective bounds hint", () => {
    render(
      <ResetPasswordPage
        bootstrap={makeBootstrap({ passwordMinLength: 4, passwordMaxLength: 150 })}
      />,
    );

    expect(screen.getByText("Use 8 to 150 characters.")).toBeDefined();

    fireEvent.change(screen.getByTestId("perc-auth-reset-password-new"), {
      target: { value: "short1!" },
    });
    fireEvent.change(screen.getByTestId("perc-auth-reset-password-confirm"), {
      target: { value: "short1!" },
    });
    fireEvent.click(screen.getByTestId("perc-auth-reset-password-submit"));
    expect(screen.getByTestId("perc-auth-reset-password-error").textContent).toBe(
      "Password must be at least 8 characters long.",
    );
  });

  it("disables the inputs while submitting and posts the token and new password", async () => {
    const pending = deferred<ReturnType<typeof jsonResponse>>();
    const fetchMock = vi.fn(() => pending.promise);
    vi.stubGlobal("fetch", fetchMock);

    render(<ResetPasswordPage bootstrap={makeBootstrap()} />);

    const newInput = screen.getByTestId(
      "perc-auth-reset-password-new",
    ) as HTMLInputElement;
    const confirmInput = screen.getByTestId(
      "perc-auth-reset-password-confirm",
    ) as HTMLInputElement;
    const button = screen.getByTestId(
      "perc-auth-reset-password-submit",
    ) as HTMLButtonElement;

    expect(screen.getByText("Use 12 to 150 characters.")).toBeDefined();

    fireEvent.change(newInput, { target: { value: "StrongNewPassword12!" } });
    fireEvent.change(confirmInput, { target: { value: "StrongNewPassword12!" } });
    fireEvent.click(button);

    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe("Resetting password…");
    expect(newInput.disabled).toBe(true);
    expect(confirmInput.disabled).toBe(true);

    pending.resolve(
      jsonResponse(200, {
        reset: true,
        status: "RESET",
        message: "Password updated and active sessions signed out.",
      }),
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-reset-password-success").textContent,
      ).toBe("Password updated and active sessions signed out.");
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/Rhythmyx/auth/reset-password");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(init.headers["X-Perc-Auth-Csrf"]).toBe("auth-csrf-123");
    expect(init.headers.OWASP_CSRFTOKEN).toBe("owasp-456");
    expect(JSON.parse(init.body)).toEqual({
      token: "reset-tok-123",
      newPassword: "StrongNewPassword12!",
    });
    expect(screen.queryByTestId("perc-auth-reset-password-submit")).toBeNull();
  });

  it("shows reset=false server messages and the generic fallback when message is blank", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          reset: false,
          status: "INVALID_OR_EXPIRED",
          message: "This reset link has already been used.",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          reset: false,
          status: "INVALID_OR_EXPIRED",
          message: "",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const first = render(<ResetPasswordPage bootstrap={makeBootstrap()} />);
    fireEvent.change(screen.getByTestId("perc-auth-reset-password-new"), {
      target: { value: "StrongNewPassword12!" },
    });
    fireEvent.change(screen.getByTestId("perc-auth-reset-password-confirm"), {
      target: { value: "StrongNewPassword12!" },
    });
    fireEvent.click(screen.getByTestId("perc-auth-reset-password-submit"));

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-reset-password-error").textContent,
      ).toBe("This reset link has already been used.");
    });
    expect(screen.queryByTestId("perc-auth-reset-password-success")).toBeNull();
    first.unmount();

    render(<ResetPasswordPage bootstrap={makeBootstrap()} />);
    fireEvent.change(screen.getByTestId("perc-auth-reset-password-new"), {
      target: { value: "StrongNewPassword12!" },
    });
    fireEvent.change(screen.getByTestId("perc-auth-reset-password-confirm"), {
      target: { value: "StrongNewPassword12!" },
    });
    fireEvent.click(screen.getByTestId("perc-auth-reset-password-submit"));

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-reset-password-error").textContent,
      ).toBe(
        "Unable to reset your password. Request a new link and try again.",
      );
    });
  });

  it("surfaces AuthClientError and network failures, then re-enables the form", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(400, {
          error: "WEAK_PASSWORD",
          message: "Password does not meet policy.",
        }),
      )
      .mockRejectedValueOnce(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);

    render(<ResetPasswordPage bootstrap={makeBootstrap()} />);
    const fillAndSubmit = () => {
      fireEvent.change(screen.getByTestId("perc-auth-reset-password-new"), {
        target: { value: "StrongNewPassword12!" },
      });
      fireEvent.change(screen.getByTestId("perc-auth-reset-password-confirm"), {
        target: { value: "StrongNewPassword12!" },
      });
      fireEvent.click(screen.getByTestId("perc-auth-reset-password-submit"));
    };

    fillAndSubmit();
    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-reset-password-error").textContent,
      ).toBe("Password does not meet policy.");
    });
    expect(
      (screen.getByTestId("perc-auth-reset-password-submit") as HTMLButtonElement)
        .disabled,
    ).toBe(false);

    fillAndSubmit();
    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-reset-password-error").textContent,
      ).toBe(
        "Unable to reset your password. Request a new link and try again.",
      );
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
