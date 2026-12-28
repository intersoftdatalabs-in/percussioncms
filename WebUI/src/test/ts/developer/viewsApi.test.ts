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
  VIEW_DEFAULT_MAX_RESULTS,
  VIEW_MAX_RESULTS_LIMIT,
  VIEW_PARENT_CATEGORY_DEFAULT,
  VIEW_PARENT_CATEGORY_VALUES,
  VIEW_UNLIMITED_MAX_RESULTS,
  isValidViewMaxResultsText,
  isValidViewParentCategory,
  normalizeViewMaxResults,
  parseViewMaxResultsText,
  parseViewParentCategory,
  wrapViewDefForWire,
} from "../../../main/ts/api/developer/viewsApi";

describe("view write settings helpers (#9360)", () => {
  it("parses parentCategory 1–4 and rejects other values", () => {
    expect(VIEW_PARENT_CATEGORY_VALUES).toEqual([1, 2, 3, 4]);
    expect(VIEW_PARENT_CATEGORY_DEFAULT).toBe(1);
    expect(parseViewParentCategory(1)).toBe(1);
    expect(parseViewParentCategory("4")).toBe(4);
    expect(parseViewParentCategory(0)).toBeNull();
    expect(parseViewParentCategory(5)).toBeNull();
    expect(parseViewParentCategory("x")).toBeNull();
    expect(isValidViewParentCategory(2)).toBe(true);
    expect(isValidViewParentCategory(0)).toBe(false);
  });

  it("validates maximumResultSize as -1 unlimited or a positive integer", () => {
    expect(VIEW_UNLIMITED_MAX_RESULTS).toBe(-1);
    expect(VIEW_DEFAULT_MAX_RESULTS).toBe(100);
    expect(normalizeViewMaxResults(null)).toBe("");
    expect(normalizeViewMaxResults(undefined)).toBe("");
    expect(normalizeViewMaxResults(0)).toBe("");
    expect(normalizeViewMaxResults(" 0 ")).toBe("");
    expect(normalizeViewMaxResults(50)).toBe("50");
    expect(isValidViewMaxResultsText("")).toBe(true);
    expect(isValidViewMaxResultsText("   ")).toBe(true);
    expect(isValidViewMaxResultsText("100")).toBe(true);
    expect(isValidViewMaxResultsText("-1")).toBe(true);
    expect(isValidViewMaxResultsText("0")).toBe(false);
    expect(isValidViewMaxResultsText("-2")).toBe(false);
    expect(isValidViewMaxResultsText("abc")).toBe(false);
    expect(isValidViewMaxResultsText("1.5")).toBe(false);
    expect(VIEW_MAX_RESULTS_LIMIT).toBe(2_147_483_647);
    expect(isValidViewMaxResultsText("2147483647")).toBe(true);
    expect(isValidViewMaxResultsText("2147483648")).toBe(false);
    expect(isValidViewMaxResultsText("999999999999999999999")).toBe(false);
    expect(parseViewMaxResultsText("")).toBeUndefined();
    expect(parseViewMaxResultsText("250")).toBe(250);
    expect(parseViewMaxResultsText("-1")).toBe(-1);
  });

  it("wraps the new write settings under the ViewDef root", () => {
    expect(
      wrapViewDefForWire({
        name: "MyView",
        parentCategory: 3,
        maximumResultSize: -1,
        caseSensitive: true,
        userCustomizable: false,
        useExternalSearch: true,
      }),
    ).toEqual({
      ViewDef: {
        name: "MyView",
        parentCategory: 3,
        maximumResultSize: -1,
        caseSensitive: true,
        userCustomizable: false,
        useExternalSearch: true,
      },
    });
  });
});
