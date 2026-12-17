/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { describe, expect, it } from "vitest";
import {
  choiceCatalogPayloadError,
  choiceCatalogsEqual,
  cloneChoiceCatalog,
  isChoiceCatalogNone,
  moveChoiceEntry,
  parseChoiceCatalog,
  toChoiceCatalogPayload,
} from "../../../../main/ts/api/developer/contentTypeChoiceCatalog";

describe("contentTypeChoiceCatalog helpers (CD-07)", () => {
  it("treats null, empty, and type none as a cleared catalog", () => {
    expect(isChoiceCatalogNone(null)).toBe(true);
    expect(isChoiceCatalogNone({ type: "none" })).toBe(true);
    expect(isChoiceCatalogNone({ type: "  " })).toBe(true);
    expect(isChoiceCatalogNone({ type: "local", entries: [{ value: "a" }] })).toBe(false);
    expect(choiceCatalogsEqual(null, { type: "none" })).toBe(true);
    expect(choiceCatalogsEqual({ type: "local" }, { type: "none" })).toBe(false);
  });

  it("clones catalogs without sharing nested arrays", () => {
    const src = {
      type: "local",
      entries: [{ value: "open", label: "Open" }],
      nullEntry: { value: "", label: "None" },
    };
    const cloned = cloneChoiceCatalog(src);
    expect(cloned).toEqual({
      type: "local",
      entries: [{ value: "open", label: "Open" }],
      nullEntry: { value: "", label: "None" },
    });
    if (cloned?.entries) {
      cloned.entries[0].value = "closed";
    }
    expect(src.entries[0].value).toBe("open");
  });

  it("parses JAXB entry envelopes and numeric globalId", () => {
    expect(
      parseChoiceCatalog({
        type: "global",
        globalId: "42",
        sortOrder: "ascending",
      }),
    ).toEqual({ type: "global", globalId: 42, sortOrder: "ascending" });
    expect(
      parseChoiceCatalog({
        type: "local",
        entries: { ContentTypeChoiceEntry: { value: "open", label: "Open" } },
      }),
    ).toEqual({
      type: "local",
      entries: [{ value: "open", label: "Open" }],
    });
  });

  it("keeps type when catalog fields are missing or unknown", () => {
    expect(parseChoiceCatalog({ type: "mystery" })).toEqual({ type: "mystery" });
    expect(parseChoiceCatalog({ type: "local" })).toEqual({ type: "local" });
    expect(parseChoiceCatalog({ type: "global" })).toEqual({ type: "global" });
    expect(parseChoiceCatalog({ type: "lookup" })).toEqual({ type: "lookup" });
    expect(parseChoiceCatalog({ type: "tableinfo" })).toEqual({ type: "tableinfo" });
  });

  it("parses lookup href and tableinfo columns when present", () => {
    expect(
      parseChoiceCatalog({
        type: "lookup",
        lookupHref: " /sys_lookup ",
        lookupName: "States",
      }),
    ).toEqual({ type: "lookup", lookupHref: "/sys_lookup", lookupName: "States" });
    expect(
      parseChoiceCatalog({
        type: "tableinfo",
        table: {
          tableName: "RXLOOKUP",
          labelColumn: "LABEL",
          valueColumn: "VALUE",
        },
      }),
    ).toEqual({
      type: "tableinfo",
      table: { tableName: "RXLOOKUP", labelColumn: "LABEL", valueColumn: "VALUE" },
    });
  });

  it("round-trips lookupParams on lookup catalogs and filters (#8348)", () => {
    const parsed = parseChoiceCatalog({
      type: "internalLookup",
      lookupHref: "../sys_lookup/foo.xml",
      lookupParams: [
        { name: "q", value: "abc" },
        { name: "empty", value: "" },
      ],
      filter: {
        dependentFields: [{ fieldRef: "category", dependencyType: "optional" }],
        lookupHref: "../sys_lookup/filter.xml",
        lookupParams: [{ name: "site", value: "main" }],
      },
    });
    expect(parsed?.lookupParams).toEqual([
      { name: "q", value: "abc" },
      { name: "empty", value: "" },
    ]);
    expect(parsed?.filter?.lookupParams).toEqual([{ name: "site", value: "main" }]);

    const payload = toChoiceCatalogPayload(parsed);
    expect(payload.lookupParams).toEqual([
      { name: "q", value: "abc" },
      { name: "empty", value: "" },
    ]);
    expect(payload.filter?.lookupParams).toEqual([{ name: "site", value: "main" }]);

    const cloned = cloneChoiceCatalog(parsed);
    expect(cloned?.lookupParams).toEqual(parsed?.lookupParams);
    expect(choiceCatalogsEqual(parsed, cloned)).toBe(true);
  });

  it("drops blank-name lookup params from the PUT payload", () => {
    const payload = toChoiceCatalogPayload({
      type: "lookup",
      lookupHref: "../sys_lookup/foo.xml",
      lookupParams: [
        { name: "  ", value: "gone" },
        { name: " keep ", value: "v" },
      ],
    });
    expect(payload.lookupParams).toEqual([{ name: "keep", value: "v" }]);
  });

  it("omits choices extras from a type-none PUT payload", () => {
    expect(
      toChoiceCatalogPayload({
        type: "none",
        entries: [{ value: "stale" }],
      }),
    ).toEqual({ type: "none" });
  });

  it("builds a local PUT payload with null-entry and default-selected", () => {
    expect(
      toChoiceCatalogPayload({
        type: "local",
        sortOrder: "user",
        entries: [
          { value: " open ", label: " Open " },
          { value: "  ", label: "skip" },
        ],
        nullEntry: { value: "", label: "None", includeWhen: "always", sortOrder: "first" },
        defaultSelected: [{ type: "nullEntry" }, { type: "text", text: "open" }],
      }),
    ).toEqual({
      type: "local",
      sortOrder: "user",
      entries: [{ value: "open", label: "Open" }],
      nullEntry: { value: "", label: "None", includeWhen: "always", sortOrder: "first" },
      defaultSelected: [{ type: "nullEntry" }, { type: "text", text: "open" }],
    });
  });

  it("reports missing required fields before PUT", () => {
    expect(choiceCatalogPayloadError(null)).toBeNull();
    expect(choiceCatalogPayloadError({ type: "local", entries: [] })).toBe("local-entries");
    expect(choiceCatalogPayloadError({ type: "global" })).toBe("global-id");
    expect(choiceCatalogPayloadError({ type: "lookup" })).toBe("lookup-href");
    expect(choiceCatalogPayloadError({ type: "tableinfo", table: { tableName: "T" } })).toBe(
      "table",
    );
    expect(
      choiceCatalogPayloadError({
        type: "local",
        entries: [{ value: "open", label: "Open" }],
      }),
    ).toBeNull();
  });

  it("moves one local entry without touching the rest (slice 5706 reorder)", () => {
    const src = {
      type: "local",
      entries: [
        { value: "a", label: "A" },
        { value: "b", label: "B" },
        { value: "c", label: "C" },
      ],
    };
    expect(moveChoiceEntry(src, 0, 1)?.entries?.map((e) => e.value)).toEqual(["b", "a", "c"]);
    expect(moveChoiceEntry(src, 2, 0)?.entries?.map((e) => e.value)).toEqual(["c", "a", "b"]);
    // Source is never mutated; other catalog fields stay.
    expect(src.entries.map((e) => e.value)).toEqual(["a", "b", "c"]);
    const moved = moveChoiceEntry({ ...src, sortOrder: "user" }, 1, 2);
    expect(moved?.sortOrder).toBe("user");
    expect(moved?.entries?.map((e) => e.value)).toEqual(["a", "c", "b"]);
  });

  it("ignores out-of-range moves and null catalogs", () => {
    const src = {
      type: "local",
      entries: [{ value: "a", label: "A" }],
    };
    expect(moveChoiceEntry(src, 5, 0)?.entries?.map((e) => e.value)).toEqual(["a"]);
    expect(moveChoiceEntry(src, -1, 0)?.entries?.map((e) => e.value)).toEqual(["a"]);
    expect(moveChoiceEntry(src, 0, 0)?.entries?.map((e) => e.value)).toEqual(["a"]);
    // toIndex clamps into range instead of dropping the entry.
    expect(moveChoiceEntry(src, 0, 9)?.entries?.map((e) => e.value)).toEqual(["a"]);
    expect(moveChoiceEntry(null, 0, 1)).toBeNull();
    expect(moveChoiceEntry(undefined, 0, 1)).toBeNull();
  });
});
