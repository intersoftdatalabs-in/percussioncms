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
 * Explorer saved-search "Open in Views" routing for custom URL views
 * (#9668 / parent #4530).
 *
 * <p>A custom URL view in the saved-search picker cannot run through the
 * searches execute; the picker now offers <strong>Open in Views</strong>,
 * which routes to the Views panel and executes the matching view
 * ({@code POST /services/views/{name}/execute}). HTTP 403/404 from the
 * view execute stay on the view-results error panel as an actionable
 * error instead of a dead end.</p>
 *
 * <p>Soft-skip only when the live catalog exposes no {@code (view URL)}
 * picker option (a cell without a packaged/custom design view).</p>
 *
 * {@code npm run test:surface -- --path tests/explorer-custom-url-view-open-in-views.spec.js}
 */

const { test, expect } = require("@playwright/test");
const { BASE_URL, loginAsAdmin } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const {
  TEST_IDS,
  explorerEntryUrl,
  pickCustomViewSelectOption,
} = require("./helpers/explorer-saved-search");

test.describe("Explorer custom URL view Open in Views (#9668)", () => {
  test(
    "Open in Views routes a custom URL view to the Views panel and runs it",
    { tag: ["@explorer-custom-url-view", "@explorer"] },
    async ({ page }) => {
      test.setTimeout(180_000);
      const pageErrors = [];
      const consoleErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() !== "error") return;
        const text = msg.text();
        if (
          /Failed to load resource: the server responded with a status of (404|400|403)/i.test(
            text,
          )
        ) {
          return;
        }
        consoleErrors.push(text);
      });

      await loginAsAdmin(page);
      await page.goto(explorerEntryUrl(BASE_URL), { waitUntil: "networkidle" });
      await expect(page.getByTestId(TEST_IDS.shell)).toBeVisible({ timeout: 30_000 });
      await page.getByTestId(TEST_IDS.menuView).click();
      await page.getByTestId(TEST_IDS.toggleSearch).click();
      await expect(page.getByTestId(TEST_IDS.searchPanel)).toBeVisible({
        timeout: 20_000,
      });
      const select = page.getByTestId(TEST_IDS.savedSelect);
      await expect(select).toBeVisible({ timeout: 20_000 });

      const options = await select.evaluate((el) =>
        Array.from(el.options).map((o) => ({ value: o.value, text: o.textContent })),
      );
      const customView = pickCustomViewSelectOption(options);
      test.skip(
        customView == null,
        "No custom URL (view URL) entry in the saved-search catalog on this cell",
      );

      await select.selectOption(customView.value);
      const runBtn = page.getByTestId(TEST_IDS.savedRun);
      await expect(runBtn).toBeDisabled();
      const openInViews = page.getByTestId(TEST_IDS.savedOpenInViews);
      await expect(openInViews).toBeVisible();
      await expect(openInViews).toBeEnabled();
      await expectNoSeriousA11yViolations(page, {
        scope: `[data-testid="${TEST_IDS.searchPanel}"]`,
      });

      const executeWait = page.waitForResponse(
        (res) =>
          res.request().method() === "POST" &&
          res.url().includes(`/services/views/${encodeURIComponent(customView.value)}/execute`),
        { timeout: 30_000 },
      );
      await openInViews.click();
      const executeResponse = await executeWait;
      const status = executeResponse.status();

      // Routing leaves the search side panel; the Views results own the
      // main area (rows, empty success, or an actionable error).
      await expect(page.getByTestId(TEST_IDS.searchPanelHost)).toHaveCount(0);
      await expect(page.getByTestId(TEST_IDS.viewsResults)).toBeVisible({
        timeout: 30_000,
      });
      if (status >= 200 && status < 300) {
        await expect(page.getByTestId(TEST_IDS.viewsResultsError)).toHaveCount(0);
        const empty = page.getByTestId(TEST_IDS.viewsResultsEmpty);
        const firstRow = page.locator('[data-testid^="explorer-view-open-"]').first();
        await expect(empty.or(firstRow)).toBeVisible({ timeout: 30_000 });
      } else {
        const error = page.getByTestId(TEST_IDS.viewsResultsError);
        await expect(error).toBeVisible();
        if (status === 403 || status === 404) {
          await expect(error).toContainText(new RegExp(`HTTP ${status}`));
        }
      }

      expect(pageErrors, pageErrors.join("\n")).toEqual([]);
      expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
    },
  );
});
