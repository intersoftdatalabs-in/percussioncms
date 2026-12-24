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
import { fireEvent, render, screen } from "@testing-library/react";
import { EmailVerificationStatusBanner } from "../../../main/ts/profile/EmailVerificationStatus";
import type { ProfileEmailStatus } from "../../../main/ts/api/auth";

function makeStatus(
  overrides: Partial<ProfileEmailStatus> = {},
): ProfileEmailStatus {
  return {
    userName: "alice",
    email: "alice@example.com",
    emailVerified: false,
    emailVerifiedAt: null,
    pendingEmail: "",
    emailEditable: true,
    emailRequired: true,
    providerType: "INTERNAL",
    ...overrides,
  };
}

describe("EmailVerificationStatusBanner", () => {
  it("renders nothing when status is null", () => {
    const { container } = render(
      <EmailVerificationStatusBanner
        status={null}
        emailEditable={true}
        isResending={false}
        onResend={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("shows the verified badge and no resend control when verified with no pending email", () => {
    render(
      <EmailVerificationStatusBanner
        status={makeStatus({ emailVerified: true, emailVerifiedAt: "2026-01-02T03:04:05Z" })}
        emailEditable={true}
        isResending={false}
        onResend={vi.fn()}
      />,
    );

    expect(screen.getByTestId("perc-profile-email-verified-badge").textContent).toBe(
      "Verified",
    );
    expect(screen.queryByTestId("perc-profile-email-unverified-badge")).toBeNull();
    expect(screen.queryByTestId("perc-profile-email-resend")).toBeNull();
    expect(screen.queryByTestId("perc-profile-email-pending")).toBeNull();
  });

  it("shows the unverified badge and triggers resend when clicked", () => {
    const onResend = vi.fn();
    render(
      <EmailVerificationStatusBanner
        status={makeStatus()}
        emailEditable={true}
        isResending={false}
        onResend={onResend}
      />,
    );

    expect(screen.getByTestId("perc-profile-email-unverified-badge").textContent).toBe(
      "Unverified",
    );
    const resend = screen.getByTestId("perc-profile-email-resend");
    expect(resend.textContent).toBe("Resend verification email");
    fireEvent.click(resend);
    expect(onResend).toHaveBeenCalledTimes(1);
  });

  it("disables the resend button and shows sending copy while isResending is true", () => {
    const onResend = vi.fn();
    render(
      <EmailVerificationStatusBanner
        status={makeStatus()}
        emailEditable={true}
        isResending={true}
        onResend={onResend}
      />,
    );

    const resend = screen.getByTestId(
      "perc-profile-email-resend",
    ) as HTMLButtonElement;
    expect(resend.disabled).toBe(true);
    expect(resend.textContent).toBe("Sending verification…");
    fireEvent.click(resend);
    expect(onResend).not.toHaveBeenCalled();
  });

  it("shows the pending email notice with trimmed address and offers resend even when verified", () => {
    const onResend = vi.fn();
    render(
      <EmailVerificationStatusBanner
        status={makeStatus({
          emailVerified: true,
          pendingEmail: "  new-address@example.com  ",
        })}
        emailEditable={true}
        isResending={false}
        onResend={onResend}
      />,
    );

    expect(screen.getByTestId("perc-profile-email-verified-badge")).toBeDefined();
    expect(screen.getByTestId("perc-profile-email-pending").textContent).toBe(
      "Verification pending for new-address@example.com. Your current email stays active until confirmed.",
    );
    fireEvent.click(screen.getByTestId("perc-profile-email-resend"));
    expect(onResend).toHaveBeenCalledTimes(1);
  });

  it("hides resend for non-editable directory accounts while keeping the badge", () => {
    render(
      <EmailVerificationStatusBanner
        status={makeStatus({ providerType: "DIRECTORY", emailEditable: false })}
        emailEditable={false}
        isResending={false}
        onResend={vi.fn()}
      />,
    );

    expect(screen.getByTestId("perc-profile-email-unverified-badge")).toBeDefined();
    expect(screen.queryByTestId("perc-profile-email-resend")).toBeNull();
  });

  it("hides resend when neither email nor pendingEmail has a non-blank address", () => {
    render(
      <EmailVerificationStatusBanner
        status={makeStatus({ email: "   ", pendingEmail: "   " })}
        emailEditable={true}
        isResending={false}
        onResend={vi.fn()}
      />,
    );

    expect(screen.queryByTestId("perc-profile-email-resend")).toBeNull();
    expect(screen.queryByTestId("perc-profile-email-pending")).toBeNull();
  });
});
