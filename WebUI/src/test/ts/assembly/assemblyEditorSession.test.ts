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
  ASSEMBLY_AUTOSAVE_KEY_PREFIX,
  ASSEMBLY_EDITOR_MODES,
  assemblyAutosaveStorage,
  assemblyDirtyFieldNames,
  assemblyEditorModeForTabKey,
  assemblyEditorModeForTabKeyIn,
  assemblyEditorModeFromParam,
  assemblyLockErrorReason,
  assemblySaveErrorReason,
  assemblySessionIsDirty,
  availableAssemblyEditorModes,
  draftEditKeys,
  isAssemblyEditorMode,
  normalizeAssemblyEditorModeForItem,
  overlayDraftFromEdits,
  overlayEditsFromDraft,
  shouldGuardAssemblyUnload,
  shouldOfferAssemblyAutosaveRestore,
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

  it("offers all three modes only to CM1 page items and Content+Layout to non-page items", () => {
    expect([...availableAssemblyEditorModes("percPage")]).toEqual([
      "content",
      "layout",
      "style",
    ]);
    expect([...availableAssemblyEditorModes("acmeJobPosting")]).toEqual([
      "content",
      "layout",
    ]);
    expect([...availableAssemblyEditorModes("percRichText")]).toEqual([
      "content",
      "layout",
    ]);
    // Unknown content type while loading keeps the full tab set (no flash).
    expect([...availableAssemblyEditorModes(undefined)]).toEqual([
      "content",
      "layout",
      "style",
    ]);
  });

  it("coerces a page-only Style deep link to Content for a non-page item", () => {
    expect(normalizeAssemblyEditorModeForItem("style", "acmeJobPosting")).toBe(
      "content",
    );
    expect(normalizeAssemblyEditorModeForItem("layout", "acmeJobPosting")).toBe(
      "layout",
    );
    expect(normalizeAssemblyEditorModeForItem("style", "percPage")).toBe(
      "style",
    );
  });

  it("cycles tab travel within the modes offered for the item", () => {
    const nonPage = availableAssemblyEditorModes("acmeJobPosting");
    expect(assemblyEditorModeForTabKeyIn("content", "ArrowRight", nonPage)).toBe(
      "layout",
    );
    expect(assemblyEditorModeForTabKeyIn("layout", "ArrowRight", nonPage)).toBe(
      "content",
    );
    expect(assemblyEditorModeForTabKeyIn("content", "End", nonPage)).toBe(
      "layout",
    );
    expect(assemblyEditorModeForTabKeyIn("layout", "Home", nonPage)).toBe(
      "content",
    );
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
  it("round-trips visible edits through a content-id keyed draft record", () => {
    const visible = [edit("displaytitle", "First"), edit("displaytitle", "Final")];
    const draft = overlayDraftFromEdits(visible);
    expect(draft).toEqual({ "42\ndisplaytitle": "Final" });
    expect(overlayEditsFromDraft("42", draft)).toEqual([
      { contentId: "42", name: "displaytitle", value: "Final" },
    ]);
  });

  it("keeps same-named fields of different items apart (Codex P1)", () => {
    const draft = overlayDraftFromEdits([
      edit("title", "Page title", "42"),
      edit("title", "Snippet title", "7"),
    ]);
    expect(draft).toEqual({
      "42\ntitle": "Page title",
      "7\ntitle": "Snippet title",
    });
    expect(overlayEditsFromDraft("42", draft)).toEqual([
      { contentId: "42", name: "title", value: "Page title" },
      { contentId: "7", name: "title", value: "Snippet title" },
    ]);
  });

  it("reads legacy bare-name keys back as owner fields", () => {
    expect(overlayEditsFromDraft("42", { displaytitle: "Legacy" })).toEqual([
      { contentId: "42", name: "displaytitle", value: "Legacy" },
    ]);
  });

  it("skips blank field names and agrees on edit keys with overlayFields", () => {
    expect(overlayDraftFromEdits([edit("  ", "x"), edit("a", "1")])).toEqual({
      "42\na": "1",
    });
    expect(draftEditKeys([edit("a", "1")])).toEqual([overlayEditKey(edit("a", "1"))]);
  });

  it("offers restore only when owner draft values differ from loaded fields", () => {
    const stored = (draft: Record<string, string>) => ({
      version: 1,
      contentId: "42",
      savedAt: "2026-12-24T00:00:00.000Z",
      draft,
    });
    const loaded = [{ name: "displaytitle", value: "Welcome" }];
    expect(
      shouldOfferAssemblyAutosaveRestore(
        stored({ "42\ndisplaytitle": "Draft" }),
        "42",
        loaded,
      ),
    ).toBe(true);
    expect(
      shouldOfferAssemblyAutosaveRestore(
        stored({ "42\ndisplaytitle": "Welcome" }),
        "42",
        loaded,
      ),
    ).toBe(false);
    // Snippet-owned entries alone do not trigger the owner banner.
    expect(
      shouldOfferAssemblyAutosaveRestore(
        stored({ "7\ndisplaytitle": "Snippet draft" }),
        "42",
        loaded,
      ),
    ).toBe(false);
    // Legacy bare-name drafts still offer.
    expect(
      shouldOfferAssemblyAutosaveRestore(
        stored({ displaytitle: "Legacy draft" }),
        "42",
        loaded,
      ),
    ).toBe(true);
    expect(shouldOfferAssemblyAutosaveRestore(null, "42", loaded)).toBe(false);
  });
});

describe("assemblyAutosaveStorage namespace isolation (Codex round-3 P2)", () => {
  it("scopes editor keys into the assembly namespace", () => {
    const backing = new Map<string, string>();
    const scoped = assemblyAutosaveStorage({
      getItem: (key) => backing.get(key) ?? null,
      setItem: (key, value) => {
        backing.set(key, value);
      },
      removeItem: (key) => {
        backing.delete(key);
      },
    });
    expect(scoped).not.toBeNull();
    scoped?.setItem("perc-editor-autosave-42", "draft");
    expect(backing.get(`${ASSEMBLY_AUTOSAVE_KEY_PREFIX}-42`)).toBe("draft");
    expect(backing.has("perc-editor-autosave-42")).toBe(false);
    expect(scoped?.getItem("perc-editor-autosave-42")).toBe("draft");
    scoped?.removeItem("perc-editor-autosave-42");
    expect(backing.size).toBe(0);
    expect(assemblyAutosaveStorage(null)).toBeNull();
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
