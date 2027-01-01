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
import {
  fallbackLabelFromKey,
  message,
} from "../../../main/ts/i18n/message";
import {
  formatMultiFolderMoveStatus,
  isFolderMoveIntoItselfOrDescendant,
  moveCheckedItemsToFolder,
  multiMoveOutcome,
  partitionMultiFolderMove,
} from "../../../main/ts/contentExplorer/multiFolderMove";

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

const failMove = async (): Promise<never> => {
  throw new Error("must not be called");
};

describe("multi-select move to one folder (#4856 / #9805)", () => {
  it("partitions folders to the folder move call and pages to the item call", () => {
    const parts = partitionMultiFolderMove([
      folder("Section", "/Assets/Section"),
      page("Home", "/Assets/Section/Home"),
      page("Logo", "/Assets/Section/Logo"),
    ]);
    expect(parts.folders.map((item) => item.name)).toEqual(["Section"]);
    expect(parts.movable.map((item) => item.name)).toEqual(["Home", "Logo"]);
    expect(parts.missingPath).toEqual([]);
  });

  it("moves mixed items and folders to one destination", async () => {
    const itemCalls: Array<[string, string]> = [];
    const folderCalls: Array<[string, string]> = [];
    const result = await moveCheckedItemsToFolder(
      [
        page("Home", "/Assets/Home"),
        folder("Section", "/Assets/Section"),
        page("Logo", "/Assets/Logo"),
      ],
      "/Assets/Dest",
      async (source, target) => {
        itemCalls.push([source, target]);
      },
      async (source, target) => {
        folderCalls.push([source, target]);
      },
    );
    expect(itemCalls).toEqual([
      ["/Assets/Home", "/Assets/Dest"],
      ["/Assets/Logo", "/Assets/Dest"],
    ]);
    expect(folderCalls).toEqual([["/Assets/Section/", "/Assets/Dest"]]);
    expect(result.movedNames).toEqual(["Home", "Logo", "Section"]);
    expect(result.failures).toEqual([]);
    expect(result.fullSuccess).toBe(true);
    expect(multiMoveOutcome(result)).toBe("success");
    const text = formatMultiFolderMoveStatus(result, "/Assets/Dest");
    expect(text).toContain("3");
    expect(text).toContain(message(EXPLORER_MSG.MULTI_MOVE_MOVED).replace(
      "{names}",
      "Home, Logo, Section",
    ));
    expect(text).not.toContain(
      message(EXPLORER_MSG.MULTI_MOVE_PARTIAL).slice(0, 12),
    );
  });

  it("guards a folder from being moved into itself or a descendant", async () => {
    expect(
      isFolderMoveIntoItselfOrDescendant("/Assets/Section/", "/Assets/Section"),
    ).toBe(true);
    expect(
      isFolderMoveIntoItselfOrDescendant(
        "/Assets/Section",
        "/Assets/Section/Child/",
      ),
    ).toBe(true);
    expect(
      isFolderMoveIntoItselfOrDescendant(
        "/Assets/Section",
        "/Assets/SectionChild",
      ),
    ).toBe(false);
    expect(
      isFolderMoveIntoItselfOrDescendant("/Assets/Section", "/Assets/Dest"),
    ).toBe(false);
    // Listing folder rows use the repository form while the picker uses
    // the finder path; both resolve to the same folder (#9805).
    expect(
      isFolderMoveIntoItselfOrDescendant(
        "/Folders/$System$/Assets/Section/",
        "/Assets/Section",
      ),
    ).toBe(true);
    expect(
      isFolderMoveIntoItselfOrDescendant(
        "/Folders/$System$/Assets/Section/",
        "/Assets/Section/Child",
      ),
    ).toBe(true);
    expect(
      isFolderMoveIntoItselfOrDescendant(
        "/Folders/$System$/Assets/Section/",
        "/Assets/Dest",
      ),
    ).toBe(false);

    const folderCalls: Array<[string, string]> = [];
    const result = await moveCheckedItemsToFolder(
      [folder("Section", "/Assets/Section")],
      "/Assets/Section/Child",
      failMove,
      async (source, target) => {
        folderCalls.push([source, target]);
      },
    );
    expect(folderCalls).toEqual([]);
    expect(result.movedNames).toEqual([]);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.name).toBe("Section");
    expect(result.failures[0]?.message).toBe(
      message(EXPLORER_MSG.DROP_INVALID_DESCENDANT).replace(
        "{path}",
        "/Assets/Section/Child",
      ),
    );
    expect(result.fullSuccess).toBe(false);
    expect(multiMoveOutcome(result)).toBe("none");
  });

  it("keeps earlier moves when a later HTTP move fails and names both sides", async () => {
    const moved: string[] = [];
    const result = await moveCheckedItemsToFolder(
      [
        folder("MovedFolder", "/Assets/MovedFolder"),
        page("Ok", "/Assets/Ok"),
        page("Missing", "/Assets/Missing"),
      ],
      "/Assets/Dest",
      async (source) => {
        if (source.endsWith("Missing")) {
          throw { status: 404, statusText: "Not Found", body: {} };
        }
        moved.push(source);
      },
      async (source) => {
        moved.push(source);
      },
    );
    expect(moved).toEqual(["/Assets/Ok", "/Assets/MovedFolder/"]);
    expect(result.movedNames).toEqual(["Ok", "MovedFolder"]);
    expect(result.failures.map((failure) => failure.name)).toEqual(["Missing"]);
    expect(result.fullSuccess).toBe(false);
    expect(multiMoveOutcome(result)).toBe("partial");
    const text = formatMultiFolderMoveStatus(result, "/Assets/Dest");
    expect(text).toContain("Moved: Ok, MovedFolder");
    expect(text).toContain("Missing");
    expect(text).toContain("were not rolled back");
    expect(text).not.toBe(
      message(EXPLORER_MSG.MULTI_MOVE_SUCCESS)
        .replace("{count}", "2")
        .replace("{path}", "/Assets/Dest"),
    );
  });

  it("names per-folder HTTP failures and stays partial", async () => {
    const result = await moveCheckedItemsToFolder(
      [
        folder("Locked", "/Assets/Locked"),
        page("Ok", "/Assets/Ok"),
      ],
      "/Assets/Dest",
      async () => {},
      async () => {
        throw { status: 403, statusText: "Forbidden", body: {} };
      },
    );
    expect(result.movedNames).toEqual(["Ok"]);
    expect(result.failures).toEqual([
      { name: "Locked", message: message(EXPLORER_MSG.PERMISSION_DENIED) },
    ]);
    expect(multiMoveOutcome(result)).toBe("partial");
    const text = formatMultiFolderMoveStatus(result, "/Assets/Dest");
    expect(text).toContain("Moved: Ok");
    expect(text).toContain("Locked");
  });

  it("does not report success when every row fails", async () => {
    const result = await moveCheckedItemsToFolder(
      [folder("Only", "/Assets/Only")],
      "/Assets/Only/Sub",
      failMove,
      failMove,
    );
    expect(result.fullSuccess).toBe(false);
    expect(multiMoveOutcome(result)).toBe("none");
    expect(formatMultiFolderMoveStatus(result, "/Assets/Only/Sub")).toContain(
      "Only",
    );
    expect(formatMultiFolderMoveStatus(result, "/Assets/Only/Sub")).toContain(
      message(EXPLORER_MSG.MULTI_MOVE_NONE),
    );
  });

  it("treats rows with no path as failures, not moves", async () => {
    const parts = partitionMultiFolderMove([
      { ...page("NoPath", ""), path: "" },
      { ...folder("NoPathFolder", ""), path: "" },
    ]);
    expect(parts.movable).toEqual([]);
    expect(parts.folders).toEqual([]);
    expect(parts.missingPath.map((item) => item.id)).toEqual([
      "NoPath",
      "NoPathFolder",
    ]);
  });

  it("falls back to the catalog unnamed item for nameless rows", async () => {
    const blank: PSPathItem = {
      id: "blank",
      name: "",
      path: "",
      type: "percPage",
      category: "page",
      leaf: true,
    };
    const blankFolder: PSPathItem = {
      id: "blank-folder",
      name: "",
      path: "",
      type: "folder",
      category: "folder",
      leaf: false,
    };
    const prior = (window as unknown as { I18N?: unknown }).I18N;
    // Simulate a non-English session catalog: a hardcoded "(unnamed)"
    // literal would ignore this stub and fail the assertions below.
    (window as unknown as { I18N: { message: (k: string) => string } }).I18N = {
      message: (key: string) =>
        key === EXPLORER_MSG.MULTI_UNNAMED_ITEM
          ? "[article-sans-nom]"
          : fallbackLabelFromKey(key),
    };
    try {
      const result = await moveCheckedItemsToFolder(
        [blank, blankFolder],
        "/Assets/Dest",
        failMove,
        failMove,
      );
      // Resolved through EXPLORER_MSG so session locales apply, not a
      // hardcoded English literal.
      const unnamed = "[article-sans-nom]";
      expect(result.failures.map((failure) => failure.name)).toEqual([
        unnamed,
        unnamed,
      ]);
      expect(formatMultiFolderMoveStatus(result, "/Assets/Dest")).toContain(
        unnamed,
      );
    } finally {
      (window as unknown as { I18N?: unknown }).I18N = prior;
    }
  });
});
