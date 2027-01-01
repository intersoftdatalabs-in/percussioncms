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
import type { AssetDropCriteriaWire } from "../../../main/ts/api/assetDropCriteria";
import type { LayoutWidgetOption } from "../../../main/ts/api/design/types";
import type { PageRegionWire } from "../../../main/ts/api/pages/pagesApi";
import {
  canvasDropRegionName,
  canvasDropTargetKeyFor,
  planCanvasDrop,
  resolveCanvasDropTargetKey,
} from "../../../main/ts/assembly/pageCanvasDrop";
import { ASSEMBLY_MSG } from "../../../main/ts/assembly/messages";
import type {
  CanvasDragItem,
  CanvasDropPosition,
  CanvasTarget,
} from "../../../main/ts/visualCanvas";

function regions(): PageRegionWire[] {
  return [
    {
      name: "Header",
      type: "TEMPLATE",
      editable: false,
      widgets: [{ id: "w1", name: "Nav", type: "nav", editable: false }],
    },
    {
      name: "Main",
      type: "PAGE",
      editable: true,
      widgets: [
        { id: "w2", name: "Hero", type: "hero", editable: true },
        { id: "w3", name: "Text", type: "text", editable: true },
      ],
    },
    {
      name: "Footer",
      type: "PAGE",
      editable: true,
      widgets: [],
    },
  ];
}

function widgetOptions(): LayoutWidgetOption[] {
  return [
    { id: "percImageAsset", name: "Image Asset", type: "percImageAsset" },
    { id: "percSimpleTextAsset", name: "Simple Text", type: "percSimpleTextAsset" },
  ];
}

/** Fallback asset-type guess stub: image extensions to the image asset type. */
function guessAssetType(path: string): string {
  return /\.(png|jpe?g)$/i.test(path) ? "percImageAsset" : "percFileAsset";
}

const REGION_TARGET: CanvasTarget = { kind: "region", regionId: "Main" };
const WIDGET_TARGET: CanvasTarget = {
  kind: "widget",
  regionId: "Main",
  widgetId: "w3",
};

/** Server criteria authorizing every asset type the guess stub produces (#9844). */
const PERMISSIVE_CRITERIA: AssetDropCriteriaWire[] = [
  { widgetId: "w2", supportedCtypes: ["percImageAsset", "percFileAsset"] },
];

function plan(
  target: CanvasTarget,
  item: CanvasDragItem,
  position: CanvasDropPosition | null = null,
  options: readonly LayoutWidgetOption[] = widgetOptions(),
  dropCriteria: readonly AssetDropCriteriaWire[] | null = PERMISSIVE_CRITERIA,
) {
  return planCanvasDrop(
    regions(),
    target,
    item,
    position,
    null,
    options,
    guessAssetType,
    dropCriteria,
  );
}

describe("pageCanvasDrop (#9385 slice 3)", () => {
  it("resolves region and widget targets to their owning region, other targets to null", () => {
    expect(canvasDropRegionName(REGION_TARGET)).toBe("Main");
    expect(canvasDropRegionName(WIDGET_TARGET)).toBe("Main");
    expect(canvasDropRegionName({ kind: "slot", slotId: 4 })).toBeNull();
    expect(
      canvasDropRegionName({ kind: "field", fieldName: "title" }),
    ).toBeNull();
  });

  it("builds a stable drop-target key and fails closed for unusable targets", () => {
    expect(canvasDropTargetKeyFor(null, null, null)).toBeNull();
    const key = canvasDropTargetKeyFor(WIDGET_TARGET, "after", 2);
    expect(key).toBe(
      JSON.stringify({ target: WIDGET_TARGET, position: "after", index: 2 }),
    );
    expect(resolveCanvasDropTargetKey(regions(), REGION_TARGET, null, null)).toBe(
      canvasDropTargetKeyFor(REGION_TARGET, null, null),
    );
    expect(resolveCanvasDropTargetKey(regions(), null, null, null)).toBeNull();
    expect(
      resolveCanvasDropTargetKey(
        regions(),
        { kind: "region", regionId: "Missing" },
        null,
        null,
      ),
    ).toBeNull();
    expect(
      resolveCanvasDropTargetKey(
        regions(),
        { kind: "region", regionId: "Header" },
        null,
        null,
      ),
    ).toBeNull();
    expect(
      resolveCanvasDropTargetKey(
        regions(),
        { kind: "slot", slotId: 1 },
        null,
        null,
      ),
    ).toBeNull();
  });

  it("ignores drops on unknown regions and non-region targets", () => {
    expect(
      plan({ kind: "region", regionId: "Missing" }, {
        kind: "widget",
        definitionId: "hero",
      }),
    ).toEqual({ action: "ignore" });
    expect(
      plan({ kind: "slot", slotId: 1 }, {
        kind: "widget",
        definitionId: "hero",
      }),
    ).toEqual({ action: "ignore" });
    expect(
      plan(REGION_TARGET, {
        kind: "region",
        sourceRegionId: "Main",
      }),
    ).toEqual({ action: "ignore" });
  });

  it("refuses drops on locked regions with the locked hint", () => {
    expect(
      plan(
        { kind: "region", regionId: "Header" },
        { kind: "widget", definitionId: "hero" },
      ),
    ).toEqual({ action: "refuse", key: ASSEMBLY_MSG.REGION_LOCKED_HINT });
  });

  it("places a shared asset in an unlocked region using the authoritative type", () => {
    const result = plan(REGION_TARGET, {
      kind: "asset",
      path: "Assets/Demo/notes.txt",
      name: "notes.txt",
      type: "percImageAsset",
      assetId: "900",
    });
    expect(result.action).toBe("apply");
    if (result.action !== "apply") return;
    expect(result.notice).toEqual({ key: ASSEMBLY_MSG.ASSET_PLACED });
    const main = result.regions.find((row) => row.name === "Main");
    expect(main?.widgets).toHaveLength(3);
    expect(main?.widgets[2]).toMatchObject({
      name: "notes.txt",
      type: "percImageAsset",
      scope: "shared",
      asset: { name: "notes.txt", scope: "shared", id: "900" },
    });
  });

  it("falls back to the injected type guess and last path segment when the asset payload omits them", () => {
    const result = plan(REGION_TARGET, {
      kind: "asset",
      path: "Assets/Demo/photo.png",
    });
    expect(result.action).toBe("apply");
    if (result.action !== "apply") return;
    const main = result.regions.find((row) => row.name === "Main");
    expect(main?.widgets[2]).toMatchObject({
      name: "photo.png",
      type: "percImageAsset",
      scope: "shared",
    });
  });

  it("refuses asset drops with a blank name, unknown type, or no compatible option", () => {
    expect(
      plan(REGION_TARGET, { kind: "asset", path: "" }),
    ).toEqual({ action: "refuse", key: ASSEMBLY_MSG.ASSET_PLACE_FAILED });
    expect(
      plan(REGION_TARGET, { kind: "asset", path: "Assets/Demo/page.html" }),
    ).toEqual({ action: "refuse", key: ASSEMBLY_MSG.ASSET_PLACE_FAILED });
    expect(
      plan(
        REGION_TARGET,
        {
          kind: "asset",
          path: "Assets/Demo/photo.png",
          name: "photo.png",
          type: "percImageAsset",
        },
        null,
        [],
      ),
    ).toEqual({ action: "refuse", key: ASSEMBLY_MSG.ASSET_PLACE_FAILED });
  });

  it("refuses canvas asset drops the server criteria reject, and missing lookups (#9844)", () => {
    const imageAsset: CanvasDragItem = {
      kind: "asset",
      path: "Assets/Demo/photo.png",
      name: "photo.png",
      type: "percImageAsset",
    };
    // Catalog would match, but no page widget accepts images.
    expect(
      plan(REGION_TARGET, imageAsset, null, widgetOptions(), [
        { widgetId: "w3", supportedCtypes: ["percRichTextAsset"] },
      ]),
    ).toEqual({
      action: "refuse",
      key: ASSEMBLY_MSG.ASSET_DROP_CRITERIA_INCOMPATIBLE,
    });
    // Lookup never resolved: fail closed with the lookup explanation.
    expect(plan(REGION_TARGET, imageAsset, null, widgetOptions(), null)).toEqual({
      action: "refuse",
      key: ASSEMBLY_MSG.ASSET_DROP_CRITERIA_LOOKUP_FAILED,
    });
    // An empty (but resolved) server list authorizes nothing.
    expect(plan(REGION_TARGET, imageAsset, null, widgetOptions(), [])).toEqual({
      action: "refuse",
      key: ASSEMBLY_MSG.ASSET_DROP_CRITERIA_INCOMPATIBLE,
    });
  });

  it("reorders a widget inside its region for widget-move drops", () => {
    expect(
      plan(WIDGET_TARGET, {
        kind: "widget-move",
        sourceRegionId: "Main",
        sourceWidgetIndex: 0,
      }, "after"),
    ).toMatchObject({ action: "apply" });
    const moved = plan(WIDGET_TARGET, {
      kind: "widget-move",
      sourceRegionId: "Main",
      sourceWidgetIndex: 0,
    }, "after");
    if (moved.action !== "apply") return;
    const main = moved.regions.find((row) => row.name === "Main");
    expect(main?.widgets.map((row) => row.name)).toEqual(["Text", "Hero"]);
    expect(moved.notice).toBeUndefined();
  });

  it("moves a widget across regions with the moved-to-region notice", () => {
    const result = plan(
      { kind: "region", regionId: "Footer" },
      {
        kind: "widget-move",
        sourceRegionId: "Main",
        sourceWidgetIndex: 1,
      },
    );
    expect(result.action).toBe("apply");
    if (result.action !== "apply") return;
    expect(result.notice).toEqual({
      key: ASSEMBLY_MSG.REGION_WIDGET_MOVED_TO_REGION,
      args: ["Text", "Footer"],
    });
    expect(
      result.regions.find((row) => row.name === "Main")?.widgets.map(
        (row) => row.name,
      ),
    ).toEqual(["Hero"]);
    expect(
      result.regions.find((row) => row.name === "Footer")?.widgets.map(
        (row) => row.name,
      ),
    ).toEqual(["Text"]);
  });

  it("falls back to the widget type when a cross-region move has no widget name", () => {
    const unnamed: PageRegionWire[] = [
      { name: "Main", editable: true, widgets: [{ id: "w2", type: "hero" }] },
      { name: "Footer", editable: true, widgets: [] },
    ];
    const result = planCanvasDrop(
      unnamed,
      { kind: "region", regionId: "Footer" },
      { kind: "widget-move", sourceRegionId: "Main", sourceWidgetIndex: 0 },
      null,
      null,
      widgetOptions(),
      guessAssetType,
    );
    expect(result).toMatchObject({
      action: "apply",
      notice: {
        key: ASSEMBLY_MSG.REGION_WIDGET_MOVED_TO_REGION,
        args: ["hero", "Footer"],
      },
    });
  });

  it("ignores widget-move drops that cannot change the regions", () => {
    expect(
      plan(REGION_TARGET, {
        kind: "widget-move",
        sourceRegionId: "Main",
        sourceWidgetIndex: 9,
      }),
    ).toEqual({ action: "ignore" });
    expect(
      plan(REGION_TARGET, {
        kind: "widget-move",
        sourceRegionId: "Main",
        sourceWidgetIndex: 1,
      }),
    ).toEqual({ action: "ignore" });
  });

  it("reorders a dragged catalog widget onto an existing same-region widget", () => {
    const result = plan(WIDGET_TARGET, {
      kind: "widget",
      definitionId: "hero",
      sourceRegionId: "Main",
      sourceWidgetId: "w2",
    }, "after");
    expect(result.action).toBe("apply");
    if (result.action !== "apply") return;
    const main = result.regions.find((row) => row.name === "Main");
    expect(main?.widgets.map((row) => row.name)).toEqual(["Text", "Hero"]);
    expect(result.notice).toBeUndefined();
  });

  it("adds a catalog widget when the drop is not a same-region reorder", () => {
    const result = plan(REGION_TARGET, {
      kind: "widget",
      definitionId: "hero",
      name: "Promo",
    });
    expect(result.action).toBe("apply");
    if (result.action !== "apply") return;
    const main = result.regions.find((row) => row.name === "Main");
    expect(main?.widgets).toHaveLength(3);
    expect(main?.widgets[2]).toMatchObject({
      name: "Promo",
      type: "hero",
      editable: true,
    });
  });

  it("names an unnamed added widget after its definition id", () => {
    const result = plan(REGION_TARGET, {
      kind: "widget",
      definitionId: "hero",
    });
    expect(result.action).toBe("apply");
    if (result.action !== "apply") return;
    const main = result.regions.find((row) => row.name === "Main");
    expect(main?.widgets[2]).toMatchObject({ name: "hero", type: "hero" });
  });

  it("ignores no-op widget reorder drops", () => {
    expect(
      plan(
        { kind: "widget", regionId: "Main", widgetId: "w2" },
        {
          kind: "widget",
          definitionId: "hero",
          sourceRegionId: "Main",
          sourceWidgetId: "w2",
        },
      ),
    ).toEqual({ action: "ignore" });
  });
});
