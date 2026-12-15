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
 * Developer Pipelines auxiliary-file bundle export/import (#8192 / parent #1690).
 *
 * Admin opens Developer → Pipelines, exports one classic XML Application as a
 * bundle zip (design XML plus auxiliary files, `GET .../exportBundle`), then
 * re-imports that bundle under a new name (`POST .../importBundle?name=`) and
 * asserts the imported application resolves cleanly (detail 200, validation
 * with zero errors, bundle re-export 200).
 *
 * Zip-slip safety is covered by unit tests (rest + sitemanage); this spec
 * proves the live H2 round-trip including the new detail-panel Export bundle
 * button (`developer-pipe-export-bundle`).
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-pipelines-bundle.spec.js
 *   perc-devctl qa-down
 * </pre>
 *
 * Optional: PIPELINE_APP_NAME=<exact catalog name> (default: first safe row).
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

function developerPipelinesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "pipelines",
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

async function openPipelinesCatalog(page) {
  await page.goto(developerPipelinesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-pipe-panel"]');
  const empty = page.locator('[data-testid="developer-pipe-empty"]');
  const listError = page.locator('[data-testid="developer-pipe-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await listError.isVisible()) {
    throw new Error(
      `Developer pipelines catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  if (await empty.isVisible()) {
    throw new Error("Developer pipelines catalog empty on H2 (expected applications)");
  }
  await expect(page.locator('[data-testid="developer-pipe-table"]')).toBeVisible();
}

/** Apps that must not be touched on a live H2 cell (shell / core CMS). */
const CRITICAL_PIPELINE_APPS = new Set([
  "administration",
  "cm",
  "rhythmyx",
  "webservices",
]);

async function resolvePipelineAppName(page) {
  const preferred = (process.env.PIPELINE_APP_NAME || "").trim();
  if (preferred) {
    return preferred;
  }
  const opens = page.locator('[data-testid="developer-pipe-open"][data-pipe-name]');
  await expect(opens.first()).toBeVisible({ timeout: 20_000 });
  const count = await opens.count();
  const names = [];
  for (let i = 0; i < count; i++) {
    const name = ((await opens.nth(i).getAttribute("data-pipe-name")) || "").trim();
    if (name) names.push(name);
  }
  if (names.length === 0) {
    throw new Error("No pipeline open controls with data-pipe-name");
  }
  const safe = names.filter((n) => !CRITICAL_PIPELINE_APPS.has(n.toLowerCase()));
  const sysPreferred = safe.find((n) => /^sys_/i.test(n));
  const chosen = sysPreferred || safe[0] || names[0];
  if (CRITICAL_PIPELINE_APPS.has(chosen.toLowerCase())) {
    throw new Error(
      `Only critical pipeline apps available (${chosen}); set PIPELINE_APP_NAME to a safe app`,
    );
  }
  return chosen;
}

async function openPipelineByName(page, name) {
  const open = page.locator(
    catalogOpenByExactName("developer-pipe-open", "data-pipe-name", name),
  );
  await expect(open, `expected catalog open for ${name}`).toBeVisible({
    timeout: 20_000,
  });
  await open.click();
  await expect(page.locator('[data-testid="developer-pipe-detail"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="developer-pipe-detail-loading"]')).toHaveCount(0, {
    timeout: 30_000,
  });
  const detailError = page.locator('[data-testid="developer-pipe-detail-error"]');
  if (await detailError.isVisible()) {
    throw new Error(`Pipeline detail error: ${(await detailError.innerText()).trim()}`);
  }
}

/**
 * List zip entry names without a dependency: read the End-of-Central-Directory,
 * then walk the central directory file headers (signatures PK\x05\x06 / PK\x01\x02).
 */
function listZipEntryNames(bytes) {
  const buf = Buffer.from(bytes);
  if (buf.length < 22 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
    throw new Error("not a zip archive (missing PK magic)");
  }
  let eocd = -1;
  const minStart = Math.max(0, buf.length - (65557 + 22));
  for (let i = buf.length - 22; i >= minStart; i--) {
    if (
      buf[i] === 0x50 &&
      buf[i + 1] === 0x4b &&
      buf[i + 2] === 0x05 &&
      buf[i + 3] === 0x06
    ) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) {
    throw new Error("zip End-of-Central-Directory not found");
  }
  const totalEntries = buf.readUInt16LE(eocd + 10);
  const centralOffset = buf.readUInt32LE(eocd + 16);
  const names = [];
  let pos = centralOffset;
  for (let n = 0; n < totalEntries; n++) {
    if (
      buf[pos] !== 0x50 ||
      buf[pos + 1] !== 0x4b ||
      buf[pos + 2] !== 0x01 ||
      buf[pos + 3] !== 0x02
    ) {
      throw new Error(`bad central directory header at entry ${n}`);
    }
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const nameStart = pos + 46;
    names.push(buf.toString("utf8", nameStart, nameStart + nameLen));
    pos = nameStart + nameLen + extraLen + commentLen;
  }
  return names;
}

test.describe("Developer Pipelines auxiliary-file bundle (#8192)", () => {
  test(
    "Admin exports bundle zip, re-imports under a new name, validation is clean",
    { tag: ["@developer", "@pipelines", "@bundle"] },
    async ({ page }) => {
      test.setTimeout(240_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      await openPipelinesCatalog(page);

      const appName = await resolvePipelineAppName(page);
      await openPipelineByName(page, appName);

      // The detail panel offers the bundle export next to the XML export.
      const bundleBtn = page.locator('[data-testid="developer-pipe-export-bundle"]');
      await expect(bundleBtn).toBeVisible({ timeout: 10_000 });
      await expect(bundleBtn).toBeEnabled({ timeout: 10_000 });

      const bundleWait = page.waitForResponse(
        (r) =>
          /\/services\/pipelines\/[^/?#]+\/exportBundle/i.test(r.url()) &&
          r.request().method() === "GET",
        { timeout: 45_000 },
      );
      await bundleBtn.click();
      const bundleResp = await bundleWait;
      const bundleStatus = bundleResp.status();
      const bundleBody = await bundleResp.body();
      expect(bundleStatus, "GET exportBundle status").toBe(200);
      const bundleType = (bundleResp.headers()["content-type"] || "").toLowerCase();
      expect(bundleType, `exportBundle content-type=${bundleType}`).toContain("zip");
      expect(bundleBody.length, "bundle is non-trivial").toBeGreaterThan(4);
      expect(bundleBody[0], "zip magic PK").toBe(0x50);
      expect(bundleBody[1], "zip magic PK").toBe(0x4b);
      const disposition = (
        bundleResp.headers()["content-disposition"] || ""
      ).toLowerCase();
      expect(disposition, "bundle has attachment Content-Disposition").toContain("attachment");
      expect(disposition, "bundle filename is a zip").toContain(".zip");

      // The bundle carries the design document; auxiliary files ride as files/*.
      const entries = listZipEntryNames(bundleBody);
      expect(entries, `bundle entries=${entries.join(",")}`).toContain("application.xml");
      for (const entry of entries) {
        expect(entry, `bundle entry is layout-clean: ${entry}`).toMatch(
          /^(application\.xml|files\/.+)$/,
        );
        expect(entry, `bundle entry has no traversal: ${entry}`).not.toContain("..");
      }

      // Re-import the bundle under a fresh name (create-only rename on import).
      const cloneName = `${appName}_bundle_${Date.now().toString(36)}`.slice(0, 60);
      const importResp = await page.request.post(
        `${BASE_URL}/Rhythmyx/services/pipelines/importBundle?name=${encodeURIComponent(cloneName)}`,
        {
          headers: { "Content-Type": "application/zip", Accept: "application/json" },
          data: bundleBody,
        },
      );
      const importText = await importResp.text();
      expect(importResp.status(), `POST importBundle status resp=${importText.slice(0, 300)}`).toBe(
        200,
      );
      const created = JSON.parse(importText);
      const createdName =
        (created && (created.name || (created.ApplicationDetail || {}).name)) || "";
      expect(createdName, `imported detail name=${importText.slice(0, 300)}`).toBe(cloneName);

      // The imported application resolves: detail 200, validation zero errors,
      // bundle re-export 200 (auxiliary files in place on the server).
      const detailResp = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/pipelines/${encodeURIComponent(cloneName)}`,
        { headers: { Accept: "application/json" } },
      );
      expect(detailResp.status(), "imported detail GET status").toBe(200);

      const validationResp = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/pipelines/${encodeURIComponent(cloneName)}/validation`,
        { headers: { Accept: "application/json" } },
      );
      expect(validationResp.status(), "imported validation GET status").toBe(200);
      const validation = await validationResp.json();
      const errorCount =
        validation.errorCount ?? (validation.ApplicationValidationResult || {}).errorCount ?? 1;
      expect(errorCount, `validation errors=${JSON.stringify(validation).slice(0, 500)}`).toBe(0);

      const reExportResp = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/pipelines/${encodeURIComponent(cloneName)}/exportBundle`,
        { headers: { Accept: "application/zip" } },
      );
      expect(reExportResp.status(), "clone bundle re-export status").toBe(200);
      const reExportBody = await reExportResp.body();
      expect(listZipEntryNames(reExportBody)).toContain("application.xml");

      // C5 live proof: passing bundle surface (detail shows the clone).
      await page.goto(developerPipelinesUrl(), { waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="developer-pipe-table"]')).toBeVisible({
        timeout: 30_000,
      });
      await page.screenshot({
        path: `test-results/live-proof-8192-pipelines-bundle.png`,
      });

      // Best-effort cleanup: remove the timestamped clone so repeated runs
      // stay tidy (delete failures never fail the spec).
      await page
        .request.delete(
          `${BASE_URL}/Rhythmyx/services/pipelines/${encodeURIComponent(cloneName)}`,
        )
        .catch(() => null);

      assertConsoleClean(pageErrors, consoleErrors);
    },
  );
});
