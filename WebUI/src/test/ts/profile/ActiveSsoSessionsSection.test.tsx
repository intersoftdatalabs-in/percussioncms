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

import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ActiveSsoSessionsSection } from "../../../main/ts/profile/ActiveSsoSessionsSection";
import type { MySsoSessionSummary } from "../../../main/ts/api/auth/types";

function sampleSession(
  overrides: Partial<MySsoSessionSummary> = {},
): MySsoSessionSummary {
  return {
    protocol: "OIDC",
    providerId: "corp",
    registrationIdHashPrefix: "abcdef012345",
    createdAtEpochMs: Date.UTC(2026, 11, 31, 12, 0, 0),
    expiresAtEpochMs: null,
    ...overrides,
  };
}

describe("ActiveSsoSessionsSection (#9909)", () => {
  it("lists own active sessions metadata only (never hash or secrets)", async () => {
    render(
      <ActiveSsoSessionsSection
        loadSessions={async () => ({
          sessions: [
            sampleSession(),
            sampleSession({
              protocol: "SAML",
              providerId: "corp-saml",
              registrationIdHashPrefix: "9876543210ab",
            }),
          ],
          passkeyAvailable: true,
        })}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getAllByTestId("perc-profile-sso-session-item"),
      ).toHaveLength(2);
    });
    const items = screen.getAllByTestId("perc-profile-sso-session-item");
    expect(items[0].textContent).toContain("corp (OIDC)");
    expect(items[0].textContent).toMatch(/Issued/i);
    expect(items[1].textContent).toContain("corp-saml (SAML)");
    // Opaque hash prefixes never render in the profile UI.
    expect(screen.getByTestId("perc-profile-sso-sessions").textContent).not.toContain(
      "abcdef012345",
    );
    expect(screen.getByTestId("perc-profile-sso-sessions").textContent).not.toContain(
      "9876543210ab",
    );
  });

  it("shows the empty state when there are no active SSO sessions", async () => {
    render(
      <ActiveSsoSessionsSection
        loadSessions={async () => ({ sessions: [], passkeyAvailable: false })}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-profile-sso-sessions-empty"),
      ).toBeDefined();
    });
    expect(
      screen.getByTestId("perc-profile-sso-sessions-empty").textContent,
    ).toContain("No active SSO sessions");
    expect(
      screen.getByTestId("perc-profile-sso-sessions-revoke-all"),
    ).toBeDefined();
  });

  it("requires inline confirmation before signing out everywhere", async () => {
    const revokeAll = vi.fn().mockResolvedValue({
      success: true,
      message: "Signed out everywhere.",
    });
    render(
      <ActiveSsoSessionsSection
        loadSessions={async () => ({
          sessions: [sampleSession()],
          passkeyAvailable: false,
        })}
        revokeAll={revokeAll}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-profile-sso-sessions-revoke-all"),
      ).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("perc-profile-sso-sessions-revoke-all"));
    expect(revokeAll).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("perc-profile-sso-sessions-confirm-text").textContent,
    ).toMatch(/Sign out everywhere\?/);

    // Cancel keeps the session list and does not call the API.
    fireEvent.click(
      screen.getByTestId("perc-profile-sso-sessions-revoke-cancel"),
    );
    expect(revokeAll).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("perc-profile-sso-sessions-revoke-all"));
    fireEvent.click(
      screen.getByTestId("perc-profile-sso-sessions-revoke-all-confirm"),
    );
    await waitFor(() => {
      expect(revokeAll).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("perc-profile-sso-sessions-success").textContent,
      ).toMatch(/signed out everywhere/i);
    });
    // Local list clears instead of re-fetching after SESSION_VERSION bump.
    expect(
      screen.getByTestId("perc-profile-sso-sessions-empty"),
    ).toBeDefined();
  });

  it("prompts inline for step-up on HTTP 428 and retries the revocation", async () => {
    const revokeAll = vi
      .fn()
      .mockRejectedValueOnce({
        status: 428,
        statusText: "Precondition Required",
        body: { error: "STEP_UP_REQUIRED", message: "Step-up required" },
      })
      .mockResolvedValueOnce({ success: true, message: "Signed out." });
    const verifyStepUp = vi.fn().mockResolvedValue({
      verified: true,
      expiresAtEpochMs: 1795003600000,
      message: "Verified",
    });
    render(
      <ActiveSsoSessionsSection
        loadSessions={async () => ({
          sessions: [sampleSession()],
          passkeyAvailable: true,
        })}
        revokeAll={revokeAll}
        verifyStepUp={verifyStepUp}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-profile-sso-sessions-revoke-all"),
      ).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("perc-profile-sso-sessions-revoke-all"));
    fireEvent.click(
      screen.getByTestId("perc-profile-sso-sessions-revoke-all-confirm"),
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-profile-sso-sessions-stepup"),
      ).toBeDefined();
    });
    fireEvent.change(
      screen.getByTestId("perc-profile-sso-sessions-stepup-input"),
      { target: { value: "123456" } },
    );
    fireEvent.click(
      screen.getByTestId("perc-profile-sso-sessions-stepup-submit"),
    );

    await waitFor(() => {
      expect(verifyStepUp).toHaveBeenCalledWith("123456", false);
    });
    await waitFor(() => {
      expect(revokeAll).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("perc-profile-sso-sessions-success"),
      ).toBeDefined();
    });
  });

  it("revokes one session after inline confirmation and keeps sibling sessions (#9951)", async () => {
    const revokeSession = vi.fn().mockResolvedValue({
      success: true,
      message: "SSO session revoked.",
    });
    const revokeAll = vi.fn();
    render(
      <ActiveSsoSessionsSection
        loadSessions={async () => ({
          sessions: [
            sampleSession({ registrationIdHashPrefix: "abcdef012345" }),
            sampleSession({
              protocol: "SAML",
              providerId: "corp-saml",
              registrationIdHashPrefix: "9876543210ab",
            }),
          ],
          passkeyAvailable: false,
        })}
        revokeSession={revokeSession}
        revokeAll={revokeAll}
      />,
    );

    await waitFor(() => {
      expect(screen.getAllByTestId("perc-profile-sso-session-item")).toHaveLength(2);
    });
    // First click only arms the inline confirmation for that row.
    fireEvent.click(screen.getByTestId("perc-profile-sso-session-revoke-0"));
    expect(revokeSession).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("perc-profile-sso-session-confirm-text-0").textContent,
    ).toMatch(/Other sessions stay signed in/i);

    // Cancel leaves the list and calls nothing.
    fireEvent.click(screen.getByTestId("perc-profile-sso-session-revoke-cancel-0"));
    expect(revokeSession).not.toHaveBeenCalled();
    expect(screen.getAllByTestId("perc-profile-sso-session-item")).toHaveLength(2);

    fireEvent.click(screen.getByTestId("perc-profile-sso-session-revoke-0"));
    fireEvent.click(screen.getByTestId("perc-profile-sso-session-revoke-confirm-0"));
    await waitFor(() => {
      expect(revokeSession).toHaveBeenCalledWith("abcdef012345");
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("perc-profile-sso-sessions-success").textContent,
      ).toMatch(/SSO session revoked/i);
    });
    // Only the revoked row is dropped; the sibling session stays rendered.
    const remaining = screen.getAllByTestId("perc-profile-sso-session-item");
    expect(remaining).toHaveLength(1);
    expect(remaining[0].textContent).toContain("corp-saml (SAML)");
    expect(revokeAll).not.toHaveBeenCalled();
  });

  it("prompts inline step-up for single-session revoke on HTTP 428 and retries (#9951)", async () => {
    const revokeSession = vi
      .fn()
      .mockRejectedValueOnce({
        status: 428,
        statusText: "Precondition Required",
        body: { error: "STEP_UP_REQUIRED", message: "Step-up required" },
      })
      .mockResolvedValueOnce({ success: true, message: "SSO session revoked." });
    const verifyStepUp = vi.fn().mockResolvedValue({
      verified: true,
      expiresAtEpochMs: 1795003600000,
      message: "Verified",
    });
    render(
      <ActiveSsoSessionsSection
        loadSessions={async () => ({
          sessions: [
            sampleSession({ registrationIdHashPrefix: "abcdef012345" }),
            sampleSession({
              protocol: "SAML",
              providerId: "corp-saml",
              registrationIdHashPrefix: "9876543210ab",
            }),
          ],
          passkeyAvailable: true,
        })}
        revokeSession={revokeSession}
        verifyStepUp={verifyStepUp}
      />,
    );

    await waitFor(() => {
      expect(screen.getAllByTestId("perc-profile-sso-session-item")).toHaveLength(2);
    });
    fireEvent.click(screen.getByTestId("perc-profile-sso-session-revoke-0"));
    fireEvent.click(screen.getByTestId("perc-profile-sso-session-revoke-confirm-0"));

    await waitFor(() => {
      expect(screen.getByTestId("perc-profile-sso-sessions-stepup")).toBeDefined();
    });
    fireEvent.change(
      screen.getByTestId("perc-profile-sso-sessions-stepup-input"),
      { target: { value: "123456" } },
    );
    fireEvent.click(screen.getByTestId("perc-profile-sso-sessions-stepup-submit"));
    await waitFor(() => {
      expect(verifyStepUp).toHaveBeenCalledWith("123456", false);
    });
    await waitFor(() => {
      expect(revokeSession).toHaveBeenCalledTimes(2);
    });
    expect(revokeSession).toHaveBeenLastCalledWith("abcdef012345");
    await waitFor(() => {
      expect(screen.getAllByTestId("perc-profile-sso-session-item")).toHaveLength(1);
    });
  });

  it("shows a load error with retry when listing fails", async () => {
    let calls = 0;
    render(
      <ActiveSsoSessionsSection
        loadSessions={async () => {
          calls += 1;
          if (calls === 1) {
            throw new Error("boom");
          }
          return { sessions: [], passkeyAvailable: false };
        }}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-profile-sso-sessions-load-error"),
      ).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("perc-profile-sso-sessions-retry"));
    await waitFor(() => {
      expect(
        screen.getByTestId("perc-profile-sso-sessions-empty"),
      ).toBeDefined();
    });
  });
});
