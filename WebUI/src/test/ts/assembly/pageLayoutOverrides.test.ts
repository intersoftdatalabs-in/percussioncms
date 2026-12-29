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
import type { PageRegionWire } from "../../../main/ts/api/pages/pagesApi";
import {
  addPageRegionWidget,
  applyPageCssOverrideToHead,
  compatibleWidgetOptionForAsset,
  extractPageCssOverride,
  isPageRegionLocked,
  isPageWidgetLocked,
  mergeWorkingPageRegions,
  movePageRegionWidget,
  pageRegionsDirty,
  pageRegionsForStylePreview,
  pageStyleDirty,
  placeSharedAssetWidget,
  reorderPageRegionWidget,
  parsePageRegionWidgetDrag,
  removePageRegionWidget,
  serializePageRegionWidgetDrag,
  uniquePageWidgetName,
  widgetAssetScope,
} from "../../../main/ts/assembly/pageLayoutOverrides";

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
        { id: "w4", name: "Promo", type: "promo", editable: false },
      ],
    },
  ];
}

describe("pageLayoutOverrides locked/unlocked enforcement (#8967 T014)", () => {
  it("treats only explicit editable=true regions as unlocked (fail-closed)", () => {
    const [locked, unlocked] = regions();
    expect(isPageRegionLocked(locked!)).toBe(true);
    expect(isPageRegionLocked(unlocked!)).toBe(false);
    expect(isPageRegionLocked({ name: "X", widgets: [] })).toBe(true);
    expect(
      isPageRegionLocked({ name: "X", editable: false, widgets: [] }),
    ).toBe(true);
  });

  it("locks non-editable widgets even inside an unlocked region", () => {
    const [, unlocked] = regions();
    expect(isPageWidgetLocked(unlocked!, unlocked!.widgets[0]!)).toBe(false);
    expect(isPageWidgetLocked(unlocked!, unlocked!.widgets[2]!)).toBe(true);
    const [locked] = regions();
    expect(isPageWidgetLocked(locked!, locked!.widgets[0]!)).toBe(true);
  });

  it("reorders widgets in unlocked regions and no-ops at bounds", () => {
    const base = regions();
    const moved = movePageRegionWidget(base, "Main", 1, "up");
    expect(moved[1]!.widgets.map((w) => w.name)).toEqual([
      "Text",
      "Hero",
      "Promo",
    ]);
    // Original untouched (immutable update).
    expect(base[1]!.widgets.map((w) => w.name)).toEqual([
      "Hero",
      "Text",
      "Promo",
    ]);
    expect(movePageRegionWidget(base, "Main", 0, "up")).toBe(base);
    expect(movePageRegionWidget(base, "Main", 2, "down")).toBe(base);
    expect(movePageRegionWidget(base, "Missing", 0, "down")).toBe(base);
  });

  it("reorders widgets by drag target index in unlocked regions and no-ops at bounds (#9323)", () => {
    const base = regions();
    // Drop index 0 on index 1: Hero takes final index 1.
    const down = reorderPageRegionWidget(base, "Main", 0, 1);
    expect(down[1]!.widgets.map((w) => w.name)).toEqual([
      "Text",
      "Hero",
      "Promo",
    ]);
    // Drop index 0 on index 2 in an all-editable region: Hero takes final index 2.
    const editable = regions();
    editable[1]!.widgets[2] = { ...editable[1]!.widgets[2]!, editable: true };
    const end = reorderPageRegionWidget(editable, "Main", 0, 2);
    expect(end[1]!.widgets.map((w) => w.name)).toEqual([
      "Text",
      "Promo",
      "Hero",
    ]);
    // Drop index 1 on index 0: Text moves to the top.
    const up = reorderPageRegionWidget(base, "Main", 1, 0);
    expect(up[1]!.widgets.map((w) => w.name)).toEqual([
      "Text",
      "Hero",
      "Promo",
    ]);
    // Original untouched (immutable update) and locked region shares identity.
    expect(base[1]!.widgets.map((w) => w.name)).toEqual([
      "Hero",
      "Text",
      "Promo",
    ]);
    expect(down[0]).toBe(base[0]);
    // Same index, out-of-range, non-integer, unknown region no-op by reference.
    expect(reorderPageRegionWidget(base, "Main", 0, 0)).toBe(base);
    expect(reorderPageRegionWidget(base, "Main", 0, 3)).toBe(base);
    expect(reorderPageRegionWidget(base, "Main", -1, 1)).toBe(base);
    expect(reorderPageRegionWidget(base, "Main", 0.5, 1)).toBe(base);
    expect(reorderPageRegionWidget(base, "Main", 0, 1.5)).toBe(base);
    expect(reorderPageRegionWidget(base, "Missing", 0, 1)).toBe(base);
  });

  it("refuses drag reorder in locked regions and for locked source/target widgets (#9323)", () => {
    const base = regions();
    expect(reorderPageRegionWidget(base, "Header", 0, 0)).toBe(base);
    expect(reorderPageRegionWidget(base, "Header", 0, 1)).toBe(base);
    expect(reorderPageRegionWidget(base, "Main", 2, 0)).toBe(base);
    expect(reorderPageRegionWidget(base, "Main", 0, 2)).toBe(base);
    expect(reorderPageRegionWidget(base, "Main", 1, 2)).toBe(base);
  });

  it("serializes/parses widget reorder drag payloads fail-closed (#9323)", () => {
    const payload = { regionName: "Main", widgetIndex: 2 };
    expect(
      parsePageRegionWidgetDrag(serializePageRegionWidgetDrag(payload)),
    ).toEqual(payload);
    expect(parsePageRegionWidgetDrag("")).toBeNull();
    expect(parsePageRegionWidgetDrag(null)).toBeNull();
    expect(parsePageRegionWidgetDrag("not-json{")).toBeNull();
    expect(parsePageRegionWidgetDrag("[]")).toBeNull();
    expect(
      parsePageRegionWidgetDrag(JSON.stringify({ regionName: " ", widgetIndex: 0 })),
    ).toBeNull();
    expect(
      parsePageRegionWidgetDrag(JSON.stringify({ regionName: "Main", widgetIndex: -1 })),
    ).toBeNull();
    expect(
      parsePageRegionWidgetDrag(JSON.stringify({ regionName: "Main", widgetIndex: 1.5 })),
    ).toBeNull();
    expect(
      parsePageRegionWidgetDrag(JSON.stringify({ regionName: "Main", widgetIndex: "1" })),
    ).toBeNull();
  });

  it("refuses move/remove/add in locked regions and for locked widgets", () => {
    const base = regions();
    expect(movePageRegionWidget(base, "Header", 0, "down")).toBe(base);
    expect(removePageRegionWidget(base, "Header", 0)).toBe(base);
    expect(
      addPageRegionWidget(base, "Header", { name: "X", type: "x" }),
    ).toBe(base);
    // Widget-level lock inside an unlocked region.
    expect(movePageRegionWidget(base, "Main", 2, "up")).toBe(base);
    expect(removePageRegionWidget(base, "Main", 2)).toBe(base);
  });

  it("removes and adds widgets in unlocked regions", () => {
    const base = regions();
    const removed = removePageRegionWidget(base, "Main", 0);
    expect(removed[1]!.widgets.map((w) => w.id)).toEqual(["w3", "w4"]);
    const added = addPageRegionWidget(base, "Main", {
      name: "Quote",
      type: "quote-def",
    });
    expect(added[1]!.widgets).toHaveLength(4);
    expect(added[1]!.widgets[3]).toEqual({
      name: "Quote",
      type: "quote-def",
      editable: true,
    });
    // Locked region in the same result is the untouched original object.
    expect(added[0]).toBe(base[0]);
    expect(addPageRegionWidget(base, "Main", { name: "", type: "" })).toBe(base);
  });

  it("assigns unique instance names so repeat adds create new widgets (Codex P2)", () => {
    const base = regions();
    const main = base[1]!;
    expect(uniquePageWidgetName(main, "Hero")).toBe("Hero 2");
    expect(uniquePageWidgetName(main, "Fresh")).toBe("Fresh");

    const once = addPageRegionWidget(base, "Main", {
      name: "Hero",
      type: "hero-def",
    });
    expect(once[1]!.widgets[3]).toMatchObject({ name: "Hero 2", type: "hero-def" });
    const twice = addPageRegionWidget(once, "Main", {
      name: "Hero",
      type: "hero-def",
    });
    expect(twice[1]!.widgets[4]).toMatchObject({ name: "Hero 3" });
    // Blank name falls back to the (definition-id) type as the base name.
    const typed = addPageRegionWidget(base, "Main", { name: "", type: "quote-def" });
    expect(typed[1]!.widgets[3]).toMatchObject({
      name: "quote-def",
      type: "quote-def",
    });
  });

  it("merges working regions onto a fresh document: fresh locked wins (Codex P1)", () => {
    const working = regions();
    const fresh: PageRegionWire[] = [
      {
        name: "Header",
        type: "TEMPLATE",
        editable: false,
        widgets: [{ id: "w9", name: "NewNav", type: "nav", editable: false }],
      },
      {
        name: "Main",
        type: "PAGE",
        editable: true,
        widgets: [{ id: "w2", name: "Hero", type: "hero", editable: true }],
      },
      { name: "Sidebar", type: "PAGE", editable: true, widgets: [] },
    ];
    const merged = mergeWorkingPageRegions(fresh, working);
    // Locked template region always takes the fresh server copy.
    expect(merged[0]).toBe(fresh[0]);
    // Unlocked region takes the author's working copy (order/content),
    // as a new object carrying fresh widget assets (see below).
    expect(merged[1]?.name).toBe("Main");
    expect(merged[1]?.widgets.map((w) => w.name)).toEqual([
      "Hero",
      "Text",
      "Promo",
    ]);
    // Fresh-only region preserved (another editor's server state).
    expect(merged[2]).toBe(fresh[2]);
    expect(merged.map((r) => r.name)).toEqual(["Header", "Main", "Sidebar"]);
  });

  it("keeps fresh widget assets when merging reordered working regions (Codex P1)", () => {
    const working = regions();
    // Author reordered Hero/Text in the working copy...
    const reordered = movePageRegionWidget(working, "Main", 1, "up");
    // ...while the server copy gained new asset field values meanwhile.
    const fresh = regions();
    const freshHero = fresh[1]!.widgets[0]!;
    freshHero.asset = { id: "asset-1", fields: [{ name: "title", value: "New" }] };
    freshHero.scope = "local";

    const merged = mergeWorkingPageRegions(fresh, reordered);
    const hero = merged[1]!.widgets.find((w) => w.name === "Hero")!;
    expect(hero.asset).toEqual({
      id: "asset-1",
      fields: [{ name: "title", value: "New" }],
    });
    expect(hero.scope).toBe("local");
    // Worker's reorder still applied.
    expect(merged[1]!.widgets.map((w) => w.name)).toEqual([
      "Text",
      "Hero",
      "Promo",
    ]);
  });

  it("drops stale assets removed server-side and working-only regions (Codex P2)", () => {
    const working = regions();
    working[1]!.widgets[0] = {
      ...working[1]!.widgets[0]!,
      asset: { id: "old-asset" },
      scope: "shared",
    };
    working.push({ name: "GoneRegion", editable: true, widgets: [] });
    const fresh = regions();
    const merged = mergeWorkingPageRegions(fresh, working);
    const hero = merged[1]!.widgets.find((w) => w.name === "Hero")!;
    expect(hero).not.toHaveProperty("asset");
    expect(hero).not.toHaveProperty("scope");
    // The working-only region never reaches the PUT body.
    expect(merged.map((r) => r.name)).toEqual(["Header", "Main"]);
  });

  it("detects dirty state against the saved baseline only", () => {
    const base = regions();
    expect(pageRegionsDirty(base, regions())).toBe(false);
    expect(pageRegionsDirty(base, removePageRegionWidget(base, "Main", 0))).toBe(
      true,
    );
    // An asset-only change is not an override-state change.
    const assetTouched = regions();
    assetTouched[1]!.widgets[0] = {
      ...assetTouched[1]!.widgets[0]!,
      asset: { id: "a1" },
    };
    expect(pageRegionsDirty(base, assetTouched)).toBe(false);
  });
});

describe("pageLayoutOverrides style head block (#8967 T015)", () => {
  it("extracts only the marked override block", () => {
    const head = `<meta charset="utf-8"><style>.a{color:blue}</style><style data-perc-page-css-override>.hero{color:red}</style>`;
    expect(extractPageCssOverride(head)).toBe(".hero{color:red}");
    expect(extractPageCssOverride("<p>none</p>")).toBe("");
    expect(extractPageCssOverride(null)).toBe("");
    expect(extractPageCssOverride(undefined)).toBe("");
  });

  it("appends, replaces, and removes the marked block preserving other head content", () => {
    const head = '<meta name="x" content="1">';
    const appended = applyPageCssOverrideToHead(head, ".a{margin:0}");
    expect(appended).toContain(head);
    expect(extractPageCssOverride(appended)).toBe(".a{margin:0}");

    const replaced = applyPageCssOverrideToHead(appended, ".b{padding:0}");
    expect(replaced).toContain(".b{padding:0}");
    expect(replaced).not.toContain(".a{margin:0}");
    expect(extractPageCssOverride(replaced)).toBe(".b{padding:0}");

    const removed = applyPageCssOverrideToHead(replaced, "  ");
    expect(extractPageCssOverride(removed)).toBe("");
    expect(removed).toContain(head);
    expect(removed).not.toContain("data-perc-page-css-override");
  });

  it("neutralizes style/script breakout tags embedded in the css (#2127)", () => {
    const head = '<meta name="x" content="1">';
    const result = applyPageCssOverrideToHead(
      head,
      '.a{color:red}</style><script>alert(1)</script><!--<style>.b{margin:0}',
    );
    // Exactly one </style> remains: the override block's own closer.
    expect(result.match(/<\/style/gi) ?? []).toHaveLength(1);
    expect(result).not.toContain("<script");
    expect(result).not.toContain("<!--");
    expect(extractPageCssOverride(result)).toContain(".a{color:red}");
    expect(extractPageCssOverride(result)).toContain(".b{margin:0}");
  });

  it("neutralizes nested breakout spellings that reassemble after one pass (#2127)", () => {
    const result = applyPageCssOverrideToHead(
      "",
      ".a{color:red}<</style>style><script>alert(1)</script>",
    );
    expect(result.match(/<\/style/gi) ?? []).toHaveLength(1);
    expect(result).not.toContain("<script");
    expect(extractPageCssOverride(result)).toContain(".a{color:red}");
  });

  it("round-trips blank head input and compares trimmed css for dirty state", () => {
    expect(applyPageCssOverrideToHead("", ".a{}")).toContain(
      "data-perc-page-css-override",
    );
    expect(applyPageCssOverrideToHead(null, "")).toBe("");
    expect(pageStyleDirty(".a{ }", ".a{ } ")).toBe(false);
    expect(pageStyleDirty(".a{}", ".b{}")).toBe(true);
  });

  it("sketches every region (locked included) with its widgets for the style preview", () => {
    expect(pageRegionsForStylePreview(regions())).toEqual([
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
          { widgetId: "w3", name: "Text" },
          { widgetId: "w4", name: "Promo" },
        ],
      },
    ]);
  });
});

describe("pageLayoutOverrides widget asset scope + shared placement (#8969 T019-T020)", () => {
  const imageOption = { id: "imgDef", name: "Image", type: "image" };
  const textOption = { id: "textDef", name: "Rich Text", type: "richtext" };
  const imagePayload = {
    assetId: "99-101-5",
    assetPath: "Assets/SiteA/hero.jpg",
    name: "hero.jpg",
    type: "percImageAsset",
  };

  it("derives scope from the server scope field first (case-insensitive)", () => {
    expect(widgetAssetScope({ scope: "shared", asset: {} })).toBe("shared");
    expect(widgetAssetScope({ scope: "LOCAL", asset: { name: "x" } })).toBe("local");
  });

  it("derives shared from an Assets folder path and local from any other asset", () => {
    expect(
      widgetAssetScope({
        asset: { name: "hero.jpg", folderPath: "Assets/SiteA" },
      }),
    ).toBe("shared");
    expect(
      widgetAssetScope({ asset: { fields: [{ name: "text", value: "hi" }] } }),
    ).toBe("local");
  });

  it("returns null scope for widgets without an asset", () => {
    expect(widgetAssetScope({ name: "Nav", type: "nav" })).toBeNull();
    expect(widgetAssetScope({ asset: {} })).toBeNull();
    expect(widgetAssetScope({ asset: null })).toBeNull();
  });

  it("matches catalog options by asset content type token", () => {
    expect(
      compatibleWidgetOptionForAsset(imagePayload, [textOption, imageOption])?.id,
    ).toBe("imgDef");
    expect(
      compatibleWidgetOptionForAsset(
        { ...imagePayload, type: "percRichTextAsset" },
        [textOption, imageOption],
      )?.id,
    ).toBe("textDef");
    expect(
      compatibleWidgetOptionForAsset({ ...imagePayload, type: undefined }, [imageOption]),
    ).toBeNull();
    expect(compatibleWidgetOptionForAsset(imagePayload, [textOption])).toBeNull();
  });

  it("places a shared asset widget with shared asset wire into an unlocked region", () => {
    const before = regions();
    const result = placeSharedAssetWidget(before, "Main", imagePayload, [
      textOption,
      imageOption,
    ]);
    expect(result.placed).toBe(true);
    expect(result.regions).not.toBe(before);
    const main = result.regions.find((row) => row.name === "Main");
    const placedWidget = main?.widgets[main.widgets.length - 1];
    expect(placedWidget?.name).toBe("hero.jpg");
    expect(placedWidget?.type).toBe("imgDef");
    expect(placedWidget?.scope).toBe("shared");
    expect(widgetAssetScope(placedWidget!)).toBe("shared");
    expect(placedWidget?.asset).toMatchObject({
      id: "99-101-5",
      name: "hero.jpg",
      folderPath: "Assets/SiteA",
    });
    // Placement is a working-copy edit: dirty detection sees the new widget.
    expect(pageRegionsDirty(before, result.regions)).toBe(true);
  });

  it("refuses placement into locked regions and for incompatible assets", () => {
    const before = regions();
    expect(placeSharedAssetWidget(before, "Header", imagePayload, [imageOption])).toEqual({
      regions: before,
      placed: false,
    });
    expect(placeSharedAssetWidget(before, "Main", imagePayload, [textOption])).toEqual({
      regions: before,
      placed: false,
    });
    expect(placeSharedAssetWidget(before, "Nope", imagePayload, [imageOption]).placed).toBe(
      false,
    );
  });

  it("uniquifies names when placing the same shared asset twice", () => {
    const once = placeSharedAssetWidget(regions(), "Main", imagePayload, [imageOption]);
    const twice = placeSharedAssetWidget(once.regions, "Main", imagePayload, [imageOption]);
    const names =
      twice.regions
        .find((row) => row.name === "Main")
        ?.widgets.map((widget) => widget.name) ?? [];
    expect(names).toContain("hero.jpg");
    expect(names).toContain("hero.jpg 2");
  });
});
