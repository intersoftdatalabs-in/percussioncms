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
 * React Content Editor host — Save and close / return-to-list (#7523,
 * parent #4532).
 *
 * <p>The header Save and close button persists through the same fields PUT
 * as Save, then navigates back to the invoking Explorer/list route. A
 * failed or save-blocked attempt stays on the item with the field-error
 * summary and never navigates. Closing with a dirty draft offers Save and
 * close / Discard / Cancel; Cancel changes nothing and calls nothing.</p>
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor} {@code @save}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-save-close.spec.js}</p>
 */

"use strict";

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const { editorSpaUrl } = require("./helpers/editor-host-save-fields");

const FIELDS = {
  ItemEditorFields: {
    contentId: "42",
    contentType: "percPage",
    name: "Home",
    checkoutUser: "admin",
    revision: 2,
    fields: [
      { name: "sys_title", value: "Home" },
      { name: "displaytitle", value: "Welcome" },
    ],
  },
};

const SAVED = {
  ItemEditorFields: {
    ...FIELDS.ItemEditorFields,
    revision: 3,
    fields: [
      { name: "sys_title", value: "Home" },
      { name: "displaytitle", value: "Updated" },
    ],
  },
};

const TYPE = {
  ContentTypeDetail: {
    name: "percPage",
    fields: [
      { name: "sys_title", label: "Title", control: "sys_EditBox" },
      { name: "displaytitle", label: "Display title", control: "sys_EditBox" },
    ],
  },
};

const TYPE_REQUIRED = {
  ContentTypeDetail: {
    name: "percPage",
    fields: [
      { name: "sys_title", label: "Title", control: "sys_EditBox" },
      {
        name: "displaytitle",
        label: "Display title",
        control: "sys_EditBox",
        required: true,
      },
    ],
  },
};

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

async function stubEditor(page, { puts, type, putStatus, putBody } = {}) {
  await page.route("**/services/itemmanagement/workflow/checkOut/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/rest/editor/items/**/checkout", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/rest/editor/items/**/checkin", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/services/contenttypes/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(type ?? TYPE),
    }),
  );
  await page.route("**/services/itemmanagement/workflow/getTransitions/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemStateTransition: { itemId: "42", stateName: "Draft", transitionTriggers: [] },
      }),
    }),
  );
  await page.route("**/services/itemmanagement/workflow/allowedWorkflows/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ choices: [] }),
    }),
  );
  await page.route("**/pathmanagement/path/item/id/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        PathItem: { id: "42", name: "Home", path: "//Folders/Lab/Home", type: "page" },
      }),
    }),
  );
  await page.route("**/rest/content-explorer/translations/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        itemId: 42,
        currentLocale: "en-us",
        variants: [],
      }),
    }),
  );
  await page.route("**/assembly/slot-relationships/canvas**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ SlotCanvas: { ownerId: 42, slots: [] } }),
    }),
  );
  await page.route("**/rest/content-explorer/relationships/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items: [] }),
    }),
  );
  await page.route("**/services/itemmanagement/item/fields/**", async (route) => {
    if (route.request().method() === "PUT") {
      if (Array.isArray(puts)) {
        puts.push(route.request().url());
      }
      await route.fulfill({
        status: putStatus ?? 200,
        contentType: "application/json",
        body: JSON.stringify(putBody ?? SAVED),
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
  await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
  await expect(page.getByTestId("editor-field-displaytitle")).toBeVisible({
    timeout: 20_000,
  });
}

test.describe("React Content Editor Save and close (#7523)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60_000);
    await loginAsAdmin(page);
  });

  test(
    "saves dirty fields then returns to the invoking list route",
    { tag: ["@explorer-content-editor", "@editor", "@save"] },
    async ({ page }) => {
      const puts = [];
      const pageErrors = [];
      consoleOn(page, pageErrors);
      await stubEditor(page, { puts });
      await openEditor(page);
      await expectNoSeriousA11yViolations(page, {
        scope: `[data-testid="editor-host"]`,
      });
      await page.getByTestId("editor-field-displaytitle").fill("Updated");
      await page.getByTestId("editor-save-close").scrollIntoViewIfNeeded();
      await page.screenshot({ path: "test-results/live-proof-7523-save-close.png" });
      await page.getByTestId("editor-save-close").click();
      await expect.poll(() => puts.length).toBe(1);
      await expect(page).toHaveURL(/\/explorer\?path=%2FFolders%2FLab/);
      await expect(page.getByTestId("editor-form")).toHaveCount(0);
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "failed PUT stays on the item with the error summary",
    { tag: ["@explorer-content-editor", "@editor", "@save"] },
    async ({ page }) => {
      const puts = [];
      const pageErrors = [];
      consoleOn(page, pageErrors);
      await stubEditor(page, { puts, putStatus: 500, putBody: {} });
      await openEditor(page);
      await page.getByTestId("editor-field-displaytitle").fill("Updated");
      await page.getByTestId("editor-save-close").click();
      await expect.poll(() => puts.length).toBe(1);
      await expect(page.getByTestId("editor-save-error")).toContainText(
        /could not save/i,
      );
      await expect(page).toHaveURL(/\/editor\?contentId=42&mode=edit/);
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "required blank blocks without a PUT or navigation",
    { tag: ["@explorer-content-editor", "@editor", "@save"] },
    async ({ page }) => {
      const puts = [];
      await stubEditor(page, { puts, type: TYPE_REQUIRED });
      await openEditor(page);
      await page.getByTestId("editor-field-displaytitle").fill("");
      await page.getByTestId("editor-save-close").click();
      await expect(page.getByTestId("editor-save-error")).toContainText(
        /required/i,
      );
      expect(puts).toEqual([]);
      await expect(page).toHaveURL(/\/editor\?contentId=42&mode=edit/);
    },
  );

  test(
    "close with a dirty draft offers Save and close, Discard, Cancel",
    { tag: ["@explorer-content-editor", "@editor", "@save"] },
    async ({ page }) => {
      const puts = [];
      const pageErrors = [];
      consoleOn(page, pageErrors);
      await stubEditor(page, { puts });
      await openEditor(page);
      await page.getByTestId("editor-field-displaytitle").fill("Updated");
      await page.getByTestId("editor-close").click();
      await expect(page.getByTestId("editor-unsaved-close")).toBeVisible();
      await expect(page.getByTestId("editor-unsaved-close-save")).toBeVisible();
      await expect(page.getByTestId("editor-unsaved-close-discard")).toBeVisible();
      await expect(page.getByTestId("editor-unsaved-close-cancel")).toBeVisible();
      await page.getByTestId("editor-unsaved-close-save").scrollIntoViewIfNeeded();
      await page.screenshot({ path: "test-results/live-proof-7523-unsaved-close.png" });
      await expectNoSeriousA11yViolations(page, {
        scope: `[data-testid="editor-unsaved-close"]`,
      });
      await page.getByTestId("editor-unsaved-close-cancel").click();
      await expect(page.getByTestId("editor-unsaved-close")).toHaveCount(0);
      expect(puts).toEqual([]);
      await expect(page.getByTestId("editor-field-displaytitle")).toHaveValue(
        "Updated",
      );
      await expect(page).toHaveURL(/\/editor\?contentId=42&mode=edit/);
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "discard drops the draft without a PUT",
    { tag: ["@explorer-content-editor", "@editor", "@save"] },
    async ({ page }) => {
      const puts = [];
      await stubEditor(page, { puts });
      await openEditor(page);
      await page.getByTestId("editor-field-displaytitle").fill("Updated");
      await page.getByTestId("editor-close").click();
      await expect(page.getByTestId("editor-unsaved-close-discard")).toBeVisible();
      await page.getByTestId("editor-unsaved-close-discard").click();
      await expect(page.getByTestId("editor-unsaved-close")).toHaveCount(0);
      expect(puts).toEqual([]);
      await expect(page.getByTestId("editor-field-displaytitle")).toHaveValue(
        "Welcome",
      );
    },
  );

  test(
    "dialog Save and close persists then closes",
    { tag: ["@explorer-content-editor", "@editor", "@save"] },
    async ({ page }) => {
      const puts = [];
      const pageErrors = [];
      consoleOn(page, pageErrors);
      await stubEditor(page, { puts });
      await openEditor(page);
      await page.getByTestId("editor-field-displaytitle").fill("Updated");
      await page.getByTestId("editor-close").click();
      await expect(page.getByTestId("editor-unsaved-close-save")).toBeVisible();
      await page.getByTestId("editor-unsaved-close-save").click();
      await expect.poll(() => puts.length).toBe(1);
      await expect(page.getByTestId("editor-unsaved-close")).toHaveCount(0);
      await expect(page.getByTestId("editor-saved")).toBeVisible();
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "dialog Save and close with a failed PUT stays on the item",
    { tag: ["@explorer-content-editor", "@editor", "@save"] },
    async ({ page }) => {
      const puts = [];
      await stubEditor(page, { puts, putStatus: 409, putBody: {} });
      await openEditor(page);
      await page.getByTestId("editor-field-displaytitle").fill("Updated");
      await page.getByTestId("editor-close").click();
      await expect(page.getByTestId("editor-unsaved-close-save")).toBeVisible();
      await page.getByTestId("editor-unsaved-close-save").click();
      await expect.poll(() => puts.length).toBe(1);
      await expect(page.getByTestId("editor-unsaved-close")).toHaveCount(0);
      await expect(page.getByTestId("editor-save-error")).toContainText(
        /newer revision|stale/i,
      );
      await expect(page).toHaveURL(/\/editor\?contentId=42&mode=edit/);
    },
  );
});
