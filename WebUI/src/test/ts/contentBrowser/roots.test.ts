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
  commonContentBrowserRootPath,
  isContentBrowserPathBrowsableWithinRoot,
  isContentBrowserPathBrowsableWithinRoots,
  isContentBrowserPathWithinRoot,
  isContentBrowserPathWithinRoots,
  normalizeContentBrowserRootPath,
  resolveContentBrowserRootPath,
  resolveContentBrowserRoots,
} from "../../../main/ts/contentBrowser/roots";

describe("ContentBrowser roots scoping (#8340)", () => {
  it("maps named roots to CMS root paths", () => {
    expect(normalizeContentBrowserRootPath("sites")).toBe("/Sites");
    expect(normalizeContentBrowserRootPath("Assets")).toBe("/Assets");
    expect(normalizeContentBrowserRootPath("//Sites/")).toBe("/Sites");
    expect(resolveContentBrowserRoots("sites")).toEqual(["/Sites"]);
    expect(resolveContentBrowserRoots(["sites", "assets"])).toEqual([
      "/Sites",
      "/Assets",
    ]);
    expect(resolveContentBrowserRoots("all")).toEqual([]);
    expect(resolveContentBrowserRoots(["/"])).toEqual([]);
    expect(resolveContentBrowserRoots(["sites", "   "])).toEqual(["/Sites"]);
  });

  it("resolves the effective initial path for roots and initialPath", () => {
    expect(resolveContentBrowserRootPath("sites", null)).toBe("/Sites");
    expect(resolveContentBrowserRootPath("assets", null)).toBe("/Assets");
    expect(resolveContentBrowserRootPath("sites", "//Sites/Demo")).toBe(
      "/Sites/Demo",
    );
    expect(resolveContentBrowserRootPath("sites", "/Assets")).toBe("/Sites");
    expect(resolveContentBrowserRootPath(undefined, null)).toBe("/");
    expect(resolveContentBrowserRootPath(undefined, "//Sites/Demo")).toBe(
      "/Sites/Demo",
    );
    expect(resolveContentBrowserRootPath(["sites", "assets"], null)).toBe("/");
  });

  it("computes common ancestors and root membership", () => {
    expect(commonContentBrowserRootPath(["/Sites", "/Assets"])).toBe("/");
    expect(commonContentBrowserRootPath(["/Sites", "/Sites/A"])).toBe("/Sites");
    expect(isContentBrowserPathWithinRoot("/Sites/Demo", "/Sites")).toBe(true);
    expect(isContentBrowserPathWithinRoot("/Sites", "/Sites")).toBe(true);
    expect(isContentBrowserPathWithinRoot("/Assets/x", "/Sites")).toBe(false);
    expect(isContentBrowserPathWithinRoot("/Assets/x", "/Assets")).toBe(true);
    expect(
      isContentBrowserPathWithinRoot("/Folders/$System$/Assets/x", "/Assets"),
    ).toBe(true);
    expect(
      isContentBrowserPathWithinRoot(
        "/Folders/$System$/Assets/Images/x",
        "/Assets/Images",
      ),
    ).toBe(true);
  });

  it("separates browsable ancestors from strictly selectable paths", () => {
    expect(isContentBrowserPathWithinRoot("/Sites", "/Sites/SiteA")).toBe(false);
    expect(
      isContentBrowserPathBrowsableWithinRoot("/Sites", "/Sites/SiteA"),
    ).toBe(true);
    expect(
      isContentBrowserPathBrowsableWithinRoot("/Assets", "/Assets/Images"),
    ).toBe(true);
    expect(
      isContentBrowserPathBrowsableWithinRoot("/Folders", "/Assets/Images"),
    ).toBe(false);
    expect(
      isContentBrowserPathBrowsableWithinRoots("/Sites", [
        "/Sites/SiteA",
        "/Assets/Images",
      ]),
    ).toBe(true);
    expect(
      isContentBrowserPathWithinRoots("/Sites", [
        "/Sites/SiteA",
        "/Assets/Images",
      ]),
    ).toBe(false);
  });
});
