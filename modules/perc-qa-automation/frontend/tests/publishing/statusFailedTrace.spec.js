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
 * Playwright surface: #8310 — failed/cancelled publish jobs leave a visible
 * Status/Logs trace (status, reason, retry, Logs deep link) and a busy edition
 * shows readable words instead of raw JSON.
 *
 * Tags: @publishing-failed-trace @publish @smoke
 *
 * Run (QA mode after perc-devctl qa-up):
 * npm run test:surface -- --path tests/publishing/statusFailedTrace.spec.js
 * from modules/perc-qa-automation/frontend
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("../helpers/auth");
const {
  publishingProductUrl,
  isCurrentStatusUrl,
  isKnownPublishConsoleNoise,
} = require("../helpers/publishing-cancel-job");
const {
  isPubstatusLogsUrl,
  isPubstatusDetailsUrl,
} = require("../helpers/publishing-deep-links");
const { publishingLogsUrl } = require("../helpers/publishing-logs-filter");

const TAGS = ["@publishing-failed-trace", "@publish", "@smoke"];

const FAILED_JOB = {
  jobId: 8310,
  siteId: 42,
  siteName: "FastForward",
  editionName: "Full",
  pubServerName: "Local Server",
  publishKind: "full",
  status: "Failed",
  errorMessage: "HQL UnknownPathException: owner_id",
  completedItems: 0,
  totalItems: 0,
};

function collectConsoleErrors(page) {
  const consoleErrors = [];
  page.on("pageerror", (err) => {
    consoleErrors.push(String(err));
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (!isKnownPublishConsoleNoise(text)) {
        consoleErrors.push(text);
      }
    }
  });
  return consoleErrors;
}

test.describe("PublishingShell failed publish trace (#8310)", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test(`status shows reason and deep-links to Logs ${TAGS.join(" ")}`, async ({
    page,
  }) => {
    const consoleErrors = collectConsoleErrors(page);
    const logRequests = [];

    await page.route("**/sitemanage/pubstatus/**", async (route) => {
      const url = route.request().url();
      const method = route.request().method();
      if (isCurrentStatusUrl(url) && method === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([FAILED_JOB]),
        });
        return;
      }
      if (isPubstatusLogsUrl(url) && method === "POST") {
        logRequests.push(route.request().postDataJSON());
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([FAILED_JOB]),
        });
        return;
      }
      if (isPubstatusDetailsUrl(url) && method === "POST") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ SitePublishItem: [] }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto(publishingProductUrl(BASE_URL), {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByTestId("publishing-shell")).toBeVisible({
      timeout: 30000,
    });
    await expect(page.getByTestId("publish-status-job-8310")).toBeVisible({
      timeout: 15000,
    });
    await expect(page.getByTestId("publish-status-error-8310")).toContainText(
      "HQL UnknownPathException",
    );
    await expect(page.getByTestId("publish-retry-job-8310")).toBeVisible();
    await expect(page.getByTestId("publish-stop-job-8310")).toHaveCount(0);
    await page.screenshot({
      path: "test-results/live-proof-8310-status-failed-trace.png",
    });

    await page.getByTestId("publish-status-job-8310").click();
    await expect(page.getByTestId("publish-status-detail-status")).toHaveText(
      "Failed",
    );
    await expect(page.getByTestId("publish-status-detail-error")).toHaveText(
      "HQL UnknownPathException: owner_id",
    );
    await page.getByTestId("publish-status-open-logs").click();

    await expect(page.getByTestId("publish-section-logs")).toBeVisible({
      timeout: 15000,
    });
    await expect(page.getByTestId("publish-log-row-8310")).toBeVisible({
      timeout: 15000,
    });
    await expect(page.getByTestId("publish-log-error-8310")).toContainText(
      "HQL UnknownPathException",
    );
    await expect(page.getByTestId("publish-log-details")).toBeVisible({
      timeout: 15000,
    });
    expect(logRequests.length).toBeGreaterThan(0);
    expect(consoleErrors).toEqual([]);
  });

  test(`logs auto-load on entry and show failure reason ${TAGS.join(" ")}`, async ({
    page,
  }) => {
    const consoleErrors = collectConsoleErrors(page);

    await page.route("**/sitemanage/pubstatus/**", async (route) => {
      const url = route.request().url();
      if (isPubstatusLogsUrl(url) && route.request().method() === "POST") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([FAILED_JOB]),
        });
        return;
      }
      await route.continue();
    });

    await page.goto(publishingLogsUrl(BASE_URL), {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByTestId("publishing-shell")).toBeVisible({
      timeout: 30000,
    });
    await expect(page.getByTestId("publish-log-row-8310")).toBeVisible({
      timeout: 15000,
    });
    await expect(page.getByTestId("publish-log-error-8310")).toContainText(
      "HQL UnknownPathException",
    );
    await expect(page.getByTestId("publish-logs-empty")).toHaveCount(0);
    await page.screenshot({
      path: "test-results/live-proof-8310-logs-failed-reason.png",
    });
    expect(consoleErrors).toEqual([]);
  });

  test(`busy edition says so in words, not raw JSON ${TAGS.join(" ")}`, async ({
    page,
  }) => {
    const consoleErrors = collectConsoleErrors(page);

    await page.route("**/services/sitemanage/site/**", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            SiteSummary: [
              { name: "MySite", id: "42", siteId: "42" },
            ],
          }),
        });
        return;
      }
      await route.continue();
    });
    await page.route("**/services/publishmanagement/servers/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith("/isEC2Instance")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: "false",
        });
        return;
      }
      if (url.pathname.endsWith("/availableRegions")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: "[]",
        });
        return;
      }
      if (url.pathname.endsWith("/42") && route.request().method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              serverId: 7,
              serverName: "FTP-Prod",
              name: "FTP-Prod",
              siteId: 42,
              serverType: "PRODUCTION",
            },
          ]),
        });
        return;
      }
      await route.continue();
    });
    await page.route("**/services/sitemanage/publish/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith("/MySite/FTP-Prod")) {
        await route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({
            Errors: {
              globalError: {
                code: "java.lang.IllegalStateException",
                defaultMessage:
                  "Cannot start edition that is currently running: 99",
              },
            },
          }),
        });
        return;
      }
      await route.continue();
    });
    await page.route("**/sitemanage/pubstatus/**", async (route) => {
      const url = route.request().url();
      if (isPubstatusLogsUrl(url) && route.request().method() === "POST") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([]),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    });

    await page.goto(
      `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=publish&section=sites&siteId=42`,
      { waitUntil: "domcontentloaded" },
    );
    await expect(page.getByTestId("publishing-shell")).toBeVisible({
      timeout: 30000,
    });
    await expect(page.getByTestId("publish-site-workspace")).toBeVisible({
      timeout: 15000,
    });
    await page.getByRole("button", { name: /Full$/ }).click();
    const message = page.getByTestId("publish-action-message");
    await expect(message).toBeVisible({ timeout: 15000 });
    await expect(message).toContainText(
      "A publish job for this site is already running.",
    );
    await expect(message).not.toContainText("Cannot start edition");
    await expect(message).not.toContainText("{");
    await page.screenshot({
      path: "test-results/live-proof-8310-edition-busy-words.png",
    });
    expect(consoleErrors).toEqual([]);
  });
});
