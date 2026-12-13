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
 * Developer File Explorer read-only preview + download (#8121 / parent #1690).
 *
 * Admin opens a file under an allow-listed root and gets a size-capped
 * UTF-8 preview (binary files show a guard notice instead of crashing);
 * Download streams the raw bytes. Path traversal is rejected (400).
 *
 * Requires `fileExplorer.allowListedRoots` on the QA cell (e.g.
 * `rx_resources=rx_resources`). Empty catalog or a root without any file
 * entry is a setup failure, not a skip.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… TEST_DB_TYPE=h2 \
 *     TEST_PRODUCT=cms \
 *     npm run test:surface -- --path tests/developer-file-explorer-preview.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL, adminBasicAuthHeaders } = require("./helpers/auth");
const {
  TEST_IDS,
  developerFileExplorerUrl,
  developerFileExplorerRestUrl,
  unwrapFileExplorerRoots,
  unexpectedConsoleErrors,
} = require("./helpers/developer-file-explorer-surface");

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

function childrenUrl(rest, rootId, path) {
  const base = `${rest}/${encodeURIComponent(rootId)}/children`;
  if (!path) return base;
  return `${base}?path=${encodeURIComponent(path)}`;
}

function contentUrl(rest, rootId, path) {
  return `${rest}/${encodeURIComponent(rootId)}/content?path=${encodeURIComponent(path)}`;
}

function downloadUrl(rest, rootId, path) {
  return `${rest}/${encodeURIComponent(rootId)}/download?path=${encodeURIComponent(path)}`;
}

/**
 * Find one file entry under a root (root level first, then one level of
 * directories). Returns `{ relativePath, name }`.
 */
async function findFileEntry(request, rest, headers, rootId) {
  const roots = [""];
  const first = await request.get(childrenUrl(rest, rootId, ""), { headers });
  expect(first.status(), "children root status").toBe(200);
  const entries = await first.json();
  const list = Array.isArray(entries)
    ? entries
    : (entries.FileExplorerEntry || entries.fileExplorerEntry || entries.children || []);
  for (const e of list) {
    if (e && e.directory === false && typeof e.relativePath === "string") {
      return { relativePath: e.relativePath, name: e.name };
    }
  }
  for (const e of list) {
    if (e && e.directory === true && typeof e.relativePath === "string") {
      roots.push(e.relativePath);
    }
  }
  for (const dir of roots.slice(1)) {
    const res = await request.get(childrenUrl(rest, rootId, dir), { headers });
    if (res.status() !== 200) continue;
    const body = await res.json();
    const kids = Array.isArray(body)
      ? body
      : (body.FileExplorerEntry || body.fileExplorerEntry || body.children || []);
    for (const k of kids) {
      if (k && k.directory === false && typeof k.relativePath === "string") {
        return { relativePath: k.relativePath, name: k.name };
      }
    }
  }
  return null;
}

test.describe("Developer File Explorer preview + download (#8121 / #1690)", () => {
  test(
    "REST: preview/download reject traversal and serve a real file",
    { tag: ["@developer", "@file-explorer", "@preview"] },
    async ({ request }) => {
      test.setTimeout(30_000);
      const headers = {
        ...adminBasicAuthHeaders(),
        Accept: "application/json",
      };
      const rest = developerFileExplorerRestUrl(BASE_URL);
      const rootsRes = await request.get(rest, { headers });
      expect(rootsRes.status(), `GET ${rest} must be 2xx`).toBeLessThan(300);
      const roots = unwrapFileExplorerRoots(await rootsRes.json());
      expect(
        roots.length,
        "fileExplorer.allowListedRoots must list at least one root on this H2 cell",
      ).toBeGreaterThan(0);
      const rootId = roots[0].id;

      for (const bad of ["../secret", "..", "/etc/passwd", "C:/Windows"]) {
        const preview = await request.get(contentUrl(rest, rootId, bad), { headers });
        expect(
          preview.status(),
          `content traversal ${bad} must be 400 (was ${preview.status()})`,
        ).toBe(400);
        const download = await request.get(downloadUrl(rest, rootId, bad), {
          headers: { ...adminBasicAuthHeaders(), Accept: "*/*" },
        });
        expect(
          download.status(),
          `download traversal ${bad} must be 400 (was ${download.status()})`,
        ).toBe(400);
      }

      const missing = await request.get(
        contentUrl(rest, rootId, "no-such-file-8121.txt"),
        { headers },
      );
      expect(missing.status(), "unknown preview path must be 404").toBe(404);

      const file = await findFileEntry(request, rest, headers, rootId);
      expect(
        file,
        `root ${rootId} must contain at least one file entry for the preview spec`,
      ).not.toBe(null);

      const preview = await request.get(contentUrl(rest, rootId, file.relativePath), {
        headers,
      });
      expect(preview.status(), "preview of a real file must be 200").toBe(200);
      const body = await preview.json();
      const doc = body.FileExplorerContent || body.fileExplorerContent || body;
      expect(doc.relativePath, "preview echoes the safe relative path").toBe(
        file.relativePath,
      );
      if (doc.binary === true) {
        expect(
          doc.content == null,
          "binary preview must omit text content",
        ).toBe(true);
      } else {
        expect(typeof doc.content, "text preview must carry content").toBe("string");
      }

      const download = await request.get(downloadUrl(rest, rootId, file.relativePath), {
        headers: { ...adminBasicAuthHeaders(), Accept: "*/*" },
      });
      expect(download.status(), "download of a real file must be 200").toBe(200);
      const bytes = await download.body();
      expect(bytes.length, "download must carry bytes").toBeGreaterThan(0);
    },
  );

  test(
    "Admin previews a file and downloads it (read-only, no crash)",
    { tag: ["@developer", "@file-explorer", "@preview"] },
    async ({ page, request }) => {
      test.setTimeout(120_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      const headers = {
        ...adminBasicAuthHeaders(),
        Accept: "application/json",
      };
      const rest = developerFileExplorerRestUrl(BASE_URL);
      const rootsRes = await request.get(rest, { headers });
      expect(rootsRes.status()).toBeLessThan(300);
      const roots = unwrapFileExplorerRoots(await rootsRes.json());
      expect(roots.length).toBeGreaterThan(0);
      const file = await findFileEntry(request, rest, headers, roots[0].id);
      expect(file, "preview spec needs one file entry under the first root").not.toBe(
        null,
      );

      await loginAsAdmin(page);
      await page.goto(developerFileExplorerUrl(BASE_URL), {
        waitUntil: "domcontentloaded",
      });
      await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator(`[data-testid="${TEST_IDS.tab}"]`)).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.locator(`[data-testid="${TEST_IDS.rootsTable}"]`)).toBeVisible({
        timeout: 15_000,
      });

      const openExact = page.locator(
        `[data-testid="${TEST_IDS.openRoot}"][data-fe-root="${roots[0].id}"]`,
      );
      await openExact.click();
      const browse = page.locator(`[data-testid="${TEST_IDS.browse}"]`);
      await expect(browse).toBeVisible({ timeout: 20_000 });

      // A preview target found one level down needs navigation first.
      const segments = file.relativePath.split("/").filter((s) => s.length > 0);
      for (let i = 0; i < segments.length - 1; i++) {
        const dirPath = segments.slice(0, i + 1).join("/");
        const dirBtn = page.locator(
          `[data-testid="${TEST_IDS.openDir}"][data-fe-path="${dirPath}"]`,
        );
        await expect(dirBtn, `directory ${dirPath} must be listed`).toBeVisible({
          timeout: 15_000,
        });
        await dirBtn.click();
        await expect(page.locator(`[data-testid="${TEST_IDS.childrenTable}"]`)).toBeVisible({
          timeout: 15_000,
        });
      }

      const openFile = page
        .locator(`[data-testid="${TEST_IDS.openFile}"][data-fe-path="${file.relativePath}"]`)
        .first();
      await expect(page.locator(`[data-testid="${TEST_IDS.childrenTable}"]`)).toBeVisible({
        timeout: 15_000,
      });
      if ((await openFile.count()) === 0) {
        const firstFile = page.locator(`[data-testid="${TEST_IDS.openFile}"]`).first();
        await expect(firstFile).toBeVisible({ timeout: 15_000 });
        await firstFile.click();
      } else {
        await openFile.click();
      }

      const preview = page.locator(`[data-testid="${TEST_IDS.preview}"]`);
      await expect(preview).toBeVisible({ timeout: 20_000 });
      const content = page.locator(`[data-testid="${TEST_IDS.previewContent}"]`);
      const binary = page.locator(`[data-testid="${TEST_IDS.previewBinary}"]`);
      const truncated = page.locator(`[data-testid="${TEST_IDS.previewTruncated}"]`);
      const empty = page.locator(`[data-testid="${TEST_IDS.previewEmpty}"]`);
      const previewError = page.locator(`[data-testid="${TEST_IDS.previewError}"]`);
      await expect(
        content.or(binary).or(truncated).or(empty).or(previewError).first(),
      ).toBeVisible({ timeout: 20_000 });
      expect(
        await previewError.count(),
        "preview must not error for a listed file",
      ).toBe(0);

      const downloadBtn = page.locator(`[data-testid="${TEST_IDS.download}"]`);
      await expect(downloadBtn).toBeVisible();
      const downloadEvent = page.waitForEvent("download", { timeout: 30_000 });
      await downloadBtn.click();
      const download = await downloadEvent;
      expect(
        (download.suggestedFilename() || "").length,
        "download must suggest a filename",
      ).toBeGreaterThan(0);

      await page.locator(`[data-testid="${TEST_IDS.previewClose}"]`).click();
      await expect(preview).toHaveCount(0, { timeout: 15_000 });

      expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
      expect(
        unexpectedConsoleErrors(consoleErrors),
        `console error: ${unexpectedConsoleErrors(consoleErrors).join(" | ")}`,
      ).toEqual([]);
    },
  );
});
