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
 * Design SPA theme management panel (issue #9822, parent #8960).
 *
 * Verifies against a live H2 QA cell that the Theme and CSS section opens the
 * theme management panel without displacing the per-region CSS editor, that
 * the panel lists installed themes and custom rich-text styles, views a
 * theme's CSS read-only, rejects invalid names client-side, creates themes
 * from an existing theme and from the default theme, keeps the editor's theme
 * select in sync, and deletes through the in-app confirmation dialog (never a
 * native browser confirm).
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/design-theme-management.spec.js
 *
 * QA mode: perc-devctl qa-up -> TEST_CMS_URL + ADMIN_* -> test:surface -> qa-down.
 *
 * Entry: spa.jsp?entry=design&section=page-templates.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { filterConsoleNoise } = require("./helpers/design-spa-surface");
const { proofScreenshot } = require("./helpers/proof-shot");

function designPageTemplatesUrl() {
  const q = new URLSearchParams({
    entry: "design",
    section: "page-templates",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

async function apiRequest(page, options) {
  const {
    method = "GET",
    path,
    accept = "application/json",
    contentType = null,
  } = options;
  return page.evaluate(
    async ({ baseUrl, method, path, accept, contentType }) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) ||
        meta("_csrf") ||
        "";
      const headers = { Accept: accept };
      if (contentType) headers["Content-Type"] = contentType;
      if (token) headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      const res = await fetch(`${baseUrl}/Rhythmyx/services${path}`, {
        method,
        headers,
      });
      return { status: res.status, ok: res.ok, text: await res.text() };
    },
    { baseUrl: BASE_URL, method, path, accept, contentType },
  );
}

function themeRow(page, name) {
  return page.locator(
    `tr[data-testid^="design-theme-row-"][data-theme-name="${name}"]`,
  );
}

async function openLayoutEditor(page) {
  await page.goto(designPageTemplatesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
    timeout: 20_000,
  });
  const tab = page.locator('[data-testid="tab-design-page-templates"]');
  await expect(tab).toBeVisible({ timeout: 15_000 });
  await tab.click();
  await expect(page.locator('[data-testid="design-layout-panel"]')).toBeVisible({
    timeout: 30_000,
  });
  if (await page.locator('[data-testid="design-layout-empty"]').isVisible()) {
    return false;
  }
  const row = page.locator('tr[data-testid^="design-layout-row-"]').first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  await row.locator('[data-testid^="design-layout-open-"]').click();
  await expect(page.locator('[data-testid="design-layout-editor"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="design-layout-region-0"]')).toBeVisible({
    timeout: 20_000,
  });
  return true;
}

async function openThemePanel(page) {
  await page.locator('[data-testid="design-layout-theme-manage-open"]').click();
  await expect(page.locator('[data-testid="design-theme-panel"]')).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.locator('[data-testid="design-theme-row-0"]')).toBeVisible({
    timeout: 20_000,
  });
}

async function createThemeViaUi(page, name, source) {
  await page.locator('[data-testid="design-theme-create-name"]').fill(name);
  await page.locator('[data-testid="design-theme-create-source"]').selectOption(source);
  await page.locator('[data-testid="design-theme-create-submit"]').click();
  await expect(page.locator('[data-testid="design-theme-panel-notice"]')).toContainText(
    name,
    { timeout: 20_000 },
  );
  await expect(themeRow(page, name)).toBeVisible({ timeout: 20_000 });
}

async function deleteThemeViaUi(page, name) {
  const row = themeRow(page, name);
  await row.locator('[data-testid^="design-theme-delete-"]').click();
  await expect(page.locator('[data-testid="design-theme-delete"]')).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.locator('[data-testid="design-theme-delete-body"]')).toContainText(
    name,
  );
  await page.locator('[data-testid="design-theme-delete-ok"]').click();
  await expect(themeRow(page, name)).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('[data-testid="design-theme-panel-notice"]')).toContainText(
    name,
  );
}

test.describe("Design theme management panel (#9822)", () => {
  test("lists themes and custom styles, views CSS, validates names, creates from existing/default, and deletes in-app @smoke @ui", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await loginAsAdmin(page);
    const consoleErrors = [];
    const nativeDialogs = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("dialog", async (dialog) => {
      nativeDialogs.push(dialog.type());
      await dialog.dismiss();
    });

    const ts = Date.now();
    const createdFromExisting = `qa9822a${ts}`;
    const createdFromDefault = `qa9822b${ts}`;
    try {
      if (!(await openLayoutEditor(page))) {
        test.skip(true, "No CM1 page templates installed on this QA cell");
        return;
      }
      // The per-region CSS editor entry from #9801 stays in place beside the
      // new theme management entry.
      await expect(page.locator('[data-testid="design-layout-region-css-open"]')).toBeVisible();

      await openThemePanel(page);
      const rowCountBefore = await page
        .locator('tr[data-testid^="design-theme-row-"]')
        .count();
      const sourceTheme = await page
        .locator('[data-testid="design-theme-row-0"]')
        .getAttribute("data-theme-name");
      expect(sourceTheme).toBeTruthy();

      // Custom rich-text styles from /theme/customstyles render read-only.
      await expect(page.locator('[data-testid="design-theme-custom-styles"]')).toBeVisible({
        timeout: 20_000,
      });
      expect(
        await page.locator('tr[data-testid^="design-theme-custom-style-"]').count(),
      ).toBeGreaterThan(0);

      // Client-side validation rejects a traversal name without creating it.
      await page.locator('[data-testid="design-theme-create-name"]').fill("../bad/theme");
      await page.locator('[data-testid="design-theme-create-submit"]').click();
      await expect(page.locator('[data-testid="design-theme-create-error"]')).toBeVisible({
        timeout: 10_000,
      });
      await expect(page.locator('[data-testid="design-theme-create-error"]')).toContainText(
        "cannot contain",
      );
      expect(
        await page.locator('tr[data-testid^="design-theme-row-"]').count(),
      ).toBe(rowCountBefore);

      // Create from an existing theme, then view its CSS read-only.
      await createThemeViaUi(page, createdFromExisting, sourceTheme);
      await expect(
        page.locator(
          `[data-testid="design-layout-theme"] option[value="${createdFromExisting}"]`,
        ),
      ).toHaveCount(1);
      await themeRow(page, createdFromExisting)
        .locator('[data-testid^="design-theme-view-css-"]')
        .click();
      await expect(page.locator('[data-testid="design-theme-css-view"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="design-theme-css-view-title"]'),
      ).toContainText(createdFromExisting);
      expect(
        (await page.locator('[data-testid="design-theme-css-view"]').textContent()) || "",
      ).not.toBe("");

      // Deleting via the in-app confirmation: cancel keeps the theme.
      await themeRow(page, createdFromExisting)
        .locator('[data-testid^="design-theme-delete-"]')
        .click();
      await expect(page.locator('[data-testid="design-theme-delete"]')).toBeVisible({
        timeout: 10_000,
      });
      await page.locator('[data-testid="design-theme-delete-cancel"]').click();
      await expect(page.locator('[data-testid="design-theme-delete"]')).toHaveCount(0);
      await expect(themeRow(page, createdFromExisting)).toBeVisible();

      // C5 live proof capture.
      await proofScreenshot(page, "live-proof-9822-theme-management.png");

      // Confirm deletes the theme, closes its CSS view, and updates the select.
      await deleteThemeViaUi(page, createdFromExisting);
      await expect(page.locator('[data-testid="design-theme-css-view-section"]')).toHaveCount(0);
      await expect(
        page.locator(
          `[data-testid="design-layout-theme"] option[value="${createdFromExisting}"]`,
        ),
      ).toHaveCount(0);

      // Create from the default theme (empty source) and delete it again.
      await createThemeViaUi(page, createdFromDefault, "");
      await deleteThemeViaUi(page, createdFromDefault);

      expect(nativeDialogs).toEqual([]);
    } finally {
      for (const name of [createdFromExisting, createdFromDefault]) {
        await apiRequest(page, {
          method: "DELETE",
          path: `/pagemanagement/theme/delete/${encodeURIComponent(name)}`,
        })
          // mkd-code-review[patterns.hard_gate]: adjudicated intentional tests.empty-catch (issue #9822) — best-effort fixture cleanup; a leftover unique QA theme is harmless and cleanup failure must not mask the assertion result.
          .catch(() => {});
      }
    }

    expect(filterConsoleNoise(consoleErrors)).toEqual([]);
  });
});
