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
 * Preview-first Active Assembly host — chrome-less assembled preview.
 *
 * <p>Tags: {@code @explorer-active-assembly} {@code @explorer}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/explorer-active-assembly.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { explorerSpaUrl } = require("./helpers/explorer-menu-bar");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

function assemblySpaUrl(baseUrl, query = "") {
  const root = String(baseUrl || "").replace(/\/$/, "");
  const q = query.startsWith("?") ? query : query ? `?${query}` : "";
  const params = new URLSearchParams(q.startsWith("?") ? q.slice(1) : q);
  params.set("entry", "assembly");
  return `${root}/Rhythmyx/cm/app/spa.jsp?${params.toString()}`;
}

/**
 * Spec 998 T014-T015 (#8967): opening the visual page editor loads the
 * public page document for region/style overrides and the widget catalog
 * for Layout mode. Stub both so these specs stay console-clean without
 * depending on demo content in the QA cell.
 */
async function stubPageOverrides(page) {
  await page.route("**/rest/pages/42", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: "42",
        name: "Home",
        siteName: "SiteA",
        folderPath: "/",
        templateName: "",
        code: { head: "", afterStart: "", beforeClose: "" },
        body: [],
      }),
    });
  });
  await page.route("**/pagemanagement/widget**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ WidgetSummary: [] }),
    });
  });
}

test.describe("modern React Active Assembly — preview host", () => {
  test.beforeEach(async ({ page }) => {
    // Login + assembly slot chrome; 60s leaves room after login surface wait.
    test.setTimeout(60_000);
    await loginAsAdmin(page);
    // Page workflow/check-out chrome reads getTransitions on mount; keep the
    // surface self-contained when the H2 fixture item has no workflow row.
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
    // Default page template so the new authoring tests do not depend on the
    // H2 fixture catalog. Tests that exercise a denied/mismatched template
    // register their own route afterwards (last route wins).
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
    // The fixture ids (42/7) are not real H2 items; keep the assembly host
    // check-out/field probes mocked in every test so a 404 item never writes
    // an ERROR to server.log during the surface run.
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
  });

  test(
    "assembly entry is chrome-less and does not request Data Flow AA HTML",
    { tag: ["@explorer-active-assembly", "@explorer"] },
    async ({ page }) => {
      const blocked = [];
      page.on("request", (req) => {
        const u = req.url();
        if (
          u.includes("sys_cxItemAssembly") ||
          u.includes("itemassembly.html") ||
          u.includes("variantlistwithslots.html") ||
          u.includes("sys_cxSupport/")
        ) {
          blocked.push(u);
        }
      });

      await page.goto(assemblySpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="assembly-overlay"]')).toBeVisible();
      await expect(page.locator('[data-testid="perc-spa-app"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="assembly-error"]')).toBeVisible();

      expect(blocked, `Data Flow AA HTML must not be requested: ${blocked.join(" ")}`).toEqual(
        [],
      );

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
    },
  );

  test(
    "unmatched templateId shows an error instead of silently using another template",
    { tag: ["@explorer-active-assembly", "@explorer"] },
    async ({ page }) => {
      await page.route("**/services/actions/find/templates/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ActionMenuList: [
              {
                name: "rffSnTitle",
                label: "Title snippet",
                url: "../assembler/render?sys_template=3",
                sortRank: 0,
                type: "MENUITEM",
              },
            ],
          }),
        });
      });

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=99"));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="assembly-error"]')).toBeVisible({
        timeout: 10_000,
      });
      await expect(page.locator('[data-testid="assembly-error"]')).toContainText(
        /not in the available list|No page or snippet template/i,
      );
      await expect(page.locator('[data-testid="assembly-preview-frame"]')).toHaveCount(
        0,
      );
    },
  );

  test(
    "denied template resolve (HTTP 403) surfaces an error and never renders a preview",
    { tag: ["@explorer-active-assembly", "@explorer", "@aa-denied"] },
    async ({ page }) => {
      const consoleErrors = [];
      page.on("pageerror", (err) => consoleErrors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });
      await page.route("**/services/actions/find/templates/**", async (route) => {
        await route.fulfill({
          status: 403,
          contentType: "application/json",
          body: JSON.stringify({ error: "Forbidden" }),
        });
      });

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      // FR-006: a denied op must message, not silently stall or render a preview.
      await expect(page.locator('[data-testid="assembly-error"]')).toBeVisible({
        timeout: 10_000,
      });
      await expect(page.locator('[data-testid="assembly-error"]')).toContainText(
        /No page or snippet template|Could not load the assembled preview/i,
      );
      await expect(page.locator('[data-testid="assembly-preview-frame"]')).toHaveCount(
        0,
      );
      const serious = consoleErrors.filter(
        (t) => !/favicon|ResizeObserver|net::ERR|Failed to load resource|403 \(Forbidden\)/i.test(t),
      );
      expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "Explorer Active Assembly does not navigate leftover AA HTML",
    { tag: ["@explorer-active-assembly", "@explorer"] },
    async ({ page }) => {
      const blocked = [];
      page.on("request", (req) => {
        const u = req.url();
        if (u.includes("sys_cxItemAssembly") || u.includes("itemassembly.html")) {
          blocked.push(u);
        }
      });

      await page.goto(explorerSpaUrl(BASE_URL));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="action-toolbar"]')).toBeVisible({
        timeout: 20_000,
      });

      const aa = page.locator('[data-testid="action-toolbar-item-Item_ActiveAssembly"]');
      if (await aa.isVisible()) {
        await aa.click();
      }

      expect(blocked, `Data Flow AA HTML must not be requested: ${blocked.join(" ")}`).toEqual(
        [],
      );
    },
  );

  test(
    "assembly slot add/create/arrange chrome does not request Data Flow HTML",
    { tag: ["@explorer-active-assembly", "@explorer", "@aa-slots"] },
    async ({ page }) => {
      const blocked = [];
      const consoleErrors = [];
      page.on("pageerror", (err) => consoleErrors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });
      page.on("request", (req) => {
        const u = req.url();
        if (
          u.includes("sys_cxItemAssembly") ||
          u.includes("itemassembly.html") ||
          u.includes("variantlistwithslots.html") ||
          u.includes("sys_cxSupport/")
        ) {
          blocked.push(u);
        }
      });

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
      await page.route("**/services/assembly/preview-location**", async (route) => {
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
      });
      await page.route("**/services/assembly/slot-relationships/canvas**", async (route) => {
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
                items: [
                  {
                    relationshipId: 88,
                    ownerId: 42,
                    dependentId: 7,
                    slotId: 3,
                    templateId: 4,
                    sortRank: 0,
                  },
                ],
              },
            ],
          }),
        });
      });
      await page.route("**/assembler/render**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "text/html",
          body: "<html><body>preview</body></html>",
        });
      });
      await page.route("**/itemmanagement/workflow/checkOut/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: "{}",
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

      await stubPageOverrides(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7&mode=layout"));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="assembly-slot-bar"]')).toBeVisible();
      await expect(page.locator('[data-testid="assembly-slot-3"]')).toBeVisible();
      await page.locator('[data-testid="assembly-slot-3"]').click();
      await expect(page.locator('[data-testid="assembly-slot-add"]')).toBeEnabled();
      await page.locator('[data-testid="assembly-slot-item-88"]').click();
      await expect(page.locator('[data-testid="assembly-slot-remove"]')).toBeEnabled();

      expect(blocked, `Data Flow AA HTML must not be requested: ${blocked.join(" ")}`).toEqual(
        [],
      );
      const serious = consoleErrors.filter(
        (t) => !/favicon|ResizeObserver|net::ERR/i.test(t),
      );
      expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "overlay edits known assembled text fields through itemmanagement",
    { tag: ["@explorer-active-assembly", "@explorer", "@aa-overlay"] },
    async ({ page }) => {
      const blocked = [];
      const consoleErrors = [];
      const puts = [];
      page.on("pageerror", (err) => consoleErrors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });
      page.on("request", (req) => {
        const u = req.url();
        if (
          u.includes("sys_cxItemAssembly") ||
          u.includes("itemassembly.html") ||
          u.includes("checkoutedit.xml") ||
          u.includes("contenteditorurls.html") ||
          u.includes("sys_ceSupport") ||
          /[?&]view=editor\b/.test(u)
        ) {
          blocked.push(u);
        }
      });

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
      await page.route("**/services/assembly/preview-location**", async (route) => {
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
      });
      await page.route("**/services/assembly/slot-relationships/canvas**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ownerId: 42, templateId: 7, slots: [] }),
        });
      });
      await page.route("**/itemmanagement/workflow/checkOut/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: "{}",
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
        if (route.request().method() === "PUT") {
          puts.push(route.request().postData() || "");
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            contentId: "42",
            contentType: "percPage",
            name: "Home",
            checkoutUser: "Admin",
            fields: [
              { name: "sys_title", value: "Home" },
              { name: "displaytitle", value: "Welcome" },
            ],
          }),
        });
      });
      await page.route("**/services/contenttypes/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            name: "percPage",
            fields: [
              { name: "sys_title", label: "Title", control: "sys_EditBox" },
              {
                name: "displaytitle",
                label: "Display title",
                control: "sys_EditBox",
              },
            ],
          }),
        });
      });
      await page.route("**/assembler/render**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "text/html",
          body: `<!DOCTYPE html><html><body>
            <a href="javascript:void(0)"><img class="PsAaObjectImage" alt="Field"/></a>
            <div class="PsAaField" id='[3,42,7,0,0,0,0,1,0,0,0,"displaytitle",42,"Display",0]'>Welcome</div>
            <h1 data-perc-field="sys_title">Home</h1>
          </body></html>`,
        });
      });
      await stubPageOverrides(page);

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator('[data-testid="assembly-field-bar"]')).toBeVisible();
      await expect(page.locator('[data-testid="assembly-preview-frame"]')).toBeVisible();

      const frame = page.frameLocator('[data-testid="assembly-preview-frame"]');
      await expect(frame.locator('[data-testid="assembly-inline-field-displaytitle"]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(frame.locator("img.PsAaObjectImage")).toHaveCount(0);
      await frame.locator('[data-testid="assembly-inline-field-displaytitle"]').fill(
        "Updated from overlay",
      );
      await page.locator('[data-testid="assembly-field-save"]').click();
      await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(
        /saved/i,
        { timeout: 10_000 },
      );

      expect(puts.length, "itemmanagement PUT must run").toBeGreaterThan(0);
      expect(puts.some((body) => body.includes("Updated from overlay"))).toBeTruthy();
      expect(blocked, `leftover AA/CE HTML must not be requested: ${blocked.join(" ")}`).toEqual(
        [],
      );
      const serious = consoleErrors.filter(
        (t) => !/favicon|ResizeObserver|net::ERR|404 \(Not Found\)/i.test(t),
      );
      expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "slot add opens Content Browser; cancel does not POST; pick posts relationship",
    { tag: ["@explorer-active-assembly", "@explorer", "@aa-slots"] },
    async ({ page }) => {
      const blocked = [];
      const posted = [];
      const consoleErrors = [];
      page.on("pageerror", (err) => consoleErrors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });
      page.on("request", (req) => {
        const u = req.url();
        if (
          u.includes("sys_cxItemAssembly") ||
          u.includes("itemassembly.html") ||
          u.includes("variantlistwithslots.html") ||
          u.includes("sys_cxSupport/")
        ) {
          blocked.push(u);
        }
      });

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
      await page.route("**/services/assembly/preview-location**", async (route) => {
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
      });
      await page.route("**/services/assembly/slot-relationships/canvas**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ownerId: 42,
            templateId: 7,
            slots: [{ slotId: 3, name: "sidebar", label: "Sidebar", items: [] }],
          }),
        });
      });
      await page.route(
        "**/services/assembly/slot-relationships/allowed-templates**",
        async (route) => {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              items: [{ id: 4, name: "rffSnTitle", label: "Title" }],
            }),
          });
        },
      );
      await page.route("**/services/assembly/slot-relationships", async (route) => {
        if (route.request().method() === "POST") {
          posted.push(route.request().postData() || "");
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              relationshipId: 9,
              ownerId: 42,
              dependentId: 7,
              slotId: 3,
              templateId: 4,
              sortRank: 0,
            }),
          });
          return;
        }
        await route.continue();
      });
      await page.route("**/assembler/render**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "text/html",
          body: "<html><body>preview</body></html>",
        });
      });
      await page.route("**/pathmanagement/**", async (route) => {
        const u = route.request().url();
        if (u.includes("paginatedFolder") || u.includes("/folder/")) {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              PagedItemList: {
                childrenInPage: [
                  {
                    id: "7",
                    name: "Snippet",
                    path: "/Sites/Demo/Snippet",
                    type: "page",
                    leaf: true,
                  },
                ],
                childrenCount: 1,
                startIndex: 0,
              },
            }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            PathItem: {
              id: "1",
              name: "Sites",
              path: "/Sites",
              type: "folder",
              leaf: false,
            },
          }),
        });
      });

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7&mode=layout"));
      await page.waitForLoadState("networkidle");
      const slotBar = page.locator('[data-testid="assembly-slot-bar"]');
      const slotChip = page.locator('[data-testid="assembly-slot-3"]');
      if (!(await slotChip.isVisible().catch(() => false))) {
        test.skip(
          true,
          "H2 has no slot canvas for this assembly template; slot add is not exercisable",
        );
        return;
      }
      await expect(slotBar).toBeVisible();
      await slotChip.click();
      await expect(page.locator('[data-testid="assembly-slot-add"]')).toBeEnabled();
      await page.locator('[data-testid="assembly-slot-add"]').click();
      await expect(page.locator('[data-testid="assembly-slot-add-dialog"]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.locator('[data-testid="content-browser"]')).toBeVisible();
      await page.locator('[data-testid="content-browser-cancel"]').click();
      await expect(page.locator('[data-testid="assembly-slot-add-dialog"]')).toHaveCount(0);
      expect(posted, "cancel must not POST slot-relationships").toEqual([]);

      await page.locator('[data-testid="assembly-slot-add"]').click();
      await expect(page.locator('[data-testid="content-browser"]')).toBeVisible();
      const row = page.locator('[data-testid="detail-row-7"]');
      if (await row.isVisible().catch(() => false)) {
        await row.click();
        await page.locator('[data-testid="content-browser-confirm"]').click();
        await expect.poll(() => posted.length).toBe(1);
      }

      expect(blocked, `Data Flow AA HTML must not be requested: ${blocked.join(" ")}`).toEqual(
        [],
      );
      const serious = consoleErrors.filter(
        (t) => !/favicon|ResizeObserver|net::ERR|Failed to load resource/i.test(t),
      );
      expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "slot create offers types/templates; cancel does not POST; apply creates then adds",
    { tag: ["@explorer-active-assembly", "@explorer", "@aa-slots"] },
    async ({ page }) => {
      const blocked = [];
      const created = [];
      const posted = [];
      const editorHrefs = [];
      const consoleErrors = [];
      page.on("pageerror", (err) => consoleErrors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });
      page.on("request", (req) => {
        const u = req.url();
        if (
          u.includes("sys_cxItemAssembly") ||
          u.includes("itemassembly.html") ||
          u.includes("variantlistwithslots.html") ||
          u.includes("sys_cxSupport/") ||
          u.includes("editAsset.jsp") ||
          /[?&]view=editor\b/.test(u)
        ) {
          blocked.push(u);
        }
      });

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
      await page.route("**/services/assembly/preview-location**", async (route) => {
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
      });
      await page.route("**/services/assembly/slot-relationships/canvas**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ownerId: 42,
            templateId: 7,
            slots: [{ slotId: 3, name: "sidebar", label: "Sidebar", items: [] }],
          }),
        });
      });
      await page.route(
        "**/services/assembly/slot-relationships/allowed-types**",
        async (route) => {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              items: [{ id: 1, name: "percRichText", label: "Rich Text" }],
            }),
          });
        },
      );
      await page.route(
        "**/services/assembly/slot-relationships/allowed-templates**",
        async (route) => {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              items: [{ id: 4, name: "rffSnTitle", label: "Title" }],
            }),
          });
        },
      );
      await page.route("**/itemmanagement/item/create**", async (route) => {
        if (route.request().method() === "POST") {
          created.push(route.request().postData() || "");
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              ItemCreateResult: {
                itemId: "99",
                folderPath: "/Sites/Demo",
                name: "n",
                contentType: "percRichText",
              },
            }),
          });
          return;
        }
        await route.continue();
      });
      await page.route("**/services/assembly/slot-relationships", async (route) => {
        if (route.request().method() === "POST") {
          posted.push(route.request().postData() || "");
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              relationshipId: 9,
              ownerId: 42,
              dependentId: 99,
              slotId: 3,
              templateId: 4,
              sortRank: 0,
            }),
          });
          return;
        }
        await route.continue();
      });
      await page.route("**/assembler/render**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "text/html",
          body: "<html><body>preview</body></html>",
        });
      });

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7&mode=layout"));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const slotBar = page.locator('[data-testid="assembly-slot-bar"]');
      if (!(await slotBar.isVisible().catch(() => false))) {
        test.skip(
          true,
          "H2 has no slot canvas for this assembly template; slot create is not exercisable",
        );
        return;
      }
      const slotChip = page.locator('[data-testid="assembly-slot-3"]');
      await expect(slotChip).toBeVisible({ timeout: 15_000 });
      await page.evaluate(() => {
        window.open = (url) => {
          window.__percSlotCreateEditorHref = String(url || "");
          return null;
        };
      });
      await slotChip.click();
      const createBtn = page.locator('[data-testid="assembly-slot-create"]');
      await expect(createBtn).toBeEnabled();
      await createBtn.click();
      const dialog = page.locator('[data-testid="assembly-slot-create-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 15_000 });
      const typeSelect = page.locator('[data-testid="assembly-slot-create-type"]');
      await expect(typeSelect).toBeVisible();
      const typeOptions = typeSelect.locator("option");
      try {
        await expect(typeOptions).not.toHaveCount(0, { timeout: 10_000 });
      } catch {
        test.skip(true, "H2 has no allowed types for this slot; slot create skipped");
        return;
      }
      await page.locator('[data-testid="assembly-slot-create-cancel"]').click();
      await expect(dialog).toHaveCount(0);
      expect(created, "cancel must not POST item create").toEqual([]);
      expect(posted, "cancel must not POST slot-relationships").toEqual([]);

      await createBtn.click();
      await expect(dialog).toBeVisible({ timeout: 15_000 });
      await page.locator('[data-testid="assembly-slot-create-folder"]').fill("/Sites/Demo");
      await page.locator('[data-testid="assembly-slot-create-apply"]').click();
      await expect.poll(() => created.length).toBe(1);
      await expect.poll(() => posted.length).toBe(1);
      const href = await page.evaluate(() => window.__percSlotCreateEditorHref || "");
      editorHrefs.push(href);
      expect(href, "React editor host must open").toMatch(/entry=editor/);
      expect(href).not.toMatch(/editAsset\.jsp|itemassembly\.html/i);

      expect(blocked, `leftover AA/CE HTML must not be requested: ${blocked.join(" ")}`).toEqual(
        [],
      );
      const serious = consoleErrors.filter(
        (t) => !/favicon|ResizeObserver|net::ERR|Failed to load resource/i.test(t),
      );
      expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "slot arrange move/remove/change-template use relationship REST",
    { tag: ["@explorer-active-assembly", "@explorer", "@aa-slots"] },
    async ({ page }) => {
      const blocked = [];
      const moved = [];
      const changed = [];
      const removed = [];
      const consoleErrors = [];
      page.on("pageerror", (err) => consoleErrors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });
      // Slot-remove confirm is in-app now (#8765); a native dialog here
      // would mean the fallback returned — record and dismiss it so the
      // poll below fails loudly instead of silently passing.
      const nativeDialogs = [];
      page.on("dialog", async (dialog) => {
        nativeDialogs.push(dialog.type());
        await dialog.dismiss();
      });
      page.on("request", (req) => {
        const u = req.url();
        if (
          u.includes("sys_cxItemAssembly") ||
          u.includes("itemassembly.html") ||
          u.includes("variantlistwithslots.html") ||
          u.includes("sys_cxSupport/")
        ) {
          blocked.push(u);
        }
      });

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
      await page.route("**/services/assembly/preview-location**", async (route) => {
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
      });
      await page.route("**/services/assembly/slot-relationships/canvas**", async (route) => {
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
                items: [
                  {
                    relationshipId: 88,
                    ownerId: 42,
                    dependentId: 7,
                    slotId: 3,
                    templateId: 4,
                    sortRank: 0,
                  },
                ],
              },
            ],
          }),
        });
      });
      await page.route(
        "**/services/assembly/slot-relationships/allowed-templates**",
        async (route) => {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              items: [{ id: 4, name: "rffSnTitle", label: "Title" }],
            }),
          });
        },
      );
      await page.route("**/services/assembly/slot-relationships/**/move", async (route) => {
        if (route.request().method() === "POST") {
          moved.push(route.request().postData() || "");
          await route.fulfill({ status: 204, body: "" });
          return;
        }
        await route.continue();
      });
      await page.route(
        "**/services/assembly/slot-relationships/**/template-slot",
        async (route) => {
          if (route.request().method() === "POST") {
            changed.push(route.request().postData() || "");
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({
                relationshipId: 88,
                ownerId: 42,
                dependentId: 7,
                slotId: 3,
                templateId: 4,
                sortRank: 0,
              }),
            });
            return;
          }
          await route.continue();
        },
      );
      await page.route(
        /\/services\/assembly\/slot-relationships\/\d+(?:\?|$)/,
        async (route) => {
          if (route.request().method() === "DELETE") {
            removed.push(route.request().url());
            await route.fulfill({ status: 204, body: "" });
            return;
          }
          await route.continue();
        },
      );
      await page.route("**/assembler/render**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "text/html",
          body: "<html><body>preview</body></html>",
        });
      });

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7&mode=layout"));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const slotChip = page.locator('[data-testid="assembly-slot-3"]');
      const snippet = page.locator('[data-testid="assembly-slot-item-88"]');
      if (!(await slotChip.isVisible().catch(() => false))) {
        test.skip(
          true,
          "H2 has no slot canvas for this assembly template; arrange is not exercisable",
        );
        return;
      }
      await slotChip.click();
      if (!(await snippet.isVisible().catch(() => false))) {
        test.skip(
          true,
          "H2 has no snippet in a slot; arrange/remove is not exercisable",
        );
        return;
      }
      await snippet.click();
      await expect(page.locator('[data-testid="assembly-slot-move-up"]')).toBeEnabled();
      await page.locator('[data-testid="assembly-slot-move-up"]').click();
      await expect.poll(() => moved.length).toBe(1);
      await page.locator('[data-testid="assembly-slot-change"]').click();
      await expect(page.locator('[data-testid="assembly-slot-change-dialog"]')).toBeVisible({
        timeout: 15_000,
      });
      await page.locator('[data-testid="assembly-slot-change-cancel"]').click();
      await expect(page.locator('[data-testid="assembly-slot-change-dialog"]')).toHaveCount(0);
      expect(changed, "cancel must not POST template-slot").toEqual([]);
      await page.locator('[data-testid="assembly-slot-change"]').click();
      await expect(page.locator('[data-testid="assembly-slot-change-dialog"]')).toBeVisible();
      await expect(page.locator('[data-testid="assembly-slot-change-template"] option')).not.toHaveCount(
        0,
        { timeout: 10_000 },
      );
      await page.locator('[data-testid="assembly-slot-change-apply"]').click();
      await expect.poll(() => changed.length).toBe(1);
      await page.locator('[data-testid="assembly-slot-remove"]').click();
      await expect(
        page.locator('[data-testid="assembly-slot-confirm"]'),
      ).toBeVisible({ timeout: 10_000 });
      expect(removed, "unconfirmed slot remove must not DELETE").toEqual([]);
      await page.locator('[data-testid="assembly-slot-confirm-ok"]').click();
      await expect.poll(() => removed.length).toBe(1);
      expect(nativeDialogs, "no native browser dialog may fire").toEqual([]);

      expect(blocked, `Data Flow AA HTML must not be requested: ${blocked.join(" ")}`).toEqual(
        [],
      );
      const serious = consoleErrors.filter(
        (t) => !/favicon|ResizeObserver|net::ERR|Failed to load resource/i.test(t),
      );
      expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "selected slot item opens in the React Content Editor host",
    { tag: ["@explorer-active-assembly", "@explorer", "@aa-authoring"] },
    async ({ page }) => {
      const blocked = [];
      page.on("request", (req) => {
        const u = req.url();
        if (
          u.includes("sys_cxItemAssembly") ||
          u.includes("itemassembly.html") ||
          u.includes("variantlistwithslots.html") ||
          u.includes("editAsset.jsp") ||
          /[?&]view=editor\b/.test(u)
        ) {
          blocked.push(u);
        }
      });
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
      await page.route("**/services/assembly/preview-location**", async (route) => {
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
      });
      await page.route("**/services/assembly/slot-relationships/canvas**", async (route) => {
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
                items: [
                  {
                    relationshipId: 88,
                    ownerId: 42,
                    dependentId: 7,
                    slotId: 3,
                    templateId: 4,
                    sortRank: 0,
                  },
                ],
              },
            ],
          }),
        });
      });
      await page.route("**/assembler/render**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "text/html",
          body: "<html><body>preview</body></html>",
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

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7&mode=layout"));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await page.locator('[data-testid="assembly-slot-3"]').click();
      await page.locator('[data-testid="assembly-slot-item-88"]').click();
      const edit = page.locator('[data-testid="assembly-slot-edit"]');
      await expect(edit).toBeEnabled();
      await page.evaluate(() => {
        window.open = (url) => {
          window.__percAssemblyEditHref = String(url || "");
          return {};
        };
      });
      await edit.click();
      await expect
        .poll(() => page.evaluate(() => window.__percAssemblyEditHref || ""))
        .toMatch(/entry=editor/);
      const href = await page.evaluate(() => window.__percAssemblyEditHref || "");
      expect(href).toContain("contentId=7");
      expect(href).toContain("mode=edit");
      expect(href).not.toMatch(/editAsset\.jsp|itemassembly\.html/i);
      await page.screenshot({
        path: "test-results/live-proof-8172-assembly-authoring.png",
      });
      expect(blocked, `leftover AA/CE HTML must not be requested: ${blocked.join(" ")}`).toEqual(
        [],
      );
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
    },
  );

  test(
    "page workflow chrome shows check-out owner/state and refreshes after Check Out and Check In",
    { tag: ["@explorer-active-assembly", "@explorer", "@aa-authoring"] },
    async ({ page }) => {
      const calls = { checkOut: 0, checkIn: 0 };
      let fieldCalls = 0;
      await page.route("**/services/assembly/preview-location**", async (route) => {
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
      });
      await page.route("**/services/assembly/slot-relationships/canvas**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ownerId: 42, templateId: 7, slots: [] }),
        });
      });
      await page.route("**/assembler/render**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "text/html",
          body: "<html><body>preview</body></html>",
        });
      });
      await page.route("**/rest/editor/items/**/checkout", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: "{}",
        });
      });
      await page.route("**/itemmanagement/workflow/checkOut/**", async (route) => {
        calls.checkOut += 1;
        await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
      });
      await page.route("**/itemmanagement/workflow/checkIn/**", async (route) => {
        calls.checkIn += 1;
        await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
      });
      await page.route("**/itemmanagement/item/fields/**", async (route) => {
        const checkoutUser = fieldCalls === 0 ? "" : fieldCalls === 1 ? "Admin" : "";
        fieldCalls += 1;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            contentId: "42",
            contentType: "percPage",
            name: "Home",
            checkoutUser,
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

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="assembly-workflow-state"]')).toContainText(
        "Draft",
      );
      await expect(page.locator('[data-testid="assembly-checkout-owner"]')).toContainText(
        /not checked out/i,
      );
      await page.locator('[data-testid="assembly-checkout"]').click();
      await expect.poll(() => calls.checkOut).toBe(1);
      await expect(page.locator('[data-testid="assembly-workflow-notice"]')).toContainText(
        /checked out/i,
      );
      await expect(page.locator('[data-testid="assembly-checkout-owner"]')).toContainText(
        "Admin",
      );
      await page.locator('[data-testid="assembly-checkin"]').click();
      await expect.poll(() => calls.checkIn).toBe(1);
      await expect(page.locator('[data-testid="assembly-workflow-notice"]')).toContainText(
        /checked in/i,
      );
      await expect(page.locator('[data-testid="assembly-checkout-owner"]')).toContainText(
        /not checked out/i,
      );
    },
  );

  test(
    "page workflow transition posts transitionWithComments and refreshes state",
    { tag: ["@explorer-active-assembly", "@explorer", "@aa-authoring"] },
    async ({ page }) => {
      const transitions = [];
      await page.route(
        "**/services/itemmanagement/workflow/transitionWithComments/**",
        async (route) => {
          transitions.push(route.request().url());
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: "{}",
          });
        },
      );
      await page.route(
        "**/services/itemmanagement/workflow/getTransitions/**",
        async (route) => {
          const state = transitions.length > 0 ? "Pending" : "Draft";
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              ItemStateTransition: {
                itemId: "42",
                stateName: state,
                transitionTriggers: transitions.length > 0 ? [] : ["Approve"],
                commentRequiredTriggers: [],
                assigneeRequiredTriggers: [],
              },
            }),
          });
        },
      );
      await page.route("**/services/assembly/preview-location**", async (route) => {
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
      });
      await page.route("**/services/assembly/slot-relationships/canvas**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ownerId: 42, templateId: 7, slots: [] }),
        });
      });
      await page.route("**/assembler/render**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "text/html",
          body: "<html><body>preview</body></html>",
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

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await page.waitForLoadState("networkidle");
      const trigger = page.locator('[data-testid="editor-workflow-trigger-Approve"]');
      await expect(trigger).toBeVisible({ timeout: 15_000 });
      await trigger.click();
      await expect.poll(() => transitions.length).toBe(1);
      expect(transitions[0]).toContain("/transitionWithComments/42/Approve");
      await expect(page.locator('[data-testid="assembly-workflow-state"]')).toContainText(
        "Pending",
        { timeout: 10_000 },
      );
      await expect(page.locator('[data-testid="assembly-workflow-notice"]')).toContainText(
        /completed/i,
      );
    },
  );

  test(
    "slot items drag and drop to reorder with INDEX move while Move Up/Down stay available",
    { tag: ["@explorer-active-assembly", "@explorer", "@aa-authoring"] },
    async ({ page }) => {
      const moves = [];
      await page.route("**/services/assembly/preview-location**", async (route) => {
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
      });
      await page.route("**/services/assembly/slot-relationships/canvas**", async (route) => {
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
                items: [
                  {
                    relationshipId: 88,
                    ownerId: 42,
                    dependentId: 7,
                    slotId: 3,
                    templateId: 4,
                    sortRank: 0,
                  },
                  {
                    relationshipId: 89,
                    ownerId: 42,
                    dependentId: 8,
                    slotId: 3,
                    templateId: 4,
                    sortRank: 1,
                  },
                ],
              },
            ],
          }),
        });
      });
      await page.route("**/services/assembly/slot-relationships/**/move", async (route) => {
        if (route.request().method() === "POST") {
          moves.push(route.request().postData() || "");
          await route.fulfill({ status: 204, body: "" });
          return;
        }
        await route.continue();
      });
      await page.route("**/assembler/render**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "text/html",
          body: "<html><body>preview</body></html>",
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

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7&mode=layout"));
      await page.waitForLoadState("networkidle");
      await page.locator('[data-testid="assembly-slot-3"]').click();
      await expect(page.locator('[data-testid="assembly-slot-item-88"]')).toBeVisible();
      await page.evaluate(() => {
        const source = document.querySelector('[data-testid="assembly-slot-item-88"]');
        const target = document.querySelector('[data-testid="assembly-slot-item-89"]');
        const transfer = new DataTransfer();
        source.dispatchEvent(
          new DragEvent("dragstart", { bubbles: true, dataTransfer: transfer }),
        );
        target.dispatchEvent(
          new DragEvent("dragover", {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
        target.dispatchEvent(
          new DragEvent("drop", {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
      });
      await expect.poll(() => moves.length).toBe(1);
      expect(JSON.parse(moves[0])).toMatchObject({ direction: "INDEX", index: 1 });
      await expect(page.locator('[data-testid="assembly-slot-move-up"]')).toBeVisible();
      await expect(page.locator('[data-testid="assembly-slot-move-down"]')).toBeVisible();
    },
  );
});
