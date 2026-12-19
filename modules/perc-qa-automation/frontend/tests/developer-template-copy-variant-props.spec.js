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
 * Developer Templates copy/clone + legacy variant assemblyUrl/styleSheet editing
 * (#8547, parent #1690; AS-03, AS-10, §7.3).
 *
 * Creates a template, copies it from the detail toolbar and from the catalog row,
 * switches the catalog copy to the legacy assembler (variant=true), saves
 * assemblyUrl / styleSheet with the design lock, then reloads to prove persistence
 * through GET.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-template-copy-variant-props.spec.js
 *   perc-devctl qa-down
 * </pre>
 *
 * Tags: @as-03 @as-10 @template-copy @template-variants @developer-templates @smoke @ui
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const LEGACY_ASSEMBLER = "Java/global/percussion/assembly/legacyAssembler";

function developerTemplatesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "templates",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function unwrapTemplateDetail(payload) {
  if (payload == null) return {};
  if (payload.TemplateDetail && typeof payload.TemplateDetail === "object") {
    return payload.TemplateDetail;
  }
  return payload;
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

async function openTemplatesCatalog(page) {
  await page.goto(developerTemplatesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-tpl-panel"]');
  const listError = page.locator('[data-testid="developer-tpl-error"]');
  await expect(panel.or(listError).first()).toBeVisible({ timeout: 30_000 });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer templates catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  return panel;
}

async function openTemplateByName(page, name) {
  await openTemplatesCatalog(page);
  const search = page.locator('[data-testid="developer-tpl-search"]');
  await search.fill(name);
  const row = page.locator(`tr[data-tpl-name="${name}"]`);
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.locator('button[aria-label^="Open "]').click();
  const detail = page.locator('[data-testid="developer-tpl-detail"]');
  const detailError = page.locator('[data-testid="developer-tpl-detail-error"]');
  await expect(detail.or(detailError).first()).toBeVisible({ timeout: 30_000 });
  if (await detailError.isVisible()) {
    throw new Error(
      `Template detail error: ${(await detailError.innerText()).trim()}`,
    );
  }
  return detail;
}

async function waitForTemplateSave(page) {
  const error = page.locator('[data-testid="developer-tpl-detail-error"]');
  const notice = page.locator('[data-testid="developer-tpl-detail-notice"]');
  await expect(notice.or(error).first()).toBeVisible({ timeout: 30_000 });
  if (await error.isVisible()) {
    throw new Error(`Template save failed: ${(await error.innerText()).trim()}`);
  }
  await expect(notice).toContainText(/saved/i);
}

test.describe("Developer template copy and legacy variant properties (#8547)", () => {
  test("Admin copies a template and persists legacy variant assemblyUrl/styleSheet @as-03 @as-10 @template-copy @template-variants @developer-templates @smoke @ui", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);

    const suffix = Date.now().toString(36).replace(/[^a-z0-9]/gi, "").slice(-6);
    const base = `qa.tpl.8547.${suffix}`;
    const detailCopy = `${base}.d`;
    const catalogCopy = `${base}.c`;
    const label = `QA 8547 ${suffix}`;
    const created = [];

    try {
      await openTemplatesCatalog(page);
      await page.locator('[data-testid="developer-tpl-new"]').click();
      await expect(page.locator('[data-testid="developer-tpl-create"]')).toBeVisible();
      await page.locator('[data-testid="developer-tpl-create-name"]').fill(base);
      await page.locator('[data-testid="developer-tpl-create-label"]').fill(label);
      await page
        .locator('[data-testid="developer-tpl-create-description"]')
        .fill("QA 8547 copy/variant source");
      await page.locator('[data-testid="developer-tpl-create-wizard-next"]').click();
      await expect(
        page.locator('[data-testid="developer-tpl-create-output-format"]'),
      ).toBeVisible();
      await page.locator('[data-testid="developer-tpl-create-wizard-next"]').click();
      await expect(
        page.locator('[data-testid="developer-tpl-create-location-prefix"]'),
      ).toBeVisible();
      await page.locator('[data-testid="developer-tpl-create-wizard-next"]').click();
      await expect(page.locator('[data-testid="developer-tpl-create-save"]')).toBeVisible();
      await page.locator('[data-testid="developer-tpl-create-save"]').click();

      const detail = page.locator('[data-testid="developer-tpl-detail"]');
      const createError = page.locator('[data-testid="developer-tpl-create-error"]');
      await expect(detail.or(createError).first()).toBeVisible({ timeout: 60_000 });
      if (await createError.isVisible()) {
        throw new Error(`Create failed: ${(await createError.innerText()).trim()}`);
      }
      await expect(page.locator('[data-testid="developer-tpl-detail-name"]')).toHaveText(
        base,
      );
      created.push(base);

      // Detail toolbar Copy template -> dialog -> opens the copy.
      await expect(
        page.locator('[data-testid="developer-tpl-copy-action"]'),
      ).toBeEnabled();
      await page.locator('[data-testid="developer-tpl-copy-action"]').click();
      await expect(page.locator('[data-testid="developer-tpl-copy-dialog"]')).toBeVisible();
      await expect(page.locator('[data-testid="developer-tpl-copy-scope"]')).toContainText(
        /sites are not copied/i,
      );
      await page.locator('[data-testid="developer-tpl-copy-name"]').fill(detailCopy);
      await page.locator('[data-testid="developer-tpl-copy-confirm"]').click();
      await expect(page.locator('[data-testid="developer-tpl-detail-name"]')).toHaveText(
        detailCopy,
        { timeout: 30_000 },
      );
      created.push(detailCopy);
      await expect(page.locator('[data-testid="developer-tpl-copy-dialog"]')).toHaveCount(0);
      const detailCopyRes = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/templates/${encodeURIComponent(detailCopy)}`,
      );
      expect(detailCopyRes.status(), "GET detail copy").toBe(200);
      const detailCopyBody = unwrapTemplateDetail(await detailCopyRes.json());
      expect(detailCopyBody.name).toBe(detailCopy);
      expect(detailCopyBody.label).toBe(label);
      expect(detailCopyBody.description).toBe("QA 8547 copy/variant source");

      // Catalog row Copy template -> dialog -> opens the copy.
      await page.locator('[data-testid="developer-tpl-back"]').click();
      await expect(page.locator('[data-testid="developer-tpl-panel"]')).toBeVisible({
        timeout: 30_000,
      });
      await page.locator('[data-testid="developer-tpl-search"]').fill(base);
      const baseRow = page.locator(`tr[data-tpl-name="${base}"]`);
      await expect(baseRow).toBeVisible({ timeout: 30_000 });
      await baseRow.locator('[data-testid="developer-tpl-copy"]').click();
      await expect(page.locator('[data-testid="developer-tpl-copy-dialog"]')).toBeVisible();
      await page.locator('[data-testid="developer-tpl-copy-name"]').fill(catalogCopy);
      await page.locator('[data-testid="developer-tpl-copy-confirm"]').click();
      await expect(page.locator('[data-testid="developer-tpl-detail-name"]')).toHaveText(
        catalogCopy,
        { timeout: 30_000 },
      );
      created.push(catalogCopy);
      const catalogCopyRes = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/templates/${encodeURIComponent(catalogCopy)}`,
      );
      expect(catalogCopyRes.status(), "GET catalog copy").toBe(200);
      const catalogCopyBody = unwrapTemplateDetail(await catalogCopyRes.json());
      expect(catalogCopyBody.name).toBe(catalogCopy);

      // Legacy variant properties are hidden on the modern template.
      await page.locator('[data-testid="developer-tpl-tab-general"]').click();
      await expect(page.locator('[data-testid="developer-tpl-props"]')).toBeVisible();
      await expect(
        page.locator('[data-testid="developer-tpl-prop-assembly-url"]'),
      ).toHaveCount(0);

      // Switch the copy to the legacy assembler so it becomes a variant.
      await page.locator('[data-testid="developer-tpl-lock-edit"]').click();
      await expect(page.locator('[data-testid="developer-tpl-lock-icon"]')).toHaveAttribute(
        "title",
        /Locked by/i,
        { timeout: 20_000 },
      );
      await page
        .locator('[data-testid="developer-tpl-prop-assembler"]')
        .fill(LEGACY_ASSEMBLER);
      await page.locator('[data-testid="developer-tpl-lock-save"]').click();
      await waitForTemplateSave(page);

      // Reopen from catalog to prove GET returns variant=true with editable fields.
      await openTemplateByName(page, catalogCopy);
      await page.locator('[data-testid="developer-tpl-tab-general"]').click();
      await expect(page.locator('[data-testid="developer-tpl-props"]')).toBeVisible();
      await expect(page.locator('[data-testid="developer-tpl-variant-props-hint"]')).toBeVisible();
      const urlInput = page.locator('[data-testid="developer-tpl-prop-assembly-url"]');
      const sheetInput = page.locator('[data-testid="developer-tpl-prop-style-sheet"]');
      await expect(urlInput).toBeVisible();
      await expect(sheetInput).toBeVisible();
      await expect(urlInput).toBeDisabled();
      await expect(sheetInput).toBeDisabled();

      // Edit + save assemblyUrl and styleSheet, then reload to prove persistence.
      await page.locator('[data-testid="developer-tpl-lock-edit"]').click();
      await expect(urlInput).toBeEnabled({ timeout: 20_000 });
      await urlInput.fill("/qa/assembly/render");
      await sheetInput.fill("qa-page.xsl");
      await page.locator('[data-testid="developer-tpl-lock-save"]').click();
      await waitForTemplateSave(page);

      await openTemplateByName(page, catalogCopy);
      await page.locator('[data-testid="developer-tpl-tab-general"]').click();
      await expect(page.locator('[data-testid="developer-tpl-prop-assembly-url"]')).toHaveValue(
        "/qa/assembly/render",
      );
      await expect(page.locator('[data-testid="developer-tpl-prop-style-sheet"]')).toHaveValue(
        "qa-page.xsl",
      );

      const variantRes = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/templates/${encodeURIComponent(catalogCopy)}`,
      );
      expect(variantRes.status(), "GET variant copy").toBe(200);
      const variantBody = unwrapTemplateDetail(await variantRes.json());
      expect(variantBody.variant).toBe(true);
      expect(variantBody.assemblyUrl).toBe("/qa/assembly/render");
      expect(variantBody.styleSheet).toBe("qa-page.xsl");

      await page.screenshot({
        path: "test-results/live-proof-8547-template-copy-variant.png",
      });

      assertConsoleClean(pageErrors, consoleErrors);
    } finally {
      for (const templateName of created) {
        await page.request
          .post(
            `${BASE_URL}/Rhythmyx/services/templates/${encodeURIComponent(templateName)}/unlock`,
          )
          .catch(() => undefined);
        await page.request
          .delete(
            `${BASE_URL}/Rhythmyx/services/templates/${encodeURIComponent(templateName)}`,
          )
          .catch(() => undefined);
      }
    }
  });
});
