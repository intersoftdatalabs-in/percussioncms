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
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SsoLinkedAccountsSection } from "../../../main/ts/profile/SsoLinkedAccountsSection";

describe("SsoLinkedAccountsSection (#8981)", () => {
  it("lists own links and offers linking for unlinked providers only", async () => {
    const unlinkLink = vi.fn().mockResolvedValue(undefined);
    render(
      <SsoLinkedAccountsSection
        loadLinks={async () => [
          {
            providerId: "corp",
            providerType: "OIDC",
            subject: "sub-123",
            linkedAtEpochMs: Date.UTC(2026, 11, 24),
          },
        ]}
        unlinkLink={unlinkLink}
        loadProviders={async () => [
          { id: "corp", displayName: "Corp OIDC" },
          { id: "corp-saml", displayName: "Corp SAML", type: "SAML" },
        ]}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-sso-link-row-corp")).toBeDefined();
    });
    expect(screen.getByTestId("perc-profile-sso-link-row-corp").textContent).toContain(
      "sub-123",
    );
    // Already-linked provider gets no second Link action; the SAML one does,
    // pointing at the authenticated-session linking handshake with its protocol path.
    expect(screen.queryByTestId("perc-profile-sso-link-corp")).toBeNull();
    const linkHref =
      screen.getByTestId("perc-profile-sso-link-corp-saml").getAttribute("href") ?? "";
    expect(linkHref).toContain("/auth/saml/corp-saml/login?");
    expect(linkHref).toContain("perc_sso_link=1");
  });

  it("requires inline confirmation before unlinking", async () => {
    const unlinkLink = vi.fn().mockResolvedValue(undefined);
    let links = [
      { providerId: "corp", providerType: "OIDC" as const, subject: "sub-123" },
    ];
    render(
      <SsoLinkedAccountsSection
        loadLinks={async () => links}
        unlinkLink={async (providerId, subject) => {
          await unlinkLink(providerId, subject);
          links = [];
        }}
        loadProviders={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-sso-unlink-corp")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("perc-profile-sso-unlink-corp"));
    expect(unlinkLink).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("perc-profile-sso-unlink-corp"));
    await waitFor(() => {
      expect(unlinkLink).toHaveBeenCalledWith("corp", "sub-123");
    });
    await waitFor(() => {
      expect(screen.queryByTestId("perc-profile-sso-link-row-corp")).toBeNull();
    });
  });

  it("shows a load error with retry when listing fails", async () => {
    render(
      <SsoLinkedAccountsSection
        loadLinks={async () => {
          throw new Error("boom");
        }}
        loadProviders={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-sso-links-load-error")).toBeDefined();
    });
    expect(screen.getByTestId("perc-profile-sso-links-retry")).toBeDefined();
  });

  it("shows the empty state when nothing is linked", async () => {
    render(
      <SsoLinkedAccountsSection
        loadLinks={async () => []}
        loadProviders={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-sso-links")).toBeDefined();
      expect(screen.queryByTestId("perc-profile-sso-links-load-error")).toBeNull();
    });
    expect(screen.getByTestId("perc-profile-sso-links").textContent).toContain(
      "No identity provider is linked",
    );
  });
});
