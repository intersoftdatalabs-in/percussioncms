/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { describe, expect, it } from "vitest";
import {
  clientFilterGroupError,
  defaultNestedFilterGroup,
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
});
