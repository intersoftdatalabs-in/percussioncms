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
import { AdminRecoveryPage } from "../../../main/ts/auth/AdminRecoveryPage";
import type { AuthBootstrap } from "../../../main/ts/auth/types";

function makeBootstrap(overrides: Partial<AuthBootstrap> = {}): AuthBootstrap {
  return {
    view: "admin-recovery",
    token: "bg-token-1",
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
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("AdminRecoveryPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("shows the missing-token alert and no confirm button when token is blank", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminRecoveryPage bootstrap={makeBootstrap({ token: "   " })} />);

    expect(
      screen.getByTestId("perc-auth-admin-recovery-title").textContent,
    ).toBe("Administrator MFA recovery");
    expect(
      screen.getByTestId("perc-auth-admin-recovery-missing-token").textContent,
    ).toContain("No break-glass recovery token");
    expect(screen.queryByTestId("perc-auth-admin-recovery-confirm")).toBeNull();
    expect(screen.getByTestId("perc-auth-back-to-login").getAttribute("href")).toBe(
      "/Rhythmyx/login",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("POSTs the token with CSRF headers, disables while submitting, and follows a safe loginUrl", async () => {
    const pending = deferred<ReturnType<typeof jsonResponse>>();
    const fetchMock = vi.fn(() => pending.promise);
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminRecoveryPage bootstrap={makeBootstrap()} />);

    fireEvent.click(screen.getByTestId("perc-auth-admin-recovery-confirm"));

    const button = screen.getByTestId(
      "perc-auth-admin-recovery-confirm",
    ) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe("Resetting MFA factors…");

    pending.resolve(
      jsonResponse(200, {
        redeemed: true,
        status: "REDEEMED",
        loginUrl: "/Rhythmyx/login?recovered=1",
        message: "MFA factors cleared.",
      }),
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-admin-recovery-success").textContent,
      ).toBe("MFA factors cleared.");
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/Rhythmyx/auth/admin-recovery");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(init.headers["X-Perc-Auth-Csrf"]).toBe("auth-csrf-123");
    expect(init.headers.OWASP_CSRFTOKEN).toBe("owasp-456");
    expect(JSON.parse(init.body)).toEqual({ token: "bg-token-1" });
    expect(screen.queryByTestId("perc-auth-admin-recovery-confirm")).toBeNull();
    expect(screen.getByTestId("perc-auth-back-to-login").getAttribute("href")).toBe(
      "/Rhythmyx/login?recovered=1",
    );
  });

  it("falls back to the default login URL when the server returns a cross-origin redirect", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(200, {
        redeemed: true,
        status: "REDEEMED",
        loginUrl: "https://evil.example/phish",
        message: "MFA factors cleared.",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminRecoveryPage bootstrap={makeBootstrap()} />);
    fireEvent.click(screen.getByTestId("perc-auth-admin-recovery-confirm"));

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-admin-recovery-success"),
      ).toBeTruthy();
    });
    expect(screen.getByTestId("perc-auth-back-to-login").getAttribute("href")).toBe(
      "/Rhythmyx/login",
    );
  });

  it("shows redeemed=false server messages and the generic fallback when message is blank", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          redeemed: false,
          status: "INVALID_OR_EXPIRED",
          loginUrl: "",
          message: "This recovery link was already used.",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          redeemed: false,
          status: "INVALID_OR_EXPIRED",
          loginUrl: "",
          message: "",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const first = render(<AdminRecoveryPage bootstrap={makeBootstrap()} />);
    fireEvent.click(screen.getByTestId("perc-auth-admin-recovery-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-admin-recovery-error").textContent,
      ).toBe("This recovery link was already used.");
    });
    expect(screen.queryByTestId("perc-auth-admin-recovery-success")).toBeNull();
    first.unmount();

    render(<AdminRecoveryPage bootstrap={makeBootstrap()} />);
    fireEvent.click(screen.getByTestId("perc-auth-admin-recovery-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-admin-recovery-error").textContent,
      ).toBe("This recovery link is invalid or has expired.");
    });
  });

  it("surfaces AuthClientError messages, re-enables the button, and allows a clean retry", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(400, {
          error: "INVALID_TOKEN",
          message: "Recovery token is invalid.",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          redeemed: true,
          status: "REDEEMED",
          loginUrl: "/Rhythmyx/login",
          message: "MFA factors cleared.",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminRecoveryPage bootstrap={makeBootstrap()} />);
    fireEvent.click(screen.getByTestId("perc-auth-admin-recovery-confirm"));

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-admin-recovery-error").textContent,
      ).toBe("Recovery token is invalid.");
    });
    const button = screen.getByTestId(
      "perc-auth-admin-recovery-confirm",
    ) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.textContent).toBe("Confirm break-glass MFA reset");

    fireEvent.click(button);
    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-admin-recovery-success").textContent,
      ).toBe("MFA factors cleared.");
    });
    expect(screen.queryByTestId("perc-auth-admin-recovery-error")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows the generic error when the network request rejects", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminRecoveryPage bootstrap={makeBootstrap()} />);
    fireEvent.click(screen.getByTestId("perc-auth-admin-recovery-confirm"));

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-auth-admin-recovery-error").textContent,
      ).toBe("This recovery link is invalid or has expired.");
    });
    expect(
      (screen.getByTestId("perc-auth-admin-recovery-confirm") as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });
});
