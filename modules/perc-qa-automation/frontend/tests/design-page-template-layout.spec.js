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
 * Design SPA CM1 page-template layout editor (Phase D4 / G-10, issue #8395).
 *
 * Verifies region tree editing, widget add/configure/reorder, theme/CSS
 * selection, save persistence across reload, and validation/cleanup.
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/design-page-template-layout.spec.js
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 *
 * Entry: spa.jsp?entry=design&section=page-templates
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { filterConsoleNoise } = require("./helpers/design-spa-surface");

function designPageTemplatesUrl() {
  const q = new URLSearchParams({
    entry: "design",
    section: "page-templates",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

async function createWritableLayoutTemplate(page, name) {
  return page.evaluate(async ({ baseUrl, templateName }) => {
    const meta = (n) =>
      document.querySelector(`meta[name="${n}"]`)?.getAttribute("content") || "";
    const csrfToken =
      (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) ||
      meta("_csrf") ||
      "";
    const csrfHeader = meta("_csrf_header") || "OWASP-CSRFTOKEN";
    const headers = { Accept: "application/json" };
    if (csrfToken) headers[csrfHeader] = csrfToken;
    const fail = async (what, res) => {
      const text = await res.text().catch(() => "");
      throw new Error(`${what} -> HTTP ${res.status} ${text.slice(0, 300)}`);
    };
    const getText = async (path, accept) => {
      const res = await fetch(`${baseUrl}/Rhythmyx/services${path}`, {
        headers: { ...headers, Accept: accept },
      });
      if (!res.ok) await fail(`GET ${path}`, res);
      return res.text();
    };
    const list = JSON.parse(
      await getText("/pagemanagement/template/summary/all", "application/json"),
    );
    const rows = Array.isArray(list)
      ? list
      : Array.isArray(list?.TemplateSummary)
        ? list.TemplateSummary
        : Array.isArray(list?.TemplateSummaryList)
          ? list.TemplateSummaryList
          : [];
    const summaries = rows.filter((row) => row && row.id);
    if (summaries.length === 0) {
      return { skip: "No CM1 page templates in catalog" };
    }
    const sitesPayload = JSON.parse(await getText("/sitemanage/site", "application/json"));
    const siteRows = Array.isArray(sitesPayload)
      ? sitesPayload
      : Array.isArray(sitesPayload?.SiteSummary)
        ? sitesPayload.SiteSummary
        : [];
    const siteId = siteRows.find((site) => site && site.id)?.id;
    if (!siteId) {
      return { skip: "No site available to create a writable page template fixture" };
    }
    const ordered = [
      ...summaries.filter((row) => row.readOnly !== true && row.readOnly !== "true"),
      ...summaries.filter((row) => row.readOnly === true || row.readOnly === "true"),
    ];
    let sourceId = null;
    for (const row of ordered) {
      try {
        const xml = await getText(
          `/pagemanagement/template/${encodeURIComponent(row.id)}`,
          "application/xml",
        );
        if (/perc-region|<region>/.test(xml)) {
          sourceId = row.id;
          break;
        }
      } catch {
        // try next candidate
      }
    }
    if (!sourceId) sourceId = ordered[0].id;

    const createRes = await fetch(
      `${baseUrl}/Rhythmyx/services/sitemanage/sitetemplates/`,
      {
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          SiteTemplates: {
            createTemplates: [
              {
                name: templateName,
                sourceTemplateId: sourceId,
                siteIds: [siteId],
              },
            ],
          },
        }),
      },
    );
    if (!createRes.ok) await fail("create site template", createRes);
    const createdText = await createRes.text();
    let templateId = "";
    try {
      const parsed = JSON.parse(createdText);
      const listRows = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.TemplateSummary)
          ? parsed.TemplateSummary
          : Array.isArray(parsed?.TemplateSummaryList)
            ? parsed.TemplateSummaryList
            : [];
      const createdRow =
        listRows.find((row) => row && row.name === templateName) ||
        listRows.find((row) => row && row.id);
      templateId = createdRow?.id ? String(createdRow.id) : "";
    } catch {
      templateId = "";
    }
    if (!templateId) {
      throw new Error(
        `create site template did not return a template id: ${createdText.slice(0, 300)}`,
      );
    }
    return { templateId, sourceId, siteId };
  }, { baseUrl: BASE_URL, templateName: name });
}

async function deleteTemplate(page, templateId) {
  await page.evaluate(async ({ baseUrl, id }) => {
    const meta = (n) =>
      document.querySelector(`meta[name="${n}"]`)?.getAttribute("content") || "";
    const csrfToken =
      (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) ||
      meta("_csrf") ||
      "";
    const csrfHeader = meta("_csrf_header") || "OWASP-CSRFTOKEN";
    const headers = {};
    if (csrfToken) headers[csrfHeader] = csrfToken;
    try {
      await fetch(
        `${baseUrl}/Rhythmyx/services/pagemanagement/template/${encodeURIComponent(id)}`,
        { method: "DELETE", headers },
      );
    } catch {
      // best-effort cleanup; the unique QA template name avoids collisions
    }
  }, { baseUrl: BASE_URL, id: templateId });
}

test.describe("Design page template layout editor (#8395)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(180_000);
    await loginAsAdmin(page);
  });

  test("edits regions/widgets/theme/CSS, saves, and persists across reload @smoke @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const marker = String(Date.now());
    const templateName = `qa.layout.${marker}`;
    let templateId = null;
    try {
      await page.goto(designPageTemplatesUrl(), { waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
        timeout: 20_000,
      });
      const tab = page.locator('[data-testid="tab-design-page-templates"]');
      await expect(tab).toBeVisible({ timeout: 15_000 });
      await tab.click();
      await expect(page.locator('[data-testid="design-layout-panel"]')).toBeVisible({
        timeout: 30_000,
      });
      if (await page.locator('[data-testid="design-layout-empty"]').isVisible()) {
        // Empty catalog: no CM1 page templates installed on this cell.
        test.skip(true, "No CM1 page templates installed on this QA cell");
        return;
      }
      const listErr = page.locator('[data-testid="design-layout-list-error"]');
      if (await listErr.isVisible()) {
        throw new Error(`Page templates list error: ${await listErr.innerText()}`);
      }

      const fixture = await createWritableLayoutTemplate(page, templateName);
      if (fixture.skip) {
        test.skip(true, fixture.skip);
        return;
      }
      templateId = fixture.templateId;

      // Refresh the list so the created fixture template appears.
      await page.goto(designPageTemplatesUrl(), { waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
        timeout: 20_000,
      });
      const namedRow = page
        .locator('tr[data-testid^="design-layout-row-"]')
        .filter({ hasText: templateName });
      await expect(namedRow).toHaveCount(1, { timeout: 20_000 });
      await namedRow.locator('[data-testid^="design-layout-open-"]').click();
      await expect(page.locator('[data-testid="design-layout-editor"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="design-layout-readonly"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="design-layout-region-0"]')).toBeVisible({
        timeout: 20_000,
      });
      const regionCountBefore = await page
        .locator('[data-testid^="design-layout-region-id-"]')
        .count();
      expect(regionCountBefore).toBeGreaterThan(0);

      // Choose a theme different from the current one when available.
      const themeSelect = page.locator('[data-testid="design-layout-theme"]');
      const themeOptions = await themeSelect
        .locator("option")
        .evaluateAll((opts) => opts.map((o) => o.value).filter((v) => v));
      const currentTheme = await themeSelect.inputValue();
      const selectedTheme =
        themeOptions.find((value) => value !== currentTheme) || currentTheme;
      await themeSelect.selectOption(selectedTheme);

      const cssMarker = `.qa-${marker} { color: #123456; }`;
      await page.locator('[data-testid="design-layout-css-override"]').fill(cssMarker);

      const regionClassMarker = `qa-region-${marker}`;
      await page
        .locator('[data-testid="design-layout-region-cssclass-0"]')
        .fill(regionClassMarker);

      // Add a child region under the first rendered region.
      await page.locator('[data-testid="design-layout-region-add-0"]').click();
      await expect
        .poll(
          () => page.locator('[data-testid^="design-layout-region-id-"]').count(),
          { timeout: 10_000 },
        )
        .toBeGreaterThan(regionCountBefore);
      const regionCountAfter = await page
        .locator('[data-testid^="design-layout-region-id-"]')
        .count();
      const newRegionIndex = regionCountAfter - 1;
      const newRegionId = (
        await page.locator(`[data-testid="design-layout-region-id-${newRegionIndex}"]`).innerText()
      ).trim();
      expect(newRegionId).toMatch(/^region\d+$/);

      // Add a widget to the new region and configure it.
      const widgetSelect = page.locator(
        `[data-testid="design-layout-add-widget-select-${newRegionIndex}"]`,
      );
      const widgetOptions = await widgetSelect
        .locator("option")
        .evaluateAll((opts) => opts.map((o) => o.value).filter((v) => v));
      if (widgetOptions.length === 0) {
        throw new Error("Widget catalog returned no widget definitions on this QA cell");
      }
      const widgetDefId = widgetOptions[0];
      await widgetSelect.selectOption(widgetDefId);
      await page.locator(`[data-testid="design-layout-add-widget-${newRegionIndex}"]`).click();
      await expect(
        page.locator(`[data-testid="design-layout-widget-${newRegionIndex}-0"]`),
      ).toBeVisible({ timeout: 10_000 });
      const widgetName = `QA Widget ${marker}`;
      await page
        .locator(`[data-testid="design-layout-widget-name-${newRegionIndex}-0"]`)
        .fill(widgetName);

      await page.locator('[data-testid="design-layout-save"]').click();
      await expect(page.locator('[data-testid="design-layout-notice"]')).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.locator('[data-testid="design-layout-error"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="design-layout-validation"]')).toHaveCount(0);

      // Reload and reopen to prove persistence on the server.
      await page.goto(designPageTemplatesUrl(), { waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
        timeout: 20_000,
      });
      const reloadedRow = page
        .locator('tr[data-testid^="design-layout-row-"]')
        .filter({ hasText: templateName });
      await expect(reloadedRow).toHaveCount(1, { timeout: 20_000 });
      await reloadedRow.locator('[data-testid^="design-layout-open-"]').click();
      await expect(page.locator('[data-testid="design-layout-editor"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="design-layout-region-0"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="design-layout-theme"]')).toHaveValue(
        selectedTheme,
      );
      await expect(page.locator('[data-testid="design-layout-css-override"]')).toHaveValue(
        cssMarker,
      );
      await expect(
        page.locator('[data-testid="design-layout-region-cssclass-0"]'),
      ).toHaveValue(regionClassMarker);
      const reloadedRegionIds = await page
        .locator('[data-testid^="design-layout-region-id-"]')
        .allTextContents();
      expect(reloadedRegionIds.map((t) => t.trim())).toContain(newRegionId);
      const newRegionRow = reloadedRegionIds.findIndex(
        (text) => text.trim() === newRegionId,
      );
      await expect(
        page.locator(`[data-testid="design-layout-widget-name-${newRegionRow}-0"]`),
      ).toHaveValue(widgetName);
      await expect(
        page.locator(`[data-testid="design-layout-widget-def-label-${newRegionRow}-0"]`),
      ).toContainText(widgetDefId);

      expect(filterConsoleNoise(consoleErrors)).toEqual([]);
    } finally {
      if (templateId) {
        await deleteTemplate(page, templateId);
      }
    }
  });
});
