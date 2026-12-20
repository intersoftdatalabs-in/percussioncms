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
 * Developer structured designGaps (REST-GAPS-01 / parent #1690 slice #8651).
 *
 * Shared field groups, system definition, CE controls, locales, and server
 * configurations carry structured `{ code, message }` designGaps. Each panel
 * renders the gap message and exposes the machine code via data-gap-code.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   python docker/scripts/perc-devctl.py qa-deploy-webui
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-design-gaps-structured.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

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

async function openDetail(page, openSelector) {
  const open = page.locator(openSelector).first();
  await expect(open).toBeVisible({ timeout: 20_000 });
  await open.click();
}

test.describe("Developer structured DesignGaps (REST-GAPS-01)", () => {
  test("shared fields, system def, controls, locales, and server configs render {code,message} gaps", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);

    // System definition
    await page.goto(developerSectionUrl("system-def"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-sys-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    const sysGap = page.locator(
      '[data-testid="developer-sys-gaps"] li[data-gap-code="SYS_SHARED_FIELDS_SEPARATE"]',
    );
    await expect(sysGap).toBeVisible({ timeout: 20_000 });
    await expect(sysGap).toContainText("Shared field groups");

    // Shared field groups
    await page.goto(developerSectionUrl("shared-fields"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-sf-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    await openDetail(page, '[data-testid="developer-sf-open"]');
    await expect(page.locator('[data-testid="developer-sf-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    const sfGap = page.locator(
      '[data-testid="developer-sf-gaps"] li[data-gap-code="SF_SYSTEM_DEF_SEPARATE"]',
    );
    await expect(sfGap).toBeVisible({ timeout: 20_000 });
    await expect(sfGap).toContainText("System def");
    await page.screenshot({
      path: "test-results/live-proof-8651-design-gaps-structured.png",
    });

    // CE controls (system control detail always carries the read-only gap)
    await page.goto(developerSectionUrl("ce-controls"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-ctl-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    await openDetail(
      page,
      catalogOpenByExactName("developer-ctl-open", "data-ctl-name", "sys_EditBox"),
    );
    await expect(page.locator('[data-testid="developer-ctl-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    const ctlGap = page.locator(
      '[data-testid="developer-ctl-gaps"] li[data-gap-code="CTL_SYSTEM_READONLY"]',
    );
    await expect(ctlGap).toBeVisible({ timeout: 20_000 });
    await expect(ctlGap).toContainText("read-only");

    // Server configurations
    await page.goto(developerSectionUrl("server-configs"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-cfg-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    await openDetail(
      page,
      catalogOpenByExactName("developer-cfg-open", "data-cfg-name", "LOG_CONFIG"),
    );
    await expect(page.locator('[data-testid="developer-cfg-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    const cfgGap = page.locator(
      '[data-testid="developer-cfg-gaps"] li[data-gap-code="CFG_CREATE_UNSUPPORTED"]',
    );
    await expect(cfgGap).toBeVisible({ timeout: 20_000 });
    await expect(cfgGap).toContainText("Configuration create is not supported");

    // Locales
    await page.goto(developerSectionUrl("locales"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-loc-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    await openDetail(page, '[data-testid="developer-loc-open"]');
    await expect(page.locator('[data-testid="developer-loc-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    const locGap = page.locator(
      '[data-testid="developer-loc-gaps"] li[data-gap-code="LOC_FORMAT_CHAIN_RUNTIME_ONLY"]',
    );
    await expect(locGap).toBeVisible({ timeout: 20_000 });
    await expect(locGap).toContainText("Format resolution chain");

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
