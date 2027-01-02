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
 * Developer site canonical flag + distribution/replace edit parity (#9851, #9921 / parent #1690).
 *
 * Runs against a disposable test-owned site (created via the wizard and
 * deleted in cleanup) so a failed assertion can never leave a shared site's
 * canonical setting modified.
 *
 * Surface-filtered QA:
 *   npm run test:surface -- --path tests/developer-site-canonical.spec.js
 */

const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function developerSitesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "sites",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function attachConsoleGuards(page) {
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
  return {
    assertClean() {
      expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
      const unexpectedConsole = consoleErrors.filter(
        (t) => !/Failed to load resource/i.test(t) && !/favicon/i.test(t),
      );
      expect(
        unexpectedConsole,
        `console error: ${unexpectedConsole.join(" | ")}`,
      ).toEqual([]);
    },
  };
}

function disposableSiteName() {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  return `Perc9851Site${stamp}`.slice(0, 50);
}

/** Create a throwaway site via the New-site wizard; lands on its detail panel. */
async function createDisposableSite(page) {
  const name = disposableSiteName();
  await page.locator('[data-testid="developer-site-new"]').click();
  await expect(page.locator('[data-testid="developer-site-create"]')).toBeVisible();
  await page.locator('[data-testid="developer-site-create-name"]').fill(name);
  await page.locator('[data-testid="developer-site-create-wizard-next"]').click();
  await page
    .locator('[data-testid="developer-site-create-description"]')
    .fill("Disposable #9851 canonical parity site");
  await page.locator('[data-testid="developer-site-create-save"]').click();
  await expect(page.locator('[data-testid="developer-site-detail"]')).toBeVisible({
    timeout: 20_000,
  });
  return name;
}

async function openSiteByName(page, siteName) {
  await page.goto(developerSitesUrl(), { waitUntil: "networkidle" });
  const open = page
    .locator('[data-testid="developer-site-open"]')
    .filter({ hasText: siteName })
    .first();
  await expect(open).toBeVisible({ timeout: 20_000 });
  await open.click();
  await expect(page.locator('[data-testid="developer-site-detail"]')).toBeVisible({
    timeout: 20_000,
  });
}

/** Delete the disposable site via the detail Delete action + confirm dialog. */
async function deleteDisposableSite(page, siteName) {
  await openSiteByName(page, siteName);
  await page.locator('[data-testid="developer-site-delete"]').click();
  await page.locator('[data-testid="developer-catalog-confirm-submit"]').click();
  await expect(page.locator('[data-testid="developer-site-detail"]')).toHaveCount(0, {
    timeout: 20_000,
  });
}

function disposableSiteName9921() {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  return `Perc9921Site${stamp}`.slice(0, 50);
}

/** Create a throwaway site via the New-site wizard; lands on its detail panel. */
async function createDisposableSite9921(page) {
  const name = disposableSiteName9921();
  await page.locator('[data-testid="developer-site-new"]').click();
  await expect(page.locator('[data-testid="developer-site-create"]')).toBeVisible();
  await page.locator('[data-testid="developer-site-create-name"]').fill(name);
  await page.locator('[data-testid="developer-site-create-wizard-next"]').click();
  await page
    .locator('[data-testid="developer-site-create-description"]')
    .fill("Disposable #9921 canonical fields parity site");
  await page.locator('[data-testid="developer-site-create-save"]').click();
  await expect(page.locator('[data-testid="developer-site-detail"]')).toBeVisible({
    timeout: 20_000,
  });
  return name;
}

async function restoreCanonicalFields(page, originalDist, originalReplace) {
  await page.locator('[data-testid="developer-site-lock-edit"]').click();
  const dist = page.locator('[data-testid="developer-site-canonical-dist"]');
  await expect(dist).toBeEnabled();
  // A blank stored distribution cannot be rewritten (server rejects blank on
  // update); the disposable site is deleted right after restore anyway.
  if (originalDist) {
    await dist.selectOption(originalDist);
  }
  const box = page.locator('[data-testid="developer-site-canonical-replace"]');
  if ((await box.isChecked()) !== originalReplace) {
    await box.click();
  }
  await page.locator('[data-testid="developer-site-lock-save"]').click();
  await expect(page.locator('[data-testid="developer-site-save-notice"]')).toBeVisible({
    timeout: 20_000,
  });
}

async function restoreCanonical(page, originalChecked) {
  await page.locator('[data-testid="developer-site-lock-edit"]').click();
  const box = page.locator('[data-testid="developer-site-canonical"]');
  await expect(box).toBeEnabled();
  if ((await box.isChecked()) !== originalChecked) {
    await box.click();
  }
  await page.locator('[data-testid="developer-site-lock-save"]').click();
  await expect(page.locator('[data-testid="developer-site-save-notice"]')).toBeVisible({
    timeout: 20_000,
  });
}

test.describe("Developer site canonical parity (#9851)", () => {
  test("Admin can toggle the canonical flag and the catalog badge matches after reload", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const guards = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await page.goto(developerSitesUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="tab-developer-sites"]')).toBeVisible({
      timeout: 20_000,
    });
    const siteName = await createDisposableSite(page);
    const box = page.locator('[data-testid="developer-site-canonical"]');

    const originalChecked = await box.isChecked();
    const flipped = !originalChecked;
    expect(await box.isDisabled()).toBe(true);

    // Enter the cleanup-protected scope BEFORE the mutating Save.
    let mutated = true;
    try {
      try {
        await page.locator('[data-testid="developer-site-lock-edit"]').click();
        await expect(box).toBeEnabled();
        await box.click();
        await expect(box).toBeChecked({ checked: flipped });
        await page.locator('[data-testid="developer-site-lock-save"]').click();
        await expect(page.locator('[data-testid="developer-site-save-notice"]')).toBeVisible({
          timeout: 20_000,
        });
        await expect(box).toBeChecked({ checked: flipped });
        await page.screenshot({
          path: path.join(
            __dirname,
            "..",
            "test-results",
            "live-proof-9851-site-canonical.png",
          ),
        });

        // Catalog badge parity: SitesPanel renders the Canonical flag from GET list.
        await page.goto(developerSitesUrl(), { waitUntil: "networkidle" });
        const row = page
          .locator('[data-testid^="developer-site-row-"]')
          .filter({ hasText: siteName })
          .first();
        await expect(row).toBeVisible({ timeout: 20_000 });
        if (flipped) {
          await expect(row).toContainText("Canonical");
        } else {
          await expect(row).not.toContainText("Canonical");
        }

        // Reopen from the catalog to prove GET persistence of the flag.
        await openSiteByName(page, siteName);
        await expect(box).toBeChecked({ checked: flipped });
      } finally {
        if (mutated) {
          await openSiteByName(page, siteName);
          await restoreCanonical(page, originalChecked);
          mutated = false;
        }
      }
    } finally {
      await deleteDisposableSite(page, siteName);
    }
    guards.assertClean();
  });

  test("Cancel restores the canonical flag without writing (disposable site)", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const guards = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await page.goto(developerSitesUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="tab-developer-sites"]')).toBeVisible({
      timeout: 20_000,
    });
    const siteName = await createDisposableSite(page);
    try {
      const box = page.locator('[data-testid="developer-site-canonical"]');
      const originalChecked = await box.isChecked();
      await page.locator('[data-testid="developer-site-lock-edit"]').click();
      await box.click();
      await expect(box).toBeChecked({ checked: !originalChecked });

      await page.locator('[data-testid="developer-site-lock-cancel"]').click();
      await expect(box).toBeChecked({ checked: originalChecked });
    } finally {
      await deleteDisposableSite(page, siteName);
    }
    guards.assertClean();
  });

  test("Admin can edit canonical distribution and replace and the values persist after reload (#9921)", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const guards = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await page.goto(developerSitesUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="tab-developer-sites"]')).toBeVisible({
      timeout: 20_000,
    });
    const siteName = await createDisposableSite9921(page);
    const dist = page.locator('[data-testid="developer-site-canonical-dist"]');
    const replace = page.locator('[data-testid="developer-site-canonical-replace"]');

    const originalDist = (await dist.inputValue()).trim().toLowerCase();
    const originalReplace = await replace.isChecked();
    const flippedDist = originalDist === "pages" ? "sections" : "pages";
    const flippedReplace = !originalReplace;
    expect(["pages", "sections", ""]).toContain(originalDist);
    await expect(dist).toBeDisabled();
    await expect(replace).toBeDisabled();

    let mutated = true;
    try {
      try {
        await page.locator('[data-testid="developer-site-lock-edit"]').click();
        await expect(dist).toBeEnabled();
        await expect(replace).toBeEnabled();
        await dist.selectOption(flippedDist);
        if (flippedReplace) {
          await replace.check();
        } else {
          await replace.uncheck();
        }
        await expect(dist).toHaveValue(flippedDist);
        await page.locator('[data-testid="developer-site-lock-save"]').click();
        await expect(page.locator('[data-testid="developer-site-save-notice"]')).toBeVisible({
          timeout: 20_000,
        });
        await expect(dist).toHaveValue(flippedDist);
        if (flippedReplace) {
          await expect(replace).toBeChecked();
        } else {
          await expect(replace).not.toBeChecked();
        }
        await page.screenshot({
          path: path.join(
            __dirname,
            "..",
            "test-results",
            "live-proof-9921-site-canonical-fields.png",
          ),
        });

        // Reopen from the catalog to prove GET persistence of both fields.
        await openSiteByName(page, siteName);
        await expect(dist).toHaveValue(flippedDist);
        if (flippedReplace) {
          await expect(replace).toBeChecked();
        } else {
          await expect(replace).not.toBeChecked();
        }
      } finally {
        if (mutated) {
          await openSiteByName(page, siteName);
          await restoreCanonicalFields(page, originalDist, originalReplace);
          mutated = false;
        }
      }
    } finally {
      await deleteDisposableSite(page, siteName);
    }
    guards.assertClean();
  });

  test("Cancel restores canonical distribution and replace without writing (#9921)", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const guards = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await page.goto(developerSitesUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="tab-developer-sites"]')).toBeVisible({
      timeout: 20_000,
    });
    const siteName = await createDisposableSite9921(page);
    try {
      const dist = page.locator('[data-testid="developer-site-canonical-dist"]');
      const replace = page.locator('[data-testid="developer-site-canonical-replace"]');
      const originalDist = (await dist.inputValue()).trim().toLowerCase();
      const originalReplace = await replace.isChecked();
      const flippedDist = originalDist === "pages" ? "sections" : "pages";
      await page.locator('[data-testid="developer-site-lock-edit"]').click();
      await dist.selectOption(flippedDist);
      if (originalReplace) {
        await replace.uncheck();
      } else {
        await replace.check();
      }

      await page.locator('[data-testid="developer-site-lock-cancel"]').click();
      await expect(dist).toHaveValue(originalDist);
      if (originalReplace) {
        await expect(replace).toBeChecked();
      } else {
        await expect(replace).not.toBeChecked();
      }
    } finally {
      await deleteDisposableSite(page, siteName);
    }
    guards.assertClean();
  });
});
