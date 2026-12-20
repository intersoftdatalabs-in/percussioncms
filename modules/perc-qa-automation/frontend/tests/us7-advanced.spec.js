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
 * Playwright spec: US7 P-Adv — advanced CE (clipboard / wizards / dependency / relationships).
 *
 * <p>Asserts the modern React advanced-CE surfaces inside the Explorer SPA
 * shell ({@code spa.jsp?entry=explorer}) against the live docker dev CMS at
 * <code>http://localhost:9992</code>: the side-panel toggles mount
 * {@code ClipboardPanel}, {@code SiteCopyWizard},
 * {@code SubfolderCopyWizard}, {@code DependencyViewer}, and
 * {@code RelationshipsView} with the same testids the retired
 * <code>us7AdvancedModern.jsp</code> pilot mounted (#8173, child of #4530;
 * pilot bookmarks 301 to this SPA entry). The viewer tests stub the
 * consolidated <code>/summary</code> endpoint for determinism (same
 * payload contract as the pilot) and every dimension row renders a server
 * count (never the pre-US8 <code>"—"</code> placeholder or the
 * <code>client-side-preview</code> banner, both removed by US8). The Vitest
 * suites cover the structural surface.</p>
 *
 * <p>One <code>test()</code> per capability-matrix dimension where the
 * smoke wiring applies; vitest + Playwright list is the union of the
 * SC-011 evidence. The shell list/tree is stubbed hermetically
 * (synthetic items under a discovered real site path); the viewers use the
 * stubbed summary + edges so no server round-trip fires for the synthetic
 * ids (no exception-mapper noise in server.log). The true live round-trip
 * is covered by <code>us8-dependency.spec.js</code> against real content.</p>
 *
 * <p>Run from <code>modules/perc-qa-automation/frontend</code>:</p>
 * <pre>
 *   npm test -- tests/us7-advanced.spec.js
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const {
  TEST_IDS,
  explorerSpaUrl,
  openViewMenu,
  openContentMenu,
} = require("./helpers/explorer-menu-bar");

/**
 * Deterministic US8 consolidated-summary payload (mirrors the
 * `fetchNodeSummary` Vitest shape in
 * `WebUI/src/test/ts/contentExplorer/relationshipsApi.test.ts`).
 * Row text derived from `dependencyModel.composeFromServerSummary`:
 * outgoing "3 translation", incoming "1 translation", taxonomy "2 nodes",
 * local "2 local links", reverse "1 translation", total "Known edges: 12"
 * (AA row is host-supplied in the viewer props).
 */
const US7_STUB_SUMMARY = {
  outgoing: { count: 3, byType: [{ type: "translation", count: 3 }] },
  incoming: { count: 1, byType: [{ type: "translation", count: 1 }] },
  taxonomy: { count: 2, nodes: ["/Sites/Demo", "/Sites/Demo/Home"] },
  local: { count: 2, links: [] },
  reverse: { count: 1, byType: [{ type: "translation", count: 1 }] },
};

/** Synthetic items backing the hermetic shell list (parseable GUID-style ids). */
const STUB_CHILDREN = [
  {
    id: "1-101-708",
    name: "Home",
    path: "/Sites/Demo/Home",
    type: "percPage",
    category: "page",
    accessLevel: "WRITE",
    leaf: true,
  },
  {
    id: "1-101-709",
    name: "About",
    path: "/Sites/Demo/About",
    type: "percPage",
    category: "page",
    accessLevel: "WRITE",
    leaf: true,
  },
];

/**
 * Discover a real site name from the live cell (same
 * `path/childFolders/Sites` endpoint the Explorer tree uses). The shell
 * resolves site context server-side, so hermetic suites must browse a
 * real site path — a synthetic path logs a PSPathService ERROR and trips
 * the qa-health server-log gate.
 */
async function discoverFirstSiteName(page) {
  const names = await page.evaluate(async () => {
    const res = await fetch(
      "/Rhythmyx/services/pathmanagement/path/childFolders/Sites",
      { credentials: "same-origin" },
    );
    if (!res.ok) return [];
    const body = await res.json();
    const wrapped = body !== null && typeof body === "object" && "PathItem" in body
      ? body.PathItem
      : body;
    const list = Array.isArray(wrapped) ? wrapped : [wrapped];
    const out = [];
    for (const it of list) {
      const p = it !== null && typeof it === "object" ? String(it.path || "") : "";
      const m = /^\/Sites\/([^/]+)/i.exec(p.trim());
      if (m) out.push(m[1]);
    }
    return out;
  });
  expect(names.length, "QA H2 cell must seed ≥1 site; no soft-skip").toBeGreaterThan(0);
  return names[0];
}

async function stubExplorerList(page, site) {
  const children = STUB_CHILDREN.map((item) => ({
    ...item,
    path: item.path.replace("/Sites/Demo", `/Sites/${site}`),
  }));
  await page.route("**/pathmanagement/path/paginatedFolder**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        PagedItemList: {
          childrenInPage: children,
          childrenCount: children.length,
          startIndex: 0,
        },
      }),
    });
  });
  return children;
}

async function stubRelationshipSummary(page) {
  await page.route(
    "**/rest/content-explorer/relationships/*/summary",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(US7_STUB_SUMMARY),
      });
    },
  );
  // RelationshipsView also loads the edge list on mount; an empty edge
  // set keeps the stubbed suites hermetic (no server round-trip for the
  // synthetic ids, hence no exception-mapper noise in server.log).
  await page.route(
    "**/rest/content-explorer/relationships/*/edges",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: [] }),
      });
    },
  );
}


/** Selection companion stubs: the stub rows carry synthetic ids, so the
 * identity batch + checkout-owner lookups the shell fires on selection
 * must be stubbed (the live backend maps unknown ids to HTTP 500, whose
 * "Failed to load resource" trips console-clean gates and logs a
 * server-side exception — same companion as explorer-checkout-owner). */
async function stubSelectionLookups(page, ids) {
  await page.route("**/rest/explorer/identity/batch", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        ids.map((id) => ({
          id,
          checkoutStatus: "Checked In",
          contentTypeId: 123,
          objectType: 2,
          workflowId: 5,
          communityId: 1001,
        })),
      ),
    });
  });
  await page.route("**/checkout-owner**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        EditorItemLockInfo: { itemName: "Home", checkOutUser: "", currentUser: "Admin" },
      }),
    });
  });
}


/** Template menus for synthetic ids: the live backend 500s unknown ids. */
async function stubTemplateMenus(page) {
  await page.route("**/actions/find/templates/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ActionMenuList: [] }),
    });
  });
}


/** Workflow transitions for synthetic ids: the live backend 500s unknown ids. */
async function stubWorkflowTransitions(page) {
  await page.route("**/itemmanagement/workflow/getTransitions/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemStateTransition: {
          itemId: "708",
          stateName: "Draft",
          transitionTriggers: [],
          commentRequiredTriggers: [],
          assigneeRequiredTriggers: [],
        },
      }),
    });
  });
}

async function openExplorerAtSite(page, site) {
  await page.goto(`${explorerSpaUrl(BASE_URL)}&path=/Sites/${encodeURIComponent(site)}`, {
    waitUntil: "networkidle",
  });
  await expect(page.locator(`[data-testid="${TEST_IDS.shell}"]`)).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="detail-list"]')).toBeVisible({
    timeout: 15_000,
  });
}

/** Click the synthetic page row so selection-dependent panels can mount. */
async function selectStubPage(page, contentId = "1-101-708") {
  const row = page.locator(`[data-testid="detail-row-${contentId}"]`);
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.click();
}

/**
 * Open a menu dropdown idempotently: the bar toggles, so a blind click
 * would close an already-open dropdown. Click once; if the dropdown is
 * not visible, click again. No Escape key (it would dismiss just-opened
 * dialog panels such as subfolder-copy).
 */
async function openMenuDropdown(page, buttonTestId, dropdownTestId) {
  const button = page.locator(`[data-testid="${buttonTestId}"]`);
  const dropdown = page.locator(`[data-testid="${dropdownTestId}"]`);
  await button.click();
  if (!(await dropdown.isVisible())) {
    await button.click();
  }
  await expect(dropdown).toBeVisible({ timeout: 10_000 });
}

/** Open a menu, click a toggle item (dropdown state left as-is). */
async function toggleMenuItem(page, buttonTestId, dropdownTestId, itemTestId) {
  await openMenuDropdown(page, buttonTestId, dropdownTestId);
  await page.locator(`[data-testid="${itemTestId}"]`).click();
}

/** Real site backing the hermetic suites (discovered once per file). */
let cachedSite = null;
/** Site-scoped stub rows for the current file run. */
let stubbedChildren = [];

test.describe("US7 P-Adv — advanced CE (SC-011)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
    if (!cachedSite) {
      await page.goto(explorerSpaUrl(BASE_URL), { waitUntil: "networkidle" });
      cachedSite = await discoverFirstSiteName(page);
    }
    stubbedChildren = await stubExplorerList(page, cachedSite);
    await stubSelectionLookups(page, ["1-101-708", "1-101-709"]);
    await stubWorkflowTransitions(page);
    await stubTemplateMenus(page);
    // Hermetic viewers: the synthetic ids mount with stubs for every test
    // (a real 404 for a synthetic id logs a server-side exception-mapper
    // ERROR; the true live round-trip is covered by us8-dependency.spec.js).
    await stubRelationshipSummary(page);
  });

  test("Explorer shell mounts all five US7 surfaces (clipboard + 2 wizards + 2 views)", async ({
    page,
  }) => {
    await openExplorerAtSite(page, cachedSite);
    await selectStubPage(page);

    await toggleMenuItem(page, "explorer-menu-view", "explorer-menu-view-dropdown", "explorer-toggle-clipboard");
    await expect(page.locator('[data-testid="clipboard-panel"]')).toBeVisible({
      timeout: 15_000,
    });

    await toggleMenuItem(page, "explorer-menu-content", "explorer-menu-content-dropdown", "explorer-content-site-copy");
    await expect(page.locator('[data-testid="site-copy-wizard"]')).toBeVisible({
      timeout: 15_000,
    });

    await toggleMenuItem(page, "explorer-menu-content", "explorer-menu-content-dropdown", "explorer-content-subfolder-copy");
    await expect(
      page.locator('[data-testid="subfolder-copy-wizard"]'),
    ).toBeVisible({ timeout: 15_000 });

    await toggleMenuItem(page, "explorer-menu-view", "explorer-menu-view-dropdown", "explorer-toggle-relationships");
    await expect(
      page.locator('[data-testid="relationships-view"]'),
    ).toBeVisible({ timeout: 15_000 });

    await toggleMenuItem(page, "explorer-menu-view", "explorer-menu-view-dropdown", "explorer-toggle-dependencies");
    await expect(
      page.locator('[data-testid="dependency-viewer"]'),
    ).toBeVisible({ timeout: 15_000 });
  });

  test("Capability-matrix P-Adv — Clipboard copy state pre-populates items list (SC-011 row 1)", async ({
    page,
  }) => {
    await openExplorerAtSite(page, cachedSite);
    // Multi-select both stub rows so the clipboard Add has a selection.
    for (const item of stubbedChildren) {
      const box = page.locator(`[data-testid="detail-select-${item.id}"]`);
      await expect(box).toBeVisible({ timeout: 15_000 });
      await box.check();
    }
    await openViewMenu(page);
    await page.locator('[data-testid="explorer-toggle-clipboard"]').click();
    const panel = page.locator('[data-testid="clipboard-panel"]');
    await expect(panel).toBeVisible({ timeout: 15_000 });
    const addBtn = panel.locator('[data-testid="clipboard-add"]');
    await expect(addBtn).toBeEnabled();
    await addBtn.click();
    await expect(panel.locator('[data-testid="clipboard-size"]')).toContainText(
      "(2)",
    );
    // Both pre-populated rows.
    const rows = panel.locator('[data-testid="clipboard-item-row"]');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText(`/Sites/${cachedSite}/Home`);
  });

  test("Capability-matrix P-Adv — Site Copy wizard renders step 0 source (SC-011 row 2)", async ({
    page,
  }) => {
    await openExplorerAtSite(page, cachedSite);
    await openContentMenu(page);
    await page.locator('[data-testid="explorer-content-site-copy"]').click();
    const wizard = page.locator('[data-testid="site-copy-wizard"]');
    await expect(wizard).toBeVisible({ timeout: 15_000 });
    await expect(
      page.locator('[data-testid="site-copy-step-source"]'),
    ).toBeVisible();
    // #8706: dead Options step removed — 4 steps, not 5.
    await expect(
      page.locator('[data-testid="site-copy-step-count"]'),
    ).toContainText("of 4");
    // SPA seeds the source from the real site context, so Next is
    // enabled (the retired pilot mounted no source and asserted disabled).
    const next = page.locator('[data-testid="site-copy-next"]');
    await expect(next).toBeEnabled();
  });

  test("Capability-matrix P-Adv — Subfolder Copy wizard renders step 0 source (SC-011 row 3)", async ({
    page,
  }) => {
    await openExplorerAtSite(page, cachedSite);
    await openContentMenu(page);
    await page.locator('[data-testid="explorer-content-subfolder-copy"]').click();
    const wizard = page.locator('[data-testid="subfolder-copy-wizard"]');
    await expect(wizard).toBeVisible({ timeout: 15_000 });
    await expect(
      page.locator('[data-testid="subfolder-copy-step-source"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="subfolder-copy-step-count"]'),
    ).toContainText("of 4");
  });

  test("Capability-matrix P-Adv — DependencyViewer renders 5 server-authoritative rows, no banner (SC-011 row 4)", async ({
    page,
  }) => {
    await openExplorerAtSite(page, cachedSite);
    await selectStubPage(page);
    await openViewMenu(page);
    await page.locator('[data-testid="explorer-toggle-dependencies"]').click();
    const viewer = page.locator('[data-testid="dependency-viewer"]');
    await expect(viewer).toBeVisible({ timeout: 15_000 });
    await expect(viewer).toHaveAttribute("data-testid-state", "ok", {
      timeout: 15_000,
    });
    // The 5 server dimensions render counts (AA row needs host-supplied
    // aaLinkCount, absent in the shell mount — the pilot-only AA text is
    // not asserted here).
    for (const dim of [
      "outgoing",
      "incoming",
      "taxonomy",
      "local",
      "reverse",
    ]) {
      const row = page.locator(`[data-testid="dependency-row-${dim}"]`);
      await expect(row).toBeVisible();
      await expect(row).not.toContainText("—");
    }
    await expect(
      page.locator('[data-testid="dependency-row-outgoing"]'),
    ).toContainText("3 translation");
    await expect(
      page.locator('[data-testid="dependency-row-incoming"]'),
    ).toContainText("1 translation");
    await expect(
      page.locator('[data-testid="dependency-row-taxonomy"]'),
    ).toContainText("2 nodes");
    await expect(
      page.locator('[data-testid="dependency-row-local"]'),
    ).toContainText("2 local links");
    await expect(
      page.locator('[data-testid="dependency-row-reverse"]'),
    ).toContainText("1 translation");
    // No unknown placeholder and no client-side preview banner (US8 removed both).
    await expect(
      page.locator('[data-testid="dependency-client-side-preview"]'),
    ).toHaveCount(0);
  });

  test("Capability-matrix P-Adv — RelationshipsView shows 4 primary rows + supplementary, no banner (SC-011 row 5)", async ({
    page,
  }) => {
    await openExplorerAtSite(page, cachedSite);
    await selectStubPage(page);
    await openViewMenu(page);
    await page.locator('[data-testid="explorer-toggle-relationships"]').click();
    const viewer = page.locator('[data-testid="relationships-view"]');
    await expect(viewer).toBeVisible({ timeout: 15_000 });
    await expect(viewer).toHaveAttribute("data-testid-state", "ok", {
      timeout: 15_000,
    });
    for (const dim of ["outgoing", "incoming", "taxonomy", "local"]) {
      const row = page.locator(`[data-testid="relationships-row-${dim}"]`);
      await expect(row).toBeVisible();
      await expect(row).not.toContainText("—");
    }
    await expect(
      page.locator('[data-testid="relationships-client-side-preview"]'),
    ).toHaveCount(0);
  });

  test("US7 shell: legacy miller-column Finder chrome is NOT loaded", async ({
    page,
  }) => {
    await openExplorerAtSite(page, cachedSite);
    await expect(page.locator(".perc-mcol")).toHaveCount(0);
  });

  test("axe-core a11y gate — Clipboard panel (T082b)", async ({
    page,
  }) => {
    await openExplorerAtSite(page, cachedSite);
    await selectStubPage(page);
    await openViewMenu(page);
    await page.locator('[data-testid="explorer-toggle-clipboard"]').click();
    await expect(page.locator('[data-testid="clipboard-panel"]')).toBeVisible({
      timeout: 15_000,
    });
    await expectNoSeriousA11yViolations(page, {
      scope: '[data-testid="clipboard-panel"]',
    });
  });
});
