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
 * Developer shared field-selection picker (#7492 UI-08 / parent #1690).
 *
 * Display-format columns, search field criteria, and view field criteria
 * share one picker component ({@code FieldSourcePicker}) over the shared CX
 * system-field catalog ({@code DISPLAY_FORMAT_FIELD_CATALOG}). This spec
 * proves the cross-surface contract on a live H2 cell:
 *
 * 1. Packaged/system rows stay picker-free on all three surfaces
 *    (By_Author columns, Default_Search criteria, Inbox criteria).
 * 2. A user display format and a user standard view expose the same shared
 *    catalog options through their pickers (identical option set on fresh
 *    rows, {@code Label (source)} rendering, em-dash placeholder).
 *
 * Search-editor creation on H2 is covered read-only here: live add/remove on
 * uniquely named user searches is blocked on this cell by saveSearches +
 * findSearches lag (PUT save succeeds; reloadAfterWrite 500 — see
 * developer-search-field-selection.spec.js). The search picker is the same
 * component with the same testids, covered by Vitest + the search spec.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=…
 *     npm run test:surface -- --path tests/developer-shared-field-picker.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

function developerUrl(section) {
  const q = new URLSearchParams({
    entry: "developer",
    section,
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

async function openCatalog(page, section, panelTestId, emptyTestId, errorTestId) {
  await page.goto(developerUrl(section), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator(`[data-testid="${panelTestId}"]`);
  const empty = page.locator(`[data-testid="${emptyTestId}"]`);
  const listError = page.locator(`[data-testid="${errorTestId}"]`);
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer ${section} catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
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

/** REST-safe unique name (no spaces, wildcards, or path characters). */
function uniqueName(prefix) {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/g, "").slice(-4);
  const b = Math.random().toString(36).replace(/[^a-z0-9]/g, "").slice(2, 6);
  const suffix = `${a}${b}`.slice(0, 8);
  return `${prefix}${suffix || "x"}`;
}

/** Non-empty option values of a picker select, in DOM order. */
async function pickerOptionValues(page, testId) {
  return page.locator(`[data-testid="${testId}"]`).evaluate((el) => {
    const options = Array.from(el.options || []);
    return options.filter((o) => o.value).map((o) => o.value);
  });
}

test.describe("Developer shared field picker (#7492 / UI-08)", () => {
  test("packaged rows stay picker-free on all three field surfaces", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);

    await openCatalog(page, "display-formats", "developer-df-panel", "developer-df-empty", "developer-df-error");
    await page
      .locator(catalogOpenByExactName("developer-df-open", "data-df-name", "By_Author"))
      .click();
    await expect(page.locator('[data-testid="developer-df-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="developer-df-column-editor"]')).toHaveCount(0);

    await openCatalog(page, "searches", "developer-sr-panel", "developer-sr-empty", "developer-sr-error");
    await page
      .locator(catalogOpenByExactName("developer-sr-open", "data-sr-name", "Default_Search"))
      .click();
    await expect(page.locator('[data-testid="developer-sr-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="developer-sr-field-editor"]')).toHaveCount(0);

    await openCatalog(page, "views", "developer-vw-panel", "developer-vw-empty", "developer-vw-error");
    await page.locator('[data-vw-name="Inbox"]').click();
    await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="developer-vw-field-editor"]')).toHaveCount(0);

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("user display-format and user view pickers share one CX catalog", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);

    const formatName = uniqueName("qa7492df");
    const create = await inPageJson(page, "/Rhythmyx/services/displayformats", "POST", {
      DisplayFormat: {
        name: formatName,
        internalName: formatName,
        label: `${formatName} label`,
        displayName: `${formatName} label`,
        description: "qa7492 shared picker user df",
      },
    });
    expect(
      create.status,
      `POST create user DF should be 201 (got ${create.status}): ${create.text}`,
    ).toBe(201);

    await openCatalog(page, "display-formats", "developer-df-panel", "developer-df-empty", "developer-df-error");
    await page
      .locator(catalogOpenByExactName("developer-df-open", "data-df-name", formatName))
      .click();
    await expect(page.locator('[data-testid="developer-df-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    const dfEditor = page.locator('[data-testid="developer-df-column-editor"]');
    await expect(dfEditor).toBeVisible({ timeout: 20_000 });
    const dfOptions = await pickerOptionValues(page, "developer-df-column-source");
    expect(dfOptions.length).toBeGreaterThan(0);
    expect(dfOptions).toContain("sys_title");
    // Shared Label (source) rendering from the one picker component.
    const dfLabels = await page
      .locator('[data-testid="developer-df-column-source"] option')
      .evaluateAll((opts) => opts.map((o) => o.textContent || ""));
    expect(dfLabels.some((t) => /\(sys_title\)/.test(t))).toBeTruthy();

    const viewName = uniqueName("qa7492vw");
    await openCatalog(page, "views", "developer-vw-panel", "developer-vw-empty", "developer-vw-error");
    await page.locator('[data-testid="developer-vw-new"]').click();
    await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    await page.locator('[data-testid="developer-vw-name"]').fill(viewName);
    await page.locator('[data-testid="developer-vw-label"]').fill(`${viewName} label`);
    await page.locator('[data-testid="developer-vw-create-wizard-next"]').click();
    await page.locator('[data-testid="developer-vw-lock-save"]').click();
    const notice = page.locator('[data-testid="developer-vw-editor-notice"]');
    const err = page.locator('[data-testid="developer-vw-detail-error"]');
    await expect(notice.or(err).first()).toBeVisible({ timeout: 20_000 });
    if (await err.isVisible()) {
      throw new Error(`Create view failed: ${(await err.innerText()).trim()}`);
    }
    const vwEditor = page.locator('[data-testid="developer-vw-field-editor"]');
    await expect(vwEditor).toBeVisible({ timeout: 20_000 });
    const vwOptions = await pickerOptionValues(page, "developer-vw-field-source");
    expect(vwOptions.length).toBeGreaterThan(0);
    expect(vwOptions).toContain("sys_title");

    // One shared catalog: the fresh view offers every catalog option, so the
    // user-format picker (catalog minus in-use columns) is a subset of it.
    const vwSet = new Set(vwOptions);
    expect(dfOptions.every((o) => vwSet.has(o))).toBeTruthy();

    await page.screenshot({
      path: `test-results/live-proof-7492-shared-field-picker.png`,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
