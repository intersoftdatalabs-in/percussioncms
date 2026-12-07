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
 * TipTap editor-chrome a11y evidence (#7781, epic slice 4 of #5622).
 *
 * <p>Owns the gaps left by the parity-toolbar (#6588) and plugin-bar
 * (#6589) surfaces: keyboard-only content-picker flows (browse, search,
 * and pick through focus + Enter, never a mouse click), screen-reader
 * smoke for the save-blocked error summary over the existing aria wiring
 * (the summary region and every inline error are {@code role="alert"};
 * invalid controls point at the live message with
 * {@code aria-describedby}), and the Tab focus order through the full
 * editor chrome (parity toolbar, Percussion bar, ProseMirror body). The
 * axe gate runs at the WCAG 2.2 AA bar (explicit tags over the shared
 * helper default); Vitest
 * ({@code TipTapEditorChrome.a11y.test.tsx}) carries the same bar
 * headlessly.</p>
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor} {@code @html} {@code @tiptap} {@code @a11y}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-tiptap-editor-chrome-a11y.spec.js}</p>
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

const REQUIRED_FIELDS = {
  ItemEditorFields: {
    contentId: "42",
    contentType: "percRichText",
    name: "Intro",
    checkoutUser: "admin",
    revision: 2,
    fields: [
      { name: "sys_title", value: "Intro" },
      { name: "body", value: "" },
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

const REQUIRED_TYPE = {
  ContentTypeDetail: {
    name: "percRichText",
    fields: [
      { name: "sys_title", label: "Title", control: "sys_EditBox" },
      {
        name: "body",
        label: "Body",
        control: "sys_default_richtext_editor",
        dataType: "text",
        required: true,
      },
    ],
  },
};

const BROWSE_CHILDREN = {
  PathItem: [
    { id: "9", name: "News", path: "/Sites/News/", type: "folder" },
    { id: "77", name: "About", path: "/Sites/About", type: "page" },
  ],
};

const LINK_PREVIEW = {
  InlineRenderLink: {
    sys_dependentid: 77,
    sys_dependentvariantid: 512,
    url: "/Sites/About",
    title: "About us",
  },
};

async function stubEditorApis(page, { fields = FIELDS, type = TYPE } = {}) {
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
      body: JSON.stringify(type),
    }),
  );
  await page.route("**/services/itemmanagement/item/fields/**", async (route) => {
    if (route.request().method() === "PUT") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(fields),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(fields),
    });
  });
  await page.route("**/services/pathmanagement/path/folder/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(BROWSE_CHILDREN),
    }),
  );
  await page.route("**/services/pagemanagement/renderlink/preview/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(LINK_PREVIEW),
    }),
  );
}

async function openEditor(page) {
  await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
  await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
    timeout: 20_000,
  });
  const editable = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);
  await expect(editable).toContainText("Hi");
  return editable;
}

function toolbar(page) {
  return page.locator('[data-testid="editor-tiptap-toolbar-text"]');
}

function percBar(page) {
  return page.locator('[data-testid="editor-tiptap-perc-text"]');
}

async function activeTestId(page) {
  return page.evaluate(
    () => document.activeElement?.getAttribute("data-testid") ?? null,
  );
}

test.describe("React Content Editor TipTap editor-chrome a11y evidence", () => {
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
    "picker surface passes the WCAG 2.2 AA axe gate with the picker open",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap", "@a11y"] },
    async ({ page }) => {
      const pageErrors = watchErrors(page);
      await stubEditorApis(page);
      const editable = await openEditor(page);
      // Type once so undo arms (keeps the toolbar's first stop tabbable
      // for the gate's tab-order assertions in the next tests).
      await editable.click();
      await page.keyboard.type("!");
      const bar = percBar(page);
      await bar.getByTestId("tiptap-perc-inline-link-text").focus();
      await page.keyboard.press("Enter");
      const dialog = bar.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await bar.getByTestId("tiptap-perc-link-browse-text").focus();
      await page.keyboard.press("Enter");
      const picker = page.locator('[data-testid="tiptap-content-picker-text"]');
      await expect(picker).toBeVisible();
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="editor-tiptap-text"]',
        tags: WCAG_22_AA,
      });
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "keyboard-only picker flow browses and picks a managed link",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap", "@a11y"] },
    async ({ page }) => {
      const pageErrors = watchErrors(page);
      await stubEditorApis(page);
      await openEditor(page);
      const bar = percBar(page);
      // No mouse from here on: every step is focus + Enter.
      await bar.getByTestId("tiptap-perc-inline-link-text").focus();
      await page.keyboard.press("Enter");
      await expect(bar.getByRole("dialog")).toBeVisible();
      await bar.getByTestId("tiptap-perc-link-browse-text").focus();
      await page.keyboard.press("Enter");
      const picker = page.locator('[data-testid="tiptap-content-picker-text"]');
      await expect(picker).toBeVisible();
      // Focus-in lands on the path field; Tab reaches the rows.
      expect(await activeTestId(page)).toBe("tiptap-content-picker-path-text");
      const rows = picker.getByTestId("tiptap-content-picker-row-text");
      await expect(rows).toHaveCount(2);
      // Second row is the About page: Enter selects it (folders would
      // navigate instead), arming Use selected.
      await rows.nth(1).focus();
      await page.keyboard.press("Enter");
      const use = picker.getByTestId("tiptap-content-picker-use-text");
      await expect(use).toBeEnabled();
      await use.focus();
      await page.keyboard.press("Enter");
      await expect(picker).toBeHidden({ timeout: 5_000 });
      // The managed reference resolves through the render-link preview.
      await expect(bar.getByTestId("tiptap-perc-link-url-text")).toHaveValue(
        "/Sites/About",
      );
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "blocked save announces the error summary and the summary jumps into the TipTap body",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap", "@a11y"] },
    async ({ page }) => {
      const pageErrors = watchErrors(page);
      await stubEditorApis(page, {
        fields: REQUIRED_FIELDS,
        type: REQUIRED_TYPE,
      });
      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      const editable = page.locator('[data-testid="editor-field-body"]');
      await expect(editable).toHaveAttribute("contenteditable", "true");
      await page.locator('[data-testid="editor-save"]').click();
      // Screen-reader smoke over the existing aria wiring: the summary is
      // a live alert naming the field, and the inline row error is a live
      // alert the invalid control describes itself with.
      const summary = page.locator('[data-testid="editor-field-error-summary"]');
      await expect(summary).toBeVisible();
      await expect(summary).toHaveAttribute("role", "alert");
      await expect(summary).toContainText(/body/i);
      const inline = page.locator('[data-testid="editor-field-error-body"]');
      await expect(inline).toHaveAttribute("role", "alert");
      await expect(editable).toHaveAttribute("aria-invalid", "true");
      await expect(editable).toHaveAttribute(
        "aria-describedby",
        "editor-field-error-body",
      );
      // Auto-focus lands inside the rich-text body, not on toolbar chrome.
      await expect(editable).toBeFocused();
      // Choosing the summary entry jumps back into the TipTap body.
      await page.locator('[data-testid="editor-field-sys_title"]').click();
      await page
        .locator('[data-testid="editor-field-error-summary-body"]')
        .click();
      await expect(editable).toBeFocused();
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="editor-host"]',
        tags: WCAG_22_AA,
      });
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "Tab walks the editor chrome in order: parity toolbar, plugin bar, body",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap", "@a11y"] },
    async ({ page }) => {
      const pageErrors = watchErrors(page);
      await stubEditorApis(page);
      const editable = await openEditor(page);
      await editable.click();
      await page.keyboard.type("!");
      // Each toolbar keeps exactly one tab stop; Tab walks the chrome in
      // document order and lands in the ProseMirror body.
      await toolbar(page).getByTestId("tiptap-undo-text").focus();
      expect(await activeTestId(page)).toBe("tiptap-undo-text");
      await page.keyboard.press("Tab");
      expect(await activeTestId(page)).toBe("tiptap-perc-inline-link-text");
      await page.keyboard.press("Tab");
      expect(await activeTestId(page)).toBe(TEST_IDS.fieldText);
      // And Shift+Tab walks back out through the same stops.
      await page.keyboard.press("Shift+Tab");
      expect(await activeTestId(page)).toBe("tiptap-perc-inline-link-text");
      await page.keyboard.press("Shift+Tab");
      expect(await activeTestId(page)).toBe("tiptap-undo-text");
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );
});
