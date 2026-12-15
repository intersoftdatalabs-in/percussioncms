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
 * Playwright spec: US8 dependency API surface (T095) — 8.2 parity gate evidence.
 *
 * <p>Drives the {@code DependencyViewer} / {@code RelationshipsView} inside
 * the Explorer SPA shell ({@code spa.jsp?entry=explorer} view toggles).
 * The retired <code>us7AdvancedModern.jsp</code> pilot mounted both viewers
 * with a parseable pilot item plus <code>aaLinkCount: 3</code> (#8173, child
 * of #4530; pilot bookmarks 301 to this SPA entry). The deterministic tests
 * stub the consolidated
 * <code>/rest/content-explorer/relationships/{id}/summary</code> endpoint
 * with a server-authoritative payload and assert all server dimensions
 * render counts — never the pre-US8 <code>"—"</code> placeholder and never
 * the removed <code>client-side-preview</code> banner. The live test drops
 * the summary stub so the React components perform a real server round-trip
 * against real content id <code>1</code> and strictly asserts
 * <code>data-testid-state="ok"</code> plus non-placeholder
 * <code>dependency-row-*</code> dimension rows (never <code>"—"</code>) with
 * no legacy banner, and verifies the live <code>…/details/</code> endpoint
 * returns the <code>PSDependencyDetailList</code> envelope. The drill-down
 * block (#8114) stubs
 * <code>…/details/{dimension}</code> and asserts expanding a dimension
 * lists item rows (title, path, type, state) with working Open (editor
 * popup) / Reveal (folder navigation), plus the 403 notice.</p>
 *
 * <p>The shell list/tree is stubbed hermetically (synthetic items under
 * <code>/Sites/&lt;real-site&gt;</code>) for the deterministic suites so no server
 * round-trip fires for the synthetic ids (no exception-mapper noise in
 * server.log).</p>
 *
 * <p>Run from <code>modules/perc-qa-automation/frontend</code>:</p>
 * <pre>
 *   npm test -- tests/us8-dependency.spec.js
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const {
  attachConsoleCleanGate,
  formatHttp5xxHits,
} = require("./helpers/architecture-legacy-redirect");
const {
  TEST_IDS,
  explorerSpaUrl,
  openViewMenu,
} = require("./helpers/explorer-menu-bar");

/** Server-authoritative stub (same contract as `us7-advanced.spec.js`). */
const US8_STUB_SUMMARY = {
  outgoing: { count: 3, byType: [{ type: "translation", count: 3 }] },
  incoming: { count: 1, byType: [{ type: "translation", count: 1 }] },
  taxonomy: { count: 2, nodes: ["/Sites/Demo", "/Sites/Demo/Home"] },
  local: { count: 2, links: [] },
  reverse: { count: 1, byType: [{ type: "translation", count: 1 }] },
};

/** Item-level drill-down stub (#8114): `GET …/details/{dimension}` rows. */
function stubDetailsBody(site) {
  return {
    PSDependencyDetailList: {
      items: [
        {
          dimension: "outgoing",
          contentId: 901,
          title: "Child Page",
          path: `/Sites/${site}/Child`,
          type: "percPage",
          state: "Draft",
        },
        {
          dimension: "outgoing",
          contentId: 902,
          title: "Logo Asset",
          path: "/Assets/Logo",
          type: "percAsset",
          state: "Live",
        },
      ],
    },
  };
}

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

/** Real site backing the hermetic suites (discovered once per file). */
let cachedSite = null;

async function stubExplorerList(page, site, rows = STUB_CHILDREN) {
  const children = rows.map((item) => ({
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
}

async function stubRelationshipSummary(page) {
  await page.route(
    "**/rest/content-explorer/relationships/*/summary",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(US8_STUB_SUMMARY),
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

async function stubDependencyDetails(page, site, status = 200, body = null) {
  const payload = body === null ? stubDetailsBody(site) : body;
  await page.route(
    "**/rest/content-explorer/relationships/*/details/*",
    async (route) => {
      await route.fulfill({
        status,
        contentType: "application/json",
        body: typeof payload === "string" ? payload : JSON.stringify(payload),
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

/** Click a stub page row so the relationship panels can mount. */
async function selectStubPage(page, contentId = "1-101-708") {
  const row = page.locator(`[data-testid="detail-row-${contentId}"]`);
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.click();
}

async function openDependencies(page) {
  await openViewMenu(page);
  await page.locator('[data-testid="explorer-toggle-dependencies"]').click();
  const viewer = page.locator('[data-testid="dependency-viewer"]');
  await expect(viewer).toBeVisible({ timeout: 15_000 });
  return viewer;
}

async function openRelationships(page) {
  await openViewMenu(page);
  await page.locator('[data-testid="explorer-toggle-relationships"]').click();
  const viewer = page.locator('[data-testid="relationships-view"]');
  await expect(viewer).toBeVisible({ timeout: 15_000 });
  return viewer;
}

test.describe("US8 dependency API surface (T095)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
    if (!cachedSite) {
      await page.goto(explorerSpaUrl(BASE_URL), { waitUntil: "networkidle" });
      cachedSite = await discoverFirstSiteName(page);
    }
    await stubExplorerList(page, cachedSite);
    await stubSelectionLookups(page, ["1-101-708", "1-101-709", "1"]);
    await stubWorkflowTransitions(page);
    await stubTemplateMenus(page);
  });

  test("DependencyViewer renders all server dimensions authoritatively, no banner", async ({
    page,
  }) => {

    await stubRelationshipSummary(page);
    await openExplorerAtSite(page, cachedSite);
    await selectStubPage(page);
    const viewer = await openDependencies(page);
    await expect(viewer).toHaveAttribute("data-testid-state", "ok", {
      timeout: 15_000,
    });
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
      page.locator('[data-testid="dependency-client-side-preview"]'),
    ).toHaveCount(0);
    await expectNoSeriousA11yViolations(page, {
      scope: '[data-testid="dependency-viewer"]',
    });
  });

  test("RelationshipsView renders primary rows authoritatively, no banner", async ({
    page,
  }) => {

    await stubRelationshipSummary(page);
    await openExplorerAtSite(page, cachedSite);
    await selectStubPage(page);
    const viewer = await openRelationships(page);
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
    await expectNoSeriousA11yViolations(page, {
      scope: '[data-testid="relationships-view"]',
    });
  });

  test("live server round-trip renders server counts, no legacy banner", async ({
    page,
  }) => {
    // No summary stub: the stub list serves the pilot-proven real id 1
    // (fresh H2: zero counts) while the viewers call the real consolidated
    // summary endpoint — the true client ↔ server wire contract, including
    // the @JsonRootName envelope the JAX-RS resource emits.
    await stubExplorerList(page, cachedSite, [
      {
        id: "1",
        name: "Home",
        path: `/Sites/${cachedSite}/Home`,
        type: "percPage",
        category: "page",
        accessLevel: "WRITE",
        leaf: true,
      },
    ]);
    await openExplorerAtSite(page, cachedSite);
    await selectStubPage(page, "1");
    const viewer = await openDependencies(page);
    await expect(viewer).toHaveAttribute("data-testid-state", "ok", {
      timeout: 30_000,
    });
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
      page.locator('[data-testid="dependency-client-side-preview"]'),
    ).toHaveCount(0);
    await expect(
      page.locator('[data-testid="relationships-client-side-preview"]'),
    ).toHaveCount(0);
    // Live wire proof for the #8114 drill-down endpoint on the same id:
    // 200 with the PSDependencyDetailList envelope (an empty graph on a
    // fresh H2 install serializes as {"PSDependencyDetailList":""} —
    // Jettison BadgerFish, not an error).
    const detailsRes = await page.request.get(
      `${BASE_URL}/Rhythmyx/rest/content-explorer/relationships/1/details/outgoing`,
    );
    expect(detailsRes.status()).toBe(200);
    const detailsBody = await detailsRes.json();
    expect(
      detailsBody !== null &&
        typeof detailsBody === "object" &&
        "PSDependencyDetailList" in detailsBody,
    ).toBe(true);
  });
});

test.describe("US8 dependency drill-down (#8114)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
    if (!cachedSite) {
      await page.goto(explorerSpaUrl(BASE_URL), { waitUntil: "networkidle" });
      cachedSite = await discoverFirstSiteName(page);
    }
    await stubExplorerList(page, cachedSite);
    await stubSelectionLookups(page, ["1-101-708", "1-101-709", "1"]);
    await stubWorkflowTransitions(page);
    await stubTemplateMenus(page);
  });

  test("expanding a dimension lists item rows with Open and Reveal", async ({
    page,
  }) => {
    const consoleGate = attachConsoleCleanGate(page);

    await stubRelationshipSummary(page);
    await stubDependencyDetails(page, cachedSite);
    await openExplorerAtSite(page, cachedSite);
    await selectStubPage(page);
    const viewer = await openDependencies(page);
    await expect(viewer).toHaveAttribute("data-testid-state", "ok", {
      timeout: 15_000,
    });
    // Expanding a dimension lists the stubbed rows.
    await page.locator('[data-testid="dependency-details-toggle-outgoing"]').click();
    const list = page.locator('[data-testid="dependency-details-outgoing"]');
    await expect(list).toBeVisible({ timeout: 15_000 });
    const first = page.locator('[data-testid="dependency-detail-outgoing-row-901"]');
    await expect(first).toBeVisible();
    await expect(first).toContainText("Child Page");
    await expect(first).toContainText(`/Sites/${cachedSite}/Child`);
    await expect(first).toContainText("percPage");
    await expect(first).toContainText("Draft");
    // Open launches the SPA editor popup for the picked content id.
    const popupPromise = page.waitForEvent("popup", { timeout: 20_000 });
    await page
      .locator('[data-testid="dependency-detail-outgoing-open-901"]')
      .click();
    const popup = await popupPromise;
    await popup.waitForLoadState("domcontentloaded");
    expect(popup.url()).toContain("entry=editor");
    await popup.close();
    // Reveal navigates the shell to the row's parent folder: the selection
    // item clears so the dependencies panel swaps to its select-item hint.
    await page
      .locator('[data-testid="dependency-detail-outgoing-reveal-901"]')
      .click();
    await expect(
      page.locator('[data-testid="explorer-dependencies-hint"]'),
    ).toBeVisible({ timeout: 15_000 });
    // #8162: detail testids carry the dimension, so two expanded
    // dimensions that share an item stay uniquely addressable (strict mode).
    // Re-select the stub row first: Reveal cleared the item selection, so
    // the dependencies panel is on its select-item hint until then (the
    // view toggle is still on, so the viewer remounts on re-select with
    // collapsed dimensions — expand both again for the strict-mode check).
    await selectStubPage(page);
    await expect(
      page.locator('[data-testid="dependency-viewer"]'),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.locator('[data-testid="dependency-viewer"]'),
    ).toHaveAttribute("data-testid-state", "ok", { timeout: 15_000 });
    await page.locator('[data-testid="dependency-details-toggle-outgoing"]').click();
    await expect(
      page.locator('[data-testid="dependency-details-outgoing"]'),
    ).toBeVisible({ timeout: 15_000 });
    await page.locator('[data-testid="dependency-details-toggle-incoming"]').click();
    await expect(
      page.locator('[data-testid="dependency-details-incoming"]'),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.locator('[data-testid="dependency-detail-outgoing-row-901"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('[data-testid="dependency-detail-incoming-row-901"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="dependency-detail-incoming-open-901"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="dependency-detail-row-901"]'),
    ).toHaveCount(0);
    // C5 console-clean gate for the C5 proof run (#8162): no page errors,
    // no console.error noise while both scoped dimensions are expanded.
    expect(consoleGate.pageErrors, "page errors").toEqual([]);
    expect(consoleGate.consoleErrors, "console errors").toEqual([]);
    expect(
      formatHttp5xxHits(consoleGate.http5xx),
      "HTTP 5xx during drill-down (do not allowlist 500)",
    ).toEqual([]);
    await expectNoSeriousA11yViolations(page, {
      scope: '[data-testid="dependency-viewer"]',
    });
  });

  test("details 403 renders the no-permission notice", async ({ page }) => {

    await stubRelationshipSummary(page);
    await stubDependencyDetails(page, cachedSite, 403, "denied");
    await openExplorerAtSite(page, cachedSite);
    await selectStubPage(page);
    const viewer = await openDependencies(page);
    await expect(viewer).toHaveAttribute("data-testid-state", "ok", {
      timeout: 15_000,
    });
    await page.locator('[data-testid="dependency-details-toggle-outgoing"]').click();
    await expect(
      page.locator('[data-testid="dependency-details-outgoing-auth"]'),
    ).toBeVisible({ timeout: 15_000 });
  });
});
