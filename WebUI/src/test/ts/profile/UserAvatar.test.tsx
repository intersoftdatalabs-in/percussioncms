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
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { UserAvatar } from "../../../main/ts/profile/UserAvatar";

describe("UserAvatar", () => {
  it("renders accessible initials when no imageUrl is provided", () => {
    render(<UserAvatar displayName="Ada Lovelace" />);

    const avatar = screen.getByTestId("perc-user-avatar");
    expect(avatar.getAttribute("role")).toBe("img");
    expect(avatar.getAttribute("aria-label")).toBe("Avatar for Ada Lovelace");
    expect(avatar.getAttribute("data-avatar-mode")).toBe("initials");
    expect(screen.getByTestId("perc-user-avatar-initials").textContent).toBe("AL");
    expect(
      screen.getByTestId("perc-user-avatar-initials").getAttribute("aria-hidden"),
    ).toBe("true");
    expect(screen.queryByTestId("perc-user-avatar-img")).toBeNull();
    expect(avatar.getAttribute("style")).toContain("width: 32px");
  });

  it("uses the default display name and initials for blank names", () => {
    render(<UserAvatar displayName="   " />);

    const avatar = screen.getByTestId("perc-user-avatar");
    expect(avatar.getAttribute("aria-label")).toBe("Avatar for user");
    expect(screen.getByTestId("perc-user-avatar-initials").textContent).toBe("US");
  });

  it("renders a decorative image with custom size, className, and testId when imageUrl is set", () => {
    const url = "https://www.gravatar.com/avatar/abc123?s=48&d=404";
    render(
      <UserAvatar
        displayName="Grace Hopper"
        imageUrl={url}
        size={48}
        className="custom-chip"
        testId="header-avatar"
      />,
    );

    const avatar = screen.getByTestId("header-avatar");
    expect(avatar.className).toContain("custom-chip");
    expect(avatar.getAttribute("data-avatar-mode")).toBe("image");
    expect(avatar.getAttribute("style")).toContain("width: 48px");
    expect(avatar.getAttribute("style")).toContain("height: 48px");

    const img = screen.getByTestId("header-avatar-img") as HTMLImageElement;
    expect(img.getAttribute("src")).toBe(url);
    expect(img.getAttribute("alt")).toBe("");
    expect(img.getAttribute("width")).toBe("48");
    expect(img.getAttribute("height")).toBe("48");
    expect(img.getAttribute("decoding")).toBe("async");
    expect(img.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(screen.queryByTestId("header-avatar-initials")).toBeNull();
  });

  it("falls back to initials when the image fails to load and recovers on a new URL", async () => {
    const { rerender } = render(
      <UserAvatar
        displayName="Grace Hopper"
        imageUrl="https://www.gravatar.com/avatar/broken?s=32&d=404"
      />,
    );

    expect(screen.getByTestId("perc-user-avatar").getAttribute("data-avatar-mode")).toBe(
      "image",
    );
    fireEvent.error(screen.getByTestId("perc-user-avatar-img"));

    await waitFor(() => {
      expect(
        screen.getByTestId("perc-user-avatar").getAttribute("data-avatar-mode"),
      ).toBe("initials");
    });
    expect(screen.getByTestId("perc-user-avatar-initials").textContent).toBe("GH");
    expect(screen.queryByTestId("perc-user-avatar-img")).toBeNull();

    rerender(
      <UserAvatar
        displayName="Grace Hopper"
        imageUrl="https://www.gravatar.com/avatar/fresh?s=32&d=404"
      />,
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("perc-user-avatar").getAttribute("data-avatar-mode"),
      ).toBe("image");
    });
    expect(
      (screen.getByTestId("perc-user-avatar-img") as HTMLImageElement).getAttribute(
        "src",
      ),
    ).toBe("https://www.gravatar.com/avatar/fresh?s=32&d=404");

    rerender(<UserAvatar displayName="Grace Hopper" imageUrl={null} />);
    expect(
      screen.getByTestId("perc-user-avatar").getAttribute("data-avatar-mode"),
    ).toBe("initials");
  });

  it("clamps the initials font size to at least 10px for tiny avatars", () => {
    render(<UserAvatar displayName="Jane Doe" size={20} />);

    expect(screen.getByTestId("perc-user-avatar").getAttribute("style")).toContain(
      "font-size: 10px",
    );
  });
});
