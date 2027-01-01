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

/**
 * Pure canvas drop-target and drop-plan resolution for the Page Visual
 * Editor (AssemblyHost, #9385 complexity decomposition slice 3).
 *
 * <p>Moves the visual-canvas {@code canvas/drop-target} and
 * {@code canvas/drop} decision logic out of the oversized
 * {@code AssemblyHost} component without changing behavior: a drop on a
 * locked, unknown, or non-region target is ignored; a locked-region drop
 * is refused with the locked hint; shared assets place through
 * {@code placeSharedAssetWidget}; widgets move/reorder/add through the
 * guarded page-region helpers. The caller applies the returned plan
 * (notice + regions) to host state.</p>
 */

import type { LayoutWidgetOption } from "../api/design/types";
import type { PageRegionWire } from "../api/pages/pagesApi";
import {
  type CanvasDragItem,
  type CanvasDropPosition,
  type CanvasTarget,
} from "../visualCanvas";
import { ASSEMBLY_MSG } from "./messages";
import {
  addPageRegionWidget,
  isPageRegionLocked,
  movePageRegionWidgetToRegion,
  placeSharedAssetWidget,
  reorderPageRegionWidget,
} from "./pageLayoutOverrides";

/**
 * Fallback content type used to match a dragged canvas asset to a widget
 * catalog option when the validated canvas drag payload carries no
 * authoritative asset type. The drag payload's own type always wins;
 * this guess (image extensions to {@code percImageAsset}, markup to
 * {@code percRawHtmlAsset}, plain-text-like to
 * {@code percSimpleTextAsset}, anything else to {@code percFileAsset})
 * only applies to type-less payloads.
 */
export function canvasAssetContentType(path: string): string {
  const lower = path.toLowerCase();
  if (/\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/.test(lower)) {
    return "percImageAsset";
  }
  if (/\.(html?|htm)$/.test(lower)) {
    return "percRawHtmlAsset";
  }
  if (/\.(txt|md|csv|json|xml)$/.test(lower)) {
    return "percSimpleTextAsset";
  }
  return "percFileAsset";
}

/** Page region name for a canvas drop target, or null for non-region targets. */
export function canvasDropRegionName(target: CanvasTarget): string | null {
  if (target.kind === "region") return target.regionId;
  if (target.kind === "widget") return target.regionId;
  return null;
}

/** Stable key for the advertised drop target chrome, or null when none. */
export function canvasDropTargetKeyFor(
  target: CanvasTarget | null,
  position: CanvasDropPosition | null,
  index: number | null,
): string | null {
  if (target == null) return null;
  return JSON.stringify({ target, position, index });
}

/**
 * Advertised drop-target key for a {@code canvas/drop-target} message:
 * null for missing/non-region targets, unknown regions, and locked
 * regions (locked or unknown regions never advertise a drop).
 */
export function resolveCanvasDropTargetKey(
  regions: readonly PageRegionWire[],
  target: CanvasTarget | null,
  position: CanvasDropPosition | null,
  index: number | null,
): string | null {
  if (target == null) {
    return null;
  }
  const regionName = canvasDropRegionName(target);
  if (regionName == null) {
    return null;
  }
  const region = regions.find((row) => row.name === regionName);
  if (region == null || isPageRegionLocked(region)) {
    return null;
  }
  return canvasDropTargetKeyFor(target, position, index);
}

/** Status notice carried by an applied drop plan. */
export interface CanvasDropNotice {
  readonly key: string;
  readonly args?: string[];
}

/** Outcome of planning a {@code canvas/drop} message against page regions. */
export type CanvasDropPlan =
  | { readonly action: "ignore" }
  | { readonly action: "refuse"; readonly key: string }
  | {
      readonly action: "apply";
      readonly regions: PageRegionWire[];
      readonly notice?: CanvasDropNotice;
    };

interface RegionLookup {
  readonly regions: readonly PageRegionWire[];
  readonly region: PageRegionWire;
  readonly regionName: string;
}

function resolveTargetWidgetIndex(
  region: PageRegionWire,
  target: CanvasTarget,
): number {
  if (target.kind !== "widget") {
    return -1;
  }
  return region.widgets.findIndex(
    (row) =>
      (row.id ?? "").trim() === target.widgetId ||
      (row.name ?? "").trim() === target.widgetId,
  );
}

function resolveSourceWidgetIndex(
  region: PageRegionWire,
  regionName: string,
  item: Extract<CanvasDragItem, { kind: "widget" }>,
): number {
  if (item.sourceRegionId != null && item.sourceRegionId !== regionName) {
    return -1;
  }
  return region.widgets.findIndex(
    (row) =>
      (item.sourceWidgetId != null &&
        (row.id ?? "").trim() === item.sourceWidgetId) ||
      (item.sourceWidgetId == null &&
        item.name != null &&
        (row.name ?? "").trim() === item.name),
  );
}

/** Target index after a before/after drop that corrects for the source moving. */
function reorderDropIndex(
  targetIndex: number,
  sourceIndex: number,
  position: CanvasDropPosition | null,
): number {
  let toIndex = position === "after" ? targetIndex + 1 : targetIndex;
  if (sourceIndex < targetIndex) {
    toIndex -= 1;
  }
  return toIndex;
}

function planCanvasAssetDrop(
  lookup: RegionLookup,
  item: Extract<CanvasDragItem, { kind: "asset" }>,
  widgetOptions: readonly LayoutWidgetOption[],
): CanvasDropPlan {
  const segments = item.path
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .split("/")
    .filter(Boolean);
  const assetName = (item.name ?? segments[segments.length - 1] ?? "").trim();
  if (!assetName) {
    return { action: "refuse", key: ASSEMBLY_MSG.ASSET_PLACE_FAILED };
  }
  // The sender propagates the drag payload's authoritative asset
  // content type/id; the extension guess is only a fallback for
  // payloads that carry none.
  const authoritativeType = (item.type ?? "").trim();
  const authoritativeAssetId = (item.assetId ?? "").trim();
  const placed = placeSharedAssetWidget(
    lookup.regions,
    lookup.regionName,
    {
      assetPath: item.path,
      name: assetName,
      type: authoritativeType || canvasAssetContentType(item.path),
      ...(authoritativeAssetId ? { assetId: authoritativeAssetId } : {}),
    },
    widgetOptions,
  );
  if (!placed.placed || placed.regions === lookup.regions) {
    return { action: "refuse", key: ASSEMBLY_MSG.ASSET_PLACE_FAILED };
  }
  return {
    action: "apply",
    regions: placed.regions,
    notice: { key: ASSEMBLY_MSG.ASSET_PLACED },
  };
}

function planCrossRegionWidgetMove(
  lookup: RegionLookup,
  target: CanvasTarget,
  item: Extract<CanvasDragItem, { kind: "widget-move" }>,
  position: CanvasDropPosition | null,
): CanvasDropPlan {
  const sourceRegionId = item.sourceRegionId;
  const sourceRegion = lookup.regions.find(
    (row) => row.name === sourceRegionId,
  );
  const sourceWidget = sourceRegion?.widgets[item.sourceWidgetIndex];
  const crossTargetIndex = resolveTargetWidgetIndex(lookup.region, target);
  const next = movePageRegionWidgetToRegion(
    lookup.regions,
    sourceRegionId,
    item.sourceWidgetIndex,
    lookup.regionName,
    crossTargetIndex >= 0
      ? crossTargetIndex + (position === "after" ? 1 : 0)
      : undefined,
  );
  if (next === lookup.regions) {
    return { action: "ignore" };
  }
  return {
    action: "apply",
    regions: next,
    notice: {
      key: ASSEMBLY_MSG.REGION_WIDGET_MOVED_TO_REGION,
      args: [
        sourceWidget?.name?.trim() ||
          sourceWidget?.type?.trim() ||
          "widget",
        lookup.regionName,
      ],
    },
  };
}

function planCanvasWidgetMoveDrop(
  lookup: RegionLookup,
  target: CanvasTarget,
  item: Extract<CanvasDragItem, { kind: "widget-move" }>,
  position: CanvasDropPosition | null,
): CanvasDropPlan {
  // Cross-region canvas moves (#9370): the guarded helper accepts
  // unlocked source/target regions and refuses locked or out-of-range
  // moves unchanged; same-region moves keep the reorder path below.
  if (item.sourceRegionId != null && item.sourceRegionId !== lookup.regionName) {
    return planCrossRegionWidgetMove(lookup, target, item, position);
  }
  if (item.sourceRegionId == null) {
    return { action: "ignore" };
  }
  const moveTargetIndex = resolveTargetWidgetIndex(lookup.region, target);
  if (target.kind === "widget" && moveTargetIndex < 0) {
    return { action: "ignore" };
  }
  const toIndex =
    moveTargetIndex >= 0
      ? reorderDropIndex(moveTargetIndex, item.sourceWidgetIndex, position)
      : lookup.region.widgets.length - 1;
  const next = reorderPageRegionWidget(
    lookup.regions,
    lookup.regionName,
    item.sourceWidgetIndex,
    toIndex,
  );
  if (next === lookup.regions) {
    return { action: "ignore" };
  }
  return { action: "apply", regions: next };
}

function planCanvasWidgetDrop(
  lookup: RegionLookup,
  target: CanvasTarget,
  item: Extract<CanvasDragItem, { kind: "widget" }>,
  position: CanvasDropPosition | null,
): CanvasDropPlan {
  const targetIndex = resolveTargetWidgetIndex(lookup.region, target);
  const sourceWidgetIndex = resolveSourceWidgetIndex(
    lookup.region,
    lookup.regionName,
    item,
  );
  if (targetIndex >= 0 && sourceWidgetIndex >= 0) {
    const toIndex = reorderDropIndex(targetIndex, sourceWidgetIndex, position);
    const next = reorderPageRegionWidget(
      lookup.regions,
      lookup.regionName,
      sourceWidgetIndex,
      toIndex,
    );
    if (next === lookup.regions) {
      return { action: "ignore" };
    }
    return { action: "apply", regions: next };
  }
  const next = addPageRegionWidget(lookup.regions, lookup.regionName, {
    name: item.name ?? item.definitionId,
    type: item.definitionId,
  });
  if (next === lookup.regions) {
    return { action: "ignore" };
  }
  return { action: "apply", regions: next };
}

/**
 * Plan one {@code canvas/drop} against the author's working page regions:
 * region/widget targets resolve to their owning region; locked regions are
 * refused with the locked hint; shared assets place through
 * {@code placeSharedAssetWidget}; widgets move (same- or cross-region) or
 * add through the guarded region helpers. Unsupported or no-op drops
 * return {@code ignore}.
 */
export function planCanvasDrop(
  regions: readonly PageRegionWire[],
  target: CanvasTarget,
  item: CanvasDragItem,
  position: CanvasDropPosition | null,
  _index: number | null,
  widgetOptions: readonly LayoutWidgetOption[],
): CanvasDropPlan {
  const regionName = canvasDropRegionName(target);
  if (regionName == null) {
    return { action: "ignore" };
  }
  const region = regions.find((row) => row.name === regionName);
  if (region == null) {
    return { action: "ignore" };
  }
  if (isPageRegionLocked(region)) {
    return { action: "refuse", key: ASSEMBLY_MSG.REGION_LOCKED_HINT };
  }
  const lookup: RegionLookup = { regions, region, regionName };
  if (item.kind === "asset") {
    return planCanvasAssetDrop(lookup, item, widgetOptions);
  }
  if (item.kind === "widget-move") {
    return planCanvasWidgetMoveDrop(lookup, target, item, position);
  }
  if (item.kind === "widget") {
    return planCanvasWidgetDrop(lookup, target, item, position);
  }
  return { action: "ignore" };
}
