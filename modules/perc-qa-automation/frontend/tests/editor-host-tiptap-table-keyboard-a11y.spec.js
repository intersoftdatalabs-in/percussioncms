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
 * React Content Editor TipTap table keyboard-a11y (#7394, epic #5622).
 *
 * <p>Closes the spike #4717 section 7 known gap the toolbar + plugin-dialog
 * a11y slices (#6588/#6589) left open: tables had structural round-trip
 * proof (#7393) and a single-step Tab/Shift+Tab check, but no full
 * keyboard-authoring contract. This spec proves the whole contract live on
 * the H2 QA cell against the served SPA bundle:</p>
 *
 * <ul>
 *   <li>Tab walks a 3x3 parity table in row-major order (all 9 stops) and
 *   Shift+Tab walks back — focus never leaves the ProseMirror surface
 *   mid-table — and every stop paints the landed cell with the #7403
 *   active-cell highlight, so no stop is caret-only.</li>
 *   <li>A keyboard cell-range selection (Shift+Arrow at the cell edge)
 *   carries the {@code selectedCell} hook with the #7394 visible overlay
 *   (relative positioning + blue tint), so spanning cells is never
 *   caret-only.</li>
 *   <li>The toolbar Tables group stays reachable by keyboard from inside a
 *   table (row/column controls enable; arrows land on them) and keeps its
 *   translated accessible name.</li>
 *   <li>A table-bearing document passes the axe gate, and the header row
 *   renders native {@code <th>} cells — the toolkit-provided screen-reader
 *   row/column position announcements.</li>
 * </ul>
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor} {@code @html} {@code @tiptap} {@code @a11y}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-tiptap-table-keyboard-a11y.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const {
  TEST_IDS,
  editorSpaUrl,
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

async function stubEditorApis(page) {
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
  await page.route("**/services/contenttypes/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(TYPE),
    }),
  );
  await page.route("**/services/itemmanagement/item/fields/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(FIELDS),
    });
  });
}

async function openEditorWithTable(page) {
  await stubEditorApis(page);
  await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
  await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
    timeout: 20_000,
  });
  const editable = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);
  await expect(editable).toContainText("Hi");
  await page.locator('[data-testid="tiptap-table-insert-text"]').click();
  const table = editable.locator("table").first();
  await expect(table).toBeVisible({ timeout: 10_000 });
  await expect(editable.locator("tr")).toHaveCount(3);
  return { editable, table };
}

/**
 * Row-major position of the current cell selection: [row, col] of the
 * closest td/th around the DOM selection anchor, or null outside a table.
 */
async function selectedCellPosition(page) {
  return page.evaluate(() => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
      return null;
    }
    const node = sel.anchorNode;
    const el =
      node.nodeType === 3 ? node.parentElement : node;
    const cell = el?.closest("td, th") ?? null;
    const row = cell?.parentElement ?? null;
    const table = row?.parentElement?.closest("table") ?? null;
    if (!cell || !row || !table) {
      return null;
    }
    const rows = Array.from(table.querySelectorAll("tr"));
    return [rows.indexOf(row), Array.from(row.children).indexOf(cell)];
  });
}

async function activeElementInsideEditable(page) {
  return page.evaluate(
    (testId) =>
      !!document.activeElement?.closest(`[data-testid="${testId}"]`),
    TEST_IDS.fieldText,
  );
}

/** Visible-selection proof for the keyboard cell-range selection (#7394 overlay). */
async function selectedCellHighlight(page, expectedCount) {
  return page.evaluate((count) => {
    const cells = Array.from(
      document.querySelectorAll(
        '[data-testid="editor-field-text"] .selectedCell',
      ),
    );
    if (cells.length !== count) {
      return { present: false, count: cells.length };
    }
    const style = window.getComputedStyle(cells[0]);
    const after = window.getComputedStyle(cells[0], "::after");
    return {
      present: true,
      count: cells.length,
      tag: cells[0].tagName,
      position: style.position,
      afterBackground: after.backgroundColor,
    };
  }, expectedCount);
}

/** Caret-cell highlight proof for Tab-traversal stops (#7403). */
async function caretCellHighlight(page) {
  return page.evaluate(() => {
    const cells = Array.from(
      document.querySelectorAll(
        '[data-testid="editor-field-text"] .caretCell',
      ),
    );
    if (cells.length !== 1) {
      return { present: false, count: cells.length };
    }
    const style = window.getComputedStyle(cells[0]);
    const after = window.getComputedStyle(cells[0], "::after");
    return {
      present: true,
      count: cells.length,
      tag: cells[0].tagName,
      position: style.position,
      afterBackground: after.backgroundColor,
    };
  });
}

/** Every Tab/Shift+Tab stop must paint the landed cell, not just the caret. */
async function expectCaretCellStop(page, step) {
  const caret = await caretCellHighlight(page);
  expect(caret.present, `caret-cell highlight missing at stop ${step}`).toBe(true);
  expect(caret.position).toBe("relative");
  expect(caret.afterBackground).toContain("37, 99, 235");
}

test.describe("TipTap table keyboard-a11y (#7394, active-cell #7403)", () => {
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
    "Tab walks the full 3x3 table in row-major order with an active-cell highlight per stop; keyboard cell-range selection shows the visible highlight",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap", "@a11y"] },
    async ({ page }) => {
      const pageErrors = watchErrors(page);
      const { editable } = await openEditorWithTable(page);
      await editable.locator("th").first().click();

      const expected = [
        [0, 0],
        [0, 1],
        [0, 2],
        [1, 0],
        [1, 1],
        [1, 2],
        [2, 0],
        [2, 1],
        [2, 2],
      ];
      // The click lands the caret in (0,0) on the pristine table (no
      // cell-range selection active, so no drag path); each Tab must
      // advance exactly one stop in row-major order without leaving the
      // editor surface.
      for (let step = 0; step < expected.length; step += 1) {
        expect(await selectedCellPosition(page)).toEqual(expected[step]);
        expect(
          await activeElementInsideEditable(page),
          `focus left the editor at stop ${step}`,
        ).toBe(true);
        // #7403: the landed cell carries the active-cell highlight
        // alongside the caret — no stop is caret-only.
        await expectCaretCellStop(page, step);
        if (step < expected.length - 1) {
          await page.keyboard.press("Tab");
        }
      }

      // Shift+Tab walks the same stops back to the header row start.
      for (let step = expected.length - 1; step > 0; step -= 1) {
        await page.keyboard.press("Shift+Tab");
        expect(await selectedCellPosition(page)).toEqual(expected[step - 1]);
        expect(await activeElementInsideEditable(page)).toBe(true);
        await expectCaretCellStop(page, step - 1);
      }

      // Keyboard cell-range selection last, on the still-empty (0,0) cell:
      // the caret is trivially at the cell edge, so Shift+Right grows a
      // real CellSelection and the #7394 overlay must paint on both cells.
      // Asserted last so no re-collapse click is needed afterwards
      // (clicking into an active CellSelection can take the cell-drag path
      // instead of collapsing, which desyncs the walk).
      expect(await selectedCellPosition(page)).toEqual([0, 0]);
      const preCount = await page.evaluate(
        () =>
          document.querySelectorAll(
            '[data-testid="editor-field-text"] .selectedCell',
          ).length,
      );
      expect(preCount).toBe(0);
      await page.keyboard.press("Shift+ArrowRight");
      const highlight = await selectedCellHighlight(page, 2);
      expect(highlight.present).toBe(true);
      expect(highlight.position).toBe("relative");
      expect(highlight.afterBackground).toContain("37, 99, 235");
      await page.screenshot({
        path: "test-results/live-proof-7394-table-keyboard-a11y.png",
      });
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "toolbar Tables group is reachable by keyboard from inside a table",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap", "@a11y"] },
    async ({ page }) => {
      const pageErrors = watchErrors(page);
      const { editable } = await openEditorWithTable(page);
      await editable.locator("td").first().click();
      const bar = page.locator('[data-testid="editor-tiptap-toolbar-text"]');

      // Inside a table the row/column controls enable (outside a table only
      // table-insert is enabled) — arrow keys must reach them.
      await expect(
        bar.getByTestId("tiptap-table-add-row-text"),
      ).toBeEnabled();
      await expect(
        bar.getByTestId("tiptap-table-add-col-text"),
      ).toBeEnabled();
      await expect(
        bar.getByTestId("tiptap-table-delete-text"),
      ).toBeEnabled();
      await bar.getByTestId("tiptap-table-insert-text").focus();
      await page.keyboard.press("ArrowRight");
      const focused = await page.evaluate(
        () => document.activeElement?.getAttribute("data-testid") ?? null,
      );
      expect(focused).toBe("tiptap-table-add-row-text");

      // The Tables group keeps its translated accessible name.
      const names = await bar.evaluate((root) =>
        Array.from(root.children)
          .filter((el) => el.getAttribute("role") === "group")
          .map((el) => el.getAttribute("aria-label")),
      );
      expect(names).toContain("Tables");
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "table-bearing document passes the axe gate with native header semantics",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap", "@a11y"] },
    async ({ page }) => {
      const pageErrors = watchErrors(page);
      const { editable } = await openEditorWithTable(page);
      await editable.locator("th").first().click();
      await page.keyboard.type("Name");
      // Header row cells render as native <th>: the toolkit-provided
      // screen-reader row/column position announcements.
      await expect(editable.locator("th")).toHaveCount(3);
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="editor-tiptap-text"]',
      });
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );
});
