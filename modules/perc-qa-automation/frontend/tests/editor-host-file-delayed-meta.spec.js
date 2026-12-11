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
 * React Content Editor host — delayed binary metadata regression (#8050).
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor} {@code @file}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-file-delayed-meta.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  TEST_IDS,
  editorSpaUrl,
} = require("./helpers/editor-host-file-upload");

const FILE_NAME_ID = "editor-file-name-item_file_attachment";
const FILE_DOWNLOAD_ID = "editor-file-download-item_file_attachment";
const FILE_CLEAR_ID = "editor-file-clear-item_file_attachment";

const FIELDS = {
  ItemEditorFields: {
    contentId: "42",
    contentType: "percFile",
    name: "DelayedMeta",
    checkoutUser: "admin",
    fields: [{ name: "sys_title", value: "DelayedMeta" }],
  },
};

const TYPE = {
  ContentTypeDetail: {
    name: "percFile",
    fields: [
      { name: "sys_title", label: "Title", control: "sys_EditBox" },
      {
        name: "item_file_attachment",
        label: "File",
        control: "sys_File",
      },
    ],
  },
};

async function stubEditorWithDelayedBinaryMeta(page) {
  let resolveMeta;
  const metaGate = new Promise((resolve) => {
    resolveMeta = resolve;
  });
  let markMetaSeen;
  const metaSeen = new Promise((resolve) => {
    markMetaSeen = resolve;
  });
  const deletes = [];

  await page.route("**/services/itemmanagement/workflow/checkOut/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/rest/editor/items/**/checkout", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/services/contenttypes/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(TYPE),
    }),
  );
  await page.route("**/services/itemmanagement/item/fields/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(FIELDS),
    }),
  );
  await page.route("**/sys_resources/tinymce/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: "window.tinymce=undefined;",
    }),
  );
  await page.route("**/services/itemmanagement/item/binary/**", async (route) => {
    const method = route.request().method();
    if (method === "DELETE") {
      deletes.push(route.request().url());
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ItemEditorBinaryMeta: {
            contentId: "42",
            field: "item_file_attachment",
            filename: "",
            contentType: "",
            present: false,
          },
        }),
      });
      return;
    }
    if (method === "GET") {
      markMetaSeen();
      const meta = await metaGate;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ItemEditorBinaryMeta: meta }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemEditorBinaryMeta: {
          contentId: "42",
          field: "item_file_attachment",
          filename: "spec.pdf",
          present: true,
        },
      }),
    });
  });

  return {
    metaSeen,
    resolveMeta,
    deletes,
  };
}

test.describe("React Content Editor delayed binary metadata (#8050)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(45_000);
    await loginAsAdmin(page);
  });

  test(
    "preserves a locally picked filename when binary metadata resolves afterwards",
    { tag: ["@explorer-content-editor", "@editor", "@file"] },
    async ({ page }) => {
      const { metaSeen, resolveMeta } =
        await stubEditorWithDelayedBinaryMeta(page);

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.form}"]`)).toBeVisible({
        timeout: 20_000,
      });
      await metaSeen;
      await expect(page.locator(`[data-testid="${FILE_DOWNLOAD_ID}"]`)).toBeDisabled();

      await page
        .locator(`[data-testid="${TEST_IDS.fileInput}"]`)
        .setInputFiles({
          name: "spec.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from("%PDF-1.4 test"),
        });
      await expect(page.locator(`[data-testid="${FILE_NAME_ID}"]`)).toHaveText(
        "spec.pdf",
      );

      resolveMeta({
        contentId: "42",
        field: "item_file_attachment",
        filename: "",
        contentType: "",
        present: false,
      });

      await expect(page.locator(`[data-testid="${FILE_DOWNLOAD_ID}"]`)).toBeEnabled();
      await expect(page.locator(`[data-testid="${FILE_NAME_ID}"]`)).toHaveText(
        "spec.pdf",
      );
    },
  );

  test(
    "keeps cleared state and deletes stored binary on save when pick then clear happens before metadata resolves",
    { tag: ["@explorer-content-editor", "@editor", "@file"] },
    async ({ page }) => {
      const { metaSeen, resolveMeta, deletes } =
        await stubEditorWithDelayedBinaryMeta(page);

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.form}"]`)).toBeVisible({
        timeout: 20_000,
      });
      await metaSeen;

      await page
        .locator(`[data-testid="${TEST_IDS.fileInput}"]`)
        .setInputFiles({
          name: "spec.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from("%PDF-1.4 test"),
        });
      await expect(page.locator(`[data-testid="${FILE_NAME_ID}"]`)).toHaveText(
        "spec.pdf",
      );

      await page.locator(`[data-testid="${FILE_CLEAR_ID}"]`).click();
      await expect(page.locator(`[data-testid="${FILE_CLEAR_ID}"]`)).toHaveCount(0);

      resolveMeta({
        contentId: "42",
        field: "item_file_attachment",
        filename: "stored.pdf",
        contentType: "application/pdf",
        present: true,
      });

      await expect(page.locator(`[data-testid="${FILE_DOWNLOAD_ID}"]`)).toBeEnabled();
      await expect(page.locator(`[data-testid="${FILE_NAME_ID}"]`)).toHaveText(
        "No file attached",
      );
      await expect(page.locator(`[data-testid="${FILE_CLEAR_ID}"]`)).toHaveCount(0);

      await page.locator(`[data-testid="${TEST_IDS.save}"]`).click();
      await expect.poll(() => deletes.length).toBeGreaterThan(0);
    },
  );
});
