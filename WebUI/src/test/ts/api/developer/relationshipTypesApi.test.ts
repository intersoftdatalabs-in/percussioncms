/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import * as client from "../../../../main/ts/api/client";
import {
  RELATIONSHIP_TYPE_DESIGN_GAPS,
  RELATIONSHIP_TYPE_ROOT,
  coerceCloneOverrides,
  coerceEffects,
  coerceObjectList,
  coerceStringList,
  createRelationshipType,
  deleteRelationshipType,
  getRelationshipTypeDetail,
  isRelationshipTypeWriteReady,
  isSystemRelationshipType,
  isValidRelationshipTypeName,
  listRelationshipTypes,
  updateRelationshipType,
  wrapRelationshipTypeForWire,
} from "../../../../main/ts/api/developer/relationshipTypesApi";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("relationshipTypesApi helpers", () => {
  it("wraps write body under RelationshipType root", () => {
    expect(wrapRelationshipTypeForWire({ name: "A", category: "rs_generic" })).toEqual({
      [RELATIONSHIP_TYPE_ROOT]: { name: "A", category: "rs_generic" },
    });
  });

  it("validates names like the REST adaptor", () => {
    expect(isValidRelationshipTypeName("MyUserRel")).toBe(true);
    // Leading/trailing whitespace is trimmed before validation (requireValidName).
    expect(isValidRelationshipTypeName(" bad")).toBe(true);
    expect(isValidRelationshipTypeName("has space")).toBe(false);
    expect(isValidRelationshipTypeName("star*")).toBe(false);
    expect(isValidRelationshipTypeName("pct%")).toBe(false);
    expect(isValidRelationshipTypeName("a/b")).toBe(false);
    expect(isValidRelationshipTypeName("")).toBe(false);
  });

  it("requires category or copyFrom on create", () => {
    expect(
      isRelationshipTypeWriteReady({
        isNew: true,
        name: "MyUserRel",
        category: "",
        copyFrom: "",
      }),
    ).toBe(false);
    expect(
      isRelationshipTypeWriteReady({
        isNew: true,
        name: "MyUserRel",
        category: "rs_generic",
        copyFrom: "",
      }),
    ).toBe(true);
    expect(
      isRelationshipTypeWriteReady({
        isNew: true,
        name: "MyUserRel",
        category: "",
        copyFrom: "ActiveAssembly",
      }),
    ).toBe(true);
    expect(
      isRelationshipTypeWriteReady({
        isNew: false,
        name: "",
        category: "",
        copyFrom: "",
      }),
    ).toBe(true);
  });

  it("detects system types for chrome immutability", () => {
    expect(isSystemRelationshipType({ systemType: true, userType: false })).toBe(true);
    expect(isSystemRelationshipType({ systemType: false, userType: true })).toBe(false);
    expect(isSystemRelationshipType({ type: "system" })).toBe(true);
    expect(isSystemRelationshipType(null)).toBe(false);
  });

  it("omits create/update/delete, cloning-override, and effect-condition from remaining design gaps", () => {
    const text = RELATIONSHIP_TYPE_DESIGN_GAPS.map((g) =>
      typeof g === "string" ? g : `${g.code ?? ""} ${g.message ?? ""}`,
    ).join(" ");
    expect(text).not.toMatch(/create|update|delete/i);
    expect(text).not.toMatch(/cloning field override/i);
    expect(text).not.toMatch(/effect condition/i);
    expect(RELATIONSHIP_TYPE_DESIGN_GAPS).toEqual([]);
  });
});

describe("relationshipTypesApi REST", () => {
  it("listRelationshipTypes unwraps array envelopes", async () => {
    const spy = vi.spyOn(client, "get").mockResolvedValue({
      RelationshipType: [{ name: "A" }, { name: "B" }],
    });
    const list = await listRelationshipTypes();
    expect(list.map((t) => t.name)).toEqual(["A", "B"]);
    spy.mockRestore();
  });

  it("getRelationshipTypeDetail unwraps and fills gaps", async () => {
    const spy = vi.spyOn(client, "get").mockResolvedValue({
      RelationshipType: { name: "rs_folder" },
    });
    const detail = await getRelationshipTypeDetail("rs_folder");
    expect(detail.name).toBe("rs_folder");
    expect(detail.designGaps).toEqual(RELATIONSHIP_TYPE_DESIGN_GAPS);
    spy.mockRestore();
  });

  it("coerces a JAXB single designGaps string and cloneOverrides object", async () => {
    expect(coerceStringList("Effect condition only")).toEqual(["Effect condition only"]);
    expect(
      coerceObjectList({ fieldName: "sys_title", extensionRef: "Java/x" }),
    ).toEqual([{ fieldName: "sys_title", extensionRef: "Java/x" }]);
    const spy = vi.spyOn(client, "get").mockResolvedValue({
      RelationshipType: {
        name: "ActiveAssembly",
        designGaps:
          "Effect condition and execution-context edit not supported via this API",
        cloneOverrides: {
          fieldName: "sys_title",
          extensionRef: "Java/global/percussion/generic/sys_Literal",
        },
        effects: { name: "rs_touchparent" },
      },
    });
    const detail = await getRelationshipTypeDetail("ActiveAssembly");
    expect(detail.designGaps).toEqual([
      { message: "Effect condition and execution-context edit not supported via this API" },
    ]);
    expect(Array.isArray(detail.designGaps) && detail.designGaps.map).toBeTypeOf("function");
    expect(detail.cloneOverrides).toEqual([
      {
        fieldName: "sys_title",
        extensionRef: "Java/global/percussion/generic/sys_Literal",
        extensionParams: [],
        conditions: [],
      },
    ]);
    expect(detail.effects).toEqual([
      { name: "rs_touchparent", conditions: [], executionContexts: [], functionParams: [] },
    ]);
    spy.mockRestore();
  });

  it("keeps structured designGaps and promotes a singular gap object", async () => {
    const gap = { code: "RT_DESIGN_GAP", message: "Structured gap" };
    const spy = vi.spyOn(client, "get").mockResolvedValue({
      RelationshipType: { name: "ActiveAssembly", designGaps: gap },
    });
    const detail = await getRelationshipTypeDetail("ActiveAssembly");
    expect(detail.designGaps).toEqual([gap]);
    spy.mockRestore();
  });

  it("does not invent a phantom cloneOverrides row from JAXB empty collections (#4527)", async () => {
    expect(coerceCloneOverrides({})).toEqual([]);
    expect(coerceCloneOverrides({ empty: true })).toEqual([]);
    expect(coerceCloneOverrides({ RelationshipTypeCloneOverride: [] })).toEqual([]);
    expect(coerceCloneOverrides({ RelationshipTypeCloneOverride: {} })).toEqual([]);
    expect(coerceCloneOverrides({ relationshipTypeCloneOverride: {} })).toEqual([]);
    expect(coerceObjectList({})).toEqual([]);
    const spy = vi.spyOn(client, "get").mockResolvedValue({
      RelationshipType: {
        name: "MyUserRel",
        cloneOverrides: { RelationshipTypeCloneOverride: [] },
      },
    });
    const detail = await getRelationshipTypeDetail("MyUserRel");
    expect(detail.cloneOverrides).toEqual([]);
    spy.mockRestore();
  });

  it("preserves cloneOverrides:[] on wrapped PUT body (#4527)", () => {
    expect(
      wrapRelationshipTypeForWire({
        name: "MyUserRel",
        cloneOverrides: [],
      }),
    ).toEqual({
      [RELATIONSHIP_TYPE_ROOT]: { name: "MyUserRel", cloneOverrides: [] },
    });
  });

  it("createRelationshipType posts wrapped body", async () => {
    const spy = vi.spyOn(client, "post").mockResolvedValue({
      RelationshipType: { name: "MyUserRel", userType: true },
    });
    const created = await createRelationshipType({
      name: "MyUserRel",
      category: "rs_generic",
    });
    expect(spy).toHaveBeenCalledWith(
      expect.any(String),
      wrapRelationshipTypeForWire({ name: "MyUserRel", category: "rs_generic" }),
    );
    expect(created.name).toBe("MyUserRel");
    spy.mockRestore();
  });

  it("updateRelationshipType puts wrapped body", async () => {
    const serverGaps = [{ code: "RT_SERVER_GAP", message: "server-gap" }];
    const spy = vi.spyOn(client, "put").mockResolvedValue({
      name: "MyUserRel",
      label: "Updated",
      designGaps: serverGaps,
    });
    const updated = await updateRelationshipType("MyUserRel", {
      label: "Updated",
      allowCloning: true,
    });
    expect(spy.mock.calls[0][0]).toContain("MyUserRel");
    expect(updated.label).toBe("Updated");
    expect(updated.designGaps).toEqual(serverGaps);
    spy.mockRestore();
  });

  it("deleteRelationshipType calls del", async () => {
    const spy = vi.spyOn(client, "del").mockResolvedValue(undefined);
    await deleteRelationshipType("MyUserRel");
    expect(spy.mock.calls[0][0]).toContain("MyUserRel");
    spy.mockRestore();
  });

  it("coerces effect functionParams and clone override conditions (#7920)", () => {
    expect(
      coerceEffects([
        {
          extensionRef: "Java/x",
          functionParams: "p1",
          conditions: { variable: "sys_title", operator: "=", value: "yes" },
        },
      ]),
    ).toEqual([
      {
        extensionRef: "Java/x",
        functionParams: ["p1"],
        conditions: [{ variable: "sys_title", operator: "=", value: "yes" }],
        executionContexts: [],
      },
    ]);
    // Empty/whitespace singleton params are real values: preserved verbatim.
    expect(
      coerceEffects([{ extensionRef: "Java/x", functionParams: "" }])[0]?.functionParams,
    ).toEqual([""]);
    expect(
      coerceEffects([{ extensionRef: "Java/x", functionParams: " " }])[0]?.functionParams,
    ).toEqual([" "]);
    // Boolean connectors survive the coerce.
    expect(
      coerceEffects([
        {
          extensionRef: "Java/x",
          conditions: [
            { variable: "a", operator: "=", value: "1", booleanOperator: "OR" },
            { variable: "b", operator: "=", value: "2" },
          ],
        },
      ])[0]?.conditions,
    ).toEqual([
      { variable: "a", operator: "=", value: "1", booleanOperator: "OR" },
      { variable: "b", operator: "=", value: "2" },
    ]);
    expect(
      coerceCloneOverrides([
        {
          fieldName: "sys_title",
          extensionRef: "Java/x",
          conditions: [{ variable: "sys_title", operator: "=", value: "yes" }],
        },
      ]),
    ).toEqual([
      {
        fieldName: "sys_title",
        extensionRef: "Java/x",
        extensionParams: [],
        conditions: [{ variable: "sys_title", operator: "=", value: "yes" }],
      },
    ]);
  });
});
