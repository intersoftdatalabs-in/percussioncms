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
import { WorkflowRoute } from "../../../../main/ts/app/routes/WorkflowRoute";

const bootstrapState = {
  isAdmin: true,
  isDesigner: false,
  isWidgetBuilderActive: false,
  userName: "Admin",
  locale: "en-us",
  entry: "workflow",
  allowExternalAvatarFetch: true,
};

vi.mock("../../../../main/ts/app/bootstrap/BootstrapContext", () => ({
  useSpaBootstrap: () => bootstrapState,
}));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/workflow" element={<WorkflowRoute />} />
        <Route path="/workflow/:tab" element={<WorkflowRoute />} />
        <Route path="/admin" element={<div data-testid="admin-index" />} />
        <Route
          path="/admin/:tab"
          element={<div data-testid="admin-tab-landing" />}
        />
        <Route path="/home" element={<div data-testid="home-redirect" />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("WorkflowRoute (#9278)", () => {
  beforeEach(() => {
    bootstrapState.isAdmin = true;
    bootstrapState.isDesigner = false;
  });

  afterEach(() => {
    cleanup();
  });

  it("redirects a known tab into the unified admin shell", async () => {
    renderAt("/workflow/roles");
    await waitFor(() => {
      expect(screen.getByTestId("admin-tab-landing")).toBeTruthy();
    });
  });

  it("defaults missing and unknown tabs to /admin/workflow", async () => {
    const missing = renderAt("/workflow");
    await waitFor(() => {
      expect(screen.getByTestId("admin-tab-landing")).toBeTruthy();
    });
    missing.unmount();

    renderAt("/workflow/not-a-tab");
    await waitFor(() => {
      expect(screen.getByTestId("admin-tab-landing")).toBeTruthy();
    });
  });

  it("gate denies non-admins to home instead of the admin shell", async () => {
    bootstrapState.isAdmin = false;
    bootstrapState.isDesigner = true;
    renderAt("/workflow/roles");
    await waitFor(() => {
      expect(screen.getByTestId("home-redirect")).toBeTruthy();
    });
    expect(screen.queryByTestId("admin-tab-landing")).toBeNull();
  });
});
