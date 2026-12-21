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
import * as client from "../../../../main/ts/api/client";
import {
  SITE_DESIGN_GAPS,
  coerceDisplayString,
  listSites,
  parseSiteList,
} from "../../../../main/ts/api/developer/sitesApi";

vi.mock("../../../../main/ts/api/client", () => ({
  get: vi.fn(),
}));

const get = client.get as ReturnType<typeof vi.fn>;

describe("parseSiteList (#3198 bind)", () => {
  it("returns bare arrays", () => {
    const rows = [{ name: "Help" }];
    expect(parseSiteList(rows)).toEqual(rows);
  });

  it("returns empty for null", () => {
    expect(parseSiteList(null)).toEqual([]);
    expect(parseSiteList(undefined)).toEqual([]);
  });

  it("unwraps SiteList root wrapper", () => {
    expect(
      parseSiteList({
        SiteList: [
          { name: "Help", description: "docs" },
          { name: "Corp" },
        ],
      }),
    ).toEqual([
      { name: "Help", description: "docs" },
      { name: "Corp" },
    ]);
  });

  it("unwraps nested SiteList / Site envelopes", () => {
    expect(
      parseSiteList({
        SiteList: {
          Site: [{ name: "Help" }],
        },
      }),
    ).toEqual([{ name: "Help" }]);
  });

  it("unwraps per-item Site wrap", () => {
    expect(
      parseSiteList({
        SiteList: [{ Site: { name: "Help", baseUrl: "https://h.example" } }],
      }),
    ).toEqual([{ name: "Help", baseUrl: "https://h.example" }]);
  });

  it("unwraps a single Site object", () => {
    expect(parseSiteList({ Site: { name: "Only" } })).toEqual([{ name: "Only" }]);
  });

  it("does not treat a nested metadata bag as a Site row", () => {
    expect(() =>
      parseSiteList({
        Site: { metadata: { name: "config", env: "qa" } },
      }),
    ).toThrow(/Unexpected site list payload/);
  });

  it("still binds a name-only Site summary", () => {
    expect(parseSiteList({ Site: { name: "Only" } })).toEqual([{ name: "Only" }]);
  });

  it("synthesizes guid.stringValue from host/type/uuid parts (#3203)", () => {
    expect(
      parseSiteList({
        Site: { name: "Help", guid: { hostId: 0, type: 20, uuid: 301 } },
      }),
    ).toEqual([
      {
        name: "Help",
        guid: { hostId: 0, type: 20, uuid: 301, stringValue: "0-20-301" },
      },
    ]);
  });

  it("keeps existing guid.stringValue", () => {
    expect(
      parseSiteList([{ name: "Help", guid: { stringValue: "0-20-1" } }]),
    ).toEqual([{ name: "Help", guid: { stringValue: "0-20-1" } }]);
  });

  it("throws on unknown object shape", () => {
    expect(() => parseSiteList({ unexpected: true })).toThrow(
      /Unexpected site list payload/,
    );
  });

  it("throws on non-object non-array types", () => {
    expect(() => parseSiteList("not-json-list")).toThrow(
      /Unexpected site list payload type/,
    );
  });

  it("unwraps SiteList.sites (live Jackson / JAXB collection property)", () => {
    expect(
      parseSiteList({
        SiteList: {
          sites: [{ name: "Help", baseUrl: "https://h.example" }],
        },
      }),
    ).toEqual([{ name: "Help", baseUrl: "https://h.example" }]);
  });

  it("unwraps sitemanage SiteSummary envelope (Home/Explorer list)", () => {
    expect(parseSiteList({ SiteSummary: [{ name: "Corp", baseUrl: "https://c.example" }] })).toEqual(
      [{ name: "Corp", baseUrl: "https://c.example" }],
    );
  });

  it("unwraps JAXB item wrapper", () => {
    expect(parseSiteList({ SiteList: { item: [{ name: "Help" }] } })).toEqual([{ name: "Help" }]);
  });

  it("treats {empty:true} collection bean as zero sites", () => {
    expect(parseSiteList({ empty: true })).toEqual([]);
    expect(parseSiteList({ SiteList: { empty: true } })).toEqual([]);
  });

  it("throws when collection bean is {empty:false} (rows dropped)", () => {
    expect(() => parseSiteList({ empty: false })).toThrow(/empty bean/);
    expect(() => parseSiteList({ SiteList: { empty: false } })).toThrow(/empty bean/);
  });

  it("parses JSON text and SiteList XML (wrong content-type leftovers)", () => {
    expect(parseSiteList('{"SiteList":[{"name":"Help"}]}')).toEqual([{ name: "Help" }]);
    expect(
      parseSiteList("<SiteList><Site><name>Help</name><baseUrl>https://h.example</baseUrl></Site></SiteList>"),
    ).toEqual([{ name: "Help", baseUrl: "https://h.example" }]);
    expect(parseSiteList("<SiteList/>")).toEqual([]);
  });
});

describe("coerceDisplayString", () => {
  it("trims strings and ignores Optional beans", () => {
    expect(coerceDisplayString("  Help  ")).toBe("Help");
    expect(coerceDisplayString({ empty: false })).toBe("");
    expect(coerceDisplayString({ value: "Corp" })).toBe("Corp");
    expect(coerceDisplayString(null)).toBe("");
  });
});

describe("listSites", () => {
  beforeEach(() => {
    get.mockReset();
  });

  it("binds Jackson SiteList wrap to named rows", async () => {
    get.mockResolvedValue({
      SiteList: [{ name: "Help", description: "docs" }],
    });
    const out = await listSites();
    expect(out[0].name).toBe("Help");
    expect(out[0].designGaps).toEqual(SITE_DESIGN_GAPS);
    expect(out[0].designGaps?.[0]?.code).toBe("SITE_PUBLISH_OUTSIDE_CATALOG");
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("preserves server-provided structured designGaps on list rows", async () => {
    const gaps = [{ code: "SITE_SERVER_GAP", message: "Server gap note" }];
    get.mockResolvedValue({
      SiteList: [{ name: "Help", designGaps: gaps }],
    });
    const out = await listSites();
    expect(out[0].designGaps).toEqual(gaps);
  });

  it("falls back to sitemanage SiteSummary when SiteList is empty (#3368)", async () => {
    get.mockImplementation(async (url: string) => {
      if (String(url).includes("sitemanage/site")) {
        return { SiteSummary: [{ name: "Corp", description: "main" }] };
      }
      return { SiteList: [] };
    });
    const out = await listSites();
    expect(out[0].name).toBe("Corp");
    expect(out[0].designGaps).toEqual(SITE_DESIGN_GAPS);
  });

  it("falls back when SiteList serializes as empty-false bean (#3368)", async () => {
    get.mockImplementation(async (url: string) => {
      if (String(url).includes("sitemanage/site")) {
        return { SiteSummary: [{ name: "Help" }] };
      }
      return { SiteList: { empty: false } };
    });
    const out = await listSites();
    expect(out.map((s) => s.name)).toEqual(["Help"]);
  });

  it("returns empty only when every list source is empty", async () => {
    get.mockResolvedValue({ SiteList: [] });
    const out = await listSites();
    expect(out).toEqual([]);
    expect(get.mock.calls.length).toBeGreaterThan(1);
  });
});
