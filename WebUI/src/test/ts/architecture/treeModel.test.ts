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
  countNavTreeNodes,
  flattenNavTree,
  isNavBranch,
  mapSectionNodeToTree,
  normalizeChildNodes,
  parseSectionNodePayload,
  sectionTypeLabel,
} from "../../../main/ts/architecture/treeModel";
import type { SectionNodeWire } from "../../../main/ts/api/architecture/types";

function wire(
  overrides: Partial<SectionNodeWire> & Record<string, unknown>,
): SectionNodeWire {
  return overrides as SectionNodeWire;
}

describe("treeModel normalizeChildNodes (#9278)", () => {
  it("returns [] for nullish and non-object inputs", () => {
    expect(normalizeChildNodes(null)).toEqual([]);
    expect(normalizeChildNodes(undefined)).toEqual([]);
    expect(normalizeChildNodes("node")).toEqual([]);
    expect(normalizeChildNodes(42)).toEqual([]);
  });

  it("filters null and non-object entries out of arrays", () => {
    const a = wire({ id: "a" });
    const b = wire({ id: "b" });
    expect(normalizeChildNodes([a, null, "x", 7, b])).toEqual([a, b]);
  });

  it("wraps a single object node in an array", () => {
    const only = wire({ id: "only" });
    expect(normalizeChildNodes(only)).toEqual([only]);
  });

  it("unwraps SectionNode and childNodes wrapper objects recursively", () => {
    const a = wire({ id: "a" });
    expect(normalizeChildNodes({ SectionNode: [a] })).toEqual([a]);
    expect(normalizeChildNodes({ childNodes: a })).toEqual([a]);
    expect(normalizeChildNodes({ SectionNode: { childNodes: [a] } })).toEqual([
      a,
    ]);
  });
});

describe("treeModel parseSectionNodePayload (#9278)", () => {
  it("returns null for empty and non-object payloads", () => {
    expect(parseSectionNodePayload(null)).toBeNull();
    expect(parseSectionNodePayload(undefined)).toBeNull();
    expect(parseSectionNodePayload("node")).toBeNull();
    expect(parseSectionNodePayload(7)).toBeNull();
    expect(parseSectionNodePayload([])).toBeNull();
  });

  it("takes the first element of array payloads", () => {
    const first = wire({ id: "first", title: "First" });
    expect(parseSectionNodePayload([first, wire({ id: "second" })])).toBe(
      first,
    );
  });

  it("unwraps SectionNode / sectionNode roots", () => {
    const inner = wire({ id: "s1", title: "Site" });
    expect(parseSectionNodePayload({ SectionNode: inner })).toBe(inner);
    expect(parseSectionNodePayload({ sectionNode: inner })).toBe(inner);
  });

  it("descends into a wrapper that carries only children", () => {
    const child = wire({ id: "c1", title: "Child" });
    const payload = { childNodes: [child] };
    expect(parseSectionNodePayload(payload)).toBe(child);
  });

  it("returns a plain node object unchanged", () => {
    const node = wire({ id: "s1", title: "Site", childNodes: [] });
    expect(parseSectionNodePayload(node)).toBe(node);
  });
});

describe("treeModel mapSectionNodeToTree (#9278)", () => {
  it("maps wire fields, lowercases the section type, and recurses", () => {
    const tree = mapSectionNodeToTree(
      wire({
        id: "root",
        title: "Home",
        folderPath: "/Sites/Demo",
        sectionType: "SECTION",
        requiresLogin: true,
        childNodes: [
          wire({ id: "child", title: "Blog", sectionType: "Blog" }),
        ],
      }),
    );
    expect(tree).toEqual({
      id: "root",
      title: "Home",
      folderPath: "/Sites/Demo",
      sectionType: "section",
      requiresLogin: true,
      children: [
        {
          id: "child",
          title: "Blog",
          folderPath: null,
          sectionType: "blog",
          requiresLogin: false,
          children: [],
        },
      ],
    });
  });

  it("defaults sectionType to section, requiresLogin to false unless strictly true", () => {
    const tree = mapSectionNodeToTree(
      wire({ id: "n", title: "N", requiresLogin: "yes" }),
    );
    expect(tree.sectionType).toBe("section");
    expect(tree.requiresLogin).toBe(false);
  });

  it("falls back title to folderPath, then to id; synthesizes anon ids", () => {
    const byFolder = mapSectionNodeToTree(
      wire({ id: "n1", folderPath: "/Sites/X" }),
    );
    expect(byFolder.title).toBe("/Sites/X");

    const byId = mapSectionNodeToTree(wire({ id: "n2" }));
    expect(byId.title).toBe("n2");

    const anon = mapSectionNodeToTree(wire({ title: "  Untitled  " }));
    expect(anon.id).toBe("anon-Untitled-0");
    expect(anon.title).toBe("Untitled");
  });

  it("reads children from ChildNodes and SectionNode wrapper keys", () => {
    const tree = mapSectionNodeToTree(
      wire({
        id: "root",
        title: "Root",
        ChildNodes: [wire({ id: "a", title: "A" })],
      }),
    );
    expect(tree.children.map((c) => c.id)).toEqual(["a"]);

    const wrapped = mapSectionNodeToTree(
      wire({
        id: "root",
        title: "Root",
        SectionNode: [wire({ id: "b", title: "B" })],
      }),
    );
    expect(wrapped.children.map((c) => c.id)).toEqual(["b"]);
  });

  it("skips children whose id is already an ancestor (cycle guard)", () => {
    const tree = mapSectionNodeToTree(
      wire({
        id: "root",
        title: "Root",
        childNodes: [
          wire({
            id: "mid",
            title: "Mid",
            childNodes: [wire({ id: "root", title: "Loop" })],
          }),
        ],
      }),
    );
    expect(tree.children).toHaveLength(1);
    expect(tree.children[0].children).toEqual([]);
  });

  it("accepts array-form ids from duplicate Jackson getters", () => {
    const tree = mapSectionNodeToTree(
      wire({ id: ["arr-id"], title: "Arr" }),
    );
    expect(tree.id).toBe("arr-id");
  });
});

describe("treeModel count/flatten/branch (#9278)", () => {
  const tree = mapSectionNodeToTree(
    wire({
      id: "root",
      title: "Root",
      childNodes: [
        wire({
          id: "a",
          title: "A",
          childNodes: [wire({ id: "a1", title: "A1" })],
        }),
        wire({ id: "b", title: "B" }),
      ],
    }),
  );

  it("counts every node depth-first, and 0 for nullish roots", () => {
    expect(countNavTreeNodes(tree)).toBe(4);
    expect(countNavTreeNodes(null)).toBe(0);
    expect(countNavTreeNodes(undefined)).toBe(0);
  });

  it("flattens depth-first with the root first, and [] for nullish", () => {
    expect(flattenNavTree(tree).map((n) => n.id)).toEqual([
      "root",
      "a",
      "a1",
      "b",
    ]);
    expect(flattenNavTree(null)).toEqual([]);
    expect(flattenNavTree(undefined)).toEqual([]);
  });

  it("classifies branches by child presence", () => {
    expect(isNavBranch(tree)).toBe(true);
    expect(isNavBranch(tree.children[1])).toBe(false);
  });
});

describe("treeModel sectionTypeLabel (#9278)", () => {
  it("returns null for plain sections and labels for known link/blog types", () => {
    expect(sectionTypeLabel("section")).toBeNull();
    expect(sectionTypeLabel("SECTION")).toBeNull();
    expect(sectionTypeLabel("sectionlink")).toBe("Section link");
    expect(sectionTypeLabel("externallink")).toBe("External link");
    expect(sectionTypeLabel("blog")).toBe("Blog");
  });

  it("passes unknown types through unchanged (original casing)", () => {
    expect(sectionTypeLabel("CustomType")).toBe("CustomType");
  });
});
