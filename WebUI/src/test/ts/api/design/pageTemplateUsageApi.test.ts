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
import * as client from "../../../../main/ts/api/client";
import {
  listPagesByTemplate,
  normalizePagesByTemplatePayload,
} from "../../../../main/ts/api/design/pageTemplateUsageApi";
import { PATHS } from "../../../../main/ts/api/paths";

vi.mock("../../../../main/ts/api/client", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../../main/ts/api/client")>();
  return {
    ...actual,
    get: vi.fn(),
  };
});

const get = client.get as ReturnType<typeof vi.fn>;

const PAGED_PAYLOAD = {
  PagedItemList: {
    childrenCount: 12,
    startIndex: 11,
    firstItemId: "101-1-901",
    childrenInPage: [
      {
        id: "101-1-901",
        name: "Grade School Home",
        path: "/Sites/GradeSchool/Home",
        typeProperties: {
          entries: {
            contentMigrationVersion: "3",
            migrationEmptyWidgetFlag: "no",
          },
        },
      },
      {
        id: "101-1-902",
        name: "About",
        path: "/Sites/GradeSchool/About",
      },
    ],
  },
};

describe("listPagesByTemplate (#9709)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calls pagesByTemplate with default name/asc pagination", async () => {
    get.mockResolvedValue(PAGED_PAYLOAD);
    const result = await listPagesByTemplate("101-1-55");
    expect(get).toHaveBeenCalledTimes(1);
    const url = String(get.mock.calls[0][0]);
    expect(url).toContain(`${PATHS.PAGE_TEMPLATE_PAGES_BY_TEMPLATE}/101-1-55`);
    expect(url).toContain("startIndex=1");
    expect(url).toContain("maxResults=20");
    expect(url).toContain("sortColumn=name");
    expect(url).toContain("sortOrder=asc");
    expect(result.totalCount).toBe(12);
    expect(result.startIndex).toBe(11);
    expect(result.pages).toHaveLength(2);
    expect(result.pages[0]).toEqual(
      expect.objectContaining({
        id: "101-1-901",
        name: "Grade School Home",
        path: "/Sites/GradeSchool/Home",
        contentMigrationVersion: "3",
        migrationEmptyWidgetFlag: "no",
      }),
    );
  });

  it("forwards explicit pagination and pageId cursor", async () => {
    get.mockResolvedValue({ PagedItemList: { childrenInPage: [], childrenCount: 0 } });
    const result = await listPagesByTemplate("tpl 9", {
      startIndex: 21,
      maxResults: 5,
      pageId: "101-1-900",
    });
    const url = String(get.mock.calls[0][0]);
    expect(url).toContain(encodeURIComponent("tpl 9"));
    expect(url).toContain("startIndex=21");
    expect(url).toContain("maxResults=5");
    expect(url).toContain("pageId=101-1-900");
    expect(result).toEqual({ pages: [], totalCount: 0, startIndex: 21 });
  });

  it("clamps startIndex and maxResults to at least 1", async () => {
    get.mockResolvedValue({});
    await listPagesByTemplate("101-1-55", { startIndex: 0, maxResults: 0 });
    const url = String(get.mock.calls[0][0]);
    expect(url).toContain("startIndex=1");
    expect(url).toContain("maxResults=1");
  });

  it("rejects a blank template id without calling the server", async () => {
    await expect(listPagesByTemplate("  ")).rejects.toThrow(
      "Page template id is required",
    );
    expect(get).not.toHaveBeenCalled();
  });
});

describe("normalizePagesByTemplatePayload (#9709)", () => {
  it("accepts an unwrapped paged object", () => {
    const result = normalizePagesByTemplatePayload(
      {
        childrenCount: 3,
        startIndex: 1,
        childrenInPage: [{ id: "101-1-1", name: "Home", path: "/Home" }],
      },
      1,
    );
    expect(result.totalCount).toBe(3);
    expect(result.pages[0].name).toBe("Home");
  });

  it("falls back to the page size when childrenCount is absent", () => {
    const result = normalizePagesByTemplatePayload(
      { PagedItemList: { childrenInPage: [{ id: "1", name: "A", path: "/A" }] } },
      6,
    );
    expect(result.totalCount).toBe(1);
    expect(result.startIndex).toBe(6);
  });

  it("returns an empty result for null/garbage payloads", () => {
    expect(normalizePagesByTemplatePayload(null, 1)).toEqual({
      pages: [],
      totalCount: 0,
      startIndex: 1,
    });
    expect(normalizePagesByTemplatePayload("nope", 1).pages).toEqual([]);
  });
});
