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
  createPageLayoutHistory,
  pageRegionsEqual,
  pushPageLayoutHistory,
  redoOverrideHistory,
  undoOverrideHistory,
} from "../../../main/ts/assembly/pageOverrideHistory";
import {
  addPageRegionWidget,
  addPageRegionWidgetProperty,
  applyPageCssOverrideToHead,
  assetDropCriteriaVerdict,
  compatibleWidgetOptionForAsset,
  extractPageCssOverride,
  isPageRegionLocked,
  isPageWidgetLocked,
  copyPageRegionWidgetToClipboard,
  mergeWorkingPageRegions,
  duplicatePageRegionWidget,
  isPageWidgetShortcutEditableTarget,
  movePageRegionWidget,
  pageWidgetShortcutAction,
  pastePageRegionWidget,
  resolvePageWidgetPasteRegionName,
  movePageRegionWidgetToRegion,
  pageRegionsDirty,
  pageRegionsForStylePreview,
  pageStyleDirty,
  pageWidgetInspectorIssues,
  pageWidgetsHavePropertyIssues,
  placeSharedAssetWidget,
  removePageRegionWidgetProperty,
  reorderPageRegionWidget,
  parsePageRegionWidgetDrag,
  removePageRegionWidget,
  serializePageRegionWidgetDrag,
  uniquePageWidgetName,
  pageRegionColumnSpan,
  pageRegionColumnSpanResizeDelta,
  resizePageRegionColumnSpan,
  updatePageRegionColumnSpan,
  withPageRegionColumnSpan,
  withoutPageRegionColumnSpan,
  updatePageRegionCssClass,
  updatePageRegionWidgetField,
  updatePageRegionWidgetProperty,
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

  it("moves widgets across unlocked regions with unique target names (#9370)", () => {
    const base: PageRegionWire[] = [
      ...regions(),
      {
        name: "Sidebar",
        type: "PAGE",
        editable: true,
        widgets: [{ id: "w5", name: "Hero", type: "hero", editable: true }],
      },
    ];
    // Append: Hero leaves Main and lands after Sidebar's Hero (name uniquified).
    const appended = movePageRegionWidgetToRegion(base, "Main", 0, "Sidebar");
    expect(appended.find((r) => r.name === "Main")?.widgets.map((w) => w.name)).toEqual([
      "Text",
      "Promo",
    ]);
    expect(
      appended.find((r) => r.name === "Sidebar")?.widgets.map((w) => w.name),
    ).toEqual(["Hero", "Hero 2"]);
    // Moved widget keeps its server id (it is the same instance).
    expect(appended.find((r) => r.name === "Sidebar")?.widgets[1]?.id).toBe("w2");
    // Explicit insert index 0 puts it first (name still uniquified).
    const inserted = movePageRegionWidgetToRegion(base, "Main", 1, "Sidebar", 0);
    expect(
      inserted.find((r) => r.name === "Sidebar")?.widgets.map((w) => w.name),
    ).toEqual(["Text", "Hero"]);
    // Same-region moves delegate to reorder semantics.
    expect(
      movePageRegionWidgetToRegion(base, "Main", 0, "Main", 1)[1]!.widgets.map(
        (w) => w.name,
      ),
    ).toEqual(["Text", "Hero", "Promo"]);
    // Originals untouched; locked region shares identity.
    expect(base[1]!.widgets.map((w) => w.name)).toEqual(["Hero", "Text", "Promo"]);
    expect(appended[0]).toBe(base[0]);
    expect(pageRegionsDirty(base, appended)).toBe(true);
  });

  it("refuses cross-region moves for locked source/target/widget and bad indices (#9370)", () => {
    const base: PageRegionWire[] = [
      ...regions(),
      { name: "Sidebar", type: "PAGE", editable: true, widgets: [] },
    ];
    // Locked target region (Header) and unknown regions.
    expect(movePageRegionWidgetToRegion(base, "Main", 0, "Header")).toBe(base);
    expect(movePageRegionWidgetToRegion(base, "Main", 0, "Missing")).toBe(base);
    expect(movePageRegionWidgetToRegion(base, "Missing", 0, "Sidebar")).toBe(base);
    // Locked source region and locked widget (Promo, editable=false).
    expect(movePageRegionWidgetToRegion(base, "Header", 0, "Sidebar")).toBe(base);
    expect(movePageRegionWidgetToRegion(base, "Main", 2, "Sidebar")).toBe(base);
    // Out-of-range / non-integer indices fail closed by reference.
    expect(movePageRegionWidgetToRegion(base, "Main", 9, "Sidebar")).toBe(base);
    expect(movePageRegionWidgetToRegion(base, "Main", 0, "Sidebar", 1)).toBe(base);
    expect(movePageRegionWidgetToRegion(base, "Main", 0, "Sidebar", -1)).toBe(base);
    expect(movePageRegionWidgetToRegion(base, "Main", 0.5, "Sidebar")).toBe(base);
    expect(movePageRegionWidgetToRegion(base, "Main", 0, "Sidebar", 0.5)).toBe(base);
  });

  it("duplicates a widget after its source with a fresh instance identity (#9370)", () => {
    const base = regions();
    base[1]!.widgets[0] = {
      ...base[1]!.widgets[0]!,
      asset: { id: "a1", fields: [{ name: "title", value: "Hi" }] },
    };
    const duplicated = duplicatePageRegionWidget(base, "Main", 0);
    const widgets = duplicated[1]!.widgets;
    expect(widgets.map((w) => w.name)).toEqual(["Hero", "Hero 2", "Text", "Promo"]);
    // Copy carries no server id (server creates it on save) and stays editable.
    expect(widgets[1]).not.toHaveProperty("id");
    // ...but carries the source identity so the server clones its
    // persisted configuration onto the new instance (#9370).
    expect(widgets[1]?.duplicateOfId).toBe("w2");
    expect(widgets[1]?.editable).toBe(true);
    expect(widgets[1]?.type).toBe("hero");
    // Asset wire is deep-cloned, not shared with the source widget.
    expect(widgets[1]?.asset).toEqual(widgets[0]?.asset);
    expect(widgets[1]?.asset).not.toBe(widgets[0]?.asset);
    // Duplicating again uniquifies further; dirty snapshot sees the copy.
    const twice = duplicatePageRegionWidget(duplicated, "Main", 0);
    expect(twice[1]!.widgets.map((w) => w.name)).toEqual([
      "Hero",
      "Hero 3",
      "Hero 2",
      "Text",
      "Promo",
    ]);
    expect(pageRegionsDirty(base, duplicated)).toBe(true);
    // Original untouched.
    expect(base[1]!.widgets.map((w) => w.name)).toEqual(["Hero", "Text", "Promo"]);
  });

  it("allocates duplicate names page-wide, case-insensitively (#9370)", () => {
    const base: PageRegionWire[] = [
      ...regions(),
      {
        name: "Sidebar",
        type: "PAGE",
        editable: true,
        widgets: [{ id: "w5", name: "hero 2", type: "hero", editable: true }],
      },
    ];
    // Sidebar already owns "hero 2" (different case): duplicating Main's
    // Hero must skip to "Hero 3" because server asset lookup is
    // page-wide and case-insensitive.
    const duplicated = duplicatePageRegionWidget(base, "Main", 0);
    expect(duplicated[1]!.widgets[1]?.name).toBe("Hero 3");
    expect(duplicated[1]!.widgets[1]?.duplicateOfId).toBe("w2");
  });

  it("refuses duplicate in locked regions and for locked widgets (#9370)", () => {
    const base = regions();
    expect(duplicatePageRegionWidget(base, "Header", 0)).toBe(base);
    expect(duplicatePageRegionWidget(base, "Main", 2)).toBe(base);
    expect(duplicatePageRegionWidget(base, "Missing", 0)).toBe(base);
    expect(duplicatePageRegionWidget(base, "Main", 9)).toBe(base);
  });

  it("copy snapshots a deep clone that later source edits cannot mutate (#9573)", () => {
    const base = regions();
    base[1]!.widgets[0] = {
      ...base[1]!.widgets[0]!,
      description: "Hero blurb",
      properties: [{ name: "level", valueJson: "2" }],
      cssProperties: [{ name: "class", valueJson: '"hero"' }],
      asset: { id: "a1", fields: [{ name: "title", value: "Hi" }] },
    };
    const clipboard = copyPageRegionWidgetToClipboard(base, "Main", 0);
    expect(clipboard?.sourceRegionName).toBe("Main");
    // Mutating the source afterwards (rows, asset fields) must not leak
    // into the snapshot taken at copy time.
    base[1]!.widgets[0]!.properties![0]!.valueJson = "99";
    (base[1]!.widgets[0]!.asset as { fields: { value: string }[] }).fields[0]!.value =
      "Changed";
    expect(clipboard?.widget.properties).toEqual([
      { name: "level", valueJson: "2" },
    ]);
    expect(clipboard?.widget.cssProperties).toEqual([
      { name: "class", valueJson: '"hero"' },
    ]);
    expect(clipboard?.widget.asset).toEqual({
      id: "a1",
      fields: [{ name: "title", value: "Hi" }],
    });
    expect(clipboard?.widget.asset).not.toBe(base[1]!.widgets[0]!.asset);
    expect(clipboard?.widget).not.toBe(base[1]!.widgets[0]);
  });

  it("copy captures explicit empty configuration so post-copy source edits cannot leak into a paste (#9573 codex)", () => {
    const base = regions();
    // Hero as persisted: no properties/cssProperties/description keys.
    const clipboard = copyPageRegionWidgetToClipboard(base, "Main", 0)!;
    expect(clipboard.widget.properties).toEqual([]);
    expect(clipboard.widget.cssProperties).toEqual([]);
    expect(clipboard.widget.description).toBe("");

    // The author then edits the source widget (inspector-style row add
    // + description) before pasting: the paste must still carry the
    // copy-time snapshot explicitly, not the edited configuration the
    // server would clone via duplicateOfId.
    let edited = addPageRegionWidgetProperty(base, "Main", 0, "properties");
    edited = updatePageRegionWidgetField(
      edited,
      "Main",
      0,
      "description",
      "Edited after copy",
    );
    expect(edited[1]!.widgets[0]!.properties).toHaveLength(1);
    const pasted = pastePageRegionWidget(edited, clipboard, "Main");
    const copy = pasted[1]!.widgets[pasted[1]!.widgets.length - 1]!;
    expect(copy.name).toBe("Hero 2");
    expect(copy.properties).toEqual([]);
    expect(copy.cssProperties).toEqual([]);
    expect(copy.description).toBe("");
    expect(copy.duplicateOfId).toBe("w2");
  });

  it("copy refuses locked regions, locked widgets, and unknown targets (#9573)", () => {
    const base = regions();
    expect(copyPageRegionWidgetToClipboard(base, "Header", 0)).toBeNull();
    expect(copyPageRegionWidgetToClipboard(base, "Main", 2)).toBeNull();
    expect(copyPageRegionWidgetToClipboard(base, "Missing", 0)).toBeNull();
    expect(copyPageRegionWidgetToClipboard(base, "Main", 9)).toBeNull();
    expect(copyPageRegionWidgetToClipboard(base, "Main", -1)).toBeNull();
  });

  it("pastes into the same region with fresh identity and preserved configuration (#9573)", () => {
    const base = regions();
    base[1]!.widgets[0] = {
      ...base[1]!.widgets[0]!,
      description: "Hero blurb",
      properties: [{ name: "level", valueJson: "2" }],
      cssProperties: [{ name: "class", valueJson: '"hero"' }],
      asset: { id: "a1" },
    };
    const clipboard = copyPageRegionWidgetToClipboard(base, "Main", 0)!;
    const pasted = pastePageRegionWidget(base, clipboard, "Main");
    const widgets = pasted[1]!.widgets;
    expect(widgets.map((w) => w.name)).toEqual([
      "Hero",
      "Text",
      "Promo",
      "Hero 2",
    ]);
    const copy = widgets[3]!;
    // Fresh widget identity: no server id (server creates it on save),
    // duplicateOfId carries the source for config cloning (#9370/#9573).
    expect(copy).not.toHaveProperty("id");
    expect(copy.duplicateOfId).toBe("w2");
    expect(copy.editable).toBe(true);
    expect(copy.type).toBe("hero");
    expect(copy.description).toBe("Hero blurb");
    expect(copy.properties).toEqual([{ name: "level", valueJson: "2" }]);
    expect(copy.properties).not.toBe(clipboard.widget.properties);
    expect(copy.cssProperties).toEqual([{ name: "class", valueJson: '"hero"' }]);
    expect(copy.asset).toEqual({ id: "a1" });
    expect(copy.asset).not.toBe(clipboard.widget.asset);
    // Source regions untouched.
    expect(base[1]!.widgets.map((w) => w.name)).toEqual([
      "Hero",
      "Text",
      "Promo",
    ]);
  });

  it("pastes across unlocked regions and repeated pastes never collide (#9573)", () => {
    const base: PageRegionWire[] = [
      ...regions(),
      {
        name: "Sidebar",
        type: "PAGE",
        editable: true,
        widgets: [{ id: "w5", name: "Side", type: "side", editable: true }],
      },
    ];
    const clipboard = copyPageRegionWidgetToClipboard(base, "Main", 0)!;
    const once = pastePageRegionWidget(base, clipboard, "Sidebar");
    expect(once[2]!.widgets.map((w) => w.name)).toEqual(["Side", "Hero 2"]);
    expect(once[2]!.widgets[1]?.duplicateOfId).toBe("w2");
    const twice = pastePageRegionWidget(once, clipboard, "Sidebar");
    expect(twice[2]!.widgets.map((w) => w.name)).toEqual([
      "Side",
      "Hero 2",
      "Hero 3",
    ]);
    // Explicit insert index lands where asked.
    const inserted = pastePageRegionWidget(base, clipboard, "Sidebar", 0);
    expect(inserted[2]!.widgets.map((w) => w.name)).toEqual([
      "Hero 2",
      "Side",
    ]);
    // Out-of-range insert indices clamp instead of throwing.
    const clamped = pastePageRegionWidget(base, clipboard, "Sidebar", 99);
    expect(clamped[2]!.widgets.map((w) => w.name)).toEqual(["Side", "Hero 2"]);
    expect(pastePageRegionWidget(base, clipboard, "Sidebar", 0.5)).toBe(base);
  });

  it("blocks paste on locked regions but falls back to the source for unknown targets (#9573)", () => {
    const base = regions();
    const clipboard = copyPageRegionWidgetToClipboard(base, "Main", 0)!;
    // Explicit locked target: refused by reference, resolution null —
    // no silent fallback into another region.
    expect(resolvePageWidgetPasteRegionName(base, clipboard, "Header")).toBeNull();
    expect(pastePageRegionWidget(base, clipboard, "Header")).toBe(base);
    // Unknown target falls back to the (unlocked) source region.
    expect(resolvePageWidgetPasteRegionName(base, clipboard, "Missing")).toBe(
      "Main",
    );
    const fallback = pastePageRegionWidget(base, clipboard, "Missing");
    expect(fallback[1]!.widgets.map((w) => w.name)).toContain("Hero 2");
    // No requested target also resolves to the source region.
    expect(resolvePageWidgetPasteRegionName(base, clipboard)).toBe("Main");
    expect(resolvePageWidgetPasteRegionName(base, clipboard, null)).toBe("Main");
    // Null clipboard never resolves or pastes.
    expect(resolvePageWidgetPasteRegionName(base, null, "Main")).toBeNull();
    expect(pastePageRegionWidget(base, null, "Main")).toBe(base);
    expect(pastePageRegionWidget(base, undefined, "Main")).toBe(base);
    // Source region locked after copy: no fallback anywhere.
    const lockedSource: PageRegionWire[] = [
      base[0]!,
      { ...base[1]!, editable: false },
    ];
    expect(resolvePageWidgetPasteRegionName(lockedSource, clipboard)).toBeNull();
    expect(pastePageRegionWidget(lockedSource, clipboard)).toBe(lockedSource);
  });

  it("paste joins the bounded layout history: undo reverts, redo reapplies (#9573)", () => {
    const base = regions();
    const clipboard = copyPageRegionWidgetToClipboard(base, "Main", 0)!;
    const pasted = pastePageRegionWidget(base, clipboard, "Main");
    let history = createPageLayoutHistory(base);
    history = pushPageLayoutHistory(history, pasted);
    expect(pageRegionsEqual(history.present, pasted)).toBe(true);
    const undone = undoOverrideHistory(history);
    expect(pageRegionsEqual(undone.present, base)).toBe(true);
    const redone = redoOverrideHistory(undone);
    expect(pageRegionsEqual(redone.present, pasted)).toBe(true);
    expect(redone.present[1]!.widgets.map((w) => w.name)).toEqual([
      "Hero",
      "Text",
      "Promo",
      "Hero 2",
    ]);
  });

  it("classifies only unmodified Ctrl/Cmd+C and Ctrl/Cmd+V outside editable targets (#9573)", () => {
    const plainTarget = { tagName: "BUTTON" };
    expect(pageWidgetShortcutAction({ key: "c", ctrlKey: true }, plainTarget)).toBe(
      "copy",
    );
    expect(pageWidgetShortcutAction({ key: "V", metaKey: true }, plainTarget)).toBe(
      "paste",
    );
    // Shift-modified and Alt chords are browser/OS chords — never hijack.
    expect(
      pageWidgetShortcutAction({ key: "C", ctrlKey: true, shiftKey: true }, plainTarget),
    ).toBeNull();
    expect(
      pageWidgetShortcutAction({ key: "v", ctrlKey: true, shiftKey: true }, plainTarget),
    ).toBeNull();
    expect(
      pageWidgetShortcutAction({ key: "c", ctrlKey: true, altKey: true }, plainTarget),
    ).toBeNull();
    // No modifier, other keys, and undo/redo chords stay untouched here.
    expect(pageWidgetShortcutAction({ key: "c" }, plainTarget)).toBeNull();
    expect(pageWidgetShortcutAction({ key: "z", ctrlKey: true }, plainTarget)).toBeNull();
    expect(pageWidgetShortcutAction({ key: "d", ctrlKey: true }, plainTarget)).toBeNull();
    // Inside text-entry surfaces the native copy/paste must win.
    for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) {
      expect(
        pageWidgetShortcutAction({ key: "c", ctrlKey: true }, { tagName }),
      ).toBeNull();
    }
    expect(
      pageWidgetShortcutAction(
        { key: "v", ctrlKey: true },
        { tagName: "SPAN", isContentEditable: true },
      ),
    ).toBeNull();
    expect(
      pageWidgetShortcutAction(
        { key: "v", ctrlKey: true },
        {
          tagName: "SPAN",
          closest: (selector: string) =>
            selector.includes("contenteditable") ? {} : null,
        },
      ),
    ).toBeNull();
    expect(isPageWidgetShortcutEditableTarget(null)).toBe(false);
    expect(isPageWidgetShortcutEditableTarget(undefined)).toBe(false);
    expect(
      isPageWidgetShortcutEditableTarget({
        tagName: "SPAN",
        closest: () => {
          throw new Error("detached");
        },
      }),
    ).toBe(false);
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

  it("keeps fresh inspector fields for baseline-untouched widgets on merge (#9488 codex)", () => {
    const baseline = regions();
    baseline[1]!.widgets[0] = {
      ...baseline[1]!.widgets[0]!,
      description: "Old banner",
      properties: [{ name: "variant", valueJson: '"narrow"' }],
    };
    baseline[1]!.cssClass = "old-class";
    // Working copy == baseline for Hero (author only reordered widgets),
    // while the fresh server copy gained newer inspector values.
    const Tan = (name: string) =>
      baseline[1]!.widgets.find((w) => w.name === name)!;
    const working = regions();
    working[1]!.widgets[0] = { ...Tan("Hero") };
    working[1]!.widgets[1] = { ...Tan("Text") };
    working[1]!.widgets[2] = { ...Tan("Promo") };
    working[1]!.cssClass = "old-class";
    const reordered = movePageRegionWidget(working, "Main", 1, "up");

    const fresh = regions();
    fresh[1]!.widgets[0] = {
      id: "w2",
      name: "HeroFresh",
      type: "hero",
      description: "New banner",
      editable: true,
      properties: [{ name: "variant", valueJson: '"wide"' }],
    };
    fresh[1]!.cssClass = "new-class";

    const merged = mergeWorkingPageRegions(fresh, reordered, baseline);
    const hero = merged[1]!.widgets.find((w) => w.id === "w2")!;
    // Untouched in working copy: fresh name/description/properties win.
    expect(hero).toMatchObject({
      name: "HeroFresh",
      description: "New banner",
      properties: [{ name: "variant", valueJson: '"wide"' }],
    });
    expect(merged[1]?.cssClass).toBe("new-class");
    // The reorder still applied.
    expect(merged[1]!.widgets.map((w) => w.name)).toEqual([
      "Text",
      "HeroFresh",
      "Promo",
    ]);

    // Author-edited fields keep working values over fresh ones.
    const editedWorking = JSON.parse(JSON.stringify(reordered)) as PageRegionWire[];
    editedWorking[1]!.widgets[1]!.description = "My edit";
    editedWorking[1]!.cssClass = "my-class";
    const mergedEdited = mergeWorkingPageRegions(fresh, editedWorking, baseline);
    const editedHero = mergedEdited[1]!.widgets.find((w) => w.id === "w2")!;
    expect(editedHero.description).toBe("My edit");
    expect(editedHero.name).toBe("Hero");
    expect(mergedEdited[1]?.cssClass).toBe("my-class");
  });

  it("splices fresh assets for cross-region moved widgets by id (#9370)", () => {
    const base: PageRegionWire[] = [
      ...regions(),
      {
        name: "Sidebar",
        type: "PAGE",
        editable: true,
        widgets: [{ id: "w5", name: "Side", type: "side", editable: true }],
      },
    ];
    // Author moves Hero Main -> Sidebar in the working copy (stale asset).
    const working = movePageRegionWidgetToRegion(base, "Main", 0, "Sidebar");
    const staleHero = working
      .find((r) => r.name === "Sidebar")!
      .widgets.find((w) => w.id === "w2")!;
    staleHero.asset = { id: "stale-asset" };
    // Meanwhile the server copy of Hero (still in Main) gained new content.
    const fresh = JSON.parse(JSON.stringify(base)) as PageRegionWire[];
    fresh.find((r) => r.name === "Main")!.widgets[0]!.asset = {
      id: "fresh-asset",
      fields: [{ name: "title", value: "New" }],
    };
    fresh.find((r) => r.name === "Main")!.widgets[0]!.scope = "local";

    const merged = mergeWorkingPageRegions(fresh, working);
    const hero = merged
      .find((r) => r.name === "Sidebar")!
      .widgets.find((w) => w.name === "Hero")!;
    expect(hero.asset).toEqual({
      id: "fresh-asset",
      fields: [{ name: "title", value: "New" }],
    });
    expect(hero.scope).toBe("local");
  });

  it("never splices a removed namesake's asset onto an id-less duplicate (#9370)", () => {
    const base = regions();
    // Server-fresh Main still holds Hero 2 (id w9) with its own asset;
    // the author's working copy removed it, then duplicated Hero —
    // the copy landed on the removed widget's name with the source asset.
    const fresh = regions();
    fresh[1]!.widgets.push({
      id: "w9",
      name: "Hero 2",
      type: "hero",
      editable: true,
      asset: { id: "removed-asset" },
    });
    const working = duplicatePageRegionWidget(base, "Main", 0);
    working[1]!.widgets[1]!.asset = { id: "source-asset" };
    expect(working[1]!.widgets[1]?.name).toBe("Hero 2");

    const merged = mergeWorkingPageRegions(fresh, working);
    const copy = merged[1]!.widgets.find((w) => w.duplicateOfId === "w2")!;
    // Renamed clear of the persisted namesake; source asset retained.
    expect(copy.name).toBe("Hero 3");
    expect(copy.asset).toEqual({ id: "source-asset" });
    expect(copy.duplicateOfId).toBe("w2");
  });

  it("allocates merged duplicate names against working names too (#9370)", () => {
    const baseWithHero2: PageRegionWire[] = [
      ...regions(),
    ];
    baseWithHero2[1]!.widgets.push({
      id: "w9",
      name: "Hero 2",
      type: "hero",
      editable: true,
      asset: { id: "removed-asset" },
    });
    const fresh = JSON.parse(JSON.stringify(baseWithHero2)) as PageRegionWire[];
    // Author removes persisted Hero 2, then duplicates Hero twice.
    let working = removePageRegionWidget(baseWithHero2, "Main", 3);
    working = duplicatePageRegionWidget(working, "Main", 0);
    working = duplicatePageRegionWidget(working, "Main", 0);
    expect(
      working[1]!.widgets.filter((w) => w.duplicateOfId === "w2").map((w) => w.name),
    ).toEqual(["Hero 3", "Hero 2"]);

    const merged = mergeWorkingPageRegions(fresh, working);
    const names = merged[1]!.widgets.map((w) => w.name);
    expect(new Set(names).size).toBe(names.length);
    // The copy that landed on the removed namesake's name is renamed
    // clear of both persisted and working names (not onto Hero 3).
    const renamed = merged[1]!.widgets.filter((w) => w.duplicateOfId === "w2");
    expect(renamed.map((w) => w.name).sort()).toEqual(["Hero 3", "Hero 4"]);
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

  it("edits widget name/description and region cssClass in unlocked regions only (#9488)", () => {
    const base = regions();
    const renamed = updatePageRegionWidgetField(base, "Main", 0, "name", "HeroMain");
    expect(renamed[1]!.widgets[0]).toMatchObject({ name: "HeroMain", id: "w2" });
    const described = updatePageRegionWidgetField(renamed, "Main", 0, "description", "Lead banner");
    expect(described[1]!.widgets[0]?.description).toBe("Lead banner");
    // Immutable: inputs untouched, locked region shares identity.
    expect(described[0]).toBe(base[0]);
    expect(base[1]!.widgets[0]).toMatchObject({ name: "Hero" });
    expect(base[1]!.widgets[0]).not.toHaveProperty("description");
    // Inspector edits are override state: dirty + history snapshots see them.
    expect(pageRegionsDirty(base, described)).toBe(true);

    const classed = updatePageRegionCssClass(base, "Main", "landing");
    expect(classed[1]?.cssClass).toBe("landing");
    expect(pageRegionsDirty(base, classed)).toBe(true);
    expect(base[1]).not.toHaveProperty("cssClass");

    // Locked region, locked widget, unknown region, bad index: same reference.
    expect(updatePageRegionWidgetField(base, "Header", 0, "name", "X")).toBe(base);
    expect(updatePageRegionWidgetField(base, "Main", 2, "name", "X")).toBe(base);
    expect(updatePageRegionWidgetField(base, "Missing", 0, "name", "X")).toBe(base);
    expect(updatePageRegionWidgetField(base, "Main", 9, "name", "X")).toBe(base);
    expect(updatePageRegionCssClass(base, "Header", "landing")).toBe(base);
    expect(updatePageRegionCssClass(base, "Missing", "landing")).toBe(base);
  });

  it("adds, updates, and removes widget property rows in unlocked regions only (#9488)", () => {
    const base = regions();
    const added = addPageRegionWidgetProperty(base, "Main", 0, "properties");
    expect(added[1]!.widgets[0]?.properties).toEqual([{ name: "", valueJson: '""' }]);
    const named = updatePageRegionWidgetProperty(added, "Main", 0, "properties", 0, {
      name: "variant",
    });
    const valued = updatePageRegionWidgetProperty(named, "Main", 0, "properties", 0, {
      valueJson: '"wide"',
    });
    expect(valued[1]!.widgets[0]?.properties).toEqual([
      { name: "variant", valueJson: '"wide"' },
    ]);
    const cssAdded = addPageRegionWidgetProperty(valued, "Main", 0, "cssProperties");
    const cssNamed = updatePageRegionWidgetProperty(
      cssAdded,
      "Main",
      0,
      "cssProperties",
      0,
      { name: "class", valueJson: '"hero"' },
    );
    expect(cssNamed[1]!.widgets[0]?.cssProperties).toEqual([
      { name: "class", valueJson: '"hero"' },
    ]);
    const removed = removePageRegionWidgetProperty(cssNamed, "Main", 0, "properties", 0);
    expect(removed[1]!.widgets[0]?.properties).toEqual([]);
    expect(pageRegionsDirty(base, removed)).toBe(true);
    // Original untouched.
    expect(base[1]!.widgets[0]).not.toHaveProperty("properties");

    // Locked region/widget, unknown region, bad indices: same reference.
    expect(addPageRegionWidgetProperty(base, "Header", 0, "properties")).toBe(base);
    expect(addPageRegionWidgetProperty(base, "Main", 2, "properties")).toBe(base);
    expect(updatePageRegionWidgetProperty(base, "Main", 0, "properties", 0, { name: "x" })).toBe(base);
    expect(removePageRegionWidgetProperty(base, "Main", 0, "cssProperties", 3)).toBe(base);
    expect(removePageRegionWidgetProperty(base, "Missing", 0, "properties", 0)).toBe(base);
  });

  it("validates inspector edits like the template drawer (#9488)", () => {
    const base = regions();
    expect(pageWidgetInspectorIssues(base, "Main", 0)).toEqual([]);
    // Locked/unknown targets have no inspector and no issues.
    expect(pageWidgetInspectorIssues(base, "Header", 0)).toEqual([]);
    expect(pageWidgetInspectorIssues(base, "Main", 2)).toEqual([]);
    expect(pageWidgetInspectorIssues(base, "Missing", 0)).toEqual([]);

    const blankName = updatePageRegionWidgetField(base, "Main", 0, "name", "  ");
    expect(pageWidgetInspectorIssues(blankName, "Main", 0)).toContainEqual({
      code: "widget-name-required",
      args: [],
    });
    // Duplicate is page-wide and case-insensitive (Sidebar hero vs Main Hero).
    const withSidebar: PageRegionWire[] = [
      ...base,
      {
        name: "Sidebar",
        editable: true,
        widgets: [{ id: "w5", name: "HERO", type: "hero", editable: true }],
      },
    ];
    expect(pageWidgetInspectorIssues(withSidebar, "Main", 0)).toContainEqual({
      code: "widget-name-duplicate",
      args: ["Hero"],
    });

    let edited = addPageRegionWidgetProperty(base, "Main", 0, "properties");
    expect(pageWidgetInspectorIssues(edited, "Main", 0)).toContainEqual({
      code: "property-name-required",
      args: [],
    });
    edited = updatePageRegionWidgetProperty(edited, "Main", 0, "properties", 0, {
      name: "variant",
      valueJson: "{not-json",
    });
    expect(pageWidgetInspectorIssues(edited, "Main", 0)).toContainEqual({
      code: "property-value-invalid-json",
      args: ["variant"],
    });
    expect(pageWidgetsHavePropertyIssues(edited)).toBe(true);
    edited = addPageRegionWidgetProperty(edited, "Main", 0, "properties");
    edited = updatePageRegionWidgetProperty(edited, "Main", 0, "properties", 1, {
      name: "variant",
      valueJson: "1",
    });
    expect(pageWidgetInspectorIssues(edited, "Main", 0)).toContainEqual({
      code: "property-duplicate",
      args: ["variant"],
    });
    edited = updatePageRegionWidgetProperty(edited, "Main", 0, "properties", 0, {
      valueJson: '"wide"',
    });
    edited = updatePageRegionWidgetProperty(edited, "Main", 0, "properties", 1, {
      name: "count",
    });
    expect(pageWidgetInspectorIssues(edited, "Main", 0)).toEqual([]);
    expect(pageWidgetsHavePropertyIssues(edited)).toBe(false);
    // Clean server-shaped rows and locked-region rows never trip the gate.
    expect(pageWidgetsHavePropertyIssues(base)).toBe(false);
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
    const withClass = regions();
    withClass[1]!.cssClass = "landing";
    expect(pageRegionsForStylePreview(withClass)[1]?.cssClass).toBe("landing");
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
  // Server drop criteria fixtures (#9844): one widget accepting images,
  // one accepting rich text only.
  const imageCriteria = [
    { widgetId: "w2", widgetName: "Hero", supportedCtypes: ["percImageAsset"] },
  ];
  const textOnlyCriteria = [
    { widgetId: "w3", widgetName: "Text", supportedCtypes: ["percRichTextAsset"] },
  ];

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
    const result = placeSharedAssetWidget(
      before,
      "Main",
      imagePayload,
      [textOption, imageOption],
      imageCriteria,
    );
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
    expect(
      placeSharedAssetWidget(before, "Header", imagePayload, [imageOption], imageCriteria),
    ).toEqual({ regions: before, placed: false, reason: "locked-region" });
    expect(
      placeSharedAssetWidget(before, "Main", imagePayload, [textOption], imageCriteria),
    ).toEqual({ regions: before, placed: false, reason: "no-compatible-widget" });
    expect(
      placeSharedAssetWidget(before, "Nope", imagePayload, [imageOption], imageCriteria)
        .placed,
    ).toBe(false);
  });

  it("authorizes by server drop criteria: any supporting widget allows, none refuses (#9844)", () => {
    expect(assetDropCriteriaVerdict(imagePayload, imageCriteria)).toEqual({
      allowed: true,
    });
    // Case-insensitive exact content-type match across entries.
    expect(
      assetDropCriteriaVerdict(imagePayload, [
        { widgetId: "w9", supportedCtypes: ["PERCIMAGEASSET"] },
      ]),
    ).toEqual({ allowed: true });
    // Server-supported token for the asset type also authorizes.
    expect(
      assetDropCriteriaVerdict(imagePayload, [
        { widgetId: "w9", supportedCtypes: ["image"] },
      ]),
    ).toEqual({ allowed: true });
    expect(assetDropCriteriaVerdict(imagePayload, textOnlyCriteria)).toEqual({
      allowed: false,
      reason: "incompatible",
    });
    expect(assetDropCriteriaVerdict(imagePayload, [])).toEqual({
      allowed: false,
      reason: "incompatible",
    });
    expect(assetDropCriteriaVerdict({ ...imagePayload, type: undefined }, imageCriteria)).toEqual({
      allowed: false,
      reason: "incompatible",
    });
  });

  it("fails closed on a missing drop-criteria lookup (#9844)", () => {
    expect(assetDropCriteriaVerdict(imagePayload, null)).toEqual({
      allowed: false,
      reason: "lookup-failed",
    });
    const before = regions();
    // Heuristic-compatible and unlocked, but the lookup never resolved.
    expect(
      placeSharedAssetWidget(before, "Main", imagePayload, [imageOption], null),
    ).toEqual({ regions: before, placed: false, reason: "lookup-failed" });
  });

  it("blocks a heuristic match the server criteria refuse (#9844)", () => {
    const before = regions();
    // The catalog has an image widget, but no page widget accepts images.
    expect(
      placeSharedAssetWidget(before, "Main", imagePayload, [imageOption], textOnlyCriteria),
    ).toEqual({ regions: before, placed: false, reason: "incompatible" });
    // Server authorizes the type but the catalog has no compatible
    // definition to create — still refused, with the catalog reason.
    expect(
      placeSharedAssetWidget(before, "Main", imagePayload, [textOption], imageCriteria),
    ).toEqual({ regions: before, placed: false, reason: "no-compatible-widget" });
  });

  it("uniquifies names when placing the same shared asset twice", () => {
    const once = placeSharedAssetWidget(regions(), "Main", imagePayload, [imageOption], imageCriteria);
    const twice = placeSharedAssetWidget(
      once.regions,
      "Main",
      imagePayload,
      [imageOption],
      imageCriteria,
    );
    const names =
      twice.regions
        .find((row) => row.name === "Main")
        ?.widgets.map((widget) => widget.name) ?? [];
    expect(names).toContain("hero.jpg");
    expect(names).toContain("hero.jpg 2");
  });
});

describe("page region column spans (#9711)", () => {
  function withSpan(cssClass: string | undefined): PageRegionWire[] {
    const base = regions();
    base[1]!.cssClass = cssClass;
    return base;
  }

  it("parses the cssClass hspan token and reports token-less/invalid as full width", () => {
    expect(pageRegionColumnSpan(withSpan("landing hspan_4 hero")[1]!)).toBe(4);
    expect(pageRegionColumnSpan(withSpan("hspan_12")[1]!)).toBe(12);
    expect(pageRegionColumnSpan(withSpan("landing hero")[1]!)).toBeNull();
    expect(pageRegionColumnSpan(withSpan(undefined)[1]!)).toBeNull();
    expect(pageRegionColumnSpan(withSpan("")[1]!)).toBeNull();
    // Legacy out-of-range first tokens report full width (template parity).
    expect(pageRegionColumnSpan(withSpan("hspan_0 hero")[1]!)).toBeNull();
    expect(pageRegionColumnSpan(withSpan("hspan_16 hero")[1]!)).toBeNull();
    expect(pageRegionColumnSpan(withSpan("hspan_0 hspan_6")[1]!)).toBeNull();
    // A span-looking substring of a custom class is not a span token.
    expect(pageRegionColumnSpan(withSpan("x-hspan_6 hero")[1]!)).toBeNull();
  });

  it("replaces or appends the span token preserving every custom class", () => {
    expect(withPageRegionColumnSpan("landing hspan_4 hero", 8)).toBe(
      "landing hspan_8 hero",
    );
    expect(withPageRegionColumnSpan("landing", 6)).toBe("landing hspan_6");
    expect(withPageRegionColumnSpan("", 6)).toBe("hspan_6");
    // Append trims only the trailing edge (template-helper parity).
    expect(withPageRegionColumnSpan("  landing  ", 6)).toBe("  landing hspan_6");
    // Only the first span token is rewritten; later tokens ride along.
    expect(withPageRegionColumnSpan("hspan_4 hspan_8", 2)).toBe("hspan_2 hspan_8");
    // Bounds clamp to the shared 1-12 range.
    expect(withPageRegionColumnSpan("landing", 99)).toBe("landing hspan_12");
    expect(withPageRegionColumnSpan("landing", 0)).toBe("landing hspan_1");
    expect(withPageRegionColumnSpan("landing", 2.6)).toBe("landing hspan_3");
  });

  it("removing the span (full width) preserves custom classes and drops every token", () => {
    expect(withoutPageRegionColumnSpan("landing hspan_4 hero")).toBe("landing hero");
    expect(withoutPageRegionColumnSpan("hspan_4")).toBe("");
    expect(withoutPageRegionColumnSpan("hspan_4 x hspan_16 y")).toBe("x y");
    expect(withoutPageRegionColumnSpan("x-hspan_4 hero")).toBe("x-hspan_4 hero");
    expect(withoutPageRegionColumnSpan("")).toBe("");
  });

  it("updates unlocked regions only, no-ops unchanged spans, and joins undo/redo + dirty state", () => {
    const base = withSpan("landing hspan_4 hero");
    const spanned = updatePageRegionColumnSpan(base, "Main", 8);
    expect(spanned[1]?.cssClass).toBe("landing hspan_8 hero");
    expect(base[1]?.cssClass).toBe("landing hspan_4 hero");
    expect(spanned[0]).toBe(base[0]);
    expect(pageRegionsDirty(base, spanned)).toBe(true);

    const full = updatePageRegionColumnSpan(spanned, "Main", null);
    expect(full[1]?.cssClass).toBe("landing hero");

    // Locked, unknown, and unchanged updates return the same reference.
    expect(updatePageRegionColumnSpan(base, "Header", 8)).toBe(base);
    expect(updatePageRegionColumnSpan(base, "Missing", 8)).toBe(base);
    expect(updatePageRegionColumnSpan(base, "Main", 4)).toBe(base);
    expect(updatePageRegionColumnSpan(full, "Main", null)).toBe(full);

    // Span edits are ordinary Layout-history steps: undo/redo round-trips.
    let history = createPageLayoutHistory(base);
    history = pushPageLayoutHistory(history, spanned);
    const undone = undoOverrideHistory(history);
    expect(undone.present).toBe(base);
    const redone = redoOverrideHistory(undone);
    expect(redone.present).toBe(spanned);
  });

  it("keyboard resize clamps at 1-12, token-less grows are no-ops, and legacy tokens shrink to valid spans", () => {
    const six = withSpan("landing hspan_6");
    expect(resizePageRegionColumnSpan(six, "Main", 1)[1]?.cssClass).toBe(
      "landing hspan_7",
    );
    expect(resizePageRegionColumnSpan(six, "Main", -1)[1]?.cssClass).toBe(
      "landing hspan_5",
    );

    const atMax = withSpan("hspan_12");
    expect(resizePageRegionColumnSpan(atMax, "Main", 1)).toBe(atMax);
    const atMin = withSpan("hspan_1");
    expect(resizePageRegionColumnSpan(atMin, "Main", -1)).toBe(atMin);

    const tokenless = withSpan("landing");
    expect(resizePageRegionColumnSpan(tokenless, "Main", 1)).toBe(tokenless);
    expect(resizePageRegionColumnSpan(tokenless, "Main", -1)[1]?.cssClass).toBe(
      "landing hspan_11",
    );

    const legacy = withSpan("landing hspan_16 hero");
    expect(resizePageRegionColumnSpan(legacy, "Main", 1)).toBe(legacy);
    expect(resizePageRegionColumnSpan(legacy, "Main", -1)[1]?.cssClass).toBe(
      "landing hspan_11 hero",
    );

    // Locked regions never resize.
    expect(resizePageRegionColumnSpan(six, "Header", 1)).toBe(six);
    expect(resizePageRegionColumnSpan(six, "Missing", 1)).toBe(six);
  });

  it("classifies only bare Alt+[ / Alt+] chords as span resizes", () => {
    expect(pageRegionColumnSpanResizeDelta({ key: "[", altKey: true })).toBe(-1);
    expect(pageRegionColumnSpanResizeDelta({ key: "]", altKey: true })).toBe(1);
    expect(pageRegionColumnSpanResizeDelta({ key: "]" })).toBeNull();
    expect(
      pageRegionColumnSpanResizeDelta({ key: "]", altKey: true, ctrlKey: true }),
    ).toBeNull();
    expect(
      pageRegionColumnSpanResizeDelta({ key: "[", altKey: true, metaKey: true }),
    ).toBeNull();
    expect(pageRegionColumnSpanResizeDelta({ key: "a", altKey: true })).toBeNull();
  });
});
