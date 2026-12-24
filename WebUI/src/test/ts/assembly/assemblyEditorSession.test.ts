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
  ASSEMBLY_EDITOR_MODES,
  assemblyDirtyFieldNames,
  assemblyEditorModeForTabKey,
  assemblyEditorModeFromParam,
  assemblyLockErrorReason,
  assemblySaveErrorReason,
  assemblySessionIsDirty,
  draftEditKeys,
  isAssemblyEditorMode,
  overlayDraftFromEdits,
  overlayEditsFromDraft,
  shouldGuardAssemblyUnload,
} from "../../../main/ts/assembly/assemblyEditorSession";
import { overlayEditKey, type OverlayFieldEdit } from "../../../main/ts/assembly/overlayFields";

function edit(name: string, value: string, contentId = "42"): OverlayFieldEdit {
  return { contentId, name, value };
}

function baselineOf(edits: OverlayFieldEdit[]): Map<string, string> {
  return new Map(edits.map((row) => [overlayEditKey(row), row.value]));
}

describe("assembly editor modes", () => {
  it("orders Content, Layout, Style", () => {
    expect([...ASSEMBLY_EDITOR_MODES]).toEqual(["content", "layout", "style"]);
  });

  it("resolves deep-link mode params with a Content fallback", () => {
    expect(assemblyEditorModeFromParam("layout")).toBe("layout");
    expect(assemblyEditorModeFromParam("style")).toBe("style");
    expect(assemblyEditorModeFromParam("content")).toBe("content");
    expect(assemblyEditorModeFromParam("bogus")).toBe("content");
    expect(assemblyEditorModeFromParam(null)).toBe("content");
    expect(assemblyEditorModeFromParam(undefined)).toBe("content");
    expect(isAssemblyEditorMode("layout")).toBe(true);
    expect(isAssemblyEditorMode("LAYOUT")).toBe(false);
  });

  it("travels with arrows and jumps with Home/End", () => {
    expect(assemblyEditorModeForTabKey("content", "ArrowRight")).toBe("layout");
    expect(assemblyEditorModeForTabKey("layout", "ArrowRight")).toBe("style");
    expect(assemblyEditorModeForTabKey("style", "ArrowRight")).toBe("content");
    expect(assemblyEditorModeForTabKey("content", "ArrowLeft")).toBe("style");
    expect(assemblyEditorModeForTabKey("style", "Home")).toBe("content");
    expect(assemblyEditorModeForTabKey("content", "End")).toBe("style");
    expect(assemblyEditorModeForTabKey("layout", "Enter")).toBe("layout");
    expect(assemblyEditorModeForTabKey("layout", "a")).toBe("layout");
  });
});

describe("assemblyDirtyFieldNames", () => {
  it("names fields changed from the baseline, deduped in first-change order", () => {
    const baseline = baselineOf([
      edit("displaytitle", "Welcome"),
      edit("description", "<p>About</p>"),
    ]);
    const visible = [
      edit("description", "<p>About</p>"),
      edit("displaytitle", "New title"),
      edit("displaytitle", "New title"),
    ];
    expect(assemblyDirtyFieldNames(baseline, visible)).toEqual(["displaytitle"]);
    expect(assemblySessionIsDirty(baseline, visible)).toBe(true);
    expect(assemblySessionIsDirty(baseline, [edit("displaytitle", "Welcome")])).toBe(
      false,
    );
  });

  it("reads clean before any baseline snapshot exists", () => {
    expect(
      assemblyDirtyFieldNames(new Map(), [edit("displaytitle", "Typed")]),
    ).toEqual([]);
  });

  it("keeps edits with no baseline entry once a baseline exists", () => {
    const baseline = baselineOf([edit("displaytitle", "Welcome")]);
    expect(
      assemblyDirtyFieldNames(baseline, [edit("summary", "Late field")]),
    ).toEqual(["summary"]);
  });
});

describe("autosave draft conversion", () => {
  it("round-trips visible edits through a draft record", () => {
    const visible = [edit("displaytitle", "First"), edit("displaytitle", "Final")];
    const draft = overlayDraftFromEdits(visible);
    expect(draft).toEqual({ displaytitle: "Final" });
    expect(overlayEditsFromDraft("42", draft)).toEqual([
      { contentId: "42", name: "displaytitle", value: "Final" },
    ]);
  });

  it("skips blank field names and agrees on edit keys with overlayFields", () => {
    expect(overlayDraftFromEdits([edit("  ", "x"), edit("a", "1")])).toEqual({
      a: "1",
    });
    expect(draftEditKeys([edit("a", "1")])).toEqual([overlayEditKey(edit("a", "1"))]);
  });
});

describe("shouldGuardAssemblyUnload", () => {
  it("guards only dirty, not-currently-saving sessions", () => {
    expect(shouldGuardAssemblyUnload(true, false)).toBe(true);
    expect(shouldGuardAssemblyUnload(true, true)).toBe(false);
    expect(shouldGuardAssemblyUnload(false, false)).toBe(false);
  });
});

describe("shared EditorHost error classifiers", () => {
  it("maps save HTTP statuses", () => {
    expect(assemblySaveErrorReason({ status: 409 })).toBe("stale");
    expect(assemblySaveErrorReason({ status: 400 })).toBe("badRequest");
    expect(assemblySaveErrorReason({ status: 404 })).toBe("notFound");
    expect(assemblySaveErrorReason({ status: 403 })).toBe("forbidden");
    expect(assemblySaveErrorReason({ status: 500 })).toBe("failed");
    expect(assemblySaveErrorReason(new Error("boom"))).toBe("failed");
    expect(assemblySaveErrorReason(undefined)).toBe("failed");
  });

  it("maps lock HTTP statuses", () => {
    expect(assemblyLockErrorReason({ status: 409 })).toBe("conflict");
    expect(assemblyLockErrorReason({ status: 403 })).toBe("forbidden");
    expect(assemblyLockErrorReason({ status: 400 })).toBe("bad_request");
    expect(assemblyLockErrorReason({ status: 404 })).toBe("not_found");
    expect(assemblyLockErrorReason({ status: 500 })).toBe("failed");
    expect(assemblyLockErrorReason("nope")).toBe("failed");
  });
});
