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

import type { LoginSsoProvider } from "../../login/types";
import { withCmsContextPrefix } from "../paths";
import type { SsoProviderType } from "./types";

/** Structural slice of the login bootstrap the SSO href builders need. */
export interface SsoHrefBootstrap {
  defaultRedirect: string;
}

const PROVIDER_ID_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;

/**
 * Normalize a provider {@code type} value from the wire. Absent means OIDC (back-compat with
 * pre-#8981 payloads); unknown values are rejected (fail closed — no href is built for them).
 */
export function normalizeSsoProviderType(value: unknown): SsoProviderType | undefined {
  if (value == null || value === "") {
    return "OIDC";
  }
  if (typeof value !== "string") {
    return undefined;
  }
  const upper = value.trim().toUpperCase();
  return upper === "OIDC" || upper === "SAML" ? upper : undefined;
}

/** Parse the providers payload defensively; ignore malformed rows, ids, or types. */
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
    const type = normalizeSsoProviderType(rec.type);
    if (!id || !displayName || !PROVIDER_ID_PATTERN.test(id) || !type) {
      continue;
    }
    // Carry a configured display order (#9567) through; non-integer/absent values are dropped
    // so legacy payload shapes stay exact. Row order is the server's (already display-sorted);
    // sanitizing never reorders.
    const displayOrder =
      typeof rec.displayOrder === "number" && Number.isInteger(rec.displayOrder)
        ? rec.displayOrder
        : undefined;
    // Omit `type` for OIDC rows so pre-#8981 payloads/tests comparing exact shapes hold.
    out.push(
      type === "OIDC"
        ? { id, displayName, ...(displayOrder != null ? { displayOrder } : {}) }
        : { id, displayName, type, ...(displayOrder != null ? { displayOrder } : {}) },
    );
  }
  return out;
}

/**
 * SAML Service Provider metadata download path (#9123): {@code /auth/saml/{id}/metadata}.
 * The endpoint answers with {@code Content-Disposition: attachment}, so an anchor with
 * this href downloads the SP metadata XML without navigating away from Admin.
 */
export function ssoSamlSpMetadataPath(providerId: string): string {
  const encoded = encodeURIComponent(providerId);
  return withCmsContextPrefix(`/auth/saml/${encoded}/metadata`);
}

/**
 * OIDC back-channel logout endpoint path (#9192): {@code /auth/sso/{id}/backchannel-logout}.
 * Admins register this URL at the IdP as its back-channel logout URI; the endpoint accepts
 * IdP-initiated POSTs only (signed {@code logout_token}).
 */
export function ssoOidcBackChannelLogoutPath(providerId: string): string {
  const encoded = encodeURIComponent(providerId);
  return withCmsContextPrefix(`/auth/sso/${encoded}/backchannel-logout`);
}

/** Absolute back-channel logout URL for display/copy (browser origin + context-prefixed path). */
export function ssoOidcBackChannelLogoutUrl(providerId: string): string {
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "";
  return `${origin}${ssoOidcBackChannelLogoutPath(providerId)}`;
}

/**
 * OIDC front-channel logout endpoint path (#9563):
 * {@code /auth/sso/{id}/frontchannel-logout}. Admins register this URL at the IdP as its
 * front-channel logout URI; the IdP renders it in a browser iframe with {@code iss}/{@code sid}
 * query parameters (Front-Channel Logout 1.0).
 */
export function ssoOidcFrontChannelLogoutPath(providerId: string): string {
  const encoded = encodeURIComponent(providerId);
  return withCmsContextPrefix(`/auth/sso/${encoded}/frontchannel-logout`);
}

/** Absolute front-channel logout URL for display/copy (browser origin + context-prefixed path). */
export function ssoOidcFrontChannelLogoutUrl(providerId: string): string {
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "";
  return `${origin}${ssoOidcFrontChannelLogoutPath(providerId)}`;
}

/**
 * Public SP JWKS endpoint path (#9512): {@code /auth/sso/{id}/jwks}. Served without sign-in
 * (public key material only) so JWKS-URI based IdP registrations can consume it directly for
 * {@code private_key_jwt} client registration.
 */
export function ssoOidcSpJwksPath(providerId: string): string {
  const encoded = encodeURIComponent(providerId);
  return withCmsContextPrefix(`/auth/sso/${encoded}/jwks`);
}

/** Absolute SP JWKS URL for display/copy (browser origin + context-prefixed path). */
export function ssoOidcSpJwksUrl(providerId: string): string {
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "";
  return `${origin}${ssoOidcSpJwksPath(providerId)}`;
}

/** Protocol login-start path: OIDC {@code /auth/sso/{id}/login}, SAML {@code /auth/saml/{id}/login}. */
export function ssoLoginStartPath(providerId: string, providerType?: string): string {
  const encoded = encodeURIComponent(providerId);
  return providerType === "SAML"
    ? `/auth/saml/${encoded}/login`
    : `/auth/sso/${encoded}/login`;
}

/**
 * Build the SSO login-start URL preserving the requested post-login route
 * ({@code sys_redirect}) and selected locale (#8979 OIDC; #8981 adds SAML + linking).
 */
export function buildSsoLoginHref(
  providerId: string,
  bootstrap: SsoHrefBootstrap,
  locale: string,
  providerType?: string,
): string {
  const params = new URLSearchParams();
  params.set("sys_redirect", bootstrap.defaultRedirect);
  if (locale) {
    params.set("j_locale", locale);
  }
  return withCmsContextPrefix(
    `${ssoLoginStartPath(providerId, providerType)}?${params.toString()}`,
  );
}

/**
 * Build the account-linking handshake URL (#8981): same login start with
 * {@code perc_sso_link=1}; the server requires an authenticated CMS session and links the
 * validated IdP subject to it on callback, returning to the profile.
 */
export function buildSsoLinkHref(providerId: string, providerType?: string): string {
  const params = new URLSearchParams();
  params.set("perc_sso_link", "1");
  params.set("sys_redirect", "/cm/app/spa.jsp?entry=profile");
  return withCmsContextPrefix(
    `${ssoLoginStartPath(providerId, providerType)}?${params.toString()}`,
  );
}
