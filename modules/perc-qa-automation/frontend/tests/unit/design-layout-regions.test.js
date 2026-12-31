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

/**
 * Unit tests for the design-layout region-row selector helpers (#9616) — no
 * live CMS.
 */

"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  parseRegionIndexFromTestId,
  normalizeRegionRows,
  findAddedRegionRow,
} = require("../helpers/design-layout-regions");

describe("design-layout-regions selector helpers (#9616)", () => {
  it("parses the flattened row index from a region-id label test id", () => {
    assert.equal(parseRegionIndexFromTestId("design-layout-region-id-0"), 0);
    assert.equal(parseRegionIndexFromTestId("design-layout-region-id-12"), 12);
    assert.equal(parseRegionIndexFromTestId(" design-layout-region-id-3 "), 3);
  });

  it("rejects non region-id label test ids", () => {
    assert.equal(parseRegionIndexFromTestId("design-layout-region-0"), -1);
    assert.equal(parseRegionIndexFromTestId("design-layout-region-id-x"), -1);
    assert.equal(parseRegionIndexFromTestId("design-layout-region-id-"), -1);
    assert.equal(parseRegionIndexFromTestId(""), -1);
    assert.equal(parseRegionIndexFromTestId(null), -1);
  });

  it("normalizes and trims DOM rows, dropping non-label rows", () => {
    assert.deepEqual(
      normalizeRegionRows([
        { testId: "design-layout-region-id-0", id: " perc.base " },
        { testId: "design-layout-region-something-else", id: "ignored" },
        { testId: "design-layout-region-id-1", id: "region2" },
      ]),
      [
        { testId: "design-layout-region-id-0", id: "perc.base", index: 0 },
        { testId: "design-layout-region-id-1", id: "region2", index: 1 },
      ],
    );
  });

  it("finds the new row when the added region is the last flattened row", () => {
    const before = [
      { testId: "design-layout-region-id-0", id: "perc.base" },
      { testId: "design-layout-region-id-1", id: "region1" },
    ];
    const after = [
      ...before,
      { testId: "design-layout-region-id-2", id: "region2" },
    ];
    assert.deepEqual(findAddedRegionRow(before, after), {
      testId: "design-layout-region-id-2",
      index: 2,
      id: "region2",
    });
  });

  it("finds the new row when the added region is not the last row", () => {
    const before = [
      { testId: "design-layout-region-id-0", id: "perc.base" },
      { testId: "design-layout-region-id-1", id: "region1" },
    ];
    const after = [
      before[0],
      { testId: "design-layout-region-id-1", id: "region2" },
      { testId: "design-layout-region-id-2", id: "region1" },
    ];
    assert.deepEqual(findAddedRegionRow(before, after), {
      testId: "design-layout-region-id-1",
      index: 1,
      id: "region2",
    });
  });

  it("returns null until exactly one new region id appears", () => {
    const before = [{ testId: "design-layout-region-id-0", id: "perc.base" }];
    assert.equal(findAddedRegionRow(before, before), null);
    assert.equal(
      findAddedRegionRow(before, [
        ...before,
        { testId: "design-layout-region-id-1", id: "region1" },
        { testId: "design-layout-region-id-2", id: "region2" },
      ]),
      null,
    );
  });

  it("does not treat a re-rendered existing id as newly added", () => {
    const before = [
      { testId: "design-layout-region-id-0", id: "perc.base" },
      { testId: "design-layout-region-id-1", id: "region1" },
    ];
    const reordered = [
      { testId: "design-layout-region-id-0", id: "region1" },
      { testId: "design-layout-region-id-1", id: "perc.base" },
    ];
    assert.equal(findAddedRegionRow(before, reordered), null);
  });

  it("returns null for missing or non-array snapshots", () => {
    assert.equal(findAddedRegionRow(null, undefined), null);
    assert.equal(findAddedRegionRow([], [{ testId: "bad", id: "region1" }]), null);
  });
});
