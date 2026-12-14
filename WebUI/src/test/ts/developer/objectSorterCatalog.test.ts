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

import { beforeEach, describe, expect, it, vi } from "vitest";
import * as contentTypesApi from "../../../main/ts/api/developer/contentTypesApi";
import * as assemblyApi from "../../../main/ts/api/developer/assemblyApi";
import * as keywordsApi from "../../../main/ts/api/developer/keywordsApi";
import * as workflowsApi from "../../../main/ts/api/developer/workflowsApi";
import {
  contentTypeSorterRow,
  keywordSorterRow,
  loadObjectSorterCatalog,
  slotSorterRow,
  templateSorterRow,
  workflowSorterRow,
} from "../../../main/ts/developer/objectSorterCatalog";

vi.mock("../../../main/ts/api/developer/contentTypesApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/contentTypesApi")>();
  return { ...actual, listContentTypes: vi.fn() };
});

vi.mock("../../../main/ts/api/developer/assemblyApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/assemblyApi")>();
  return {
    ...actual,
    listTemplates: vi.fn(),
    listSlots: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/keywordsApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/keywordsApi")>();
  return { ...actual, listKeywords: vi.fn() };
});

vi.mock("../../../main/ts/api/developer/workflowsApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/workflowsApi")>();
  return { ...actual, listWorkflows: vi.fn() };
});

const listContentTypes = contentTypesApi.listContentTypes as ReturnType<typeof vi.fn>;
const listTemplates = assemblyApi.listTemplates as ReturnType<typeof vi.fn>;
const listSlots = assemblyApi.listSlots as ReturnType<typeof vi.fn>;
const listKeywords = keywordsApi.listKeywords as ReturnType<typeof vi.fn>;
const listWorkflows = workflowsApi.listWorkflows as ReturnType<typeof vi.fn>;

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
    expect(keywordSorterRow({ value: "color", label: "Color" })).toEqual({
      id: "color",
      name: "color",
      label: "Color",
    });
  });

  it("maps a workflow", () => {
    expect(workflowSorterRow({ workflowName: "Standard" })).toEqual({
      id: "Standard",
      name: "Standard",
      label: "Standard",
    });
  });
});

describe("loadObjectSorterCatalog dispatch", () => {
  beforeEach(() => {
    listContentTypes.mockReset();
    listTemplates.mockReset();
    listSlots.mockReset();
    listKeywords.mockReset();
    listWorkflows.mockReset();
  });

  it("reads the content-types catalog (default)", async () => {
    listContentTypes.mockResolvedValue([{ name: "percPage", label: "Page" }]);
    await expect(loadObjectSorterCatalog("contentTypes")).resolves.toEqual([
      { id: "percPage", name: "percPage", label: "Page" },
    ]);
    expect(listContentTypes).toHaveBeenCalledTimes(1);
  });

  it("reads the templates catalog", async () => {
    listTemplates.mockResolvedValue([{ templateName: "snTitle", templateLabel: "Title" }]);
    await expect(loadObjectSorterCatalog("templates")).resolves.toEqual([
      { id: "snTitle", name: "snTitle", label: "Title" },
    ]);
    expect(listTemplates).toHaveBeenCalledTimes(1);
  });

  it("reads the slots catalog", async () => {
    listSlots.mockResolvedValue([{ name: "slHeader", label: "Header" }]);
    await expect(loadObjectSorterCatalog("slots")).resolves.toEqual([
      { id: "slHeader", name: "slHeader", label: "Header" },
    ]);
    expect(listSlots).toHaveBeenCalledTimes(1);
  });

  it("reads the keywords catalog without choices", async () => {
    listKeywords.mockResolvedValue([{ value: "color", label: "Color" }]);
    await expect(loadObjectSorterCatalog("keywords")).resolves.toEqual([
      { id: "color", name: "color", label: "Color" },
    ]);
    expect(listKeywords).toHaveBeenCalledWith(false);
  });

  it("reads the workflows catalog", async () => {
    listWorkflows.mockResolvedValue([{ workflowName: "Standard" }]);
    await expect(loadObjectSorterCatalog("workflows")).resolves.toEqual([
      { id: "Standard", name: "Standard", label: "Standard" },
    ]);
    expect(listWorkflows).toHaveBeenCalledTimes(1);
  });

  it("drops blank ids and de-duplicates repeated ids", async () => {
    listContentTypes.mockResolvedValue([
      { name: "", label: "" },
      { name: "dupType", label: "Dup" },
      { name: "dupType", label: "Dup again" },
    ]);
    await expect(loadObjectSorterCatalog("contentTypes")).resolves.toEqual([
      { id: "dupType", name: "dupType", label: "Dup" },
    ]);
  });
});
