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
  buildEditorCreateRequest,
  canCreateFromEditor,
  createFolderContainsNul,
  createNameContainsNul,
  editorCreateErrorKey,
  editorCreateErrorReason,
  editorCreateRequestReady,
  parseCreateLandingContentId,
  validateEditorCreateInput,
} from "../../../main/ts/editor/editorCreate";
import { EDITOR_MSG } from "../../../main/ts/editor/messages";

describe("editorCreate", () => {
  it("allows create in edit and view, not promote", () => {
    expect(canCreateFromEditor("edit")).toBe(true);
    expect(canCreateFromEditor("view")).toBe(true);
    expect(canCreateFromEditor("promote")).toBe(false);
  });

  it("requires type and folder", () => {
    expect(editorCreateRequestReady("", "/Assets")).toBe(false);
    expect(editorCreateRequestReady("percImageAsset", "  ")).toBe(false);
    expect(editorCreateRequestReady("percImageAsset", "/Assets")).toBe(true);
  });

  it("builds a trimmed request", () => {
    expect(buildEditorCreateRequest(" percImageAsset ", " /Assets ", " n ")).toEqual({
      contentType: "percImageAsset",
      folderPath: "/Assets",
      name: "n",
    });
    expect(buildEditorCreateRequest("", "/Assets")).toBeNull();
    expect(buildEditorCreateRequest("percImageAsset", "/Assets", "   ")).toEqual({
      contentType: "percImageAsset",
      folderPath: "/Assets",
    });
  });

  it("detects a NUL in the new item name and ignores a blank name", () => {
    expect(createNameContainsNul("bad\u0000value")).toBe(true);
    expect(createNameContainsNul("\u0000")).toBe(true);
    expect(createNameContainsNul("  n\u0000")).toBe(true);
    expect(createNameContainsNul("")).toBe(false);
    expect(createNameContainsNul("   ")).toBe(false);
    expect(createNameContainsNul("Shot")).toBe(false);
    expect(createNameContainsNul(undefined)).toBe(false);
  });

  it("detects a NUL in the new item folder and ignores an empty folder", () => {
    expect(createFolderContainsNul("/Assets\u0000")).toBe(true);
    expect(createFolderContainsNul("\u0000")).toBe(true);
    expect(createFolderContainsNul("  /A\u0000")).toBe(true);
    expect(createFolderContainsNul("")).toBe(false);
    expect(createFolderContainsNul("   ")).toBe(false);
    expect(createFolderContainsNul("/Assets")).toBe(false);
    expect(createFolderContainsNul(undefined)).toBe(false);
  });

  it("parses numeric and GUID create result ids", () => {
    expect(parseCreateLandingContentId("88")).toBe(88);
    expect(parseCreateLandingContentId("1-101-88")).toBe(88);
    expect(parseCreateLandingContentId("")).toBeNull();
  });

  it("maps 403 / 404 / 400 as failures, not success", () => {
    expect(
      editorCreateErrorReason({ status: 403, statusText: "Forbidden", body: {} }),
    ).toBe("forbidden");
    expect(
      editorCreateErrorReason({ status: 404, statusText: "Not Found", body: {} }),
    ).toBe("not_found");
    expect(
      editorCreateErrorReason({ status: 400, statusText: "Bad Request", body: {} }),
    ).toBe("bad_request");
    expect(editorCreateErrorReason(new Error("boom"))).toBe("failed");
  });

  it("maps failure reasons to message keys", () => {
    expect(editorCreateErrorKey("forbidden")).toBe(EDITOR_MSG.CREATE_FORBIDDEN);
    expect(editorCreateErrorKey("not_found")).toBe(EDITOR_MSG.CREATE_NOT_FOUND);
    expect(editorCreateErrorKey("bad_request")).toBe(
      EDITOR_MSG.CREATE_BAD_REQUEST,
    );
    expect(editorCreateErrorKey("incomplete")).toBe(EDITOR_MSG.CREATE_FAILED);
    expect(editorCreateErrorKey("failed")).toBe(EDITOR_MSG.CREATE_FAILED);
  });

  it("validates create input in guard order", () => {
    expect(
      validateEditorCreateInput("promote", "percImageAsset", "/Assets", "n"),
    ).toEqual({ ok: false, errorKey: EDITOR_MSG.CREATE_UNAVAILABLE });
    expect(validateEditorCreateInput("edit", "", "/Assets", "n")).toEqual({
      ok: false,
      errorKey: EDITOR_MSG.CREATE_INCOMPLETE,
    });
    expect(validateEditorCreateInput("edit", "percImageAsset", "", "n")).toEqual(
      { ok: false, errorKey: EDITOR_MSG.CREATE_INCOMPLETE },
    );
    expect(
      validateEditorCreateInput("edit", "percImageAsset", "/Assets", "a\u0000b"),
    ).toEqual({ ok: false, errorKey: EDITOR_MSG.CREATE_NAME_NUL });
    expect(
      validateEditorCreateInput("edit", "percImageAsset", "/Assets\u0000", "n"),
    ).toEqual({ ok: false, errorKey: EDITOR_MSG.CREATE_FOLDER_NUL });
    expect(
      validateEditorCreateInput("edit", "percImageAsset", "/Assets", "n"),
    ).toEqual({
      ok: true,
      req: { contentType: "percImageAsset", folderPath: "/Assets", name: "n" },
    });
  });
});
