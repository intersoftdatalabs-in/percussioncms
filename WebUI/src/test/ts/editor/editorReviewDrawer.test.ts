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
  canReviewFromEditor,
  errorsWithoutField,
  revertedDraftValueForField,
  reviewDrawerEntries,
  reviewEntryLabel,
  takeStagedBinaryRevert,
} from "../../../main/ts/editor/editorReviewDrawer";

const saved = [
  { name: "sys_title", value: "Home" },
  { name: "body", value: "Old body" },
];

function stagedFile(name: string): File {
  return new File(["bytes"], name, { type: "image/png" });
}

describe("reviewDrawerEntries (#7524)", () => {
  it("omits unchanged fields and lists text old→new in loaded order", () => {
    const entries = reviewDrawerEntries(saved, { sys_title: "Draft" }, {}, {});
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      name: "sys_title",
      binary: false,
      oldValue: "Home",
      newValue: "Draft",
    });
  });

  it("is empty for a clean draft", () => {
    expect(
      reviewDrawerEntries(saved, { sys_title: "Home" }, {}, {}),
    ).toHaveLength(0);
  });

  it("ignores schema read-only names", () => {
    const entries = reviewDrawerEntries(
      saved,
      { sys_title: "Draft" },
      {},
      {},
      { ignoredNames: new Set(["sys_title"]) },
    );
    expect(entries).toHaveLength(0);
  });

  it("summarizes staged binaries and never dumps content", () => {
    const entries = reviewDrawerEntries(
      [{ name: "img", value: "stored.png" }],
      {},
      { img: stagedFile("new.png") },
      {},
      { binaryNames: new Set(["img"]) },
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      name: "img",
      binary: true,
      oldValue: "stored.png",
    });
    expect(entries[0]?.newValue).toContain("new.png");
    expect(entries[0]?.newValue).not.toContain("bytes");
  });

  it("summarizes a binary clear", () => {
    const entries = reviewDrawerEntries(
      [{ name: "img", value: "stored.png" }],
      {},
      {},
      { img: true },
      { binaryNames: new Set(["img"]) },
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      name: "img",
      binary: true,
      oldValue: "stored.png",
      newValue: "(removed)",
    });
  });

  it("appends staged binaries with no loaded row", () => {
    const entries = reviewDrawerEntries([], {}, { extra: stagedFile("a.png") }, {});
    expect(entries).toHaveLength(1);
    expect(entries[0]?.name).toBe("extra");
    expect(entries[0]?.binary).toBe(true);
  });

  it("treats a null payload as no text changes", () => {
    expect(reviewDrawerEntries(undefined, { sys_title: "x" }, {}, {})).toHaveLength(0);
  });
});

describe("revertedDraftValueForField (#7524)", () => {
  it("restores the stored value and reports unknown names", () => {
    expect(revertedDraftValueForField(saved, "body")).toBe("Old body");
    expect(revertedDraftValueForField(saved, "missing")).toBeUndefined();
    expect(revertedDraftValueForField(undefined, "sys_title")).toBeUndefined();
  });
});

describe("takeStagedBinaryRevert (#7875)", () => {
  it("drops a staged pick and keeps sibling picks", () => {
    const sibling = stagedFile("b.txt");
    const result = takeStagedBinaryRevert(
      { fileA: stagedFile("a.txt"), fileB: sibling },
      {},
      "fileA",
    );
    expect(result.kind).toBe("pick");
    if (result.kind === "pick") {
      expect(Object.keys(result.nextFiles)).toEqual(["fileB"]);
      expect(result.nextFiles["fileB"]).toBe(sibling);
    }
  });

  it("drops a staged clear", () => {
    const result = takeStagedBinaryRevert({}, { img: true }, "img");
    expect(result).toEqual({ kind: "clear", nextClears: {} });
  });

  it("reports none when the field has no staged binary state", () => {
    expect(
      takeStagedBinaryRevert({ other: stagedFile("o.txt") }, {}, "img"),
    ).toEqual({ kind: "none" });
    expect(takeStagedBinaryRevert({}, { other: true }, "img")).toEqual({
      kind: "none",
    });
  });

  it("prefers the staged pick when both pick and clear exist", () => {
    const result = takeStagedBinaryRevert(
      { img: stagedFile("new.png") },
      { img: true },
      "img",
    );
    // The pick wins: it is dropped and the clear is left for the text
    // path to ignore (a picked field never reads pendingClears).
    expect(result.kind).toBe("pick");
    if (result.kind === "pick") {
      expect(result.nextFiles).toEqual({});
    }
  });

  it("does not mutate the input maps", () => {
    const pendingFiles = { img: stagedFile("new.png") };
    const pendingClears = { img: true };
    takeStagedBinaryRevert(pendingFiles, pendingClears, "img");
    expect(Object.keys(pendingFiles)).toEqual(["img"]);
    expect(pendingClears).toEqual({ img: true });
  });
});

describe("errorsWithoutField (#7875)", () => {
  it("removes the reverted field entry and keeps the rest", () => {
    const prev = { sys_title: "Required", body: "Too long" };
    const next = errorsWithoutField(prev, "sys_title");
    expect(next).toEqual({ body: "Too long" });
    expect(prev).toEqual({ sys_title: "Required", body: "Too long" });
  });

  it("returns the same map when the field has no entry", () => {
    const prev = { body: "Too long" };
    expect(errorsWithoutField(prev, "sys_title")).toBe(prev);
  });
});

describe("reviewEntryLabel / canReviewFromEditor (#7524)", () => {
  it("prefers the row label and falls back to the field name", () => {
    expect(reviewEntryLabel("sys_title", { sys_title: "Title" })).toBe("Title");
    expect(reviewEntryLabel("sys_title")).toBe("sys_title");
  });

  it("is visible only in edit mode with unsaved changes", () => {
    expect(canReviewFromEditor("edit", true)).toBe(true);
    expect(canReviewFromEditor("edit", false)).toBe(false);
    expect(canReviewFromEditor("view", true)).toBe(false);
    expect(canReviewFromEditor("promote", true)).toBe(false);
  });
});
