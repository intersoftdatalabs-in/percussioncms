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
 * Developer Shared Fields field-level rule expressions (#8211 / CD-15 / parent #1690).
 *
 * A trial group + field is created through same-origin REST, then the SPA proves unlocked rule
 * editors stay disabled, Lock enables editing validation/visibility/read-only/input/output
 * expressions, Save PUTs .../sharedfields/{group}/fields/{field}/ruleExpressions, reload shows the
 * persisted expressions, and GET reflects them. The trial group is deleted in cleanup.
 *
 * Surface:
 *   npm run test:surface -- --path tests/developer-shared-fields-field-rules.spec.js
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function developerSharedFieldsUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "shared-fields",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function uniqueSuffix() {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/g, "").slice(-4);
  const b = Math.random().toString(36).replace(/[^a-z0-9]/g, "").slice(2, 6);
  return `${a}${b}`.slice(0, 8) || "x";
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

async function inPageJson(page, path, method, body) {
  return page.evaluate(
    async ({ path: url, method: httpMethod, body: payload }) => {
      const tokenObj = window.OWASP_CSRFTOKEN;
      const metaToken = document.querySelector('meta[name="_csrf"]');
      const metaHeader = document.querySelector('meta[name="_csrf_header"]');
      const token = (tokenObj && tokenObj.token) || (metaToken && metaToken.content) || "";
      const headerName = (metaHeader && metaHeader.content) || "OWASP-CSRFTOKEN";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers[headerName] = token;
      }
      const res = await fetch(url, {
        method: httpMethod,
        credentials: "same-origin",
        headers,
        body: payload === undefined ? undefined : JSON.stringify(payload),
      });
      const text = await res.text();
      return { status: res.status, text };
    },
    { path, method, body },
  );
}

async function openSharedFieldsCatalog(page) {
  await page.goto(developerSharedFieldsUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="developer-sf-new"]')).toBeVisible({
    timeout: 20_000,
  });
}

test.describe("Developer shared field rule expressions (#8211 / CD-15)", () => {
  test("lock guard, edit expressions, save, reload and GET reflect", async ({ page }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    const suffix = uniqueSuffix();
    const groupName = `qa8211${suffix}`;
    const fieldName = `qa8211f${suffix}`;
    const groupPath = `/Rhythmyx/services/sharedfields/${encodeURIComponent(groupName)}`;
    const rulePath = `${groupPath}/fields/${encodeURIComponent(fieldName)}/ruleExpressions`;

    await loginAsAdmin(page);
    await openSharedFieldsCatalog(page);

    try {
      const created = await inPageJson(page, "/Rhythmyx/services/sharedfields", "POST", {
        SharedFieldGroupDetail: { name: groupName, filename: `${groupName}.xml` },
      });
      expect(created.status, `create group: ${created.text.slice(0, 200)}`).toBe(200);
      const added = await inPageJson(page, `${groupPath}/fields`, "POST", {
        SharedField: { name: fieldName, dataType: "text" },
      });
      expect(added.status, `add field: ${added.text.slice(0, 200)}`).toBe(200);

      await openSharedFieldsCatalog(page);
      await page
        .locator(`[data-testid="developer-sf-open"][data-sf-name="${groupName}"]`)
        .click();
      await expect(page.locator('[data-testid="developer-sf-fr-field"]')).toBeVisible({
        timeout: 20_000,
      });
      await page.locator('[data-testid="developer-sf-fr-field"]').selectOption(fieldName);
      await expect(page.locator('[data-testid="developer-sf-fr-loading"]')).toHaveCount(0, {
        timeout: 20_000,
      });

      // Lock/edit guard: editors stay disabled until Edit.
      const validation = page.locator('[data-testid="developer-sf-fr-validation"]');
      await expect(validation).toBeDisabled();
      await expect(page.locator('[data-testid="developer-sf-fr-visibility"]')).toBeDisabled();
      await expect(page.locator('[data-testid="developer-sf-fr-input"]')).toBeDisabled();
      await expect(page.locator('[data-testid="developer-sf-fr-output"]')).toBeDisabled();
      await expect(page.locator('[data-testid="developer-sf-fr-readonly-add"]')).toBeDisabled();

      await page.locator('[data-testid="developer-sf-lock-edit"]').click();
      await expect(validation).toBeEnabled();
      await validation.fill('sys_title <> "8211"');
      await page
        .locator('[data-testid="developer-sf-fr-visibility"]')
        .fill("sys_workflowid = 5");
      await page.locator('[data-testid="developer-sf-fr-readonly-add"]').click();
      await page
        .locator('[data-testid="developer-sf-fr-readonly-input-0"]')
        .fill("sys_communityid = 10");
      await page
        .locator('[data-testid="developer-sf-fr-input"]')
        .fill("Java/global/percussion/generic/sys_ToUpperCase | sys_title");
      await page
        .locator('[data-testid="developer-sf-fr-output"]')
        .fill("Java/global/percussion/generic/sys_ToLowerCase");

      const putPromise = page.waitForResponse(
        (res) => res.request().method() === "PUT" && /\/ruleExpressions(?:\?|$)/.test(res.url()),
        { timeout: 20_000 },
      );
      await page.locator('[data-testid="developer-sf-lock-save"]').click();
      const putRes = await putPromise;
      expect(putRes.status(), `PUT ruleExpressions HTTP ${putRes.status()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-sf-editor-notice"]')).toBeVisible({
        timeout: 20_000,
      });

      const got = await inPageJson(page, rulePath, "GET");
      expect(got.status, `GET ruleExpressions: ${got.text.slice(0, 200)}`).toBe(200);
      const env = unwrapRuleExpressions(JSON.parse(got.text));
      expect(JSON.stringify(env.validation || [])).toContain("8211");
      expect(JSON.stringify(env.visibility || [])).toContain("sys_workflowid");
      expect(JSON.stringify(env.readOnlyRules || [])).toContain("sys_communityid");
      expect(JSON.stringify(env.inputTranslation || [])).toContain("sys_ToUpperCase");
      expect(JSON.stringify(env.outputTranslation || [])).toContain("sys_ToLowerCase");

      // Reload persistence: back to catalog, reopen group, rules read back.
      await page.locator('[data-testid="developer-sf-back"]').click();
      await page
        .locator(`[data-testid="developer-sf-open"][data-sf-name="${groupName}"]`)
        .click();
      await expect(page.locator('[data-testid="developer-sf-fr-field"]')).toBeVisible({
        timeout: 20_000,
      });
      await page.locator('[data-testid="developer-sf-fr-field"]').selectOption(fieldName);
      await expect(page.locator('[data-testid="developer-sf-fr-validation"]')).toHaveValue(
        "sys_title <> 8211",
        { timeout: 20_000 },
      );
      await expect(page.locator('[data-testid="developer-sf-fr-readonly-input-0"]')).toHaveValue(
        "sys_communityid = 10",
      );
      await expect(page.locator('[data-testid="developer-sf-fr-validation"]')).toBeDisabled();
    } finally {
      // Cleanup: delete the trial group (removes its field).
      await inPageJson(page, groupPath, "DELETE");
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
