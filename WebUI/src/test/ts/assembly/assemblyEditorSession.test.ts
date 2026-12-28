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
  choiceCatalogsReadyForDraft,
  collectRestoreFailures,
  draftEditKeys,
  draftEntriesToApply,
  draftEntryApplied,
  draftEntryAwaitsChoiceCatalog,
  draftKeyParts,
  isAssemblyEditorMode,
  mergeRepaintFieldBaseline,
  normalizeAssemblyEditorModeForItem,
  overlayDraftFromEdits,
  overlayEditsFromDraft,
  sameDirtyFieldNames,
  sessionAutosaveRecord,
  sessionDirtyFieldNames,
  shouldGuardAssemblyUnload,
  shouldOfferAssemblyAutosaveRestore,
  shouldSnapshotFieldBarBaseline,
  supersedeEditedFailedDraftEntries,
} from "../../../main/ts/assembly/assemblyEditorSession";
import {
  overlayEditKey,
  type OverlayField,
  type OverlayFieldEdit,
} from "../../../main/ts/assembly/overlayFields";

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


function overlayField(
  name: string,
  kind: OverlayField["kind"],
  value = "",
): OverlayField {
  return {
    name,
    value,
    label: name,
    kind,
    readOnly: false,
    required: false,
  };
}

describe("assembly draft restore helpers (#9385)", () => {
  it("applies the whole draft first and only failed entries on retry", () => {
    const pending = { "42\ntitle": "A", "42\nbody": "B" };
    expect(draftEntriesToApply(pending, false, new Set())).toEqual(pending);
    expect(
      draftEntriesToApply(pending, true, new Set(["42\nbody"])),
    ).toEqual({ "42\nbody": "B" });
  });

  it("splits keyed and legacy draft keys", () => {
    expect(draftKeyParts("42\ntitle")).toEqual({
      name: "title",
      keyContentId: "42",
    });
    expect(draftKeyParts("title")).toEqual({
      name: "title",
      keyContentId: null,
    });
  });

  it("classifies applied entries by exact key, metadata patch, or legacy suffix", () => {
    expect(draftEntryApplied("42\ntitle", ["42\ntitle"], {})).toBe(true);
    expect(draftEntryApplied("42\ntitle", [], { title: "x" })).toBe(true);
    expect(draftEntryApplied("title", ["42\ntitle"], {})).toBe(true);
    expect(draftEntryApplied("42\ntitle", ["7\ntitle"], {})).toBe(false);
    expect(draftEntryApplied("title", ["title"], {})).toBe(true);
  });

  it("keeps a choice entry pending until its catalog loads", () => {
    const choices = new Map<string, OverlayField[]>([
      ["field", [overlayField("category", "singlechoice")]],
    ]);
    const overlayFields = choices.get("field") ?? [];
    const lookup = {
      contentId: 42,
      overlayFields,
      choiceCatalogs: {} as Record<string, unknown>,
    };
    expect(draftEntryAwaitsChoiceCatalog("42\ncategory", lookup)).toBe(true);
    expect(draftEntryAwaitsChoiceCatalog("category", lookup)).toBe(true);
    expect(
      draftEntryAwaitsChoiceCatalog("42\ncategory", {
        ...lookup,
        choiceCatalogs: { category: [] },
      }),
    ).toBe(false);
    expect(
      draftEntryAwaitsChoiceCatalog("42\ntitle", {
        ...lookup,
        overlayFields: [overlayField("title", "text")],
      }),
    ).toBe(false);
    expect(draftEntryAwaitsChoiceCatalog("7\ncategory", lookup)).toBe(false);
    expect(
      draftEntryAwaitsChoiceCatalog("42\nunknown", lookup),
    ).toBe(false);
  });

  it("collects unapplied, catalog-pending, and unpainted restore failures", () => {
    const overlayFields = [overlayField("category", "singlechoice")];
    const base = {
      contentId: 42,
      toApply: { "42\ntitle": "A", "42\ncategory": "c1" },
      appliedKeys: ["42\ntitle", "42\ncategory"],
      metadataPatch: {},
      overlayFields,
      choiceCatalogs: {} as Record<string, unknown>,
      previewPainted: true,
    };
    expect([...collectRestoreFailures(base)]).toEqual(["42\ncategory"]);
    expect(
      [...collectRestoreFailures({
        ...base,
        appliedKeys: ["42\ntitle"],
        previewPainted: false,
      })].sort(),
    ).toEqual(["42\ncategory", "42\ntitle"]);
    expect(
      [
        ...collectRestoreFailures({
          ...base,
          choiceCatalogs: { category: [] },
        }),
      ],
    ).toEqual([]);
  });

  it("requires every pending choice field catalog before consuming a draft", () => {
    const overlayFields = [
      overlayField("category", "singlechoice"),
      overlayField("tags", "multichoice"),
      overlayField("title", "text"),
    ];
    expect(choiceCatalogsReadyForDraft(null, 42, overlayFields, {})).toBe(true);
    expect(
      choiceCatalogsReadyForDraft(
        { "42\ncategory": "c1" },
        42,
        overlayFields,
        {},
      ),
    ).toBe(false);
    expect(
      choiceCatalogsReadyForDraft(
        { "42\ncategory": "c1", "42\ntags": "a" },
        42,
        overlayFields,
        { category: [] },
      ),
    ).toBe(false);
    expect(
      choiceCatalogsReadyForDraft(
        { "42\ncategory": "c1", "42\ntags": "a", title: "Legacy" },
        42,
        overlayFields,
        { category: [], tags: [] },
      ),
    ).toBe(true);
    expect(
      choiceCatalogsReadyForDraft(
        { "7\ncategory": "other item", "42\ntitle": "ignored text" },
        42,
        overlayFields,
        {},
      ),
    ).toBe(true);
  });

  it("drops superseded failed draft entries only when the visible value changed", () => {
    const pendingDraft = {
      "42\ntitle": "Old draft",
      "42\nbody": "Body draft",
      "42\nnote": "Note draft",
    };
    const failedKeys = new Set(["42\ntitle", "42\nbody", "42\nnote"]);
    const lastVisibleValues = new Map([
      ["42\ntitle", "Server"],
      ["42\nbody", "Server body"],
      ["42\nnote", "Server note"],
    ]);
    const visibleByKey = new Map([
      ["42\ntitle", "Fresh edit"],
      ["42\nbody", "Server body"],
      ["42\nnote", "Note draft"],
    ]);
    supersedeEditedFailedDraftEntries({
      pendingDraft,
      failedKeys,
      lastVisibleValues,
      visibleByKey,
    });
    expect(pendingDraft).toEqual({
      "42\nbody": "Body draft",
      "42\nnote": "Note draft",
    });
    expect([...failedKeys]).toEqual(["42\nbody", "42\nnote"]);
  });

  it("builds the autosave record preserving pending failed entries", () => {
    expect(
      sessionAutosaveRecord(
        [{ contentId: "42", name: "title", value: "Visible" }],
        { "42\ncategory": "c1" },
        new Set(["42\ncategory"]),
      ),
    ).toEqual({ "42\ntitle": "Visible", "42\ncategory": "c1" });
    expect(
      sessionAutosaveRecord(
        [{ contentId: "42", name: "title", value: "Visible" }],
        null,
        new Set(),
      ),
    ).toEqual({ "42\ntitle": "Visible" });
  });

  it("derives ordered dirty names from visible and metadata edits", () => {
    const baseline = new Map([["42\ntitle", "Server"]]);
    const visible = [
      { contentId: "42", name: "title", value: "Changed" },
      { contentId: "42", name: "body", value: "New" },
    ];
    const metadata = [{ contentId: "42", name: "body", value: "Meta" }];
    expect(sessionDirtyFieldNames(baseline, visible, metadata)).toEqual([
      "title",
      "body",
    ]);
    expect(sameDirtyFieldNames(["title", "body"], ["title", "body"])).toBe(true);
    expect(sameDirtyFieldNames(["title"], ["title", "body"])).toBe(false);
    expect(sameDirtyFieldNames(["title", "body"], ["body", "title"])).toBe(
      false,
    );
  });

  it("snapshots the field-bar baseline only when no preview document is loaded", () => {
    const ready = {
      documentLoaded: false,
      contentId: 42,
      schemaReady: true,
      baselineSize: 0,
    };
    expect(shouldSnapshotFieldBarBaseline(ready)).toBe(true);
    expect(
      shouldSnapshotFieldBarBaseline({ ...ready, documentLoaded: true }),
    ).toBe(false);
    expect(
      shouldSnapshotFieldBarBaseline({ ...ready, contentId: null }),
    ).toBe(false);
    expect(
      shouldSnapshotFieldBarBaseline({ ...ready, schemaReady: false }),
    ).toBe(false);
    expect(
      shouldSnapshotFieldBarBaseline({ ...ready, baselineSize: 2 }),
    ).toBe(false);
  });

  it("merges a repaint baseline keeping field-bar-only names", () => {
    const existing = new Map([
      ["42\ntitle", "Bar edit"],
      ["42\nbarOnly", "Bar only"],
    ]);
    const docBaseline = new Map([
      ["42\ntitle", "Server title"],
      ["42\nbody", "Server body"],
    ]);
    const merged = mergeRepaintFieldBaseline(existing, docBaseline);
    expect(merged.get("42\ntitle")).toBe("Server title");
    expect(merged.get("42\nbarOnly")).toBe("Bar only");
    expect(merged.get("42\nbody")).toBe("Server body");
  });
});
