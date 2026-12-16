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
 * React Content Editor schema fidelity + taxonomy checkbox tree (#8341,
 * parent #4530): sys_CheckBoxTree selection/persistence, storageSize,
 * showInPreview, showClearBinary, and visibility / read-only rules.
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor} {@code @schema}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-schema-fidelity-8341.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  TEST_IDS,
  editorSpaUrl,
  isItemFieldsPutUrl,
} = require("./helpers/editor-host-save-fields");

const FIELDS = {
  ItemEditorFields: {
    contentId: "42",
    contentType: "percFidelity",
    name: "Fidelity",
    checkoutUser: "admin",
    revision: 2,
    fields: [
      { name: "sys_title", value: "Fidelity" },
      { name: "categories", value: "cat1" },
      { name: "body", value: "abc" },
      { name: "hidden_by_rule", value: "keep-me" },
      { name: "locked_by_rule", value: "locked" },
      { name: "attachment", value: "" },
      { name: "preview_secret", value: "preview-value" },
    ],
  },
};

const TYPE = {
  ContentTypeDetail: {
    name: "percFidelity",
    fields: [
      { name: "sys_title", label: "Title", control: "sys_EditBox", sequence: 1 },
      {
        name: "categories",
        label: "Categories",
        control: "sys_CheckBoxTree",
        sequence: 2,
      },
      {
        name: "body",
        label: "Body",
        control: "sys_TextArea",
        storageSize: "5",
        sequence: 3,
      },
      { name: "hidden_by_rule", label: "Hidden by rule", control: "sys_EditBox", sequence: 4 },
      { name: "locked_by_rule", label: "Locked by rule", control: "sys_EditBox", sequence: 5 },
      {
        name: "attachment",
        label: "Attachment",
        control: "sys_File",
        showClearBinary: false,
        sequence: 6,
      },
      {
        name: "preview_secret",
        label: "Preview secret",
        control: "sys_EditBox",
        showInPreview: false,
        sequence: 7,
      },
    ],
  },
};

const CATEGORY_TREE = {
  title: "Categories",
  topLevelNodes: [
    {
      id: "cat1",
      title: "News",
      selectable: true,
      children: [{ id: "cat2", title: "Sports", selectable: true, children: [] }],
    },
  ],
};

const RULES = {
  hidden_by_rule: {
    visibility: [
      {
        type: "conditional",
        conditionals: [{ variable: "sys_workflowid", operator: "=", value: "99" }],
      },
    ],
  },
  locked_by_rule: {
    readOnlyRules: [
      {
        type: "conditional",
        conditionals: [{ variable: "sys_title", operator: "IS NOT NULL", value: "" }],
      },
    ],
  },
};

async function stubEditorApis(page, { puts } = {}) {
  const quiet = { status: 200, contentType: "application/json", body: "{}" };
  await page.route("**/rest/editor/items/**/checkout", (route) => route.fulfill(quiet));
  await page.route("**/rest/editor/items/**/checkin", (route) => route.fulfill(quiet));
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
  await page.route("**/services/pathmanagement/path/item/id/**", (route) => route.fulfill(quiet));
  await page.route("**/services/itemmanagement/workflow/allowedWorkflows/**", (route) =>
    route.fulfill(quiet),
  );
  await page.route("**/rest/content-explorer/translations/**", (route) => route.fulfill(quiet));
  await page.route("**/services/assembly/slot-relationships/**", (route) => route.fulfill(quiet));
  await page.route("**/services/itemmanagement/item/binary/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemEditorBinaryMeta: {
          contentId: "42",
          field: "attachment",
          filename: "stored.txt",
          contentType: "text/plain",
          present: true,
        },
      }),
    }),
  );
  await page.route("**/services/categorymanagement/category/all", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(CATEGORY_TREE),
    }),
  );
  await page.route("**/services/contenttypes/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(TYPE),
    }),
  );
  // Registered after the generic content-types stub so it wins for rules.
  await page.route("**/services/contenttypes/percFidelity/fields/*/ruleExpressions", (route) => {
    const field = decodeURIComponent(route.request().url().split("/fields/")[1].split("/")[0]);
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ContentTypeFieldRuleExpressions: { fieldName: field, ...(RULES[field] || {}) },
      }),
    });
  });
  await page.route("**/services/itemmanagement/item/fields/**", async (route) => {
    if (route.request().method() === "PUT") {
      if (puts) {
        puts.push(route.request());
      }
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

function watchNoise(page) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    if (/Failed to load resource:.*404/.test(text)) {
      return;
    }
    errors.push(text);
  });
  return errors;
}

test.describe("React Content Editor schema fidelity + taxonomy tree (#8341)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "tree selection, storageSize, preview/binary flags, and rules",
    { tag: ["@explorer-content-editor", "@editor", "@schema"] },
    async ({ page }) => {
      const puts = [];
      const errors = watchNoise(page);
      await stubEditorApis(page, { puts });

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator(`[data-testid="${TEST_IDS.form}"]`)).toBeVisible();

      // Taxonomy tree renders the category nodes and persists tree-ordered ids.
      const sports = page.locator('[data-testid="editor-checkboxtree-categories-cat2"]');
      await expect(sports).toBeVisible({ timeout: 15_000 });
      await sports.check();

      // storageSize caps the textarea and shows the character counter.
      const body = page.locator('[data-testid="editor-field-body"]');
      await expect(body).toHaveAttribute("maxlength", "5");
      await expect(page.locator('[data-testid="editor-field-counter-body"]')).toContainText(
        "3/5",
      );

      // Visibility rule does not match: row hides but keeps its stored value.
      const hidden = page.locator('[data-testid="editor-field-hidden_by_rule"]');
      await expect(hidden).toHaveAttribute("data-editor-kind", "rule-hidden");
      await expect(hidden).toHaveValue("keep-me");

      // Read-only rule matches: the control is locked.
      await expect(page.locator('[data-testid="editor-field-locked_by_rule"]')).toHaveAttribute(
        "readonly",
        "",
      );

      // showClearBinary=false: a present binary still loads without a Clear.
      await expect(page.locator('[data-testid="editor-file-name-attachment"]')).toContainText(
        "stored.txt",
        { timeout: 15_000 },
      );
      await expect(page.locator('[data-testid="editor-file-clear-attachment"]')).toHaveCount(0);

      await page.locator(`[data-testid="${TEST_IDS.save}"]`).click();
      await expect.poll(() => puts.length, { timeout: 15_000 }).toBeGreaterThan(0);
      const putReq = puts.find((request) => isItemFieldsPutUrl(request.url()));
      expect(putReq).toBeTruthy();
      const bodyJson = JSON.parse(putReq.postData() || "{}");
      const payload = bodyJson.ItemEditorFields || bodyJson;
      const byName = Object.fromEntries(
        (payload.fields || []).map((field) => [field.name, field.value]),
      );
      expect(byName.categories).toBe("cat1;cat2");
      expect(byName.hidden_by_rule).toBe("keep-me");

      // showInPreview=false hides the row on the read-only (view) surface.
      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=view"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="editor-field-row-sys_title"]')).toBeVisible();
      await expect(page.locator('[data-testid="editor-field-row-preview_secret"]')).toHaveCount(0);

      expect(errors, `console/page errors: ${errors.join(" | ")}`).toEqual([]);
    },
  );
});
