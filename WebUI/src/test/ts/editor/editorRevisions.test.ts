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
  applyRevisionFieldValue,
  canRestoreFromEditor,
  changedCompareFieldNames,
  collapseWordDiffCell,
  collapsedWordDiffHiddenWords,
  computeWordDiff,
  describeRestoredCompareField,
  editorRevisionErrorReason,
  formatCollapsedWordDiffCount,
  formatCompareNavStatus,
  isEmptyRevisionCompare,
  parseRevisionId,
  refineWordSubstitution,
  restoreOpenSelection,
  restoreRevisionConfirmBody,
  revisionCompareSelection,
  summarizeRevisionRow,
} from "../../../main/ts/editor/editorRevisions";

describe("editorRevisions", () => {
  it("allows restore actions only in edit mode", () => {
    expect(canRestoreFromEditor("edit")).toBe(true);
    expect(canRestoreFromEditor("view")).toBe(false);
    expect(canRestoreFromEditor("promote")).toBe(false);
  });

  it("summarizes a revision row with rev id, status, modifier, and date", () => {
    expect(
      summarizeRevisionRow({
        revId: 5,
        status: "Live",
        lastModifier: "admin",
        lastModifiedDate: "2026-04-12",
      }),
    ).toBe("#5 — Live — admin — 2026-04-12");
  });

  it("falls back to a partial label when only some fields are present", () => {
    expect(
      summarizeRevisionRow({
        revId: 5,
        status: "",
        lastModifier: "admin",
        lastModifiedDate: "",
      }),
    ).toBe("#5 — admin");
    expect(
      summarizeRevisionRow(
        { revId: 0, status: "", lastModifier: "", lastModifiedDate: "" },
        "#5",
      ),
    ).toBe("#5");
    expect(
      summarizeRevisionRow({
        revId: 5,
        status: "Live",
        lastModifier: "",
        lastModifiedDate: "",
      }),
    ).toBe("#5 — Live");
  });

  it("builds a confirm body with the item name when present", () => {
    expect(
      restoreRevisionConfirmBody("#3 — Live — admin", "Home"),
    ).toBe("#3 — Live — admin (Home)");
    expect(restoreRevisionConfirmBody("#3", "")).toBe("#3");
    expect(restoreRevisionConfirmBody("#3", "  ")).toBe("#3");
  });

  it("parses revision ids from numbers and strings", () => {
    expect(parseRevisionId(7)).toBe(7);
    expect(parseRevisionId("7")).toBe(7);
    expect(parseRevisionId("")).toBeNull();
    expect(parseRevisionId("abc")).toBeNull();
    expect(parseRevisionId(0)).toBeNull();
    expect(parseRevisionId(-3)).toBeNull();
    expect(parseRevisionId(null)).toBeNull();
    expect(parseRevisionId(undefined)).toBeNull();
  });

  it("maps 403 and 404 from restoreRevision without treating them as success", () => {
    expect(
      editorRevisionErrorReason({
        status: 403,
        statusText: "Forbidden",
        body: {},
      }),
    ).toBe("forbidden");
    expect(
      editorRevisionErrorReason({
        status: 404,
        statusText: "Not Found",
        body: { message: "no such revision" },
      }),
    ).toBe("not_found");
    expect(
      editorRevisionErrorReason({
        status: 500,
        statusText: "Server Error",
        body: {},
      }),
    ).toBe("failed");
    expect(editorRevisionErrorReason(new Error("network down"))).toBe("failed");
  });

  it("refuses a compare unless two different revision ids are chosen", () => {
    expect(revisionCompareSelection(4, 5)).toEqual({
      ok: true,
      left: 4,
      right: 5,
    });
    expect(revisionCompareSelection("1", "2")).toEqual({
      ok: true,
      left: 1,
      right: 2,
    });
    expect(revisionCompareSelection(3, 3)).toEqual({ ok: false, reason: "same" });
    expect(revisionCompareSelection("", 2)).toEqual({
      ok: false,
      reason: "need_two",
    });
    expect(revisionCompareSelection(null, undefined)).toEqual({
      ok: false,
      reason: "need_two",
    });
    expect(isEmptyRevisionCompare([])).toBe(true);
    expect(isEmptyRevisionCompare(null)).toBe(true);
    expect(isEmptyRevisionCompare([{ length: 1 }])).toBe(false);
  });

  it("defaults the compare pair to the lowest and highest revision ids", () => {
    const row = (revId: number) => ({
      revId,
      status: "",
      lastModifier: "",
      lastModifiedDate: "",
    });
    // Selected stays the first listed revision; compare ids are sorted.
    expect(
      restoreOpenSelection({
        restorable: true,
        revisions: [row(5), row(2), row(9)],
        comments: [],
      }),
    ).toEqual({
      revisions: [row(5), row(2), row(9)],
      restorable: true,
      selected: 5,
      compareLeft: 2,
      compareRight: 9,
    });
    expect(
      restoreOpenSelection({
        restorable: false,
        revisions: [row(7)],
        comments: [],
      }),
    ).toEqual({
      revisions: [row(7)],
      restorable: false,
      selected: 7,
      compareLeft: 7,
      compareRight: 7,
    });
    // Non-finite ids never seed the compare pair.
    const mixed = restoreOpenSelection({
      restorable: true,
      revisions: [row(Number.NaN), row(3), row(1)],
      comments: [],
    });
    expect(mixed.compareLeft).toBe(1);
    expect(mixed.compareRight).toBe(3);
    expect(
      restoreOpenSelection({
        restorable: true,
        revisions: [row(Number.POSITIVE_INFINITY)],
        comments: [],
      }),
    ).toMatchObject({ selected: Number.POSITIVE_INFINITY, compareLeft: "", compareRight: "" });
    // An empty summary clears every selection, flag included.
    expect(
      restoreOpenSelection({ restorable: true, revisions: [], comments: [] }),
    ).toEqual({
      revisions: [],
      restorable: false,
      selected: "",
      compareLeft: "",
      compareRight: "",
    });
  });

  it("copies one revision field value into the draft and keeps the rest", () => {
    const draft = { sys_title: "Home", displaytitle: "Welcome" };
    expect(applyRevisionFieldValue(draft, "sys_title", "Old")).toEqual({
      sys_title: "Old",
      displaytitle: "Welcome",
    });
    expect(applyRevisionFieldValue(draft, "sys_title", "")).toEqual({
      sys_title: "",
      displaytitle: "Welcome",
    });
    expect(draft).toEqual({ sys_title: "Home", displaytitle: "Welcome" });
  });

  it("ignores a blank field name instead of writing a junk draft key", () => {
    const draft = { sys_title: "Home" };
    expect(applyRevisionFieldValue(draft, "   ", "Old")).toBe(draft);
  });

  it("names the source revision in a field-restored notice", () => {
    expect(describeRestoredCompareField("sys_title", 4)).toBe(
      "sys_title (revision #4)",
    );
    expect(describeRestoredCompareField("  sys_title  ", 5)).toBe(
      "sys_title (revision #5)",
    );
    expect(describeRestoredCompareField("sys_title", 0)).toBe("sys_title");
  });

  it("steps diff navigation through changed rows in table order", () => {
    const fields = [
      { name: "sys_title", changed: true },
      { name: "displaytitle", changed: false },
      { name: "body", changed: true },
    ];
    expect(changedCompareFieldNames(fields)).toEqual(["sys_title", "body"]);
    expect(changedCompareFieldNames([])).toEqual([]);
    expect(changedCompareFieldNames(null)).toEqual([]);
    expect(changedCompareFieldNames(undefined)).toEqual([]);
  });

  it("announces the navigation position as Change X of Y", () => {
    expect(
      formatCompareNavStatus("Change {0} of {1}: {2}", 0, 2, "sys_title"),
    ).toBe("Change 1 of 2: sys_title");
    expect(formatCompareNavStatus("Change {0} of {1}: {2}", 1, 2, "body")).toBe(
      "Change 2 of 2: body",
    );
  });

  it("marks added and removed words in a changed compare cell", () => {
    expect(
      computeWordDiff("The old title here", "The new title here"),
    ).toEqual([
      { text: "The ", kind: "same" },
      { text: "old", kind: "removed" },
      { text: "new", kind: "added" },
      { text: " title here", kind: "same" },
    ]);
  });

  it("treats equal values as one unchanged run and empty as no segments", () => {
    expect(computeWordDiff("Same", "Same")).toEqual([
      { text: "Same", kind: "same" },
    ]);
    expect(computeWordDiff("", "")).toEqual([]);
  });

  it("covers whole-value add and remove without fabricating shared words", () => {
    expect(computeWordDiff("", "Home")).toEqual([
      { text: "Home", kind: "added" },
    ]);
    expect(computeWordDiff("Old", "")).toEqual([
      { text: "Old", kind: "removed" },
    ]);
  });

  it("refines single-word substitutions to the changed characters", () => {
    expect(computeWordDiff("grey", "gray")).toEqual([
      { text: "gr", kind: "same" },
      { text: "e", kind: "removed" },
      { text: "a", kind: "added" },
      { text: "y", kind: "same" },
    ]);
  });

  it("leaves a pure intra-word insertion as one addition", () => {
    expect(computeWordDiff("color", "colour")).toEqual([
      { text: "colo", kind: "same" },
      { text: "u", kind: "added" },
      { text: "r", kind: "same" },
    ]);
  });

  it("keeps multi-word substitutions at word level", () => {
    expect(computeWordDiff("old title", "new title")).toEqual([
      { text: "old", kind: "removed" },
      { text: "new", kind: "added" },
      { text: " title", kind: "same" },
    ]);
  });

  it("refineWordSubstitution keeps whitespace and long pairs word-level", () => {
    expect(refineWordSubstitution("old title", "new heading")).toEqual([
      { text: "old title", kind: "removed" },
      { text: "new heading", kind: "added" },
    ]);
    expect(refineWordSubstitution("  ", " ")).toEqual([
      { text: "  ", kind: "removed" },
      { text: " ", kind: "added" },
    ]);
    const longOld = "x".repeat(65);
    const longNew = `y${"x".repeat(64)}`;
    expect(refineWordSubstitution(longOld, longNew)).toEqual([
      { text: longOld, kind: "removed" },
      { text: longNew, kind: "added" },
    ]);
    expect(refineWordSubstitution("", "gray")).toEqual([
      { text: "", kind: "removed" },
      { text: "gray", kind: "added" },
    ]);
  });

  it("leaves short unchanged runs in compare cells untouched", () => {
    const segments = computeWordDiff("The old title here", "The new title here");
    expect(collapseWordDiffCell(segments, "older")).toEqual([
      { collapsed: false, text: "The ", kind: "same" },
      { collapsed: false, text: "old", kind: "removed" },
      { collapsed: false, text: " title here", kind: "same" },
    ]);
    expect(collapseWordDiffCell(segments, "newer")).toEqual([
      { collapsed: false, text: "The ", kind: "same" },
      { collapsed: false, text: "new", kind: "added" },
      { collapsed: false, text: " title here", kind: "same" },
    ]);
  });

  it("keeps only the rendering side when collapsing", () => {
    const segments = computeWordDiff("grey old", "gray new");
    const older = collapseWordDiffCell(segments, "older");
    expect(older.some((part) => !part.collapsed && part.kind === "added")).toBe(
      false,
    );
    const newer = collapseWordDiffCell(segments, "newer");
    expect(
      newer.some((part) => !part.collapsed && part.kind === "removed"),
    ).toBe(false);
  });

  it("collapses a long middle run keeping context on both edges", () => {
    const pad = Array.from({ length: 30 }, (_, i) => `word${i}`).join(" ");
    const segments = computeWordDiff(`${pad} old ${pad}`, `${pad} new ${pad}`);
    const older = collapseWordDiffCell(segments, "older");
    expect(older).toEqual([
      { collapsed: true, hiddenWords: 22 },
      {
        collapsed: false,
        text: Array.from({ length: 8 }, (_, i) => `word${22 + i}`).join(" "),
        kind: "same",
      },
      { collapsed: false, text: "old", kind: "removed" },
      {
        collapsed: false,
        text: Array.from({ length: 8 }, (_, i) => `word${i}`).join(" "),
        kind: "same",
      },
      { collapsed: true, hiddenWords: 22 },
    ]);
    expect(collapsedWordDiffHiddenWords(older)).toBe(44);
  });

  it("keeps a middle run in reading order with context on both edges", () => {
    const pad = (from: number) =>
      Array.from({ length: 30 }, (_, i) => `word${from + i}`).join(" ");
    const segments = computeWordDiff(
      `${pad(0)} abc ${pad(30)} def ${pad(60)}`,
      `${pad(0)} xyz ${pad(30)} uvw ${pad(60)}`,
    );
    expect(collapseWordDiffCell(segments, "older")).toEqual([
      { collapsed: true, hiddenWords: 22 },
      {
        collapsed: false,
        text: Array.from({ length: 8 }, (_, i) => `word${22 + i}`).join(" "),
        kind: "same",
      },
      { collapsed: false, text: "abc", kind: "removed" },
      {
        collapsed: false,
        text: Array.from({ length: 8 }, (_, i) => `word${30 + i}`).join(" "),
        kind: "same",
      },
      { collapsed: true, hiddenWords: 14 },
      {
        collapsed: false,
        text: Array.from({ length: 8 }, (_, i) => `word${52 + i}`).join(" "),
        kind: "same",
      },
      { collapsed: false, text: "def", kind: "removed" },
      {
        collapsed: false,
        text: Array.from({ length: 8 }, (_, i) => `word${60 + i}`).join(" "),
        kind: "same",
      },
      { collapsed: true, hiddenWords: 22 },
    ]);
  });

  it("does not collapse a run exactly at the threshold", () => {
    const pad = Array.from({ length: 18 }, (_, i) => `word${i}`).join(" ");
    const segments = computeWordDiff(`${pad} old`, `${pad} new`);
    const older = collapseWordDiffCell(segments, "older");
    expect(older.some((part) => part.collapsed)).toBe(false);
    expect(collapsedWordDiffHiddenWords(older)).toBe(0);
  });

  it("never collapses a cell with no change to anchor to", () => {
    expect(collapseWordDiffCell([], "older")).toEqual([]);
    expect(
      collapseWordDiffCell([{ text: "Same value here", kind: "same" }], "newer"),
    ).toEqual([{ collapsed: false, text: "Same value here", kind: "same" }]);
  });

  it("names the hidden word count in the cell toggle template", () => {
    expect(formatCollapsedWordDiffCount("Show {0} unchanged words", 44)).toBe(
      "Show 44 unchanged words",
    );
    expect(formatCollapsedWordDiffCount("Show {0} unchanged words", 0)).toBe(
      "Show 0 unchanged words",
    );
  });
});
