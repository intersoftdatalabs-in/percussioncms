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
 * React Content Editor checks an edited field against the server while
 * typing (#7960, parent #4532). A debounced
 * {@code POST …/itemmanagement/item/fields/validate/{id}} rejection renders
 * through the same inline message + field-error summary as save-time errors
 * without saving and without stealing focus; a corrected value clears it.
 *
 * <p>Peer: {@code tests/editor-host-field-error-summary.spec.js} (save-time
 * summary). The validate route is stubbed with the production message shape
 * ({@code Field 'qty' is outside the allowed range.}).</p>
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-async-field-validation.spec.js}</p>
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

test.describe("React Content Editor async field validation", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60_000);
    await loginAsAdmin(page);
  });

  test(
    "rejected check shows inline and summary without saving; fix clears",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const fieldPuts = [];
      const validatePosts = [];
      const pageErrors = [];
      let qty = "4";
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
          const qtyMatch = (route.request().postData() || "").match(
            /"name"\s*:\s*"qty"\s*,\s*"value"\s*:\s*"([^"]*)"/,
          );
          if (qtyMatch) {
            qty = qtyMatch[1];
          }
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
              fields: [{ name: "qty", value: qty }],
            },
          }),
        });
      });
      // Registered after the generic fields route so it wins for the
      // validate path (later registrations take precedence).
      await page.route(
        "**/services/itemmanagement/item/fields/validate/**",
        async (route) => {
          validatePosts.push(route.request().postData() || "");
          let value = "";
          try {
            value = String(JSON.parse(route.request().postData() || "{}").value ?? "");
          } catch {
            value = "";
          }
          const numeric = Number(value);
          if (value.trim() !== "" && (!Number.isFinite(numeric) || numeric < 0 || numeric > 10)) {
            await route.fulfill({
              status: 400,
              contentType: "text/plain",
              body: "Field 'qty' is outside the allowed range.",
            });
            return;
          }
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              ItemEditorField: { name: "qty", value },
            }),
          });
        },
      );
      await page.route("**/services/contenttypes/**", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ContentTypeDetail: {
              name: "percPage",
              fields: [
                {
                  name: "qty",
                  label: "Quantity",
                  control: "sys_Number",
                  dataType: "integer",
                  required: false,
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

      const qtyField = () => page.locator('[data-testid="editor-field-qty"]');
      const summary = () => page.locator('[data-testid="editor-field-error-summary"]');

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(qtyField()).toHaveValue("4", { timeout: 20_000 });

      await qtyField().fill("99");
      await expect(page.locator('[data-testid="editor-field-error-qty"]')).toContainText(
        /outside the allowed range/i,
        { timeout: 20_000 },
      );
      await expect(summary()).toBeVisible();
      await expect(summary()).toContainText(/quantity/i);
      // Focus stays in the field; only save-time validation moves focus.
      await expect(qtyField()).toBeFocused();
      // No fields PUT: the check is advisory and never saves.
      expect(fieldPuts).toEqual([]);
      expect(validatePosts.length).toBeGreaterThan(0);

      await qtyField().fill("7");
      await expect(
        page.locator('[data-testid="editor-field-error-qty"]'),
      ).toHaveCount(0, { timeout: 20_000 });
      await expect(summary()).toHaveCount(0);
      expect(fieldPuts).toEqual([]);

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="editor-host"]',
        exclude: ['[data-testid="translations-panel"]'],
      });
      expect(pageErrors).toEqual([]);
    },
  );
});
