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
import { WidgetBuilderRoute } from "../../../../main/ts/app/routes/WidgetBuilderRoute";

const bootstrapState = {
  isAdmin: false,
  isDesigner: false,
  isWidgetBuilderActive: false,
  userName: "User",
  locale: "en-us",
  entry: "widget-builder",
  allowExternalAvatarFetch: true,
};

vi.mock("../../../../main/ts/app/bootstrap/BootstrapContext", () => ({
  useSpaBootstrap: () => bootstrapState,
}));

vi.mock("../../../../main/ts/registry", () => ({
  loadComponent: async (name: string) => {
    if (name !== "WidgetBuilderApp") {
      throw new Error(`unexpected component: ${name}`);
    }
    return function StubWidgetBuilderApp(props: {
      embedded?: boolean;
    }): React.ReactElement {
      return (
        <div
          data-testid="widget-builder-stub"
          data-embedded={String(props.embedded)}
        />
      );
    };
  },
}));

function renderRoute() {
  return render(
    <MemoryRouter initialEntries={["/widget-builder"]}>
      <Routes>
        <Route path="/widget-builder" element={<WidgetBuilderRoute />} />
        <Route path="/home" element={<div data-testid="home-redirect" />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("WidgetBuilderRoute (#9278)", () => {
  beforeEach(() => {
    bootstrapState.isAdmin = false;
    bootstrapState.isDesigner = false;
    bootstrapState.isWidgetBuilderActive = false;
  });

  afterEach(() => {
    cleanup();
  });

  it("mounts the widget builder embedded when active for a designer", async () => {
    bootstrapState.isWidgetBuilderActive = true;
    bootstrapState.isDesigner = true;
    renderRoute();
    await waitFor(() => {
      expect(screen.getByTestId("widget-builder-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("widget-builder-stub").getAttribute("data-embedded")).toBe(
      "true",
    );
  });

  it("redirects home when widget builder is inactive even for admins", async () => {
    bootstrapState.isAdmin = true;
    renderRoute();
    await waitFor(() => {
      expect(screen.getByTestId("home-redirect")).toBeTruthy();
    });
    expect(screen.queryByTestId("widget-builder-stub")).toBeNull();
  });

  it("redirects home for plain users even when widget builder is active", async () => {
    bootstrapState.isWidgetBuilderActive = true;
    renderRoute();
    await waitFor(() => {
      expect(screen.getByTestId("home-redirect")).toBeTruthy();
    });
    expect(screen.queryByTestId("widget-builder-stub")).toBeNull();
  });
});
