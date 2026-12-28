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
 * MFA Trusted / Remembered Device QA spec (issue #9320, parent #8977).
 *
 * Precondition: the cell must run with `auth.mfa.rememberDeviceDays > 0`
 * (e.g. 30) and Admin must not already be MFA-enrolled (this spec enrolls
 * TOTP itself so it owns the setup key, then cleans up by disabling TOTP).
 * When either precondition is unmet the spec skips with an explicit reason
 * instead of failing — the disabled-by-default behavior (no cookie, no
 * checkbox) is covered by unit tests.
 *
 * @tag auth
 * @tag mfa
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { generateTotp } = require("./helpers/totp");
const { proofScreenshot } = require("./helpers/proof-shot");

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

/**
 * Anti-replay-safe TOTP codes: each call returns a code for a step strictly
 * after every previously returned step, waiting for the next window when the
 * server's ±1 drift tolerance would otherwise reject a future step.
 */
function makeFreshTotp(page, manualKey, initialStep = -1) {
  let lastStep = initialStep;
  return async function freshTotp() {
    const nowStep = Math.floor(Date.now() / 30_000);
    let target = Math.max(nowStep, lastStep + 1);
    if (target > nowStep + 1) {
      const waitMs = target * 30_000 - Date.now() + 250;
      await page.waitForTimeout(Math.max(0, waitMs));
    }
    lastStep = Math.max(target, Math.floor(Date.now() / 30_000));
    return generateTotp(manualKey, { timestampMs: lastStep * 30_000 });
  };
}

test.describe("MFA Trusted Device (#9320) @auth @mfa", () => {
  test("Trust this device skips the next challenge; profile revoke restores it", async ({
    page,
  }) => {
    test.setTimeout(300_000);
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
    let freshTotp = null;

    try {
      await loginAsAdmin(page);

      // Precondition: Admin must not already be enrolled (we need the setup key).
      const onChallenge = await page
        .getByTestId("perc-auth-mfa-challenge-page")
        .isVisible()
        .catch(() => false);
      test.skip(
        onChallenge,
        "Admin is already MFA-enrolled on this cell; run with a clean Admin (no TOTP) so this spec can enroll its own factor.",
      );

      await openSecurityProfile(page);

      // Precondition: trusted devices enabled on the cell (default is disabled).
      const days = await page.evaluate(async () => {
        const res = await fetch("/services/auth/mfa/trusted-devices", {
          credentials: "same-origin",
          headers: { Accept: "application/json" },
        });
        if (!res.ok) {
          return -1;
        }
        const body = await res.json();
        const root = body.TrustedDeviceListResponse || body;
        return Number(root.rememberDeviceDays || 0);
      });
      test.skip(
        !(days > 0),
        "Requires auth.mfa.rememberDeviceDays > 0 on the cell (set e.g. 30 in server.properties and restart).",
      );

      // Trusted-devices section renders its empty state before any device is trusted.
      await expect(
        page.getByTestId("perc-profile-mfa-trusted-devices"),
      ).toBeVisible({ timeout: 15_000 });
      await expect(
        page.getByTestId("perc-profile-mfa-trusted-devices-empty"),
      ).toContainText(/No trusted devices yet/i);

      // Enroll TOTP (owns the setup key for later challenge/step-up codes).
      await page.getByTestId("perc-profile-mfa-enroll-start").click();
      await expect(page.getByTestId("perc-profile-mfa-qr")).toBeVisible({
        timeout: 15_000,
      });
      // mkd-code-review[secrets.heuristic]: adjudicated FP (issue #9320, precedent #5946) - Playwright DOM test ID, not credential material.
      const manualSecretLocator = page.getByTestId(
        "perc-profile-mfa-manual-secret",
      );
      manualKey = ((await manualSecretLocator.textContent()) || "").trim();
      expect(manualKey.length).toBeGreaterThan(8);
      // Enrollment consumes its time step (anti-replay): freshTotp must start
      // strictly after the enrollment step or the first challenge code is
      // rejected as a replay of the enrollment code.
      const enrollStep = Math.floor(Date.now() / 30_000);
      freshTotp = makeFreshTotp(page, manualKey, enrollStep);
      await page
        .getByTestId("perc-profile-mfa-enroll-code")
        .fill(generateTotp(manualKey, { timestampMs: enrollStep * 30_000 }));
      await page.getByTestId("perc-profile-mfa-enroll-confirm").click();
      await expect(page.getByTestId("perc-profile-mfa-success")).toBeVisible({
        timeout: 15_000,
      });

      // Full logout, then password sign-in lands on the MFA challenge.
      await page.context().clearCookies();
      await loginAsAdmin(page);
      await expect(
        page.getByTestId("perc-auth-mfa-code-input"),
      ).toBeVisible({ timeout: 20_000 });

      // Checkbox shown only because rememberDeviceDays > 0; opt in and verify.
      const trustBox = page.getByTestId("perc-auth-mfa-trust-device");
      await expect(trustBox).toBeVisible({ timeout: 15_000 });
      expect(await trustBox.isChecked()).toBe(false);
      expect(
        await page.getByTestId("perc-auth-mfa-challenge-page").textContent(),
      ).toMatch(/Trust this device for/i);
      await trustBox.check();
      await proofScreenshot(page, "issue-9320-mfa-trusted-device.png");

      await page
        .getByTestId("perc-auth-mfa-code-input")
        .fill(await freshTotp());
      await page.getByTestId("perc-auth-mfa-submit").click();
      await expect(
        page.getByTestId("perc-auth-mfa-code-input"),
      ).toBeHidden({ timeout: 20_000 });

      // HttpOnly trusted-device cookie was issued (raw value never asserted).
      const cookies = await page.context().cookies();
      const trusted = cookies.find((c) => c.name === "PERC_MFA_TRUSTED");
      expect(trusted, "PERC_MFA_TRUSTED cookie issued").toBeTruthy();
      expect(trusted.httpOnly).toBe(true);
      expect((trusted.value || "").length).toBeGreaterThan(10);

      // Next password sign-in with only the trusted cookie skips the challenge.
      await page.context().clearCookies();
      await page.context().addCookies([trusted]);
      await loginAsAdmin(page);
      await page.waitForTimeout(3_000);
      expect(page.url()).not.toContain("/auth/challenge");
      await expect(
        page.getByTestId("perc-auth-mfa-code-input"),
      ).toBeHidden({ timeout: 10_000 });

      // Profile lists the device; revoke requires confirmation + step-up.
      await openSecurityProfile(page);
      await expect(
        page.getByTestId("perc-profile-mfa-trusted-devices"),
      ).toBeVisible({ timeout: 15_000 });
      await expect(
        page.getByTestId("perc-profile-mfa-trusted-device-item"),
      ).toHaveCount(1);
      await page
        .getByTestId("perc-profile-mfa-trusted-device-revoke")
        .first()
        .click();
      await page
        .getByTestId("perc-profile-mfa-trusted-device-revoke-confirm")
        .click();
      const stepUpInput = page.getByTestId("perc-profile-mfa-stepup-input");
      await expect(stepUpInput).toBeVisible({ timeout: 15_000 });
      await stepUpInput.fill(await freshTotp());
      await page.getByTestId("perc-profile-mfa-stepup-submit").click();
      await expect(page.getByTestId("perc-profile-mfa-success")).toContainText(
        /Trusted device revoked/i,
        { timeout: 15_000 },
      );
      await expect(
        page.getByTestId("perc-profile-mfa-trusted-devices-empty"),
      ).toBeVisible({ timeout: 15_000 });

      // With the device revoked, password sign-in challenges again — even when the
      // (now-revoked) trusted cookie is presented, so this proves server-side
      // revocation rather than mere cookie absence (Codex round-2 P2).
      await page.context().clearCookies();
      await page.context().addCookies([trusted]);
      await loginAsAdmin(page);
      await expect(
        page.getByTestId("perc-auth-mfa-code-input"),
      ).toBeVisible({ timeout: 20_000 });
    } finally {
      // Best-effort cleanup: complete any pending challenge with a fresh code,
      // then disable TOTP so the cell Admin is left unenrolled.
      try {
        if (manualKey && freshTotp) {
          const codeInput = page.getByTestId("perc-auth-mfa-code-input");
          if (await codeInput.isVisible().catch(() => false)) {
            const trustBox = page.getByTestId("perc-auth-mfa-trust-device");
            if (
              (await trustBox.isVisible().catch(() => false)) &&
              (await trustBox.isChecked().catch(() => false))
            ) {
              await trustBox.uncheck();
            }
            await codeInput.fill(await freshTotp());
            await page.getByTestId("perc-auth-mfa-submit").click();
            await expect(codeInput).toBeHidden({ timeout: 15_000 });
          }
          await openSecurityProfile(page);
          const disableBtn = page.getByTestId("perc-profile-mfa-disable");
          if (await disableBtn.isVisible().catch(() => false)) {
            await disableBtn.click();
            const stepUpInput = page.getByTestId(
              "perc-profile-mfa-stepup-input",
            );
            if (await stepUpInput.isVisible().catch(() => false)) {
              await stepUpInput.fill(await freshTotp());
              await page.getByTestId("perc-profile-mfa-stepup-submit").click();
            }
          }
        }
      } catch (cleanupErr) {
        console.warn("Trusted-device cleanup failed:", cleanupErr);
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
