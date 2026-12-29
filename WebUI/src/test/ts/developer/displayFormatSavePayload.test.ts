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
import type {
  DisplayFormat,
  DisplayFormatColumn,
} from "../../../main/ts/api/developer/types";
import {
  displayFormatPersistTargetKey,
  displayFormatWriteBaseMeta,
  prepareDisplayFormatColumnsWrite,
  prepareDisplayFormatPropertiesWrite,
} from "../../../main/ts/developer/displayFormatSavePayload";

const title: DisplayFormatColumn = {
  source: "sys_title",
  displayName: "Title",
  position: 0,
};

const contentId: DisplayFormatColumn = {
  source: "sys_contentid",
  displayName: "Content id",
  position: 0,
};

describe("prepareDisplayFormatColumnsWrite", () => {
  it("reindexes columns, resolves default sort, and defaults ascending", () => {
    const result = prepareDisplayFormatColumnsWrite([title, contentId], "");
    expect(result.defaultSource).toBe("sys_title");
    expect(result.payload.columns.map((c) => c.position)).toEqual([0, 1]);
    expect(result.payload.sortedColumnNames).toBe("sys_title");
    expect(result.payload.ascendingSort).toBe(true);
    expect(result.payload.descendingSort).toBe(false);
  });

  it("uses a requested sort column and its descending direction", () => {
    const descending: DisplayFormatColumn = { ...contentId, descendingSort: true };
    const result = prepareDisplayFormatColumnsWrite([title, descending], "sys_contentid");
    expect(result.defaultSource).toBe("sys_contentid");
    expect(result.payload.sortedColumnNames).toBe("sys_contentid");
    expect(result.payload.ascendingSort).toBe(false);
    expect(result.payload.descendingSort).toBe(true);
  });

  it("omits sortedColumnNames and defaults ascending when columns are empty", () => {
    const result = prepareDisplayFormatColumnsWrite([], "sys_title");
    expect(result.defaultSource).toBe("");
    expect(result.payload.columns).toEqual([]);
    expect(result.payload.sortedColumnNames).toBeUndefined();
    expect(result.payload.ascendingSort).toBe(true);
    expect(result.payload.descendingSort).toBe(false);
  });
});

describe("prepareDisplayFormatPropertiesWrite", () => {
  it("builds the wire properties payload with managed rows dropped", () => {
    expect(
      prepareDisplayFormatPropertiesWrite([
        { propertyName: "  alpha ", propertyValue: "1" },
        { propertyName: "sortColumn", propertyValue: "sys_title" },
        { propertyName: "beta", propertyValues: ["x", "y"] },
      ]),
    ).toEqual({
      properties: [
        { propertyName: "alpha", propertyValue: "1" },
        { propertyName: "beta", propertyValues: ["x", "y"] },
      ],
    });
  });

  it("is empty when there are no custom rows", () => {
    expect(prepareDisplayFormatPropertiesWrite([])).toEqual({ properties: [] });
  });
});

describe("displayFormatPersistTargetKey", () => {
  it("prefers write key, then saved name/internalName, then normalized name", () => {
    const saved = { name: "SavedName", internalName: "SavedInternal" } as DisplayFormat;
    expect(displayFormatPersistTargetKey("WriteKey", saved, "Name")).toBe("WriteKey");
    expect(displayFormatPersistTargetKey("", saved, "Name")).toBe("SavedName");
    expect(
      displayFormatPersistTargetKey(
        "",
        { internalName: "InternalOnly" } as DisplayFormat,
        "Name",
      ),
    ).toBe("InternalOnly");
    expect(displayFormatPersistTargetKey("", null, "  Trimmed  ")).toBe("Trimmed");
    expect(displayFormatPersistTargetKey("", null, "   ")).toBe("");
  });
});

describe("displayFormatWriteBaseMeta", () => {
  it("derives name, label, displayName, and description with fallbacks", () => {
    expect(
      displayFormatWriteBaseMeta(
        { name: "N", label: "L", displayName: "D", description: "Desc" },
        "Fallback",
      ),
    ).toEqual({ name: "N", label: "L", displayName: "D", description: "Desc" });
    expect(
      displayFormatWriteBaseMeta({ internalName: "I", displayName: "D" }, "Fallback"),
    ).toEqual({ name: "I", label: "D", displayName: "D", description: undefined });
    expect(displayFormatWriteBaseMeta(null, "Fallback")).toEqual({
      name: "Fallback",
      label: undefined,
      displayName: undefined,
      description: undefined,
    });
  });
});
