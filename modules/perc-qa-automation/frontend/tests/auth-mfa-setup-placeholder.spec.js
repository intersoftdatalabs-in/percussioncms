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
 * Mandatory MFA setup page placeholder catalog check (#9203).
 *
 * The auth servlet normally issues the enrollment transaction from a login
 * challenge; this spec serves a minimal /auth/setup shell with the same
 * bootstrap contract so the real React bundle renders MfaSetupPage against
 * the live CMS TMX catalog.
 *
 * @tag auth
 * @tag mfa
 */

const { test, expect } = require("@playwright/test");
const { BASE_URL } = require("./helpers/auth");
const { proofScreenshot } = require("./helpers/proof-shot");

test.describe("MFA setup page placeholder catalog @auth @mfa", () => {
  test("renders the localized numeric code placeholder (#9203)", async ({
    page,
  }) => {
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

    const mfaStateJson = JSON.stringify({
      hasValidTx: true,
      txType: "ENROLL_ONLY",
      totpAvailable: true,
      passkeyAvailable: false,
      recoveryCodeAvailable: false,
    });
    const bootstrap = {
      view: "mfa-setup",
      token: "",
      authCsrfToken: "test-csrf",
      mfaStateJson,
      csrfTokenName: "OWASP_CSRFTOKEN",
      csrfTokenValue: "test-csrf",
      contextPath: "",
      locale: "en-us",
      textDir: "ltr",
    };

    await page.route("**/auth/setup", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "text/html; charset=utf-8",
        body: `<!DOCTYPE html>
<html lang="en-us" dir="ltr">
<head>
  <meta charset="UTF-8" />
  <script src="/Rhythmyx/tmx/tmx.jsp?mode=js&prefix=perc.ui.&sys_lang=en-us"></script>
  <link rel="stylesheet" href="/Rhythmyx/cm/modern/assets/perc-modern-ui.css" />
  <script type="application/json" id="perc-auth-bootstrap">${JSON.stringify(bootstrap)}</script>
  <script type="module" src="/Rhythmyx/cm/modern/assets/perc-modern-ui.js"></script>
</head>
<body>
  <div id="perc-auth-root"></div>
</body>
</html>`,
      });
    });

    await page.route("**/auth/setup/totp/start", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          totpId: "totp-setup-placeholder",
          otpauthUri:
            "otpauth://totp/PercussionCMS:admin?secret=BASE32TEST",
          manualEntryKey: "JBSWY3DPEHPK3PXP",
          issuer: "Percussion CMS",
        }),
      });
    });

    await page.goto(`${BASE_URL}/Rhythmyx/auth/setup`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByTestId("perc-auth-mfa-qr")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("perc-auth-mfa-setup-code")).toHaveAttribute(
      "placeholder",
      "000000",
    );
    const catalogKeys = [
      "perc.ui.admin.authreadiness@admin@example.com",
      "perc.ui.architecture.modern@https://example.com",
      "perc.ui.auth.modern@000000",
      "perc.ui.profile.modern@000000",
      "perc.ui.dashboard.modern@https://…",
    ];
    const catalogPresence = await page.evaluate((keys) => {
      const map = window.__tmxMessageMap || {};
      return keys.map((key) => Object.prototype.hasOwnProperty.call(map, key));
    }, catalogKeys);
    expect(catalogPresence).toEqual(catalogKeys.map(() => true));
    await page.getByTestId("perc-auth-mfa-setup-code").scrollIntoViewIfNeeded();
    await proofScreenshot(page, "issue-9203-mfa-setup-placeholder.png");
    expect(pageErrors, `page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    expect(consoleErrors, `console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
  });
});
