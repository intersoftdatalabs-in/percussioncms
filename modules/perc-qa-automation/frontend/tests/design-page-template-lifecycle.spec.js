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
 * Design SPA CM1 page-template lifecycle (issue #8540).
 *
 * Verifies create/clone from a source template, site assignment, HTML
 * metadata edit + reload persistence, XML import for a site, the
 * TemplateLibraryPanel synthesized-row "Open in Page Templates" jump, and
 * delete with confirmation — all through the SPA UI.
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/design-page-template-lifecycle.spec.js
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 *
 * Entry: spa.jsp?entry=design&section=page-templates (lifecycle) and
 * spa.jsp?entry=design&section=templates (jump action).
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { filterConsoleNoise } = require("./helpers/design-spa-surface");

function designUrl(section) {
  const q = new URLSearchParams({
    entry: "design",
    section,
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

async function apiRequest(page, options) {
  const {
    method = "GET",
    path,
    accept = "application/json",
    contentType = null,
    body = null,
  } = options;
  return page.evaluate(
    async ({ baseUrl, method, path, accept, contentType, body }) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) ||
        meta("_csrf") ||
        "";
      const headers = { Accept: accept };
      if (contentType) headers["Content-Type"] = contentType;
      if (token) headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      const init = { method, headers };
      if (body != null) init.body = JSON.stringify(body);
      const res = await fetch(`${baseUrl}/Rhythmyx/services${path}`, init);
      return { status: res.status, ok: res.ok, text: await res.text() };
    },
    { baseUrl: BASE_URL, method, path, accept, contentType, body },
  );
}

function extractRows(payload, rootKeys) {
  if (Array.isArray(payload)) return payload;
  const key = rootKeys.find((name) => Array.isArray(payload?.[name]));
  if (key) return payload[key];
  // Single-row envelope ({TemplateSummary: {...}}).
  const singleKey = rootKeys.find(
    (name) => payload?.[name] && typeof payload[name] === "object",
  );
  return singleKey ? [payload[singleKey]] : [];
}

function ensureOk(res, what) {
  if (!res.ok) {
    throw new Error(`${what} -> HTTP ${res.status} ${res.text.slice(0, 300)}`);
  }
  return res;
}

function parseJsonText(text, what) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${what}: invalid JSON response`);
  }
}

async function listTemplateSummaries(page) {
  const res = await apiRequest(page, {
    path: "/pagemanagement/template/summary/all",
  });
  ensureOk(res, "list page templates");
  return extractRows(parseJsonText(res.text, "template list"), [
    "TemplateSummary",
    "TemplateSummaryList",
  ]);
}

async function findTemplateIdByName(page, name) {
  const rows = await listTemplateSummaries(page);
  const found = rows.find((row) => row && row.name === name);
  return found && found.id ? String(found.id) : null;
}

async function deleteTemplateQuietly(page, templateId) {
  if (!templateId) return;
  try {
    await apiRequest(page, {
      method: "DELETE",
      path: `/pagemanagement/template/${encodeURIComponent(templateId)}`,
    });
  } catch {
    // best-effort cleanup; unique QA names avoid collisions
  }
}

async function rowIndexForTemplateName(page, name) {
  // The list reloads asynchronously after create/back/delete flows; poll
  // until the named row renders instead of reading a transient empty list.
  let names = [];
  for (let attempt = 0; attempt < 40; attempt += 1) {
    names = await page
      .locator('[data-testid^="design-layout-row-name-"]')
      .allTextContents()
      .catch(() => []);
    if (names.some((text) => text.trim() === name)) break;
    await page.waitForTimeout(500);
  }
  const index = names.findIndex((text) => text.trim() === name);
  if (index < 0) {
    throw new Error(
      `Template row ${name} not found in list rows: ${names.join(", ")}`,
    );
  }
  return index;
}

async function openPageTemplatesTab(page) {
  await page.goto(designUrl("page-templates"), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    page.locator('[data-testid="tab-design-page-templates"]'),
  ).toBeVisible({ timeout: 15_000 });
  await page.locator('[data-testid="tab-design-page-templates"]').click();
  await expect(page.locator('[data-testid="design-layout-panel"]')).toBeVisible({
    timeout: 30_000,
  });
  const listErr = page.locator('[data-testid="design-layout-list-error"]');
  if (await listErr.isVisible()) {
    throw new Error(`Page templates list error: ${await listErr.innerText()}`);
  }
}

test.describe("Design page template lifecycle (#8540)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(240_000);
    await loginAsAdmin(page);
  });

  test("creates/clones, assigns sites, edits metadata, imports XML, jumps, deletes @smoke @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const marker = String(Date.now());
    const createdName = `qa.pt.${marker}`;
    const importedName = `qa.import.${marker}`;
    let createdId = null;
    let importedId = null;
    try {
      await openPageTemplatesTab(page);
      if (await page.locator('[data-testid="design-layout-empty"]').isVisible()) {
        test.skip(true, "No CM1 page templates installed on this QA cell");
        return;
      }
      const summaries = await listTemplateSummaries(page);
      const source = summaries.find((row) => row && row.id);
      if (!source) {
        test.skip(true, "No source CM1 page template on this QA cell");
        return;
      }

      // --- Create/clone via UI ---
      await page.locator('[data-testid="design-layout-create"]').click();
      await expect(
        page.locator('[data-testid="design-layout-create-dialog"]'),
      ).toBeVisible({ timeout: 10_000 });
      const sourceSelect = page.locator(
        '[data-testid="design-layout-create-source"]',
      );
      const sourceOptions = await sourceSelect
        .locator("option")
        .evaluateAll((opts) => opts.map((o) => o.value).filter((v) => v));
      expect(sourceOptions.length).toBeGreaterThan(0);
      await sourceSelect.selectOption(source.id || sourceOptions[0]);
      const createSiteSelect = page.locator(
        '[data-testid="design-layout-create-site"]',
      );
      await expect(createSiteSelect.locator("option").first()).toBeAttached({
        timeout: 20_000,
      });
      await page
        .locator('[data-testid="design-layout-create-name"]')
        .fill(createdName);
      await page.locator('[data-testid="design-layout-create-submit"]').click();
      await expect(
        page.locator('[data-testid="design-layout-create-dialog"]'),
      ).toHaveCount(0, { timeout: 20_000 });
      await expect(
        page
          .locator('tr[data-testid^="design-layout-row-"]')
          .filter({ hasText: createdName }),
      ).toHaveCount(1, { timeout: 20_000 });
      createdId = await findTemplateIdByName(page, createdName);
      expect(createdId, "created template id from list API").toBeTruthy();

      // --- Site assignment via UI ---
      let rowIndex = await rowIndexForTemplateName(page, createdName);
      await page.locator(`[data-testid="design-layout-sites-${rowIndex}"]`).click();
      await expect(
        page.locator('[data-testid="design-layout-sites-dialog"]'),
      ).toBeVisible({ timeout: 10_000 });
      const firstSite = page.locator('[data-testid="design-layout-site-0"]');
      await expect(firstSite).toBeVisible({ timeout: 20_000 });
      if (!(await firstSite.isChecked())) {
        await firstSite.check();
      }
      await page.locator('[data-testid="design-layout-sites-save"]').click();
      await expect(
        page.locator('[data-testid="design-layout-sites-dialog"]'),
      ).toHaveCount(0, { timeout: 20_000 });
      await expect(
        page.locator('[data-testid="design-layout-notice"]'),
      ).toBeVisible({ timeout: 10_000 });
      const sitesRes = await apiRequest(page, {
        path: `/sitemanage/sitetemplates/sites/${encodeURIComponent(createdId)}`,
      });
      ensureOk(sitesRes, "list assigned sites");
      const assignedSites = extractRows(
        parseJsonText(sitesRes.text, "assigned sites"),
        ["SiteSummary", "SiteSummaryList"],
      );
      expect(
        assignedSites.length,
        "template readable after site assignment",
      ).toBeGreaterThan(0);

      // --- HTML metadata edit + reload persistence via UI ---
      const headMarker = `<meta name="qa-8540" content="${marker}">`;
      const descriptionMarker = `QA description ${marker}`;
      rowIndex = await rowIndexForTemplateName(page, createdName);
      await page
        .locator(`[data-testid="design-layout-metadata-${rowIndex}"]`)
        .click();
      await expect(
        page.locator('[data-testid="design-layout-metadata-panel"]'),
      ).toBeVisible({ timeout: 20_000 });
      await page
        .locator('[data-testid="design-layout-metadata-head"]')
        .fill(headMarker);
      await page
        .locator('[data-testid="design-layout-metadata-description"]')
        .fill(descriptionMarker);
      await page.locator('[data-testid="design-layout-metadata-save"]').click();
      await expect(
        page.locator('[data-testid="design-layout-metadata-notice"]'),
      ).toBeVisible({ timeout: 20_000 });

      await openPageTemplatesTab(page);
      rowIndex = await rowIndexForTemplateName(page, createdName);
      await page
        .locator(`[data-testid="design-layout-metadata-${rowIndex}"]`)
        .click();
      await expect(
        page.locator('[data-testid="design-layout-metadata-head"]'),
      ).toHaveValue(headMarker, { timeout: 20_000 });
      // #9803: the saved description round-trips through load/save.
      await expect(
        page.locator('[data-testid="design-layout-metadata-description"]'),
      ).toHaveValue(descriptionMarker, { timeout: 20_000 });

      // #9803: Edit layout from the list metadata panel opens the
      // template's layout editor.
      await page
        .locator('[data-testid="design-layout-metadata-edit-layout"]')
        .click();
      await expect(
        page.locator('[data-testid="design-layout-editor"]'),
      ).toBeVisible({ timeout: 30_000 });
      await expect(
        page.locator('[data-testid="design-layout-metadata-panel"]'),
      ).toHaveCount(0);
      await page.locator('[data-testid="design-layout-back"]').click();
      await expect(page.locator('[data-testid="design-layout-table"]')).toBeVisible({
        timeout: 20_000,
      });

      rowIndex = await rowIndexForTemplateName(page, createdName);
      await page
        .locator(`[data-testid="design-layout-metadata-${rowIndex}"]`)
        .click();
      await expect(
        page.locator('[data-testid="design-layout-metadata-head"]'),
      ).toHaveValue(headMarker, { timeout: 20_000 });
      // #9662: a freshly loaded (clean) panel cannot save, and leaving
      // with unsaved edits asks for confirmation; Cancel keeps editing.
      await expect(
        page.locator('[data-testid="design-layout-metadata-save"]'),
      ).toBeDisabled();
      await page
        .locator('[data-testid="design-layout-metadata-head"]')
        .fill(`${headMarker}<!-- unsaved -->`);
      await expect(
        page.locator('[data-testid="design-layout-metadata-dirty"]'),
      ).toBeVisible();
      await page.locator('[data-testid="design-layout-metadata-back"]').click();
      await expect(
        page.locator('[data-testid="design-layout-metadata-confirm"]'),
      ).toBeVisible({ timeout: 10_000 });
      await page
        .locator('[data-testid="design-layout-metadata-confirm-cancel"]')
        .click();
      await expect(
        page.locator('[data-testid="design-layout-metadata-panel"]'),
      ).toBeVisible();
      await page
        .locator('[data-testid="design-layout-metadata-head"]')
        .fill(`${headMarker}<!-- saved-9662 -->`);
      await page.locator('[data-testid="design-layout-metadata-save"]').click();
      await expect(
        page.locator('[data-testid="design-layout-metadata-notice"]'),
      ).toBeVisible({ timeout: 20_000 });
      await page.locator('[data-testid="design-layout-metadata-back"]').click();
      await expect(page.locator('[data-testid="design-layout-table"]')).toBeVisible({
        timeout: 20_000,
      });

      // --- XML import via UI (exported source XML renamed uniquely) ---
      const xmlRes = await apiRequest(page, {
        path: `/pagemanagement/template/${encodeURIComponent(source.id)}`,
        accept: "application/xml",
      });
      ensureOk(xmlRes, "load source template XML");
      const renamedXml = xmlRes.text.replace(
        /<name>[^<]*<\/name>/,
        `<name>${importedName}</name>`,
      );
      expect(renamedXml).toContain(`<name>${importedName}</name>`);
      await page.locator('[data-testid="design-layout-import"]').click();
      await expect(
        page.locator('[data-testid="design-layout-import-dialog"]'),
      ).toBeVisible({ timeout: 10_000 });
      const importSites = page.locator('[data-testid="design-layout-import-site"]');
      await expect(importSites.locator("option").first()).toBeAttached({
        timeout: 20_000,
      });
      await page.locator('[data-testid="design-layout-import-file"]').setInputFiles({
        name: `${importedName}.xml`,
        mimeType: "application/xml",
        buffer: Buffer.from(renamedXml, "utf-8"),
      });
      await page.locator('[data-testid="design-layout-import-submit"]').click();
      await expect(
        page.locator('[data-testid="design-layout-import-dialog"]'),
      ).toHaveCount(0, { timeout: 30_000 });
      await expect(
        page.locator('[data-testid="design-layout-notice"]'),
      ).toBeVisible({ timeout: 10_000 });
      importedId = await findTemplateIdByName(page, importedName);
      if (!importedId) {
        // The import servlet may unique-ify the name; find by marker prefix.
        const rows = await listTemplateSummaries(page);
        const found = rows.find(
          (row) => row && String(row.name || "").includes(importedName),
        );
        importedId = found && found.id ? String(found.id) : null;
      }
      expect(importedId, "imported template id from list API").toBeTruthy();

      // --- TemplateLibraryPanel synthesized-row jump via UI ---
      await page.goto(designUrl("templates"), { waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
        timeout: 20_000,
      });
      await page.locator('[data-testid="tab-design-templates"]').click();
      const synthesizedRow = page
        .locator('tr[data-testid^="design-tpl-row-"]')
        .filter({ hasText: createdName });
      await expect(synthesizedRow).toHaveCount(1, { timeout: 30_000 });
      await synthesizedRow
        .locator('[data-testid^="design-tpl-open-page-templates-"]')
        .first()
        .click();
      await expect(
        page.locator('[data-testid="tab-design-page-templates"]'),
      ).toHaveAttribute("aria-selected", "true", { timeout: 20_000 });
      // Focus jump opens the layout editor for the cloned template.
      await expect(page.locator('[data-testid="design-layout-editor"]')).toBeVisible({
        timeout: 30_000,
      });
      await page.locator('[data-testid="design-layout-back"]').click();
      await expect(page.locator('[data-testid="design-layout-table"]')).toBeVisible({
        timeout: 20_000,
      });

      // --- Delete via UI with confirmation ---
      rowIndex = await rowIndexForTemplateName(page, createdName);
      await page
        .locator(`[data-testid="design-layout-delete-${rowIndex}"]`)
        .click();
      await expect(
        page.locator('[data-testid="design-layout-delete-dialog"]'),
      ).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="design-layout-delete-submit"]').click();
      await expect(
        page.locator('[data-testid="design-layout-delete-dialog"]'),
      ).toHaveCount(0, { timeout: 20_000 });
      await expect(
        page
          .locator('tr[data-testid^="design-layout-row-"]')
          .filter({ hasText: createdName }),
      ).toHaveCount(0, { timeout: 20_000 });
      createdId = null; // deleted through the UI

      expect(filterConsoleNoise(consoleErrors)).toEqual([]);
    } finally {
      await deleteTemplateQuietly(page, createdId);
      await deleteTemplateQuietly(page, importedId);
    }
  });

  test("filters library by search/type and jumps editor to metadata/sites preserving edits @smoke @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const marker = String(Date.now());
    const createdName = `qa.pt9663.${marker}`;
    let createdId = null;
    try {
      await openPageTemplatesTab(page);
      if (await page.locator('[data-testid="design-layout-empty"]').isVisible()) {
        test.skip(true, "No CM1 page templates installed on this QA cell");
        return;
      }
      const summaries = await listTemplateSummaries(page);
      const source = summaries.find((row) => row && row.id);
      if (!source) {
        test.skip(true, "No source CM1 page template on this QA cell");
        return;
      }

      // --- Create a custom (writable) clone via UI so type filters are deterministic ---
      await page.locator('[data-testid="design-layout-create"]').click();
      await expect(
        page.locator('[data-testid="design-layout-create-dialog"]'),
      ).toBeVisible({ timeout: 10_000 });
      const sourceSelect = page.locator(
        '[data-testid="design-layout-create-source"]',
      );
      await sourceSelect.selectOption(source.id);
      const createSiteSelect = page.locator(
        '[data-testid="design-layout-create-site"]',
      );
      await expect(createSiteSelect.locator("option").first()).toBeAttached({
        timeout: 20_000,
      });
      await page
        .locator('[data-testid="design-layout-create-name"]')
        .fill(createdName);
      await page.locator('[data-testid="design-layout-create-submit"]').click();
      await expect(
        page.locator('[data-testid="design-layout-create-dialog"]'),
      ).toHaveCount(0, { timeout: 20_000 });
      await expect(
        page
          .locator('tr[data-testid^="design-layout-row-"]')
          .filter({ hasText: createdName }),
      ).toHaveCount(1, { timeout: 20_000 });
      createdId = await findTemplateIdByName(page, createdName);
      expect(createdId, "created template id from list API").toBeTruthy();

      // --- Search by name narrows to the unique clone; nonsense search shows filter-empty ---
      await page.locator('[data-testid="design-layout-search"]').fill(createdName);
      await expect(
        page.locator('[data-testid="design-layout-row-name-0"]'),
      ).toHaveText(createdName, { timeout: 10_000 });
      await expect(
        page.locator('[data-testid="design-layout-row-name-1"]'),
      ).toHaveCount(0);
      await page
        .locator('[data-testid="design-layout-search"]')
        .fill("qa-no-such-9663-template");
      await expect(
        page.locator('[data-testid="design-layout-filter-empty"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="design-layout-table"]'),
      ).toHaveCount(0);
      await page.locator('[data-testid="design-layout-search"]').fill("");

      // --- Type filter: clone is Custom, so Read-only Base hides it ---
      await page
        .locator('[data-testid="design-layout-type-filter"]')
        .selectOption("readonly-base");
      await expect(
        page
          .locator('tr[data-testid^="design-layout-row-"]')
          .filter({ hasText: createdName }),
      ).toHaveCount(0, { timeout: 10_000 });
      await page
        .locator('[data-testid="design-layout-type-filter"]')
        .selectOption("custom");
      await expect(
        page
          .locator('tr[data-testid^="design-layout-row-"]')
          .filter({ hasText: createdName }),
      ).toHaveCount(1, { timeout: 10_000 });
      await page
        .locator('[data-testid="design-layout-type-filter"]')
        .selectOption("all");

      // --- Editor -> Sites/Metadata jumps preserve unsaved CSS edits (#9663) ---
      const rowIndex = await rowIndexForTemplateName(page, createdName);
      await page.locator(`[data-testid="design-layout-open-${rowIndex}"]`).click();
      await expect(page.locator('[data-testid="design-layout-editor"]')).toBeVisible({
        timeout: 30_000,
      });
      const cssMarker = `.qa9663 { color: rgb(1, 2, 3); } /* ${marker} */`;
      await page.locator('[data-testid="design-layout-css-override"]').fill(cssMarker);
      await expect(
        page.locator('[data-testid="design-layout-dirty"]'),
      ).toBeVisible({ timeout: 10_000 });

      await page.locator('[data-testid="design-layout-editor-sites"]').click();
      await expect(
        page.locator('[data-testid="design-layout-sites-dialog"]'),
      ).toBeVisible({ timeout: 10_000 });
      // Keyboard focus is trapped in the aria-modal Sites dialog: it
      // starts on the first site checkbox, Shift+Tab/Tab wrap inside the
      // dialog (never reaching the background editor Save), and closing
      // restores focus to the editor Sites opener (PR #9720 Erlang P2).
      await expect(
        page.locator('[data-testid="design-layout-site-0"]'),
      ).toBeFocused({ timeout: 10_000 });
      await page.keyboard.press("Shift+Tab");
      await expect(
        page.locator('[data-testid="design-layout-sites-save"]'),
      ).toBeFocused({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="design-layout-save"]'),
      ).not.toBeFocused();
      await page.keyboard.press("Tab");
      await expect(
        page.locator('[data-testid="design-layout-site-0"]'),
      ).toBeFocused({ timeout: 10_000 });
      await page.locator('[data-testid="design-layout-sites-cancel"]').click();
      await expect(
        page.locator('[data-testid="design-layout-sites-dialog"]'),
      ).toHaveCount(0, { timeout: 10_000 });
      await expect(
        page.locator('[data-testid="design-layout-editor-sites"]'),
      ).toBeFocused({ timeout: 10_000 });
      await expect(page.locator('[data-testid="design-layout-css-override"]')).toHaveValue(
        cssMarker,
      );

      await page.locator('[data-testid="design-layout-editor-metadata"]').click();
      await expect(
        page.locator('[data-testid="design-layout-metadata-panel"]'),
      ).toBeVisible({ timeout: 20_000 });
      await expect(
        page.locator('[data-testid="design-layout-metadata-head"]'),
      ).toBeVisible({ timeout: 20_000 });
      await page.locator('[data-testid="design-layout-metadata-back"]').click();
      await expect(page.locator('[data-testid="design-layout-editor"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="design-layout-css-override"]')).toHaveValue(
        cssMarker,
      );
      await expect(
        page.locator('[data-testid="design-layout-dirty"]'),
      ).toBeVisible();

      // #9803: reverse Edit layout navigation from the metadata panel.
      // Dirty metadata is guarded by the same discard confirmation, and
      // confirming returns to the still-open editor with CSS intact.
      await page.locator('[data-testid="design-layout-editor-metadata"]').click();
      await expect(
        page.locator('[data-testid="design-layout-metadata-description"]'),
      ).toBeVisible({ timeout: 20_000 });
      await page
        .locator('[data-testid="design-layout-metadata-description"]')
        .fill(`unsaved ${marker}`);
      await page
        .locator('[data-testid="design-layout-metadata-edit-layout"]')
        .click();
      await expect(
        page.locator('[data-testid="design-layout-metadata-confirm"]'),
      ).toBeVisible({ timeout: 10_000 });
      await page
        .locator('[data-testid="design-layout-metadata-confirm-cancel"]')
        .click();
      await expect(
        page.locator('[data-testid="design-layout-metadata-panel"]'),
      ).toBeVisible();
      await page
        .locator('[data-testid="design-layout-metadata-edit-layout"]')
        .click();
      await expect(
        page.locator('[data-testid="design-layout-metadata-confirm"]'),
      ).toBeVisible({ timeout: 10_000 });
      await page
        .locator('[data-testid="design-layout-metadata-confirm-ok"]')
        .click();
      await expect(
        page.locator('[data-testid="design-layout-metadata-panel"]'),
      ).toHaveCount(0, { timeout: 10_000 });
      await expect(page.locator('[data-testid="design-layout-editor"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="design-layout-css-override"]')).toHaveValue(
        cssMarker,
      );
      await expect(
        page.locator('[data-testid="design-layout-dirty"]'),
      ).toBeVisible();
      // Live-proof capture at the passing assertion point (#9663 C5):
      // filtered library -> dirty editor -> metadata/sites jumps intact.
      await page.screenshot({
        path: "test-results/live-proof-9663-template-library.png",
      });

      // Editor Back still guards the discard with the in-app confirm.
      await page.locator('[data-testid="design-layout-back"]').click();
      await expect(
        page.locator('[data-testid="design-layout-confirm"]'),
      ).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="design-layout-confirm-ok"]').click();
      await expect(page.locator('[data-testid="design-layout-table"]')).toBeVisible({
        timeout: 20_000,
      });

      expect(filterConsoleNoise(consoleErrors)).toEqual([]);
    } finally {
      await deleteTemplateQuietly(page, createdId);
    }
  });
});
