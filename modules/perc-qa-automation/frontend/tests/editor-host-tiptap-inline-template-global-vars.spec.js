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
 * React Content Editor TipTap managed inline template + REST global
 * variables slice (#8203, child of #4530).
 *
 * <p>Proves the #8203 acceptance on H2: the inline-template dialog opens
 * the CMS content picker, loads the allowed snippet templates for the
 * picked item, and inserts a managed {@code rxvariant} node carrying
 * {@code sys_dependentid} / {@code sys_dependentvariantid}; the
 * global-variable dialog loads names/values from the REST metadata
 * endpoint in standalone SPA mode (no {@code window.PercGlobalVariablesData})
 * and shows an explicit error state when that endpoint fails. Both inserts
 * persist through the existing
 * {@code PUT /services/itemmanagement/item/fields/{id}} path with zero
 * content drift, plus a Live Proof screenshot.</p>
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor} {@code @html} {@code @tiptap}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-tiptap-inline-template-global-vars.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const { proofScreenshot } = require("./helpers/proof-shot");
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

const SAVED = {
  ItemEditorFields: {
    ...FIELDS.ItemEditorFields,
    revision: 3,
    fields: [
      { name: "sys_title", value: "Intro" },
      { name: "text", value: "<p>Bye</p>" },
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

const SNIPPET_ITEM = { id: "77", name: "About", path: "/Sites/About", type: "page" };

async function stubEditorApis(page, { onPut, metadataStatus = 200 } = {}) {
  const state = { current: FIELDS, metadataStatus };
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
  // Content picker browse backing the template dialog.
  await page.route("**/pathmanagement/path/folder**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ PathItem: [SNIPPET_ITEM] }),
    }),
  );
  // Managed-reference preview for the picked snippet item.
  await page.route("**/pagemanagement/renderlink/preview/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        InlineRenderLink: {
          sys_dependentid: 77,
          sys_dependentvariantid: 512,
          url: "/Sites/About",
          title: "About us",
        },
      }),
    }),
  );
  // Allowed snippet templates for the picked item.
  await page.route("**/actions/find/templates/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ActionMenuList: [
          {
            id: 9,
            name: "PromoSnippet",
            label: "Promo snippet",
            sortRank: 1,
            menuType: "MENUITEM",
            parameters: [{ name: "sys_template", value: "512" }],
          },
          {
            id: 10,
            name: "TeaserSnippet",
            label: "Teaser snippet",
            sortRank: 2,
            menuType: "MENUITEM",
            parameters: [{ name: "sys_variantid", value: "513" }],
          },
        ],
      }),
    }),
  );
  // REST global variables (standalone SPA mode: no window table).
  await page.route("**/metadatamanagement/metadata/percglobalvariables", async (route) => {
    if (state.metadataStatus !== 200) {
      await route.fulfill({
        status: state.metadataStatus,
        contentType: "text/plain",
        body: "boom",
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        metaData: {
          key: "percglobalvariables",
          data: JSON.stringify({
            company_name: "Acme REST",
            site_tagline: "Hello REST",
          }),
        },
      }),
    });
  });
  await page.route("**/services/itemmanagement/item/fields/**", async (route) => {
    if (route.request().method() === "PUT") {
      if (typeof onPut === "function") {
        onPut(route.request());
      }
      try {
        const sent = JSON.parse(route.request().postData() || "{}");
        const payload = sent.ItemEditorFields || sent;
        state.current = {
          ItemEditorFields: { ...payload, revision: 3 },
        };
      } catch {
        state.current = SAVED;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(state.current),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(state.current),
    });
  });
  return state;
}

test.describe("TipTap managed inline template + REST global variables (#8203)", () => {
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

  function savedText(putReq) {
    const body = JSON.parse(putReq.postData() || "{}");
    const payload = body.ItemEditorFields || body;
    const text = (payload.fields || []).find((f) => f.name === "text");
    return (text && text.value) || "";
  }

  test(
    "managed inline template with snippet template persists via PUT",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap"] },
    async ({ page }) => {
      const puts = [];
      const pageErrors = watchErrors(page);
      await stubEditorApis(page, {
        onPut: (req) => puts.push(req),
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

      await page.locator('[data-testid="tiptap-perc-inline-template-text"]').click();
      await page.locator('[data-testid="tiptap-perc-template-browse-text"]').click();
      await expect(
        page.locator('[data-testid="tiptap-content-picker-text"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="tiptap-content-picker-row-text"]'),
      ).toHaveCount(1);
      await page.locator('[data-testid="tiptap-content-picker-row-text"]').first().click();
      await page.locator('[data-testid="tiptap-content-picker-use-text"]').click();
      const templateSelect = page.locator(
        '[data-testid="tiptap-perc-template-select-text"]',
      );
      await expect(templateSelect).toBeVisible({ timeout: 20_000 });
      // First allowed snippet template is preselected.
      await expect(templateSelect).toHaveValue("512");
      // NOTE: Playwright `selectOption` cannot target these options: its
      // option-enabled check retargets non-select nodes through the closest
      // `<label>` (`follow-label`), and the host wraps the whole field row
      // (toolbar + dialogs + surface) in `label[editor-field-row-text]`,
      // so the check lands on the label's first control instead of the
      // option and reports "not enabled" forever. Set the value + dispatch
      // the bubbled events the React onChange listens for, like a user
      // picking from the native dropdown.
      await templateSelect.evaluate((el, value) => {
        el.value = value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }, "513");
      await expect(templateSelect).toHaveValue("513");
      await page.locator('[data-testid="tiptap-perc-apply-text"]').click();
      const managed = editable.locator('a[sys_dependentid="77"]');
      await expect(managed).toBeVisible();
      await expect(managed).toHaveAttribute("sys_dependentvariantid", "513");
      await expect(managed).toHaveAttribute("inlinetype", "rxvariant");
      await expect(managed).toHaveAttribute("rxinlineslot", "105");

      // Live Proof: managed template node in the surface.
      await managed.scrollIntoViewIfNeeded();
      await proofScreenshot(managed, "issue-8203-managed-inline-template.png");

      await page.locator(`[data-testid="${TEST_IDS.save}"]`).click();
      await expect.poll(() => puts.length).toBeGreaterThan(0);
      const putReq = puts.find((r) => isItemFieldsPutUrl(r.url()));
      expect(putReq).toBeTruthy();
      const saved = savedText(putReq);
      expect(saved).toContain('inlinetype="rxvariant"');
      expect(saved).toContain('sys_dependentid="77"');
      expect(saved).toContain('sys_dependentvariantid="513"');
      await expect(page.getByText(/^Saved$/)).toBeVisible();
      // Post-save reload keeps the managed node (zero drift round-trip).
      await expect(editable.locator('a[sys_dependentid="77"]')).toBeVisible();

      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: `[data-testid="${TEST_IDS.host}"]`,
      });
    },
  );

  test(
    "REST global variables insert resolved marker and persist; failure shows error",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap"] },
    async ({ page }) => {
      const puts = [];
      const pageErrors = watchErrors(page);
      const stubs = await stubEditorApis(page, {
        onPut: (req) => puts.push(req),
      });

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      const editable = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);
      await expect(editable).toContainText("Hi");

      // REST table path (no window.PercGlobalVariablesData in the SPA host):
      // wait for the <select> itself, not the shared test id (the manual
      // <input> renders first while the REST fetch is in flight).
      await page.locator('[data-testid="tiptap-perc-global-variable-text"]').click();
      const variableSelect = page.locator(
        'select[data-testid="tiptap-perc-variable-name-text"]',
      );
      await expect(variableSelect).toBeVisible({ timeout: 20_000 });
      await expect(variableSelect.locator("option")).toHaveCount(2);
      // Same host-label retarget caveat as the template select above:
      // set the value + dispatch the bubbled React change events.
      await variableSelect.evaluate((el, value) => {
        el.value = value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }, "site_tagline");
      await page.locator('[data-testid="tiptap-perc-apply-text"]').click();
      const marker = editable.locator(
        'span.perc-global-variable-marker[title="site_tagline"]',
      );
      await expect(marker).toBeVisible();
      // Edit surface shows the `$name` badge (node view); the stored span
      // carries the resolved value — asserted on the PUT below.
      await expect(marker).toContainText("$site_tagline");

      // Live Proof: resolved marker in the surface.
      await marker.scrollIntoViewIfNeeded();
      await proofScreenshot(marker, "issue-8203-rest-global-variable.png");

      await page.locator(`[data-testid="${TEST_IDS.save}"]`).click();
      await expect.poll(() => puts.length).toBeGreaterThan(0);
      const putReq = puts.find((r) => isItemFieldsPutUrl(r.url()));
      expect(putReq).toBeTruthy();
      expect(savedText(putReq)).toContain(
        'title="site_tagline">Hello REST</span>',
      );
      await expect(page.getByText(/^Saved$/)).toBeVisible();

      // Failure path: REST 500 surfaces an explicit error; manual entry
      // still inserts so authoring is not blocked.
      stubs.metadataStatus = 500;
      await page.reload();
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      await page.locator('[data-testid="tiptap-perc-global-variable-text"]').click();
      await expect(
        page.locator('[data-testid="tiptap-perc-variable-error-text"]'),
      ).toBeVisible({ timeout: 20_000 });
      await page
        .locator('[data-testid="tiptap-perc-variable-name-text"]')
        .fill("company_name");
      await page.locator('[data-testid="tiptap-perc-apply-text"]').click();
      await expect(
        page
          .locator(`[data-testid="${TEST_IDS.fieldText}"]`)
          .locator('span.perc-global-variable-marker[title="company_name"]'),
      ).toBeVisible();

      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );
});
