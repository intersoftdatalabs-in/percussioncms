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
  asJacksonArray,
  buildSlotUpdateBody,
  normalizeSlotAssociations,
  normalizeSlotDesignGaps,
  normalizeSlotStringMap,
  slotAssociationWriteRequested,
  slotAssociationsEqual,
  slotFinderWriteRequested,
  slotLayoutStylesWriteRequested,
} from "../../../../main/ts/api/developer/slotLists";
import type {
  SlotAssociationSummary,
  SlotDetail,
} from "../../../../main/ts/api/developer/types";

describe("asJacksonArray", () => {
  it("returns [] for nullish and primitive payloads", () => {
    expect(asJacksonArray(null, ["wrapped"])).toEqual([]);
    expect(asJacksonArray(undefined, ["wrapped"])).toEqual([]);
    expect(asJacksonArray("text", ["wrapped"])).toEqual([]);
    expect(asJacksonArray(12, ["wrapped"])).toEqual([]);
    expect(asJacksonArray(true, ["wrapped"])).toEqual([]);
  });

  it("returns the same array instance untouched", () => {
    const rows = [{ id: 1 }, { id: 2 }];
    expect(asJacksonArray(rows, ["wrapped"])).toBe(rows);
  });

  it("unwraps the first populated wrap key (array or single object)", () => {
    expect(
      asJacksonArray({ First: [{ id: 1 }], Second: [{ id: 2 }] }, [
        "First",
        "Second",
      ]),
    ).toEqual([{ id: 1 }]);
    expect(asJacksonArray({ Wrapped: { id: 9 } }, ["Wrapped"])).toEqual([
      { id: 9 },
    ]);
  });

  it("skips null or primitive wrap values and tries the next key", () => {
    expect(
      asJacksonArray({ First: null, Second: "not-a-row", Third: [{ id: 3 }] }, [
        "First",
        "Second",
        "Third",
      ]),
    ).toEqual([{ id: 3 }]);
  });

  it("treats a bare {empty} bean as empty only when it has no other keys", () => {
    expect(asJacksonArray({ empty: true }, ["Wrapped"])).toEqual([]);
    expect(asJacksonArray({ empty: false }, ["Wrapped"])).toEqual([]);
    expect(
      asJacksonArray({ empty: true, name: "loose" }, ["Wrapped"], (o) =>
        "name" in o,
      ),
    ).toEqual([{ empty: true, name: "loose" }]);
  });

  it("accepts a single item only when the item predicate matches", () => {
    const isItem = (o: Record<string, unknown>) => "id" in o;
    expect(asJacksonArray({ id: 5 }, ["Wrapped"], isItem)).toEqual([{ id: 5 }]);
    expect(asJacksonArray({ other: 5 }, ["Wrapped"], isItem)).toEqual([]);
    expect(asJacksonArray({ id: 5 }, ["Wrapped"])).toEqual([]);
  });

  it("returns [] for an unrecognized object", () => {
    expect(asJacksonArray({ unexpected: true }, ["Wrapped"])).toEqual([]);
  });
});

describe("normalizeSlotAssociations", () => {
  const assoc: SlotAssociationSummary = {
    contentTypeGuid: { stringValue: "0-2-301" },
    templateGuid: { stringValue: "0-10-1" },
  };

  it("passes through arrays", () => {
    expect(normalizeSlotAssociations([assoc])).toEqual([assoc]);
  });

  it("unwraps each supported JAXB envelope key", () => {
    for (const key of [
      "SlotAssociation",
      "SlotAssociationSummary",
      "associations",
      "Association",
    ]) {
      expect(normalizeSlotAssociations({ [key]: [assoc] })).toEqual([assoc]);
      expect(normalizeSlotAssociations({ [key]: assoc })).toEqual([assoc]);
    }
  });

  it("accepts a single association object identified by any identity key", () => {
    for (const key of [
      "contentTypeGuid",
      "templateGuid",
      "contentTypeName",
      "templateName",
      "contentTypeId",
      "templateId",
    ]) {
      const row = { [key]: "x" };
      expect(normalizeSlotAssociations(row)).toEqual([row]);
    }
  });

  it("returns [] for empty beans, unrecognized objects, and primitives", () => {
    expect(normalizeSlotAssociations({ empty: true })).toEqual([]);
    expect(normalizeSlotAssociations({ unrelated: "x" })).toEqual([]);
    expect(normalizeSlotAssociations("nope")).toEqual([]);
    expect(normalizeSlotAssociations(7)).toEqual([]);
    expect(normalizeSlotAssociations(null)).toEqual([]);
    expect(normalizeSlotAssociations(undefined)).toEqual([]);
  });
});

describe("normalizeSlotDesignGaps", () => {
  const gap = { code: "SLOT_CREATE_DELETE", message: "unsupported" };

  it("normalizes arrays, envelopes, and single gap rows", () => {
    expect(normalizeSlotDesignGaps([gap])).toEqual([gap]);
    expect(normalizeSlotDesignGaps({ DesignGap: [gap] })).toEqual([gap]);
    expect(normalizeSlotDesignGaps({ designGap: gap })).toEqual([gap]);
    expect(normalizeSlotDesignGaps({ designGaps: [gap] })).toEqual([gap]);
    expect(normalizeSlotDesignGaps(gap)).toEqual([gap]);
    expect(normalizeSlotDesignGaps({ message: "only message" })).toEqual([
      { message: "only message" },
    ]);
  });

  it("returns [] for empty beans and non-object payloads", () => {
    expect(normalizeSlotDesignGaps({ empty: true })).toEqual([]);
    expect(normalizeSlotDesignGaps({ unrelated: true })).toEqual([]);
    expect(normalizeSlotDesignGaps(null)).toEqual([]);
  });

  it("coerces legacy strings to { message } at the wire boundary (#9073)", () => {
    expect(normalizeSlotDesignGaps("legacy string")).toEqual([{ message: "legacy string" }]);
    expect(normalizeSlotDesignGaps(["legacy", gap])).toEqual([{ message: "legacy" }, gap]);
    expect(normalizeSlotDesignGaps({ DesignGap: "legacy" })).toEqual([{ message: "legacy" }]);
    expect(normalizeSlotDesignGaps("   ")).toEqual([]);
  });
});

describe("normalizeSlotStringMap", () => {
  it("returns {} for nullish, arrays, and primitives", () => {
    expect(normalizeSlotStringMap(null)).toEqual({});
    expect(normalizeSlotStringMap(undefined)).toEqual({});
    expect(normalizeSlotStringMap(["a"])).toEqual({});
    expect(normalizeSlotStringMap("text")).toEqual({});
  });

  it("coerces flat primitive maps to strings and skips nested objects/nulls", () => {
    expect(
      normalizeSlotStringMap({
        a: "one",
        b: 2,
        c: false,
        d: null,
        nested: { value: 1 },
      }),
    ).toEqual({ a: "one", b: "2", c: "false" });
  });

  it("unwraps JAXB entry arrays with {key,value} rows", () => {
    expect(
      normalizeSlotStringMap({
        entry: [
          { key: "a", value: "one" },
          { key: "b", value: 2 },
          { key: "c", value: { $: "dollar" } },
          { key: "d", value: { $: null } },
          { key: "e", value: { nested: "dropped" } },
          { key: "f", value: null },
          { value: "no-key" },
          "not-an-entry",
          { key: null, value: "null-key" },
        ],
      }),
    ).toEqual({ a: "one", b: "2", c: "dollar", d: "", e: "", f: "" });
  });

  it("unwraps a single JAXB entry object", () => {
    expect(
      normalizeSlotStringMap({ entry: { key: "name", value: "value" } }),
    ).toEqual({ name: "value" });
  });

  it("returns {} when entry is neither an entry object nor an array", () => {
    expect(normalizeSlotStringMap({ entry: "bogus" })).toEqual({});
  });
});

describe("slotAssociationsEqual", () => {
  const byName: SlotAssociationSummary = {
    contentTypeName: "percPage",
    templateName: "snipList",
  };

  it("matches by trimmed case-insensitive names, order-sensitively", () => {
    expect(slotAssociationsEqual([byName], [byName])).toBe(true);
    expect(
      slotAssociationsEqual(
        [{ contentTypeName: " PercPage ", templateName: "SNIPLIST" }],
        [byName],
      ),
    ).toBe(true);
    expect(slotAssociationsEqual([byName], [])).toBe(false);
    expect(slotAssociationsEqual([byName], [byName, byName])).toBe(false);
  });

  it("is order-sensitive", () => {
    const a: SlotAssociationSummary = {
      contentTypeName: "A",
      templateName: "T1",
    };
    const b: SlotAssociationSummary = {
      contentTypeName: "B",
      templateName: "T2",
    };
    expect(slotAssociationsEqual([a, b], [b, a])).toBe(false);
  });

  it("falls back to guid identity when names are absent", () => {
    const g1: SlotAssociationSummary = {
      contentTypeGuid: { stringValue: "0-2-301" },
      templateGuid: { uuid: 17 },
    };
    const g2: SlotAssociationSummary = {
      contentTypeGuid: { stringValue: "0-2-301" },
      templateGuid: { uuid: 17 },
    };
    expect(slotAssociationsEqual([g1], [g2])).toBe(true);
    expect(
      slotAssociationsEqual(
        [g1],
        [
          {
            contentTypeGuid: { stringValue: "0-2-999" },
            templateGuid: { uuid: 17 },
          },
        ],
      ),
    ).toBe(false);
  });

  it("prefers the name over the guid when both are present", () => {
    expect(
      slotAssociationsEqual(
        [
          {
            contentTypeName: "percPage",
            contentTypeGuid: { stringValue: "0-2-301" },
            templateName: "snipList",
          },
        ],
        [
          {
            contentTypeName: "percPage",
            contentTypeGuid: { stringValue: "0-2-999" },
            templateName: "snipList",
          },
        ],
      ),
    ).toBe(true);
  });

  it("rejects nullish rows even when lengths match", () => {
    const withHole = [byName] as unknown as SlotAssociationSummary[];
    withHole.push(undefined as unknown as SlotAssociationSummary);
    expect(
      slotAssociationsEqual(withHole, [
        byName,
        { contentTypeName: "other" },
      ]),
    ).toBe(false);
  });

  it("treats two empty association lists as equal", () => {
    expect(slotAssociationsEqual([], [])).toBe(true);
  });
});

describe("buildSlotUpdateBody", () => {
  const baseInitial: SlotDetail = {
    name: "rffList",
    label: "List",
    description: "desc",
    slotType: "Regular",
    finderName: "sys_Finder",
    relationshipName: "sys_Rel",
    finderArguments: { max: "10" },
    associations: [
      {
        contentTypeGuid: { stringValue: "0-2-301" },
        templateGuid: { stringValue: "0-10-1" },
      },
    ],
  };

  function bodyFor(overrides: Partial<Parameters<typeof buildSlotUpdateBody>[0]> = {}) {
    return buildSlotUpdateBody({
      label: "  List  ",
      description: "  desc  ",
      associations: [
        {
          contentTypeGuid: { stringValue: "0-2-301" },
          templateGuid: { stringValue: "0-10-1" },
        },
      ],
      finderName: "sys_Finder",
      relationshipName: "sys_Rel",
      finderArguments: { max: "10" },
      initial: baseInitial,
      ...overrides,
    });
  }

  it("trims label/description and omits unchanged fields", () => {
    expect(bodyFor()).toEqual({ label: "List", description: "desc" });
  });

  it("omits unchanged finder/relationship/arguments and associations", () => {
    const body = bodyFor();
    expect(slotFinderWriteRequested(body)).toBe(false);
    expect(slotAssociationWriteRequested(body)).toBe(false);
  });

  it("includes name only when the trimmed value differs", () => {
    expect(bodyFor({ name: "rffList" }).name).toBeUndefined();
    expect(bodyFor({ name: "  rffList " }).name).toBeUndefined();
    expect(bodyFor({ name: " rffList2 " }).name).toBe("rffList2");
  });

  it("normalizes slotType to uppercase and includes it only when changed", () => {
    expect(bodyFor({ slotType: "regular" }).slotType).toBeUndefined();
    expect(bodyFor({ slotType: " local " }).slotType).toBe("LOCAL");
    expect(bodyFor({ slotType: "   " }).slotType).toBeUndefined();
  });

  it("compares associations against normalized initial rows", () => {
    const initialInEnvelope: SlotDetail = {
      ...baseInitial,
      associations: {
        SlotAssociation: [
          {
            contentTypeGuid: { stringValue: "0-2-301" },
            templateGuid: { stringValue: "0-10-1" },
          },
        ],
      } as unknown as SlotAssociationSummary[],
    };
    expect(bodyFor({ initial: initialInEnvelope }).associations).toBeUndefined();
  });

  it("maps changed associations for the wire, dropping blank and label fields", () => {
    const body = bodyFor({
      associations: [
        {
          contentTypeGuid: { stringValue: "0-2-301", uuid: 99 },
          contentTypeLabel: "Page",
          templateGuid: { uuid: 4 },
          templateName: "snipList",
          templateLabel: "Snippet",
        },
      ],
    });
    expect(body.associations).toEqual([
      {
        templateName: "snipList",
        contentTypeGuid: { stringValue: "0-2-301" },
        templateGuid: { uuid: 4 },
      },
    ]);
    expect(slotAssociationWriteRequested(body)).toBe(true);
  });

  it("sends an empty associations list to clear associations", () => {
    const body = bodyFor({ associations: [] });
    expect(body.associations).toEqual([]);
    expect(slotAssociationWriteRequested(body)).toBe(true);
  });

  it("includes finderName/relationshipName when changed and supports clearing", () => {
    const renamed = bodyFor({ finderName: " otherFinder " });
    expect(renamed.finderName).toBe("otherFinder");
    expect(slotFinderWriteRequested(renamed)).toBe(true);

    const cleared = bodyFor({ relationshipName: "  " });
    expect(cleared.relationshipName).toBe("");
    expect(slotFinderWriteRequested(cleared)).toBe(true);
  });

  it("compares finderArguments after normalization and supports clearing", () => {
    expect(
      bodyFor({ finderArguments: { max: 10 } as unknown as Record<string, string> })
        .finderArguments,
    ).toBeUndefined();

    const cleared = bodyFor({ finderArguments: {} });
    expect(cleared.finderArguments).toEqual({});
    expect(slotFinderWriteRequested(cleared)).toBe(true);

    const added = bodyFor({ finderArguments: { max: "10", extra: "x" } });
    expect(added.finderArguments).toEqual({ max: "10", extra: "x" });
  });

  it("omits unchanged slotLayout/slotStyles drafts (#9922)", () => {
    const initial: SlotDetail = {
      ...baseInitial,
      slotLayout: { schemaVersion: 1, orientation: "vertical", columns: 2 },
      slotStyles: { schemaVersion: 1, rootclass: "hero" },
    };
    const body = bodyFor({
      initial,
      slotLayoutDraft: {
        orientation: "vertical",
        columns: "2",
        maxItems: "",
        emptyState: "",
        wrapperClassPolicy: "",
      },
      slotStylesDraft: { rootclass: "hero", itemclass: "" },
    });
    expect(body.slotLayout).toBeUndefined();
    expect(body.slotStyles).toBeUndefined();
    expect(slotLayoutStylesWriteRequested(body)).toBe(false);
  });

  it("sends changed slotLayout/slotStyles drafts as schemaVersion maps (#9922)", () => {
    const initial: SlotDetail = {
      ...baseInitial,
      slotLayout: { schemaVersion: 1, orientation: "vertical" },
      slotStyles: { schemaVersion: 1, rootclass: "hero", itemclass: "card" },
    };
    const body = bodyFor({
      initial,
      slotLayoutDraft: {
        orientation: "horizontal",
        columns: "3",
        maxItems: "",
        emptyState: "",
        wrapperClassPolicy: "",
      },
      slotStylesDraft: { rootclass: "hero wide", itemclass: "card" },
    });
    expect(body.slotLayout).toEqual({
      schemaVersion: 1,
      orientation: "horizontal",
      columns: "3",
    });
    expect(body.slotStyles).toEqual({
      schemaVersion: 1,
      rootclass: "hero wide",
      itemclass: "card",
    });
    expect(slotLayoutStylesWriteRequested(body)).toBe(true);
  });

  it("sends schema-only maps when drafts are cleared to defaults (#9922)", () => {
    const initial: SlotDetail = {
      ...baseInitial,
      slotLayout: { schemaVersion: 1, orientation: "vertical" },
      slotStyles: { schemaVersion: 1, rootclass: "hero" },
    };
    const body = bodyFor({
      initial,
      slotLayoutDraft: {
        orientation: "",
        columns: "",
        maxItems: "",
        emptyState: "",
        wrapperClassPolicy: "",
      },
      slotStylesDraft: { rootclass: "", itemclass: "" },
    });
    expect(body.slotLayout).toEqual({ schemaVersion: 1 });
    expect(body.slotStyles).toEqual({ schemaVersion: 1 });
    expect(slotLayoutStylesWriteRequested(body)).toBe(true);
  });

  it("normalizes initial finderArguments envelopes before comparing", () => {
    const initial: SlotDetail = {
      ...baseInitial,
      finderArguments: {
        entry: [{ key: "max", value: "10" }],
      } as unknown as Record<string, string>,
    };
    expect(bodyFor({ initial }).finderArguments).toBeUndefined();
  });
});

describe("write-request predicates", () => {
  it("reports finder writes for each finder field independently", () => {
    expect(slotFinderWriteRequested({})).toBe(false);
    expect(slotFinderWriteRequested({ finderName: "f" })).toBe(true);
    expect(slotFinderWriteRequested({ relationshipName: "" })).toBe(true);
    expect(slotFinderWriteRequested({ finderArguments: {} })).toBe(true);
    expect(slotAssociationWriteRequested({})).toBe(false);
    expect(slotAssociationWriteRequested({ label: "x" })).toBe(false);
    expect(slotAssociationWriteRequested({ associations: [] })).toBe(true);
  });

  it("reports layout/styles writes per field (#9922)", () => {
    expect(slotLayoutStylesWriteRequested({})).toBe(false);
    expect(slotLayoutStylesWriteRequested({ slotLayout: { schemaVersion: 1 } })).toBe(true);
    expect(slotLayoutStylesWriteRequested({ slotStyles: { schemaVersion: 1 } })).toBe(true);
  });
});
