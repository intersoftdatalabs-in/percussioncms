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
 * Developer Templates create wizard, editable General assembly/publishing
 * properties, and delete action (#8345, parent #1690; AS-03 / AS-04 / §7.3).
 *
 * Locks the created template, edits and saves General assembly/publishing
 * properties, reloads to prove persistence through GET, then deletes through
 * the in-app confirmation dialog.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-template-wizard-properties-delete.spec.js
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
  await expect(panel).toBeVisible({ timeout: 30_000 });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer templates catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  return panel;
}

async function openTemplateByName(page, name) {
  await openTemplatesCatalog(page);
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

test.describe("Developer template create wizard, editable properties, and delete (#8345)", () => {
  test("create wizard, General property edit persistence, and confirmed delete", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);

    const name = `qa.tpl.8345.${Date.now().toString(36).replace(/[^a-z0-9]/gi, "")}`;
    const label = `QA 8345 wizard ${name.slice(-6)}`;
    const trial = { name, deleted: false };
    try {
      await openTemplatesCatalog(page);
      await page.locator('[data-testid="developer-tpl-new"]').click();
      await expect(page.locator('[data-testid="developer-tpl-create"]')).toBeVisible();

      // Step 0 — template type + identity.
      await page.locator('[data-testid="developer-tpl-create-type"]').selectOption("Local");
      await page.locator('[data-testid="developer-tpl-create-name"]').fill(name);
      await page.locator('[data-testid="developer-tpl-create-label"]').fill(label);
      await page
        .locator('[data-testid="developer-tpl-create-description"]')
        .fill("QA 8345 created wizard template");
      await page.locator('[data-testid="developer-tpl-create-wizard-next"]').click();

      // Step 1 — output/assembly properties.
      await expect(
        page.locator('[data-testid="developer-tpl-create-output-format"]'),
      ).toBeVisible();
      await page
        .locator('[data-testid="developer-tpl-create-output-format"]')
        .selectOption("Page");
      await page.locator('[data-testid="developer-tpl-create-aa-type"]').selectOption("AutoIndex");
      await page
        .locator('[data-testid="developer-tpl-create-mime-type"]')
        .fill("application/xhtml+xml");
      await page.locator('[data-testid="developer-tpl-create-charset"]').fill("UTF-8");
      await page.locator('[data-testid="developer-tpl-create-wizard-next"]').click();

      // Step 2 — general/publishing properties.
      await expect(
        page.locator('[data-testid="developer-tpl-create-location-prefix"]'),
      ).toBeVisible();
      await page
        .locator('[data-testid="developer-tpl-create-location-prefix"]')
        .fill("/wizard/");
      await page.locator('[data-testid="developer-tpl-create-location-suffix"]').fill(".html");
      await page.locator('[data-testid="developer-tpl-create-publish-when"]').selectOption("Always");
      await page.locator('[data-testid="developer-tpl-create-global-usage"]').selectOption("None");
      await page.locator('[data-testid="developer-tpl-create-wizard-next"]').click();

      // Step 3 — slots & content types + create.
      await expect(page.locator('[data-testid="developer-tpl-create-slots"]')).toBeVisible();
      await expect(
        page.locator('[data-testid="developer-tpl-create-content-types"]'),
      ).toBeVisible();
      const firstSlot = page.locator('[data-testid="developer-tpl-create-slot-0"]');
      await expect(firstSlot).toBeVisible({ timeout: 20_000 });
      await firstSlot.check();
      await page.locator('[data-testid="developer-tpl-create-save"]').click();

      // Create opens the new template detail editor.
      const detail = page.locator('[data-testid="developer-tpl-detail"]');
      const createError = page.locator('[data-testid="developer-tpl-create-error"]');
      await expect(detail.or(createError).first()).toBeVisible({ timeout: 60_000 });
      if (await createError.isVisible()) {
        throw new Error(`Create failed: ${(await createError.innerText()).trim()}`);
      }
      await expect(page.locator('[data-testid="developer-tpl-detail-name"]')).toHaveText(name);
      await expect(page.locator('[data-testid="developer-tpl-detail-title"]')).toHaveText(label);

      // GET proves the wizard POST persisted every property and the selected slot.
      const createdRes = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/templates/${encodeURIComponent(name)}`,
      );
      expect(createdRes.status(), `GET created template ${createdRes.status()}`).toBe(200);
      const created = unwrapTemplateDetail(await createdRes.json());
      expect(created.name).toBe(name);
      expect(created.label).toBe(label);
      expect(created.description).toBe("QA 8345 created wizard template");
      expect(created.templateType).toBe("Local");
      expect(created.outputFormat).toBe("Page");
      expect(created.aaType).toBe("AutoIndex");
      expect(created.mimeType).toBe("application/xhtml+xml");
      expect(created.charset).toBe("UTF-8");
      expect(created.locationPrefix).toBe("/wizard/");
      expect(created.locationSuffix).toBe(".html");
      expect(created.publishWhen).toBe("Always");
      expect(created.globalTemplateUsage).toBe("None");
      const slotsRaw = created.slots;
      const slots = Array.isArray(slotsRaw) ? slotsRaw : slotsRaw ? [slotsRaw] : [];
      expect(slots.length, "wizard slot selection persisted").toBeGreaterThan(0);

      // General tab exposes lock-gated property controls.
      await page.locator('[data-testid="developer-tpl-tab-general"]').click();
      await expect(page.locator('[data-testid="developer-tpl-props"]')).toBeVisible();
      const outputProp = page.locator('[data-testid="developer-tpl-prop-output-format"]');
      await expect(outputProp).toHaveValue("Page");
      await expect(outputProp).toBeDisabled();
      await page.locator('[data-testid="developer-tpl-lock-edit"]').click();
      await expect(page.locator('[data-testid="developer-tpl-lock-icon"]')).toHaveAttribute(
        "title",
        /Locked by/i,
        { timeout: 20_000 },
      );
      await expect(outputProp).toBeEnabled();

      await page.locator('[data-testid="developer-tpl-prop-template-type"]').selectOption("Shared");
      await outputProp.selectOption("Snippet");
      await page.locator('[data-testid="developer-tpl-prop-aa-type"]').selectOption("Normal");
      await page
        .locator('[data-testid="developer-tpl-prop-mime-type"]')
        .fill("text/html");
      await page.locator('[data-testid="developer-tpl-prop-charset"]').fill("ISO-8859-1");
      await page
        .locator('[data-testid="developer-tpl-prop-location-prefix"]')
        .fill("/edited/");
      await page
        .locator('[data-testid="developer-tpl-prop-location-suffix"]')
        .fill(".htm");
      await page
        .locator('[data-testid="developer-tpl-prop-publish-when"]')
        .selectOption("Never");
      await page
        .locator('[data-testid="developer-tpl-prop-global-usage"]')
        .selectOption("Default");
      await page.locator('[data-testid="developer-tpl-lock-save"]').click();

      const saveError = page.locator('[data-testid="developer-tpl-detail-error"]');
      const notice = page.locator('[data-testid="developer-tpl-detail-notice"]');
      await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
      if (await saveError.isVisible()) {
        throw new Error(`Property save failed: ${(await saveError.innerText()).trim()}`);
      }
      await expect(notice).toContainText(/saved/i);
      await expect(page.locator('[data-testid="developer-tpl-lock-icon"]')).toHaveAttribute(
        "title",
        "Not locked",
        { timeout: 20_000 },
      );

      // Reload to prove the General property save persisted through GET.
      await openTemplateByName(page, name);
      await page.locator('[data-testid="developer-tpl-tab-general"]').click();
      await expect(page.locator('[data-testid="developer-tpl-props"]')).toBeVisible();
      await expect(
        page.locator('[data-testid="developer-tpl-prop-template-type"]'),
      ).toHaveValue("Shared");
      await expect(
        page.locator('[data-testid="developer-tpl-prop-output-format"]'),
      ).toHaveValue("Snippet");
      await expect(page.locator('[data-testid="developer-tpl-prop-aa-type"]')).toHaveValue(
        "Normal",
      );
      await expect(page.locator('[data-testid="developer-tpl-prop-mime-type"]')).toHaveValue(
        "text/html",
      );
      await expect(page.locator('[data-testid="developer-tpl-prop-charset"]')).toHaveValue(
        "ISO-8859-1",
      );
      await expect(
        page.locator('[data-testid="developer-tpl-prop-location-prefix"]'),
      ).toHaveValue("/edited/");
      await expect(
        page.locator('[data-testid="developer-tpl-prop-location-suffix"]'),
      ).toHaveValue(".htm");
      await expect(
        page.locator('[data-testid="developer-tpl-prop-publish-when"]'),
      ).toHaveValue("Never");
      await expect(
        page.locator('[data-testid="developer-tpl-prop-global-usage"]'),
      ).toHaveValue("Default");

      // Capture the passing surface proof at the persisted General properties point.
      await page.screenshot({
        path: "test-results/live-proof-8345-template-wizard-properties.png",
      });

      // Delete requires the in-app confirmation; Cancel posts nothing.
      const deleteBtn = page.locator('[data-testid="developer-tpl-delete"]');
      await deleteBtn.click();
      const dialog = page.locator('[data-testid="developer-catalog-confirm-dialog"]');
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveAttribute("role", "dialog");
      await page.locator('[data-testid="developer-catalog-confirm-cancel"]').click();
      await expect(dialog).toHaveCount(0);
      await expect(detail).toBeVisible();

      await deleteBtn.click();
      await page.locator('[data-testid="developer-catalog-confirm-submit"]').click();
      await expect(page.locator('[data-testid="developer-tpl-panel"]')).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.locator(`tr[data-tpl-name="${name}"]`)).toHaveCount(0);
      const afterDelete = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/templates/${encodeURIComponent(name)}`,
      );
      expect(afterDelete.status(), "deleted template GET").toBe(404);
      trial.deleted = true;

      assertConsoleClean(pageErrors, consoleErrors);
    } finally {
      if (!trial.deleted) {
        await page.request
          .post(`${BASE_URL}/Rhythmyx/services/templates/${encodeURIComponent(trial.name)}/unlock`)
          .catch(() => undefined);
        await page.request
          .delete(`${BASE_URL}/Rhythmyx/services/templates/${encodeURIComponent(trial.name)}`)
          .catch(() => undefined);
      }
    }
  });
});
