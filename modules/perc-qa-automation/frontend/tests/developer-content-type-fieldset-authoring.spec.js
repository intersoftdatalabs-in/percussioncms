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
 * Developer Content Types child field-set authoring (#8545 / parent #1690, CD-03).
 *
 * A throwaway type is created over REST, then the Developer Content Types chrome drives the
 * full authoring cycle through the lock-held UI: create a child field set, add a local field into
 * that set, update display metadata (label, error label, repeatability/count), rename the set,
 * reload and confirm persistence, then delete the set and its fields. REST GET checks the wire
 * state after rename and after delete.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-content-type-fieldset-authoring.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { proofScreenshot } = require("./helpers/proof-shot");

function developerContentTypesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "content-types",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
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

async function inPageJson(page, method, path, body) {
  return page.evaluate(
    async ({ method, path, body }) => {
      const tokenObj = window.OWASP_CSRFTOKEN;
      const metaToken = document.querySelector('meta[name="_csrf"]');
      const metaHeader = document.querySelector('meta[name="_csrf_header"]');
      const token = (tokenObj && tokenObj.token) || (metaToken && metaToken.content) || "";
      const headerName = (metaHeader && metaHeader.content) || "OWASP-CSRFTOKEN";
      const headers = { Accept: "application/json" };
      if (token) {
        headers[headerName] = token;
      }
      const init = { method, credentials: "same-origin", headers };
      if (body !== undefined) {
        headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(body);
      }
      const res = await fetch(path, init);
      const text = await res.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch (e) {
        json = null;
      }
      return { status: res.status, json, text: text.slice(0, 500) };
    },
    { method, path, body },
  );
}

function asList(value) {
  if (Array.isArray(value)) {
    return value;
  }
  return value == null ? [] : [value];
}

function unwrapDetail(json) {
  if (json == null || typeof json !== "object") {
    return {};
  }
  return (
    (json.ContentTypeDetail && typeof json.ContentTypeDetail === "object"
      ? json.ContentTypeDetail
      : null) ||
    (json.contentTypeDetail && typeof json.contentTypeDetail === "object"
      ? json.contentTypeDetail
      : null) ||
    json
  );
}

async function openContentTypeDetail(page, typeName) {
  await page.goto(developerContentTypesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({ timeout: 20_000 });
  const row = page
    .locator('[data-testid^="developer-ct-row-"]')
    .filter({ hasText: typeName })
    .first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  const openBtn = row.locator('button[aria-label^="Open "]');
  if (await openBtn.count()) {
    await openBtn.click();
  } else {
    await row.click();
  }
  await expect(page.locator('[data-testid="developer-ct-detail"]')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('[data-testid="developer-ct-lock-edit"]')).toBeEnabled({
    timeout: 30_000,
  });
}

async function lockContentType(page) {
  await page.locator('[data-testid="developer-ct-lock-edit"]').click();
  await expect(page.locator('[data-testid="developer-ct-lock-icon"]')).toHaveAttribute(
    "title",
    /Locked by/i,
    { timeout: 20_000 },
  );
}

test.describe("Developer content type child field-set authoring (#8545)", () => {
  test("create, add child field, update metadata, rename, reload and delete", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    await page.goto(developerContentTypesUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
      timeout: 20_000,
    });

    const typeName = `percqafs${Date.now() % 100000}`;
    const base = `/Rhythmyx/services/contenttypes/${encodeURIComponent(typeName)}`;
    const created = await inPageJson(page, "POST", "/Rhythmyx/services/contenttypes/", {
      ContentTypeDetail: { name: typeName, label: "QA Field Set" },
    });
    expect(created.status, `create type: ${created.text}`).toBe(200);

    let cleanupNote = "created type, lock state unknown";
    try {
      await openContentTypeDetail(page, typeName);
      await lockContentType(page);

      // Create a child field set from the Child sets tab.
      await page.locator('[data-testid="developer-ct-tab-child-sets"]').click();
      await expect(page.locator('[data-testid="developer-ct-fieldset-section"]')).toBeVisible({
        timeout: 20_000,
      });
      await page.locator('[data-testid="developer-ct-fieldset-add-name"]').fill("kid");
      await page.locator('[data-testid="developer-ct-fieldset-add-label"]').fill("Kids");
      await page.locator('[data-testid="developer-ct-fieldset-add-error"]').fill("Kids error");
      await page
        .locator('[data-testid="developer-ct-fieldset-add-repeatability"]')
        .selectOption("oneOrMore");
      await page.locator('[data-testid="developer-ct-fieldset-add"]').click();
      await expect(page.locator('[data-testid="developer-ct-fieldset-row-kid"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="developer-ct-detail-notice"]')).toContainText(
        /Child field set created/i,
      );

      // Add a local field into the new child set from the Fields tab.
      await page.locator('[data-testid="developer-ct-tab-fields"]').click();
      await page.locator('[data-testid="developer-ct-field-add-name"]').fill("rx_kid_note");
      await page.locator('[data-testid="developer-ct-field-add-label"]').fill("Kid Note");
      const fieldSetSelect = page.locator('[data-testid="developer-ct-field-add-fieldset"]');
      await expect(fieldSetSelect.locator('option[value="kid"]')).toHaveCount(1);
      await fieldSetSelect.selectOption("kid");
      await page.locator('[data-testid="developer-ct-field-add"]').click();
      const kidRow = page.locator(
        '[data-testid="developer-ct-field-row"][data-field-name="rx_kid_note"]',
      );
      await expect(kidRow).toBeVisible({ timeout: 20_000 });
      await expect(kidRow).toContainText("kid");

      // Update display metadata: label, error label, repeatability/count.
      await page.locator('[data-testid="developer-ct-tab-child-sets"]').click();
      await page.locator('[data-testid="developer-ct-fieldset-label-kid"]').fill("Children");
      await page.locator('[data-testid="developer-ct-fieldset-error-kid"]').fill("Children error");
      await page
        .locator('[data-testid="developer-ct-fieldset-repeatability-kid"]')
        .selectOption("count");
      await expect(page.locator('[data-testid="developer-ct-fieldset-count-kid"]')).toBeVisible();
      await page.locator('[data-testid="developer-ct-fieldset-count-kid"]').fill("2");
      await page.locator('[data-testid="developer-ct-fieldset-save-kid"]').click();
      await expect(page.locator('[data-testid="developer-ct-detail-notice"]')).toContainText(
        /metadata saved/i,
      );

      // Rename the child set, keeping its member field.
      await page.locator('[data-testid="developer-ct-fieldset-rename-input-kid"]').fill("kid_renamed");
      await page.locator('[data-testid="developer-ct-fieldset-rename-kid"]').click();
      await expect(page.locator('[data-testid="developer-ct-fieldset-row-kid_renamed"]')).toBeVisible(
        { timeout: 20_000 },
      );
      await expect(page.locator('[data-testid="developer-ct-detail-notice"]')).toContainText(
        /renamed/i,
      );

      const afterRename = await inPageJson(page, "GET", base);
      expect(afterRename.status, `GET renamed detail: ${afterRename.text}`).toBe(200);
      const renamedDetail = unwrapDetail(afterRename.json);
      const renamedSets = asList(renamedDetail.fieldSets);
      expect(renamedSets, "child set metadata after rename").toEqual([
        expect.objectContaining({
          name: "kid_renamed",
          label: "Children:",
          errorLabel: "Children error",
          repeatability: "count",
          count: 2,
          sequence: 0,
        }),
      ]);
      const renamedField = asList(renamedDetail.fields).find((f) => f.name === "rx_kid_note");
      expect(renamedField, "member field stays in renamed set").toBeTruthy();
      expect(renamedField.fieldSet).toBe("kid_renamed");

      // Reload the SPA and reopen the type: metadata and membership persist.
      await openContentTypeDetail(page, typeName);
      await page.locator('[data-testid="developer-ct-tab-child-sets"]').click();
      await expect(page.locator('[data-testid="developer-ct-fieldset-row-kid_renamed"]')).toBeVisible(
        { timeout: 20_000 },
      );
      await expect(
        page.locator('[data-testid="developer-ct-fieldset-label-kid_renamed"]'),
      ).toHaveValue("Children:");
      await expect(
        page.locator('[data-testid="developer-ct-fieldset-error-kid_renamed"]'),
      ).toHaveValue("Children error");
      await expect(
        page.locator('[data-testid="developer-ct-fieldset-repeatability-kid_renamed"]'),
      ).toHaveValue("count");
      await expect(
        page.locator('[data-testid="developer-ct-fieldset-count-kid_renamed"]'),
      ).toHaveValue("2");
      await proofScreenshot(page, "issue-8545-child-fieldset-authoring.png");

      // Delete the child set (and its member fields) after locking again.
      await lockContentType(page);
      await page.locator('[data-testid="developer-ct-fieldset-delete-kid_renamed"]').click();
      await expect(page.locator('[data-testid="developer-catalog-confirm-body"]')).toContainText(
        /Delete this child field set/i,
      );
      await page.locator('[data-testid="developer-catalog-confirm-submit"]').click();
      await expect(page.locator('[data-testid="developer-ct-fieldset-row-kid_renamed"]')).toHaveCount(
        0,
        { timeout: 20_000 },
      );
      await expect(page.locator('[data-testid="developer-ct-detail-notice"]')).toContainText(
        /deleted/i,
      );

      const afterDelete = await inPageJson(page, "GET", base);
      expect(afterDelete.status, `GET after delete: ${afterDelete.text}`).toBe(200);
      const deletedDetail = unwrapDetail(afterDelete.json);
      expect(asList(deletedDetail.fieldSets)).toEqual([]);
      expect(asList(deletedDetail.childFieldSets)).toEqual([]);
      expect(
        asList(deletedDetail.fields).some((f) => f.name === "rx_kid_note"),
        "member field removed with its child set",
      ).toBe(false);
      cleanupNote = "field set authoring verified, deleting type";
    } finally {
      // Delete requires a held lock; lock then delete (best effort for cleanup).
      let deleted = await inPageJson(page, "DELETE", base);
      if (deleted.status === 409) {
        const locked = await inPageJson(page, "POST", `${base}/lock`);
        if (locked.status === 200) {
          deleted = await inPageJson(page, "DELETE", base);
        }
      }
      if (deleted.status !== 200 && deleted.status !== 204) {
        await inPageJson(page, "POST", `${base}/unlock`);
      }
      expect(
        deleted.status,
        `cleanup DELETE (${cleanupNote}) got ${deleted.status}: ${deleted.text}`,
      ).toBeLessThan(300);
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
