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
 * Developer create-flow wizard parity — roles + XML-application slice (#7720,
 * parent #1690).
 *
 * The roles create flow and the classic XML-application (pipelines) import
 * flow are two-step wizards on the shared {@code DeveloperCreateWizardShell}
 * (#7493): identity first (roles name; pipe design-XML file), details +
 * create last (roles description; pipe import-as name). Covers step gating,
 * step navigation, create, catalog readback, Escape-to-exit, and delete
 * cleanup so each trial leaves no residue.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-create-wizard-role-pipeline.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  confirmDeveloperCatalogDelete,
} = require("./helpers/developer-catalog-confirm");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

function developerCatalogUrl(section) {
  const q = new URLSearchParams({
    entry: "developer",
    section,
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
  return { pageErrors, consoleErrors };
}

function assertConsoleClean(pageErrors, consoleErrors) {
  expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
  const unexpectedConsole = consoleErrors.filter(
    (t) => !/Failed to load resource/i.test(t) && !/favicon/i.test(t),
  );
  expect(
    unexpectedConsole,
    `console error: ${unexpectedConsole.join(" | ")}`,
  ).toEqual([]);
}

function isRolePut(request) {
  return (
    request.method() === "PUT" &&
    /\/services\/roles\/?(?:\?|$)/.test(request.url()) &&
    !/\/services\/roles\/catalog/.test(request.url())
  );
}

/** Apps that must not be touched on a live H2 cell (shell / core CMS). */
const CRITICAL_PIPELINE_APPS = new Set([
  "administration",
  "cm",
  "rhythmyx",
  "webservices",
]);

async function resolvePipelineAppName(page) {
  const preferred = (process.env.PIPELINE_APP_NAME || "").trim();
  if (preferred) {
    return preferred;
  }
  const opens = page.locator('[data-testid="developer-pipe-open"][data-pipe-name]');
  await expect(opens.first()).toBeVisible({ timeout: 20_000 });
  const count = await opens.count();
  const names = [];
  for (let i = 0; i < count; i++) {
    const name = ((await opens.nth(i).getAttribute("data-pipe-name")) || "").trim();
    if (name) names.push(name);
  }
  if (names.length === 0) {
    throw new Error("No pipeline open controls with data-pipe-name");
  }
  // Deterministic round-trip: the packaged DTD application exports design XML
  // that re-imports cleanly (200). sys_* content apps may reference classic
  // files (blank.dtd) that fail create-only import with 500.
  const exact = names.find((n) => n === "DTD");
  if (exact) {
    return exact;
  }
  const safe = names.filter((n) => !CRITICAL_PIPELINE_APPS.has(n.toLowerCase()));
  const sysPreferred = safe.find((n) => /^sys_/i.test(n));
  const chosen = sysPreferred || safe[0] || names[0];
  if (CRITICAL_PIPELINE_APPS.has(chosen.toLowerCase())) {
    throw new Error(
      `Only critical pipeline apps available (${chosen}); set PIPELINE_APP_NAME to a safe app`,
    );
  }
  return chosen;
}

test.describe("Create wizard roles/XML-app slice (#7720)", () => {
  test("roles identity gates, details step creates, delete cleans up", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await page.goto(developerCatalogUrl("roles"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="tab-developer-roles"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="developer-roles-panel"]')).toBeVisible({
      timeout: 30_000,
    });

    const roleName = `Wiz${Date.now().toString(36)}`;
    await page.locator('[data-testid="developer-roles-create"]').click();
    await expect(
      page.locator('[data-testid="developer-roles-create-wizard-steps"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="developer-roles-create-wizard-step-0"]'),
    ).toHaveAttribute("aria-current", "step");

    // Save lives on the details step; blank names cannot advance.
    await expect(page.locator('[data-testid="developer-roles-create-save"]')).toHaveCount(
      0,
    );
    const next = page.locator('[data-testid="developer-roles-create-wizard-next"]');
    await expect(next).toBeDisabled();
    await page.locator('[data-testid="developer-roles-create-name"]').fill("   ");
    await expect(next).toBeDisabled();
    await page.locator('[data-testid="developer-roles-create-name"]').fill(roleName);
    await next.click();
    await expect(
      page.locator('[data-testid="developer-roles-create-wizard-step-1"]'),
    ).toHaveAttribute("aria-current", "step");
    await expect(page.locator('[data-testid="developer-roles-create-save"]')).toBeVisible();

    // Backward jump keeps the draft; Escape exits without creating.
    await page.locator('[data-testid="developer-roles-create-wizard-prev"]').click();
    await expect(
      page.locator('[data-testid="developer-roles-create-name"]'),
    ).toHaveValue(roleName);
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-testid="developer-roles-create-form"]')).toHaveCount(
      0,
    );
    await expect(page.locator(`[data-role-name="${roleName}"]`)).toHaveCount(0);

    // Re-create through the wizard to a stored row.
    await page.locator('[data-testid="developer-roles-create"]').click();
    await page.locator('[data-testid="developer-roles-create-name"]').fill(roleName);
    await page.locator('[data-testid="developer-roles-create-wizard-next"]').click();
    await page
      .locator('[data-testid="developer-roles-create-description"]')
      .fill("Wizard slice");
    const putDone = page.waitForResponse(
      (response) =>
        isRolePut(response.request()) && response.url().includes("create=true"),
    );
    await page.locator('[data-testid="developer-roles-create-save"]').click();
    const response = await putDone;
    expect(response.status(), await response.text()).toBe(200);
    await expect(page.locator(`[data-role-name="${roleName}"]`).first()).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.locator('[data-testid="developer-roles-create-notice"]')).toBeVisible();

    // Delete cleans up so the trial leaves no residue.
    await page
      .locator(`[data-testid="developer-roles-delete"][data-role-name="${roleName}"]`)
      .click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator(`[data-role-name="${roleName}"]`)).toHaveCount(0, {
      timeout: 30_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("XML-app file gates, name step imports, delete cleans up", async ({ page }) => {
    test.setTimeout(240_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await page.goto(developerCatalogUrl("pipelines"), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="developer-pipe-table"]')).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.locator('[data-testid="developer-pipe-import"]')).toBeVisible();

    // No file staged: Continue stays disabled and submit never mounts.
    const next = page.locator('[data-testid="developer-pipe-import-wizard-next"]');
    await expect(next).toBeDisabled();
    await expect(page.locator('[data-testid="developer-pipe-import-submit"]')).toHaveCount(
      0,
    );

    // Export a safe source design XML through the Admin session, then stage
    // it as the wizard file step payload (peer of the delete-trial import).
    const sourceName = await resolvePipelineAppName(page);
    const exportResp = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/pipelines/${encodeURIComponent(sourceName)}/export`,
      { headers: { Accept: "application/xml" } },
    );
    expect(exportResp.status(), "source export is 200").toBe(200);
    const exportBody = await exportResp.text();
    expect(exportBody, "export body carries PSXApplication design XML").toContain(
      "PSXApplication",
    );

    const copyName = `night-qa-wiz-${Date.now()}`;
    await page.locator('[data-testid="developer-pipe-import-file"]').setInputFiles({
      name: `${copyName}.xml`,
      mimeType: "application/xml",
      buffer: Buffer.from(exportBody, "utf8"),
    });
    await expect(next).toBeEnabled({ timeout: 15_000 });
    await next.click();
    await expect(
      page.locator('[data-testid="developer-pipe-import-wizard-step-1"]'),
    ).toHaveAttribute("aria-current", "step");

    // The staged file name pre-fills the import-as name; keep the unique copy.
    await page.locator('[data-testid="developer-pipe-import-name"]').fill(copyName);
    const importWait = page.waitForResponse(
      (r) =>
        /\/services\/pipelines\/import/i.test(r.url()) &&
        r.request().method() === "POST",
      { timeout: 60_000 },
    );
    await page.locator('[data-testid="developer-pipe-import-submit"]').click();
    const importResp = await importWait;
    expect(importResp.status(), "wizard import copy is 200").toBe(200);
    await expect(
      page.locator('[data-testid="developer-pipe-import-notice"]'),
    ).toBeVisible({ timeout: 30_000 });

    // Catalog readback: the wizard import appears as a stored row.
    const open = page.locator(
      catalogOpenByExactName("developer-pipe-open", "data-pipe-name", copyName),
    );
    await expect(open).toBeVisible({ timeout: 30_000 });
    await open.click();
    await expect(page.locator('[data-testid="developer-pipe-detail"]')).toBeVisible({
      timeout: 20_000,
    });

    // Fail-closed while running: stop the copy first when it is active.
    const stopBtn = page.locator('[data-testid="developer-pipe-stop"]');
    if (await stopBtn.isEnabled()) {
      const stopWait = page.waitForResponse(
        (r) =>
          new RegExp(`/services/pipelines/${copyName}/stop`, "i").test(r.url()) &&
          r.request().method() === "POST",
        { timeout: 60_000 },
      );
      await stopBtn.click();
      const stopped = await stopWait;
      expect(stopped.status(), "stop copy is 200").toBe(200);
      await expect(stopBtn).toBeDisabled({ timeout: 30_000 });
    }

    // Delete cleans up so the trial leaves no residue.
    const deleteBtn = page.locator('[data-testid="developer-pipe-delete"]');
    await expect(deleteBtn).toBeEnabled({ timeout: 10_000 });
    await deleteBtn.click();
    const deleteWait = page.waitForResponse(
      (r) =>
        new RegExp(
          `/services/pipelines/${copyName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
          "i",
        ).test(r.url()) && r.request().method() === "DELETE",
      { timeout: 60_000 },
    );
    await confirmDeveloperCatalogDelete(page);
    const deleteResp = await deleteWait;
    expect(deleteResp.status(), "delete wizard copy is 204").toBe(204);
    await expect(page.locator('[data-testid="developer-pipe-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      page.locator(catalogOpenByExactName("developer-pipe-open", "data-pipe-name", copyName)),
    ).toHaveCount(0, { timeout: 30_000 });

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
