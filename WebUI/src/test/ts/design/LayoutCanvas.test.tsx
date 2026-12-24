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

import { render, screen } from "@testing-library/react";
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
function makeLayout(): PageTemplateLayout {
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
      children: [{ kind: "region", region: CONTENT_REGION }],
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

function renderCanvas(selectedWidgetId: string) {
  const layout = makeLayout();
  return render(
    <LayoutCanvas
      layout={layout}
      flatRegions={flattenRegions(layout.rootRegion)}
      widgetOptions={[]}
      selectedRegionId="content"
      selectedWidgetId={selectedWidgetId}
      disabled={false}
      onSelectRegion={vi.fn()}
      onSelectWidget={vi.fn()}
      onDropRegion={vi.fn()}
      onDropNewRegion={vi.fn()}
      onDropWidgetDefinition={vi.fn()}
      onDropWidgetMove={vi.fn()}
      onSplitRegion={vi.fn()}
      onRemoveRegion={vi.fn()}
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
