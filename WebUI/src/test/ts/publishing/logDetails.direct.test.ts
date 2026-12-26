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

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  copyPublishLogItemLocation,
  extractLogItems,
  filterLogItems,
  publishLogItemCopyText,
  writeClipboardText,
  type PublishLogItem,
} from "@/publishing/logDetails";

/**
 * Direct edge branches of logDetails helpers (#9199) not covered by
 * logDetails.copy.test.tsx / logsFilter.test.ts: payload-shape precedence,
 * clipboard outcomes, and filter identity/casing.
 */
describe("extractLogItems payload shapes (#9199)", () => {
  it("returns [] for undefined, primitives, and shapeless objects", () => {
    expect(extractLogItems(undefined)).toEqual([]);
    expect(extractLogItems("raw text")).toEqual([]);
    expect(extractLogItems(7)).toEqual([]);
    expect(extractLogItems({})).toEqual([]);
    expect(extractLogItems({ unrelated: [1] })).toEqual([]);
  });

  it("wraps a single stored item object under each recognised key", () => {
    const item = { status: "Success", fileName: "a.html" };
    expect(extractLogItems({ SitePublishItem: item })).toEqual([item]);
    expect(extractLogItems({ items: item })).toEqual([item]);
    expect(extractLogItems({ results: item })).toEqual([item]);
  });

  it("prefers SitePublishItem over items over results", () => {
    const site = { fileName: "site.html" };
    const plain = { fileName: "plain.html" };
    const result = { fileName: "result.html" };
    expect(
      extractLogItems({ SitePublishItem: [site], items: [plain], results: [result] }),
    ).toEqual([site]);
    expect(extractLogItems({ items: [plain], results: [result] })).toEqual([plain]);
  });

  it("skips a recognised key holding a primitive and tries the next key", () => {
    const item = { fileName: "kept.html" };
    expect(extractLogItems({ SitePublishItem: "nope", items: [item] })).toEqual([
      item,
    ]);
    expect(extractLogItems({ SitePublishItem: 3, results: item })).toEqual([item]);
  });

  it("returns an empty raw array as-is instead of falling through", () => {
    expect(extractLogItems({ SitePublishItem: [], items: [{ fileName: "x" }] })).toEqual(
      [],
    );
  });
});

describe("copyPublishLogItemLocation outcomes (#9199)", () => {
  it("never calls the writer when there is no text to copy", async () => {
    const writeText = vi.fn(async () => true);
    const outcome = await copyPublishLogItemLocation(
      { fileLocation: "  ", fileName: undefined },
      writeText,
    );
    expect(outcome).toEqual({ kind: "missing" });
    expect(writeText).not.toHaveBeenCalled();
  });

  it("reports the trimmed text on success without mutating the item", async () => {
    const item: PublishLogItem = Object.freeze({
      fileLocation: " /sites/demo/index.html ",
      fileName: "index.html",
    });
    const outcome = await copyPublishLogItemLocation(item, async () => true);
    expect(outcome).toEqual({ kind: "copied", text: "/sites/demo/index.html" });
    expect(item.fileLocation).toBe(" /sites/demo/index.html ");
  });

  it("stringifies non-string location values before copying", () => {
    expect(publishLogItemCopyText({ fileLocation: 42 as unknown as string })).toBe(
      "42",
    );
    expect(publishLogItemCopyText({ fileName: null as unknown as string })).toBe("");
  });
});

describe("writeClipboardText (#9199)", () => {
  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");

  afterEach(() => {
    if (originalClipboard) {
      Object.defineProperty(navigator, "clipboard", originalClipboard);
    } else {
      Reflect.deleteProperty(navigator, "clipboard");
    }
    vi.restoreAllMocks();
  });

  function stubClipboard(writeText: (text: string) => Promise<void>): void {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
  }

  it("returns false when the clipboard API is unavailable", async () => {
    Reflect.deleteProperty(navigator, "clipboard");
    await expect(writeClipboardText("text")).resolves.toBe(false);
  });

  it("returns true after a resolved write with the exact text", async () => {
    const writeText = vi.fn(async (_text: string) => undefined);
    stubClipboard(writeText);
    await expect(writeClipboardText("/sites/demo/a.html")).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith("/sites/demo/a.html");
  });

  it("returns false when the clipboard write rejects", async () => {
    stubClipboard(async () => {
      throw new Error("permission denied");
    });
    await expect(writeClipboardText("text")).resolves.toBe(false);
  });
});

describe("filterLogItems identity and matching (#9199)", () => {
  const items: PublishLogItem[] = [
    { status: "Success", operation: "publish", fileName: "Home.html", contentid: 42 },
    { status: "Failed", operation: "takedown", fileLocation: "/sites/x/old.html", contentid: "7" },
  ];

  it("returns the same array for blank and whitespace-only queries", () => {
    expect(filterLogItems(items, "")).toBe(items);
    expect(filterLogItems(items, "   ")).toBe(items);
  });

  it("matches case-insensitively across fields including numeric content ids", () => {
    expect(filterLogItems(items, "HOME")).toHaveLength(1);
    expect(filterLogItems(items, "TAKEDOWN")).toHaveLength(1);
    expect(filterLogItems(items, "42")).toEqual([items[0]]);
    expect(filterLogItems(items, "old.html")).toEqual([items[1]]);
  });

  it("returns no rows when nothing matches", () => {
    expect(filterLogItems(items, "absent-token")).toEqual([]);
  });
});
