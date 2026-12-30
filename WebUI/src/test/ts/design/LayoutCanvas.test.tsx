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
import type {
  LayoutRegion,
  PageTemplateLayout,
} from "../../../main/ts/api/design/types";
import { LayoutCanvas } from "../../../main/ts/design/LayoutCanvas";
import { flattenRegions } from "../../../main/ts/design/pageTemplateLayoutModel";

const CONTENT_REGION: LayoutRegion = {
  kind: "region",
  regionId: "content",
  startTag: '<div id="content">',
  endTag: "</div>",
  cssClass: "",
  attributes: [],
  children: [],
};

/**
 * One region holding an empty-id widget (index 0, anticipated by the canvas
 * key/hover handling and {@code cloneWidgetItem}'s {@code ""} default) beside
 * a normal id-bearing widget (index 1).
 */
function makeLayout(
  contentStartTag: string = CONTENT_REGION.startTag,
): PageTemplateLayout {
  return {
    id: "1-101-7",
    name: "sample.layout",
    label: "Sample Layout",
    description: "",
    theme: "perc-default",
    cssOverride: "",
    cssRegion: "",
    bodyMarkup: "",
    htmlHeader: "",
    readOnly: false,
    rootRegion: {
      kind: "region",
      regionId: "percRoot",
      startTag: "",
      endTag: "",
      cssClass: "",
      attributes: [],
      children: [
        {
          kind: "region",
          region: { ...CONTENT_REGION, startTag: contentStartTag },
        },
      ],
    },
    regionWidgets: [
      {
        regionId: "content",
        widgets: [
          {
            id: "",
            definitionId: "percWidgetOne",
            name: "Unsaved Widget",
            description: "",
            properties: [],
            cssProperties: [],
          },
          {
            id: "957627309",
            definitionId: "percWidgetOne",
            name: "Hero",
            description: "",
            properties: [],
            cssProperties: [],
          },
        ],
      },
    ],
    sourceXml: "",
  };
}

function renderCanvas(
  selectedWidgetId: string,
  onResizeRegion: (path: readonly number[], span: number) => void = vi.fn(),
  contentStartTag?: string,
  disabled = false,
) {
  const layout = makeLayout(contentStartTag);
  return render(
    <LayoutCanvas
      layout={layout}
      flatRegions={flattenRegions(layout.rootRegion)}
      widgetOptions={[]}
      selectedRegionId="content"
      selectedWidgetId={selectedWidgetId}
      disabled={disabled}
      onSelectRegion={vi.fn()}
      onSelectWidget={vi.fn()}
      onDropRegion={vi.fn()}
      onDropNewRegion={vi.fn()}
      onDropWidgetDefinition={vi.fn()}
      onDropWidgetMove={vi.fn()}
      onSplitRegion={vi.fn()}
      onRemoveRegion={vi.fn()}
      onResizeRegion={onResizeRegion}
    />,
  );
}

describe("LayoutCanvas widget selection (#8964, erlang-fix r5)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("does not mark an empty-id widget selected when nothing is selected", () => {
    // The editor passes "" for none-selected; "" === "" must not select.
    renderCanvas("");
    const emptyIdWidget = screen.getByTestId("design-layout-canvas-widget-0-0");
    expect(emptyIdWidget.getAttribute("aria-pressed")).toBe("false");
    expect(emptyIdWidget.getAttribute("data-selected")).toBeNull();
    const normalWidget = screen.getByTestId("design-layout-canvas-widget-0-1");
    expect(normalWidget.getAttribute("aria-pressed")).toBe("false");
    expect(normalWidget.getAttribute("data-selected")).toBeNull();
  });

  it("still marks a widget selected when its non-empty id matches", () => {
    renderCanvas("957627309");
    const normalWidget = screen.getByTestId("design-layout-canvas-widget-0-1");
    expect(normalWidget.getAttribute("aria-pressed")).toBe("true");
    expect(normalWidget.getAttribute("data-selected")).toBe("true");
    const emptyIdWidget = screen.getByTestId("design-layout-canvas-widget-0-0");
    expect(emptyIdWidget.getAttribute("aria-pressed")).toBe("false");
    expect(emptyIdWidget.getAttribute("data-selected")).toBeNull();
  });
});

describe("LayoutCanvas region resize (#9245)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("exposes the saved span on the resize slider and value chip", () => {
    renderCanvas(
      "",
      vi.fn(),
      '<div class="perc-region hspan_8 vspan_4" id="content">',
    );
    const slider = screen.getByTestId("design-layout-canvas-resize-0");
    expect(slider.getAttribute("role")).toBe("slider");
    expect(slider.getAttribute("aria-valuemin")).toBe("1");
    expect(slider.getAttribute("aria-valuemax")).toBe("12");
    expect(slider.getAttribute("aria-valuenow")).toBe("8");
    expect(
      screen.getByTestId("design-layout-canvas-resize-value-0").textContent,
    ).toBe("8/12");
    // The box itself narrows to the span fraction (visual indicator).
    expect(
      screen.getByTestId("design-layout-canvas-region-0").style.width,
    ).toBe(`${(8 / 12) * 100}%`);
  });

  it("does not compound span width percentages into nested regions", () => {
    // Theme hspan widths are absolute (80px/column): an hspan_8 child of an
    // hspan_8 parent renders at the same 640px, not 2/3 of the parent. The
    // width fraction therefore applies only at the top level (plus drag
    // previews); nested boxes keep block width and show the span chip.
    const inner: LayoutRegion = {
      kind: "region",
      regionId: "inner",
      startTag: '<div class="perc-region hspan_8" id="inner">',
      endTag: "</div>",
      cssClass: "",
      attributes: [],
      children: [],
    };
    const outer: LayoutRegion = {
      kind: "region",
      regionId: "outer",
      startTag: '<div class="perc-region hspan_8" id="outer">',
      endTag: "</div>",
      cssClass: "",
      attributes: [],
      children: [{ kind: "region", region: inner }],
    };
    const layout: PageTemplateLayout = {
      ...makeLayout(),
      rootRegion: {
        kind: "region",
        regionId: "percRoot",
        startTag: "",
        endTag: "",
        cssClass: "",
        attributes: [],
        children: [{ kind: "region", region: outer }],
      },
      regionWidgets: [],
    };
    render(
      <LayoutCanvas
        layout={layout}
        flatRegions={flattenRegions(layout.rootRegion)}
        widgetOptions={[]}
        selectedRegionId="outer"
        selectedWidgetId=""
        disabled={false}
        onSelectRegion={vi.fn()}
        onSelectWidget={vi.fn()}
        onDropRegion={vi.fn()}
        onDropNewRegion={vi.fn()}
        onDropWidgetDefinition={vi.fn()}
        onDropWidgetMove={vi.fn()}
        onSplitRegion={vi.fn()}
        onRemoveRegion={vi.fn()}
        onResizeRegion={vi.fn()}
      />,
    );
    expect(
      screen.getByTestId("design-layout-canvas-region-0").style.width,
    ).toBe(`${(8 / 12) * 100}%`);
    expect(
      screen.getByTestId("design-layout-canvas-region-1").style.width,
    ).toBe("");
    expect(
      screen.getByTestId("design-layout-canvas-resize-value-1").textContent,
    ).toBe("8/12");
  });

  it("defaults a token-less region slider to the full 12 columns", () => {
    renderCanvas("");
    expect(
      screen
        .getByTestId("design-layout-canvas-resize-0")
        .getAttribute("aria-valuenow"),
    ).toBe("12");
    expect(
      screen.getByTestId("design-layout-canvas-region-0").style.width,
    ).toBe("");
  });

  it("commits arrow/Home/End slider keys once per press", () => {
    const onResizeRegion = vi.fn();
    renderCanvas(
      "",
      onResizeRegion,
      '<div class="perc-region hspan_8" id="content">',
    );
    const slider = screen.getByTestId("design-layout-canvas-resize-0");
    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    expect(onResizeRegion).toHaveBeenLastCalledWith([0], 7);
    fireEvent.keyDown(slider, { key: "ArrowUp" });
    expect(onResizeRegion).toHaveBeenLastCalledWith([0], 9);
    fireEvent.keyDown(slider, { key: "Home" });
    expect(onResizeRegion).toHaveBeenLastCalledWith([0], 1);
    fireEvent.keyDown(slider, { key: "End" });
    expect(onResizeRegion).toHaveBeenLastCalledWith([0], 12);
    expect(onResizeRegion).toHaveBeenCalledTimes(4);
  });

  it("does not materialize hspan_12 for ArrowRight on a token-less region", () => {
    const onResizeRegion = vi.fn();
    renderCanvas("", onResizeRegion);
    const slider = screen.getByTestId("design-layout-canvas-resize-0");
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(onResizeRegion).not.toHaveBeenCalled();
    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    expect(onResizeRegion).toHaveBeenCalledWith([0], 11);
  });

  it("commits a same-span resize when an inline width overrides the span (#9290)", () => {
    const onResizeRegion = vi.fn();
    renderCanvas(
      "",
      onResizeRegion,
      '<div class="perc-region hspan_12" style="width:80px" id="content">',
    );
    const slider = screen.getByTestId("design-layout-canvas-resize-0");
    // End restates 12, but the inline width must be stripped by the model.
    fireEvent.keyDown(slider, { key: "End" });
    expect(onResizeRegion).toHaveBeenCalledTimes(1);
    expect(onResizeRegion).toHaveBeenCalledWith([0], 12);
  });

  it("commits End on a token-less region with a narrowing inline width (#9290)", () => {
    const onResizeRegion = vi.fn();
    renderCanvas(
      "",
      onResizeRegion,
      '<div class="perc-region" style="width:80px" id="content">',
    );
    const slider = screen.getByTestId("design-layout-canvas-resize-0");
    fireEvent.keyDown(slider, { key: "End" });
    expect(onResizeRegion).toHaveBeenCalledTimes(1);
    expect(onResizeRegion).toHaveBeenCalledWith([0], 12);
  });

  it("does not commit End on a token-less region already enforcing width:100% (#9290)", () => {
    const onResizeRegion = vi.fn();
    renderCanvas(
      "",
      onResizeRegion,
      '<div class="perc-region" style="width:100%" id="content">',
    );
    const slider = screen.getByTestId("design-layout-canvas-resize-0");
    fireEvent.keyDown(slider, { key: "End" });
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(onResizeRegion).not.toHaveBeenCalled();
  });

  it("previews during pointer drag and commits once on release", () => {
    const onResizeRegion = vi.fn();
    renderCanvas(
      "",
      onResizeRegion,
      '<div class="perc-region hspan_8" id="content">',
    );
    const slider = screen.getByTestId("design-layout-canvas-resize-0");
    // jsdom reports a 0px box, exercising the 24px-per-column fallback.
    fireEvent.pointerDown(slider, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(slider, { clientX: 124, pointerId: 1 });
    expect(
      screen.getByTestId("design-layout-canvas-resize-value-0").textContent,
    ).toBe("9/12");
    // Preview tracks the pointer in pixels from the captured starting
    // size (0px in jsdom + 24px delta), with no rescale jump at drag start.
    expect(
      screen.getByTestId("design-layout-canvas-region-0").style.width,
    ).toBe("24px");
    expect(onResizeRegion).not.toHaveBeenCalled();
    fireEvent.pointerUp(slider, { clientX: 124, pointerId: 1 });
    expect(onResizeRegion).toHaveBeenCalledTimes(1);
    expect(onResizeRegion).toHaveBeenCalledWith([0], 9);
  });

  it("cancels a drag on pointercancel without committing", () => {
    const onResizeRegion = vi.fn();
    renderCanvas(
      "",
      onResizeRegion,
      '<div class="perc-region hspan_8" id="content">',
    );
    const slider = screen.getByTestId("design-layout-canvas-resize-0");
    fireEvent.pointerDown(slider, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(slider, { clientX: 220, pointerId: 1 });
    fireEvent.pointerCancel(slider, { clientX: 220, pointerId: 1 });
    expect(onResizeRegion).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("design-layout-canvas-resize-value-0").textContent,
    ).toBe("8/12");
  });

  it("ignores resize gestures while disabled", () => {
    const onResizeRegion = vi.fn();
    renderCanvas(
      "",
      onResizeRegion,
      '<div class="perc-region hspan_8" id="content">',
      true,
    );
    const slider = screen.getByTestId("design-layout-canvas-resize-0");
    expect(slider.getAttribute("tabindex")).toBe("-1");
    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    fireEvent.pointerDown(slider, { clientX: 100, pointerId: 1 });
    fireEvent.pointerUp(slider, { clientX: 40, pointerId: 1 });
    expect(onResizeRegion).not.toHaveBeenCalled();
  });
});

describe("LayoutCanvas selected-widget toolbar (#9489)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  function renderWithToolbar(options: {
    selectedWidgetId?: string;
    disabled?: boolean;
    clipboardAvailable?: boolean;
    withCallbacks?: boolean;
  }) {
    const layout = makeLayout();
    const onDuplicate = vi.fn();
    const onCopy = vi.fn();
    const onPaste = vi.fn();
    const withCallbacks = options.withCallbacks !== false;
    return {
      ...render(
        <LayoutCanvas
          layout={layout}
          flatRegions={flattenRegions(layout.rootRegion)}
          widgetOptions={[]}
          selectedRegionId="content"
          selectedWidgetId={options.selectedWidgetId ?? "957627309"}
          disabled={options.disabled ?? false}
          onSelectRegion={vi.fn()}
          onSelectWidget={vi.fn()}
          onDropRegion={vi.fn()}
          onDropNewRegion={vi.fn()}
          onDropWidgetDefinition={vi.fn()}
          onDropWidgetMove={vi.fn()}
          onSplitRegion={vi.fn()}
          onRemoveRegion={vi.fn()}
          onResizeRegion={vi.fn()}
          onDuplicateWidget={withCallbacks ? onDuplicate : undefined}
          onCopyWidget={withCallbacks ? onCopy : undefined}
          onPasteWidget={withCallbacks ? onPaste : undefined}
          clipboardAvailable={options.clipboardAvailable ?? false}
        />,
      ),
      onDuplicate,
      onCopy,
      onPaste,
    };
  }

  it("wires Duplicate, Copy, and clipboard-gated Paste on the selected widget", () => {
    const { onDuplicate, onCopy, onPaste } = renderWithToolbar({
      clipboardAvailable: false,
    });
    expect(
      screen.getByTestId("design-layout-canvas-widget-toolbar-0"),
    ).toBeTruthy();
    const duplicate = screen.getByTestId(
      "design-layout-canvas-widget-duplicate-0-1",
    ) as HTMLButtonElement;
    const copy = screen.getByTestId(
      "design-layout-canvas-widget-copy-0-1",
    ) as HTMLButtonElement;
    const paste = screen.getByTestId(
      "design-layout-canvas-widget-paste-0-1",
    ) as HTMLButtonElement;
    expect(paste.disabled).toBe(true);
    fireEvent.click(duplicate);
    fireEvent.click(copy);
    fireEvent.click(paste);
    expect(onDuplicate).toHaveBeenCalledWith("content", 1);
    expect(onCopy).toHaveBeenCalledWith("content", 1);
    expect(onPaste).not.toHaveBeenCalled();
  });

  it("enables Paste once a widget has been copied", () => {
    const { onPaste } = renderWithToolbar({ clipboardAvailable: true });
    const paste = screen.getByTestId(
      "design-layout-canvas-widget-paste-0-1",
    ) as HTMLButtonElement;
    expect(paste.disabled).toBe(false);
    fireEvent.click(paste);
    expect(onPaste).toHaveBeenCalledWith("content");
  });

  it("omits the toolbar without callbacks or when the selection is elsewhere", () => {
    const { unmount } = renderWithToolbar({ withCallbacks: false });
    expect(
      screen.queryByTestId("design-layout-canvas-widget-toolbar-0"),
    ).toBeNull();
    unmount();
    renderWithToolbar({ selectedWidgetId: "missing-widget" });
    expect(
      screen.queryByTestId("design-layout-canvas-widget-toolbar-0"),
    ).toBeNull();
  });

  it("disables the toolbar actions while the editor is busy or read-only", () => {
    renderWithToolbar({ disabled: true, clipboardAvailable: true });
    const duplicate = screen.getByTestId(
      "design-layout-canvas-widget-duplicate-0-1",
    ) as HTMLButtonElement;
    const copy = screen.getByTestId(
      "design-layout-canvas-widget-copy-0-1",
    ) as HTMLButtonElement;
    const paste = screen.getByTestId(
      "design-layout-canvas-widget-paste-0-1",
    ) as HTMLButtonElement;
    expect(duplicate.disabled).toBe(true);
    expect(copy.disabled).toBe(true);
    expect(paste.disabled).toBe(true);
  });
});
