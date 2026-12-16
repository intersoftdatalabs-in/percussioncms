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
 * Playwright: #8363 — Explorer Active Assembly preview must resolve
 * {@code GET /services/assembly/preview-location} for a renderable page,
 * and the AA slot canvas must be wired ({@code /services/assembly/slot-relationships}).
 *
 * <p>Before the fix the CXF server had no {@code restAssemblyResource} /
 * {@code restSlotRelationshipResource} ref, so both endpoints answered
 * {@code HTTP 404 Not Found} and the AA host showed
 * {@code Could not load the assembled preview.}</p>
 *
 * <p>Real H2 seed rows only (content id 551, Corporate Investments Home). The
 * editor checkout {@code 403} is pre-existing and caught by the host
 * ("Preview still works when checkout is unavailable"), so it is filtered from
 * the console-clean assertion.</p>
 *
 * Tags: @explorer-assembly-preview-live @explorer @smoke
 *
 * npm run test:surface -- --path tests/explorer-assembly-preview-live.spec.js
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const TAGS = ["@explorer-assembly-preview-live", "@explorer", "@smoke"];
const SEED_PAGE_CONTENT_ID = "551";

function isKnownConsoleNoise(text, locationUrl) {
  const url = locationUrl || "";
  // Pre-existing best-effort checkout failure (host catches it).
  if (/\/rest\/editor\/items\/\d+\/checkout/.test(url)) {
    return true;
  }
  // Subresources of the assembled FastForward preview document (unexpanded
  // $rxs_navbase placeholders, assemblyurl links, legacy css). They are
  // content-assembly issues inside the preview, not the REST wiring under
  // test; the Explorer/AA API surface (/services/assembly) is never filtered.
  if (/\/(assembler|assemblyurl|rx_resources)(\/|\?|$)/.test(url)) {
    return true;
  }
  return false;
}

test.describe("Explorer assembly preview wiring (#8363)", () => {
  test(
    `UI: Active Assembly resolves preview-location and slot canvas for page ${SEED_PAGE_CONTENT_ID}`,
    { tag: TAGS },
    async ({ page }) => {
      const consoleErrors = [];
      const previewLocationStatuses = [];
      const slotCanvasStatuses = [];
      page.on("console", (msg) => {
        if (msg.type() !== "error") {
          return;
        }
        const locationUrl = msg.location()?.url || "";
        if (!isKnownConsoleNoise(msg.text(), locationUrl)) {
          consoleErrors.push(`${msg.text()} @ ${locationUrl}`);
        }
      });
      page.on("response", (response) => {
        const url = response.url();
        if (/\/services\/assembly\/preview-location/.test(url)) {
          previewLocationStatuses.push(response.status());
        }
        if (/\/services\/assembly\/slot-relationships\/canvas/.test(url)) {
          slotCanvasStatuses.push(response.status());
        }
      });

      await loginAsAdmin(page);
      await page.goto(
        `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=assembly&contentId=${SEED_PAGE_CONTENT_ID}`,
        { waitUntil: "domcontentloaded" },
      );

      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 60_000,
      });
      const previewFrame = page.locator('[data-testid="assembly-preview-frame"]');
      await expect(previewFrame).toBeVisible({ timeout: 60_000 });
      await expect(page.locator('[data-testid="assembly-error"]')).toHaveCount(0);

      const frameSrc = await previewFrame.getAttribute("src");
      expect(frameSrc).toMatch(/^\/Rhythmyx\/assembler\/render/);
      expect(frameSrc.toLowerCase()).not.toContain("/rhythmyx/rhythmyx/");

      await expect.poll(() => previewLocationStatuses.length).toBeGreaterThan(0);
      expect(previewLocationStatuses.every((status) => status === 200)).toBe(true);
      await expect.poll(() => slotCanvasStatuses.length).toBeGreaterThan(0);
      expect(slotCanvasStatuses.every((status) => status === 200)).toBe(true);
      expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
    },
  );
});
