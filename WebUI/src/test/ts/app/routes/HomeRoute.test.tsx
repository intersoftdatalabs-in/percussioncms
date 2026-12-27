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

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeRoute } from "../../../../main/ts/app/routes/HomeRoute";
import type { HomeSection } from "../../../../main/ts/home/deepLinkMap";

const bootstrapState = {
  isAdmin: false,
  isDesigner: false,
  isWidgetBuilderActive: false,
  userName: "User",
  locale: "en-us",
  entry: "home",
  allowExternalAvatarFetch: true,
};

vi.mock("../../../../main/ts/app/bootstrap/BootstrapContext", () => ({
  useSpaBootstrap: () => bootstrapState,
}));

vi.mock("../../../../main/ts/registry", () => ({
  loadComponent: async (name: string) => {
    if (name !== "HomeShell") {
      throw new Error(`unexpected component: ${name}`);
    }
    return function StubHomeShell(props: {
      embedded?: boolean;
      initialSection?: string;
      isAdmin?: boolean;
      onSectionChange?: (next: HomeSection) => void;
    }): React.ReactElement {
      return (
        <div
          data-testid="home-shell-stub"
          data-embedded={String(props.embedded)}
          data-initial-section={props.initialSection ?? ""}
          data-is-admin={String(props.isAdmin)}
        >
          <button
            type="button"
            data-testid="home-stub-to-library"
            onClick={() => props.onSectionChange?.("library")}
          >
            library
          </button>
          <button
            type="button"
            data-testid="home-stub-to-recent"
            onClick={() => props.onSectionChange?.("recent")}
          >
            recent
          </button>
        </div>
      );
    };
  },
}));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/home" element={<HomeRoute />} />
        <Route path="/home/:section" element={<HomeRoute />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("HomeRoute (#9278)", () => {
  beforeEach(() => {
    bootstrapState.isAdmin = false;
  });

  afterEach(() => {
    cleanup();
  });

  it("mounts the home shell embedded with the section param and bootstrap isAdmin", async () => {
    bootstrapState.isAdmin = true;
    renderAt("/home/library");
    await waitFor(() => {
      expect(screen.getByTestId("home-shell-stub")).toBeTruthy();
    });
    const shell = screen.getByTestId("home-shell-stub");
    expect(shell.getAttribute("data-embedded")).toBe("true");
    expect(shell.getAttribute("data-initial-section")).toBe("library");
    expect(shell.getAttribute("data-is-admin")).toBe("true");
  });

  it("passes isAdmin=false for plain users", async () => {
    renderAt("/home");
    await waitFor(() => {
      expect(screen.getByTestId("home-shell-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("home-shell-stub").getAttribute("data-is-admin")).toBe(
      "false",
    );
  });

  it("section changes navigate to /home/<section>, with recent collapsing to /home", async () => {
    render(
      <MemoryRouter initialEntries={["/home"]}>
        <Routes>
          <Route path="/home" element={<HomeRoute />} />
          <Route path="/home/:section" element={<HomeRoute />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("home-shell-stub")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("home-stub-to-library"));
    await waitFor(() => {
      expect(
        screen.getByTestId("home-shell-stub").getAttribute("data-initial-section"),
      ).toBe("library");
    });

    fireEvent.click(screen.getByTestId("home-stub-to-recent"));
    await waitFor(() => {
      expect(
        screen.getByTestId("home-shell-stub").getAttribute("data-initial-section"),
      ).toBe("");
    });
  });
});
