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
 * Developer Pipelines Native IR lifecycle (#8406 / parent #1690): Admin creates
 * a blank app, edits description/requestRoot, promotes the classic app to
 * Native IR, then saves a binary resource with Content-Disposition + filename
 * and retrieves bytes (header asserted on the wire).
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-pipelines-native-ir-lifecycle.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

const BINARY_RESOURCE = "binaryFixture";
const EDITED_DESCRIPTION = "Edited by 8406 spec";
const DOWNLOAD_FILENAME = "spec-download.bin";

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

test.describe("Developer Pipelines Native IR lifecycle (#8406)", () => {
  test(
    "Admin edits metadata, promotes to Native IR, and retrieves binary with disposition",
    { tag: ["@developer", "@pipelines", "@native-ir"] },
    async ({ page }) => {
      test.setTimeout(240_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);
      const appName = `pipe8406${String(Date.now()).slice(-6)}`;

      await loginAsAdmin(page);
      await page.goto(developerPipelinesUrl(), { waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
        timeout: 20_000,
      });

      // Create a blank classic app from scratch.
      await expect(page.locator('[data-testid="developer-pipe-panel"]')).toBeVisible({
        timeout: 30_000,
      });
      await page.locator('[data-testid="developer-pipe-create-name"]').fill(appName);
      await page.locator('[data-testid="developer-pipe-create-submit"]').click();
      await expect(page.locator('[data-testid="developer-pipe-create-notice"]')).toBeVisible({
        timeout: 30_000,
      });

      // Open the new app detail.
      const open = page.locator(
        catalogOpenByExactName("developer-pipe-open", "data-pipe-name", appName),
      );
      await expect(open, `expected catalog open for ${appName}`).toBeVisible({
        timeout: 30_000,
      });
      await open.click();
      await expect(page.locator('[data-testid="developer-pipe-detail"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="developer-pipe-detail-loading"]')).toHaveCount(0, {
        timeout: 30_000,
      });

      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();

      // APP-05 metadata edit (Overview).
      await expect(page.locator('[data-testid="developer-pipe-meta-description"]')).toBeVisible({
        timeout: 15_000,
      });
      await page.locator('[data-testid="developer-pipe-meta-description"]').fill(EDITED_DESCRIPTION);
      await page
        .locator('[data-testid="developer-pipe-meta-request-root"]')
        .fill(`${appName}Root`);
      const metaWait = page.waitForResponse(
        (r) =>
          new RegExp(
            `/services/pipelines/${appName}(?:\\?|$)`,
          ).test(r.url()) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-meta-save"]').click();
      const metaResp = await metaWait;
      expect(metaResp.status(), `metadata save status ${metaResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-meta-notice"]')).toBeVisible({
        timeout: 15_000,
      });

      // Classic -> Native IR promote (Overview).
      const promoteWait = page.waitForResponse(
        (r) =>
          r.url().includes(`/services/pipelines/${appName}/ir/promote`) &&
          r.request().method() === "POST",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-ir-promote"]').click();
      const promoteResp = await promoteWait;
      expect(promoteResp.status(), `promote status ${promoteResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-ir-promote-notice"]')).toBeVisible({
        timeout: 15_000,
      });

      // Freshly created apps default to disabled and activation is async: enable now
      // and wait until the header Running meta reads Yes before any gated retrieve
      // (the 3-run #8406 QA attempt raced this sync and got 503 "is disabled").
      const enableWait = page.waitForResponse(
        (r) =>
          r.url().includes(`/services/pipelines/${appName}/enabled`) &&
          r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-enable"]').click();
      const enableResp = await enableWait;
      expect(enableResp.status(), `enable status ${enableResp.status()}`).toBe(200);
      await page.waitForFunction(
        async (name) => {
          const r = await fetch(`/Rhythmyx/services/pipelines/${encodeURIComponent(name)}`, {
            credentials: "same-origin",
            headers: { Accept: "application/json" },
          });
          if (!r.ok) return false;
          const body = await r.json();
          // Jackson WRAP_ROOT_VALUE nests the detail (peer security spec pattern).
          const detail = body.ApplicationDetail ?? body.applicationDetail ?? body;
          return detail.active === true && detail.enabled === true;
        },
        appName,
        { timeout: 60_000, polling: 2_000 },
      );

      // Binary resource with BIN-03 disposition + filename (Endpoints & I/O).
      // Resource name lives on the Runtime tab (peer binary spec pattern).
      await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
      await page.locator('[data-testid="developer-pipe-invoke-resource"]').fill(BINARY_RESOURCE);
      await page.locator('[data-testid="developer-pipe-tab-io"]').click();
      await expect(page.locator('[data-testid="developer-pipe-binary-disposition"]')).toBeVisible({
        timeout: 15_000,
      });
      await page.locator('[data-testid="developer-pipe-binary-disposition"]').selectOption("attachment");
      await page.locator('[data-testid="developer-pipe-binary-filename"]').fill(DOWNLOAD_FILENAME);
      const saveWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/binaryResource(?:\?|$)/i.test(
            r.url(),
          ) && r.request().method() === "PUT",
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-binary-save"]').click();
      const saveResp = await saveWait;
      expect(saveResp.status(), `binary save status ${saveResp.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-pipe-binary-notice"]')).toBeVisible({
        timeout: 15_000,
      });

      // Catalog-summary gate refresh race (observed live): enable flips the
      // object-store + IR enabled flags synchronously and the detail poll
      // above passes (PSServer reports the freshly created app initialized),
      // but the summary behind enforceActiveGate refreshes async — an
      // immediate GET still 503s "Pipeline application is disabled" (+82ms
      // after save in the captured trace). Poll the gated endpoint itself
      // until it opens, then exercise the UI retrieve below.
      await expect
        .poll(
          async () => {
            const r = await page.request.get(
              `${BASE_URL}/Rhythmyx/services/pipelines/${appName}/resources/${BINARY_RESOURCE}/binary`,
            );
            return r.status();
          },
          { timeout: 60_000 },
        )
        .toBe(200);

      const retrieveWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/binary(?:\?|$)/i.test(r.url()) &&
          r.request().method() === "GET" &&
          !r.url().includes("binaryResource"),
        { timeout: 45_000 },
      );
      await page.locator('[data-testid="developer-pipe-binary-retrieve"]').click();
      const retrieveResp = await retrieveWait;
      expect(retrieveResp.status(), `binary retrieve status ${retrieveResp.status()}`).toBe(200);
      const disposition = retrieveResp.headers()["content-disposition"] || "";
      expect(disposition).toMatch(/attachment/i);
      expect(disposition).toContain(DOWNLOAD_FILENAME);
      await expect(page.locator('[data-testid="developer-pipe-binary-preview"]')).toContainText(
        /PIPE-BIN-FIXTURE/,
        { timeout: 20_000 },
      );

      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
