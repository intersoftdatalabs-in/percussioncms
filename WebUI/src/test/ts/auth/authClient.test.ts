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

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AuthClientError,
  defaultNavigate,
  postAuthJson,
  resolveAuthEndpoint,
  resolveDefaultAppUrl,
  resolveLoginUrl,
  safeRedirectUrl,
} from "../../../main/ts/auth/authClient";

function boot(
  over: Partial<{
    authCsrfToken: string;
    csrfTokenName: string;
    csrfTokenValue: string;
  }> = {},
) {
  return { authCsrfToken: "", csrfTokenName: "", csrfTokenValue: "", ...over };
}

function mockFetchResponse(body: string, init: { ok: boolean; status: number }) {
  return {
    ok: init.ok,
    status: init.status,
    text: async () => body,
  } as Response;
}

describe("authClient endpoint resolution (#9278)", () => {
  afterEach(() => {
    window.history.replaceState({}, "", "/");
    vi.unstubAllGlobals();
  });

  it("resolves auth endpoints under an explicit context path (slashes trimmed)", () => {
    expect(
      resolveAuthEndpoint({ contextPath: "/Rhythmyx/" }, "/verify-email"),
    ).toBe("/Rhythmyx/auth/verify-email");
    expect(resolveAuthEndpoint({ contextPath: "/Rhythmyx" }, "verify-email")).toBe(
      "/Rhythmyx/auth/verify-email",
    );
    expect(resolveAuthEndpoint({ contextPath: "///" }, "/x")).toBe("/auth/x");
  });

  it("falls back to the CMS context prefix detector without a context path", () => {
    window.history.replaceState({}, "", "/Rhythmyx/cm/app/");
    expect(resolveAuthEndpoint({ contextPath: "" }, "/forgot")).toBe(
      "/Rhythmyx/auth/forgot",
    );

    window.history.replaceState({}, "", "/cm/app/");
    expect(resolveAuthEndpoint({ contextPath: "" }, "/forgot")).toBe("/auth/forgot");
  });

  it("resolves login and default SPA URLs in both branches", () => {
    expect(resolveLoginUrl({ contextPath: "/ctx/" })).toBe("/ctx/login");
    expect(resolveLoginUrl({ contextPath: "" })).toBe("/login");
    expect(resolveDefaultAppUrl({ contextPath: "/ctx" })).toBe(
      "/ctx/cm/app/spa.jsp",
    );
    expect(resolveDefaultAppUrl({ contextPath: "" })).toBe("/cm/app/spa.jsp");
  });

  it("defaultNavigate performs a full-page assignment", () => {
    window.history.replaceState({}, "", "/auth");
    defaultNavigate("/cm/app/home");
    expect(window.location.pathname).toBe("/cm/app/home");
  });
});

describe("authClient safeRedirectUrl (#9278)", () => {
  const fallback = "/cm/app/spa.jsp";

  it("accepts single-slash root-relative URLs (trimmed)", () => {
    expect(safeRedirectUrl("/home", fallback)).toBe("/home");
    expect(safeRedirectUrl("  /explorer?path=/Sites  ", fallback)).toBe(
      "/explorer?path=/Sites",
    );
    expect(safeRedirectUrl("/", fallback)).toBe("/");
  });

  it("rejects empty, relative, protocol-relative, absolute, and CRLF targets", () => {
    expect(safeRedirectUrl(undefined, fallback)).toBe(fallback);
    expect(safeRedirectUrl("", fallback)).toBe(fallback);
    expect(safeRedirectUrl("   ", fallback)).toBe(fallback);
    expect(safeRedirectUrl("home", fallback)).toBe(fallback);
    expect(safeRedirectUrl("//evil.example/phish", fallback)).toBe(fallback);
    expect(safeRedirectUrl("https://evil.example/", fallback)).toBe(fallback);
    expect(safeRedirectUrl("/home\r\nLocation: https://evil.example", fallback)).toBe(
      fallback,
    );
    expect(safeRedirectUrl("/home\n", fallback)).toBe("/home");
  });
});

describe("authClient AuthClientError (#9278)", () => {
  it("carries status, code, name, and message (code defaults empty)", () => {
    const err = new AuthClientError(403, "Forbidden", "MFA_REQUIRED");
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("AuthClientError");
    expect(err.status).toBe(403);
    expect(err.code).toBe("MFA_REQUIRED");
    expect(err.message).toBe("Forbidden");
    expect(new AuthClientError(500, "Boom").code).toBe("");
  });
});

describe("authClient postAuthJson (#9278)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("POSTs JSON same-origin and returns the parsed body", async () => {
    const fetchMock = vi.fn(async () => mockFetchResponse('{"ok":true}', { ok: true, status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await postAuthJson<{ ok: boolean }>("/auth/verify", { token: "t" }, boot());

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/auth/verify");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(init.body).toBe(JSON.stringify({ token: "t" }));
    const headers = init.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["X-Requested-With"]).toBe("XMLHttpRequest");
    expect(headers["X-Perc-Auth-Csrf"]).toBeUndefined();
  });

  it("sends the auth CSRF header only when a token is present", async () => {
    const fetchMock = vi.fn(async () => mockFetchResponse("{}", { ok: true, status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await postAuthJson("/auth/x", {}, boot({ authCsrfToken: "" }));
    let headers = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    expect(headers["X-Perc-Auth-Csrf"]).toBeUndefined();

    await postAuthJson("/auth/x", {}, boot({ authCsrfToken: "tok-1" }));
    headers = (fetchMock.mock.calls[1][1] as RequestInit).headers as Record<string, string>;
    expect(headers["X-Perc-Auth-Csrf"]).toBe("tok-1");
  });

  it("sends the generic CSRF name/value only when both are present", async () => {
    const fetchMock = vi.fn(async () => mockFetchResponse("{}", { ok: true, status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await postAuthJson("/auth/x", {}, boot({ csrfTokenName: "X-CSRF", csrfTokenValue: "v1" }));
    let headers = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    expect(headers["X-CSRF"]).toBe("v1");

    await postAuthJson("/auth/x", {}, boot({ csrfTokenName: "X-CSRF", csrfTokenValue: "" }));
    headers = (fetchMock.mock.calls[1][1] as RequestInit).headers as Record<string, string>;
    expect(headers["X-CSRF"]).toBeUndefined();

    await postAuthJson("/auth/x", {}, boot({ csrfTokenName: "", csrfTokenValue: "v1" }));
    headers = (fetchMock.mock.calls[2][1] as RequestInit).headers as Record<string, string>;
    expect(headers["X-CSRF"]).toBeUndefined();
  });

  it("returns {} for empty or non-JSON success bodies", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => mockFetchResponse("", { ok: true, status: 204 })),
    );
    await expect(postAuthJson("/auth/x", {}, boot())).resolves.toEqual({});

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => mockFetchResponse("not json", { ok: true, status: 200 })),
    );
    await expect(postAuthJson("/auth/x", {}, boot())).resolves.toEqual({});
  });

  it("throws AuthClientError with server message and error code on failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        mockFetchResponse(
          JSON.stringify({ message: "Token expired", error: "TOKEN_EXPIRED" }),
          { ok: false, status: 401 },
        ),
      ),
    );
    const err = await postAuthJson("/auth/x", {}, boot()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AuthClientError);
    expect((err as AuthClientError).status).toBe(401);
    expect((err as AuthClientError).message).toBe("Token expired");
    expect((err as AuthClientError).code).toBe("TOKEN_EXPIRED");
  });

  it("falls back to Request failed (<status>) and reads code from status string", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        mockFetchResponse(JSON.stringify({ status: "RATE_LIMITED" }), {
          ok: false,
          status: 429,
        }),
      ),
    );
    const err = await postAuthJson("/auth/x", {}, boot()).catch((e: unknown) => e);
    expect((err as AuthClientError).message).toBe("Request failed (429)");
    expect((err as AuthClientError).code).toBe("RATE_LIMITED");
  });

  it("uses the fallback message for blank/non-JSON error bodies", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => mockFetchResponse("<html>oops</html>", { ok: false, status: 500 })),
    );
    const err = await postAuthJson("/auth/x", {}, boot()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AuthClientError);
    expect((err as AuthClientError).message).toBe("Request failed (500)");
    expect((err as AuthClientError).code).toBe("");
  });

  it("propagates network-level fetch rejections unchanged", async () => {
    const boom = new Error("network down");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw boom;
      }),
    );
    await expect(postAuthJson("/auth/x", {}, boot())).rejects.toBe(boom);
  });
});
