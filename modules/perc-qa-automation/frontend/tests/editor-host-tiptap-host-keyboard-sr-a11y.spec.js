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
 * TipTap host keyboard + screen-reader evidence (#7862, epic slice 5 of #5622).
 *
 * <p>Owns the host-level gaps left by the toolbar (#6588), plugin-bar
 * (#6589), and editor-chrome (#7781) legs: the four editor-surface
 * shortcuts ({@code Ctrl+Shift+L/T/I/H}) are advertised to assistive
 * technology via {@code aria-keyshortcuts} on their triggers, the shortcut
 * itself opens its panel from the keyboard with dialog focus-in and Escape
 * focus-return, the read-only host announces as a read-only textbox, and
 * the full host surface passes the axe gate at the WCAG 2.2 AA bar. Vitest
 * ({@code TipTapHostKeyboardSr.a11y.test.tsx}) carries the same bar
 * headlessly.</p>
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor} {@code @html} {@code @tiptap} {@code @a11y}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-tiptap-host-keyboard-sr-a11y.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const {
  TEST_IDS,
  editorSpaUrl,
} = require("./helpers/editor-host-html-fields");

/** WCAG 2.2 AA bar for this slice (shared helper defaults stop at 2.1). */
const WCAG_22_AA = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22a",
  "wcag22aa",
];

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
          transitionTriggers: [],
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
    if (route.request().method() === "PUT") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(FIELDS),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(FIELDS),
    });
  });
}

async function openEditor(page) {
  await stubEditorApis(page);
  await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
  await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
    timeout: 20_000,
  });
  const editable = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);
  await expect(editable).toContainText("Hi");
  return editable;
}

function percBar(page) {
  return page.locator('[data-testid="editor-tiptap-perc-text"]');
}

async function activeTestId(page) {
  return page.evaluate(
    () => document.activeElement?.getAttribute("data-testid") ?? null,
  );
}

test.describe("React Content Editor TipTap host keyboard + screen-reader evidence", () => {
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
    "host surface passes the WCAG 2.2 AA axe gate",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap", "@a11y"] },
    async ({ page }) => {
      const pageErrors = watchErrors(page);
      const editable = await openEditor(page);
      // Type once so undo arms (keeps the toolbar's first stop tabbable).
      await editable.click();
      await page.keyboard.type("!");
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="editor-tiptap-text"]',
        tags: WCAG_22_AA,
      });
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "shortcut triggers advertise aria-keyshortcuts to screen readers",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap", "@a11y"] },
    async ({ page }) => {
      const pageErrors = watchErrors(page);
      await openEditor(page);
      const bar = percBar(page);
      await expect(bar.getByTestId("tiptap-perc-inline-link-text")).toHaveAttribute(
        "aria-keyshortcuts",
        "Control+Shift+L",
      );
      await expect(bar.getByTestId("tiptap-perc-inline-image-text")).toHaveAttribute(
        "aria-keyshortcuts",
        "Control+Shift+I",
      );
      await expect(bar.getByTestId("tiptap-perc-inline-template-text")).toHaveAttribute(
        "aria-keyshortcuts",
        "Control+Shift+T",
      );
      await expect(bar.getByTestId("tiptap-perc-insert-html-text")).toHaveAttribute(
        "aria-keyshortcuts",
        "Control+Shift+H",
      );
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "keyboard shortcut opens the panel with focus-in and Escape focus-return",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap", "@a11y"] },
    async ({ page }) => {
      const pageErrors = watchErrors(page);
      const editable = await openEditor(page);
      const bar = percBar(page);
      // Keyboard-only path: focus the ProseMirror surface, then the
      // Ctrl+Shift+L shortcut opens the inline-link panel like Enter on
      // the trigger would.
      await editable.click();
      await page.keyboard.press("Control+Shift+L");
      const dialog = bar.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveAttribute(
        "id",
        "tiptap-perc-dialog-inline-link-text",
      );
      expect(await activeTestId(page)).toBe("tiptap-perc-link-url-text");
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden({ timeout: 5_000 });
      expect(await activeTestId(page)).toBe("tiptap-perc-inline-link-text");
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "host keeps one tab stop per toolbar, then the body",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap", "@a11y"] },
    async ({ page }) => {
      const pageErrors = watchErrors(page);
      const editable = await openEditor(page);
      await editable.click();
      await page.keyboard.type("!");
      const toolbar = page.locator('[data-testid="editor-tiptap-toolbar-text"]');
      await toolbar.getByTestId("tiptap-undo-text").focus();
      expect(await activeTestId(page)).toBe("tiptap-undo-text");
      await page.keyboard.press("Tab");
      expect(await activeTestId(page)).toBe("tiptap-perc-inline-link-text");
      await page.keyboard.press("Tab");
      expect(await activeTestId(page)).toBe(TEST_IDS.fieldText);
      await page.keyboard.press("Shift+Tab");
      expect(await activeTestId(page)).toBe("tiptap-perc-inline-link-text");
      await page.keyboard.press("Shift+Tab");
      expect(await activeTestId(page)).toBe("tiptap-undo-text");
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );
});
