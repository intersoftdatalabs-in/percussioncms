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
 * Assembly host — inline widget-asset binary/image upload (spec 998 FR-010
 * follow-up #9197): Layout-mode widget rows whose image/file asset carries a
 * content id replace the binary through the existing item editor binary
 * endpoint, refresh the canvas preview immediately, refuse non-image/oversized
 * picks and upload failures inline, warn before mutating a shared asset with
 * the existing detach flow, and disable uploads while another user holds the
 * page checkout.
 *
 * <p>Tags: {@code @assembly-asset-binary} {@code @spec998}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/assembly-asset-binary-upload.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

function assemblySpaUrl(baseUrl, query = "") {
  const root = String(baseUrl || "").replace(/\/$/, "");
  const params = new URLSearchParams(query);
  params.set("entry", "assembly");
  return `${root}/Rhythmyx/cm/app/spa.jsp?${params.toString()}`;
}

function fieldsBody(overrides = {}) {
  return {
    contentId: "42",
    contentType: "percPage",
    name: "Home",
    checkoutUser: "Admin",
    revision: 1,
    fields: [
      { name: "displaytitle", value: "Welcome" },
      { name: "sys_title", value: "Home" },
    ],
    ...overrides,
  };
}

const PREVIEW_HTML = `<!DOCTYPE html><html><body><h1>Assembled page</h1></body></html>`;

function unwrapOverridesPut(raw) {
  const parsed = JSON.parse(raw || "{}");
  return parsed?.PageLayoutStyleOverrides || parsed;
}

/**
 * @param {import("@playwright/test").Page} page
 * @param {{ lockedByOther?: boolean, failUploadStatus?: number }} [options]
 */
async function installAssetBinaryRoutes(page, options = {}) {
  const state = {
    binaryUploads: [],
    binaryUploadBodies: [],
    overrideGets: 0,
    pagePuts: [],
    previewLoads: 0,
    detachCalls: [],
    detached: false,
    failUploadStatus: options.failUploadStatus || 0,
  };
  const assetWidgets = () => [
    {
      id: "w2",
      name: "Hero",
      type: "image",
      editable: true,
      scope: "local",
      asset: {
        id: "1-101-55",
        name: "hero.jpg",
        type: "percImageAsset",
        fields: [{ name: "img_filename", value: "hero.jpg" }],
      },
    },
    state.detached
      ? {
          id: "w3",
          name: "Banner",
          type: "image",
          editable: true,
          scope: "local",
          asset: {
            id: "1-101-100",
            name: "banner-local.jpg",
            type: "percImageAsset",
            fields: [{ name: "img_filename", value: "banner-local.jpg" }],
          },
        }
      : {
          id: "w3",
          name: "Banner",
          type: "image",
          editable: true,
          scope: "shared",
          asset: {
            id: "1-101-99",
            name: "banner.jpg",
            folderPath: "Assets/SiteA",
            type: "percImageAsset",
          },
        },
  ];
  function pageBody() {
    return [
      {
        name: "Header",
        type: "TEMPLATE",
        editable: false,
        widgets: [{ id: "w1", name: "Nav", type: "nav", editable: false }],
      },
      { name: "Main", type: "PAGE", editable: true, widgets: assetWidgets() },
    ];
  }
  await page.route("**/services/actions/find/templates/**", (route) =>
    route.fulfill({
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
  await page.route("**/services/assembly/slot-relationships/canvas**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ownerId: 42, templateId: 7, slots: [] }),
    }),
  );
  await page.route("**/rest/editor/items/**/checkout", (route) =>
    route.fulfill(
      options.lockedByOther
        ? // Another user holds the lock: the checkout POST fails 409, so the
          // host only knows the holder from the fields payload.
          {
            status: 409,
            contentType: "application/json",
            body: JSON.stringify({ message: "Checked out to another user" }),
          }
        : {
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({}),
          },
    ),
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
  await page.route("**/itemmanagement/item/getitemdates/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemDates: { itemId: "42", startDate: "", endDate: "", comments: "" },
      }),
    }),
  );
  await page.route("**/itemmanagement/item/fields/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        fieldsBody(options.lockedByOther ? { checkoutUser: "OtherUser" } : {}),
      ),
    }),
  );
  await page.route("**/services/contenttypes/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        name: "percPage",
        fields: [
          { name: "displaytitle", label: "Display title", control: "sys_EditBox" },
          { name: "sys_title", label: "Title", control: "sys_EditBox" },
        ],
      }),
    }),
  );
  await page.route("**/assembler/render**", (route) => {
    state.previewLoads += 1;
    return route.fulfill({
      status: 200,
      contentType: "text/html",
      body: PREVIEW_HTML,
    });
  });
  await page.route("**/rest/pages/42/layout-style-overrides", async (route) => {
    if (route.request().method() === "GET") {
      state.overrideGets += 1;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: "42",
          name: "Home",
          siteName: "SiteA",
          folderPath: "/About/",
          templateName: "Generic",
          body: pageBody(),
          head: "",
        }),
      });
    }
    const raw = route.request().postData() || "";
    state.pagePuts.push(raw);
    const payload = unwrapOverridesPut(raw);
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: "42",
        name: "Home",
        siteName: "SiteA",
        folderPath: "/About/",
        templateName: "Generic",
        body: Array.isArray(payload.body) ? payload.body : pageBody(),
        head: "",
      }),
    });
  });
  await page.route("**/pagemanagement/template/Generic**", (route) =>
    route.fulfill({ status: 404, body: "{}" }),
  );
  await page.route("**/pagemanagement/widget**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/xml",
      body:
        "<WidgetSummaryList>" +
        "<WidgetSummary><id>image-def</id><name>Image</name><label>Image</label><type>image</type></WidgetSummary>" +
        "</WidgetSummaryList>",
    }),
  );
  await page.route("**/rest/pages/42/widgets/w3/asset/detach", (route) => {
    state.detachCalls.push(route.request().url());
    state.detached = true;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        assetId: "1-101-100",
        name: "banner-local.jpg",
        scope: "local",
      }),
    });
  });
  await page.route("**/itemmanagement/item/binary/**", async (route) => {
    const req = route.request();
    state.binaryUploads.push({ method: req.method(), url: req.url() });
    state.binaryUploadBodies.push(req.postData() || "");
    if (state.failUploadStatus) {
      return route.fulfill({
        status: state.failUploadStatus,
        contentType: "application/json",
        body: JSON.stringify({ message: "Forbidden" }),
      });
    }
    const url = req.url();
    const match = /\/item\/binary\/([^/]+)\/([^/]+)$/.exec(url);
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        contentId: match ? decodeURIComponent(match[1]) : "",
        field: match ? decodeURIComponent(match[2]) : "img",
        filename: "new-hero.png",
        contentType: "image/png",
        present: true,
      }),
    });
  });
  return state;
}

function watchConsole(page) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      errors.push(msg.text());
    }
  });
  return errors;
}

function assertQuietConsole(consoleErrors) {
  const serious = consoleErrors.filter(
    (t) =>
      !/favicon|net::ERR|status of 40[03]/i.test(String(t)) &&
      !/Failed to load resource/i.test(String(t)),
  );
  expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
}

const PNG_UPLOAD = {
  name: "new-hero.png",
  mimeType: "image/png",
  buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
};

async function openLayout(page) {
  await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
  await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
    timeout: 20_000,
  });
  await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
  await expect(page.locator('[data-testid="assembly-layout-panel"]')).toBeVisible();
}

test.describe("assembly host inline asset binary upload (#9197)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsAdmin(page);
    await page.evaluate(() => localStorage.clear());
  });

  test(
    "replaces a local image asset inline and refreshes the preview",
    { tag: ["@assembly-asset-binary", "@spec998"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const state = await installAssetBinaryRoutes(page);
      await openLayout(page);

      const input = page.locator(
        '[data-testid="assembly-region-widget-asset-binary-Main-0"]',
      );
      await expect(input).toBeVisible();
      await expect(input).toHaveAttribute("data-kind", "image");
      const previewLoadsBefore = state.previewLoads;
      const overrideGetsBefore = state.overrideGets;

      await input.setInputFiles(PNG_UPLOAD);
      await expect
        .poll(() => state.binaryUploads.length, { timeout: 10_000 })
        .toBe(1);
      expect(state.binaryUploads[0].method).toBe("PUT");
      expect(state.binaryUploads[0].url).toContain(
        "/itemmanagement/item/binary/1-101-55/img",
      );
      expect(state.binaryUploadBodies[0]).toContain("new-hero.png");

      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText(/Asset file updated/i, { timeout: 10_000 });
      // Immediate canvas refresh: fresh override read + preview iframe reload.
      await expect
        .poll(() => state.overrideGets, { timeout: 10_000 })
        .toBeGreaterThan(overrideGetsBefore);
      await expect
        .poll(() => state.previewLoads, { timeout: 10_000 })
        .toBeGreaterThan(previewLoadsBefore);

      await page.screenshot({
        path: "test-results/live-proof-9197-asset-binary-upload.png",
        fullPage: true,
      });
      await expectNoSeriousA11yViolations(page, {
        scope:
          '[data-testid="assembly-region-widget-asset-binary-pick-Main-0"]',
        disabledRules: ["color-contrast"],
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "shows validation errors inline and does not mutate page state",
    { tag: ["@assembly-asset-binary", "@spec998"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const state = await installAssetBinaryRoutes(page);
      await openLayout(page);

      const input = page.locator(
        '[data-testid="assembly-region-widget-asset-binary-Main-0"]',
      );
      await input.setInputFiles({
        name: "notes.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("not an image"),
      });
      await expect(
        page.locator(
          '[data-testid="assembly-region-widget-asset-binary-error-Main-0"]',
        ),
      ).toContainText(/Only an image file/i);
      expect(state.binaryUploads).toEqual([]);

      // A server refusal surfaces inline on the widget row, untouched page.
      state.failUploadStatus = 403;
      await input.setInputFiles(PNG_UPLOAD);
      await expect(
        page.locator(
          '[data-testid="assembly-region-widget-asset-binary-error-Main-0"]',
        ),
      ).toContainText(/not allowed to upload an image/i, { timeout: 10_000 });
      expect(state.binaryUploads.length).toBe(1);
      expect(state.pagePuts).toEqual([]);
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-scope-Main-0"]'),
      ).toHaveAttribute("data-scope", "local");
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "warns before mutating a shared asset and links the detach flow",
    { tag: ["@assembly-asset-binary", "@spec998"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const state = await installAssetBinaryRoutes(page);
      await openLayout(page);

      const sharedInput = page.locator(
        '[data-testid="assembly-region-widget-asset-binary-Main-1"]',
      );
      await sharedInput.setInputFiles(PNG_UPLOAD);
      const warning = page.locator(
        '[data-testid="assembly-region-widget-asset-binary-shared-warning-Main-1"]',
      );
      await expect(warning).toBeVisible();
      await expect(warning).toContainText(/used elsewhere/i);
      expect(state.binaryUploads).toEqual([]);

      // Confirm the warning -> upload the shared asset item.
      await page
        .locator(
          '[data-testid="assembly-region-widget-asset-binary-shared-confirm-Main-1"]',
        )
        .click();
      await expect
        .poll(() => state.binaryUploads.length, { timeout: 10_000 })
        .toBe(1);
      expect(state.binaryUploads[0].url).toContain(
        "/itemmanagement/item/binary/1-101-99/img",
      );

      // The warning's detach action reuses the existing shared->local flow and
      // never uploads the shared original.
      await sharedInput.setInputFiles(PNG_UPLOAD);
      await page
        .locator(
          '[data-testid="assembly-region-widget-asset-binary-shared-detach-Main-1"]',
        )
        .click();
      await expect
        .poll(() => state.detachCalls.length, { timeout: 10_000 })
        .toBe(1);
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-scope-Main-1"]'),
      ).toHaveAttribute("data-scope", "local", { timeout: 10_000 });
      expect(state.binaryUploads.length).toBe(1);
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "disables asset binary upload while another user holds the checkout",
    { tag: ["@assembly-asset-binary", "@spec998"] },
    async ({ page }) => {
      const state = await installAssetBinaryRoutes(page, {
        lockedByOther: true,
      });
      await openLayout(page);

      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-binary-Main-0"]'),
      ).toBeDisabled();
      await expect(
        page.locator(
          '[data-testid="assembly-region-widget-asset-binary-locked-Main-0"]',
        ),
      ).toContainText(/checked out by another user/i);
      expect(state.binaryUploads).toEqual([]);
    },
  );
});
