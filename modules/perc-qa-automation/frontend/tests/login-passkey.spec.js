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
 * Passkey sign-in on the product LoginPage (#8984, parent #8977 Track B):
 * - "Sign in with a passkey" discoverable (empty username) and username-first.
 * - Conditional mediation / autofill attribute when the browser supports it.
 * - Cancelled prompt and server-rejected assertion show fixed, non-leaking,
 *   accessible errors while password/SSO sign-in stays usable.
 *
 * Uses Chromium CDP Virtual Authenticator for the live sign-in flow (passkeys
 * require the localhost origin, see helpers/webauthn-origin.js).
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/login-passkey.spec.js
 *   npm run test:surface -- --tag passkey-login
 *
 * @tag auth
 * @tag login
 * @tag passkey-login
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { toWebAuthnBaseUrl } = require("./helpers/webauthn-origin");
const { proofScreenshot } = require("./helpers/proof-shot");

const WEBAUTHN_BASE_URL = toWebAuthnBaseUrl(BASE_URL);

function profileUrl() {
  return `${WEBAUTHN_BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=profile&_=${Date.now()}`;
}

function loginUrl() {
  return `${WEBAUTHN_BASE_URL}/Rhythmyx/login`;
}

async function carrySessionToWebAuthnOrigin(page) {
  if (WEBAUTHN_BASE_URL === BASE_URL) {
    return;
  }
  let baseHost = "";
  try {
    baseHost = new URL(BASE_URL).hostname;
  } catch {
    return;
  }
  const cookies = await page.context().cookies();
  const carried = cookies
    .filter(
      (cookie) =>
        String(cookie.domain || "").replace(/^\./, "") === baseHost,
    )
    .map((cookie) => ({ ...cookie, domain: "localhost" }));
  if (carried.length > 0) {
    await page.context().addCookies(carried);
  }
}

async function openPasskeysSection(page) {
  await page.goto(profileUrl(), { waitUntil: "domcontentloaded" });
  const securityNav = page.getByTestId("perc-profile-nav-security");
  if (await securityNav.isVisible().catch(() => false)) {
    await securityNav.click();
  }
  const passkeysSection = page.getByTestId("perc-profile-passkeys");
  await expect(passkeysSection).toBeVisible({ timeout: 30_000 });
  return passkeysSection;
}

async function registerPasskey(page, label) {
  await openPasskeysSection(page);
  await page.getByTestId("perc-profile-passkey-label-input").fill(label);
  await page.getByTestId("perc-profile-passkey-add").click();
  const stepUpBtn = page.getByTestId("perc-profile-passkeys-stepup-passkey");
  const addedRow = page
    .locator('[data-testid^="perc-profile-passkey-item-"]')
    .filter({ hasText: label });
  await expect(addedRow.or(stepUpBtn)).toBeVisible({ timeout: 15_000 });
  if (await stepUpBtn.isVisible().catch(() => false)) {
    await stepUpBtn.click();
  }
  await expect(addedRow).toBeVisible({ timeout: 20_000 });
  return addedRow;
}

async function deletePasskey(page, label) {
  await openPasskeysSection(page);
  const row = page
    .locator('[data-testid^="perc-profile-passkey-item-"]')
    .filter({ hasText: label });
  await expect(row).toBeVisible({ timeout: 20_000 });
  await row.locator('[data-testid^="perc-profile-passkey-delete-"]').click();
  // #8983 added an inline delete confirmation before the step-up prompt;
  // confirm it so the delete request actually reaches the server.
  const confirmBtn = row.locator(
    '[data-testid^="perc-profile-passkey-delete-confirm-"]',
  );
  await expect(confirmBtn).toBeVisible({ timeout: 10_000 });
  await confirmBtn.click();
  const stepUpBtn = page.getByTestId("perc-profile-passkeys-stepup-passkey");
  const stepUpVisible = await stepUpBtn
    .waitFor({ state: "visible", timeout: 5_000 })
    .then(
      () => true,
      () => false,
    );
  if (stepUpVisible) {
    await stepUpBtn.click();
  }
  await expect(row).toHaveCount(0, { timeout: 20_000 });
}

test.describe("LoginPage passkey sign-in (#8984) @auth @login @passkey-login", () => {
  test("registers a virtual passkey and signs in via button (discoverable + username-first)", async ({
    browser,
    browserName,
  }) => {
    test.skip(
      browserName !== "chromium",
      "WebAuthn CDP virtual authenticator requires Chromium",
    );
    test.setTimeout(240_000);

    const context = await browser.newContext();
    const page = await context.newPage();
    const consoleErrors = [];
    page.on("pageerror", (err) => {
      consoleErrors.push(String(err && err.message ? err.message : err));
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    const cdp = await page.context().newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    const { authenticatorId } = await cdp.send(
      "WebAuthn.addVirtualAuthenticator",
      {
        options: {
          protocol: "ctap2",
          transport: "internal",
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: true,
        },
      },
    );

    const label = `Login Passkey ${Date.now()}`;
    try {
      await loginAsAdmin(page);
      await carrySessionToWebAuthnOrigin(page);
      await registerPasskey(page, label);

      // 1) Discoverable credential button flow (empty username).
      await context.clearCookies();
      await page.goto(loginUrl(), { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("perc-login-page")).toBeVisible({
        timeout: 30_000,
      });
      const passkeyButton = page.getByTestId("perc-login-passkey");
      await expect(passkeyButton).toBeVisible({ timeout: 15_000 });
      const autocomplete = await page
        .getByTestId("perc-login-username")
        .getAttribute("autocomplete");
      // QA cells may set loginAutoComplete=off; otherwise conditional mediation
      // may upgrade the username field to "username webauthn".
      expect(["off", "username", "username webauthn"]).toContain(autocomplete);

      await proofScreenshot(
        page.getByTestId("perc-login-passkey-section"),
        "issue-8984-passkey-login.png",
      );

      await passkeyButton.click();
      await expect(page).not.toHaveURL(/\/Rhythmyx\/login(\?|$)/, {
        timeout: 30_000,
      });

      // 2) Username-first button flow (allowed credentials for the entered user).
      await context.clearCookies();
      await page.goto(loginUrl(), { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("perc-login-page")).toBeVisible({
        timeout: 30_000,
      });
      await page.getByTestId("perc-login-username").fill("Admin");
      await page.getByTestId("perc-login-passkey").click();
      await expect(page).not.toHaveURL(/\/Rhythmyx\/login(\?|$)/, {
        timeout: 30_000,
      });

      // Cleanup: remove the test passkey so admin password login stays usable.
      await deletePasskey(page, label);

      const relevantErrors = consoleErrors.filter(
        (e) =>
          !/favicon|Download the React DevTools|ResizeObserver|third-party|Failed to load resource|net::ERR_/i.test(
            String(e),
          ),
      );
      expect(relevantErrors).toEqual([]);
    } finally {
      try {
        if (authenticatorId) {
          await cdp.send("WebAuthn.removeVirtualAuthenticator", {
            authenticatorId,
          });
        }
        await cdp.send("WebAuthn.disable");
      } catch (cleanupErr) {
        console.warn(
          "WebAuthn virtual authenticator cleanup failed:",
          cleanupErr,
        );
      }
      await context.close().catch((closeErr) => {
        console.warn("passkey-login context close failed:", closeErr);
      });
    }
  });

  test("cancelled passkey prompt shows accessible non-leaking error and keeps password form usable", async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext();
    await context.addInitScript(() => {
      if (window.PublicKeyCredential) {
        window.PublicKeyCredential.isConditionalMediationAvailable = async () =>
          false;
      }
      if (navigator.credentials) {
        navigator.credentials.get = async () => {
          throw new DOMException(
            "internal authenticator prompt detail",
            "NotAllowedError",
          );
        };
      }
    });
    const page = await context.newPage();
    try {
      await page.goto(loginUrl(), { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("perc-login-page")).toBeVisible({
        timeout: 30_000,
      });
      await page.getByTestId("perc-login-passkey").click();
      const alert = page.getByTestId("perc-login-passkey-error");
      await expect(alert).toBeVisible({ timeout: 15_000 });
      await expect(alert).toHaveAttribute("role", "alert");
      await expect(alert).toContainText(/cancelled or did not complete/i);
      await expect(alert).not.toContainText("internal authenticator prompt detail");
      await expect(page.getByTestId("perc-login-username")).toBeEnabled();
      await expect(page.getByTestId("perc-login-password")).toBeEnabled();
      await expect(page.getByTestId("perc-login-submit")).toBeEnabled();
      await expect(page.getByTestId("perc-login-form")).toBeVisible();
    } finally {
      await context.close().catch((closeErr) => {
        console.warn("passkey-login context close failed:", closeErr);
      });
    }
  });

  test("server-rejected passkey sign-in shows fixed non-leaking error", async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext();
    await context.addInitScript(() => {
      if (window.PublicKeyCredential) {
        window.PublicKeyCredential.isConditionalMediationAvailable = async () =>
          false;
      }
      if (navigator.credentials) {
        navigator.credentials.get = async () => {
          const buf = (text) => new TextEncoder().encode(text).buffer;
          return {
            id: "fake-credential-id",
            rawId: buf("fake-credential-id"),
            type: "public-key",
            response: {
              authenticatorData: buf("auth-data"),
              clientDataJSON: buf("client-data"),
              signature: buf("signature"),
              userHandle: buf("user-handle"),
            },
            getClientExtensionResults: () => ({}),
          };
        };
      }
    });
    const page = await context.newPage();
    try {
      let verifyBody = null;
      await page.route("**/auth/login/passkey/verify", async (route) => {
        try {
          verifyBody = route.request().postDataJSON();
        } catch {
          verifyBody = null;
        }
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({
            authenticated: false,
            error: "INVALID_CREDENTIAL",
            message: "internal server secret detail",
          }),
        });
      });
      await page.goto(loginUrl(), { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("perc-login-page")).toBeVisible({
        timeout: 30_000,
      });
      await page.getByTestId("perc-login-passkey").click();
      const alert = page.getByTestId("perc-login-passkey-error");
      await expect(alert).toBeVisible({ timeout: 15_000 });
      await expect(alert).toContainText(/Passkey sign-in failed/i);
      await expect(alert).not.toContainText("internal server secret detail");
      expect(verifyBody?.challengeTxId).toBeTruthy();
      expect(verifyBody?.credentialJson).toContain("fake-credential-id");
      expect(verifyBody?.sys_redirect).toBeTruthy();
      await expect(page.getByTestId("perc-login-form")).toBeVisible();
      await expect(page.getByTestId("perc-login-submit")).toBeEnabled();
    } finally {
      await context.close().catch((closeErr) => {
        console.warn("passkey-login context close failed:", closeErr);
      });
    }
  });
});
