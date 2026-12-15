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
 * Developer Action Menus Copy to User (#8212 / UI-02 §8.3).
 *
 * POST /services/actions/{idOrName}/copy clones a system or user action
 * menu/entry into a new editable user copy. SPA "Copy to User" opens the new
 * copy on 2xx and leaves the catalog unchanged on cancel/error.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=…
 *     npm run test:surface -- --path tests/developer-action-menu-copy.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { confirmDeveloperCatalogDelete } = require("./helpers/developer-catalog-confirm");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

function developerActionMenusUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "action-menus",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

/** REST-safe unique action-menu name (no spaces, wildcards, or path characters). */
function uniqueActionMenuName(prefix) {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/g, "").slice(-4);
  const b = Math.random().toString(36).replace(/[^a-z0-9]/g, "").slice(2, 6);
  const suffix = `${a}${b}`.slice(0, 8);
  return `${prefix}${suffix || "x"}`;
}

async function bustModernAssetCache(page) {
  await page.route("**/cm/modern/assets/**", (route) => {
    const url = route.request().url();
    const sep = url.includes("?") ? "&" : "?";
    return route.continue({ url: `${url}${sep}cb=${Date.now()}` });
  });
}

async function openActionMenusCatalog(page) {
  await page.goto(developerActionMenusUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-am-panel"]');
  const empty = page.locator('[data-testid="developer-am-empty"]');
  const listError = page.locator('[data-testid="developer-am-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer action menus catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  await expect(page.locator('[data-testid="developer-am-new"]')).toBeVisible();
}

function attachConsoleGuards(page) {
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (err) => {
    pageErrors.push(String(err && err.message ? err.message : err));
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  return { pageErrors, consoleErrors };
}

function assertConsoleClean(pageErrors, consoleErrors) {
  expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
  const unexpectedConsole = consoleErrors.filter(
    (t) => !/Failed to load resource/i.test(t) && !/favicon/i.test(t),
  );
  expect(
    unexpectedConsole,
    `console error: ${unexpectedConsole.join(" | ")}`,
  ).toEqual([]);
}

function createdRow(page, menuName) {
  return page.locator(
    catalogOpenByExactName("developer-am-open", "data-am-name", menuName),
  );
}

/**
 * Same-origin fetch so OWASP CSRF + session cookies apply.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} path
 * @param {string} method
 * @param {object} [body]
 * @returns {Promise<{status: number, text: string}>}
 */
async function inPageJson(page, path, method, body) {
  return page.evaluate(
    async ({ path: url, method: httpMethod, body: payload }) => {
      const tokenObj = window.OWASP_CSRFTOKEN;
      const metaToken = document.querySelector('meta[name="_csrf"]');
      const metaHeader = document.querySelector('meta[name="_csrf_header"]');
      const token =
        (tokenObj && tokenObj.token) || (metaToken && metaToken.content) || "";
      const headerName =
        (metaHeader && metaHeader.content) || "OWASP-CSRFTOKEN";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers[headerName] = token;
      }
      const res = await fetch(url, {
        method: httpMethod,
        credentials: "same-origin",
        headers,
        body: payload === undefined ? undefined : JSON.stringify(payload),
      });
      const text = await res.text();
      return { status: res.status, text };
    },
    { path, method, body },
  );
}

function nameInJson(text, name) {
  return new RegExp(`"name"\\s*:\\s*"${name}"`).test(text);
}

test.describe("Developer action menu Copy to User (#8212 / UI-02 §8.3)", () => {
  test("UI copies system Edit to user, cancels without POST, opens editable copy, rejects duplicate", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await bustModernAssetCache(page);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    let copyPosts = 0;
    page.on("request", (req) => {
      if (req.method() === "POST" && req.url().includes("/services/actions/") && req.url().includes("/copy")) {
        copyPosts += 1;
      }
    });

    await loginAsAdmin(page);
    await openActionMenusCatalog(page);
    await expect(createdRow(page, "Edit")).toHaveCount(1, { timeout: 20_000 });
    await createdRow(page, "Edit").click();
    await expect(page.locator('[data-testid="developer-am-detail"]')).toBeVisible();
    const copyButton = page.locator('[data-testid="developer-am-copy-to-user"]');
    await expect(copyButton).toBeVisible({ timeout: 20_000 });

    // Cancel leaves catalog and request count unchanged.
    await copyButton.click();
    await expect(page.locator('[data-testid="developer-am-copy-dialog"]')).toBeVisible();
    await page.locator('[data-testid="developer-am-copy-name"]').fill(uniqueActionMenuName("qa8212c"));
    await page.locator('[data-testid="developer-am-copy-cancel"]').click();
    await expect(page.locator('[data-testid="developer-am-copy-dialog"]')).toHaveCount(0);
    expect(copyPosts).toBe(0);

    const copyName = uniqueActionMenuName("qa8212");
    await copyButton.click();
    const confirm = page.locator('[data-testid="developer-am-copy-confirm"]');
    await expect(confirm).toBeDisabled();
    await page.locator('[data-testid="developer-am-copy-name"]').fill("has space");
    await expect(confirm).toBeDisabled();
    await page.locator('[data-testid="developer-am-copy-name"]').fill(copyName);
    await expect(confirm).toBeEnabled();
    await confirm.click();

    await expect(page.locator('[data-testid="developer-am-copy-dialog"]')).toHaveCount(0, {
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="developer-am-name"]')).toHaveValue(copyName, {
      timeout: 20_000,
    });
    expect(copyPosts).toBe(1);
    // New copy opens as an editable user menu: Edit control enabled.
    await expect(page.locator('[data-testid="developer-am-lock-edit"]')).toBeEnabled();
    await expect(page.locator('[data-testid="developer-am-delete"]')).toBeVisible();
    const copiedGet = await inPageJson(
      page,
      `/Rhythmyx/services/actions/catalog/${encodeURIComponent(copyName)}`,
      "GET",
    );
    expect(
      copiedGet.status,
      `GET copied menu (got ${copiedGet.status}): ${copiedGet.text}`,
    ).toBe(200);
    expect(copiedGet.text).toContain(copyName);
    expect(copiedGet.text).toMatch(/"label"\s*:\s*"[^"]+"/);
    expect(copiedGet.text).toMatch(/sys_restUserMenu/);

    // Duplicate target name stays in the dialog with a named 409 error.
    await page.locator('[data-testid="developer-am-copy-to-user"]').click();
    await page.locator('[data-testid="developer-am-copy-name"]').fill(copyName);
    await page.locator('[data-testid="developer-am-copy-confirm"]').click();
    const copyError = page.locator('[data-testid="developer-am-copy-error"]');
    await expect(copyError).toBeVisible({ timeout: 20_000 });
    await expect(copyError).toContainText(/already exists/i);
    await expect(page.locator('[data-testid="developer-am-copy-dialog"]')).toBeVisible();
    await page.locator('[data-testid="developer-am-copy-cancel"]').click();
    await expect(page.locator('[data-testid="developer-am-copy-dialog"]')).toHaveCount(0);

    // Catalog lists both the source system menu and the new user copy.
    await page.locator('[data-testid="developer-am-back"]').click();
    await expect(page.locator('[data-testid="developer-am-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(createdRow(page, "Edit")).toHaveCount(1, { timeout: 20_000 });
    await expect(createdRow(page, copyName)).toHaveCount(1, { timeout: 20_000 });

    // Cleanup copied menu.
    await createdRow(page, copyName).click();
    await expect(page.locator('[data-testid="developer-am-delete"]')).toBeVisible({
      timeout: 20_000,
    });
    await page.locator('[data-testid="developer-am-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-am-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(createdRow(page, copyName)).toHaveCount(0);

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("REST copy returns created DTO, clones fields, 409 duplicate, 400 invalid, 404 missing", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);

    const source = await inPageJson(
      page,
      "/Rhythmyx/services/actions/catalog/Edit",
      "GET",
    );
    expect(source.status, `GET Edit (got ${source.status}): ${source.text}`).toBe(200);

    const copyName = uniqueActionMenuName("qa8212r");
    const copied = await inPageJson(
      page,
      "/Rhythmyx/services/actions/Edit/copy",
      "POST",
      { ActionMenuCopy: { name: copyName } },
    );
    expect(
      copied.status,
      `POST copy should be 200 (got ${copied.status}): ${copied.text}`,
    ).toBe(200);
    expect(nameInJson(copied.text, copyName), copied.text).toBeTruthy();
    expect(copied.text).toMatch(/sys_restUserMenu/);

    const duplicate = await inPageJson(
      page,
      "/Rhythmyx/services/actions/Edit/copy",
      "POST",
      { ActionMenuCopy: { name: copyName } },
    );
    expect(
      duplicate.status,
      `duplicate copy should be 409 (got ${duplicate.status}): ${duplicate.text}`,
    ).toBe(409);

    const invalid = await inPageJson(
      page,
      "/Rhythmyx/services/actions/Edit/copy",
      "POST",
      { ActionMenuCopy: { name: "has space" } },
    );
    expect(
      invalid.status,
      `invalid copy name should be 400 (got ${invalid.status}): ${invalid.text}`,
    ).toBe(400);

    const missing = await inPageJson(
      page,
      "/Rhythmyx/services/actions/NoSuchMenu8212/copy",
      "POST",
      { ActionMenuCopy: { name: uniqueActionMenuName("qa8212m") } },
    );
    expect(
      missing.status,
      `missing source copy should be 404 (got ${missing.status}): ${missing.text}`,
    ).toBe(404);

    const copiedGet = await inPageJson(
      page,
      `/Rhythmyx/services/actions/catalog/${encodeURIComponent(copyName)}`,
      "GET",
    );
    expect(copiedGet.status, copiedGet.text).toBe(200);
    expect(nameInJson(copiedGet.text, copyName), copiedGet.text).toBeTruthy();
    // Cloned label/url/menuType from the system Edit source are present.
    const sourceLabel = (source.text.match(/"label"\s*:\s*"([^"]*)"/) || [])[1];
    if (sourceLabel) {
      const copiedLabel = (copiedGet.text.match(/"label"\s*:\s*"([^"]*)"/) || [])[1];
      expect(copiedLabel, `copied label from ${source.text}`).toBe(sourceLabel);
    }

    // A user action menu is also a valid copy source.
    const userCopyName = uniqueActionMenuName("qa8212u");
    const userCopy = await inPageJson(
      page,
      `/Rhythmyx/services/actions/${encodeURIComponent(copyName)}/copy`,
      "POST",
      { ActionMenuCopy: { name: userCopyName } },
    );
    expect(
      userCopy.status,
      `user copy POST should be 200 (got ${userCopy.status}): ${userCopy.text}`,
    ).toBe(200);
    expect(nameInJson(userCopy.text, userCopyName), userCopy.text).toBeTruthy();
    const userCopyDel = await inPageJson(
      page,
      `/Rhythmyx/services/actions/${encodeURIComponent(userCopyName)}`,
      "DELETE",
    );
    expect(userCopyDel.status, `DELETE user copy (got ${userCopyDel.status}): ${userCopyDel.text}`).toBe(
      204,
    );

    const del = await inPageJson(
      page,
      `/Rhythmyx/services/actions/${encodeURIComponent(copyName)}`,
      "DELETE",
    );
    expect(del.status, `DELETE copy should be 204 (got ${del.status}): ${del.text}`).toBe(204);

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
