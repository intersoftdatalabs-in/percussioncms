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
import type { ScimAdminConfig } from "../../../main/ts/api/scim/types";

vi.mock("../../../main/ts/api/scim/scimApi", async () => {
  const actual = await vi.importActual<typeof import("../../../main/ts/api/scim/scimApi")>(
    "../../../main/ts/api/scim/scimApi",
  );
  return {
    ...actual,
    fetchScimAdminConfig: vi.fn(),
    setScimEnabled: vi.fn(),
    generateScimToken: vi.fn(),
    revokeScimToken: vi.fn(),
    revokePreviousScimToken: vi.fn(),
  };
});

function sampleConfig(overrides: Partial<ScimAdminConfig> = {}): ScimAdminConfig {
  return {
    enabled: false,
    tokenConfigured: true,
    tokenCreatedAt: "2026-01-01T00:00:00Z",
    previousTokenConfigured: false,
    basePath: "/services/scim/v2",
    ...overrides,
  };
}

describe("ScimProvisioningSection", () => {
  beforeEach(() => {
    vi.mocked(api.fetchScimAdminConfig).mockResolvedValue(sampleConfig());
    vi.mocked(api.setScimEnabled).mockResolvedValue(sampleConfig({ enabled: true }));
    vi.mocked(api.generateScimToken).mockResolvedValue({
      token: "fresh-plaintext-token",
      createdAt: "2026-01-02T00:00:00Z",
    });
    vi.mocked(api.revokeScimToken).mockResolvedValue(undefined);
    vi.mocked(api.revokePreviousScimToken).mockResolvedValue(undefined);
  });

  it("renders base URL and token status without any token value", async () => {
    render(<ScimProvisioningSection />);

    expect(await screen.findByTestId("scim-token-status")).toBeDefined();
    expect(screen.getByTestId("scim-token-status").textContent).toMatch(/Configured/);
    expect(screen.getByTestId("scim-base-url").textContent).toMatch(/\/scim\/v2$/);
    expect(document.body.textContent).not.toContain("fresh-plaintext-token");
  });

  it("shows the RFC 7644 discovery endpoint URLs alongside the SCIM base URL (#9194)", async () => {
    render(<ScimProvisioningSection />);

    const endpoints = await screen.findByTestId("scim-discovery-endpoints");
    expect(endpoints.textContent).toContain("Discovery endpoints");
    expect(
      screen.getByTestId("scim-discovery-service-provider-config").textContent,
    ).toMatch(/\/scim\/v2\/ServiceProviderConfig$/);
    expect(screen.getByTestId("scim-discovery-resource-types").textContent).toMatch(
      /\/scim\/v2\/ResourceTypes$/,
    );
    expect(screen.getByTestId("scim-discovery-schemas").textContent).toMatch(
      /\/scim\/v2\/Schemas$/,
    );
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

  it("shows the generated token exactly once", async () => {
    render(<ScimProvisioningSection />);
    fireEvent.click(await screen.findByTestId("scim-generate-token"));

    const value = await screen.findByTestId("scim-fresh-token-value");
    expect((value as HTMLInputElement).value).toBe("fresh-plaintext-token");
    expect(api.generateScimToken).toHaveBeenCalledTimes(1);
  });

  it("revokes only after confirmation", async () => {
    render(<ScimProvisioningSection />);
    fireEvent.click(await screen.findByTestId("scim-revoke-token"));

    expect(api.revokeScimToken).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("scim-revoke-confirm"));

    await waitFor(() => expect(api.revokeScimToken).toHaveBeenCalledTimes(1));
  });

  it("passes expiry and overlap drafts to generate (#9239)", async () => {
    render(<ScimProvisioningSection />);
    fireEvent.change(await screen.findByTestId("scim-expires-in-days"), {
      target: { value: "30" },
    });
    fireEvent.change(screen.getByTestId("scim-overlap-minutes"), {
      target: { value: "60" },
    });
    fireEvent.click(screen.getByTestId("scim-generate-token"));

    await waitFor(() =>
      expect(api.generateScimToken).toHaveBeenCalledWith({
        expiresInDays: 30,
        overlapMinutes: 60,
      }),
    );
  });

  it("parses scientific-notation drafts as whole numbers, not truncated ints (#9239)", async () => {
    render(<ScimProvisioningSection />);
    fireEvent.change(await screen.findByTestId("scim-expires-in-days"), {
      target: { value: "1e2" },
    });
    fireEvent.change(screen.getByTestId("scim-overlap-minutes"), {
      target: { value: "6e1" },
    });
    fireEvent.click(screen.getByTestId("scim-generate-token"));

    await waitFor(() =>
      expect(api.generateScimToken).toHaveBeenCalledWith({
        expiresInDays: 100,
        overlapMinutes: 60,
      }),
    );
  });

  it("rejects fractional expiry drafts instead of silently omitting them (#9239)", async () => {
    render(<ScimProvisioningSection />);
    fireEvent.change(await screen.findByTestId("scim-expires-in-days"), {
      target: { value: "1.5" },
    });
    fireEvent.click(screen.getByTestId("scim-generate-token"));

    expect(await screen.findByTestId("scim-error")).toBeDefined();
    expect(api.generateScimToken).not.toHaveBeenCalled();
  });

  it("rejects out-of-range overlap drafts instead of silently omitting them (#9239)", async () => {
    render(<ScimProvisioningSection />);
    fireEvent.change(await screen.findByTestId("scim-overlap-minutes"), {
      target: { value: "-5" },
    });
    fireEvent.click(screen.getByTestId("scim-generate-token"));

    expect(await screen.findByTestId("scim-error")).toBeDefined();
    expect(api.generateScimToken).not.toHaveBeenCalled();
  });

  it("rejects incomplete native number entries flagged badInput (#9239)", async () => {
    render(<ScimProvisioningSection />);
    const expiry = await screen.findByTestId("scim-expires-in-days");
    const overlap = screen.getByTestId("scim-overlap-minutes");
    // A native number input reports value="" with validity.badInput for inputs like "1e" or "-".
    Object.defineProperty(expiry, "validity", {
      value: { badInput: true },
      configurable: true,
    });
    fireEvent.click(screen.getByTestId("scim-generate-token"));

    expect(await screen.findByTestId("scim-error")).toBeDefined();
    expect(api.generateScimToken).not.toHaveBeenCalled();

    // Correcting the expiry clears badInput; an incomplete overlap is still rejected.
    Object.defineProperty(expiry, "validity", {
      value: { badInput: false },
      configurable: true,
    });
    fireEvent.change(expiry, { target: { value: "30" } });
    Object.defineProperty(overlap, "validity", {
      value: { badInput: true },
      configurable: true,
    });
    fireEvent.click(screen.getByTestId("scim-generate-token"));

    expect(api.generateScimToken).not.toHaveBeenCalled();
  });

  it("hides the previous-token block once its deadline has passed (#9239)", async () => {
    const past = new Date(Date.now() - 60 * 1000).toISOString();
    vi.mocked(api.fetchScimAdminConfig).mockResolvedValue(
      sampleConfig({ previousTokenConfigured: true, previousTokenExpiresAt: past }),
    );

    render(<ScimProvisioningSection />);

    expect(await screen.findByTestId("scim-token-status")).toBeDefined();
    expect(screen.queryByTestId("scim-previous-token-valid-until")).toBeNull();
    expect(screen.queryByTestId("scim-revoke-previous-token")).toBeNull();
  });

  it("shows expiry timestamp and near-expiry warning (#9239)", async () => {
    const soon = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    vi.mocked(api.fetchScimAdminConfig).mockResolvedValue(
      sampleConfig({ tokenExpiresAt: soon }),
    );

    render(<ScimProvisioningSection />);

    expect(await screen.findByTestId("scim-token-expires")).toBeDefined();
    expect(screen.getByTestId("scim-token-expires").textContent).toContain(soon);
    expect(screen.getByTestId("scim-token-expiry-warning")).toBeDefined();
    expect(screen.queryByTestId("scim-token-expired")).toBeNull();
  });

  it("shows the expired state for a past expiry (#9239)", async () => {
    const past = new Date(Date.now() - 60 * 1000).toISOString();
    vi.mocked(api.fetchScimAdminConfig).mockResolvedValue(
      sampleConfig({ tokenExpiresAt: past }),
    );

    render(<ScimProvisioningSection />);

    expect(await screen.findByTestId("scim-token-expired")).toBeDefined();
    expect(screen.queryByTestId("scim-token-expiry-warning")).toBeNull();
  });

  it("shows overlap countdown and revokes previous only after confirmation (#9239)", async () => {
    const until = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    vi.mocked(api.fetchScimAdminConfig).mockResolvedValue(
      sampleConfig({ previousTokenConfigured: true, previousTokenExpiresAt: until }),
    );

    render(<ScimProvisioningSection />);

    const countdown = await screen.findByTestId("scim-previous-token-valid-until");
    expect(countdown.textContent).toContain(until);
    expect(countdown.textContent).toMatch(/minutes remaining/);

    fireEvent.click(screen.getByTestId("scim-revoke-previous-token"));
    expect(api.revokePreviousScimToken).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("scim-revoke-previous-confirm"));

    await waitFor(() => expect(api.revokePreviousScimToken).toHaveBeenCalledTimes(1));
    expect(api.revokeScimToken).not.toHaveBeenCalled();
  });
});
