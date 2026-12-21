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
 * Developer Object Sorter multi-catalog persistence (#8124 / parent #1690).
 *
 * Admin opens Developer → Object Sorter, switches among Content Types,
 * Templates, Slots, Keywords, and Workflows, sets a per-catalog sort order,
 * and proves the order survives a full document reload with sessionStorage
 * cleared (i.e. it came from the user-preferences API, not the tab session).
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… TEST_DB_TYPE=h2 \
 *     TEST_PRODUCT=cms \
 *     npm run test:surface -- --path tests/developer-object-sorter.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogRowsSelector } = require("./helpers/developer-catalog-selectors");
const {
  TEST_IDS,
  developerObjectSorterUrl,
  unexpectedConsoleErrors,
} = require("./helpers/developer-object-sorter-surface");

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

async function waitForPreferenceSave(page, action, expectedMode) {
  const saved = page.waitForResponse(
    (resp) => {
      if (
        !resp.url().includes("/services/preferences") ||
        resp.request().method() !== "PUT"
      ) {
        return false;
      }
      const body = resp.request().postData() || "";
      return body.includes(expectedMode);
    },
    { timeout: 30_000 },
  );
  await action();
  const response = await saved;
  expect(response.ok(), `preference PUT failed: ${response.status()}`).toBeTruthy();
  await expect(page.locator(`[data-testid="${TEST_IDS.saveState}"]`)).toHaveAttribute(
    "data-os-saved",
    "true",
  );
}

test.describe("Developer Object Sorter (#8124 / #1690)", () => {
  test(
    "Admin can sort any catalog and the per-catalog order persists across a fresh session",
    { tag: ["@developer", "@object-sorter", "@preferences"] },
    async ({ page }) => {
      test.setTimeout(180_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      await page.goto(developerObjectSorterUrl(BASE_URL), {
        waitUntil: "domcontentloaded",
      });

      await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator(`[data-testid="${TEST_IDS.tab}"]`)).toBeVisible({
        timeout: 15_000,
      });

      const error = page.locator(`[data-testid="${TEST_IDS.error}"]`);
      const panel = page.locator(`[data-testid="${TEST_IDS.panel}"]`);
      const empty = page.locator(`[data-testid="${TEST_IDS.empty}"]`);

      const table = page.locator(`[data-testid="${TEST_IDS.table}"]`);
      await expect(table.or(empty).or(error).first()).toBeVisible({
        timeout: 30_000,
      });
      if (await error.isVisible()) {
        throw new Error(
          `Object Sorter catalog error: ${(await error.innerText()).trim()}`,
        );
      }
      if (await empty.isVisible()) {
        throw new Error(
          "Object Sorter catalog empty — Content Types catalog must list objects on this H2 cell",
        );
      }
      await expect(table).toBeVisible();

      const catalogSelect = page.locator(`[data-testid="${TEST_IDS.catalog}"]`);
      await expect(catalogSelect).toBeVisible();
      const catalogValues = await catalogSelect
        .locator("option")
        .evaluateAll((options) => options.map((option) => option.value));
      expect(catalogValues).toEqual([
        "contentTypes",
        "templates",
        "slots",
        "keywords",
        "workflows",
      ]);

      const modeSelect = page.locator(`[data-testid="${TEST_IDS.mode}"]`);
      await expect(page.locator(`[data-testid="${TEST_IDS.persistenceNote}"]`)).toBeVisible();
      await expect(panel).toHaveAttribute("data-os-pref-loaded", "contentTypes", {
        timeout: 30_000,
      });

      const rows = page.locator(catalogRowsSelector(TEST_IDS.row));
      await expect(rows.first()).toBeVisible({ timeout: 15_000 });
      expect(
        await rows.count(),
        "need at least two content types to prove sort",
      ).toBeGreaterThan(1);

      // Content Types → a mode different from the stored one, persisted through
      // the preferences API.
      const contentTypeCurrent = await modeSelect.inputValue();
      const contentTypeTarget = contentTypeCurrent === "name-desc" ? "name-asc" : "name-desc";
      await waitForPreferenceSave(
        page,
        () => modeSelect.selectOption(contentTypeTarget),
        contentTypeTarget,
      );
      await expect(panel).toHaveAttribute("data-os-mode", contentTypeTarget);
      await expect(panel).toHaveAttribute("data-os-catalog", "contentTypes");
      const firstContentType = ((await rows.first().getAttribute("data-os-name")) || "").trim();
      expect(firstContentType.length).toBeGreaterThan(0);

      // Templates → its own per-catalog key, independent of Content Types.
      await catalogSelect.selectOption("templates");
      await expect(panel).toHaveAttribute("data-os-catalog", "templates");
      await expect(panel).toHaveAttribute("data-os-pref-loaded", "templates", {
        timeout: 30_000,
      });
      const templateCurrent = await modeSelect.inputValue();
      const templateTarget = templateCurrent === "name-asc" ? "label-desc" : "name-asc";
      await waitForPreferenceSave(
        page,
        () => modeSelect.selectOption(templateTarget),
        templateTarget,
      );
      await expect(panel).toHaveAttribute("data-os-mode", templateTarget);

      // Every remaining catalog is selectable and reaches a resolved state.
      for (const catalog of ["slots", "keywords", "workflows"]) {
        await catalogSelect.selectOption(catalog);
        await expect(panel).toHaveAttribute("data-os-catalog", catalog);
        await expect(
          page
            .locator(`[data-testid="${TEST_IDS.table}"]`)
            .or(page.locator(`[data-testid="${TEST_IDS.empty}"]`))
            .or(page.locator(`[data-testid="${TEST_IDS.error}"]`))
            .first(),
        ).toBeVisible({ timeout: 30_000 });
        if (await error.isVisible()) {
          throw new Error(
            `Object Sorter ${catalog} error: ${(await error.innerText()).trim()}`,
          );
        }
      }

      // Prove the preference is server-side: clear the tab cache, then reload
      // the full document (fresh React tree).
      await page.evaluate(() => window.sessionStorage.clear());
      await page.goto(developerObjectSorterUrl(BASE_URL), {
        waitUntil: "domcontentloaded",
      });
      await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
        timeout: 20_000,
      });
      const reloadedPanel = page.locator(`[data-testid="${TEST_IDS.panel}"]`);
      await expect(reloadedPanel).toBeVisible({ timeout: 30_000 });
      await expect(reloadedPanel).toHaveAttribute("data-os-catalog", "contentTypes");
      await expect(reloadedPanel).toHaveAttribute("data-os-pref-loaded", "contentTypes", {
        timeout: 30_000,
      });
      await expect(reloadedPanel).toHaveAttribute("data-os-mode", contentTypeTarget, {
        timeout: 30_000,
      });
      const reloadedRows = page.locator(catalogRowsSelector(TEST_IDS.row));
      await expect(reloadedRows.first()).toBeVisible({ timeout: 15_000 });
      expect(((await reloadedRows.first().getAttribute("data-os-name")) || "").trim()).toBe(
        firstContentType,
      );

      // The sibling catalog kept its own order rather than inheriting Content Types'.
      const reloadedCatalog = page.locator(`[data-testid="${TEST_IDS.catalog}"]`);
      await reloadedCatalog.selectOption("templates");
      await expect(reloadedPanel).toHaveAttribute("data-os-pref-loaded", "templates", {
        timeout: 30_000,
      });
      await expect(reloadedPanel).toHaveAttribute("data-os-mode", templateTarget, {
        timeout: 30_000,
      });

      expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
      expect(
        unexpectedConsoleErrors(consoleErrors),
        `console error: ${unexpectedConsoleErrors(consoleErrors).join(" | ")}`,
      ).toEqual([]);
    },
  );

  test(
    "custom sort order persists across a fresh reload after moving a row",
    { tag: ["@developer", "@object-sorter", "@preferences"] },
    async ({ page }) => {
      test.setTimeout(180_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      await page.goto(developerObjectSorterUrl(BASE_URL), {
        waitUntil: "domcontentloaded",
      });
      await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
        timeout: 20_000,
      });
      const panel = page.locator(`[data-testid="${TEST_IDS.panel}"]`);
      await expect(panel).toBeVisible({ timeout: 30_000 });
      await expect(panel).toHaveAttribute("data-os-pref-loaded", "contentTypes", {
        timeout: 30_000,
      });
      const table = page.locator(`[data-testid="${TEST_IDS.table}"]`);
      await expect(table).toBeVisible({ timeout: 30_000 });
      const rows = page.locator(catalogRowsSelector(TEST_IDS.row));
      await expect(rows.first()).toBeVisible({ timeout: 15_000 });
      expect(await rows.count(), "need at least two rows for custom sort").toBeGreaterThan(1);

      const modeSelect = page.locator(`[data-testid="${TEST_IDS.mode}"]`);
      await waitForPreferenceSave(
        page,
        () => modeSelect.selectOption("custom"),
        "custom",
      );
      await expect(panel).toHaveAttribute("data-os-mode", "custom");
      const idsBefore = await rows.evaluateAll((els) =>
        els.map((el) => el.getAttribute("data-os-id") || ""),
      );
      const namesBefore = await rows.evaluateAll((els) =>
        els.map((el) => el.getAttribute("data-os-name") || ""),
      );
      await expect(page.locator('[data-testid="developer-os-move-down"]').first()).toBeEnabled();
      await waitForPreferenceSave(
        page,
        () => page.locator('[data-testid="developer-os-move-down"]').first().click(),
        "custom",
      );
      const idsAfter = await rows.evaluateAll((els) =>
        els.map((el) => el.getAttribute("data-os-id") || ""),
      );
      const namesAfter = await rows.evaluateAll((els) =>
        els.map((el) => el.getAttribute("data-os-name") || ""),
      );
      expect(idsAfter[1]).toBe(idsBefore[0]);
      expect(namesAfter[0]).toBe(namesBefore[1]);

      await page.evaluate(() => window.sessionStorage.clear());
      await page.goto(developerObjectSorterUrl(BASE_URL), {
        waitUntil: "domcontentloaded",
      });
      await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
        timeout: 20_000,
      });
      const reloadedPanel = page.locator(`[data-testid="${TEST_IDS.panel}"]`);
      await expect(reloadedPanel).toHaveAttribute("data-os-catalog", "contentTypes", {
        timeout: 30_000,
      });
      await expect(reloadedPanel).toHaveAttribute("data-os-pref-loaded", "contentTypes", {
        timeout: 30_000,
      });
      await expect(reloadedPanel).toHaveAttribute("data-os-mode", "custom", {
        timeout: 30_000,
      });
      const reloadedRows = page.locator(catalogRowsSelector(TEST_IDS.row));
      await expect(reloadedRows.first()).toBeVisible({ timeout: 15_000 });
      const reloadedIds = await reloadedRows.evaluateAll((els) =>
        els.map((el) => el.getAttribute("data-os-id") || ""),
      );
      expect(reloadedIds.slice(0, 2)).toEqual(idsAfter.slice(0, 2));
      await page.screenshot({
        path: "test-results/live-proof-8737-object-sorter-custom.png",
      });

      expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
      expect(
        unexpectedConsoleErrors(consoleErrors),
        `console error: ${unexpectedConsoleErrors(consoleErrors).join(" | ")}`,
      ).toEqual([]);
    },
  );

  test(
    "preference save failures surface inline and catalog load failures recover on catalog switch",
    { tag: ["@developer", "@object-sorter", "@preferences"] },
    async ({ page }) => {
      test.setTimeout(150_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      const prefPattern = "**/services/preferences**";
      let failSave = true;
      await page.route(prefPattern, async (route) => {
        if (route.request().method() === "PUT" && failSave) {
          await route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ message: "preference save offline" }),
          });
          return;
        }
        await route.continue();
      });

      await page.goto(developerObjectSorterUrl(BASE_URL), {
        waitUntil: "domcontentloaded",
      });
      await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
        timeout: 20_000,
      });
      const panel = page.locator(`[data-testid="${TEST_IDS.panel}"]`);
      await expect(panel).toBeVisible({ timeout: 30_000 });
      await expect(panel).toHaveAttribute("data-os-pref-loaded", "contentTypes", {
        timeout: 30_000,
      });
      const table = page.locator(`[data-testid="${TEST_IDS.table}"]`);
      const empty = page.locator(`[data-testid="${TEST_IDS.empty}"]`);
      await expect(table.or(empty).first()).toBeVisible({ timeout: 30_000 });

      const modeSelect = page.locator(`[data-testid="${TEST_IDS.mode}"]`);
      const currentMode = await modeSelect.inputValue();
      const failingTarget = currentMode === "label-desc" ? "name-asc" : "label-desc";
      await modeSelect.selectOption(failingTarget);
      const saveError = page.locator(`[data-testid="${TEST_IDS.saveError}"]`);
      await expect(saveError).toBeVisible({ timeout: 30_000 });
      expect((await saveError.innerText()).trim().length).toBeGreaterThan(0);

      failSave = false;
      const recoveryTarget = failingTarget === "label-desc" ? "name-asc" : "label-desc";
      const recoveredSave = page.waitForResponse(
        (resp) =>
          resp.url().includes("/services/preferences") &&
          resp.request().method() === "PUT",
        { timeout: 30_000 },
      );
      await modeSelect.selectOption(recoveryTarget);
      const recovered = await recoveredSave;
      expect(recovered.ok(), `preference recovery PUT failed: ${recovered.status()}`).toBeTruthy();
      await expect(saveError).toHaveCount(0);
      await expect(page.locator(`[data-testid="${TEST_IDS.saveState}"]`)).toHaveAttribute(
        "data-os-saved",
        "true",
        { timeout: 30_000 },
      );
      await page.unroute(prefPattern);

      let failCatalog = true;
      const ctPattern = /\/services\/contenttypes(?:\?.*)?$/;
      await page.route(ctPattern, async (route) => {
        if (route.request().method() === "GET" && failCatalog) {
          await route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ message: "content catalog offline" }),
          });
          return;
        }
        await route.continue();
      });
      const catalogSelect = page.locator(`[data-testid="${TEST_IDS.catalog}"]`);
      await catalogSelect.selectOption("templates");
      await expect(panel).toHaveAttribute("data-os-pref-loaded", "templates", {
        timeout: 30_000,
      });
      await catalogSelect.selectOption("contentTypes");
      const catalogError = page.locator(`[data-testid="${TEST_IDS.error}"]`);
      await expect(catalogError).toBeVisible({ timeout: 30_000 });
      expect((await catalogError.innerText()).trim().length).toBeGreaterThan(0);

      failCatalog = false;
      await catalogSelect.selectOption("templates");
      await expect(panel).toHaveAttribute("data-os-pref-loaded", "templates", {
        timeout: 30_000,
      });
      await catalogSelect.selectOption("contentTypes");
      await expect(catalogError).toHaveCount(0);
      await expect(table.or(empty).first()).toBeVisible({ timeout: 30_000 });
      await page.unroute(ctPattern);

      expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
      expect(
        unexpectedConsoleErrors(consoleErrors),
        `console error: ${unexpectedConsoleErrors(consoleErrors).join(" | ")}`,
      ).toEqual([]);
    },
  );
});
