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

import { describe, expect, it } from "vitest";
import type { LayoutWidgetOption } from "../../../main/ts/api/design/types";
import {
  decodeLayoutDrag,
  dragMimeFor,
  encodeLayoutDrag,
  filterWidgetOptions,
  NEW_REGION_DRAG_MIME,
  readLayoutDrag,
  REGION_DRAG_MIME,
  WIDGET_DRAG_MIME,
  WIDGET_MOVE_DRAG_MIME,
  widgetOptionLabel,
  type LayoutDragPayload,
} from "../../../main/ts/design/layoutDragDrop";

function transfer(entries: Record<string, string>) {
  return {
    getData: (format: string) => entries[format] ?? "",
  };
}

describe("layoutDragDrop payload codec (#8964)", () => {
  it("round-trips every payload kind with its MIME type", () => {
    const payloads: LayoutDragPayload[] = [
      { kind: "region", path: [1, 0], regionId: "content" },
      { kind: "new-region", direction: "horizontal" },
      { kind: "widget", definitionId: "percWidgetOne" },
      { kind: "widget-move", regionId: "content", widgetIndex: 2 },
    ];
    for (const payload of payloads) {
      const encoded = encodeLayoutDrag(payload);
      expect(decodeLayoutDrag(encoded)).toEqual(payload);
      expect(readLayoutDrag(transfer({ [dragMimeFor(payload)]: encoded }))).toEqual(
        payload,
      );
    }
    expect(dragMimeFor(payloads[0]!)).toBe(REGION_DRAG_MIME);
    expect(dragMimeFor(payloads[1]!)).toBe(NEW_REGION_DRAG_MIME);
    expect(dragMimeFor(payloads[2]!)).toBe(WIDGET_DRAG_MIME);
    expect(dragMimeFor(payloads[3]!)).toBe(WIDGET_MOVE_DRAG_MIME);
  });

  it("rejects malformed and foreign payloads", () => {
    expect(decodeLayoutDrag(null)).toBeNull();
    expect(decodeLayoutDrag("")).toBeNull();
    expect(decodeLayoutDrag("{not json")).toBeNull();
    expect(decodeLayoutDrag("null")).toBeNull();
    expect(decodeLayoutDrag(JSON.stringify({ kind: "nope" }))).toBeNull();
    expect(
      decodeLayoutDrag(JSON.stringify({ kind: "region", path: [1, -2], regionId: "x" })),
    ).toBeNull();
    expect(
      decodeLayoutDrag(JSON.stringify({ kind: "region", path: [1.5], regionId: "x" })),
    ).toBeNull();
    expect(
      decodeLayoutDrag(JSON.stringify({ kind: "region", path: [1], regionId: "" })),
    ).toBeNull();
    expect(
      decodeLayoutDrag(JSON.stringify({ kind: "new-region", direction: "diagonal" })),
    ).toBeNull();
    expect(
      decodeLayoutDrag(JSON.stringify({ kind: "widget", definitionId: "" })),
    ).toBeNull();
    expect(
      decodeLayoutDrag(
        JSON.stringify({ kind: "widget-move", regionId: "content", widgetIndex: -1 }),
      ),
    ).toBeNull();
    expect(readLayoutDrag(null)).toBeNull();
    expect(readLayoutDrag(transfer({ "text/plain": "hello", "application/json": "{}" }))).toBeNull();
  });
});

describe("filterWidgetOptions (#8964)", () => {
  const options: LayoutWidgetOption[] = [
    {
      id: "percWidgetOne",
      name: "Widget One",
      label: "Hero Banner",
      description: "Large image with headline",
      type: "image",
    },
    {
      id: "percWidgetTwo",
      name: "Widget Two",
      label: "Sidebar List",
      description: "Related links",
      type: "list",
    },
    {
      id: "percRaw",
      name: "Raw HTML",
    },
  ];

  it("returns all options for an empty or whitespace query", () => {
    expect(filterWidgetOptions(options, "")).toEqual(options);
    expect(filterWidgetOptions(options, "   ")).toEqual(options);
    // Returned copy is independent from the input array.
    expect(filterWidgetOptions(options, "")).not.toBe(options);
  });

  it("matches case-insensitively across id, name, label and description", () => {
    expect(filterWidgetOptions(options, "HERO").map((o) => o.id)).toEqual([
      "percWidgetOne",
    ]);
    expect(filterWidgetOptions(options, "widgettwo").map((o) => o.id)).toEqual([
      "percWidgetTwo",
    ]);
    expect(filterWidgetOptions(options, "percWidgetTwo").map((o) => o.id)).toEqual([
      "percWidgetTwo",
    ]);
    expect(filterWidgetOptions(options, "related").map((o) => o.id)).toEqual([
      "percWidgetTwo",
    ]);
    expect(filterWidgetOptions(options, "raw html").map((o) => o.id)).toEqual([
      "percRaw",
    ]);
  });

  it("returns an empty list when nothing matches", () => {
    expect(filterWidgetOptions(options, "nonexistent")).toEqual([]);
  });

  it("falls back label -> name -> id for widget labels", () => {
    expect(widgetOptionLabel(options[0]!)).toBe("Hero Banner");
    expect(widgetOptionLabel(options[2]!)).toBe("Raw HTML");
    expect(widgetOptionLabel({ id: "onlyId", name: "" })).toBe("onlyId");
  });
});
