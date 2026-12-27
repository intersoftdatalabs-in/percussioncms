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
 * Active Assembly authoring depth (#8342, spec 996): human-readable slot labels,
 * cross-slot drag-and-drop onto slot chips, the Preview-Only / Edit-Outlines
 * toggle, and direct-on-canvas slot selection from preview snippet markers.
 *
 * <p>Tags: {@code @explorer-active-assembly} {@code @explorer} {@code @aa-authoring-depth}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/assembly-authoring-depth.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function assemblySpaUrl(baseUrl, query = "") {
  const root = String(baseUrl || "").replace(/\/$/, "");
  const q = query.startsWith("?") ? query : query ? `?${query}` : "";
  const params = new URLSearchParams(q.startsWith("?") ? q.slice(1) : q);
  params.set("entry", "assembly");
  return `${root}/Rhythmyx/cm/app/spa.jsp?${params.toString()}`;
}

/** Classic PSAAObjectId JSON array: 0 node type, 1 content id, 9 slot id, 10 relationship id. */
function snippetObjectId(slotId, relationshipId, contentId) {
  const row = new Array(15).fill(null);
  row[0] = 2;
  row[1] = contentId;
  row[9] = slotId;
  row[10] = relationshipId;
  return JSON.stringify(row);
}

const CANVAS = {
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
          dependentTitle: "Spring Announcement",
          templateLabel: "Callout snippet",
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
    {
      slotId: 5,
      name: "main",
      label: "Main",
      items: [
        {
          relationshipId: 99,
          ownerId: 42,
          dependentId: 20,
          slotId: 5,
          templateId: 6,
          sortRank: 0,
          dependentTitle: "Hero Banner",
          templateLabel: "Hero snippet",
        },
      ],
    },
  ],
};

test.describe("Active Assembly authoring depth", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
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
        body: JSON.stringify(CANVAS),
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
    // Assembled preview with a classic snippet marker (slot 5 / relationship 99)
    // and one mappable text field the overlay paints contenteditable.
    await page.route("**/assembler/render**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "text/html",
        body:
          `<html><body><h1 data-perc-field="displaytitle">Welcome</h1>` +
          `<div class="PsAaSnippet" id='${snippetObjectId(5, 99, 20)}'><span>Hero body</span></div>` +
          `</body></html>`,
      });
    });
    // Layout mode loads the author-authorized scoped page overrides (#9052);
    // an unmocked GET returns a server 500 and fails the console-clean gate.
    await page.route("**/rest/pages/42/layout-style-overrides", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: "42",
          name: "Home",
          siteName: "SiteA",
          folderPath: "/",
          // No template name: this fixture does not mock the page-template
          // XML/theme lookup, so theme resolution stays a no-op.
          templateName: "",
          body: [],
          head: "",
        }),
      });
    });
  });

  test(
    "readable labels, cross-slot move, preview-only toggle, and on-canvas selection",
    { tag: ["@explorer-active-assembly", "@explorer", "@aa-authoring-depth"] },
    async ({ page }) => {
      const consoleErrors = [];
      page.on("pageerror", (err) => consoleErrors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });
      const templateSlotPosts = [];
      await page.route(
        "**/services/assembly/slot-relationships/*/template-slot",
        async (route) => {
          templateSlotPosts.push({
            url: route.request().url(),
            body: route.request().postDataJSON(),
          });
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              relationshipId: 101,
              ownerId: 42,
              dependentId: 7,
              slotId: 5,
              templateId: 4,
              sortRank: 0,
              dependentTitle: "Spring Announcement",
              templateLabel: "Callout snippet",
            }),
          });
        },
      );

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });

      // Slot chrome and preview-only toggle live in the Layout/Content mode
      // tabs (#8966): switch to Layout for the slot-chip interactions.
      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();

      // Human-readable labels with the numeric fallback when the server sends none.
      await page.locator('[data-testid="assembly-slot-3"]').click();
      await expect(page.locator('[data-testid="assembly-slot-item-88"]')).toContainText(
        "Spring Announcement",
      );
      await expect(page.locator('[data-testid="assembly-slot-item-88"]')).toContainText(
        "Callout snippet",
      );
      await expect(page.locator('[data-testid="assembly-slot-item-89"]')).toHaveText(
        "Item 8",
      );

      // Cross-slot move: drag the snippet chip onto the Main slot chip.
      await page.evaluate(() => {
        const source = document.querySelector('[data-testid="assembly-slot-item-88"]');
        const target = document.querySelector('[data-testid="assembly-slot-5"]');
        const dataTransfer = new DataTransfer();
        source.dispatchEvent(
          new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer }),
        );
        target.dispatchEvent(
          new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer }),
        );
        target.dispatchEvent(
          new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }),
        );
      });
      await expect
        .poll(() => templateSlotPosts.length, { timeout: 10_000 })
        .toBeGreaterThan(0);
      expect(templateSlotPosts[0].body).toMatchObject({ slotId: 5, templateId: 4 });
      expect(templateSlotPosts[0].url).toContain("/88/template-slot");
      await expect(page.locator('[data-testid="assembly-slot-5"]')).toHaveAttribute(
        "data-selected",
        "true",
      );

      // Preview-only hides the inline edit chrome; Edit outlines restores it.
      // The field list assertions below target the Content tab panel.
      await page.locator('[data-testid="assembly-mode-tab-content"]').click();
      const frame = page.frameLocator('[data-testid="assembly-preview-frame"]');
      const inline = frame.locator('[data-testid="assembly-inline-field-displaytitle"]');
      await expect(inline).toBeVisible({ timeout: 10_000 });
      await expect
        .poll(async () => inline.evaluate((el) => el.contentEditable))
        .toMatch(/true/i);
      await page.locator('[data-testid="assembly-preview-only-toggle"]').click();
      await expect(
        page.locator('[data-testid="assembly-preview-only-toggle"]'),
      ).toHaveAttribute("aria-pressed", "true");
      await expect
        .poll(async () => inline.evaluate((el) => el.contentEditable))
        .toMatch(/false/i);
      await expect(page.locator('[data-testid="assembly-field-preview-only"]')).toBeVisible();
      // The field list stays mounted (values preserved) but must really hide:
      // .fieldList display:flex would otherwise override the [hidden] UA rule.
      await expect(page.locator('[data-testid="assembly-field-list"]')).toBeHidden();
      await page.locator('[data-testid="assembly-preview-only-toggle"]').click();
      await expect(page.locator('[data-testid="assembly-field-list"]')).toBeVisible();
      await expect
        .poll(async () => inline.evaluate((el) => el.contentEditable))
        .toMatch(/true/i);

      // Clicking the snippet marker on the canvas selects its slot + snippet
      // through the origin-checked preview sender bridge (#9322). Capture the
      // host message events to prove the iframe bridge is the emitter.
      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
      await page.evaluate(() => {
        window.__percCanvasMessages = [];
        window.addEventListener("message", (event) => {
          const data = event.data;
          if (
            data &&
            data.channel === "percussion.visual-canvas" &&
            typeof data.type === "string" &&
            data.type.startsWith("canvas/")
          ) {
            window.__percCanvasMessages.push({
              type: data.type,
              direction: data.direction,
              target: data.payload && data.payload.target,
              origin: event.origin,
            });
          }
        });
      });
      await page.locator('[data-testid="assembly-slot-3"]').click();
      await expect(page.locator('[data-testid="assembly-slot-5"]')).toHaveAttribute(
        "data-selected",
        "false",
      );
      const snippet = frame.locator(".PsAaSnippet span");
      await snippet.hover();
      await expect(page.locator('[data-testid="assembly-slot-5"]')).toHaveAttribute(
        "data-canvas-hover",
        "true",
      );
      await expect
        .poll(
          () =>
            page.evaluate(() =>
              (window.__percCanvasMessages || []).some(
                (entry) =>
                  entry.type === "canvas/hover" &&
                  entry.direction === "canvas->host" &&
                  entry.target &&
                  entry.target.kind === "slot" &&
                  entry.target.slotId === 5,
              ),
            ),
          { timeout: 10_000 },
        )
        .toBe(true);
      await snippet.click();
      await expect(page.locator('[data-testid="assembly-slot-5"]')).toHaveAttribute(
        "data-selected",
        "true",
      );
      await expect(page.locator('[data-testid="assembly-slot-item-99"]')).toHaveAttribute(
        "data-selected",
        "true",
      );
      await expect
        .poll(
          () =>
            page.evaluate(
              () =>
                (window.__percCanvasMessages || []).some(
                  (entry) =>
                    entry.type === "canvas/select" &&
                    entry.direction === "canvas->host" &&
                    entry.target &&
                    entry.target.kind === "slot" &&
                    entry.target.slotId === 5 &&
                    entry.target.relationshipId === 99 &&
                    entry.origin === window.location.origin,
                ),
            ),
          { timeout: 10_000 },
        )
        .toBe(true);

      const serious = consoleErrors.filter(
        (t) => !/favicon|ResizeObserver|net::ERR/i.test(t),
      );
      expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
    },
  );
});
