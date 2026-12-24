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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type { LayoutWidgetOption } from "../api/design/types";
import type { RegionSplitDirection } from "./pageTemplateLayoutModel";

/**
 * Drag-and-drop payload helpers for the CM1 page-template layout canvas
 * (Spec 998 T007/T008, #8964).
 *
 * Payloads travel on custom {@code dataTransfer} MIME types so canvas drops
 * never confuse region, split-handle, and widget drags with unrelated page
 * drags (Explorer uploads, text selection).
 */

export const REGION_DRAG_MIME = "application/x-perc-layout-region";
export const NEW_REGION_DRAG_MIME = "application/x-perc-layout-new-region";
export const WIDGET_DRAG_MIME = "application/x-perc-layout-widget";
export const WIDGET_MOVE_DRAG_MIME = "application/x-perc-layout-widget-move";

export type LayoutDragPayload =
  | { kind: "region"; path: number[]; regionId: string }
  | { kind: "new-region"; direction: RegionSplitDirection }
  | { kind: "widget"; definitionId: string }
  | { kind: "widget-move"; regionId: string; widgetIndex: number };

/** Minimal {@code DataTransfer} surface used by drag handlers (testable). */
export interface DragDataTransferLike {
  getData: (format: string) => string;
}

export function dragMimeFor(payload: LayoutDragPayload): string {
  switch (payload.kind) {
    case "region":
      return REGION_DRAG_MIME;
    case "new-region":
      return NEW_REGION_DRAG_MIME;
    case "widget":
      return WIDGET_DRAG_MIME;
    case "widget-move":
      return WIDGET_MOVE_DRAG_MIME;
  }
}

export function encodeLayoutDrag(payload: LayoutDragPayload): string {
  return JSON.stringify(payload);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isNonNegativeIntPath(value: unknown): value is number[] {
  return Array.isArray(value) && value.every(isNonNegativeInt);
}

function isSplitDirection(value: unknown): value is RegionSplitDirection {
  return value === "horizontal" || value === "vertical";
}

function isDragPayload(value: unknown): value is LayoutDragPayload {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  switch (record.kind) {
    case "region":
      return (
        isNonNegativeIntPath(record.path) &&
        typeof record.regionId === "string" &&
        record.regionId.length > 0
      );
    case "new-region":
      return isSplitDirection(record.direction);
    case "widget":
      return (
        typeof record.definitionId === "string" &&
        record.definitionId.length > 0
      );
    case "widget-move":
      return (
        typeof record.regionId === "string" &&
        record.regionId.length > 0 &&
        isNonNegativeInt(record.widgetIndex)
      );
    default:
      return false;
  }
}

/** Parse an encoded drag payload; malformed or foreign JSON returns null. */
export function decodeLayoutDrag(
  raw: string | null | undefined,
): LayoutDragPayload | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isDragPayload(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Read the first recognized layout drag payload from a {@code DataTransfer}. */
export function readLayoutDrag(
  dataTransfer: DragDataTransferLike | null | undefined,
): LayoutDragPayload | null {
  if (!dataTransfer) return null;
  for (const mime of [
    REGION_DRAG_MIME,
    NEW_REGION_DRAG_MIME,
    WIDGET_DRAG_MIME,
    WIDGET_MOVE_DRAG_MIME,
  ]) {
    const payload = decodeLayoutDrag(dataTransfer.getData(mime));
    if (payload) return payload;
  }
  return null;
}

/**
 * Filter widget-palette entries by a whitespace-separated, case-insensitive
 * search query matched against id, name, label and description.
 */
export function filterWidgetOptions(
  options: readonly LayoutWidgetOption[],
  query: string,
): LayoutWidgetOption[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0);
  if (tokens.length === 0) return options.slice();
  return options.filter((option) => {
    const haystack = [option.id, option.name, option.label ?? "", option.description ?? ""]
      .join(" ")
      .toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

/** Friendly palette label (label, then name, then id). */
export function widgetOptionLabel(option: LayoutWidgetOption): string {
  return option.label || option.name || option.id;
}
