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
 * Playwright surface: #2430 / #2411 slice C — Explorer P-Trans UI.
 *
 * <p>Verifies the modern React Content Explorer shell exposes the Translations
 * panel chrome and loads item locale / variants from the public REST façade
 * ({@code GET /rest/content-explorer/translations/{itemId}}). Create-variant
 * is exercised when a content row is selectable. GUID-shaped list ids such as
 * {@code 16777215-101-551} must be sent on GET as the full GUID (#3703 / parent
 * #2649) — not stripped to {@code 551} (HTTP 404). Create-variant POST still
 * uses the numeric content id. The client must not emit {@code Selected item
 * does not have a numeric content id} for a GUID-shaped row. Folders/sites
 * keep the select-item hint. A GUID content row that opens the panel must
 * reach {@code ok} with locale + create-variant (fail closed). #3871: list
 * rows expose {@code data-item-id} / {@code detail-row-host-type-uuid}.</p>
 *
 * <p>Tags: {@code @explorer-translations} {@code @p-trans} {@code @smoke}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-translations.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL, adminBasicAuthHeaders } = require("./helpers/auth");
const {
  expectNoSeriousA11yViolations,
} = require("./helpers/a11y");
const {
  translationsRowIdFromAttrs,
  isPreferredContentRowName,
  guidFromPathItem,
  parentFolderCmsPath,
  cmsFolderWalkSegments,
  pickGuidListedItem,
  guidListCandidateFolders,
  nestedFolderRel,
} = require("./helpers/explorer-translations-row");
const {
  encodeCmsRelPath,
  unwrapPathItems,
  resolveExplorerListPath,
} = require("./helpers/explorer-preview-view");
const { bestEffort, retryOnce } = require("./helpers/best-effort");

const PATH_FOLDER = `${BASE_URL}/Rhythmyx/services/pathmanagement/path/folder`;
const PATH_PAGED = `${BASE_URL}/Rhythmyx/services/pathmanagement/path/paginatedFolder`;

/** Wait until the detail list region is present (folder navigation settled). */
async function listWaitReady(page) {
  await page.locator('[data-testid="detail-list"]').waitFor({ timeout: 15_000 });
}

/** Click the first matching row; re-query if the locator detaches mid-click. */
async function clickFirstRowWithDetachRetry(rows) {
  await retryOnce("click first matching row", () =>
    rows.first().click({ force: true, timeout: 10_000 }),
  );
}

/**
 * Open a folder row by {@code data-item-name} or visible name. Finder
 * labels fold spaces/underscores ({@code Corporate_Investments} matches
 * {@code Corporate Investments}). Activates the folder icon so a single
 * click does not only select the row.
 * @returns {Promise<boolean>}
 */
async function openFolderByName(page, name) {
  const list = page.locator('[data-testid="detail-list"]');
  await listWaitReady(page);
  const testId = await list.evaluate((root, wanted) => {
    const fold = (s) =>
      String(s || "")
        .toLowerCase()
        .replace(/[_\s-]+/g, "");
    const want = fold(wanted);
    const rows = root.querySelectorAll('tbody tr[data-row-kind="folder"]');
    for (const tr of rows) {
      const itemName = tr.getAttribute("data-item-name") || "";
      const text = (tr.textContent || "").trim();
      if (itemName === wanted || fold(itemName) === want) {
        return tr.getAttribute("data-testid") || "";
      }
      if (want && fold(text) === want) {
        return tr.getAttribute("data-testid") || "";
      }
    }
    return "";
  }, name);
  if (!testId) {
    return false;
  }
  const row = list.locator(`[data-testid="${testId}"]`);
  const prevPath = (await list.getAttribute("data-folder-path")) || "";
  const icon = row.locator('button[data-testid^="detail-folder-icon-"]');
  if ((await icon.count()) > 0) {
    await bestEffort(`open folder icon ${testId}`, () =>
      icon.first().click({ force: true, timeout: 10_000 }),
    );
  } else {
    await bestEffort(`open folder row ${testId}`, () =>
      row.dblclick({ force: true, timeout: 10_000 }),
    );
  }
  await listWaitReady(page);
  await bestEffort("wait for network idle after folder open", () =>
    page.waitForLoadState("networkidle"),
  );
  const nextPath = (await list.getAttribute("data-folder-path")) || "";
  return nextPath !== prevPath;
}

/**
 * Click a list row so {@code selection.item} matches the row GUID.
 * @param {import("@playwright/test").Locator} row
 * @param {string} guid
 * @param {import("@playwright/test").Page} page
 */
async function selectGuidRow(row, guid, page) {
  const nameCell = row.locator('[data-testid^="detail-cell-name-"]');
  if ((await nameCell.count()) > 0) {
    await bestEffort(`select row name cell ${guid}`, () =>
      nameCell.first().click({ force: true, timeout: 10_000 }),
    );
  } else {
    await bestEffort(`select row ${guid}`, () =>
      row.click({ force: true, timeout: 10_000 }),
    );
  }
  const shell = page.locator('[data-testid="content-explorer-shell"]');
  await bestEffort(`selected item id ${guid}`, () =>
    expect(shell).toHaveAttribute("data-selected-item-id", guid, {
      timeout: 8_000,
    }),
  );
}

/**
 * Find a GUID-shaped content row. Prefer the named sample page
 * (Corporate Investments Home), then any {@code data-row-kind=item}
 * with a host-type-uuid id.
 * @returns {Promise<string>}
 */
async function guidIdFromItemRows(page) {
  const list = page.locator('[data-testid="detail-list"]');
  const allRows = list.locator('tbody tr[data-testid^="detail-row-"]');
  const snapshot = await allRows.evaluateAll((els) =>
    els.map((el) => ({
      testId: el.getAttribute("data-testid") || "",
      itemId: el.getAttribute("data-item-id") || "",
      itemName: el.getAttribute("data-item-name") || "",
      rowKind: el.getAttribute("data-row-kind") || "",
      text: (el.textContent || "").trim(),
    })),
  );
  const preferred = snapshot.find(
    (row) =>
      row.rowKind === "item" &&
      isPreferredContentRowName(row.itemName, row.text) &&
      translationsRowIdFromAttrs(row),
  );
  const firstItem = snapshot.find(
    (row) =>
      row.rowKind === "item" &&
      !/\.(jpg|jpeg|png|gif|css|js)$/i.test(row.itemName) &&
      translationsRowIdFromAttrs(row),
  );
  const chosen = preferred || firstItem;
  if (!chosen) {
    return "";
  }
  const guid = translationsRowIdFromAttrs(chosen);
  const row = list.locator(`[data-testid="${chosen.testId}"]`);
  await selectGuidRow(row, guid, page);
  return guid;
}

/**
 * Open the first listed content row (page/asset), drilling one folder when
 * the current list is folders only. GUID-shaped {@code data-testid} values
 * are valid (#3545).
 */
async function fetchFolderChildren(request, cmsPath) {
  const headers = adminBasicAuthHeaders();
  const rel = encodeCmsRelPath(cmsPath);
  if (!rel) {
    return [];
  }
  const paged = await request.get(
    `${PATH_PAGED}/${rel}?startIndex=0&maxResults=50`,
    { headers },
  );
  if (paged.status() === 200) {
    const kids = unwrapPathItems(await paged.json());
    if (kids.length > 0) {
      return kids;
    }
  }
  const folder = await request.get(`${PATH_FOLDER}/${rel}`, { headers });
  if (folder.status() === 200) {
    return unwrapPathItems(await folder.json());
  }
  return [];
}

/**
 * Locate a GUID-shaped listed page via pathmanagement (H2 FastForward).
 * @param {import("@playwright/test").APIRequestContext} request
 * @returns {Promise<object|null>}
 */
async function pickGuidFromFolderAndChildren(request, folder, seen) {
  const kids = await fetchFolderChildren(request, folder);
  const picked = pickGuidListedItem(kids);
  if (picked) {
    return picked;
  }
  for (const kid of kids.slice(0, 12)) {
    const nestedRel = nestedFolderRel(kid, folder);
    if (!nestedRel || seen.has(nestedRel)) {
      continue;
    }
    seen.add(nestedRel);
    const nestedPick = pickGuidListedItem(
      await fetchFolderChildren(request, nestedRel),
    );
    if (nestedPick) {
      return nestedPick;
    }
  }
  return null;
}

async function findGuidListedItemViaRest(request) {
  const sites = await fetchFolderChildren(request, "Sites");
  const seen = new Set();
  for (const folder of guidListCandidateFolders(sites)) {
    if (!folder || seen.has(folder)) {
      continue;
    }
    seen.add(folder);
    const found = await pickGuidFromFolderAndChildren(request, folder, seen);
    if (found) {
      return found;
    }
  }
  return null;
}

async function openCmsFolderWalk(page, folderPath) {
  const tree = page.locator('[data-testid="explorer-tree"]');
  const sitesNode = tree
    .locator(
      '[data-testid="tree-node-/Sites/"], [data-testid="tree-node-/Sites"], [data-testid*="tree-node"][data-testid*="Sites"]',
    )
    .first();
  if ((await sitesNode.count()) > 0) {
    await sitesNode.click({ force: true, timeout: 10_000 });
    await listWaitReady(page);
    await page.waitForLoadState("networkidle");
  }
  const segments = cmsFolderWalkSegments(folderPath);
  for (const seg of segments) {
    const opened = await openFolderByName(page, seg);
    if (!opened) {
      await openFolderByName(page, seg.replace(/_/g, " "));
    }
  }
}

async function selectFirstContentRow(page) {
  const list = page.locator('[data-testid="detail-list"]');
  const itemRows = list.locator(
    'tbody tr[data-testid^="detail-row-"][data-row-kind="item"]',
  );
  if ((await itemRows.count()) > 0) {
    await clickFirstRowWithDetachRetry(itemRows);
    return true;
  }
  const folderRows = list.locator(
    'tbody tr[data-testid^="detail-row-"][data-row-kind="folder"]',
  );
  if ((await folderRows.count()) === 0) {
    return false;
  }
  const openedFolder = await bestEffort(
    "open first folder row (double-click)",
    () => folderRows.first().dblclick({ force: true, timeout: 10_000 }),
  );
  if (!openedFolder.ok) {
    await clickFirstRowWithDetachRetry(folderRows);
  }
  await listWaitReady(page);
  await bestEffort("wait for network idle after folder open", () =>
    page.waitForLoadState("networkidle"),
  );
  if ((await itemRows.count()) > 0) {
    await clickFirstRowWithDetachRetry(itemRows);
    return true;
  }
  return false;
}

test.describe("modern React Content Explorer — translations (P-Trans #2430)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(45_000);
    await loginAsAdmin(page);
    await page.goto(
      `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=explorer&_=${Date.now()}`,
    );
    await page.waitForLoadState("networkidle");
  });

  test(
    "shell mounts translations toggle and select-item hint",
    { tag: ["@explorer-translations", "@p-trans", "@smoke"] },
    async ({ page }) => {
      const shell = page.locator('[data-testid="content-explorer-shell"]');
      await expect(shell).toBeVisible({ timeout: 15_000 });

      // #2731: translations toggle lives under the View menu dropdown.
      await page.locator('[data-testid="explorer-menu-view"]').click();
      const toggle = page.locator('[data-testid="explorer-toggle-translations"]');
      await expect(toggle).toBeVisible();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");

      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");

      // No content item selected yet → select-item hint (not the live panel).
      const hint = page.locator('[data-testid="explorer-translations-hint"]');
      await expect(hint).toBeVisible({ timeout: 5_000 });
      await expect(
        page.locator('[data-testid="translations-panel"]'),
      ).toHaveCount(0);
    },
  );

  test(
    "selecting a list row opens translations panel or select-item hint",
    { tag: ["@explorer-translations", "@p-trans"] },
    async ({ page }) => {
      test.setTimeout(60_000);
      const shell = page.locator('[data-testid="content-explorer-shell"]');
      await expect(shell).toBeVisible({ timeout: 15_000 });

      // Navigate into a structural root so the list has selectable children.
      const tree = page.locator('[data-testid="explorer-tree"]');
      await expect(tree).toBeVisible({ timeout: 15_000 });
      const sitesNode = page
        .locator(
          '[data-testid="tree-node-/Sites/"], [data-testid="tree-node-/Sites"], [data-testid*="tree-node"][data-testid*="Sites"]',
        )
        .first();
      if ((await sitesNode.count()) > 0) {
        await bestEffort("open Sites tree node", () =>
          sitesNode.click({ force: true, timeout: 10_000 }),
        );
        await listWaitReady(page);
        await bestEffort("wait for network idle after Sites open", () =>
          page.waitForLoadState("networkidle"),
        );
      }

      const list = page.locator('[data-testid="detail-list"]');
      await expect(list).toBeVisible({ timeout: 15_000 });

      // Prefer an enabled row; force-click to survive list re-renders (H2 QA).
      const enabledRows = list.locator(
        'tbody tr[data-testid^="detail-row-"]:not([aria-disabled="true"])',
      );
      const anyRows = list.locator('tbody tr[data-testid^="detail-row-"]');
      const enabledCount = await enabledRows.count();
      const anyCount = await anyRows.count();
      if (enabledCount === 0 && anyCount === 0) {
        await page.locator('[data-testid="explorer-menu-view"]').click();
        await page.locator('[data-testid="explorer-toggle-translations"]').click();
        await expect(
          page.locator('[data-testid="explorer-translations-hint"]'),
        ).toBeVisible({ timeout: 5_000 });
        return;
      }

      const selectedContent = await selectFirstContentRow(page);
      if (!selectedContent) {
        const target = enabledCount > 0 ? enabledRows.first() : anyRows.first();
        const clicked = await bestEffort("select first listed row", () =>
          target.click({ force: true, timeout: 10_000 }),
        );
        if (!clicked.ok) {
          // Re-query after detach from folder refresh; surface a second failure.
          const again = list
            .locator('tbody tr[data-testid^="detail-row-"]')
            .first();
          await retryOnce("re-select first listed row after detach", () =>
            again.click({ force: true, timeout: 10_000 }),
          );
        }
      }

      await page.locator('[data-testid="explorer-menu-view"]').click();
      await page.locator('[data-testid="explorer-toggle-translations"]').click();

      // Content row (including GUID 1-101-708) → panel; folder/site → hint.
      const panel = page.locator('[data-testid="translations-panel"]');
      const hint = page.locator('[data-testid="explorer-translations-hint"]');
      await expect(panel.or(hint)).toBeVisible({ timeout: 15_000 });

      if ((await panel.count()) > 0) {
        await expect(panel).toHaveAttribute(
          "data-testid-state",
          /ok|loading|auth|error/,
        );
        await expect(panel).not.toHaveAttribute("data-testid-state", "loading", {
          timeout: 20_000,
        });
        const state = await panel.getAttribute("data-testid-state");
        if (state === "ok") {
          await expect(
            page.locator('[data-testid="translations-current-locale"]'),
          ).toBeVisible();
          await expect(
            page.locator('[data-testid="translations-create"]'),
          ).toBeVisible();
          await expect(
            page.locator('[data-testid="translations-inflight-note"]'),
          ).toBeVisible();
          await expectNoSeriousA11yViolations(page, {
            scope: '[data-testid="translations-panel"]',
          });
        }
      } else {
        await expect(hint).toBeVisible();
      }
    },
  );

  test(
    "GUID content row GET uses full GUID and loads locale variants (#3703)",
    { tag: ["@explorer-translations", "@p-trans"] },
    async ({ page, request }) => {
      test.setTimeout(75_000);
      const pageErrors = [];
      const consoleErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() !== "error") {
          return;
        }
        const text = msg.text();
        // Explorer chrome often logs Failed to load resource 400/500 for
        // unrelated catalog calls. Fail only on JS exceptions or translations.
        if (
          /Failed to load resource: the server responded with a status of \d+/i.test(
            text,
          ) &&
          !/translations/i.test(text)
        ) {
          return;
        }
        consoleErrors.push(text);
      });

      /** @type {string[]} */
      const translationGets = [];
      await page.route(
        "**/rest/content-explorer/translations/**",
        async (route) => {
          if (route.request().method() === "GET") {
            translationGets.push(route.request().url());
          }
          await route.continue();
        },
      );

      const shell = page.locator('[data-testid="content-explorer-shell"]');
      await expect(shell).toBeVisible({ timeout: 15_000 });

      const tree = page.locator('[data-testid="explorer-tree"]');
      await expect(tree).toBeVisible({ timeout: 15_000 });

      const listed = await findGuidListedItemViaRest(request);
      const restGuid = listed ? guidFromPathItem(listed) : "";
      if (!restGuid) {
        test.skip(
          true,
          "H2 QA pathmanagement listed no GUID-shaped content row (#3703 / #4691)",
        );
        return;
      }

      const itemPath = resolveExplorerListPath(listed) || listed.path || "";
      const parentPath = parentFolderCmsPath(itemPath);
      await openCmsFolderWalk(page, parentPath);

      const list = page.locator('[data-testid="detail-list"]');
      await expect(list).toBeVisible({ timeout: 15_000 });

      let guidRowId = await guidIdFromItemRows(page);
      if (!guidRowId) {
        const openedSite =
          (await openFolderByName(page, "Corporate Investments")) ||
          (await openFolderByName(page, "CorporateInvestments")) ||
          (await openFolderByName(page, "Corporate_Investments"));
        if (openedSite) {
          guidRowId = await guidIdFromItemRows(page);
        }
      }
      if (!guidRowId) {
        await openFolderByName(page, "Pages");
        guidRowId = await guidIdFromItemRows(page);
      }
      if (!guidRowId) {
        await selectFirstContentRow(page);
        guidRowId = await guidIdFromItemRows(page);
      }
      if (!guidRowId) {
        guidRowId = restGuid;
        const restRow = list.locator(
          `[data-testid="detail-row-${restGuid}"], [data-item-id="${restGuid}"]`,
        );
        if ((await restRow.count()) > 0) {
          await selectGuidRow(restRow.first(), restGuid, page);
        }
      }

      expect(
        guidRowId,
        "H2 QA must list a GUID-shaped content row (host-type-uuid)",
      ).toMatch(/^\d+-\d+-\d+$/);

      await expect(
        page.locator('[data-testid="content-explorer-shell"]'),
      ).toHaveAttribute("data-selected-item-id", guidRowId, { timeout: 8_000 });

      await page.locator('[data-testid="explorer-menu-view"]').click();
      await page.locator('[data-testid="explorer-toggle-translations"]').click();

      const panel = page.locator('[data-testid="translations-panel"]');
      await expect(panel).toBeVisible({ timeout: 15_000 });
      await expect(panel).not.toHaveAttribute("data-testid-state", "loading", {
        timeout: 20_000,
      });
      await expect(panel).toHaveAttribute("data-testid-state", "ok");
      await expect(
        page.locator('[data-testid="translations-current-locale-value"]'),
      ).toBeVisible();
      // #7976: sample content with no stored locale must report the detected
      // system language (or en-us), never a blank/Unknown pill. The pill shows
      // the raw BCP-47 tag (for example en-us), not a translated label.
      await expect(
        page.locator('[data-testid="translations-current-locale-value"]'),
      ).not.toHaveText(/unknown/i);
      await expect(
        page.locator('[data-testid="translations-current-locale-value"]'),
      ).toHaveText(/^[a-z]{2}(-[a-z0-9]+)*$/i);
      await expect(
        page.locator('[data-testid="translations-create"]'),
      ).toBeVisible();

      const lastSeg = guidRowId.split("-").pop();
      const fullGuidGets = translationGets.filter((u) =>
        u.includes(`/translations/${guidRowId}`),
      );
      const strippedGets = translationGets.filter((u) =>
        new RegExp(`/translations/${lastSeg}(?:\\?|$)`).test(u),
      );
      expect(
        fullGuidGets.length,
        `GET must use full GUID ${guidRowId}; captured=${translationGets.join(" | ")}`,
      ).toBeGreaterThan(0);
      expect(
        strippedGets.length,
        `GET must not strip GUID to ${lastSeg}; captured=${translationGets.join(" | ")}`,
      ).toBe(0);

      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual(
        [],
      );
      expect(
        consoleErrors,
        `console error: ${consoleErrors.join(" | ")}`,
      ).toEqual([]);
    },
  );

  test(
    "create-variant on a content row does not emit numeric-id client error (#3545)",
    { tag: ["@explorer-translations", "@p-trans"] },
    async ({ page }) => {
      test.setTimeout(75_000);
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));

      const shell = page.locator('[data-testid="content-explorer-shell"]');
      await expect(shell).toBeVisible({ timeout: 15_000 });

      const tree = page.locator('[data-testid="explorer-tree"]');
      await expect(tree).toBeVisible({ timeout: 15_000 });
      const sitesNode = page
        .locator(
          '[data-testid="tree-node-/Sites/"], [data-testid="tree-node-/Sites"], [data-testid*="tree-node"][data-testid*="Sites"]',
        )
        .first();
      if ((await sitesNode.count()) > 0) {
        await bestEffort("open Sites tree node", () =>
          sitesNode.click({ force: true, timeout: 10_000 }),
        );
        await listWaitReady(page);
        await bestEffort("wait for network idle after Sites open", () =>
          page.waitForLoadState("networkidle"),
        );
      }

      const selectedContent = await selectFirstContentRow(page);
      await page.locator('[data-testid="explorer-menu-view"]').click();
      await page.locator('[data-testid="explorer-toggle-translations"]').click();

      const panel = page.locator('[data-testid="translations-panel"]');
      const hint = page.locator('[data-testid="explorer-translations-hint"]');
      await expect(panel.or(hint)).toBeVisible({ timeout: 15_000 });

      if (!selectedContent || (await panel.count()) === 0) {
        await expect(hint).toBeVisible();
        expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual(
          [],
        );
        return;
      }

      await expect(panel).not.toHaveAttribute("data-testid-state", "loading", {
        timeout: 20_000,
      });
      const state = await panel.getAttribute("data-testid-state");
      if (state !== "ok") {
        expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual(
          [],
        );
        return;
      }

      await expect(
        page.locator('[data-testid="translations-current-locale"]'),
      ).toBeVisible();

      const localeOptions = page.locator(
        '[data-testid^="translations-locale-option-"]',
      );
      if ((await localeOptions.count()) === 0) {
        expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual(
          [],
        );
        return;
      }

      /** @type {{ itemIds?: number[] } | null} */
      let posted = null;
      await page.route("**/rest/content-explorer/translations", async (route) => {
        if (route.request().method() !== "POST") {
          await route.continue();
          return;
        }
        try {
          posted = route.request().postDataJSON();
        } catch {
          posted = {};
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            created: [
              {
                contentId: 901,
                locale: "xx-test",
                role: "translation",
              },
            ],
          }),
        });
      });

      await localeOptions.first().click();
      await page.locator('[data-testid="translations-create-submit"]').click();

      await expect(
        page.locator('[data-testid="translations-create-success"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="translations-create-error"]'),
      ).toHaveCount(0);
      await expect(
        page.getByText(/does not have a numeric content id/i),
      ).toHaveCount(0);

      expect(posted, "create-variant POST should have been sent").not.toBeNull();
      const ids = posted && Array.isArray(posted.itemIds) ? posted.itemIds : [];
      expect(ids.length).toBeGreaterThan(0);
      expect(Number(ids[0])).toBeGreaterThan(0);
      expect(Number.isFinite(Number(ids[0]))).toBe(true);

      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual(
        [],
      );
    },
  );

  test(
    "open locale copy and map create 403/404/409 (#4673)",
    { tag: ["@explorer-translations", "@p-trans"] },
    async ({ page }) => {
      test.setTimeout(75_000);
      const pageErrors = [];
      const consoleErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          const text = msg.text();
          if (
            /Failed to load resource: the server responded with a status of \d+/i.test(
              text,
            ) &&
            !/translations/i.test(text)
          ) {
            return;
          }
          consoleErrors.push(text);
        }
      });

      const shell = page.locator('[data-testid="content-explorer-shell"]');
      await expect(shell).toBeVisible({ timeout: 15_000 });
      const tree = page.locator('[data-testid="explorer-tree"]');
      await expect(tree).toBeVisible({ timeout: 15_000 });
      const sitesNode = page
        .locator(
          '[data-testid="tree-node-/Sites/"], [data-testid="tree-node-/Sites"], [data-testid*="tree-node"][data-testid*="Sites"]',
        )
        .first();
      if ((await sitesNode.count()) > 0) {
        await bestEffort("open Sites tree node", () =>
          sitesNode.click({ force: true, timeout: 10_000 }),
        );
        await listWaitReady(page);
      }

      await selectFirstContentRow(page);
      await page.locator('[data-testid="explorer-menu-view"]').click();
      await page.locator('[data-testid="explorer-toggle-translations"]').click();

      const panel = page.locator('[data-testid="translations-panel"]');
      const hint = page.locator('[data-testid="explorer-translations-hint"]');
      await expect(panel.or(hint)).toBeVisible({ timeout: 15_000 });
      if ((await panel.count()) === 0) {
        await expect(hint).toBeVisible();
        expect(pageErrors).toEqual([]);
        return;
      }
      await expect(panel).not.toHaveAttribute("data-testid-state", "loading", {
        timeout: 20_000,
      });
      if ((await panel.getAttribute("data-testid-state")) !== "ok") {
        expect(pageErrors).toEqual([]);
        return;
      }

      const openBtn = page.locator('[data-testid^="translations-open-variant-"]');
      await expect(openBtn.first()).toBeVisible();
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="translations-panel"]',
      });

      const localeOptions = page.locator(
        '[data-testid^="translations-locale-option-"]',
      );
      if ((await localeOptions.count()) > 0) {
        await page.route("**/rest/content-explorer/translations", async (route) => {
          if (route.request().method() !== "POST") {
            await route.continue();
            return;
          }
          await route.fulfill({
            status: 409,
            contentType: "text/plain",
            body: "Translation already exists for locale: de-de",
          });
        });
        await localeOptions.first().click();
        await page.locator('[data-testid="translations-create-submit"]').click();
        await expect(
          page.locator('[data-testid="translations-create-error"]'),
        ).toBeVisible({ timeout: 10_000 });
        await expect(
          page.locator('[data-testid="translations-create-error"]'),
        ).toContainText(/already exists/i);
      }

      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual(
        [],
      );
      expect(
        consoleErrors,
        `console error: ${consoleErrors.join(" | ")}`,
      ).toEqual([]);
    },
  );

  test(
    "open an existing translation variant after confirm (#5037)",
    { tag: ["@explorer-translations", "@p-trans"] },
    async ({ page, request }) => {
      test.setTimeout(90_000);
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));

      const shell = page.locator('[data-testid="content-explorer-shell"]');
      await expect(shell).toBeVisible({ timeout: 15_000 });
      const listed = await findGuidListedItemViaRest(request);
      expect(listed, "H2 QA must list a content item").toBeTruthy();
      const restGuid = guidFromPathItem(listed);
      expect(restGuid).toMatch(/^\d+-\d+-\d+$/);
      const itemPath = resolveExplorerListPath(listed) || listed.path || "";
      await openCmsFolderWalk(page, parentFolderCmsPath(itemPath));
      const list = page.locator('[data-testid="detail-list"]');
      let row = list.locator(
        `[data-testid="detail-row-${restGuid}"], [data-item-id="${restGuid}"]`,
      );
      if ((await row.count()) === 0) {
        await openFolderByName(page, "Corporate Investments");
        await openFolderByName(page, "Pages");
        row = list.locator(
          `[data-testid="detail-row-${restGuid}"], [data-item-id="${restGuid}"]`,
        );
      }
      if ((await row.count()) === 0) {
        const anyGuid = await guidIdFromItemRows(page);
        expect(anyGuid, "list must show a GUID content row").toMatch(
          /^\d+-\d+-\d+$/,
        );
        row = list.locator(`[data-testid="detail-row-${anyGuid}"]`);
        await selectGuidRow(row.first(), anyGuid, page);
      } else {
        await selectGuidRow(row.first(), restGuid, page);
      }

      const numericId = Number(String(restGuid).split("-").pop());
      expect(numericId).toBeGreaterThan(0);
      await page.route("**/rest/content-explorer/translations/**", async (route) => {
        if (route.request().method() !== "GET") {
          await route.continue();
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            itemId: numericId,
            locale: "en-us",
            variants: [
              {
                contentId: numericId,
                locale: "fr-fr",
                role: "translation",
                revision: 1,
              },
            ],
          }),
        });
      });

      await page.locator('[data-testid="explorer-menu-view"]').click();
      await page.locator('[data-testid="explorer-toggle-translations"]').click();

      const panel = page.locator('[data-testid="translations-panel"]');
      await expect(panel).toBeVisible({ timeout: 15_000 });
      await expect(panel).toHaveAttribute("data-testid-state", "ok", {
        timeout: 20_000,
      });

      const openBtn = page.locator(
        `[data-testid="translations-open-variant-${numericId}"]`,
      );
      await expect(openBtn).toBeVisible();

      await openBtn.first().click();
      await expect(
        page.locator('[data-testid="explorer-open-variant-confirm"]'),
      ).toBeVisible();
      // Body names the variant locale and initial focus lands on OK (#8956).
      await expect(
        page.locator('[data-testid="explorer-open-variant-confirm-body"]'),
      ).toContainText("fr-fr");
      await expect(
        page.locator('[data-testid="explorer-open-variant-ok"]'),
      ).toBeFocused();
      await page.locator('[data-testid="explorer-open-variant-cancel"]').click();
      await expect(
        page.locator('[data-testid="explorer-open-variant-confirm"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="explorer-open-variant-status"]'),
      ).toHaveCount(0);

      // Escape also cancels the confirm without opening anything (#8956).
      await openBtn.first().click();
      await expect(
        page.locator('[data-testid="explorer-open-variant-confirm"]'),
      ).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(
        page.locator('[data-testid="explorer-open-variant-confirm"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="explorer-open-variant-status"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="explorer-open-variant-error"]'),
      ).toHaveCount(0);

      await page.route("**/itemmanagement/item/fields/**", async (route) => {
        await route.fulfill({
          status: 404,
          contentType: "text/plain",
          body: "missing",
        });
      });
      await openBtn.first().click();
      await page.locator('[data-testid="explorer-open-variant-ok"]').click();
      await expect(
        page.locator('[data-testid="explorer-open-variant-error"]'),
      ).toContainText(/HTTP 404/);
      await expect(
        page.locator('[data-testid="explorer-open-variant-status"]'),
      ).toHaveCount(0);
      await page.unroute("**/itemmanagement/item/fields/**");
      await page.route("**/itemmanagement/item/fields/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ItemEditorFields: {
              contentId: String(numericId),
              contentType: "percPage",
              name: "Home",
              fields: [],
            },
          }),
        });
      });

      const popupPromise = page.waitForEvent("popup", { timeout: 20_000 });
      await openBtn.first().click();
      await page.locator('[data-testid="explorer-open-variant-ok"]').click();
      const outcome = page.locator(
        '[data-testid="explorer-open-variant-status"], [data-testid="explorer-open-variant-error"]',
      );
      await expect(outcome).toBeVisible({ timeout: 20_000 });
      const outcomeText = (await outcome.innerText()).trim();
      expect(outcomeText, outcomeText).toMatch(/opened the translation variant/i);
      const popup = await popupPromise;
      await expect(popup).toHaveURL(/entry=editor|\/cm\/app\/editor\?/, {
        timeout: 20_000,
      });
      await expect(popup).toHaveURL(new RegExp(`contentId=${numericId}`));
      expect(pageErrors, `uncaught pageerror: ${pageErrors.join(" | ")}`).toEqual(
        [],
      );
      await popup.close();
    },
  );
});
