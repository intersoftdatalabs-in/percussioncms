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
 * Developer Pipelines — ordered lifecycle hooks / Java exits (#8349, parent #1690).
 *
 * Admin authors ordered pre/post hooks (extension refs, typed named params, condition,
 * FAIL/CONTINUE policy), saves, reloads the detail page to prove persistence, then runs
 * Test invoke with explicit confirm and asserts hook trace + post-hook meta in the result.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up --cell-suffix 8349
 *   python docker/scripts/perc-devctl.py qa-health --cell-suffix 8349
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-pipelines-lifecycle-hooks.spec.js
 *   perc-devctl qa-down --cell-suffix 8349
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

const BUNDLED_HTTP = "http://127.0.0.1/pipeline-http-fixture";
const SET_PARAM_EXIT = "builtin/pipeline/sys_setRequestParam";
const MARK_RESULT_EXIT = "builtin/pipeline/sys_markResult";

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
  const hooksGet = page
    .waitForResponse(
      (r) =>
        /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/hooks(?:\?|$)/i.test(r.url()) &&
        r.request().method() === "GET",
      { timeout: 30_000 },
    )
    .catch(() => null);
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
  await expect(page.locator('[data-testid="developer-pipe-hooks"]')).toBeVisible({
    timeout: 15_000,
  });
  await hooksGet;
}

async function clearPhaseHooks(page, phase) {
  for (let guard = 0; guard < 20; guard++) {
    const remove = page.locator(`[data-testid="developer-pipe-hooks-${phase}-0-remove"]`);
    if ((await remove.count()) === 0) {
      return;
    }
    await remove.first().click();
  }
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
  const current = ((await input.inputValue()) || "").trim();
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

async function fillHookParam(page, prefix, paramIndex, name, value) {
  await page.locator(`[data-testid="${prefix}-param-${paramIndex}-name"]`).fill(name);
  await page.locator(`[data-testid="${prefix}-param-${paramIndex}-value"]`).fill(value);
}

test.describe("Developer Pipelines lifecycle hooks (#8349 / parent #1690)", () => {
  test(
    "Admin authors ordered hooks, reloads persisted order, and Test invoke shows hook trace",
    { tag: ["@developer", "@pipelines", "@lifecycle-hooks"] },
    async ({ page }) => {
      test.setTimeout(240_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      await openPipelinesCatalog(page);
      const appName = await resolvePipelineAppName(page);
      await openPipelineDetail(page, appName);

      // Lock edit so the hooks editor is unlocked for authoring.
      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();

      const resource = await ensureInvokeResource(page);

      // HTTP fixture tank so Test invoke returns rows while hooks run.
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await expect(page.locator('[data-testid="developer-pipe-http-adapter"]')).toBeVisible();

      // Idempotent spec: clear previously saved hooks (if any) before authoring.
      await clearPhaseHooks(page, "pre");
      await clearPhaseHooks(page, "post");
      await page.locator('[data-testid="developer-pipe-http-adapter"]').selectOption("HTTP");
      await page.locator('[data-testid="developer-pipe-http-url"]').fill(BUNDLED_HTTP);
      const tankWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/backendTank(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await page.locator('[data-testid="developer-pipe-http-save"]').click();
      const tankResp = await tankWait;
      expect(tankResp.status(), `HTTP tank save status ${tankResp.status()}`).toBe(200);

      // Author two ordered pre hooks (authored "second" then "first", reordered via move up).
      await page.locator('[data-testid="developer-pipe-hooks-pre-add"]').click();
      await page
        .locator('[data-testid="developer-pipe-hooks-pre-0-extension"]')
        .fill(SET_PARAM_EXIT);
      await page.locator('[data-testid="developer-pipe-hooks-pre-0-name"]').fill("second");
      await page
        .locator('[data-testid="developer-pipe-hooks-pre-0-condition"]')
        .fill("flag exists");
      await page.locator('[data-testid="developer-pipe-hooks-pre-0-param-add"]').click();
      await fillHookParam(page, "developer-pipe-hooks-pre-0", 0, "step2", "two");

      await page.locator('[data-testid="developer-pipe-hooks-pre-add"]').click();
      await page
        .locator('[data-testid="developer-pipe-hooks-pre-1-extension"]')
        .fill(SET_PARAM_EXIT);
      await page.locator('[data-testid="developer-pipe-hooks-pre-1-name"]').fill("first");
      await page
        .locator('[data-testid="developer-pipe-hooks-pre-1-condition"]')
        .fill("mode == run");
      await page.locator('[data-testid="developer-pipe-hooks-pre-1-param-add"]').click();
      await fillHookParam(page, "developer-pipe-hooks-pre-1", 0, "flag", "yes");

      // Reorder: move "first" above "second" so the conditional chain resolves in order.
      await page.locator('[data-testid="developer-pipe-hooks-pre-1-up"]').click();
      await expect(
        page.locator('[data-testid="developer-pipe-hooks-pre-0-name"]'),
      ).toHaveValue("first");
      await expect(
        page.locator('[data-testid="developer-pipe-hooks-pre-1-name"]'),
      ).toHaveValue("second");

      // Post hook sets result meta when the adapter is HTTP.
      await page.locator('[data-testid="developer-pipe-hooks-post-add"]').click();
      await page
        .locator('[data-testid="developer-pipe-hooks-post-0-extension"]')
        .fill(MARK_RESULT_EXIT);
      await page.locator('[data-testid="developer-pipe-hooks-post-0-name"]').fill("post-mark");
      await page
        .locator('[data-testid="developer-pipe-hooks-post-0-condition"]')
        .fill("meta.adapterType == HTTP");
      await page.locator('[data-testid="developer-pipe-hooks-post-0-param-add"]').click();
      await fillHookParam(page, "developer-pipe-hooks-post-0", 0, "tag", "post-ok");

      const hooksSaveWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/hooks(?:\?|$)/i.test(r.url()) &&
          r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-hooks-save"]').click();
      const hooksSaveResp = await hooksSaveWait;
      expect(hooksSaveResp.status(), `hooks save status ${hooksSaveResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-hooks-notice"]')).toBeVisible({
        timeout: 15_000,
      });

      // Reload persistence: navigate away and re-open detail; hooks come back from GET /hooks.
      await page.locator('[data-testid="developer-pipe-back"]').click();
      await expect(page.locator('[data-testid="developer-pipe-panel"]')).toBeVisible({
        timeout: 20_000,
      });
      await openPipelineDetail(page, appName);
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-resource"]').fill(resource);
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await expect(
        page.locator('[data-testid="developer-pipe-hooks-pre-0-name"]'),
      ).toHaveValue("first", { timeout: 20_000 });
      await expect(
        page.locator('[data-testid="developer-pipe-hooks-pre-1-name"]'),
      ).toHaveValue("second");
      await expect(
        page.locator('[data-testid="developer-pipe-hooks-pre-0-condition"]'),
      ).toHaveValue("mode == run");
      await expect(
        page.locator('[data-testid="developer-pipe-hooks-pre-1-condition"]'),
      ).toHaveValue("flag exists");
      await expect(
        page.locator('[data-testid="developer-pipe-hooks-post-0-name"]'),
      ).toHaveValue("post-mark");
      await expect(
        page.locator('[data-testid="developer-pipe-hooks-post-0-param-0-value"]'),
      ).toHaveValue("post-ok");

      // Test invoke with explicit confirm (hooks require confirm) and request param mode.
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page
        .locator('[data-testid="developer-pipe-invoke-body"]')
        .fill('{\n  "params": { "mode": "run" }\n}');
      await page.locator('[data-testid="developer-pipe-invoke-confirm"]').check();
      const testInvokeWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/testInvoke(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "POST",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-invoke-test"]').click();
      const testInvokeResp = await testInvokeWait;
      expect(
        testInvokeResp.status(),
        `testInvoke status ${testInvokeResp.status()}`,
      ).toBe(200);
      const result = page.locator('[data-testid="developer-pipe-invoke-result"]');
      await expect(result).toBeVisible({ timeout: 20_000 });
      const text = (await result.innerText()).trim();
      expect(text).toMatch(/hookTrace/);
      expect(text).toMatch(/hook\.tag/);
      expect(text).toMatch(/post-ok/);
      expect(text).toMatch(/pre:hook first/);
      expect(text).toMatch(/pre:hook second/);
      expect(text).toMatch(/post:hook post-mark/);
      const firstIdx = text.indexOf("pre:hook first");
      const secondIdx = text.indexOf("pre:hook second");
      const postIdx = text.indexOf("post:hook post-mark");
      expect(firstIdx).toBeGreaterThanOrEqual(0);
      expect(secondIdx).toBeGreaterThan(firstIdx);
      expect(postIdx).toBeGreaterThan(secondIdx);
      await expect(page.locator('[data-testid="developer-pipe-invoke-trace-link"]')).toBeVisible();
      await page.screenshot({
        path: "test-results/live-proof-8349-lifecycle-hooks.png",
      });

      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
