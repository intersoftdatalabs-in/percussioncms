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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * React Content Editor TipTap toolbar parity (#7561, slice 2 of #5622).
 *
 * <p>Proves the {@code rx_default_config} slice-2 controls live against the
 * served SPA bundle: bullet list with indent/outdent nesting, inline code,
 * the link dialog apply path, and paste-from-Word list paragraphs
 * ({@code MsoListParagraph} / {@code mso-list} runs rebuilt into real
 * {@code <ul>}/{@code <ol>} items). Each behavior persists through the
 * existing {@code PUT /services/itemmanagement/item/fields/{id}} path and
 * reloads with zero drift. The Vitest suite
 * ({@code TipTapToolbar.test.tsx} indent/outdent + inline-code rows,
 * {@code tiptapWordPaste.test.ts} list-rebuild rows) proves the same
 * cycle at the unit level; this spec proves it live.</p>
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor} {@code @html} {@code @tiptap}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-tiptap-toolbar-parity.spec.js}</p>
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

test.describe("TipTap toolbar parity (slice 2)", () => {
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
    "bullet list with indent/outdent persists via PUT, reloads with zero drift (#7561)",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap"] },
    async ({ page }) => {
      const state = { savedText: "<p>Hi</p>" };
      const puts = [];
      const { editable, pageErrors } = await openEditor(page, state, puts);

      // Bullet the stored paragraph, then append a second item.
      await editable.locator("text=Hi").click();
      await page.keyboard.press("Home");
      await page.keyboard.press("Shift+End");
      await page.locator('[data-testid="tiptap-bullist-text"]').click();
      await expect(editable.locator("ul").first()).toBeVisible();
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await page.keyboard.type("Second");
      await expect(editable.locator("li")).toHaveCount(2);

      // Caret into the second item: indent nests it under the first.
      await editable.locator("text=Second").click();
      await page.keyboard.press("End");
      await page.locator('[data-testid="tiptap-indent-text"]').click();
      await expect(editable.locator("ul ul li").first()).toContainText("Second");

      // Live Proof: nested list rendered through the parity toolbar.
      await page.screenshot({
        path: "test-results/live-proof-7561-toolbar-list-indent.png",
      });

      // Outdent lifts it back to a top-level sibling.
      await page.locator('[data-testid="tiptap-outdent-text"]').click();
      await expect(editable.locator("ul ul")).toHaveCount(0);
      await expect(editable.locator("li")).toHaveCount(2);

      const saved = await saveAndReadPut(page, puts);
      expect(saved).toContain("<ul>");
      expect(saved).toContain("Second");
      await expect(page.getByText(/^Saved$/)).toBeVisible();

      // Reload: the GET now serves the last PUT value — the flat
      // two-item list comes back (zero drift).
      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);
      await expect(reloaded.locator("li")).toHaveCount(2);
      await expect(reloaded).toContainText("Second");
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: `[data-testid="${TEST_IDS.host}"]`,
      });
    },
  );

  test(
    "inline code and link apply persist via PUT, reload with zero drift (#7561)",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap"] },
    async ({ page }) => {
      const state = { savedText: "<p>Hi</p>" };
      const puts = [];
      const { editable, pageErrors } = await openEditor(page, state, puts);

      // Second paragraph first: sibling paragraphs keep the original
      // slice-2 coverage (code and link each proven alone); the #7681 test
      // below stacks both marks on one range now that the schema allows it.
      // Pin the split before typing (#7684): on a loaded cell the Enter can
      // land before ProseMirror reconciles the click selection and the doc
      // stays a single <p>MoreHi</p>, which then merges the code range and
      // silently no-ops the link Apply. Focusing + asserting the sibling
      // paragraph first keeps the failure (if any) at the split, not in a
      // merged-range cascade.
      await editable.locator("text=Hi").click();
      await expect(editable).toBeFocused();
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await expect(editable.locator("p")).toHaveCount(2);
      await page.keyboard.type("More");
      await expect(editable).toContainText("More");
      await expect(editable.locator("p")).toHaveCount(2);

      // Inline code on the first paragraph.
      await editable.locator("text=Hi").first().click();
      await page.keyboard.press("Home");
      await page.keyboard.press("Shift+End");
      await page.locator('[data-testid="tiptap-code-inline-text"]').click();
      await expect(editable.locator("code").first()).toContainText("Hi");
      // The code mark must stay on the first paragraph — fail here (not on
      // the link Apply) if a keystroke ever merges the siblings again.
      await expect(editable.locator("p")).toHaveCount(2);

      // Link dialog over the second paragraph applies the address.
      await editable.locator("text=More").click();
      await page.keyboard.press("Home");
      await page.keyboard.press("Shift+End");
      await page.locator('[data-testid="tiptap-link-text"]').click();
      const linkInput = page.locator('[data-testid="tiptap-link-url-text"]');
      await linkInput.fill("https://example.com/parity");
      await page.locator('[data-testid="tiptap-link-apply-text"]').click();
      await expect(
        editable.locator('a[href="https://example.com/parity"]'),
      ).toBeVisible();

      const saved = await saveAndReadPut(page, puts);
      expect(saved).toContain("<code>");
      expect(saved).toContain('href="https://example.com/parity"');
      await expect(page.getByText(/^Saved$/)).toBeVisible();

      // Reload: code mark and link come back together (zero drift).
      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);
      await expect(reloaded.locator("code").first()).toContainText("Hi");
      await expect(
        reloaded.locator('a[href="https://example.com/parity"]'),
      ).toBeVisible();
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: `[data-testid="${TEST_IDS.host}"]`,
      });
    },
  );

  test(
    "linked inline code stacks, persists via PUT, reloads with zero drift (#7681)",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap"] },
    async ({ page }) => {
      const state = { savedText: "<p>Hi</p>" };
      const puts = [];
      const { editable, pageErrors } = await openEditor(page, state, puts);

      // Inline code on the stored paragraph, then the link dialog over the
      // same range: pre-#7681 the schema refused the second mark (silent
      // no-op Apply), now both marks stack like TinyMCE allowed.
      await editable.locator("text=Hi").click();
      await page.keyboard.press("Home");
      await page.keyboard.press("Shift+End");
      await page.locator('[data-testid="tiptap-code-inline-text"]').click();
      await expect(editable.locator("code").first()).toContainText("Hi");

      await page.keyboard.press("Home");
      await page.keyboard.press("Shift+End");
      await page.locator('[data-testid="tiptap-link-text"]').click();
      const linkInput = page.locator('[data-testid="tiptap-link-url-text"]');
      await linkInput.fill("https://example.com/linked-code");
      await page.locator('[data-testid="tiptap-link-apply-text"]').click();
      // A loud refusal would leave the dialog open on the error; success
      // closes it and nests code inside the anchor.
      await expect(linkInput).toHaveCount(0);
      const linkedCode = editable.locator(
        'a[href="https://example.com/linked-code"] code',
      );
      await expect(linkedCode).toContainText("Hi");

      // Live Proof: linked inline code rendered through the parity toolbar.
      await page.screenshot({
        path: "test-results/live-proof-7681-linked-code.png",
      });

      const saved = await saveAndReadPut(page, puts);
      expect(saved).toContain("<code>");
      expect(saved).toContain('href="https://example.com/linked-code"');
      await expect(page.getByText(/^Saved$/)).toBeVisible();

      // Reload: the stacked marks come back together (zero drift).
      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);
      await expect(
        reloaded.locator('a[href="https://example.com/linked-code"] code'),
      ).toContainText("Hi");
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: `[data-testid="${TEST_IDS.host}"]`,
      });
    },
  );

  test(
    "word list paragraphs paste as a real list, persist via PUT, reload with zero drift (#7561)",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap"] },
    async ({ page }) => {
      const state = { savedText: "<p>Hi</p>" };
      const puts = [];
      const { editable, pageErrors } = await openEditor(page, state, puts);

      // Synthetic Word paste: MsoListParagraph run with Office markers.
      await editable.click();
      await page.keyboard.press("ControlOrMeta+a");
      await editable.evaluate((el) => {
        const word =
          '<html xmlns:o="urn:schemas-microsoft-com:office:office">' +
          "<body>" +
          '<p class="MsoListParagraph" style="text-indent:-18pt;mso-list:l0 level1 lfo1;">' +
          "<span>\u00b7</span> Pasted one<o:p></o:p></p>" +
          '<p class="MsoListParagraph" style="mso-list:l0 level2 lfo1;">' +
          "<span>o</span> Pasted nested<o:p></o:p></p>" +
          '<p class="MsoListParagraph" style="mso-list:l0 level1 lfo1;">' +
          "<span>\u00b7</span> Pasted two<o:p></o:p></p>" +
          "</body></html>";
        const dt = new DataTransfer();
        dt.setData("text/html", word);
        const event = new Event("paste", { bubbles: true, cancelable: true });
        event.clipboardData = dt;
        el.dispatchEvent(event);
      });
      await expect(editable.locator("ul li").first()).toContainText("Pasted one");
      await expect(editable.locator("ul ul li").first()).toContainText("Pasted nested");
      await expect(editable).toContainText("Pasted two");
      await expect(editable).not.toContainText("MsoListParagraph");

      const saved = await saveAndReadPut(page, puts);
      expect(saved).toContain("<ul>");
      expect(saved).toContain("Pasted one");
      expect(saved).toContain("Pasted nested");
      expect(saved).not.toContain("MsoListParagraph");
      expect(saved).not.toContain("mso-list");
      await expect(page.getByText(/^Saved$/)).toBeVisible();

      // Reload: the rebuilt list (including the nested item) comes
      // back — no Word markers, zero drift.
      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);
      await expect(reloaded.locator("ul li").first()).toContainText("Pasted one");
      await expect(reloaded.locator("ul ul li").first()).toContainText("Pasted nested");
      await expect(reloaded).not.toContainText("MsoListParagraph");
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: `[data-testid="${TEST_IDS.host}"]`,
      });
    },
  );
});
