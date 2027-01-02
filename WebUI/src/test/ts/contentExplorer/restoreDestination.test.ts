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
import { originalParentPathForRecycledItem } from "../../../main/ts/contentExplorer/restoreDestination";

describe("originalParentPathForRecycledItem (#9919)", () => {
  it("strips the repository Recycling prefix to the live parent", () => {
    expect(
      originalParentPathForRecycledItem({
        folderPaths: ["//Folders/$System$/Recycling/Sites/home"],
      }),
    ).toBe("/Sites/home");
  });

  it("strips the finder Recycling prefix to the live parent", () => {
    expect(
      originalParentPathForRecycledItem({
        folderPaths: ["/Recycling/Assets"],
      }),
    ).toBe("/Assets");
  });

  it("drops a trailing separator on the recycled parent", () => {
    expect(
      originalParentPathForRecycledItem({
        folderPaths: ["//Folders/$System$/Recycling/Sites/home/"],
      }),
    ).toBe("/Sites/home");
  });

  it("falls back to folderPath when folderPaths is absent", () => {
    expect(
      originalParentPathForRecycledItem({
        folderPath: "/Recycling/Sites/home",
      }),
    ).toBe("/Sites/home");
  });

  it("derives the parent from an item path when folder paths are absent", () => {
    expect(
      originalParentPathForRecycledItem({ path: "/Recycling/Assets/qa4700" }),
    ).toBe("/Assets");
    expect(
      originalParentPathForRecycledItem({
        path: "//Folders/$System$/Recycling/Sites/home/qa4700",
      }),
    ).toBe("/Sites/home");
  });

  it("returns null when the parent cannot be derived", () => {
    expect(originalParentPathForRecycledItem({})).toBeNull();
    expect(
      originalParentPathForRecycledItem({ folderPaths: [] }),
    ).toBeNull();
    expect(
      originalParentPathForRecycledItem({
        folderPaths: ["//Folders/$System$/Recycling"],
      }),
    ).toBeNull();
    expect(
      originalParentPathForRecycledItem({
        folderPaths: ["/Sites/home"],
      }),
    ).toBeNull();
  });
});
