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
});
