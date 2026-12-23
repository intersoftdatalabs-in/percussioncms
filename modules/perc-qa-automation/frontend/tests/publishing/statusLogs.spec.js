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
 * PublishingShell Logs (#8900, parent #4530).
 *
 * Expands the former button-visibility smoke into table-structure,
 * client-side filter/empty-state, and safe purge cancel/confirm
 * assertions. Log + purge REST calls are route-mocked (peer pattern:
 * logsDayWindow.spec.js) so the spec is deterministic on an H2 cell
 * with no seeded publish history, and the purge POST count proves
 * Cancel posts nothing while Confirm posts exactly the selection.
 *
 * Surface filter (H2 QA / agent path):
 *   cd modules/perc-qa-automation/frontend
 *   npm run test:surface -- --path tests/publishing/statusLogs.spec.js
 *
 * QA mode: perc-devctl qa-up → qa-health → TEST_CMS_URL → test:surface.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("../helpers/auth");
const {
  publishingLogsUrl,
  isPubstatusLogsUrl,
  isKnownPublishConsoleNoise,
} = require("../helpers/publishing-logs-filter");
const { proofScreenshot } = require("../helpers/proof-shot");

const ROWS = [
  {
    jobId: 89001,
    siteName: "SiteAlpha8900",
    serverName: "prod",
    status: "Completed",
  },
  {
    jobId: 89002,
    siteName: "SiteBeta8900",
    serverName: "stage",
    status: "Failed",
    errorMessage: "boom-8900-delivery-failed",
  },
];

function trackJsErrors(page) {
  const jsErrors = [];
  page.on("pageerror", (err) => jsErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    if (!isKnownPublishConsoleNoise(text)) {
      jsErrors.push(text);
    }
  });
  return jsErrors;
}

/**
 * Mock the logs POST (mutable row set: empties after a confirmed purge)
 * and the purge POST (records every body for count/shape assertions).
 */
async function installLogRoutes(page, state) {
  await page.route("**/sitemanage/pubstatus/logs**", async (route) => {
    if (
      isPubstatusLogsUrl(route.request().url()) &&
      route.request().method() === "POST"
    ) {
      state.logRequests.push(route.request().postDataJSON());
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(state.purged ? [] : ROWS),
      });
      return;
    }
    await route.continue();
  });
  await page.route("**/sitemanage/pubstatus/purge**", async (route) => {
    if (route.request().method() === "POST") {
      state.purgeRequests.push(route.request().postDataJSON());
      state.purged = true;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ status: "purged" }),
      });
      return;
    }
    await route.continue();
  });
}

async function openLogs(page) {
  await page.goto(publishingLogsUrl(BASE_URL), {
    waitUntil: "domcontentloaded",
  });
  await expect(page.getByTestId("publish-section-logs")).toBeVisible({
    timeout: 30000,
  });
  await expect(page.getByTestId("publish-logs-filters")).toBeVisible();
  await expect(page.getByTestId("logs-filter-apply")).toBeVisible();
}

test.describe("PublishingShell Logs table, filters, and purge (#8900)", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test("asserts table structure and filters rows to empty and back", async ({
    page,
  }) => {
    const jsErrors = trackJsErrors(page);
    const state = { logRequests: [], purgeRequests: [], purged: false };
    await installLogRoutes(page, state);
    await openLogs(page);

    // Table structure: real catalog table with the Logs columns.
    const table = page.getByTestId("publish-logs-table");
    await expect(table).toBeVisible({ timeout: 20000 });
    for (const header of [/Sites & Servers/i, /^Server$/i, /Status/i, /Reason/i]) {
      await expect(
        table.getByRole("columnheader", { name: header }),
      ).toBeVisible();
    }
    await expect(page.getByTestId("publish-log-row-89001")).toBeVisible();
    await expect(page.getByTestId("publish-log-row-89002")).toBeVisible();
    await expect(page.getByTestId("publish-log-error-89002")).toContainText(
      "boom-8900-delivery-failed",
    );

    // Search narrows to the matching site only.
    await page.getByTestId("logs-filter-query").fill("SiteBeta8900");
    await expect(page.getByTestId("publish-log-row-89002")).toBeVisible();
    await expect(page.getByTestId("publish-log-row-89001")).toBeHidden();

    // Status facet keeps only failures.
    await page.getByTestId("logs-filter-query").fill("");
    await page.getByTestId("logs-filter-status").selectOption("failed");
    await expect(page.getByTestId("publish-log-row-89002")).toBeVisible();
    await expect(page.getByTestId("publish-log-row-89001")).toBeHidden();
    await page.getByTestId("logs-filter-status").selectOption("all");
    await expect(page.getByTestId("publish-log-row-89001")).toBeVisible();

    // No match: explicit empty state replaces the table.
    await page.getByTestId("logs-filter-query").fill("zzzz-no-log-match-8900");
    await expect(page.getByTestId("publish-logs-empty")).toBeVisible();
    await expect(page.getByTestId("publish-logs-table")).toHaveCount(0);

    // Clearing the search restores both rows without a server round trip.
    await page.getByTestId("logs-filter-query").fill("");
    await expect(page.getByTestId("publish-log-row-89001")).toBeVisible();
    await expect(page.getByTestId("publish-log-row-89002")).toBeVisible();

    expect(state.purgeRequests).toEqual([]);
    expect(jsErrors, `console/page errors: ${jsErrors.join("\n")}`).toEqual([]);
  });

  test("purge is disabled until selection, Cancel posts nothing, Confirm posts the selection once", async ({
    page,
  }) => {
    const jsErrors = trackJsErrors(page);
    const state = { logRequests: [], purgeRequests: [], purged: false };
    await installLogRoutes(page, state);
    await openLogs(page);

    await expect(page.getByTestId("publish-log-row-89002")).toBeVisible({
      timeout: 20000,
    });
    const purgeButton = page.getByTestId("publish-logs-purge");
    await expect(purgeButton).toBeVisible();
    await expect(purgeButton).toBeDisabled();

    // Select the failed row (checkbox is labelled per job id) → purge arms.
    await page.getByTestId("publish-log-row-89002").locator("input[type='checkbox']").check();
    await expect(purgeButton).toBeEnabled();

    // Cancel: dialog closes, no purge POST, selection and row survive.
    // Prompt + button labels are TMX-resolved (#8921); en cell text pins
    // the English catalog copy behind the publish-logs-purge testids.
    await purgeButton.click();
    await expect(page.getByRole("dialog")).toContainText(/Confirm purge of 1/i);
    await expect(page.getByTestId("publish-logs-purge-confirm")).toHaveText(
      "Confirm",
    );
    await expect(page.getByTestId("publish-logs-purge-cancel")).toHaveText(
      "Cancel",
    );
    // Live-proof capture of the purge dialog surface (#8921).
    await proofScreenshot(
      page.getByRole("dialog"),
      "issue-8921-logs-purge.png",
    );
    await page.getByTestId("publish-logs-purge-cancel").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(state.purgeRequests, "cancel must not post a purge").toEqual([]);
    await expect(page.getByTestId("publish-log-row-89002")).toBeVisible();
    await expect(purgeButton).toBeEnabled();

    // Confirm: exactly one purge POST carrying the selected job, then the
    // reload shows the empty state instead of the table.
    await purgeButton.click();
    await page.getByTestId("publish-logs-purge-confirm").click();
    await expect(page.getByTestId("publish-logs-empty")).toBeVisible({
      timeout: 20000,
    });
    expect(state.purgeRequests).toHaveLength(1);
    expect(JSON.stringify(state.purgeRequests[0])).toContain("89002");

    // Reload stability: empty state + filters remain, no stale rows.
    await page.reload();
    await expect(page.getByTestId("publish-section-logs")).toBeVisible({
      timeout: 30000,
    });
    await expect(page.getByTestId("publish-logs-empty")).toBeVisible({
      timeout: 20000,
    });
    await expect(page.getByTestId("publish-logs-table")).toHaveCount(0);

    expect(jsErrors, `console/page errors: ${jsErrors.join("\n")}`).toEqual([]);
  });
});
