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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { PageRegionOverridesPanel } from "../../../main/ts/assembly/PageRegionOverridesPanel";
import type { PageRegionOverridesPanelProps } from "../../../main/ts/assembly/PageRegionOverridesPanel";
import type { LayoutWidgetOption } from "../../../main/ts/api/design/types";
import type {
  PageRegionWire,
  PageWidgetWire,
} from "../../../main/ts/api/pages/pagesApi";
import {
  SHARED_ASSET_DRAG_MIME,
  serializeSharedAssetDrag,
} from "../../../main/ts/contentBrowser/sharedAssetDrag";
import {
  PAGE_REGION_WIDGET_DRAG_MIME,
  serializePageRegionWidgetDrag,
} from "../../../main/ts/assembly/pageLayoutOverrides";

const WIDGET_OPTIONS: LayoutWidgetOption[] = [
  { id: "quote-def", name: "Quote" },
  { id: "hero-def", name: "Hero", label: "Hero Banner" },
];

function unlockedRegion(): PageRegionWire {
  return {
    name: "Main",
    type: "PAGE",
    editable: true,
    widgets: [
      { id: "w2", name: "Hero", type: "hero", editable: true },
      { id: "w3", name: "Text", type: "text", editable: true },
      { id: "w4", name: "LockedPromo", type: "promo", editable: false },
    ],
  };
}

function lockedRegion(): PageRegionWire {
  return {
    name: "Header",
    type: "TEMPLATE",
    editable: false,
    widgets: [{ id: "w1", name: "Nav", type: "nav", editable: false }],
  };
}

function inspectorHandlers(): Partial<PageRegionOverridesPanelProps> {
  return {
    onUpdateWidgetField: vi.fn(),
    onAddWidgetProperty: vi.fn(),
    onUpdateWidgetProperty: vi.fn(),
    onRemoveWidgetProperty: vi.fn(),
    onUpdateRegionCssClass: vi.fn(),
  };
}

function renderPanel(
  overrides: Partial<PageRegionOverridesPanelProps> = {},
): PageRegionOverridesPanelProps {
  const props: PageRegionOverridesPanelProps = {
    regions: [lockedRegion(), unlockedRegion()],
    widgetOptions: WIDGET_OPTIONS,
    saving: false,
    dirty: false,
    notice: null,
    noticeRole: "status",
    onMove: vi.fn(),
    onRemove: vi.fn(),
    onAdd: vi.fn(),
    onSave: vi.fn(),
    onDiscard: vi.fn(),
    ...overrides,
  };
  render(<PageRegionOverridesPanel {...props} />);
  return props;
}

function button(testId: string): HTMLButtonElement {
  return screen.getByTestId(testId) as HTMLButtonElement;
}

function dragDataTransfer(): {
  readonly types: string[];
  effectAllowed: string;
  dropEffect: string;
  setData: (type: string, value: string) => void;
  getData: (type: string) => string;
} {
  const store = new Map<string, string>();
  return {
    get types() {
      return Array.from(store.keys());
    },
    effectAllowed: "",
    dropEffect: "",
    setData: (type: string, value: string) => {
      store.set(type, value);
    },
    getData: (type: string) => store.get(type) ?? "",
  };
}

describe("PageRegionOverridesPanel (#9198 direct tests)", () => {
  it("shows the unavailable note (and no save actions) when regions is null", () => {
    renderPanel({ regions: null });

    expect(screen.getByTestId("assembly-page-regions")).toBeTruthy();
    expect(screen.getByTestId("assembly-page-regions-unavailable")).toBeTruthy();
    expect(screen.queryByTestId("assembly-layout-override-save")).toBeNull();
    expect(screen.queryByTestId("assembly-layout-override-discard")).toBeNull();
  });

  it("shows the empty note when there are no regions at all", () => {
    renderPanel({ regions: [] });

    expect(screen.getByTestId("assembly-page-regions-empty")).toBeTruthy();
    expect(screen.queryByTestId("assembly-layout-override-save")).toBeNull();
  });

  it("protects locked regions: badge + hint, plain widget rows, and zero edit controls", () => {
    renderPanel();

    const header = screen.getByTestId("assembly-region-Header");
    expect(header.getAttribute("data-locked")).toBe("true");
    expect(screen.getByTestId("assembly-region-Header-locked")).toBeTruthy();
    expect(header.textContent).toContain("Locked by the page template");
    // The locked widget still lists, but nothing about it is actionable.
    expect(screen.getByTestId("assembly-region-widget-Header-0").textContent).toContain(
      "Nav",
    );
    expect(screen.queryByTestId("assembly-region-widget-move-up-Header-0")).toBeNull();
    expect(screen.queryByTestId("assembly-region-widget-remove-Header-0")).toBeNull();
    expect(screen.queryByTestId("assembly-region-add-type-Header")).toBeNull();
    expect(screen.queryByTestId("assembly-region-add-Header")).toBeNull();
  });

  it("fails closed: a region without explicit editable=true is locked", () => {
    const implicit: PageRegionWire = {
      name: "Implicit",
      widgets: [{ name: "Teaser", type: "teaser" }],
    };
    renderPanel({ regions: [implicit] });

    expect(screen.getByTestId("assembly-region-Implicit").getAttribute("data-locked")).toBe(
      "true",
    );
    expect(screen.queryByTestId("assembly-region-widget-move-down-Implicit-0")).toBeNull();
  });

  it("move/remove fire with region+index, boundaries disable, and locked widgets stay inert", () => {
    const props = renderPanel();

    // First widget: up disabled (boundary), down enabled. Last editable
    // index is also bounded by the locked third widget's position.
    expect(button("assembly-region-widget-move-up-Main-0").disabled).toBe(true);
    expect(button("assembly-region-widget-move-down-Main-0").disabled).toBe(false);
    expect(button("assembly-region-widget-move-up-Main-1").disabled).toBe(false);
    expect(button("assembly-region-widget-move-down-Main-1").disabled).toBe(false);

    fireEvent.click(button("assembly-region-widget-move-down-Main-0"));
    expect(props.onMove).toHaveBeenLastCalledWith("Main", 0, "down");
    fireEvent.click(button("assembly-region-widget-move-up-Main-1"));
    expect(props.onMove).toHaveBeenLastCalledWith("Main", 1, "up");
    fireEvent.click(button("assembly-region-widget-remove-Main-1"));
    expect(props.onRemove).toHaveBeenCalledWith("Main", 1);

    // Widget-level lock inside an unlocked region: no controls at all.
    expect(screen.queryByTestId("assembly-region-widget-move-up-Main-2")).toBeNull();
    expect(screen.queryByTestId("assembly-region-widget-remove-Main-2")).toBeNull();
    expect(screen.getByTestId("assembly-region-widget-Main-2").textContent).toContain(
      "LockedPromo",
    );
  });

  it("renders no drag affordance until the host wires onReorder (#9323)", () => {
    renderPanel();

    const row = screen.getByTestId("assembly-region-widget-Main-0");
    expect(row.getAttribute("data-draggable")).toBeNull();
    expect(row.getAttribute("draggable")).not.toBe("true");
    expect(screen.queryByTestId("assembly-region-drag-hint-Main")).toBeNull();
    expect(
      screen.queryByTestId("assembly-region-widget-drag-handle-Main-0"),
    ).toBeNull();
  });

  it("exposes draggable rows and drop targets only for editable widgets when onReorder is wired (#9323)", () => {
    renderPanel({ onReorder: vi.fn() });

    const hero = screen.getByTestId("assembly-region-widget-Main-0");
    expect(hero.getAttribute("data-draggable")).toBe("true");
    expect(hero.getAttribute("draggable")).toBe("true");
    expect(hero.getAttribute("title")).toBe("Drag to reorder");
    expect(hero.getAttribute("aria-describedby")).toBe(
      "assembly-region-drag-hint-Main",
    );
    expect(screen.getByTestId("assembly-region-drag-hint-Main").textContent).toBe(
      "Drag to reorder",
    );
    expect(
      screen.getByTestId("assembly-region-widget-drag-handle-Main-0"),
    ).toBeTruthy();

    // Locked widget inside the unlocked region and locked region rows stay inert.
    const lockedWidget = screen.getByTestId("assembly-region-widget-Main-2");
    expect(lockedWidget.getAttribute("data-draggable")).toBeNull();
    expect(lockedWidget.getAttribute("draggable")).not.toBe("true");
    const headerRow = screen.getByTestId("assembly-region-widget-Header-0");
    expect(headerRow.getAttribute("data-draggable")).toBeNull();
    expect(screen.queryByTestId("assembly-region-drag-hint-Header")).toBeNull();
    expect(
      screen.queryByTestId("assembly-region-widget-drag-handle-Header-0"),
    ).toBeNull();

    // Keyboard move buttons remain intact with accessible names (WCAG 2.5.3).
    expect(screen.getByRole("button", { name: "Move up Text" })).toBe(
      button("assembly-region-widget-move-up-Main-1"),
    );
    expect(screen.getByRole("button", { name: "Move down Hero" })).toBe(
      button("assembly-region-widget-move-down-Main-0"),
    );
  });

  it("drag reorder shows a visible drop indicator, calls onReorder, and ignores locked/foreign drops (#9323)", () => {
    const onReorder = vi.fn();
    const onDropSharedAsset = vi.fn();
    renderPanel({ onReorder, onDropSharedAsset });

    const dt = dragDataTransfer();
    const source = screen.getByTestId("assembly-region-widget-Main-0");
    const target = screen.getByTestId("assembly-region-widget-Main-1");
    const lockedTarget = screen.getByTestId("assembly-region-widget-Main-2");
    const lockedHeader = screen.getByTestId("assembly-region-widget-Header-0");

    fireEvent.dragStart(source, { dataTransfer: dt });
    expect(source.getAttribute("data-dragging")).toBe("true");
    expect(dt.getData(PAGE_REGION_WIDGET_DRAG_MIME)).toContain(
      '"regionName":"Main"',
    );

    fireEvent.dragOver(target, { dataTransfer: dt });
    expect(target.getAttribute("data-drop-target")).toBe("true");
    fireEvent.dragLeave(target, { dataTransfer: dt });
    expect(target.getAttribute("data-drop-target")).toBeNull();

    fireEvent.dragOver(target, { dataTransfer: dt });
    expect(target.getAttribute("data-drop-target")).toBe("true");
    fireEvent.drop(target, { dataTransfer: dt });
    expect(onReorder).toHaveBeenCalledTimes(1);
    expect(onReorder).toHaveBeenCalledWith("Main", 0, 1);
    expect(onDropSharedAsset).not.toHaveBeenCalled();
    expect(target.getAttribute("data-drop-target")).toBeNull();
    expect(source.getAttribute("data-dragging")).toBeNull();

    // Drops on locked rows/regions never reorder.
    onReorder.mockClear();
    fireEvent.dragStart(source, { dataTransfer: dt });
    fireEvent.dragOver(lockedTarget, { dataTransfer: dt });
    expect(lockedTarget.getAttribute("data-drop-target")).toBeNull();
    fireEvent.drop(lockedTarget, { dataTransfer: dt });
    fireEvent.dragOver(lockedHeader, { dataTransfer: dt });
    fireEvent.drop(lockedHeader, { dataTransfer: dt });
    fireEvent.dragEnd(source, { dataTransfer: dt });
    expect(onReorder).not.toHaveBeenCalled();

    // Same-index drop clears drag state without a reorder entry.
    fireEvent.dragStart(source, { dataTransfer: dt });
    fireEvent.dragOver(source, { dataTransfer: dt });
    expect(source.getAttribute("data-drop-target")).toBeNull();
    fireEvent.drop(source, { dataTransfer: dt });
    expect(onReorder).not.toHaveBeenCalled();

    // Cross-region and malformed payloads are refused fail-closed.
    const crossDt = dragDataTransfer();
    crossDt.setData(
      PAGE_REGION_WIDGET_DRAG_MIME,
      serializePageRegionWidgetDrag({ regionName: "Other", widgetIndex: 0 }),
    );
    fireEvent.dragOver(target, { dataTransfer: crossDt });
    expect(target.getAttribute("data-drop-target")).toBeNull();
    fireEvent.drop(target, { dataTransfer: crossDt });
    const badDt = dragDataTransfer();
    badDt.setData(PAGE_REGION_WIDGET_DRAG_MIME, "not-json{");
    fireEvent.drop(target, { dataTransfer: badDt });
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("drag-moves widgets across unlocked regions, rejects locked targets, and appends on region drop (#9370)", () => {
    const onMoveToRegion = vi.fn();
    const onReorder = vi.fn();
    const sidebar: PageRegionWire = {
      name: "Sidebar",
      type: "PAGE",
      editable: true,
      widgets: [{ id: "w9", name: "Side", type: "side", editable: true }],
    };
    renderPanel({
      onMoveToRegion,
      onReorder,
      regions: [lockedRegion(), unlockedRegion(), sidebar],
    });

    const dt = dragDataTransfer();
    const source = screen.getByTestId("assembly-region-widget-Main-0");
    const sideRow = screen.getByTestId("assembly-region-widget-Sidebar-0");
    const lockedRow = screen.getByTestId("assembly-region-widget-Header-0");

    // Cross-region drag over an unlocked target row shows the indicator
    // and drops with insert index 0 (before the target row).
    fireEvent.dragStart(source, { dataTransfer: dt });
    fireEvent.dragOver(sideRow, { dataTransfer: dt });
    expect(sideRow.getAttribute("data-drop-target")).toBe("true");
    fireEvent.drop(sideRow, { dataTransfer: dt });
    expect(onMoveToRegion).toHaveBeenCalledWith("Main", 0, "Sidebar", 0);
    expect(onReorder).not.toHaveBeenCalled();

    // Locked Header rows/regions never accept the drop.
    onMoveToRegion.mockClear();
    fireEvent.dragStart(source, { dataTransfer: dt });
    fireEvent.dragOver(lockedRow, { dataTransfer: dt });
    expect(lockedRow.getAttribute("data-drop-target")).toBeNull();
    fireEvent.drop(lockedRow, { dataTransfer: dt });
    fireEvent.dragEnd(source, { dataTransfer: dt });
    expect(onMoveToRegion).not.toHaveBeenCalled();

    // Region-level drop appends (toIndex = target widget count).
    fireEvent.dragStart(source, { dataTransfer: dt });
    const sidebarRegion = screen.getByTestId("assembly-region-Sidebar");
    fireEvent.dragOver(sidebarRegion, { dataTransfer: dt });
    expect(sidebarRegion.getAttribute("data-widget-drop-target")).toBe("true");
    fireEvent.drop(sidebarRegion, { dataTransfer: dt });
    expect(onMoveToRegion).toHaveBeenCalledWith("Main", 0, "Sidebar", 1);
  });

  it("cross-region drags stay inert until onMoveToRegion is wired (#9370)", () => {
    const onReorder = vi.fn();
    const sidebar: PageRegionWire = {
      name: "Sidebar",
      type: "PAGE",
      editable: true,
      widgets: [{ id: "w9", name: "Side", type: "side", editable: true }],
    };
    renderPanel({
      onReorder,
      regions: [lockedRegion(), unlockedRegion(), sidebar],
    });
    const dt = dragDataTransfer();
    const source = screen.getByTestId("assembly-region-widget-Main-0");
    const sideRow = screen.getByTestId("assembly-region-widget-Sidebar-0");
    fireEvent.dragStart(source, { dataTransfer: dt });
    fireEvent.dragOver(sideRow, { dataTransfer: dt });
    expect(sideRow.getAttribute("data-drop-target")).toBeNull();
    fireEvent.drop(sideRow, { dataTransfer: dt });
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("duplicate button fires with an accessible name and stays off locked widgets (#9370)", () => {
    const onDuplicate = vi.fn();
    renderPanel({ onDuplicate });

    const duplicate = button("assembly-region-widget-duplicate-Main-1");
    expect(duplicate.getAttribute("aria-label")).toBe("Duplicate Text");
    fireEvent.click(duplicate);
    expect(onDuplicate).toHaveBeenCalledWith("Main", 1);

    // Locked widget and locked region render no duplicate control.
    expect(screen.queryByTestId("assembly-region-widget-duplicate-Main-2")).toBeNull();
    expect(screen.queryByTestId("assembly-region-widget-duplicate-Header-0")).toBeNull();
  });

  it("renders no duplicate button until the host wires onDuplicate (#9370)", () => {
    renderPanel();
    expect(screen.queryByTestId("assembly-region-widget-duplicate-Main-0")).toBeNull();
  });

  it("copy button fires with an accessible name and stays off locked widgets (#9573)", () => {
    const onCopyWidget = vi.fn();
    renderPanel({ onCopyWidget });

    const copy = button("assembly-region-widget-copy-Main-1");
    expect(copy.getAttribute("aria-label")).toBe("Copy widget Text");
    fireEvent.click(copy);
    expect(onCopyWidget).toHaveBeenCalledWith("Main", 1);

    // Locked widget and locked region render no copy control.
    expect(screen.queryByTestId("assembly-region-widget-copy-Main-2")).toBeNull();
    expect(screen.queryByTestId("assembly-region-widget-copy-Header-0")).toBeNull();
  });

  it("renders no copy/paste controls until the host wires the clipboard handlers (#9573)", () => {
    renderPanel();
    expect(screen.queryByTestId("assembly-region-widget-copy-Main-0")).toBeNull();
    expect(screen.queryByTestId("assembly-region-widget-paste-Main")).toBeNull();
    expect(screen.queryByTestId("assembly-region-widget-paste-Header")).toBeNull();
  });

  it("paste buttons are disabled with an empty clipboard and enabled (even locked) once copied (#9573)", () => {
    const onPasteWidget = vi.fn();
    const { rerender } = render(
      <PageRegionOverridesPanel
        regions={[lockedRegion(), unlockedRegion()]}
        widgetOptions={WIDGET_OPTIONS}
        saving={false}
        dirty={false}
        notice={null}
        noticeRole="status"
        onMove={vi.fn()}
        onRemove={vi.fn()}
        onAdd={vi.fn()}
        onSave={vi.fn()}
        onDiscard={vi.fn()}
        onPasteWidget={onPasteWidget}
        widgetClipboard={null}
      />,
    );
    // Empty clipboard: paste offered but disabled everywhere.
    expect(
      (screen.getByTestId("assembly-region-widget-paste-Main") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("assembly-region-widget-paste-Header") as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    rerender(
      <PageRegionOverridesPanel
        regions={[lockedRegion(), unlockedRegion()]}
        widgetOptions={WIDGET_OPTIONS}
        saving={false}
        dirty={false}
        notice={null}
        noticeRole="status"
        onMove={vi.fn()}
        onRemove={vi.fn()}
        onAdd={vi.fn()}
        onSave={vi.fn()}
        onDiscard={vi.fn()}
        onPasteWidget={onPasteWidget}
        widgetClipboard={{
          widget: { id: "w2", name: "Hero", type: "hero", editable: true },
          sourceRegionName: "Main",
        }}
      />,
    );
    const mainPaste = button("assembly-region-widget-paste-Main");
    expect(mainPaste.disabled).toBe(false);
    expect(mainPaste.getAttribute("aria-label")).toBe(
      "Paste widget into region Main",
    );
    fireEvent.click(mainPaste);
    expect(onPasteWidget).toHaveBeenCalledWith("Main");

    // Locked-region paste stays clickable so the host can announce the
    // block (#9573 acceptance 2); the guarded model refuses the edit.
    const headerPaste = button("assembly-region-widget-paste-Header");
    expect(headerPaste.disabled).toBe(false);
    fireEvent.click(headerPaste);
    expect(onPasteWidget).toHaveBeenCalledWith("Header");
  });

  it("Ctrl+C copies the focused widget and Ctrl+V pastes into its region (#9573)", () => {
    const onCopyWidget = vi.fn();
    const onPasteWidget = vi.fn();
    renderPanel({
      onCopyWidget,
      onPasteWidget,
      widgetClipboard: {
        widget: { id: "w2", name: "Hero", type: "hero", editable: true },
        sourceRegionName: "Main",
      },
    });

    const copyText = button("assembly-region-widget-copy-Main-1");
    fireEvent.focusIn(copyText);
    fireEvent.keyDown(copyText, { key: "c", ctrlKey: true });
    expect(onCopyWidget).toHaveBeenCalledWith("Main", 1);

    fireEvent.keyDown(copyText, { key: "v", ctrlKey: true });
    expect(onPasteWidget).toHaveBeenCalledWith("Main");
  });

  it("Ctrl+V aimed at a focused locked region routes to the host for the blocked announcement (#9573)", () => {
    const onPasteWidget = vi.fn();
    renderPanel({
      onPasteWidget,
      widgetClipboard: {
        widget: { id: "w2", name: "Hero", type: "hero", editable: true },
        sourceRegionName: "Main",
      },
    });

    const headerPaste = button("assembly-region-widget-paste-Header");
    fireEvent.focusIn(headerPaste);
    fireEvent.keyDown(headerPaste, { key: "v", ctrlKey: true });
    expect(onPasteWidget).toHaveBeenCalledWith("Header");
  });

  it("moving focus to another region's controls retargets Ctrl+V away from the stale widget region (#9573 codex)", () => {
    const onCopyWidget = vi.fn();
    const onPasteWidget = vi.fn();
    const sidebar: PageRegionWire = {
      name: "Sidebar",
      type: "PAGE",
      editable: true,
      widgets: [{ id: "w5", name: "Side", type: "side", editable: true }],
    };
    renderPanel({
      regions: [lockedRegion(), unlockedRegion(), sidebar],
      onCopyWidget,
      onPasteWidget,
      widgetClipboard: {
        widget: { id: "w2", name: "Hero", type: "hero", editable: true },
        sourceRegionName: "Main",
      },
    });

    // Focus a Main widget row, then move focus to Sidebar's Paste
    // button (a region control, not a widget row): Ctrl+V must target
    // Sidebar, not the previously focused Main widget.
    const copyMain = button("assembly-region-widget-copy-Main-0");
    fireEvent.focusIn(copyMain);
    const pasteSidebar = button("assembly-region-widget-paste-Sidebar");
    fireEvent.focusIn(pasteSidebar);
    fireEvent.keyDown(pasteSidebar, { key: "v", ctrlKey: true });
    expect(onPasteWidget).toHaveBeenCalledWith("Sidebar");
    expect(onPasteWidget).not.toHaveBeenCalledWith("Main");

    // Ctrl+C with no widget row focused in the new region is a no-op
    // (browser copy is preserved) instead of copying the stale widget.
    onCopyWidget.mockClear();
    fireEvent.keyDown(pasteSidebar, { key: "c", ctrlKey: true });
    expect(onCopyWidget).not.toHaveBeenCalled();

    // Focusing a Sidebar widget row re-arms widget shortcuts there.
    const copySidebar = button("assembly-region-widget-copy-Sidebar-0");
    fireEvent.focusIn(copySidebar);
    fireEvent.keyDown(copySidebar, { key: "c", ctrlKey: true });
    expect(onCopyWidget).toHaveBeenCalledWith("Sidebar", 0);
  });

  it("leaving a widget row clears its shortcut focus so Ctrl+C cannot copy a stale index (#9573 codex)", () => {
    const onCopyWidget = vi.fn();
    const onPasteWidget = vi.fn();
    renderPanel({
      onCopyWidget,
      onPasteWidget,
      onUndo: vi.fn(),
      onRedo: vi.fn(),
      widgetClipboard: {
        widget: { id: "w2", name: "Hero", type: "hero", editable: true },
        sourceRegionName: "Main",
      },
    });

    // Focus Hero's row, then move focus to the panel Undo button
    // (outside every widget row). Ctrl+C there must be a no-op rather
    // than copying whatever widget now occupies the remembered index
    // after a structural edit such as Undo.
    const copyHero = button("assembly-region-widget-copy-Main-0");
    fireEvent.focusIn(copyHero);
    const undo = button("assembly-layout-override-undo");
    fireEvent.focusOut(copyHero, { relatedTarget: undo });
    fireEvent.focusIn(undo);
    fireEvent.keyDown(undo, { key: "c", ctrlKey: true });
    expect(onCopyWidget).not.toHaveBeenCalled();

    // Moving between controls inside the same row keeps the focus:
    // blurring toward the row's own Remove button must not clear it.
    const removeHero = button("assembly-region-widget-remove-Main-0");
    fireEvent.focusIn(copyHero);
    fireEvent.focusOut(copyHero, { relatedTarget: removeHero });
    fireEvent.keyDown(copyHero, { key: "c", ctrlKey: true });
    expect(onCopyWidget).toHaveBeenCalledWith("Main", 0);
  });

  it("clipboard shortcuts never fire without a focused widget/clipboard or inside text inputs (#9573)", () => {
    const onCopyWidget = vi.fn();
    const onPasteWidget = vi.fn();
    renderPanel({
      onCopyWidget,
      onPasteWidget,
      widgetClipboard: null,
      ...inspectorHandlers(),
    });

    // No focused widget row yet: Ctrl+C must not hijack browser copy,
    // and an empty clipboard makes Ctrl+V a no-op.
    const panel = screen.getByTestId("assembly-page-regions");
    fireEvent.keyDown(panel, { key: "c", ctrlKey: true });
    fireEvent.keyDown(panel, { key: "v", ctrlKey: true });
    expect(onCopyWidget).not.toHaveBeenCalled();
    expect(onPasteWidget).not.toHaveBeenCalled();

    // Inside the widget inspector's text inputs the native copy/paste
    // wins even with a widget focused.
    fireEvent.click(button("assembly-region-widget-properties-Main-0"));
    const nameInput = screen.getByTestId(
      "assembly-region-widget-inspector-Main-0-name",
    );
    fireEvent.focusIn(nameInput);
    fireEvent.keyDown(nameInput, { key: "c", ctrlKey: true });
    fireEvent.keyDown(nameInput, { key: "v", ctrlKey: true });
    expect(onCopyWidget).not.toHaveBeenCalled();
    expect(onPasteWidget).not.toHaveBeenCalled();
  });

  it("keyboard move-to-region offers only unlocked destinations and fires the handler (#9370)", () => {
    const onMoveToRegion = vi.fn();
    const sidebar: PageRegionWire = {
      name: "Sidebar",
      type: "PAGE",
      editable: true,
      widgets: [],
    };
    renderPanel({
      onMoveToRegion,
      regions: [lockedRegion(), unlockedRegion(), sidebar],
    });

    const select = screen.getByTestId(
      "assembly-region-widget-move-region-Main-0",
    ) as HTMLSelectElement;
    const optionValues = Array.from(select.querySelectorAll("option")).map(
      (option) => option.value,
    );
    // Locked Header is never offered as a destination.
    expect(optionValues).toEqual(["", "Sidebar"]);

    const moveBtn = button("assembly-region-widget-move-to-region-Main-0");
    expect(moveBtn.disabled).toBe(true);
    fireEvent.change(select, { target: { value: "Sidebar" } });
    expect(moveBtn.disabled).toBe(false);
    expect(moveBtn.getAttribute("aria-label")).toBe(
      "Move to region Sidebar — Move Hero to region Sidebar",
    );
    fireEvent.click(moveBtn);
    expect(onMoveToRegion).toHaveBeenCalledWith("Main", 0, "Sidebar");
  });

  it("disables drag reordering while saving (#9323)", () => {
    const onReorder = vi.fn();
    renderPanel({ onReorder, saving: true });

    const row = screen.getByTestId("assembly-region-widget-Main-0");
    expect(row.getAttribute("data-draggable")).toBeNull();
    const dt = dragDataTransfer();
    const target = screen.getByTestId("assembly-region-widget-Main-1");
    fireEvent.dragStart(row, { dataTransfer: dt });
    fireEvent.dragOver(target, { dataTransfer: dt });
    expect(target.getAttribute("data-drop-target")).toBeNull();
    fireEvent.drop(target, { dataTransfer: dt });
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("keeps shared-asset drops working on region and widget rows alongside drag reorder (#9323)", () => {
    const onDropSharedAsset = vi.fn();
    const onReorder = vi.fn();
    renderPanel({ onReorder, onDropSharedAsset });

    const payload = {
      assetPath: "Assets/SiteA/hero.jpg",
      name: "hero.jpg",
      type: "percImageAsset",
    };
    const sharedDt = {
      types: [SHARED_ASSET_DRAG_MIME],
      getData: () => serializeSharedAssetDrag(payload),
    };
    const row = screen.getByTestId("assembly-region-widget-Main-0");
    fireEvent.dragOver(row, { dataTransfer: sharedDt });
    expect(row.getAttribute("data-drop-target")).toBeNull();
    fireEvent.drop(row, { dataTransfer: sharedDt });
    expect(onDropSharedAsset).toHaveBeenCalledWith("Main", payload);
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("move buttons keep the visible Move up/Move down text in their accessible name (#9218)", () => {
    renderPanel();

    const up = button("assembly-region-widget-move-up-Main-1");
    const down = button("assembly-region-widget-move-down-Main-0");

    // Visible text stays first in the button; no aria-label overrides it.
    expect(up.textContent?.startsWith("Move up ")).toBe(true);
    expect(down.textContent?.startsWith("Move down ")).toBe(true);
    expect(up.hasAttribute("aria-label")).toBe(false);
    expect(down.hasAttribute("aria-label")).toBe(false);

    // The widget name is appended (hidden) so the accessible name contains
    // the visible label verbatim (axe label-content-name-mismatch).
    expect(screen.getByRole("button", { name: "Move up Text" })).toBe(up);
    expect(screen.getByRole("button", { name: "Move down Hero" })).toBe(down);
    expect(up.querySelector("span")?.textContent).toBe("Text");
    expect(down.querySelector("span")?.textContent).toBe("Hero");
  });

  it("the last widget's move-down is disabled even in an otherwise editable region", () => {
    const single: PageRegionWire = {
      name: "Only",
      editable: true,
      widgets: [{ name: "Solo", type: "text", editable: true }],
    };
    renderPanel({ regions: [single] });

    expect(button("assembly-region-widget-move-up-Only-0").disabled).toBe(true);
    expect(button("assembly-region-widget-move-down-Only-0").disabled).toBe(true);
    expect(button("assembly-region-widget-remove-Only-0").disabled).toBe(false);
  });

  it("add-widget picker: Add stays disabled until a catalog option is picked, then passes the option object", () => {
    const props = renderPanel();
    const select = screen.getByTestId(
      "assembly-region-add-type-Main",
    ) as HTMLSelectElement;

    expect(button("assembly-region-add-Main").disabled).toBe(true);
    // Options render label-when-present, name otherwise.
    expect(select.textContent).toContain("Quote");
    expect(select.textContent).toContain("Hero Banner");

    fireEvent.click(button("assembly-region-add-Main"));
    expect(props.onAdd).not.toHaveBeenCalled();

    fireEvent.change(select, { target: { value: "hero-def" } });
    expect(button("assembly-region-add-Main").disabled).toBe(false);
    fireEvent.click(button("assembly-region-add-Main"));
    expect(props.onAdd).toHaveBeenCalledTimes(1);
    expect(props.onAdd).toHaveBeenCalledWith("Main", WIDGET_OPTIONS[1]);
  });

  it("add-widget picker is disabled with an empty catalog", () => {
    renderPanel({ widgetOptions: [] });

    expect(
      (screen.getByTestId(
        "assembly-region-add-type-Main",
      ) as HTMLSelectElement).disabled,
    ).toBe(true);
    expect(button("assembly-region-add-Main").disabled).toBe(true);
  });

  it("Save/Discard follow dirty, and the notice carries the caller's role", () => {
    const clean = renderPanel({ dirty: false, notice: "Ready", noticeRole: "alert" });
    expect(button("assembly-layout-override-save").disabled).toBe(true);
    expect(button("assembly-layout-override-discard").disabled).toBe(true);
    const notice = screen.getByTestId("assembly-layout-override-notice");
    expect(notice.getAttribute("role")).toBe("alert");
    expect(notice.textContent).toBe("Ready");

    fireEvent.click(button("assembly-layout-override-save"));
    expect(clean.onSave).not.toHaveBeenCalled();
  });

  it("fires Save and Discard when dirty; saving disables widget and add controls", () => {
    const saving = renderPanel({ dirty: true, saving: true });

    expect(button("assembly-layout-override-save").disabled).toBe(true);
    expect(button("assembly-region-widget-move-down-Main-0").disabled).toBe(true);
    expect(button("assembly-region-widget-remove-Main-0").disabled).toBe(true);
    expect(
      (screen.getByTestId(
        "assembly-region-add-type-Main",
      ) as HTMLSelectElement).disabled,
    ).toBe(true);
    fireEvent.click(button("assembly-layout-override-save"));
    expect(saving.onSave).not.toHaveBeenCalled();
  });

  it("fires Save/Discard callbacks when dirty and not saving", () => {
    const props = renderPanel({ dirty: true });

    fireEvent.click(button("assembly-layout-override-save"));
    fireEvent.click(button("assembly-layout-override-discard"));

    expect(props.onSave).toHaveBeenCalledTimes(1);
    expect(props.onDiscard).toHaveBeenCalledTimes(1);
  });

  it("labels widgets by name, then type, then the generic Widget fallback", () => {
    const region: PageRegionWire = {
      name: "Labels",
      editable: true,
      widgets: [
        { name: "Named", type: "text", editable: true },
        { type: "rawhtml-type", editable: true },
        { editable: true },
      ],
    };
    renderPanel({ regions: [region] });

    expect(screen.getByTestId("assembly-region-widget-Labels-0").textContent).toContain(
      "Named",
    );
    expect(screen.getByTestId("assembly-region-widget-Labels-1").textContent).toContain(
      "rawhtml-type",
    );
    expect(screen.getByTestId("assembly-region-widget-Labels-2").textContent).toContain(
      "Widget",
    );
  });

  it("renders asset scope badges from scope/asset wire (shared vs local) and none without an asset", () => {
    const region: PageRegionWire = {
      name: "Assets",
      editable: true,
      widgets: [
        {
          name: "SharedImg",
          type: "image",
          editable: true,
          scope: "shared",
        },
        {
          name: "LocalImg",
          type: "image",
          editable: true,
          asset: { name: "local.png", folderPath: "SiteLocal" },
        },
        { name: "PlainText", type: "text", editable: true },
      ],
    };
    renderPanel({ regions: [region] });

    const shared = screen.getByTestId(
      "assembly-region-widget-asset-scope-Assets-0",
    );
    expect(shared.getAttribute("data-scope")).toBe("shared");
    const local = screen.getByTestId(
      "assembly-region-widget-asset-scope-Assets-1",
    );
    expect(local.getAttribute("data-scope")).toBe("local");
    expect(
      screen.queryByTestId("assembly-region-widget-asset-scope-Assets-2"),
    ).toBeNull();
  });

  it("promote flow: opens prefilled, blocks blank name/folder, confirms trimmed, and cancel discards", () => {
    const local: PageWidgetWire = {
      name: "Hero",
      type: "image",
      editable: true,
      asset: { name: "hero-local.png", folderPath: "SiteA/Page" },
    };
    const region: PageRegionWire = {
      name: "Main",
      editable: true,
      widgets: [local],
    };
    const onPromoteWidgetAsset = vi.fn();
    renderPanel({
      regions: [region],
      onPromoteWidgetAsset,
      defaultSharedFolder: "Assets/SiteA",
    });

    fireEvent.click(button("assembly-region-widget-asset-promote-Main-0"));
    const form = screen.getByTestId(
      "assembly-region-widget-asset-promote-form-Main-0",
    );
    expect(form).toBeTruthy();
    const nameInput = screen.getByTestId(
      "assembly-region-widget-asset-promote-name-Main-0",
    ) as HTMLInputElement;
    const folderInput = screen.getByTestId(
      "assembly-region-widget-asset-promote-folder-Main-0",
    ) as HTMLInputElement;
    // Prefilled from the wire asset name and the host's default folder.
    expect(nameInput.value).toBe("hero-local.png");
    expect(folderInput.value).toBe("Assets/SiteA");

    fireEvent.change(nameInput, { target: { value: "   " } });
    expect(button("assembly-region-widget-asset-promote-confirm-Main-0").disabled).toBe(true);

    fireEvent.change(nameInput, { target: { value: "  hero-shared.png " } });
    fireEvent.change(folderInput, { target: { value: " Assets/Shared " } });
    fireEvent.click(button("assembly-region-widget-asset-promote-confirm-Main-0"));

    expect(onPromoteWidgetAsset).toHaveBeenCalledWith("Main", 0, local, {
      name: "hero-shared.png",
      folderPath: "Assets/Shared",
    });
    // Confirm closes the form.
    expect(
      screen.queryByTestId("assembly-region-widget-asset-promote-form-Main-0"),
    ).toBeNull();
  });

  it("promote defaults the folder to Assets/shared and Cancel closes without calling back", () => {
    const local: PageWidgetWire = {
      name: "Hero",
      type: "image",
      editable: true,
      asset: { name: "hero.png", folderPath: "SiteA" },
    };
    const onPromoteWidgetAsset = vi.fn();
    renderPanel({
      regions: [{ name: "Main", editable: true, widgets: [local] }],
      onPromoteWidgetAsset,
    });

    fireEvent.click(button("assembly-region-widget-asset-promote-Main-0"));
    expect(
      (
        screen.getByTestId(
          "assembly-region-widget-asset-promote-folder-Main-0",
        ) as HTMLInputElement
      ).value,
    ).toBe("Assets/shared");

    fireEvent.click(button("assembly-region-widget-asset-promote-cancel-Main-0"));
    expect(onPromoteWidgetAsset).not.toHaveBeenCalled();
    expect(
      screen.queryByTestId("assembly-region-widget-asset-promote-form-Main-0"),
    ).toBeNull();
  });

  it("shared assets offer Detach (not Promote) and no asset actions render without handlers", () => {
    const shared: PageWidgetWire = {
      name: "SharedHero",
      type: "image",
      editable: true,
      scope: "SHARED",
    };
    const region: PageRegionWire = {
      name: "Main",
      editable: true,
      widgets: [shared],
    };

    const onDetachWidgetAsset = vi.fn();
    const first = renderPanel({
      regions: [region],
      onDetachWidgetAsset,
    });
    expect(first).toBeTruthy();
    expect(screen.queryByTestId("assembly-region-widget-asset-promote-Main-0")).toBeNull();
    fireEvent.click(button("assembly-region-widget-asset-detach-Main-0"));
    expect(onDetachWidgetAsset).toHaveBeenCalledWith("Main", 0, shared);
  });

  it("usage drawer: loading → pages/templates, shared-usage warning, and error state", async () => {
    const shared: PageWidgetWire = {
      name: "SharedHero",
      type: "image",
      editable: true,
      scope: "shared",
    };
    let resolveUsage: ((value: unknown) => void) | undefined;
    const onLoadWidgetAssetUsage = vi.fn(
      () =>
        new Promise<never>((resolve) => {
          resolveUsage = resolve as (value: unknown) => void;
        }),
    );
    renderPanel({
      regions: [{ name: "Main", editable: true, widgets: [shared] }],
      onLoadWidgetAssetUsage: onLoadWidgetAssetUsage as never,
    });

    fireEvent.click(button("assembly-region-widget-asset-usage-Main-0"));
    expect(onLoadWidgetAssetUsage).toHaveBeenCalledWith("Main", 0, shared);
    const panel = screen.getByTestId(
      "assembly-region-widget-asset-usage-panel-Main-0",
    );
    expect(panel.textContent).toContain("Loading asset usage");
    expect(button("assembly-region-widget-asset-usage-Main-0").disabled).toBe(true);

    resolveUsage?.({
      referencingPages: ["/About/", "/Home/"],
      referencingTemplates: ["Generic"],
      usageCount: 3,
    });
    await waitFor(() => {
      expect(panel.textContent).toContain("/About/");
    });
    expect(panel.textContent).toContain("/Home/");
    expect(panel.textContent).toContain("Generic");
    // Shared asset used in more than one place warns via an alert.
    expect(panel.querySelector('[role="alert"]')).toBeTruthy();
    expect(
      button("assembly-region-widget-asset-usage-Main-0").getAttribute(
        "aria-expanded",
      ),
    ).toBe("true");
  });

  it("usage drawer: a rejected load renders the failure alert, and an unused asset renders the none copy", async () => {
    const local: PageWidgetWire = {
      name: "LocalImg",
      type: "image",
      editable: true,
      asset: { name: "local.png", folderPath: "SiteA" },
    };
    const onLoadWidgetAssetUsage = vi
      .fn()
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValueOnce({
        referencingPages: [],
        referencingTemplates: [],
        usageCount: 0,
      });
    renderPanel({
      regions: [{ name: "Main", editable: true, widgets: [local] }],
      onLoadWidgetAssetUsage,
    });

    fireEvent.click(button("assembly-region-widget-asset-usage-Main-0"));
    const panel = screen.getByTestId(
      "assembly-region-widget-asset-usage-panel-Main-0",
    );
    await waitFor(() => {
      expect(panel.textContent).toContain("Could not load asset usage");
    });

    fireEvent.click(button("assembly-region-widget-asset-usage-Main-0"));
    await waitFor(() => {
      expect(panel.textContent).toContain("No other usage found");
    });
    // Local assets never get the shared-usage warning.
    expect(panel.querySelector('[role="alert"]')).toBeNull();
  });

  it("assetActionBusyKey disables only that widget's asset actions", () => {
    const widgets: PageWidgetWire[] = [
      {
        name: "A",
        type: "image",
        editable: true,
        asset: { name: "a.png", folderPath: "SiteA" },
      },
      {
        name: "B",
        type: "image",
        editable: true,
        asset: { name: "b.png", folderPath: "SiteA" },
      },
    ];
    renderPanel({
      regions: [{ name: "Main", editable: true, widgets }],
      onPromoteWidgetAsset: vi.fn(),
      assetActionBusyKey: "Main:0",
    });

    expect(button("assembly-region-widget-asset-promote-Main-0").disabled).toBe(true);
    expect(button("assembly-region-widget-asset-promote-Main-1").disabled).toBe(false);
    // Non-asset controls on the busy widget stay enabled.
    expect(button("assembly-region-widget-remove-Main-0").disabled).toBe(false);
  });

  it("browse-shared button appears only on unlocked regions with a handler and passes the region name", () => {
    const onBrowseSharedAssets = vi.fn();
    renderPanel({ onBrowseSharedAssets, onDropSharedAsset: vi.fn() });

    expect(screen.queryByTestId("assembly-region-browse-shared-Header")).toBeNull();
    fireEvent.click(button("assembly-region-browse-shared-Main"));
    expect(onBrowseSharedAssets).toHaveBeenCalledWith("Main");
    expect(
      screen.getByTestId("assembly-region-Main-asset-drop-hint"),
    ).toBeTruthy();
  });

  it("drop of a valid shared-asset payload calls onDrop; malformed payloads are refused", () => {
    const onDropSharedAsset = vi.fn();
    renderPanel({ onDropSharedAsset });

    const region = screen.getByTestId("assembly-region-Main");
    expect(region.getAttribute("data-shared-asset-drop")).toBe("true");
    expect(screen.getByTestId("assembly-region-Header").getAttribute("data-shared-asset-drop")).toBeNull();

    const payload = {
      assetPath: "Assets/SiteA/hero.jpg",
      name: "hero.jpg",
      type: "percImageAsset",
    };
    fireEvent.drop(region, {
      dataTransfer: {
        types: [SHARED_ASSET_DRAG_MIME],
        getData: () => serializeSharedAssetDrag(payload),
      },
    });
    expect(onDropSharedAsset).toHaveBeenCalledWith("Main", payload);

    onDropSharedAsset.mockClear();
    fireEvent.drop(region, {
      dataTransfer: {
        types: [SHARED_ASSET_DRAG_MIME],
        getData: () => "not-json{",
      },
    });
    expect(onDropSharedAsset).not.toHaveBeenCalled();
  });

  it("renders no undo/redo buttons until the host wires history handlers (#9244)", () => {
    renderPanel();

    expect(screen.queryByTestId("assembly-layout-override-undo")).toBeNull();
    expect(screen.queryByTestId("assembly-layout-override-redo")).toBeNull();
  });

  it("renders Undo/Redo with disabled states and fires each handler once (#9244)", () => {
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    renderPanel({ canUndo: true, canRedo: false, onUndo, onRedo });

    const undo = button("assembly-layout-override-undo");
    const redo = button("assembly-layout-override-redo");
    expect(undo.disabled).toBe(false);
    expect(redo.disabled).toBe(true);
    expect(undo.getAttribute("aria-label")).toMatch(/^Undo/);
    expect(redo.getAttribute("aria-label")).toMatch(/^Redo/);

    fireEvent.click(undo);
    fireEvent.click(redo);
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onRedo).not.toHaveBeenCalled();
  });

  it("starts localized accessible names with the visible label even when the TMX aria sentence does not (de, #9259)", () => {
    // Real de TMX segments: visible Redo is `Wiederholen`, while the
    // override-redo aria sentence is `Seitenüberschreibungsänderung
    // wiederherstellen` — it does not contain the visible label, so the
    // accessible name must be composed at runtime (WCAG 2.5.3).
    const german: Record<string, string> = {
      "perc.ui.design.modern@Undo": "Rückgängig machen",
      "perc.ui.design.modern@Redo": "Wiederholen",
      "perc.ui.assembly@Undo last page override change":
        "Letzte Seitenüberschreibungsänderung rückgängig machen",
      "perc.ui.assembly@Redo page override change":
        "Seitenüberschreibungsänderung wiederherstellen",
    };
    (window as unknown as { I18N: { message: (k: string) => string } }).I18N = {
      message: (k: string) => german[k] ?? k,
    };
    try {
      renderPanel({ canUndo: true, canRedo: true, onUndo: vi.fn(), onRedo: vi.fn() });

      const undo = button("assembly-layout-override-undo");
      const redo = button("assembly-layout-override-redo");
      expect(undo.textContent?.trim()).toBe("Rückgängig machen");
      expect(redo.textContent?.trim()).toBe("Wiederholen");
      expect(undo.getAttribute("aria-label")?.startsWith("Rückgängig machen")).toBe(true);
      expect(redo.getAttribute("aria-label")?.startsWith("Wiederholen")).toBe(true);
      expect(redo.getAttribute("aria-label")).toContain(
        "Seitenüberschreibungsänderung wiederherstellen",
      );
    } finally {
      delete (window as unknown as { I18N?: unknown }).I18N;
    }
  });

  it("renders no widget inspector until the host wires inspector handlers (#9488)", () => {
    renderPanel();
    expect(screen.queryByTestId("assembly-region-widget-properties-Main-0")).toBeNull();
    expect(screen.queryByTestId("assembly-region-cssclass-Main")).toBeNull();
    expect(screen.queryByTestId("assembly-region-widget-inspector-Main-0")).toBeNull();
  });

  it("opens the widget inspector for editable widgets only and fires field/property edits (#9488)", () => {
    const handlers = inspectorHandlers();
    renderPanel({ ...handlers, dirty: true });

    // Locked region widget and widget-level locked promo get no inspector.
    expect(screen.queryByTestId("assembly-region-widget-properties-Header-0")).toBeNull();
    expect(screen.queryByTestId("assembly-region-widget-properties-Main-2")).toBeNull();
    const toggle = button("assembly-region-widget-properties-Main-0");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const inspector = screen.getByTestId("assembly-region-widget-inspector-Main-0");
    expect(inspector).toBeTruthy();

    const nameInput = screen.getByTestId(
      "assembly-region-widget-inspector-Main-0-name",
    ) as HTMLInputElement;
    expect(nameInput.value).toBe("Hero");
    fireEvent.change(nameInput, { target: { value: "HeroMain" } });
    expect(handlers.onUpdateWidgetField).toHaveBeenCalledWith(
      "Main",
      0,
      "name",
      "HeroMain",
    );
    const descInput = screen.getByTestId(
      "assembly-region-widget-inspector-Main-0-description",
    ) as HTMLInputElement;
    fireEvent.change(descInput, { target: { value: "Lead banner" } });
    expect(handlers.onUpdateWidgetField).toHaveBeenCalledWith(
      "Main",
      0,
      "description",
      "Lead banner",
    );

    fireEvent.click(
      screen.getByTestId("assembly-region-widget-inspector-Main-0-prop-add"),
    );
    expect(handlers.onAddWidgetProperty).toHaveBeenCalledWith(
      "Main",
      0,
      "properties",
    );
    fireEvent.click(
      screen.getByTestId("assembly-region-widget-inspector-Main-0-cssprop-add"),
    );
    expect(handlers.onAddWidgetProperty).toHaveBeenCalledWith(
      "Main",
      0,
      "cssProperties",
    );

    // Close collapses the inspector.
    fireEvent.click(
      screen.getByTestId("assembly-region-widget-inspector-Main-0-close"),
    );
    expect(screen.queryByTestId("assembly-region-widget-inspector-Main-0")).toBeNull();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });

  it("fires property row update/remove from existing rows (#9488)", () => {
    const handlers = inspectorHandlers();
    const region = unlockedRegion();
    region.widgets[0] = {
      ...region.widgets[0]!,
      properties: [{ name: "variant", valueJson: '"wide"' }],
      cssProperties: [{ name: "class", valueJson: '"hero"' }],
    };
    renderPanel({ ...handlers, regions: [lockedRegion(), region], dirty: true });
    fireEvent.click(button("assembly-region-widget-properties-Main-0"));

    const propName = screen.getByTestId(
      "assembly-region-widget-inspector-Main-0-prop-name-0",
    ) as HTMLInputElement;
    expect(propName.value).toBe("variant");
    fireEvent.change(propName, { target: { value: "layout" } });
    expect(handlers.onUpdateWidgetProperty).toHaveBeenCalledWith(
      "Main",
      0,
      "properties",
      0,
      { name: "layout" },
    );
    const cssValue = screen.getByTestId(
      "assembly-region-widget-inspector-Main-0-cssprop-value-0",
    ) as HTMLInputElement;
    fireEvent.change(cssValue, { target: { value: '"landing"' } });
    expect(handlers.onUpdateWidgetProperty).toHaveBeenCalledWith(
      "Main",
      0,
      "cssProperties",
      0,
      { valueJson: '"landing"' },
    );
    fireEvent.click(
      screen.getByTestId("assembly-region-widget-inspector-Main-0-prop-remove-0"),
    );
    expect(handlers.onRemoveWidgetProperty).toHaveBeenCalledWith(
      "Main",
      0,
      "properties",
      0,
    );
  });

  it("region cssClass edits unlocked regions and stays read-only text on locked regions (#9488)", () => {
    const handlers = inspectorHandlers();
    const locked = { ...lockedRegion(), cssClass: "tpl-head" };
    const unlocked = { ...unlockedRegion(), cssClass: "landing" };
    renderPanel({
      ...handlers,
      regions: [locked, unlocked],
      dirty: true,
    });
    const cssInput = screen.getByTestId(
      "assembly-region-cssclass-Main",
    ) as HTMLInputElement;
    expect(cssInput.value).toBe("landing");
    fireEvent.change(cssInput, { target: { value: "home-hero" } });
    expect(handlers.onUpdateRegionCssClass).toHaveBeenCalledWith(
      "Main",
      "home-hero",
    );
    // Locked region: no input, template class shown read-only.
    expect(screen.queryByTestId("assembly-region-cssclass-Header")).toBeNull();
    expect(
      screen.getByTestId("assembly-region-cssclass-Header-readonly").textContent,
    ).toContain("tpl-head");
  });

  it("renders the Column span select for unlocked regions only when wired, preserving custom classes (#9711)", () => {
    const onUpdateRegionColumnSpan = vi.fn();
    const locked = { ...lockedRegion(), cssClass: "tpl-head hspan_3" };
    const unlocked = { ...unlockedRegion(), cssClass: "landing hspan_4 hero" };
    renderPanel({
      regions: [locked, unlocked],
      dirty: true,
      onUpdateRegionColumnSpan,
    });

    expect(
      screen.getByTestId("assembly-page-regions-column-span-hint").textContent,
    ).toContain("Alt+[ / Alt+]");

    const select = screen.getByTestId(
      "assembly-region-column-span-Main",
    ) as HTMLSelectElement;
    expect(select.value).toBe("4");
    expect(select.disabled).toBe(false);
    expect(select.getAttribute("aria-label")).toContain("Column span for region Main");

    fireEvent.change(select, { target: { value: "8" } });
    expect(onUpdateRegionColumnSpan).toHaveBeenCalledWith("Main", 8);
    fireEvent.change(select, { target: { value: "" } });
    expect(onUpdateRegionColumnSpan).toHaveBeenLastCalledWith("Main", null);

    // Locked region: no select, span shown read-only, region not focusable.
    expect(screen.queryByTestId("assembly-region-column-span-Header")).toBeNull();
    expect(
      screen.getByTestId("assembly-region-column-span-Header-readonly").textContent,
    ).toContain("3 of 12 columns");
    expect(
      screen.getByTestId("assembly-region-Header").getAttribute("tabindex"),
    ).toBeNull();
    expect(
      screen.getByTestId("assembly-region-Main").getAttribute("tabindex"),
    ).toBe("0");
    expect(
      screen.getByTestId("assembly-region-Main").getAttribute("aria-keyshortcuts"),
    ).toBe("Alt+[ Alt+]");
  });

  it("renders no Column span controls until the host wires onUpdateRegionColumnSpan (#9711)", () => {
    renderPanel();
    expect(screen.queryByTestId("assembly-region-column-span-Main")).toBeNull();
    expect(screen.queryByTestId("assembly-page-regions-column-span-hint")).toBeNull();
    expect(
      screen.getByTestId("assembly-region-Main").getAttribute("tabindex"),
    ).toBeNull();
  });

  it("token-less regions report Full width in the select and resize by keyboard within 1-12 (#9711)", () => {
    const onUpdateRegionColumnSpan = vi.fn();
    const unlocked = { ...unlockedRegion(), cssClass: "landing" };
    renderPanel({
      regions: [unlocked],
      dirty: true,
      onUpdateRegionColumnSpan,
    });
    const select = screen.getByTestId(
      "assembly-region-column-span-Main",
    ) as HTMLSelectElement;
    expect(select.value).toBe("");

    const regionEl = screen.getByTestId("assembly-region-Main");
    // Token-less grow is a no-op; shrink writes the first token (11).
    fireEvent.keyDown(regionEl, { key: "]", altKey: true });
    expect(onUpdateRegionColumnSpan).not.toHaveBeenCalled();
    fireEvent.keyDown(regionEl, { key: "[", altKey: true });
    expect(onUpdateRegionColumnSpan).toHaveBeenCalledWith("Main", 11);
    // No Alt modifier: no resize.
    fireEvent.keyDown(regionEl, { key: "]" });
    expect(onUpdateRegionColumnSpan).toHaveBeenCalledTimes(1);
    // Chords from descendant controls never resize (typing guard parity).
    fireEvent.keyDown(select, { key: "]", altKey: true });
    expect(onUpdateRegionColumnSpan).toHaveBeenCalledTimes(1);
  });

  it("keyboard resize respects span bounds and the saving state (#9711)", () => {
    const onUpdateRegionColumnSpan = vi.fn();
    const atMax = { ...unlockedRegion(), cssClass: "hspan_12" };
    renderPanel({
      regions: [atMax],
      dirty: true,
      onUpdateRegionColumnSpan,
    });
    const regionEl = screen.getByTestId("assembly-region-Main");
    fireEvent.keyDown(regionEl, { key: "]", altKey: true });
    expect(onUpdateRegionColumnSpan).not.toHaveBeenCalled();
    fireEvent.keyDown(regionEl, { key: "[", altKey: true });
    expect(onUpdateRegionColumnSpan).toHaveBeenCalledWith("Main", 11);
  });

  it("disables the Column span select while saving (#9711)", () => {
    renderPanel({
      regions: [{ ...unlockedRegion(), cssClass: "hspan_2" }],
      saving: true,
      dirty: true,
      onUpdateRegionColumnSpan: vi.fn(),
    });
    const select = screen.getByTestId(
      "assembly-region-column-span-Main",
    ) as HTMLSelectElement;
    expect(select.disabled).toBe(true);
  });

  it("validation on touched inspector widgets blocks Save until fixed (#9488)", () => {
    const handlers = inspectorHandlers();
    const region = unlockedRegion();
    region.widgets[0] = { ...region.widgets[0]!, name: "" };
    renderPanel({ ...handlers, regions: [lockedRegion(), region], dirty: true });
    const save = button("assembly-layout-override-save");
    // Untouched invalid data never wedges the save.
    expect(save.disabled).toBe(false);
    fireEvent.click(button("assembly-region-widget-properties-Main-0"));
    expect(
      screen.getByTestId("assembly-region-widget-inspector-Main-0-error")
        .textContent,
    ).toContain("Widget name is required.");
    // Still untouched: merely opening the inspector does not block.
    expect(save.disabled).toBe(false);
    fireEvent.change(
      screen.getByTestId("assembly-region-widget-inspector-Main-0-description"),
      { target: { value: "Lead" } },
    );
    expect(handlers.onUpdateWidgetField).toHaveBeenCalledWith(
      "Main",
      0,
      "description",
      "Lead",
    );
    expect(save.disabled).toBe(true);
  });

  it("keeps the Save gate on a touched widget after a reorder move (codex #9488)", () => {
    const handlers = inspectorHandlers();
    const baseProps: PageRegionOverridesPanelProps = {
      regions: [],
      widgetOptions: WIDGET_OPTIONS,
      saving: false,
      dirty: true,
      notice: null,
      noticeRole: "status",
      onMove: vi.fn(),
      onRemove: vi.fn(),
      onAdd: vi.fn(),
      onSave: vi.fn(),
      onDiscard: vi.fn(),
      ...handlers,
    };
    const heroBlank: PageRegionWire = {
      name: "Main",
      type: "PAGE",
      editable: true,
      widgets: [
        { id: "w2", name: "", type: "hero", editable: true },
        { id: "w3", name: "Text", type: "text", editable: true },
      ],
    };
    const { rerender } = render(
      <PageRegionOverridesPanel {...baseProps} regions={[heroBlank]} />,
    );
    fireEvent.click(button("assembly-region-widget-properties-Main-0"));
    fireEvent.change(
      screen.getByTestId("assembly-region-widget-inspector-Main-0-description"),
      { target: { value: "Lead" } },
    );
    expect(button("assembly-layout-override-save").disabled).toBe(true);

    // The invalid widget moves to index 1 (Text takes its old position):
    // the touched identity must follow the widget, not the position.
    const moved: PageRegionWire = {
      ...heroBlank,
      widgets: [heroBlank.widgets[1]!, heroBlank.widgets[0]!],
    };
    rerender(<PageRegionOverridesPanel {...baseProps} regions={[moved]} />);
    expect(button("assembly-layout-override-save").disabled).toBe(true);
  });

  it("gates Save for a moved unsaved widget with a blank name (codex round 2 #9488)", () => {
    const handlers = inspectorHandlers();
    const baseProps: PageRegionOverridesPanelProps = {
      regions: [],
      widgetOptions: WIDGET_OPTIONS,
      saving: false,
      dirty: true,
      notice: null,
      noticeRole: "status",
      onMove: vi.fn(),
      onRemove: vi.fn(),
      onAdd: vi.fn(),
      onSave: vi.fn(),
      onDiscard: vi.fn(),
      ...handlers,
    };
    const unsavedBlank: PageRegionWire = {
      name: "Main",
      type: "PAGE",
      editable: true,
      widgets: [
        { name: "", type: "hero", editable: true },
        { id: "w3", name: "Text", type: "text", editable: true },
      ],
    };
    const { rerender } = render(
      <PageRegionOverridesPanel {...baseProps} regions={[unsavedBlank]} />,
    );
    fireEvent.click(button("assembly-region-widget-properties-Main-0"));
    fireEvent.change(
      screen.getByTestId("assembly-region-widget-inspector-Main-0-description"),
      { target: { value: "Lead" } },
    );
    expect(button("assembly-layout-override-save").disabled).toBe(true);

    // Move the unsaved widget to index 1: its blank name must still gate.
    const moved: PageRegionWire = {
      ...unsavedBlank,
      widgets: [unsavedBlank.widgets[1]!, unsavedBlank.widgets[0]!],
    };
    rerender(<PageRegionOverridesPanel {...baseProps} regions={[moved]} />);
    expect(button("assembly-layout-override-save").disabled).toBe(true);
  });

  it("keeps touched validation across undo-to-clean and redo (codex round 3 #9488)", () => {
    const handlers = inspectorHandlers();
    const baseProps: PageRegionOverridesPanelProps = {
      regions: [],
      widgetOptions: WIDGET_OPTIONS,
      saving: false,
      dirty: true,
      notice: null,
      noticeRole: "status",
      onMove: vi.fn(),
      onRemove: vi.fn(),
      onAdd: vi.fn(),
      onSave: vi.fn(),
      onDiscard: vi.fn(),
      ...handlers,
    };
    const blankName: PageRegionWire = {
      name: "Main",
      type: "PAGE",
      editable: true,
      widgets: [{ id: "w2", name: "", type: "hero", editable: true }],
    };
    const { rerender } = render(
      <PageRegionOverridesPanel {...baseProps} regions={[blankName]} />,
    );
    fireEvent.click(button("assembly-region-widget-properties-Main-0"));
    fireEvent.change(
      screen.getByTestId("assembly-region-widget-inspector-Main-0-description"),
      { target: { value: "Lead" } },
    );
    expect(button("assembly-layout-override-save").disabled).toBe(true);

    // Undo to the clean baseline (dirty=false), then redo the invalid
    // edit (dirty=true, same invalid regions): the gate must still hold.
    rerender(
      <PageRegionOverridesPanel
        {...baseProps}
        dirty={false}
        regions={[blankName]}
      />,
    );
    rerender(<PageRegionOverridesPanel {...baseProps} regions={[blankName]} />);
    expect(button("assembly-layout-override-save").disabled).toBe(true);
  });

  it("clears touched validation on explicit discard (codex round 4 #9488)", () => {
    const handlers = inspectorHandlers();
    const baseProps: PageRegionOverridesPanelProps = {
      regions: [],
      widgetOptions: WIDGET_OPTIONS,
      saving: false,
      dirty: true,
      notice: null,
      noticeRole: "status",
      onMove: vi.fn(),
      onRemove: vi.fn(),
      onAdd: vi.fn(),
      onSave: vi.fn(),
      onDiscard: vi.fn(),
      ...handlers,
    };
    const legacyBlank: PageRegionWire = {
      name: "Main",
      type: "PAGE",
      editable: true,
      widgets: [{ id: "w2", name: "", type: "hero", editable: true }],
    };
    const { rerender } = render(
      <PageRegionOverridesPanel {...baseProps} regions={[legacyBlank]} />,
    );
    fireEvent.click(button("assembly-region-widget-properties-Main-0"));
    fireEvent.change(
      screen.getByTestId("assembly-region-widget-inspector-Main-0-description"),
      { target: { value: "Lead" } },
    );
    expect(button("assembly-layout-override-save").disabled).toBe(true);

    fireEvent.click(button("assembly-layout-override-discard"));
    expect(baseProps.onDiscard).toHaveBeenCalledTimes(1);
    // Discard restored the (legacy blank-name) baseline; a later
    // unrelated edit (dirty again) must not inherit the touched gate.
    rerender(<PageRegionOverridesPanel {...baseProps} regions={[legacyBlank]} />);
    expect(button("assembly-layout-override-save").disabled).toBe(false);
  });

  it("preserves inspector focus when renaming an unsaved widget (codex #9488)", () => {
    const handlers = inspectorHandlers();
    const baseProps: PageRegionOverridesPanelProps = {
      regions: [],
      widgetOptions: WIDGET_OPTIONS,
      saving: false,
      dirty: true,
      notice: null,
      noticeRole: "status",
      onMove: vi.fn(),
      onRemove: vi.fn(),
      onAdd: vi.fn(),
      onSave: vi.fn(),
      onDiscard: vi.fn(),
      ...handlers,
    };
    const unsaved = (name: string): PageRegionWire => ({
      name: "Main",
      type: "PAGE",
      editable: true,
      widgets: [{ name, type: "hero", editable: true }],
    });
    const { rerender } = render(
      <PageRegionOverridesPanel {...baseProps} regions={[unsaved("New")]} />,
    );
    fireEvent.click(button("assembly-region-widget-properties-Main-0"));
    const nameInput = screen.getByTestId(
      "assembly-region-widget-inspector-Main-0-name",
    ) as HTMLInputElement;
    nameInput.focus();
    expect(document.activeElement).toBe(nameInput);

    rerender(
      <PageRegionOverridesPanel {...baseProps} regions={[unsaved("Newer")]} />,
    );
    const renamedInput = screen.getByTestId(
      "assembly-region-widget-inspector-Main-0-name",
    ) as HTMLInputElement;
    expect(renamedInput.value).toBe("Newer");
    expect(document.activeElement).toBe(renamedInput);
  });

  it("disables Undo/Redo while saving even when the history stacks allow them (#9244)", () => {
    renderPanel({
      saving: true,
      canUndo: true,
      canRedo: true,
      onUndo: vi.fn(),
      onRedo: vi.fn(),
    });

    expect(button("assembly-layout-override-undo").disabled).toBe(true);
    expect(button("assembly-layout-override-redo").disabled).toBe(true);
  });
});
