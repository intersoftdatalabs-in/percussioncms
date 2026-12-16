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
import { unwrapActionPageInfo } from "@/actionPage/actionPageApi";

describe("unwrapActionPageInfo", () => {
  it("unwraps the Jackson root envelope", () => {
    const info = unwrapActionPageInfo({
      ActionPageInfo: {
        contentId: 42,
        title: "Item",
        accessible: true,
        defaultTemplateId: 99,
        placements: [
          {
            siteName: "Site A",
            siteId: 7,
            folderPath: "/Sites/SiteA/folder",
            folderId: 10,
          },
        ],
      },
    });

    expect(info).not.toBeNull();
    expect(info?.contentId).toBe(42);
    expect(info?.title).toBe("Item");
    expect(info?.accessible).toBe(true);
    expect(info?.defaultTemplateId).toBe(99);
    expect(info?.placements).toHaveLength(1);
    expect(info?.placements[0].siteId).toBe(7);
    expect(info?.placements[0].folderId).toBe(10);
  });

  it("accepts unwrapped PascalCase payloads", () => {
    const info = unwrapActionPageInfo({
      ContentId: 5,
      Accessible: false,
      Placements: [{ SiteName: "*", FolderPath: "/Assets/x" }],
    });

    expect(info?.contentId).toBe(5);
    expect(info?.accessible).toBe(false);
    expect(info?.placements[0].siteName).toBe("*");
    expect(info?.placements[0].siteId).toBeNull();
  });

  it("returns null when there is no content id", () => {
    expect(unwrapActionPageInfo({})).toBeNull();
    expect(unwrapActionPageInfo(null)).toBeNull();
  });
});
