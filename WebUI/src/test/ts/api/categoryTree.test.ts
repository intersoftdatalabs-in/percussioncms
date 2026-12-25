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

import { beforeEach, describe, expect, it, vi } from "vitest";
import * as client from "../../../main/ts/api/client";
import { fetchCategoryTree } from "../../../main/ts/api/categoryTree";
import { PATHS } from "../../../main/ts/api/paths";

vi.mock("../../../main/ts/api/client", () => ({
  get: vi.fn(),
}));

const WIRE_TREE = {
  title: "Categories",
  allowedSites: "mysite",
  topLevelNodes: [
    {
      id: 101,
      title: "News",
      selectable: true,
      deleted: false,
      createdBy: "alice",
      children: [
        { id: "news/local", title: 42, selectable: 1, children: [] },
        { title: "Untitled child" },
      ],
    },
    {
      id: "events",
      title: "Events",
      selectable: false,
      childNodes: [{ id: "events/2026", title: "2026", children: [] }],
    },
  ],
};

describe("fetchCategoryTree (#9128 direct behavioral tests)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("GETs the category-all endpoint and normalizes the wire tree", async () => {
    vi.mocked(client.get).mockResolvedValue(WIRE_TREE);

    const tree = await fetchCategoryTree();

    expect(client.get).toHaveBeenCalledTimes(1);
    expect(client.get).toHaveBeenCalledWith(PATHS.CATEGORY_ALL);
    expect(tree.title).toBe("Categories");
    expect(tree.allowedSites).toBe("mysite");
    expect(tree.topLevelNodes).toHaveLength(2);

    const news = tree.topLevelNodes[0];
    // Numeric ids/titles are stringified; selectable is coerced to boolean.
    expect(news?.id).toBe("101");
    expect(news?.title).toBe("News");
    expect(news?.selectable).toBe(true);
    expect(news?.deleted).toBe(false);
    expect(news?.createdBy).toBe("alice");
    // Server `children` becomes the internal `childNodes`.
    expect(news?.childNodes).toHaveLength(2);
    expect(news?.childNodes[0]?.title).toBe("42");
    expect(news?.childNodes[0]?.selectable).toBe(true);
    // Missing fields default instead of leaking undefined.
    expect(news?.childNodes[1]?.id).toBe("");
    expect(news?.childNodes[1]?.selectable).toBe(false);
    expect(news?.childNodes[1]?.childNodes).toEqual([]);
  });

  it("accepts the legacy childNodes wire key when children is absent (#7989)", async () => {
    vi.mocked(client.get).mockResolvedValue(WIRE_TREE);

    const tree = await fetchCategoryTree();

    const events = tree.topLevelNodes[1];
    expect(events?.childNodes).toEqual([
      {
        id: "events/2026",
        title: "2026",
        selectable: false,
        childNodes: [],
        deleted: undefined,
        createdBy: undefined,
      },
    ]);
  });

  it("prefers the server children key over childNodes when both are present", async () => {
    vi.mocked(client.get).mockResolvedValue({
      topLevelNodes: [
        {
          id: "n1",
          title: "Node",
          children: [{ id: "from-children", title: "C", children: [] }],
          childNodes: [{ id: "from-legacy", title: "L", children: [] }],
        },
      ],
    });

    const tree = await fetchCategoryTree();

    expect(tree.topLevelNodes[0]?.childNodes.map((n) => n.id)).toEqual([
      "from-children",
    ]);
  });

  it("scopes the request to a trimmed, URL-encoded site name", async () => {
    vi.mocked(client.get).mockResolvedValue({ topLevelNodes: [] });

    await fetchCategoryTree("  My Site/Sub  ");

    expect(client.get).toHaveBeenCalledWith(
      `${PATHS.CATEGORY_ALL}/${encodeURIComponent("My Site/Sub")}`,
    );
  });

  it("treats a blank site name as unscoped", async () => {
    vi.mocked(client.get).mockResolvedValue({ topLevelNodes: [] });

    await fetchCategoryTree("   ");

    expect(client.get).toHaveBeenCalledWith(PATHS.CATEGORY_ALL);
  });

  it("normalizes null and malformed payloads to an empty titled tree", async () => {
    vi.mocked(client.get).mockResolvedValue(null);
    await expect(fetchCategoryTree()).resolves.toEqual({
      title: "Categories",
      allowedSites: undefined,
      topLevelNodes: [],
    });

    vi.mocked(client.get).mockResolvedValue("not-a-tree");
    await expect(fetchCategoryTree()).resolves.toEqual({
      title: "Categories",
      allowedSites: undefined,
      topLevelNodes: [],
    });

    vi.mocked(client.get).mockResolvedValue({ topLevelNodes: "nope" });
    await expect(fetchCategoryTree()).resolves.toEqual({
      title: "Categories",
      allowedSites: undefined,
      topLevelNodes: [],
    });
  });

  it("drops non-string allowedSites and non-boolean deleted/createdBy on the wire", async () => {
    vi.mocked(client.get).mockResolvedValue({
      title: "Custom",
      allowedSites: ["mysite"],
      topLevelNodes: [
        {
          id: "n1",
          title: "Node",
          deleted: "yes",
          createdBy: 7,
          children: [],
        },
      ],
    });

    const tree = await fetchCategoryTree();

    expect(tree.title).toBe("Custom");
    expect(tree.allowedSites).toBeUndefined();
    expect(tree.topLevelNodes[0]?.deleted).toBeUndefined();
    expect(tree.topLevelNodes[0]?.createdBy).toBeUndefined();
  });

  it("propagates request failures to the caller", async () => {
    const failure = new Error("category service unavailable");
    vi.mocked(client.get).mockRejectedValue(failure);

    await expect(fetchCategoryTree()).rejects.toBe(failure);
  });
});
