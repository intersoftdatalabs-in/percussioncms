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
 * Login MFA (TOTP), Forced Setup, and Step-Up QA spec (Milestone 3 / #50).
 *
 * @tag auth
 * @tag mfa
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { generateTotp } = require("./helpers/totp");

function profileUrl() {
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=profile&_=${Date.now()}`;
}

async function openSecurityProfile(page) {
  await page.goto(profileUrl(), { waitUntil: "domcontentloaded" });
  const securityNav = page.getByTestId("perc-profile-nav-security");
  if (await securityNav.isVisible().catch(() => false)) {
    await securityNav.click();
  }
  const mfaPanel = page.getByTestId("perc-profile-mfa");
  await expect(mfaPanel).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("perc-profile-mfa-status")).toBeVisible({
    timeout: 15_000,
  });
}

function nextStepTotp(manualKey) {
  // Enrollment consumes the current TOTP time step; the next step is inside
  // the server's allowed drift window and satisfies anti-replay.
  return generateTotp(manualKey, { timestampMs: Date.now() + 30_000 });
}

test.describe("Two-Step Verification (TOTP & Boundary) @auth @mfa", () => {
  test("Unauthenticated /auth/challenge and /auth/setup without PERC_AUTH_TX show expired state safely", async ({
    page,
  }) => {
    await page.goto(`${BASE_URL}/Rhythmyx/auth/challenge`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByTestId("perc-auth-mfa-challenge-page")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("perc-auth-mfa-expired")).toBeVisible();
    const backToLogin = page.getByTestId("perc-auth-back-to-login");
    await expect(backToLogin).toBeVisible();
    await expect(backToLogin).toHaveAttribute("href", /login/i);

    // Reload persistence: a direct GET without a transaction stays expired.
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("perc-auth-mfa-challenge-page")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("perc-auth-mfa-expired")).toBeVisible();

    await page.goto(`${BASE_URL}/Rhythmyx/auth/setup`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByTestId("perc-auth-mfa-setup-page")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("perc-auth-mfa-expired")).toBeVisible();
    await expect(page.getByTestId("perc-auth-back-to-login")).toBeVisible();
  });

  test("Admin enrolls TOTP with validation, reload-persists, and disables with step-up @auth @mfa", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const consoleErrors = [];
    page.on("pageerror", (err) => {
      consoleErrors.push(String(err && err.message ? err.message : err));
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    let manualKey = "";
    await loginAsAdmin(page);
    await openSecurityProfile(page);

    const enrollStart = page.getByTestId("perc-profile-mfa-enroll-start");
    await expect(enrollStart).toBeVisible({ timeout: 15_000 });
    await enrollStart.click();
    await expect(page.getByTestId("perc-profile-mfa-qr")).toBeVisible({
      timeout: 15_000,
    });
    // #9203: numeric code placeholder is cataloged via PROFILE_MSG.
    await expect(
      page.getByTestId("perc-profile-mfa-enroll-code"),
    ).toHaveAttribute("placeholder", "000000");
    // mkd-code-review[secrets.heuristic]: adjudicated FP (issue #53, precedent #5946) - Playwright DOM test ID, not credential material.
    const manualSecretLocator = page.getByTestId("perc-profile-mfa-manual-secret");
    await expect(manualSecretLocator).toBeVisible();
    manualKey = ((await manualSecretLocator.textContent()) || "").trim();
    expect(manualKey.length).toBeGreaterThan(8);

    try {
      // Validation: empty code is rejected client-side.
      await page.getByTestId("perc-profile-mfa-enroll-confirm").click();
      await expect(page.getByTestId("perc-profile-mfa-error")).toContainText(
        /Enter a verification code/i,
      );

      // Negative path: a wrong code is rejected by the server.
      await page.getByTestId("perc-profile-mfa-enroll-code").fill("000000");
      await page.getByTestId("perc-profile-mfa-enroll-confirm").click();
      await expect(page.getByTestId("perc-profile-mfa-error")).toBeVisible({
        timeout: 15_000,
      });

      // Valid RFC 6238 enrollment activates TOTP (recovery codes may already
      // exist from an earlier factor in this cell, so assert the durable
      // status/success contract rather than requiring the codes card).
      const validCode = generateTotp(manualKey);
      await page.getByTestId("perc-profile-mfa-enroll-code").fill(validCode);
      await page.getByTestId("perc-profile-mfa-enroll-confirm").click();
      await expect(page.getByTestId("perc-profile-mfa-success")).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByTestId("perc-profile-mfa-status")).toContainText(
        /Active/i,
        { timeout: 15_000 },
      );

      // Reload persistence: MFA shows Active after a fresh profile mount.
      await openSecurityProfile(page);
      await expect(page.getByTestId("perc-profile-mfa-status")).toContainText(
        /Active/i,
        { timeout: 15_000 },
      );
      const disableBtn = page.getByTestId("perc-profile-mfa-disable");
      await expect(disableBtn).toBeVisible({ timeout: 15_000 });
      await expect(disableBtn).toBeEnabled();

      // Step-up validation: empty code is rejected, then next-step code
      // disables TOTP (anti-replay requires a fresh time step).
      await disableBtn.click();
      const stepUpInput = page.getByTestId("perc-profile-mfa-stepup-input");
      await expect(stepUpInput).toBeVisible({ timeout: 10_000 });
      await page.getByTestId("perc-profile-mfa-stepup-submit").click();
      await expect(
        page.getByTestId("perc-profile-mfa-stepup-error"),
      ).toContainText(/Enter a verification code/i);

      await stepUpInput.fill(nextStepTotp(manualKey));
      await page.getByTestId("perc-profile-mfa-stepup-submit").click();
      await expect(enrollStart).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId("perc-profile-mfa-success")).toBeVisible({
        timeout: 10_000,
      });

      // Reload persistence: disabled state survives a fresh profile mount.
      await openSecurityProfile(page);
      await expect(page.getByTestId("perc-profile-mfa-status")).toContainText(
        /Not configured/i,
        { timeout: 15_000 },
      );
      await expect(page.getByTestId("perc-profile-mfa-enroll-start")).toBeVisible({
        timeout: 15_000,
      });
    } finally {
      try {
        // Best-effort restore so a failed assertion never leaves TOTP on Admin.
        await openSecurityProfile(page);
        const disableBtn = page.getByTestId("perc-profile-mfa-disable");
        if (await disableBtn.isVisible().catch(() => false)) {
          await disableBtn.click();
          const stepUpInput = page.getByTestId("perc-profile-mfa-stepup-input");
          await expect(stepUpInput.or(enrollStart)).toBeVisible({
            timeout: 10_000,
          });
          if ((await stepUpInput.isVisible().catch(() => false)) && manualKey) {
            await stepUpInput.fill(nextStepTotp(manualKey));
            await page.getByTestId("perc-profile-mfa-stepup-submit").click();
            await expect(enrollStart).toBeVisible({ timeout: 15_000 });
          }
        }
      } catch (cleanupErr) {
        console.warn("TOTP cleanup restore failed:", cleanupErr);
      }
    }

    const relevantErrors = consoleErrors.filter(
      (e) =>
        !/favicon|Download the React DevTools|ResizeObserver|third-party|Failed to load resource|net::ERR_/i.test(
          String(e),
        ),
    );
    expect(relevantErrors).toEqual([]);
  });
});
