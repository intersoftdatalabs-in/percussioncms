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
import { ForgotUsernamePage } from "../../../main/ts/auth/ForgotUsernamePage";
import type { AuthBootstrap } from "../../../main/ts/auth/types";

function makeBootstrap(overrides: Partial<AuthBootstrap> = {}): AuthBootstrap {
  return {
    view: "forgot-username",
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

describe("ForgotUsernamePage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("rejects blank and malformed email addresses without calling fetch", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(<ForgotUsernamePage bootstrap={makeBootstrap()} />);

    expect(screen.getByTestId("perc-auth-forgot-username-title").textContent).toBe(
      "Recover your username",
    );
    fireEvent.click(screen.getByTestId("perc-auth-forgot-username-submit"));
    expect(screen.getByTestId("perc-auth-forgot-username-error").textContent).toBe(
      "Enter a valid email address.",
    );

    const input = screen.getByTestId("perc-auth-forgot-username-email");
    fireEvent.change(input, { target: { value: "not-an-email" } });
    expect(screen.queryByTestId("perc-auth-forgot-username-error")).toBeNull();

    fireEvent.click(screen.getByTestId("perc-auth-forgot-username-submit"));
    expect(screen.getByTestId("perc-auth-forgot-username-error").textContent).toBe(
      "Enter a valid email address.",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("disables the form while submitting and posts the trimmed email with CSRF headers", async () => {
    const pending = deferred<ReturnType<typeof jsonResponse>>();
    const fetchMock = vi.fn(() => pending.promise);
    vi.stubGlobal("fetch", fetchMock);

    render(<ForgotUsernamePage bootstrap={makeBootstrap()} />);

    const input = screen.getByTestId(
      "perc-auth-forgot-username-email",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "  user@example.com  " } });
    fireEvent.click(screen.getByTestId("perc-auth-forgot-username-submit"));

    const button = screen.getByTestId(
      "perc-auth-forgot-username-submit",
    ) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe("Sending…");
    expect(input.disabled).toBe(true);

    pending.resolve(
      jsonResponse(200, {
        accepted: true,
        message:
          "If a verified account matches that email address, we have sent a username reminder.",
      }),
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-forgot-username-status").textContent,
      ).toBe(
        "If a verified account matches that email address, we have sent a username reminder.",
      );
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/Rhythmyx/auth/forgot-username");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(init.headers["X-Perc-Auth-Csrf"]).toBe("auth-csrf-123");
    expect(init.headers.OWASP_CSRFTOKEN).toBe("owasp-456");
    expect(JSON.parse(init.body)).toEqual({ email: "user@example.com" });
    expect(button.disabled).toBe(false);
    expect(button.textContent).toBe("Send username reminder");
    expect(input.disabled).toBe(false);
    expect(screen.getByTestId("perc-auth-back-to-login").getAttribute("href")).toBe(
      "/Rhythmyx/login",
    );
  });

  it("handles server rate-limit errors and generic network failures", async () => {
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

    render(<ForgotUsernamePage bootstrap={makeBootstrap()} />);
    fireEvent.change(screen.getByTestId("perc-auth-forgot-username-email"), {
      target: { value: "user@example.com" },
    });
    fireEvent.click(screen.getByTestId("perc-auth-forgot-username-submit"));

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-forgot-username-error").textContent,
      ).toBe("Too many requests. Please wait and try again later.");
    });

    fireEvent.click(screen.getByTestId("perc-auth-forgot-username-submit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-forgot-username-error").textContent,
      ).toBe("Unable to process your request right now. Try again shortly.");
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      (screen.getByTestId("perc-auth-forgot-username-submit") as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  it("uses the context-specific missing-auth route prefix and respects reverse-proxy prefixes", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(200, { accepted: true, message: "Acknowledged" }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<ForgotUsernamePage bootstrap={makeBootstrap({ contextPath: "/cms" })} />);
    fireEvent.change(screen.getByTestId("perc-auth-forgot-username-email"), {
      target: { value: "user@example.com" },
    });
    fireEvent.click(screen.getByTestId("perc-auth-forgot-username-submit"));

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-forgot-username-status").textContent,
      ).toBe("Acknowledged");
    });
    expect(fetchMock.mock.calls[0][0]).toBe("/cms/auth/forgot-username");
    expect(screen.getByTestId("perc-auth-back-to-login").getAttribute("href")).toBe(
      "/cms/login",
    );
  });
});
