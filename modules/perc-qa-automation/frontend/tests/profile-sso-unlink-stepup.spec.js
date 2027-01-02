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
 * Profile SSO account unlink step-up MFA QA spec (issue #9912, parent #8977).
 *
 * Surface-filtered only — not full suite:
 *   npm run test:surface -- --path tests/profile-sso-unlink-stepup.spec.js
 *
 * Covers Profile → Security → Linked identity providers unlink behavior:
 *  - an enrolled-MFA user whose unlink returns HTTP 428 STEP_UP_REQUIRED gets
 *    the inline step-up prompt and the unlink retries successfully after
 *    verification (with the passkey option when a passkey is enrolled);
 *  - a user without MFA enrolled unlinks immediately with no prompt.
 *
 * The signed-in QA admin has no linked identities or MFA factor, so the
 * self-service account-links endpoints and the step-up exchange are stubbed
 * per page (same interception pattern as admin-sso-idp.spec.js and
 * admin-scim-provisioning.spec.js).
 *
 * @tag profile
 * @tag security
 * @tag sso
 * @tag account-links
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { proofScreenshot } = require("./helpers/proof-shot");

function profileUrl() {
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=profile&_=${Date.now()}`;
}

function collectConsoleErrors(page) {
  const errors = [];
  page.on("pageerror", (err) => {
    errors.push(String(err && err.message ? err.message : err));
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      errors.push(msg.text());
    }
  });
  return errors;
}

/** Drop expected noise: React DevTools, favicon, and the intercepted 428 signal. */
function relevantConsoleErrors(errors) {
  return errors.filter(
    (e) =>
      !/favicon|Download the React DevTools|ResizeObserver|status of 428/i.test(
        String(e),
      ),
  );
}

async function openSecurityProfile(page, providerId) {
  await page.goto(profileUrl(), { waitUntil: "domcontentloaded" });
  const securityNav = page.getByTestId("perc-profile-nav-security");
  if (await securityNav.isVisible().catch(() => false)) {
    await securityNav.click();
  }
  await expect(page.getByTestId("perc-profile-sso-links")).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.getByTestId(`perc-profile-sso-link-row-${providerId}`),
  ).toBeVisible({ timeout: 30_000 });
}

async function stubMfaStatus(page, passkeyCount) {
  await page.route("**/services/auth/mfa/status", async (route) => {
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ProfileMfaStatus: {
          userName: "Admin",
          mfaMode: "optional",
          mfaRequired: false,
          totpEnabled: false,
          passkeyCount,
          recoveryCodesRemaining: 0,
          canDisableTotp: false,
          stepUpActive: false,
          stepUpExpiresAt: null,
        },
      }),
    });
  });
}

test.describe("Profile SSO account unlink step-up #9912 @profile @security @sso", () => {
  test("enrolled unlink prompts inline on HTTP 428 and retries after verification", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const consoleErrors = collectConsoleErrors(page);
    await loginAsAdmin(page);

    const providerId = `qa-9912-oidc-${Date.now()}`;
    let linked = true;
    let stepUpAnswered = false;
    await page.route("**/services/sso/account-links**", async (route) => {
      const request = route.request();
      if (request.method() === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(
            linked
              ? [
                  {
                    providerId,
                    providerType: "OIDC",
                    subject: "sub-qa-9912",
                    linkedAtEpochMs: Date.now(),
                  },
                ]
              : [],
          ),
        });
      }
      if (request.method() === "DELETE") {
        if (!stepUpAnswered) {
          stepUpAnswered = true;
          return route.fulfill({
            status: 428,
            contentType: "application/json",
            body: JSON.stringify({
              error: "STEP_UP_REQUIRED",
              message: "Recent MFA verification is required",
            }),
          });
        }
        linked = false;
        return route.fulfill({ status: 204 });
      }
      return route.continue();
    });
    await stubMfaStatus(page, 1);
    await page.route("**/services/auth/mfa/step-up", async (route) => {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          verified: true,
          expiresAtEpochMs: Date.now() + 300_000,
          message: "Step-up verification succeeded.",
        }),
      });
    });

    await openSecurityProfile(page, providerId);
    await page.getByTestId(`perc-profile-sso-unlink-${providerId}`).click();
    await page.getByTestId(`perc-profile-sso-unlink-${providerId}`).click();

    // The paused unlink opens the inline step-up prompt (with the passkey
    // option when the user has a passkey enrolled) instead of a generic error.
    await expect(
      page.getByTestId("perc-profile-sso-links-stepup-input"),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByTestId("perc-profile-sso-links-stepup-passkey"),
    ).toBeVisible();
    await expect(
      page.getByTestId("perc-profile-sso-links-action-error"),
    ).toHaveCount(0);
    await proofScreenshot(page, "issue-9912-sso-unlink-stepup.png");

    await page.getByTestId("perc-profile-sso-links-stepup-input").fill("123456");
    await page.getByTestId("perc-profile-sso-links-stepup-submit").click();

    // After verification the unlink retries and the row disappears.
    await expect(
      page.getByTestId("perc-profile-sso-links-stepup-input"),
    ).toHaveCount(0, { timeout: 15_000 });
    await expect(
      page.getByTestId(`perc-profile-sso-link-row-${providerId}`),
    ).toHaveCount(0, { timeout: 15_000 });

    expect(relevantConsoleErrors(consoleErrors)).toEqual([]);
  });

  test("unenrolled user unlinks immediately without a step-up prompt", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const consoleErrors = collectConsoleErrors(page);
    await loginAsAdmin(page);

    const providerId = `qa-9912-oidc-open-${Date.now()}`;
    let linked = true;
    await page.route("**/services/sso/account-links**", async (route) => {
      const request = route.request();
      if (request.method() === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(
            linked
              ? [
                  {
                    providerId,
                    providerType: "OIDC",
                    subject: "sub-qa-9912-open",
                    linkedAtEpochMs: Date.now(),
                  },
                ]
              : [],
          ),
        });
      }
      if (request.method() === "DELETE") {
        linked = false;
        return route.fulfill({ status: 204 });
      }
      return route.continue();
    });
    await stubMfaStatus(page, 0);

    await openSecurityProfile(page, providerId);
    await page.getByTestId(`perc-profile-sso-unlink-${providerId}`).click();
    await page.getByTestId(`perc-profile-sso-unlink-${providerId}`).click();

    await expect(
      page.getByTestId(`perc-profile-sso-link-row-${providerId}`),
    ).toHaveCount(0, { timeout: 15_000 });
    await expect(
      page.getByTestId("perc-profile-sso-links-stepup"),
    ).toHaveCount(0);
    expect(relevantConsoleErrors(consoleErrors)).toEqual([]);
  });
});
