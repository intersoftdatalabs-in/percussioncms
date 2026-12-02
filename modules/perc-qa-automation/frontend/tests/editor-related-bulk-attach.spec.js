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
 * EditorHost related-content bulk attach: multi-pick existing items from a
 * folder and attach them to the selected slot in one run with a per-item
 * report (#7525 / #4532).
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-related-bulk-attach.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

function editorSpaUrl(baseUrl, query = "") {
  const root = String(baseUrl || "").replace(/\/$/, "");
  const params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
  params.set("entry", "editor");
  return `${root}/Rhythmyx/cm/app/spa.jsp?${params.toString()}`;
}

const FIELDS = {
  ItemEditorFields: {
    contentId: "42",
    contentType: "percPage",
    name: "Home",
    checkoutUser: "admin",
    fields: [{ name: "sys_title", value: "Home" }],
  },
};

function canvas() {
  return {
    SlotCanvas: {
      ownerId: 42,
      templateId: 7,
      slots: [
        {
          slotId: 9,
          name: "content",
          label: "Content",
          items: [],
        },
      ],
    },
  };
}

function folderChildren() {
  return {
    PathItem: [
      { name: "News", path: "/Sites/News/", type: "folder" },
      {
        id: "1-101-77",
        name: "About page",
        path: "/Sites/About/index",
        type: "page",
      },
      {
        id: "1-101-88",
        name: "Contact page",
        path: "/Sites/Contact/index",
        type: "page",
      },
    ],
  };
}

async function stubEditorApis(page, posted, failIds = []) {
  await page.route("**/itemmanagement/item/fields/**", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(FIELDS),
      });
      return;
    }
    await route.continue();
  });
  await page.route("**/itemmanagement/workflow/checkOut/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ checkOutUser: "admin", currentUser: "admin" }),
    });
  });
  await page.route("**/rest/editor/items/**/checkout", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ checkOutUser: "admin", currentUser: "admin" }),
    });
  });
  await page.route("**/itemmanagement/workflow/getTransitions/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ stateName: "Draft", transitionTriggers: [] }),
    });
  });
  await page.route("**/content-explorer/relationships/**/local", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ count: 0, links: [] }),
    });
  });
  await page.route("**/assembly/slot-relationships/canvas**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(canvas()),
    });
  });
  await page.route("**/pathmanagement/path/folder**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(folderChildren()),
    });
  });
  await page.route("**/assembly/slot-relationships", async (route) => {
    if (route.request().method() !== "POST") {
      await route.fallback();
      return;
    }
    const body = route.request().postData() || "";
    posted.push(body);
    let dependentId = 0;
    try {
      dependentId = Number(JSON.parse(body).dependentId) || 0;
    } catch {
      dependentId = 0;
    }
    if (failIds.includes(dependentId)) {
      await route.fulfill({
        status: 409,
        contentType: "text/plain",
        body: "Conflict",
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        SlotRelationship: {
          relationshipId: dependentId,
          ownerId: 42,
          dependentId,
          slotId: 9,
          templateId: 7,
          sortRank: 0,
        },
      }),
    });
  });
}

async function assertConsoleClean(page, pageErrors, consoleErrors) {
  expect(pageErrors, pageErrors.join("\n")).toEqual([]);
  const relatedConsole = consoleErrors.filter(
    (t) => !/Failed to load resource/i.test(t) && !/40[0349]/i.test(t),
  );
  expect(relatedConsole, relatedConsole.join("\n")).toEqual([]);
  await expectNoSeriousA11yViolations(page, {
    scope: '[data-testid="editor-related-panel"]',
  });
}

function watchErrors(page) {
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  return { pageErrors, consoleErrors };
}

async function openBulkDialog(page) {
  await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"), {
    waitUntil: "domcontentloaded",
  });
  await expect(page.getByTestId("editor-related-bulk-attach")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("editor-related-bulk-attach").click();
  await expect(page.getByTestId("editor-related-bulk-dialog")).toBeVisible();
  await expect(page.getByTestId("editor-related-bulk-loading")).toHaveCount(0);
}

test.describe("EditorHost related bulk attach", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(45_000);
    await loginAsAdmin(page);
  });

  test(
    "multi-picks two items and reports attached counts",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const { pageErrors, consoleErrors } = watchErrors(page);
      const posted = [];
      await stubEditorApis(page, posted, []);
      await openBulkDialog(page);
      const toggles = page.getByTestId("editor-related-bulk-toggle");
      await expect(toggles).toHaveCount(2);
      await toggles.nth(0).check();
      await toggles.nth(1).check();
      await expect(page.getByTestId("editor-related-bulk-selected")).toContainText("2");
      await page.getByTestId("editor-related-bulk-run").click();
      await expect(page.getByTestId("editor-related-bulk-summary")).toContainText(
        /Attached 2, skipped 0, failed 0/,
        { timeout: 20_000 },
      );
      const rows = page.getByTestId("editor-related-bulk-row");
      await expect(rows).toHaveCount(2);
      expect(posted).toHaveLength(2);
      expect(posted.some((body) => /"dependentId"\s*:\s*77/.test(body))).toBe(true);
      expect(posted.some((body) => /"dependentId"\s*:\s*88/.test(body))).toBe(true);
      await page.screenshot({ path: `test-results/live-proof-7525-bulk-attach.png` });
      await assertConsoleClean(page, pageErrors, consoleErrors);
    },
  );

  test(
    "cancel selects nothing and calls nothing",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const { pageErrors, consoleErrors } = watchErrors(page);
      const posted = [];
      await stubEditorApis(page, posted, []);
      await openBulkDialog(page);
      await page.getByTestId("editor-related-bulk-toggle").nth(0).check();
      await page.getByTestId("editor-related-bulk-cancel").click();
      await expect(page.getByTestId("editor-related-bulk-dialog")).toHaveCount(0);
      expect(posted).toEqual([]);
      await assertConsoleClean(page, pageErrors, consoleErrors);
    },
  );

  test(
    "a 409 stays a named failure in the per-item report",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const { pageErrors, consoleErrors } = watchErrors(page);
      const posted = [];
      await stubEditorApis(page, posted, [77]);
      await openBulkDialog(page);
      const toggles = page.getByTestId("editor-related-bulk-toggle");
      await expect(toggles).toHaveCount(2);
      await toggles.nth(0).check();
      await toggles.nth(1).check();
      await page.getByTestId("editor-related-bulk-run").click();
      await expect(page.getByTestId("editor-related-bulk-summary")).toContainText(
        /Attached 1, skipped 0, failed 1/,
        { timeout: 20_000 },
      );
      await expect(
        page.getByTestId("editor-related-bulk-row").filter({ hasText: /already attached/i }),
      ).toHaveCount(1);
      expect(posted).toHaveLength(2);
      await assertConsoleClean(page, pageErrors, consoleErrors);
    },
  );
});
