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
 * React Content Editor child-table companions (#8300, parent #4530):
 * autosave draft mirror/restore, review drawer child rows with revert,
 * save-blocking required child columns, and the advisory async cell check.
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-child-table-companions.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { editorSpaUrl } = require("./helpers/editor-host-save-fields");

const BASE_SCHEMA = [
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
];

const REQUIRED_SCHEMA = BASE_SCHEMA.map((field) =>
  field.name === "speaker_name" ? { ...field, required: true } : field,
);

const NUMBER_SCHEMA = [
  ...BASE_SCHEMA,
  {
    name: "seats",
    label: "Seats",
    control: "sys_Number",
    dataType: "integer",
    fieldSet: "speakers",
    controlProperties: [
      { name: "minimum", value: "0" },
      { name: "maximum", value: "10" },
    ],
  },
];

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
 * Stub the editor APIs with an in-memory child-table server. The validate
 * path shares the {@code fields/**} prefix, so it is dispatched first.
 */
async function stubEditorApis(
  page,
  state,
  { schema = BASE_SCHEMA, validateHandler } = {},
) {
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
      body: JSON.stringify({
        ContentTypeDetail: {
          name: "percChoice",
          fields: schema,
          childFieldSets: ["speakers"],
        },
      }),
    }),
  );
  await page.route("**/services/itemmanagement/item/fields/**", async (route) => {
    const url = route.request().url();
    if (url.includes("/fields/validate/")) {
      if (validateHandler) {
        await validateHandler(route);
        return;
      }
      let field = {};
      try {
        field = JSON.parse(route.request().postData() || "{}");
      } catch {
        field = {};
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ItemEditorField: field }),
      });
      return;
    }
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

function cell(page, table, index, field) {
  return page.locator(`[data-testid="editor-field-child:${table}:${index}:${field}"]`);
}

function editorEntryUrl() {
  return editorSpaUrl(BASE_URL, "contentId=42&mode=edit");
}

function consoleOn(page, pageErrors) {
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    if (text.includes("Failed to load resource")) {
      return;
    }
    pageErrors.push(text);
  });
}

test.describe("React Content Editor child-table companions", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60_000);
    await loginAsAdmin(page);
  });

  test(
    "autosave persists the child-table draft and restore rehydrates the grid",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const pageErrors = [];
      consoleOn(page, pageErrors);
      const state = { rows: storedRows(), nextRowId: 100, puts: [] };
      await stubEditorApis(page, state);
      await page.goto(editorEntryUrl());
      await expect(cell(page, "speakers", 0, "speaker_name")).toHaveValue("Ada", {
        timeout: 20_000,
      });

      await cell(page, "speakers", 0, "speaker_name").fill("Ada Draft");
      await expect
        .poll(async () =>
          page.evaluate(() => {
            const raw = window.localStorage.getItem("perc-editor-autosave-42");
            if (!raw) {
              return null;
            }
            try {
              const parsed = JSON.parse(raw);
              const table = parsed.childTables?.[0];
              return table?.rows?.[0]?.cells?.speaker_name ?? null;
            } catch {
              return null;
            }
          }),
        )
        .toBe("Ada Draft");

      // Re-open the entry so the SPA boots from the stored draft (#6076).
      await page.goto(editorEntryUrl());
      await expect(cell(page, "speakers", 0, "speaker_name")).toHaveValue("Ada", {
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="editor-autosave-notice"]')).toBeVisible();
      await page.locator('[data-testid="editor-autosave-restore"]').click();
      await expect(cell(page, "speakers", 0, "speaker_name")).toHaveValue(
        "Ada Draft",
      );
      expect(state.puts).toEqual([]);
      await expect(page.locator('[data-testid="editor-autosave-notice"]')).toHaveCount(0);
      // C5 live-proof capture from the passing autosave-restore run (#8300).
      await page.screenshot({
        path: "test-results/live-proof-8300-child-table-autosave.png",
        fullPage: true,
      });
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "review drawer lists child row edits, additions, and deletions and reverts them",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const pageErrors = [];
      consoleOn(page, pageErrors);
      const state = { rows: storedRows(), nextRowId: 100, puts: [] };
      await stubEditorApis(page, state);
      await page.goto(editorEntryUrl());
      await expect(cell(page, "speakers", 0, "speaker_name")).toHaveValue("Ada", {
        timeout: 20_000,
      });

      await cell(page, "speakers", 0, "speaker_name").fill("Ada Draft");
      await page.locator('[data-testid="editor-child-add-speakers"]').click();
      await cell(page, "speakers", 2, "speaker_name").fill("Hopper");
      await page.locator('[data-testid="editor-child-remove-speakers-1"]').click();

      await page.locator('[data-testid="editor-review-open"]').click();
      await expect(page.locator('[data-testid="editor-review-drawer"]')).toBeVisible();
      const childRows = page.locator(
        '[data-testid^="editor-review-row-child-review:"]',
      );
      await expect(childRows).toHaveCount(3);
      const editRow = page.locator(
        '[data-testid^="editor-review-row-child-review:edit:"]',
      );
      await expect(editRow).toContainText("Speakers row 1: Speaker");
      await expect(editRow).toContainText("Ada");
      await expect(editRow).toContainText("Ada Draft");
      const addRow = page.locator(
        '[data-testid^="editor-review-row-child-review:add:"]',
      );
      await expect(addRow).toContainText("(new row)");
      await expect(addRow).toContainText("Speaker: Hopper");
      const removeRow = page.locator(
        '[data-testid^="editor-review-row-child-review:remove:"]',
      );
      await expect(removeRow).toContainText("(removed)");
      await expect(removeRow).toContainText("Speaker: Grace");
      // C5 live-proof capture from the passing review-drawer run (#8300).
      await page.screenshot({
        path: "test-results/live-proof-8300-child-table-review.png",
        fullPage: true,
      });

      await editRow.locator("button").click();
      await expect(cell(page, "speakers", 0, "speaker_name")).toHaveValue("Ada");
      await expect(editRow).toHaveCount(0);
      expect(state.puts).toEqual([]);
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "required child column blocks save until filled",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const pageErrors = [];
      consoleOn(page, pageErrors);
      const state = { rows: storedRows(), nextRowId: 100, puts: [] };
      await stubEditorApis(page, state, { schema: REQUIRED_SCHEMA });
      await page.goto(editorEntryUrl());
      await expect(cell(page, "speakers", 0, "speaker_name")).toHaveValue("Ada", {
        timeout: 20_000,
      });

      await cell(page, "speakers", 0, "speaker_name").fill("");
      await page.locator('[data-testid="editor-save"]').click();
      await expect(
        page.locator('[data-testid="editor-field-error-child:speakers:0:speaker_name"]'),
      ).toBeVisible();
      await expect(page.locator('[data-testid="editor-field-error-summary"]')).toBeVisible();
      expect(state.puts).toEqual([]);

      await cell(page, "speakers", 0, "speaker_name").fill("Ada");
      await page.locator('[data-testid="editor-save"]').click();
      await expect.poll(() => state.puts.length).toBeGreaterThan(0);
      expect(state.puts[0].childTables[0].rows[0].fields).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: "speaker_name", value: "Ada" }),
        ]),
      );
      await expect(
        page.locator('[data-testid="editor-field-error-child:speakers:0:speaker_name"]'),
      ).toHaveCount(0);
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "async cell check rejects without saving and clears once corrected",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const pageErrors = [];
      consoleOn(page, pageErrors);
      const validatePosts = [];
      const state = { rows: storedRows(), nextRowId: 100, puts: [] };
      await stubEditorApis(page, state, {
        schema: NUMBER_SCHEMA,
        validateHandler: async (route) => {
          const payload = JSON.parse(route.request().postData() || "{}");
          validatePosts.push(payload);
          const numeric = Number(payload.value);
          if (
            String(payload.value).trim() !== "" &&
            (!Number.isFinite(numeric) || numeric < 0 || numeric > 10)
          ) {
            await route.fulfill({
              status: 400,
              contentType: "text/plain",
              body: "Field 'seats' is outside the allowed range.",
            });
            return;
          }
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              ItemEditorField: { name: payload.name, value: payload.value },
            }),
          });
        },
      });
      await page.goto(editorEntryUrl());
      await expect(cell(page, "speakers", 0, "seats")).toBeVisible({
        timeout: 20_000,
      });

      await cell(page, "speakers", 0, "seats").fill("99");
      await expect(
        page.locator('[data-testid="editor-field-error-child:speakers:0:seats"]'),
      ).toContainText(/outside the allowed range/i, { timeout: 15_000 });
      await expect.poll(() => validatePosts.length).toBeGreaterThan(0);
      expect(validatePosts[0].name).toBe("seats");
      expect(validatePosts[0].dataType).toBe("integer");
      expect(Object.prototype.hasOwnProperty.call(validatePosts[0], "key")).toBe(false);
      expect(state.puts).toEqual([]);

      const checksAfterReject = validatePosts.length;
      await cell(page, "speakers", 0, "seats").fill("5");
      await expect
        .poll(() => validatePosts.length)
        .toBeGreaterThan(checksAfterReject);
      await expect(
        page.locator('[data-testid="editor-field-error-child:speakers:0:seats"]'),
      ).toHaveCount(0);
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );
});
