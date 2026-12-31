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

import { describe, expect, it } from "vitest";
import {
  buildSsoLinkHref,
  buildSsoLoginHref,
  normalizeSsoProviderType,
  sanitizeSsoProviders,
  ssoLoginStartPath,
  ssoOidcBackChannelLogoutPath,
  ssoOidcFrontChannelLogoutPath,
  ssoOidcFrontChannelLogoutUrl,
  ssoSamlSpMetadataPath,
} from "../../../../main/ts/api/sso/ssoProviders";

function parseHref(href: string): URL {
  return new URL(href, "http://localhost");
}

describe("normalizeSsoProviderType (#9128 direct behavioral tests)", () => {
  it("defaults absent values to OIDC for pre-#8981 payloads", () => {
    expect(normalizeSsoProviderType(undefined)).toBe("OIDC");
    expect(normalizeSsoProviderType(null)).toBe("OIDC");
    expect(normalizeSsoProviderType("")).toBe("OIDC");
  });

  it("accepts OIDC/SAML case-insensitively with surrounding whitespace trimmed", () => {
    expect(normalizeSsoProviderType("oidc")).toBe("OIDC");
    expect(normalizeSsoProviderType("  SAML  ")).toBe("SAML");
    expect(normalizeSsoProviderType("Saml")).toBe("SAML");
  });

  it("fails closed on unknown or non-string values", () => {
    expect(normalizeSsoProviderType("oauth2")).toBeUndefined();
    expect(normalizeSsoProviderType(42)).toBeUndefined();
    expect(normalizeSsoProviderType({ type: "SAML" })).toBeUndefined();
    expect(normalizeSsoProviderType(true)).toBeUndefined();
  });
});

describe("sanitizeSsoProviders (#9128 direct behavioral tests)", () => {
  it("keeps valid OIDC rows without a type key and SAML rows with type", () => {
    const out = sanitizeSsoProviders({
      providers: [
        { id: " okta ", displayName: " Okta SSO ", type: "OIDC" },
        { id: "shibboleth", displayName: "Shibboleth", type: "saml" },
        { id: "legacy", displayName: "Legacy IdP" },
      ],
    });

    expect(out).toEqual([
      { id: "okta", displayName: "Okta SSO" },
      { id: "shibboleth", displayName: "Shibboleth", type: "SAML" },
      { id: "legacy", displayName: "Legacy IdP" },
    ]);
    // OIDC rows omit `type` entirely so pre-#8981 exact-shape consumers hold.
    expect(out[0]).not.toHaveProperty("type");
    expect(out[2]).not.toHaveProperty("type");
  });

  it("skips rows with missing, blank, malformed, or wrongly typed fields", () => {
    const out = sanitizeSsoProviders({
      providers: [
        { displayName: "No id", type: "OIDC" },
        { id: "no-name", type: "OIDC" },
        { id: "   ", displayName: "Blank id", type: "OIDC" },
        { id: "blank-name", displayName: "  ", type: "OIDC" },
        { id: 42, displayName: "Numeric id", type: "OIDC" },
        { id: "1starts-digit", displayName: "Bad id", type: "OIDC" },
        { id: "has space", displayName: "Spaced id", type: "OIDC" },
        { id: "has/slash", displayName: "Slashed id", type: "OIDC" },
        { id: "x".repeat(65), displayName: "Too long", type: "OIDC" },
        { id: "unknown", displayName: "Unknown type", type: "oauth" },
        null,
        42,
        "not-a-row",
        { id: "good_one.1-2", displayName: "Good", type: "OIDC" },
      ],
    });

    expect(out).toEqual([{ id: "good_one.1-2", displayName: "Good" }]);
  });

  it("accepts a 64-character provider id (pattern upper bound)", () => {
    const id = `a${"b".repeat(63)}`;
    expect(id).toHaveLength(64);

    const out = sanitizeSsoProviders({
      providers: [{ id, displayName: "Boundary", type: "SAML" }],
    });

    expect(out).toEqual([{ id, displayName: "Boundary", type: "SAML" }]);
  });

  it("carries integer displayOrder through and preserves server row order (#9567)", () => {
    const out = sanitizeSsoProviders({
      providers: [
        { id: "zzz-first", displayName: "First", type: "OIDC", displayOrder: 10 },
        { id: "aaa-second", displayName: "Second", type: "SAML", displayOrder: 20 },
        { id: "mid-fraction", displayName: "Fraction", type: "OIDC", displayOrder: 1.5 },
        { id: "mid-string", displayName: "String", type: "OIDC", displayOrder: "5" },
        { id: "tail-unordered", displayName: "Tail", type: "OIDC" },
      ],
    });

    // Server order is preserved verbatim (sanitize never re-sorts); only integer orders ride
    // along — fractional/string/absent values drop the key, keeping legacy shapes exact.
    expect(out).toEqual([
      { id: "zzz-first", displayName: "First", displayOrder: 10 },
      { id: "aaa-second", displayName: "Second", type: "SAML", displayOrder: 20 },
      { id: "mid-fraction", displayName: "Fraction" },
      { id: "mid-string", displayName: "String" },
      { id: "tail-unordered", displayName: "Tail" },
    ]);
  });

  it("returns an empty list for malformed payloads", () => {
    expect(sanitizeSsoProviders(null)).toEqual([]);
    expect(sanitizeSsoProviders(undefined)).toEqual([]);
    expect(sanitizeSsoProviders("providers")).toEqual([]);
    expect(sanitizeSsoProviders({})).toEqual([]);
    expect(sanitizeSsoProviders({ providers: "nope" })).toEqual([]);
    expect(sanitizeSsoProviders({ providers: [null, 1, "x"] })).toEqual([]);
  });
});

describe("SSO href builders (#9128 direct behavioral tests)", () => {
  it("builds the SAML SP metadata path with the provider id encoded", () => {
    expect(ssoSamlSpMetadataPath("shibboleth")).toBe(
      "/auth/saml/shibboleth/metadata",
    );
    expect(ssoSamlSpMetadataPath("my idp/sub")).toBe(
      "/auth/saml/my%20idp%2Fsub/metadata",
    );
  });

  it("builds OIDC login start by default and SAML only for the exact SAML type", () => {
    expect(ssoLoginStartPath("okta")).toBe("/auth/sso/okta/login");
    expect(ssoLoginStartPath("okta", "OIDC")).toBe("/auth/sso/okta/login");
    expect(ssoLoginStartPath("shib", "SAML")).toBe("/auth/saml/shib/login");
    // Lowercase is not the canonical wire type, so it falls back to OIDC.
    expect(ssoLoginStartPath("shib", "saml")).toBe("/auth/sso/shib/login");
    expect(ssoLoginStartPath("my idp", "SAML")).toBe(
      "/auth/saml/my%20idp/login",
    );
  });

  it("builds the login href preserving sys_redirect and locale", () => {
    const href = buildSsoLoginHref(
      "okta",
      { defaultRedirect: "/cm/app/spa.jsp?entry=home&x=1" },
      "fr",
    );
    const url = parseHref(href);

    expect(url.pathname).toBe("/auth/sso/okta/login");
    expect(url.searchParams.get("sys_redirect")).toBe(
      "/cm/app/spa.jsp?entry=home&x=1",
    );
    expect(url.searchParams.get("j_locale")).toBe("fr");
  });

  it("omits j_locale when no locale is selected and uses the SAML start path for SAML", () => {
    const url = parseHref(
      buildSsoLoginHref("shib", { defaultRedirect: "/home" }, "", "SAML"),
    );

    expect(url.pathname).toBe("/auth/saml/shib/login");
    expect(url.searchParams.get("sys_redirect")).toBe("/home");
    expect(url.searchParams.has("j_locale")).toBe(false);
  });

  it("builds the account-linking href with perc_sso_link and the profile redirect", () => {
    const oidc = parseHref(buildSsoLinkHref("okta"));
    expect(oidc.pathname).toBe("/auth/sso/okta/login");
    expect(oidc.searchParams.get("perc_sso_link")).toBe("1");
    expect(oidc.searchParams.get("sys_redirect")).toBe(
      "/cm/app/spa.jsp?entry=profile",
    );

    const saml = parseHref(buildSsoLinkHref("shib", "SAML"));
    expect(saml.pathname).toBe("/auth/saml/shib/login");
    expect(saml.searchParams.get("perc_sso_link")).toBe("1");
    expect(saml.searchParams.get("sys_redirect")).toBe(
      "/cm/app/spa.jsp?entry=profile",
    );
  });

  it("builds front-channel and back-channel logout paths side by side (#9563)", () => {
    expect(ssoOidcFrontChannelLogoutPath("okta")).toBe(
      "/auth/sso/okta/frontchannel-logout",
    );
    expect(ssoOidcBackChannelLogoutPath("okta")).toBe(
      "/auth/sso/okta/backchannel-logout",
    );
    expect(ssoOidcFrontChannelLogoutPath("my idp/sub")).toBe(
      "/auth/sso/my%20idp%2Fsub/frontchannel-logout",
    );
    expect(ssoOidcFrontChannelLogoutUrl("okta")).toContain(
      "/auth/sso/okta/frontchannel-logout",
    );
  });
});
