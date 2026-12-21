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
 * PublishingShell Sites — set the FTPS delivery-server user id (#6313 / parent #4531).
 *
 * Surface filter (H2 QA / agent path):
 *   cd modules/perc-qa-automation/frontend
 *   npm run test:surface -- --path tests/publishing/sitesDeliveryServerFtpsUser.spec.js
 *
 * QA mode: perc-devctl qa-up → qa-health → TEST_CMS_URL → test:surface → qa-down.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("../helpers/auth");

const PASSWORD = "NightFtpsPw1";
const PORT = "990";
const USER = "nightftps";
const UPDATED_USER = "cmsftps";
const FOLDER = "/night-ftps";
const ORIGINAL_HOST = "ftps-old.example";
const OVERLONG_USER = "u".repeat(256);

function serverPut(url, method) {
  if (method !== "PUT") {
    return false;
  }
  try {
    return /\/publishmanagement\/servers\/[^/]+\/[^/]+$/.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

function trackJsErrors(page) {
  const jsErrors = [];
  page.on("pageerror", (err) => jsErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    if (
      text.includes("Failed to load resource") ||
      text.includes("status of 400") ||
      text.includes("status of 403") ||
      text.includes("status of 409")
    ) {
      return;
    }
    jsErrors.push(text);
  });
  return jsErrors;
}

async function openFirstSite(page) {
  await page.goto(
    `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=publish&_=${Date.now()}`,
  );
  await expect(page.getByTestId("publishing-shell")).toBeVisible({
    timeout: 30000,
  });
  await expect(page.getByTestId("publish-section-sites")).toBeVisible();
  const cards = page.locator(
    "[data-testid='publish-section-sites'] [role='listitem']",
  );
  await expect(cards.first()).toBeVisible({ timeout: 30000 });
  await cards.first().click();
  await expect(page.getByTestId("publish-site-workspace")).toBeVisible();
}

async function saveServer(page) {
  const createResponse = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      /\/publishmanagement\/servers\//.test(res.url()),
    { timeout: 30000 },
  );
  await page.getByTestId("publish-server-save").click();
  const posted = await createResponse;
  if (posted.status() !== 200 && posted.status() !== 201) {
    throw new Error(
      `create delivery server HTTP ${posted.status()} ${(await posted.text()).slice(0, 500)}`,
    );
  }
  await expect(page.getByTestId("publish-server-editor")).toBeHidden({
    timeout: 20000,
  });
}

test.describe("PublishingShell Sites FTPS delivery-server user id", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test("sets an FTPS user id only and does not write an FTP user id", async ({
    page,
  }) => {
    const jsErrors = trackJsErrors(page);
    const putBodies = [];
    page.on("request", (req) => {
      if (serverPut(req.url(), req.method())) {
        putBodies.push(req.postData() || "");
      }
    });

    await openFirstSite(page);
    const stamp = Date.now().toString().slice(-8);
    const ftpName = `Ftp${stamp}`;
    await page.getByTestId("publish-add-server").click();
    await expect(page.getByTestId("publish-server-editor")).toBeVisible();
    await page.locator("#serverName").fill(ftpName);
    await page.locator("#driver").selectOption("FTP");
    await page.locator("#drv-serverip").fill("ftp-old.example");
    await page.locator("#drv-port").fill("2121");
    await page.locator("#drv-userid").fill("nightftp");
    await page.locator("#drv-password").fill("night-ftp-pw");
    await page.locator("#drv-folder").fill("/night-ftp");
    await saveServer(page);
    await page.getByRole("button", { name: ftpName, exact: true }).click();
    const putsBeforeFtp = putBodies.length;
    await page.getByTestId("ftps-user-open").click();
    await expect(page.getByTestId("ftps-user-not-ftps")).toBeVisible();
    await expect(page.getByTestId("ftps-user-not-ftps")).toContainText(/FTPS delivery server/i);
    await expect(page.getByTestId("ftps-user-save")).toHaveCount(0);
    expect(putBodies.length).toBe(putsBeforeFtp);
    await expect(page.getByTestId("publish-site-workspace")).not.toContainText(PASSWORD);

    const ftpsName = `Ftps${stamp}`;
    await page.getByTestId("publish-add-server").click();
    await expect(page.getByTestId("publish-server-editor")).toBeVisible();
    await page.locator("#serverName").fill(ftpsName);
    await page.locator("#driver").selectOption("FTPS");
    await page.locator("#drv-serverip").fill(ORIGINAL_HOST);
    await page.locator("#drv-port").fill(PORT);
    await page.locator("#drv-userid").fill(USER);
    await page.locator("#drv-password").fill(PASSWORD);
    await page.locator("#drv-folder").fill(FOLDER);
    await saveServer(page);

    await page.getByRole("button", { name: ftpsName, exact: true }).click();
    await page.getByTestId("ftps-user-open").click();
    await expect(page.getByTestId("ftps-user-form")).toBeVisible();
    await expect(page.getByTestId("ftps-user-current")).toHaveText(USER);
    await expect(page.getByTestId("ftps-user-host")).toHaveText(ORIGINAL_HOST);
    await expect(page.getByTestId("ftps-user-port")).toHaveText(PORT);
    const folderBefore = await page.getByTestId("ftps-user-folder").innerText();
    await expect(page.getByTestId("publish-site-workspace")).not.toContainText(PASSWORD);

    await page.getByTestId("ftps-user-input").fill(UPDATED_USER);
    const putsBeforeCancel = putBodies.length;
    await page.getByTestId("ftps-user-cancel").click();
    await page.getByTestId("publishing-dirty-confirm-ok").click();
    await expect(page.getByTestId("ftps-user-form")).toHaveCount(0);
    await expect(page.getByTestId("ftps-user-current")).toHaveText(USER);
    expect(putBodies.length).toBe(putsBeforeCancel);

    await page.getByTestId("ftps-user-open").click();
    await page.getByTestId("ftps-user-input").fill("   ");
    await page.getByTestId("ftps-user-save").click();
    await expect(page.getByRole("alert")).toContainText(/FTPS user id is required/i);
    expect(putBodies.length).toBe(putsBeforeCancel);
    await expect(page.getByTestId("ftps-user-current")).toHaveText(USER);

    await page.getByTestId("ftps-user-input").fill(OVERLONG_USER);
    await page.getByTestId("ftps-user-save").click();
    await expect(page.getByRole("alert")).toContainText(/255 characters or fewer/i);
    expect(putBodies.length).toBe(putsBeforeCancel);
    await expect(page.getByTestId("ftps-user-current")).toHaveText(USER);

    await page.getByTestId("ftps-user-input").fill(UPDATED_USER);
    let releasePut = () => undefined;
    const holdPut = new Promise((resolve) => {
      releasePut = resolve;
    });
    let postedBody = "";
    await page.route(/\/publishmanagement\/servers\/[^/]+\/[^/]+(?:\?|$)/, async (route) => {
      if (route.request().method() !== "PUT") {
        return route.continue();
      }
      postedBody = route.request().postData() || "";
      await holdPut;
      return route.continue();
    });
    const putResponse = page.waitForResponse(
      (res) => serverPut(res.url(), res.request().method()) && res.ok(),
      { timeout: 30000 },
    );
    await page.getByTestId("ftps-user-save").click();
    await expect.poll(() => postedBody).toContain(UPDATED_USER);
    expect(postedBody).not.toContain(PASSWORD);
    expect(postedBody).not.toContain(USER);
    expect(postedBody).not.toContain(FOLDER);
    expect(postedBody).not.toContain(ORIGINAL_HOST);
    expect(postedBody).not.toContain("password");
    expect(postedBody).not.toContain("serverip");
    expect(postedBody).not.toContain("port");
    await expect(page.getByTestId("ftps-user-current")).toHaveText(USER);
    releasePut();
    const posted = await putResponse;
    if (posted.status() !== 200 && posted.status() !== 201) {
      throw new Error(
        `ftps user id HTTP ${posted.status()} ${(await posted.text()).slice(0, 500)}`,
      );
    }
    await expect(page.getByTestId("ftps-user-form")).toHaveCount(0, { timeout: 20000 });
    await expect(page.getByTestId("ftps-user-current")).toHaveText(UPDATED_USER, {
      timeout: 20000,
    });
    await expect(page.getByTestId("ftps-user-host")).toHaveText(ORIGINAL_HOST);
    await expect(page.getByTestId("ftps-user-port")).toHaveText(PORT);
    await expect(page.getByTestId("ftps-user-folder")).toHaveText(folderBefore);
    await expect(page.getByTestId("publish-site-workspace")).not.toContainText(PASSWORD);
    expect(jsErrors, `console/page errors: ${jsErrors.join("\n")}`).toEqual([]);
  });

  test("HTTP 400, 403, and 409 keep the previous FTPS user id", async ({ page }) => {
    const jsErrors = trackJsErrors(page);
    await openFirstSite(page);
    const stamp = Date.now().toString().slice(-8);
    const ftpsName = `FtpsE${stamp}`;
    await page.getByTestId("publish-add-server").click();
    await page.locator("#serverName").fill(ftpsName);
    await page.locator("#driver").selectOption("FTPS");
    await page.locator("#drv-serverip").fill(ORIGINAL_HOST);
    await page.locator("#drv-port").fill(PORT);
    await page.locator("#drv-userid").fill(USER);
    await page.locator("#drv-password").fill(PASSWORD);
    await page.locator("#drv-folder").fill(FOLDER);
    await saveServer(page);
    await page.getByRole("button", { name: ftpsName, exact: true }).click();
    await page.getByTestId("ftps-user-open").click();
    await expect(page.getByTestId("ftps-user-current")).toHaveText(USER);

    const cases = [
      [400, "FTPS user id is required.", /FTPS user id is required|400|Bad Request/i],
      [403, "Admin or Designer role required", /Admin or Designer|403|Forbidden/i],
      [409, "Publish server name already exists", /already exists|409|Conflict/i],
    ];
    for (const [status, message, pattern] of cases) {
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await page.route(/\/publishmanagement\/servers\/[^/]+\/[^/]+(?:\?|$)/, (route) => {
        if (route.request().method() !== "PUT") {
          return route.continue();
        }
        return route.fulfill({
          status,
          contentType: "application/json",
          body: JSON.stringify({ message }),
        });
      });
      await page.getByTestId("ftps-user-input").fill(`user${status}`);
      await page.getByTestId("ftps-user-save").click();
      await expect(page.getByRole("alert")).toContainText(pattern);
      await expect(page.getByTestId("ftps-user-form")).toBeVisible();
      await expect(page.getByTestId("ftps-user-current")).toHaveText(USER);
      await expect(page.getByTestId("ftps-user-host")).toHaveText(ORIGINAL_HOST);
      await expect(page.getByTestId("ftps-user-port")).toHaveText(PORT);
    }
    await page.getByTestId("ftps-user-cancel").click();
    await page.getByTestId("publishing-dirty-confirm-ok").click();
    await expect(page.getByTestId("ftps-user-current")).toHaveText(USER);
    await expect(page.getByTestId("publish-site-workspace")).not.toContainText(PASSWORD);
    expect(jsErrors, `console/page errors: ${jsErrors.join("\n")}`).toEqual([]);
  });
});
