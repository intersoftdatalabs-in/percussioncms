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
 * Developer Relationship Types write chrome — H2 Playwright SY-03 (#4253 / parent #1690).
 * Stacks on REST #4251 / PR #4254 and SPA #4252 / PR #4258.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-relationship-type-editor.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { confirmDeveloperCatalogDelete } = require("./helpers/developer-catalog-confirm");

function developerRelationshipTypesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "relationship-types",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

/** Unique name: no whitespace / wildcards (REST requireValidName). */
function uniqueRtName(prefix = "QaRt") {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/gi, "").slice(-5);
  const b = Math.random().toString(36).replace(/[^a-z0-9]/gi, "").slice(2, 6);
  return `${prefix}${a}${b}`.slice(0, 24);
}

/**
 * @param {import("@playwright/test").Page} page
 * @param {string} name
 */
function rtOpen(page, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return page
    .locator('[data-testid="developer-rt-open"]')
    .filter({ hasText: new RegExp(`^${escaped}$`) });
}

async function openRtCatalog(page) {
  await page.goto(developerRelationshipTypesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-rt-panel"]');
  const empty = page.locator('[data-testid="developer-rt-empty"]');
  const listError = page.locator('[data-testid="developer-rt-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer relationship types catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  await expect(page.locator('[data-testid="developer-rt-new"]')).toBeVisible();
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

/**
 * @param {import("@playwright/test").Page} page
 * @param {{ name: string, label: string, category?: string, allowCloning?: boolean, copyFrom?: string }} opts
 */
async function createUserRelationshipType(page, opts) {
  await page.locator('[data-testid="developer-rt-new"]').click();
  await expect(page.locator('[data-testid="developer-rt-detail"]')).toBeVisible();
  await expect(
    page.locator('[data-testid="developer-rt-create-wizard-steps"]'),
  ).toBeVisible();
  const nextBtn = page.locator('[data-testid="developer-rt-create-wizard-next"]');
  await expect(nextBtn).toBeDisabled();
  await expect(page.locator('[data-testid="developer-rt-save"]')).toHaveCount(0);

  await page.locator('[data-testid="developer-rt-name"]').fill(opts.name);
  await page.locator('[data-testid="developer-rt-label"]').fill(opts.label);

  if (opts.copyFrom) {
    await page.locator('[data-testid="developer-rt-copy-from"]').selectOption(opts.copyFrom);
  } else {
    await page
      .locator('[data-testid="developer-rt-category"]')
      .selectOption(opts.category || "rs_generic");
    if (opts.allowCloning === true) {
      await page.locator('[data-testid="developer-rt-allow-cloning"]').check();
    } else if (opts.allowCloning === false) {
      await page.locator('[data-testid="developer-rt-allow-cloning"]').uncheck();
    }
  }

  await expect(nextBtn).toBeEnabled();
  await nextBtn.click();
  await expect(
    page.locator('[data-testid="developer-rt-create-wizard-step-1"]'),
  ).toHaveAttribute("aria-current", "step");
  const saveBtn = page.locator('[data-testid="developer-rt-save"]');
  await expect(saveBtn).toBeEnabled();
  await saveBtn.click();

  const notice = page.locator('[data-testid="developer-rt-editor-notice"]');
  const saveError = page.locator('[data-testid="developer-rt-detail-error"]');
  await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
  if (await saveError.isVisible()) {
    throw new Error(
      `Create relationship type failed: ${(await saveError.innerText()).trim()}`,
    );
  }
  await expect(notice).toContainText(/saved/i);
}

async function deleteCurrentUserType(page) {
  await expect(page.locator('[data-testid="developer-rt-delete"]')).toBeVisible();
  await page.locator('[data-testid="developer-rt-delete"]').click();
  await confirmDeveloperCatalogDelete(page);
  await expect(page.locator('[data-testid="developer-rt-panel"]')).toBeVisible({
    timeout: 20_000,
  });
}

test.describe("Developer relationship type editor (#4253 / SY-03 H2)", () => {
  test("system packaged types stay immutable (no Save/Delete)", async ({ page }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openRtCatalog(page);

    const systemOpen = rtOpen(page, "ActiveAssembly");
    await expect(systemOpen).toBeVisible({ timeout: 20_000 });
    await systemOpen.click();
    await expect(page.locator('[data-testid="developer-rt-detail"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-rt-system-readonly"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-rt-save"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="developer-rt-delete"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="developer-rt-name"]')).toBeDisabled();

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Admin create, edit cloning flags, and delete a user type", async ({ page }) => {
    test.setTimeout(150_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openRtCatalog(page);

    const name = uniqueRtName("QaRt");
    const label = `QA 4253 ${name}`;
    const savedLabel = `${label} saved`;

    await createUserRelationshipType(page, {
      name,
      label,
      category: "rs_generic",
      allowCloning: true,
    });

    await expect(page.locator('[data-testid="developer-rt-allow-cloning"]')).toBeChecked();
    await page.locator('[data-testid="developer-rt-lock-edit"]').click();
    // Save stays disabled until a field actually changes (dirty gate).
    await expect(page.locator('[data-testid="developer-rt-lock-save"]')).toBeDisabled();
    await page.locator('[data-testid="developer-rt-label"]').fill(savedLabel);
    await page.locator('[data-testid="developer-rt-allow-cloning"]').uncheck();
    await page.locator('[data-testid="developer-rt-owner-revision"]').check();
    await expect(page.locator('[data-testid="developer-rt-lock-save"]')).toBeEnabled();
    await page.locator('[data-testid="developer-rt-lock-save"]').click();

    const notice = page.locator('[data-testid="developer-rt-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-rt-detail-error"]');
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Save failed: ${(await saveError.innerText()).trim()}`);
    }
    await expect(page.locator('[data-testid="developer-rt-allow-cloning"]')).not.toBeChecked();
    await expect(page.locator('[data-testid="developer-rt-owner-revision"]')).toBeChecked();

    await page.locator('[data-testid="developer-rt-back"]').click();
    await expect(page.locator('[data-testid="developer-rt-table"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(rtOpen(page, name)).toBeVisible();

    await rtOpen(page, name).click();
    await expect(page.locator('[data-testid="developer-rt-label"]')).toHaveValue(savedLabel);
    await deleteCurrentUserType(page);
    await expect(rtOpen(page, name)).toHaveCount(0);

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Admin can add, round-trip, and clear cloning field overrides", async ({ page }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openRtCatalog(page);

    const name = uniqueRtName("QaCl");
    const label = `QA clone ${name}`;

    await createUserRelationshipType(page, {
      name,
      label,
      category: "rs_generic",
      allowCloning: true,
    });

    await page.locator('[data-testid="developer-rt-tab-cloning"]').click();
    await expect(page.locator('[data-testid="developer-rt-clone-overrides"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-rt-clone-empty"]')).toBeVisible();
    await page.locator('[data-testid="developer-rt-lock-edit"]').click();
    await page.locator('[data-testid="developer-rt-clone-add"]').click();
    await page.locator('[data-testid="developer-rt-clone-field-0"]').fill("sys_title");
    await page
      .locator('[data-testid="developer-rt-clone-ext-0"]')
      .fill("Java/global/percussion/generic/sys_Literal");
    await page.locator('[data-testid="developer-rt-clone-params-0"]').fill("cloned");
    await expect(page.locator('[data-testid="developer-rt-lock-save"]')).toBeEnabled();
    await page.locator('[data-testid="developer-rt-lock-save"]').click();

    const notice = page.locator('[data-testid="developer-rt-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-rt-detail-error"]');
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Clone override save failed: ${(await saveError.innerText()).trim()}`);
    }
    await expect(page.locator('[data-testid="developer-rt-clone-field-0"]')).toHaveValue(
      "sys_title",
    );
    await expect(page.locator('[data-testid="developer-rt-clone-ext-0"]')).toHaveValue(
      "Java/global/percussion/generic/sys_Literal",
    );
    await expect(page.locator('[data-testid="developer-rt-gaps"]')).toHaveCount(0);

    await page.locator('[data-testid="developer-rt-back"]').click();
    await rtOpen(page, name).click();
    await page.locator('[data-testid="developer-rt-tab-cloning"]').click();
    await expect(page.locator('[data-testid="developer-rt-clone-field-0"]')).toHaveValue(
      "sys_title",
    );
    await expect(page.locator('[data-testid="developer-rt-clone-params-0"]')).toHaveValue(
      /cloned/,
    );

    await page.locator('[data-testid="developer-rt-lock-edit"]').click();
    await page.locator('[data-testid="developer-rt-clone-remove-0"]').click();
    await expect(page.locator('[data-testid="developer-rt-clone-empty"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-rt-lock-save"]')).toBeEnabled();
    await page.locator('[data-testid="developer-rt-lock-save"]').click();
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Clone override clear failed: ${(await saveError.innerText()).trim()}`);
    }
    await expect(page.locator('[data-testid="developer-rt-clone-empty"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-rt-clone-field-0"]')).toHaveCount(0);

    await page.locator('[data-testid="developer-rt-back"]').click();
    await rtOpen(page, name).click();
    await page.locator('[data-testid="developer-rt-tab-cloning"]').click();
    await expect(page.locator('[data-testid="developer-rt-clone-empty"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-rt-clone-field-0"]')).toHaveCount(0);

    await deleteCurrentUserType(page);
    await expect(rtOpen(page, name)).toHaveCount(0);
    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Admin can add, round-trip, and clear user properties", async ({ page }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openRtCatalog(page);

    const name = uniqueRtName("QaUp");
    const label = `QA userprops ${name}`;

    await createUserRelationshipType(page, {
      name,
      label,
      category: "rs_generic",
      allowCloning: false,
    });

    const notice = page.locator('[data-testid="developer-rt-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-rt-detail-error"]');

    await page.locator('[data-testid="developer-rt-tab-properties"]').click();
    await expect(page.locator('[data-testid="developer-rt-userprops"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-rt-userprop-empty"]')).toBeVisible();
    await page.locator('[data-testid="developer-rt-lock-edit"]').click();
    await page.locator('[data-testid="developer-rt-userprop-add"]').click();
    await page.locator('[data-testid="developer-rt-userprop-name-0"]').fill("qa_slotid");
    await page.locator('[data-testid="developer-rt-userprop-value-0"]').fill("7");
    await expect(page.locator('[data-testid="developer-rt-lock-save"]')).toBeEnabled();
    await page.locator('[data-testid="developer-rt-lock-save"]').click();
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(`User property save failed: ${(await saveError.innerText()).trim()}`);
    }
    await expect(page.locator('[data-testid="developer-rt-userprop-name-0"]')).toHaveValue(
      "qa_slotid",
    );
    await expect(page.locator('[data-testid="developer-rt-userprop-value-0"]')).toHaveValue(
      "7",
    );

    // Blank name blocks save until the row is fixed or removed.
    await page.locator('[data-testid="developer-rt-lock-edit"]').click();
    await page.locator('[data-testid="developer-rt-userprop-add"]').click();
    await page.locator('[data-testid="developer-rt-userprop-value-1"]').fill("orphan");
    await expect(
      page.locator('[data-testid="developer-rt-userprop-incomplete"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="developer-rt-lock-save"]')).toBeDisabled();
    await page.locator('[data-testid="developer-rt-userprop-remove-1"]').click();
    await expect(page.locator('[data-testid="developer-rt-lock-save"]')).toBeDisabled();

    // Reload round-trips the saved property (edit save must not wipe it).
    await page.locator('[data-testid="developer-rt-back"]').click();
    await rtOpen(page, name).click();
    await page.locator('[data-testid="developer-rt-tab-properties"]').click();
    await expect(page.locator('[data-testid="developer-rt-userprop-name-0"]')).toHaveValue(
      "qa_slotid",
    );
    await expect(page.locator('[data-testid="developer-rt-userprop-value-0"]')).toHaveValue(
      "7",
    );

    await page.locator('[data-testid="developer-rt-lock-edit"]').click();
    await page.locator('[data-testid="developer-rt-userprop-remove-0"]').click();
    await expect(page.locator('[data-testid="developer-rt-userprop-empty"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-rt-lock-save"]')).toBeEnabled();
    await page.locator('[data-testid="developer-rt-lock-save"]').click();
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(`User property clear failed: ${(await saveError.innerText()).trim()}`);
    }
    await expect(page.locator('[data-testid="developer-rt-userprop-empty"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-rt-userprop-name-0"]')).toHaveCount(0);

    await page.locator('[data-testid="developer-rt-back"]').click();
    await rtOpen(page, name).click();
    await page.locator('[data-testid="developer-rt-tab-properties"]').click();
    await expect(page.locator('[data-testid="developer-rt-userprop-empty"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-rt-userprop-name-0"]')).toHaveCount(0);

    await deleteCurrentUserType(page);
    await expect(rtOpen(page, name)).toHaveCount(0);
    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Admin can add, round-trip, and clear effect conditions and execution contexts", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openRtCatalog(page);

    const name = uniqueRtName("QaFx");
    const label = `QA effect ${name}`;

    await createUserRelationshipType(page, {
      name,
      label,
      // ActiveAssembly has no packaged effects. NewCopy/PromotableVersion copy-from
      // clones override PSCollection and InternalError on this cell. AA-Mandatory
      // ships sys_PublishMandatory / sys_UnpublishMandatory without clone overrides.
      copyFrom: "ActiveAssembly-Mandatory",
    });

    await page.locator('[data-testid="developer-rt-tab-effects"]').click();
    const addCond = page.locator('[data-testid="developer-rt-effect-cond-add-0"]');
    const effectsNone = page.locator('[data-testid="developer-rt-effects"]');
    await expect(addCond.or(effectsNone).first()).toBeVisible({ timeout: 20_000 });
    if (!(await addCond.isVisible())) {
      throw new Error(
        `Copied type has no editable effects (need a system type that ships effects, e.g. NewCopy): ${(await effectsNone.innerText()).trim()}`,
      );
    }
    // Copied system types may already have condition rows — start from empty.
    await page.locator('[data-testid="developer-rt-lock-edit"]').click();
    while ((await page.locator('[data-testid="developer-rt-effect-cond-remove-0-0"]').count()) > 0) {
      await page.locator('[data-testid="developer-rt-effect-cond-remove-0-0"]').click();
    }
    const ctxBoxes = page.locator('[data-testid^="developer-rt-effect-ctx-0-"]');
    const ctxCount = await ctxBoxes.count();
    for (let i = 0; i < ctxCount; i++) {
      if (await ctxBoxes.nth(i).isChecked()) {
        await ctxBoxes.nth(i).uncheck();
      }
    }
    if (await page.locator('[data-testid="developer-rt-lock-save"]').isEnabled()) {
      await page.locator('[data-testid="developer-rt-lock-save"]').click();
      const resetNotice = page.locator('[data-testid="developer-rt-editor-notice"]');
      const resetError = page.locator('[data-testid="developer-rt-detail-error"]');
      await expect(resetNotice.or(resetError).first()).toBeVisible({ timeout: 30_000 });
      if (await resetError.isVisible()) {
        throw new Error(
          `Effect condition reset failed: ${(await resetError.innerText()).trim()}`,
        );
      }
    }

    if (await page.locator('[data-testid="developer-rt-lock-edit"]').isVisible()) {
      await page.locator('[data-testid="developer-rt-lock-edit"]').click();
    }
    await addCond.click();
    await page.locator('[data-testid="developer-rt-effect-cond-var-0-0"]').fill("sys_title");
    await page.locator('[data-testid="developer-rt-effect-cond-op-0-0"]').fill("=");
    await page.locator('[data-testid="developer-rt-effect-cond-value-0-0"]').fill("yes");
    await page.locator('[data-testid="developer-rt-effect-ctx-0-PreConstruction"]').check();
    await expect(page.locator('[data-testid="developer-rt-lock-save"]')).toBeEnabled();
    await page.locator('[data-testid="developer-rt-lock-save"]').click();

    const notice = page.locator('[data-testid="developer-rt-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-rt-detail-error"]');
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Effect condition save failed: ${(await saveError.innerText()).trim()}`);
    }
    await expect(page.locator('[data-testid="developer-rt-effect-cond-var-0-0"]')).toHaveValue(
      "sys_title",
    );
    await expect(page.locator('[data-testid="developer-rt-gaps"]')).toHaveCount(0);

    await page.locator('[data-testid="developer-rt-back"]').click();
    await rtOpen(page, name).click();
    await page.locator('[data-testid="developer-rt-tab-effects"]').click();
    await expect(page.locator('[data-testid="developer-rt-effect-cond-var-0-0"]')).toHaveValue(
      "sys_title",
    );
    await expect(page.locator('[data-testid="developer-rt-effect-ctx-0-PreConstruction"]')).toBeChecked();

    await page.locator('[data-testid="developer-rt-lock-edit"]').click();
    await page.locator('[data-testid="developer-rt-effect-cond-remove-0-0"]').click();
    await page.locator('[data-testid="developer-rt-effect-ctx-0-PreConstruction"]').uncheck();
    await expect(page.locator('[data-testid="developer-rt-lock-save"]')).toBeEnabled();
    await page.locator('[data-testid="developer-rt-lock-save"]').click();
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Effect condition clear failed: ${(await saveError.innerText()).trim()}`);
    }
    await expect(page.locator('[data-testid="developer-rt-effect-cond-empty-0"]')).toBeVisible();

    await deleteCurrentUserType(page);
    await expect(rtOpen(page, name)).toHaveCount(0);
    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Admin can create a user type by copying a system type", async ({ page }) => {
    test.setTimeout(150_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openRtCatalog(page);

    const name = uniqueRtName("QaCp");
    const label = `QA copy ${name}`;

    await createUserRelationshipType(page, {
      name,
      label,
      copyFrom: "ActiveAssembly",
    });

    await page.locator('[data-testid="developer-rt-back"]').click();
    await expect(rtOpen(page, name)).toBeVisible({ timeout: 20_000 });
    await rtOpen(page, name).click();
    await expect(page.locator('[data-testid="developer-rt-delete"]')).toBeVisible();
    await deleteCurrentUserType(page);
    await expect(rtOpen(page, name)).toHaveCount(0);

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("duplicate user type name surfaces a 409 conflict in the UI", async ({ page }) => {
    test.setTimeout(150_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openRtCatalog(page);

    const name = uniqueRtName("QaDup");
    const label = `QA dup ${name}`;

    await createUserRelationshipType(page, {
      name,
      label,
      category: "rs_generic",
    });
    await page.locator('[data-testid="developer-rt-back"]').click();
    await expect(rtOpen(page, name)).toBeVisible({ timeout: 20_000 });

    await page.locator('[data-testid="developer-rt-new"]').click();
    await expect(page.locator('[data-testid="developer-rt-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-rt-name"]').fill(name);
    await page.locator('[data-testid="developer-rt-category"]').selectOption("rs_generic");
    await page.locator('[data-testid="developer-rt-label"]').fill(`${label} again`);
    await page.locator('[data-testid="developer-rt-create-wizard-next"]').click();
    await page.locator('[data-testid="developer-rt-save"]').click();

    const err = page.locator('[data-testid="developer-rt-detail-error"]');
    await expect(err).toBeVisible({ timeout: 20_000 });
    await expect(err).toContainText(/already exists|409|duplicate|conflict/i);

    await page.locator('[data-testid="developer-rt-cancel"]').click();
    await expect(page.locator('[data-testid="developer-rt-panel"]')).toBeVisible();
    await rtOpen(page, name).click();
    await deleteCurrentUserType(page);

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("invalid name keeps Save disabled and shows validation chrome", async ({ page }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openRtCatalog(page);

    await page.locator('[data-testid="developer-rt-new"]').click();
    await expect(page.locator('[data-testid="developer-rt-detail"]')).toBeVisible();
    // Save lives on the behaviors step; an invalid identity cannot advance.
    await expect(page.locator('[data-testid="developer-rt-save"]')).toHaveCount(0);
    const nextBtn = page.locator('[data-testid="developer-rt-create-wizard-next"]');

    await page.locator('[data-testid="developer-rt-name"]').fill("has space");
    await page.locator('[data-testid="developer-rt-category"]').selectOption("rs_generic");
    await page.locator('[data-testid="developer-rt-label"]').fill("Invalid name");
    await expect(nextBtn).toBeDisabled();
    await expect(page.locator('[data-testid="developer-rt-name-invalid"]')).toBeVisible();

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Admin can add and remove effect extensions with function properties (#7920)", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openRtCatalog(page);

    const name = uniqueRtName("QaFx");
    const label = `QA fxadd ${name}`;
    const extRef = "Java/global/percussion/generic/sys_Literal";

    await createUserRelationshipType(page, {
      name,
      label,
      category: "rs_generic",
      allowCloning: false,
    });

    const notice = page.locator('[data-testid="developer-rt-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-rt-detail-error"]');

    // Fresh user types ship no effects: add one with a function property.
    await page.locator('[data-testid="developer-rt-tab-effects"]').click();
    await expect(page.locator('[data-testid="developer-rt-effect-add"]')).toBeVisible();
    await page.locator('[data-testid="developer-rt-lock-edit"]').click();
    await page.locator('[data-testid="developer-rt-effect-add"]').click();
    await expect(
      page.locator('[data-testid="developer-rt-effect-identity-incomplete"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="developer-rt-lock-save"]')).toBeDisabled();
    await page.locator('[data-testid="developer-rt-effect-ext-0"]').fill(extRef);
    await expect(page.locator('[data-testid="developer-rt-effect-endpoint-0"]')).toHaveValue(
      "either",
    );
    await page.locator('[data-testid="developer-rt-effect-param-add-0"]').click();
    await page.locator('[data-testid="developer-rt-effect-param-0-0"]').fill("fn1");
    await expect(page.locator('[data-testid="developer-rt-lock-save"]')).toBeEnabled();
    await page.locator('[data-testid="developer-rt-lock-save"]').click();
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Effect add failed: ${(await saveError.innerText()).trim()}`);
    }
    await expect(page.locator('[data-testid="developer-rt-effect-param-0-0"]')).toHaveValue(
      "fn1",
    );
    await expect(page.locator('[data-testid="developer-rt-effects-table"]')).toContainText(
      extRef,
    );

    // Reload round-trips the added effect and its parameter.
    await page.locator('[data-testid="developer-rt-back"]').click();
    await rtOpen(page, name).click();
    await page.locator('[data-testid="developer-rt-tab-effects"]').click();
    await expect(page.locator('[data-testid="developer-rt-effect-param-0-0"]')).toHaveValue(
      "fn1",
    );

    // Remove the effect again (tombstone → removeEffect:true).
    await page.locator('[data-testid="developer-rt-lock-edit"]').click();
    await page.locator('[data-testid="developer-rt-effect-remove-0"]').click();
    await expect(page.locator('[data-testid="developer-rt-effects-table"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="developer-rt-lock-save"]')).toBeEnabled();
    await page.locator('[data-testid="developer-rt-lock-save"]').click();
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Effect remove failed: ${(await saveError.innerText()).trim()}`);
    }
    await expect(page.locator('[data-testid="developer-rt-effects-table"]')).toHaveCount(0);

    await deleteCurrentUserType(page);
    await expect(rtOpen(page, name)).toHaveCount(0);
    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Admin can add, round-trip, and clear clone override conditions (#7920)", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openRtCatalog(page);

    const name = uniqueRtName("QaCc");
    const label = `QA clonecond ${name}`;

    await createUserRelationshipType(page, {
      name,
      label,
      category: "rs_generic",
      allowCloning: true,
    });

    const notice = page.locator('[data-testid="developer-rt-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-rt-detail-error"]');

    await page.locator('[data-testid="developer-rt-tab-cloning"]').click();
    await expect(page.locator('[data-testid="developer-rt-clone-overrides"]')).toBeVisible();
    await page.locator('[data-testid="developer-rt-lock-edit"]').click();
    await page.locator('[data-testid="developer-rt-clone-add"]').click();
    await page.locator('[data-testid="developer-rt-clone-field-0"]').fill("sys_title");
    await page
      .locator('[data-testid="developer-rt-clone-ext-0"]')
      .fill("Java/global/percussion/generic/sys_Literal");
    await expect(page.locator('[data-testid="developer-rt-clone-cond-empty-0"]')).toBeVisible();
    await page.locator('[data-testid="developer-rt-clone-cond-add-0"]').click();
    await page.locator('[data-testid="developer-rt-clone-cond-var-0-0"]').fill("sys_title");
    await page.locator('[data-testid="developer-rt-clone-cond-value-0-0"]').fill("yes");
    await expect(page.locator('[data-testid="developer-rt-lock-save"]')).toBeEnabled();
    await page.locator('[data-testid="developer-rt-lock-save"]').click();
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(
        `Clone override condition save failed: ${(await saveError.innerText()).trim()}`,
      );
    }
    await expect(page.locator('[data-testid="developer-rt-clone-cond-var-0-0"]')).toHaveValue(
      "sys_title",
    );

    // Reload round-trips the condition row.
    await page.locator('[data-testid="developer-rt-back"]').click();
    await rtOpen(page, name).click();
    await page.locator('[data-testid="developer-rt-tab-cloning"]').click();
    await expect(page.locator('[data-testid="developer-rt-clone-cond-var-0-0"]')).toHaveValue(
      "sys_title",
    );
    await expect(
      page.locator('[data-testid="developer-rt-clone-cond-value-0-0"]'),
    ).toHaveValue("yes");

    // Removing the only condition row clears the rule list on save.
    await page.locator('[data-testid="developer-rt-lock-edit"]').click();
    await page.locator('[data-testid="developer-rt-clone-cond-remove-0-0"]').click();
    await expect(page.locator('[data-testid="developer-rt-clone-cond-empty-0"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-rt-lock-save"]')).toBeEnabled();
    await page.locator('[data-testid="developer-rt-lock-save"]').click();
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(
        `Clone override condition clear failed: ${(await saveError.innerText()).trim()}`,
      );
    }
    await expect(page.locator('[data-testid="developer-rt-clone-cond-empty-0"]')).toBeVisible();

    await deleteCurrentUserType(page);
    await expect(rtOpen(page, name)).toHaveCount(0);
    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Admin can remove and re-add the same effect in one save (#7928)", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await openRtCatalog(page);

    const name = uniqueRtName("QaFxR");
    const label = `QA fxreplace ${name}`;
    const extRef = "Java/global/percussion/generic/sys_Literal";

    await createUserRelationshipType(page, {
      name,
      label,
      category: "rs_generic",
      allowCloning: false,
    });

    const notice = page.locator('[data-testid="developer-rt-editor-notice"]');
    const saveError = page.locator('[data-testid="developer-rt-detail-error"]');

    // Persist an effect first so the replace targets a stored row.
    await page.locator('[data-testid="developer-rt-tab-effects"]').click();
    await page.locator('[data-testid="developer-rt-lock-edit"]').click();
    await page.locator('[data-testid="developer-rt-effect-add"]').click();
    await page.locator('[data-testid="developer-rt-effect-ext-0"]').fill(extRef);
    await page.locator('[data-testid="developer-rt-effect-param-add-0"]').click();
    await page.locator('[data-testid="developer-rt-effect-param-0-0"]').fill("fn1");
    await page.locator('[data-testid="developer-rt-lock-save"]').click();
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Effect add failed: ${(await saveError.innerText()).trim()}`);
    }

    // Remove + re-add the same extension ref in one edit session: the PUT
    // must send the removeEffect tombstone before the addEffect row (#7928).
    await page.locator('[data-testid="developer-rt-lock-edit"]').click();
    await page.locator('[data-testid="developer-rt-effect-remove-0"]').click();
    await expect(page.locator('[data-testid="developer-rt-effects-table"]')).toHaveCount(0);
    await page.locator('[data-testid="developer-rt-effect-add"]').click();
    await page.locator('[data-testid="developer-rt-effect-ext-0"]').fill(extRef);
    await page.locator('[data-testid="developer-rt-effect-param-add-0"]').click();
    await page.locator('[data-testid="developer-rt-effect-param-0-0"]').fill("fn2");
    await expect(page.locator('[data-testid="developer-rt-lock-save"]')).toBeEnabled();
    await page.locator('[data-testid="developer-rt-lock-save"]').click();
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Effect replace failed: ${(await saveError.innerText()).trim()}`);
    }
    await expect(notice).toContainText(/saved/i);

    // Reload round-trips the replacement (single row, new parameter).
    await page.locator('[data-testid="developer-rt-back"]').click();
    await rtOpen(page, name).click();
    await page.locator('[data-testid="developer-rt-tab-effects"]').click();
    await expect(page.locator('[data-testid="developer-rt-effect-param-0-0"]')).toHaveValue(
      "fn2",
    );
    await expect(page.locator('[data-testid="developer-rt-effects-table"]')).toContainText(
      extRef,
    );

    // Cleanup: remove the effect, save, delete the type.
    await page.locator('[data-testid="developer-rt-lock-edit"]').click();
    await page.locator('[data-testid="developer-rt-effect-remove-0"]').click();
    await page.locator('[data-testid="developer-rt-lock-save"]').click();
    await expect(notice.or(saveError).first()).toBeVisible({ timeout: 30_000 });
    if (await saveError.isVisible()) {
      throw new Error(`Effect remove failed: ${(await saveError.innerText()).trim()}`);
    }
    await deleteCurrentUserType(page);
    await expect(rtOpen(page, name)).toHaveCount(0);
    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("catalog load failure surfaces developer-rt-error and reload recovers", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);

    let failList = true;
    const listPattern = /\/services\/relationshiptypes(?:\?.*)?$/;
    await page.route(listPattern, async (route) => {
      if (route.request().method() === "GET" && failList) {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ message: "relationship catalog offline" }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto(developerRelationshipTypesUrl(), {
      waitUntil: "domcontentloaded",
    });
    await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
      timeout: 20_000,
    });
    const listError = page.locator('[data-testid="developer-rt-error"]');
    await expect(listError).toBeVisible({ timeout: 30_000 });
    expect((await listError.innerText()).trim().length).toBeGreaterThan(0);

    failList = false;
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="developer-rt-panel"]')).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.locator('[data-testid="developer-rt-new"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-rt-error"]')).toHaveCount(0);
    await page.screenshot({
      path: "test-results/live-proof-8737-relationship-types-recovered.png",
    });
    await page.unroute(listPattern);

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
