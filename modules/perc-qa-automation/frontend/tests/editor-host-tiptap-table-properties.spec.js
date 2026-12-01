/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * React Content Editor TipTap table-properties editing round-trip (#7450).
 *
 * <p>Proves the Tables-group properties dialog (header-row/header-column
 * scope toggles plus the summary accessible name) persists through the
 * existing {@code PUT /services/itemmanagement/item/fields/{id}} path: scope
 * lands as {@code scope="col"} on first-row headers and
 * {@code scope="row"} on first-column headers, the summary lands as the
 * table {@code aria-label}, and a reload serves the same properties back
 * (zero drift). The Vitest suite ({@code tiptapTableProperties.test.ts},
 * {@code TipTapToolbar.test.tsx}) proves the same cycle at the
 * schema/dialog level; this spec proves it live against the served SPA
 * bundle.</p>
 *
 * <p>#7479 pins the dialog Apply to its opener table: a second test opens
 * the dialog on table A, moves the caret into table B, and proves Apply
 * names only A (B keeps no {@code aria-label}).</p>
 *
 * <p>#7470 proves spanning-corner prefill honesty: enabling only the header
 * row on a full-height rowspan corner leaves the header-column toggle off,
 * and disabling the row restores body cells (no phantom row-scoped
 * corner).</p>
 *
 * <p>#7490 proves the opener pin survives mid-dialog edits: typing above
 * the opener table shifts its position, but the mapped pin still Applies
 * to the opener instead of refusing a table that still exists.</p>
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor} {@code @html} {@code @tiptap}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-tiptap-table-properties.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const {
  TEST_IDS,
  editorSpaUrl,
  isItemFieldsPutUrl,
} = require("./helpers/editor-host-html-fields");

const FIELDS = {
  ItemEditorFields: {
    contentId: "42",
    contentType: "percRichText",
    name: "Intro",
    checkoutUser: "admin",
    revision: 2,
    fields: [
      { name: "sys_title", value: "Intro" },
      { name: "text", value: "<p>Hi</p>" },
    ],
  },
};

const TYPE = {
  ContentTypeDetail: {
    name: "percRichText",
    fields: [
      { name: "sys_title", label: "Title", control: "sys_EditBox" },
      { name: "text", label: "Body", control: "sys_default_richtext_editor" },
    ],
  },
};

async function stubEditorApis(page, state, { onPut } = {}) {
  await page.route("**/services/itemmanagement/workflow/checkOut/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/rest/editor/items/**/checkout", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/rest/editor/items/**/checkin", (route) =>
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
      body: JSON.stringify({ itemId: 42, variants: [] }),
    }),
  );
  await page.route("**/services/itemmanagement/workflow/allowedWorkflows/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ choices: [] }),
    }),
  );
  await page.route("**/services/assembly/slot-relationships/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ SlotCanvas: { ownerId: 42, slots: [] } }),
    }),
  );
  await page.route("**/Assets/i.png*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
        "base64",
      ),
    }),
  );
  await page.route("**/services/contenttypes/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(TYPE),
    }),
  );
  await page.route("**/services/itemmanagement/item/fields/**", async (route) => {
    if (route.request().method() === "PUT") {
      if (typeof onPut === "function") {
        onPut(route.request());
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ItemEditorFields: {
            ...FIELDS.ItemEditorFields,
            revision: 3,
            fields: [
              { name: "sys_title", value: "Intro" },
              { name: "text", value: state.savedText },
            ],
          },
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemEditorFields: {
          ...FIELDS.ItemEditorFields,
          fields: [
            { name: "sys_title", value: "Intro" },
            { name: "text", value: state.savedText },
          ],
        },
      }),
    });
  });
}

test.describe("TipTap table-properties editing round-trip", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  function watchErrors(page) {
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() !== "error") {
        return;
      }
      const text = msg.text();
      if (/Failed to load resource/.test(text)) {
        return;
      }
      pageErrors.push(text);
    });
    return pageErrors;
  }

  test(
    "table header scope + summary persist via PUT with zero drift on reload (#7450)",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap"] },
    async ({ page }) => {
      const state = { savedText: "<p>Hi</p>" };
      const puts = [];
      const pageErrors = watchErrors(page);
      await stubEditorApis(page, state, {
        onPut: (req) => {
          puts.push(req);
          try {
            const body = JSON.parse(req.postData() || "{}");
            const payload = body.ItemEditorFields || body;
            const text = (payload.fields || []).find((f) => f.name === "text");
            if (text && typeof text.value === "string") {
              state.savedText = text.value;
            }
          } catch {
            // Keep serving the last good value on reload.
          }
        },
      });

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      const editable = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);
      await expect(editable).toContainText("Hi");
      await expect(
        page.locator('[data-testid="editor-tiptap-toolbar-text"]'),
      ).toBeVisible();

      // Insert a table (header row on, body cells plain), then open the
      // properties dialog: toggles prefill unchecked, summary empty.
      await page.locator('[data-testid="tiptap-table-insert-text"]').click();
      const table = editable.locator("table").first();
      await expect(table).toBeVisible();
      await editable.locator("td").first().click();
      await page.locator('[data-testid="tiptap-table-properties-text"]').click();
      const rowToggle = page.locator(
        '[data-testid="tiptap-table-props-header-row-text"]',
      );
      const colToggle = page.locator(
        '[data-testid="tiptap-table-props-header-col-text"]',
      );
      const summaryInput = page.locator(
        '[data-testid="tiptap-table-props-summary-text"]',
      );
      await expect(rowToggle).toBeVisible();
      // Insert ships a header row, so the row toggle prefills checked.
      await expect(rowToggle).toBeChecked();
      await expect(colToggle).not.toBeChecked();
      await expect(summaryInput).toHaveValue("");

      // Enable the header column and name the table, then apply.
      await colToggle.check();
      await summaryInput.fill("Sales by quarter");
      await page.locator('[data-testid="tiptap-table-props-apply-text"]').click();
      await expect(table).toHaveAttribute("aria-label", "Sales by quarter");
      await expect(table.locator('th[scope="col"]')).toHaveCount(3);
      await expect(table.locator('th[scope="row"]')).toHaveCount(2);

      await page.screenshot({
        path: "test-results/live-proof-7450-table-properties.png",
      });

      await page.locator(`[data-testid="${TEST_IDS.save}"]`).click();
      await expect.poll(() => puts.length).toBeGreaterThan(0);
      const putReq = puts.find((r) => isItemFieldsPutUrl(r.url()));
      expect(putReq).toBeTruthy();
      const body = JSON.parse(putReq.postData() || "{}");
      const payload = body.ItemEditorFields || body;
      const text = (payload.fields || []).find((f) => f.name === "text");
      const saved = (text && text.value) || "";
      expect(saved).toContain('aria-label="Sales by quarter"');
      expect(saved).toContain('scope="col"');
      expect(saved).toContain('scope="row"');
      await expect(page.getByText(/^Saved$/)).toBeVisible();

      // Reload: the GET now serves the last PUT value — the same scope and
      // summary must come back (zero drift).
      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);
      const reloadedTable = reloaded.locator("table").first();
      await expect(reloadedTable).toHaveAttribute(
        "aria-label",
        "Sales by quarter",
      );
      await expect(reloadedTable.locator('th[scope="col"]')).toHaveCount(3);
      await expect(reloadedTable.locator('th[scope="row"]')).toHaveCount(2);

      // Remove the summary through the dialog (empty value removes) while
      // the header toggles stay on.
      await reloaded.locator("td").first().click();
      await page.locator('[data-testid="tiptap-table-properties-text"]').click();
      await expect(summaryInput).toHaveValue("Sales by quarter");
      // The remove contract is named when a summary exists.
      await expect(
        page.getByText("Leave the summary empty to remove it."),
      ).toBeVisible();
      await summaryInput.fill("");
      await page.locator('[data-testid="tiptap-table-props-apply-text"]').click();
      await expect(reloadedTable).not.toHaveAttribute("aria-label");
      await expect(reloadedTable.locator('th[scope="col"]')).toHaveCount(3);
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: `[data-testid="${TEST_IDS.host}"]`,
      });
    },
  );

  test(
    "spanning corner prefill does not fake the other header axis (#7470)",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap"] },
    async ({ page }) => {
      const state = {
        savedText:
          '<table><tr><td rowspan="2">H</td><td>a</td></tr>' +
          "<tr><td>b</td></tr></table>",
      };
      const pageErrors = watchErrors(page);
      await stubEditorApis(page, state);

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      const editable = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);
      const table = editable.locator("table").first();
      await expect(table).toContainText("H");

      // Enable only the header row: the full-height corner scopes as a
      // column header, but the column toggle must prefill off — no
      // independently enabled column header exists below the corner.
      await editable.locator("td").first().click();
      await page.locator('[data-testid="tiptap-table-properties-text"]').click();
      const rowToggle = page.locator(
        '[data-testid="tiptap-table-props-header-row-text"]',
      );
      const colToggle = page.locator(
        '[data-testid="tiptap-table-props-header-col-text"]',
      );
      await expect(rowToggle).toBeVisible();
      await rowToggle.check();
      await page.locator('[data-testid="tiptap-table-props-apply-text"]').click();
      await expect(table.locator('th[scope="col"]')).toHaveCount(2);

      // Reopen: row reads on, column reads off. Disabling the row then
      // restores body cells instead of preserving a row-scoped corner.
      await table.locator("th").first().click();
      await page.locator('[data-testid="tiptap-table-properties-text"]').click();
      await expect(rowToggle).toBeChecked();
      await expect(colToggle).not.toBeChecked();
      await rowToggle.uncheck();
      await page.locator('[data-testid="tiptap-table-props-apply-text"]').click();
      await expect(table.locator("th")).toHaveCount(0);

      await page.screenshot({
        path: "test-results/live-proof-7470-spanning-corner.png",
      });
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: `[data-testid="${TEST_IDS.host}"]`,
      });
    },
  );

  test(
    "properties apply pins to the opener table when the caret moves (#7479)",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap"] },
    async ({ page }) => {
      const state = {
        savedText:
          "<table><tr><td>Alpha</td></tr></table>" +
          "<p>Between</p>" +
          "<table><tr><td>Beta</td></tr></table>",
      };
      const pageErrors = watchErrors(page);
      await stubEditorApis(page, state);

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      const editable = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);
      const tableA = editable.locator("table").nth(0);
      const tableB = editable.locator("table").nth(1);
      await expect(tableA).toContainText("Alpha");
      await expect(tableB).toContainText("Beta");

      // Open the properties dialog on table A, then click into table B
      // while the dialog is open (the #7479 cross-table wander).
      await tableA.locator("td").first().click();
      await page.locator('[data-testid="tiptap-table-properties-text"]').click();
      const summaryInput = page.locator(
        '[data-testid="tiptap-table-props-summary-text"]',
      );
      await expect(summaryInput).toBeVisible();
      await tableB.locator("td").first().click();
      // The dialog survives the caret move; Apply must still target A.
      await expect(summaryInput).toBeVisible();
      await summaryInput.fill("Opener name");
      await page.locator('[data-testid="tiptap-table-props-apply-text"]').click();
      await expect(tableA).toHaveAttribute("aria-label", "Opener name");
      await expect(tableB).not.toHaveAttribute("aria-label");

      await page.screenshot({
        path: "test-results/live-proof-7479-opener-pin.png",
      });
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: `[data-testid="${TEST_IDS.host}"]`,
      });
    },
  );

  test(
    "properties apply follows the opener when text is typed above it (#7490)",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap"] },
    async ({ page }) => {
      const state = {
        savedText:
          "<p>Top</p>" + "<table><tr><td>Alpha</td></tr></table>",
      };
      const pageErrors = watchErrors(page);
      await stubEditorApis(page, state);

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      const editable = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);
      const table = editable.locator("table").first();
      await expect(table).toContainText("Alpha");

      // Open the properties dialog on the table, then type at the start of
      // the paragraph above it while the dialog is open. The insert shifts
      // every position below it — the raw opener capture is stale from
      // here on, and only the mapped pin still points at the opener.
      await table.locator("td").first().click();
      await page.locator('[data-testid="tiptap-table-properties-text"]').click();
      const summaryInput = page.locator(
        '[data-testid="tiptap-table-props-summary-text"]',
      );
      await expect(summaryInput).toBeVisible();
      await editable.locator("p").first().click();
      await page.keyboard.press("Home");
      await page.keyboard.type("Lead ");
      // The dialog survives the mid-dialog edit; Apply must still name the
      // opener table instead of refusing a table that still exists.
      await expect(summaryInput).toBeVisible();
      await expect(editable.locator("p").first()).toContainText("Lead Top");
      await summaryInput.fill("Shifted name");
      await page.locator('[data-testid="tiptap-table-props-apply-text"]').click();
      await expect(table).toHaveAttribute("aria-label", "Shifted name");

      await page.screenshot({
        path: "test-results/live-proof-7490-opener-shift.png",
      });
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: `[data-testid="${TEST_IDS.host}"]`,
      });
    },
  );
});
