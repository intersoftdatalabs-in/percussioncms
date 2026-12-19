/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { describe, expect, it } from "vitest";
import {
  addNestedFilterPredicate,
  addRootFilterPredicate,
  clientFilterGroupError,
  defaultNestedFilterGroup,
  isFilterUnaryOperator,
  nestedFilterGroup,
  parseSqlFunctionExpression,
  patchNestedFilterPredicate,
  patchRootFilterPredicate,
  removeNestedFilterPredicate,
  removeRootFilterPredicate,
  rootFilterPredicates,
  setNestedFilterOp,
  setRootFilterOp,
  SQL_FUNCTION_CATALOG,
  sqlFunctionLeft,
  buildSqlFunctionExpression,
} from "../../../main/ts/developer/pipelineFilterGroup";

describe("pipelineFilterGroup", () => {
  it("default nested group is valid", () => {
    expect(clientFilterGroupError(defaultNestedFilterGroup())).toBeNull();
  });

  it("accepts numeric wire literals without throwing (#8424)", () => {
    const g = defaultNestedFilterGroup();
    const nested = g.children?.[1];
    if (nested?.children?.[1]) {
      // Untyped IR JSON round-trips right=99 as a number, not a string.
      (nested.children[1] as { right?: unknown }).right = 99;
    }
    expect(clientFilterGroupError(g)).toBeNull();
  });

  it("rejects missing predicate column", () => {
    const g = defaultNestedFilterGroup();
    if (g.children?.[0]) g.children[0].left = "  ";
    expect(clientFilterGroupError(g)).toMatch(/column/i);
  });

  it("accepts COLLECTION IN predicate with values (#8351)", () => {
    const g = defaultNestedFilterGroup();
    const pred = g.children?.[0];
    if (pred) {
      pred.operator = "IN";
      pred.rightKind = "COLLECTION";
      pred.right = undefined;
      pred.rightValues = ["SKU-1", "SKU-9"];
    }
    expect(clientFilterGroupError(g)).toBeNull();
  });

  it("rejects COLLECTION without IN operator (#8351)", () => {
    const g = defaultNestedFilterGroup();
    const pred = g.children?.[0];
    if (pred) {
      pred.operator = "=";
      pred.rightKind = "COLLECTION";
      pred.rightValues = ["SKU-1"];
    }
    expect(clientFilterGroupError(g)).toMatch(/COLLECTION.*IN/i);
  });

  it("rejects COLLECTION with no values (#8351)", () => {
    const g = defaultNestedFilterGroup();
    const pred = g.children?.[0];
    if (pred) {
      pred.operator = "IN";
      pred.rightKind = "COLLECTION";
      pred.rightValues = [];
      pred.right = undefined;
    }
    expect(clientFilterGroupError(g)).toMatch(/COLLECTION/i);
  });

  it("accepts USER_CONTEXT and HEADER operands (#8351)", () => {
    const g = defaultNestedFilterGroup();
    const pred = g.children?.[0];
    if (pred) {
      pred.rightKind = "HEADER";
      pred.right = "X-QA-Sku";
    }
    expect(clientFilterGroupError(g)).toBeNull();
    if (pred) {
      pred.rightKind = "USER_CONTEXT";
      pred.right = "name";
    }
    expect(clientFilterGroupError(g)).toBeNull();
  });

  it("rejects unsupported CMS item status table (#8351)", () => {
    const g = defaultNestedFilterGroup();
    const pred = g.children?.[0];
    if (pred) {
      pred.rightKind = "CMS_ITEM_STATUS";
      pred.right = "BOGUS.COLUMN";
    }
    expect(clientFilterGroupError(g)).toMatch(/CMS item status/i);
  });

  it("rejects unsupported operators at authoring time (SEL-02, #8485)", () => {
    for (const bad of ["REGEXP", "===", "CONTAINS", "NOTLIKE"]) {
      const g = defaultNestedFilterGroup();
      const pred = g.children?.[0];
      if (pred) pred.operator = bad;
      expect(clientFilterGroupError(g), bad).toMatch(/operator/i);
    }
  });

  it("accepts the full product operator set (SEL-02, #8485)", () => {
    for (const op of ["=", "<>", "!=", "<", "<=", ">", ">=", "LIKE", "NOT LIKE"]) {
      const g = defaultNestedFilterGroup();
      const pred = g.children?.[0];
      if (pred) pred.operator = op;
      expect(clientFilterGroupError(g), op).toBeNull();
    }
    expect(isFilterUnaryOperator("IS NULL")).toBe(true);
    expect(isFilterUnaryOperator(" is  not null ")).toBe(true);
    expect(isFilterUnaryOperator("=")).toBe(false);
    const g = defaultNestedFilterGroup();
    const pred = g.children?.[0];
    if (pred) {
      pred.operator = "IS NULL";
      pred.right = undefined;
    }
    expect(clientFilterGroupError(g)).toBeNull();
  });

  it("unary operator ignores stale right-operand state (SEL-02, #8485 agy BLOCK)", () => {
    const g = defaultNestedFilterGroup();
    const pred = g.children?.[0];
    if (pred) {
      pred.operator = "IS NULL";
      pred.rightKind = "COLLECTION";
      pred.rightValues = ["SKU-1"];
      pred.right = undefined;
    }
    expect(clientFilterGroupError(g)).toBeNull();
    if (pred) {
      pred.rightKind = "CMS_ITEM_STATUS";
      pred.right = "BOGUS.COLUMN";
      pred.rightValues = undefined;
    }
    expect(clientFilterGroupError(g)).toBeNull();
    if (pred) {
      pred.rightKind = "LITERAL";
      pred.right = "abc";
      pred.valueType = "NUMBER";
    }
    expect(clientFilterGroupError(g)).toBeNull();
  });

  it("accepts a blank value only when omitWhenNull is set (SEL-04, #8485)", () => {
    const g = defaultNestedFilterGroup();
    const pred = g.children?.[0];
    if (pred) {
      pred.right = "";
      pred.omitWhenNull = true;
    }
    expect(clientFilterGroupError(g)).toBeNull();
    if (pred) pred.omitWhenNull = false;
    expect(clientFilterGroupError(g)).toMatch(/required/i);
  });

  it("add/patch/remove root predicates preserves every clause (SEL-01, #8485)", () => {
    let g = addRootFilterPredicate(defaultNestedFilterGroup());
    expect(rootFilterPredicates(g)).toHaveLength(2);
    g = patchRootFilterPredicate(g, 1, { left: "qty", operator: ">=", right: "10" });
    g = addRootFilterPredicate(g);
    g = patchRootFilterPredicate(g, 2, { left: "name", operator: "LIKE", right: "Wid%" });
    expect(rootFilterPredicates(g).map((p) => p.left)).toEqual(["sku", "qty", "name"]);
    expect(clientFilterGroupError(g)).toBeNull();
    g = removeRootFilterPredicate(g, 1);
    expect(rootFilterPredicates(g).map((p) => p.left)).toEqual(["sku", "name"]);
    // Removing the last root predicate is a no-op (group must keep >= 1 child).
    const single = removeRootFilterPredicate(g, 0);
    expect(rootFilterPredicates(removeRootFilterPredicate(single, 0))).toHaveLength(1);
    // Group ops switch without dropping children.
    expect(setRootFilterOp(g, "OR").op).toBe("OR");
    expect(rootFilterPredicates(setRootFilterOp(g, "OR"))).toHaveLength(2);
  });

  it("add/patch/remove nested predicates preserves siblings (SEL-01, #8485)", () => {
    let g = addNestedFilterPredicate(defaultNestedFilterGroup());
    expect(nestedFilterGroup(g).children).toHaveLength(3);
    g = patchNestedFilterPredicate(g, 2, { left: "qty", operator: "<", right: "50" });
    expect(nestedFilterGroup(g).children?.[2].operator).toBe("<");
    expect(clientFilterGroupError(g)).toBeNull();
    g = removeNestedFilterPredicate(g, 0);
    expect(nestedFilterGroup(g).children?.map((p) => p.right)).toEqual(["99", "50"]);
    expect(setNestedFilterOp(g, "AND").children?.length).toBe(2);
    expect(nestedFilterGroup(setNestedFilterOp(g, "AND")).op).toBe("AND");
  });

  it("rejects non-numeric NUMBER literal (#8351)", () => {
    const g = defaultNestedFilterGroup();
    const pred = g.children?.[0];
    if (pred) {
      pred.rightKind = "LITERAL";
      pred.right = "abc";
      pred.valueType = "NUMBER";
    }
    expect(clientFilterGroupError(g)).toMatch(/NUMBER/i);
  });

  it("accepts FUNCTION leftKind with allow-listed SQL function expressions (#8551)", () => {
    const g = defaultNestedFilterGroup();
    const pred = g.children?.[0];
    if (pred) {
      pred.leftKind = "FUNCTION";
      pred.left = "LOWER(name)";
      pred.operator = "=";
      pred.rightKind = "LITERAL";
      pred.right = "loopback widget";
    }
    expect(clientFilterGroupError(g)).toBeNull();
    if (pred) pred.left = "COALESCE(nickname, 'unknown')";
    expect(clientFilterGroupError(g)).toBeNull();
    if (pred) pred.left = "ROUND(amount, 2)";
    expect(clientFilterGroupError(g)).toBeNull();
  });

  it("rejects FUNCTION leftKind with injection, unknown functions, or bad arity (#8551)", () => {
    for (const bad of [
      "LOWER(name) OR 1=1",
      "EVIL(name)",
      "LOWER(name); DROP TABLE x",
      "LOWER(name, 'extra')",
      "COALESCE(name)",
      "ROUND(amount)",
      "ROUND(amount, 'x')",
      "ROUND(amount, 1.5)",
      "ROUND(amount, 11)",
      "ROUND(amount, -11)",
      "SUBSTRING(code, 1, 3)",
      "LOWER(1+1)",
      "COALESCE(name, UPPER('x'))",
      "LOWER(name) OR (1=1)",
      "",
    ]) {
      const g = defaultNestedFilterGroup();
      const pred = g.children?.[0];
      if (pred) {
        pred.leftKind = "FUNCTION";
        pred.left = bad;
      }
      expect(clientFilterGroupError(g), bad).toMatch(/SQL function/i);
    }
    const g = defaultNestedFilterGroup();
    const pred = g.children?.[0];
    if (pred) pred.leftKind = "PARAM";
    expect(clientFilterGroupError(g)).toMatch(/COLUMN or FUNCTION/i);
  });

  it("parses and builds SQL function expressions like the server catalog (#8551)", () => {
    expect(parseSqlFunctionExpression("lower(T.SKU)")).toEqual({
      name: "LOWER",
      column: "T.SKU",
      args: [],
    });
    expect(parseSqlFunctionExpression("COALESCE(nickname, 'o''brien')")).toEqual({
      name: "COALESCE",
      column: "nickname",
      args: ["'o''brien'"],
    });
    expect(parseSqlFunctionExpression("ROUND(amount, 2)")).toEqual({
      name: "ROUND",
      column: "amount",
      args: ["2"],
    });
    expect(parseSqlFunctionExpression("COALESCE(name, 'Unknown (legacy)')")).toEqual({
      name: "COALESCE",
      column: "name",
      args: ["'Unknown (legacy)'"],
    });
    expect(parseSqlFunctionExpression("ROUND(amount)")).toBeNull();
    expect(parseSqlFunctionExpression("ROUND(amount, 11)")).toBeNull();
    expect(parseSqlFunctionExpression("ROUND(amount, -10)")).toEqual({
      name: "ROUND",
      column: "amount",
      args: ["-10"],
    });
    expect(parseSqlFunctionExpression("LENGTH(name)")).toBeNull();
    expect(parseSqlFunctionExpression("LOWER(name) OR 1=1")).toBeNull();
    expect(SQL_FUNCTION_CATALOG.map((f) => f.name)).toContain("COALESCE");
    expect(buildSqlFunctionExpression("lower", "name")).toBe("LOWER(name)");
    expect(sqlFunctionLeft("sku", "LOWER")).toBe("LOWER(sku)");
    expect(sqlFunctionLeft("LOWER(sku)", "COALESCE")).toBe("COALESCE(sku, 'value')");
    expect(sqlFunctionLeft("UPPER(name)", "TRIM")).toBe("TRIM(name)");
  });
});
