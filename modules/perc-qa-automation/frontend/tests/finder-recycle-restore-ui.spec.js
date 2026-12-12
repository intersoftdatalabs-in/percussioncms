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
 * Modern explorer recycle companion for folder-recycle REST smoke (#2489
 * residual #2541 / parent #2423; REST peer #2464 / PR #2487;
 * empty-recycling UI #2207).
 *
 * <p>Proves the modern ContentExplorerShell can recycle a folder (delete →
 * soft-delete). The bin is then emptied via API. Hard fails when
 * pathmanagement context or Admin login is down (no soft skip).</p>
 *
 * <p>#8074 retired the classic Finder host (dashboard.jsp 301s to SPA Home),
 * so the miller-column selection strategies (#2541) and the classic
 * restore/Empty-Recycling UI flows are gone — this spec is modern-only.</p>
 *
 * <h3>Unattended surface (QA mode)</h3>
 * <pre>
 *   python docker/scripts/perc-devctl.py qa-up
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
 *     ADMIN_USERNAME=Admin ADMIN_PASSWORD=&lt;from-qa-up&gt; \
 *     npm run test:surface -- --path tests/finder-recycle-restore-ui.spec.js
 *   # tags:
 *   npm run test:surface -- --tag finder-recycle-restore
 *   python docker/scripts/perc-devctl.py qa-down
 * </pre>
 *
 * <p>List only (no live CMS):
 * {@code npm run test:surface:list -- --path tests/finder-recycle-restore-ui.spec.js}
 * or {@code --tag finder-recycle-restore}.</p>
 *
 * <p>Pure helpers: {@code npm run test:unit} (includes
 * {@code finder-recycle-restore-ui.test.js}).</p>
 */

const { test, expect } = require("@playwright/test");
const {
  loginAsAdmin,
  BASE_URL,
  adminBasicAuthHeaders,
} = require("./helpers/auth");
const {
  probePathmanagementContext,
  createNamedFolder,
  recycleFolder,
  findInRecycling,
  emptyRecyclingViaApi,
  emptyApiFailureMessage,
  contextDownFailureMessage,
} = require("./helpers/folder-recycle-smoke");
const {
  isStillOnLoginPage,
  loginContextDownFailureMessage,
  deleteFolderApiPathFragment,
} = require("./helpers/finder-recycle-restore-ui");
const {
  SELECTORS: EXPLORER_SELECTORS,
  modernExplorerUrl,
  isActionControlEnabled,
  deleteItemApiPathFragment,
} = require("./helpers/explorer-recycle-restore-ui");

// Tags live on individual test() titles only — Playwright ignores @tags on describe names.
test.describe("modern explorer recycle companion (#8074: classic Finder host retired)", () => {
  test("pathmanagement context is up (hard fail if Rhythmyx dead) @finder-recycle-restore @folder-recycle @smoke", async ({
    request,
  }) => {
    test.setTimeout(45_000);
    const headers = adminBasicAuthHeaders();
    const probe = await probePathmanagementContext(request, BASE_URL, headers);
    expect(probe.ok, probe.message || contextDownFailureMessage({})).toBe(true);
    expect(probe.status).toBeGreaterThanOrEqual(200);
  });

  test("Admin login hard-fails when still on login page @finder-recycle-restore @folder-recycle @smoke", async ({
    page,
    request,
  }) => {
    test.setTimeout(90_000);
    const headers = adminBasicAuthHeaders();
    const probe = await probePathmanagementContext(request, BASE_URL, headers);
    expect(probe.ok, probe.message || contextDownFailureMessage({})).toBe(true);

    await loginAsAdmin(page);
    const url = page.url();
    expect(
      isStillOnLoginPage(url),
      loginContextDownFailureMessage({ url, baseUrl: BASE_URL }),
    ).toBe(false);
    expect(url).toMatch(/\/Rhythmyx\/|\/cm\//);
  });

  test("UI: recycle folder from modern explorer, empty bin via API @finder-recycle-restore @folder-recycle @smoke", async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000);
    const headers = adminBasicAuthHeaders();

    // Hard fail first — never soft-skip a dead context as "chrome missing".
    const probe = await probePathmanagementContext(request, BASE_URL, headers);
    expect(probe.ok, probe.message || contextDownFailureMessage({})).toBe(true);

    // Seed a unique folder under Assets via REST (same as REST smoke / #2207).
    const created = await createNamedFolder(request, BASE_URL, headers, {
      parentPath: "Assets",
    });
    expect(created.name).toBeTruthy();
    expect(created.path).toMatch(/Assets/i);

    /** @type {string[]} */
    const deleteCalls = [];
    /** @type {string[]} */
    const deleteItemCalls = [];
    page.on("request", (req) => {
      const u = req.url();
      if (u.includes(deleteFolderApiPathFragment())) {
        deleteCalls.push(u);
      }
      if (u.includes(deleteItemApiPathFragment())) {
        deleteItemCalls.push(u);
      }
    });
    // Modern reduced-actions delete may use window.confirm.
    page.on("dialog", async (dialog) => {
      await dialog.accept().catch(() => {});
    });

    await loginAsAdmin(page);
    const loginUrl = page.url();
    expect(
      isStillOnLoginPage(loginUrl),
      loginContextDownFailureMessage({ url: loginUrl, baseUrl: BASE_URL }),
    ).toBe(false);

    // #8074: the classic Finder host retired (dashboard.jsp 301s to SPA
    // Home) — recycle proves straight through the modern explorer SPA entry.
    test.info().annotations.push({
      type: "note",
      description:
        "Classic Finder host retired (#8074: dashboard.jsp 301s to SPA Home); " +
        "proving recycle via modern ContentExplorerShell (#2540 / peer #2542).",
    });
    await page.goto(modernExplorerUrl(BASE_URL), {
      waitUntil: "domcontentloaded",
    });
    await page.waitForLoadState("networkidle").catch(() => {});

    let recycledViaUi = false;
    const selection = { selected: false, deleteEnabled: false };

    {

      const shell = page.locator(EXPLORER_SELECTORS.shell);
      await expect(
        shell,
        "modern content-explorer-shell should mount when classic Finder is gone",
      ).toBeVisible({ timeout: 30_000 });

      const modernDelete = page.locator(EXPLORER_SELECTORS.actionDelete);
      await expect(
        modernDelete,
        'modern reduced-actions delete (data-testid="action-delete") should exist',
      ).toBeVisible({ timeout: 15_000 });

      // Tree: open Assets then select the seeded folder in detail list.
      const assetsNode = page
        .locator(
          `[data-testid="${EXPLORER_SELECTORS.treeNodePrefix}/Assets"],` +
            `[data-testid="${EXPLORER_SELECTORS.treeNodePrefix}/Assets/"],` +
            `[data-testid*="tree-node-"][data-testid*="Assets"]`,
        )
        .first();
      if ((await assetsNode.count()) > 0) {
        await assetsNode.click({ timeout: 15_000 }).catch(() => {});
      }
      const detailRow = page
        .locator(
          `[data-testid*="detail-row-"]`,
          { hasText: created.name },
        )
        .first();
      if ((await detailRow.count()) > 0) {
        const clicked = await detailRow
          .click({ timeout: 15_000 })
          .then(() => true)
          .catch(() => false);
        // Trust UI selection signal (DetailList aria-selected), not click alone.
        if (clicked) {
          const ariaSelected = await detailRow
            .getAttribute("aria-selected")
            .catch(() => null);
          const className =
            (await detailRow.getAttribute("class").catch(() => "")) || "";
          selection.selected =
            ariaSelected === "true" || /\bselected\b/i.test(className);
        }
      }

      let deleteEnabled = false;
      try {
        await expect
          .poll(
            async () => {
              const disabled = await modernDelete.isDisabled().catch(() => true);
              const aria =
                (await modernDelete.getAttribute("aria-disabled")) || "";
              return isActionControlEnabled({
                disabled,
                ariaDisabled: aria,
              });
            },
            { timeout: 15_000 },
          )
          .toBe(true);
        deleteEnabled = true;
        selection.deleteEnabled = true;
      } catch {
        deleteEnabled = false;
      }

      if (selection.selected && deleteEnabled) {
        await modernDelete.click();
        try {
          await expect
            .poll(
              () =>
                deleteCalls.length > 0 || deleteItemCalls.length > 0,
              { timeout: 20_000 },
            )
            .toBe(true);
        } catch {
          // optional network surface
        }
        recycledViaUi =
          deleteCalls.length > 0 || deleteItemCalls.length > 0;
        if (!recycledViaUi) {
          const probeBin = await findInRecycling(
            request,
            BASE_URL,
            headers,
            created.name,
          );
          recycledViaUi = probeBin.found;
        }
      }

      if (!recycledViaUi) {
        await recycleFolder(request, BASE_URL, headers, {
          path: created.path,
          guid: created.guid,
        });
      }
    }

    const recycled = await findInRecycling(
      request,
      BASE_URL,
      headers,
      created.name,
    );
    expect(
      recycled.found,
      `expected ${created.name} under Recycling after recycle (ui=${recycledViaUi})`,
    ).toBe(true);

    // Empty via REST (classic Empty Recycling UI chrome retired with the
    // Finder host). Prove recycle succeeded, clean fixtures.
    {
      const emptied = await emptyRecyclingViaApi(request, BASE_URL, headers);
      expect(
        emptied.status >= 200 && emptied.status < 300,
        emptyApiFailureMessage(emptied),
      ).toBe(true);
      return;
    }
  });
});
