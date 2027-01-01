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
import {
  fetchAssetWidgetDropCriteria,
  unwrapAssetDropCriteriaList,
} from "../../../main/ts/api/assetDropCriteria";
import { PATHS } from "../../../main/ts/api/paths";
import * as client from "../../../main/ts/api/client";

vi.mock("../../../main/ts/api/client", async () => {
  const actual = await vi.importActual<typeof import("../../../main/ts/api/client")>(
    "../../../main/ts/api/client",
  );
  return {
    ...actual,
    get: vi.fn(),
    put: vi.fn(),
    post: vi.fn(),
  };
});

const mockedGet = vi.mocked(client.get);

beforeEach(() => {
  mockedGet.mockReset();
});

describe("assetDropCriteria unwrap (#9844)", () => {
  it("unwraps a bare JSON array payload", () => {
    expect(
      unwrapAssetDropCriteriaList([
        {
          ownerId: "42",
          widgetId: "w2",
          widgetName: "Hero",
          supportedCtypes: ["percImageAsset", " percFileAsset "],
          appendSupport: true,
          existingAsset: false,
          relationshipId: 7,
        },
      ]),
    ).toEqual([
      {
        ownerId: "42",
        widgetId: "w2",
        widgetName: "Hero",
        supportedCtypes: ["percImageAsset", "percFileAsset"],
        appendSupport: true,
        multiItemSupport: undefined,
        existingAsset: false,
        assetShared: undefined,
        relationshipId: 7,
      },
    ]);
  });

  it("unwraps the AssetDropCriteria-rooted list payload", () => {
    expect(
      unwrapAssetDropCriteriaList({
        AssetDropCriteria: [
          { WidgetId: "w3", SupportedCtypes: ["percRichTextAsset"] },
        ],
      }),
    ).toMatchObject([
      { widgetId: "w3", supportedCtypes: ["percRichTextAsset"] },
    ]);
  });

  it("drops blank supported content types and reads unknown shapes as empty", () => {
    expect(
      unwrapAssetDropCriteriaList([
        { widgetId: "w4", supportedCtypes: ["", "  ", 42, null] },
      ]),
    ).toMatchObject([{ widgetId: "w4" }]);
    expect(unwrapAssetDropCriteriaList({ nope: true })).toEqual([]);
    expect(unwrapAssetDropCriteriaList(null)).toEqual([]);
    expect(unwrapAssetDropCriteriaList("garbage")).toEqual([]);
  });
});

describe("fetchAssetWidgetDropCriteria (#9844)", () => {
  it("GETs the page drop criteria with an encoded owner id", async () => {
    mockedGet.mockResolvedValue({
      AssetDropCriteria: [
        { widgetId: "w2", supportedCtypes: ["percImageAsset"] },
      ],
    } as never);

    const criteria = await fetchAssetWidgetDropCriteria(42, true);

    expect(mockedGet).toHaveBeenCalledWith(
      `${PATHS.ASSET_WIDGET_DROP_CRITERIA}/42/true`,
    );
    expect(criteria).toMatchObject([
      { widgetId: "w2", supportedCtypes: ["percImageAsset"] },
    ]);
  });

  it("GETs template criteria with isPage=false", async () => {
    mockedGet.mockResolvedValue([] as never);

    await expect(fetchAssetWidgetDropCriteria("t/1", false)).resolves.toEqual([]);

    expect(mockedGet).toHaveBeenCalledWith(
      `${PATHS.ASSET_WIDGET_DROP_CRITERIA}/t%2F1/false`,
    );
  });

  it("propagates lookup failures so callers fail closed", async () => {
    mockedGet.mockRejectedValue(new Error("HTTP 500"));

    await expect(fetchAssetWidgetDropCriteria(42, true)).rejects.toThrow(
      "HTTP 500",
    );
  });
});
