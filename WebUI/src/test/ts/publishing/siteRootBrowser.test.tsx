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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SiteRootBrowser } from "@/publishing/design/SiteRootBrowser";
import { fetchFolderChildren } from "@/api/home/homeApi";
import type { FolderChild } from "@/api/home/types";

vi.mock("@/api/home/homeApi", () => ({
  fetchFolderChildren: vi.fn(),
}));

const mockedFetch = vi.mocked(fetchFolderChildren);

const DEMO_CHILDREN: FolderChild[] = [
  { name: "Home", path: "//Sites/Demo/Home", folder: true },
  { name: "about.html", path: "//Sites/Demo/about.html", folder: false },
];

function mockByPath(map: Record<string, FolderChild[] | Error>): void {
  mockedFetch.mockImplementation(async (path: string) => {
    const entry = map[path];
    if (entry instanceof Error) {
      throw entry;
    }
    return entry ?? [];
  });
}

describe("SiteRootBrowser (#8952)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockByPath({ "//Sites/Demo": DEMO_CHILDREN });
  });

  it("renders the root path and lists folder children once loaded", async () => {
    render(<SiteRootBrowser rootPath="//Sites/Demo" />);
    expect(screen.getByTestId("site-root-browser")).toBeTruthy();
    expect(screen.getByText("//Sites/Demo")).toBeTruthy();
    expect(await screen.findByText(/Home/)).toBeTruthy();
    expect(screen.getByText(/about\.html/)).toBeTruthy();
    expect(mockedFetch).toHaveBeenCalledWith("//Sites/Demo");
    // Loaded non-empty folder: no empty-state text.
    expect(screen.queryByText("Empty folder or path not found.")).toBeNull();
  });

  it("navigates into a folder child, selects its path, and goes back Up", async () => {
    mockByPath({
      "//Sites/Demo": DEMO_CHILDREN,
      "//Sites/Demo/Home": [{ name: "Sub", folder: true }],
    });
    const onSelectPath = vi.fn();
    render(
      <SiteRootBrowser rootPath="//Sites/Demo" onSelectPath={onSelectPath} />,
    );
    fireEvent.click(await screen.findByText(/Home/));
    expect(onSelectPath).toHaveBeenCalledWith("//Sites/Demo/Home");
    expect(await screen.findByText(/Sub/)).toBeTruthy();
    expect(screen.getByText("//Sites/Demo/Home")).toBeTruthy();

    fireEvent.click(screen.getByText("Up"));
    // Back at the parent: Demo children reload.
    expect(await screen.findByText(/about\.html/)).toBeTruthy();
    expect(screen.getByText("//Sites/Demo")).toBeTruthy();
  });

  it("reports a file child via onSelectPath without navigating", async () => {
    const onSelectPath = vi.fn();
    render(
      <SiteRootBrowser rootPath="//Sites/Demo" onSelectPath={onSelectPath} />,
    );
    fireEvent.click(await screen.findByText(/about\.html/));
    expect(onSelectPath).toHaveBeenCalledWith("//Sites/Demo/about.html");
    // Path stayed put: no fetch for the file path.
    expect(mockedFetch).not.toHaveBeenCalledWith("//Sites/Demo/about.html");
    expect(screen.getByText("//Sites/Demo")).toBeTruthy();
  });

  it("builds the child path from the current path when the child has none", async () => {
    mockByPath({
      "//Sites/Demo": [{ name: "NoPathFolder", folder: true }],
      "//Sites/Demo/NoPathFolder": [],
    });
    const onSelectPath = vi.fn();
    render(
      <SiteRootBrowser rootPath="//Sites/Demo" onSelectPath={onSelectPath} />,
    );
    fireEvent.click(await screen.findByText(/NoPathFolder/));
    expect(onSelectPath).toHaveBeenCalledWith("//Sites/Demo/NoPathFolder");
    await waitFor(() =>
      expect(screen.getByText("//Sites/Demo/NoPathFolder")).toBeTruthy(),
    );
  });

  it("confirms the current path with Use this path only when a handler exists", async () => {
    const onSelectPath = vi.fn();
    const { rerender } = render(
      <SiteRootBrowser rootPath="//Sites/Demo" onSelectPath={onSelectPath} />,
    );
    fireEvent.click(screen.getByText("Use this path"));
    expect(onSelectPath).toHaveBeenCalledWith("//Sites/Demo");

    rerender(<SiteRootBrowser rootPath="//Sites/Demo" />);
    expect(screen.queryByText("Use this path")).toBeNull();
  });

  it("shows an alert and an empty list when the folder load fails", async () => {
    mockByPath({ "//Sites/Demo": new Error("boom") });
    render(<SiteRootBrowser rootPath="//Sites/Demo" />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBeTruthy();
    expect(screen.getByText("Empty folder or path not found.")).toBeTruthy();
  });

  it("shows the empty state for an empty folder and keeps Up at the root", async () => {
    mockByPath({ "/": [] });
    render(<SiteRootBrowser rootPath="" />);
    expect(
      await screen.findByText("Empty folder or path not found."),
    ).toBeTruthy();
    // Empty root path falls back to "/".
    expect(screen.getByText("/")).toBeTruthy();
    fireEvent.click(screen.getByText("Up"));
    expect(screen.getByText("/")).toBeTruthy();
  });

  it("reloads when rootPath changes", async () => {
    mockByPath({
      "//Sites/Demo": DEMO_CHILDREN,
      "//Sites/Other": [{ name: "OtherHome", path: "//Sites/Other/Home", folder: true }],
    });
    const { rerender } = render(<SiteRootBrowser rootPath="//Sites/Demo" />);
    expect(await screen.findByText(/about\.html/)).toBeTruthy();

    rerender(<SiteRootBrowser rootPath="//Sites/Other" />);
    expect(await screen.findByText(/OtherHome/)).toBeTruthy();
    expect(screen.getByText("//Sites/Other")).toBeTruthy();
    expect(mockedFetch).toHaveBeenCalledWith("//Sites/Other");
  });
});
