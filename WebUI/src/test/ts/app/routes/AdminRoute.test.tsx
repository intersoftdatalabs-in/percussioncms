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
import { AdminRoute } from "../../../../main/ts/app/routes/AdminRoute";

const bootstrapState = {
  isAdmin: true,
  isDesigner: false,
  isWidgetBuilderActive: false,
  userName: "Admin",
  locale: "en-us",
  entry: "admin",
  allowExternalAvatarFetch: true,
};

vi.mock("../../../../main/ts/app/bootstrap/BootstrapContext", () => ({
  useSpaBootstrap: () => bootstrapState,
}));

vi.mock("../../../../main/ts/registry", () => ({
  loadComponent: async (name: string) => {
    if (name !== "AdminShell") {
      throw new Error(`unexpected component: ${name}`);
    }
    return function StubAdminShell(props: {
      embedded?: boolean;
      initialTab?: string;
      initialTool?: string;
    }): React.ReactElement {
      return (
        <div
          data-testid="admin-shell-stub"
          data-embedded={String(props.embedded)}
          data-initial-tab={props.initialTab ?? ""}
          data-initial-tool={props.initialTool ?? ""}
        />
      );
    };
  },
}));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin" element={<AdminRoute />} />
        <Route path="/admin/:tab" element={<AdminRoute />} />
        <Route path="/home" element={<div data-testid="home-redirect" />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("AdminRoute (#9278)", () => {
  beforeEach(() => {
    bootstrapState.isAdmin = true;
    bootstrapState.isDesigner = false;
  });

  afterEach(() => {
    cleanup();
  });

  it("mounts the admin shell embedded with the path tab for admins", async () => {
    renderAt("/admin/users");
    await waitFor(() => {
      expect(screen.getByTestId("admin-shell-stub")).toBeTruthy();
    });
    const shell = screen.getByTestId("admin-shell-stub");
    expect(shell.getAttribute("data-embedded")).toBe("true");
    expect(shell.getAttribute("data-initial-tab")).toBe("users");
    expect(shell.getAttribute("data-initial-tool")).toBe("");
  });

  it("passes a validated ?tool= only on the tools tab (aliases canonicalized)", async () => {
    renderAt("/admin/tools?tool=serverconsole");
    await waitFor(() => {
      expect(screen.getByTestId("admin-shell-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("admin-shell-stub").getAttribute("data-initial-tool")).toBe(
      "server-console",
    );
  });

  it("drops unknown ?tool= values and ignores ?tool= on non-tools tabs", async () => {
    renderAt("/admin/tools?tool=constructor");
    await waitFor(() => {
      expect(screen.getByTestId("admin-shell-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("admin-shell-stub").getAttribute("data-initial-tool")).toBe(
      "",
    );
  });

  it("redirects non-admins home, even designers", async () => {
    bootstrapState.isAdmin = false;
    bootstrapState.isDesigner = true;
    renderAt("/admin/tools?tool=doctor");
    await waitFor(() => {
      expect(screen.getByTestId("home-redirect")).toBeTruthy();
    });
    expect(screen.queryByTestId("admin-shell-stub")).toBeNull();
  });

  it("allows designers to open the Configuration Catalog tab read-only (#9653)", async () => {
    bootstrapState.isAdmin = false;
    bootstrapState.isDesigner = true;
    renderAt("/admin/configuration");
    await waitFor(() => {
      expect(screen.getByTestId("admin-shell-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("admin-shell-stub").getAttribute("data-initial-tab")).toBe(
      "configuration",
    );
    expect(screen.queryByTestId("home-redirect")).toBeNull();
  });

  it("redirects designers home from the bare /admin landing", async () => {
    bootstrapState.isAdmin = false;
    bootstrapState.isDesigner = true;
    renderAt("/admin");
    await waitFor(() => {
      expect(screen.getByTestId("home-redirect")).toBeTruthy();
    });
    expect(screen.queryByTestId("admin-shell-stub")).toBeNull();
  });
});
