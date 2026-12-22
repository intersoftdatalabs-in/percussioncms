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
 * PublishingShell Design infrastructure (#8900, parent #4530).
 *
 * Expands the former presence-only smoke (which accepted either the design
 * container or the legacy `.perc-coming-soon` placeholder) into real tab
 * interaction, editor cancel, shell navigation, and reload assertions
 * against the current SPA (`publish-nav-*`, design `role="tab"` tabs).
 *
 * Surface filter (H2 QA / agent path):
 *   cd modules/perc-qa-automation/frontend
 *   npm run test:surface -- --path tests/publishing/designInfrastructure.spec.js
 *
 * QA mode: perc-devctl qa-up → qa-health → TEST_CMS_URL → test:surface.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("../helpers/auth");

function trackJsErrors(page) {
  const jsErrors = [];
  page.on("pageerror", (err) => jsErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    // Known-benign publish-surface noise (peer specs filter the same set):
    // expected 4xx validation/permission responses and React DevTools hint.
    if (
      text.includes("status of 400") ||
      text.includes("status of 403") ||
      text.includes("status of 409") ||
      text.includes("Download the React DevTools")
    ) {
      return;
    }
    jsErrors.push(text);
  });
  return jsErrors;
}

async function openDesign(page) {
  await page.goto(
    `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=publish&section=design&_=${Date.now()}`,
  );
  await expect(page.getByTestId("publishing-shell")).toBeVisible({
    timeout: 30000,
  });
  await expect(page.getByTestId("publish-section-design")).toBeVisible();
  await expect(page.getByTestId("publish-nav-design")).toHaveAttribute(
    "aria-current",
    "page",
  );
  // The legacy coming-soon placeholder must never satisfy this surface.
  await expect(page.locator(".perc-coming-soon")).toHaveCount(0);
  await expect(page.locator(".perc-publishing-design-container")).toHaveCount(
    0,
  );
}

async function selectTab(page, name) {
  const tab = page.getByRole("tab", { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
  return tab;
}

test.describe("PublishingShell Design infrastructure (#8900)", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test("design tabs switch panels and edition editor cancel discards without saving", async ({
    page,
  }) => {
    const jsErrors = trackJsErrors(page);
    await openDesign(page);

    // Default sub-tab is Sites: its panel renders and is the selected tab.
    await selectTab(page, "Sites");
    await expect(page.getByTestId("site-design-panel")).toBeVisible({
      timeout: 20000,
    });

    // Editions tab: list chrome appears, then Add edition opens the editor.
    await selectTab(page, "Editions");
    await expect(page.getByTestId("site-design-panel")).toBeHidden();
    await expect(page.getByTestId("design-add-edition")).toBeVisible();
    await page.getByTestId("design-add-edition").click();
    await expect(page.getByTestId("edition-editor")).toBeVisible({
      timeout: 20000,
    });

    // Fill a unique name, then Back: the editor closes and nothing was saved.
    const stamp = Date.now();
    const cancelledName = `InfraCancel-${stamp}`;
    await page.locator("#ed-name").fill(cancelledName);
    await page
      .getByTestId("edition-editor")
      .getByRole("button", { name: /^Back$/i })
      .click();
    await expect(page.getByTestId("edition-editor")).toBeHidden({
      timeout: 20000,
    });
    await expect(page.getByTestId("design-add-edition")).toBeVisible();
    await expect(
      page.getByRole("button", { name: cancelledName, exact: true }),
    ).toHaveCount(0);

    // Remaining tabs each mount their own panel (not a shared placeholder).
    await selectTab(page, "Content lists");
    await expect(page.getByTestId("design-add-content-list")).toBeVisible({
      timeout: 20000,
    });

    await selectTab(page, "Contexts / schemes");
    await expect(page.getByTestId("contexts-panel")).toBeVisible({
      timeout: 20000,
    });
    await expect(page.getByTestId("design-add-context")).toBeVisible();

    await selectTab(page, "Delivery types");
    await expect(page.getByTestId("delivery-types-panel")).toBeVisible({
      timeout: 20000,
    });
    await expect(page.getByTestId("design-add-delivery-type")).toBeVisible();

    expect(jsErrors, `console/page errors: ${jsErrors.join("\n")}`).toEqual([]);
  });

  test("shell navigation leaves and returns to Design, and reload restores the section", async ({
    page,
  }) => {
    const jsErrors = trackJsErrors(page);
    await openDesign(page);

    // Switch the inner tab away from the default, then leave via shell nav.
    await selectTab(page, "Editions");
    await expect(page.getByTestId("design-add-edition")).toBeVisible();
    await page.getByTestId("publish-nav-sites").click();
    await expect(page.getByTestId("publish-section-sites")).toBeVisible({
      timeout: 20000,
    });
    await expect(page.getByTestId("publish-section-design")).toHaveCount(0);

    // Return via shell nav: Design remounts on its default Sites sub-tab.
    await page.getByTestId("publish-nav-design").click();
    await expect(page.getByTestId("publish-section-design")).toBeVisible({
      timeout: 20000,
    });
    await expect(
      page.getByRole("tab", { name: "Sites", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("site-design-panel")).toBeVisible();

    // Reload stability: the section=design deep link survives reload and
    // the inner tab resets to Sites (in-memory nav state, by design).
    await selectTab(page, "Content lists");
    await expect(page.getByTestId("design-add-content-list")).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("publish-section-design")).toBeVisible({
      timeout: 30000,
    });
    await expect(page.locator(".perc-coming-soon")).toHaveCount(0);
    await expect(
      page.getByRole("tab", { name: "Sites", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("site-design-panel")).toBeVisible();

    expect(jsErrors, `console/page errors: ${jsErrors.join("\n")}`).toEqual([]);
  });
});
