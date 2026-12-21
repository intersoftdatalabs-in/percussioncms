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
 * Developer structured designGaps slice C (REST-GAPS-01 / parent #1690 #8822).
 *
 * The four client-side Developer DTOs (ActionMenu, ExtensionDef, WorkflowDef,
 * SiteDef) now use structured `DesignGap[]` fallback constants and render gap
 * messages through formatDesignGap (never raw objects). Sites and workflows
 * expose the fallback gap code via data-gap-code; action menus and extensions
 * render no object text.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   python docker/scripts/perc-devctl.py qa-deploy-webui
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-design-gaps-structured-c.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");
const { proofScreenshot } = require("./helpers/proof-shot");

function developerSectionUrl(section) {
  const q = new URLSearchParams({
    entry: "developer",
    section,
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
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

test.describe("Developer structured DesignGaps slice C (#8822)", () => {
  test("sites, workflows, action menus, and extensions render structured gaps", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);

    // Sites (SiteDef) — structured fallback constant with machine code.
    await page.goto(developerSectionUrl("sites"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
      timeout: 20_000,
    });
    const siteOpen = page.locator('[data-testid="developer-site-open"]').first();
    await expect(siteOpen).toBeVisible({ timeout: 30_000 });
    await siteOpen.click();
    await expect(page.locator('[data-testid="developer-site-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    const siteGaps = page.locator('[data-testid="developer-site-gaps"]');
    await expect(siteGaps).toBeVisible({ timeout: 20_000 });
    const sitePublishGap = siteGaps.locator(
      'li[data-gap-code="SITE_PUBLISH_OUTSIDE_CATALOG"]',
    );
    await expect(sitePublishGap).toBeVisible();
    await expect(sitePublishGap).toContainText("Full site publish stays outside");
    await expect(siteGaps).not.toContainText("[object Object]");

    // Workflows (WorkflowDef) — general tab fallback gap with machine code.
    await page.goto(developerSectionUrl("workflows"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-wf-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    const workflowOpen = page.locator('[data-testid="developer-wf-open"]').first();
    await expect(workflowOpen).toBeVisible({ timeout: 20_000 });
    await workflowOpen.click();
    await expect(page.locator('[data-testid="developer-wf-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    await page.locator('[data-testid="developer-wf-tab-general"]').click();
    const wfGaps = page.locator('[data-testid="developer-wf-gaps"]');
    await expect(wfGaps).toBeVisible({ timeout: 20_000 });
    const wfGap = wfGaps.locator('li[data-gap-code="WF_GRAPH_ONLY"]');
    await expect(wfGap).toBeVisible();
    expect(((await wfGap.innerText()) || "").trim().length).toBeGreaterThan(0);
    await expect(wfGaps).not.toContainText("[object Object]");
    await proofScreenshot(page, "issue-8822-design-gaps-structured-c.png", {
      fullPage: true,
    });

    // Action Menus (ActionMenu) — empty structured fallback renders no rows.
    await page.goto(developerSectionUrl("action-menus"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-am-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    const editRow = page.locator(
      catalogOpenByExactName("developer-am-open", "data-am-name", "Edit"),
    );
    await expect(editRow).toBeVisible({ timeout: 20_000 });
    await editRow.click();
    await expect(page.locator('[data-testid="developer-am-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    await page.locator('[data-testid="developer-am-editor-tab-security"]').click();
    const amGaps = page.locator('[data-testid="developer-am-gaps"]');
    await expect(amGaps).toBeVisible({ timeout: 20_000 });
    await expect(amGaps.locator("li")).toHaveCount(0);
    await expect(amGaps).not.toContainText("[object Object]");

    // Extensions (ExtensionDef) — empty structured fallback renders no section.
    await page.goto(developerSectionUrl("extensions"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-ex-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    const exOpen = page
      .locator('[data-testid="developer-ex-open"][data-immutable="true"]')
      .first();
    await expect(exOpen).toBeVisible({ timeout: 30_000 });
    await exOpen.click();
    await expect(page.locator('[data-testid="developer-ex-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="developer-ex-gaps"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="developer-ex-detail"]')).not.toContainText(
      "[object Object]",
    );

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
