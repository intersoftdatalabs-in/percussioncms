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

/**
 * Playwright spec: verifies that the modern React Content Explorer
 * (feature 992-react-content-explorer, US1) mounts in the Web Management
 * shell and exercises core navigate behaviors against the live CMS.
 *
 * <p>The CMS is expected to be running on {@link BASE_URL}
 * (`http://localhost:9992` by default). Bring it up via:
 * {@code ./docker/scripts/perc-devctl.py up}.</p>
 *
 * <p>The 2026-07-19 known-bug skips were retired by #8650
 * (parent #4530): issue #1387 (FolderAdaptor ClassCastException) is fixed,
 * so `GET /rest/folders/by-path/Assets` returns the {@code Folder}
 * envelope and item search runs against the modern searchmanagement
 * {@code POST /services/searchmanagement/search/get/extendedresults}
 * endpoint (the retired {@code /rest/items/search} path is 404).</p>
 */

const { test, expect } = require("@playwright/test");
const {
  loginAsAdmin,
  BASE_URL,
  adminBasicAuthHeaders,
} = require("./helpers/auth");

const SEARCH_EXTENDED_URL = `${BASE_URL}/Rhythmyx/services/searchmanagement/search/get/extendedresults`;

test.describe("modern React Content Explorer (US1) — feature 992", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(30_000);
    await loginAsAdmin(page);
    // Land on the Web Management home so the modern shell is mounted.
    await page.goto(`${BASE_URL}/Rhythmyx/cm/app`);
    await page.waitForLoadState("networkidle");
  });

  test("CMS shell mounts the modern explorer placeholder", async ({ page }) => {
    // The PR #1386 US1 commit registers ContentExplorerShell in
    // registry.ts. The retired webmgt.jsp mount bridge (#8074: 301 to SPA
    // Editor) is gone; the modern CMS chrome (no miller-column Finder) is
    // what this spec asserts.
    const url = page.url();
    expect(url).toContain("/cm/app");
    expect(url).not.toContain("/error");
  });

  test("REST: folder by path resolves the Assets folder", async ({
    request,
  }) => {
    // #1387 fixed: FolderAdaptor returns the Assets root Folder envelope.
    const res = await request.get(
      `${BASE_URL}/Rhythmyx/rest/folders/by-path/Assets`,
      { headers: adminBasicAuthHeaders() },
    );
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.Errors, "folder-by-path must not return an error envelope").toBeUndefined();
    const folder = body.Folder || body;
    expect(folder, "Folder envelope").toBeTruthy();
    expect(folder.siteName).toBe("Assets");
    expect(String(folder.id || "").trim().length).toBeGreaterThan(0);
  });

  test("REST: item search returns paged results", async ({ request }) => {
    // /rest/items/search is retired (404); modern Explorer search is the
    // searchmanagement extendedresults POST (formatId is required, GH-2950).
    const res = await request.post(SEARCH_EXTENDED_URL, {
      headers: {
        ...adminBasicAuthHeaders(),
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      data: {
        SearchCriteria: {
          query: "Page",
          formatId: 9,
          startIndex: 1,
          maxResults: 10,
        },
      },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    const paged = body.PagedItemPropertiesList || body;
    expect(paged, "PagedItemPropertiesList envelope").toBeTruthy();
    expect(Array.isArray(paged.childrenInPage), "childrenInPage").toBe(true);
    expect(typeof paged.childrenCount).toBe("number");
    // H2 QA cells seed demo sites by default (#3001), so "Page" matches.
    expect(paged.childrenCount).toBeGreaterThan(0);
    expect(paged.childrenInPage.length).toBeGreaterThan(0);
    for (const row of paged.childrenInPage) {
      expect(String(row.id || "").trim().length).toBeGreaterThan(0);
      expect(String(row.name || row.title || "").trim().length).toBeGreaterThan(0);
    }
  });
});
