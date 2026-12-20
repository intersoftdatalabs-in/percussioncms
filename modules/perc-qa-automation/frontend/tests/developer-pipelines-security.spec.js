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
 * Developer Pipelines — Application Security (ACL), Data Encryptor, Notifier and
 * runtime activation gate (#8403 / parent #1690, APP-06, APP-09, §5.11).
 *
 * Admin creates a pipeline app, saves ACL entries + encryptor policy + notifier via
 * the Runtime & Diagnostics security section, reloads to confirm round-trip, then
 * verifies fail-closed execution: plain HTTP fails 403 under the encryptor policy
 * and a disabled app fails 503.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-pipelines-security.spec.js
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
  if (await empty.isVisible()) {
    throw new Error("Developer pipelines catalog empty on H2 (expected applications)");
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
  await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
  await expect(page.locator('[data-testid="developer-pipe-security"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="developer-pipe-security-loading"]')).toHaveCount(0, {
    timeout: 30_000,
  });
  const secError = page.locator('[data-testid="developer-pipe-security-error"]');
  if (await secError.isVisible()) {
    throw new Error(`Pipeline security load error: ${(await secError.innerText()).trim()}`);
  }
}

test.describe("Developer Pipelines application security (#8403 / parent #1690)", () => {
  test(
    "Admin saves ACL/encryptor/notifier, reloads, and gated execution fails closed",
    { tag: ["@developer", "@pipelines", "@security"] },
    async ({ page }) => {
      test.setTimeout(180_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      const appName = `e2ePipeSec${Date.now()}`;
      const base = `${BASE_URL}/Rhythmyx/services/pipelines`;
      const created = await page.request.post(base, {
        data: {
          PipelineCreateRequest: {
            name: appName,
            description: "Security E2E (#8403)",
            enabled: true,
          },
        },
      });
      expect(
        created.status(),
        `create application ${appName}: ${created.status()} ${await created.text()}`,
      ).toBe(200);
      try {
        const resourceResp = await page.request.post(
          `${base}/${encodeURIComponent(appName)}/resources`,
          {
            data: {
              PipelineResourceRequest: {
                name: "items",
                kind: "QUERY",
                description: "security e2e query",
              },
            },
          },
        );
        expect(
          resourceResp.status(),
          `create resource ${resourceResp.status()} ${await resourceResp.text()}`,
        ).toBe(200);

        await expect
          .poll(
            async () => {
              const r = await page.request.get(
                `${base}/${encodeURIComponent(appName)}`,
              );
              if (!r.ok()) return null;
              const body = await r.json();
              const detail = body.ApplicationDetail ?? body;
              return detail.active === true && detail.enabled === true;
            },
            { timeout: 30_000 },
          )
          .toBe(true);

        await openPipelinesCatalog(page);
        await openPipelineDetail(page, appName);
        const saveButton = page.locator('[data-testid="developer-pipe-security-save"]');
        await expect(saveButton).toBeDisabled();
        await expect(saveButton).toHaveCSS("cursor", "not-allowed");
        await page.locator('[data-testid="developer-pipe-lock-edit"]').click();
        await expect(saveButton).toBeEnabled();
        await expect(saveButton).toHaveCSS("cursor", "pointer");

        await page.locator('[data-testid="developer-pipe-security-acl-add"]').click();
        const aclRows = page.locator('[data-testid^="developer-pipe-security-acl-row-"]');
        const rowIndex = (await aclRows.count()) - 1;
        await page
          .locator(`[data-testid="developer-pipe-security-acl-type-${rowIndex}"]`)
          .selectOption("ROLE");
        await page
          .locator(`[data-testid="developer-pipe-security-acl-name-${rowIndex}"]`)
          .fill("Admin");
        for (const key of [
          "query",
          "create",
          "update",
          "delete",
          "design-read",
          "design-update",
          "design-delete",
          "modify-acl",
        ]) {
          const cb = page.locator(
            `[data-testid="developer-pipe-security-acl-${key}-${rowIndex}"]`,
          );
          if (!(await cb.isChecked())) {
            await cb.check();
          }
        }
        await page
          .locator('[data-testid="developer-pipe-security-acl-merge"]')
          .selectOption("mergeMaximumAccess");
        await page
          .locator('[data-testid="developer-pipe-security-encryptor-required"]')
          .check();
        await page
          .locator('[data-testid="developer-pipe-security-encryptor-key-strength"]')
          .fill("128");
        await page
          .locator('[data-testid="developer-pipe-security-notifier-server"]')
          .fill("smtp.example.test");
        await page
          .locator('[data-testid="developer-pipe-security-notifier-from"]')
          .fill("pipe@example.test");
        await page.locator('[data-testid="developer-pipe-security-recipient-add"]').click();
        await page
          .locator('[data-testid="developer-pipe-security-recipient-name-0"]')
          .fill("ops@example.test");

        const saveWait = page.waitForResponse(
          (r) =>
            /\/services\/pipelines\/[^/?#]+\/security(?:\?|$)/i.test(r.url()) &&
            r.request().method() === "PUT",
          { timeout: 45_000 },
        );
        await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
        await page.locator('[data-testid="developer-pipe-security-save"]').click();
        const saveResp = await saveWait;
        expect(saveResp.status(), `security save ${saveResp.status()} ${await saveResp.text()}`).toBe(
          200,
        );
        await expect(page.locator('[data-testid="developer-pipe-security-notice"]')).toBeVisible({
          timeout: 15_000,
        });

        // Reopen the detail and verify persisted round-trip.
        await page.locator('[data-testid="developer-pipe-back"]').click();
        await openPipelineDetail(page, appName);
        await expect(
          page.locator(`[data-testid="developer-pipe-security-acl-name-${rowIndex}"]`),
        ).toHaveValue("Admin");
        await expect(
          page.locator('[data-testid="developer-pipe-security-encryptor-required"]'),
        ).toBeChecked();
        await expect(
          page.locator('[data-testid="developer-pipe-security-encryptor-key-strength"]'),
        ).toHaveValue("128");
        await expect(
          page.locator('[data-testid="developer-pipe-security-notifier-server"]'),
        ).toHaveValue("smtp.example.test");
        await expect(
          page.locator('[data-testid="developer-pipe-security-notifier-from"]'),
        ).toHaveValue("pipe@example.test");
        await expect(
          page.locator('[data-testid="developer-pipe-security-recipient-name-0"]'),
        ).toHaveValue("ops@example.test");

        await page.locator('[data-testid="developer-pipe-invoke-resource"]').fill("items");
        await page
          .locator('[data-testid="developer-pipe-invoke-body"]')
          .fill('{"params":{"TYPE":"workflow"}}');

        // Encryptor policy: plain HTTP execute fails closed with 403.
        const exec403Wait = page.waitForResponse(
          (r) =>
            /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/execute(?:\?|$)/i.test(
              r.url(),
            ) && r.request().method() === "POST",
          { timeout: 45_000 },
        );
        await page.locator('[data-testid="developer-pipe-invoke-run"]').click();
        const exec403Resp = await exec403Wait;
        expect(exec403Resp.status(), "encryptor policy must reject plain HTTP with 403").toBe(403);
        await expect(page.locator('[data-testid="developer-pipe-invoke-error"]')).toContainText(
          /secure transport|permission/i,
          { timeout: 15_000 },
        );

        // Disabled application: execute fails closed with 503.
        const disableResp = await page.request.put(
          `${base}/${encodeURIComponent(appName)}/enabled`,
          { data: { PipelineEnabledState: { enabled: false } } },
        );
        expect(disableResp.status(), `disable ${disableResp.status()}`).toBe(200);
        const exec503Wait = page.waitForResponse(
          (r) =>
            /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/execute(?:\?|$)/i.test(
              r.url(),
            ) && r.request().method() === "POST",
          { timeout: 45_000 },
        );
        await page.locator('[data-testid="developer-pipe-invoke-run"]').click();
        const exec503Resp = await exec503Wait;
        expect(exec503Resp.status(), "disabled application must fail closed with 503").toBe(503);
        await expect(page.locator('[data-testid="developer-pipe-invoke-error"]')).toContainText(
          /disabled|stopped|not active/i,
          { timeout: 15_000 },
        );

        await page.screenshot({
          path: "test-results/live-proof-8403-pipelines-security.png",
          fullPage: true,
        });

        assertConsoleClean(pageErrors, consoleErrors);
      } finally {
        await page.request
          .delete(`${base}/${encodeURIComponent(appName)}`)
          .catch(() => undefined);
      }
    },
  );
});
