/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * React Content Editor TipTap nested-table editing (#7449).
 *
 * <p>Proves nested tables are real editable tables instead of the #7395
 * {@code [Nested table]} marker flattening: inserting a table while the
 * caret sits in a cell nests it, a Word paste carrying a nested table keeps
 * it nested, and both persist through the existing
 * {@code PUT /services/itemmanagement/item/fields/{id}} path with zero
 * drift on reload. The Vitest suite
 * ({@code tiptapTablePaste.test.ts}) proves the same cycle at the
 * schema/sanitizer level; this spec proves it live against the served SPA
 * bundle.</p>
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor} {@code @html} {@code @tiptap}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-tiptap-nested-table.spec.js}</p>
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
// freshness gate (#5945): a cell serving an older SPA bundle fails nested
// assertions that the served code cannot satisfy. Report the stale bundle
// with the redeploy remedy instead of misreporting a regression.
const TIPTAP_WORD_PASTE_KEY = "__PERC_TIPTAP_WORD_PASTE__";

async function expectWordPasteCapable(page) {
  const caps = await page.evaluate((key) => window[key] ?? null, TIPTAP_WORD_PASTE_KEY);
  expect(
    caps?.tables,
    "served SPA bundle predates nested-table editing (#7449): redeploy fresh " +
      "WebUI cm/modern assets into the QA cell " +
      "(perc-devctl qa-up --then-qa-deploy-webui) and re-run",
  ).toBe(true);
}

test.describe("TipTap nested-table editing", () => {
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
    "toolbar insert inside a cell nests a table, persists via PUT, reloads with zero drift (#7449)",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap"] },
    async ({ page }) => {
      const state = { savedText: "<p>Hi</p>" };
      const puts = [];
      const { editable, pageErrors } = await openEditor(page, state, puts);

      // Outer table first, then caret into a body cell and insert again:
      // the toolbar Insert-table button nests the new table in that cell.
      await page.locator('[data-testid="tiptap-table-insert-text"]').click();
      await expect(editable.locator("table").first()).toBeVisible();
      await editable.locator("td").first().click();
      await page.locator('[data-testid="tiptap-table-insert-text"]').click();
      const nested = editable.locator("table table");
      await expect(nested.first()).toBeVisible();
      await expect(editable.locator("table")).toHaveCount(2);
      // The insert lands the caret in the nested table: type there.
      await page.keyboard.type("Inner");
      await expect(nested.first()).toContainText("Inner");
      await expect(editable).not.toContainText("[Nested table]");
      await page.screenshot({
        path: "test-results/live-proof-7449-nested-table.png",
      });

      const saved = await saveAndReadPut(page, puts);
      expect(saved).toContain("<table");
      expect(saved.match(/<table[\s>]/g)?.length ?? 0).toBe(2);
      expect(saved).toContain("Inner");
      expect(saved).not.toContain("[Nested table]");
      await expect(page.getByText(/^Saved$/)).toBeVisible();

      // Reload: the GET now serves the last PUT value — the nested table
      // and its content must come back (zero drift).
      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);
      await expect(reloaded.locator("table")).toHaveCount(2);
      await expect(reloaded.locator("table table").first()).toBeVisible();
      await expect(reloaded.locator("table table").first()).toContainText("Inner");
      await expect(reloaded).not.toContainText("[Nested table]");
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: `[data-testid="${TEST_IDS.host}"]`,
      });
    },
  );

  test(
    "word paste keeps a nested table nested, persists via PUT, reloads with zero drift (#7449)",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap"] },
    async ({ page }) => {
      const state = { savedText: "<p>Hi</p>" };
      const puts = [];
      const { editable, pageErrors } = await openEditor(page, state, puts);

      // Synthetic Word paste: nested table with Office markers.
      await editable.click();
      await page.keyboard.press("ControlOrMeta+a");
      await editable.evaluate((el) => {
        const word =
          '<html xmlns:o="urn:schemas-microsoft-com:office:office">' +
          "<body>" +
          '<table class="MsoTable"><tbody><tr><td>Outer' +
          "<table><tbody><tr><td>PastedInner</td></tr></tbody></table>" +
          "</td></tr></tbody></table>" +
          "</body></html>";
        const dt = new DataTransfer();
        dt.setData("text/html", word);
        const event = new Event("paste", { bubbles: true, cancelable: true });
        event.clipboardData = dt;
        el.dispatchEvent(event);
      });
      await expect(editable.locator("table")).toHaveCount(2);
      await expect(editable.locator("table table").first()).toBeVisible();
      await expect(editable).toContainText("PastedInner");
      await expect(editable).toContainText("Outer");
      await expect(editable).not.toContainText("[Nested table]");

      const saved = await saveAndReadPut(page, puts);
      expect(saved.match(/<table[\s>]/g)?.length ?? 0).toBe(2);
      expect(saved).toContain("PastedInner");
      expect(saved).toContain("Outer");
      expect(saved).not.toContain("[Nested table]");
      expect(saved).not.toContain("mso-");
      expect(saved).not.toContain("MsoTable");
      await expect(page.getByText(/^Saved$/)).toBeVisible();

      // Reload: nested structure and both texts come back (zero drift).
      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);
      await expect(reloaded.locator("table")).toHaveCount(2);
      await expect(reloaded.locator("table table").first()).toContainText("PastedInner");
      await expect(reloaded).toContainText("Outer");
      await expect(reloaded).not.toContainText("[Nested table]");
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: `[data-testid="${TEST_IDS.host}"]`,
      });
    },
  );
});
