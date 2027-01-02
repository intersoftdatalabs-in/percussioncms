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

import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  PSItemProperties,
  PSSearchResults,
} from "../../../main/ts/api/contentExplorer/types";
import type { SearchDef } from "../../../main/ts/api/developer/types";
import {
  SearchPanel,
  advancedFromSearchFields,
  buildAdvancedSearchFields,
  buildSavedSearchFields,
  deleteCatalogRow,
  EMPTY_ADVANCED_CRITERIA,
  isCustomViewSavedSearch,
  isEditCriteriaDisabled,
  isEditSaveDisabled,
  isStaleSavedSearchEditLoad,
  mergeSavedSearchFieldsForPut,
  prepareSavedSearchEditSave,
  queryFromSearchFields,
  renameCatalogRow,
  savedSearchDisplayName,
  savedSearchToViewDef,
  SEARCH_FIELD_AUTHOR,
  SEARCH_FIELD_CONTENT_TYPE,
  SEARCH_FIELD_CREATED_DATE,
  SEARCH_FIELD_TITLE,
  SEARCH_FIELD_WORKFLOW_STATE,
  searchPageSize,
  unmodeledSearchFields,
  searchResultsHasNextPage,
  searchResultsHasPreviousPage,
  searchResultsPageNumber,
  searchResultsStartIndex,
  searchResultsTotalPages,
  toSearchResults,
  useSavedSearchEditCriteria,
} from "../../../main/ts/contentExplorer/SearchPanel";
import { renderA11yGate } from "./a11y";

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
const SEARCH_PANEL_ROUND_TRIP_TIMEOUT = 15_000;

/**
 * Per-test wall-clock ceiling (#7226, same load-contention rationale as
 * the #7207/#7147 slices). The backstop gates above plus the axe gate can
 * jointly exceed the 20s global default when the worker host is
 * saturated. The primary gates stay progress-based (a single bounded
 * backstop per distinct state); this ceiling is strictly a
 * last-resort backstop.
 */
const SEARCH_PANEL_TEST_TIMEOUT = 30_000;

function makeResults(children: PSItemProperties[]): PSSearchResults {
  return { children, totalCount: children.length, startIndex: 0 };
}

const ONE_ROW: PSItemProperties[] = [
  {
    id: "1",
    title: "Welcome",
    folderPath: "/Sites/Foo",
    type: "page",
  },
];

const SAVED: SearchDef[] = [
  {
    name: "View_All",
    label: "All",
    type: "View",
  },
  {
    name: "All Content",
    label: "All Content",
    standardSearch: true,
  },
  {
    name: "My Pages",
    label: "My Pages",
    userSearch: true,
  },
  {
    name: "Custom URL",
    label: "Custom URL",
    customSearch: true,
  },
];

function emptyCatalog() {
  return vi.fn().mockResolvedValue([] as SearchDef[]);
}

function readyCatalog(items: SearchDef[] = SAVED) {
  return vi.fn().mockResolvedValue(items);
}

/** Two-row manageable catalog for rename/delete tests (#6075). */
const MANAGEABLE: SearchDef[] = [
  { name: "My Pages", label: "My Pages", userSearch: true },
  { name: "All Content", label: "All Content", standardSearch: true },
];

describe("toSearchResults", () => {
  it("maps execute wire rows into PSSearchResults", () => {
    const out = toSearchResults({
      children: [{ id: "9", title: "T", folderPath: "/Sites/X", type: "page" }],
      totalCount: 1,
      startIndex: 1,
    });
    expect(out.children).toHaveLength(1);
    expect(out.children[0]?.id).toBe("9");
    expect(out.totalCount).toBe(1);
  });

  it("wraps a bare-object single row (CXF single-element collapse, #7582)", () => {
    const out = toSearchResults({
      children: {
        id: "16777215-101-10003",
        name: "journeyCitem",
        title: "journeyCitem",
        folderPath: "/Assets/journeyCitem",
        type: "JourneyC",
      },
      totalCount: 1,
      startIndex: 1,
    } as unknown as Parameters<typeof toSearchResults>[0]);
    expect(out.children).toHaveLength(1);
    expect(out.children[0]?.name).toBe("journeyCitem");
    expect(out.totalCount).toBe(1);
  });
});

describe("saved-search catalog reducers (#6075)", () => {
  it("renameCatalogRow refreshes the label by key and keeps other rows", () => {
    const out = renameCatalogRow(
      { kind: "ready", items: MANAGEABLE },
      "My Pages",
      "PAGES!",
    );
    expect(out.kind).toBe("ready");
    if (out.kind !== "ready") return;
    expect(out.items).toHaveLength(2);
    expect(out.items.find((d) => d.name === "My Pages")?.label).toBe("PAGES!");
    expect(out.items.find((d) => d.name === "My Pages")?.name).toBe("My Pages");
    expect(out.items.find((d) => d.name === "All Content")?.label).toBe(
      "All Content",
    );
  });

  it("deleteCatalogRow drops the row by key and keeps the rest", () => {
    const out = deleteCatalogRow(
      { kind: "ready", items: MANAGEABLE },
      "My Pages",
    );
    expect(out.kind).toBe("ready");
    if (out.kind !== "ready") return;
    expect(out.items.map((d) => d.name)).toEqual(["All Content"]);
  });

  it("reducers pass through non-ready catalogs", () => {
    expect(renameCatalogRow({ kind: "loading" }, "k", "L")).toEqual({
      kind: "loading",
    });
    expect(deleteCatalogRow({ kind: "empty" }, "k")).toEqual({ kind: "empty" });
  });
});

describe("SearchPanel", () => {
  it("renders the search input and submit button", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
    render(<SearchPanel listSavedSearches={emptyCatalog()} />);
    expect(screen.getByTestId("search-panel-input")).toBeTruthy();
    expect(screen.getByTestId("search-panel-submit")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
  });

  it("submitting the form invokes the search and renders results", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
    const onOpen = vi.fn();
    const onReveal = vi.fn();
    const search = vi.fn().mockResolvedValue(makeResults(ONE_ROW));
    render(
      <SearchPanel
        search={search}
        onOpen={onOpen}
        onReveal={onReveal}
        listSavedSearches={emptyCatalog()}
      />,
    );
    const input = screen.getByTestId("search-panel-input") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Welcome" } });
    fireEvent.click(screen.getByTestId("search-panel-submit"));
    await waitFor(() => {
      expect(search).toHaveBeenCalledTimes(1);
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
    expect(search.mock.calls[0]?.[0]?.query).toBe("Welcome");
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-results")).toBeTruthy();
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.getByTestId("search-panel-result-row")).toHaveAttribute(
      "data-item-type",
      "page",
    );
    fireEvent.click(screen.getByTestId("search-panel-open-1"));
    fireEvent.click(screen.getByTestId("search-panel-reveal-1"));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen.mock.calls[0]?.[0]?.id).toBe("1");
    expect(onReveal).toHaveBeenCalledTimes(1);
  });

  it("syncs search result selection, multi-select, and context menu with the host (#8169)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
    const onSelectItem = vi.fn();
    const onToggleSelectItem = vi.fn();
    const onItemContextMenu = vi.fn();
    const search = vi.fn().mockResolvedValue(makeResults(ONE_ROW));
    const { container } = render(
      <SearchPanel
        search={search}
        onOpen={() => undefined}
        onReveal={() => undefined}
        selectedItemIds={new Set(["1"])}
        onSelectItem={onSelectItem}
        onToggleSelectItem={onToggleSelectItem}
        onItemContextMenu={onItemContextMenu}
        listSavedSearches={emptyCatalog()}
      />,
    );
    fireEvent.change(screen.getByTestId("search-panel-input"), {
      target: { value: "Welcome" },
    });
    fireEvent.click(screen.getByTestId("search-panel-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-results")).toBeTruthy();
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.getByTestId("search-panel-select-1")).toBeInTheDocument();
    expect(
      (screen.getByTestId("search-panel-select-1") as HTMLInputElement).checked,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("search-panel-result-row"));
    expect(onSelectItem.mock.calls[0]?.[0]).toMatchObject({
      id: "1",
      name: "Welcome",
      path: "",
      type: "page",
    });
    fireEvent.click(screen.getByTestId("search-panel-select-1"));
    expect(onToggleSelectItem.mock.calls[0]?.[0]).toMatchObject({ id: "1" });
    fireEvent.contextMenu(screen.getByTestId("search-panel-result-row"), {
      clientX: 5,
      clientY: 6,
    });
    expect(onItemContextMenu.mock.calls[0]?.[0]).toMatchObject({ id: "1" });
    expect(
      screen.getByTestId("search-panel-selection-status"),
    ).toHaveTextContent("1 item selected");
    await renderA11yGate(container);
  });

  it("renders the loading state while the search is in flight", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
    let resolveSearch!: (results: PSSearchResults) => void;
    const search = vi
      .fn()
      .mockImplementation(
        () =>
          new Promise<PSSearchResults>((res) => {
            resolveSearch = res;
          }),
      );
    render(
      <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.change(screen.getByTestId("search-panel-input"), {
      target: { value: "q" },
    });
    fireEvent.click(screen.getByTestId("search-panel-submit"));
    expect(await screen.findByTestId("search-panel-loading", undefined, { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT })).toBeTruthy();
    resolveSearch(makeResults([]));
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-empty")).toBeTruthy();
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
  });

  it("renders empty-success (not error) when submit returns no rows (#3617)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
    const search = vi.fn().mockResolvedValue(makeResults([]));
    render(
      <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
    );
    fireEvent.change(screen.getByTestId("search-panel-input"), {
      target: { value: "nothing" },
    });
    fireEvent.click(screen.getByTestId("search-panel-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-empty")).toBeTruthy();
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
  });

  it("renders the error state when the search rejects", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
    const search = vi.fn().mockRejectedValue(new Error("boom"));
    render(
      <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
    );
    fireEvent.change(screen.getByTestId("search-panel-input"), {
      target: { value: "q" },
    });
    fireEvent.click(screen.getByTestId("search-panel-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-error")).toBeTruthy();
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
  });

  it("error state exposes a Retry button that re-issues the failed query — bug fix for kilo-code-bot PR #1398 thread 3614493938", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
    let attempt = 0;
    const search = vi.fn().mockImplementation(() => {
      attempt += 1;
      return attempt === 1
        ? Promise.reject(new Error("first attempt failed"))
        : Promise.resolve(makeResults([]));
    });
    render(
      <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
    );
    fireEvent.change(screen.getByTestId("search-panel-input"), {
      target: { value: "retry-test" },
    });
    fireEvent.click(screen.getByTestId("search-panel-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-error")).toBeTruthy();
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
    expect(attempt).toBe(1);
    // Click Retry — same query is re-issued; this time the search
    // resolves to empty, so the panel transitions to ready + empty.
    fireEvent.click(screen.getByTestId("search-panel-retry"));
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-empty")).toBeTruthy();
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
    expect(attempt).toBe(2);
    // The retry used the same query the user submitted earlier
    // (status.query) rather than re-reading the input, so this
    // assertion is a behaviour contract: re-issuing the original
    // failure is more useful than re-issuing whatever the user
    // happens to have typed since.
    expect(search.mock.calls[1]?.[0]?.query).toBe("retry-test");
  });

  it("refuses a NUL query before search and stays open (#5575)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
    const search = vi.fn().mockResolvedValue(makeResults(ONE_ROW));
    const { container } = render(
      <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.change(screen.getByTestId("search-panel-input"), {
      target: { value: "bad\u0000query" },
    });
    fireEvent.click(screen.getByTestId("search-panel-submit"));
    expect(search).not.toHaveBeenCalled();
    expect(screen.getByTestId("search-panel")).toBeTruthy();
    expect(screen.getByTestId("search-panel-query-error")).toHaveTextContent(
      /cannot be stored/i,
    );
    expect(screen.queryByTestId("search-panel-results")).toBeNull();
    expect(screen.queryByTestId("search-panel-empty")).toBeNull();
    expect(screen.queryByTestId("search-panel-error")).toBeNull();
    await renderA11yGate(container);
  });

  it("still searches an ordinary query after a refused NUL (#5575)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
    const search = vi.fn().mockResolvedValue(makeResults(ONE_ROW));
    render(
      <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
    );
    fireEvent.change(screen.getByTestId("search-panel-input"), {
      target: { value: "bad\u0000query" },
    });
    fireEvent.click(screen.getByTestId("search-panel-submit"));
    expect(search).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("search-panel-input"), {
      target: { value: "Welcome" },
    });
    fireEvent.click(screen.getByTestId("search-panel-submit"));
    await waitFor(() => {
      expect(search).toHaveBeenCalledTimes(1);
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
    expect(search.mock.calls[0]?.[0]?.query).toBe("Welcome");
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-results")).toBeTruthy();
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.queryByTestId("search-panel-query-error")).toBeNull();
  });

  it("HTTP 400 on an ordinary query is not a results success (#5575)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
    const err = Object.assign(new Error("bad request"), { status: 400 });
    const search = vi.fn().mockRejectedValue(err);
    render(
      <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
    );
    fireEvent.change(screen.getByTestId("search-panel-input"), {
      target: { value: "Welcome" },
    });
    fireEvent.click(screen.getByTestId("search-panel-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-error")).toBeTruthy();
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
    expect(search).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("search-panel-results")).toBeNull();
    expect(screen.queryByTestId("search-panel-empty")).toBeNull();
  });

  it("does not auto-search an initialQuery that contains a NUL (#5575)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
    const search = vi.fn().mockResolvedValue(makeResults(ONE_ROW));
    render(
      <SearchPanel
        initialQuery={"deep\u0000link"}
        search={search}
        listSavedSearches={emptyCatalog()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-query-error")).toBeTruthy();
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
    expect(search).not.toHaveBeenCalled();
    expect(screen.queryByTestId("search-panel-results")).toBeNull();
  });

  it("skip-trim: an empty query returns to idle without calling search", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
    const search = vi.fn().mockResolvedValue(makeResults([]));
    render(
      <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("search-panel-submit"));
    expect(search).not.toHaveBeenCalled();
  });

  it("normalizes free-text folderPath to repository form (#3438)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
    const search = vi.fn().mockResolvedValue(makeResults([]));
    render(
      <SearchPanel
        search={search}
        listSavedSearches={emptyCatalog()}
        initialCriteria={{ folderPath: "/Sites" }}
      />,
    );
    fireEvent.change(screen.getByTestId("search-panel-input"), {
      target: { value: "welcome" },
    });
    fireEvent.click(screen.getByTestId("search-panel-submit"));
    await waitFor(() => {
      expect(search).toHaveBeenCalledTimes(1);
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
    expect(search.mock.calls[0]?.[0]?.folderPath).toBe("//Sites");
  });

  it("initialQuery triggers a search on mount", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
    const search = vi.fn().mockResolvedValue(makeResults(ONE_ROW));
    render(
      <SearchPanel
        initialQuery="deep link"
        search={search}
        listSavedSearches={emptyCatalog()}
      />,
    );
    await waitFor(() => {
      expect(search).toHaveBeenCalledTimes(1);
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
    expect(search.mock.calls[0]?.[0]?.query).toBe("deep link");
  });

  it("empty initial query does not auto-fire a search", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
    const search = vi.fn();
    render(
      <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
    expect(search).not.toHaveBeenCalled();
  });

  it("passes the zero serious/critical axe-core gate (idle state)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
    const { container } = render(
      <SearchPanel listSavedSearches={emptyCatalog()} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
    await renderA11yGate(container);
  });

  it("passes the zero serious/critical axe-core gate (results state)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
    const search = vi.fn().mockResolvedValue(makeResults(ONE_ROW));
    const { container } = render(
      <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
    );
    fireEvent.change(screen.getByTestId("search-panel-input"), {
      target: { value: "Welcome" },
    });
    fireEvent.click(screen.getByTestId("search-panel-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-results")).toBeTruthy();
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
    await renderA11yGate(container);
  });

  it("passes the zero serious/critical axe-core gate (error state with retry)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
    const search = vi.fn().mockRejectedValue(new Error("boom"));
    const { container } = render(
      <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
    );
    fireEvent.change(screen.getByTestId("search-panel-input"), {
      target: { value: "anything" },
    });
    fireEvent.click(screen.getByTestId("search-panel-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-retry")).toBeTruthy();
    },
      { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
    );
    await renderA11yGate(container);
  });

  describe("saved-search picker (#2506)", () => {
    it("shows loading then catalog select options", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      let resolveList!: (items: SearchDef[]) => void;
      const listSavedSearches = vi.fn(
        () =>
          new Promise<SearchDef[]>((res) => {
            resolveList = res;
          }),
      );
      render(<SearchPanel listSavedSearches={listSavedSearches} />);
      expect(screen.getByTestId("search-panel-saved-loading")).toBeTruthy();
      resolveList(SAVED);
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-picker")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      const select = screen.getByTestId(
        "search-panel-saved-select",
      ) as HTMLSelectElement;
      expect(select.options.length).toBeGreaterThan(1);
      expect(Array.from(select.options).some((o) => o.value === "All Content")).toBe(
        true,
      );
      expect(Array.from(select.options).some((o) => o.value === "View_All")).toBe(
        true,
      );
    });

    it("shows empty catalog state", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      render(<SearchPanel listSavedSearches={emptyCatalog()} />);
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
    });

    it("shows catalog error and retries load", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      let attempt = 0;
      const listSavedSearches = vi.fn().mockImplementation(() => {
        attempt += 1;
        if (attempt === 1) {
          return Promise.reject(new Error("catalog down"));
        }
        return Promise.resolve(SAVED);
      });
      render(<SearchPanel listSavedSearches={listSavedSearches} />);
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-error")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.click(screen.getByTestId("search-panel-saved-retry"));
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-picker")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(attempt).toBe(2);
    });

    it("runs the default All view (View_All) via execute", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const executeSavedSearch = vi.fn().mockResolvedValue({
        children: ONE_ROW,
        totalCount: 1,
        startIndex: 1,
        searchName: "View_All",
      });
      render(
        <SearchPanel
          listSavedSearches={readyCatalog()}
          executeSavedSearch={executeSavedSearch}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-select")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
        target: { value: "View_All" },
      });
      fireEvent.click(screen.getByTestId("search-panel-saved-run"));
      await waitFor(() => {
        expect(executeSavedSearch).toHaveBeenCalledTimes(1);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(executeSavedSearch.mock.calls[0]?.[0]).toBe("View_All");
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-results")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
    });

    it("runs a selected saved search via execute and shows results", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const executeSavedSearch = vi.fn().mockResolvedValue({
        children: ONE_ROW,
        totalCount: 1,
        startIndex: 1,
        searchName: "All Content",
      });
      const onOpen = vi.fn();
      render(
        <SearchPanel
          listSavedSearches={readyCatalog()}
          executeSavedSearch={executeSavedSearch}
          onOpen={onOpen}
          initialCriteria={{ folderPath: "/Sites/Foo", maxResults: 10 }}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-select")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
        target: { value: "All Content" },
      });
      fireEvent.click(screen.getByTestId("search-panel-saved-run"));
      await waitFor(() => {
        expect(executeSavedSearch).toHaveBeenCalledTimes(1);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(executeSavedSearch.mock.calls[0]?.[0]).toBe("All Content");
      expect(executeSavedSearch.mock.calls[0]?.[1]).toMatchObject({
        folderPath: "//Sites/Foo",
        maxResults: 10,
        startIndex: 1,
      });
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-results")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.click(screen.getByTestId("search-panel-open-1"));
      expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it("does not scope All / View_All to Explorer root folder (#3517)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const executeSavedSearch = vi.fn().mockResolvedValue({
        children: [],
        totalCount: 0,
        startIndex: 1,
        searchName: "View_All",
      });
      render(
        <SearchPanel
          listSavedSearches={async () => [
            { name: "View_All", label: "All", type: "View" },
          ]}
          executeSavedSearch={executeSavedSearch}
          initialCriteria={{ folderPath: "/" }}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-select")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
        target: { value: "View_All" },
      });
      fireEvent.click(screen.getByTestId("search-panel-saved-run"));
      await waitFor(() => {
        expect(executeSavedSearch).toHaveBeenCalledTimes(1);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      const req = executeSavedSearch.mock.calls[0]?.[1] as
        | { folderPath?: string }
        | undefined;
      expect(req?.folderPath).toBeUndefined();
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
    });

    it("runs a custom URL saved search and shows rows or an empty list", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const executeSavedSearch = vi.fn().mockResolvedValue({
        children: [],
        totalCount: 0,
        startIndex: 1,
        searchName: "Custom URL",
      });
      render(
        <SearchPanel
          listSavedSearches={readyCatalog()}
          executeSavedSearch={executeSavedSearch}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-select")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(
        (screen.getByTestId("search-panel-saved-run") as HTMLButtonElement).disabled,
      ).toBe(true);
      fireEvent.click(screen.getByTestId("search-panel-saved-run"));
      expect(executeSavedSearch).not.toHaveBeenCalled();
      fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
        target: { value: "Custom URL" },
      });
      expect(
        (screen.getByTestId("search-panel-saved-run") as HTMLButtonElement).disabled,
      ).toBe(false);
      fireEvent.click(screen.getByTestId("search-panel-saved-run"));
      await waitFor(() => {
        expect(executeSavedSearch).toHaveBeenCalledTimes(1);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(executeSavedSearch.mock.calls[0]?.[0]).toBe("Custom URL");
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
    });

    it("keeps HTTP 403 and 404 on the error panel", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const executeSavedSearch = vi
        .fn()
        .mockRejectedValueOnce({ status: 403, statusText: "Forbidden", body: null })
        .mockRejectedValueOnce({ status: 404, statusText: "Not Found", body: null });
      render(
        <SearchPanel
          listSavedSearches={readyCatalog()}
          executeSavedSearch={executeSavedSearch}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-select")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
        target: { value: "Custom URL" },
      });
      fireEvent.click(screen.getByTestId("search-panel-saved-run"));
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-error").textContent).toMatch(/HTTP 403/);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.click(screen.getByTestId("search-panel-retry"));
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-error").textContent).toMatch(/HTTP 404/);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(screen.queryByTestId("search-panel-empty")).toBeNull();
      expect(screen.queryByTestId("search-panel-results")).toBeNull();
    });

    it("does not run a custom URL view from the saved-search list", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const executeSavedSearch = vi.fn();
      render(
        <SearchPanel
          listSavedSearches={readyCatalog([
            {
              name: "Outbox",
              label: "Outbox",
              type: "View",
              customSearch: true,
            },
          ])}
          executeSavedSearch={executeSavedSearch}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-select")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
        target: { value: "Outbox" },
      });
      expect(
        (screen.getByTestId("search-panel-saved-run") as HTMLButtonElement).disabled,
      ).toBe(true);
      expect(screen.getByTestId("search-panel-saved-select").textContent).toMatch(
        /view URL/,
      );
      // Without a host Views panel (#9668) there is no dead Open-in-Views
      // button to offer — the run-disabled explanation is the fallback.
      expect(screen.queryByTestId("search-panel-saved-open-in-views")).toBeNull();
      expect(executeSavedSearch).not.toHaveBeenCalled();
    });

    it("offers Open in Views for a custom URL view and routes the mapped view to the host (#9668)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const executeSavedSearch = vi.fn();
      const onOpenInViews = vi.fn();
      const { container } = render(
        <SearchPanel
          listSavedSearches={readyCatalog([
            {
              name: "Outbox",
              label: "Outbox",
              type: "View",
              customSearch: true,
              url: "../sys_cxViews/outbox.xml",
              parentCategory: 1,
            },
          ])}
          executeSavedSearch={executeSavedSearch}
          onOpenInViews={onOpenInViews}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-select")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
        target: { value: "Outbox" },
      });
      expect(
        (screen.getByTestId("search-panel-saved-run") as HTMLButtonElement).disabled,
      ).toBe(true);
      const openInViews = screen.getByTestId(
        "search-panel-saved-open-in-views",
      ) as HTMLButtonElement;
      expect(openInViews.disabled).toBe(false);
      expect(openInViews.textContent).toMatch(/Open in Views/);
      await renderA11yGate(container);
      fireEvent.click(openInViews);
      expect(onOpenInViews).toHaveBeenCalledTimes(1);
      expect(onOpenInViews).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Outbox",
          label: "Outbox",
          url: "../sys_cxViews/outbox.xml",
          parentCategory: 1,
          customView: true,
        }),
      );
      expect(executeSavedSearch).not.toHaveBeenCalled();
    });

    it("savedSearchToViewDef maps catalog identity and isCustomViewSavedSearch gates on custom view type (#9668)", () => {
      const def: SearchDef = {
        name: "Outbox",
        label: "Outbox",
        type: "View",
        customSearch: true,
        url: "../sys_cxViews/outbox.xml",
        parentCategory: 1,
        displayFormatId: "df-1",
      };
      expect(isCustomViewSavedSearch(def)).toBe(true);
      expect(isCustomViewSavedSearch({ ...def, type: "CustomSearch" })).toBe(false);
      expect(isCustomViewSavedSearch({ ...def, customSearch: false })).toBe(false);
      expect(isCustomViewSavedSearch(undefined)).toBe(false);
      expect(savedSearchToViewDef(def)).toEqual(
        expect.objectContaining({
          name: "Outbox",
          label: "Outbox",
          type: "View",
          url: "../sys_cxViews/outbox.xml",
          parentCategory: 1,
          displayFormatId: "df-1",
          customView: true,
        }),
      );
    });

    it("retries a failed saved-search execute", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      let attempt = 0;
      const executeSavedSearch = vi.fn().mockImplementation(() => {
        attempt += 1;
        if (attempt === 1) {
          return Promise.reject(new Error("execute failed"));
        }
        return Promise.resolve(makeResults([]));
      });
      render(
        <SearchPanel
          listSavedSearches={readyCatalog()}
          executeSavedSearch={executeSavedSearch}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-select")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
        target: { value: "My Pages" },
      });
      fireEvent.click(screen.getByTestId("search-panel-saved-run"));
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-error")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.click(screen.getByTestId("search-panel-retry"));
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(attempt).toBe(2);
      expect(executeSavedSearch.mock.calls[1]?.[0]).toBe("My Pages");
    });

    it("passes axe-core with saved picker visible", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const { container } = render(
        <SearchPanel listSavedSearches={readyCatalog()} />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-picker")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      await renderA11yGate(container);
    });
  });

  describe("saved-search rename/delete (#6075)", () => {
    function readyManageable() {
      return vi.fn().mockResolvedValue(MANAGEABLE);
    }

    async function selectManageableRow(value = "My Pages") {
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-select")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
        target: { value },
      });
    }

    function optionValues(): string[] {
      const select = screen.getByTestId(
        "search-panel-saved-select",
      ) as HTMLSelectElement;
      return Array.from(select.options)
        .map((o) => o.value)
        .filter((v) => v.length > 0);
    }

    it("rename saves the new label and updates the picker row", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const renameSavedSearch = vi.fn().mockResolvedValue({
        name: "My Pages",
        label: "PAGES!",
        userSearch: true,
      } as SearchDef);
      render(
        <SearchPanel
          listSavedSearches={readyManageable()}
          renameSavedSearch={renameSavedSearch}
          deleteSavedSearch={vi.fn()}
        />,
      );
      await selectManageableRow();
      fireEvent.click(screen.getByTestId("search-panel-saved-rename"));
      const input = screen.getByTestId(
        "search-panel-saved-rename-input",
      ) as HTMLInputElement;
      expect(input.value).toBe("My Pages");
      fireEvent.change(input, { target: { value: "PAGES!" } });
      fireEvent.click(screen.getByTestId("search-panel-saved-rename-save"));
      await waitFor(() => {
        expect(renameSavedSearch).toHaveBeenCalledTimes(1);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(renameSavedSearch.mock.calls[0]?.[0]).toBe("My Pages");
      expect(renameSavedSearch.mock.calls[0]?.[1]).toBe("PAGES!");
      await waitFor(() => {
        expect(
          screen.getByTestId("search-panel-saved-manage-notice"),
        ).toHaveTextContent(/renamed/i);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      // Dialog closes; the picker still lists both rows with the new label.
      expect(
        screen.queryByTestId("search-panel-saved-manage-dialog"),
      ).toBeNull();
      expect(optionValues()).toEqual(
        expect.arrayContaining(["My Pages", "All Content"]),
      );
      const select = screen.getByTestId(
        "search-panel-saved-select",
      ) as HTMLSelectElement;
      expect(
        Array.from(select.options).some((o) => o.textContent === "PAGES!"),
      ).toBe(true);
    });

    it("rename cancel calls no transport and keeps rows", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const renameSavedSearch = vi.fn();
      render(
        <SearchPanel
          listSavedSearches={readyManageable()}
          renameSavedSearch={renameSavedSearch}
          deleteSavedSearch={vi.fn()}
        />,
      );
      await selectManageableRow();
      fireEvent.click(screen.getByTestId("search-panel-saved-rename"));
      fireEvent.change(
        screen.getByTestId("search-panel-saved-rename-input"),
        { target: { value: "Changed!" } },
      );
      fireEvent.click(screen.getByTestId("search-panel-saved-manage-cancel"));
      expect(renameSavedSearch).not.toHaveBeenCalled();
      expect(
        screen.queryByTestId("search-panel-saved-manage-dialog"),
      ).toBeNull();
      expect(optionValues()).toEqual(
        expect.arrayContaining(["My Pages", "All Content"]),
      );
    });

    it("rename refuses a blank label before PUT (#6075)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const renameSavedSearch = vi.fn();
      render(
        <SearchPanel
          listSavedSearches={readyManageable()}
          renameSavedSearch={renameSavedSearch}
          deleteSavedSearch={vi.fn()}
        />,
      );
      await selectManageableRow();
      fireEvent.click(screen.getByTestId("search-panel-saved-rename"));
      fireEvent.change(
        screen.getByTestId("search-panel-saved-rename-input"),
        { target: { value: "   " } },
      );
      expect(
        (screen.getByTestId("search-panel-saved-rename-save") as HTMLButtonElement)
          .disabled,
      ).toBe(true);
      fireEvent.click(screen.getByTestId("search-panel-saved-rename-save"));
      expect(renameSavedSearch).not.toHaveBeenCalled();
      expect(optionValues()).toEqual(
        expect.arrayContaining(["My Pages", "All Content"]),
      );
    });

    it.each([400, 403, 409])(
      "rename HTTP %i keeps rows and stays on the dialog",
      { timeout: SEARCH_PANEL_TEST_TIMEOUT },
      async (status) => {
        const renameSavedSearch = vi
          .fn()
          .mockRejectedValue({ status, statusText: "Refused", body: null });
        render(
          <SearchPanel
            listSavedSearches={readyManageable()}
            renameSavedSearch={renameSavedSearch}
            deleteSavedSearch={vi.fn()}
          />,
        );
        await selectManageableRow();
        fireEvent.click(screen.getByTestId("search-panel-saved-rename"));
        fireEvent.change(
          screen.getByTestId("search-panel-saved-rename-input"),
          { target: { value: "PAGES!" } },
        );
        fireEvent.click(screen.getByTestId("search-panel-saved-rename-save"));
        await waitFor(() => {
          expect(renameSavedSearch).toHaveBeenCalledTimes(1);
        },
          { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
        );
        await waitFor(() => {
          expect(
            screen.getByTestId("search-panel-saved-manage-error").textContent,
          ).toMatch(new RegExp(`HTTP ${status}`));
        },
          { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
        );
        // Dialog stays open; no row loss.
        expect(
          screen.getByTestId("search-panel-saved-manage-dialog"),
        ).toBeTruthy();
        expect(optionValues()).toEqual(
          expect.arrayContaining(["My Pages", "All Content"]),
        );
      },
    );

    it("delete confirm drops the row and clears the selection", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const deleteSavedSearch = vi.fn().mockResolvedValue(undefined);
      render(
        <SearchPanel
          listSavedSearches={readyManageable()}
          renameSavedSearch={vi.fn()}
          deleteSavedSearch={deleteSavedSearch}
        />,
      );
      await selectManageableRow();
      fireEvent.click(screen.getByTestId("search-panel-saved-delete"));
      expect(
        screen.getByTestId("search-panel-saved-manage-dialog"),
      ).toBeTruthy();
      fireEvent.click(screen.getByTestId("search-panel-saved-delete-confirm"));
      await waitFor(() => {
        expect(deleteSavedSearch).toHaveBeenCalledTimes(1);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(deleteSavedSearch.mock.calls[0]?.[0]).toBe("My Pages");
      await waitFor(() => {
        expect(
          screen.getByTestId("search-panel-saved-manage-notice"),
        ).toHaveTextContent(/deleted/i);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(
        screen.queryByTestId("search-panel-saved-manage-dialog"),
      ).toBeNull();
      expect(optionValues()).toEqual(["All Content"]);
      expect(
        (screen.getByTestId("search-panel-saved-select") as HTMLSelectElement)
          .value,
      ).toBe("");
    });

    it("delete cancel calls no transport and keeps rows", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const deleteSavedSearch = vi.fn();
      render(
        <SearchPanel
          listSavedSearches={readyManageable()}
          renameSavedSearch={vi.fn()}
          deleteSavedSearch={deleteSavedSearch}
        />,
      );
      await selectManageableRow();
      fireEvent.click(screen.getByTestId("search-panel-saved-delete"));
      fireEvent.click(screen.getByTestId("search-panel-saved-manage-cancel"));
      expect(deleteSavedSearch).not.toHaveBeenCalled();
      expect(
        screen.queryByTestId("search-panel-saved-manage-dialog"),
      ).toBeNull();
      expect(optionValues()).toEqual(
        expect.arrayContaining(["My Pages", "All Content"]),
      );
    });

    it.each([400, 403, 409])(
      "delete HTTP %i keeps rows and stays on the dialog",
      { timeout: SEARCH_PANEL_TEST_TIMEOUT },
      async (status) => {
        const deleteSavedSearch = vi
          .fn()
          .mockRejectedValue({ status, statusText: "Refused", body: null });
        render(
          <SearchPanel
            listSavedSearches={readyManageable()}
            renameSavedSearch={vi.fn()}
            deleteSavedSearch={deleteSavedSearch}
          />,
        );
        await selectManageableRow();
        fireEvent.click(screen.getByTestId("search-panel-saved-delete"));
        fireEvent.click(screen.getByTestId("search-panel-saved-delete-confirm"));
        await waitFor(() => {
          expect(deleteSavedSearch).toHaveBeenCalledTimes(1);
        },
          { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
        );
        await waitFor(() => {
          expect(
            screen.getByTestId("search-panel-saved-manage-error").textContent,
          ).toMatch(new RegExp(`HTTP ${status}`));
        },
          { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
        );
        expect(
          screen.getByTestId("search-panel-saved-manage-dialog"),
        ).toBeTruthy();
        expect(optionValues()).toEqual(
          expect.arrayContaining(["My Pages", "All Content"]),
        );
      },
    );

    it("rename/delete stay disabled for custom URL views", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      render(
        <SearchPanel
          listSavedSearches={readyCatalog([
            { name: "Outbox", label: "Outbox", type: "View", customSearch: true },
          ])}
          renameSavedSearch={vi.fn()}
          deleteSavedSearch={vi.fn()}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-select")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
        target: { value: "Outbox" },
      });
      expect(
        (screen.getByTestId("search-panel-saved-rename") as HTMLButtonElement)
          .disabled,
      ).toBe(true);
      expect(
        (screen.getByTestId("search-panel-saved-delete") as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    });

    it("passes axe-core with the rename dialog open", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const { container } = render(
        <SearchPanel
          listSavedSearches={readyManageable()}
          renameSavedSearch={vi.fn()}
          deleteSavedSearch={vi.fn()}
        />,
      );
      await selectManageableRow();
      fireEvent.click(screen.getByTestId("search-panel-saved-rename"));
      expect(
        screen.getByTestId("search-panel-saved-manage-dialog"),
      ).toBeTruthy();
      await renderA11yGate(container);
    });

    it("Escape dismisses the rename dialog with no transport and returns focus (#6398)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const renameSavedSearch = vi.fn();
      render(
        <SearchPanel
          listSavedSearches={readyManageable()}
          renameSavedSearch={renameSavedSearch}
          deleteSavedSearch={vi.fn()}
        />,
      );
      await selectManageableRow();
      const renameBtn = screen.getByTestId(
        "search-panel-saved-rename",
      ) as HTMLButtonElement;
      renameBtn.focus();
      fireEvent.click(renameBtn);
      expect(
        screen.getByTestId("search-panel-saved-manage-dialog"),
      ).toBeTruthy();
      fireEvent.keyDown(window, { key: "Escape" });
      expect(renameSavedSearch).not.toHaveBeenCalled();
      expect(
        screen.queryByTestId("search-panel-saved-manage-dialog"),
      ).toBeNull();
      expect(document.activeElement).toBe(renameBtn);
    });

    it("Escape dismisses the delete dialog with no transport and returns focus (#6398)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const deleteSavedSearch = vi.fn();
      render(
        <SearchPanel
          listSavedSearches={readyManageable()}
          renameSavedSearch={vi.fn()}
          deleteSavedSearch={deleteSavedSearch}
        />,
      );
      await selectManageableRow();
      const deleteBtn = screen.getByTestId(
        "search-panel-saved-delete",
      ) as HTMLButtonElement;
      deleteBtn.focus();
      fireEvent.click(deleteBtn);
      const dialog = screen.getByTestId("search-panel-saved-manage-dialog");
      expect(dialog).toBeTruthy();
      // Delete mode autofocuses the first control (confirm).
      expect(document.activeElement).toBe(
        screen.getByTestId("search-panel-saved-delete-confirm"),
      );
      fireEvent.keyDown(window, { key: "Escape" });
      expect(deleteSavedSearch).not.toHaveBeenCalled();
      expect(
        screen.queryByTestId("search-panel-saved-manage-dialog"),
      ).toBeNull();
      expect(document.activeElement).toBe(deleteBtn);
    });

    it("moves focus into the rename dialog and traps Tab inside (#6398)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      render(
        <SearchPanel
          listSavedSearches={readyManageable()}
          renameSavedSearch={vi.fn()}
          deleteSavedSearch={vi.fn()}
        />,
      );
      await selectManageableRow();
      fireEvent.click(screen.getByTestId("search-panel-saved-rename"));
      const dialog = screen.getByTestId("search-panel-saved-manage-dialog");
      const input = screen.getByTestId("search-panel-saved-rename-input");
      const cancel = screen.getByTestId("search-panel-saved-manage-cancel");
      // First control takes focus on open.
      expect(document.activeElement).toBe(input);
      // Shift+Tab on first wraps to last.
      fireEvent.keyDown(input, { key: "Tab", shiftKey: true });
      expect(document.activeElement).toBe(cancel);
      // Tab on last wraps to first.
      fireEvent.keyDown(cancel, { key: "Tab" });
      expect(document.activeElement).toBe(input);
      expect(dialog.contains(document.activeElement)).toBe(true);
    });

    it("Escape while a rename is in flight keeps the dialog open (#6398)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const renameSavedSearch = vi
        .fn()
        .mockReturnValue(new Promise(() => {}));
      render(
        <SearchPanel
          listSavedSearches={readyManageable()}
          renameSavedSearch={renameSavedSearch}
          deleteSavedSearch={vi.fn()}
        />,
      );
      await selectManageableRow();
      fireEvent.click(screen.getByTestId("search-panel-saved-rename"));
      fireEvent.change(
        screen.getByTestId("search-panel-saved-rename-input"),
        { target: { value: "PAGES!" } },
      );
      fireEvent.click(screen.getByTestId("search-panel-saved-rename-save"));
      await waitFor(() => {
        expect(renameSavedSearch).toHaveBeenCalledTimes(1);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.keyDown(window, { key: "Escape" });
      expect(
        screen.getByTestId("search-panel-saved-manage-dialog"),
      ).toBeTruthy();
    });
  });

  describe("saved-search edit criteria (#8171)", () => {
    const EDITABLE: SearchDef[] = [
      { name: "My Pages", label: "My Pages", userSearch: true },
      { name: "All Content", label: "All Content", standardSearch: true },
    ];

    function readyEditable() {
      return vi.fn().mockResolvedValue(EDITABLE);
    }

    async function selectEditableRow(value = "My Pages") {
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-select")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
        target: { value },
      });
    }

    it("field-row mappers round-trip the save-as encoding and ignore unknown rows", () => {
      const fields = buildSavedSearchFields("Welcome", {
        ...EMPTY_ADVANCED_CRITERIA,
        contentType: "percPage",
        workflowState: "Live",
        author: "alice",
        createdFrom: "2026-01-01",
        createdTo: "2026-01-31",
        modifiedFrom: "2026-02-01",
        modifiedTo: "2026-02-28",
      });
      expect(queryFromSearchFields(fields)).toBe("Welcome");
      expect(advancedFromSearchFields(fields)).toMatchObject({
        folderScope: "",
        contentType: "percPage",
        workflowState: "Live",
        author: "alice",
        createdFrom: "2026-01-01",
        createdTo: "2026-01-31",
        modifiedFrom: "2026-02-01",
        modifiedTo: "2026-02-28",
      });
      // One-sided date ranges round-trip with the blank bound omitted.
      expect(
        advancedFromSearchFields(
          buildSavedSearchFields("", {
            ...EMPTY_ADVANCED_CRITERIA,
            createdFrom: "2026-03-01",
            modifiedTo: "2026-03-31",
          }),
        ),
      ).toMatchObject({
        createdFrom: "2026-03-01",
        createdTo: "",
        modifiedFrom: "",
        modifiedTo: "2026-03-31",
      });
      // A legacy exact-date row hydrates as a single-day range.
      expect(
        advancedFromSearchFields([
          {
            fieldName: SEARCH_FIELD_CREATED_DATE,
            operator: "equal",
            fieldValue: "2026-01-05",
          },
        ]),
      ).toMatchObject({
        createdFrom: "2026-01-05",
        createdTo: "2026-01-05",
      });
      // Unknown field names and non-equal operators never hydrate drafts.
      expect(
        advancedFromSearchFields([
          {
            fieldName: "sys_somethingelse",
            operator: "equal",
            fieldValue: "x",
          },
          {
            fieldName: "sys_title",
            operator: "equal",
            fieldValue: "not-a-query",
          },
          {
            fieldName: SEARCH_FIELD_CONTENT_TYPE,
            operator: "like",
            fieldValue: "percPage",
          },
        ]),
      ).toEqual(EMPTY_ADVANCED_CRITERIA);
      expect(queryFromSearchFields(undefined)).toBe("");
      expect(advancedFromSearchFields(null)).toEqual(EMPTY_ADVANCED_CRITERIA);
    });

    it("unmodeledSearchFields carries exactly the rows the form cannot display (#8264)", () => {
      const fields = [
        ...buildSavedSearchFields("Welcome", {
          ...EMPTY_ADVANCED_CRITERIA,
          contentType: "percPage",
        }),
        { fieldName: "sys_communityid", operator: "equal", fieldValue: "5" },
        { fieldName: "sys_title", operator: "equal", fieldValue: "Exact" },
        {
          fieldName: SEARCH_FIELD_CONTENT_TYPE,
          operator: "like",
          fieldValue: "percPage",
        },
        { fieldName: "sys_title", operator: "like", fieldValue: "Second" },
      ];
      // Modeled rows (first title/like + known equal rows) are consumed;
      // everything else rides along so Save-criteria can re-append it.
      expect(
        unmodeledSearchFields(fields).map((r) => `${r.fieldName}:${r.operator}`),
      ).toEqual([
        "sys_communityid:equal",
        "sys_title:equal",
        `${SEARCH_FIELD_CONTENT_TYPE}:like`,
        "sys_title:like",
      ]);
      expect(unmodeledSearchFields(undefined)).toEqual([]);
      expect(unmodeledSearchFields(null)).toEqual([]);
    });

    it("mergeSavedSearchFieldsForPut dedupes by fieldName, modeled wins (#8264)", () => {
      const modeled = buildSavedSearchFields("Welcome", {
        ...EMPTY_ADVANCED_CRITERIA,
        contentType: "percPage",
      });
      const carried = [
        { fieldName: "sys_communityid", operator: "equal", fieldValue: "5" },
        // Same field as a modeled draft: the visible draft wins, never both.
        { fieldName: "sys_title", operator: "equal", fieldValue: "Exact" },
        { fieldName: "SYS_TITLE", operator: "equal", fieldValue: "Shouted" },
        // Repeat carried rows collapse to the first.
        { fieldName: "sys_communityid", operator: "equal", fieldValue: "6" },
        { fieldName: "SYS_CommunityId", operator: "equal", fieldValue: "7" },
        // Blank field names can never round-trip (server: unknown field).
        { fieldName: "   ", operator: "equal", fieldValue: "x" },
      ];
      const merged = mergeSavedSearchFieldsForPut(modeled, carried);
      expect(merged.map((r) => r.fieldName)).toEqual([
        SEARCH_FIELD_TITLE,
        SEARCH_FIELD_CONTENT_TYPE,
        "sys_communityid",
      ]);
      expect(
        merged.find((r) => r.fieldName === SEARCH_FIELD_TITLE)?.fieldValue,
      ).toBe("Welcome");
      expect(
        merged.find((r) => r.fieldName === "sys_communityid")?.fieldValue,
      ).toBe("5");
      expect(merged.map((r) => r.position)).toEqual([0, 1, 2]);
      const keys = merged.map((r) => (r.fieldName ?? "").trim().toLowerCase());
      expect(new Set(keys).size).toBe(keys.length);
    });

    it("mergeSavedSearchFieldsForPut keeps a blank structured equal carried row unique (#8264)", () => {
      // Stored sys_contenttypename/equal with a blank value is unmodeled
      // (it fails the non-blank check), so it rides along; once the user
      // fills the draft, the modeled row wins and no duplicate is sent.
      const carried = [
        {
          fieldName: SEARCH_FIELD_CONTENT_TYPE,
          operator: "equal",
          fieldValue: "   ",
        },
      ];
      expect(
        mergeSavedSearchFieldsForPut([], carried).map((r) => r.fieldName),
      ).toEqual([SEARCH_FIELD_CONTENT_TYPE]);
      const modeled = buildSavedSearchFields("", {
        ...EMPTY_ADVANCED_CRITERIA,
        contentType: "percPage",
      });
      const merged = mergeSavedSearchFieldsForPut(modeled, carried);
      expect(merged.map((r) => r.fieldName)).toEqual([
        SEARCH_FIELD_CONTENT_TYPE,
      ]);
      expect(merged[0]?.fieldValue).toBe("percPage");
      expect(merged.map((r) => r.position)).toEqual([0]);
    });

    it("field-row mappers match field names case-insensitively like applyFields (#8264)", () => {
      expect(
        queryFromSearchFields([
          { fieldName: "SYS_Title", operator: "LIKE", fieldValue: "Hi" },
        ]),
      ).toBe("Hi");
      expect(
        advancedFromSearchFields([
          {
            fieldName: "SYS_ContentTypeName",
            operator: "Equal",
            fieldValue: "percPage",
          },
        ]),
      ).toMatchObject({ contentType: "percPage" });
      expect(
        unmodeledSearchFields([
          { fieldName: "SYS_Title", operator: "like", fieldValue: "Hi" },
        ]),
      ).toEqual([]);
    });

    it("isEditSaveDisabled additionally gates on the loaded selection (#8264)", () => {
      expect(isEditSaveDisabled(false, "My Pages", EDITABLE[0], true)).toBe(false);
      expect(isEditSaveDisabled(false, "My Pages", EDITABLE[0], false)).toBe(true);
      expect(isEditSaveDisabled(true, "My Pages", EDITABLE[0], true)).toBe(true);
      expect(isEditSaveDisabled(false, "", EDITABLE[0], true)).toBe(true);
      expect(
        isEditSaveDisabled(false, "Custom URL", {
          name: "Custom URL",
          customSearch: true,
          type: "view",
        }, true),
      ).toBe(true);
    });

    it("isEditCriteriaDisabled gates on busy, selection, and custom views", () => {
      expect(isEditCriteriaDisabled(false, "My Pages", EDITABLE[0])).toBe(false);
      expect(isEditCriteriaDisabled(true, "My Pages", EDITABLE[0])).toBe(true);
      expect(isEditCriteriaDisabled(false, "", EDITABLE[0])).toBe(true);
      expect(
        isEditCriteriaDisabled(false, "Custom URL", {
          name: "Custom URL",
          customSearch: true,
          type: "view",
        }),
      ).toBe(true);
    });

    it("Edit criteria hydrates the query input and filter fieldset from GET detail", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const getSearchDetail = vi.fn().mockResolvedValue({
        name: "My Pages",
        label: "My Pages",
        type: "StandardSearch",
        fields: buildSavedSearchFields("Welcome", {
          ...EMPTY_ADVANCED_CRITERIA,
          contentType: "percPage",
          workflowState: "Live",
        }),
      } as SearchDef);
      render(
        <SearchPanel
          listSavedSearches={readyEditable()}
          getSearchDetail={getSearchDetail}
          updateSavedSearch={vi.fn()}
        />,
      );
      await selectEditableRow();
      fireEvent.click(screen.getByTestId("search-panel-saved-edit"));
      await waitFor(() => {
        expect(getSearchDetail).toHaveBeenCalledTimes(1);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(getSearchDetail.mock.calls[0]?.[0]).toBe("My Pages");
      await waitFor(() => {
        expect(
          screen.getByTestId("search-panel-saved-edit-notice"),
        ).toHaveTextContent(/loaded/i);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(
        (screen.getByTestId("search-panel-input") as HTMLInputElement).value,
      ).toBe("Welcome");
      expect(
        (screen.getByTestId("search-panel-filter-content-type") as HTMLInputElement).value,
      ).toBe("percPage");
      expect(
        (screen.getByTestId("search-panel-filter-workflow-state") as HTMLInputElement).value,
      ).toBe("Live");
    });

    it("Edit criteria surfaces a GET failure and leaves drafts untouched", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const getSearchDetail = vi.fn().mockRejectedValue(new Error("boom 404"));
      render(
        <SearchPanel
          listSavedSearches={readyEditable()}
          getSearchDetail={getSearchDetail}
          updateSavedSearch={vi.fn()}
        />,
      );
      await selectEditableRow();
      fireEvent.click(screen.getByTestId("search-panel-saved-edit"));
      await waitFor(() => {
        expect(
          screen.getByTestId("search-panel-saved-edit-error"),
        ).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(
        (screen.getByTestId("search-panel-input") as HTMLInputElement).value,
      ).toBe("");
      expect(
        screen.queryByTestId("search-panel-saved-edit-notice"),
      ).toBeNull();
    });

    it("Save criteria PUTs rebuilt fields and reloads the catalog", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const getSearchDetail = vi.fn().mockResolvedValue({
        name: "My Pages",
        label: "My Pages",
        type: "StandardSearch",
        fields: buildSavedSearchFields("Welcome", EMPTY_ADVANCED_CRITERIA),
      } as SearchDef);
      const updateSavedSearch = vi.fn().mockResolvedValue({
        name: "My Pages",
        label: "My Pages",
      } as SearchDef);
      const listSavedSearches = readyEditable();
      render(
        <SearchPanel
          listSavedSearches={listSavedSearches}
          getSearchDetail={getSearchDetail}
          updateSavedSearch={updateSavedSearch}
        />,
      );
      await selectEditableRow();
      // Load stored criteria, then narrow the content-type draft.
      fireEvent.click(screen.getByTestId("search-panel-saved-edit"));
      await waitFor(() => {
        expect(
          screen.getByTestId("search-panel-saved-edit-notice"),
        ).toHaveTextContent(/loaded/i);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-filter-content-type"), {
        target: { value: "percPage" },
      });
      fireEvent.click(screen.getByTestId("search-panel-saved-edit-save"));
      await waitFor(() => {
        expect(updateSavedSearch).toHaveBeenCalledTimes(1);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      // PUT targets the catalog key with the rebuilt field rows; the key
      // itself is never renamed on PUT.
      expect(updateSavedSearch.mock.calls[0]?.[0]).toBe("My Pages");
      const body = updateSavedSearch.mock.calls[0]?.[1] as {
        name: string;
        fields: { fieldName?: string; fieldValue?: string }[];
      };
      expect(body.name).toBe("My Pages");
      expect(body.fields.map((f) => f.fieldName)).toEqual([
        SEARCH_FIELD_TITLE,
        SEARCH_FIELD_CONTENT_TYPE,
      ]);
      expect(
        body.fields.find((f) => f.fieldName === SEARCH_FIELD_TITLE)?.fieldValue,
      ).toBe("Welcome");
      await waitFor(() => {
        expect(
          screen.getByTestId("search-panel-saved-edit-notice"),
        ).toHaveTextContent(/updated/i);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      // Catalog reloads so the picker reflects the stored row.
      await waitFor(() => {
        expect(listSavedSearches.mock.calls.length).toBeGreaterThan(1);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
    });

    it("Save criteria dedupes carried rows so the PUT has unique fieldNames (#8264)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const stored = [
        ...buildSavedSearchFields("Welcome", EMPTY_ADVANCED_CRITERIA),
        {
          fieldName: "sys_communityid",
          displayName: "Community",
          operator: "equal",
          fieldValue: "5",
          fieldType: "Text",
          position: 7,
        },
        {
          fieldName: "sys_title",
          displayName: "Content Title",
          operator: "equal",
          fieldValue: "Exact",
          fieldType: "Text",
          position: 8,
        },
      ];
      const getSearchDetail = vi.fn().mockResolvedValue({
        name: "My Pages",
        label: "My Pages",
        type: "StandardSearch",
        fields: stored,
      } as SearchDef);
      const updateSavedSearch = vi.fn().mockResolvedValue({
        name: "My Pages",
        label: "My Pages",
      } as SearchDef);
      render(
        <SearchPanel
          listSavedSearches={readyEditable()}
          getSearchDetail={getSearchDetail}
          updateSavedSearch={updateSavedSearch}
        />,
      );
      await selectEditableRow();
      fireEvent.click(screen.getByTestId("search-panel-saved-edit"));
      await waitFor(() => {
        expect(
          screen.getByTestId("search-panel-saved-edit-notice"),
        ).toHaveTextContent(/loaded/i);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      // Narrow the visible content-type draft; the invisible rows ride along.
      fireEvent.change(screen.getByTestId("search-panel-filter-content-type"), {
        target: { value: "percPage" },
      });
      fireEvent.click(screen.getByTestId("search-panel-saved-edit-save"));
      await waitFor(() => {
        expect(updateSavedSearch).toHaveBeenCalledTimes(1);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      const body = updateSavedSearch.mock.calls[0]?.[1] as {
        name: string;
        fields: { fieldName?: string; fieldValue?: string; position?: number }[];
      };
      // The visible sys_title draft wins over the carried sys_title/equal
      // row (applyFields rejects duplicate fieldNames with HTTP 400); the
      // unrelated carried row still rides along.
      expect(body.fields.map((f) => f.fieldName)).toEqual([
        SEARCH_FIELD_TITLE,
        SEARCH_FIELD_CONTENT_TYPE,
        "sys_communityid",
      ]);
      expect(
        body.fields.find((f) => f.fieldName === "sys_communityid")?.fieldValue,
      ).toBe("5");
      expect(
        body.fields.find((f) => f.fieldName === "sys_title")?.fieldValue,
      ).toBe("Welcome");
      const keys = body.fields.map((f) => (f.fieldName ?? "").trim().toLowerCase());
      expect(new Set(keys).size).toBe(keys.length);
      // Re-appended rows are re-indexed behind the rebuilt drafts.
      expect(body.fields.map((f) => f.position)).toEqual([0, 1, 2]);
    });

    it("a second save without reload does not resurrect a superseded carried row (#8264)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const stored = [
        ...buildSavedSearchFields("Welcome", EMPTY_ADVANCED_CRITERIA),
        {
          fieldName: "sys_communityid",
          displayName: "Community",
          operator: "equal",
          fieldValue: "5",
          fieldType: "Text",
          position: 7,
        },
        {
          fieldName: "sys_title",
          displayName: "Content Title",
          operator: "equal",
          fieldValue: "Exact",
          fieldType: "Text",
          position: 8,
        },
      ];
      const getSearchDetail = vi.fn().mockResolvedValue({
        name: "My Pages",
        label: "My Pages",
        type: "StandardSearch",
        fields: stored,
      } as SearchDef);
      const updateSavedSearch = vi.fn().mockResolvedValue({
        name: "My Pages",
        label: "My Pages",
      } as SearchDef);
      render(
        <SearchPanel
          listSavedSearches={readyEditable()}
          getSearchDetail={getSearchDetail}
          updateSavedSearch={updateSavedSearch}
        />,
      );
      await selectEditableRow();
      fireEvent.click(screen.getByTestId("search-panel-saved-edit"));
      await waitFor(() => {
        expect(
          screen.getByTestId("search-panel-saved-edit-notice"),
        ).toHaveTextContent(/loaded/i);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      // Save #1: the visible sys_title draft wins over the carried
      // sys_title/equal row, which the server no longer has afterwards.
      fireEvent.change(screen.getByTestId("search-panel-filter-content-type"), {
        target: { value: "percPage" },
      });
      fireEvent.click(screen.getByTestId("search-panel-saved-edit-save"));
      await waitFor(() => {
        expect(updateSavedSearch).toHaveBeenCalledTimes(1);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      await waitFor(() => {
        expect(
          screen.getByTestId("search-panel-saved-edit-notice"),
        ).toHaveTextContent(/updated/i);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      // Save #2 without reloading: clear the query draft so nothing modeled
      // names sys_title, then save again. The stale pre-PUT baseline would
      // resurrect the superseded sys_title/equal row here.
      fireEvent.change(screen.getByTestId("search-panel-input"), {
        target: { value: "" },
      });
      fireEvent.click(screen.getByTestId("search-panel-saved-edit-save"));
      await waitFor(() => {
        expect(updateSavedSearch).toHaveBeenCalledTimes(2);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      const second = updateSavedSearch.mock.calls[1]?.[1] as {
        name: string;
        fields: { fieldName?: string; fieldValue?: string; position?: number }[];
      };
      expect(second.fields.map((f) => f.fieldName)).toEqual([
        SEARCH_FIELD_CONTENT_TYPE,
        "sys_communityid",
      ]);
      expect(
        second.fields.find((f) => f.fieldName === "sys_communityid")?.fieldValue,
      ).toBe("5");
      const secondKeys = second.fields.map((f) =>
        (f.fieldName ?? "").trim().toLowerCase(),
      );
      expect(new Set(secondKeys).size).toBe(secondKeys.length);
      expect(second.fields.map((f) => f.position)).toEqual([0, 1]);
    });

    it("a superseded Edit-criteria GET hydrates nothing under the new selection (#8264)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      let resolveA!: (def: SearchDef) => void;
      const pendingA = new Promise<SearchDef>((resolve) => {
        resolveA = resolve;
      });
      const getSearchDetail = vi.fn().mockImplementation((key: string) =>
        key === "My Pages"
          ? pendingA
          : Promise.resolve({ name: key, label: key, fields: [] } as SearchDef),
      );
      render(
        <SearchPanel
          listSavedSearches={readyEditable()}
          getSearchDetail={getSearchDetail}
          updateSavedSearch={vi.fn()}
        />,
      );
      await selectEditableRow("My Pages");
      fireEvent.click(screen.getByTestId("search-panel-saved-edit"));
      await waitFor(() => {
        expect(getSearchDetail).toHaveBeenCalledTimes(1);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      // The picker locks while the GET is in flight ...
      expect(
        (screen.getByTestId("search-panel-saved-select") as HTMLSelectElement)
          .disabled,
      ).toBe(true);
      // ... but even a programmatic switch must not land A's criteria under B.
      fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
        target: { value: "All Content" },
      });
      resolveA({
        name: "My Pages",
        label: "My Pages",
        type: "StandardSearch",
        fields: buildSavedSearchFields("Welcome", {
          ...EMPTY_ADVANCED_CRITERIA,
          contentType: "percPage",
        }),
      } as SearchDef);
      await act(async () => {
        await pendingA;
      });
      // A's drafts never hydrate B's selection; no loaded notice either.
      expect(
        (screen.getByTestId("search-panel-input") as HTMLInputElement).value,
      ).toBe("");
      expect(
        screen.queryByTestId("search-panel-saved-edit-notice"),
      ).toBeNull();
    });

    it("switching the picker selection clears the edit outcome and carried rows (#8264)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const stored = [
        ...buildSavedSearchFields("Welcome", EMPTY_ADVANCED_CRITERIA),
        {
          fieldName: "sys_communityid",
          displayName: "Community",
          operator: "equal",
          fieldValue: "5",
          fieldType: "Text",
          position: 3,
        },
      ];
      const getSearchDetail = vi.fn().mockResolvedValue({
        name: "My Pages",
        label: "My Pages",
        type: "StandardSearch",
        fields: stored,
      } as SearchDef);
      const updateSavedSearch = vi.fn().mockResolvedValue({
        name: "All Content",
        label: "All Content",
      } as SearchDef);
      render(
        <SearchPanel
          listSavedSearches={readyEditable()}
          getSearchDetail={getSearchDetail}
          updateSavedSearch={updateSavedSearch}
        />,
      );
      await selectEditableRow("My Pages");
      fireEvent.click(screen.getByTestId("search-panel-saved-edit"));
      await waitFor(() => {
        expect(
          screen.getByTestId("search-panel-saved-edit-notice"),
        ).toHaveTextContent(/loaded/i);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
        target: { value: "All Content" },
      });
      // The stale "loaded" notice clears with the selection ...
      await waitFor(() => {
        expect(
          screen.queryByTestId("search-panel-saved-edit-notice"),
        ).toBeNull();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      // ... and rows carried from A never leak onto B's PUT: saving the
      // unloaded selection is refused outright — the button stays disabled
      // until "All Content" is loaded, so no PUT fires at all (#8264).
      await waitFor(() => {
        expect(
          (screen.getByTestId("search-panel-saved-edit-save") as HTMLButtonElement)
            .disabled,
        ).toBe(true);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.click(screen.getByTestId("search-panel-saved-edit-save"));
      expect(updateSavedSearch).not.toHaveBeenCalled();
      expect(screen.queryByTestId("search-panel-saved-edit-error")).toBeNull();
    });

    it("Save criteria stays disabled before this selection is loaded (#8264)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const updateSavedSearch = vi.fn();
      render(
        <SearchPanel
          listSavedSearches={readyEditable()}
          getSearchDetail={vi.fn()}
          updateSavedSearch={updateSavedSearch}
        />,
      );
      await selectEditableRow();
      // Edit-criteria is offered, but Save-criteria waits for a load: a save
      // now would carry nothing and wipe the target's unmodeled rows.
      expect(
        (screen.getByTestId("search-panel-saved-edit") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
      expect(
        (screen.getByTestId("search-panel-saved-edit-save") as HTMLButtonElement)
          .disabled,
      ).toBe(true);
      fireEvent.click(screen.getByTestId("search-panel-saved-edit-save"));
      expect(updateSavedSearch).not.toHaveBeenCalled();
      expect(screen.queryByTestId("search-panel-saved-edit-error")).toBeNull();
    });

    it("Save criteria with blank drafts refuses before PUT", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const getSearchDetail = vi.fn().mockResolvedValue({
        name: "My Pages",
        label: "My Pages",
        type: "StandardSearch",
        fields: [],
      } as SearchDef);
      const updateSavedSearch = vi.fn();
      render(
        <SearchPanel
          listSavedSearches={readyEditable()}
          getSearchDetail={getSearchDetail}
          updateSavedSearch={updateSavedSearch}
        />,
      );
      await selectEditableRow();
      // Load first so the save gate is satisfied; blank stored criteria
      // leave every draft blank.
      fireEvent.click(screen.getByTestId("search-panel-saved-edit"));
      await waitFor(() => {
        expect(
          screen.getByTestId("search-panel-saved-edit-notice"),
        ).toHaveTextContent(/loaded/i);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.click(screen.getByTestId("search-panel-saved-edit-save"));
      await waitFor(() => {
        expect(
          screen.getByTestId("search-panel-saved-edit-error"),
        ).toHaveTextContent(/before saving/i);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(updateSavedSearch).not.toHaveBeenCalled();
    });

    it("Save criteria surfaces a 409 conflict and keeps drafts + rows", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const getSearchDetail = vi.fn().mockResolvedValue({
        name: "My Pages",
        label: "My Pages",
        type: "StandardSearch",
        fields: buildSavedSearchFields("Welcome", EMPTY_ADVANCED_CRITERIA),
      } as SearchDef);
      const conflict = Object.assign(new Error("Design lock conflict"), {
        status: 409,
      });
      const updateSavedSearch = vi.fn().mockRejectedValue(conflict);
      const listSavedSearches = readyEditable();
      render(
        <SearchPanel
          listSavedSearches={listSavedSearches}
          getSearchDetail={getSearchDetail}
          updateSavedSearch={updateSavedSearch}
        />,
      );
      await selectEditableRow();
      fireEvent.click(screen.getByTestId("search-panel-saved-edit"));
      await waitFor(() => {
        expect(
          screen.getByTestId("search-panel-saved-edit-notice"),
        ).toHaveTextContent(/loaded/i);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.click(screen.getByTestId("search-panel-saved-edit-save"));
      await waitFor(() => {
        expect(
          screen.getByTestId("search-panel-saved-edit-error"),
        ).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      // The stale "loaded" notice clears when the save fails (#8171).
      expect(
        screen.queryByTestId("search-panel-saved-edit-notice"),
      ).toBeNull();
      // Drafts stay so nothing is lost; both catalog rows remain listed.
      expect(
        (screen.getByTestId("search-panel-input") as HTMLInputElement).value,
      ).toBe("Welcome");
      const select = screen.getByTestId(
        "search-panel-saved-select",
      ) as HTMLSelectElement;
      expect(
        Array.from(select.options).map((o) => o.value),
      ).toEqual(expect.arrayContaining(["My Pages", "All Content"]));
      expect(listSavedSearches.mock.calls.length).toBe(1);
    });

    it("edit buttons stay disabled for custom URL views", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      render(
        <SearchPanel
          listSavedSearches={vi.fn().mockResolvedValue([
            {
              name: "Custom URL",
              label: "Custom URL",
              customSearch: true,
              type: "view",
            },
          ] as SearchDef[])}
          getSearchDetail={vi.fn()}
          updateSavedSearch={vi.fn()}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-select")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
        target: { value: "Custom URL" },
      });
      expect(
        (screen.getByTestId("search-panel-saved-edit") as HTMLButtonElement).disabled,
      ).toBe(true);
      expect(
        (screen.getByTestId("search-panel-saved-edit-save") as HTMLButtonElement).disabled,
      ).toBe(true);
      // Custom views keep the managed-in-Developer-Views tooltip (#9668),
      // not load-first — and not the old cannot-be-run run tooltip.
      expect(
        screen.getByTestId("search-panel-saved-edit").getAttribute("title"),
      ).toBe("Custom URL views are managed from Developer Views");
      expect(
        screen
          .getByTestId("search-panel-saved-edit-save")
          .getAttribute("title"),
      ).toBe("Custom URL views are managed from Developer Views");
    });

    it("savedSearchDisplayName trims the label and falls back to the key", () => {
      expect(savedSearchDisplayName(" My Pages ", "My Pages")).toBe("My Pages");
      expect(savedSearchDisplayName("", "My Pages")).toBe("My Pages");
      expect(savedSearchDisplayName("   ", "My Pages")).toBe("My Pages");
      expect(savedSearchDisplayName(undefined, "My Pages")).toBe("My Pages");
      expect(savedSearchDisplayName(null, "My Pages")).toBe("My Pages");
    });

    it("isStaleSavedSearchEditLoad guards token and selection moves", () => {
      expect(isStaleSavedSearchEditLoad(2, 2, "My Pages", "My Pages")).toBe(false);
      expect(isStaleSavedSearchEditLoad(1, 2, "My Pages", "My Pages")).toBe(true);
      expect(isStaleSavedSearchEditLoad(2, 2, "All Content", "My Pages")).toBe(true);
    });

    it("prepareSavedSearchEditSave refuses until loaded, merges carried rows, and refuses blank drafts", () => {
      const carried = [
        { fieldName: "sys_communityid", operator: "equal", fieldValue: "5" },
      ];
      const notLoaded = prepareSavedSearchEditSave(
        "Welcome",
        EMPTY_ADVANCED_CRITERIA,
        null,
        carried,
        "My Pages",
      );
      expect(notLoaded.error).toBe(
        "Load the saved search criteria before saving",
      );
      expect(notLoaded.fields).toEqual([]);
      const loaded = prepareSavedSearchEditSave(
        "Welcome",
        EMPTY_ADVANCED_CRITERIA,
        "My Pages",
        carried,
        "My Pages",
      );
      expect(loaded.error).toBeNull();
      expect(loaded.fields.map((r) => r.fieldName)).toEqual([
        SEARCH_FIELD_TITLE,
        "sys_communityid",
      ]);
      const blank = prepareSavedSearchEditSave(
        "",
        EMPTY_ADVANCED_CRITERIA,
        "My Pages",
        [],
        "My Pages",
      );
      expect(blank.fields).toEqual([]);
      expect(blank.error).toBe(
        "Edit the query or filters before saving criteria",
      );
      // Carried rows alone still yield a non-empty PUT payload.
      const carriedOnly = prepareSavedSearchEditSave(
        "",
        EMPTY_ADVANCED_CRITERIA,
        "My Pages",
        carried,
        "My Pages",
      );
      expect(carriedOnly.error).toBeNull();
      expect(carriedOnly.fields.map((r) => r.fieldName)).toEqual([
        "sys_communityid",
      ]);
    });

    it("a PUT settling after a picker switch reloads the catalog without stamping the new selection (#8264)", async () => {
      let resolvePut!: (updated: SearchDef) => void;
      const updateSavedSearch = vi.fn(
        () =>
          new Promise<SearchDef>((resolve) => {
            resolvePut = resolve;
          }),
      );
      const onCatalogReload = vi.fn();
      const getSearchDetail = vi.fn().mockResolvedValue({
        name: "My Pages",
        label: "My Pages",
        type: "StandardSearch",
        fields: [],
      } as SearchDef);
      const props = {
        selectedKey: "My Pages",
        selectedLabel: "My Pages",
        draft: "Welcome",
        advanced: EMPTY_ADVANCED_CRITERIA,
        setDraft: vi.fn(),
        setAdvanced: vi.fn(),
        getSearchDetail,
        updateSavedSearch,
        onCatalogReload,
      };
      const { result, rerender } = renderHook(
        (p: typeof props) => useSavedSearchEditCriteria(p),
        { initialProps: props },
      );
      await act(async () => {
        result.current.handleEditLoad();
      });
      await waitFor(() => {
        expect(result.current.canSaveCriteria).toBe(true);
      });
      act(() => {
        result.current.handleEditSave();
      });
      await waitFor(() => {
        expect(updateSavedSearch).toHaveBeenCalledTimes(1);
      });
      expect(result.current.editBusy).toBe(true);
      rerender({
        ...props,
        selectedKey: "All Content",
        selectedLabel: "All Content",
      });
      await act(async () => {
        resolvePut({
          name: "My Pages",
          label: "My Pages",
          type: "StandardSearch",
          fields: [],
        } as SearchDef);
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(result.current.editBusy).toBe(false);
      });
      expect(onCatalogReload).toHaveBeenCalledTimes(1);
      expect(result.current.editNotice).toBeNull();
      expect(result.current.editError).toBeNull();
    });

    it("hook-level save without a prior load refuses with LOAD_FIRST (#8280)", () => {
      const updateSavedSearch = vi.fn();
      const { result } = renderHook(() =>
        useSavedSearchEditCriteria({
          selectedKey: "My Pages",
          selectedLabel: "My Pages",
          draft: "Welcome",
          advanced: EMPTY_ADVANCED_CRITERIA,
          setDraft: vi.fn(),
          setAdvanced: vi.fn(),
          getSearchDetail: vi.fn(),
          updateSavedSearch,
          onCatalogReload: vi.fn(),
        }),
      );
      expect(result.current.canSaveCriteria).toBe(false);
      act(() => {
        result.current.handleEditSave();
      });
      expect(result.current.editError).toBe(
        "Load the saved search criteria before saving",
      );
      expect(updateSavedSearch).not.toHaveBeenCalled();
    });

    it("Save criteria tooltip says load-first until loaded (#8280)", async () => {
      const getSearchDetail = vi.fn().mockResolvedValue({
        name: "My Pages",
        label: "My Pages",
        type: "StandardSearch",
        fields: [],
      } as SearchDef);
      render(
        <SearchPanel
          listSavedSearches={readyEditable()}
          getSearchDetail={getSearchDetail}
          updateSavedSearch={vi.fn()}
        />,
      );
      await selectEditableRow();
      const saveButton = () =>
        screen.getByTestId("search-panel-saved-edit-save");
      expect(saveButton().getAttribute("title")).toBe(
        "Load the saved search criteria before saving",
      );
      fireEvent.click(screen.getByTestId("search-panel-saved-edit"));
      await waitFor(() => {
        expect(
          screen.getByTestId("search-panel-saved-edit-notice"),
        ).toHaveTextContent(/loaded/i);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(saveButton().getAttribute("title")).toBe(
        "Save the current filters to this saved search",
      );
    });

    it("manage dialog busy cross-locks edit controls (#8280)", async () => {
      let resolveRename!: (updated: SearchDef) => void;
      const renameSavedSearch = vi.fn(
        () =>
          new Promise<SearchDef>((resolve) => {
            resolveRename = resolve;
          }),
      );
      const getSearchDetail = vi.fn().mockResolvedValue({
        name: "My Pages",
        label: "My Pages",
        type: "StandardSearch",
        fields: [],
      } as SearchDef);
      render(
        <SearchPanel
          listSavedSearches={readyEditable()}
          getSearchDetail={getSearchDetail}
          updateSavedSearch={vi.fn()}
          renameSavedSearch={renameSavedSearch}
          deleteSavedSearch={vi.fn()}
        />,
      );
      await selectEditableRow();
      // Load first so Save criteria is enabled before the rename starts:
      // its false → true → false transition then proves the cross-lock.
      fireEvent.click(screen.getByTestId("search-panel-saved-edit"));
      await waitFor(() => {
        expect(
          screen.getByTestId("search-panel-saved-edit-notice"),
        ).toHaveTextContent(/loaded/i);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      const editButton = screen.getByTestId(
        "search-panel-saved-edit",
      ) as HTMLButtonElement;
      const saveButton = screen.getByTestId(
        "search-panel-saved-edit-save",
      ) as HTMLButtonElement;
      const select = screen.getByTestId(
        "search-panel-saved-select",
      ) as HTMLSelectElement;
      expect(editButton.disabled).toBe(false);
      expect(saveButton.disabled).toBe(false);
      fireEvent.click(screen.getByTestId("search-panel-saved-rename"));
      fireEvent.change(
        screen.getByTestId("search-panel-saved-rename-input"),
        { target: { value: "My Pages Renamed" } },
      );
      fireEvent.click(screen.getByTestId("search-panel-saved-rename-save"));
      await waitFor(() => {
        expect(renameSavedSearch).toHaveBeenCalledTimes(1);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      // Mirrors the picker lock: edit/save stay disabled while the manage
      // dialog's PUT is in flight.
      expect(editButton.disabled).toBe(true);
      expect(saveButton.disabled).toBe(true);
      expect(select.disabled).toBe(true);
      await act(async () => {
        resolveRename({
          name: "My Pages",
          label: "My Pages Renamed",
        } as SearchDef);
      });
      await waitFor(() => {
        expect(
          screen.queryByTestId("search-panel-saved-manage-dialog"),
        ).toBeNull();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(editButton.disabled).toBe(false);
      expect(saveButton.disabled).toBe(false);
      expect(select.disabled).toBe(false);
    });
  });

  describe("saved-search execute round-trip (#6420)", () => {
    async function selectSavedRow(value = "My Pages") {
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-select")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
        target: { value },
      });
    }

    it("Escape in the query input clears the draft with no POST and keeps focus", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const search = vi.fn().mockResolvedValue(makeResults(ONE_ROW));
      const { container } = render(
        <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      const input = screen.getByTestId(
        "search-panel-input",
      ) as HTMLInputElement;
      fireEvent.change(input, { target: { value: "Welcome" } });
      expect(input.value).toBe("Welcome");
      input.focus();
      fireEvent.keyDown(input, { key: "Escape" });
      expect(input.value).toBe("");
      // No POST, stays on the panel, focus is not lost to body.
      expect(search).not.toHaveBeenCalled();
      expect(screen.getByTestId("search-panel")).toBeTruthy();
      expect(document.activeElement).toBe(input);
      // An emptied draft disables Submit, so it cannot execute.
      expect(
        (screen.getByTestId("search-panel-submit") as HTMLButtonElement)
          .disabled,
      ).toBe(true);
      await renderA11yGate(container);
    });

    it("Escape clears a NUL-containing draft without POST (#6420)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const search = vi.fn().mockResolvedValue(makeResults(ONE_ROW));
      render(
        <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      const input = screen.getByTestId(
        "search-panel-input",
      ) as HTMLInputElement;
      fireEvent.change(input, { target: { value: "bad\u0000query" } });
      fireEvent.keyDown(input, { key: "Escape" });
      expect(input.value).toBe("");
      expect(search).not.toHaveBeenCalled();
      expect(screen.getByTestId("search-panel")).toBeTruthy();
      expect(screen.queryByTestId("search-panel-query-error")).toBeNull();
      expect(screen.queryByTestId("search-panel-results")).toBeNull();
    });

    it("Escape then Submit does not execute an empty query (#6420)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const search = vi.fn().mockResolvedValue(makeResults(ONE_ROW));
      render(
        <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      const input = screen.getByTestId("search-panel-input");
      fireEvent.change(input, { target: { value: "Welcome" } });
      fireEvent.keyDown(input, { key: "Escape" });
      fireEvent.click(screen.getByTestId("search-panel-submit"));
      expect(search).not.toHaveBeenCalled();
      expect(screen.queryByTestId("search-panel-loading")).toBeNull();
      expect(screen.queryByTestId("search-panel-results")).toBeNull();
      expect(screen.queryByTestId("search-panel-error")).toBeNull();
    });

    it("a non-Escape key leaves the draft alone (#6420)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const search = vi.fn().mockResolvedValue(makeResults(ONE_ROW));
      render(
        <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      const input = screen.getByTestId(
        "search-panel-input",
      ) as HTMLInputElement;
      fireEvent.change(input, { target: { value: "Welcome" } });
      fireEvent.keyDown(input, { key: "Enter" });
      expect(input.value).toBe("Welcome");
      expect(search).not.toHaveBeenCalled();
    });

    it("saved-search execute renders results and moves focus to the results region", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const executeSavedSearch = vi.fn().mockResolvedValue({
        children: ONE_ROW,
        totalCount: 1,
        startIndex: 1,
        searchName: "My Pages",
      });
      const { container } = render(
        <SearchPanel
          listSavedSearches={readyCatalog()}
          executeSavedSearch={executeSavedSearch}
        />,
      );
      await selectSavedRow();
      fireEvent.click(screen.getByTestId("search-panel-saved-run"));
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-results")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(executeSavedSearch).toHaveBeenCalledTimes(1);
      // Focus return is sane: the results region takes focus, not body.
      // The focus effect lands after the results render commits; poll it —
      // a single-shot activeElement check raced the effect under full-suite
      // load (#7338).
      await waitFor(() => {
        expect(document.activeElement).toBe(
          screen.getByTestId("search-panel-results"),
        );
        expect(document.activeElement?.tagName).not.toBe("BODY");
      });
      // The query input stays mounted as the visible focus path back.
      const input = screen.getByTestId(
        "search-panel-input",
      ) as HTMLInputElement;
      expect(input.disabled).toBe(false);
      input.focus();
      expect(document.activeElement).toBe(input);
      await renderA11yGate(container);
    });

    it.each([400, 403, 404])(
      "execute HTTP %i names the failure and keeps prior rows",
      { timeout: SEARCH_PANEL_TEST_TIMEOUT },
      async (httpStatus) => {
        const executeSavedSearch = vi
          .fn()
          .mockResolvedValueOnce({
            children: ONE_ROW,
            totalCount: 1,
            startIndex: 1,
            searchName: "My Pages",
          })
          .mockRejectedValueOnce({
            status: httpStatus,
            statusText: "Refused",
            body: null,
          });
        const { container } = render(
          <SearchPanel
            listSavedSearches={readyCatalog()}
            executeSavedSearch={executeSavedSearch}
          />,
        );
        await selectSavedRow();
        fireEvent.click(screen.getByTestId("search-panel-saved-run"));
        await waitFor(() => {
          expect(screen.getByTestId("search-panel-results")).toBeTruthy();
        },
          { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
        );
        expect(
          screen.getAllByTestId("search-panel-result-row"),
        ).toHaveLength(1);
        // Second execute fails: the error names the status and the prior
        // row stays on screen with Retry available.
        fireEvent.click(screen.getByTestId("search-panel-saved-run"));
        await waitFor(() => {
          expect(
            screen.getByTestId("search-panel-error").textContent,
          ).toMatch(new RegExp(`HTTP ${httpStatus}`));
        },
          { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
        );
        expect(screen.getByTestId("search-panel-retry")).toBeTruthy();
        expect(
          screen.getAllByTestId("search-panel-result-row"),
        ).toHaveLength(1);
        expect(screen.getByTestId("search-panel-results")).toBeTruthy();
        await renderA11yGate(container);
      },
    );

    it("free-text error keeps prior rows with Retry (#6420)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      let attempt = 0;
      const search = vi.fn().mockImplementation(() => {
        attempt += 1;
        if (attempt === 2) {
          return Promise.reject({ status: 403, statusText: "Forbidden", body: null });
        }
        return Promise.resolve(makeResults(ONE_ROW));
      });
      render(
        <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      const input = screen.getByTestId("search-panel-input");
      fireEvent.change(input, { target: { value: "Welcome" } });
      fireEvent.click(screen.getByTestId("search-panel-submit"));
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-results")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.click(screen.getByTestId("search-panel-submit"));
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-error")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(
        screen.getByTestId("search-panel-error").textContent,
      ).toMatch(/HTTP 403/);
      expect(
        screen.getAllByTestId("search-panel-result-row"),
      ).toHaveLength(1);
      fireEvent.click(screen.getByTestId("search-panel-retry"));
      await waitFor(() => {
        expect(screen.queryByTestId("search-panel-error")).toBeNull();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
    });

    it("execute failure with no prior rows shows only the error (#6420)", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const executeSavedSearch = vi.fn().mockRejectedValue({
        status: 404,
        statusText: "Not Found",
        body: null,
      });
      render(
        <SearchPanel
          listSavedSearches={readyCatalog()}
          executeSavedSearch={executeSavedSearch}
        />,
      );
      await selectSavedRow();
      fireEvent.click(screen.getByTestId("search-panel-saved-run"));
      await waitFor(() => {
        expect(
          screen.getByTestId("search-panel-error").textContent,
        ).toMatch(/HTTP 404/);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(screen.queryByTestId("search-panel-results")).toBeNull();
      expect(screen.queryByTestId("search-panel-result-row")).toBeNull();
    });
  });

  describe("pagination + advanced criteria + save-as-saved-search (#8112)", () => {
    function rows(ids: number[]): PSItemProperties[] {
      return ids.map((id) => ({
        id: String(id),
        title: `Item ${id}`,
        folderPath: "/Sites/Foo",
        type: "page",
      }));
    }

    async function submitQuery(query = "Welcome") {
      fireEvent.change(screen.getByTestId("search-panel-input"), {
        target: { value: query },
      });
      fireEvent.click(screen.getByTestId("search-panel-submit"));
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-results")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
    }

    async function submitQueryExpectingEmpty(query = "Welcome") {
      fireEvent.change(screen.getByTestId("search-panel-input"), {
        target: { value: query },
      });
      fireEvent.click(screen.getByTestId("search-panel-submit"));
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
    }

    it("pager math helpers follow the 1-based server contract", () => {
      expect(searchPageSize(undefined)).toBe(25);
      expect(searchPageSize(0)).toBe(25);
      expect(searchPageSize(10)).toBe(10);
      expect(searchResultsStartIndex({ children: [], totalCount: 0, startIndex: 0 })).toBe(1);
      expect(searchResultsStartIndex({ children: [], totalCount: 0, startIndex: 26 })).toBe(26);
      expect(searchResultsHasPreviousPage(1)).toBe(false);
      expect(searchResultsHasPreviousPage(26)).toBe(true);
      expect(
        searchResultsHasNextPage({ children: rows([1]), totalCount: 1, startIndex: 1 }, 25),
      ).toBe(false);
      expect(
        searchResultsHasNextPage({ children: rows([1]), totalCount: 2, startIndex: 1 }, 25),
      ).toBe(true);
      expect(searchResultsPageNumber(1, 25)).toBe(1);
      expect(searchResultsPageNumber(26, 25)).toBe(2);
      expect(searchResultsTotalPages(60, 25)).toBe(3);
      expect(searchResultsTotalPages(undefined, 25)).toBeUndefined();
    });

    it("blank advanced drafts build no searchFields map", () => {
      expect(buildAdvancedSearchFields(EMPTY_ADVANCED_CRITERIA)).toBeUndefined();
      expect(
        buildAdvancedSearchFields({
          ...EMPTY_ADVANCED_CRITERIA,
          contentType: "  ",
          author: "alice",
        }),
      ).toEqual({ [SEARCH_FIELD_AUTHOR]: "alice" });
    });

    it("buildSavedSearchFields encodes query + structured rows", () => {
      const fields = buildSavedSearchFields("Welcome", {
        ...EMPTY_ADVANCED_CRITERIA,
        contentType: "percPage",
        workflowState: "Live",
      });
      expect(fields.map((f) => f.fieldName)).toEqual([
        SEARCH_FIELD_TITLE,
        SEARCH_FIELD_CONTENT_TYPE,
        SEARCH_FIELD_WORKFLOW_STATE,
      ]);
      expect(fields[0]).toMatchObject({ operator: "like", fieldValue: "Welcome" });
      expect(fields[1]).toMatchObject({ operator: "equal", fieldValue: "percPage" });
      expect(buildSavedSearchFields("  ", EMPTY_ADVANCED_CRITERIA)).toEqual([]);
    });

    it("full first page shows Next + page indicator and fetches the next page", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const page1 = rows(Array.from({ length: 25 }, (_, i) => i + 1));
      const page2 = rows([26]);
      const search = vi
        .fn()
        .mockResolvedValueOnce({ children: page1, totalCount: 26, startIndex: 1 })
        .mockResolvedValueOnce({ children: page2, totalCount: 26, startIndex: 26 })
        .mockResolvedValue({ children: page1, totalCount: 26, startIndex: 1 });
      const { container } = render(
        <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      await submitQuery();
      expect(search.mock.calls[0]?.[0]).toMatchObject({
        query: "Welcome",
        startIndex: 1,
        maxResults: 25,
      });
      // First of two pages: Next only, "Page 1 of 2", total named.
      expect(screen.queryByTestId("search-panel-previous")).toBeNull();
      expect(screen.getByTestId("search-panel-next")).toBeTruthy();
      expect(screen.getByTestId("search-panel-page-indicator")).toHaveTextContent("Page 1 of 2");
      expect(screen.getByTestId("search-panel-total-count")).toHaveTextContent("26");
      fireEvent.click(screen.getByTestId("search-panel-next"));
      await waitFor(() => {
        expect(search).toHaveBeenCalledTimes(2);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(search.mock.calls[1]?.[0]).toMatchObject({ startIndex: 26 });
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-page-indicator")).toHaveTextContent("Page 2 of 2");
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      // Last page: Previous only.
      expect(screen.getByTestId("search-panel-previous")).toBeTruthy();
      expect(screen.queryByTestId("search-panel-next")).toBeNull();
      fireEvent.click(screen.getByTestId("search-panel-previous"));
      await waitFor(() => {
        expect(search).toHaveBeenCalledTimes(3);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(search.mock.calls[2]?.[0]).toMatchObject({ startIndex: 1 });
      await renderA11yGate(container);
    });

    it("single short page shows no pager", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const search = vi.fn().mockResolvedValue(makeResults(ONE_ROW));
      render(
        <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      await submitQuery();
      expect(screen.queryByTestId("search-panel-pager")).toBeNull();
    });

    it("structured filters merge into the search criteria", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const search = vi.fn().mockResolvedValue(makeResults([]));
      render(
        <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-filter-folder"), {
        target: { value: "/Sites/Foo" },
      });
      fireEvent.change(screen.getByTestId("search-panel-filter-content-type"), {
        target: { value: "percPage" },
      });
      fireEvent.change(screen.getByTestId("search-panel-filter-workflow-state"), {
        target: { value: "Live" },
      });
      fireEvent.change(screen.getByTestId("search-panel-filter-author"), {
        target: { value: "alice" },
      });
      fireEvent.change(screen.getByTestId("search-panel-filter-created-from"), {
        target: { value: "2026-01-01" },
      });
      fireEvent.change(screen.getByTestId("search-panel-filter-created-to"), {
        target: { value: "2026-01-31" },
      });
      fireEvent.change(screen.getByTestId("search-panel-filter-modified-from"), {
        target: { value: "2026-02-01" },
      });
      fireEvent.change(screen.getByTestId("search-panel-filter-modified-to"), {
        target: { value: "2026-02-28" },
      });
      await submitQueryExpectingEmpty();
      expect(search).toHaveBeenCalledTimes(1);
      const criteria = search.mock.calls[0]?.[0];
      expect(criteria.folderPath).toBe("//Sites/Foo");
      expect(criteria.searchFields).toEqual({
        [SEARCH_FIELD_CONTENT_TYPE]: "percPage",
        [SEARCH_FIELD_WORKFLOW_STATE]: "Live",
        [SEARCH_FIELD_AUTHOR]: "alice",
      });
      expect(criteria).toMatchObject({
        createdFrom: "2026-01-01",
        createdTo: "2026-01-31",
        modifiedFrom: "2026-02-01",
        modifiedTo: "2026-02-28",
      });
    });

    it("blank filter drafts are omitted and the host folder stays", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const search = vi.fn().mockResolvedValue(makeResults([]));
      render(
        <SearchPanel
          search={search}
          listSavedSearches={emptyCatalog()}
          initialCriteria={{ folderPath: "/Sites" }}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      await submitQueryExpectingEmpty();
      const criteria = search.mock.calls[0]?.[0];
      expect(criteria.folderPath).toBe("//Sites");
      expect(criteria.searchFields ?? {}).toEqual({});
    });

    it("Enter in a filter input submits with the current drafts", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const search = vi.fn().mockResolvedValue(makeResults([]));
      render(
        <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-input"), {
        target: { value: "Welcome" },
      });
      fireEvent.change(screen.getByTestId("search-panel-filter-author"), {
        target: { value: "alice" },
      });
      fireEvent.keyDown(screen.getByTestId("search-panel-filter-author"), {
        key: "Enter",
      });
      await waitFor(() => {
        expect(search).toHaveBeenCalledTimes(1);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(search.mock.calls[0]?.[0]).toMatchObject({
        query: "Welcome",
        searchFields: { [SEARCH_FIELD_AUTHOR]: "alice" },
      });
    });

    it("Enter in a filter input never fires while loading", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      let resolveSearch!: (results: PSSearchResults) => void;
      const search = vi
        .fn()
        .mockImplementation(
          () =>
            new Promise<PSSearchResults>((res) => {
              resolveSearch = res;
            }),
        );
      render(
        <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-input"), {
        target: { value: "Welcome" },
      });
      fireEvent.click(screen.getByTestId("search-panel-submit"));
      expect(await screen.findByTestId("search-panel-loading", undefined, { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT })).toBeTruthy();
      // A second Enter while the first request is in flight is dropped.
      fireEvent.keyDown(screen.getByTestId("search-panel-filter-author"), {
        key: "Enter",
      });
      expect(search).toHaveBeenCalledTimes(1);
      resolveSearch(makeResults(ONE_ROW));
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-results")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(search).toHaveBeenCalledTimes(1);
    });

    it("Enter in a filter input with a blank query is a no-op", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const search = vi.fn().mockResolvedValue(makeResults(ONE_ROW));
      render(
        <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      await submitQuery();
      expect(search).toHaveBeenCalledTimes(1);
      // Escape clears the draft; Enter must not wipe the shown rows.
      fireEvent.keyDown(screen.getByTestId("search-panel-input"), {
        key: "Escape",
      });
      fireEvent.keyDown(screen.getByTestId("search-panel-filter-author"), {
        key: "Enter",
      });
      expect(search).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("search-panel-results")).toBeTruthy();
      expect(screen.queryByTestId("search-panel-empty")).toBeNull();
    });

    it("pager rebases on the server-clamped startIndex", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const page1 = rows(Array.from({ length: 25 }, (_, i) => i + 1));
      const search = vi
        .fn()
        .mockResolvedValueOnce({ children: page1, totalCount: 26, startIndex: 1 })
        // Items vanished between turns: the server clamps page 2 back to page 1.
        .mockResolvedValue({ children: page1, totalCount: 26, startIndex: 1 });
      render(
        <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      await submitQuery();
      expect(screen.getByTestId("search-panel-page-indicator")).toHaveTextContent("Page 1 of 2");
      fireEvent.click(screen.getByTestId("search-panel-next"));
      await waitFor(() => {
        expect(search).toHaveBeenCalledTimes(2);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(search.mock.calls[1]?.[0]).toMatchObject({ startIndex: 26 });
      // The clamped response re-shows page 1; the next turn computes from
      // the shown page (26), not the requested one doubled (51).
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-page-indicator")).toHaveTextContent("Page 1 of 2");
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.click(screen.getByTestId("search-panel-next"));
      await waitFor(() => {
        expect(search).toHaveBeenCalledTimes(3);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(search.mock.calls[2]?.[0]).toMatchObject({ startIndex: 26 });
    });

    it("running a saved search closes the save dialog", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const search = vi.fn().mockResolvedValue(makeResults(ONE_ROW));
      const executeSavedSearch = vi.fn().mockResolvedValue({
        children: ONE_ROW,
        totalCount: 1,
        startIndex: 1,
      });
      render(
        <SearchPanel
          search={search}
          listSavedSearches={readyCatalog()}
          executeSavedSearch={executeSavedSearch}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-select")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      await submitQuery();
      fireEvent.click(screen.getByTestId("search-panel-save-open"));
      expect(screen.getByTestId("search-panel-save-dialog")).toBeTruthy();
      fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
        target: { value: "My Pages" },
      });
      fireEvent.click(screen.getByTestId("search-panel-saved-run"));
      await waitFor(() => {
        expect(screen.queryByTestId("search-panel-save-dialog")).toBeNull();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
    });

    it("save stays disabled before any ad-hoc run", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      render(
        <SearchPanel
          search={vi.fn().mockResolvedValue(makeResults(ONE_ROW))}
          listSavedSearches={emptyCatalog()}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(
        (screen.getByTestId("search-panel-save-open") as HTMLButtonElement).disabled,
      ).toBe(true);
    });

    it("invalid names are refused without POST; success stores field rows and reloads the catalog", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const search = vi.fn().mockResolvedValue(makeResults(ONE_ROW));
      const createSavedSearch = vi.fn().mockResolvedValue({
        name: "MySearch",
        label: "My Search",
      });
      const listSavedSearches = emptyCatalog();
      const { container } = render(
        <SearchPanel
          search={search}
          listSavedSearches={listSavedSearches}
          createSavedSearch={createSavedSearch}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      await submitQuery();
      fireEvent.click(screen.getByTestId("search-panel-save-open"));
      expect(screen.getByTestId("search-panel-save-dialog")).toBeTruthy();
      // Blank name: confirm stays disabled, no POST.
      expect(
        (screen.getByTestId("search-panel-save-confirm") as HTMLButtonElement).disabled,
      ).toBe(true);
      // Invalid name (whitespace refused by isValidSearchName): error, no POST.
      fireEvent.change(screen.getByTestId("search-panel-save-name"), {
        target: { value: "has space" },
      });
      fireEvent.click(screen.getByTestId("search-panel-save-confirm"));
      expect(await screen.findByTestId("search-panel-save-error")).toBeTruthy();
      expect(createSavedSearch).not.toHaveBeenCalled();
      // Valid name + label: POSTs a StandardSearch with field rows.
      fireEvent.change(screen.getByTestId("search-panel-save-name"), {
        target: { value: "MySearch" },
      });
      fireEvent.change(screen.getByTestId("search-panel-save-label"), {
        target: { value: "My Search" },
      });
      fireEvent.click(screen.getByTestId("search-panel-save-confirm"));
      await waitFor(() => {
        expect(createSavedSearch).toHaveBeenCalledTimes(1);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      const body = createSavedSearch.mock.calls[0]?.[0];
      expect(body.name).toBe("MySearch");
      expect(body.label).toBe("My Search");
      expect(body.type).toBe("StandardSearch");
      expect(body.fields?.[0]).toMatchObject({
        fieldName: SEARCH_FIELD_TITLE,
        operator: "like",
        fieldValue: "Welcome",
      });
      // Success closes the dialog, names the row, and reloads the catalog.
      await waitFor(() => {
        expect(screen.queryByTestId("search-panel-save-dialog")).toBeNull();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(screen.getByTestId("search-panel-save-notice")).toHaveTextContent("MySearch");
      expect(listSavedSearches.mock.calls.length).toBeGreaterThan(1);
      await renderA11yGate(container);
    });

    it("save transport failure stays on the dialog", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const search = vi.fn().mockResolvedValue(makeResults(ONE_ROW));
      const createSavedSearch = vi.fn().mockRejectedValue({
        status: 409,
        statusText: "Conflict",
        body: null,
      });
      render(
        <SearchPanel
          search={search}
          listSavedSearches={emptyCatalog()}
          createSavedSearch={createSavedSearch}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      await submitQuery();
      fireEvent.click(screen.getByTestId("search-panel-save-open"));
      fireEvent.change(screen.getByTestId("search-panel-save-name"), {
        target: { value: "MySearch" },
      });
      fireEvent.click(screen.getByTestId("search-panel-save-confirm"));
      await waitFor(() => {
        expect(
          screen.getByTestId("search-panel-save-error").textContent,
        ).toMatch(/HTTP 409/);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      // The dialog stays open; the catalog is untouched.
      expect(screen.getByTestId("search-panel-save-dialog")).toBeTruthy();
      expect(screen.queryByTestId("search-panel-save-notice")).toBeNull();
    });

    it("Escape dismisses the save dialog with no transport", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const search = vi.fn().mockResolvedValue(makeResults(ONE_ROW));
      const createSavedSearch = vi.fn();
      render(
        <SearchPanel
          search={search}
          listSavedSearches={emptyCatalog()}
          createSavedSearch={createSavedSearch}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      await submitQuery();
      fireEvent.click(screen.getByTestId("search-panel-save-open"));
      expect(screen.getByTestId("search-panel-save-dialog")).toBeTruthy();
      fireEvent.keyDown(window, { key: "Escape" });
      await waitFor(() => {
        expect(screen.queryByTestId("search-panel-save-dialog")).toBeNull();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(createSavedSearch).not.toHaveBeenCalled();
    });

    it("saved-search pages pass startIndex/maxResults to execute", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const page1 = rows(Array.from({ length: 25 }, (_, i) => i + 1));
      const page2 = rows([26]);
      const executeSavedSearch = vi
        .fn()
        .mockResolvedValueOnce({ children: page1, totalCount: 26, startIndex: 1 })
        .mockResolvedValue({ children: page2, totalCount: 26, startIndex: 26 });
      render(
        <SearchPanel
          listSavedSearches={readyCatalog()}
          executeSavedSearch={executeSavedSearch}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-select")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
        target: { value: "My Pages" },
      });
      fireEvent.click(screen.getByTestId("search-panel-saved-run"));
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-next")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(executeSavedSearch.mock.calls[0]?.[1]).toMatchObject({
        startIndex: 1,
        maxResults: 25,
      });
      fireEvent.click(screen.getByTestId("search-panel-next"));
      await waitFor(() => {
        expect(executeSavedSearch).toHaveBeenCalledTimes(2);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      // The saved execute override carries the next page offset.
      expect(executeSavedSearch.mock.calls[1]?.[0]).toBe("My Pages");
      expect(executeSavedSearch.mock.calls[1]?.[1]).toMatchObject({
        startIndex: 26,
        maxResults: 25,
      });
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-page-indicator")).toHaveTextContent("Page 2 of 2");
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
    });

    it("failed page turn keeps prior rows and Retry re-issues the failed page", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const page1 = rows(Array.from({ length: 25 }, (_, i) => i + 1));
      const page2 = rows([26]);
      const search = vi
        .fn()
        .mockResolvedValueOnce({ children: page1, totalCount: 30, startIndex: 1 })
        .mockRejectedValueOnce({ status: 500, statusText: "Server Error", body: null })
        .mockResolvedValue({ children: page2, totalCount: 30, startIndex: 26 });
      render(
        <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      await submitQuery();
      expect(screen.getByTestId("search-panel-next")).toBeTruthy();
      // The Next turn fails: the error names the status and prior rows stay.
      fireEvent.click(screen.getByTestId("search-panel-next"));
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-error").textContent).toMatch(/HTTP 500/);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(screen.getAllByTestId("search-panel-result-row")).toHaveLength(25);
      // Retry re-issues the failed page offset, not page 1.
      fireEvent.click(screen.getByTestId("search-panel-retry"));
      await waitFor(() => {
        expect(search).toHaveBeenCalledTimes(3);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(search.mock.calls[2]?.[0]).toMatchObject({ startIndex: 26 });
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-page-indicator")).toHaveTextContent("Page 2 of 2");
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
    });

    it("empty page past page 1 still offers Previous", { timeout: SEARCH_PANEL_TEST_TIMEOUT }, async () => {
      const page1 = rows(Array.from({ length: 25 }, (_, i) => i + 1));
      const search = vi
        .fn()
        .mockResolvedValueOnce({ children: page1, totalCount: 26, startIndex: 1 })
        .mockResolvedValue({ children: [], totalCount: 26, startIndex: 26 });
      render(
        <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      await submitQuery();
      fireEvent.click(screen.getByTestId("search-panel-next"));
      await waitFor(() => {
        expect(screen.getByTestId("search-panel-empty")).toBeTruthy();
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      // Stranded-page guard: the empty message renders with a way back.
      expect(screen.getByTestId("search-panel-previous")).toBeTruthy();
      expect(screen.queryByTestId("search-panel-next")).toBeNull();
      fireEvent.click(screen.getByTestId("search-panel-previous"));
      await waitFor(() => {
        expect(search).toHaveBeenCalledTimes(3);
      },
        { timeout: SEARCH_PANEL_ROUND_TRIP_TIMEOUT },
      );
      expect(search.mock.calls[2]?.[0]).toMatchObject({ startIndex: 1 });
    });
  });
});
