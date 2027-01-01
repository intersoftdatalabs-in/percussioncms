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
 * Playwright: #9802 (parent #8960) — Create template from page in
 * Active Assembly.
 *
 * Opens the seed page (content id 551, Corporate Investments Home) in
 * the visual editor, creates a template from it through the header
 * action + name dialog, and verifies the success notice, the Design
 * landing link, and that the page's persisted templateid now points
 * at the new template. Cleanup is best-effort: the page template is
 * switched back to the captured original and the created template is
 * deleted, so a QA cell can be reused.
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/assembly-create-template-from-page.spec.js
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const SEED_PAGE_CONTENT_ID = "551";

function isKnownConsoleNoise(text, locationUrl) {
  const url = locationUrl || "";
  // Best-effort checkout failure the host already catches (seed-page
  // preview spec filters the same noise).
  if (/\/rest\/editor\/items\/\d+\/checkout/.test(url)) {
    return true;
  }
  // Assembled preview subresources (FastForward placeholders), not the
  // REST/UI surface under test.
  if (/\/(assembler|assemblyurl|rx_resources)(\/|\?|$)/.test(url)) {
    return true;
  }
  return /favicon|React DevTools|ResizeObserver/i.test(String(text || ""));
}

/**
 * Authenticated in-page REST call (session cookie + CSRFGuard token
 * from the SPA bootstrap). Returns { status, body } with JSON parsed
 * when possible.
 */
async function apiCall(page, method, path, body) {
  return page.evaluate(
    async ({ method: m, path: p, body: b }) => {
      const token = window.OWASP_CSRFTOKEN;
      const headers = { Accept: "application/json" };
      if (token && token.token) {
        headers[token.headerName || "OWASP-CSRFTOKEN"] = token.token;
      }
      const init = { method: m, headers, credentials: "same-origin" };
      if (b !== undefined) {
        headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(b);
      }
      const res = await fetch(p, init);
      const text = await res.text();
      let parsed = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
      return { status: res.status, body: parsed };
    },
    { method, path, body },
  );
}

function fieldValue(fieldsPayload, name) {
  const fields =
    (fieldsPayload &&
      (fieldsPayload.fields || fieldsPayload.Fields)) ||
    [];
  const row = fields.find(
    (f) => String(f.name || "").toLowerCase() === name.toLowerCase(),
  );
  return row ? String(row.value ?? "") : "";
}

function findSummaryId(node, name) {
  if (!node || typeof node !== "object") return null;
  if (
    typeof node.id === "string" &&
    node.id &&
    (node.name === name || node.templateName === name)
  ) {
    return node.id;
  }
  for (const value of Object.values(node)) {
    const found = findSummaryId(value, name);
    if (found) return found;
  }
  return null;
}

test.describe("Active Assembly create template from page (#9802)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(300_000);
    await loginAsAdmin(page);
  });

  test("creates a template from the seed page and offers the Design landing @smoke @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    const createResponses = [];
    page.on("console", (msg) => {
      if (msg.type() !== "error") return;
      const locationUrl = msg.location()?.url || "";
      if (!isKnownConsoleNoise(msg.text(), locationUrl)) {
        consoleErrors.push(`${msg.text()} @ ${locationUrl}`);
      }
    });
    page.on("pageerror", (err) => {
      if (!isKnownConsoleNoise(String(err))) {
        consoleErrors.push(String(err));
      }
    });
    page.on("response", async (response) => {
      if (!/\/sitetemplates\/createFromPage/.test(response.url())) return;
      let body = null;
      try {
        body = await response.json();
      } catch {
        body = null;
      }
      createResponses.push({ status: response.status(), body });
    });

    const templateName = `Qa9802Tpl${Date.now()}`;

    // Capture the seed page's current persisted template for cleanup.
    const before = await apiCall(
      page,
      "GET",
      `/Rhythmyx/services/itemmanagement/item/fields/${SEED_PAGE_CONTENT_ID}`,
    );
    expect(before.status, JSON.stringify(before.body)).toBe(200);
    const originalTemplateId = fieldValue(before.body, "templateid");
    expect(originalTemplateId).toBeTruthy();

    await page.goto(
      `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=assembly&contentId=${SEED_PAGE_CONTENT_ID}`,
      { waitUntil: "domcontentloaded" },
    );
    await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
      timeout: 60_000,
    });
    await expect(
      page.locator('[data-testid="assembly-change-page-template"]'),
    ).toBeVisible({ timeout: 30_000 });

    await page.locator('[data-testid="assembly-create-template-from-page"]').click();
    await expect(
      page.locator('[data-testid="assembly-create-from-page-dialog"]'),
    ).toBeVisible({ timeout: 30_000 });

    // Client-side validation: blank name never reaches the server.
    await page.locator('[data-testid="assembly-create-from-page-confirm"]').click();
    await expect(
      page.locator('[data-testid="assembly-create-from-page-error"]'),
    ).toBeVisible({ timeout: 15_000 });

    await page
      .locator('[data-testid="assembly-create-from-page-name"]')
      .fill(templateName);
    await page.locator('[data-testid="assembly-create-from-page-confirm"]').click();

    await expect(
      page.locator('[data-testid="assembly-page-template-switch-notice"]'),
    ).toContainText("created from this page", { timeout: 60_000 });
    await expect(
      page.locator('[data-testid="assembly-page-template-switch-notice"]'),
    ).toContainText(templateName, { timeout: 60_000 });
    const openLink = page.locator('[data-testid="assembly-open-created-template"]');
    await expect(openLink).toBeVisible({ timeout: 30_000 });
    expect(await openLink.getAttribute("href")).toContain(
      `/cm/app/design/page-templates?templateName=${templateName}`,
    );
    await expect(
      page.locator('[data-testid="assembly-create-from-page-dialog"]'),
    ).toHaveCount(0);

    // Server contract: createFromPage succeeded and the page's
    // persisted templateid moved to the new template.
    await expect.poll(() => createResponses.length).toBeGreaterThan(0);
    expect(createResponses[0].status).toBe(200);
    const createdId = findSummaryId(createResponses[0].body, templateName);
    const after = await apiCall(
      page,
      "GET",
      `/Rhythmyx/services/itemmanagement/item/fields/${SEED_PAGE_CONTENT_ID}`,
    );
    expect(after.status).toBe(200);
    const switchedTemplateId = fieldValue(after.body, "templateid");
    expect(switchedTemplateId).toBeTruthy();
    expect(switchedTemplateId).not.toBe(originalTemplateId);

    expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);

    // Best-effort cleanup: switch the seed page back and delete the
    // created template so the cell stays reusable.
    const deleteId = createdId || switchedTemplateId;
    try {
      await apiCall(
        page,
        "PUT",
        `/Rhythmyx/services/pagemanagement/page/changeTemplate/${SEED_PAGE_CONTENT_ID}/${encodeURIComponent(originalTemplateId)}`,
        {},
      );
    } catch {
      // Cleanup is best-effort; assertions above already passed.
    }
    if (deleteId) {
      try {
        await apiCall(
          page,
          "DELETE",
          `/Rhythmyx/services/pagemanagement/template/${encodeURIComponent(deleteId)}`,
        );
      } catch {
        // Best-effort (see above).
      }
    }
  });
});
