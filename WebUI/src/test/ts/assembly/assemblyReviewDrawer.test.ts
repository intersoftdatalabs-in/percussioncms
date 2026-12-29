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
  assemblyRevertDraft,
  assemblyReviewTestIdKey,
  buildAssemblyReviewEntries,
  resolveAssemblyRevertValue,
} from "../../../main/ts/assembly/assemblyReviewDrawer";

const overlayFields = [
  { name: "displaytitle", label: "Title", value: "Welcome" },
  { name: "summary", label: "Summary", value: "Old summary" },
];

function entries(
  overrides: Partial<Parameters<typeof buildAssemblyReviewEntries>[0]> = {},
) {
  return buildAssemblyReviewEntries({
    baseline: new Map([
      ["42\ndisplaytitle", "Welcome"],
      ["42\nsummary", "Old summary"],
    ]),
    visibleEdits: [],
    metadataEdits: [],
    overlayFields,
    ownerId: "42",
    ...overrides,
  });
}

describe("buildAssemblyReviewEntries (#9404)", () => {
  it("lists changed owner fields with baseline old values and labels", () => {
    const rows = entries({
      visibleEdits: [
        { contentId: "42", name: "displaytitle", value: "Edited title" },
      ],
    });
    expect(rows).toEqual([
      expect.objectContaining({
        key: "42\ndisplaytitle",
        contentId: "42",
        name: "displaytitle",
        label: "Title",
        binary: false,
        oldValue: "Welcome",
        newValue: "Edited title",
        oldKnown: true,
      }),
    ]);
  });

  it("omits fields whose visible value matches the baseline", () => {
    const rows = entries({
      visibleEdits: [
        { contentId: "42", name: "displaytitle", value: "Welcome" },
        { contentId: "42", name: "summary", value: "New summary" },
      ],
    });
    expect(rows.map((row) => row.name)).toEqual(["summary"]);
  });

  it("keeps same-named fields of different owners as separate rows", () => {
    const rows = entries({
      baseline: new Map([
        ["42\ndisplaytitle", "Welcome"],
        ["99\ndisplaytitle", "Snippet title"],
      ]),
      visibleEdits: [
        { contentId: "42", name: "displaytitle", value: "Page edit" },
        { contentId: "99", name: "displaytitle", value: "Snippet edit" },
      ],
    });
    expect(rows.map((row) => row.key)).toEqual([
      "42\ndisplaytitle",
      "99\ndisplaytitle",
    ]);
    expect(rows[1].oldValue).toBe("Snippet title");
    expect(assemblyReviewTestIdKey(rows[0])).toBe("42-displaytitle");
    expect(assemblyReviewTestIdKey(rows[1])).toBe("99-displaytitle");
  });

  it("falls back to the owner stored value when the baseline has no entry", () => {
    const rows = entries({
      baseline: new Map(),
      visibleEdits: [
        { contentId: "42", name: "summary", value: "Typed summary" },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].oldValue).toBe("Old summary");
    expect(rows[0].oldKnown).toBe(true);
  });

  it("marks non-owner rows without a baseline entry as old-unknown", () => {
    const rows = entries({
      baseline: new Map(),
      visibleEdits: [
        { contentId: "99", name: "displaytitle", value: "Snippet edit" },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].oldKnown).toBe(false);
    expect(rows[0].oldValue).toBe("");
  });

  it("lets metadata edits win over visible edits for the same key", () => {
    const rows = entries({
      visibleEdits: [
        { contentId: "42", name: "displaytitle", value: "Overlay edit" },
      ],
      metadataEdits: [
        { contentId: "42", name: "displaytitle", value: "Metadata edit" },
      ],
      metadataRows: [
        { name: "displaytitle", label: "Page Title", value: "Welcome" },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].newValue).toBe("Metadata edit");
    expect(rows[0].label).toBe("Page Title");
    expect(rows[0].oldValue).toBe("Welcome");
  });

  it("keeps a changed inline edit when a later unchanged occurrence follows (#9505)", () => {
    // Routine divergence: the inline preview edit does not mirror into
    // the field bar, so visibleEdits carries [changed iframe, unchanged
    // bar]. The change Save persists must stay listed (changed wins over
    // unchanged regardless of order).
    const rows = entries({
      visibleEdits: [
        { contentId: "42", name: "displaytitle", value: "Inline edit" },
        { contentId: "42", name: "displaytitle", value: "Welcome" },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].oldValue).toBe("Welcome");
    expect(rows[0].newValue).toBe("Inline edit");
  });

  it("keeps a changed visible edit when a later unchanged metadata occurrence follows (#9505)", () => {
    const rows = entries({
      visibleEdits: [
        { contentId: "42", name: "displaytitle", value: "Inline edit" },
      ],
      metadataEdits: [
        { contentId: "42", name: "displaytitle", value: "Welcome" },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].newValue).toBe("Inline edit");
  });

  it("lets a later changed occurrence win over an earlier unchanged one (#9505)", () => {
    const rows = entries({
      visibleEdits: [
        { contentId: "42", name: "displaytitle", value: "Welcome" },
        { contentId: "42", name: "displaytitle", value: "Bar edit" },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].newValue).toBe("Bar edit");
  });

  it("keeps first-change order across visible then metadata edits", () => {
    const rows = entries({
      visibleEdits: [
        { contentId: "42", name: "summary", value: "New summary" },
      ],
      metadataEdits: [
        { contentId: "42", name: "displaytitle", value: "New title" },
      ],
    });
    expect(rows.map((row) => row.name)).toEqual(["summary", "displaytitle"]);
  });

  it("non-owner unknown-old revert does not inject the owner's same-named stored value (#9474)", () => {
    const rows = entries({
      baseline: new Map(),
      visibleEdits: [
        { contentId: "99", name: "displaytitle", value: "Snippet edit" },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].oldKnown).toBe(false);
    // The stored overlay value is the page owner's ("Welcome" for
    // displaytitle on item 42). Resolving a revert for the snippet row
    // (99) must refuse it instead of restoring it into the snippet.
    expect(
      resolveAssemblyRevertValue(rows[0], {
        ownerId: "42",
        storedOverlayValue: "Welcome",
      }),
    ).toBeUndefined();
  });

  it("owner unknown-old revert may fall back to the owner's stored value (#9474)", () => {
    expect(
      resolveAssemblyRevertValue(
        { contentId: "42", oldKnown: false, oldValue: "" },
        { ownerId: "42", storedOverlayValue: "Old summary" },
      ),
    ).toBe("Old summary");
  });

  it("revert resolution prefers baseline, then the known old value (#9474)", () => {
    expect(
      resolveAssemblyRevertValue(
        { contentId: "99", oldKnown: true, oldValue: "Snippet title" },
        {
          baselineValue: "Baseline title",
          ownerId: "42",
          storedOverlayValue: "Welcome",
        },
      ),
    ).toBe("Baseline title");
    expect(
      resolveAssemblyRevertValue(
        { contentId: "99", oldKnown: true, oldValue: "Snippet title" },
        { ownerId: "42", storedOverlayValue: "Welcome" },
      ),
    ).toBe("Snippet title");
  });

  it("sanitizes test-id keys and builds an owner-keyed revert draft", () => {
    const rows = entries({
      visibleEdits: [
        { contentId: "42", name: "weird.name/x", value: "Changed" },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(assemblyReviewTestIdKey(rows[0])).toBe("42-weird-name-x");
    expect(assemblyRevertDraft(rows[0])).toEqual({
      "42\nweird.name/x": rows[0].oldValue,
    });
  });
});
