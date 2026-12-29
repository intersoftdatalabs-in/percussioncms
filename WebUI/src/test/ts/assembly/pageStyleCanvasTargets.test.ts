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

import { describe, expect, it } from "vitest";
import type { TemplatePreviewRegionInput } from "../../../main/ts/design/pageTemplateStylePreview";
import {
  pageStyleRegionTarget,
  pageStyleWidgetTarget,
  resolvePageStyleCanvasMessage,
  resolvePageStyleCanvasTarget,
  samePageStyleTarget,
} from "../../../main/ts/assembly/pageStyleCanvasTargets";
import { createCanvasMessage } from "../../../main/ts/visualCanvas";

function regions(): TemplatePreviewRegionInput[] {
  return [
    {
      regionId: "Header",
      cssClass: "",
      depth: 0,
      widgets: [{ widgetId: "w1", name: "Nav" }],
    },
    {
      regionId: "Main",
      cssClass: "",
      depth: 0,
      widgets: [
        { widgetId: "w2", name: "Hero" },
        { widgetId: "", name: "Unsaved widget" },
      ],
    },
  ];
}

describe("pageStyleCanvasTargets (#9406)", () => {
  it("builds region and widget targets and fails closed on blank ids", () => {
    expect(pageStyleRegionTarget("Main")).toEqual({
      kind: "region",
      regionId: "Main",
    });
    expect(pageStyleWidgetTarget("Main", "w2")).toEqual({
      kind: "widget",
      regionId: "Main",
      widgetId: "w2",
    });
    expect(pageStyleRegionTarget("")).toBeNull();
    expect(pageStyleRegionTarget("   ")).toBeNull();
    expect(pageStyleWidgetTarget("Main", "")).toBeNull();
    expect(pageStyleWidgetTarget("", "w2")).toBeNull();
  });

  it("compares targets structurally, null-safely", () => {
    const region = { kind: "region" as const, regionId: "Main" };
    const widget = { kind: "widget" as const, regionId: "Main", widgetId: "w2" };
    expect(samePageStyleTarget(null, null)).toBe(true);
    expect(samePageStyleTarget(null, region)).toBe(false);
    expect(samePageStyleTarget(region, { kind: "region", regionId: "Main" })).toBe(
      true,
    );
    expect(samePageStyleTarget(region, { kind: "region", regionId: "Header" })).toBe(
      false,
    );
    expect(samePageStyleTarget(widget, region)).toBe(false);
    expect(
      samePageStyleTarget(widget, {
        kind: "widget",
        regionId: "Main",
        widgetId: "w2",
      }),
    ).toBe(true);
    expect(
      samePageStyleTarget(widget, {
        kind: "widget",
        regionId: "Main",
        widgetId: "w3",
      }),
    ).toBe(false);
  });

  it("accepts only known region/widget targets present in the sketched regions", () => {
    const list = regions();
    expect(
      resolvePageStyleCanvasTarget(list, {
        kind: "region",
        regionId: "Main",
      }),
    ).toEqual({ kind: "region", regionId: "Main" });
    expect(
      resolvePageStyleCanvasTarget(list, {
        kind: "widget",
        regionId: "Main",
        widgetId: "w2",
      }),
    ).toEqual({ kind: "widget", regionId: "Main", widgetId: "w2" });
    expect(
      resolvePageStyleCanvasTarget(list, {
        kind: "region",
        regionId: "Ghost",
      }),
    ).toBeNull();
    expect(
      resolvePageStyleCanvasTarget(list, {
        kind: "widget",
        regionId: "Main",
        widgetId: "ghost",
      }),
    ).toBeNull();
    // Widgets with blank ids are sketched but never selectable.
    expect(
      resolvePageStyleCanvasTarget(list, {
        kind: "widget",
        regionId: "Main",
        widgetId: "",
      }),
    ).toBeNull();
    expect(
      resolvePageStyleCanvasTarget(list, { kind: "slot", slotId: 3 }),
    ).toBeNull();
    expect(
      resolvePageStyleCanvasTarget(list, { kind: "field", fieldName: "title" }),
    ).toBeNull();
    expect(resolvePageStyleCanvasTarget(list, null)).toBeNull();
  });

  it("maps canvas messages: select only for known targets, hover always updates/clears", () => {
    const list = regions();
    expect(
      resolvePageStyleCanvasMessage(
        list,
        createCanvasMessage("canvas/select", {
          target: { kind: "widget", regionId: "Main", widgetId: "w2" },
        }),
      ),
    ).toEqual({
      kind: "select",
      target: { kind: "widget", regionId: "Main", widgetId: "w2" },
    });
    // Null/unknown select targets are ignored (matching the Design peer).
    expect(
      resolvePageStyleCanvasMessage(
        list,
        createCanvasMessage("canvas/select", { target: null }),
      ),
    ).toEqual({ kind: "ignore" });
    expect(
      resolvePageStyleCanvasMessage(
        list,
        createCanvasMessage("canvas/select", {
          target: { kind: "region", regionId: "Ghost" },
        }),
      ),
    ).toEqual({ kind: "ignore" });

    expect(
      resolvePageStyleCanvasMessage(
        list,
        createCanvasMessage("canvas/hover", {
          target: { kind: "region", regionId: "Main" },
        }),
      ),
    ).toEqual({
      kind: "hover",
      target: { kind: "region", regionId: "Main" },
    });
    expect(
      resolvePageStyleCanvasMessage(
        list,
        createCanvasMessage("canvas/hover", { target: null }),
      ),
    ).toEqual({ kind: "hover", target: null });
    expect(
      resolvePageStyleCanvasMessage(
        list,
        createCanvasMessage("canvas/hover", {
          target: { kind: "widget", regionId: "Main", widgetId: "ghost" },
        }),
      ),
    ).toEqual({ kind: "hover", target: null });
  });

  it("ignores non selection/hover canvas messages", () => {
    expect(
      resolvePageStyleCanvasMessage(
        regions(),
        createCanvasMessage("canvas/drop-target", {
          target: { kind: "region", regionId: "Main" },
          position: "inside",
        }),
      ),
    ).toEqual({ kind: "ignore" });
  });
});
