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
  CONTENT_LIST_EDITION_TYPE_FORM_DEFAULT,
  CONTENT_LIST_EDITION_TYPE_OPTIONS,
  CONTENT_LIST_TYPE_FORM_DEFAULT,
  CONTENT_LIST_TYPE_OPTIONS,
  normalizeContentListEditionType,
  normalizeContentListType,
  paramRowsFromMap,
  paramsRecordFromRows,
} from "@/publishing/design/ContentListEditor";

/**
 * Direct tests for the exported ContentListEditor helpers (#9199), which
 * the panel suites exercise only indirectly through the editor UI.
 */
describe("ContentListEditor exported form defaults (#9199)", () => {
  it("pins the selector options and defaults", () => {
    expect(CONTENT_LIST_TYPE_OPTIONS).toEqual(["Normal", "Incremental"]);
    expect(CONTENT_LIST_EDITION_TYPE_OPTIONS).toEqual([
      "Publish",
      "Unpublish Then Publish",
    ]);
    expect(CONTENT_LIST_TYPE_FORM_DEFAULT).toBe("Normal");
    expect(CONTENT_LIST_EDITION_TYPE_FORM_DEFAULT).toBe("Publish");
  });
});

describe("normalizeContentListType (#9199)", () => {
  it("defaults blank and missing values to Normal", () => {
    expect(normalizeContentListType(undefined)).toBe("Normal");
    expect(normalizeContentListType("")).toBe("Normal");
    expect(normalizeContentListType("   ")).toBe("Normal");
  });

  it("canonicalises label and enum spellings case-insensitively", () => {
    expect(normalizeContentListType("normal")).toBe("Normal");
    expect(normalizeContentListType("NORMAL")).toBe("Normal");
    expect(normalizeContentListType(" incremental ")).toBe("Incremental");
    expect(normalizeContentListType("Incremental")).toBe("Incremental");
  });

  it("passes an unknown stored value through trimmed", () => {
    expect(normalizeContentListType("  LegacyThing ")).toBe("LegacyThing");
  });
});

describe("normalizeContentListEditionType (#9199)", () => {
  it("defaults blank and missing values to Publish", () => {
    expect(normalizeContentListEditionType(undefined)).toBe("Publish");
    expect(normalizeContentListEditionType("  ")).toBe("Publish");
  });

  it("maps publish-family spellings to Publish", () => {
    expect(normalizeContentListEditionType("publish")).toBe("Publish");
    expect(normalizeContentListEditionType("AUTOMATIC")).toBe("Publish");
    expect(normalizeContentListEditionType(" Automatic ")).toBe("Publish");
  });

  it("maps unpublish-family spellings to Unpublish Then Publish", () => {
    expect(normalizeContentListEditionType("unpublish")).toBe(
      "Unpublish Then Publish",
    );
    expect(normalizeContentListEditionType("UNPUBLISH THEN PUBLISH")).toBe(
      "Unpublish Then Publish",
    );
    expect(normalizeContentListEditionType("normal")).toBe(
      "Unpublish Then Publish",
    );
  });

  it("passes an unknown stored value through trimmed", () => {
    expect(normalizeContentListEditionType("  Custom ")).toBe("Custom");
  });
});

describe("param row mapping (#9199)", () => {
  it("seeds one blank row for a missing or empty parameter map", () => {
    expect(paramRowsFromMap(undefined)).toEqual([{ key: "", value: "" }]);
    expect(paramRowsFromMap({})).toEqual([{ key: "", value: "" }]);
  });

  it("turns stored entries into rows and stringifies values", () => {
    expect(
      paramRowsFromMap({ site: "demo", depth: 3 as unknown as string }),
    ).toEqual([
      { key: "site", value: "demo" },
      { key: "depth", value: "3" },
    ]);
  });

  it("drops blank-key rows, trims keys, and keeps values verbatim", () => {
    expect(
      paramsRecordFromRows([
        { key: "  site ", value: " demo " },
        { key: "", value: "dropped" },
        { key: "   ", value: "also dropped" },
        { key: "emptyVal", value: "" },
      ]),
    ).toEqual({ site: " demo ", emptyVal: "" });
  });

  it("round-trips a stored map through rows and back", () => {
    const stored = { alpha: "1", beta: "two" };
    expect(paramsRecordFromRows(paramRowsFromMap(stored))).toEqual(stored);
  });
});
