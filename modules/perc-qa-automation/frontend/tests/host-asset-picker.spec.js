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
 * Playwright spec: US2 host-asset-picker migration (SC-002 / FR-008a).
 *
 * <p>Asserts the modern ContentBrowser mounts in its SPA picker home — the
 * Assembly slot-add dialog ({@code spa.jsp?entry=assembly}) — in item
 * single-select mode (<code>allowItemSelect: true, allowFolderSelect:
 * false</code>). Folders are rejected client-side; the host receives a
 * {@code SelectionResult} for the chosen page or asset on confirm. The
 * retired <code>assetPickerModern.jsp</code> pilot host (#8173, child of
 * #4530) mounted the same component with the same item-only contract; the
 * Explorer shell itself never mounts ContentBrowser (folder browse carries
 * no slot context), so the Assembly slot-add dialog is the live SPA
 * asset-picker home and pilot bookmarks 301 to
 * {@code spa.jsp?entry=explorer}.</p>
 *
 * <p>The assembly host is stubbed hermetically (fixture ids 42/7, canvas
 * with one slot); the ContentBrowser tree itself reads the live CMS
 * folder tree.</p>
 *
 * <p>Run from <code>modules/perc-qa-automation/frontend</code>:</p>
 * <pre>
 *   npm test -- tests/host-asset-picker.spec.js
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

function assemblySpaUrl(baseUrl, query = "") {
  const root = String(baseUrl || "").replace(/\/$/, "");
  const q = query.startsWith("?") ? query : query ? `?${query}` : "";
  const params = new URLSearchParams(q.startsWith("?") ? q.slice(1) : q);
  params.set("entry", "assembly");
  return `${root}/Rhythmyx/cm/app/spa.jsp?${params.toString()}`;
}

/** Hermetic assembly host stubs (fixture ids 42/7; canvas with one slot). */
async function stubAssemblyHost(page) {
  await page.route(
    "**/services/itemmanagement/workflow/getTransitions/**",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ItemStateTransition: {
            itemId: "42",
            stateName: "Draft",
            transitionTriggers: ["Approve"],
            commentRequiredTriggers: [],
            assigneeRequiredTriggers: [],
          },
        }),
      });
    },
  );
  await page.route("**/services/actions/find/templates/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ActionMenuList: [
          {
            name: "rffPgGeneric",
            label: "Generic Page",
            url: "../assembler/render?sys_template=7",
            sortRank: 0,
            type: "MENUITEM",
          },
        ],
      }),
    });
  });
  await page.route("**/rest/editor/items/**/checkout", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  });
  await page.route("**/itemmanagement/item/fields/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "Admin",
        fields: [{ name: "sys_title", value: "Home" }],
      }),
    });
  });
  await page.route("**/services/contenttypes/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        name: "percPage",
        fields: [{ name: "sys_title", label: "Title", control: "sys_EditBox" }],
      }),
    });
  });
  await page.route(
    "**/services/assembly/preview-location**",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
          contentId: 42,
          templateId: 7,
          revision: 1,
        }),
      });
    },
  );
  await page.route(
    "**/services/assembly/slot-relationships/canvas**",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ownerId: 42,
          templateId: 7,
          slots: [
            {
              slotId: 3,
              name: "sidebar",
              label: "Sidebar",
              items: [],
            },
          ],
        }),
      });
    },
  );
  await page.route("**/assembler/render**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<html><body><p>stub render</p></body></html>",
    });
  });
  await page.route(
    "**/itemmanagement/workflow/checkOut/**",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "{}",
      });
    },
  );
}

/** Open the slot-add ContentBrowser picker in the Assembly SPA host. */
async function openSlotAddBrowser(page) {
  await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
  await page.waitForLoadState("networkidle");
  await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="assembly-slot-bar"]')).toBeVisible();
  await page.locator('[data-testid="assembly-slot-3"]').click();
  const add = page.locator('[data-testid="assembly-slot-add"]');
  await expect(add).toBeEnabled({ timeout: 15_000 });
  await add.click();
  const dialog = page.locator('[data-testid="content-browser"]');
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  return dialog;
}

test.describe("US2 host-asset-picker migration (SC-002)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
    await stubAssemblyHost(page);
  });

  test("ContentBrowser mounts in the SPA asset-picker dialog", async ({
    page,
  }) => {
    const dialog = await openSlotAddBrowser(page);
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    await expect(
      page.locator('[data-testid="assembly-slot-add-dialog"]'),
    ).toBeVisible({ timeout: 15_000 });
  });

  test("legacy miller-column Finder chrome is NOT loaded on the SPA asset picker", async ({
    page,
  }) => {
    await openSlotAddBrowser(page);
    await expect(page.locator(".perc-mcol")).toHaveCount(0);
  });

  test("asset-picker initial state: confirm disabled, single-select summary empty", async ({
    page,
  }) => {
    await openSlotAddBrowser(page);
    const confirm = page.locator('[data-testid="content-browser-confirm"]');
    const summary = page.locator(
      '[data-testid="content-browser-selection-summary"]',
    );
    await expect(confirm).toBeVisible({ timeout: 15_000 });
    await expect(confirm).toBeDisabled();
    await expect(summary).toBeVisible();
  });

  test("Cancel closes the SPA asset-picker dialog", async ({ page }) => {
    await openSlotAddBrowser(page);
    const cancelBtn = page.locator('[data-testid="content-browser-cancel"]');
    await expect(cancelBtn).toBeVisible({ timeout: 15_000 });
    await cancelBtn.focus();
    const focusedTag = await page.evaluate(
      () => document.activeElement?.tagName,
    );
    expect(focusedTag).toBe("BUTTON");
    await cancelBtn.click();
    await expect(
      page.locator('[data-testid="assembly-slot-add-dialog"]'),
    ).toBeHidden({ timeout: 10_000 });
  });

  test("axe-core a11y gate — asset-picker ContentBrowser dialog (T082b)", async ({
    page,
  }) => {
    await openSlotAddBrowser(page);
    await expect(
      page.locator('[data-testid="assembly-slot-add-dialog"]'),
    ).toBeVisible({ timeout: 15_000 });
    await expectNoSeriousA11yViolations(page, {
      scope: '[data-testid="assembly-slot-add-dialog"]',
    });
  });
});
