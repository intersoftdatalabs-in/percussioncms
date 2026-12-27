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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeveloperRoute } from "../../../../main/ts/app/routes/DeveloperRoute";

const bootstrapState = {
  isAdmin: true,
  isDesigner: false,
  isWidgetBuilderActive: false,
  userName: "Admin",
  locale: "en-us",
  entry: "developer",
  allowExternalAvatarFetch: true,
};

vi.mock("../../../../main/ts/app/bootstrap/BootstrapContext", () => ({
  useSpaBootstrap: () => bootstrapState,
}));

vi.mock("../../../../main/ts/registry", () => ({
  loadComponent: async (name: string) => {
    if (name !== "DeveloperShell") {
      throw new Error(`unexpected component: ${name}`);
    }
    return function StubDeveloperShell(props: {
      embedded?: boolean;
      initialSection?: string;
      initialObjectId?: string;
    }): React.ReactElement {
      return (
        <div
          data-testid="developer-shell-stub"
          data-embedded={String(props.embedded)}
          data-initial-section={props.initialSection ?? ""}
          data-initial-object-id={props.initialObjectId ?? ""}
        />
      );
    };
  },
}));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/developer" element={<DeveloperRoute />} />
        <Route path="/developer/:section" element={<DeveloperRoute />} />
        <Route path="/home" element={<div data-testid="home-redirect" />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("DeveloperRoute (#9278)", () => {
  beforeEach(() => {
    bootstrapState.isAdmin = true;
    bootstrapState.isDesigner = false;
  });

  afterEach(() => {
    cleanup();
  });

  it("mounts the developer shell embedded with section and a valid object token", async () => {
    renderAt("/developer/templates?object=perc.page");
    await waitFor(() => {
      expect(screen.getByTestId("developer-shell-stub")).toBeTruthy();
    });
    const shell = screen.getByTestId("developer-shell-stub");
    expect(shell.getAttribute("data-embedded")).toBe("true");
    expect(shell.getAttribute("data-initial-section")).toBe("templates");
    expect(shell.getAttribute("data-initial-object-id")).toBe("perc.page");
  });

  it("drops traversal and slash-bearing object tokens instead of echoing them", async () => {
    for (const path of [
      "/developer/templates?object=..",
      "/developer/templates?object=%2E%2E%2Fetc",
      "/developer/templates?object=a%2Fb",
    ]) {
      const view = renderAt(path);
      await waitFor(() => {
        expect(screen.getByTestId("developer-shell-stub")).toBeTruthy();
      });
      expect(
        screen.getByTestId("developer-shell-stub").getAttribute("data-initial-object-id"),
      ).toBe("");
      view.unmount();
    }
  });

  it("redirects plain users home (admin-or-designer gate)", async () => {
    bootstrapState.isAdmin = false;
    renderAt("/developer/templates");
    await waitFor(() => {
      expect(screen.getByTestId("home-redirect")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-shell-stub")).toBeNull();
  });
});
