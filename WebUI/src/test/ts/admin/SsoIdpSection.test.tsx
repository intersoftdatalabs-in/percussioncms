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
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SsoIdpSection } from "../../../main/ts/admin/sso/SsoIdpSection";
import * as api from "../../../main/ts/api/sso/ssoIdpApi";
import { SsoIdpForbiddenError } from "../../../main/ts/api/sso/ssoIdpApi";
import type { SsoIdpConfig } from "../../../main/ts/api/sso/types";

vi.mock("../../../main/ts/api/sso/ssoIdpApi", async () => {
  const actual = await vi.importActual<
    typeof import("../../../main/ts/api/sso/ssoIdpApi")
  >("../../../main/ts/api/sso/ssoIdpApi");
  return {
    ...actual,
    fetchSsoIdpConfigs: vi.fn(),
    saveSsoIdpConfig: vi.fn(),
    deleteSsoIdpConfig: vi.fn(),
    testSsoIdpConfig: vi.fn(),
    testSsoIdpConfigLive: vi.fn(),
  };
});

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
    vi.mocked(api.fetchSsoIdpConfigs).mockResolvedValue([sampleConfig()]);
    vi.mocked(api.saveSsoIdpConfig).mockImplementation(async (c) => ({
      ...c,
      clientSecret: undefined,
      clientSecretConfigured: true,
    }));
    vi.mocked(api.deleteSsoIdpConfig).mockResolvedValue(undefined);
    vi.mocked(api.testSsoIdpConfig).mockResolvedValue({
      id: "okta",
      type: "OIDC",
      valid: true,
      messages: ["Configuration is complete."],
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
      "Secret",
      "",
    ]);
    // The actions column carries its accessible name on the header cell.
    expect(headers[5].getAttribute("aria-label")).toBe("Remove");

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
});
