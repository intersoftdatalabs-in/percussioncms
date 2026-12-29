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
 * Pure selection/hover target helpers for the Style-mode live preview
 * (spec 998 T015 / #9406, parent #8960).
 *
 * <p>Page Style mode shares the {@code PageTemplateStylePreviewPanel}
 * sketch with the Design editor: the host-side Style panel renders a
 * region/widget target list, maps those rows to typed
 * {@code visualCanvas} targets, and mirrors them into the preview
 * iframe through {@code host/select} / {@code host/hover} (posted by the
 * preview panel through the origin-safe {@code postCanvasMessage}
 * helper). Canvas -> host {@code canvas/select} / {@code canvas/hover}
 * messages are validated against the regions actually sketched in this
 * page document here, so an unknown or removed region/widget can never
 * paint a stale selection or hover highlight.</p>
 */

import type { TemplatePreviewRegionInput } from "../design/pageTemplateStylePreview";
import type { CanvasMessage, CanvasTarget } from "../visualCanvas";

/** Region target for a style-preview region id; blank ids fail closed (null). */
export function pageStyleRegionTarget(regionId: string): CanvasTarget | null {
  if (typeof regionId !== "string" || !regionId.trim()) return null;
  return { kind: "region", regionId };
}

/** Widget target for a style-preview region/widget id; blank ids fail closed (null). */
export function pageStyleWidgetTarget(
  regionId: string,
  widgetId: string,
): CanvasTarget | null {
  if (
    typeof regionId !== "string" ||
    !regionId.trim() ||
    typeof widgetId !== "string" ||
    !widgetId.trim()
  ) {
    return null;
  }
  return { kind: "widget", regionId, widgetId };
}

/** Structural equality for style-preview canvas targets (null-safe). */
export function samePageStyleTarget(
  a: CanvasTarget | null | undefined,
  b: CanvasTarget | null | undefined,
): boolean {
  if (a == null || b == null) return (a ?? null) === (b ?? null);
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case "region":
      return b.kind === "region" && a.regionId === b.regionId;
    case "widget":
      return (
        b.kind === "widget" &&
        a.regionId === b.regionId &&
        a.widgetId === b.widgetId
      );
    case "slot":
      return (
        b.kind === "slot" &&
        a.slotId === b.slotId &&
        (a.relationshipId ?? null) === (b.relationshipId ?? null)
      );
    case "field":
      return b.kind === "field" && a.fieldName === b.fieldName;
    default:
      return false;
  }
}

/**
 * Resolve a typed canvas target against the regions sketched in the
 * style preview. Only region and widget targets present in {@code regions}
 * are accepted; unknown ids, blank ids, and slot/field targets return
 * null (fail closed).
 */
export function resolvePageStyleCanvasTarget(
  regions: readonly TemplatePreviewRegionInput[],
  target: CanvasTarget | null | undefined,
): CanvasTarget | null {
  if (target == null) return null;
  if (target.kind === "region") {
    if (
      typeof target.regionId !== "string" ||
      !target.regionId.trim() ||
      !regions.some((region) => region.regionId === target.regionId)
    ) {
      return null;
    }
    return { kind: "region", regionId: target.regionId };
  }
  if (target.kind === "widget") {
    if (
      typeof target.regionId !== "string" ||
      !target.regionId.trim() ||
      typeof target.widgetId !== "string" ||
      !target.widgetId.trim()
    ) {
      return null;
    }
    const region = regions.find((row) => row.regionId === target.regionId);
    if (
      region == null ||
      !(region.widgets ?? []).some((widget) => widget.widgetId === target.widgetId)
    ) {
      return null;
    }
    return {
      kind: "widget",
      regionId: target.regionId,
      widgetId: target.widgetId,
    };
  }
  return null;
}

/** Host state change resolved from a canvas -> host style-preview message. */
export type PageStyleCanvasUpdate =
  | { readonly kind: "select"; readonly target: CanvasTarget }
  | { readonly kind: "hover"; readonly target: CanvasTarget | null }
  | { readonly kind: "ignore" };

/**
 * Map validated canvas -> host messages to Style-mode selection updates,
 * matching the Design editor peer: {@code canvas/select} only updates the
 * selection for a known region/widget target (null/unknown targets are
 * ignored); {@code canvas/hover} always updates hover, clearing it for a
 * null or unknown target. Any other message type is ignored.
 */
export function resolvePageStyleCanvasMessage(
  regions: readonly TemplatePreviewRegionInput[],
  message: CanvasMessage,
): PageStyleCanvasUpdate {
  if (message.type === "canvas/select") {
    const target = resolvePageStyleCanvasTarget(regions, message.payload.target);
    return target == null ? { kind: "ignore" } : { kind: "select", target };
  }
  if (message.type === "canvas/hover") {
    return {
      kind: "hover",
      target: resolvePageStyleCanvasTarget(regions, message.payload.target),
    };
  }
  return { kind: "ignore" };
}
