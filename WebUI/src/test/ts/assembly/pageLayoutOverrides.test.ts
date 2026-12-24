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
  extractPageCssOverride,
  isPageRegionLocked,
  isPageWidgetLocked,
  movePageRegionWidget,
  pageRegionsDirty,
  pageRegionsForStylePreview,
  pageStyleDirty,
  removePageRegionWidget,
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

  it("round-trips blank head input and compares trimmed css for dirty state", () => {
    expect(applyPageCssOverrideToHead("", ".a{}")).toContain(
      "data-perc-page-css-override",
    );
    expect(applyPageCssOverrideToHead(null, "")).toBe("");
    expect(pageStyleDirty(".a{ }", ".a{ } ")).toBe(false);
    expect(pageStyleDirty(".a{}", ".b{}")).toBe(true);
  });

  it("sketches every region (locked included) for the style preview", () => {
    expect(pageRegionsForStylePreview(regions())).toEqual([
      { regionId: "Header", cssClass: "", depth: 0 },
      { regionId: "Main", cssClass: "", depth: 0 },
    ]);
  });
});
