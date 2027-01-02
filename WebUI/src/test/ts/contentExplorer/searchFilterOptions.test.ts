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

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../main/ts/api/client", () => ({
  get: vi.fn(),
}));
vi.mock("../../../main/ts/api/developer/contentTypesApi", () => ({
  listContentTypes: vi.fn(),
}));
vi.mock("../../../main/ts/api/developer/workflowsApi", () => ({
  listWorkflows: vi.fn(),
}));

import { get } from "../../../main/ts/api/client";
import { listContentTypes } from "../../../main/ts/api/developer/contentTypesApi";
import { listWorkflows } from "../../../main/ts/api/developer/workflowsApi";
import {
  contentTypeOptionLabels,
  loadContentTypeFilterOptions,
  loadWorkflowStateFilterOptions,
  parseWorkflowStateChoices,
} from "../../../main/ts/contentExplorer/searchFilterOptions";

afterEach(() => {
  vi.clearAllMocks();
});

describe("searchFilterOptions (#9917)", () => {
  it("contentTypeOptionLabels prefers the label, falls back to name, dedupes and sorts", () => {
    expect(
      contentTypeOptionLabels([
        { name: "percPage", label: "Page" },
        { name: "percAsset", label: "  " },
        { name: "Folder", label: "Folder" },
        { name: "page-dup", label: "Page" },
        { name: "" },
        null as unknown as { name?: string; label?: string },
      ]),
    ).toEqual(["Folder", "Page", "percAsset"]);
    expect(contentTypeOptionLabels(null)).toEqual([]);
    expect(contentTypeOptionLabels(undefined)).toEqual([]);
  });

  it("parseWorkflowStateChoices reads wrapped EnumVals and flat entries", () => {
    expect(
      parseWorkflowStateChoices({
        EnumVals: {
          entries: [
            { value: "Live", displayValue: "2" },
            { value: "Draft", displayValue: "1" },
            { value: "Live", displayValue: "3" },
          ],
        },
      }),
    ).toEqual(["Draft", "Live"]);
    expect(
      parseWorkflowStateChoices({
        entries: [{ value: "Review" }, { displayValue: "ignored" }],
      }),
    ).toEqual(["Review"]);
    expect(parseWorkflowStateChoices(null)).toEqual([]);
    expect(parseWorkflowStateChoices({ EnumVals: { entries: "nope" } })).toEqual([]);
    expect(parseWorkflowStateChoices({})).toEqual([]);
  });

  it("loadContentTypeFilterOptions maps catalog rows and fails open on errors", async () => {
    vi.mocked(listContentTypes).mockResolvedValueOnce([
      { name: "percPage", label: "Page" },
      { name: "percImage", label: "Image" },
    ]);
    await expect(loadContentTypeFilterOptions()).resolves.toEqual([
      "Image",
      "Page",
    ]);

    vi.mocked(listContentTypes).mockRejectedValueOnce(new Error("403"));
    await expect(loadContentTypeFilterOptions()).resolves.toEqual([]);
  });

  it("loadWorkflowStateFilterOptions unions states across workflows and tolerates one failure", async () => {
    vi.mocked(listWorkflows).mockResolvedValueOnce([
      { workflowName: "Standard Workflow" },
      { workflowName: "Broken Workflow" },
      { workflowName: "Other Workflow" },
    ]);
    vi.mocked(get)
      .mockResolvedValueOnce({
        EnumVals: { entries: [{ value: "Draft" }, { value: "Live" }] },
      })
      .mockRejectedValueOnce(new Error("500"))
      .mockResolvedValueOnce({
        EnumVals: { entries: [{ value: "Staged" }, { value: "Live" }] },
      });

    await expect(loadWorkflowStateFilterOptions()).resolves.toEqual([
      "Draft",
      "Live",
      "Staged",
    ]);
    expect(vi.mocked(get)).toHaveBeenCalledWith(
      expect.stringContaining(
        "/workflowmanagement/workflows/Standard%20Workflow/states/choices",
      ),
    );
  });

  it("loadWorkflowStateFilterOptions fails open when the workflow catalog fails", async () => {
    vi.mocked(listWorkflows).mockRejectedValueOnce(new Error("offline"));
    await expect(loadWorkflowStateFilterOptions()).resolves.toEqual([]);
    expect(vi.mocked(get)).not.toHaveBeenCalled();
  });
});
