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

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PSItemProperties } from "../../../main/ts/api/contentExplorer/types";
import {
  SelectableResultRows,
  selectableRowsStatusText,
  viewSearchResultToPathItem,
} from "../../../main/ts/contentExplorer/viewSearchResultRows";
import { renderA11yGate } from "./a11y";

const ROWS: PSItemProperties[] = [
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
];

function renderRows(overrides: object = {}) {
  const onSelectItem = vi.fn();
  const onToggleSelectItem = vi.fn();
  const onItemContextMenu = vi.fn();
  const onOpen = vi.fn();
  const onReveal = vi.fn();
  const view = render(
    <SelectableResultRows
      rows={ROWS}
      label="View_All"
      listTestId="explorer-view-results-list"
      rowTestId="explorer-view-result-row"
      selectTestIdPrefix="explorer-view-select-"
      openTestIdPrefix="explorer-view-open-"
      revealTestIdPrefix="explorer-view-reveal-"
      statusTestId="explorer-view-selection-status"
      onSelectItem={onSelectItem}
      onToggleSelectItem={onToggleSelectItem}
      onItemContextMenu={onItemContextMenu}
      onOpen={onOpen}
      onReveal={onReveal}
      {...overrides}
    />,
  );
  return {
    ...view,
    onSelectItem,
    onToggleSelectItem,
    onItemContextMenu,
    onOpen,
    onReveal,
  };
}

describe("viewSearchResultToPathItem (#8169)", () => {
  it("hydrates a result row into shell selection state", () => {
    expect(viewSearchResultToPathItem(ROWS[0]!)).toEqual({
      id: "7",
      name: "Welcome",
      title: "Welcome",
      // Never the parent folder: path-based actions must not target it.
      path: "",
      type: "page",
      folderPath: "/Sites/Demo",
      displayProperties: undefined,
    });
  });

  it("falls back to name/title/id for rows without a display title", () => {
    expect(
      viewSearchResultToPathItem({ id: "3", type: "folder" }),
    ).toMatchObject({ id: "3", name: "3", path: "" });
    expect(
      viewSearchResultToPathItem({ name: "lonely", folderPath: "/Sites" }),
    ).toMatchObject({ id: undefined, name: "lonely", path: "" });
  });

  it("formats the selection count status text", () => {
    expect(selectableRowsStatusText(1)).toBe("1 item selected");
    expect(selectableRowsStatusText(3)).toBe("3 items selected");
  });
});

describe("SelectableResultRows (#8169)", () => {
  it("preserves open/reveal rows and selects on row click", async () => {
    const { container, onSelectItem, onOpen, onReveal } = renderRows();
    expect(screen.getByTestId("explorer-view-results-list")).toBeInTheDocument();
    expect(screen.getAllByTestId("explorer-view-result-row")).toHaveLength(2);
    fireEvent.click(screen.getByTestId("explorer-view-open-7"));
    fireEvent.click(screen.getByTestId("explorer-view-reveal-9"));
    expect(onOpen.mock.calls[0]?.[0]?.id).toBe("7");
    expect(onReveal.mock.calls[0]?.[0]?.id).toBe("9");
    fireEvent.click(screen.getAllByTestId("explorer-view-result-row")[0]!);
    expect(onSelectItem).toHaveBeenCalledTimes(1);
    expect(onSelectItem.mock.calls[0]?.[0]).toMatchObject({
      id: "7",
      name: "Welcome",
      path: "",
      type: "page",
    });
    await renderA11yGate(container);
  });

  it("renders checkboxes only when multi-select is wired and toggles through the host", () => {
    const { onToggleSelectItem, rerender } = renderRows();
    expect(screen.getByTestId("explorer-view-select-7")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("explorer-view-select-7"));
    expect(onToggleSelectItem).toHaveBeenCalledTimes(1);
    expect(onToggleSelectItem.mock.calls[0]?.[0]).toMatchObject({ id: "7" });
    expect(onToggleSelectItem.mock.calls[0]?.[1]).toBe(true);
    rerender(
      <SelectableResultRows
        rows={ROWS}
        label="View_All"
        listTestId="explorer-view-results-list"
        rowTestId="explorer-view-result-row"
        selectTestIdPrefix="explorer-view-select-"
        openTestIdPrefix="explorer-view-open-"
        revealTestIdPrefix="explorer-view-reveal-"
        statusTestId="explorer-view-selection-status"
      />,
    );
    expect(screen.queryByTestId("explorer-view-select-7")).toBeNull();
  });

  it("checks boxes from shell multi-select keys and announces the count", () => {
    renderRows({ selectedItemIds: new Set(["7", "9"]) });
    expect(
      (screen.getByTestId("explorer-view-select-7") as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (screen.getByTestId("explorer-view-select-9") as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      screen.getByTestId("explorer-view-selection-status"),
    ).toHaveTextContent("2 items selected");
  });

  it("marks the active row and hides the status region when nothing is checked", () => {
    renderRows({ selectedItemId: "7", selectedItemIds: new Set() });
    const rows = screen.getAllByTestId("explorer-view-result-row");
    expect(rows[0]!.getAttribute("aria-current")).toBe("true");
    expect(rows[1]!.getAttribute("aria-current")).toBeNull();
    expect(screen.queryByTestId("explorer-view-selection-status")).toBeNull();
  });

  it("right-click selects the row and opens the host context menu", () => {
    const { onSelectItem, onItemContextMenu } = renderRows();
    fireEvent.contextMenu(screen.getAllByTestId("explorer-view-result-row")[1]!, {
      clientX: 41,
      clientY: 42,
    });
    expect(onSelectItem).toHaveBeenCalledTimes(1);
    expect(onSelectItem.mock.calls[0]?.[0]).toMatchObject({ id: "9" });
    expect(onItemContextMenu).toHaveBeenCalledTimes(1);
    expect(onItemContextMenu.mock.calls[0]?.[0]).toMatchObject({ id: "9" });
    expect(onItemContextMenu.mock.calls[0]?.[1]).toBe(41);
    expect(onItemContextMenu.mock.calls[0]?.[2]).toBe(42);
  });

  it("supports keyboard open and keyboard context menu", () => {
    const { onOpen, onSelectItem, onItemContextMenu } = renderRows();
    const row = screen.getAllByTestId("explorer-view-result-row")[0]!;
    fireEvent.keyDown(row, { key: "Enter" });
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen.mock.calls[0]?.[0]?.id).toBe("7");
    fireEvent.keyDown(row, { key: "ContextMenu" });
    expect(onSelectItem).toHaveBeenCalledTimes(1);
    expect(onItemContextMenu).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(row, { key: "F10", shiftKey: true });
    expect(onSelectItem).toHaveBeenCalledTimes(2);
    expect(onItemContextMenu).toHaveBeenCalledTimes(2);
  });

  it("does not open from Enter on the row's own buttons or checkbox", () => {
    const { onOpen, onReveal, onToggleSelectItem } = renderRows();
    const openButton = screen.getByTestId("explorer-view-open-7");
    fireEvent.keyDown(openButton, { key: "Enter" });
    const revealButton = screen.getByTestId("explorer-view-reveal-7");
    fireEvent.keyDown(revealButton, { key: "Enter" });
    // Buttons keep their native click behavior only: no row-level Enter
    // open, so Open fires zero times here (click, not keyDown, opens) and
    // Reveal fires zero times (no click happened at all).
    expect(onOpen).not.toHaveBeenCalled();
    expect(onReveal).not.toHaveBeenCalled();
    const checkbox = screen.getByTestId("explorer-view-select-7");
    fireEvent.keyDown(checkbox, { key: "Enter" });
    expect(onOpen).not.toHaveBeenCalled();
    expect(onToggleSelectItem).not.toHaveBeenCalled();
  });

  it("moves focus with ArrowDown/ArrowUp/Home/End, wrapping at the ends", () => {
    renderRows();
    const rows = screen.getAllByTestId("explorer-view-result-row");
    rows[0]!.focus();
    expect(document.activeElement).toBe(rows[0]);
    fireEvent.keyDown(rows[0]!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows[1]);
    fireEvent.keyDown(rows[1]!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows[0]);
    fireEvent.keyDown(rows[0]!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(rows[1]);
    fireEvent.keyDown(rows[1]!, { key: "Home" });
    expect(document.activeElement).toBe(rows[0]);
    fireEvent.keyDown(rows[0]!, { key: "End" });
    expect(document.activeElement).toBe(rows[1]);
  });

  it("keeps End/wrap working after the rows shrink", () => {
    const { rerender } = renderRows();
    const full = screen.getAllByTestId("explorer-view-result-row");
    expect(full).toHaveLength(2);
    rerender(
      <SelectableResultRows
        rows={[ROWS[0]!]}
        label="View_All"
        listTestId="explorer-view-results-list"
        rowTestId="explorer-view-result-row"
        selectTestIdPrefix="explorer-view-select-"
        openTestIdPrefix="explorer-view-open-"
        revealTestIdPrefix="explorer-view-reveal-"
        statusTestId="explorer-view-selection-status"
        onOpen={() => undefined}
      />,
    );
    const shrunk = screen.getAllByTestId("explorer-view-result-row");
    expect(shrunk).toHaveLength(1);
    shrunk[0]!.focus();
    fireEvent.keyDown(shrunk[0]!, { key: "End" });
    expect(document.activeElement).toBe(shrunk[0]);
    fireEvent.keyDown(shrunk[0]!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(shrunk[0]);
  });
});
