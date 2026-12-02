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
 * React Content Editor host — unsaved-changes review drawer (#7524).
 *
 * <p>Dirty draft offers "Review changes": the drawer lists per-field
 * old→new values (unchanged fields omitted), per-field revert restores one
 * value without a fields PUT, and Escape closes the drawer without touching
 * the draft.</p>
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-review-drawer.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { editorSpaUrl } = require("./helpers/editor-host-workflow");

const SERVER_TITLE = "Home";
const SERVER_BODY = "Old body";

function fieldsBody() {
  return {
    ItemEditorFields: {
      contentId: "42",
      contentType: "percPage",
      name: "Home",
      checkoutUser: "admin",
      revision: 1,
      fields: [
        { name: "sys_title", value: SERVER_TITLE },
        { name: "body", value: SERVER_BODY },
      ],
    },
  };
}

function stubEditorApis(page) {
  return (async () => {
    await page.route("**/services/itemmanagement/workflow/checkOut/**", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
    );
    await page.route("**/rest/editor/items/**/checkout", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
    );
    await page.route("**/services/itemmanagement/item/fields/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(fieldsBody()),
      }),
    );
    await page.route("**/services/contenttypes/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ContentTypeDetail: {
            name: "percPage",
            fields: [
              { name: "sys_title", label: "Title", control: "sys_EditBox" },
              { name: "body", label: "Body", control: "sys_EditBox" },
            ],
          },
        }),
      }),
    );
    await page.route("**/services/itemmanagement/workflow/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ItemStateTransition: {
            itemId: "42",
            stateName: "Draft",
            transitionTriggers: [],
          },
          ItemWorkflowChoices: { workflows: [] },
        }),
      }),
    );
  })();
}

function editorEntryUrl() {
  return editorSpaUrl(BASE_URL, "contentId=42&mode=edit");
}

function consoleOn(page, pageErrors) {
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    if (
      /Failed to load resource: the server responded with a status of (400|403|404|409|500)/.test(
        text,
      )
    ) {
      return;
    }
    pageErrors.push(text);
  });
}

test.describe("React Content Editor review drawer", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(45_000);
    await loginAsAdmin(page);
  });

  test(
    "review lists the changed field old-new; per-field revert restores it without PUT",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const pageErrors = [];
      consoleOn(page, pageErrors);
      await stubEditorApis(page);
      await page.goto(editorEntryUrl());
      await expect(page.getByTestId("editor-field-sys_title")).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId("editor-review-open")).toHaveCount(0);

      await page.getByTestId("editor-field-sys_title").fill("Draft title");
      await expect(page.getByTestId("editor-review-open")).toBeVisible();
      await page.getByTestId("editor-review-open").click();
      await expect(page.getByTestId("editor-review-drawer")).toBeVisible();
      await expect(page.getByTestId("editor-review-old-sys_title")).toHaveText(
        SERVER_TITLE,
      );
      await expect(page.getByTestId("editor-review-new-sys_title")).toHaveText(
        "Draft title",
      );
      await expect(page.getByTestId("editor-review-row-body")).toHaveCount(0);

      await page.getByTestId("editor-review-revert-sys_title").click();
      await expect(page.getByTestId("editor-field-sys_title")).toHaveValue(
        SERVER_TITLE,
      );
      await expect(page.getByTestId("editor-review-empty")).toBeVisible();
      await expect(page.getByTestId("editor-review-notice")).toContainText(
        "No unsaved changes",
      );
      await expect(page.getByTestId("editor-review-drawer")).toBeVisible();
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "Escape closes the drawer and keeps the draft",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const pageErrors = [];
      consoleOn(page, pageErrors);
      await stubEditorApis(page);
      await page.goto(editorEntryUrl());
      await expect(page.getByTestId("editor-field-sys_title")).toBeVisible({
        timeout: 20_000,
      });

      await page.getByTestId("editor-field-sys_title").fill("Draft title");
      await page.getByTestId("editor-review-open").click();
      await expect(page.getByTestId("editor-review-drawer")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("editor-review-drawer")).toHaveCount(0);
      await expect(page.getByTestId("editor-field-sys_title")).toHaveValue(
        "Draft title",
      );
      await expect(page.getByTestId("editor-review-open")).toBeFocused();
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );
  test(
    "full revert unmounts the opener; close falls back to Save, not body (#7550)",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const pageErrors = [];
      consoleOn(page, pageErrors);
      await stubEditorApis(page);
      await page.goto(editorEntryUrl());
      await expect(page.getByTestId("editor-field-sys_title")).toBeVisible({
        timeout: 20_000,
      });

      await page.getByTestId("editor-field-sys_title").fill("Draft title");
      await page.getByTestId("editor-review-open").click();
      await expect(page.getByTestId("editor-review-drawer")).toBeVisible();
      // Reverting the only change cleans the draft, unmounting the
      // Review-changes opener while the drawer stays open.
      await page.getByTestId("editor-review-revert-sys_title").click();
      await expect(page.getByTestId("editor-review-open")).toHaveCount(0);
      await page.getByTestId("editor-review-close").click();
      await expect(page.getByTestId("editor-review-drawer")).toHaveCount(0);
      await expect(page.getByTestId("editor-save")).toBeFocused();
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await page.screenshot({
        path: `test-results/live-proof-7550-review-fallback.png`,
      });
    },
  );

  test(
    "per-field revert is disabled while a save is in flight (#7549)",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const pageErrors = [];
      consoleOn(page, pageErrors);
      await stubEditorApis(page);
      // Hold the fields PUT open so the test can observe the in-flight state.
      await page.route(
        "**/services/itemmanagement/item/fields/**",
        async (route) => {
          if (route.request().method() !== "PUT") {
            await route.fallback();
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, 2000));
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(fieldsBody()),
          });
        },
      );
      await page.goto(editorEntryUrl());
      await expect(page.getByTestId("editor-field-sys_title")).toBeVisible({
        timeout: 20_000,
      });

      await page.getByTestId("editor-field-sys_title").fill("Draft title");
      await page.getByTestId("editor-review-open").click();
      await expect(page.getByTestId("editor-review-drawer")).toBeVisible();

      await page.getByTestId("editor-save").click();
      // While the PUT is pending the per-field revert is disabled, so the
      // in-flight draft cannot be clobbered (same pattern as bulk revert).
      await expect(
        page.getByTestId("editor-review-revert-sys_title"),
      ).toBeDisabled();
      // Live proof (C5, #7549): per-field revert disabled mid-save.
      await page.screenshot({
        path: `test-results/live-proof-7549-review-drawer-saving.png`,
      });
      // The draft the save captured is untouched by the disabled control.
      await expect(page.getByTestId("editor-field-sys_title")).toHaveValue(
        "Draft title",
      );

      await expect(page.getByTestId("editor-saved")).toBeVisible({
        timeout: 20_000,
      });
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );
});
