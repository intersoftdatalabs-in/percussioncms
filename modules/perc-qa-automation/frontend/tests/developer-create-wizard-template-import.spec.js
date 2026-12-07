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
 * Developer template-import create-wizard adoption (#7834, parent #1690).
 *
 * The template-import flow is a two-step wizard on the shared
 * {@code DeveloperCreateWizardShell}: file first (Continue gated on a chosen
 * design XML file), unique name + import last. Composition keeps every
 * panel-specific testid unchanged, so existing import surfaces only gain one
 * step-navigation click. Covers step gating, step navigation, import,
 * catalog readback, Escape-to-exit (resets the in-progress import), and REST
 * DELETE cleanup so the trial leaves no residue.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-create-wizard-template-import.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function developerTemplatesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "templates",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

async function openTemplatesCatalog(page) {
  await page.goto(developerTemplatesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-tpl-panel"]');
  const listError = page.locator('[data-testid="developer-tpl-error"]');
  await expect(panel).toBeVisible({ timeout: 30_000 });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer templates catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  await expect(page.locator('[data-testid="developer-tpl-import"]')).toBeVisible();
  return panel;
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

test.describe("Template import create wizard (#7834)", () => {
  test("file step gates, name step imports, Escape resets, DELETE cleans up", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    const trial = { templateName: null };
    try {
      await openTemplatesCatalog(page);

      const wizard = page.locator('[data-testid="developer-tpl-import-wizard"]');
      await expect(wizard).toBeVisible();
      await expect(
        page.locator('[data-testid="developer-tpl-import-wizard-steps"]'),
      ).toBeVisible();
      const next = page.locator(
        '[data-testid="developer-tpl-import-wizard-next"]',
      );
      // No file yet: Continue stays gated, name step stays hidden.
      await expect(next).toBeDisabled();
      await expect(
        page.locator('[data-testid="developer-tpl-import-name"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="developer-tpl-import-submit"]'),
      ).toHaveCount(0);

      // Escape with nothing chosen: still on the file step, still gated.
      await wizard.press("Escape");
      await expect(
        page.locator('[data-testid="developer-tpl-import-file"]'),
      ).toBeVisible();
      await expect(next).toBeDisabled();

      const templateName = `wiztpl${Date.now().toString(36).replace(/[^a-z0-9]/gi, "")}`;
      trial.templateName = templateName;
      // Import proven-good Workbench XML (export + rename), mirroring the
      // Journey B trial: synthetic minimal XML does not satisfy server-side
      // assembly-template validation.
      const exportRes = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/templates/perc.page/export`,
      );
      expect(exportRes.ok(), `export HTTP ${exportRes.status()}`).toBe(true);
      const designXml = (await exportRes.text()).replace(
        /<name>[^<]*<\/name>/i,
        `<name>${templateName}</name>`,
      );
      await page.setInputFiles('[data-testid="developer-tpl-import-file"]', {
        name: `${templateName}.xml`,
        mimeType: "application/xml",
        buffer: Buffer.from(designXml, "utf8"),
      });
      await expect(next).toBeEnabled({ timeout: 15_000 });
      await next.click();
      const nameField = page.locator('[data-testid="developer-tpl-import-name"]');
      await expect(nameField).toBeVisible();
      await expect(nameField).toHaveValue(templateName);
      await expect(
        page.locator('[data-testid="developer-tpl-import-submit"]'),
      ).toBeVisible();

      // Escape-to-exit resets the in-progress import to the file step.
      await wizard.press("Escape");
      await expect(
        page.locator('[data-testid="developer-tpl-import-file"]'),
      ).toBeVisible();
      await expect(nameField).toHaveCount(0);
      await expect(next).toBeDisabled();

      // Redo the import after the reset.
      await page.setInputFiles('[data-testid="developer-tpl-import-file"]', {
        name: `${templateName}.xml`,
        mimeType: "application/xml",
        buffer: Buffer.from(designXml, "utf8"),
      });
      await expect(next).toBeEnabled({ timeout: 15_000 });
      await next.click();
      await expect(nameField).toBeVisible();
      await page.locator('[data-testid="developer-tpl-import-submit"]').click();
      const notice = page.locator('[data-testid="developer-tpl-import-notice"]');
      await expect(notice).toBeVisible({ timeout: 60_000 });
      await expect(notice).toContainText(/imported/i);
      await expect(page.locator('[data-testid="developer-tpl-table"]')).toContainText(
        templateName,
        { timeout: 30_000 },
      );

      assertConsoleClean(pageErrors, consoleErrors);
    } finally {
      if (trial.templateName) {
        await page.request.delete(
          `${BASE_URL}/Rhythmyx/services/templates/${encodeURIComponent(trial.templateName)}`,
        );
      }
    }
  });
});
