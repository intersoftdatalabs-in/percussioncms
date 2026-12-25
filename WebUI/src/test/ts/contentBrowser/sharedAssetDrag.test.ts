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

import { describe, expect, it } from "vitest";
import {
  isSharedAssetPath,
  parseSharedAssetDrag,
  serializeSharedAssetDrag,
  sharedAssetDragPayloadForItem,
  sharedAssetFolderPath,
} from "../../../main/ts/contentBrowser/sharedAssetDrag";

describe("sharedAssetDrag payload from content-browser rows (#8969 T020)", () => {
  it("accepts non-folder items under the Assets root (leading slash tolerant)", () => {
    expect(
      sharedAssetDragPayloadForItem({
        id: "99-101-5",
        path: "/Assets/SiteA/hero.jpg",
        name: "hero.jpg",
        type: "percImageAsset",
      }),
    ).toEqual({
      assetId: "99-101-5",
      assetPath: "Assets/SiteA/hero.jpg",
      name: "hero.jpg",
      type: "percImageAsset",
    });
    expect(isSharedAssetPath("assets/sitea/hero.jpg")).toBe(true);
    expect(isSharedAssetPath("/Assets/hero.jpg")).toBe(true);
  });

  it("rejects folders, the bare Assets root, and items outside Assets", () => {
    expect(
      sharedAssetDragPayloadForItem({
        path: "/Assets/SiteA",
        name: "SiteA",
        type: "folder",
      }),
    ).toBeNull();
    expect(
      sharedAssetDragPayloadForItem({ path: "/Assets/", name: "Assets", type: "folder" }),
    ).toBeNull();
    expect(
      sharedAssetDragPayloadForItem({
        path: "/Sites/SiteA/page",
        name: "page",
        type: "percPage",
      }),
    ).toBeNull();
    expect(isSharedAssetPath("Assets")).toBe(false);
    expect(isSharedAssetPath("/Sites/SiteA/hero.jpg")).toBe(false);
    expect(isSharedAssetPath("")).toBe(false);
  });

  it("falls back to the last path segment when the row name is blank", () => {
    expect(
      sharedAssetDragPayloadForItem({ path: "Assets/SiteA/file.pdf", type: "percFileAsset" })
        ?.name,
    ).toBe("file.pdf");
  });

  it("round-trips serialize/parse and derives the shared folder path", () => {
    const payload = sharedAssetDragPayloadForItem({
      id: "1",
      path: "/Assets/SiteA/sub/hero.jpg",
      name: "hero.jpg",
      type: "percImageAsset",
    })!;
    expect(parseSharedAssetDrag(serializeSharedAssetDrag(payload))).toEqual(payload);
    expect(sharedAssetFolderPath(payload)).toBe("Assets/SiteA/sub");
  });

  it("fails closed on malformed or bogus drop payloads", () => {
    expect(parseSharedAssetDrag("not json")).toBeNull();
    expect(parseSharedAssetDrag("")).toBeNull();
    expect(parseSharedAssetDrag(null)).toBeNull();
    expect(parseSharedAssetDrag('{"assetPath":"Sites/x/y.jpg","name":"y.jpg"}')).toBeNull();
    expect(parseSharedAssetDrag('{"assetPath":"Assets/x.jpg"}')).toEqual({
      assetPath: "Assets/x.jpg",
      name: "x.jpg",
    });
  });
});
