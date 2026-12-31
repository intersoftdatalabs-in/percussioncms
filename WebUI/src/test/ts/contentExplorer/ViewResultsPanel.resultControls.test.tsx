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
 * View results sort / direction / page-size + select-all controls
 * (#9713 / parent #4530).
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ViewResultsPanel } from "../../../main/ts/contentExplorer/ViewResultsPanel";
import { renderA11yGate } from "./a11y";

function rowsOf(count: number, start = 1) {
  return Array.from({ length: count }, (_, i) => ({
    id: String(start + i),
    title: `Row ${start + i}`,
    folderPath: "/Sites/Demo",
    type: "page",
  }));
}

describe("ViewResultsPanel result sort + page-size controls (#9713)", () => {
  it("renders active sort/page values and delegates changes to the host", async () => {
    const onSortChange = vi.fn();
    const onPageSizeChange = vi.fn();
    const { container } = render(
      <ViewResultsPanel
        status={{
          kind: "ready",
          label: "All Content",
          results: { children: rowsOf(2), totalCount: 2, startIndex: 1 },
        }}
        sortColumn="sys_title"
        sortOrder="asc"
        pageSize={25}
        onSortChange={onSortChange}
        onPageSizeChange={onPageSizeChange}
      />,
    );
    const column = screen.getByTestId(
      "explorer-view-results-sort-column",
    ) as HTMLSelectElement;
    const order = screen.getByTestId(
      "explorer-view-results-sort-order",
    ) as HTMLSelectElement;
    const size = screen.getByTestId(
      "explorer-view-results-page-size",
    ) as HTMLSelectElement;
    expect(column.value).toBe("sys_title");
    expect(order.value).toBe("asc");
    expect(size.value).toBe("25");

    fireEvent.change(column, { target: { value: "sys_contenttypename" } });
    expect(onSortChange).toHaveBeenCalledWith({
      sortColumn: "sys_contenttypename",
      sortOrder: "asc",
    });
    fireEvent.change(order, { target: { value: "desc" } });
    expect(onSortChange).toHaveBeenCalledWith({
      sortColumn: "sys_title",
      sortOrder: "desc",
    });
    fireEvent.change(size, { target: { value: "100" } });
    expect(onPageSizeChange).toHaveBeenCalledWith(100);
    await renderA11yGate(container);
  });

  it("uses the active page size for the Next / Previous pager", () => {
    const onNextPage = vi.fn();
    const { rerender } = render(
      <ViewResultsPanel
        status={{
          kind: "ready",
          label: "All Content",
          startIndex: 1,
          results: { children: rowsOf(25), totalCount: 60, startIndex: 1 },
        }}
        pageSize={25}
        onNextPage={onNextPage}
      />,
    );
    expect(screen.getByTestId("explorer-view-results-next")).toBeInTheDocument();
    rerender(
      <ViewResultsPanel
        status={{
          kind: "ready",
          label: "All Content",
          startIndex: 1,
          results: { children: rowsOf(25), totalCount: 60, startIndex: 1 },
        }}
        pageSize={100}
        onNextPage={onNextPage}
      />,
    );
    // totalCount still says more rows remain at page size 100.
    expect(screen.getByTestId("explorer-view-results-next")).toBeInTheDocument();
    rerender(
      <ViewResultsPanel
        status={{
          kind: "ready",
          label: "All Content",
          startIndex: 1,
          results: { children: rowsOf(25), totalCount: undefined, startIndex: 1 },
        }}
        pageSize={25}
        onNextPage={onNextPage}
      />,
    );
    // Without a server total, 25 rows fill a 25-row page so Next appears.
    expect(screen.getByTestId("explorer-view-results-next")).toBeInTheDocument();
    rerender(
      <ViewResultsPanel
        status={{
          kind: "ready",
          label: "All Content",
          startIndex: 1,
          results: { children: rowsOf(25), totalCount: undefined, startIndex: 1 },
        }}
        pageSize={50}
        onNextPage={onNextPage}
      />,
    );
    // The same 25 rows do not fill a 50-row page: no Next.
    expect(screen.queryByTestId("explorer-view-results-next")).toBeNull();
  });

  it("disables sort/page selects while the view is loading", () => {
    render(
      <ViewResultsPanel
        status={{ kind: "loading", label: "All Content" }}
        onSortChange={() => undefined}
        onPageSizeChange={() => undefined}
      />,
    );
    expect(
      (screen.getByTestId(
        "explorer-view-results-sort-column",
      ) as HTMLSelectElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId(
        "explorer-view-results-page-size",
      ) as HTMLSelectElement).disabled,
    ).toBe(true);
  });

  it("disables paging on an error that keeps retained rows", () => {
    const onNextPage = vi.fn();
    const { rerender } = render(
      <ViewResultsPanel
        status={{
          kind: "error",
          label: "All Content",
          message: "boom",
          startIndex: 1,
          retained: { children: rowsOf(25), totalCount: 60, startIndex: 1 },
        }}
        pageSize={25}
        onNextPage={onNextPage}
      />,
    );
    expect(
      (screen.getByTestId("explorer-view-results-next") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("explorer-view-results-next"));
    expect(onNextPage).not.toHaveBeenCalled();
    rerender(
      <ViewResultsPanel
        status={{
          kind: "ready",
          label: "All Content",
          startIndex: 1,
          results: { children: rowsOf(25), totalCount: 60, startIndex: 1 },
        }}
        pageSize={25}
        onNextPage={onNextPage}
      />,
    );
    expect(
      (screen.getByTestId("explorer-view-results-next") as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  it("select all checks every visible view result and clears on toggle", () => {
    const onToggleSelectItem = vi.fn();
    const { rerender } = render(
      <ViewResultsPanel
        status={{
          kind: "ready",
          label: "All Content",
          results: { children: rowsOf(2), totalCount: 2, startIndex: 1 },
        }}
        selectedItemIds={new Set<string>()}
        onToggleSelectItem={onToggleSelectItem}
        onSelectItem={() => undefined}
        onItemContextMenu={() => undefined}
      />,
    );
    const selectAll = screen.getByTestId(
      "explorer-view-select-all",
    ) as HTMLInputElement;
    expect(selectAll.checked).toBe(false);
    fireEvent.click(selectAll);
    expect(
      onToggleSelectItem.mock.calls.map(([item, next]) => [
        (item as { id?: string }).id,
        next,
      ]),
    ).toEqual([
      ["1", true],
      ["2", true],
    ]);

    rerender(
      <ViewResultsPanel
        status={{
          kind: "ready",
          label: "All Content",
          results: { children: rowsOf(2), totalCount: 2, startIndex: 1 },
        }}
        selectedItemIds={new Set(["1", "2"])}
        onToggleSelectItem={onToggleSelectItem}
        onSelectItem={() => undefined}
        onItemContextMenu={() => undefined}
      />,
    );
    const checkedAll = screen.getByTestId(
      "explorer-view-select-all",
    ) as HTMLInputElement;
    expect(checkedAll.checked).toBe(true);
    expect(checkedAll).toHaveAttribute(
      "aria-label",
      "Clear all items on this page",
    );
    fireEvent.click(checkedAll);
    expect(
      onToggleSelectItem.mock.calls.slice(2).map(([item, next]) => [
        (item as { id?: string }).id,
        next,
      ]),
    ).toEqual([
      ["1", false],
      ["2", false],
    ]);
  });
});
