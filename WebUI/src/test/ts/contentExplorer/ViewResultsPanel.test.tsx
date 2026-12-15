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

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  VIEW_RESULTS_PAGE_SIZE,
  ViewResultsPanel,
  viewResultsHasNextPage,
  viewResultsHasPreviousPage,
} from "../../../main/ts/contentExplorer/ViewResultsPanel";
import { renderA11yGate } from "./a11y";

describe("ViewResultsPanel (#3116)", () => {
  it("renders open/reveal rows and invokes host callbacks", async () => {
    const onOpen = vi.fn();
    const onReveal = vi.fn();
    const { container } = render(
      <ViewResultsPanel
        status={{
          kind: "ready",
          label: "View_All",
          results: {
            children: [
              {
                id: "7",
                title: "Welcome",
                folderPath: "/Sites/Demo",
                type: "page",
              },
            ],
            totalCount: 1,
            startIndex: 1,
          },
        }}
        onOpen={onOpen}
        onReveal={onReveal}
      />,
    );
    expect(screen.getByTestId("explorer-view-results-list")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("explorer-view-open-7"));
    fireEvent.click(screen.getByTestId("explorer-view-reveal-7"));
    expect(onOpen.mock.calls[0]?.[0]?.id).toBe("7");
    expect(onReveal.mock.calls[0]?.[0]?.folderPath).toBe("/Sites/Demo");
    await renderA11yGate(container);
  });

  it("shows empty and error states", () => {
    const { rerender } = render(
      <ViewResultsPanel
        status={{ kind: "ready", label: "Empty", results: { children: [] } }}
      />,
    );
    expect(screen.getByTestId("explorer-view-results-empty")).toBeInTheDocument();
    rerender(
      <ViewResultsPanel
        status={{ kind: "error", label: "Broken", message: "nope" }}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("explorer-view-results-error")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-view-results-retry")).toBeInTheDocument();
  });

  it("shows Next on a full page and Previous only after the first page (#4930)", async () => {
    const children = Array.from({ length: VIEW_RESULTS_PAGE_SIZE }, (_, i) => ({
      id: String(i + 1),
      title: `Row ${i + 1}`,
    }));
    const onNextPage = vi.fn();
    const onPreviousPage = vi.fn();
    const { container, rerender } = render(
      <ViewResultsPanel
        status={{
          kind: "ready",
          label: "All",
          startIndex: 1,
          results: { children, totalCount: 60, startIndex: 1 },
        }}
        onNextPage={onNextPage}
        onPreviousPage={onPreviousPage}
      />,
    );
    expect(screen.queryByTestId("explorer-view-results-previous")).toBeNull();
    fireEvent.click(screen.getByTestId("explorer-view-results-next"));
    expect(onNextPage).toHaveBeenCalledTimes(1);
    rerender(
      <ViewResultsPanel
        status={{
          kind: "ready",
          label: "All",
          startIndex: 51,
          results: { children: [], totalCount: 60, startIndex: 51 },
        }}
        onNextPage={onNextPage}
        onPreviousPage={onPreviousPage}
      />,
    );
    expect(screen.getByTestId("explorer-view-results-empty")).toBeInTheDocument();
    expect(screen.queryByTestId("explorer-view-results-next")).toBeNull();
    expect(screen.queryByTestId("explorer-view-results-error")).toBeNull();
    fireEvent.click(screen.getByTestId("explorer-view-results-previous"));
    expect(onPreviousPage).toHaveBeenCalledTimes(1);
    expect(viewResultsHasNextPage(1, { children, totalCount: 60 })).toBe(true);
    expect(viewResultsHasNextPage(51, { children: [], totalCount: 60 })).toBe(
      false,
    );
    expect(viewResultsHasPreviousPage(1)).toBe(false);
    expect(viewResultsHasPreviousPage(51)).toBe(true);
    await renderA11yGate(container);
  });

  it("keeps the current page rows when execute failed (#4930)", () => {
    render(
      <ViewResultsPanel
        status={{
          kind: "error",
          label: "All",
          message: "HTTP 500",
          httpStatus: 500,
          startIndex: 1,
          retained: {
            children: [{ id: "1", title: "Kept" }],
            totalCount: 80,
            startIndex: 1,
          },
        }}
        onNextPage={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("explorer-view-results-error").textContent).toMatch(
      /HTTP 500/,
    );
    expect(screen.getByTestId("explorer-view-open-1")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-view-results-next")).toBeInTheDocument();
    expect(screen.queryByTestId("explorer-view-results-previous")).toBeNull();
  });
});

describe("ViewResultsPanel selection (#8169)", () => {
  function readyStatus() {
    return {
      kind: "ready" as const,
      label: "View_All",
      results: {
        children: [
          {
            id: "7",
            title: "Welcome",
            folderPath: "/Sites/Demo",
            type: "page",
          },
          {
            id: "9",
            name: "Banner",
            folderPath: "/Sites/Demo",
            type: "asset",
          },
        ],
        totalCount: 2,
        startIndex: 1,
      },
    };
  }

  it("syncs row click, checkbox multi-select, and context menu with the host", async () => {
    const onSelectItem = vi.fn();
    const onToggleSelectItem = vi.fn();
    const onItemContextMenu = vi.fn();
    const { container } = render(
      <ViewResultsPanel
        status={readyStatus()}
        onOpen={() => undefined}
        onReveal={() => undefined}
        selectedItemId="7"
        selectedItemIds={new Set(["7"])}
        onSelectItem={onSelectItem}
        onToggleSelectItem={onToggleSelectItem}
        onItemContextMenu={onItemContextMenu}
      />,
    );
    fireEvent.click(screen.getAllByTestId("explorer-view-result-row")[1]!);
    expect(onSelectItem.mock.calls[0]?.[0]).toMatchObject({
      id: "9",
      name: "Banner",
      path: "",
    });
    fireEvent.click(screen.getByTestId("explorer-view-select-9"));
    expect(onToggleSelectItem.mock.calls[0]?.[0]).toMatchObject({ id: "9" });
    expect(onToggleSelectItem.mock.calls[0]?.[1]).toBe(true);
    fireEvent.contextMenu(
      screen.getAllByTestId("explorer-view-result-row")[0]!,
      { clientX: 10, clientY: 11 },
    );
    expect(onItemContextMenu.mock.calls[0]?.[0]).toMatchObject({ id: "7" });
    expect(
      screen.getByTestId("explorer-view-selection-status"),
    ).toHaveTextContent("1 item selected");
    await renderA11yGate(container);
  });

  it("renders inert rows without selection callbacks", () => {
    render(
      <ViewResultsPanel
        status={readyStatus()}
        onOpen={() => undefined}
        onReveal={() => undefined}
      />,
    );
    expect(screen.queryByTestId("explorer-view-select-7")).toBeNull();
    expect(screen.queryByTestId("explorer-view-selection-status")).toBeNull();
    fireEvent.click(screen.getAllByTestId("explorer-view-result-row")[0]!);
    expect(
      screen.getAllByTestId("explorer-view-result-row"),
    ).toHaveLength(2);
  });
});
