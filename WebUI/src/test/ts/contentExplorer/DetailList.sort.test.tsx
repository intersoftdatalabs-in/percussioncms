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

/**
 * Detail-list column sorting (#5759 / parent #4530, #8111).
 *
 * <p>Columns with a server display-property key re-query the folder
 * with {@code sortColumn}/{@code sortOrder} from page 1
 * ({@link detailSortColumnForServer}); columns without a key
 * ({@code path}, {@code category}) keep the #5759 client-side page
 * re-sort with no new REST. Sorting reorders rows only — selection and
 * checkbox state follow the row identity.</p>
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  DetailList,
  compareDetailRows,
  detailSortColumnForServer,
  nextDetailSort,
  sortDetailRows,
} from "../../../main/ts/contentExplorer/DetailList";
import type { PSPathItem } from "../../../main/ts/api/contentExplorer/types";
import { mockFetch } from "./setup";

/**
 * Single wall-clock budget for every polling gate in this file (#7226).
 * Each round trip here is purely microtask-driven (mocked promises
 * resolve, then setState, then render) with no real timers involved,
 * so the gates are deterministic in outcome; the budget is strictly a
 * backstop for loaded-worker scheduling lag. Every {@code findBy} and
 * {@code waitFor} uses it explicitly: the 1s/5s testing-library
 * defaults are the most-tripped cliffs when hundreds of suite files
 * share the worker host (same rationale as {@code RETRY_ROUND_TRIP_TIMEOUT}
 * in #7122 and the #7147 bin-lifecycle slice).
 */
const SORT_ROUND_TRIP_TIMEOUT = 15_000;

/**
 * Per-test wall-clock ceiling (#7226, same load-contention rationale as
 * the #7207/#7147 slices). The backstop gates above plus the axe gate can
 * jointly exceed the 20s global default when the worker host is
 * saturated. The primary gates stay progress-based (a single bounded
 * backstop per distinct state); this ceiling is strictly a
 * last-resort backstop.
 */
const SORT_TEST_TIMEOUT = 30_000;

function item(id: string, name: string, type = "percPage"): PSPathItem {
  return {
    id,
    path: `/Sites/Demo/${name}`,
    name,
    type,
    category: "page",
    accessLevel: "WRITE",
    leaf: true,
  } as PSPathItem;
}

const UNSORTED: PSPathItem[] = [
  item("c-3", "Cherry"),
  item("a-1", "apple"),
  item("b-2", "Banana"),
  item("p-10", "Page10"),
  item("p-2", "Page2"),
];

function listingResponse(rows: PSPathItem[]): Response {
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

describe("detail-list sort helpers", () => {
  it("nextDetailSort starts a new column ascending and toggles the active one", () => {
    expect(nextDetailSort(null, "name")).toEqual({ column: "name", direction: "asc" });
    expect(nextDetailSort({ column: "name", direction: "asc" }, "name")).toEqual({
      column: "name",
      direction: "desc",
    });
    expect(nextDetailSort({ column: "name", direction: "desc" }, "name")).toEqual({
      column: "name",
      direction: "asc",
    });
    expect(nextDetailSort({ column: "name", direction: "desc" }, "type")).toEqual({
      column: "type",
      direction: "asc",
    });
  });

  it("compareDetailRows is case-insensitive and numeric-aware", () => {
    expect(compareDetailRows(item("a", "apple"), item("b", "Banana"), "name")).toBeLessThan(0);
    expect(compareDetailRows(item("b", "Banana"), item("a", "apple"), "name")).toBeGreaterThan(0);
    expect(compareDetailRows(item("x", "Page2"), item("y", "Page10"), "name")).toBeLessThan(0);
    expect(compareDetailRows(item("x", "Same"), item("y", "Same"), "name")).toBe(0);
  });

  it("sortDetailRows keeps server order for a null sort", () => {
    const out = sortDetailRows(UNSORTED, null);
    expect(out.map((r) => r.id)).toEqual(UNSORTED.map((r) => r.id));
  });

  it("sortDetailRows sorts ascending and descending by name", () => {
    const asc = sortDetailRows(UNSORTED, { column: "name", direction: "asc" });
    expect(asc.map((r) => r.name)).toEqual(["apple", "Banana", "Cherry", "Page2", "Page10"]);
    const desc = sortDetailRows(UNSORTED, { column: "name", direction: "desc" });
    expect(desc.map((r) => r.name)).toEqual(["Page10", "Page2", "Cherry", "Banana", "apple"]);
  });

  it("sortDetailRows is stable for equal keys", () => {
    const rows = [item("1", "Same"), item("2", "Same"), item("3", "Same")];
    const out = sortDetailRows(rows, { column: "name", direction: "desc" });
    expect(out.map((r) => r.id)).toEqual(["1", "2", "3"]);
  });
});

describe("detailSortColumnForServer", () => {
  it("maps sortable columns to display-property keys, unmapped to null", () => {
    expect(detailSortColumnForServer("name")).toBe("sys_title");
    expect(detailSortColumnForServer("title")).toBe("sys_title");
    expect(detailSortColumnForServer("type")).toBe("sys_contenttypename");
    expect(detailSortColumnForServer("modified")).toBe(
      "sys_contentlastmodifieddate",
    );
    expect(detailSortColumnForServer("workflow")).toBe("sys_workflow");
    expect(detailSortColumnForServer("path")).toBeNull();
    expect(detailSortColumnForServer("category")).toBeNull();
  });
});

describe("DetailList column sort rendering", () => {
  /**
   * URL-aware listing mock: the "server" honors sortColumn/sortOrder by
   * returning the rows pre-sorted, like the paginated endpoint does.
   */
  function mockServerSortedListing() {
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
        return listingResponse(UNSORTED);
      }
      const query = url.split("?")[1] ?? "";
      const params = new URLSearchParams(query);
      let rows = [...UNSORTED];
      if (params.get("sortColumn") === "sys_title") {
        rows = sortDetailRows(rows, {
          column: "name",
          direction: params.get("sortOrder") === "desc" ? "desc" : "asc",
        });
      }
      return listingResponse(rows);
    });
    return calls;
  }

  it("name header triggers a server-sorted fetch and resets to page 1", { timeout: SORT_TEST_TIMEOUT }, async () => {
    const calls = mockServerSortedListing();
    render(
      <DetailList
        folderPath="/Sites/Demo"
        selectedItemId={null}
        onSelectItem={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("detail-row-c-3")).toBeInTheDocument(), { timeout: SORT_ROUND_TRIP_TIMEOUT });
    // Server order first.
    expect(rowOrder()).toEqual(["Cherry", "apple", "Banana", "Page10", "Page2"]);
    expect(screen.getByTestId("detail-col-header-name")).toHaveAttribute("aria-sort", "none");
    const initialFetches = calls.filter((u) => u.includes("paginatedFolder")).length;
    expect(initialFetches).toBe(1);

    fireEvent.click(screen.getByTestId("detail-col-sort-name"));
    await waitFor(() =>
      expect(screen.getByTestId("detail-col-header-name")).toHaveAttribute(
        "aria-sort",
        "ascending",
      ),
      { timeout: SORT_ROUND_TRIP_TIMEOUT },
    );
    // The second listing fetch carries the server sort params from page 1.
    const listingCalls = calls.filter((u) => u.includes("paginatedFolder"));
    expect(listingCalls.length).toBe(2);
    expect(listingCalls[1]).toContain("sortColumn=sys_title");
    expect(listingCalls[1]).toContain("sortOrder=asc");
    expect(listingCalls[1]).toContain("startIndex=0");
    // Whole-folder server order, not the loaded-page order.
    expect(rowOrder()).toEqual(["apple", "Banana", "Cherry", "Page2", "Page10"]);

    fireEvent.click(screen.getByTestId("detail-col-sort-name"));
    await waitFor(() =>
      expect(screen.getByTestId("detail-col-header-name")).toHaveAttribute(
        "aria-sort",
        "descending",
      ),
      { timeout: SORT_ROUND_TRIP_TIMEOUT },
    );
    const afterToggle = calls.filter((u) => u.includes("paginatedFolder"));
    expect(afterToggle.length).toBe(3);
    expect(afterToggle[2]).toContain("sortOrder=desc");
    expect(afterToggle[2]).toContain("startIndex=0");
    expect(rowOrder()).toEqual(["Page10", "Page2", "Cherry", "Banana", "apple"]);
  });

  it("keeps the selected row selected across a re-sort", { timeout: SORT_TEST_TIMEOUT }, async () => {
    mockServerSortedListing();
    const { rerender } = render(
      <DetailList
        folderPath="/Sites/Demo"
        selectedItemId={null}
        onSelectItem={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("detail-row-a-1")).toBeInTheDocument(), { timeout: SORT_ROUND_TRIP_TIMEOUT });
    fireEvent.click(screen.getByTestId("detail-row-a-1"));
    rerender(
      <DetailList
        folderPath="/Sites/Demo"
        selectedItemId="a-1"
        onSelectItem={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("detail-col-sort-name"));
    await waitFor(() =>
      expect(screen.getByTestId("detail-col-header-name")).toHaveAttribute(
        "aria-sort",
        "ascending",
      ),
      { timeout: SORT_ROUND_TRIP_TIMEOUT },
    );
    const row = screen.getByTestId("detail-row-a-1");
    expect(row).toHaveAttribute("data-selected", "true");
    expect(rowOrder()[0]).toBe("apple");
  });

  it("path sort stays client-side with no extra fetch", { timeout: SORT_TEST_TIMEOUT }, async () => {
    const calls = mockServerSortedListing();
    render(
      <DetailList
        folderPath="/Sites/Demo"
        selectedItemId={null}
        onSelectItem={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("detail-row-c-3")).toBeInTheDocument(), { timeout: SORT_ROUND_TRIP_TIMEOUT });
    expect(calls.filter((u) => u.includes("paginatedFolder")).length).toBe(1);

    // Path has no server key: the loaded page re-sorts, no new REST.
    fireEvent.click(screen.getByTestId("detail-col-sort-path"));
    await waitFor(() =>
      expect(screen.getByTestId("detail-col-header-path")).toHaveAttribute(
        "aria-sort",
        "ascending",
      ),
      { timeout: SORT_ROUND_TRIP_TIMEOUT },
    );
    expect(calls.filter((u) => u.includes("paginatedFolder")).length).toBe(1);
    expect(rowOrder()[0]).toBe("apple");
  });

  it("switching folders restores server order", { timeout: SORT_TEST_TIMEOUT }, async () => {
    mockFetch(async () => listingResponse(UNSORTED));
    const { rerender } = render(
      <DetailList
        folderPath="/Sites/Demo"
        selectedItemId={null}
        onSelectItem={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("detail-row-c-3")).toBeInTheDocument(), { timeout: SORT_ROUND_TRIP_TIMEOUT });
    fireEvent.click(screen.getByTestId("detail-col-sort-name"));
    await waitFor(() =>
      expect(screen.getByTestId("detail-col-header-name")).toHaveAttribute(
        "aria-sort",
        "ascending",
      ),
      { timeout: SORT_ROUND_TRIP_TIMEOUT },
    );
    rerender(
      <DetailList
        folderPath="/Sites/Other"
        selectedItemId={null}
        onSelectItem={() => undefined}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("detail-col-header-name")).toHaveAttribute(
        "aria-sort",
        "none",
      ),
      { timeout: SORT_ROUND_TRIP_TIMEOUT },
    );
    expect(rowOrder()).toEqual(["Cherry", "apple", "Banana", "Page10", "Page2"]);
  });

  it("sort buttons expose an accessible sort label", { timeout: SORT_TEST_TIMEOUT }, async () => {
    mockFetch(async () => listingResponse(UNSORTED));
    render(
      <DetailList
        folderPath="/Sites/Demo"
        selectedItemId={null}
        onSelectItem={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("detail-col-sort-name")).toBeInTheDocument(), { timeout: SORT_ROUND_TRIP_TIMEOUT });
    const nameButton = screen.getByTestId("detail-col-sort-name");
    expect(nameButton.getAttribute("aria-label")).toMatch(/Name/i);
    expect(nameButton.getAttribute("aria-label")).toMatch(/Sort/i);
    expect(
      within(screen.getByTestId("detail-col-header-name")).getByRole("button", {
        name: /Name/i,
      }),
    ).toBe(nameButton);
  });
});
