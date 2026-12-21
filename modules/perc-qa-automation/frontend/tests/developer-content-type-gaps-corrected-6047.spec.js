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
 * Developer content-type corrected gap claims — retired (#6047 -> #8735 /
 * parent #1690).
 *
 * The codes this slice originally kept visible with corrected text
 * (CT_FIELD_RULE_EXPR, CT_FIELD_CREATE_DELETE, CT_SHARED_FIELD_INCLUSION) are
 * now fully retired because their Developer editor surfaces shipped. This
 * spec proves the stale "corrected" gap rows are gone from the SPA gaps list
 * and from the thin-read REST detail payload for the packaged content type
 * (zero-write).
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… npm run test:surface -- --path tests/developer-content-type-gaps-corrected-6047.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogRowSelector } = require("./helpers/developer-catalog-selectors");

/** Packaged design content type shipped with the CMS (preferred readback row). */
const PACKAGED_CONTENT_TYPE = "percPage";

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
  expect(
    unexpectedConsole,
    `console error: ${unexpectedConsole.join(" | ")}`,
  ).toEqual([]);
}

async function openPackagedContentTypeDetail(page) {
  await page.goto(developerContentTypesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="developer-ct-new"]')).toBeVisible({
    timeout: 15_000,
  });
  const packagedOpen = page.locator(
    `[data-testid="developer-ct-open"][data-ct-name="${PACKAGED_CONTENT_TYPE}"]`,
  );
  const firstRow = page.locator(catalogRowSelector("developer-ct-row", 0));
  await expect(firstRow).toBeVisible({ timeout: 15_000 });
  const packagedCount = await packagedOpen.count();
  const openBtn =
    packagedCount > 0
      ? packagedOpen.first()
      : firstRow.locator('[data-testid="developer-ct-open"]');
  await expect(openBtn).toBeVisible();
  const rowName = await openBtn.getAttribute("data-ct-name");
  expect(rowName, "catalog row carries data-ct-name").toBeTruthy();
  await openBtn.click();
  await expect(page.locator('[data-testid="developer-ct-detail"]')).toBeVisible({
    timeout: 20_000,
  });
  await page.locator('[data-testid="developer-ct-tab-properties"]').click();
  return rowName;
}

test.describe("Developer content-type corrected gap claims retired (#6047 -> #8735)", () => {
  test("rule-expression, field create/delete, and inclusion gap codes are gone", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    const rowName = await openPackagedContentTypeDetail(page);

    const retiredCodes = [
      "CT_FIELD_RULE_EXPR",
      "CT_FIELD_CREATE_DELETE",
      "CT_SHARED_FIELD_INCLUSION",
    ];

    const gaps = page.locator('[data-testid="developer-ct-gaps"]');
    await expect(gaps).toBeVisible({ timeout: 20_000 });
    for (const code of retiredCodes) {
      await expect(gaps.locator(`li[data-gap-code="${code}"]`)).toHaveCount(0);
    }
    const gapsText = ((await gaps.innerText()) || "").toLowerCase();
    for (const stale of [
      "apply-when is writable",
      "plus fieldset on put detail",
      "include picker",
      "spa field picker remains workbench",
      "apply-when on field validation is read-only",
    ]) {
      expect(gapsText, `stale corrected gap text <${stale}>`).not.toContain(stale);
    }

    // Thin-read REST probe for the same row: server designGaps no longer carry
    // the corrected retired codes.
    const detailProbe = await inPageJson(
      page,
      `/Rhythmyx/services/contenttypes/${encodeURIComponent(rowName)}`,
      "GET",
    );
    expect(
      detailProbe.status,
      `thin-read detail should be 200 (got ${detailProbe.status}): ${detailProbe.text.slice(0, 200)}`,
    ).toBe(200);
    const body = JSON.parse(detailProbe.text);
    const detail =
      body.ContentTypeDetail ?? body.contentTypeDetail ?? body.ContentType ?? body;
    const designGaps = Array.isArray(detail.designGaps) ? detail.designGaps : [];
    const codes = designGaps.map((g) => (g && g.code) || "");
    for (const code of retiredCodes) {
      expect(
        codes,
        `REST designGaps must not emit retired ${code}: ${JSON.stringify(designGaps)}`,
      ).not.toContain(code);
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
