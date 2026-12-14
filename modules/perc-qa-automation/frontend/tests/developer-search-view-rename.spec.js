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
 * Developer Searches / Views / Sites rename (#8125, parent #1690).
 *
 * Admin renames one custom search (POST /services/searches/{name}/rename),
 * one custom view (POST /services/views/{name}/rename), and one Developer
 * site (POST /services/sites/{name}/rename). Catalog and detail show the
 * new name only after the server accepts it. Cancel and invalid names do
 * not call the server. Packaged/system searches and views are covered by
 * unit tests (unavailable chrome); this surface spec stays on custom rows
 * it creates and deletes, leaving no residue.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-search-view-rename.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  confirmDeveloperCatalogDelete,
} = require("./helpers/developer-catalog-confirm");

function developerCatalogUrl(section) {
  const q = new URLSearchParams({
    entry: "developer",
    section,
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function uniqueName(prefix) {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/g, "").slice(-4);
  const b = Math.random().toString(36).replace(/[^a-z0-9]/g, "").slice(2, 6);
  const suffix = `${a}${b}`.slice(0, 8);
  return `${prefix}${suffix || "x"}`;
}

async function openCatalog(page, section, panel, empty, error, create) {
  await page.goto(developerCatalogUrl(section), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panelLoc = page.locator(`[data-testid="${panel}"]`);
  const emptyLoc = page.locator(`[data-testid="${empty}"]`);
  const errorLoc = page.locator(`[data-testid="${error}"]`);
  await expect(panelLoc.or(emptyLoc).or(errorLoc).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await errorLoc.isVisible()) {
    throw new Error(
      `Developer ${section} catalog error: ${(await errorLoc.innerText()).trim()}`,
    );
  }
  await expect(page.locator(`[data-testid="${create}"]`)).toBeVisible();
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

function trackRenamePosts(page, bucket, section) {
  const re = new RegExp(`/${section}/[^/]+/rename(?:\\?|$)`);
  page.on("request", (req) => {
    if (req.method() === "POST" && re.test(req.url())) {
      bucket.push(req.url());
    }
  });
}

async function createSearch(page, name) {
  await page.locator('[data-testid="developer-sr-new"]').click();
  await expect(page.locator('[data-testid="developer-sr-detail"]')).toBeVisible();
  await page.locator('[data-testid="developer-sr-name"]').fill(name);
  await page.locator('[data-testid="developer-sr-create-wizard-next"]').click();
  await page.locator('[data-testid="developer-sr-save"]').click();
  const notice = page.locator('[data-testid="developer-sr-editor-notice"]');
  const saveError = page.locator('[data-testid="developer-sr-detail-error"]');
  await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
  if (await saveError.isVisible()) {
    throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
  }
  await page.locator('[data-testid="developer-sr-back"]').click();
  await expect(page.locator(`[data-sr-name="${name}"]`)).toBeVisible({
    timeout: 20_000,
  });
}

async function createView(page, name) {
  await page.locator('[data-testid="developer-vw-new"]').click();
  await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible();
  await page.locator('[data-testid="developer-vw-name"]').fill(name);
  await page.locator('[data-testid="developer-vw-create-wizard-next"]').click();
  await page.locator('[data-testid="developer-vw-save"]').click();
  const notice = page.locator('[data-testid="developer-vw-editor-notice"]');
  const saveError = page.locator('[data-testid="developer-vw-detail-error"]');
  await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
  if (await saveError.isVisible()) {
    throw new Error(`Create failed: ${(await saveError.innerText()).trim()}`);
  }
  await page.locator('[data-testid="developer-vw-back"]').click();
  await expect(page.locator(`[data-vw-name="${name}"]`)).toBeVisible({
    timeout: 20_000,
  });
}

test.describe("Developer search/view/site rename (#8125)", () => {
  test("custom search rename updates catalog only after success", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    const posts = [];
    trackRenamePosts(page, posts, "searches");
    await loginAsAdmin(page);
    await openCatalog(
      page,
      "searches",
      "developer-sr-panel",
      "developer-sr-empty",
      "developer-sr-error",
      "developer-sr-new",
    );

    const name = uniqueName("qa8125sr");
    const next = uniqueName("qa8125srnew");
    await createSearch(page, name);
    await page.locator(`[data-sr-name="${name}"]`).click();
    await expect(page.locator('[data-testid="developer-sr-rename-name"]')).toBeVisible({
      timeout: 20_000,
    });

    const input = page.locator('[data-testid="developer-sr-rename-name"]');
    const save = page.locator('[data-testid="developer-sr-rename-save"]');
    await expect(save).toBeDisabled();
    await input.fill(`${name} draft`);
    await expect(save).toBeDisabled();
    await expect(page.locator('[data-testid="developer-sr-detail-title"]')).toContainText(
      name,
    );
    await page.locator('[data-testid="developer-sr-rename-cancel"]').click();
    await expect(input).toHaveValue(name);
    expect(posts, `unexpected rename POST: ${posts.join(" | ")}`).toEqual([]);

    await input.fill("   ");
    await expect(save).toBeDisabled();
    expect(posts, `unexpected rename POST: ${posts.join(" | ")}`).toEqual([]);

    await input.fill(next);
    await save.click();
    await expect(page.locator('[data-testid="developer-sr-rename-notice"]')).toBeVisible({
      timeout: 20_000,
    });

    await page.locator('[data-testid="developer-sr-back"]').click();
    await expect(page.locator(`[data-sr-name="${next}"]`)).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(`[data-sr-name="${name}"]`)).toHaveCount(0);
    expect(posts.length).toBeGreaterThan(0);

    await page.locator(`[data-sr-name="${next}"]`).click();
    await expect(page.locator('[data-testid="developer-sr-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-sr-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator(`[data-sr-name="${next}"]`)).toHaveCount(0, {
      timeout: 20_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("custom view rename updates catalog only after success", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    const posts = [];
    trackRenamePosts(page, posts, "views");
    await loginAsAdmin(page);
    await openCatalog(
      page,
      "views",
      "developer-vw-panel",
      "developer-vw-empty",
      "developer-vw-error",
      "developer-vw-new",
    );

    const name = uniqueName("qa8125vw");
    const next = uniqueName("qa8125vwnew");
    await createView(page, name);
    await page.locator(`[data-vw-name="${name}"]`).click();
    await expect(page.locator('[data-testid="developer-vw-rename-name"]')).toBeVisible({
      timeout: 20_000,
    });

    const input = page.locator('[data-testid="developer-vw-rename-name"]');
    const save = page.locator('[data-testid="developer-vw-rename-save"]');
    await expect(save).toBeDisabled();
    await input.fill(`${name} draft`);
    await expect(save).toBeDisabled();
    await page.locator('[data-testid="developer-vw-rename-cancel"]').click();
    await expect(input).toHaveValue(name);
    expect(posts, `unexpected rename POST: ${posts.join(" | ")}`).toEqual([]);

    await input.fill(next);
    await save.click();
    await expect(page.locator('[data-testid="developer-vw-rename-notice"]')).toBeVisible({
      timeout: 20_000,
    });

    await page.locator('[data-testid="developer-vw-back"]').click();
    await expect(page.locator(`[data-vw-name="${next}"]`)).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(`[data-vw-name="${name}"]`)).toHaveCount(0);
    expect(posts.length).toBeGreaterThan(0);

    await page.locator(`[data-vw-name="${next}"]`).click();
    await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible();
    await page.locator('[data-testid="developer-vw-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator(`[data-vw-name="${next}"]`)).toHaveCount(0, {
      timeout: 20_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Developer site rename updates the detail and catalog", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    const posts = [];
    trackRenamePosts(page, posts, "sites");
    await loginAsAdmin(page);
    await openCatalog(
      page,
      "sites",
      "developer-site-panel",
      "developer-site-empty",
      "developer-site-error",
      "developer-site-new",
    );

    const name = uniqueName("qa8125site");
    const next = uniqueName("qa8125sitenew");
    await page.locator('[data-testid="developer-site-new"]').click();
    await expect(page.locator('[data-testid="developer-site-create"]')).toBeVisible();
    await page.locator('[data-testid="developer-site-create-name"]').fill(name);
    await page.locator('[data-testid="developer-site-create-wizard-next"]').click();
    await page
      .locator('[data-testid="developer-site-create-description"]')
      .fill("QA 8125 rename");
    await page.locator('[data-testid="developer-site-create-save"]').click();
    await expect(page.locator('[data-testid="developer-site-detail"]')).toBeVisible({
      timeout: 20_000,
    });

    const input = page.locator('[data-testid="developer-site-rename-name"]');
    await expect(input).toBeVisible();
    const save = page.locator('[data-testid="developer-site-rename-save"]');
    await expect(save).toBeDisabled();
    await input.fill("!!");
    await expect(save).toBeDisabled();
    expect(posts, `unexpected rename POST: ${posts.join(" | ")}`).toEqual([]);

    await input.fill(next);
    await save.click();
    await expect(page.locator('[data-testid="developer-site-rename-notice"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-testid="developer-site-detail-title"]')).toContainText(
      next,
      { timeout: 20_000 },
    );
    expect(posts.length).toBeGreaterThan(0);

    await page.locator('[data-testid="developer-site-back"]').click();
    await expect(page.locator('[data-testid="developer-site-panel"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.locator('[data-testid="developer-site-open"]', { hasText: next }),
    ).toBeVisible({ timeout: 20_000 });

    await page
      .locator('[data-testid="developer-site-open"]', { hasText: next })
      .click();
    await expect(page.locator('[data-testid="developer-site-detail"]')).toBeVisible({
      timeout: 20_000,
    });
    await page.locator('[data-testid="developer-site-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    await expect(page.locator('[data-testid="developer-site-detail"]')).toHaveCount(0, {
      timeout: 20_000,
    });

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
