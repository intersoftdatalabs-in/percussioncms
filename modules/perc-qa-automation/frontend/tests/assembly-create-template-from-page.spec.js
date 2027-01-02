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
 * Playwright: #9802 (parent #8960) — Create template from page in
 * Active Assembly.
 *
 * Creates a throwaway {@code percPage} under the source template's own
 * site folder (derived live from the template's assigned sites, falling
 * back to the live site list — never a hardcoded site path: #9973 found
 * {@code //Sites/Corporate Investments} mis-resolving on cells whose
 * site folder uses the squished/underscored form, which breaks the
 * assembly preview's site-by-path lookup with server.log ERRORs; the
 * seeded sample page is an RXFF {@code rffHome}, which has no persisted
 * page template), opens it in the visual editor, creates a template
 * from it through the header action + name dialog, and verifies the
 * success notice, the Design landing link, and that the page's
 * persisted templateid now points at the new template. Cleanup is
 * best-effort: the page template is switched back to the captured
 * original (the REST changeTemplate endpoint takes/releases the
 * checkout itself when the page is checked in, #9973) and the created
 * template is deleted (the QA page itself is left in the disposable
 * QA cell).
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/assembly-create-template-from-page.spec.js
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface.
 */

const path = require("node:path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function isKnownConsoleNoise(text, locationUrl) {
  const url = locationUrl || "";
  // Best-effort checkout failure the host already catches (seed-page
  // preview spec filters the same noise).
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

function fieldValue(fieldsPayload, name) {
  // Mirror the host's unwrap: { ItemEditorFields: { fields: [{Name, Value}] } }
  // with the wrapper/key casing the server happens to emit.
  const body =
    (fieldsPayload &&
      (fieldsPayload.ItemEditorFields || fieldsPayload.itemEditorFields)) ||
    fieldsPayload ||
    {};
  const fields = Array.isArray(body.fields || body.Fields)
    ? body.fields || body.Fields
    : [];
  const row = fields.find(
    (f) => String(f.name ?? f.Name ?? "").toLowerCase() === name.toLowerCase(),
  );
  return row ? String(row.value ?? row.Value ?? "") : "";
}

function findSummaryId(node, name) {
  if (!node || typeof node !== "object") return null;
  if (
    typeof node.id === "string" &&
    node.id &&
    (node.name === name || node.templateName === name)
  ) {
    return node.id;
  }
  for (const value of Object.values(node)) {
    const found = findSummaryId(value, name);
    if (found) return found;
  }
  return null;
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
 * Site folder for the throwaway page (#9973, ported from the orphan-assets
 * spec fixed in #9946/#9872): the source template's own assigned site wins;
 * otherwise the live site list (Corporate site preferred, else the first
 * site carrying a folderPath). The returned folderPath is the site's real
 * repository folder, so the assembly preview's find-by-path site lookup
 * matches by construction on any cell seed form (spaced, underscored, or
 * squished).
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

test.describe("Active Assembly create template from page (#9802)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(300_000);
    await loginAsAdmin(page);
  });

  test("creates a template from a percPage and offers the Design landing @smoke @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    const createResponses = [];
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
    page.on("response", async (response) => {
      if (!/\/sitetemplates\/createFromPage/.test(response.url())) return;
      let body = null;
      try {
        body = await response.json();
      } catch {
        body = null;
      }
      createResponses.push({ status: response.status(), body });
    });

    const suffix = String(Date.now());
    const templateName = `Qa9802Tpl${suffix}`;
    const pageName = `Qa9802Page${suffix}`;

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
    // live (#9973) — a hardcoded spaced site path mis-resolves the
    // assembly preview's site lookup on cells seeded with the
    // underscored/squished folder form (14 server.log ERRORs).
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
    // The assembly entry parses contentId with parsePositiveInt
    // (AssemblyHost.tsx), so it requires the numeric content id —
    // a hyphenated GUID yields NaN -> null -> the missing-item render
    // and can never reach the create action. Peer assembly specs pass
    // the numeric id the same way. The full GUID is still used for
    // the changeTemplate cleanup call below, whose contract is GUID.
    const pageContentId = fullItemId.split("-").pop();
    expect(pageContentId).toMatch(/^[0-9]+$/);
    const assemblyContentId = pageContentId;

    const before = await apiCall(
      page,
      "GET",
      `/Rhythmyx/services/itemmanagement/item/fields/${pageContentId}`,
    );
    expect(before.status, JSON.stringify(before.body)).toBe(200);
    const originalTemplateId =
      fieldValue(before.body, "templateid") || sourceTemplateId;

    await page.goto(
      `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=assembly&contentId=${assemblyContentId}`,
      { waitUntil: "domcontentloaded" },
    );
    await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
      timeout: 60_000,
    });
    await expect(
      page.locator('[data-testid="assembly-create-template-from-page"]'),
    ).toBeVisible({ timeout: 30_000 });

    await page.locator('[data-testid="assembly-create-template-from-page"]').click();
    await expect(
      page.locator('[data-testid="assembly-create-from-page-dialog"]'),
    ).toBeVisible({ timeout: 30_000 });

    // Client-side validation: blank name never reaches the server.
    await page.locator('[data-testid="assembly-create-from-page-confirm"]').click();
    await expect(
      page.locator('[data-testid="assembly-create-from-page-error"]'),
    ).toBeVisible({ timeout: 15_000 });

    await page
      .locator('[data-testid="assembly-create-from-page-name"]')
      .fill(templateName);
    await page.locator('[data-testid="assembly-create-from-page-confirm"]').click();

    await expect(
      page.locator('[data-testid="assembly-page-template-switch-notice"]'),
    ).toContainText("created from this page", { timeout: 60_000 });
    await expect(
      page.locator('[data-testid="assembly-page-template-switch-notice"]'),
    ).toContainText(templateName, { timeout: 60_000 });
    const openLink = page.locator('[data-testid="assembly-open-created-template"]');
    await expect(openLink).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => createResponses.length).toBeGreaterThan(0);
    expect(createResponses[0].status).toBe(200);
    const createdTemplateId = findSummaryId(createResponses[0].body, templateName);
    const openHref = await openLink.getAttribute("href");
    expect(openHref).toContain(
      `/cm/app/design/page-templates?templateName=${templateName}`,
    );
    // The landing carries the created template id so Design selects
    // by identity, not by a name another site could also own (#9802).
    if (createdTemplateId) {
      expect(openHref).toContain(`&templateId=${createdTemplateId}`);
    }
    await expect(
      page.locator('[data-testid="assembly-create-from-page-dialog"]'),
    ).toHaveCount(0);

    // C5 live-proof capture at the passing assertion point (#9827):
    // success notice naming the created template + Design landing
    // link visible, dialog closed.
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9827-create-template-from-page.png",
      ),
    });

    // Server contract: createFromPage succeeded and the page's
    // persisted templateid moved to the new template.
    const after = await apiCall(
      page,
      "GET",
      `/Rhythmyx/services/itemmanagement/item/fields/${pageContentId}`,
    );
    expect(after.status).toBe(200);
    const switchedTemplateId = fieldValue(after.body, "templateid");
    expect(switchedTemplateId).toBeTruthy();
    expect(switchedTemplateId).not.toBe(originalTemplateId);

    expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);

    // Best-effort cleanup: switch the QA page back to its original
    // template and delete the created template.
    const deleteId = createdTemplateId || switchedTemplateId;
    try {
      await apiCall(
        page,
        "PUT",
        `/Rhythmyx/services/pagemanagement/page/changeTemplate/${encodeURIComponent(fullItemId)}/${encodeURIComponent(sourceTemplateId)}`,
        {},
      );
    } catch {
      // Cleanup is best-effort; assertions above already passed.
    }
    if (deleteId) {
      try {
        await apiCall(
          page,
          "DELETE",
          `/Rhythmyx/services/pagemanagement/template/${encodeURIComponent(deleteId)}`,
        );
      } catch {
        // Best-effort (see above).
      }
    }
  });
});
