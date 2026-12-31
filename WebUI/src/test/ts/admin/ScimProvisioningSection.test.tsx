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
import type { ScimAdminConfig, ScimTokenSummary } from "../../../main/ts/api/scim/types";

vi.mock("../../../main/ts/api/scim/scimApi", async () => {
  const actual = await vi.importActual<typeof import("../../../main/ts/api/scim/scimApi")>(
    "../../../main/ts/api/scim/scimApi",
  );
  return {
    ...actual,
    fetchScimAdminConfig: vi.fn(),
    fetchScimDeactivatedUsers: vi.fn(),
    setScimEnabled: vi.fn(),
    createScimToken: vi.fn(),
    revokeScimToken: vi.fn(),
    clearScimDeactivatedUser: vi.fn(),
  };
});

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
    vi.mocked(api.fetchScimAdminConfig).mockResolvedValue(sampleConfig());
    vi.mocked(api.fetchScimDeactivatedUsers).mockResolvedValue([]);
    vi.mocked(api.setScimEnabled).mockResolvedValue(sampleConfig({ enabled: true }));
    vi.mocked(api.createScimToken).mockResolvedValue({
      token: "fresh-plaintext-token",
      tokenId: "tok-new",
      name: "Entra provisioner",
      scopes: ["users:read", "users:write"],
      createdAt: "2026-01-02T00:00:00Z",
    });
    vi.mocked(api.revokeScimToken).mockResolvedValue(undefined);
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
    expect(document.body.textContent).not.toContain("fresh-plaintext-token");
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

  it("lists SCIM-deactivated users and clears one only after in-app confirmation (#9660)", async () => {
    vi.mocked(api.fetchScimDeactivatedUsers).mockResolvedValue([
      { userName: "alice" },
      { userName: "bob" },
    ]);
    render(<ScimProvisioningSection />);

    const table = await screen.findByTestId("scim-deactivated-table");
    expect(table.getAttribute("aria-label")).toBe("Deactivated users");
    expect(screen.getByTestId("scim-deactivated-user-alice").textContent).toBe("alice");
    expect(screen.getByTestId("scim-deactivated-user-bob").textContent).toBe("bob");
    expect(screen.queryByTestId("scim-deactivated-empty")).toBeNull();

    fireEvent.click(screen.getByTestId("scim-deactivated-clear-alice"));
    expect(api.clearScimDeactivatedUser).not.toHaveBeenCalled();
    expect((await screen.findByTestId("scim-deactivated-clear-prompt-alice")).textContent).toBe(
      "Clear deactivation for alice? The user will appear active in SCIM again; sessions revoked by deprovisioning stay revoked.",
    );
    fireEvent.click(screen.getByTestId("scim-deactivated-clear-confirm-alice"));

    await waitFor(() => expect(api.clearScimDeactivatedUser).toHaveBeenCalledWith("alice"));
    expect(api.clearScimDeactivatedUser).toHaveBeenCalledTimes(1);
    expect((await screen.findByTestId("scim-notice")).textContent).toContain(
      "Deactivated user entry cleared.",
    );
    await waitFor(() => expect(api.fetchScimDeactivatedUsers).toHaveBeenCalledTimes(2));
  });

  it("cancels a pending deactivated-user clear without calling the API (#9660)", async () => {
    vi.mocked(api.fetchScimDeactivatedUsers).mockResolvedValue([{ userName: "alice" }]);
    render(<ScimProvisioningSection />);

    fireEvent.click(await screen.findByTestId("scim-deactivated-clear-alice"));
    fireEvent.click(screen.getByTestId("scim-deactivated-clear-cancel-alice"));

    expect(api.clearScimDeactivatedUser).not.toHaveBeenCalled();
    expect(screen.getByTestId("scim-deactivated-clear-alice")).toBeDefined();
  });

  it("shows the empty deactivated-users state when the registry is empty (#9660)", async () => {
    render(<ScimProvisioningSection />);

    expect((await screen.findByTestId("scim-deactivated-empty")).textContent).toContain(
      "No SCIM-deactivated users.",
    );
    expect(screen.queryByTestId("scim-deactivated-table")).toBeNull();
  });

  it("shows the forbidden message when the deactivated-user registry is forbidden (#9660)", async () => {
    vi.mocked(api.fetchScimDeactivatedUsers).mockRejectedValue(new ScimForbiddenError());
    render(<ScimProvisioningSection />);

    expect(await screen.findByTestId("scim-forbidden")).toBeDefined();
    expect(screen.queryByTestId("scim-deactivated-table")).toBeNull();
  });
});
