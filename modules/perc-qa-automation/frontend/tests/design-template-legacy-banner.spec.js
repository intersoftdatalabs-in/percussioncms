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
 * Design SPA legacy-backed deprecation banner (#7611 / parent #2626 shim-6).
 *
 * Creates a Legacy / XSL template through the create dialog, opens it in the
 * Design editor, and asserts the deprecation banner (runbook pointer +
 * migration entry action). Cleans up by deleting the template from the
 * editor so repeated QA runs do not accumulate fixtures. The stale last-known
 * note (#7638) is asserted conditionally: a cell reporting `stale: true`
 * must show it, a fresh detection must not. Provenance values are asserted
 * source-specifically since #7655 (TMX-keyed DESIGN_MSG labels, English
 * fallback on the QA cell).
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/design-template-legacy-banner.spec.js
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 *
 * Entry: spa.jsp?entry=design&section=templates
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  TEST_IDS,
  designTemplatesUrl,
  filterConsoleNoise,
} = require("./helpers/design-spa-surface");

const LEGACY_ASSEMBLER_VALUE =
  "Java/global/percussion/assembly/legacyAssembler";

test.describe("Design legacy-backed deprecation banner (#7611)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(180_000);
    await loginAsAdmin(page);
  });

  test("legacy template shows deprecation banner with runbook pointer @smoke @ui", async ({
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

    const name = `qa.legacy.tpl.${Date.now()}`;

    await page.goto(designTemplatesUrl(BASE_URL), { waitUntil: "networkidle" });

    await expect(page.locator(`[data-testid="${TEST_IDS.shell}"]`)).toBeVisible({
      timeout: 20_000,
    });

    const error = page.locator(`[data-testid="${TEST_IDS.error}"]`);
    const createBtn = page.locator(`[data-testid="${TEST_IDS.create}"]`);
    await expect(createBtn).toBeVisible({ timeout: 30_000 });

    if (await error.isVisible()) {
      const msg = (await error.innerText()).trim();
      throw new Error(`Design templates catalog error: ${msg}`);
    }

    // Create a legacy-backed template through the supported dialog.
    await createBtn.click();
    await expect(
      page.locator(`[data-testid="${TEST_IDS.createDialog}"]`),
    ).toBeVisible({ timeout: 10_000 });
    await page.locator(`[data-testid="${TEST_IDS.createName}"]`).fill(name);
    await page
      .locator('[data-testid="design-tpl-create-assembler"]')
      .selectOption({ value: LEGACY_ASSEMBLER_VALUE });
    await page.locator(`[data-testid="${TEST_IDS.createSubmit}"]`).click();

    await expect(
      page.locator(`[data-testid="${TEST_IDS.createDialog}"]`),
    ).toHaveCount(0, { timeout: 20_000 });
    const table = page.locator(`[data-testid="${TEST_IDS.table}"]`);
    await expect(table).toBeVisible({ timeout: 20_000 });
    await expect(table).toContainText(name, { timeout: 20_000 });

    // Open the new row in the Design editor.
    const row = page.locator('[data-testid^="design-tpl-row-"]').filter({
      hasText: name,
    });
    await expect(row).toHaveCount(1, { timeout: 15_000 });
    await row.locator('[data-testid^="design-tpl-open-"]').click();

    const editor = page.locator(`[data-testid="${TEST_IDS.editor}"]`);
    await expect(editor).toBeVisible({ timeout: 20_000 });
    await expect(
      page.locator('[data-testid="design-tpl-editor-source-edit"]'),
    ).toBeVisible({ timeout: 20_000 });

    // Deprecation banner with runbook pointer + migration entry action.
    const banner = page.locator(
      '[data-testid="design-tpl-editor-legacy-banner"]',
    );
    await expect(banner).toBeVisible({ timeout: 10_000 });
    await expect(banner).toContainText(/Legacy \/ XSL/i);
    const runbook = page.locator(
      '[data-testid="design-tpl-editor-legacy-runbook"]',
    );
    await expect(runbook).toContainText(
      "admin-legacy-definition-xml-upgrade-path",
    );
    await expect(runbook).toContainText("admin-xsl-legacy-assembler");
    const reviewBtn = page.locator(
      '[data-testid="design-tpl-editor-legacy-review-assembler"]',
    );
    await expect(reviewBtn).toBeVisible();
    await reviewBtn.click();
    await expect(
      page.locator('[data-testid="design-tpl-assembler-select"]'),
    ).toBeFocused({ timeout: 5_000 });

    // Proof capture for the C5 live-proof record.
    await page.screenshot({
      path: `test-results/live-proof-7611-legacy-banner.png`,
    });

    // Cleanup: delete from the editor so later runs start clean.
    await page.locator(`[data-testid="${TEST_IDS.editorDelete}"]`).click();
    const deleteDialog = page.locator(
      `[data-testid="${TEST_IDS.deleteDialog}"]`,
    );
    await expect(deleteDialog).toBeVisible({ timeout: 10_000 });
    await page.locator(`[data-testid="${TEST_IDS.deleteSubmit}"]`).click();
    await expect(
      page.locator(`[data-testid="${TEST_IDS.panel}"]`),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.locator(`[data-testid="${TEST_IDS.panel}"]`),
    ).not.toContainText(name, { timeout: 20_000 });

    expect(filterConsoleNoise(consoleErrors)).toEqual([]);
  });

  test("legacy banner renders live counts when detection ran, heuristic fallback otherwise, stale note on fallback (#7632/#7638) @smoke @ui", async ({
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

    const name = `qa.legacy.live.${Date.now()}`;

    await page.goto(designTemplatesUrl(BASE_URL), { waitUntil: "networkidle" });

    await expect(page.locator(`[data-testid="${TEST_IDS.shell}"]`)).toBeVisible({
      timeout: 20_000,
    });

    const createBtn = page.locator(`[data-testid="${TEST_IDS.create}"]`);
    await expect(createBtn).toBeVisible({ timeout: 30_000 });

    await createBtn.click();
    await expect(
      page.locator(`[data-testid="${TEST_IDS.createDialog}"]`),
    ).toBeVisible({ timeout: 10_000 });
    await page.locator(`[data-testid="${TEST_IDS.createName}"]`).fill(name);
    await page
      .locator('[data-testid="design-tpl-create-assembler"]')
      .selectOption({ value: LEGACY_ASSEMBLER_VALUE });
    await page.locator(`[data-testid="${TEST_IDS.createSubmit}"]`).click();

    await expect(
      page.locator(`[data-testid="${TEST_IDS.createDialog}"]`),
    ).toHaveCount(0, { timeout: 20_000 });
    const row = page.locator('[data-testid^="design-tpl-row-"]').filter({
      hasText: name,
    });
    await expect(row).toHaveCount(1, { timeout: 15_000 });
    await row.locator('[data-testid^="design-tpl-open-"]').click();

    const editor = page.locator(`[data-testid="${TEST_IDS.editor}"]`);
    await expect(editor).toBeVisible({ timeout: 20_000 });
    await expect(
      page.locator('[data-testid="design-tpl-editor-source-edit"]'),
    ).toBeVisible({ timeout: 20_000 });

    const banner = page.locator(
      '[data-testid="design-tpl-editor-legacy-banner"]',
    );
    await expect(banner).toBeVisible({ timeout: 10_000 });

    // Query the real operator endpoint with the Admin session cookies and
    // decide which banner branch the cell must show. The Design editor fetch
    // uses the same same-origin path, so the probe mirrors its reachability.
    const probe = await page.evaluate(async () => {
      const prefix = window.location.pathname.startsWith("/Rhythmyx/")
        ? "/Rhythmyx"
        : "";
      const url = `${prefix}/services/migration/legacy-definition-xml/status`;
      try {
        const res = await fetch(url, {
          headers: { Accept: "application/json" },
        });
        if (!res.ok) {
          return { reachable: false, httpStatus: res.status };
        }
        return { reachable: true, body: await res.json() };
      } catch (err) {
        return {
          reachable: false,
          error: String((err && err.message) || err),
        };
      }
    });
    // eslint-disable-next-line no-console
    console.log(`migration status probe: ${JSON.stringify(probe).slice(0, 600)}`);
    const raw =
      probe && probe.body
        ? probe.body.LegacyDefinitionXmlStatus || probe.body
        : null;
    const live = !!(raw && raw.detectionRan === true);

    const liveLine = page.locator(
      '[data-testid="design-tpl-editor-legacy-live-counts"]',
    );
    const kindsLine = page.locator(
      '[data-testid="design-tpl-editor-legacy-live-kinds"]',
    );
    const provenanceLine = page.locator(
      '[data-testid="design-tpl-editor-legacy-live-provenance"]',
    );
    const staleLine = page.locator(
      '[data-testid="design-tpl-editor-legacy-live-stale"]',
    );
    if (live) {
      await expect(liveLine).toBeVisible({ timeout: 10_000 });
      const text = ((await liveLine.innerText()) || "").trim();
      if (raw.clean === true) {
        await expect(liveLine).toContainText(/no legacy or malformed/i);
      } else {
        await expect(liveLine).toContainText(/legacy file\(s\)/i);
        expect(text).toContain(String(raw.legacyFileCount));
        expect(text).toContain(String(raw.malformedFileCount));
      }
      // Per-kind breakdown + detection provenance (#7639): rendered on every
      // live detection (fresh or last-known), never on heuristic fallback.
      await expect(kindsLine).toBeVisible({ timeout: 10_000 });
      const kindsText = ((await kindsLine.innerText()) || "").trim();
      await expect(kindsLine).toContainText(/widgets:/i);
      await expect(kindsLine).toContainText(/pages:/i);
      await expect(kindsLine).toContainText(/gadgets:/i);
      expect(kindsText).toContain(String(raw.widgetCount));
      expect(kindsText).toContain(String(raw.pageCount));
      expect(kindsText).toContain(String(raw.gadgetCount));
      await expect(provenanceLine).toBeVisible({ timeout: 10_000 });
      if (raw.stale === true) {
        // Failed-rescan fallback (#7638) takes precedence over the raw
        // source; TMX-keyed since #7655 (English fallback asserted here).
        await expect(provenanceLine).toContainText(
          /last-known detection \(rescan failed\)/i,
        );
      } else if (raw.detectionSource === "LAST_POLL") {
        // Provenance values resolve through DESIGN_MSG TMX keys (#7655).
        await expect(provenanceLine).toContainText(/last poll detection/i);
      } else if (raw.detectionSource === "ON_DEMAND") {
        await expect(provenanceLine).toContainText(/on-demand scan/i);
      } else {
        await expect(provenanceLine).toContainText(/detection/i);
      }
      if (raw.stale === true) {
        // Failed-rescan fallback (#7638): counts stay visible (fail-open)
        // with a last-known annotation, never hidden.
        await expect(staleLine).toBeVisible({ timeout: 10_000 });
        await expect(staleLine).toContainText(/last-known/i);
      } else {
        await expect(staleLine).toHaveCount(0, { timeout: 10_000 });
      }
    } else {
      // Heuristic fallback: heuristic body stays, no live counts line.
      await expect(liveLine).toHaveCount(0, { timeout: 10_000 });
      await expect(kindsLine).toHaveCount(0, { timeout: 10_000 });
      await expect(provenanceLine).toHaveCount(0, { timeout: 10_000 });
      await expect(banner).toContainText(/To migrate this template in Design/i);
    }

    // Proof capture for the C5 live-proof record.
    await page.screenshot({
      path: `test-results/live-proof-7632-legacy-live-counts.png`,
    });

    // Cleanup: delete from the editor so later runs start clean.
    await page.locator(`[data-testid="${TEST_IDS.editorDelete}"]`).click();
    const deleteDialog = page.locator(
      `[data-testid="${TEST_IDS.deleteDialog}"]`,
    );
    await expect(deleteDialog).toBeVisible({ timeout: 10_000 });
    await page.locator(`[data-testid="${TEST_IDS.deleteSubmit}"]`).click();
    await expect(
      page.locator(`[data-testid="${TEST_IDS.panel}"]`),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.locator(`[data-testid="${TEST_IDS.panel}"]`),
    ).not.toContainText(name, { timeout: 20_000 });

    expect(filterConsoleNoise(consoleErrors)).toEqual([]);
  });
});
