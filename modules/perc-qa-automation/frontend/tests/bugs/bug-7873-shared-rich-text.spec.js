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
 * Bug #7873 — rich-text fields render the TipTap editor.
 *
 * <p>Shared rich-text fields ({@code body}/{@code callout}) resolve their
 * {@code sys_default_richtext_editor} control from the shared-group content-type
 * definition, and ancient types may still carry {@code sys_eWebEditPro}. Both
 * must render the TipTap editor ({@code data-editor-engine="tiptap"}), not a
 * plain single-line edit box showing raw XHTML. The detail lists nested shared
 * rows with their group name ({@code fieldSet: "shared"}); the editor must
 * still classify them as rich text.</p>
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/bugs/bug-7873-shared-rich-text.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("../helpers/auth");
const { expectNoSeriousA11yViolations } = require("../helpers/a11y");

function editorSpaUrl(baseUrl, query = "") {
  const root = String(baseUrl || "").replace(/\/$/, "");
  const params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
  params.set("entry", "editor");
  return `${root}/Rhythmyx/cm/app/spa.jsp?${params.toString()}`;
}

const TYPE = {
  ContentTypeDetail: {
    name: "rffGeneric",
    fields: [
      { name: "sys_title", label: "Title:", control: "sys_EditBox" },
      {
        name: "callout",
        label: "Callout:",
        control: "sys_default_richtext_editor",
        fieldSet: "shared",
      },
      {
        name: "body",
        label: "Body:",
        control: "sys_default_richtext_editor",
        fieldSet: "shared",
      },
      { name: "legacy_notes", label: "Legacy notes:", control: "sys_eWebEditPro" },
    ],
  },
};

const FIELDS = {
  ItemEditorFields: {
    contentId: "42",
    contentType: "rffGeneric",
    name: "CI Costs",
    checkoutUser: "admin",
    revision: 1,
    fields: [
      { name: "sys_title", value: "CI Costs" },
      { name: "callout", value: "<p>Callout <b>html</b></p>" },
      { name: "body", value: "<p>Body <i>html</i></p>" },
      { name: "legacy_notes", value: "<p>Legacy <u>html</u></p>" },
    ],
  },
};

test.describe("Bug #7873 shared rich-text fields render TipTap", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(45_000);
    await loginAsAdmin(page);
  });

  test(
    "shared and legacy rich-text controls mount the TipTap editor, not a plain input",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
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
              transitionTriggers: ["Submit"],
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
      await page.route("**/services/contenttypes/**", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(TYPE),
        }),
      );
      await page.route("**/services/itemmanagement/item/fields/**", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FIELDS),
        }),
      );

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));

      for (const name of ["callout", "body", "legacy_notes"]) {
        const field = page.locator(`[data-testid="editor-field-${name}"]`);
        await expect(field, `${name} renders`).toBeVisible({ timeout: 20_000 });
        await expect(field, `${name} is html kind`).toHaveAttribute("data-editor-kind", "html");
        await expect(field, `${name} mounts TipTap`).toHaveAttribute(
          "data-editor-engine",
          "tiptap",
        );
      }
      // The plain-text title stays a single-line input: the fix must not
      // promote every field to rich text.
      await expect(page.locator('[data-testid="editor-field-sys_title"]')).toHaveAttribute(
        "data-editor-kind",
        "text",
      );
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="editor-form"]',
      });
    },
  );
});
