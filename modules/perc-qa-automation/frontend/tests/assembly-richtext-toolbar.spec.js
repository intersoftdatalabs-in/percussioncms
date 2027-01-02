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
 * Assembly host — rich-text toolbar overlay for inline HTML editing
 * (R15 / #8118).
 *
 * <p>Tags: {@code @assembly-richtext-toolbar} {@code @explorer-active-assembly}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/assembly-richtext-toolbar.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const {
  loginAsAdmin,
  adminBasicAuthHeaders,
  BASE_URL,
} = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

const OLD_HTML = "<p>About the site</p>";

function assemblySpaUrl(baseUrl, query = "") {
  const root = String(baseUrl || "").replace(/\/$/, "");
  const q = query.startsWith("?") ? query : query ? `?${query}` : "";
  const params = new URLSearchParams(q.startsWith("?") ? q.slice(1) : q);
  params.set("entry", "assembly");
  return `${root}/Rhythmyx/cm/app/spa.jsp?${params.toString()}`;
}

function fieldsBody(html) {
  return {
    contentId: "42",
    contentType: "percPage",
    name: "Home",
    checkoutUser: "Admin",
    fields: [
      { name: "displaytitle", value: "Welcome" },
      { name: "description", value: html },
    ],
  };
}

function previewHtml(html) {
  return `<!DOCTYPE html><html><body>
    <h1 data-perc-field="displaytitle">Welcome</h1>
    <div class="PsAaField" id='[3,42,7,0,0,0,0,1,0,0,0,"description",42,"Body",0]'>${html}</div>
  </body></html>`;
}

/**
 * @param {import("@playwright/test").Page} page
 * @param {{ html?: { current: string } }} options
 */
async function installAssemblyRoutes(page, options) {
  const htmlState = options.html || { current: OLD_HTML };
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
  await page.route("**/itemmanagement/workflow/checkOut/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  // Incidental page-overrides probe for fixture item 42: 404 (filtered by
  // the console guard) instead of depending on live-cell item state.
  await page.route("**/rest/pages/*/layout-style-overrides**", async (route) => {
    await route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ error: "not a page" }),
    });
  });
  await page.route("**/rest/editor/items/**/checkout", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  // Incidental workflow chrome: the spec exercises the rich-text toolbar, so
  // keep item 42's transitions hermetic instead of depending on a live item.
  await page.route("**/services/itemmanagement/workflow/getTransitions/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemStateTransition: {
          itemId: "42",
          stateName: "Draft",
          transitionTriggers: ["Submit"],
        },
      }),
    }),
  );
  await page.route("**/itemmanagement/item/fields/**", async (route) => {
    if (route.request().method() === "PUT") {
      puts.push(route.request().postData() || "");
      try {
        const parsed = JSON.parse(route.request().postData() || "{}");
        const rows = parsed.fields || parsed.Fields || [];
        const description = rows.find((row) => (row.name || row.Name) === "description");
        if (description) {
          htmlState.current = String(description.value ?? description.Value ?? htmlState.current);
        }
      } catch {
        // Keep the previous HTML when the body cannot be read.
      }
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(fieldsBody(htmlState.current)),
    });
  });
  await page.route("**/services/contenttypes/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        name: "percPage",
        fields: [
          { name: "displaytitle", label: "Display title", control: "sys_EditBox" },
          {
            name: "description",
            label: "Body",
            control: "sys_default_richtext_editor",
          },
        ],
      }),
    });
  });
  await page.route("**/assembler/render**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: previewHtml(htmlState.current),
    });
  });
  return puts;
}

function watchNoise(page) {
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
      u.includes("checkoutedit.xml") ||
      u.includes("contenteditorurls.html") ||
      u.includes("sys_ceSupport") ||
      u.includes("sys_cxSupport/")
    ) {
      blocked.push(u);
    }
  });
  return { blocked, consoleErrors };
}

const PATH_FOLDER = `${BASE_URL}/Rhythmyx/services/pathmanagement/path/folder`;

function isAssetsFolderList(url) {
  let decoded = String(url || "");
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    /* Keep the raw URL when a segment is not valid encoding. */
  }
  const path = decoded.split("?")[0].replace(/\/+$/, "");
  // The picker lists /Assets through //Folders/$System$/Assets.
  return /\/paginatedFolder\/(?:Folders\/\$System\$\/)?Assets$/.test(path);
}

/**
 * Fresh-cell H2 /Assets is empty (#9635): on the long-lived warm cell where
 * #9571 was developed, accumulated assets made {@code pickFirstAssetItem}
 * pass, but a fresh {@code qa-up} install seeds no asset items, so the
 * picker shows no item rows under /Assets. Follow the established peer
 * pattern ({@code explorer-change-page-template.spec.js}
 * {@code stubOneAssetInAssets}): stub the /Assets folder listing with one
 * image row that reuses a real content id so selection/preview lookups
 * resolve against a real component. Everything downstream of the pick
 * (render-link resolve) was already stubbed hermetically in this spec.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} itemId real content id backing the stubbed row
 */
async function stubOneAssetInAssets(page, itemId) {
  // The picker preview pane resolves the focused stub row through the
  // live assetViewUrl endpoint (with the backing page's id); on a fresh
  // cell that endpoint logs Assembly XSL TransformerException ERRORs
  // (contentEdit.xsl secure-processing, #9635). The preview is incidental
  // chrome here — fulfill it empty so the run stays server-log clean.
  await page.route("**/assetmanagement/asset/assetViewUrl/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/plain",
      body: "",
    }),
  );
  await page.route("**/pathmanagement/path/paginatedFolder/**", (route) => {
    if (!isAssetsFolderList(route.request().url())) {
      return route.continue();
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        PagedItemList: {
          childrenCount: 1,
          startIndex: 0,
          childrenInPage: [
            {
              id: itemId,
              name: "logo.png",
              path: "/Assets/logo.png",
              folderPath: "/Assets",
              type: "percImageAsset",
              category: "asset",
              leaf: true,
            },
          ],
        },
      }),
    });
  });
}

/**
 * Flatten a wire id (string, number, or Jackson GUID object) to a scalar,
 * mirroring the product {@code unwrapExplorerWireId}
 * ({@code WebUI/src/main/ts/api/contentExplorer/pathItemId.ts}).
 *
 * @param {unknown} raw
 * @returns {string} scalar id text, or "" when unusable
 */
function unwrapWireId(raw) {
  if (raw == null || raw === "") {
    return "";
  }
  if (typeof raw === "number" || typeof raw === "string") {
    return String(raw).trim();
  }
  if (typeof raw === "object") {
    const rec = raw;
    const stringValue = rec.stringValue ?? rec.string_value;
    if (typeof stringValue === "string" && stringValue.trim()) {
      return stringValue.trim();
    }
    if (rec.id != null) {
      return unwrapWireId(rec.id);
    }
    const host = rec.hostId ?? rec.host_id;
    const type = rec.type;
    const uuid = rec.uuid;
    if (host != null && type != null && uuid != null) {
      return `${host}-${type}-${uuid}`;
    }
  }
  return "";
}

/**
 * Whether {@code text} is a content id the picker confirm path can parse:
 * a positive numeric id, or a Percussion GUID {@code host-type-uuid} whose
 * last segment is the content id (same rule as the product
 * {@code parseExplorerContentId}).
 *
 * @param {string} text
 * @returns {boolean}
 */
function isParseableContentId(text) {
  const value = String(text || "").trim();
  if (/^[1-9]\d*$/.test(value)) {
    return Number(value) <= 2_147_483_647;
  }
  const guid = /^(\d+)-(\d+)-(\d+)$/.exec(value);
  if (!guid) {
    return false;
  }
  const contentId = Number(guid[3]);
  return contentId >= 1 && contentId <= 2_147_483_647;
}

/**
 * Fetch a real content id from the seeded Pages tree to back the stubbed
 * asset row (peer pattern: reuse a real id so selection does not look up
 * a missing component summary). Seeded listings return GUID-shaped ids
 * ({@code host-type-uuid}), so accept any id {@code parseExplorerContentId}
 * can parse and prefer an actual leaf item over a folder row.
 *
 * @param {import("@playwright/test").APIRequestContext} request
 * @returns {Promise<string>} parseable content id, or "" when none found
 */
async function fetchRealContentId(request) {
  const headers = adminBasicAuthHeaders();
  for (const folder of ["Sites/Corporate_Investments/Pages", "Sites"]) {
    const res = await request
      .get(`${PATH_FOLDER}/${folder}`, { headers })
      .catch(() => null);
    if (!res || res.status() !== 200) {
      continue;
    }
    let body = {};
    try {
      body = await res.json();
    } catch {
      /* Non-JSON body: no PathItem list to read. */
    }
    const raw = body?.PathItem ?? body?.pathItem ?? [];
    const items = Array.isArray(raw) ? raw : [raw];
    const parseable = items
      .map((item) => ({ item, id: unwrapWireId(item?.id) }))
      .filter(({ id }) => isParseableContentId(id));
    const preferred =
      parseable.find(({ item }) => item?.leaf === true) ?? parseable[0];
    if (preferred) {
      return preferred.id;
    }
  }
  return "";
}

/**
 * Hermetic inline render-link preview for the managed browse picks
 * (#9571): the ContentBrowser tree reads the live H2 folders (with the
 * /Assets listing stubbed per {@code stubOneAssetInAssets} above), but the
 * resolved href/src + dependent ids come from this stub so assertions
 * stay deterministic. {@code ref.current} is mutable per leg.
 */
async function installRenderLinkRoute(page, ref) {
  await page.route("**/pagemanagement/renderlink/preview/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ InlineRenderLink: ref.current }),
    });
  });
}

const MANAGED_LINK_REF = {
  url: "https://qa.example.com/managed-page",
  title: "Managed Page",
  sys_dependentid: "4242",
  sys_dependentvariantid: "7",
};

const MANAGED_IMAGE_REF = {
  url: "https://qa.example.com/managed-image.png",
  title: "Managed Image",
  altText: "Managed alt",
  sys_dependentid: "5151",
};

/**
 * Drive the live picker tree into /Assets and down to the first item row
 * (the image confirm guard only accepts image-kind rows, #9571).
 */
async function pickFirstAssetItem(page) {
  const dialog = page.locator('[data-testid="content-browser"]');
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  const assetsRow = dialog
    .locator('[data-testid^="detail-row-"][data-row-kind="folder"]')
    .filter({ hasText: "Assets" })
    .first();
  await expect(assetsRow, "picker Assets folder row").toBeVisible({
    timeout: 30_000,
  });
  // Clicking a folder row reloads the list asynchronously; wait for that
  // folder's paginatedFolder response so row counts below are read from
  // the new folder's listing, not the stale previous one (#9635: the
  // immediate count check raced the load and re-clicked stale rows).
  const clickFolderAndWait = async (row) => {
    const loaded = page
      .waitForResponse(
        (res) =>
          res.url().includes("/paginatedFolder/") && res.status() === 200,
        { timeout: 30_000 },
      )
      .catch(() => null);
    await row.click();
    await loaded;
  };
  await clickFolderAndWait(assetsRow);
  // Descend folder rows until item rows appear (bounded walk).
  for (let depth = 0; depth < 5; depth += 1) {
    const itemRows = dialog.locator(
      '[data-testid^="detail-row-"][data-row-kind="item"]',
    );
    const folderRows = dialog.locator(
      '[data-testid^="detail-row-"][data-row-kind="folder"]',
    );
    await expect
      .poll(
        async () => (await itemRows.count()) + (await folderRows.count()),
        { timeout: 30_000 },
      )
      .toBeGreaterThan(0);
    if ((await itemRows.count()) > 0) {
      await itemRows.first().click();
      await expect(
        dialog.locator('[data-testid="content-browser-selection-summary"]'),
      ).toHaveText("1 selected", { timeout: 10_000 });
      return dialog;
    }
    await expect(folderRows.first(), "picker asset folder rows").toBeVisible({
      timeout: 30_000,
    });
    await clickFolderAndWait(folderRows.first());
  }
  throw new Error("no asset item rows found under /Assets within 5 levels");
}

/** Drive the live picker tree to the first item row under Pages. */
async function pickFirstPageItem(page) {
  const dialog = page.locator('[data-testid="content-browser"]');
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  for (const folderName of ["Sites", "Corporate_Investments", "Pages"]) {
    const folderRow = dialog
      .locator('[data-testid^="detail-row-"][data-row-kind="folder"]')
      .filter({ hasText: folderName })
      .first();
    await expect(folderRow, `picker folder row ${folderName}`).toBeVisible({
      timeout: 30_000,
    });
    await folderRow.click();
  }
  const itemRows = dialog.locator(
    '[data-testid^="detail-row-"][data-row-kind="item"]',
  );
  await expect(itemRows.first(), "picker item rows under Pages").toBeVisible({
    timeout: 30_000,
  });
  await itemRows.first().click();
  await expect(
    dialog.locator('[data-testid="content-browser-selection-summary"]'),
  ).toHaveText("1 selected", { timeout: 10_000 });
  return dialog;
}

/** Select the leading "About" word inside the inline rich-text region. */
async function selectLeadingWord(body) {
  await body.evaluate((el) => {
    const text = el.querySelector("p").firstChild;
    const range = el.ownerDocument.createRange();
    range.setStart(text, 0);
    range.setEnd(text, 5);
    const selection = el.ownerDocument.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
}

async function openToolbar(page) {
  await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
  const frame = page.frameLocator('[data-testid="assembly-preview-frame"]');
  const body = frame.locator('[data-testid="assembly-inline-field-description"]');
  await expect(body).toBeVisible({ timeout: 20_000 });
  await body.locator("p").click();
  const toolbar = page.locator('[data-testid="assembly-rich-toolbar"]');
  await expect(toolbar).toBeVisible({ timeout: 10_000 });
  return { frame, body, toolbar };
}

function assertQuiet(blocked, consoleErrors) {
  expect(blocked, `leftover AA/CE HTML must not be requested: ${blocked.join(" ")}`).toEqual([]);
  const serious = consoleErrors.filter(
    (t) =>
      !/favicon|ResizeObserver|net::ERR|404 \(Not Found\)|status of 400|status of 403|status of 409/i.test(
        t,
      ),
  );
  expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
}

test.describe("assembly host rich-text toolbar", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "selecting an inline rich-text region shows the toolbar, bolds, saves, and reloads",
    { tag: ["@assembly-richtext-toolbar", "@explorer-active-assembly", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const html = { current: OLD_HTML };
      const puts = await installAssemblyRoutes(page, { html });
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const frame = page.frameLocator('[data-testid="assembly-preview-frame"]');
      const body = frame.locator('[data-testid="assembly-inline-field-description"]');
      await expect(body).toBeVisible({ timeout: 15_000 });

      // No toolbar before the region is selected.
      await expect(page.locator('[data-testid="assembly-rich-toolbar"]')).toHaveCount(0);

      // Selecting the inline rich-text region displays the toolbar. Click
      // the region text itself: the painted node spans the full row width
      // and a click on its empty stretch targets the preview body.
      await body.locator("p").click();
      const toolbar = page.locator('[data-testid="assembly-rich-toolbar"]');
      await expect(toolbar).toBeVisible({ timeout: 10_000 });
      await expect(toolbar).toHaveAttribute("role", "toolbar");
      await expect(toolbar).toContainText("Body");

      // The open toolbar chrome itself is axe-clean.
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-rich-toolbar"]',
      });

      // Escape closes the toolbar; reselecting brings it back.
      await page.locator('[data-testid="assembly-rich-bold"]').press("Escape");
      await expect(page.locator('[data-testid="assembly-rich-toolbar"]')).toHaveCount(0);
      await body.locator("p").click();
      await expect(toolbar).toBeVisible({ timeout: 10_000 });

      // Arrow-key travel across toolbar buttons (single-tab-stop pattern).
      const bold = page.locator('[data-testid="assembly-rich-bold"]');
      const italic = page.locator('[data-testid="assembly-rich-italic"]');
      await bold.focus();
      await page.keyboard.press("ArrowRight");
      await expect(italic).toBeFocused();

      // Bold applies to the region, then Save persists it.
      await bold.click();
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML))
        .toContain("<strong>");
      expect(puts, "formatting without Save must not write").toEqual([]);
      await page.locator('[data-testid="assembly-field-save"]').click();
      await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(/saved/i, {
        timeout: 10_000,
      });
      expect(puts.length).toBeGreaterThan(0);
      expect(puts.some((bodyText) => bodyText.includes("<strong>"))).toBeTruthy();

      // Reload keeps the formatted HTML.
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.frameLocator('[data-testid="assembly-preview-frame"]');
      await expect
        .poll(async () =>
          reloaded
            .locator('[data-testid="assembly-inline-field-description"]')
            .evaluate((el) => el.innerHTML.trim()),
        )
        .toContain("<strong>");

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "an unsafe link address is refused without a save",
    { tag: ["@assembly-richtext-toolbar", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const puts = await installAssemblyRoutes(page, { html: { current: OLD_HTML } });
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      const frame = page.frameLocator('[data-testid="assembly-preview-frame"]');
      const body = frame.locator('[data-testid="assembly-inline-field-description"]');
      await expect(body).toBeVisible({ timeout: 20_000 });
      await body.locator("p").click();
      const toolbar = page.locator('[data-testid="assembly-rich-toolbar"]');
      await expect(toolbar).toBeVisible({ timeout: 10_000 });

      await page.locator('[data-testid="assembly-rich-link-url"]').fill("javascript:alert(1)");
      await page.locator('[data-testid="assembly-rich-link"]').click();
      await expect(page.locator('[data-testid="assembly-rich-link-error"]')).toBeVisible();
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML.trim()))
        .toBe(OLD_HTML);
      expect(puts, "refused link must not write").toEqual([]);
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "managed link browse inserts a picked page link at the selection (#9571)",
    { tag: ["@assembly-richtext-toolbar", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const renderLink = { current: MANAGED_LINK_REF };
      await installAssemblyRoutes(page, { html: { current: OLD_HTML } });
      await installRenderLinkRoute(page, renderLink);
      const { body } = await openToolbar(page);
      await selectLeadingWord(body);

      await page.locator('[data-testid="assembly-rich-link-browse"]').click();
      await expect(
        page.locator('[data-testid="assembly-rich-browse-dialog"]'),
      ).toBeVisible({ timeout: 10_000 });
      const dialog = await pickFirstPageItem(page);
      await dialog.locator('[data-testid="content-browser-confirm"]').click();

      await expect(
        page.locator('[data-testid="assembly-rich-browse-dialog"]'),
      ).toHaveCount(0, { timeout: 15_000 });
      await expect
        .poll(async () =>
          body.evaluate((el) => {
            const anchor = el.querySelector("a");
            return anchor
              ? `${anchor.getAttribute("href")}|${anchor.textContent}|${anchor.getAttribute("sys_dependentid")}|${anchor.getAttribute("rxinlineslot")}|${anchor.getAttribute("inlinetype")}`
              : "";
          }),
        )
        .toBe(
          "https://qa.example.com/managed-page|About|4242|103|rxhyperlink",
        );
      // Focus returns to the edited region after the pick.
      await expect
        .poll(async () =>
          body.evaluate((el) => el.ownerDocument.activeElement === el),
        )
        .toBe(true);
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "managed image browse inserts a picked image inline (#9571)",
    { tag: ["@assembly-richtext-toolbar", "@explorer"] },
    async ({ page, request }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const renderLink = { current: MANAGED_IMAGE_REF };
      await installAssemblyRoutes(page, { html: { current: OLD_HTML } });
      await installRenderLinkRoute(page, renderLink);
      // Fresh-cell /Assets is empty (#9635): stub one image row backed by
      // a real content id (peer pattern, see stubOneAssetInAssets).
      const assetStubId = await fetchRealContentId(request);
      expect(
        assetStubId,
        "no real content id to back the stubbed asset row",
      ).not.toEqual("");
      await stubOneAssetInAssets(page, assetStubId);
      const { body } = await openToolbar(page);
      await selectLeadingWord(body);

      await page.locator('[data-testid="assembly-rich-image-browse"]').click();
      await expect(
        page.locator('[data-testid="assembly-rich-browse-dialog"]'),
      ).toBeVisible({ timeout: 10_000 });
      const dialog = await pickFirstAssetItem(page);
      await dialog.locator('[data-testid="content-browser-confirm"]').click();

      await expect(
        page.locator('[data-testid="assembly-rich-browse-dialog"]'),
      ).toHaveCount(0, { timeout: 15_000 });
      await expect
        .poll(async () =>
          body.evaluate((el) => {
            const img = el.querySelector("img");
            return img
              ? `${img.getAttribute("src")}|${img.getAttribute("alt")}|${img.getAttribute("sys_dependentid")}|${img.getAttribute("rxinlineslot")}|${img.getAttribute("inlinetype")}`
              : "";
          }),
        )
        .toBe(
          "https://qa.example.com/managed-image.png|Managed alt|5151|104|rximage",
        );
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "canceling the browse picker restores the editor selection, and an unsafe pick is refused (#9571)",
    { tag: ["@assembly-richtext-toolbar", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      // First leg resolves a javascript: URL, which must be refused cleanly.
      const renderLink = {
        current: { url: "javascript:alert(1)", sys_dependentid: "9" },
      };
      const puts = await installAssemblyRoutes(page, {
        html: { current: OLD_HTML },
      });
      await installRenderLinkRoute(page, renderLink);
      const { body } = await openToolbar(page);
      await selectLeadingWord(body);

      // Cancel leg: selection and focus come back untouched.
      await page.locator('[data-testid="assembly-rich-link-browse"]').click();
      const cancelDialog = await pickFirstPageItem(page);
      await cancelDialog.locator('[data-testid="content-browser-cancel"]').click();
      await expect(
        page.locator('[data-testid="assembly-rich-browse-dialog"]'),
      ).toHaveCount(0, { timeout: 15_000 });
      await expect
        .poll(async () =>
          body.evaluate(
            (el) => el.ownerDocument.getSelection()?.toString() ?? "",
          ),
        )
        .toBe("About");

      // Unsafe leg: the resolved javascript: URL is rejected with a notice.
      await selectLeadingWord(body);
      await page.locator('[data-testid="assembly-rich-link-browse"]').click();
      const unsafeDialog = await pickFirstPageItem(page);
      await unsafeDialog
        .locator('[data-testid="content-browser-confirm"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-slot-notice"]'),
      ).toContainText("cannot be inserted", { timeout: 15_000 });
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML.trim()))
        .toBe(OLD_HTML);
      expect(puts, "refused pick must not write").toEqual([]);
      assertQuiet(blocked, consoleErrors);
    },
  );

  // #9665 legs are split one-command-per-test (the bold peer shape): a
  // select-then-toggle sequence in one session races the host inline-commit
  // repaint on blur, which transiently rewrites the region from the last
  // committed value (observed live; each leg below passes its polls when run
  // as the single command after opening the toolbar).
  test(
    "block format selector switches P to H2 and persists through Save (#9665)",
    { tag: ["@assembly-richtext-toolbar", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const html = { current: OLD_HTML };
      const puts = await installAssemblyRoutes(page, { html });
      const { body } = await openToolbar(page);

      const blockFormat = page.locator('[data-testid="assembly-rich-block-format"]');
      await expect(blockFormat).toBeVisible();
      await expect(blockFormat).toHaveValue("P");

      // P -> H2 via the semantic block-format selector.
      await blockFormat.selectOption("H2");
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML))
        .toContain("<h2>About the site</h2>");
      await expect(blockFormat).toHaveValue("H2");
      expect(puts, "formatting without Save must not write").toEqual([]);

      await page.locator('[data-testid="assembly-field-save"]').click();
      await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(/saved/i, {
        timeout: 10_000,
      });
      expect(puts.some((bodyText) => bodyText.includes("<h2>"))).toBeTruthy();

      // Reload keeps the heading markup.
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.frameLocator('[data-testid="assembly-preview-frame"]');
      await expect
        .poll(async () =>
          reloaded
            .locator('[data-testid="assembly-inline-field-description"]')
            .evaluate((el) => el.innerHTML.trim()),
        )
        .toContain("<h2>About the site</h2>");
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "blockquote toggle wraps a heading, persists, and unwraps after reload (#9665)",
    { tag: ["@assembly-richtext-toolbar", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const html = { current: "<h2>About the site</h2>" };
      const puts = await installAssemblyRoutes(page, { html });
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      const frame = page.frameLocator('[data-testid="assembly-preview-frame"]');
      const body = frame.locator('[data-testid="assembly-inline-field-description"]');
      await expect(body).toBeVisible({ timeout: 20_000 });
      await body.locator("h2").click();
      const toolbar = page.locator('[data-testid="assembly-rich-toolbar"]');
      await expect(toolbar).toBeVisible({ timeout: 10_000 });

      const quote = page.locator('[data-testid="assembly-rich-blockquote"]');
      await expect(quote).toHaveAttribute("aria-pressed", "false");
      await quote.click();
      await expect
        .poll(async () =>
          body.evaluate((el) => el.querySelector("blockquote h2")?.textContent ?? ""),
        )
        .toBe("About the site");
      await expect(quote).toHaveAttribute("aria-pressed", "true");
      expect(puts, "formatting without Save must not write").toEqual([]);

      // C5 Live Proof (#9665): capture the passing surface with the
      // block-format selector on H2 and the blockquote toggle pressed.
      // Committed copy: docs/ai-generated/proofs/issue-9665-richtext-block-format.png
      await page.screenshot({
        path: "test-results/live-proof-9665-richtext-block-format.png",
        fullPage: true,
      });

      await page.locator('[data-testid="assembly-field-save"]').click();
      await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(/saved/i, {
        timeout: 10_000,
      });
      expect(puts.some((bodyText) => bodyText.includes("<blockquote>"))).toBeTruthy();
      expect(puts.some((bodyText) => bodyText.includes("<h2>"))).toBeTruthy();

      // After reload the quote is still there; toggling off restores the
      // bare heading in place.
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const reloadedFrame = page.frameLocator('[data-testid="assembly-preview-frame"]');
      const reloadedBody = reloadedFrame.locator(
        '[data-testid="assembly-inline-field-description"]',
      );
      await expect
        .poll(async () =>
          reloadedBody.evaluate((el) => el.querySelector("blockquote h2")?.textContent ?? ""),
        )
        .toBe("About the site");
      await reloadedBody.locator("h2").click();
      await expect(toolbar).toBeVisible({ timeout: 10_000 });
      await quote.click();
      await expect
        .poll(async () =>
          reloadedBody.evaluate((el) => el.querySelector("blockquote") === null),
        )
        .toBe(true);
      await expect
        .poll(async () => reloadedBody.evaluate((el) => el.innerHTML))
        .toContain("<h2>About the site</h2>");
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "Unlink is enabled inside a link and removes it, keeping the text (#9665)",
    { tag: ["@assembly-richtext-toolbar", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const linkedHtml = '<p>About <a href="https://example.com">the site</a></p>';
      const html = { current: linkedHtml };
      const puts = await installAssemblyRoutes(page, { html });
      const { body } = await openToolbar(page);

      const unlink = page.locator('[data-testid="assembly-rich-unlink"]');
      await expect(unlink).toBeVisible();
      // Unlink carries no pressed state (action button).
      await expect(unlink).not.toHaveAttribute("aria-pressed", /./);

      // Caret inside the anchor arms Unlink; clicking it drops the anchor
      // but keeps the linked text in place.
      await body.locator("a").click();
      await expect(unlink).toBeEnabled();
      await unlink.click();
      await expect
        .poll(async () => body.evaluate((el) => el.textContent?.trim() ?? ""))
        .toBe("About the site");
      await expect
        .poll(async () => body.evaluate((el) => el.querySelector("a") === null))
        .toBe(true);
      expect(puts, "unlink without Save must not write").toEqual([]);
      await page.locator('[data-testid="assembly-field-save"]').click();
      await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(/saved/i, {
        timeout: 10_000,
      });
      expect(puts.some((bodyText) => bodyText.includes("the site"))).toBeTruthy();
      expect(puts.some((bodyText) => bodyText.includes('<a '))).toBe(false);
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "a delayed pick landing after Cancel fields is dropped, not applied (#9571)",
    { tag: ["@assembly-richtext-toolbar", "@explorer"] },
    async ({ page, request }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const puts = await installAssemblyRoutes(page, {
        html: { current: OLD_HTML },
      });
      // Fresh-cell /Assets is empty (#9635): stub one image row backed by
      // a real content id (peer pattern, see stubOneAssetInAssets).
      const assetStubId = await fetchRealContentId(request);
      expect(
        assetStubId,
        "no real content id to back the stubbed asset row",
      ).not.toEqual("");
      await stubOneAssetInAssets(page, assetStubId);
      // Slow render-link resolve: the insertion lands ~2.5s after confirm.
      await page.route("**/pagemanagement/renderlink/preview/**", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 2_500));
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ InlineRenderLink: MANAGED_IMAGE_REF }),
        });
      });
      const { body } = await openToolbar(page);
      // Make the region dirty so Cancel has an edit to discard.
      await page.locator('[data-testid="assembly-rich-bold"]').click();
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML))
        .toContain("<strong>");
      await selectLeadingWord(body);

      await page.locator('[data-testid="assembly-rich-image-browse"]').click();
      const dialog = await pickFirstAssetItem(page);
      await dialog.locator('[data-testid="content-browser-confirm"]').click();

      // Cancel while the resolve is in flight, then let it land.
      await page.locator('[data-testid="assembly-field-cancel"]').click();
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML.trim()))
        .toBe(OLD_HTML);
      await page.waitForTimeout(3_500);
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML.trim()))
        .toBe(OLD_HTML);
      expect(
        puts,
        "dropped stale pick must not write",
      ).toEqual([]);
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "strikethrough and horizontal rule persist through Save (#9845)",
    { tag: ["@assembly-richtext-toolbar", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const html = { current: OLD_HTML };
      const puts = await installAssemblyRoutes(page, { html });
      const { body } = await openToolbar(page);

      const strike = page.locator('[data-testid="assembly-rich-strikethrough"]');
      await expect(strike).toHaveAttribute("aria-pressed", "false");
      await strike.click();
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML))
        .toContain("<s>");
      await expect(strike).toHaveAttribute("aria-pressed", "true");

      await page.locator('[data-testid="assembly-rich-hrule"]').click();
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML))
        .toContain("<hr");
      expect(puts, "formatting without Save must not write").toEqual([]);

      await page.locator('[data-testid="assembly-field-save"]').click();
      await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(/saved/i, {
        timeout: 10_000,
      });
      expect(puts.some((bodyText) => bodyText.includes("<s>"))).toBeTruthy();
      expect(puts.some((bodyText) => bodyText.includes("<hr"))).toBeTruthy();

      // Reload keeps the extended formatting markup.
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.frameLocator('[data-testid="assembly-preview-frame"]');
      await expect
        .poll(async () =>
          reloaded
            .locator('[data-testid="assembly-inline-field-description"]')
            .evaluate((el) => el.innerHTML.trim()),
        )
        .toContain("<s>");
      await expect
        .poll(async () =>
          reloaded
            .locator('[data-testid="assembly-inline-field-description"]')
            .evaluate((el) => el.innerHTML),
        )
        .toContain("<hr");
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "table insert, add-row, and delete-column persist through Save (#9845)",
    { tag: ["@assembly-richtext-toolbar", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const html = { current: OLD_HTML };
      const puts = await installAssemblyRoutes(page, { html });
      const { body } = await openToolbar(page);

      const rowCount = () =>
        body.evaluate((el) => el.querySelectorAll("table tr").length);
      const colCount = () =>
        body.evaluate((el) => el.querySelector("table tr")?.children.length ?? 0);

      // Table-edit controls stay disabled until the caret sits in a table.
      await expect(
        page.locator('[data-testid="assembly-rich-table-add-row"]'),
      ).toBeDisabled();

      await page.locator('[data-testid="assembly-rich-table-insert"]').click();
      await expect.poll(rowCount).toBe(3);
      await expect.poll(colCount).toBe(3);
      // Insert parks the caret in the first body cell: edits arm at once.
      await expect(
        page.locator('[data-testid="assembly-rich-table-add-row"]'),
      ).toBeEnabled();

      await page.locator('[data-testid="assembly-rich-table-add-row"]').click();
      await expect.poll(rowCount).toBe(4);

      await page.locator('[data-testid="assembly-rich-table-delete-col"]').click();
      await expect.poll(colCount).toBe(2);

      // C5 Live Proof (#9845): capture the passing surface with the inserted
      // table in the region. Committed copy:
      // docs/ai-generated/proofs/issue-9845-richtext-table.png
      await page.screenshot({
        path: "test-results/live-proof-9845-richtext-table.png",
        fullPage: true,
      });

      expect(puts, "table edits without Save must not write").toEqual([]);
      await page.locator('[data-testid="assembly-field-save"]').click();
      await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(/saved/i, {
        timeout: 10_000,
      });
      expect(puts.some((bodyText) => bodyText.includes("<table"))).toBeTruthy();

      // Reload keeps the table with the edited row/column counts.
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.frameLocator('[data-testid="assembly-preview-frame"]');
      const reloadedBody = reloaded.locator(
        '[data-testid="assembly-inline-field-description"]',
      );
      await expect
        .poll(async () =>
          reloadedBody.evaluate((el) => el.querySelectorAll("table tr").length),
        )
        .toBe(4);
      await expect
        .poll(async () =>
          reloadedBody.evaluate(
            (el) => el.querySelector("table tr")?.children.length ?? 0,
          ),
        )
        .toBe(2);
      assertQuiet(blocked, consoleErrors);
    },
  );
  test(
    "raw HTML insert is sanitized on insert and persists through Save (#9846)",
    { tag: ["@assembly-richtext-toolbar", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const html = { current: OLD_HTML };
      const puts = await installAssemblyRoutes(page, { html });
      const { body } = await openToolbar(page);

      await page.locator('[data-testid="assembly-rich-insert-html"]').click();
      await expect(
        page.locator('[data-testid="assembly-rich-html-dialog"]'),
      ).toBeVisible({ timeout: 10_000 });
      await page
        .locator('[data-testid="assembly-rich-html-input"]')
        .fill(
          '<p onclick="alert(1)">Safe <strong>markup</strong></p><script>window.__percXss = 1</script>',
        );
      await page.locator('[data-testid="assembly-rich-html-apply"]').click();
      await expect(
        page.locator('[data-testid="assembly-rich-html-dialog"]'),
      ).toHaveCount(0, { timeout: 10_000 });
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML))
        .toContain("<strong>markup</strong>");
      const inserted = await body.evaluate((el) => el.innerHTML);
      expect(inserted).not.toMatch(/script/i);
      expect(inserted).not.toMatch(/onclick/i);
      expect(puts, "inserting without Save must not write").toEqual([]);

      // C5 Live Proof (#9846): capture the passing surface with the inserted
      // sanitized raw HTML in the region. Committed copy:
      // docs/ai-generated/proofs/issue-9846-richtext-percussion.png
      await page.screenshot({
        path: "test-results/live-proof-9846-richtext-percussion.png",
        fullPage: true,
      });

      await page.locator('[data-testid="assembly-field-save"]').click();
      await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(/saved/i, {
        timeout: 10_000,
      });
      expect(puts.some((bodyText) => bodyText.includes("<strong>markup</strong>"))).toBeTruthy();
      expect(puts.some((bodyText) => /<script/i.test(bodyText))).toBe(false);
      expect(puts.some((bodyText) => /onclick/i.test(bodyText))).toBe(false);

      // Reload keeps the safe markup and never resurrects the script.
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.frameLocator('[data-testid="assembly-preview-frame"]');
      const reloadedBody = reloaded.locator(
        '[data-testid="assembly-inline-field-description"]',
      );
      await expect
        .poll(async () => reloadedBody.evaluate((el) => el.innerHTML))
        .toContain("<strong>markup</strong>");
      expect(await reloadedBody.evaluate((el) => el.innerHTML)).not.toMatch(/script/i);
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "Percussion global variable insert persists through Save (#9846)",
    { tag: ["@assembly-richtext-toolbar", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const html = { current: OLD_HTML };
      const puts = await installAssemblyRoutes(page, { html });
      await page.route(
        "**/metadatamanagement/metadata/percglobalvariables",
        (route) =>
          route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              metaData: {
                key: "percglobalvariables",
                data: JSON.stringify({
                  company_name: "Acme REST",
                }),
              },
            }),
          }),
      );
      const { body } = await openToolbar(page);

      await page.locator('[data-testid="assembly-rich-variable"]').click();
      const variableInput = page.locator(
        '[data-testid="assembly-rich-variable-input"]',
      );
      await expect(variableInput).toBeVisible({ timeout: 10_000 });
      await expect(variableInput).toHaveJSProperty("tagName", "SELECT");
      await page.locator('[data-testid="assembly-rich-variable-apply"]').click();
      await expect
        .poll(async () =>
          body.evaluate((el) => {
            const marker = el.querySelector("span.perc-global-variable-marker");
            return marker
              ? `${marker.getAttribute("title")}|${marker.textContent}`
              : "";
          }),
        )
        .toBe("company_name|Acme REST");
      expect(puts, "inserting without Save must not write").toEqual([]);

      await page.locator('[data-testid="assembly-field-save"]').click();
      await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(/saved/i, {
        timeout: 10_000,
      });
      expect(
        puts.some((bodyText) => bodyText.includes("perc-global-variable-marker")),
      ).toBeTruthy();
      expect(puts.some((bodyText) => bodyText.includes("Acme REST"))).toBeTruthy();

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.frameLocator('[data-testid="assembly-preview-frame"]');
      const reloadedBody = reloaded.locator(
        '[data-testid="assembly-inline-field-description"]',
      );
      await expect
        .poll(async () =>
          reloadedBody.evaluate((el) => {
            const marker = el.querySelector("span.perc-global-variable-marker");
            return marker ? marker.getAttribute("title") : "";
          }),
        )
        .toBe("company_name");
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "managed inline template insert persists the variant relationship (#9846)",
    { tag: ["@assembly-richtext-toolbar", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const html = { current: OLD_HTML };
      const puts = await installAssemblyRoutes(page, { html });
      const renderLink = {
        current: {
          url: "/Sites/Corporate_Investments/Pages",
          title: "Corporate pages",
          sys_dependentid: 4242,
          sys_dependentvariantid: 7,
        },
      };
      await installRenderLinkRoute(page, renderLink);
      const { body } = await openToolbar(page);

      await page.locator('[data-testid="assembly-rich-inline-template"]').click();
      await expect(
        page.locator('[data-testid="assembly-rich-template-dialog"]'),
      ).toBeVisible({ timeout: 10_000 });
      // Apply stays disabled until the picked item and its snippet variant
      // resolve (the server requires both relationship ids on a variant
      // anchor — PSInlineLinkField.processInlineLink throws otherwise).
      await expect(
        page.locator('[data-testid="assembly-rich-template-apply"]'),
      ).toBeDisabled();
      await page.locator('[data-testid="assembly-rich-template-browse"]').click();
      const dialog = await pickFirstPageItem(page);
      await dialog.locator('[data-testid="content-browser-confirm"]').click();
      const templateSelect = page.locator(
        '[data-testid="assembly-rich-template-select"]',
      );
      await expect(templateSelect).toBeVisible({ timeout: 20_000 });
      await expect(templateSelect).toHaveValue("7");
      await expect(
        page.locator('[data-testid="assembly-rich-template-apply"]'),
      ).toBeEnabled();
      await page.locator('[data-testid="assembly-rich-template-apply"]').click();
      await expect(
        page.locator('[data-testid="assembly-rich-template-dialog"]'),
      ).toHaveCount(0, { timeout: 10_000 });
      await expect
        .poll(async () =>
          body.evaluate((el) => {
            const anchor = el.querySelector("a");
            return anchor
              ? `${anchor.getAttribute("rxinlineslot")}|${anchor.getAttribute("inlinetype")}|${anchor.getAttribute("sys_dependentid")}|${anchor.getAttribute("sys_dependentvariantid")}|${(anchor.getAttribute("href") || "").startsWith("/Sites") ? "site" : "other"}`
              : "";
          }),
        )
        .toBe("105|rxvariant|4242|7|site");
      expect(puts, "inserting without Save must not write").toEqual([]);

      await page.locator('[data-testid="assembly-field-save"]').click();
      await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(/saved/i, {
        timeout: 10_000,
      });
      // PUT bodies JSON-escape the HTML; read the persisted description value.
      const savedDescription = puts
        .map((bodyText) => {
          try {
            const parsed = JSON.parse(bodyText);
            const rows = parsed.fields || parsed.Fields || [];
            const row = rows.find(
              (entry) => (entry.name || entry.Name) === "description",
            );
            return String(row?.value ?? row?.Value ?? "");
          } catch {
            return "";
          }
        })
        .join("");
      expect(savedDescription).toContain('inlinetype="rxvariant"');
      expect(savedDescription).toContain('rxinlineslot="105"');
      expect(savedDescription).toContain('sys_dependentid="4242"');
      expect(savedDescription).toContain('sys_dependentvariantid="7"');

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.frameLocator('[data-testid="assembly-preview-frame"]');
      const reloadedBody = reloaded.locator(
        '[data-testid="assembly-inline-field-description"]',
      );
      await expect
        .poll(async () =>
          reloadedBody.evaluate((el) => {
            const anchor = el.querySelector("a");
            return anchor
              ? `${anchor.getAttribute("inlinetype")}|${anchor.getAttribute("sys_dependentvariantid")}`
              : "";
          }),
        )
        .toBe("rxvariant|7");
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "link target and title attributes persist through Save (#9823)",
    { tag: ["@assembly-richtext-toolbar", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const html = { current: OLD_HTML };
      const puts = await installAssemblyRoutes(page, { html });
      const { body } = await openToolbar(page);

      // No link or image addressed yet: the inspector is disabled with its
      // localized hint, and nothing opens on activation.
      const attrButton = page.locator(
        '[data-testid="assembly-rich-attr-inspector"]',
      );
      await expect(attrButton).toBeDisabled();
      await expect(
        page.locator('[data-testid="assembly-rich-attr-hint"]'),
      ).toContainText("Select a link or an image to edit its attributes.");

      // Link the leading word so the selection addresses a link.
      await selectLeadingWord(body);
      await page
        .locator('[data-testid="assembly-rich-link-url"]')
        .fill("https://example.com");
      await page.locator('[data-testid="assembly-rich-link"]').click();
      await expect
        .poll(async () =>
          body.evaluate((el) => el.querySelector("a")?.getAttribute("href") ?? ""),
        )
        .toBe("https://example.com");
      await expect(attrButton).toBeEnabled();
      await expect(
        page.locator('[data-testid="assembly-rich-attr-hint"]'),
      ).toHaveCount(0);

      await attrButton.click();
      const dialog = page.locator('[data-testid="assembly-rich-attr-dialog"]');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await page
        .locator('[data-testid="assembly-rich-attr-target"]')
        .selectOption("_blank");
      await page
        .locator('[data-testid="assembly-rich-attr-title"]')
        .fill("Open the example site");
      // C5 Live Proof (#9823): capture the open attribute inspector. Committed
      // copy: docs/ai-generated/proofs/issue-9823-richtext-attr-inspector.png
      await page.screenshot({
        path: "test-results/live-proof-9823-richtext-attr-inspector.png",
        fullPage: true,
      });
      await page.locator('[data-testid="assembly-rich-attr-apply"]').click();
      await expect(dialog).toHaveCount(0);
      await expect
        .poll(async () =>
          body.evaluate((el) => {
            const anchor = el.querySelector("a");
            return anchor
              ? `${anchor.getAttribute("href")}|${anchor.getAttribute("target")}|${anchor.getAttribute("title")}`
              : "";
          }),
        )
        .toBe("https://example.com|_blank|Open the example site");
      expect(puts, "attribute edits without Save must not write").toEqual([]);

      await page.locator('[data-testid="assembly-field-save"]').click();
      await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(
        /saved/i,
        { timeout: 10_000 },
      );
      expect(
        puts.some(
          (bodyText) =>
            bodyText.includes("_blank") &&
            bodyText.includes("Open the example site"),
        ),
      ).toBeTruthy();

      // Reload keeps the link target and title attributes.
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.frameLocator('[data-testid="assembly-preview-frame"]');
      const reloadedBody = reloaded.locator(
        '[data-testid="assembly-inline-field-description"]',
      );
      await expect
        .poll(async () =>
          reloadedBody.evaluate((el) => {
            const anchor = el.querySelector("a");
            return anchor
              ? `${anchor.getAttribute("target")}|${anchor.getAttribute("title")}`
              : "";
          }),
        )
        .toBe("_blank|Open the example site");
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "image alt and size attributes round-trip and reject invalid dimensions (#9823)",
    { tag: ["@assembly-richtext-toolbar", "@explorer"] },
    async ({ page, request }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const renderLink = { current: MANAGED_IMAGE_REF };
      const html = { current: OLD_HTML };
      const puts = await installAssemblyRoutes(page, { html });
      await installRenderLinkRoute(page, renderLink);
      const assetStubId = await fetchRealContentId(request);
      expect(
        assetStubId,
        "no real content id to back the stubbed asset row",
      ).not.toEqual("");
      await stubOneAssetInAssets(page, assetStubId);
      const { body } = await openToolbar(page);
      await selectLeadingWord(body);

      // Insert a managed image so the image attribute inspector arms.
      await page.locator('[data-testid="assembly-rich-image-browse"]').click();
      await expect(
        page.locator('[data-testid="assembly-rich-browse-dialog"]'),
      ).toBeVisible({ timeout: 10_000 });
      const dialog = await pickFirstAssetItem(page);
      await dialog.locator('[data-testid="content-browser-confirm"]').click();
      await expect(
        page.locator('[data-testid="assembly-rich-browse-dialog"]'),
      ).toHaveCount(0, { timeout: 15_000 });
      await expect
        .poll(async () => body.evaluate((el) => el.querySelector("img") ? 1 : 0))
        .toBe(1);

      // Address the image by selecting its node (a click would place the
      // caret beside it, not on it).
      await body.evaluate((el) => {
        const img = el.querySelector("img");
        const range = el.ownerDocument.createRange();
        range.selectNode(img);
        const selection = el.ownerDocument.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        el.ownerDocument.dispatchEvent(new Event("selectionchange"));
      });
      const attrButton = page.locator(
        '[data-testid="assembly-rich-attr-inspector"]',
      );
      await expect(attrButton).toBeEnabled();
      await attrButton.click();
      await expect(
        page.locator('[data-testid="assembly-rich-attr-alt"]'),
      ).toHaveValue("Managed alt");
      await page
        .locator('[data-testid="assembly-rich-attr-alt"]')
        .fill("Updated alt");
      await page
        .locator('[data-testid="assembly-rich-attr-title"]')
        .fill("Updated tooltip");

      // An invalid dimension is rejected with the localized notice and leaves
      // the region markup untouched.
      await page
        .locator('[data-testid="assembly-rich-attr-width"]')
        .fill("12.5");
      const beforeInvalid = await body.evaluate((el) => el.innerHTML);
      await page.locator('[data-testid="assembly-rich-attr-apply"]').click();
      await expect(
        page.locator('[data-testid="assembly-rich-attr-error"]'),
      ).toContainText("Width and height must be whole numbers.");
      expect(await body.evaluate((el) => el.innerHTML)).toBe(beforeInvalid);
      await expect(
        page.locator('[data-testid="assembly-rich-attr-dialog"]'),
      ).toBeVisible();

      await page
        .locator('[data-testid="assembly-rich-attr-width"]')
        .fill("320");
      await page
        .locator('[data-testid="assembly-rich-attr-height"]')
        .fill("240");
      await page.locator('[data-testid="assembly-rich-attr-apply"]').click();
      await expect(
        page.locator('[data-testid="assembly-rich-attr-dialog"]'),
      ).toHaveCount(0);
      await expect
        .poll(async () =>
          body.evaluate((el) => {
            const img = el.querySelector("img");
            return img
              ? `${img.getAttribute("alt")}|${img.getAttribute("title")}|${img.getAttribute("width")}|${img.getAttribute("height")}`
              : "";
          }),
        )
        .toBe("Updated alt|Updated tooltip|320|240");
      expect(puts, "attribute edits without Save must not write").toEqual([]);

      await page.locator('[data-testid="assembly-field-save"]').click();
      await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(
        /saved/i,
        { timeout: 10_000 },
      );
      expect(
        puts.some(
          (bodyText) =>
            bodyText.includes("Updated alt") &&
            bodyText.includes("320") &&
            bodyText.includes("240"),
        ),
      ).toBeTruthy();
      assertQuiet(blocked, consoleErrors);
    },
  );
});
