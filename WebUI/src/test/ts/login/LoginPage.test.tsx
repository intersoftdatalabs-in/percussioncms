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

import { afterEach, describe, it, expect, vi } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  LoginPage,
  buildSsoLoginHref,
  sanitizeSsoProviders,
} from "@/login/LoginPage";
import { __resetTmxLoaderCache } from "@/login/tmxLoader";
import type { LoginBootstrap } from "@/login/types";

const baseBootstrap: LoginBootstrap = {
  locales: [
    { name: "en-us", displayName: "English (United States)" },
    { name: "fr-fr", displayName: "French (France)" },
    { name: "es", displayName: "Spanish" },
  ],
  selectedLocale: "en-us",
  username: "",
  error: null,
  autocomplete: "on",
  defaultRedirect: "/cm/app/spa.jsp?entry=home",
  csrfTokenName: "OWASP_CSRFTOKEN",
  csrfTokenValue: "test-csrf-token",
  authCsrfToken: "auth-csrf-123",
  formAction: "login",
};

const fakeAssertion = {
  id: "cred-1",
  rawId: "cred-1",
  type: "public-key",
  response: {
    authenticatorData: "auth-data",
    clientDataJSON: "client-data",
    signature: "sig",
  },
  clientExtensionResults: {},
};

describe("LoginPage", () => {
  afterEach(() => {
    delete (window as { I18N?: unknown }).I18N;
    document
      .querySelectorAll("script[data-perc-tmx-locale]")
      .forEach((s) => s.remove());
    __resetTmxLoaderCache();
    vi.unstubAllGlobals();
  });

  it("applies text direction from localeFormat bootstrap", () => {
    render(
      <LoginPage
        bootstrap={{
          ...baseBootstrap,
          selectedLocale: "ar",
          localeFormat: {
            languageString: "ar",
            textDir: "rtl",
            datePattern: "dd/MM/yyyy",
          },
        }}
      />,
    );
    expect(document.documentElement.dir).toBe("rtl");
    expect(screen.getByTestId("perc-login-page").getAttribute("data-text-dir")).toBe(
      "rtl",
    );
  });

  it("exposes data-i18n-key on localized pilot chrome", () => {
    render(<LoginPage bootstrap={baseBootstrap} />);
    expect(screen.getByTestId("perc-login-title").getAttribute("data-i18n-key")).toBe(
      "perc.ui.login.modern@Sign in",
    );
    expect(
      screen.getByTestId("perc-login-submit").getAttribute("data-i18n-key"),
    ).toBe("perc.ui.login.modern@Login");
    const usernameLabel = document.querySelector(
      'label[for="perc-login-username"]',
    );
    expect(usernameLabel?.getAttribute("data-i18n-key")).toBe(
      "perc.ui.login.modern@User name",
    );
  });

  it("renders front-door form fields and posts to /login", () => {
    render(<LoginPage bootstrap={baseBootstrap} />);

    expect(screen.getByTestId("perc-login-page")).toBeDefined();
    expect(screen.getByTestId("perc-login-title").textContent).toMatch(
      /Sign in/i,
    );

    const form = screen.getByTestId("perc-login-form") as HTMLFormElement;
    expect(form.method.toLowerCase()).toBe("post");
    // jsdom resolves relative action against the document URL
    expect(form.getAttribute("action")).toBe("login");
    expect(form.enctype).toMatch(/multipart\/form-data/i);

    expect(screen.getByTestId("perc-login-username")).toBeDefined();
    expect(screen.getByTestId("perc-login-password")).toBeDefined();
    expect(screen.getByTestId("perc-login-locale")).toBeDefined();
    expect(screen.getByTestId("perc-login-submit")).toBeDefined();

    const forgotLink = screen.getByTestId("perc-login-forgot-username");
    expect(forgotLink.getAttribute("href")).toBe("/auth/forgot-username");
    expect(forgotLink.getAttribute("data-i18n-key")).toBe(
      "perc.ui.login.modern@Forgot username?",
    );

    const forgotPwLink = screen.getByTestId("perc-login-forgot-password");
    expect(forgotPwLink.getAttribute("href")).toBe("/auth/forgot-password");
    expect(forgotPwLink.getAttribute("data-i18n-key")).toBe(
      "perc.ui.login.modern@Forgot password?",
    );

    const csrf = screen.getByTestId("perc-login-csrf") as HTMLInputElement;
    expect(csrf.name).toBe("OWASP_CSRFTOKEN");
    expect(csrf.value).toBe("test-csrf-token");

    const redirect = screen.getByTestId(
      "perc-login-redirect",
    ) as HTMLInputElement;
    expect(redirect.name).toBe("sys_redirect");
    expect(redirect.value).toBe("/cm/app/spa.jsp?entry=home");
  });

  it("shows server error without interpreting HTML", () => {
    render(
      <LoginPage
        bootstrap={{
          ...baseBootstrap,
          error: "<script>alert(1)</script> bad credentials",
        }}
      />,
    );
    const err = screen.getByTestId("perc-login-error");
    // React text content escapes — no script child
    expect(err.textContent).toContain("bad credentials");
    expect(err.querySelector("script")).toBeNull();
  });

  it("updates username field state", () => {
    render(<LoginPage bootstrap={baseBootstrap} />);
    const input = screen.getByTestId("perc-login-username") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "admin" } });
    expect(input.value).toBe("admin");
  });

  it("renders Intersoft brand chrome", () => {
    render(<LoginPage bootstrap={baseBootstrap} />);
    expect(screen.getByTestId("perc-brand-bar")).toBeDefined();
    expect(screen.getByTestId("perc-brand-footer")).toBeDefined();
  });

  it("renders locale option labels as stable endonyms with SVG flags", () => {
    render(<LoginPage bootstrap={baseBootstrap} />);
    const trigger = screen.getByTestId("perc-login-locale");
    fireEvent.click(trigger);
    const list = screen.getByTestId("perc-login-locale-list");
    const text = list.textContent ?? "";
    // Endonyms (GH-1608) + SVG flags from country-flag-icons
    expect(text).toContain("en-us - English");
    expect(text).toContain("fr-fr - français");
    expect(text).toContain("es - español");
    expect(list.querySelectorAll("svg").length).toBeGreaterThanOrEqual(3);
    // Hidden field posts j_locale
    const hidden = screen.getByTestId(
      "perc-login-locale-value",
    ) as HTMLInputElement;
    expect(hidden.name).toBe("j_locale");
    expect(hidden.value).toBe("en-us");
  });

  it("keeps locale option labels stable when the UI locale changes (GH-1608)", () => {
    render(<LoginPage bootstrap={baseBootstrap} />);
    const trigger = screen.getByTestId("perc-login-locale");
    fireEvent.click(trigger);
    const before = screen.getByTestId("perc-login-locale-list").textContent;
    fireEvent.click(screen.getByTestId("perc-login-locale-option-fr-fr"));
    fireEvent.click(trigger);
    const after = screen.getByTestId("perc-login-locale-list").textContent;
    // Selecting French must not re-translate Spanish option into French.
    expect(after).toBe(before);
    expect(after).toContain("es - español");
    expect(after).toContain("fr-fr - français");
    expect(after).not.toMatch(/espagnol/);
  });

  it("keeps ship endonyms when Intl.DisplayNames is unavailable", () => {
    const original = (Intl as unknown as { DisplayNames?: unknown })
      .DisplayNames;
    // @ts-expect-error simulate runtime without DisplayNames
    delete Intl.DisplayNames;
    try {
      render(<LoginPage bootstrap={baseBootstrap} />);
      fireEvent.click(screen.getByTestId("perc-login-locale"));
      const text = screen.getByTestId("perc-login-locale-list").textContent ?? "";
      expect(text).toContain("en-us - English (United States)");
      expect(text).toContain("fr-fr - français (France)");
      expect(text).toContain("es - español");
    } finally {
      (Intl as unknown as { DisplayNames?: unknown }).DisplayNames = original;
    }
  });

  it("injects a TMX script tag on dropdown change", () => {
    render(<LoginPage bootstrap={baseBootstrap} />);
    fireEvent.click(screen.getByTestId("perc-login-locale"));
    fireEvent.click(screen.getByTestId("perc-login-locale-option-fr-fr"));
    const tag = document.querySelector(
      'script[data-perc-tmx-locale="fr-fr"]',
    ) as HTMLScriptElement | null;
    expect(tag).not.toBeNull();
    expect(tag!.src).toContain("sys_lang=fr-fr");
    expect(tag!.src).toContain("prefix=perc.ui.");
    expect(tag!.src).toContain("mode=js");
    const hidden = screen.getByTestId(
      "perc-login-locale-value",
    ) as HTMLInputElement;
    expect(hidden.value).toBe("fr-fr");
  });
  it("resolves chrome via stubbed window.I18N when present", () => {
    (window as unknown as { I18N: { message: (k: string) => string } }).I18N = {
      message: (k: string) => {
        if (k === "perc.ui.login.modern@Sign in") return "Connexion";
        if (k === "perc.ui.login.modern@User name") return "Nom d'utilisateur";
        if (k === "perc.ui.login.modern@Password") return "Mot de passe";
        if (k === "perc.ui.login.modern@Login") return "Se connecter";
        return k;
      },
    };
    render(<LoginPage bootstrap={baseBootstrap} />);
    expect(screen.getByTestId("perc-login-title").textContent).toBe(
      "Connexion",
    );
    expect(screen.getByTestId("perc-login-submit").textContent).toBe(
      "Se connecter",
    );
  });

  it("re-reads I18N chrome after locale change once TMX load resolves (GH-1609)", async () => {
    // Start with English fallbacks (no I18N). After dropdown change, simulate
    // the loaded Hindi TMX by installing window.I18N before the script load
    // handler fires — ensureTmxLoaded resolves on the script load event.
    delete (window as { I18N?: unknown }).I18N;
    render(<LoginPage bootstrap={baseBootstrap} />);
    expect(screen.getByTestId("perc-login-title").textContent).toMatch(
      /Sign in/i,
    );

    await act(async () => {
      fireEvent.click(screen.getByTestId("perc-login-locale"));
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId("perc-login-locale-option-fr-fr"));
    });

    // Install translated catalog and fire the injected script's load event.
    (window as unknown as { I18N: { message: (k: string) => string } }).I18N = {
      message: (k: string) => {
        const map: Record<string, string> = {
          "perc.ui.login.modern@Sign in": "Iniciar sesión",
          "perc.ui.login.modern@User name": "Nombre de usuario",
          "perc.ui.login.modern@Password": "Contraseña",
          "perc.ui.login.modern@Locale": "Idioma",
          "perc.ui.login.modern@Login": "Iniciar sesión",
        };
        return map[k] ?? k;
      },
    };
    await vi.waitFor(() => {
      expect(
        document.querySelector('script[data-perc-tmx-locale="fr-fr"]'),
      ).not.toBeNull();
    });
    const tag = document.querySelector(
      'script[data-perc-tmx-locale="fr-fr"]',
    ) as HTMLScriptElement;
    await act(async () => {
      tag.dispatchEvent(new Event("load"));
    });

    // Wait for setTmxReady re-render after ensureTmxLoaded resolves.
    await vi.waitFor(() => {
      expect(screen.getByTestId("perc-login-title").textContent).toBe(
        "Iniciar sesión",
      );
    });
    expect(screen.getByTestId("perc-login-submit").textContent).toBe(
      "Iniciar sesión",
    );
    expect(document.documentElement.lang).toBe("fr-fr");
    expect(document.title).toContain("Iniciar sesión");
  });

  it("preserves CSRF hidden inputs and username across dropdown change", () => {
    render(<LoginPage bootstrap={baseBootstrap} />);
    const username = screen.getByTestId(
      "perc-login-username",
    ) as HTMLInputElement;
    fireEvent.change(username, { target: { value: "admin" } });
    const csrf = screen.getByTestId("perc-login-csrf") as HTMLInputElement;

    fireEvent.click(screen.getByTestId("perc-login-locale"));
    fireEvent.click(screen.getByTestId("perc-login-locale-option-fr-fr"));

    expect(username.value).toBe("admin");
    expect(csrf.value).toBe("test-csrf-token");
  });

  it("keeps the existing toMatch(/Sign in/i) assertion via fallback when I18N absent", () => {
    // Sanity check: chrome always shows something resembling "Sign in" even
    // when window.I18N is undefined, because t() falls back to the @-suffix.
    delete (window as { I18N?: unknown }).I18N;
    render(<LoginPage bootstrap={baseBootstrap} />);
    expect(screen.getByTestId("perc-login-title").textContent).toMatch(
      /Sign in/i,
    );
  });

  it("does not introduce jQuery (product lock #2)", () => {
    const jquerySpy = vi.fn();
    (window as unknown as { jQuery?: unknown }).jQuery = jquerySpy;
    (window as unknown as { $?: unknown }).$ = jquerySpy;
    try {
      render(<LoginPage bootstrap={baseBootstrap} />);
      expect(jquerySpy).not.toHaveBeenCalled();
      expect((window as { jQuery?: unknown }).jQuery).toBe(jquerySpy);
    } finally {
      delete (window as { jQuery?: unknown }).jQuery;
      delete (window as { $?: unknown }).$;
    }
  });

  it("renders enabled OIDC provider buttons from GET /auth/sso/providers", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        providers: [
          { id: "corp-oidc", displayName: "Corporate SSO" },
          { id: "second", displayName: "Second IdP" },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<LoginPage bootstrap={baseBootstrap} />);

    await waitFor(() => {
      expect(screen.getByTestId("perc-login-sso")).toBeDefined();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/auth/sso/providers",
      expect.objectContaining({ credentials: "same-origin" }),
    );
    const button = screen.getByTestId("perc-login-sso-corp-oidc");
    expect(button.textContent).toContain("Corporate SSO");
    expect(button.getAttribute("data-i18n-key")).toBe(
      "perc.ui.login.modern@Sign in with",
    );
    const href = button.getAttribute("href") ?? "";
    expect(href).toContain("/auth/sso/corp-oidc/login?");
    const params = new URLSearchParams(href.split("?")[1]);
    expect(params.get("sys_redirect")).toBe("/cm/app/spa.jsp?entry=home");
    expect(params.get("j_locale")).toBe("en-us");
    expect(screen.getByTestId("perc-login-sso-second")).toBeDefined();
  });

  it("renders SAML provider buttons with the SAML login href preserving sys_redirect (#8981)", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        providers: [
          { id: "corp-saml", displayName: "Corp SAML", type: "SAML" },
          { id: "corp-oidc", displayName: "Corp OIDC", type: "OIDC" },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<LoginPage bootstrap={baseBootstrap} />);

    await waitFor(() => {
      expect(screen.getByTestId("perc-login-sso-corp-saml")).toBeDefined();
    });
    const samlHref =
      screen.getByTestId("perc-login-sso-corp-saml").getAttribute("href") ?? "";
    expect(samlHref).toContain("/auth/saml/corp-saml/login?");
    expect(new URLSearchParams(samlHref.split("?")[1]).get("sys_redirect")).toBe(
      "/cm/app/spa.jsp?entry=home",
    );
    const oidcHref =
      screen.getByTestId("perc-login-sso-corp-oidc").getAttribute("href") ?? "";
    expect(oidcHref).toContain("/auth/sso/corp-oidc/login?");
  });

  it("drops providers with unknown types and keeps SAML rows typed (#8981)", () => {
    expect(
      sanitizeSsoProviders({
        providers: [
          { id: "saml-1", displayName: "SAML One", type: "SAML" },
          { id: "ldap-1", displayName: "LDAP", type: "LDAP" },
          { id: "oidc-1", displayName: "OIDC One" },
        ],
      }),
    ).toEqual([
      { id: "saml-1", displayName: "SAML One", type: "SAML" },
      { id: "oidc-1", displayName: "OIDC One" },
    ]);
    const href = buildSsoLoginHref(
      "corp-saml",
      baseBootstrap,
      "en-us",
      "SAML",
    );
    expect(href).toContain("/auth/saml/corp-saml/login?");
  });

  it("hides the local form under SSO_ONLY until break-glass is opened (#8981)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ providers: [] }) }),
    );
    render(
      <LoginPage
        bootstrap={{
          ...baseBootstrap,
          ssoOnly: true,
          breakGlassAdminAvailable: true,
        }}
      />,
    );

    expect(screen.queryByTestId("perc-login-form")).toBeNull();
    const opener = screen.getByTestId("perc-login-break-glass");
    fireEvent.click(opener);
    expect(screen.getByTestId("perc-login-form")).toBeDefined();
    expect(screen.getByTestId("perc-login-break-glass-hint")).toBeDefined();
    await waitFor(() => {
      expect(screen.queryByTestId("perc-login-break-glass")).toBeNull();
    });
  });

  it("shows the SSO-only notice without break-glass and no local form (#8981)", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ providers: [] }) }),
    );
    render(
      <LoginPage
        bootstrap={{
          ...baseBootstrap,
          ssoOnly: true,
          breakGlassAdminAvailable: false,
        }}
      />,
    );

    expect(screen.queryByTestId("perc-login-form")).toBeNull();
    expect(screen.queryByTestId("perc-login-break-glass")).toBeNull();
    expect(screen.getByTestId("perc-login-sso-only-notice")).toBeDefined();
  });

  it("opens the local form immediately on the explicit break-glass route (#8981)", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ providers: [] }) }),
    );
    render(
      <LoginPage
        bootstrap={{
          ...baseBootstrap,
          ssoOnly: true,
          breakGlassAdminAvailable: true,
          breakGlassRoute: true,
        }}
      />,
    );

    expect(screen.getByTestId("perc-login-form")).toBeDefined();
    expect(screen.queryByTestId("perc-login-break-glass")).toBeNull();
  });

  it("fails soft and keeps local sign-in when the providers lookup fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));
    render(<LoginPage bootstrap={baseBootstrap} />);
    await waitFor(() => {
      expect(screen.getByTestId("perc-login-form")).toBeDefined();
    });
    expect(screen.queryByTestId("perc-login-sso")).toBeNull();
  });

  it("ignores malformed or unsafe provider entries", () => {
    expect(
      sanitizeSsoProviders({
        providers: [
          { id: "ok-1", displayName: "OK" },
          { id: "../escape", displayName: "Bad id" },
          { id: "no-name", displayName: "  " },
          { id: "", displayName: "No id" },
          "not-an-object",
        ],
      }),
    ).toEqual([{ id: "ok-1", displayName: "OK" }]);
    expect(sanitizeSsoProviders({ providers: "nope" })).toEqual([]);
    expect(sanitizeSsoProviders(null)).toEqual([]);
  });

  it("encodes the provider id in the SSO login href", () => {
    const href = buildSsoLoginHref(
      "id with space/slash",
      baseBootstrap,
      "fr-fr",
    );
    expect(href).toContain(
      `/auth/sso/${encodeURIComponent("id with space/slash")}/login?`,
    );
    expect(href).toContain("j_locale=fr-fr");
  });

  function makePasskeyFetch(options: {
    verifyStatus?: number;
    verifyBody?: Record<string, unknown>;
    optionsStatus?: number;
    providers?: Array<{ id: string; displayName: string }>;
  } = {}) {
    return vi.fn(async (url: string) => {
      const target = String(url);
      if (target.includes("/auth/sso/providers")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ providers: options.providers ?? [] }),
        };
      }
      if (target.includes("/auth/login/passkey/options")) {
        if (options.optionsStatus && options.optionsStatus >= 400) {
          return {
            ok: false,
            status: options.optionsStatus,
            text: async () =>
              JSON.stringify({
                error: "RATE_LIMITED",
                message: "internal rate-limit detail",
              }),
          };
        }
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              challengeTxId: "w-tx-1",
              optionsJson: JSON.stringify({ challenge: "abc", rpId: "localhost" }),
            }),
        };
      }
      if (target.includes("/auth/login/passkey/verify")) {
        const status = options.verifyStatus ?? 200;
        return {
          ok: status < 400,
          status,
          text: async () =>
            JSON.stringify(
              options.verifyBody ?? {
                authenticated: true,
                redirectUrl: "/cm/app/spa.jsp?entry=home",
                message: "Sign-in successful.",
              },
            ),
        };
      }
      throw new Error(`unexpected fetch: ${target}`);
    });
  }

  it("signs in with a passkey button using username-first options and safe redirect", async () => {
    const fetchMock = makePasskeyFetch();
    vi.stubGlobal("fetch", fetchMock);
    const runPasskeyAuth = vi.fn().mockResolvedValue(fakeAssertion);
    const navigate = vi.fn();

    render(
      <LoginPage
        bootstrap={baseBootstrap}
        supportsWebAuthn={true}
        supportsConditionalMediation={() => Promise.resolve(false)}
        runPasskeyAuth={runPasskeyAuth}
        onNavigate={navigate}
      />,
    );

    fireEvent.change(screen.getByTestId("perc-login-username"), {
      target: { value: "alice" },
    });
    fireEvent.click(screen.getByTestId("perc-login-passkey"));

    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith("/cm/app/spa.jsp?entry=home");
    });

    const passkeyCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes("/auth/login/passkey/"),
    );
    expect(passkeyCalls).toHaveLength(2);
    const [optionsUrl, optionsInit] = passkeyCalls[0] as unknown as [
      string,
      { headers: Record<string, string>; body: string },
    ];
    expect(optionsUrl).toBe("/auth/login/passkey/options");
    expect(optionsInit.headers["X-Perc-Auth-Csrf"]).toBe("auth-csrf-123");
    expect(optionsInit.headers.OWASP_CSRFTOKEN).toBe("test-csrf-token");
    expect(JSON.parse(optionsInit.body)).toEqual({ username: "alice" });

    expect(runPasskeyAuth).toHaveBeenCalledWith(
      expect.objectContaining({ challenge: "abc" }),
      { useBrowserAutofill: false },
    );
    const [, verifyInit] = passkeyCalls[1] as unknown as [
      string,
      { body: string },
    ];
    const verifyBody = JSON.parse(verifyInit.body);
    expect(verifyBody.challengeTxId).toBe("w-tx-1");
    expect(verifyBody.sys_redirect).toBe("/cm/app/spa.jsp?entry=home");
    expect(verifyBody.j_locale).toBe("en-us");
    expect(String(verifyBody.credentialJson)).toContain("cred-1");
  });

  it("enables conditional mediation autofill and signs in via discoverable options", async () => {
    const fetchMock = makePasskeyFetch();
    vi.stubGlobal("fetch", fetchMock);
    const runPasskeyAuth = vi.fn().mockResolvedValue(fakeAssertion);
    const navigate = vi.fn();

    render(
      <LoginPage
        bootstrap={baseBootstrap}
        supportsWebAuthn={true}
        supportsConditionalMediation={() => Promise.resolve(true)}
        runPasskeyAuth={runPasskeyAuth}
        onNavigate={navigate}
      />,
    );

    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith("/cm/app/spa.jsp?entry=home");
    });
    const usernameInput = screen.getByTestId(
      "perc-login-username",
    ) as HTMLInputElement;
    expect(usernameInput.getAttribute("autocomplete")).toBe("username webauthn");
    expect(runPasskeyAuth).toHaveBeenCalledWith(expect.any(Object), {
      useBrowserAutofill: true,
    });
    const optionsCall = fetchMock.mock.calls.find(([url]) =>
      String(url).includes("/auth/login/passkey/options"),
    ) as unknown as [string, { body: string }];
    expect(JSON.parse(optionsCall[1].body)).toEqual({});
  });

  it("shows an accessible cancellation error and keeps password sign-in usable", async () => {
    const fetchMock = makePasskeyFetch();
    vi.stubGlobal("fetch", fetchMock);
    const cancelled = Object.assign(new Error("user cancelled"), {
      name: "NotAllowedError",
    });
    const runPasskeyAuth = vi.fn().mockRejectedValue(cancelled);
    const navigate = vi.fn();

    render(
      <LoginPage
        bootstrap={baseBootstrap}
        supportsWebAuthn={true}
        supportsConditionalMediation={() => Promise.resolve(false)}
        runPasskeyAuth={runPasskeyAuth}
        onNavigate={navigate}
      />,
    );
    fireEvent.click(screen.getByTestId("perc-login-passkey"));

    await waitFor(() => {
      expect(screen.getByTestId("perc-login-passkey-error")).toBeDefined();
    });
    const alert = screen.getByTestId("perc-login-passkey-error");
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.textContent).toContain("cancelled or did not complete");
    expect(alert.textContent).not.toContain("user cancelled");
    expect(screen.getByTestId("perc-login-password")).not.toHaveProperty(
      "disabled",
      true,
    );
    expect(screen.getByTestId("perc-login-form")).toBeDefined();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("shows non-leaking error when passkey verification fails and keeps password/SSO usable", async () => {
    const fetchMock = makePasskeyFetch({
      verifyStatus: 401,
      verifyBody: {
        authenticated: false,
        error: "INVALID_CREDENTIAL",
        message: "internal secret detail from server",
      },
      providers: [{ id: "corp-oidc", displayName: "Corporate SSO" }],
    });
    vi.stubGlobal("fetch", fetchMock);
    const runPasskeyAuth = vi.fn().mockResolvedValue(fakeAssertion);

    render(
      <LoginPage
        bootstrap={baseBootstrap}
        supportsWebAuthn={true}
        supportsConditionalMediation={() => Promise.resolve(false)}
        runPasskeyAuth={runPasskeyAuth}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("perc-login-sso-corp-oidc")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("perc-login-passkey"));

    await waitFor(() => {
      expect(screen.getByTestId("perc-login-passkey-error")).toBeDefined();
    });
    const alert = screen.getByTestId("perc-login-passkey-error");
    expect(alert.textContent).toContain("Passkey sign-in failed");
    expect(alert.textContent).not.toContain("internal secret detail from server");
    expect(screen.getByTestId("perc-login-submit")).toBeDefined();
    expect(screen.getByTestId("perc-login-sso-corp-oidc")).toBeDefined();
  });

  it("shows unavailable error when passkey options are rate limited", async () => {
    const fetchMock = makePasskeyFetch({ optionsStatus: 429 });
    vi.stubGlobal("fetch", fetchMock);
    const runPasskeyAuth = vi.fn();

    render(
      <LoginPage
        bootstrap={baseBootstrap}
        supportsWebAuthn={true}
        supportsConditionalMediation={() => Promise.resolve(false)}
        runPasskeyAuth={runPasskeyAuth}
      />,
    );
    fireEvent.click(screen.getByTestId("perc-login-passkey"));

    await waitFor(() => {
      expect(screen.getByTestId("perc-login-passkey-error").textContent).toContain(
        "not available right now",
      );
    });
    expect(runPasskeyAuth).not.toHaveBeenCalled();
    expect(screen.getByTestId("perc-login-form")).toBeDefined();
  });

  it("hides passkey sign-in when WebAuthn is unavailable", () => {
    render(
      <LoginPage
        bootstrap={baseBootstrap}
        supportsWebAuthn={false}
        supportsConditionalMediation={() => Promise.resolve(true)}
      />,
    );
    expect(screen.queryByTestId("perc-login-passkey")).toBeNull();
    const usernameInput = screen.getByTestId(
      "perc-login-username",
    ) as HTMLInputElement;
    expect(usernameInput.getAttribute("autocomplete")).toBe("username");
  });

  it("falls back to the safe default redirect when server returns an unsafe URL", async () => {
    const fetchMock = makePasskeyFetch({
      verifyBody: {
        authenticated: true,
        redirectUrl: "//evil.example/steal",
        message: "Sign-in successful.",
      },
    });
    vi.stubGlobal("fetch", fetchMock);
    const runPasskeyAuth = vi.fn().mockResolvedValue(fakeAssertion);
    const navigate = vi.fn();

    render(
      <LoginPage
        bootstrap={baseBootstrap}
        supportsWebAuthn={true}
        supportsConditionalMediation={() => Promise.resolve(false)}
        runPasskeyAuth={runPasskeyAuth}
        onNavigate={navigate}
      />,
    );
    fireEvent.click(screen.getByTestId("perc-login-passkey"));
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith("/cm/app/spa.jsp?entry=home");
    });
    expect(navigate).not.toHaveBeenCalledWith("//evil.example/steal");
  });
});
