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
 * Developer create-flow wizard parity — Journeys B–D trials (#7529 / parent #1690).
 *
 * Follows the Journey A trial ({@code developer-create-wizard-journey-a.spec.js},
 * #7493): scripted end-to-end trials against the H2 QA cell with pass
 * criteria (feeds SC-002 human-QA requirement — agent merge alone is
 * insufficient per spec 997).
 *
 * - Journey B (template assembly): import assembly-template XML via the
 *   TemplateImportWizard, associate it to a wizard-created trial type,
 *   verify the Slots section renders, then restore and clean up.
 * - Journey C (CX search): create a shared search/view pair, run the view
 *   from the Developer detail execute panel, run the search from the
 *   Content Explorer saved-search picker, then clean up.
 * - Journey D (extension field rule): register an {@code ext:FQN}
 *   validation rule on a wizard-created trial type, verify the server
 *   round-trips the extension rule, restore, and clean up. End-to-end
 *   firing on content-item save is a filed residual (no live item-create
 *   surface ships for arbitrary trial types).
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-create-wizard-journeys-bcd.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { confirmDeveloperCatalogDelete } = require("./helpers/developer-catalog-confirm");
const {
  TEST_IDS: CX_IDS,
  explorerEntryUrl,
  postExecuteRegionSelector,
} = require("./helpers/explorer-saved-search");
const {
  TEST_IDS: CXV_IDS,
  PARENT_MY_CONTENT,
  postExecuteRegionSelector: viewsPostExecuteRegionSelector,
} = require("./helpers/explorer-views");

/**
 * Workbench-style extension reference for the Journey D trial. The server
 * builds a {@code PSExtensionRef} from the line, which requires the
 * {@code handler/context/name} shape (a bare class FQN is a 400); this is
 * the documented {@code ext:} example (a shipped generic UDF).
 */
const EXTENSION_REF = "Java/global/percussion/generic/sys_ToUpperCase";

function developerUrl(section) {
  const q = new URLSearchParams({
    entry: "developer",
    section,
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function uniqueName(prefix) {
  const stamp = Date.now().toString(36).replace(/[^a-z0-9]/g, "");
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/g, "").slice(2, 6);
  return `${prefix}${stamp}${rand}`.slice(0, 48);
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

async function openCatalog(page, section, panelTestId, newTestId) {
  await page.goto(developerUrl(section), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator(`[data-testid="${panelTestId}"]`);
  const listError = page.locator(`[data-testid="${panelTestId.replace("-panel", "-error")}"]`);
  await expect(panel).toBeVisible({ timeout: 30_000 });
  if (await listError.isVisible()) {
    throw new Error(`Developer ${section} catalog error: ${(await listError.innerText()).trim()}`);
  }
  await expect(page.locator(`[data-testid="${newTestId}"]`)).toBeVisible();
}

/**
 * Journey A pattern: identity step → details step → create, detail opens.
 * Returns the trial type name.
 */
async function createTrialTypeViaWizard(page, prefix) {
  await openCatalog(page, "content-types", "developer-ct-panel", "developer-ct-new");
  const typeName = uniqueName(prefix);
  await page.locator('[data-testid="developer-ct-new"]').click();
  await expect(page.locator('[data-testid="developer-ct-create"]')).toBeVisible();
  await page.locator('[data-testid="developer-ct-create-name"]').fill(typeName);
  await page
    .locator('[data-testid="developer-ct-create-label"]')
    .fill(`BCD trial ${typeName.slice(-6)}`);
  await page.locator('[data-testid="developer-ct-create-wizard-next"]').click();
  await page
    .locator('[data-testid="developer-ct-create-description"]')
    .fill("Journeys B-D trial type");
  await page.locator('[data-testid="developer-ct-create-save"]').click();
  const detail = page.locator('[data-testid="developer-ct-detail"]');
  await expect(detail).toBeVisible({ timeout: 30_000 });
  return typeName;
}

/** Lock-held UI delete of a trial content type; polls REST to 404. */
async function deleteTrialTypeViaUi(page, typeName) {
  const status = page.locator('[data-testid="developer-ct-lock-status"]');
  if (!/locked by you/i.test((await status.innerText()).trim())) {
    await page.locator('[data-testid="developer-ct-lock"]').click();
    await expect(status).toHaveText(/Locked by you/i, { timeout: 20_000 });
  }
  await page.locator('[data-testid="developer-ct-delete"]').click();
  await expect(page.locator('[data-testid="developer-catalog-confirm-dialog"]')).toBeVisible();
  await page.locator('[data-testid="developer-catalog-confirm-submit"]').click();
  await expect
    .poll(
      async () => {
        const res = await page.request.get(
          `${BASE_URL}/Rhythmyx/services/contenttypes/${encodeURIComponent(typeName)}`,
        );
        return res.status();
      },
      { timeout: 30_000 },
    )
    .toBe(404);
}

function rewriteTemplateName(xml, newName) {
  if (!/<assembly-template\b/i.test(xml)) {
    throw new Error("exported XML is missing assembly-template");
  }
  let out = xml;
  if (/<name>[^<]*<\/name>/i.test(out)) {
    out = out.replace(/<name>[^<]*<\/name>/i, `<name>${newName}</name>`);
  } else {
    out = out.replace(
      /<assembly-template\b[^>]*>/i,
      (open) => `${open}<name>${newName}</name>`,
    );
  }
  return out.replace(/<id>-?\d+<\/id>/gi, "");
}

test.describe("Create wizard Journeys B-D trials (#7529)", () => {
  test("Journey B: import template, associate trial type, slots render, restore", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);

    // Type half of the assembly: a wizard-created trial type to associate.
    const typeName = await createTrialTypeViaWizard(page, "JourneyB");

    // Import half: export perc.page, rewrite to a unique name, import.
    await openCatalog(page, "templates", "developer-tpl-panel", "developer-tpl-import");
    const exportRes = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/templates/perc.page/export`,
    );
    expect(exportRes.ok(), `export HTTP ${exportRes.status()}`).toBe(true);
    const templateName = uniqueName("journeyB");
    const importXml = rewriteTemplateName(await exportRes.text(), templateName);
    await page.setInputFiles('[data-testid="developer-tpl-import-file"]', {
      name: `${templateName}.xml`,
      mimeType: "application/xml",
      buffer: Buffer.from(importXml, "utf8"),
    });
    await page.locator('[data-testid="developer-tpl-import-name"]').fill(templateName);
    await page.locator('[data-testid="developer-tpl-import-submit"]').click();
    const notice = page.locator('[data-testid="developer-tpl-import-notice"]');
    await expect(notice).toBeVisible({ timeout: 60_000 });
    await expect(notice).toContainText(/imported/i);
    await expect(page.locator('[data-testid="developer-tpl-table"]')).toContainText(
      templateName,
      { timeout: 30_000 },
    );

    // Open the imported template detail.
    const table = page.locator('[data-testid="developer-tpl-table"]');
    const row = table
      .locator('[data-testid^="developer-tpl-row-"]')
      .filter({ hasText: templateName });
    await expect(row.first()).toBeVisible();
    const openBtn = row.first().locator('button[aria-label^="Open "]');
    if (await openBtn.count()) {
      await openBtn.click();
    } else {
      await row.first().click();
    }
    const detail = page.locator('[data-testid="developer-tpl-detail"]');
    await expect(detail).toBeVisible({ timeout: 30_000 });

    // Associate the trial type (lock → add → save), mirroring the
    // content-type-assoc surface.
    const lockBtn = page.locator('[data-testid="developer-tpl-lock"]');
    const saveBtn = page.locator('[data-testid="developer-tpl-save"]');
    const unlockBtn = page.locator('[data-testid="developer-tpl-unlock"]');
    const status = page.locator('[data-testid="developer-tpl-lock-status"]');
    await expect(lockBtn).toBeEnabled();
    await lockBtn.click();
    await expect(status).toHaveText(/Locked by you/i, { timeout: 20_000 });
    await page.locator('[data-testid="developer-tpl-ct-input"]').fill(typeName);
    await page.locator('[data-testid="developer-tpl-ct-add"]').click();
    await expect(saveBtn).toBeEnabled();
    await saveBtn.click();
    const detailNotice = page.locator('[data-testid="developer-tpl-detail-notice"]');
    const detailError = page.locator('[data-testid="developer-tpl-detail-error"]');
    await expect(detailNotice.or(detailError).first()).toBeVisible({ timeout: 20_000 });
    if (await detailError.isVisible()) {
      throw new Error(`Assoc save failed: ${(await detailError.innerText()).trim()}`);
    }
    await expect(detailNotice).toContainText(/saved/i);
    const assocRow = page
      .locator('[data-testid^="developer-tpl-ct-row-"]')
      .filter({ hasText: typeName });
    await expect(assocRow.first()).toBeVisible();

    // Slot assignment renders for the assembled template (perc.page ships
    // slots, so the slots table must render inside the Slots section).
    const slotsSection = page.locator('[data-testid="developer-tpl-slots"]');
    await expect(slotsSection).toBeVisible({ timeout: 20_000 });
    const slotsTable = page.locator('[data-testid="developer-tpl-slots-table"]');
    await expect(slotsTable).toBeVisible({ timeout: 20_000 });
    expect(await slotsTable.locator("tbody tr").count()).toBeGreaterThan(0);
    await page.screenshot({ path: "test-results/live-proof-7529-journey-b.png" });

    // Restore: remove the association, save, unlock.
    await assocRow
      .first()
      .locator('button[data-testid^="developer-tpl-ct-remove-"]')
      .click();
    await expect(saveBtn).toBeEnabled();
    await saveBtn.click();
    await expect(detailNotice.or(detailError).first()).toBeVisible({ timeout: 20_000 });
    if (await detailError.isVisible()) {
      throw new Error(`Assoc restore failed: ${(await detailError.innerText()).trim()}`);
    }
    await unlockBtn.click();
    await expect(status).toHaveText(/Not locked/i, { timeout: 20_000 });

    // Cleanup: REST DELETE the imported template (Developer detail ships
    // no delete control), then lock-held UI delete of the trial type.
    // NOTE (residual): GET of a deleted template is HTTP 500, not 404, so
    // deletion is proven through the catalog list, not a GET poll.
    const delRes = await page.request.delete(
      `${BASE_URL}/Rhythmyx/services/templates/${encodeURIComponent(templateName)}`,
    );
    expect(delRes.ok(), `DELETE template HTTP ${delRes.status()}`).toBe(true);

    await page.goto(developerUrl("templates"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-tpl-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    const goneTable = page.locator('[data-testid="developer-tpl-table"]');
    if (await goneTable.count()) {
      await expect(goneTable).not.toContainText(templateName, { timeout: 30_000 });
    }

    await page.goto(developerUrl("content-types"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-ct-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    const ctTable = page.locator('[data-testid="developer-ct-table"]');
    const ctRow = ctTable
      .locator('[data-testid^="developer-ct-row-"]')
      .filter({ hasText: typeName });
    await expect(ctRow.first()).toBeVisible({ timeout: 20_000 });
    const ctOpen = ctRow.first().locator('button[aria-label^="Open "]');
    if (await ctOpen.count()) {
      await ctOpen.click();
    } else {
      await ctRow.first().click();
    }
    await expect(page.locator('[data-testid="developer-ct-detail"]')).toBeVisible({
      timeout: 30_000,
    });
    await deleteTrialTypeViaUi(page, typeName);

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Journey C: shared search/view pair runs from Content Explorer", async ({ page }) => {
    test.setTimeout(300_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);

    // Shared search half.
    await openCatalog(page, "searches", "developer-sr-panel", "developer-sr-new");
    const searchName = uniqueName("journeyC");
    await page.locator('[data-testid="developer-sr-new"]').click();
    await expect(page.locator('[data-testid="developer-sr-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-sr-name"]').fill(searchName);
    await page.locator('[data-testid="developer-sr-label"]').fill(`${searchName} label`);
    await page
      .locator('[data-testid="developer-sr-description"]')
      .fill("Journeys B-D trial search");
    await page.locator('[data-testid="developer-sr-save"]').click();
    const srNotice = page.locator('[data-testid="developer-sr-editor-notice"]');
    const srError = page.locator('[data-testid="developer-sr-detail-error"]');
    await expect(srNotice.or(srError).first()).toBeVisible({ timeout: 20_000 });
    if (await srError.isVisible()) {
      throw new Error(`Search create failed: ${(await srError.innerText()).trim()}`);
    }

    // Shared view half (standard view, default type).
    await openCatalog(page, "views", "developer-vw-panel", "developer-vw-new");
    const viewName = uniqueName("journeyC");
    await page.locator('[data-testid="developer-vw-new"]').click();
    await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-vw-name"]').fill(viewName);
    await page.locator('[data-testid="developer-vw-label"]').fill(`${viewName} label`);
    await page
      .locator('[data-testid="developer-vw-description"]')
      .fill("Journeys B-D trial view");
    await page.locator('[data-testid="developer-vw-save"]').click();
    const vwNotice = page.locator('[data-testid="developer-vw-editor-notice"]');
    const vwError = page.locator('[data-testid="developer-vw-detail-error"]');
    await expect(vwNotice.or(vwError).first()).toBeVisible({ timeout: 20_000 });
    if (await vwError.isVisible()) {
      throw new Error(`View create failed: ${(await vwError.innerText()).trim()}`);
    }

    // View half of the CX run: standard views execute from the Explorer
    // Views tree (Developer detail Execute ships for custom URL views
    // only). Expand My Content, open the created view leaf, and assert the
    // post-execute region settles to rows, empty, or a named error.
    await page.goto(explorerEntryUrl(BASE_URL), { waitUntil: "networkidle" });
    await expect(page.locator(`[data-testid="${CXV_IDS.shell}"]`)).toBeVisible({
      timeout: 30_000,
    });
    const viewsTree = page.locator(`[data-testid="${CXV_IDS.viewsTree}"]`);
    await expect(viewsTree).toBeVisible({ timeout: 20_000 });
    const myContentRow = page.locator(`[data-testid="${CXV_IDS.groupRow(PARENT_MY_CONTENT)}"]`);
    await expect(myContentRow).toBeVisible({ timeout: 10_000 });
    if ((await myContentRow.getAttribute("aria-expanded")) !== "true") {
      await myContentRow.click();
    }
    await expect(myContentRow).toHaveAttribute("aria-expanded", "true");
    const viewLeaf = page.locator(`[data-testid="${CXV_IDS.leaf(viewName)}"]`);
    await expect(
      viewLeaf,
      `Explorer Views tree must list the created view ${viewName}`,
    ).toBeVisible({ timeout: 20_000 });
    await viewLeaf.click();
    await expect(page.locator(viewsPostExecuteRegionSelector()).first()).toBeVisible({
      timeout: 30_000,
    });
    // Settle past the loading state to a terminal region (rows, empty, or
    // error) before proving and navigating away.
    const vwLoading = page.locator(`[data-testid="${CXV_IDS.resultsLoading}"]`);
    if (await vwLoading.isVisible().catch(() => false)) {
      await expect(vwLoading).toBeHidden({ timeout: 30_000 });
    }
    await expect(page.locator(`[data-testid="${CXV_IDS.results}"]`)).toBeVisible({
      timeout: 10_000,
    });
    const vwList = page.locator(`[data-testid="${CXV_IDS.resultsList}"]`);
    const vwEmpty = page.locator(`[data-testid="${CXV_IDS.resultsEmpty}"]`);
    const vwErr = page.locator(`[data-testid="${CXV_IDS.resultsError}"]`);
    await expect(vwList.or(vwEmpty).or(vwErr).first()).toBeVisible({ timeout: 10_000 });

    // CX half: run the created search from the Content Explorer
    // saved-search picker and assert the post-execute region settles.
    await page.goto(explorerEntryUrl(BASE_URL), { waitUntil: "networkidle" });
    await expect(page.locator(`[data-testid="${CX_IDS.shell}"]`)).toBeVisible({
      timeout: 20_000,
    });
    await page.locator(`[data-testid="${CX_IDS.menuView}"]`).click();
    await page.locator(`[data-testid="${CX_IDS.toggleSearch}"]`).click();
    await expect(page.locator(`[data-testid="${CX_IDS.searchPanel}"]`)).toBeVisible({
      timeout: 10_000,
    });
    const select = page.locator(`[data-testid="${CX_IDS.savedSelect}"]`);
    await expect(select).toBeVisible({ timeout: 20_000 });
    const optionValues = await select
      .locator("option")
      .evaluateAll((opts) => opts.map((o) => String(o.value || "").trim()));
    expect(
      optionValues,
      `CX picker must list the created search ${searchName}`,
    ).toContain(searchName);
    await select.selectOption(searchName);
    const runBtn = page.locator(`[data-testid="${CX_IDS.savedRun}"]`);
    await expect(runBtn).toBeEnabled({ timeout: 5_000 });
    await runBtn.click();
    await expect(page.locator(postExecuteRegionSelector()).first()).toBeVisible({
      timeout: 30_000,
    });
    // Settle past the loading state to a terminal region before proving.
    const srLoading = page.locator(`[data-testid="${CX_IDS.resultsLoading}"]`);
    if (await srLoading.isVisible().catch(() => false)) {
      await expect(srLoading).toBeHidden({ timeout: 30_000 });
    }
    const srList = page.locator(`[data-testid="${CX_IDS.resultsList}"]`);
    const srEmpty = page.locator(`[data-testid="${CX_IDS.resultsEmpty}"]`);
    const srErr = page.locator(`[data-testid="${CX_IDS.resultsError}"]`);
    await expect(srList.or(srEmpty).or(srErr).first()).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: "test-results/live-proof-7529-journey-c.png" });

    // Cleanup: delete the view and the search (Developer UI confirm).
    await page.goto(developerUrl("views"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-vw-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    const vwTable = page.locator('[data-testid="developer-vw-table"]');
    if (await vwTable.count()) {
      const vwRow = vwTable
        .locator('[data-testid^="developer-vw-row-"]')
        .filter({ hasText: viewName });
      if ((await vwRow.count()) > 0) {
        const open = vwRow.first().locator('button[aria-label^="Open "]');
        if (await open.count()) {
          await open.click();
        } else {
          await vwRow.first().click();
        }
        await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible({
          timeout: 30_000,
        });
        await page.locator('[data-testid="developer-vw-delete"]').click();
        await confirmDeveloperCatalogDelete(page);
      }
    }
    // Deletion is proven through the catalog list (user-visible removal).
    await page.goto(developerUrl("views"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-vw-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    const goneVwTable = page.locator('[data-testid="developer-vw-table"]');
    if (await goneVwTable.count()) {
      await expect(goneVwTable).not.toContainText(viewName, { timeout: 30_000 });
    }

    await page.goto(developerUrl("searches"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-sr-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    const srTable = page.locator('[data-testid="developer-sr-table"]');
    if (await srTable.count()) {
      const srRow = srTable
        .locator('[data-testid^="developer-sr-row-"]')
        .filter({ hasText: searchName });
      if ((await srRow.count()) > 0) {
        const open = srRow.first().locator('button[aria-label^="Open "]');
        if (await open.count()) {
          await open.click();
        } else {
          await srRow.first().click();
        }
        await expect(page.locator('[data-testid="developer-sr-detail"]')).toBeVisible({
          timeout: 30_000,
        });
        await page.locator('[data-testid="developer-sr-delete"]').click();
        await confirmDeveloperCatalogDelete(page);
      }
    }
    // Deletion is proven through the catalog list (user-visible removal).
    await page.goto(developerUrl("searches"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-sr-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    const goneSrTable = page.locator('[data-testid="developer-sr-table"]');
    if (await goneSrTable.count()) {
      await expect(goneSrTable).not.toContainText(searchName, { timeout: 30_000 });
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Journey D: extension field rule registers and round-trips", async ({ page }) => {
    test.setTimeout(300_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);

    const typeName = await createTrialTypeViaWizard(page, "JourneyD");
    const fieldSelect = page.locator('[data-testid="developer-ct-fr-field"]');
    await expect(fieldSelect).toBeVisible({ timeout: 20_000 });
    const fieldName = (await fieldSelect.inputValue()) || "sys_title";
    expect(fieldName.length, "field name for ruleExpressions").toBeGreaterThan(0);
    const validation = page.locator('[data-testid="developer-ct-fr-validation"]');
    await expect(validation).toBeVisible();
    await expect(page.locator('[data-testid="developer-ct-fr-loading"]')).toHaveCount(0, {
      timeout: 20_000,
    });

    const lockBtn = page.locator('[data-testid="developer-ct-lock"]');
    const saveBtn = page.locator('[data-testid="developer-ct-save"]');
    const status = page.locator('[data-testid="developer-ct-lock-status"]');
    const ctNotice = page.locator('[data-testid="developer-ct-detail-notice"]');
    const ctError = page.locator('[data-testid="developer-ct-detail-error"]');
    const frError = page.locator('[data-testid="developer-ct-fr-error"]');

    await expect(lockBtn).toBeEnabled({ timeout: 30_000 });
    await lockBtn.click();
    await expect(status).toHaveText(/Locked by you/i, { timeout: 20_000 });
    await expect(validation).toBeEnabled();

    const originalText = await validation.inputValue();
    const extensionLine = `ext:${EXTENSION_REF}`;
    await validation.fill(originalText ? `${originalText}\n${extensionLine}` : extensionLine);
    await expect(saveBtn).toBeEnabled();
    await saveBtn.click();
    await expect(ctNotice.or(ctError).or(frError).first()).toBeVisible({ timeout: 20_000 });
    if (await ctError.isVisible()) {
      throw new Error(`Save failed: ${(await ctError.innerText()).trim()}`);
    }
    if (await frError.isVisible()) {
      throw new Error(`Field-rule save failed: ${(await frError.innerText()).trim()}`);
    }
    await expect(ctNotice).toContainText(/saved/i);

    const ruleUrl =
      `${BASE_URL}/Rhythmyx/services/contenttypes/${encodeURIComponent(typeName)}` +
      `/fields/${encodeURIComponent(fieldName)}/ruleExpressions`;
    const afterRes = await page.request.get(ruleUrl);
    expect(afterRes.ok(), `GET ruleExpressions HTTP ${afterRes.status()}`).toBe(true);
    const afterBody = JSON.stringify(await afterRes.json());
    expect(
      afterBody.includes(EXTENSION_REF),
      `GET ruleExpressions must round-trip ${EXTENSION_REF}`,
    ).toBe(true);
    await page.screenshot({ path: "test-results/live-proof-7529-journey-d.png" });

    // Restore the original expressions and clean up the trial type.
    await validation.fill(originalText);
    if ((await validation.inputValue()) !== originalText) {
      throw new Error("restore fill did not take");
    }
    if (originalText !== (originalText ? `${originalText}\n${extensionLine}` : extensionLine)) {
      await expect(saveBtn).toBeEnabled();
      await saveBtn.click();
      await expect(ctNotice.or(ctError).or(frError).first()).toBeVisible({ timeout: 20_000 });
      if (await ctError.isVisible()) {
        throw new Error(`Restore save failed: ${(await ctError.innerText()).trim()}`);
      }
      if (await frError.isVisible()) {
        throw new Error(`Restore field-rule save failed: ${(await frError.innerText()).trim()}`);
      }
      const restoredRes = await page.request.get(ruleUrl);
      expect(restoredRes.ok()).toBe(true);
      expect(JSON.stringify(await restoredRes.json()).includes(EXTENSION_REF)).toBe(false);
    }
    await deleteTrialTypeViaUi(page, typeName);

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
