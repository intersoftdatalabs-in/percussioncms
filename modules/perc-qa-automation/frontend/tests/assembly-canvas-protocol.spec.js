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
 * Assembly host — preview canvas protocol inline-commit/ack and drop wiring
 * (#9405, parent #8960), plus Style-mode preview region/widget selection
 * and hover sync (#9406).
 *
 * <p>Tags: {@code @assembly-canvas-protocol} {@code @explorer-active-assembly}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/assembly-canvas-protocol.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const path = require("node:path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const OLD_TEXT = "Welcome";
const NEW_TEXT = "Updated via inline commit";

function assemblySpaUrl(baseUrl, query = "") {
  const root = String(baseUrl || "").replace(/\/$/, "");
  const q = query.startsWith("?") ? query : query ? `?${query}` : "";
  const params = new URLSearchParams(q.startsWith("?") ? q.slice(1) : q);
  params.set("entry", "assembly");
  return `${root}/Rhythmyx/cm/app/spa.jsp?${params.toString()}`;
}

function fieldsBody(title) {
  return {
    contentId: "42",
    contentType: "percPage",
    name: "Home",
    checkoutUser: "Admin",
    revision: 1,
    fields: [{ name: "displaytitle", value: title }],
  };
}

function previewHtml(title, extraBody = "") {
  return `<!DOCTYPE html><html><body>
    <h1 data-perc-field="displaytitle">${title}</h1>
    <div data-region-id="Main" data-testid="canvas-region-main">
      <div data-widget-id="w2" data-testid="canvas-widget-w2">Hero</div>
      <div data-widget-id="w3" data-testid="canvas-widget-w3">Text</div>
    </div>
    <div data-region-id="Header" data-testid="canvas-region-header">
      <div data-widget-id="w1" data-testid="canvas-widget-w1">Template banner</div>
    </div>
    ${extraBody}
  </body></html>`;
}

function pageRegionsBody() {
  return [
    {
      name: "Main",
      type: "PAGE",
      editable: true,
      widgets: [
        { id: "w2", name: "Hero", type: "hero", editable: true },
        { id: "w3", name: "Text", type: "text", editable: true },
      ],
    },
    {
      name: "Header",
      type: "PAGE",
      editable: false,
      widgets: [
        { id: "w1", name: "Template banner", type: "banner", editable: false },
      ],
    },
  ];
}

function fieldValue(rows, name) {
  const row = rows.find((item) => (item.name || item.Name) === name);
  return row ? String(row.value ?? row.Value ?? "") : undefined;
}

async function installAssemblyRoutes(page, options = {}) {
  const titleState = options.title || { current: OLD_TEXT };
  const fieldsByItem = options.fieldsByItem || {};
  const contentTypeByType = options.contentTypeByType || {};
  const extraPreviewHtml = options.extraPreviewHtml || "";
  const puts = [];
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
  await page.route("**/itemmanagement/workflow/getTransitions/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ stateName: "Draft", transitionTriggers: [] }),
    });
  });
  await page.route("**/itemmanagement/workflow/checkOut/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.route("**/rest/editor/items/**/checkout", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.route("**/itemmanagement/item/fields/**", async (route) => {
    const itemMatch = route
      .request()
      .url()
      .match(/\/itemmanagement\/item\/fields\/([^/?#]+)/);
    const itemId = itemMatch ? decodeURIComponent(itemMatch[1]) : "";
    if (route.request().method() === "PUT") {
      puts.push(route.request().postData() || "");
      if (options.putStatus) {
        await route.fulfill({
          status: options.putStatus,
          contentType: "application/json",
          body: JSON.stringify({ message: "rejected" }),
        });
        return;
      }
      try {
        const parsed = JSON.parse(route.request().postData() || "{}");
        const rows = parsed.fields || parsed.Fields || [];
        const title = rows.find((row) => (row.name || row.Name) === "displaytitle");
        if (title) {
          titleState.current = String(title.value ?? title.Value ?? titleState.current);
        }
      } catch {
        // Keep the previous text when the body cannot be read.
      }
    }
    if (Object.prototype.hasOwnProperty.call(fieldsByItem, itemId)) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(fieldsByItem[itemId]),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(fieldsBody(titleState.current)),
    });
  });
  await page.route("**/services/contenttypes/**", async (route) => {
    const typeMatch = route
      .request()
      .url()
      .match(/\/services\/contenttypes\/([^/?#]+)/);
    const typeName = typeMatch ? decodeURIComponent(typeMatch[1]) : "";
    if (Object.prototype.hasOwnProperty.call(contentTypeByType, typeName)) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(contentTypeByType[typeName]),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        name: "percPage",
        fields: [
          {
            name: "displaytitle",
            label: "Display title",
            control: "sys_EditBox",
            required: true,
          },
        ],
      }),
    });
  });
  await page.route("**/rest/pages/42/layout-style-overrides", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: "42",
          name: "Home",
          siteName: "SiteA",
          folderPath: "/About/",
          templateName: "Generic",
          body: pageRegionsBody(),
          head: '<meta name="generator" content="perc">',
        }),
      });
      return;
    }
    const raw = route.request().postData() || "";
    let payload = {};
    try {
      const parsed = JSON.parse(raw);
      payload = parsed?.PageLayoutStyleOverrides || parsed;
    } catch {
      payload = {};
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: "42",
        name: "Home",
        siteName: "SiteA",
        folderPath: "/About/",
        templateName: "Generic",
        body: Array.isArray(payload.body) ? payload.body : pageRegionsBody(),
        head: '<meta name="generator" content="perc">',
      }),
    });
  });
  await page.route("**/pagemanagement/template/Generic**", async (route) => {
    await route.fulfill({ status: 404, body: "{}" });
  });
  await page.route("**/pagemanagement/widget**", async (route) => {
    await route.fulfill({ status: 404, body: "{}" });
  });
  await page.route("**/assembler/render**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: previewHtml(titleState.current, extraPreviewHtml),
    });
  });
  return puts;
}

function watchNoise(page) {
  const consoleErrors = [];
  page.on("pageerror", (err) => consoleErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  return consoleErrors;
}

function assertQuiet(consoleErrors) {
  const serious = consoleErrors.filter(
    (t) =>
      !/favicon|ResizeObserver|net::ERR|404 \(Not Found\)|status of 400|status of 403|status of 409/i.test(
        t,
      ),
  );
  expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
}

test.describe("assembly host canvas protocol messages", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "inline commit saves through the host, answers with an in-frame ack, and rejects a blank required field",
    { tag: ["@assembly-canvas-protocol", "@explorer-active-assembly", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchNoise(page);
      const title = { current: OLD_TEXT };
      const puts = await installAssemblyRoutes(page, { title });
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const frame = page.frameLocator('[data-testid="assembly-preview-frame"]');
      const titleField = frame.locator(
        '[data-testid="assembly-inline-field-displaytitle"]',
      );
      await expect(titleField).toBeVisible({ timeout: 15_000 });
      await expect(titleField).toHaveText(OLD_TEXT);

      await titleField.fill(NEW_TEXT);
      await frame.locator('[data-testid="canvas-region-main"]').click();
      await expect(frame.locator('[data-testid="assembly-inline-ack"]')).toContainText(
        /Fields saved/i,
        { timeout: 15_000 },
      );
      await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(
        /Fields saved/i,
      );
      expect(puts.length).toBeGreaterThan(0);
      const saved = JSON.parse(puts[puts.length - 1]);
      const rows = saved.fields || saved.Fields || [];
      expect(fieldValue(rows, "displaytitle")).toBe(NEW_TEXT);
      await page.screenshot({
        path: path.join(
          __dirname,
          "..",
          "test-results",
          "live-proof-9405-canvas-protocol.png",
        ),
      });

      // Blank a required field: rejected ack in-frame, no extra PUT.
      const putCount = puts.length;
      await titleField.fill("");
      await frame.locator('[data-testid="canvas-region-main"]').click();
      await expect(frame.locator('[data-testid="assembly-inline-ack"]')).toHaveAttribute(
        "data-perc-inline-ack",
        "rejected",
        { timeout: 15_000 },
      );
      await expect(frame.locator('[data-testid="assembly-inline-ack"]')).toContainText(
        /required/i,
      );
      expect(puts.length).toBe(putCount);
      assertQuiet(consoleErrors);
    },
  );

  test(
    "rejects a snippet inline commit when the owner content-type schema cannot be loaded (#9453)",
    { tag: ["@assembly-canvas-protocol", "@explorer-active-assembly", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchNoise(page);
      const puts = await installAssemblyRoutes(page, {
        fieldsByItem: {
          "77": {
            contentId: "77",
            contentType: "percSnippet",
            name: "Snippet",
            checkoutUser: "Admin",
            revision: 1,
            fields: [{ name: "displaytitle", value: "Snippet title" }],
          },
        },
        // An unrecognized content-type detail resolves without a fields array:
        // the owner schema is unavailable and the commit must fail closed.
        contentTypeByType: { percSnippet: {} },
        extraPreviewHtml:
          '<span data-perc-field="displaytitle" data-assembly-content-id="77">Snippet title</span>',
      });
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const frame = page.frameLocator('[data-testid="assembly-preview-frame"]');
      const snippetTitle = frame.locator('[data-assembly-content-id="77"]');
      await expect(snippetTitle).toBeVisible({ timeout: 15_000 });
      await expect(snippetTitle).toHaveAttribute("contenteditable", "true", {
        timeout: 15_000,
      });

      await snippetTitle.evaluate((node) => {
        node.textContent = "Changed snippet title";
        node.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await expect(
        frame.locator('[data-testid="assembly-inline-ack"]'),
      ).toHaveAttribute("data-perc-inline-ack", "rejected", { timeout: 15_000 });
      await expect(
        frame.locator('[data-testid="assembly-inline-ack"]'),
      ).toContainText(/Could not save fields/i);
      await expect(
        page.locator('[data-testid="assembly-field-notice"]'),
      ).toContainText(/Could not save fields/i);
      expect(puts.length).toBe(0);
      await page.screenshot({
        path: path.join(
          __dirname,
          "..",
          "test-results",
          "live-proof-9453-owner-schema-reject.png",
        ),
      });
      assertQuiet(consoleErrors);
    },
  );

  test(
    "drop on an unlocked preview region adds a widget while a locked region rejects the drop",
    { tag: ["@assembly-canvas-protocol", "@explorer-active-assembly", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchNoise(page);
      await installAssemblyRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
      await expect(page.locator('[data-testid="assembly-page-regions"]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.locator('[data-testid="assembly-region-Main"]')).toBeVisible();
      const frame = page.frameLocator('[data-testid="assembly-preview-frame"]');
      await expect(frame.locator('[data-testid="canvas-region-main"]')).toBeVisible({
        timeout: 15_000,
      });

      await page.evaluate(() => {
        const iframe = document.querySelector(
          '[data-testid="assembly-preview-frame"]',
        );
        const doc = iframe.contentDocument;
        const region = doc.querySelector('[data-testid="canvas-region-main"]');
        const dt = new DataTransfer();
        // Real WidgetPalette producer payload (WIDGET_DRAG_MIME, #9439).
        dt.setData(
          "application/x-perc-layout-widget",
          JSON.stringify({
            kind: "widget",
            definitionId: "quote-def",
          }),
        );
        region.dispatchEvent(
          new DragEvent("dragover", {
            bubbles: true,
            cancelable: true,
            dataTransfer: dt,
          }),
        );
        region.dispatchEvent(
          new DragEvent("drop", {
            bubbles: true,
            cancelable: true,
            dataTransfer: dt,
          }),
        );
      });
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-2"]'),
      ).toContainText("quote-def", { timeout: 15_000 });

      await page.evaluate(() => {
        const iframe = document.querySelector(
          '[data-testid="assembly-preview-frame"]',
        );
        const doc = iframe.contentDocument;
        const region = doc.querySelector('[data-testid="canvas-region-header"]');
        const dt = new DataTransfer();
        // Real WidgetPalette producer payload (WIDGET_DRAG_MIME, #9439).
        dt.setData(
          "application/x-perc-layout-widget",
          JSON.stringify({
            kind: "widget",
            definitionId: "quote-def",
          }),
        );
        region.dispatchEvent(
          new DragEvent("dragover", {
            bubbles: true,
            cancelable: true,
            dataTransfer: dt,
          }),
        );
        region.dispatchEvent(
          new DragEvent("drop", {
            bubbles: true,
            cancelable: true,
            dataTransfer: dt,
          }),
        );
      });
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText(/Locked by the page template/, { timeout: 15_000 });
      await expect(
        page.locator('[data-testid^="assembly-region-widget-Header-"]'),
      ).toHaveCount(1);
      assertQuiet(consoleErrors);
    },
  );

  test(
    "style preview sketch and host target list stay in sync for region/widget selection and hover (#9406)",
    { tag: ["@assembly-canvas-protocol", "@explorer-active-assembly", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchNoise(page);
      await installAssemblyRoutes(page);
      await page.goto(
        assemblySpaUrl(BASE_URL, "contentId=42&templateId=7&mode=style"),
      );
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await page.locator('[data-testid="assembly-mode-tab-style"]').click();
      await expect(
        page.locator('[data-testid="assembly-style-css"]'),
      ).toBeVisible({ timeout: 15_000 });

      // Host target list renders every page region and its widgets.
      const mainRegion = page.locator(
        '[data-testid="assembly-style-target-region-Main"]',
      );
      const headerRegion = page.locator(
        '[data-testid="assembly-style-target-region-Header"]',
      );
      const mainWidget = page.locator(
        '[data-testid="assembly-style-target-widget-Main-w2"]',
      );
      await expect(mainRegion).toBeVisible();
      await expect(headerRegion).toBeVisible();
      await expect(mainWidget).toContainText("Hero");

      // Preview sketch carries annotated regions/widgets and the exact-origin bridge.
      const previewIframe = page.locator(
        '[data-testid="assembly-style-preview-iframe"]',
      );
      const previewDoc = page.frameLocator(
        '[data-testid="assembly-style-preview-iframe"]',
      );
      const previewRegion = previewDoc.locator(
        '[data-testid="assembly-style-preview-region-0"]',
      );
      const previewWidget = previewDoc.locator(
        '[data-testid="assembly-style-preview-region-0-widget-0"]',
      );
      await expect(previewRegion).toBeVisible({ timeout: 15_000 });
      await expect(previewWidget).toBeVisible({ timeout: 15_000 });
      const hostOrigin = await page.evaluate(() => window.location.origin);
      const srcdoc = (await previewIframe.getAttribute("srcdoc")) || "";
      expect(srcdoc).toContain("<script data-perc-preview-canvas-bridge>");
      expect(srcdoc).toContain(`"targetOrigin":"${hostOrigin}"`);
      expect(srcdoc).not.toContain('"targetOrigin":"*"');

      // Preview -> host: clicking a region selects its host row.
      await previewRegion.click({ position: { x: 5, y: 5 } });
      await expect(mainRegion).toHaveAttribute("data-selected", "true");

      // Preview -> host: clicking a widget selects the widget row.
      await previewWidget.click();
      await expect(mainWidget).toHaveAttribute("data-selected", "true");

      // Preview -> host: hovering a widget highlights the widget row.
      await previewWidget.hover();
      await expect(mainWidget).toHaveAttribute("data-hovered", "true");

      // Host -> preview: capture host/* protocol messages on the preview frame.
      await page.evaluate(() => {
        window.__percHostCanvasMessages = [];
        const iframe = document.querySelector(
          '[data-testid="assembly-style-preview-iframe"]',
        );
        iframe.contentWindow.addEventListener("message", (event) => {
          const data = event.data;
          if (
            data &&
            data.channel === "percussion.visual-canvas" &&
            typeof data.type === "string" &&
            data.type.startsWith("host/")
          ) {
            window.__percHostCanvasMessages.push({
              type: data.type,
              direction: data.direction,
              target: data.payload && data.payload.target,
              origin: event.origin,
            });
          }
        });
      });
      const hasHostMessage = (predicate) =>
        page.evaluate(
          ({ expectedType, kind, regionId, widgetId, origin }) =>
            (window.__percHostCanvasMessages || []).some((entry) => {
              const target = entry.target || {};
              return (
                entry.type === expectedType &&
                entry.direction === "host->canvas" &&
                entry.origin === origin &&
                target.kind === kind &&
                target.regionId === regionId &&
                (widgetId === undefined || target.widgetId === widgetId)
              );
            }),
          { ...predicate, origin: hostOrigin },
        );

      // Selecting from the host target list posts host/select.
      await page
        .locator('[data-testid="assembly-style-target-region-select-Header"]')
        .click();
      await expect(headerRegion).toHaveAttribute("data-selected", "true");
      await expect
        .poll(
          () =>
            hasHostMessage({
              expectedType: "host/select",
              kind: "region",
              regionId: "Header",
            }),
          { timeout: 10_000 },
        )
        .toBe(true);

      // Hovering from the host target list posts host/hover.
      await mainWidget.hover();
      await expect(mainWidget).toHaveAttribute("data-hovered", "true");
      await expect
        .poll(
          () =>
            hasHostMessage({
              expectedType: "host/hover",
              kind: "widget",
              regionId: "Main",
              widgetId: "w2",
            }),
          { timeout: 10_000 },
        )
        .toBe(true);

      // Leaving the target list clears the hover highlight.
      await page.locator('[data-testid="assembly-style-css"]').hover();
      await expect(mainWidget).not.toHaveAttribute("data-hovered", "true");

      // Existing Style behavior intact: viewport switcher resizes the sketch
      // and CSS override save persists to the marked head block.
      await page
        .locator('[data-testid="assembly-style-preview-viewport-mobile"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-style-preview-frame"]'),
      ).toHaveAttribute("data-viewport", "mobile");
      await page
        .locator('[data-testid="assembly-style-css"]')
        .fill(".hero { color: #b91c1c; }");
      await page.locator('[data-testid="assembly-style-save"]').click();
      await expect(
        page.locator('[data-testid="assembly-style-notice"]'),
      ).toContainText(/Style overrides saved/i, { timeout: 15_000 });

      await page.screenshot({
        path: path.join(
          __dirname,
          "..",
          "test-results",
          "live-proof-9406-style-preview-sync.png",
        ),
      });
      assertQuiet(consoleErrors);
    },
  );

  test(
    "host select/hover/viewport envelopes highlight the preview sketch, clear on null, and clean up on dispose (#9487)",
    { tag: ["@assembly-canvas-protocol", "@explorer-active-assembly", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchNoise(page);
      await installAssemblyRoutes(page);
      await page.goto(
        assemblySpaUrl(BASE_URL, "contentId=42&templateId=7&mode=style"),
      );
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await page.locator('[data-testid="assembly-mode-tab-style"]').click();
      await expect(
        page.locator('[data-testid="assembly-style-css"]'),
      ).toBeVisible({ timeout: 15_000 });

      const previewDoc = page.frameLocator(
        '[data-testid="assembly-style-preview-iframe"]',
      );
      const previewMainRegion = previewDoc.locator(
        '[data-testid="assembly-style-preview-region-0"]',
      );
      const previewHeaderRegion = previewDoc.locator(
        '[data-testid="assembly-style-preview-region-1"]',
      );
      const previewMainWidget = previewDoc.locator(
        '[data-testid="assembly-style-preview-region-0-widget-0"]',
      );
      const previewRoot = previewDoc.locator("html");
      await expect(previewMainRegion).toBeVisible({ timeout: 15_000 });
      await expect(previewHeaderRegion).toBeVisible();

      // The panel's initial host/viewport post lands on the sketch root.
      await expect(previewRoot).toHaveAttribute(
        "data-perc-viewport-preset",
        "desktop",
        { timeout: 10_000 },
      );
      await expect(previewRoot).toHaveAttribute(
        "data-perc-viewport-width",
        "1280",
      );

      // Host -> preview: selecting a host target stamps the sketch node.
      await page
        .locator('[data-testid="assembly-style-target-region-select-Header"]')
        .click();
      await expect(previewHeaderRegion).toHaveAttribute(
        "data-perc-canvas-selected",
        "true",
        { timeout: 10_000 },
      );
      await expect(previewMainRegion).not.toHaveAttribute(
        "data-perc-canvas-selected",
        "true",
      );

      // Host -> preview: hovering a host target stamps hover only; the
      // selection stamp survives.
      await page
        .locator('[data-testid="assembly-style-target-widget-Main-w2"]')
        .hover();
      await expect(previewMainWidget).toHaveAttribute(
        "data-perc-canvas-hovered",
        "true",
        { timeout: 10_000 },
      );
      await expect(previewHeaderRegion).toHaveAttribute(
        "data-perc-canvas-selected",
        "true",
      );

      // Host -> preview: switching the viewport restamps the sketch root
      // dataset attributes and CSS custom properties.
      await page
        .locator('[data-testid="assembly-style-preview-viewport-mobile"]')
        .click();
      await expect(previewRoot).toHaveAttribute(
        "data-perc-viewport-preset",
        "mobile",
        { timeout: 10_000 },
      );
      await expect(previewRoot).toHaveAttribute(
        "data-perc-viewport-width",
        "375",
      );
      await expect(previewRoot).toHaveAttribute(
        "data-perc-viewport-height",
        "812",
      );
      const viewportVars = await page.evaluate(() => {
        const iframe = document.querySelector(
          '[data-testid="assembly-style-preview-iframe"]',
        );
        const root = iframe.contentDocument.documentElement;
        return {
          width: root.style.getPropertyValue("--perc-viewport-width"),
          height: root.style.getPropertyValue("--perc-viewport-height"),
        };
      });
      expect(viewportVars).toEqual({ width: "375px", height: "812px" });

      await page.screenshot({
        path: path.join(
          __dirname,
          "..",
          "test-results",
          "live-proof-9487-canvas-host-envelopes.png",
        ),
      });

      // Null targets clear the stamps (validated host envelopes posted
      // through the real iframe window, exactly as the host posts them).
      await page.evaluate(() => {
        const iframe = document.querySelector(
          '[data-testid="assembly-style-preview-iframe"]',
        );
        const envelope = (type, payload) => ({
          channel: "percussion.visual-canvas",
          version: 1,
          direction: "host->canvas",
          type,
          payload,
        });
        iframe.contentWindow.postMessage(
          envelope("host/select", { target: null }),
          window.location.origin,
        );
        iframe.contentWindow.postMessage(
          envelope("host/hover", { target: null }),
          window.location.origin,
        );
      });
      await expect(previewHeaderRegion).not.toHaveAttribute(
        "data-perc-canvas-selected",
        "true",
        { timeout: 10_000 },
      );
      await expect(previewMainWidget).not.toHaveAttribute(
        "data-perc-canvas-hovered",
        "true",
      );

      // Disposing the in-frame bridge removes viewport markers and the
      // injected highlight stylesheet.
      const cleaned = await page.evaluate(() => {
        const iframe = document.querySelector(
          '[data-testid="assembly-style-preview-iframe"]',
        );
        iframe.contentWindow.__percCanvasSenderBridge.dispose();
        const root = iframe.contentDocument.documentElement;
        return {
          preset: root.getAttribute("data-perc-viewport-preset"),
          stylePresent:
            iframe.contentDocument.querySelector(
              "style[data-perc-canvas-host-highlight]",
            ) !== null,
        };
      });
      expect(cleaned).toEqual({ preset: null, stylePresent: false });
      assertQuiet(consoleErrors);
    },
  );
});
