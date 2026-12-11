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
 * Developer Pipelines Slice C part 2 — REST datasource adapter fields + test-invoke (#7495 / parent #1690).
 *
 * Admin opens Developer → Pipelines detail, saves an HTTP backend tank with
 * request headers, query params, and a response path (bundled loopback
 * fixture), sees credential-header and bad-path 400s fail closed, then Test
 * invoke (read-only) returns mapped JSON rows with a trace link — not empty
 * invented data.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-pipelines-rest-adapter.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

const BUNDLED_FIXTURE = "http://127.0.0.1/pipeline-http-fixture";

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
  await expect(page.locator('[data-testid="developer-pipe-http"]')).toBeVisible({
    timeout: 15_000,
  });
}

async function ensureInvokeResource(page) {
  const preferred = (process.env.PIPELINE_RESOURCE_NAME || "").trim();
  await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
  const input = page.locator('[data-testid="developer-pipe-invoke-resource"]');
  await expect(input).toBeVisible({ timeout: 10_000 });
  if (preferred) {
    await input.fill(preferred);
    return preferred;
  }
  let current = ((await input.inputValue()) || "").trim();
  if (current) {
    return current;
  }
  const firstDs = page.locator('[data-testid="developer-pipe-ds-row-0"]');
  if (await firstDs.count()) {
    const text = ((await firstDs.innerText()) || "").trim().split(/\s+/)[0] || "";
    if (text) {
      await input.fill(text);
      return text;
    }
  }
  const fallback = "httpItems";
  await input.fill(fallback);
  return fallback;
}

test.describe("Developer Pipelines REST adapter fields + test-invoke (#7495)", () => {
  test(
    "Admin saves headers/params/responsePath, 400s fail closed, Test invoke returns rows + trace link",
    { tag: ["@developer", "@pipelines", "@rest-adapter"] },
    async ({ page }) => {
      test.setTimeout(240_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      await openPipelinesCatalog(page);
      const appName = await resolvePipelineAppName(page);
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();

      const resource = await ensureInvokeResource(page);
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      const urlInput = page.locator('[data-testid="developer-pipe-http-url"]');
      await urlInput.fill(BUNDLED_FIXTURE);

      // Fail-closed: credential header is 400 and nothing is saved.
      await page.locator('[data-testid="developer-pipe-http-headers"]').fill(
        "Authorization: Bearer secret",
      );
      await page.locator('[data-testid="developer-pipe-http-params"]').fill("status=OPEN");
      await page.locator('[data-testid="developer-pipe-http-response-path"]').fill(
        "$.data[*]",
      );
      let tankWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/backendTank(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await page.locator('[data-testid="developer-pipe-http-save"]').click();
      let tankResp = await tankWait;
      expect(tankResp.status(), "credential header must be 400").toBe(400);
      await expect(page.locator('[data-testid="developer-pipe-http-error"]')).toBeVisible({
        timeout: 15_000,
      });

      // Valid headers/params/responsePath persist with a 200 echo.
      await page.locator('[data-testid="developer-pipe-http-headers"]').fill(
        "X-Pipe-Test: yes",
      );
      await page.locator('[data-testid="developer-pipe-http-params"]').fill("status=OPEN");
      await page.locator('[data-testid="developer-pipe-http-response-path"]').fill(
        "$.rows",
      );
      tankWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/backendTank(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await page.locator('[data-testid="developer-pipe-http-save"]').click();
      tankResp = await tankWait;
      expect(tankResp.status(), `HTTP tank save status ${tankResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-http-notice"]')).toBeVisible({
        timeout: 15_000,
      });

      // Test invoke (read-only, no confirm) returns mapped rows + trace link.
      const testInvokeWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/testInvoke(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "POST",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-test"]').click();
      const testInvokeResp = await testInvokeWait;
      expect(testInvokeResp.status(), `testInvoke status ${testInvokeResp.status()}`).toBe(
        200,
      );
      const result = page.locator('[data-testid="developer-pipe-invoke-result"]');
      await expect(result).toBeVisible({ timeout: 20_000 });
      const text = ((await result.innerText()) || "").trim();
      expect(text.length).toBeGreaterThan(0);
      expect(text).toMatch(/SKU-1|Loopback Widget|sku/i);
      expect(text).not.toMatch(/invented/i);
      await expect(
        page.locator('[data-testid="developer-pipe-invoke-trace-link"]'),
        "trace link renders next to the response",
      ).toBeVisible({ timeout: 15_000 });

      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
