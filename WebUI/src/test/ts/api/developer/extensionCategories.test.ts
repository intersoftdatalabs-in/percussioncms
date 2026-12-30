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
  EXTENSION_CATEGORY_MAX_LENGTH,
  UNCATEGORIZED_EXTENSION_FILTER,
  extensionCategorySuggestions,
  extensionMatchesCategory,
  hasUncategorizedExtensions,
  isValidExtensionCategory,
  normalizeExtensionCategory,
} from "../../../../main/ts/api/developer/extensionCategories";

describe("extensionCategories", () => {
  it("trims and normalizes categories", () => {
    expect(normalizeExtensionCategory("  workflow  ")).toBe("workflow");
    expect(normalizeExtensionCategory("")).toBe("");
    expect(normalizeExtensionCategory(null)).toBe("");
    expect(normalizeExtensionCategory(undefined)).toBe("");
  });

  it("accepts blank and safe tokens, rejects junk", () => {
    expect(isValidExtensionCategory("")).toBe(true);
    expect(isValidExtensionCategory("   ")).toBe(true);
    expect(isValidExtensionCategory("generic")).toBe(true);
    expect(isValidExtensionCategory("SlotContentFinder")).toBe(true);
    expect(isValidExtensionCategory("scheduledTask")).toBe(true);
    expect(isValidExtensionCategory("my_custom-1")).toBe(true);
    expect(isValidExtensionCategory(" c1 ")).toBe(true);
    expect(isValidExtensionCategory("has space")).toBe(false);
    expect(isValidExtensionCategory("a/b")).toBe(false);
    expect(isValidExtensionCategory("a\\b")).toBe(false);
    expect(isValidExtensionCategory("bad@char")).toBe(false);
    expect(isValidExtensionCategory("line\nbreak")).toBe(false);
    expect(isValidExtensionCategory("a".repeat(EXTENSION_CATEGORY_MAX_LENGTH + 1))).toBe(false);
    expect(isValidExtensionCategory("a".repeat(EXTENSION_CATEGORY_MAX_LENGTH))).toBe(true);
  });

  it("collects distinct sorted category suggestions and ignores blanks", () => {
    const items = [
      { category: "workflow" },
      { category: "" },
      { category: "  generic  " },
      { category: undefined },
      { category: "Workflow" },
      { category: "assembly" },
    ];
    expect(extensionCategorySuggestions(items)).toEqual(["assembly", "generic", "workflow"]);
    expect(extensionCategorySuggestions(null)).toEqual([]);
    expect(hasUncategorizedExtensions(items)).toBe(true);
    expect(hasUncategorizedExtensions([{ category: "generic" }])).toBe(false);
  });

  it("filters by all, category token (case-insensitive), and uncategorized sentinel", () => {
    const ext = { category: "SlotContentFinder" };
    expect(extensionMatchesCategory(ext, "")).toBe(true);
    expect(extensionMatchesCategory(ext, "SlotContentFinder")).toBe(true);
    expect(extensionMatchesCategory(ext, "slotcontentfinder")).toBe(true);
    expect(extensionMatchesCategory(ext, "Workflow")).toBe(false);
    expect(extensionMatchesCategory(ext, UNCATEGORIZED_EXTENSION_FILTER)).toBe(false);
    expect(extensionMatchesCategory({}, UNCATEGORIZED_EXTENSION_FILTER)).toBe(true);
    expect(extensionMatchesCategory({ category: "  " }, UNCATEGORIZED_EXTENSION_FILTER)).toBe(
      true,
    );
    expect(extensionMatchesCategory({}, "")).toBe(true);
  });
});
