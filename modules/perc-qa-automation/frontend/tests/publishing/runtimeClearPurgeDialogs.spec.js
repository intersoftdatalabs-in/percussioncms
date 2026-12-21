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
 * PublishingShell Runtime — clear-site and purge-log confirms are in-app
 * dialogs, never native browser dialogs (#8766, parent #4530).
 *
 * Surface filter (H2 QA / agent path):
 *   cd modules/perc-qa-automation/frontend
 *   npm run test:surface -- --path tests/publishing/runtimeClearPurgeDialogs.spec.js
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("../helpers/auth");

const DIALOG = "publish-runtime-confirm";

async function openRuntime(page) {
  await page.goto(
    `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=publish&section=runtime`,
  );
  await expect(page.getByTestId("publish-section-runtime")).toBeVisible({
    timeout: 30000,
  });
  await expect(page.getByTestId("runtime-start-10")).toBeVisible({
    timeout: 20000,
  });
}

async function installRuntimeRoutes(page, counters) {
  await page.route("**/services/sitemanage/site/**", async (route) => {
    if (route.request().method() !== "GET") {
      return route.continue();
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        SiteSummary: [{ siteId: "1", name: "SiteA" }],
      }),
    });
  });
  await page.route(
    "**/services/sitemanage/publishingdesign/runtime/editions?**",
    async (route) => {
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { editionId: "10", name: "H2Full", runningJobId: 0, pubServerId: "7" },
        ]),
      });
    },
  );
  await page.route("**/services/publishmanagement/servers/**", async (route) => {
    if (route.request().method() !== "GET") {
      return route.continue();
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([{ serverId: "7", serverName: "LocalFS" }]),
    });
  });
  await page.route(
    "**/services/sitemanage/publishingdesign/runtime/sites/*/clearItems",
    async (route) => {
      counters.clears += 1;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ status: "site cleared" }),
      });
    },
  );
  await page.route(
    "**/services/sitemanage/publishingdesign/runtime/logs/purge?**",
    async (route) => {
      counters.purges += 1;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ status: "log purged" }),
      });
    },
  );
}

test.describe("PublishingShell Runtime native-dialog replacement (#8766)", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test("clear-site Cancel via in-app dialog posts nothing; OK posts once", async ({
    page,
  }) => {
    const jsErrors = [];
    const nativeDialogs = [];
    page.on("pageerror", (err) => jsErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        jsErrors.push(msg.text());
      }
    });
    page.on("dialog", (dialog) => {
      nativeDialogs.push(dialog.message());
      void dialog.dismiss();
    });
    const counters = { clears: 0, purges: 0 };
    await installRuntimeRoutes(page, counters);
    await openRuntime(page);

    const clearButton = page.getByRole("button", { name: /Clear site record/i });
    await expect(clearButton).toBeEnabled();
    await clearButton.click();
    await expect(page.getByTestId(DIALOG)).toBeVisible();
    await expect(page.getByTestId(`${DIALOG}-body`)).toContainText(
      /Clear published site record/i,
    );
    await page.getByTestId(`${DIALOG}-cancel`).click();
    await expect(page.getByTestId(DIALOG)).toHaveCount(0);
    expect(counters.clears).toBe(0);

    await clearButton.click();
    await page.getByTestId(`${DIALOG}-ok`).click();
    await expect(page.getByTestId("runtime-job-status")).toContainText(
      /site cleared/i,
    );
    expect(counters.clears).toBe(1);
    expect(nativeDialogs).toEqual([]);
    expect(jsErrors, `console/page errors: ${jsErrors.join("\n")}`).toEqual([]);
  });

  test("purge-log Escape via in-app dialog posts nothing; OK posts once", async ({
    page,
  }) => {
    const jsErrors = [];
    const nativeDialogs = [];
    page.on("pageerror", (err) => jsErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        jsErrors.push(msg.text());
      }
    });
    page.on("dialog", (dialog) => {
      nativeDialogs.push(dialog.message());
      void dialog.dismiss();
    });
    const counters = { clears: 0, purges: 0 };
    await installRuntimeRoutes(page, counters);
    await openRuntime(page);

    await page.locator("#purge-job").fill("9");
    const purgeButton = page.getByRole("button", { name: /^Purge log$/i });
    await purgeButton.click();
    await expect(page.getByTestId(`${DIALOG}-body`)).toContainText(
      /Purge log for job 9\?/i,
    );
    await page.keyboard.press("Escape");
    await expect(page.getByTestId(DIALOG)).toHaveCount(0);
    expect(counters.purges).toBe(0);

    await purgeButton.click();
    await page.getByTestId(`${DIALOG}-ok`).click();
    await expect(page.getByTestId("runtime-job-status")).toContainText(
      /log purged/i,
    );
    expect(counters.purges).toBe(1);
    expect(nativeDialogs).toEqual([]);
    expect(jsErrors, `console/page errors: ${jsErrors.join("\n")}`).toEqual([]);
  });
});
