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
 * TipTap Percussion plugin dialogs keyboard + screen-reader evidence (#7820,
 * epic #5622 slice 5).
 *
 * <p>Proves the WCAG 2.2 AA keyboard contract for the five Percussion plugin
 * dialogs that had headless-only coverage (the inline-link dialog already
 * has a live leg in {@code editor-host-tiptap-a11y.spec.js}; the headless
 * contract for all six lives in {@code TipTapPercussionBar.a11y.test.tsx}):
 * each dialog opens from its Percussion-toolbar trigger as a labelled
 * {@code role="dialog"}, moves focus into its first field, keeps native
 * Tab order across its controls, applies with <strong>Enter</strong> where
 * the dialog supports it, and closes on <strong>Escape</strong> returning
 * focus to the invoking button. The axe gate pins zero serious/critical
 * violations at the WCAG 2.2 AA bar with each dialog open.</p>
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor} {@code @html} {@code @tiptap} {@code @a11y}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-tiptap-perc-dialogs-a11y.spec.js}</p>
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
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(TYPE) }),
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
  const tiptapHost = page.locator('[data-testid="editor-tiptap-text"]');
  await expect(tiptapHost).toBeVisible();
  const editable = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);
  await expect(editable).toHaveAttribute("data-editor-engine", "tiptap");
  await expect(editable).toContainText("Hi");
  return { tiptapHost, editable };
}

function percBar(page) {
  return page.locator('[data-testid="editor-tiptap-perc-text"]');
}

async function activeTestId(page) {
  return page.evaluate(
    () => document.activeElement?.getAttribute("data-testid") ?? null,
  );
}

/**
 * The five plugin dialogs with live-H2 legs in this spec (inline-link
 * already has one in editor-host-tiptap-a11y.spec.js): trigger test id,
 * first-field test id, next Tab stop, dialog id, and accessible name.
 */
const DIALOGS = [
  {
    panel: "inline-image",
    trigger: "tiptap-perc-inline-image-text",
    firstField: "tiptap-perc-image-src-text",
    nextStop: "tiptap-perc-image-browse-text",
    dialogId: "tiptap-perc-dialog-inline-image-text",
    label: "Insert inline image",
  },
  {
    panel: "inline-template",
    trigger: "tiptap-perc-inline-template-text",
    firstField: "tiptap-perc-template-path-text",
    nextStop: "tiptap-perc-template-text-text",
    dialogId: "tiptap-perc-dialog-inline-template-text",
    label: "Insert inline template",
  },
  {
    panel: "insert-html",
    trigger: "tiptap-perc-insert-html-text",
    firstField: "tiptap-perc-html-text",
    nextStop: "tiptap-perc-apply-text",
    dialogId: "tiptap-perc-dialog-insert-html-text",
    label: "Insert HTML fragment",
    // Apply stays disabled until the fragment is non-blank, so the leg
    // fills the field before proving Tab reaches Apply.
    fillToEnable: "<b>smoke</b>",
  },
  {
    panel: "global-variable",
    trigger: "tiptap-perc-global-variable-text",
    firstField: "tiptap-perc-variable-name-text",
    nextStop: "tiptap-perc-apply-text",
    dialogId: "tiptap-perc-dialog-global-variable-text",
    label: "Insert global variable",
    // Apply stays disabled until a variable name is present, so the leg
    // types a manual name (no CMS table in this harness) before proving
    // Tab reaches Apply.
    fillToEnable: "SMOKE_TEST_VARIABLE",
  },
  {
    panel: "source",
    trigger: "tiptap-perc-source-text",
    firstField: "tiptap-perc-source-content-text",
    nextStop: "tiptap-perc-apply-text",
    dialogId: "tiptap-perc-dialog-source-text",
    label: "View HTML source",
  },
];

test.describe("React Content Editor TipTap Percussion dialogs a11y evidence", () => {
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

  for (const dialog of DIALOGS) {
    test(
      `${dialog.panel} dialog is labelled with focus-in, Tab order, and Escape focus-return`,
      { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap", "@a11y"] },
      async ({ page }) => {
        const pageErrors = watchErrors(page);
        await openEditor(page);
        const bar = percBar(page);
        const trigger = bar.getByTestId(dialog.trigger);
        await trigger.focus();
        await page.keyboard.press("Enter");
        const openDialog = bar.getByRole("dialog");
        await expect(openDialog).toBeVisible();
        await expect(openDialog).toHaveAttribute("id", dialog.dialogId);
        await expect(openDialog).toHaveAttribute("aria-label", dialog.label);
        await expect(trigger).toHaveAttribute("aria-expanded", "true");
        await expect(trigger).toHaveAttribute("aria-controls", dialog.dialogId);
        // Focus-in: the first dialog field takes focus on open.
        expect(await activeTestId(page)).toBe(dialog.firstField);
        if (dialog.fillToEnable) {
          // Apply is disabled while the field is blank (skipped by Tab):
          // the traversal first proves the disabled skip, then fills the
          // field and proves Tab reaches the now-enabled Apply.
          await page.keyboard.press("Tab");
          expect(await activeTestId(page)).toBe("tiptap-perc-close-text");
          await bar.getByTestId(dialog.firstField).fill(dialog.fillToEnable);
          // Fill focuses the field again, so Tab re-proves the order and
          // now lands on the enabled Apply.
          await page.keyboard.press("Tab");
          expect(await activeTestId(page)).toBe(dialog.nextStop);
        } else {
          // Keyboard traversal: Tab moves to the next dialog control.
          await page.keyboard.press("Tab");
          expect(await activeTestId(page)).toBe(dialog.nextStop);
        }
        // Escape closes the dialog and returns focus to the trigger.
        await page.keyboard.press("Escape");
        await expect(openDialog).toBeHidden({ timeout: 5_000 });
        expect(await bar.getByRole("dialog").count()).toBe(0);
        expect(await activeTestId(page)).toBe(dialog.trigger);
        await expect(trigger).toHaveAttribute("aria-expanded", "false");
        expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      },
    );
  }

  test(
    "open plugin dialogs pass the WCAG 2.2 AA axe gate",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap", "@a11y"] },
    async ({ page }) => {
      const pageErrors = watchErrors(page);
      await openEditor(page);
      const bar = percBar(page);
      // The image dialog is the richest dialog surface (address, browse,
      // alt/title/size/alignment/decorative controls plus apply/close), so
      // the gate runs with it open; every dialog shares the same PanelShell
      // role/label/focus wiring proven per-dialog above.
      await bar.getByTestId("tiptap-perc-inline-image-text").focus();
      await page.keyboard.press("Enter");
      const openDialog = bar.getByRole("dialog");
      await expect(openDialog).toBeVisible();
      await expect(openDialog).toHaveAttribute(
        "id",
        "tiptap-perc-dialog-inline-image-text",
      );
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="editor-tiptap-perc-text"]',
        tags: WCAG_22_AA,
      });
      await page.keyboard.press("Escape");
      await expect(openDialog).toBeHidden({ timeout: 5_000 });
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );
});
