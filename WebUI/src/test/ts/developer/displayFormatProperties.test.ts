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
import {
  displayFormatPropertiesEqual,
  displayFormatPropertyValueText,
  editableDisplayFormatProperties,
  isManagedDisplayFormatPropertyName,
  isValidDisplayFormatProperties,
  normalizeDisplayFormatProperties,
  parseInvalidFolderFieldNames,
  shouldShowInvalidFolderWarning,
  toDisplayFormatPropertiesWrite,
} from "../../../main/ts/developer/displayFormatProperties";

describe("normalizeDisplayFormatProperties", () => {
  it("returns a plain array minus blank-named rows", () => {
    expect(
      normalizeDisplayFormatProperties([
        { propertyName: "alpha", propertyValue: "1" },
        { propertyName: " ", propertyValue: "x" },
        { propertyValue: "nameless" },
      ]),
    ).toEqual([{ propertyName: "alpha", propertyValue: "1" }]);
  });

  it("unwraps a single object and a JAXB-wrapped shape", () => {
    expect(
      normalizeDisplayFormatProperties({ propertyName: "solo", propertyValue: "v" }),
    ).toEqual([{ propertyName: "solo", propertyValue: "v" }]);
    expect(
      normalizeDisplayFormatProperties({
        DisplayFormatProperty: [{ propertyName: "wrapped", propertyValue: "w" }],
      }),
    ).toEqual([{ propertyName: "wrapped", propertyValue: "w" }]);
  });

  it("treats null and undefined as empty", () => {
    expect(normalizeDisplayFormatProperties(undefined)).toEqual([]);
    expect(normalizeDisplayFormatProperties(null)).toEqual([]);
  });
});

describe("managed property names", () => {
  it("recognizes structured-field rows case-insensitively", () => {
    for (const name of ["sys_community", "SortColumn", "sortDirection", "folders", "ViewsAndSearches", "RelatedContent"]) {
      expect(isManagedDisplayFormatPropertyName(name)).toBe(true);
    }
    expect(isManagedDisplayFormatPropertyName("customKey")).toBe(false);
    expect(isManagedDisplayFormatPropertyName(undefined)).toBe(false);
  });

  it("editable subset excludes managed rows only", () => {
    expect(
      editableDisplayFormatProperties([
        { propertyName: "sys_community", propertyValues: ["-1"] },
        { propertyName: "sortColumn", propertyValue: "sys_title" },
        { propertyName: "mine", propertyValue: "v" },
      ]).map((row) => row.propertyName),
    ).toEqual(["mine"]);
  });
});

describe("displayFormatPropertyValueText", () => {
  it("prefers the single value and joins multi values", () => {
    expect(displayFormatPropertyValueText({ propertyValue: "one" })).toBe("one");
    expect(
      displayFormatPropertyValueText({ propertyValues: ["a", "b"] }),
    ).toBe("a, b");
    expect(displayFormatPropertyValueText(undefined)).toBe("");
    expect(displayFormatPropertyValueText({})).toBe("");
  });
});

describe("displayFormatPropertiesEqual", () => {
  it("is order-insensitive and value-aware", () => {
    const a = [
      { propertyName: "one", propertyValue: "1" },
      { propertyName: "two", propertyValues: ["x", "y"] },
    ];
    const b = [
      { propertyName: "TWO", propertyValues: ["x", "y"] },
      { propertyName: "one", propertyValue: "1" },
    ];
    expect(displayFormatPropertiesEqual(a, b)).toBe(true);
    expect(
      displayFormatPropertiesEqual(a, [{ propertyName: "one", propertyValue: "2" }, a[1]]),
    ).toBe(false);
    expect(displayFormatPropertiesEqual(a, [a[0]])).toBe(false);
  });
});

describe("isValidDisplayFormatProperties", () => {
  it("requires unique non-blank names with values", () => {
    expect(isValidDisplayFormatProperties([])).toBe(true);
    expect(
      isValidDisplayFormatProperties([{ propertyName: "k", propertyValue: "v" }]),
    ).toBe(true);
    expect(
      isValidDisplayFormatProperties([{ propertyName: " ", propertyValue: "v" }]),
    ).toBe(false);
    expect(
      isValidDisplayFormatProperties([{ propertyName: "k", propertyValue: " " }]),
    ).toBe(false);
    expect(
      isValidDisplayFormatProperties([
        { propertyName: "Key", propertyValue: "1" },
        { propertyName: "key", propertyValue: "2" },
      ]),
    ).toBe(false);
    expect(
      isValidDisplayFormatProperties([
        { propertyName: "folders", propertyValue: "yes" },
      ]),
    ).toBe(false);
  });
});

describe("toDisplayFormatPropertiesWrite", () => {
  it("trims names, drops managed rows, and keeps untouched multi values", () => {
    expect(
      toDisplayFormatPropertiesWrite([
        { propertyName: "  spaced  ", propertyValue: "v", description: "d" },
        { propertyName: "sys_community", propertyValues: ["-1"] },
        { propertyName: "multi", propertyValues: ["a", "b"] },
        { propertyName: " ", propertyValue: "blank" },
      ]),
    ).toEqual([
      { propertyName: "spaced", propertyValue: "v", description: "d" },
      { propertyName: "multi", propertyValues: ["a", "b"] },
    ]);
  });

  it("emits an edited row as a single value", () => {
    expect(
      toDisplayFormatPropertiesWrite([
        { propertyName: "multi", propertyValue: "a, b", propertyValues: undefined },
      ]),
    ).toEqual([{ propertyName: "multi", propertyValue: "a, b" }]);
  });
});

describe("invalid folder field names", () => {
  it("parses the comma-separated server string", () => {
    expect(parseInvalidFolderFieldNames("sys_folderid, sys_siteid")).toEqual([
      "sys_folderid",
      "sys_siteid",
    ]);
    expect(parseInvalidFolderFieldNames("")).toEqual([]);
    expect(parseInvalidFolderFieldNames(undefined)).toEqual([]);
    expect(parseInvalidFolderFieldNames("  , ")).toEqual([]);
  });

  it("warns only when valid for folders with names present", () => {
    expect(shouldShowInvalidFolderWarning(true, "sys_folderid, sys_siteid")).toBe(true);
    expect(shouldShowInvalidFolderWarning(false, "sys_folderid")).toBe(false);
    expect(shouldShowInvalidFolderWarning(true, "")).toBe(false);
    expect(shouldShowInvalidFolderWarning(true, undefined)).toBe(false);
  });
});
