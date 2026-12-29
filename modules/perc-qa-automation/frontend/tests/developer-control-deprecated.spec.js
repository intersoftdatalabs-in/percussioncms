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
 * Developer CE Controls deprecated badge + replacement warning (#9508 / parent
 * #1690).
 *
 * Packaged sys_HtmlEditor carries deprecate="yes" replacewith="sys_eWebEditPro"
 * in its ControlMeta, so the detail editor renders the read-only Deprecated
 * badge and warning banner with the replacement hint. sys_EditBox is not
 * deprecated and renders neither.
 *
 * Surface-filtered QA:
 * <pre>
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=…
 *     npm run test:surface -- --path tests/developer-control-deprecated.spec.js
 * </pre>
 */

const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  catalogOpenByExactName,
} = require("./helpers/developer-catalog-selectors");

function developerControlsUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "ce-controls",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

async function openControlsCatalog(page) {
  await page.goto(developerControlsUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-ctl-panel"]');
  const empty = page.locator('[data-testid="developer-ctl-empty"]');
  const listError = page.locator('[data-testid="developer-ctl-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer CE controls catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  await expect(page.locator('[data-testid="developer-ctl-new"]')).toBeVisible();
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

test.describe("Developer CE control deprecated badge (#9508)", () => {
  test("deprecated control shows read-only badge and replacement warning across tabs", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openControlsCatalog(page);

    const catalogRow = page.locator('[data-ctl-name="sys_HtmlEditor"]').first();
    await expect(catalogRow).toBeVisible({ timeout: 20_000 });
    await expect(catalogRow).toContainText(/Deprecated/i);

    await page
      .locator(
        catalogOpenByExactName("developer-ctl-open", "data-ctl-name", "sys_HtmlEditor"),
      )
      .click();
    await expect(page.locator('[data-testid="developer-ctl-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="developer-ctl-detail-name"]')).toHaveText(
      "sys_HtmlEditor",
    );

    const badge = page.locator('[data-testid="developer-ctl-deprecated-badge"]');
    await expect(badge).toBeVisible({ timeout: 20_000 });
    await expect(badge).toHaveAttribute("data-ctl-deprecated", "true");
    await expect(badge).toHaveAttribute("data-ctl-replacement", "sys_eWebEditPro");
    await expect(badge).toContainText(/Deprecated/i);

    const warning = page.locator('[data-testid="developer-ctl-deprecated-warning"]');
    await expect(warning).toBeVisible();
    await expect(warning).toHaveAttribute("data-ctl-replacement", "sys_eWebEditPro");
    await expect(warning).toContainText("sys_eWebEditPro");
    await expect(warning).toContainText(/Deprecated/i);

    // Server-owned deprecation metadata is read-only: no checkbox/input and no
    // save/delete chrome on the packaged control.
    await expect(
      page.locator('[data-testid="developer-ctl-detail"] input[type="checkbox"]'),
    ).toHaveCount(0);
    await expect(page.locator('[data-testid="developer-ctl-system-readonly"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-ctl-lock-save"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="developer-ctl-delete"]')).toHaveCount(0);

    await page.locator('[data-testid="developer-ctl-tab-params"]').click();
    await expect(page.locator('[data-testid="developer-ctl-params"]')).toBeVisible();
    await expect(badge).toBeVisible();
    await expect(warning).toBeVisible();

    await page.locator('[data-testid="developer-ctl-tab-general"]').click();
    await expect(warning).toBeVisible();
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9508-control-deprecated.png",
      ),
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("non-deprecated control renders no deprecated badge or warning", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openControlsCatalog(page);
    await page
      .locator(
        catalogOpenByExactName("developer-ctl-open", "data-ctl-name", "sys_EditBox"),
      )
      .click();
    await expect(page.locator('[data-testid="developer-ctl-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="developer-ctl-detail-name"]')).toHaveText(
      "sys_EditBox",
    );
    await expect(page.locator('[data-testid="developer-ctl-deprecated-badge"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="developer-ctl-deprecated-warning"]')).toHaveCount(0);

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
