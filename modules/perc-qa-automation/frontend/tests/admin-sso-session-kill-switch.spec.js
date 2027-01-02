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
 * Admin → SSO Providers provider-scoped active session count and emergency
 * kill switch QA spec (issue #9911, parent #8977).
 *
 * Surface-filtered only — not full suite:
 *   npm run test:surface -- --path tests/admin-sso-session-kill-switch.spec.js
 *
 * Covers: the live provider session inspection REST contract
 * (`GET /services/sso/idp-configs/{id}/sessions` metadata-only payload), the
 * active-count cell per provider row, the inline confirmation gate before
 * `POST .../sessions/revoke-all` (cancel leaves the provider untouched), the
 * success banner after revocation, and the HTTP 428 step-up prompt + retry.
 *
 * @tag sso-idp
 * @tag admin
 * @tag security
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { proofScreenshot } = require("./helpers/proof-shot");

const KILL_PROVIDER_ID = `qa-sso-kill-${Date.now()}`;
const STEPUP_PROVIDER_ID = `qa-sso-kill-stepup-${Date.now() + 1}`;
// Placeholder secret only — the Admin surface never renders a stored secret.
const CLIENT_SECRET = "qa-sso-kill-secret-placeholder";

function ssoTabUrl() {
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=sso&_=${Date.now()}`;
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

function relevantConsoleErrors(errors) {
  return errors.filter(
    (e) =>
      !/favicon|Download the React DevTools|ResizeObserver|third-party|Failed to load resource|net::ERR_/i.test(
        String(e),
      ),
  );
}

async function openSsoTab(page) {
  await page.goto(ssoTabUrl(), { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("perc-spa-app")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("perc-admin-shell")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("perc-sso-idp-section")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("sso-idp-loading")).toHaveCount(0, { timeout: 30_000 });
}

async function createOidcProvider(page, providerId) {
  await page.getByTestId("sso-idp-add").click();
  await expect(page.getByTestId("sso-idp-form")).toBeVisible();
  await page.getByTestId("sso-idp-id").fill(providerId);
  await page.getByTestId("sso-idp-issuer").fill("https://idp.example.com");
  await page.getByTestId("sso-idp-client-id").fill("percussion-qa");
  await page.getByTestId("sso-idp-client-secret").fill(CLIENT_SECRET);
  await page.getByTestId("sso-idp-mapping-claim-0").fill("groups");
  await page.getByTestId("sso-idp-mapping-role-0").fill("Editor");
  await page.getByTestId("sso-idp-save").click();
  await expect(page.getByTestId(`sso-idp-row-${providerId}`)).toBeVisible({ timeout: 20_000 });
}

async function deleteProviderIfPresent(page, providerId) {
  const del = page.getByTestId(`sso-idp-delete-${providerId}`);
  if ((await del.count()) === 0) {
    return;
  }
  await del.click();
  await expect(page.getByTestId(`sso-idp-delete-prompt-${providerId}`)).toBeVisible({
    timeout: 15_000,
  });
  await page.getByTestId(`sso-idp-delete-confirm-${providerId}`).click();
  await expect(page.getByTestId(`sso-idp-row-${providerId}`)).toHaveCount(0, {
    timeout: 20_000,
  });
}

test.describe("Admin provider-scoped SSO sessions kill switch #9911 @sso-idp @admin @security", () => {
  test("shows the active session count and confirms the provider kill switch (#9911)", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const consoleErrors = collectConsoleErrors(page);
    await loginAsAdmin(page);
    await openSsoTab(page);
    await createOidcProvider(page, KILL_PROVIDER_ID);

    try {
      const countCell = page.getByTestId(`sso-idp-sessions-count-${KILL_PROVIDER_ID}`);
      await expect(countCell).toContainText(/0 active/i, { timeout: 15_000 });

      // Live metadata-only REST contract: id, numeric count, no secrets/subjects.
      const api = await page.evaluate(async (id) => {
        const services = window.location.pathname
          .toLowerCase()
          .startsWith("/rhythmyx/")
          ? "/Rhythmyx/services"
          : "/services";
        const res = await fetch(
          `${services}/sso/idp-configs/${encodeURIComponent(id)}/sessions`,
          {
            credentials: "same-origin",
            headers: { Accept: "application/json" },
          },
        );
        let body = null;
        try {
          body = await res.json();
        } catch {
          body = null;
        }
        return { status: res.status, body };
      }, KILL_PROVIDER_ID);
      expect(api.status).toBe(200);
      const root = api.body.SsoIdpActiveSessions || api.body;
      expect(root.id).toBe(KILL_PROVIDER_ID);
      expect(typeof root.count).toBe("number");
      const serialized = JSON.stringify(root).toLowerCase();
      expect(serialized).not.toContain("subject");
      expect(serialized).not.toContain("clientsecret");
      expect(serialized).not.toContain("sessionkey");

      // Inline confirmation gate: first click only reveals the confirmation copy.
      await page.getByTestId(`sso-idp-sessions-revoke-${KILL_PROVIDER_ID}`).click();
      await expect(
        page.getByTestId(`sso-idp-sessions-prompt-${KILL_PROVIDER_ID}`),
      ).toContainText(KILL_PROVIDER_ID);
      await page.getByTestId(`sso-idp-sessions-cancel-${KILL_PROVIDER_ID}`).click();
      await expect(
        page.getByTestId(`sso-idp-sessions-prompt-${KILL_PROVIDER_ID}`),
      ).toHaveCount(0);

      // Confirm the kill switch: an unenrolled QA Admin gets the success banner;
      // an MFA-enrolled Admin gets the inline 428 step-up prompt instead.
      await page.getByTestId(`sso-idp-sessions-revoke-${KILL_PROVIDER_ID}`).click();
      await page.getByTestId(`sso-idp-sessions-confirm-${KILL_PROVIDER_ID}`).click();
      const notice = page.getByTestId("sso-idp-notice");
      const stepUp = page.getByTestId("sso-idp-stepup");
      await expect(notice.or(stepUp)).toBeVisible({ timeout: 20_000 });
      if (await notice.isVisible().catch(() => false)) {
        await expect(notice).toContainText(
          new RegExp(`Signed out 0 active sessions for ${KILL_PROVIDER_ID}`, "i"),
        );
        await expect(countCell).toContainText(/0 active/i);
      } else {
        await page.getByTestId("sso-idp-stepup-cancel").click();
      }

      await proofScreenshot(page, "issue-9911-provider-sso-kill-switch.png");
      expect(relevantConsoleErrors(consoleErrors)).toEqual([]);
    } finally {
      await deleteProviderIfPresent(page, KILL_PROVIDER_ID);
    }
  });

  test("prompts for step-up on HTTP 428 and retries the provider kill switch (#9911)", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const consoleErrors = collectConsoleErrors(page);
    await loginAsAdmin(page);
    await openSsoTab(page);
    await createOidcProvider(page, STEPUP_PROVIDER_ID);

    try {
      // Simulate the enrolled-admin server response: the first POST answers HTTP 428
      // STEP_UP_REQUIRED, the step-up verify call succeeds, and the UI retry reaches the
      // real server. The QA admin itself is not MFA-enrolled (same interception pattern as
      // admin-sso-idp.spec.js).
      let stepUpAnswered = false;
      let revokeCalls = 0;
      await page.route(
        "**/services/sso/idp-configs/*/sessions/revoke-all",
        async (route) => {
          revokeCalls += 1;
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
          return route.continue();
        },
      );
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

      await page.getByTestId(`sso-idp-sessions-revoke-${STEPUP_PROVIDER_ID}`).click();
      await page.getByTestId(`sso-idp-sessions-confirm-${STEPUP_PROVIDER_ID}`).click();

      // The paused kill switch prompts inline instead of surfacing a generic error.
      await page.getByTestId("sso-idp-stepup-input").fill("123456");
      await page.getByTestId("sso-idp-stepup-submit").click();

      await expect(page.getByTestId("sso-idp-notice")).toContainText(
        new RegExp(`Signed out 0 active sessions for ${STEPUP_PROVIDER_ID}`, "i"),
        { timeout: 20_000 },
      );
      expect(revokeCalls).toBe(2);
      expect(relevantConsoleErrors(consoleErrors)).toEqual([]);
    } finally {
      await deleteProviderIfPresent(page, STEPUP_PROVIDER_ID);
    }
  });
});
