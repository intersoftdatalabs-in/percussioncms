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
 * Developer Display Format editable column properties and usage flags (#8347 /
 * UI-05 / parent #1690).
 *
 * A user display format persists displayName, renderType, width, and
 * categorized on the column plus validForFolder / validForViewsAndSearches /
 * validForRelatedContent across a full page reload.
 * The POSTed qa8347* format is deleted in a `finally` block (#8381) so
 * runs against a shared/long-lived CMS do not accumulate formats.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=…
 *     npm run test:surface -- --path tests/developer-display-format-properties.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");
const { proofScreenshot } = require("./helpers/proof-shot");

function developerDisplayFormatsUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "display-formats",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

async function openDisplayFormatsCatalog(page) {
  await page.goto(developerDisplayFormatsUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-df-panel"]');
  const empty = page.locator('[data-testid="developer-df-empty"]');
  const listError = page.locator('[data-testid="developer-df-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer display formats catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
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

function uniqueDisplayFormatName(prefix) {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/g, "").slice(-4);
  const b = Math.random().toString(36).replace(/[^a-z0-9]/g, "").slice(2, 6);
  const suffix = `${a}${b}`.slice(0, 8);
  return `${prefix}${suffix || "x"}`;
}

async function inPageJson(page, path, method, body) {
  return page.evaluate(
    async ({ path: url, method: httpMethod, body: payload }) => {
      const tokenObj = window.OWASP_CSRFTOKEN;
      const metaToken = document.querySelector('meta[name="_csrf"]');
      const metaHeader = document.querySelector('meta[name="_csrf_header"]');
      const token =
        (tokenObj && tokenObj.token) || (metaToken && metaToken.content) || "";
      const headerName =
        (metaHeader && metaHeader.content) || "OWASP-CSRFTOKEN";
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

function unwrapDisplayFormat(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return {};
  }
  return parsed.DisplayFormat || parsed;
}

const MANAGED_PROPERTY_NAMES = new Set([
  "sys_community",
  "sortcolumn",
  "sortdirection",
  "folders",
  "viewsandsearches",
  "relatedcontent",
]);

function customPropertiesOf(detail) {
  const props = detail && detail.properties;
  let rows = [];
  if (Array.isArray(props)) {
    rows = props;
  } else if (props && typeof props === "object") {
    const wrapped = props.DisplayFormatProperty;
    if (Array.isArray(wrapped)) {
      rows = wrapped;
    } else if (wrapped && typeof wrapped === "object") {
      rows = [wrapped];
    } else if ("propertyName" in props) {
      rows = [props];
    }
  }
  return rows.filter(
    (row) =>
      row &&
      typeof row.propertyName === "string" &&
      !MANAGED_PROPERTY_NAMES.has(row.propertyName.trim().toLowerCase()),
  );
}

function columnsOf(detail) {
  const cols = detail && detail.columns;
  if (Array.isArray(cols)) {
    return cols;
  }
  if (cols && typeof cols === "object") {
    if (Array.isArray(cols.DisplayFormatColumn)) {
      return cols.DisplayFormatColumn;
    }
    if (cols.DisplayFormatColumn && typeof cols.DisplayFormatColumn === "object") {
      return [cols.DisplayFormatColumn];
    }
    if ("source" in cols || "displayName" in cols) {
      return [cols];
    }
  }
  return [];
}

async function openCreatedDetail(page, formatName) {
  await openDisplayFormatsCatalog(page);
  const row = page.locator(
    catalogOpenByExactName("developer-df-open", "data-df-name", formatName),
  );
  await expect(row).toHaveCount(1, { timeout: 20_000 });
  await row.click();
  await expect(page.locator('[data-testid="developer-df-detail"]')).toBeVisible({
    timeout: 20_000,
  });
}

test.describe("Developer display format column properties and usage flags (#8347)", () => {
  test("edits column properties and usage flags and persists across reload", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    // Residual #8381 (from #8347 / PR #8377): the POSTed qa8347* format
    // persists on the CMS. Harmless on the ephemeral H2 QA cell, but every
    // run against a shared/long-lived CMS (TEST_CMS_URL) would leave one
    // behind, so it is deleted in `finally` below (assert 204 + catalog
    // count 0, as in developer-display-format-detail-readback.spec.js).
    // `created` flips only after the POST 201 assertion, so a failed
    // create does not turn the cleanup DELETE into a masking 404. The
    // primary failure (if any) is captured and rethrown after `finally`
    // so a cleanup throw cannot mask it (hide-from-menu peer pattern).
    const formatName = uniqueDisplayFormatName("qa8347");
    let created = false;
    let primaryErr = null;
    try {
      await loginAsAdmin(page);
      await openDisplayFormatsCatalog(page);

      const create = await inPageJson(page, "/Rhythmyx/services/displayformats", "POST", {
        DisplayFormat: {
          name: formatName,
          internalName: formatName,
          label: `${formatName} label`,
          displayName: `${formatName} label`,
          description: "qa8347 properties",
          columns: [
            {
              source: "sys_title",
              displayName: "Title",
              position: 0,
              renderType: "Text",
              width: 200,
              categorized: false,
            },
          ],
        },
      });
      expect(
        create.status,
        `POST create should be 201 (got ${create.status}): ${create.text}`,
      ).toBe(201);
      created = true;

      await openCreatedDetail(page, formatName);
      await page.locator('[data-testid="developer-df-tab-columns"]').click();
      await expect(page.locator('[data-testid="developer-df-columns-table"]')).toBeVisible({
        timeout: 20_000,
      });

      await expect(page.locator('[data-testid="developer-df-column-label-0"]')).toBeDisabled();
      await page.locator('[data-testid="developer-df-lock-edit"]').click();
      await page.locator('[data-testid="developer-df-column-label-0"]').fill("Headline");
      await page.locator('[data-testid="developer-df-column-render-0"]').selectOption("Number");
      await page.locator('[data-testid="developer-df-column-width-0"]').fill("275");
      // #9410: grouping select carries numeric groupingType (0=flat, 1=categorized).
      await page.locator('[data-testid="developer-df-column-categorized-0"]').selectOption("1");
      await expect(page.locator('[data-testid="developer-df-column-datatype-0"]')).toContainText(
        "Number",
      );

      const columnsPut = page.waitForResponse(
        (response) =>
          response.request().method() === "PUT" &&
          /\/services\/displayformats\/[^/?]+/.test(response.url()),
      );
      await page.locator('[data-testid="developer-df-columns-save"]').click();
      const columnsResponse = await columnsPut;
      expect(columnsResponse.status(), await columnsResponse.text()).toBe(200);
      await expect(page.locator('[data-testid="developer-df-editor-notice"]')).toBeVisible({
        timeout: 20_000,
      });

      const afterColumns = await inPageJson(
        page,
        `/Rhythmyx/services/displayformats/${encodeURIComponent(formatName)}`,
        "GET",
      );
      expect(
        afterColumns.status,
        `GET after columns PUT (got ${afterColumns.status}): ${afterColumns.text}`,
      ).toBe(200);
      const savedColumn = columnsOf(unwrapDisplayFormat(afterColumns.text))[0] || {};
      expect(savedColumn.displayName).toBe("Headline");
      expect(savedColumn.renderType).toBe("Number");
      expect(savedColumn.width).toBe(275);
      expect(savedColumn.categorized).toBe(true);
      // #9410: numeric groupingType round-trips alongside categorized, and the
      // server-derived data-type flags follow the edited render type.
      expect(savedColumn.groupingType).toBe(1);
      expect(savedColumn.numberType).toBe(true);
      expect(savedColumn.textType).toBe(false);

      await openCreatedDetail(page, formatName);
      await page.locator('[data-testid="developer-df-tab-columns"]').click();
      await expect(page.locator('[data-testid="developer-df-column-label-0"]')).toHaveValue(
        "Headline",
      );
      await expect(page.locator('[data-testid="developer-df-column-render-0"]')).toHaveValue(
        "Number",
      );
      await expect(page.locator('[data-testid="developer-df-column-width-0"]')).toHaveValue(
        "275",
      );
      await expect(
        page.locator('[data-testid="developer-df-column-categorized-0"]'),
      ).toHaveValue("1");
      await expect(page.locator('[data-testid="developer-df-column-datatype-0"]')).toContainText(
        "Number",
      );
      await proofScreenshot(page, "issue-8347-display-format-column-properties.png");
      await proofScreenshot(page, "issue-9410-display-format-grouping.png");

      await page.locator('[data-testid="developer-df-tab-general"]').click();
      await expect(page.locator('[data-testid="developer-df-usage-folder"]')).toBeVisible();
      await expect(page.locator('[data-testid="developer-df-usage-folder"]')).toBeDisabled();
      await page.locator('[data-testid="developer-df-lock-edit"]').click();
      const folder = page.locator('[data-testid="developer-df-usage-folder"]');
      const views = page.locator('[data-testid="developer-df-usage-views"]');
      const related = page.locator('[data-testid="developer-df-usage-related"]');
      if (await folder.isChecked()) {
        await folder.uncheck();
      }
      if (await views.isChecked()) {
        await views.uncheck();
      }
      if (!(await related.isChecked())) {
        await related.check();
      }

      const usagePut = page.waitForResponse(
        (response) =>
          response.request().method() === "PUT" &&
          /\/services\/displayformats\/[^/?]+/.test(response.url()),
      );
      await page.locator('[data-testid="developer-df-lock-save"]').click();
      const usageResponse = await usagePut;
      expect(usageResponse.status(), await usageResponse.text()).toBe(200);

      const afterUsage = await inPageJson(
        page,
        `/Rhythmyx/services/displayformats/${encodeURIComponent(formatName)}`,
        "GET",
      );
      expect(afterUsage.status, `GET after usage PUT: ${afterUsage.text}`).toBe(200);
      const used = unwrapDisplayFormat(afterUsage.text);
      expect(used.validForFolder).toBe(false);
      expect(used.validForViewsAndSearches).toBe(false);
      expect(used.validForRelatedContent).toBe(true);

      await openCreatedDetail(page, formatName);
      await page.locator('[data-testid="developer-df-tab-general"]').click();
      await expect(page.locator('[data-testid="developer-df-usage-folder"]')).not.toBeChecked();
      await expect(page.locator('[data-testid="developer-df-usage-views"]')).not.toBeChecked();
      await expect(page.locator('[data-testid="developer-df-usage-related"]')).toBeChecked();
      await proofScreenshot(page, "issue-8347-display-format-usage-flags.png");

    } catch (e) {
      primaryErr = e;
    } finally {
      try {
        if (created) {
          const del = await inPageJson(
            page,
            `/Rhythmyx/services/displayformats/${encodeURIComponent(formatName)}`,
            "DELETE",
          );
          expect(
            del.status,
            `DELETE cleanup should be 204 (got ${del.status}): ${del.text}`,
          ).toBe(204);

          await openDisplayFormatsCatalog(page);
          await expect(
            page.locator(
              catalogOpenByExactName("developer-df-open", "data-df-name", formatName),
            ),
          ).toHaveCount(0);
        }
      } catch (e) {
        primaryErr = primaryErr || e;
      }
    }
    if (primaryErr) {
      throw primaryErr;
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("surfaces invalid folder fields and edits custom properties (#9409)", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    const formatName = uniqueDisplayFormatName("qa9409p");
    let created = false;
    let primaryErr = null;
    try {
      await loginAsAdmin(page);
      await openDisplayFormatsCatalog(page);

      const create = await inPageJson(page, "/Rhythmyx/services/displayformats", "POST", {
        DisplayFormat: {
          name: formatName,
          internalName: formatName,
          label: `${formatName} label`,
          displayName: `${formatName} label`,
          description: "qa9409 properties editor",
          validForFolder: true,
          columns: [
            {
              source: "sys_title",
              displayName: "Title",
              position: 0,
              renderType: "Text",
              width: 200,
              categorized: false,
            },
            {
              source: "sys_folderid",
              displayName: "Folder",
              position: 1,
              renderType: "Text",
              width: 120,
              categorized: false,
            },
          ],
        },
      });
      expect(
        create.status,
        `POST create should be 201 (got ${create.status}): ${create.text}`,
      ).toBe(201);
      created = true;

      const afterCreate = unwrapDisplayFormat(create.text);
      expect(afterCreate.validForFolder).toBe(true);
      expect(String(afterCreate.invalidFolderFieldNames || "")).toContain("sys_folderid");

      await openCreatedDetail(page, formatName);
      await page.locator('[data-testid="developer-df-tab-general"]').click();

      // Folder-valid format with invalid folder fields shows the warning naming them.
      const warning = page.locator('[data-testid="developer-df-invalid-folder-warning"]');
      await expect(warning).toBeVisible({ timeout: 20_000 });
      await expect(
        page.locator('[data-testid="developer-df-invalid-folder-names"]'),
      ).toContainText("sys_folderid");
      await expect(page.locator('[data-testid="developer-df-properties-empty"]')).toBeVisible();

      // Add a custom property under the edit lock and save it from its section.
      await page.locator('[data-testid="developer-df-lock-edit"]').click();
      await page.locator('[data-testid="developer-df-property-add"]').click();
      await page.locator('[data-testid="developer-df-property-name-0"]').fill("qa9409key");
      await page.locator('[data-testid="developer-df-property-value-0"]').fill("qa9409value");
      await proofScreenshot(page, "issue-9409-display-format-properties.png");

      const propsPut = page.waitForResponse(
        (response) =>
          response.request().method() === "PUT" &&
          /\/services\/displayformats\/[^/?]+/.test(response.url()),
      );
      await page.locator('[data-testid="developer-df-properties-save"]').click();
      const propsResponse = await propsPut;
      expect(propsResponse.status(), await propsResponse.text()).toBe(200);

      let detail = unwrapDisplayFormat(
        (
          await inPageJson(
            page,
            `/Rhythmyx/services/displayformats/${encodeURIComponent(formatName)}`,
            "GET",
          )
        ).text,
      );
      let customs = customPropertiesOf(detail);
      expect(customs).toHaveLength(1);
      expect(customs[0].propertyName).toBe("qa9409key");
      expect(customs[0].propertyValue).toBe("qa9409value");

      // An unrelated label save (lock Save) must preserve the stored custom property.
      await openCreatedDetail(page, formatName);
      await page.locator('[data-testid="developer-df-tab-general"]').click();
      await expect(page.locator('[data-testid="developer-df-property-name-0"]')).toHaveValue(
        "qa9409key",
      );
      await expect(page.locator('[data-testid="developer-df-property-value-0"]')).toHaveValue(
        "qa9409value",
      );
      await page.locator('[data-testid="developer-df-lock-edit"]').click();
      await page.locator('[data-testid="developer-df-label"]').fill(`${formatName} renamed`);
      const labelPut = page.waitForResponse(
        (response) =>
          response.request().method() === "PUT" &&
          /\/services\/displayformats\/[^/?]+/.test(response.url()),
      );
      await page.locator('[data-testid="developer-df-lock-save"]').click();
      const labelResponse = await labelPut;
      expect(labelResponse.status(), await labelResponse.text()).toBe(200);

      detail = unwrapDisplayFormat(
        (
          await inPageJson(
            page,
            `/Rhythmyx/services/displayformats/${encodeURIComponent(formatName)}`,
            "GET",
          )
        ).text,
      );
      customs = customPropertiesOf(detail);
      expect(customs).toHaveLength(1);
      expect(customs[0].propertyValue).toBe("qa9409value");

      // Removing the row and saving the section clears the custom property.
      await openCreatedDetail(page, formatName);
      await page.locator('[data-testid="developer-df-tab-general"]').click();
      await page.locator('[data-testid="developer-df-lock-edit"]').click();
      await page.locator('[data-testid="developer-df-property-remove-0"]').click();
      const removePut = page.waitForResponse(
        (response) =>
          response.request().method() === "PUT" &&
          /\/services\/displayformats\/[^/?]+/.test(response.url()),
      );
      await page.locator('[data-testid="developer-df-properties-save"]').click();
      const removeResponse = await removePut;
      expect(removeResponse.status(), await removeResponse.text()).toBe(200);

      detail = unwrapDisplayFormat(
        (
          await inPageJson(
            page,
            `/Rhythmyx/services/displayformats/${encodeURIComponent(formatName)}`,
            "GET",
          )
        ).text,
      );
      expect(customPropertiesOf(detail)).toHaveLength(0);
    } catch (e) {
      primaryErr = e;
    } finally {
      try {
        if (created) {
          const del = await inPageJson(
            page,
            `/Rhythmyx/services/displayformats/${encodeURIComponent(formatName)}`,
            "DELETE",
          );
          expect(
            del.status,
            `DELETE cleanup should be 204 (got ${del.status}): ${del.text}`,
          ).toBe(204);

          await openDisplayFormatsCatalog(page);
          await expect(
            page.locator(
              catalogOpenByExactName("developer-df-open", "data-df-name", formatName),
            ),
          ).toHaveCount(0);
        }
      } catch (e) {
        primaryErr = primaryErr || e;
      }
    }
    if (primaryErr) {
      throw primaryErr;
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
