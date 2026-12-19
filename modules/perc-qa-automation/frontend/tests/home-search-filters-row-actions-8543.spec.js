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
 * Home SPA search filters, Preview/Copy/Delete row actions, and
 * Page/Asset create-wizard Recent-vs-All toggles (#8543, parent #4530).
 *
 * Row-action verification is non-destructive: Delete is opened and
 * cancelled (never confirmed), so the spec does not mutate cell content.
 * The row test skips by name when the cell has no recent rows to act on;
 * the filter and wizard-toggle tests always assert their controls.
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/home-search-filters-row-actions-8543.spec.js
 *
 * QA mode: perc-devctl qa-up -> TEST_CMS_URL + ADMIN_* -> test:surface.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function homeEntryUrl(initialScreen) {
  const qs =
    initialScreen == null || initialScreen === ""
      ? "entry=home"
      : `entry=home&initialScreen=${encodeURIComponent(initialScreen)}`;
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${qs}&_=${Date.now()}`;
}

function collectConsoleErrors(page) {
  const consoleErrors = [];
  page.on("pageerror", (err) => {
    consoleErrors.push(String(err && err.message ? err.message : err));
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  return consoleErrors;
}

function expectConsoleClean(consoleErrors) {
  const unexpected = consoleErrors.filter(
    (t) =>
      !/favicon|404|net::ERR|Failed to load resource/i.test(t) &&
      !/Download the React DevTools/i.test(t),
  );
  expect(unexpected, `JS console errors: ${unexpected.join(" | ")}`).toEqual(
    [],
  );
}

test.describe("Home search filters, row actions & wizard toggles (#8543)", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test(
    "Search exposes workflow/state/type/folder filters and runs a search @ui",
    { tag: ["@ui"] },
    async ({ page }) => {
      test.setTimeout(120_000);
      const consoleErrors = collectConsoleErrors(page);
      await page.goto(homeEntryUrl("search"), {
        waitUntil: "domcontentloaded",
      });
      await expect(page.getByTestId("home-search-section")).toBeVisible({
        timeout: 30_000,
      });
      for (const name of ["workflow", "state", "content-type", "folder"]) {
        await expect(
          page.getByTestId(`home-search-filter-${name}`),
        ).toBeVisible();
      }
      await page.getByTestId("home-search-input").fill("Home");
      await page.getByTestId("home-search-filter-workflow").fill("Default Workflow");
      await page.getByTestId("home-search-filter-state").fill("Draft");
      await page.getByTestId("home-search-filter-content-type").fill("percPage");
      // C5 live-proof capture at the assertion point (#8543).
      await page.screenshot({
        path: "test-results/live-proof-8543-home-search.png",
      });
      await page.getByTestId("home-search-submit").click();
      // A completed search shows either results or the empty state.
      await expect(
        page
          .getByTestId("home-search-results")
          .or(page.getByTestId("home-search-empty")),
      ).toBeVisible({ timeout: 30_000 });
      expectConsoleClean(consoleErrors);
    },
  );

  test(
    "List rows render Preview/Copy/Delete; delete confirm cancels safely @ui",
    { tag: ["@ui"] },
    async ({ page }) => {
      test.setTimeout(120_000);
      const consoleErrors = collectConsoleErrors(page);
      await page.goto(homeEntryUrl("list"), {
        waitUntil: "domcontentloaded",
      });
      await expect(page.getByTestId("home-shell")).toBeVisible({
        timeout: 30_000,
      });
      const rows = page.getByTestId("home-recent-row");
      // Allow the recent list a moment to settle before falling back.
      await page
        .getByTestId("home-recent-list")
        .or(page.getByTestId("home-recent-empty"))
        .waitFor({ timeout: 30_000 })
        .catch(() => undefined);
      let prefix = "home-recent";
      if ((await rows.count()) === 0) {
        // Fresh cells have no recent items yet — exercise the same row
        // actions on Search results instead.
        await page.goto(homeEntryUrl("search"), {
          waitUntil: "domcontentloaded",
        });
        await expect(page.getByTestId("home-search-section")).toBeVisible({
          timeout: 30_000,
        });
        await page.getByTestId("home-search-input").fill("a");
        await page.getByTestId("home-search-submit").click();
        await page
          .getByTestId("home-search-results")
          .or(page.getByTestId("home-search-empty"))
          .waitFor({ timeout: 30_000 })
          .catch(() => undefined);
        prefix = "home-search";
        if ((await page.getByTestId("home-search-row").count()) === 0) {
          // Fresh cells may have no search hits — Library browses seeded
          // site content whose non-folder rows carry the same actions.
          await page.goto(homeEntryUrl("library"), {
            waitUntil: "domcontentloaded",
          });
          await expect(page.getByTestId("home-shell")).toBeVisible({
            timeout: 30_000,
          });
          const openSite = page.getByTestId("home-library-open-site").first();
          await openSite.waitFor({ timeout: 30_000 });
          await openSite.click();
          await page
            .getByTestId("home-library-children")
            .waitFor({ timeout: 30_000 })
            .catch(() => undefined);
          prefix = "home-library";
          if ((await page.getByTestId("home-library-preview").count()) === 0) {
            test.skip(
              true,
              "no recent, search, or library rows in this cell for row actions",
            );
            return;
          }
        }
      }
      await expect(page.getByTestId(`${prefix}-preview`).first()).toBeVisible();
      await expect(page.getByTestId(`${prefix}-copy`).first()).toBeVisible();
      await expect(page.getByTestId(`${prefix}-delete`).first()).toBeVisible();
      await page.getByTestId(`${prefix}-delete`).first().click();
      await expect(
        page.getByTestId(`${prefix}-delete-confirm-bar`).first(),
      ).toBeVisible();
      await page.getByTestId(`${prefix}-delete-cancel`).first().click();
      await expect(
        page.getByTestId(`${prefix}-delete-confirm-bar`),
      ).toHaveCount(0);
      expectConsoleClean(consoleErrors);
    },
  );

  test(
    "Page wizard Recent vs All toggle flips scope @ui",
    { tag: ["@ui"] },
    async ({ page }) => {
      test.setTimeout(120_000);
      const consoleErrors = collectConsoleErrors(page);
      await page.goto(homeEntryUrl("newitem"), {
        waitUntil: "domcontentloaded",
      });
      await expect(page.getByTestId("create-choose-page")).toBeVisible({
        timeout: 30_000,
      });
      await page.getByTestId("create-choose-page").click();
      await expect(page.getByTestId("page-wizard")).toBeVisible({
        timeout: 30_000,
      });
      const recent = page.getByTestId("page-wizard-scope-recent");
      const all = page.getByTestId("page-wizard-scope-all");
      await expect(all).toHaveAttribute("aria-pressed", "true");
      await recent.click();
      await expect(recent).toHaveAttribute("aria-pressed", "true");
      await expect(all).toHaveAttribute("aria-pressed", "false");
      await all.click();
      await expect(all).toHaveAttribute("aria-pressed", "true");
      expectConsoleClean(consoleErrors);
    },
  );

  test(
    "Asset wizard Recent vs All toggle flips scope @ui",
    { tag: ["@ui"] },
    async ({ page }) => {
      test.setTimeout(120_000);
      const consoleErrors = collectConsoleErrors(page);
      await page.goto(homeEntryUrl("newitem"), {
        waitUntil: "domcontentloaded",
      });
      await expect(page.getByTestId("create-choose-asset")).toBeVisible({
        timeout: 30_000,
      });
      await page.getByTestId("create-choose-asset").click();
      const wizard = page.getByTestId("asset-wizard");
      const empty = page.getByTestId("asset-wizard-empty");
      await wizard.or(empty).first().waitFor({ timeout: 30_000 });
      if ((await empty.count()) > 0) {
        test.skip(true, "no asset types in this cell for the asset wizard");
        return;
      }
      const recent = page.getByTestId("asset-wizard-scope-recent");
      const all = page.getByTestId("asset-wizard-scope-all");
      await expect(all).toHaveAttribute("aria-pressed", "true");
      await recent.click();
      await expect(recent).toHaveAttribute("aria-pressed", "true");
      await all.click();
      await expect(all).toHaveAttribute("aria-pressed", "true");
      expectConsoleClean(consoleErrors);
    },
  );
});
