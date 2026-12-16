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
  formatCheckboxTreeValue,
  orderedCheckboxTreeValue,
  parseCheckboxTreeValue,
} from "../../../main/ts/editor/checkboxTreeField";
import type { CategoryNode } from "../../../main/ts/workflowAdmin/category/CategoriesSection";

function node(id: string, selectable: boolean, children: CategoryNode[] = []): CategoryNode {
  return { id, title: id, selectable, childNodes: children };
}

describe("checkbox tree value codec (#8341)", () => {
  it("accepts the legacy comma and semicolon delimiters", () => {
    expect(parseCheckboxTreeValue("a;b;c")).toEqual(["a", "b", "c"]);
    expect(parseCheckboxTreeValue("a,b, c")).toEqual(["a", "b", "c"]);
    expect(parseCheckboxTreeValue("")).toEqual([]);
    expect(parseCheckboxTreeValue(undefined)).toEqual([]);
  });

  it("serializes with the applet's semicolon format", () => {
    expect(formatCheckboxTreeValue(["a", "b"])).toBe("a;b");
    expect(formatCheckboxTreeValue([])).toBe("");
  });

  it("orders the selection by tree walk and keeps ids the tree lost", () => {
    const tree = [
      node("root", false, [node("one", true), node("two", true)]),
      node("three", true),
    ];
    expect(orderedCheckboxTreeValue(tree, new Set(["three", "two"]))).toBe("two;three");
    // A stored value for a deleted/hidden node survives an edit.
    expect(orderedCheckboxTreeValue(tree, new Set(["gone", "one"]))).toBe("one;gone");
  });
});
