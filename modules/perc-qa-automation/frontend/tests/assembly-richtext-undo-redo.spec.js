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
 * Assembly host — inline rich-text undo/redo history stack (#9915,
 * parent #8960): toolbar Undo/Redo buttons and Ctrl/Cmd+Z /
 * Ctrl/Cmd+Shift+Z / Ctrl/Cmd+Y chords walk a bounded per-field HTML
 * snapshot stack, and an undo/redo-then-Save round-trips.
 *
 * <p>Tags: {@code @assembly-richtext-undo-redo} {@code @explorer-active-assembly}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up} + qa-deploy-webui):
 * {@code npm run test:surface -- --path tests/assembly-richtext-undo-redo.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

const OLD_HTML = "<p>About the site</p>";

function assemblySpaUrl(baseUrl, query = "") {
  const root = String(baseUrl || "").replace(/\/$/, "");
  const q = query.startsWith("?") ? query : query ? `?${query}` : "";
  const params = new URLSearchParams(q.startsWith("?") ? q.slice(1) : q);
  params.set("entry", "assembly");
  return `${root}/Rhythmyx/cm/app/spa.jsp?${params.toString()}`;
}

function fieldsBody(html) {
  return {
    contentId: "42",
    contentType: "percPage",
    name: "Home",
    checkoutUser: "Admin",
    fields: [
      { name: "displaytitle", value: "Welcome" },
      { name: "description", value: html },
    ],
  };
}

function previewHtml(html) {
  return `<!DOCTYPE html><html><body>
    <h1 data-perc-field="displaytitle">Welcome</h1>
    <div class="PsAaField" id='[3,42,7,0,0,0,0,1,0,0,0,"description",42,"Body",0]'>${html}</div>
  </body></html>`;
}

/**
 * Hermetic assembly routes (trimmed peer of
 * {@code assembly-richtext-toolbar.spec.js}): fixture item 42 fields and
 * preview render from the mutable html state; PUT saves are captured.
 *
 * @param {import("@playwright/test").Page} page
 * @param {{ html?: { current: string } }} options
 */
async function installAssemblyRoutes(page, options) {
  const htmlState = options.html || { current: OLD_HTML };
  const puts = [];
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
  // Incidental page-overrides probe for fixture item 42: 404 (filtered by
  // the console guard) instead of depending on live-cell item state.
  await page.route("**/rest/pages/*/layout-style-overrides**", async (route) => {
    await route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ error: "not a page" }),
    });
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
      try {
        const parsed = JSON.parse(route.request().postData() || "{}");
        const rows = parsed.fields || parsed.Fields || [];
        const description = rows.find((row) => (row.name || row.Name) === "description");
        if (description) {
          htmlState.current = String(description.value ?? description.Value ?? htmlState.current);
        }
      } catch {
        // Keep the previous HTML when the body cannot be read.
      }
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(fieldsBody(htmlState.current)),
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
            name: "description",
            label: "Body",
            control: "sys_default_richtext_editor",
          },
        ],
      }),
    });
  });
  await page.route("**/assembler/render**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: previewHtml(htmlState.current),
    });
  });
  return puts;
}

function watchNoise(page) {
  const blocked = [];
  const consoleErrors = [];
  page.on("pageerror", (err) => consoleErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("request", (req) => {
    const u = req.url();
    if (
      u.includes("sys_cxItemAssembly") ||
      u.includes("itemassembly.html") ||
      u.includes("variantlistwithslots.html") ||
      u.includes("checkoutedit.xml") ||
      u.includes("contenteditorurls.html") ||
      u.includes("sys_ceSupport") ||
      u.includes("sys_cxSupport/")
    ) {
      blocked.push(u);
    }
  });
  return { blocked, consoleErrors };
}

/** @param {import("@playwright/test").Page} page */
async function openToolbar(page) {
  await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
  const frame = page.frameLocator('[data-testid="assembly-preview-frame"]');
  const body = frame.locator('[data-testid="assembly-inline-field-description"]');
  await expect(body).toBeVisible({ timeout: 20_000 });
  await body.locator("p").click();
  const toolbar = page.locator('[data-testid="assembly-rich-toolbar"]');
  await expect(toolbar).toBeVisible({ timeout: 10_000 });
  return { frame, body, toolbar };
}

function assertQuiet(blocked, consoleErrors) {
  expect(blocked, `leftover AA/CE HTML must not be requested: ${blocked.join(" ")}`).toEqual([]);
  const serious = consoleErrors.filter(
    (t) =>
      !/favicon|ResizeObserver|net::ERR|404 \(Not Found\)|status of 400|status of 403|status of 409/i.test(
        t,
      ),
  );
  expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
}

test.describe("assembly inline rich-text undo/redo history (#9915)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "toolbar command undoes and redoes via buttons and chords, then saves (#9915)",
    { tag: ["@assembly-richtext-undo-redo", "@explorer-active-assembly", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const html = { current: OLD_HTML };
      const puts = await installAssemblyRoutes(page, { html });
      const { body } = await openToolbar(page);

      const undo = page.locator('[data-testid="assembly-rich-undo"]');
      const redo = page.locator('[data-testid="assembly-rich-redo"]');
      await expect(undo).toBeVisible();
      await expect(undo).toBeDisabled();
      await expect(redo).toBeDisabled();

      // The open toolbar chrome (with the history group) is axe-clean.
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-rich-toolbar"]',
      });

      // A discrete command records exactly one step.
      await page.locator('[data-testid="assembly-rich-bold"]').click();
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML))
        .toContain("<strong>");
      await expect(undo).toBeEnabled();
      await expect(redo).toBeDisabled();
      expect(puts, "formatting without Save must not write").toEqual([]);

      // Undo button restores the pre-command markup.
      await undo.click();
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML.trim()))
        .toBe(OLD_HTML);
      await expect(redo).toBeEnabled();

      // Redo button reapplies it.
      await redo.click();
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML))
        .toContain("<strong>");

      // C5 Live Proof (#9915): capture the passing surface after Redo.
      // Committed copy: docs/ai-generated/proofs/issue-9915-richtext-undo-redo.png
      await page.screenshot({
        path: "test-results/live-proof-9915-richtext-undo-redo.png",
        fullPage: true,
      });

      // Keyboard chords while focused in the region walk the same stack.
      await body.locator("p").click();
      await body.press("Control+z");
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML.trim()))
        .toBe(OLD_HTML);
      await body.press("Control+Shift+z");
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML))
        .toContain("<strong>");

      // Save persists the redone markup; reload keeps it.
      await page.locator('[data-testid="assembly-field-save"]').click();
      await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(/saved/i, {
        timeout: 10_000,
      });
      expect(puts.some((bodyText) => bodyText.includes("<strong>"))).toBeTruthy();

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.frameLocator('[data-testid="assembly-preview-frame"]');
      await expect
        .poll(async () =>
          reloaded
            .locator('[data-testid="assembly-inline-field-description"]')
            .evaluate((el) => el.innerHTML.trim()),
        )
        .toContain("<strong>");
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "typing records one burst step that a single undo reverts (#9915)",
    { tag: ["@assembly-richtext-undo-redo", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const puts = await installAssemblyRoutes(page, { html: { current: OLD_HTML } });
      const { body } = await openToolbar(page);

      // Type at the end of the visible region text (active panel only).
      await body.locator("p").click();
      await page.keyboard.press("End");
      await page.keyboard.type("!!");
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML))
        .toContain("site!!");
      expect(puts, "typing without Save must not write").toEqual([]);

      // One Undo reverts the whole typing burst back to the mount html.
      await body.press("Control+z");
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML.trim()))
        .toBe(OLD_HTML);
      assertQuiet(blocked, consoleErrors);
    },
  );
});
