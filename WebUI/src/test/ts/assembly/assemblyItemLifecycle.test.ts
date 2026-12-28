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
  assemblyCopyConfirmKey,
  assemblyCopyErrorKey,
  assemblyCopyLandingId,
  assemblyMoveErrorKey,
  assemblyRecycleErrorMessage,
  assemblyRecycleErrorKey,
  assemblyRecycleRoute,
  assemblyRenameErrorKey,
  assemblyRenameNameError,
  assemblySwitchItemParams,
  itemBaseName,
  itemPathAfterMove,
  itemPathAfterRename,
  joinFolderAndItemName,
} from "../../../main/ts/assembly/assemblyItemLifecycle";
import { EDITOR_MSG } from "../../../main/ts/editor/messages";

describe("assemblyItemLifecycle helpers (#9368)", () => {
  it("maps copy errors onto the shared client error keys", () => {
    expect(assemblyCopyErrorKey("bad_request")).toBe(EDITOR_MSG.COPY_BAD_REQUEST);
    expect(assemblyCopyErrorKey("forbidden")).toBe(EDITOR_MSG.COPY_FORBIDDEN);
    expect(assemblyCopyErrorKey("not_found")).toBe(EDITOR_MSG.COPY_NOT_FOUND);
    expect(assemblyCopyErrorKey("conflict")).toBe(EDITOR_MSG.COPY_CONFLICT);
    expect(assemblyCopyErrorKey("failed")).toBe(EDITOR_MSG.COPY_FAILED);
  });

  it("maps rename, move, and recycle errors onto the shared keys", () => {
    expect(assemblyRenameErrorKey("bad_request")).toBe(EDITOR_MSG.RENAME_BAD_REQUEST);
    expect(assemblyRenameErrorKey("forbidden")).toBe(EDITOR_MSG.RENAME_FORBIDDEN);
    expect(assemblyRenameErrorKey("not_found")).toBe(EDITOR_MSG.RENAME_NOT_FOUND);
    expect(assemblyRenameErrorKey("no_folder")).toBe(EDITOR_MSG.RENAME_FAILED);
    expect(assemblyMoveErrorKey("conflict")).toBe(EDITOR_MSG.MOVE_CONFLICT);
    expect(assemblyMoveErrorKey("forbidden")).toBe(EDITOR_MSG.MOVE_FORBIDDEN);
    expect(assemblyMoveErrorKey("not_found")).toBe(EDITOR_MSG.MOVE_NOT_FOUND);
    expect(assemblyMoveErrorKey("failed")).toBe(EDITOR_MSG.MOVE_FAILED);
    expect(assemblyRecycleErrorKey("folder")).toBe(EDITOR_MSG.RECYCLE_FOLDER);
    expect(assemblyRecycleErrorKey("conflict")).toBe(EDITOR_MSG.RECYCLE_CONFLICT);
    expect(assemblyRecycleErrorKey("forbidden")).toBe(EDITOR_MSG.RECYCLE_FORBIDDEN);
    expect(assemblyRecycleErrorKey("not_found")).toBe(EDITOR_MSG.RECYCLE_NOT_FOUND);
    expect(assemblyRecycleErrorKey("failed")).toBe(EDITOR_MSG.RECYCLE_FAILED);
  });

  it("names the item in the recycle error via the shared formatter", () => {
    const translate = (key: string) => `t:${key}`;
    expect(
      assemblyRecycleErrorMessage(
        EDITOR_MSG.RECYCLE_NOT_FOUND,
        "Home",
        translate,
      ),
    ).toBe(`t:${EDITOR_MSG.RECYCLE_NOT_FOUND} (Home)`);
    expect(
      assemblyRecycleErrorMessage(EDITOR_MSG.RECYCLE_FAILED, "", translate),
    ).toBe(`t:${EDITOR_MSG.RECYCLE_FAILED}`);
  });

  it("validates the rename listing name (NUL, blank, slash)", () => {
    expect(assemblyRenameNameError("Home Renamed")).toBeNull();
    expect(assemblyRenameNameError("  Home  ")).toBeNull();
    expect(assemblyRenameNameError("Bad\u0000Name")).toBe(
      EDITOR_MSG.RENAME_NAME_NUL,
    );
    expect(assemblyRenameNameError("   ")).toBe(EDITOR_MSG.RENAME_BAD_REQUEST);
    expect(assemblyRenameNameError("a/b")).toBe(EDITOR_MSG.RENAME_BAD_REQUEST);
    expect(assemblyRenameNameError("a\\b")).toBe(EDITOR_MSG.RENAME_BAD_REQUEST);
  });

  it("picks the right confirm message for copy kinds", () => {
    expect(assemblyCopyConfirmKey("copy")).toBe(EDITOR_MSG.CONFIRM_NEW_COPY);
    expect(assemblyCopyConfirmKey("promotable")).toBe(
      EDITOR_MSG.CONFIRM_PROMOTABLE,
    );
  });

  it("parses the copy landing id from numeric and GUID results", () => {
    expect(
      assemblyCopyLandingId({
        itemId: "99",
        folderPath: "//Sites/Demo",
        promotable: false,
      }),
    ).toBe(99);
    expect(
      assemblyCopyLandingId({
        itemId: "1-101-77",
        folderPath: "//Sites/Demo",
        promotable: true,
      }),
    ).toBe(77);
    expect(
      assemblyCopyLandingId({
        itemId: "",
        folderPath: "//Sites/Demo",
        promotable: false,
      }),
    ).toBeNull();
  });

  it("derives item paths after rename and move", () => {
    expect(itemBaseName("//Sites/Demo/Home")).toBe("Home");
    expect(itemBaseName("//Sites/Demo/Home/")).toBe("Home");
    expect(itemBaseName("/")).toBe("");
    expect(joinFolderAndItemName("//Sites/Demo", "Home")).toBe(
      "//Sites/Demo/Home",
    );
    expect(joinFolderAndItemName("/", "Home")).toBe("/Home");
    expect(joinFolderAndItemName("", "Home")).toBe("");
    expect(itemPathAfterRename("//Sites/Demo/Home", "Home Renamed")).toBe(
      "//Sites/Demo/Home Renamed",
    );
    expect(itemPathAfterRename("Home", "Home Renamed")).toBe("");
    expect(itemPathAfterMove("//Sites/Demo/Home", "//Sites/Other")).toBe(
      "//Sites/Other/Home",
    );
    expect(itemPathAfterMove("", "//Sites/Other")).toBe("");
  });

  it("routes recycle exits to the former parent explorer folder", () => {
    expect(assemblyRecycleRoute("//Sites/Demo/Home")).toBe(
      "/explorer?path=%2FSites%2FDemo",
    );
    expect(assemblyRecycleRoute("")).toBe("/explorer");
  });

  it("switches contentId and drops stale warningMessage params", () => {
    const params = new URLSearchParams(
      "entry=assembly&contentId=42&templateId=7&mode=layout&warningMessage=old",
    );
    const next = assemblySwitchItemParams(params, 99);
    expect(next.get("contentId")).toBe("99");
    expect(next.get("templateId")).toBe("7");
    expect(next.get("mode")).toBe("layout");
    expect(next.has("warningMessage")).toBe(false);
    // Original params are not mutated.
    expect(params.get("contentId")).toBe("42");
  });
});
