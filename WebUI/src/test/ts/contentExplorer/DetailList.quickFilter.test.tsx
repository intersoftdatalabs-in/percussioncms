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
 * Detail-list in-folder quick filter (#8111 / parent #4530).
 *
 * <p>A name substring box filters the loaded page client-side; type and
 * category selects are sent as server {@code type}/{@code category} query
 * params so they filter the whole folder. The Clear control resets all
 * three restrictions and returns to page 1.</p>
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  DetailList,
  EMPTY_DETAIL_FILTER,
  applyDetailRowFilter,
  distinctDetailFilterValues,
  isDetailFilterActive,
} from "../../../main/ts/contentExplorer/DetailList";
import type { PSPathItem } from "../../../main/ts/api/contentExplorer/types";
import { renderA11yGate } from "./a11y";
import { mockFetch } from "./setup";

/**
 * Single wall-clock budget for every polling gate in this file (same
 * load-contention rationale as the sort spec).
 */
const FILTER_ROUND_TRIP_TIMEOUT = 15_000;

/**
 * Per-test wall-clock ceiling (same rationale as the sort spec).
 */
const FILTER_TEST_TIMEOUT = 30_000;

function item(
  id: string,
  name: string,
  type = "percPage",
  category = "page",
): PSPathItem {
  return {
    id,
    path: `/Sites/Demo/${name}`,
    name,
    type,
    category,
    accessLevel: "WRITE",
    leaf: true,
  } as PSPathItem;
}

const ROWS: PSPathItem[] = [
  item("a-1", "apple", "percPage", "page"),
  item("b-2", "Banana", "percPage", "page"),
  item("f-3", "Files", "percFileAsset", "asset"),
];

function filteredListingResponse(rows: PSPathItem[]): Response {
  return new Response(
    JSON.stringify({
      PagedItemList: {
        childrenInPage: rows,
        childrenCount: rows.length,
        startIndex: 0,
      },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

function rowOrder(): string[] {
  const rows = screen.getAllByTestId(/^detail-row-/, { exact: false });
  return rows.map((r) => r.getAttribute("data-item-name") ?? "");
}

describe("detail quick-filter helpers", () => {
  it("isDetailFilterActive is false only for the empty filter", () => {
    expect(isDetailFilterActive(EMPTY_DETAIL_FILTER)).toBe(false);
    expect(
      isDetailFilterActive({ ...EMPTY_DETAIL_FILTER, nameQuery: "  " }),
    ).toBe(false);
    expect(
      isDetailFilterActive({ ...EMPTY_DETAIL_FILTER, nameQuery: "app" }),
    ).toBe(true);
    expect(
      isDetailFilterActive({ ...EMPTY_DETAIL_FILTER, typeFilter: "percPage" }),
    ).toBe(true);
    expect(
      isDetailFilterActive({ ...EMPTY_DETAIL_FILTER, categoryFilter: "page" }),
    ).toBe(true);
  });

  it("applyDetailRowFilter passes rows through when inactive", () => {
    expect(applyDetailRowFilter(ROWS, EMPTY_DETAIL_FILTER)).toBe(ROWS);
  });

  it("applyDetailRowFilter matches name substrings case-insensitively", () => {
    const out = applyDetailRowFilter(ROWS, {
      ...EMPTY_DETAIL_FILTER,
      nameQuery: "AN",
    });
    expect(out.map((r) => r.name)).toEqual(["Banana"]);
    const trimmed = applyDetailRowFilter(ROWS, {
      ...EMPTY_DETAIL_FILTER,
      nameQuery: "  apple ",
    });
    expect(trimmed.map((r) => r.id)).toEqual(["a-1"]);
  });

  it("applyDetailRowFilter matches type and category exactly", () => {
    expect(
      applyDetailRowFilter(ROWS, {
        ...EMPTY_DETAIL_FILTER,
        typeFilter: "percPage",
      }).map((r) => r.id),
    ).toEqual(["a-1", "b-2"]);
    expect(
      applyDetailRowFilter(ROWS, {
        ...EMPTY_DETAIL_FILTER,
        categoryFilter: "asset",
      }).map((r) => r.id),
    ).toEqual(["f-3"]);
    // Combined restrictions intersect.
    expect(
      applyDetailRowFilter(ROWS, {
        nameQuery: "a",
        typeFilter: "percFileAsset",
        categoryFilter: "asset",
      }),
    ).toEqual([]);
  });

  it("distinctDetailFilterValues drops undefined fields without an 'undefined' option", () => {
    const sparse: PSPathItem[] = [
      { id: "u-1", path: "/Sites/Demo/NoType", name: "NoType", accessLevel: "WRITE", leaf: true } as PSPathItem,
      { id: "u-2", path: "/Sites/Demo/NoCategory", name: "NoCategory", type: "percPage", accessLevel: "WRITE", leaf: true } as PSPathItem,
    ];
    expect(distinctDetailFilterValues(sparse, "type")).toEqual(["percPage"]);
    expect(distinctDetailFilterValues(sparse, "category")).toEqual([]);
  });

  it("distinctDetailFilterValues dedups, drops blanks, and sorts", () => {
    expect(distinctDetailFilterValues(ROWS, "type")).toEqual([
      "percFileAsset",
      "percPage",
    ]);
    expect(distinctDetailFilterValues(ROWS, "category")).toEqual([
      "asset",
      "page",
    ]);
    const withBlanks = [...ROWS, item("x-9", "Blank", "", "")];
    expect(distinctDetailFilterValues(withBlanks, "type")).toEqual([
      "percFileAsset",
      "percPage",
    ]);
  });
});

describe("DetailList quick-filter rendering", () => {
  /**
   * URL-aware listing mock: honors server type/category params by
   * pre-filtering, like the paginated endpoint does.
   */
  function mockFilteredListing() {
    const calls: string[] = [];
    mockFetch(async (input: RequestInfo | URL) => {
      const url = String(
        typeof input === "string"
          ? input
          : input instanceof Request
            ? input.url
            : input,
      );
      calls.push(url);
      if (!url.includes("paginatedFolder")) {
        return filteredListingResponse(ROWS);
      }
      const params = new URLSearchParams(url.split("?")[1] ?? "");
      const type = params.get("type");
      const category = params.get("category");
      return filteredListingResponse(
        ROWS.filter(
          (r) =>
            (!type || r.type === type) &&
            (!category || r.category === category),
        ),
      );
    });
    return calls;
  }

  function listingCalls(calls: string[]): string[] {
    return calls.filter((u) => u.includes("paginatedFolder"));
  }

  it("name query narrows the loaded page with no new fetch", { timeout: FILTER_TEST_TIMEOUT }, async () => {
    const calls = mockFilteredListing();
    render(
      <DetailList
        folderPath="/Sites/Demo"
        selectedItemId={null}
        onSelectItem={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("detail-row-a-1")).toBeInTheDocument(), { timeout: FILTER_ROUND_TRIP_TIMEOUT });
    expect(listingCalls(calls).length).toBe(1);

    fireEvent.change(screen.getByTestId("detail-quick-filter"), {
      target: { value: "ban" },
    });
    await waitFor(() => expect(rowOrder()).toEqual(["Banana"]), {
      timeout: FILTER_ROUND_TRIP_TIMEOUT,
    });
    // Name filtering is client-side: still exactly one listing fetch.
    expect(listingCalls(calls).length).toBe(1);

    // Clearing the query restores the loaded page, still with no fetch.
    fireEvent.change(screen.getByTestId("detail-quick-filter"), {
      target: { value: "" },
    });
    await waitFor(
      () => expect(rowOrder()).toEqual(["apple", "Banana", "Files"]),
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );
    expect(listingCalls(calls).length).toBe(1);
  });

  it("a name query with no matches shows the filter-empty state", { timeout: FILTER_TEST_TIMEOUT }, async () => {
    mockFilteredListing();
    render(
      <DetailList
        folderPath="/Sites/Demo"
        selectedItemId={null}
        onSelectItem={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("detail-row-a-1")).toBeInTheDocument(), { timeout: FILTER_ROUND_TRIP_TIMEOUT });

    fireEvent.change(screen.getByTestId("detail-quick-filter"), {
      target: { value: "zzz-no-such-item" },
    });
    await waitFor(
      () => expect(screen.getByTestId("detail-filter-empty")).toBeInTheDocument(),
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );
  });

  it("type select sends the server type param and clear resets to page 1", { timeout: FILTER_TEST_TIMEOUT }, async () => {
    const calls = mockFilteredListing();
    render(
      <DetailList
        folderPath="/Sites/Demo"
        selectedItemId={null}
        onSelectItem={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("detail-row-f-3")).toBeInTheDocument(), { timeout: FILTER_ROUND_TRIP_TIMEOUT });

    fireEvent.change(screen.getByTestId("detail-filter-type"), {
      target: { value: "percPage" },
    });
    await waitFor(
      () => {
        const last = listingCalls(calls).at(-1) ?? "";
        expect(last).toContain("type=percPage");
      },
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );
    await waitFor(() => expect(rowOrder()).toEqual(["apple", "Banana"]), {
      timeout: FILTER_ROUND_TRIP_TIMEOUT,
    });

    fireEvent.click(screen.getByTestId("detail-filter-clear"));
    await waitFor(
      () => {
        const last = listingCalls(calls).at(-1) ?? "";
        expect(last).not.toContain("type=");
        expect(last).toContain("startIndex=0");
      },
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );
    await waitFor(
      () => expect(rowOrder()).toEqual(["apple", "Banana", "Files"]),
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );
  });

  it("category select sends the server category param", { timeout: FILTER_TEST_TIMEOUT }, async () => {
    const calls = mockFilteredListing();
    render(
      <DetailList
        folderPath="/Sites/Demo"
        selectedItemId={null}
        onSelectItem={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("detail-row-a-1")).toBeInTheDocument(), { timeout: FILTER_ROUND_TRIP_TIMEOUT });

    fireEvent.change(screen.getByTestId("detail-filter-category"), {
      target: { value: "asset" },
    });
    await waitFor(
      () => {
        const last = listingCalls(calls).at(-1) ?? "";
        expect(last).toContain("category=asset");
      },
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );
    await waitFor(() => expect(rowOrder()).toEqual(["Files"]), {
      timeout: FILTER_ROUND_TRIP_TIMEOUT,
    });
  });

  it("switching folders drops the previous sort and filter params", { timeout: FILTER_TEST_TIMEOUT }, async () => {
    const calls = mockFilteredListing();
    const { rerender } = render(
      <DetailList
        folderPath="/Sites/Demo"
        selectedItemId={null}
        onSelectItem={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("detail-row-a-1")).toBeInTheDocument(), { timeout: FILTER_ROUND_TRIP_TIMEOUT });

    // Activate a server sort and a server type filter on folder A.
    fireEvent.click(screen.getByTestId("detail-col-sort-name"));
    await waitFor(
      () => expect(screen.getByTestId("detail-col-header-name")).toHaveAttribute("aria-sort", "ascending"),
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.change(screen.getByTestId("detail-filter-type"), {
      target: { value: "percPage" },
    });
    await waitFor(
      () => expect(listingCalls(calls).at(-1) ?? "").toContain("type=percPage"),
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );
    const folderACalls = listingCalls(calls).length;

    // Switching folders must fetch folder B clean: no stale sortColumn,
    // sortOrder, type, or category params.
    rerender(
      <DetailList
        folderPath="/Sites/Other"
        selectedItemId={null}
        onSelectItem={() => undefined}
      />,
    );
    await waitFor(
      () => expect(listingCalls(calls).length).toBeGreaterThan(folderACalls),
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );
    const folderBCalls = listingCalls(calls).slice(folderACalls);
    expect(folderBCalls.length).toBeGreaterThanOrEqual(1);
    for (const url of folderBCalls) {
      expect(url).not.toContain("sortColumn=");
      expect(url).not.toContain("sortOrder=");
      expect(url).not.toContain("type=");
      expect(url).not.toContain("category=");
      expect(url).toContain("startIndex=0");
    }
    expect(screen.getByTestId("detail-col-header-name")).toHaveAttribute("aria-sort", "none");
  });

  it("switching folders still loads when only client-only state is active", { timeout: FILTER_TEST_TIMEOUT }, async () => {
    const calls = mockFilteredListing();
    const { rerender } = render(
      <DetailList
        folderPath="/Sites/Demo"
        selectedItemId={null}
        onSelectItem={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("detail-row-a-1")).toBeInTheDocument(), { timeout: FILTER_ROUND_TRIP_TIMEOUT });
    // Client-only path sort: no server key, no new fetch.
    fireEvent.click(screen.getByTestId("detail-col-sort-path"));
    await waitFor(
      () => expect(screen.getByTestId("detail-col-header-path")).toHaveAttribute("aria-sort", "ascending"),
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );
    // Client-only name query: no new fetch either.
    fireEvent.change(screen.getByTestId("detail-quick-filter"), {
      target: { value: "a" },
    });
    await waitFor(() => expect(rowOrder()).toEqual(["apple", "Banana"]), {
      timeout: FILTER_ROUND_TRIP_TIMEOUT,
    });
    const folderACalls = listingCalls(calls).length;
    expect(folderACalls).toBe(1);

    // The new folder must still load exactly once with clean params.
    rerender(
      <DetailList
        folderPath="/Sites/Other"
        selectedItemId={null}
        onSelectItem={() => undefined}
      />,
    );
    await waitFor(
      () => expect(listingCalls(calls).length).toBe(folderACalls + 1),
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );
    const last = listingCalls(calls).at(-1) ?? "";
    expect(last).not.toContain("sortColumn=");
    expect(last).toContain("startIndex=0");
  });

  it("sort, type filter, and clear each return to page 1 from page 2", { timeout: FILTER_TEST_TIMEOUT }, async () => {
    // Multi-page fixture: 120 rows over 3 pages of 50.
    const calls: string[] = [];
    mockFetch(async (input: RequestInfo | URL) => {
      const url = String(
        typeof input === "string"
          ? input
          : input instanceof Request
            ? input.url
            : input,
      );
      calls.push(url);
      if (!url.includes("paginatedFolder")) {
        return filteredListingResponse(ROWS);
      }
      return new Response(
        JSON.stringify({
          PagedItemList: {
            childrenInPage: ROWS,
            childrenCount: 120,
            startIndex: 0,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    render(
      <DetailList
        folderPath="/Sites/Demo"
        selectedItemId={null}
        onSelectItem={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("detail-row-a-1")).toBeInTheDocument(), { timeout: FILTER_ROUND_TRIP_TIMEOUT });

    // Advance to page 2 (startIndex=50).
    fireEvent.click(screen.getByTestId("detail-pager-next"));
    await waitFor(
      () => expect(listingCalls(calls).at(-1) ?? "").toContain("startIndex=50"),
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );

    // Server type filter resets to page 1 with the type param.
    fireEvent.change(screen.getByTestId("detail-filter-type"), {
      target: { value: "percPage" },
    });
    await waitFor(
      () => {
        const last = listingCalls(calls).at(-1) ?? "";
        expect(last).toContain("type=percPage");
        expect(last).toContain("startIndex=0");
      },
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );

    // Back to page 2: the next action must still return to page 1.
    fireEvent.click(screen.getByTestId("detail-pager-next"));
    await waitFor(
      () => expect(listingCalls(calls).at(-1) ?? "").toContain("startIndex=50"),
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );

    // Clear drops the filter params and returns to page 1.
    fireEvent.click(screen.getByTestId("detail-filter-clear"));
    await waitFor(
      () => {
        const last = listingCalls(calls).at(-1) ?? "";
        expect(last).not.toContain("type=");
        expect(last).toContain("startIndex=0");
      },
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );

    // Back to page 2 again for the sort reset proof.
    fireEvent.click(screen.getByTestId("detail-pager-next"));
    await waitFor(
      () => expect(listingCalls(calls).at(-1) ?? "").toContain("startIndex=50"),
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );

    // Server sort resets to page 1 with sort params.
    fireEvent.click(screen.getByTestId("detail-col-sort-name"));
    await waitFor(
      () => {
        const last = listingCalls(calls).at(-1) ?? "";
        expect(last).toContain("sortColumn=sys_title");
        expect(last).toContain("startIndex=0");
      },
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );
  });

  it("a server filter with no matches shows the filter-empty state with clear", { timeout: FILTER_TEST_TIMEOUT }, async () => {
    // Server mock with no percPage rows: selecting the type empties the
    // listing; clearing restores it.
    const calls: string[] = [];
    mockFetch(async (input: RequestInfo | URL) => {
      const url = String(
        typeof input === "string"
          ? input
          : input instanceof Request
            ? input.url
            : input,
      );
      calls.push(url);
      if (!url.includes("paginatedFolder")) {
        return filteredListingResponse(ROWS);
      }
      const params = new URLSearchParams(url.split("?")[1] ?? "");
      const rows = params.get("type") === "percPage" ? [] : ROWS;
      return filteredListingResponse(rows);
    });
    render(
      <DetailList
        folderPath="/Sites/Demo"
        selectedItemId={null}
        onSelectItem={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("detail-row-a-1")).toBeInTheDocument(), { timeout: FILTER_ROUND_TRIP_TIMEOUT });

    // The empty copy names the filter (not the folder) with a Clear action.
    fireEvent.change(screen.getByTestId("detail-filter-type"), {
      target: { value: "percPage" },
    });
    await waitFor(
      () => {
        expect(listingCalls(calls).at(-1) ?? "").toContain("type=percPage");
        expect(screen.getByTestId("detail-list-empty")).toHaveTextContent(
          "No items match the current filter",
        );
      },
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.getByTestId("detail-filter-clear-empty")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("detail-filter-clear-empty"));
    await waitFor(() => expect(screen.getByTestId("detail-row-a-1")).toBeInTheDocument(), {
      timeout: FILTER_ROUND_TRIP_TIMEOUT,
    });
    expect(listingCalls(calls).at(-1) ?? "").not.toContain("type=");
  });

  it("filter bar and both filter-empty states pass the accessibility gate", { timeout: FILTER_TEST_TIMEOUT }, async () => {
    // Server mock with no percPage rows for the server-empty state.
    mockFetch(async (input: RequestInfo | URL) => {
      const url = String(
        typeof input === "string"
          ? input
          : input instanceof Request
            ? input.url
            : input,
      );
      if (!url.includes("paginatedFolder")) {
        return filteredListingResponse(ROWS);
      }
      const params = new URLSearchParams(url.split("?")[1] ?? "");
      const rows = params.get("type") === "percPage" ? [] : ROWS;
      return filteredListingResponse(rows);
    });
    const { container } = render(
      <DetailList
        folderPath="/Sites/Demo"
        selectedItemId={null}
        onSelectItem={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("detail-quick-filter-bar")).toBeInTheDocument(), { timeout: FILTER_ROUND_TRIP_TIMEOUT });
    await renderA11yGate(container);

    // Client-side empty: name query matches nothing on the loaded page.
    fireEvent.change(screen.getByTestId("detail-quick-filter"), {
      target: { value: "zzz-no-such-item" },
    });
    await waitFor(
      () => expect(screen.getByTestId("detail-filter-empty")).toBeInTheDocument(),
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );
    await renderA11yGate(container);

    // Server-side empty: type filter the server has no rows for.
    fireEvent.change(screen.getByTestId("detail-quick-filter"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByTestId("detail-filter-type"), {
      target: { value: "percPage" },
    });
    await waitFor(
      () => expect(screen.getByTestId("detail-filter-clear-empty")).toBeInTheDocument(),
      { timeout: FILTER_ROUND_TRIP_TIMEOUT },
    );
    await renderA11yGate(container);
  });
});
