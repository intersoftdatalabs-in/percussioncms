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
import { VerifyEmailPage } from "../../../main/ts/auth/VerifyEmailPage";
import type { AuthBootstrap } from "../../../main/ts/auth/types";

function makeBootstrap(overrides: Partial<AuthBootstrap> = {}): AuthBootstrap {
  return {
    view: "verify-email",
    token: "verify-token-123",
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

describe("VerifyEmailPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("shows the missing-token alert and never POSTs when the token is blank", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(<VerifyEmailPage bootstrap={makeBootstrap({ token: "  " })} />);

    expect(screen.getByTestId("perc-auth-verify-title").textContent).toBe(
      "Confirm your email address",
    );
    expect(
      screen.getByTestId("perc-auth-verify-missing-token").textContent,
    ).toContain("No verification token");
    expect(screen.queryByTestId("perc-auth-verify-submit")).toBeNull();
    expect(screen.getByTestId("perc-auth-back-to-login").getAttribute("href")).toBe(
      "/Rhythmyx/login",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("waits for explicit confirmation, disables while submitting, then confirms with CSRF headers", async () => {
    const pending = deferred<ReturnType<typeof jsonResponse>>();
    const fetchMock = vi.fn(() => pending.promise);
    vi.stubGlobal("fetch", fetchMock);

    render(<VerifyEmailPage bootstrap={makeBootstrap({ token: "  verify-token-123  " })} />);

    expect(fetchMock).not.toHaveBeenCalled();
    const button = screen.getByTestId(
      "perc-auth-verify-submit",
    ) as HTMLButtonElement;
    expect(button.textContent).toBe("Confirm email address");

    fireEvent.click(button);
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe("Verifying…");

    pending.resolve(
      jsonResponse(200, {
        verified: true,
        status: "VERIFIED",
        message: "Your email address has been verified.",
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-verify-success").textContent).toBe(
        "Your email address has been verified.",
      );
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/Rhythmyx/auth/verify-email");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(init.headers["X-Perc-Auth-Csrf"]).toBe("auth-csrf-123");
    expect(init.headers.OWASP_CSRFTOKEN).toBe("owasp-456");
    expect(JSON.parse(init.body)).toEqual({ token: "verify-token-123" });
    expect(screen.queryByTestId("perc-auth-verify-submit")).toBeNull();
  });

  it("shows verified=false server messages and the generic fallback while keeping retry available", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          verified: false,
          status: "INVALID_OR_EXPIRED",
          message: "This verification link is invalid or has expired.",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          verified: false,
          status: "INVALID_OR_EXPIRED",
          message: "",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<VerifyEmailPage bootstrap={makeBootstrap()} />);
    fireEvent.click(screen.getByTestId("perc-auth-verify-submit"));

    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-verify-error").textContent).toBe(
        "This verification link is invalid or has expired.",
      );
    });
    expect(screen.getByTestId("perc-auth-verify-submit")).toBeTruthy();

    fireEvent.click(screen.getByTestId("perc-auth-verify-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-verify-error").textContent).toBe(
        "Unable to verify your email address. Request a new link from your profile.",
      );
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      (screen.getByTestId("perc-auth-verify-submit") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("surfaces AuthClientError responses, clears them on retry, and handles network failures", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(400, {
          verified: false,
          status: "INVALID_OR_EXPIRED",
          message: "Verification link expired.",
        }),
      )
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(
        jsonResponse(200, {
          verified: true,
          status: "VERIFIED",
          message: "Your email address has been verified.",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<VerifyEmailPage bootstrap={makeBootstrap()} />);

    fireEvent.click(screen.getByTestId("perc-auth-verify-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-verify-error").textContent).toBe(
        "Verification link expired.",
      );
    });

    fireEvent.click(screen.getByTestId("perc-auth-verify-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-verify-error").textContent).toBe(
        "Unable to verify your email address. Request a new link from your profile.",
      );
    });

    fireEvent.click(screen.getByTestId("perc-auth-verify-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("perc-auth-verify-success").textContent).toBe(
        "Your email address has been verified.",
      );
    });
    expect(screen.queryByTestId("perc-auth-verify-error")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
