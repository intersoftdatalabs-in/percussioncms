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
 * Developer Workbench uncovered editors/panels (#8957 / parent #1690).
 *
 * Direct live-H2 QA coverage for the four Developer Workbench panels that
 * had zero Playwright references in the audit:
 * - PipelineHooksEditor (Developer → Pipelines → resource tab → lifecycle hooks)
 * - VirtualSiteSourcePanel (Developer → Sites → detail → Source tab)
 * - KeywordEditorPanel (Developer → Keywords → new wizard / detail editor)
 * - ItemFilterDetailPanel (Developer → Item Filters → detail editor)
 *
 * Every test asserts the rendered panel, exercises one interactive
 * edit/validation path, and cancels/restores so no server write is made and
 * the H2 cell stays clean.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-workbench-uncovered-panels.spec.js
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  catalogRowsSelector,
  catalogOpenByExactName,
} = require("./helpers/developer-catalog-selectors");

function developerSectionUrl(section) {
  const q = new URLSearchParams({
    entry: "developer",
    section,
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function attachGuards(page) {
  const pageErrors = [];
  const consoleErrors = [];
  const failedResponses = [];
  const requests = [];
  page.on("pageerror", (err) => {
    pageErrors.push(String(err && err.message ? err.message : err));
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const loc = msg.location();
      consoleErrors.push({ text: msg.text(), url: (loc && loc.url) || "" });
    }
  });
  page.on("response", (response) => {
    if (response.status() >= 400) {
      failedResponses.push({
        status: response.status(),
        method: response.request().method(),
        url: response.url(),
      });
    }
  });
  page.on("request", (request) => {
    requests.push({ method: request.method(), url: request.url() });
  });
  return { pageErrors, consoleErrors, failedResponses, requests };
}

function isKnownMissingShellAsset(url) {
  return (
    /rx_resources\/css\/(?:bootstrap|googleFonts)/i.test(url) ||
    /favicon/i.test(url)
  );
}

/**
 * The keyword/item-filter detail ACL section probes
 * GET /services/acls/object/{guid}; seeded objects without an ACL entry answer
 * 404 and the panel renders its empty ACL state. Any other 4xx/5xx fails.
 */
function isExpectedAclObject404(status, url) {
  return status === 404 && /\/services\/acls\/object\/[^/?#]+(?:\?|$)/i.test(url);
}

function assertConsoleClean(pageErrors, consoleErrors, failedResponses) {
  expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
  const unexpected = consoleErrors.filter(({ text, url }) => {
    if (isKnownMissingShellAsset(url) || isKnownMissingShellAsset(text)) {
      return false;
    }
    if (isExpectedAclObject404(404, url)) {
      return false;
    }
    return true;
  });
  expect(
    unexpected,
    `console error: ${unexpected.map((e) => `${e.text} [${e.url}]`).join(" | ")}`,
  ).toEqual([]);
  const unexpectedResponses = failedResponses.filter(
    ({ status, url }) =>
      !isKnownMissingShellAsset(url) && !isExpectedAclObject404(status, url),
  );
  expect(
    unexpectedResponses,
    `failed responses: ${unexpectedResponses
      .map((r) => `${r.method} ${r.url} -> ${r.status}`)
      .join(" | ")}`,
  ).toEqual([]);
}

function countWrites(requests, methodPattern, urlPattern) {
  return requests.filter(
    (r) => methodPattern.test(r.method) && urlPattern.test(r.url),
  ).length;
}

async function openDeveloperSection(page, section, testIds) {
  await page.goto(developerSectionUrl(section), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const settled = page.locator(
    testIds.map((id) => `[data-testid="${id}"]`).join(", "),
  );
  await expect(settled.first()).toBeVisible({ timeout: 30_000 });
}

test.describe("Developer Workbench uncovered panels (#8957 / parent #1690)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(180_000);
    await loginAsAdmin(page);
  });

  test(
    "PipelineHooksEditor renders, validates a hook without an extension ref, and cancels without saving",
    { tag: ["@developer", "@pipelines", "@issue-8957"] },
    async ({ page }) => {
      const { pageErrors, consoleErrors, failedResponses, requests } = attachGuards(page);
      const hooksWrite = /PUT/;
      const hooksUrl = /\/services\/pipelines\/[^/?#]+\/resources\/[^/?#]+\/hooks(?:\?|$)/i;

      await openDeveloperSection(page, "pipelines", [
        "developer-pipe-panel",
        "developer-pipe-empty",
        "developer-pipe-error",
      ]);
      const listError = page.locator('[data-testid="developer-pipe-error"]');
      if (await listError.isVisible()) {
        throw new Error(`Pipelines catalog error: ${(await listError.innerText()).trim()}`);
      }
      const empty = page.locator('[data-testid="developer-pipe-empty"]');
      if (await empty.isVisible()) {
        throw new Error("Pipelines catalog empty on H2 (expected applications)");
      }
      await expect(page.locator('[data-testid="developer-pipe-table"]')).toBeVisible();

      const opens = page.locator('[data-testid="developer-pipe-open"][data-pipe-name]');
      await expect(opens.first()).toBeVisible({ timeout: 20_000 });
      const names = [];
      const openCount = await opens.count();
      for (let i = 0; i < openCount; i++) {
        const name = ((await opens.nth(i).getAttribute("data-pipe-name")) || "").trim();
        if (name) names.push(name);
      }
      const candidates = [
        ...names.filter((n) => /^sys_/i.test(n)),
        ...names.filter((n) => !/^sys_/i.test(n)),
      ];
      expect(candidates.length, "pipeline names from catalog").toBeGreaterThan(0);

      // Explicitly require a pipeline with a selectable resource (#8957):
      // prepareHooksSave gates on the resource name first, so a pipeline with
      // no datasets would fail with the resource-name error and never exercise
      // hook extension-reference validation. Select a resource explicitly
      // (from the invoke-resource datalist when the default is empty), require
      // the hooks GET to actually resolve (200, or a panel-handled 404), and
      // only then assert the extension-reference error below. A candidate
      // with neither a default resource nor a datalist option is skipped;
      // exhausting every candidate fails the test instead of passing vacuously.
      let pipelineWithResource = null;
      for (const candidate of candidates) {
        const candidateHooksGet = page.waitForResponse(
          (r) => hooksUrl.test(r.url()) && r.request().method() === "GET",
          { timeout: 30_000 },
        );
        // Abandoned candidates are never awaited; keep a handler attached so
        // their eventual timeout cannot surface as an unhandled rejection.
        // mkd-code-review[patterns.hard_gate]: adjudicated intentional tests.empty-catch (issue #8957; precedent #7211) — abandoned-candidate timeout only; the selected candidate's hooks GET is awaited and status-asserted below.
        candidateHooksGet.catch(() => {});
        await page
          .locator(catalogOpenByExactName("developer-pipe-open", "data-pipe-name", candidate))
          .click();
        await expect(page.locator('[data-testid="developer-pipe-detail"]')).toBeVisible({
          timeout: 20_000,
        });
        await expect(page.locator('[data-testid="developer-pipe-detail-loading"]')).toHaveCount(0, {
          timeout: 30_000,
        });
        const detailError = page.locator('[data-testid="developer-pipe-detail-error"]');
        if (await detailError.isVisible()) {
          await page.locator('[data-testid="developer-pipe-back"]').click();
          await expect(page.locator('[data-testid="developer-pipe-panel"]')).toBeVisible({
            timeout: 20_000,
          });
          continue;
        }

        await page.locator('[data-testid="developer-pipe-tab-io"]').click();
        await expect(page.locator('[data-testid="developer-pipe-hooks"]')).toBeVisible({
          timeout: 15_000,
        });
        await expect(page.locator('[data-testid="developer-pipe-hooks-pre"]')).toBeVisible();

        // The invoke-resource input lives in the Runtime tab (hidden while
        // the I/O tab is active); inputValue still reads the default
        // resource the panel derived from the pipeline datasets.
        const resourceInput = page.locator('[data-testid="developer-pipe-invoke-resource"]');
        let resourceName = ((await resourceInput.inputValue()) || "").trim();
        if (!resourceName) {
          const options = page.locator("#developer-pipe-invoke-resource-list option");
          const optionCount = await options.count();
          let selected = "";
          for (let i = 0; i < optionCount; i++) {
            const value = ((await options.nth(i).getAttribute("value")) || "").trim();
            if (value) {
              selected = value;
              break;
            }
          }
          if (!selected) {
            await page.locator('[data-testid="developer-pipe-back"]').click();
            await expect(page.locator('[data-testid="developer-pipe-panel"]')).toBeVisible({
              timeout: 20_000,
            });
            continue;
          }
          // Fill via the Runtime tab where the input is visible, then
          // return to the I/O tab for the hooks editor interactions.
          await page.locator('[data-testid="developer-pipe-tab-runtime"]').click();
          await expect(resourceInput).toBeVisible();
          await resourceInput.fill(selected);
          await expect(resourceInput).toHaveValue(selected);
          resourceName = selected;
          await page.locator('[data-testid="developer-pipe-tab-io"]').click();
          await expect(page.locator('[data-testid="developer-pipe-hooks"]')).toBeVisible({
            timeout: 15_000,
          });
        }
        expect(resourceName, `resource for pipeline ${candidate}`).toBeTruthy();

        const hooksResponse = await candidateHooksGet;
        expect(
          hooksResponse.status() === 200 || hooksResponse.status() === 404,
          `hooks GET for ${candidate}/${resourceName} status`,
        ).toBe(true);
        pipelineWithResource = candidate;
        break;
      }
      if (!pipelineWithResource) {
        throw new Error(
          `No pipeline with a selectable resource on the H2 cell (tried: ${candidates.join(", ")})`,
        );
      }

      await page.locator('[data-testid="developer-pipe-lock-edit"]').click();
      await expect(page.locator('[data-testid="developer-pipe-lock-cancel"]')).toBeEnabled({
        timeout: 10_000,
      });

      const preExtensions = page.locator(
        '[data-testid^="developer-pipe-hooks-pre-"][data-testid$="-extension"]',
      );
      const before = await preExtensions.count();
      await page.locator('[data-testid="developer-pipe-hooks-pre-add"]').click();
      const newExtension = page.locator(
        `[data-testid="developer-pipe-hooks-pre-${before}-extension"]`,
      );
      await expect(newExtension).toBeVisible();
      await expect(newExtension).toHaveValue("");

      const writesBefore = countWrites(requests, hooksWrite, hooksUrl);
      await page.locator('[data-testid="developer-pipe-hooks-save"]').click();
      const error = page.locator('[data-testid="developer-pipe-hooks-error"]');
      await expect(error).toBeVisible({ timeout: 10_000 });
      // Resource was explicitly selected above, so the only acceptable
      // validation failure here is the missing extension reference.
      await expect(error).toContainText(/extension reference/i);
      await expect(error).not.toContainText(/resource name/i);
      expect(
        countWrites(requests, hooksWrite, hooksUrl),
        "client-side hook validation must not PUT hooks",
      ).toBe(writesBefore);

      // Remove the draft row, then cancel edit mode to discard any draft state.
      await page.locator(`[data-testid="developer-pipe-hooks-pre-${before}-remove"]`).click();
      await expect(newExtension).toHaveCount(0);
      if (before === 0) {
        await expect(page.locator('[data-testid="developer-pipe-hooks-pre-empty"]')).toBeVisible();
      } else {
        await expect(preExtensions).toHaveCount(before);
      }
      await page.locator('[data-testid="developer-pipe-lock-cancel"]').click();
      await expect(page.locator('[data-testid="developer-pipe-lock-edit"]')).toBeEnabled({
        timeout: 10_000,
      });
      await expect(page.locator('[data-testid="developer-pipe-hooks-save"]')).toBeDisabled();

      await page.locator('[data-testid="developer-pipe-back"]').click();
      await expect(page.locator('[data-testid="developer-pipe-panel"]')).toBeVisible({
        timeout: 20_000,
      });
      expect(
        countWrites(requests, hooksWrite, hooksUrl),
        "no hook PUT may be issued by validation/cancel",
      ).toBe(writesBefore);
      await page.screenshot({ path: "test-results/live-proof-8957-pipeline-hooks.png" });
      assertConsoleClean(pageErrors, consoleErrors, failedResponses);
    },
  );

  test(
    "VirtualSiteSourcePanel renders, validates a missing root path, and restores the source kind",
    { tag: ["@developer", "@sites", "@issue-8957"] },
    async ({ page }) => {
      const { pageErrors, consoleErrors, failedResponses, requests } = attachGuards(page);
      const virtualPutMethod = /PUT/;
      const virtualUrl = /\/services\/sites\/[^/?#]+\/virtual\/?$/i;

      await openDeveloperSection(page, "sites", [
        "developer-site-panel",
        "developer-site-empty",
        "developer-site-error",
      ]);
      const listError = page.locator('[data-testid="developer-site-error"]');
      if (await listError.isVisible()) {
        throw new Error(`Sites catalog error: ${(await listError.innerText()).trim()}`);
      }
      const empty = page.locator('[data-testid="developer-site-empty"]');
      if (await empty.isVisible()) {
        throw new Error("Sites catalog empty on H2 (expected seeded site rows)");
      }

      const rows = page.locator(catalogRowsSelector("developer-site-row"));
      await expect(rows.first()).toBeVisible({ timeout: 15_000 });
      await rows.first().locator('[data-testid="developer-site-open"]').click();
      await expect(page.locator('[data-testid="developer-site-detail"]')).toBeVisible({
        timeout: 15_000,
      });

      await page.locator('[data-testid="developer-site-tab-source"]').click();
      await expect(page.locator('[data-testid="developer-site-virtual"]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.locator('[data-testid="developer-site-virtual-title"]')).toBeVisible();

      const form = page.locator('[data-testid="developer-site-virtual-form"]');
      const loadError = page.locator('[data-testid="developer-site-virtual-error"]');
      await expect(form.or(loadError).first()).toBeVisible({ timeout: 20_000 });
      if (!(await form.isVisible())) {
        await page.locator('[data-testid="developer-site-virtual-retry"]').click();
        await expect(form).toBeVisible({ timeout: 20_000 });
      }

      const kind = page.locator('[data-testid="developer-site-virtual-source-kind"]');
      await expect(kind).toBeVisible();
      await expect(page.locator('[data-testid="developer-site-virtual-save"]')).toBeVisible();
      const originalKind = await kind.inputValue();

      await kind.selectOption("csv-filesystem");
      const rootPath = page.locator('[data-testid="developer-site-virtual-root-path"]');
      await expect(rootPath).toBeVisible();
      await expect(page.locator('[data-testid="developer-site-virtual-csv-hint"]')).toBeVisible();
      await expect(
        page.locator('[data-testid="developer-site-virtual-build-section"]'),
      ).toBeVisible();
      await rootPath.fill("");

      const writesBefore = countWrites(requests, virtualPutMethod, virtualUrl);
      await page.locator('[data-testid="developer-site-virtual-save"]').click();
      const validationError = page.locator('[data-testid="developer-site-virtual-error"]');
      await expect(validationError).toBeVisible({ timeout: 10_000 });
      await expect(validationError).toContainText(/Root path is required/i);
      expect(
        countWrites(requests, virtualPutMethod, virtualUrl),
        "missing root path must not PUT /virtual",
      ).toBe(writesBefore);
      await expect(page.locator('[data-testid="developer-site-virtual-saved"]')).toHaveCount(0);

      // Restore the original source kind locally; nothing was persisted.
      await kind.selectOption(originalKind);
      await expect(kind).toHaveValue(originalKind);
      if (originalKind === "repository" || originalKind === "") {
        await expect(rootPath).toHaveCount(0);
        await expect(
          page.locator('[data-testid="developer-site-virtual-build-section"]'),
        ).toHaveCount(0);
      }

      await page.locator('[data-testid="developer-site-back"]').click();
      await expect(rows.first()).toBeVisible({ timeout: 15_000 });
      expect(
        countWrites(requests, virtualPutMethod, virtualUrl),
        "validation/cancel must not persist a virtual site change",
      ).toBe(writesBefore);
      await page.screenshot({ path: "test-results/live-proof-8957-virtual-site.png" });
      assertConsoleClean(pageErrors, consoleErrors, failedResponses);
    },
  );

  test(
    "KeywordEditorPanel validates the create wizard and an edit-mode blank label without writing",
    { tag: ["@developer", "@keywords", "@issue-8957"] },
    async ({ page }) => {
      const { pageErrors, consoleErrors, failedResponses, requests } = attachGuards(page);
      const keywordWriteMethod = /POST|PUT|DELETE/;
      const keywordUrl = /\/services\/keywords(?:\/|\?|$)/i;

      await openDeveloperSection(page, "keywords", [
        "developer-kw-panel",
        "developer-kw-error",
        "developer-kw-loading",
      ]);
      const listError = page.locator('[data-testid="developer-kw-error"]');
      if (await listError.isVisible()) {
        throw new Error(`Keywords catalog error: ${(await listError.innerText()).trim()}`);
      }
      const panel = page.locator('[data-testid="developer-kw-panel"]');
      await expect(panel).toBeVisible({ timeout: 30_000 });

      // Create wizard: blank label blocks Next; cancel without POST.
      const draftLabel = `Qa8957${Date.now()}`;
      let writesBefore = countWrites(requests, keywordWriteMethod, keywordUrl);
      await page.locator('[data-testid="developer-kw-new"]').click();
      await expect(page.locator('[data-testid="developer-kw-editor"]')).toBeVisible();
      await expect(page.locator('[data-testid="developer-kw-editor-title"]')).toBeVisible();
      const next = page.locator('[data-testid="developer-kw-create-wizard-next"]');
      await expect(next).toBeDisabled();
      await page.locator('[data-testid="developer-kw-label"]').fill(draftLabel);
      await expect(next).toBeEnabled();
      await next.click();
      await expect(page.locator('[data-testid="developer-kw-choices"]')).toBeVisible();
      await expect(page.locator('[data-testid="developer-kw-save"]')).toBeVisible();
      expect(
        countWrites(requests, keywordWriteMethod, keywordUrl),
        "advancing the create wizard must not write a keyword",
      ).toBe(writesBefore);

      await page.locator('[data-testid="developer-kw-cancel"]').click();
      await expect(panel).toBeVisible({ timeout: 20_000 });
      await expect(
        page.locator(`[data-testid="developer-kw-open"][aria-label="Open ${draftLabel}"]`),
      ).toHaveCount(0);
      expect(
        countWrites(requests, keywordWriteMethod, keywordUrl),
        "cancelling create must not write a keyword",
      ).toBe(writesBefore);

      // Existing keyword (when the cell has seeded rows): blank label edit is rejected.
      const openButtons = page.locator('[data-testid="developer-kw-open"]');
      if ((await openButtons.count()) > 0) {
        await openButtons.first().click();
        await expect(page.locator('[data-testid="developer-kw-editor"]')).toBeVisible({
          timeout: 20_000,
        });
        await expect(page.locator('[data-testid="developer-kw-keyword-label"]')).toBeVisible({
          timeout: 20_000,
        });
        const labelText = page.locator('[data-testid="developer-kw-keyword-label-text"]');
        await expect(labelText).toHaveAttribute("data-keyword-label", /\S+/);
        const originalLabel = await labelText.getAttribute("data-keyword-label");

        writesBefore = countWrites(requests, keywordWriteMethod, keywordUrl);
        await page.locator('[data-testid="developer-kw-keyword-label-edit"]').click();
        const labelInput = page.locator('[data-testid="developer-kw-keyword-label-input"]');
        await expect(labelInput).toHaveValue(originalLabel);
        await labelInput.fill("   ");
        await page.locator('[data-testid="developer-kw-keyword-label-save"]').click();
        const labelError = page.locator('[data-testid="developer-kw-keyword-label-error"]');
        await expect(labelError).toBeVisible({ timeout: 10_000 });
        await expect(labelError).toContainText(/keyword label/i);
        expect(
          countWrites(requests, keywordWriteMethod, keywordUrl),
          "a blank keyword label must not update the keyword",
        ).toBe(writesBefore);
        await expect(labelText).toHaveAttribute("data-keyword-label", originalLabel);

        await page.locator('[data-testid="developer-kw-keyword-label-cancel"]').click();
        await expect(labelInput).toHaveCount(0);
        await expect(labelText).toHaveAttribute("data-keyword-label", originalLabel);
        await page.screenshot({ path: "test-results/live-proof-8957-keyword-editor.png" });
        await page.locator('[data-testid="developer-kw-back"]').click();
        await expect(panel).toBeVisible({ timeout: 20_000 });
      } else {
        await page.screenshot({ path: "test-results/live-proof-8957-keyword-editor.png" });
      }

      assertConsoleClean(pageErrors, consoleErrors, failedResponses);
    },
  );

  test(
    "ItemFilterDetailPanel renders, validates inline rename, and restores a cancelled edit",
    { tag: ["@developer", "@item-filters", "@issue-8957"] },
    async ({ page }) => {
      const { pageErrors, consoleErrors, failedResponses, requests } = attachGuards(page);
      const writeMethod = /POST|PUT|DELETE/;
      // Covers the rename endpoint too: /services/itemfilters/{id}/rename
      // (POST, renameItemFilter) shares this prefix, so an unexpected rename
      // write is counted here instead of slipping past the guard.
      const itemFilterUrl = /\/services\/itemfilters(?:\/[^/?#]+)?(?:\/|\?|$)/i;

      await openDeveloperSection(page, "item-filters", [
        "developer-if-panel",
        "developer-if-error",
        "developer-if-loading",
      ]);
      const listError = page.locator('[data-testid="developer-if-error"]');
      if (await listError.isVisible()) {
        throw new Error(`Item filters catalog error: ${(await listError.innerText()).trim()}`);
      }
      const panel = page.locator('[data-testid="developer-if-panel"]');
      await expect(panel).toBeVisible({ timeout: 30_000 });
      const writesBefore = countWrites(requests, writeMethod, itemFilterUrl);

      const openButtons = page.locator('[data-testid="developer-if-open"]');
      if ((await openButtons.count()) > 0) {
        await openButtons.first().click();
        await expect(page.locator('[data-testid="developer-if-detail"]')).toBeVisible({
          timeout: 20_000,
        });
        const lockEdit = page.locator('[data-testid="developer-if-lock-edit"]');
        await expect(lockEdit).toBeVisible({ timeout: 20_000 });
        await expect(page.locator('[data-testid="developer-if-detail-loading"]')).toHaveCount(0, {
          timeout: 20_000,
        });
        const detailError = page.locator('[data-testid="developer-if-detail-error"]');
        if (await detailError.isVisible()) {
          throw new Error(`Item filter detail error: ${(await detailError.innerText()).trim()}`);
        }

        const nameInput = page.locator('[data-testid="developer-if-name"]');
        const descriptionInput = page.locator('[data-testid="developer-if-description"]');
        await expect(nameInput).toBeDisabled();
        await expect(descriptionInput).toBeDisabled();
        const originalDescription = await descriptionInput.inputValue();

        // Inline rename validation: whitespace/blank names keep Save disabled.
        await page.locator('[data-testid="developer-if-rename-edit"]').click();
        const renameInput = page.locator('[data-testid="developer-if-rename-name"]');
        const renameSave = page.locator('[data-testid="developer-if-rename-save"]');
        await expect(renameInput).toBeVisible();
        await renameInput.fill("bad name");
        await expect(renameSave).toBeDisabled();
        await renameInput.fill("");
        await expect(renameSave).toBeDisabled();
        await page.locator('[data-testid="developer-if-rename-cancel"]').click();
        await expect(renameInput).toHaveCount(0);

        // Lock edit, change description, then cancel: saved values restore.
        await lockEdit.click();
        await expect(descriptionInput).toBeEnabled();
        await expect(page.locator('[data-testid="developer-if-lock-cancel"]')).toBeEnabled({
          timeout: 10_000,
        });
        await descriptionInput.fill(`${originalDescription} qa8957-temp`);
        await expect(page.locator('[data-testid="developer-if-lock-save"]')).toBeEnabled();
        await page.locator('[data-testid="developer-if-lock-cancel"]').click();
        await expect(descriptionInput).toHaveValue(originalDescription);
        await expect(page.locator('[data-testid="developer-if-lock-save"]')).toBeDisabled();
        await page.screenshot({ path: "test-results/live-proof-8957-item-filter.png" });

        await page.locator('[data-testid="developer-if-back"]').click();
        await expect(panel).toBeVisible({ timeout: 20_000 });
      } else {
        // Empty catalog fallback: create-wizard validation + cancel (no write).
        await page.locator('[data-testid="developer-if-new"]').click();
        await expect(page.locator('[data-testid="developer-if-detail"]')).toBeVisible();
        const next = page.locator('[data-testid="developer-if-create-wizard-next"]');
        await expect(next).toBeDisabled();
        const nameInput = page.locator('[data-testid="developer-if-name"]');
        await nameInput.fill("bad name");
        await expect(next).toBeDisabled();
        await nameInput.fill(`qa8957${Date.now()}`);
        await expect(next).toBeEnabled();
        await page.screenshot({ path: "test-results/live-proof-8957-item-filter.png" });
        await page.locator('[data-testid="developer-if-back"]').click();
        await expect(panel).toBeVisible({ timeout: 20_000 });
      }

      expect(
        countWrites(requests, writeMethod, itemFilterUrl),
        "rename validation and cancelled edits must not write an item filter",
      ).toBe(writesBefore);
      assertConsoleClean(pageErrors, consoleErrors, failedResponses);
    },
  );
});
