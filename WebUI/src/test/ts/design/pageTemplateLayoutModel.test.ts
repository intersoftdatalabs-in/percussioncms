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
import { parsePageTemplateXml } from "../../../main/ts/api/design/pageTemplateLayoutApi";
import {
  addChildRegion,
  addWidget,
  addWidgetProperty,
  canRedoLayoutHistory,
  canUndoLayoutHistory,
  canvasSelectionsEqual,
  createLayoutHistory,
  findRegionPathById,
  flattenRegions,
  isLayoutDirty,
  layoutsEqual,
  moveWidget,
  nextRegionId,
  pushLayoutHistory,
  redoLayoutHistory,
  regionCanvasSelection,
  removeRegion,
  removeWidget,
  removeWidgetProperty,
  resolveCanvasSelection,
  undoLayoutHistory,
  updateRegionCssClass,
  updateWidget,
  updateWidgetProperty,
  validatePageTemplateLayout,
  widgetCanvasSelection,
  widgetsForRegion,
} from "../../../main/ts/design/pageTemplateLayoutModel";
import { SAMPLE_TEMPLATE_XML } from "./pageTemplateLayoutFixture";

function sample() {
  return parsePageTemplateXml(SAMPLE_TEMPLATE_XML);
}

describe("pageTemplateLayoutModel region tree editing (#8395)", () => {
  it("flattens descendant regions in depth-first order", () => {
    const rows = flattenRegions(sample().rootRegion);
    expect(rows.map((row) => [row.region.regionId, row.depth, row.path])).toEqual([
      ["container", 0, [1]],
      ["content", 1, [1, 0]],
    ]);
  });

  it("updates region CSS class immutably", () => {
    const layout = sample();
    const before = layout.rootRegion.children[1]?.kind === "region"
      ? layout.rootRegion.children[1].region.cssClass
      : "";
    const next = updateRegionCssClass(layout, [1, 0], "new-class");
    expect(next).not.toBe(layout);
    expect(layout.rootRegion.children[1]?.kind === "region"
      ? layout.rootRegion.children[1].region.cssClass
      : "").toBe(before);
    const rows = flattenRegions(next.rootRegion);
    expect(rows[1]?.region.cssClass).toBe("new-class");
  });

  it("adds a generated child region with unique id and region code", () => {
    const layout = sample();
    expect(nextRegionId(layout.rootRegion)).toBe("region1");
    const next = addChildRegion(layout, [1, 0]);
    const rows = flattenRegions(next.rootRegion);
    expect(rows.map((row) => row.region.regionId)).toEqual([
      "container",
      "content",
      "region1",
    ]);
    const added = rows[2];
    expect(added?.region.startTag).toContain('id="region1"');
    expect(added?.region.endTag).toContain("</div>");
    expect(added?.region.children[0]).toEqual({
      kind: "code",
      templateCode: '#region("region1","","","","")',
    });
    expect(nextRegionId(next.rootRegion)).toBe("region2");
    expect(validatePageTemplateLayout(next).ok).toBe(true);
  });

  it("removes a region and its widget association, refusing the last region", () => {
    const layout = sample();
    const withoutContent = removeRegion(layout, [1, 0]);
    expect(flattenRegions(withoutContent.rootRegion).map((r) => r.region.regionId)).toEqual([
      "container",
    ]);
    expect(withoutContent.regionWidgets).toEqual([]);
    // Only one region left: removal is refused.
    expect(removeRegion(withoutContent, [1])).toBe(withoutContent);
  });

  it("refuses to remove the sole outer region even when it has children", () => {
    const layout = sample();
    // [1] is the outer "container" region; it has the "content" child.
    // Removing it would leave zero regions and cannot be recovered in the editor.
    expect(removeRegion(layout, [1])).toBe(layout);
    expect(flattenRegions(layout.rootRegion)).toHaveLength(2);
  });
});

describe("pageTemplateLayoutModel widget editing (#8395)", () => {
  it("adds, updates, reorders, and removes widgets", () => {
    let layout = sample();
    layout = addWidget(layout, "content", "percWidgetThree");
    let widgets = widgetsForRegion(layout, "content");
    expect(widgets.map((w) => w.definitionId)).toEqual([
      "percWidgetOne",
      "percWidgetTwo",
      "percWidgetThree",
    ]);
    // New widgets carry legacy-style positive numeric ids so Oval validation passes.
    expect(widgets[2]?.id).toMatch(/^[1-9][0-9]*$/);
    expect(widgets[2]?.id).not.toBe(widgets[0]?.id);
    expect(widgets[2]?.id).not.toBe(widgets[1]?.id);

    layout = updateWidget(layout, "content", 2, (widget) => ({
      ...widget,
      name: "Third",
      description: "Third widget",
    }));
    layout = moveWidget(layout, "content", 2, -1);
    widgets = widgetsForRegion(layout, "content");
    expect(widgets.map((w) => w.name)).toEqual(["Hero", "Third", "Sidebar"]);

    layout = removeWidget(layout, "content", 1);
    widgets = widgetsForRegion(layout, "content");
    expect(widgets.map((w) => w.definitionId)).toEqual([
      "percWidgetOne",
      "percWidgetTwo",
    ]);
  });

  it("adds, updates, and removes widget properties in both lists", () => {
    let layout = sample();
    layout = addWidgetProperty(layout, "content", 0, "properties");
    let widget = widgetsForRegion(layout, "content")[0];
    expect(widget?.properties).toHaveLength(3);
    expect(widget?.properties[2]).toEqual({ name: "", valueJson: '""' });

    layout = updateWidgetProperty(layout, "content", 0, "properties", 2, {
      name: "link",
      valueJson: '"/target"',
    });
    widget = widgetsForRegion(layout, "content")[0];
    expect(widget?.properties[2]).toEqual({
      name: "link",
      valueJson: '"/target"',
    });

    layout = addWidgetProperty(layout, "content", 0, "cssProperties");
    layout = updateWidgetProperty(layout, "content", 0, "cssProperties", 1, {
      name: "color",
      valueJson: '"blue"',
    });
    widget = widgetsForRegion(layout, "content")[0];
    expect(widget?.cssProperties).toHaveLength(2);
    expect(widget?.cssProperties[1]?.name).toBe("color");

    layout = removeWidgetProperty(layout, "content", 0, "properties", 2);
    layout = removeWidgetProperty(layout, "content", 0, "cssProperties", 1);
    widget = widgetsForRegion(layout, "content")[0];
    expect(widget?.properties).toHaveLength(2);
    expect(widget?.cssProperties).toHaveLength(1);
  });

  it("tracks dirty state through layout snapshots", () => {
    const layout = sample();
    const copy = parsePageTemplateXml(SAMPLE_TEMPLATE_XML);
    expect(layoutsEqual(layout, copy)).toBe(true);
    expect(layoutsEqual(layout, { ...copy, theme: "changed" })).toBe(false);
    expect(
      layoutsEqual(layout, updateRegionCssClass(copy, [1, 0], "changed")),
    ).toBe(false);
  });
});

describe("pageTemplateLayoutModel validation (#8395)", () => {
  it("accepts the sample layout", () => {
    const result = validatePageTemplateLayout(
      sample(),
      new Set(["percWidgetOne", "percWidgetTwo"]),
    );
    expect(result).toEqual({ ok: true, message: "", issues: [] });
  });

  it("flags duplicate widget names across regions", () => {
    let layout = sample();
    layout = addWidget(layout, "content", "percWidgetTwo");
    layout = updateWidget(layout, "content", 2, (widget) => ({
      ...widget,
      name: "Hero",
    }));
    const result = validatePageTemplateLayout(layout);
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Widget name 'Hero' is already in use.");
    expect(result.issues.some((issue) => issue.widgetIndex === 2)).toBe(true);
  });

  it("flags invalid property JSON, blank property names, unknown definitions", () => {
    let layout = sample();
    layout = updateWidgetProperty(layout, "content", 0, "properties", 0, {
      valueJson: "{not json",
    });
    layout = addWidgetProperty(layout, "content", 0, "cssProperties");
    layout = updateWidget(layout, "content", 1, (widget) => ({
      ...widget,
      definitionId: "unknownWidget",
    }));
    const result = validatePageTemplateLayout(layout, new Set(["percWidgetOne"]));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("must be valid JSON");
    expect(result.message).toContain("CSS property name is required");
    expect(result.message).toContain("Unknown widget definition 'unknownWidget'");
  });

  it("flags invalid/duplicate region ids and empty trees", () => {
    let layout = sample();
    layout = updateRegionCssClass(layout, [1], "x");
    layout = {
      ...layout,
      rootRegion: {
        ...layout.rootRegion,
        children: layout.rootRegion.children.map((child) =>
          child.kind === "region" &&
          child.region.children[0]?.kind === "region"
            ? {
                ...child,
                region: {
                  ...child.region,
                  children: child.region.children.map((nested) =>
                    nested.kind === "region"
                      ? {
                          ...nested,
                          region: {
                            ...nested.region,
                            regionId: "1 bad id",
                          },
                        }
                      : nested,
                  ),
                },
              }
            : child,
        ),
      },
    };
    const invalidId = validatePageTemplateLayout(layout);
    expect(invalidId.ok).toBe(false);
    expect(invalidId.message).toContain("must start with a letter");

    const empty = {
      ...sample(),
      rootRegion: {
        ...sample().rootRegion,
        children: [],
      },
      regionWidgets: [],
    };
    const emptyResult = validatePageTemplateLayout(empty);
    expect(emptyResult.ok).toBe(false);
    expect(emptyResult.message).toContain("At least one region is required.");
  });

  it("flags associations for unknown regions", () => {
    const layout = sample();
    const result = validatePageTemplateLayout({
      ...layout,
      regionWidgets: [
        ...layout.regionWidgets,
        { regionId: "ghost", widgets: [] },
      ],
    });
    expect(result.ok).toBe(false);
    expect(result.message).toContain(
      "Widget associations reference unknown region 'ghost'.",
    );
  });
});

describe("pageTemplateLayoutModel undo/redo history (#8963 T006)", () => {
  it("starts empty and cannot undo or redo", () => {
    const history = createLayoutHistory(sample());
    expect(canUndoLayoutHistory(history)).toBe(false);
    expect(canRedoLayoutHistory(history)).toBe(false);
    expect(undoLayoutHistory(history)).toBe(history);
    expect(redoLayoutHistory(history)).toBe(history);
  });

  it("pushes edits, undoes and redoes through layout states", () => {
    const base = sample();
    const themed = { ...base, theme: "perc-alt" };
    const cssChanged = updateRegionCssClass(themed, [1, 0], "changed");
    let history = createLayoutHistory(base);
    history = pushLayoutHistory(history, themed);
    history = pushLayoutHistory(history, cssChanged);
    expect(history.present.theme).toBe("perc-alt");
    expect(canUndoLayoutHistory(history)).toBe(true);

    history = undoLayoutHistory(history);
    expect(history.present.theme).toBe("perc-alt");
    expect(flattenRegions(history.present.rootRegion)[1]?.region.cssClass).not.toBe("changed");
    expect(canRedoLayoutHistory(history)).toBe(true);

    history = undoLayoutHistory(history);
    expect(history.present.theme).toBe("perc-default");
    expect(canUndoLayoutHistory(history)).toBe(false);

    history = redoLayoutHistory(history);
    expect(history.present.theme).toBe("perc-alt");
    history = redoLayoutHistory(history);
    expect(flattenRegions(history.present.rootRegion)[1]?.region.cssClass).toBe("changed");
    expect(canRedoLayoutHistory(history)).toBe(false);
  });

  it("ignores snapshot-equal pushes and clears redo on a fresh edit", () => {
    const base = sample();
    let history = createLayoutHistory(base);
    expect(pushLayoutHistory(history, parsePageTemplateXml(SAMPLE_TEMPLATE_XML))).toBe(history);

    history = pushLayoutHistory(history, { ...base, theme: "perc-alt" });
    history = undoLayoutHistory(history);
    expect(canRedoLayoutHistory(history)).toBe(true);
    history = pushLayoutHistory(history, updateRegionCssClass(base, [1, 0], "fresh"));
    expect(canRedoLayoutHistory(history)).toBe(false);
    expect(history.future).toEqual([]);
  });

  it("caps retained undo steps at the history limit", () => {
    let history = createLayoutHistory(sample());
    for (let i = 0; i < 5; i += 1) {
      history = pushLayoutHistory(
        history,
        { ...history.present, theme: `theme-${i}` },
        3,
      );
    }
    expect(history.past).toHaveLength(3);
    expect(history.present.theme).toBe("theme-4");
  });

  it("tracks dirty state against the baseline, null-safe", () => {
    const base = sample();
    expect(isLayoutDirty(base, parsePageTemplateXml(SAMPLE_TEMPLATE_XML))).toBe(false);
    expect(isLayoutDirty({ ...base, theme: "changed" }, base)).toBe(true);
    expect(isLayoutDirty(null, base)).toBe(false);
    expect(isLayoutDirty(base, null)).toBe(false);
    expect(isLayoutDirty(undefined, undefined)).toBe(false);
  });
});

describe("pageTemplateLayoutModel canvas selection sync (#8963 T005)", () => {
  it("compares region and widget selections (null-safe)", () => {
    expect(canvasSelectionsEqual(null, null)).toBe(true);
    expect(canvasSelectionsEqual(regionCanvasSelection("content"), null)).toBe(false);
    expect(
      canvasSelectionsEqual(
        regionCanvasSelection("content"),
        regionCanvasSelection("content"),
      ),
    ).toBe(true);
    expect(
      canvasSelectionsEqual(
        widgetCanvasSelection("content", 1),
        widgetCanvasSelection("content", 1),
      ),
    ).toBe(true);
    expect(
      canvasSelectionsEqual(
        widgetCanvasSelection("content", 0),
        widgetCanvasSelection("content", 1),
      ),
    ).toBe(false);
    expect(
      canvasSelectionsEqual(
        regionCanvasSelection("content"),
        widgetCanvasSelection("content", 0),
      ),
    ).toBe(false);
  });

  it("finds region paths by id, including the root and missing ids", () => {
    const layout = sample();
    expect(findRegionPathById(layout.rootRegion, "percRoot")).toEqual([]);
    expect(findRegionPathById(layout.rootRegion, "container")).toEqual([1]);
    expect(findRegionPathById(layout.rootRegion, "content")).toEqual([1, 0]);
    expect(findRegionPathById(layout.rootRegion, "ghost")).toBeNull();
    expect(findRegionPathById(layout.rootRegion, "")).toBeNull();
  });

  it("resolves region/widget selections and rejects stale targets", () => {
    const layout = sample();
    expect(resolveCanvasSelection(layout, regionCanvasSelection("content"))).toEqual({
      path: [1, 0],
    });
    expect(
      resolveCanvasSelection(layout, widgetCanvasSelection("content", 1)),
    ).toEqual({ path: [1, 0], widgetIndex: 1 });
    expect(
      resolveCanvasSelection(layout, widgetCanvasSelection("content", 9)),
    ).toBeNull();
    expect(
      resolveCanvasSelection(layout, regionCanvasSelection("ghost")),
    ).toBeNull();

    // After removing the region, its selection no longer resolves.
    const withoutContent = removeRegion(layout, [1, 0]);
    expect(
      resolveCanvasSelection(withoutContent, regionCanvasSelection("content")),
    ).toBeNull();
  });

  it("follows a widget selection by stable id across reorder and clears on removal", () => {
    const layout = sample();
    const hero = widgetsForRegion(layout, "content")[0];
    expect(hero?.id).toBeTruthy();
    const selection = widgetCanvasSelection("content", 0, hero?.id);

    // Reordering moves Hero down; the selection follows it to index 1.
    const reordered = moveWidget(layout, "content", 0, 1);
    expect(resolveCanvasSelection(reordered, selection)).toEqual({
      path: [1, 0],
      widgetIndex: 1,
    });

    // Removing Hero clears the selection instead of landing on Sidebar.
    const removed = removeWidget(layout, "content", 0);
    expect(resolveCanvasSelection(removed, selection)).toBeNull();

    // Id-bearing and index-only selections are not interchangeable.
    expect(
      canvasSelectionsEqual(selection, widgetCanvasSelection("content", 0)),
    ).toBe(false);
  });
});
