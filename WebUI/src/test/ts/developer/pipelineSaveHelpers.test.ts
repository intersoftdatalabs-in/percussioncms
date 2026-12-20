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
  binarySaveValidationError,
  buildBinarySaveBody,
  buildPageTankSaveBody,
  formatPagerSortLines,
  parsePagerSaveInputs,
  parsePagerSortInput,
  resolveSavedBinaryState,
  resolveSavedPageTankState,
} from "../../../main/ts/developer/PipelineDetailPanel";

/**
 * Characterization tests for the helpers extracted from onSavePager /
 * onSavePageTank / onSaveBinaryResource (#8696). Each expectation pins the
 * pre-refactor inline behavior so the extraction stays behavior-preserving.
 */

describe("parsePagerSaveInputs", () => {
  it("defaults blank rows/pages to -1 and blank links to 10", () => {
    expect(parsePagerSaveInputs("", "", "")).toEqual({
      maxRowsPerPage: -1,
      maxPages: -1,
      maxPageLinks: 10,
    });
    expect(parsePagerSaveInputs("   ", "  ", " ")).toEqual({
      maxRowsPerPage: -1,
      maxPages: -1,
      maxPageLinks: 10,
    });
  });

  it("trims and parses explicit values", () => {
    expect(parsePagerSaveInputs(" 25 ", " 5", "7 ")).toEqual({
      maxRowsPerPage: 25,
      maxPages: 5,
      maxPageLinks: 7,
    });
  });

  it("returns null when any field is not a number", () => {
    expect(parsePagerSaveInputs("abc", "5", "7")).toBeNull();
    expect(parsePagerSaveInputs("25", "x", "7")).toBeNull();
    expect(parsePagerSaveInputs("25", "5", "ten")).toBeNull();
  });

  it("keeps parseInt semantics for trailing junk and negatives", () => {
    expect(parsePagerSaveInputs("-3", "5x", "7")).toEqual({
      maxRowsPerPage: -3,
      maxPages: 5,
      maxPageLinks: 7,
    });
  });
});

describe("parsePagerSortInput", () => {
  it("parses desc/asc/no-direction lines and skips blank lines", () => {
    expect(parsePagerSortInput("name:desc\n\n  id:asc  \nplain\n")).toEqual([
      { column: "name", ascending: false },
      { column: "id", ascending: true },
      { column: "plain", ascending: true },
    ]);
  });

  it("treats CRLF as a line separator", () => {
    expect(parsePagerSortInput("a:desc\r\nb")).toEqual([
      { column: "a", ascending: false },
      { column: "b", ascending: true },
    ]);
  });

  it("is case-insensitive for desc and treats anything else as ascending", () => {
    expect(parsePagerSortInput("a:DESC\nb:sideways\nc:")).toEqual([
      { column: "a", ascending: false },
      { column: "b", ascending: true },
      { column: "c", ascending: true },
    ]);
  });

  it("splits on the last colon and requires a non-empty column prefix", () => {
    expect(parsePagerSortInput("a:b:desc")).toEqual([{ column: "a:b", ascending: false }]);
    expect(parsePagerSortInput(":asc")).toEqual([{ column: ":asc", ascending: true }]);
  });

  it("returns an empty list for blank input", () => {
    expect(parsePagerSortInput("")).toEqual([]);
    expect(parsePagerSortInput("\n  \n")).toEqual([]);
  });
});

describe("formatPagerSortLines", () => {
  it("formats directions and joins with newlines", () => {
    expect(
      formatPagerSortLines([
        { column: "name", ascending: false },
        { column: "id", ascending: true },
        { column: "plain" },
      ]),
    ).toBe("name:desc\nid:asc\nplain:asc");
  });

  it("drops rows whose formatted line starts with a colon (empty column)", () => {
    expect(formatPagerSortLines([{ column: "", ascending: true }, { column: "id" }])).toBe(
      "id:asc",
    );
    expect(formatPagerSortLines([])).toBe("");
  });
});

describe("buildPageTankSaveBody", () => {
  const snap = {
    pageTankSchema: "file:name.dtd",
    pageTankActionField: "action",
    pageTankJsonSchema: "{}",
    pageTankJsonSchemaRef: "ref.json",
    pageTankJsonSchemaEnabled: false,
  };

  it("sends every field when there is no snapshot", () => {
    expect(
      buildPageTankSaveBody(null, {
        schema: "s",
        actionField: "a",
        jsonSchema: "j",
        jsonSchemaRef: "r",
        jsonSchemaEnabled: true,
      }),
    ).toEqual({
      schemaSource: "s",
      actionTypeXmlField: "a",
      jsonSchema: "j",
      jsonSchemaRef: "r",
      jsonSchemaEnabled: true,
    });
  });

  it("sends nothing when every input matches the snapshot", () => {
    expect(
      buildPageTankSaveBody(snap, {
        schema: snap.pageTankSchema,
        actionField: snap.pageTankActionField,
        jsonSchema: snap.pageTankJsonSchema,
        jsonSchemaRef: snap.pageTankJsonSchemaRef,
        jsonSchemaEnabled: snap.pageTankJsonSchemaEnabled,
      }),
    ).toEqual({});
  });

  it("sends only the changed field (opaque schema source is not resent)", () => {
    expect(
      buildPageTankSaveBody(snap, {
        schema: snap.pageTankSchema,
        actionField: "changed",
        jsonSchema: snap.pageTankJsonSchema,
        jsonSchemaRef: snap.pageTankJsonSchemaRef,
        jsonSchemaEnabled: snap.pageTankJsonSchemaEnabled,
      }),
    ).toEqual({ actionTypeXmlField: "changed" });
  });

  it("sends the enabled flag only when it flips", () => {
    expect(
      buildPageTankSaveBody(snap, {
        schema: snap.pageTankSchema,
        actionField: snap.pageTankActionField,
        jsonSchema: snap.pageTankJsonSchema,
        jsonSchemaRef: snap.pageTankJsonSchemaRef,
        jsonSchemaEnabled: true,
      }),
    ).toEqual({ jsonSchemaEnabled: true });
  });
});

describe("resolveSavedPageTankState", () => {
  it("trims echoed values and reads the enabled flag strictly", () => {
    expect(
      resolveSavedPageTankState({
        schemaSource: "  file:x.dtd ",
        actionTypeXmlField: " act ",
        jsonSchema: " {} ",
        jsonSchemaRef: " ref ",
        jsonSchemaEnabled: true,
      }),
    ).toEqual({
      schema: "file:x.dtd",
      actionField: "act",
      jsonSchema: "{}",
      jsonSchemaRef: "ref",
      jsonSchemaEnabled: true,
    });
  });

  it("defaults absent/blank echoes to empty strings and disabled", () => {
    expect(resolveSavedPageTankState({})).toEqual({
      schema: "",
      actionField: "",
      jsonSchema: "",
      jsonSchemaRef: "",
      jsonSchemaEnabled: false,
    });
    expect(resolveSavedPageTankState({ schemaSource: "  ", jsonSchemaEnabled: null })).toEqual({
      schema: "",
      actionField: "",
      jsonSchema: "",
      jsonSchemaRef: "",
      jsonSchemaEnabled: false,
    });
  });
});

describe("binarySaveValidationError", () => {
  it("requires the SQL binding when only part of it is present", () => {
    expect(binarySaveValidationError("path.bin", ["tbl", "", "", ""])).toBe("sql-required");
    expect(binarySaveValidationError("", ["", "blob", "", ""])).toBe("sql-required");
  });

  it("requires a path when there is no SQL binding", () => {
    expect(binarySaveValidationError("", ["", "", "", ""])).toBe("path-required");
  });

  it("accepts a path alone, a full SQL binding alone, or both", () => {
    expect(binarySaveValidationError("path.bin", ["", "", "", ""])).toBeNull();
    expect(binarySaveValidationError("", ["t", "b", "k", "p"])).toBeNull();
    expect(binarySaveValidationError("path.bin", ["t", "b", "k", "p"])).toBeNull();
  });
});

describe("buildBinarySaveBody", () => {
  const base = {
    path: "a.bin",
    contentType: "text/plain",
    sqlTable: "t",
    sqlBlobColumn: "b",
    sqlKeyColumn: "k",
    sqlKeyParam: "p",
    hasSqlBinding: false,
    contentDisposition: "",
    filename: "",
  };

  it("omits SQL keys without a binding and omits blank optional fields", () => {
    expect(buildBinarySaveBody(base)).toEqual({
      path: "a.bin",
      contentType: "text/plain",
    });
  });

  it("includes the SQL binding only when complete, and trims filename", () => {
    expect(
      buildBinarySaveBody({
        ...base,
        hasSqlBinding: true,
        contentDisposition: "attachment",
        filename: "  a.bin ",
      }),
    ).toEqual({
      path: "a.bin",
      contentType: "text/plain",
      sqlTable: "t",
      sqlBlobColumn: "b",
      sqlKeyColumn: "k",
      sqlKeyParam: "p",
      contentDisposition: "attachment",
      filename: "a.bin",
    });
  });

  it("maps a blank path to undefined and a blank content type to octet-stream", () => {
    const body = buildBinarySaveBody({ ...base, path: "", contentType: "   " });
    expect(body.path).toBeUndefined();
    expect(body.contentType).toBe("application/octet-stream");
  });

  it("passes contentDisposition through untrimmed when non-empty", () => {
    expect(buildBinarySaveBody({ ...base, contentDisposition: " inline " }).contentDisposition).toBe(
      " inline ",
    );
  });
});

describe("resolveSavedBinaryState", () => {
  const current = {
    path: "old.bin",
    contentType: "text/plain",
    sqlTable: "oldt",
    sqlBlobColumn: "oldb",
    sqlKeyColumn: "oldk",
    sqlKeyParam: "oldp",
    contentDisposition: "inline",
    filename: "old.bin",
  };

  it("applies truthy echoes and snapshots them", () => {
    const state = resolveSavedBinaryState(
      { path: "new.bin", sqlTable: "newt", filename: "new.bin" },
      current,
    );
    expect(state.applied).toEqual({ path: "new.bin", sqlTable: "newt", filename: "new.bin" });
    expect(state.snapshot).toEqual({
      ...current,
      path: "new.bin",
      sqlTable: "newt",
      filename: "new.bin",
    });
  });

  it("falls back to current values when the echo is absent", () => {
    const state = resolveSavedBinaryState({}, current);
    expect(state.applied).toEqual({});
    expect(state.snapshot).toEqual(current);
  });

  it("keeps the pre-refactor ?? vs || split for empty-string echoes", () => {
    const state = resolveSavedBinaryState({ path: "", contentType: "" }, current);
    // applied only carries truthy fields
    expect(state.applied).toEqual({});
    // path uses ??: "" is kept; contentType uses ||: falls back to current
    expect(state.snapshot.path).toBe("");
    expect(state.snapshot.contentType).toBe("text/plain");
  });
});
