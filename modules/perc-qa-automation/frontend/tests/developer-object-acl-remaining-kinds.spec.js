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
 * Developer Object ACL on the remaining 5 securable design objects (#8209).
 *
 * Workflow, Slot, Item Filter, Keyword, and Locale detail editors mount
 * ObjectAclSection backed by canonical GUIDs (WorkflowGraph.guid and
 * LocaleSummary/Detail.guid are new in this slice; SlotDetail.guid,
 * ItemFilter.filterId, and KeywordSummary.guid already existed). Each case
 * reads the ACL, ensures Default + AnyCommunity + Admin USER rows, saves via
 * the bulk ACL API (HTTP 200), then reopens and verifies persistence.
 *
 * Surface filter (H2 QA / agent path):
 *   cd modules/perc-qa-automation/frontend
 *   npm run test:surface -- --path tests/developer-object-acl-remaining-kinds.spec.js
 *
 * Refs #8209, parent #1690, FR §4.2 / §5.4 / SE-04.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogRowSelector } = require("./helpers/developer-catalog-selectors");

/**
 * @param {string} section Developer section key (spa.jsp?entry=developer&section=…)
 */
function developerSectionUrl(section) {
  const q = new URLSearchParams({
    entry: "developer",
    section,
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

/**
 * @param {import('@playwright/test').Page} page
 * @returns {string[]} console/page errors collected during the test
 */
function attachConsoleErrorCollector(page) {
  const errors = [];
  page.on("pageerror", (err) => {
    errors.push(`pageerror: ${err && err.message ? err.message : err}`);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      errors.push(`console: ${msg.text()}`);
    }
  });
  return errors;
}

/**
 * Open the first catalog row detail for a Developer section.
 * @param {import('@playwright/test').Page} page
 * @param {object} cfg
 * @param {string} cfg.section section key
 * @param {string} cfg.tab catalog tab testid (tab-developer-<section>)
 * @param {string} cfg.panel catalog panel testid
 * @param {string} cfg.error catalog error testid
 * @param {string} cfg.empty catalog empty testid
 * @param {string} cfg.rowBase catalog row testid base (developer-x-row)
 * @param {string} cfg.detail detail root testid
 */
async function openFirstDetail(page, cfg) {
  await page.goto(developerSectionUrl(cfg.section), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator(`[data-testid="${cfg.tab}"]`)).toBeVisible({
    timeout: 15_000,
  });

  const panel = page.locator(`[data-testid="${cfg.panel}"]`);
  const empty = page.locator(`[data-testid="${cfg.empty}"]`);
  const error = page.locator(`[data-testid="${cfg.error}"]`);
  await expect(panel.or(empty).or(error).first()).toBeVisible({ timeout: 30_000 });
  if (await error.isVisible()) {
    throw new Error(
      `${cfg.section} catalog error: ${(await error.innerText()).trim()}`,
    );
  }
  if (await empty.isVisible()) {
    test.skip(true, `No ${cfg.section} rows in CMS — cannot exercise Object ACL`);
    return false;
  }

  const firstRow = page.locator(catalogRowSelector(cfg.rowBase, 0));
  await expect(firstRow).toBeVisible({ timeout: 15_000 });
  const openBtn = firstRow.locator('button[aria-label^="Open "]');
  if ((await openBtn.count()) > 0) {
    await expect(openBtn.first()).toBeVisible({ timeout: 5_000 });
    await openBtn.first().click();
  } else {
    const anyBtn = firstRow.locator("button");
    await expect(anyBtn.first()).toBeVisible({ timeout: 5_000 });
    await anyBtn.first().click();
  }

  await expect(page.locator(`[data-testid="${cfg.detail}"]`)).toBeVisible({
    timeout: 20_000,
  });
  return true;
}

/**
 * Read the ACL section: it must load (not show the no-GUID fallback).
 * @param {import('@playwright/test').Page} page
 * @param {string} prefix ACL testid prefix (developer-<x>-acl)
 * @param {string|null} securityTab testid of the Security tab, or null when flat
 */
async function expectAclReadable(page, prefix, securityTab) {
  if (securityTab) {
    await page.locator(`[data-testid="${securityTab}"]`).click();
  }
  const section = page.locator(`[data-testid="${prefix}-section"]`);
  await expect(section).toBeVisible({ timeout: 15_000 });
  await section.scrollIntoViewIfNeeded().catch(() => {});
  await expect(page.locator(`[data-testid="${prefix}-no-guid"]`)).toHaveCount(0);

  const loading = page.locator(`[data-testid="${prefix}-loading"]`);
  await expect(loading).toBeHidden({ timeout: 30_000 }).catch(() => {});

  const table = page.locator(`[data-testid="${prefix}-table"]`);
  const empty = page.locator(`[data-testid="${prefix}-empty"]`);
  const error = page.locator(`[data-testid="${prefix}-error"]`);
  const noEntries = page.locator(`[data-testid="${prefix}-no-entries"]`);
  await expect(table.or(empty).or(error).or(noEntries).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await error.isVisible()) {
    throw new Error(`Object ACL load error: ${(await error.innerText()).trim()}`);
  }
}

/**
 * Ensure Default + AnyCommunity + Admin USER rows exist, save, and verify.
 * @param {import('@playwright/test').Page} page
 * @param {string} prefix ACL testid prefix (developer-<x>-acl)
 */
async function ensureSaveAndVerify(page, prefix) {
  const empty = page.locator(`[data-testid="${prefix}-empty"]`);
  if (await empty.isVisible()) {
    await page.locator(`[data-testid="${prefix}-owner-name"]`).fill("Admin");
    await page.locator(`[data-testid="${prefix}-owner-type"]`).selectOption("USER");
    await page.locator(`[data-testid="${prefix}-create"]`).click();
    await expect(empty).toBeHidden({ timeout: 20_000 });
  }

  const addDefault = page.locator(`[data-testid="${prefix}-add-default"]`);
  if (await addDefault.isVisible().catch(() => false)) {
    await addDefault.click();
  }
  const addAny = page.locator(`[data-testid="${prefix}-add-any-community"]`);
  if (await addAny.isVisible().catch(() => false)) {
    await addAny.click();
  }

  await expect(
    page.locator(`[data-testid^="${prefix}-row-"][data-special-acl="default"]`),
  ).toHaveCount(1, { timeout: 5_000 });
  await expect(
    page.locator(`[data-testid^="${prefix}-row-"][data-special-acl="any-community"]`),
  ).toHaveCount(1, { timeout: 5_000 });

  const labels = page.locator(`[data-testid^="${prefix}-label-"]`);
  const texts = await labels.allInnerTexts();
  if (!texts.some((t) => /\bAdmin\b/i.test(t))) {
    await page.locator(`[data-testid="${prefix}-add-name"]`).fill("Admin");
    await page.locator(`[data-testid="${prefix}-add-type"]`).selectOption("USER");
    await page.locator(`[data-testid="${prefix}-add"]`).click();
    await expect(
      page.locator(`[data-testid^="${prefix}-label-"]`, { hasText: /Admin/i }).first(),
    ).toBeVisible({ timeout: 5_000 });
  }

  const save = page.locator(`[data-testid="${prefix}-save"]`);
  if (await save.isEnabled()) {
    const saveResponse = page.waitForResponse(
      (res) =>
        /\/services\/acls(\/bulk)?\/?(\?|$)/.test(res.url()) &&
        ["PUT", "POST"].includes(res.request().method()),
      { timeout: 20_000 },
    );
    await save.click();
    const res = await saveResponse;
    expect(
      res.status(),
      `ACL save must be HTTP 200 for ${prefix}. status=${res.status()}`,
    ).toBe(200);
  }

  await expect(page.locator(`[data-testid="${prefix}-error"]`)).toHaveCount(0);
}

/**
 * Reopen the same detail and verify the saved rows persist.
 * @param {import('@playwright/test').Page} page
 * @param {object} cfg same config as openFirstDetail
 * @param {string} prefix ACL testid prefix
 * @param {string|null} securityTab Security tab testid or null when flat
 */
async function reopenAndVerify(page, cfg, prefix, securityTab) {
  await page.locator(`[data-testid="${cfg.back}"]`).click();
  await expect(page.locator(`[data-testid="${cfg.panel}"]`)).toBeVisible({
    timeout: 15_000,
  });
  const opened = await openFirstDetail(page, cfg);
  if (!opened) {
    return;
  }
  await expectAclReadable(page, prefix, securityTab);
  await expect(page.locator(`[data-testid="${prefix}-no-entries"]`)).toHaveCount(0);
  await expect(
    page.locator(`[data-testid^="${prefix}-row-"][data-special-acl="default"]`),
  ).toHaveCount(1, { timeout: 15_000 });
  await expect(
    page.locator(`[data-testid^="${prefix}-row-"][data-special-acl="any-community"]`),
  ).toHaveCount(1, { timeout: 15_000 });
  const labelsAfter = await page
    .locator(`[data-testid^="${prefix}-label-"]`)
    .allInnerTexts();
  expect(
    labelsAfter.some((t) => /\bAdmin\b/i.test(t)),
    `reopen must include USER Admin for ${prefix}; labels=${labelsAfter.join(",")}`,
  ).toBeTruthy();

  if (cfg.name === "slot") {
    await page.screenshot({ path: `test-results/live-proof-8209-slot-acl.png` });
  }
}

const KINDS = [
  {
    name: "workflow",
    section: "workflows",
    tab: "tab-developer-workflows",
    panel: "developer-wf-panel",
    error: "developer-wf-error",
    empty: "developer-wf-empty",
    rowBase: "developer-wf-row",
    detail: "developer-wf-detail",
    back: "developer-wf-back",
    prefix: "developer-wf-acl",
    securityTab: "developer-wf-tab-security",
  },
  {
    name: "slot",
    section: "slots",
    tab: "tab-developer-slots",
    panel: "developer-slot-panel",
    error: "developer-slot-error",
    empty: "developer-slot-empty",
    rowBase: "developer-slot-row",
    detail: "developer-slot-detail",
    back: "developer-slot-back",
    prefix: "developer-slot-acl",
    securityTab: "developer-slot-tab-security",
  },
  {
    name: "item-filter",
    section: "item-filters",
    tab: "tab-developer-item-filters",
    panel: "developer-if-panel",
    error: "developer-if-error",
    empty: "developer-if-empty",
    rowBase: "developer-if-row",
    detail: "developer-if-detail",
    back: "developer-if-back",
    prefix: "developer-if-acl",
    securityTab: "developer-if-tab-security",
  },
  {
    name: "keyword",
    section: "keywords",
    tab: "tab-developer-keywords",
    panel: "developer-kw-panel",
    error: "developer-kw-error",
    empty: "developer-kw-empty",
    rowBase: "developer-kw-row",
    detail: "developer-kw-editor",
    back: "developer-kw-back",
    prefix: "developer-kw-acl",
    securityTab: null,
  },
  {
    name: "locale",
    section: "locales",
    tab: "tab-developer-locales",
    panel: "developer-loc-panel",
    error: "developer-loc-error",
    empty: "developer-loc-empty",
    rowBase: "developer-loc-row",
    detail: "developer-loc-detail",
    back: "developer-loc-back",
    prefix: "developer-loc-acl",
    securityTab: "developer-loc-tab-security",
  },
];

test.describe("Developer Object ACL remaining kinds (#8209) @object-acl-remaining", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(180_000);
    await loginAsAdmin(page);
  });

  for (const kind of KINDS) {
    test(`${kind.name} ACL reads, saves, and persists after reopen`, async ({
      page,
    }) => {
      const consoleErrors = attachConsoleErrorCollector(page);
      if (!(await openFirstDetail(page, kind))) {
        return;
      }
      await expectAclReadable(page, kind.prefix, kind.securityTab);
      await ensureSaveAndVerify(page, kind.prefix);
      await reopenAndVerify(page, kind, kind.prefix, kind.securityTab);

      const related = consoleErrors.filter(
        (e) => /uncaught/i.test(e) && !/favicon|sourcemap/i.test(e),
      );
      expect(related, related.join("\n")).toEqual([]);
    });
  }
});
