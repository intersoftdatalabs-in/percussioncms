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
 * Developer → Application Files in-app confirm dialogs (#8734 / parent #1690).
 *
 * Replaces native window.confirm on ApplicationFileDetailPanel:
 * - malformed XML save prompts through CatalogConfirmDialog (Cancel, Escape,
 *   and "Save anyway" confirmation);
 * - dirty Back/discard prompts through CatalogConfirmDialog (Cancel, Escape,
 *   and "Discard changes" releasing the lock without saving).
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=…
 *     npm run test:surface -- --path tests/developer-application-files-confirm-dialog.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const APP_NAME = process.env.APPLICATION_FILE_APP || "sys_resources";
const SEED_XML = "<root><item>qa-8734</item></root>";
const MALFORMED_XML = "<root><unclosed>";
const DIRTY_XML = "<root><changed/></root>";

function developerApplicationFilesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "application-files",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function uniqueFileName() {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/g, "").slice(-4) || "xxxx";
  const b =
    Math.random().toString(36).padEnd(8, "x").replace(/[^a-z0-9]/g, "").slice(2, 6) || "xxxx";
  return `qa-8734-${a}${b}.xml`;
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

async function openApplicationFilesCatalog(page) {
  await page.goto(developerApplicationFilesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-appfile-panel"]');
  const empty = page.locator('[data-testid="developer-appfile-apps-empty"]');
  const listError = page.locator('[data-testid="developer-appfile-apps-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer application files apps error: ${(await listError.innerText()).trim()}`,
    );
  }
  if (await empty.isVisible()) {
    throw new Error("Developer application files: no applications on H2");
  }
  await expect(page.locator('[data-testid="developer-appfile-apps-table"]')).toBeVisible();
}

async function openAppByName(page, appName) {
  const open = page.locator(
    `[data-testid="developer-appfile-app-open"][aria-label="Open ${appName}"]`,
  );
  if (await open.count()) {
    await expect(open.first()).toBeVisible({ timeout: 20_000 });
    await open.first().click();
  } else {
    const first = page.locator('[data-testid="developer-appfile-app-open"]').first();
    await expect(first).toBeVisible({ timeout: 20_000 });
    await first.click();
  }
  const files = page.locator('[data-testid="developer-appfile-files"]');
  const filesEmpty = page.locator('[data-testid="developer-appfile-files-empty"]');
  const filesError = page.locator('[data-testid="developer-appfile-files-error"]');
  await expect(files.or(filesEmpty).or(filesError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await filesError.isVisible()) {
    throw new Error(
      `Application files list error: ${(await filesError.innerText()).trim()}`,
    );
  }
  if (await filesEmpty.isVisible()) {
    throw new Error(`No CMS/resource files under application (wanted ${appName})`);
  }
  await expect(page.locator('[data-testid="developer-appfile-table"]')).toBeVisible();
}

async function openFixtureRow(page, fileName) {
  const rowOpen = page.locator('[data-testid="developer-appfile-open"]').filter({
    hasText: fileName,
  });
  await expect(rowOpen.first()).toBeVisible({ timeout: 20_000 });
  await rowOpen.first().click();
  await expect(page.locator('[data-testid="developer-appfile-detail"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="developer-appfile-detail-loading"]')).toHaveCount(0, {
    timeout: 30_000,
  });
  const detailError = page.locator('[data-testid="developer-appfile-detail-error"]');
  if (await detailError.isVisible()) {
    throw new Error(`File detail error: ${(await detailError.innerText()).trim()}`);
  }
  await expect(page.locator('[data-testid="developer-appfile-content-editor"]')).toBeVisible();
  await expect(page.locator('[data-testid="developer-appfile-lock-save"]')).toBeVisible();
}

async function lockFixtureForEdit(page) {
  const lockBtn = page.locator('[data-testid="developer-appfile-lock-edit"]');
  await expect(lockBtn).toBeEnabled({ timeout: 20_000 });
  const lockWait = page.waitForResponse(
    (r) =>
      /\/services\/applicationfiles\/[^/?#]+\/lock/i.test(r.url()) &&
      r.request().method() === "POST",
    { timeout: 30_000 },
  );
  await lockBtn.click();
  const lockResp = await lockWait;
  expect(lockResp.status(), `lock status`).toBe(200);
  await expect(page.locator('[data-testid="developer-appfile-lock-icon"]')).toHaveAttribute(
    "title",
    /Locked by/i,
  );
}

function attachNativeDialogGuard(page) {
  const nativeDialogs = [];
  page.on("dialog", (dialog) => {
    nativeDialogs.push(dialog.type());
    void dialog.dismiss();
  });
  return nativeDialogs;
}

test.describe("Developer application files in-app confirm dialogs (#8734)", () => {
  test("malformed XML save and dirty discard use CatalogConfirmDialog", async ({ page }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    const nativeDialogs = attachNativeDialogGuard(page);
    const fileName = uniqueFileName();
    const filePath = `ApplicationFiles/${fileName}`;
    const api = `${BASE_URL}/Rhythmyx/services/applicationfiles/${encodeURIComponent(APP_NAME)}`;
    const contentApi = `${api}/content?path=${encodeURIComponent(filePath)}`;

    let contentPuts = 0;
    page.on("request", (req) => {
      if (/\/services\/applicationfiles\/[^/?#]+\/content/i.test(req.url()) &&
          req.method() === "PUT") {
        contentPuts += 1;
      }
    });

    await loginAsAdmin(page);

    // Seed a disposable XML fixture through the same REST surface the panel uses.
    const lockSeed = await page.request.post(
      `${api}/lock?path=${encodeURIComponent(filePath)}`,
      { headers: { Accept: "application/json" } },
    );
    expect(lockSeed.status(), `fixture lock status=${await lockSeed.text()}`).toBe(200);
    const seedResp = await page.request.put(contentApi, {
      data: { ApplicationFile: { content: SEED_XML } },
      headers: { "Content-Type": "application/json", Accept: "application/json" },
    });
    expect(seedResp.status(), `fixture PUT status=${await seedResp.text()}`).toBe(200);
    const unlockSeed = await page.request.post(
      `${api}/unlock?path=${encodeURIComponent(filePath)}`,
      { headers: { Accept: "application/json" } },
    );
    expect([200, 204], `fixture unlock status=${await unlockSeed.status()}`).toContain(
      unlockSeed.status(),
    );

    let cleaned = false;
    try {
      await openApplicationFilesCatalog(page);
      await openAppByName(page, APP_NAME);
      await openFixtureRow(page, fileName);
      await expect(page.locator('[data-testid="developer-appfile-content-editor"]')).toHaveValue(
        SEED_XML,
      );

      // --- Malformed XML save confirmation -------------------------------
      await lockFixtureForEdit(page);
      const editor = page.locator('[data-testid="developer-appfile-content-editor"]');
      await editor.fill(MALFORMED_XML);
      const saveBtn = page.locator('[data-testid="developer-appfile-lock-save"]');
      await expect(saveBtn).toBeEnabled();

      contentPuts = 0;
      await saveBtn.click();
      const dialog = page.locator('[data-testid="developer-catalog-confirm-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(dialog).toHaveAttribute("role", "dialog");
      await expect(dialog).toHaveAttribute("aria-modal", "true");
      await expect(page.locator("#developer-catalog-confirm-title")).toHaveText("Confirm save");
      await expect(page.locator('[data-testid="developer-catalog-confirm-body"]')).toContainText(
        "Content may not be well-formed XML. Save anyway?",
      );
      await expect(page.locator('[data-testid="developer-catalog-confirm-submit"]')).toHaveText(
        "Save anyway",
      );
      await expect(
        page.locator('[data-testid="developer-catalog-confirm-cancel"]'),
      ).toBeFocused();
      expect(nativeDialogs, "native window.confirm must not open").toEqual([]);
      expect(contentPuts, "save must wait for the in-app confirmation").toBe(0);

      await page.screenshot({
        path: path.join("test-results", "live-proof-8734-appfile-xml-confirm.png"),
        fullPage: true,
      });

      // Cancel keeps the editor dirty and does not PUT.
      await page.locator('[data-testid="developer-catalog-confirm-cancel"]').click();
      await expect(dialog).toHaveCount(0);
      expect(contentPuts).toBe(0);

      // Escape also cancels without PUT.
      await saveBtn.click();
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      expect(contentPuts).toBe(0);

      // Confirm performs the PUT and releases the lock.
      await saveBtn.click();
      await expect(dialog).toBeVisible();
      const putWait = page.waitForResponse(
        (r) =>
          /\/services\/applicationfiles\/[^/?#]+\/content/i.test(r.url()) &&
          r.request().method() === "PUT",
        { timeout: 30_000 },
      );
      await page.locator('[data-testid="developer-catalog-confirm-submit"]').click();
      const putResp = await putWait;
      expect(putResp.status(), `malformed XML PUT status=${await putResp.text()}`).toBe(200);
      await expect(page.locator('[data-testid="developer-appfile-editor-notice"]')).toContainText(
        /Saved\. Lock released\./,
      );
      expect(contentPuts).toBe(1);
      await expect(page.locator('[data-testid="developer-appfile-lock-icon"]')).toHaveAttribute(
        "title",
        "Not locked",
      );
      expect(nativeDialogs).toEqual([]);

      // --- Dirty Back discard confirmation ------------------------------
      await lockFixtureForEdit(page);
      await editor.fill(DIRTY_XML);
      const backBtn = page.locator('[data-testid="developer-appfile-back"]');
      await backBtn.click();
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(page.locator("#developer-catalog-confirm-title")).toHaveText(
        "Discard unsaved changes?",
      );
      await expect(page.locator('[data-testid="developer-catalog-confirm-body"]')).toContainText(
        "Discard unsaved application file changes?",
      );
      await expect(page.locator('[data-testid="developer-catalog-confirm-submit"]')).toHaveText(
        "Discard changes",
      );
      expect(nativeDialogs).toEqual([]);
      await page.screenshot({
        path: path.join("test-results", "live-proof-8734-appfile-discard-confirm.png"),
        fullPage: true,
      });

      // Cancel stays in the editor with the lock held.
      await page.locator('[data-testid="developer-catalog-confirm-cancel"]').click();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator('[data-testid="developer-appfile-detail"]')).toBeVisible();

      // Escape also cancels.
      await backBtn.click();
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(page.locator('[data-testid="developer-appfile-detail"]')).toBeVisible();

      // Confirm discards without a content PUT, releases the lock, and returns
      // to the files catalog.
      const unlockWait = page.waitForResponse(
        (r) =>
          /\/services\/applicationfiles\/[^/?#]+\/unlock/i.test(r.url()) &&
          r.request().method() === "POST",
        { timeout: 30_000 },
      );
      await backBtn.click();
      await expect(dialog).toBeVisible();
      await page.locator('[data-testid="developer-catalog-confirm-submit"]').click();
      const unlockResp = await unlockWait;
      expect([200, 204], `discard unlock status=${unlockResp.status()}`).toContain(
        unlockResp.status(),
      );
      await expect(page.locator('[data-testid="developer-appfile-table"]')).toBeVisible({
        timeout: 20_000,
      });
      expect(contentPuts).toBe(1);
      expect(nativeDialogs).toEqual([]);

      // Discard wrote nothing: the persisted body is the saved malformed XML.
      const persisted = await page.request.get(contentApi, {
        headers: { Accept: "application/json" },
      });
      expect(persisted.status(), `GET content status=${await persisted.text()}`).toBe(200);
      const persistedBody = await persisted.text();
      expect(persistedBody).toContain("unclosed");
      expect(persistedBody).not.toContain("changed");

      // Cleanup the fixture so the H2 cell stays clean for later runs.
      const delResp = await page.request.delete(contentApi, {
        headers: { Accept: "application/json" },
      });
      expect([200, 204], `fixture DELETE status=${await delResp.text()}`).toContain(
        delResp.status(),
      );
      cleaned = true;

      assertConsoleClean(pageErrors, consoleErrors);
    } finally {
      if (!cleaned) {
        await page.request
          .post(`${api}/unlock?path=${encodeURIComponent(filePath)}`, {
            headers: { Accept: "application/json" },
          })
          .catch(() => undefined);
        await page.request
          .delete(contentApi, { headers: { Accept: "application/json" } })
          .catch(() => undefined);
      }
    }
  });
});
