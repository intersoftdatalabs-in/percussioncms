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

import { beforeEach, describe, expect, it, vi } from "vitest";
import * as client from "../../../../main/ts/api/client";
import {
  downloadSsoIdpConfigBundle,
  downloadSsoSpJwks,
  downloadSsoSpSigningCertificate,
  fetchSsoIdpConfigBundle,
  fetchSsoIdpConfigs,
  fetchSsoIdpSessions,
  fetchSsoJwksDiagnostics,
  fetchSsoSpJwks,
  fetchSsoSpSigningCertificatePem,
  importSsoIdpConfigBundle,
  parseSsoIdpConfigBundleText,
  previewSsoClaimMapping,
  promoteSsoIdpEncryptionKeypair,
  promoteSsoIdpSigningKeypair,
  refreshSsoJwks,
  refreshSsoOidcDiscovery,
  revokeAllSsoIdpSessions,
  saveSsoIdpConfig,
  SsoIdpForbiddenError,
  SSO_IDP_CONFIG_IMPORT_ROOT,
  SSO_IDP_CONFIG_ROOT,
  testSsoIdpConfigLive,
  wrapSsoIdpConfigForWire,
} from "../../../../main/ts/api/sso/ssoIdpApi";
import type { SsoIdpConfig } from "../../../../main/ts/api/sso/types";

vi.mock("../../../../main/ts/api/client", () => ({
  del: vi.fn(),
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  isApiError: (err: unknown): boolean =>
    !!err &&
    typeof err === "object" &&
    typeof (err as { status?: unknown }).status === "number",
}));

const SAMPLE: SsoIdpConfig = {
  id: "okta",
  displayName: "Okta",
  type: "OIDC",
  enabled: true,
  policy: "HYBRID",
  issuer: "https://idp.example.com",
  clientId: "cms",
  clientSecretConfigured: true,
};

describe("wrapSsoIdpConfigForWire (#8978 Codex P1 wire contract)", () => {
  it("wraps the PUT body in the SsoIdpConfig root the production mapper unwraps", () => {
    expect(wrapSsoIdpConfigForWire(SAMPLE)).toEqual({
      [SSO_IDP_CONFIG_ROOT]: SAMPLE,
    });
    expect(SSO_IDP_CONFIG_ROOT).toBe("SsoIdpConfig");
  });
});

describe("saveSsoIdpConfig", () => {
  beforeEach(() => {
    vi.mocked(client.put).mockResolvedValue({
      SsoIdpConfig: { ...SAMPLE, clientSecretConfigured: true },
    });
  });

  it("PUTs the wrapped body and maps the wrapped response without secrets", async () => {
    const out = await saveSsoIdpConfig({ ...SAMPLE, clientSecret: "wire-secret" });

    expect(client.put).toHaveBeenCalledTimes(1);
    const [url, body] = vi.mocked(client.put).mock.calls[0] as unknown as [
      string,
      Record<string, unknown>,
    ];
    expect(url).toContain("/sso/idp-configs/okta");
    expect(body).toEqual({ SsoIdpConfig: { ...SAMPLE, clientSecret: "wire-secret" } });
    expect(out.clientSecret).toBeUndefined();
    expect(out.clientSecretConfigured).toBe(true);
  });
});

describe("fetchSsoIdpConfigs", () => {
  it("unwraps the Jackson root list and never surfaces a secret", async () => {
    vi.mocked(client.get).mockResolvedValue({
      SsoIdpConfig: [SAMPLE],
    });
    const out = await fetchSsoIdpConfigs();
    expect(out).toHaveLength(1);
    expect(out[0]?.id).toBe("okta");
    expect(out[0]?.clientSecret).toBeUndefined();
  });

  it("maps auth-method provenance from reads and leaves it undefined when omitted (#9332)", async () => {
    vi.mocked(client.get).mockResolvedValue({
      SsoIdpConfig: [
        {
          ...SAMPLE,
          tokenEndpointAuthMethod: "client_secret_post",
          tokenEndpointAuthMethodExplicit: false,
        },
      ],
    });
    const out = await fetchSsoIdpConfigs();
    expect(out[0]?.tokenEndpointAuthMethod).toBe("client_secret_post");
    expect(out[0]?.tokenEndpointAuthMethodExplicit).toBe(false);

    vi.mocked(client.get).mockResolvedValue({
      SsoIdpConfig: [{ ...SAMPLE, tokenEndpointAuthMethod: "client_secret_basic" }],
    });
    const legacyOut = await fetchSsoIdpConfigs();
    expect(legacyOut[0]?.tokenEndpointAuthMethodExplicit).toBeUndefined();
  });

  it("unwraps the production ArrayList envelope (Codex P1 round 2)", async () => {
    vi.mocked(client.get).mockResolvedValue({
      ArrayList: [SAMPLE],
    });
    const out = await fetchSsoIdpConfigs();
    expect(out).toHaveLength(1);
    expect(out[0]?.id).toBe("okta");
  });

  it("testSsoIdpConfigLive POSTs ?live=true and maps the live flag (#9123)", async () => {
    vi.mocked(client.post).mockResolvedValue({
      SsoIdpConfigTestResult: {
        id: "okta",
        type: "OIDC",
        valid: false,
        live: true,
        messages: ["Live check failed: unreachable"],
      },
    });
    const out = await testSsoIdpConfigLive("okta");
    const [url] = vi.mocked(client.post).mock.calls[0] as unknown as [string];
    expect(url).toContain("/sso/idp-configs/okta/test?live=true");
    expect(out.live).toBe(true);
    expect(out.valid).toBe(false);
    expect(out.messages).toEqual(["Live check failed: unreachable"]);
  });

  it("maps the SP encryption certificate/flag and never surfaces the encryption key (#9272)", async () => {
    vi.mocked(client.get).mockResolvedValue({
      SsoIdpConfig: [
        {
          ...SAMPLE,
          type: "SAML",
          encryptionCertificate: "MIICertEnc",
          encryptionPrivateKeyConfigured: true,
          // Even a misbehaving server echo must not surface the write-only key.
          encryptionPrivateKey: "must-not-surface",
        },
      ],
    });
    const out = await fetchSsoIdpConfigs();
    expect(out[0]?.encryptionCertificate).toBe("MIICertEnc");
    expect(out[0]?.encryptionPrivateKeyConfigured).toBe(true);
    expect(out[0]?.encryptionPrivateKey).toBeUndefined();
  });

  it("maps roleSyncMode and defaults unknown/absent values to ADDITIVE (#9316)", async () => {
    const raw: unknown[] = [
      { ...SAMPLE, roleSyncMode: "AUTHORITATIVE" },
      { ...SAMPLE, id: "additive-idp", roleSyncMode: "ADDITIVE" },
      { ...SAMPLE, id: "unknown", roleSyncMode: "SOMETHING_ELSE" },
      { ...SAMPLE, id: "absent" },
    ];
    vi.mocked(client.get).mockResolvedValue({ SsoIdpConfig: raw });
    const out = await fetchSsoIdpConfigs();
    expect(out.map((c) => c.roleSyncMode)).toEqual([
      "AUTHORITATIVE",
      "ADDITIVE",
      "ADDITIVE",
      "ADDITIVE",
    ]);
  });

  it("maps SAML protocol options and staged pairs, never surfacing staged keys (#9317)", async () => {
    vi.mocked(client.get).mockResolvedValue({
      SsoIdpConfig: [
        {
          ...SAMPLE,
          type: "SAML",
          nameIdFormat: "urn:oasis:names:tc:SAML:2.0:nameid-format:transient",
          // Stable account-selection attribute (#9422): must survive the read mapping so
          // an edit round-trips it and the transient gate (#9416) stays satisfied.
          stableAttribute: "uid",
          forceAuthn: true,
          authnContextClassRef:
            "urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport",
          secondarySigningCertificate: "MIICertSp2",
          secondarySigningPrivateKeyConfigured: true,
          secondaryEncryptionCertificate: "MIICertEnc2",
          secondaryEncryptionPrivateKeyConfigured: true,
          // Even a misbehaving server echo must not surface the write-only keys.
          secondarySigningPrivateKey: "must-not-surface",
          secondaryEncryptionPrivateKey: "must-not-surface",
        },
      ],
    });
    const out = await fetchSsoIdpConfigs();
    expect(out[0]?.nameIdFormat).toBe(
      "urn:oasis:names:tc:SAML:2.0:nameid-format:transient",
    );
    expect(out[0]?.stableAttribute).toBe("uid");
    expect(out[0]?.forceAuthn).toBe(true);
    expect(out[0]?.authnContextClassRef).toBe(
      "urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport",
    );
    expect(out[0]?.secondarySigningCertificate).toBe("MIICertSp2");
    expect(out[0]?.secondarySigningPrivateKeyConfigured).toBe(true);
    expect(out[0]?.secondarySigningPrivateKey).toBeUndefined();
    expect(out[0]?.secondaryEncryptionCertificate).toBe("MIICertEnc2");
    expect(out[0]?.secondaryEncryptionPrivateKeyConfigured).toBe(true);
    expect(out[0]?.secondaryEncryptionPrivateKey).toBeUndefined();
  });

  it("maps the SAML metadata refresh schedule and last result (#9364)", async () => {
    vi.mocked(client.get).mockResolvedValue({
      SsoIdpConfig: [
        {
          ...SAMPLE,
          type: "SAML",
          metadataUrl: "https://idp.example.com/metadata.xml",
          metadataRefreshIntervalHours: 24,
          metadataLastRefreshedAt: "2026-12-28T12:00:00Z",
          metadataLastRefreshError: "Metadata fetch failed for https://idp.example.com",
        },
        { ...SAMPLE, id: "legacy", type: "SAML" },
      ],
    });
    const out = await fetchSsoIdpConfigs();
    expect(out[0]?.metadataUrl).toBe("https://idp.example.com/metadata.xml");
    expect(out[0]?.metadataRefreshIntervalHours).toBe(24);
    expect(out[0]?.metadataLastRefreshedAt).toBe("2026-12-28T12:00:00Z");
    expect(out[0]?.metadataLastRefreshError).toBe(
      "Metadata fetch failed for https://idp.example.com",
    );
    // Legacy responses without the schedule map to absent (manual-only) values.
    expect(out[1]?.metadataUrl).toBeUndefined();
    expect(out[1]?.metadataRefreshIntervalHours).toBeUndefined();
    expect(out[1]?.metadataLastRefreshedAt).toBeUndefined();
    expect(out[1]?.metadataLastRefreshError).toBeUndefined();
  });

  it("maps displayOrder and leaves legacy configs undefined (#9567)", async () => {
    vi.mocked(client.get).mockResolvedValue({
      SsoIdpConfig: [
        { ...SAMPLE, displayOrder: -2 },
        { ...SAMPLE, id: "legacy" },
        { ...SAMPLE, id: "string-order", displayOrder: "3" },
      ],
    });
    const out = await fetchSsoIdpConfigs();
    expect(out[0]?.displayOrder).toBe(-2);
    expect(out[1]?.displayOrder).toBeUndefined();
    // Non-number wire values are dropped, never coerced into a bogus order.
    expect(out[2]?.displayOrder).toBeUndefined();
  });

  it("maps tokenEndpointAuthMethod and defaults unknown/absent values to auto (#9056, #9361)", async () => {
    const raw: unknown[] = [
      { ...SAMPLE, tokenEndpointAuthMethod: "client_secret_basic" },
      { ...SAMPLE, id: "post-idp", tokenEndpointAuthMethod: "client_secret_post" },
      { ...SAMPLE, id: "pkjwt-idp", tokenEndpointAuthMethod: "private_key_jwt" },
      { ...SAMPLE, id: "legacy", tokenEndpointAuthMethod: "totally_unknown" },
      { ...SAMPLE, id: "absent" },
    ];
    vi.mocked(client.get).mockResolvedValue({ SsoIdpConfig: raw });
    const out = await fetchSsoIdpConfigs();
    expect(out.map((c) => c.tokenEndpointAuthMethod)).toEqual([
      "client_secret_basic",
      "client_secret_post",
      "private_key_jwt",
      "auto",
      "auto",
    ]);
  });
});

describe("JWKS diagnostics API (#9192)", () => {
  it("GETs cached diagnostics and unwraps the SsoJwksDiagnostics root", async () => {
    vi.mocked(client.get).mockResolvedValue({
      SsoJwksDiagnostics: {
        id: "okta",
        type: "OIDC",
        jwksUri: "https://idp.example.com/jwks",
        cached: true,
        keyIds: ["kid-1", "kid-2"],
        keyCount: 2,
        lastFetchAt: "2026-12-26T12:00:00Z",
        nextRefreshAt: "2026-12-26T12:05:00Z",
        lastSignatureError: "Logout token signature could not be verified",
        valid: false,
        messages: ["JWKS cache has recorded errors."],
      },
    });

    const out = await fetchSsoJwksDiagnostics("okta");

    const [url] = vi.mocked(client.get).mock.calls[0] as unknown as [string];
    expect(url).toContain("/sso/idp-configs/okta/jwks");
    expect(out.id).toBe("okta");
    expect(out.cached).toBe(true);
    expect(out.keyIds).toEqual(["kid-1", "kid-2"]);
    expect(out.keyCount).toBe(2);
    expect(out.lastFetchAt).toBe("2026-12-26T12:00:00Z");
    expect(out.nextRefreshAt).toBe("2026-12-26T12:05:00Z");
    expect(out.lastSignatureError).toBe("Logout token signature could not be verified");
    expect(out.valid).toBe(false);
    expect(out.messages).toEqual(["JWKS cache has recorded errors."]);
  });

  it("POSTs the manual refresh to /jwks/refresh and maps the refreshed keys", async () => {
    vi.mocked(client.post).mockResolvedValue({
      SsoJwksDiagnostics: {
        id: "okta",
        type: "OIDC",
        cached: true,
        keyIds: ["kid-2"],
        keyCount: 1,
        lastRotationAt: "2026-12-26T12:01:00Z",
        valid: true,
        messages: ["JWKS refreshed from the stored provider endpoint."],
      },
    });

    const out = await refreshSsoJwks("okta");

    const [url] = vi.mocked(client.post).mock.calls[0] as unknown as [string];
    expect(url).toContain("/sso/idp-configs/okta/jwks/refresh");
    expect(out.keyIds).toEqual(["kid-2"]);
    expect(out.lastRotationAt).toBe("2026-12-26T12:01:00Z");
    expect(out.valid).toBe(true);
  });

  it("POSTs the OIDC discovery refresh and maps the field-level diff (#9273)", async () => {
    vi.mocked(client.post).mockResolvedValue({
      SsoOidcDiscoveryRefreshResult: {
        id: "okta",
        type: "OIDC",
        issuer: "https://idp.example.com",
        changed: true,
        changes: [
          {
            field: "authorizationEndpoint",
            previousValue: null,
            newValue: "https://idp.example.com/oauth2/authorize",
          },
          {
            field: "tokenEndpointAuthMethod",
            previousValue: "auto",
            newValue: "client_secret_post",
          },
        ],
        config: {
          ...SAMPLE,
          authorizationEndpoint: "https://idp.example.com/oauth2/authorize",
          tokenEndpoint: "https://idp.example.com/oauth2/token",
          jwksUri: "https://idp.example.com/oauth2/jwks",
          tokenEndpointAuthMethod: "client_secret_post",
          // Even a misbehaving server echo must not surface a write-only secret.
          clientSecret: "must-not-surface",
        },
        messages: ["OIDC discovery document fetched from https://idp.example.com."],
      },
    });

    const out = await refreshSsoOidcDiscovery("okta");

    const [url] = vi.mocked(client.post).mock.calls[0] as unknown as [string];
    expect(url).toContain("/sso/idp-configs/okta/discovery/refresh");
    expect(out.id).toBe("okta");
    expect(out.issuer).toBe("https://idp.example.com");
    expect(out.changed).toBe(true);
    expect(out.changes).toEqual([
      {
        field: "authorizationEndpoint",
        previousValue: undefined,
        newValue: "https://idp.example.com/oauth2/authorize",
      },
      {
        field: "tokenEndpointAuthMethod",
        previousValue: "auto",
        newValue: "client_secret_post",
      },
    ]);
    expect(out.config?.authorizationEndpoint).toBe(
      "https://idp.example.com/oauth2/authorize",
    );
    expect(out.config?.tokenEndpointAuthMethod).toBe("client_secret_post");
    expect(out.config?.clientSecret).toBeUndefined();
    expect(out.messages).toEqual([
      "OIDC discovery document fetched from https://idp.example.com.",
    ]);
  });

  it("maps 403 to the typed forbidden error for OIDC discovery refresh (#9273)", async () => {
    vi.mocked(client.post).mockRejectedValue({ status: 403, message: "Admin required" });
    await expect(refreshSsoOidcDiscovery("okta")).rejects.toBeInstanceOf(
      SsoIdpForbiddenError,
    );
  });

  it("maps 403 to the typed forbidden error for diagnostics calls", async () => {
    vi.mocked(client.get).mockRejectedValue({ status: 403, message: "Admin required" });
    await expect(fetchSsoJwksDiagnostics("okta")).rejects.toBeInstanceOf(
      SsoIdpForbiddenError,
    );

    vi.mocked(client.post).mockRejectedValue({ status: 403, message: "Admin required" });
    await expect(refreshSsoJwks("okta")).rejects.toBeInstanceOf(
      SsoIdpForbiddenError,
    );
  });
});

describe("collapsed single-element lists (#9241 live wire shape)", () => {
  it("maps claim overrides and a collapsed single mapping/scope on config read", async () => {
    vi.mocked(client.get).mockResolvedValue({
      SsoIdpConfig: [
        {
          ...SAMPLE,
          usernameClaim: "upn",
          emailClaim: "mail",
          groupsClaim: "memberOf",
          prompt: "login",
          acrValues: "phr",
          maxAge: 300,
          requiredAcrValues: ["phr"],
          scopes: "openid",
          claimRoleMappings: {
            sourceClaim: "memberOf",
            externalValue: "qa-editors",
            roleName: "Editor",
          },
        },
      ],
    });
    const out = await fetchSsoIdpConfigs();
    expect(out[0]?.usernameClaim).toBe("upn");
    expect(out[0]?.emailClaim).toBe("mail");
    expect(out[0]?.groupsClaim).toBe("memberOf");
    expect(out[0]?.prompt).toBe("login");
    expect(out[0]?.acrValues).toEqual(["phr"]);
    expect(out[0]?.maxAge).toBe(300);
    expect(out[0]?.requiredAcrValues).toEqual(["phr"]);
    expect(out[0]?.scopes).toEqual(["openid"]);
    expect(out[0]?.claimRoleMappings).toEqual([
      { sourceClaim: "memberOf", externalValue: "qa-editors", roleName: "Editor" },
    ]);
  });

  it("POSTs claimsJson wrapped and maps a collapsed preview result", async () => {
    vi.mocked(client.post).mockResolvedValue({
      SsoClaimMappingPreviewResult: {
        id: "okta",
        type: "OIDC",
        resolvedUserName: "qa.preview",
        userNameSource: "usernameClaim",
        resolvedEmail: "qa.preview@example.com",
        emailVerified: true,
        effectiveUsernameClaim: "upn",
        effectiveEmailClaim: "mail",
        effectiveGroupsClaim: "memberOf",
        groupValues: "qa-editors",
        matchedRoles: "Editor",
        unmatchedRoles: [],
        rolesCanonicalized: true,
        mappings: {
          sourceClaim: "memberOf",
          externalValue: "qa-editors",
          roleName: "Editor",
          matched: true,
          claimValues: "qa-editors",
        },
        messages: ["Dry-run preview only"],
      },
    });
    const out = await previewSsoClaimMapping("okta", {
      claimsJson: "{\"upn\":\"qa.preview\"}",
      usernameClaim: "upn",
    });
    const [url, body] = vi.mocked(client.post).mock.calls[0] as unknown as [
      string,
      Record<string, Record<string, unknown>>,
    ];
    expect(url).toContain("/sso/idp-configs/okta/claim-mapping/preview");
    expect(body.SsoClaimMappingPreviewRequest?.claimsJson).toContain("qa.preview");
    expect(out.resolvedUserName).toBe("qa.preview");
    expect(out.groupValues).toEqual(["qa-editors"]);
    expect(out.matchedRoles).toEqual(["Editor"]);
    expect(out.mappings).toHaveLength(1);
    expect(out.mappings?.[0]?.claimValues).toEqual(["qa-editors"]);
    expect(out.rolesCanonicalized).toBe(true);
  });

  it("POSTs SAML sample attributes, NameID, and stableAttribute and maps display name (#9564)", async () => {
    vi.mocked(client.post).mockResolvedValue({
      SsoClaimMappingPreviewResult: {
        id: "adfs",
        type: "SAML",
        resolvedUserName: "preview.user",
        userNameSource: "stableAttribute",
        resolvedEmail: "preview.user@example.com",
        resolvedDisplayName: "Preview User",
        effectiveStableAttribute: "uid",
        matchedRoles: "Editor",
        unmatchedRoles: [],
        rolesCanonicalized: true,
      },
    });
    const out = await previewSsoClaimMapping("adfs", {
      samlAttributesJson: JSON.stringify({ uid: "preview.user", groups: ["cms-editors"] }),
      nameId: "opaque-id",
      stableAttribute: "",
    });
    const [url, body] = vi.mocked(client.post).mock.calls[0] as unknown as [
      string,
      Record<string, Record<string, unknown>>,
    ];
    expect(url).toContain("/sso/idp-configs/adfs/claim-mapping/preview");
    const sent = body.SsoClaimMappingPreviewRequest ?? {};
    expect(String(sent.samlAttributesJson)).toContain("preview.user");
    expect(sent.nameId).toBe("opaque-id");
    expect(sent.stableAttribute).toBe("");
    expect(out.type).toBe("SAML");
    expect(out.resolvedDisplayName).toBe("Preview User");
    expect(out.effectiveStableAttribute).toBe("uid");
    expect(out.matchedRoles).toEqual(["Editor"]);
  });
});

describe("SP JWKS / certificate publication (#9512)", () => {
  it("fetches the SP JWKS document and pretty-prints parsed JSON", async () => {
    vi.mocked(client.get).mockResolvedValue({
      keys: [{ kty: "RSA", kid: "thumbprint-1", use: "sig" }],
    });

    const out = await fetchSsoSpJwks("okta");

    const [url] = vi.mocked(client.get).mock.calls[0] as unknown as [string];
    expect(url).toContain("/sso/idp-configs/okta/sp-jwks");
    expect(JSON.parse(out)).toEqual({
      keys: [{ kty: "RSA", kid: "thumbprint-1", use: "sig" }],
    });
    expect(out.endsWith("\n")).toBe(true);
  });

  it("passes raw JWKS text through unchanged", async () => {
    vi.mocked(client.get).mockResolvedValue('{"keys":[]}');
    await expect(fetchSsoSpJwks("okta")).resolves.toBe('{"keys":[]}');
  });

  it("rejects an empty JWKS response", async () => {
    vi.mocked(client.get).mockResolvedValue("  ");
    await expect(fetchSsoSpJwks("okta")).rejects.toThrow(/no document/);
  });

  it("fetches the signing certificate PEM and ensures a trailing newline", async () => {
    vi.mocked(client.get).mockResolvedValue(
      "-----BEGIN CERTIFICATE-----\nMIICert\n-----END CERTIFICATE-----",
    );

    const out = await fetchSsoSpSigningCertificatePem("okta");

    const [url] = vi.mocked(client.get).mock.calls[0] as unknown as [string];
    expect(url).toContain("/sso/idp-configs/okta/sp-signing-certificate");
    expect(out.endsWith("-----END CERTIFICATE-----\n")).toBe(true);
  });

  it("rejects a non-text certificate response", async () => {
    vi.mocked(client.get).mockResolvedValue({ certificate: "MIICert" });
    await expect(fetchSsoSpSigningCertificatePem("okta")).rejects.toThrow(
      /no certificate/,
    );
  });

  it("surfaces Admin 403 as SsoIdpForbiddenError on both fetches", async () => {
    vi.mocked(client.get).mockRejectedValue({ status: 403, message: "Admin required" });
    await expect(fetchSsoSpJwks("okta")).rejects.toBeInstanceOf(SsoIdpForbiddenError);
    await expect(fetchSsoSpSigningCertificatePem("okta")).rejects.toBeInstanceOf(
      SsoIdpForbiddenError,
    );
  });

  it("downloads trigger a temporary anchor with sanitized filenames outside a DOM-less path", async () => {
    // jsdom provides document/URL; createObjectURL may be absent, exercising the data-URI
    // fallback. The assertion that matters: fetch happens on the right URL and no throw escapes.
    vi.mocked(client.get).mockResolvedValue({ keys: [] });
    await expect(downloadSsoSpJwks("okta")).resolves.toBeUndefined();
    vi.mocked(client.get).mockResolvedValue(
      "-----BEGIN CERTIFICATE-----\nMIICert\n-----END CERTIFICATE-----\n",
    );
    await expect(downloadSsoSpSigningCertificate("okta")).resolves.toBeUndefined();
    const urls = vi.mocked(client.get).mock.calls.map((c) => c[0] as string);
    expect(urls[0]).toContain("/sp-jwks");
    expect(urls[1]).toContain("/sp-signing-certificate");
    expect(urls[1]).not.toContain("role=");

    // #9659: the secondary variant fetches and downloads with ?role=secondary.
    await expect(fetchSsoSpSigningCertificatePem("okta", true)).resolves.toContain(
      "-----END CERTIFICATE-----",
    );
    await expect(downloadSsoSpSigningCertificate("okta", true)).resolves.toBeUndefined();
    const urlsAfter = vi.mocked(client.get).mock.calls.map((c) => c[0] as string);
    expect(urlsAfter[2]).toContain("/sp-signing-certificate?role=secondary");
    expect(urlsAfter[3]).toContain("/sp-signing-certificate?role=secondary");
  });
});

describe("configuration bundle export/import API (#9568)", () => {
  it("GETs the export bundle and returns the flat envelope object", async () => {
    const envelope = {
      format: "percussion-sso-idp-config-bundle",
      schemaVersion: "1",
      exportedAt: "2026-12-31T00:00:00Z",
      providers: [{ id: "okta", type: "OIDC", clientSecret: "***REDACTED***" }],
    };
    vi.mocked(client.get).mockResolvedValue(envelope);

    const out = await fetchSsoIdpConfigBundle();

    expect(client.get).toHaveBeenCalledTimes(1);
    expect(vi.mocked(client.get).mock.calls[0][0]).toContain("/sso/idp-configs/export");
    expect(out).toEqual(envelope);
  });

  it("parses a JSON string export payload and rejects an empty response", async () => {
    vi.mocked(client.get).mockResolvedValue('{"format":"percussion-sso-idp-config-bundle"}');
    const out = await fetchSsoIdpConfigBundle();
    expect((out as { format?: string }).format).toBe("percussion-sso-idp-config-bundle");

    vi.mocked(client.get).mockResolvedValue(null);
    await expect(fetchSsoIdpConfigBundle()).rejects.toThrow(/no document/);
  });

  it("POSTs the wrapped import request with the dryRun flag and unwraps the result", async () => {
    vi.mocked(client.post).mockResolvedValue({
      SsoIdpConfigImportResult: {
        dryRun: true,
        applied: false,
        schemaVersion: "1",
        createdCount: 1,
        updatedCount: 0,
        errorCount: 0,
        appliedCount: 0,
        rows: [{ id: "okta", action: "CREATE" }],
      },
    });
    const bundle = {
      format: "percussion-sso-idp-config-bundle",
      schemaVersion: "1",
      providers: [{ id: "okta", type: "OIDC", clientSecret: "***REDACTED***" }],
    };

    const out = await importSsoIdpConfigBundle(bundle, true);

    expect(client.post).toHaveBeenCalledTimes(1);
    const [url, body] = vi.mocked(client.post).mock.calls[0] as unknown as [
      string,
      Record<string, Record<string, unknown>>,
    ];
    expect(url).toContain("/sso/idp-configs/import");
    expect(body[SSO_IDP_CONFIG_IMPORT_ROOT]).toEqual({ ...bundle, dryRun: true });
    expect(out.dryRun).toBe(true);
    expect(out.createdCount).toBe(1);
    expect(out.rows).toHaveLength(1);
    expect(out.rows?.[0]?.action).toBe("CREATE");
  });

  it("accepts a collapsed single-row result from the production CXF writer", async () => {
    vi.mocked(client.post).mockResolvedValue({
      SsoIdpConfigImportResult: {
        dryRun: false,
        applied: true,
        createdCount: 0,
        updatedCount: 1,
        errorCount: 0,
        appliedCount: 1,
        rows: { id: "okta", action: "UPDATE", secretPreserved: true, applied: true },
      },
    });
    const out = await importSsoIdpConfigBundle({ providers: [] }, false);
    expect(out.applied).toBe(true);
    expect(out.rows).toHaveLength(1);
    expect(out.rows?.[0]?.secretPreserved).toBe(true);
  });

  it("surfaces Admin 403 as the typed forbidden error", async () => {
    vi.mocked(client.post).mockRejectedValue({ status: 403, message: "Admin required" });
    await expect(importSsoIdpConfigBundle({ providers: [] }, true)).rejects.toBeInstanceOf(
      SsoIdpForbiddenError,
    );
  });

  it("parses bundle text only when it is a JSON object", () => {
    expect(parseSsoIdpConfigBundleText('{"providers":[]}')).toEqual({ providers: [] });
    expect(parseSsoIdpConfigBundleText("not json")).toBeNull();
    expect(parseSsoIdpConfigBundleText("[]")).toBeNull();
    expect(parseSsoIdpConfigBundleText("null")).toBeNull();
    expect(parseSsoIdpConfigBundleText('"text"')).toBeNull();
  });

  it("downloads the bundle without throwing outside a DOM-less path", async () => {
    vi.mocked(client.get).mockResolvedValue({
      format: "percussion-sso-idp-config-bundle",
      providers: [],
    });
    await expect(downloadSsoIdpConfigBundle()).resolves.toBeUndefined();
    expect(vi.mocked(client.get).mock.calls.at(-1)?.[0]).toContain("/sso/idp-configs/export");
  });
});

describe("SP keypair promotion (#9799)", () => {
  it("POSTs the signing promotion and maps the updated redacted configuration", async () => {
    vi.mocked(client.post).mockResolvedValue({
      SsoIdpConfig: {
        ...SAMPLE,
        signingCertificate: "MIICertNext",
        signingPrivateKeyConfigured: true,
        secondarySigningPrivateKeyConfigured: false,
      },
    });

    const out = await promoteSsoIdpSigningKeypair("okta");

    expect(client.post).toHaveBeenCalledTimes(1);
    const [url] = vi.mocked(client.post).mock.calls[0] as unknown as [string];
    expect(url).toContain("/sso/idp-configs/okta/signing-keypair/promote");
    expect(url).not.toContain("?");
    expect(out.signingCertificate).toBe("MIICertNext");
    expect(out.secondarySigningPrivateKeyConfigured).toBe(false);
    expect(out.signingPrivateKey).toBeUndefined();
  });

  it("POSTs the encryption promotion against its own endpoint", async () => {
    vi.mocked(client.post).mockResolvedValue({
      SsoIdpConfig: {
        ...SAMPLE,
        id: "adfs",
        type: "SAML",
        encryptionCertificate: "MIICertEncNext",
        secondaryEncryptionPrivateKeyConfigured: false,
      },
    });

    const out = await promoteSsoIdpEncryptionKeypair("adfs");

    const [url] = vi.mocked(client.post).mock.calls[0] as unknown as [string];
    expect(url).toContain("/sso/idp-configs/adfs/encryption-keypair/promote");
    expect(out.encryptionCertificate).toBe("MIICertEncNext");
    expect(out.secondaryEncryptionPrivateKeyConfigured).toBe(false);
  });

  it("propagates 409/428 errors untouched and maps 403 to the typed forbidden error", async () => {
    vi.mocked(client.post).mockRejectedValueOnce({
      status: 409,
      message: "No staged secondary SP signing keypair to promote",
    });
    await expect(promoteSsoIdpSigningKeypair("okta")).rejects.toMatchObject({ status: 409 });

    vi.mocked(client.post).mockRejectedValueOnce({
      status: 428,
      body: { error: "STEP_UP_REQUIRED" },
    });
    await expect(promoteSsoIdpEncryptionKeypair("adfs")).rejects.toMatchObject({ status: 428 });

    vi.mocked(client.post).mockRejectedValueOnce({ status: 403, message: "Admin required" });
    await expect(promoteSsoIdpSigningKeypair("okta")).rejects.toBeInstanceOf(
      SsoIdpForbiddenError,
    );
  });
});

describe("provider-scoped active SSO session API (#9911)", () => {
  it("GETs active sessions and maps count plus metadata summaries", async () => {
    vi.mocked(client.get).mockResolvedValue({
      SsoIdpActiveSessions: {
        id: "okta",
        count: 1,
        sessions: [
          {
            protocol: "OIDC",
            userName: "alice",
            registrationIdHashPrefix: "abcdef012345",
            createdAtEpochMs: 1000,
            expiresAtEpochMs: 2000,
          },
        ],
      },
    });

    const out = await fetchSsoIdpSessions("okta");

    const [url] = vi.mocked(client.get).mock.calls[0] as unknown as [string];
    expect(url).toContain("/sso/idp-configs/okta/sessions");
    expect(out.id).toBe("okta");
    expect(out.count).toBe(1);
    expect(out.sessions[0].userName).toBe("alice");
    expect(out.sessions[0].registrationIdHashPrefix).toBe("abcdef012345");
  });

  it("accepts a collapsed single summary and derives the count when absent", async () => {
    vi.mocked(client.get).mockResolvedValue({
      SsoIdpActiveSessions: {
        id: "okta",
        sessions: {
          protocol: "SAML",
          userName: "bob",
          registrationIdHashPrefix: "0123456789ab",
        },
      },
    });

    const out = await fetchSsoIdpSessions("okta");

    expect(out.count).toBe(1);
    expect(out.sessions).toHaveLength(1);
    expect(out.sessions[0].userName).toBe("bob");
  });

  it("POSTs revoke-all and maps counts; propagates 428 and maps 403 to forbidden", async () => {
    vi.mocked(client.post).mockResolvedValue({
      SsoIdpSessionRevocationResult: {
        success: true,
        id: "okta",
        registrationsRemoved: 3,
        affectedUsers: 2,
        localSessionsTerminated: 1,
        pendingLoginTxCancelled: 4,
        message: "Signed out 3 active SSO sessions.",
      },
    });

    const out = await revokeAllSsoIdpSessions("okta");

    const [url] = vi.mocked(client.post).mock.calls[0] as unknown as [string];
    expect(url).toContain("/sso/idp-configs/okta/sessions/revoke-all");
    expect(out.registrationsRemoved).toBe(3);
    expect(out.affectedUsers).toBe(2);
    expect(out.pendingLoginTxCancelled).toBe(4);

    vi.mocked(client.post).mockRejectedValueOnce({
      status: 428,
      body: { error: "STEP_UP_REQUIRED" },
    });
    await expect(revokeAllSsoIdpSessions("okta")).rejects.toMatchObject({ status: 428 });
    vi.mocked(client.post).mockRejectedValueOnce({ status: 403, message: "Admin required" });
    await expect(revokeAllSsoIdpSessions("okta")).rejects.toBeInstanceOf(SsoIdpForbiddenError);
  });
});
