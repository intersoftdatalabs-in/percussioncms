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

import { describe, expect, it } from "vitest";
import {
  favoriteContentItemForRow,
  favoriteIdOf,
  favoritePathItemForRow,
  favoriteRowsFromItems,
  isBookmarkableExplorerRow,
} from "../../../main/ts/contentExplorer/contentExplorerFavorites";
import type { PSPathItem } from "../../../main/ts/api/contentExplorer/types";

function row(overrides: Partial<PSPathItem>): PSPathItem {
  return {
    name: "Page",
    path: "/Sites/Demo/Page",
    type: "percPage",
    ...overrides,
  };
}

describe("contentExplorerFavorites helpers (#9824)", () => {
  it("trims bookmark ids from strings, rows, and contentId aliases", () => {
    expect(favoriteIdOf("  guid-1 ")).toBe("guid-1");
    expect(favoriteIdOf({ id: " guid-2 " } as PSPathItem)).toBe("guid-2");
    expect(favoriteIdOf({ contentId: "guid-3" })).toBe("guid-3");
    expect(favoriteIdOf(null)).toBe("");
    expect(favoriteIdOf({})).toBe("");
  });

  it("marks non-folder rows with an id as bookmarkable", () => {
    expect(isBookmarkableExplorerRow(row({ id: "16777215-101-551" }))).toBe(
      true,
    );
    expect(isBookmarkableExplorerRow(row({ id: "  " }))).toBe(false);
    expect(isBookmarkableExplorerRow(row({ id: undefined }))).toBe(false);
    expect(isBookmarkableExplorerRow(null)).toBe(false);
  });

  it("never marks unreadable rows as bookmarkable (#9834)", () => {
    // Wire token outside the typed union; canRead rejects anything that is
    // not ADMIN/WRITE/READ/VIEW (blank stays readable).
    const unreadable = "NONE" as PSPathItem["accessLevel"];
    expect(
      isBookmarkableExplorerRow(row({ id: "16777215-101-551", accessLevel: unreadable })),
    ).toBe(false);
    expect(
      isBookmarkableExplorerRow(row({ id: "551", accessLevel: unreadable })),
    ).toBe(false);
    expect(
      isBookmarkableExplorerRow(row({ id: "16777215-101-551", accessLevel: "READ" })),
    ).toBe(true);
  });

  it("never marks folders or sites as bookmarkable", () => {
    expect(
      isBookmarkableExplorerRow(
        row({ id: "16777215-101-703", type: "Folder", category: "folder" }),
      ),
    ).toBe(false);
    expect(
      isBookmarkableExplorerRow(row({ id: "16777215-101-704", type: "FSFolder" })),
    ).toBe(false);
    expect(
      isBookmarkableExplorerRow(row({ id: "16777215-101-705", type: "site" })),
    ).toBe(false);
  });

  it("projects mycontent rows to favorites rows: folders and duplicates dropped", () => {
    const rows = favoriteRowsFromItems([
      { id: "g1", name: "Home", path: "/Sites/Demo/Home", type: "percPage" },
      { id: "g2", name: "Folder", path: "/Sites/Demo", type: "folder" },
      { id: "g3", name: "Site", path: "/Sites/Demo", type: "site" },
      { id: "g1", name: "Home duplicate", path: "/Sites/Demo/Home" },
      { name: "No id" },
      { id: "g4", title: "Title only", path: "/Sites/Demo/Title" },
    ]);
    expect(rows).toEqual([
      {
        id: "g1",
        name: "Home",
        title: undefined,
        path: "/Sites/Demo/Home",
        type: "percPage",
      },
      {
        id: "g4",
        name: "Title only",
        title: "Title only",
        path: "/Sites/Demo/Title",
        type: undefined,
      },
    ]);
  });

  it("dedupes numeric and GUID forms of one favorite (#9834)", () => {
    const rows = favoriteRowsFromItems([
      { id: "16777215-101-551", name: "Home", path: "/Sites/Demo/Home" },
      { id: "551", name: "Home (numeric)", path: "/Sites/Demo/Home" },
      { id: "552", name: "About", path: "/Sites/Demo/About" },
      { id: "16777215-101-552", name: "About (GUID)", path: "/Sites/Demo/About" },
    ]);
    expect(rows.map((r) => r.id)).toEqual(["16777215-101-551", "552"]);
    expect(rows.map((r) => r.name)).toEqual(["Home", "About"]);
  });

  it("handles null/undefined item lists", () => {
    expect(favoriteRowsFromItems(null)).toEqual([]);
    expect(favoriteRowsFromItems(undefined)).toEqual([]);
  });

  it("round-trips an Explorer row through the hook shape and back", () => {
    const item = row({ id: " 16777215-101-551 ", name: "Home", title: "Home" });
    const contentItem = favoriteContentItemForRow(item);
    expect(contentItem).toMatchObject({
      id: "16777215-101-551",
      name: "Home",
      path: "/Sites/Demo/Page",
      type: "percPage",
      folder: false,
    });
    const pathItem = favoritePathItemForRow({
      id: "16777215-101-551",
      name: "Home",
      path: "/Sites/Demo/Page",
      type: "percPage",
    });
    expect(pathItem).toMatchObject({
      id: "16777215-101-551",
      name: "Home",
      path: "/Sites/Demo/Page",
      type: "percPage",
      leaf: true,
    });
  });
});
