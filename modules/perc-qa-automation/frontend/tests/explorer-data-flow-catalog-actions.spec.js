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
 * Playwright surface: Explorer Data Flow catalog actions (#8728).
 *
 * <p>Leaf catalog actions whose URL is a classic Data Flow app
 * ({@code sys_uisupport}, {@code sys_cmp*}, {@code sys_cx/},
 * {@code sys_ActionPage}, …) with no wired SPA handler are retired at
 * catalog load, so operators never hit the dead "not available" popup
 * for them. The seed {@code Open} action ({@code ../sys_cx/mainpage.html})
 * is wired to the in-place client handler and stays on the toolbar.</p>
 *
 * <p>Tags: {@code @explorer-data-flow} {@code @explorer}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-data-flow-catalog-actions.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { explorerSpaUrl } = require("./helpers/explorer-menu-bar");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

const PAGE = {
  id: "42",
  name: "Home",
  path: "/Sites/Demo/Home",
  type: "percPage",
  category: "page",
  accessLevel: "WRITE",
  leaf: true,
};

const FOLDER = {
  id: "fold-1",
  name: "News",
  path: "/Sites/Demo/News/",
  type: "folder",
  category: "folder",
  accessLevel: "WRITE",
  leaf: false,
};

/** Unwired Data Flow leaves injected into the live catalog (#8728). */
const RETIRED_ACTIONS = [
  {
    name: "UI_Support",
    label: "UI Support",
    sortRank: 90,
    menuType: "MENUITEM",
    url: "../sys_uisupport/uisupport.html",
  },
  {
    name: "cmp_sys_sites",
    label: "Sites (classic)",
    sortRank: 91,
    menuType: "MENUITEM",
    url: "../sys_cmpMenuViews/menuitem.html",
  },
  {
    name: "item_action_panel",
    label: "Action Panel (classic)",
    sortRank: 92,
    menuType: "MENUITEM",
    url: "../sys_ActionPage/panel.html",
  },
  {
    name: "cx_main",
    label: "Classic Explorer",
    sortRank: 93,
    menuType: "MENUITEM",
    url: "../sys_cx/mainpage.html",
  },
];

/**
 * @param {import("@playwright/test").Page} page
 * @param {(url: string, status: number) => boolean} [allowHttp]
 */
function watchBrowser(page, allowHttp) {
  const jsErrors = [];
  const httpFailures = [];
  page.on("pageerror", (err) => {
    jsErrors.push(String(err));
  });
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    if (/Failed to load resource|favicon|ResizeObserver|Download the React DevTools/i.test(text)) {
      return;
    }
    jsErrors.push(text);
  });
  page.on("response", (res) => {
    const status = res.status();
    if (status < 400) {
      return;
    }
    const url = res.url();
    if (/favicon/i.test(url)) {
      return;
    }
    if (allowHttp && allowHttp(url, status)) {
      return;
    }
    httpFailures.push(`${status} ${res.request().method()} ${url}`);
  });
  return { jsErrors, httpFailures };
}

function expectCleanBrowser(watched) {
  expect(
    watched.httpFailures,
    `unexpected HTTP failure:\n${watched.httpFailures.join("\n")}`,
  ).toEqual([]);
  expect(watched.jsErrors, `uncaught browser error: ${watched.jsErrors.join(" | ")}`).toEqual(
    [],
  );
}

const EMPTY_MENUS = JSON.stringify({ ActionMenu: [] });

async function stubExplorer(page) {
  await page.route("**/actions/find/templates/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: EMPTY_MENUS,
    });
  });
  await page.route("**/actions/find/types**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: EMPTY_MENUS,
    });
  });
  await page.route("**/itemmanagement/workflow/getTransitions/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemStateTransition: { transitionTriggers: [] },
      }),
    });
  });
  await page.route("**/actions/find**", async (route) => {
    const reqUrl = route.request().url();
    if (/\/actions\/find\/(types|templates)/i.test(reqUrl)) {
      return route.fallback();
    }
    const response = await route.fetch();
    const contentType = response.headers()["content-type"] || "";
    if (!contentType.includes("application/json")) {
      return route.fulfill({ response });
    }
    let body;
    try {
      body = await response.json();
    } catch {
      return route.fulfill({ response });
    }
    // Append unwired Data Flow leaves only when missing so the prune
    // path is exercised against the live H2 catalog without duplicates.
    const names = new Set(
      (Array.isArray(body?.ActionMenu) ? body.ActionMenu : []).map((m) =>
        String(m?.name ?? "").toLowerCase(),
      ),
    );
    const extra = RETIRED_ACTIONS.filter(
      (a) => !names.has(a.name.toLowerCase()),
    );
    if (Array.isArray(body?.ActionMenu)) {
      body = { ...body, ActionMenu: [...body.ActionMenu, ...extra] };
    } else if (Array.isArray(body)) {
      body = [...body, ...extra];
    }
    return route.fulfill({
      status: response.status(),
      headers: {
        ...response.headers(),
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
  });
  await page.route("**/explorer/list-columns**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ExplorerListColumns: { folderPath: "/", columns: [] },
      }),
    });
  });
  await page.route("**/editor/items/**/checkout-owner**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        EditorItemLockInfo: {
          itemName: "Home",
          checkOutUser: "",
          currentUser: "Admin",
        },
      }),
    });
  });
  await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        PagedItemList: {
          childrenInPage: [PAGE, FOLDER],
          childrenCount: 2,
          startIndex: 0,
        },
      }),
    });
  });
}

async function openExplorer(page) {
  await page.goto(explorerSpaUrl(BASE_URL));
  await page.waitForLoadState("networkidle");
  await expect(page.locator('[data-testid="content-explorer-shell"]')).toBeVisible({
    timeout: 20_000,
  });
}

test.describe("modern React Content Explorer — Data Flow catalog actions", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "unwired Data Flow catalog actions are retired from the toolbar (#8728)",
    { tag: ["@explorer-data-flow", "@explorer"] },
    async ({ page }) => {
      const watched = watchBrowser(page);
      await stubExplorer(page);
      await openExplorer(page);
      await page.locator('[data-testid="detail-row-42"][data-row-kind="item"]').click();
      // Wait for the live catalog to render a sibling toolbar item from
      // the same actions/find response before asserting the prune.
      await expect(
        page.locator('[data-testid^="action-toolbar-item-"]').first(),
      ).toBeVisible({ timeout: 15_000 });
      for (const retired of RETIRED_ACTIONS) {
        await expect(
          page.locator(`[data-testid="action-toolbar-item-${retired.name}"]`),
          `${retired.name} must be retired from the Explorer catalog`,
        ).toHaveCount(0);
        await expect(
          page.locator(`[data-testid="action-toolbar-item-${retired.name.toLowerCase()}"]`),
        ).toHaveCount(0);
      }
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
      expectCleanBrowser(watched);
    },
  );

  test(
    "seed Open action (sys_cx URL) is wired and shows no unavailable popup (#8728)",
    { tag: ["@explorer-data-flow", "@explorer"] },
    async ({ page }) => {
      const watched = watchBrowser(page);
      await stubExplorer(page);
      await openExplorer(page);
      await page.locator('[data-testid="detail-row-42"][data-row-kind="item"]').click();
      // The catalog Open entry renders inside the Server actions
      // overflow (hidden until opened); the always-visible built-in
      // Open button in the Content Explorer toolbar is the wired
      // client handler (#8728). Error-context snapshots from the live
      // H2 run show it as button "Open" in toolbar "Content Explorer".
      const open = page
        .getByRole("toolbar", { name: "Content Explorer" })
        .getByRole("button", { name: "Open", exact: true });
      await expect(open.first()).toBeVisible({ timeout: 15_000 });
      await open.first().click();
      // Wired client dispatch: neither the generic unavailable stub nor
      // the retired-classic message may appear.
      const shell = page.locator('[data-testid="content-explorer-shell"]');
      await expect(shell).not.toContainText(
        "This action is not available in Content Explorer yet",
      );
      await expect(shell).not.toContainText(
        "This classic action was retired from Content Explorer",
      );
      expectCleanBrowser(watched);
    },
  );
});
