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
 * Playwright surface: Explorer Lifecycle Analysis native panel (#8116).
 *
 * <p>Tags: {@code @explorer-lifecycle} {@code @explorer}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-lifecycle-analysis.spec.js}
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

/**
 * Page errors and console errors, plus same-origin HTTP failures.
 * Chromium logs "Failed to load resource" for any non-OK fetch; those lines
 * are counted via the response listener so an allowed history 403/404 is not
 * a second failure. Favicon and ResizeObserver stay out of both lists.
 *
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

function watchBlocked(page) {
  const blocked = [];
  page.on("request", (req) => {
    const u = req.url().toLowerCase();
    if (
      u.includes("lifecycleanalysis") ||
      u.includes("rx_reports/") ||
      u.includes("checkoutaadoc") ||
      u.includes("sys_cxsupport/") ||
      u.includes("sys_compare")
    ) {
      blocked.push(req.url());
    }
  });
  return blocked;
}

const EMPTY_MENUS = JSON.stringify({ ActionMenu: [] });

async function stubExplorer(page) {
  // Fake id 42 is not in H2. Live find/templates and getTransitions throw
  // (ActionMenuAdaptor ERROR, PSComponentSummary 500). Fulfill empty catalogs
  // so the lifecycle proof does not depend on a real content row.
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
    // The live H2 seed serves Lifecycle_Analysis (ACTIONID 214); rely on it
    // instead of injecting a duplicate toolbar button (#8116).
    const names = new Set(
      (Array.isArray(body?.ActionMenu) ? body.ActionMenu : []).map((m) =>
        String(m?.name ?? "").toLowerCase(),
      ),
    );
    // A stale seed may still carry the retired table editor; the shell must
    // drop it from the catalog (#8116). Append only when missing so the
    // prune path is always exercised without duplicating a live entry.
    const extra = [];
    if (!names.has("aa_table_editor")) {
      extra.push({
        name: "aa_table_editor",
        label: "Active Assembly Table Editor",
        sortRank: 65,
        menuType: "MENUITEM",
        url: "../sys_action/checkoutaadoc.xml",
      });
    }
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

async function stubLifecycle(page, revisionsBody, pubhistoryBody) {
  await page.route("**/itemmanagement/item/revisions/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(revisionsBody),
    });
  });
  await page.route("**/itemmanagement/item/pubhistory/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(pubhistoryBody),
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

async function clickLifecycle(page) {
  const item = page.locator(
    [
      '[data-testid="action-toolbar-item-Lifecycle_Analysis"]',
      '[data-testid="action-toolbar-item-lifecycle_analysis"]',
    ].join(", "),
  );
  await expect(item.first()).toBeVisible({ timeout: 15_000 });
  await item.first().click();
}

const REVISIONS = {
  RevisionsSummary: {
    restorable: false,
    currentRevision: 2,
    revisions: [
      {
        revId: 1,
        lastModifiedDate: "2026-01-01",
        lastModifier: "Admin",
        status: "Draft",
      },
      {
        revId: 2,
        lastModifiedDate: "2026-01-02",
        lastModifier: "editor",
        status: "Live",
      },
    ],
    comments: [
      {
        comment: "Looks good",
        commenter: "Admin",
        commentType: "Approve",
        commentDate: "2026-01-02",
      },
    ],
  },
};

const PUBHISTORY = {
  ItemPublishingHistory: [
    {
      contentId: 42,
      revisionId: 2,
      server: "preview",
      location: "/Sites/Demo/Home",
      publishedDate: "2026-01-03",
      operation: "publish",
      status: "success",
    },
  ],
};

test.describe("modern React Content Explorer — lifecycle analysis", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "Lifecycle Analysis opens the native panel with all three sections",
    { tag: ["@explorer-lifecycle", "@explorer"] },
    async ({ page }) => {
      const watched = watchBrowser(page);
      const blocked = watchBlocked(page);
      await stubExplorer(page);
      await stubLifecycle(page, REVISIONS, PUBHISTORY);
      await openExplorer(page);
      await page.locator('[data-testid="detail-row-42"][data-row-kind="item"]').click();
      await clickLifecycle(page);
      const panel = page.locator('[data-testid="explorer-lifecycle-panel"]');
      await expect(panel).toBeVisible({ timeout: 10_000 });
      await expect(panel).toHaveAttribute("data-testid-state", "ok");
      await expect(page.locator('[data-testid="lifecycle-revision-row-2"]')).toContainText(
        "Live",
      );
      await expect(page.locator('[data-testid="lifecycle-revisions-current"]')).toContainText(
        "Current",
      );
      await expect(page.locator('[data-testid="lifecycle-audit-row-0"]')).toContainText(
        "Looks good",
      );
      await expect(page.locator('[data-testid="lifecycle-audit-user-0"]')).toHaveText(
        "Admin",
      );
      await expect(page.locator('[data-testid="lifecycle-pubhistory-row-0"]')).toContainText(
        "preview",
      );
      expect(
        blocked,
        `legacy lifecycle download or retired editor must not run: ${blocked.join(" ")}`,
      ).toEqual([]);
      expectCleanBrowser(watched);
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
    },
  );

  test(
    "empty history shows empty messages, not blank tables",
    { tag: ["@explorer-lifecycle", "@explorer"] },
    async ({ page }) => {
      const watched = watchBrowser(page);
      await stubExplorer(page);
      await stubLifecycle(
        page,
        { RevisionsSummary: { restorable: false, revisions: [], comments: [] } },
        { ItemPublishingHistory: [] },
      );
      await openExplorer(page);
      await page.locator('[data-testid="detail-row-42"][data-row-kind="item"]').click();
      await clickLifecycle(page);
      await expect(page.locator('[data-testid="lifecycle-revisions-empty"]')).toContainText(
        /No revisions/,
        { timeout: 10_000 },
      );
      await expect(page.locator('[data-testid="lifecycle-audit-empty"]')).toContainText(
        /No workflow/,
      );
      await expect(page.locator('[data-testid="lifecycle-pubhistory-empty"]')).toContainText(
        /never been published/,
      );
      await expect(page.locator('[data-testid="lifecycle-revision-row-1"]')).toHaveCount(0);
      expectCleanBrowser(watched);
    },
  );

  test(
    "a folder and an empty selection do not claim a lifecycle panel",
    { tag: ["@explorer-lifecycle", "@explorer"] },
    async ({ page }) => {
      const watched = watchBrowser(page);
      const blocked = watchBlocked(page);
      const historyCalls = [];
      page.on("request", (req) => {
        const u = req.url();
        if (
          /itemmanagement\/item\/(revisions|pubhistory)\//i.test(u)
        ) {
          historyCalls.push(`${req.method()} ${u}`);
        }
      });
      await stubExplorer(page);
      await stubLifecycle(page, REVISIONS, PUBHISTORY);
      await openExplorer(page);
      await clickLifecycle(page);
      await expect(page.locator('[data-testid="explorer-lifecycle-hint"]')).toBeVisible({
        timeout: 10_000,
      });
      await expect(page.locator('[data-testid="lifecycle-revisions-table"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="explorer-server-actions-error"]')).toContainText(
        /Select a content item first/,
      );

      await page.locator('[data-testid="detail-row-fold-1"][data-row-kind="folder"]').click();
      await clickLifecycle(page);
      await expect(page.locator('[data-testid="explorer-lifecycle-hint"]')).toBeVisible();
      await expect(page.locator('[data-testid="lifecycle-audit-table"]')).toHaveCount(0);
      expect(
        blocked,
        `folder lifecycle must not run legacy endpoints: ${blocked.join(" ")}`,
      ).toEqual([]);
      expect(
        historyCalls,
        `folder/empty lifecycle must not call history endpoints: ${historyCalls.join(" ")}`,
      ).toEqual([]);
      expectCleanBrowser(watched);
    },
  );

  test(
    "retired aa_table_editor never reaches the toolbar",
    { tag: ["@explorer-lifecycle", "@explorer"] },
    async ({ page }) => {
      const watched = watchBrowser(page);
      await stubExplorer(page);
      await stubLifecycle(page, REVISIONS, PUBHISTORY);
      await openExplorer(page);
      // Wait for the stubbed catalog to render (sibling button from the
      // same actions/find response) before asserting the prune.
      await expect(
        page.locator('[data-testid="action-toolbar-item-Lifecycle_Analysis"]'),
      ).toBeVisible({ timeout: 15_000 });
      await expect(
        page.locator('[data-testid="action-toolbar-item-aa_table_editor"]'),
      ).toHaveCount(0);
      expectCleanBrowser(watched);
    },
  );
});
