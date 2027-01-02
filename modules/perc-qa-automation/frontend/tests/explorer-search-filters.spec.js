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
 * Playwright surface: #9917 (parent #4530) — Content Explorer structured
 * Search filters, date-range payload and Clear filters.
 *
 * <p>Covers the live SearchPanel inside the Explorer SPA shell
 * ({@code spa.jsp?entry=explorer}): catalog-backed content-type /
 * workflow-state suggestions with free-text fallback, native created /
 * modified date-range inputs, the Clear filters reset, and the
 * {@code POST /searchmanagement/search/get/extendedresults} payload
 * carrying typed {@code createdFrom}/{@code createdTo}/{@code modifiedFrom}/
 * {@code modifiedTo} bounds.</p>
 *
 * <p>Run from {@code modules/perc-qa-automation/frontend}:</p>
 * <pre>
 *   npm run test:surface -- --path tests/explorer-search-filters.spec.js
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { TEST_IDS, explorerSpaUrl } = require("./helpers/explorer-menu-bar");

const PANEL = '[data-testid="search-panel"]';
const FILTER_INPUTS = [
  "search-panel-filter-folder",
  "search-panel-filter-content-type",
  "search-panel-filter-workflow-state",
  "search-panel-filter-author",
  "search-panel-filter-created-from",
  "search-panel-filter-created-to",
  "search-panel-filter-modified-from",
  "search-panel-filter-modified-to",
];

function isExtendedResultsPost(url, method) {
  return (
    method === "POST" &&
    /\/services\/searchmanagement\/search\/get\/extendedresults/i.test(url)
  );
}

function attachConsoleErrors(page) {
  const errors = [];
  page.on("pageerror", (err) => {
    errors.push(String(err && err.message ? err.message : err));
  });
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = String(msg.text() || "");
    if (
      /Failed to load resource: the server responded with a status of (400|404)/i.test(
        text,
      )
    ) {
      return;
    }
    errors.push(text);
  });
  return errors;
}

async function openSearchPanel(page) {
  await page.goto(explorerSpaUrl(BASE_URL), { waitUntil: "networkidle" });
  await expect(
    page.locator(`[data-testid="${TEST_IDS.shell}"]`),
  ).toBeVisible({ timeout: 20_000 });
  const toggle = page.locator('[data-testid="explorer-view-tool-search"]');
  await expect(toggle).toBeVisible({ timeout: 15_000 });
  await toggle.click();
  const panel = page.locator(PANEL);
  await expect(panel).toBeVisible({ timeout: 15_000 });
  return panel;
}

test.describe("Explorer SearchPanel structured filters (#9917)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "renders selector suggestions, date ranges and Clear filters @explorer @search",
    async ({ page }) => {
      const panel = await openSearchPanel(page);

      await expect(
        panel.locator('[data-testid="search-panel-filters"]'),
      ).toBeVisible();
      for (const testId of FILTER_INPUTS) {
        await expect(panel.locator(`[data-testid="${testId}"]`)).toBeVisible();
      }
      const contentInput = panel.locator(
        '[data-testid="search-panel-filter-content-type"]',
      );
      expect(await contentInput.getAttribute("list")).toBe(
        "search-panel-content-type-options",
      );
      const stateInput = panel.locator(
        '[data-testid="search-panel-filter-workflow-state"]',
      );
      expect(await stateInput.getAttribute("list")).toBe(
        "search-panel-workflow-state-options",
      );
      expect(
        await panel
          .locator('[data-testid="search-panel-filter-created-from"]')
          .getAttribute("type"),
      ).toBe("date");
      expect(
        await panel
          .locator('[data-testid="search-panel-filter-modified-to"]')
          .getAttribute("type"),
      ).toBe("date");

      // Catalog-backed suggestions load (content-type labels + workflow states).
      await expect
        .poll(
          async () =>
            panel
              .locator("#search-panel-content-type-options option")
              .count(),
          { timeout: 20_000 },
        )
        .toBeGreaterThan(0);
      await expect
        .poll(
          async () =>
            panel
              .locator("#search-panel-workflow-state-options option")
              .count(),
          { timeout: 20_000 },
        )
        .toBeGreaterThan(0);

      const clear = panel.locator('[data-testid="search-panel-filter-clear"]');
      await expect(clear).toBeDisabled();
      expect(await clear.textContent()).toMatch(/Clear filters/i);

      // Free-text fallback still accepts a value outside the suggestions and
      // enables Clear filters.
      await contentInput.fill("Custom Content Type");
      expect(await contentInput.inputValue()).toBe("Custom Content Type");
      await expect(clear).toBeEnabled();
    },
  );

  test(
    "structured filter search posts date bounds then Clear filters resets drafts @explorer @search",
    async ({ page }) => {
      const errors = attachConsoleErrors(page);
      const panel = await openSearchPanel(page);

      await panel.locator('[data-testid="search-panel-input"]').fill("a");
      await panel
        .locator('[data-testid="search-panel-filter-content-type"]')
        .fill("Page");
      await panel
        .locator('[data-testid="search-panel-filter-workflow-state"]')
        .fill("Live");
      await panel
        .locator('[data-testid="search-panel-filter-author"]')
        .fill("Admin");
      await panel
        .locator('[data-testid="search-panel-filter-created-from"]')
        .fill("2026-01-01");
      await panel
        .locator('[data-testid="search-panel-filter-created-to"]')
        .fill("2026-01-31");
      await panel
        .locator('[data-testid="search-panel-filter-modified-from"]')
        .fill("2026-02-01");

      const firstRequest = page.waitForRequest(
        (req) => isExtendedResultsPost(req.url(), req.method()),
        { timeout: 30_000 },
      );
      await panel.locator('[data-testid="search-panel-submit"]').click();
      const sent = (await firstRequest).postDataJSON();
      const criteria = sent && sent.SearchCriteria ? sent.SearchCriteria : sent;
      expect(criteria.createdFrom).toBe("2026-01-01");
      expect(criteria.createdTo).toBe("2026-01-31");
      expect(criteria.modifiedFrom).toBe("2026-02-01");
      expect(criteria.modifiedTo).toBeUndefined();
      expect(criteria.searchFields).toMatchObject({
        sys_contenttypename: "Page",
        sys_statename: "Live",
        sys_contentcreatedby: "Admin",
      });

      await expect(
        panel
          .locator(
            '[data-testid="search-panel-results"], [data-testid="search-panel-empty"], [data-testid="search-panel-error"]',
          )
          .first(),
      ).toBeVisible({ timeout: 30_000 });

      // Clear filters resets every draft in one click and keeps the query.
      await panel.locator('[data-testid="search-panel-filter-clear"]').click();
      for (const testId of FILTER_INPUTS) {
        await expect(panel.locator(`[data-testid="${testId}"]`)).toHaveValue("");
      }
      await expect(
        panel.locator('[data-testid="search-panel-filter-clear"]'),
      ).toBeDisabled();
      await expect(
        panel.locator('[data-testid="search-panel-input"]'),
      ).toHaveValue("a");

      const clearedRequest = page.waitForRequest(
        (req) => isExtendedResultsPost(req.url(), req.method()),
        { timeout: 30_000 },
      );
      await panel.locator('[data-testid="search-panel-submit"]').click();
      const clearedBody = (await clearedRequest).postDataJSON();
      const cleared =
        clearedBody && clearedBody.SearchCriteria
          ? clearedBody.SearchCriteria
          : clearedBody;
      expect(cleared.createdFrom).toBeUndefined();
      expect(cleared.createdTo).toBeUndefined();
      expect(cleared.modifiedFrom).toBeUndefined();
      expect(cleared.modifiedTo).toBeUndefined();
      expect(cleared.searchFields ?? {}).toEqual({});

      await expect(
        panel
          .locator(
            '[data-testid="search-panel-results"], [data-testid="search-panel-empty"], [data-testid="search-panel-error"]',
          )
          .first(),
      ).toBeVisible({ timeout: 30_000 });

      await page.screenshot({
        path: "test-results/live-proof-9917-search-filters.png",
        fullPage: true,
      });
      expect(errors).toEqual([]);
    },
  );
});
