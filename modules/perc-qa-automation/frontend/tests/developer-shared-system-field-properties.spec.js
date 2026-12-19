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
 * Developer Shared Fields & System Def: full field-properties parity
 * (#8546 / CD-15 / CD-16 / parent #1690).
 *
 * H2 live proof:
 *  - Shared field add persists supplied label/control/storage size (hardcoded
 *    defaults replaced), SPA lock-edit edits the field properties, Save
 *    persists them, and reload + REST GET read the values back.
 *  - System field add persists supplied label/control/storage size, SPA Save
 *    fields writes the properties, and reload + REST GET read them back.
 * Both trials are deleted in cleanup.
 *
 * Surface:
 *   npm run test:surface -- --path tests/developer-shared-system-field-properties.spec.js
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

function developerSystemDefUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "system-def",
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

function flattenObjects(raw, out = []) {
  if (raw == null || typeof raw !== "object") {
    return out;
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {
      flattenObjects(item, out);
    }
    return out;
  }
  out.push(raw);
  for (const value of Object.values(raw)) {
    flattenObjects(value, out);
  }
  return out;
}

function findNamedField(raw, fieldName) {
  const wanted = fieldName.toLowerCase();
  const bodyKeys = ["dataType", "DataType", "label", "Label", "occurrence", "Occurrence"];
  const match = flattenObjects(raw).find((obj) => {
    const name = obj.name || obj.Name;
    return (
      typeof name === "string" &&
      name.toLowerCase() === wanted &&
      bodyKeys.some((key) => obj[key] != null)
    );
  });
  return match || null;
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

async function openSystemDefPanel(page) {
  await page.goto(developerSystemDefUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="developer-sys-panel"]')).toBeVisible({
    timeout: 30_000,
  });
}

test.describe("Developer shared/system field properties parity (#8546)", () => {
  test("Shared Fields: add persists supplied properties, edit + reload round-trip", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    const suffix = uniqueSuffix();
    const groupName = `qa8546g${suffix}`;
    const fieldName = `qa8546f${suffix}`;
    const groupPath = `/Rhythmyx/services/sharedfields/${encodeURIComponent(groupName)}`;

    await loginAsAdmin(page);
    await openSharedFieldsCatalog(page);

    try {
      const created = await inPageJson(page, "/Rhythmyx/services/sharedfields", "POST", {
        SharedFieldGroupDetail: { name: groupName, filename: `${groupName}.xml` },
      });
      expect(created.status, `create group: ${created.text.slice(0, 200)}`).toBe(200);
      const added = await inPageJson(page, `${groupPath}/fields`, "POST", {
        SharedField: {
          name: fieldName,
          dataType: "text",
          label: "Original Label",
          control: "sys_TextArea",
          storageSize: "200",
        },
      });
      expect(added.status, `add shared field: ${added.text.slice(0, 300)}`).toBe(200);
      const initialDetail = await inPageJson(page, groupPath, "GET");
      expect(initialDetail.status).toBe(200);
      const initialRow = findNamedField(JSON.parse(initialDetail.text), fieldName);
      expect(initialRow, "added field readback").toBeTruthy();
      expect(initialRow.label, "supplied label replaces default").toBe("Original Label:");
      expect(initialRow.control, "supplied control replaces default").toBe("sys_TextArea");
      expect(String(initialRow.storageSize), "supplied storage size persists").toBe("200");

      await openSharedFieldsCatalog(page);
      await page
        .locator(`[data-testid="developer-sf-open"][data-sf-name="${groupName}"]`)
        .click();
      await expect(page.locator('[data-testid="developer-sf-field-properties"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="developer-sf-fp-field"]')).toHaveValue(fieldName, {
        timeout: 20_000,
      });
      const storageInput = page.locator('[data-testid="developer-sf-fp-storage-size"]');
      await expect(storageInput).toHaveValue("200");
      await expect(storageInput).toBeDisabled();
      await expect(page.locator('[data-testid="developer-sf-fp-label"]')).toBeDisabled();

      await page.locator('[data-testid="developer-sf-lock-edit"]').click();
      await expect(page.locator('[data-testid="developer-sf-fp-label"]')).toBeEnabled();

      await page.locator('[data-testid="developer-sf-fp-label"]').fill("QA Shared Label");
      await page.locator('[data-testid="developer-sf-fp-control"]').fill("sys_EditBox");
      await page.locator('[data-testid="developer-sf-fp-default-value"]').fill("shared-default");
      await page.locator('[data-testid="developer-sf-fp-mime-mode"]').selectOption("fromSelection");
      await page.locator('[data-testid="developer-sf-fp-mime-value"]').fill("text/plain");
      await page.locator('[data-testid="developer-sf-fp-mnemonic"]').fill("S");
      await page.locator('[data-testid="developer-sf-fp-error-label"]').fill("Shared Error");
      await page.locator('[data-testid="developer-sf-fp-show-preview"]').check();
      await page.locator('[data-testid="developer-sf-fp-show-clear-binary"]').check();
      await page.locator('[data-testid="developer-sf-fp-multi-field-query"]').check();
      await page.locator('[data-testid="developer-sf-fp-enable-transformation"]').check();
      await page.locator('[data-testid="developer-sf-fp-tokenize-search"]').check();

      await page.locator('[data-testid="developer-sf-lock-save"]').click();
      await expect(page.locator('[data-testid="developer-sf-editor-notice"]')).toBeVisible({
        timeout: 20_000,
      });

      const afterSave = await inPageJson(page, groupPath, "GET");
      expect(afterSave.status).toBe(200);
      const savedRow = findNamedField(JSON.parse(afterSave.text), fieldName);
      expect(savedRow, "saved field readback").toBeTruthy();
      expect(savedRow.label).toBe("QA Shared Label:");
      expect(savedRow.control).toBe("sys_EditBox");
      expect(savedRow.defaultValue).toBe("shared-default");
      expect(savedRow.mimeTypeMode).toBe("fromSelection");
      expect(savedRow.mimeTypeValue).toBe("text/plain");
      expect(savedRow.mnemonic).toBe("S");
      expect(savedRow.errorLabel).toBe("Shared Error");
      expect(savedRow.showInPreview).toBe(true);
      expect(savedRow.showClearBinary).toBe(true);
      expect(savedRow.includeInMultiFieldQuery).toBe(true);
      expect(savedRow.visibleToGlobalQuery).toBe(true);
      expect(savedRow.enableTransformation).toBe(true);
      expect(savedRow.tokenizeSearchContent).toBe(true);
      expect(String(savedRow.storageSize)).toBe("200");

      // Reload the SPA and prove the persisted properties render back.
      await openSharedFieldsCatalog(page);
      await page
        .locator(`[data-testid="developer-sf-open"][data-sf-name="${groupName}"]`)
        .click();
      await expect(page.locator('[data-testid="developer-sf-fp-label"]')).toHaveValue(
        "QA Shared Label:",
        { timeout: 20_000 },
      );
      await expect(page.locator('[data-testid="developer-sf-fp-control"]')).toHaveValue(
        "sys_EditBox",
      );
      await expect(page.locator('[data-testid="developer-sf-fp-storage-size"]')).toHaveValue("200");
      await expect(page.locator('[data-testid="developer-sf-fp-default-value"]')).toHaveValue(
        "shared-default",
      );
      await expect(page.locator('[data-testid="developer-sf-fp-mime-mode"]')).toHaveValue(
        "fromSelection",
      );
      await expect(page.locator('[data-testid="developer-sf-fp-mime-value"]')).toHaveValue(
        "text/plain",
      );
      await expect(page.locator('[data-testid="developer-sf-fp-mnemonic"]')).toHaveValue("S");
      await expect(page.locator('[data-testid="developer-sf-fp-error-label"]')).toHaveValue(
        "Shared Error",
      );
      await expect(page.locator('[data-testid="developer-sf-fp-show-preview"]')).toBeChecked();
      await expect(page.locator('[data-testid="developer-sf-fp-show-clear-binary"]')).toBeChecked();
      await expect(page.locator('[data-testid="developer-sf-fp-multi-field-query"]')).toBeChecked();
      await expect(
        page.locator('[data-testid="developer-sf-fp-enable-transformation"]'),
      ).toBeChecked();
      await expect(page.locator('[data-testid="developer-sf-fp-tokenize-search"]')).toBeChecked();

      assertConsoleClean(pageErrors, consoleErrors);
    } finally {
      await inPageJson(page, groupPath, "DELETE");
    }
  });

  test("System Def: add persists supplied properties, edit + reload round-trip", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    const suffix = uniqueSuffix();
    const fieldName = `qa8546s${suffix}`;
    const fieldPath = `/Rhythmyx/services/systemdef/fields/${encodeURIComponent(fieldName)}`;

    await loginAsAdmin(page);
    await openSystemDefPanel(page);

    try {
      const added = await inPageJson(page, "/Rhythmyx/services/systemdef/fields", "POST", {
        SystemDefField: {
          name: fieldName,
          dataType: "text",
          label: "Original Sys",
          control: "sys_TextArea",
          storageSize: "180",
        },
      });
      expect(added.status, `add system field: ${added.text.slice(0, 300)}`).toBe(200);
      const initial = await inPageJson(page, "/Rhythmyx/services/systemdef", "GET");
      expect(initial.status).toBe(200);
      const initialRow = findNamedField(JSON.parse(initial.text), fieldName);
      expect(initialRow, "added system field readback").toBeTruthy();
      expect(initialRow.label, "supplied label replaces default").toBe("Original Sys:");
      expect(initialRow.control, "supplied control replaces default").toBe("sys_TextArea");
      expect(String(initialRow.storageSize), "supplied storage size persists").toBe("180");

      await openSystemDefPanel(page);
      await page.locator('[data-testid="developer-sys-fp-field"]').selectOption(fieldName);
      const storageInput = page.locator('[data-testid="developer-sys-fp-storage-size"]');
      await expect(storageInput).toHaveValue("180");
      await expect(storageInput).toBeDisabled();

      await page.locator('[data-testid="developer-sys-fp-label"]').fill("QA Sys Label");
      await page.locator('[data-testid="developer-sys-fp-control"]').fill("sys_EditBox");
      await page.locator('[data-testid="developer-sys-fp-default-value"]').fill("sys-default");
      await page.locator('[data-testid="developer-sys-fp-mime-mode"]').selectOption("fromSelection");
      await page.locator('[data-testid="developer-sys-fp-mime-value"]').fill("text/plain");
      await page.locator('[data-testid="developer-sys-fp-mnemonic"]').fill("Y");
      await page.locator('[data-testid="developer-sys-fp-error-label"]').fill("Sys Error");
      await page.locator('[data-testid="developer-sys-fp-show-preview"]').check();
      await page.locator('[data-testid="developer-sys-fp-show-clear-binary"]').check();
      await page.locator('[data-testid="developer-sys-fp-multi-field-query"]').check();
      await page.locator('[data-testid="developer-sys-fp-enable-transformation"]').check();
      await page.locator('[data-testid="developer-sys-fp-tokenize-search"]').check();

      await page.locator('[data-testid="developer-sys-save"]').click();
      await expect(page.locator('[data-testid="developer-sys-notice"]')).toBeVisible({
        timeout: 20_000,
      });

      const afterSave = await inPageJson(page, "/Rhythmyx/services/systemdef", "GET");
      expect(afterSave.status).toBe(200);
      const savedRow = findNamedField(JSON.parse(afterSave.text), fieldName);
      expect(savedRow, "saved system field readback").toBeTruthy();
      expect(savedRow.label).toBe("QA Sys Label:");
      expect(savedRow.control).toBe("sys_EditBox");
      expect(savedRow.defaultValue).toBe("sys-default");
      expect(savedRow.mimeTypeMode).toBe("fromSelection");
      expect(savedRow.mimeTypeValue).toBe("text/plain");
      expect(savedRow.mnemonic).toBe("Y");
      expect(savedRow.errorLabel).toBe("Sys Error");
      expect(savedRow.showInPreview).toBe(true);
      expect(savedRow.showClearBinary).toBe(true);
      expect(savedRow.includeInMultiFieldQuery).toBe(true);
      expect(savedRow.visibleToGlobalQuery).toBe(true);
      expect(savedRow.enableTransformation).toBe(true);
      expect(savedRow.tokenizeSearchContent).toBe(true);
      expect(String(savedRow.storageSize)).toBe("180");

      await openSystemDefPanel(page);
      await page.locator('[data-testid="developer-sys-fp-field"]').selectOption(fieldName);
      await expect(page.locator('[data-testid="developer-sys-fp-label"]')).toHaveValue(
        "QA Sys Label:",
        { timeout: 20_000 },
      );
      await expect(page.locator('[data-testid="developer-sys-fp-control"]')).toHaveValue(
        "sys_EditBox",
      );
      await expect(page.locator('[data-testid="developer-sys-fp-storage-size"]')).toHaveValue(
        "180",
      );
      await expect(page.locator('[data-testid="developer-sys-fp-default-value"]')).toHaveValue(
        "sys-default",
      );
      await expect(page.locator('[data-testid="developer-sys-fp-mime-mode"]')).toHaveValue(
        "fromSelection",
      );
      await expect(page.locator('[data-testid="developer-sys-fp-mime-value"]')).toHaveValue(
        "text/plain",
      );
      await expect(page.locator('[data-testid="developer-sys-fp-mnemonic"]')).toHaveValue("Y");
      await expect(page.locator('[data-testid="developer-sys-fp-error-label"]')).toHaveValue(
        "Sys Error",
      );
      await expect(page.locator('[data-testid="developer-sys-fp-show-preview"]')).toBeChecked();
      await expect(page.locator('[data-testid="developer-sys-fp-show-clear-binary"]')).toBeChecked();
      await expect(page.locator('[data-testid="developer-sys-fp-multi-field-query"]')).toBeChecked();
      await expect(
        page.locator('[data-testid="developer-sys-fp-enable-transformation"]'),
      ).toBeChecked();
      await expect(page.locator('[data-testid="developer-sys-fp-tokenize-search"]')).toBeChecked();

      assertConsoleClean(pageErrors, consoleErrors);
    } finally {
      await inPageJson(page, fieldPath, "DELETE");
    }
  });
});
