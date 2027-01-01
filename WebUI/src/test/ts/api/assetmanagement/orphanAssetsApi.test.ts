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

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildClearOrphanRelationships,
  clearOrphanAssetRelationships,
  fetchUnusedAssets,
  unwrapClearOrphanAssetsResult,
  unwrapUnusedAssets,
  type UnusedAssetWire,
} from "../../../../main/ts/api/assetmanagement/orphanAssetsApi";
import { PATHS } from "../../../../main/ts/api/paths";
import * as client from "../../../../main/ts/api/client";

vi.mock("../../../../main/ts/api/client", async () => {
  const actual = await vi.importActual<typeof import("../../../../main/ts/api/client")>(
    "../../../../main/ts/api/client",
  );
  return {
    ...actual,
    get: vi.fn(),
    post: vi.fn(),
  };
});

const getMock = vi.mocked(client.get);
const postMock = vi.mocked(client.post);

const ROW = {
  id: "a1",
  title: "Hero Image",
  name: "hero",
  label: "Image",
  type: "percImageAsset",
  icon: "/rx_resources/widgets/image/images/icon.png",
  widgetId: "42",
  relationshipId: 11,
  folderPaths: ["//Folders/$System$/Assets/Hero"],
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("unwrapUnusedAssets (#9843)", () => {
  it("unwraps the root-wrapped UnusedAssetSummary list", () => {
    const rows = unwrapUnusedAssets({ UnusedAssetSummary: [ROW] });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: "a1",
      title: "Hero Image",
      label: "Image",
      type: "percImageAsset",
      widgetId: "42",
      relationshipId: 11,
    });
    expect(rows[0]?.folderPaths).toEqual(["//Folders/$System$/Assets/Hero"]);
  });

  it("accepts the CXF single-item collapse and bare lists", () => {
    expect(unwrapUnusedAssets({ UnusedAssetSummary: ROW })).toHaveLength(1);
    expect(unwrapUnusedAssets([ROW])).toHaveLength(1);
    expect(unwrapUnusedAssets(ROW)).toHaveLength(1);
    expect(unwrapUnusedAssets({ UnusedAssetSummary: [] })).toEqual([]);
    expect(unwrapUnusedAssets(null)).toEqual([]);
  });

  it("accepts capitalized variants and drops id-less rows", () => {
    const rows = unwrapUnusedAssets({
      UnusedAssetSummary: [
        { Id: "a9", Title: "Cap", WidgetId: 9, RelationshipId: "3", FolderPaths: "/Assets/x" },
        { title: "no id" },
        "garbage",
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "a9", title: "Cap", widgetId: "9", relationshipId: 3 });
    expect(rows[0]?.folderPaths).toEqual(["/Assets/x"]);
  });
});

describe("buildClearOrphanRelationships (#9843)", () => {
  const asset: UnusedAssetWire = {
    id: "a1",
    title: "Hero Image",
    type: "percImageAsset",
    widgetId: "42",
    relationshipId: 11,
    folderPaths: [],
  };

  it("maps selected assets onto the clear contract (legacy tray shape)", () => {
    const { relationships, skipped } = buildClearOrphanRelationships("page-1", [asset]);
    expect(skipped).toEqual([]);
    expect(relationships).toEqual([
      {
        ownerId: "page-1",
        widgetId: 42,
        widgetName: "percImageAsset",
        assetId: "a1",
        assetOrder: 0,
        relationshipId: 11,
      },
    ]);
  });

  it("skips assets whose slot id cannot be addressed numerically", () => {
    const noSlot: UnusedAssetWire = { ...asset, id: "a2", widgetId: undefined };
    const textSlot: UnusedAssetWire = { ...asset, id: "a3", widgetId: "slot-x" };
    const { relationships, skipped } = buildClearOrphanRelationships("page-1", [
      asset,
      noSlot,
      textSlot,
    ]);
    expect(relationships).toHaveLength(1);
    expect(skipped).toEqual([noSlot, textSlot]);
  });
});

describe("unwrapClearOrphanAssetsResult (#9843)", () => {
  it("unwraps the root-wrapped structured result with per-item errors", () => {
    const result = unwrapClearOrphanAssetsResult({
      ClearOrphanAssetsResult: {
        clearedCount: 1,
        failedCount: 1,
        results: [
          { assetId: "a1", ownerId: "page-1", widgetId: 42, relationshipId: 11, success: true },
          {
            assetId: "a2",
            ownerId: "page-1",
            widgetId: 43,
            relationshipId: 12,
            success: false,
            error: "owner locked",
          },
        ],
      },
    });
    expect(result.clearedCount).toBe(1);
    expect(result.failedCount).toBe(1);
    expect(result.results[0]).toMatchObject({ assetId: "a1", success: true });
    expect(result.results[1]).toMatchObject({ assetId: "a2", success: false, error: "owner locked" });
  });

  it("accepts the CXF single-item collapse of results to a bare object", () => {
    const result = unwrapClearOrphanAssetsResult({
      ClearOrphanAssetsResult: {
        clearedCount: 0,
        failedCount: 1,
        results: { assetId: "a2", success: false, error: "owner locked" },
      },
    });
    expect(result.results).toHaveLength(1);
    expect(result.results[0]).toMatchObject({ assetId: "a2", success: false, error: "owner locked" });
    expect(result.failedCount).toBe(1);
  });

  it("derives counts from item rows when counters are absent", () => {
    const result = unwrapClearOrphanAssetsResult({
      results: [{ assetId: "a1", success: true }, { assetId: "a2", Success: false }],
    });
    expect(result.clearedCount).toBe(1);
    expect(result.failedCount).toBe(1);
  });
});

describe("fetchUnusedAssets / clearOrphanAssetRelationships (#9843)", () => {
  it("GETs the page-scoped unused-assets endpoint and unwraps rows", async () => {
    getMock.mockResolvedValue({ UnusedAssetSummary: [ROW] } as never);
    const rows = await fetchUnusedAssets("page 1");
    expect(getMock).toHaveBeenCalledWith(`${PATHS.ASSET_UNUSED}/page%201`);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.title).toBe("Hero Image");
  });

  it("rejects a blank page id before any request", async () => {
    await expect(fetchUnusedAssets("  ")).rejects.toThrow("Page id is required");
    await expect(clearOrphanAssetRelationships("", [])).rejects.toThrow("Page id is required");
    expect(getMock).not.toHaveBeenCalled();
    expect(postMock).not.toHaveBeenCalled();
  });

  it("POSTs the root-wrapped OrphanAssetsSummary and unwraps the result", async () => {
    postMock.mockResolvedValue({
      ClearOrphanAssetsResult: {
        clearedCount: 1,
        failedCount: 0,
        results: [{ assetId: "a1", success: true }],
      },
    } as never);
    const asset: UnusedAssetWire = {
      id: "a1",
      title: "Hero Image",
      type: "percImageAsset",
      widgetId: "42",
      relationshipId: 11,
      folderPaths: [],
    };
    const { result, skipped } = await clearOrphanAssetRelationships("page-1", [asset]);
    expect(postMock).toHaveBeenCalledWith(PATHS.ASSET_CLEAR_ORPHAN_RELATIONSHIPS, {
      OrphanAssetsSummary: {
        assetWidgetRelationship: [
          {
            ownerId: "page-1",
            widgetId: 42,
            widgetName: "percImageAsset",
            assetId: "a1",
            assetOrder: 0,
            relationshipId: 11,
          },
        ],
      },
    });
    expect(result.clearedCount).toBe(1);
    expect(skipped).toEqual([]);
  });

  it("sends no request when every selected asset is skipped locally", async () => {
    const asset: UnusedAssetWire = {
      id: "a1",
      title: "Hero Image",
      widgetId: "slot-x",
      folderPaths: [],
    };
    const { result, skipped } = await clearOrphanAssetRelationships("page-1", [asset]);
    expect(postMock).not.toHaveBeenCalled();
    expect(result).toEqual({ clearedCount: 0, failedCount: 0, results: [] });
    expect(skipped).toEqual([asset]);
  });
});
