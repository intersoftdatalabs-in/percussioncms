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
 * Widget Builder SPA full field & metadata editing (#8542, parent #4530).
 *
 * Covers:
 * - editable Tooltip Message / Widget Tray Icon Path inputs persisted on save
 * - field authoring with distinct storage name vs display label
 * - inline editing of an existing field's label
 * - field reordering (move up)
 * - Deployed Status column badge in the definition list (GET /deployed):
 *   a freshly saved (never deployed) definition reports "Not deployed";
 *   after its row Deploy action installs the generated package the same
 *   badge flips to "Deployed" (#8791 — /deployed is the real on-disk
 *   package check, not a stub that answers true)
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/widget-builder-field-metadata.spec.js
 *
 * QA mode: perc-devctl qa-up -> qa-health -> TEST_CMS_URL + ADMIN_* ->
 * test:surface.
 *
 * Entry: spa.jsp?entry=widget-builder (Widget Builder is active by default:
 * isWidgetBuilderActive=true in server.properties).
 */

const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function widgetBuilderUrl() {
  const q = new URLSearchParams({
    entry: "widget-builder",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

test.describe("Widget Builder field & metadata editing (#8542)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(180_000);
    await loginAsAdmin(page);
  });

  test("edits tooltip/icon, distinct field label, inline edit, reorder, save, deployed badge @smoke @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => {
      consoleErrors.push(String(err && err.message ? err.message : err));
    });
    page.on("console", (msg) => {
      if (msg.type() === "error" && !/favicon/i.test(msg.text())) {
        consoleErrors.push(msg.text());
      }
    });

    const suffix = String(Date.now()).slice(-6);
    // Backend validation (PSWidgetBuilderGeneralValidator): label/prefix are
    // alphanumeric-only, author + publisherUrl are required, field storage
    // names must be valid table/column names (alphanumeric), and the tray
    // icon path must exist under the RxDir.
    const label = `QaWb${suffix}`;
    const iconPath =
      "rx_resources/widgets/PSWidget_SimpleText/images/widgetIconSimpleText.png";

    await page.goto(widgetBuilderUrl(), { waitUntil: "networkidle" });

    await expect(page.getByTestId("widget-builder-app")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("wb-definition-list")).toBeVisible({
      timeout: 30_000,
    });

    // New definition -> editor with metadata inputs.
    await page.getByTestId("wb-definition-list").getByRole("button", { name: "New" }).click();
    await expect(page.getByTestId("wb-definition-editor")).toBeVisible({
      timeout: 15_000,
    });

    await page.locator("#wb-label").fill(label);
    await page.locator("#wb-prefix").fill(`qawb${suffix}`);
    await page.locator("#wb-author").fill("QA Tester");
    await page.locator("#wb-url").fill("https://example.com");
    await page.getByTestId("wb-tooltip").fill("Drag onto a page");
    await page.getByTestId("wb-icon").fill(iconPath);

    // Deployable definitions need widget HTML: PSWidgetPackageSpec rejects
    // blank HTML, so a definition saved without it can never deploy and
    // GET /deployed answers false for it (#8791). Supply minimal HTML now
    // so the row Deploy action below installs a real package.
    await page.locator("#wb-html").fill(`<div>QA widget ${suffix}</div>`);

    // Field 1: distinct storage name vs display label.
    await page.getByTestId("wb-add-field-name").fill("herotitle");
    await page.getByTestId("wb-add-field-label").fill("Hero Title");
    await page.getByTestId("wb-add-field-btn").click();
    await expect(page.getByTestId("wb-field-name-0")).toHaveValue("herotitle");
    await expect(page.getByTestId("wb-field-label-0")).toHaveValue("Hero Title");

    // Field 2.
    await page.getByTestId("wb-add-field-name").fill("bodytext");
    await page.getByTestId("wb-add-field-label").fill("Body Text");
    await page.getByTestId("wb-add-field-btn").click();
    await expect(page.getByTestId("wb-field-name-1")).toHaveValue("bodytext");

    // Inline edit of field 1's display label.
    await page.getByTestId("wb-field-label-0").fill("Main Headline");
    await expect(page.getByTestId("wb-field-label-0")).toHaveValue("Main Headline");

    // Reorder: move field 2 above field 1.
    await page.getByTestId("wb-field-move-up-1").click();
    await expect(page.getByTestId("wb-field-name-0")).toHaveValue("bodytext");
    await expect(page.getByTestId("wb-field-name-1")).toHaveValue("herotitle");
    await expect(page.getByTestId("wb-field-label-1")).toHaveValue("Main Headline");

    // Persist.
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible({
      timeout: 30_000,
    });

    // Tooltip/icon survive the save round-trip (editor still shows server truth).
    await expect(page.getByTestId("wb-tooltip")).toHaveValue("Drag onto a page");
    await expect(page.getByTestId("wb-icon")).toHaveValue(iconPath);

    // Back to list: the new row carries a deployed-status badge
    // (GET /deployed/{id}; badge present in either state, column header TMX).
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.getByTestId("wb-definition-list")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Deployed Status")).toBeVisible();
    await expect(page.getByRole("cell", { name: label, exact: true })).toBeVisible({
      timeout: 15_000,
    });
    // Badge scoped to the new row. Fresh-cell contract (#8791): a
    // never-deployed definition reports "Not deployed" because no
    // generated .ppkg exists yet — /deployed is the real on-disk check,
    // not a stub. The suffix-unique prefix/label means no earlier run can
    // have left a package with this name.
    const row = page.getByRole("row", { name: new RegExp(label) });
    await expect(row.getByTestId("wb-not-deployed-badge")).toHaveText(
      "Not deployed",
      { timeout: 15_000 },
    );

    // Deploy via the row action (builds + installs the .ppkg from the HTML
    // supplied above), then the same badge must flip to the bare word
    // "Deployed" — not the post-deploy banner sentence from modern@Deployed.
    // Deploy builds and installs a package, so allow longer than a probe.
    await row.getByRole("button", { name: "Deploy", exact: true }).click();
    await expect(row.getByTestId("wb-deployed-badge")).toHaveText("Deployed", {
      timeout: 60_000,
    });

    // C5 live-proof capture at the passing assertion point (#8791).
    const proofDir = path.join(__dirname, "..", "test-results");
    fs.mkdirSync(proofDir, { recursive: true });
    await page.screenshot({
      path: path.join(proofDir, "live-proof-8791-widgetbuilder-deployed.png"),
    });

    expect(consoleErrors, `JS console errors: ${consoleErrors.join(" | ")}`).toEqual([]);

    // Best-effort cleanup so repeated runs against a persistent cell do not
    // accumulate QaWb* definitions. Failure here must not mask the asserts.
    try {
      await row.getByRole("button", { name: "Delete" }).click({ timeout: 5_000 });
      await page.getByTestId("widget-builder-confirm-ok").click({ timeout: 5_000 });
      await expect(page.getByRole("cell", { name: label, exact: true })).toHaveCount(0, {
        timeout: 10_000,
      });
    } catch (err) {
      console.log(`cleanup delete skipped: ${err && err.message ? err.message : err}`);
    }
  });
});
