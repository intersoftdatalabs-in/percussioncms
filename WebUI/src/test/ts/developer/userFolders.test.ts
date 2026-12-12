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
  FOLDER_FILTER_ALL,
  FOLDER_FILTER_UNFILED,
  buildFolderOptions,
  buildItemFolderMap,
  findItemFolderGuid,
  matchesFolderFilter,
} from "../../../main/ts/developer/userFolders";
import type { UserFolderNode } from "../../../main/ts/api/developer/types";

const sampleNodes: UserFolderNode[] = [
  { guid: "0-130-1", parentGuid: null, name: "Editorial", nodeType: "FOLDER" },
  { guid: "0-130-2", parentGuid: "0-130-1", name: "News", nodeType: "FOLDER" },
  { guid: "0-130-3", parentGuid: null, name: "Archive", nodeType: "FOLDER" },
  {
    guid: "0-130-10",
    parentGuid: "0-130-2",
    name: "Page",
    nodeType: "PLACEHOLDER",
    objectKey: "percPage",
    objectGuid: "0-6-311",
  },
];

describe("userFolders helpers", () => {
  it("builds sorted folder options with nested paths", () => {
    const opts = buildFolderOptions(sampleNodes);
    expect(opts.map((o) => o.path)).toEqual(["Archive", "Editorial", "Editorial / News"]);
  });

  it("maps items by objectKey and objectGuid case-insensitively", () => {
    const map = buildItemFolderMap(sampleNodes);
    expect(findItemFolderGuid(map, "PERCPAGE")).toBe("0-130-2");
    expect(findItemFolderGuid(map, null, "0-6-311")).toBe("0-130-2");
    expect(findItemFolderGuid(map, "unknown")).toBe("");
  });

  it("filters items across All, Unfiled, and parent folder subtrees", () => {
    expect(matchesFolderFilter(FOLDER_FILTER_ALL, "", sampleNodes)).toBe(true);
    expect(matchesFolderFilter(FOLDER_FILTER_UNFILED, "", sampleNodes)).toBe(true);
    expect(matchesFolderFilter(FOLDER_FILTER_UNFILED, "0-130-2", sampleNodes)).toBe(false);
    // Parent folder "Editorial" (0-130-1) includes child folder "News" (0-130-2)
    expect(matchesFolderFilter("0-130-1", "0-130-2", sampleNodes)).toBe(true);
    expect(matchesFolderFilter("0-130-3", "0-130-2", sampleNodes)).toBe(false);
  });
});
