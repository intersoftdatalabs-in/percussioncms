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
 * Design template version history: list, compare, restore (#7570 / parent #7546).
 *
 * Covers the TemplateVersionHistoryPanel against the durable
 * {@code /services/template-versions} REST surface (slice #7569): revision
 * list, field-level compare of two revisions, and restore-with-confirm that
 * writes a new head revision (history stays append-only).
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/design-template-version-history.spec.js
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 *
 * Entry: spa.jsp?entry=design&section=templates
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function designTemplatesUrl() {
  const q = new URLSearchParams({
    entry: "design",
    section: "templates",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function isVersionHistoryGet(request) {
  const url = request.url();
  return request.method() === "GET" && url.includes("/template-versions");
}

function isVersionRestorePost(request) {
  const url = request.url();
  return (
    request.method() === "POST" &&
    url.includes("/template-versions/") &&
    url.endsWith("/restore")
  );
}

test.describe("Design template version history (#7570)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(180_000);
    await loginAsAdmin(page);
  });

  test("history list, compare, and restore write a new head revision @smoke @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => {
      consoleErrors.push(String(err && err.message ? err.message : err));
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    const name = `qa.hist.tpl.${Date.now()}`;

    await page.goto(designTemplatesUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="perc-design-shell"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="design-tpl-create"]')).toBeVisible({
      timeout: 30_000,
    });

    // Create an isolated template so the run never mutates shared catalog rows.
    await page.locator('[data-testid="design-tpl-create"]').click();
    await expect(
      page.locator('[data-testid="design-tpl-create-dialog"]'),
    ).toBeVisible({ timeout: 10_000 });
    await page.locator('[data-testid="design-tpl-create-name"]').fill(name);
    await page.locator('[data-testid="design-tpl-create-label"]').fill(name);
    await page.locator('[data-testid="design-tpl-create-submit"]').click();
    await expect(
      page.locator('[data-testid="design-tpl-create-dialog"]'),
    ).toHaveCount(0, { timeout: 20_000 });
    await expect(page.locator('[data-testid="design-tpl-table"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="design-tpl-table"]')).toContainText(
      name,
    );

    // Open the new template's editor (unique name → single matching row).
    const row = page.locator('[data-testid^="design-tpl-row-"]', {
      hasText: name,
    });
    await expect(row).toBeVisible({ timeout: 15_000 });
    await row.locator("button").first().click();
    await expect(page.locator('[data-testid="design-tpl-editor"]')).toBeVisible({
      timeout: 20_000,
    });
    const source = page.locator('[data-testid="design-tpl-editor-source-edit"]');
    await expect(source).toBeVisible({ timeout: 20_000 });

    // Revision 1 exists (create save) once the history panel loads.
    const history = page.locator('[data-testid="design-tpl-history"]');
    await expect(history).toBeVisible({ timeout: 20_000 });
    const historyTable = page.locator('[data-testid="design-tpl-history-table"]');
    await expect(historyTable).toBeVisible({ timeout: 30_000 });
    const historyRows = page.locator('[data-testid="design-tpl-history-row"]');
    await expect(historyRows).toHaveCount(1, { timeout: 30_000 });

    // Save a source change → revision 2 appears via the save refresh hook.
    const original = await source.inputValue();
    const marker = `<!-- design-7570-${Date.now()} -->`;
    await source.fill(
      original.endsWith("\n") ? `${original}${marker}\n` : `${original}\n${marker}\n`,
    );
    const saveBtn = page.locator('[data-testid="design-tpl-editor-save"]');
    await expect(saveBtn).toBeEnabled({ timeout: 5_000 });
    await saveBtn.click();
    await expect(
      page.locator('[data-testid="design-tpl-editor-notice"]'),
    ).toBeVisible({ timeout: 30_000 });
    await expect(historyRows).toHaveCount(2, { timeout: 30_000 });

    // Compare revisions 1 → 2: the marker changed the template text length.
    await expect(
      page.locator('[data-testid="design-tpl-history-compare"]'),
    ).toBeVisible({ timeout: 10_000 });
    await expect(
      page.locator('[data-testid="design-tpl-history-compare-from"]'),
    ).toHaveValue("1");
    await expect(
      page.locator('[data-testid="design-tpl-history-compare-to"]'),
    ).toHaveValue("2");
    const compareResp = page.waitForResponse(
      (r) => isVersionHistoryGet(r.request()) && r.request().url().includes("/compare"),
      { timeout: 20_000 },
    );
    await page.locator('[data-testid="design-tpl-history-compare-run"]').click();
    const cmp = await compareResp;
    expect(cmp.ok(), `GET compare ${cmp.status()}`).toBe(true);
    const notes = page.locator('[data-testid="design-tpl-history-compare-notes"]');
    await expect(notes).toBeVisible({ timeout: 15_000 });
    await expect(notes).toContainText("template", { ignoreCase: true });

    // Restore revision 1 with an unsaved edit pending: confirm warns,
    // restore writes revision 3, and the editor resyncs (edit discarded).
    const unsavedMarker = `<!-- design-7570-unsaved-${Date.now()} -->`;
    await source.fill(`${original}\n${unsavedMarker}\n`);
    const restoreResp = page.waitForResponse(
      (r) => isVersionRestorePost(r.request()),
      { timeout: 30_000 },
    );
    await page.locator('[data-testid="design-tpl-history-restore-1"]').click();
    await expect(
      page.locator('[data-testid="design-tpl-history-restore-confirm"]'),
    ).toBeVisible({ timeout: 10_000 });
    await expect(
      page.locator('[data-testid="design-tpl-history-restore-unsaved"]'),
    ).toBeVisible({ timeout: 5_000 });
    await page
      .locator('[data-testid="design-tpl-history-restore-confirm-yes"]')
      .click();
    const restored = await restoreResp;
    expect(restored.ok(), `POST restore ${restored.status()}`).toBe(true);
    const restoredBody = await restored.json();
    // Live POST restore returns {"PSTemplateVersion": {...}} (same envelope
    // as GET one); tolerate a flat body for forward compatibility.
    const restoredSnapshot =
      restoredBody?.PSTemplateVersion ?? restoredBody ?? {};
    expect(restoredSnapshot.versionNumber).toBe(3);

    // Editor resyncs to the restored head: notice names the new revision,
    // the unsaved marker is gone, and the history lists three revisions.
    await expect(
      page.locator('[data-testid="design-tpl-editor-notice"]'),
    ).toContainText("revision 3", { timeout: 30_000 });
    // Textarea value (not textContent) proves the unsaved edit was discarded
    // by the restore resync.
    await expect
      .poll(() => source.inputValue(), { timeout: 30_000 })
      .not.toContain(unsavedMarker);
    await expect(historyRows).toHaveCount(3, { timeout: 30_000 });

    expect(
      consoleErrors.filter(
        (e) =>
          !/favicon|Download the React DevTools|ResizeObserver|third-party|Failed to load resource|net::ERR_/i.test(
            String(e),
          ),
      ),
    ).toEqual([]);
  });
});
