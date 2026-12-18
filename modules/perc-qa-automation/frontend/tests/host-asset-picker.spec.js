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
 * <p>#8290: the slot-add dialog is also the SPA home for in-picker search
 * (the retired {@code assetPickerModern.jsp} was the only bridge host
 * mounting {@code enableSearch: true}). The two search regression tests
 * below are ported from that pilot onto this live surface: search
 * submit with the no-400 gate ({@code @content-browser-search}) and
 * search Open of an Image/page hit enabling Confirm
 * ({@code @issue-3714}). A third leg stubs the extended-results endpoint
 * with CMS Folder/FSFolder/Site/rffNav* hits and asserts Open on each
 * leaves Confirm disabled in this item-only picker (#8290 Erlang
 * follow-up).</p>
 *
 * <p>#8472: every search submit pairs its click with the endpoint response
 * and the loading-disappeared transition (no stale prior-results race),
 * and the live-proof captures go through the shared {@code proof-shot}
 * helper under unique {@code issue-8472-*} names.</p>
 *
 * <p>Run from <code>modules/perc-qa-automation/frontend</code>:</p>
 * <pre>
 *   npm test -- tests/host-asset-picker.spec.js
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const { proofScreenshot } = require("./helpers/proof-shot");

/** Free-text search execute endpoint (SearchPanel default transport). */
const SEARCH_EXTENDED_RESPONSE =
  /\/services\/searchmanagement\/search\/get\/extendedresults/;
/** Saved-search execute endpoint (SearchPanel saved-search Run). */
const SEARCH_SAVED_EXECUTE_RESPONSE = /\/services\/searches\/[^/]+\/execute/;

/**
 * Click a search control and wait for its POST response plus the
 * loading -> settled DOM transition. Pairing the click with
 * `page.waitForResponse` removes the stale-DOM race where a previous
 * search's results/empty/error panel is still mounted when Playwright
 * evaluates visibility (#8472).
 */
async function clickAndAwaitSearchSettle(
  page,
  clickAction,
  responseMatcher,
  settledLocator,
) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        responseMatcher.test(res.url()) && res.request().method() === "POST",
      { timeout: 20_000 },
    ),
    clickAction(),
  ]);
  await expect(
    page.locator('[data-testid="search-panel-loading"]'),
  ).toHaveCount(0, { timeout: 20_000 });
  await expect(settledLocator).toBeVisible({ timeout: 20_000 });
  return response;
}

/** Results / empty / error — whichever terminal search panel state renders. */
function settledSearchLocator(page) {
  return page
    .locator(
      '[data-testid="search-panel-results"], [data-testid="search-panel-empty"], [data-testid="search-panel-error"]',
    )
    .first();
}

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

  /**
   * #8290 (ported from the retired asset-picker pilot, #2793 / #3438):
   * the slot-add picker mounts the shared SearchPanel; free-text and
   * saved-search execute must not 400 on /Sites vs //Sites or a bare
   * folderPath (SearchExecuteRequest envelope).
   */
  test("slot-add picker SearchPanel mounts and search is not 400 @content-browser-search @host-asset-picker", async ({
    page,
  }) => {
    const searchHits = [];
    page.on("response", (res) => {
      const url = res.url();
      if (
        url.includes("/searchmanagement/") ||
        /\/services\/searches\/[^/]+\/execute/.test(url)
      ) {
        searchHits.push({ url, status: res.status() });
      }
    });

    const dialog = await openSlotAddBrowser(page);
    await expect(dialog).toHaveAttribute("data-enable-search", "true");

    const searchHost = page.locator(
      '[data-testid="content-browser-search-panel"]',
    );
    await expect(searchHost).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-testid="search-panel-input"]')).toBeVisible();
    await expect(page.locator('[data-testid="search-panel-submit"]')).toBeVisible();
    await expect(
      page
        .locator(
          '[data-testid="search-panel-saved-picker"], [data-testid="search-panel-saved-empty"], [data-testid="search-panel-saved-error"]',
        )
        .first(),
    ).toBeVisible({ timeout: 20_000 });

    await page.locator('[data-testid="search-panel-input"]').fill("a");
    await clickAndAwaitSearchSettle(
      page,
      () => page.locator('[data-testid="search-panel-submit"]').click(),
      SEARCH_EXTENDED_RESPONSE,
      settledSearchLocator(page),
    );

    const bad = searchHits.filter((h) => h.status === 400);
    expect(bad, `search 400s: ${JSON.stringify(bad)}`).toEqual([]);

    const err = page.locator('[data-testid="search-panel-error"]');
    if (await err.isVisible()) {
      const text = (await err.textContent()) || "";
      expect(text).not.toMatch(/must start with/i);
      expect(text).not.toMatch(/JAXBException|SearchExecuteRequest/i);
    }

    const savedSelect = page.locator('[data-testid="search-panel-saved-select"]');
    if (await savedSelect.isVisible()) {
      const values = await savedSelect.locator("option").evaluateAll((opts) =>
        opts.map((o) => o.value).filter((v) => v && v.trim().length > 0),
      );
      if (values.length > 0) {
        await savedSelect.selectOption(values[0]);
        const run = page.locator('[data-testid="search-panel-saved-run"]');
        if (await run.isEnabled()) {
          await clickAndAwaitSearchSettle(
            page,
            () => run.click(),
            SEARCH_SAVED_EXECUTE_RESPONSE,
            settledSearchLocator(page),
          );
          const badSaved = searchHits.filter((h) => h.status === 400);
          expect(
            badSaved,
            `saved-search 400s: ${JSON.stringify(badSaved)}`,
          ).toEqual([]);
        }
      }
    }

    await expectNoSeriousA11yViolations(page, {
      scope: '[data-testid="content-browser-search-panel"]',
    });
  });

  /**
   * #8290 (ported from the retired asset-picker pilot, #3714): CMS
   * search returns content-type names (Image, percPage) while the old
   * pilot host filtered allowedTypes [page, asset]. Open must select
   * the hit so Confirm enables; confirming closes the slot-add dialog
   * (the SPA host's SelectionResult surface, replacing the pilot's
   * perc-content-browser-result block).
   */
  test("slot-add picker search Open of a CMS type (Image/page) enables Confirm @content-browser-search @host-asset-picker @issue-3714", async ({
    page,
  }) => {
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

    const dialog = await openSlotAddBrowser(page);
    await expect(dialog).toHaveAttribute("data-enable-search", "true");

    const input = page.locator('[data-testid="search-panel-input"]');
    const submit = page.locator('[data-testid="search-panel-submit"]');
    await expect(input).toBeVisible({ timeout: 10_000 });

    const queries = ["jpg", "Image", "Home"];
    let hasResults = false;
    const settled = settledSearchLocator(page);
    for (const q of queries) {
      await input.fill(q);
      await clickAndAwaitSearchSettle(
        page,
        () => submit.click(),
        SEARCH_EXTENDED_RESPONSE,
        settled,
      );
      if (await page.locator('[data-testid="search-panel-results"]').isVisible()) {
        hasResults = true;
        break;
      }
    }
    expect(
      hasResults,
      "QA H2 cell must return at least one search hit (jpg/Image/Home)",
    ).toBe(true);

    const rows = page.locator('[data-testid="search-panel-result-row"]');
    await expect(rows.first()).toBeVisible();
    const rowCount = await rows.count();
    const folderish = (type) =>
      type === "folder" ||
      type === "fsfolder" ||
      type === "site" ||
      type.includes("navon") ||
      type.includes("navtree");
    const isAssetish = (type) =>
      type.includes("image") ||
      type === "file" ||
      type === "asset" ||
      type === "rfffile" ||
      type === "percasset";
    const isPageish = (type) =>
      type === "page" ||
      type === "percpage" ||
      (type.startsWith("rff") && !isAssetish(type));
    let chosen = -1;
    for (let i = 0; i < rowCount; i++) {
      const type = (
        (await rows.nth(i).getAttribute("data-item-type")) || ""
      ).toLowerCase();
      if (folderish(type)) {
        continue;
      }
      if (isAssetish(type) || isPageish(type)) {
        chosen = i;
        break;
      }
      if (chosen < 0) {
        chosen = i;
      }
    }
    expect(chosen, "search results must include a non-folder page or asset").toBeGreaterThanOrEqual(
      0,
    );
    await rows
      .nth(chosen)
      .locator("button[data-testid^='search-panel-open-']")
      .click();

    await expect(
      page.locator('[data-testid="content-browser-error"]'),
    ).toHaveCount(0);
    const confirm = page.locator('[data-testid="content-browser-confirm"]');
    await expect(confirm).toBeEnabled({ timeout: 10_000 });
    const summary = page.locator(
      '[data-testid="content-browser-selection-summary"]',
    );
    await expect(summary).not.toHaveText(/No items selected/i);
    // Console-clean boundary for the search/Open flow itself. Errors
    // after Confirm are excluded: the hermetic fixture host (slot 3)
    // legitimately 404s its post-confirm template lookup, which is
    // stub noise unrelated to search.
    const searchConsoleErrors = [...consoleErrors];
    await confirm.click();
    await expect(
      page.locator('[data-testid="assembly-slot-add-dialog"]'),
    ).toBeHidden({ timeout: 10_000 });

    expect(
      searchConsoleErrors,
      `search console errors: ${searchConsoleErrors.join(" | ")}`,
    ).toEqual([]);
    expect(pageErrors, `browser errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  /**
   * #8290 (Erlang follow-up): CMS search hits carry Folder / FSFolder /
   * Site / rffNavon / rffNavTree type names. The slot-add hosts pass no
   * allowedTypes, so the ContentBrowser folder guard alone must reject
   * these on Open (allowFolderSelect=false) and leave Confirm disabled —
   * matching the product-docs item-only contract. The extended-results
   * endpoint is stubbed hermetically (same pattern as the assembly host
   * stubs above) so the folder/nav hit set is deterministic instead of
   * depending on seeded H2 content; a trailing page hit is the positive
   * control proving the Open wiring itself works.
   */
  test("slot-add picker search Open rejects Folder/FSFolder/Site/rffNav hits @content-browser-search @host-asset-picker @issue-3714", async ({
    page,
  }) => {
    const folderTypes = [
      "Folder",
      "FSFolder",
      "Site",
      "rffNavon",
      "rffNavTree",
    ];
    const childrenInPage = folderTypes.map((type, i) => ({
      id: `cmfolder-${i}`,
      title: `Nav ${type}`,
      name: `Nav ${type}`,
      folderPath: "/Sites",
      type,
    }));
    // Numeric fixture id (42) so the inline preview resolution stays on
    // the stubbed assembly routes above instead of logging a server-side
    // guid-parse ERROR for a synthetic id.
    childrenInPage.push({
      id: "42",
      title: "Home",
      name: "Home",
      folderPath: "/Sites",
      type: "page",
    });
    await page.route(
      "**/services/searchmanagement/search/get/extendedresults**",
      async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            PagedItemPropertiesList: {
              childrenInPage,
              childrenCount: childrenInPage.length,
              startIndex: 1,
            },
          }),
        });
      },
    );

    const dialog = await openSlotAddBrowser(page);
    await expect(dialog).toHaveAttribute("data-enable-search", "true");

    const input = page.locator('[data-testid="search-panel-input"]');
    await expect(input).toBeVisible({ timeout: 10_000 });
    await input.fill("Nav");
    await clickAndAwaitSearchSettle(
      page,
      () => page.locator('[data-testid="search-panel-submit"]').click(),
      SEARCH_EXTENDED_RESPONSE,
      page.locator('[data-testid="search-panel-results"]'),
    );
    const rows = page.locator('[data-testid="search-panel-result-row"]');
    await expect(rows).toHaveCount(childrenInPage.length);

    const confirm = page.locator('[data-testid="content-browser-confirm"]');
    const summary = page.locator(
      '[data-testid="content-browser-selection-summary"]',
    );
    for (let i = 0; i < folderTypes.length; i++) {
      await rows
        .nth(i)
        .locator("button[data-testid^='search-panel-open-']")
        .click();
      await expect(
        confirm,
        `type ${folderTypes[i]} must not enable Confirm`,
      ).toBeDisabled();
      await expect(summary).toHaveText(/No items selected/i);
      await expect(dialog).toBeVisible();
    }

    // C5 Live Proof (#8290, proof namespaced under #8472): all five
    // folder/nav Opens left Confirm disabled with nothing selected.
    await proofScreenshot(page, "issue-8472-slot-add-folder-rejected.png");

    // Positive control: the page hit on the same result set still selects.
    await page.locator('[data-testid="search-panel-open-42"]').click();
    await expect(confirm).toBeEnabled({ timeout: 10_000 });
    await expect(summary).not.toHaveText(/No items selected/i);
    // C5 Live Proof (#8290, proof namespaced under #8472): folder/nav hits
    // rejected above, page hit selected here — committed copy under
    // docs/ai-generated/proofs/.
    await proofScreenshot(page, "issue-8472-slot-add-page-selected.png");
  });
});
