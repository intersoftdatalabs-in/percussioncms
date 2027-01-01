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
import {
  buildUrlPreviewDrawerModel,
  loadPreviewDrawerModel,
} from "../../../main/ts/contentExplorer/previewDrawerModel";

const SERVICES = "/services";

const PAGE: PSPathItem = {
  id: "16777215-101-1",
  name: "Home",
  path: "/Sites/Demo/Home",
  type: "percPage",
  category: "page",
  accessLevel: "READ",
};

const PATH_ONLY_PAGE: PSPathItem = {
  name: "About",
  path: "/Sites/Demo/About",
  type: "percPage",
  category: "page",
  accessLevel: "READ",
};

const ASSET: PSPathItem = {
  id: "16777216-101-2",
  name: "logo.png",
  path: "/Assets/uploads/logo.png",
  type: "asset",
  category: "asset",
  accessLevel: "READ",
};

const FOLDER: PSPathItem = {
  id: "f1",
  name: "Demo",
  path: "/Sites/Demo",
  type: "folder",
  accessLevel: "ADMIN",
};

describe("previewDrawerModel (#9804)", () => {
  it("resolves desktop render and mobile render URLs for an id page", async () => {
    const model = await loadPreviewDrawerModel(PAGE, {
      servicesRoot: SERVICES,
    });
    expect(model.kind).toBe("page");
    expect(model.name).toBe("Home");
    expect(model.available).toBe(true);
    expect(model.desktopUrl).toBe(
      `${SERVICES}/pagemanagement/render/page/${PAGE.id}`,
    );
    expect(model.mobileUrl).toBe(
      `${SERVICES}/pagemanagement/render/page/${PAGE.id}?percmobilepreview=true`,
    );
  });

  it("resolves site-path desktop and mobile URLs for a path-only page", async () => {
    const model = await loadPreviewDrawerModel(PATH_ONLY_PAGE, {
      servicesRoot: SERVICES,
    });
    expect(model.kind).toBe("page");
    expect(model.available).toBe(true);
    expect(model.desktopUrl).toBe(
      "/Sites/Demo/About?percmobilepreview=false",
    );
    expect(model.mobileUrl).toBe("/Sites/Demo/About?percmobilepreview=true");
  });

  it("classifies stock image/asset types under Sites as asset previews (#9804)", async () => {
    const types = ["rffNavImage", "percImageAsset", "rffImage"];
    for (const type of types) {
      const siteAsset: PSPathItem = {
        id: "16777216-101-77",
        name: "Home - Nav Button - AU",
        path: "/Sites/CorporateInvestments/Home - Nav Button - AU",
        type,
        category: "ASSET",
        accessLevel: "READ",
      };
      const model = await loadPreviewDrawerModel(siteAsset, {
        servicesRoot: SERVICES,
        fetchText: async () => "http://cms.example/Home-nav.gif",
      });
      expect(model.kind, type).toBe("asset");
      expect(model.available, type).toBe(true);
      expect(model.desktopUrl, type).toBe("http://cms.example/Home-nav.gif");
    }
  });

  it("uses the fetched asset view URL for both viewports", async () => {
    const model = await loadPreviewDrawerModel(ASSET, {
      servicesRoot: SERVICES,
      fetchText: async () => "  https://cms.example/assets/logo.png  ",
    });
    expect(model.kind).toBe("asset");
    expect(model.name).toBe("logo.png");
    expect(model.available).toBe(true);
    expect(model.desktopUrl).toBe("https://cms.example/assets/logo.png");
    expect(model.mobileUrl).toBe("https://cms.example/assets/logo.png");
  });

  it("marks the asset preview unavailable when the view URL is empty", async () => {
    const model = await loadPreviewDrawerModel(ASSET, {
      servicesRoot: SERVICES,
      fetchText: async () => "   ",
    });
    expect(model.kind).toBe("asset");
    expect(model.available).toBe(false);
    expect(model.desktopUrl).toBe("");
    expect(model.mobileUrl).toBe("");
  });

  it("marks the asset preview unavailable when the view URL request fails", async () => {
    const model = await loadPreviewDrawerModel(ASSET, {
      servicesRoot: SERVICES,
      fetchText: async () => {
        throw new Error("network");
      },
    });
    expect(model.kind).toBe("asset");
    expect(model.available).toBe(false);
  });

  it("returns an unavailable model for a folder", async () => {
    const model = await loadPreviewDrawerModel(FOLDER, {
      servicesRoot: SERVICES,
    });
    expect(model.kind).toBe("none");
    expect(model.available).toBe(false);
    expect(model.name).toBe("Demo");
  });

  it("builds a drawer model for a resolved snippet URL", () => {
    const model = buildUrlPreviewDrawerModel(
      "  /Rhythmyx/assembler/render?sys_contentid=42  ",
      "Snippet preview",
    );
    expect(model.kind).toBe("snippet");
    expect(model.name).toBe("Snippet preview");
    expect(model.available).toBe(true);
    expect(model.desktopUrl).toBe(
      "/Rhythmyx/assembler/render?sys_contentid=42",
    );
    expect(model.mobileUrl).toBe("/Rhythmyx/assembler/render?sys_contentid=42");

    expect(buildUrlPreviewDrawerModel("", "Snippet preview").available).toBe(false);
  });
});
