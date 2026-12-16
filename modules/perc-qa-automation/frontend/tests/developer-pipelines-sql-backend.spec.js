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
 * Developer Pipelines SQL backend tank authoring (#8213 / parent #1690, BDT slice).
 *
 * Admin opens Developer → Pipelines detail, authors SQL backend tables and an
 * ANSI join edge, saves (PUT .../sqlBackendTank), reloads to prove persistence,
 * then proves fail-closed validation (unknown table alias is 400).
 *
 * Only safe-SQL identifier shapes are asserted — the server validates shape and
 * allow-list membership without requiring live tables on the H2 cell.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… TEST_DB_TYPE=h2 \
 *     TEST_PRODUCT=cms \
 *     npm run test:surface -- --path tests/developer-pipelines-sql-backend.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

function developerPipelinesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "pipelines",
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

/**
 * The CXF JSON provider collapses single-element lists to bare objects;
 * normalize so one table/join never breaks length assertions.
 */
function asList(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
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

async function openPipelinesCatalog(page) {
  await page.goto(developerPipelinesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-pipe-panel"]');
  const empty = page.locator('[data-testid="developer-pipe-empty"]');
  const listError = page.locator('[data-testid="developer-pipe-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer pipelines catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  if (await empty.isVisible()) {
    throw new Error("Developer pipelines catalog empty on H2 (expected applications)");
  }
  await expect(page.locator('[data-testid="developer-pipe-table"]')).toBeVisible();
}

async function resolvePipelineAppName(page) {
  const preferred = (process.env.PIPELINE_APP_NAME || "").trim();
  if (preferred) {
    return preferred;
  }
  const opens = page.locator('[data-testid="developer-pipe-open"][data-pipe-name]');
  await expect(opens.first()).toBeVisible({ timeout: 20_000 });
  const count = await opens.count();
  const names = [];
  for (let i = 0; i < count; i++) {
    const name = ((await opens.nth(i).getAttribute("data-pipe-name")) || "").trim();
    if (name) names.push(name);
  }
  if (names.length === 0) {
    throw new Error("No pipeline open controls with data-pipe-name");
  }
  const sysPreferred = names.find((n) => /^sys_/i.test(n));
  return sysPreferred || names[0];
}

async function openPipelineDetail(page, name) {
  const open = page.locator(
    catalogOpenByExactName("developer-pipe-open", "data-pipe-name", name),
  );
  await expect(open, `expected catalog open for ${name}`).toBeVisible({
    timeout: 20_000,
  });
  await open.click();
  await expect(page.locator('[data-testid="developer-pipe-detail"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="developer-pipe-detail-loading"]')).toHaveCount(0, {
    timeout: 30_000,
  });
  const detailError = page.locator('[data-testid="developer-pipe-detail-error"]');
  if (await detailError.isVisible()) {
    throw new Error(`Pipeline detail error: ${(await detailError.innerText()).trim()}`);
  }
  await page.locator('[data-testid="developer-pipe-tab-io"]').click();
  await expect(page.locator('[data-testid="developer-pipe-sql-tank"]')).toBeVisible({
    timeout: 15_000,
  });
}

test.describe("Developer Pipelines SQL backend tank (#8213 / #1690)", () => {
  test(
    "Admin authors tables and joins, reload proves persistence, bad alias is 400",
    { tag: ["@developer", "@pipelines", "@sql-backend"] },
    async ({ page }) => {
      test.setTimeout(240_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      await openPipelinesCatalog(page);
      const appName = await resolvePipelineAppName(page);
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();

      const resource =
        (process.env.PIPELINE_RESOURCE_NAME || "").trim() ||
        `sqlbe${String(Date.now() % 100000).padStart(5, "0")}`;
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      const invokeInput = page.locator('[data-testid="developer-pipe-invoke-resource"]');
      if (await invokeInput.count()) {
        await invokeInput.fill(resource);
      }

      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await expect(page.locator('[data-testid="developer-pipe-sql-tank"]')).toBeVisible({
        timeout: 15_000,
      });

      // Single table save: alias L over a safe-SQL table name.
      await page.locator('[data-testid="developer-pipe-sql-table-alias-0"]').fill("L");
      await page.locator('[data-testid="developer-pipe-sql-table-name-0"]').fill("PSX_ADMINLOOKUP");
      const singleSaveWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/sqlBackendTank(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-sql-tank-save"]').click();
      const singleSaveResp = await singleSaveWait;
      expect(singleSaveResp.status(), `single-table save status ${singleSaveResp.status()}`).toBe(
        200,
      );
      const singleBody = await singleSaveResp.json();
      const singleTank =
        singleBody.PipelineSqlBackendTank ?? singleBody.pipelineSqlBackendTank ?? singleBody;
      expect(
        asList(singleTank.tables).length,
        "single-table save persists one table",
      ).toBe(1);
      await expect(page.locator('[data-testid="developer-pipe-sql-tank-notice"]')).toBeVisible({
        timeout: 15_000,
      });

      // Reload proves persistence: React selection state resets, so re-open
      // the detail, re-enter the resource, and the stored table hydrates.
      await page.reload({ waitUntil: "networkidle" });
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-resource"]').fill(resource);
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();
      await expect(page.locator('[data-testid="developer-pipe-sql-table-name-0"]')).toHaveValue(
        "PSX_ADMINLOOKUP",
        { timeout: 15_000 },
      );

      // Second table plus an ANSI join edge across both aliases.
      await page.locator('[data-testid="developer-pipe-sql-table-add"]').click();
      await page.locator('[data-testid="developer-pipe-sql-table-alias-1"]').fill("X");
      await page.locator('[data-testid="developer-pipe-sql-table-name-1"]').fill("PSX_LOOKUP_EXTRA");
      await page.locator('[data-testid="developer-pipe-sql-join-add"]').click();
      await page
        .locator('[data-testid="developer-pipe-sql-join-type-0"]')
        .selectOption("LEFT");
      await page.locator('[data-testid="developer-pipe-sql-join-left-0"]').fill("L.NAME");
      await page.locator('[data-testid="developer-pipe-sql-join-right-0"]').fill("X.LOOKUP_NAME");
      const joinSaveWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/sqlBackendTank(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-sql-tank-save"]').click();
      const joinSaveResp = await joinSaveWait;
      expect(joinSaveResp.status(), `join save status ${joinSaveResp.status()}`).toBe(200);
      const joinBody = await joinSaveResp.json();
      const joinTank =
        joinBody.PipelineSqlBackendTank ?? joinBody.pipelineSqlBackendTank ?? joinBody;
      expect(asList(joinTank.tables).length, "join save persists two tables").toBe(2);
      expect(asList(joinTank.joins).length, "join save persists one edge").toBe(1);
      expect(
        String(asList(joinTank.joins)[0]?.joinType || ""),
        "join type is LEFT",
      ).toMatch(/LEFT/i);
      await expect(page.locator('[data-testid="developer-pipe-sql-tank-notice"]')).toBeVisible({
        timeout: 15_000,
      });

      // Fail closed: a join edge referencing an unknown alias is 400.
      await page.locator('[data-testid="developer-pipe-sql-join-right-0"]').fill("ZZZ.C");
      const badSaveWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/sqlBackendTank(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-sql-tank-save"]').click();
      const badSaveResp = await badSaveWait;
      expect(badSaveResp.status(), "unknown alias must be 400").toBe(400);
      await expect(page.locator('[data-testid="developer-pipe-sql-tank-error"]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.locator('[data-testid="developer-pipe-sql-tank-error"]')).toContainText(
        /unknown table alias/i,
      );

      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
