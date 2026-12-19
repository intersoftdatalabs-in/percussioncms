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
 * Developer Pipelines HTTP host allow-list + notifier runtime delivery (#8550 / parent #1690
 * §5.2, §5.11, Scenario P4).
 *
 * On a default H2 cell (no `pipeline.http.allowedHosts` configured) Admin verifies:
 *  - diagnostics report loopback-only mode and evaluate candidates (erp.example blocked,
 *    loopback allowed) via both the REST endpoint and the PipelineDetailPanel controls;
 *  - a persisted notifier can be test-dispatched from the panel and returns a structured
 *    sent/failed result (127.0.0.1 has no SMTP listener, so `failed` is acceptable — the
 *    trace must be structured, never a bare error page).
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-pipelines-http-allowlist-notifier.spec.js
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
  await expect(page.locator('[data-testid="developer-pipe-table"]')).toBeVisible();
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
}

test.describe("Developer Pipelines HTTP allow-list + notifier test (#8550 / parent #1690)", () => {
  test(
    "Admin sees loopback-only diagnostics, evaluates hosts, and dispatches a notifier test",
    { tag: ["@developer", "@pipelines", "@http-allowlist"] },
    async ({ page }) => {
      test.setTimeout(240_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      const appName = `e2eAllow${Date.now()}`;
      const created = await page.request.post(`${BASE_URL}/Rhythmyx/services/pipelines`, {
        data: {
          PipelineCreateRequest: {
            name: appName,
            description: "HTTP allow-list + notifier E2E (#8550)",
            enabled: true,
          },
        },
      });
      expect(
        created.status(),
        `create application ${appName}: ${created.status()} ${await created.text()}`,
      ).toBe(200);

      try {
        // Persist a notifier pointing at loopback (no SMTP listener on the H2 cell): the test
        // dispatch must return a structured failed result, never a 500.
        const security = await page.request.put(
          `${BASE_URL}/Rhythmyx/services/pipelines/${encodeURIComponent(appName)}/security`,
          {
            data: {
              PipelineSecuritySettings: {
                acl: [],
                notifierProviderType: 1,
                notifierServer: "127.0.0.1",
                notifierFrom: "pipe@example.test",
                notifierRecipients: [
                  { name: "ops@example.test", sendEnabled: true },
                ],
              },
            },
          },
        );
        expect(
          security.status(),
          `persist notifier: ${security.status()} ${await security.text()}`,
        ).toBe(200);

        // REST diagnostics: default cell is loopback-only.
        const diag = await page.request.get(
          `${BASE_URL}/Rhythmyx/services/pipelines/http-diagnostics?target=${encodeURIComponent("https://erp.example/api")}`,
        );
        expect(diag.status(), `http-diagnostics: ${diag.status()}`).toBe(200);
        const diagBody = await diag.text();
        expect(diagBody).toMatch(/loopbackOnly"?\s*:\s*true/);
        expect(diagBody).toMatch(/evaluatedAllowed"?\s*:\s*false/);

        // REST notifier test: structured result (sent or failed), never 500.
        const notifierTest = await page.request.post(
          `${BASE_URL}/Rhythmyx/services/pipelines/${encodeURIComponent(appName)}/security/notifier-test`,
          { data: {} },
        );
        expect(
          notifierTest.status(),
          `notifier-test: ${notifierTest.status()} ${await notifierTest.text()}`,
        ).toBe(200);
        const testBody = await notifierTest.text();
        expect(testBody).toMatch(/"(sent|failed)"/);
        expect(testBody).toMatch(/ops@|recipientCount"?\s*:\s*1/);

        // Panel diagnostics + controls.
        await openPipelinesCatalog(page);
        await openPipelineDetail(page, appName);
        await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
        const allowList = page.locator('[data-testid="developer-pipe-http-allowlist"]');
        await allowList.scrollIntoViewIfNeeded();
        await expect(allowList).toBeVisible({ timeout: 30_000 });
        await expect(
          page.locator('[data-testid="developer-pipe-http-allowlist-mode"]'),
        ).toContainText(/Loopback only/i);

        await page
          .locator('[data-testid="developer-pipe-http-allowlist-target"]')
          .fill("https://erp.example/api");
        await page.locator('[data-testid="developer-pipe-http-allowlist-check"]').click();
        const result = page.locator('[data-testid="developer-pipe-http-allowlist-result"]');
        await expect(result).toBeVisible({ timeout: 20_000 });
        await expect(result).toContainText(/Blocked/);

        await page
          .locator('[data-testid="developer-pipe-http-allowlist-target"]')
          .fill("http://127.0.0.1/pipeline-http-fixture");
        await page.locator('[data-testid="developer-pipe-http-allowlist-check"]').click();
        await expect(result).toContainText(/Allowed/);

        const testButton = page.locator('[data-testid="developer-pipe-notifier-test"]');
        await testButton.scrollIntoViewIfNeeded();
        await testButton.click();
        const testResult = page.locator('[data-testid="developer-pipe-notifier-test-result"]');
        await expect(testResult).toBeVisible({ timeout: 60_000 });
        await expect(testResult).toContainText(/sent|failed/);

        assertConsoleClean(pageErrors, consoleErrors);
      } finally {
        await page.request
          .delete(`${BASE_URL}/Rhythmyx/services/pipelines/${encodeURIComponent(appName)}`)
          .catch(() => undefined);
      }
    },
  );
});
