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
 * Design SPA per-region theme CSS editor & cache lifecycle (issue #9801,
 * parent #8960).
 *
 * Verifies against a live H2 QA cell that selecting a region and opening
 * **Edit region CSS** runs the theme region CSS cache lifecycle
 * (prepareForEdit -> getRegionCSS -> saveRegionCSS -> merge -> clearCache),
 * that the live preview applies the generated rule and the shared preview
 * sanitizer blocks script-bearing values, that unsaved edits show the
 * dirty-state guard, and that persisted rules survive reopen and reset.
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/design-page-template-region-css.spec.js
 *
 * QA mode: perc-devctl qa-up -> TEST_CMS_URL + ADMIN_* -> test:surface -> qa-down.
 *
 * Entry: spa.jsp?entry=design&section=page-templates.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { filterConsoleNoise } = require("./helpers/design-spa-surface");
const { proofScreenshot } = require("./helpers/proof-shot");

function designPageTemplatesUrl() {
  const q = new URLSearchParams({
    entry: "design",
    section: "page-templates",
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
      if (body != null) {
        init.body = typeof body === "string" ? body : JSON.stringify(body);
      }
      const res = await fetch(`${baseUrl}/Rhythmyx/services${path}`, init);
      return { status: res.status, ok: res.ok, text: await res.text() };
    },
    { baseUrl: BASE_URL, method, path, accept, contentType, body },
  );
}

function extractRows(payload, rootKeys) {
  if (Array.isArray(payload)) return payload;
  const key = rootKeys.find((name) => Array.isArray(payload?.[name]));
  return key ? payload[key] : [];
}

function parseJson(text, what) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${what}: invalid JSON response`);
  }
}

function ensureRootTemplateId(xml, templateId) {
  if (/^<\?xml[^>]*\?><Template>(?:(?!<bodyMarkup>)[\s\S])*?<id>/.test(xml)) {
    return xml;
  }
  return xml.replace(/<\/Template>\s*$/, `<id>${templateId}</id></Template>`);
}

function setTemplateThemeXml(xml, theme) {
  if (/<theme>[^<]*<\/theme>/.test(xml)) {
    return xml.replace(/<theme>[^<]*<\/theme>/, `<theme>${theme}</theme>`);
  }
  if (/<description>[\s\S]*?<\/description>/.test(xml)) {
    return xml.replace(
      /(<description>[\s\S]*?<\/description>)/,
      `$1<theme>${theme}</theme>`,
    );
  }
  return xml.replace(/<bodyMarkup>/, `<theme>${theme}</theme><bodyMarkup>`);
}

async function createWritableLayoutTemplate(page, name) {
  const summariesRes = await apiRequest(page, {
    path: "/pagemanagement/template/summary/all",
  });
  if (!summariesRes.ok) {
    throw new Error(`list page templates -> HTTP ${summariesRes.status}`);
  }
  const templateRows = extractRows(
    parseJson(summariesRes.text, "template list"),
    ["TemplateSummary", "TemplateSummaryList"],
  );
  const summaries = templateRows.filter((row) => row && row.id);
  const source =
    summaries.find((row) => row.name === "perc.base.Box") ||
    summaries.find((row) => String(row.name || "").startsWith("perc.base.")) ||
    summaries[0] ||
    null;
  if (!source) return { skip: "No CM1 page templates in catalog" };
  const sitesRes = await apiRequest(page, { path: "/sitemanage/site" });
  if (!sitesRes.ok) {
    throw new Error(`list sites -> HTTP ${sitesRes.status}`);
  }
  const siteRows = extractRows(parseJson(sitesRes.text, "site list"), [
    "SiteSummary",
  ]);
  const siteId = siteRows.find((site) => site && site.id)?.id;
  if (!siteId) return { skip: "No site available to create a writable page template" };

  const createRes = await apiRequest(page, {
    method: "POST",
    path: "/sitemanage/sitetemplates/",
    contentType: "application/json",
    body: {
      SiteTemplates: {
        createTemplates: [
          { name, sourceTemplateId: source.id, siteIds: [siteId] },
        ],
      },
    },
  });
  if (!createRes.ok) {
    throw new Error(`create site template -> HTTP ${createRes.status} ${createRes.text.slice(0, 300)}`);
  }
  let templateId = "";
  try {
    const parsed = JSON.parse(createRes.text);
    const rows = extractRows(parsed, ["TemplateSummary", "TemplateSummaryList"]);
    const created =
      rows.find((row) => row && row.name === name) || rows.find((row) => row && row.id);
    templateId = created && created.id ? String(created.id) : "";
  } catch {
    templateId = "";
  }
  if (!templateId) {
    throw new Error(`create site template returned no id: ${createRes.text.slice(0, 300)}`);
  }
  return { templateId, siteId };
}

async function assignTemplateTheme(page, templateId, themeName) {
  const loadRes = await apiRequest(page, {
    path: `/pagemanagement/template/${encodeURIComponent(templateId)}`,
    accept: "application/xml",
  });
  if (!loadRes.ok) {
    throw new Error(`load template -> HTTP ${loadRes.status} ${loadRes.text.slice(0, 300)}`);
  }
  const xml = ensureRootTemplateId(setTemplateThemeXml(loadRes.text, themeName), templateId);
  const saveRes = await apiRequest(page, {
    method: "POST",
    path: "/pagemanagement/template/",
    accept: "application/xml",
    contentType: "application/xml",
    body: xml,
  });
  if (!saveRes.ok) {
    throw new Error(`save template theme -> HTTP ${saveRes.status} ${saveRes.text.slice(0, 300)}`);
  }
}

async function openTemplateEditor(page, templateName) {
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
  const row = page
    .locator('tr[data-testid^="design-layout-row-"]')
    .filter({ hasText: templateName });
  await expect(row).toHaveCount(1, { timeout: 20_000 });
  await row.locator('[data-testid^="design-layout-open-"]').click();
  await expect(page.locator('[data-testid="design-layout-editor"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="design-layout-region-0"]')).toBeVisible({
    timeout: 20_000,
  });
}

async function openRegionCssPanel(page) {
  await page.locator('[data-testid="design-layout-region-css-open"]').click();
  await expect(page.locator('[data-testid="design-layout-region-css-panel"]')).toBeVisible({
    timeout: 10_000,
  });
  await expect(
    page
      .locator(
        '[data-testid="design-layout-region-css-empty"], [data-testid="design-layout-region-css-prop-name-0"]',
      )
      .first(),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-testid="design-layout-region-css-error"]')).toHaveCount(0);
}

test.describe("Design page template region CSS editor & cache lifecycle (#9801)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(240_000);
    await loginAsAdmin(page);
  });

  test("edits, previews, sanitizes, merges, clears cache, persists, and resets region CSS @smoke @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    // Open the tab first to confirm the catalog exists before creating fixtures.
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
      test.skip(true, "No CM1 page templates installed on this QA cell");
      return;
    }

    const ts = Date.now();
    const templateName = `qa9801tpl${ts}`;
    const themeName = `qa9801theme${ts}`;
    const propertyValue = "rgb(12,34,56)";
    const computedBackground = "rgb(12, 34, 56)";
    let templateId = "";
    try {
      const fixture = await createWritableLayoutTemplate(page, templateName);
      if (fixture.skip) {
        test.skip(true, fixture.skip);
        return;
      }
      templateId = fixture.templateId;

      // Unique theme so the region CSS merge touches only this fixture.
      const themeRes = await apiRequest(page, {
        path: `/pagemanagement/theme/create/${encodeURIComponent(themeName)}`,
      });
      if (!themeRes.ok) {
        throw new Error(`create theme -> HTTP ${themeRes.status} ${themeRes.text.slice(0, 300)}`);
      }
      await assignTemplateTheme(page, templateId, themeName);

      await openTemplateEditor(page, templateName);
      await expect(page.locator('[data-testid="design-layout-theme"]')).toHaveValue(themeName);
      await openRegionCssPanel(page);
      await expect(page.locator('[data-testid="design-layout-region-css-empty"]')).toBeVisible();

      // Add a property; the live preview receives the generated rule.
      await page.locator('[data-testid="design-layout-region-css-prop-add"]').click();
      await page
        .locator('[data-testid="design-layout-region-css-prop-name-0"]')
        .fill("background-color");
      await page
        .locator('[data-testid="design-layout-region-css-prop-value-0"]')
        .fill(propertyValue);
      await expect(page.locator('[data-testid="design-layout-region-css-dirty"]')).toBeVisible();
      const previewFrame = page.locator('[data-testid="design-layout-style-preview-iframe"]');
      await expect
        .poll(async () => (await previewFrame.getAttribute("srcdoc")) || "", {
          timeout: 10_000,
        })
        .toContain(`background-color: ${propertyValue};`);
      expect((await previewFrame.getAttribute("srcdoc")) || "").toMatch(
        /#[\w.-]+\.perc-region/,
      );
      // The generated selector matches the preview DOM: the outer region's
      // computed background actually changes inside the preview iframe.
      await expect
        .poll(
          async () =>
            page.evaluate(() => {
              const frame = document.querySelector(
                '[data-testid="design-layout-style-preview-iframe"]',
              );
              const doc = frame && frame.contentDocument;
              const el =
                doc && doc.querySelector(".perc-preview-region.perc-region");
              return el ? getComputedStyle(el).backgroundColor : "";
            }),
          { timeout: 15_000 },
        )
        .toBe(computedBackground);

      // Script-bearing values are blocked in the live preview and in save.
      await page
        .locator('[data-testid="design-layout-region-css-prop-value-0"]')
        .fill("url(javascript:alert(1))");
      await expect(
        page.locator('[data-testid="design-layout-region-css-preview-blocked"]'),
      ).toBeVisible({ timeout: 10_000 });
      expect((await previewFrame.getAttribute("srcdoc")) || "").not.toContain("javascript:");
      await page.locator('[data-testid="design-layout-region-css-save"]').click();
      await expect(page.locator('[data-testid="design-layout-region-css-error"]')).toBeVisible();
      await page
        .locator('[data-testid="design-layout-region-css-prop-value-0"]')
        .fill(propertyValue);
      await expect(
        page.locator('[data-testid="design-layout-region-css-preview-blocked"]'),
      ).toHaveCount(0);

      // Save into the cache.
      await page.locator('[data-testid="design-layout-region-css-save"]').click();
      await expect(page.locator('[data-testid="design-layout-region-css-notice"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="design-layout-region-css-error"]')).toHaveCount(0);

      // C5 live proof capture.
      await proofScreenshot(page, "live-proof-9801-region-css.png");

      // Merge the cache into the theme, then clear the cache and reload from
      // the persisted theme CSS: the rule survives.
      await page.locator('[data-testid="design-layout-region-css-merge"]').click();
      await expect(page.locator('[data-testid="design-layout-region-css-notice"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="design-layout-region-css-error"]')).toHaveCount(0);
      await page.locator('[data-testid="design-layout-region-css-clear-cache"]').click();
      await expect(page.locator('[data-testid="design-layout-region-css-notice"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="design-layout-region-css-prop-value-0"]')).toHaveValue(
        propertyValue,
        { timeout: 20_000 },
      );

      // Reopen the editor from the library: the merged rule loads again.
      await page.locator('[data-testid="design-layout-region-css-close"]').click();
      await page.locator('[data-testid="design-layout-back"]').click();
      await expect(page.locator('[data-testid="design-layout-table"]')).toBeVisible({
        timeout: 20_000,
      });
      await openTemplateEditor(page, templateName);
      await openRegionCssPanel(page);
      await expect(page.locator('[data-testid="design-layout-region-css-prop-value-0"]')).toHaveValue(
        propertyValue,
        { timeout: 20_000 },
      );

      // Dirty guard on close: unsaved edit prompts and cancel keeps the panel.
      await page
        .locator('[data-testid="design-layout-region-css-prop-value-0"]')
        .fill("rgb(1, 2, 3)");
      await page.locator('[data-testid="design-layout-region-css-close"]').click();
      await expect(
        page.locator('[data-testid="design-layout-region-css-discard-guard"]'),
      ).toBeVisible();
      await page.locator('[data-testid="design-layout-region-css-discard-cancel"]').click();
      await expect(page.locator('[data-testid="design-layout-region-css-panel"]')).toBeVisible();

      // Reset the rule, merge the deletion, clear cache, and confirm it is gone.
      await page.locator('[data-testid="design-layout-region-css-reset"]').click();
      await expect(
        page.locator('[data-testid="design-layout-region-css-discard-guard"]'),
      ).toBeVisible();
      await page.locator('[data-testid="design-layout-region-css-discard"]').first().click();
      await expect(page.locator('[data-testid="design-layout-region-css-empty"]')).toBeVisible({
        timeout: 20_000,
      });
      await page.locator('[data-testid="design-layout-region-css-merge"]').click();
      await expect(page.locator('[data-testid="design-layout-region-css-notice"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="design-layout-region-css-error"]')).toHaveCount(0);
      await page.locator('[data-testid="design-layout-region-css-clear-cache"]').click();
      await expect(page.locator('[data-testid="design-layout-region-css-empty"]')).toBeVisible({
        timeout: 20_000,
      });
    } finally {
      if (templateId) {
        await apiRequest(page, {
          method: "DELETE",
          path: `/pagemanagement/template/${encodeURIComponent(templateId)}`,
        })
          // mkd-code-review[patterns.hard_gate]: adjudicated intentional tests.empty-catch (issue #9801) — best-effort fixture cleanup; a leftover unique QA fixture is harmless and cleanup failure must not mask the assertion result.
          .catch(() => {});
      }
      await apiRequest(page, {
        method: "DELETE",
        path: `/pagemanagement/theme/delete/${encodeURIComponent(themeName)}`,
      })
        // mkd-code-review[patterns.hard_gate]: adjudicated intentional tests.empty-catch (issue #9801) — best-effort fixture cleanup; a leftover unique QA theme is harmless and cleanup failure must not mask the assertion result.
        .catch(() => {});
    }

    expect(filterConsoleNoise(consoleErrors)).toEqual([]);
  });
});
