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

import { describe, it, expect } from "vitest";
import {
  filterAssetTypesByRecent,
  filterFoldersByRecent,
  filterTemplatesByRecent,
} from "@/home/create/recentFilter";

describe("recentFilter (#8543)", () => {
  it("narrows templates by recent template id and falls back to all", () => {
    const templates = [
      { id: "t1", name: "Home" },
      { id: "t2", name: "Article" },
    ];
    const recent = [{ id: "t2", name: "Article" }];
    expect(filterTemplatesByRecent(templates, recent, "recent")).toEqual([
      templates[1],
    ]);
    expect(filterTemplatesByRecent(templates, recent, "all")).toEqual(templates);
    expect(filterTemplatesByRecent(templates, [], "recent")).toEqual(templates);
  });

  it("narrows asset types by recent type ids", () => {
    const types = [
      { id: "percImage", name: "Image", contentTypeName: "percImageAsset" },
      { id: "percFile", name: "File", contentTypeName: "percFileAsset" },
    ];
    const recent = [
      { id: "percFile", name: "File", contentTypeName: "percFileAsset" },
    ];
    expect(filterAssetTypesByRecent(types, recent, "recent")).toEqual([
      types[1],
    ]);
    expect(filterAssetTypesByRecent(types, [], "recent")).toEqual(types);
  });

  it("narrows folders to root + recent folder paths, with fallback", () => {
    const folders = ["/Sites/B", "/Sites/B/blog", "/Sites/B/news"];
    expect(
      filterFoldersByRecent(folders, ["/Sites/B/blog"], "recent"),
    ).toEqual(["/Sites/B", "/Sites/B/blog"]);
    expect(filterFoldersByRecent(folders, [], "recent")).toEqual(folders);
    expect(filterFoldersByRecent(folders, ["/Sites/B/blog"], "all")).toEqual(
      folders,
    );
  });
});
