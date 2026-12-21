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
 * Developer Action Menus & Extensions retired gap filters (#8735 / parent #1690).
 *
 * The client-side withoutStaleActionMenuWriteGap / withoutStaleExtensionWriteGap
 * filters are removed because the server adaptors no longer emit stale
 * write-gap strings. Proves the live Action Menu detail (Edit) and an immutable
 * Extension detail render no stale gap rows and that their REST detail
 * responses carry no stale designGaps. Zero-write.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-action-extension-gap-filters-retired.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");
const { proofScreenshot } = require("./helpers/proof-shot");

const STALE_GAP_PATTERN =
  /create\s*\/\s*update\s*\/\s*delete|usage\s*\/\s*command\s*\/\s*visibility|visibility context editing|cascading child|extension\s+(install|remove|create|update|delete|register)|parameter and method edit|extension method map editing|parameter dialog parity/i;

function developerSectionUrl(section) {
  const q = new URLSearchParams({
    entry: "developer",
    section,
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

/**
 * Same-origin fetch so OWASP CSRF + session cookies apply.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} path
 * @param {string} method
 * @returns {Promise<{status: number, text: string}>}
 */
async function inPageJson(page, path, method) {
  return page.evaluate(
    async ({ path: url, method: httpMethod }) => {
      const tokenObj = window.OWASP_CSRFTOKEN;
      const metaToken = document.querySelector('meta[name="_csrf"]');
      const metaHeader = document.querySelector('meta[name="_csrf_header"]');
      const token =
        (tokenObj && tokenObj.token) || (metaToken && metaToken.content) || "";
      const headerName =
        (metaHeader && metaHeader.content) || "OWASP-CSRFTOKEN";
      const headers = { Accept: "application/json" };
      if (token) {
        headers[headerName] = token;
      }
      const res = await fetch(url, {
        method: httpMethod,
        credentials: "same-origin",
        headers,
      });
      const text = await res.text();
      return { status: res.status, text };
    },
    { path, method },
  );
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

test.describe("Developer Action Menus & Extensions gap filters retired (#8735)", () => {
  test("Action Menu and Extension details carry no stale gap claims", async ({ page }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);

    // --- Action Menu detail (system Edit) ---
    await page.goto(developerSectionUrl("action-menus"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-am-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    const editRow = page.locator(
      catalogOpenByExactName("developer-am-open", "data-am-name", "Edit"),
    );
    await expect(editRow).toBeVisible({ timeout: 20_000 });
    await editRow.click();
    await expect(page.locator('[data-testid="developer-am-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    await page.locator('[data-testid="developer-am-editor-tab-security"]').click();
    const amGaps = page.locator('[data-testid="developer-am-gaps"]');
    await expect(amGaps).toBeVisible({ timeout: 20_000 });
    await expect(amGaps.locator("li")).toHaveCount(0);
    const amDetailText = (await page.locator('[data-testid="developer-am-detail"]').innerText()) || "";
    expect(
      amDetailText,
      `stale action-menu gap text rendered: ${amDetailText.slice(0, 300)}`,
    ).not.toMatch(STALE_GAP_PATTERN);

    const amRest = await inPageJson(
      page,
      "/Rhythmyx/services/actions/catalog/Edit",
      "GET",
    );
    expect(
      amRest.status,
      `GET action menu Edit should be 200 (got ${amRest.status}): ${amRest.text.slice(0, 200)}`,
    ).toBe(200);
    expect(
      amRest.text,
      `stale action-menu REST gap text: ${amRest.text.slice(0, 300)}`,
    ).not.toMatch(STALE_GAP_PATTERN);
    const amBody = JSON.parse(amRest.text);
    const amDetail = amBody.ActionMenu ?? amBody.actionMenu ?? amBody;
    const amGapsWire =
      amDetail && Array.isArray(amDetail.designGaps) ? amDetail.designGaps : [];
    expect(amGapsWire.length, `unexpected action-menu designGaps: ${JSON.stringify(amGapsWire)}`).toBe(0);

    await proofScreenshot(page, "issue-8735-action-menu-gap-filters.png");

    // --- Extension detail (first immutable system extension) ---
    await page.goto(developerSectionUrl("extensions"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-ex-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    const exOpen = page
      .locator('[data-testid="developer-ex-open"][data-immutable="true"]')
      .first();
    await expect(exOpen).toBeVisible({ timeout: 30_000 });
    const extName = await exOpen.getAttribute("data-ex-name");
    expect(extName, "extension row carries data-ex-name").toBeTruthy();
    await exOpen.click();
    await expect(page.locator('[data-testid="developer-ex-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="developer-ex-detail-loading"]')).toHaveCount(0, {
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="developer-ex-immutable-hint"]')).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.locator('[data-testid="developer-ex-gaps"]')).toHaveCount(0);
    const exDetailText = (await page.locator('[data-testid="developer-ex-detail"]').innerText()) || "";
    expect(
      exDetailText,
      `stale extension gap text rendered: ${exDetailText.slice(0, 300)}`,
    ).not.toMatch(STALE_GAP_PATTERN);

    const exRest = await inPageJson(
      page,
      `/Rhythmyx/services/extensions/catalog/item?key=${encodeURIComponent(extName)}`,
      "GET",
    );
    expect(
      exRest.status,
      `GET extension ${extName} should be 200 (got ${exRest.status}): ${exRest.text.slice(0, 200)}`,
    ).toBe(200);
    expect(
      exRest.text,
      `stale extension REST gap text: ${exRest.text.slice(0, 300)}`,
    ).not.toMatch(STALE_GAP_PATTERN);
    const exBody = JSON.parse(exRest.text);
    const exDetail = exBody.Extension ?? exBody.extension ?? exBody;
    const exGapsWire =
      exDetail && Array.isArray(exDetail.designGaps) ? exDetail.designGaps : [];
    expect(exGapsWire.length, `unexpected extension designGaps: ${JSON.stringify(exGapsWire)}`).toBe(0);

    await proofScreenshot(page, "issue-8735-extension-gap-filters.png");

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
