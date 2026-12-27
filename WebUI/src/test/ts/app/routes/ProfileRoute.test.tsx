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

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProfileRoute } from "../../../../main/ts/app/routes/ProfileRoute";

vi.mock("../../../../main/ts/profile/ProfileShell", () => ({
  ProfileShell: function StubProfileShell(props: {
    embedded?: boolean;
  }): React.ReactElement {
    return (
      <div
        data-testid="profile-shell-stub"
        data-embedded={String(props.embedded)}
      />
    );
  },
}));

describe("ProfileRoute (#9278)", () => {
  afterEach(() => {
    cleanup();
  });

  it("lazy-mounts the profile shell embedded for any authenticated user (no role gate)", async () => {
    render(
      <MemoryRouter initialEntries={["/profile"]}>
        <Routes>
          <Route path="/profile" element={<ProfileRoute />} />
          <Route path="/home" element={<div data-testid="home-redirect" />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("profile-shell-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("profile-shell-stub").getAttribute("data-embedded")).toBe(
      "true",
    );
    expect(screen.queryByTestId("home-redirect")).toBeNull();
    expect(screen.queryByTestId("route-profile-loading")).toBeNull();
  });
});
