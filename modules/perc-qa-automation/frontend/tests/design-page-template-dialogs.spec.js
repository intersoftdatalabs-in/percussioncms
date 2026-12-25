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
 * Design SPA page-template dialogs + template slots panel (issue #8958,
 * parent #4530).
 *
 * The lifecycle spec (design-page-template-lifecycle.spec.js) already
 * proves the create/import/sites/delete submit paths. This spec covers
 * the paths it does not: open/validate/cancel/Escape for
 * PageTemplateImportDialog, PageTemplateDeleteDialog, and
 * PageTemplateSitesDialog (including that Cancel discards a toggled
 * site assignment), plus the TemplateSlotsPanel layout/style fields
 * beyond the rootclass/columns cases in
 * design-template-assembler-slots.spec.js. Dialog cancels and Escape
 * must leave the server unchanged; the clone created here for the
 * dialog paths is deleted again, and slot edits are restored in the
 * UI without saving.
 *
 * Row 0 of the page-template list is a read-only base template
 * (perc.base.Box on the H2 cell), whose Sites action is disabled so
 * its site-assignment lookup is never called (see
 * design-page-template-readonly-sites.spec.js, #9105). These dialog
 * paths therefore run against a freshly cloned user template instead.
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/design-page-template-dialogs.spec.js
 *
 * QA mode: perc-devctl qa-up -> TEST_CMS_URL + ADMIN_* -> test:surface.
 *
 * Entry: spa.jsp?entry=design&section=page-templates (dialogs) and
 * spa.jsp?entry=design&section=templates (slots panel).
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { filterConsoleNoise } = require("./helpers/design-spa-surface");
const { proofScreenshot } = require("./helpers/proof-shot");

function designUrl(section) {
  const q = new URLSearchParams({
    entry: "design",
    section,
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function trackConsoleErrors(page) {
  const consoleErrors = [];
  page.on("pageerror", (err) => consoleErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  return consoleErrors;
}

async function apiRequest(page, { method = "GET", path }) {
  return page.evaluate(
    async ({ baseUrl, method, path }) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) ||
        meta("_csrf") ||
        "";
      const headers = { Accept: "application/json" };
      if (token) headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      const res = await fetch(`${baseUrl}/Rhythmyx/services${path}`, {
        method,
        headers,
      });
      return { status: res.status, ok: res.ok, text: await res.text() };
    },
    { baseUrl: BASE_URL, method, path },
  );
}

function extractRows(payload, rootKeys) {
  if (Array.isArray(payload)) return payload;
  const key = rootKeys.find((name) => Array.isArray(payload?.[name]));
  if (key) return payload[key];
  const singleKey = rootKeys.find(
    (name) => payload?.[name] && typeof payload[name] === "object",
  );
  return singleKey ? [payload[singleKey]] : [];
}

async function findTemplateIdByName(page, name) {
  const res = await apiRequest(page, {
    path: "/pagemanagement/template/summary/all",
  });
  if (!res.ok) return null;
  let payload;
  try {
    payload = JSON.parse(res.text);
  } catch {
    return null;
  }
  const rows = extractRows(payload, ["TemplateSummary", "TemplateSummaryList"]);
  const found = rows.find((row) => row && row.name === name);
  return found && found.id ? String(found.id) : null;
}

async function deleteTemplateQuietly(page, templateId) {
  if (!templateId) return;
  try {
    await apiRequest(page, {
      method: "DELETE",
      path: `/pagemanagement/template/${encodeURIComponent(templateId)}`,
    });
  } catch {
    // best-effort cleanup; unique QA names avoid collisions
  }
}

async function openPageTemplatesTab(page) {
  await page.goto(designUrl("page-templates"), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    page.locator('[data-testid="tab-design-page-templates"]'),
  ).toBeVisible({ timeout: 15_000 });
  await page.locator('[data-testid="tab-design-page-templates"]').click();
  await expect(page.locator('[data-testid="design-layout-panel"]')).toBeVisible({
    timeout: 30_000,
  });
  const listErr = page.locator('[data-testid="design-layout-list-error"]');
  if (await listErr.isVisible()) {
    throw new Error(`Page templates list error: ${await listErr.innerText()}`);
  }
}

async function rowIndexForTemplateName(page, name) {
  // The list reloads asynchronously after create/cancel flows; poll
  // until the named row renders instead of reading a transient list.
  let names = [];
  for (let attempt = 0; attempt < 40; attempt += 1) {
    names = await page
      .locator('[data-testid^="design-layout-row-name-"]')
      .allTextContents()
      .catch(() => []);
    if (names.some((text) => text.trim() === name)) break;
    await page.waitForTimeout(500);
  }
  const index = names.findIndex((text) => text.trim() === name);
  if (index < 0) {
    throw new Error(
      `Template row ${name} not found in list rows: ${names.join(", ")}`,
    );
  }
  return index;
}

/**
 * Label shown in the delete confirm / sites hint for a row: the row's
 * label cell when present, otherwise the template name cell. Mirrors
 * PageTemplateLayoutPanel (label = item.label || item.name).
 */
async function rowLabelAndName(page, index) {
  const row = page.locator(`[data-testid="design-layout-row-${index}"]`);
  await expect(row).toBeVisible({ timeout: 15_000 });
  const name = (
    await page
      .locator(`[data-testid="design-layout-row-name-${index}"]`)
      .innerText()
  ).trim();
  const labelCell = (await row.locator("td").first().innerText()).trim();
  const label = labelCell && labelCell !== "—" ? labelCell : name;
  return { label, name };
}

/** Clone a source page template through the create dialog (lifecycle parity). */
async function createCloneViaUi(page, createdName) {
  await page.locator('[data-testid="design-layout-create"]').click();
  await expect(
    page.locator('[data-testid="design-layout-create-dialog"]'),
  ).toBeVisible({ timeout: 10_000 });
  const sourceSelect = page.locator('[data-testid="design-layout-create-source"]');
  const sourceOptions = await sourceSelect
    .locator("option")
    .evaluateAll((opts) => opts.map((o) => o.value).filter((v) => v));
  expect(sourceOptions.length).toBeGreaterThan(0);
  await sourceSelect.selectOption(sourceOptions[0]);
  const createSiteSelect = page.locator('[data-testid="design-layout-create-site"]');
  await expect(createSiteSelect.locator("option").first()).toBeAttached({
    timeout: 20_000,
  });
  await page.locator('[data-testid="design-layout-create-name"]').fill(createdName);
  await page.locator('[data-testid="design-layout-create-submit"]').click();
  await expect(
    page.locator('[data-testid="design-layout-create-dialog"]'),
  ).toHaveCount(0, { timeout: 20_000 });
  await expect(
    page
      .locator('tr[data-testid^="design-layout-row-"]')
      .filter({ hasText: createdName }),
  ).toHaveCount(1, { timeout: 20_000 });
}

/**
 * Ensure the first library template maps at least one slot, via the
 * same public REST contract the editor uses (lock -> PUT slots ->
 * unlock), mirroring design-template-assembler-slots.spec.js (#6477).
 * The caller restores the original mapping afterwards.
 */
function ensureSlotFixture(page) {
  return page.evaluate(async (baseUrl) => {
    const meta = (name) =>
      document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
    const csrfToken =
      (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
    const csrfHeader = meta("_csrf_header") || "OWASP-CSRFTOKEN";
    const headers = { Accept: "application/json" };
    if (csrfToken) headers[csrfHeader] = csrfToken;
    const fail = async (what, res) => {
      const text = await res.text().catch(() => "");
      throw new Error(`${what} -> HTTP ${res.status} ${text.slice(0, 200)}`);
    };
    const getJson = async (path) => {
      const res = await fetch(`${baseUrl}/Rhythmyx/services${path}`, { headers });
      if (!res.ok) await fail(`GET ${path}`, res);
      return res.json();
    };
    const post = async (path) => {
      const res = await fetch(`${baseUrl}/Rhythmyx/services${path}`, {
        method: "POST",
        headers,
      });
      if (!res.ok) await fail(`POST ${path}`, res);
    };
    const putJson = async (path, body) => {
      const res = await fetch(`${baseUrl}/Rhythmyx/services${path}`, {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) await fail(`PUT ${path}`, res);
      return res.json();
    };
    const unwrapList = (payload, keys) => {
      if (Array.isArray(payload)) return payload;
      for (const k of keys) {
        const v = payload?.[k];
        if (Array.isArray(v)) return v;
        if (v && typeof v === "object") {
          for (const kk of keys) {
            if (Array.isArray(v[kk])) return v[kk];
          }
          return [v];
        }
      }
      return [];
    };
    const unwrapDetail = (payload) =>
      payload?.TemplateDetail || payload?.templateDetail || payload || {};
    const asList = (v) => (Array.isArray(v) ? v : v && typeof v === "object" ? [v] : []);
    const templates = unwrapList(await getJson("/templates"), [
      "TemplateSummaryList",
      "TemplateSummary",
      "templateSummaryList",
    ]);
    const templateName = templates[0]?.templateName || templates[0]?.name;
    if (!templateName) throw new Error("templates list is empty");
    const slots = unwrapList(await getJson("/slots"), ["Slot", "slot", "SlotList"]);
    const slotName = slots[0]?.name;
    if (!slotName) throw new Error("slots list is empty");
    const detail = unwrapDetail(
      await getJson(`/templates/${encodeURIComponent(templateName)}`),
    );
    const original = asList(detail.slots);
    const originalNames = original
      .map((s) => s?.name)
      .filter((n) => typeof n === "string" && n.length > 0);
    if (originalNames.includes(slotName)) {
      return { templateName, added: false, original };
    }
    await post(`/templates/${encodeURIComponent(templateName)}/lock`);
    try {
      await putJson(`/templates/${encodeURIComponent(templateName)}`, {
        TemplateDetail: { slots: [...original, { name: slotName }] },
      });
    } finally {
      await post(`/templates/${encodeURIComponent(templateName)}/unlock`);
    }
    const verify = unwrapDetail(
      await getJson(`/templates/${encodeURIComponent(templateName)}`),
    );
    const mapped = asList(verify.slots)
      .map((s) => s?.name)
      .filter((n) => typeof n === "string" && n.length > 0);
    return { templateName, added: true, original, mapped };
  }, BASE_URL);
}

function restoreSlotFixture(page, fixture) {
  return page.evaluate(
    async ({ baseUrl, templateName, original }) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const csrfToken =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const csrfHeader = meta("_csrf_header") || "OWASP-CSRFTOKEN";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (csrfToken) headers[csrfHeader] = csrfToken;
      const fail = async (what, res) => {
        const text = await res.text().catch(() => "");
        throw new Error(`${what} -> HTTP ${res.status} ${text.slice(0, 200)}`);
      };
      const key = encodeURIComponent(templateName);
      let res = await fetch(`${baseUrl}/Rhythmyx/services/templates/${key}/lock`, {
        method: "POST",
        headers,
      });
      if (!res.ok) await fail("POST lock", res);
      try {
        res = await fetch(`${baseUrl}/Rhythmyx/services/templates/${key}`, {
          method: "PUT",
          headers,
          body: JSON.stringify({ TemplateDetail: { slots: original } }),
        });
        if (!res.ok) await fail("PUT restore", res);
      } finally {
        await fetch(`${baseUrl}/Rhythmyx/services/templates/${key}/unlock`, {
          method: "POST",
          headers,
        });
      }
    },
    {
      baseUrl: BASE_URL,
      templateName: fixture.templateName,
      original: fixture.original,
    },
  );
}

test.describe("Design page template dialogs + slots panel (#8958)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(240_000);
    await loginAsAdmin(page);
  });

  test("page template dialogs validate, cancel, and Escape without mutating @ui", async ({
    page,
  }) => {
    const consoleErrors = trackConsoleErrors(page);
    const marker = String(Date.now());
    const createdName = `qa8958.${marker}`;
    let createdId = null;

    await openPageTemplatesTab(page);
    if (await page.locator('[data-testid="design-layout-empty"]').isVisible()) {
      test.skip(true, "No CM1 page templates installed on this QA cell");
      return;
    }

    try {
      await createCloneViaUi(page, createdName);
      createdId = await findTemplateIdByName(page, createdName);
      expect(createdId, "cloned template id from list API").toBeTruthy();

      // --- Delete dialog: confirm names the target, Cancel and Escape keep it ---
      let rowIndex = await rowIndexForTemplateName(page, createdName);
      let { label } = await rowLabelAndName(page, rowIndex);
      let deleteDialog = page.locator('[data-testid="design-layout-delete-dialog"]');
      await page.locator(`[data-testid="design-layout-delete-${rowIndex}"]`).click();
      await expect(deleteDialog).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="design-layout-delete-confirm"]'),
      ).toContainText(label, { timeout: 10_000 });
      await page.locator('[data-testid="design-layout-delete-cancel"]').click();
      await expect(deleteDialog).toHaveCount(0, { timeout: 10_000 });
      expect(await rowIndexForTemplateName(page, createdName)).toBeGreaterThanOrEqual(0);

      rowIndex = await rowIndexForTemplateName(page, createdName);
      await page.locator(`[data-testid="design-layout-delete-${rowIndex}"]`).click();
      await expect(deleteDialog).toBeVisible({ timeout: 10_000 });
      await page.keyboard.press("Escape");
      await expect(deleteDialog).toHaveCount(0, { timeout: 10_000 });
      expect(await rowIndexForTemplateName(page, createdName)).toBeGreaterThanOrEqual(0);

      // --- Sites dialog: hint names the target, toggling then Cancel discards ---
      rowIndex = await rowIndexForTemplateName(page, createdName);
      ({ label } = await rowLabelAndName(page, rowIndex));
      const sitesDialog = page.locator('[data-testid="design-layout-sites-dialog"]');
      await page.locator(`[data-testid="design-layout-sites-${rowIndex}"]`).click();
      await expect(sitesDialog).toBeVisible({ timeout: 10_000 });
      // The hint paragraph carries an id (aria-describedby target), not a testid.
      await expect(sitesDialog.locator("#design-layout-sites-hint")).toContainText(
        label,
        { timeout: 10_000 },
      );
      const firstSite = page.locator('[data-testid="design-layout-site-0"]');
      await expect(firstSite).toBeVisible({ timeout: 20_000 });
      const initiallyChecked = await firstSite.isChecked();
      if (initiallyChecked) {
        await firstSite.uncheck();
      } else {
        await firstSite.check();
      }
      expect(await firstSite.isChecked()).toBe(!initiallyChecked);
      await page.locator('[data-testid="design-layout-sites-cancel"]').click();
      await expect(sitesDialog).toHaveCount(0, { timeout: 10_000 });

      // Reopening reloads the server assignment: the cancelled toggle is gone.
      rowIndex = await rowIndexForTemplateName(page, createdName);
      await page.locator(`[data-testid="design-layout-sites-${rowIndex}"]`).click();
      await expect(sitesDialog).toBeVisible({ timeout: 10_000 });
      await expect(firstSite).toBeVisible({ timeout: 20_000 });
      expect(await firstSite.isChecked()).toBe(initiallyChecked);
      await page.keyboard.press("Escape");
      await expect(sitesDialog).toHaveCount(0, { timeout: 10_000 });

      // --- Import dialog: submit without a file validates inline, then
      // Cancel and Escape close without importing anything ---
      await page.locator('[data-testid="design-layout-import"]').click();
      const importDialog = page.locator(
        '[data-testid="design-layout-import-dialog"]',
      );
      await expect(importDialog).toBeVisible({ timeout: 10_000 });
      await expect(
        page
          .locator('[data-testid="design-layout-import-site"]')
          .locator("option")
          .first(),
      ).toBeAttached({ timeout: 20_000 });
      await page.locator('[data-testid="design-layout-import-submit"]').click();
      await expect(
        page.locator('[data-testid="design-layout-import-error"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(importDialog).toBeVisible();
      await page.locator('[data-testid="design-layout-import-cancel"]').click();
      await expect(importDialog).toHaveCount(0, { timeout: 10_000 });

      await page.locator('[data-testid="design-layout-import"]').click();
      await expect(importDialog).toBeVisible({ timeout: 10_000 });
      // Live proof: the import dialog with its site picker and file input.
      await proofScreenshot(importDialog, "issue-8958-page-template-dialogs.png");
      await page.keyboard.press("Escape");
      await expect(importDialog).toHaveCount(0, { timeout: 10_000 });

      expect(filterConsoleNoise(consoleErrors)).toEqual([]);
    } finally {
      if (!createdId) {
        createdId = await findTemplateIdByName(page, createdName).catch(() => null);
      }
      await deleteTemplateQuietly(page, createdId);
    }
  });

  test("template slots panel layout and style fields edit and restore @ui", async ({
    page,
  }) => {
    const consoleErrors = trackConsoleErrors(page);

    await page.goto(designUrl("templates"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
      timeout: 20_000,
    });
    await page.locator('[data-testid="tab-design-templates"]').click();
    const error = page.locator('[data-testid="design-tpl-error"]');
    const panel = page.locator('[data-testid="design-tpl-panel"]');
    const empty = page.locator('[data-testid="design-tpl-empty"]');
    await expect(panel.or(empty).or(error).first()).toBeVisible({
      timeout: 30_000,
    });
    if (await error.isVisible()) {
      throw new Error(`Design templates catalog error: ${await error.innerText()}`);
    }
    if (await empty.isVisible()) {
      test.skip(true, "No templates in catalog - cannot exercise slots panel");
      return;
    }

    const fixture = await ensureSlotFixture(page);
    if ((fixture.mapped || []).length === 0 && fixture.added) {
      throw new Error(
        `Fixture mapping missing after PUT on ${fixture.templateName}`,
      );
    }

    let fixtureRestored = false;
    try {
      const openTestId = await page.evaluate((templateName) => {
        const rows = Array.from(
          document.querySelectorAll('[data-testid^="design-tpl-row-"]'),
        );
        for (const row of rows) {
          const cells = Array.from(row.children);
          const nameCell = cells[1];
          if (nameCell && (nameCell.textContent || "").trim() === templateName) {
            const btn = row.querySelector('[data-testid^="design-tpl-open-"]');
            return btn ? btn.getAttribute("data-testid") : null;
          }
        }
        return null;
      }, fixture.templateName);
      if (!openTestId) {
        throw new Error(`No library row for template ${fixture.templateName}`);
      }
      await page.locator(`[data-testid="${openTestId}"]`).click();

      await expect(page.locator('[data-testid="design-tpl-editor"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="design-tpl-editor-name"]'),
      ).toContainText(fixture.templateName, { timeout: 20_000 });
      await expect(page.locator('[data-testid="design-tpl-slot-card-0"]')).toBeVisible({
        timeout: 20_000,
      });

      const field = (testId) => page.locator(`[data-testid="${testId}"]`);
      const orientation = field("design-tpl-slot-orientation-0");
      const columns = field("design-tpl-slot-columns-0");
      const maxItems = field("design-tpl-slot-maxitems-0");
      const emptyState = field("design-tpl-slot-emptystate-0");
      const wrapper = field("design-tpl-slot-wrapper-0");
      const rootClass = field("design-tpl-slot-rootclass-0");
      const itemClass = field("design-tpl-slot-itemclass-0");

      const original = {
        orientation: await orientation.inputValue(),
        columns: await columns.inputValue(),
        maxItems: await maxItems.inputValue(),
        emptyState: await emptyState.inputValue(),
        wrapper: await wrapper.inputValue(),
        rootClass: await rootClass.inputValue(),
        itemClass: await itemClass.inputValue(),
      };

      const marker = String(Date.now());
      const edited = {
        orientation:
          original.orientation === "horizontal" ? "vertical" : "horizontal",
        columns: original.columns === "3" ? "4" : "3",
        maxItems: original.maxItems === "7" ? "8" : "7",
        emptyState: `qa8958-empty-${marker}`,
        wrapper: `qa8958wrap${marker}`,
        rootClass: `qa8958root-${marker}`,
        itemClass: `qa8958item-${marker}`,
      };

      await orientation.selectOption(edited.orientation);
      await columns.fill(edited.columns);
      await maxItems.fill(edited.maxItems);
      await emptyState.fill(edited.emptyState);
      await wrapper.fill(edited.wrapper);
      await rootClass.fill(edited.rootClass);
      await itemClass.fill(edited.itemClass);

      await expect(orientation).toHaveValue(edited.orientation);
      await expect(columns).toHaveValue(edited.columns);
      await expect(maxItems).toHaveValue(edited.maxItems);
      await expect(emptyState).toHaveValue(edited.emptyState);
      await expect(wrapper).toHaveValue(edited.wrapper);
      await expect(rootClass).toHaveValue(edited.rootClass);
      await expect(itemClass).toHaveValue(edited.itemClass);

      // Edits mark the template dirty (slotRowsDirty), enabling Save.
      const saveBtn = page.locator('[data-testid="design-tpl-editor-save"]');
      await expect(saveBtn).toBeEnabled({ timeout: 10_000 });

      // Live proof: the slots panel card with edited layout/style fields.
      await proofScreenshot(
        page.locator('[data-testid="design-tpl-slots"]'),
        "issue-8958-template-slots-panel.png",
      );

      // Restore every field in the UI: dirty clears and Save disables
      // again, so nothing is persisted by this spec.
      await orientation.selectOption(original.orientation);
      await columns.fill(original.columns);
      await maxItems.fill(original.maxItems);
      await emptyState.fill(original.emptyState);
      await wrapper.fill(original.wrapper);
      await rootClass.fill(original.rootClass);
      await itemClass.fill(original.itemClass);
      await expect(saveBtn).toBeDisabled({ timeout: 10_000 });

      // Restore the fixture mapping when this run added it (assembler parity).
      if (fixture.added) {
        await restoreSlotFixture(page, fixture);
        fixtureRestored = true;
      }

      await page.locator('[data-testid="design-tpl-editor-back"]').click();
      await expect(panel).toBeVisible({ timeout: 15_000 });

      expect(filterConsoleNoise(consoleErrors)).toEqual([]);
    } finally {
      if (fixture.added && !fixtureRestored) {
        // Best-effort finally: restore must never mask the primary
        // test failure (same pattern as deleteTemplateQuietly cleanup).
        await restoreSlotFixture(page, fixture).catch(() => undefined);
      }
    }
  });
});
