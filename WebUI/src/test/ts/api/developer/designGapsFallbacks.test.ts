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

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ACTION_MENU_DESIGN_GAPS,
  listActionMenus,
} from "../../../../main/ts/api/developer/actionMenusApi";
import { APPLICATION_FILE_DESIGN_GAPS } from "../../../../main/ts/api/developer/applicationFilesApi";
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
import { SERVER_CONFIG_DESIGN_GAPS } from "../../../../main/ts/api/developer/serverConfigsApi";
import { SITE_DESIGN_GAPS } from "../../../../main/ts/api/developer/sitesApi";
import { VIEW_DESIGN_GAPS } from "../../../../main/ts/api/developer/viewsApi";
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
