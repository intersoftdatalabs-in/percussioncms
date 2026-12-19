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
 * Developer UI Elements — Display Formats / Searches / Views copy & Display
 * Format rename (#8548, parent #1690; UI-05..UI-07, §3.2, §5.6).
 *
 * UI flow: copy packaged/system rows into editable user copies from the detail
 * toolbar (Display Format Default, Search Default_Search, View View_All) and
 * rename the copied Display Format through the General-tab Rename display
 * format section. A second test covers REST validation/conflict handling
 * (duplicate 409 / invalid 400 / missing 404 / protected view 409).
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up --cell-suffix -8548
 *   python docker/scripts/perc-devctl.py qa-health --cell-suffix -8548
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-ui-elements-copy-rename.spec.js
 *   perc-devctl qa-down --cell-suffix -8548
 * </pre>
 *
 * Tags: @ui-05 @ui-06 @ui-07 @ui-elements-copy @display-format-rename @developer @smoke @ui
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function developerUrl(section) {
  const q = new URLSearchParams({
    entry: "developer",
    section,
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function uniqueName(prefix) {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/g, "").slice(-4);
  const b = Math.random().toString(36).replace(/[^a-z0-9]/g, "").slice(2, 6);
  return `${prefix}${a}${b}`.slice(0, 40);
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
      const headerName = (metaHeader && metaHeader.content) || "OWASP-CSRFTOKEN";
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

async function deleteIfPresent(page, service, name) {
  await inPageJson(page, `/Rhythmyx/services/${service}/${encodeURIComponent(name)}`, "DELETE");
}

async function openCatalog(page, section, panelTestId) {
  await page.goto(developerUrl(section), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator(`[data-testid="${panelTestId}"]`);
  const error = page.locator(`[data-testid="${panelTestId.replace("-panel", "-error")}"]`);
  await expect(panel.or(error).first()).toBeVisible({ timeout: 30_000 });
  if (await error.isVisible()) {
    throw new Error(
      `Developer ${section} catalog error: ${(await error.innerText()).trim()}`,
    );
  }
  return panel;
}

async function openByName(page, section, panelTestId, openTestId, dataAttr, name) {
  await openCatalog(page, section, panelTestId);
  const open = page.locator(`[data-testid="${openTestId}"][${dataAttr}="${name}"]`);
  await expect(open).toHaveCount(1, { timeout: 30_000 });
  await open.click();
}

test.describe("Developer UI elements copy and Display Format rename (#8548)", () => {
  test("copies Display Format, Search, and View from system rows and renames the Display Format @ui-05 @ui-06 @ui-07 @ui-elements-copy @display-format-rename @developer @smoke @ui", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);

    const dfCopy = uniqueName("qa8548df");
    const dfRenamed = uniqueName("qa8548dfr");
    const searchCopy = uniqueName("qa8548sr");
    const viewCopy = uniqueName("qa8548vw");
    const created = { displayformats: [], searches: [], views: [] };

    try {
      // --- Display Format: copy packaged Default -> rename the user copy ---
      created.displayformats.push(dfCopy, dfRenamed);
      await openByName(
        page,
        "display-formats",
        "developer-df-panel",
        "developer-df-open",
        "data-df-name",
        "Default",
      );
      await expect(page.locator('[data-testid="developer-df-detail-title"]')).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.locator('[data-testid="developer-df-copy-action"]')).toBeVisible();
      await expect(page.locator('[data-testid="developer-df-rename-unavailable"]')).toBeVisible();

      await page.locator('[data-testid="developer-df-copy-action"]').click();
      const dfDialog = page.locator('[data-testid="developer-df-copy-dialog"]');
      await expect(dfDialog).toBeVisible();
      const dfConfirm = page.locator('[data-testid="developer-df-copy-confirm"]');
      await expect(dfConfirm).toBeDisabled();
      await page.locator('[data-testid="developer-df-copy-name"]').fill("has space");
      await expect(dfConfirm).toBeDisabled();
      await page.locator('[data-testid="developer-df-copy-name"]').fill(dfCopy);
      await expect(dfConfirm).toBeEnabled();
      await dfConfirm.click();
      await expect(dfDialog).toHaveCount(0, { timeout: 30_000 });
      await expect(page.locator('[data-testid="developer-df-name"]')).toHaveValue(dfCopy, {
        timeout: 30_000,
      });
      const copiedDfGet = await inPageJson(
        page,
        `/Rhythmyx/services/displayformats/${encodeURIComponent(dfCopy)}`,
        "GET",
      );
      expect(copiedDfGet.status, `GET copied display format: ${copiedDfGet.text}`).toBe(200);

      await page.locator('[data-testid="developer-df-rename-name"]').fill(dfRenamed);
      await page.locator('[data-testid="developer-df-rename-save"]').click();
      await expect(page.locator('[data-testid="developer-df-rename-notice"]')).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.locator('[data-testid="developer-df-name"]')).toHaveValue(
        dfRenamed,
        { timeout: 30_000 },
      );
      const oldDfGet = await inPageJson(
        page,
        `/Rhythmyx/services/displayformats/${encodeURIComponent(dfCopy)}`,
        "GET",
      );
      expect(oldDfGet.status, `old display format name should be gone: ${oldDfGet.text}`).toBe(
        404,
      );
      const renamedDfGet = await inPageJson(
        page,
        `/Rhythmyx/services/displayformats/${encodeURIComponent(dfRenamed)}`,
        "GET",
      );
      expect(
        renamedDfGet.status,
        `GET renamed display format: ${renamedDfGet.text}`,
      ).toBe(200);
      await page.screenshot({
        path: "test-results/live-proof-8548-display-format-copy-rename.png",
      });

      // --- Search: copy packaged Default_Search into a user search ---
      created.searches.push(searchCopy);
      await openByName(
        page,
        "searches",
        "developer-sr-panel",
        "developer-sr-open",
        "data-sr-name",
        "Default_Search",
      );
      await expect(page.locator('[data-testid="developer-sr-detail-title"]')).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.locator('[data-testid="developer-sr-rename-unavailable"]')).toBeVisible();
      await page.locator('[data-testid="developer-sr-copy-action"]').click();
      const srDialog = page.locator('[data-testid="developer-sr-copy-dialog"]');
      await expect(srDialog).toBeVisible();
      await page.locator('[data-testid="developer-sr-copy-name"]').fill(searchCopy);
      await page.locator('[data-testid="developer-sr-copy-confirm"]').click();
      await expect(srDialog).toHaveCount(0, { timeout: 30_000 });
      await expect(page.locator('[data-testid="developer-sr-name"]')).toHaveValue(searchCopy, {
        timeout: 30_000,
      });
      const copiedSearchGet = await inPageJson(
        page,
        `/Rhythmyx/services/searches/${encodeURIComponent(searchCopy)}`,
        "GET",
      );
      expect(copiedSearchGet.status, `GET copied search: ${copiedSearchGet.text}`).toBe(200);
      await page.screenshot({
        path: "test-results/live-proof-8548-search-copy.png",
      });

      // --- View: copy packaged standard View_All into a user view ---
      created.views.push(viewCopy);
      await openByName(
        page,
        "views",
        "developer-vw-panel",
        "developer-vw-open",
        "data-vw-name",
        "View_All",
      );
      await expect(page.locator('[data-testid="developer-vw-detail-title"]')).toBeVisible({
        timeout: 30_000,
      });
      await page.locator('[data-testid="developer-vw-copy-action"]').click();
      const vwDialog = page.locator('[data-testid="developer-vw-copy-dialog"]');
      await expect(vwDialog).toBeVisible();
      await page.locator('[data-testid="developer-vw-copy-name"]').fill(viewCopy);
      await page.locator('[data-testid="developer-vw-copy-confirm"]').click();
      await expect(vwDialog).toHaveCount(0, { timeout: 30_000 });
      await expect(page.locator('[data-testid="developer-vw-name"]')).toHaveValue(viewCopy, {
        timeout: 30_000,
      });
      const copiedViewGet = await inPageJson(
        page,
        `/Rhythmyx/services/views/${encodeURIComponent(viewCopy)}`,
        "GET",
      );
      expect(copiedViewGet.status, `GET copied view: ${copiedViewGet.text}`).toBe(200);
      await page.screenshot({
        path: "test-results/live-proof-8548-view-copy.png",
      });

      assertConsoleClean(pageErrors, consoleErrors);
    } finally {
      for (const name of created.views) {
        await deleteIfPresent(page, "views", name);
      }
      for (const name of created.searches) {
        await deleteIfPresent(page, "searches", name);
      }
      for (const name of created.displayformats) {
        await deleteIfPresent(page, "displayformats", name);
      }
    }
  });

  test("REST copy/rename validation: duplicate 409, invalid 400, missing 404, protected view 409 @ui-elements-copy @display-format-rename @developer @ui", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await loginAsAdmin(page);

    const dfName = uniqueName("qa8548rd");
    const dfRenamed = uniqueName("qa8548rdr");
    const searchName = uniqueName("qa8548rs");
    const viewName = uniqueName("qa8548rv");
    const created = { displayformats: [], searches: [], views: [] };

    try {
      created.displayformats.push(dfName, dfRenamed);
      const dfCopy = await inPageJson(
        page,
        "/Rhythmyx/services/displayformats/Default/copy",
        "POST",
        { DisplayFormatCopy: { name: dfName } },
      );
      expect(dfCopy.status, `display format copy: ${dfCopy.text}`).toBe(200);
      expect(dfCopy.text).toContain(dfName);
      const dfDupResp = await inPageJson(
        page,
        "/Rhythmyx/services/displayformats/Default/copy",
        "POST",
        { DisplayFormatCopy: { name: dfName } },
      );
      expect(dfDupResp.status, `display format copy duplicate: ${dfDupResp.text}`).toBe(409);
      const dfInvalid = await inPageJson(
        page,
        "/Rhythmyx/services/displayformats/Default/copy",
        "POST",
        { DisplayFormatCopy: { name: "has space" } },
      );
      expect(dfInvalid.status, `display format copy invalid: ${dfInvalid.text}`).toBe(400);
      const dfMissing = await inPageJson(
        page,
        "/Rhythmyx/services/displayformats/NoSuchFormat8548/copy",
        "POST",
        { DisplayFormatCopy: { name: uniqueName("qa8548rm") } },
      );
      expect(dfMissing.status, `display format copy missing: ${dfMissing.text}`).toBe(404);
      const dfPackagedRename = await inPageJson(
        page,
        "/Rhythmyx/services/displayformats/Default/rename",
        "POST",
        { DisplayFormatRename: { name: uniqueName("qa8548pk") } },
      );
      expect(
        dfPackagedRename.status,
        `packaged display format rename: ${dfPackagedRename.text}`,
      ).toBe(403);
      const dfRename = await inPageJson(
        page,
        `/Rhythmyx/services/displayformats/${encodeURIComponent(dfName)}/rename`,
        "POST",
        { DisplayFormatRename: { name: dfRenamed } },
      );
      expect(dfRename.status, `display format rename: ${dfRename.text}`).toBe(200);

      const dfDupName = uniqueName("qa8548rd2");
      created.displayformats.push(dfDupName);
      const dfDupCopy = await inPageJson(
        page,
        "/Rhythmyx/services/displayformats/Default/copy",
        "POST",
        { DisplayFormatCopy: { name: dfDupName } },
      );
      expect(dfDupCopy.status, `second copy: ${dfDupCopy.text}`).toBe(200);
      const dfDupRename = await inPageJson(
        page,
        `/Rhythmyx/services/displayformats/${encodeURIComponent(dfDupName)}/rename`,
        "POST",
        { DisplayFormatRename: { name: dfRenamed } },
      );
      expect(dfDupRename.status, `duplicate rename: ${dfDupRename.text}`).toBe(409);

      created.searches.push(searchName);
      const srCopy = await inPageJson(
        page,
        "/Rhythmyx/services/searches/Default_Search/copy",
        "POST",
        { SearchCopy: { name: searchName } },
      );
      expect(srCopy.status, `search copy: ${srCopy.text}`).toBe(200);
      expect(srCopy.text).toContain(searchName);
      const srDup = await inPageJson(
        page,
        "/Rhythmyx/services/searches/Default_Search/copy",
        "POST",
        { SearchCopy: { name: searchName } },
      );
      expect(srDup.status, `search copy duplicate: ${srDup.text}`).toBe(409);
      const srInvalid = await inPageJson(
        page,
        "/Rhythmyx/services/searches/Default_Search/copy",
        "POST",
        { SearchCopy: { name: "has space" } },
      );
      expect(srInvalid.status, `search copy invalid: ${srInvalid.text}`).toBe(400);
      const srMissing = await inPageJson(
        page,
        "/Rhythmyx/services/searches/NoSuchSearch8548/copy",
        "POST",
        { SearchCopy: { name: uniqueName("qa8548rm") } },
      );
      expect(srMissing.status, `search copy missing: ${srMissing.text}`).toBe(404);

      created.views.push(viewName);
      const vwCopy = await inPageJson(
        page,
        "/Rhythmyx/services/views/View_All/copy",
        "POST",
        { ViewCopy: { name: viewName } },
      );
      expect(vwCopy.status, `view copy: ${vwCopy.text}`).toBe(200);
      expect(vwCopy.text).toContain(viewName);
      const vwDup = await inPageJson(
        page,
        "/Rhythmyx/services/views/View_All/copy",
        "POST",
        { ViewCopy: { name: viewName } },
      );
      expect(vwDup.status, `view copy duplicate: ${vwDup.text}`).toBe(409);
      const vwInvalid = await inPageJson(
        page,
        "/Rhythmyx/services/views/View_All/copy",
        "POST",
        { ViewCopy: { name: "has space" } },
      );
      expect(vwInvalid.status, `view copy invalid: ${vwInvalid.text}`).toBe(400);
      const vwMissing = await inPageJson(
        page,
        "/Rhythmyx/services/views/NoSuchView8548/copy",
        "POST",
        { ViewCopy: { name: uniqueName("qa8548rm") } },
      );
      expect(vwMissing.status, `view copy missing: ${vwMissing.text}`).toBe(404);
      const vwProtected = await inPageJson(
        page,
        "/Rhythmyx/services/views/Inbox/copy",
        "POST",
        { ViewCopy: { name: uniqueName("qa8548in") } },
      );
      expect(vwProtected.status, `Inbox copy should be 409: ${vwProtected.text}`).toBe(409);
    } finally {
      for (const name of created.views) {
        await deleteIfPresent(page, "views", name);
      }
      for (const name of created.searches) {
        await deleteIfPresent(page, "searches", name);
      }
      for (const name of created.displayformats) {
        await deleteIfPresent(page, "displayformats", name);
      }
    }
  });
});
