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

/**
 * Explorer URL deep-link contract (#9849, parent #4530).
 */
import { describe, expect, it } from "vitest";
import {
  EXPLORER_PANELS,
  EXPLORER_SEARCH_MAX_LENGTH,
  isSearchOnlyExplorerUrlChange,
  normalizeExplorerPanels,
  normalizeExplorerSearchQuery,
  normalizeExplorerUrlState,
  normalizeExplorerViewKey,
  parseExplorerUrlState,
  serializeExplorerUrlState,
} from "../../../main/ts/contentExplorer/explorerUrlState";

describe("parseExplorerUrlState", () => {
  it("returns empty panels for a blank search", () => {
    expect(parseExplorerUrlState("")).toEqual({ panels: [] });
    expect(parseExplorerUrlState("?")).toEqual({ panels: [] });
    expect(parseExplorerUrlState(undefined)).toEqual({ panels: [] });
  });

  it("parses path, view, search, and panels", () => {
    const state = parseExplorerUrlState(
      "?path=%2FSites%2FDemo&view=View_All&search=home&panel=recent,search",
    );
    expect(state).toEqual({
      path: "/Sites/Demo",
      view: "View_All",
      search: "home",
      panels: ["search", "recent"],
    });
  });

  it("drops invalid and hostile values instead of echoing them", () => {
    const state = parseExplorerUrlState(
      "?path=%2FSites%2F..%2Fetc&view=bad%2Fview&search=bad%00text&panel=bogus,SEARCH,search",
    );
    expect(state.path).toBeUndefined();
    expect(state.view).toBeUndefined();
    expect(state.search).toBeUndefined();
    // Unknown panel ids dropped, valid lowercase id deduped.
    expect(state.panels).toEqual(["search"]);
  });

  it("rejects explorer paths outside the deep-link charset", () => {
    expect(parseExplorerUrlState("?path=%2FSites%2Fhas%20space").path).toBeUndefined();
    expect(parseExplorerUrlState("?path=http%3A%2F%2Fevil").path).toBeUndefined();
    expect(parseExplorerUrlState("?path=Sites%2FNoLeadingSlash").path).toBeUndefined();
  });

  it("opens the search panel for a search-only deep link", () => {
    const state = parseExplorerUrlState("?search=%20home%20");
    expect(state.search).toBe("home");
    expect(state.panels).toEqual(["search"]);
  });

  it("orders and dedupes panels canonically", () => {
    const state = parseExplorerUrlState(
      "?panel=lifecycle,recent,CLIPBOARD,recent,favorites,search",
    );
    expect(state.panels).toEqual([
      "search",
      "clipboard",
      "favorites",
      "recent",
      "lifecycle",
    ]);
  });
});

describe("serializeExplorerUrlState", () => {
  it("writes canonical parameter order and omits the root path", () => {
    expect(
      serializeExplorerUrlState({
        path: "/",
        view: "View_All",
        search: "home",
        panels: ["recent", "search"],
      }),
    ).toBe("view=View_All&search=home&panel=search%2Crecent");
    expect(
      serializeExplorerUrlState({ path: "/Sites/Demo", panels: [] }),
    ).toBe("path=%2FSites%2FDemo");
  });

  it("normalizes whitespace, invalid values, and panel duplicates", () => {
    expect(
      serializeExplorerUrlState({
        path: "/Sites/has space",
        view: "bad/view",
        search: "   ",
        panels: ["recent", "recent", "nope" as never],
      }),
    ).toBe("panel=recent");
  });

  it("implies the search panel when a query is present", () => {
    expect(
      serializeExplorerUrlState({ search: "home", panels: [] }),
    ).toBe("search=home&panel=search");
  });

  it("round-trips parse → serialize → parse idempotently", () => {
    const raw =
      "?path=%2FSites%2FDemo&view=Inbox&search=home%20page&panel=clipboard,recent&bogus=1";
    const once = serializeExplorerUrlState(parseExplorerUrlState(raw));
    const twice = serializeExplorerUrlState(
      parseExplorerUrlState(`?${once}`),
    );
    expect(twice).toBe(once);
    expect(normalizeExplorerUrlState({ path: "/Sites/Demo", panels: [] })).toEqual({
      path: "/Sites/Demo",
      panels: [],
    });
  });
});

describe("value normalizers", () => {
  it("accepts catalog view keys and rejects traversal / separators", () => {
    expect(normalizeExplorerViewKey(" View_All ")).toBe("View_All");
    expect(normalizeExplorerViewKey("16777215-101-703")).toBe("16777215-101-703");
    expect(normalizeExplorerViewKey("..")).toBeUndefined();
    expect(normalizeExplorerViewKey("a/b")).toBeUndefined();
    expect(normalizeExplorerViewKey("a".repeat(129))).toBeUndefined();
    expect(normalizeExplorerViewKey("   ")).toBeUndefined();
  });

  it("bounds and trims the search query, rejecting NUL", () => {
    expect(normalizeExplorerSearchQuery("  home  ")).toBe("home");
    expect(normalizeExplorerSearchQuery("   ")).toBeUndefined();
    expect(normalizeExplorerSearchQuery("a\u0000b")).toBeUndefined();
    expect(normalizeExplorerSearchQuery("x".repeat(EXPLORER_SEARCH_MAX_LENGTH))).toBe(
      "x".repeat(EXPLORER_SEARCH_MAX_LENGTH),
    );
    expect(
      normalizeExplorerSearchQuery("x".repeat(EXPLORER_SEARCH_MAX_LENGTH + 1)),
    ).toBeUndefined();
  });

  it("covers every allowlisted panel id", () => {
    expect(normalizeExplorerPanels(EXPLORER_PANELS.join(","))).toEqual([
      ...EXPLORER_PANELS,
    ]);
  });
});

describe("isSearchOnlyExplorerUrlChange", () => {
  it("is true only when search is the single difference", () => {
    expect(
      isSearchOnlyExplorerUrlChange(
        "path=%2FSites&panel=search",
        "path=%2FSites&search=home&panel=search",
      ),
    ).toBe(true);
    expect(
      isSearchOnlyExplorerUrlChange(
        "path=%2FSites&search=home&panel=search",
        "path=%2FSites%2FDemo&search=home&panel=search",
      ),
    ).toBe(false);
    expect(
      isSearchOnlyExplorerUrlChange(
        "path=%2FSites&panel=search",
        "path=%2FSites&panel=search",
      ),
    ).toBe(false);
  });
});
