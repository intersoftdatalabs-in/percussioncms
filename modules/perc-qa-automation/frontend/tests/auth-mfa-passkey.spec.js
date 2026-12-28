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
 * Login MFA Passkeys (WebAuthn / CDP Virtual Authenticator) QA spec (Milestone 4 / #51).
 *
 * @tag auth
 * @tag mfa
 * @tag passkey
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { toWebAuthnBaseUrl } = require("./helpers/webauthn-origin");
const { proofScreenshot } = require("./helpers/proof-shot");

// Chromium rejects WebAuthn ceremonies on IP-literal origins ("127.0.0.1
// is an invalid domain") regardless of the server-sent rpId, so the QA
// cell (published as http://127.0.0.1:<port>) must be driven via its
// localhost hostname for passkey flows. See helpers/webauthn-origin.js
// and issue #8886.
const WEBAUTHN_BASE_URL = toWebAuthnBaseUrl(BASE_URL);

function profileUrl() {
  return `${WEBAUTHN_BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=profile&_=${Date.now()}`;
}

/**
 * Login establishes the session/CSRF cookies on the BASE_URL origin.
 * When the WebAuthn flow runs on the rewritten (localhost) origin, carry
 * those cookies over so the profile SPA stays authenticated there.
 */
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

test.describe("WebAuthn Passkeys Management @auth @mfa @passkey", () => {
  test("Authenticated Admin registers, validates step-up/cancel, renames, reload-persists, and deletes a passkey @auth @mfa", async ({
    page,
    browserName,
  }) => {
    // Legitimate precondition: WebAuthn CDP Virtual Authenticator is
    // Chromium-only (the QA project runs chromium).
    test.skip(
      browserName !== "chromium",
      "WebAuthn CDP virtual authenticator requires Chromium",
    );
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

    try {
      await loginAsAdmin(page);
      await carrySessionToWebAuthnOrigin(page);
      await openPasskeysSection(page);

      const securityNav = page.getByTestId("perc-profile-nav-security");
      if (await securityNav.isVisible().catch(() => false)) {
        await securityNav.click();
      }

      const uniqueLabel = `Playwright Key ${Date.now()}`;
      const renamedLabel = `Renamed Key ${Date.now()}`;

      await page
        .getByTestId("perc-profile-passkey-label-input")
        .fill(uniqueLabel);
      await page.getByTestId("perc-profile-passkey-add").click();

      const stepUpBtn = page.getByTestId("perc-profile-passkeys-stepup-passkey");
      const addedRow = page
        .locator('[data-testid^="perc-profile-passkey-item-"]')
        .filter({ hasText: uniqueLabel });

      await expect(addedRow.or(stepUpBtn)).toBeVisible({ timeout: 15_000 });
      if (await stepUpBtn.isVisible()) {
        await stepUpBtn.click();
      }
      await expect(addedRow).toBeVisible({ timeout: 20_000 });

      // Inventory row shows created/last-used timestamps (#8983).
      await expect(
        addedRow.locator('[data-testid^="perc-profile-passkey-meta-"]'),
      ).toBeVisible({ timeout: 10_000 });

      // Inventory row surfaces authenticator metadata (#9319): the AAGUID
      // (full value or the not-reported hint for zero-AAGUID virtual
      // authenticators), backup eligibility, and transports.
      const authenticatorMeta = addedRow.locator(
        '[data-testid^="perc-profile-passkey-authenticator-"]',
      );
      await expect(authenticatorMeta).toBeVisible({ timeout: 10_000 });
      await expect(authenticatorMeta).toContainText(/Authenticator ID/);
      await expect(authenticatorMeta).toContainText(
        /Backup eligible|Not backup eligible/,
      );

      // C5 live-proof capture (#8886): registered passkey row on the
      // profile Security surface, at the passing assertion point.
      await proofScreenshot(addedRow, "issue-8886-passkey-row.png");

      // Reload persistence: registration survives a fresh profile mount.
      await openPasskeysSection(page);
      const persistedRow = page
        .locator('[data-testid^="perc-profile-passkey-item-"]')
        .filter({ hasText: uniqueLabel });
      await expect(persistedRow).toBeVisible({ timeout: 20_000 });

      // Negative path: rename cancel keeps the original label.
      await persistedRow
        .locator('[data-testid^="perc-profile-passkey-rename-"]')
        .click();
      const renameInput = page.getByTestId("perc-profile-passkey-rename-input");
      await expect(renameInput).toHaveValue(uniqueLabel);
      await renameInput.fill("Discarded label");
      const editingRow = page
        .locator('[data-testid^="perc-profile-passkey-item-"]')
        .filter({ has: renameInput });
      await editingRow.getByRole("button", { name: /cancel/i }).click();
      await expect(
        page.locator('[data-testid^="perc-profile-passkey-item-"]').filter({
          hasText: "Discarded label",
        }),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid^="perc-profile-passkey-item-"]').filter({
          hasText: uniqueLabel,
        }),
      ).toBeVisible();

      // Rename path.
      const currentRow = page
        .locator('[data-testid^="perc-profile-passkey-item-"]')
        .filter({ hasText: uniqueLabel });
      await currentRow
        .locator('[data-testid^="perc-profile-passkey-rename-"]')
        .click();
      await page
        .getByTestId("perc-profile-passkey-rename-input")
        .fill(renamedLabel);
      await page.getByTestId("perc-profile-passkey-rename-save").click();

      const renamedRow = page
        .locator('[data-testid^="perc-profile-passkey-item-"]')
        .filter({ hasText: renamedLabel });
      await expect(renamedRow).toBeVisible({ timeout: 20_000 });

      // Reload persistence: renamed label survives a fresh profile mount.
      await openPasskeysSection(page);
      const persistedRenamedRow = page
        .locator('[data-testid^="perc-profile-passkey-item-"]')
        .filter({ hasText: renamedLabel });
      await expect(persistedRenamedRow).toBeVisible({ timeout: 20_000 });

      // Delete path: inline confirmation (cancel keeps the passkey), then
      // step-up cancel/validation, then verified delete.
      await persistedRenamedRow
        .locator('[data-testid^="perc-profile-passkey-delete-"]')
        .click();
      await expect(
        page.getByTestId("perc-profile-passkey-delete-confirm"),
      ).toBeVisible({ timeout: 10_000 });
      await persistedRenamedRow
        .locator('[data-testid^="perc-profile-passkey-delete-cancel-"]')
        .click();
      await expect(
        page.getByTestId("perc-profile-passkey-delete-confirm"),
      ).toHaveCount(0);
      await expect(persistedRenamedRow).toBeVisible();

      await persistedRenamedRow
        .locator('[data-testid^="perc-profile-passkey-delete-"]')
        .click();
      await persistedRenamedRow
        .locator('[data-testid^="perc-profile-passkey-delete-confirm-"]')
        .click();

      const deleteStepUpPasskey = page.getByTestId(
        "perc-profile-passkeys-stepup-passkey",
      );
      const deleteStepUpVisible = await deleteStepUpPasskey
        .waitFor({ state: "visible", timeout: 5_000 })
        .then(
          () => true,
          () => false,
        );
      if (deleteStepUpVisible) {
        const stepUpCancel = page.getByTestId(
          "perc-profile-passkeys-stepup-cancel",
        );
        await expect(stepUpCancel).toBeVisible({ timeout: 5_000 });
        await stepUpCancel.click();
        await expect(deleteStepUpPasskey).toHaveCount(0);
        await expect(persistedRenamedRow).toBeVisible();

        // Re-open delete (with confirmation) and exercise step-up
        // empty-code validation.
        await persistedRenamedRow
          .locator('[data-testid^="perc-profile-passkey-delete-"]')
          .click();
        await persistedRenamedRow
          .locator('[data-testid^="perc-profile-passkey-delete-confirm-"]')
          .click();
        await expect(deleteStepUpPasskey).toBeVisible({ timeout: 10_000 });
        await page.getByTestId("perc-profile-passkeys-stepup-submit").click();
        await expect(
          page.getByTestId("perc-profile-passkeys-stepup-error"),
        ).toContainText(/Enter a verification code/i);

        await deleteStepUpPasskey.click();
      }

      await expect(persistedRenamedRow).toHaveCount(0, { timeout: 20_000 });
      await expect(page.getByTestId("perc-profile-passkeys-success")).toBeVisible();

      // Reload persistence: the removed passkey stays gone.
      await openPasskeysSection(page);
      await expect(
        page
          .locator('[data-testid^="perc-profile-passkey-item-"]')
          .filter({ hasText: renamedLabel }),
      ).toHaveCount(0);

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
    }
  });
});
