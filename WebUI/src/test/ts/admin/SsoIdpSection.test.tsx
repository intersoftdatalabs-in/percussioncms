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

import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SsoIdpSection } from "../../../main/ts/admin/sso/SsoIdpSection";
import * as api from "../../../main/ts/api/sso/ssoIdpApi";
import { SsoIdpForbiddenError } from "../../../main/ts/api/sso/ssoIdpApi";
import * as mfaApi from "../../../main/ts/api/auth/authMfaApi";
import type { SsoIdpConfig } from "../../../main/ts/api/sso/types";

vi.mock("../../../main/ts/api/sso/ssoIdpApi", async () => {
  const actual = await vi.importActual<
    typeof import("../../../main/ts/api/sso/ssoIdpApi")
  >("../../../main/ts/api/sso/ssoIdpApi");
  return {
    ...actual,
    fetchSsoIdpConfigs: vi.fn(),
    fetchSsoIdpSessions: vi.fn(),
    fetchSsoJwksDiagnostics: vi.fn(),
    refreshSsoJwks: vi.fn(),
    refreshSsoOidcDiscovery: vi.fn(),
    saveSsoIdpConfig: vi.fn(),
    previewSsoClaimMapping: vi.fn(),
    promoteSsoIdpSigningKeypair: vi.fn(),
    promoteSsoIdpEncryptionKeypair: vi.fn(),
    revokeAllSsoIdpSessions: vi.fn(),
    deleteSsoIdpConfig: vi.fn(),
    testSsoIdpConfig: vi.fn(),
    testSsoIdpConfigLive: vi.fn(),
    importSamlMetadata: vi.fn(),
    refreshSamlMetadata: vi.fn(),
    downloadSsoSpJwks: vi.fn(),
    downloadSsoSpSigningCertificate: vi.fn(),
    downloadSsoIdpConfigBundle: vi.fn(),
    importSsoIdpConfigBundle: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/auth/authMfaApi", async () => {
  const actual = await vi.importActual<typeof import("../../../main/ts/api/auth/authMfaApi")>(
    "../../../main/ts/api/auth/authMfaApi",
  );
  return {
    ...actual,
    verifyMfaStepUp: vi.fn(),
    getMyMfaStatus: vi.fn(),
  };
});

// jsdom has no WebAuthn; report support so the prompt's passkey option renders (#9777).
vi.mock("@simplewebauthn/browser", () => ({
  browserSupportsWebAuthn: () => true,
  startAuthentication: vi.fn(),
}));

/** HTTP 428 body the REST layer returns when recent-MFA step-up is required (#9707). */
function stepUpRequiredBody(): unknown {
  return {
    status: 428,
    statusText: "Precondition Required",
    body: { error: "STEP_UP_REQUIRED", message: "Recent MFA verification is required" },
  };
}

function mockStepUpVerified(): void {
  vi.mocked(mfaApi.verifyMfaStepUp).mockResolvedValue({
    verified: true,
    expiresAtEpochMs: 1795065000000,
    message: "Step-up verification succeeded.",
  });
}

/** Submits a TOTP code through the inline step-up prompt rendered by a section. */
async function submitStepUpCode(testIdPrefix: string): Promise<void> {
  fireEvent.change(await screen.findByTestId(`${testIdPrefix}-input`), {
    target: { value: "123456" },
  });
  fireEvent.click(screen.getByTestId(`${testIdPrefix}-submit`));
}

function sampleConfig(): SsoIdpConfig {
  return {
    id: "okta",
    displayName: "Okta",
    type: "OIDC",
    enabled: true,
    policy: "HYBRID",
    breakGlassLocalAdminEnabled: true,
    jitProvisioningEnabled: false,
    issuer: "https://idp.example.com",
    clientId: "percussion-cms",
    clientSecretConfigured: true,
    scopes: ["openid", "email"],
    claimRoleMappings: [
      { sourceClaim: "groups", externalValue: "cms-editors", roleName: "Editor" },
    ],
  };
}

describe("SsoIdpSection", () => {
  beforeEach(() => {
    vi.mocked(mfaApi.getMyMfaStatus).mockResolvedValue({ passkeyCount: 0 } as never);
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([sampleConfig()]);
    vi.mocked(api.fetchSsoIdpSessions).mockImplementation(async (id) => ({
      id,
      count: 2,
      sessions: [],
    }));
    vi.mocked(api.revokeAllSsoIdpSessions).mockImplementation(async (id) => ({
      success: true,
      id,
      registrationsRemoved: 2,
      affectedUsers: 1,
      localSessionsTerminated: 0,
      pendingLoginTxCancelled: 0,
      message: "Signed out 2 active SSO sessions.",
    }));
    vi.mocked(api.saveSsoIdpConfig).mockImplementation(async (c) => ({
      ...c,
      clientSecret: undefined,
      clientSecretConfigured: true,
    }));
    vi.mocked(api.deleteSsoIdpConfig).mockResolvedValue(undefined);
    vi.mocked(api.promoteSsoIdpSigningKeypair).mockImplementation(async (id) => ({
      ...sampleConfig(),
      id,
      signingCertificate: "MIICertPromoted",
      signingPrivateKeyConfigured: true,
      secondarySigningCertificate: undefined,
      secondarySigningPrivateKeyConfigured: false,
    }));
    vi.mocked(api.promoteSsoIdpEncryptionKeypair).mockImplementation(async (id) => ({
      ...sampleConfig(),
      id,
      type: "SAML",
      encryptionCertificate: "MIICertEncPromoted",
      encryptionPrivateKeyConfigured: true,
      secondaryEncryptionCertificate: undefined,
      secondaryEncryptionPrivateKeyConfigured: false,
    }));
    vi.mocked(api.previewSsoClaimMapping).mockResolvedValue({
      id: "okta",
      type: "OIDC",
      resolvedUserName: "preview.user",
      userNameSource: "preferred_username",
      resolvedEmail: "preview.user@example.com",
      emailVerified: true,
      effectiveUsernameClaim: "preferred_username",
      effectiveEmailClaim: "email",
      effectiveGroupsClaim: "groups",
      groupValues: ["cms-editors"],
      matchedRoles: ["Editor"],
      unmatchedRoles: [],
      rolesCanonicalized: true,
      mappings: [
        {
          sourceClaim: "groups",
          externalValue: "cms-editors",
          roleName: "Editor",
          matched: true,
          claimValues: ["cms-editors"],
        },
      ],
      messages: ["Dry-run preview only: no users, roles, or configuration were changed."],
    });
    vi.mocked(api.testSsoIdpConfig).mockResolvedValue({
      id: "okta",
      type: "OIDC",
      valid: true,
      messages: ["Configuration is complete."],
    });
    vi.mocked(api.importSamlMetadata).mockResolvedValue({
      ...sampleConfig(),
      type: "SAML",
    });
    vi.mocked(api.refreshSamlMetadata).mockResolvedValue({
      ...sampleConfig(),
      type: "SAML",
    });
    vi.mocked(api.testSsoIdpConfigLive).mockResolvedValue({
      id: "okta",
      type: "OIDC",
      valid: true,
      live: true,
      messages: [
        "Configuration is complete. Live sign-in handshake is not attempted here.",
        "Live check: OIDC discovery document reachable at https://idp.example.com; issuer matches the configuration.",
      ],
    });
    vi.mocked(api.fetchSsoJwksDiagnostics).mockResolvedValue({
      id: "okta",
      type: "OIDC",
      jwksUri: "https://idp.example.com/jwks",
      cached: true,
      keyIds: ["kid-1", "kid-2"],
      keyCount: 2,
      lastFetchAt: "2026-12-26T12:00:00Z",
      nextRefreshAt: "2026-12-26T12:05:00Z",
      valid: true,
      messages: ["JWKS cache is healthy."],
    });
    vi.mocked(api.refreshSsoJwks).mockResolvedValue({
      id: "okta",
      type: "OIDC",
      jwksUri: "https://idp.example.com/jwks",
      cached: true,
      keyIds: ["kid-2"],
      keyCount: 1,
      lastFetchAt: "2026-12-26T12:06:00Z",
      nextRefreshAt: "2026-12-26T12:11:00Z",
      lastRotationAt: "2026-12-26T12:06:00Z",
      valid: true,
      messages: ["JWKS refreshed from the stored provider endpoint."],
    });
    vi.mocked(api.refreshSsoOidcDiscovery).mockResolvedValue({
      id: "okta",
      type: "OIDC",
      issuer: "https://idp.example.com",
      changed: true,
      changes: [
        {
          field: "authorizationEndpoint",
          newValue: "https://idp.example.com/oauth2/authorize",
        },
        {
          field: "tokenEndpointAuthMethod",
          previousValue: "auto",
          newValue: "client_secret_post",
        },
      ],
      config: {
        ...sampleConfig(),
        authorizationEndpoint: "https://idp.example.com/oauth2/authorize",
        tokenEndpoint: "https://idp.example.com/oauth2/token",
        jwksUri: "https://idp.example.com/oauth2/jwks",
        tokenEndpointAuthMethod: "client_secret_post",
      },
      messages: ["OIDC discovery document fetched from https://idp.example.com."],
    });
  });

  it("renders providers without any secret value", async () => {
    render(<SsoIdpSection />);

    expect(await screen.findByTestId("sso-idp-row-okta")).toBeDefined();
    expect(screen.getByText("Okta")).toBeDefined();
    expect(screen.getByText("OIDC")).toBeDefined();
    expect(screen.getByText("Configured")).toBeDefined();
    expect(document.body.textContent).not.toContain("plain-secret-value");
  });

  it("shows the forbidden message for non-Admin callers", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockRejectedValue(
      new SsoIdpForbiddenError(),
    );

    render(<SsoIdpSection />);

    expect(await screen.findByTestId("sso-idp-forbidden")).toBeDefined();
    expect(screen.queryByTestId("sso-idp-add")).toBeNull();
  });

  it("blocks create submit when required OIDC fields are missing", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));

    fireEvent.click(screen.getByTestId("sso-idp-save"));

    expect(await screen.findByTestId("sso-idp-form-errors")).toBeDefined();
    expect(screen.getByTestId("sso-idp-form-errors").textContent).toMatch(
      /Provider ID is required/,
    );
    expect(screen.getByTestId("sso-idp-form-errors").textContent).toMatch(
      /issuer URL is required/i,
    );
    expect(api.saveSsoIdpConfig).not.toHaveBeenCalled();
  });

  it("creates an OIDC provider and reloads the list", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));

    fireEvent.change(screen.getByTestId("sso-idp-id"), {
      target: { value: "azure" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-issuer"), {
      target: { value: "https://login.microsoftonline.com/tenant" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-id"), {
      target: { value: "cms-web" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-secret"), {
      target: { value: "top-secret-value" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-mapping-claim-0"), {
      target: { value: "groups" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-mapping-role-0"), {
      target: { value: "Editor" },
    });

    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.id).toBe("azure");
    expect(payload.clientSecret).toBe("top-secret-value");
    // #9056: the token-endpoint auth method defaults to auto on create.
    expect(payload.tokenEndpointAuthMethod).toBe("auto");
    expect(payload.claimRoleMappings).toEqual([
      { sourceClaim: "groups", externalValue: undefined, roleName: "Editor" },
    ]);
    // Form closes and list reloads after save.
    await waitFor(() =>
      expect(screen.queryByTestId("sso-idp-form")).toBeNull(),
    );
    expect(api.fetchSsoIdpConfigs).toHaveBeenCalledTimes(2);
  });

  it("submits the selected client_secret_basic token auth method (#9056)", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));

    fireEvent.change(screen.getByTestId("sso-idp-id"), {
      target: { value: "basic-only" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-issuer"), {
      target: { value: "https://idp.example.com" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-id"), {
      target: { value: "cms" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-secret"), {
      target: { value: "dev-secret" },
    });
    const authSelect = screen.getByTestId(
      "sso-idp-token-auth-method",
    ) as HTMLSelectElement;
    expect(authSelect.value).toBe("auto");
    fireEvent.change(authSelect, {
      target: { value: "client_secret_basic" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.tokenEndpointAuthMethod).toBe("client_secret_basic");
  });

  it("rejects private_key_jwt without a signing keypair and does not require a client secret (#9361)", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));

    fireEvent.change(screen.getByTestId("sso-idp-id"), {
      target: { value: "pkjwt-missing-key" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-issuer"), {
      target: { value: "https://idp.example.com" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-id"), {
      target: { value: "cms" },
    });
    // No client secret typed: with private_key_jwt selected the secret is not required,
    // but the missing signing keypair must block the save.
    fireEvent.change(screen.getByTestId("sso-idp-token-auth-method"), {
      target: { value: "private_key_jwt" },
    });
    // The signing fields appear only for private_key_jwt.
    expect(screen.getByTestId("sso-idp-signing-cert")).toBeDefined();
    expect(screen.getByTestId("sso-idp-signing-key")).toBeDefined();

    fireEvent.click(screen.getByTestId("sso-idp-save"));

    expect(await screen.findByTestId("sso-idp-form-errors")).toBeDefined();
    expect(screen.getByTestId("sso-idp-form-errors").textContent).toMatch(
      /signing certificate and private key are required for private_key_jwt/i,
    );
    expect(screen.getByTestId("sso-idp-form-errors").textContent).not.toMatch(
      /Client secret is required/,
    );
    expect(api.saveSsoIdpConfig).not.toHaveBeenCalled();
  });

  it("submits the signing pair without a client secret for private_key_jwt (#9361)", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));

    fireEvent.change(screen.getByTestId("sso-idp-id"), {
      target: { value: "pkjwt-idp" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-issuer"), {
      target: { value: "https://idp.example.com" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-id"), {
      target: { value: "cms" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-token-auth-method"), {
      target: { value: "private_key_jwt" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-signing-cert"), {
      target: { value: "FAKECERT-pem-placeholder" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-signing-key"), {
      target: { value: "FAKEKEY-pem-placeholder" },
    });

    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.tokenEndpointAuthMethod).toBe("private_key_jwt");
    expect(payload.tokenEndpointAuthMethodExplicit).toBe(true);
    expect(payload.signingCertificate).toContain("FAKECERT");
    expect(payload.signingPrivateKey).toContain("FAKEKEY");
    // No shared secret is needed (or sent) for the asymmetric method.
    expect(payload.clientSecret).toBeUndefined();
  });

  it("saves an Automatic keypair-only provider without requiring a client secret (#9361)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleConfig(),
        id: "auto-pair",
        clientSecretConfigured: false,
        tokenEndpointAuthMethod: "auto",
        signingCertificate: "MIICertAutoPair",
        signingPrivateKeyConfigured: true,
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-auto-pair"));

    // Automatic with a complete signing pair mirrors the server exemption: no secret error.
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.tokenEndpointAuthMethod).toBe("auto");
    expect(payload.clientSecret).toBeUndefined();
  });

  it("keeps a supplied signing pair when switching private_key_jwt to Automatic (#9361)", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));

    fireEvent.change(screen.getByTestId("sso-idp-id"), {
      target: { value: "pkjwt-to-auto" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-issuer"), {
      target: { value: "https://idp.example.com" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-id"), {
      target: { value: "cms" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-token-auth-method"), {
      target: { value: "private_key_jwt" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-signing-cert"), {
      target: { value: "FAKECERT-auto" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-signing-key"), {
      target: { value: "FAKEKEY-auto" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-token-auth-method"), {
      target: { value: "auto" },
    });

    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.tokenEndpointAuthMethod).toBe("auto");
    expect(payload.signingCertificate).toContain("FAKECERT-auto");
    expect(payload.signingPrivateKey).toContain("FAKEKEY-auto");
    expect(payload.clientSecret).toBeUndefined();
  });

  it("defaults role sync mode to ADDITIVE on create (#9316)", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));

    const modeSelect = screen.getByTestId(
      "sso-idp-role-sync-mode",
    ) as HTMLSelectElement;
    expect(modeSelect.value).toBe("ADDITIVE");
    // Revocation semantics help text is shown with the selector.
    expect(screen.getByTestId("sso-idp-role-sync-help").textContent).toMatch(
      /removed on next sign-in/,
    );

    fireEvent.change(screen.getByTestId("sso-idp-id"), {
      target: { value: "additive-idp" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-issuer"), {
      target: { value: "https://idp.example.com" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-id"), {
      target: { value: "cms" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-secret"), {
      target: { value: "dev-secret" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.roleSyncMode).toBe("ADDITIVE");
  });

  it("submits AUTHORITATIVE role sync mode when selected (#9316)", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));

    const modeSelect = screen.getByTestId(
      "sso-idp-role-sync-mode",
    ) as HTMLSelectElement;
    fireEvent.change(modeSelect, { target: { value: "AUTHORITATIVE" } });
    expect(modeSelect.value).toBe("AUTHORITATIVE");
    expect(screen.getByTestId("sso-idp-role-sync-help").textContent).toMatch(
      /Admin/,
    );

    fireEvent.change(screen.getByTestId("sso-idp-id"), {
      target: { value: "auth-idp" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-issuer"), {
      target: { value: "https://idp.example.com" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-id"), {
      target: { value: "cms" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-secret"), {
      target: { value: "dev-secret" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.roleSyncMode).toBe("AUTHORITATIVE");
  });

  it("prefills AUTHORITATIVE role sync mode when editing (#9316)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      { ...sampleConfig(), roleSyncMode: "AUTHORITATIVE" as const },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    const modeSelect = screen.getByTestId(
      "sso-idp-role-sync-mode",
    ) as HTMLSelectElement;
    expect(modeSelect.value).toBe("AUTHORITATIVE");

    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.roleSyncMode).toBe("AUTHORITATIVE");
  });

  it("accepts a bracketed IPv6 loopback issuer (Codex round-4 P2)", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));

    fireEvent.change(screen.getByTestId("sso-idp-id"), {
      target: { value: "mock6" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-issuer"), {
      target: { value: "http://[::1]:8180" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-id"), {
      target: { value: "cms" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-secret"), {
      target: { value: "dev-secret" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("sso-idp-form-errors")).toBeNull();
  });

  it("preserves significant whitespace in the client secret on save", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));

    fireEvent.change(screen.getByTestId("sso-idp-id"), {
      target: { value: "spaced" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-issuer"), {
      target: { value: "https://idp.example.com" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-id"), {
      target: { value: "cms" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-secret"), {
      target: { value: "  spaced-secret  " },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.clientSecret).toBe("  spaced-secret  ");
  });

  it("edit leaves the secret blank (keep stored) and shows the keep hint", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    const secretInput = screen.getByTestId(
      "sso-idp-client-secret",
    ) as HTMLInputElement;
    expect(secretInput.value).toBe("");
    expect(screen.getByTestId("sso-idp-client-secret-keep")).toBeDefined();

    fireEvent.change(screen.getByTestId("sso-idp-display-name"), {
      target: { value: "Okta Prod" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.id).toBe("okta");
    expect(payload.displayName).toBe("Okta Prod");
    expect(payload.clientSecret).toBeUndefined();
  });

  it("switching to SAML shows SAML fields and validates the IdP certificate", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));

    fireEvent.change(screen.getByTestId("sso-idp-type"), {
      target: { value: "SAML" },
    });
    expect(screen.getByTestId("sso-idp-entity-id")).toBeDefined();
    expect(screen.getByTestId("sso-idp-idp-cert")).toBeDefined();

    fireEvent.change(screen.getByTestId("sso-idp-id"), {
      target: { value: "adfs" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    expect(await screen.findByTestId("sso-idp-form-errors")).toBeDefined();
    expect(screen.getByTestId("sso-idp-form-errors").textContent).toMatch(
      /Entity ID is required/,
    );
    expect(api.saveSsoIdpConfig).not.toHaveBeenCalled();
  });

  it("does not submit stale OIDC fields after switching to SAML (Erlang P2, #8978)", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));

    fireEvent.change(screen.getByTestId("sso-idp-id"), {
      target: { value: "adfs" },
    });
    // Stale OIDC values: the issuer would fail server URL validation if submitted.
    fireEvent.change(screen.getByTestId("sso-idp-issuer"), {
      target: { value: "http://idp.example.com" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-id"), {
      target: { value: "stale-client" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-secret"), {
      target: { value: "stale-secret" },
    });

    fireEvent.change(screen.getByTestId("sso-idp-type"), {
      target: { value: "SAML" },
    });
    expect(screen.queryByTestId("sso-idp-issuer")).toBeNull();

    fireEvent.change(screen.getByTestId("sso-idp-entity-id"), {
      target: { value: "https://idp.example.com/saml" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-sso-url"), {
      target: { value: "https://idp.example.com/saml/sso" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-idp-cert"), {
      target: { value: "MIICertIdp" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-mapping-claim-0"), {
      target: { value: "groups" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-mapping-role-0"), {
      target: { value: "Editor" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.type).toBe("SAML");
    expect(payload.issuer).toBeUndefined();
    expect(payload.clientId).toBeUndefined();
    expect(payload.clientSecret).toBeUndefined();
    expect(payload.authorizationEndpoint).toBeUndefined();
    expect(payload.tokenEndpoint).toBeUndefined();
    expect(payload.tokenEndpointAuthMethod).toBeUndefined();
    expect(payload.jwksUri).toBeUndefined();
    expect(payload.userInfoEndpoint).toBeUndefined();
    expect(payload.endSessionEndpoint).toBeUndefined();
    expect(payload.redirectUri).toBeUndefined();
    expect(payload.scopes).toEqual([]);
    expect(payload.entityId).toBe("https://idp.example.com/saml");
    expect(payload.ssoServiceUrl).toBe("https://idp.example.com/saml/sso");
    expect(payload.idpCertificate).toBe("MIICertIdp");
    await waitFor(() =>
      expect(screen.queryByTestId("sso-idp-form")).toBeNull(),
    );
    expect(screen.queryByTestId("sso-idp-form-errors")).toBeNull();
  });

  it("runs the configuration test and renders its messages", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-test-okta"));

    const result = await screen.findByTestId("sso-idp-test-result");
    expect(result.textContent).toMatch(/Configuration is valid/);
    expect(result.textContent).toContain("Configuration is complete.");
    expect(api.testSsoIdpConfig).toHaveBeenCalledWith("okta");
  });

  it("runs the live connectivity test and renders the live heading (#9123)", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-test-live-okta"));

    const result = await screen.findByTestId("sso-idp-test-result");
    expect(result.textContent).toContain("Live Connectivity Test");
    expect(result.textContent).toContain("Live check:");
    expect(api.testSsoIdpConfigLive).toHaveBeenCalledWith("okta");
    expect(api.testSsoIdpConfig).not.toHaveBeenCalled();
  });

  it("offers SP metadata download only on saved SAML rows (#9123)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      { ...sampleConfig(), id: "adfs", type: "SAML" as const },
    ]);
    render(<SsoIdpSection />);

    const link = await screen.findByTestId("sso-idp-metadata-adfs");
    expect(link.getAttribute("href")).toContain("/auth/saml/adfs/metadata");
    expect(link.textContent).toContain("Download SP Metadata");
  });

  it("offers no SP metadata link on OIDC rows (#9123)", async () => {
    render(<SsoIdpSection />);
    expect(await screen.findByTestId("sso-idp-row-okta")).toBeDefined();
    expect(screen.queryByTestId("sso-idp-metadata-okta")).toBeNull();
  });

  it("deletes only after inline confirmation", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-delete-okta"));
    expect(
      screen.getByTestId("sso-idp-delete-prompt-okta").textContent,
    ).toContain("okta");
    expect(api.deleteSsoIdpConfig).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("sso-idp-delete-confirm-okta"));

    await waitFor(() => expect(api.deleteSsoIdpConfig).toHaveBeenCalledWith("okta"));
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-notice").textContent).toMatch(/deleted/i),
    );
  });

  it("renders through SimpleCatalogTable with accessible headers and keyboard-operable row actions (#9127)", async () => {
    render(<SsoIdpSection />);

    const table = await screen.findByTestId("sso-idp-list");
    expect(table.tagName).toBe("TABLE");
    expect(screen.getByTestId("sso-idp-row-okta").tagName).toBe("TR");
    const headers = screen.getAllByRole("columnheader");
    expect(headers.map((h) => h.textContent)).toEqual([
      "Name",
      "Type",
      "Policy",
      "Enabled",
      "Active sessions",
      "Secret",
      "",
    ]);
    // The actions column carries its accessible name on the header cell.
    expect(headers[6].getAttribute("aria-label")).toBe("Remove");

    // Row actions stay native buttons (focusable + keyboard-activatable).
    const edit = screen.getByTestId("sso-idp-edit-okta") as HTMLButtonElement;
    edit.focus();
    expect(document.activeElement).toBe(edit);
    expect(screen.getByTestId("sso-idp-test-okta")).toBeDefined();
    expect(screen.getByTestId("sso-idp-test-live-okta")).toBeDefined();
    expect(screen.getByTestId("sso-idp-delete-okta")).toBeDefined();
  });

  it("shows the empty state instead of the shared table when no providers exist (#9127)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([]);
    render(<SsoIdpSection />);

    expect(await screen.findByTestId("sso-idp-empty")).toBeDefined();
    expect(screen.queryByTestId("sso-idp-list")).toBeNull();
  });

  it("opens JWKS diagnostics with the back-channel logout endpoint and cached kids (#9192)", async () => {
    render(<SsoIdpSection />);

    fireEvent.click(await screen.findByTestId("sso-idp-jwks-okta"));

    const panel = await screen.findByTestId("sso-idp-jwks-panel");
    expect(panel.textContent).toContain("JWKS Diagnostics");
    const backChannel = screen.getByTestId("sso-idp-backchannel-url") as HTMLInputElement;
    expect(backChannel.value).toContain("/auth/sso/okta/backchannel-logout");
    const frontChannel = screen.getByTestId("sso-idp-frontchannel-url") as HTMLInputElement;
    expect(frontChannel.value).toContain("/auth/sso/okta/frontchannel-logout");
    expect(panel.textContent).toContain("Front-channel logout endpoint");
    const details = await screen.findByTestId("sso-idp-jwks-details");
    expect(details.textContent).toContain("Cached signing keys (kid)");
    expect(screen.getByTestId("sso-idp-jwks-kids").textContent).toContain("kid-1");
    expect(screen.getByTestId("sso-idp-jwks-kids").textContent).toContain("kid-2");
    expect(screen.getByTestId("sso-idp-jwks-last-fetch").textContent).toContain(
      "2026-12-26T12:00:00Z",
    );
    expect(screen.getByTestId("sso-idp-jwks-next-refresh").textContent).toContain(
      "2026-12-26T12:05:00Z",
    );
    expect(details.textContent).toContain("JWKS cache is healthy.");
    expect(api.fetchSsoJwksDiagnostics).toHaveBeenCalledWith("okta");
    expect(api.refreshSsoJwks).not.toHaveBeenCalled();
  });

  it("copies the back-channel logout endpoint URL to the clipboard (#9192)", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-jwks-okta"));
    await screen.findByTestId("sso-idp-jwks-details");

    fireEvent.click(screen.getByTestId("sso-idp-backchannel-copy"));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(String(writeText.mock.calls[0][0])).toContain(
      "/auth/sso/okta/backchannel-logout",
    );
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-backchannel-copy").textContent).toContain(
        "Copied",
      ),
    );
  });

  it("copies the front-channel logout endpoint URL to the clipboard (#9563)", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-jwks-okta"));
    await screen.findByTestId("sso-idp-jwks-details");

    fireEvent.click(screen.getByTestId("sso-idp-frontchannel-copy"));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(String(writeText.mock.calls[0][0])).toContain(
      "/auth/sso/okta/frontchannel-logout",
    );
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-frontchannel-copy").textContent).toContain(
        "Copied",
      ),
    );
    // The back-channel copy state stays independent.
    expect(screen.getByTestId("sso-idp-backchannel-copy").textContent).toContain("Copy");
    expect(screen.getByTestId("sso-idp-backchannel-copy").textContent).not.toContain(
      "Copied",
    );
  });

  it("refreshes JWKS diagnostics and renders signature-rotation errors (#9192)", async () => {
    vi.mocked(api.fetchSsoJwksDiagnostics).mockResolvedValue({
      id: "okta",
      type: "OIDC",
      cached: true,
      keyIds: ["kid-1"],
      keyCount: 1,
      valid: false,
      lastSignatureError: "Logout token signature could not be verified",
      messages: ["JWKS cache has recorded errors."],
    });
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-jwks-okta"));

    expect(
      (await screen.findByTestId("sso-idp-jwks-last-signature-error")).textContent,
    ).toContain("Logout token signature could not be verified");

    fireEvent.click(screen.getByTestId("sso-idp-jwks-refresh"));

    await waitFor(() => expect(api.refreshSsoJwks).toHaveBeenCalledWith("okta"));
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-jwks-kids").textContent).toContain("kid-2"),
    );
  });

  it("shows the not-fetched state and surfaces diagnostics errors (#9192)", async () => {
    vi.mocked(api.fetchSsoJwksDiagnostics).mockResolvedValue({
      id: "okta",
      type: "OIDC",
      cached: false,
      keyIds: [],
      valid: false,
      messages: ["JWKS has not been fetched yet."],
    });
    vi.mocked(api.refreshSsoJwks).mockRejectedValue(new Error("refresh failed"));
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-jwks-okta"));

    expect(await screen.findByTestId("sso-idp-jwks-no-kids")).toBeDefined();
    expect(screen.getByTestId("sso-idp-jwks-not-fetched").textContent).toContain(
      "JWKS has not been fetched yet.",
    );
    fireEvent.click(screen.getByTestId("sso-idp-jwks-refresh"));
    expect(await screen.findByTestId("sso-idp-jwks-error")).toBeDefined();
  });

  it("offers JWKS diagnostics only on OIDC rows (#9192)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      { ...sampleConfig(), id: "adfs", type: "SAML" as const },
    ]);
    render(<SsoIdpSection />);

    expect(await screen.findByTestId("sso-idp-row-adfs")).toBeDefined();
    expect(screen.queryByTestId("sso-idp-jwks-adfs")).toBeNull();
  });

  it("ignores a superseded provider's late diagnostics response (#9192)", async () => {
    type Diag = Awaited<ReturnType<typeof api.fetchSsoJwksDiagnostics>>;
    let resolveOkta!: (value: Diag) => void;
    const pendingOkta = new Promise<Diag>((resolve) => {
      resolveOkta = resolve;
    });
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      sampleConfig(),
      { ...sampleConfig(), id: "azure", displayName: "Azure" },
    ]);
    vi.mocked(api.fetchSsoJwksDiagnostics).mockImplementation(async (id) => {
      if (id === "okta") {
        return pendingOkta;
      }
      return {
        id: "azure",
        type: "OIDC",
        cached: true,
        keyIds: ["kid-azure"],
        keyCount: 1,
        valid: true,
        messages: ["JWKS cache is healthy."],
      };
    });

    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-jwks-okta"));
    fireEvent.click(await screen.findByTestId("sso-idp-jwks-azure"));
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-jwks-kids").textContent).toContain("kid-azure"),
    );

    resolveOkta({
      id: "okta",
      type: "OIDC",
      cached: true,
      keyIds: ["kid-okta"],
      keyCount: 1,
      valid: true,
      messages: ["JWKS cache is healthy."],
    });
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-jwks-kids").textContent).toContain("kid-azure"),
    );
    expect(screen.getByTestId("sso-idp-jwks-kids").textContent).not.toContain("kid-okta");
    expect(
      (screen.getByTestId("sso-idp-backchannel-url") as HTMLInputElement).value,
    ).toContain("/auth/sso/azure/backchannel-logout");
  });

  it("clears a superseded refresh pending state when another provider opens (#9192)", async () => {
    type Diag = Awaited<ReturnType<typeof api.refreshSsoJwks>>;
    let resolveRefresh!: (value: Diag) => void;
    const pendingRefresh = new Promise<Diag>((resolve) => {
      resolveRefresh = resolve;
    });
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      sampleConfig(),
      { ...sampleConfig(), id: "azure", displayName: "Azure" },
    ]);
    vi.mocked(api.fetchSsoJwksDiagnostics).mockImplementation(async (id) => ({
      id,
      type: "OIDC" as const,
      cached: true,
      keyIds: [`kid-${id}`],
      keyCount: 1,
      valid: true,
      messages: ["JWKS cache is healthy."],
    }));
    vi.mocked(api.refreshSsoJwks).mockImplementation(() => pendingRefresh);

    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-jwks-okta"));
    await screen.findByTestId("sso-idp-jwks-details");
    fireEvent.click(screen.getByTestId("sso-idp-jwks-refresh"));
    expect(
      (screen.getByTestId("sso-idp-jwks-refresh") as HTMLButtonElement).disabled,
    ).toBe(true);

    fireEvent.click(await screen.findByTestId("sso-idp-jwks-azure"));
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-jwks-kids").textContent).toContain("kid-azure"),
    );
    resolveRefresh({
      id: "okta",
      type: "OIDC",
      cached: true,
      keyIds: ["kid-okta-refreshed"],
      keyCount: 1,
      valid: true,
      messages: ["JWKS refreshed from the stored provider endpoint."],
    });
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-jwks-kids").textContent).toContain("kid-azure"),
    );
    expect(
      (screen.getByTestId("sso-idp-jwks-refresh") as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(screen.getByTestId("sso-idp-jwks-kids").textContent).not.toContain(
      "kid-okta",
    );
  });

  it("does not report copied when the Clipboard API is unavailable (#9192)", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      configurable: true,
    });
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-jwks-okta"));
    await screen.findByTestId("sso-idp-jwks-details");

    fireEvent.click(screen.getByTestId("sso-idp-backchannel-copy"));

    expect(screen.getByTestId("sso-idp-backchannel-copy").textContent).toContain("Copy");
    expect(screen.getByTestId("sso-idp-backchannel-copy").textContent).not.toContain("Copied");

    fireEvent.click(screen.getByTestId("sso-idp-frontchannel-copy"));

    expect(screen.getByTestId("sso-idp-frontchannel-copy").textContent).toContain("Copy");
    expect(screen.getByTestId("sso-idp-frontchannel-copy").textContent).not.toContain(
      "Copied",
    );
  });
  function sampleSamlConfig(): SsoIdpConfig {
    return {
      ...sampleConfig(),
      id: "adfs",
      type: "SAML",
      issuer: undefined,
      clientId: undefined,
      clientSecretConfigured: undefined,
      entityId: "https://idp.example.com/saml",
      ssoServiceUrl: "https://idp.example.com/saml/sso",
      sloServiceUrl: "https://idp.example.com/saml/slo",
      idpCertificate: "MIICertPrimary",
      idpCertificates: [
        { certificate: "MIICertStaged", notAfter: "2030-01-01T00:00:00Z" },
      ],
    };
  }

  it("shows additional certificates with expiry and submits them on save (#9193)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([sampleSamlConfig()]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    const staged = screen.getByTestId("sso-idp-cert-text-0") as HTMLTextAreaElement;
    expect(staged.value).toBe("MIICertStaged");
    expect(screen.getByTestId("sso-idp-cert-expiry-0").textContent).toContain(
      "2030-01-01T00:00:00Z",
    );

    fireEvent.click(screen.getByTestId("sso-idp-cert-add"));
    fireEvent.change(screen.getByTestId("sso-idp-cert-text-1"), {
      target: { value: "MIICertThird" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.idpCertificate).toBe("MIICertPrimary");
    expect(payload.idpCertificates).toEqual([
      { certificate: "MIICertStaged" },
      { certificate: "MIICertThird" },
    ]);
  });

  it("omits the SLO binding when the optional SLO URL is cleared (#9219 round 3)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleSamlConfig(),
        ssoServiceBinding: "post",
        sloServiceBinding: "post",
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    // Clear the optional SLO endpoint: its stale imported binding must not be submitted.
    fireEvent.change(screen.getByTestId("sso-idp-slo-url"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.sloServiceUrl).toBeUndefined();
    expect(payload.sloServiceBinding).toBeUndefined();
    // The SSO binding is still honoured while its (required) URL remains.
    expect(payload.ssoServiceUrl).toBe("https://idp.example.com/saml/sso");
    expect(payload.ssoServiceBinding).toBe("post");
  });

  it("selects SSO/SLO bindings manually and submits the choice on save (#9485)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleSamlConfig(),
        ssoServiceBinding: "post",
        sloServiceBinding: "redirect",
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    // Stored (metadata-derived) bindings are shown in the selects on edit.
    expect(
      (screen.getByTestId("sso-idp-sso-binding") as HTMLSelectElement).value,
    ).toBe("post");
    expect(
      (screen.getByTestId("sso-idp-slo-binding") as HTMLSelectElement).value,
    ).toBe("redirect");

    // Manual overrides ride the save payload.
    fireEvent.change(screen.getByTestId("sso-idp-sso-binding"), {
      target: { value: "redirect" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-slo-binding"), {
      target: { value: "post" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.ssoServiceBinding).toBe("redirect");
    expect(payload.sloServiceBinding).toBe("post");
  });

  it("keeps the stored signing key on blank edit and clears only on explicit clear (#9485)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleSamlConfig(),
        signingCertificate: "MIICertSp",
        signingPrivateKeyConfigured: true,
        encryptionCertificate: "MIICertEnc",
        encryptionPrivateKeyConfigured: true,
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    // Public cert prefilled; the private key is never rendered back.
    expect(
      (screen.getByTestId("sso-idp-signing-cert") as HTMLTextAreaElement).value,
    ).toBe("MIICertSp");
    expect(
      (screen.getByTestId("sso-idp-signing-key") as HTMLTextAreaElement).value,
    ).toBe("");
    expect(screen.getByTestId("sso-idp-signing-key-keep")).toBeDefined();
    expect(screen.getByTestId("sso-idp-signing-clear")).toBeDefined();

    // Blank key on edit keeps the stored key: cert echoed, no clear instruction.
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    let payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.signingCertificate).toBe("MIICertSp");
    expect(payload.signingPrivateKey).toBeUndefined();
    expect(payload.clearSigningKeypair).toBeUndefined();

    // Explicit clear: fields disabled (values retained), unchecking restores them exactly.
    vi.mocked(api.saveSsoIdpConfig).mockClear();
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));
    fireEvent.click(screen.getByTestId("sso-idp-signing-clear"));
    const signingCert = screen.getByTestId(
      "sso-idp-signing-cert",
    ) as HTMLTextAreaElement;
    expect(signingCert.disabled).toBe(true);
    expect(signingCert.value).toBe("MIICertSp");
    expect(screen.queryByTestId("sso-idp-signing-key-keep")).toBeNull();
    fireEvent.click(screen.getByTestId("sso-idp-signing-clear"));
    expect(signingCert.disabled).toBe(false);
    expect(signingCert.value).toBe("MIICertSp");
    fireEvent.click(screen.getByTestId("sso-idp-signing-clear"));
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.clearSigningKeypair).toBe(true);
    expect(payload.signingCertificate).toBeUndefined();
    expect(payload.signingPrivateKey).toBeUndefined();
    // Encryption pair untouched by the primary signing clear.
    expect(payload.encryptionCertificate).toBe("MIICertEnc");
    expect(payload.clearEncryptionKeypair).toBeUndefined();
  });

  it("shows the OIDC signing clear under a client-secret method when a stored pair exists and submits it on switch-then-tick (#9485)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleConfig(),
        tokenEndpointAuthMethod: "client_secret_basic",
        signingCertificate: "MIICertSp",
        signingPrivateKeyConfigured: true,
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    // The cert/key fields stay private_key_jwt-only, but the clear control must remain
    // reachable after switching to a client-secret method (the only valid clear path).
    expect(screen.queryByTestId("sso-idp-signing-cert")).toBeNull();
    expect(screen.queryByTestId("sso-idp-signing-key")).toBeNull();
    expect(screen.getByTestId("sso-idp-signing-clear")).toBeDefined();

    fireEvent.click(screen.getByTestId("sso-idp-signing-clear"));
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.tokenEndpointAuthMethod).toBe("client_secret_basic");
    expect(payload.clearSigningKeypair).toBe(true);
    expect(payload.signingCertificate).toBeUndefined();
    expect(payload.signingPrivateKey).toBeUndefined();
  });

  it("keeps the ticked OIDC signing clear when switching from private_key_jwt to a client-secret method (#9485)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleConfig(),
        tokenEndpointAuthMethod: "private_key_jwt",
        signingCertificate: "MIICertSp",
        signingPrivateKeyConfigured: true,
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    // Tick under private_key_jwt (fields disabled while ticked), then switch methods:
    // the destructive selection must survive the switch instead of being hidden with it.
    fireEvent.click(screen.getByTestId("sso-idp-signing-clear"));
    const signingCert = screen.getByTestId(
      "sso-idp-signing-cert",
    ) as HTMLTextAreaElement;
    expect(signingCert.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("sso-idp-token-auth-method"), {
      target: { value: "client_secret_post" },
    });
    expect(screen.queryByTestId("sso-idp-signing-cert")).toBeNull();
    const clear = screen.getByTestId(
      "sso-idp-signing-clear",
    ) as HTMLInputElement;
    expect(clear.checked).toBe(true);

    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.tokenEndpointAuthMethod).toBe("client_secret_post");
    expect(payload.clearSigningKeypair).toBe(true);
    expect(payload.signingCertificate).toBeUndefined();
    expect(payload.signingPrivateKey).toBeUndefined();
  });

  it("shows no OIDC signing clear when nothing is stored (#9485)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleConfig(),
        tokenEndpointAuthMethod: "client_secret_basic",
        signingPrivateKeyConfigured: false,
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    expect(screen.queryByTestId("sso-idp-signing-clear")).toBeNull();
    fireEvent.change(screen.getByTestId("sso-idp-token-auth-method"), {
      target: { value: "private_key_jwt" },
    });
    expect(screen.queryByTestId("sso-idp-signing-clear")).toBeNull();
  });

  it("offers SP JWKS URL and downloads for an edited OIDC provider with a signing certificate (#9512)", async () => {
    vi.mocked(api.downloadSsoSpJwks).mockResolvedValue(undefined);
    vi.mocked(api.downloadSsoSpSigningCertificate).mockResolvedValue(undefined);
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleConfig(),
        tokenEndpointAuthMethod: "private_key_jwt",
        signingCertificate: "MIICertSp",
        signingPrivateKeyConfigured: true,
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    const urlInput = screen.getByTestId("sso-idp-sp-jwks-url") as HTMLInputElement;
    expect(urlInput.value).toContain("/auth/sso/okta/jwks");
    expect(screen.getByTestId("sso-idp-sp-publication-hint")).toBeDefined();
    expect(screen.getByTestId("sso-idp-sp-jwks-copy")).toBeDefined();

    fireEvent.click(screen.getByTestId("sso-idp-sp-jwks-download"));
    await waitFor(() => expect(api.downloadSsoSpJwks).toHaveBeenCalledWith("okta"));
    fireEvent.click(screen.getByTestId("sso-idp-sp-cert-download"));
    await waitFor(() =>
      expect(api.downloadSsoSpSigningCertificate).toHaveBeenCalledWith("okta"),
    );

    // Ticking clear hides the publication affordance (the pair is about to be removed).
    fireEvent.click(screen.getByTestId("sso-idp-signing-clear"));
    expect(screen.queryByTestId("sso-idp-sp-jwks-download")).toBeNull();
    expect(screen.queryByTestId("sso-idp-sp-jwks-url")).toBeNull();
  });

  it("hides SP publication artifacts without a stored signing certificate (#9512)", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    expect(screen.queryByTestId("sso-idp-sp-jwks-download")).toBeNull();
    expect(screen.queryByTestId("sso-idp-sp-cert-download")).toBeNull();
    expect(screen.queryByTestId("sso-idp-sp-jwks-url")).toBeNull();
  });

  it("offers OIDC secondary signing fields and secondary PEM download (#9659)", async () => {
    vi.mocked(api.downloadSsoSpSigningCertificate).mockResolvedValue(undefined);
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleConfig(),
        tokenEndpointAuthMethod: "private_key_jwt",
        signingCertificate: "MIICertSp",
        signingPrivateKeyConfigured: true,
        secondarySigningCertificate: "MIICertSp2",
        secondarySigningPrivateKeyConfigured: true,
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    // Staged secondary fields render next to the primary pair under private_key_jwt, prefilled
    // from the stored (public) secondary certificate; the stored key stays write-only.
    const secondaryCert = screen.getByTestId(
      "sso-idp-secondary-signing-cert",
    ) as HTMLTextAreaElement;
    expect(secondaryCert.value).toBe("MIICertSp2");
    expect(screen.getByTestId("sso-idp-oidc-rollover-help")).toBeDefined();
    expect(screen.getByTestId("sso-idp-secondary-signing-key-keep")).toBeDefined();
    expect(screen.getByTestId("sso-idp-secondary-signing-clear")).toBeDefined();

    // Secondary PEM download acts on the saved provider's staged certificate (?role=secondary).
    fireEvent.click(screen.getByTestId("sso-idp-secondary-sp-cert-download"));
    await waitFor(() =>
      expect(api.downloadSsoSpSigningCertificate).toHaveBeenCalledWith("okta", true),
    );
    // The primary download remains the single-argument historical call.
    fireEvent.click(screen.getByTestId("sso-idp-sp-cert-download"));
    await waitFor(() =>
      expect(api.downloadSsoSpSigningCertificate).toHaveBeenCalledWith("okta"),
    );

    // Ticking the secondary clear hides the secondary download (pair about to be removed).
    fireEvent.click(screen.getByTestId("sso-idp-secondary-signing-clear"));
    expect(screen.queryByTestId("sso-idp-secondary-sp-cert-download")).toBeNull();
    fireEvent.click(screen.getByTestId("sso-idp-secondary-signing-clear"));

    // Saving round-trips the staged pair: certificate submitted, blank key keeps the stored
    // key server-side (omitted), and no clear instruction rides along.
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.secondarySigningCertificate).toBe("MIICertSp2");
    expect(payload.secondarySigningPrivateKey).toBeUndefined();
    expect(payload.secondarySigningPrivateKeyConfigured).toBe(true);
    expect(payload.clearSecondarySigningKeypair).toBeUndefined();
    // The SAML-only secondary encryption pair is never submitted for OIDC.
    expect(payload.secondaryEncryptionCertificate).toBeUndefined();
    expect(payload.clearSecondaryEncryptionKeypair).toBeUndefined();
  });

  it("blocks OIDC save when the secondary signing cert lacks its key, then submits the pair (#9659)", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));
    fireEvent.change(screen.getByTestId("sso-idp-id"), {
      target: { value: "okta-rollover" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-issuer"), {
      target: { value: "https://idp.example.com" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-id"), {
      target: { value: "percussion-qa" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-token-auth-method"), {
      target: { value: "private_key_jwt" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-signing-cert"), {
      target: { value: "MIICertSp" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-signing-key"), {
      target: { value: "signing-key-value" },
    });
    // Staged certificate without its private key is a half-pair: blocked client-side.
    fireEvent.change(screen.getByTestId("sso-idp-secondary-signing-cert"), {
      target: { value: "MIICertSp2" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    expect(await screen.findByTestId("sso-idp-form-errors")).toBeDefined();
    expect(screen.getByTestId("sso-idp-form-errors").textContent).toMatch(
      /Secondary SP signing certificate and private key must be supplied together/,
    );
    expect(api.saveSsoIdpConfig).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("sso-idp-secondary-signing-key"), {
      target: { value: "staged-signing-key-value" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.secondarySigningCertificate).toBe("MIICertSp2");
    expect(payload.secondarySigningPrivateKey).toBe("staged-signing-key-value");
    expect(payload.clearSecondarySigningKeypair).toBeUndefined();
  });

  it("imports IdP metadata XML and repopulates the edited form (#9193)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([sampleSamlConfig()]);
    const imported: SsoIdpConfig = {
      ...sampleSamlConfig(),
      entityId: "https://idp2.example.com/saml",
      ssoServiceUrl: "https://idp2.example.com/saml/sso",
      sloServiceUrl: "https://idp2.example.com/saml/slo",
      idpCertificate: "MIICertImported",
      idpCertificates: [],
    };
    vi.mocked(api.importSamlMetadata).mockResolvedValue(imported);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    fireEvent.change(screen.getByTestId("sso-idp-metadata-xml"), {
      target: { value: "<md:EntityDescriptor/>" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-metadata-import-btn"));

    await waitFor(() =>
      expect(api.importSamlMetadata).toHaveBeenCalledWith(
        "adfs",
        "<md:EntityDescriptor/>",
      ),
    );
    await waitFor(() =>
      expect(
        (screen.getByTestId("sso-idp-entity-id") as HTMLInputElement).value,
      ).toBe("https://idp2.example.com/saml"),
    );
    expect(screen.getByTestId("sso-idp-notice").textContent).toMatch(/imported/i);
  });

  it("refreshes metadata from the entered URL for the edited provider (#9193)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([sampleSamlConfig()]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    fireEvent.change(screen.getByTestId("sso-idp-metadata-url"), {
      target: { value: "https://idp.example.com/metadata.xml" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-metadata-refresh-btn"));

    await waitFor(() =>
      expect(api.refreshSamlMetadata).toHaveBeenCalledWith(
        "adfs",
        "https://idp.example.com/metadata.xml",
      ),
    );
  });

  it("shows the persisted metadata schedule and last result, and submits the schedule on save (#9364)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleSamlConfig(),
        metadataUrl: "https://idp.example.com/metadata.xml",
        metadataRefreshIntervalHours: 24,
        metadataLastRefreshedAt: "2026-12-28T12:00:00Z",
        metadataLastRefreshError: "Metadata fetch failed for https://idp.example.com",
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    expect(
      (screen.getByTestId("sso-idp-config-metadata-url") as HTMLInputElement).value,
    ).toBe("https://idp.example.com/metadata.xml");
    expect(
      (screen.getByTestId("sso-idp-config-metadata-interval") as HTMLInputElement)
        .value,
    ).toBe("24");
    expect(screen.getByTestId("sso-idp-metadata-last-refreshed").textContent).toContain(
      "2026-12-28T12:00:00Z",
    );
    expect(screen.getByTestId("sso-idp-metadata-last-error").textContent).toContain(
      "Metadata fetch failed",
    );

    fireEvent.change(screen.getByTestId("sso-idp-config-metadata-interval"), {
      target: { value: "48" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.metadataUrl).toBe("https://idp.example.com/metadata.xml");
    expect(payload.metadataRefreshIntervalHours).toBe(48);
    // Server-maintained result fields are never echoed back on save.
    expect(payload.metadataLastRefreshedAt).toBeUndefined();
    expect(payload.metadataLastRefreshError).toBeUndefined();
  });

  it("reuses the saved metadata URL for one-click refresh when the ad-hoc URL is empty (#9364)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleSamlConfig(),
        metadataUrl: "https://idp.example.com/saved-metadata.xml",
        metadataRefreshIntervalHours: 0,
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    // The ad-hoc refresh input stays empty; the button is enabled by the saved URL.
    const refreshButton = screen.getByTestId(
      "sso-idp-metadata-refresh-btn",
    ) as HTMLButtonElement;
    expect(refreshButton.disabled).toBe(false);
    fireEvent.click(refreshButton);

    await waitFor(() =>
      expect(api.refreshSamlMetadata).toHaveBeenCalledWith(
        "adfs",
        "https://idp.example.com/saved-metadata.xml",
      ),
    );
  });

  it("reconciles the persisted refresh result after a failed ad-hoc refresh, preserving unsaved edits (#9449)", async () => {
    const persisted = {
      ...sampleSamlConfig(),
      metadataUrl: "https://idp.example.com/old.xml",
    };
    const afterFailure = {
      ...persisted,
      metadataUrl: "https://idp.example.com/new.xml",
      metadataLastRefreshedAt: "2026-12-29T00:00:00Z",
      metadataLastRefreshError:
        "Metadata fetch failed for https://idp.example.com/new.xml",
    };
    vi.mocked(api.fetchSsoIdpConfigs)
      .mockResolvedValueOnce([persisted])
      .mockResolvedValue([afterFailure]);
    vi.mocked(api.refreshSamlMetadata).mockRejectedValue(
      new Error("Metadata fetch failed"),
    );
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    // Unrelated unsaved edit that must survive the failure reconcile.
    fireEvent.change(screen.getByTestId("sso-idp-display-name"), {
      target: { value: "ADFS Edited" },
    });
    // Ad-hoc refresh URL differs from the persisted form field URL.
    fireEvent.change(screen.getByTestId("sso-idp-metadata-url"), {
      target: { value: "https://idp.example.com/new.xml" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-metadata-refresh-btn"));

    await waitFor(() =>
      expect(
        (screen.getByTestId("sso-idp-config-metadata-url") as HTMLInputElement)
          .value,
      ).toBe("https://idp.example.com/new.xml"),
    );
    expect(
      (screen.getByTestId("sso-idp-display-name") as HTMLInputElement).value,
    ).toBe("ADFS Edited");
    expect(
      screen.getByTestId("sso-idp-metadata-last-error").textContent,
    ).toContain("Metadata fetch failed");
    expect(
      screen.getByTestId("sso-idp-metadata-last-refreshed").textContent,
    ).toContain("2026-12-29T00:00:00Z");
    // The original refresh error banner survives the reconcile refetch.
    expect(screen.getByTestId("sso-idp-error").textContent).toContain(
      "Metadata fetch failed",
    );

    // A subsequent save sends the reconciled retry target, not the stale form URL.
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.metadataUrl).toBe("https://idp.example.com/new.xml");
    expect(payload.displayName).toBe("ADFS Edited");
  });

  it("rejects an out-of-range metadata refresh interval without saving (#9364)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([sampleSamlConfig()]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    fireEvent.change(screen.getByTestId("sso-idp-config-metadata-interval"), {
      target: { value: "721" },
    });
    expect(
      (screen.getByTestId("sso-idp-config-metadata-interval") as HTMLInputElement)
        .value,
    ).toBe("721");
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    expect(await screen.findByTestId("sso-idp-form-errors")).toBeDefined();
    expect(screen.getByTestId("sso-idp-form-errors").textContent).toMatch(
      /Metadata refresh interval must be/,
    );
    expect(api.saveSsoIdpConfig).not.toHaveBeenCalled();
  });

  it("reconciles the persisted retry target after a failed metadata refresh and saves it (#9449)", async () => {
    // Server failure recording (#9364) persists the target URL + sanitized error but
    // keeps metadataLastRefreshedAt at the previous successful refresh time.
    const persistedAfterFailure: SsoIdpConfig = {
      ...sampleSamlConfig(),
      metadataUrl: "https://idp.example.com/retry-metadata.xml",
      metadataRefreshIntervalHours: 0,
      metadataLastRefreshedAt: "2026-12-28T12:00:00Z",
      metadataLastRefreshError: "Metadata fetch failed for idp.example.com (HTTP 0)",
    };
    vi.mocked(api.fetchSsoIdpConfigs)
      .mockResolvedValueOnce([
        {
          ...sampleSamlConfig(),
          metadataUrl: "https://idp.example.com/saved-metadata.xml",
          metadataRefreshIntervalHours: 0,
          metadataLastRefreshedAt: "2026-12-28T12:00:00Z",
        },
      ])
      .mockResolvedValue([persistedAfterFailure]);
    // The server persists the ad-hoc URL + sanitized error, then rethrows (#9364).
    vi.mocked(api.refreshSamlMetadata).mockRejectedValue(
      new Error("Metadata fetch failed for idp.example.com (HTTP 0)"),
    );
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    // An unrelated unsaved edit made before the refresh must survive reconciliation.
    fireEvent.change(screen.getByTestId("sso-idp-display-name"), {
      target: { value: "ADFS Edited" },
    });
    // Ad-hoc URL differs from the persisted form field, so the server persists the
    // ad-hoc URL as the retry target even though the fetch fails.
    fireEvent.change(screen.getByTestId("sso-idp-metadata-url"), {
      target: { value: "https://idp.example.com/retry-metadata.xml" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-metadata-refresh-btn"));

    await waitFor(() =>
      expect(
        (screen.getByTestId("sso-idp-config-metadata-url") as HTMLInputElement)
          .value,
      ).toBe("https://idp.example.com/retry-metadata.xml"),
    );
    expect(screen.getByTestId("sso-idp-metadata-last-error").textContent).toContain(
      "Metadata fetch failed",
    );
    expect(
      screen.getByTestId("sso-idp-metadata-last-refreshed").textContent,
    ).toContain("2026-12-28T12:00:00Z");
    expect(
      (screen.getByTestId("sso-idp-display-name") as HTMLInputElement).value,
    ).toBe("ADFS Edited");

    // A subsequent save submits the reconciled retry target, not the pre-refresh URL.
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.metadataUrl).toBe("https://idp.example.com/retry-metadata.xml");
    expect(payload.displayName).toBe("ADFS Edited");
  });

  it("keeps a persisted metadata URL edited during a failed refresh instead of the retry target (#9449)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs)
      .mockResolvedValueOnce([
        {
          ...sampleSamlConfig(),
          metadataUrl: "https://idp.example.com/saved-metadata.xml",
          metadataRefreshIntervalHours: 0,
        },
      ])
      .mockResolvedValue([
        {
          ...sampleSamlConfig(),
          metadataUrl: "https://idp.example.com/retry-metadata.xml",
          metadataRefreshIntervalHours: 0,
          metadataLastRefreshError: "Metadata fetch failed for idp.example.com (HTTP 0)",
        },
      ]);
    let rejectRefresh!: (reason?: unknown) => void;
    const pendingRefresh = new Promise<SsoIdpConfig>((_resolve, reject) => {
      rejectRefresh = reject;
    });
    vi.mocked(api.refreshSamlMetadata).mockImplementation(() => pendingRefresh);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    fireEvent.change(screen.getByTestId("sso-idp-metadata-url"), {
      target: { value: "https://idp.example.com/retry-metadata.xml" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-metadata-refresh-btn"));
    await waitFor(() =>
      expect(api.refreshSamlMetadata).toHaveBeenCalledWith(
        "adfs",
        "https://idp.example.com/retry-metadata.xml",
      ),
    );

    // Retyping the persisted field while the refresh is in flight is a newer
    // unsaved admin choice: reconciliation must not overwrite it.
    fireEvent.change(screen.getByTestId("sso-idp-config-metadata-url"), {
      target: { value: "https://idp.example.com/admin-retyped.xml" },
    });
    rejectRefresh(new Error("Metadata fetch failed for idp.example.com (HTTP 0)"));

    // The server-maintained result fields still reconcile for display...
    expect(await screen.findByTestId("sso-idp-metadata-last-error")).toBeDefined();
    // ...but the admin's in-flight edit wins for the next save.
    expect(
      (screen.getByTestId("sso-idp-config-metadata-url") as HTMLInputElement)
        .value,
    ).toBe("https://idp.example.com/admin-retyped.xml");

    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.metadataUrl).toBe("https://idp.example.com/admin-retyped.xml");
  });

  it("preserves an unsaved metadata URL edit when the server rejects the refresh before persisting (#9449)", async () => {
    // The stored URL stays untouched, as on a pre-persistence server rejection
    // (e.g. the refreshSamlMetadata unsafe-URL guard throws before recording).
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleSamlConfig(),
        metadataUrl: "https://idp.example.com/saved-metadata.xml",
        metadataRefreshIntervalHours: 0,
      },
    ]);
    vi.mocked(api.refreshSamlMetadata).mockRejectedValue(
      new Error("metadataUrl must be an absolute https URL"),
    );
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    // Unsaved edit to the persisted field, then a refresh attempt that reuses it
    // (ad-hoc input empty) and is rejected before anything is persisted.
    fireEvent.change(screen.getByTestId("sso-idp-config-metadata-url"), {
      target: { value: "http://idp.example.com/unsafe-metadata.xml" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-metadata-refresh-btn"));
    await waitFor(() =>
      expect(api.refreshSamlMetadata).toHaveBeenCalledWith(
        "adfs",
        "http://idp.example.com/unsafe-metadata.xml",
      ),
    );
    // Settlement: the reconciliation refetch has completed and merged the
    // (unchanged) server result fields.
    await waitFor(() =>
      expect(api.fetchSsoIdpConfigs).toHaveBeenCalledTimes(2),
    );
    await act(async () => {
      /* flush the guarded completion */
    });

    // The unsaved edit is not overwritten by the unchanged stored URL.
    expect(
      (screen.getByTestId("sso-idp-config-metadata-url") as HTMLInputElement)
        .value,
    ).toBe("http://idp.example.com/unsafe-metadata.xml");
    expect(screen.queryByTestId("sso-idp-metadata-last-error")).toBeNull();
  });

  it("does not reconcile a failed metadata refresh into a newer editor session (#9449)", async () => {
    const azureSaml: SsoIdpConfig = {
      ...sampleSamlConfig(),
      id: "azure-saml",
      displayName: "Azure SAML",
      entityId: "https://azure.example.com/saml",
      metadataUrl: "https://azure.example.com/metadata.xml",
      metadataRefreshIntervalHours: 0,
    };
    vi.mocked(api.fetchSsoIdpConfigs)
      .mockResolvedValueOnce([
        {
          ...sampleSamlConfig(),
          metadataUrl: "https://idp.example.com/saved-metadata.xml",
          metadataRefreshIntervalHours: 0,
        },
        azureSaml,
      ])
      .mockResolvedValue([
        {
          ...sampleSamlConfig(),
          metadataUrl: "https://idp.example.com/retry-metadata.xml",
          metadataRefreshIntervalHours: 0,
          metadataLastRefreshError: "Metadata fetch failed for idp.example.com (HTTP 0)",
        },
        azureSaml,
      ]);
    let rejectRefresh!: (reason?: unknown) => void;
    const pendingRefresh = new Promise<SsoIdpConfig>((_resolve, reject) => {
      rejectRefresh = reject;
    });
    vi.mocked(api.refreshSamlMetadata).mockImplementation(() => pendingRefresh);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    fireEvent.change(screen.getByTestId("sso-idp-metadata-url"), {
      target: { value: "https://idp.example.com/retry-metadata.xml" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-metadata-refresh-btn"));
    await waitFor(() =>
      expect(api.refreshSamlMetadata).toHaveBeenCalledWith(
        "adfs",
        "https://idp.example.com/retry-metadata.xml",
      ),
    );

    // Switch to another provider and make an unsaved edit mid-flight.
    fireEvent.click(screen.getByTestId("sso-idp-edit-azure-saml"));
    fireEvent.change(screen.getByTestId("sso-idp-display-name"), {
      target: { value: "Azure Edited" },
    });

    rejectRefresh(new Error("Metadata fetch failed for idp.example.com (HTTP 0)"));
    await waitFor(() =>
      expect(api.fetchSsoIdpConfigs).toHaveBeenCalledTimes(2),
    );
    await act(async () => {
      /* flush the guarded completion */
    });

    // The newer session is untouched: no adfs retry target or error leaked into it.
    expect(
      (screen.getByTestId("sso-idp-id") as HTMLInputElement).value,
    ).toBe("azure-saml");
    expect(
      (screen.getByTestId("sso-idp-display-name") as HTMLInputElement).value,
    ).toBe("Azure Edited");
    expect(
      (screen.getByTestId("sso-idp-config-metadata-url") as HTMLInputElement)
        .value,
    ).toBe("https://azure.example.com/metadata.xml");
    expect(screen.queryByTestId("sso-idp-metadata-last-error")).toBeNull();
  });

  it("does not reopen a cancelled editor when a deferred metadata import resolves late (#9219)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([sampleSamlConfig()]);
    let resolveImport!: (value: SsoIdpConfig) => void;
    const pendingImport = new Promise<SsoIdpConfig>((resolve) => {
      resolveImport = resolve;
    });
    vi.mocked(api.importSamlMetadata).mockImplementation(() => pendingImport);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    fireEvent.change(screen.getByTestId("sso-idp-metadata-xml"), {
      target: { value: "<md:EntityDescriptor/>" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-metadata-import-btn"));
    await waitFor(() =>
      expect(api.importSamlMetadata).toHaveBeenCalledWith(
        "adfs",
        "<md:EntityDescriptor/>",
      ),
    );

    // Cancel mid-flight: the late completion must not resurrect this editor.
    fireEvent.click(screen.getByTestId("sso-idp-cancel"));
    expect(screen.queryByTestId("sso-idp-form")).toBeNull();

    resolveImport({
      ...sampleSamlConfig(),
      entityId: "https://idp2.example.com/saml",
      ssoServiceUrl: "https://idp2.example.com/saml/sso",
      idpCertificate: "MIICertImported",
    });
    // applyMetadataOutcome reloads the list (2nd fetch) before its guarded openEdit.
    await waitFor(() =>
      expect(api.fetchSsoIdpConfigs).toHaveBeenCalledTimes(2),
    );
    await act(async () => {
      /* flush the guarded completion */
    });

    expect(screen.queryByTestId("sso-idp-form")).toBeNull();
  });

  it("does not overwrite a newer editor session when a deferred metadata refresh resolves late (#9219)", async () => {
    const azureSaml: SsoIdpConfig = {
      ...sampleSamlConfig(),
      id: "azure-saml",
      displayName: "Azure SAML",
      entityId: "https://azure.example.com/saml",
    };
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      sampleSamlConfig(),
      azureSaml,
    ]);
    let resolveRefresh!: (value: SsoIdpConfig) => void;
    const pendingRefresh = new Promise<SsoIdpConfig>((resolve) => {
      resolveRefresh = resolve;
    });
    vi.mocked(api.refreshSamlMetadata).mockImplementation(() => pendingRefresh);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    fireEvent.change(screen.getByTestId("sso-idp-metadata-url"), {
      target: { value: "https://idp.example.com/metadata.xml" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-metadata-refresh-btn"));
    await waitFor(() =>
      expect(api.refreshSamlMetadata).toHaveBeenCalledWith(
        "adfs",
        "https://idp.example.com/metadata.xml",
      ),
    );

    // Switch to another provider and make an unsaved edit mid-flight.
    fireEvent.click(screen.getByTestId("sso-idp-edit-azure-saml"));
    fireEvent.change(screen.getByTestId("sso-idp-display-name"), {
      target: { value: "Azure Edited" },
    });

    resolveRefresh({
      ...sampleSamlConfig(),
      entityId: "https://idp2.example.com/saml",
      ssoServiceUrl: "https://idp2.example.com/saml/sso",
      idpCertificate: "MIICertImported",
    });
    await waitFor(() =>
      expect(api.fetchSsoIdpConfigs).toHaveBeenCalledTimes(2),
    );
    await act(async () => {
      /* flush the guarded completion */
    });

    // The newer session is untouched: still Azure SAML, unsaved edit intact,
    // and the late adfs refresh did not repopulate the form from its result.
    expect(
      (screen.getByTestId("sso-idp-id") as HTMLInputElement).value,
    ).toBe("azure-saml");
    expect(
      (screen.getByTestId("sso-idp-display-name") as HTMLInputElement).value,
    ).toBe("Azure Edited");
    expect(
      (screen.getByTestId("sso-idp-entity-id") as HTMLInputElement).value,
    ).toBe("https://azure.example.com/saml");
  });

  it("submits the SP encryption keypair on SAML create and blocks a half-pair (#9272)", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));
    fireEvent.change(screen.getByTestId("sso-idp-type"), {
      target: { value: "SAML" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-id"), {
      target: { value: "adfs-enc" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-entity-id"), {
      target: { value: "https://idp.example.com/saml" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-sso-url"), {
      target: { value: "https://idp.example.com/saml/sso" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-idp-cert"), {
      target: { value: "MIICertIdp" },
    });
    // Certificate without a private key is a half-pair: blocked client-side.
    fireEvent.change(screen.getByTestId("sso-idp-encryption-cert"), {
      target: { value: "MIICertEnc" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    expect(await screen.findByTestId("sso-idp-form-errors")).toBeDefined();
    expect(screen.getByTestId("sso-idp-form-errors").textContent).toMatch(
      /encryption certificate and private key must be supplied together/,
    );
    expect(api.saveSsoIdpConfig).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("sso-idp-encryption-key"), {
      target: { value: "enc-private-key-value" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.encryptionCertificate).toBe("MIICertEnc");
    expect(payload.encryptionPrivateKey).toBe("enc-private-key-value");
    expect(payload.clearEncryptionKeypair).toBeUndefined();
  });

  it("keeps the stored encryption key on blank edit and clears only on explicit clear (#9272)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleSamlConfig(),
        encryptionCertificate: "MIICertEnc",
        encryptionPrivateKeyConfigured: true,
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    // Public cert prefilled; the private key is never rendered back.
    expect(
      (screen.getByTestId("sso-idp-encryption-cert") as HTMLTextAreaElement)
        .value,
    ).toBe("MIICertEnc");
    expect(
      (screen.getByTestId("sso-idp-encryption-key") as HTMLTextAreaElement)
        .value,
    ).toBe("");
    expect(screen.getByTestId("sso-idp-encryption-key-keep")).toBeDefined();
    expect(screen.getByTestId("sso-idp-encryption-clear")).toBeDefined();

    // Blank key on edit keeps the stored key: no key material, no clear instruction.
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    let payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.encryptionCertificate).toBe("MIICertEnc");
    expect(payload.encryptionPrivateKey).toBeUndefined();
    expect(payload.clearEncryptionKeypair).toBeUndefined();

    // Explicit clear: fields disabled (values retained in form state), payload carries
    // only the instruction. Unchecking first restores the certificate exactly (Codex P2).
    vi.mocked(api.saveSsoIdpConfig).mockClear();
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));
    fireEvent.click(screen.getByTestId("sso-idp-encryption-clear"));
    const encCert = screen.getByTestId(
      "sso-idp-encryption-cert",
    ) as HTMLTextAreaElement;
    expect(encCert.disabled).toBe(true);
    expect(encCert.value).toBe("MIICertEnc");
    expect(screen.queryByTestId("sso-idp-encryption-key-keep")).toBeNull();
    fireEvent.click(screen.getByTestId("sso-idp-encryption-clear"));
    expect(encCert.disabled).toBe(false);
    expect(encCert.value).toBe("MIICertEnc");
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.clearEncryptionKeypair).toBeUndefined();
    expect(payload.encryptionCertificate).toBe("MIICertEnc");

    // Re-open and clear for real.
    vi.mocked(api.saveSsoIdpConfig).mockClear();
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));
    fireEvent.click(screen.getByTestId("sso-idp-encryption-clear"));
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.clearEncryptionKeypair).toBe(true);
    expect(payload.encryptionCertificate).toBeUndefined();
    expect(payload.encryptionPrivateKey).toBeUndefined();
  });

  it("submits SAML protocol options and staged pairs on create, blocking a staged half-pair (#9317)", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));
    fireEvent.change(screen.getByTestId("sso-idp-type"), {
      target: { value: "SAML" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-id"), {
      target: { value: "adfs-proto" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-entity-id"), {
      target: { value: "https://idp.example.com/saml" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-sso-url"), {
      target: { value: "https://idp.example.com/saml/sso" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-idp-cert"), {
      target: { value: "MIICertIdp" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-nameid-format"), {
      target: { value: "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-force-authn"));
    // #9363: the IdP-initiated opt-in starts off with no warning; ticking it shows the
    // CSRF/security warning and the explicit boolean rides the save payload.
    expect(screen.queryByTestId("sso-idp-allow-idp-initiated-warning")).toBeNull();
    fireEvent.click(screen.getByTestId("sso-idp-allow-idp-initiated"));
    expect(
      screen.getByTestId("sso-idp-allow-idp-initiated-warning").textContent,
    ).toMatch(/Security warning/);
    fireEvent.change(screen.getByTestId("sso-idp-authn-context"), {
      target: {
        value: "urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport",
      },
    });
    // Staged certificate without its private key is a half-pair: blocked client-side.
    fireEvent.change(screen.getByTestId("sso-idp-secondary-signing-cert"), {
      target: { value: "MIICertSp2" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    expect(await screen.findByTestId("sso-idp-form-errors")).toBeDefined();
    expect(screen.getByTestId("sso-idp-form-errors").textContent).toMatch(
      /Secondary SP signing certificate and private key must be supplied together/,
    );
    expect(api.saveSsoIdpConfig).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("sso-idp-secondary-signing-key"), {
      target: { value: "staged-signing-key-value" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-secondary-encryption-cert"), {
      target: { value: "MIICertEnc2" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-secondary-encryption-key"), {
      target: { value: "staged-encryption-key-value" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.nameIdFormat).toBe(
      "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent",
    );
    expect(payload.forceAuthn).toBe(true);
    expect(payload.allowIdpInitiated).toBe(true);
    expect(payload.authnContextClassRef).toBe(
      "urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport",
    );
    expect(payload.secondarySigningCertificate).toBe("MIICertSp2");
    expect(payload.secondarySigningPrivateKey).toBe("staged-signing-key-value");
    expect(payload.secondaryEncryptionCertificate).toBe("MIICertEnc2");
    expect(payload.secondaryEncryptionPrivateKey).toBe(
      "staged-encryption-key-value",
    );
    expect(payload.clearSecondarySigningKeypair).toBeUndefined();
    expect(payload.clearSecondaryEncryptionKeypair).toBeUndefined();
  });

  it("gates transient NameID behind the Stable Attribute and submits both trimmed (#9416)", async () => {
    const TRANSIENT = "urn:oasis:names:tc:SAML:2.0:nameid-format:transient";
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));
    fireEvent.change(screen.getByTestId("sso-idp-type"), {
      target: { value: "SAML" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-id"), {
      target: { value: "adfs-transient" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-entity-id"), {
      target: { value: "https://idp.example.com/saml" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-sso-url"), {
      target: { value: "https://idp.example.com/saml/sso" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-idp-cert"), {
      target: { value: "MIICertIdp" },
    });

    // Without a Stable Attribute the transient option is disabled and the help explains why.
    const formatSelect = screen.getByTestId(
      "sso-idp-nameid-format",
    ) as HTMLSelectElement;
    const transientOption = formatSelect.querySelector(
      `option[value="${TRANSIENT}"]`,
    ) as HTMLOptionElement;
    expect(transientOption).not.toBeNull();
    expect(transientOption.disabled).toBe(true);
    expect(screen.getByTestId("sso-idp-transient-stable-help")).toBeDefined();

    // Filling the Stable Attribute enables transient; both submit trimmed.
    fireEvent.change(screen.getByTestId("sso-idp-stable-attribute"), {
      target: { value: "  uid  " },
    });
    expect(transientOption.disabled).toBe(false);
    fireEvent.change(formatSelect, { target: { value: TRANSIENT } });
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.nameIdFormat).toBe(TRANSIENT);
    expect(payload.stableAttribute).toBe("uid");
  });

  it("offers extended NameID formats without a Stable Attribute gate and submits the selection (#9952)", async () => {
    const EXTENDED = [
      "urn:oasis:names:tc:SAML:2.0:nameid-format:kerberos",
      "urn:oasis:names:tc:SAML:1.1:nameid-format:X509SubjectName",
      "urn:oasis:names:tc:SAML:1.1:nameid-format:WindowsDomainQualifiedName",
    ];
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));
    fireEvent.change(screen.getByTestId("sso-idp-type"), {
      target: { value: "SAML" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-id"), {
      target: { value: "adfs-kerberos" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-entity-id"), {
      target: { value: "https://idp.example.com/saml" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-sso-url"), {
      target: { value: "https://idp.example.com/saml/sso" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-idp-cert"), {
      target: { value: "MIICertIdp" },
    });

    // All three extended formats are offered enabled (no Stable Attribute in the form)
    // and the canonicalization help appears only while one is selected.
    const formatSelect = screen.getByTestId(
      "sso-idp-nameid-format",
    ) as HTMLSelectElement;
    for (const urn of EXTENDED) {
      const option = formatSelect.querySelector(
        `option[value="${urn}"]`,
      ) as HTMLOptionElement;
      expect(option).not.toBeNull();
      expect(option.disabled).toBe(false);
    }
    expect(screen.queryByTestId("sso-idp-extended-nameid-help")).toBeNull();

    fireEvent.change(formatSelect, { target: { value: EXTENDED[0] } });
    expect(screen.getByTestId("sso-idp-extended-nameid-help")).toBeDefined();

    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.nameIdFormat).toBe(EXTENDED[0]);
    // No Stable Attribute was entered: the payload carries the blank (server treats it
    // as unset), proving the extended format needed no stable-attribute gate.
    expect(payload.stableAttribute).toBe("");
  });

  it("prefills transient NameID with its Stable Attribute on edit and blocks clearing the attribute alone (#9416)", async () => {
    const TRANSIENT = "urn:oasis:names:tc:SAML:2.0:nameid-format:transient";
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleSamlConfig(),
        nameIdFormat: TRANSIENT,
        stableAttribute: "employeeNumber",
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    expect(
      (screen.getByTestId("sso-idp-nameid-format") as HTMLSelectElement).value,
    ).toBe(TRANSIENT);
    expect(
      (screen.getByTestId("sso-idp-stable-attribute") as HTMLInputElement).value,
    ).toBe("employeeNumber");
    const transientOption = (
      screen.getByTestId("sso-idp-nameid-format") as HTMLSelectElement
    ).querySelector(
      `option[value="${TRANSIENT}"]`,
    ) as HTMLOptionElement;
    expect(transientOption.disabled).toBe(false);

    // Clearing the Stable Attribute while transient stays selected is blocked client-side.
    fireEvent.change(screen.getByTestId("sso-idp-stable-attribute"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    expect(await screen.findByTestId("sso-idp-form-errors")).toBeDefined();
    expect(screen.getByTestId("sso-idp-form-errors").textContent).toMatch(
      /transient NameID format requires a Stable Attribute/i,
    );
    expect(api.saveSsoIdpConfig).not.toHaveBeenCalled();
  });

  it("prefills SAML protocol options and staged certs on edit without staged keys, and clears only on explicit clear (#9317)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleSamlConfig(),
        nameIdFormat: "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent",
        forceAuthn: true,
        allowIdpInitiated: true,
        authnContextClassRef:
          "urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport",
        secondarySigningCertificate: "MIICertSp2",
        secondarySigningPrivateKeyConfigured: true,
        secondaryEncryptionCertificate: "MIICertEnc2",
        secondaryEncryptionPrivateKeyConfigured: true,
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    expect(
      (screen.getByTestId("sso-idp-nameid-format") as HTMLSelectElement).value,
    ).toBe("urn:oasis:names:tc:SAML:2.0:nameid-format:persistent");
    expect(
      (screen.getByTestId("sso-idp-force-authn") as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (screen.getByTestId("sso-idp-allow-idp-initiated") as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect(
      screen.getByTestId("sso-idp-allow-idp-initiated-warning").textContent,
    ).toMatch(/Security warning/);
    expect(
      (screen.getByTestId("sso-idp-authn-context") as HTMLInputElement).value,
    ).toBe("urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport");
    // Staged certificates are public and prefilled; staged private keys never render back.
    expect(
      (screen.getByTestId(
        "sso-idp-secondary-signing-cert",
      ) as HTMLTextAreaElement).value,
    ).toBe("MIICertSp2");
    expect(
      (screen.getByTestId(
        "sso-idp-secondary-signing-key",
      ) as HTMLTextAreaElement).value,
    ).toBe("");
    expect(
      screen.getByTestId("sso-idp-secondary-signing-key-keep"),
    ).toBeDefined();
    expect(screen.getByTestId("sso-idp-secondary-signing-clear")).toBeDefined();
    expect(
      screen.getByTestId("sso-idp-secondary-encryption-clear"),
    ).toBeDefined();

    // Blank staged keys keep the stored material; options round-trip as configured.
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    let payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.nameIdFormat).toBe(
      "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent",
    );
    expect(payload.forceAuthn).toBe(true);
    expect(payload.secondarySigningCertificate).toBe("MIICertSp2");
    expect(payload.secondarySigningPrivateKey).toBeUndefined();
    expect(payload.clearSecondarySigningKeypair).toBeUndefined();

    // Explicit staged clears send only the instructions.
    vi.mocked(api.saveSsoIdpConfig).mockClear();
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));
    fireEvent.click(screen.getByTestId("sso-idp-secondary-signing-clear"));
    fireEvent.click(screen.getByTestId("sso-idp-secondary-encryption-clear"));
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.clearSecondarySigningKeypair).toBe(true);
    expect(payload.secondarySigningCertificate).toBeUndefined();
    expect(payload.secondarySigningPrivateKey).toBeUndefined();
    expect(payload.clearSecondaryEncryptionKeypair).toBe(true);
    expect(payload.secondaryEncryptionCertificate).toBeUndefined();
    expect(payload.secondaryEncryptionPrivateKey).toBeUndefined();
  });

  // ------------------------------------------------- claim overrides + dry-run preview (#9241)

  it("prefills claim override fields on OIDC edit and submits them trimmed (#9241)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleConfig(),
        usernameClaim: "upn",
        emailClaim: "mail",
        groupsClaim: "memberOf",
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    expect(
      (screen.getByTestId("sso-idp-username-claim") as HTMLInputElement).value,
    ).toBe("upn");
    expect((screen.getByTestId("sso-idp-email-claim") as HTMLInputElement).value).toBe(
      "mail",
    );
    expect((screen.getByTestId("sso-idp-groups-claim") as HTMLInputElement).value).toBe(
      "memberOf",
    );

    fireEvent.change(screen.getByTestId("sso-idp-username-claim"), {
      target: { value: "  " },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    // Blank override submits undefined (historical defaults), the others round-trip.
    expect(payload.usernameClaim).toBeUndefined();
    expect(payload.emailClaim).toBe("mail");
    expect(payload.groupsClaim).toBe("memberOf");
  });

  // ------------------------------------------------- OIDC policy controls (#9318)

  it("prefills OIDC policy fields on edit and submits parsed values (#9318)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleConfig(),
        prompt: "login consent",
        acrValues: ["phr", "urn:mace:incommon:iap:silver"],
        maxAge: 300,
        requiredAcrValues: ["phr"],
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    expect((screen.getByTestId("sso-idp-prompt") as HTMLInputElement).value).toBe(
      "login consent",
    );
    expect((screen.getByTestId("sso-idp-acr-values") as HTMLInputElement).value).toBe(
      "phr urn:mace:incommon:iap:silver",
    );
    expect((screen.getByTestId("sso-idp-required-acr") as HTMLInputElement).value).toBe("phr");
    expect((screen.getByTestId("sso-idp-max-age") as HTMLInputElement).value).toBe("300");

    fireEvent.change(screen.getByTestId("sso-idp-acr-values"), {
      target: { value: "  phr   mfa " },
    });
    fireEvent.change(screen.getByTestId("sso-idp-max-age"), { target: { value: "600" } });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.prompt).toBe("login consent");
    expect(payload.acrValues).toEqual(["phr", "mfa"]);
    expect(payload.requiredAcrValues).toEqual(["phr"]);
    expect(payload.maxAge).toBe(600);
  });

  it("rejects an invalid OIDC prompt and max_age locally (#9318)", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    fireEvent.change(screen.getByTestId("sso-idp-prompt"), {
      target: { value: "none login" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-max-age"), { target: { value: "soon" } });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    const errors = await screen.findByTestId("sso-idp-form-errors");
    expect(errors.textContent).toMatch(/prompt/);
    expect(errors.textContent).toMatch(/max_age/);
    expect(api.saveSsoIdpConfig).not.toHaveBeenCalled();
  });

  // ------------------------------------------------- display order (#9567)

  it("prefills display order on edit, submits it parsed, and submits undefined when cleared (#9567)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      { ...sampleConfig(), displayOrder: 7 },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    expect(
      (screen.getByTestId("sso-idp-display-order") as HTMLInputElement).value,
    ).toBe("7");
    expect(screen.getByTestId("sso-idp-display-order-help")).toBeVisible();

    fireEvent.change(screen.getByTestId("sso-idp-display-order"), {
      target: { value: " -3 " },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0].displayOrder).toBe(-3);

    // Clearing the field submits undefined (unordered; server clears the stored order).
    vi.mocked(api.saveSsoIdpConfig).mockClear();
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    fireEvent.change(screen.getByTestId("sso-idp-display-order"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    expect(
      vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0].displayOrder,
    ).toBeUndefined();
  });

  it("rejects a non-integer display order locally and shows the field on create (#9567)", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));
    expect(screen.getByTestId("sso-idp-display-order")).toBeVisible();

    fireEvent.change(screen.getByTestId("sso-idp-id"), { target: { value: "okta2" } });
    fireEvent.change(screen.getByTestId("sso-idp-issuer"), {
      target: { value: "https://idp.example.com" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-id"), {
      target: { value: "cms" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-secret"), {
      target: { value: "secret" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-display-order"), {
      target: { value: "1.5" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    const errors = await screen.findByTestId("sso-idp-form-errors");
    expect(errors.textContent).toMatch(/Display order/);
    expect(api.saveSsoIdpConfig).not.toHaveBeenCalled();
  });

  it("runs the dry-run preview with unsaved form values and renders matched roles (#9241)", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    fireEvent.change(screen.getByTestId("sso-idp-username-claim"), {
      target: { value: "upn" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-claim-preview-claims"), {
      target: {
        value: JSON.stringify({
          upn: "preview.user",
          email_verified: true,
          groups: ["cms-editors"],
        }),
      },
    });
    fireEvent.click(screen.getByTestId("sso-idp-claim-preview-run"));

    await waitFor(() =>
      expect(api.previewSsoClaimMapping).toHaveBeenCalledTimes(1),
    );
    const [previewId, request] = vi.mocked(api.previewSsoClaimMapping).mock.calls[0];
    expect(previewId).toBe("okta");
    // Claims travel as raw JSON text (the production CXF provider drops bound Map fields).
    expect(typeof request.claimsJson).toBe("string");
    expect(JSON.parse(request.claimsJson)).toEqual({
      upn: "preview.user",
      email_verified: true,
      groups: ["cms-editors"],
    });
    // Unsaved editor values ride along; blank email/groups restore defaults server-side.
    expect(request.usernameClaim).toBe("upn");
    expect(request.emailClaim).toBe("");
    expect(request.groupsClaim).toBe("");
    expect(JSON.parse(request.claimRoleMappingsJson ?? "[]")).toEqual([
      { sourceClaim: "groups", externalValue: "cms-editors", roleName: "Editor" },
    ]);
    // A preview never saves.
    expect(api.saveSsoIdpConfig).not.toHaveBeenCalled();

    expect(
      (await screen.findByTestId("sso-idp-claim-preview-result")).textContent,
    ).toContain("preview.user");
    expect(screen.getByTestId("sso-idp-claim-preview-matched").textContent).toContain(
      "Editor",
    );
    expect(screen.getByTestId("sso-idp-claim-preview-unmatched").textContent).toContain(
      "None",
    );
    expect(screen.getByTestId("sso-idp-claim-preview-email").textContent).toContain(
      "preview.user@example.com",
    );
    expect(screen.getByTestId("sso-idp-claim-preview-notice").textContent).toContain(
      "Dry-run preview only",
    );
  });

  it("localizes unmatched-mapping reasons from reasonCode and clears stale results (#9241)", async () => {
    vi.mocked(api.previewSsoClaimMapping).mockResolvedValue({
      id: "okta",
      type: "OIDC",
      resolvedUserName: "preview.user",
      userNameSource: "preferred_username",
      effectiveUsernameClaim: "preferred_username",
      effectiveEmailClaim: "email",
      effectiveGroupsClaim: "groups",
      groupValues: ["other-group"],
      matchedRoles: [],
      unmatchedRoles: ["Editor"],
      rolesCanonicalized: true,
      mappings: [
        {
          sourceClaim: "groups",
          externalValue: "cms-editors",
          roleName: "Editor",
          matched: false,
          claimValues: ["other-group"],
          reason: "Claim 'groups' does not contain the required value 'cms-editors'",
          reasonCode: "VALUE_MISMATCH",
        },
      ],
      messages: [],
    });
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    fireEvent.click(screen.getByTestId("sso-idp-claim-preview-run"));

    // The TMX-rendered reason substitutes {0}/{1} instead of showing raw server English.
    const mappings = await screen.findByTestId("sso-idp-claim-preview-mappings");
    expect(mappings.textContent).toContain("groups");
    expect(mappings.textContent).toContain("cms-editors");
    expect(mappings.textContent).not.toContain("Claim 'groups'");

    // A failing rerun (server rejects the override) clears the previous success.
    vi.mocked(api.previewSsoClaimMapping).mockRejectedValueOnce(
      new Error("usernameClaim must be a single claim name"),
    );
    fireEvent.click(screen.getByTestId("sso-idp-claim-preview-run"));
    expect(await screen.findByTestId("sso-idp-claim-preview-error")).toBeDefined();
    expect(screen.queryByTestId("sso-idp-claim-preview-result")).toBeNull();
  });

  it("rejects invalid preview JSON locally without calling the API (#9241)", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    fireEvent.change(screen.getByTestId("sso-idp-claim-preview-claims"), {
      target: { value: "{not json" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-claim-preview-run"));

    expect(await screen.findByTestId("sso-idp-claim-preview-error")).toBeDefined();
    expect(screen.getByTestId("sso-idp-claim-preview-error").textContent).toMatch(
      /valid JSON object/,
    );
    expect(api.previewSsoClaimMapping).not.toHaveBeenCalled();
  });

  it("offers no OIDC claim fields on SAML edit but shows the SAML preview panel (#9241, #9564)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      { ...sampleConfig(), id: "adfs", type: "SAML" as const },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    expect(screen.queryByTestId("sso-idp-username-claim")).toBeNull();
    expect(screen.queryByTestId("sso-idp-email-claim")).toBeNull();
    expect(screen.queryByTestId("sso-idp-groups-claim")).toBeNull();
    expect(screen.queryByTestId("sso-idp-prompt")).toBeNull();
    expect(screen.queryByTestId("sso-idp-acr-values")).toBeNull();
    expect(screen.queryByTestId("sso-idp-required-acr")).toBeNull();
    expect(screen.queryByTestId("sso-idp-max-age")).toBeNull();
    // SAML preview replaces the OIDC claims textarea with SAML attribute/NameID inputs.
    expect(screen.getByTestId("sso-idp-claim-preview-panel")).toBeVisible();
    expect(screen.queryByTestId("sso-idp-claim-preview-claims")).toBeNull();
    expect(screen.getByTestId("sso-idp-claim-preview-saml-attributes")).toBeVisible();
    expect(screen.getByTestId("sso-idp-claim-preview-nameid")).toBeVisible();
    expect(screen.getByTestId("sso-idp-claim-preview-saml-hint").textContent).toContain(
      "SAML",
    );
  });

  it("runs the SAML dry-run preview with sample attributes and renders display name (#9564)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      { ...sampleConfig(), id: "adfs", type: "SAML" as const, stableAttribute: "uid" },
    ]);
    vi.mocked(api.previewSsoClaimMapping).mockResolvedValue({
      id: "adfs",
      type: "SAML",
      resolvedUserName: "preview.user",
      userNameSource: "stableAttribute",
      resolvedEmail: "preview.user@example.com",
      resolvedDisplayName: "Preview User",
      effectiveStableAttribute: "uid",
      matchedRoles: ["Editor"],
      unmatchedRoles: [],
      rolesCanonicalized: true,
      mappings: [
        {
          sourceClaim: "groups",
          externalValue: "cms-editors",
          roleName: "Editor",
          matched: true,
          claimValues: ["cms-editors"],
        },
      ],
      messages: [],
    });
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    fireEvent.change(screen.getByTestId("sso-idp-claim-preview-saml-attributes"), {
      target: {
        value: JSON.stringify({
          uid: "preview.user",
          mail: "preview.user@example.com",
          displayName: "Preview User",
          groups: ["cms-editors"],
        }),
      },
    });
    fireEvent.change(screen.getByTestId("sso-idp-claim-preview-nameid"), {
      target: { value: "opaque-name-id" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-claim-preview-run"));

    await waitFor(() =>
      expect(api.previewSsoClaimMapping).toHaveBeenCalledTimes(1),
    );
    const [previewId, request] = vi.mocked(api.previewSsoClaimMapping).mock.calls[0];
    expect(previewId).toBe("adfs");
    expect(JSON.parse(request.samlAttributesJson ?? "{}")).toEqual({
      uid: "preview.user",
      mail: "preview.user@example.com",
      displayName: "Preview User",
      groups: ["cms-editors"],
    });
    expect(request.nameId).toBe("opaque-name-id");
    // Unsaved stableAttribute from the form rides along as a three-state override.
    expect(request.stableAttribute).toBe("uid");
    expect(request.claimsJson).toBeUndefined();
    expect(JSON.parse(request.claimRoleMappingsJson ?? "[]")).toEqual([
      { sourceClaim: "groups", externalValue: "cms-editors", roleName: "Editor" },
    ]);
    expect(api.saveSsoIdpConfig).not.toHaveBeenCalled();

    const preview = await screen.findByTestId("sso-idp-claim-preview-result");
    expect(preview.textContent).toContain("preview.user");
    expect(screen.getByTestId("sso-idp-claim-preview-display-name").textContent).toContain(
      "Preview User",
    );
    expect(screen.getByTestId("sso-idp-claim-preview-email").textContent).toContain(
      "preview.user@example.com",
    );
    expect(screen.getByTestId("sso-idp-claim-preview-matched").textContent).toContain(
      "Editor",
    );
    // SAML preview has no OIDC groups-claim row.
    expect(screen.queryByTestId("sso-idp-claim-preview-groups")).toBeNull();
  });

  it("rejects invalid SAML preview JSON locally without calling the API (#9564)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      { ...sampleConfig(), id: "adfs", type: "SAML" as const },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    fireEvent.change(screen.getByTestId("sso-idp-claim-preview-saml-attributes"), {
      target: { value: '["not", "an", "object"]' },
    });
    fireEvent.click(screen.getByTestId("sso-idp-claim-preview-run"));

    expect(await screen.findByTestId("sso-idp-claim-preview-error")).toBeDefined();
    expect(screen.getByTestId("sso-idp-claim-preview-error").textContent).toMatch(
      /Sample SAML attributes must be a valid JSON object/,
    );
    expect(api.previewSsoClaimMapping).not.toHaveBeenCalled();
  });

  it("shows the SAML-specific unresolved hint when no user name resolves (#9564)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      { ...sampleConfig(), id: "adfs", type: "SAML" as const },
    ]);
    vi.mocked(api.previewSsoClaimMapping).mockResolvedValue({
      id: "adfs",
      type: "SAML",
      matchedRoles: [],
      unmatchedRoles: ["Editor"],
      rolesCanonicalized: true,
      mappings: [],
      messages: [],
    });
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));
    fireEvent.click(screen.getByTestId("sso-idp-claim-preview-run"));

    expect(
      (await screen.findByTestId("sso-idp-claim-preview-username")).textContent,
    ).toContain("No user name could be resolved from the sample NameID or stable attribute.");
    expect(screen.getByTestId("sso-idp-claim-preview-display-name").textContent).toContain(
      "None",
    );
  });

  // --------------------------------------- OIDC discovery refresh (#9273)

  it("fetches OIDC discovery for a saved provider and shows the inline diff (#9273)", async () => {
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    const button = screen.getByTestId("sso-idp-discovery-refresh");
    expect(button.textContent).toContain("Fetch from discovery");
    fireEvent.click(button);

    await waitFor(() =>
      expect(api.refreshSsoOidcDiscovery).toHaveBeenCalledWith("okta"),
    );
    const result = await screen.findByTestId("sso-idp-discovery-result");
    expect(result.textContent).toContain("Discovery updated 2 field(s).");
    expect(screen.getByTestId("sso-idp-discovery-changes").textContent).toContain(
      "authorizationEndpoint",
    );
    expect(
      screen.getByTestId("sso-idp-discovery-change-authorizationEndpoint").textContent,
    ).toContain("https://idp.example.com/oauth2/authorize");
    // Status is rendered through localized TMX strings only, never raw server messages.
    expect(screen.queryByTestId("sso-idp-discovery-messages")).toBeNull();
    // Refreshed values populate the form state (auth method select reflects discovery).
    expect(
      (screen.getByTestId("sso-idp-token-auth-method") as HTMLSelectElement).value,
    ).toBe("client_secret_post");
    // With endpoints present the button now offers a refresh.
    expect(screen.getByTestId("sso-idp-discovery-refresh").textContent).toContain(
      "Refresh discovery",
    );
  });

  it("surfaces OIDC discovery refresh errors inline (#9273)", async () => {
    vi.mocked(api.refreshSsoOidcDiscovery).mockRejectedValue(
      new Error("OIDC discovery issuer does not match the configured issuer"),
    );
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    fireEvent.click(screen.getByTestId("sso-idp-discovery-refresh"));

    const error = await screen.findByTestId("sso-idp-discovery-error");
    expect(error.textContent).toContain(
      "OIDC discovery issuer does not match the configured issuer",
    );
    expect(screen.queryByTestId("sso-idp-discovery-result")).toBeNull();
  });

  it("offers OIDC discovery refresh only for OIDC providers (#9273)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([sampleSamlConfig()]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    expect(screen.queryByTestId("sso-idp-discovery-refresh")).toBeNull();
  });

  it("does not apply a late discovery result to a newer editor session (#9273)", async () => {
    const azure: SsoIdpConfig = {
      ...sampleConfig(),
      id: "azure",
      displayName: "Azure OIDC",
    };
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([sampleConfig(), azure]);
    let resolveDiscovery!: (
      value: Awaited<ReturnType<typeof api.refreshSsoOidcDiscovery>>,
    ) => void;
    const pending = new Promise<
      Awaited<ReturnType<typeof api.refreshSsoOidcDiscovery>>
    >((resolve) => {
      resolveDiscovery = resolve;
    });
    vi.mocked(api.refreshSsoOidcDiscovery).mockImplementation(() => pending);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    fireEvent.click(screen.getByTestId("sso-idp-discovery-refresh"));
    await waitFor(() =>
      expect(api.refreshSsoOidcDiscovery).toHaveBeenCalledWith("okta"),
    );

    fireEvent.click(screen.getByTestId("sso-idp-edit-azure"));
    fireEvent.change(screen.getByTestId("sso-idp-display-name"), {
      target: { value: "Azure Edited" },
    });

    resolveDiscovery({
      id: "okta",
      type: "OIDC",
      issuer: "https://idp.example.com",
      changed: true,
      changes: [
        {
          field: "authorizationEndpoint",
          newValue: "https://idp.example.com/oauth2/authorize",
        },
      ],
      config: {
        ...sampleConfig(),
        authorizationEndpoint: "https://idp.example.com/oauth2/authorize",
      },
      messages: [],
    });
    await waitFor(() =>
      expect(api.fetchSsoIdpConfigs).toHaveBeenCalledTimes(2),
    );
    await act(async () => {
      /* flush the guarded completion */
    });

    expect(
      (screen.getByTestId("sso-idp-display-name") as HTMLInputElement).value,
    ).toBe("Azure Edited");
    expect(screen.queryByTestId("sso-idp-discovery-result")).toBeNull();
  });

  it("requires unsaved issuer edits to be saved before discovery refresh (#9273 Codex P2)", async () => {
    vi.mocked(api.refreshSsoOidcDiscovery).mockClear();
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    fireEvent.change(screen.getByTestId("sso-idp-issuer"), {
      target: { value: "https://other.example.com" },
    });

    fireEvent.click(screen.getByTestId("sso-idp-discovery-refresh"));

    const error = await screen.findByTestId("sso-idp-discovery-error");
    expect(error.textContent).toContain(
      "Save issuer changes before fetching discovery.",
    );
    expect(api.refreshSsoOidcDiscovery).not.toHaveBeenCalled();
    expect(screen.queryByTestId("sso-idp-discovery-result")).toBeNull();
  });

  it("treats issuer paths as case-sensitive when gating discovery (#9273 Codex P2)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      { ...sampleConfig(), issuer: "https://idp.example.com/realms/Team" },
    ]);
    vi.mocked(api.refreshSsoOidcDiscovery).mockClear();
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    fireEvent.change(screen.getByTestId("sso-idp-issuer"), {
      target: { value: "https://idp.example.com/realms/team" },
    });

    fireEvent.click(screen.getByTestId("sso-idp-discovery-refresh"));

    const error = await screen.findByTestId("sso-idp-discovery-error");
    expect(error.textContent).toContain(
      "Save issuer changes before fetching discovery.",
    );
    expect(api.refreshSsoOidcDiscovery).not.toHaveBeenCalled();
  });

  it("preserves an unsaved explicit token auth method choice on discovery merge (#9273 Codex P2)", async () => {
    vi.mocked(api.refreshSsoOidcDiscovery).mockResolvedValue({
      id: "okta",
      type: "OIDC",
      issuer: "https://idp.example.com",
      changed: true,
      changes: [
        {
          field: "tokenEndpointAuthMethod",
          previousValue: "auto",
          newValue: "client_secret_post",
        },
      ],
      config: {
        ...sampleConfig(),
        authorizationEndpoint: "https://idp.example.com/oauth2/authorize",
        tokenEndpointAuthMethod: "client_secret_post",
      },
      messages: [],
    });
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    // The admin picks an explicit Basic choice before/while discovery runs.
    fireEvent.change(screen.getByTestId("sso-idp-token-auth-method"), {
      target: { value: "client_secret_basic" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-discovery-refresh"));
    await screen.findByTestId("sso-idp-discovery-result");

    expect(
      (screen.getByTestId("sso-idp-token-auth-method") as HTMLSelectElement).value,
    ).toBe("client_secret_basic");

    // Selecting Automatic again must receive the method discovery persisted (#9273 P2).
    vi.mocked(api.refreshSsoOidcDiscovery).mockClear();
    vi.mocked(api.refreshSsoOidcDiscovery).mockResolvedValue({
      id: "okta",
      type: "OIDC",
      issuer: "https://idp.example.com",
      changed: true,
      changes: [
        {
          field: "tokenEndpointAuthMethod",
          previousValue: "auto",
          newValue: "client_secret_post",
        },
      ],
      config: {
        ...sampleConfig(),
        tokenEndpointAuthMethod: "client_secret_post",
      },
      messages: [],
    });
    fireEvent.change(screen.getByTestId("sso-idp-token-auth-method"), {
      target: { value: "auto" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-discovery-refresh"));
    await waitFor(() =>
      expect(api.refreshSsoOidcDiscovery).toHaveBeenCalledWith("okta"),
    );
    await waitFor(() =>
      expect(
        (screen.getByTestId("sso-idp-token-auth-method") as HTMLSelectElement).value,
      ).toBe("client_secret_post"),
    );
  });

  it("does not merge discovery endpoints when the issuer changes mid-request (#9273 Codex P2)", async () => {
    let resolveDiscovery!: (
      value: Awaited<ReturnType<typeof api.refreshSsoOidcDiscovery>>,
    ) => void;
    const pending = new Promise<
      Awaited<ReturnType<typeof api.refreshSsoOidcDiscovery>>
    >((resolve) => {
      resolveDiscovery = resolve;
    });
    vi.mocked(api.refreshSsoOidcDiscovery).mockImplementation(() => pending);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    fireEvent.click(screen.getByTestId("sso-idp-discovery-refresh"));
    await waitFor(() =>
      expect(api.refreshSsoOidcDiscovery).toHaveBeenCalledWith("okta"),
    );

    // The admin edits the issuer while discovery for the saved issuer is in flight.
    fireEvent.change(screen.getByTestId("sso-idp-issuer"), {
      target: { value: "https://other.example.com" },
    });

    resolveDiscovery({
      id: "okta",
      type: "OIDC",
      issuer: "https://idp.example.com",
      changed: true,
      changes: [
        {
          field: "tokenEndpointAuthMethod",
          previousValue: "auto",
          newValue: "client_secret_post",
        },
      ],
      config: {
        ...sampleConfig(),
        tokenEndpointAuthMethod: "client_secret_post",
        authorizationEndpoint: "https://idp.example.com/oauth2/authorize",
      },
      messages: [],
    });
    await waitFor(() =>
      expect(api.fetchSsoIdpConfigs).toHaveBeenCalledTimes(2),
    );
    await act(async () => {
      /* flush the guarded completion */
    });

    const error = await screen.findByTestId("sso-idp-discovery-error");
    expect(error.textContent).toContain(
      "The issuer changed during the discovery refresh.",
    );
    expect(screen.queryByTestId("sso-idp-discovery-result")).toBeNull();
    // The stale discovery result was not merged into the edited form.
    expect(
      (screen.getByTestId("sso-idp-issuer") as HTMLInputElement).value,
    ).toBe("https://other.example.com");
    expect(
      (screen.getByTestId("sso-idp-token-auth-method") as HTMLSelectElement).value,
    ).toBe("auto");
  });

  it("blocks reopening the refreshing provider while discovery is pending (#9273 Codex P2)", async () => {
    let resolveDiscovery!: (
      value: Awaited<ReturnType<typeof api.refreshSsoOidcDiscovery>>,
    ) => void;
    const pending = new Promise<
      Awaited<ReturnType<typeof api.refreshSsoOidcDiscovery>>
    >((resolve) => {
      resolveDiscovery = resolve;
    });
    vi.mocked(api.refreshSsoOidcDiscovery).mockImplementation(() => pending);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    fireEvent.change(screen.getByTestId("sso-idp-display-name"), {
      target: { value: "Okta Edited" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-discovery-refresh"));
    await waitFor(() =>
      expect(api.refreshSsoOidcDiscovery).toHaveBeenCalledWith("okta"),
    );

    const edit = screen.getByTestId("sso-idp-edit-okta") as HTMLButtonElement;
    expect(edit.disabled).toBe(true);
    fireEvent.click(edit);
    expect(
      (screen.getByTestId("sso-idp-display-name") as HTMLInputElement).value,
    ).toBe("Okta Edited");

    resolveDiscovery({
      id: "okta",
      type: "OIDC",
      issuer: "https://idp.example.com",
      changed: true,
      changes: [
        {
          field: "authorizationEndpoint",
          newValue: "https://idp.example.com/oauth2/authorize",
        },
      ],
      config: {
        ...sampleConfig(),
        authorizationEndpoint: "https://idp.example.com/oauth2/authorize",
      },
      messages: [],
    });
    await waitFor(() => expect(edit.disabled).toBe(false));
  });

  it("keeps the refreshing provider blocked after switching editors (#9273 Codex P2)", async () => {
    const azure: SsoIdpConfig = {
      ...sampleConfig(),
      id: "azure",
      displayName: "Azure OIDC",
    };
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([sampleConfig(), azure]);
    let resolveDiscovery!: (
      value: Awaited<ReturnType<typeof api.refreshSsoOidcDiscovery>>,
    ) => void;
    const pending = new Promise<
      Awaited<ReturnType<typeof api.refreshSsoOidcDiscovery>>
    >((resolve) => {
      resolveDiscovery = resolve;
    });
    vi.mocked(api.refreshSsoOidcDiscovery).mockImplementation(() => pending);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    fireEvent.click(screen.getByTestId("sso-idp-discovery-refresh"));
    await waitFor(() =>
      expect(api.refreshSsoOidcDiscovery).toHaveBeenCalledWith("okta"),
    );

    // Switch to another provider mid-flight: the refreshing provider must stay blocked.
    fireEvent.click(screen.getByTestId("sso-idp-edit-azure"));
    const editOkta = screen.getByTestId("sso-idp-edit-okta") as HTMLButtonElement;
    expect(editOkta.disabled).toBe(true);
    fireEvent.click(editOkta);
    expect(
      (screen.getByTestId("sso-idp-display-name") as HTMLInputElement).value,
    ).toBe("Azure OIDC");

    resolveDiscovery({
      id: "okta",
      type: "OIDC",
      issuer: "https://idp.example.com",
      changed: true,
      changes: [
        {
          field: "authorizationEndpoint",
          newValue: "https://idp.example.com/oauth2/authorize",
        },
      ],
      config: {
        ...sampleConfig(),
        authorizationEndpoint: "https://idp.example.com/oauth2/authorize",
      },
      messages: [],
    });
    await waitFor(() => expect(editOkta.disabled).toBe(false));
  });

  it("disables Save while a discovery refresh is in flight (#9273 Codex P2)", async () => {
    let resolveDiscovery!: (
      value: Awaited<ReturnType<typeof api.refreshSsoOidcDiscovery>>,
    ) => void;
    const pending = new Promise<
      Awaited<ReturnType<typeof api.refreshSsoOidcDiscovery>>
    >((resolve) => {
      resolveDiscovery = resolve;
    });
    vi.mocked(api.refreshSsoOidcDiscovery).mockImplementation(() => pending);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    const save = screen.getByTestId("sso-idp-save") as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    fireEvent.click(screen.getByTestId("sso-idp-discovery-refresh"));
    await waitFor(() =>
      expect(api.refreshSsoOidcDiscovery).toHaveBeenCalledWith("okta"),
    );
    expect(save.disabled).toBe(true);
    expect(
      (screen.getByTestId("sso-idp-discovery-refresh") as HTMLButtonElement).disabled,
    ).toBe(true);

    resolveDiscovery({
      id: "okta",
      type: "OIDC",
      issuer: "https://idp.example.com",
      changed: false,
      changes: [],
      config: sampleConfig(),
      messages: [],
    });
    await waitFor(() => expect(save.disabled).toBe(false));
  });

  it("does not show a late discovery failure in a newer editor session (#9273 Codex P2)", async () => {
    const azure: SsoIdpConfig = {
      ...sampleConfig(),
      id: "azure",
      displayName: "Azure OIDC",
    };
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([sampleConfig(), azure]);
    let rejectDiscovery!: (reason: unknown) => void;
    const pending = new Promise<
      Awaited<ReturnType<typeof api.refreshSsoOidcDiscovery>>
    >((_resolve, reject) => {
      rejectDiscovery = reject;
    });
    vi.mocked(api.refreshSsoOidcDiscovery).mockImplementation(() => pending);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    fireEvent.click(screen.getByTestId("sso-idp-discovery-refresh"));
    await waitFor(() =>
      expect(api.refreshSsoOidcDiscovery).toHaveBeenCalledWith("okta"),
    );

    fireEvent.click(screen.getByTestId("sso-idp-edit-azure"));
    rejectDiscovery(new Error("OIDC discovery fetch failed for okta"));
    await act(async () => {
      /* flush the guarded rejection */
    });

    expect(screen.queryByTestId("sso-idp-discovery-error")).toBeNull();
    expect(screen.queryByTestId("sso-idp-discovery-result")).toBeNull();
    expect(screen.getByTestId("sso-idp-form")).toBeDefined();
  });

  // ------------------------------- auth-method provenance round-trip (#9332)

  it("preserves discovery-derived auth-method provenance on an unrelated save (#9332)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleConfig(),
        tokenEndpointAuthMethod: "client_secret_post",
        tokenEndpointAuthMethodExplicit: false,
        authorizationEndpoint: "https://idp.example.com/oauth2/authorize",
        tokenEndpoint: "https://idp.example.com/oauth2/token",
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    expect(
      (screen.getByTestId("sso-idp-token-auth-method") as HTMLSelectElement).value,
    ).toBe("client_secret_post");
    // Unrelated edit: rename only, leaving the auth-method control untouched.
    fireEvent.change(screen.getByTestId("sso-idp-display-name"), {
      target: { value: "Okta Renamed" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.displayName).toBe("Okta Renamed");
    expect(payload.tokenEndpointAuthMethod).toBe("client_secret_post");
    expect(payload.tokenEndpointAuthMethodExplicit).toBe(false);
  });

  it("marks an operator-selected auth method explicit and Automatic non-explicit (#9332)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleConfig(),
        tokenEndpointAuthMethod: "client_secret_post",
        tokenEndpointAuthMethodExplicit: false,
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    fireEvent.change(screen.getByTestId("sso-idp-token-auth-method"), {
      target: { value: "client_secret_basic" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const explicitPayload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(explicitPayload.tokenEndpointAuthMethod).toBe("client_secret_basic");
    expect(explicitPayload.tokenEndpointAuthMethodExplicit).toBe(true);

    vi.mocked(api.saveSsoIdpConfig).mockClear();
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleConfig(),
        tokenEndpointAuthMethod: "client_secret_basic",
        tokenEndpointAuthMethodExplicit: true,
      },
    ]);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    fireEvent.change(screen.getByTestId("sso-idp-token-auth-method"), {
      target: { value: "auto" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const autoPayload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(autoPayload.tokenEndpointAuthMethod).toBe("auto");
    expect(autoPayload.tokenEndpointAuthMethodExplicit).toBe(false);
  });

  it("carries discovery provenance into the form after a refresh merge (#9332)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleConfig(),
        tokenEndpointAuthMethod: "client_secret_basic",
        tokenEndpointAuthMethodExplicit: true,
      },
    ]);
    vi.mocked(api.refreshSsoOidcDiscovery).mockResolvedValue({
      id: "okta",
      type: "OIDC",
      issuer: "https://idp.example.com",
      changed: true,
      changes: [
        {
          field: "tokenEndpointAuthMethod",
          previousValue: "client_secret_basic",
          newValue: "client_secret_post",
        },
      ],
      config: {
        ...sampleConfig(),
        tokenEndpointAuthMethod: "client_secret_post",
        tokenEndpointAuthMethodExplicit: false,
      },
      messages: [],
    });
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    // Operator switches to Automatic so the refreshed discovery method is merged.
    fireEvent.change(screen.getByTestId("sso-idp-token-auth-method"), {
      target: { value: "auto" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-discovery-refresh"));
    await screen.findByTestId("sso-idp-discovery-result");

    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.saveSsoIdpConfig).mock.calls[0][0];
    expect(payload.tokenEndpointAuthMethod).toBe("client_secret_post");
    expect(payload.tokenEndpointAuthMethodExplicit).toBe(false);
  });

  it("exports the secret-redacted configuration bundle and shows a notice (#9568)", async () => {
    vi.mocked(api.downloadSsoIdpConfigBundle).mockResolvedValue(undefined);
    render(<SsoIdpSection />);
    await screen.findByTestId("sso-idp-row-okta");

    fireEvent.click(screen.getByTestId("sso-idp-bundle-export"));

    await waitFor(() => expect(api.downloadSsoIdpConfigBundle).toHaveBeenCalledTimes(1));
    expect((await screen.findByTestId("sso-idp-notice")).textContent).toContain("exported");
  });

  it("previews an imported bundle, shows rows, then applies and reloads the list (#9568)", async () => {
    const bundleJson = JSON.stringify({
      format: "percussion-sso-idp-config-bundle",
      schemaVersion: "1",
      providers: [{ id: "okta", type: "OIDC", clientSecret: "***REDACTED***" }],
    });
    vi.mocked(api.importSsoIdpConfigBundle)
      .mockResolvedValueOnce({
        dryRun: true,
        applied: false,
        createdCount: 0,
        updatedCount: 1,
        errorCount: 0,
        appliedCount: 0,
        rows: [{ id: "okta", action: "UPDATE", secretPreserved: true }],
      })
      .mockResolvedValueOnce({
        dryRun: false,
        applied: true,
        createdCount: 0,
        updatedCount: 1,
        errorCount: 0,
        appliedCount: 1,
        rows: [{ id: "okta", action: "UPDATE", secretPreserved: true, applied: true }],
      });
    render(<SsoIdpSection />);
    await screen.findByTestId("sso-idp-row-okta");

    fireEvent.click(screen.getByTestId("sso-idp-bundle-toggle"));
    expect(screen.getByTestId("sso-idp-bundle-panel")).toBeTruthy();
    await act(async () => {
      fireEvent.change(screen.getByTestId("sso-idp-bundle-file"), {
        target: { files: [{ text: async () => bundleJson }] },
      });
    });
    fireEvent.click(screen.getByTestId("sso-idp-bundle-preview"));

    await screen.findByTestId("sso-idp-bundle-result");
    expect(api.importSsoIdpConfigBundle).toHaveBeenCalledTimes(1);
    const [previewBundle, previewDryRun] = vi.mocked(api.importSsoIdpConfigBundle).mock
      .calls[0] as unknown as [Record<string, unknown>, boolean];
    expect(previewDryRun).toBe(true);
    expect(Array.isArray(previewBundle.providers)).toBe(true);
    const rowText = screen.getByTestId("sso-idp-bundle-row-0").textContent ?? "";
    expect(rowText).toContain("okta");
    expect(rowText).toContain("preserved");

    fireEvent.click(screen.getByTestId("sso-idp-bundle-apply"));
    await waitFor(() => expect(api.importSsoIdpConfigBundle).toHaveBeenCalledTimes(2));
    expect(vi.mocked(api.importSsoIdpConfigBundle).mock.calls[1][1]).toBe(false);
    await waitFor(() => expect(api.fetchSsoIdpConfigs).toHaveBeenCalledTimes(2));
    expect((await screen.findByTestId("sso-idp-notice")).textContent).toContain("applied");
  });

  it("rejects a non-JSON bundle file without calling the import API (#9568)", async () => {
    render(<SsoIdpSection />);
    await screen.findByTestId("sso-idp-row-okta");
    fireEvent.click(screen.getByTestId("sso-idp-bundle-toggle"));
    await act(async () => {
      fireEvent.change(screen.getByTestId("sso-idp-bundle-file"), {
        target: { files: [{ text: async () => "not json" }] },
      });
    });
    fireEvent.click(screen.getByTestId("sso-idp-bundle-preview"));

    expect((await screen.findByTestId("sso-idp-bundle-error")).textContent).toContain("JSON");
    expect(api.importSsoIdpConfigBundle).not.toHaveBeenCalled();
  });

  it("prompts for step-up on HTTP 428 and retries saving the provider (#9707)", async () => {
    vi.mocked(api.saveSsoIdpConfig).mockRejectedValueOnce(stepUpRequiredBody());
    mockStepUpVerified();
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-add"));

    fireEvent.change(screen.getByTestId("sso-idp-id"), {
      target: { value: "azure" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-issuer"), {
      target: { value: "https://login.microsoftonline.com/tenant" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-id"), {
      target: { value: "cms-web" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-client-secret"), {
      target: { value: "top-secret-value" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-mapping-claim-0"), {
      target: { value: "groups" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-mapping-role-0"), {
      target: { value: "Editor" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-save"));

    await submitStepUpCode("sso-idp-stepup");

    await waitFor(() => expect(api.saveSsoIdpConfig).toHaveBeenCalledTimes(2));
    expect(mfaApi.verifyMfaStepUp).toHaveBeenCalledWith("123456", false);
    // The retry closes the editor and reloads with the saved notice.
    await waitFor(() => expect(screen.queryByTestId("sso-idp-form")).toBeNull());
    expect(screen.getByTestId("sso-idp-notice").textContent).toContain("saved");
  });

  it("prompts for step-up on HTTP 428 and retries deleting the provider (#9707)", async () => {
    vi.mocked(api.deleteSsoIdpConfig)
      .mockRejectedValueOnce(stepUpRequiredBody())
      .mockResolvedValue(undefined);
    mockStepUpVerified();
    render(<SsoIdpSection />);

    fireEvent.click(await screen.findByTestId("sso-idp-delete-okta"));
    fireEvent.click(screen.getByTestId("sso-idp-delete-confirm-okta"));

    await submitStepUpCode("sso-idp-stepup");

    await waitFor(() => expect(api.deleteSsoIdpConfig).toHaveBeenCalledTimes(2));
    expect(api.deleteSsoIdpConfig).toHaveBeenLastCalledWith("okta");
    expect((await screen.findByTestId("sso-idp-notice")).textContent).toContain("deleted");
  });

  it("prompts for step-up on HTTP 428 and retries the metadata import (#9707)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([sampleSamlConfig()]);
    const imported: SsoIdpConfig = {
      ...sampleSamlConfig(),
      entityId: "https://idp2.example.com/saml",
      ssoServiceUrl: "https://idp2.example.com/saml/sso",
      sloServiceUrl: "https://idp2.example.com/saml/slo",
      idpCertificate: "MIICertImported",
      idpCertificates: [],
    };
    vi.mocked(api.importSamlMetadata)
      .mockRejectedValueOnce(stepUpRequiredBody())
      .mockResolvedValue(imported);
    mockStepUpVerified();
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    fireEvent.change(screen.getByTestId("sso-idp-metadata-xml"), {
      target: { value: "<md:EntityDescriptor/>" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-metadata-import-btn"));

    await submitStepUpCode("sso-idp-stepup");

    await waitFor(() => expect(api.importSamlMetadata).toHaveBeenCalledTimes(2));
    expect(api.importSamlMetadata).toHaveBeenLastCalledWith(
      "adfs",
      "<md:EntityDescriptor/>",
    );
    await waitFor(() =>
      expect(
        (screen.getByTestId("sso-idp-entity-id") as HTMLInputElement).value,
      ).toBe("https://idp2.example.com/saml"),
    );
    expect(screen.getByTestId("sso-idp-notice").textContent).toMatch(/imported/i);
  });

  it("prompts for step-up on HTTP 428 and retries the metadata refresh (#9777)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([sampleSamlConfig()]);
    vi.mocked(api.refreshSamlMetadata)
      .mockRejectedValueOnce(stepUpRequiredBody())
      .mockResolvedValue({ ...sampleSamlConfig(), type: "SAML" });
    mockStepUpVerified();
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    fireEvent.change(screen.getByTestId("sso-idp-metadata-url"), {
      target: { value: "https://idp.example.com/metadata.xml" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-metadata-refresh-btn"));

    await submitStepUpCode("sso-idp-stepup");

    await waitFor(() => expect(api.refreshSamlMetadata).toHaveBeenCalledTimes(2));
    expect(api.refreshSamlMetadata).toHaveBeenLastCalledWith(
      "adfs",
      "https://idp.example.com/metadata.xml",
    );
    expect((await screen.findByTestId("sso-idp-notice")).textContent).toMatch(/refreshed/i);
  });

  it("prompts for step-up on HTTP 428 and retries the discovery refresh (#9777)", async () => {
    vi.mocked(api.refreshSsoOidcDiscovery).mockRejectedValueOnce(stepUpRequiredBody());
    mockStepUpVerified();
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    fireEvent.click(screen.getByTestId("sso-idp-discovery-refresh"));

    await submitStepUpCode("sso-idp-stepup");

    await waitFor(() => expect(api.refreshSsoOidcDiscovery).toHaveBeenCalledTimes(2));
    expect(api.refreshSsoOidcDiscovery).toHaveBeenLastCalledWith("okta");
    await screen.findByTestId("sso-idp-discovery-result");
  });

  it("prompts for step-up on HTTP 428 applying a bundle and retries the apply (#9777)", async () => {
    const bundleJson = JSON.stringify({
      format: "percussion-sso-idp-config-bundle",
      schemaVersion: "1",
      providers: [{ id: "okta", type: "OIDC", clientSecret: "***REDACTED***" }],
    });
    vi.mocked(api.importSsoIdpConfigBundle)
      .mockResolvedValueOnce({
        dryRun: true,
        applied: false,
        createdCount: 0,
        updatedCount: 1,
        errorCount: 0,
        appliedCount: 0,
        rows: [{ id: "okta", action: "UPDATE", secretPreserved: true }],
      })
      .mockRejectedValueOnce(stepUpRequiredBody())
      .mockResolvedValueOnce({
        dryRun: false,
        applied: true,
        createdCount: 0,
        updatedCount: 1,
        errorCount: 0,
        appliedCount: 1,
        rows: [{ id: "okta", action: "UPDATE", secretPreserved: true, applied: true }],
      });
    mockStepUpVerified();
    render(<SsoIdpSection />);
    await screen.findByTestId("sso-idp-row-okta");
    fireEvent.click(screen.getByTestId("sso-idp-bundle-toggle"));
    await act(async () => {
      fireEvent.change(screen.getByTestId("sso-idp-bundle-file"), {
        target: { files: [{ text: async () => bundleJson }] },
      });
    });
    fireEvent.click(screen.getByTestId("sso-idp-bundle-preview"));
    await screen.findByTestId("sso-idp-bundle-result");

    fireEvent.click(screen.getByTestId("sso-idp-bundle-apply"));
    await submitStepUpCode("sso-idp-stepup");

    await waitFor(() => expect(api.importSsoIdpConfigBundle).toHaveBeenCalledTimes(3));
    expect(vi.mocked(api.importSsoIdpConfigBundle).mock.calls[2][1]).toBe(false);
    expect((await screen.findByTestId("sso-idp-notice")).textContent).toContain("applied");
  });

  it("offers the passkey step-up option when the admin has a passkey (#9777)", async () => {
    vi.mocked(mfaApi.getMyMfaStatus).mockResolvedValue({ passkeyCount: 1 } as never);
    vi.mocked(api.deleteSsoIdpConfig)
      .mockRejectedValueOnce(stepUpRequiredBody())
      .mockResolvedValue(undefined);
    mockStepUpVerified();
    render(<SsoIdpSection />);

    fireEvent.click(await screen.findByTestId("sso-idp-delete-okta"));
    fireEvent.click(screen.getByTestId("sso-idp-delete-confirm-okta"));

    expect(await screen.findByTestId("sso-idp-stepup-passkey")).toBeDefined();
    expect(mfaApi.getMyMfaStatus).toHaveBeenCalled();
  });

  it("promotes a staged OIDC signing pair after an in-app confirmation (#9799)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleConfig(),
        tokenEndpointAuthMethod: "private_key_jwt",
        signingCertificate: "MIICertSp",
        signingPrivateKeyConfigured: true,
        secondarySigningCertificate: "MIICertSpNext",
        secondarySigningPrivateKeyConfigured: true,
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    fireEvent.click(screen.getByTestId("sso-idp-promote-signing"));
    expect(await screen.findByTestId("sso-idp-promote-dialog")).toBeDefined();
    expect(screen.getByTestId("sso-idp-promote-dialog-body").textContent).toContain("signing");

    // Cancel closes the dialog without calling the API.
    fireEvent.click(screen.getByTestId("sso-idp-promote-cancel"));
    expect(screen.queryByTestId("sso-idp-promote-dialog")).toBeNull();
    expect(api.promoteSsoIdpSigningKeypair).not.toHaveBeenCalled();

    // Confirm calls the signing promotion, toasts, reloads, and reopens the updated editor.
    fireEvent.click(screen.getByTestId("sso-idp-promote-signing"));
    fireEvent.click(screen.getByTestId("sso-idp-promote-confirm"));

    await waitFor(() => expect(api.promoteSsoIdpSigningKeypair).toHaveBeenCalledWith("okta"));
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-notice").textContent).toContain("promoted"),
    );
    await waitFor(() => expect(api.fetchSsoIdpConfigs).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId("sso-idp-promote-dialog")).toBeNull();
    expect(api.promoteSsoIdpEncryptionKeypair).not.toHaveBeenCalled();
  });

  it("hides the promote button without a staged secondary pair or while clearing (#9799)", async () => {
    // No staged pair on the default fixture: nothing to promote.
    const first = render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    expect(screen.queryByTestId("sso-idp-promote-signing")).toBeNull();
    expect(screen.queryByTestId("sso-idp-promote-encryption")).toBeNull();
    fireEvent.click(screen.getByTestId("sso-idp-cancel"));
    first.unmount();

    // A stored staged pair shows the promote button; ticking its clear box hides it.
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleConfig(),
        tokenEndpointAuthMethod: "private_key_jwt",
        signingCertificate: "MIICertSp",
        signingPrivateKeyConfigured: true,
        secondarySigningCertificate: "MIICertSpNext",
        secondarySigningPrivateKeyConfigured: true,
      },
    ]);
    const second = render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    expect(screen.getByTestId("sso-idp-promote-signing")).toBeDefined();
    fireEvent.click(screen.getByTestId("sso-idp-secondary-signing-clear"));
    expect(screen.queryByTestId("sso-idp-promote-signing")).toBeNull();
    second.unmount();
  });

  it("promotes a staged SAML encryption pair after confirmation and shows errors (#9799)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleConfig(),
        id: "adfs",
        type: "SAML",
        entityId: "https://idp.example.com/saml",
        ssoServiceUrl: "https://idp.example.com/saml/sso",
        idpCertificate: "MIICertIdp",
        encryptionCertificate: "MIICertEnc",
        encryptionPrivateKeyConfigured: true,
        secondaryEncryptionCertificate: "MIICertEncNext",
        secondaryEncryptionPrivateKeyConfigured: true,
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    // A 409 conflict surfaces the server message and leaves the staged pair in place.
    vi.mocked(api.promoteSsoIdpEncryptionKeypair).mockRejectedValueOnce({
      status: 409,
      body: { message: "No staged secondary SP encryption keypair to promote" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-promote-encryption"));
    expect((await screen.findByTestId("sso-idp-promote-dialog-body")).textContent).toContain(
      "encryption",
    );
    fireEvent.click(screen.getByTestId("sso-idp-promote-confirm"));
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-error").textContent).toContain("No staged secondary"),
    );

    // Retrying confirms the promotion against the real mock implementation.
    fireEvent.click(screen.getByTestId("sso-idp-promote-encryption"));
    fireEvent.click(screen.getByTestId("sso-idp-promote-confirm"));

    await waitFor(() =>
      expect(api.promoteSsoIdpEncryptionKeypair).toHaveBeenCalledTimes(2),
    );
    expect(api.promoteSsoIdpEncryptionKeypair).toHaveBeenLastCalledWith("adfs");
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-notice").textContent).toContain("promoted"),
    );
  });

  it("prompts for step-up on HTTP 428 and retries keypair promotion (#9799)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleConfig(),
        tokenEndpointAuthMethod: "private_key_jwt",
        signingCertificate: "MIICertSp",
        signingPrivateKeyConfigured: true,
        secondarySigningCertificate: "MIICertSpNext",
        secondarySigningPrivateKeyConfigured: true,
      },
    ]);
    vi.mocked(api.promoteSsoIdpSigningKeypair)
      .mockRejectedValueOnce(stepUpRequiredBody())
      .mockResolvedValue({
        ...sampleConfig(),
        signingCertificate: "MIICertSpNext",
        signingPrivateKeyConfigured: true,
        secondarySigningPrivateKeyConfigured: false,
      });
    mockStepUpVerified();
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));

    fireEvent.click(screen.getByTestId("sso-idp-promote-signing"));
    fireEvent.click(screen.getByTestId("sso-idp-promote-confirm"));

    // The paused promotion prompts inline instead of surfacing a generic error.
    await submitStepUpCode("sso-idp-stepup");

    await waitFor(() => expect(api.promoteSsoIdpSigningKeypair).toHaveBeenCalledTimes(2));
    expect(api.promoteSsoIdpSigningKeypair).toHaveBeenLastCalledWith("okta");
    expect(mfaApi.verifyMfaStepUp).toHaveBeenCalledWith("123456", false);
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-notice").textContent).toContain("promoted"),
    );
    // After the promoted config reloads, the staged pair is gone so the button disappears.
    await waitFor(() => expect(screen.queryByTestId("sso-idp-promote-signing")).toBeNull());
  });

  it("does not reopen a cancelled editor when promotion resolves late (#9799 Codex P2)", async () => {
    const staged: SsoIdpConfig = {
      ...sampleConfig(),
      tokenEndpointAuthMethod: "private_key_jwt",
      signingCertificate: "MIICertSp",
      signingPrivateKeyConfigured: true,
      secondarySigningCertificate: "MIICertSpNext",
      secondarySigningPrivateKeyConfigured: true,
    };
    const promoted: SsoIdpConfig = {
      ...sampleConfig(),
      tokenEndpointAuthMethod: "private_key_jwt",
      signingCertificate: "MIICertSpNext",
      signingPrivateKeyConfigured: true,
      secondarySigningPrivateKeyConfigured: false,
    };
    vi.mocked(api.fetchSsoIdpConfigs)
      .mockResolvedValueOnce([staged])
      .mockResolvedValue([promoted]);
    let resolvePromote: ((value: SsoIdpConfig) => void) | undefined;
    vi.mocked(api.promoteSsoIdpSigningKeypair).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePromote = resolve;
        }),
    );
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    fireEvent.click(screen.getByTestId("sso-idp-promote-signing"));
    fireEvent.click(screen.getByTestId("sso-idp-promote-confirm"));
    await waitFor(() => expect(api.promoteSsoIdpSigningKeypair).toHaveBeenCalled());

    // Save is serialized behind the pending promotion and does nothing while it runs.
    expect((screen.getByTestId("sso-idp-save") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId("sso-idp-save"));
    expect(api.saveSsoIdpConfig).not.toHaveBeenCalled();

    // Cancel the editor while the promotion is still in flight; the promoting provider's
    // Edit action is disabled so the stale pre-promotion pair cannot be reopened (#9799 Codex
    // P2 round 2).
    fireEvent.click(screen.getByTestId("sso-idp-cancel"));
    await waitFor(() => expect(screen.queryByTestId("sso-idp-form")).toBeNull());
    expect((screen.getByTestId("sso-idp-edit-okta") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId("sso-idp-edit-okta"));
    expect(screen.queryByTestId("sso-idp-form")).toBeNull();

    await act(async () => {
      resolvePromote?.(promoted);
    });

    // The superseded completion still reports the promotion but must not reopen the editor.
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-notice").textContent).toContain("promoted"),
    );
    expect(screen.queryByTestId("sso-idp-form")).toBeNull();
    // Edit re-enables with the refreshed provider list: reopening loads the promoted pair.
    await waitFor(() =>
      expect((screen.getByTestId("sso-idp-edit-okta") as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(screen.getByTestId("sso-idp-edit-okta"));
    expect(
      (screen.getByTestId("sso-idp-signing-cert") as HTMLTextAreaElement).value,
    ).toBe("MIICertSpNext");
    expect(screen.queryByTestId("sso-idp-promote-signing")).toBeNull();
  });

  it("disables promotion while a configuration save is in flight (#9799 Codex P2)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleConfig(),
        tokenEndpointAuthMethod: "private_key_jwt",
        signingCertificate: "MIICertSp",
        signingPrivateKeyConfigured: true,
        secondarySigningCertificate: "MIICertSpNext",
        secondarySigningPrivateKeyConfigured: true,
      },
    ]);
    let resolveSave: ((value: SsoIdpConfig) => void) | undefined;
    vi.mocked(api.saveSsoIdpConfig).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        }),
    );
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    expect((screen.getByTestId("sso-idp-promote-signing") as HTMLButtonElement).disabled).toBe(
      false,
    );

    fireEvent.click(screen.getByTestId("sso-idp-save"));
    await waitFor(() =>
      expect(
        (screen.getByTestId("sso-idp-promote-signing") as HTMLButtonElement).disabled,
      ).toBe(true),
    );
    fireEvent.click(screen.getByTestId("sso-idp-promote-signing"));
    expect(screen.queryByTestId("sso-idp-promote-dialog")).toBeNull();

    await act(async () => {
      resolveSave?.({
        ...sampleConfig(),
        signingCertificate: "MIICertSp",
        signingPrivateKeyConfigured: true,
      });
    });
  });

  it("disables promotion while a discovery refresh of the same provider is in flight (#9799 Codex P2)", async () => {
    const staged: SsoIdpConfig = {
      ...sampleConfig(),
      tokenEndpointAuthMethod: "private_key_jwt",
      authorizationEndpoint: "https://idp.example.com/authorize",
      signingCertificate: "MIICertSp",
      signingPrivateKeyConfigured: true,
      secondarySigningCertificate: "MIICertSpNext",
      secondarySigningPrivateKeyConfigured: true,
    };
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([staged]);
    let resolveDiscovery: ((value: unknown) => void) | undefined;
    vi.mocked(api.refreshSsoOidcDiscovery).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDiscovery = resolve;
        }) as never,
    );
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    fireEvent.click(screen.getByTestId("sso-idp-discovery-refresh"));

    await waitFor(() =>
      expect(
        (screen.getByTestId("sso-idp-promote-signing") as HTMLButtonElement).disabled,
      ).toBe(true),
    );
    fireEvent.click(screen.getByTestId("sso-idp-promote-signing"));
    expect(screen.queryByTestId("sso-idp-promote-dialog")).toBeNull();

    await act(async () => {
      resolveDiscovery?.({
        id: "okta",
        type: "OIDC",
        issuer: "https://idp.example.com",
        changed: false,
        changes: [],
        config: staged,
      });
    });
    await waitFor(() =>
      expect(
        (screen.getByTestId("sso-idp-promote-signing") as HTMLButtonElement).disabled,
      ).toBe(false),
    );
  });

  it("keeps the promoted provider cached when the post-promotion list refresh fails (#9799 Codex P2)", async () => {
    const staged: SsoIdpConfig = {
      ...sampleConfig(),
      tokenEndpointAuthMethod: "private_key_jwt",
      signingCertificate: "MIICertSp",
      signingPrivateKeyConfigured: true,
      secondarySigningCertificate: "MIICertSpNext",
      secondarySigningPrivateKeyConfigured: true,
    };
    const promoted: SsoIdpConfig = {
      ...sampleConfig(),
      tokenEndpointAuthMethod: "private_key_jwt",
      signingCertificate: "MIICertSpNext",
      signingPrivateKeyConfigured: true,
      secondarySigningPrivateKeyConfigured: false,
    };
    vi.mocked(api.fetchSsoIdpConfigs)
      .mockResolvedValueOnce([staged])
      .mockRejectedValue(new Error("list reload failed"));
    vi.mocked(api.promoteSsoIdpSigningKeypair).mockResolvedValue(promoted);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    fireEvent.click(screen.getByTestId("sso-idp-promote-signing"));
    fireEvent.click(screen.getByTestId("sso-idp-promote-confirm"));

    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-notice").textContent).toContain("promoted"),
    );
    // Close and reopen the provider after the failed reload: the merged promotion response
    // keeps the new primary certificate and cleared secondary pair in the cached list.
    fireEvent.click(screen.getByTestId("sso-idp-cancel"));
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    expect(
      (screen.getByTestId("sso-idp-signing-cert") as HTMLTextAreaElement).value,
    ).toBe("MIICertSpNext");
    expect(screen.queryByTestId("sso-idp-promote-signing")).toBeNull();
  });

  it("disables keypair promotion while a SAML metadata import is in flight (#9799 Codex P2 round 4)", async () => {
    const saml: SsoIdpConfig = {
      ...sampleConfig(),
      id: "adfs",
      type: "SAML",
      entityId: "https://idp.example.com/saml",
      ssoServiceUrl: "https://idp.example.com/saml/sso",
      idpCertificate: "MIICertIdp",
      encryptionCertificate: "MIICertEnc",
      encryptionPrivateKeyConfigured: true,
      secondaryEncryptionCertificate: "MIICertEncNext",
      secondaryEncryptionPrivateKeyConfigured: true,
      metadataUrl: "https://idp.example.com/metadata.xml",
    };
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([saml]);
    let resolveImport: ((value: SsoIdpConfig) => void) | undefined;
    vi.mocked(api.importSamlMetadata).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveImport = resolve;
        }),
    );
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));
    fireEvent.change(screen.getByTestId("sso-idp-metadata-xml"), {
      target: { value: "<md:EntityDescriptor/>" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-metadata-import-btn"));
    await waitFor(() => expect(api.importSamlMetadata).toHaveBeenCalled());

    expect(
      (screen.getByTestId("sso-idp-promote-encryption") as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("sso-idp-promote-encryption"));
    expect(screen.queryByTestId("sso-idp-promote-dialog")).toBeNull();
    expect(api.promoteSsoIdpEncryptionKeypair).not.toHaveBeenCalled();

    await act(async () => {
      resolveImport?.(saml);
    });
    await waitFor(() =>
      expect(
        (screen.getByTestId("sso-idp-promote-encryption") as HTMLButtonElement).disabled,
      ).toBe(false),
    );
  });

  it("disables SAML metadata mutations while keypair promotion is in flight (#9799 Codex P2 round 4)", async () => {
    const saml: SsoIdpConfig = {
      ...sampleConfig(),
      id: "adfs",
      type: "SAML",
      entityId: "https://idp.example.com/saml",
      ssoServiceUrl: "https://idp.example.com/saml/sso",
      idpCertificate: "MIICertIdp",
      encryptionCertificate: "MIICertEnc",
      encryptionPrivateKeyConfigured: true,
      secondaryEncryptionCertificate: "MIICertEncNext",
      secondaryEncryptionPrivateKeyConfigured: true,
      metadataUrl: "https://idp.example.com/metadata.xml",
    };
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([saml]);
    let resolvePromote: ((value: SsoIdpConfig) => void) | undefined;
    vi.mocked(api.promoteSsoIdpEncryptionKeypair).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePromote = resolve;
        }),
    );
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));
    fireEvent.change(screen.getByTestId("sso-idp-metadata-xml"), {
      target: { value: "<md:EntityDescriptor/>" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-promote-encryption"));
    fireEvent.click(screen.getByTestId("sso-idp-promote-confirm"));
    await waitFor(() => expect(api.promoteSsoIdpEncryptionKeypair).toHaveBeenCalled());

    expect(
      (screen.getByTestId("sso-idp-metadata-import-btn") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("sso-idp-metadata-refresh-btn") as HTMLButtonElement).disabled,
    ).toBe(true);

    await act(async () => {
      resolvePromote?.({
        ...saml,
        encryptionCertificate: "MIICertEncNext",
        secondaryEncryptionPrivateKeyConfigured: false,
      });
    });
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-notice").textContent).toContain("promoted"),
    );
  });

  it("preserves unrelated unsaved edits when promotion completes (#9799 Codex P2 round 5)", async () => {
    const staged: SsoIdpConfig = {
      ...sampleConfig(),
      tokenEndpointAuthMethod: "private_key_jwt",
      signingCertificate: "MIICertSp",
      signingPrivateKeyConfigured: true,
      secondarySigningCertificate: "MIICertSpNext",
      secondarySigningPrivateKeyConfigured: true,
    };
    const promoted: SsoIdpConfig = {
      ...sampleConfig(),
      tokenEndpointAuthMethod: "private_key_jwt",
      signingCertificate: "MIICertSpNext",
      signingPrivateKeyConfigured: true,
      secondarySigningPrivateKeyConfigured: false,
    };
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([staged]);
    let resolvePromote: ((value: SsoIdpConfig) => void) | undefined;
    vi.mocked(api.promoteSsoIdpSigningKeypair).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePromote = resolve;
        }),
    );
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    fireEvent.click(screen.getByTestId("sso-idp-promote-signing"));
    fireEvent.click(screen.getByTestId("sso-idp-promote-confirm"));
    await waitFor(() => expect(api.promoteSsoIdpSigningKeypair).toHaveBeenCalled());

    // Unsaved edit made while the promotion is in flight.
    fireEvent.change(screen.getByTestId("sso-idp-display-name"), {
      target: { value: "Edited Name" },
    });

    await act(async () => {
      resolvePromote?.(promoted);
    });
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-notice").textContent).toContain("promoted"),
    );
    // The promotion-owned keypair fields merge while the unrelated unsaved edit survives.
    expect(
      (screen.getByTestId("sso-idp-display-name") as HTMLInputElement).value,
    ).toBe("Edited Name");
    expect(
      (screen.getByTestId("sso-idp-signing-cert") as HTMLTextAreaElement).value,
    ).toBe("MIICertSpNext");
    expect(screen.queryByTestId("sso-idp-promote-signing")).toBeNull();
  });

  it("clears stale typed keys and preserves the other role's edits on promotion (#9799 Codex P2 round 6)", async () => {
    const saml: SsoIdpConfig = {
      ...sampleConfig(),
      id: "adfs",
      type: "SAML",
      entityId: "https://idp.example.com/saml",
      ssoServiceUrl: "https://idp.example.com/saml/sso",
      idpCertificate: "MIICertIdp",
      signingCertificate: "MIICertSignOld",
      signingPrivateKeyConfigured: true,
      secondarySigningCertificate: "MIICertSignNext",
      secondarySigningPrivateKeyConfigured: true,
      encryptionCertificate: "MIICertEnc",
      encryptionPrivateKeyConfigured: true,
    };
    const promoted: SsoIdpConfig = {
      ...saml,
      signingCertificate: "MIICertSignNext",
      signingPrivateKeyConfigured: true,
      secondarySigningCertificate: undefined,
      secondarySigningPrivateKeyConfigured: false,
    };
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([saml]);
    let resolvePromote: ((value: SsoIdpConfig) => void) | undefined;
    vi.mocked(api.promoteSsoIdpSigningKeypair).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePromote = resolve;
        }),
    );
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-adfs"));

    // Unsaved edits while the promotion is in flight: a stale primary signing key entry and
    // an unrelated encryption-certificate edit.
    fireEvent.change(screen.getByTestId("sso-idp-signing-key"), {
      target: { value: "stale-typed-signing-key" },
    });
    fireEvent.change(screen.getByTestId("sso-idp-encryption-cert"), {
      target: { value: "MIICertEncUnsaved" },
    });
    fireEvent.click(screen.getByTestId("sso-idp-promote-signing"));
    fireEvent.click(screen.getByTestId("sso-idp-promote-confirm"));
    await waitFor(() => expect(api.promoteSsoIdpSigningKeypair).toHaveBeenCalled());

    await act(async () => {
      resolvePromote?.(promoted);
    });
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-notice").textContent).toContain("promoted"),
    );
    expect(
      (screen.getByTestId("sso-idp-signing-cert") as HTMLTextAreaElement).value,
    ).toBe("MIICertSignNext");
    // The stale typed private key for the promoted role is cleared, not resubmitted.
    expect(
      (screen.getByTestId("sso-idp-signing-key") as HTMLTextAreaElement).value,
    ).toBe("");
    expect(
      (screen.getByTestId("sso-idp-secondary-signing-cert") as HTMLTextAreaElement).value,
    ).toBe("");
    // The other role's unrelated unsaved certificate edit survives.
    expect(
      (screen.getByTestId("sso-idp-encryption-cert") as HTMLTextAreaElement).value,
    ).toBe("MIICertEncUnsaved");
  });

  it("moves focus into the promotion dialog and restores it on Escape (#9799 Codex P2 round 7)", async () => {
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([
      {
        ...sampleConfig(),
        tokenEndpointAuthMethod: "private_key_jwt",
        signingCertificate: "MIICertSp",
        signingPrivateKeyConfigured: true,
        secondarySigningCertificate: "MIICertSpNext",
        secondarySigningPrivateKeyConfigured: true,
      },
    ]);
    render(<SsoIdpSection />);
    fireEvent.click(await screen.findByTestId("sso-idp-edit-okta"));
    const trigger = screen.getByTestId("sso-idp-promote-signing");
    trigger.focus();
    fireEvent.click(trigger);

    await screen.findByTestId("sso-idp-promote-dialog");
    expect(document.activeElement).toBe(screen.getByTestId("sso-idp-promote-cancel"));

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByTestId("sso-idp-promote-dialog")).toBeNull(),
    );
    expect(document.activeElement).toBe(trigger);
    expect(api.promoteSsoIdpSigningKeypair).not.toHaveBeenCalled();
  });

  it("hides the apply button when the preview reports validation errors (#9568)", async () => {
    const bundleJson = JSON.stringify({
      format: "percussion-sso-idp-config-bundle",
      schemaVersion: "1",
      providers: [{ id: "broken", type: "OIDC" }],
    });
    vi.mocked(api.importSsoIdpConfigBundle).mockResolvedValue({
      dryRun: true,
      applied: false,
      createdCount: 0,
      updatedCount: 0,
      errorCount: 1,
      appliedCount: 0,
      rows: [{ id: "broken", action: "ERROR", error: "OIDC issuer is required" }],
    });
    render(<SsoIdpSection />);
    await screen.findByTestId("sso-idp-row-okta");
    fireEvent.click(screen.getByTestId("sso-idp-bundle-toggle"));
    await act(async () => {
      fireEvent.change(screen.getByTestId("sso-idp-bundle-file"), {
        target: { files: [{ text: async () => bundleJson }] },
      });
    });
    fireEvent.click(screen.getByTestId("sso-idp-bundle-preview"));

    await screen.findByTestId("sso-idp-bundle-result");
    expect(screen.queryByTestId("sso-idp-bundle-apply")).toBeNull();
    expect(
      screen.getByTestId("sso-idp-bundle-row-0").textContent,
    ).toContain("OIDC issuer is required");
  });

  it("shows the active SSO session count per provider (#9911)", async () => {
    vi.mocked(api.fetchSsoIdpSessions).mockImplementation(async (id) => ({
      id,
      count: id === "okta" ? 3 : 0,
      sessions: [],
    }));
    render(<SsoIdpSection />);

    const cell = await screen.findByTestId("sso-idp-sessions-count-okta");
    await waitFor(() => expect(cell.textContent).toContain("3"));
    expect(cell.textContent).toContain("active");
    expect(api.fetchSsoIdpSessions).toHaveBeenCalledWith("okta");
  });

  it("renders an em dash when a provider's session count cannot be loaded (#9911)", async () => {
    vi.mocked(api.fetchSsoIdpSessions).mockRejectedValue(new Error("counts unavailable"));
    render(<SsoIdpSection />);

    const cell = await screen.findByTestId("sso-idp-sessions-count-okta");
    expect(cell.textContent).toBe("—");
    expect(screen.getByTestId("sso-idp-row-okta")).toBeDefined();
  });

  it("requires inline confirmation before signing out all provider sessions (#9911)", async () => {
    render(<SsoIdpSection />);
    await screen.findByTestId("sso-idp-row-okta");
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-sessions-count-okta").textContent).toContain("2"),
    );

    fireEvent.click(screen.getByTestId("sso-idp-sessions-revoke-okta"));
    const prompt = await screen.findByTestId("sso-idp-sessions-prompt-okta");
    expect(prompt.textContent).toContain("okta");
    expect(prompt.textContent).toContain("2");
    expect(api.revokeAllSsoIdpSessions).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("sso-idp-sessions-cancel-okta"));
    expect(screen.queryByTestId("sso-idp-sessions-prompt-okta")).toBeNull();
    expect(api.revokeAllSsoIdpSessions).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("sso-idp-sessions-revoke-okta"));
    fireEvent.click(screen.getByTestId("sso-idp-sessions-confirm-okta"));

    await waitFor(() => expect(api.revokeAllSsoIdpSessions).toHaveBeenCalledWith("okta"));
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-notice").textContent).toContain(
        "Signed out 2 active sessions for okta.",
      ),
    );
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-sessions-count-okta").textContent).toContain("0"),
    );
  });

  it("prompts for step-up on HTTP 428 and retries the provider session kill switch (#9911)", async () => {
    vi.mocked(api.revokeAllSsoIdpSessions)
      .mockRejectedValueOnce(stepUpRequiredBody())
      .mockResolvedValue({
        success: true,
        id: "okta",
        registrationsRemoved: 2,
        affectedUsers: 1,
        localSessionsTerminated: 0,
        pendingLoginTxCancelled: 0,
        message: "Signed out 2 active SSO sessions.",
      });
    mockStepUpVerified();
    render(<SsoIdpSection />);
    await screen.findByTestId("sso-idp-row-okta");

    fireEvent.click(screen.getByTestId("sso-idp-sessions-revoke-okta"));
    fireEvent.click(screen.getByTestId("sso-idp-sessions-confirm-okta"));

    await submitStepUpCode("sso-idp-stepup");

    await waitFor(() => expect(api.revokeAllSsoIdpSessions).toHaveBeenCalledTimes(2));
    expect(api.revokeAllSsoIdpSessions).toHaveBeenLastCalledWith("okta");
    expect(mfaApi.verifyMfaStepUp).toHaveBeenCalledWith("123456", false);
    await waitFor(() =>
      expect(screen.getByTestId("sso-idp-notice").textContent).toContain(
        "Signed out 2 active sessions for okta.",
      ),
    );
  });

  it("surfaces an error and keeps the count when the kill switch fails (#9911)", async () => {
    vi.mocked(api.revokeAllSsoIdpSessions).mockRejectedValue(new Error("boom"));
    render(<SsoIdpSection />);
    await screen.findByTestId("sso-idp-row-okta");
    fireEvent.click(screen.getByTestId("sso-idp-sessions-revoke-okta"));
    fireEvent.click(screen.getByTestId("sso-idp-sessions-confirm-okta"));

    await waitFor(() => expect(screen.getByTestId("sso-idp-error")).toBeDefined());
    expect(screen.getByTestId("sso-idp-sessions-count-okta").textContent).toContain("2");
  });
});
