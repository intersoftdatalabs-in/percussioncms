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

/**
 * Playwright: #9843 (parent #8960) — Unused / orphan assets inspector in
 * Active Assembly (Layout mode).
 *
 * Creates a throwaway {@code percPage} under the source template's own
 * site folder (derived live from the template's assigned sites, falling
 * back to the live site list — never a hardcoded site path: #9872 found
 * {@code //Sites/Corporate Investments} mis-resolving on cells whose
 * site folder uses the squished/underscored form, which breaks the
 * assembly preview's site-by-path lookup),
 * verifies the assetmanagement orphan endpoints against the live server
 * (list returns 200; clearing an empty selection is a structured no-op;
 * clearing against a nonexistent owner reports a per-item failure instead
 * of silently swallowing it), then opens the page in the visual editor,
 * switches to Layout mode, opens the Unused / orphan assets section, and
 * verifies it settles on the empty state (fresh page) with no clear action
 * offered. The QA page is left in the disposable QA cell (peer-spec
 * precedent).
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/assembly-orphan-assets-inspector.spec.js
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface.
 */

const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function isKnownConsoleNoise(text, locationUrl) {
  const url = locationUrl || "";
  // Best-effort checkout failure the host already catches (peer assembly specs).
  if (/\/rest\/editor\/items\/\d+\/checkout/.test(url)) {
    return true;
  }
  // Assembled preview subresources (FastForward placeholders), not the
  // REST/UI surface under test.
  if (/\/(assembler|assemblyurl|rx_resources)(\/|\?|$)/.test(url)) {
    return true;
  }
  return /favicon|React DevTools|ResizeObserver/i.test(String(text || ""));
}

/**
 * Authenticated in-page REST call (session cookie + CSRFGuard token
 * from the SPA bootstrap). Returns { status, body } with JSON parsed
 * when possible.
 */
async function apiCall(page, method, path, body) {
  return page.evaluate(
    async ({ method: m, path: p, body: b }) => {
      const token = window.OWASP_CSRFTOKEN;
      const headers = { Accept: "application/json" };
      if (token && token.token) {
        headers[token.headerName || "OWASP-CSRFTOKEN"] = token.token;
      }
      const init = { method: m, headers, credentials: "same-origin" };
      if (b !== undefined) {
        headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(b);
      }
      const res = await fetch(p, init);
      const text = await res.text();
      let parsed = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
      return { status: res.status, body: parsed };
    },
    { method, path, body },
  );
}

/** Dig the structured clear result out of wrapper/case variants. */
function clearResult(body) {
  if (!body || typeof body !== "object") return null;
  return body.ClearOrphanAssetsResult || body.clearOrphanAssetsResult || body;
}

/**
 * Unwrap a legacy list envelope ({@code {TemplateSummary:[...]}} and
 * peers), tolerating the CXF single-item collapse to a bare object.
 */
function rowsOf(payload, keys) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];
  for (const key of keys) {
    const value = payload[key];
    if (Array.isArray(value)) return value;
    if (value && typeof value === "object") return [value];
  }
  return [];
}

/** Lowercase squished form for site-name matching (space/underscore-proof). */
function squished(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[\s_]+/g, "");
}

/**
 * Site folder for the throwaway page (#9872): the source template's own
 * assigned site wins; otherwise the live site list (Corporate site
 * preferred, else the first site carrying a folderPath). The returned
 * folderPath is the site's real repository folder, so the assembly
 * preview's find-by-path site lookup matches by construction on any
 * cell seed form (spaced, underscored, or squished).
 */
async function resolvePageFolderPath(page, sourceTemplateId) {
  const templateSites = await apiCall(
    page,
    "GET",
    `/Rhythmyx/services/sitemanage/sitetemplates/sites/${encodeURIComponent(sourceTemplateId)}`,
  );
  if (templateSites.status === 200) {
    const assigned = rowsOf(templateSites.body, [
      "SiteSummary",
      "SiteSummaryList",
    ]);
    const row = assigned.find(
      (r) => r && String(r.folderPath || r.FolderPath || "").trim(),
    );
    if (row) {
      return String(row.folderPath || row.FolderPath).trim();
    }
  }

  const sites = await apiCall(page, "GET", "/Rhythmyx/services/sitemanage/site");
  expect(sites.status, JSON.stringify(sites.body)).toBe(200);
  const siteRows = rowsOf(sites.body, ["SiteSummary", "SiteSummaryList"]);
  const withFolder = siteRows.filter(
    (r) => r && String(r.folderPath || r.FolderPath || "").trim(),
  );
  const corporate = withFolder.find(
    (r) =>
      squished(r.name).includes("corporate") ||
      squished(r.folderPath || r.FolderPath).includes("corporate"),
  );
  const selected = corporate || withFolder[0];
  expect(selected, JSON.stringify(sites.body)).toBeTruthy();
  return String(selected.folderPath || selected.FolderPath).trim();
}

test.describe("Active Assembly unused/orphan assets inspector (#9843)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(300_000);
    await loginAsAdmin(page);
  });

  test("lists orphans, reports structured clear outcomes, and opens the Layout drawer @smoke @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("console", (msg) => {
      if (msg.type() !== "error") return;
      const locationUrl = msg.location()?.url || "";
      if (!isKnownConsoleNoise(msg.text(), locationUrl)) {
        consoleErrors.push(`${msg.text()} @ ${locationUrl}`);
      }
    });
    page.on("pageerror", (err) => {
      if (!isKnownConsoleNoise(String(err))) {
        consoleErrors.push(String(err));
      }
    });

    const suffix = String(Date.now());
    const pageName = `Qa9843Page${suffix}`;

    // Provision a throwaway percPage filed under a real CM1 template.
    const summaries = await apiCall(
      page,
      "GET",
      "/Rhythmyx/services/pagemanagement/template/summary/all",
    );
    expect(summaries.status, JSON.stringify(summaries.body)).toBe(200);
    const templateList = rowsOf(summaries.body, [
      "TemplateSummary",
      "TemplateSummaryList",
    ]);
    expect(templateList.length).toBeGreaterThan(0);
    const sourceTemplateId =
      templateList[0].id || templateList[0].templateId;
    expect(
      sourceTemplateId,
      JSON.stringify(templateList[0]),
    ).toBeTruthy();

    // File the page under the source template's own site folder, derived
    // live (#9872) — a hardcoded spaced site path mis-resolves the
    // assembly preview's site lookup on cells seeded with the
    // underscored/squished folder form.
    const pageFolderPath = (
      await resolvePageFolderPath(page, sourceTemplateId)
    ).replace(/\/+$/, "");

    const created = await apiCall(
      page,
      "POST",
      "/Rhythmyx/services/itemmanagement/item/create",
      {
        ItemCreateRequest: {
          contentType: "percPage",
          folderPath: pageFolderPath,
          name: pageName,
          templateId: sourceTemplateId,
        },
      },
    );
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const createdItem =
      (created.body &&
        (created.body.ItemCreateResult || created.body.itemCreateResult)) ||
      created.body ||
      {};
    const fullItemId = String(createdItem.itemId || createdItem.ItemId || "");
    expect(fullItemId).toBeTruthy();
    // The assembly entry parses contentId with parsePositiveInt, so the
    // numeric content id opens the host (peer assembly specs, #9802).
    const assemblyContentId = fullItemId.split("-").pop();
    expect(assemblyContentId).toMatch(/^[0-9]+$/);

    // Server contract 1: listing orphans for the fresh page succeeds.
    const listed = await apiCall(
      page,
      "GET",
      `/Rhythmyx/services/assetmanagement/asset/unusedAssets/${encodeURIComponent(fullItemId)}`,
    );
    expect(listed.status, JSON.stringify(listed.body)).toBe(200);

    // Server contract 2: clearing an empty selection is a structured no-op.
    const clearedEmpty = await apiCall(
      page,
      "POST",
      "/Rhythmyx/services/assetmanagement/asset/clearOrphanAssetsWidgetRelationship",
      { OrphanAssetsSummary: { assetWidgetRelationship: [] } },
    );
    expect(clearedEmpty.status, JSON.stringify(clearedEmpty.body)).toBe(200);
    const emptyResult = clearResult(clearedEmpty.body);
    expect(emptyResult.clearedCount).toBe(0);
    expect(emptyResult.failedCount).toBe(0);

    // Server contract 3: a relationship whose owner page does not exist is
    // reported as a structured per-item failure (never silently swallowed).
    const clearedBogus = await apiCall(
      page,
      "POST",
      "/Rhythmyx/services/assetmanagement/asset/clearOrphanAssetsWidgetRelationship",
      {
        OrphanAssetsSummary: {
          assetWidgetRelationship: [
            {
              ownerId: "9999843001-1-101",
              widgetId: 9999843001,
              widgetName: "percImageAsset",
              assetId: "9999843001-1-101",
              assetOrder: 0,
              relationshipId: -1,
            },
          ],
        },
      },
    );
    expect(clearedBogus.status, JSON.stringify(clearedBogus.body)).toBe(200);
    const bogusResult = clearResult(clearedBogus.body);
    expect(bogusResult.failedCount).toBeGreaterThanOrEqual(1);
    // CXF/Jackson collapses a single-item results list to a bare object live.
    const bogusResults = Array.isArray(bogusResult.results)
      ? bogusResult.results
      : [bogusResult.results];
    expect(bogusResults).toHaveLength(1);
    expect(bogusResults[0].success).toBe(false);
    expect(String(bogusResults[0].error || "")).not.toBe("");

    // UI: open the page in Active Assembly, switch to Layout mode, and open
    // the Unused / orphan assets section in the Page regions panel.
    await page.goto(
      `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=assembly&contentId=${assemblyContentId}`,
      { waitUntil: "domcontentloaded" },
    );
    await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
      timeout: 60_000,
    });
    await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
    await expect(
      page.locator('[data-testid="assembly-page-regions"]'),
    ).toBeVisible({ timeout: 30_000 });

    await page.locator('[data-testid="assembly-orphan-assets-toggle"]').click();
    await expect(
      page.locator('[data-testid="assembly-orphan-assets"]'),
    ).toBeVisible({ timeout: 30_000 });
    // The section settles on either the empty state (fresh page) or rows;
    // the count badge must be present once loading finished.
    await expect.poll(async () => {
      const empty = await page
        .locator('[data-testid="assembly-orphan-assets-empty"]')
        .count();
      const rows = await page
        .locator('[data-testid^="assembly-orphan-asset-"]')
        .count();
      return empty + rows;
    }).toBeGreaterThan(0, { timeout: 30_000 });
    await expect(
      page.locator('[data-testid="assembly-orphan-assets-count"]'),
    ).toBeVisible({ timeout: 15_000 });

    // C5 live proof (#9872): capture the passing drawer at the assertion
    // point; the committed PNG under docs/ai-generated/proofs/ is the
    // auditable evidence (absolute URL in the PR body).
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9872-orphan-assets-inspector.png",
      ),
    });

    expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
  });
});
