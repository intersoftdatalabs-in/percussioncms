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
 * Active Assembly shared-asset placement gates on the server-authoritative
 * asset-widget drop criteria (#9844, parent #8960).
 *
 * <p>The host preloads {@code GET …/assetmanagement/asset/
 * assetWidgetDropCriteria/{pageId}/true} and places a dropped shared
 * asset only when some page widget's definition accepts the asset
 * content type. These specs mock that endpoint (route interception, the
 * assembly-canvas-protocol pattern) to prove all three verdicts on the
 * Layout panel drop surface: compatible places, incompatible refuses
 * with the incompatible explanation, and a failed lookup fails closed
 * with the lookup explanation — in the refusal cases no widget is
 * added to the region.</p>
 *
 * <p>Tags: {@code @assembly-asset-drop-criteria} {@code @explorer-active-assembly}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/assembly-asset-drop-criteria.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const path = require("node:path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const SHARED_ASSET_MIME = "application/x-perc-shared-asset";
const IMAGE_PAYLOAD = {
  assetId: "99-101-5",
  assetPath: "Assets/SiteA/hero.jpg",
  name: "hero.jpg",
  type: "percImageAsset",
};

function assemblySpaUrl(baseUrl, query = "") {
  const root = String(baseUrl || "").replace(/\/$/, "");
  const q = query.startsWith("?") ? query : query ? `?${query}` : "";
  const params = new URLSearchParams(q.startsWith("?") ? q.slice(1) : q);
  params.set("entry", "assembly");
  return `${root}/Rhythmyx/cm/app/spa.jsp?${params.toString()}`;
}

function previewHtml() {
  return `<!DOCTYPE html><html><body>
    <h1 data-perc-field="displaytitle">Welcome</h1>
    <div data-region-id="Main"><div data-widget-id="w2">Hero</div></div>
    <div data-region-id="Header"><div data-widget-id="w1">Template banner</div></div>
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

/**
 * Install the mocked CMS routes the assembly host needs, plus the
 * drop-criteria endpoint under test. {@code options.criteria} is the
 * compatible/incompatible/lookup-failure scenario:
 * `{ status: 200, supportedCtypes: [...] }` or `{ status: 500 }`.
 * Returns the recorded criteria request URLs.
 */
async function installRoutes(page, options = {}) {
  const criteriaRequests = [];
  const criteria = options.criteria || {
    status: 200,
    supportedCtypes: ["percImageAsset"],
  };
  await page.route("**/assetmanagement/asset/assetWidgetDropCriteria/**", async (route) => {
    criteriaRequests.push(route.request().url());
    if (criteria.status === 200) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          AssetDropCriteria: [
            {
              ownerId: "42",
              widgetId: "w2",
              widgetName: "Hero",
              supportedCtypes: criteria.supportedCtypes,
              appendSupport: false,
              multiItemSupport: false,
              existingAsset: false,
              assetShared: false,
              relationshipId: -1,
            },
          ],
        }),
      });
      return;
    }
    await route.fulfill({
      status: criteria.status,
      contentType: "application/json",
      body: JSON.stringify({ message: "drop criteria unavailable" }),
    });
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
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "Admin",
        revision: 1,
        fields: [{ name: "displaytitle", value: "Welcome" }],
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
  });
  await page.route("**/pagemanagement/template/Generic**", async (route) => {
    await route.fulfill({ status: 404, body: "{}" });
  });
  // Widget catalog (GET pagemanagement/widget): one image definition the
  // token heuristic can pick once the server verdict allows the type.
  await page.route("**/pagemanagement/widget**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        { id: "img-def", name: "Image", type: "image" },
        { id: "quote-def", name: "Quote", type: "system" },
      ]),
    });
  });
  await page.route("**/assembler/render**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: previewHtml(),
    });
  });
  return criteriaRequests;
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
      !/favicon|ResizeObserver|net::ERR|404 \(Not Found\)|status of 400|status of 403|status of 409|status of 500/i.test(
        t,
      ),
  );
  expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
}

/** Open the assembly host on the mocked page and settle the criteria preload. */
async function openLayoutWithCriteria(page, criteriaRequests) {
  await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
  await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
    timeout: 20_000,
  });
  await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
  await expect(page.locator('[data-testid="assembly-page-regions"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="assembly-region-Main"]')).toBeVisible();
  // The host preloads drop criteria with the page context; wait until
  // the lookup has been issued and the resolved verdict applied.
  await expect
    .poll(() => criteriaRequests.length, { timeout: 15_000 })
    .toBeGreaterThan(0);
  expect(criteriaRequests[0]).toContain("/assetWidgetDropCriteria/42/true");
  await page.waitForTimeout(500);
}

/** Dispatch a shared-asset drop on a Page regions panel region row. */
async function dropSharedAsset(page, regionTestId, payload) {
  await page.evaluate(
    ({ regionTestId: testId, payload: body }) => {
      const region = document.querySelector(`[data-testid="${testId}"]`);
      const dt = new DataTransfer();
      dt.setData("application/x-perc-shared-asset", JSON.stringify(body));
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
    },
    { regionTestId, payload },
  );
}

test.describe("assembly shared-asset drop criteria (#9844)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "places a shared asset the server drop criteria accept",
    { tag: ["@assembly-asset-drop-criteria", "@explorer-active-assembly", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchNoise(page);
      const criteriaRequests = await installRoutes(page, {
        criteria: { status: 200, supportedCtypes: ["percImageAsset"] },
      });
      await openLayoutWithCriteria(page, criteriaRequests);

      await dropSharedAsset(page, "assembly-region-Main", IMAGE_PAYLOAD);

      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-2"]'),
      ).toContainText("hero.jpg", { timeout: 15_000 });
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText(/placed/i);
      await page.screenshot({
        path: path.join(
          __dirname,
          "..",
          "test-results",
          "live-proof-9844-asset-drop-criteria.png",
        ),
      });
      assertQuiet(consoleErrors);
    },
  );

  test(
    "refuses a shared asset no page widget accepts, with an explanation",
    { tag: ["@assembly-asset-drop-criteria", "@explorer-active-assembly", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchNoise(page);
      const criteriaRequests = await installRoutes(page, {
        criteria: { status: 200, supportedCtypes: ["percRichTextAsset"] },
      });
      await openLayoutWithCriteria(page, criteriaRequests);

      await dropSharedAsset(page, "assembly-region-Main", IMAGE_PAYLOAD);

      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText(/not compatible with any widget/i, { timeout: 15_000 });
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-2"]'),
      ).toHaveCount(0);
      assertQuiet(consoleErrors);
    },
  );

  test(
    "fails closed when the drop-criteria lookup fails",
    { tag: ["@assembly-asset-drop-criteria", "@explorer-active-assembly", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchNoise(page);
      const criteriaRequests = await installRoutes(page, {
        criteria: { status: 500 },
      });
      await openLayoutWithCriteria(page, criteriaRequests);

      await dropSharedAsset(page, "assembly-region-Main", IMAGE_PAYLOAD);

      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText(/Could not verify/i, { timeout: 15_000 });
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-2"]'),
      ).toHaveCount(0);
      assertQuiet(consoleErrors);
    },
  );
});
