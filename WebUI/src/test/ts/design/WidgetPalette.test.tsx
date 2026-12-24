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
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LayoutWidgetOption } from "../../../main/ts/api/design/types";
import {
  decodeLayoutDrag,
  WIDGET_DRAG_MIME,
} from "../../../main/ts/design/layoutDragDrop";
import { WidgetPalette } from "../../../main/ts/design/WidgetPalette";

const OPTIONS: LayoutWidgetOption[] = [
  { id: "percWidgetOne", name: "Widget One", label: "Hero Banner" },
  { id: "percWidgetTwo", name: "Widget Two", label: "Sidebar List" },
];

function makeDataTransfer() {
  const store = new Map<string, string>();
  return {
    setData: (mime: string, value: string) => {
      store.set(mime, value);
    },
    getData: (mime: string) => store.get(mime) ?? "",
    effectAllowed: "",
    dropEffect: "",
  };
}

describe("WidgetPalette (#8964)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("renders options, filters by search query, and shows an empty state", () => {
    const onQueryChange = vi.fn();
    const { rerender } = render(
      <WidgetPalette
        options={OPTIONS}
        query="hero"
        onQueryChange={onQueryChange}
        selectedDefinitionId=""
        onSelectDefinition={() => {}}
        disabled={false}
        selectedRegionId="content"
        onAddToSelectedRegion={() => {}}
      />,
    );
    expect(screen.getByTestId("design-layout-palette-item-0").textContent).toBe(
      "Hero Banner",
    );
    expect(screen.queryByTestId("design-layout-palette-item-1")).toBeNull();

    fireEvent.change(screen.getByTestId("design-layout-palette-search"), {
      target: { value: "sidebar" },
    });
    expect(onQueryChange).toHaveBeenCalledWith("sidebar");

    rerender(
      <WidgetPalette
        options={OPTIONS}
        query="nothing"
        onQueryChange={onQueryChange}
        selectedDefinitionId=""
        onSelectDefinition={() => {}}
        disabled={false}
        selectedRegionId="content"
        onAddToSelectedRegion={() => {}}
      />,
    );
    expect(screen.getByTestId("design-layout-palette-empty")).toBeTruthy();
    expect(screen.queryByTestId("design-layout-palette-list")).toBeNull();
  });

  it("selects an option and adds it to the selected region by keyboard", () => {
    const onSelectDefinition = vi.fn();
    const onAddToSelectedRegion = vi.fn();
    const { rerender } = render(
      <WidgetPalette
        options={OPTIONS}
        query=""
        onQueryChange={() => {}}
        selectedDefinitionId=""
        onSelectDefinition={onSelectDefinition}
        disabled={false}
        selectedRegionId=""
        onAddToSelectedRegion={onAddToSelectedRegion}
      />,
    );
    const addButton = screen.getByTestId(
      "design-layout-palette-add",
    ) as HTMLButtonElement;
    expect(addButton.disabled).toBe(true);

    fireEvent.click(screen.getByTestId("design-layout-palette-item-1"));
    expect(onSelectDefinition).toHaveBeenCalledWith("percWidgetTwo");

    rerender(
      <WidgetPalette
        options={OPTIONS}
        query=""
        onQueryChange={() => {}}
        selectedDefinitionId="percWidgetTwo"
        onSelectDefinition={onSelectDefinition}
        disabled={false}
        selectedRegionId="content"
        onAddToSelectedRegion={onAddToSelectedRegion}
      />,
    );
    expect(
      screen.getByTestId("design-layout-palette-item-1").getAttribute("aria-pressed"),
    ).toBe("true");
    const enabledAdd = screen.getByTestId(
      "design-layout-palette-add",
    ) as HTMLButtonElement;
    expect(enabledAdd.disabled).toBe(false);
    fireEvent.click(enabledAdd);
    expect(onAddToSelectedRegion).toHaveBeenCalledTimes(1);
  });

  it("emits a widget drag payload on drag start", () => {
    render(
      <WidgetPalette
        options={OPTIONS}
        query=""
        onQueryChange={() => {}}
        selectedDefinitionId=""
        onSelectDefinition={() => {}}
        disabled={false}
        selectedRegionId="content"
        onAddToSelectedRegion={() => {}}
      />,
    );
    const dataTransfer = makeDataTransfer();
    fireEvent.dragStart(screen.getByTestId("design-layout-palette-item-0"), {
      dataTransfer,
    });
    const payload = decodeLayoutDrag(dataTransfer.getData(WIDGET_DRAG_MIME));
    expect(payload).toEqual({ kind: "widget", definitionId: "percWidgetOne" });
  });
});
