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
 * PublishingShell server configuration (#8900, parent #4530).
 *
 * Expands the former form-field-presence smoke into client validation
 * (empty name, then FTP driver required fields), dirty-form cancel
 * (in-app discard confirm keeps edits on Cancel, discards on OK, and
 * never POSTs), clean close without a confirm, and reload stability
 * (unsaved server edits do not survive a reload — the editor reopens
 * blank). Server-create POSTs are counted via route mock so validation
 * and cancel paths prove they post nothing.
 *
 * Surface filter (H2 QA / agent path):
 *   cd modules/perc-qa-automation/frontend
 *   npm run test:surface -- --path tests/publishing/serverConfig.spec.js
 *
 * QA mode: perc-devctl qa-up → qa-health → TEST_CMS_URL → test:surface.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("../helpers/auth");

function trackJsErrors(page) {
  const jsErrors = [];
  page.on("pageerror", (err) => jsErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    if (
      text.includes("status of 400") ||
      text.includes("status of 403") ||
      text.includes("status of 409") ||
      text.includes("Download the React DevTools")
    ) {
      return;
    }
    jsErrors.push(text);
  });
  return jsErrors;
}

async function openAddServer(page) {
  await page.goto(
    `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=publish&_=${Date.now()}`,
  );
  await expect(page.getByTestId("publish-section-sites")).toBeVisible({
    timeout: 30000,
  });
  const cards = page.locator(
    "[data-testid='publish-section-sites'] [role='listitem']",
  );
  await expect(cards.first()).toBeVisible({ timeout: 30000 });
  await cards.first().click();
  await expect(page.getByTestId("publish-site-workspace")).toBeVisible();
  await page.getByTestId("publish-add-server").click();
  await expect(page.getByTestId("publish-server-editor")).toBeVisible({
    timeout: 20000,
  });
}

function editor(page) {
  return page.getByTestId("publish-server-editor");
}

async function clickEditorBack(page) {
  await editor(page).getByRole("button", { name: /^Back$/i }).click();
}

test.describe("PublishingShell server configuration (#8900)", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test("validation blocks empty name and missing FTP fields without posting", async ({
    page,
  }) => {
    const jsErrors = trackJsErrors(page);
    const posts = [];
    await page.route("**/publishmanagement/servers/**", (route) => {
      if (route.request().method() === "POST") {
        posts.push(route.request().postDataJSON());
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(route.request().postDataJSON() || {}),
        });
      }
      return route.continue();
    });

    await openAddServer(page);

    // Local driver is the default: name is its only required field.
    await expect(page.locator("#driver")).toHaveValue("Local");
    await expect(page.getByTestId("driver-local")).toBeVisible();
    await expect(page.locator("#serverName")).toHaveValue("");

    await page.getByTestId("publish-server-save").click();
    await expect(editor(page).getByRole("alert")).toContainText(
      /Missing required:.*serverName/i,
    );
    await expect(editor(page)).toBeVisible();
    expect(posts, "validation failure must not POST").toEqual([]);

    // Switching to FTP swaps in its required fields; name alone is not enough.
    await page.locator("#driver").selectOption("FTP");
    await expect(page.getByTestId("driver-ftp")).toBeVisible();
    await expect(page.getByTestId("drv-serverip")).toBeVisible();
    await page.locator("#serverName").fill(`Cfg8900-${Date.now()}`);
    await page.getByTestId("publish-server-save").click();
    const alert = editor(page).getByRole("alert");
    await expect(alert).toContainText(/serverip/i);
    await expect(alert).toContainText(/userid/i);
    await expect(alert).toContainText(/port/i);
    await expect(editor(page)).toBeVisible();
    expect(posts, "FTP validation failure must not POST").toEqual([]);

    expect(jsErrors, `console/page errors: ${jsErrors.join("\n")}`).toEqual([]);
  });

  test("dirty cancel keeps edits, discard closes, clean close skips confirm, and reload reopens blank", async ({
    page,
  }) => {
    const jsErrors = trackJsErrors(page);
    const posts = [];
    await page.route("**/publishmanagement/servers/**", (route) => {
      if (route.request().method() === "POST") {
        posts.push(route.request().postDataJSON());
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(route.request().postDataJSON() || {}),
        });
      }
      return route.continue();
    });

    await openAddServer(page);
    const name = `Dirty8900-${Date.now()}`;
    await page.locator("#serverName").fill(name);

    // Dirty Back → in-app discard confirm; Cancel keeps the edit.
    await clickEditorBack(page);
    await expect(page.getByTestId("publishing-dirty-confirm")).toBeVisible({
      timeout: 20000,
    });
    await expect(
      page.getByTestId("publishing-dirty-confirm-body"),
    ).toContainText(/Discard/i);
    await page.getByTestId("publishing-dirty-confirm-cancel").click();
    await expect(page.getByTestId("publishing-dirty-confirm")).toHaveCount(0);
    await expect(editor(page)).toBeVisible();
    await expect(page.locator("#serverName")).toHaveValue(name);
    expect(posts, "cancelled edits must not POST").toEqual([]);

    // Dirty Back again → OK discards and returns to the workspace.
    await clickEditorBack(page);
    await expect(page.getByTestId("publishing-dirty-confirm")).toBeVisible();
    await page.getByTestId("publishing-dirty-confirm-ok").click();
    await expect(editor(page)).toBeHidden({ timeout: 20000 });
    await expect(page.getByTestId("publish-site-workspace")).toBeVisible();
    await expect(page.getByTestId("publish-add-server")).toBeVisible();

    // Clean (unedited) editor closes immediately, with no confirm dialog.
    await page.getByTestId("publish-add-server").click();
    await expect(editor(page)).toBeVisible();
    await clickEditorBack(page);
    await expect(editor(page)).toBeHidden({ timeout: 20000 });
    await expect(page.getByTestId("publishing-dirty-confirm")).toHaveCount(0);

    // Reload stability: an unsaved name never persists across a reload.
    await page.getByTestId("publish-add-server").click();
    await expect(editor(page)).toBeVisible();
    await page.locator("#serverName").fill(name);
    await page.reload();
    await expect(page.getByTestId("publish-section-sites")).toBeVisible({
      timeout: 30000,
    });
    const cards = page.locator(
      "[data-testid='publish-section-sites'] [role='listitem']",
    );
    await expect(cards.first()).toBeVisible({ timeout: 30000 });
    await cards.first().click();
    await page.getByTestId("publish-add-server").click();
    await expect(editor(page)).toBeVisible({ timeout: 20000 });
    await expect(page.locator("#serverName")).toHaveValue("");
    expect(posts).toEqual([]);

    expect(jsErrors, `console/page errors: ${jsErrors.join("\n")}`).toEqual([]);
  });
});
