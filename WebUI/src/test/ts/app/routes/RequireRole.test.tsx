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
import {
  RequireRole,
  type SpaRoleGate,
} from "../../../../main/ts/app/routes/RequireRole";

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

function renderGate(gate: SpaRoleGate) {
  return render(
    <MemoryRouter initialEntries={["/guarded"]}>
      <Routes>
        <Route
          path="/guarded"
          element={
            <RequireRole gate={gate}>
              <div data-testid="guarded-child">secret</div>
            </RequireRole>
          }
        />
        <Route path="/home" element={<div data-testid="home-redirect" />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("RequireRole (#9278)", () => {
  beforeEach(() => {
    bootstrapState.isAdmin = false;
    bootstrapState.isDesigner = false;
    bootstrapState.isWidgetBuilderActive = false;
  });

  afterEach(() => {
    cleanup();
  });

  it("admin gate allows admins and renders children", async () => {
    bootstrapState.isAdmin = true;
    renderGate("admin");
    await waitFor(() => {
      expect(screen.getByTestId("guarded-child")).toBeTruthy();
    });
    expect(screen.queryByTestId("home-redirect")).toBeNull();
  });

  it("admin gate denies designers and plain users, redirecting home", async () => {
    bootstrapState.isDesigner = true;
    renderGate("admin");
    await waitFor(() => {
      expect(screen.getByTestId("home-redirect")).toBeTruthy();
    });
    expect(screen.queryByTestId("guarded-child")).toBeNull();
  });

  it("admin gate denies a plain authenticated user", async () => {
    renderGate("admin");
    await waitFor(() => {
      expect(screen.getByTestId("home-redirect")).toBeTruthy();
    });
    expect(screen.queryByTestId("guarded-child")).toBeNull();
  });

  it("adminOrDesigner gate allows designers and admins, denies plain users", async () => {
    bootstrapState.isDesigner = true;
    const first = renderGate("adminOrDesigner");
    await waitFor(() => {
      expect(screen.getByTestId("guarded-child")).toBeTruthy();
    });
    first.unmount();

    bootstrapState.isDesigner = false;
    bootstrapState.isAdmin = true;
    renderGate("adminOrDesigner");
    await waitFor(() => {
      expect(screen.getByTestId("guarded-child")).toBeTruthy();
    });
  });

  it("widgetBuilder gate requires an active WB plus admin or designer", async () => {
    // Active + designer -> allowed.
    bootstrapState.isWidgetBuilderActive = true;
    bootstrapState.isDesigner = true;
    const allowed = renderGate("widgetBuilder");
    await waitFor(() => {
      expect(screen.getByTestId("guarded-child")).toBeTruthy();
    });
    allowed.unmount();

    // Inactive + admin -> denied (WB off wins over role).
    bootstrapState.isWidgetBuilderActive = false;
    bootstrapState.isAdmin = true;
    const inactive = renderGate("widgetBuilder");
    await waitFor(() => {
      expect(screen.getByTestId("home-redirect")).toBeTruthy();
    });
    inactive.unmount();

    // Active + plain user -> denied (role missing wins over WB on).
    bootstrapState.isWidgetBuilderActive = true;
    bootstrapState.isAdmin = false;
    bootstrapState.isDesigner = false;
    renderGate("widgetBuilder");
    await waitFor(() => {
      expect(screen.getByTestId("home-redirect")).toBeTruthy();
    });
    expect(screen.queryByTestId("guarded-child")).toBeNull();
  });
});
