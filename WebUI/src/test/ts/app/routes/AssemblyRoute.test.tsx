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

import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssemblyRoute } from "../../../../main/ts/app/routes/AssemblyRoute";

vi.mock("../../../../main/ts/assembly/AssemblyHost", () => ({
  AssemblyHost: function StubAssemblyHost(): React.ReactElement {
    return <div data-testid="assembly-host-stub" />;
  },
}));

vi.mock("../../../../main/ts/assembly/AssemblyCompareHost", () => ({
  AssemblyCompareHost: function StubAssemblyCompareHost(): React.ReactElement {
    return <div data-testid="assembly-compare-host-stub" />;
  },
}));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/assembly" element={<AssemblyRoute />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("AssemblyRoute (#9278)", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the compare host for mode=compare (case/whitespace-insensitive)", () => {
    renderAt("/assembly?mode=%20COMPARE%20");
    expect(screen.getByTestId("assembly-compare-host-stub")).toBeTruthy();
    expect(screen.queryByTestId("assembly-host-stub")).toBeNull();
  });

  it("renders the edit host by default and for other modes", () => {
    const bare = renderAt("/assembly");
    expect(screen.getByTestId("assembly-host-stub")).toBeTruthy();
    bare.unmount();

    renderAt("/assembly?mode=edit");
    expect(screen.getByTestId("assembly-host-stub")).toBeTruthy();
    expect(screen.queryByTestId("assembly-compare-host-stub")).toBeNull();
  });
});
