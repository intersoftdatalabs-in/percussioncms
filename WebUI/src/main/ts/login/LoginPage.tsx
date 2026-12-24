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

import React, { useEffect, useState } from "react";
import { BrandBar, BrandFooter } from "../ui-themes/components";
import { ThemeProvider } from "../ui-themes/ThemeProvider";
import { useTheme } from "../ui-themes/ThemeProvider";
import { i18nKeyAttr } from "../i18n/i18nDom";
import { ensureMkdLanguage, configureMkdLanguage } from "../i18n/mkdLanguage";
import { withCmsContextPrefix } from "../api/paths";
import { LOGIN_KEYS, t } from "./i18n";
import { LocaleSelect } from "./LocaleSelect";
import { ensureTmxLoaded } from "./tmxLoader";
import type {
  LocaleFormatBootstrap,
  LoginBootstrap,
  LoginSsoProvider,
} from "./types";
import styles from "./LoginPage.module.css";

/** Parse the providers payload defensively; ignore malformed rows or ids. */
export function sanitizeSsoProviders(payload: unknown): LoginSsoProvider[] {
  if (!payload || typeof payload !== "object") {
    return [];
  }
  const raw = (payload as { providers?: unknown }).providers;
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: LoginSsoProvider[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id.trim() : "";
    const displayName =
      typeof rec.displayName === "string" ? rec.displayName.trim() : "";
    if (!id || !displayName || !/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(id)) {
      continue;
    }
    out.push({ id, displayName });
  }
  return out;
}

/** Build the OIDC login-start URL (GET /auth/sso/{id}/login) preserving locale + redirect. */
export function buildSsoLoginHref(
  providerId: string,
  bootstrap: LoginBootstrap,
  locale: string,
): string {
  const params = new URLSearchParams();
  params.set("sys_redirect", bootstrap.defaultRedirect);
  if (locale) {
    params.set("j_locale", locale);
  }
  return withCmsContextPrefix(
    `/auth/sso/${encodeURIComponent(providerId)}/login?${params.toString()}`,
  );
}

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

export interface LoginPageProps {
  bootstrap: LoginBootstrap;
}

function LoginForm({ bootstrap }: LoginPageProps): React.ReactElement {
  const theme = useTheme();
  const [username, setUsername] = useState(bootstrap.username ?? "");
  const [password, setPassword] = useState("");
  const [locale, setLocale] = useState(
    bootstrap.selectedLocale || bootstrap.locales[0]?.name || "en-us",
  );
  const [tmxReady, setTmxReady] = useState(0);
  const [ssoProviders, setSsoProviders] = useState<LoginSsoProvider[]>([]);

  // Public enabled OIDC providers (GET /auth/sso/providers). Fail soft: the local
  // password form must stay usable when the endpoint is absent or returns an error.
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

           {/*
             Native form POST to existing /login servlet (multipart).
             Posted fields: j_username, j_password, j_locale, CSRF token,
             and sys_redirect. Do not convert to fetch/XHR — session cookie
             + redirect flow is server-owned.
           */}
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
                  bootstrap.autocomplete === "off" ? "off" : "username"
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

          {ssoProviders.length > 0 ? (
            <div className={styles.ssoSection} data-testid="perc-login-sso">
              {ssoProviders.map((provider) => (
                <a
                  key={provider.id}
                  className={styles.ssoButton}
                  href={buildSsoLoginHref(provider.id, bootstrap, locale)}
                  data-testid={`perc-login-sso-${provider.id}`}
                  {...i18nKeyAttr(LOGIN_KEYS.SSO_SIGN_IN_WITH)}
                >
                  {t(LOGIN_KEYS.SSO_SIGN_IN_WITH)} {provider.displayName}
                </a>
              ))}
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
export function LoginPage({ bootstrap }: LoginPageProps): React.ReactElement {
  return (
    <ThemeProvider data-testid="perc-login-theme">
      <LoginForm bootstrap={bootstrap} />
    </ThemeProvider>
  );
}
