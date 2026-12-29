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
 * React Content Editor complex child fieldsets (#8202, parent #4530):
 * repeatable child-table rows render from {@code childFieldSets} +
 * fieldSet-scoped schema columns, and add/edit/reorder/delete round-trip
 * through the fields PUT with server row ids preserved.
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-child-table.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const {
  editorSpaUrl,
} = require("./helpers/editor-host-save-fields");

const TYPE = {
  ContentTypeDetail: {
    name: "percChoice",
    fields: [
      { name: "sys_title", label: "Title", control: "sys_EditBox" },
      {
        name: "speaker_name",
        label: "Speaker",
        control: "sys_EditBox",
        fieldSet: "speakers",
      },
      {
        name: "speaker_role",
        label: "Role",
        control: "sys_EditBox",
        fieldSet: "speakers",
      },
    ],
    childFieldSets: ["speakers"],
  },
};

function tablePayload(rows) {
  return {
    ItemEditorFields: {
      contentId: "42",
      contentType: "percChoice",
      name: "Intro",
      checkoutUser: "admin",
      revision: 1,
      fields: [{ name: "sys_title", value: "Intro" }],
      childTables: [{ name: "speakers", displayName: "Speakers", rows }],
    },
  };
}

function storedRows() {
  return [
    {
      rowId: 7,
      fields: [
        { name: "speaker_name", value: "Ada" },
        { name: "speaker_role", value: "Keynote" },
      ],
    },
    {
      rowId: 9,
      fields: [
        { name: "speaker_name", value: "Grace" },
        { name: "speaker_role", value: " Admiral " },
      ],
    },
  ];
}

/**
 * In-memory child-table server: applies PUT rows (insert/update/delete in
 * payload order, assigning row ids to new rows) and serves the stored rows
 * on GET so reload verification is meaningful.
 */
function childTableCell(page, state) {
  return page.route("**/services/itemmanagement/item/fields/**", async (route) => {
    if (route.request().method() === "PUT") {
      const body = JSON.parse(route.request().postData() || "{}");
      const root = body.ItemEditorFields ?? body.itemEditorFields ?? body;
      state.puts.push(root);
      const tables = root.childTables ?? root.ChildTables ?? [];
      const table = tables.find((entry) => (entry.name ?? entry.Name) === "speakers");
      if (table) {
        const rows = table.rows ?? table.Rows ?? [];
        state.rows = rows.map((row) => {
          const rowId = row.rowId ?? row.RowId;
          const cells = row.fields ?? row.Fields ?? [];
          return {
            rowId:
              typeof rowId === "number" && rowId > 0 ? rowId : state.nextRowId++,
            fields: cells.map((cell) => ({
              name: cell.name ?? cell.Name,
              value: cell.value ?? cell.Value ?? "",
            })),
          };
        });
      }
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(tablePayload(state.rows)),
    });
  });
}

async function stubEditorApis(page, state) {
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
  await page.route("**/services/contenttypes/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(TYPE),
    }),
  );
  await childTableCell(page, state);
}

function cell(page, table, index, field) {
  return page.locator(`[data-testid="editor-field-child:${table}:${index}:${field}"]`);
}

const NUL_VALUE = `bad${String.fromCharCode(0)}cell`;

/**
 * Controlled input update, including U+0000. Code points cross the Playwright
 * bridge as numbers so a NUL is not dropped by JSON transport (same helper
 * shape as editor-host-table-nul.spec.js and editor-host-text-nul.spec.js).
 *
 * @param {import("@playwright/test").Locator} locator
 * @param {string} value
 */
async function setInputValue(locator, value) {
  const codes = Array.from(value, (ch) => ch.codePointAt(0));
  await locator.evaluate((el, payload) => {
    const next = String.fromCodePoint(...payload);
    const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value");
    if (!proto || typeof proto.set !== "function") {
      throw new Error("input value setter missing");
    }
    const previous = el.value;
    proto.set.call(el, next);
    const tracker = el._valueTracker;
    if (tracker) {
      tracker.setValue(previous);
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, codes);
}

test.describe("React Content Editor child tables", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60_000);
    await loginAsAdmin(page);
  });

  test(
    "child rows load, edit, add, reorder, and delete through the fields PUT",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const state = { rows: storedRows(), nextRowId: 100, puts: [] };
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
      await stubEditorApis(page, state);

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      const childTable = page.locator('[data-testid="editor-child-table-speakers"]');
      await expect(childTable).toBeVisible({
        timeout: 20_000,
      });
      // Grid a11y (#9374): named table, scoped column headers, row-numbered cells.
      await expect(childTable.locator("table")).toHaveAttribute("aria-label", "Speakers");
      expect(await childTable.locator('thead th[scope="col"]').count()).toBeGreaterThanOrEqual(2);
      await expect(cell(page, "speakers", 0, "speaker_name")).toHaveAttribute(
        "aria-label",
        /^.+ 1$/,
      );
      await expect(cell(page, "speakers", 0, "speaker_name")).toHaveValue("Ada");
      await expect(cell(page, "speakers", 1, "speaker_name")).toHaveValue("Grace");

      // Edit a cell and save: PUT keeps row ids and order.
      await cell(page, "speakers", 0, "speaker_role").fill("Opening");
      await page.locator('[data-testid="editor-save"]').click();
      await expect.poll(() => state.puts.length).toBeGreaterThan(0);
      expect(state.puts[0].childTables[0].rows[0].rowId).toBe(7);
      expect(state.puts[0].childTables[0].rows[0].fields).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: "speaker_role", value: "Opening" }),
        ]),
      );

      // Reload shows the saved value.
      await page.reload();
      await expect(cell(page, "speakers", 0, "speaker_role")).toHaveValue("Opening", {
        timeout: 20_000,
      });

      // Add a row: PUT omits the row id, the echo assigns one.
      await page.locator('[data-testid="editor-child-add-speakers"]').click();
      await cell(page, "speakers", 2, "speaker_name").fill("Hopper");
      await page.locator('[data-testid="editor-save"]').click();
      await expect.poll(() => state.puts.length).toBe(2);
      const added = state.puts[1].childTables[0].rows[2];
      expect(added.rowId).toBeUndefined();
      expect(added.fields).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: "speaker_name", value: "Hopper" }),
        ]),
      );

      // Reload shows the assigned row id; move it above the first row.
      await page.reload();
      await expect(cell(page, "speakers", 2, "speaker_name")).toHaveValue("Hopper", {
        timeout: 20_000,
      });
      await page.locator('[data-testid="editor-child-up-speakers-2"]').click();
      await page.locator('[data-testid="editor-child-up-speakers-1"]').click();
      await expect(cell(page, "speakers", 0, "speaker_name")).toHaveValue("Hopper");
      await page.locator('[data-testid="editor-save"]').click();
      await expect.poll(() => state.puts.length).toBe(3);
      expect(
        state.puts[2].childTables[0].rows.map((row) =>
          row.fields.find((entry) => entry.name === "speaker_name")?.value,
        ),
      ).toEqual(["Hopper", "Ada", "Grace"]);

      // Reload keeps the new order; delete the middle row.
      await page.reload();
      await expect(cell(page, "speakers", 0, "speaker_name")).toHaveValue("Hopper", {
        timeout: 20_000,
      });
      await page.locator('[data-testid="editor-child-remove-speakers-1"]').click();
      await page.locator('[data-testid="editor-save"]').click();
      await expect.poll(() => state.puts.length).toBe(4);
      expect(state.puts[3].childTables[0].rows).toHaveLength(2);

      // Reload confirms the delete persisted.
      await page.reload();
      await expect(cell(page, "speakers", 0, "speaker_name")).toHaveValue("Hopper", {
        timeout: 20_000,
      });
      await expect(cell(page, "speakers", 1, "speaker_name")).toHaveValue("Grace");
      await expect(cell(page, "speakers", 2, "speaker_name")).toHaveCount(0);
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="editor-child-table-speakers"]',
      });
    },
  );

  test(
    "child NUL cell blocks save with an inline error",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const state = { rows: storedRows(), nextRowId: 100, puts: [] };
      await stubEditorApis(page, state);
      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator('[data-testid="editor-child-table-speakers"]')).toBeVisible({
        timeout: 20_000,
      });
      await setInputValue(cell(page, "speakers", 0, "speaker_name"), NUL_VALUE);
      await page.locator('[data-testid="editor-save"]').click();
      await expect(
        page.locator('[data-testid="editor-field-error-child:speakers:0:speaker_name"]'),
      ).toBeVisible();
      expect(state.puts).toEqual([]);
    },
  );
});
