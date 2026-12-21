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
 * Developer Problems panel live design validation (#8119 / parent #1690).
 *
 * Admin opens Developer → Problems and sees the live server-side validation
 * list (templates, slots, content types, workflows, extensions, action menus,
 * pipelines). Severity + object-type filters narrow server-side; Re-scan
 * refreshes. Navigate-to-source opens the peer Developer tab when present;
 * Open source on a row with a known object deep-links into the peer editor
 * (detail opens) or surfaces a missing-object notice (#8179). Read-only — no
 * save/write chrome. No synthetic FIXTURE rows.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… TEST_DB_TYPE=h2 \
 *     TEST_PRODUCT=cms \
 *     npm run test:surface -- --path tests/developer-problems-panel.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL, adminBasicAuthHeaders } = require("./helpers/auth");
const { catalogRowsSelector } = require("./helpers/developer-catalog-selectors");
const {
  TEST_IDS,
  SAFE_ID_RE,
  developerProblemsUrl,
  developerProblemsRestUrl,
  unwrapDesignProblems,
  unexpectedConsoleErrors,
} = require("./helpers/developer-problems-surface");

function attachConsoleGuards(page) {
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
  return { pageErrors, consoleErrors };
}

test.describe("Developer Problems panel (#8119 / #1690)", () => {
  test(
    "REST: GET /services/problems returns live validation (no FIXTURE row)",
    { tag: ["@developer", "@problems", "@validation"] },
    async ({ request }) => {
      test.setTimeout(30_000);
      const headers = {
        ...adminBasicAuthHeaders(),
        Accept: "application/json",
      };
      const url = developerProblemsRestUrl(BASE_URL);
      const res = await request.get(url, { headers });
      expect(
        res.status(),
        `GET ${url} must be 2xx (Problems REST #8119; was ${res.status()})`,
      ).toBeGreaterThanOrEqual(200);
      expect(res.status(), `GET ${url} must not be error`).toBeLessThan(300);

      const body = await res.json();
      const problems = unwrapDesignProblems(body);
      for (const p of problems) {
        expect(p.id).toMatch(SAFE_ID_RE);
        expect(String(p.code || "")).not.toBe("FIXTURE");
      }
      const raw = JSON.stringify(body);
      expect(raw.includes("jdbc:"), "catalog must not echo JDBC URL").toBe(false);
      expect(raw.includes(".."), "catalog must not echo parent traversal").toBe(false);
    },
  );

  test(
    "REST: severity and domain filters narrow server-side",
    { tag: ["@developer", "@problems", "@validation"] },
    async ({ request }) => {
      test.setTimeout(30_000);
      const headers = {
        ...adminBasicAuthHeaders(),
        Accept: "application/json",
      };
      for (const filter of [{ severity: "ERROR" }, { domain: "templates" }]) {
        const url = developerProblemsRestUrl(BASE_URL, filter);
        const res = await request.get(url, { headers });
        expect(res.status(), `GET ${url} must be 2xx`).toBeGreaterThanOrEqual(200);
        expect(res.status()).toBeLessThan(300);
        const problems = unwrapDesignProblems(await res.json());
        for (const p of problems) {
          if (filter.severity) {
            expect(String(p.severity || "").toUpperCase()).toBe("ERROR");
          }
          if (filter.domain) {
            expect(String(p.objectType || "").toLowerCase()).toBe("templates");
          }
        }
      }
    },
  );

  test(
    "REST: unsafe fixture token is 400",
    { tag: ["@developer", "@problems", "@validation"] },
    async ({ request }) => {
      test.setTimeout(30_000);
      const headers = {
        ...adminBasicAuthHeaders(),
        Accept: "application/json",
      };
      const url = `${developerProblemsRestUrl(BASE_URL)}?fixture=..%2Fetc`;
      const res = await request.get(url, { headers });
      expect(res.status(), `GET ${url} must be 400 for unsafe fixture`).toBe(400);
      const text = await res.text();
      expect(text.toLowerCase().includes("jdbc:")).toBe(false);
      expect(text.includes("..")).toBe(false);
    },
  );

  test(
    "Admin sees filters, refresh, and live problems (or empty) with navigation",
    { tag: ["@developer", "@problems", "@validation"] },
    async ({ page }) => {
      test.setTimeout(120_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);

      await loginAsAdmin(page);
      await page.goto(developerProblemsUrl(BASE_URL), {
        waitUntil: "domcontentloaded",
      });

      await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator(`[data-testid="${TEST_IDS.tab}"]`)).toBeVisible({
        timeout: 15_000,
      });

      const error = page.locator(`[data-testid="${TEST_IDS.error}"]`);
      const table = page.locator(`[data-testid="${TEST_IDS.table}"]`);
      const empty = page.locator(`[data-testid="${TEST_IDS.empty}"]`);

      await expect(table.or(empty).or(error).first()).toBeVisible({
        timeout: 30_000,
      });

      if (await error.isVisible()) {
        throw new Error(`Problems catalog error: ${(await error.innerText()).trim()}`);
      }

      await expect(page.locator(`[data-testid="${TEST_IDS.filters}"]`)).toBeVisible();
      await expect(page.locator(`[data-testid="${TEST_IDS.severityFilter}"]`)).toBeVisible();
      await expect(page.locator(`[data-testid="${TEST_IDS.domainFilter}"]`)).toBeVisible();
      await expect(page.locator(`[data-testid="${TEST_IDS.refresh}"]`)).toBeVisible();
      await page.screenshot({ path: `test-results/live-proof-8119-problems.png` });

      if (await empty.isVisible()) {
        // Live scan clean on this cell — filters + refresh still prove the surface.
        // load() does not reset rows to null, so developer-prob-empty stays
        // visible during the re-fetch: pair the click with the refresh
        // GET /services/problems response, otherwise the terminal-state wait
        // below resolves before the re-scan completes (vacuous refresh wait).
        const rescanResponse = page.waitForResponse(
          (res) =>
            res.url().includes("/services/problems") &&
            res.request().method() === "GET",
          { timeout: 30_000 },
        );
        await page.locator(`[data-testid="${TEST_IDS.refresh}"]`).click();
        const rescan = await rescanResponse;
        expect(
          rescan.status(),
          `Re-scan GET /services/problems must be 2xx (was ${rescan.status()})`,
        ).toBeLessThan(300);
        await expect(error).toHaveCount(0);
        await expect(table.or(empty).first()).toBeVisible({ timeout: 30_000 });
      } else {
        await expect(page.locator(`[data-testid="${TEST_IDS.table}"]`)).toBeVisible();
        const rows = page.locator(catalogRowsSelector(TEST_IDS.row));
        await expect(rows.first()).toBeVisible({ timeout: 15_000 });
        const rowProblems = await unwrapDesignProblemsFromPage(page);
        expect(
          rowProblems.length,
          "problems table must expose rows for field validation",
        ).toBeGreaterThan(0);
        for (const p of rowProblems) {
          expect(p.id).toMatch(SAFE_ID_RE);
          expect(p.id).not.toBe("FIXTURE");
          expect(["ERROR", "WARNING"]).toContain(
            String(p.severity || "").toUpperCase(),
          );
          expect(String(p.message || "").trim().length).toBeGreaterThan(0);
          expect(String(p.message || "")).not.toContain("FIXTURE");
        }
        const navigate = page.locator(`[data-testid="${TEST_IDS.navigate}"]`).first();
        if (await navigate.isVisible()) {
          const section = await navigate.getAttribute("data-prob-navigate");
          expect(section).toBeTruthy();
          // #8179: Open source carries the offending object id when the
          // server knows it. Clicking must deep-link into the peer editor
          // (detail opens) or surface the missing-object notice — never a
          // silent section-level dump when an object was named.
          const navigatedObject = ((await navigate.getAttribute("data-prob-object")) || "").trim();
          await navigate.click();
          await expect(page.locator(`[data-testid="tab-developer-${section}"]`)).toHaveAttribute(
            "aria-selected",
            "true",
            { timeout: 15_000 },
          );
          if (navigatedObject) {
            const targetNotice = page.locator(
              `[data-testid="${TEST_IDS.targetNotice}"]`,
            );
            // Scope to the peer tabpanel: the shell context rail renders a
            // developer-detail-title heading that would otherwise match.
            const detailTitle = page.locator(
              `[data-testid="panel-developer-${section}"] [data-testid$="-detail-title"]`,
            );
            await expect(targetNotice.or(detailTitle).first()).toBeVisible({
              timeout: 30_000,
            });
          }
        }
      }

      await expect(page.locator('[data-testid="developer-prob-save"]')).toHaveCount(0);

      expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
      expect(
        unexpectedConsoleErrors(consoleErrors),
        `console error: ${unexpectedConsoleErrors(consoleErrors).join(" | ")}`,
      ).toEqual([]);
    },
  );

  test(
    "filters narrow via server query, rows sort ERROR-first, and scan errors recover",
    { tag: ["@developer", "@problems", "@validation"] },
    async ({ page }) => {
      test.setTimeout(120_000);
      const { pageErrors, consoleErrors } = attachConsoleGuards(page);
      await loginAsAdmin(page);

      const samples = [
        {
          id: "warn-slot-a",
          severity: "WARNING",
          code: "WARN_A",
          message: "Warning row A",
          objectType: "slots",
          objectName: "slotA",
          location: "slots",
        },
        {
          id: "err-tmpl-b",
          severity: "ERROR",
          code: "ERR_B",
          message: "Error row B",
          objectType: "templates",
          objectName: "templateB",
          location: "templates",
        },
      ];
      let mode = "list";
      const requestedQueries = [];
      const problemsPattern = /\/services\/problems(?:\?.*)?$/;
      await page.route(problemsPattern, async (route) => {
        if (route.request().method() !== "GET") {
          await route.continue();
          return;
        }
        const url = new URL(route.request().url());
        requestedQueries.push(url.searchParams.toString());
        if (mode === "error") {
          await route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ message: "problems scan offline" }),
          });
          return;
        }
        if (mode === "empty") {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify([]),
          });
          return;
        }
        const severity = url.searchParams.get("severity");
        const domain = url.searchParams.get("domain");
        let rows = samples;
        if (severity) rows = rows.filter((r) => r.severity === severity);
        if (domain) rows = rows.filter((r) => r.objectType === domain);
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(rows),
        });
      });

      await page.goto(developerProblemsUrl(BASE_URL), {
        waitUntil: "domcontentloaded",
      });
      await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator(`[data-testid="${TEST_IDS.panel}"]`)).toBeVisible({
        timeout: 30_000,
      });
      const rows = page.locator(catalogRowsSelector(TEST_IDS.row));
      await expect(rows).toHaveCount(2, { timeout: 30_000 });
      // Response arrives WARNING first; the panel sorts ERROR first client-side.
      await expect(rows.nth(0)).toHaveAttribute("data-prob-id", "err-tmpl-b");
      await expect(rows.nth(0)).toHaveAttribute("data-prob-severity", "ERROR");
      await expect(rows.nth(1)).toHaveAttribute("data-prob-id", "warn-slot-a");
      await expect(rows.nth(1)).toHaveAttribute("data-prob-severity", "WARNING");

      const waitProblems = (predicate) =>
        page.waitForResponse(
          (res) =>
            res.url().includes("/services/problems") &&
            predicate(new URL(res.url())),
          { timeout: 30_000 },
        );

      await page
        .locator(`[data-testid="${TEST_IDS.severityFilter}"]`)
        .selectOption("ERROR");
      const severityWait = waitProblems(
        (u) => u.searchParams.get("severity") === "ERROR",
      );
      await page.locator(`[data-testid="${TEST_IDS.refresh}"]`).click();
      await severityWait;
      await expect(rows).toHaveCount(1, { timeout: 30_000 });
      await expect(rows.first()).toHaveAttribute("data-prob-id", "err-tmpl-b");
      await expect(rows.first()).toHaveAttribute("data-prob-severity", "ERROR");

      await page
        .locator(`[data-testid="${TEST_IDS.domainFilter}"]`)
        .selectOption("templates");
      const domainWait = waitProblems(
        (u) =>
          u.searchParams.get("severity") === "ERROR" &&
          u.searchParams.get("domain") === "templates",
      );
      await page.locator(`[data-testid="${TEST_IDS.refresh}"]`).click();
      await domainWait;
      await expect(rows).toHaveCount(1, { timeout: 30_000 });
      await expect(rows.first()).toHaveAttribute("data-prob-domain", "templates");
      expect(
        requestedQueries.some(
          (q) => q.includes("severity=ERROR") && q.includes("domain=templates"),
        ),
      ).toBeTruthy();
      await page.screenshot({
        path: "test-results/live-proof-8737-problems-filtered.png",
      });

      mode = "error";
      const errorWait = waitProblems(() => true);
      await page.locator(`[data-testid="${TEST_IDS.refresh}"]`).click();
      await errorWait;
      const error = page.locator(`[data-testid="${TEST_IDS.error}"]`);
      await expect(error).toBeVisible({ timeout: 30_000 });
      expect((await error.innerText()).trim().length).toBeGreaterThan(0);
      // Filters and Re-scan stay mounted for in-panel recovery.
      await expect(page.locator(`[data-testid="${TEST_IDS.filters}"]`)).toBeVisible();
      await expect(page.locator(`[data-testid="${TEST_IDS.severityFilter}"]`)).toBeVisible();

      mode = "empty";
      const emptyWait = waitProblems(() => true);
      await page.locator(`[data-testid="${TEST_IDS.refresh}"]`).click();
      await emptyWait;
      await expect(page.locator(`[data-testid="${TEST_IDS.empty}"]`)).toBeVisible({
        timeout: 30_000,
      });
      await expect(error).toHaveCount(0);
      await page.unroute(problemsPattern);

      expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
      expect(
        unexpectedConsoleErrors(consoleErrors),
        `console error: ${unexpectedConsoleErrors(consoleErrors).join(" | ")}`,
      ).toEqual([]);
    },
  );
});

async function unwrapDesignProblemsFromPage(page) {
  // Rows render indexed testids developer-prob-row-0..N (CatalogTable.tsx);
  // the bare [data-testid="developer-prob-row"] never matches.
  const rows = page.locator(catalogRowsSelector(TEST_IDS.row));
  const count = await rows.count();
  const out = [];
  for (let i = 0; i < count; i++) {
    const row = rows.nth(i);
    const id = (await row.getAttribute("data-prob-id")) || "";
    const severity = (await row.getAttribute("data-prob-severity")) || "";
    const objectType = (await row.getAttribute("data-prob-domain")) || "";
    let message = "";
    try {
      message = (
        (await row.locator('[data-testid="developer-prob-message"]').innerText()) || ""
      ).trim();
    } catch {
      message = "";
    }
    out.push({ id, severity, objectType, message });
  }
  return out;
}
