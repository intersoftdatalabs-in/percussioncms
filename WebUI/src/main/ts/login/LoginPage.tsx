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

import React, { useEffect, useRef, useState } from "react";
import {
  browserSupportsWebAuthn,
  startAuthentication,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";
import { BrandBar, BrandFooter } from "../ui-themes/components";
import { ThemeProvider } from "../ui-themes/ThemeProvider";
import { useTheme } from "../ui-themes/ThemeProvider";
import { i18nKeyAttr } from "../i18n/i18nDom";
import { ensureMkdLanguage, configureMkdLanguage } from "../i18n/mkdLanguage";
import { withCmsContextPrefix } from "../api/paths";
import {
  buildSsoLoginHref,
  sanitizeSsoProviders,
} from "../api/sso/ssoProviders";
import { safeRedirectUrl } from "../auth/authClient";
import { LOGIN_KEYS, t } from "./i18n";
import { LocaleSelect } from "./LocaleSelect";
import { ensureTmxLoaded } from "./tmxLoader";
import type {
  LocaleFormatBootstrap,
  LoginBootstrap,
  LoginSsoProvider,
} from "./types";
import styles from "./LoginPage.module.css";

/**
 * SSO provider helpers live in {@code api/sso/ssoProviders} (#8981 shared with the profile
 * linking UI); re-exported here for existing login-page callers/tests.
 */
export { buildSsoLoginHref, sanitizeSsoProviders };

/** Well-known RTL primary language subtags (bootstrap may refine for selected locale). */
const RTL_PRIMARY = new Set(["ar", "he", "fa", "ur"]);

function textDirForLocale(
  code: string,
  bootstrapFormat?: LocaleFormatBootstrap | null,
): string {
  if (
    bootstrapFormat?.languageString === code &&
    bootstrapFormat.textDir
  ) {
    return bootstrapFormat.textDir;
  }
  const primary = code.split("-")[0]?.toLowerCase() ?? "";
  return RTL_PRIMARY.has(primary) ? "rtl" : "ltr";
}

function applyDocumentLocale(
  code: string,
  bootstrapFormat?: LocaleFormatBootstrap | null,
): void {
  document.documentElement.lang = code;
  document.documentElement.dir = textDirForLocale(code, bootstrapFormat);
}

/** Runner wrapper around navigator.credentials.get for passkey assertions. */
export type PasskeyAuthRunner = (
  optionsJSON: PublicKeyCredentialRequestOptionsJSON,
  options?: { useBrowserAutofill?: boolean },
) => Promise<AuthenticationResponseJSON>;

export interface LoginPageProps {
  bootstrap: LoginBootstrap;
  onNavigate?: (url: string) => void;
  runPasskeyAuth?: PasskeyAuthRunner;
  supportsWebAuthn?: boolean;
  supportsConditionalMediation?: () => Promise<boolean>;
}

interface PasskeyLoginOptionsResponse {
  challengeTxId: string;
  options: PublicKeyCredentialRequestOptionsJSON;
}

class LoginPasskeyError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message = "Passkey sign-in request failed") {
    super(message);
    this.name = "LoginPasskeyError";
    this.status = status;
    this.code = code;
  }
}

function defaultSupportsWebAuthn(): boolean {
  try {
    return browserSupportsWebAuthn();
  } catch {
    return false;
  }
}

function defaultConditionalMediationAvailable(): Promise<boolean> {
  try {
    if (typeof window === "undefined") {
      return Promise.resolve(false);
    }
    const pkc = (
      window as unknown as {
        PublicKeyCredential?: {
          isConditionalMediationAvailable?: () => Promise<boolean>;
        };
      }
    ).PublicKeyCredential;
    if (!pkc || typeof pkc.isConditionalMediationAvailable !== "function") {
      return Promise.resolve(false);
    }
    return Promise.resolve(pkc.isConditionalMediationAvailable());
  } catch {
    return Promise.resolve(false);
  }
}

function isAbortLike(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }
  const rec = err as { name?: unknown; code?: unknown };
  const name = typeof rec.name === "string" ? rec.name : "";
  const code = typeof rec.code === "string" ? rec.code : "";
  return (
    name === "AbortError" ||
    name === "NotAllowedError" ||
    code === "ERROR_CEREMONY_ABORTED" ||
    code === "ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY"
  );
}

function passkeyErrorKey(err: unknown): string {
  if (err instanceof LoginPasskeyError) {
    if (err.status === 423 || err.code === "MFA_LOCKED") {
      return LOGIN_KEYS.PASSKEY_LOCKED;
    }
    if (err.status === 429 || err.code === "RATE_LIMITED") {
      return LOGIN_KEYS.PASSKEY_UNAVAILABLE;
    }
    if (err.status === 401 || err.status === 403) {
      return LOGIN_KEYS.PASSKEY_FAILED;
    }
    return LOGIN_KEYS.PASSKEY_UNAVAILABLE;
  }
  if (isAbortLike(err)) {
    return LOGIN_KEYS.PASSKEY_CANCELLED;
  }
  return LOGIN_KEYS.PASSKEY_FAILED;
}

function LoginForm({
  bootstrap,
  onNavigate,
  runPasskeyAuth,
  supportsWebAuthn,
  supportsConditionalMediation,
}: LoginPageProps): React.ReactElement {
  const theme = useTheme();
  const [username, setUsername] = useState(bootstrap.username ?? "");
  const [password, setPassword] = useState("");
  const [locale, setLocale] = useState(
    bootstrap.selectedLocale || bootstrap.locales[0]?.name || "en-us",
  );
  const [tmxReady, setTmxReady] = useState(0);
  const [ssoProviders, setSsoProviders] = useState<LoginSsoProvider[]>([]);
  // Break-glass (#8981): under SSO_ONLY the local form starts hidden; the explicit
  // break-glass route (?percBreakGlass=1) opens it immediately. Server-side enforcement
  // (Admin role + configured flag) applies regardless of this visibility state.
  const ssoOnly = bootstrap.ssoOnly === true;
  const breakGlassAvailable = bootstrap.breakGlassAdminAvailable === true;
  const [breakGlassOpen, setBreakGlassOpen] = useState(
    bootstrap.breakGlassRoute === true,
  );
  const showLocalForm = !ssoOnly || breakGlassOpen;
  const webauthnSupported = supportsWebAuthn ?? defaultSupportsWebAuthn();
  const [conditionalSupported, setConditionalSupported] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);
  const conditionalStartedRef = useRef(false);

  const navigate =
    onNavigate ??
    ((url: string): void => {
      if (typeof window !== "undefined") {
        window.location.assign(url);
      }
    });
  const authRunner: PasskeyAuthRunner =
    runPasskeyAuth ??
    ((optionsJSON, options) =>
      startAuthentication({
        optionsJSON,
        useBrowserAutofill: Boolean(options?.useBrowserAutofill),
      }));

  const postLoginJson = async (
    path: string,
    body: Record<string, unknown>,
  ): Promise<Record<string, unknown>> => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-Requested-With": "XMLHttpRequest",
    };
    if (bootstrap.authCsrfToken) {
      headers["X-Perc-Auth-Csrf"] = bootstrap.authCsrfToken;
    }
    if (bootstrap.csrfTokenName && bootstrap.csrfTokenValue) {
      headers[bootstrap.csrfTokenName] = bootstrap.csrfTokenValue;
    }
    const res = await fetch(withCmsContextPrefix(path), {
      method: "POST",
      credentials: "same-origin",
      headers,
      body: JSON.stringify(body),
    });
    let parsed: Record<string, unknown> = {};
    try {
      const rawText = await res.text();
      if (rawText) {
        const obj: unknown = JSON.parse(rawText);
        if (obj && typeof obj === "object" && !Array.isArray(obj)) {
          parsed = obj as Record<string, unknown>;
        }
      }
    } catch {
      parsed = {};
    }
    if (!res.ok) {
      const code =
        typeof parsed.error === "string"
          ? parsed.error
          : typeof parsed.status === "string"
            ? parsed.status
            : "";
      throw new LoginPasskeyError(res.status, code);
    }
    return parsed;
  };

  const requestPasskeyOptions = async (
    usernameForRequest: string,
  ): Promise<PasskeyLoginOptionsResponse> => {
    const cleanUser = usernameForRequest.trim();
    const payload: Record<string, unknown> = cleanUser ? { username: cleanUser } : {};
    const res = await postLoginJson("/auth/login/passkey/options", payload);
    const challengeTxId =
      typeof res.challengeTxId === "string" ? res.challengeTxId.trim() : "";
    const optionsRaw = typeof res.optionsJson === "string" ? res.optionsJson : "";
    if (!challengeTxId || !optionsRaw) {
      throw new LoginPasskeyError(400, "INVALID_OPTIONS");
    }
    let parsedOptions: unknown;
    try {
      parsedOptions = JSON.parse(optionsRaw);
    } catch {
      throw new LoginPasskeyError(400, "INVALID_OPTIONS");
    }
    if (!parsedOptions || typeof parsedOptions !== "object") {
      throw new LoginPasskeyError(400, "INVALID_OPTIONS");
    }
    return {
      challengeTxId,
      options: parsedOptions as PublicKeyCredentialRequestOptionsJSON,
    };
  };

  const completePasskeySignIn = async (
    challengeTxId: string,
    assertion: AuthenticationResponseJSON,
  ): Promise<void> => {
    const res = await postLoginJson("/auth/login/passkey/verify", {
      challengeTxId,
      credentialJson: JSON.stringify(assertion),
      sys_redirect: bootstrap.defaultRedirect,
      j_locale: locale,
    });
    if (res.authenticated !== true) {
      throw new LoginPasskeyError(401, "PASSKEY_LOGIN_FAILED");
    }
    const redirectUrl = typeof res.redirectUrl === "string" ? res.redirectUrl : "";
    navigate(safeRedirectUrl(redirectUrl, bootstrap.defaultRedirect));
  };

  useEffect(() => {
    let active = true;
    if (!webauthnSupported) {
      setConditionalSupported(false);
      return () => {
        active = false;
      };
    }
    const probe = supportsConditionalMediation ?? defaultConditionalMediationAvailable;
    Promise.resolve(probe())
      .then((ok) => {
        if (active) {
          setConditionalSupported(Boolean(ok));
        }
      })
      .catch(() => {
        if (active) {
          setConditionalSupported(false);
        }
      });
    return () => {
      active = false;
    };
  }, [webauthnSupported, supportsConditionalMediation]);

  // Conditional mediation (autofill) when supported by the browser. Opportunistic:
  // cancelled/silent failures never surface an error or block password/SSO.
  useEffect(() => {
    if (!webauthnSupported || !conditionalSupported || conditionalStartedRef.current) {
      return undefined;
    }
    // Under SSO_ONLY (#8981) passkey autofill is a local credential path: do not start it
    // unless the break-glass route was explicitly requested.
    if (bootstrap.ssoOnly === true && bootstrap.breakGlassRoute !== true) {
      return undefined;
    }
    conditionalStartedRef.current = true;
    let cancelled = false;
    const start = async (): Promise<void> => {
      let gotAssertion = false;
      try {
        const { challengeTxId, options } = await requestPasskeyOptions("");
        if (cancelled) {
          return;
        }
        const assertion = await authRunner(options, { useBrowserAutofill: true });
        gotAssertion = true;
        if (cancelled) {
          return;
        }
        await completePasskeySignIn(challengeTxId, assertion);
      } catch (err) {
        if (!cancelled && gotAssertion && !isAbortLike(err)) {
          setPasskeyError(passkeyErrorKey(err));
        }
      }
    };
    void start();
    return () => {
      cancelled = true;
    };
    // Dependencies intentionally limited to capability flags: run once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webauthnSupported, conditionalSupported]);

  const onPasskeyClick = async (): Promise<void> => {
    if (passkeyBusy) {
      return;
    }
    setPasskeyError(null);
    setPasskeyBusy(true);
    try {
      const { challengeTxId, options } = await requestPasskeyOptions(username);
      const assertion = await authRunner(options, { useBrowserAutofill: false });
      await completePasskeySignIn(challengeTxId, assertion);
    } catch (err) {
      setPasskeyError(passkeyErrorKey(err));
    } finally {
      setPasskeyBusy(false);
    }
  };

  // Public enabled SSO providers — OIDC + SAML, type-tagged (#8981) — from
  // GET /auth/sso/providers. Fail soft: sign-in without SSO entries must stay usable when
  // the endpoint is absent or returns an error.
  useEffect(() => {
    let cancelled = false;
    if (typeof fetch !== "function") {
      return undefined;
    }
    const load = async (): Promise<void> => {
      try {
        const res = await fetch(withCmsContextPrefix("/auth/sso/providers"), {
          credentials: "same-origin",
          headers: { Accept: "application/json" },
        });
        if (!res.ok) {
          return;
        }
        const payload: unknown = await res.json();
        if (!cancelled) {
          setSsoProviders(sanitizeSsoProviders(payload));
        }
      } catch {
        // SSO unavailable / aborted; keep local sign-in only.
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const el = document.getElementById("perc-login-username");
    if (el instanceof HTMLInputElement) {
      el.focus();
    }
  }, []);

  const onLocaleChange = (next: string): void => {
    setLocale(next);
    applyDocumentLocale(next, bootstrap.localeFormat);
    ensureTmxLoaded(next)
      .then(() => {
        document.documentElement.lang = next;
        // Bump so labels re-read window.I18N after the new TMX bundle loads.
        setTmxReady((n) => n + 1);
      })
      .catch(() => {
        // Bundle unavailable; t() resolves to English fallback text after @.
      });
  };

  // Apply server-resolved format (dir, lang) on mount and when locale changes.
  useEffect(() => {
    applyDocumentLocale(locale, bootstrap.localeFormat);
  }, [locale, bootstrap.localeFormat]);

  // Opt-in @mkd/language correction triggers (third-party experiment).
  useEffect(() => {
    ensureMkdLanguage({ locale: () => locale });
  }, []);

  useEffect(() => {
    configureMkdLanguage({ locale: () => locale });
  }, [locale]);

  // Keep the browser tab title in sync with the selected locale chrome.
  useEffect(() => {
    document.title = `${t(LOGIN_KEYS.TITLE)} — Percussion CMS`;
  }, [locale, tmxReady]);

  return (
    <div
      className={styles.page}
      data-testid="perc-login-page"
      data-tmx-ready={tmxReady}
      data-text-dir={
        bootstrap.localeFormat?.languageString === locale
          ? bootstrap.localeFormat?.textDir ?? "ltr"
          : textDirForLocale(locale)
      }
    >
      <BrandBar />
      <main className={styles.main}>
        <div className={styles.card}>
          <div className={styles.logoWrap}>
            <img
              className={styles.logo}
              src={theme.brand.logoHorizontal}
              alt={`${theme.brand.publisher} logo`}
              width={220}
              height={48}
              data-testid="perc-login-logo"
            />
          </div>
          <h1
            className={`${styles.title} mkd-lang-target`}
            data-testid="perc-login-title"
            {...i18nKeyAttr(LOGIN_KEYS.TITLE)}
          >
            {t(LOGIN_KEYS.TITLE)}
          </h1>
          <p className={styles.subtitle}>{theme.brand.productName}</p>

          {showLocalForm ? (
            <>
           {/*
             Native form POST to existing /login servlet (multipart).
             Posted fields: j_username, j_password, j_locale, CSRF token,
             and sys_redirect. Do not convert to fetch/XHR — session cookie
             + redirect flow is server-owned.
           */}
          {ssoOnly && breakGlassAvailable ? (
            <p
              className={styles.breakGlassHint}
              data-testid="perc-login-break-glass-hint"
              {...i18nKeyAttr(LOGIN_KEYS.BREAK_GLASS_HINT)}
            >
              {t(LOGIN_KEYS.BREAK_GLASS_HINT)}
            </p>
          ) : null}
          <form
            id="loginform"
            name="loginform"
            method="post"
            encType="multipart/form-data"
            action={bootstrap.formAction || "/login"}
            autoComplete={bootstrap.autocomplete || "on"}
            data-testid="perc-login-form"
          >
            <input
              type="hidden"
              name={bootstrap.csrfTokenName}
              value={bootstrap.csrfTokenValue}
              data-testid="perc-login-csrf"
            />
            <input
              type="hidden"
              name="sys_redirect"
              value={bootstrap.defaultRedirect}
              data-testid="perc-login-redirect"
            />

            <div className={styles.formGroup}>
              <label
                className={styles.label}
                htmlFor="perc-login-username"
                {...i18nKeyAttr(LOGIN_KEYS.USERNAME)}
              >
                {t(LOGIN_KEYS.USERNAME)}
              </label>
              <input
                className={styles.input}
                type="text"
                id="perc-login-username"
                name="j_username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                tabIndex={1}
                autoComplete={
                  bootstrap.autocomplete === "off"
                    ? "off"
                    : webauthnSupported && conditionalSupported
                      ? "username webauthn"
                      : "username"
                }
                data-testid="perc-login-username"
                data-mkd-lang-ignore="1"
              />
            </div>

            <div className={styles.formGroup}>
              <label
                className={styles.label}
                htmlFor="perc-login-password"
                {...i18nKeyAttr(LOGIN_KEYS.PASSWORD)}
              >
                {t(LOGIN_KEYS.PASSWORD)}
              </label>
              <input
                className={styles.input}
                type="password"
                id="perc-login-password"
                name="j_password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                data-mkd-lang-ignore="1"
                tabIndex={2}
                autoComplete={
                  bootstrap.autocomplete === "off" ? "off" : "current-password"
                }
                data-testid="perc-login-password"
              />
            </div>

            <div className={styles.formGroup}>
              <label
                className={styles.label}
                htmlFor="perc-login-locale"
                {...i18nKeyAttr(LOGIN_KEYS.LOCALE)}
              >
                {t(LOGIN_KEYS.LOCALE)}
              </label>
              {/*
                Custom combobox with SVG flags (country-flag-icons). Native
                <select> cannot host HTML/SVG in options. Hidden j_locale
                field still posts with the multipart form.
              */}
              <LocaleSelect
                id="perc-login-locale"
                locales={bootstrap.locales}
                value={locale}
                onChange={onLocaleChange}
                name="j_locale"
                tabIndex={3}
                data-testid="perc-login-locale"
              />
            </div>

            <button
              type="submit"
              id="perc-login-button"
              className={styles.submit}
              data-testid="perc-login-submit"
              {...i18nKeyAttr(LOGIN_KEYS.SUBMIT)}
            >
              {t(LOGIN_KEYS.SUBMIT)}
            </button>
          </form>
            </>
          ) : null}

          {webauthnSupported && showLocalForm ? (
            <div
              className={styles.passkeySection}
              data-testid="perc-login-passkey-section"
            >
              <button
                type="button"
                className={styles.passkeyButton}
                onClick={() => {
                  void onPasskeyClick();
                }}
                disabled={passkeyBusy}
                aria-busy={passkeyBusy}
                data-testid="perc-login-passkey"
                {...i18nKeyAttr(LOGIN_KEYS.PASSKEY_SIGN_IN)}
              >
                {passkeyBusy
                  ? t(LOGIN_KEYS.PASSKEY_SIGNING_IN)
                  : t(LOGIN_KEYS.PASSKEY_SIGN_IN)}
              </button>
              {passkeyError ? (
                <div
                  className={styles.passkeyError}
                  role="alert"
                  aria-live="assertive"
                  data-testid="perc-login-passkey-error"
                  {...i18nKeyAttr(passkeyError)}
                >
                  {t(passkeyError)}
                </div>
              ) : null}
            </div>
          ) : null}

          {ssoProviders.length > 0 ? (
            <div className={styles.ssoSection} data-testid="perc-login-sso">
              {ssoProviders.map((provider) => (
                <a
                  key={provider.id}
                  className={styles.ssoButton}
                  href={buildSsoLoginHref(
                    provider.id,
                    bootstrap,
                    locale,
                    provider.type,
                  )}
                  data-testid={`perc-login-sso-${provider.id}`}
                  {...i18nKeyAttr(LOGIN_KEYS.SSO_SIGN_IN_WITH)}
                >
                  {t(LOGIN_KEYS.SSO_SIGN_IN_WITH)} {provider.displayName}
                </a>
              ))}
            </div>
          ) : null}

          {ssoOnly && breakGlassAvailable && !breakGlassOpen ? (
            <div className={styles.passkeySection}>
              <button
                type="button"
                className={styles.passkeyButton}
                onClick={() => setBreakGlassOpen(true)}
                data-testid="perc-login-break-glass"
                {...i18nKeyAttr(LOGIN_KEYS.BREAK_GLASS_SIGN_IN)}
              >
                {t(LOGIN_KEYS.BREAK_GLASS_SIGN_IN)}
              </button>
            </div>
          ) : null}

          {ssoOnly && !breakGlassAvailable ? (
            <div
              className={styles.ssoOnlyNotice}
              role="status"
              data-testid="perc-login-sso-only-notice"
              {...i18nKeyAttr(LOGIN_KEYS.SSO_ONLY_NOTICE)}
            >
              {t(LOGIN_KEYS.SSO_ONLY_NOTICE)}
            </div>
          ) : null}

          <div className={styles.recoveryRow}>
            <a
              href={withCmsContextPrefix("/auth/forgot-username")}
              className={styles.recoveryLink}
              data-testid="perc-login-forgot-username"
              {...i18nKeyAttr(LOGIN_KEYS.FORGOT_USERNAME)}
            >
              {t(LOGIN_KEYS.FORGOT_USERNAME)}
            </a>
            <span className={styles.recoverySep} aria-hidden="true">
              ·
            </span>
            <a
              href={withCmsContextPrefix("/auth/forgot-password")}
              className={styles.recoveryLink}
              // mkd-code-review[secrets.heuristic]: adjudicated FP (issue #52, precedent #6481) - React DOM/test ID, not credential material.
              data-testid="perc-login-forgot-password"
              {...i18nKeyAttr(LOGIN_KEYS.FORGOT_PASSWORD)}
            >
              {t(LOGIN_KEYS.FORGOT_PASSWORD)}
            </a>
          </div>

          {bootstrap.error ? (
            <div
              className={styles.error}
              role="alert"
              data-testid="perc-login-error"
            >
              {bootstrap.error}
            </div>
          ) : null}
        </div>
      </main>
      <BrandFooter />
    </div>
  );
}

/**
 * Product front-door login page (React). Posts credentials to the existing
 * {@code /login} servlet — no parallel auth API.
 */
export function LoginPage({
  bootstrap,
  onNavigate,
  runPasskeyAuth,
  supportsWebAuthn,
  supportsConditionalMediation,
}: LoginPageProps): React.ReactElement {
  return (
    <ThemeProvider data-testid="perc-login-theme">
      <LoginForm
        bootstrap={bootstrap}
        onNavigate={onNavigate}
        runPasskeyAuth={runPasskeyAuth}
        supportsWebAuthn={supportsWebAuthn}
        supportsConditionalMediation={supportsConditionalMediation}
      />
    </ThemeProvider>
  );
}
