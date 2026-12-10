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
 * Developer Templates — bindings-row keyboard path (#7425 / parent #1690;
 * mirrors slot #6713 / roles #6905 + content-type add #7391).
 *
 * Binding rows are client-side drafts until Save template: "Add binding"
 * moves focus to the new row's variable input, Escape in a row reverts that
 * row to the stored (server) values, Escape on a never-saved row discards
 * the row, and Remove returns focus to the Add binding button. None of
 * these fire a template PUT — only Save template writes.
 *
 *   npm run test:surface -- --path tests/developer-template-binding-rows-keyboard.spec.js
 *
 * QA mode: perc-devctl qa-up → qa-health → TEST_CMS_URL → test:surface → qa-down.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const SOURCE = "<p>qa7425</p>";
const STORED_VAR = "$qa7425";

function developerTemplatesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "templates",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function uniqueTemplateName() {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/g, "").slice(-4);
  const b = Math.random().toString(36).replace(/[^a-z0-9]/g, "").slice(2, 6);
  return `qa7425${`${a}${b}`.slice(0, 8) || "x"}`;
}

function templateUrl(name) {
  return `${BASE_URL}/Rhythmyx/services/templates/${encodeURIComponent(name)}`;
}

function attachConsole(page) {
  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(String(err && err.message ? err.message : err));
  });
  return { consoleErrors, pageErrors };
}

function assertClean(consoleErrors, pageErrors) {
  expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
  const unexpected = consoleErrors.filter((text) => {
    if (
      /Failed to load resource: the server responded with a status of (400|403|409)/.test(text)
    ) {
      return false;
    }
    if (/Failed to load resource: the server responded with a status of 404/.test(text)) {
      return false;
    }
    if (/rx_resources\/css\/(?:bootstrap|googleFonts)/.test(text)) {
      return false;
    }
    if (/favicon/i.test(text)) {
      return false;
    }
    return true;
  });
  expect(unexpected, `console error: ${unexpected.join(" | ")}`).toEqual([]);
}

function isTemplateWrite(request) {
  if (request.method() !== "PUT") return false;
  const path = request.url().split("?")[0];
  return /\/services\/templates\/[^/]+$/.test(path);
}

async function createTemplate(page, name) {
  const created = await page.request.post(`${BASE_URL}/Rhythmyx/services/templates`, {
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    data: {
      TemplateDetail: {
        name,
        label: `${name} label`,
        description: "Folder list",
        templateSource: SOURCE,
      },
    },
  });
  const createdText = await created.text();
  expect(created.ok(), `create template HTTP ${created.status()} ${createdText}`).toBeTruthy();
}

async function deleteTemplate(page, name) {
  if (!name) return;
  await page.request.post(`${templateUrl(name)}/lock`);
  await page.request.put(templateUrl(name), {
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    data: { TemplateDetail: { associatedContentTypes: [] } },
  });
  await page.request.post(`${templateUrl(name)}/unlock`);
  await page.request.delete(templateUrl(name));
}

async function openTemplates(page) {
  await page.goto(developerTemplatesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-tpl-panel"]');
  const empty = page.locator('[data-testid="developer-tpl-empty"]');
  const listError = page.locator('[data-testid="developer-tpl-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer templates catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
}

async function openTemplate(page, name) {
  const row = page.locator(`[data-tpl-name="${name}"]`).first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  const openBtn = row.locator('button[aria-label^="Open "]');
  if (await openBtn.count()) {
    await openBtn.click();
  } else {
    await row.click();
  }
  await expect(page.locator('[data-testid="developer-tpl-detail"]')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('[data-testid="developer-tpl-detail-name"]')).toHaveText(name);
  await page.locator('[data-testid="developer-tpl-tab-bindings"]').click();
}

async function lockTemplate(page) {
  const lockBtn = page.locator('[data-testid="developer-tpl-lock-edit"]');
  const status = page.locator('[data-testid="developer-tpl-lock-icon"]');
  const waitLock = () =>
    page.waitForResponse(
      (res) =>
        res.request().method() === "POST" && /\/templates\/[^/?]+\/lock(?:\?|$)/.test(res.url()),
      { timeout: 20_000 },
    );
  let lockWait = waitLock();
  await lockBtn.click();
  let lockHttp = await lockWait;
  if (lockHttp.status() === 409) {
    const name = (await page.locator('[data-testid="developer-tpl-detail-name"]').innerText()).trim();
    await page.request.post(`${templateUrl(name)}/unlock`);
    lockWait = waitLock();
    await lockBtn.click();
    lockHttp = await lockWait;
  }
  expect(lockHttp.status(), `lock HTTP ${lockHttp.status()}`).toBe(200);
  await expect(status).toHaveAttribute("title", /Locked by/i, { timeout: 20_000 });
}

test.describe("Developer template bindings-row keyboard path (#7425)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(180_000);
    await loginAsAdmin(page);
  });

  test("Add autofocuses the new row and Escape discards it without writing", async ({ page }) => {
    const { consoleErrors, pageErrors } = attachConsole(page);
    const name = uniqueTemplateName();
    try {
      await createTemplate(page, name);
      await openTemplates(page);
      await openTemplate(page, name);

      const writes = [];
      page.on("request", (request) => {
        if (isTemplateWrite(request)) {
          writes.push(request.url());
        }
      });

      await page.locator('[data-testid="developer-tpl-binding-add"]').click();
      const varInput = page.locator('[data-testid="developer-tpl-binding-var-0"]');
      await expect(varInput).toBeFocused();
      await varInput.fill("$draft");
      await varInput.press("Escape");
      await expect(page.locator('[data-testid="developer-tpl-binding-row-0"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="developer-tpl-binding-add"]')).toBeFocused();
      expect(writes, "Escape must not update the template").toEqual([]);
      await page.screenshot({ path: `test-results/live-proof-7425-tpl-binding-add-escape.png` });
    } finally {
      await deleteTemplate(page, name);
    }
    assertClean(consoleErrors, pageErrors);
  });

  test("Escape reverts a stored row without writing", async ({ page }) => {
    const { consoleErrors, pageErrors } = attachConsole(page);
    const name = uniqueTemplateName();
    try {
      await createTemplate(page, name);
      await openTemplates(page);
      await openTemplate(page, name);
      await lockTemplate(page);

      const writes = [];
      page.on("request", (request) => {
        if (isTemplateWrite(request)) {
          writes.push(request.url());
        }
      });

      // Store one row via Save template (the only writer).
      await page.locator('[data-testid="developer-tpl-binding-add"]').click();
      await page.locator('[data-testid="developer-tpl-binding-var-0"]').fill(STORED_VAR);
      await page.locator('[data-testid="developer-tpl-binding-expr-0"]').fill("1");
      const saved = page.waitForResponse((response) => isTemplateWrite(response.request()));
      await page.locator('[data-testid="developer-tpl-lock-save"]').click();
      const saveResponse = await saved;
      expect(saveResponse.status(), await saveResponse.text()).toBe(200);
      const writesAfterSave = writes.length;
      expect(writesAfterSave).toBeGreaterThan(0);

      // Save releases the lock; re-acquire Edit before editing the binding row.
      await lockTemplate(page);
      // Escape discards the draft edit and restores the stored values.
      const varInput = page.locator('[data-testid="developer-tpl-binding-var-0"]');
      await varInput.fill("$edited");
      await varInput.press("Escape");
      await expect(varInput).toHaveValue(STORED_VAR);
      await expect(page.locator('[data-testid="developer-tpl-binding-expr-0"]')).toHaveValue("1");
      expect(writes.length, "Escape must not update the template").toBe(writesAfterSave);

      // Same for the expression cell.
      const exprInput = page.locator('[data-testid="developer-tpl-binding-expr-0"]');
      await exprInput.fill("edited");
      await exprInput.press("Escape");
      await expect(exprInput).toHaveValue("1");
      expect(writes.length, "Escape must not update the template").toBe(writesAfterSave);
      await page.screenshot({ path: `test-results/live-proof-7425-tpl-binding-row-escape.png` });
    } finally {
      await deleteTemplate(page, name);
    }
    assertClean(consoleErrors, pageErrors);
  });

  test("Remove returns focus to the Add binding button without writing", async ({ page }) => {
    const { consoleErrors, pageErrors } = attachConsole(page);
    const name = uniqueTemplateName();
    try {
      await createTemplate(page, name);
      await openTemplates(page);
      await openTemplate(page, name);

      const writes = [];
      page.on("request", (request) => {
        if (isTemplateWrite(request)) {
          writes.push(request.url());
        }
      });

      await page.locator('[data-testid="developer-tpl-binding-add"]').click();
      await expect(page.locator('[data-testid="developer-tpl-binding-var-0"]')).toBeFocused();
      await page.locator('[data-testid="developer-tpl-binding-remove-0"]').click();
      await expect(page.locator('[data-testid="developer-tpl-binding-row-0"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="developer-tpl-binding-add"]')).toBeFocused();
      expect(writes, "Remove stages locally; only Save writes").toEqual([]);
      await page.screenshot({ path: `test-results/live-proof-7425-tpl-binding-remove-focus.png` });
    } finally {
      await deleteTemplate(page, name);
    }
    assertClean(consoleErrors, pageErrors);
  });

  test("Escape after a sibling removal reverts the surviving row to its own stored values", async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachConsole(page);
    const name = uniqueTemplateName();
    try {
      await createTemplate(page, name);
      await openTemplates(page);
      await openTemplate(page, name);
      await lockTemplate(page);

      const writes = [];
      page.on("request", (request) => {
        if (isTemplateWrite(request)) {
          writes.push(request.url());
        }
      });

      // Store two rows via Save template (the only writer).
      await page.locator('[data-testid="developer-tpl-binding-add"]').click();
      await page.locator('[data-testid="developer-tpl-binding-var-0"]').fill("$rowA");
      await page.locator('[data-testid="developer-tpl-binding-expr-0"]').fill("1");
      await page.locator('[data-testid="developer-tpl-binding-add"]').click();
      await page.locator('[data-testid="developer-tpl-binding-var-1"]').fill("$rowB");
      await page.locator('[data-testid="developer-tpl-binding-expr-1"]').fill("2");
      const saved = page.waitForResponse((response) => isTemplateWrite(response.request()));
      await page.locator('[data-testid="developer-tpl-lock-save"]').click();
      const saveResponse = await saved;
      expect(saveResponse.status(), await saveResponse.text()).toBe(200);
      const writesAfterSave = writes.length;
      expect(writesAfterSave).toBeGreaterThan(0);

      // Save releases the lock; re-acquire Edit before removing/editing rows.
      await lockTemplate(page);
      // Remove the first stored row without saving, then Escape in the
      // survivor: it must revert to its own ($rowB) stored values and
      // focus must return to Add — never to the next row's Remove.
      await page.locator('[data-testid="developer-tpl-binding-remove-0"]').click();
      await expect(page.locator('[data-testid="developer-tpl-binding-var-0"]')).toHaveValue(
        "$rowB",
      );
      await expect(page.locator('[data-testid="developer-tpl-binding-add"]')).toBeFocused();
      const survivor = page.locator('[data-testid="developer-tpl-binding-var-0"]');
      await survivor.fill("$edited");
      await survivor.press("Escape");
      await expect(survivor).toHaveValue("$rowB");
      await expect(page.locator('[data-testid="developer-tpl-binding-expr-0"]')).toHaveValue("2");
      expect(writes.length, "Escape must not update the template").toBe(writesAfterSave);
      await page.screenshot({ path: `test-results/live-proof-7425-tpl-binding-sibling-escape.png` });
    } finally {
      await deleteTemplate(page, name);
    }
    assertClean(consoleErrors, pageErrors);
  });
});
