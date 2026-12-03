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
 * Developer Pipelines Slice C2 — OpenAPI snapshot publish (#7496 / parent #1690).
 *
 * Admin opens Developer → Pipelines detail, views OpenAPI 3, then publishes the
 * snapshot (POST …/openapi/publish) to the file-backed IR store. Success shows a
 * notice naming openapi.yaml (or openapi.json after switching format).
 * Re-publish overwrites the snapshot.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up --then-qa-deploy-webui --then-qa-deploy-war-jars
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=…
 *     npm run test:surface -- --path tests/developer-pipelines-openapi-publish.spec.js
 *   perc-devctl qa-down
 * </pre>
 *
 * Optional: PIPELINE_APP_NAME=<exact catalog name> (default: ranked IR apps).
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { proofScreenshot } = require("./helpers/proof-shot");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");
const {
  TEST_IDS,
  openApiCandidateNames,
  staleOpenApiChromeMessage,
} = require("./helpers/developer-pipelines-openapi-surface");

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

async function openPipelineDetail(page, name) {
  await page.goto(developerPipelinesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator(`[data-testid="${TEST_IDS.panel}"]`);
  await expect(panel).toBeVisible({ timeout: 30_000 });
  const open = page.locator(
    catalogOpenByExactName(TEST_IDS.open, "data-pipe-name", name),
  );
  await expect(open, `expected catalog open for ${name}`).toBeVisible({
    timeout: 20_000,
  });
  await open.click();
  const title = page.locator('[data-testid="developer-pipe-detail-title"]');
  await expect(title).toContainText(name, { timeout: 30_000 });
  await expect(page.locator('[data-testid="developer-pipe-detail-loading"]')).toHaveCount(
    0,
    { timeout: 30_000 },
  );
  const section = page.locator(`[data-testid="${TEST_IDS.openApi}"]`);
  const chromeVisible = await section
    .waitFor({ state: "visible", timeout: 20_000 })
    .then(() => true)
    .catch(() => false);
  if (!chromeVisible) {
    const ui = (
      await page.locator('[data-testid="panel-developer-pipelines"]').innerText()
    ).slice(0, 800);
    throw new Error(`${staleOpenApiChromeMessage([name])} UI=${ui}`);
  }
  await expect(page.locator(`[data-testid="${TEST_IDS.openApiLoading}"]`)).toHaveCount(0, {
    timeout: 30_000,
  });
}

test("Developer Pipelines OpenAPI snapshot publish", async ({ page }) => {
  test.setTimeout(180_000);
  const { pageErrors, consoleErrors } = attachConsoleGuards(page);
  await loginAsAdmin(page);
  await page.goto(developerPipelinesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const opens = page.locator(`[data-testid="${TEST_IDS.open}"][data-pipe-name]`);
  await expect(opens.first()).toBeVisible({ timeout: 20_000 });
  const count = await opens.count();
  const names = [];
  for (let i = 0; i < count; i++) {
    const name = ((await opens.nth(i).getAttribute("data-pipe-name")) || "").trim();
    if (name) names.push(name);
  }
  const preferred = (process.env.PIPELINE_APP_NAME || "").trim();
  const name = openApiCandidateNames(names, preferred)[0];
  if (!name) {
    throw new Error("No pipeline catalog names after ranking");
  }
  await openPipelineDetail(page, name);

  const publish = page.locator(`[data-testid="${TEST_IDS.openApiPublish}"]`);
  await expect(publish, "publish snapshot chrome (admin)").toBeVisible({
    timeout: 15_000,
  });
  const publishWait = page
    .waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        r.url().includes(`/services/pipelines/${encodeURIComponent(name)}/openapi/publish`),
      { timeout: 45_000 },
    )
    .catch(() => null);
  await publish.click();
  const publishResp = await publishWait;
  if (publishResp) {
    expect(publishResp.ok(), `publish POST status ${publishResp.status()}`).toBe(true);
    const body = await publishResp.json().catch(() => null);
    // Production wraps root values (Jackson WRAP_ROOT_VALUE); peer of the SPA unwrap.
    const summary =
      body && typeof body === "object" && !Array.isArray(body)
        ? body.PipelineOpenApiPublishResult ?? body.pipelineOpenApiPublishResult ?? body
        : null;
    expect(summary && summary.fileName, "publish summary names a file").toMatch(
      /openapi\.(yaml|json)/,
    );
  }
  const notice = page.locator(`[data-testid="${TEST_IDS.openApiPublishNotice}"]`);
  await expect(notice).toBeVisible({ timeout: 15_000 });
  const noticeText = ((await notice.innerText()) || "").trim();
  expect(noticeText).toMatch(/openapi\.ya?ml/);
  expect(noticeText).not.toMatch(/[\\/]/);
  await expect(page.locator(`[data-testid="${TEST_IDS.openApiPublishError}"]`)).toHaveCount(0);
  await proofScreenshot(
    page.locator(`[data-testid="${TEST_IDS.openApi}"]`),
    "7496-openapi-publish.png",
  ).catch(() => null);
  assertConsoleClean(pageErrors, consoleErrors);
});
