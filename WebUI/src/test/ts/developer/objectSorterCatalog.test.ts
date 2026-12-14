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
  contentTypeSorterRow,
  keywordSorterRow,
  slotSorterRow,
  templateSorterRow,
  workflowSorterRow,
} from "../../../main/ts/developer/objectSorterCatalog";

describe("objectSorterCatalog row mapping", () => {
  it("maps a content type to name/label/id", () => {
    expect(
      contentTypeSorterRow({ name: "percPage", label: "Page" }),
    ).toEqual({ id: "percPage", name: "percPage", label: "Page" });
  });

  it("falls back to the name when a content type has no label", () => {
    expect(contentTypeSorterRow({ name: "percPage" })).toEqual({
      id: "percPage",
      name: "percPage",
      label: "percPage",
    });
  });

  it("maps a template with templateName/templateLabel", () => {
    expect(
      templateSorterRow({ templateName: "snTitle", templateLabel: "Title" }),
    ).toEqual({ id: "snTitle", name: "snTitle", label: "Title" });
  });

  it("maps a slot and falls back to the guid when name is absent", () => {
    expect(slotSorterRow({ name: "slHeader", label: "Header" })).toEqual({
      id: "slHeader",
      name: "slHeader",
      label: "Header",
    });
    expect(slotSorterRow({ guid: { stringValue: "guid-1" } })).toEqual({
      id: "guid-1",
      name: "",
      label: "",
    });
  });

  it("maps a keyword and prefers value for the stable id", () => {
    expect(
      keywordSorterRow({ value: "color", label: "Color" }),
    ).toEqual({ id: "color", name: "color", label: "Color" });
  });

  it("maps a workflow", () => {
    expect(workflowSorterRow({ workflowName: "Standard" })).toEqual({
      id: "Standard",
      name: "Standard",
      label: "Standard",
    });
  });
});
