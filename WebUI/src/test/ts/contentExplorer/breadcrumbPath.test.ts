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
  breadcrumbPathAt,
  buildExplorerDeepLink,
  collapseBreadcrumbSegments,
  EXPLORER_BREADCRUMB_MAX_VISIBLE,
  splitBreadcrumbSegments,
} from "../../../main/ts/contentExplorer/breadcrumbPath";

const PAGE_URL = "https://cms.example/Rhythmyx/cm/app/spa.jsp?entry=explorer";

describe("splitBreadcrumbSegments", () => {
  it("returns no segments for nullish, blank, and root paths", () => {
    expect(splitBreadcrumbSegments(null)).toEqual([]);
    expect(splitBreadcrumbSegments(undefined)).toEqual([]);
    expect(splitBreadcrumbSegments("")).toEqual([]);
    expect(splitBreadcrumbSegments("   ")).toEqual([]);
    expect(splitBreadcrumbSegments("/")).toEqual([]);
    expect(splitBreadcrumbSegments("///")).toEqual([]);
  });

  it("splits CMS folder paths and trims surrounding whitespace", () => {
    expect(splitBreadcrumbSegments("/Sites/Demo/About")).toEqual([
      "Sites",
      "Demo",
      "About",
    ]);
    expect(splitBreadcrumbSegments("  /Sites/ Demo / About  ")).toEqual([
      "Sites",
      "Demo",
      "About",
    ]);
  });

  it("normalizes Windows-style backslash separators", () => {
    expect(splitBreadcrumbSegments("Sites\\Demo\\About")).toEqual([
      "Sites",
      "Demo",
      "About",
    ]);
  });

  it("drops empty segments from duplicate or trailing separators", () => {
    expect(splitBreadcrumbSegments("//Sites//Demo/")).toEqual([
      "Sites",
      "Demo",
    ]);
  });
});

describe("breadcrumbPathAt", () => {
  const segments = ["Sites", "Demo", "About"];

  it("builds the cumulative CMS path up to and including the index", () => {
    expect(breadcrumbPathAt(segments, 0)).toBe("/Sites");
    expect(breadcrumbPathAt(segments, 1)).toBe("/Sites/Demo");
    expect(breadcrumbPathAt(segments, 2)).toBe("/Sites/Demo/About");
  });

  it("returns the root path for a negative index and clamps past the end", () => {
    expect(breadcrumbPathAt(segments, -1)).toBe("/");
    expect(breadcrumbPathAt(segments, 99)).toBe("/Sites/Demo/About");
  });

  it("returns the root path for an empty segment list", () => {
    expect(breadcrumbPathAt([], 0)).toBe("/");
  });
});

describe("collapseBreadcrumbSegments", () => {
  it("returns no crumbs for an empty trail", () => {
    expect(collapseBreadcrumbSegments([])).toEqual([]);
  });

  it("renders every segment with cumulative paths for short trails", () => {
    const crumbs = collapseBreadcrumbSegments(["Sites", "Demo", "About"]);
    expect(crumbs).toEqual([
      { kind: "segment", name: "Sites", path: "/Sites", index: 0 },
      { kind: "segment", name: "Demo", path: "/Sites/Demo", index: 1 },
      { kind: "segment", name: "About", path: "/Sites/Demo/About", index: 2 },
    ]);
  });

  it("keeps every segment when the trail length equals the visible limit", () => {
    const segments = ["a", "b", "c", "d"];
    const crumbs = collapseBreadcrumbSegments(
      segments,
      EXPLORER_BREADCRUMB_MAX_VISIBLE,
    );
    expect(crumbs).toHaveLength(4);
    expect(crumbs.every((crumb) => crumb.kind === "segment")).toBe(true);
    expect(crumbs[3]).toEqual({
      kind: "segment",
      name: "d",
      path: "/a/b/c/d",
      index: 3,
    });
  });

  it("collapses the middle while keeping the first segment and the tail", () => {
    const segments = ["Sites", "a", "b", "c", "d", "About"];
    const crumbs = collapseBreadcrumbSegments(segments, 4);
    expect(crumbs).toEqual([
      { kind: "segment", name: "Sites", path: "/Sites", index: 0 },
      { kind: "overflow", names: ["a", "b"] },
      { kind: "segment", name: "c", path: "/Sites/a/b/c", index: 3 },
      { kind: "segment", name: "d", path: "/Sites/a/b/c/d", index: 4 },
      {
        kind: "segment",
        name: "About",
        path: "/Sites/a/b/c/d/About",
        index: 5,
      },
    ]);
  });

  it("keeps the first segment plus one tail segment when the limit is 2", () => {
    const crumbs = collapseBreadcrumbSegments(["Sites", "a", "b", "c"], 2);
    expect(crumbs).toEqual([
      { kind: "segment", name: "Sites", path: "/Sites", index: 0 },
      { kind: "overflow", names: ["a", "b"] },
      { kind: "segment", name: "c", path: "/Sites/a/b/c", index: 3 },
    ]);
  });

  it("floors fractional limits and enforces a minimum visible limit of 2", () => {
    const segments = ["a", "b", "c", "d", "e"];
    // Limit 3 -> first + overflow(["b","c"]) + tail(["d","e"]) = 4 crumbs.
    const floored = collapseBreadcrumbSegments(segments, 3.9);
    expect(floored).toHaveLength(4);
    expect(floored[1]).toEqual({ kind: "overflow", names: ["b", "c"] });
    // Limit 1 / negative clamp to 2 -> first + overflow + last = 3 crumbs.
    const clamped = collapseBreadcrumbSegments(segments, 1);
    expect(clamped).toHaveLength(3);
    expect(clamped[1]).toEqual({ kind: "overflow", names: ["b", "c", "d"] });
    expect(collapseBreadcrumbSegments(segments, -5)).toEqual(clamped);
  });

  it("falls back to the default limit for zero or NaN limits", () => {
    const five = ["a", "b", "c", "d", "e"];
    // Default limit (4) collapses the middle of a 5-segment trail to
    // first + overflow(["b"]) + tail(["c","d","e"]) = 5 crumbs.
    const defaulted = collapseBreadcrumbSegments(five, 0);
    expect(defaulted).toHaveLength(5);
    expect(defaulted[1]).toEqual({ kind: "overflow", names: ["b"] });
    expect(collapseBreadcrumbSegments(five, Number.NaN)).toEqual(defaulted);
    expect(collapseBreadcrumbSegments(five)).toEqual(defaulted);
  });

  it("renders every segment when the limit is Infinity", () => {
    const segments = ["a", "b", "c", "d", "e", "f"];
    const crumbs = collapseBreadcrumbSegments(segments, Number.POSITIVE_INFINITY);
    expect(crumbs).toHaveLength(6);
    expect(crumbs.every((crumb) => crumb.kind === "segment")).toBe(true);
  });
});

describe("buildExplorerDeepLink", () => {
  it("adds the folder path to the Explorer deep link and preserves other params", () => {
    expect(
      buildExplorerDeepLink(
        "https://cms.example/Rhythmyx/cm/app/spa.jsp?entry=explorer&lang=en",
        "/Sites/Demo",
      ),
    ).toBe(
      `https://cms.example/Rhythmyx/cm/app/spa.jsp?entry=explorer&lang=en&path=${encodeURIComponent("/Sites/Demo")}`,
    );
  });

  it("overwrites an existing path parameter and strips the hash", () => {
    expect(
      buildExplorerDeepLink(`${PAGE_URL}&path=%2FStale#/old`, "/Sites/Demo/About"),
    ).toBe(
      `${PAGE_URL}&path=${encodeURIComponent("/Sites/Demo/About")}`,
    );
  });

  it("normalizes backslash folders and blank segments into a CMS path", () => {
    expect(buildExplorerDeepLink(PAGE_URL, "  Sites\\Demo//About ")).toBe(
      `${PAGE_URL}&path=${encodeURIComponent("/Sites/Demo/About")}`,
    );
  });

  it("encodes folder names with spaces and reserved characters", () => {
    const link = buildExplorerDeepLink(PAGE_URL, "/Sites/My Demo & More");
    expect(link).toContain("path=%2FSites%2FMy+Demo+%26+More");
    const parsed = new URL(link as string);
    expect(parsed.searchParams.get("path")).toBe("/Sites/My Demo & More");
  });

  it("returns null when the folder path is missing, blank, or root", () => {
    expect(buildExplorerDeepLink(PAGE_URL, null)).toBeNull();
    expect(buildExplorerDeepLink(PAGE_URL, undefined)).toBeNull();
    expect(buildExplorerDeepLink(PAGE_URL, "")).toBeNull();
    expect(buildExplorerDeepLink(PAGE_URL, "   ")).toBeNull();
    expect(buildExplorerDeepLink(PAGE_URL, "/")).toBeNull();
  });

  it("returns null when the page URL is missing, blank, or unparseable", () => {
    expect(buildExplorerDeepLink(null, "/Sites/Demo")).toBeNull();
    expect(buildExplorerDeepLink(undefined, "/Sites/Demo")).toBeNull();
    expect(buildExplorerDeepLink("   ", "/Sites/Demo")).toBeNull();
    expect(buildExplorerDeepLink("not a url", "/Sites/Demo")).toBeNull();
    expect(buildExplorerDeepLink("/relative/spa.jsp", "/Sites/Demo")).toBeNull();
  });
});
