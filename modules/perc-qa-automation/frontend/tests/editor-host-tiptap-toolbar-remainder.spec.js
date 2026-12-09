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
 * React Content Editor TipTap toolbar remainder (#7969, slice of #5622).
 *
 * <p>Proves the controls the slice-2 parity toolbar left out live against
 * the served SPA bundle: strikethrough, blockquote, deeper heading levels
 * (H4–H6 via the style select), and table merge/split cells. Each behavior
 * persists through the existing {@code PUT /services/itemmanagement/item/fields/{id}}
 * path and reloads with zero drift. The Vitest suite
 * ({@code TipTapToolbar.test.tsx} strike/quote/H4/merge-split rows) proves
 * the same cycle at the unit level; this spec proves it live.</p>
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor} {@code @html} {@code @tiptap}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-tiptap-toolbar-remainder.spec.js}</p>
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

// Must match TIPTAP_WORD_PASTE_WINDOW_KEY in
// WebUI/src/main/ts/editor/tiptap/tiptapWordPaste.ts. Fail-fast bundle
// freshness gate (#5945): a cell serving an older SPA bundle fails parity
// assertions that the served code cannot satisfy. Report the stale bundle
// with the redeploy remedy instead of misreporting a regression.
const TIPTAP_WORD_PASTE_KEY = "__PERC_TIPTAP_WORD_PASTE__";

async function expectWordPasteCapable(page) {
  const caps = await page.evaluate((key) => window[key] ?? null, TIPTAP_WORD_PASTE_KEY);
  expect(
    caps?.lists,
    "served SPA bundle predates Word list rebuild (#5933): redeploy fresh " +
      "WebUI cm/modern assets into the QA cell " +
      "(perc-devctl qa-up --then-qa-deploy-webui) and re-run",
  ).toBe(true);
}

test.describe("TipTap toolbar remainder (#7969)", () => {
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

  async function openEditor(page, state, puts) {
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
    await expectWordPasteCapable(page);
    return { editable, pageErrors };
  }

  async function saveAndReadPut(page, puts) {
    await page.locator(`[data-testid="${TEST_IDS.save}"]`).click();
    await expect.poll(() => puts.length).toBeGreaterThan(0);
    const putReq = puts.find((r) => isItemFieldsPutUrl(r.url()));
    expect(putReq).toBeTruthy();
    const body = JSON.parse(putReq.postData() || "{}");
    const payload = body.ItemEditorFields || body;
    const text = (payload.fields || []).find((f) => f.name === "text");
    return (text && text.value) || "";
  }

  test(
    "strikethrough, blockquote, and H4 persist via PUT, reload with zero drift (#7969)",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap"] },
    async ({ page }) => {
      const state = { savedText: "<p>Hi</p>" };
      const puts = [];
      const { editable, pageErrors } = await openEditor(page, state, puts);

      // Strikethrough on the stored paragraph.
      await editable.locator("text=Hi").click();
      await page.keyboard.press("Home");
      await page.keyboard.press("Shift+End");
      await page.locator('[data-testid="tiptap-strike-text"]').click();
      await expect(editable.locator("s").first()).toContainText("Hi");

      // Blockquote on a fresh sibling paragraph (pin the split first, #7684).
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await expect(editable.locator("p")).toHaveCount(2);
      await page.keyboard.type("Quoted");
      await expect(editable).toContainText("Quoted");
      await editable.locator("text=Quoted").click();
      await page.keyboard.press("Home");
      await page.keyboard.press("Shift+End");
      await page.locator('[data-testid="tiptap-quote-text"]').click();
      await expect(editable.locator("blockquote").first()).toContainText("Quoted");

      // H4 through the style select on a third paragraph.
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await expect(editable.locator("p, blockquote").last()).toBeVisible();
      await page.keyboard.type("Headline");
      await expect(editable).toContainText("Headline");
      await editable.locator("text=Headline").click();
      await page.keyboard.press("Home");
      await page.keyboard.press("Shift+End");
      await page
        .locator('[data-testid="tiptap-style-text"]')
        .selectOption("h4");
      await expect(editable.locator("h4").first()).toContainText("Headline");

      // Live Proof: strike + quote + H4 rendered through the remainder toolbar.
      await page.screenshot({
        path: "test-results/live-proof-7969-toolbar-remainder.png",
      });

      const saved = await saveAndReadPut(page, puts);
      expect(saved).toContain("<s>");
      expect(saved).toContain("<blockquote>");
      expect(saved).toContain("<h4>");
      await expect(page.getByText(/^Saved$/)).toBeVisible();

      // Reload: all three marks come back together (zero drift).
      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);
      await expect(reloaded.locator("s").first()).toContainText("Hi");
      await expect(reloaded.locator("blockquote").first()).toContainText("Quoted");
      await expect(reloaded.locator("h4").first()).toContainText("Headline");
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: `[data-testid="${TEST_IDS.host}"]`,
      });
    },
  );

  test(
    "table merge and split persist via PUT, reload with zero drift (#7969)",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap"] },
    async ({ page }) => {
      const state = { savedText: "<p>Hi</p>" };
      const puts = [];
      const { editable, pageErrors } = await openEditor(page, state, puts);

      // Insert a parity table below the stored paragraph.
      await editable.locator("text=Hi").click();
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await page.locator('[data-testid="tiptap-table-insert-text"]').click();
      await expect(editable.locator("table").first()).toBeVisible();

      // A caret alone arms neither control; a two-cell range arms merge.
      await expect(
        page.locator('[data-testid="tiptap-table-merge-cells-text"]'),
      ).toBeDisabled();
      await editable.locator("table th").first().click();
      await page.keyboard.press("Shift+ArrowRight");
      await expect(
        page.locator('[data-testid="tiptap-table-merge-cells-text"]'),
      ).toBeEnabled();
      await page.locator('[data-testid="tiptap-table-merge-cells-text"]').click();
      await expect(editable.locator('td[colspan="2"], th[colspan="2"]').first()).toBeVisible();

      // Live Proof: merged header row rendered through the remainder toolbar.
      await page.screenshot({
        path: "test-results/live-proof-7969-table-merge.png",
      });

      // Split restores the two cells; merge disarms on the unmerged caret.
      await editable.locator('th[colspan="2"], td[colspan="2"]').first().click();
      await expect(
        page.locator('[data-testid="tiptap-table-split-cell-text"]'),
      ).toBeEnabled();
      await page.locator('[data-testid="tiptap-table-split-cell-text"]').click();
      await expect(editable.locator('[colspan]').first()).toHaveCount(0);

      const saved = await saveAndReadPut(page, puts);
      expect(saved).toContain("<table");
      await expect(page.getByText(/^Saved$/)).toBeVisible();

      // Reload: the table comes back with no stray spans (zero drift).
      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);
      await expect(reloaded.locator("table").first()).toBeVisible();
      await expect(reloaded.locator("[colspan]").first()).toHaveCount(0);
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: `[data-testid="${TEST_IDS.host}"]`,
      });
    },
  );
});
