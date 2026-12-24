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
 * Assembly host — unified Page Visual Editor session (spec 998 Phase 3,
 * T011–T013 / #8966): Content/Layout/Style mode tabs over one
 * checkout/dirty/autosave/save/discard lifecycle, inline image alt-text and
 * choice-field editing in Content mode, autosave draft restore after
 * reload, and page region/style overrides (#8967, T014–T015) with
 * locked-template-region protection.
 *
 * <p>Tags: {@code @assembly-editor-modes} {@code @explorer-active-assembly}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/assembly-editor-modes.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

function assemblySpaUrl(baseUrl, query = "") {
  const root = String(baseUrl || "").replace(/\/$/, "");
  const q = query.startsWith("?") ? query : query ? `?${query}` : "";
  const params = new URLSearchParams(q.startsWith("?") ? q.slice(1) : q);
  params.set("entry", "assembly");
  return `${root}/Rhythmyx/cm/app/spa.jsp?${params.toString()}`;
}

const FIELD_ROWS = [
  { name: "displaytitle", value: "Welcome" },
  { name: "heroImage", value: "hero.jpg" },
  { name: "heroImage_alt", value: "Team photo" },
  { name: "layoutKind", value: "narrow" },
];

function fieldsBody() {
  return {
    contentId: "42",
    contentType: "percPage",
    name: "Home",
    checkoutUser: "Admin",
    revision: 1,
    fields: FIELD_ROWS.map((row) => ({ ...row })),
  };
}

function previewHtml() {
  // No field marker and no field-value text on the heading: displaytitle
  // must render as a field-bar input here (a marked node — or one whose
  // text equals the field value — would paint inline and hide it).
  return `<!DOCTYPE html><html><body>
    <h1>Assembled page</h1>
  </body></html>`;
}

/**
 * @param {import("@playwright/test").Page} page
 * @returns {Promise<{fieldPuts: string[], pagePuts: string[]}>} captured PUT bodies
 */
async function installAssemblyRoutes(page) {
  const puts = [];
  const pagePuts = [];
  await page.route("**/services/actions/find/templates/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ActionMenuList: [
          {
            name: "rffPgGeneric",
            label: "Generic Page",
            url: "../assembler/render?sys_template=7",
            sortRank: 0,
            type: "MENUITEM",
          },
        ],
      }),
    });
  });
  await page.route("**/services/assembly/preview-location**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
        contentId: 42,
        templateId: 7,
        revision: 1,
      }),
    });
  });
  await page.route("**/services/assembly/slot-relationships/canvas**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ownerId: 42, templateId: 7, slots: [] }),
    });
  });
  await page.route("**/itemmanagement/workflow/checkOut/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.route("**/rest/editor/items/**/checkout", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.route("**/services/itemmanagement/workflow/getTransitions/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemStateTransition: {
          itemId: "42",
          stateName: "Draft",
          transitionTriggers: ["Submit"],
        },
      }),
    }),
  );
  await page.route("**/itemmanagement/item/fields/**", async (route) => {
    if (route.request().method() === "PUT") {
      puts.push(route.request().postData() || "");
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(fieldsBody()),
    });
  });
  await page.route("**/services/contenttypes/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        name: "percPage",
        fields: [
          { name: "displaytitle", label: "Display title", control: "sys_EditBox" },
          {
            name: "heroImage",
            label: "Hero image",
            control: "sys_Image",
            required: true,
          },
          { name: "heroImage_alt", label: "Hero image", control: "sys_EditBox" },
          { name: "layoutKind", label: "Layout", control: "sys_DropDownSingle" },
        ],
      }),
    });
  });
  // Registered last so Playwright matches it before the contenttypes route.
  await page.route("**/controlProperties**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        choices: {
          entries: [
            { value: "narrow", label: "Narrow" },
            { value: "wide", label: "Wide" },
          ],
        },
      }),
    });
  });
  await page.route("**/assembler/render**", async (route) => {
    await route.fulfill({ status: 200, contentType: "text/html", body: previewHtml() });
  });
  // Spec 998 T014–T015 (#8967): public Pages REST for page region
  // overrides + style head. GET returns one locked template region
  // (Header) and one unlocked page region (Main); PUT echoes the saved
  // document so the host adopts it as the new baseline.
  await page.route("**/rest/pages/42", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: "42",
        name: "Home",
        siteName: "SiteA",
        folderPath: "/About/",
        templateName: "Generic",
        code: {
          head: '<meta name="generator" content="perc">',
          afterStart: "",
          beforeClose: "",
        },
        body: [
          {
            name: "Header",
            type: "TEMPLATE",
            editable: false,
            widgets: [{ id: "w1", name: "Nav", type: "nav", editable: false }],
          },
          {
            name: "Main",
            type: "PAGE",
            editable: true,
            widgets: [
              { id: "w2", name: "Hero", type: "hero", editable: true },
              { id: "w3", name: "Text", type: "text", editable: true },
            ],
          },
        ],
      }),
    });
  });
  await page.route("**/rest/pages/by-path/**", async (route) => {
    const body = route.request().postData() || "";
    pagePuts.push(body);
    await route.fulfill({ status: 200, contentType: "application/json", body });
  });
  // Template theme + widget catalog chains are best-effort in the host;
  // 404s keep the preview CSS-only and the add pickers empty here
  // (Vitest covers the catalog flows).
  await page.route("**/pagemanagement/template/Generic**", async (route) => {
    await route.fulfill({ status: 404, body: "{}" });
  });
  await page.route("**/pagemanagement/widget**", async (route) => {
    await route.fulfill({ status: 404, body: "{}" });
  });
  return { fieldPuts: puts, pagePuts };
}

function watchConsole(page) {
  const consoleErrors = [];
  page.on("pageerror", (err) => consoleErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  return consoleErrors;
}

function assertQuietConsole(consoleErrors) {
  const serious = consoleErrors.filter(
    (t) =>
      !/favicon|ResizeObserver|net::ERR|404 \(Not Found\)|status of 400|status of 403|status of 409/i.test(
        t,
      ),
  );
  expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
}

test.describe("assembly host editor modes and unified session", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
    await page.evaluate(() => localStorage.clear());
  });

  test(
    "Content/Layout/Style tabs share one dirty/save/discard lifecycle",
    { tag: ["@assembly-editor-modes", "@explorer-active-assembly", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const { fieldPuts: puts } = await installAssemblyRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const title = page.locator('[data-testid="assembly-overlay-field-displaytitle"]');
      await expect(title).toBeVisible({ timeout: 15_000 });

      // Tabs render with Content selected; Layout/Style panels stay hidden.
      await expect(page.locator('[data-testid="assembly-mode-tab-content"]')).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await expect(page.locator('[data-testid="assembly-layout-panel"]')).toBeHidden();
      await expect(page.locator('[data-testid="assembly-style-panel"]')).toBeHidden();
      await expect(page.locator('[data-testid="assembly-session-clean"]')).toBeVisible();

      // Editing in Content marks the unified session dirty and autosaves.
      await title.fill("Edited title");
      await expect(page.locator('[data-testid="assembly-session-dirty"]')).toBeVisible({
        timeout: 10_000,
      });
      await expect
        .poll(() =>
          page.evaluate(() => localStorage.getItem("perc-assembly-autosave-42") || ""),
        )
        .toContain("Edited title");

      // The dirty lifecycle spans Layout and Style; edits survive the trip.
      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
      await expect(page.locator('[data-testid="assembly-layout-panel"]')).toBeVisible();
      await expect(page.locator('[data-testid="assembly-content-panel"]')).toBeHidden();
      await expect(page.locator('[data-testid="assembly-session-dirty"]')).toBeVisible();
      await page.locator('[data-testid="assembly-mode-tab-style"]').click();
      await expect(page.locator('[data-testid="assembly-style-panel"]')).toBeVisible();
      await expect(page.locator('[data-testid="assembly-style-panel"]')).toContainText(
        /style overrides/i,
      );
      await page.locator('[data-testid="assembly-mode-tab-content"]').click();
      await expect(title).toHaveValue("Edited title");

      // C5 Live Proof (#8966): capture the passing surface with the
      // Content/Layout/Style tabs and the dirty unified session visible.
      // Committed copy: docs/ai-generated/proofs/issue-8966-assembly-editor-modes.png
      await page.screenshot({
        path: "test-results/live-proof-8966-assembly-editor-modes.png",
        fullPage: true,
      });

      // Discard restores the loaded value, cleans the session, drops the draft.
      await page.locator('[data-testid="assembly-field-cancel"]').click();
      await expect(page.locator('[data-testid="assembly-session-clean"]')).toBeVisible({
        timeout: 10_000,
      });
      await expect(title).toHaveValue("Welcome");
      await expect
        .poll(() =>
          page.evaluate(() => localStorage.getItem("perc-assembly-autosave-42") || ""),
        )
        .toBe("");
      expect(puts, "discard must not write").toEqual([]);

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-mode-tabs"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "image alt text and choice fields save inline; reload offers the autosave draft",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const { fieldPuts: puts } = await installAssemblyRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const alt = page.locator('[data-testid="assembly-overlay-field-heroImage_alt"]');
      const layout = page.locator('[data-testid="assembly-overlay-field-layoutKind"]');
      await expect(alt).toBeVisible({ timeout: 15_000 });
      await expect(alt).toHaveValue("Team photo");
      await expect(layout).toBeVisible({ timeout: 10_000 });
      await expect(layout.locator('option[value="wide"]')).toHaveCount(1);

      await alt.fill("Crew portrait");
      await layout.selectOption("wide");
      await page.locator('[data-testid="assembly-field-save"]').click();
      await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(
        /saved/i,
        { timeout: 10_000 },
      );
      expect(puts.some((body) => body.includes("Crew portrait"))).toBeTruthy();
      expect(puts.some((body) => body.includes('"wide"'))).toBeTruthy();

      // An unsaved edit survives reload as an offered autosave draft.
      await page
        .locator('[data-testid="assembly-overlay-field-displaytitle"]')
        .fill("Draft after reload");
      await expect
        .poll(() =>
          page.evaluate(() => localStorage.getItem("perc-assembly-autosave-42") || ""),
        )
        .toContain("Draft after reload");
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-autosave-banner"]')).toBeVisible({
        timeout: 15_000,
      });
      await page.locator('[data-testid="assembly-autosave-restore"]').click();
      await expect(
        page.locator('[data-testid="assembly-overlay-field-displaytitle"]'),
      ).toHaveValue("Draft after reload", { timeout: 10_000 });
      await expect(page.locator('[data-testid="assembly-session-dirty"]')).toBeVisible();

      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "Layout mode protects locked regions and saves unlocked overrides; Style mode saves CSS overrides (#8967)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const { pagePuts } = await installAssemblyRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="assembly-overlay-field-displaytitle"]'),
      ).toBeVisible({ timeout: 15_000 });

      // Layout: locked template region is visibly protected (badge, no
      // edit controls); the unlocked page region exposes move/remove.
      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
      await expect(
        page.locator('[data-testid="assembly-region-Header"]'),
      ).toHaveAttribute("data-locked", "true");
      await expect(
        page.locator('[data-testid="assembly-region-Header-locked"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="assembly-region-widget-remove-Header-0"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="assembly-region-Main-unlocked"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("Hero");

      // Reorder Text above Hero in the unlocked region and save: the
      // full-page PUT carries the new order and the untouched locked region.
      await page
        .locator('[data-testid="assembly-region-widget-move-up-Main-1"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("Text");
      await page.locator('[data-testid="assembly-layout-override-save"]').click();
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText(/saved/i, { timeout: 10_000 });
      expect(pagePuts).toHaveLength(1);
      const layoutPut = JSON.parse(pagePuts[0]);
      const mainRegion = layoutPut.body.find((r) => r.name === "Main");
      const headerRegion = layoutPut.body.find((r) => r.name === "Header");
      expect(mainRegion.widgets.map((w) => w.name)).toEqual(["Text", "Hero"]);
      expect(headerRegion.widgets.map((w) => w.name)).toEqual(["Nav"]);

      // Style: CSS override previews live and persists into the marked
      // head block on save, preserving other head content.
      await page.locator('[data-testid="assembly-mode-tab-style"]').click();
      await expect(
        page.locator('[data-testid="assembly-style-preview-frame"]'),
      ).toBeVisible({ timeout: 10_000 });
      await page
        .locator('[data-testid="assembly-style-css"]')
        .fill(".hero { color: red; }");
      await page.locator('[data-testid="assembly-style-save"]').click();
      await expect(
        page.locator('[data-testid="assembly-style-notice"]'),
      ).toContainText(/saved/i, { timeout: 10_000 });
      expect(pagePuts).toHaveLength(2);
      const stylePut = JSON.parse(pagePuts[1]);
      expect(stylePut.code.head).toContain("data-perc-page-css-override");
      expect(stylePut.code.head).toContain(".hero { color: red; }");
      expect(stylePut.code.head).toContain('name="generator"');

      // C5 Live Proof (#8967): committed copy under
      // docs/ai-generated/proofs/issue-8967-page-overrides.png
      await page.screenshot({
        path: "test-results/live-proof-8967-page-overrides.png",
        fullPage: true,
      });

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-mode-tabs"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );
});
