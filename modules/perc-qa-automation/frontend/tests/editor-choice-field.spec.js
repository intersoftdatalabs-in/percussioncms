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
 * React Content Editor choice-catalog controls (#8170):
 * {@code sys_DropDownSingle}, {@code sys_RadioButtons},
 * {@code sys_DropDownMultiple}, {@code sys_CheckBoxGroup}, and
 * {@code sys_ListBox} hydrate from the CD-07 field choice catalog and save
 * through the same fields PUT (multi values newline-joined).
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-choice-field.spec.js}</p>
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

const TYPE = {
  ContentTypeDetail: {
    name: "percChoice",
    fields: [
      { name: "sys_title", label: "Title", control: "sys_EditBox" },
      { name: "color", label: "Color", control: "sys_DropDownSingle" },
      { name: "format", label: "Format", control: "sys_RadioButtons" },
      { name: "tags", label: "Tags", control: "sys_CheckBoxGroup" },
      { name: "audience", label: "Audience", control: "sys_DropDownMultiple" },
    ],
  },
};

function catalog(entries) {
  return {
    ContentTypeFieldControlProperties: {
      properties: [],
      choices: { type: "local", entries },
    },
  };
}

const COLOR_CATALOG = catalog([
  { value: "red", label: "Red" },
  { value: "blue", label: "Blue" },
]);
const FORMAT_CATALOG = catalog([
  { value: "compact", label: "Compact" },
  { value: "full", label: "Full" },
]);
const TAGS_CATALOG = catalog([
  { value: "news", label: "News" },
  { value: "events", label: "Events" },
  { value: "sports", label: "Sports" },
]);

function fieldsPayload(color, tags, format = "compact", audience = "web") {
  return {
    ItemEditorFields: {
      contentId: "42",
      contentType: "percChoice",
      name: "Intro",
      checkoutUser: "admin",
      revision: 1,
      fields: [
        { name: "sys_title", value: "Intro" },
        { name: "color", value: color },
        { name: "format", value: format },
        { name: "tags", value: tags },
        { name: "audience", value: audience },
      ],
    },
  };
}

function wireFields(body) {
  const parsed = JSON.parse(body);
  const root = parsed.ItemEditorFields ?? parsed.itemEditorFields ?? parsed;
  const list = root.fields ?? root.Fields ?? [];
  const out = {};
  for (const row of list) {
    out[row.name ?? row.Name] = row.value ?? row.Value ?? "";
  }
  return out;
}

async function mockEditorCell(page, state) {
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
  // The workflow panel is not under test; keep it from touching the real
  // item id on a fresh cell (no fixture item 42 exists there).
  await page.route("**/services/itemmanagement/workflow/allowedWorkflows/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemWorkflowChoices: { itemId: "42", choices: [] },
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
  // One contenttypes dispatcher: the broad detail pattern would also match
  // controlProperties URLs, so a single handler routes by path instead of
  // relying on overlapping-route precedence.
  await page.route("**/services/contenttypes/**", (route) => {
    const url = route.request().url();
    const field = url.split("/fields/")[1]?.split("/")[0];
    const catalogs = {
      color: COLOR_CATALOG,
      format: FORMAT_CATALOG,
      tags: TAGS_CATALOG,
    };
    if (url.includes("/controlProperties") && field) {
      const body =
        field === "audience"
          ? { ContentTypeFieldControlProperties: { properties: [] } }
          : catalog(catalogs[field]?.ContentTypeFieldControlProperties?.choices?.entries ?? []);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(TYPE),
    });
  });
  await page.route("**/services/itemmanagement/item/fields/**", async (route) => {
    if (route.request().method() === "PUT") {
      const body = route.request().postData() || "{}";
      state.puts.push(body);
      const wired = wireFields(body);
      if (wired.color !== undefined) state.color = wired.color;
      if (wired.tags !== undefined) state.tags = wired.tags;
      if (wired.format !== undefined) state.format = wired.format;
      if (wired.audience !== undefined) state.audience = wired.audience;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(fieldsPayload(state.color, state.tags, state.format, state.audience)),
    });
  });
}

test.describe("React Content Editor choice-catalog controls", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60_000);
    await loginAsAdmin(page);
  });

  test(
    "single and multi choice load/edit/save round-trip; close does not PUT; view is read-only",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const state = { color: "red", tags: "news\nevents", format: "compact", audience: "web", puts: [] };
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
      await mockEditorCell(page, state);

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      const color = page.locator('[data-testid="editor-field-color"]');
      await expect(color).toBeVisible({ timeout: 20_000 });
      await expect(color).toHaveAttribute("data-editor-kind", "singlechoice");
      await expect(color).toHaveValue("red");
      // Radio variant renders a native radio group from the same catalog.
      const format = page.locator('[data-testid="editor-field-format"]');
      await expect(format).toHaveAttribute("data-editor-kind", "singlechoice");
      await expect(format.locator('input[value="compact"]')).toBeChecked();
      // Check-box group reflects the stored multi value. Labels scope to
      // the group container: the host wraps every row in its own label.
      const tags = page.locator('[data-testid="editor-field-tags"]');
      await expect(tags).toHaveAttribute("data-editor-kind", "multichoice");
      await expect(tags.locator('input[value="news"]')).toBeChecked();
      await expect(tags.locator('input[value="sports"]')).not.toBeChecked();
      // Catalog-less dropdown falls back to a free-text input.
      const audience = page.locator('[data-testid="editor-field-audience"]');
      await expect(audience).toHaveAttribute("data-choice-fallback", "textarea");

      // Close without saving writes nothing.
      page.once("dialog", (dialog) => dialog.accept());
      await page.locator('[data-testid="editor-close"]').click();
      await page.waitForTimeout(300);
      expect(state.puts).toEqual([]);

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      const again = page.locator('[data-testid="editor-field-color"]');
      await expect(again).toBeVisible({ timeout: 20_000 });
      await again.selectOption("blue");
      await tags.locator('input[value="sports"]').check();
      await page.locator('[data-testid="editor-save"]').click();
      await expect.poll(() => state.puts.length).toBeGreaterThan(0);
      const wired = wireFields(state.puts[0]);
      expect(wired.color).toBe("blue");
      expect(wired.tags).toBe("news\nevents\nsports");

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      const reopened = page.locator('[data-testid="editor-field-color"]');
      await expect(reopened).toBeVisible({ timeout: 20_000 });
      await expect(reopened).toHaveValue("blue");
      await expect(tags.locator('input[value="sports"]')).toBeChecked();
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="editor-form"]',
      });

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=view"));
      const viewColor = page.locator('[data-testid="editor-field-color"]');
      await expect(viewColor).toBeVisible({ timeout: 20_000 });
      await expect(viewColor).toBeDisabled();
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "each choice catalog loads once per editor open",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const state = { color: "red", tags: "news", format: "compact", audience: "web", puts: [] };
      await mockEditorCell(page, state);
      const catalogGets = [];
      page.on("request", (request) => {
        if (request.url().includes("/controlProperties")) {
          catalogGets.push(request.url());
        }
      });
      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator('[data-testid="editor-field-color"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="editor-field-tags"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect.poll(() => catalogGets.length).toBeGreaterThanOrEqual(4);
      const perField = {};
      for (const url of catalogGets) {
        const field = url.split("/fields/")[1]?.split("/")[0];
        perField[field] = (perField[field] ?? 0) + 1;
      }
      expect(perField).toEqual({ color: 1, format: 1, tags: 1, audience: 1 });
    },
  );
});
