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
 * Admin LDAP (Directory) Import dialog (#8679 / parent #4530).
 *
 * Deterministic directory contract via route stubs (the H2 QA cell has
 * no directory server): status DISABLED shows the disabled banner;
 * status ENABLED with an empty find shows the empty state and keeps
 * Import disabled; status ENABLED with one stubbed user drove
 * search → select → import with the exact {@code ImportUsers} payload.
 *
 * Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/admin-ldap-import.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.
 *
 * Tags: {@code @admin-ldap-import} {@code @admin} {@code @ldap}
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { proofScreenshot } = require("./helpers/proof-shot");

const STATUS_GLOB = "**/user/user/external/status*";
const FIND_GLOB = "**/user/user/external/find/**";
const IMPORT_GLOB = "**/user/user/import*";

/**
 * @param {import("@playwright/test").Page} page
 * @param {string} status ENABLED | DISABLED
 */
async function stubLdapStatus(page, status) {
  await page.route(STATUS_GLOB, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        DirectoryServiceStatus: { status },
      }),
    });
  });
}

/**
 * @param {import("@playwright/test").Page} page
 * @param {{ name: string }[]} users
 */
async function stubLdapFind(page, users) {
  await page.route(FIND_GLOB, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(users),
    });
  });
}

/**
 * @param {import("@playwright/test").Page} page
 * @param {string[]} pageErrors
 * @param {string[]} consoleErrors
 */
function watchPageErrors(page, pageErrors, consoleErrors) {
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    if (!/favicon|Failed to load resource/i.test(text)) {
      consoleErrors.push(text);
    }
  });
}

/**
 * @param {import("@playwright/test").Page} page
 */
async function openUsersTab(page) {
  await page.goto(
    `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=users&_=${Date.now()}`,
    { waitUntil: "domcontentloaded" },
  );
  await expect(page.getByTestId("perc-admin-shell")).toBeVisible({
    timeout: 30_000,
  });
  const usersTab = page.getByTestId("tab-users");
  await expect(usersTab).toBeVisible({ timeout: 15_000 });
  if ((await usersTab.getAttribute("aria-selected")) !== "true") {
    await usersTab.click();
  }
  await expect(usersTab).toHaveAttribute("aria-selected", "true", {
    timeout: 15_000,
  });
  await expect(page.getByTestId("perc-users-section")).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByTestId("ldap-import-button")).toBeEnabled({
    timeout: 15_000,
  });
}

/**
 * @param {import("@playwright/test").Page} page
 */
async function openLdapDialog(page) {
  await page.getByTestId("ldap-import-button").click();
  const overlay = page.getByTestId("perc-ldap-dialog-overlay");
  await expect(overlay).toBeVisible({ timeout: 15_000 });
  return overlay;
}

test.describe("Admin LDAP Import dialog (#8679) @admin-ldap-import @admin @ldap", () => {
  test("disabled directory shows the not-configured banner and no search form", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const pageErrors = [];
    const consoleErrors = [];
    watchPageErrors(page, pageErrors, consoleErrors);

    await loginAsAdmin(page);
    await stubLdapStatus(page, "DISABLED");
    await openUsersTab(page);
    const overlay = await openLdapDialog(page);

    await expect(overlay).toContainText(/not configured or disabled/i, {
      timeout: 20_000,
    });
    await expect(page.getByTestId("ldap-search-input")).toHaveCount(0);
    await expect(page.getByTestId("ldap-import-submit")).toHaveCount(0);

    expect(pageErrors, pageErrors.join("\n")).toEqual([]);
    expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
  });

  test("enabled directory with no matches shows the empty state; Import stays disabled", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const pageErrors = [];
    const consoleErrors = [];
    watchPageErrors(page, pageErrors, consoleErrors);

    await loginAsAdmin(page);
    await stubLdapStatus(page, "ENABLED");
    await stubLdapFind(page, []);
    await openUsersTab(page);
    const overlay = await openLdapDialog(page);

    await expect(page.getByTestId("ldap-search-input")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("ldap-import-submit")).toBeDisabled();

    await page.getByTestId("ldap-search-input").fill("qa8679-nobody");
    await page.getByTestId("ldap-search-submit").click();

    await expect(overlay).toContainText(/no users found/i, {
      timeout: 20_000,
    });
    await expect(page.getByTestId("ldap-import-submit")).toBeDisabled();
    await expect(
      page.locator('[data-testid^="ldap-select-"]'),
    ).toHaveCount(0);

    expect(pageErrors, pageErrors.join("\n")).toEqual([]);
    expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
  });

  test("enabled directory: search, select, and import posts the ImportUsers payload", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const pageErrors = [];
    const consoleErrors = [];
    watchPageErrors(page, pageErrors, consoleErrors);

    await loginAsAdmin(page);
    await stubLdapStatus(page, "ENABLED");
    await stubLdapFind(page, [{ name: "qa.ldap.user" }]);

    /** @type {unknown} */
    let importPayload = null;
    await page.route(IMPORT_GLOB, async (route) => {
      importPayload = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "{}",
      });
    });

    await openUsersTab(page);
    const overlay = await openLdapDialog(page);
    await expect(page.getByTestId("ldap-search-input")).toBeVisible({
      timeout: 20_000,
    });

    await page.getByTestId("ldap-search-input").fill("qa.ldap");
    await page.getByTestId("ldap-search-submit").click();

    const selectBox = page.getByTestId("ldap-select-qa.ldap.user");
    await expect(selectBox).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("ldap-import-submit")).toBeDisabled();

    await selectBox.check();
    const importButton = page.getByTestId("ldap-import-submit");
    await expect(importButton).toBeEnabled();
    await expect(importButton).toContainText("(1)");

    await proofScreenshot(page, "issue-8679-admin-ldap-import.png");
    await importButton.click();

    await expect(overlay).toContainText(/imported successfully/i, {
      timeout: 20_000,
    });
    expect(importPayload).toMatchObject({
      ImportUsers: { externalUsers: [{ name: "qa.ldap.user" }] },
    });
    // Successful import clears the query and selection.
    await expect(page.getByTestId("ldap-search-input")).toHaveValue("");
    await expect(page.getByTestId("ldap-import-submit")).toBeDisabled();

    expect(pageErrors, pageErrors.join("\n")).toEqual([]);
    expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
  });
});
