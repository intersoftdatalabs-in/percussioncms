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
 * Developer System Def field-level rule expressions (#8211 / CD-16 / parent #1690).
 *
 * REST creates a unique trial field, the SPA edits validation/visibility/read-only/input/output
 * expressions, Save field rules PUTs .../systemdef/fields/{field}/ruleExpressions, reload and GET
 * reflect persistence, then REST deletes the trial field.
 *
 * Surface:
 *   npm run test:surface -- --path tests/developer-system-def-field-rules.spec.js
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL, adminBasicAuthHeaders } = require("./helpers/auth");

function developerSystemDefUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "system-def",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function uniqueFieldName() {
  const suffix = Date.now().toString(36).replace(/[^a-z0-9]/g, "").slice(-8);
  return `qa8211${suffix}`;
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

function unwrapRuleExpressions(payload) {
  if (payload == null || typeof payload !== "object") {
    return {};
  }
  return payload.ContentTypeFieldRuleExpressions || payload.contentTypeFieldRuleExpressions || payload;
}

async function openSystemDefPanel(page) {
  await page.goto(developerSystemDefUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-sys-panel"]');
  const listError = page.locator('[data-testid="developer-sys-error"]');
  await expect(panel.or(listError).first()).toBeVisible({ timeout: 30_000 });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer system def catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
}

test.describe("Developer system-def rule expressions (#8211 / CD-16)", () => {
  test("edit expressions, save field rules, reload, GET reflects", async ({ page, request }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    const fieldName = uniqueFieldName();
    const headers = {
      ...adminBasicAuthHeaders(),
      Accept: "application/json",
      "Content-Type": "application/json",
    };
    const base = `${BASE_URL}/Rhythmyx/services/systemdef`;

    await loginAsAdmin(page);

    try {
      const added = await request.post(`${base}/fields`, {
        headers,
        data: { SystemDefField: { name: fieldName, searchable: true } },
      });
      expect(added.status(), `POST ${base}/fields ${fieldName}`).toBe(200);

      await openSystemDefPanel(page);
      const fieldSelect = page.locator('[data-testid="developer-sys-fr-field"]');
      await expect(fieldSelect).toBeVisible({ timeout: 20_000 });
      await fieldSelect.selectOption(fieldName);
      await expect(page.locator('[data-testid="developer-sys-fr-loading"]')).toHaveCount(0, {
        timeout: 20_000,
      });

      const validation = page.locator('[data-testid="developer-sys-fr-validation"]');
      await expect(validation).toBeEnabled();
      await validation.fill('sys_title <> "8211"');
      await page
        .locator('[data-testid="developer-sys-fr-visibility"]')
        .fill("sys_workflowid = 5");
      await page.locator('[data-testid="developer-sys-fr-readonly-add"]').click();
      await page
        .locator('[data-testid="developer-sys-fr-readonly-input-0"]')
        .fill("sys_communityid = 10");
      await page
        .locator('[data-testid="developer-sys-fr-input"]')
        .fill("Java/global/percussion/generic/sys_ToUpperCase | sys_title");
      await page
        .locator('[data-testid="developer-sys-fr-output"]')
        .fill("Java/global/percussion/generic/sys_ToLowerCase");

      const saveBtn = page.locator('[data-testid="developer-sys-fr-save"]');
      await expect(saveBtn).toBeEnabled();
      const putPromise = page.waitForResponse(
        (res) => res.request().method() === "PUT" && /\/ruleExpressions(?:\?|$)/.test(res.url()),
        { timeout: 20_000 },
      );
      await saveBtn.click();
      const putRes = await putPromise;
      expect(putRes.status(), `PUT ruleExpressions HTTP ${putRes.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-sys-notice"]')).toContainText(
        /rule expressions saved/i,
        { timeout: 20_000 },
      );

      const ruleUrl = `${base}/fields/${encodeURIComponent(fieldName)}/ruleExpressions`;
      const got = await request.get(ruleUrl, { headers });
      expect(got.status(), `GET ${ruleUrl}`).toBe(200);
      const env = unwrapRuleExpressions(await got.json());
      expect(JSON.stringify(env.validation || [])).toContain("8211");
      expect(JSON.stringify(env.visibility || [])).toContain("sys_workflowid");
      expect(JSON.stringify(env.readOnlyRules || [])).toContain("sys_communityid");
      expect(JSON.stringify(env.inputTranslation || [])).toContain("sys_ToUpperCase");
      expect(JSON.stringify(env.outputTranslation || [])).toContain("sys_ToLowerCase");

      // Reload persistence in the SPA.
      await openSystemDefPanel(page);
      const reloadedSelect = page.locator('[data-testid="developer-sys-fr-field"]');
      await expect(reloadedSelect).toBeVisible({ timeout: 20_000 });
      await reloadedSelect.selectOption(fieldName);
      await expect(page.locator('[data-testid="developer-sys-fr-validation"]')).toHaveValue(
        "sys_title <> 8211",
        { timeout: 20_000 },
      );
      await expect(page.locator('[data-testid="developer-sys-fr-readonly-input-0"]')).toHaveValue(
        "sys_communityid = 10",
      );
    } finally {
      await request.delete(`${base}/fields/${encodeURIComponent(fieldName)}`, { headers });
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
