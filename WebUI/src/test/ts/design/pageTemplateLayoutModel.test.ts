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
import {
  parsePageTemplateXml,
  serializePageTemplateXml,
} from "../../../main/ts/api/design/pageTemplateLayoutApi";
import {
  addChildRegion,
  addWidget,
  addWidgetProperty,
  canRedoLayoutHistory,
  canUndoLayoutHistory,
  clearThemeFromLayoutHistory,
  canvasSelectionsEqual,
  createLayoutHistory,
  findRegionPathById,
  canDropRegion,
  canNestRegion,
  canOutdentRegion,
  canRemoveRegion,
  canReorderRegion,
  canSplitRegion,
  clampRegionColumnSpan,
  columnSpanForResizeDrag,
  createDefaultRegion,
  createSplitRegion,
  flattenRegions,
  hasFullInlineWidth,
  hasInlineWidth,
  isLayoutDirty,
  layoutsEqual,
  locateWidget,
  moveRegion,
  moveWidget,
  moveWidgetToRegion,
  duplicateWidget,
  copyWidgetToClipboard,
  pasteWidgetFromClipboard,
  resolveWidgetPasteRegionId,
  layoutWidgetShortcutAction,
  isEditableKeyboardTarget,
  nestRegion,
  nextRegionId,
  pushLayoutHistory,
  redoLayoutHistory,
  regionCanvasSelection,
  regionColumnSpan,
  regionCssSupportedRegionIds,
  regionRenameIssue,
  regionRenameIssueCode,
  renameRegion,
  renameRegionInSelection,
  removeRegion,
  removeRegionColumnSpan,
  resizeRegion,
  removeWidget,
  removeWidgetProperty,
  resolveCanvasSelection,
  undoLayoutHistory,
  outdentRegion,
  previousSiblingRegionPath,
  reorderRegion,
  splitRegion,
  updateRegionCssClass,
  updateWidget,
  updateWidgetProperty,
  validatePageTemplateLayout,
  widgetCanvasSelection,
  widgetsForRegion,
} from "../../../main/ts/design/pageTemplateLayoutModel";
import {
  SAMPLE_TEMPLATE_WITH_COALESCED_DOCKER_XML,
  SAMPLE_TEMPLATE_WITH_DOCKER_XML,
  SAMPLE_TEMPLATE_WITH_WRAPPED_DOCKER_XML,
  SAMPLE_TEMPLATE_XML,
} from "./pageTemplateLayoutFixture";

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

  it("clears a deleted theme from every history snapshot without touching others", () => {
    const base = sample();
    const alt = { ...base, theme: "perc-alt" };
    const renamed = { ...alt, cssOverride: ".x { color: blue; }" };
    let history = createLayoutHistory(base);
    history = pushLayoutHistory(history, alt);
    history = pushLayoutHistory(history, renamed);
    history = undoLayoutHistory(history);

    const cleared = clearThemeFromLayoutHistory(history, "perc-default");
    expect(cleared).not.toBe(history);
    expect(cleared.past.map((item) => item.theme)).toEqual([""]);
    expect(cleared.present.theme).toBe("perc-alt");
    expect(cleared.future.map((item) => item.theme)).toEqual(["perc-alt"]);
    // Other fields survive and other themes stay untouched.
    expect(cleared.past[0]?.cssOverride).toBe(base.cssOverride);
    expect(clearThemeFromLayoutHistory(history, "unrelated")).toBe(history);

    // Undo after the clear never restores the deleted theme name.
    const undone = undoLayoutHistory(cleared);
    expect(undone.present.theme).toBe("");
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

describe("pageTemplateLayoutModel drag-and-drop region mutations (#8964)", () => {
  it("splits a nested region with a generated sibling in the chosen direction", () => {
    const layout = sample();
    // Outer region under root cannot be split (would create two outer regions).
    expect(canSplitRegion(layout, [1])).toBe(false);
    expect(splitRegion(layout, [1])).toBe(layout);

    const splitH = splitRegion(layout, [1, 0], "horizontal");
    expect(flattenRegions(splitH.rootRegion).map((row) => row.region.regionId)).toEqual([
      "container",
      "content",
      "region1",
    ]);
    const region1 = flattenRegions(splitH.rootRegion)[2]?.region;
    // Side-by-side is a property of the shared parent docker
    // (.perc-horizontal > .perc-region floats its children), so the parent
    // "container" orients horizontal and the new sibling keeps stacked.
    expect(flattenRegions(splitH.rootRegion)[0]?.region.startTag).toContain(
      "perc-horizontal",
    );
    expect(region1?.startTag).toContain('class=" perc-vertical "');
    expect(region1?.startTag).not.toContain("perc-horizontal");
    expect(region1?.children[0]).toEqual({
      kind: "code",
      templateCode: '#region("region1","","","","")',
    });
    expect(validatePageTemplateLayout(splitH).ok).toBe(true);

    const splitV = splitRegion(layout, [1, 0], "vertical", "before");
    const rows = flattenRegions(splitV.rootRegion);
    expect(rows.map((row) => row.region.regionId)).toEqual([
      "container",
      "region1",
      "content",
    ]);
    expect(rows[1]?.region.startTag).toContain("perc-vertical");
    // The stacked split orients the shared parent docker vertical.
    expect(rows[0]?.region.startTag).toContain("perc-vertical");
    expect(rows[0]?.region.startTag).not.toContain("perc-horizontal");
    expect(createSplitRegion("x", "horizontal").startTag).toContain("perc-horizontal");

    const childH = addChildRegion(layout, [1, 0], "horizontal");
    const childRows = flattenRegions(childH.rootRegion);
    expect(childRows[1]?.region.startTag).toContain("perc-horizontal");
    expect(childRows[2]?.region.startTag).toContain('class=" perc-vertical "');
  });

  it("orients the parser docker code child on horizontal split so the saved template is side-by-side (#8964)", () => {
    const layout = parsePageTemplateXml(SAMPLE_TEMPLATE_WITH_DOCKER_XML);
    const containerBefore = flattenRegions(layout.rootRegion)[0]?.region;
    // Fixture sanity: parser shape — docker is a code child, startTag bare.
    expect(containerBefore?.startTag).toBe(
      '<div class="perc-region" id="container">',
    );
    expect(containerBefore?.children[0]).toEqual({
      kind: "code",
      templateCode: '<div class="perc-vertical">',
    });

    const splitH = splitRegion(layout, [1, 1], "horizontal");
    const rows = flattenRegions(splitH.rootRegion);
    expect(rows.map((row) => row.region.regionId)).toEqual([
      "container",
      "content",
      "region1",
    ]);
    const container = rows[0]?.region;
    // The docker code child — not the region startTag — carries the token,
    // so `.perc-horizontal > .perc-region` matches the split siblings.
    expect(container?.startTag).toBe('<div class="perc-region" id="container">');
    expect(container?.children[0]).toEqual({
      kind: "code",
      templateCode: '<div class="perc-horizontal">',
    });
    expect(validatePageTemplateLayout(splitH).ok).toBe(true);

    // Saved outcome: the serialized XML carries the horizontal docker ahead
    // of the child regions, and a re-parse keeps the side-by-side shape.
    const savedXml = serializePageTemplateXml(splitH);
    expect(savedXml).toContain('&lt;div class="perc-horizontal"&gt;');
    const regionTreeXml = savedXml.slice(savedXml.indexOf("<rootRegion>"));
    expect(regionTreeXml.indexOf("&lt;div class=\"perc-horizontal\"&gt;")).toBeLessThan(
      regionTreeXml.indexOf("<regionId>content</regionId>"),
    );
    expect(regionTreeXml.indexOf("&lt;div class=\"perc-horizontal\"&gt;")).toBeLessThan(
      regionTreeXml.indexOf("<regionId>region1</regionId>"),
    );
    const reparsed = parsePageTemplateXml(savedXml);
    const reparsedContainer = flattenRegions(reparsed.rootRegion)[0]?.region;
    expect(reparsedContainer?.children[0]).toEqual({
      kind: "code",
      templateCode: '<div class="perc-horizontal">',
    });

    // Vertical split keeps the (already vertical) docker and does not
    // inject an orientation token into the region's own startTag.
    const splitV = splitRegion(layout, [1, 1], "vertical", "before");
    const vContainer = flattenRegions(splitV.rootRegion)[0]?.region;
    expect(vContainer?.startTag).not.toContain("perc-vertical");
    expect(vContainer?.children[0]).toEqual({
      kind: "code",
      templateCode: '<div class="perc-vertical">',
    });

    // Horizontal inside-drop orients the target's own docker code child.
    const childH = addChildRegion(layout, [1, 1], "horizontal");
    const content = flattenRegions(childH.rootRegion)[1]?.region;
    expect(content?.children[0]).toEqual({
      kind: "code",
      templateCode: '<div class="perc-horizontal">',
    });
    expect(content?.startTag).toBe('<div class="perc-region" id="content">');
  });

  it("inserts add-child and nested regions before the docker close so saved markup keeps them inside the docker (#8964 round 3)", () => {
    const layout = parsePageTemplateXml(SAMPLE_TEMPLATE_WITH_DOCKER_XML);

    // addChildRegion (horizontal inside-drop) under "container" [1]: the new
    // region must render between the docker open and the trailing docker
    // close code child — appending after ALL children put it after `</div>`.
    const withChild = addChildRegion(layout, [1], "horizontal");
    const container = flattenRegions(withChild.rootRegion)[0]?.region;
    expect(container?.children.map((child) => child.kind)).toEqual([
      "code",
      "region",
      "region",
      "code",
    ]);
    expect(container?.children[0]).toEqual({
      kind: "code",
      templateCode: '<div class="perc-horizontal">',
    });
    expect(container?.children[3]).toEqual({
      kind: "code",
      templateCode: "</div>",
    });
    expect(validatePageTemplateLayout(withChild).ok).toBe(true);

    // Serialized order: docker-open code < region1 < docker-close code.
    // (The docker-close CODE element is the discriminator — region endTags
    // also carry `</div>` text but never as a lone templateCode child.)
    const dockerCloseCode = "<templateCode>&lt;/div&gt;</templateCode>";
    const savedChildXml = serializePageTemplateXml(withChild);
    const childTreeXml = savedChildXml.slice(savedChildXml.indexOf("<rootRegion>"));
    const childRegionIdx = childTreeXml.indexOf("<regionId>region1</regionId>");
    expect(childTreeXml.indexOf("&lt;div class=\"perc-horizontal\"&gt;")).toBeLessThan(
      childRegionIdx,
    );
    expect(childTreeXml.indexOf(dockerCloseCode, childRegionIdx)).toBeGreaterThan(
      childRegionIdx,
    );
    // Re-parse preserves region1 as a container child between open/close.
    const reparsedChild = parsePageTemplateXml(savedChildXml);
    const reparsedContainer = flattenRegions(reparsedChild.rootRegion)[0]?.region;
    expect(reparsedContainer?.children.map((child) => child.kind)).toEqual([
      "code",
      "region",
      "region",
      "code",
    ]);
    expect(reparsedContainer?.children[0]).toEqual({
      kind: "code",
      templateCode: '<div class="perc-horizontal">',
    });
    expect(reparsedContainer?.children[3]).toEqual({
      kind: "code",
      templateCode: "</div>",
    });

    // nestRegion (moveRegion "inside") region1 into "content": content's
    // trailing docker-close must stay after the nested region.
    const nested = nestRegion(withChild, [1, 2], [1, 1]);
    const nestedRows = flattenRegions(nested.rootRegion);
    expect(nestedRows.map((row) => [row.region.regionId, row.depth])).toEqual([
      ["container", 0],
      ["content", 1],
      ["region1", 2],
    ]);
    const nestedContent = nestedRows[1]?.region;
    expect(nestedContent?.children.map((child) => child.kind)).toEqual([
      "code",
      "code",
      "region",
      "code",
    ]);
    expect(nestedContent?.children[3]).toEqual({
      kind: "code",
      templateCode: "</div>",
    });
    expect(validatePageTemplateLayout(nested).ok).toBe(true);

    const savedNestedXml = serializePageTemplateXml(nested);
    const nestedTreeXml = savedNestedXml.slice(
      savedNestedXml.indexOf("<rootRegion>"),
    );
    const nestedRegionIdx = nestedTreeXml.indexOf("<regionId>region1</regionId>");
    expect(nestedTreeXml.indexOf(dockerCloseCode, nestedRegionIdx)).toBeGreaterThan(
      nestedRegionIdx,
    );
    const reparsedNested = parsePageTemplateXml(savedNestedXml);
    const reparsedRows = flattenRegions(reparsedNested.rootRegion);
    expect(reparsedRows.map((row) => [row.region.regionId, row.depth])).toEqual([
      ["container", 0],
      ["content", 1],
      ["region1", 2],
    ]);
    const reparsedContent = reparsedRows[1]?.region;
    expect(reparsedContent?.children.map((child) => child.kind)).toEqual([
      "code",
      "code",
      "region",
      "code",
    ]);
    expect(reparsedContent?.children[3]).toEqual({
      kind: "code",
      templateCode: "</div>",
    });
  });

  it("splits a coalesced docker code node when inserting a child region (#8964 round 3)", () => {
    const layout = parsePageTemplateXml(
      SAMPLE_TEMPLATE_WITH_COALESCED_DOCKER_XML,
    );
    const containerBefore = flattenRegions(layout.rootRegion)[0]?.region;
    expect(containerBefore?.children).toEqual([
      {
        kind: "code",
        templateCode: '<div class="perc-vertical"><span>lead</span></div>',
      },
    ]);

    const withChild = addChildRegion(layout, [1]);
    const container = flattenRegions(withChild.rootRegion)[0]?.region;
    // The coalesced node splits at the docker close: lead markup stays
    // inside before the new region, the close stays last.
    expect(container?.children).toEqual([
      {
        kind: "code",
        templateCode: '<div class="perc-vertical"><span>lead</span>',
      },
      container?.children[1],
      { kind: "code", templateCode: "</div>" },
    ]);
    expect(container?.children[1]?.kind).toBe("region");
    expect(
      container?.children[1]?.kind === "region"
        ? container.children[1].region.regionId
        : "",
    ).toBe("region1");

    const savedXml = serializePageTemplateXml(withChild);
    const reparsed = parsePageTemplateXml(savedXml);
    const reparsedContainer = flattenRegions(reparsed.rootRegion)[0]?.region;
    expect(reparsedContainer?.children.map((child) => child.kind)).toEqual([
      "code",
      "region",
      "code",
    ]);
    expect(reparsedContainer?.children[2]).toEqual({
      kind: "code",
      templateCode: "</div>",
    });
  });

  it("balances wrapper and self-closing divs when locating the docker close", () => {
    const layout = parsePageTemplateXml(
      SAMPLE_TEMPLATE_WITH_WRAPPED_DOCKER_XML,
    );
    const withChild = addChildRegion(layout, [1]);
    const container = flattenRegions(withChild.rootRegion)[0]?.region;
    expect(container?.children).toEqual([
      {
        kind: "code",
        templateCode:
          '<div class="perc-vertical"><div class="wrapper"><span>lead</span></div><div class="spacer"/><span>tail</span>',
      },
      container?.children[1],
      { kind: "code", templateCode: "</div>" },
    ]);
    expect(container?.children[1]?.kind).toBe("region");
    expect(
      container?.children[1]?.kind === "region"
        ? container.children[1].region.regionId
        : "",
    ).toBe("region1");

    const reparsed = parsePageTemplateXml(serializePageTemplateXml(withChild));
    const reparsedContainer = flattenRegions(reparsed.rootRegion)[0]?.region;
    expect(reparsedContainer?.children.map((child) => child.kind)).toEqual([
      "code",
      "region",
      "code",
    ]);
    expect(reparsedContainer?.children[2]).toEqual({
      kind: "code",
      templateCode: "</div>",
    });
  });

  it("reorders sibling regions while keeping code children in place", () => {
    let layout = addChildRegion(sample(), [1]);
    expect(flattenRegions(layout.rootRegion).map((row) => row.region.regionId)).toEqual([
      "container",
      "content",
      "region1",
    ]);
    expect(canReorderRegion(layout, [1, 0], -1)).toBe(false);
    expect(canReorderRegion(layout, [1, 0], 1)).toBe(true);

    layout = reorderRegion(layout, [1, 1], -1);
    expect(flattenRegions(layout.rootRegion).map((row) => row.region.regionId)).toEqual([
      "container",
      "region1",
      "content",
    ]);
    expect(canReorderRegion(layout, [1, 0], 1)).toBe(true);
    expect(canReorderRegion(layout, [1, 0], -1)).toBe(false);

    layout = reorderRegion(layout, [1, 0], 1);
    expect(flattenRegions(layout.rootRegion).map((row) => row.region.regionId)).toEqual([
      "container",
      "content",
      "region1",
    ]);
    expect(previousSiblingRegionPath(layout, [1, 1])).toEqual([1, 0]);
    expect(previousSiblingRegionPath(layout, [1, 0])).toBeNull();
    // Reflexive / out-of-range reorder is a no-op.
    expect(reorderRegion(layout, [1, 0], 1)).not.toBe(layout);
    expect(reorderRegion(layout, [1, 1], 1)).toBe(layout);
  });

  it("moves a region before/after a sibling and nests it inside another region", () => {
    const layout = addChildRegion(sample(), [1]);
    // Root-level sibling creation is refused.
    expect(canDropRegion(layout, [1, 0], [1], "before")).toBe(false);
    // Dropping into its own subtree is refused.
    expect(canDropRegion(layout, [1], [1, 0], "inside")).toBe(false);
    // No-op immediate neighbour drops are refused.
    expect(canDropRegion(layout, [1, 0], [1, 1], "before")).toBe(false);
    expect(canDropRegion(layout, [1, 1], [1, 0], "after")).toBe(false);

    const before = moveRegion(layout, [1, 1], [1, 0], "before");
    expect(flattenRegions(before.rootRegion).map((row) => row.region.regionId)).toEqual([
      "container",
      "region1",
      "content",
    ]);
    const after = moveRegion(before, [1, 0], [1, 1], "after");
    expect(flattenRegions(after.rootRegion).map((row) => row.region.regionId)).toEqual([
      "container",
      "content",
      "region1",
    ]);

    const nested = nestRegion(layout, [1, 1], [1, 0]);
    const rows = flattenRegions(nested.rootRegion);
    expect(rows.map((row) => [row.region.regionId, row.depth])).toEqual([
      ["container", 0],
      ["content", 1],
      ["region1", 2],
    ]);
    expect(canNestRegion(layout, [1, 0], [1, 0])).toBe(false);
    expect(validatePageTemplateLayout(nested).ok).toBe(true);
  });

  it("keeps widget associations with a moved region subtree", () => {
    const layout = addChildRegion(sample(), [1]);
    const nested = nestRegion(layout, [1, 0], [1, 1]);
    expect(widgetsForRegion(nested, "content").map((w) => w.name)).toEqual([
      "Hero",
      "Sidebar",
    ]);
    const outdented = outdentRegion(nested, [1, 0, 0]);
    expect(flattenRegions(outdented.rootRegion).map((row) => row.region.regionId)).toEqual([
      "container",
      "region1",
      "content",
    ]);
    expect(widgetsForRegion(outdented, "content")).toHaveLength(2);
    expect(validatePageTemplateLayout(outdented).ok).toBe(true);
  });

  it("outdents nested regions one level and refuses root-level outdent", () => {
    const layout = addChildRegion(sample(), [1, 0]);
    // region1 is nested under content: path [1, 0, 1].
    const rows = flattenRegions(layout.rootRegion);
    expect(rows.map((row) => [row.region.regionId, row.path])).toEqual([
      ["container", [1]],
      ["content", [1, 0]],
      ["region1", [1, 0, 1]],
    ]);
    expect(canOutdentRegion(layout, [1, 0])).toBe(false);
    expect(canOutdentRegion(layout, [1, 0, 1])).toBe(true);
    const outdented = outdentRegion(layout, [1, 0, 1]);
    expect(flattenRegions(outdented.rootRegion).map((row) => [row.region.regionId, row.depth])).toEqual([
      ["container", 0],
      ["content", 1],
      ["region1", 1],
    ]);
    // Outdenting to root (path length 2) is refused.
    expect(outdentRegion(outdented, [1, 1])).toBe(outdented);
  });

  it("removes a region only when another region survives", () => {
    const layout = addChildRegion(sample(), [1]);
    expect(canRemoveRegion(layout, [1, 1])).toBe(true);
    const removed = removeRegion(layout, [1, 1]);
    expect(flattenRegions(removed.rootRegion).map((row) => row.region.regionId)).toEqual([
      "container",
      "content",
    ]);
    // Removing the last remaining descendant still leaves the outer container.
    const onlyContainer = removeRegion(removed, [1, 0]);
    expect(flattenRegions(onlyContainer.rootRegion).map((row) => row.region.regionId)).toEqual([
      "container",
    ]);
    expect(canRemoveRegion(onlyContainer, [1])).toBe(false);
  });
});

describe("pageTemplateLayoutModel region column-span resize (#9245)", () => {
  function regionAt(layout: ReturnType<typeof sample>, path: number[]) {
    return flattenRegions(layout.rootRegion).find((row) =>
      row.path.join(".") === path.join("."),
    )?.region;
  }

  it("clamps spans to whole columns in [1, 12]", () => {
    expect(clampRegionColumnSpan(0)).toBe(1);
    expect(clampRegionColumnSpan(-5)).toBe(1);
    expect(clampRegionColumnSpan(13)).toBe(12);
    expect(clampRegionColumnSpan(100)).toBe(12);
    expect(clampRegionColumnSpan(3.6)).toBe(4);
    expect(clampRegionColumnSpan(3.2)).toBe(3);
    expect(clampRegionColumnSpan(7)).toBe(7);
    expect(clampRegionColumnSpan(Number.NaN)).toBe(12);
    expect(clampRegionColumnSpan(Number.POSITIVE_INFINITY)).toBe(12);
  });

  it("reads valid hspan tokens and rejects absent or out-of-range ones", () => {
    const base = createDefaultRegion("probe");
    expect(regionColumnSpan(base)).toBe(12);
    expect(
      regionColumnSpan({
        ...base,
        startTag: '<div style="height:240px" class="perc-region perc-vertical hspan_8 vspan_4" id="x">',
      }),
    ).toBe(8);
    expect(regionColumnSpan({ ...base, startTag: '<div id="x">' })).toBeNull();
    expect(
      regionColumnSpan({ ...base, startTag: '<div class="hspan_0" id="x">' }),
    ).toBeNull();
    expect(
      regionColumnSpan({ ...base, startTag: '<div class="hspan_13" id="x">' }),
    ).toBeNull();
    expect(
      regionColumnSpan({ ...base, startTag: '<div class="hspan_120" id="x">' }),
    ).toBeNull();
  });

  it("rewrites only the hspan token, preserving sibling classes and attributes", () => {
    const layout = sample();
    // content starts as <div id="content"> (no token): inject keeps the id.
    const resized = resizeRegion(layout, [1, 0], 4);
    const content = regionAt(resized, [1, 0]);
    expect(content?.startTag).toBe('<div class="hspan_4" id="content">');
    expect(regionColumnSpan(content!)).toBe(4);
    // Sibling region and the input layout are untouched (immutability).
    expect(regionAt(resized, [1])?.startTag).toBe('<div id="container">');
    expect(regionAt(layout, [1, 0])?.startTag).toBe('<div id="content">');

    // Existing token: replaced in place; style/class siblings survive.
    const rich = resizeRegion(resized, [1, 0], 99);
    const richContent = regionAt(rich, [1, 0]);
    expect(richContent?.startTag).toContain("hspan_12");
    expect(richContent?.startTag).not.toContain("hspan_4");
    expect(richContent?.cssClass).toBe("content-class");

    const created = createDefaultRegion("leaf");
    const shrunk = resizeRegion(
      { ...layout, rootRegion: { ...layout.rootRegion, children: [{ kind: "region", region: created }] } },
      [0],
      2,
    );
    const leaf = shrunk.rootRegion.children[0];
    expect(leaf?.kind === "region" ? leaf.region.startTag : "").toContain(
      "perc-region-leaf perc-vertical hspan_2 ",
    );
    expect(leaf?.kind === "region" ? leaf.region.startTag : "").toContain(
      '<div class=" perc-vertical ">',
    );
  });

  it("clamps resize targets and no-ops root, unknown, equal, and div-less regions", () => {
    const layout = sample();
    expect(resizeRegion(layout, [], 3)).toBe(layout);
    expect(resizeRegion(layout, [9, 9], 3)).toBe(layout);
    expect(regionColumnSpan(regionAt(resizeRegion(layout, [1, 0], 0), [1, 0])!)).toBe(1);
    expect(regionColumnSpan(regionAt(resizeRegion(layout, [1, 0], 42), [1, 0])!)).toBe(12);
    const once = resizeRegion(layout, [1, 0], 6);
    expect(resizeRegion(once, [1, 0], 6)).toBe(once);
    // Region with an empty startTag has no div to carry the token.
    const divless = {
      ...layout,
      rootRegion: {
        ...layout.rootRegion,
        children: [
          { kind: "region" as const, region: { ...createDefaultRegion("bare"), startTag: "" } },
        ],
      },
    };
    expect(resizeRegion(divless, [0], 3)).toBe(divless);
  });

  it("integrates with layout history undo/redo", () => {
    const layout = sample();
    let history = createLayoutHistory(layout);
    history = pushLayoutHistory(history, resizeRegion(layout, [1, 0], 5));
    expect(regionColumnSpan(regionAt(history.present, [1, 0])!)).toBe(5);
    expect(canUndoLayoutHistory(history)).toBe(true);
    history = undoLayoutHistory(history);
    expect(regionColumnSpan(regionAt(history.present, [1, 0])!)).toBeNull();
    expect(canRedoLayoutHistory(history)).toBe(true);
    history = redoLayoutHistory(history);
    expect(regionColumnSpan(regionAt(history.present, [1, 0])!)).toBe(5);
  });

  it("round-trips the span through XML serialization without dropping siblings", () => {
    const layout = resizeRegion(sample(), [1, 0], 4);
    const reparsed = parsePageTemplateXml(serializePageTemplateXml(layout));
    const content = regionAt(reparsed, [1, 0]);
    expect(regionColumnSpan(content!)).toBe(4);
    expect(content?.startTag).toContain('id="content"');
    expect(content?.cssClass).toBe("content-class");
    expect(regionAt(reparsed, [1])?.cssClass).toBe("container-class");
    expect(widgetsForRegion(reparsed, "content").map((w) => w.name)).toEqual([
      "Hero",
      "Sidebar",
    ]);
    expect(reparsed.htmlHeader).toContain("keep");
  });

  it("maps drag deltas to spans with and without a measurable box width", () => {
    expect(columnSpanForResizeDrag(12, -600, 1200)).toBe(6);
    expect(columnSpanForResizeDrag(6, 100, 1200)).toBe(7);
    expect(columnSpanForResizeDrag(6, 5000, 1200)).toBe(12);
    expect(columnSpanForResizeDrag(6, -5000, 1200)).toBe(1);
    // No layout width (jsdom): one column per 24px.
    expect(columnSpanForResizeDrag(12, -24, 0)).toBe(11);
    expect(columnSpanForResizeDrag(12, -11, 0)).toBe(12);
    expect(columnSpanForResizeDrag(3, 48, Number.NaN)).toBe(5);
    // boxWidthPx is the STARTING rendered box width (already span/12 of
    // the parent): one column is boxWidth/startSpan px, so a 100px drag
    // on a 600px-wide 6-column box grows exactly one column (not two).
    expect(columnSpanForResizeDrag(6, 100, 600)).toBe(7);
    expect(columnSpanForResizeDrag(4, 100, 400)).toBe(5);
    expect(columnSpanForResizeDrag(8, -200, 800)).toBe(6);
  });

  it("scopes span matching to class tokens of the region's own div", () => {
    const layout = sample();
    const base = createDefaultRegion("probe");
    // hspan-looking id does not read as a span and is never rewritten.
    const tricky = {
      ...base,
      startTag: '<div id="hspan_8" class="perc-region hspan_4">',
    };
    expect(regionColumnSpan(tricky)).toBe(4);
    const trickyLayout = {
      ...layout,
      rootRegion: {
        ...layout.rootRegion,
        children: [{ kind: "region" as const, region: tricky }],
      },
    };
    const trickyResized = resizeRegion(trickyLayout, [0], 2);
    const trickyChild = trickyResized.rootRegion.children[0];
    expect(
      trickyChild?.kind === "region" ? trickyChild.region.startTag : "",
    ).toBe('<div id="hspan_8" class="perc-region hspan_2">');
    // A data-class attribute before the real class is never matched, and
    // resizing leaves it byte-for-byte intact.
    const dataClassed = {
      ...base,
      startTag: '<div data-class="custom" class="perc-region hspan_8">',
    };
    expect(regionColumnSpan(dataClassed)).toBe(8);
    const dataClassLayout = {
      ...layout,
      rootRegion: {
        ...layout.rootRegion,
        children: [{ kind: "region" as const, region: dataClassed }],
      },
    };
    const dataClassResized = resizeRegion(dataClassLayout, [0], 3);
    const dataClassChild = dataClassResized.rootRegion.children[0];
    expect(
      dataClassChild?.kind === "region" ? dataClassChild.region.startTag : "",
    ).toBe('<div data-class="custom" class="perc-region hspan_3">');
    // class=-looking text inside a quoted attribute value is not a match.
    expect(
      regionColumnSpan({
        ...base,
        startTag: '<div title=" class=hspan_9 " class="perc-region hspan_5">',
      }),
    ).toBe(5);
    // A > inside a quoted attribute value does not truncate the tag.
    const gtTitle = {
      ...base,
      startTag: '<div title="a > b" class="perc-region hspan_8">',
    };
    expect(regionColumnSpan(gtTitle)).toBe(8);
    const gtResized = resizeRegion(
      {
        ...layout,
        rootRegion: {
          ...layout.rootRegion,
          children: [{ kind: "region" as const, region: gtTitle }],
        },
      },
      [0],
      3,
    );
    const gtChild = gtResized.rootRegion.children[0];
    expect(
      gtChild?.kind === "region" ? gtChild.region.startTag : "",
    ).toBe('<div title="a > b" class="perc-region hspan_3">');
    // Unquoted class values are quoted when a token is appended, so the
    // span stays inside the attribute; replacing a sole token keeps the
    // still-valid unquoted form.
    const unquoted = {
      ...base,
      startTag: '<div class=perc-region id="x">',
    };
    expect(regionColumnSpan(unquoted)).toBeNull();
    const unquotedResized = resizeRegion(
      {
        ...layout,
        rootRegion: {
          ...layout.rootRegion,
          children: [{ kind: "region" as const, region: unquoted }],
        },
      },
      [0],
      4,
    );
    const unquotedChild = unquotedResized.rootRegion.children[0];
    const unquotedTag =
      unquotedChild?.kind === "region" ? unquotedChild.region.startTag : "";
    expect(unquotedTag).toBe('<div class="perc-region hspan_4" id="x">');
    expect(
      regionColumnSpan({
        ...base,
        startTag: unquotedTag,
      }),
    ).toBe(4);
    const soleToken = {
      ...base,
      startTag: '<div class=hspan_8 id="x">',
    };
    const soleResized = resizeRegion(
      {
        ...layout,
        rootRegion: {
          ...layout.rootRegion,
          children: [{ kind: "region" as const, region: soleToken }],
        },
      },
      [0],
      2,
    );
    const soleChild = soleResized.rootRegion.children[0];
    expect(soleChild?.kind === "region" ? soleChild.region.startTag : "").toBe(
      '<div class=hspan_2 id="x">',
    );
    // Hyphenated custom classes containing hspan_N are not span tokens.
    expect(
      regionColumnSpan({
        ...base,
        startTag: '<div class="my-hspan_8 hspan_3" id="x">',
      }),
    ).toBe(3);
    expect(
      regionColumnSpan({
        ...base,
        startTag: '<div class="my-hspan_8" id="x">',
      }),
    ).toBeNull();
  });

  it("scans valueless, spaced, and single-quoted attributes (#9308)", () => {
    const layout = sample();
    const base = createDefaultRegion("probe");
    const layoutWith = (startTag: string) => ({
      ...layout,
      rootRegion: {
        ...layout.rootRegion,
        children: [
          { kind: "region" as const, region: { ...base, startTag } },
        ],
      },
    });
    const startTagOf = (candidate: ReturnType<typeof layoutWith>) => {
      const child = candidate.rootRegion.children[0];
      return child?.kind === "region" ? child.region.startTag : "";
    };
    // A valueless attribute before class does not hide the class, and a
    // resize leaves it byte-for-byte intact.
    const valuelessRegion = {
      ...base,
      startTag: '<div hidden class="perc-region hspan_6">',
    };
    expect(regionColumnSpan(valuelessRegion)).toBe(6);
    expect(startTagOf(resizeRegion(layoutWith(valuelessRegion.startTag), [0], 2))).toBe(
      '<div hidden class="perc-region hspan_2">',
    );
    // Whitespace around "=" and single quotes are preserved on rewrite.
    const spacedRegion = {
      ...base,
      startTag: `<div class = 'perc-region hspan_7' id="x">`,
    };
    expect(regionColumnSpan(spacedRegion)).toBe(7);
    expect(startTagOf(resizeRegion(layoutWith(spacedRegion.startTag), [0], 3))).toBe(
      `<div class = 'perc-region hspan_3' id="x">`,
    );
    // A self-closing slash after the last attribute ends the scan (the
    // style lookup during resize finds no style attribute).
    const selfClosing = layoutWith('<div class="perc-region hspan_2" />');
    expect(startTagOf(resizeRegion(selfClosing, [0], 6))).toBe(
      '<div class="perc-region hspan_6" />',
    );
    // Single-quoted style values are scanned too: only width: drops.
    const styled = layoutWith(
      `<div style='width:80px;color:red' class="perc-region hspan_2">`,
    );
    expect(startTagOf(resizeRegion(styled, [0], 5))).toBe(
      `<div style='color:red' class="perc-region hspan_5">`,
    );
  });

  it("drops inline width declarations so the span class governs rendering", () => {
    const layout = sample();
    const base = createDefaultRegion("probe");
    const legacy = {
      ...base,
      startTag:
        '<div style="height:240px;width:80px;" class="perc-region hspan_2" id="x">',
    };
    const legacyLayout = {
      ...layout,
      rootRegion: {
        ...layout.rootRegion,
        children: [{ kind: "region" as const, region: legacy }],
      },
    };
    const resized = resizeRegion(legacyLayout, [0], 8);
    const child = resized.rootRegion.children[0];
    expect(child?.kind === "region" ? child.region.startTag : "").toBe(
      '<div style="height:240px;" class="perc-region hspan_8" id="x">',
    );
    // min-width/max-width are not the width override and survive.
    const bounded = {
      ...base,
      startTag:
        '<div class="perc-region" style="width:80px;min-width:10px;max-width:90px" id="y">',
    };
    const boundedResized = resizeRegion(
      {
        ...layout,
        rootRegion: {
          ...layout.rootRegion,
          children: [{ kind: "region" as const, region: bounded }],
        },
      },
      [0],
      6,
    );
    const boundedChild = boundedResized.rootRegion.children[0];
    expect(
      boundedChild?.kind === "region" ? boundedChild.region.startTag : "",
    ).toBe(
      '<div class="perc-region hspan_6" style="min-width:10px;max-width:90px" id="y">',
    );
  });

  it("detects inline width overrides and enforced full width (#9290)", () => {
    const base = createDefaultRegion("probe");
    const withTag = (startTag: string) => ({ ...base, startTag });
    expect(hasInlineWidth(withTag('<div id="x">'))).toBe(false);
    expect(
      hasInlineWidth(withTag('<div style="min-width:10px" id="x">')),
    ).toBe(false);
    expect(hasInlineWidth(withTag('<div style="width:80px" id="x">'))).toBe(
      true,
    );
    expect(
      hasInlineWidth(withTag('<div style="height:1px; width: 80px;" id="x">')),
    ).toBe(true);
    // Only the region's own first div counts (docker div style ignored).
    expect(
      hasInlineWidth(
        withTag('<div id="x"> <div style="width:80px">'),
      ),
    ).toBe(false);
    expect(hasFullInlineWidth(withTag('<div style="width:100%" id="x">'))).toBe(
      true,
    );
    expect(
      hasFullInlineWidth(
        withTag('<div style="height:1px;width:100%;" id="x">'),
      ),
    ).toBe(true);
    expect(
      hasFullInlineWidth(withTag('<div style="width:80px" id="x">')),
    ).toBe(false);
    expect(
      hasFullInlineWidth(
        withTag('<div style="width:100%;width:80px" id="x">'),
      ),
    ).toBe(false);
    expect(hasFullInlineWidth(withTag('<div id="x">'))).toBe(false);
  });

  it("same-span resize strips an inline width override instead of no-oping (#9290)", () => {
    const layout = sample();
    const base = createDefaultRegion("probe");
    // The Codex #9245 round-6 case: hspan_12 + width:80px, resize to 12.
    const legacy = {
      ...base,
      startTag:
        '<div class="perc-region hspan_12" style="width:80px;height:240px;" id="x">',
    };
    const legacyLayout = {
      ...layout,
      rootRegion: {
        ...layout.rootRegion,
        children: [{ kind: "region" as const, region: legacy }],
      },
    };
    const resized = resizeRegion(legacyLayout, [0], 12);
    expect(resized).not.toBe(legacyLayout);
    const child = resized.rootRegion.children[0];
    expect(child?.kind === "region" ? child.region.startTag : "").toBe(
      '<div class="perc-region hspan_12" style="height:240px;" id="x">',
    );
    // A second same-span resize is now a true no-op (same reference).
    expect(resizeRegion(resized, [0], 12)).toBe(resized);
    // Same-span at a narrower token with an inline width also strips it.
    const narrow = {
      ...base,
      startTag: '<div style="width:80px" class="perc-region hspan_4" id="y">',
    };
    const narrowLayout = {
      ...layout,
      rootRegion: {
        ...layout.rootRegion,
        children: [{ kind: "region" as const, region: narrow }],
      },
    };
    const narrowResized = resizeRegion(narrowLayout, [0], 4);
    const narrowChild = narrowResized.rootRegion.children[0];
    expect(
      narrowChild?.kind === "region" ? narrowChild.region.startTag : "",
    ).toBe('<div style="" class="perc-region hspan_4" id="y">');
    expect(resizeRegion(narrowResized, [0], 4)).toBe(narrowResized);
    // Token-less + resize to 12 with an inline width: token materializes
    // and the inline override is stripped (direct model call semantics).
    const tokenless = {
      ...base,
      startTag: '<div style="width:80px" class="perc-region" id="z">',
    };
    const tokenlessLayout = {
      ...layout,
      rootRegion: {
        ...layout.rootRegion,
        children: [{ kind: "region" as const, region: tokenless }],
      },
    };
    const tokenlessResized = resizeRegion(tokenlessLayout, [0], 12);
    const tokenlessChild = tokenlessResized.rootRegion.children[0];
    expect(
      tokenlessChild?.kind === "region" ? tokenlessChild.region.startTag : "",
    ).toBe('<div style="" class="perc-region hspan_12" id="z">');
  });

  it("removes the span token back to the token-less full-width state", () => {
    const layout = sample();
    const spanned = resizeRegion(layout, [1, 0], 4);
    const cleared = removeRegionColumnSpan(spanned, [1, 0]);
    const content = regionAt(cleared, [1, 0]);
    expect(regionColumnSpan(content!)).toBeNull();
    // #9290: token-less full width is enforced with inline width:100% so a
    // floated region in a horizontal split does not shrink-to-fit.
    expect(content?.startTag).toBe(
      '<div class="" id="content" style="width:100%">',
    );
    expect(hasFullInlineWidth(content!)).toBe(true);
    expect(content?.cssClass).toBe("content-class");
    // Clearing also replaces a legacy inline width with width:100%, so
    // "full width" is not reported while the saved page stays pinned.
    const legacy = {
      ...createDefaultRegion("probe"),
      startTag:
        '<div style="height:240px;width:640px;" class="perc-region hspan_8" id="x">',
    };
    const legacyCleared = removeRegionColumnSpan(
      {
        ...layout,
        rootRegion: {
          ...layout.rootRegion,
          children: [{ kind: "region" as const, region: legacy }],
        },
      },
      [0],
    );
    const legacyChild = legacyCleared.rootRegion.children[0];
    expect(legacyChild?.kind === "region" ? legacyChild.region.startTag : "").toBe(
      '<div style="height:240px;width:100%;" class="perc-region" id="x">',
    );
    // A style without any width gains width:100% (other declarations kept),
    // and duplicate width declarations collapse to the single enforced one.
    const styled = {
      ...createDefaultRegion("probe"),
      startTag:
        '<div style="height:240px" class="perc-region hspan_8" id="s">',
    };
    const duped = {
      ...createDefaultRegion("probe"),
      startTag:
        '<div style="width:80px;width:640px" class="perc-region" id="d">',
    };
    const styledCleared = removeRegionColumnSpan(
      {
        ...layout,
        rootRegion: {
          ...layout.rootRegion,
          children: [{ kind: "region" as const, region: styled }],
        },
      },
      [0],
    );
    const styledChild = styledCleared.rootRegion.children[0];
    expect(
      styledChild?.kind === "region" ? styledChild.region.startTag : "",
    ).toBe('<div style="height:240px;width:100%" class="perc-region" id="s">');
    const dupedCleared = removeRegionColumnSpan(
      {
        ...layout,
        rootRegion: {
          ...layout.rootRegion,
          children: [{ kind: "region" as const, region: duped }],
        },
      },
      [0],
    );
    const dupedChild = dupedCleared.rootRegion.children[0];
    expect(
      dupedChild?.kind === "region" ? dupedChild.region.startTag : "",
    ).toBe('<div style="width:100%" class="perc-region" id="d">');
    // A 12-column resize of an already-enforced token-less region is a
    // same-reference no-op, and clearing again is too.
    expect(resizeRegion(dupedCleared, [0], 12)).toBe(dupedCleared);
    expect(removeRegionColumnSpan(dupedCleared, [0])).toBe(dupedCleared);
    // Already token-less (enforced) and root are same-reference no-ops.
    expect(removeRegionColumnSpan(cleared, [1, 0])).toBe(cleared);
    expect(removeRegionColumnSpan(spanned, [])).toBe(spanned);
    // Clearing a created region keeps its docker div untouched.
    const created = removeRegionColumnSpan(
      (() => {
        const withLeaf = {
          ...layout,
          rootRegion: {
            ...layout.rootRegion,
            children: [
              { kind: "region" as const, region: createDefaultRegion("leaf") },
            ],
          },
        };
        return withLeaf;
      })(),
      [0],
    );
    const leaf = created.rootRegion.children[0];
    const leafTag = leaf?.kind === "region" ? leaf.region.startTag : "";
    expect(leafTag).not.toContain("hspan_");
    expect(leafTag).toContain("perc-region-leaf perc-vertical");
    expect(leafTag).toContain('<div class=" perc-vertical ">');
  });
});

describe("pageTemplateLayoutModel drag-and-drop widget mutations (#8964)", () => {
  it("moves widgets between regions and drops empty associations", () => {
    let layout = addChildRegion(sample(), [1]);
    layout = moveWidgetToRegion(layout, "content", 0, "region1");
    expect(widgetsForRegion(layout, "content").map((w) => w.name)).toEqual([
      "Sidebar",
    ]);
    expect(widgetsForRegion(layout, "region1").map((w) => w.name)).toEqual([
      "Hero",
    ]);
    layout = moveWidgetToRegion(layout, "content", 0, "region1", 0);
    expect(widgetsForRegion(layout, "content")).toEqual([]);
    expect(
      layout.regionWidgets.some((assoc) => assoc.regionId === "content"),
    ).toBe(false);
    expect(widgetsForRegion(layout, "region1").map((w) => w.name)).toEqual([
      "Sidebar",
      "Hero",
    ]);
  });

  it("reorders widgets within a region and refuses unknown targets", () => {
    const layout = sample();
    const reordered = moveWidgetToRegion(layout, "content", 0, "content", 1);
    expect(widgetsForRegion(reordered, "content").map((w) => w.name)).toEqual([
      "Sidebar",
      "Hero",
    ]);
    expect(moveWidgetToRegion(layout, "content", 0, "content", 0)).toBe(layout);
    expect(moveWidgetToRegion(layout, "content", 0, "ghost")).toBe(layout);
    expect(moveWidgetToRegion(layout, "content", 9, "content", 1)).toBe(layout);
  });

  it("duplicates a widget after its source with fresh id and unique name (#9370)", () => {
    const layout = sample();
    const duplicated = duplicateWidget(layout, "content", 0);
    const widgets = widgetsForRegion(duplicated, "content");
    expect(widgets.map((w) => w.name)).toEqual(["Hero", "Hero 2", "Sidebar"]);
    const copy = widgets[1]!;
    expect(copy.id).not.toBe("957627309");
    expect(copy.id.trim()).not.toBe("");
    expect(copy.definitionId).toBe("percWidgetOne");
    // Property rows are cloned, not shared with the source widget.
    expect(copy.properties).toEqual(widgets[0]!.properties);
    expect(copy.properties).not.toBe(widgets[0]!.properties);
    expect(copy.cssProperties).not.toBe(widgets[0]!.cssProperties);
    // Original untouched; duplicated layout validates clean.
    expect(widgetsForRegion(layout, "content").map((w) => w.name)).toEqual([
      "Hero",
      "Sidebar",
    ]);
    expect(validatePageTemplateLayout(duplicated).ok).toBe(true);
    // A second duplicate uniquifies against the first copy's name.
    const twice = duplicateWidget(duplicated, "content", 0);
    expect(widgetsForRegion(twice, "content").map((w) => w.name)).toEqual([
      "Hero",
      "Hero 3",
      "Hero 2",
      "Sidebar",
    ]);
  });

  it("refuses duplicate for unknown regions and bad indices (#9370)", () => {
    const layout = sample();
    expect(duplicateWidget(layout, "ghost", 0)).toBe(layout);
    expect(duplicateWidget(layout, "content", 9)).toBe(layout);
    expect(duplicateWidget(layout, "content", -1)).toBe(layout);
  });

  it("copies a deep snapshot and pastes it with a fresh id, unique name, and intact properties/CSS (#9489)", () => {
    const layout = sample();
    const clipboard = copyWidgetToClipboard(layout, "content", 0);
    expect(clipboard).not.toBeNull();
    const source = widgetsForRegion(layout, "content")[0]!;
    expect(clipboard!.sourceRegionId).toBe("content");
    expect(clipboard!.widget).toEqual(source);
    expect(clipboard!.widget).not.toBe(source);
    expect(clipboard!.widget.properties).not.toBe(source.properties);
    expect(clipboard!.widget.cssProperties).not.toBe(source.cssProperties);

    const pasted = pasteWidgetFromClipboard(layout, clipboard, "content");
    const widgets = widgetsForRegion(pasted, "content");
    expect(widgets.map((w) => w.name)).toEqual(["Hero", "Sidebar", "Hero 2"]);
    const copy = widgets[2]!;
    expect(copy.id).not.toBe(source.id);
    expect(copy.id.trim()).not.toBe("");
    expect(copy.definitionId).toBe("percWidgetOne");
    expect(copy.description).toBe(source.description);
    expect(copy.properties).toEqual(source.properties);
    expect(copy.properties).not.toBe(clipboard!.widget.properties);
    expect(copy.cssProperties).toEqual(source.cssProperties);
    expect(validatePageTemplateLayout(pasted).ok).toBe(true);
    // Source layout untouched.
    expect(widgetsForRegion(layout, "content")).toHaveLength(2);
  });

  it("pastes into another region and uniquifies repeated pastes (#9489)", () => {
    const layout = sample();
    const clipboard = copyWidgetToClipboard(layout, "content", 0);
    const once = pasteWidgetFromClipboard(layout, clipboard, "container");
    expect(widgetsForRegion(once, "container").map((w) => w.name)).toEqual([
      "Hero 2",
    ]);
    const twice = pasteWidgetFromClipboard(once, clipboard, "container");
    const containerWidgets = widgetsForRegion(twice, "container");
    expect(containerWidgets.map((w) => w.name)).toEqual(["Hero 2", "Hero 3"]);
    expect(containerWidgets[0]!.id).not.toBe(containerWidgets[1]!.id);
    expect(validatePageTemplateLayout(twice).ok).toBe(true);
    // Explicit insert index lands mid-region.
    const inserted = pasteWidgetFromClipboard(layout, clipboard, "content", 1);
    expect(widgetsForRegion(inserted, "content").map((w) => w.name)).toEqual([
      "Hero",
      "Hero 2",
      "Sidebar",
    ]);
  });

  it("falls paste back to the source region when the target is stale (#9489)", () => {
    const layout = sample();
    const clipboard = copyWidgetToClipboard(layout, "content", 0);
    expect(resolveWidgetPasteRegionId(layout, clipboard, "ghost")).toBe(
      "content",
    );
    expect(resolveWidgetPasteRegionId(layout, clipboard, null)).toBe("content");
    expect(resolveWidgetPasteRegionId(layout, clipboard, "container")).toBe(
      "container",
    );
    const pasted = pasteWidgetFromClipboard(layout, clipboard, "ghost");
    expect(widgetsForRegion(pasted, "content")).toHaveLength(3);

    // Source region gone too: paste is a no-op (same reference).
    const orphaned = {
      widget: clipboard!.widget,
      sourceRegionId: "ghost-source",
    };
    expect(resolveWidgetPasteRegionId(layout, orphaned, "ghost")).toBeNull();
    expect(pasteWidgetFromClipboard(layout, orphaned, "ghost")).toBe(layout);
    expect(pasteWidgetFromClipboard(layout, null, "content")).toBe(layout);
    expect(resolveWidgetPasteRegionId(layout, null, "content")).toBeNull();
  });

  it("refuses copy for unknown regions and bad indices (#9489)", () => {
    const layout = sample();
    expect(copyWidgetToClipboard(layout, "ghost", 0)).toBeNull();
    expect(copyWidgetToClipboard(layout, "content", 9)).toBeNull();
    expect(copyWidgetToClipboard(layout, "content", -1)).toBeNull();
  });

  it("keeps the clipboard snapshot isolated from later source edits (#9489)", () => {
    const layout = sample();
    const clipboard = copyWidgetToClipboard(layout, "content", 0);
    const edited = updateWidget(layout, "content", 0, (widget) => ({
      ...widget,
      properties: [{ name: "title", valueJson: '{"text":"Changed"}' }],
    }));
    const pasted = pasteWidgetFromClipboard(edited, clipboard, "content");
    const copy = widgetsForRegion(pasted, "content")[2]!;
    expect(copy.properties).toEqual([
      { name: "title", valueJson: '{"text":"Hello"}' },
      { name: "count", valueJson: "3" },
    ]);
  });

  it("routes paste through LayoutHistory undo/redo (#9489)", () => {
    const layout = sample();
    const clipboard = copyWidgetToClipboard(layout, "content", 0);
    const pasted = pasteWidgetFromClipboard(layout, clipboard, "content");
    const history = pushLayoutHistory(createLayoutHistory(layout), pasted);
    expect(canUndoLayoutHistory(history)).toBe(true);
    const undone = undoLayoutHistory(history);
    expect(
      widgetsForRegion(undone.present, "content").map((w) => w.name),
    ).toEqual(["Hero", "Sidebar"]);
    expect(canRedoLayoutHistory(undone)).toBe(true);
    const redone = redoLayoutHistory(undone);
    expect(
      widgetsForRegion(redone.present, "content").map((w) => w.name),
    ).toEqual(["Hero", "Sidebar", "Hero 2"]);
  });

  it("classifies Ctrl/Cmd widget shortcuts and undo/redo chords (#9489)", () => {
    const button = { tagName: "BUTTON", closest: () => null };
    expect(layoutWidgetShortcutAction({ key: "d", ctrlKey: true }, button)).toBe(
      "duplicate",
    );
    expect(layoutWidgetShortcutAction({ key: "C", metaKey: true }, button)).toBe(
      "copy",
    );
    expect(layoutWidgetShortcutAction({ key: "v", metaKey: true }, button)).toBe(
      "paste",
    );
    expect(layoutWidgetShortcutAction({ key: "z", ctrlKey: true }, button)).toBe(
      "undo",
    );
    expect(
      layoutWidgetShortcutAction(
        { key: "Z", ctrlKey: true, shiftKey: true },
        button,
      ),
    ).toBe("redo");
    expect(layoutWidgetShortcutAction({ key: "y", ctrlKey: true }, button)).toBe(
      "redo",
    );
    // No modifier, Alt chords, and unmapped keys never classify.
    expect(layoutWidgetShortcutAction({ key: "d" }, button)).toBeNull();
    expect(
      layoutWidgetShortcutAction(
        { key: "d", ctrlKey: true, altKey: true },
        button,
      ),
    ).toBeNull();
    expect(
      layoutWidgetShortcutAction({ key: "x", ctrlKey: true }, button),
    ).toBeNull();
    expect(
      layoutWidgetShortcutAction({ key: "s", ctrlKey: true }, button),
    ).toBeNull();
  });

  it("does not classify Shift-modified d/c/v/y chords as widget shortcuts (#9489)", () => {
    const button = { tagName: "BUTTON", closest: () => null };
    // Ctrl/Cmd+Shift+D/C/V/Y are browser/OS chords (e.g. bookmark-all-tabs,
    // copy/paste variants, redo): Shift must block classification for
    // d/c/v/y whether the event key arrives lower- or upper-case. The
    // shiftKey flag — not key casing — is the guard (a Caps-Lock "C"
    // without Shift still classifies as copy, above).
    for (const key of ["d", "c", "v", "y"]) {
      for (const modifier of [{ ctrlKey: true }, { metaKey: true }]) {
        expect(
          layoutWidgetShortcutAction(
            { key, ...modifier, shiftKey: true },
            button,
          ),
        ).toBeNull();
        expect(
          layoutWidgetShortcutAction(
            { key: key.toUpperCase(), ...modifier, shiftKey: true },
            button,
          ),
        ).toBeNull();
      }
    }
    // Without Shift the same keys keep their widget actions...
    expect(layoutWidgetShortcutAction({ key: "d", ctrlKey: true }, button)).toBe(
      "duplicate",
    );
    expect(layoutWidgetShortcutAction({ key: "c", ctrlKey: true }, button)).toBe(
      "copy",
    );
    expect(layoutWidgetShortcutAction({ key: "v", ctrlKey: true }, button)).toBe(
      "paste",
    );
    expect(layoutWidgetShortcutAction({ key: "y", ctrlKey: true }, button)).toBe(
      "redo",
    );
    // ...and Shift is retained only for the Ctrl/Cmd+Shift+Z redo chord.
    expect(
      layoutWidgetShortcutAction(
        { key: "Z", ctrlKey: true, shiftKey: true },
        button,
      ),
    ).toBe("redo");
    expect(
      layoutWidgetShortcutAction(
        { key: "Z", metaKey: true, shiftKey: true },
        button,
      ),
    ).toBe("redo");
    expect(layoutWidgetShortcutAction({ key: "z", ctrlKey: true }, button)).toBe(
      "undo",
    );
  });

  it("never classifies widget shortcuts from editable targets (#9489)", () => {
    const editableTargets = [
      { tagName: "INPUT" },
      { tagName: "TEXTAREA" },
      { tagName: "SELECT" },
      { tagName: "DIV", isContentEditable: true },
      // Descendant of a contentEditable host: only closest() sees it.
      {
        tagName: "SPAN",
        isContentEditable: false,
        closest: (selector: string) =>
          selector.includes("contenteditable") ? {} : null,
      },
      // Descendant of a form control.
      {
        tagName: "SPAN",
        closest: (selector: string) => (selector.includes("input") ? {} : null),
      },
    ];
    for (const target of editableTargets) {
      expect(isEditableKeyboardTarget(target)).toBe(true);
      expect(
        layoutWidgetShortcutAction({ key: "c", ctrlKey: true }, target),
      ).toBeNull();
      expect(
        layoutWidgetShortcutAction({ key: "v", ctrlKey: true }, target),
      ).toBeNull();
      expect(
        layoutWidgetShortcutAction({ key: "d", ctrlKey: true }, target),
      ).toBeNull();
      expect(
        layoutWidgetShortcutAction({ key: "z", ctrlKey: true }, target),
      ).toBeNull();
    }
    expect(isEditableKeyboardTarget(null)).toBe(false);
    expect(isEditableKeyboardTarget(undefined)).toBe(false);
    expect(isEditableKeyboardTarget({ tagName: "DIV", closest: () => null })).toBe(
      false,
    );
    // A throwing closest() must not break shortcut handling.
    expect(
      isEditableKeyboardTarget({
        tagName: "DIV",
        closest: () => {
          throw new Error("boom");
        },
      }),
    ).toBe(false);
  });

  it("locates widgets by id for the properties drawer", () => {
    const layout = sample();
    const hero = locateWidget(layout, "957627309");
    expect(hero?.regionId).toBe("content");
    expect(hero?.widgetIndex).toBe(0);
    expect(hero?.widget.name).toBe("Hero");
    expect(locateWidget(layout, "missing")).toBeNull();
    expect(locateWidget(layout, "")).toBeNull();
  });
});

describe("pageTemplateLayoutModel region rename (#9570)", () => {
  function regionById(
    layout: ReturnType<typeof sample>,
    regionId: string,
  ) {
    return flattenRegions(layout.rootRegion).find(
      (row) => row.region.regionId === regionId,
    )?.region;
  }

  // Sample shape: root -> container (depth 1) -> content (depth 2). Replace
  // one region's startTag immutably, mirroring the non-div test below.
  function withStartTag(
    base: ReturnType<typeof sample>,
    regionId: string,
    startTag: string,
  ) {
    return {
      ...base,
      rootRegion: {
        ...base.rootRegion,
        children: base.rootRegion.children.map((child) =>
          child.kind !== "region"
            ? child
            : {
                kind: "region" as const,
                region: {
                  ...child.region,
                  startTag:
                    child.region.regionId === regionId
                      ? startTag
                      : child.region.startTag,
                  children: child.region.children.map((grandchild) =>
                    grandchild.kind !== "region"
                      ? grandchild
                      : {
                          kind: "region" as const,
                          region: {
                            ...grandchild.region,
                            startTag:
                              grandchild.region.regionId === regionId
                                ? startTag
                                : grandchild.region.startTag,
                          },
                        },
                  ),
                },
              },
        ),
      },
    };
  }

  it("renames a region atomically: id, start-tag id, #region macro, widget map", () => {
    const layout = sample();
    const next = renameRegion(layout, "content", "mainContent");
    expect(next).not.toBe(layout);
    // Original layout is untouched (pure immutable edit).
    expect(regionById(layout, "content")?.regionId).toBe("content");
    expect(
      layout.regionWidgets.map((assoc) => assoc.regionId),
    ).toContain("content");

    const renamed = regionById(next, "mainContent");
    expect(renamed).toBeTruthy();
    // Tree position, parent, CSS class and nested content are preserved.
    expect(flattenRegions(next.rootRegion).map((r) => r.region.regionId)).toEqual(
      ["container", "mainContent"],
    );
    expect(renamed?.cssClass).toBe("content-class");
    // Server re-derives the id from the start-tag attribute and the
    // #region placeholder — both must carry the new id.
    expect(renamed?.startTag).toBe('<div id="mainContent">');
    expect(renamed?.children).toEqual([
      { kind: "code", templateCode: '#region("mainContent","","","","")' },
    ]);
    // Widget associations follow the rename with widgets intact, in order.
    const assoc = next.regionWidgets.find(
      (a) => a.regionId === "mainContent",
    );
    expect(assoc?.widgets.map((w) => w.name)).toEqual(["Hero", "Sidebar"]);
    expect(
      next.regionWidgets.some((a) => a.regionId === "content"),
    ).toBe(false);
    expect(widgetsForRegion(next, "mainContent")).toHaveLength(2);
    expect(validatePageTemplateLayout(next).ok).toBe(true);
  });

  it("renaming a container preserves descendant regions and their placeholders", () => {
    const layout = sample();
    const next = renameRegion(layout, "container", "outer");
    const outer = regionById(next, "outer");
    expect(outer?.startTag).toBe('<div id="outer">');
    expect(outer?.cssClass).toBe("container-class");
    const content = regionById(next, "content");
    expect(content?.startTag).toBe('<div id="content">');
    expect(content?.children).toEqual([
      { kind: "code", templateCode: '#region("content","","","","")' },
    ]);
    expect(
      next.regionWidgets.find((a) => a.regionId === "content")?.widgets,
    ).toHaveLength(2);
  });

  it("trims the new id and rewrites a legacy id attribute only", () => {
    const base = sample();
    const container = base.rootRegion.children[1];
    if (container?.kind !== "region") throw new Error("fixture shape");
    const withAttrs = {
      ...base,
      rootRegion: {
        ...base.rootRegion,
        children: base.rootRegion.children.map((child, i) =>
          i !== 1 || child.kind !== "region"
            ? child
            : {
                kind: "region" as const,
                region: {
                  ...child.region,
                  attributes: [
                    { name: "id", value: "container" },
                    { name: "data-note", value: "container" },
                  ],
                },
              },
        ),
      },
    };
    const next = renameRegion(withAttrs, "container", "  outer  ");
    expect(regionById(next, "outer")?.attributes).toEqual([
      { name: "id", value: "outer" },
      { name: "data-note", value: "container" },
    ]);
  });

  it("rejects duplicates (including case-only collisions) without mutating", () => {
    const layout = sample();
    expect(renameRegion(layout, "content", "container")).toBe(layout);
    expect(renameRegion(layout, "content", "CONTAINER")).toBe(layout);
    expect(renameRegion(layout, "content", "percRoot")).toBe(layout);
    expect(regionRenameIssue(layout, "content", "container")).toBe(
      "Duplicate region id 'container'.",
    );
    // A case-only rename of the region itself is not a collision.
    expect(regionRenameIssue(layout, "content", "Content")).toBeNull();
    expect(regionById(renameRegion(layout, "content", "Content"), "Content")).toBeTruthy();
  });

  it("rejects invalid or empty ids without mutating", () => {
    const layout = sample();
    for (const bad of ["", "   ", "1abc", "bad id", "bad!", "-lead", ".lead"]) {
      expect(renameRegion(layout, "content", bad)).toBe(layout);
    }
    expect(regionRenameIssue(layout, "content", "   ")).toBe(
      "Region id is required.",
    );
    expect(regionRenameIssue(layout, "content", "bad id")).toContain(
      "must start with a letter",
    );
    expect(regionById(layout, "content")?.regionId).toBe("content");
  });

  it("is a no-op for the same id and for unknown regions", () => {
    const layout = sample();
    expect(renameRegion(layout, "content", "content")).toBe(layout);
    expect(renameRegion(layout, "content", "  content  ")).toBe(layout);
    expect(renameRegion(layout, "missing", "other")).toBe(layout);
    expect(regionRenameIssue(layout, "missing", "other")).toBe(
      "Region 'missing' was not found.",
    );
    expect(regionRenameIssue(layout, "content", "mainContent")).toBeNull();
  });

  it("round-trips through undo/redo history restoring every reference", () => {
    const base = sample();
    let history = createLayoutHistory(base);
    history = pushLayoutHistory(history, renameRegion(base, "content", "mainContent"));
    expect(regionById(history.present, "mainContent")).toBeTruthy();

    history = undoLayoutHistory(history);
    expect(regionById(history.present, "content")).toBeTruthy();
    expect(
      history.present.regionWidgets.some((a) => a.regionId === "content"),
    ).toBe(true);
    expect(regionById(history.present, "content")?.startTag).toBe(
      '<div id="content">',
    );

    history = redoLayoutHistory(history);
    expect(regionById(history.present, "mainContent")).toBeTruthy();
    expect(
      history.present.regionWidgets.some((a) => a.regionId === "mainContent"),
    ).toBe(true);
  });

  it("rewrites the id on a non-div region opening tag (#9570 review)", () => {
    const base = sample();
    const withSection = {
      ...base,
      rootRegion: {
        ...base.rootRegion,
        children: base.rootRegion.children.map((child) =>
          child.kind !== "region"
            ? child
            : {
                kind: "region" as const,
                region: {
                  ...child.region,
                  children: child.region.children.map((grandchild) =>
                    grandchild.kind !== "region"
                      ? grandchild
                      : {
                          kind: "region" as const,
                          region: {
                            ...grandchild.region,
                            startTag:
                              '<section id="content" class="perc-region">',
                          },
                        },
                  ),
                },
              },
        ),
      },
    };
    const next = renameRegion(withSection, "content", "mainContent");
    expect(regionById(next, "mainContent")?.startTag).toBe(
      '<section id="mainContent" class="perc-region">',
    );
  });

  it("rewrites a decimal-entity-encoded start-tag id on rename (#9585 Erlang BLOCK)", () => {
    // The server parser decodes id="cont&#101;nt" to regionId "content",
    // but the raw startTag slice keeps the entity. Comparing the raw slice
    // would skip the tag rewrite and the rename would revert on re-parse.
    const layout = withStartTag(sample(), "content", '<div id="cont&#101;nt">');
    const next = renameRegion(layout, "content", "mainContent");
    const renamed = regionById(next, "mainContent");
    expect(renamed).toBeTruthy();
    expect(renamed?.startTag).toBe('<div id="mainContent">');
    expect(renamed?.children).toEqual([
      { kind: "code", templateCode: '#region("mainContent","","","","")' },
    ]);
    expect(
      next.regionWidgets.find((a) => a.regionId === "mainContent")?.widgets.map(
        (w) => w.name,
      ),
    ).toEqual(["Hero", "Sidebar"]);
    expect(validatePageTemplateLayout(next).ok).toBe(true);
    // Untouched original (pure immutable edit).
    expect(regionById(layout, "content")?.startTag).toBe(
      '<div id="cont&#101;nt">',
    );
  });

  it("rewrites a hex-entity-encoded start-tag id on rename (#9585 Erlang BLOCK)", () => {
    // &#x69; is "i": container's raw tag decodes to its regionId.
    const layout = withStartTag(
      sample(),
      "container",
      '<div id="conta&#x69;ner">',
    );
    const next = renameRegion(layout, "container", "outer");
    expect(regionById(next, "outer")?.startTag).toBe('<div id="outer">');
    // Descendant regions keep their own tags and placeholders.
    expect(regionById(next, "content")?.startTag).toBe('<div id="content">');
    expect(regionById(next, "content")?.children).toEqual([
      { kind: "code", templateCode: '#region("content","","","","")' },
    ]);
  });

  it("leaves a non-matching entity-encoded start-tag id untouched (#9585 Erlang BLOCK)", () => {
    // Decodes to "other", not this region's id: the tag is not the identity
    // carrier, so it must survive verbatim while regionId/macro still move.
    const otherTag = '<div id="oth&#101;r">';
    const layout = withStartTag(sample(), "content", otherTag);
    const next = renameRegion(layout, "content", "mainContent");
    expect(regionById(next, "mainContent")?.startTag).toBe(otherTag);
    expect(regionById(next, "mainContent")?.children).toEqual([
      { kind: "code", templateCode: '#region("mainContent","","","","")' },
    ]);

    // Single-pass decoding: &amp;#101; decodes to the literal text
    // &#101; (not "e"), so cont&amp;#101;nt is not "content" either.
    const doubleEncodedTag = '<div id="cont&amp;#101;nt">';
    const layout2 = withStartTag(sample(), "content", doubleEncodedTag);
    const next2 = renameRegion(layout2, "content", "mainContent");
    expect(regionById(next2, "mainContent")?.startTag).toBe(doubleEncodedTag);
  });

  it("reports structured issue codes for localized UI messages", () => {
    const layout = sample();
    expect(regionRenameIssueCode(layout, "content", "  ")).toBe("required");
    expect(regionRenameIssueCode(layout, "content", "bad id")).toBe("invalid");
    expect(regionRenameIssueCode(layout, "content", "container")).toBe(
      "duplicate",
    );
    expect(regionRenameIssueCode(layout, "missing", "other")).toBe("not_found");
    expect(regionRenameIssueCode(layout, "content", "mainContent")).toBeNull();
    expect(regionRenameIssueCode(layout, "content", "content")).toBeNull();
  });

  it("survives the XML save round-trip with the new id everywhere", () => {
    const next = renameRegion(sample(), "content", "mainContent");
    const reparsed = parsePageTemplateXml(serializePageTemplateXml(next));
    expect(flattenRegions(reparsed.rootRegion).map((r) => r.region.regionId)).toEqual(
      ["container", "mainContent"],
    );
    expect(reparsed.regionWidgets.map((a) => a.regionId)).toEqual([
      "mainContent",
    ]);
    expect(regionById(reparsed, "mainContent")?.startTag).toContain(
      'id="mainContent"',
    );
    expect(validatePageTemplateLayout(reparsed).ok).toBe(true);
  });

  it("remaps canvas selections onto the renamed region", () => {
    const regionSel = regionCanvasSelection("content");
    expect(renameRegionInSelection(regionSel, "content", "mainContent")).toEqual({
      kind: "region",
      regionId: "mainContent",
    });
    const widgetSel = widgetCanvasSelection("content", 1, "957627310");
    expect(renameRegionInSelection(widgetSel, "content", "mainContent")).toEqual({
      kind: "widget",
      regionId: "mainContent",
      widgetIndex: 1,
      widgetId: "957627310",
    });
    expect(renameRegionInSelection(regionSel, "container", "outer")).toBe(
      regionSel,
    );
    expect(renameRegionInSelection(null, "content", "mainContent")).toBeNull();
  });

  it("regionCssSupportedRegionIds excludes regions outside the first top-level region (#9801)", () => {
    const rows = flattenRegions(sample().rootRegion);
    expect(regionCssSupportedRegionIds(rows)).toEqual(["container", "content"]);
    const secondTop = {
      ...rows[0],
      path: [99],
      region: { ...rows[0].region, regionId: "secondTop" },
    };
    expect(regionCssSupportedRegionIds([...rows, secondTop])).toEqual([
      "container",
      "content",
    ]);
    expect(regionCssSupportedRegionIds([])).toEqual([]);
  });
});
