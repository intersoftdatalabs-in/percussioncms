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
 * Developer Searches/Views FTS & folder-scope persistence (#8346 / parent #1690, UI-06/UI-07).
 *
 * Creates a standard search and view, edits the lock-gated full-text search and
 * folder-scope controls, saves, reloads the detail from the server, and asserts
 * the values round-trip. Cleans up both rows.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-search-view-fts-folder-scope.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { confirmDeveloperCatalogDelete } = require("./helpers/developer-catalog-confirm");

const FOLDER_PATH = "//Sites/Default";
const FULLTEXT = "qa8346 full text";
const BODY_FILTER = "qa8346 body";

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

async function openCatalog(page, section, panelTestId, newTestId, errorTestId) {
  await page.goto(developerUrl(section), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator(`[data-testid="${panelTestId}"]`);
  const empty = page.locator(`[data-testid="${panelTestId.replace("-panel", "-empty")}"]`);
  const listError = page.locator(`[data-testid="${errorTestId}"]`);
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await listError.isVisible()) {
    throw new Error(`Developer catalog error: ${(await listError.innerText()).trim()}`);
  }
  await expect(page.locator(`[data-testid="${newTestId}"]`)).toBeVisible();
}

/** Create a row through the two-step wizard and return its unique name. */
async function createRow(page, cfg) {
  const name = uniqueName(cfg.prefix);
  await page.locator(`[data-testid="${cfg.newTestId}"]`).click();
  await expect(page.locator(`[data-testid="${cfg.detailTestId}"]`)).toBeVisible();
  await page.locator(`[data-testid="${cfg.nameTestId}"]`).fill(name);
  await page.locator(`[data-testid="${cfg.labelTestId}"]`).fill(`${name} label`);
  await page.locator(`[data-testid="${cfg.nextTestId}"]`).click();
  await page.locator(`[data-testid="${cfg.saveTestId}"]`).click();
  const notice = page.locator(`[data-testid="${cfg.noticeTestId}"]`);
  const saveError = page.locator(`[data-testid="${cfg.errorTestId}"]`);
  await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
  if (await saveError.isVisible()) {
    throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
  }
  return name;
}

async function reopen(page, cfg, name) {
  await page.locator(`[data-testid="${cfg.backTestId}"]`).click();
  await expect(page.locator(`[data-testid="${cfg.panelTestId}"]`)).toBeVisible({
    timeout: 20_000,
  });
  const row = page.locator(`[data-${cfg.rowAttr}="${name}"]`);
  await expect(row).toHaveCount(1, { timeout: 20_000 });
  await row.click();
  await expect(page.locator(`[data-testid="${cfg.detailTestId}"]`)).toBeVisible();
}

async function editAndSaveOptions(page, cfg) {
  await page.locator(`[data-testid="${cfg.editTestId}"]`).click();
  await expect(page.locator(`[data-testid="${cfg.ftsTestId}"]`)).toBeVisible();
  await page.locator(`[data-testid="${cfg.engineTestId}"]`).selectOption("external");
  await page.locator(`[data-testid="${cfg.modeTestId}"]`).selectOption("simple");
  await page.locator(`[data-testid="${cfg.fulltextTestId}"]`).fill(FULLTEXT);
  // Check before setting the folder path: with a folder path set the box
  // renders checked (runtime defaults recurse=true), so check() would be a
  // no-op and includeSubFolders would never round-trip.
  await page.locator(`[data-testid="${cfg.subfoldersTestId}"]`).check();
  await page.locator(`[data-testid="${cfg.folderTestId}"]`).fill(FOLDER_PATH);
  await page.locator(`[data-testid="${cfg.bodyFilterTestId}"]`).fill(BODY_FILTER);
  await page.locator(`[data-testid="${cfg.saveTestId}"]`).click();
  const notice = page.locator(`[data-testid="${cfg.noticeTestId}"]`);
  const saveError = page.locator(`[data-testid="${cfg.errorTestId}"]`);
  await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
  if (await saveError.isVisible()) {
    throw new Error(`Save failed: ${(await saveError.innerText()).trim()}`);
  }
}

async function assertOptionsPersisted(page, cfg) {
  await expect(page.locator(`[data-testid="${cfg.engineTestId}"]`)).toHaveValue("external");
  await expect(page.locator(`[data-testid="${cfg.modeTestId}"]`)).toHaveValue("simple");
  await expect(page.locator(`[data-testid="${cfg.fulltextTestId}"]`)).toHaveValue(FULLTEXT);
  await expect(page.locator(`[data-testid="${cfg.folderTestId}"]`)).toHaveValue(FOLDER_PATH);
  await expect(page.locator(`[data-testid="${cfg.subfoldersTestId}"]`)).toBeChecked();
  await expect(page.locator(`[data-testid="${cfg.bodyFilterTestId}"]`)).toHaveValue(
    BODY_FILTER,
  );
}

async function deleteRow(page, cfg, name) {
  const deleteBtn = page.locator(`[data-testid="${cfg.deleteTestId}"]`);
  if (!(await deleteBtn.isVisible().catch(() => false))) {
    // A failure before the detail opened (or after navigating away) must not mask
    // the original error: return to the catalog and reopen the trial row.
    await page.goto(developerUrl(cfg.section), { waitUntil: "networkidle" });
    await expect(page.locator(`[data-testid="${cfg.panelTestId}"]`)).toBeVisible({
      timeout: 20_000,
    });
    const row = page.locator(`[data-${cfg.rowAttr}="${name}"]`);
    if ((await row.count()) === 0) return;
    await row.click();
    await expect(page.locator(`[data-testid="${cfg.detailTestId}"]`)).toBeVisible();
  }
  const cancel = page.locator(`[data-testid="${cfg.cancelEditTestId}"]`);
  // Cancel is disabled unless edit lock is held (after a successful save it is
  // not); clicking it would wait for enabled until the test timeout.
  if (await cancel.isEnabled().catch(() => false)) {
    await cancel.click();
  }
  await deleteBtn.click();
  await confirmDeveloperCatalogDelete(page);
  await expect(page.locator(`[data-testid="${cfg.panelTestId}"]`)).toBeVisible({
    timeout: 20_000,
  });
}

const SEARCH = {
  prefix: "qa8346s",
  section: "searches",
  rowAttr: "sr-name",
  panelTestId: "developer-sr-panel",
  newTestId: "developer-sr-new",
  detailTestId: "developer-sr-detail",
  nameTestId: "developer-sr-name",
  labelTestId: "developer-sr-label",
  nextTestId: "developer-sr-create-wizard-next",
  saveTestId: "developer-sr-lock-save",
  createSaveTestId: "developer-sr-save",
  noticeTestId: "developer-sr-editor-notice",
  errorTestId: "developer-sr-detail-error",
  backTestId: "developer-sr-back",
  editTestId: "developer-sr-lock-edit",
  cancelEditTestId: "developer-sr-lock-cancel",
  deleteTestId: "developer-sr-delete",
  ftsTestId: "developer-sr-fts",
  engineTestId: "developer-sr-engine",
  modeTestId: "developer-sr-mode",
  fulltextTestId: "developer-sr-fulltext",
  folderTestId: "developer-sr-folder-path",
  subfoldersTestId: "developer-sr-include-subfolders",
  bodyFilterTestId: "developer-sr-body-filter",
};

const VIEW = {
  prefix: "qa8346v",
  section: "views",
  rowAttr: "vw-name",
  panelTestId: "developer-vw-panel",
  newTestId: "developer-vw-new",
  detailTestId: "developer-vw-detail",
  nameTestId: "developer-vw-name",
  labelTestId: "developer-vw-label",
  nextTestId: "developer-vw-create-wizard-next",
  saveTestId: "developer-vw-lock-save",
  createSaveTestId: "developer-vw-save",
  noticeTestId: "developer-vw-editor-notice",
  errorTestId: "developer-vw-detail-error",
  backTestId: "developer-vw-back",
  editTestId: "developer-vw-lock-edit",
  cancelEditTestId: "developer-vw-lock-cancel",
  deleteTestId: "developer-vw-delete",
  ftsTestId: "developer-vw-fts",
  engineTestId: "developer-vw-engine",
  modeTestId: "developer-vw-mode",
  fulltextTestId: "developer-vw-fulltext",
  folderTestId: "developer-vw-folder-path",
  subfoldersTestId: "developer-vw-include-subfolders",
  bodyFilterTestId: "developer-vw-body-filter",
};

test.describe("Developer FTS & folder scope (#8346 / UI-06, UI-07)", () => {
  test("search FTS & folder scope save and reload", async ({ page }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openCatalog(
      page,
      SEARCH.section,
      SEARCH.panelTestId,
      SEARCH.newTestId,
      "developer-sr-error",
    );
    let name;
    try {
      name = await createRow(page, { ...SEARCH, saveTestId: SEARCH.createSaveTestId });
      await reopen(page, SEARCH, name);
      await editAndSaveOptions(page, SEARCH);
      await reopen(page, SEARCH, name);
      await assertOptionsPersisted(page, SEARCH);
      // Live-proof screenshot at the assertion point (C5, committed copy under
      // docs/ai-generated/proofs/).
      await page.screenshot({ path: `test-results/live-proof-8346-search-fts.png` });
    } finally {
      if (name) {
        await deleteRow(page, SEARCH, name);
      }
    }
    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("view FTS & folder scope save and reload", async ({ page }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openCatalog(
      page,
      VIEW.section,
      VIEW.panelTestId,
      VIEW.newTestId,
      "developer-vw-error",
    );
    let name;
    try {
      name = await createRow(page, { ...VIEW, saveTestId: VIEW.createSaveTestId });
      await reopen(page, VIEW, name);
      await editAndSaveOptions(page, VIEW);
      await reopen(page, VIEW, name);
      await assertOptionsPersisted(page, VIEW);
      // Live-proof screenshot at the assertion point (C5, committed copy under
      // docs/ai-generated/proofs/).
      await page.screenshot({ path: `test-results/live-proof-8346-view-fts.png` });
    } finally {
      if (name) {
        await deleteRow(page, VIEW, name);
      }
    }
    assertConsoleClean(pageErrors, consoleErrors);
  });
});
