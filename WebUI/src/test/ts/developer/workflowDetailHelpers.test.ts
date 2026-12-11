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
import { DEV_MSG } from "../../../main/ts/developer/messages";
import {
  buildContentTypeRef,
  descriptionSaveErrorFallback,
  detailLoadErrorFallback,
  hasContentTypeEntry,
  isAllowedContentTypeInput,
  parseRoleNames,
  renameErrorFallback,
  stepSaveErrorFallback,
  workflowDeleteErrorFallback,
} from "../../../main/ts/developer/workflowDetailHelpers";

function apiErr(status: number, statusText: string, body: unknown = null) {
  return { status, statusText, body };
}

describe("workflowDetailHelpers", () => {
  it("validates content type names and GUIDs", () => {
    expect(isAllowedContentTypeInput("percPage")).toBe(true);
    expect(isAllowedContentTypeInput("1-2-3")).toBe(true);
    expect(isAllowedContentTypeInput("bad name!")).toBe(false);
  });

  it("detects duplicate content type entries case-insensitively or by GUID", () => {
    const list = [
      { name: "percPage", guid: { stringValue: "100-1-1" } },
      { name: "percImage" },
    ];
    expect(hasContentTypeEntry(list, "PERCPAGE")).toBe(true);
    expect(hasContentTypeEntry(list, "100-1-1")).toBe(true);
    expect(hasContentTypeEntry(list, "percArticle")).toBe(false);
  });

  it("builds NamedObjectRef for GUID vs name inputs", () => {
    expect(buildContentTypeRef("100-1-1")).toEqual({
      guid: { stringValue: "100-1-1" },
      name: "100-1-1",
      label: "100-1-1",
    });
    expect(buildContentTypeRef("percPage")).toEqual({ name: "percPage" });
  });

  it("parses comma-separated role names", () => {
    expect(parseRoleNames(" Admin , , Editor ")).toEqual(["Admin", "Editor"]);
    expect(parseRoleNames("")).toEqual([]);
  });

  it("maps detail load errors", () => {
    expect(detailLoadErrorFallback(apiErr(404, "Not Found"))).toBe(DEV_MSG.WF_NOT_FOUND);
    expect(detailLoadErrorFallback(apiErr(403, "Forbidden"))).toBe(DEV_MSG.WF_FORBIDDEN);
    expect(detailLoadErrorFallback(new Error("boom"))).toBe(DEV_MSG.WF_DETAIL_ERROR);
  });

  it("maps description save errors", () => {
    expect(descriptionSaveErrorFallback(apiErr(400, "Bad Request"))).toBe(
      DEV_MSG.WF_DETAIL_NAME_MISMATCH,
    );
    expect(descriptionSaveErrorFallback(apiErr(403, "Forbidden"))).toBe(
      DEV_MSG.WF_FORBIDDEN,
    );
    expect(descriptionSaveErrorFallback(apiErr(404, "Not Found"))).toBe(
      DEV_MSG.WF_DETAIL_ERROR,
    );
    expect(descriptionSaveErrorFallback(new Error("boom"))).toBe(DEV_MSG.WF_DETAIL_SAVE_ERROR);
  });

  it("maps rename errors", () => {
    expect(renameErrorFallback(apiErr(409, "Conflict"))).toBe(DEV_MSG.WF_DUPLICATE);
    expect(renameErrorFallback(apiErr(400, "Bad Request"))).toBe(DEV_MSG.WF_INVALID_NAME);
    expect(renameErrorFallback(apiErr(403, "Forbidden"))).toBe(
      DEV_MSG.WF_RENAME_PACKAGED,
    );
    expect(renameErrorFallback(apiErr(404, "Not Found"))).toBe(DEV_MSG.WF_NOT_FOUND);
    expect(renameErrorFallback(new Error("boom"))).toBe(DEV_MSG.WF_RENAME_ERROR);
  });

  it("maps workflow delete errors", () => {
    expect(workflowDeleteErrorFallback(apiErr(409, "Conflict", "system workflow"))).toBe(
      DEV_MSG.WF_DETAIL_DELETE_SYSTEM,
    );
    expect(workflowDeleteErrorFallback(apiErr(409, "Conflict", "in use"))).toBe(
      DEV_MSG.WF_DETAIL_DELETE_HAS_ITEMS,
    );
    expect(workflowDeleteErrorFallback(apiErr(403, "Forbidden"))).toBe(
      DEV_MSG.WF_FORBIDDEN,
    );
    expect(workflowDeleteErrorFallback(new Error("boom"))).toBe(DEV_MSG.WF_DETAIL_DELETE_ERROR);
  });

  it("maps step save errors", () => {
    expect(stepSaveErrorFallback(apiErr(400, "Bad Request"))).toBe(
      DEV_MSG.WF_STEP_INVALID,
    );
    expect(stepSaveErrorFallback(apiErr(403, "Forbidden", "packaged workflow"))).toBe(
      DEV_MSG.WF_STEP_PACKAGED,
    );
    expect(stepSaveErrorFallback(apiErr(403, "Forbidden", "denied"))).toBe(
      DEV_MSG.WF_STEP_FORBIDDEN,
    );
    expect(stepSaveErrorFallback(new Error("boom"))).toBe(DEV_MSG.WF_STEP_ERROR);
  });
});
