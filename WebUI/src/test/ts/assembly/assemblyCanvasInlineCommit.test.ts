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
import type {
  OverlayField,
  OverlayFieldEdit,
} from "../../../main/ts/assembly/overlayFields";
import {
  buildCanvasInlineCommitEdit,
  buildCanvasInlineServerDraft,
  canvasInlineCommitOwnerId,
  captureCanvasInlineDirtyDraft,
  mergeCanvasInlineBaseline,
  refusedCanvasInlineFields,
  resolveCanvasInlineSavedServerValue,
} from "../../../main/ts/assembly/assemblyCanvasInlineCommit";

function field(
  overrides: Partial<OverlayField> & Pick<OverlayField, "name" | "kind">,
): OverlayField {
  return {
    value: "",
    label: overrides.name,
    readOnly: false,
    required: false,
    ...overrides,
  };
}

describe("assemblyCanvasInlineCommit (#9385 slice 3)", () => {
  it("prefers the sender's content id hint over the open page owner", () => {
    expect(canvasInlineCommitOwnerId(null, "10")).toBe("10");
    expect(canvasInlineCommitOwnerId("", "10")).toBe("10");
    expect(canvasInlineCommitOwnerId("   ", "10")).toBe("10");
    expect(canvasInlineCommitOwnerId(" 77 ", "10")).toBe("77");
    expect(canvasInlineCommitOwnerId("77", "10")).toBe("77");
  });

  it("normalizes and types the committed edit by field kind", () => {
    const text = buildCanvasInlineCommitEdit("10", "title", "  A\n B  ", {
      kind: "text",
    });
    expect(text.edit).toEqual({
      contentId: "10",
      name: "title",
      value: "A B",
    });
    expect(text.normalized).toBe("A B");
    expect(text.savedKey).toBe("10\ntitle");

    const longtext = buildCanvasInlineCommitEdit("10", "body", " a\r\nb ", {
      kind: "longtext",
    });
    expect(longtext.edit).toEqual({
      contentId: "10",
      name: "body",
      value: "a\nb",
    });

    const yesno = buildCanvasInlineCommitEdit("10", "flag", " YES ", {
      kind: "yesno",
    });
    expect(yesno.edit).toEqual({
      contentId: "10",
      name: "flag",
      value: "yes",
      dataType: "boolean",
    });

    const float = buildCanvasInlineCommitEdit("10", "price", " 1.5 ", {
      kind: "number",
      numericFloat: true,
    });
    expect(float.edit).toEqual({
      contentId: "10",
      name: "price",
      value: "1.5",
      dataType: "float",
    });

    const integer = buildCanvasInlineCommitEdit("10", "count", " 3 ", {
      kind: "number",
      numericFloat: false,
    });
    expect(integer.edit).toEqual({
      contentId: "10",
      name: "count",
      value: "3",
      dataType: "integer",
    });

    const link = buildCanvasInlineCommitEdit("10", "url", " /a ", {
      kind: "link",
    });
    expect(link.edit).toEqual({
      contentId: "10",
      name: "url",
      value: "/a",
      dataType: "link",
    });
  });

  it("selects only owner fields refused by number/date/datetime/yes-no gates", () => {
    const ownerFields = [
      field({ name: "a", kind: "number" }),
      field({ name: "b", kind: "date" }),
      field({ name: "c", kind: "datetime" }),
      field({ name: "d", kind: "yesno" }),
      field({ name: "e", kind: "text" }),
    ];
    const refused = refusedCanvasInlineFields(ownerFields, {
      badNumbers: ["a"],
      badDates: ["b"],
      badDatetimes: ["c", "e"],
      badYesNo: ["d"],
    });
    expect(refused.map((row) => row.name)).toEqual(["a", "b", "c", "d", "e"]);
    expect(
      refusedCanvasInlineFields(ownerFields, {
        badNumbers: [],
        badDates: [],
        badDatetimes: [],
        badYesNo: [],
      }),
    ).toEqual([]);
  });

  it("captures dirty drafts except the committed field", () => {
    const previousBaseline = new Map<string, string>([
      ["10\ntitle", "Old title"],
      ["10\nbody", "Old body"],
    ]);
    const visible: OverlayFieldEdit[] = [
      { contentId: "10", name: "title", value: "New title" },
      { contentId: "10", name: "body", value: "Old body" },
      { contentId: "10", name: "fresh", value: "Typed" },
    ];
    const draft = captureCanvasInlineDirtyDraft(
      visible,
      previousBaseline,
      "10\ntitle",
    );
    expect(draft).toEqual({ "10\nfresh": "Typed" });
  });

  it("adopts the saved server value for the page owner and the normalized value for a snippet owner", () => {
    const savedOverlay = [
      field({ name: "title", kind: "text", value: "Server title" }),
    ];
    expect(
      resolveCanvasInlineSavedServerValue(
        savedOverlay,
        "10",
        "10",
        "title",
        "Normalized",
      ),
    ).toBe("Server title");
    expect(
      resolveCanvasInlineSavedServerValue(
        savedOverlay,
        "10",
        "10",
        "missing",
        "Normalized",
      ),
    ).toBe("Normalized");
    expect(
      resolveCanvasInlineSavedServerValue(
        savedOverlay,
        "10",
        "77",
        "title",
        "Normalized",
      ),
    ).toBe("Normalized");
  });

  it("builds the server draft and field-bar rows skipping dirty drafts", () => {
    const savedOverlay = [
      field({ name: "title", kind: "text", value: "Server title" }),
      field({ name: "body", kind: "longtext", value: "Server body" }),
    ];
    const dirtyDraft = { "10\nbody": "Dirty body" };
    expect(
      buildCanvasInlineServerDraft(
        savedOverlay,
        "10",
        "10",
        dirtyDraft,
        "10\ntitle",
        "Server title",
      ),
    ).toEqual({
      draft: { "10\ntitle": "Server title" },
      savedBarFields: [{ name: "title", value: "Server title" }],
    });
    expect(
      buildCanvasInlineServerDraft(
        savedOverlay,
        "10",
        "77",
        {},
        "77\nsnippetField",
        "Snippet value",
      ),
    ).toEqual({
      draft: {
        "10\ntitle": "Server title",
        "10\nbody": "Server body",
        "77\nsnippetField": "Snippet value",
      },
      savedBarFields: [
        { name: "title", value: "Server title" },
        { name: "body", value: "Server body" },
      ],
    });
  });

  it("merges the post-save baseline with preserved dirty baselines and the saved key", () => {
    const previousBaseline = new Map<string, string>([
      ["10\nbody", "Old body"],
    ]);
    const nextBaseline = new Map<string, string>([
      ["10\nbody", "Server body"],
      ["10\ntitle", "Old title"],
    ]);
    const merged = mergeCanvasInlineBaseline(
      nextBaseline,
      previousBaseline,
      { "10\nbody": "Dirty body", "10\nfresh": "Typed" },
      "10\ntitle",
      "Server title",
    );
    expect(merged).toBe(nextBaseline);
    expect(merged.get("10\nbody")).toBe("Old body");
    expect(merged.get("10\ntitle")).toBe("Server title");
    expect(merged.has("10\nfresh")).toBe(false);
  });
});
