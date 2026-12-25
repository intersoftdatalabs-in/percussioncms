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
 * Admin Configuration Catalog (read-only Server/JVM browser, #9029 Slice 1).
 *
 * Surface-filtered only — not full suite:
 *   npm run test:surface -- --path tests/admin-config-catalog.spec.js
 *   npm run test:surface -- --tag config-catalog
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface.
 *
 * @tag config-catalog
 * @tag admin
 */

const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, loginAsEditor, BASE_URL } = require("./helpers/auth");

function adminConfigurationUrl() {
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=configuration&_=${Date.now()}`;
}

/**
 * @param {import('@playwright/test').Page} page
 */
async function openConfigurationCatalog(page) {
  await page.goto(adminConfigurationUrl(), { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("perc-spa-app")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("perc-admin-shell")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("perc-configuration-section")).toBeVisible({
    timeout: 20_000,
  });
}

// Peer console-scope pattern (assembly-editor-modes.spec.js / non-page-routing.spec.js,
// #9118): collect every console error + pageerror, then assert zero *serious* errors.
// Benign HTTP-status resource-load messages (login probes such as
// /auth/sso/providers 404 and /auth/login/passkey/options 403) are filtered by
// status text only — genuine JS errors anywhere in the collected window fail.
function watchConsole(page) {
  const consoleErrors = [];
  page.on("pageerror", (err) => consoleErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  return consoleErrors;
}

function assertQuietConsole(consoleErrors) {
  const serious = consoleErrors.filter(
    (t) =>
      !/favicon|ResizeObserver|net::ERR|404 \(Not Found\)|status of 400|status of 403|status of 409/i.test(
        t,
      ),
  );
  expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
}

const SECRET_ENTRY = {
  key: "auth.mail.password",
  displayName: "Auth mail password",
  description: "SMTP password for transactional auth mail.",
  category: "Security",
  sourceFile: "server.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: true,
};

const ORIGINS_ENTRY = {
  key: "allowedOrigins",
  displayName: "Allowed CORS origins",
  category: "Security",
  sourceFile: "server.properties",
  dataType: "list",
  defaultValue: "*",
  currentValue: "*",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
};

const CONSOLE_ENTRY = {
  key: "consoleColumns",
  displayName: "Console columns",
  category: "Server",
  sourceFile: "server.properties",
  dataType: "integer",
  defaultValue: "110",
  currentValue: "110",
  secret: false,
  restartRequired: false,
  visibility: "DEVELOPER",
  modifiedFromDefault: false,
};

const PORT_ENTRY = {
  key: "bindPort",
  displayName: "Bind port",
  category: "Server",
  sourceFile: "server.properties",
  dataType: "integer",
  defaultValue: "9992",
  currentValue: "9992",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
};

test.describe("Admin Configuration Catalog @config-catalog @admin", () => {
  test("Admin can search the live catalog and inspect the restart flag", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await expect(page.getByTestId("config-search-input")).toBeVisible();
    await page.getByTestId("config-search-input").fill("bindPort");
    await page.getByTestId("config-refresh").click();

    await expect(page.getByTestId("config-row-bindPort")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-current-bindPort")).toContainText(
      "9992",
    );

    await page.getByTestId("config-inspect-bindPort").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-detail")).toContainText(
      "Restart required",
    );
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
  });

  test("secret values render masked only, even if a payload carried a raw value", async ({
    page,
  }) => {
    // Deterministic intercept: feed a raw secret on the wire — the client
    // must re-mask it (defense in depth) so it can never render.
    const rawSecret = "raw-secret-must-never-render-9029";
    await page.route("**/configcatalog**", async (route) => {
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      const url = route.request().url();
      const payload = url.includes("/configcatalog/auth.mail.password")
        ? { ...SECRET_ENTRY, currentValue: rawSecret }
        : [{ ...PORT_ENTRY }, { ...SECRET_ENTRY, currentValue: rawSecret }];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await expect(
      page.getByTestId("config-current-auth.mail.password"),
    ).toContainText("********", { timeout: 20_000 });
    await expect(page.getByTestId("perc-configuration-section")).not.toContainText(
      rawSecret,
    );

    await page.getByTestId("config-inspect-auth.mail.password").click();
    await expect(page.getByTestId("config-detail-current")).toContainText(
      "********",
      { timeout: 20_000 },
    );
    await expect(page.getByTestId("perc-configuration-section")).not.toContainText(
      rawSecret,
    );
    await expect(page.getByTestId("config-detail-secret")).toContainText(
      "Configured (masked)",
    );

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9029-config-catalog.png",
      ),
    });
  });

  test("403 from the API surfaces the forbidden message, not a table", async ({
    page,
  }) => {
    await page.route("**/configcatalog**", async (route) => {
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      return route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({
          message: "Admin or Designer role required",
        }),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await expect(page.getByTestId("config-catalog-forbidden")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-catalog-table")).toHaveCount(0);
  });

  test("Admin can save a typed live-reload edit, sees validation errors, and rolls back", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // responseCloseDelay is a live-reload integer key (catalog minimum 10) — safe to edit
    // on the QA cell and to restore via rollback at the end of the test.
    await page.getByTestId("config-search-input").fill("responseCloseDelay");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-responseCloseDelay")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-inspect-responseCloseDelay").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({
      timeout: 20_000,
    });

    const initial = await page.getByTestId("config-edit-input").inputValue();
    const edited = initial === "25" ? "30" : "25";

    await page.getByTestId("config-edit-input").fill(edited);
    await page.getByTestId("config-save-button").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-detail-current")).toContainText(edited);
    // Live-reload key: no pending-restart banner may appear for this edit.
    await expect(page.getByTestId("config-pending-restart-banner")).toHaveCount(0);

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9062-config-edit.png",
      ),
    });

    // Invalid typed value: server 400 surfaces inline; the stored value is unchanged.
    await page.getByTestId("config-edit-input").fill("not-a-number");
    await page.getByTestId("config-save-button").click();
    await expect(page.getByTestId("config-edit-error")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-edit-error")).toContainText(
      "responseCloseDelay",
    );
    await expect(page.getByTestId("config-detail-current")).toContainText(edited);

    // Rollback restores the backup taken before the successful save.
    await page.getByTestId("config-rollback-button").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-edit-input")).toHaveValue(initial, {
      timeout: 20_000,
    });
  });

  test("Admin sees the new live allowedOrigins key with an Admin visibility badge (#9067)", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await page.getByTestId("config-search-input").fill("allowedOrigins");
    await page.getByTestId("config-refresh").click();

    await expect(page.getByTestId("config-row-allowedOrigins")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-visibility-allowedOrigins")).toContainText("Admin");
    await expect(page.getByTestId("config-current-allowedOrigins")).toContainText("*");

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9067-config-visibility.png",
      ),
    });
  });

  test("visibility badges render and the visibility filter narrows rows (#9067)", async ({
    page,
  }) => {
    // Deterministic intercept: one ADMIN and one DEVELOPER entry on the wire.
    await page.route("**/configcatalog**", async (route) => {
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      const url = route.request().url();
      const payload = url.includes("/configcatalog/consoleColumns")
        ? { ...CONSOLE_ENTRY }
        : [{ ...ORIGINS_ENTRY }, { ...CONSOLE_ENTRY }];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await expect(page.getByTestId("config-row-allowedOrigins")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-visibility-allowedOrigins")).toContainText("Admin");
    await expect(page.getByTestId("config-visibility-consoleColumns")).toContainText(
      "Developer",
    );

    await page.getByTestId("config-visibility-filter").selectOption("DEVELOPER");
    await expect(page.getByTestId("config-row-allowedOrigins")).toHaveCount(0);
    await expect(page.getByTestId("config-row-consoleColumns")).toBeVisible();

    await page.getByTestId("config-visibility-filter").selectOption("ADMIN");
    await expect(page.getByTestId("config-row-consoleColumns")).toHaveCount(0);
    await expect(page.getByTestId("config-row-allowedOrigins")).toBeVisible();
  });

  test("Admin can download the redacted export honoring filters and headers (#9068)", async ({
    page,
  }) => {
    // Full collection from before login (#9118): no time-based clear. The login
    // page probes /auth/sso/providers (404 on hybrid cells) and
    // /auth/login/passkey/options (403 when no passkey is configured); those
    // benign status messages are filtered by assertQuietConsole at the end,
    // while genuine JS errors between login and surface mount now fail instead
    // of being discarded by the old time-based clear.
    const consoleErrors = watchConsole(page);

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // Raw API contract with the browser session cookies: download + no-store headers,
    // envelope shape, Security filter, and secret masking (CXF may root-wrap the body).
    const apiResponse = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/configcatalog/export?category=Security`,
    );
    expect(apiResponse.ok()).toBeTruthy();
    const apiHeaders = apiResponse.headers();
    expect(apiHeaders["content-disposition"]).toContain("attachment");
    expect(apiHeaders["content-disposition"]).toContain(
      "configuration-catalog-export.json",
    );
    expect(apiHeaders["cache-control"]).toContain("no-store");
    const apiBody = await apiResponse.json();
    const apiExport = apiBody.ConfigurationCatalogExport ?? apiBody;
    // CXF may emit the numeric-string version as a JSON number; the WebUI client coerces
    // it back to a string (asserted on the downloaded file below).
    expect(String(apiExport.schemaVersion)).toBe("1");
    expect(typeof apiExport.exportedAt).toBe("string");
    expect(Array.isArray(apiExport.entries)).toBe(true);
    expect(apiExport.entries.length).toBeGreaterThan(0);
    for (const entry of apiExport.entries) {
      expect(entry.category).toBe("Security");
      if (entry.secret) {
        expect(["********", null, undefined]).toContain(entry.currentValue);
      }
    }

    // UI path: the button downloads the same redacted envelope for the selected filter.
    await page.getByTestId("config-category-filter").selectOption("Security");
    const downloadPromise = page.waitForEvent("download", { timeout: 30_000 });
    await page.getByTestId("config-export-button").click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("configuration-catalog-export.json");
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const parsed = JSON.parse(fs.readFileSync(downloadPath, "utf8"));
    expect(parsed.schemaVersion).toBe("1");
    expect(Number.isNaN(Date.parse(parsed.exportedAt))).toBe(false);
    expect(Array.isArray(parsed.entries)).toBe(true);
    expect(parsed.entries.length).toBeGreaterThan(0);
    for (const entry of parsed.entries) {
      expect(entry.category).toBe("Security");
      if (entry.secret) {
        expect(["********", null, undefined]).toContain(entry.currentValue);
      }
    }
    await expect(page.getByTestId("config-export-success")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-export-error")).toHaveCount(0);
    await expect(page.getByTestId("config-export-button")).toBeEnabled();
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9068-config-export.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("export failure surfaces inline with no download and keeps the catalog (#9068)", async ({
    page,
  }) => {
    await page.route("**/configcatalog/export**", async (route) => {
      return route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ message: "Export exploded on the server" }),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);
    await expect(page.getByTestId("config-row-bindPort")).toBeVisible({
      timeout: 20_000,
    });

    await page.getByTestId("config-export-button").click();
    await expect(page.getByTestId("config-export-error")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-export-error")).toContainText(
      "Export exploded on the server",
    );
    await expect(page.getByTestId("config-export-success")).toHaveCount(0);
    await expect(page.getByTestId("config-export-button")).toBeEnabled();
    await expect(page.getByTestId("config-catalog-table")).toBeVisible();
  });

  test("non-Admin never mounts the configuration tab", async ({ page }) => {
    await loginAsEditor(page);
    await page.goto(adminConfigurationUrl(), { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("perc-spa-app")).toBeVisible({
      timeout: 30_000,
    });
    // RequireRole gate → navigate home; Admin shell must not mount.
    await expect(page.getByTestId("perc-configuration-section")).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect(page.getByTestId("perc-admin-shell")).toHaveCount(0);
  });
});
