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
 * React Content Editor stale-revision save retry (#7586, parent #4532).
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-save-stale-retry.spec.js}</p>
 *
 * <p>Logical CMS URL paths use {@code /} (not OS file separators).</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const {
  TEST_IDS,
  editorSpaUrl,
} = require("./helpers/editor-host-save-fields");

const TYPE = {
  ContentTypeDetail: {
    name: "percPage",
    fields: [
      { name: "sys_title", label: "Title", control: "sys_EditBox" },
      { name: "displaytitle", label: "Display title", control: "sys_EditBox" },
    ],
  },
};

function fieldsPayload(title, sysTitle, revision) {
  return {
    ItemEditorFields: {
      contentId: "42",
      contentType: "percPage",
      name: "Home",
      checkoutUser: "admin",
      revision,
      fields: [
        { name: "sys_title", value: sysTitle },
        { name: "displaytitle", value: title },
      ],
    },
  };
}

async function stubEditorApis(page, { alwaysConflict = false } = {}) {
  const calls = { puts: 0, gets: 0, putBodies: [] };
  // Registered first so later field/workflow stubs win. Keeps fake id 42
  // off the QA server log; the browser still ignores failed-resource noise.
  await page.route("**/services/**", (route) =>
    route.fulfill({ status: 404, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/rest/**", (route) =>
    route.fulfill({ status: 404, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/services/itemmanagement/workflow/checkOut/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/rest/editor/items/**/checkout", (route) =>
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
          transitionTriggers: [],
        },
      }),
    }),
  );
  await page.route("**/rest/content-explorer/translations/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ itemId: 42, locale: "en-us", variants: [] }),
    }),
  );
  await page.route("**/services/assembly/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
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
      calls.puts += 1;
      calls.putBodies.push(route.request().postDataJSON());
      if (alwaysConflict || calls.puts === 1) {
        await route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({ Error: { message: "stale revision" } }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(fieldsPayload("Updated", "Home-v2", 8)),
      });
      return;
    }
    calls.gets += 1;
    if (calls.gets === 1) {
      // Initial load: revision 2.
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(fieldsPayload("Welcome", "Home", 2)),
      });
      return;
    }
    // Reloads (retry + post-save refresh): another author moved sys_title
    // to Home-v2 on revision 7; the refresh after the retry PUT is rev 8.
    const saved = calls.puts > 1;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        fieldsPayload(saved ? "Updated" : "Welcome", "Home-v2", saved ? 8 : 7),
      ),
    });
  });
  return calls;
}

function trackPageProblems(page) {
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    if (text.includes("Failed to load resource")) {
      return;
    }
    pageErrors.push(text);
  });
  return pageErrors;
}

function putFieldMap(body) {
  // The fields PUT posts the bare ItemEditorFields object (see
  // saveItemEditorFields); the { ItemEditorFields } envelope is only on
  // GET responses.
  const fields = ((body || {}).fields || []);
  return Object.fromEntries(fields.map((f) => [f.name, f.value]));
}

test.describe("React Content Editor stale-revision save retry", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(45_000);
    await loginAsAdmin(page);
  });

  test(
    "409 shows the stale banner with retry; retry reloads, keeps the edit, and saves",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const pageErrors = trackPageProblems(page);
      const calls = await stubEditorApis(page);
      const titleField = () => page.locator('[data-testid="editor-field-displaytitle"]');

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(titleField()).toHaveValue("Welcome", { timeout: 20_000 });
      await titleField().fill("Updated");
      await page.locator(`[data-testid="${TEST_IDS.save}"]`).click();
      // First PUT hit the stale revision: the banner names the newer
      // revision and offers the retry action — never a false Saved.
      await expect(page.locator(`[data-testid="${TEST_IDS.saveError}"]`)).toBeVisible();
      await expect(page.locator(`[data-testid="${TEST_IDS.saveError}"]`)).toContainText(
        /newer revision/i,
      );
      await expect(page.locator('[data-testid="editor-retry-stale-save"]')).toBeVisible();
      await expect(page.locator('[data-testid="editor-saved"]')).toHaveCount(0);
      expect(calls.puts).toBe(1);

      await page.locator('[data-testid="editor-retry-stale-save"]').click();
      // Retry reloaded revision 7, kept the displaytitle edit, took the
      // untouched sys_title from the reload, and the PUT succeeded.
      await expect(page.locator('[data-testid="editor-saved"]')).toBeVisible({ timeout: 20_000 });
      await expect(page.locator(`[data-testid="${TEST_IDS.saveError}"]`)).toHaveCount(0);
      expect(calls.puts).toBe(2);
      const retryBody = calls.putBodies[1];
      expect(retryBody.revision).toBe(7);
      expect(putFieldMap(retryBody).displaytitle).toBe("Updated");
      expect(putFieldMap(retryBody).sys_title).toBe("Home-v2");
      await expect(page.locator('[data-testid="editor-revision"]')).toContainText(/Revision 7|Revision 8/);
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="editor-host"]',
        exclude: ['[data-testid="translations-panel"]'],
      });
    },
  );

  test(
    "a repeated 409 on retry keeps the stale banner and never claims success",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const pageErrors = trackPageProblems(page);
      const calls = await stubEditorApis(page, { alwaysConflict: true });
      const titleField = () => page.locator('[data-testid="editor-field-displaytitle"]');

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(titleField()).toHaveValue("Welcome", { timeout: 20_000 });
      await titleField().fill("Updated");
      await page.locator(`[data-testid="${TEST_IDS.save}"]`).click();
      await expect(page.locator('[data-testid="editor-retry-stale-save"]')).toBeVisible();
      await page.locator('[data-testid="editor-retry-stale-save"]').click();
      await expect.poll(() => calls.puts).toBeGreaterThan(1);
      await expect(page.locator(`[data-testid="${TEST_IDS.saveError}"]`)).toBeVisible();
      await expect(page.locator('[data-testid="editor-retry-stale-save"]')).toBeVisible();
      await expect(page.locator('[data-testid="editor-saved"]')).toHaveCount(0);
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "stale 409 drops persisted anchors so a reload shows no obsolete summary (#7877)",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const pageErrors = trackPageProblems(page);
      const calls = await stubEditorApis(page, { alwaysConflict: true });
      const titleField = () => page.locator('[data-testid="editor-field-displaytitle"]');

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(titleField()).toHaveValue("Welcome", { timeout: 20_000 });
      // A prior blocked save left persisted anchors behind for this item;
      // the reload resurrects the obsolete validation summary from them.
      await page.evaluate(() => {
        sessionStorage.setItem(
          "perc-editor-fielderrors-42",
          JSON.stringify({
            version: 1,
            contentId: "42",
            savedAt: new Date().toISOString(),
            errors: { sys_title: "Title cannot be blank" },
          }),
        );
      });
      await page.reload();
      await expect(titleField()).toHaveValue("Welcome", { timeout: 20_000 });
      await expect(page.locator('[data-testid="editor-field-error-summary"]')).toHaveCount(1);

      await titleField().fill("Updated");
      await page.locator(`[data-testid="${TEST_IDS.save}"]`).click();
      // The stale banner replaces the field summary and drops the
      // persisted anchors with it.
      await expect(page.locator('[data-testid="editor-retry-stale-save"]')).toBeVisible();
      await expect(page.locator('[data-testid="editor-field-error-summary"]')).toHaveCount(0);

      // A reload after the stale failure must not resurrect the obsolete
      // summary from the prior blocked save.
      await page.reload();
      await expect(titleField()).toHaveValue("Welcome", { timeout: 20_000 });
      await expect(page.locator('[data-testid="editor-field-error-summary"]')).toHaveCount(0);
      await expect(page.locator(`[data-testid="${TEST_IDS.saveError}"]`)).toHaveCount(0);
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );
});
