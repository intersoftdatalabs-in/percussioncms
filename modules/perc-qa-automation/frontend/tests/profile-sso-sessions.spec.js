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
 * Profile active SSO sessions & sign-out everywhere QA spec (issue #9909,
 * parent #8977).
 *
 * Surface-filtered only — not full suite:
 *   npm run test:surface -- --path tests/profile-sso-sessions.spec.js
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 *
 * Covers: Profile → Security → Active SSO sessions section mount, the live
 * self-service REST contract (`GET /services/auth/mfa/sessions` metadata-only
 * payload), the inline confirmation gate before `POST .../sessions/revoke-all`,
 * and either the live sign-out-everywhere success or the HTTP 428 step-up
 * prompt when the signed-in Admin is MFA-enrolled (both are valid outcomes of
 * the step-up gate; the enrolled flow is unit-tested with a TOTP double).
 *
 * @tag profile
 * @tag security
 * @tag sso
 * @tag sessions
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { proofScreenshot } = require("./helpers/proof-shot");

const ALLOWED_SESSION_KEYS = new Set([
  "protocol",
  "providerId",
  "registrationIdHashPrefix",
  "createdAtEpochMs",
  "expiresAtEpochMs",
]);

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

function relevantConsoleErrors(errors) {
  return errors.filter(
    (e) =>
      !/favicon|Download the React DevTools|ResizeObserver|third-party|Failed to load resource|net::ERR_/i.test(
        String(e),
      ),
  );
}

async function openSecurityProfile(page) {
  await page.goto(profileUrl(), { waitUntil: "domcontentloaded" });
  const securityNav = page.getByTestId("perc-profile-nav-security");
  if (await securityNav.isVisible().catch(() => false)) {
    await securityNav.click();
  }
  await expect(page.getByTestId("perc-profile-security")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("perc-profile-sso-sessions")).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.getByTestId("perc-profile-sso-sessions-title"),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page
      .getByTestId("perc-profile-sso-sessions-empty")
      .or(page.getByTestId("perc-profile-sso-sessions-list")),
  ).toBeVisible({ timeout: 15_000 });
}

test.describe("Profile active SSO sessions #9909 @profile @security @sso @sessions", () => {
  test("lists metadata-only own sessions and renders the section", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const consoleErrors = collectConsoleErrors(page);

    await loginAsAdmin(page);
    await openSecurityProfile(page);

    await expect(
      page.getByTestId("perc-profile-sso-sessions-title").textContent(),
    ).resolves.toMatch(/Active SSO sessions/i);

    // Live self-service REST contract: metadata-only summaries + passkey hint.
    // Match WebUI detectServicesRoot(): the QA cell serves the CMS under
    // /Rhythmyx, so a context-less /services fetch would hit the SPA fallback.
    const api = await page.evaluate(async () => {
      const services = window.location.pathname
        .toLowerCase()
        .startsWith("/rhythmyx/")
        ? "/Rhythmyx/services"
        : "/services";
      const res = await fetch(`${services}/auth/mfa/sessions`, {
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });
      let body = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      return { status: res.status, contentType: res.headers.get("content-type"), body };
    });
    expect(api.status).toBe(200);
    expect(api.body).not.toBeNull();
    const root = api.body.MySsoSessionListResponse || api.body;
    // The REST mapper omits empty collections (NON_EMPTY inclusion), so an
    // empty session list is absent rather than [] — treat absent as empty.
    if (root.sessions !== undefined) {
      expect(Array.isArray(root.sessions)).toBe(true);
    }
    const sessions = Array.isArray(root.sessions) ? root.sessions : [];
    expect(typeof root.passkeyAvailable).toBe("boolean");
    for (const row of sessions) {
      for (const key of Object.keys(row)) {
        expect(
          ALLOWED_SESSION_KEYS.has(key),
          `unexpected session key on the wire: ${key}`,
        ).toBe(true);
      }
    }
    // Never expose secrets/tokens in the payload.
    const serialized = JSON.stringify(root).toLowerCase();
    expect(serialized).not.toContain("access_token");
    expect(serialized).not.toContain("id_token");
    expect(serialized).not.toContain("password");

    await proofScreenshot(page, "issue-9909-profile-sso-sessions.png");

    expect(relevantConsoleErrors(consoleErrors)).toEqual([]);
  });

  test("confirmation gate and sign-out everywhere (or live 428 step-up prompt)", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const consoleErrors = collectConsoleErrors(page);

    await loginAsAdmin(page);
    await openSecurityProfile(page);

    // Inline confirm gate: first click only reveals the confirmation copy.
    await page.getByTestId("perc-profile-sso-sessions-revoke-all").click();
    await expect(
      page.getByTestId("perc-profile-sso-sessions-confirm-text"),
    ).toContainText(/Sign out everywhere\?/i);
    await expect(
      page.getByTestId("perc-profile-sso-sessions-success"),
    ).toBeHidden();

    // Cancel leaves the list untouched.
    await page.getByTestId("perc-profile-sso-sessions-revoke-cancel").click();
    await expect(
      page.getByTestId("perc-profile-sso-sessions-confirm-text"),
    ).toBeHidden();

    // Confirm the destructive action: unenrolled Admin signs out everywhere
    // (success message); an MFA-enrolled Admin gets the inline 428 step-up
    // prompt instead of a silent failure.
    await page.getByTestId("perc-profile-sso-sessions-revoke-all").click();
    await page.getByTestId("perc-profile-sso-sessions-revoke-all-confirm").click();

    const success = page.getByTestId("perc-profile-sso-sessions-success");
    const stepUp = page.getByTestId("perc-profile-sso-sessions-stepup");
    await expect(success.or(stepUp)).toBeVisible({ timeout: 20_000 });

    if (await success.isVisible().catch(() => false)) {
      await expect(success).toContainText(/signed out everywhere/i);
      await expect(
        page.getByTestId("perc-profile-sso-sessions-empty"),
      ).toBeVisible();
    } else {
      await expect(
        page.getByTestId("perc-profile-sso-sessions-stepup-input"),
      ).toBeVisible();
      await page.getByTestId("perc-profile-sso-sessions-stepup-cancel").click();
    }

    expect(relevantConsoleErrors(consoleErrors)).toEqual([]);
  });
});
