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

function mockByPath(map: Record<string, FolderChild[] | Error>): void {
  mockedFetch.mockImplementation(async (path: string) => {
    const entry = map[path];
    if (entry instanceof Error) {
      throw entry;
    }
    return entry ?? [];
  });
}

/**
 * Direct edge branches of SiteRootBrowser (#9199) beyond
 * siteRootBrowser.test.tsx: trailing-slash Up navigation, capitalised
 * folder type, pathless file children, and the loading row.
 */
describe("SiteRootBrowser navigation edges (#9199)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("strips trailing slashes when going Up from a folder path", async () => {
    mockByPath({
      "//Sites/Demo/": [{ name: "Home", path: "//Sites/Demo/Home", folder: true }],
      "//Sites": [{ name: "Demo", path: "//Sites/Demo", folder: true }],
    });
    render(<SiteRootBrowser rootPath="//Sites/Demo/" />);
    expect(await screen.findByText(/Home/)).toBeTruthy();
    fireEvent.click(screen.getByText("Up"));
    // Trailing slash is trimmed first, so Up lands on the parent folder.
    expect(await screen.findByText(/Demo/)).toBeTruthy();
    expect(screen.getByText("//Sites")).toBeTruthy();
    expect(mockedFetch).toHaveBeenCalledWith("//Sites");
  });

  it("navigates into a child whose type is the capitalised 'Folder'", async () => {
    mockByPath({
      "//Sites/Demo": [{ name: "Caps", type: "Folder" }],
      "//Sites/Demo/Caps": [{ name: "inner.html", type: "file" }],
    });
    const onSelectPath = vi.fn();
    render(
      <SiteRootBrowser rootPath="//Sites/Demo" onSelectPath={onSelectPath} />,
    );
    fireEvent.click(await screen.findByText(/Caps/));
    expect(onSelectPath).toHaveBeenCalledWith("//Sites/Demo/Caps");
    expect(await screen.findByText(/inner\.html/)).toBeTruthy();
  });

  it("builds a pathless file child's path without navigating into it", async () => {
    mockByPath({
      "//Sites/Demo": [{ name: "loose.html" }],
    });
    const onSelectPath = vi.fn();
    render(
      <SiteRootBrowser rootPath="//Sites/Demo" onSelectPath={onSelectPath} />,
    );
    fireEvent.click(await screen.findByText(/loose\.html/));
    expect(onSelectPath).toHaveBeenCalledWith("//Sites/Demo/loose.html");
    expect(mockedFetch).not.toHaveBeenCalledWith("//Sites/Demo/loose.html");
    expect(screen.getByText("//Sites/Demo")).toBeTruthy();
  });

  it("shows the loading row while the folder fetch is pending", async () => {
    let resolveFetch: (children: FolderChild[]) => void = () => undefined;
    mockedFetch.mockImplementation(
      () =>
        new Promise<FolderChild[]>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    render(<SiteRootBrowser rootPath="//Sites/Demo" />);
    expect(screen.getByText(/Loading/i)).toBeTruthy();
    resolveFetch([]);
    await waitFor(() =>
      expect(screen.queryByText(/Loading/i)).toBeNull(),
    );
    expect(
      screen.getByText("Empty folder or path not found."),
    ).toBeTruthy();
  });

  it("keeps Up pinned at the root path", async () => {
    mockByPath({ "/": [{ name: "Sites", path: "/Sites", folder: true }] });
    render(<SiteRootBrowser rootPath="/" />);
    expect(await screen.findByText(/Sites/)).toBeTruthy();
    fireEvent.click(screen.getByText("Up"));
    expect(screen.getByText("/")).toBeTruthy();
    await waitFor(() => expect(mockedFetch).toHaveBeenCalledWith("/"));
  });
});
