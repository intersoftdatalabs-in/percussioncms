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

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ACTION_MENU_DESIGN_GAPS,
  listActionMenus,
} from "../../../../main/ts/api/developer/actionMenusApi";
import {
  APPLICATION_FILE_DESIGN_GAPS,
  getApplicationFileDetail,
} from "../../../../main/ts/api/developer/applicationFilesApi";
import { CONTROL_DESIGN_GAPS } from "../../../../main/ts/api/developer/controlsApi";
import {
  EXTENSION_DESIGN_GAPS,
  listExtensions,
} from "../../../../main/ts/api/developer/extensionsApi";
import { RELATIONSHIP_TYPE_DESIGN_GAPS } from "../../../../main/ts/api/developer/relationshipTypesApi";
import {
  SEARCH_DESIGN_GAPS,
  getSearchDetail,
} from "../../../../main/ts/api/developer/searchesApi";
import {
  SERVER_CONFIG_DESIGN_GAPS,
  getServerConfigDetail,
} from "../../../../main/ts/api/developer/serverConfigsApi";
import { SITE_DESIGN_GAPS, listSites } from "../../../../main/ts/api/developer/sitesApi";
import {
  VIEW_DESIGN_GAPS,
  getViewDetail,
} from "../../../../main/ts/api/developer/viewsApi";
import { WORKFLOW_DESIGN_GAPS } from "../../../../main/ts/api/developer/workflowsApi";
import * as client from "../../../../main/ts/api/client";

/**
 * Audit pins for the 10 catalog `*_DESIGN_GAPS` SPA fallbacks (issue #8902).
 * Non-empty constants must mirror the backend `DesignGap` records exactly
 * (code + message); the five empty constants are deliberate mirrors whose
 * callers are documented on each declaration.
 */
describe("DESIGN_GAPS audit (#8902)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("pins non-empty fallbacks to the backend DesignGap records", () => {
    expect(CONTROL_DESIGN_GAPS).toEqual([
      {
        code: "CTL_SYSTEM_READONLY",
        message: "System controls are read-only packaged defaults",
      },
    ]);
    expect(SEARCH_DESIGN_GAPS).toEqual([
      {
        code: "SR_VIEWS_SEPARATE_CATALOG",
        message: "Views are a separate catalog (Developer Views / UI-07)",
      },
    ]);
    expect(SERVER_CONFIG_DESIGN_GAPS).toEqual([
      {
        code: "CFG_CREATE_UNSUPPORTED",
        message:
          "Configuration create is not supported via this API (fixed allow-listed set only)",
      },
    ]);
    expect(VIEW_DESIGN_GAPS).toEqual([
      {
        code: "VW_PACKAGED_IMMUTABLE",
        message:
          "Inbox-family and packaged sys_cxViews views cannot be updated or deleted via this API",
      },
      {
        code: "VW_SEARCHES_SEPARATE_CATALOG",
        message: "Searches are a separate catalog (Developer Searches / UI-06)",
      },
    ]);
  });

  it("pins the SPA-only site fallback (no server SitesAdaptor mirror)", () => {
    expect(SITE_DESIGN_GAPS).toEqual([
      {
        code: "SITE_PUBLISH_OUTSIDE_CATALOG",
        message: "Full site publish stays outside the Developer catalog",
      },
    ]);
  });

  it("keeps the five deliberately-empty fallbacks empty", () => {
    expect(ACTION_MENU_DESIGN_GAPS).toEqual([]);
    expect(APPLICATION_FILE_DESIGN_GAPS).toEqual([]);
    expect(EXTENSION_DESIGN_GAPS).toEqual([]);
    expect(RELATIONSHIP_TYPE_DESIGN_GAPS).toEqual([]);
    expect(WORKFLOW_DESIGN_GAPS).toEqual([]);
  });

  it("getSearchDetail fills SEARCH_DESIGN_GAPS when the wire omits gaps", async () => {
    vi.spyOn(client, "get").mockResolvedValue({ name: "MySearch" });
    const detail = await getSearchDetail("MySearch");
    expect(detail.designGaps).toEqual(SEARCH_DESIGN_GAPS);
  });

  it("getSearchDetail keeps server designGaps when present", async () => {
    const serverGaps = [
      { code: "SR_VIEWS_SEPARATE_CATALOG", message: "server-only-gap" },
    ];
    vi.spyOn(client, "get").mockResolvedValue({
      name: "MySearch",
      designGaps: serverGaps,
    });
    const detail = await getSearchDetail("MySearch");
    expect(detail.designGaps).toEqual(serverGaps);
  });

  it("list fallbacks return copies, not the shared empty constants", async () => {
    vi.spyOn(client, "get").mockResolvedValue([{ name: "menu1" }]);
    const menus = await listActionMenus();
    menus[0].designGaps?.push({ code: "X", message: "mutated" });
    expect(ACTION_MENU_DESIGN_GAPS).toEqual([]);

    vi.spyOn(client, "get").mockResolvedValue([{ extensionName: "ext1" }]);
    const extensions = await listExtensions();
    extensions[0].designGaps?.push({ code: "X", message: "mutated" });
    expect(EXTENSION_DESIGN_GAPS).toEqual([]);
  });
});

/**
 * Copy-on-fallback pins for the Developer detail panels (issue #8905,
 * parent #1690). The API-layer getters handed fresh arrays to callers but
 * several panels still fell back to the shared exported constants directly,
 * so a consumer mutating a row's gaps could corrupt every other row. The
 * mutation tests below prove the API layer returns per-row copies for the
 * same five catalogs; the panel contract test pins the panel layer to the
 * same {@code [...CONST]} discipline (panels render their local gap list
 * internally, so the copy is pinned at the source contract — same style as
 * {@code noCodeMirrorImports.test.ts} — while per-panel render tests prove
 * the fallback still displays).
 */
describe("DESIGN_GAPS copy-on-fallback (#8905)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("getSearchDetail fallback is a copy the caller may mutate safely", async () => {
    vi.spyOn(client, "get").mockResolvedValue({ name: "MySearch" });
    const detail = await getSearchDetail("MySearch");
    expect(detail.designGaps).not.toBe(SEARCH_DESIGN_GAPS);
    detail.designGaps?.push({ code: "X", message: "mutated" });
    expect(SEARCH_DESIGN_GAPS).toEqual([
      {
        code: "SR_VIEWS_SEPARATE_CATALOG",
        message: "Views are a separate catalog (Developer Views / UI-07)",
      },
    ]);
  });

  it("getServerConfigDetail fallback is a copy the caller may mutate safely", async () => {
    vi.spyOn(client, "get").mockResolvedValue({ name: "LOG_CONFIG" });
    const detail = await getServerConfigDetail("LOG_CONFIG");
    expect(detail.designGaps).not.toBe(SERVER_CONFIG_DESIGN_GAPS);
    detail.designGaps?.push({ code: "X", message: "mutated" });
    expect(SERVER_CONFIG_DESIGN_GAPS).toEqual([
      {
        code: "CFG_CREATE_UNSUPPORTED",
        message:
          "Configuration create is not supported via this API (fixed allow-listed set only)",
      },
    ]);
  });

  it("getViewDetail fallback is a copy the caller may mutate safely", async () => {
    vi.spyOn(client, "get").mockResolvedValue({ name: "MyView", fields: [] });
    const detail = await getViewDetail("MyView");
    expect(detail.designGaps).not.toBe(VIEW_DESIGN_GAPS);
    detail.designGaps?.push({ code: "X", message: "mutated" });
    expect(VIEW_DESIGN_GAPS).toHaveLength(2);
    expect(VIEW_DESIGN_GAPS.some((g) => g.code === "X")).toBe(false);
  });

  it("listSites SPA-only fallback is a copy the caller may mutate safely", async () => {
    vi.spyOn(client, "get").mockResolvedValue({
      SiteList: [{ name: "Help" }],
    });
    const sites = await listSites();
    expect(sites[0].designGaps).not.toBe(SITE_DESIGN_GAPS);
    sites[0].designGaps?.push({ code: "X", message: "mutated" });
    expect(SITE_DESIGN_GAPS).toEqual([
      {
        code: "SITE_PUBLISH_OUTSIDE_CATALOG",
        message: "Full site publish stays outside the Developer catalog",
      },
    ]);
  });

  it("getApplicationFileDetail fallback is a copy the caller may mutate safely", async () => {
    vi.spyOn(client, "get").mockResolvedValue({
      ApplicationFile: {
        applicationName: "sys_resources",
        path: "ApplicationFiles/a.txt",
        content: "hello",
      },
    });
    const detail = await getApplicationFileDetail("sys_resources", "ApplicationFiles/a.txt");
    expect(detail.designGaps).not.toBe(APPLICATION_FILE_DESIGN_GAPS);
    detail.designGaps?.push({ code: "X", message: "mutated" });
    expect(APPLICATION_FILE_DESIGN_GAPS).toEqual([]);
  });

  it("detail panels fall back to copies ([...CONST]), never the shared constants", () => {
    const panels: Array<[string, string]> = [
      ["ApplicationFileDetailPanel.tsx", "APPLICATION_FILE_DESIGN_GAPS"],
      ["ExtensionDetailPanel.tsx", "EXTENSION_DESIGN_GAPS"],
      ["SearchDetailPanel.tsx", "SEARCH_DESIGN_GAPS"],
      ["ServerConfigDetailPanel.tsx", "SERVER_CONFIG_DESIGN_GAPS"],
      ["SiteDetailPanel.tsx", "SITE_DESIGN_GAPS"],
      ["ViewDetailPanel.tsx", "VIEW_DESIGN_GAPS"],
    ];
    for (const [file, constant] of panels) {
      const source = readFileSync(
        resolve(__dirname, `../../../../main/ts/developer/${file}`),
        "utf8",
      );
      expect(source, file).toContain(`[...${constant}]`);
      expect(source, file).not.toMatch(new RegExp(`:\\s*${constant}(?![\\w.])`));
    }
  });
});
