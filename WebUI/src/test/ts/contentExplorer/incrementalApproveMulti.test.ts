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

/**
 * Multi-select approve / unapprove parity (#7701, parent #4530).
 * One confirm posts per checked row; folders named and skipped; per-item
 * HTTP 400/403/404/409 never claim whole-selection success; cancel posts
 * nothing.
 */

import { describe, expect, it, vi } from "vitest";
import type {
  MenuAction,
  PSPathItem,
} from "../../../main/ts/api/contentExplorer/types";
import {
  approveSelectedItemsToIncrementalQueue,
  describeApproveBatch,
  describeUnapproveBatch,
  unapproveSelectedItemsOnIncrementalQueue,
} from "../../../main/ts/api/contentExplorer/incrementalApproveApi";
import { dispatchAction } from "../../../main/ts/contentExplorer/actionDispatch";
import { EXPLORER_MSG } from "../../../main/ts/contentExplorer/messages";

function item(overrides: Partial<PSPathItem> = {}): PSPathItem {
  return {
    name: "page",
    path: "/Sites/Demo/page",
    type: "percPage",
    id: "42",
    ...overrides,
  };
}

function folder(overrides: Partial<PSPathItem> = {}): PSPathItem {
  return {
    name: "Pages",
    path: "/Sites/Demo",
    type: "folder",
    category: "folder",
    id: "7",
    ...overrides,
  };
}

function action(overrides: Partial<MenuAction> = {}): MenuAction {
  return {
    name: "approve_incremental",
    label: "Approve",
    sortRank: 0,
    menuType: "MENUITEM",
    ...overrides,
  };
}

describe("incremental multi approve/unapprove (#7701)", () => {
  it("approves each checked row and skips folders by name", async () => {
    const seen: string[] = [];
    const result = await approveSelectedItemsToIncrementalQueue(
      [item({ id: "42", name: "a" }), item({ id: "43", name: "b" }), folder()],
      async (id) => {
        seen.push(id);
      },
    );
    expect(seen).toEqual(["42", "43"]);
    expect(result.okIds).toEqual(["42", "43"]);
    expect(result.failures).toEqual([]);
    expect(result.skippedFolders).toEqual(["Pages"]);
    expect(describeApproveBatch(result)).toMatch(/Pages/);
  });

  it("posts each checked id once when duplicated", async () => {
    const seen: string[] = [];
    const result = await approveSelectedItemsToIncrementalQueue(
      [item({ id: "42" }), item({ id: "42" })],
      async (id) => {
        seen.push(id);
      },
    );
    expect(seen).toEqual(["42"]);
    expect(result.okIds).toEqual(["42"]);
  });

  it("names per-item HTTP failures and keeps the rest", async () => {
    const result = await approveSelectedItemsToIncrementalQueue(
      [item({ id: "42", name: "a" }), item({ id: "43", name: "b" })],
      async (id) => {
        if (id === "43") {
          throw { status: 403, statusText: "x", body: "" };
        }
      },
    );
    expect(result.okIds).toEqual(["42"]);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0].status).toBe(403);
    expect(describeApproveBatch(result)).toMatch(/b.*HTTP 403/);
  });

  it("unapproves each checked row and skips folders by name", async () => {
    const seen: string[] = [];
    const result = await unapproveSelectedItemsOnIncrementalQueue(
      [item({ id: "42", name: "a" }), folder()],
      async (id) => {
        seen.push(id);
      },
    );
    expect(seen).toEqual(["42"]);
    expect(result.okIds).toEqual(["42"]);
    expect(result.skippedFolders).toEqual(["Pages"]);
    expect(describeUnapproveBatch(result)).toMatch(/Pages/);
  });

  it("dispatch approve multi confirms once, then reports per-row", async () => {
    const approveIncremental = vi.fn(async () => undefined);
    const confirm = vi.fn(() => true);
    const result = await dispatchAction(
      action({ name: "approve_incremental" }),
      {
        item: item({ id: "42" }),
        selectedItems: [item({ id: "42", name: "a" }), item({ id: "43", name: "b" })],
        confirm,
        approveIncremental,
      },
    );
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(approveIncremental).toHaveBeenCalledTimes(2);
    expect(result.refresh).toBe(true);
    expect(result.approvedItemIds).toEqual(["42", "43"]);
  });

  it("dispatch approve multi cancel posts nothing", async () => {
    const approveIncremental = vi.fn(async () => undefined);
    const result = await dispatchAction(
      action({ name: "approve_incremental" }),
      {
        item: item({ id: "42" }),
        selectedItems: [item({ id: "42" }), item({ id: "43" })],
        confirm: () => false,
        approveIncremental,
      },
    );
    expect(approveIncremental).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("dispatch approve multi partial HTTP is not full success", async () => {
    const approveIncremental = vi.fn(async (id: string) => {
      if (id === "43") {
        throw { status: 409, statusText: "x", body: "" };
      }
    });
    const result = await dispatchAction(
      action({ name: "approve_incremental" }),
      {
        item: item({ id: "42" }),
        selectedItems: [item({ id: "42", name: "a" }), item({ id: "43", name: "b" })],
        confirm: () => true,
        approveIncremental,
      },
    );
    expect(approveIncremental).toHaveBeenCalledTimes(2);
    expect(result.messageKey).toBe(
      EXPLORER_MSG.APPROVE_INCREMENTAL_BATCH_INCOMPLETE,
    );
    expect(result.messageText).toMatch(/HTTP 409/);
  });

  it("dispatch unapprove multi confirms once and reports", async () => {
    const unapproveIncremental = vi.fn(async () => undefined);
    const confirm = vi.fn(() => true);
    const result = await dispatchAction(
      action({ name: "unapprove_incremental" }),
      {
        item: item({ id: "42" }),
        selectedItems: [
          item({ id: "42", name: "a" }),
          folder({ name: "Pages" }),
          item({ id: "44", name: "c" }),
        ],
        confirm,
        unapproveIncremental,
      },
    );
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(unapproveIncremental).toHaveBeenCalledTimes(2);
    expect(result.refresh).toBe(true);
    expect(result.unapprovedItemIds).toEqual(["42", "44"]);
    expect(result.messageText).toMatch(/Pages/);
  });
});
