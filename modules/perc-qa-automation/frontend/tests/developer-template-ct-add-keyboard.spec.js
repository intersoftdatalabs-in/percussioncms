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
 * Developer Templates — content-type add input keyboard path (#7391 / parent #1690).
 *
 * The content-type add input stages on Enter (client-side until Save template).
 * Escape clears the new content-type name draft (no staging, no error left
 * showing) and returns focus to the add input so a replacement name can be
 * typed immediately. Enter behavior is unchanged (regression-covered here).
 *
 *   npm run test:surface -- --path tests/developer-template-ct-add-keyboard.spec.js
 *
 * QA mode: perc-devctl qa-up → qa-health → TEST_CMS_URL → test:surface → qa-down.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const SOURCE = "<p>qa7391</p>";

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
  return `qa7391${`${a}${b}`.slice(0, 8) || "x"}`;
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
  await page.locator('[data-testid="developer-tpl-tab-content-types"]').click();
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

test.describe("Developer template content-type add keyboard path (#7391)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(180_000);
    await loginAsAdmin(page);
  });

  test("Escape clears the draft, stages nothing, keeps focus on the add input", async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachConsole(page);
    const name = uniqueTemplateName();
    try {
      await createTemplate(page, name);
      await openTemplates(page);
      await openTemplate(page, name);
      await lockTemplate(page);

      const ctInput = page.locator('[data-testid="developer-tpl-ct-input"]');
      await ctInput.click();
      await ctInput.fill("stale-draft");
      await ctInput.press("Escape");
      await expect(ctInput).toHaveValue("");
      await expect(ctInput).toBeFocused();
      // Nothing staged: no row appeared and the empty state stays.
      await expect(page.locator('[data-testid="developer-tpl-ct-row-0"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="developer-tpl-ct-empty"]')).toBeVisible();
      await expect(page.locator('[data-testid="developer-tpl-ct-error"]')).toHaveCount(0);
      await page.screenshot({ path: `test-results/live-proof-7391-tpl-ct-add-keyboard.png` });
    } finally {
      await deleteTemplate(page, name);
    }
    assertClean(consoleErrors, pageErrors);
  });

  test("Enter still stages the draft (regression)", async ({ page }) => {
    const { consoleErrors, pageErrors } = attachConsole(page);
    const name = uniqueTemplateName();
    try {
      await createTemplate(page, name);
      await openTemplates(page);
      await openTemplate(page, name);
      await lockTemplate(page);

      const ctInput = page.locator('[data-testid="developer-tpl-ct-input"]');
      await ctInput.click();
      await ctInput.fill("percImage");
      await ctInput.press("Enter");
      await expect(page.locator('[data-testid="developer-tpl-ct-name-0"]')).toHaveText(
        "percImage",
      );
      await expect(ctInput).toHaveValue("");
    } finally {
      await deleteTemplate(page, name);
    }
    assertClean(consoleErrors, pageErrors);
  });
});
