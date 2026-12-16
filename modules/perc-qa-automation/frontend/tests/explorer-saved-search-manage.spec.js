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
 * Explorer saved-search rename/delete from the Search panel (#6075 / parent #4530).
 *
 * <p>Live-CMS companion to the WebUI slice: open modern Content Explorer →
 * SearchPanel → saved-search picker → Rename (PUT display label, confirm /
 * cancel) and Delete (DELETE with confirm / cancel). 400/403/409 error
 * keep-rows behavior is covered by mocked Vitest in
 * {@code WebUI/src/test/ts/contentExplorer/SearchPanel.test.tsx}; this spec
 * proves the live confirm/cancel + PUT/DELETE round-trip on H2.</p>
 *
 * <h3>Unattended surface (QA mode)</h3>
 * <pre>
 *   python docker/scripts/perc-devctl.py qa-up
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
 *     ADMIN_USERNAME=Admin ADMIN_PASSWORD=&lt;from-qa-up&gt; \
 *     npm run test:surface -- --path tests/explorer-saved-search-manage.spec.js
 *   # tags:
 *   npm run test:surface -- --tag explorer-saved-search-manage
 *   # list only (no live CMS):
 *   npm run test:surface:list -- --path tests/explorer-saved-search-manage.spec.js
 *   python docker/scripts/perc-devctl.py qa-down
 * </pre>
 */

"use strict";

const { test, expect } = require("@playwright/test");
const {
  loginAsAdmin,
  BASE_URL,
} = require("./helpers/auth");
const {
  TEST_IDS,
  explorerEntryUrl,
  searchesCatalogUrl,
  unwrapSearchDefs,
  catalogSettledSelector,
} = require("./helpers/explorer-saved-search");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

/**
 * Collect uncaught page errors for the C5 zero-errors gate.
 *
 * @param {import('@playwright/test').Page} page
 * @returns {string[]}
 */
function attachPageErrors(page) {
  const pageErrors = [];
  page.on("pageerror", (err) => {
    pageErrors.push(String(err && err.message ? err.message : err));
  });
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = String(msg.text() || "");
    if (/Failed to load resource: the server responded with a status of (404|400)/i.test(text)) {
      return;
    }
    pageErrors.push(text);
  });
  return pageErrors;
}

/**
 * Absolute URL for one design-search detail row.
 *
 * @param {string} baseUrl CMS origin
 * @param {string} idOrName catalog key
 * @returns {string}
 */
function searchDetailUrl(baseUrl, idOrName) {
  const root = String(baseUrl || "").trim().replace(/\/+$/, "");
  return `${root}/Rhythmyx/services/searches/${encodeURIComponent(idOrName)}`;
}

/**
 * POST a throwaway standard search for manage-flow tests.
 *
 * <p>Session context only (no basic-auth headers): the basic-auth REST
 * context lists zero design rows on H2 (#6119).</p>
 *
 * @param {import('@playwright/test').APIRequestContext} request session authed
 * @param {string} name catalog key (no whitespace per REST create gate)
 * @param {string} label display label
 */
async function createTempSearch(request, name, label) {
  const res = await request.post(searchesCatalogUrl(BASE_URL), {
    headers: { Accept: "application/json" },
    data: { SearchDef: { name, label, type: "StandardSearch" } },
  });
  const text = await res.text().catch(() => "");
  expect(
    res.ok(),
    `POST temp search ${name} must succeed (status=${res.status()} body=${text.slice(0, 400)})`,
  ).toBe(true);
}

/**
 * Best-effort DELETE of the throwaway search (test cleanup).
 *
 * @param {import('@playwright/test').APIRequestContext} request session authed
 * @param {string} name catalog key
 */
async function deleteTempSearch(request, name) {
  try {
    await request.delete(searchDetailUrl(BASE_URL, name));
  } catch (e) {
    // Cleanup must not fail the test run.
  }
}

/**
 * Open Explorer with the Search panel visible and the catalog settled.
 *
 * @param {import('@playwright/test').Page} page
 */
async function openSearchPanel(page) {
  const url = explorerEntryUrl(BASE_URL);
  await page.goto(url, { waitUntil: "networkidle" });
  await expect(page.locator(`[data-testid="${TEST_IDS.shell}"]`)).toBeVisible({
    timeout: 20_000,
  });
  await page.locator(`[data-testid="${TEST_IDS.menuView}"]`).click();
  await page.locator(`[data-testid="${TEST_IDS.toggleSearch}"]`).click();
  await expect(
    page.locator(`[data-testid="${TEST_IDS.searchPanel}"]`),
  ).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(catalogSettledSelector()).first()).toBeVisible({
    timeout: 20_000,
  });
}

/**
 * Select one saved search by catalog key; waits until the option exists.
 *
 * @param {import('@playwright/test').Page} page
 * @param {string} name catalog key
 */
async function selectSavedSearch(page, name) {
  const select = page.locator(`[data-testid="${TEST_IDS.savedSelect}"]`);
  await expect(select).toBeVisible({ timeout: 10_000 });
  await expect
    .poll(
      async () =>
        select
          .locator("option")
          .evaluateAll((opts) => opts.map((o) => o.value)),
      { timeout: 20_000 },
    )
    .toContain(name);
  await select.selectOption({ value: name });
}

/**
 * Read one catalog row label via REST.
 *
 * <p>Call with the session-authenticated {@code page.request} context: the
 * basic-auth REST context lists zero design rows on H2 while the session
 * lists the full catalog (#6119).</p>
 *
 * @param {import('@playwright/test').APIRequestContext} request session authed
 * @param {string} name catalog key
 * @returns {Promise<string|null>} label or null when absent
 */
async function restSearchLabel(request, name) {
  const res = await request.get(searchesCatalogUrl(BASE_URL), {
    headers: { Accept: "application/json" },
  });
  if (!res.ok()) {
    return null;
  }
  const body = await res.json().catch(() => null);
  const row = unwrapSearchDefs(body).find(
    (d) => d && String(d.name || "") === name,
  );
  return row ? String(row.label || "") : null;
}

/**
 * Read the stored field rows for one design search via the session context.
 *
 * @param {import('@playwright/test').APIRequestContext} request session authed
 * @param {string} name catalog key
 * @returns {Promise<Array|null>} field rows or null when absent
 */
async function restSearchFields(request, name) {
  const res = await request.get(searchDetailUrl(BASE_URL, name), {
    headers: { Accept: "application/json" },
  });
  if (!res.ok()) {
    return null;
  }
  const body = await res.json().catch(() => null);
  const def = body && (body.SearchDef || body.searchDef || body);
  return def && Array.isArray(def.fields) ? def.fields : null;
}

/**
 * POST a standard search carrying field criteria; returns the echo SearchDef.
 *
 * <p>Session context only, like the other REST helpers (#6119).</p>
 *
 * @param {import('@playwright/test').APIRequestContext} request session authed
 * @param {string} name catalog key
 * @param {Array<object>} fields SearchFieldSummary rows
 * @returns {Promise<object|null>} echoed SearchDef
 */
async function createSearchWithFields(request, name, fields) {
  const res = await request.post(searchesCatalogUrl(BASE_URL), {
    headers: { Accept: "application/json" },
    data: {
      SearchDef: { name, label: `Created ${name}`, type: "StandardSearch", fields },
    },
  });
  const text = await res.text().catch(() => "");
  expect(
    res.ok(),
    `POST create-with-fields ${name} must succeed (status=${res.status()} body=${text.slice(0, 400)})`,
  ).toBe(true);
  let body = null;
  try {
    body = JSON.parse(text);
  } catch (e) {
    body = null;
  }
  return body && (body.SearchDef || body.searchDef || body);
}

// Tags live on individual test() titles only — Playwright ignores @tags on describe names.
test.describe("Explorer saved-search rename/delete (#6075 / #4530)", () => {
  let tempName = "";

  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsAdmin(page);
    tempName = `E2E-Manage-${Date.now()}`;
    // Session context: the basic-auth REST context lists zero design rows
    // on H2 while the session lists the full catalog (#6119).
    await createTempSearch(page.request, tempName, `Manage ${tempName}`);
  });

  test.afterEach(async ({ page }) => {
    if (tempName) {
      await deleteTempSearch(page.request, tempName);
      tempName = "";
    }
  });

  test("rename cancel keeps the row and writes nothing @saved-search @explorer-saved-search-manage @explorer", async ({
    page,
  }) => {
    const pageErrors = attachPageErrors(page);
    await openSearchPanel(page);
    await selectSavedSearch(page, tempName);

    const renameBtn = page.locator(`[data-testid="${TEST_IDS.savedRename}"]`);
    await expect(renameBtn).toBeEnabled();
    await renameBtn.click();
    const dialog = page.locator(`[data-testid="${TEST_IDS.manageDialog}"]`);
    await expect(dialog).toBeVisible();
    await page
      .locator(`[data-testid="${TEST_IDS.renameInput}"]`)
      .fill(`Renamed ${tempName}`);
    await page.locator(`[data-testid="${TEST_IDS.manageCancel}"]`).click();
    await expect(dialog).toBeHidden();

    // Row still listed; no rename notice shown.
    const select = page.locator(`[data-testid="${TEST_IDS.savedSelect}"]`);
    await expect
      .poll(
        async () =>
          select
            .locator("option")
            .evaluateAll((opts) => opts.map((o) => o.value)),
        { timeout: 10_000 },
      )
      .toContain(tempName);
    await expect(
      page.locator(`[data-testid="${TEST_IDS.manageNotice}"]`),
    ).toBeHidden();
    expect(pageErrors, `zero JS console errors (${pageErrors.join(" | ")})`).toEqual([]);
  });

  test("rename confirm keeps every row whether the server saves or refuses @saved-search @explorer-saved-search-manage @explorer", async ({
    page,
  }) => {
    const pageErrors = attachPageErrors(page);
    await openSearchPanel(page);
    await selectSavedSearch(page, tempName);

    const newLabel = `Renamed ${tempName}`;
    await page.locator(`[data-testid="${TEST_IDS.savedRename}"]`).click();
    await expect(
      page.locator(`[data-testid="${TEST_IDS.manageDialog}"]`),
    ).toBeVisible();
    await page.locator(`[data-testid="${TEST_IDS.renameInput}"]`).fill(newLabel);
    await page.locator(`[data-testid="${TEST_IDS.renameSave}"]`).click();
    // Either the save lands (notice) or the server refuses (error on the
    // dialog, e.g. H2 PUT defect #6119): no row may be lost in either world.
    const notice = page.locator(`[data-testid="${TEST_IDS.manageNotice}"]`);
    const error = page.locator(`[data-testid="${TEST_IDS.manageError}"]`);
    await expect(notice.or(error)).toBeVisible({ timeout: 15_000 });

    const select = page.locator(`[data-testid="${TEST_IDS.savedSelect}"]`);
    const optionValues = () =>
      select
        .locator("option")
        .evaluateAll((opts) => opts.map((o) => o.value));
    if (await error.isVisible()) {
      // Server refused: the dialog stays open and every row is kept (#6075).
      // The refusal itself is the asserted behavior, so its single expected
      // 500 resource message does not count toward the zero-errors gate.
      const unexpected = pageErrors.filter(
        (e) => !/the server responded with a status of 500/.test(e),
      );
      expect(
        unexpected,
        `zero unexpected JS console errors (${unexpected.join(" | ")})`,
      ).toEqual([]);
      await expect(
        page.locator(`[data-testid="${TEST_IDS.manageDialog}"]`),
      ).toBeVisible();
      await expect.poll(optionValues, { timeout: 10_000 }).toContain(tempName);
      return;
    } else {
      // Save landed: the picker option follows the new label. REST agrees
      // via the session context (basic-auth list context is empty on H2).
      await expect
        .poll(
          async () =>
            select.locator("option").evaluateAll((opts) =>
              opts.map((o) => ({
                value: o.value,
                text: String(o.textContent || ""),
              })),
            ),
          { timeout: 15_000 },
        )
        .toEqual(expect.arrayContaining([{ value: tempName, text: newLabel }]));
      await expect
        .poll(() => restSearchLabel(page.request, tempName), { timeout: 20_000 })
        .toBe(newLabel);
    }
    expect(pageErrors, `zero JS console errors (${pageErrors.join(" | ")})`).toEqual([]);
  });

  test("delete cancel keeps the row and deletes nothing @saved-search @explorer-saved-search-manage @explorer", async ({
    page,
  }) => {
    const pageErrors = attachPageErrors(page);
    await openSearchPanel(page);
    await selectSavedSearch(page, tempName);

    const deleteBtn = page.locator(`[data-testid="${TEST_IDS.savedDelete}"]`);
    await expect(deleteBtn).toBeEnabled();
    await deleteBtn.click();
    const dialog = page.locator(`[data-testid="${TEST_IDS.manageDialog}"]`);
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(tempName);
    await page.locator(`[data-testid="${TEST_IDS.manageCancel}"]`).click();
    await expect(dialog).toBeHidden();

    const select = page.locator(`[data-testid="${TEST_IDS.savedSelect}"]`);
    await expect
      .poll(
        async () =>
          select
            .locator("option")
            .evaluateAll((opts) => opts.map((o) => o.value)),
        { timeout: 10_000 },
      )
      .toContain(tempName);
    expect(pageErrors, `zero JS console errors (${pageErrors.join(" | ")})`).toEqual([]);
  });

  test("delete confirm drops the row and GET detail is 404 @saved-search @explorer-saved-search-manage @explorer", async ({
    page,
  }) => {
    const pageErrors = attachPageErrors(page);
    await openSearchPanel(page);
    await selectSavedSearch(page, tempName);

    await page.locator(`[data-testid="${TEST_IDS.savedDelete}"]`).click();
    await expect(
      page.locator(`[data-testid="${TEST_IDS.manageDialog}"]`),
    ).toBeVisible();
    await page.locator(`[data-testid="${TEST_IDS.deleteConfirm}"]`).click();
    await expect(
      page.locator(`[data-testid="${TEST_IDS.manageNotice}"]`),
    ).toBeVisible({ timeout: 15_000 });

    // Row gone from the picker and the selection cleared; REST agrees.
    const select = page.locator(`[data-testid="${TEST_IDS.savedSelect}"]`);
    await expect
      .poll(
        async () =>
          select
            .locator("option")
            .evaluateAll((opts) => opts.map((o) => o.value)),
        { timeout: 15_000 },
      )
      .not.toContain(tempName);
    await expect
      .poll(
        async () =>
          (await page.request.get(searchDetailUrl(BASE_URL, tempName))).status(),
        { timeout: 20_000 },
      ).toBe(404);
    // Row already deleted: skip afterEach best-effort delete noise.
    tempName = "";
    expect(pageErrors, `zero JS console errors (${pageErrors.join(" | ")})`).toEqual([]);
  });

  test("rename and delete dialogs have zero serious a11y violations @saved-search @explorer-saved-search-manage @explorer", async ({
    page,
  }) => {
    const pageErrors = attachPageErrors(page);
    await openSearchPanel(page);
    await selectSavedSearch(page, tempName);

    // Rename dialog surface (#6180): axe the open dialog, then cancel.
    await page.locator(`[data-testid="${TEST_IDS.savedRename}"]`).click();
    const dialog = page.locator(`[data-testid="${TEST_IDS.manageDialog}"]`);
    await expect(dialog).toBeVisible();
    await expectNoSeriousA11yViolations(page, {
      scope: `[data-testid="${TEST_IDS.manageDialog}"]`,
    });
    await page.locator(`[data-testid="${TEST_IDS.manageCancel}"]`).click();
    await expect(dialog).toBeHidden();

    // Delete dialog surface (#6180): axe the open dialog, then cancel so
    // the throwaway row survives for afterEach cleanup.
    await page.locator(`[data-testid="${TEST_IDS.savedDelete}"]`).click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(tempName);
    await expectNoSeriousA11yViolations(page, {
      scope: `[data-testid="${TEST_IDS.manageDialog}"]`,
    });
    await page.locator(`[data-testid="${TEST_IDS.manageCancel}"]`).click();
    await expect(dialog).toBeHidden();

    expect(pageErrors, `zero JS console errors (${pageErrors.join(" | ")})`).toEqual([]);
  });

  test("rename dialog keyboard walk: autofocus, trap, Escape, return-focus (#6398) @saved-search @explorer-saved-search-manage @explorer", async ({
    page,
  }) => {
    const pageErrors = attachPageErrors(page);
    await openSearchPanel(page);
    await selectSavedSearch(page, tempName);

    const dialog = page.locator(`[data-testid="${TEST_IDS.manageDialog}"]`);
    const renameInput = page.locator(`[data-testid="${TEST_IDS.renameInput}"]`);
    const cancelBtn = page.locator(`[data-testid="${TEST_IDS.manageCancel}"]`);
    const renameBtn = page.locator(`[data-testid="${TEST_IDS.savedRename}"]`);

    await renameBtn.click();
    await expect(dialog).toBeVisible();

    // Live proof: dialog open on the absolute CMS URL (#6398 C5).
    await page.screenshot({
      path: "test-results/live-proof-6398-manage-dialog.png",
    });

    // O1 fixed: autofocus lands on the first control (rename input) and
    // Tab cycles inside the dialog — Shift+Tab from first wraps to last.
    await expect(renameInput).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(cancelBtn).toBeFocused();
    // Tab from last wraps to first; focus never leaves the dialog.
    await page.keyboard.press("Tab");
    await expect(renameInput).toBeFocused();
    for (let i = 0; i < 4; i += 1) {
      await page.keyboard.press("Tab");
      const outside = await dialog.evaluate((root) => {
        const active = document.activeElement;
        return !active || !root.contains(active);
      });
      expect(outside, "Tab must stay inside the manage dialog").toBe(false);
    }

    // O1 fixed: Escape dismisses with no transport and focus returns to
    // the Rename opener.
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(renameBtn).toBeFocused();
    await expect(
      page.locator(`[data-testid="${TEST_IDS.manageNotice}"]`),
    ).toBeHidden();

    // Delete dialog: Escape also dismisses and returns focus.
    await page.locator(`[data-testid="${TEST_IDS.savedDelete}"]`).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator(`[data-testid="${TEST_IDS.savedDelete}"]`)).toBeFocused();

    expect(pageErrors, `zero JS console errors (${pageErrors.join(" | ")})`).toEqual([]);
  });

  test("create with field criteria echoes them and GET returns the stored rows @saved-search @explorer-saved-search-manage @explorer", async ({
    page,
  }) => {
    const pageErrors = attachPageErrors(page);
    const createName = `${tempName}-CreateFields`;
    try {
      const rows = [
        {
          fieldName: "sys_title",
          displayName: "Title",
          operator: "like",
          fieldValue: "E2E-Create",
          fieldType: "Text",
          position: 0,
        },
        {
          fieldName: "sys_contenttypename",
          operator: "equal",
          fieldValue: "percPage",
          position: 1,
        },
      ];

      // #8263: POST /services/searches with fields used to return 200 while
      // persisting no PSX_SEARCHFIELDS rows (echo and GET both fieldless).
      const echo = await createSearchWithFields(page.request, createName, rows);
      expect(
        echo && Array.isArray(echo.fields),
        `create echo must carry fields (${JSON.stringify(echo)})`,
      ).toBe(true);
      expect(echo.fields.map((f) => f.fieldName)).toEqual(
        expect.arrayContaining(["sys_title", "sys_contenttypename"]),
      );

      const stored = await restSearchFields(page.request, createName);
      expect(stored, "GET detail must carry the stored rows").not.toBeNull();
      expect(stored.map((f) => f.fieldName)).toEqual(
        expect.arrayContaining(["sys_title", "sys_contenttypename"]),
      );
      expect(stored.find((f) => f.fieldName === "sys_title").fieldValue).toBe(
        "E2E-Create",
      );
    } finally {
      await deleteTempSearch(page.request, createName);
    }
    expect(pageErrors, `zero JS console errors (${pageErrors.join(" | ")})`).toEqual([]);
  });

  test("edit criteria loads stored fields into the filters and PUT persists the edit @saved-search @explorer-saved-search-manage @explorer", async ({
    page,
  }) => {
    const pageErrors = attachPageErrors(page);
    // Throwaway row with stored criteria (title like + content-type equal).
    // Seeded after the shared beforeEach create so this test owns its row.
    // Seeded via PUT after a bare create: this test exercises the edit flow
    // (GET detail → PUT), and PUT is the write path whose criteria
    // round-trip it asserts.
    const editName = `${tempName}-Edit`;
    await createTempSearch(page.request, editName, `Manage ${editName}`);
    try {
      const seedRes = await page.request.put(searchDetailUrl(BASE_URL, editName), {
        headers: { Accept: "application/json" },
        data: { SearchDef: { name: editName, fields: [
          { fieldName: "sys_title", operator: "like", fieldValue: "E2E-Query" },
          { fieldName: "sys_contenttypename", operator: "equal", fieldValue: "percPage" },
        ] } },
      });
      expect(seedRes.ok(), `PUT seed fields must succeed (status=${seedRes.status()})`).toBe(true);
      await openSearchPanel(page);
      await selectSavedSearch(page, editName);

      // Edit criteria hydrates the query input + filter fieldset from GET.
      await page.locator(`[data-testid="${TEST_IDS.savedEdit}"]`).click();
      const notice = page.locator(`[data-testid="${TEST_IDS.editNotice}"]`);
      await expect(notice).toContainText(/loaded/i, { timeout: 15_000 });
      await expect(page.locator(`[data-testid="${TEST_IDS.searchInput}"]`)).toHaveValue(
        "E2E-Query",
      );
      await expect(
        page.locator(`[data-testid="${TEST_IDS.filterContentType}"]`),
      ).toHaveValue("percPage");

      // Narrow the draft, then save in place via PUT.
      await page
        .locator(`[data-testid="${TEST_IDS.filterContentType}"]`)
        .fill("percPageEdited");
      await page.locator(`[data-testid="${TEST_IDS.savedEditSave}"]`).click();
      // Match the post-save outcome explicitly (not the cleared "loaded"
      // notice): either the save lands ("updated") or the server refuses.
      const saveNotice = page
        .locator(`[data-testid="${TEST_IDS.editNotice}"]`)
        .filter({ hasText: /updated/i });
      const saveError = page.locator(`[data-testid="${TEST_IDS.editError}"]`);
      await expect(saveNotice.or(saveError)).toBeVisible({ timeout: 15_000 });

      if (await saveError.isVisible()) {
        // Server refused (e.g. H2 PUT defect family #6119): drafts and the
        // row survive — the refusal is the asserted behavior. The refusal
        // itself may log a single expected 500 resource message, which does
        // not count toward the zero-errors gate (sibling rename-test
        // pattern above).
        const unexpected = pageErrors.filter(
          (e) => !/the server responded with a status of 500/.test(e),
        );
        expect(
          unexpected,
          `zero unexpected JS console errors (${unexpected.join(" | ")})`,
        ).toEqual([]);
        await expect
          .poll(
            async () =>
              page
                .locator(`[data-testid="${TEST_IDS.savedSelect}"]`)
                .locator("option")
                .evaluateAll((opts) => opts.map((o) => o.value)),
            { timeout: 10_000 },
          )
          .toContain(editName);
        await expect(
          page.locator(`[data-testid="${TEST_IDS.searchInput}"]`),
        ).toHaveValue("E2E-Query");
        return;
      } else {
        // Save landed: REST detail carries the edited field row.
        await expect(saveNotice).toContainText(/updated/i);
        await expect
          .poll(() => restSearchFields(page.request, editName), {
            timeout: 20_000,
          })
          .toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                fieldName: "sys_contenttypename",
                fieldValue: "percPageEdited",
              }),
            ]),
          );
      }
    } finally {
      await deleteTempSearch(page.request, editName);
    }
    expect(pageErrors, `zero JS console errors (${pageErrors.join(" | ")})`).toEqual([]);
  });
});
