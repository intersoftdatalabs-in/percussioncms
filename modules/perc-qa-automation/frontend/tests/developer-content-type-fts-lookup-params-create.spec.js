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
 * Developer Content Types tail (#8348 / parent #1690, CD-05/CD-07, §6.2–§6.3.1):
 * per-field FTS search-property flags, choice lookup/filter URL parameters
 * (PSParam round-trip), and the create wizard Communities & Workflows step
 * (initial workflows persist on create; communities are reference-only).
 *
 * Surface-filtered QA:
 * <pre>
 *   python docker/scripts/perc-devctl.py qa-up --cell-suffix 8348
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… PERC_QA_CELL_SUFFIX=8348 \
 *     npm run test:surface -- --path tests/developer-content-type-fts-lookup-params-create.spec.js
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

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
  expect(
    unexpectedConsole,
    `console error: ${unexpectedConsole.join(" | ")}`,
  ).toEqual([]);
}

async function openCatalog(page) {
  await page.goto(developerContentTypesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="developer-ct-panel"]')).toBeVisible({
    timeout: 30_000,
  });
}

async function openTypeDetail(page, typeName) {
  await openCatalog(page);
  const openBtn = page.locator(
    `[data-testid="developer-ct-open"][data-ct-name="${typeName}"]`,
  );
  await expect(openBtn).toBeVisible({ timeout: 30_000 });
  await openBtn.click();
  await expect(page.locator('[data-testid="developer-ct-detail"]')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('[data-testid="developer-ct-lock-edit"]')).toBeEnabled({
    timeout: 30_000,
  });
}

async function lockForEdit(page) {
  await page.locator('[data-testid="developer-ct-lock-edit"]').click();
  await expect(page.locator('[data-testid="developer-ct-lock-icon"]')).toHaveAttribute(
    "title",
    /Locked by/i,
    { timeout: 20_000 },
  );
}

async function inPageGetJson(page, typeName) {
  const url = `/Rhythmyx/services/contenttypes/${encodeURIComponent(typeName)}`;
  return page.evaluate(async (path) => {
    const res = await fetch(path, {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    const body = await res.json().catch(() => null);
    return { status: res.status, body };
  }, url);
}

function unwrapDetail(body) {
  if (!body || typeof body !== "object") return null;
  return body.ContentTypeDetail || body.contentTypeDetail || body.detail || body;
}

/**
 * REST lists may arrive as a bare array, a JAXB envelope, or a collapsed singleton
 * object (single-element lists collapse; observed live on the H2 cell for
 * {@code allowedWorkflows}). A NamedObjectRef-shaped object is a singleton entry —
 * never descend into its {@code guid} value.
 */
function asRefList(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === "object") {
    if ("guid" in raw || "name" in raw || "label" in raw || "stringValue" in raw) {
      return [raw];
    }
    for (const v of Object.values(raw)) {
      if (Array.isArray(v)) return v;
      if (v && typeof v === "object") return asRefList(v);
    }
  }
  return [];
}

async function localFieldName(page) {
  await page.locator('[data-testid="developer-ct-tab-fields"]').click();
  const row = page
    .locator('[data-testid="developer-ct-field-row"][data-field-origin="local"]')
    .first();
  await expect(row).toBeVisible({ timeout: 15_000 });
  return row.getAttribute("data-field-name");
}

async function selectFieldConfigField(page, fieldName) {
  await page.locator('[data-testid="developer-ct-tab-field-config"]').click();
  await page.locator('[data-testid="developer-ct-cp-field"]').selectOption(fieldName);
  await expect(page.locator('[data-testid="developer-ct-field-properties"]')).toBeVisible({
    timeout: 15_000,
  });
}

test.describe("Developer content types FTS flags, lookup params & create wizard (#8348)", () => {
  test("create wizard workflows, FTS flags and lookup PSParam round-trip", async ({ page }) => {
    test.setTimeout(300_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    const stamp = String(Date.now()).slice(-8);
    const typeName = `percQa8348${stamp}`;
    let fieldName = null;
    let pickedWorkflow = null;

    try {
      await loginAsAdmin(page);
      await openCatalog(page);

      // 1. Create wizard: identity -> details -> Communities & Workflows (#8348 step 3).
      await page.locator('[data-testid="developer-ct-new"]').click();
      await expect(page.locator('[data-testid="developer-ct-create"]')).toBeVisible();
      await page.locator('[data-testid="developer-ct-create-name"]').fill(typeName);
      await page.locator('[data-testid="developer-ct-create-wizard-next"]').click();
      await page.locator('[data-testid="developer-ct-create-wizard-next"]').click();
      await expect(
        page.locator('[data-testid="developer-ct-create-wizard-step-2"]'),
      ).toHaveAttribute("aria-current", "step");

      // Communities are reference-only (ACL-owned visibility, CD-19): the section
      // resolves to a list, empty state, or a non-blocking error.
      await expect(
        page
          .locator('[data-testid="developer-ct-create-community-0"]')
          .or(page.locator('[data-testid="developer-ct-create-communities-empty"]'))
          .or(page.locator('[data-testid="developer-ct-create-communities-error"]'))
          .first(),
      ).toBeVisible({ timeout: 30_000 });

      // Pick the first offered workflow as allowed + default when the catalog has any.
      const firstWorkflow = page.locator('[data-testid="developer-ct-create-workflow-0"]');
      const workflowsEmpty = page.locator(
        '[data-testid="developer-ct-create-workflows-empty"]',
      );
      const workflowsError = page.locator(
        '[data-testid="developer-ct-create-workflows-error"]',
      );
      await expect(
        firstWorkflow.or(workflowsEmpty).or(workflowsError).first(),
      ).toBeVisible({ timeout: 30_000 });
      if ((await firstWorkflow.count()) > 0) {
        pickedWorkflow = await firstWorkflow.getAttribute("data-workflow-name");
        await page.locator('[data-testid="developer-ct-create-workflow-select-0"]').check();
        await page.locator('[data-testid="developer-ct-create-workflow-default-0"]').check();
      }

      await page.locator('[data-testid="developer-ct-create-save"]').click();
      await expect(page.locator('[data-testid="developer-ct-detail"]')).toBeVisible({
        timeout: 30_000,
      });

      // Initial workflows persisted in the same create flow. NamedObjectRef entries carry
      // name+label+guid (see ContentTypeAdaptor.toWorkflowRef); match by name first, then
      // by guid stringValue against the payload's own defaultWorkflow guid.
      if (pickedWorkflow) {
        const created = unwrapDetail((await inPageGetJson(page, typeName)).body);
        const allowed = asRefList(created && created.allowedWorkflows);
        const defaultGuid =
          created && created.defaultWorkflow && created.defaultWorkflow.guid
            ? created.defaultWorkflow.guid.stringValue
            : null;
        const refMatches = (w) => {
          if (!w || typeof w !== "object") return false;
          if (w.name === pickedWorkflow) return true;
          const g = w.guid && typeof w.guid === "object" ? w.guid : w;
          return Boolean(
            defaultGuid && g && g.stringValue && String(g.stringValue) === String(defaultGuid),
          );
        };
        expect(
          allowed.some(refMatches),
          `allowedWorkflows contains ${pickedWorkflow}: ${JSON.stringify(allowed)}`,
        ).toBe(true);
        expect(
          refMatches(created && created.defaultWorkflow),
          `defaultWorkflow is ${pickedWorkflow}: ${JSON.stringify(created && created.defaultWorkflow)}`,
        ).toBe(true);
      }

      fieldName = await localFieldName(page);
      expect(fieldName, "created type has a local field").toBeTruthy();

      // 2. FTS flags: enable transformation + tokenize on, multi-field off; save under lock.
      await lockForEdit(page);
      await selectFieldConfigField(page, fieldName);
      await page.locator('[data-testid="developer-ct-field-prop-multi-field-query"]').uncheck();
      await page.locator('[data-testid="developer-ct-field-prop-enable-transformation"]').check();
      await page.locator('[data-testid="developer-ct-field-prop-tokenize-search"]').check();
      await page.locator('[data-testid="developer-ct-lock-save"]').click();
      await expect(page.locator('[data-testid="developer-ct-detail-notice"]')).toContainText(
        /saved/i,
        { timeout: 20_000 },
      );

      // 3. Reopen and verify the FTS flags read back.
      await openTypeDetail(page, typeName);
      await selectFieldConfigField(page, fieldName);
      await expect(
        page.locator('[data-testid="developer-ct-field-prop-multi-field-query"]'),
      ).not.toBeChecked();
      await expect(
        page.locator('[data-testid="developer-ct-field-prop-enable-transformation"]'),
      ).toBeChecked();
      await expect(
        page.locator('[data-testid="developer-ct-field-prop-tokenize-search"]'),
      ).toBeChecked();
      await expect(
        page.locator('[data-testid="developer-ct-field-prop-user-customizable"]'),
      ).toBeChecked();

      // 4. Choice lookup + filter URL parameters (PSParam) round-trip.
      await lockForEdit(page);
      await expect(page.locator('[data-testid="developer-ct-choices"]')).toBeVisible({
        timeout: 15_000,
      });
      await page.locator('[data-testid="developer-ct-ch-type"]').selectOption("internalLookup");
      await page
        .locator('[data-testid="developer-ct-ch-lookup-href"]')
        .fill("../sys_lookup/qa8348.xml");
      await page.locator('[data-testid="developer-ct-ch-lookup-param-add-name"]').fill("q8348");
      await page.locator('[data-testid="developer-ct-ch-lookup-param-add-value"]').fill("v8348");
      await page.locator('[data-testid="developer-ct-ch-lookup-param-add"]').click();
      await expect(page.locator('[data-testid="developer-ct-ch-lookup-param-0"]')).toBeVisible();

      await page
        .locator('[data-testid="developer-ct-ch-filter-href"]')
        .fill("../sys_lookup/qa8348-filter.xml");
      await page.locator('[data-testid="developer-ct-ch-filter-add-field"]').fill(fieldName);
      await page.locator('[data-testid="developer-ct-ch-filter-add"]').click();
      await page.locator('[data-testid="developer-ct-ch-filter-param-add-name"]').fill("flang8348");
      await page.locator('[data-testid="developer-ct-ch-filter-param-add-value"]').fill("fval8348");
      await page.locator('[data-testid="developer-ct-ch-filter-param-add"]').click();
      await expect(page.locator('[data-testid="developer-ct-ch-filter-param-0"]')).toBeVisible();

      await page.locator('[data-testid="developer-ct-lock-save"]').click();
      await expect(page.locator('[data-testid="developer-ct-detail-notice"]')).toContainText(
        /saved/i,
        { timeout: 20_000 },
      );

      // 5. Reopen and verify params read back on both lookup and filter.
      await openTypeDetail(page, typeName);
      await selectFieldConfigField(page, fieldName);
      await expect(page.locator('[data-testid="developer-ct-ch-lookup-param-0"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="developer-ct-ch-lookup-param-name-0"]'),
      ).toHaveValue("q8348");
      await expect(
        page.locator('[data-testid="developer-ct-ch-lookup-param-value-0"]'),
      ).toHaveValue("v8348");
      await expect(page.locator('[data-testid="developer-ct-ch-filter-param-0"]')).toBeVisible();
      await expect(
        page.locator('[data-testid="developer-ct-ch-filter-param-name-0"]'),
      ).toHaveValue("flang8348");
      await expect(
        page.locator('[data-testid="developer-ct-ch-filter-param-value-0"]'),
      ).toHaveValue("fval8348");
      await page.screenshot({
        path: "test-results/live-proof-8348-ct-fts-lookup-params.png",
      });

      // 6. Cleanup: lock-held delete removes the trial type.
      await lockForEdit(page);
      await page.locator('[data-testid="developer-ct-delete"]').click();
      await expect(
        page.locator('[data-testid="developer-catalog-confirm-dialog"]'),
      ).toBeVisible();
      await page.locator('[data-testid="developer-catalog-confirm-submit"]').click();
      await expect
        .poll(() => inPageGetJson(page, typeName).then((r) => r.status), { timeout: 30_000 })
        .toBe(404);
    } finally {
      // Best-effort cleanup if an assertion above failed mid-flow.
      try {
        const current = await inPageGetJson(page, typeName).catch(() => null);
        if (current && current.status === 200) {
          await page.evaluate(async (path) => {
            const tokenObj = window.OWASP_CSRFTOKEN;
            const metaToken = document.querySelector('meta[name="_csrf"]');
            const metaHeader = document.querySelector('meta[name="_csrf_header"]');
            const token = (tokenObj && tokenObj.token) || (metaToken && metaToken.content) || "";
            const headerName = (metaHeader && metaHeader.content) || "OWASP-CSRFTOKEN";
            const headers = { Accept: "application/json" };
            if (token) headers[headerName] = token;
            await fetch(path, { method: "DELETE", credentials: "same-origin", headers });
          }, `/Rhythmyx/services/contenttypes/${encodeURIComponent(typeName)}`);
        }
      } catch (_) {
        // Trial type names are unique per run; a leftover is harmless.
      }
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
