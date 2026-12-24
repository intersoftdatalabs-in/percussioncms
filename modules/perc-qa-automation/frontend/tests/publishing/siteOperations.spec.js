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
 * PublishingShell site operations (#8956, parent #4530): the site list
 * opens a workspace that co-renders the two read-back panels that had no
 * coverage through this surface — `ItemStagedStatusPanel` (item-id lookup
 * validation, status summary, severity filter) and
 * `SitePublishingHistoryPanel` (per-site history rows, server-side reload
 * params for Days/failures-only, client-side search narrowing, refresh) —
 * plus a stubbed full publish start and Back navigation to the site list.
 *
 * <p>Replaces the retired 49-line US1 smoke whose selectors
 * (`#perc-publishing-root`, `.perc-site-card`, `.perc-publishing-job-started`,
 * "Full Publish") no longer exist on the modern shell. Publish/history/
 * staged-status backends are route-stubbed (same pattern as
 * `publishing-incremental-site.spec.js` / `publish-sites-staged-status.spec.js`)
 * so the spec never starts a real publish job or logs a server ERROR for a
 * fabricated item id on the H2 QA cell; the shell, sites list, and workspace
 * chrome are the live cell.</p>
 *
 * <p>Tags: {@code @publishing} {@code @site-operations}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/publishing/siteOperations.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("../helpers/auth");
const {
  publishingProductUrl,
  isPubServersListUrl,
  mockPublishServer,
  mockIncrementalPublishResponse,
  isKnownPublishConsoleNoise,
} = require("../helpers/publishing-incremental-site");
const {
  TEST_IDS: STAGED_IDS,
  mockStagedStatusLines,
  isStagedStatusUrl,
} = require("../helpers/publish-sites-staged-status");

const TAGS = ["@publishing", "@site-operations"];

const HISTORY_ROWS = [
  {
    jobId: 801,
    siteName: "OpsSite",
    serverName: "prod",
    status: "Completed",
  },
  { jobId: 802, siteName: "OpsSite", serverName: "stage", status: "Failed" },
];

function trackConsole(page) {
  const consoleErrors = [];
  page.on("pageerror", (err) => {
    consoleErrors.push(String(err));
  });
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    // Stubbed (and unrelated CMS) resource failures surface as console
    // errors in Chromium; uncaught page errors still fail the test.
    if (text.startsWith("Failed to load resource:")) {
      return;
    }
    if (!isKnownPublishConsoleNoise(text)) {
      consoleErrors.push(text);
    }
  });
  return consoleErrors;
}

/**
 * Stub the workspace backends. Captures staged-status GETs, history POST
 * bodies, and full-publish GETs so tests can assert the exact requests the
 * panels/buttons issue without touching the live server.
 */
async function stubWorkspaceApis(page, captured) {
  await page.route("**/publishmanagement/servers/**", async (route) => {
    const req = route.request();
    if (req.method() === "GET" && isPubServersListUrl(req.url())) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ PubServer: [mockPublishServer()] }),
      });
      return;
    }
    await route.continue();
  });
  await page.route("**/services/itemmanagement/item/pubhistory/**", async (route) => {
    if (route.request().method() === "GET") {
      captured.stagedGets.push(route.request().url());
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(mockStagedStatusLines()),
    });
  });
  // Sibling workspace panels share the itemId prop: looking up a stubbed
  // staged-status id makes ItemScheduleDatesPanel auto-load
  // getitemdates/<id> and ItemPublishingActionsMenu load
  // publishingActions/<id>. Stub both benignly so fabricated ids never
  // reach the real server (a real getitemdates lookup for a fake id logs
  // a PSItemService NPE ERROR on the H2 cell).
  await page.route("**/itemmanagement/item/getitemdates/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemDates: { itemId: "42", startDate: "", endDate: "", comments: "" },
      }),
    });
  });
  await page.route("**/sitemanage/pubstatus/logs**", async (route) => {
    if (route.request().method() === "POST") {
      captured.historyPosts.push(route.request().postDataJSON());
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(HISTORY_ROWS),
      });
      return;
    }
    await route.continue();
  });
  // Single publish route dispatching by path shape: incremental preview /
  // publish stay on their own stubs, a two-segment
  // publish GET (site segment + server segment) is the full-publish start.
  await page.route("**/sitemanage/publish/**", async (route) => {
    const url = route.request().url();
    const path = new URL(url).pathname;
    if (path.includes("/publish/incremental/content/")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: [], totalCount: 0 }),
      });
      return;
    }
    if (path.includes("/publish/incremental/")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(mockIncrementalPublishResponse()),
      });
      return;
    }
    if (path.includes("/publish/publishingActions/")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({}),
      });
      return;
    }
    if (/\/sitemanage\/publish\/[^/]+\/[^/]+\/?$/.test(path)) {
      captured.fullPublishGets.push(url);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(mockIncrementalPublishResponse()),
      });
      return;
    }
    await route.continue();
  });
  await page.route("**/user/user/current**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ CurrentUser: { name: "Admin", email: "" } }),
    });
  });
}

async function openSiteWorkspace(page) {
  await page.goto(publishingProductUrl(BASE_URL), {
    waitUntil: "domcontentloaded",
  });
  await expect(page.getByTestId("publishing-shell")).toBeVisible({
    timeout: 30000,
  });
  await expect(page.getByTestId("publish-section-sites")).toBeVisible({
    timeout: 30000,
  });
  const siteCard = page.locator('[data-testid^="publish-site-card-"]').first();
  await expect(siteCard).toBeVisible({ timeout: 30000 });
  await siteCard.click();
  await expect(page.getByTestId("publish-site-workspace")).toBeVisible({
    timeout: 30000,
  });
  return page.getByTestId("publish-site-workspace");
}

function freshCaptured() {
  return { stagedGets: [], historyPosts: [], fullPublishGets: [] };
}

test.describe("Unified Publishing UI - Site Operations (#8956)", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test(`site list opens workspace with staged-status and site-history panels ${TAGS.join(" ")}`, async ({
    page,
  }) => {
    const consoleErrors = trackConsole(page);
    const captured = freshCaptured();
    await stubWorkspaceApis(page, captured);

    const workspace = await openSiteWorkspace(page);

    // Both read-back panels co-render on the same workspace (deep in the
    // page: the staged-status panel sits above the history audit panel).
    const staged = workspace.getByTestId(STAGED_IDS.panel);
    await expect(staged).toBeVisible({ timeout: 15000 });
    await staged.scrollIntoViewIfNeeded();
    await expect(staged.getByTestId("item-staged-status-idle")).toBeVisible();
    await expect(staged.getByTestId(STAGED_IDS.input)).toBeVisible();
    await expect(staged.getByTestId(STAGED_IDS.lookup)).toBeVisible();

    const history = page.getByTestId("publish-site-history");
    await expect(history).toBeVisible({ timeout: 15000 });
    await history.scrollIntoViewIfNeeded();
    await expect(page.getByTestId("publish-site-history-row")).toHaveCount(2);
    await expect(
      page.getByTestId("publish-site-history-count"),
    ).toContainText("Showing 2 of 2 history rows");

    await page.screenshot({
      path: "test-results/live-proof-8956-site-operations.png",
    });
    expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
  });

  test(`staged-status panel validates ids, then reads back summary and severity filter ${TAGS.join(" ")}`, async ({
    page,
  }) => {
    const consoleErrors = trackConsole(page);
    const captured = freshCaptured();
    await stubWorkspaceApis(page, captured);

    const workspace = await openSiteWorkspace(page);
    const staged = workspace.getByTestId(STAGED_IDS.panel);
    await expect(staged).toBeVisible({ timeout: 15000 });
    await staged.scrollIntoViewIfNeeded();

    // Validation is client-side: neither an empty id nor an id with
    // characters mapIdParam rejects may issue a pubhistory GET.
    await staged.getByTestId(STAGED_IDS.lookup).click();
    await expect(staged.getByTestId(STAGED_IDS.error)).toContainText(
      "Enter an item id",
    );
    await staged.getByTestId(STAGED_IDS.input).fill("not valid!");
    await staged.getByTestId(STAGED_IDS.lookup).click();
    await expect(staged.getByTestId(STAGED_IDS.error)).toContainText(
      "Invalid item id",
    );
    expect(captured.stagedGets).toEqual([]);

    await staged.getByTestId(STAGED_IDS.input).fill("42");
    await staged.getByTestId(STAGED_IDS.lookup).click();
    await expect(staged.getByTestId(STAGED_IDS.table)).toBeVisible({
      timeout: 15000,
    });
    await expect.poll(() => captured.stagedGets.length).toBeGreaterThanOrEqual(1);
    expect(
      captured.stagedGets.every((url) => isStagedStatusUrl(url)),
    ).toBeTruthy();
    await expect(staged.getByTestId(STAGED_IDS.summary)).toContainText(
      /SUCCESS/,
    );
    await expect(staged.getByTestId(STAGED_IDS.row)).toHaveCount(2);
    await expect(staged.getByTestId(STAGED_IDS.row).first()).toContainText(
      "FTP-Prod",
    );
    await expect(staged.getByTestId(STAGED_IDS.error)).toHaveCount(0);

    // Severity filter narrows the loaded lines client-side (no refetch):
    // the mock carries one SUCCESS and one FAILURE line.
    const stagedGetsBeforeSeverity = captured.stagedGets.length;
    await staged.getByTestId(STAGED_IDS.severity).selectOption("failure");
    await expect(staged.getByTestId(STAGED_IDS.row)).toHaveCount(1);
    expect(captured.stagedGets.length).toBe(stagedGetsBeforeSeverity);
    await staged.getByTestId(STAGED_IDS.severity).selectOption("all");
    await expect(staged.getByTestId(STAGED_IDS.row)).toHaveCount(2);

    expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
  });

  test(`site history Days / failures-only reload server-side, search narrows client-side, refresh re-reads ${TAGS.join(" ")}`, async ({
    page,
  }) => {
    const consoleErrors = trackConsole(page);
    const captured = freshCaptured();
    await stubWorkspaceApis(page, captured);

    await openSiteWorkspace(page);
    await expect(page.getByTestId("publish-site-history-row")).toHaveCount(2, {
      timeout: 15000,
    });

    // Initial POST is scoped to the workspace site with the defaults.
    await expect.poll(() => captured.historyPosts.length).toBeGreaterThanOrEqual(1);
    // POST bodies wrap the request ({ SitePublishLogRequest: {...} },
    // buildLogListRequestBody) — unwrap before asserting server params.
    const unwrap = (body) => body?.SitePublishLogRequest ?? body ?? {};
    const initial = unwrap(captured.historyPosts[captured.historyPosts.length - 1]);
    expect(initial.days).toBe(5);
    expect(initial.maxcount).toBe(20);
    expect(String(initial.siteId ?? "").length).toBeGreaterThan(0);

    // Days change reloads from the server with the new window.
    const afterInitial = captured.historyPosts.length;
    await page.getByTestId("publish-site-history-days").selectOption("10");
    await expect
      .poll(() => captured.historyPosts.length)
      .toBeGreaterThan(afterInitial);
    expect(
      unwrap(captured.historyPosts[captured.historyPosts.length - 1]).days,
    ).toBe(10);

    // Failures-only is a server-side request flag, not a client filter.
    const afterDays = captured.historyPosts.length;
    await page.getByTestId("publish-site-history-failures").check();
    await expect
      .poll(() => captured.historyPosts.length)
      .toBeGreaterThan(afterDays);
    expect(
      unwrap(captured.historyPosts[captured.historyPosts.length - 1])
        .showOnlyFailures,
    ).toBe(true);

    // Search narrows the already-loaded rows: no new POST is issued.
    const afterFailures = captured.historyPosts.length;
    await page.getByTestId("publish-site-history-query").fill("no-such-server-zzz");
    await expect(
      page.getByTestId("publish-site-history-empty-filtered"),
    ).toBeVisible({ timeout: 15000 });
    expect(captured.historyPosts.length).toBe(afterFailures);
    await page.getByTestId("publish-site-history-query").fill("");
    await expect(page.getByTestId("publish-site-history-row")).toHaveCount(2);

    // Refresh re-reads history from the server.
    await page.getByTestId("publish-site-history-refresh").click();
    await expect
      .poll(() => captured.historyPosts.length)
      .toBeGreaterThan(afterFailures);

    expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
  });

  test(`full publish starts (stubbed) and Back returns to the site list ${TAGS.join(" ")}`, async ({
    page,
  }) => {
    const consoleErrors = trackConsole(page);
    const captured = freshCaptured();
    await stubWorkspaceApis(page, captured);

    const workspace = await openSiteWorkspace(page);

    // The Full button carries no data-testid yet; the en-US chrome label
    // is the stable accessible name ("Full", PUBLISH_FULL).
    const fullPublish = workspace.getByRole("button", {
      name: "Full",
      exact: true,
    });
    await expect(fullPublish).toBeEnabled({ timeout: 15000 });
    await fullPublish.click();

    await expect(page.getByTestId("publish-action-message")).toContainText(
      /Publish Request/,
      { timeout: 15000 },
    );
    expect(captured.fullPublishGets).toHaveLength(1);
    expect(captured.fullPublishGets[0]).toMatch(
      /\/sitemanage\/publish\/[^/]+\/[^/]+\/?($|\?)/,
    );
    expect(captured.fullPublishGets[0]).not.toContain("/incremental/");

    await workspace
      .getByRole("button", { name: "Back", exact: true })
      .click();
    await expect(page.getByTestId("publish-section-sites")).toBeVisible({
      timeout: 15000,
    });
    await expect(page.getByTestId("publish-site-workspace")).toHaveCount(0);

    expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
  });
});
