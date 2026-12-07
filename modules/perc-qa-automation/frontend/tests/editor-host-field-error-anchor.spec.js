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
 * React Content Editor persists per-field error anchors across reload (#7842,
 * parent #4532).
 *
 * <p>When a save is blocked with named field errors, the host writes the
 * error map to tab-scoped sessionStorage. After a browser reload the same
 * summary entries re-render (the deep-linkable per-field anchors survive
 * the refresh) and focus returns to the first invalid field — with no
 * fields PUT. A successful save clears the stored anchors.</p>
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-field-error-anchor.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

function editorSpaUrl(baseUrl, query = "") {
  const root = String(baseUrl || "").replace(/\/$/, "");
  const params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
  params.set("entry", "editor");
  return `${root}/Rhythmyx/cm/app/spa.jsp?${params.toString()}`;
}

test.describe("React Content Editor field error anchor persistence", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60_000);
    await loginAsAdmin(page);
  });

  test(
    "save-blocked anchors survive reload; success clears them",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const fieldPuts = [];
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      await page.route("**/services/**", (route) =>
        route.fulfill({ status: 404, contentType: "application/json", body: "{}" }),
      );
      await page.route("**/rest/**", (route) =>
        route.fulfill({ status: 404, contentType: "application/json", body: "{}" }),
      );
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          const text = msg.text();
          if (text.includes("Failed to load resource")) {
            return;
          }
          pageErrors.push(text);
        }
      });
      await page.route("**/services/itemmanagement/workflow/checkOut/**", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
      );
      await page.route("**/rest/editor/items/**/checkout", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
      );
      await page.route("**/services/itemmanagement/workflow/getTransitions/**", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ItemStateTransition: {
              itemId: "42",
              stateName: "Draft",
              transitionTriggers: [],
            },
          }),
        }),
      );
      await page.route("**/rest/content-explorer/translations/**", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ itemId: 42, locale: "en-us", variants: [] }),
        }),
      );
      await page.route("**/services/assembly/**", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
      );
      await page.route("**/services/itemmanagement/item/fields/**", async (route) => {
        if (route.request().method() === "PUT") {
          fieldPuts.push(route.request().postData() || "");
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ItemEditorFields: {
              contentId: "42",
              contentType: "percPage",
              name: "Home",
              checkoutUser: "admin",
              revision: 4,
              fields: [
                { name: "headline", value: "Hello" },
                { name: "qty", value: "4" },
              ],
            },
          }),
        });
      });
      await page.route("**/services/contenttypes/**", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ContentTypeDetail: {
              name: "percPage",
              fields: [
                {
                  name: "headline",
                  label: "Headline",
                  control: "sys_EditBox",
                  dataType: "text",
                  required: true,
                },
                {
                  name: "qty",
                  label: "Quantity",
                  control: "sys_Number",
                  dataType: "integer",
                  required: true,
                  controlProperties: [
                    { name: "minimum", value: "0" },
                    { name: "maximum", value: "10" },
                  ],
                },
              ],
            },
          }),
        }),
      );

      const headlineField = () => page.locator('[data-testid="editor-field-headline"]');
      const qtyField = () => page.locator('[data-testid="editor-field-qty"]');
      const summary = () => page.locator('[data-testid="editor-field-error-summary"]');
      const anchorKey = "perc-editor-fielderrors-42";
      const storedAnchors = () => page.evaluate((key) => sessionStorage.getItem(key), anchorKey);

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(headlineField()).toHaveValue("Hello", { timeout: 20_000 });
      await headlineField().fill("");
      await qtyField().fill("");
      await page.locator('[data-testid="editor-save"]').click();
      await expect(summary()).toBeVisible();
      await expect(summary()).toContainText(/headline/i);
      await expect(summary()).toContainText(/quantity/i);
      await expect(headlineField()).toBeFocused();
      expect(fieldPuts).toEqual([]);

      // The blocked save persists the per-field anchors for this item.
      await expect
        .poll(async () => {
          const raw = await storedAnchors();
          if (!raw) {
            return "";
          }
          try {
            const parsed = JSON.parse(raw);
            return Object.keys(parsed.errors || {})
              .sort()
              .join(",");
          } catch {
            return "";
          }
        })
        .toBe("headline,qty");

      // Reload with the dirty draft fires the native beforeunload guard:
      // accept to leave, then the same anchors must re-render with no PUT.
      page.once("dialog", (dialog) => dialog.accept());
      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(headlineField()).toHaveValue("Hello", { timeout: 20_000 });
      await expect(summary()).toBeVisible();
      await expect(summary()).toContainText(/headline/i);
      await expect(summary()).toContainText(/quantity/i);
      await expect(page.locator('[data-testid="editor-field-error-headline"]')).toBeVisible();
      await expect(page.locator('[data-testid="editor-field-error-qty"]')).toBeVisible();
      await expect(headlineField()).toBeFocused();
      expect(fieldPuts).toEqual([]);

      // The restored summary anchors still deep-link to their rows.
      await page.locator('[data-testid="editor-field-error-summary-qty"]').click();
      await expect(qtyField()).toBeFocused();
      await page.locator('[data-testid="editor-field-error-summary-headline"]').click();
      await expect(headlineField()).toBeFocused();

      await page.screenshot({ path: `test-results/live-proof-7842-field-error-anchor.png` });

      // A successful save clears the summary and the stored anchors.
      await headlineField().fill("Updated headline");
      await qtyField().fill("7");
      await page.locator('[data-testid="editor-save"]').click();
      await expect.poll(() => fieldPuts.length).toBeGreaterThan(0);
      await expect(page.locator('[data-testid="editor-saved"]')).toBeVisible();
      await expect(summary()).toHaveCount(0);
      await expect.poll(storedAnchors).toBeNull();

      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="editor-host"]',
        exclude: ['[data-testid="translations-panel"]'],
      });
    },
  );

  test(
    "discarding the draft drops anchors so reload stays clean",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const fieldPuts = [];
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      await page.route("**/services/**", (route) =>
        route.fulfill({ status: 404, contentType: "application/json", body: "{}" }),
      );
      await page.route("**/rest/**", (route) =>
        route.fulfill({ status: 404, contentType: "application/json", body: "{}" }),
      );
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          const text = msg.text();
          if (text.includes("Failed to load resource")) {
            return;
          }
          pageErrors.push(text);
        }
      });
      await page.route("**/services/itemmanagement/workflow/checkOut/**", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
      );
      await page.route("**/rest/editor/items/**/checkout", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
      );
      await page.route("**/services/itemmanagement/workflow/getTransitions/**", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ItemStateTransition: {
              itemId: "42",
              stateName: "Draft",
              transitionTriggers: [],
            },
          }),
        }),
      );
      await page.route("**/rest/content-explorer/translations/**", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ itemId: 42, locale: "en-us", variants: [] }),
        }),
      );
      await page.route("**/services/assembly/**", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
      );
      await page.route("**/services/itemmanagement/item/fields/**", async (route) => {
        if (route.request().method() === "PUT") {
          fieldPuts.push(route.request().postData() || "");
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ItemEditorFields: {
              contentId: "42",
              contentType: "percPage",
              name: "Home",
              checkoutUser: "admin",
              revision: 4,
              fields: [
                { name: "headline", value: "Hello" },
                { name: "qty", value: "4" },
              ],
            },
          }),
        });
      });
      await page.route("**/services/contenttypes/**", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ContentTypeDetail: {
              name: "percPage",
              fields: [
                {
                  name: "headline",
                  label: "Headline",
                  control: "sys_EditBox",
                  dataType: "text",
                  required: true,
                },
                {
                  name: "qty",
                  label: "Quantity",
                  control: "sys_Number",
                  dataType: "integer",
                  required: true,
                },
              ],
            },
          }),
        }),
      );

      const headlineField = () => page.locator('[data-testid="editor-field-headline"]');
      const qtyField = () => page.locator('[data-testid="editor-field-qty"]');
      const summary = () => page.locator('[data-testid="editor-field-error-summary"]');
      const anchorKey = "perc-editor-fielderrors-42";
      const storedAnchors = () => page.evaluate((key) => sessionStorage.getItem(key), anchorKey);

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(headlineField()).toHaveValue("Hello", { timeout: 20_000 });
      await headlineField().fill("");
      await qtyField().fill("");
      await page.locator('[data-testid="editor-save"]').click();
      await expect(summary()).toBeVisible();
      await expect.poll(storedAnchors).not.toBeNull();

      // Discard the dirty draft through the unsaved-changes dialog: the
      // form returns to the stored values and the anchors go with the
      // discarded edits, so a later reload cannot resurrect them.
      await page.locator('[data-testid="editor-close"]').click();
      await expect(page.locator('[data-testid="editor-unsaved-close"]')).toBeVisible();
      await page.locator('[data-testid="editor-unsaved-close-discard"]').click();
      await expect(page.locator('[data-testid="editor-unsaved-close"]')).toHaveCount(0);
      await expect(headlineField()).toHaveValue("Hello");
      await expect(summary()).toHaveCount(0);
      await expect.poll(storedAnchors).toBeNull();

      // A clean draft fires no beforeunload guard; the reload stays clean.
      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(headlineField()).toHaveValue("Hello", { timeout: 20_000 });
      await expect(summary()).toHaveCount(0);
      await expect.poll(storedAnchors).toBeNull();
      expect(fieldPuts).toEqual([]);

      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );
});
