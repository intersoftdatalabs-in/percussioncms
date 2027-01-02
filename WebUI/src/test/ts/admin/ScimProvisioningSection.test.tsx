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
import { ScimProvisioningSection } from "../../../main/ts/admin/sso/ScimProvisioningSection";
import * as api from "../../../main/ts/api/scim/scimApi";
import { ScimForbiddenError } from "../../../main/ts/api/scim/scimApi";
import * as mfaApi from "../../../main/ts/api/auth/authMfaApi";
import type { ScimAdminConfig, ScimTokenSummary } from "../../../main/ts/api/scim/types";

vi.mock("../../../main/ts/api/scim/scimApi", async () => {
  const actual = await vi.importActual<typeof import("../../../main/ts/api/scim/scimApi")>(
    "../../../main/ts/api/scim/scimApi",
  );
  return {
    ...actual,
    fetchScimAdminConfig: vi.fn(),
    setScimEnabled: vi.fn(),
    createScimToken: vi.fn(),
    updateScimToken: vi.fn(),
    rotateScimToken: vi.fn(),
    revokeScimToken: vi.fn(),
    fetchScimDeactivatedUsers: vi.fn(),
    clearScimDeactivatedUser: vi.fn(),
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

function token(overrides: Partial<ScimTokenSummary> = {}): ScimTokenSummary {
  return {
    id: "tok1",
    name: "Okta connector",
    scopes: ["users:read", "users:write"],
    createdAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

/** Creates the mocked "tok-new" token via the UI and waits for its shown-once field. */
async function createFreshToken(): Promise<void> {
  fireEvent.change(await screen.findByTestId("scim-token-name"), {
    target: { value: "Entra provisioner" },
  });
  fireEvent.click(screen.getByTestId("scim-scope-users-read"));
  fireEvent.click(screen.getByTestId("scim-generate-token"));
  const value = await screen.findByTestId("scim-fresh-token-value");
  expect((value as HTMLInputElement).value).toBe("fresh-plaintext-token");
}

function sampleConfig(overrides: Partial<ScimAdminConfig> = {}): ScimAdminConfig {
  return {
    enabled: false,
    tokenConfigured: true,
    tokens: [token()],
    basePath: "/services/scim/v2",
    ...overrides,
  };
}

describe("ScimProvisioningSection (#9124, #9366)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(mfaApi.getMyMfaStatus).mockResolvedValue({ passkeyCount: 0 } as never);
    vi.mocked(api.fetchScimAdminConfig).mockResolvedValue(sampleConfig());
    vi.mocked(api.setScimEnabled).mockResolvedValue(sampleConfig({ enabled: true }));
    vi.mocked(api.createScimToken).mockResolvedValue({
      token: "fresh-plaintext-token",
      tokenId: "tok-new",
      name: "Entra provisioner",
      scopes: ["users:read", "users:write"],
      createdAt: "2026-01-02T00:00:00Z",
    });
    vi.mocked(api.revokeScimToken).mockResolvedValue(undefined);
    vi.mocked(api.updateScimToken).mockResolvedValue({
      id: "tok1",
      name: "Okta connector renamed",
      scopes: ["users:read", "users:write"],
      createdAt: "2026-01-01T00:00:00Z",
    });
    vi.mocked(api.rotateScimToken).mockResolvedValue({
      token: "rotated-plaintext-token",
      tokenId: "tok1",
      name: "Okta connector",
      scopes: ["users:read", "users:write"],
      createdAt: "2026-01-03T00:00:00Z",
    });
    vi.mocked(api.fetchScimDeactivatedUsers).mockResolvedValue({ users: [], count: 0 });
    vi.mocked(api.clearScimDeactivatedUser).mockResolvedValue(undefined);
  });

  it("renders base URL, discovery endpoints, and the named token table without token values", async () => {
    render(<ScimProvisioningSection />);

    expect(await screen.findByTestId("scim-token-status")).toBeDefined();
    expect(screen.getByTestId("scim-token-status").textContent).toMatch(/Configured/);
    expect(screen.getByTestId("scim-base-url").textContent).toMatch(/\/scim\/v2$/);
    expect(screen.getByTestId("scim-discovery-service-provider-config").textContent).toMatch(
      /\/scim\/v2\/ServiceProviderConfig$/,
    );

    const table = screen.getByTestId("scim-token-table");
    expect(table.textContent).toContain("Okta connector");
    expect(table.textContent).toContain("users:read, users:write");
    expect(screen.getByTestId("scim-token-created-tok1").textContent).toContain(
      "2026-01-01T00:00:00Z",
    );
    expect(screen.getByTestId("scim-token-expires-tok1").textContent).toContain("Never");
    expect(screen.getByTestId("scim-token-last-used-tok1").textContent).toContain("Never");
    expect(screen.getByTestId("scim-revoke-token-tok1")).toBeDefined();
    // Per-row metadata edit and rotation actions (#9910) sit alongside revoke.
    expect(screen.getByTestId("scim-edit-token-tok1")).toBeDefined();
    expect(screen.getByTestId("scim-rotate-token-tok1")).toBeDefined();
    expect(document.body.textContent).not.toContain("fresh-plaintext-token");
  });

  it("gives the token table a localized accessible name and column-scoped headers (#9569)", async () => {
    render(<ScimProvisioningSection />);

    const table = await screen.findByTestId("scim-token-table");
    expect(table.tagName).toBe("TABLE");
    expect(table.getAttribute("aria-label")).toBe("SCIM bearer tokens");

    const headers = Array.from(table.querySelectorAll("thead th"));
    expect(headers.map((header) => header.textContent)).toEqual([
      "Name",
      "Scopes",
      "Created at",
      "Expires",
      "Last used at",
      "",
    ]);
    for (const header of headers) {
      expect(header.getAttribute("scope")).toBe("col");
    }
    // The actions header carries an accessible name instead of aria-hidden.
    expect(headers[5].getAttribute("aria-hidden")).toBeNull();
    expect(headers[5].getAttribute("aria-label")).toBe("Actions");
  });

  it("shows the forbidden message for non-Admin callers", async () => {
    vi.mocked(api.fetchScimAdminConfig).mockRejectedValue(new ScimForbiddenError());

    render(<ScimProvisioningSection />);

    expect(await screen.findByTestId("scim-forbidden")).toBeDefined();
    expect(screen.queryByTestId("scim-enabled")).toBeNull();
  });

  it("enables provisioning through the save button", async () => {
    render(<ScimProvisioningSection />);
    const checkbox = await screen.findByTestId("scim-enabled");

    fireEvent.click(checkbox);
    fireEvent.click(screen.getByTestId("scim-save-enabled"));

    await waitFor(() => expect(api.setScimEnabled).toHaveBeenCalledWith(true));
    expect(await screen.findByTestId("scim-notice")).toBeDefined();
  });

  it("requires a token name before creating", async () => {
    render(<ScimProvisioningSection />);
    fireEvent.click(await screen.findByTestId("scim-scope-users-read"));
    fireEvent.click(screen.getByTestId("scim-generate-token"));

    expect(await screen.findByTestId("scim-error")).toBeDefined();
    expect(api.createScimToken).not.toHaveBeenCalled();
  });

  it("requires at least one scope before creating", async () => {
    render(<ScimProvisioningSection />);
    fireEvent.change(await screen.findByTestId("scim-token-name"), {
      target: { value: "Entra provisioner" },
    });
    fireEvent.click(screen.getByTestId("scim-generate-token"));

    expect((await screen.findByTestId("scim-error")).textContent).toContain(
      "Select at least one scope.",
    );
    expect(api.createScimToken).not.toHaveBeenCalled();
  });

  it("creates a named scoped token with expiry and shows the plaintext exactly once", async () => {
    render(<ScimProvisioningSection />);
    fireEvent.change(await screen.findByTestId("scim-token-name"), {
      target: { value: "Entra provisioner" },
    });
    fireEvent.click(screen.getByTestId("scim-scope-users-read"));
    fireEvent.click(screen.getByTestId("scim-scope-users-write"));
    fireEvent.change(screen.getByTestId("scim-expires-in-days"), {
      target: { value: "30" },
    });
    fireEvent.click(screen.getByTestId("scim-generate-token"));

    await waitFor(() =>
      expect(api.createScimToken).toHaveBeenCalledWith({
        name: "Entra provisioner",
        scopes: ["users:read", "users:write"],
        expiresInDays: 30,
      }),
    );
    const value = await screen.findByTestId("scim-fresh-token-value");
    expect((value as HTMLInputElement).value).toBe("fresh-plaintext-token");
    // Drafts reset after a successful create; token table reloads from the config endpoint.
    await waitFor(() => expect(api.fetchScimAdminConfig).toHaveBeenCalledTimes(2));
    expect((screen.getByTestId("scim-token-name") as HTMLInputElement).value).toBe("");
  });

  it("parses scientific-notation expiry drafts as whole numbers, not truncated ints", async () => {
    render(<ScimProvisioningSection />);
    fireEvent.change(await screen.findByTestId("scim-token-name"), {
      target: { value: "Entra provisioner" },
    });
    fireEvent.click(screen.getByTestId("scim-scope-users-read"));
    fireEvent.change(screen.getByTestId("scim-expires-in-days"), {
      target: { value: "1e2" },
    });
    fireEvent.click(screen.getByTestId("scim-generate-token"));

    await waitFor(() =>
      expect(api.createScimToken).toHaveBeenCalledWith({
        name: "Entra provisioner",
        scopes: ["users:read"],
        expiresInDays: 100,
      }),
    );
  });

  it("rejects fractional, out-of-range, and incomplete expiry drafts", async () => {
    render(<ScimProvisioningSection />);
    fireEvent.change(await screen.findByTestId("scim-token-name"), {
      target: { value: "Entra provisioner" },
    });
    fireEvent.click(screen.getByTestId("scim-scope-users-read"));
    const expiry = screen.getByTestId("scim-expires-in-days");

    fireEvent.change(expiry, { target: { value: "1.5" } });
    fireEvent.click(screen.getByTestId("scim-generate-token"));
    expect(await screen.findByTestId("scim-error")).toBeDefined();
    expect(api.createScimToken).not.toHaveBeenCalled();

    fireEvent.change(expiry, { target: { value: "3651" } });
    fireEvent.click(screen.getByTestId("scim-generate-token"));
    expect(api.createScimToken).not.toHaveBeenCalled();

    fireEvent.change(expiry, { target: { value: "30" } });
    Object.defineProperty(expiry, "validity", {
      value: { badInput: true },
      configurable: true,
    });
    fireEvent.click(screen.getByTestId("scim-generate-token"));
    expect(api.createScimToken).not.toHaveBeenCalled();
  });

  it("revokes one named token only after confirmation without touching the others", async () => {
    vi.mocked(api.fetchScimAdminConfig).mockResolvedValue(
      sampleConfig({
        tokens: [
          token(),
          token({
            id: "tok2",
            name: "Directory auditor",
            scopes: ["users:read"],
            createdAt: "2026-01-03T00:00:00Z",
          }),
        ],
      }),
    );
    render(<ScimProvisioningSection />);

    fireEvent.click(await screen.findByTestId("scim-revoke-token-tok1"));
    expect(api.revokeScimToken).not.toHaveBeenCalled();
    // Exact CmsUi.tmx en-us wording: pins SCIM_REVOKE_NAMED_PROMPT to its cataloged TMX key
    // (perc.ui.admin.scim@Revoke token {0}? Identity providers still using it will fail with 401.)
    expect((await screen.findByTestId("scim-revoke-prompt-tok1")).textContent).toBe(
      "Revoke token Okta connector? Identity providers still using it will fail with 401.",
    );
    fireEvent.click(screen.getByTestId("scim-revoke-confirm-tok1"));

    await waitFor(() => expect(api.revokeScimToken).toHaveBeenCalledWith("tok1"));
    expect(api.revokeScimToken).toHaveBeenCalledTimes(1);
  });

  it("clears the shown-once plaintext when the just-created token is revoked", async () => {
    vi.mocked(api.fetchScimAdminConfig).mockResolvedValue(
      sampleConfig({
        tokens: [
          token({
            id: "tok-new",
            name: "Entra provisioner",
            scopes: ["users:read"],
            createdAt: "2026-01-02T00:00:00Z",
          }),
          token(),
        ],
      }),
    );
    render(<ScimProvisioningSection />);
    await createFreshToken();

    fireEvent.click(screen.getByTestId("scim-revoke-token-tok-new"));
    fireEvent.click(screen.getByTestId("scim-revoke-confirm-tok-new"));

    await waitFor(() => expect(api.revokeScimToken).toHaveBeenCalledWith("tok-new"));
    // Wait for the post-revoke reload to settle (table back, loading gone) before asserting
    // absence, so the field being hidden during loading cannot false-pass.
    await waitFor(() => {
      expect(screen.queryByTestId("scim-loading")).toBeNull();
      expect(screen.getByTestId("scim-token-table")).toBeDefined();
      expect(screen.queryByTestId("scim-fresh-token-value")).toBeNull();
    });
    expect(screen.queryByTestId("scim-fresh-token")).toBeNull();
    expect(document.body.textContent).not.toContain("fresh-plaintext-token");
  });

  it("keeps the shown-once plaintext when a different token is revoked", async () => {
    vi.mocked(api.fetchScimAdminConfig).mockResolvedValue(
      sampleConfig({
        tokens: [
          token({
            id: "tok-new",
            name: "Entra provisioner",
            scopes: ["users:read"],
            createdAt: "2026-01-02T00:00:00Z",
          }),
          token(),
        ],
      }),
    );
    render(<ScimProvisioningSection />);
    await createFreshToken();

    fireEvent.click(screen.getByTestId("scim-revoke-token-tok1"));
    fireEvent.click(screen.getByTestId("scim-revoke-confirm-tok1"));

    await waitFor(() => expect(api.revokeScimToken).toHaveBeenCalledWith("tok1"));
    await waitFor(() => {
      expect(screen.queryByTestId("scim-loading")).toBeNull();
      expect(screen.getByTestId("scim-token-table")).toBeDefined();
      expect((screen.getByTestId("scim-fresh-token-value") as HTMLInputElement).value).toBe(
        "fresh-plaintext-token",
      );
    });
  });

  it("cancels a pending revocation", async () => {
    render(<ScimProvisioningSection />);
    fireEvent.click(await screen.findByTestId("scim-revoke-token-tok1"));
    fireEvent.click(screen.getByTestId("scim-revoke-cancel-tok1"));

    expect(api.revokeScimToken).not.toHaveBeenCalled();
    expect(screen.getByTestId("scim-revoke-token-tok1")).toBeDefined();
  });

  it("shows expiry timestamps plus expiring-soon and expired states per token", async () => {
    const soon = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const past = new Date(Date.now() - 60 * 1000).toISOString();
    vi.mocked(api.fetchScimAdminConfig).mockResolvedValue(
      sampleConfig({
        tokens: [
          token({ id: "soon", name: "Soon", expiresAt: soon, lastUsedAt: "2026-01-05T00:00:00Z" }),
          token({ id: "expired", name: "Expired", expiresAt: past }),
        ],
      }),
    );
    render(<ScimProvisioningSection />);

    expect(await screen.findByTestId("scim-token-expiring-soon")).toBeDefined();
    expect(screen.getByTestId("scim-token-expired-expired")).toBeDefined();
    expect(screen.queryByTestId("scim-token-expired-soon")).toBeNull();
    expect(screen.getByTestId("scim-token-expires-soon").textContent).toContain(soon);
    expect(screen.getByTestId("scim-token-last-used-soon").textContent).toContain(
      "2026-01-05T00:00:00Z",
    );
  });

  it("lists SCIM-deactivated users in accessible table markup and clears one only after in-app confirmation (#9660)", async () => {
    vi.mocked(api.fetchScimDeactivatedUsers)
      .mockResolvedValueOnce({
        users: [{ userName: "alice" }, { userName: "bob" }],
        count: 2,
      })
      .mockResolvedValue({ users: [{ userName: "bob" }], count: 1 });
    render(<ScimProvisioningSection />);

    const table = await screen.findByTestId("scim-deactivated-table");
    expect(table.tagName).toBe("TABLE");
    expect(table.getAttribute("aria-label")).toBe("Deactivated users");
    expect(screen.getByTestId("scim-deactivated-row-alice").textContent).toContain("alice");
    expect(screen.getByTestId("scim-deactivated-row-bob").textContent).toContain("bob");

    // First click only opens the inline confirm prompt; nothing is cleared yet.
    fireEvent.click(screen.getByTestId("scim-reactivate-alice"));
    expect(api.clearScimDeactivatedUser).not.toHaveBeenCalled();
    expect((await screen.findByTestId("scim-reactivate-prompt-alice")).textContent).toBe(
      "Clear the SCIM deactivation for alice? The user can sign in again after their account is restored.",
    );

    // Cancel closes the prompt without calling the API.
    fireEvent.click(screen.getByTestId("scim-reactivate-cancel-alice"));
    expect(api.clearScimDeactivatedUser).not.toHaveBeenCalled();
    expect(screen.queryByTestId("scim-reactivate-prompt-alice")).toBeNull();
    expect(screen.getByTestId("scim-reactivate-alice")).toBeDefined();

    // Confirming calls DELETE for that user and reloads the list.
    fireEvent.click(screen.getByTestId("scim-reactivate-alice"));
    fireEvent.click(await screen.findByTestId("scim-reactivate-confirm-alice"));
    await waitFor(() => expect(api.clearScimDeactivatedUser).toHaveBeenCalledWith("alice"));
    expect(api.clearScimDeactivatedUser).toHaveBeenCalledTimes(1);
    expect((await screen.findByTestId("scim-notice")).textContent).toContain(
      "Deactivated user cleared.",
    );
    await waitFor(() => expect(screen.queryByTestId("scim-deactivated-row-alice")).toBeNull());
    expect(screen.getByTestId("scim-deactivated-row-bob")).toBeDefined();
    expect(api.fetchScimDeactivatedUsers).toHaveBeenCalledTimes(2);
  });

  it("prompts for step-up on HTTP 428 and retries enabling SCIM (#9707)", async () => {
    vi.mocked(api.setScimEnabled)
      .mockRejectedValueOnce(stepUpRequiredBody())
      .mockResolvedValue(sampleConfig({ enabled: true }));
    mockStepUpVerified();
    render(<ScimProvisioningSection />);

    fireEvent.click(await screen.findByTestId("scim-enabled"));
    fireEvent.click(screen.getByTestId("scim-save-enabled"));

    await submitStepUpCode("scim-stepup");

    await waitFor(() => expect(api.setScimEnabled).toHaveBeenCalledTimes(2));
    expect(api.setScimEnabled).toHaveBeenLastCalledWith(true);
    expect(mfaApi.verifyMfaStepUp).toHaveBeenCalledWith("123456", false);
    expect((await screen.findByTestId("scim-notice")).textContent).toContain("saved");
    expect(screen.queryByTestId("scim-stepup-input")).toBeNull();
  });

  it("prompts for step-up on HTTP 428 and retries token creation with the same drafts (#9707)", async () => {
    vi.mocked(api.createScimToken)
      .mockRejectedValueOnce(stepUpRequiredBody())
      .mockResolvedValue({
        token: "fresh-plaintext-token",
        tokenId: "tok-new",
        name: "Entra provisioner",
        scopes: ["users:read", "users:write"],
        createdAt: "2026-01-02T00:00:00Z",
      });
    mockStepUpVerified();
    render(<ScimProvisioningSection />);

    fireEvent.change(await screen.findByTestId("scim-token-name"), {
      target: { value: "Entra provisioner" },
    });
    fireEvent.click(screen.getByTestId("scim-scope-users-read"));
    fireEvent.click(screen.getByTestId("scim-scope-users-write"));
    fireEvent.click(screen.getByTestId("scim-generate-token"));

    await submitStepUpCode("scim-stepup");

    await waitFor(() => expect(api.createScimToken).toHaveBeenCalledTimes(2));
    expect(api.createScimToken).toHaveBeenLastCalledWith({
      name: "Entra provisioner",
      scopes: ["users:read", "users:write"],
      expiresInDays: undefined,
    });
    const value = await screen.findByTestId("scim-fresh-token-value");
    expect((value as HTMLInputElement).value).toBe("fresh-plaintext-token");
  });

  it("prompts for step-up on HTTP 428 and retries token revocation (#9707)", async () => {
    vi.mocked(api.revokeScimToken)
      .mockRejectedValueOnce(stepUpRequiredBody())
      .mockResolvedValue(undefined);
    mockStepUpVerified();
    render(<ScimProvisioningSection />);

    fireEvent.click(await screen.findByTestId("scim-revoke-token-tok1"));
    fireEvent.click(screen.getByTestId("scim-revoke-confirm-tok1"));

    await submitStepUpCode("scim-stepup");

    await waitFor(() => expect(api.revokeScimToken).toHaveBeenCalledTimes(2));
    expect(api.revokeScimToken).toHaveBeenLastCalledWith("tok1");
    expect((await screen.findByTestId("scim-notice")).textContent).toContain("revoked");
  });

  it("prompts for step-up on HTTP 428 and retries reactivation (#9800)", async () => {
    vi.mocked(api.fetchScimDeactivatedUsers).mockResolvedValue({
      users: [{ userName: "alice" }],
      count: 1,
    });
    vi.mocked(api.clearScimDeactivatedUser)
      .mockRejectedValueOnce(stepUpRequiredBody())
      .mockResolvedValue(undefined);
    mockStepUpVerified();
    render(<ScimProvisioningSection />);

    fireEvent.click(await screen.findByTestId("scim-reactivate-alice"));
    fireEvent.click(await screen.findByTestId("scim-reactivate-confirm-alice"));

    // The 428 pauses the clear behind the inline step-up prompt; the row stays listed.
    await submitStepUpCode("scim-stepup");

    await waitFor(() => expect(api.clearScimDeactivatedUser).toHaveBeenCalledTimes(2));
    expect(api.clearScimDeactivatedUser).toHaveBeenLastCalledWith("alice");
    expect(mfaApi.verifyMfaStepUp).toHaveBeenCalledWith("123456", false);
    expect((await screen.findByTestId("scim-notice")).textContent).toContain(
      "Deactivated user cleared.",
    );
    expect(screen.queryByTestId("scim-stepup-input")).toBeNull();
  });

  it("offers the passkey step-up option when the admin has a passkey (#9777)", async () => {
    vi.mocked(mfaApi.getMyMfaStatus).mockResolvedValue({ passkeyCount: 1 } as never);
    vi.mocked(api.setScimEnabled)
      .mockRejectedValueOnce(stepUpRequiredBody())
      .mockResolvedValue(sampleConfig({ enabled: true }));
    mockStepUpVerified();
    render(<ScimProvisioningSection />);

    fireEvent.click(await screen.findByTestId("scim-enabled"));
    fireEvent.click(screen.getByTestId("scim-save-enabled"));

    expect(await screen.findByTestId("scim-stepup-passkey")).toBeDefined();
    expect(mfaApi.getMyMfaStatus).toHaveBeenCalled();
  });

  it("shows the empty state when no users are deactivated by SCIM (#9660)", async () => {
    render(<ScimProvisioningSection />);

    expect((await screen.findByTestId("scim-deactivated-empty")).textContent).toContain(
      "No SCIM-deactivated users.",
    );
    expect(screen.queryByTestId("scim-deactivated-table")).toBeNull();
  });

  it("surfaces an error and keeps the row when clearing a deactivated user fails (#9660)", async () => {
    vi.mocked(api.fetchScimDeactivatedUsers).mockResolvedValue({
      users: [{ userName: "alice" }],
      count: 1,
    });
    vi.mocked(api.clearScimDeactivatedUser).mockRejectedValue(new Error("boom"));
    render(<ScimProvisioningSection />);

    fireEvent.click(await screen.findByTestId("scim-reactivate-alice"));
    fireEvent.click(await screen.findByTestId("scim-reactivate-confirm-alice"));

    await waitFor(() => expect(api.clearScimDeactivatedUser).toHaveBeenCalledWith("alice"));
    expect((await screen.findByTestId("scim-error")).textContent).toContain("boom");
    // The list reloads after the failed clear; the entry is still present server-side.
    expect(await screen.findByTestId("scim-deactivated-row-alice")).toBeDefined();
  });

  it("edits token metadata in place without rotating the secret (#9910)", async () => {
    render(<ScimProvisioningSection />);
    fireEvent.click(await screen.findByTestId("scim-edit-token-tok1"));
    const form = await screen.findByTestId("scim-edit-form");
    expect(form.textContent).toContain("Edit: Okta connector");
    expect(screen.getByTestId("scim-edit-current-expiry").textContent).toContain("Never");
    expect((screen.getByTestId("scim-edit-name") as HTMLInputElement).value).toBe(
      "Okta connector",
    );
    expect((screen.getByTestId("scim-edit-scope-users-read") as HTMLInputElement).checked).toBe(
      true,
    );
    expect((screen.getByTestId("scim-edit-scope-users-write") as HTMLInputElement).checked).toBe(
      true,
    );
    expect((screen.getByTestId("scim-edit-scope-groups-read") as HTMLInputElement).checked).toBe(
      false,
    );

    fireEvent.change(screen.getByTestId("scim-edit-name"), {
      target: { value: "Okta connector renamed" },
    });
    fireEvent.click(screen.getByTestId("scim-edit-scope-groups-read"));
    fireEvent.click(screen.getByTestId("scim-edit-save"));

    await waitFor(() =>
      expect(api.updateScimToken).toHaveBeenCalledWith("tok1", {
        name: "Okta connector renamed",
        scopes: ["users:read", "users:write", "groups:read"],
      }),
    );
    expect(api.rotateScimToken).not.toHaveBeenCalled();
    expect((await screen.findByTestId("scim-notice")).textContent).toContain(
      "Bearer token updated.",
    );
    await waitFor(() => expect(screen.queryByTestId("scim-edit-form")).toBeNull());
    expect(api.fetchScimAdminConfig).toHaveBeenCalledTimes(2);
  });

  it("clears or sets token expiry from the edit form (#9910)", async () => {
    vi.mocked(api.fetchScimAdminConfig).mockResolvedValue(
      sampleConfig({
        tokens: [token({ expiresAt: "2026-01-31T00:00:00Z" })],
      }),
    );
    render(<ScimProvisioningSection />);
    fireEvent.click(await screen.findByTestId("scim-edit-token-tok1"));
    expect(screen.getByTestId("scim-edit-current-expiry").textContent).toContain(
      "2026-01-31T00:00:00Z",
    );

    fireEvent.click(screen.getByTestId("scim-edit-clear-expiry"));
    expect(
      (screen.getByTestId("scim-edit-expires-in-days") as HTMLInputElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("scim-edit-save"));
    await waitFor(() =>
      expect(api.updateScimToken).toHaveBeenCalledWith("tok1", {
        name: "Okta connector",
        scopes: ["users:read", "users:write"],
        clearExpiry: true,
      }),
    );
    await waitFor(() => expect(screen.queryByTestId("scim-edit-form")).toBeNull());

    // Reopen and set a new lifetime in days instead.
    vi.mocked(api.updateScimToken).mockClear();
    fireEvent.click(await screen.findByTestId("scim-edit-token-tok1"));
    fireEvent.change(await screen.findByTestId("scim-edit-expires-in-days"), {
      target: { value: "30" },
    });
    fireEvent.click(screen.getByTestId("scim-edit-save"));
    await waitFor(() =>
      expect(api.updateScimToken).toHaveBeenCalledWith("tok1", {
        name: "Okta connector",
        scopes: ["users:read", "users:write"],
        expiresInDays: 30,
      }),
    );
  });

  it("rejects invalid metadata edits without calling the API (#9910)", async () => {
    vi.mocked(api.fetchScimAdminConfig).mockResolvedValue(
      sampleConfig({ tokens: [token({ scopes: ["users:read"] })] }),
    );
    render(<ScimProvisioningSection />);
    fireEvent.click(await screen.findByTestId("scim-edit-token-tok1"));

    fireEvent.change(screen.getByTestId("scim-edit-name"), { target: { value: "   " } });
    fireEvent.click(screen.getByTestId("scim-edit-save"));
    expect((await screen.findByTestId("scim-error")).textContent).toContain(
      "Token name is required.",
    );
    expect(api.updateScimToken).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("scim-edit-name"), { target: { value: "Okta" } });
    fireEvent.click(screen.getByTestId("scim-edit-scope-users-read"));
    fireEvent.click(screen.getByTestId("scim-edit-save"));
    expect((await screen.findByTestId("scim-error")).textContent).toContain(
      "Select at least one scope.",
    );
    expect(api.updateScimToken).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("scim-edit-scope-users-read"));
    fireEvent.change(screen.getByTestId("scim-edit-expires-in-days"), {
      target: { value: "1.5" },
    });
    fireEvent.click(screen.getByTestId("scim-edit-save"));
    expect(api.updateScimToken).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("scim-edit-expires-in-days"), {
      target: { value: "3651" },
    });
    fireEvent.click(screen.getByTestId("scim-edit-save"));
    expect(api.updateScimToken).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("scim-edit-cancel"));
    expect(screen.queryByTestId("scim-edit-form")).toBeNull();
  });

  it("rotates a token once with the shown-once card and clears the prompt on cancel (#9910)", async () => {
    render(<ScimProvisioningSection />);
    fireEvent.click(await screen.findByTestId("scim-rotate-token-tok1"));
    expect(api.rotateScimToken).not.toHaveBeenCalled();
    expect((await screen.findByTestId("scim-rotate-prompt-tok1")).textContent).toBe(
      "Rotate token Okta connector? The new secret is shown only once.",
    );
    fireEvent.click(screen.getByTestId("scim-rotate-cancel-tok1"));
    expect(screen.queryByTestId("scim-rotate-prompt-tok1")).toBeNull();
    expect(api.rotateScimToken).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("scim-rotate-token-tok1"));
    fireEvent.click(await screen.findByTestId("scim-rotate-confirm-tok1"));
    await waitFor(() => expect(api.rotateScimToken).toHaveBeenCalledWith("tok1", {}));
    const value = await screen.findByTestId("scim-fresh-token-value");
    expect((value as HTMLInputElement).value).toBe("rotated-plaintext-token");
    expect((await screen.findByTestId("scim-notice")).textContent).toContain(
      "New bearer token generated.",
    );
    expect(screen.queryByTestId("scim-rotate-prompt-tok1")).toBeNull();
  });

  it("sends the overlap grace when rotating a token (#9910)", async () => {
    render(<ScimProvisioningSection />);
    fireEvent.click(await screen.findByTestId("scim-rotate-token-tok1"));
    fireEvent.change(await screen.findByTestId("scim-rotate-overlap-tok1"), {
      target: { value: "15" },
    });
    fireEvent.click(screen.getByTestId("scim-rotate-confirm-tok1"));
    await waitFor(() =>
      expect(api.rotateScimToken).toHaveBeenCalledWith("tok1", { overlapMinutes: 15 }),
    );
  });

  it("rejects invalid overlap grace drafts before rotating (#9910)", async () => {
    render(<ScimProvisioningSection />);
    fireEvent.click(await screen.findByTestId("scim-rotate-token-tok1"));
    const overlap = await screen.findByTestId("scim-rotate-overlap-tok1");
    fireEvent.change(overlap, { target: { value: "1.5" } });
    fireEvent.click(screen.getByTestId("scim-rotate-confirm-tok1"));
    expect(await screen.findByTestId("scim-error")).toBeDefined();
    expect(api.rotateScimToken).not.toHaveBeenCalled();

    fireEvent.change(overlap, { target: { value: `${7 * 24 * 60 + 1}` } });
    fireEvent.click(screen.getByTestId("scim-rotate-confirm-tok1"));
    expect(api.rotateScimToken).not.toHaveBeenCalled();

    fireEvent.change(overlap, { target: { value: "0" } });
    fireEvent.click(screen.getByTestId("scim-rotate-confirm-tok1"));
    await waitFor(() => expect(api.rotateScimToken).toHaveBeenCalledWith("tok1", {}));
  });

  it("prompts for step-up on HTTP 428 and retries token rotation (#9910)", async () => {
    vi.mocked(api.rotateScimToken)
      .mockRejectedValueOnce(stepUpRequiredBody())
      .mockResolvedValue({
        token: "rotated-plaintext-token",
        tokenId: "tok1",
        name: "Okta connector",
        scopes: ["users:read", "users:write"],
        createdAt: "2026-01-03T00:00:00Z",
      });
    mockStepUpVerified();
    render(<ScimProvisioningSection />);

    fireEvent.click(await screen.findByTestId("scim-rotate-token-tok1"));
    fireEvent.change(await screen.findByTestId("scim-rotate-overlap-tok1"), {
      target: { value: "10" },
    });
    fireEvent.click(screen.getByTestId("scim-rotate-confirm-tok1"));

    await submitStepUpCode("scim-stepup");

    await waitFor(() => expect(api.rotateScimToken).toHaveBeenCalledTimes(2));
    expect(api.rotateScimToken).toHaveBeenLastCalledWith("tok1", { overlapMinutes: 10 });
    const value = await screen.findByTestId("scim-fresh-token-value");
    expect((value as HTMLInputElement).value).toBe("rotated-plaintext-token");
    expect(screen.queryByTestId("scim-stepup-input")).toBeNull();
  });

  it("prompts for step-up on HTTP 428 and retries metadata edit with the same options (#9910)", async () => {
    vi.mocked(api.updateScimToken)
      .mockRejectedValueOnce(stepUpRequiredBody())
      .mockResolvedValue({
        id: "tok1",
        name: "Okta renamed",
        scopes: ["users:read", "users:write"],
        createdAt: "2026-01-01T00:00:00Z",
      });
    mockStepUpVerified();
    render(<ScimProvisioningSection />);

    fireEvent.click(await screen.findByTestId("scim-edit-token-tok1"));
    fireEvent.change(screen.getByTestId("scim-edit-name"), {
      target: { value: "Okta renamed" },
    });
    fireEvent.click(screen.getByTestId("scim-edit-save"));

    await submitStepUpCode("scim-stepup");

    await waitFor(() => expect(api.updateScimToken).toHaveBeenCalledTimes(2));
    expect(api.updateScimToken).toHaveBeenLastCalledWith("tok1", {
      name: "Okta renamed",
      scopes: ["users:read", "users:write"],
    });
    expect(screen.queryByTestId("scim-stepup-input")).toBeNull();
  });
});
