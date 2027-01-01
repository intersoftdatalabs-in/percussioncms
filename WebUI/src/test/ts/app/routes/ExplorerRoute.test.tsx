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

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExplorerRoute } from "../../../../main/ts/app/routes/ExplorerRoute";

vi.mock("../../../../main/ts/registry", () => ({
  loadComponent: async (name: string) => {
    if (name !== "ContentExplorerShell") {
      throw new Error(`unexpected component: ${name}`);
    }
    return function StubExplorer({
      initialPath,
      urlSync,
    }: {
      initialPath?: string;
      urlSync?: {
        state: unknown;
        onChange: (state: unknown, mode: "push" | "replace") => void;
      };
    }): React.ReactElement {
      return (
        <div data-testid="content-explorer-shell" data-url-state={JSON.stringify(urlSync?.state ?? null)}>stub:{initialPath}<button data-testid="stub-push" onClick={() => urlSync?.onChange({ path: "/Sites/Demo", panels: ["recent"] }, "push")} /><button data-testid="stub-replace" onClick={() => urlSync?.onChange({ path: "/Sites/Demo", search: "home", panels: ["recent"] }, "replace")} /></div>
      );
    };
  },
}));

function RouterProbe(): React.ReactElement {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <div>
      <span data-testid="probe-search">{location.search}</span>
      <button data-testid="probe-back" onClick={() => navigate(-1)} />
      <button data-testid="probe-forward" onClick={() => navigate(1)} />
    </div>
  );
}

function renderRoute(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/explorer"
          element={
            <>
              <ExplorerRoute />
              <RouterProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ExplorerRoute (#3331 / #3332)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("replaces explorer-route-loading with the shell after lazy load", async () => {
    render(
      <MemoryRouter initialEntries={["/explorer"]}>
        <Routes>
          <Route path="/explorer" element={<ExplorerRoute />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("content-explorer-shell")).toBeTruthy();
    });
    expect(screen.queryByTestId("explorer-route-loading")).toBeNull();
  });

  it("renders the explorer shell without an outer BootstrapProvider", async () => {
    expect(() =>
      render(
        <MemoryRouter initialEntries={["/explorer?path=/Folders"]}>
          <Routes>
            <Route path="/explorer" element={<ExplorerRoute />} />
          </Routes>
        </MemoryRouter>,
      ),
    ).not.toThrow();
    await waitFor(() => {
      expect(screen.getByTestId("content-explorer-shell").textContent).toBe(
        "stub:/Folders",
      );
    });
  });

  it("parses the deep-link URL state and passes it to the shell (#9849)", async () => {
    renderRoute(
      "/explorer?path=%2FSites%2FDemo&view=View_All&search=home&panel=recent,search",
    );
    await waitFor(() => {
      expect(screen.getByTestId("content-explorer-shell")).toBeTruthy();
    });
    expect(screen.getByTestId("content-explorer-shell").textContent).toContain(
      "stub:/Sites/Demo",
    );
    expect(
      JSON.parse(
        screen.getByTestId("content-explorer-shell").getAttribute("data-url-state") ??
          "null",
      ),
    ).toEqual({
      path: "/Sites/Demo",
      view: "View_All",
      search: "home",
      panels: ["search", "recent"],
    });
  });

  it("pushes navigation changes and replaces search-typing changes (#9849)", async () => {
    renderRoute("/explorer?path=/Sites");
    await waitFor(() => {
      expect(screen.getByTestId("content-explorer-shell")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("stub-push"));
    await waitFor(() => {
      expect(screen.getByTestId("probe-search").textContent).toBe(
        "?path=%2FSites%2FDemo&panel=recent",
      );
    });

    fireEvent.click(screen.getByTestId("stub-replace"));
    await waitFor(() => {
      expect(screen.getByTestId("probe-search").textContent).toBe(
        "?path=%2FSites%2FDemo&search=home&panel=search%2Crecent",
      );
    });
    expect(
      JSON.parse(
        screen.getByTestId("content-explorer-shell").getAttribute("data-url-state") ??
          "null",
      ),
    ).toEqual({
      path: "/Sites/Demo",
      search: "home",
      panels: ["search", "recent"],
    });

    // Back pops to the initial entry: the replace above did not add a new
    // history entry between the push and the typing edit.
    fireEvent.click(screen.getByTestId("probe-back"));
    await waitFor(() => {
      expect(screen.getByTestId("probe-search").textContent).toBe(
        "?path=/Sites",
      );
    });
    expect(
      JSON.parse(
        screen.getByTestId("content-explorer-shell").getAttribute("data-url-state") ??
          "null",
      ),
    ).toEqual({ path: "/Sites", panels: [] });

    // Forward returns to the replaced state.
    fireEvent.click(screen.getByTestId("probe-forward"));
    await waitFor(() => {
      expect(screen.getByTestId("probe-search").textContent).toBe(
        "?path=%2FSites%2FDemo&search=home&panel=search%2Crecent",
      );
    });
  });

  it("keeps the mount-time tree root stable across folder navigation and Back/Forward (#9849 erlang-fix P1)", async () => {
    renderRoute("/explorer?path=/Sites");
    await waitFor(() => {
      expect(screen.getByTestId("content-explorer-shell").textContent).toBe("stub:/Sites");
    });

    // Folder navigation pushes a new ?path= — the URL state follows, but
    // the shell's tree root (initialPath) must stay at the mount-time
    // deep-link root, or ExplorerTree re-roots at the selected folder and
    // its ancestors/siblings vanish from the tree.
    fireEvent.click(screen.getByTestId("stub-push"));
    await waitFor(() => {
      expect(screen.getByTestId("probe-search").textContent).toBe(
        "?path=%2FSites%2FDemo&panel=recent",
      );
    });
    expect(screen.getByTestId("content-explorer-shell").textContent).toBe("stub:/Sites");
    expect(
      JSON.parse(
        screen.getByTestId("content-explorer-shell").getAttribute("data-url-state") ??
          "null",
      ),
    ).toMatchObject({ path: "/Sites/Demo" });

    fireEvent.click(screen.getByTestId("probe-back"));
    await waitFor(() => {
      expect(screen.getByTestId("probe-search").textContent).toBe(
        "?path=/Sites",
      );
    });
    expect(screen.getByTestId("content-explorer-shell").textContent).toBe("stub:/Sites");

    fireEvent.click(screen.getByTestId("probe-forward"));
    await waitFor(() => {
      expect(screen.getByTestId("probe-search").textContent).toBe(
        "?path=%2FSites%2FDemo&panel=recent",
      );
    });
    expect(screen.getByTestId("content-explorer-shell").textContent).toBe("stub:/Sites");
  });

  it("does not navigate when the change serializes to the current search (#9849)", async () => {
    renderRoute("/explorer?path=%2FSites%2FDemo&panel=recent");
    await waitFor(() => {
      expect(screen.getByTestId("content-explorer-shell")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("stub-push"));
    // Same serialized state — the route stays on the single history entry.
    await waitFor(() => {
      expect(screen.getByTestId("probe-search").textContent).toBe(
        "?path=%2FSites%2FDemo&panel=recent",
      );
    });
    expect(screen.getByTestId("content-explorer-shell").textContent).toContain(
      "stub:/Sites/Demo",
    );
  });
});
