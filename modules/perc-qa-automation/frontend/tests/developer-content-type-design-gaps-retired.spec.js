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
 * Developer content type retired design gaps (#8735, #5741 / parent #1690).
 *
 * Shipped Developer editor capabilities no longer emit server design gaps from
 * ContentTypeAdaptor.contentTypeDesignGaps, and the client-side retired-code
 * filter is gone. Content-type detail `designGaps` must carry only the genuine
 * semantics/limitation codes (CT_WF_TEMPLATE_ASSOC_SEMANTICS,
 * CT_TEMPLATE_ASSOC_SAVE_ORDER) and must never emit the eight retired
 * shipped-feature codes: CT_FIELD_RULE_EXPR, CT_ITEM_EXITS,
 * CT_CREATE_DELETE, CT_FIELD_CREATE_DELETE, CT_SHARED_FIELD_INCLUSION,
 * CT_ICON_STRATEGY, CT_SEARCH_INDEXING, CT_IMPORT_EXPORT.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-content-type-design-gaps-retired.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogRowSelector } = require("./helpers/developer-catalog-selectors");
const { proofScreenshot } = require("./helpers/proof-shot");

/** Packaged design content type shipped with the CMS (preferred readback row). */
const PACKAGED_CONTENT_TYPE = "percPage";

const RETIRED_CONTENT_TYPE_GAP_CODES = [
  "CT_FIELD_RULE_EXPR",
  "CT_ITEM_EXITS",
  "CT_CREATE_DELETE",
  "CT_FIELD_CREATE_DELETE",
  "CT_SHARED_FIELD_INCLUSION",
  "CT_ICON_STRATEGY",
  "CT_SEARCH_INDEXING",
  "CT_IMPORT_EXPORT",
];

const GENUINE_CONTENT_TYPE_GAP_CODES = [
  "CT_WF_TEMPLATE_ASSOC_SEMANTICS",
  "CT_TEMPLATE_ASSOC_SAVE_ORDER",
];

function developerContentTypesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "content-types",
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
  expect(unexpectedConsole, `console error: ${unexpectedConsole.join(" | ")}`).toEqual([]);
}

async function openContentTypeDetail(page) {
  await page.goto(developerContentTypesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });

  const panel = page.locator('[data-testid="developer-ct-panel"]');
  const empty = page.locator('[data-testid="developer-ct-empty"]');
  const listError = page.locator('[data-testid="developer-ct-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer content types catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  if (await empty.isVisible()) {
    throw new Error(
      "No content types in catalog — fail closed (H2 QA must include sample types)",
    );
  }

  const table = page.locator('[data-testid="developer-ct-table"]');
  await expect(table).toBeVisible({ timeout: 15_000 });
  const packagedOpen = page.locator(
    `[data-testid="developer-ct-open"][data-ct-name="${PACKAGED_CONTENT_TYPE}"]`,
  );
  const firstRow = page.locator(catalogRowSelector("developer-ct-row", 0));
  await expect(firstRow).toBeVisible({ timeout: 15_000 });
  const openBtn =
    (await packagedOpen.count()) > 0
      ? packagedOpen.first()
      : firstRow.locator('[data-testid="developer-ct-open"]');
  await expect(openBtn).toBeVisible();
  const rowName = await openBtn.getAttribute("data-ct-name");
  expect(rowName, "catalog row carries data-ct-name").toBeTruthy();
  await openBtn.click();

  const detail = page.locator('[data-testid="developer-ct-detail"]');
  const detailError = page.locator('[data-testid="developer-ct-detail-error"]');
  await expect(detail.or(detailError).first()).toBeVisible({ timeout: 30_000 });
  if (await detailError.isVisible()) {
    throw new Error(
      `Content type detail error: ${(await detailError.innerText()).trim()}`,
    );
  }
  await page.locator('[data-testid="developer-ct-tab-properties"]').click();
  return rowName;
}

test.describe("Developer content type retired design gaps (#8735)", () => {
  test("retired shipped-feature codes stay out of REST and SPA; genuine gaps stay", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    const rowName = await openContentTypeDetail(page);

    const restProbe = await inPageJson(
      page,
      `/Rhythmyx/services/contenttypes/${encodeURIComponent(rowName)}`,
      "GET",
    );
    expect(
      restProbe.status,
      `thin-read detail should be 200 (got ${restProbe.status}): ${restProbe.text.slice(0, 200)}`,
    ).toBe(200);
    const body = JSON.parse(restProbe.text);
    const detail =
      body.ContentTypeDetail ?? body.contentTypeDetail ?? body.ContentType ?? body;
    const designGaps = Array.isArray(detail.designGaps) ? detail.designGaps : [];
    const codes = designGaps.map((g) => (g && g.code) || "");
    for (const retired of RETIRED_CONTENT_TYPE_GAP_CODES) {
      expect(
        codes,
        `REST designGaps must not emit retired ${retired}: ${JSON.stringify(designGaps)}`,
      ).not.toContain(retired);
    }
    for (const genuine of GENUINE_CONTENT_TYPE_GAP_CODES) {
      expect(
        codes,
        `REST designGaps must keep genuine ${genuine}: ${JSON.stringify(designGaps)}`,
      ).toContain(genuine);
    }
    const rawGapText = JSON.stringify(designGaps).toLowerCase();
    for (const stale of [
      "spa picker remain workbench",
      "is not exposed",
      "apply-when on field validation is read-only",
      "binary upload remains workbench",
      "export slice is installed",
    ]) {
      expect(rawGapText, `stale gap claim <${stale}> in REST designGaps`).not.toContain(stale);
    }

    const gaps = page.locator('[data-testid="developer-ct-gaps"]');
    await expect(gaps).toBeVisible({ timeout: 20_000 });
    for (const retired of RETIRED_CONTENT_TYPE_GAP_CODES) {
      await expect(gaps.locator(`[data-gap-code="${retired}"]`)).toHaveCount(0);
    }
    await expect(
      gaps.locator('[data-gap-code="CT_WF_TEMPLATE_ASSOC_SEMANTICS"]'),
    ).toBeVisible();
    await expect(
      gaps.locator('[data-gap-code="CT_TEMPLATE_ASSOC_SAVE_ORDER"]'),
    ).toBeVisible();

    const text = (await gaps.innerText()) || "";
    for (const stale of [
      "SPA picker remain Workbench",
      "is not exposed",
      "apply-when on field validation is read-only",
      "binary upload remains Workbench",
      "export slice is installed",
    ]) {
      expect(text, `stale gap text <${stale}> still shown`).not.toMatch(
        new RegExp(stale.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"),
      );
    }

    await proofScreenshot(page, "issue-8735-content-type-design-gaps.png");

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
