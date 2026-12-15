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
 * Developer Content Type field-rule expressions chrome (CD-05–07 / #3896).
 *
 * Admin locks a type, edits validation/visibility/input/output translation
 * expression text and field-validation apply-when, saves via PUT
 * .../fields/{field}/ruleExpressions, then GET reflects the expressions.
 * Unlocked editors stay disabled; 409 lock is not stolen.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-content-type-field-rules.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogRowSelector } = require("./helpers/developer-catalog-selectors");

const MARKER = "#3896-field-rule";

function developerContentTypesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "content-types",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function unwrapRuleExpressions(payload) {
  if (payload == null || typeof payload !== "object") {
    return {};
  }
  return (
    payload.ContentTypeFieldRuleExpressions ||
    payload.contentTypeFieldRuleExpressions ||
    payload
  );
}

function validationValues(env) {
  const rules = Array.isArray(env.validation) ? env.validation : env.validation ? [env.validation] : [];
  const values = [];
  for (const rule of rules) {
    const conds = Array.isArray(rule.conditionals)
      ? rule.conditionals
      : rule.conditionals
        ? [rule.conditionals]
        : [];
    for (const c of conds) {
      if (c && c.value != null) {
        values.push(String(c.value));
      }
    }
    if (rule.summary) {
      values.push(String(rule.summary));
    }
  }
  if (env.validationExpression) {
    values.push(String(env.validationExpression));
  }
  return values;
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
  expect(unexpectedConsole, `console error: ${unexpectedConsole.join(" | ")}`).toEqual([]);
}

async function openContentTypeDetail(page, namePattern) {
  await page.goto(developerContentTypesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });

  const panel = page.locator('[data-testid="developer-ct-panel"]');
  const empty = page.locator('[data-testid="developer-ct-empty"]');
  const listError = page.locator('[data-testid="developer-ct-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });

  if (await listError.isVisible()) {
    throw new Error(
      `Developer content types catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  if (await empty.isVisible()) {
    throw new Error(
      "No content types in catalog — fail closed (H2 QA must include sample types)",
    );
  }

  const table = page.locator('[data-testid="developer-ct-table"]');
  await expect(table).toBeVisible({ timeout: 15_000 });
  const named = table.locator('[data-testid^="developer-ct-row-"]').filter({
    hasText: namePattern || /percPage/,
  });
  const targetRow =
    (await named.count()) > 0
      ? named.first()
      : page.locator(catalogRowSelector("developer-ct-row", 0));
  await expect(targetRow).toBeVisible();
  const openBtn = targetRow.locator('button[aria-label^="Open "]');
  if (await openBtn.count()) {
    await openBtn.click();
  } else {
    await targetRow.click();
  }

  const detail = page.locator('[data-testid="developer-ct-detail"]');
  const detailError = page.locator('[data-testid="developer-ct-detail-error"]');
  await expect(detail.or(detailError).first()).toBeVisible({ timeout: 30_000 });
  if (await detailError.isVisible()) {
    throw new Error(
      `Content type detail error: ${(await detailError.innerText()).trim()}`,
    );
  }
  await expect(page.locator('[data-testid="developer-ct-lock-toolbar"]')).toBeVisible({
    timeout: 30_000,
  });
  const fieldConfigTab = page.locator('[data-testid="developer-ct-tab-field-config"]');
  await expect(fieldConfigTab).toBeVisible({ timeout: 20_000 });
  await fieldConfigTab.click();
  await expect(page.locator('[data-testid="developer-ct-field-rule-expressions"]')).toBeVisible({
    timeout: 30_000,
  });
  return detail;
}

async function getRuleExpressions(page, typeName, fieldName) {
  const res = await page.request.get(
    `${BASE_URL}/Rhythmyx/services/contenttypes/${encodeURIComponent(typeName)}/fields/${encodeURIComponent(fieldName)}/ruleExpressions`,
  );
  expect(res.ok(), `GET ruleExpressions HTTP ${res.status()}`).toBe(true);
  return unwrapRuleExpressions(await res.json());
}

async function releaseDesignLock(page) {
  const unlockBtn = page.locator('[data-testid="developer-ct-lock-cancel"]');
  if (await unlockBtn.isEnabled()) {
    await unlockBtn.click();
    await expect(page.locator('[data-testid="developer-ct-lock-icon"]')).toHaveAttribute("title", "Not locked",
      { timeout: 20_000 },
    );
  }
}

test.describe("Developer content type field-rule expressions (CD-05-07 / #3896)", () => {
  test("unlocked expression editors stay disabled; 409 lock is not stolen", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openContentTypeDetail(page);

    const validation = page.locator('[data-testid="developer-ct-fr-validation"]');
    const saveBtn = page.locator('[data-testid="developer-ct-lock-save"]');
    const lockBtn = page.locator('[data-testid="developer-ct-lock-edit"]');
    const status = page.locator('[data-testid="developer-ct-lock-icon"]');

    await expect(validation).toBeVisible({ timeout: 20_000 });
    await expect(validation).toBeDisabled();
    await expect(page.locator('[data-testid="developer-ct-fr-visibility"]')).toBeDisabled();
    await expect(page.locator('[data-testid="developer-ct-fr-input"]')).toBeDisabled();
    await expect(page.locator('[data-testid="developer-ct-fr-output"]')).toBeDisabled();
    await expect(page.locator('[data-testid="developer-ct-fr-apply-when"]')).toBeDisabled();
    await expect(page.locator('[data-testid="developer-ct-fr-apply-when-if-empty"]')).toBeDisabled();
    await expect(saveBtn).toBeDisabled();

    const putUrls = [];
    page.on("request", (req) => {
      if (req.method() === "PUT" && /\/ruleExpressions(?:\?|$)/.test(req.url())) {
        putUrls.push(req.url());
      }
    });
    await saveBtn.click({ force: true });
    expect(putUrls, "unlocked save must not PUT ruleExpressions").toEqual([]);

    await page.route("**/services/contenttypes/**/lock", async (route) => {
      await route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({ message: "Locked by another user" }),
      });
    });

    await lockBtn.click();
    await expect(page.locator('[data-testid="developer-ct-detail-error"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(status).toHaveAttribute("title", "Not locked");
    await expect(validation).toBeDisabled();
    await expect(saveBtn).toBeDisabled();
    expect(putUrls).toEqual([]);

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Admin lock, edit expressions, save, GET reflects", async ({ page }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openContentTypeDetail(
      page,
      /percSimpleTextAsset|percFileAsset|percRawHtmlAsset|percPage/,
    );

    const typeName = (
      await page.locator('[data-testid="developer-ct-detail-name"]').innerText()
    ).trim();
    expect(typeName.length, "detail name for GET").toBeGreaterThan(0);

    const fieldSelect = page.locator('[data-testid="developer-ct-fr-field"]');
    await expect(fieldSelect).toBeVisible({ timeout: 20_000 });
    const fieldName = (await fieldSelect.inputValue()) || "sys_title";
    expect(fieldName.length, "field name for ruleExpressions").toBeGreaterThan(0);

    const validation = page.locator('[data-testid="developer-ct-fr-validation"]');
    await expect(validation).toBeVisible();
    await expect(page.locator('[data-testid="developer-ct-fr-loading"]')).toHaveCount(0, {
      timeout: 20_000,
    });

    const lockBtn = page.locator('[data-testid="developer-ct-lock-edit"]');
    const saveBtn = page.locator('[data-testid="developer-ct-lock-save"]');
    const unlockBtn = page.locator('[data-testid="developer-ct-lock-cancel"]');
    const status = page.locator('[data-testid="developer-ct-lock-icon"]');
    const notice = page.locator('[data-testid="developer-ct-detail-notice"]');
    const saveError = page.locator('[data-testid="developer-ct-detail-error"]');
    const frError = page.locator('[data-testid="developer-ct-fr-error"]');

    await expect(lockBtn).toBeEnabled({ timeout: 30_000 });
    const lockResponsePromise = page.waitForResponse(
      (r) => r.request().method() === "POST" && /\/contenttypes\/[^/]+\/lock(?:\?|$)/.test(r.url()),
      { timeout: 20_000 },
    );
    await lockBtn.click();
    const lockRes = await lockResponsePromise;
    if (!lockRes.ok()) {
      const body = await lockRes.text();
      throw new Error(`Lock HTTP ${lockRes.status()} ${body}`);
    }
    if (await saveError.isVisible()) {
      throw new Error(`Lock failed: ${(await saveError.innerText()).trim()}`);
    }
    await expect(status).toHaveAttribute("title", /Locked by/i, { timeout: 20_000 });
    await expect(validation).toBeEnabled();

    const originalText = await validation.inputValue();
    const markerLine = `${fieldName} <> "${MARKER}"`;
    try {
      await validation.fill(markerLine);
      await expect(saveBtn).toBeEnabled();

      const putRespPromise = page.waitForResponse(
        (res) =>
          res.request().method() === "PUT" && /\/ruleExpressions(?:\?|$)/.test(res.url()),
        { timeout: 20_000 },
      );
      await saveBtn.click();
      const putRes = await putRespPromise;
      await expect(notice.or(saveError).or(frError).first()).toBeVisible({ timeout: 20_000 });
      if (await saveError.isVisible()) {
        throw new Error(
          `Save failed: ${(await saveError.innerText()).trim()} PUT ${putRes.status()}`,
        );
      }
      if (await frError.isVisible()) {
        throw new Error(`Field-rule save failed: ${(await frError.innerText()).trim()}`);
      }
      expect(putRes.status(), `PUT ruleExpressions HTTP ${putRes.status()}`).toBe(200);
      await expect(notice).toContainText(/saved/i);
      // Save persists and releases the lock (#8000).
      await expect(status).toHaveAttribute("title", "Not locked");

      const after = await getRuleExpressions(page, typeName, fieldName);
      const afterValues = validationValues(after);
      expect(
        afterValues.some((v) => v.includes(MARKER)),
        `GET validation should include marker ${MARKER}; got ${JSON.stringify(afterValues)}`,
      ).toBe(true);

      // Save releases the lock (#8000) — re-acquire before editing.
      await lockBtn.click();
      await expect(status).toHaveAttribute("title", /Locked by/i, { timeout: 20_000 });
      await validation.fill(originalText);
      if (originalText !== markerLine) {
        await expect(saveBtn).toBeEnabled();
        await saveBtn.click();
        await expect(notice.or(saveError).or(frError).first()).toBeVisible({ timeout: 20_000 });
        if (await saveError.isVisible()) {
          throw new Error(`Restore save failed: ${(await saveError.innerText()).trim()}`);
        }
        if (await frError.isVisible()) {
          throw new Error(`Restore field-rule save failed: ${(await frError.innerText()).trim()}`);
        }
        await expect(notice).toContainText(/saved/i);
      }

      const restored = await getRuleExpressions(page, typeName, fieldName);
      const restoredValues = validationValues(restored);
      expect(
        restoredValues.some((v) => v.includes(MARKER)),
        `GET after restore must not keep marker; got ${JSON.stringify(restoredValues)}`,
      ).toBe(false);

      // Save already released the lock (#8000) — already unlocked.
      await expect(status).toHaveAttribute("title", "Not locked", { timeout: 20_000 });
      await expect(validation).toBeDisabled();
      await expect(saveBtn).toBeDisabled();
    } finally {
      await releaseDesignLock(page);
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Admin lock, add/edit/reorder/remove read-only rules, GET round-trip (#8210)", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    const extFqn = "Java/global/percussion/generic/sys_ToUpperCase";

    await loginAsAdmin(page);
    await openContentTypeDetail(
      page,
      /percSimpleTextAsset|percFileAsset|percRawHtmlAsset|percPage/,
    );

    const typeName = (
      await page.locator('[data-testid="developer-ct-detail-name"]').innerText()
    ).trim();
    expect(typeName.length, "detail name for GET").toBeGreaterThan(0);

    const fieldSelect = page.locator('[data-testid="developer-ct-fr-field"]');
    await expect(fieldSelect).toBeVisible({ timeout: 20_000 });
    const fieldName = (await fieldSelect.inputValue()) || "sys_title";

    const addBtn = page.locator('[data-testid="developer-ct-fr-readonly-add"]');
    await expect(addBtn).toBeVisible();
    await expect(page.locator('[data-testid="developer-ct-fr-loading"]')).toHaveCount(0, {
      timeout: 20_000,
    });

    const lockBtn = page.locator('[data-testid="developer-ct-lock-edit"]');
    const saveBtn = page.locator('[data-testid="developer-ct-lock-save"]');
    const status = page.locator('[data-testid="developer-ct-lock-icon"]');
    const notice = page.locator('[data-testid="developer-ct-detail-notice"]');
    const saveError = page.locator('[data-testid="developer-ct-detail-error"]');
    const frError = page.locator('[data-testid="developer-ct-fr-error"]');

    async function rowInputs() {
      return page.locator('[data-testid^="developer-ct-fr-readonly-input-"]');
    }

    async function clearRows() {
      const inputs = await rowInputs();
      while ((await inputs.count()) > 0) {
        await page.locator('[data-testid="developer-ct-fr-readonly-remove-0"]').click();
      }
    }

    async function saveFieldRules() {
      const putRespPromise = page.waitForResponse(
        (res) =>
          res.request().method() === "PUT" && /\/ruleExpressions(?:\?|$)/.test(res.url()),
        { timeout: 20_000 },
      );
      await saveBtn.click();
      const putRes = await putRespPromise;
      await expect(notice.or(saveError).or(frError).first()).toBeVisible({ timeout: 20_000 });
      if (await saveError.isVisible()) {
        throw new Error(
          `Save failed: ${(await saveError.innerText()).trim()} PUT ${putRes.status()}`,
        );
      }
      if (await frError.isVisible()) {
        throw new Error(`Field-rule save failed: ${(await frError.innerText()).trim()}`);
      }
      expect(putRes.status(), `PUT ruleExpressions HTTP ${putRes.status()}`).toBe(200);
      await expect(notice).toContainText(/saved/i);
      await expect(status).toHaveAttribute("title", "Not locked");
    }

    function unwrapRules(raw) {
      const rules = Array.isArray(raw)
        ? raw
        : raw && raw.ContentTypeFieldRule
          ? [].concat(raw.ContentTypeFieldRule)
          : raw
            ? [raw]
            : [];
      return rules;
    }

    await expect(lockBtn).toBeEnabled({ timeout: 30_000 });
    await lockBtn.click();
    await expect(status).toHaveAttribute("title", /Locked by/i, { timeout: 20_000 });
    await expect(addBtn).toBeEnabled();

    const initialValues = [];
    for (const input of await (await rowInputs()).all()) {
      initialValues.push(await input.inputValue());
    }

    try {
      await clearRows();
      await addBtn.click();
      await page.locator('[data-testid="developer-ct-fr-readonly-input-0"]').fill("sys_workflowid = 5");
      await addBtn.click();
      await page.locator('[data-testid="developer-ct-fr-readonly-input-1"]').fill("ref:badRule");
      await expect(page.locator('[data-testid="developer-ct-fr-readonly-error-1"]')).toContainText(
        /reference/i,
      );
      await page
        .locator('[data-testid="developer-ct-fr-readonly-input-1"]')
        .fill("sys_communityid = 10");
      await expect(page.locator('[data-testid="developer-ct-fr-readonly-error-1"]')).toHaveCount(0);
      await addBtn.click();
      await page.locator('[data-testid="developer-ct-fr-readonly-input-2"]').fill(`ext:${extFqn}`);

      // Reorder: extension row moves up twice, then remove the workflow row.
      await page.locator('[data-testid="developer-ct-fr-readonly-up-2"]').click();
      await page.locator('[data-testid="developer-ct-fr-readonly-up-1"]').click();
      await expect(page.locator('[data-testid="developer-ct-fr-readonly-input-0"]')).toHaveValue(
        `ext:${extFqn}`,
      );
      await expect(page.locator('[data-testid="developer-ct-fr-readonly-input-1"]')).toHaveValue(
        "sys_workflowid = 5",
      );
      await page.locator('[data-testid="developer-ct-fr-readonly-remove-1"]').click();
      await expect(page.locator('[data-testid="developer-ct-fr-readonly-input-0"]')).toHaveValue(
        `ext:${extFqn}`,
      );
      await expect(page.locator('[data-testid="developer-ct-fr-readonly-input-1"]')).toHaveValue(
        "sys_communityid = 10",
      );

      await saveFieldRules();

      const after = await getRuleExpressions(page, typeName, fieldName);
      const afterRules = unwrapRules(after.readOnlyRules ?? after.ReadOnlyRules);
      expect(afterRules.length, `GET readOnlyRules ${JSON.stringify(afterRules)}`).toBe(2);
      expect(afterRules[0].type).toBe("extension");
      expect(String(afterRules[0].extension || "")).toContain("sys_ToUpperCase");
      expect(afterRules[1].type).toBe("conditional");
      const conds = Array.isArray(afterRules[1].conditionals)
        ? afterRules[1].conditionals
        : afterRules[1].conditionals
          ? [afterRules[1].conditionals]
          : [];
      expect(String(conds[0]?.variable)).toBe("sys_communityid");
      expect(String(conds[0]?.value)).toBe("10");

      // Re-lock and restore the initial read-only rows so the suite leaves no residue.
      await lockBtn.click();
      await expect(status).toHaveAttribute("title", /Locked by/i, { timeout: 20_000 });
      await clearRows();
      for (let i = 0; i < initialValues.length; i++) {
        await addBtn.click();
        if (initialValues[i]) {
          await page.locator(`[data-testid="developer-ct-fr-readonly-input-${i}"]`).fill(initialValues[i]);
        }
      }
      await saveFieldRules();

      const restored = await getRuleExpressions(page, typeName, fieldName);
      const restoredRules = unwrapRules(restored.readOnlyRules ?? restored.ReadOnlyRules);
      expect(restoredRules.length, "GET readOnlyRules restored length").toBe(initialValues.length);

      await expect(addBtn).toBeDisabled();
    } finally {
      await releaseDesignLock(page);
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Admin lock, set and clear apply-when, GET round-trip (#4446)", async ({ page }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    const applyMarker = "#4446-apply-when";

    await loginAsAdmin(page);
    await openContentTypeDetail(
      page,
      /percSimpleTextAsset|percFileAsset|percRawHtmlAsset|percPage/,
    );

    const typeName = (
      await page.locator('[data-testid="developer-ct-detail-name"]').innerText()
    ).trim();
    expect(typeName.length, "detail name for GET").toBeGreaterThan(0);

    const fieldSelect = page.locator('[data-testid="developer-ct-fr-field"]');
    await expect(fieldSelect).toBeVisible({ timeout: 20_000 });
    const fieldName = (await fieldSelect.inputValue()) || "sys_title";

    const applyWhen = page.locator('textarea[data-testid="developer-ct-fr-apply-when"]');
    const validation = page.locator('textarea[data-testid="developer-ct-fr-validation"]');
    await expect(applyWhen).toBeVisible();
    await expect(page.locator('[data-testid="developer-ct-fr-loading"]')).toHaveCount(0, {
      timeout: 20_000,
    });

    const lockBtn = page.locator('[data-testid="developer-ct-lock-edit"]');
    const saveBtn = page.locator('[data-testid="developer-ct-lock-save"]');
    const unlockBtn = page.locator('[data-testid="developer-ct-lock-cancel"]');
    const status = page.locator('[data-testid="developer-ct-lock-icon"]');
    const notice = page.locator('[data-testid="developer-ct-detail-notice"]');
    const saveError = page.locator('[data-testid="developer-ct-detail-error"]');
    const frError = page.locator('[data-testid="developer-ct-fr-error"]');

    await expect(lockBtn).toBeEnabled({ timeout: 30_000 });
    const lockResponsePromise = page.waitForResponse(
      (r) => r.request().method() === "POST" && /\/contenttypes\/[^/]+\/lock(?:\?|$)/.test(r.url()),
      { timeout: 20_000 },
    );
    await lockBtn.click();
    const lockRes = await lockResponsePromise;
    if (!lockRes.ok()) {
      const body = await lockRes.text();
      throw new Error(`Lock HTTP ${lockRes.status()} ${body}`);
    }
    await expect(status).toHaveAttribute("title", /Locked by/i, { timeout: 20_000 });
    await expect(applyWhen).toBeEnabled();

    const originalApply = await applyWhen.inputValue();
    const originalValidation = await validation.inputValue();
    try {
      const validationLine = originalValidation.trim()
        ? originalValidation
        : `${fieldName} <> ""`;
      await validation.fill(validationLine);
      await applyWhen.click();
      await applyWhen.fill(`${fieldName} <> "${applyMarker}"`);
      await expect(applyWhen).toHaveValue(new RegExp(applyMarker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
      await expect(saveBtn).toBeEnabled();

      const putRespPromise = page.waitForResponse(
        (res) =>
          res.request().method() === "PUT" && /\/ruleExpressions(?:\?|$)/.test(res.url()),
        { timeout: 20_000 },
      );
      await saveBtn.click();
      const putRes = await putRespPromise;
      let putPayload = "";
      try {
        putPayload = JSON.stringify(await putRes.json());
      } catch {
        putPayload = await putRes.text();
      }
      await expect(notice.or(saveError).or(frError).first()).toBeVisible({ timeout: 20_000 });
      if (await saveError.isVisible()) {
        throw new Error(
          `Save failed: ${(await saveError.innerText()).trim()} PUT ${putRes.status()}`,
        );
      }
      if (await frError.isVisible()) {
        throw new Error(`Apply-when save failed: ${(await frError.innerText()).trim()}`);
      }
      expect(putRes.status(), `PUT ruleExpressions HTTP ${putRes.status()}`).toBe(200);
      await expect(notice).toContainText(/saved/i);
      // Save persists and releases the lock (#8000).
      await expect(status).toHaveAttribute("title", "Not locked");

      const after = await getRuleExpressions(page, typeName, fieldName);
      expect(
        putPayload.includes(applyMarker) || JSON.stringify(after).includes(applyMarker),
        `PUT/GET should mention marker; PUT=${putPayload} GET=${JSON.stringify(after)}`,
      ).toBe(true);
      const applyRaw = after.applyWhen ?? after.ApplyWhen;
      const applyRules = Array.isArray(applyRaw)
        ? applyRaw
        : applyRaw && applyRaw.ContentTypeFieldRule
          ? [].concat(applyRaw.ContentTypeFieldRule)
          : applyRaw
            ? [applyRaw]
            : [];
      const applyValues = [];
      for (const rule of applyRules) {
        const conds = Array.isArray(rule.conditionals)
          ? rule.conditionals
          : rule.conditionals
            ? [rule.conditionals]
            : [];
        for (const c of conds) {
          if (c && c.value != null) {
            applyValues.push(String(c.value));
          }
        }
      }
      if (after.applyWhenExpression) {
        applyValues.push(String(after.applyWhenExpression));
      }
      expect(
        applyValues.some((v) => v.includes(applyMarker)),
        `GET applyWhen should include marker ${applyMarker}; got ${JSON.stringify(after.applyWhen)}`,
      ).toBe(true);

      // Save releases the lock (#8000) — re-acquire before editing.
      await lockBtn.click();
      await expect(status).toHaveAttribute("title", /Locked by/i, { timeout: 20_000 });
      await applyWhen.fill("");
      await expect(saveBtn).toBeEnabled();
      await saveBtn.click();
      await expect(notice.or(saveError).or(frError).first()).toBeVisible({ timeout: 20_000 });
      if (await saveError.isVisible()) {
        throw new Error(`Clear apply-when save failed: ${(await saveError.innerText()).trim()}`);
      }
      if (await frError.isVisible()) {
        throw new Error(`Clear apply-when field-rule failed: ${(await frError.innerText()).trim()}`);
      }
      await expect(notice).toContainText(/saved/i);

      const cleared = await getRuleExpressions(page, typeName, fieldName);
      const clearedRules = Array.isArray(cleared.applyWhen)
        ? cleared.applyWhen
        : cleared.applyWhen
          ? [cleared.applyWhen]
          : [];
      expect(clearedRules.length, "GET applyWhen after clear must be empty").toBe(0);

      // Restore only when the clear save changed something from the original state.
      if (originalValidation !== validationLine || originalApply) {
        // Save releases the lock (#8000) — re-acquire before editing.
        await lockBtn.click();
        await expect(status).toHaveAttribute("title", /Locked by/i, { timeout: 20_000 });
        await validation.fill(originalValidation);
        await applyWhen.fill(originalApply);
        await expect(saveBtn).toBeEnabled();
        await saveBtn.click();
        await expect(notice.or(saveError).or(frError).first()).toBeVisible({ timeout: 20_000 });
        if (await saveError.isVisible()) {
          throw new Error(
            `Restore apply-when save failed: ${(await saveError.innerText()).trim()}`,
          );
        }
        if (await frError.isVisible()) {
          throw new Error(
            `Restore apply-when field-rule failed: ${(await frError.innerText()).trim()}`,
          );
        }
      }

      // Save already released the lock (#8000) — already unlocked.
      await expect(status).toHaveAttribute("title", "Not locked", { timeout: 20_000 });
      await expect(applyWhen).toBeDisabled();
    } finally {
      await releaseDesignLock(page);
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
