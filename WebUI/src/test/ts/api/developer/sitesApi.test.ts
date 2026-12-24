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
  RENAME_SITE_WIRE_ROOT,
  SITE_DESIGN_GAPS,
  SITE_WIRE_ROOT,
  getSite,
  isSiteCreateReady,
  isValidSiteName,
  listSites,
  normalizeSiteName,
  parseSiteList,
  renameSite,
} from "../../../../main/ts/api/developer/sitesApi";

vi.mock("../../../../main/ts/api/client", () => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
}));

const get = client.get as ReturnType<typeof vi.fn>;
const post = client.post as ReturnType<typeof vi.fn>;

describe("site name validation", () => {
  it("trims before validating", () => {
    expect(normalizeSiteName("  Help  ")).toBe("Help");
    expect(normalizeSiteName("")).toBe("");
  });

  it("accepts legal names and rejects blanks/bad characters", () => {
    expect(isValidSiteName("Help")).toBe(true);
    expect(isValidSiteName("  Help_Site-2  ")).toBe(true);
    expect(isValidSiteName("A")).toBe(true);
    expect(isValidSiteName("1Site")).toBe(false);
    expect(isValidSiteName("-Site")).toBe(false);
    expect(isValidSiteName("bad/name")).toBe(false);
    expect(isValidSiteName("bad.name")).toBe(false);
    expect(isValidSiteName("")).toBe(false);
    expect(isValidSiteName("   ")).toBe(false);
  });

  it("enforces the 50-character name limit", () => {
    expect(isValidSiteName("S" + "a".repeat(49))).toBe(true);
    expect(isValidSiteName("S" + "a".repeat(50))).toBe(false);
  });

  it("create readiness follows name validity", () => {
    expect(isSiteCreateReady({ name: "Help" })).toBe(true);
    expect(isSiteCreateReady({ name: " 1bad" })).toBe(false);
  });
});

describe("parseSiteList edge shapes", () => {
  it("filters null array items", () => {
    expect(parseSiteList([null, { name: "Help" }, undefined])).toEqual([
      { name: "Help" },
    ]);
  });

  it("rejects payloads nested deeper than the guard", () => {
    let nested: unknown = { Site: { name: "Deep" } };
    for (let i = 0; i < 8; i += 1) {
      nested = { SiteList: nested };
    }
    expect(() => parseSiteList(nested)).toThrow(/too deeply nested/);
  });

  it("parses XML rows with description/base-url child elements", () => {
    const xml =
      "<SiteList><Site><name>Help</name><description>docs</description>" +
      "<baseUrl>https://h.example</baseUrl></Site></SiteList>";
    expect(parseSiteList(xml)).toEqual([
      { name: "Help", description: "docs", baseUrl: "https://h.example" },
    ]);
  });

  it("rejects XML that is neither a site list root nor has rows", () => {
    expect(() => parseSiteList("<Error><message>nope</message></Error>")).toThrow(
      /Unexpected site list payload type/,
    );
  });

  it("normalizes blank row names to undefined", () => {
    expect(parseSiteList([{ name: "   ", description: "d" }])).toEqual([
      { name: undefined, description: "d", guid: undefined },
    ]);
  });
});

describe("listSites gaps copy-on-fallback (#8905)", () => {
  beforeEach(() => {
    get.mockReset();
  });

  it("returns a fresh SITE_DESIGN_GAPS copy per row so mutations cannot leak", async () => {
    get.mockResolvedValue({
      SiteList: [{ name: "One" }, { name: "Two" }],
    });
    const rows = await listSites();
    expect(rows).toHaveLength(2);
    expect(rows[0].designGaps).not.toBe(SITE_DESIGN_GAPS);
    expect(rows[0].designGaps).not.toBe(rows[1].designGaps);
    rows[0].designGaps?.push({ code: "MUTATED" });
    expect(rows[1].designGaps).toEqual(SITE_DESIGN_GAPS);
    expect(SITE_DESIGN_GAPS).toEqual([
      {
        code: "SITE_PUBLISH_OUTSIDE_CATALOG",
        message: "Full site publish stays outside the Developer catalog",
      },
    ]);
  });

  it("does not overwrite server-provided designGaps", async () => {
    const gaps = [{ code: "SITE_SERVER_GAP", message: "server" }];
    get.mockResolvedValue({ SiteList: [{ name: "One", designGaps: gaps }] });
    const rows = await listSites();
    expect(rows[0].designGaps).toBe(gaps);
  });

  it("rethrows SessionRedirectError instead of trying fallbacks", async () => {
    const redirect = Object.assign(new Error("expired"), {
      name: "SessionRedirectError",
    });
    get.mockRejectedValue(redirect);
    await expect(listSites()).rejects.toBe(redirect);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("surfaces non-session errors when every list source fails", async () => {
    const failure = new Error("boom");
    get.mockRejectedValue(failure);
    await expect(listSites()).rejects.toBe(failure);
    expect(get.mock.calls.length).toBeGreaterThan(1);
  });
});

describe("getSite", () => {
  beforeEach(() => {
    get.mockReset();
  });

  it("encodes the trimmed name and unwraps the Site envelope", async () => {
    get.mockResolvedValue({
      Site: { name: "My Site", description: "docs" },
    });
    const site = await getSite("  My Site  ");
    expect(get).toHaveBeenCalledTimes(1);
    expect(String(get.mock.calls[0][0])).toMatch(/\/sites\/My%20Site$/);
    expect(site.name).toBe("My Site");
    expect(site.description).toBe("docs");
    expect(site.designGaps).toEqual(SITE_DESIGN_GAPS);
  });

  it("propagates request errors", async () => {
    const notFound = { status: 404, statusText: "Not Found", body: {} };
    get.mockRejectedValue(notFound);
    await expect(getSite("Missing")).rejects.toBe(notFound);
  });
});

describe("renameSite", () => {
  beforeEach(() => {
    post.mockReset();
  });

  it("posts the RenameSiteRequest envelope to the encoded rename endpoint", async () => {
    post.mockResolvedValue({ Site: { name: "New Name" } });
    const out = await renameSite(" Old Name ", "New Name");
    expect(post).toHaveBeenCalledWith(
      expect.stringMatching(/\/sites\/Old%20Name\/rename$/),
      { [RENAME_SITE_WIRE_ROOT]: { name: "New Name" } },
    );
    expect(out.name).toBe("New Name");
    expect(SITE_WIRE_ROOT).toBe("Site");
  });

  it("propagates conflicts from the server", async () => {
    const conflict = { status: 409, statusText: "Conflict", body: {} };
    post.mockRejectedValue(conflict);
    await expect(renameSite("Old", "Taken")).rejects.toBe(conflict);
  });

  it("unwraps a bare site row response", async () => {
    post.mockResolvedValue({ name: "Renamed", description: "kept" });
    const out = await renameSite("Old", "Renamed");
    expect(out.description).toBe("kept");
    expect(out.designGaps).toEqual(SITE_DESIGN_GAPS);
  });
});
