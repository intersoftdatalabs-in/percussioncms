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
  normalizeContentTypeControlProperties,
  normalizeContentTypeDesignGaps,
  normalizeContentTypeFields,
  normalizeContentTypeFieldSets,
  normalizeContentTypeStringList,
  normalizeNamedObjectRefs,
} from "../../../../main/ts/api/developer/contentTypeLists";

describe("normalizeContentTypeDesignGaps", () => {
  const gap = { code: "CT_READ_ONLY", message: "read only" };

  it("wraps a single legacy string as { message } unless it is blank (#9073)", () => {
    expect(normalizeContentTypeDesignGaps("legacy gap")).toEqual([{ message: "legacy gap" }]);
    expect(normalizeContentTypeDesignGaps("  ")).toEqual([]);
    expect(normalizeContentTypeDesignGaps("")).toEqual([]);
  });

  it("normalizes arrays, envelopes, and single rows", () => {
    expect(normalizeContentTypeDesignGaps([gap])).toEqual([gap]);
    expect(normalizeContentTypeDesignGaps({ DesignGap: [gap] })).toEqual([gap]);
    expect(normalizeContentTypeDesignGaps({ designGap: gap })).toEqual([gap]);
    expect(normalizeContentTypeDesignGaps({ designGaps: [gap] })).toEqual([gap]);
    expect(normalizeContentTypeDesignGaps(gap)).toEqual([gap]);
    expect(normalizeContentTypeDesignGaps({ code: "ONLY_CODE" })).toEqual([
      { code: "ONLY_CODE" },
    ]);
    // Legacy strings inside arrays/envelopes coerce to { message } (#9073).
    expect(normalizeContentTypeDesignGaps(["legacy", gap])).toEqual([
      { message: "legacy" },
      gap,
    ]);
    expect(normalizeContentTypeDesignGaps({ DesignGap: "legacy" })).toEqual([
      { message: "legacy" },
    ]);
  });

  it("returns [] for empty beans, unknown objects, and nullish payloads", () => {
    expect(normalizeContentTypeDesignGaps({ empty: true })).toEqual([]);
    expect(normalizeContentTypeDesignGaps({ unexpected: true })).toEqual([]);
    expect(normalizeContentTypeDesignGaps(null)).toEqual([]);
    expect(normalizeContentTypeDesignGaps(undefined)).toEqual([]);
    expect(normalizeContentTypeDesignGaps(3)).toEqual([]);
  });
});

describe("normalizeContentTypeFields", () => {
  const field = { name: "title", label: "Title", fieldType: "Text" };

  it("passes through arrays and unwraps all envelope keys", () => {
    expect(normalizeContentTypeFields([field])).toEqual([field]);
    for (const key of ["ContentTypeField", "contentTypeField", "fields"]) {
      expect(normalizeContentTypeFields({ [key]: [field] })).toEqual([field]);
      expect(normalizeContentTypeFields({ [key]: field })).toEqual([field]);
    }
  });

  it("accepts a single field identified by any field key", () => {
    for (const key of ["name", "fieldType", "dataType", "label"]) {
      const row = { [key]: "value" };
      expect(normalizeContentTypeFields(row)).toEqual([row]);
    }
  });

  it("returns [] for empty beans and unrelated payloads", () => {
    expect(normalizeContentTypeFields({ empty: true })).toEqual([]);
    expect(normalizeContentTypeFields({ unrelated: true })).toEqual([]);
    expect(normalizeContentTypeFields(null)).toEqual([]);
    expect(normalizeContentTypeFields("bad")).toEqual([]);
  });
});

describe("normalizeContentTypeControlProperties", () => {
  it("normalizes arrays, envelopes, and singleton rows", () => {
    expect(
      normalizeContentTypeControlProperties([{ name: "min", value: "0" }]),
    ).toEqual([{ name: "min", value: "0" }]);
    expect(
      normalizeContentTypeControlProperties({
        ContentTypeControlProperty: [{ name: "max", value: "10" }],
      }),
    ).toEqual([{ name: "max", value: "10" }]);
    expect(
      normalizeContentTypeControlProperties({
        contentTypeControlProperty: { name: "step", value: "1" },
      }),
    ).toEqual([{ name: "step", value: "1" }]);
    expect(
      normalizeContentTypeControlProperties({
        properties: { name: "size", value: "20" },
      }),
    ).toEqual([{ name: "size", value: "20" }]);
  });

  it("coerces non-string names to empty and values to strings", () => {
    expect(
      normalizeContentTypeControlProperties([
        { name: 7, value: 3 },
        { name: "blank", value: null },
        { value: "no-name", name: undefined },
        { label: "only label" },
      ]),
    ).toEqual([
      { name: "", value: "3" },
      { name: "blank", value: "" },
      { name: "", value: "no-name" },
      { name: "", value: "" },
    ]);
  });

  it("accepts an object matching name/value as item and rejects empties", () => {
    expect(normalizeContentTypeControlProperties({ value: "solo" })).toEqual([
      { name: "", value: "solo" },
    ]);
    expect(normalizeContentTypeControlProperties({ empty: true })).toEqual([]);
    expect(normalizeContentTypeControlProperties({ unrelated: 1 })).toEqual([]);
    expect(normalizeContentTypeControlProperties(undefined)).toEqual([]);
  });
});

describe("normalizeNamedObjectRefs", () => {
  const ref = { name: "Default", label: "Default", guid: { stringValue: "0-1-1" } };

  it("passes arrays and unwraps NamedObjectRef envelopes", () => {
    expect(normalizeNamedObjectRefs([ref])).toEqual([ref]);
    expect(normalizeNamedObjectRefs({ NamedObjectRef: [ref] })).toEqual([ref]);
    expect(normalizeNamedObjectRefs({ NamedObjectRef: ref })).toEqual([ref]);
    expect(normalizeNamedObjectRefs({ namedObjectRef: ref })).toEqual([ref]);
  });

  it("accepts a single ref identified by name, label, guid, or isDefault", () => {
    for (const key of ["name", "label", "guid", "isDefault"]) {
      const row = { [key]: "x" };
      expect(normalizeNamedObjectRefs(row)).toEqual([row]);
    }
  });

  it("returns [] for empty beans and unknown payloads", () => {
    expect(normalizeNamedObjectRefs({ empty: true })).toEqual([]);
    expect(normalizeNamedObjectRefs({ other: 1 })).toEqual([]);
    expect(normalizeNamedObjectRefs("ref")).toEqual([]);
    expect(normalizeNamedObjectRefs(null)).toEqual([]);
  });
});

describe("normalizeContentTypeStringList", () => {
  it("handles nullish, lone strings, and arrays", () => {
    expect(normalizeContentTypeStringList(null)).toEqual([]);
    expect(normalizeContentTypeStringList(undefined)).toEqual([]);
    expect(normalizeContentTypeStringList("  kids  ")).toEqual(["  kids  "]);
    expect(normalizeContentTypeStringList("   ")).toEqual([]);
    expect(normalizeContentTypeStringList(["a", 1, "b", null])).toEqual([
      "a",
      "b",
    ]);
  });

  it("unwraps wrapper keys as lone strings or arrays", () => {
    for (const key of ["childFieldSet", "childFieldSets", "string"]) {
      expect(normalizeContentTypeStringList({ [key]: "kid" })).toEqual(["kid"]);
      expect(normalizeContentTypeStringList({ [key]: "  " })).toEqual([]);
      expect(normalizeContentTypeStringList({ [key]: ["a", 2, "b"] })).toEqual([
        "a",
        "b",
      ]);
    }
  });

  it("treats empty beans and unrelated payloads as empty", () => {
    expect(normalizeContentTypeStringList({ empty: true })).toEqual([]);
    expect(normalizeContentTypeStringList({ empty: false })).toEqual([]);
    expect(normalizeContentTypeStringList({ unrelated: "x" })).toEqual([]);
    expect(normalizeContentTypeStringList(42)).toEqual([]);
    expect(normalizeContentTypeStringList({ childFieldSet: 5 })).toEqual([]);
  });
});

describe("normalizeContentTypeFieldSets", () => {
  it("passes arrays and unwraps envelopes/singletons", () => {
    const row = { name: "kid", label: "Kids", sequence: 0 };
    expect(normalizeContentTypeFieldSets([row])).toEqual([row]);
    for (const key of [
      "ContentTypeFieldSet",
      "contentTypeFieldSet",
      "fieldSets",
    ]) {
      expect(normalizeContentTypeFieldSets({ [key]: [row] })).toEqual([row]);
      expect(normalizeContentTypeFieldSets({ [key]: row })).toEqual([row]);
    }
  });

  it("accepts a single field set by name, label, repeatability, or sequence", () => {
    expect(normalizeContentTypeFieldSets({ name: "kid" })).toEqual([
      { name: "kid" },
    ]);
    expect(normalizeContentTypeFieldSets({ label: "Kids" })).toEqual([
      { label: "Kids" },
    ]);
    expect(normalizeContentTypeFieldSets({ repeatability: "count" })).toEqual([
      { repeatability: "count" },
    ]);
    expect(normalizeContentTypeFieldSets({ sequence: 1 })).toEqual([
      { sequence: 1 },
    ]);
  });

  it("keeps only valid typed fields (drops unknown, non-string, and non-finite)", () => {
    expect(
      normalizeContentTypeFieldSets([
        {
          name: "kid",
          label: "Kids:",
          errorLabel: "Kids error",
          repeatability: "count",
          count: 2,
          sequence: 0,
          unknownField: "dropped",
        },
        {
          name: 123,
          label: null,
          errorLabel: { text: "bad" },
          repeatability: 5,
          count: Number.NaN,
          sequence: Number.POSITIVE_INFINITY,
        },
      ]),
    ).toEqual([
      {
        name: "kid",
        label: "Kids:",
        errorLabel: "Kids error",
        repeatability: "count",
        count: 2,
        sequence: 0,
      },
      {},
    ]);
  });

  it("normalizes to empty rows when fields are dropped and accepts empty beans", () => {
    expect(normalizeContentTypeFieldSets({ fieldSets: [{ name: 5 }] })).toEqual([
      {},
    ]);
    expect(normalizeContentTypeFieldSets({ empty: true })).toEqual([]);
    expect(normalizeContentTypeFieldSets({ unrelated: true })).toEqual([]);
    expect(normalizeContentTypeFieldSets(null)).toEqual([]);
  });
});
