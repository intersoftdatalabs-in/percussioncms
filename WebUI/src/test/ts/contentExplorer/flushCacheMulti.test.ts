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

/**
 * Multi-select flush-assembler-cache parity (#7703, parent #4530).
 * One confirm posts flush-cache per checked page or asset; folders are
 * named and skipped; duplicates post once; the per-row report carries
 * summary counts; HTTP 400/403/404/409 name the failed row; cancel
 * flushes nothing; no whole-selection success claim on partial failure.
 */

import { describe, expect, it, vi } from "vitest";
import type {
  MenuAction,
  PSPathItem,
} from "../../../main/ts/api/contentExplorer/types";
import {
  describeFlushCacheBatch,
  flushAssemblerCacheForCheckedItems,
} from "../../../main/ts/api/contentExplorer/assemblyApi";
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
    name: "News",
    path: "/Sites/Demo",
    type: "folder",
    category: "folder",
    id: "7",
    ...overrides,
  };
}

function action(overrides: Partial<MenuAction> = {}): MenuAction {
  return {
    name: "flush_cache",
    label: "Flush Cache",
    sortRank: 0,
    menuType: "MENUITEM",
    ...overrides,
  };
}

describe("flush-cache multi-select (#7703)", () => {
  it("flushes each checked row and skips folders by name", async () => {
    let posts = 0;
    const result = await flushAssemblerCacheForCheckedItems(
      [item({ id: "42", name: "a" }), item({ id: "43", name: "b" }), folder()],
      async () => {
        posts += 1;
      },
    );
    expect(posts).toBe(2);
    expect(result.flushedIds).toEqual(["42", "43"]);
    expect(result.failures).toEqual([]);
    expect(result.skippedFolders).toEqual(["News"]);
    expect(describeFlushCacheBatch(result)).toMatch(/2 flushed, 1 skipped, 0 failed/);
    expect(describeFlushCacheBatch(result)).toMatch(/News/);
  });

  it("posts each checked id once when duplicated", async () => {
    let posts = 0;
    const result = await flushAssemblerCacheForCheckedItems(
      [item({ id: "42" }), item({ id: "42" })],
      async () => {
        posts += 1;
      },
    );
    expect(posts).toBe(1);
    expect(result.flushedIds).toEqual(["42"]);
  });

  it("names per-row HTTP failures and keeps the rest", async () => {
    let posts = 0;
    const result = await flushAssemblerCacheForCheckedItems(
      [item({ id: "42", name: "a" }), item({ id: "43", name: "b" })],
      async () => {
        posts += 1;
        if (posts === 2) {
          throw { status: 403, statusText: "x", body: "" };
        }
      },
    );
    expect(result.flushedIds).toEqual(["42"]);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0].status).toBe(403);
    expect(describeFlushCacheBatch(result)).toMatch(/b.*HTTP 403/);
    expect(describeFlushCacheBatch(result)).toMatch(/1 flushed, 0 skipped, 1 failed/);
  });

  it("treats an ok:false payload as that row's failure", async () => {
    const result = await flushAssemblerCacheForCheckedItems(
      [item({ id: "42", name: "a" }), item({ id: "43", name: "b" })],
      async () => ({ ok: false, message: "cache busy" }),
    );
    expect(result.flushedIds).toEqual([]);
    expect(result.failures).toHaveLength(2);
    expect(describeFlushCacheBatch(result)).toMatch(/a.*cache busy/);
  });

  it("a fully clean batch has no report text", async () => {
    const result = await flushAssemblerCacheForCheckedItems(
      [item({ id: "42" }), item({ id: "43" })],
      async () => ({ ok: true, message: "Assembler cache flushed" }),
    );
    expect(describeFlushCacheBatch(result)).toBeUndefined();
  });

  it("dispatch flush multi confirms once, then reports per-row", async () => {
    const flushCache = vi.fn(async () => undefined);
    const confirm = vi.fn(() => true);
    const result = await dispatchAction(action(), {
      item: item({ id: "42" }),
      selectedItems: [item({ id: "42", name: "a" }), item({ id: "43", name: "b" })],
      confirm,
      flushCache,
    });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(flushCache).toHaveBeenCalledTimes(2);
    expect(result.outcome).toBe("success");
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_FLUSH_OK);
  });

  it("dispatch flush multi cancel posts nothing", async () => {
    const flushCache = vi.fn(async () => undefined);
    const result = await dispatchAction(action(), {
      item: item({ id: "42" }),
      selectedItems: [item({ id: "42" }), item({ id: "43" })],
      confirm: () => false,
      flushCache,
    });
    expect(flushCache).not.toHaveBeenCalled();
    expect(result.outcome).toBeUndefined();
  });

  it("dispatch flush multi partial HTTP is not full success", async () => {
    let posts = 0;
    const flushCache = vi.fn(async () => {
      posts += 1;
      if (posts === 2) {
        throw { status: 404, statusText: "x", body: "" };
      }
    });
    const result = await dispatchAction(action(), {
      item: item({ id: "42" }),
      selectedItems: [item({ id: "42", name: "a" }), item({ id: "43", name: "b" })],
      confirm: () => true,
      flushCache,
    });
    expect(flushCache).toHaveBeenCalledTimes(2);
    expect(result.outcome).toBeUndefined();
    expect(result.messageKey).toBe(EXPLORER_MSG.FLUSH_CACHE_BATCH_INCOMPLETE);
    expect(result.messageText).toMatch(/HTTP 404/);
  });

  it("dispatch flush multi with only folders names nothing eligible", async () => {
    const flushCache = vi.fn(async () => undefined);
    const confirm = vi.fn(() => true);
    const result = await dispatchAction(action(), {
      item: folder(),
      selectedItems: [folder(), folder({ id: "8", name: "Archive" })],
      confirm,
      flushCache,
    });
    expect(confirm).not.toHaveBeenCalled();
    expect(flushCache).not.toHaveBeenCalled();
    expect(result.messageKey).toBe(EXPLORER_MSG.FLUSH_CACHE_NOTHING_ELIGIBLE);
  });
});
