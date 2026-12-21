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
 * Developer structured designGaps slice B (REST-GAPS-01 / parent #1690 #8652).
 *
 * Pipelines (ApplicationDetail), searches, and views carry structured
 * `{ code, message }` designGaps. Each detail panel renders the gap message and
 * exposes the machine code via data-gap-code.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   python docker/scripts/perc-devctl.py qa-deploy-webui
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-design-gaps-structured-b.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const path = require("node:path");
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

async function resolvePipelineAppName(page) {
  const opens = page.locator('[data-testid="developer-pipe-open"][data-pipe-name]');
  await expect(opens.first()).toBeVisible({ timeout: 20_000 });
  const count = await opens.count();
  let fallback = "";
  for (let i = 0; i < count; i++) {
    const name = ((await opens.nth(i).getAttribute("data-pipe-name")) || "").trim();
    if (!name) continue;
    if (/^sys_/i.test(name)) return name;
    if (!fallback) fallback = name;
  }
  if (!fallback) {
    throw new Error("No pipeline open controls with data-pipe-name");
  }
  return fallback;
}

async function resolveFirstCatalogOpen(page, openTestId, nameAttr) {
  const opens = page.locator(`[data-testid="${openTestId}"][${nameAttr}]`);
  await expect(opens.first()).toBeVisible({ timeout: 20_000 });
  const name = ((await opens.first().getAttribute(nameAttr)) || "").trim();
  if (!name) {
    throw new Error(`No ${openTestId} control with ${nameAttr}`);
  }
  return name;
}

test.describe("Developer structured DesignGaps slice B (REST-GAPS-01)", () => {
  test("pipelines, searches, and views render {code,message} gaps", async ({ page }) => {
    test.setTimeout(240_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);

    // Pipelines (ApplicationDetail)
    await page.goto(developerSectionUrl("pipelines"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-pipe-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    const pipeName = await resolvePipelineAppName(page);
    await openDetail(
      page,
      catalogOpenByExactName("developer-pipe-open", "data-pipe-name", pipeName),
    );
    await expect(page.locator('[data-testid="developer-pipe-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    const pipeGaps = page.locator('[data-testid="developer-pipe-gaps"]');
    await expect(pipeGaps).toBeVisible({ timeout: 20_000 });
    const pipeGap = pipeGaps.locator(
      'li[data-gap-code="PIPE_IR_GRAPH_WRITE_UNSUPPORTED"]',
    );
    await expect(pipeGap).toBeVisible();
    await expect(pipeGap).toContainText("graph editor");
    await page.screenshot({
      path: path.join("test-results", "live-proof-8652-design-gaps-pipelines.png"),
    });

    // Searches (SearchDef)
    await page.goto(developerSectionUrl("searches"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-sr-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    await openDetail(
      page,
      catalogOpenByExactName("developer-sr-open", "data-sr-name", "Default_Search"),
    );
    await expect(page.locator('[data-testid="developer-sr-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    const srGaps = page.locator('[data-testid="developer-sr-gaps"]');
    await expect(srGaps).toBeVisible({ timeout: 20_000 });
    const srGap = srGaps.locator('li[data-gap-code="SR_VIEWS_SEPARATE_CATALOG"]');
    await expect(srGap).toBeVisible();
    await expect(srGap).toContainText("Views are a separate catalog");

    // Views (ViewDef)
    await page.goto(developerSectionUrl("views"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="developer-vw-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    const viewName = await resolveFirstCatalogOpen(
      page,
      "developer-vw-open",
      "data-vw-name",
    );
    await openDetail(
      page,
      catalogOpenByExactName("developer-vw-open", "data-vw-name", viewName),
    );
    await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    const vwGaps = page.locator('[data-testid="developer-vw-gaps"]');
    await expect(vwGaps).toBeVisible({ timeout: 20_000 });
    const protectedGap = vwGaps.locator('li[data-gap-code="VW_PACKAGED_IMMUTABLE"]');
    await expect(protectedGap).toBeVisible();
    await expect(protectedGap).toContainText("Inbox-family");
    const searchesGap = vwGaps.locator(
      'li[data-gap-code="VW_SEARCHES_SEPARATE_CATALOG"]',
    );
    await expect(searchesGap).toBeVisible();
    await expect(searchesGap).toContainText("Searches are a separate catalog");
    await page.screenshot({
      path: path.join("test-results", "live-proof-8652-design-gaps-structured-b.png"),
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
