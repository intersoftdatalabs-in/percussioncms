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
 * Spec 998 FR-011 / T021 (#8970) — generic Rhythmyx item and non-page
 * template routing parity across EditorHost, AssemblyHost, and the Design
 * TemplateSourceEditor.
 *
 * <p>Surface-filtered only:
 *   npm run test:surface -- --path tests/non-page-routing.spec.js
 *
 * <p>QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

function cmsSpaUrl(entry, params = {}) {
  const q = new URLSearchParams({ entry, ...params, _: String(Date.now()) });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function watchConsole(page) {
  const consoleErrors = [];
  page.on("pageerror", (err) => consoleErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  return consoleErrors;
}

function assertQuietConsole(consoleErrors) {
  const serious = consoleErrors.filter(
    (t) =>
      !/favicon|ResizeObserver|net::ERR|404 \(Not Found\)|status of 400|status of 403|status of 409/i.test(
        t,
      ),
  );
  expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
}

function watchPageOnlyRequests(page) {
  const pageOnly = [];
  page.on("request", (req) => {
    const url = req.url();
    if (
      /\/rest\/pages(\/|\?|$)/.test(url) ||
      /\/siteimpact\/page/.test(url)
    ) {
      pageOnly.push(url);
    }
  });
  return pageOnly;
}

/** Stub routes for a generic Rhythmyx item in the Content Editor host. */
async function stubGenericEditor(page) {
  await page.route("**/itemmanagement/workflow/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ stateName: "Draft", transitionTriggers: [] }),
    }),
  );
  await page.route("**/rest/editor/items/**/checkout", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/services/itemmanagement/workflow/getTransitions/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemStateTransition: {
          itemId: "77",
          stateName: "Draft",
          transitionTriggers: [],
        },
      }),
    }),
  );
  await page.route("**/services/contenttypes/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ContentTypeDetail: {
          name: "acmeJobPosting",
          fields: [
            { name: "sys_title", label: "Title", control: "sys_EditBox" },
            { name: "sys_contentid", label: "Id", control: "sys_EditBox" },
          ],
        },
      }),
    }),
  );
  await page.route("**/itemmanagement/item/fields/**", (route) => {
    if (route.request().method() !== "GET") {
      return route.continue();
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemEditorFields: {
          contentId: "77",
          contentType: "acmeJobPosting",
          name: "Staff Writer",
          checkoutUser: "admin",
          revision: 1,
          fields: [{ name: "sys_title", value: "Staff Writer" }],
        },
      }),
    });
  });
  await page.route("**/rest/content-explorer/relationships/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ count: 0, links: [] }),
    }),
  );
  await page.route("**/services/assembly/slot-relationships**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ SlotCanvas: { ownerId: 77, templateId: 0, slots: [] } }),
    }),
  );
}

/** Stub routes for a generic Rhythmyx item in the Active Assembly host. */
async function stubGenericAssembly(page) {
  await page.route("**/services/actions/find/templates/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ActionMenuList: [
          {
            name: "rffSnSnippet",
            label: "Snippet",
            url: "../assembler/render?sys_template=7",
            sortRank: 0,
            type: "MENUITEM",
          },
        ],
      }),
    }),
  );
  await page.route("**/services/assembly/preview-location**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
        contentId: 42,
        templateId: 7,
        revision: 1,
      }),
    }),
  );
  await page.route("**/assembler/render**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!DOCTYPE html><html><body><h1>Generic item</h1></body></html>",
    }),
  );
  await page.route("**/services/assembly/slot-relationships**", (route) => {
    const url = route.request().url();
    if (url.includes("/canvas")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          SlotCanvas: {
            ownerId: 42,
            templateId: 7,
            slots: [{ slotId: 3, name: "body", label: "Body", items: [] }],
          },
        }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({}),
    });
  });
  await page.route("**/itemmanagement/workflow/checkOut/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/rest/editor/items/**/checkout", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/services/itemmanagement/workflow/getTransitions/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemStateTransition: {
          itemId: "42",
          stateName: "Draft",
          transitionTriggers: [],
        },
      }),
    }),
  );
  await page.route("**/services/contenttypes/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ContentTypeDetail: {
          name: "acmeJobPosting",
          fields: [
            { name: "displaytitle", label: "Title", control: "sys_EditBox" },
          ],
        },
      }),
    }),
  );
  await page.route("**/itemmanagement/item/fields/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemEditorFields: {
          contentId: "42",
          contentType: "acmeJobPosting",
          name: "Generic item",
          checkoutUser: "Admin",
          revision: 1,
          fields: [{ name: "displaytitle", value: "Generic item" }],
        },
      }),
    }),
  );
}

const TEMPLATE_FIXTURES = {
  "9101": {
    name: "velocity.tpl",
    label: "Velocity Snippet",
    assembler: "Java/global/percussion/assembly/velocityAssembler",
    mimeType: "text/html",
    templateType: "Shared",
    outputFormat: "Snippet",
    templateSource: "#set($x = 1)\n$sys.item.title",
    bindings: [
      { executionOrder: 1, variable: "$title", expression: "$sys.item.title" },
    ],
    slots: [],
  },
  "9102": {
    name: "snippet.tpl",
    label: "HTML Snippet",
    assembler: "Java/global/percussion/assembly/htmlAssembler",
    mimeType: "text/html",
    templateType: "Shared",
    outputFormat: "Snippet",
    templateSource: "<div>${title}</div>",
    bindings: [],
    slots: [],
  },
  "9103": {
    name: "binary.tpl",
    label: "Binary Output",
    assembler: "Java/global/percussion/assembly/binaryAssembler",
    mimeType: "application/octet-stream",
    templateType: "Shared",
    outputFormat: "Binary",
    templateSource: "legacy-binary-placeholder",
    bindings: [
      { executionOrder: 1, variable: "$sys", expression: "$sys.item" },
    ],
    slots: [],
  },
  "9104": {
    name: "page.tpl",
    label: "Page Output",
    assembler: "Java/global/percussion/assembly/htmlAssembler",
    mimeType: "text/html",
    templateType: "Shared",
    outputFormat: "Page",
    templateSource: "<html><body></body></html>",
    bindings: [],
    slots: [],
  },
};

async function stubTemplates(page, putBodies) {
  await page.route("**/services/templates**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const marker = "/services/templates/";
    const idx = path.indexOf(marker);
    const tail = idx >= 0 ? path.slice(idx + marker.length) : "";
    const segments = tail.split("/").filter(Boolean);
    const name = decodeURIComponent(segments[0] || "");
    const action = segments[1] || "";
    if (!name) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ TemplateSummaryList: [] }),
      });
    }
    if (action === "lock") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ locker: "Admin" }),
      });
    }
    if (action === "unlock") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({}),
      });
    }
    const fixture = TEMPLATE_FIXTURES[name];
    if (!fixture) {
      return route.fulfill({ status: 404, body: "{}" });
    }
    if (req.method() === "PUT") {
      const raw = req.postData() || "{}";
      putBodies.push(raw);
      let body = {};
      try {
        body = JSON.parse(raw);
      } catch {
        body = {};
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          TemplateDetail: { ...fixture, ...(body.TemplateDetail || {}) },
        }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ TemplateDetail: fixture }),
    });
  });
}

test.describe("non-page Rhythmyx item and non-page template routing (spec 998 T021 / #8970)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
    await page.evaluate(() => localStorage.clear());
  });

  test(
    "generic Rhythmyx item opens in EditorHost without page-only chrome or legacy redirect",
    { tag: ["@non-page-routing", "@explorer-content-editor"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const pageOnly = watchPageOnlyRequests(page);
      await stubGenericEditor(page);
      await page.goto(cmsSpaUrl("editor", { contentId: "77", mode: "edit" }));
      const host = page.locator('[data-testid="editor-host"]');
      await expect(host).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('[data-testid="editor-field-sys_title"]')).toHaveValue(
        "Staff Writer",
        { timeout: 15_000 },
      );
      await expect(host).toHaveAttribute("data-item-class", "generic");
      await expect(host).toHaveAttribute("data-item-host", "editor");
      // Page-only chrome never renders for a generic item.
      await expect(page.locator('[data-testid="editor-site-impact-toggle"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="editor-page-template"]')).toHaveCount(0);
      // Generic items keep Publish now via the page/render endpoint affinity.
      await expect(page.locator('[data-testid="editor-publish-now"]')).toBeVisible();
      expect(pageOnly, "no page-only REST reads for a generic item").toEqual([]);
      expect(page.url()).toContain("/cm/app/editor");
      expect(page.url()).not.toContain("view=editor");
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="editor-host"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "generic Rhythmyx item opens in AssemblyHost with Content+Layout only and no page REST read",
    { tag: ["@non-page-routing", "@explorer-active-assembly"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const pageOnly = watchPageOnlyRequests(page);
      await stubGenericAssembly(page);
      // Deep link to Style for a non-page item must land on Content.
      await page.goto(
        cmsSpaUrl("assembly", { contentId: "42", templateId: "7", mode: "style" }),
      );
      const host = page.locator('[data-testid="assembly-host"]');
      await expect(host).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('[data-testid="assembly-field-bar"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(host).toHaveAttribute("data-item-class", "generic");
      await expect(host).toHaveAttribute("data-item-host", "assembly");
      await expect(page.locator('[data-testid="assembly-mode-tab-content"]')).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await expect(page.locator('[data-testid="assembly-mode-tab-layout"]')).toBeVisible();
      await expect(page.locator('[data-testid="assembly-mode-tab-style"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="assembly-metadata-section"]')).toHaveCount(0);

      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
      await expect(page.locator('[data-testid="assembly-slot-bar"]')).toBeVisible();
      await expect(page.locator('[data-testid="assembly-slot-3"]')).toBeVisible({
        timeout: 10_000,
      });
      await expect(page.locator('[data-testid="assembly-page-regions"]')).toHaveCount(0);
      expect(pageOnly, "no /rest/pages or siteimpact reads for a generic item").toEqual([]);
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
      // C5 Live Proof (#8970): non-page item in Active Assembly with
      // Content/Layout only. Committed copy:
      // docs/ai-generated/proofs/issue-8970-non-page-routing.png
      await page.screenshot({
        path: "test-results/live-proof-8970-non-page-routing.png",
        fullPage: true,
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "Velocity, snippet, and page templates route to the right Design template host and class",
    { tag: ["@non-page-routing", "@design-template-editor"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const putBodies = [];
      await stubTemplates(page, putBodies);

      for (const [templateId, name, expectedClass, expectedSourceVisible] of [
        ["9101", "velocity.tpl", "snippet", true],
        ["9102", "snippet.tpl", "snippet", true],
        ["9104", "page.tpl", "page", true],
      ]) {
        await page.goto(cmsSpaUrl("design", { templateId }));
        const editor = page.locator('[data-testid="design-tpl-editor"]');
        await expect(editor).toBeVisible({ timeout: 20_000 });
        await expect(page.locator('[data-testid="design-tpl-editor-name"]')).toContainText(
          name,
          { timeout: 15_000 },
        );
        await expect(editor).toHaveAttribute("data-template-class", expectedClass);
        await expect(editor).toHaveAttribute(
          "data-template-host",
          expectedClass === "page" ? "page-layout" : "source-editor",
        );
        if (templateId === "9101") {
          await expect(editor).toHaveAttribute("data-template-velocity", "true");
        }
        await expect(
          page.locator('[data-testid="design-tpl-editor-output-format"]'),
        ).toBeVisible();
        const source = page.locator('[data-testid="design-tpl-editor-source-edit"]');
        await expect(source).toBeVisible();
        expect(await source.isEditable()).toBe(expectedSourceVisible);
      }
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "binary template hides the text source and saves bindings without templateSource",
    { tag: ["@non-page-routing", "@design-template-editor"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const putBodies = [];
      await stubTemplates(page, putBodies);
      await page.goto(cmsSpaUrl("design", { templateId: "9103" }));
      const editor = page.locator('[data-testid="design-tpl-editor"]');
      await expect(editor).toBeVisible({ timeout: 20_000 });
      await expect(editor).toHaveAttribute("data-template-class", "binary");
      await expect(editor).toHaveAttribute("data-template-host", "source-editor");
      await expect(editor).toHaveAttribute("data-template-binary", "true");
      await expect(
        page.locator('[data-testid="design-tpl-editor-binary-note"]'),
      ).toBeVisible({ timeout: 15_000 });
      await expect(
        page.locator('[data-testid="design-tpl-editor-source-edit"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="design-tpl-editor-output-format"]'),
      ).toContainText(/Binary/);

      await page.locator('[data-testid="design-tpl-binding-expr-0"]').fill(
        "$sys.item.fields.photo",
      );
      await page.locator('[data-testid="design-tpl-editor-save"]').click();
      await expect(page.locator('[data-testid="design-tpl-editor-notice"]')).toBeVisible({
        timeout: 15_000,
      });
      expect(putBodies.length).toBeGreaterThan(0);
      const saved = JSON.parse(putBodies[putBodies.length - 1]);
      const body = saved.TemplateDetail || saved;
      expect(body.templateSource).toBeUndefined();
      expect(body.assembler).toContain("binaryAssembler");
      expect(body.bindings[0].expression).toBe("$sys.item.fields.photo");
      await page.screenshot({
        path: "test-results/live-proof-8970-binary-template.png",
        fullPage: true,
      });
      assertQuietConsole(consoleErrors);
    },
  );
});
