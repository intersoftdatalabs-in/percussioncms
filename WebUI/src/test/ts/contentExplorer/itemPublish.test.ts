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
import type { PSPathItem } from "../../../main/ts/api/contentExplorer/types";

const findChildren = vi.hoisted(() => vi.fn());

vi.mock("../../../main/ts/api/contentExplorer/pathApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/contentExplorer/pathApi")>();
  return { ...actual, findChildren };
});

import {
  buildBulkStageRows,
  describeRemoveFromStagingBatch,
  describeStageBatch,
  describeTakedownBatch,
  formatTakedownConfirmBody,
  isPublishNowActionName,
  isPublishingHistoryActionName,
  isRemoveFromStagingActionName,
  isStageActionName,
  isTakedownActionName,
  linkedPagePathsForConfirm,
  listStageFolderChildren,
  loadLinkedPagesForTakedown,
  parseLinkedPagesForTakedown,
  describePublishBatch,
  preflightPublishSelection,
  publishSelectedFolder,
  publishSelectedItem,
  publishSelectedItems,
  removeFromStagingSelectedFolder,
  removeFromStagingSelectedItem,
  removeFromStagingSelectedItems,
  resolvePublishKind,
  stageSelectedFolder,
  stageSelectedItem,
  stageSelectedItems,
  takedownSelectedItem,
  takedownSelectedItems,
} from "../../../main/ts/contentExplorer/itemPublish";

afterEach(() => {
  findChildren.mockReset();
  vi.restoreAllMocks();
});

function item(overrides: Partial<PSPathItem> = {}): PSPathItem {
  return {
    name: "page",
    path: "/Sites/Demo/page",
    type: "percPage",
    id: "42",
    ...overrides,
  };
}

describe("isPublishNowActionName", () => {
  it("matches Publish Now and the FastForward EI alias case- and separator-blind", () => {
    expect(isPublishNowActionName("Publish_Now")).toBe(true);
    expect(isPublishNowActionName("publish_now")).toBe(true);
    expect(isPublishNowActionName("publish-now")).toBe(true);
    expect(isPublishNowActionName("EI_Publish_Now")).toBe(true);
    expect(isPublishNowActionName("ei-publish-now")).toBe(true);
    expect(isPublishNowActionName("Publish_Now_Extra")).toBe(false);
    expect(isPublishNowActionName("Takedown")).toBe(false);
    expect(isPublishNowActionName(undefined)).toBe(false);
  });
});

describe("publishSelectedItem", () => {
  it("GETs sitemanage publish/page for a page", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(await publishSelectedItem(item())).toBe(true);
    const url = String(global.fetch.mock.calls[0]?.[0] ?? "");
    expect(url).toContain("sitemanage/publish/page/42");
    expect(url).not.toContain("demandpublishing");
  });

  it("GETs sitemanage publish/resource for an asset", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(
      await publishSelectedItem(
        item({ path: "/Assets/img.png", type: "percImageAsset", id: "99" }),
      ),
    ).toBe(true);
    expect(String(global.fetch.mock.calls[0]?.[0] ?? "")).toContain(
      "sitemanage/publish/resource/99",
    );
  });

  it("returns false without an id", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    expect(await publishSelectedItem(item({ id: "" }))).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("submits non-page/non-asset rows via the page endpoint and lets the engine decide", async () => {
    vi.spyOn(global, "fetch").mockImplementation(
      async () =>
        new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const template = item({
      name: "base",
      path: "/Design/Templates/base",
      type: "percTemplate",
      category: "template",
      id: "77",
    });
    const link = item({
      name: "ext",
      path: "/Other/ext",
      type: "percExternalLink",
      id: "88",
    });
    // Endpoint affinity stays none, but that is never an availability gate:
    // generics ride the page endpoint and the engine accepts or rejects.
    expect(resolvePublishKind(template)).toBe("none");
    expect(resolvePublishKind(link)).toBe("none");
    expect(await publishSelectedItem(template)).toBe(true);
    expect(await publishSelectedItem(link)).toBe(true);
    const urls = vi.mocked(global.fetch).mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("/publish/page/77"))).toBe(true);
    expect(urls.some((url) => url.includes("/publish/page/88"))).toBe(true);
  });

  it("throws when the publish GET returns 403 or 500", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(
        new Response("denied", { status: 403, statusText: "Forbidden" }),
      )
      .mockResolvedValueOnce(
        new Response("boom", { status: 500, statusText: "Server Error" }),
      );
    await expect(publishSelectedItem(item())).rejects.toMatchObject({
      status: 403,
    });
    await expect(publishSelectedItem(item())).rejects.toMatchObject({
      status: 500,
    });
  });

  it("throws when the publish GET fails on the network", async () => {
    vi.spyOn(global, "fetch").mockRejectedValueOnce(
      new TypeError("Failed to fetch"),
    );
    await expect(publishSelectedItem(item())).rejects.toThrow("Failed to fetch");
  });

  it("throws on HTTP 200 unwrapped FORBIDDEN instead of returning true", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "FORBIDDEN" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(publishSelectedItem(item())).rejects.toThrow("FORBIDDEN");
  });

  it("throws on wrapped SitePublishResponse BADCONFIG warning", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          SitePublishResponse: {
            status: "BADCONFIG",
            warningMessage:
              "Could not connect to publishing server, please check publishing server configuration.",
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );
    await expect(publishSelectedItem(item())).rejects.toThrow(
      "Could not connect to publishing server",
    );
  });

  it("publishes direct children of a folder and skips nested folders", async () => {
    findChildren.mockResolvedValue([
      item({ id: "42", name: "Home" }),
      item({
        id: "8",
        name: "Nested",
        path: "/Sites/Demo/News/Nested",
        type: "folder",
        leaf: false,
      }),
      item({
        id: "77",
        name: "base",
        path: "/Design/Templates/base",
        type: "percTemplate",
        category: "template",
      }),
      item({
        id: "99",
        name: "logo",
        path: "/Assets/logo.png",
        type: "percImageAsset",
      }),
    ]);
    vi.spyOn(global, "fetch").mockImplementation(
      async () =>
        new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const result = await publishSelectedFolder(
      item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
    );
    expect(findChildren).toHaveBeenCalledWith("/Sites/Demo/News");
    expect(result.publishedIds).toEqual(["42", "77", "99"]);
    expect(result.skippedFolders).toEqual(["Nested"]);
    expect(result.failures).toEqual([]);
    const urls = vi.mocked(global.fetch).mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("/publish/page/42"))).toBe(true);
    expect(urls.some((url) => url.includes("/publish/page/77"))).toBe(true);
    expect(urls.some((url) => url.includes("/publish/resource/99"))).toBe(true);
  });

  it("records FORBIDDEN on a folder child and does not count it published", async () => {
    findChildren.mockResolvedValue([item({ id: "42", name: "Home" })]);
    // Fresh Response per call: the folder lock preflight (#9876) reads the
    // checkout-owner fetch before the publish fetch for the same child.
    vi.spyOn(global, "fetch").mockImplementation(
      async () =>
        new Response(JSON.stringify({ status: "BADCONFIG" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const result = await publishSelectedFolder(
      item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
    );
    expect(result.publishedIds).toEqual([]);
    expect(result.failures[0]?.message).toMatch(/BADCONFIG/);
  });

  it("does not list children for a non-folder", async () => {
    const result = await publishSelectedFolder(item());
    expect(findChildren).not.toHaveBeenCalled();
    expect(result.publishedIds).toEqual([]);
  });

  it("skips a folder child checked out to another user and publishes the rest (#9876)", async () => {
    findChildren.mockResolvedValue([
      item({ id: "42", name: "Home" }),
      item({ id: "43", name: "About" }),
    ]);
    vi.spyOn(global, "fetch").mockImplementation(
      async () =>
        new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const result = await publishSelectedFolder(
      item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      {
        lookupLock: (id: string) =>
          Promise.resolve({
            itemName: id,
            checkOutUser: id === "42" ? "Editor2" : "",
            currentUser: "Admin",
          }),
      },
    );
    expect(result.publishedIds).toEqual(["43"]);
    expect(result.failures).toEqual([
      expect.objectContaining({
        id: "42",
        name: "Home",
        message: expect.stringContaining("Checked out to Editor2"),
      }),
    ]);
    const urls = vi.mocked(global.fetch).mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("/publish/page/42"))).toBe(false);
    expect(urls.some((url) => url.includes("/publish/page/43"))).toBe(true);
    expect(describePublishBatch(result) ?? "").toContain(
      "Home (Checked out to Editor2)",
    );
  });

  it("publishes a folder child checked out to me and fails open on lookup error (#9876)", async () => {
    findChildren.mockResolvedValue([
      item({ id: "42", name: "Home" }),
      item({ id: "43", name: "About" }),
    ]);
    vi.spyOn(global, "fetch").mockImplementation(
      async () =>
        new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const result = await publishSelectedFolder(
      item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      {
        lookupLock: (id: string) =>
          id === "43"
            ? Promise.reject(new Error("HTTP 403"))
            : Promise.resolve({
                itemName: id,
                checkOutUser: "admin",
                currentUser: "Admin",
              }),
      },
    );
    expect(result.publishedIds).toEqual(["42", "43"]);
    expect(result.failures).toEqual([]);
  });

  it("publishes each eligible item and records a 403 without stopping the batch", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/publish/page/43")) {
        return new Response("denied", { status: 403, statusText: "Forbidden" });
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const result = await publishSelectedItems([
      item({ id: "42", name: "Home" }),
      item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      item({ id: "43", name: "About" }),
      item({
        id: "99",
        name: "logo",
        path: "/Assets/logo.png",
        type: "percImageAsset",
      }),
    ]);
    expect(result.publishedIds).toEqual(["42", "99"]);
    expect(result.skippedFolders).toEqual(["News"]);
    expect(result.failures).toEqual([
      expect.objectContaining({ id: "43", name: "About", status: 403 }),
    ]);
    const urls = global.fetch.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("/publish/page/42"))).toBe(true);
    expect(urls.some((url) => url.includes("/publish/page/43"))).toBe(true);
    expect(urls.some((url) => url.includes("/publish/resource/99"))).toBe(true);
    expect(urls.some((url) => url.includes("/7"))).toBe(false);
    const text = describePublishBatch(result) ?? "";
    expect(text).toMatch(/Folders are not published: News/);
    expect(text).toMatch(/About \(HTTP 403\)/);
    expect(text).toMatch(/Not every selected item was published/);
  });
});

describe("stageSelectedFolder", () => {
  it("stages direct children of a folder and skips nested folders", async () => {
    findChildren.mockResolvedValue([
      item({ id: "42", name: "Home" }),
      item({
        id: "8",
        name: "Nested",
        path: "/Sites/Demo/News/Nested",
        type: "folder",
        leaf: false,
      }),
      item({
        id: "77",
        name: "base",
        path: "/Design/Templates/base",
        type: "percTemplate",
        category: "template",
      }),
      item({
        id: "99",
        name: "logo",
        path: "/Assets/logo.png",
        type: "percImageAsset",
      }),
    ]);
    vi.spyOn(global, "fetch").mockImplementation(
      async () =>
        new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const result = await stageSelectedFolder(
      item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
    );
    expect(findChildren).toHaveBeenCalledWith("/Sites/Demo/News");
    expect(result.stagedIds).toEqual(["42", "77", "99"]);
    expect(result.skippedFolders).toEqual(["Nested"]);
    expect(result.failures).toEqual([]);
    const urls = vi.mocked(global.fetch).mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("/page/staging/42"))).toBe(true);
    expect(urls.some((url) => url.includes("/page/staging/77"))).toBe(true);
    expect(urls.some((url) => url.includes("/resource/staging/99"))).toBe(true);
  });

  it("records FORBIDDEN on a folder child and does not count it staged", async () => {
    findChildren.mockResolvedValue([item({ id: "42", name: "Home" })]);
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ status: "BADCONFIG" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const result = await stageSelectedFolder(
      item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
    );
    expect(result.stagedIds).toEqual([]);
    expect(result.failures[0]?.message).toMatch(/BADCONFIG/);
  });

  it("records an HTTP 404 child failure by name without stopping the batch", async () => {
    findChildren.mockResolvedValue([
      item({ id: "42", name: "Home" }),
      item({ id: "43", name: "About" }),
    ]);
    vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/staging/43")) {
        return new Response("missing", { status: 404, statusText: "Not Found" });
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const result = await stageSelectedFolder(
      item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
    );
    expect(result.stagedIds).toEqual(["42"]);
    expect(result.failures).toEqual([
      expect.objectContaining({ id: "43", name: "About", status: 404 }),
    ]);
  });

  it("does not list children for a non-folder", async () => {
    const result = await stageSelectedFolder(item());
    expect(findChildren).not.toHaveBeenCalled();
    expect(result.stagedIds).toEqual([]);
  });
});

describe("listStageFolderChildren (#6530)", () => {
  it("returns direct children for a folder", async () => {
    const children = [item({ id: "42", name: "Home" })];
    findChildren.mockResolvedValue(children);
    const result = await listStageFolderChildren(
      item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
    );
    expect(findChildren).toHaveBeenCalledWith("/Sites/Demo/News");
    expect(result).toEqual(children);
  });

  it("returns no children for a non-folder without listing", async () => {
    expect(await listStageFolderChildren(item())).toEqual([]);
    expect(findChildren).not.toHaveBeenCalled();
  });

  it("returns no children when the folder has no path", async () => {
    expect(
      await listStageFolderChildren(
        item({ path: "  ", type: "folder", leaf: false }),
      ),
    ).toEqual([]);
    expect(findChildren).not.toHaveBeenCalled();
  });
});

describe("removeFromStagingSelectedFolder", () => {
  it("removes direct children of a folder and skips nested folders", async () => {
    findChildren.mockResolvedValue([
      item({ id: "42", name: "Home" }),
      item({
        id: "8",
        name: "Nested",
        path: "/Sites/Demo/News/Nested",
        type: "folder",
        leaf: false,
      }),
      item({
        id: "99",
        name: "logo",
        path: "/Assets/logo.png",
        type: "percImageAsset",
      }),
    ]);
    vi.spyOn(global, "fetch").mockImplementation(
      async () =>
        new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const result = await removeFromStagingSelectedFolder(
      item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
    );
    expect(findChildren).toHaveBeenCalledWith("/Sites/Demo/News");
    expect(result.removedIds).toEqual(["42", "99"]);
    expect(result.skippedFolders).toEqual(["Nested"]);
    const urls = vi.mocked(global.fetch).mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("/takedown/page/staging/42"))).toBe(true);
    expect(
      urls.some((url) => url.includes("/takedown/resource/staging/99")),
    ).toBe(true);
  });

  it("records an HTTP 409 child failure by name without stopping the batch", async () => {
    findChildren.mockResolvedValue([
      item({ id: "42", name: "Home" }),
      item({ id: "43", name: "About" }),
    ]);
    vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/staging/43")) {
        return new Response("locked", { status: 409, statusText: "Conflict" });
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const result = await removeFromStagingSelectedFolder(
      item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
    );
    expect(result.removedIds).toEqual(["42"]);
    expect(result.failures).toEqual([
      expect.objectContaining({ id: "43", name: "About", status: 409 }),
    ]);
  });

  it("does not list children for a non-folder", async () => {
    const result = await removeFromStagingSelectedFolder(item());
    expect(findChildren).not.toHaveBeenCalled();
    expect(result.removedIds).toEqual([]);
  });
});

describe("takedownSelectedItem", () => {
  it("GETs sitemanage takedown/page for a page with no linked items", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(await takedownSelectedItem(item())).toBe(true);
    const req = global.fetch.mock.calls[0];
    expect(String(req?.[0] ?? "")).toContain(
      "sitemanage/publish/takedown/page/42",
    );
    expect(String(req?.[0] ?? "")).not.toMatch(/\/delete/i);
    expect(req?.[1]?.method ?? "GET").toBe("GET");
  });

  it("GETs sitemanage takedown/resource for an asset", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(
      await takedownSelectedItem(
        item({ path: "/Assets/img.png", type: "percImageAsset", id: "99" }),
      ),
    ).toBe(true);
    expect(String(global.fetch.mock.calls[0]?.[0] ?? "")).toContain(
      "sitemanage/publish/takedown/resource/99",
    );
  });

  it("PUTs linked pages when the confirm list is non-empty", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const linked = [
      { id: "7", pagePath: "/Sites/Demo/Home", relationshipId: "rel-1" },
    ];
    expect(await takedownSelectedItem(item(), linked)).toBe(true);
    const req = global.fetch.mock.calls[0];
    expect(req?.[1]?.method).toBe("PUT");
    expect(JSON.parse(String(req?.[1]?.body ?? "[]"))).toEqual(linked);
  });

  it("returns false for folders but submits other rows for the engine to decide", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(
      await takedownSelectedItem(
        item({
          id: "1",
          name: "Sites",
          path: "/Sites",
          type: "folder",
          leaf: false,
        }),
      ),
    ).toBe(false);
    expect(
      await takedownSelectedItem(
        item({
          path: "/Design/Templates/base",
          type: "percTemplate",
          category: "template",
          id: "77",
        }),
      ),
    ).toBe(true);
    expect(
      String(vi.mocked(global.fetch).mock.calls[0]?.[0] ?? ""),
    ).toContain("takedown/page/77");
  });

  it("throws on HTTP 200 unwrapped FORBIDDEN instead of returning true", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "FORBIDDEN" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(takedownSelectedItem(item())).rejects.toThrow("FORBIDDEN");
  });

  it("throws on wrapped SitePublishResponse BADCONFIG warning", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          SitePublishResponse: {
            status: "BADCONFIG",
            warningMessage:
              "Could not connect to publishing server, please check publishing server configuration.",
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );
    await expect(takedownSelectedItem(item())).rejects.toThrow(
      "Could not connect to publishing server",
    );
  });

  it("throws when the takedown GET returns 403", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("denied", { status: 403, statusText: "Forbidden" }),
    );
    await expect(takedownSelectedItem(item())).rejects.toMatchObject({
      status: 403,
    });
  });

  it("takes down each eligible item, skips folders, and records a 403", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("findLinkedItems")) {
        return new Response(JSON.stringify({ ArrayList: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/takedown/page/43")) {
        return new Response("denied", { status: 403, statusText: "Forbidden" });
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const result = await takedownSelectedItems([
      item({ id: "42", name: "Home" }),
      item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      item({ id: "43", name: "About" }),
      item({
        id: "77",
        name: "base",
        path: "/Design/Templates/base",
        type: "percTemplate",
        category: "template",
      }),
    ]);
    expect(result.takenDownIds).toEqual(["42", "77"]);
    expect(result.skippedFolders).toEqual(["News"]);
    expect(result.failures).toEqual([
      expect.objectContaining({ id: "43", name: "About", status: 403 }),
    ]);
    const urls = global.fetch.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("takedown/page/42"))).toBe(true);
    expect(urls.some((url) => url.includes("takedown/page/43"))).toBe(true);
    expect(urls.some((url) => url.endsWith("takedown/page/7"))).toBe(false);
    expect(urls.some((url) => url.includes("/staging/"))).toBe(false);
  });
});

describe("takedownSelectedItems lock preflight (#7903)", () => {
  function lockLookup(locks: Record<string, string>) {
    return (id: string) =>
      Promise.resolve({
        itemName: id,
        checkOutUser: locks[id] ?? "",
        currentUser: "Admin",
      });
  }

  function linkedFetch() {
    return vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("findLinkedItems")) {
        return new Response(JSON.stringify({ ArrayList: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
  }

  it("names and skips a locked row without firing takedown for it", async () => {
    linkedFetch();
    const result = await takedownSelectedItems(
      [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About" }),
      ],
      { lookupLock: lockLookup({ "43": "Editor2" }) },
    );
    expect(result.takenDownIds).toEqual(["42"]);
    expect(result.failures).toEqual([
      expect.objectContaining({
        id: "43",
        name: "About",
        message: expect.stringContaining("Editor2"),
      }),
    ]);
    expect(result.failures[0]).not.toHaveProperty("status");
    const urls = global.fetch.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("takedown/page/42"))).toBe(true);
    expect(urls.some((url) => url.includes("takedown/page/43"))).toBe(false);
    // Locked rows keep TAKEDOWN_BATCH_INCOMPLETE semantics: the batch
    // names the row instead of claiming whole-selection success.
    const noted = describeTakedownBatch(result);
    expect(noted).toContain("About");
    expect(noted).toContain("Editor2");
  });

  it("proceeds on own checkout (case-insensitive) and fails open on lookup errors", async () => {
    linkedFetch();
    const result = await takedownSelectedItems(
      [
        item({ id: "42", name: "Home" }),
        item({ id: "44", name: "Contact" }),
      ],
      {
        lookupLock: (id: string) => {
          if (id === "44") {
            return Promise.reject(new Error("lock service down"));
          }
          return Promise.resolve({
            itemName: id,
            checkOutUser: "admin",
            currentUser: "Admin",
          });
        },
      },
    );
    expect(result.takenDownIds).toEqual(["42", "44"]);
    expect(result.failures).toEqual([]);
    expect(describeTakedownBatch(result)).toBeUndefined();
  });
});

describe("stageSelectedItems lock preflight (#7907)", () => {
  function lockLookup(locks: Record<string, string>) {
    return (id: string) =>
      Promise.resolve({
        itemName: id,
        checkOutUser: locks[id] ?? "",
        currentUser: "Admin",
      });
  }

  function stageFetch() {
    return vi.spyOn(global, "fetch").mockImplementation(async () =>
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
  }

  it("names and skips a locked row without firing stage for it", async () => {
    stageFetch();
    const result = await stageSelectedItems(
      [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About" }),
      ],
      { lookupLock: lockLookup({ "43": "Editor2" }) },
    );
    expect(result.stagedIds).toEqual(["42"]);
    expect(result.failures).toEqual([
      expect.objectContaining({
        id: "43",
        name: "About",
        message: expect.stringContaining("Editor2"),
      }),
    ]);
    expect(result.failures[0]).not.toHaveProperty("status");
    const urls = vi.mocked(global.fetch).mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("/page/staging/42"))).toBe(true);
    expect(urls.some((url) => url.includes("/staging/43"))).toBe(false);
    // Locked rows keep STAGE_BATCH_INCOMPLETE semantics: the batch names
    // the row instead of claiming whole-selection success.
    const noted = describeStageBatch(result);
    expect(noted).toContain("About");
    expect(noted).toContain("Editor2");
  });

  it("proceeds on own checkout (case-insensitive) and fails open on lookup errors", async () => {
    stageFetch();
    const result = await stageSelectedItems(
      [
        item({ id: "42", name: "Home" }),
        item({ id: "44", name: "Contact" }),
      ],
      {
        lookupLock: (id: string) => {
          if (id === "44") {
            return Promise.reject(new Error("lock service down"));
          }
          return Promise.resolve({
            itemName: id,
            checkOutUser: "admin",
            currentUser: "Admin",
          });
        },
      },
    );
    expect(result.stagedIds).toEqual(["42", "44"]);
    expect(result.failures).toEqual([]);
    expect(describeStageBatch(result)).toBeUndefined();
  });
});

describe("removeFromStagingSelectedItems lock preflight (#7907)", () => {
  function lockLookup(locks: Record<string, string>) {
    return (id: string) =>
      Promise.resolve({
        itemName: id,
        checkOutUser: locks[id] ?? "",
        currentUser: "Admin",
      });
  }

  function unstageFetch() {
    return vi.spyOn(global, "fetch").mockImplementation(async () =>
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
  }

  it("names and skips a locked row without firing unstage for it", async () => {
    unstageFetch();
    const result = await removeFromStagingSelectedItems(
      [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About" }),
      ],
      { lookupLock: lockLookup({ "43": "Editor2" }) },
    );
    expect(result.removedIds).toEqual(["42"]);
    expect(result.failures).toEqual([
      expect.objectContaining({
        id: "43",
        name: "About",
        message: expect.stringContaining("Editor2"),
      }),
    ]);
    expect(result.failures[0]).not.toHaveProperty("status");
    const urls = vi.mocked(global.fetch).mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("/staging/42"))).toBe(true);
    expect(urls.some((url) => url.includes("/staging/43"))).toBe(false);
    // Locked rows keep UNSTAGE_BATCH_INCOMPLETE semantics.
    const noted = describeRemoveFromStagingBatch(result);
    expect(noted).toContain("About");
    expect(noted).toContain("Editor2");
  });

  it("proceeds on own checkout (case-insensitive) and fails open on lookup errors", async () => {
    unstageFetch();
    const result = await removeFromStagingSelectedItems(
      [
        item({ id: "42", name: "Home" }),
        item({ id: "44", name: "Contact" }),
      ],
      {
        lookupLock: (id: string) => {
          if (id === "44") {
            return Promise.reject(new Error("lock service down"));
          }
          return Promise.resolve({
            itemName: id,
            checkOutUser: "admin",
            currentUser: "Admin",
          });
        },
      },
    );
    expect(result.removedIds).toEqual(["42", "44"]);
    expect(result.failures).toEqual([]);
    expect(describeRemoveFromStagingBatch(result)).toBeUndefined();
  });
});

describe("linked pages for takedown", () => {
  it("parses ArrayList envelopes and formats confirm copy", () => {
    const linked = parseLinkedPagesForTakedown({
      ArrayList: [
        { pagePath: "/Sites/Demo/Home", id: "1" },
        { PageLinkedToItem: { pagePath: "/Sites/Demo/About" } },
      ],
    });
    expect(linked.map((row) => row.pagePath)).toEqual([
      "/Sites/Demo/Home",
      "/Sites/Demo/About",
    ]);
    expect(formatTakedownConfirmBody(linked)).toMatch(/Take down/i);
    expect(formatTakedownConfirmBody(linked)).toContain("/Sites/Demo/Home");
    expect(formatTakedownConfirmBody([])).toMatch(/Take down/i);
    expect(formatTakedownConfirmBody([])).not.toContain("/Sites");
    expect(linkedPagePathsForConfirm(linked)).toEqual([
      "/Sites/Demo/Home",
      "/Sites/Demo/About",
    ]);
    const eleven = Array.from({ length: 11 }, (_, i) => ({
      pagePath: `/Sites/Demo/p${i}`,
    }));
    expect(linkedPagePathsForConfirm(eleven)).toHaveLength(10);
  });

  it("returns [] when findLinkedItems fails", async () => {
    vi.spyOn(global, "fetch").mockRejectedValueOnce(
      new TypeError("Failed to fetch"),
    );
    expect(await loadLinkedPagesForTakedown("42")).toEqual([]);
  });

  it("recognizes Take Down action name variants", () => {
    expect(isTakedownActionName("Take_Down")).toBe(true);
    expect(isTakedownActionName("Take Down")).toBe(true);
    expect(isTakedownActionName("unpublish")).toBe(true);
    expect(isTakedownActionName("Publish_Now")).toBe(false);
    expect(isTakedownActionName("Stage")).toBe(false);
  });

  it("recognizes Publishing History action name variants", () => {
    expect(isPublishingHistoryActionName("Publishing_History")).toBe(true);
    expect(isPublishingHistoryActionName("Publishing History")).toBe(true);
    expect(isPublishingHistoryActionName("pubhistory")).toBe(true);
    expect(isPublishingHistoryActionName("Publish_Now")).toBe(false);
  });
});

describe("stageSelectedItem", () => {
  it("GETs sitemanage publish/page/staging for a page", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(await stageSelectedItem(item())).toBe(true);
    expect(String(global.fetch.mock.calls[0]?.[0] ?? "")).toContain(
      "sitemanage/publish/page/staging/42",
    );
  });

  it("GETs sitemanage publish/resource/staging for an asset", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(
      await stageSelectedItem(
        item({ path: "/Assets/img.png", type: "percImageAsset", id: "99" }),
      ),
    ).toBe(true);
    expect(String(global.fetch.mock.calls[0]?.[0] ?? "")).toContain(
      "sitemanage/publish/resource/staging/99",
    );
  });

  it("returns false for folders but submits other rows for the engine to decide", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(
      await stageSelectedItem(
        item({
          id: "1",
          name: "Sites",
          path: "/Sites",
          type: "folder",
          leaf: false,
        }),
      ),
    ).toBe(false);
    expect(
      await stageSelectedItem(
        item({
          path: "/Design/Templates/base",
          type: "percTemplate",
          category: "template",
          id: "77",
        }),
      ),
    ).toBe(true);
    expect(
      String(vi.mocked(global.fetch).mock.calls[0]?.[0] ?? ""),
    ).toContain("/page/staging/77");
  });

  it("throws on HTTP 200 unwrapped FORBIDDEN instead of returning true", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "FORBIDDEN" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(stageSelectedItem(item())).rejects.toThrow("FORBIDDEN");
  });

  it("throws on wrapped NOSTAGING_SERVERS instead of returning true", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          SitePublishResponse: {
            status: "NOSTAGING_SERVERS",
            warningMessage: "No staging servers are configured.",
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );
    await expect(stageSelectedItem(item())).rejects.toThrow(
      /No staging servers|NOSTAGING_SERVERS/,
    );
  });

  it("throws when the stage GET returns 403", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("denied", { status: 403, statusText: "Forbidden" }),
    );
    await expect(stageSelectedItem(item())).rejects.toMatchObject({
      status: 403,
    });
  });

  it("stages each eligible item and records a 403 without stopping the batch", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/staging/43")) {
        return new Response("denied", { status: 403, statusText: "Forbidden" });
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const result = await stageSelectedItems([
      item({ id: "42", name: "Home" }),
      item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      item({ id: "43", name: "About" }),
      item({
        id: "77",
        name: "base",
        path: "/Design/Templates/base",
        type: "percTemplate",
        category: "template",
      }),
    ]);
    expect(result.stagedIds).toEqual(["42", "77"]);
    expect(result.skippedFolders).toEqual(["News"]);
    expect(result.failures).toEqual([
      expect.objectContaining({ id: "43", name: "About", status: 403 }),
    ]);
    const urls = global.fetch.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("/staging/42"))).toBe(true);
    expect(urls.some((url) => url.includes("/staging/43"))).toBe(true);
    expect(urls.some((url) => /\/staging\/7$/.test(url))).toBe(false);
  });

  it("records an HTTP 200 FORBIDDEN preflight by row name without stopping the batch (#7894)", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/staging/43")) {
        return new Response(
          JSON.stringify({
            status: "FORBIDDEN",
            warningMessage: "Publication stopped because of licensing issues",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const result = await stageSelectedItems([
      item({ id: "42", name: "Home" }),
      item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      item({ id: "43", name: "About" }),
    ]);
    // Only Home staged: the preflight failure names About instead of
    // claiming the whole selection, and folders stay skipped.
    expect(result.stagedIds).toEqual(["42"]);
    expect(result.skippedFolders).toEqual(["News"]);
    expect(result.failures).toEqual([
      expect.objectContaining({
        id: "43",
        name: "About",
        message: expect.stringMatching(/licensing|FORBIDDEN/),
      }),
    ]);
    expect(result.failures[0]?.status).toBeUndefined();
    const urls = global.fetch.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("/staging/42"))).toBe(true);
    expect(urls.some((url) => url.includes("/staging/43"))).toBe(true);
    expect(urls.some((url) => /\/staging\/7$/.test(url))).toBe(false);
  });

  it("recognizes Stage action name variants", () => {
    expect(isStageActionName("Stage")).toBe(true);
    expect(isStageActionName("stage")).toBe(true);
    expect(isStageActionName("Take_Down")).toBe(false);
    expect(isStageActionName("Publish_Now")).toBe(false);
  });
});

describe("removeFromStagingSelectedItem", () => {
  it("GETs sitemanage takedown/page/staging for a page", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(await removeFromStagingSelectedItem(item())).toBe(true);
    expect(String(global.fetch.mock.calls[0]?.[0] ?? "")).toContain(
      "sitemanage/publish/takedown/page/staging/42",
    );
  });

  it("GETs sitemanage takedown/resource/staging for an asset", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(
      await removeFromStagingSelectedItem(
        item({ path: "/Assets/img.png", type: "percImageAsset", id: "99" }),
      ),
    ).toBe(true);
    expect(String(global.fetch.mock.calls[0]?.[0] ?? "")).toContain(
      "sitemanage/publish/takedown/resource/staging/99",
    );
  });

  it("returns false for folders", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    expect(
      await removeFromStagingSelectedItem(
        item({
          id: "1",
          name: "Sites",
          path: "/Sites",
          type: "folder",
          leaf: false,
        }),
      ),
    ).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("throws on HTTP 200 FORBIDDEN instead of returning true", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "FORBIDDEN" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(removeFromStagingSelectedItem(item())).rejects.toThrow(
      "FORBIDDEN",
    );
  });

  it("throws on wrapped BADCONFIG warning", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          SitePublishResponse: {
            status: "BADCONFIG",
            warningMessage:
              "Could not connect to publishing server, please check publishing server configuration.",
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );
    await expect(removeFromStagingSelectedItem(item())).rejects.toThrow(
      "Could not connect to publishing server",
    );
  });

  it("removes each eligible item and records a 409 without stopping the batch", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/staging/43")) {
        return new Response("locked", { status: 409, statusText: "Conflict" });
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const result = await removeFromStagingSelectedItems([
      item({ id: "42", name: "Home" }),
      item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      item({ id: "43", name: "About" }),
      item({
        id: "77",
        name: "base",
        path: "/Design/Templates/base",
        type: "percTemplate",
        category: "template",
      }),
    ]);
    expect(result.removedIds).toEqual(["42", "77"]);
    expect(result.skippedFolders).toEqual(["News"]);
    expect(result.failures).toEqual([
      expect.objectContaining({ id: "43", name: "About", status: 409 }),
    ]);
    const urls = global.fetch.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("takedown/page/staging/42"))).toBe(
      true,
    );
    expect(urls.some((url) => url.includes("takedown/page/staging/43"))).toBe(
      true,
    );
    expect(urls.some((url) => /\/staging\/7$/.test(url))).toBe(false);
  });

  it("records an HTTP 200 FORBIDDEN preflight by row name without stopping the batch (#7900)", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/staging/43")) {
        return new Response(
          JSON.stringify({
            status: "FORBIDDEN",
            warningMessage: "Publication stopped because of licensing issues",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const result = await removeFromStagingSelectedItems([
      item({ id: "42", name: "Home" }),
      item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      item({ id: "43", name: "About" }),
    ]);
    // Only Home removed: the preflight failure names About instead of
    // claiming the whole selection, and folders stay skipped.
    expect(result.removedIds).toEqual(["42"]);
    expect(result.skippedFolders).toEqual(["News"]);
    expect(result.failures).toEqual([
      expect.objectContaining({
        id: "43",
        name: "About",
        message: expect.stringMatching(/licensing|FORBIDDEN/),
      }),
    ]);
    expect(result.failures[0]?.status).toBeUndefined();
    const urls = global.fetch.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("takedown/page/staging/42"))).toBe(
      true,
    );
    expect(urls.some((url) => url.includes("takedown/page/staging/43"))).toBe(
      true,
    );
    expect(urls.some((url) => /\/staging\/7$/.test(url))).toBe(false);
  });

  it("recognizes Remove from Staging action name variants", () => {
    expect(isRemoveFromStagingActionName("Remove_from_Staging")).toBe(true);
    expect(isRemoveFromStagingActionName("Remove from Staging")).toBe(true);
    expect(isRemoveFromStagingActionName("unstage")).toBe(true);
    expect(isRemoveFromStagingActionName("Stage")).toBe(false);
    expect(isRemoveFromStagingActionName("Take_Down")).toBe(false);
  });
});

describe("buildBulkStageRows (#6469)", () => {
  it("orders rows by selection with ok, failed, and skipped outcomes", () => {
    const rows = buildBulkStageRows(
      [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About" }),
        item({
          id: "7",
          name: "News",
          path: "/Sites/Demo/News",
          type: "folder",
          leaf: false,
        }),
        item({
          id: "77",
          name: "base",
          path: "/Design/Templates/base",
          type: "percTemplate",
        }),
      ],
      {
        okIds: ["42", "77"],
        skippedFolders: ["News"],
        failures: [
          { id: "43", name: "About", status: 409, message: "HTTP 409" },
        ],
      },
    );
    expect(rows).toEqual([
      { name: "Home", outcome: "ok" },
      { name: "About", outcome: "failed", detail: "HTTP 409" },
      { name: "News", outcome: "skipped-folder" },
      { name: "base", outcome: "ok" },
    ]);
  });

  it("matches id-less failures to their row by name instead of dropping them", () => {
    const rows = buildBulkStageRows(
      [item({ id: "", name: "Orphan", path: "/Misc/orphan" })],
      {
        okIds: [],
        skippedFolders: [],
        failures: [{ id: "", name: "Orphan", message: "missing content id" }],
      },
    );
    expect(rows).toEqual([
      { name: "Orphan", outcome: "failed", detail: "missing content id" },
    ]);
  });

  it("falls back to the failure message when no HTTP status was recorded", () => {
    const rows = buildBulkStageRows([item({ id: "42", name: "Home" })], {
      okIds: [],
      skippedFolders: [],
      failures: [{ id: "42", name: "Home", message: "not staged" }],
    });
    expect(rows).toEqual([
      { name: "Home", outcome: "failed", detail: "not staged" },
    ]);
  });

  it("appends failures that name no selected row instead of dropping them", () => {
    const rows = buildBulkStageRows([item({ id: "42", name: "Home" })], {
      okIds: ["42"],
      skippedFolders: [],
      failures: [{ id: "99", name: "logo", status: 403, message: "HTTP 403" }],
    });
    expect(rows).toEqual([
      { name: "Home", outcome: "ok" },
      { name: "logo", outcome: "failed", detail: "HTTP 403" },
    ]);
  });
});

describe("publishSelectedItems lock preflight (#9850)", () => {
  function lockLookup(locks: Record<string, string>) {
    return (id: string) =>
      Promise.resolve({
        itemName: id,
        checkOutUser: locks[id] ?? "",
        currentUser: "Admin",
      });
  }

  it("names and skips a locked row without firing publish for it", async () => {
    vi.spyOn(global, "fetch").mockImplementation(
      async () =>
        new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const result = await publishSelectedItems(
      [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About" }),
      ],
      { lookupLock: lockLookup({ "43": "Editor2" }) },
    );
    expect(result.publishedIds).toEqual(["42"]);
    expect(result.failures).toEqual([
      expect.objectContaining({
        id: "43",
        name: "About",
        message: expect.stringContaining("Editor2"),
      }),
    ]);
    expect(result.failures[0]).not.toHaveProperty("status");
    const urls = global.fetch.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("publish/page/42"))).toBe(true);
    expect(urls.some((url) => url.includes("publish/page/43"))).toBe(false);
    const noted = describePublishBatch(result);
    expect(noted).toContain("About");
    expect(noted).toContain("Editor2");
  });

  it("proceeds on own checkout (case-insensitive) and fails open on lookup errors", async () => {
    vi.spyOn(global, "fetch").mockImplementation(
      async () =>
        new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const result = await publishSelectedItems(
      [
        item({ id: "42", name: "Home" }),
        item({ id: "44", name: "Contact" }),
      ],
      {
        lookupLock: (id: string) => {
          if (id === "44") {
            return Promise.reject(new Error("lock service down"));
          }
          return Promise.resolve({
            itemName: id,
            checkOutUser: "admin",
            currentUser: "Admin",
          });
        },
      },
    );
    expect(result.publishedIds).toEqual(["42", "44"]);
    expect(result.failures).toEqual([]);
    expect(describePublishBatch(result)).toBeUndefined();
  });
});

describe("preflightPublishSelection (#9850)", () => {
  it("splits eligible rows into publishable and locked failures", async () => {
    const rows = await preflightPublishSelection(
      [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About" }),
        item({ id: "44", name: "Contact" }),
      ],
      (id: string) =>
        Promise.resolve({
          itemName: id,
          checkOutUser: id === "43" ? "Editor2" : "",
          currentUser: "Admin",
        }),
    );
    expect(rows.publishable.map((row) => row.id)).toEqual(["42", "44"]);
    expect(rows.locked).toEqual([
      expect.objectContaining({
        id: "43",
        name: "About",
        message: expect.stringContaining("Editor2"),
      }),
    ]);
  });
});
