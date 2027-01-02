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
 * Explorer detail-list server-backed view preferences (#9920 / parent #4530).
 *
 * <p>Proves the full live loop on the H2 QA cell: column visibility, column
 * widths, and row density persist to the real {@code PreferenceResource}
 * ({@code /Rhythmyx/services/preferences}) and restore in a brand-new browser
 * context (empty localStorage), then "Reset to default" clears both the
 * server keys (real DELETE) and the local cache.</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-detail-preferences.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { explorerSpaUrl } = require("./helpers/explorer-menu-bar");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

const PREF = {
  hidden: "perc.explorer.detailColumns.hidden.v1",
  density: "perc.explorer.detailDensity.v1",
  widths: "perc.explorer.detailColumnWidths.v1",
};
const PREF_NAMES = [PREF.hidden, PREF.density, PREF.widths];

const LISTING = {
  PagedItemList: {
    childrenInPage: [
      {
        id: "c-3",
        name: "Cherry",
        path: "/Sites/Demo/Cherry",
        type: "percPage",
        category: "page",
        accessLevel: "WRITE",
        leaf: true,
      },
      {
        id: "a-1",
        name: "apple",
        path: "/Sites/Demo/apple",
        type: "percPage",
        category: "page",
        accessLevel: "WRITE",
        leaf: true,
      },
      {
        id: "b-2",
        name: "Banana",
        path: "/Sites/Demo/Banana",
        type: "percPage",
        category: "page",
        accessLevel: "WRITE",
        leaf: true,
      },
    ],
    childrenCount: 3,
    startIndex: 0,
  },
};

async function installRoutes(page) {
  await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(LISTING),
    });
  });
  // Synthetic row ids must not hit real identity/checkout lookups (they log
  // server.log ERROR rows for non-GUID ids). Benign empty responses.
  await page.route("**/rest/explorer/identity/batch", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  });
  await page.route("**/rest/editor/items/**/checkout-owner**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        EditorItemLockInfo: {
          itemName: "",
          checkOutUser: "",
          currentUser: "Admin",
          assignmentType: "Reader",
        },
      }),
    });
  });
  await page.route(
    "**/itemmanagement/workflow/getTransitions/**",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ItemStateTransition: {
            transitionTriggers: [],
            commentRequiredTriggers: [],
          },
        }),
      });
    },
  );
}

function attachConsoleGuards(page) {
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  return { pageErrors, consoleErrors };
}

function assertConsoleClean(pageErrors, consoleErrors) {
  expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
  expect(
    consoleErrors.filter((text) => !/favicon/i.test(text)),
    `console error: ${consoleErrors.join(" | ")}`,
  ).toEqual([]);
}

async function openListing(page) {
  await page.goto(explorerSpaUrl(BASE_URL));
  await page.waitForLoadState("networkidle");
  await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="detail-row-c-3"]')).toBeVisible({
    timeout: 20_000,
  });
}

/**
 * Read a stored preference for the signed-in user through the live
 * PreferenceResource and JSON-decode its stored value (null when unset).
 */
async function serverPreference(page, name) {
  return page.evaluate(async (prefName) => {
    const response = await fetch(
      `/Rhythmyx/services/preferences/${encodeURIComponent(prefName)}`,
      {
        headers: { Accept: "application/json" },
        credentials: "same-origin",
      },
    );
    if (!response.ok) {
      return { status: response.status, value: null };
    }
    const data = await response.json();
    const pref = data?.UserPreference ?? data?.userPreference ?? data;
    const raw = typeof pref?.value === "string" ? pref.value : "";
    if (raw.trim() === "") {
      return { status: response.status, value: null };
    }
    try {
      return { status: response.status, value: JSON.parse(raw) };
    } catch {
      return { status: response.status, value: raw };
    }
  }, name);
}

async function readAllServerPreferences(page) {
  return page.evaluate(async (names) => {
    const out = {};
    for (const name of names) {
      const response = await fetch(
        `/Rhythmyx/services/preferences/${encodeURIComponent(name)}`,
        {
          headers: { Accept: "application/json" },
          credentials: "same-origin",
        },
      );
      if (!response.ok) {
        out[name] = { status: response.status, value: null };
        continue;
      }
      const data = await response.json();
      const pref = data?.UserPreference ?? data?.userPreference ?? data;
      const raw = typeof pref?.value === "string" ? pref.value : "";
      let value = null;
      if (raw.trim() !== "") {
        try {
          value = JSON.parse(raw);
        } catch {
          value = raw;
        }
      }
      out[name] = { status: response.status, value };
    }
    return out;
  }, PREF_NAMES);
}

async function clearLocalPreferences(page) {
  await page.evaluate((names) => {
    for (const name of names) {
      window.localStorage.removeItem(name);
    }
  }, PREF_NAMES);
}

/** Clean both server and local view preferences so a test starts at defaults. */
async function resetToCleanDefaults(page) {
  const existing = await readAllServerPreferences(page);
  const hasServerValues = PREF_NAMES.some(
    (name) => existing[name]?.value != null,
  );
  if (hasServerValues) {
    await page.locator('[data-testid="detail-reset-view-defaults"]').click();
    await expect
      .poll(
        async () => {
          const all = await readAllServerPreferences(page);
          return PREF_NAMES.every((name) => all[name]?.value == null);
        },
        { timeout: 20_000 },
      )
      .toBe(true);
  }
  await clearLocalPreferences(page);
}

test.describe("Explorer detail-list server-backed view preferences (#9920)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(180_000);
    await loginAsAdmin(page);
  });

  test(
    "visibility, widths, and density persist to preferences and restore in a fresh browser session, then reset clears both",
    {
      tag: ["@explorer", "@explorer-detail-preferences"],
    },
    async ({ page, browser }) => {
      const mainGuards = attachConsoleGuards(page);
      await installRoutes(page);
      await openListing(page);
      await resetToCleanDefaults(page);
      // Reload after clearing local cache so the UI starts at defaults.
      await openListing(page);

      // Change all three per-user view preferences through the UI.
      await page.locator('[data-testid="detail-columns-toggle"]').click();
      await page.locator('[data-testid="detail-column-toggle-type"]').click();
      await expect(
        page.locator('[data-testid="detail-col-header-type"]'),
      ).toHaveCount(0);
      await page.locator('[data-testid="detail-density-compact"]').click();
      await expect(
        page.locator('[data-testid="detail-density-compact"]'),
      ).toHaveAttribute("aria-pressed", "true");
      const resizeHandle = page.locator('[data-testid="detail-col-resize-name"]');
      await resizeHandle.focus();
      await page.keyboard.press("ArrowRight");
      await expect(
        page.locator('[data-testid="detail-col-header-name"]'),
      ).toHaveAttribute("data-column-width", "176");

      // Debounced writes reach the real PreferenceResource.
      await expect
        .poll(async () => (await serverPreference(page, PREF.hidden)).value, {
          timeout: 20_000,
        })
        .toEqual(["type"]);
      await expect
        .poll(async () => (await serverPreference(page, PREF.density)).value, {
          timeout: 20_000,
        })
        .toBe("compact");
      await expect
        .poll(async () => (await serverPreference(page, PREF.widths)).value, {
          timeout: 20_000,
        })
        .toEqual({ name: 176 });

      // Fresh browser context: empty localStorage + new session cookies.
      const freshContext = await browser.newContext();
      const freshPage = await freshContext.newPage();
      const freshGuards = attachConsoleGuards(freshPage);
      try {
        await installRoutes(freshPage);
        await loginAsAdmin(freshPage);
        // Brand-new browser context: the local cache starts empty.
        expect(
          await freshPage.evaluate(
            (name) => window.localStorage.getItem(name),
            PREF.hidden,
          ),
        ).toBeNull();
        await openListing(freshPage);

        // Server hydration restores the hidden column, compact density, width.
        await expect(
          freshPage.locator('[data-testid="detail-col-header-type"]'),
        ).toHaveCount(0, { timeout: 20_000 });
        await expect(
          freshPage.locator('[data-testid="detail-density-compact"]'),
        ).toHaveAttribute("aria-pressed", "true", { timeout: 20_000 });
        await expect(
          freshPage.locator('[data-testid="detail-col-header-name"]'),
        ).toHaveAttribute("data-column-width", "176", { timeout: 20_000 });
        // Hydration mirrored the server values into the fresh local cache.
        await expect
          .poll(
            async () =>
              freshPage.evaluate(
                (name) => window.localStorage.getItem(name),
                PREF.hidden,
              ),
            { timeout: 20_000 },
          )
          .toBe('["type"]');

        await freshPage.screenshot({
          path: path.join(
            "test-results",
            "live-proof-9920-explorer-view-preferences.png",
          ),
          fullPage: true,
        });
        await expectNoSeriousA11yViolations(freshPage, {
          scope: '[data-testid="content-explorer-shell"]',
        });

        // Reset to default clears both the server keys and the local cache.
        await freshPage
          .locator('[data-testid="detail-reset-view-defaults"]')
          .click();
        await expect(
          freshPage.locator('[data-testid="detail-col-header-type"]'),
        ).toBeVisible({ timeout: 20_000 });
        await expect(
          freshPage.locator('[data-testid="detail-density-comfortable"]'),
        ).toHaveAttribute("aria-pressed", "true");
        await expect(
          freshPage.locator('[data-testid="detail-col-header-name"]'),
        ).not.toHaveAttribute("data-column-width");
        await expect
          .poll(
            async () =>
              Object.values(await readAllServerPreferences(freshPage)).every(
                (entry) => entry.value == null,
              ),
            { timeout: 20_000 },
          )
          .toBe(true);
        await expect
          .poll(
            async () =>
              freshPage.evaluate((names) =>
                names.every(
                  (name) => window.localStorage.getItem(name) === null,
                ),
              PREF_NAMES),
            { timeout: 20_000 },
          )
          .toBe(true);

        assertConsoleClean(freshGuards.pageErrors, freshGuards.consoleErrors);
      } finally {
        await freshContext.close();
      }

      assertConsoleClean(mainGuards.pageErrors, mainGuards.consoleErrors);
    },
  );
});
