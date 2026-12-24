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
import { ForgotPasswordPage } from "../../../main/ts/auth/ForgotPasswordPage";
import type { AuthBootstrap } from "../../../main/ts/auth/types";

function makeBootstrap(overrides: Partial<AuthBootstrap> = {}): AuthBootstrap {
  return {
    view: "forgot-password",
    token: "",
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

describe("ForgotPasswordPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("validates a blank identifier without calling fetch and clears the error on edit", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(<ForgotPasswordPage bootstrap={makeBootstrap()} />);

    expect(screen.getByTestId("perc-auth-forgot-password-title").textContent).toBe(
      "Forgot your password?",
    );
    fireEvent.click(screen.getByTestId("perc-auth-forgot-password-submit"));

    expect(
      screen.getByTestId("perc-auth-forgot-password-error").textContent,
    ).toBe("Enter your username or email address.");
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("perc-auth-forgot-password-identifier"), {
      target: { value: "   " },
    });
    expect(screen.queryByTestId("perc-auth-forgot-password-error")).toBeNull();

    fireEvent.click(screen.getByTestId("perc-auth-forgot-password-submit"));
    expect(
      screen.getByTestId("perc-auth-forgot-password-error").textContent,
    ).toBe("Enter your username or email address.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("disables inputs while submitting and posts the trimmed identifier with CSRF headers", async () => {
    const pending = deferred<ReturnType<typeof jsonResponse>>();
    const fetchMock = vi.fn(() => pending.promise);
    vi.stubGlobal("fetch", fetchMock);

    render(<ForgotPasswordPage bootstrap={makeBootstrap()} />);

    const input = screen.getByTestId(
      "perc-auth-forgot-password-identifier",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "  alice  " } });
    fireEvent.click(screen.getByTestId("perc-auth-forgot-password-submit"));

    const button = screen.getByTestId(
      "perc-auth-forgot-password-submit",
    ) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe("Sending…");
    expect(input.disabled).toBe(true);

    pending.resolve(
      jsonResponse(200, {
        accepted: true,
        message:
          "If an eligible account matches, reset instructions were sent.",
      }),
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-forgot-password-status").textContent,
      ).toBe("If an eligible account matches, reset instructions were sent.");
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/Rhythmyx/auth/forgot-password");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(init.headers["X-Perc-Auth-Csrf"]).toBe("auth-csrf-123");
    expect(init.headers.OWASP_CSRFTOKEN).toBe("owasp-456");
    expect(JSON.parse(init.body)).toEqual({ identifier: "alice" });
    expect(button.disabled).toBe(false);
    expect(button.textContent).toBe("Send reset instructions");
    expect(input.disabled).toBe(false);
    expect(screen.getByTestId("perc-auth-back-to-login").getAttribute("href")).toBe(
      "/Rhythmyx/login",
    );
  });

  it("shows server AuthClientError messages and falls back to the generic message for network failures", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(429, {
          accepted: false,
          message: "Too many requests. Please wait and try again later.",
        }),
      )
      .mockRejectedValueOnce(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);

    render(<ForgotPasswordPage bootstrap={makeBootstrap()} />);
    const input = screen.getByTestId("perc-auth-forgot-password-identifier");
    fireEvent.change(input, { target: { value: "alice" } });
    fireEvent.click(screen.getByTestId("perc-auth-forgot-password-submit"));

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-forgot-password-error").textContent,
      ).toBe("Too many requests. Please wait and try again later.");
    });
    expect(screen.queryByTestId("perc-auth-forgot-password-status")).toBeNull();

    fireEvent.click(screen.getByTestId("perc-auth-forgot-password-submit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-forgot-password-error").textContent,
      ).toBe("Unable to submit your request. Please try again later.");
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      (screen.getByTestId("perc-auth-forgot-password-submit") as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  it("clears a stale status message while a retry is in flight", async () => {
    const pending = deferred<ReturnType<typeof jsonResponse>>();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { accepted: true, message: "First acknowledgment" }),
      )
      .mockImplementationOnce(() => pending.promise);
    vi.stubGlobal("fetch", fetchMock);

    render(<ForgotPasswordPage bootstrap={makeBootstrap()} />);
    fireEvent.change(screen.getByTestId("perc-auth-forgot-password-identifier"), {
      target: { value: "alice" },
    });
    fireEvent.click(screen.getByTestId("perc-auth-forgot-password-submit"));

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-forgot-password-status").textContent,
      ).toBe("First acknowledgment");
    });

    fireEvent.click(screen.getByTestId("perc-auth-forgot-password-submit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("perc-auth-forgot-password-submit") as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    });
    expect(screen.queryByTestId("perc-auth-forgot-password-status")).toBeNull();

    pending.resolve(
      jsonResponse(200, { accepted: true, message: "Second acknowledgment" }),
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-forgot-password-status").textContent,
      ).toBe("Second acknowledgment");
    });
  });
});
