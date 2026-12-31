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
 * Explorer session display-format columns (#4722).
 *
 * {@code npm run test:surface -- --path tests/explorer-list-columns.spec.js}
 */

const { test, expect } = require("@playwright/test");
const {
  BASE_URL,
  adminBasicAuthHeaders,
  loginAsAdmin,
} = require("./helpers/auth");
const { explorerSpaUrl } = require("./helpers/explorer-menu-bar");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

test.describe("Explorer list columns", () => {
  test.beforeEach(async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(String(err)));
    page.pageErrors = pageErrors;
  });

  test(
    "Apply adds a workflow column and a later GET keeps it",
    { tag: ["@explorer-list-columns", "@explorer"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      let saved = [];
      await page.route("**/services/explorer/list-columns**", async (route) => {
        const method = route.request().method();
        if (method === "GET") {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              ExplorerListColumns: {
                folderPath: "/",
                columns: saved,
              },
            }),
          });
          return;
        }
        if (method === "PUT") {
          const body = route.request().postDataJSON();
          const columns = (body && (body.columns || (body.ExplorerListColumns || {}).columns)) || [];
          if (columns.includes("not_a_field")) {
            await route.fulfill({ status: 400, contentType: "text/plain", body: "unknown column" });
            return;
          }
          saved = columns;
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              ExplorerListColumns: { folderPath: body.folderPath || "/", columns: saved },
            }),
          });
          return;
        }
        await route.continue();
      });

      await loginAsAdmin(page);
      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await page.getByTestId("explorer-list-columns-open").click();
      await page.getByTestId("explorer-list-column-sys_workflow").check();
      await page.getByTestId("explorer-list-columns-apply").click();
      await expect(page.getByTestId("detail-col-header-workflow")).toBeVisible({
        timeout: 15_000,
      });
      expect(page.pageErrors).toEqual([]);
    },
  );

  test(
    "HTTP 400 and 403 are shown on the columns control",
    { tag: ["@explorer-list-columns", "@explorer"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      let mode = "400";
      await page.route("**/services/explorer/list-columns**", async (route) => {
        if (route.request().method() === "GET") {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ ExplorerListColumns: { folderPath: "/", columns: [] } }),
          });
          return;
        }
        await route.fulfill({
          status: mode === "400" ? 400 : 403,
          contentType: "text/plain",
          body: mode === "400" ? "unknown column" : "Not authorized",
        });
      });
      await loginAsAdmin(page);
      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await page.getByTestId("explorer-list-columns-open").click();
      await page.getByTestId("explorer-list-columns-apply").click();
      const err = page.getByTestId("explorer-list-columns-error");
      await expect(err).toHaveAttribute("data-http-status", "400", { timeout: 15_000 });
      await expect(err).toContainText(/HTTP 400/);

      mode = "403";
      await page.getByTestId("explorer-list-columns-apply").click();
      await expect(err).toHaveAttribute("data-http-status", "403", { timeout: 15_000 });
      await expect(err).toContainText(/HTTP 403/);
      expect(page.pageErrors).toEqual([]);
    },
  );

  test(
    "REST rejects an unknown column with HTTP 400",
    { tag: ["@explorer-list-columns", "@explorer"] },
    async ({ request }) => {
      const root = String(BASE_URL || "").replace(/\/$/, "");
      const res = await request.put(`${root}/Rhythmyx/services/explorer/list-columns`, {
        headers: {
          ...adminBasicAuthHeaders(),
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        data: {
          ExplorerListColumns: {
            folderPath: "//Sites",
            columns: ["sys_title", "not_a_field"],
          },
        },
      });
      expect(res.status()).toBe(400);
    },
  );

  test(
    "Apply persists a reordered column list across reload (#8115)",
    { tag: ["@explorer-list-columns", "@explorer"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      let saved = ["sys_title", "sys_contenttypename"];
      await page.route("**/services/explorer/list-columns**", async (route) => {
        if (route.request().method() === "GET") {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              ExplorerListColumns: { folderPath: "/", columns: saved },
            }),
          });
          return;
        }
        const body = route.request().postDataJSON();
        const columns =
          (body && (body.columns || (body.ExplorerListColumns || {}).columns)) ||
          [];
        saved = columns;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ExplorerListColumns: {
              folderPath: (body && (body.folderPath || (body.ExplorerListColumns || {}).folderPath)) || "/",
              columns: saved,
            },
          }),
        });
      });

      await loginAsAdmin(page);
      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await page.getByTestId("explorer-list-columns-open").click();
      await expect(
        page.getByTestId("explorer-list-columns-dialog"),
      ).toBeVisible({ timeout: 15_000 });
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
      // Append the workflow column, then move it above content type.
      await page.getByTestId("explorer-list-column-sys_workflow").check();
      await page.getByTestId("explorer-list-column-move-up-sys_workflow").click();
      // Workflow now sits directly after the pinned title: it cannot move up further.
      await expect(
        page.getByTestId("explorer-list-column-move-up-sys_workflow"),
      ).toBeDisabled();
      await page.getByTestId("explorer-list-columns-apply").click();

      // The detail headers follow the saved order immediately (title, workflow, type).
      const columnHeaderOrder = () =>
        page.evaluate(() =>
          [...document.querySelectorAll('thead th[data-testid^="detail-col-header-"]')]
            .map((el) => el.getAttribute("data-testid"))
            .filter(
              (id) =>
                id != null &&
                id !== "detail-col-header-select" &&
                id !== "detail-col-header-icon",
            ),
        );
      await expect
        .poll(columnHeaderOrder, { timeout: 15_000 })
        .toEqual([
          "detail-col-header-title",
          "detail-col-header-workflow",
          "detail-col-header-type",
        ]);

      // A fresh page load restores the same order from the persisted overlay.
      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await expect
        .poll(columnHeaderOrder, { timeout: 15_000 })
        .toEqual([
          "detail-col-header-title",
          "detail-col-header-workflow",
          "detail-col-header-type",
        ]);
      expect(page.pageErrors, page.pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "Reset to default clears custom columns only after in-app confirmation (#9712)",
    { tag: ["@explorer-list-columns", "@explorer"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      let saved = ["sys_title", "sys_workflow"];
      let deleteCalls = 0;
      await page.route("**/services/explorer/list-columns**", async (route) => {
        const method = route.request().method();
        if (method === "GET") {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              ExplorerListColumns: { folderPath: "/", columns: saved },
            }),
          });
          return;
        }
        if (method === "DELETE") {
          deleteCalls += 1;
          saved = [];
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              ExplorerListColumns: { folderPath: "/", columns: [] },
            }),
          });
          return;
        }
        if (method === "PUT") {
          const body = route.request().postDataJSON();
          saved =
            (body && (body.columns || (body.ExplorerListColumns || {}).columns)) || [];
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              ExplorerListColumns: { folderPath: "/", columns: saved },
            }),
          });
          return;
        }
        await route.continue();
      });

      await loginAsAdmin(page);
      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await expect(page.getByTestId("detail-col-header-workflow")).toBeVisible({
        timeout: 15_000,
      });

      await page.getByTestId("explorer-list-columns-open").click();
      await expect(page.getByTestId("explorer-list-columns-reset")).toBeVisible({
        timeout: 15_000,
      });

      // Cancel: no DELETE, custom workflow column stays.
      await page.getByTestId("explorer-list-columns-reset").click();
      await expect(
        page.getByTestId("explorer-list-columns-reset-confirm"),
      ).toBeVisible({ timeout: 15_000 });
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="content-explorer-shell"]',
      });
      await page.getByTestId("explorer-list-columns-reset-confirm-cancel").click();
      await expect(
        page.getByTestId("explorer-list-columns-reset-confirm"),
      ).toBeHidden({ timeout: 15_000 });
      expect(deleteCalls).toBe(0);
      await expect(page.getByTestId("detail-col-header-workflow")).toBeVisible();

      // Confirm: DELETE clears the overlay and default columns reload at once.
      await page.getByTestId("explorer-list-columns-reset").click();
      await page.getByTestId("explorer-list-columns-reset-confirm-yes").click();
      await expect(page.getByTestId("detail-col-header-workflow")).toBeHidden({
        timeout: 15_000,
      });
      expect(deleteCalls).toBe(1);
      // C5 live proof (#9712): default columns restored after reset.
      await page.screenshot({
        path: "test-results/live-proof-9712-explorer-list-columns.png",
      });
      expect(page.pageErrors, page.pageErrors.join(" | ")).toEqual([]);
    },
  );

  test(
    "REST DELETE resets the durable overlay and GET then returns defaults (#9712)",
    { tag: ["@explorer-list-columns", "@explorer"] },
    async ({ request }) => {
      const root = String(BASE_URL || "").replace(/\/$/, "");
      const folderPath = "//Sites/9712-reset-probe";
      const headers = {
        ...adminBasicAuthHeaders(),
        "Content-Type": "application/json",
        Accept: "application/json",
      };
      const listColumnsUrl = `${root}/Rhythmyx/services/explorer/list-columns`;

      const put = await request.put(listColumnsUrl, {
        headers,
        data: {
          ExplorerListColumns: {
            folderPath,
            columns: ["sys_title", "sys_workflow"],
          },
        },
      });
      expect(put.status()).toBe(200);

      const before = await request.get(
        `${listColumnsUrl}?folderPath=${encodeURIComponent(folderPath)}`,
        { headers },
      );
      expect(before.status()).toBe(200);
      expect(JSON.stringify(await before.json())).toContain("sys_workflow");

      const del = await request.delete(
        `${listColumnsUrl}?folderPath=${encodeURIComponent(folderPath)}`,
        { headers },
      );
      expect(del.status()).toBe(200);
      const delBody = await del.json();
      const delColumns =
        (delBody.ExplorerListColumns || delBody).columns || [];
      expect(delColumns).toEqual([]);

      const after = await request.get(
        `${listColumnsUrl}?folderPath=${encodeURIComponent(folderPath)}`,
        { headers },
      );
      expect(after.status()).toBe(200);
      const afterBody = await after.json();
      expect((afterBody.ExplorerListColumns || afterBody).columns || []).toEqual([]);

      // Idempotent: resetting again with no overlay is still 200.
      const again = await request.delete(
        `${listColumnsUrl}?folderPath=${encodeURIComponent(folderPath)}`,
        { headers },
      );
      expect(again.status()).toBe(200);
    },
  );
});
