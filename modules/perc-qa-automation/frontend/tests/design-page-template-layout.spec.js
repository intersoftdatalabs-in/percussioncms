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

const fs = require("fs");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { filterConsoleNoise } = require("./helpers/design-spa-surface");
const { trackNativeDialogs } = require("./helpers/native-dialogs");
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
  return key ? payload[key] : [];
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

function findSourceTemplate(rows) {
  const summaries = rows.filter((row) => row && row.id);
  const isBase = (row) => String(row.name || "").startsWith("perc.base.");
  return (
    summaries.find((row) => row.name === "perc.base.Box") ||
    summaries.find(isBase) ||
    summaries[0] ||
    null
  );
}

function parseCreatedTemplateId(text, templateName) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return "";
  }
  const rows = extractRows(parsed, ["TemplateSummary", "TemplateSummaryList"]);
  const created =
    rows.find((row) => row && row.name === templateName) ||
    rows.find((row) => row && row.id);
  return created && created.id ? String(created.id) : "";
}

async function createWritableLayoutTemplate(page, name) {
  const summariesRes = await apiRequest(page, {
    path: "/pagemanagement/template/summary/all",
  });
  ensureOk(summariesRes, "list page templates");
  const templateRows = extractRows(
    parseJsonText(summariesRes.text, "template list"),
    ["TemplateSummary", "TemplateSummaryList"],
  );
  const source = findSourceTemplate(templateRows);
  if (!source) {
    return { skip: "No CM1 page templates in catalog" };
  }

  const sitesRes = await apiRequest(page, { path: "/sitemanage/site" });
  ensureOk(sitesRes, "list sites");
  const siteRows = extractRows(parseJsonText(sitesRes.text, "site list"), [
    "SiteSummary",
  ]);
  const siteId = siteRows.find((site) => site && site.id)?.id;
  if (!siteId) {
    return { skip: "No site available to create a writable page template fixture" };
  }

  const createRes = await apiRequest(page, {
    method: "POST",
    path: "/sitemanage/sitetemplates/",
    contentType: "application/json",
    body: {
      SiteTemplates: {
        createTemplates: [
          {
            name,
            sourceTemplateId: source.id,
            siteIds: [siteId],
          },
        ],
      },
    },
  });
  ensureOk(createRes, "create site template");
  const templateId = parseCreatedTemplateId(createRes.text, name);
  if (!templateId) {
    throw new Error(
      `create site template did not return a template id: ${createRes.text.slice(0, 300)}`,
    );
  }
  return { templateId, sourceId: source.id, siteId };
}

async function deleteTemplate(page, templateId) {
  try {
    await apiRequest(page, {
      method: "DELETE",
      path: `/pagemanagement/template/${encodeURIComponent(templateId)}`,
    });
  } catch {
    // best-effort cleanup; the unique QA template name avoids collisions
  }
}

async function openCreatedTemplateEditor(page, templateName) {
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
    return { skip: true, reason: "No CM1 page templates installed on this QA cell" };
  }
  const fixture = await createWritableLayoutTemplate(page, templateName);
  if (fixture.skip) {
    return { skip: true, reason: fixture.skip };
  }
  await page.goto(designPageTemplatesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
    timeout: 20_000,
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
  return { templateId: fixture.templateId };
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

  test("syncs visual canvas with tree, undoes/redoes, and guards dirty Back (#8963, #9126) @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    const nativeDialogs = trackNativeDialogs(page);

    const marker = String(Date.now());
    const templateName = `qa.canvas.${marker}`;
    let templateId = null;
    try {
      const opened = await openCreatedTemplateEditor(page, templateName);
      if (opened.skip) {
        test.skip(true, opened.reason || "No CM1 page templates on this QA cell");
        return;
      }
      templateId = opened.templateId;

      // Visual canvas is rendered alongside the region tree.
      await expect(page.locator('[data-testid="design-layout-canvas"]')).toBeVisible({
        timeout: 15_000,
      });

      // Canvas -> tree: selecting a canvas region highlights its tree card.
      await page.locator('[data-testid="design-layout-canvas-region-select-0"]').click();
      await expect(page.locator('[data-testid="design-layout-region-0"]')).toHaveAttribute(
        "data-selected",
        "true",
      );
      await expect(
        page.locator('[data-testid="design-layout-canvas-region-0"]'),
      ).toHaveAttribute("data-selected", "true");

      // Tree -> canvas: hovering a tree region highlights its canvas box.
      await page.locator('[data-testid="design-layout-region-0"]').hover();
      await expect(
        page.locator('[data-testid="design-layout-canvas-region-0"]'),
      ).toHaveAttribute("data-hovered", "true");

      // Undo/redo restore prior layout states (theme change round-trip).
      // Include the "None" ("") option: a QA cell with a single installed
      // theme still offers a distinct selectable theme value.
      const themeSelect = page.locator('[data-testid="design-layout-theme"]');
      const themeOptions = await themeSelect
        .locator("option")
        .evaluateAll((opts) => opts.map((o) => o.value));
      const currentTheme = await themeSelect.inputValue();
      const altTheme = themeOptions.find((value) => value !== currentTheme);
      if (altTheme === undefined) {
        test.skip(true, "QA cell offers only one layout theme; cannot exercise undo");
        return;
      }
      await themeSelect.selectOption(altTheme);
      await expect(page.locator('[data-testid="design-layout-dirty"]')).toBeVisible();
      await expect(page.locator('[data-testid="design-layout-undo"]')).toBeEnabled();
      await page.locator('[data-testid="design-layout-undo"]').click();
      await expect(themeSelect).toHaveValue(currentTheme);
      await page.locator('[data-testid="design-layout-redo"]').click();
      await expect(themeSelect).toHaveValue(altTheme);

      // Dirty-state guard: the in-app confirm replaces the native browser
      // confirm; Cancel keeps the editor, edits, and dirty state in place.
      await page.locator('[data-testid="design-layout-back"]').click();
      const confirmDialog = page.locator(
        '[data-testid="design-layout-confirm"]',
      );
      await expect(confirmDialog).toBeVisible({ timeout: 10_000 });
      await expect(confirmDialog).toHaveAttribute("role", "dialog");
      await expect(
        page.locator('[data-testid="design-layout-confirm-body"]'),
      ).toContainText("You have unsaved layout changes. Leave without saving?");
      await expect(
        page.locator('[data-testid="design-layout-confirm-cancel"]'),
      ).toBeFocused();
      await proofScreenshot(page, "issue-9126-layout-dirty-confirm.png");
      await page.locator('[data-testid="design-layout-confirm-cancel"]').click();
      await expect(confirmDialog).toHaveCount(0);
      await expect(page.locator('[data-testid="design-layout-editor"]')).toBeVisible();
      await expect(page.locator('[data-testid="design-layout-dirty"]')).toBeVisible();

      // Accepting the in-app confirm discards edits and returns to the list.
      await page.locator('[data-testid="design-layout-back"]').click();
      await expect(confirmDialog).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="design-layout-confirm-ok"]').click();
      await expect(page.locator('[data-testid="design-layout-panel"]')).toBeVisible({
        timeout: 15_000,
      });

      expect(nativeDialogs).toEqual([]);
      expect(filterConsoleNoise(consoleErrors)).toEqual([]);
    } finally {
      if (templateId) {
        await deleteTemplate(page, templateId);
      }
    }
  });
  test("previews CSS/theme/responsive viewport live, saves, and persists preview output (#8965) @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const marker = String(Date.now());
    const templateName = `qa.preview.${marker}`;
    let templateId = null;
    try {
      await page.goto(designPageTemplatesUrl(), { waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
        timeout: 20_000,
      });
      await page.locator('[data-testid="tab-design-page-templates"]').click();
      await expect(page.locator('[data-testid="design-layout-panel"]')).toBeVisible({
        timeout: 30_000,
      });
      if (await page.locator('[data-testid="design-layout-empty"]').isVisible()) {
        test.skip(true, "No CM1 page templates installed on this QA cell");
        return;
      }

      const fixture = await createWritableLayoutTemplate(page, templateName);
      if (fixture.skip) {
        test.skip(true, fixture.skip);
        return;
      }
      templateId = fixture.templateId;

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
      await expect(page.locator('[data-testid="design-layout-region-0"]')).toBeVisible({
        timeout: 20_000,
      });

      // Live style/theme preview starts on desktop with the current theme.
      // The preview renders in an isolated iframe (srcDoc) at exactly the
      // preset width; region sketch elements live in that document.
      const previewFrame = page.locator(
        '[data-testid="design-layout-style-preview-frame"]',
      );
      const previewIframeEl = page.locator(
        '[data-testid="design-layout-style-preview-iframe"]',
      );
      const previewDoc = page.frameLocator(
        '[data-testid="design-layout-style-preview-iframe"]',
      );
      await expect(previewFrame).toBeVisible({ timeout: 15_000 });
      await expect(previewFrame).toHaveAttribute("data-theme-preview", "on");
      await expect(previewFrame).toHaveAttribute("data-viewport", "desktop");
      await expect(previewFrame).toHaveAttribute("data-viewport-width", "1280");
      await expect(
        previewDoc.locator('[data-testid="design-layout-style-preview-region-0"]'),
      ).toBeVisible({ timeout: 15_000 });
      await expect.poll(async () => (await previewIframeEl.boundingBox())?.width).toBe(1280);

      // When the selected theme has a catalog cssFilePath, the panel
      // fetches that stylesheet and inlines it in the preview document.
      // Jetty serves the installed web_resources/themes tree to the
      // logged-in session (#9012), so the fetch must return CSS and the
      // preview document must apply the theme layer.
      const themeHref = await previewFrame.getAttribute("data-theme-stylesheet-href");
      expect(themeHref).toBeTruthy();
      expect(themeHref).toContain("/web_resources/themes/");
      const serving = await page.evaluate(async (href) => {
        const res = await fetch(href, { credentials: "same-origin" });
        const contentType = res.headers.get("content-type") ?? "";
        return { ok: res.ok, status: res.status, contentType };
      }, themeHref);
      const servedAsCss =
        serving.ok &&
        (serving.contentType.includes("text/css") ||
          serving.contentType.includes("text/plain"));
      expect(
        servedAsCss,
        `Theme stylesheet ${themeHref} must be served as CSS (status ${serving.status}, content-type ${serving.contentType})`,
      ).toBe(true);
      await expect.poll(async () =>
        previewDoc.locator("style[data-perc-preview-theme]").evaluateAll(
          (els) => els.map((el) => el.textContent ?? "").join("\n"),
        ),
      ).not.toBe("");

      // Live Proof (#9012): pass-run capture of the served theme stylesheet
      // applied inside the preview iframe; committed copy lives under
      // docs/ai-generated/proofs/issue-9012-theme-preview.png.
      await page
        .locator('[data-testid="design-layout-style-preview"]')
        .screenshot({ path: "test-results/live-proof-9012-theme-preview.png" });

      // Theme preview toggle removes/restores the theme from the frame.
      const themeToggle = page.locator(
        '[data-testid="design-layout-style-preview-theme-toggle"]',
      );
      await themeToggle.uncheck();
      await expect(previewFrame).toHaveAttribute("data-theme-preview", "off");
      await expect(previewFrame).toHaveAttribute("data-theme", "");
      await expect(previewFrame).toHaveAttribute("data-theme-stylesheet-href", "");
      await expect(previewDoc.locator("style[data-perc-preview-theme]")).toHaveCount(0);
      await themeToggle.check();
      await expect(previewFrame).toHaveAttribute("data-theme-preview", "on");

      // Responsive viewport switcher: desktop -> tablet -> mobile -> custom.
      await page
        .locator('[data-testid="design-layout-style-preview-viewport-tablet"]')
        .click();
      await expect(previewFrame).toHaveAttribute("data-viewport", "tablet");
      await expect(previewFrame).toHaveAttribute("data-viewport-width", "768");
      await page
        .locator('[data-testid="design-layout-style-preview-viewport-mobile"]')
        .click();
      await expect(previewFrame).toHaveAttribute("data-viewport", "mobile");
      await expect(previewFrame).toHaveAttribute("data-viewport-width", "375");
      // The iframe itself is 375px wide, so @media rules inside the
      // preview evaluate against the mobile width, not the window.
      await expect.poll(async () => (await previewIframeEl.boundingBox())?.width).toBe(375);
      await page
        .locator('[data-testid="design-layout-style-preview-viewport-custom"]')
        .click();
      await page
        .locator('[data-testid="design-layout-style-preview-viewport-custom-width"]')
        .fill("900");
      await expect(previewFrame).toHaveAttribute("data-viewport-width", "900");
      await page
        .locator('[data-testid="design-layout-style-preview-viewport-desktop"]')
        .click();
      await expect(previewFrame).toHaveAttribute("data-viewport-width", "1280");

      // Theme + CSS override edits apply to the live preview immediately.
      const themeSelect = page.locator('[data-testid="design-layout-theme"]');
      const themeOptions = await themeSelect
        .locator("option")
        .evaluateAll((opts) => opts.map((o) => o.value));
      const currentTheme = await themeSelect.inputValue();
      // Prefer a real catalog theme (the first option is usually the
      // empty "None" entry) so the saved template carries a theme whose
      // stylesheet the metadata preview can assert on below (#9662).
      const selectedTheme =
        themeOptions.find((value) => value !== "" && value !== currentTheme) ??
        themeOptions.find((value) => value !== "") ??
        themeOptions.find((value) => value !== currentTheme) ??
        currentTheme;
      await themeSelect.selectOption(selectedTheme);
      await expect(previewFrame).toHaveAttribute("data-theme", selectedTheme);

      const regionClassMarker = `qa8965-region-${marker}`;
      await page
        .locator('[data-testid="design-layout-region-cssclass-0"]')
        .fill(regionClassMarker);
      await expect(
        previewDoc.locator('[data-testid="design-layout-style-preview-region-0"]'),
      ).toHaveClass(new RegExp(regionClassMarker));

      // Isolation: a global rule in the override must not touch editor
      // chrome (Save/Back stay visible) — it applies only in the iframe.
      await page
        .locator('[data-testid="design-layout-css-override"]')
        .fill("button{display:none}");
      await expect
        .poll(async () => (await previewIframeEl.getAttribute("srcdoc")) ?? "")
        .toContain("button{display:none}");
      await expect(page.locator('[data-testid="design-layout-save"]')).toBeVisible();
      await expect(page.locator('[data-testid="design-layout-back"]')).toBeVisible();

      // Precedence + real media-query switching: the class rule beats
      // the sketch chrome, and only applies at the mobile width.
      const cssMarker = `.qa8965-${marker} { color: #123456; }\n@media (max-width: 600px) { .${regionClassMarker} { padding: 32px; } }`;
      await page.locator('[data-testid="design-layout-css-override"]').fill(cssMarker);
      await expect
        .poll(async () => (await previewIframeEl.getAttribute("srcdoc")) ?? "")
        .toContain(cssMarker);
      const previewRegionPaddingTop = async () =>
        previewDoc
          .locator('[data-testid="design-layout-style-preview-region-0"]')
          .evaluate((el) => getComputedStyle(el).paddingTop);
      // Desktop iframe (1280px): media query does not match.
      await expect.poll(previewRegionPaddingTop).toBe("8px");
      await page
        .locator('[data-testid="design-layout-style-preview-viewport-mobile"]')
        .click();
      await expect(previewFrame).toHaveAttribute("data-viewport-width", "375");
      // Mobile iframe (375px): media query matches and the author rule
      // wins over the zero-specificity sketch padding.
      await expect.poll(previewRegionPaddingTop).toBe("32px");
      await page
        .locator('[data-testid="design-layout-style-preview-viewport-desktop"]')
        .click();
      await expect.poll(previewRegionPaddingTop).toBe("8px");

      // Create/edit region and drop a widget (add) so the saved layout and
      // the preview sketch both carry the new region.
      const regionCountBefore = await page
        .locator('[data-testid^="design-layout-region-id-"]')
        .count();
      await page.locator('[data-testid="design-layout-region-add-0"]').click();
      await expect
        .poll(() => page.locator('[data-testid^="design-layout-region-id-"]').count(), {
          timeout: 10_000,
        })
        .toBeGreaterThan(regionCountBefore);
      const newRegionIndex =
        (await page.locator('[data-testid^="design-layout-region-id-"]').count()) - 1;
      const widgetSelect = page.locator(
        `[data-testid="design-layout-add-widget-select-${newRegionIndex}"]`,
      );
      const widgetOptions = await widgetSelect
        .locator("option")
        .evaluateAll((opts) => opts.map((o) => o.value).filter((v) => v));
      if (widgetOptions.length === 0) {
        throw new Error("Widget catalog returned no widget definitions on this QA cell");
      }
      await widgetSelect.selectOption(widgetOptions[0]);
      await page.locator(`[data-testid="design-layout-add-widget-${newRegionIndex}"]`).click();
      await expect(
        page.locator(`[data-testid="design-layout-widget-${newRegionIndex}-0"]`),
      ).toBeVisible({ timeout: 10_000 });
      const widgetName = `QA Preview Widget ${marker}`;
      await page
        .locator(`[data-testid="design-layout-widget-name-${newRegionIndex}-0"]`)
        .fill(widgetName);
      await expect(
        previewDoc.locator(
          `[data-testid="design-layout-style-preview-region-${newRegionIndex}"]`,
        ),
      ).toBeVisible();

      if (process.env.QA_SCREENSHOT_PATH) {
        await previewIframeEl.scrollIntoViewIfNeeded();
        await page.screenshot({ path: process.env.QA_SCREENSHOT_PATH, fullPage: true });
      }

      await page.locator('[data-testid="design-layout-save"]').click();
      await expect(page.locator('[data-testid="design-layout-notice"]')).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.locator('[data-testid="design-layout-error"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="design-layout-validation"]')).toHaveCount(0);

      // Reload and reopen: saved theme/CSS/region/widget persist and the
      // preview reproduces the saved CSS at the default desktop viewport.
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
      await expect(page.locator('[data-testid="design-layout-theme"]')).toHaveValue(
        selectedTheme,
      );
      await expect(page.locator('[data-testid="design-layout-css-override"]')).toHaveValue(
        cssMarker,
      );
      await expect(
        page.locator('[data-testid="design-layout-region-cssclass-0"]'),
      ).toHaveValue(regionClassMarker);
      const reloadedFrame = page.locator(
        '[data-testid="design-layout-style-preview-frame"]',
      );
      await expect(reloadedFrame).toHaveAttribute("data-viewport", "desktop");
      await expect(reloadedFrame).toHaveAttribute("data-theme", selectedTheme);
      // Saved CSS is reproduced in the isolated preview document.
      await expect
        .poll(async () =>
          (await page
            .locator('[data-testid="design-layout-style-preview-iframe"]')
            .getAttribute("srcdoc")) ?? "",
        )
        .toContain(cssMarker);
      const reloadedWidgetValues = await page
        .locator('[data-testid^="design-layout-widget-name-"]')
        .evaluateAll((els) => els.map((el) => el.value));
      expect(reloadedWidgetValues).toContain(widgetName);

      // HTML metadata panel reuses the same preview (T009 integration):
      // viewport switching works there without touching layout fields.
      await page.locator('[data-testid="design-layout-back"]').click();
      await expect(page.locator('[data-testid="design-layout-panel"]')).toBeVisible({
        timeout: 20_000,
      });
      const listRowAgain = page
        .locator('tr[data-testid^="design-layout-row-"]')
        .filter({ hasText: templateName });
      await expect(listRowAgain).toHaveCount(1, { timeout: 20_000 });
      await listRowAgain.locator('[data-testid^="design-layout-metadata-"]').click();
      await expect(
        page.locator('[data-testid="design-layout-metadata-panel"]'),
      ).toBeVisible({ timeout: 20_000 });
      const metadataFrame = page.locator(
        '[data-testid="design-layout-metadata-style-preview-frame"]',
      );
      await expect(metadataFrame).toBeVisible({ timeout: 15_000 });
      await page
        .locator(
          '[data-testid="design-layout-metadata-style-preview-viewport-mobile"]',
        )
        .click();
      await expect(metadataFrame).toHaveAttribute("data-viewport", "mobile");
      await expect(metadataFrame).toHaveAttribute("data-viewport-width", "375");

      // #9662: the metadata preview sketches the template's actual theme,
      // theme stylesheet, and layout regions (not just the protected
      // region), and Save is gated on the dirty state with a discard
      // confirmation on Back.
      await expect(metadataFrame).toHaveAttribute("data-theme", selectedTheme);
      if (selectedTheme) {
        await expect
          .poll(
            async () =>
              (await metadataFrame.getAttribute(
                "data-theme-stylesheet-href",
              )) ?? "",
            {
              timeout: 15_000,
              message: "metadata preview loads the selected theme stylesheet",
            },
          )
          .toContain(".css");
      } else {
        await expect(metadataFrame).toHaveAttribute(
          "data-theme-stylesheet-href",
          "",
        );
      }
      // The real layout regions are sketched, not only the protected region.
      await expect
        .poll(
          async () =>
            (await page
              .locator(
                '[data-testid="design-layout-metadata-style-preview-iframe"]',
              )
              .getAttribute("srcdoc")) ?? "",
          { timeout: 15_000 },
        )
        .toContain('data-region-id="');
      const metadataSave = page.locator(
        '[data-testid="design-layout-metadata-save"]',
      );
      await expect(metadataSave).toBeDisabled();
      await expect(
        page.locator('[data-testid="design-layout-metadata-dirty"]'),
      ).toHaveCount(0);
      await page
        .locator('[data-testid="design-layout-metadata-head"]')
        .fill(`<meta name="qa-9662" content="${marker}">`);
      await expect(metadataSave).toBeEnabled();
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
        page.locator('[data-testid="design-layout-metadata-confirm"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="design-layout-metadata-panel"]'),
      ).toBeVisible();
      await metadataSave.click();
      await expect(
        page.locator('[data-testid="design-layout-metadata-notice"]'),
      ).toBeVisible({ timeout: 20_000 });
      await expect(metadataSave).toBeDisabled();
      await expect(
        page.locator('[data-testid="design-layout-metadata-dirty"]'),
      ).toHaveCount(0);
      await page.screenshot({
        path: "test-results/live-proof-9662-template-metadata.png",
        fullPage: true,
      });

      expect(filterConsoleNoise(consoleErrors)).toEqual([]);
    } finally {
      if (templateId) {
        await deleteTemplate(page, templateId);
      }
    }
  });

  test("searchable palette, keyboard region split, and widget properties drawer (#8964) @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const marker = String(Date.now());
    const templateName = `qa.layout.dnd.${marker}`;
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
        test.skip(true, "No CM1 page templates installed on this QA cell");
        return;
      }

      const fixture = await createWritableLayoutTemplate(page, templateName);
      if (fixture.skip) {
        test.skip(true, fixture.skip);
        return;
      }
      templateId = fixture.templateId;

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
      await expect(page.locator('[data-testid="design-layout-palette"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="design-layout-canvas"]')).toBeVisible({
        timeout: 20_000,
      });
      // Erlang-fix r5 (#8964): on open nothing is selected, so no canvas
      // widget may render selected/pressed. (The empty-id-widget case is
      // covered directly by LayoutCanvas.test.tsx; live fixture widgets
      // carry server ids.)
      await expect(
        page.locator(
          '[data-testid^="design-layout-canvas-widget-"][data-selected="true"]',
        ),
      ).toHaveCount(0);
      await expect(
        page.locator(
          '[data-testid^="design-layout-canvas-widget-"][aria-pressed="true"]',
        ),
      ).toHaveCount(0);

      // Searchable palette: filter narrows the list, then add to selected region.
      const firstPaletteItem = page.locator(
        '[data-testid="design-layout-palette-item-0"]',
      );
      await expect(firstPaletteItem).toBeVisible({ timeout: 10_000 });
      const firstLabel = (await firstPaletteItem.innerText()).trim();
      const paletteSearch = page.locator(
        '[data-testid="design-layout-palette-search"]',
      );
      await paletteSearch.fill(firstLabel.slice(0, 4));
      await expect(
        page.locator('[data-testid="design-layout-palette-item-0"]'),
      ).toBeVisible();
      await paletteSearch.fill("");
      await firstPaletteItem.click();
      const addToRegion = page.locator('[data-testid="design-layout-palette-add"]');
      await expect(addToRegion).toBeEnabled({ timeout: 10_000 });
      const canvasWidgetsBefore = await page
        .locator('[data-testid^="design-layout-canvas-widget-"]')
        .count();
      await addToRegion.click();
      await expect
        .poll(
          () =>
            page.locator('[data-testid^="design-layout-canvas-widget-"]').count(),
          { timeout: 10_000 },
        )
        .toBeGreaterThan(canvasWidgetsBefore);

      // Native HTML5 drag: drag a palette item onto the first canvas
      // region's inside drop zone. This exercises the real browser
      // dragstart/dragover/drop negotiation (copy source must not be
      // rejected by a forced move dropEffect).
      const canvasWidgetsBeforeDrag = await page
        .locator('[data-testid^="design-layout-canvas-widget-"]')
        .count();
      await page
        .locator('[data-testid="design-layout-palette-item-0"]')
        .dragTo(page.locator('[data-testid="design-layout-canvas-drop-0-inside"]'));
      await expect
        .poll(
          () =>
            page.locator('[data-testid^="design-layout-canvas-widget-"]').count(),
          { timeout: 10_000 },
        )
        .toBeGreaterThan(canvasWidgetsBeforeDrag);

      // Tree widget selection wins over the containing region: clicking a
      // tree widget-select highlights the widget card itself.
      await page.locator('[data-testid^="design-layout-widget-select-"]').first().click();
      await expect
        .poll(
          () =>
            page
              .locator('[data-testid^="design-layout-widget-"][data-selected="true"]')
              .count(),
          { timeout: 10_000 },
        )
        .toBeGreaterThan(0);

      // Accessible keyboard equivalent: add a child region, then press "s" on
      // the focused region tree item to split it.
      const regionCountBefore = await page
        .locator('[data-testid^="design-layout-region-id-"]')
        .count();
      await page.locator('[data-testid="design-layout-region-add-0"]').click();
      await expect
        .poll(
          () =>
            page.locator('[data-testid^="design-layout-region-id-"]').count(),
          { timeout: 10_000 },
        )
        .toBe(regionCountBefore + 1);
      const addedRegionIndex = regionCountBefore;
      const addedRegionId = (
        await page
          .locator(`[data-testid="design-layout-region-id-${addedRegionIndex}"]`)
          .innerText()
      ).trim();
      await page.locator(`[data-testid="design-layout-region-${addedRegionIndex}"]`).focus();
      await page.keyboard.press("s");
      await expect
        .poll(
          () =>
            page.locator('[data-testid^="design-layout-region-id-"]').count(),
          { timeout: 10_000 },
        )
        .toBe(regionCountBefore + 2);
      // Focus follows the split region after the commit (not lost to body).
      await expect
        .poll(
          () =>
            page.evaluate(
              () => document.activeElement?.dataset?.regionId || "",
            ),
          { timeout: 10_000 },
        )
        .toBe(addedRegionId);

      // A boundary no-op (Alt+ArrowUp on the outer region) must not queue a
      // focus restore that fires on the next unrelated layout commit.
      await page.locator('[data-testid="design-layout-region-0"]').focus();
      await page.keyboard.press("Alt+ArrowUp");
      const firstWidgetName = page
        .locator('[data-testid^="design-layout-widget-name-"]')
        .first();
      await firstWidgetName.focus();
      await firstWidgetName.fill(`QA Focus ${marker}`);
      await expect(firstWidgetName).toHaveValue(`QA Focus ${marker}`);
      expect(
        await page.evaluate(() => document.activeElement?.dataset?.regionId || ""),
      ).toBe("");

      // Tree->canvas hover is visible on the canvas box (dashed outline on
      // a hovered-but-unselected region), not only a data attribute.
      const hoverIndex = await page.evaluate(() => {
        const regions = [
          ...document.querySelectorAll('[data-testid^="design-layout-canvas-region-"]'),
        ].filter((el) => /^design-layout-canvas-region-\d+$/.test(el.getAttribute("data-testid") || ""));
        const target = regions.find((el) => !el.hasAttribute("data-selected"));
        if (!target) return -1;
        const match = /-(\d+)$/.exec(target.getAttribute("data-testid") || "");
        return match ? Number(match[1]) : -1;
      });
      expect(hoverIndex).toBeGreaterThanOrEqual(0);
      await page.locator(`[data-testid="design-layout-region-${hoverIndex}"]`).hover();
      await expect
        .poll(
          () =>
            page
              .locator(`[data-testid="design-layout-canvas-region-${hoverIndex}"]`)
              .evaluate((el) => el.style.outline),
          { timeout: 10_000 },
        )
        .toContain("dashed");

      // Keyboard cross-region widget move (#8964 round 3): the tree widget
      // card's destination select + "Move to region" button moves the widget
      // without any drag. The moved widget (matched by its definition label,
      // which carries its unique id) must render under the destination
      // region, and the move is announced in the role=status notice.
      const moveSelect = page
        .locator('[data-testid^="design-layout-widget-move-region-"]')
        .first();
      await expect(moveSelect).toBeVisible({ timeout: 10_000 });
      const moveTestId = await moveSelect.getAttribute("data-testid");
      const moveMatch = /design-layout-widget-move-region-(\d+)-(\d+)$/.exec(
        moveTestId || "",
      );
      expect(moveMatch).toBeTruthy();
      const srcRegionIndex = moveMatch[1];
      const srcWidgetIndex = moveMatch[2];
      const destOptions = await moveSelect
        .locator("option")
        .evaluateAll((opts) => opts.map((o) => o.value).filter((v) => v));
      expect(destOptions.length).toBeGreaterThan(0);
      const destRegionId = destOptions.includes(addedRegionId)
        ? addedRegionId
        : destOptions[0];
      const movedLabel = (
        await page
          .locator(
            `[data-testid="design-layout-widget-def-label-${srcRegionIndex}-${srcWidgetIndex}"]`,
          )
          .innerText()
      ).trim();
      await moveSelect.selectOption(destRegionId);
      await page
        .locator(
          `[data-testid="design-layout-widget-move-to-region-${srcRegionIndex}-${srcWidgetIndex}"]`,
        )
        .click();
      await expect(page.locator('[data-testid="design-layout-notice"]')).toContainText(
        destRegionId,
        { timeout: 10_000 },
      );
      const movedRegionText = await page.evaluate(
        ({ label, destId }) => {
          const labels = [
            ...document.querySelectorAll(
              '[data-testid^="design-layout-widget-def-label-"]',
            ),
          ];
          const hit = labels.find(
            (el) => (el.textContent || "").trim() === label,
          );
          if (!hit) return "";
          const m = /-(\d+)-\d+$/.exec(hit.getAttribute("data-testid") || "");
          const regionIndex = m ? m[1] : "";
          return (
            document.querySelector(
              `[data-testid="design-layout-region-id-${regionIndex}"]`,
            )?.textContent || ""
          ).trim();
        },
        { label: movedLabel, destId: destRegionId },
      );
      expect(movedRegionText).toBe(destRegionId);

      // Clicking a widget on the canvas opens the contextual properties drawer.
      const canvasWidget = page
        .locator('[data-testid^="design-layout-canvas-widget-"]')
        .first();
      await canvasWidget.click();
      const drawer = page.locator('[data-testid="design-layout-drawer"]');
      await expect(drawer).toBeVisible({ timeout: 10_000 });
      const drawerName = `QA Drawer ${marker}`;
      await page.locator('[data-testid="design-layout-drawer-name"]').fill(drawerName);
      await expect(
        page.locator('[data-testid="design-layout-drawer-error"]'),
      ).toHaveCount(0);
      await page.locator('[data-testid="design-layout-drawer-close"]').click();
      await expect(drawer).toHaveCount(0);
      const treeNames = await page
        .locator('[data-testid^="design-layout-widget-name-"]')
        .evaluateAll((els) => els.map((el) => el.value));
      expect(treeNames).toContain(drawerName);

      // Live Proof (#8964): pass-run capture of the visual canvas (region
      // boxes + widget chips); committed copy under docs/ai-generated/proofs/.
      await page
        .locator('[data-testid="design-layout-canvas"]')
        .screenshot({ path: "test-results/live-proof-8964-layout-editor.png" });

      expect(filterConsoleNoise(consoleErrors)).toEqual([]);
    } finally {
      if (templateId) {
        await deleteTemplate(page, templateId);
      }
    }
  });

  test("resizes region column spans via select, slider keys, drag, undo, and save (#9245) @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const marker = String(Date.now());
    const templateName = `qa.span.${marker}`;
    let templateId = null;
    try {
      const opened = await openCreatedTemplateEditor(page, templateName);
      if (opened.skip) {
        test.skip(true, opened.reason || "No CM1 page templates on this QA cell");
        return;
      }
      templateId = opened.templateId;

      const spanSelect = page.locator('[data-testid="design-layout-region-span-0"]');
      const slider = page.locator('[data-testid="design-layout-canvas-resize-0"]');
      await expect(spanSelect).toBeVisible({ timeout: 15_000 });
      await expect(slider).toBeVisible({ timeout: 15_000 });

      // Tree select: the outer region starts at some span in 1..12 (or the
      // token-less full-width ""), and choosing 4 updates the canvas slider.
      await spanSelect.selectOption("4");
      await expect(spanSelect).toHaveValue("4");
      await expect(slider).toHaveAttribute("aria-valuenow", "4");
      await expect(
        page.locator('[data-testid="design-layout-canvas-resize-value-0"]'),
      ).toContainText("4/12");

      // Canvas slider keyboard: ArrowRight grows one column.
      await slider.focus();
      await page.keyboard.press("ArrowRight");
      await expect(spanSelect).toHaveValue("5");
      await expect(slider).toHaveAttribute("aria-valuenow", "5");

      // Canvas drag: a long leftward drag clamps at the 1-column minimum.
      const box = await slider.boundingBox();
      expect(box).toBeTruthy();
      const startX = box.x + box.width / 2;
      const startY = box.y + box.height / 2;
      await page.mouse.move(startX, startY);
      await page.mouse.down();
      await page.mouse.move(startX - 2000, startY, { steps: 10 });
      await expect(slider).toHaveAttribute("aria-valuenow", "1");
      await page.mouse.up();
      await expect(spanSelect).toHaveValue("1");

      // Tree keyboard clamp: Alt+[ at span 1 stays at 1 (no invalid span).
      await page.locator('[data-testid="design-layout-region-0"]').focus();
      await page.keyboard.press("Alt+[");
      await expect(spanSelect).toHaveValue("1");

      // Undo returns to the pre-drag span (5); redo reapplies the drag (1).
      await page.locator('[data-testid="design-layout-undo"]').click();
      await expect(spanSelect).toHaveValue("5");
      await page.locator('[data-testid="design-layout-redo"]').click();
      await expect(spanSelect).toHaveValue("1");

      // Full width (no span) removes the token; the slider reports 12.
      await spanSelect.selectOption("");
      await expect(spanSelect).toHaveValue("");
      await expect(slider).toHaveAttribute("aria-valuenow", "12");

      // Full width is enforced in saved markup (#9290): no span token, but
      // an inline width:100% keeps the region full width even when it
      // floats in a horizontal split (no shrink-to-fit). Save, read the
      // template XML back from the server, then reopen token-less.
      await page.locator('[data-testid="design-layout-save"]').click();
      await expect(page.locator('[data-testid="design-layout-notice"]')).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.locator('[data-testid="design-layout-error"]')).toHaveCount(0);
      const fullWidthRes = await apiRequest(page, {
        path: `/pagemanagement/template/${templateId}`,
      });
      ensureOk(fullWidthRes, "load template after full-width save");
      // The template endpoint answers JSON with escaped quotes (or XML
      // entities on other paths); normalize both before matching markup.
      const decodedXml = fullWidthRes.text
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, "&")
        .replace(/\\"/g, '"');
      expect(decodedXml).toMatch(/<div[^>]*style="[^"]*width:\s*100%/);
      await page.goto(designPageTemplatesUrl(), { waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
        timeout: 20_000,
      });
      const fullWidthRow = page
        .locator('tr[data-testid^="design-layout-row-"]')
        .filter({ hasText: templateName });
      await expect(fullWidthRow).toHaveCount(1, { timeout: 20_000 });
      await fullWidthRow.locator('[data-testid^="design-layout-open-"]').click();
      await expect(page.locator('[data-testid="design-layout-editor"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="design-layout-region-span-0"]')).toHaveValue(
        "",
      );

      await spanSelect.selectOption("1");
      await expect(spanSelect).toHaveValue("1");

      // Live Proof (#9245): capture the canvas at the clamped 1/12 span.
      await page
        .locator('[data-testid="design-layout-canvas"]')
        .screenshot({ path: "test-results/live-proof-9245-region-resize.png" });

      // Save, reload, and reopen: the resized span persists server-side.
      await page.locator('[data-testid="design-layout-save"]').click();
      await expect(page.locator('[data-testid="design-layout-notice"]')).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.locator('[data-testid="design-layout-error"]')).toHaveCount(0);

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
      await expect(page.locator('[data-testid="design-layout-region-span-0"]')).toHaveValue(
        "1",
      );

      expect(filterConsoleNoise(consoleErrors)).toEqual([]);
    } finally {
      if (templateId) {
        await deleteTemplate(page, templateId);
      }
    }
  });

  test("exports page template XML from list and editor (#9246) @ui", async ({ page }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const marker = String(Date.now());
    const templateName = `qa.export.${marker}`;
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
        test.skip(true, "No CM1 page templates installed on this QA cell");
        return;
      }

      const fixture = await createWritableLayoutTemplate(page, templateName);
      if (fixture.skip) {
        test.skip(true, fixture.skip);
        return;
      }
      templateId = fixture.templateId;

      await page.goto(designPageTemplatesUrl(), { waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="design-layout-panel"]')).toBeVisible({
        timeout: 30_000,
      });
      const row = page
        .locator('tr[data-testid^="design-layout-row-"]')
        .filter({ hasText: templateName });
      await expect(row).toHaveCount(1, { timeout: 20_000 });

      // List-row Export XML: loads the saved template and downloads its XML.
      const listDownloadPromise = page.waitForEvent("download", { timeout: 30_000 });
      await row.locator('[data-testid^="design-layout-export-"]').click();
      const listDownload = await listDownloadPromise;
      expect(listDownload.suggestedFilename()).toBe(`${templateName}.xml`);
      const listPath = await listDownload.path();
      expect(listPath).toBeTruthy();
      const listXml = fs.readFileSync(listPath, "utf8");
      expect(listXml).toContain("<Template");
      expect(listXml).toContain(`<name>${templateName}</name>`);
      await expect(page.locator('[data-testid="design-layout-notice"]')).toContainText(
        `${templateName}.xml`,
        { timeout: 15_000 },
      );
      await expect(page.locator('[data-testid="design-layout-export-error"]')).toHaveCount(0);

      // Editor Export XML: serializes the open layout to the same download.
      await row.locator('[data-testid^="design-layout-open-"]').click();
      await expect(page.locator('[data-testid="design-layout-editor"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="design-layout-region-0"]')).toBeVisible({
        timeout: 20_000,
      });
      const editorDownloadPromise = page.waitForEvent("download", { timeout: 30_000 });
      await page.locator('[data-testid="design-layout-export"]').click();
      const editorDownload = await editorDownloadPromise;
      expect(editorDownload.suggestedFilename()).toBe(`${templateName}.xml`);
      const editorPath = await editorDownload.path();
      expect(editorPath).toBeTruthy();
      const editorXml = fs.readFileSync(editorPath, "utf8");
      expect(editorXml).toContain("<Template");
      expect(editorXml).toContain(`<name>${templateName}</name>`);
      await expect(page.locator('[data-testid="design-layout-notice"]')).toContainText(
        `${templateName}.xml`,
        { timeout: 15_000 },
      );
      await expect(page.locator('[data-testid="design-layout-error"]')).toHaveCount(0);

      // Live Proof (#9246): pass-run capture of the editor surface.
      await page
        .locator('[data-testid="design-layout-editor"]')
        .screenshot({ path: "test-results/live-proof-9246-page-template-export.png" });

      expect(filterConsoleNoise(consoleErrors)).toEqual([]);
    } finally {
      if (templateId) {
        await deleteTemplate(page, templateId);
      }
    }
  });

  test("preview iframe sender bridge selects and highlights host regions and widgets (#9322) @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const marker = String(Date.now());
    const templateName = `qa.previewbridge.${marker}`;
    let templateId = null;
    try {
      const opened = await openCreatedTemplateEditor(page, templateName);
      if (opened.skip) {
        test.skip(true, opened.reason || "No CM1 page templates on this QA cell");
        return;
      }
      templateId = opened.templateId;

      // Add a widget to the first region so the preview sketch annotates it.
      const widgetSelect = page.locator(
        '[data-testid="design-layout-add-widget-select-0"]',
      );
      await expect(widgetSelect).toBeVisible({ timeout: 15_000 });
      const widgetOptions = await widgetSelect
        .locator("option")
        .evaluateAll((opts) => opts.map((o) => o.value).filter((v) => v));
      if (widgetOptions.length === 0) {
        test.skip(true, "Widget catalog returned no widget definitions on this QA cell");
        return;
      }
      await widgetSelect.selectOption(widgetOptions[0]);
      await page.locator('[data-testid="design-layout-add-widget-0"]').click();
      await expect(
        page.locator('[data-testid="design-layout-widget-0-0"]'),
      ).toBeVisible({ timeout: 10_000 });

      // Capture origin-checked canvas protocol messages from the preview.
      await page.evaluate(() => {
        window.__percCanvasMessages = [];
        window.addEventListener("message", (event) => {
          const data = event.data;
          if (
            data &&
            data.channel === "percussion.visual-canvas" &&
            typeof data.type === "string" &&
            data.type.startsWith("canvas/")
          ) {
            window.__percCanvasMessages.push({
              type: data.type,
              direction: data.direction,
              target: data.payload && data.payload.target,
              origin: event.origin,
            });
          }
        });
      });

      const previewIframe = page.locator(
        '[data-testid="design-layout-style-preview-iframe"]',
      );
      const previewDoc = page.frameLocator(
        '[data-testid="design-layout-style-preview-iframe"]',
      );
      const previewRegion = previewDoc.locator(
        '[data-testid="design-layout-style-preview-region-0"]',
      );
      const previewWidget = previewDoc.locator(
        '[data-testid="design-layout-style-preview-region-0-widget-0"]',
      );
      await expect(previewRegion).toBeVisible({ timeout: 15_000 });
      await expect(previewWidget).toBeVisible({ timeout: 15_000 });
      const regionId = await previewRegion.getAttribute("data-region-id");
      const widgetId = await previewWidget.getAttribute("data-widget-id");
      expect(regionId).toBeTruthy();
      expect(widgetId).toBeTruthy();

      // The preview document embeds the bridge with the exact host origin.
      const hostOrigin = await page.evaluate(() => window.location.origin);
      const srcdoc = (await previewIframe.getAttribute("srcdoc")) || "";
      expect(srcdoc).toContain("<script data-perc-preview-canvas-bridge>");
      expect(srcdoc).toContain(`"targetOrigin":"${hostOrigin}"`);
      expect(srcdoc).not.toContain('"targetOrigin":"*"');

      const hasMessage = (predicate) =>
        page.evaluate(
          ({ expectedType, targetKind, expectedId, origin }) =>
            (window.__percCanvasMessages || []).some((entry) => {
              const target = entry.target || {};
              const id = targetKind === "widget" ? target.widgetId : target.regionId;
              return (
                entry.type === expectedType &&
                entry.direction === "canvas->host" &&
                entry.origin === origin &&
                entry.target &&
                target.kind === targetKind &&
                id === expectedId
              );
            }),
          {
            expectedType: predicate.messageType,
            targetKind: predicate.kind,
            expectedId: predicate.id,
            origin: hostOrigin,
          },
        );

      // Clicking a region inside the live preview selects the host region.
      await previewRegion.click({ position: { x: 5, y: 5 } });
      await expect(
        page.locator('[data-testid="design-layout-region-0"]'),
      ).toHaveAttribute("data-selected", "true");
      await expect
        .poll(() =>
          hasMessage({
            messageType: "canvas/select",
            kind: "region",
            id: regionId,
          }),
          { timeout: 10_000 },
        )
        .toBe(true);

      // Clicking the annotated widget selects the host widget row.
      await previewWidget.click();
      await expect(
        page.locator('[data-testid="design-layout-widget-0-0"]'),
      ).toHaveAttribute("data-selected", "true");
      await expect
        .poll(() =>
          hasMessage({
            messageType: "canvas/select",
            kind: "widget",
            id: widgetId,
          }),
          { timeout: 10_000 },
        )
        .toBe(true);

      // Hovering the region background highlights the host region.
      await previewRegion.hover({ position: { x: 5, y: 5 } });
      await expect(
        page.locator('[data-testid="design-layout-region-0"]'),
      ).toHaveAttribute("data-hovered", "true");
      await expect
        .poll(() =>
          hasMessage({
            messageType: "canvas/hover",
            kind: "region",
            id: regionId,
          }),
          { timeout: 10_000 },
        )
        .toBe(true);

      // Hovering the widget highlights the host widget row.
      await previewWidget.hover();
      await expect(
        page.locator('[data-testid="design-layout-widget-0-0"]'),
      ).toHaveAttribute("data-hovered", "true");
      await expect
        .poll(() =>
          hasMessage({
            messageType: "canvas/hover",
            kind: "widget",
            id: widgetId,
          }),
          { timeout: 10_000 },
        )
        .toBe(true);

      // Leave the preview: the hover highlight clears.
      await page
        .locator('[data-testid="design-layout-editor"]')
        .hover({ position: { x: 5, y: 5 } });
      await expect(
        page.locator('[data-testid="design-layout-widget-0-0"]'),
      ).not.toHaveAttribute("data-hovered", "true");

      expect(filterConsoleNoise(consoleErrors)).toEqual([]);
    } finally {
      if (templateId) {
        await deleteTemplate(page, templateId);
      }
    }
  });

  test("duplicates a widget via its keyboard-accessible button into undo history (#9370) @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const marker = String(Date.now());
    const templateName = `qa.layout.duplicate.${marker}`;
    let templateId = null;
    try {
      const opened = await openCreatedTemplateEditor(page, templateName);
      if (opened.skip) {
        test.skip(true, opened.reason || "No writable page template fixture");
        return;
      }
      templateId = opened.templateId;

      // The catalog source template carries no widgets on this cell:
      // place one from the palette first (same flow as #8964).
      await page.locator('[data-testid="design-layout-palette-item-0"]').click();
      const addToRegion = page.locator('[data-testid="design-layout-palette-add"]');
      await expect(addToRegion).toBeEnabled({ timeout: 10_000 });
      await addToRegion.click();
      await expect
        .poll(
          () =>
            page
              .locator('[data-testid^="design-layout-widget-def-label-"]')
              .count(),
          { timeout: 10_000 },
        )
        .toBeGreaterThan(0);

      const duplicateButton = page
        .locator('[data-testid^="design-layout-widget-duplicate-"]')
        .first();
      await expect(duplicateButton).toBeVisible({ timeout: 15_000 });
      const match = /design-layout-widget-duplicate-(\d+)-(\d+)$/.exec(
        (await duplicateButton.getAttribute("data-testid")) || "",
      );
      expect(match).toBeTruthy();
      const [, regionIndex, widgetIndex] = match;

      const labelTexts = () =>
        page
          .locator('[data-testid^="design-layout-widget-def-label-"]')
          .evaluateAll((els) => els.map((el) => (el.textContent || "").trim()));
      const before = await labelTexts();
      expect(before.length).toBeGreaterThan(0);
      const sourceLabel =
        await page
          .locator(
            `[data-testid="design-layout-widget-def-label-${regionIndex}-${widgetIndex}"]`,
          )
          .innerText();
      const sourceDefinition = sourceLabel.split("·")[0].trim();

      await duplicateButton.click();

      // Announced live, copy inserted after the source with the same
      // definition (fresh instance id after the separator).
      await expect(page.locator('[data-testid="design-layout-notice"]')).toContainText(
        "duplicated.",
        { timeout: 10_000 },
      );
      await expect
        .poll(async () => (await labelTexts()).length, { timeout: 10_000 })
        .toBe(before.length + 1);
      const copyLabel = (
        await page
          .locator(
            `[data-testid="design-layout-widget-def-label-${regionIndex}-${Number(widgetIndex) + 1}"]`,
          )
          .innerText()
      ).trim();
      expect(copyLabel.split("·")[0].trim()).toBe(sourceDefinition);
      expect(copyLabel).not.toBe(sourceLabel.trim());

      // Duplicate joins the layout undo history.
      const undo = page.locator('[data-testid="design-layout-undo"]');
      await expect(undo).toBeEnabled();
      await undo.click();
      await expect
        .poll(async () => (await labelTexts()).length, { timeout: 10_000 })
        .toBe(before.length);

      await page
        .locator('[data-testid="design-layout-canvas"]')
        .screenshot({ path: "test-results/live-proof-9370-template-duplicate.png" });

      expect(filterConsoleNoise(consoleErrors)).toEqual([]);
    } finally {
      if (templateId) {
        await deleteTemplate(page, templateId);
      }
    }
  });

  test("copies and pastes a widget via buttons, canvas toolbar, and guarded shortcuts with undo (#9489) @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const marker = String(Date.now());
    const templateName = `qa.layout.copy.${marker}`;
    let templateId = null;
    try {
      const opened = await openCreatedTemplateEditor(page, templateName);
      if (opened.skip) {
        test.skip(true, opened.reason || "No writable page template fixture");
        return;
      }
      templateId = opened.templateId;

      // Place one widget from the palette (same flow as #9370).
      await page.locator('[data-testid="design-layout-palette-item-0"]').click();
      const addToRegion = page.locator('[data-testid="design-layout-palette-add"]');
      await expect(addToRegion).toBeEnabled({ timeout: 10_000 });
      await addToRegion.click();
      await expect
        .poll(
          () =>
            page
              .locator('[data-testid^="design-layout-widget-def-label-"]')
              .count(),
          { timeout: 10_000 },
        )
        .toBeGreaterThan(0);

      const copyButton = page
        .locator('[data-testid^="design-layout-widget-copy-"]')
        .first();
      await expect(copyButton).toBeVisible({ timeout: 15_000 });
      const match = /design-layout-widget-copy-(\d+)-(\d+)$/.exec(
        (await copyButton.getAttribute("data-testid")) || "",
      );
      expect(match).toBeTruthy();
      const [, regionIndex, widgetIndex] = match;

      const labelCount = () =>
        page
          .locator('[data-testid^="design-layout-widget-def-label-"]')
          .count();
      const before = await labelCount();

      // Tree button copy announces the snapshot; the per-region Paste button
      // (same region here) appends a fresh copy and announces the region.
      await copyButton.click();
      await expect(page.locator('[data-testid="design-layout-notice"]')).toContainText(
        "copied.",
        { timeout: 10_000 },
      );
      const pasteRegionButton = page.locator(
        `[data-testid="design-layout-widget-paste-region-${regionIndex}"]`,
      );
      await expect(pasteRegionButton).toBeEnabled({ timeout: 10_000 });
      await pasteRegionButton.click();
      await expect(page.locator('[data-testid="design-layout-notice"]')).toContainText(
        "pasted into region",
        { timeout: 10_000 },
      );
      await expect.poll(labelCount, { timeout: 10_000 }).toBe(before + 1);

      // Canvas selected-widget toolbar: select the source chip, then Copy and
      // Paste from the toolbar (the toolbar only mounts for the selection).
      await page
        .locator(
          `[data-testid="design-layout-canvas-widget-${regionIndex}-${widgetIndex}"]`,
        )
        .click();
      const canvasToolbar = page.locator(
        `[data-testid="design-layout-canvas-widget-toolbar-${regionIndex}"]`,
      );
      await expect(canvasToolbar).toBeVisible({ timeout: 10_000 });
      await page
        .locator(
          `[data-testid="design-layout-canvas-widget-copy-${regionIndex}-${widgetIndex}"]`,
        )
        .click();
      await expect(page.locator('[data-testid="design-layout-notice"]')).toContainText(
        "copied.",
        { timeout: 10_000 },
      );
      await page
        .locator(
          `[data-testid="design-layout-canvas-widget-paste-${regionIndex}-${widgetIndex}"]`,
        )
        .click();
      await expect.poll(labelCount, { timeout: 10_000 }).toBe(before + 2);

      // Keyboard path: select the source widget in the tree, then
      // Ctrl+C / Ctrl+V / Ctrl+D act on layout state (internal clipboard).
      await page
        .locator(
          `[data-testid="design-layout-widget-select-${regionIndex}-${widgetIndex}"]`,
        )
        .click();
      await page.keyboard.press("Control+c");
      await expect(page.locator('[data-testid="design-layout-notice"]')).toContainText(
        "copied.",
        { timeout: 10_000 },
      );
      await page.keyboard.press("Control+v");
      await expect.poll(labelCount, { timeout: 10_000 }).toBe(before + 3);
      await page.keyboard.press("Control+d");
      await expect.poll(labelCount, { timeout: 10_000 }).toBe(before + 4);

      // Paste/duplicate join the layout undo history. Assert this BEFORE the
      // name-field guard below: filling the name input is itself an undoable
      // edit, so an undo after the fill would restore the name instead of
      // removing the duplicate.
      const undo = page.locator('[data-testid="design-layout-undo"]');
      await expect(undo).toBeEnabled();
      await undo.click();
      await expect.poll(labelCount, { timeout: 10_000 }).toBe(before + 3);

      // Inside the widget-name text field the same chords keep their native
      // meaning: no paste, count unchanged.
      await page
        .locator(
          `[data-testid="design-layout-widget-name-${regionIndex}-${widgetIndex}"]`,
        )
        .fill("Guarded");
      await page.keyboard.press("Control+v");
      await page.waitForTimeout(300);
      expect(await labelCount()).toBe(before + 3);

      await proofScreenshot(
        page.locator('[data-testid="design-layout-canvas"]'),
        "issue-9489-template-widget-copy-paste.png",
      );

      expect(filterConsoleNoise(consoleErrors)).toEqual([]);
    } finally {
      if (templateId) {
        await deleteTemplate(page, templateId);
      }
    }
  });

  test("restores focus after widget duplicate, move, and remove (#9572) @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const marker = String(Date.now());
    const templateName = `qa.focus.${marker}`;
    let templateId = null;
    const activeTestId = () =>
      page.evaluate(
        () => document.activeElement?.getAttribute("data-testid") || "",
      );
    try {
      const opened = await openCreatedTemplateEditor(page, templateName);
      if (opened.skip) {
        test.skip(true, opened.reason || "No CM1 page templates on this QA cell");
        return;
      }
      templateId = opened.templateId;

      // Seed a fresh region with two widgets so indices are deterministic.
      const regionCountBefore = await page
        .locator('[data-testid^="design-layout-region-id-"]')
        .count();
      await page.locator('[data-testid="design-layout-region-add-0"]').click();
      await expect
        .poll(
          () => page.locator('[data-testid^="design-layout-region-id-"]').count(),
          { timeout: 10_000 },
        )
        .toBe(regionCountBefore + 1);
      const regionIndex = regionCountBefore;
      const regionId = (
        await page
          .locator(`[data-testid="design-layout-region-id-${regionIndex}"]`)
          .innerText()
      ).trim();
      const widgetSelect = page.locator(
        `[data-testid="design-layout-add-widget-select-${regionIndex}"]`,
      );
      const widgetOptions = await widgetSelect
        .locator("option")
        .evaluateAll((opts) => opts.map((o) => o.value).filter((v) => v));
      if (widgetOptions.length === 0) {
        throw new Error("Widget catalog returned no widget definitions on this QA cell");
      }
      await widgetSelect.selectOption(widgetOptions[0]);
      await page.locator(`[data-testid="design-layout-add-widget-${regionIndex}"]`).click();
      await expect(
        page.locator(`[data-testid="design-layout-widget-${regionIndex}-0"]`),
      ).toBeVisible({ timeout: 10_000 });
      await widgetSelect.selectOption(widgetOptions[0]);
      await page.locator(`[data-testid="design-layout-add-widget-${regionIndex}"]`).click();
      await expect(
        page.locator(`[data-testid="design-layout-widget-${regionIndex}-1"]`),
      ).toBeVisible({ timeout: 10_000 });

      // Duplicate via keyboard: focus moves to the copy's select control
      // (inserted after the source), never to document.body (#9572).
      const duplicateBtn = page.locator(
        `[data-testid="design-layout-widget-duplicate-${regionIndex}-0"]`,
      );
      await duplicateBtn.focus();
      await page.keyboard.press("Enter");
      await expect(
        page.locator(`[data-testid="design-layout-widget-${regionIndex}-2"]`),
      ).toBeVisible({ timeout: 10_000 });
      await expect
        .poll(activeTestId, { timeout: 10_000 })
        .toBe(`design-layout-widget-select-${regionIndex}-1`);

      // Live proof: focused duplicated widget card in the region tree.
      await proofScreenshot(
        page.locator(`[data-testid="design-layout-widget-${regionIndex}-1"]`),
        "issue-9572-widget-focus-restoration.png",
      );

      // Move down via keyboard: focus follows the moved widget.
      const downBtn = page.locator(
        `[data-testid="design-layout-widget-down-${regionIndex}-0"]`,
      );
      await downBtn.focus();
      await page.keyboard.press("Enter");
      await expect
        .poll(activeTestId, { timeout: 10_000 })
        .toBe(`design-layout-widget-select-${regionIndex}-1`);

      // Remove the last widget via keyboard: focus falls to the adjacent
      // remaining widget (the new last one).
      const removeLastBtn = page.locator(
        `[data-testid="design-layout-widget-remove-${regionIndex}-2"]`,
      );
      await removeLastBtn.focus();
      await page.keyboard.press("Enter");
      await expect(
        page.locator(`[data-testid="design-layout-widget-${regionIndex}-2"]`),
      ).toHaveCount(0, { timeout: 10_000 });
      await expect
        .poll(activeTestId, { timeout: 10_000 })
        .toBe(`design-layout-widget-select-${regionIndex}-1`);

      // Remove down to empty: focus lands on the region treeitem.
      for (const widgetIndex of [1, 0]) {
        const removeBtn = page.locator(
          `[data-testid="design-layout-widget-remove-${regionIndex}-${widgetIndex}"]`,
        );
        await removeBtn.focus();
        await page.keyboard.press("Enter");
        await expect(
          page.locator(
            `[data-testid="design-layout-widget-${regionIndex}-${widgetIndex}"]`,
          ),
        ).toHaveCount(0, { timeout: 10_000 });
      }
      await expect(
        page.locator(`[data-testid="design-layout-widgets-empty-${regionIndex}"]`),
      ).toBeVisible({ timeout: 10_000 });
      await expect
        .poll(
          () =>
            page.evaluate(
              () => document.activeElement?.dataset?.regionId || "",
            ),
          { timeout: 10_000 },
        )
        .toBe(regionId);

      expect(filterConsoleNoise(consoleErrors)).toEqual([]);
    } finally {
      if (templateId) {
        await deleteTemplate(page, templateId);
      }
    }
  });

  test("renames a region id atomically with collision guard and undo/redo (#9570) @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const marker = String(Date.now());
    const templateName = `qa.layout.rename.${marker}`;
    let templateId = null;
    try {
      const opened = await openCreatedTemplateEditor(page, templateName);
      if (opened.skip) {
        test.skip(true, opened.reason || "No CM1 page templates on this QA cell");
        return;
      }
      templateId = opened.templateId;

      // Deterministic target: add a generated child region (regionN) under
      // region 0, then rename THAT region. Its generated id is known and
      // collision-free, and region 0's id is the collision probe.
      const firstRegionId = (
        await page.locator('[data-testid="design-layout-region-id-0"]').innerText()
      ).trim();
      const regionCountBefore = await page
        .locator('[data-testid^="design-layout-region-id-"]')
        .count();
      await page.locator('[data-testid="design-layout-region-add-0"]').click();
      await expect
        .poll(
          () => page.locator('[data-testid^="design-layout-region-id-"]').count(),
          { timeout: 10_000 },
        )
        .toBe(regionCountBefore + 1);
      const regionCount = await page
        .locator('[data-testid^="design-layout-region-id-"]')
        .count();
      const targetIndex = regionCount - 1;
      const generatedId = (
        await page
          .locator(`[data-testid="design-layout-region-id-${targetIndex}"]`)
          .innerText()
      ).trim();
      expect(generatedId).toMatch(/^region\d+$/);

      const renameInput = page.locator(
        `[data-testid="design-layout-region-rename-input-${targetIndex}"]`,
      );
      const renameButton = page.locator(
        `[data-testid="design-layout-region-rename-${targetIndex}"]`,
      );
      const renameError = page.locator(
        `[data-testid="design-layout-region-rename-error-${targetIndex}"]`,
      );
      const targetIdLabel = page.locator(
        `[data-testid="design-layout-region-id-${targetIndex}"]`,
      );
      await expect(renameInput).toHaveValue(generatedId);
      await expect(renameButton).toBeDisabled();

      // Select the target region so selection preservation is observable.
      await page
        .locator(`[data-testid="design-layout-region-select-${targetIndex}"]`)
        .click();
      await expect(
        page.locator(`[data-testid="design-layout-region-${targetIndex}"]`),
      ).toHaveAttribute("data-selected", "true");

      // Collision with region 0's id: accessible alert, no mutation.
      await renameInput.fill(firstRegionId);
      await expect(renameButton).toBeEnabled();
      await renameButton.click();
      await expect(renameError).toBeVisible({ timeout: 10_000 });
      await expect(renameError).toContainText("Duplicate region id");
      await expect(targetIdLabel).toHaveText(generatedId);

      // Invalid characters: same rejection path, still no mutation.
      await renameInput.fill("bad id!");
      await renameButton.click();
      await expect(renameError).toContainText("must start with a letter", {
        timeout: 10_000,
      });
      await expect(targetIdLabel).toHaveText(generatedId);

      // Valid rename: status announcement, new id in the tree, and the
      // selection follows the region to its new id.
      const renamedId = `qaRenamed${marker}`;
      await renameInput.fill(renamedId);
      await renameButton.click();
      await expect(targetIdLabel).toHaveText(renamedId, { timeout: 10_000 });
      await expect(renameError).toHaveCount(0);
      await expect(page.locator('[data-testid="design-layout-notice"]')).toContainText(
        `renamed to ${renamedId}`,
        { timeout: 10_000 },
      );
      await expect(page.locator('[data-testid="design-layout-notice"]')).toContainText(
        generatedId,
      );
      await expect(
        page.locator(`[data-testid="design-layout-region-${targetIndex}"]`),
      ).toHaveAttribute("data-selected", "true");
      await expect(
        page.locator(`[data-testid="design-layout-region-${targetIndex}"]`),
      ).toHaveAttribute("data-region-id", renamedId);

      // Undo restores the generated id; redo re-applies the rename.
      await page.locator('[data-testid="design-layout-undo"]').click();
      await expect(targetIdLabel).toHaveText(generatedId, { timeout: 10_000 });
      await page.locator('[data-testid="design-layout-redo"]').click();
      await expect(targetIdLabel).toHaveText(renamedId, { timeout: 10_000 });

      await proofScreenshot(
        page.locator(`[data-testid="design-layout-region-${targetIndex}"]`),
        "issue-9570-template-region-rename.png",
      );

      // Save and reopen: the server round-trip keeps the renamed id (the
      // start-tag id / #region placeholder / widget associations were
      // rewritten atomically, not just the tree label).
      await page.locator('[data-testid="design-layout-save"]').click();
      await expect(page.locator('[data-testid="design-layout-notice"]')).toContainText(
        "saved.",
        { timeout: 30_000 },
      );
      await expect(page.locator('[data-testid="design-layout-error"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="design-layout-validation"]')).toHaveCount(0);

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
      const reloadedRegionIds = await page
        .locator('[data-testid^="design-layout-region-id-"]')
        .allTextContents();
      expect(reloadedRegionIds.map((t) => t.trim())).toContain(renamedId);
      expect(reloadedRegionIds.map((t) => t.trim())).not.toContain(generatedId);

      expect(filterConsoleNoise(consoleErrors)).toEqual([]);
    } finally {
      if (templateId) {
        await deleteTemplate(page, templateId);
      }
    }
  });
});
