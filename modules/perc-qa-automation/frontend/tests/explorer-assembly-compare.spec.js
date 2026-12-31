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
 * Playwright surface: React Assembly Compare (spec 996 T012 / FR-008, #8117).
 *
 * <p>Tags: {@code @assembly-compare} {@code @explorer} {@code @assembly}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-assembly-compare.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 *
 * <p>Proves: the DCE {@code sys_Compare/compare.html} action opens the React
 * Assembly Compare view, the view renders field and slot differences from
 * {@code GET /services/assembly/revision-compare}, and neither the retired
 * {@code compare.jsp} nor the Data Flow compare app is requested.</p>
 *
 * <p>#9710 (parent #8960) adds the Fields-tab inline token diff / Raw
 * toggle (XSS-safe text segments) and the Rendered-tab responsive viewport
 * switcher (Desktop/Tablet/Mobile/Custom sizing both preview panes).</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { explorerSpaUrl } = require("./helpers/explorer-menu-bar");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

const COMPARE_ACTION = {
  name: "Compare",
  label: "Compare",
  sortRank: 2,
  menuType: "MENUITEM",
  url: "../sys_Compare/compare.html",
};

function comparePayload() {
  return {
    AssemblyRevisionCompare: {
      contentId: 42,
      templateId: 7,
      rev1: 1,
      rev2: 2,
      leftPreviewUrl:
        "/Rhythmyx/assembler/render?sys_contentid=42&sys_template=7&sys_revision=1&sys_context=0&sys_itemfilter=preview",
      rightPreviewUrl:
        "/Rhythmyx/assembler/render?sys_contentid=42&sys_template=7&sys_revision=2&sys_context=0&sys_itemfilter=preview",
      fields: [
        {
          name: "sys_title",
          label: "sys_title",
          leftValue: "Old title",
          rightValue: "New title",
          changed: true,
        },
        {
          name: "body",
          label: "body",
          leftValue: "same",
          rightValue: "same",
          changed: false,
        },
      ],
      slots: [
        {
          slotId: 5,
          name: "main",
          label: "Main",
          changed: true,
          leftItems: [
            { contentId: 201, name: "Snippet 201", templateId: 9, sortRank: 1 },
            { contentId: 202, name: "Snippet 202", templateId: 9, sortRank: 2 },
          ],
          rightItems: [
            { contentId: 202, name: "Snippet 202", templateId: 9, sortRank: 1 },
            { contentId: 203, name: "Snippet 203", templateId: 9, sortRank: 2 },
          ],
          added: [203],
          removed: [201],
          moved: [202],
          retemplated: [],
        },
      ],
    },
  };
}

async function stubExplorerWithCompare(page) {
  // Context routes (not page routes) so the popup Page shares the stubs.
  const context = page.context();
  await context.route("**/actions/find**", async (route) => {
    const reqUrl = route.request().url();
    if (/\/actions\/find\/(types|templates)/i.test(reqUrl)) {
      return route.continue();
    }
    const response = await route.fetch();
    const contentType = response.headers()["content-type"] || "";
    if (!contentType.includes("application/json")) {
      return route.fulfill({ response });
    }
    let body;
    try {
      body = await response.json();
    } catch {
      return route.fulfill({ response });
    }
    const withCompare = (list) =>
      Array.isArray(list) && list.some((a) => a?.name === "Compare")
        ? list
        : [...(Array.isArray(list) ? list : []), COMPARE_ACTION];
    if (Array.isArray(body?.ActionMenu)) {
      body = { ...body, ActionMenu: withCompare(body.ActionMenu) };
    } else if (Array.isArray(body)) {
      body = withCompare(body);
    }
    return route.fulfill({
      status: response.status(),
      headers: { ...response.headers(), "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  });
  await context.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        PagedItemList: {
          childrenInPage: [
            {
              id: "42",
              name: "Home",
              path: "/Sites/Demo/Home",
              type: "percPage",
              category: "page",
              accessLevel: "WRITE",
              leaf: true,
            },
          ],
          childrenCount: 1,
          startIndex: 0,
        },
      }),
    });
  });
  await context.route("**/itemmanagement/item/revisions/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        RevisionsSummary: {
          restorable: true,
          currentRevision: 2,
          revisions: [
            {
              revId: 1,
              lastModifiedDate: "2026-01-01",
              lastModifier: "Admin",
              status: "Draft",
            },
            {
              revId: 2,
              lastModifiedDate: "2026-01-02",
              lastModifier: "Editor",
              status: "Live",
            },
          ],
          comments: [],
        },
      }),
    });
  });
  // Assembly template list: one page template so the compare view can pick it.
  await context.route("**/actions/find/templates**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ActionMenu: [
          {
            name: "rffPgGeneric",
            label: "Generic Page",
            sortRank: 0,
            menuType: "MENUITEM",
            url: "../assembler/render?sys_template=7",
          },
        ],
      }),
    });
  });
  await context.route("**/assembly/revision-compare**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(comparePayload()),
    });
  });
  // Rendered tab iframes: the fixture ids are synthetic, so serve a stub
  // render instead of asking the real assembler for template 7 / item 42.
  await context.route("**/assembler/render**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><html><body><p>stub revision render</p></body></html>",
    });
  });
  // Workflow transitions are fetched for the selected synthetic row.
  await context.route("**/itemmanagement/workflow/getTransitions/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ItemStateTransition: { transitionTriggers: [] } }),
    });
  });
  // The fixture row id is synthetic too: answer the checkout-owner lookup.
  await context.route("**/checkout-owner**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        EditorItemLockInfo: { itemName: "Home", checkOutUser: "", currentUser: "Admin" },
      }),
    });
  });
}

async function openCompareFromExplorer(page) {
  await page.goto(explorerSpaUrl(BASE_URL));
  await page.waitForLoadState("networkidle");
  await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
    timeout: 20_000,
  });
  const itemRow = page.locator('[data-testid="detail-row-42"][data-row-kind="item"]');
  await expect(itemRow).toBeVisible({ timeout: 20_000 });
  await itemRow.click();
  const compare = page.locator(
    [
      '[data-testid="action-toolbar-item-Compare"]',
      '[data-testid="action-toolbar-item-compare"]',
    ].join(", "),
  );
  await expect(compare.first()).toBeVisible({ timeout: 15_000 });
  const popupPromise = page.waitForEvent("popup", { timeout: 20_000 });
  await compare.first().click();
  const popup = await popupPromise;
  await popup.waitForLoadState("domcontentloaded");
  return popup;
}

test.describe("React Assembly Compare (#8117)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsAdmin(page);
  });

  test(
    "Explorer Compare opens the React Assembly Compare view",
    { tag: ["@assembly-compare", "@explorer", "@assembly"] },
    async ({ page }) => {
      const pageErrors = [];
      const retiredRequests = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      // Context-level: covers the popup Page as well as Explorer.
      page.context().on("request", (req) => {
        const u = req.url().toLowerCase();
        if (u.includes("compare.jsp") || u.includes("sys_compare")) {
          retiredRequests.push(req.url());
        }
      });
      await stubExplorerWithCompare(page);

      const popup = await openCompareFromExplorer(page);
      popup.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      await expect(popup).toHaveURL(/assembly/i, { timeout: 20_000 });
      await expect(popup).toHaveURL(/mode=compare/i, { timeout: 20_000 });
      await expect(popup.locator('[data-testid="assembly-compare"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        popup.locator('[data-testid="assembly-compare-field-sys_title"]'),
      ).toHaveAttribute("data-changed", "true");
      await expect(
        popup.locator('[data-testid="assembly-compare-field-body"]'),
      ).toHaveAttribute("data-changed", "false");

      // changed-only hides identical rows
      await popup.locator('[data-testid="assembly-compare-changed-only"]').check();
      await expect(
        popup.locator('[data-testid="assembly-compare-field-body"]'),
      ).toHaveCount(0);

      await popup.screenshot({
        path: "test-results/live-proof-8117-assembly-compare.png",
      });

      expect(
        retiredRequests,
        `retired compare URLs must not be requested: ${retiredRequests.join(" ")}`,
      ).toEqual([]);
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(popup, {
        scope: '[data-testid="assembly-compare"]',
      });
    },
  );

  test(
    "slot tab shows added, removed, and moved snippets",
    { tag: ["@assembly-compare", "@assembly"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      await stubExplorerWithCompare(page);

      const popup = await openCompareFromExplorer(page);
      popup.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      await popup.locator('[data-testid="assembly-compare-tab-slots"]').click();
      await expect(
        popup.locator('[data-testid="assembly-compare-slot-5"]'),
      ).toHaveAttribute("data-changed", "true");
      await expect(
        popup.locator('[data-testid="assembly-compare-slot-5-right-item-203"]'),
      ).toHaveAttribute("data-flagged", "true");
      await expect(
        popup.locator('[data-testid="assembly-compare-slot-5-left-item-201"]'),
      ).toHaveAttribute("data-flagged", "true");
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "rendered tab loads both revision previews",
    { tag: ["@assembly-compare", "@assembly"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      await stubExplorerWithCompare(page);

      const popup = await openCompareFromExplorer(page);
      popup.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      await popup.locator('[data-testid="assembly-compare-tab-rendered"]').click();
      await expect(
        popup.locator('[data-testid="assembly-compare-frame-left"]'),
      ).toHaveAttribute("src", /sys_revision=1/, { timeout: 10_000 });
      await expect(
        popup.locator('[data-testid="assembly-compare-frame-right"]'),
      ).toHaveAttribute("src", /sys_revision=2/, { timeout: 10_000 });
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "fields tab shows inline token diff and toggles to raw strings (#9710)",
    { tag: ["@assembly-compare", "@assembly"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      await stubExplorerWithCompare(page);

      const popup = await openCompareFromExplorer(page);
      popup.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      const left = popup.locator(
        '[data-testid="assembly-compare-field-sys_title-left"]',
      );
      const right = popup.locator(
        '[data-testid="assembly-compare-field-sys_title-right"]',
      );
      await expect(left).toHaveAttribute("data-diff-mode", "diff");
      await expect(left.locator('del[data-diff="removed"]')).toHaveText("Old");
      await expect(right.locator('ins[data-diff="added"]')).toHaveText("New");
      await expect(left).toHaveText("Old title");
      await expect(right).toHaveText("New title");

      await popup.locator('[data-testid="assembly-compare-value-mode-raw"]').click();
      await expect(left).toHaveAttribute("data-diff-mode", "raw");
      await expect(left.locator("del")).toHaveCount(0);
      await expect(right.locator("ins")).toHaveCount(0);
      await expect(left).toHaveText("Old title");
      await expect(right).toHaveText("New title");

      await popup.locator('[data-testid="assembly-compare-value-mode-diff"]').click();
      await expect(left.locator('del[data-diff="removed"]')).toHaveText("Old");
      await expect(right.locator('ins[data-diff="added"]')).toHaveText("New");
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "rendered tab viewport presets size both preview panes identically (#9710)",
    { tag: ["@assembly-compare", "@assembly"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      await stubExplorerWithCompare(page);

      const popup = await openCompareFromExplorer(page);
      popup.on("pageerror", (err) => {
        pageErrors.push(String(err));
      });
      await popup.locator('[data-testid="assembly-compare-tab-rendered"]').click();
      const left = popup.locator('[data-testid="assembly-compare-frame-left"]');
      const right = popup.locator('[data-testid="assembly-compare-frame-right"]');
      await expect(left).toHaveAttribute("data-viewport-width", "1280");
      await expect(right).toHaveAttribute("data-viewport-width", "1280");

      await popup.locator('[data-testid="assembly-compare-viewport-tablet"]').click();
      await expect(left).toHaveAttribute("data-viewport-width", "768");
      await expect(right).toHaveAttribute("data-viewport-width", "768");
      await expect(left).toHaveAttribute("data-viewport-height", "1024");

      await popup.locator('[data-testid="assembly-compare-viewport-mobile"]').click();
      await expect(left).toHaveAttribute("data-viewport-width", "375");
      await expect(right).toHaveAttribute("data-viewport-width", "375");

      await popup.locator('[data-testid="assembly-compare-viewport-custom"]').click();
      const custom = popup.locator(
        '[data-testid="assembly-compare-viewport-custom-width"]',
      );
      await custom.fill("900");
      await expect(left).toHaveAttribute("data-viewport-width", "900");
      await expect(right).toHaveAttribute("data-viewport-width", "900");
      const leftStyle = await left.getAttribute("style");
      const rightStyle = await right.getAttribute("style");
      expect(leftStyle).toContain("width: 900px");
      expect(rightStyle).toContain("width: 900px");

      await custom.fill("12");
      await expect(
        popup.locator('[data-testid="assembly-compare-viewport-invalid"]'),
      ).toBeVisible();
      await expect(left).toHaveAttribute("data-viewport-width", "900");

      await popup.screenshot({
        path: "test-results/live-proof-9710-compare-viewport-diff.png",
      });
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );
});
