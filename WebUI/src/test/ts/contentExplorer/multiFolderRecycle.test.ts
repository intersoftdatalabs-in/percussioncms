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
import type { PSPathItem } from "../../../main/ts/api/contentExplorer/types";
import { EXPLORER_MSG } from "../../../main/ts/contentExplorer/messages";
import { message } from "../../../main/ts/i18n/message";
import {
  formatMultiFolderRecycleStatus,
  multiRecycleOutcome,
  partitionMultiFolderRecycle,
  recycleCheckedItems,
} from "../../../main/ts/contentExplorer/multiFolderRecycle";

const page = (name: string, path: string): PSPathItem => ({
  id: name,
  name,
  path,
  type: "percPage",
  category: "page",
  leaf: true,
});

const folder = (name: string, path: string): PSPathItem => ({
  id: name,
  name,
  path: path.endsWith("/") ? path : `${path}/`,
  type: "folder",
  category: "folder",
  leaf: false,
});

const failRecycle = async (): Promise<never> => {
  throw new Error("must not be called");
};

describe("multi-select recycle (#4857 / #9805)", () => {
  it("partitions folders to the folder recycle call and pages to the item call", () => {
    const parts = partitionMultiFolderRecycle([
      folder("Section", "/Assets/Section"),
      page("Home", "/Assets/Section/Home"),
      page("Logo", "/Assets/Section/Logo"),
    ]);
    expect(parts.folders.map((item) => item.name)).toEqual(["Section"]);
    expect(parts.recyclable.map((item) => item.name)).toEqual(["Home", "Logo"]);
    expect(parts.missingPath).toEqual([]);
  });

  it("recycles mixed items and folders with the folder recycle call", async () => {
    const itemCalls: string[] = [];
    const folderCalls: Array<[string, string]> = [];
    const result = await recycleCheckedItems(
      [
        page("Home", "/Assets/Home"),
        folder("Section", "/Assets/Section"),
        page("Logo", "/Assets/Logo"),
      ],
      async (source) => {
        itemCalls.push(source);
      },
      async (source, item) => {
        folderCalls.push([source, String(item.id)]);
      },
    );
    expect(itemCalls).toEqual(["/Assets/Home", "/Assets/Logo"]);
    expect(folderCalls).toEqual([["/Assets/Section/", "Section"]]);
    expect(result.recycledNames).toEqual(["Home", "Logo", "Section"]);
    expect(result.failures).toEqual([]);
    expect(result.fullSuccess).toBe(true);
    expect(multiRecycleOutcome(result)).toBe("success");
    const text = formatMultiFolderRecycleStatus(result);
    expect(text).toContain("3");
    expect(text).toContain(
      message(EXPLORER_MSG.MULTI_RECYCLE_RECYCLED).replace(
        "{names}",
        "Home, Logo, Section",
      ),
    );
    expect(text).not.toContain(
      message(EXPLORER_MSG.MULTI_RECYCLE_PARTIAL).slice(0, 12),
    );
  });

  it("keeps earlier recycles when a later HTTP recycle fails and names both sides", async () => {
    const recycled: string[] = [];
    const result = await recycleCheckedItems(
      [
        folder("RecycledFolder", "/Assets/RecycledFolder"),
        page("Ok", "/Assets/Ok"),
        page("Missing", "/Assets/Missing"),
      ],
      async (source) => {
        if (source.endsWith("Missing")) {
          throw { status: 404, statusText: "Not Found", body: {} };
        }
        recycled.push(source);
      },
      async (source) => {
        recycled.push(source);
      },
    );
    expect(recycled).toEqual(["/Assets/Ok", "/Assets/RecycledFolder/"]);
    expect(result.recycledNames).toEqual(["Ok", "RecycledFolder"]);
    expect(result.failures.map((failure) => failure.name)).toEqual(["Missing"]);
    expect(result.fullSuccess).toBe(false);
    expect(multiRecycleOutcome(result)).toBe("partial");
    const text = formatMultiFolderRecycleStatus(result);
    expect(text).toContain("Recycled: Ok, RecycledFolder");
    expect(text).toContain("Missing");
    expect(text).toContain("were not rolled back");
    expect(text).not.toBe(
      message(EXPLORER_MSG.MULTI_RECYCLE_SUCCESS).replace("{count}", "2"),
    );
  });

  it("names per-folder HTTP failures and stays partial", async () => {
    const result = await recycleCheckedItems(
      [
        folder("Locked", "/Assets/Locked"),
        page("Ok", "/Assets/Ok"),
      ],
      async () => {},
      async () => {
        throw { status: 409, statusText: "Conflict", body: {} };
      },
    );
    expect(result.recycledNames).toEqual(["Ok"]);
    expect(result.failures).toEqual([
      { name: "Locked", message: message(EXPLORER_MSG.ACTION_DELETE_CONFLICT) },
    ]);
    expect(multiRecycleOutcome(result)).toBe("partial");
    const text = formatMultiFolderRecycleStatus(result);
    expect(text).toContain("Recycled: Ok");
    expect(text).toContain("Locked");
  });

  it("does not report success when every row fails", async () => {
    const result = await recycleCheckedItems(
      [folder("Only", "/Assets/Only")],
      failRecycle,
      failRecycle,
    );
    expect(result.fullSuccess).toBe(false);
    expect(multiRecycleOutcome(result)).toBe("none");
    const text = formatMultiFolderRecycleStatus(result);
    expect(text).toContain("Only");
    expect(text).toContain(message(EXPLORER_MSG.MULTI_RECYCLE_NONE));
  });

  it("treats rows with no path as failures, not recycles", async () => {
    const parts = partitionMultiFolderRecycle([
      { ...page("NoPath", ""), path: "" },
      { ...folder("NoPathFolder", ""), path: "" },
    ]);
    expect(parts.recyclable).toEqual([]);
    expect(parts.folders).toEqual([]);
    expect(parts.missingPath.map((item) => item.id)).toEqual([
      "NoPath",
      "NoPathFolder",
    ]);
  });
});
