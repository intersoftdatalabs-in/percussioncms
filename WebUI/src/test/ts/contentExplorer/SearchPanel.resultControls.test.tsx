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
 * Search panel sort / direction / page-size + select-all controls
 * (#9713 / parent #4530).
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  PSItemProperties,
  PSSearchResults,
} from "../../../main/ts/api/contentExplorer/types";
import type { SearchDef } from "../../../main/ts/api/developer/types";
import { SearchPanel } from "../../../main/ts/contentExplorer/SearchPanel";
import { renderA11yGate } from "./a11y";

const ROUND_TRIP_TIMEOUT = 15_000;
const TEST_TIMEOUT = 30_000;

function rowsOf(count: number, start = 1): PSItemProperties[] {
  return Array.from({ length: count }, (_, i) => ({
    id: String(start + i),
    title: `Result ${start + i}`,
    folderPath: "/Sites/Demo",
    type: "page",
  }));
}

function emptyCatalog() {
  return vi.fn().mockResolvedValue([] as SearchDef[]);
}

describe("SearchPanel result sort + page-size controls (#9713)", () => {
  it(
    "changes sort column, direction and page size from page 1 preserving the query",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page1 = rowsOf(25);
      const page2 = rowsOf(10, 26);
      const search = vi
        .fn()
        .mockResolvedValueOnce({
          children: page1,
          totalCount: 60,
          startIndex: 1,
        })
        .mockResolvedValue({
          children: page2,
          totalCount: 60,
          startIndex: 26,
        });
      const { container } = render(
        <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
      );
      fireEvent.change(screen.getByTestId("search-panel-input"), {
        target: { value: "demo" },
      });
      fireEvent.click(screen.getByTestId("search-panel-submit"));
      await waitFor(
        () => expect(search).toHaveBeenCalledTimes(1),
        { timeout: ROUND_TRIP_TIMEOUT },
      );
      expect(search.mock.calls[0]?.[0]).toMatchObject({
        query: "demo",
        startIndex: 1,
        maxResults: 25,
        sortColumn: undefined,
        sortOrder: undefined,
      });

      // Turn to page 2 first so the next change proves the page-1 reset.
      await waitFor(
        () => expect(screen.getByTestId("search-panel-next")).toBeTruthy(),
        { timeout: ROUND_TRIP_TIMEOUT },
      );
      fireEvent.click(screen.getByTestId("search-panel-next"));
      await waitFor(
        () => expect(search).toHaveBeenCalledTimes(2),
        { timeout: ROUND_TRIP_TIMEOUT },
      );
      expect(search.mock.calls[1]?.[0]).toMatchObject({ startIndex: 26 });

      // Sort column change: re-issues the query at page 1 with sys_title asc.
      search.mockResolvedValue({
        children: page1,
        totalCount: 60,
        startIndex: 1,
      });
      fireEvent.change(screen.getByTestId("search-panel-sort-column"), {
        target: { value: "sys_title" },
      });
      await waitFor(
        () => expect(search).toHaveBeenCalledTimes(3),
        { timeout: ROUND_TRIP_TIMEOUT },
      );
      expect(search.mock.calls[2]?.[0]).toMatchObject({
        query: "demo",
        startIndex: 1,
        maxResults: 25,
        sortColumn: "sys_title",
        sortOrder: "asc",
      });

      // Direction change: same column, desc, still page 1.
      fireEvent.change(screen.getByTestId("search-panel-sort-order"), {
        target: { value: "desc" },
      });
      await waitFor(
        () => expect(search).toHaveBeenCalledTimes(4),
        { timeout: ROUND_TRIP_TIMEOUT },
      );
      expect(search.mock.calls[3]?.[0]).toMatchObject({
        query: "demo",
        startIndex: 1,
        sortColumn: "sys_title",
        sortOrder: "desc",
      });

      // Page-size change: maxResults 50, sort preserved, page 1.
      fireEvent.change(screen.getByTestId("search-panel-page-size"), {
        target: { value: "50" },
      });
      await waitFor(
        () => expect(search).toHaveBeenCalledTimes(5),
        { timeout: ROUND_TRIP_TIMEOUT },
      );
      expect(search.mock.calls[4]?.[0]).toMatchObject({
        query: "demo",
        startIndex: 1,
        maxResults: 50,
        sortColumn: "sys_title",
        sortOrder: "desc",
      });

      // Clearing the sort column drops the sort params again.
      fireEvent.change(screen.getByTestId("search-panel-sort-column"), {
        target: { value: "" },
      });
      await waitFor(
        () => expect(search).toHaveBeenCalledTimes(6),
        { timeout: ROUND_TRIP_TIMEOUT },
      );
      expect(search.mock.calls[5]?.[0]).toMatchObject({
        query: "demo",
        startIndex: 1,
        maxResults: 50,
      });
      expect(search.mock.calls[5]?.[0]?.sortColumn).toBeUndefined();
      expect(search.mock.calls[5]?.[0]?.sortOrder).toBeUndefined();
      await renderA11yGate(container);
    },
  );

  it(
    "saved-search reruns carry the chosen sort and page size from page 1",
    { timeout: TEST_TIMEOUT },
    async () => {
      const executeSavedSearch = vi
        .fn()
        .mockResolvedValueOnce({
          children: rowsOf(25),
          totalCount: 60,
          startIndex: 1,
          searchName: "My Pages",
        })
        .mockResolvedValue({
          children: rowsOf(50),
          totalCount: 60,
          startIndex: 1,
          searchName: "My Pages",
        });
      render(
        <SearchPanel
          listSavedSearches={vi.fn().mockResolvedValue([
            { name: "My Pages", label: "My Pages", userSearch: true },
          ])}
          executeSavedSearch={executeSavedSearch}
        />,
      );
      await waitFor(
        () => expect(screen.getByTestId("search-panel-saved-select")).toBeTruthy(),
        { timeout: ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
        target: { value: "My Pages" },
      });
      fireEvent.click(screen.getByTestId("search-panel-saved-run"));
      await waitFor(
        () => expect(screen.getByTestId("search-panel-results")).toBeTruthy(),
        { timeout: ROUND_TRIP_TIMEOUT },
      );
      expect(executeSavedSearch.mock.calls[0]?.[1]).toMatchObject({
        startIndex: 1,
        maxResults: 25,
      });
      expect(executeSavedSearch.mock.calls[0]?.[1]?.sortColumn).toBeUndefined();

      fireEvent.change(screen.getByTestId("search-panel-sort-column"), {
        target: { value: "sys_contenttypename" },
      });
      await waitFor(
        () => expect(executeSavedSearch).toHaveBeenCalledTimes(2),
        { timeout: ROUND_TRIP_TIMEOUT },
      );
      expect(executeSavedSearch.mock.calls[1]?.[0]).toBe("My Pages");
      expect(executeSavedSearch.mock.calls[1]?.[1]).toMatchObject({
        startIndex: 1,
        maxResults: 25,
        sortColumn: "sys_contenttypename",
        sortOrder: "asc",
      });

      fireEvent.change(screen.getByTestId("search-panel-page-size"), {
        target: { value: "100" },
      });
      await waitFor(
        () => expect(executeSavedSearch).toHaveBeenCalledTimes(3),
        { timeout: ROUND_TRIP_TIMEOUT },
      );
      expect(executeSavedSearch.mock.calls[2]?.[1]).toMatchObject({
        startIndex: 1,
        maxResults: 100,
        sortColumn: "sys_contenttypename",
        sortOrder: "asc",
      });
    },
  );

  it(
    "select all checks every visible result and clears selection on a second click",
    { timeout: TEST_TIMEOUT },
    async () => {
      const search = vi.fn().mockResolvedValue({
        children: rowsOf(3),
        totalCount: 3,
        startIndex: 1,
      } satisfies PSSearchResults);
      const onToggleSelectItem = vi.fn();
      const { rerender } = render(
        <SearchPanel
          search={search}
          listSavedSearches={emptyCatalog()}
          selectedItemIds={new Set<string>()}
          onToggleSelectItem={onToggleSelectItem}
          onSelectItem={() => undefined}
          onItemContextMenu={() => undefined}
        />,
      );
      fireEvent.change(screen.getByTestId("search-panel-input"), {
        target: { value: "demo" },
      });
      fireEvent.click(screen.getByTestId("search-panel-submit"));
      await waitFor(
        () => expect(screen.getByTestId("search-panel-results")).toBeTruthy(),
        { timeout: ROUND_TRIP_TIMEOUT },
      );
      const selectAll = screen.getByTestId(
        "search-panel-select-all",
      ) as HTMLInputElement;
      expect(selectAll.checked).toBe(false);
      expect(selectAll).toHaveAttribute(
        "aria-label",
        "Select all items on this page",
      );

      // Partial selection shows the mixed state.
      rerender(
        <SearchPanel
          search={search}
          listSavedSearches={emptyCatalog()}
          selectedItemIds={new Set(["1"])}
          onToggleSelectItem={onToggleSelectItem}
          onSelectItem={() => undefined}
          onItemContextMenu={() => undefined}
        />,
      );
      expect(
        (screen.getByTestId("search-panel-select-all") as HTMLInputElement)
          .indeterminate,
      ).toBe(true);

      // Every row checked: the control offers Clear all.
      const allKeys = new Set(["1", "2", "3"]);
      rerender(
        <SearchPanel
          search={search}
          listSavedSearches={emptyCatalog()}
          selectedItemIds={allKeys}
          onToggleSelectItem={onToggleSelectItem}
          onSelectItem={() => undefined}
          onItemContextMenu={() => undefined}
        />,
      );
      const checkedAll = screen.getByTestId(
        "search-panel-select-all",
      ) as HTMLInputElement;
      expect(checkedAll.checked).toBe(true);
      expect(checkedAll).toHaveAttribute(
        "aria-label",
        "Clear all items on this page",
      );
      fireEvent.click(checkedAll);
      expect(
        onToggleSelectItem.mock.calls.map(([item, next]) => [
          (item as { id?: string }).id,
          next,
        ]),
      ).toEqual([
        ["1", false],
        ["2", false],
        ["3", false],
      ]);

      // Unchecked control checks all visible rows.
      rerender(
        <SearchPanel
          search={search}
          listSavedSearches={emptyCatalog()}
          selectedItemIds={new Set<string>()}
          onToggleSelectItem={onToggleSelectItem}
          onSelectItem={() => undefined}
          onItemContextMenu={() => undefined}
        />,
      );
      fireEvent.click(screen.getByTestId("search-panel-select-all"));
      expect(
        onToggleSelectItem.mock.calls
          .slice(3)
          .map(([item, next]) => [(item as { id?: string }).id, next]),
      ).toEqual([
        ["1", true],
        ["2", true],
        ["3", true],
      ]);
    },
  );
});
